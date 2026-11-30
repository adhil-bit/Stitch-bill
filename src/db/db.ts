import Dexie, { type EntityTable } from 'dexie'

export interface Product {
  id?: number
  name: string
  category: string
  emoji?: string
  description?: string
  active: boolean
  createdAt: number
  updatedAt: number
}

/**
 * A component of a combo / bundle: either a stock-tracked item or a service
 * (modifier such as an alteration). Services have no stock and add their flat
 * charge to the combo's component value.
 */
export interface ComboComponent {
  kind?: 'item' | 'modifier'
  itemId?: number
  modifierId?: number
  qty: number
  /**
   * Optional per-unit value override used for the combo total and for the
   * revenue split in reports. When absent the catalogue price/service charge
   * is used. This is what makes the split exact for discounted bundles.
   */
  price?: number
}

/** Per-unit value of a combo component (override, else catalogue list price). */
export function componentValue(
  c: ComboComponent,
  all: Array<Pick<Item, 'id' | 'sellingPrice'>>,
  services: Array<Pick<Modifier, 'id' | 'price'>> = []
): number {
  if (c.price != null) return c.price
  if (c.kind === 'modifier' || (c.modifierId && !c.itemId)) {
    return services.find((m) => m.id === c.modifierId)?.price || 0
  }
  return all.find((i) => i.id === c.itemId)?.sellingPrice || 0
}

/**
 * Unit cost of a combo, summed from its stock-tracked components.
 * Services (alterations etc.) carry a charge but no recorded cost, so they add 0.
 */
export function comboCost(
  combo: Pick<Item, 'comboItems'>,
  all: Array<Pick<Item, 'id' | 'costPrice'>>,
  services: Array<Pick<Modifier, 'id' | 'costPrice'>> = []
): number {
  if (!combo.comboItems?.length) return 0
  return combo.comboItems.reduce((sum, c) => {
    if (c.kind === 'modifier' || (c.modifierId && !c.itemId)) {
      const m = services.find((x) => x.id === c.modifierId)
      return sum + (m?.costPrice || 0) * c.qty
    }
    const it = all.find((i) => i.id === c.itemId)
    return sum + (it?.costPrice || 0) * c.qty
  }, 0)
}

/** A reporting row for one sale line, or for one component of a combo line. */
export interface Contribution {
  name: string
  category: string
  qty: number
  revenue: number
}

/**
 * Split a sale line for reporting.
 *
 * Plain lines map to themselves. A combo line is split across its components in
 * proportion to their catalogue list value (item price / service charge), so
 * "category revenue" and "top items" reflect what was actually sold instead of a
 * generic "Combos" bucket. The split sums back to the original line revenue.
 */
export function lineContributions(
  line: SaleItem,
  all: Array<Pick<Item, 'id' | 'name' | 'category' | 'sellingPrice'>>,
  services: Array<Pick<Modifier, 'id' | 'name' | 'price'>> = []
): Contribution[] {
  const lineRevenue = line.price * line.qty
  const comps = line.comboItems || []

  if (comps.length === 0) {
    const it = all.find((i) => i.id === line.itemId)
    return [{ name: line.name, category: it?.category || 'Other', qty: line.qty, revenue: lineRevenue }]
  }

  const valued = comps.map((c) => {
    const it = c.itemId ? all.find((i) => i.id === c.itemId) : undefined
    const mod = it ? undefined : services.find((m) => m.name === c.name)
    const unit = c.price ?? it?.sellingPrice ?? mod?.price ?? 0
    return {
      name: c.name,
      category: it?.category || (mod ? 'Services' : 'Other'),
      units: c.qty,
      value: unit * c.qty
    }
  })

  const totalValue = valued.reduce((a, v) => a + v.value, 0)
  if (totalValue <= 0) {
    // nothing resolvable (e.g. components deleted) — keep the combo line intact
    return [{ name: line.name, category: 'Combos', qty: line.qty, revenue: lineRevenue }]
  }

  return valued.map((v) => ({
    name: v.name,
    category: v.category,
    qty: v.units * line.qty,
    revenue: (v.value / totalValue) * lineRevenue
  }))
}

/** How an item sells: a plain item, a size/colour variant, or a bundle. */
export type ItemType = 'standard' | 'variant' | 'combo'

