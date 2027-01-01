const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4186'
const screenshots = fs.mkdtempSync(path.join(os.tmpdir(), 'bloomskin-coupon-'))
const product = { id: 990001, nombre: 'Producto QA de cupones con nombre largo para comprobar el carrito sin desbordamiento', marca: 'Bloomskin', categoria: 'Serums', precio_clp: 7990, stock: 5, usa_tonos: false, tonos: [], tonos_stock: {}, variant_meta: {}, cantidad: 1, imagen_url: '/brand/bloomskin-logo.png' }
const validCode = 'VALID10', longCode = 'LONG_' + 'A'.repeat(45)
const money = value => '$' + Number(value).toLocaleString('es-CL')
const couponLabel = 'Cup\u00f3n de descuento'

async function eventually(check, message) {
  const deadline = Date.now() + 6000
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 40))
  }
  assert.fail(message)
}

async function touchTarget(control, minimum = 44) {
  await control.scrollIntoViewIfNeeded()
  const box = await control.boundingBox()
  assert.ok(box && box.width >= minimum - 0.5 && box.height >= minimum - 0.5, (await control.getAttribute('aria-label') || await control.innerText()) + ' must be at least ' + minimum + 'px: ' + JSON.stringify(box))
}

async function outlinedIcon(control) {
  await touchTarget(control)
  assert.ok(await control.locator('svg').count(), 'Secondary action must include an icon')
  assert.equal(await control.evaluate(el => { const s = getComputedStyle(el); return parseFloat(s.borderTopWidth) >= 1 && !['none', 'hidden'].includes(s.borderTopStyle) }), true, 'Secondary action must have a visible outline')
}

async function noOverflow(page, drawer) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Page must not overflow horizontally')
  assert.equal(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, 'Drawer must not overflow horizontally')
  assert.equal(await drawer.locator('.drawer-body').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true, 'Drawer content must wrap without horizontal scrolling')
}

