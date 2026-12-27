<template>
  <section class="newsletter-work" aria-labelledby="newsletter-title" :aria-busy="loading">
    <div :inert="dialog ? true : undefined">
      <header class="nl-heading">
        <h2 id="newsletter-title">Campañas por correo</h2>
        <button type="button" :disabled="busy || loading" @click="requestRefresh"><RefreshCw :size="18" /> Actualizar</button>
      </header>
      <div class="nl-summary"><span>{{ state.active_subscribers }} suscriptoras activas</span><span :class="{ 'nl-warning': !state.smtp_configured }">{{ state.smtp_configured ? 'SMTP configurado' : 'SMTP no configurado' }}</span><span>Tiempo de Chile · America/Santiago</span></div>
      <div class="nl-tabs" role="tablist" aria-label="Correos" @keydown="navigateTabs">
        <button v-for="item in tabs" :id="`newsletter-tab-${item.key}`" :key="item.key" type="button" role="tab" :aria-selected="tab === item.key" :aria-controls="`newsletter-panel-${item.key}`" :tabindex="tab === item.key ? 0 : -1" @click="tab = item.key">{{ item.label }}</button>
      </div>
      <p v-if="error" class="nl-error" role="alert">{{ error }}</p><p v-if="message" role="status">{{ message }}</p><p v-if="loading">Cargando correos...</p>
      <p v-if="conflict" class="nl-warning">La versión cambió en el servidor. Actualiza antes de continuar.</p>
      <div v-if="tab === 'campaigns'" id="newsletter-panel-campaigns" role="tabpanel" aria-labelledby="newsletter-tab-campaigns" class="campaign-layout">
        <aside class="campaign-index" aria-label="Campañas guardadas">
          <button type="button" :disabled="locked" @click="requestSelect(null)"><Plus :size="18" /> Nueva campaña</button>
          <label>Buscar campaña<input v-model="campaignSearch" type="search"></label>
          <label>Estado<select v-model="statusFilter"><option value="">Todos</option><option v-for="(label, key) in campaignLabels" :key="key" :value="key">{{ label }}</option></select></label>
          <p v-if="!filteredCampaigns.length && !loading" class="nl-muted">No hay campañas para este filtro.</p>
          <ul class="campaign-list"><li v-for="campaign in filteredCampaigns" :key="campaign.id"><button type="button" :disabled="!!busy || loading" :aria-current="selected?.id === campaign.id ? 'true' : undefined" @click="requestSelect(campaign)"><strong>{{ campaign.content?.subject || 'Sin asunto' }}</strong><span>{{ campaignLabels[campaign.status] || campaign.status }}</span><small>{{ chileDate(campaign.scheduled_at || campaign.created_at) }}</small></button></li></ul>
        </aside>
        <section class="campaign-editor" aria-labelledby="campaign-editor-title">
          <div class="nl-subheading"><h3 id="campaign-editor-title">{{ selected ? 'Campaña seleccionada' : 'Nueva campaña' }}</h3><span v-if="selected" class="nl-muted">{{ campaignLabels[selected.status] || selected.status }} · v{{ selected.revision }}</span></div>
          <dl v-if="selected" class="delivery-counts"><div v-for="count in counters" :key="count.key"><dt>{{ count.label }}</dt><dd>{{ selected[count.key] || 0 }}</dd></div></dl>
          <p v-if="selected?.scheduled_at">Programada: {{ chileDate(selected.scheduled_at) }} (Tiempo de Chile)</p>
          <form @submit.prevent="saveCampaign">
            <fieldset :disabled="locked || !editable"><label v-for="field in fields" :key="field.key">{{ field.label }}<textarea v-if="field.key === 'body'" v-model="draft[field.key]" rows="8" :maxlength="limits[field.key]"></textarea><input v-else v-model="draft[field.key]" type="text" :inputmode="field.key === 'ctaUrl' ? 'url' : undefined" :maxlength="limits[field.key]"></label></fieldset>
            <div class="nl-actions"><button v-if="editable" class="nl-primary" type="submit" :disabled="locked || !campaignDirty && !!selected"><Save :size="18" /> {{ busy === 'save' ? 'Guardando...' : selected ? 'Guardar cambios' : 'Guardar borrador' }}</button><button type="button" :disabled="locked" @click="preview(draft)"><Eye :size="18" /> Vista previa</button><button type="button" :disabled="locked || !state.smtp_configured" @click="openTest(draft)"><Mail :size="18" /> Enviar prueba</button></div>
          </form>
          <p v-if="selected?.status === 'scheduled' && campaignDirty" class="nl-warning">Guardar estos cambios devolverá la campaña a borrador. Requiere una nueva aprobación.</p><p v-else-if="editable && campaignDirty" class="nl-muted">Cambios sin guardar.</p>
          <div v-if="selected" class="nl-actions campaign-operations">
            <button v-if="editable" class="nl-primary" type="button" :disabled="locked || campaignDirty || !state.smtp_configured || !state.active_subscribers" @click="openApproval"><Send :size="18" /> Aprobar envío</button>
            <button v-if="selected.status === 'scheduled'" type="button" :disabled="locked || campaignDirty" @click="openApproval"><CalendarClock :size="18" /> Reprogramar</button>
            <button v-if="['draft', 'scheduled', 'sending'].includes(selected.status)" type="button" :disabled="locked || campaignDirty" @click="openDialog('cancel')"><Ban :size="18" /> Cancelar campaña</button>
            <button v-if="canRetry" type="button" :disabled="locked || !state.smtp_configured" @click="openDialog('retry')"><RotateCw :size="18" /> Reintentar fallidos ({{ selected.failed }})</button>
            <button type="button" :disabled="locked" @click="showDeliveries"><List :size="18" /> Historial de entregas</button>
          </div>
        </section>
      </div>
      <section v-else-if="tab === 'welcome'" id="newsletter-panel-welcome" role="tabpanel" aria-labelledby="newsletter-tab-welcome" class="welcome-editor">
        <div class="nl-subheading"><h3>Correo de bienvenida</h3><span class="nl-muted">{{ state.welcome?.enabled ? 'Activo' : 'En pausa' }}</span></div>
        <form @submit.prevent="requestWelcomeSave">
          <label class="nl-toggle"><input v-model="welcomeEnabled" type="checkbox" :disabled="locked"> Activar bienvenida para nuevas suscriptoras</label>
          <fieldset :disabled="locked"><label v-for="field in fields" :key="field.key">{{ field.label }}<textarea v-if="field.key === 'body'" v-model="welcomeDraft[field.key]" rows="8" :required="field.required" :maxlength="limits[field.key]"></textarea><input v-else v-model="welcomeDraft[field.key]" type="text" :inputmode="field.key === 'ctaUrl' ? 'url' : undefined" :required="field.required" :maxlength="limits[field.key]"></label></fieldset>
          <div class="nl-actions"><button class="nl-primary" type="submit" :disabled="locked || !welcomeDirty || welcomeEnabled && !state.smtp_configured"><Save :size="18" /> Guardar bienvenida</button><button type="button" :disabled="locked" @click="preview(welcomeDraft)"><Eye :size="18" /> Vista previa</button><button type="button" :disabled="locked || !state.smtp_configured" @click="openTest(welcomeDraft)"><Mail :size="18" /> Enviar prueba</button></div>
        </form>
        <h3>Entregas de bienvenida</h3>
        <dl class="delivery-counts"><div v-for="count in welcomeCounters" :key="count.key"><dt>{{ count.label }}</dt><dd>{{ state.welcome?.stats?.[count.key] || 0 }}</dd></div></dl>
        <p v-if="!state.welcome?.recent?.length" class="nl-muted">No hay entregas de bienvenida registradas.</p>
        <ul class="subscriber-list welcome-history"><li v-for="(delivery, index) in state.welcome?.recent || []" :key="`${delivery.email}-${index}`"><strong>{{ delivery.email }}</strong><span>{{ deliveryLabels[delivery.status] || delivery.status }}</span><time>{{ chileDate(delivery.sent_at || delivery.created_at) }}</time><small v-if="delivery.error_code">{{ delivery.error_code }}</small></li></ul>
      </section>
      <section v-else id="newsletter-panel-subscribers" role="tabpanel" aria-labelledby="newsletter-tab-subscribers">
        <div class="subscriber-toolbar"><h3>Suscriptoras</h3><label>Buscar por email<input v-model="subscriberSearch" type="search"></label></div>
        <p v-if="subscriberError" class="nl-error" role="alert">{{ subscriberError }}</p><p v-if="!filteredSubscribers.length && !loading">No hay suscriptoras para este filtro.</p>
        <ul class="subscriber-list"><li v-for="subscriber in filteredSubscribers" :key="subscriber.id"><strong>{{ subscriber.email }}</strong><span>{{ subscriber.activo ? 'Activa' : 'Inactiva' }}</span><time>{{ chileDate(subscriber.creado_en) }}</time></li></ul>
      </section>
    </div>
    <Teleport to="body">
      <div v-if="dialog" class="nl-overlay" @keydown="dialogKeydown" @click.self="closeDialog()">
        <section ref="dialogElement" class="nl-dialog" :class="{ 'nl-preview-dialog': dialog === 'preview' }" role="dialog" aria-modal="true" aria-labelledby="newsletter-dialog-title" tabindex="-1" :aria-busy="!!busy">
          <header class="nl-heading"><h2 id="newsletter-dialog-title">{{ dialogTitle }}</h2><button type="button" title="Cerrar" aria-label="Cerrar diálogo" :disabled="!!busy" @click="closeDialog()"><X :size="20" /></button></header>
          <p v-if="dialogError" class="nl-error" role="alert">{{ dialogError }}</p>
          <template v-if="dialog === 'preview'"><iframe title="Vista previa del correo" sandbox="" :srcdoc="previewHtml"></iframe><details><summary>Versión de texto</summary><pre>{{ previewText }}</pre></details></template>
          <template v-else-if="dialog === 'deliveries'"><p>{{ deliveryTotal }} entregas · {{ deliveries.length }} visibles</p><p v-if="!deliveries.length">No hay entregas registradas.</p><ul class="subscriber-list"><li v-for="(delivery, index) in deliveries" :key="`${delivery.email}-${index}`"><strong>{{ delivery.email }}</strong><span>{{ deliveryLabels[delivery.status] || delivery.status }}</span><small v-if="delivery.error_code">{{ delivery.error_code }}</small><time>{{ chileDate(delivery.sent_at) }}</time></li></ul></template>
          <form v-else @submit.prevent="confirmDialog">
            <template v-if="dialog === 'approve'">
              <p><strong>{{ selected.content.subject }}</strong></p><p>{{ state.active_subscribers }} suscriptoras activas · Tiempo de Chile (America/Santiago)</p>
              <label class="nl-toggle"><input v-model="sendMode" type="radio" value="scheduled" name="send-mode" :disabled="!!busy"> Programar</label>
              <label v-if="sendMode === 'scheduled'">Fecha y hora · Tiempo de Chile<input v-model="localDatetime" type="datetime-local" required :disabled="!!busy"></label>
              <label class="nl-toggle"><input v-model="sendMode" type="radio" value="now" name="send-mode" :disabled="!!busy"> Enviar ahora</label>
              <p class="nl-warning">El envío llegará a la base activa. Las entregas «Por verificar» no se reenvían automáticamente para evitar duplicados.</p>
              <label class="nl-toggle"><input v-model="approved" type="checkbox" required :disabled="!!busy"> Revisé el contenido y apruebo este envío.</label>
            </template>
            <template v-else-if="dialog === 'test'"><label>Correo de prueba<input v-model.trim="testEmail" type="email" autocomplete="email" required :disabled="!!busy"></label><p class="nl-warning">Se enviará un correo real únicamente a esta dirección, no a la base de suscriptoras.</p></template>
            <template v-else-if="dialog === 'welcome'"><p v-if="welcomeEnabled">La bienvenida se enviará solo a futuras suscriptoras. No se enviará a la base existente.</p><p v-else>Se pausará la bienvenida y se cancelarán sus entregas pendientes. Los correos ya enviados o en transmisión no se pueden retirar.</p></template>
            <p v-else-if="dialog === 'retry'">Se reintentarán solo {{ selected.failed }} entregas fallidas confirmadas. Las entregas «Por verificar» no se reenviarán.</p>
            <p v-else-if="dialog === 'cancel'">Se cancelarán solo las entregas pendientes. Los correos ya enviados o en transmisión no se pueden retirar.</p>
            <p v-else-if="dialog === 'discard'">Hay cambios sin guardar. ¿Descartarlos y continuar?</p>
            <div class="nl-actions dialog-actions"><button data-dialog-cancel type="button" :disabled="!!busy" @click="closeDialog()">Volver</button><button class="nl-primary" type="submit" :disabled="!!busy || dialog === 'approve' && !approved">{{ busy ? 'Procesando...' : confirmLabel }}</button></div>
          </form>
        </section>
      </div>
    </Teleport>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Ban, CalendarClock, Eye, List, Mail, Plus, RefreshCw, RotateCw, Save, Send, X } from 'lucide-vue-next'
