const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4186'
const screenshots = fs.mkdtempSync(path.join(os.tmpdir(), 'bloomskin-tiktok-'))
const url = 'https://www.tiktok.com/@bloomskin_qa/video/100000000000001'
const copy = value => structuredClone(value)
const fixture = (id, tiktok_url = null, extra = {}) => ({ id, nombre: 'Producto QA ' + id, marca: 'Bloomskin QA', categoria: 'Serums', descripcion: 'Producto sintético de prueba.', stock: 5, precio_clp: 10000, activo: true, publication_status: 'published', usa_tonos: false, tonos: [], tonos_stock: {}, variant_meta: {}, estrellas: 5, resenas: 0, badge: id === 9001 ? 'hot' : '', imagen_url: '/brand/bloomskin-logo.png', details: { contenido: '30 ml', ingredientes_completos: 'Water, Glycerin.' }, costs: { base_clp: 4000, variants: {} }, tiktok_url, ...extra })
const settings = { seo: { ga_measurement_id: '' }, operations: { christmas_enabled: false }, home: { hero: { tag: 'Bloomskin QA', title: 'Bloomskin', emphasis: 'Cuidado de la piel', description: 'Selección de prueba para verificar el home.', primary_cta_label: 'Ver favoritos', secondary_cta_label: 'Ver catálogo' }, categoryTiles: [], promoItems: [], bestSellers: { tag: 'Favoritos', title: 'Favoritos Bloomskin', copy: '', link_label: 'Ver catálogo' }, newIn: {}, editorial: { cards: [] }, catalogCta: { tag: 'Catálogo', title: 'Catálogo Bloomskin', button_label: 'Ver catálogo' }, newsletter: {}, whatsappClub: { enabled: false }, sections: { reviews: false, newIn: false, editorial: false, news: false, newsletter: false } } }
const fakePlayer = '<!doctype html><html lang="es"><meta charset="utf-8"><body style="margin:0;background:#253a32;color:white;font:16px Arial;display:grid;place-items:center;min-height:100vh"><main><p>Reproductor QA</p><p>Sin video ni red externa</p><button type="button">Play QA</button></main></body></html>'

