import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'fs'

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu'],
  userDataDir: '/tmp/stitch-print-profile-' + Date.now()
})
const page = await browser.newPage()
await page.setViewport({ width: 1280, height: 900 })
const errs = []
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ': ' + m.text())
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const goto = async (hash) => {
  await page.evaluate((h) => (location.hash = h), hash)
  await sleep(700)
}

await page.goto('http://localhost:4173/#/settings', { waitUntil: 'networkidle2' })
await sleep(800)
// seed demo data
const seeded = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Load sample data'))
  if (btn) { btn.click(); return true }
  return false
})
console.log('seeded:', seeded)
await sleep(2200)

// billing → add 2 items
await goto('#/billing')
const tiles0 = await page.$$('.item-tile')
console.log('item-tiles:', tiles0.length)
await page.evaluate(() => document.querySelectorAll('.item-tile')[0]?.click())
await sleep(350)
await page.evaluate(() => document.querySelectorAll('.item-tile')[1]?.click())
await sleep(400)
const cartInfo = await page.evaluate(() => ({
  panel: !!document.getElementById('cart-panel'),
  rows: document.querySelectorAll('#cart-panel .row-between').length,
  collectBtn: [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Collect payment'))
}))
console.log('cart:', JSON.stringify(cartInfo))

// collect payment
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Collect payment'))?.click())
await sleep(400)
const payDialog = await page.evaluate(() => !!document.querySelector('.fdialog'))
console.log('payment dialog open:', payDialog)
await page.evaluate(() => [...document.querySelectorAll('.fdialog b')].find((b) => b.textContent.trim() === 'exact')?.click())
await sleep(300)
const paid = await page.evaluate(() => Number(document.querySelectorAll('.fdialog input')[0]?.value || 0))
console.log('amount paid:', paid)
const confirmBtn = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))
  return btn ? btn.textContent : null
})
console.log('confirm button:', confirmBtn)
await page.evaluate(() => [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))?.click())
await sleep(2500)
const now = await page.evaluate(() => {
  const d = document.querySelector('.fdialog')
  return { title: d?.querySelector('.fdialog__head h3')?.textContent || null, receipt: !!document.querySelector('.receipt'), portal: !!document.getElementById('print-root') }
})
console.log('after confirm:', JSON.stringify(now))
console.log('console:', errs.slice(0, 5))

const dialogInfo = await page.evaluate(() => {
  const d = document.querySelector('.fdialog')
  if (!d) return null
  return {
    title: d.querySelector('.fdialog__head h3')?.textContent,
    hasReceipt: !!d.querySelector('.receipt'),
    printBtn: [...d.querySelectorAll('button')].find((b) => b.textContent.includes('Print'))?.textContent || null
  }
})
console.log('bill-saved dialog:', JSON.stringify(dialogInfo))

const portalScreen = await page.evaluate(() => {
  const p = document.getElementById('print-root')
  return p
    ? { exists: true, screenDisplay: getComputedStyle(p).display, receipt: !!p.querySelector('.receipt'), invoice: p.textContent.includes('Invoice') }
    : { exists: false }
})
console.log('print portal on screen:', JSON.stringify(portalScreen))

const before = await page.evaluate(() => ({
  root: getComputedStyle(document.getElementById('root')).display,
  portal: getComputedStyle(document.getElementById('print-root')).display
}))
console.log('BEFORE print media:', JSON.stringify(before))

await page.emulateMediaType('print')
const during = await page.evaluate(() => ({
  root: getComputedStyle(document.getElementById('root')).display,
  portal: getComputedStyle(document.getElementById('print-root')).display,
  receiptVisibleHeight: document.getElementById('print-root').getBoundingClientRect().height
}))
console.log('DURING print media:', JSON.stringify(during))

mkdirSync('/tmp/stitch-print', { recursive: true })
const pdfBuf = await page.pdf({ path: '/tmp/stitch-print/receipt.pdf', preferCSSPageSize: true, printBackground: true })
const pdf = pdfBuf.toString('latin1')
console.log('PDF bytes:', pdfBuf.length)
console.log('PDF raw pages:', (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length)

// Text + geometry inside the PDF are compressed; use pdftotext + pdfinfo when present
const { execSync } = await import('child_process')
function shell(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8' })
  } catch {
    return ''
  }
}
const pdfText = shell(`pdftotext ${JSON.stringify('/tmp/stitch-print/receipt.pdf')} -`)
const pdfInfo = shell(`pdfinfo ${JSON.stringify('/tmp/stitch-print/receipt.pdf')}`)
console.log('PDF page size (pdfinfo):', (pdfInfo.match(/Page size:\s*[^\n]*/) || ['n/a'])[0])
console.log('PDF pages (pdfinfo):', (pdfInfo.match(/Pages:\s*(\d+)/) || [])[1])
console.log('PDF has invoice no. (pdftotext):', pdfText.includes('SB'))
console.log('PDF has TOTAL (pdftotext):', pdfText.includes('TOTAL'))
console.log('PDF has store name (pdftotext):', pdfText.includes('StitchBill'))
const sizeOk = /227\.0\d+ x 841\.9\d+/.test(pdfInfo)
const pagesOk = (pdfInfo.match(/Pages:\s*(\d+)/) || [])[1] === '1'
const contentOk = pdfText.includes('TOTAL') && pdfText.includes('SB') && pdfText.includes('StitchBill')
console.log('PRINT TEST:', sizeOk && pagesOk && contentOk ? 'PASS' : 'CHECK MANUALLY (see above)')

await page.emulateMediaType('screen')
const after = await page.evaluate(() => getComputedStyle(document.getElementById('print-root')).display)
console.log('portal display back on screen:', after)

console.log('console errors/warnings:', errs.length ? errs.slice(0, 4) : '(none)')
await browser.close()