import { newsletterApi, mensajesApi } from '../../api/index.js'

const fields = [{ key: 'subject', label: 'Asunto', required: true }, { key: 'headline', label: 'Título principal', required: true }, { key: 'previewText', label: 'Texto de vista previa' }, { key: 'body', label: 'Contenido', required: true }, { key: 'ctaLabel', label: 'Texto del botón' }, { key: 'ctaUrl', label: 'Enlace del botón' }]
const limits = { subject: 160, headline: 180, body: 12000, previewText: 200, ctaLabel: 60, ctaUrl: 500 }
const tabs = [{ key: 'campaigns', label: 'Campañas' }, { key: 'welcome', label: 'Bienvenida' }, { key: 'subscribers', label: 'Suscriptoras' }]
const campaignLabels = { draft: 'Borrador', scheduled: 'Programada', sending: 'Enviando', sent: 'Enviada', completed_with_errors: 'Finalizada con incidencias', cancelled: 'Cancelada' }
const deliveryLabels = { pending: 'Pendiente', sending: 'Enviando', sent: 'Enviada', failed: 'Fallida', uncertain: 'Por verificar', cancelled: 'Cancelada' }
const counters = [{ key: 'total', label: 'Total' }, { key: 'sent', label: 'Enviadas' }, { key: 'failed', label: 'Fallidas' }, { key: 'uncertain', label: 'Por verificar' }, { key: 'pending', label: 'Pendientes' }, { key: 'cancelled', label: 'Canceladas' }]
const welcomeCounters = counters.filter(c => c.key !== 'cancelled')
const contentCopy = content => Object.fromEntries(fields.map(({ key }) => [key, String(content?.[key] ?? '')]))
const signature = content => JSON.stringify(contentCopy(content))
const tab = ref('campaigns'), state = ref({ welcome: null, active_subscribers: 0, smtp_configured: false })
const campaigns = ref([]), subscribers = ref([]), selected = ref(null)
const draft = ref(contentCopy()), welcomeDraft = ref(contentCopy()), welcomeEnabled = ref(false)
const campaignSearch = ref(''), statusFilter = ref(''), subscriberSearch = ref('')
const loading = ref(false), ready = ref(false), busy = ref(''), conflict = ref(false)
const error = ref(''), subscriberError = ref(''), message = ref('')
const dialog = ref(''), dialogError = ref(''), dialogElement = ref(null)
const previewHtml = ref(''), previewText = ref(''), testEmail = ref(''), testContent = ref(null)
const deliveries = ref([]), deliveryTotal = ref(0), approved = ref(false), sendMode = ref('scheduled'), localDatetime = ref('')
let requestId = crypto.randomUUID(), discardAction = null, returnFocus = null, previousOverflow = '', disposed = false
let pollTimer, loadInFlight = false, activityVersion = 0
const campaignDirty = computed(() => signature(draft.value) !== signature(selected.value?.content))
const welcomeDirty = computed(() => signature(welcomeDraft.value) !== signature(state.value.welcome?.content) || welcomeEnabled.value !== !!state.value.welcome?.enabled)
const editable = computed(() => !selected.value || ['draft', 'scheduled'].includes(selected.value.status))
const locked = computed(() => !!busy.value || loading.value || !ready.value || conflict.value)
const canRetry = computed(() => selected.value?.status === 'completed_with_errors' && selected.value.failed > 0)
const filteredCampaigns = computed(() => campaigns.value.filter(c => (!statusFilter.value || c.status === statusFilter.value) && (c.content?.subject || '').toLocaleLowerCase().includes(campaignSearch.value.toLocaleLowerCase())))
const filteredSubscribers = computed(() => subscribers.value.filter(s => (s.email || '').toLocaleLowerCase().includes(subscriberSearch.value.toLocaleLowerCase())))
const dialogTitle = computed(() => ({ preview: 'Vista previa', test: 'Confirmar correo de prueba', approve: 'Aprobar campaña', cancel: 'Cancelar campaña', retry: 'Reintentar entregas fallidas', welcome: 'Confirmar bienvenida', deliveries: 'Historial de entregas', discard: 'Descartar cambios' })[dialog.value])
const confirmLabel = computed(() => ({ test: 'Enviar correo de prueba', approve: sendMode.value === 'now' ? 'Confirmar envío ahora' : 'Confirmar programación', cancel: 'Confirmar cancelación', retry: 'Confirmar reintento', welcome: welcomeEnabled.value ? 'Activar y guardar bienvenida' : 'Pausar y guardar bienvenida', discard: 'Descartar cambios' })[dialog.value])

