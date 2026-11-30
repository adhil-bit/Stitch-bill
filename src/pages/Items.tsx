import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Add24Regular,
  Alert24Regular,
  BarcodeScanner24Regular,
  Checkmark24Regular,
  ChevronDown24Regular,
  Delete24Regular,
  Edit24Regular,
  Save24Regular,
  Search24Regular,
  Settings24Regular
} from '../components/icons'
import {
  db,
  genId,
  comboCost,
  componentValue,
  type Addon,
  type ComboComponent,
  type Item,
  type ItemType,
  type Modifier,
  type Product
} from '../db/db'
import { CATEGORIES, categoryEmoji, marginPct } from '../lib/catalogue'
import { BarcodeInput } from '../components/BarcodeInput'
import { makeBarcode, makeBarcodeDataUrl, makeSku } from '../db/barcode'
import { Dialog } from '../components/Dialog'
import { EmptyState, KpiCard, PageHeader } from '../components/ui'
import { useToast } from '../components/Toast'
import { useSettings } from '../hooks/useSettings'

/**
 * Catalogue module — one file, two screens:
 *   /items                → CataloguePage (stats, tabs, tables)
 *   /items/new, /items/:id/edit → ItemEditorPage (full-page reference layout)
 * The route decides which screen renders; both share the same dialogs/toast.
 */

/** Printable barcode image for the label dialog. */
export function BarcodePreview({ value }: { value: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    makeBarcodeDataUrl(value).then((url) => {
      if (alive) setSrc(url)
    })
    return () => {
      alive = false
    }
  }, [value])
  return src ? (
    <img
      src={src}
      alt={`Barcode ${value}`}
      style={{ width: '100%', maxWidth: 320, display: 'block', margin: '8px auto' }}
    />
  ) : (
    <div className="empty-inner">Barcode: {value}</div>
  )
}

type Tab = 'all' | 'variants' | 'combos' | 'products' | 'services'

const TYPE_LABEL: Record<string, string> = {
  standard: 'Standard',
  variant: 'Variant',
  combo: 'Combo'
}

