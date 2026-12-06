const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4186'
const screenshots = fs.mkdtempSync(path.join(os.tmpdir(), 'bloomskin-christmas-promotion-'))
const start = Date.parse('2026-12-05T12:00:00Z')
const promotionEnd = Date.parse('2026-12-26T03:00:00Z')
// Keep the season alive one extra day to test coupon expiry independently of season expiry.
const seasonEnd = Date.parse('2026-12-27T03:00:00Z')
const promotion = { code: 'NAVIDAD10', discount_percent: 10, min_subtotal_clp: 9990, ends_at: '2026-12-26T03:00:00Z' }
const product = { id: 990001, nombre: 'Regalo QA Navidad', marca: 'Bloomskin', categoria: 'Serums', precio_clp: 9990, stock: 5, activo: true, publication_status: 'published', usa_tonos: false, tonos: [], tonos_stock: {}, variant_meta: {}, imagen_url: '/brand/bloomskin-logo.png', resenas: 0, estrellas: 0, tipos_piel: [], necesidades: [], details: { contenido: '30 ml', ingredientes: 'Destacados: Glicerina.', ingredientes_completos: 'Water, Glycerin.' } }
const pages = [['home', '/'], ['catalog', '/catalogo'], ['product', '/producto/990001']]
const copyName = 'Copiar cup\u00f3n NAVIDAD10'
const copiedText = 'Cup\u00f3n copiado'
const failedText = 'No se pudo copiar el cup\u00f3n.'

async function eventually(check, message) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 40))
  }
  assert.fail(message)
}

async function fits(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'No horizontal page overflow')
  const promo = page.locator('.announcement-promo')
  if (await promo.isVisible()) assert.equal(await promo.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, 'Promo conditions and code must not overflow')
}

function sameBox(before, after, message) {
  assert.ok(before && after, message + ': both boxes must be visible')
  for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(before[key] - after[key]) <= 1, message + ': ' + key + ' changed from ' + before[key] + ' to ' + after[key])
}

async function assertHeaderClear(page, button) {
  const bar = await page.locator('.announcement-bar').boundingBox()
  const header = page.locator('.app-header')
  for (const logo of await header.locator('.logo').all()) {
    if (!await logo.isVisible()) continue
    const box = await logo.boundingBox()
    assert.ok(box.y >= bar.y + bar.height - 1, 'Announcement must not overlap the logo/navigation header')
  }
  assert.equal(await button.evaluate(el => { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return top === el || el.contains(top) }), true, 'Coupon button must not be covered by navigation')
  const menu = page.getByRole('button', { name: 'Abrir men\u00fa', exact: true })
  if (await menu.isVisible()) await menu.click()
  const nav = page.getByRole('navigation', { name: 'Navegaci\u00f3n principal', exact: true })
  await nav.waitFor()
  const boxes = []
  for (const link of await nav.getByRole('link').all()) {
    if (!await link.isVisible()) continue
    const box = await link.boundingBox()
    assert.ok(box.x >= -1 && box.x + box.width <= page.viewportSize().width + 1, 'Navigation link must fit horizontally')
    assert.ok(box.y >= bar.y + bar.height - 1, 'Navigation links must not overlap the announcement')
    boxes.push(box)
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j]
    assert.ok(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) <= 1 || Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) <= 1, 'Navigation links must not overlap each other')
  }
  await fits(page)
  if (await page.getByRole('button', { name: 'Cerrar men\u00fa', exact: true }).isVisible()) await page.getByRole('button', { name: 'Cerrar men\u00fa', exact: true }).click()
}

async function restoredTicker(page, normalSeason) {
  await page.locator('.announcement-promo').waitFor({ state: 'hidden' })
  assert.equal(await page.getByRole('button', { name: copyName, exact: true }).count(), 0)
  const track = page.locator('.announcement-track')
  await track.waitFor({ state: 'visible' })
  const text = await track.textContent()
  assert.match(text, /Skincare coreano 100% original/i)
  assert.doesNotMatch(text, /NAVIDAD10|10% OFF|Cup\u00f3n copiado/)
  if (normalSeason) {
    assert.equal(await page.locator('html').getAttribute('data-season'), null)
    assert.doesNotMatch(text, /Navidad en Bloomskin|Regalitos de K-Beauty para compartir/)
    assert.equal(await page.locator('[data-christmas-decoration]').count(), 0)
  }
  await fits(page)
}