console.log('TikTok screenshots: ' + screenshots)
;(async () => {
  const engines = process.env.QA_CHROMIUM_ONLY ? [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }]] : process.env.QA_WEBKIT_ONLY ? [[webkit, {}]] : [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }], [webkit, {}]]
  const widths = (process.env.QA_WIDTHS || '320,390,768,1440').split(',').map(Number)
  for (const [engine, launch] of engines) {
    const browser = await engine.launch({ ...launch, headless: true })
    try {
      for (const width of widths) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500, reducedMotion: 'no-preference', serviceWorkers: 'block' })
        let products = [fixture(9001, url), fixture(9002, url.replace('100000000000001', '100000000000002')), fixture(9003, url.replace('100000000000001', '100000000000003')), fixture(9004, url.replace('100000000000001', '100000000000004')), fixture(9005, 'https://vm.tiktok.com/QA/'), fixture(9006, '<iframe src=x>'), fixture(9007), fixture(9008, url, { publication_status: 'draft' }), fixture(9009, url, { activo: false })]
        const writes = [], tiktokRequests = [], unexpected = [], errors = [], csp = []
        let stage = 'home before viewport', nextId = 9500
        await context.route('**/*', async route => {
          const request = route.request(), u = new URL(request.url()), p = u.pathname, method = request.method()
          if (u.hostname === 'www.tiktok.com' && p.startsWith('/player/v1/')) {
            assert.equal(await request.headerValue('referer'), new URL(base).origin + '/', 'TikTok needs the store origin, without a page path or query')
            tiktokRequests.push(request.url())
            return route.fulfill({ status: 200, contentType: 'text/html', body: fakePlayer })
          }
          // Suppress production-injected analytics without loading it or recording QA traffic.
          if (u.hostname === 'static.cloudflareinsights.com' || p === '/cdn-cgi/rum') return route.abort()
          if (u.hostname === 'fonts.googleapis.com' && request.resourceType() === 'stylesheet') return route.fulfill({ status: 200, contentType: 'text/css', body: '' })
          if (u.origin !== new URL(base).origin) { unexpected.push(request.url()); return route.abort() }
          if (!p.startsWith('/api/')) return route.continue()
          let data = [], status = 200
          const body = ['GET', 'HEAD', 'OPTIONS'].includes(method) ? null : request.postDataJSON()
          if (body) writes.push({ path: p, method, body: copy(body) })
          if (p === '/api/settings/site') data = settings
          else if (p === '/api/productos/admin' || p === '/api/productos' && method === 'GET') data = products
          else if (p === '/api/productos' && method === 'POST') { const product = { ...body, id: nextId++ }; products.push(product); data = product }
          else if (/^\/api\/productos\/\d+$/.test(p)) {
            const id = Number(p.split('/').pop()), product = products.find(item => item.id === id)
            if (method === 'PUT') { Object.assign(product, copy(body)); data = product } else data = product || null
          } else if (p === '/api/pedidos/stats') data = { ventas_mes: 0 }
          else if (p === '/api/pedidos/payment-config') data = { transfer: { is_complete: true } }
          else if (p === '/api/pedidos/reservation/current') data = { reservation: null }
          else if (p === '/api/flow/config') data = { enabled: false }
          else if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) { unexpected.push(method + ' ' + p); return route.abort() }
          await route.fulfill({ status, json: copy(data) })
        })
        let page = await context.newPage()
        page.setDefaultTimeout(10000)
        page.on('pageerror', error => errors.push({ message: error.message, stack: error.stack, stage }))
        page.on('console', message => { if (/frame-src|Refused to frame|Content Security Policy/i.test(message.text())) csp.push(message.text()) })
        await page.addInitScript(() => { if (window === window.top) sessionStorage.removeItem('bs_cart') })
        const section = page.locator('.home-tiktok-section'), articles = section.locator('.product-tiktok'), first = articles.first()
        const shot = name => page.screenshot({ path: path.join(screenshots, `${engine.name()}-${width}-${name}.png`), fullPage: true })
        const reveal = async () => { await section.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' })); await first.locator('iframe').waitFor() }
        const waitFrames = count => page.waitForFunction(n => document.querySelectorAll('.home-tiktok-section iframe').length === n, count)
        try {
          await page.goto(base, { waitUntil: 'networkidle' })
          await section.waitFor(); assert.equal(await articles.count(), 4)
          assert.equal(tiktokRequests.length, 0, 'Zero TikTok requests before the section enters the viewport')
          assert.equal(await page.locator('iframe').count(), 0)
          assert.equal(await page.locator('script[src*="tiktok"],link[href*="tiktok"]').count(), 0)
          const before = await positions(first)
          if (width <= 760) {
            assert((await first.boundingBox()).width >= Math.min(width * .7, 300), 'Mobile cards must not shrink to fit the full carousel')
            assert(await section.locator('.home-tiktok-grid').evaluate(el => el.scrollWidth > el.clientWidth), 'Mobile videos must scroll horizontally')
          }
          await fit(page)
          await reveal()
          await page.waitForFunction(() => document.querySelector('.home-tiktok-section iframe')?.contentWindow !== null)
          const params = new URL(await first.locator('iframe').getAttribute('src')).searchParams
          assert.deepEqual(Object.fromEntries(params), { autoplay: '1', muted: '1', force_muted: '1', loop: '0', controls: '1', description: '1', music_info: '1' })
          assert.equal(await first.locator('iframe').getAttribute('allow'), 'autoplay; fullscreen')
          assert.equal(await first.locator('iframe').getAttribute('sandbox'), 'allow-scripts allow-same-origin allow-presentation')
          assert.equal(await first.locator('iframe').getAttribute('referrerpolicy'), 'strict-origin-when-cross-origin')
          stable(before, await positions(first))
          if (width <= 760) assert.equal(await articles.last().locator('iframe').count(), 0, 'Off-screen carousel videos must not load')
          const external = first.getByRole('link', { name: 'Ver en TikTok: @bloomskin_qa', exact: true })
          assert.equal(await external.getAttribute('href'), url); assert.equal(await external.getAttribute('rel'), 'noopener noreferrer')
          assert.equal(await external.getAttribute('target'), '_blank')
          assert((await first.locator('.product-tiktok-frame').boundingBox()).height <= 590)
          await fit(page); await shot('home')
          console.log(`FIRST PASS ${engine.name()} ${width}: zero pre-viewport requests, visible forced-muted autoplay, fixed layout, fake iframe only`)

          stage = 'offscreen, hidden page and overlay suspension'
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await waitFrames(0)
          await reveal()
          await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) })
          await waitFrames(0)
          await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')) })
          await first.locator('iframe').waitFor()
          await first.getByRole('button', { name: 'Ver producto: Producto QA 9001', exact: true }).click()
          const quick = page.getByRole('dialog')
          await quick.getByRole('heading', { name: 'Producto QA 9001', exact: true }).waitFor(); await waitFrames(0)
          assert.equal(await quick.locator('.quick-view-price strong').innerText(), '$10.000')
          assert.equal(await quick.locator('iframe').count(), 0)
          await quick.getByRole('button', { name: 'Cerrar vista rápida', exact: true }).click()
          await first.locator('iframe').waitFor()
          await page.getByRole('button', { name: 'Carrito', exact: true }).filter({ visible: true }).click()
          await page.getByRole('dialog', { name: 'Carrito de compras', exact: true }).waitFor(); await waitFrames(0)
          await page.getByRole('button', { name: 'Cerrar carrito', exact: true }).click(); await reveal()
          await page.locator('.account-btn').evaluate(el => el.click())
          await page.locator('.auth-modal').waitFor(); await waitFrames(0)
          await page.locator('.auth-close').click(); await reveal()

          stage = 'reduced motion manual and stable dimensions'
          await page.emulateMedia({ reducedMotion: 'reduce' }); await waitFrames(0)
          const manualBefore = await positions(first), requestsBefore = tiktokRequests.length
          await page.waitForTimeout(80); assert.equal(tiktokRequests.length, requestsBefore)
          await first.getByRole('button', { name: 'Reproducir video de @bloomskin_qa', exact: true }).click()
          await first.locator('iframe').waitFor()
          assert.equal(new URL(await first.locator('iframe').getAttribute('src')).searchParams.get('autoplay'), '0')
          assert.equal(await first.locator('iframe').getAttribute('allow'), 'fullscreen')
          stable(manualBefore, await positions(first)); await shot('manual')
          await first.getByRole('button', { name: 'Pausar video de @bloomskin_qa', exact: true }).click(); await waitFrames(0)

          stage = 'changed URLs, empty section, no detail embed'
          products = products.map(p => ({ ...p, tiktok_url: null }))
          await page.evaluate(() => window.dispatchEvent(new Event('focus')))
          await section.waitFor({ state: 'hidden' }); assert.equal(await page.locator('iframe').count(), 0)
          await page.waitForLoadState('networkidle')
          products[0].tiktok_url = 'https://vt.tiktok.com/QA/'
          await page.evaluate(() => window.dispatchEvent(new Event('focus')))
          await page.waitForLoadState('networkidle'); assert.equal(await section.count(), 0)
          products[0].tiktok_url = url
          await page.evaluate(() => window.dispatchEvent(new Event('focus')))
          await section.waitFor(); await page.waitForLoadState('networkidle')
          await first.getByRole('button', { name: 'Ver producto: Producto QA 9001', exact: true }).click()
          await page.getByRole('dialog').getByRole('button', { name: 'Ver detalle completo', exact: true }).click()
          await page.waitForURL(base + '/producto/9001'); await page.waitForLoadState('networkidle')
          await page.locator('.detail-actions .add-btn').waitFor(); assert.equal(await page.locator('.product-tiktok,iframe').count(), 0)
          assert.equal(await page.locator('.detail-price-row strong').innerText(), '$10.000')
          assert.equal(writes.length, 0)

          stage = 'admin create, invalid URL and canonical payload'
          await context.addInitScript(() => { if (window !== window.top) return; localStorage.setItem('bs_admin_token', 'qa-no-real-token'); localStorage.setItem('bs_admin_user', JSON.stringify({ nombre: 'QA' })); sessionStorage.setItem('bs_admin_section', 'productos') })
          // Isolate admin from full-document navigation cancelling the public focus-refresh XHRs in WebKit.
          const publicPage = page
          page = await context.newPage(); page.setDefaultTimeout(10000)
          page.on('pageerror', error => errors.push({ message: error.message, stack: error.stack, stage }))
          page.on('console', message => { if (/frame-src|Refused to frame|Content Security Policy/i.test(message.text())) csp.push(message.text()) })
          await page.goto(base + '/admin', { waitUntil: 'networkidle' })
          await publicPage.close()
          await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click()
          let modal = page.locator('.modal-overlay').filter({ has: page.getByRole('heading', { name: 'Nuevo producto', exact: true }) })
          const field = () => modal.getByLabel('Enlace de TikTok', { exact: true })
          assert.equal(await field().getAttribute('type'), 'url'); assert.equal(await field().getAttribute('required'), null)
          await modal.locator('input[placeholder="ej. Advanced Snail 96 Mucin Power Essence"]').fill('Creado TikTok QA')
          for (const bad of ['https://vm.tiktok.com/QA/', url.replace('www.tiktok.com', 'www.tiktok.com:443'), url.replace('100000000000001', '18446744073709551616')]) {
            await field().fill(bad); await modal.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
            await modal.getByRole('alert').waitFor(); assert.equal(await field().getAttribute('aria-invalid'), 'true'); assert.equal(writes.length, 0)
          }
          await field().fill(url + '?share=1#video')
          await field().evaluate(el => el.parentElement.scrollIntoView({ block: 'center', behavior: 'instant' }))
          await fit(page)
          await page.screenshot({ path: path.join(screenshots, `${engine.name()}-${width}-admin.png`), fullPage: false })
          await modal.getByRole('button', { name: 'Guardar borrador', exact: true }).click(); await modal.waitFor({ state: 'hidden' })
          assert.equal(writes.at(-1).body.tiktok_url, url)

          stage = 'admin edit preserves, duplicate preserves, clear and optional null'
          async function row() { return width <= 720 ? page.locator('.mobile-product-row').filter({ hasText: 'Producto QA 9001' }).first() : page.locator('tbody tr').filter({ hasText: 'Producto QA 9001' }).first() }
          async function edit() {
            const item = await row(); await item.getByRole('button', { name: width <= 720 ? 'Editar producto' : 'Editar', exact: true }).click()
            modal = page.locator('.modal-overlay').filter({ has: page.getByRole('heading', { name: 'Editar producto', exact: true }) })
          }
          await edit(); assert.equal(await field().inputValue(), url)
          await modal.getByRole('button', { name: 'Publicar producto', exact: true }).click(); await modal.waitFor({ state: 'hidden' })
          assert.equal(writes.at(-1).body.tiktok_url, url); assert.equal(writes.at(-1).body.details.contenido, '30 ml')
          const item = await row()
          if (width <= 720) await item.getByRole('button', { name: 'Duplicar', exact: true }).click()
          else await item.getByTitle('Duplicar producto como borrador', { exact: true }).click()
          modal = page.locator('.modal-overlay').filter({ has: page.getByRole('heading', { name: 'Nuevo producto', exact: true }) })
          assert.equal(await field().inputValue(), url)
          await modal.getByRole('button', { name: 'Guardar borrador', exact: true }).click(); await modal.waitFor({ state: 'hidden' })
          assert.equal(writes.at(-1).body.tiktok_url, url); assert.equal(writes.at(-1).body.publication_status, 'draft')
          await edit(); await field().fill(''); await modal.getByRole('button', { name: 'Publicar producto', exact: true }).click(); await modal.waitFor({ state: 'hidden' })
          assert.equal(writes.at(-1).body.tiktok_url, null)
          await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click()
          modal = page.locator('.modal-overlay').filter({ has: page.getByRole('heading', { name: 'Nuevo producto', exact: true }) })
          await modal.locator('input[placeholder="ej. Advanced Snail 96 Mucin Power Essence"]').fill('Sin TikTok QA')
          assert.equal(await field().inputValue(), '')
          await modal.getByRole('button', { name: 'Guardar borrador', exact: true }).click(); await modal.waitFor({ state: 'hidden' }); assert.equal(writes.at(-1).body.tiktok_url, null)
          assert.equal(writes.length, 5)
          assert(writes.every(w => /^\/api\/productos(?:\/\d+)?$/.test(w.path) && ['POST', 'PUT'].includes(w.method)))
          assert.deepEqual(unexpected, []); assert.deepEqual(errors, []); assert.deepEqual(csp, [])
          console.log(`PASS ${engine.name()} ${width}: home filtered/viewport/hidden/overlays, forced-muted auto, reduced manual, fallback, stable layout, detail unchanged, admin create/edit/clone/clear/invalid; ${tiktokRequests.length} fake iframes and 5 mocked writes`)
        } catch (error) {
          await shot('FAILURE').catch(() => {})
          console.error(`FIRST FAILURE ${engine.name()} ${width} at ${stage}; screenshot ${path.join(screenshots, `${engine.name()}-${width}-FAILURE.png`)}`)
          throw error
        } finally { await context.close() }
      }
    } finally { await browser.close() }
  }
})().catch(error => { console.error(error); process.exitCode = 1 })

async function fit(page) { assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow at ' + page.url()) }
async function positions(card) {
  return card.evaluate(el => Object.fromEntries(['.product-tiktok-frame', '.product-tiktok-select'].map(selector => { const r = el.querySelector(selector).getBoundingClientRect(); return [selector, { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }] })))
}
function stable(before, after) { for (const selector of Object.keys(before)) for (const key of ['x', 'y', 'width', 'height']) assert(Math.abs(before[selector][key] - after[selector][key]) <= 1, `${selector} ${key} shifted: ${before[selector][key]} -> ${after[selector][key]}`) }
