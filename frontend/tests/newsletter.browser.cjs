const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:4186'
const shots = fs.mkdtempSync(path.join(os.tmpdir(), 'bloomskin-newsletter-'))
const root = '/api/mensajes/newsletter'
const content = { subject: 'Novedades QA', headline: 'Favoritos Bloomskin', body: 'Primera línea.\nSegunda línea <img src=x onerror="parent.qaInjected=true">.', previewText: 'Vista previa QA', ctaLabel: 'Ver catálogo', ctaUrl: '/catalogo' }
const clone = value => structuredClone(value)
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const campaign = (id, subject, status = 'draft', extra = {}) => ({ id, content: { ...content, subject }, status, revision: 1, scheduled_at: status === 'scheduled' ? '2027-01-15T18:30:00Z' : null, created_at: '2026-12-27T15:00:00Z', total: 4, sent: 0, failed: 0, uncertain: 0, pending: 4, cancelled: 0, ...extra })

console.log('Newsletter screenshots: ' + shots)
;(async () => {
  const engines = process.env.QA_CHROMIUM_ONLY ? [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }]] : process.env.QA_WEBKIT_ONLY ? [[webkit, {}]] : [[chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }], [webkit, {}]]
  const widths = (process.env.QA_WIDTHS || '320,390,768,1440').split(',').map(Number)
  for (const [engine, launch] of engines) {
    const browser = await engine.launch({ ...launch, headless: true })
    try {
      for (const width of widths) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 500, timezoneId: 'America/Los_Angeles', reducedMotion: 'reduce' })
        const writes = [], errors = [], unexpected = []
        let stage = 'initial render', smtp = true, failLoad = false, conflict = false, failTest = false
        let stateReads = 0, activeSubscribers = 2, holdState = false, releaseState
        let welcome = { enabled: false, content: clone(content), revision: 0, stats: { total: 4, sent: 1, pending: 1, failed: 1, uncertain: 1 }, recent: [{ email: 'welcome@example.test', status: 'sent', sent_at: '2026-12-27T15:00:00Z' }, { email: 'uncertain@example.test', status: 'uncertain', error_code: 'ACK_NOT_SAVED', created_at: '2026-12-27T15:00:00Z' }] }
        let campaigns = [campaign(1, 'Borrador existente'), campaign(2, 'Solo inciertas', 'completed_with_errors', { failed: 0, uncertain: 2, pending: 0 }), campaign(3, 'Fallidas e inciertas', 'completed_with_errors', { failed: 2, uncertain: 1, pending: 0 }), campaign(4, 'Programada existente', 'scheduled'), campaign(5, 'En transmisión', 'sending')]
        await context.addInitScript(() => { if (window !== window.top) return; localStorage.setItem('bs_admin_token', 'qa-no-real-token'); localStorage.setItem('bs_admin_user', JSON.stringify({ nombre: 'QA' })); sessionStorage.setItem('bs_admin_section', 'newsletter') })
        await context.route('**/*', async route => {
          const request = route.request(), url = new URL(request.url()), method = request.method(), p = url.pathname
          if (url.origin !== new URL(base).origin) return route.abort()
          if (!p.startsWith('/api/')) return route.continue()
          const body = ['GET', 'HEAD', 'OPTIONS'].includes(method) ? null : request.postDataJSON()
          if (body) writes.push({ path: p, method, body })
          let data = [], status = 200
          if (p === '/api/settings/site') data = { operations: { christmas_enabled: false }, seo: {}, home: {} }
          else if (p === '/api/pedidos/stats') data = { ventas_mes: 0 }
          else if (p === '/api/mensajes/suscriptores') data = [{ id: 1, email: 'ana@example.test', activo: true, creado_en: '2026-12-27T15:00:00Z' }, { id: 2, email: 'email-muy-largo-sin-espacios-para-comprobar-ajuste@example.test', activo: false, creado_en: '2026-12-27T15:00:00Z' }]
          else if (p === root + '/state') {
            stateReads++
            if (failLoad) { status = 503; data = { error: 'Servicio QA no disponible.' } }
            else data = { welcome: clone(welcome), active_subscribers: activeSubscribers, smtp_configured: smtp, timezone: 'America/Santiago', server_now: '2026-12-27T15:00:00Z' }
            if (holdState) await new Promise(resolve => { releaseState = resolve })
          }
          else if (p === root + '/campaigns' && method === 'GET') data = { campaigns }
          else if (p === root + '/campaigns' && method === 'POST') {
            await pause(100)
            const c = campaign(10, body.content.subject); c.content = clone(body.content); campaigns.unshift(c); data = { campaign: c }
          } else if (p === root + '/preview') data = { html: '<html><body><h1>Vista previa QA</h1><script>parent.qaInjected=true</script></body></html>', text: content.body }
          else if (p === root + '/test') { await pause(100); if (failTest) { status = 503; data = { error: 'SMTP QA no disponible.' } } else data = { ok: true } }
          else if (p === root + '/welcome' && method === 'PUT') { welcome = { ...welcome, ...clone(body), revision: welcome.revision + 1 }; data = { welcome } }
          else if (p.startsWith(root + '/campaigns/')) {
            const match = p.match(/\/campaigns\/(\d+)(?:\/(\w+))?$/), c = campaigns.find(item => item.id === Number(match?.[1])), action = match?.[2]
            if (!c) { status = 404; data = { error: 'No encontrada QA.' } }
            else if (action === 'deliveries') data = { total: 112, deliveries: [{ email: 'uncertain@example.test', status: 'uncertain', error_code: 'ACK_NOT_SAVED', sent_at: null }, { email: 'failed@example.test', status: 'failed', error_code: 'RCPT_REJECTED', sent_at: null }] }
            else if (conflict || body.revision !== c.revision) { status = 409; data = { error: 'La campaña cambió QA.' } }
            else if (method === 'PUT') { Object.assign(c, { content: clone(body.content), revision: c.revision + 1, status: 'draft', scheduled_at: null }); data = { campaign: c } }
            else if (action === 'schedule') { assert.equal(body.approved, true); Object.assign(c, { status: 'scheduled', revision: c.revision + 1, scheduled_at: body.send_now ? '2026-12-27T15:00:00Z' : '2027-01-15T18:30:00Z' }); data = { campaign: c } }
            else if (action === 'cancel') { Object.assign(c, { status: 'cancelled', revision: c.revision + 1, cancelled: c.pending, pending: 0 }); data = { campaign: c } }
            else if (action === 'retry') { assert(c.failed > 0); Object.assign(c, { status: 'sending', pending: c.failed, failed: 0, revision: c.revision + 1 }); data = { campaign: c } }
            else { unexpected.push(method + ' ' + p); return route.abort() }
          } else if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) { unexpected.push(method + ' ' + p); return route.abort() }
          await route.fulfill({ status, json: clone(data) })
        })
        const page = await context.newPage()
        await page.clock.install({ time: new Date('2026-12-27T15:00:00Z') })
        page.setDefaultTimeout(10000)
        page.on('pageerror', e => errors.push(e.message))
        page.on('dialog', d => d.dismiss())
        const work = page.locator('.newsletter-work')
        const dialog = page.getByRole('dialog')
        const shot = name => page.screenshot({ path: path.join(shots, `${engine.name()}-${width}-${name}.png`), fullPage: true })
        const openCampaign = name => work.locator('.campaign-list').getByRole('button', { name: new RegExp(name) }).click()
        try {
          await page.goto(base + '/admin', { waitUntil: 'networkidle' })
          await work.getByRole('button', { name: 'Guardar borrador', exact: true }).waitFor()
          await page.waitForFunction(() => !document.querySelector('.newsletter-work')?.getAttribute('aria-busy')?.includes('true'))
          assert.equal(writes.length, 0, 'Mount must never write or send emails')
          await fit(page)
          await touch(work)
          await shot('campaigns')
          console.log(`RENDER PASS ${engine.name()} ${width}`)

          stage = 'draft save and sandbox preview'
          await work.getByLabel('Asunto', { exact: true }).fill('Campaña creada QA')
          await work.getByLabel('Título principal', { exact: true }).fill(content.headline)
          await work.getByLabel('Contenido', { exact: true }).fill(content.body)
          await work.getByLabel('Texto del botón', { exact: true }).fill(content.ctaLabel)
          await work.getByLabel('Enlace del botón', { exact: true }).fill('/catalogo')
          await work.getByRole('button', { name: 'Guardar borrador', exact: true }).click()
          await work.getByText('Borrador guardado.', { exact: true }).waitFor()
          const created = writes.filter(w => w.path === root + '/campaigns')
          assert.equal(created.length, 1); assert.match(created[0].body.request_id, /^[\da-f-]{36}$/i)

          stage = '30-second polling preserves feedback and edits'
          activeSubscribers = 3
          await page.clock.fastForward(30100)
          await work.getByText('3 suscriptoras activas', { exact: true }).waitFor()
          await work.getByText('Borrador guardado.', { exact: true }).waitFor()
          const cleanReads = stateReads
          await work.getByLabel('Asunto', { exact: true }).fill('Sin guardar QA')
          await page.clock.fastForward(30100); await pause(30)
          assert.equal(stateReads, cleanReads, 'Polling must pause while a campaign is dirty')
          assert.equal(await work.getByLabel('Asunto', { exact: true }).inputValue(), 'Sin guardar QA')
          await work.getByLabel('Asunto', { exact: true }).fill('Campaña creada QA')
          holdState = true; activeSubscribers = 4
          await page.clock.fastForward(30100)
          for (let n = 0; !releaseState && n < 50; n++) await pause(20)
          assert(releaseState, 'A clean visible page must poll')
          await work.getByLabel('Asunto', { exact: true }).fill('Edición durante consulta QA')
          holdState = false; releaseState(); releaseState = null
          await pause(100)
          assert.equal(await work.getByLabel('Asunto', { exact: true }).inputValue(), 'Edición durante consulta QA')
          assert.equal(await work.getByText('4 suscriptoras activas', { exact: true }).count(), 0, 'A stale background snapshot must be ignored')
          await work.getByLabel('Asunto', { exact: true }).fill('Campaña creada QA')

          stage = 'sandbox preview and polling modal guard'
          await work.getByRole('button', { name: 'Vista previa', exact: true }).click()
          await dialog.waitFor(); assert.equal(await dialog.locator('iframe').getAttribute('sandbox'), '')
          const modalReads = stateReads
          await page.clock.fastForward(30100); await pause(100)
          assert.equal(stateReads, modalReads, 'Polling must pause while a dialog is open')
          assert.equal(await page.evaluate(() => !!window.qaInjected), false)
          await fit(page); await shot('preview')
          await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' })

          stage = 'explicit test email, errors and duplicate guard'
          const testsBefore = () => writes.filter(w => w.path === root + '/test').length
          await work.getByRole('button', { name: 'Enviar prueba', exact: true }).click()
          await dialog.getByLabel('Correo de prueba', { exact: true }).fill('qa@example.test')
          assert.equal(testsBefore(), 0)
          await dialog.getByRole('button', { name: 'Volver', exact: true }).click(); assert.equal(testsBefore(), 0)
          await work.getByRole('button', { name: 'Enviar prueba', exact: true }).click()
          failTest = true
          await dialog.getByRole('button', { name: 'Enviar correo de prueba', exact: true }).click()
          await dialog.getByRole('alert').filter({ hasText: 'SMTP QA' }).waitFor(); assert.equal(testsBefore(), 1)
          failTest = false
          await dialog.locator('form').evaluate(form => { form.requestSubmit(); form.requestSubmit() })
          await dialog.waitFor({ state: 'hidden' }); assert.equal(testsBefore(), 2)

          stage = 'schedule Chile local time, save before reapproval'
          await work.getByRole('button', { name: 'Aprobar envío', exact: true }).click()
          await dialog.getByLabel('Fecha y hora · Tiempo de Chile', { exact: true }).fill('2027-01-15T15:30')
          assert.equal(writes.filter(w => w.path.endsWith('/schedule')).length, 0)
          assert(await dialog.getByRole('button', { name: 'Confirmar programación', exact: true }).isDisabled())
          await dialog.getByLabel('Revisé el contenido y apruebo este envío.', { exact: true }).check()
          await fit(page); await touch(dialog); await shot('approve')
          await dialog.getByRole('button', { name: 'Confirmar programación', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' })
          const schedule = writes.find(w => w.path.endsWith('/schedule'))
          assert.equal(schedule.body.local_datetime, '2027-01-15T15:30'); assert.equal(schedule.body.send_now, false)
          assert.match(await work.innerText(), /15:30/)
          await work.getByLabel('Asunto', { exact: true }).fill('Campaña reeditada QA')
          assert(await work.getByRole('button', { name: 'Aprobar envío', exact: true }).isDisabled())
          await work.getByText(/Guardar estos cambios devolverá/).waitFor()
          await work.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
          await work.getByText('Borrador guardado.', { exact: true }).waitFor()
          assert.equal(campaigns.find(c => c.id === 10).status, 'draft')
          await work.getByRole('button', { name: 'Aprobar envío', exact: true }).click()
          await dialog.getByLabel('Enviar ahora', { exact: true }).check()
          await dialog.getByLabel('Revisé el contenido y apruebo este envío.', { exact: true }).check()
          await dialog.getByRole('button', { name: 'Confirmar envío ahora', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' })
          assert.equal(writes.filter(w => w.path.endsWith('/schedule')).at(-1).body.send_now, true)
          await work.getByRole('button', { name: 'Cancelar campaña', exact: true }).click()
          await dialog.getByText(/solo las entregas pendientes/).waitFor()
          await dialog.getByRole('button', { name: 'Confirmar cancelación', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' })

          stage = 'uncertain history, known failures only, cancel sending'
          await openCampaign('Solo inciertas')
          assert.equal(await work.getByRole('button', { name: /Reintentar/ }).count(), 0)
          await work.getByRole('button', { name: 'Historial de entregas', exact: true }).click()
          await dialog.getByText('Por verificar', { exact: true }).waitFor()
          await dialog.getByText('112 entregas · 2 visibles', { exact: true }).waitFor()
          assert.equal(await dialog.getByRole('button', { name: /Reintentar/ }).count(), 0)
          await page.keyboard.press('Escape')
          await openCampaign('Fallidas e inciertas')
          await work.getByRole('button', { name: 'Reintentar fallidos (2)', exact: true }).click()
          await dialog.getByRole('button', { name: 'Confirmar reintento', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' }); assert.equal(campaigns.find(c => c.id === 3).uncertain, 1)
          await openCampaign('En transmisión')
          await work.getByRole('button', { name: 'Cancelar campaña', exact: true }).click()
          await dialog.getByRole('button', { name: 'Confirmar cancelación', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' })

          stage = 'welcome paused, history, explicit future-only activation'
          await work.getByRole('tab', { name: 'Campañas', exact: true }).focus(); await page.keyboard.press('ArrowRight')
          assert.equal(await work.getByRole('tab', { name: 'Bienvenida', exact: true }).getAttribute('aria-selected'), 'true')
          const enabled = work.getByLabel('Activar bienvenida para nuevas suscriptoras', { exact: true })
          assert.equal(await enabled.isChecked(), false)
          await work.getByText('welcome@example.test', { exact: true }).waitFor(); await work.getByText('ACK_NOT_SAVED', { exact: true }).waitFor()
          await fit(page); await touch(work); await shot('welcome')
          await enabled.check(); assert.equal(writes.filter(w => w.path.endsWith('/welcome')).length, 0)
          await work.getByRole('button', { name: 'Guardar bienvenida', exact: true }).click()
          await dialog.getByText(/solo a futuras suscriptoras/).waitFor()
          await dialog.getByRole('button', { name: 'Volver', exact: true }).click(); assert.equal(welcome.enabled, false)
          await work.getByRole('button', { name: 'Guardar bienvenida', exact: true }).click()
          await dialog.getByRole('button', { name: 'Activar y guardar bienvenida', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' }); assert.equal(welcome.enabled, true)
          assert.equal(writes.find(w => w.path.endsWith('/welcome')).body.revision, 0)
          await enabled.uncheck(); await work.getByRole('button', { name: 'Guardar bienvenida', exact: true }).click()
          await dialog.getByText(/se cancelarán sus entregas pendientes/).waitFor()
          await dialog.getByRole('button', { name: 'Pausar y guardar bienvenida', exact: true }).click()
          await dialog.waitFor({ state: 'hidden' }); assert.equal(welcome.enabled, false)

          stage = 'subscribers, conflicts, refresh failures and SMTP off'
          await work.getByRole('tab', { name: 'Suscriptoras', exact: true }).click()
          await work.getByLabel('Buscar por email', { exact: true }).fill('muy-largo')
          assert.equal(await work.locator('.subscriber-list li').count(), 1); await fit(page); await shot('subscribers')
          await work.getByRole('tab', { name: 'Campañas', exact: true }).click(); await openCampaign('Borrador existente')
          await work.getByLabel('Asunto', { exact: true }).fill('Conflicto QA'); conflict = true
          await work.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
          await work.getByRole('alert').filter({ hasText: 'La campaña cambió QA.' }).waitFor()
          assert(await work.getByRole('button', { name: 'Aprobar envío', exact: true }).isDisabled())
          conflict = false
          await work.getByRole('button', { name: 'Actualizar', exact: true }).click()
          await dialog.getByRole('button', { name: 'Descartar cambios', exact: true }).click()
          await page.waitForFunction(() => !document.querySelector('.newsletter-work [role=alert]'))
          failLoad = true; await work.getByRole('button', { name: 'Actualizar', exact: true }).click()
          await work.getByRole('alert').filter({ hasText: 'Servicio QA no disponible.' }).waitFor()
          failLoad = false; smtp = false; await work.getByRole('button', { name: 'Actualizar', exact: true }).click()
          await work.getByText('SMTP no configurado', { exact: true }).waitFor()
          assert(await work.getByRole('button', { name: 'Enviar prueba', exact: true }).isDisabled())
          await fit(page)
          assert.deepEqual(errors, []); assert.deepEqual(unexpected, [])
          assert(writes.every(w => w.path.startsWith(root + '/')), 'Only mocked newsletter writes are permitted')
          console.log(`PASS ${engine.name()} ${width}: drafts, Chile schedule, approvals, test guards/errors, cancellation, safe preview, uncertain history, welcome future-only, subscribers, conflicts, touch/layout; ${writes.length} mocked writes`)
        } catch (e) {
          await shot('FAILURE').catch(() => {})
          console.error(`FIRST FAILURE ${engine.name()} ${width} at ${stage}; screenshot ${path.join(shots, `${engine.name()}-${width}-FAILURE.png`)}`)
          throw e
        } finally { releaseState?.(); await context.close() }
      }
    } finally { await browser.close() }
  }
})().catch(e => { console.error(e); process.exitCode = 1 })

async function fit(page) {
  const result = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, dialog: [...document.querySelectorAll('.nl-dialog')].map(el => ({ width: el.clientWidth, scroll: el.scrollWidth })) }))
  assert(result.document <= result.viewport + 1, 'Horizontal overflow: ' + JSON.stringify(result))
  assert(result.dialog.every(el => el.scroll <= el.width + 1), 'Dialog overflow: ' + JSON.stringify(result))
}
async function touch(scope) {
  const small = await scope.locator('button, input:not([type=checkbox]):not([type=radio]), select').evaluateAll(elements => elements.filter(el => el.getClientRects().length && el.getBoundingClientRect().height < 43.9).map(el => ({ text: el.textContent || el.type, height: el.getBoundingClientRect().height })))
  assert.deepEqual(small, [], 'Controls must have a 44px touch height')
}
