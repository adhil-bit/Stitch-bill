import puppeteer from 'puppeteer-core'

/**
 * Minimal catalogue flow test:
 *   item (standard/variant) → combo bundle → modifier extras → billing → stock
 */
const URL = process.argv[2] || 'http://localhost:4173/'
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu'],
  userDataDir: process.env.PROFILE || '/tmp/stitch-catalogue-profile'
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 1000 })
const errors = []
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
function check(ok, label) {
  console.log(`  ${ok ? '✓' : '✗'} ${label}`)
  if (!ok) fails++
}
const lastSale = async () => {
  return page.evaluate(
    () =>
      new Promise((res) => {
        const o = indexedDB.open('stitchbill')
        o.onsuccess = () => {
          const tx = o.result.transaction('sales', 'readonly')
          const g = tx.objectStore('sales').getAll()
          g.onsuccess = () => {
            // flat list of every stored sale line; demo sales can outrank ours by date
            res((g.result || []).flatMap((sale) => sale.items || []))
          }
        }
        o.onerror = () => res([])
      })
  )
}

const openTab = async (label) => {
  await page.evaluate((l) => {
    ;[...document.querySelectorAll('.seg-btn')].find((b) => b.textContent.includes(l))?.click()
  }, label)
  await sleep(600)
}
const rows = async () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.ie-table tbody tr')].map((r) => r.textContent.replace(/\s+/g, ' ').trim())
  )
const openRow = async (match) => {
  await page.evaluate((m) => {
    const tr = [...document.querySelectorAll('.ie-table tbody tr')].find((r) => r.textContent.includes(m))
    tr?.click()
  }, match)
  await sleep(900)
}
const goto = async (hash) => {
  await page.evaluate((h) => (location.hash = h), hash)
  await sleep(800)
}

await page.goto(URL + '#/settings', { waitUntil: 'networkidle2' })
await sleep(900)
// Reset local state so the run is repeatable in the same browser profile
await page.evaluate(async () => {
  localStorage.clear()
  await new Promise((res) => {
    const r = indexedDB.deleteDatabase('stitchbill')
    r.onsuccess = r.onerror = r.onblocked = () => res(true)
  })
})
await page.goto(URL + '#/settings', { waitUntil: 'networkidle2' })
await page.reload({ waitUntil: 'networkidle2' })
await sleep(1200)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Load sample data'))
  b?.click()
})
await sleep(2200)

// 1) Items page has the three tabs
console.log('\n[1] Catalogue page')
await goto('#/items')
const tabs = await page.evaluate(() => [...document.querySelectorAll('.seg-btn')].map((b) => b.textContent.trim()))
check(tabs.some((t) => t.includes('Variants')) && tabs.some((t) => t.includes('Combos')), `tabs present: ${tabs.join(' · ')}`)
const stats = await page.evaluate(() => [...document.querySelectorAll('.kpi')].map((s) => s.textContent.replace(/\s+/g, ' ').trim()))
check(stats.length === 4, `four stat cards (${stats.join(' | ')})`)
check(/Total items\s*16/.test(stats.join(' | ')), 'total items counts variants + combos')

// 2) Combos tab lists demo combos
console.log('\n[2] Combo list')
await openTab('Combos')
const comboRows = await rows()
check(comboRows.length >= 2, `demo combos listed (${comboRows.length})`)

// 3) Combo editor shows the Combo type card active + components
console.log('\n[3] Combo editor page')
await openRow('Office Starter')
const editor = await page.evaluate(() => {
  const p = document.querySelector('.ie-page')
  if (!p) return null
  return {
    title: p.querySelector('.page-head h1')?.textContent || '',
    crumb: p.querySelector('.crumbs')?.textContent?.replace(/\s+/g, ' ').trim() || '',
    typeCards: p.querySelectorAll('.type-card').length,
    activeType: p.querySelector('.type-card.is-active')?.textContent || '',
    comps: p.querySelectorAll('.comp-card').length,
    panels: p.querySelectorAll('.ie-panel').length,
    locked: [...p.querySelectorAll('.type-card')].filter((b) => b.disabled).length
  }
})
check(!!editor, 'editor page opened')
check(editor?.typeCards === 3, '3 type cards (Standard / Variants / Composite)')
check(/combo/i.test(editor?.title || ''), `page titled for a combo ("${editor?.title}")`)
check((editor?.activeType || '').includes('Composite'), `Combo card active ("${(editor?.activeType || '').trim()}")`)
check(editor?.comps === 3, `combo components listed (${editor?.comps})`)
check((editor?.panels || 0) >= 4, `panel layout rendered (${editor?.panels} panels)`)
check(editor?.locked === 2, 'type is locked on edit (reference behaviour)')
const refLayout = await page.evaluate(() => {
  const grid = document.querySelector('.ie-grid')
  const styles = grid ? getComputedStyle(grid) : null
  return styles ? styles.gridTemplateColumns.split(' ').length : 0
})
check(refLayout === 2, `two-column editor layout (${refLayout} columns)`)
await goto('#/items')

