const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { spawnSync } = require('node:child_process');

const filename = path.join(__dirname, 'newsletterContent.js');
const source = fs.readFileSync(filename, 'utf8');
const localRequire = createRequire(filename);
const BASE = 'https://bloomskin.cl';
const TOKEN = 'a1'.repeat(32);
const UNSUBSCRIBE = `${BASE}/api/mensajes/newsletter/unsubscribe?token=${TOKEN}`;
const FIELDS = ['subject', 'headline', 'body', 'previewText', 'ctaLabel', 'ctaUrl'];
const content = () => ({
  subject: 'Novedades Bloomskin', headline: 'Tu rutina, a tu ritmo',
  body: 'Primera linea.\nSegunda linea.\n\nOtro parrafo.',
  previewText: 'Una seleccion de K-Beauty', ctaLabel: 'Ver catalogo', ctaUrl: '/catalogo',
});

function helpers(base = BASE, mailOverride) {
  const module = { exports: {} };
  const dependency = name => {
    if (name === './publicUrl') return { storeBaseUrl: () => base };
    if (name === './mail' && mailOverride) return mailOverride;
    return localRequire(name);
  };
  new Function('require', 'module', 'exports', source)(dependency, module, module.exports);
  return module.exports;
}

function rejects(action, field) {
  assert.throws(action, error => {
    assert.equal(error.code, 'INVALID_NEWSLETTER');
    assert.equal(error.status, 400);
    if (field) assert.equal(error.field, field);
    return true;
  });
}

test('exports the agreed pure API and a frozen, nonseasonal welcome object', () => {
  const h = helpers();
  assert.deepEqual(Object.keys(h).sort(), ['sanitizeContent', 'parseSchedule', 'formatScheduleChile', 'renderNewsletter', 'subscriptionPage', 'defaultWelcome'].sort());
  assert.equal(typeof h.defaultWelcome, 'object');
  assert.ok(Object.isFrozen(h.defaultWelcome));
  assert.deepEqual(Object.keys(h.defaultWelcome), FIELDS);
  assert.equal(h.sanitizeContent(h.defaultWelcome).subject, 'Bienvenida a Bloomskin');
  assert.equal(h.defaultWelcome.headline, 'Nos alegra tenerte aqu\u00ed');
  assert.doesNotMatch(JSON.stringify(h.defaultWelcome), /navidad|cupon|garantiz|gratis|\d+%/i);
});

test('sanitizes only known fields without mutating the supplied content', () => {
  const h = helpers();
  const input = Object.freeze({ ...content(), subject: '  Novedades  ', body: 'Uno\r\nDos\r\n\r\nTres', html: '<script>ignored</script>' });
  const clean = h.sanitizeContent(input);
  assert.deepEqual(Object.keys(clean), FIELDS);
  assert.equal(clean.subject, 'Novedades');
  assert.equal(clean.body, 'Uno\nDos\n\nTres');
  assert.equal(clean.ctaUrl, `${BASE}/catalogo`);
  assert.equal(input.subject, '  Novedades  ');
  assert.equal(input.body, 'Uno\r\nDos\r\n\r\nTres');
});

test('requires subject, headline and body except in explicitly allowed drafts', () => {
  const { sanitizeContent } = helpers();
  for (const field of ['subject', 'headline', 'body']) {
    rejects(() => sanitizeContent({ ...content(), [field]: '  ' }), field);
  }
  assert.deepEqual(sanitizeContent({}, { allowDraft: true }), Object.fromEntries(FIELDS.map(key => [key, ''])));
  rejects(() => sanitizeContent({ subject: [] }, { allowDraft: true }), 'subject');
  rejects(() => sanitizeContent({}, { allowDraft: 'false' }), 'allowDraft');
});

test('rejects structural and field type coercion rather than mailing object representations', () => {
  const { sanitizeContent } = helpers();
  for (const input of [undefined, null, [], 'text', 17, true]) rejects(() => sanitizeContent(input), 'content');
  for (const field of FIELDS) {
    for (const value of [null, 0, false, {}, []]) rejects(() => sanitizeContent({ ...content(), [field]: value }), field);
  }
});