function CataloguePage() {
  const { settings } = useSettings()
  const toast = useToast()
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [filterCat, setFilterCat] = useState('')
  const [params] = useSearchParams()
  const tabParam = params.get('tab') as Tab | null
  const [tab, setTab] = useState<Tab>(tabParam && ['all', 'variants', 'combos', 'products', 'services'].includes(tabParam) ? tabParam : 'all')
  useEffect(() => {
    if (tabParam && tabParam !== tab) setTab(tabParam)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam])
  const [addMenu, setAddMenu] = useState(false)

  const items = useLiveQuery(() => db.items.toArray(), []) ?? []
  const products = useLiveQuery(() => db.products.toArray(), []) ?? []
  const modifiers = useLiveQuery(() => db.modifiers.toArray(), []) ?? []
  const addons = useLiveQuery(() => db.addons.toArray(), []) ?? []

  // close the add menu on any outside click
  useEffect(() => {
    if (!addMenu) return
    const close = () => setAddMenu(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [addMenu])

  const activeItems = items.filter((i) => i.active)
  const combos = activeItems.filter((i) => i.type === 'combo')
  const variants = activeItems.filter((i) => i.type !== 'combo')
  const lowStock = activeItems.filter((i) => (i.type || 'standard') !== 'combo' && i.stock <= 5)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((it) => {
      if (!it.active) return false
      if (tab === 'combos' && it.type !== 'combo') return false
      if (tab === 'variants' && it.type === 'combo') return false
      if (filterCat && it.category !== filterCat) return false
      if (!q) return true
      return (
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        (it.sku || '').toLowerCase().includes(q) ||
        (it.barcode || '').toLowerCase().includes(q)
      )
    })
  }, [items, tab, search, filterCat])

  const productRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => p.active && (!q || p.name.toLowerCase().includes(q)))
  }, [products, search])

  const serviceRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return modifiers.filter((m) => !q || m.name.toLowerCase().includes(q))
  }, [modifiers, search])

  const comboAvailability = (c: Item) => {
    if (!c.comboItems?.length) return c.stock
    let min = Number.POSITIVE_INFINITY
    for (const comp of c.comboItems) {
      if (comp.kind === 'modifier' || (comp.modifierId && !comp.itemId)) continue
      const it = items.find((i) => i.id === comp.itemId)
      min = Math.min(min, it ? Math.floor(it.stock / Math.max(1, comp.qty)) : 0)
    }
    return Number.isFinite(min) ? min : c.stock
  }

  const componentNames = (c: Item) =>
    (c.comboItems || [])
      .map((x) => {
        if (x.kind === 'modifier') return modifiers.find((m) => m.id === x.modifierId)?.name
        return items.find((i) => i.id === x.itemId)?.name
      })
      .filter(Boolean)
      .join(' · ')

  // ---- delete / barcode -------------------------------------------------
  const [confirmDel, setConfirmDel] = useState<Item | null>(null)
  const [showMake, setShowMake] = useState<Item | null>(null)

  async function deleteItem() {
    if (!confirmDel?.id) return
    await db.items.delete(confirmDel.id)
    toast('Item deleted')
    setConfirmDel(null)
  }

  // ---- products ---------------------------------------------------------
  const [showProduct, setShowProduct] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [productForm, setProductForm] = useState({ name: '', category: '', description: '', emoji: '👕' })
  const [confirmDelProduct, setConfirmDelProduct] = useState<Product | null>(null)

  function openNewProduct() {
    setEditingProduct(null)
    setProductForm({ name: '', category: '', description: '', emoji: '👕' })
    setShowProduct(true)
  }
  function openEditProduct(p: Product) {
    setEditingProduct(p)
    setProductForm({ name: p.name, category: p.category, description: p.description || '', emoji: p.emoji || '👕' })
    setShowProduct(true)
  }
  async function saveProduct() {
    if (!productForm.name.trim()) return toast('Product name is required', <Alert24Regular />)
    const now = Date.now()
    if (editingProduct?.id) {
      await db.products.update(editingProduct.id, {
        ...productForm,
        name: productForm.name.trim(),
        updatedAt: now
      })
      toast('Product updated')
    } else {
      await db.products.add({
        id: genId('products'),
        ...productForm,
        name: productForm.name.trim(),
        active: true,
        createdAt: now,
        updatedAt: now
      })
      toast('Product added')
    }
    setShowProduct(false)
  }
  async function deleteProduct() {
    if (!confirmDelProduct?.id) return
    await db.items.where('productId').equals(confirmDelProduct.id).modify({ active: false, updatedAt: Date.now() })
    await db.products.update(confirmDelProduct.id, { active: false, updatedAt: Date.now() })
    toast('Product archived')
    setConfirmDelProduct(null)
  }

  // ---- services (modifiers) --------------------------------------------
  const [modForm, setModForm] = useState({ name: '', price: 0, costPrice: 0 })
  const [showMod, setShowMod] = useState(false)
  const [editingMod, setEditingMod] = useState<Modifier | null>(null)
  async function saveMod() {
    if (!modForm.name.trim()) return toast('Service name required', <Alert24Regular />)
    if (editingMod?.id) await db.modifiers.update(editingMod.id, { ...modForm, name: modForm.name.trim() })
    else await db.modifiers.add({ id: genId('modifiers'), ...modForm, name: modForm.name.trim(), active: true })
    toast('Service saved')
    setShowMod(false)
  }
  async function toggleMod(m: Modifier) {
    await db.modifiers.update(m.id!, { active: !m.active })
  }

  // ---- add-ons ----------------------------------------------------------
  const [addonForm, setAddonForm] = useState({ name: '', price: 0, costPrice: 0, stock: 0, barcode: '' })
  const [showAddon, setShowAddon] = useState(false)
  const [editingAddon, setEditingAddon] = useState<Addon | null>(null)
  async function saveAddon() {
    if (!addonForm.name.trim()) return toast('Add-on name required', <Alert24Regular />)
    if (editingAddon?.id)
      await db.addons.update(editingAddon.id, { ...addonForm, barcode: addonForm.barcode.trim() || undefined })
    else
      await db.addons.add({
        id: genId('addons'),
        ...addonForm,
        barcode: addonForm.barcode.trim() || undefined,
        active: true
      })
    toast('Add-on saved')
    setShowAddon(false)
  }
  async function toggleAddon(a: Addon) {
    await db.addons.update(a.id!, { active: !a.active })
  }

  const tabs: Array<{ key: Tab; label: string; count?: number }> = [
    { key: 'all', label: 'All', count: activeItems.length },
    { key: 'variants', label: 'Variants', count: variants.length },
    { key: 'combos', label: 'Combos', count: combos.length },
    { key: 'products', label: 'Products', count: products.filter((p) => p.active).length },
    { key: 'services', label: 'Services', count: modifiers.length }
  ]

  const emptyState = (emoji: string, title: string, sub: string, type: 'standard' | 'variant' | 'combo') => (
    <EmptyState
      icon={<span style={{ fontSize: 22 }}>{emoji}</span>}
      title={title}
      description={sub}
      action={
        <button className="fbtn fbtn--primary mt-8" onClick={() => navigate(`/items/new?type=${type}`)}>
          <Add24Regular width={14} height={14} /> Add {type === 'combo' ? 'combo' : type === 'variant' ? 'variant' : 'item'}
        </button>
      }
    />
  )

  return (
    <div className="ie-page">
      {/* header ---------------------------------------------------------- */}
      <PageHeader
        title="Items"
        subtitle="Manage your items, pricing and availability."
        actions={
          <div className="row gap-8" style={{ alignItems: 'center' }}>
          <button className="ie-btn ie-btn--outline" onClick={() => setTab('services')}>
            <Settings24Regular width={15} height={15} /> Services
          </button>
          <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <button className="ie-btn ie-btn--ink" onClick={() => setAddMenu((v) => !v)}>
              <Add24Regular width={15} height={15} /> Add item
              <ChevronDown24Regular width={13} height={13} />
            </button>
            {addMenu && (
              <div className="ie-menu">
                {(
                  [
                    { type: 'standard', label: 'Standard item', sub: 'One item, one price' },
                    { type: 'variant', label: 'Variant', sub: 'Size / colour of a product' },
                    { type: 'combo', label: 'Combo', sub: 'Bundle items + services' }
                  ] as const
                ).map((o) => (
                  <button
                    key={o.type}
                    className="ie-menu__item"
                    onClick={() => {
                      setAddMenu(false)
                      navigate(`/items/new?type=${o.type}`)
                    }}
                  >
                    <span className="ie-menu__ico">
                      {o.type === 'combo' ? '🎁' : o.type === 'variant' ? '🎨' : '📦'}
                    </span>
                    <span>
                      <b>{o.label}</b>
                      <small>{o.sub}</small>
                    </span>
                  </button>
                ))}
                <button
                  className="ie-menu__item"
                  onClick={() => {
                    setAddMenu(false)
                    openNewProduct()
                  }}
                >
                  <span className="ie-menu__ico">🗂️</span>
                  <span>
                    <b>Product</b>
                    <small>Grouping for variants</small>
                  </span>
                </button>
              </div>
            )}
          </div>
          </div>
        }
      />

      {/* stats ----------------------------------------------------------- */}
      <div className="kpi-grid">
        <KpiCard
          icon={<span style={{ fontSize: 16 }}>📦</span>}
          tone="sales"
          label="Total items"
          value={activeItems.length}
          foot={`${variants.length} variants · ${combos.length} combos`}
        />
        <KpiCard
          icon={<span style={{ fontSize: 16 }}>🎨</span>}
          tone="orders"
          label="Variants"
          value={variants.length}
          foot="sizes, colours, materials"
        />
        <KpiCard
          icon={<span style={{ fontSize: 16 }}>🎁</span>}
          tone="profit"
          label="Combos"
          value={combos.length}
          foot="bundled items + services"
        />
        <KpiCard
          icon={<span style={{ fontSize: 16 }}>⚠️</span>}
          tone={lowStock.length ? 'refunds' : 'neutral'}
          label="Low stock"
          value={lowStock.length}
          foot={lowStock.length ? '5 units or fewer' : 'all healthy'}
        />
      </div>

      {/* toolbar --------------------------------------------------------- */}
      <div className="ie-toolbar">
        <div className="seg" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              className={`seg-btn ${tab === t.key ? 'seg-btn--active' : ''}`}
              onClick={() => setTab(t.key)}
            >
              {t.label} <span style={{ opacity: 0.6, fontSize: 10 }}>{t.count ?? ''}</span>
            </button>
          ))}
        </div>
        <div className="row gap-8" style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
          {(tab === 'all' || tab === 'variants' || tab === 'combos') && (
            <select
              className="finput"
              style={{ maxWidth: 170, height: 38, borderRadius: 999 }}
              value={filterCat}
              onChange={(e) => setFilterCat(e.target.value)}
            >
              <option value="">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          <div className="ie-search">
            <Search24Regular className="ie-search__ico" width={15} height={15} />
            <input
              placeholder="Search items, SKU, barcode…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* item tables ----------------------------------------------------- */}
      {(tab === 'all' || tab === 'variants' || tab === 'combos') && (
        <div className="ie-panel ie-panel--flush">
          {filtered.length === 0 ? (
            <div style={{ padding: 20 }}>
              {tab === 'combos'
                ? emptyState('🎁', 'No combos yet', 'Bundle items and services at a special price.', 'combo')
                : emptyState('👕', 'No items found', 'Add your first item to start billing.', tab === 'variants' ? 'variant' : 'standard')}
            </div>
          ) : (
            <div className="ie-table-wrap">
              <table className="ie-table ie-table--items">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Type</th>
                    <th>Category</th>
                    <th className="num">Price</th>
                    <th className="num">Cost</th>
                    <th className="num">Stock</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((it) => {
                    const isCombo = it.type === 'combo'
                    const avail = isCombo ? comboAvailability(it) : it.stock
                    return (
                      <tr key={it.id} onClick={() => navigate(`/items/${it.id}/edit`)} style={{ cursor: 'pointer' }}>
                        <td>
                          <div className="ie-cell-item">
                            <span className="ie-avatar">{isCombo ? '🎁' : categoryEmoji(it.category)}</span>
                            <span style={{ minWidth: 0 }}>
                              <span className="ie-cell-name">{it.name}</span>
                              <span className="ie-cell-meta" style={{ display: 'block' }}>
                                {isCombo
                                  ? componentNames(it) || 'No components'
                                  : it.sku || it.barcode || '—'}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`chip-ie ${
                              isCombo ? 'chip-ie--violet' : it.type === 'variant' ? 'chip-ie--blue' : 'chip-ie--emerald'
                            }`}
                          >
                            {TYPE_LABEL[it.type || 'standard']}
                          </span>
                        </td>
                        <td>
                          <span className="chip-ie">{it.category || 'Other'}</span>
                        </td>
                        <td className="num" style={{ fontWeight: 800, color: 'var(--ie-text)' }}>
                          {settings.currency}
                          {it.sellingPrice.toLocaleString('en-IN')}
                        </td>
                        <td className="num">
                          {settings.currency}
                          {Math.round(isCombo ? it.costPrice : it.costPrice).toLocaleString('en-IN')}
                        </td>
                        <td className="num">
                          <span
                            className={`chip-ie ${
                              avail <= 0 ? 'chip-ie--red' : avail <= 5 ? 'chip-ie--slate' : 'chip-ie--emerald'
                            }`}
                          >
                            {avail}
                            <span className="ie-unit">
                              {isCombo ? ` bundle${avail === 1 ? '' : 's'}` : ' units'}
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className="status-ie status-ie--on">● Active</span>
                        </td>
                        <td>
                          <div className="ie-row-actions" onClick={(e) => e.stopPropagation()}>
                            <button
                              className="ie-icon-btn"
                              title="Edit"
                              onClick={() => navigate(`/items/${it.id}/edit`)}
                            >
                              <Edit24Regular width={14} height={14} />
                            </button>
                            <button className="ie-icon-btn" title="Barcode label" onClick={() => setShowMake(it)}>
                              <BarcodeScanner24Regular width={14} height={14} />
                            </button>
                            <button
                              className="ie-icon-btn ie-icon-btn--danger"
                              title="Delete"
                              onClick={() => setConfirmDel(it)}
                            >
                              <Delete24Regular width={14} height={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* products -------------------------------------------------------- */}
      {tab === 'products' && (
        <div className="ie-panel ie-panel--flush">
          {productRows.length === 0 ? (
            <div style={{ padding: 20 }}>
              <div className="comp-empty" style={{ cursor: 'default' }}>
                🗂️ No products yet
                <small>Products group variants (e.g. “Classic Shirt” → M, L, XL).</small>
                <div style={{ marginTop: 12 }}>
                  <button className="ie-btn ie-btn--ink" style={{ padding: '8px 16px' }} onClick={openNewProduct}>
                    <Add24Regular width={14} height={14} /> Add product
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="ie-table-wrap">
              <table className="ie-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Category</th>
                    <th className="num">Variants</th>
                    <th className="num">From</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {productRows.map((p) => {
                    const vs = items.filter((i) => i.productId === p.id && i.active)
                    const from = vs.length ? Math.min(...vs.map((v) => v.sellingPrice)) : 0
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="ie-cell-item">
                            <span className="ie-avatar">{p.emoji || '👕'}</span>
                            <span>
                              <span className="ie-cell-name">{p.name}</span>
                              <span className="ie-cell-meta" style={{ display: 'block' }}>
                                {p.description || '—'}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className="chip-ie">{p.category || 'Other'}</span>
                        </td>
                        <td className="num">{vs.length}</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {from ? `${settings.currency}${from.toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td>
                          <div className="ie-row-actions">
                            <button className="ie-icon-btn" title="Edit" onClick={() => openEditProduct(p)}>
                              <Edit24Regular width={14} height={14} />
                            </button>
                            <button
                              className="ie-icon-btn ie-icon-btn--danger"
                              title="Archive"
                              onClick={() => setConfirmDelProduct(p)}
                            >
                              <Delete24Regular width={14} height={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* services + add-ons ---------------------------------------------- */}
      {tab === 'services' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="ie-panel ie-panel--flush">
            <div className="ie-panel-head" style={{ padding: '16px 18px 0' }}>
              <h2>✂️ Services</h2>
              <button
                className="ie-btn ie-btn--ink"
                style={{ padding: '8px 14px', fontSize: 12 }}
                onClick={() => {
                  setEditingMod(null)
                  setModForm({ name: '', price: 0, costPrice: 0 })
                  setShowMod(true)
                }}
              >
                <Add24Regular width={14} height={14} /> Add service
              </button>
            </div>
            <div className="ie-table-wrap">
              <table className="ie-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th className="num">Charge</th>
                    <th className="num">Cost</th>
                    <th className="num">Margin</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {serviceRows.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="ie-cell-item">
                          <span className="ie-avatar">✂️</span>
                          <span className="ie-cell-name">{m.name}</span>
                        </div>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {settings.currency}
                        {m.price}
                      </td>
                      <td className="num">
                        {settings.currency}
                        {m.costPrice || 0}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {settings.currency}
                        {m.price - (m.costPrice || 0)}
                        <span style={{ color: 'var(--ie-muted)', fontWeight: 600 }}>
                          {' '}
                          · {marginPct(m.price, m.costPrice || 0)}%
                        </span>
                      </td>
                      <td>
                        <button
                          className={`status-ie ${m.active ? 'status-ie--on' : 'status-ie--off'}`}
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => toggleMod(m)}
                        >
                          {m.active ? '● Active' : '● Paused'}
                        </button>
                      </td>
                      <td>
                        <div className="ie-row-actions">
                          <button
                            className="ie-icon-btn"
                            title="Edit"
                            onClick={() => {
                              setEditingMod(m)
                              setModForm({ name: m.name, price: m.price, costPrice: m.costPrice || 0 })
                              setShowMod(true)
                            }}
                          >
                            <Edit24Regular width={14} height={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {serviceRows.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ie-muted)', padding: 24 }}>
                        No services yet — add alterations, embroidery or printing.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="ie-panel ie-panel--flush">
            <div className="ie-panel-head" style={{ padding: '16px 18px 0' }}>
              <h2>➕ Add-ons</h2>
              <button
                className="ie-btn ie-btn--outline"
                style={{ padding: '8px 14px', fontSize: 12 }}
                onClick={() => {
                  setEditingAddon(null)
                  setAddonForm({ name: '', price: 0, costPrice: 0, stock: 0, barcode: '' })
                  setShowAddon(true)
                }}
              >
                <Add24Regular width={14} height={14} /> Add add-on
              </button>
            </div>
            <div className="ie-table-wrap">
              <table className="ie-table">
                <thead>
                  <tr>
                    <th>Add-on</th>
                    <th className="num">Price</th>
                    <th className="num">Cost</th>
                    <th className="num">Stock</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {addons.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <div className="ie-cell-item">
                          <span className="ie-avatar">🎀</span>
                          <span>
                            <span className="ie-cell-name">{a.name}</span>
                            <span className="ie-cell-meta" style={{ display: 'block' }}>
                              {a.barcode || '—'}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {settings.currency}
                        {a.price}
                      </td>
                      <td className="num">
                        {settings.currency}
                        {a.costPrice || 0}
                      </td>
                      <td className="num">{a.stock}</td>
                      <td>
                        <button
                          className={`status-ie ${a.active ? 'status-ie--on' : 'status-ie--off'}`}
                          style={{ border: 'none', cursor: 'pointer' }}
                          onClick={() => toggleAddon(a)}
                        >
                          {a.active ? '● Active' : '● Paused'}
                        </button>
                      </td>
                      <td>
                        <div className="ie-row-actions">
                          <button
                            className="ie-icon-btn"
                            title="Edit"
                            onClick={() => {
                              setEditingAddon(a)
                              setAddonForm({
                                name: a.name,
                                price: a.price,
                                costPrice: a.costPrice,
                                stock: a.stock,
                                barcode: a.barcode || ''
                              })
                              setShowAddon(true)
                            }}
                          >
                            <Edit24Regular width={14} height={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {addons.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--ie-muted)', padding: 24 }}>
                        No add-ons yet — belts, buttons, accessories.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* dialogs --------------------------------------------------------- */}
      <Dialog
        open={showProduct}
        onClose={() => setShowProduct(false)}
        title={editingProduct ? 'Edit product' : 'Add product'}
        footer={
          <>
            <button className="fbtn fbtn--secondary" onClick={() => setShowProduct(false)}>
              Cancel
            </button>
            <button className="fbtn fbtn--primary" onClick={saveProduct}>
              {editingProduct ? 'Save' : 'Add product'}
            </button>
          </>
        }
      >
        <div className="grid grid-2" style={{ gap: 0 }}>
          <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
            <label>Product name *</label>
            <input
              className="finput"
              autoFocus
              value={productForm.name}
              onChange={(e) => setProductForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Classic Shirt"
            />
          </div>
          <div className="finput-wrap">
            <label>Category</label>
            <select
              className="finput"
              value={productForm.category}
              onChange={(e) => setProductForm((f) => ({ ...f, category: e.target.value }))}
            >
              <option value="">Choose…</option>
              {productForm.category && !CATEGORIES.includes(productForm.category) && (
                <option value={productForm.category}>{productForm.category} (custom)</option>
              )}
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="finput-wrap">
            <label>Emoji</label>
            <input
              className="finput"
              value={productForm.emoji}
              onChange={(e) => setProductForm((f) => ({ ...f, emoji: e.target.value }))}
            />
          </div>
          <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
            <label>Description</label>
            <input
              className="finput"
              value={productForm.description}
              onChange={(e) => setProductForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Soft cotton, regular fit"
            />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={showMod}
        onClose={() => setShowMod(false)}
        title={editingMod ? 'Edit service' : 'Add service (alterations / embroidery / printing)'}
        footer={
          <>
            <button className="fbtn fbtn--secondary" onClick={() => setShowMod(false)}>
              Cancel
            </button>
            <button className="fbtn fbtn--primary" onClick={saveMod}>
              {editingMod ? 'Save' : 'Add'}
            </button>
          </>
        }
      >
        <div className="grid grid-2" style={{ gap: 0 }}>
          <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
            <label>Service name *</label>
            <input
              className="finput"
              autoFocus
              value={modForm.name}
              onChange={(e) => setModForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Alterations"
            />
          </div>
          <div className="finput-wrap">
            <label>Price ({settings.currency})</label>
            <input
              className="finput"
              type="number"
              min={0}
              step="0.01"
              value={modForm.price || ''}
              onChange={(e) => setModForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))}
            />
          </div>
          <div className="finput-wrap">
            <label>Cost ({settings.currency})</label>
            <input
              className="finput"
              type="number"
              min={0}
              step="0.01"
              value={modForm.costPrice || ''}
              onChange={(e) => setModForm((f) => ({ ...f, costPrice: Number(e.target.value) || 0 }))}
              placeholder="Labour / material cost"
            />
          </div>
          {modForm.price > 0 && (
            <div className="fchip fchip--purple" style={{ gridColumn: '1 / -1', minHeight: 28 }}>
              Margin ≈ {Math.round(modForm.price - (modForm.costPrice || 0))} {settings.currency} (
              {marginPct(modForm.price, modForm.costPrice || 0)}% markup)
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={showAddon}
        onClose={() => setShowAddon(false)}
        title={editingAddon ? 'Edit add-on' : 'Add add-on (belt / buttons / accessory)'}
        footer={
          <>
            <button className="fbtn fbtn--secondary" onClick={() => setShowAddon(false)}>
              Cancel
            </button>
            <button className="fbtn fbtn--primary" onClick={saveAddon}>
              {editingAddon ? 'Save' : 'Add'}
            </button>
          </>
        }
      >
        <div className="grid grid-2" style={{ gap: 0 }}>
          <div className="finput-wrap" style={{ gridColumn: '1 / -1' }}>
            <label>Add-on name *</label>
            <input
              className="finput"
              autoFocus
              value={addonForm.name}
              onChange={(e) => setAddonForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Leather Belt"
            />
          </div>
          <div className="finput-wrap">
            <label>Price ({settings.currency})</label>
            <input
              className="finput"
              type="number"
              min={0}
              value={addonForm.price || ''}
              onChange={(e) => setAddonForm((f) => ({ ...f, price: Number(e.target.value) || 0 }))}
            />
          </div>
          <div className="finput-wrap">
            <label>Cost ({settings.currency})</label>
            <input
              className="finput"
              type="number"
              min={0}
              value={addonForm.costPrice || ''}
              onChange={(e) => setAddonForm((f) => ({ ...f, costPrice: Number(e.target.value) || 0 }))}
            />
          </div>
          <div className="finput-wrap">
            <label>Stock</label>
            <input
              className="finput"
              type="number"
              min={0}
              value={addonForm.stock || ''}
              onChange={(e) => setAddonForm((f) => ({ ...f, stock: Number(e.target.value) || 0 }))}
            />
          </div>
          <div className="finput-wrap">
            <label>Barcode</label>
            <BarcodeInput
              value={addonForm.barcode}
              onChange={(v) => setAddonForm((f) => ({ ...f, barcode: v }))}
            />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={!!showMake}
        onClose={() => setShowMake(null)}
        title={`Barcode — ${showMake?.name ?? ''}`}
        footer={
          <>
            <button className="fbtn" onClick={() => setShowMake(null)}>
              Done
            </button>
            <button
              className="fbtn fbtn--primary"
              onClick={() => {
                if (showMake?.barcode) window.print()
              }}
            >
              Print label
            </button>
          </>
        }
      >
        {showMake?.barcode && <BarcodePreview value={showMake.barcode} />}
      </Dialog>

      <Dialog
        open={!!confirmDel}
        onClose={() => setConfirmDel(null)}
        title="Delete item?"
        footer={
          <>
            <button className="fbtn" onClick={() => setConfirmDel(null)}>
              Keep
            </button>
            <button className="fbtn fbtn--danger" onClick={deleteItem}>
              <Delete24Regular /> Delete
            </button>
          </>
        }
      >
        <p>
          <b>{confirmDel?.name}</b> will be deleted. Past bills keep their snapshot, but it will no longer
          appear in inventory or billing.
        </p>
      </Dialog>

      <Dialog
        open={!!confirmDelProduct}
        onClose={() => setConfirmDelProduct(null)}
        title="Archive product?"
        footer={
          <>
            <button className="fbtn" onClick={() => setConfirmDelProduct(null)}>
              Keep
            </button>
            <button className="fbtn fbtn--danger" onClick={deleteProduct}>
              Archive
            </button>
          </>
        }
      >
        <p>
          <b>{confirmDelProduct?.name}</b> and its variants will be archived (kept in old bills).
        </p>
      </Dialog>
    </div>
  )
}

/* ===================== full-page editor ===================== */

interface FormState {
  type: ItemType
  comboItems: ComboComponent[]
  name: string
  category: string
  productId?: number
  size: string
  color: string
  material: string
  sku: string
  costPrice: number
  sellingPrice: number
  stock: number
  barcode: string
  active: boolean
}

const blankForm: FormState = {
  type: 'standard',
  comboItems: [],
  name: '',
  category: '',
  productId: undefined,
  size: '',
  color: '',
  material: '',
  sku: '',
  costPrice: 0,
  sellingPrice: 0,
  stock: 0,
  barcode: '',
  active: true
}

const TYPE_META: Array<{ key: ItemType; ico: string; title: string; sub: string }> = [
  { key: 'standard', ico: '📦', title: 'Standard', sub: 'One item, one price. Simplest.' },
  { key: 'variant', ico: '🎨', title: 'Variants', sub: 'Sizes, colours, materials.' },
  { key: 'combo', ico: '🎁', title: 'Composite / Combo', sub: 'Bundle of items.' }
]

/** Full-page item editor, laid out like the lithos-pos backoffice item form. */
function ItemEditorPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { settings } = useSettings()

  const isNew = !id || id === 'new'
  const numericId = isNew ? 0 : Number(id)

  const items = useLiveQuery(() => db.items.toArray(), []) ?? []
  const products = useLiveQuery(() => db.products.toArray(), []) ?? []
  const modifiers = useLiveQuery(() => db.modifiers.toArray(), []) ?? []

  const editing = isNew ? undefined : items.find((i) => i.id === numericId)
  const [loadedId, setLoadedId] = useState<number | null>(null)
  const [form, setForm] = useState<FormState>(() => ({
    ...blankForm,
    type: (params.get('type') as ItemType) || 'standard'
  }))
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)

  // hydrate once the record arrives (live query is async)
  useEffect(() => {
    if (!editing || loadedId === editing.id) return
    setForm({
      type: (editing.type || 'standard') as ItemType,
      comboItems: (editing.comboItems || []).map((c) => ({
        ...c,
        kind: c.kind || (c.modifierId ? 'modifier' : 'item')
      })),
      name: editing.name,
      category: editing.category,
      productId: editing.productId,
      size: editing.size || '',
      color: editing.color || '',
      material: editing.material || '',
      sku: editing.sku || '',
      costPrice: editing.costPrice,
      sellingPrice: editing.sellingPrice,
      stock: editing.stock,
      barcode: editing.barcode || '',
      active: editing.active
    })
    setLoadedId(editing.id ?? null)
  }, [editing, loadedId])

  const locked = !isNew
  const isCombo = form.type === 'combo'
  const isVariant = form.type === 'variant'

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const v = e.target.value
    setForm((f) => ({ ...f, [k]: v }))
  }
  const setNum = (k: 'costPrice' | 'sellingPrice' | 'stock') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: Number(e.target.value) || 0 }))

  const comboValue = useMemo(
    () =>
      form.comboItems.reduce((sum, c) => sum + componentValue(c, items, modifiers) * c.qty, 0),
    [form.comboItems, items, modifiers]
  )

  const comboCostValue = useMemo(() => comboCost(form, items, modifiers), [form, items, modifiers])
  const effectiveCost = isCombo ? comboCostValue : form.costPrice

  function comboAvailable(c: Pick<Item, 'comboItems' | 'stock'>): number {
    if (!c.comboItems?.length) return c.stock
    let min = Number.POSITIVE_INFINITY
    for (const comp of c.comboItems) {
      if (comp.kind === 'modifier' || (comp.modifierId && !comp.itemId)) continue
      const it = items.find((i) => i.id === comp.itemId)
      min = Math.min(min, it ? Math.floor(it.stock / Math.max(1, comp.qty)) : 0)
    }
    return Number.isFinite(min) ? min : c.stock
  }

  function updateComponent(idx: number, patch: Partial<ComboComponent>) {
    setForm((f) => ({
      ...f,
      comboItems: f.comboItems.map((c, i) => (i === idx ? { ...c, ...patch } : c))
    }))
  }

  function removeComponent(idx: number) {
    setForm((f) => ({ ...f, comboItems: f.comboItems.filter((_, i) => i !== idx) }))
  }

  function componentLabel(c: ComboComponent) {
    if (c.kind === 'modifier') return modifiers.find((m) => m.id === c.modifierId)?.name || 'Service'
    return items.find((i) => i.id === c.itemId)?.name || 'Item'
  }

  function componentUnit(c: ComboComponent) {
    if (c.kind === 'modifier') return modifiers.find((m) => m.id === c.modifierId)?.price || 0
    return items.find((i) => i.id === c.itemId)?.sellingPrice || 0
  }

  /** Value used for the combo total: the override when set, else the catalogue price. */
  function componentPrice(c: ComboComponent) {
    return c.price ?? componentUnit(c)
  }

  function resetComponentPrice(idx: number) {
    updateComponent(idx, { price: undefined })
  }

  const pickerOptions = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase()
    const itemOpts = items
      .filter((i) => i.active && i.id !== numericId && (i.type || 'standard') !== 'combo')
      .filter((i) => !q || i.name.toLowerCase().includes(q) || (i.sku || '').toLowerCase().includes(q))
      .map((i) => ({
        key: `i${i.id}`,
        kind: 'item' as const,
        id: i.id ?? 0,
        name: i.name,
        meta: `${i.category || 'Item'} · ${settings.currency}${i.sellingPrice} · ${i.stock} in stock`,
        emoji: categoryEmoji(i.category)
      }))
    const serviceOpts = modifiers
      .filter((m) => m.active)
      .filter((m) => !q || m.name.toLowerCase().includes(q))
      .map((m) => ({
        key: `m${m.id}`,
        kind: 'modifier' as const,
        id: m.id ?? 0,
        name: m.name,
        meta: `Service · ${settings.currency}${m.price}`,
        emoji: '✂️'
      }))
    return [...itemOpts, ...serviceOpts]
  }, [items, modifiers, numericId, pickerQuery, settings.currency])

  function addPicked(opt: { kind: 'item' | 'modifier'; id: number }) {
    setForm((f) => ({
      ...f,
      comboItems: [
        ...f.comboItems,
        opt.kind === 'modifier'
          ? { kind: 'modifier', modifierId: opt.id, qty: 1 }
          : { kind: 'item', itemId: opt.id, qty: 1 }
      ]
    }))
    setPickerOpen(false)
    setPickerQuery('')
  }

  async function save() {
    if (!form.name.trim()) {
      toast('Item name is required')
      return
    }
    if (!isCombo && form.sellingPrice <= 0) {
      toast('Selling price must be greater than 0')
      return
    }
    if (isCombo && form.comboItems.length === 0) {
      toast('Add at least one component to this combo')
      return
    }
    setSaving(true)
    const now = Date.now()
    const payload = {
      type: form.type,
      comboItems: isCombo ? form.comboItems.filter((c) => c.qty > 0 && (c.itemId || c.modifierId)) : undefined,
      productId: isVariant ? form.productId : undefined,
      costPrice: isCombo ? comboCostValue : form.costPrice,
      name: form.name.trim(),
      category: form.category || 'Other',
      size: isVariant ? form.size.trim() || undefined : undefined,
      color: isVariant ? form.color.trim() || undefined : undefined,
      material: isVariant ? form.material.trim() || undefined : undefined,
      sku: form.sku.trim() || undefined,
      barcode: form.barcode.trim() || undefined,
      sellingPrice: form.sellingPrice,
      stock: isCombo ? 0 : form.stock,
      active: form.active,
      updatedAt: now
    }
    try {
      if (editing?.id) {
        await db.items.update(editing.id, payload)
        toast('Item updated')
      } else {
        await db.items.add({ id: genId('items'), ...payload, createdAt: now, active: true } as Item)
        toast('Item added')
      }
      navigate('/items')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!editing?.id) return
    await db.items.delete(editing.id)
    toast('Item deleted')
    navigate('/items')
  }

  const previewEmoji = isCombo ? '🎁' : categoryEmoji(form.category)
  const title = isNew
    ? isCombo
      ? 'Add combo'
      : isVariant
        ? 'Add variant'
        : 'Add item'
    : isCombo
      ? 'Edit combo'
      : isVariant
        ? 'Edit variant'
        : 'Edit item'
  const availability = comboAvailable(form)

  return (
    <div className="ie-page">
      <PageHeader
        crumbs={[{ label: 'Items', to: '/items' }, { label: title }]}
        title={title}
        subtitle="Configure pricing, availability and what's inside."
        actions={
          <div className="ie-savebar">
          <button type="button" className="ie-btn ie-btn--soft" onClick={() => navigate('/items')}>
            Cancel
          </button>
          <button type="button" className="ie-btn ie-btn--ink" onClick={save} disabled={saving}>
            <Save24Regular width={16} height={16} />
              {saving ? 'Saving…' : isNew ? 'Save item' : 'Update item'}
            </button>
          </div>
        }
      />

      <div className="ie-grid">
        <div className="ie-main">
          {/* type ------------------------------------------------------- */}
          <section className="ie-panel">
            <div className="ie-label">
              Item type {locked && <span>(locked on edit)</span>}
            </div>
            <div className="type-cards">
              {TYPE_META.map((t) => {
                const cls = t.key === 'standard' ? 'std' : t.key === 'variant' ? 'var' : 'combo'
                const active = form.type === t.key
                return (
                  <button
                    key={t.key}
                    type="button"
                    className={`type-card type-card--${cls} ${active ? 'is-active' : ''}`}
                    disabled={locked && !active}
                    onClick={() => setForm((f) => ({ ...f, type: t.key }))}
                  >
                    <span className="type-card__ico">{t.ico}</span>
                    <span className="type-card__body">
                      <span className="type-card__title">{t.title}</span>
                      <span className="type-card__sub">{t.sub}</span>
                    </span>
                    <span className="type-card__check">{active ? '✓' : ''}</span>
                  </button>
                )
              })}
            </div>
          </section>

          {/* basics ----------------------------------------------------- */}
          <section className="ie-panel">
            <div className="ie-label">Basics</div>
            <div className="ie-fields">
              <div className="ie-field ie-field--full">
                <label>{isCombo ? 'Combo name *' : isVariant ? 'Variant name *' : 'Item name *'}</label>
                <input
                  className="finput"
                  autoFocus
                  value={form.name}
                  onChange={set('name')}
                  placeholder={isCombo ? 'e.g. Office Starter Combo' : 'e.g. Cotton Casual Shirt'}
                />
              </div>
              <div className="ie-field">
                <label>Category</label>
                <select value={form.category} onChange={set('category')}>
                  <option value="">Choose…</option>
                  {form.category && !CATEGORIES.includes(form.category) && (
                    <option value={form.category}>{form.category} (custom)</option>
                  )}
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {categoryEmoji(c)} {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ie-field">
                <label>SKU</label>
                <div className="ie-inline">
                  <input className="finput" value={form.sku} onChange={set('sku')} placeholder="SHT-M-NAV-COT" />
                  <button
                    type="button"
                    className="ie-mini"
                    onClick={() => setForm((f) => ({ ...f, sku: makeSku(f.name, f.size, f.color, f.material) }))}
                  >
                    Generate
                  </button>
                </div>
              </div>
              <div className="ie-field ie-field--full">
                <label>Barcode</label>
                <div className="ie-inline">
                  <input
                    className="finput"
                    value={form.barcode}
                    onChange={set('barcode')}
                    placeholder="Scan with a USB scanner or type"
                  />
                  <button
                    type="button"
                    className="ie-mini"
                    onClick={() => setForm((f) => ({ ...f, barcode: makeBarcode(Date.now()) }))}
                  >
                    Generate
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* variants --------------------------------------------------- */}
          {isVariant && (
            <section className="ie-panel">
              <div className="ie-panel-head">
                <h2>🎨 Variant attributes</h2>
                <span className="ie-badge ie-badge--blue">1 SKU</span>
              </div>
              <div className="opt-card">
                <div className="opt-head">
                  <span className="opt-num">1</span>
                  <b>Parent product</b>
                </div>
                <div className="ie-fields" style={{ gridTemplateColumns: '1fr' }}>
                  <div className="ie-field">
                    <label>Product</label>
                    <select
                      value={form.productId ?? ''}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, productId: Number(e.target.value) || undefined }))
                      }
                    >
                      <option value="">Standalone (no parent product)</option>
                      {products
                        .filter((p) => p.active)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                    <div className="ie-hint">Each variant is one sellable SKU of a parent product.</div>
                  </div>
                </div>
              </div>
              <div className="opt-card">
                <div className="opt-head">
                  <span className="opt-num">2</span>
                  <b>Attributes</b>
                </div>
                <div className="ie-fields">
                  <div className="ie-field">
                    <label>Size</label>
                    <input className="finput" value={form.size} onChange={set('size')} placeholder="M / 32 / UK 9" />
                  </div>
                  <div className="ie-field">
                    <label>Colour</label>
                    <input className="finput" value={form.color} onChange={set('color')} placeholder="Navy Blue" />
                  </div>
                  <div className="ie-field ie-field--full">
                    <label>Material</label>
                    <input
                      className="finput"
                      value={form.material}
                      onChange={set('material')}
                      placeholder="Cotton / Denim / Silk…"
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* combo components ------------------------------------------ */}
          {isCombo && (
            <section className="ie-panel">
              <div className="ie-panel-head">
                <h2>
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: 'var(--ie-violet-bg)',
                      color: '#6d28d9',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 13
                    }}
                  >
                    ◆
                  </span>{' '}
                  Combo components
                </h2>
                <div className="row gap-8" style={{ alignItems: 'center' }}>
                  {form.comboItems.length > 0 && (
                    <span className="ie-badge">
                      {form.comboItems.length} component{form.comboItems.length === 1 ? '' : 's'}
                    </span>
                  )}
                  <button
                    type="button"
                    className="ie-btn ie-btn--ink"
                    style={{ padding: '8px 14px', fontSize: 12 }}
                    onClick={() => setPickerOpen(true)}
                  >
                    <Add24Regular width={14} height={14} /> Add component
                  </button>
                </div>
              </div>

              {form.comboItems.length === 0 ? (
                <button type="button" className="comp-empty" onClick={() => setPickerOpen(true)}>
                  No components yet
                  <small>Search and add items or services to compose this combo.</small>
                </button>
              ) : (
                <div className="comp-list">
                  {form.comboItems.map((c, idx) => {
                    const item = c.kind === 'modifier' ? undefined : items.find((i) => i.id === c.itemId)
                    return (
                      <div className="comp-card" key={`${c.kind}-${c.itemId ?? c.modifierId}-${idx}`}>
                        <div className="comp-row">
                          <span className="comp-thumb">
                            {c.kind === 'modifier' ? '✂️' : categoryEmoji(item?.category || '')}
                          </span>
                          <div className="comp-body">
                            <div className="comp-name">{componentLabel(c)}</div>
                            <div className="comp-base">
                              {c.kind === 'modifier' ? 'Service' : 'Base'} {settings.currency}
                              {componentUnit(c)}
                              {c.kind !== 'modifier' && item ? ` · ${item.stock} in stock` : ''}
                            </div>
                          </div>
                          <div className="comp-field">
                            <label>Qty</label>
                            <input
                              type="number"
                              min={1}
                              value={c.qty}
                              onChange={(e) =>
                                updateComponent(idx, { qty: Math.max(1, Number(e.target.value) || 1) })
                              }
                            />
                          </div>
                          <div className={`comp-field comp-field--price${c.price != null ? ' is-override' : ''}`}>
                            <label>
                              Price
                              {c.price != null && (
                                <button
                                  type="button"
                                  className="comp-reset"
                                  title="Use catalogue price"
                                  onClick={() => resetComponentPrice(idx)}
                                >
                                  ↺
                                </button>
                              )}
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              placeholder={String(componentUnit(c))}
                              value={c.price ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value
                                updateComponent(idx, { price: raw === '' ? undefined : Math.max(0, Number(raw)) })
                              }}
                            />
                          </div>
                          <div className="comp-field comp-field--total">
                            <label>Total</label>
                            <div className="comp-total-cell">
                              {settings.currency}
                              {Math.round(componentPrice(c) * c.qty).toLocaleString('en-IN')}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="comp-x"
                            onClick={() => removeComponent(idx)}
                            aria-label={`Remove ${componentLabel(c)}`}
                          >
                            <Delete24Regular width={15} height={15} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="comp-total">
                <span>
                  À la carte value <b>{settings.currency}{comboValue.toLocaleString('en-IN')}</b>
                  {comboValue > form.sellingPrice && form.sellingPrice > 0 ? (
                    <span className="ie-badge ie-badge--emerald" style={{ marginLeft: 8 }}>
                      saves {settings.currency}
                      {(comboValue - form.sellingPrice).toLocaleString('en-IN')}
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="ie-mini"
                  onClick={() => setForm((f) => ({ ...f, sellingPrice: comboValue }))}
                >
                  Use component total
                </button>
              </div>
            </section>
          )}

          {/* pricing ---------------------------------------------------- */}
          <section className="ie-panel">
            <div className="ie-panel-head">
              <h2>💰 Pricing</h2>
              <span className={`ie-badge ${form.sellingPrice >= effectiveCost ? 'ie-badge--emerald' : 'ie-badge--slate'}`}>
                {marginPct(form.sellingPrice, effectiveCost)}% margin
              </span>
            </div>
            <div className="ie-fields">
              <div className="ie-field">
                <label>{isCombo ? 'Cost (from components)' : 'Cost price'}</label>
                {isCombo ? (
                  <div className="fchip fchip--purple" style={{ height: 38, borderRadius: 10 }}>
                    🧾 {settings.currency}
                    {comboCostValue.toLocaleString('en-IN')}
                  </div>
                ) : (
                  <input
                    className="finput"
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.costPrice || ''}
                    onChange={setNum('costPrice')}
                  />
                )}
              </div>
              <div className="ie-field">
                <label>Selling price ({settings.currency}) *</label>
                <input
                  className="finput"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.sellingPrice || ''}
                  onChange={setNum('sellingPrice')}
                />
              </div>
              {!isCombo && (
                <div className="ie-field">
                  <label>Stock qty</label>
                  <input
                    className="finput"
                    type="number"
                    min={0}
                    value={form.stock || ''}
                    onChange={setNum('stock')}
                  />
                </div>
              )}
              <div className="ie-field">
                <label>Margin</label>
                <div className="ie-kv" style={{ borderBottom: 'none', padding: '0 0 8px' }}>
                  <span>
                    {settings.currency}
                    {Math.round(form.sellingPrice - effectiveCost).toLocaleString('en-IN')}
                  </span>
                  <b>{marginPct(form.sellingPrice, effectiveCost)}%</b>
                </div>
              </div>
            </div>
            {isCombo && (
              <div className="ie-hint">Combo stock is derived from its item components; services never affect stock.</div>
            )}
          </section>

          {/* services --------------------------------------------------- */}
          <section className="ie-panel">
            <div className="ie-panel-head">
              <h2>✂️ Services</h2>
              <Link className="ie-mini" to="/items?tab=services" style={{ textDecoration: 'none' }}>
                Manage
              </Link>
            </div>
            {modifiers.length === 0 ? (
              <div className="ie-hint">No services yet — add alterations, embroidery or printing from the Services tab.</div>
            ) : (
              modifiers.map((m) => (
                <div className="ie-kv" key={m.id}>
                  <span>{m.active ? m.name : `${m.name} (paused)`}</span>
                  <b>
                    {settings.currency}
                    {m.price}
                    {m.costPrice ? (
                      <span style={{ color: 'var(--ie-muted)', fontWeight: 600 }}>
                        {' '}
                        · cost {settings.currency}
                        {m.costPrice}
                      </span>
                    ) : null}
                  </b>
                </div>
              ))
            )}
            <div className="ie-hint">Attach a service to any bill line with ✂️ Customise at billing.</div>
          </section>
        </div>

        {/* sidebar ------------------------------------------------------ */}
        <aside className="ie-side">
          <section className="ie-panel ie-preview">
            <div className="ie-preview__thumb">{previewEmoji}</div>
            <div className="ie-preview__name">{form.name || 'Untitled item'}</div>
            <div className="ie-preview__price">
              {settings.currency}
              {(form.sellingPrice || 0).toLocaleString('en-IN')}
            </div>
            <div style={{ marginTop: 10, display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
              <span className={`chip-ie ${isCombo ? 'chip-ie--violet' : isVariant ? 'chip-ie--blue' : 'chip-ie--emerald'}`}>
                {isCombo ? 'Combo bundle' : isVariant ? 'Variant' : 'Standard'}
              </span>
              {(!isCombo || form.category !== 'Combos') && (
                <span className="chip-ie">{form.category || 'Other'}</span>
              )}
            </div>
          </section>

          <section className="ie-panel">
            <div className="ie-label">Availability</div>
            <div className="ie-switch">
              <span>Active on the POS</span>
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
              />
            </div>
            <div className="ie-kv" style={{ marginTop: 6 }}>
              <span>{isCombo ? 'Available bundles' : 'Stock on hand'}</span>
              <b style={{ color: (!isCombo && form.stock <= 0) || availability <= 0 ? '#b91c1c' : undefined }}>
                {isCombo ? availability : form.stock}
              </b>
            </div>
            <div className="ie-kv">
              <span>{isCombo ? 'Components' : 'SKU'}</span>
              <b>{isCombo ? form.comboItems.length : form.sku || '—'}</b>
            </div>
          </section>

          <section className="ie-panel">
            <div className="ie-label">Numbers</div>
            <div className="ie-kv">
              <span>Cost</span>
              <b>
                {settings.currency}
                {Math.round(effectiveCost).toLocaleString('en-IN')}
              </b>
            </div>
            <div className="ie-kv">
              <span>Price</span>
              <b>
                {settings.currency}
                {(form.sellingPrice || 0).toLocaleString('en-IN')}
              </b>
            </div>
            <div className="ie-kv">
              <span>Margin</span>
              <b style={{ color: form.sellingPrice >= effectiveCost ? '#047857' : '#b91c1c' }}>
                {settings.currency}
                {Math.round(form.sellingPrice - effectiveCost).toLocaleString('en-IN')}
              </b>
            </div>
            <div className="ie-kv">
              <span>Markup</span>
              <b>{marginPct(form.sellingPrice, effectiveCost)}%</b>
            </div>
          </section>

          {editing && (
            <section className="ie-panel">
              <button
                type="button"
                className="ie-btn ie-btn--outline"
                style={{ width: '100%', justifyContent: 'center', color: '#b91c1c' }}
                onClick={() => setConfirmDelete(true)}
              >
                <Delete24Regular width={15} height={15} /> Delete item
              </button>
            </section>
          )}
        </aside>
      </div>

      {/* component picker ------------------------------------------------ */}
      <Dialog open={pickerOpen} onClose={() => setPickerOpen(false)} title="Add component" wide>
        <div className="ie-search" style={{ maxWidth: '100%', marginBottom: 12 }}>
          <Search24Regular className="ie-search__ico" width={15} height={15} />
          <input
            autoFocus
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
            placeholder="Search items or services…"
          />
        </div>
        <div style={{ maxHeight: 340, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {pickerOptions.length === 0 && <div className="ie-hint">Nothing matches “{pickerQuery}”.</div>}
          {pickerOptions.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => addPicked(o)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 12,
                border: '1px solid var(--ie-border)',
                background: '#fff',
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <span className="comp-thumb">{o.emoji}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--ie-text)' }}>
                  {o.name}
                </span>
                <span style={{ display: 'block', fontSize: 11, color: 'var(--ie-muted)' }}>{o.meta}</span>
              </span>
              <Checkmark24Regular width={16} height={16} color="var(--ie-muted)" />
            </button>
          ))}
        </div>
      </Dialog>

      {/* delete confirm -------------------------------------------------- */}
      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete item?"
        footer={
          <>
            <button className="fbtn fbtn--secondary" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
            <button className="fbtn fbtn--danger" onClick={remove}>
              Delete
            </button>
          </>
        }
      >
        <p className="text-sm">
          “{editing?.name}” will be removed from the catalogue. Past bills keep their snapshot.
        </p>
      </Dialog>
    </div>
  )
}

/* ===================== route switch ===================== */
export default function ItemsPage() {
  const { id } = useParams()
  return id ? <ItemEditorPage /> : <CataloguePage />
}