// 4) Billing: combo tile + added cart shows components
console.log('\n[4] Billing combo + modifiers')
await goto('#/billing')
const tiles = await page.evaluate(() =>
  [...document.querySelectorAll('.item-tile')].map((t) => t.textContent.replace(/\s+/g, ' ').trim())
)
const comboTile = tiles.findIndex((t) => t.includes('Combo'))
check(comboTile >= 0, `combo tile shown in POS grid (${tiles.length} tiles)`)
await page.evaluate((i) => document.querySelectorAll('.item-tile')[i]?.click(), comboTile)
await sleep(500)
const cartText = await page.evaluate(() => document.getElementById('cart-panel')?.textContent || '')
check(cartText.includes('🎁'), 'cart line lists combo components')
const lines = await page.evaluate(() => document.querySelectorAll('#cart-panel .row-between').length)
check(lines >= 1, `cart has a combo line (${lines})`)

// capture component stock before checkout (socks are bundled ×2)
const socksBefore = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#cart-panel .row-between')]
  return rows.length
})

// checkout
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Collect payment'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.fdialog b')].find((b) => b.textContent.trim() === 'exact')?.click())
await sleep(300)
const paid = await page.evaluate(() => Number(document.querySelectorAll('.fdialog input')[0]?.value || 0))
check(paid > 0, `combo bill total (${paid})`)
await page.evaluate(() => [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))?.click())
await sleep(1600)
const saved = await page.evaluate(() => !!document.querySelector('.receipt'))
check(saved, 'combo sale saved + receipt rendered')
const receiptText = await page.evaluate(() => document.querySelector('.receipt')?.textContent || '')
check(receiptText.includes('🎁'), 'receipt shows combo components')
const officeCost = await lastSale()
const officeLine = officeCost.find((l) => /Office/.test(l.name || ''))
check(officeLine?.cost === 1200, `combo line carries derived component cost 1200 (got ${officeLine?.cost})`)

// 5) Component stock was deducted (Socks −2)
console.log('\n[5] Component stock deduction')
await goto('#/items')
const socks = await page.evaluate(
  () =>
    new Promise((res) => {
      const o = indexedDB.open('stitchbill')
      o.onsuccess = () => {
        const g = o.result.transaction('items', 'readonly').objectStore('items').getAll()
        g.onsuccess = () =>
          res((g.result || []).filter((i) => /socks/i.test(i.name)).map((i) => [i.name, i.stock]))
      }
      o.onerror = () => res([])
    })
)
check(
  socks.some(([, stock]) => stock === 58),
  `component stock deducted (${socks.map(([n, s]) => `${n}: ${s}`).join(', ') || 'n/a'}; was 60, combo uses 2)`
)

// 6) Modifiers attachable to a line
console.log('\n[6] Modifiers / extras')
await goto('#/billing')
const hasCustomise = await page.evaluate(() => !!document.querySelector('.tile-extras'))
check(hasCustomise, 'Customise (modifier) button available on tiles')
if (hasCustomise) {
  await page.evaluate(() => document.querySelector('.tile-extras')?.click())
  await sleep(500)
  const dlg = await page.evaluate(() => {
    const d = document.querySelector('.fdialog')
    return d ? { title: d.querySelector('.fdialog__head h3')?.textContent || '', text: d.textContent } : null
  })
  check(!!dlg && /service|modifier|add-on|customise/i.test(dlg.title + dlg.text), `extras dialog opens (${dlg?.title})`)
  await page.evaluate(() => document.querySelector('.fdialog .fbtn--secondary')?.click())
}

// 7) Variants tab must not duplicate combos
console.log('\n[7] Tabs stay separate')
await goto('#/items')
await openTab('Variants')
const variantRows = await rows()
check(variantRows.length === 14, `variants tab lists 14 SKUs (${variantRows.length})`)
check(!variantRows.some((t) => /Combo/.test(t)), 'variants tab excludes combos')