test('enforces all six field limits without silently truncating text or URLs', () => {
  const { sanitizeContent } = helpers();
  const limits = { subject: 160, headline: 180, body: 12000, previewText: 200, ctaLabel: 60, ctaUrl: 500 };
  for (const [field, length] of Object.entries(limits)) {
    const maximum = field === 'ctaUrl' ? `${BASE}/${'a'.repeat(length - BASE.length - 1)}` : 'a'.repeat(length);
    assert.equal(sanitizeContent({ ...content(), [field]: maximum })[field].length, length);
    rejects(() => sanitizeContent({ ...content(), [field]: maximum + 'a' }), field);
  }
});

test('rejects CRLF header injection and hidden controls, while keeping body line breaks', () => {
  const { sanitizeContent } = helpers();
  for (const field of ['subject', 'headline', 'previewText', 'ctaLabel']) {
    for (const control of ['\r\nBcc: hidden@example.invalid', '\n', '\r', '\0', '\u0085', '\u2028', '\u202e']) {
      rejects(() => sanitizeContent({ ...content(), [field]: `text${control}` }), field);
    }
  }
  rejects(() => sanitizeContent({ ...content(), body: 'text\0more' }), 'body');
  assert.equal(sanitizeContent({ ...content(), body: 'A\n\nB\tC' }).body, 'A\n\nB\tC');
});

test('resolves relative links at the store origin and allows safe query and fragment escaping', () => {
  const { sanitizeContent } = helpers(`${BASE}/store`);
  for (const [input, expected] of [
    ['/catalogo?tipo=serum&stock=1#productos', `${BASE}/catalogo?tipo=serum&stock=1#productos`],
    ['catalogo', `${BASE}/catalogo`],
    ['../catalogo', `${BASE}/catalogo`],
    [`${BASE}/catalogo?q=skin%20care`, `${BASE}/catalogo?q=skin%20care`],
    [`${BASE}/catalogo?q=10%25`, `${BASE}/catalogo?q=10%25`],
  ]) assert.equal(sanitizeContent({ ...content(), ctaUrl: input }).ctaUrl, expected);
});

test('rejects external origins, protocol tricks, localhost, credentials, and URL controls', () => {
  const { sanitizeContent } = helpers();
  const bad = [
    'javascript:alert(1)', 'data:text/html,hello', 'mailto:test@example.invalid',
    'https:bloomskin.cl/catalogo', '//evil.invalid/path', '//bloomskin.cl/path',
    'https://evil.invalid/', 'https://bloomskin.cl.evil.invalid/', 'https://bloomskin.cl:444/catalogo',
    'http://bloomskin.cl/catalogo', 'https://bloomskin.cl@evil.invalid/', 'https://user:secret@bloomskin.cl/',
    'https://localhost/', 'http://127.0.0.1/', 'https://[::1]/', 'https://2130706433/',
    '/catalogo\n', '/catalogo\t', '/catalogo\0', '/catalogo\u202e', '/\\evil.invalid/',
    '/catalogo%0aBcc:bad', '/catalogo%0D%0A', '/catalogo%250a', '/catalogo%25250a',
    '/catalogo%5cevil', '/catalogo%E2%80%AE', '/catalogo%ZZ',
  ];
  for (const ctaUrl of bad) rejects(() => sanitizeContent({ ...content(), ctaUrl }), 'ctaUrl');
  for (const base of ['http://localhost:3000', 'https://shop.local', 'https://127.0.0.1', 'https://[::1]', 'https://user:secret@bloomskin.cl']) {
    rejects(() => helpers(base).sanitizeContent(content()));
  }
});

test('accepts same-origin HTTP only when the existing store URL helper supplies it', () => {
  const { sanitizeContent } = helpers('http://shop.example');
  assert.equal(sanitizeContent(content()).ctaUrl, 'http://shop.example/catalogo');
  rejects(() => sanitizeContent({ ...content(), ctaUrl: 'https://shop.example/catalogo' }), 'ctaUrl');
});

test('parses summer and winter Santiago wall times into absolute UTC Dates', () => {
  const { parseSchedule } = helpers();
  const now = new Date('2027-01-01T00:00:00Z');
  assert.equal(parseSchedule('2027-01-15T09:30', now).toISOString(), '2027-01-15T12:30:00.000Z');
  assert.equal(parseSchedule('2027-06-15T09:30', now).toISOString(), '2027-06-15T13:30:00.000Z');
  const date = parseSchedule('2027-02-28T23:30', now);
  assert.ok(date instanceof Date);
  assert.equal(date.toISOString(), '2027-03-01T02:30:00.000Z');
});

