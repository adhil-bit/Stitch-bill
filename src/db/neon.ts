import { neon, type NeonQueryFunction, type NeonQueryPromise } from '@neondatabase/serverless'
import { db } from './db'
import type { Item, Customer, Sale, RewardLedger, AppSettings, Product, Modifier, Addon } from './db'

/**
 * Neon (serverless Postgres) cloud database layer.
 *
 * Neon is the source of truth when connected; the local IndexedDB (Dexie)
 * acts as an offline cache. All writes go through the local cache first
 * (fast, reactive, offline-first) and are then flushed to Neon by the sync
 * bridge in sync.ts. Reads always come from the local cache.
 *
 * SECURITY: the browser talks to Neon directly over HTTPS with the app's
 * connection string, which is stored locally. That is acceptable for a
 * single-store personal app / demo, but for multi-user production you must
 * route through a backend that holds the credentials (see README).
 */

export type NeonRow = Record<string, unknown>

export interface CloudStatus {
  connected: boolean
  url: string
  lastSync: number
  pending: number
  error: string
}

let sql: NeonQueryFunction<false, false> | null = null
let currentUrl = ''

const listeners = new Set<(s: CloudStatus) => void>()

export const cloudStatus: CloudStatus = {
  connected: false,
  url: '',
  lastSync: 0,
  pending: 0,
  error: ''
}

function emit() {
  for (const l of listeners) l({ ...cloudStatus })
}

export function subscribeCloud(cb: (s: CloudStatus) => void) {
  listeners.add(cb)
  cb({ ...cloudStatus })
  return () => {
    listeners.delete(cb)
  }
}

export function setPending(n: number) {
  cloudStatus.pending = n
  emit()
}