async function scenario(browser, engine, width, original) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 721, reducedMotion: 'no-preference', serviceWorkers: 'block' })
  let mode = 'active', seasonEnabled = true, serverNow = start, stage = 'setup', promotionGate = null
  const requests = [], writes = [], errors = [], gates = []
  const settings = structuredClone(original)
  settings.operations = { ...settings.operations, christmas_enabled: true, christmas_ends_at: new Date(seasonEnd).toISOString() }
  settings.seo = { ...settings.seo, ga_measurement_id: '' }
  settings.home = { ...settings.home, sections: { ...settings.home?.sections, news: false } }
  const heroBefore = JSON.stringify(settings.home.hero)
  try {
    // Fulfill every API read; abort every write, including validation, checkout, stock, email, and Flow.
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), p = url.pathname
      if (!p.startsWith('/api/')) return url.origin === new URL(base).origin ? route.continue() : route.abort()
      requests.push({ method: req.method(), path: p })
      if (!['GET', 'HEAD'].includes(req.method())) { writes.push(req.method() + ' ' + p); return route.abort() }
      let body = [], status = 200
      if (p === '/api/settings/site') body = { ...settings, operations: { ...settings.operations, christmas_enabled: seasonEnabled }, season: { server_now: new Date(serverNow).toISOString(), christmas_active: seasonEnabled && serverNow < seasonEnd, christmas_ends_at: new Date(seasonEnd).toISOString(), time_zone: 'America/Santiago' } }
      else if (p === '/api/descuentos/promotion') {
        if (mode === 'server-error') { status = 503; body = { error: 'Promoci\u00f3n temporalmente no disponible QA.' } }
        else if (mode === 'unavailable') { status = 404; body = { error: 'Promoci\u00f3n no disponible QA.' } }
        else body = { promotion: mode === 'inactive' ? null : mode === 'expired' ? { ...promotion, ends_at: new Date(start - 1).toISOString() } : promotion }
      } else if (p === '/api/productos') body = [product]
      else if (p === '/api/productos/990001') body = product
      else if (p === '/api/flow/config') body = { enabled: false }
      else if (p === '/api/pedidos/payment-config') body = { transfer: { is_complete: true } }
      if (p === '/api/descuentos/promotion' && promotionGate) {
        const gate = promotionGate
        gate.requested = true
        await gate.promise
      }
      await route.fulfill({ status, json: body })
    })
    await context.addInitScript(now => {
      const NativeDate = window.Date
      window.__qaNow = now
      window.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [window.__qaNow])) } static now() { return window.__qaNow } }
      window.qaCopyAttempts = []; window.qaCopiedCodes = []; window.qaClipboardDenied = false
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async code => { window.qaCopyAttempts.push(code); if (window.qaClipboardDenied) throw new DOMException('Clipboard denied by QA', 'NotAllowedError'); window.qaCopiedCodes.push(code) } } })
      localStorage.setItem('bs_cart', '[]')
      localStorage.setItem('bs_christmas_motion_paused', 'false')
    }, start)
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', error => errors.push(error.message))

    for (const [name, route] of pages) {
      stage = name + ': visible conditions, static button and animated ticker'
      await page.goto(base + route, { waitUntil: 'networkidle' })
      const bar = page.locator('.announcement-bar'), promo = page.locator('.announcement-promo')
      await promo.waitFor()
      assert.equal(await promo.count(), 1, 'Only one static promo should render')
      await promo.getByText('Navidad: 10% OFF', { exact: true }).waitFor()
      await promo.getByText('Desde $9.990 en productos', { exact: true }).waitFor()
      const button = promo.getByRole('button', { name: copyName, exact: true })
      await button.waitFor()
      assert.match(await button.innerText(), /NAVIDAD10/)
      assert.ok(await button.locator('svg[class*="copy"]').count(), 'Copy icon must accompany the visible code')
      const before = await button.boundingBox()
      assert.ok(before.width >= 43.5 && before.height >= 43.5, 'Copy coupon touch target must be at least 44px')
      assert.ok(before.x >= 0 && before.y >= 0 && before.x + before.width <= width + 1, 'Coupon must stay visible in the viewport')
      assert.equal(await button.evaluate(el => Boolean(el.closest('.announcement-track'))), false, 'Coupon must not be inside the moving ticker')
      const track = page.locator('.announcement-track')
      const tickerBefore = await track.evaluate(el => getComputedStyle(el).transform)
      await page.waitForTimeout(260)
      sameBox(before, await button.boundingBox(), 'Coupon must remain stationary while the ticker animates')
      if (width <= 720) {
        assert.equal(await track.isVisible(), false, 'Active promo must suppress the mobile ticker')
        assert.ok((await bar.boundingBox()).height <= 72, 'Active mobile announcement must remain one compact row')
      } else {
        assert.equal(await track.isVisible(), true)
        assert.notEqual(await track.evaluate(el => getComputedStyle(el).transform), tickerBefore, 'Desktop ticker must keep moving beside the static promo')
      }
      await assertHeaderClear(page, button)

      stage = name + ': exact clipboard copy and stable copied state'
      const cartBefore = await page.evaluate(() => localStorage.getItem('bs_cart'))
      const copyBox = await button.boundingBox()
      if (name === 'home') await button.click()
      else { await button.focus(); await page.keyboard.press(name === 'catalog' ? 'Enter' : 'Space') }
      await bar.getByRole('status').filter({ hasText: copiedText }).waitFor()
      assert.deepEqual(await page.evaluate(() => window.qaCopiedCodes), [promotion.code])
      assert.deepEqual(await page.evaluate(() => window.qaCopyAttempts), [promotion.code])
      assert.equal(await button.getAttribute('aria-label'), copyName)
      assert.equal(await button.getAttribute('title'), copiedText)
      assert.ok(await button.locator('svg[class*="check"]').count(), 'Successful copy must show a check icon')
      assert.match(await button.innerText(), /NAVIDAD10/)
      sameBox(copyBox, await button.boundingBox(), 'Copied feedback must not resize or move the code button')
      assert.equal(await page.evaluate(() => localStorage.getItem('bs_cart')), cartBefore, 'Copy must not alter cart or apply a discount')
      assert.equal(requests.some(req => req.path === '/api/descuentos/validate'), false, 'Copy must not validate or auto-apply the coupon')
      await page.screenshot({ path: path.join(screenshots, engine + '-' + width + '-' + name + '-copied.png') })

      stage = name + ': clipboard denial never claims success'
      await page.evaluate(() => { window.qaClipboardDenied = true })
      await button.click()
      await bar.getByText(failedText, { exact: true }).waitFor()
      assert.equal(await bar.getByRole('status').filter({ hasText: copiedText }).count(), 0, 'Denied clipboard must not report copied')
      assert.equal(await button.locator('svg[class*="check"]').count(), 0, 'Denied clipboard must not retain a success check')
      assert.notEqual(await button.getAttribute('title'), copiedText)
      assert.deepEqual(await page.evaluate(() => window.qaCopiedCodes), [promotion.code])
      assert.deepEqual(await page.evaluate(() => window.qaCopyAttempts), [promotion.code, promotion.code])
      assert.match(await button.innerText(), /NAVIDAD10/)
      sameBox(copyBox, await button.boundingBox(), 'Clipboard error must not resize or move the code button')
      await fits(page)
      await page.screenshot({ path: path.join(screenshots, engine + '-' + width + '-' + name + '-denied.png') })
    }

    stage = 'live coupon expiry while Christmas remains enabled'
    await page.goto(base + '/', { waitUntil: 'networkidle' }); await page.locator('.announcement-promo').waitFor()
    serverNow = promotionEnd - 1
    await page.evaluate(now => { window.__qaNow = now; window.dispatchEvent(new Event('focus')) }, serverNow)
    await page.waitForTimeout(1100)
    assert.equal(await page.locator('.announcement-promo').isVisible(), true, 'Coupon must remain visible immediately before its cutoff')
    serverNow = promotionEnd
    await page.evaluate(now => { window.__qaNow = now; window.dispatchEvent(new Event('focus')) }, serverNow)
    await restoredTicker(page, false)
    assert.equal(await page.locator('html').getAttribute('data-season'), 'christmas', 'Coupon expiry must work independently of season expiry')

    stage = 'normal mode restoration on home, catalog and product pages'
    serverNow = start; seasonEnabled = false
    for (const [name, route] of pages) {
      stage = name + ': season disabled restores normal ticker and navigation'
      await page.goto(base + route, { waitUntil: 'networkidle' }); await restoredTicker(page, true)
      if (name === 'home') {
        await page.locator('.hero-title').waitFor(); assert.equal(await page.locator('.christmas-hero').count(), 0)
        const heading = await page.locator('.hero-title').textContent()
        assert.ok(heading.includes(settings.home.hero.title) && heading.includes(settings.home.hero.emphasis), 'Normal hero title and emphasis must be fully restored')
      }
      await page.screenshot({ path: path.join(screenshots, engine + '-' + width + '-' + name + '-normal.png') })
    }

    seasonEnabled = true
    for (const fallback of ['inactive', 'expired', 'unavailable', 'server-error']) {
      stage = 'fallback: ' + fallback
      mode = fallback
      const readsBefore = requests.filter(req => req.path === '/api/descuentos/promotion').length
      await page.goto(base + '/', { waitUntil: 'networkidle' })
      await page.waitForFunction(() => document.documentElement.dataset.season === 'christmas')
      await restoredTicker(page, false)
      assert.ok(requests.filter(req => req.path === '/api/descuentos/promotion').length > readsBefore, 'Fallback must exercise the promotion GET')
    }

    stage = 'in-flight season off/on rejects stale promo and queues a fresh response'
    mode = 'active'; serverNow = start
    let releasePromotion
    const gate = { requested: false, promise: new Promise(resolve => { releasePromotion = resolve }), release: () => releasePromotion() }
    gates.push(gate); promotionGate = gate
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' })
    await eventually(() => gate.requested, 'Expected a held promotion GET for the season-toggle race')
    await page.waitForFunction(() => document.documentElement.dataset.season === 'christmas')
    await page.evaluate(() => {
      window.qaStalePromoShown = false
      window.qaPromoObserver = new MutationObserver(() => { if (document.querySelector('.announcement-promo')) window.qaStalePromoShown = true })
      window.qaPromoObserver.observe(document.body, { childList: true, subtree: true })
    })
    seasonEnabled = false
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await restoredTicker(page, true)
    mode = 'inactive'; promotionGate = null; seasonEnabled = true
    const freshResponse = page.waitForResponse(async response => new URL(response.url()).pathname === '/api/descuentos/promotion' && (await response.json()).promotion === null)
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.waitForFunction(() => document.documentElement.dataset.season === 'christmas')
    gate.release()
    await (await freshResponse).finished()
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await restoredTicker(page, false)
    assert.equal(await page.evaluate(() => window.qaStalePromoShown), false, 'A stale active response must not flash a coupon after off/on when the fresh response is inactive')
    await page.evaluate(() => window.qaPromoObserver.disconnect())

    stage = 'season clock expiry restores normal mode without a page reload'
    mode = 'active'
    await page.goto(base + '/', { waitUntil: 'networkidle' }); await page.locator('.announcement-promo').waitFor()
    serverNow = seasonEnd
    await page.evaluate(now => { window.__qaNow = now; window.dispatchEvent(new Event('focus')) }, serverNow)
    await restoredTicker(page, true)
    assert.equal(JSON.stringify(settings.home.hero), heroBefore, 'Seasonal state must not rewrite the normal hero configuration')
    assert.deepEqual(errors, []); assert.deepEqual(writes, [])
    assert.equal(requests.every(req => ['GET', 'HEAD'].includes(req.method)), true)
    console.log('PASS ' + engine + ' ' + width + ': home/catalog/product promo, fixed copy target, ticker, clipboard success/denial, no auto-apply/writes, expiry/season-off/null/404/503, in-flight toggle race and normal restoration')
  } catch (error) {
    const page = context.pages()[0], screenshot = path.join(screenshots, engine + '-' + width + '-failure.png')
    console.error('FIRST FAILURE ' + JSON.stringify({ engine, width, stage, error: error.message, url: page?.url(), pageerrors: errors, writes, promotionReads: requests.filter(req => req.path === '/api/descuentos/promotion').length, screenshot }))
    if (page && !page.isClosed()) await page.screenshot({ path: screenshot, timeout: 5000 }).catch(() => {})
    throw error
  } finally { for (const gate of gates) gate.release(); await context.close() }
}

;(async () => {
  console.log('Screenshots: ' + screenshots)
  const response = await fetch(base + '/api/settings/site')
  assert.equal(response.ok, true, 'Original public settings must be readable')
  const original = await response.json()
  const engines = process.env.QA_WEBKIT_ONLY ? [[webkit, {}]] : process.env.QA_CHROMIUM_ONLY ? [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }]] : [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }], [webkit, {}]]
  const widths = process.env.QA_WIDTHS ? process.env.QA_WIDTHS.split(',').map(Number) : [320, 390, 768, 1440]
  for (const [engine, options] of engines) {
    const browser = await engine.launch({ ...options, headless: true })
    try { for (const width of widths) await scenario(browser, engine.name(), width, original) }
    finally { await browser.close() }
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