test('rejects nonexistent spring-forward minutes and ambiguous fall-back minutes', () => {
  const { parseSchedule } = helpers();
  const now = new Date('2027-01-01T00:00:00Z');
  assert.throws(() => parseSchedule('2027-09-05T00:30', now), /no existe|no es v\u00e1lida/);
  assert.throws(() => parseSchedule('2027-04-03T23:30', now), /ambigua/);
  assert.equal(parseSchedule('2027-09-05T01:00', now).toISOString(), '2027-09-05T04:00:00.000Z');
  assert.equal(parseSchedule('2027-04-04T00:00', now).toISOString(), '2027-04-04T04:00:00.000Z');
});

test('rejects invalid calendar values and anything outside the strict local-minute format', () => {
  const { parseSchedule } = helpers();
  for (const input of [null, 1, {}, '', '2027-1-02T03:04', '2027-01-02 03:04', '2027-01-02T03:04Z',
    '2027-01-02T03:04-03:00', '2027-01-02T03:04:00', ' 2027-01-02T03:04', '2027-02-29T12:00',
    '2027-02-30T12:00', '2027-13-01T12:00', '2027-01-01T24:00', '2027-01-01T12:60']) {
    rejects(() => parseSchedule(input, new Date('2027-01-01T00:00:00Z')), 'local_datetime');
  }
  for (const now of [new Date('invalid'), null, '2027-01-01T00:00:00Z']) {
    rejects(() => parseSchedule('2027-01-15T09:30', now), 'now');
  }
});

test('accepts inclusive one-minute/366-day bounds and rejects adjacent out-of-range instants', () => {
  const { parseSchedule } = helpers();
  const target = Date.parse('2027-01-15T12:30:00Z');
  const input = '2027-01-15T09:30';
  assert.equal(parseSchedule(input, new Date(target - 60000)).getTime(), target);
  rejects(() => parseSchedule(input, new Date(target - 59999)));
  assert.equal(parseSchedule(input, new Date(target - 366 * 86400000)).getTime(), target);
  rejects(() => parseSchedule(input, new Date(target - 366 * 86400000 - 1)));
  rejects(() => parseSchedule(input, new Date(target + 1)));
});

test('formats only absolute instants as explicit Chile time', () => {
  const { formatScheduleChile } = helpers();
  assert.equal(formatScheduleChile(new Date('2027-01-15T12:30:00Z')), '15/01/2027 09:30 (hora de Chile)');
  assert.equal(formatScheduleChile('2027-06-15T13:30:00Z'), '15/06/2027 09:30 (hora de Chile)');
  assert.equal(formatScheduleChile('2027-01-15T09:30:00-03:00'), '15/01/2027 09:30 (hora de Chile)');
  for (const input of ['2027-06-15T13:30', 'invalid', new Date('invalid'), null, 0]) rejects(() => formatScheduleChile(input), 'date');
});

