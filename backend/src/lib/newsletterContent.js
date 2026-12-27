const { DateTime } = require('luxon');
const { isIP } = require('node:net');
const { storeBaseUrl } = require('./publicUrl');
const { escapeHtml, messageOptions } = require('./mail');

const CHILE_ZONE = 'America/Santiago';
const LOCAL_FORMAT = "yyyy-MM-dd'T'HH:mm";
const UNSUBSCRIBE_PATH = '/api/mensajes/newsletter/unsubscribe';
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;
const LIMITS = Object.freeze({ subject: 160, headline: 180, body: 12000, previewText: 200, ctaLabel: 60, ctaUrl: 500 });
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/;
const BODY_CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
const URL_CONTROLS = /[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\\]/;

function invalid(reason, field, message) {
  throw Object.assign(new Error(message), { code: 'INVALID_NEWSLETTER', reason, field, status: 400 });
}

function contentError(field, message) {
  invalid('INVALID_NEWSLETTER_CONTENT', field, message);
}

function publicStoreUrl() {
  let url;
  try { url = new URL(storeBaseUrl()); } catch { contentError('ctaUrl', 'La URL de la tienda no es v\u00e1lida.'); }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      !hostname.includes('.') || hostname === 'localhost' || hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') || isIP(hostname.replace(/^\[|\]$/g, ''))) {
    contentError('ctaUrl', 'Los enlaces deben usar el origen p\u00fablico de la tienda.');
  }
  return url;
}

function storeLink(value, field) {
  if (typeof value !== 'string' || !value || value.length > LIMITS.ctaUrl || URL_CONTROLS.test(value) ||
      value.startsWith('//') || (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^https?:\/\//i.test(value))) {
    contentError(field, 'El enlace debe ser una URL de la tienda v\u00e1lida, sin controles ni credenciales.');
  }
  // URL parsers strip some controls; reject their encoded forms before resolving the URL.
  let decoded = value;
  try {
    for (let depth = 0; depth < 16; depth++) {
      if (depth > 0 && !/%[a-f\d]{2}/i.test(decoded)) break;
      const next = decodeURIComponent(decoded);
      if (CONTROL_CHARACTERS.test(next) || next.includes('\\')) throw new Error('Invalid link control');
      if (next === decoded) break;
      decoded = next;
      if (depth === 15) throw new Error('Excessively encoded link');
    }
  } catch { contentError(field, 'El enlace contiene una codificaci\u00f3n o controles no permitidos.'); }
  const base = publicStoreUrl();
  let url;
  try { url = new URL(value, `${base.origin}/`); } catch { contentError(field, 'El enlace no es una URL v\u00e1lida.'); }
  if (url.origin !== base.origin || url.username || url.password || !['http:', 'https:'].includes(url.protocol) ||
      url.href.length > LIMITS.ctaUrl) {
    contentError(field, 'El enlace debe pertenecer al mismo origen p\u00fablico de la tienda.');
  }
  return url.href;
}

function sanitizeContent(input, { allowDraft = false } = {}) {
  if (typeof allowDraft !== 'boolean') contentError('allowDraft', 'La opci\u00f3n de borrador debe ser booleana.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    contentError('content', 'El contenido debe ser un objeto.');
  }
  const result = {};
  for (const [field, limit] of Object.entries(LIMITS)) {
    const value = input[field] === undefined ? '' : input[field];
    if (typeof value !== 'string') contentError(field, 'El contenido debe usar campos de texto.');
    if (value.length > limit) contentError(field, `El campo ${field} admite hasta ${limit} caracteres.`);
    if (field === 'body') {
      if (BODY_CONTROLS.test(value)) contentError(field, 'El contenido incluye controles no permitidos.');
      result[field] = value.replace(/\r\n?/g, '\n').trim();
    } else {
      if (CONTROL_CHARACTERS.test(value)) contentError(field, 'El campo no admite saltos de l\u00ednea ni controles.');
      result[field] = value.trim();
    }
    if (!allowDraft && ['subject', 'headline', 'body'].includes(field) && !result[field]) {
      contentError(field, 'Asunto, titular y contenido son obligatorios.');
    }
  }
  if (result.ctaUrl) result.ctaUrl = storeLink(input.ctaUrl, 'ctaUrl');
  return result;
}

function scheduleError(message, field = 'local_datetime') {
  invalid('INVALID_NEWSLETTER_SCHEDULE', field, message);
}

function parseSchedule(local_datetime, now = new Date()) {
  if (typeof local_datetime !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local_datetime)) {
    scheduleError('Usa una fecha y hora de Chile con formato YYYY-MM-DDTHH:mm.');
  }
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) scheduleError('La fecha de referencia no es v\u00e1lida.', 'now');
  const local = DateTime.fromFormat(local_datetime, LOCAL_FORMAT, { zone: CHILE_ZONE, locale: 'en-US', numberingSystem: 'latn' });
  if (!local.isValid || local.toFormat(LOCAL_FORMAT) !== local_datetime) {
    scheduleError('La fecha no es v\u00e1lida o esa hora no existe por el cambio de horario de Chile.');
  }
  if (local.getPossibleOffsets().length !== 1) {
    scheduleError('Esa hora de Chile es ambigua por el cambio de horario. Selecciona otra hora.');
  }
  const milliseconds = local.toMillis();
  if (milliseconds < now.getTime() + 60000 || milliseconds > now.getTime() + 366 * 86400000) {
    scheduleError('Programa el env\u00edo entre un minuto y 366 d\u00edas desde ahora.');
  }
  return local.toUTC().toJSDate();
}