/** Item → modifier / add-on links travel as one JSON column; '' means "offer all" (legacy). */
function writeExtras(it: Pick<Item, 'modifierIds' | 'addonIds'>): string {
  if (!it.modifierIds && !it.addonIds) return ''
  return JSON.stringify({ m: it.modifierIds, a: it.addonIds })
}
function readExtras(raw: unknown): Pick<Item, 'modifierIds' | 'addonIds'> {
  if (!raw) return {}
  try {
    const v = JSON.parse(String(raw)) as { m?: number[]; a?: number[] }
    return {
      ...(Array.isArray(v.m) ? { modifierIds: v.m.map(Number) } : {}),
      ...(Array.isArray(v.a) ? { addonIds: v.a.map(Number) } : {})
    }
  } catch {
    return {}
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT DEFAULT '',
  emoji TEXT DEFAULT '',
  description TEXT DEFAULT '',
  active BOOLEAN DEFAULT TRUE,
  created_at BIGINT,
  updated_at BIGINT
);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  product_id INTEGER,
  type TEXT DEFAULT 'standard',
  combo_json TEXT DEFAULT '[]',
  name TEXT NOT NULL,
  category TEXT DEFAULT '',
  size TEXT DEFAULT '',
  color TEXT DEFAULT '',
  material TEXT DEFAULT '',
  sku TEXT DEFAULT '',
  cost_price DOUBLE PRECISION DEFAULT 0,
  selling_price DOUBLE PRECISION DEFAULT 0,
  stock INTEGER DEFAULT 0,
  barcode TEXT DEFAULT '',
  created_at BIGINT,
  updated_at BIGINT,
  active BOOLEAN DEFAULT TRUE,
  extras_json TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS modifiers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price DOUBLE PRECISION DEFAULT 0,
  cost_price DOUBLE PRECISION DEFAULT 0,
  active BOOLEAN DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS addons (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price DOUBLE PRECISION DEFAULT 0,
  cost_price DOUBLE PRECISION DEFAULT 0,
  stock INTEGER DEFAULT 0,
  barcode TEXT DEFAULT '',
  active BOOLEAN DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  created_at BIGINT,
  loyalty_points INTEGER DEFAULT 0,
  total_spent DOUBLE PRECISION DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY,
  invoice_no TEXT,
  date BIGINT,
  customer_id INTEGER,
  customer_name TEXT,
  items_json TEXT,
  subtotal DOUBLE PRECISION DEFAULT 0,
  discount DOUBLE PRECISION DEFAULT 0,
  tax DOUBLE PRECISION DEFAULT 0,
  total DOUBLE PRECISION DEFAULT 0,
  amount_paid DOUBLE PRECISION DEFAULT 0,
  change_due DOUBLE PRECISION DEFAULT 0,
  payment_mode TEXT DEFAULT 'cash',
  points_earned INTEGER DEFAULT 0,
  points_redeemed INTEGER DEFAULT 0,
  notes TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY,
  date BIGINT,
  customer_id INTEGER,
  customer_name TEXT,
  points INTEGER DEFAULT 0,
  reason TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  data_json TEXT
);
`

/** Raw rows -> Dexie shape. */
const maps = {
  products: (r: NeonRow): Product => ({
    id: Number(r.id),
    name: String(r.name),
    category: String(r.category || ''),
    emoji: String(r.emoji || '') || undefined,
    description: String(r.description || '') || undefined,
    active: Boolean(r.active),
    createdAt: Number(r.created_at || 0),
    updatedAt: Number(r.updated_at || 0)
  }),
  items: (r: NeonRow): Item => ({
    id: Number(r.id),
    productId: r.product_id ? Number(r.product_id) : undefined,
    type: (String(r.type || 'standard') as Item['type']) || 'standard',
    comboItems: (() => {
      try {
        return JSON.parse(String(r.combo_json || '[]'))
      } catch {
        return []
      }
    })(),
    name: String(r.name),
    category: String(r.category || ''),
    size: String(r.size || '') || undefined,
    color: String(r.color || '') || undefined,
    material: String(r.material || '') || undefined,
    sku: String(r.sku || '') || undefined,
    costPrice: Number(r.cost_price || 0),
    sellingPrice: Number(r.selling_price || 0),
    stock: Number(r.stock || 0),
    barcode: String(r.barcode || '') || undefined,
    createdAt: Number(r.created_at || 0),
    updatedAt: Number(r.updated_at || 0),
    active: Boolean(r.active),
    ...readExtras(r.extras_json)
  }),
  modifiers: (r: NeonRow): Modifier => ({
    id: Number(r.id),
    name: String(r.name),
    price: Number(r.price || 0),
    costPrice: Number(r.cost_price || 0),
    active: Boolean(r.active)
  }),
  addons: (r: NeonRow): Addon => ({
    id: Number(r.id),
    name: String(r.name),
    price: Number(r.price || 0),
    costPrice: Number(r.cost_price || 0),
    stock: Number(r.stock || 0),
    barcode: String(r.barcode || '') || undefined,
    active: Boolean(r.active)
  }),
  customers: (r: NeonRow): Customer => ({
    id: Number(r.id),
    name: String(r.name),
    phone: String(r.phone || ''),
    email: String(r.email || '') || undefined,
    createdAt: Number(r.created_at || 0),
    loyaltyPoints: Number(r.loyalty_points || 0),
    totalSpent: Number(r.total_spent || 0)
  }),
  sales: (r: NeonRow): Sale => {
    let items: Sale['items'] = []
    try {
      items = JSON.parse(String(r.items_json || '[]'))
    } catch {
      items = []
    }
    return {
      id: Number(r.id),
      invoiceNo: String(r.invoice_no || ''),
      date: Number(r.date || 0),
      customerId: r.customer_id ? Number(r.customer_id) : undefined,
      customerName: String(r.customer_name || '') || undefined,
      items,
      subtotal: Number(r.subtotal || 0),
      discount: Number(r.discount || 0),
      tax: Number(r.tax || 0),
      total: Number(r.total || 0),
      amountPaid: Number(r.amount_paid || 0),
      changeDue: Number(r.change_due || 0),
      paymentMode: (r.payment_mode || 'cash') as Sale['paymentMode'],
      pointsEarned: Number(r.points_earned || 0),
      pointsRedeemed: Number(r.points_redeemed || 0),
      notes: String(r.notes || '') || undefined
    }
  },
  rewards: (r: NeonRow): RewardLedger => ({
    id: Number(r.id),
    date: Number(r.date || 0),
    customerId: r.customer_id ? Number(r.customer_id) : undefined,
    customerName: String(r.customer_name || ''),
    points: Number(r.points || 0),
    reason: String(r.reason || '')
  })
} as const

export function isConnected() {
  return cloudStatus.connected && !!sql
}

export function getSql() {
  return sql
}

/** Connect to Neon: verify, create schema, then pull (or seed on first sync). */
export async function connectNeon(url: string): Promise<void> {
  const trimmed = url.trim()
  if (!trimmed) throw new Error('Enter a Neon connection string')
  const query = neon(trimmed, { disableWarningInBrowsers: true })
  await query`SELECT 1` // throws if bad credentials / network
  sql = query
  currentUrl = trimmed
  cloudStatus.url = trimmed
  cloudStatus.error = ''
  // HTTP transport: one statement per call, no BEGIN/COMMIT across calls
  for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) {
    await query.unsafe(stmt)
  }
  // add v4 columns to databases created before item types / combos existed
  await query.unsafe(`ALTER TABLE items ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'standard'`)
  await query.unsafe(`ALTER TABLE items ADD COLUMN IF NOT EXISTS combo_json TEXT DEFAULT '[]'`)
  await query.unsafe(`ALTER TABLE modifiers ADD COLUMN IF NOT EXISTS cost_price DOUBLE PRECISION DEFAULT 0`)
  // item → modifier / add-on links ({"m":[ids],"a":[ids]}; '' = offer all)
  await query.unsafe(`ALTER TABLE items ADD COLUMN IF NOT EXISTS extras_json TEXT DEFAULT ''`)
  // If cloud has no rows yet, seed it from local; otherwise pull cloud -> local.
  const anyRow = await query`SELECT EXISTS(SELECT 1 FROM items) AS has`.then((r) => !!r[0]?.has)
  if (anyRow) {
    await pullAll()
  } else {
    await pushAll()
  }
  cloudStatus.connected = true
  cloudStatus.lastSync = Date.now()
  emit()
}

export function disconnectNeon() {
  sql = null
  currentUrl = ''
  cloudStatus.connected = false
  cloudStatus.lastSync = 0
  cloudStatus.error = ''
  emit()
}

async function ensureConnected() {
  if (!sql) throw new Error('Not connected to Neon')
  return sql
}

/** Pull every table from Neon into the local cache (cloud wins). */
export async function pullAll(): Promise<number> {
  const q = await ensureConnected()
  const [products, items, modifiers, addons, customers, sales, rewards, settings] = await Promise.all([
    q`SELECT * FROM products`,
    q`SELECT * FROM items`,
    q`SELECT * FROM modifiers`,
    q`SELECT * FROM addons`,
    q`SELECT * FROM customers`,
    q`SELECT * FROM sales`,
    q`SELECT * FROM rewards`,
    q`SELECT * FROM settings`
  ])
  const n = products.length + items.length + modifiers.length + addons.length + customers.length + sales.length + rewards.length
  await db.transaction(
    'rw',
    [db.products, db.items, db.modifiers, db.addons, db.customers, db.sales, db.rewards, db.settings],
    async () => {
      await Promise.all([
        db.products.bulkPut(products.map(maps.products)),
        db.items.bulkPut(items.map(maps.items)),
        db.modifiers.bulkPut(modifiers.map(maps.modifiers)),
        db.addons.bulkPut(addons.map(maps.addons)),
        db.customers.bulkPut(customers.map(maps.customers)),
        db.sales.bulkPut(sales.map(maps.sales)),
        db.rewards.bulkPut(rewards.map(maps.rewards)),
        db.settings.bulkPut(settings.map((r: NeonRow) => JSON.parse(String(r.data_json || '{}'))))
      ])
    }
  )
  cloudStatus.lastSync = Date.now()
  emit()
  return n
}

/** Push every table from local cache to Neon (local wins). */
export async function pushAll(): Promise<number> {
  const q = await ensureConnected()
  const [products, items, modifiers, addons, customers, sales, rewards, settings] = await Promise.all([
    db.products.toArray(),
    db.items.toArray(),
    db.modifiers.toArray(),
    db.addons.toArray(),
    db.customers.toArray(),
    db.sales.toArray(),
    db.rewards.toArray(),
    db.settings.toArray()
  ])
  const n = products.length + items.length + modifiers.length + addons.length + customers.length + sales.length + rewards.length + settings.length

  // The HTTP driver runs an array of lazy queries as one DB transaction.
  const batch: NeonQueryPromise<false, false>[] = [
    q`TRUNCATE products, items, modifiers, addons, customers, sales, rewards, settings`
  ]
  for (const p of products) {
    batch.push(q`INSERT INTO products (id,name,category,emoji,description,active,created_at,updated_at)
      VALUES (${p.id},${p.name},${p.category||''},${p.emoji||''},${p.description||''},${p.active},${p.createdAt},${p.updatedAt})`)
  }
  for (const it of items) {
    batch.push(q`INSERT INTO items (id,product_id,type,combo_json,name,category,size,color,material,sku,cost_price,selling_price,stock,barcode,created_at,updated_at,active,extras_json)
      VALUES (${it.id},${it.productId ?? null},${it.type||'standard'},${JSON.stringify(it.comboItems||[])},${it.name},${it.category||''},${it.size||''},${it.color||''},${it.material||''},${it.sku||''},${it.costPrice},${it.sellingPrice},${it.stock},${it.barcode||''},${it.createdAt},${it.updatedAt},${it.active},${writeExtras(it)})`)
  }
  for (const m of modifiers) {
    batch.push(q`INSERT INTO modifiers (id,name,price,cost_price,active) VALUES (${m.id},${m.name},${m.price},${m.costPrice ?? 0},${m.active})`)
  }
  for (const a of addons) {
    batch.push(q`INSERT INTO addons (id,name,price,cost_price,stock,barcode,active)
      VALUES (${a.id},${a.name},${a.price},${a.costPrice},${a.stock},${a.barcode||''},${a.active})`)
  }
  for (const c of customers) {
    batch.push(q`INSERT INTO customers (id,name,phone,email,created_at,loyalty_points,total_spent)
      VALUES (${c.id},${c.name},${c.phone||''},${c.email||''},${c.createdAt},${c.loyaltyPoints},${c.totalSpent})`)
  }
  for (const s of sales) {
    batch.push(q`INSERT INTO sales (id,invoice_no,date,customer_id,customer_name,items_json,subtotal,discount,tax,total,amount_paid,change_due,payment_mode,points_earned,points_redeemed,notes)
      VALUES (${s.id},${s.invoiceNo},${s.date},${s.customerId ?? null},${s.customerName ?? null},${JSON.stringify(s.items)},${s.subtotal},${s.discount},${s.tax},${s.total},${s.amountPaid},${s.changeDue},${s.paymentMode},${s.pointsEarned},${s.pointsRedeemed},${s.notes ?? ''})`)
  }
  for (const r of rewards) {
    batch.push(q`INSERT INTO rewards (id,date,customer_id,customer_name,points,reason)
      VALUES (${r.id},${r.date},${r.customerId ?? null},${r.customerName ?? ''},${r.points},${r.reason})`)
  }
  for (const s of settings) {
    batch.push(q`INSERT INTO settings (id,data_json) VALUES (${s.id},${JSON.stringify(s)})`)
  }
  await q.transaction(batch)
  cloudStatus.lastSync = Date.now()
  emit()
  return n
}

/** Single-record upsert, used by the write-through bridge (sync.ts). */
export async function upsertRecord(
  table: 'products' | 'items' | 'modifiers' | 'addons' | 'customers' | 'sales' | 'rewards' | 'settings',
  rec: Record<string, unknown>
): Promise<void> {
  const q = await ensureConnected()
  if (table === 'products') {
    const p = rec as unknown as Product
    await q`INSERT INTO products (id,name,category,emoji,description,active,created_at,updated_at)
      VALUES (${p.id},${p.name},${p.category||''},${p.emoji||''},${p.description||''},${p.active},${p.createdAt},${p.updatedAt})
      ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,category=EXCLUDED.category,emoji=EXCLUDED.emoji,description=EXCLUDED.description,active=EXCLUDED.active,updated_at=EXCLUDED.updated_at`
  } else if (table === 'items') {
    const it = rec as unknown as Item
    await q`INSERT INTO items (id,product_id,type,combo_json,name,category,size,color,material,sku,cost_price,selling_price,stock,barcode,created_at,updated_at,active,extras_json)
      VALUES (${it.id},${it.productId ?? null},${it.type||'standard'},${JSON.stringify(it.comboItems||[])},${it.name},${it.category||''},${it.size||''},${it.color||''},${it.material||''},${it.sku||''},${it.costPrice},${it.sellingPrice},${it.stock},${it.barcode||''},${it.createdAt},${it.updatedAt},${it.active},${writeExtras(it)})
      ON CONFLICT (id) DO UPDATE SET product_id=EXCLUDED.product_id,type=EXCLUDED.type,combo_json=EXCLUDED.combo_json,name=EXCLUDED.name,category=EXCLUDED.category,size=EXCLUDED.size,color=EXCLUDED.color,material=EXCLUDED.material,sku=EXCLUDED.sku,cost_price=EXCLUDED.cost_price,selling_price=EXCLUDED.selling_price,stock=EXCLUDED.stock,barcode=EXCLUDED.barcode,updated_at=EXCLUDED.updated_at,active=EXCLUDED.active,extras_json=EXCLUDED.extras_json`
  } else if (table === 'modifiers') {
    const m = rec as unknown as Modifier
    await q`INSERT INTO modifiers (id,name,price,cost_price,active)
      VALUES (${m.id},${m.name},${m.price},${m.costPrice ?? 0},${m.active})
      ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,price=EXCLUDED.price,cost_price=EXCLUDED.cost_price,active=EXCLUDED.active`
  } else if (table === 'addons') {
    const a = rec as unknown as Addon
    await q`INSERT INTO addons (id,name,price,cost_price,stock,barcode,active)
      VALUES (${a.id},${a.name},${a.price},${a.costPrice},${a.stock},${a.barcode||''},${a.active})
      ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,price=EXCLUDED.price,cost_price=EXCLUDED.cost_price,stock=EXCLUDED.stock,barcode=EXCLUDED.barcode,active=EXCLUDED.active`
  } else if (table === 'customers') {
    const c = rec as unknown as Customer
    await q`INSERT INTO customers (id,name,phone,email,created_at,loyalty_points,total_spent)
      VALUES (${c.id},${c.name},${c.phone||''},${c.email||''},${c.createdAt},${c.loyaltyPoints},${c.totalSpent})
      ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,phone=EXCLUDED.phone,email=EXCLUDED.email,loyalty_points=EXCLUDED.loyalty_points,total_spent=EXCLUDED.total_spent`
  } else if (table === 'sales') {
    const s = rec as unknown as Sale
    await q`INSERT INTO sales (id,invoice_no,date,customer_id,customer_name,items_json,subtotal,discount,tax,total,amount_paid,change_due,payment_mode,points_earned,points_redeemed,notes)
      VALUES (${s.id},${s.invoiceNo},${s.date},${s.customerId ?? null},${s.customerName ?? null},${JSON.stringify(s.items)},${s.subtotal},${s.discount},${s.tax},${s.total},${s.amountPaid},${s.changeDue},${s.paymentMode},${s.pointsEarned},${s.pointsRedeemed},${s.notes ?? ''})
      ON CONFLICT (id) DO UPDATE SET invoice_no=EXCLUDED.invoice_no,date=EXCLUDED.date,customer_id=EXCLUDED.customer_id,customer_name=EXCLUDED.customer_name,items_json=EXCLUDED.items_json,subtotal=EXCLUDED.subtotal,discount=EXCLUDED.discount,tax=EXCLUDED.tax,total=EXCLUDED.total,amount_paid=EXCLUDED.amount_paid,change_due=EXCLUDED.change_due,payment_mode=EXCLUDED.payment_mode,points_earned=EXCLUDED.points_earned,points_redeemed=EXCLUDED.points_redeemed,notes=EXCLUDED.notes`
  } else if (table === 'rewards') {
    const r = rec as unknown as RewardLedger
    await q`INSERT INTO rewards (id,date,customer_id,customer_name,points,reason)
      VALUES (${r.id},${r.date},${r.customerId ?? null},${r.customerName ?? ''},${r.points},${r.reason})
      ON CONFLICT (id) DO UPDATE SET date=EXCLUDED.date,customer_id=EXCLUDED.customer_id,customer_name=EXCLUDED.customer_name,points=EXCLUDED.points,reason=EXCLUDED.reason`
  } else if (table === 'settings') {
    const s = rec as unknown as AppSettings
    await q`INSERT INTO settings (id,data_json) VALUES (${s.id},${JSON.stringify(s)})
      ON CONFLICT (id) DO UPDATE SET data_json=EXCLUDED.data_json`
  }
}

/** Delete a single row (used when local records are removed). */
export async function deleteRecord(
  table: 'products' | 'items' | 'modifiers' | 'addons' | 'customers' | 'sales' | 'rewards',
  id: number
): Promise<void> {
  const q = await ensureConnected()
  await q.unsafe(`DELETE FROM ${table} WHERE id = ${Number(id)}`)
}

/** Remember the last-used connection string locally (never sent anywhere). */
const NEON_KEY = 'stitchbill-neon-url'
export function saveNeonUrl(url: string) {
  try {
    localStorage.setItem(NEON_KEY, url)
  } catch {
    /* ignore */
  }
}
export function loadNeonUrl() {
  try {
    return localStorage.getItem(NEON_KEY) || ''
  } catch {
    return ''
  }
}
export { currentUrl }