/** A sellable variant / SKU of a product (one barcode per variant). */
export interface Item {
  id?: number
  productId?: number
  /** Defaults to 'standard' when absent (existing rows). */
  type?: ItemType
  /** For type === 'combo': the bundled items and their quantities. */
  comboItems?: ComboComponent[]
  name: string
  category: string
  size?: string
  color?: string
  material?: string
  sku?: string
  costPrice: number
  sellingPrice: number
  stock: number
  barcode?: string
  createdAt: number
  updatedAt: number
  active: boolean
  /**
   * Modifiers (services) and add-ons offered for this item at billing — the
   * back-office "Modifiers" panel on the item form. `undefined` keeps the
   * legacy behaviour (every active modifier / add-on is offered).
   */
  modifierIds?: number[]
  addonIds?: number[]
}

/** Which modifiers / add-ons the POS offers for an item (legacy rows: all of them). */
export function extrasFor<M extends { id?: number; active: boolean }, A extends { id?: number; active: boolean }>(
  item: Pick<Item, 'modifierIds' | 'addonIds'>,
  modifiers: M[],
  addons: A[]
): { modifiers: M[]; addons: A[] } {
  const mods = modifiers.filter((m) => m.active)
  const adds = addons.filter((a) => a.active)
  return {
    modifiers: item.modifierIds ? mods.filter((m) => item.modifierIds!.includes(m.id ?? -1)) : mods,
    addons: item.addonIds ? adds.filter((a) => item.addonIds!.includes(a.id ?? -1)) : adds
  }
}

/** Chargeable service attached to a bill line (alterations, embroidery, printing). */
export interface Modifier {
  id?: number
  name: string
  /** What the shop charges for the service. */
  price: number
  /** What the service costs the shop (labour / materials) — used for margin. */
  costPrice?: number
  active: boolean
}

/** Optional extra sold with an item (belts, buttons, accessories). */
export interface Addon {
  id?: number
  name: string
  price: number
  costPrice: number
  stock: number
  barcode?: string
  active: boolean
}

export interface Customer {
  id?: number
  name: string
  phone: string
  email?: string
  createdAt: number
  loyaltyPoints: number
  totalSpent: number
}

export interface SaleItem {
  id?: number
  saleId?: number
  itemId?: number
  name: string
  qty: number
  price: number
  cost?: number
  size?: string
  color?: string
  material?: string
  sku?: string
  modifiers?: Array<{ name: string; price: number }>
  addons?: Array<{ name: string; price: number }>
  /** For combo lines: the components that were bundled (sale snapshot). */
  comboItems?: Array<{ itemId?: number; name: string; qty: number; price?: number }>
}

export interface Sale {
  id?: number
  invoiceNo: string
  date: number
  customerId?: number
  customerName?: string
  items: SaleItem[]
  subtotal: number
  discount: number
  tax: number
  total: number
  amountPaid: number
  changeDue: number
  paymentMode: 'cash' | 'card' | 'upi' | 'qr'
  pointsEarned: number
  pointsRedeemed: number
  notes?: string
}

export interface RewardLedger {
  id?: number
  date: number
  customerId?: number
  customerName?: string
  points: number
  reason: string
}

export interface AppSettings {
  id: 'store'
  storeName: string
  tagline: string
  address: string
  phone: string
  gstin: string
  taxRate: number
  currency: string
  upiId: string
  upiName: string
  pointsPerRupee: number
  redeemValue: number // rupees per 100 points
  invoicePrefix: string
  logoEmoji: string
}

export const defaultSettings: AppSettings = {
  id: 'store',
  storeName: 'StitchBill Fashion',
  tagline: 'Clothing Store',
  address: 'Shop 12, Main Market Road',
  phone: '+91 90000 00000',
  gstin: 'GSTIN000000000',
  taxRate: 5,
  currency: '₹',
  upiId: 'stitchbill@upi',
  upiName: 'StitchBill Fashion',
  pointsPerRupee: 1,
  redeemValue: 1,
  invoicePrefix: 'SB',
  logoEmoji: '🧵'
}