function formatScheduleChile(value) {
  let date;
  if (value instanceof Date) date = DateTime.fromJSDate(value, { zone: 'utc' });
  else if (typeof value === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) date = DateTime.fromISO(value, { setZone: true });
  if (!date?.isValid) scheduleError('La fecha debe identificar un instante UTC v\u00e1lido.', 'date');
  return `${date.setZone(CHILE_ZONE).setLocale('es-CL').toFormat('dd/LL/yyyy HH:mm')} (hora de Chile)`;
}

function unsubscribeLink(value, preview) {
  if (preview) return '#newsletter-preview-unsubscribe';
  try {
    const url = new URL(storeLink(value, 'unsubscribeUrl'));
    const token = url.searchParams.get('token');
    if (url.pathname !== UNSUBSCRIBE_PATH || url.hash || [...url.searchParams.keys()].length !== 1 || !TOKEN_PATTERN.test(token || '')) {
      throw new Error('Invalid unsubscribe path or token');
    }
    url.search = `?token=${token}`;
    return url.href;
  } catch {
    invalid('INVALID_NEWSLETTER_UNSUBSCRIBE_URL', 'unsubscribeUrl', 'Falta un enlace v\u00e1lido de baja de la tienda con un token de 64 caracteres hexadecimales.');
  }
}