// 8) A combo can bundle a service (alteration) as well as items
console.log('\n[8] Services inside a combo')
await openTab('Combos')
const comboRows2 = await rows()
check(comboRows2.some((t) => /bundle/.test(t)), 'combo rows show derived availability')
check(comboRows2.some((t) => t.includes('Festive')), 'Festive combo listed')
await openRow('Festive')
const festiveEditor = await page.evaluate(() => {
  const p = document.querySelector('.ie-page')
  return {
    comps: p?.querySelectorAll('.comp-card').length || 0,
    text: p?.textContent?.replace(/\s+/g, ' ') || '',
    names: [...(p?.querySelectorAll('.comp-name') || [])].map((n) => n.textContent.trim())
  }
})
check(festiveEditor.comps === 3, `combo has 2 items + 1 service (${festiveEditor.comps} rows)`)
check(/Alterations/.test(festiveEditor.text), 'service row visible in the combo builder')
check(/Cost \(from components\)/.test(festiveEditor.text), 'combo cost is derived from components')
check(/1,650/.test(festiveEditor.text), 'combo cost includes the bundled service cost (₹1650)')

// add another service component through the picker and save
await page.evaluate(() => {
  ;[...document.querySelectorAll('.ie-page button')].find((b) => b.textContent.includes('Add component'))?.click()
})
await sleep(400)
const pickerOpen = await page.evaluate(() => !!document.querySelector('.fdialog'))
check(pickerOpen, 'component picker opens')
await page.evaluate(() => {
  const input = document.querySelector('.fdialog input[placeholder*="Search"]')
  if (input) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, 'Embroidery')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
})
await sleep(300)
const picked = await page.evaluate(() => {
  const opt = [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Embroidery'))
  opt?.click()
  return !!opt
})
check(picked, 'service selectable in the picker')
await sleep(400)
const compsAfter = await page.evaluate(() => document.querySelectorAll('.ie-page .comp-card').length)
check(compsAfter === 4, `component added to the combo (${compsAfter} rows)`)
await page.evaluate(() => {
  ;[...document.querySelectorAll('.ie-savebar button')].find((b) => /Update|Save/.test(b.textContent))?.click()
})
await sleep(1400)
const backOnList = await page.evaluate(() => location.hash)
check(backOnList === '#/items', `saving returns to the catalogue (${backOnList})`)
const savedRows = await (async () => {
  await openTab('Combos')
  await openRow('Festive')
  const n = await page.evaluate(() => document.querySelectorAll('.ie-page .comp-card').length)
  await goto('#/items')
  return n
})()
check(savedRows === 4, `combo saved with the extra service (${savedRows} rows)`)

// services tab shows the per-service cost
await openTab('Services')
const servicesText = await page.evaluate(() => document.body.textContent || '')
check(/40/.test(servicesText) && /Alterations/.test(servicesText), 'services list shows the per-service cost')

// 9) Bill the service-bearing combo: receipt lists it, stocks drop for items only
console.log('\n[9] Billing a combo with a service')
await goto('#/billing')
const posTiles = await page.evaluate(() =>
  [...document.querySelectorAll('.item-tile')].map((t) => t.textContent.replace(/\s+/g, ' ').trim())
)
const fi = posTiles.findIndex((t) => t.includes('Festive'))
check(fi >= 0, 'Festive combo in POS grid')
const customiseEnabled = await page.evaluate(() => {
  const wrap = [...document.querySelectorAll('.tile-wrap')].find((w) => w.textContent.includes('Festive'))
  const b = wrap?.querySelector('.tile-extras')
  return b ? !b.disabled : null
})
check(customiseEnabled === true, 'Customise enabled on combo tiles (virtual stock no longer blocks it)')
await page.evaluate((i) => document.querySelectorAll('.item-tile')[i]?.click(), fi)
await sleep(500)
const festiveCart = await page.evaluate(() => document.getElementById('cart-panel')?.textContent || '')
check(/Alterations/.test(festiveCart), 'cart line names the bundled service')
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Collect payment'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.fdialog b')].find((b) => b.textContent.trim() === 'exact')?.click())
await sleep(300)
await page.evaluate(() => [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))?.click())
await sleep(1600)
const festiveReceipt = await page.evaluate(() => document.querySelector('.receipt')?.textContent || '')
check(/Alterations/.test(festiveReceipt), 'receipt lists the bundled service')
const festiveCost = await lastSale()
const festiveLine = festiveCost.find((l) => /Festive/.test(l.name || ''))
// 1650 (saree + scarf + alterations) + 30 (embroidery added in [8])
check(festiveLine?.cost === 1680, `combo cost = items + both service costs, 1680 (got ${festiveLine?.cost})`)

