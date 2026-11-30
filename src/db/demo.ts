import { comboCost, db, genId, type Item, type Customer, type Sale, type Product, type Modifier, type Addon } from './db'

const PRODUCT_CATEGORIES = ['Shirts', 'T-Shirts', 'Jeans', 'Trousers', 'Kurtas', 'Sarees', 'Dresses', 'Kids Wear', 'Accessories', 'Footwear', 'Innerwear', 'Other']

/** Map a demo item's legacy `category` to one of the demo product names. */
function productNameForCategory(category: string): string | undefined {
  switch (category) {
    case 'Shirts':
      return 'Classic Shirt'
    case 'T-Shirts':
      return 'Casual T-Shirt'
    case 'Jeans':
      return 'Denim Jeans'
    case 'Kurtas':
      return 'Kurta Set'
    case 'Sarees':
    case 'Dresses':
      return 'Sarees & Dresses'
    case 'Kids Wear':
      return 'Kids Corner'
    case 'Footwear':
      return 'Footwear'
    case 'Innerwear':
      return 'Innerwear'
    default:
      return 'Outerwear'
  }
}

const DEMO_PRODUCTS: Array<Omit<Product, 'id' | 'active' | 'createdAt' | 'updatedAt'>> = [
  { name: 'Classic Shirt', category: 'Shirts', emoji: '👔', description: 'Cotton casual & formal shirts' },
  { name: 'Casual T-Shirt', category: 'T-Shirts', emoji: '👕', description: 'Slim-fit everyday tees' },
  { name: 'Denim Jeans', category: 'Jeans', emoji: '👖', description: 'Stretch denim jeans' },
  { name: 'Kurta Set', category: 'Kurtas', emoji: '🫴', description: 'Indo-western kurtas & kurtis' },
  { name: 'Sarees & Dresses', category: 'Sarees', emoji: '🥻', description: 'Sarees, maxi dresses' },
  { name: 'Kids Corner', category: 'Kids Wear', emoji: '🧒', description: 'Kids wear' },
  { name: 'Outerwear', category: 'Other', emoji: '🧥', description: 'Jackets & sweaters' },
  { name: 'Footwear', category: 'Footwear', emoji: '👟', description: 'Shoes & more' },
  { name: 'Innerwear', category: 'Innerwear', emoji: '🧦', description: 'Socks & essentials' },
  { name: 'Accessories', category: 'Accessories', emoji: '🧣', description: 'Scarves & belts' }
]

const DEMO_MODIFIERS: Array<Omit<Modifier, 'id' | 'active'>> = [
  { name: 'Alterations', price: 150, costPrice: 40 },
  { name: 'Embroidery', price: 120, costPrice: 30 },
  { name: 'Printing', price: 80, costPrice: 25 }
]

const DEMO_ADDONS: Array<Omit<Addon, 'id' | 'active'>> = [
  { name: 'Leather Belt', price: 499, costPrice: 300, stock: 10, barcode: 'AD1001' },
  { name: 'Decorative Buttons (set)', price: 149, costPrice: 60, stock: 40, barcode: 'AD1002' },
  { name: 'Pocket Square', price: 199, costPrice: 90, stock: 25, barcode: 'AD1003' },
  { name: 'Shoe Laces (pair)', price: 79, costPrice: 25, stock: 50, barcode: 'AD1004' }
]