function renderNewsletter(content, { unsubscribeUrl, preview = false, browserPreview = false } = {}) {
  if (typeof preview !== 'boolean') contentError('preview', 'La opci\u00f3n de vista previa debe ser booleana.');
  if (typeof browserPreview !== 'boolean') contentError('browserPreview', 'La opci\u00f3n de navegador debe ser booleana.');
  const clean = sanitizeContent(content, { allowDraft: preview });
  const link = unsubscribeLink(unsubscribeUrl, preview);
  const options = messageOptions({
    subject: clean.subject, title: clean.headline, name: '', previewText: clean.previewText,
    paragraphs: clean.body ? [clean.body] : [], actionUrl: clean.ctaUrl,
    actionLabel: clean.ctaLabel || 'Visitar Bloomskin',
  });
  let html = options.html;
  if (clean.body.includes('\n')) {
    const escapedBody = escapeHtml(clean.body);
    html = html.replace(escapedBody, () => escapedBody.replace(/\n/g, '<br>'));
  }
  const label = link.startsWith('#') ? 'Dejar de recibir estos correos (vista previa)' : 'Dejar de recibir estos correos';
  const footer = `<p style="max-width:600px;margin:20px auto;padding:0 12px;font:14px/1.6 Arial,sans-serif;text-align:center;color:#866476"><a href="${escapeHtml(link)}" style="color:#9b365c">${escapeHtml(label)}</a></p>`;
  html = html.replace(/<\/body>/i, () => `${footer}</body>`);
  if (browserPreview) {
    const logoUrl = `${publicStoreUrl().origin}/brand/bloomskin-logo.png`;
    html = html.replace('src="cid:bloomskin-logo@bloomskin.cl"', () => `src="${escapeHtml(logoUrl)}"`);
  }
  if (Buffer.byteLength(html, 'utf8') > 100 * 1024) contentError('body', 'El contenido HTML del correo es demasiado largo.');
  return { html, text: `${options.text}\n\n${label}: ${link}`, attachments: browserPreview ? [] : options.attachments };
}

function subscriptionPage({ token, state = 'confirm' } = {}) {
  const valid = typeof token === 'string' && TOKEN_PATTERN.test(token);
  const pageState = valid && ['confirm', 'done'].includes(state) ? state : 'invalid';
  const base = publicStoreUrl();
  const title = pageState === 'confirm' ? 'Dejar de recibir correos' : pageState === 'done' ? 'Tu baja est\u00e1 lista' : 'Enlace no v\u00e1lido';
  const copy = pageState === 'confirm'
    ? 'Confirma si deseas dejar de recibir las novedades de Bloomskin. Abrir este enlace no cambia tu suscripci\u00f3n.'
    : pageState === 'done' ? 'Dejaste de recibir estos correos de Bloomskin.' : 'Este enlace de baja no es v\u00e1lido. Revisa el enlace incluido en tu correo.';
  const form = pageState === 'confirm'
    ? `<form method="post" action="${UNSUBSCRIBE_PATH}"><input type="hidden" name="token" value="${escapeHtml(token)}"><button type="submit">Confirmar baja</button></form>` : '';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${escapeHtml(title)} | Bloomskin</title><style>body{margin:0;padding:32px 16px;background:#fff4f7;color:#5f2d45;font:16px/1.6 Arial,sans-serif}main{max-width:560px;margin:auto}img{display:block;width:80px;height:80px}h1{font:32px/1.2 Georgia,serif;margin:24px 0 16px;overflow-wrap:anywhere}button{border:0;border-radius:6px;background:#9b365c;color:#fff;padding:14px 20px;font:inherit;cursor:pointer}a{color:#9b365c}form{margin:24px 0}button:focus-visible,a:focus-visible{outline:2px solid #5f2d45;outline-offset:4px}</style></head><body><main><img src="${escapeHtml(`${base.origin}/brand/bloomskin-logo.png`)}" width="80" height="80" alt="Bloomskin"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(copy)}</p>${form}<p><a href="${escapeHtml(`${base.origin}/`)}">Volver a Bloomskin</a></p></main></body></html>`;
}

const defaultWelcome = Object.freeze({
  subject: 'Bienvenida a Bloomskin',
  headline: 'Nos alegra tenerte aqu\u00ed',
  body: 'Gracias por suscribirte a Bloomskin.\n\nTe compartiremos novedades, selecciones de K-Beauty y consejos para acompa\u00f1ar tu rutina.\n\nPuedes dejar de recibir estos correos cuando quieras.',
  previewText: 'Novedades y selecciones de K-Beauty de Bloomskin.',
  ctaLabel: 'Visitar Bloomskin',
  ctaUrl: '/catalogo',
});

module.exports = { sanitizeContent, parseSchedule, formatScheduleChile, renderNewsletter, subscriptionPage, defaultWelcome };