function chileDate(value) {
  if (!value) return 'Sin fecha'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Fecha no disponible' : new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' }).format(date)
}
function chileLocal(value) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value))
  const p = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}
function validation(content, allowDraft = false) {
  if (!allowDraft && ['subject', 'headline', 'body'].some(key => !content[key].trim())) return 'Completa el asunto, el título y el contenido.'
  if (!!content.ctaLabel.trim() !== !!content.ctaUrl.trim()) return 'Completa el texto y el enlace del botón, o deja ambos vacíos.'
  if (content.ctaUrl.trim()) {
    try { if (!['http:', 'https:'].includes(new URL(content.ctaUrl.trim(), location.origin).protocol) || content.ctaUrl.trim().startsWith('//')) throw new Error() }
    catch { return 'Usa un enlace válido de la tienda, por ejemplo /catalogo.' }
  }
  return ''
}
function report(e) {
  if (e.response?.status === 409) conflict.value = true
  return e.response?.data?.error || 'No se pudo completar la operación. Inténtalo nuevamente.'
}
function applyWelcome(welcome) {
  state.value.welcome = welcome; welcomeDraft.value = contentCopy(welcome.content); welcomeEnabled.value = !!welcome.enabled
}
function selectCampaign(campaign, preserveFeedback = false) {
  selected.value = campaign; draft.value = contentCopy(campaign?.content)
  if (!campaign) requestId = crypto.randomUUID()
  if (!preserveFeedback) { error.value = ''; message.value = '' }
}
function upsert(campaign) { campaigns.value = [campaign, ...campaigns.value.filter(c => c.id !== campaign.id)]; selectCampaign(campaign) }
function canPoll() { return document.visibilityState === 'visible' && ready.value && !loading.value && !busy.value && !dialog.value && !campaignDirty.value && !welcomeDirty.value && !conflict.value }
async function load({ background = false } = {}) {
  if (loadInFlight || busy.value || background && !canPoll()) return
  loadInFlight = true
  if (!background) { activityVersion++; loading.value = true; error.value = ''; subscriberError.value = '' }
  const version = activityVersion
  try {
    const [{ data: config }, { data: list }] = await Promise.all([newsletterApi.state(), newsletterApi.list()])
    // Ignore a background snapshot if editing or another action began while it was in flight.
    if (disposed || background && (version !== activityVersion || !canPoll())) return
    state.value = config; campaigns.value = list.campaigns || []; applyWelcome(config.welcome)
    selectCampaign(campaigns.value.find(c => c.id === selected.value?.id) || null, background)
    ready.value = true; conflict.value = false
    try { const { data } = await mensajesApi.listarSuscriptores(); if (!disposed) subscribers.value = Array.isArray(data) ? data : [] }
    catch { if (!disposed) subscriberError.value = 'No se pudieron cargar las suscriptoras.' }
  } catch (e) { if (!disposed) error.value = report(e) }
  finally { loadInFlight = false; loading.value = false }
}
function requestRefresh() {
  if (campaignDirty.value || welcomeDirty.value) { discardAction = load; openDialog('discard') } else load()
}
function requestSelect(campaign) {
  activityVersion++
  if (campaignDirty.value) { discardAction = () => selectCampaign(campaign); openDialog('discard') } else selectCampaign(campaign)
}
async function saveCampaign() {
  if (locked.value || !editable.value) return
  error.value = validation(draft.value, true); message.value = ''
  if (error.value) return
  busy.value = 'save'
  try {
    const content = contentCopy(draft.value)
    const { data } = selected.value ? await newsletterApi.update(selected.value.id, { revision: selected.value.revision, content }) : await newsletterApi.create({ request_id: requestId, content })
    if (!disposed) { upsert(data.campaign); message.value = 'Borrador guardado.' }
  } catch (e) { error.value = report(e) }
  finally { busy.value = '' }
}
async function preview(content) {
  if (locked.value) return
  error.value = validation(content)
  if (error.value) return
  busy.value = 'preview'
  try {
    const { data } = await newsletterApi.preview({ content: contentCopy(content) })
    if (!disposed) { previewHtml.value = data.html; previewText.value = data.text; openDialog('preview') }
  } catch (e) { error.value = report(e) }
  finally { busy.value = '' }
}
function openTest(content) {
  if (locked.value || !state.value.smtp_configured) return
  error.value = validation(content)
  if (!error.value) { testContent.value = contentCopy(content); openDialog('test') }
}
function openApproval() {
  if (locked.value || !selected.value || campaignDirty.value || !editable.value || !state.value.smtp_configured || !state.value.active_subscribers) return
  error.value = validation(draft.value)
  if (error.value) return
  approved.value = false; sendMode.value = 'scheduled'
  localDatetime.value = selected.value.scheduled_at ? chileLocal(selected.value.scheduled_at) : ''
  openDialog('approve')
}
async function showDeliveries() {
  if (locked.value) return
  busy.value = 'deliveries'; error.value = ''
  try {
    const { data } = await newsletterApi.deliveries(selected.value.id)
    if (!disposed) { deliveries.value = data.deliveries || []; deliveryTotal.value = data.total; openDialog('deliveries') }
  } catch (e) { error.value = report(e) }
  finally { busy.value = '' }
}
function requestWelcomeSave() {
  if (locked.value || !welcomeDirty.value) return
  error.value = validation(welcomeDraft.value)
  if (error.value) return
  if (welcomeEnabled.value !== !!state.value.welcome.enabled) openDialog('welcome'); else saveWelcome()
}
async function saveWelcome() {
  if (locked.value || welcomeEnabled.value && !state.value.smtp_configured) return
  busy.value = 'welcome'; error.value = ''; dialogError.value = ''
  try {
    const { data } = await newsletterApi.welcome({ enabled: welcomeEnabled.value, content: contentCopy(welcomeDraft.value), revision: state.value.welcome.revision })
    if (!disposed) { applyWelcome(data.welcome); message.value = 'Bienvenida guardada.'; closeDialog(true) }
  } catch (e) { if (dialog.value) dialogError.value = report(e); else error.value = report(e) }
  finally { busy.value = '' }
}
async function confirmDialog() {
  if (busy.value) return
  if (dialog.value === 'discard') { const action = discardAction; closeDialog(); action?.(); return }
  if (dialog.value === 'welcome') { await saveWelcome(); return }
  if (locked.value) return
  const kind = dialog.value
  if (kind === 'approve' && (!approved.value || campaignDirty.value || sendMode.value === 'scheduled' && !localDatetime.value)) return
  if (kind === 'retry' && !canRetry.value) return
  busy.value = kind; dialogError.value = ''; error.value = ''; message.value = ''
  try {
    let data
    if (kind === 'test') { await newsletterApi.test({ email: testEmail.value, content: testContent.value }); message.value = 'Correo de prueba enviado.' }
    else {
      const id = selected.value.id, revision = selected.value.revision
      if (kind === 'approve') ({ data } = await newsletterApi.schedule(id, { revision, approved: true, send_now: sendMode.value === 'now', ...(sendMode.value === 'scheduled' ? { local_datetime: localDatetime.value } : {}) }))
      else if (kind === 'cancel') ({ data } = await newsletterApi.cancel(id, { revision }))
      else if (kind === 'retry') ({ data } = await newsletterApi.retry(id, { revision }))
      if (data) { upsert(data.campaign); message.value = kind === 'cancel' ? 'Campaña cancelada.' : kind === 'retry' ? 'Reintento solicitado.' : 'Envío aprobado.' }
    }
    if (!disposed) closeDialog(true)
  } catch (e) { dialogError.value = report(e) }
  finally { busy.value = '' }
}
function openDialog(kind) { returnFocus = document.activeElement; dialogError.value = ''; dialog.value = kind }
function closeDialog(force = false) { if (busy.value && force !== true) return; dialog.value = ''; dialogError.value = '' }
function dialogKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); closeDialog(); return }
  if (event.key !== 'Tab') return
  const items = [...dialogElement.value.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, iframe')].filter(el => el.getClientRects().length)
  const first = items[0], last = items[items.length - 1]
  if (!first) { event.preventDefault(); return }
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogElement.value)) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}
function navigateTabs(event) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const index = tabs.findIndex(item => item.key === tab.value)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
  tab.value = tabs[next].key; nextTick(() => document.getElementById(`newsletter-tab-${tab.value}`)?.focus())
}
watch(dialog, async (value, old) => {
  if (value && !old) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden' }
  if (value) { await nextTick(); (dialogElement.value?.querySelector('[data-dialog-cancel]') || dialogElement.value)?.focus() }
  else { document.body.style.overflow = previousOverflow; await nextTick(); if (returnFocus?.isConnected) returnFocus.focus() }
})
watch(busy, value => { if (value) activityVersion++ }, { flush: 'sync' })
function beforeUnload(event) { if (campaignDirty.value || welcomeDirty.value || busy.value) { event.preventDefault(); event.returnValue = '' } }
onMounted(() => { load(); pollTimer = window.setInterval(() => { if (canPoll()) void load({ background: true }) }, 30000); window.addEventListener('beforeunload', beforeUnload) })
onBeforeUnmount(() => { disposed = true; window.clearInterval(pollTimer); window.removeEventListener('beforeunload', beforeUnload); if (dialog.value) document.body.style.overflow = previousOverflow })
</script>