async function couponLayout(input, apply, panel, width) {
  await input.scrollIntoViewIfNeeded()
  const a = await input.boundingBox(), b = await apply.boundingBox()
  assert.ok(a && b && a.height >= 47.5 && b.height >= 47.5, 'Coupon input and apply button must be at least 48px tall')
  if (width <= 400) {
    const contentWidth = await panel.evaluate(el => { const s = getComputedStyle(el); return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) })
    assert.ok(Math.abs(a.x - b.x) < 2 && Math.abs(a.width - b.width) < 2, 'Mobile coupon controls must align and have matching full widths')
    assert.ok(Math.abs(a.width - contentWidth) < 2 && b.y >= a.y + a.height - 1, 'Mobile coupon controls must fill the panel and stack')
  } else {
    assert.ok(Math.abs(a.y - b.y) < 2 && Math.abs(a.height - b.height) < 2, 'Desktop coupon controls must share a row and height')
    assert.ok(b.x >= a.x + a.width - 1, 'Desktop coupon apply button must sit beside the input')
  }
  const contrast = await apply.evaluate(el => {
    const s = getComputedStyle(el), rgb = value => (value.match(/[\d.]+/g) || []).map(Number)
    const bg = rgb(s.backgroundColor), fg = rgb(s.color)
    const luminance = channels => channels.slice(0, 3).map(v => { const n = v / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4 }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
    const x = luminance(bg), y = luminance(fg)
    return { filled: bg.length >= 3 && (bg[3] === undefined || bg[3] >= 0.95), ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  })
  assert.equal(contrast.filled, true, 'Apply must have a filled, nontransparent background')
  assert.ok(contrast.ratio >= 4.5, 'Apply text contrast must be at least 4.5:1, got ' + contrast.ratio)
  return { inputWidth: a.width, buttonWidth: b.width }
}

async function scenario(browser, engine, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 721, reducedMotion: 'reduce', serviceWorkers: 'block' })
  const requests = [], validations = [], orders = [], unexpectedWrites = [], errors = [], gates = []
  const deadline = new Date(Date.now() + 3600000).toISOString()
  let stage = 'setup', validationGate = null, allowOrder = false
  const transfer = { is_complete: true, bank_name: 'Banco QA', account_type: 'Cuenta QA', account_number: '00000000', account_holder: 'Bloomskin QA', account_rut: '12345678-5', transfer_email: 'qa@example.com', instructions: 'Datos ficticios de prueba. No transferir.' }
  const holdValidation = () => {
    let release
    const promise = new Promise(resolve => { release = resolve })
    const gate = { promise, release }
    validationGate = gate; gates.push(gate)
    return () => { validationGate = null; release() }
  }
  try {
    // No API request is continued to a real server, including unexpected writes and order creation.
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), method = req.method(), p = url.pathname
      if (!p.startsWith('/api/')) return url.origin === new URL(base).origin ? route.continue() : route.abort()
      const payload = ['GET', 'HEAD', 'OPTIONS'].includes(method) ? null : req.postDataJSON()
      requests.push({ method, path: p, payload })
      let body = [], status = 200
      if (p === '/api/settings/site') body = {}
      else if (p === '/api/productos') body = [product]
      else if (p === '/api/flow/config') body = { enabled: false }
      else if (p === '/api/pedidos/payment-config') body = { transfer }
      else if (p === '/api/checkout/session') body = { token: 'qa-checkout-coupon-no-real-token' }
      else if (p.startsWith('/api/pedidos/reservation')) body = { reservation: method === 'DELETE' ? null : { id: 990001, expires_en: deadline, items: [] } }
      else if (p === '/api/pedidos/shipping-quote') body = { fee_clp: 3990, method: 'blue_express', delivery_scope: 'national', provider: 'QA', tier_label: 'Despacho QA' }
      else if (p === '/api/descuentos/validate' && method === 'POST') {
        validations.push(payload)
        const gate = validationGate
        if (gate) await gate.promise
        if (payload.code === validCode || payload.code === longCode) {
          body = { code: payload.code, discount_percent: 10, discount_clp: Math.round(payload.subtotal_clp * 0.1), remaining_uses: null }
        } else {
          status = payload.code === 'NETWORK' ? 503 : 400
          body = { error: payload.code === 'EXPIRED' ? 'Cup\u00f3n vencido QA.' : payload.code === 'NETWORK' ? 'No pudimos validar el cup\u00f3n. Intenta nuevamente. ' + 'Detalle de red QA sin datos privados. '.repeat(16) : 'El cup\u00f3n no es v\u00e1lido QA.' }
        }
      } else if (p === '/api/pedidos' && method === 'POST') {
        orders.push(payload)
        if (!allowOrder) { status = 409; body = { error: 'QA: creaci\u00f3n inesperada bloqueada por el mock.' } }
        else body = { id: 990001, codigo: 'BS-QA-CUPON', cliente_nombre: 'Cliente QA', metodo_pago: 'bank_transfer', metodo_envio: 'store_pickup', comprobante_limite_en: deadline, subtotal_clp: 7990, descuento_clp: 799, subtotal_pagado_clp: 7191, envio_clp: 0, total_clp: 7191, items: [{ ...product, precio_unitario_clp: 7990 }], access_token: 'qa-order-coupon-no-real-token', access_url: base + '/pedido/990001#access=qa-order-coupon-no-real-token' }
      } else if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        unexpectedWrites.push(method + ' ' + p)
        status = 501; body = { error: 'API write not allowed by coupon QA mock' }
      }
      await route.fulfill({ status, json: body })
    })
    await context.addInitScript(({ product }) => {
      localStorage.setItem('bs_cart', JSON.stringify([product]))
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.qaCopiedTransfer = String(text) } } })
    }, { product })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', error => errors.push(error.message))
    stage = 'cart quantity/remove accessibility'
    await page.goto(base + '/catalogo', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'Carrito', exact: true }).filter({ visible: true }).click()
    const drawer = page.getByRole('dialog', { name: 'Carrito de compras', exact: true })
    await drawer.waitFor()
    const increase = drawer.getByRole('button', { name: 'Aumentar cantidad de ' + product.nombre, exact: true })
    const decrease = drawer.getByRole('button', { name: 'Disminuir cantidad de ' + product.nombre, exact: true })
    await touchTarget(increase); await touchTarget(decrease)
    await outlinedIcon(drawer.getByRole('button', { name: 'Quitar ' + product.nombre, exact: true }))
    await increase.click(); await eventually(async () => (await drawer.locator('.qty-control span').textContent()) === '2', 'Quantity must increase to 2')
    await decrease.click(); await eventually(async () => (await drawer.locator('.qty-control span').textContent()) === '1', 'Quantity must return to 1')
    await noOverflow(page, drawer)
    await drawer.getByRole('button', { name: 'Ir a datos y pago', exact: true }).click()

    stage = 'coupon layout, contrast and checkout setup'
    const input = drawer.getByLabel(couponLabel, { exact: true }), coupon = drawer.locator('.coupon-panel')
    const apply = coupon.getByRole('button', { name: 'Aplicar cup\u00f3n', exact: true })
    await input.waitFor()
    assert.equal(await input.getAttribute('placeholder'), 'Ej. APERTURA15')
    const initialLayout = await couponLayout(input, apply, coupon, width)
    await outlinedIcon(drawer.getByRole('button', { name: 'Editar carrito', exact: true }))
    await outlinedIcon(drawer.getByRole('button', { name: /^(?:Calcular|Recalcular) env[i\u00ed]o$/ }))
    await drawer.getByRole('radio', { name: /Retiro en/ }).click()
    await drawer.getByPlaceholder('Nombre completo', { exact: true }).fill('Cliente QA de cupones')
    await drawer.locator('input[type=email]').fill('qa@example.com')
    await drawer.getByPlaceholder('12.345.678-5', { exact: true }).fill('12345678-5')
    await drawer.getByPlaceholder('+56 9 1234 5678', { exact: true }).fill('+56912345678')
    await drawer.getByRole('radio', { name: 'Transferencia bancaria', exact: true }).check()
    const pay = drawer.getByRole('button', { name: 'Crear pedido por transferencia', exact: true })
    const summary = drawer.locator('.checkout-panel.compact')
    const total = () => summary.locator('.summary-row.total strong').textContent()
    assert.equal(await total(), money(7990))

    stage = 'pending code survives cart navigation and blocks order creation'
    await input.fill(validCode)
    await coupon.getByText('Cup\u00f3n pendiente de aplicar', { exact: true }).waitFor()
    await outlinedIcon(coupon.getByRole('button', { name: 'Borrar c\u00f3digo', exact: true }))
    await drawer.getByRole('button', { name: 'Editar carrito', exact: true }).click()
    await drawer.getByRole('button', { name: 'Ir a datos y pago', exact: true }).click()
    assert.equal(await input.inputValue(), validCode)
    await coupon.getByText('Cup\u00f3n pendiente de aplicar', { exact: true }).waitFor()
    await pay.click()
    await coupon.getByRole('alert').filter({ hasText: 'Tienes un cup\u00f3n pendiente de aplicar.' }).waitFor()
    assert.equal(await input.inputValue(), validCode)
    assert.equal(await input.getAttribute('aria-invalid'), 'true')
    assert.equal(await input.evaluate(el => el === document.activeElement), true)
    assert.equal(orders.length, 0, 'Pending code must block all order creation')
    assert.equal(validations.length, 0, 'Checkout must not silently apply or discard pending code')

    stage = 'Enter and button share local validation'
    await input.fill('??'); await input.press('Enter')
    await coupon.getByRole('alert').waitFor()
    const localError = (await coupon.getByRole('alert').innerText()).trim()
    await input.fill('!!!'); await apply.click(); await coupon.getByRole('alert').waitFor()
    assert.equal((await coupon.getByRole('alert').innerText()).trim(), localError)
    assert.equal(validations.length, 0, 'Malformed code must not reach the API')

    stage = 'expired, invalid and 503 errors are accessible and wrapped'
    for (const code of ['EXPIRED', 'INVALID', 'NETWORK']) {
      const before = validations.length
      await input.fill(code)
      if (code === 'INVALID') await input.press('Enter'); else await apply.click()
      await coupon.getByRole('alert').waitFor()
      await eventually(() => validations.length === before + 1, 'Expected one validation API request for ' + code)
      assert.equal(await input.getAttribute('aria-invalid'), 'true')
      assert.equal(await input.getAttribute('aria-describedby'), await coupon.getByRole('alert').getAttribute('id'))
      assert.equal(await input.inputValue(), code, 'Failed code must not be silently removed')
      assert.equal(await total(), money(7990))
      assert.equal(orders.length, 0)
      assert.equal(await coupon.getByRole('button', { name: 'Aplicado', exact: true }).count(), 0)
      await noOverflow(page, drawer)
    }
    await page.screenshot({ path: path.join(screenshots, engine + '-' + width + '-error.png') })
    await coupon.getByRole('button', { name: 'Borrar c\u00f3digo', exact: true }).click()
    await eventually(async () => await input.inputValue() === '' && await input.getAttribute('aria-invalid') === 'false', 'Clear must reset value and invalid state')
    assert.equal(await coupon.getByRole('alert').count(), 0)

    stage = 'filled apply focus, busy spinner and duplicate-submit guard'
    await input.fill('valid10'); await input.focus(); await page.keyboard.press('Tab')
    assert.equal(await apply.evaluate(el => el === document.activeElement), true, 'Tab must focus apply after the input')
    assert.equal(await apply.evaluate(el => { const s = getComputedStyle(el); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' }), true, 'Keyboard focus must be visibly indicated')
    const beforeApply = validations.length, release = holdValidation()
    // Two same-turn submits exercise the JS guard before Vue disables the controls.
    await coupon.locator('form').evaluate(form => { form.requestSubmit(); form.requestSubmit() })
    await eventually(() => validations.length > beforeApply, 'Validation request must start')
    const busy = coupon.getByRole('button', { name: 'Aplicando...', exact: true })
    await busy.waitFor()
    assert.equal(await busy.isDisabled(), true); assert.equal(await input.isDisabled(), true)
    assert.equal(await pay.isDisabled(), true)
    assert.equal(await coupon.getByRole('button', { name: 'Borrar c\u00f3digo', exact: true }).isDisabled(), true)
    assert.equal(await coupon.locator('form').getAttribute('aria-busy'), 'true')
    assert.equal(await busy.locator('svg.action-spin').count(), 1)
    assert.equal(validations.length, beforeApply + 1, 'Double submission must send only one API request')
    assert.deepEqual(validations[beforeApply], { code: validCode, subtotal_clp: 7990 })
    await page.screenshot({ path: path.join(screenshots, engine + '-' + width + '-busy.png') })
    release()
    const applied = coupon.getByRole('button', { name: 'Aplicado', exact: true })
    await applied.waitFor(); assert.equal(await applied.isDisabled(), true)
    assert.match(await applied.getAttribute('class'), /is-applied/)
    const appliedInputBox = await input.boundingBox(), appliedButtonBox = await applied.boundingBox()
    assert.ok(Math.abs(appliedInputBox.width - initialLayout.inputWidth) < 1 && Math.abs(appliedButtonBox.width - initialLayout.buttonWidth) < 1, 'Applying a coupon must not resize the input or button column')
    assert.equal(await page.getByText(/^C[o\u00f3]digo .+ aplicado correctamente\.$/).count(), 0, 'Inline confirmation must not create an overlapping coupon-success toast')
    await coupon.getByRole('status').getByText('Cup\u00f3n ' + validCode + ' aplicado', { exact: true }).waitFor()
    await coupon.getByRole('status').getByText('Descuento: -' + money(799), { exact: true }).waitFor()
    await eventually(async () => await total() === money(7191), '10% discount must update the pickup total')
    assert.equal(await summary.locator('.summary-save').textContent(), '-' + money(799))
    assert.equal(await coupon.locator('form').getAttribute('aria-busy'), 'false')
    const appliedCount = validations.length
    await coupon.locator('form').evaluate(form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await page.evaluate(() => new Promise(requestAnimationFrame))
    assert.equal(validations.length, appliedCount, 'An already-applied code must not validate twice')

    stage = 'applied discount survives cart view and removal restores totals'
    await drawer.getByRole('button', { name: 'Editar carrito', exact: true }).click()
    await drawer.locator('.summary-card .summary-save').filter({ hasText: '-' + money(799) }).waitFor()
    await drawer.getByRole('button', { name: 'Ir a datos y pago', exact: true }).click()
    await applied.waitFor()
    const removeCoupon = coupon.getByRole('button', { name: 'Quitar cup\u00f3n', exact: true })
    await outlinedIcon(removeCoupon); await removeCoupon.click()
    await eventually(async () => await total() === money(7990) && await input.inputValue() === '', 'Removing a coupon must restore the original total')
    assert.equal(await summary.locator('.summary-save').count(), 0)
    assert.equal(await input.evaluate(el => el === document.activeElement), true)

    stage = 'Enter applies a long valid code without overflow'
    await input.fill(longCode); await input.press('Enter'); await applied.waitFor()
    await coupon.getByRole('status').getByText('Cup\u00f3n ' + longCode + ' aplicado', { exact: true }).waitFor()
    assert.equal(validations.at(-1).code, longCode)
    assert.equal(await total(), money(7191)); await noOverflow(page, drawer)
    await page.screenshot({ path: path.join(screenshots, engine + '-' + width + '-applied-long.png') })

    stage = 'cart mutation while validating rejects the stale response'
    await input.fill(validCode); await apply.waitFor()
    assert.equal(await total(), money(7990), 'Editing the applied code must remove the old discount')
    const raceBefore = validations.length, releaseStale = holdValidation()
    await input.press('Enter'); await eventually(() => validations.length > raceBefore, 'Stale validation request must start')
    await drawer.getByRole('button', { name: 'Editar carrito', exact: true }).click()
    await increase.click(); await eventually(async () => (await drawer.locator('.qty-control span').textContent()) === '2', 'Cart mutation must increase quantity')
    await drawer.getByRole('button', { name: 'Ir a datos y pago', exact: true }).click()
    releaseStale()
    await coupon.getByRole('alert').filter({ hasText: 'Tu carrito cambi\u00f3. Vuelve a aplicar el cup\u00f3n.' }).waitFor()
    assert.equal(await total(), money(15980)); assert.equal(await summary.locator('.summary-save').count(), 0)
    assert.equal(await coupon.getByRole('button', { name: 'Aplicado', exact: true }).count(), 0)
    assert.equal(orders.length, 0, 'No order may be created by a stale coupon response')
    await page.screenshot({ path: path.join(screenshots, engine + '-' + width + '-stale.png') })

    stage = 'successful discounted transfer order and outlined copy action, all mocked'
    await drawer.getByRole('button', { name: 'Editar carrito', exact: true }).click(); await decrease.click()
    await drawer.getByRole('button', { name: 'Ir a datos y pago', exact: true }).click()
    await input.fill(validCode); await input.press('Enter'); await applied.waitFor()
    assert.equal(await total(), money(7191)); allowOrder = true; await pay.click()
    await drawer.getByText('Pedido BS-QA-CUPON creado', { exact: true }).waitFor()
    assert.equal(orders.length, 1); assert.equal(orders[0].discount_code, validCode)
    assert.equal(orders[0].metodo_pago, 'bank_transfer'); assert.equal(orders[0].items[0].cantidad, 1)
    const copy = drawer.getByRole('button', { name: 'Copiar todo', exact: true })
    await outlinedIcon(copy); await copy.click()
    await eventually(async () => await page.evaluate(() => Boolean(window.qaCopiedTransfer)), 'Mock clipboard must receive the transfer data')
    assert.match(await page.evaluate(() => window.qaCopiedTransfer), /BS-QA-CUPON/)
    assert.ok((await page.evaluate(() => window.qaCopiedTransfer)).includes(money(7191)))
    await noOverflow(page, drawer)
    assert.equal(validations.length, 7, 'Only the seven intended remote validations should occur')
    assert.deepEqual(unexpectedWrites, []); assert.deepEqual(errors, [])
    assert.equal(requests.filter(req => req.path.startsWith('/api/flow/') && req.method !== 'GET').length, 0)
    assert.ok(requests.some(req => req.path === '/api/checkout/session'))
    assert.ok(requests.some(req => req.path === '/api/pedidos/reservation'))
    console.log('PASS ' + engine + ' ' + width + ': contrast/layout/touch, keyboard, pending guard, 400/503 errors, busy/duplicate guard, success/removal/totals, stale cart, mocked order/copy')
  } catch (error) {
    const page = context.pages()[0], screenshot = path.join(screenshots, engine + '-' + width + '-failure.png')
    console.error('FIRST FAILURE ' + JSON.stringify({ engine, width, stage, error: error.message, url: page?.url(), validations, orderAttempts: orders.length, pageerrors: errors, unexpectedWrites, screenshot }))
    if (page && !page.isClosed()) await page.screenshot({ path: screenshot, timeout: 5000 }).catch(() => {})
    throw error
  } finally {
    for (const gate of gates) gate.release()
    await context.close()
  }
}

;(async () => {
  console.log('Screenshots: ' + screenshots)
  const engines = process.env.QA_WEBKIT_ONLY ? [[webkit, {}]] : process.env.QA_CHROMIUM_ONLY ? [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }]] : [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }], [webkit, {}]]
  const widths = process.env.QA_WIDTHS ? process.env.QA_WIDTHS.split(',').map(Number) : [320, 390, 768, 1440]
  for (const [engine, launch] of engines) {
    const browser = await engine.launch({ ...launch, headless: true })
    try { for (const width of widths) await scenario(browser, engine.name(), width) }
    finally { await browser.close() }
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
