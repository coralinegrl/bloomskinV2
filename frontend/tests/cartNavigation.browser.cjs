const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4186'
const screenshots = fs.mkdtempSync(path.join(os.tmpdir(), 'bloomskin-cart-navigation-'))
const catalogLabel = 'Volver al cat\u00e1logo'
const products = [
  { id: 990001, nombre: 'Serum QA', usa_tonos: false, tonos: [], tonos_stock: {}, stock: 5 },
  { id: 990002, nombre: 'Labial QA', usa_tonos: true, tonos: ['Rosa', 'Lila'], tonos_stock: { Rosa: 2, Lila: 3 }, stock: 5 },
].map(product => ({ ...product, marca: 'Bloomskin QA', categoria: 'Serums', precio_clp: 7990, variant_meta: {}, imagen_url: '/brand/bloomskin-logo.png', badge: 'hot', resenas: 0 }))
const items = [{ ...products[0], cantidad: 2 }, { ...products[1], tono_seleccionado: 'Rosa', cantidad: 1 }, { ...products[1], tono_seleccionado: 'Lila', cantidad: 2 }]
const selection = rows => rows.map(item => [item.id, item.tono_seleccionado || '', item.cantidad])

;(async () => {
  console.log('Screenshots: ' + screenshots)
  const response = await fetch(process.env.QA_SETTINGS_URL || base + '/api/settings/site')
  assert.equal(response.status, 200)
  const settings = await response.json()
  if (settings.seo) settings.seo.ga_measurement_id = ''
  settings.operations = { ...settings.operations, accepting_orders: true, christmas_enabled: false }
  for (const [engine, launch] of [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }], [webkit, {}]]) {
    const browser = await engine.launch({ ...launch, headless: true })
    try {
      for (const width of [390, 1440]) for (const origin of ['/', '/catalogo']) for (const empty of [false, true]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500, reducedMotion: 'reduce', serviceWorkers: 'block' })
        const writes = [], errors = []
        try {
          // Every API request is intercepted; no reservation, payment or order can reach a server.
          await context.route('**/*', async route => {
            const req = route.request(), url = new URL(req.url()), p = url.pathname
            if (!p.startsWith('/api/')) return url.origin === new URL(base).origin ? route.continue() : route.abort()
            if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) { writes.push(req.method() + ' ' + p); return route.fulfill({ status: 409, json: { error: 'Writes are forbidden in navigation QA.' } }) }
            let body = []
            if (p === '/api/settings/site') body = settings
            else if (p === '/api/settings/home') body = settings.home
            else if (p === '/api/productos') body = products
            else if (p === '/api/flow/config') body = { enabled: false }
            else if (p === '/api/pedidos/payment-config') body = { transfer: { is_complete: false } }
            await route.fulfill({ json: body })
          })
          await context.addInitScript(({ items }) => {
            localStorage.removeItem('bs_client_token'); sessionStorage.removeItem('bs_checkout_token')
            if (localStorage.getItem('bs_cart') === null) localStorage.setItem('bs_cart', JSON.stringify(items))
          }, { items: empty ? [] : items })
          const page = await context.newPage()
          page.setDefaultTimeout(10000)
          page.on('pageerror', error => errors.push(error.message))
          await page.goto(base + origin, { waitUntil: 'networkidle' })
          const openCart = () => page.getByRole('button', { name: 'Carrito', exact: true }).filter({ visible: true }).click()
          const drawer = page.getByRole('dialog', { name: 'Carrito de compras', exact: true })
          const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('bs_cart')))
          await openCart()
          await drawer.waitFor()
          assert.equal(await drawer.getByRole('button', { name: /^(Continuar compra|Seguir comprando)$/ }).count(), 0)
          if (!empty) {
            assert.equal(await drawer.locator('.cart-item').count(), 3)
            await drawer.getByRole('button', { name: 'Ir a datos y pago', exact: true }).click()
            await drawer.locator('.checkout-body').waitFor()
            assert.match(await drawer.locator('[aria-current="step"]').innerText(), /Datos y pago/)
            assert.equal(new URL(page.url()).pathname, origin, 'Checkout stays in the drawer')
            assert.deepEqual(selection(await saved()), selection(items))
            await page.screenshot({ path: path.join(screenshots, `${engine.name()}-${width}-${origin === '/' ? 'home' : 'catalog'}-checkout.png`) })
            await drawer.getByRole('button', { name: 'Editar carrito', exact: true }).click()
          }
          await drawer.getByRole('button', { name: catalogLabel, exact: true }).click()
          await page.waitForURL(url => url.pathname === '/catalogo')
          await drawer.waitFor({ state: 'hidden' })
          assert.deepEqual(selection(await saved()), selection(empty ? [] : items))
          await openCart()
          await drawer.waitFor()
          assert.equal(await drawer.locator('.cart-item').count(), empty ? 0 : 3)
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
          assert.equal(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true)
          await drawer.getByRole('button', { name: catalogLabel, exact: true }).scrollIntoViewIfNeeded()
          await page.screenshot({ path: path.join(screenshots, `${engine.name()}-${width}-${origin === '/' ? 'home' : 'catalog'}-${empty ? 'empty' : 'cart'}.png`) })
          await drawer.getByRole('button', { name: 'Cerrar carrito', exact: true }).click()
          await page.reload({ waitUntil: 'networkidle' })
          assert.deepEqual(selection(await saved()), selection(empty ? [] : items))
          assert.deepEqual(writes, [], 'Navigation must not create orders or make any API write')
          assert.deepEqual(errors, [])
          console.log(`PASS ${engine.name()} ${width} ${origin} empty=${empty}: labels, destinations, persisted variants/quantities, no API writes`)
        } finally { await context.close() }
      }
    } finally { await browser.close() }
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