export const db = new Dexie('stitchbill') as Dexie & {
  items: EntityTable<Item, 'id'>
  products: EntityTable<Product, 'id'>
  modifiers: EntityTable<Modifier, 'id'>
  addons: EntityTable<Addon, 'id'>
  customers: EntityTable<Customer, 'id'>
  sales: EntityTable<Sale, 'id'>
  rewards: EntityTable<RewardLedger, 'id'>
  settings: EntityTable<AppSettings, 'id'>
}

db.version(1).stores({
  items: '++id, name, category, barcode, active, createdAt',
  customers: '++id, name, phone',
  sales: '++id, invoiceNo, date, customerId',
  rewards: '++id, date, customerId',
  settings: 'id'
})
// v2: explicit client-generated ids (needed so the sync bridge knows the
// primary key before the record is written — auto-increment ids are only
// assigned after the 'creating' hook fires).
db.version(2)
  .stores({
    items: 'id, name, category, barcode, active, createdAt',
    customers: 'id, name, phone',
    sales: 'id, invoiceNo, date, customerId',
    rewards: 'id, date, customerId',
    settings: 'id'
  })
  .upgrade(async () => {})
// v3: products, modifiers, add-ons + item productId/sku/material columns
// (existing rows keep working; new fields default to undefined).
db.version(3)
  .stores({
    items:
      'id, productId, name, category, size, color, material, sku, barcode, active, createdAt',
    products: 'id, name, category, active, createdAt',
    modifiers: 'id, name, active',
    addons: 'id, name, active',
    customers: 'id, name, phone',
    sales: 'id, invoiceNo, date, customerId',
    rewards: 'id, date, customerId',
    settings: 'id'
  })
  .upgrade(async () => {})

// v4: item type (standard/variant/combo) + combo components.
db.version(4)
  .stores({
    items:
      'id, productId, type, name, category, size, color, material, sku, barcode, active, createdAt',
    products: 'id, name, category, active, createdAt',
    modifiers: 'id, name, active',
    addons: 'id, name, active',
    customers: 'id, name, phone',
    sales: 'id, invoiceNo, date, customerId',
    rewards: 'id, date, customerId',
    settings: 'id'
  })
  .upgrade(async () => {})

/**
 * Monotonic, persisted per-table id generator (offline-safe).
 * Counters are seeded from the max existing id at startup.
 */
const COUNTERS_KEY = 'stitchbill-id-counters'
const counters: Record<string, number> = {}

function loadCounters() {
  try {
    Object.assign(counters, JSON.parse(localStorage.getItem(COUNTERS_KEY) || '{}'))
  } catch {
    /* ignore */
  }
}
function persistCounters() {
  try {
    localStorage.setItem(COUNTERS_KEY, JSON.stringify(counters))
  } catch {
    /* ignore */
  }
}
loadCounters()

export function genId(table: string): number {
  counters[table] = (counters[table] || 0) + 1
  persistCounters()
  return counters[table]
}

/** Seed each counter from the highest existing id in that table. */
export async function initIds() {
  loadCounters()
  for (const t of ['items', 'products', 'modifiers', 'addons', 'customers', 'sales', 'rewards'] as const) {
    try {
      const last = await (db as any)[t].orderBy('id').last()
      if (last && last.id && Number(last.id) > (counters[t] || 0)) {
        counters[t] = Number(last.id)
      }
    } catch {
      /* ignore */
    }
  }
  persistCounters()
}

export async function seedSettings() {
  const existing = await db.settings.get('store')
  if (!existing) await db.settings.put(defaultSettings)
}

export async function nextInvoiceNo(prefix = 'SB') {
  const today = new Date()
  const ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const count = await db.sales.count()
  const seq = String((count % 900) + 100)
  return `${prefix}${ymd}${seq}`
}

export function fmtMoney(n: number, currency = '₹') {
  return `${currency}${n.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
}

export function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function fmtDateTime(ts: number) {
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export function startOfDay(d = new Date()) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x.getTime()
}

export function startOfMonth(d = new Date()) {
  const x = new Date(d)
  x.setDate(1)
  x.setHours(0, 0, 0, 0)
  return x.getTime()
}

export function startOfWeek(d = new Date()) {
  const x = new Date(d)
  const dow = (x.getDay() + 6) % 7 // Monday first
  x.setDate(x.getDate() - dow)
  x.setHours(0, 0, 0, 0)
  return x.getTime()
}