const DEMO_ITEMS: Array<Omit<Item, 'id' | 'createdAt' | 'updatedAt' | 'active'>> = [
  { name: 'Cotton Casual Shirt', category: 'Shirts', productId: 1, size: 'M', color: 'Sky Blue', material: 'Cotton', sku: 'SHT-M-SKY-COT', costPrice: 420, sellingPrice: 699, stock: 24, barcode: 'SB1001' },
  { name: 'Slim Fit T-Shirt', category: 'T-Shirts', productId: 2, size: 'L', color: 'Black', material: 'Cotton', sku: 'TEE-L-BLK-COT', costPrice: 180, sellingPrice: 349, stock: 40, barcode: 'SB1002' },
  { name: 'Slim Jeans (Stretch)', category: 'Jeans', productId: 3, size: '32', color: 'Indigo', material: 'Stretch Denim', sku: 'JNS-32-IND-DEN', costPrice: 620, sellingPrice: 1099, stock: 15, barcode: 'SB1003' },
  { name: 'Formal Trousers', category: 'Trousers', productId: 1, size: '34', color: 'Grey', material: 'Polyester', sku: 'TRS-34-GRY-POL', costPrice: 700, sellingPrice: 1299, stock: 12, barcode: 'SB1004' },
  { name: 'Kurti with Palazzo', category: 'Kurtas', productId: 4, size: 'M', color: 'Maroon', material: 'Cotton', sku: 'KRT-M-MRN-COT', costPrice: 480, sellingPrice: 899, stock: 8, barcode: 'SB1005' },
  { name: 'Banarasi Saree', category: 'Sarees', productId: 5, size: 'Free', color: 'Gold', material: 'Silk', sku: 'SRE-FR-GLD-SLK', costPrice: 1450, sellingPrice: 2599, stock: 5, barcode: 'SB1006' },
  { name: 'Embroidered Kurta', category: 'Kurtas', productId: 4, size: 'XL', color: 'White', material: 'Cotton', sku: 'KRT-XL-WHT-COT', costPrice: 750, sellingPrice: 1399, stock: 10, barcode: 'SB1007' },
  { name: 'Printed Maxi Dress', category: 'Dresses', productId: 5, size: 'S', color: 'Floral', material: 'Crepe', sku: 'MXD-S-FLR-CRP', costPrice: 540, sellingPrice: 999, stock: 14, barcode: 'SB1008' },
  { name: 'Kids Cotton T-Shirt', category: 'Kids Wear', productId: 6, size: '8Y', color: 'Yellow', material: 'Cotton', sku: 'KID-8Y-YEL-COT', costPrice: 120, sellingPrice: 249, stock: 30, barcode: 'SB1009' },
  { name: 'Denim Jacket', category: 'Accessories', productId: 7, size: 'M', color: 'Blue', material: 'Denim', sku: 'JKT-M-BLU-DEN', costPrice: 850, sellingPrice: 1599, stock: 7, barcode: 'SB1010' },
  { name: 'Silk Scarf', category: 'Accessories', productId: 10, size: 'Free', color: 'Multicolor', material: 'Silk', sku: 'SCF-FR-MLT-SLK', costPrice: 160, sellingPrice: 349, stock: 22, barcode: 'SB1011' },
  { name: 'Sports Shoes', category: 'Footwear', productId: 8, size: 'UK 9', color: 'White', material: 'Mesh', sku: 'SHO-UK9-WHT-MSH', costPrice: 950, sellingPrice: 1799, stock: 4, barcode: 'SB1012' },
  { name: 'Socks (Pair)', category: 'Innerwear', productId: 9, size: 'Free', color: 'Grey', material: 'Cotton', sku: 'SCK-FR-GRY-COT', costPrice: 40, sellingPrice: 99, stock: 60, barcode: 'SB1013' },
  { name: 'Winter Sweater', category: 'Other', productId: 7, size: 'L', color: 'Navy', material: 'Wool', sku: 'SWT-L-NVY-WOL', costPrice: 480, sellingPrice: 949, stock: 3, barcode: 'SB1014' }
]

const DEMO_CUSTOMERS: Array<Omit<Customer, 'id' | 'createdAt' | 'loyaltyPoints' | 'totalSpent'>> = [
  { name: 'Priya Sharma', phone: '+91 98100 12345', email: 'priya@example.com' },
  { name: 'Rahul Verma', phone: '+91 99200 55667', email: '' },
  { name: 'Anita Desai', phone: '+91 98330 88990', email: 'anita@example.com' },
  { name: 'Vikram Singh', phone: '+91 98110 22445', email: '' }
]

