// End-to-end smoke test against a real Chrome: loads sample data, creates a bill,
// checks out with cash and asserts the sale + loyalty points persisted.
// Usage: node scripts/e2e.mjs http://localhost:4173/
import puppeteer from 'puppeteer-core'

const base = process.argv[2] || 'http://localhost:4173/'
const CHROME = '/usr/bin/google-chrome'

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu'],
  // isolated profile
  userDataDir: '/tmp/stitch-e2e-profile-' + Date.now()
})

const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const problems = []
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(m.text())
})
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function goto(hash) {
  await page.goto(base + hash, { waitUntil: 'networkidle2' })
  await sleep(600)
}

let failures = 0
function assert(cond, label) {
  if (cond) {
    console.log('  ✓', label)
  } else {
    console.log('  ✗', label)
    failures++
  }
}

try {
  // 1) Load sample data from Settings
  console.log('\n[1] Load sample data')
  await goto('#/settings')
  const loadBtn = await page.$('xpath///text()[contains(., "Load sample data")]')
  // fallback: find by text
  const clicked = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Load sample data'))
    if (btn) { btn.click(); return true }
    return false
  })
  assert(clicked, 'sample data button found and clicked')
  await sleep(2500)

  // 2) Verify items now exist
  console.log('\n[2] Items inventory populated')
  await goto('#/items')
  const itemRows = await page.$$('.ie-table tbody tr')
  assert(itemRows.length >= 14, `item rows rendered (${itemRows.length})`)

  // 3) Go to billing, add items to cart (use JS clicks to avoid headless overlay interception)
  console.log('\n[3] Add items to cart')
  await goto('#/billing')
  const billTiles = await page.$$('.item-tile')
  assert(billTiles.length > 0, `billing product grid populated (${billTiles.length})`)
  await page.evaluate(() => document.querySelectorAll('.item-tile')[0].click())
  await sleep(350)
  await page.evaluate(() => document.querySelectorAll('.item-tile')[1].click())
  await sleep(400)
  const cartLines = await page.evaluate(() => document.querySelectorAll('#cart-panel .row-between').length)
  assert(cartLines >= 2, `cart has lines (${cartLines})`)

  // read total
  const totalText = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#cart-panel .r-row')]
    return rows.length ? rows[rows.length - 1].textContent : ''
  })
  const total = Number((totalText.match(/₹([\d,.]+)/) || [])[1]?.replace(/,/g, '') || 0)
  assert(total > 0, `bill total computed (₹${total})`)

  // 4) collect payment dialog
  console.log('\n[4] Checkout')
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Collect payment'))
    btn?.click()
  })
  await sleep(400)
  const dialogOpen = await page.evaluate(() => !!document.querySelector('.fdialog'))
  assert(dialogOpen, 'payment dialog opened')

  // fill amount received (exact quick-fill is a <b>, not a <button>)
  await page.evaluate(() => {
    const quick = [...document.querySelectorAll('.fdialog b')].find((b) => b.textContent.trim() === 'exact')
    quick?.click()
  })
  await sleep(400)
  const paid = await page.evaluate(() => Number(document.querySelectorAll('.fdialog input')[0]?.value || 0))
  assert(paid >= total, `amount received filled (₹${paid})`)

  // confirm & save
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))
    btn?.click()
  })
  await sleep(1500)
  const receipt = await page.evaluate(() => !!document.querySelector('.receipt'))
  assert(receipt, 'receipt printed')

  // 5) Verify sale persisted in reports
  console.log('\n[5] Verify sale persisted')
  await goto('#/reports')
  await sleep(800)
  const billRows = await page.evaluate(() => document.querySelectorAll('.ftable tbody tr').length)
  assert(billRows > 0, `sales report shows bills (${billRows})`)

  // 6) Verify reward ledger updated
  console.log('\n[6] Loyalty points accrued')
  await goto('#/rewards')
  await sleep(800)
  const ledgerRows = await page.evaluate(() => document.querySelectorAll('.fchip--green, .fchip--red').length)
  assert(ledgerRows > 0, `points ledger has entries (${ledgerRows})`)

  // 7) Settings persistence
  console.log('\n[7] Settings save works')
  await goto('#/settings')
  await page.evaluate(() => {
    const input = [...document.querySelectorAll('.finput')].find((i) => i.value.includes('StitchBill Fashion'))
    if (input) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(input, 'E2E Test Store')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Save settings'))
    btn?.click()
  })
  await sleep(600)
  const brandText = await page.evaluate(() => document.querySelector('.nav-brand .brand-name')?.textContent)
  assert(brandText === 'E2E Test Store', `store name persisted (${brandText})`)

  console.log('\n--- console errors ---')
  console.log(problems.length ? problems.join('\n') : '(none)')
  if (problems.some((p) => !/favicon|manifest/i.test(p))) {
    failures++
    console.log('runtime errors found')
  }
} catch (e) {
  console.error('TEST CRASH:', e)
  failures++
} finally {
  await browser.close()
}

console.log(failures === 0 ? '\nRESULT: PASS' : `\nRESULT: ${failures} FAILURE(S)`)
process.exit(failures === 0 ? 0 : 1)