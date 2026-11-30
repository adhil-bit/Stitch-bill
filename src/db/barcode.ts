import JsBarcode from 'jsbarcode'

/** Default formats accepted by the camera scanner (same as retail barcodes). */
export const SCAN_FORMATS = [
  'CODE_128',
  'EAN_13',
  'EAN_8',
  'UPC_A',
  'UPC_E',
  'ITF',
  'CODE_39',
  'CODE_93',
  'CODABAR'
] as const

/**
 * Renders a barcode SVG/EAN for the given value.
 * Works for CODE128 (any ASCII) and EAN-13 (needs 12 or 13 digits).
 * Returns an SVG-URL href; returns null when the value can't be encoded.
 */
export async function makeBarcodeDataUrl(value: string, width = 380, height = 90): Promise<string | null> {
  const v = (value || '').trim()
  if (!v) return null
  let format = 'CODE128'
  const digits = v.replace(/[^0-9]/g, '')
  if (/^[0-9]{12,13}$/.test(v)) format = 'EAN13'
  else if (!/^[A-Za-z0-9 _\-.:/+*$%]+$/.test(v)) return null
  void digits
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    await new Promise<void>((resolve, reject) => {
      JsBarcode(svg, v, {
        format,
        width: 2,
        height: 70,
        displayValue: true,
        font: '12px Segoe UI, sans-serif',
        margin: 4,
        lineColor: '#111'
      })
      // catch synchronous throw inside the callback via try
      resolve()
      void reject
    })
    const str = new XMLSerializer().serializeToString(svg)
    return `data:image/svg+xml;utf8,${encodeURIComponent(str)}`
  } catch (e) {
    console.warn('barcode encode failed', e)
    return null
  }
}

/** Generate a deterministic ISBN-style/CODE128 SKU barcode: SB + digits + checksum-ish. */
export function makeBarcode(seed: number, prefix = 'SB') {
  const core = String(Math.abs(Math.floor(seed)) % 100000000).padStart(8, '0')
  const checksum = core.split('').reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 3 : 1), 0) % 10
  return `${prefix}${core}${checksum}`
}

/** SKU suggestion: PRODUCT-SIZE-COLOR-MATERIAL, cleaned. */
export function makeSku(productName: string, size = '', color = '', material = '') {
  const clean = (s: string) =>
    s
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 4)
  const parts = [clean(productName) || 'SKU', clean(size), clean(color), clean(material)].filter(Boolean)
  return parts.join('-')
}