// 10) Bill an item with an alteration, then check the Reports service margin
console.log('\n[10] Service margin in Reports')
await goto('#/billing')
await page.evaluate(() => document.querySelector('.tile-extras')?.click())
await sleep(500)
await page.evaluate(() => {
  const d = document.querySelector('.fdialog')
  ;[...d.querySelectorAll('button')].find((b) => b.textContent.includes('Alterations'))?.click()
})
await sleep(300)
await page.evaluate(() => {
  const d = document.querySelector('.fdialog')
  const add = [...d.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Add ·'))
  add?.click()
})
await sleep(500)
const modCart = await page.evaluate(() => document.getElementById('cart-panel')?.textContent || '')
check(/Alterations/.test(modCart), 'alteration attached to the cart line')
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Collect payment'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.fdialog b')].find((b) => b.textContent.trim() === 'exact')?.click())
await sleep(300)
await page.evaluate(() => [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))?.click())
await sleep(1600)

await goto('#/reports')
await sleep(900)
const svc = await page.evaluate(() => ({
  panel: document.getElementById('services-panel')?.textContent?.replace(/\s+/g, ' ') || '',
  pct: document.getElementById('service-margin-pct')?.textContent?.replace(/\s+/g, ' ') || ''
}))
check(/Alterations/.test(svc.panel), 'services panel lists the alteration')
check(/150/.test(svc.panel), 'service charge counted (150)')
check(/40/.test(svc.panel), 'service cost counted (40)')
check(/110/.test(svc.panel), 'service margin computed (110)')
check(/73%/.test(svc.pct), `service margin % shown (${svc.pct.trim()})`)

// 11) Combo revenue is attributed to its components in reports
console.log('\n[11] Combo revenue split across components')
await page.evaluate(
  () =>
    new Promise((res) => {
      const o = indexedDB.open('stitchbill')
      o.onsuccess = () => {
        const tx = o.result.transaction('sales', 'readwrite')
        tx.objectStore('sales').clear()
        tx.oncomplete = () => res(true)
      }
      o.onerror = () => res(false)
    })
)
await page.goto(URL + '#/billing', { waitUntil: 'networkidle2' })
await page.reload({ waitUntil: 'networkidle2' })
await sleep(1200)
const posAfterClear = await page.evaluate(() =>
  [...document.querySelectorAll('.item-tile')].map((t) => t.textContent.replace(/\s+/g, ' ').trim())
)
const oi = posAfterClear.findIndex((t) => t.includes('Office'))
check(oi >= 0, 'Office combo available after clearing sales')
await page.evaluate((i) => document.querySelectorAll('.item-tile')[i]?.click(), oi)
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Collect payment'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.fdialog b')].find((b) => b.textContent.trim() === 'exact')?.click())
await sleep(300)
await page.evaluate(() => [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))?.click())
await sleep(1500)

await goto('#/reports')
await sleep(1200)
const report = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.fcard')]
  const catCard = cards.find((c) => c.textContent.includes('Category revenue'))
  const yTicks = [...(catCard?.querySelectorAll('.recharts-yAxis text') || [])].map((t) => t.textContent.trim())
  const topCard = cards.find((c) => c.textContent.includes('Top selling items'))
  const rows = [...(topCard?.querySelectorAll('tbody tr') || [])].map((r) =>
    [...r.querySelectorAll('td')].map((td) => td.textContent.trim())
  )
  return { yTicks, rows }
})
check(report.yTicks.includes('Shirts') && report.yTicks.includes('Trousers'), `category chart uses component categories (${report.yTicks.join(', ')})`)
check(!report.yTicks.includes('Combos'), 'no generic "Combos" bucket in category revenue')
const socksRow = report.rows.find((r) => r[0]?.includes('Socks'))
check(!!socksRow && socksRow[1] === '2', `bundled component counted in top items (Socks qty ${socksRow?.[1]})`)
const trouserRow = report.rows.find((r) => r[0]?.includes('Trousers'))
check(!!trouserRow, 'Trousers component appears in top items')

console.log('\n[12] Per-component price override')
const payNow = async () => {
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Collect payment'))?.click())
  await sleep(400)
  await page.evaluate(() => [...document.querySelectorAll('.fdialog b')].find((b) => b.textContent.trim() === 'exact')?.click())
  await sleep(300)
  await page.evaluate(() => [...document.querySelectorAll('.fdialog button')].find((b) => b.textContent.includes('Confirm'))?.click())
  await sleep(1500)
}
const setPrice = (name, price) =>
  page.evaluate(
    ({ name, price }) => {
      const card = [...document.querySelectorAll('.comp-card')].find((c) => c.textContent.includes(name))
      const input = card?.querySelector('.comp-field--price input')
      if (!input) return false
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(input, String(price))
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    },
    { name, price }
  )