/** Generates demo bills over the last 14 days (safe to run repeatedly with a fresh DB). */
export async function loadDemoData(): Promise<number> {
  const itemCount = await db.items.count()
  const custCount = await db.customers.count()
  const saleCount = await db.sales.count()
  const prodCount = await db.products.count()
  if (itemCount > 0 || custCount > 0 || saleCount > 0 || prodCount > 0) {
    throw new Error('Database already has data — clear it first (Settings → Restore with an empty file) or use a fresh install')
  }

  const now = Date.now()

  // Products first (so variants can reference productId)
  const productIds: Record<string, number> = {}
  const products: Product[] = DEMO_PRODUCTS.map((p, i) => ({
    id: genId('products'),
    ...p,
    active: true,
    createdAt: now - i * 60000,
    updatedAt: now - i * 60000
  }))
  const prodKeys = await db.products.bulkAdd(products, { allKeys: true })
  DEMO_PRODUCTS.forEach((p, i) => {
    productIds[p.name] = prodKeys[i] ?? products[i].id ?? i + 1
  })

  const items: Item[] = DEMO_ITEMS.map((it, i) => ({
    id: genId('items'),
    type: 'variant' as const,
    ...it,
    productId: productIds[productNameForCategory(it.category) ?? ''] ?? undefined,
    createdAt: now - i * 60000,
    updatedAt: now - i * 60000,
    active: true
  }))
  const ids = await db.items.bulkAdd(items, { allKeys: true })

  // Demo combos: bundles priced below the sum of their components.
  const combos: Item[] = [
    {
      id: genId('items'),
      type: 'combo',
      name: 'Office Starter Combo',
      category: 'Combos',
      comboItems: [
        { itemId: ids[0] ?? 0, qty: 1 }, // Cotton Casual Shirt
        { itemId: ids[3] ?? 0, qty: 1 }, // Formal Trousers
        { itemId: ids[12] ?? 0, qty: 2 } // Socks
      ],
      costPrice: 0, // derived below from component cost prices
      sellingPrice: 1899,
      stock: 0,
      createdAt: now,
      updatedAt: now,
      active: true
    },
    {
      id: genId('items'),
      type: 'combo',
      name: 'Festive Gift Combo',
      category: 'Combos',
      comboItems: [
        { itemId: ids[5] ?? 0, qty: 1 }, // Banarasi Saree
        { itemId: ids[10] ?? 0, qty: 1 } // Silk Scarf
      ],
      costPrice: 0, // derived below from component cost prices
      sellingPrice: 2799,
      stock: 0,
      createdAt: now,
      updatedAt: now,
      active: true
    }
  ]
  // derive combo cost from the components that were just created
  for (const c of combos) c.costPrice = comboCost(c, items)
  const comboIds = await db.items.bulkAdd(combos, { allKeys: true })

  const customers: Customer[] = DEMO_CUSTOMERS.map((c, i) => ({
    id: genId('customers'),
    ...c,
    createdAt: now - (30 - i) * 86400000,
    loyaltyPoints: 0,
    totalSpent: 0
  }))
  const custIds = await db.customers.bulkAdd(customers, { allKeys: true })

  const sales: Sale[] = []
  let saleSeq = 0
  for (let d = 13; d >= 0; d--) {
    const day = new Date(now - d * 86400000)
    const billsToday = 2 + Math.floor(Math.random() * 4)
    for (let b = 0; b < billsToday; b++) {
      saleSeq++
      // pick 1-3 random items
      const used = new Set<number>()
      const n = 1 + Math.floor(Math.random() * 3)
      const lines = []
      for (let k = 0; k < n; k++) {
        let idx = Math.floor(Math.random() * items.length)
        while (used.has(idx)) idx = Math.floor(Math.random() * items.length)
        used.add(idx)
        const it = items[idx]
        const qty = 1 + Math.floor(Math.random() * 2)
        lines.push({ itemId: ids[idx], name: it.name, qty, price: it.sellingPrice, cost: it.costPrice })
      }
      const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
      const discountPct = Math.random() < 0.3 ? 5 : 0
      const discount = (subtotal * discountPct) / 100
      const tax = ((subtotal - discount) * 5) / 100
      const total = subtotal - discount + tax
      const mode = (['cash', 'cash', 'upi', 'card'] as const)[Math.floor(Math.random() * 4)]
      const useCustomer = Math.random() < 0.7 ? custIds[Math.floor(Math.random() * custIds.length)] : undefined
      const ts = new Date(day)
      ts.setHours(10 + Math.floor(Math.random() * 9), Math.floor(Math.random() * 60), 0, 0)
      sales.push({
        id: genId('sales'),
        invoiceNo: `SB${new Date(ts).getFullYear()}${String(new Date(ts).getMonth() + 1).padStart(2, '0')}${String(new Date(ts).getDate()).padStart(2, '0')}${String(saleSeq + 100).padStart(4, '0')}`,
        date: ts.getTime(),
        customerId: useCustomer,
        customerName: useCustomer ? customers[custIds.indexOf(useCustomer)].name : undefined,
        items: lines,
        subtotal,
        discount,
        tax,
        total,
        amountPaid: Math.ceil(total / 100) * 100,
        changeDue: 0,
        paymentMode: mode,
        pointsEarned: Math.floor(total),
        pointsRedeemed: 0
      })
    }
  }
  await db.sales.bulkAdd(sales)

  // modifiers + add-ons
  const seededModifiers: Modifier[] = DEMO_MODIFIERS.map((m) => ({
    id: genId('modifiers'),
    ...m,
    active: true
  }))
  const modIds = await db.modifiers.bulkAdd(seededModifiers, { allKeys: true })
  await db.addons.bulkAdd(
    DEMO_ADDONS.map((a, i) => ({
      id: genId('addons'),
      ...a,
      active: true
    }))
  )

  // The festive combo includes a free alteration, showing that bundles can hold
  // services (no stock) as well as items.
  const festive = comboIds[1] ?? combos[1].id
  const alteration = modIds[0] ?? 0
  if (festive && alteration) {
    const comboItems = [...(combos[1].comboItems || []), { kind: 'modifier' as const, modifierId: alteration, qty: 1 }]
    await db.items.update(festive, {
      comboItems,
      // service costs now count too (item components + bundled services)
      costPrice: comboCost({ comboItems }, items, seededModifiers),
      updatedAt: now
    })
  }

  // compute customer totals + points from demo sales
  for (let i = 0; i < customers.length; i++) {
    const cid = custIds[i]
    const spent = sales.filter((s) => s.customerId === cid).reduce((s, x) => s + x.total, 0)
    const pts = sales.filter((s) => s.customerId === cid).reduce((s, x) => s + x.pointsEarned, 0)
    await db.customers.update(cid, { totalSpent: spent, loyaltyPoints: pts })
  }
  // seed a rewards ledger for realism
  for (let i = 0; i < customers.length; i++) {
    const cid = custIds[i]
    const pts = sales.filter((s) => s.customerId === cid).reduce((s, x) => s + x.pointsEarned, 0)
    if (pts > 0) {
      await db.rewards.add({
        id: genId('rewards'),
        date: now,
        customerId: cid,
        customerName: customers[i].name,
        points: pts,
        reason: 'Demo: points from past bills'
      })
    }
  }

  return sales.length
}