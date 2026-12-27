const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const validator = require('validator');

const TOKEN = 'ab'.repeat(32);
const BASE = 'https://bloomskin.cl';
const plain = value => JSON.parse(JSON.stringify(value));

function evaluate(filename, dependencies) {
  const module = { exports: {} };
  const run = vm.runInNewContext(`(function(require,module){${fs.readFileSync(filename, 'utf8')}\n})`, {
    Date, Buffer, URL, console: { error() {} }, process: { env: { SMTP_FROM: 'no-send@example.invalid' } },
  }, { filename });
  run(name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected real dependency: ${name}`);
    return dependencies[name];
  }, module);
  return module.exports;
}

function workerFixture({ deliveries = 1, smtpError, renderError, result, eligible = true, ackFailure = false, sendHook } = {}) {
  const state = { calls: [], sent: [], statuses: [], commits: 0, rollbacks: 0, uuid: 0, claims: 0 };
  const queue = Array.from({ length: deliveries }, (_, i) => ({
    id: i + 1, email: `reader${i}@example.com`, attempts: 1, unsubscribe_token: TOKEN,
    message_key: `message-${i}`, content_json: '{"subject":"Newsletter"}',
  }));
  class Transaction {
    async begin() {}
    async commit() { state.commits++; }
    async rollback() { state.rollbacks++; }
  }
  class Request {
    constructor() { this.values = {}; }
    input(name, _type, value) { this.values[name] = value; return this; }
    async query(text) {
      const values = { ...this.values };
      state.calls.push({ text, values });
      if (text.includes('SELECT TOP 3 id FROM newsletter_campaigns')) return { recordset: [] };
      if (text.includes('WITH next_delivery AS')) {
        state.claims++;
        return { recordset: queue.length ? [queue.shift()] : [] };
      }
      if (text.includes('SELECT d.email,COALESCE')) {
        return { recordset: eligible ? [{ email: 'reader@example.com', content_json: '{"subject":"Newsletter"}' }] : [] };
      }
      if (text.includes('sent_at=CASE') && ackFailure) { ackFailure = false; throw new Error('Mock acknowledgement failed'); }
      if (values.status) state.statuses.push({ status: values.status, error: values.error });
      if (text.includes("error_code='NO_LONGER_ELIGIBLE'")) state.statuses.push({ status: 'cancelled' });
      return { recordset: [] };
    }
  }
  const pool = { request: () => new Request() };
  const mailer = { async sendMail(message) {
    state.sent.push(message);
    if (sendHook) return sendHook(message);
    if (smtpError) throw smtpError;
    return result || { accepted: [message.to], rejected: [] };
  } };
  const content = {
    sanitizeContent: value => value,
    renderNewsletter() {
      if (renderError) throw Object.assign(new Error('Invalid local template'), { code: 'INVALID_NEWSLETTER' });
      return { html: '<p>Newsletter</p>', text: 'Newsletter', attachments: [] };
    },
  };
  const api = evaluate(path.join(__dirname, 'newsletter.js'), {
    'node:crypto': { randomUUID: () => `claim-${++state.uuid}` },
    '../config/db': { getPool: async () => pool, sql: { Transaction, Request, ISOLATION_LEVEL: { SERIALIZABLE: 4 },
      NVarChar: () => 'nvarchar', MAX: 'max', Int: 'int', Bit: 'bit', DateTime2: 'datetime2' } },
    './mail': { createMailer: () => mailer, storeBaseUrl: () => BASE }, './newsletterContent': content, validator,
  });
  return { api, state, pool, mailer };
}

test('failureState retries only safe connection failures, with a bounded attempt count', () => {
  const { api } = workerFixture();
  assert.equal(api.failureState({ command: 'CONN', code: 'ETIMEDOUT' }, 1).status, 'pending');
  assert.equal(api.failureState({ command: 'CONN', code: 'ETIMEDOUT' }, 3).status, 'failed');
  for (const command of ['EHLO', 'HELO', 'AUTH', 'MAIL FROM', 'RCPT TO']) {
    assert.equal(api.failureState({ command }, 1).status, 'failed');
  }
  assert.equal(api.failureState({ command: 'DATA', responseCode: 550 }, 1).status, 'failed');
});

test('failureState never automatically retries an uncertain SMTP outcome or leaks raw error text', () => {
  const { api } = workerFixture();
  for (const error of [undefined, {}, { command: 'DATA' }, { command: 'DOT', responseCode: 250 }]) {
    assert.equal(api.failureState(error, 1).status, 'uncertain');
  }
  const failure = api.failureState({ code: '<bad>\r\n'.repeat(100), message: 'private detail' }, 1);
  assert.match(failure.code, /^[A-Z0-9_-]{0,80}$/i);
  assert.ok(!JSON.stringify(failure).includes('private detail'));
});

test('email uses validator, normalizes case, rejects header injection, and enforces the DB limit', () => {
  const { api, state } = workerFixture();
  assert.equal(api.email('  Reader+List@EXAMPLE.COM '), 'reader+list@example.com');
  const maximum = `${'a'.repeat(64)}@${'b'.repeat(60)}.${'c'.repeat(20)}.com`;
  assert.equal(maximum.length, 150);
  assert.equal(api.email(maximum), maximum);
  for (const value of ['', null, {}, 'invalid', 'reader@localhost', 'reader@example.com\r\nBcc:other@example.com', '\u00e9@example.com', maximum + 'a']) {
    assert.throws(() => api.email(value), error => error.status === 400);
  }
  assert.equal(state.calls.length, 0);
});

test('worker sends once per claimed recipient with private addressing and one-click unsubscribe headers', async () => {
  const f = workerFixture();
  await f.api.runNewsletterQueue();
  assert.equal(f.state.sent.length, 1);
  const message = f.state.sent[0];
  assert.equal(message.to, 'reader@example.com');
  assert.equal(message.bcc, undefined);
  assert.equal(message.headers['List-Unsubscribe'], `<${BASE}/api/mensajes/newsletter/unsubscribe?token=${TOKEN}>`);
  assert.equal(message.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.equal(message.messageId, '<bloomskin-newsletter-message-0@bloomskin.cl>');
  assert.equal(f.state.statuses[0].status, 'sent');
  const claim = f.state.calls.find(call => call.text.includes('WITH next_delivery AS'));
  assert.match(claim.text, /UPDLOCK/);
  assert.match(claim.text, /UPDATE next_delivery/);
  assert.match(claim.text, /OUTPUT INSERTED\.\*/);
  await f.api.runNewsletterQueue();
  assert.equal(f.state.sent.length, 1, 'A completed claim must not send again');
});

test('worker caps a batch at ten and cancels recipients that are no longer eligible', async () => {
  const capped = workerFixture({ deliveries: 15 });
  await capped.api.runNewsletterQueue({ limit: 100 });
  assert.equal(capped.state.sent.length, 10);
  const cancelled = workerFixture({ eligible: false });
  await cancelled.api.runNewsletterQueue();
  assert.equal(cancelled.state.sent.length, 0);
  assert.equal(cancelled.state.statuses[0].status, 'cancelled');
  const check = cancelled.state.calls.find(call => call.text.includes('SELECT d.email,COALESCE'));
  assert.match(check.text, /s\.activo=1/);
  assert.match(check.text, /welcome_enabled=1/);
});

test('local render failure is failed, not uncertain, and never calls SMTP', async () => {
  const f = workerFixture({ renderError: true });
  await f.api.runNewsletterQueue();
  assert.equal(f.state.sent.length, 0);
  assert.equal(f.state.statuses[0].status, 'failed');
  assert.equal(f.state.statuses[0].error, 'INVALID_RECIPIENT_OR_CONTENT');
});

test('worker distinguishes safe connection retry, uncertain DATA, rejected SMTP, and lost DB acknowledgement', async () => {
  for (const [options, expected, code] of [
    [{ smtpError: { command: 'CONN', code: 'ETIMEDOUT' } }, 'pending', 'ETIMEDOUT'],
    [{ smtpError: { command: 'DATA', code: 'ECONNRESET' } }, 'uncertain', 'ECONNRESET'],
    [{ result: { accepted: [], rejected: ['reader@example.com'] } }, 'failed', undefined],
    [{ ackFailure: true }, 'uncertain', 'ACK_NOT_SAVED'],
  ]) {
    const f = workerFixture(options);
    await f.api.runNewsletterQueue();
    assert.equal(f.state.statuses[0].status, expected);
    if (code) assert.equal(f.state.statuses[0].error, code);
    assert.equal(f.state.sent.length, 1);
  }
});

test('worker prevents concurrent runs in the same process and releases its running guard', async () => {
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const f = workerFixture({ sendHook: () => waiting });
  const first = f.api.runNewsletterQueue();
  for (let i = 0; i < 30 && !f.state.sent.length; i++) await Promise.resolve();
  assert.equal(f.state.sent.length, 1);
  const queries = f.state.calls.length;
  await f.api.runNewsletterQueue();
  assert.equal(f.state.calls.length, queries);
  release({ accepted: ['reader@example.com'] });
  await first;
  await f.api.runNewsletterQueue();
  assert.ok(f.state.calls.length > queries);
  assert.equal(f.state.sent.length, 1);
});

test('newsletter routes keep only unsubscribe public and leave all campaign operations behind admin auth', () => {
  const auth = () => {};
  const pages = [];
  const router = evaluate(path.resolve(__dirname, '../routes/newsletter.js'), {
    express: require('express'), 'express-rate-limit': { rateLimit: () => (_req, _res, next) => next() },
    '../middleware/auth': { requireAdminAuth: auth }, '../lib/newsletter': {},
    '../lib/newsletterContent': { subscriptionPage: input => { pages.push(input); return '<!doctype html>'; } },
  });
  let guarded = false;
  for (const layer of router.stack) {
    if (layer.handle === auth) guarded = true;
    if (!layer.route) continue;
    assert.equal(guarded, layer.route.path !== '/unsubscribe', `Unexpected auth boundary for ${layer.route.path}`);
  }
  const get = router.stack.find(layer => layer.route?.path === '/unsubscribe' && layer.route.methods.get).route;
  const headers = {};
  const res = { set(key, value) { headers[key] = value; return this; }, type() { return this; }, send() { return this; } };
  get.stack[0].handle({ query: { token: TOKEN } }, res);
  assert.deepEqual(plain(pages[0]), { token: TOKEN, state: 'confirm' });
  assert.equal(headers['Referrer-Policy'], 'no-referrer');
  assert.match(headers['Content-Security-Policy'], /form-action 'self'/);
  get.stack[0].handle({ query: { token: '<script>' } }, res);
  assert.equal(pages[1].state, 'invalid');
});