await goto('#/items')
await openTab('Combos')
await openRow('Office Starter')
check(await setPrice('Shirt', 200), 'component price is editable')
check(await setPrice('Trousers', 500), 'second component price is editable')
const rowTotals = await page.evaluate(() =>
  [...document.querySelectorAll('.comp-total-cell')].map((n) => n.textContent.trim())
)
check(rowTotals.includes('₹200') || rowTotals.some((t) => t.endsWith('200')), `row total follows the override (${rowTotals.join(' / ')})`)
check(
  (await page.evaluate(() => document.querySelectorAll('.comp-field--price.is-override').length)) === 2,
  'overridden rows are marked'
)
await page.evaluate(() => document.querySelector('.comp-field--price.is-override .comp-reset')?.click())
await sleep(250)
check(
  (await page.evaluate(() => document.querySelectorAll('.comp-field--price.is-override').length)) === 1,
  'reset restores the catalogue price'
)
await setPrice('Shirt', 200)
await setPrice('Trousers', 500)
await page.evaluate(() =>
  [...document.querySelectorAll('.ie-savebar button')].find((b) => /Update|Save/.test(b.textContent))?.click()
)
await sleep(1300)
// start from a clean ledger so the split can be checked exactly
await page.evaluate(
  () =>
    new Promise((res) => {
      const o = indexedDB.open('stitchbill')
      o.onsuccess = () => {
        const tx = o.result.transaction('sales', 'readwrite')
        tx.objectStore('sales').clear()
        tx.oncomplete = () => res(true)
      }
      o.onerror = () => res(false)
    })
)
await page.goto(URL + '#/billing', { waitUntil: 'networkidle2' })
await page.reload({ waitUntil: 'networkidle2' })
await sleep(1300)
const pos12 = await page.evaluate(() =>
  [...document.querySelectorAll('.item-tile')].map((t) => t.textContent.replace(/\s+/g, ' ').trim())
)
const oi12 = pos12.findIndex((t) => t.includes('Office'))
await page.evaluate((i) => document.querySelectorAll('.item-tile')[i]?.click(), oi12)
await sleep(400)
await payNow()
// the most recent Office line (demo sales can precede it)
const splitLine = (await lastSale()).filter((l) => /Office/.test(l.name || '')).at(-1)
check(splitLine?.comboItems?.find((c) => /Shirt/.test(c.name))?.price === 200, 'sale snapshot keeps the shirt override (200)')
check(splitLine?.comboItems?.find((c) => /Trousers/.test(c.name))?.price === 500, 'sale snapshot keeps the trousers override (500)')
const snapSum = (splitLine?.comboItems || []).reduce((a, c) => a + (c.price || 0) * c.qty, 0)
// 200 (shirt) + 500 (trousers) + 2 × 99 (socks)
check(snapSum === 898, `snapshot values sum to the override total (${snapSum})`)

await goto('#/reports')
await sleep(1200)
const exact = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.fcard')]
  const topCard = cards.find((c) => c.textContent.includes('Top selling items'))
  const rows = [...(topCard?.querySelectorAll('tbody tr') || [])].map((r) =>
    [...r.querySelectorAll('td')].map((td) => td.textContent.trim())
  )
  const catCard = cards.find((c) => c.textContent.includes('Category revenue'))
  return {
    rows,
    cats: [...(catCard?.querySelectorAll('.recharts-yAxis text') || [])].map((t) => t.textContent.trim())
  }
})
// 500 / 898 of the ₹1899 combo line ≈ ₹1057.35 (catalogue weights would give ~₹1107)
const trouserRevenue = exact.rows.find((r) => r[0]?.includes('Trousers'))?.[2] || ''
check(/1,?057/.test(trouserRevenue), `report splits by the override, not the catalogue price (Trousers ${trouserRevenue})`)
check(exact.cats.includes('Trousers') && !exact.cats.includes('Combos'), 'category chart still splits, no Combos bucket')

console.log('\nconsole errors:', errors.length ? errors.slice(0, 4) : '(none)')
await browser.close()
console.log(fails === 0 ? '\nCATALOGUE FLOW: PASS' : `\nCATALOGUE FLOW: ${fails} FAILURE(S)`)
process.exit(fails === 0 ? 0 : 1)
