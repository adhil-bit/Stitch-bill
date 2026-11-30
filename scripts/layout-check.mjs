import puppeteer from 'puppeteer-core'
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-gpu'], userDataDir: '/tmp/stitch-layout-profile-' + Date.now() })
const page = await browser.newPage()
await page.setViewport({ width: 400, height: 850 })
const sleep = ms => new Promise(r => setTimeout(r, ms))
await page.goto('http://localhost:4173/#/settings', { waitUntil: 'networkidle2' }); await sleep(800)
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('Load sample data'))?.click())
await sleep(2500)
const pages = ['#/billing', '#/items', '#/payments', '#/reports']
for (const route of pages) {
  await page.goto('http://localhost:4173/' + route, { waitUntil: 'networkidle2' }); await sleep(1000)
  const info = await page.evaluate(() => {
    const out = {}
    // any horizontal overflow?
    out.docWidth = document.documentElement.scrollWidth
    out.viewport = window.innerWidth
    out.hScrolled = document.documentElement.scrollWidth > window.innerWidth + 2
    // find any element wider than viewport
    let wide = []
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.right > window.innerWidth + 4 && !el.closest('svg')) wide.push(`${el.tagName}.${String(el.className).split(' ')[0]} w=${Math.round(r.width)} right=${Math.round(r.right)}`)
    }
    out.wideEls = wide.slice(0, 6)
    // item tile columns
    const tiles = document.querySelectorAll('.item-tile')
    if (tiles.length) {
      const r0 = tiles[0].getBoundingClientRect(), r1 = tiles[1]?.getBoundingClientRect()
      out.tileW = Math.round(r0.width)
      out.twoCols = r1 ? Math.round(r1.left - r0.left) < r0.width + 30 : false
    }
    const sp = document.querySelector('.cols-main-side, .cols-qr-form, .cols-item-filter')
    if (sp) out.cols = getComputedStyle(sp).gridTemplateColumns
    return out
  })
  console.log(route, JSON.stringify(info))
}
await browser.close()
