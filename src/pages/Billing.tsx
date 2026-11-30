import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Add24Regular,
  Delete24Regular,
  Subtract24Regular,
  Cart24Regular,
  Receipt24Regular,
  PersonAdd24Regular,
  Search24Regular,
  Money24Regular,
  Print24Regular,
  Star24Regular,
  Payment24Regular,
  Alert24Regular,
  Checkmark24Regular,
  ScanCamera24Regular,
  Wand24Regular
} from '../components/icons'
import { db, fmtMoney, genId, startOfDay, comboCost, type ComboComponent, type Sale, type SaleItem, type Item, type Customer, type Modifier, type Addon } from '../db/db'
import { Dialog } from '../components/Dialog'
import { Receipt } from '../components/Receipt'
import { useToast } from '../components/Toast'
import { useSettings } from '../hooks/useSettings'
import { PageHeader } from '../components/ui'
import { categoryEmoji } from '../lib/catalogue'

interface CartLine {
  item: Item
  qty: number
  modifiers: Modifier[]
  addons: Addon[]
}

export default function BillingPage() {
  const toast = useToast()
  const { settings } = useSettings()
  const [tick, setTick] = useState(0)

  const items = useLiveQuery(() => db.items.toArray(), []) ?? []
  const customers = useLiveQuery(() => db.customers.toArray(), []) ?? []
  const modifiers = useLiveQuery(() => db.modifiers.toArray(), []) ?? []
  const addons = useLiveQuery(() => db.addons.toArray(), []) ?? []
  const _todaySales = useLiveQuery(() => db.sales.where('date').aboveOrEqual(startOfDay()).toArray(), []) ?? []

  // Combos keep a virtual stock of 0 — their availability comes from components
  // (see available()), so they must still appear in the POS grid.
  const activeItems = useMemo(
    () => items.filter((i) => i.active && ((i.type || 'standard') === 'combo' || i.stock > 0)),
    [items, tick]
  )
  const activeModifiers = modifiers.filter((m) => m.active)
  const activeAddons = addons.filter((a) => a.active && a.stock > 0)

  const [cart, setCart] = useState<CartLine[]>([])
  const [search, setSearch] = useState('')
  const [scan, setScan] = useState('')
  const [customerId, setCustomerId] = useState<number | undefined>()
  const [discountPct, setDiscountPct] = useState(0)
  const [paymentMode, setPaymentMode] = useState<'cash' | 'card' | 'upi' | 'qr'>('cash')
  const [amountPaid, setAmountPaid] = useState(0)
  const [showPay, setShowPay] = useState(false)
  const [savedSale, setSavedSale] = useState<Sale | null>(null)
  const [showMini, setShowMini] = useState(false)
  // "extras" dialog — attach modifiers / add-ons to the line being added
  const [extrasFor, setExtrasFor] = useState<Item | null>(null)
  const [chosenMods, setChosenMods] = useState<Modifier[]>([])
  const [chosenAddons, setChosenAddons] = useState<Addon[]>([])

  function printReceipt() {
    setShowMini(true)
    setTimeout(() => window.print(), 150)
  }

  const selectedCustomer = customers.find((c) => c.id === customerId)

  // Unit price = selling price + modifiers + add-ons (per unit)
  const linePrice = (l: CartLine) =>
    l.item.sellingPrice + l.modifiers.reduce((s, m) => s + m.price, 0) + l.addons.reduce((s, a) => s + a.price, 0)

  const subtotal = useMemo(() => cart.reduce((s, l) => s + linePrice(l) * l.qty, 0), [cart])
  const discountAmt = (subtotal * discountPct) / 100
  const taxable = subtotal - discountAmt
  const tax = (taxable * settings.taxRate) / 100
  const total = taxable + tax
  const maxRedeem = selectedCustomer ? Math.min(selectedCustomer.loyaltyPoints, Math.floor(total * 10)) : 0
  const [redeemPoints, setRedeemPoints] = useState(0)
  const redeemCut = redeemPoints > 0 ? (redeemPoints / 100) * settings.redeemValue : 0
  const grandTotal = Math.max(0, total - redeemCut)

  /** Sellable units for an item: combos are limited by their scarcest component. */
  const isServiceComp = (c: ComboComponent) => c.kind === 'modifier' || (!!c.modifierId && !c.itemId)

  function available(item: Item): number {
    if ((item.type || 'standard') !== 'combo' || !item.comboItems?.length) return item.stock
    let min = Number.POSITIVE_INFINITY
    for (const c of item.comboItems) {
      if (isServiceComp(c)) continue // services are never stock-limited
      const comp = items.find((i) => i.id === c.itemId)
      min = Math.min(min, comp ? Math.floor(comp.stock / Math.max(1, c.qty)) : 0)
    }
    return Number.isFinite(min) ? min : item.stock
  }

  /** Display name for a combo component (item or bundled service). */
  function componentLabel(c: ComboComponent): string {
    if (isServiceComp(c)) {
      const m = modifiers.find((x) => x.id === c.modifierId)
      return m ? `${m.name} ×${c.qty}` : `service ×${c.qty}`
    }
    const it = items.find((x) => x.id === c.itemId)
    return it ? `${it.name} ×${c.qty}` : `item ×${c.qty}`
  }

  function addLine(item: Item, mods: Modifier[], adds: Addon[]) {
    setCart((c) => {
      const ex = c.find((l) => l.item.id === item.id && sameExtras(l, mods, adds))
      if (ex) {
        const stock = available(item)
        if (ex.qty >= stock) {
          toast(`Only ${stock} available`, <Alert24Regular />)
          return c
        }
        return c.map((l) => (l === ex ? { ...l, qty: l.qty + 1 } : l))
      }
      return [...c, { item, qty: 1, modifiers: mods, addons: adds }]
    })
  }
  function addToCart(item: Item) {
    // Fast path: tap = add straight away; modifiers/add-ons attach via the ✂️ extras button.
    addLine(item, [], [])
  }
  function openExtras(item: Item) {
    setExtrasFor(item)
    setChosenMods([])
    setChosenAddons([])
  }

  function setQty(id: number | undefined, qty: number) {
    if (!id) return
    setCart((c) =>
      c
        .map((l) => (l.item.id !== id ? l : { ...l, qty: Math.max(0, Math.min(qty, available(l.item))) }))
        .filter((l) => l.qty > 0)
    )
  }

  const changeDue = Math.max(0, amountPaid - grandTotal)

  // ---- scan handling (USB scanner types + Enter, or camera via BarcodeInput onChange) ----
  function handleScan(code: string) {
    const clean = String(code || '').trim()
    if (!clean) return
    const hit = activeItems.find((i) => (i.barcode || '').toLowerCase() === clean.toLowerCase() || (i.sku || '').toLowerCase() === clean.toLowerCase())
    if (!hit) {
      toast(`No item with barcode ${clean}`, <Alert24Regular />)
      return
    }
    addToCart(hit)
    setScan('')
  }

  async function checkout() {
    if (cart.length === 0) return toast('Cart is empty', <Alert24Regular />)
    const seq = (await db.sales.count()) + 1
    const invoiceNo = `${settings.invoicePrefix}${new Date().getFullYear()}${
      String(new Date().getMonth() + 1).padStart(2, '0')
    }${String(new Date().getDate()).padStart(2, '0')}${String((seq % 9999) + 1).padStart(4, '0')}`

    const saleItems: SaleItem[] = cart.map((l) => ({
      itemId: l.item.id,
      name: l.item.name,
      sku: l.item.sku || l.item.barcode,
      qty: l.qty,
      price: linePrice(l),
      // combos report the summed component cost so profit stays honest
      cost:
        (l.item.type || 'standard') === 'combo' ? comboCost(l.item, items, modifiers) : l.item.costPrice,
      size: l.item.size,
      color: l.item.color,
      material: l.item.material,
      modifiers: l.modifiers.map((m) => ({ name: m.name, price: m.price })),
      addons: l.addons.map((a) => ({ name: a.name, price: a.price })),
      comboItems:
        (l.item.type || 'standard') === 'combo'
          ? (l.item.comboItems || [])
              .map((c) => {
                const service = isServiceComp(c)
                const comp = service
                  ? modifiers.find((m) => m.id === c.modifierId)
                  : items.find((i) => i.id === c.itemId)
                if (!comp) return null
                const unit = c.price ?? (service ? (comp as Modifier).price : (comp as Item).sellingPrice)
                return { itemId: c.itemId, name: comp.name, qty: c.qty, price: unit }
              })
              .filter(Boolean) as Array<{ itemId?: number; name: string; qty: number; price?: number }>
          : undefined
    }))

    const pointsEarned = Math.floor(grandTotal * settings.pointsPerRupee)

    const sale: Sale = {
      id: genId('sales'),
      invoiceNo,
      date: Date.now(),
      customerId,
      customerName: selectedCustomer?.name,
      items: saleItems,
      subtotal,
      discount: discountAmt,
      tax,
      total: grandTotal,
      amountPaid,
      changeDue,
      paymentMode,
      pointsEarned,
      pointsRedeemed: redeemPoints
    }

    await db.transaction('rw', db.sales, db.items, db.addons, db.customers, db.rewards, async () => {
      const id = await db.sales.add(sale)
      for (const l of cart) {
        if ((l.item.type || 'standard') === 'combo' && l.item.comboItems?.length) {
          // Deduct each bundled component (qty × combo qty); the combo row's own
          // stock is virtual and stays untouched.
          for (const c of l.item.comboItems) {
            if (isServiceComp(c)) continue // services have no stock
            const comp = await db.items.get(c.itemId)
            if (comp?.id) {
              await db.items.update(comp.id, {
                stock: Math.max(0, comp.stock - c.qty * l.qty),
                updatedAt: Date.now()
              })
            }
          }
        } else if (l.item.id) {
          await db.items.update(l.item.id, { stock: l.item.stock - l.qty, updatedAt: Date.now() })
        }
        // deduct add-on stocks too
        await Promise.all(
          l.addons.map((a) => a.id && a.id > 0 && db.addons.update(a.id, { stock: Math.max(0, a.stock - l.qty) }))
        )
      }
      const cust: Customer | undefined = await (customerId ? db.customers.get(customerId) : undefined)
      if (cust?.id) {
        await db.customers.update(cust.id, {
          loyaltyPoints: cust.loyaltyPoints + pointsEarned - redeemPoints,
          totalSpent: cust.totalSpent + grandTotal
        })
        await db.rewards.add({
          id: genId('rewards'),
          date: Date.now(),
          customerId: cust.id,
          customerName: cust.name,
          points: pointsEarned - redeemPoints,
          reason: redeemPoints ? `Bill ${invoiceNo} (${pointsEarned} earned − ${redeemPoints} redeemed)` : `Bill ${invoiceNo}`
        })
      }
      setSavedSale({ ...sale, id })
    })

    toast(`${grandTotal > 0 ? fmtMoney(grandTotal, settings.currency) : 'Free'} bill saved`, <Checkmark24Regular />)
    setCart([])
    setCustomerId(undefined)
    setDiscountPct(0)
    setAmountPaid(0)
    setRedeemPoints(0)
    setPaymentMode('cash')
    setShowPay(false)
    setShowMini(true)
    setTick((t) => t + 1)
  }

  useEffect(() => {
    if (cart.length > 0) setShowMini(true)
  }, [cart.length])

  const filtered = activeItems.filter((it) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      it.name.toLowerCase().includes(q) ||
      it.category.toLowerCase().includes(q) ||
      (it.sku || '').toLowerCase().includes(q) ||
      (it.barcode || '').toLowerCase().includes(q)
    )
  })

  const extrasUnitAdd = chosenMods.reduce((s, m) => s + m.price, 0) + chosenAddons.reduce((s, a) => s + a.price, 0)

  return (
    <div>
      <PageHeader
        title="Billing"
        subtitle="Tap a product to add it · scan a barcode to bill instantly"
        actions={
          <button className="fbtn fbtn--secondary" onClick={() => setShowMini((v) => !v)}>
            <Cart24Regular /> Cart {cart.length > 0 && `(${cart.reduce((s, l) => s + l.qty, 0)})`}
          </button>
        }
      />

      {/* Scan bar */}
      <div className="scanbar">
        <ScanCamera24Regular className="scanbar-ic" />
        <input
          className="finput scanbar-input"
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleScan(scan)
          }}
          placeholder="Scan barcode (USB scanner or type) then press Enter…"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <button className="fbtn fbtn--primary fbtn--sm" onClick={() => handleScan(scan)}>
          Add
        </button>
      </div>
      <div className="cols-main-side">
        {/* Items */}
        <div>
          <div className="searchbox mb-16" style={{ maxWidth: 420 }}>
            <Search24Regular />
            <input placeholder="Search products, SKU or barcode…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {filtered.length === 0 ? (
            <div className="fcard empty-state">
              <div className="e-ico">🧺</div>
              <h4>No items to bill</h4>
              <p>Add items from the Products page first.</p>
            </div>
          ) : (
            <div className="grid grid-3">
              {filtered.map((it) => (
                <div key={it.id} className="tile-wrap">
                  <button className="item-tile" onClick={() => addToCart(it)} disabled={available(it) <= 0}>
                    <div className="item-thumb" style={{ height: 64 }}>
                      {it.type === 'combo' ? '🎁' : categoryEmoji(it.category)}
                      {it.type === 'combo' ? (
                        <span className="fchip fchip--purple oob" style={{ fontSize: 10, height: 20 }}>
                          Combo
                        </span>
                      ) : (
                        available(it) <= 5 && (
                          <span className="fchip fchip--amber oob" style={{ fontSize: 10, height: 20 }}>
                            {available(it)} left
                          </span>
                        )
                      )}
                    </div>
                    <div className="i-name" style={{ fontSize: 12, minHeight: 30, WebkitLineClamp: 2 }}>
                      {it.name}
                    </div>
                    <div className="i-meta row gap-4" style={{ flexWrap: 'wrap' }}>
                      {it.size && <span className="fchip" style={{ fontSize: 10, height: 18 }}>📏 {it.size}</span>}
                      {it.material && <span className="fchip" style={{ fontSize: 10, height: 18 }}>🧵 {it.material}</span>}
                    </div>
                    <div className="i-price-row">
                      <span className="i-price" style={{ fontSize: 13 }}>
                        {fmtMoney(it.sellingPrice, settings.currency)}
                      </span>
                      <Add24Regular width={16} height={16} color="var(--fluent-blue)" />
                    </div>
                  </button>
                  {(activeModifiers.length > 0 || activeAddons.length > 0) && (
                    <button
                      className="tile-extras"
                      onClick={() => openExtras(it)}
                      disabled={available(it) <= 0}
                      title="Add with alterations / add-ons"
                    >
                      ✂️ Customise
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Cart */}
        <div className="fcard fcard--pad" id="cart-panel">
          <div className="fcard-title fcard-title--md">
            <Receipt24Regular /> Current bill
          </div>

          <div className="customer-pill mb-16">
            {selectedCustomer ? (
              <div>
                <div className="text-bold">{selectedCustomer.name}</div>
                <div className="text-sm text-secondary">
                  {selectedCustomer.phone} · ⭐ {selectedCustomer.loyaltyPoints} pts
                </div>
              </div>
            ) : (
              <div className="text-secondary text-sm">Walk-in customer (no loyalty)</div>
            )}
            <button className="fbtn fbtn--sm fbtn--secondary" onClick={() => setCustomerId(undefined)}>
              {selectedCustomer ? 'Remove' : 'Select'}
            </button>
          </div>
          {!selectedCustomer && (
            <div className="row gap-4 mb-16" style={{ alignItems: 'center' }}>
              <select
                className="finput flex-1"
                value={''}
                onChange={(e) =>
                  setCustomerId(e.target.value ? Number(e.target.value) : undefined)
                }
              >
                <option value="">— Select customer (optional) —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
              <LinkToAddCustomer />
            </div>
          )}

          {cart.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <div className="e-ico" style={{ fontSize: 32 }}>🛒</div>
              <p className="text-sm">Tap products or scan their barcode to add them here.</p>
            </div>
          ) : (
            <>
              <div style={{ maxHeight: 300, overflowY: 'auto' }} className="mb-16">
                {cart.map((l) => {
                  const unit = linePrice(l)
                  return (
                    <div key={`${l.item.id}-${l.modifiers.map((m) => m.id).join(',')}-${l.addons.map((a) => a.id).join(',')}`} className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--n-3)' }}>
                      <div className="flex-1">
                        <div className="text-sm text-bold" style={{ lineHeight: 1.3 }}>
                          {l.item.name}
                        </div>
                        {l.modifiers.length > 0 && (
                          <div className="text-xs text-secondary">✂️ {l.modifiers.map((m) => `${m.name}+${fmtMoney(m.price, settings.currency)}`).join(', ')}</div>
                        )}
                        {l.addons.length > 0 && (
                          <div className="text-xs text-secondary">➕ {l.addons.map((a) => `${a.name}+${fmtMoney(a.price, settings.currency)}`).join(', ')}</div>
                        )}
                        {l.item.type === 'combo' && l.item.comboItems?.length ? (
                          <div className="text-xs text-secondary">
                            🎁{' '}
                            {l.item.comboItems.map(componentLabel).join(' · ')}
                          </div>
                        ) : null}
                        <div className="text-sm text-secondary">
                          {fmtMoney(unit, settings.currency)} × {l.qty} ={' '}
                          <b>{fmtMoney(unit * l.qty, settings.currency)}</b>
                        </div>
                      </div>
                      <div className="row gap-4">
                        <button className="fbtn fbtn--icon fbtn--sm" style={{ height: 28, width: 28 }} onClick={() => setQty(l.item.id, l.qty - 1)}>
                          <Subtract24Regular width={14} height={14} />
                        </button>
                        <span className="text-bold tnum" style={{ minWidth: 22, textAlign: 'center' }}>{l.qty}</span>
                        <button className="fbtn fbtn--icon fbtn--sm" style={{ height: 28, width: 28 }} onClick={() => setQty(l.item.id, l.qty + 1)}>
                          <Add24Regular width={14} height={14} />
                        </button>
                        <button className="fbtn fbtn--icon fbtn--sm fbtn--danger" style={{ height: 28, width: 28 }} onClick={() => setQty(l.item.id, 0)}>
                          <Delete24Regular width={14} height={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="finput-wrap">
                <label>Discount %</label>
                <input
                  className="finput"
                  type="number"
                  min={0}
                  max={100}
                  value={discountPct || ''}
                  placeholder="0"
                  onChange={(e) => setDiscountPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                />
              </div>
              {selectedCustomer && selectedCustomer.loyaltyPoints > 0 && (
                <div className="finput-wrap">
                  <label>
                    Redeem loyalty points (have {selectedCustomer.loyaltyPoints} · 100 pts = {settings.redeemValue}{' '}
                    {settings.currency})
                  </label>
                  <input
                    className="finput"
                    type="number"
                    min={0}
                    max={selectedCustomer.loyaltyPoints}
                    value={redeemPoints || ''}
                    placeholder="0"
                    onChange={(e) =>
                      setRedeemPoints(Math.max(0, Math.min(selectedCustomer.loyaltyPoints, Number(e.target.value) || 0)))
                    }
                  />
                </div>
              )}

              <div className="mb-16" style={{ borderTop: '1px dashed var(--n-5)', paddingTop: 12 }}>
                <div className="r-row text-sm" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>Subtotal</span>
                  <span className="tnum">{fmtMoney(subtotal, settings.currency)}</span>
                </div>
                {discountAmt > 0 && (
                  <div className="r-row text-sm" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                    <span>Discount ({discountPct}%)</span>
                    <span className="tnum">−{fmtMoney(discountAmt, settings.currency)}</span>
                  </div>
                )}
                <div className="r-row text-sm" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>GST ({settings.taxRate}%)</span>
                  <span className="tnum">{fmtMoney(tax, settings.currency)}</span>
                </div>
                {redeemCut > 0 && (
                  <div className="r-row text-sm" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--fluent-green)' }}>
                    <span>Points redeem ({redeemPoints})</span>
                    <span className="tnum">−{fmtMoney(redeemCut, settings.currency)}</span>
                  </div>
                )}
                <div className="r-row text-lg text-bold" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                  <span>Total</span>
                  <span className="tnum">{fmtMoney(grandTotal, settings.currency)}</span>
                </div>
              </div>

              <div className="row gap-8 wrap">
                <button className="fbtn fbtn--faded" onClick={() => setShowMini(true)}>
                  Print last receipt
                </button>
              </div>

              <button className="fbtn fbtn--primary fbtn--lg fbtn--block mt-16" onClick={() => setShowPay(true)}>
                <Payment24Regular /> Collect payment · {fmtMoney(grandTotal, settings.currency)}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Extras dialog (modifiers + add-ons for a cart line) */}
      <Dialog
        open={!!extrasFor}
        onClose={() => setExtrasFor(null)}
        title={extrasFor ? `Add — ${extrasFor.name}` : ''}
        footer={
          <>
            <button className="fbtn fbtn--secondary" onClick={() => setExtrasFor(null)}>
              Cancel
            </button>
            {extrasFor && (
              <button
                className="fbtn fbtn--primary"
                onClick={() => {
                  addLine(extrasFor, chosenMods, chosenAddons)
                  setExtrasFor(null)
                }}
              >
                <Checkmark24Regular /> Add · {fmtMoney((extrasFor?.sellingPrice ?? 0) + extrasUnitAdd, settings.currency)}
              </button>
            )}
          </>
        }
      >
        {activeModifiers.length > 0 && (
          <div className="mb-16">
            <label className="fcard-sub" style={{ display: 'block', marginBottom: 8 }}>✂️ Services (modifiers)</label>
            <div className="row gap-8 wrap">
              {activeModifiers.map((m) => {
                const on = chosenMods.some((x) => x.id === m.id)
                return (
                  <button
                    key={m.id}
                    className={`fbtn fbtn--sm ${on ? 'fbtn--primary' : 'fbtn--secondary'}`}
                    onClick={() =>
                      setChosenMods((prev) => (on ? prev.filter((x) => x.id !== m.id) : [...prev, m]))
                    }
                  >
                    {m.name} +{fmtMoney(m.price, settings.currency)}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {activeAddons.length > 0 && (
          <div>
            <label className="fcard-sub" style={{ display: 'block', marginBottom: 8 }}>➕ Add-ons (per unit)</label>
            <div className="row gap-8 wrap">
              {activeAddons.map((a) => {
                const on = chosenAddons.some((x) => x.id === a.id)
                return (
                  <button
                    key={a.id}
                    className={`fbtn fbtn--sm ${on ? 'fbtn--primary' : 'fbtn--secondary'}`}
                    onClick={() =>
                      setChosenAddons((prev) => (on ? prev.filter((x) => x.id !== a.id) : [...prev, a]))
                    }
                  >
                    {a.name} +{fmtMoney(a.price, settings.currency)}
                  </button>
                )
              })}
            </div>
          </div>
        )}
        {(activeModifiers.length === 0 && activeAddons.length === 0) && (
          <p className="text-sm text-secondary">No services or add-ons configured yet — add them in Products &amp; Variants → Services &amp; Add-ons.</p>
        )}
        {extrasFor && (
          <div className="fchip fchip--green mt-16" style={{ height: 30 }}>
            <Wand24Regular width={16} /> Unit price:{' '}
            <b>{fmtMoney((extrasFor.sellingPrice || 0) + extrasUnitAdd, settings.currency)}</b>
          </div>
        )}
      </Dialog>

      {/* Payment dialog */}
      <Dialog
        open={showPay}
        onClose={() => setShowPay(false)}
        title={<>Collect payment · <span className="text-blue">{fmtMoney(grandTotal, settings.currency)}</span></>}
        footer={
          <>
            <button className="fbtn fbtn--secondary" onClick={() => setShowPay(false)}>
              Back
            </button>
            <button
              className="fbtn fbtn--primary"
              disabled={amountPaid < grandTotal}
              onClick={checkout}
            >
              <Checkmark24Regular /> Confirm & save bill
            </button>
          </>
        }
      >
        <div className="grid grid-2">
          <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
            <label>Payment mode</label>
            <div className="row gap-8 wrap">
              <button className={`fbtn fbtn--sm ${paymentMode === 'cash' ? 'fbtn--primary' : 'fbtn--secondary'}`} onClick={() => setPaymentMode('cash')}>
                💵 Cash
              </button>
              <button className={`fbtn fbtn--sm ${paymentMode === 'card' ? 'fbtn--primary' : 'fbtn--secondary'}`} onClick={() => setPaymentMode('card')}>
                💳 Card
              </button>
              <button className={`fbtn fbtn--sm ${paymentMode === 'upi' ? 'fbtn--primary' : 'fbtn--secondary'}`} onClick={() => setPaymentMode('upi')}>
                📱 UPI
              </button>
              <button className={`fbtn fbtn--sm ${paymentMode === 'qr' ? 'fbtn--primary' : 'fbtn--secondary'}`} onClick={() => setPaymentMode('qr')}>
                🔳 QR scan
              </button>
            </div>
          </div>
          {(paymentMode === 'upi' || paymentMode === 'qr') && (
            <div className="fchip fchip--purple" style={{ gridColumn: '1 / -1', height: 30 }}>
              <Payment24Regular width={16} />
              Show a QR to the customer, or scan theirs from the Payments page.
            </div>
          )}
          <div className="finput-wrap">
            <label>Amount received</label>
            <input
              className="finput"
              type="number"
              step="0.01"
              value={amountPaid || ''}
              placeholder={String(grandTotal)}
              onChange={(e) => setAmountPaid(Number(e.target.value) || 0)}
            />
          </div>
          <div className="finput-wrap">
            <label>Change to return</label>
            <input className="finput" readOnly value={changeDue > 0 ? fmtMoney(changeDue, settings.currency) : '—'} />
          </div>
          <div className="fchip fchip--green" style={{ gridColumn: '1 / -1', height: 30 }}>
            <Money24Regular /> Quick fill:&nbsp;
            <b onClick={() => setAmountPaid(grandTotal)} style={{ cursor: 'pointer' }}>exact</b>
            {[100, 200, 500, 1000, 2000].filter((k) => k >= grandTotal).slice(0, 4).map((k) => (
              <b key={k} onClick={() => setAmountPaid(k)} style={{ cursor: 'pointer', marginLeft: 8 }}>
                {k}
              </b>
            ))}
          </div>
          <div className="fchip fchip--amber" style={{ gridColumn: '1 / -1', height: 30 }}>
            <Star24Regular width={16} /> Customer earns {Math.floor(grandTotal * settings.pointsPerRupee)} loyalty points
            {redeemPoints > 0 ? ` · redeeming ${redeemPoints}` : ''}
          </div>
        </div>
      </Dialog>

      {/* Saved bill / print */}
      <Dialog open={showMini} onClose={() => setShowMini(false)} title="Bill saved" footer={null}>
        {savedSale ? (
          <Receipt sale={savedSale} settings={settings} />
        ) : (
          <p className="p-sub center">No bill yet — complete a sale to print a receipt.</p>
        )}
        <div className="row gap-8 mt-16" style={{ justifyContent: 'center' }}>
          <button className="fbtn fbtn--secondary" onClick={() => setShowMini(false)}>
            Close
          </button>
          <button className="fbtn fbtn--primary" onClick={printReceipt} disabled={!savedSale}>
            <Print24Regular /> Print / Save PDF
          </button>
        </div>
      </Dialog>

      {/* Print-only copy, portalled to <body> so no dialog/scroll/animation
          ancestor can clip it while printing (see @media print in index.css). */}
      {savedSale &&
        createPortal(
          <div id="print-root">
            <Receipt sale={savedSale} settings={settings} />
          </div>,
          document.body
        )}
    </div>
  )
}

function sameExtras(l: CartLine, mods: Modifier[], adds: Addon[]) {
  return (
    l.modifiers.map((m) => m.id).join(',') === mods.map((m) => m.id).join(',') &&
    l.addons.map((a) => a.id).join(',') === adds.map((a) => a.id).join(',')
  )
}

function LinkToAddCustomer() {
  return (
    <a href="/#/customers" className="fbtn fbtn--sm fbtn--secondary" style={{ textDecoration: 'none', height: 36 }}>
      <PersonAdd24Regular /> New
    </a>
  )
}