<style scoped>
.newsletter-work{color:var(--ad-text,#e8e4f0);font-size:14px;min-width:0;line-height:1.5;--nl-border:var(--ad-border,#2e2b3d);--nl-muted:var(--ad-muted,#aaa3bc);--nl-surface:var(--ad-surface,#1a1825)}
.newsletter-work *,.nl-dialog *{box-sizing:border-box;letter-spacing:0}.nl-heading,.nl-subheading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.nl-heading h2{font-size:22px;margin:0}.newsletter-work h3{font-size:17px;margin:0}.newsletter-work p{overflow-wrap:anywhere}
.newsletter-work button,.nl-dialog button{min-height:44px;min-width:44px;border:1px solid var(--nl-border,#51485e);background:transparent;color:inherit;border-radius:5px;padding:9px 13px;font:inherit;display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;white-space:normal;overflow-wrap:anywhere}.newsletter-work button:disabled,.nl-dialog button:disabled{opacity:.5;cursor:not-allowed}.newsletter-work button.nl-primary,.nl-dialog button.nl-primary{background:#913c56;border-color:#b7617c;color:#fff}.newsletter-work button:hover:not(:disabled),.nl-dialog button:hover:not(:disabled){border-color:#c88da0}.newsletter-work :focus-visible,.nl-dialog :focus-visible{outline:2px solid #edafc3;outline-offset:3px}.newsletter-work svg,.nl-dialog svg{flex-shrink:0}
.nl-summary{display:flex;gap:8px 24px;flex-wrap:wrap;color:var(--nl-muted);font-size:13px;padding:16px 0;border-bottom:1px solid var(--nl-border)}.nl-tabs{display:flex;gap:4px;border-bottom:1px solid var(--nl-border);margin:12px 0 24px;max-width:100%}.nl-tabs button{flex:1;max-width:180px;padding:9px 5px;border:0;border-bottom:3px solid transparent;border-radius:0}.nl-tabs button[aria-selected=true]{border-bottom-color:#d58ca4;color:#fff}.nl-error{color:#ffbcc6;overflow-wrap:anywhere}.nl-warning{color:#ebcc83}.nl-muted{color:var(--nl-muted);font-size:13px}
.campaign-layout{display:grid;grid-template-columns:minmax(210px,280px) minmax(0,1fr);gap:28px}.campaign-index{display:grid;align-content:start;gap:15px;border-right:1px solid var(--nl-border);padding-right:22px;min-width:0}.newsletter-work label,.nl-dialog label{display:grid;gap:7px;font-size:13px;min-width:0}.newsletter-work input:not([type=checkbox]):not([type=radio]),.newsletter-work textarea,.newsletter-work select,.nl-dialog input:not([type=checkbox]):not([type=radio]){width:100%;min-width:0;min-height:44px;padding:11px;border:1px solid var(--nl-border,#51485e);background:var(--ad-bg,#0f0d14);color:inherit;border-radius:5px;font:inherit;color-scheme:dark}.newsletter-work textarea{resize:vertical;line-height:1.6}.newsletter-work fieldset{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;border:0;padding:0;margin:22px 0;min-width:0}.newsletter-work fieldset label:has(textarea){grid-column:1/-1}.newsletter-work fieldset:disabled{opacity:.7}.campaign-editor,.welcome-editor{min-width:0}.welcome-editor{max-width:900px}.nl-toggle{display:flex!important;align-items:center;gap:10px!important;min-height:44px;margin:14px 0}.nl-toggle input{width:20px;height:20px;flex-shrink:0;accent-color:#b7617c}.nl-actions{display:flex;gap:10px;flex-wrap:wrap;margin:18px 0}.campaign-operations{border-top:1px solid var(--nl-border);padding-top:18px}
.campaign-list,.subscriber-list{list-style:none;padding:0;margin:0;min-width:0}.campaign-list li{border-top:1px solid var(--nl-border)}.campaign-list button{display:grid;width:100%;border:0;border-left:3px solid transparent;border-radius:0;text-align:left;justify-content:start;gap:5px;padding:14px 10px}.campaign-list button[aria-current=true]{border-left-color:#d58ca4;background:var(--nl-surface)}.campaign-list strong,.campaign-list small{overflow-wrap:anywhere;min-width:0}.campaign-list small,.campaign-list span{font-size:12px;color:var(--nl-muted)}.delivery-counts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:20px 0;padding:16px 0;border-block:1px solid var(--nl-border)}.delivery-counts div{min-width:0}.delivery-counts dt{font-size:12px;color:var(--nl-muted);overflow-wrap:anywhere}.delivery-counts dd{margin:3px 0 0;font-size:20px;font-variant-numeric:tabular-nums}.subscriber-toolbar{display:flex;justify-content:space-between;align-items:center;gap:18px;flex-wrap:wrap;margin-bottom:20px}.subscriber-toolbar label{flex:0 1 350px}.subscriber-list li{display:grid;grid-template-columns:minmax(0,1fr) 100px minmax(130px,200px);gap:10px;border-bottom:1px solid var(--nl-border,#51485e);padding:16px 0;overflow-wrap:anywhere}.subscriber-list time,.subscriber-list small{color:var(--nl-muted,#b6adc4);font-size:12px}.welcome-history small{grid-column:1/-1}
.nl-overlay{position:fixed;inset:0;z-index:2000;background:#000a;display:flex;align-items:center;justify-content:center;padding:16px;font-size:14px;color:var(--ad-text,#e8e4f0);--nl-border:var(--ad-border,#51485e)}.nl-dialog{width:100%;max-width:600px;max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain;padding:24px;background:var(--ad-surface,#1a1825);border:1px solid var(--nl-border);border-radius:6px;line-height:1.5}.nl-dialog .nl-heading{margin-bottom:20px}.nl-dialog h2{font-size:19px}.nl-dialog p{overflow-wrap:anywhere}.nl-dialog form{display:grid;gap:8px}.dialog-actions{justify-content:flex-end}.nl-preview-dialog{max-width:920px}.nl-dialog iframe{display:block;width:100%;height:60dvh;min-height:240px;border:1px solid var(--nl-border);background:#fff}.nl-dialog pre{white-space:pre-wrap;overflow-wrap:anywhere}.nl-dialog summary{cursor:pointer;min-height:44px;padding-top:12px}.nl-dialog .subscriber-list li{grid-template-columns:minmax(0,1fr);gap:5px}
@media(max-width:1000px){.campaign-layout{grid-template-columns:minmax(0,1fr)}.campaign-index{border-right:0;padding-right:0;border-bottom:1px solid var(--nl-border);padding-bottom:22px;grid-template-columns:repeat(2,minmax(0,1fr))}.campaign-index>button,.campaign-index>p,.campaign-list{grid-column:1/-1}.campaign-list{max-height:260px;overflow:auto}}
@media(max-width:600px){.nl-heading{align-items:flex-start}.nl-heading h2{font-size:20px}.newsletter-work fieldset{grid-template-columns:minmax(0,1fr)}.nl-actions>button{flex:1 1 100%}.subscriber-list li{grid-template-columns:minmax(0,1fr);gap:6px}.nl-dialog{padding:16px;max-height:calc(100dvh - 16px)}.nl-overlay{padding:8px}.nl-summary{gap:6px 18px}.nl-tabs button{font-size:12px}.campaign-index{grid-template-columns:minmax(0,1fr)}.subscriber-toolbar label{flex-basis:100%}}
</style>
