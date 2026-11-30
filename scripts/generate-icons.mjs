// Generates PWA icons from an SVG source using sharp.
// Run: node scripts/generate-icons.mjs
import sharp from 'sharp'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public', 'icons')
mkdirSync(outDir, { recursive: true })

// Fluent-style flat icon: rounded blue square with a white "shirt/hanger" mark
// and a stitch-like bill fold.
const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3aa0f3"/>
      <stop offset="1" stop-color="#0f6cbd"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <path d="M176 128 L256 96 L336 128 L336 200 L304 200 L304 384 L208 384 L208 200 L176 200 Z"
        fill="none" stroke="#ffffff" stroke-width="26" stroke-linejoin="round"/>
  <path d="M208 248 L256 272 L304 248" fill="none" stroke="#ffffff" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M256 96 V72" stroke="#ffffff" stroke-width="18" stroke-linecap="round"/>
  <circle cx="368" cy="360" r="34" fill="#ffffff" opacity="0.92"/>
  <path d="M352 360 h32 M368 344 v32" stroke="#0f6cbd" stroke-width="10" stroke-linecap="round"/>
</svg>
`

writeFileSync(join(outDir, 'favicon.svg'), svg)

for (const size of [192, 512]) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(join(outDir, `pwa-${size}.png`))
  console.log(`wrote pwa-${size}.png`)
}
console.log('wrote favicon.svg')