test('schedule parsing and formatting do not depend on the caller default time zone', () => {
  const outputs = [];
  for (const zone of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
    const script = `require('luxon').Settings.defaultZone=${JSON.stringify(zone)};const h=require(${JSON.stringify(filename)});const d=h.parseSchedule('2027-06-15T09:30',new Date('2027-01-01T00:00:00Z'));console.log(JSON.stringify([d.toISOString(),h.formatScheduleChile(d)]));`;
    const result = spawnSync(process.execPath, ['-e', script], { cwd: path.resolve(__dirname, '../..'), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    outputs.push(result.stdout.trim());
  }
  assert.equal(new Set(outputs).size, 1);
  assert.match(outputs[0], /2027-06-15T13:30:00.000Z/);
});

test('renders the existing branded email, escaped content and exact plain-text line breaks', () => {
  const { renderNewsletter } = helpers();
  const payload = { ...content(), subject: 'Un asunto <seguro>', headline: '<img src=x onerror=alert(1)>',
    body: '<script>alert(1)</script>\nSegunda & linea.\n\nOtro $& parrafo.',
    previewText: '<svg onload=alert(2)>', ctaLabel: '"><img src=x onerror=alert(3)>', ctaUrl: '/catalogo?a=1&b=2' };
  const rendered = renderNewsletter(payload, { unsubscribeUrl: UNSUBSCRIBE });
  assert.deepEqual(Object.keys(rendered), ['html', 'text', 'attachments']);
  assert.match(rendered.html, /src="cid:bloomskin-logo@bloomskin.cl"/);
  assert.match(rendered.html, /width="80" height="80"/);
  assert.match(rendered.html, /Hola clienta,/);
  assert.match(rendered.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(rendered.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;<br>Segunda &amp; linea\.<br><br>Otro \$&amp; parrafo\./);
  assert.match(rendered.html, /&lt;svg onload=alert\(2\)&gt;/);
  assert.match(rendered.html, /href="https:\/\/bloomskin.cl\/catalogo\?a=1&amp;b=2"/);
  assert.match(rendered.html, /&quot;&gt;&lt;img src=x onerror=alert\(3\)&gt;/);
  assert.doesNotMatch(rendered.html, /<script|<svg|src=x onerror=alert\(1\)>/);
  assert.ok(rendered.text.includes(payload.body));
  assert.ok(rendered.text.includes(UNSUBSCRIBE));
  assert.ok(rendered.html.includes(`href="${UNSUBSCRIBE}"`));
  assert.ok(rendered.html.indexOf(`href="${UNSUBSCRIBE}"`) < rendered.html.indexOf('</body>'));
});

test('keeps the existing inline PNG attachment with a readable real asset', () => {
  const rendered = helpers().renderNewsletter(content(), { unsubscribeUrl: UNSUBSCRIBE });
  assert.equal(rendered.attachments.length, 1);
  const logo = rendered.attachments[0];
  assert.equal(logo.cid, 'bloomskin-logo@bloomskin.cl');
  assert.equal(logo.contentType, 'image/png');
  assert.equal(logo.contentDisposition, 'inline');
  assert.deepEqual(fs.readFileSync(logo.path).subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.doesNotMatch(rendered.html, /<img[^>]+https?:/);
});

test('requires the precise same-origin unsubscribe path and one lowercase 64-hex token', () => {
  const { renderNewsletter } = helpers();
  const wrong = [undefined, '', '#preview', `https://evil.invalid/api/mensajes/newsletter/unsubscribe?token=${TOKEN}`,
    `${BASE}/catalogo?token=${TOKEN}`, `${UNSUBSCRIBE}#fragment`, `${UNSUBSCRIBE}&extra=1`, `${UNSUBSCRIBE}&token=${TOKEN}`,
    `${BASE}/api/mensajes/newsletter/unsubscribe?token=${'a'.repeat(43)}`,
    `${BASE}/api/mensajes/newsletter/unsubscribe?token=${'a'.repeat(63)}`,
    `${BASE}/api/mensajes/newsletter/unsubscribe?token=${'g'.repeat(64)}`,
    `${BASE}/api/mensajes/newsletter/unsubscribe?token=${'A'.repeat(64)}`,
    `${BASE}/api/mensajes/newsletter/unsubscribe?token=${TOKEN}%0a`,
    `${BASE}/api/mensajes/newsletter/unsubscribe/?token=${TOKEN}`];
  for (const unsubscribeUrl of wrong) rejects(() => renderNewsletter(content(), { unsubscribeUrl }), 'unsubscribeUrl');
  const result = renderNewsletter(content(), { unsubscribeUrl: `/api/mensajes/newsletter/unsubscribe?token=${TOKEN}` });
  assert.ok(result.html.includes(`href="${UNSUBSCRIBE}"`));
});

test('draft/test previews need no unsubscribe token or SMTP and still use CID attachments', t => {
  const mail = require('./mail');
  const nodemailer = require('nodemailer');
  t.mock.method(nodemailer, 'createTransport', () => { throw new Error('SMTP must not be initialized'); });
  t.mock.method(mail, 'sendMessage', () => { throw new Error('Messages must not be sent'); });
  const { renderNewsletter } = helpers();
  const empty = renderNewsletter({}, { preview: true });
  assert.match(empty.html, /href="#newsletter-preview-unsubscribe"/);
  assert.match(empty.html, /src="cid:bloomskin-logo@bloomskin.cl"/);
  assert.equal(empty.attachments.length, 1);
  const invalid = renderNewsletter(content(), { preview: true, unsubscribeUrl: 'javascript:alert(1)' });
  assert.doesNotMatch(invalid.html, /javascript:/);
  assert.match(invalid.text, /vista previa/);
  const liveToken = renderNewsletter(content(), { preview: true, unsubscribeUrl: UNSUBSCRIBE });
  assert.ok(!liveToken.html.includes(TOKEN));
  assert.ok(!liveToken.text.includes(TOKEN));
  rejects(() => renderNewsletter({}, { preview: 'false' }), 'preview');
  rejects(() => renderNewsletter(content(), { preview: true, browserPreview: 'false' }), 'browserPreview');
  rejects(() => renderNewsletter({ ...content(), ctaUrl: 'javascript:alert(1)' }, { preview: true }), 'ctaUrl');
});

test('browser preview alone replaces only the owned logo CID with the public store PNG', () => {
  const { renderNewsletter } = helpers();
  const browser = renderNewsletter({ ...content(), body: 'Literal cid:bloomskin-logo@bloomskin.cl' }, { preview: true, browserPreview: true });
  assert.match(browser.html, /src="https:\/\/bloomskin.cl\/brand\/bloomskin-logo.png"/);
  assert.match(browser.html, /Literal cid:bloomskin-logo@bloomskin.cl/);
  assert.deepEqual(browser.attachments, []);
  assert.match(renderNewsletter(content(), { preview: true }).html, /src="cid:bloomskin-logo@bloomskin.cl"/);
});

test('optional CTA uses a storefront label rather than the transactional order fallback', () => {
  const { renderNewsletter } = helpers();
  const result = renderNewsletter({ ...content(), ctaLabel: '' }, { unsubscribeUrl: UNSUBSCRIBE });
  assert.match(result.html, />Visitar Bloomskin<\/a>/);
  assert.doesNotMatch(result.html, />Ver pedido<\/a>/);
  const noCTA = renderNewsletter({ ...content(), ctaUrl: '' }, { unsubscribeUrl: UNSUBSCRIBE });
  assert.doesNotMatch(noCTA.html, /href="https:\/\/bloomskin.cl\/catalogo"/);
});

test('maximum escaped content stays below the rendered HTML limit', () => {
  const rendered = helpers().renderNewsletter({ ...content(), body: '"'.repeat(12000) }, { unsubscribeUrl: UNSUBSCRIBE });
  assert.ok(Buffer.byteLength(rendered.html, 'utf8') < 100 * 1024);
  assert.match(rendered.html, /&quot;/);
});

test('the public confirmation page is standalone and changes nothing on GET', () => {
  const html = helpers().subscriptionPage({ token: TOKEN, state: 'confirm' });
  assert.match(html, /^<!doctype html><html lang="es">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /src="https:\/\/bloomskin.cl\/brand\/bloomskin-logo.png"/);
  assert.match(html, /<form method="post" action="\/api\/mensajes\/newsletter\/unsubscribe">/);
  assert.match(html, new RegExp(`<input type="hidden" name="token" value="${TOKEN}">`));
  assert.match(html, /Abrir este enlace no cambia tu suscripci\u00f3n/);
  assert.match(html, /href="https:\/\/bloomskin.cl\/"/);
  assert.doesNotMatch(html, /<script|onload=|onclick=|<iframe|http-equiv=|<form[^>]+method="get"|analytics|googletag|cid:/i);
  assert.match(html, /<\/body><\/html>$/);
});

test('done, invalid and malicious-token pages never include a submission form or token echo', () => {
  const { subscriptionPage } = helpers();
  const done = subscriptionPage({ token: TOKEN, state: 'done' });
  assert.match(done, /Tu baja est\u00e1 lista/);
  assert.doesNotMatch(done, /<form/);
  for (const token of [undefined, null, [], 'a'.repeat(43), 'A'.repeat(64), '"><script>alert(1)</script>', TOKEN + '\n']) {
    for (const state of ['confirm', 'done', 'invalid']) {
      const html = subscriptionPage({ token, state });
      assert.match(html, /Enlace no v\u00e1lido/);
      assert.doesNotMatch(html, /<form|<script|name="token"/);
    }
  }
  assert.doesNotMatch(subscriptionPage({ token: TOKEN, state: 'invalid' }), /<form/);
  assert.doesNotMatch(subscriptionPage({ token: TOKEN, state: 'https://evil.invalid' }), /<form|evil.invalid/);
});

test('pure helpers do not import DB, settings writers, jobs, or transport factories', () => {
  const dependencies = [];
  const module = { exports: {} };
  const fakeMail = { escapeHtml: require('./mail').escapeHtml, messageOptions: require('./mail').messageOptions };
  new Function('require', 'module', 'exports', source)(name => {
    dependencies.push(name);
    if (name === './mail') return fakeMail;
    if (name === './publicUrl') return { storeBaseUrl: () => BASE };
    return localRequire(name);
  }, module, module.exports);
  assert.deepEqual(dependencies, ['luxon', 'node:net', './publicUrl', './mail']);
  assert.ok(module.exports.renderNewsletter(content(), { preview: true }).html);
});
