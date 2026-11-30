/* Variant matrix — the back-office v4 "Variants" panel flow, scoped to a
   clothing store: pick option groups (Size / Colour / Material), type their
   values, and every combination becomes one sellable SKU row.
   Mirrors lpos-backoffice-v4 features/items/components/item-form/parts/
   variants-panel.tsx (permute + recompute keyed by combination signature). */
import type { Item } from '../db/db'
import { makeSku } from '../db/barcode'

export type Attr = 'size' | 'color' | 'material'

export const ATTRS: Array<{ key: Attr; label: string; placeholder: string; suggestions: string[] }> = [
  { key: 'size', label: 'Size', placeholder: 'S, M, L… or 28, 30, 32', suggestions: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { key: 'color', label: 'Colour', placeholder: 'Navy, White, Black…', suggestions: ['Black', 'White', 'Navy', 'Grey', 'Maroon', 'Beige'] },
  { key: 'material', label: 'Material', placeholder: 'Cotton, Linen, Denim…', suggestions: ['Cotton', 'Linen', 'Denim', 'Silk', 'Polyester', 'Wool'] }
]

export const attrLabel = (a: Attr) => ATTRS.find((x) => x.key === a)?.label ?? a

export interface OptionGroup {
  attr: Attr | ''
  values: string[]
}

export interface VariantRow {
  /** combination signature — survives regeneration so edits stick to their row */
  key: string
  /** existing SKU (item id) when editing */
  id?: number
  name: string
  size?: string
  color?: string
  material?: string
  sku: string
  barcode: string
  costPrice: number
  sellingPrice: number
  stock: number
  active: boolean
  /** saved SKU whose combination left the matrix — deactivated on save, never deleted */
  removed?: boolean
}

type Combo = Partial<Record<Attr, string>>

const norm = (v?: string) => (v || '').trim().toLowerCase()

/** Groups that take part in the matrix (attribute chosen + at least one value). */
export function liveAttrs(groups: OptionGroup[]): Attr[] {
  return groups.filter((g) => g.attr && g.values.length > 0).map((g) => g.attr as Attr)
}

export function signature(r: Combo, attrs: Attr[]) {
  return attrs.map((a) => norm(r[a])).join('|')
}

/** Cartesian product of the option groups' values. */
export function permute(groups: OptionGroup[]): Combo[] {
  const live = groups.filter((g) => g.attr && g.values.length > 0)
  if (live.length === 0) return []
  return live.reduce<Combo[]>(
    (acc, g) => acc.flatMap((c) => g.values.map((v) => ({ ...c, [g.attr as Attr]: v }))),
    [{}]
  )
}

/** "Small · Red" style label for a row. */
export function comboLabel(r: Combo, attrs: Attr[]) {
  return attrs.map((a) => r[a]).filter(Boolean).join(' · ') || 'Default'
}

/**
 * Rebuild the matrix after the option groups change. Rows are matched by
 * combination, so SKU / price / stock edits survive; new combinations get a
 * fresh row from `defaults`; saved SKUs that drop out are kept as `removed`
 * (BO soft-delete), unsaved ones simply disappear.
 */
export function recompute(
  groups: OptionGroup[],
  rows: VariantRow[],
  defaults: { name: string; costPrice: number; sellingPrice: number }
): VariantRow[] {
  const attrs = liveAttrs(groups)
  const combos = permute(groups)
  const byKey = new Map<string, VariantRow>()
  for (const r of rows) {
    const k = signature(r, attrs)
    // keep the first match; a saved SKU wins over an unsaved one
    if (!byKey.has(k) || (r.id && !byKey.get(k)!.id)) byKey.set(k, r)
  }
  const used = new Set<VariantRow>()
  const out: VariantRow[] = combos.map((c) => {
    const k = signature(c, attrs)
    const hit = byKey.get(k)
    if (hit) {
      used.add(hit)
      return { ...hit, key: k, removed: false }
    }
    return {
      key: k,
      name: defaults.name,
      ...c,
      sku: makeSku(defaults.name || 'ITEM', c.size, c.color, c.material),
      barcode: '',
      costPrice: defaults.costPrice,
      sellingPrice: defaults.sellingPrice,
      stock: 0,
      active: true
    }
  })
  for (const r of rows) {
    if (r.id && !used.has(r)) out.push({ ...r, removed: true })
  }
  return out
}

/** Option groups reconstructed from saved SKUs (first-seen value order). */
export function groupsFromItems(items: Pick<Item, 'size' | 'color' | 'material'>[]): OptionGroup[] {
  const groups: OptionGroup[] = []
  for (const a of ATTRS) {
    const seen = new Map<string, string>()
    for (const it of items) {
      const v = (it[a.key] || '').trim()
      if (v && !seen.has(norm(v))) seen.set(norm(v), v)
    }
    if (seen.size) groups.push({ attr: a.key, values: [...seen.values()] })
  }
  return groups
}

export function rowsFromItems(items: Item[], groups: OptionGroup[]): VariantRow[] {
  const attrs = liveAttrs(groups)
  return items.map((it) => ({
    key: signature(it, attrs),
    id: it.id,
    name: it.name,
    size: it.size,
    color: it.color,
    material: it.material,
    sku: it.sku || '',
    barcode: it.barcode || '',
    costPrice: it.costPrice,
    sellingPrice: it.sellingPrice,
    stock: it.stock,
    active: it.active
  }))
}

/** Values already used by a saved SKU — locked so a save can never orphan stock. */
export function lockedValues(rows: VariantRow[], attr: Attr): Set<string> {
  return new Set(rows.filter((r) => r.id && !r.removed).map((r) => norm(r[attr])).filter(Boolean))
}

/**
 * SKU / barcode uniqueness across the whole catalogue (pos-api-v2
 * assertUniqueCodes): codes must be unique among other items and within the
 * rows being saved. Returns a human message, or '' when clean.
 */
export function duplicateCode(
  codes: Array<{ sku?: string; barcode?: string }>,
  others: Pick<Item, 'sku' | 'barcode' | 'name'>[]
): string {
  const seenSku = new Set<string>()
  const seenBar = new Set<string>()
  for (const c of codes) {
    const sku = norm(c.sku)
    const bar = norm(c.barcode)
    if (sku) {
      if (seenSku.has(sku)) return `SKU “${c.sku}” is used twice in this item`
      const hit = others.find((o) => norm(o.sku) === sku)
      if (hit) return `SKU “${c.sku}” already belongs to ${hit.name}`
      seenSku.add(sku)
    }
    if (bar) {
      if (seenBar.has(bar)) return `Barcode “${c.barcode}” is used twice in this item`
      const hit = others.find((o) => norm(o.barcode) === bar)
      if (hit) return `Barcode “${c.barcode}” already belongs to ${hit.name}`
      seenBar.add(bar)
    }
  }
  return ''
}
