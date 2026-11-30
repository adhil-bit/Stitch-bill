/** Catalogue constants + tiny helpers shared by the Items list and the item editor. */

export const CATEGORIES = [
  'Shirts',
  'T-Shirts',
  'Jeans',
  'Trousers',
  'Kurtas',
  'Sarees',
  'Dresses',
  'Kids Wear',
  'Accessories',
  'Footwear',
  'Innerwear',
  'Combos',
  'Other'
]

const EMOJI: Record<string, string> = {
  Shirts: '👔',
  'T-Shirts': '👕',
  Jeans: '👖',
  Trousers: '👖',
  Kurtas: '🕌',
  Sarees: '🥻',
  Dresses: '👗',
  'Kids Wear': '🧒',
  Accessories: '🧣',
  Footwear: '👟',
  Innerwear: '🧦',
  Other: '🧵'
}

export function categoryEmoji(cat: string) {
  return EMOJI[cat] || '🧵'
}

/** Markup % off the selling price (0 when there is no cost yet). */
export function marginPct(price: number, cost: number) {
  return cost > 0 ? Math.round(((price - cost) / price) * 100) : 0
}
