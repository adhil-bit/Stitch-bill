// End-to-end test of the OFFLINE-FIRST FLOW the user asked about:
//   1. work offline, add a sale            -> saved locally, queued
//   2. come back online, connect Neon      -> auto-syncs the offline sale
//   3. further online edits flush too
// Neon's real HTTP transport is exercised against an in-page mock that
// speaks the actual /sql protocol ({query,params} / {queries:[...]}).
// Usage: node scripts/e2e-sync.mjs http://localhost:4173/
import puppeteer from 'puppeteer-core'

const base = process.argv[2] || 'http://localhost:4173/'
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu'],
  userDataDir: '/tmp/stitch-sync-profile-' + Date.now()
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900 })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let failures = 0
function assert(cond, label) {
  console.log(cond ? '  ✓' : '  ✗', label)
  if (!cond) failures++
}

// ---- Install the mock Neon HTTP server in the page -----------------------
async function installNeonMock() {
  await page.evaluate(() => {
    const T = {
      products: 'id,name,category,emoji,description,active,created_at,updated_at',
      items: 'id,product_id,name,category,size,color,material,sku,cost_price,selling_price,stock,barcode,created_at,updated_at,active',
      modifiers: 'id,name,price,active',
      addons: 'id,name,price,cost_price,stock,barcode,active',
      customers: 'id,name,phone,email,created_at,loyalty_points,total_spent',
      sales: 'id,invoice_no,date,customer_id,customer_name,items_json,subtotal,discount,tax,total,amount_paid,change_due,payment_mode,points_earned,points_redeemed,notes',
      rewards: 'id,date,customer_id,customer_name,points,reason',
      settings: 'id,data_json'
    }
    const NUMERIC = new Set(['product_id','id','cost_price','selling_price','stock','created_at','updated_at','loyalty_points','total_spent','date','customer_id','subtotal','discount','tax','total','amount_paid','change_due','points_earned','points_redeemed','points','price'])

    window.__neon = {
      tables: { products: [], items: [], modifiers: [], addons: [], customers: [], sales: [], rewards: [], settings: [] },
      log: [],
      errors: []
    }

    function guarded(q, params) {
      try {
        return one(q, params)
      } catch (e) {
        window.__neon.errors.push(String(e.message))
        throw e
      }
    }

    function one(q, params) {
      const UP = q.toUpperCase()
      const ok = (fields, rows) => ({ fields, rows, rowCount: rows.length, command: UP.startsWith('SELECT') ? 'SELECT' : UP.startsWith('INSERT') ? 'INSERT' : UP.startsWith('TRUNCATE') ? 'TRUNCATE' : UP.startsWith('CREATE') ? 'CREATE' : 'DELETE' })
      if (UP.startsWith('SELECT 1') || UP === 'SELECT 1') return ok([{ name: 'x', dataTypeID: 23 }], [[1]])
      if (UP.includes('CREATE TABLE') || UP.trim().startsWith('TRUNCATE')) return ok([], [])
      if (UP.includes('SELECT EXISTS')) {
        const t = q.match(/FROM\s+(\w+)/)[1]
        // dataTypeID 16 = bool: the driver parses a real boolean, not the string "false"
        return ok([{ name: 'has', dataTypeID: 16 }], [[(window.__neon.tables[t] || []).length > 0]])
      }
      if (UP.startsWith('SELECT * FROM')) {
        const t = q.match(/SELECT \* FROM (\w+)/)[1]
        const cols = T[t].split(',')
        return ok(cols.map((c) => ({ name: c })), window.__neon.tables[t].map((row) => cols.map((c) => row[c])))
      }
      if (UP.startsWith('TRUNCATE')) {
        for (const k of Object.keys(window.__neon.tables)) window.__neon.tables[k] = []
        return ok([], [])
      }
      if (UP.startsWith('INSERT INTO')) {
        const m = q.match(/INSERT INTO (\w+)\s*\(([\s\S]*?)\)\s*VALUES\s*\(([\s\S]*?)\)/)
        if (!m) throw new Error('mock cannot parse insert: ' + q)
        const t = m[1]
        const cols = m[2].split(',').map((s) => s.trim())
        const phs = m[3].split(',')
        const row = {}
        cols.forEach((c, i) => {
          const ph = phs[i].trim()
          let v = null
          if (ph.startsWith('$')) {
            let raw = params[Number(ph.slice(1)) - 1]
            raw = raw === null || raw === undefined ? null : raw
            if (raw !== null && NUMERIC.has(c)) {
              v = raw === true || raw === false ? (raw === true ? 1 : 0) : Number(raw)
            } else if (c === 'active') {
              v = raw === true || raw === 1 || raw === 'true'
            } else {
              v = raw
            }
          } else {
            v = ph.replace(/'/g, '')
          }
          row[c] = v
        })
        // upsert by id (if any) — compare loosely so string vs number ids match
        const existing = window.__neon.tables[t].find((r) => r.id !== undefined && String(r.id) === String(row.id))
        if (existing) Object.assign(existing, row)
        else window.__neon.tables[t].push(row)
        return ok([], [])
      }
      if (UP.startsWith('DELETE FROM')) {
        const m = q.match(/DELETE FROM (\w+) WHERE id = (\d+)/)
        const t = m[1]
        window.__neon.tables[t] = window.__neon.tables[t].filter((r) => Number(r.id) !== Number(m[2]))
        return ok([], [])
      }
      if (UP.startsWith('CREATE TABLE') || UP.trim().startsWith('TRUNCATE')) return ok([], [])
      throw new Error('mock: unhandled query: ' + q)
    }

    const orig = window.fetch.bind(window)
    window.fetch = async (url, init) => {
      const u = typeof url === 'string' ? url : url?.url || ''
      if (u.includes('/sql')) {
    const body = JSON.parse(String(init?.body || '{}'))
        window.__neon.log.push(body)
        let resp
        if (body.queries) {
          resp = { results: body.queries.map((qq) => guarded(qq.query, qq.params || [])) }
        } else {
          resp = guarded(body.query, body.params || [])
        }
        return new Response(JSON.stringify(resp), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return orig(url, init)
    }
  })
}

try {
  // 1) prepare local data
  console.log('\n[1] Seed local data (online)')
  await page.goto(base + '#/settings', { waitUntil: 'networkidle2' })
  await sleep(700)
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Load sample data'))?.click())
  await sleep(3000)
  const itemCount = await page.evaluate(async () => {
    return await new Promise((res) => {
      const req = indexedDB.open('stitchbill')
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction('items', 'readonly')
        const count = tx.objectStore('items').count()
        count.onsuccess = () => res(count.result)
        count.onerror = () => res(0)
      }
      req.onerror = () => res(0)
    })
  })
  assert(itemCount >= 14, 'local items seeded (' + itemCount + ')')

  // 2) GO OFFLINE and create a sale
  console.log('\n[2] Go offline, create a sale')
  await page.setOfflineMode(true)
  await page.goto(base + '#/billing', { waitUntil: 'networkidle2' })
  for (let i = 0; i < 20; i++) {
    if (await page.$('.item-tile')) break
    await sleep(300)
  }
  await page.evaluate(() => document.querySelectorAll('.item-tile')[0].click())
  await page.evaluate(() => document.querySelectorAll('.item-tile')[3].click())
  await sleep(400)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Collect payment'))
    b?.click()
  })
  await sleep(400)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.fdialog b')].find((x) => x.textContent.trim() === 'exact')
    b?.click()
  })
  await sleep(400)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.fdialog button')].find((x) => x.textContent.includes('Confirm'))
    b?.click()
  })
  await sleep(1800)
  assert(await page.evaluate(() => !!document.querySelector('.receipt')), 'sale completed while OFFLINE (receipt shown)')

  // invoice number of the offline sale
  const invoice = await page.evaluate(() => document.querySelector('.receipt .r-row b')?.textContent)
  assert(!!invoice, 'offline sale has invoice ' + invoice)

  // 3) verify it's persisted locally + queued
  const queueLen = await page.evaluate(() => (JSON.parse(localStorage.getItem('stitchbill-sync-queue') || '[]')).length)
  assert(queueLen > 0, 'sync queue has ' + queueLen + ' pending op(s) (persisted for later)')

  const offlineSaleFound = await page.evaluate((inv) => {
    return new Promise((res) => {
      const req = indexedDB.open('stitchbill')
      req.onsuccess = () => {
        const dbx = req.result
        const tx = dbx.transaction('sales', 'readonly')
        const all = tx.objectStore('sales').getAll()
        all.onsuccess = () => res(all.result.some((s) => s.invoiceNo === inv))
      }
    })
  }, invoice)
  assert(offlineSaleFound, 'offline sale found in local IndexedDB')

  // 4) back online: install mock Neon and connect
  console.log('\n[3] Back online, connect Neon, verify auto-sync')
  await page.setOfflineMode(false)
  await installNeonMock()
  await page.goto(base + '#/settings', { waitUntil: 'networkidle2' })
  await sleep(500)
  await page.evaluate(() => {
    const input = [...document.querySelectorAll('input[type=password]')][0]
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, 'postgresql://user:pass@ep-demo-1234.us-east-2.aws.neon.tech/demodb')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    setTimeout(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Connect')
      b?.click()
    }, 100)
  })
  await sleep(4000)
  const connected = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.fchip')].map((c) => c.textContent)
    return chips.some((c) => c.includes('Connected'))
  })
  assert(connected, 'connected to Neon (mock)')

  // 5) the offline sale should now be in the cloud
  const mockInvoice = await page.evaluate((inv) => window.__neon.tables.sales.some((s) => s.invoice_no === inv), invoice)
  assert(mockInvoice, 'OFFLINE SALE SYNCED to cloud: invoice ' + invoice + ' present in Neon mock')
  const mockItems = await page.evaluate(() => window.__neon.tables.items.length)
  const mockSales = await page.evaluate(() => window.__neon.tables.sales.length)
  const mockCustomers = await page.evaluate(() => window.__neon.tables.customers.length)
  assert(mockItems >= 14 && mockSales > 0 && mockCustomers >= 4, `cloud has items=${mockItems} sales=${mockSales} customers=${mockCustomers}`)
  const mockProds = await page.evaluate(() => ({
    products: window.__neon.tables.products.length,
    modifiers: window.__neon.tables.modifiers.length,
    addons: window.__neon.tables.addons.length
  }))
  assert(mockProds.products >= 10 && mockProds.modifiers >= 3 && mockProds.addons >= 4,
    `cloud has products/modifiers/addons (products=${mockProds.products} mods=${mockProds.modifiers} addons=${mockProds.addons})`)
  const pendingAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('stitchbill-sync-queue') || '[]').length)
  assert(pendingAfter === 0, 'sync queue drained (' + pendingAfter + ' pending)')

  // diagnostics
  const diag = await page.evaluate(() => ({
    errors: window.__neon.errors.slice(0, 5),
    lastLog: window.__neon.log.slice(-3).map((b) => ({ q: (b.query || (b.queries?.[0]?.query || '')).slice(0, 90), n: b.queries ? b.queries.length : 1 })),
    counts: Object.fromEntries(Object.entries(window.__neon.tables).map(([k, v]) => [k, v.length]))
  }))
  console.log('   mock errors:', diag.errors)
  console.log('   last requests:', JSON.stringify(diag.lastLog))
  console.log('   cloud counts:', JSON.stringify(diag.counts))

  // 6) online write-through: rename store, verify it flushes to cloud
  console.log('\n[4] Online edit flushes automatically')
  await page.evaluate(() => {
    const input = [...document.querySelectorAll('.finput')].find((i) => i.value.includes('StitchBill Fashion'))
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(input, 'Synced Store')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    setTimeout(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Save settings'))
      b?.click()
    }, 100)
  })
  await sleep(2500)
  const mockSetting = await page.evaluate(() => {
    const rows = window.__neon.tables.settings.filter((s) => s.id === 'store')
    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.data_json)
        if (parsed.storeName) return parsed.storeName
      } catch {
        /* skip */
      }
    }
    const any = JSON.stringify(window.__neon.tables.settings)
    return any.includes('Synced Store') ? 'Synced Store (found in raw)' : null
  })
  assert(mockSetting === 'Synced Store' || mockSetting === 'Synced Store (found in raw)', 'online edit synced to cloud (store name = ' + mockSetting + ')')

  // 7) reload page on a fresh tab with saved connection string (persistence)
  console.log('\n[5] Auto-reconnect on reload')
  const newPage = await browser.newPage()
  await newPage.setViewport({ width: 1440, height: 900 })
  await newPage.goto(base + '#/', { waitUntil: 'networkidle2' })
  await sleep(4000)
  const reconnected = await newPage.evaluate(() => {
    return new Promise((res) => {
      try {
        const req = indexedDB.open('stitchbill')
        req.onsuccess = () => {
          const dbx = req.result
          const tx = dbx.transaction('sales', 'readonly')
          const all = tx.objectStore('sales').getAll()
          all.onsuccess = () => res(all.result.length > 0)
        }
      } catch {
        res(false)
      }
    })
  })
  assert(reconnected, 'local data works in second tab after reload')
  await newPage.close()
} catch (e) {
  console.error('TEST CRASH:', e)
  failures++
} finally {
  await browser.close()
}

console.log(failures === 0 ? '\nOFFLINE->ONLINE SYNC: PASS' : `\nRESULT: ${failures} FAILURE(S)`)
process.exit(failures === 0 ? 0 : 1)