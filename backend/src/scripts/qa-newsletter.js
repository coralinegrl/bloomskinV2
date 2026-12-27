// Real SQL and HTTP checks, confined to a new QA database with a fake SMTP transport.
require('dotenv').config();
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
let qa, master, server;

async function run() {
  const fixture = await require('./lib/qaDatabase').createQaDatabase();
  ({ qa, master } = fixture);
  const { sql } = fixture;
  assert.match(fixture.name, /^bloomskin_qa_\d+$/);
  require('../config/db').getPool = async () => qa;
  process.env.STORE_BASE_URL = 'https://bloomskin.cl';
  process.env.SMTP_FROM = 'qa@example.invalid';
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  const sent = [];
  let failNext = null;
  const transport = { async sendMail(message) {
    assert.match(message.to, /^qa-[a-z]+@example\.invalid$/);
    assert(!message.bcc && !message.cc, 'Recipients must be private');
    if (failNext) { const error = failNext; failNext = null; throw error; }
    sent.push(message);
    return { accepted: [message.to], rejected: [] };
  } };
  require('../lib/mail').createMailer = () => transport;
  const service = require('../lib/newsletter');
  const content = require('../lib/newsletterContent');
  await service.ensureNewsletterSchema(qa);
  await service.ensureNewsletterSchema(qa);
  assert.equal((await service.state()).welcome.enabled, false);
  await qa.request().query("INSERT INTO usuarios(nombre,email,password_hash) VALUES('QA','qa-admin@example.invalid','not-a-login')");
  const adminId = (await qa.request().query('SELECT TOP 1 id FROM usuarios')).recordset[0].id;
  const jwt = require('jsonwebtoken');
  const admin = jwt.sign({ id: adminId, tipo: 'admin' }, process.env.JWT_SECRET);
  const client = jwt.sign({ id: 1, tipo: 'cliente' }, process.env.JWT_SECRET);
  const express = require('express');
  const app = express();
  app.use(express.json()); app.use(express.urlencoded({ extended: false }));
  app.use('/api/mensajes', require('../routes/mensajes'));
  server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/mensajes`;
  async function api(path, body, token = admin, method = body ? 'POST' : 'GET') {
    const response = await fetch(base + path, { method, headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  }
  const privateRoutes = [
    ['GET', '/newsletter/state'], ['GET', '/newsletter/campaigns'], ['POST', '/newsletter/campaigns'],
    ['PUT', '/newsletter/campaigns/1'], ['POST', '/newsletter/campaigns/1/schedule'],
    ['POST', '/newsletter/campaigns/1/cancel'], ['POST', '/newsletter/campaigns/1/retry'],
    ['GET', '/newsletter/campaigns/1/deliveries'], ['PUT', '/newsletter/welcome'],
    ['POST', '/newsletter/preview'], ['POST', '/newsletter/test'], ['POST', '/newsletter/enviar'],
    ['GET', '/suscriptores'],
  ];
  for (const [method, route] of privateRoutes) {
    assert.equal((await api(route, method === 'GET' ? null : {}, null, method)).status, 401, route);
    assert.equal((await api(route, method === 'GET' ? null : {}, client, method)).status, 403, route);
  }
  assert.equal((await api('/newsletter/enviar', {})).status, 410);
  assert.equal((await api('/suscribir', { email: 'bad' }, null)).status, 400);
  await service.subscribe('qa-old@example.invalid');
  let state = await service.state();
  assert.equal(state.welcome.stats.total, 0);
  await service.saveWelcome({ enabled: true, content: content.defaultWelcome, revision: state.welcome.revision }, adminId);
  await service.subscribe('QA-OLD@example.invalid');
  assert.equal((await service.state()).welcome.stats.total, 0, 'No historical welcome backfill');
  await Promise.all([service.subscribe('qa-new@example.invalid'), service.subscribe('qa-new@example.invalid')]);
  assert.equal((await service.state()).welcome.stats.pending, 1, 'Concurrent signup queues one welcome');
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  assert.equal(sent.length, 1);
  assert(sent[0].html.includes('cid:bloomskin-logo@bloomskin.cl'));
  assert(sent[0].attachments.length > 0);
  const token = new URL(sent[0].headers['List-Unsubscribe'].slice(1, -1)).searchParams.get('token');
  const confirm = await fetch(base + '/newsletter/unsubscribe?token=' + token);
  assert.equal(confirm.status, 200);
  assert((await confirm.text()).includes('Confirmar baja'));
  assert.equal((await qa.request().query("SELECT activo FROM suscriptores WHERE email='qa-new@example.invalid'")).recordset[0].activo, true);
  const optedOut = await fetch(base + '/newsletter/unsubscribe', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
  assert((await optedOut.text()).includes('Tu baja est\u00e1 lista'));
  assert.equal((await qa.request().query("SELECT activo FROM suscriptores WHERE email='qa-new@example.invalid'")).recordset[0].activo, false);
  await service.subscribe('qa-second@example.invalid');
  state = await service.state();
  await service.saveWelcome({ enabled: false, content: state.welcome.content, revision: state.welcome.revision }, adminId);
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  assert.equal(sent.length, 1, 'Pausing welcome cancels pending welcome');

  const data = { ...content.defaultWelcome, subject: 'Campana QA' };
  const requestId = crypto.randomUUID();
  let campaign = (await service.createCampaign({ request_id: requestId, content: data }, adminId)).campaign;
  assert.equal((await service.createCampaign({ request_id: requestId, content: data }, adminId)).campaign.id, campaign.id);
  assert.equal((await api(`/newsletter/campaigns/${campaign.id}/schedule`, { revision: campaign.revision, send_now: true })).status, 400);
  assert.equal((await api(`/newsletter/campaigns/${campaign.id}/schedule`, { revision: campaign.revision, approved: true, local_datetime: 'bad' })).status, 400);
  const local = require('luxon').DateTime.now().setZone('America/Santiago').plus({ days: 2 }).toFormat("yyyy-MM-dd'T'HH:mm");
  campaign = (await service.scheduleCampaign(campaign.id, { revision: campaign.revision, approved: true, local_datetime: local }, adminId)).campaign;
  assert.equal(campaign.scheduled_at.toISOString(), content.parseSchedule(local).toISOString());
  assert.equal((await api(`/newsletter/campaigns/${campaign.id}`, { revision: campaign.revision - 1, content: data }, admin, 'PUT')).status, 409);
  campaign = (await service.updateCampaign(campaign.id, { revision: campaign.revision, content: data })).campaign;
  assert.equal(campaign.status, 'draft'); assert.equal(campaign.scheduled_at, null);
  campaign = (await service.scheduleCampaign(campaign.id, { revision: campaign.revision, approved: true, send_now: true }, adminId)).campaign;
  await service.runNewsletterQueue({ pool: qa, mailer: transport, limit: 1 });
  campaign = (await service.list()).campaigns.find(row => row.id === campaign.id);
  assert.equal(campaign.total, 2, 'Opted-out subscriber excluded from campaign');
  assert.equal(campaign.sent, 1); assert.equal(campaign.pending, 1);
  await service.cancelCampaign(campaign.id, { revision: campaign.revision });
  const beforeCancel = sent.length;
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  assert.equal(sent.length, beforeCancel, 'Cancelled pending mail is not sent');

  async function start() {
    const draft = (await service.createCampaign({ request_id: crypto.randomUUID(), content: data }, adminId)).campaign;
    return (await service.scheduleCampaign(draft.id, { revision: draft.revision, approved: true, send_now: true }, adminId)).campaign;
  }
  campaign = await start();
  failNext = Object.assign(new Error('simulated'), { code: 'ETIMEDOUT', command: 'DATA' });
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  campaign = (await service.list()).campaigns.find(row => row.id === campaign.id);
  assert.equal(campaign.status, 'completed_with_errors'); assert.equal(campaign.uncertain, 1);
  const beforeRetry = sent.length;
  await service.retryCampaign(campaign.id, { revision: campaign.revision });
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  assert.equal(sent.length, beforeRetry, 'Ambiguous SMTP delivery must never be replayed');
  campaign = await start();
  failNext = Object.assign(new Error('simulated'), { code: 'ECONNRESET', command: 'CONN' });
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  let current = (await service.list()).campaigns.find(row => row.id === campaign.id);
  assert.equal(current.pending, 1); assert.equal(current.sent, 1);
  await qa.request().input('id', sql.Int, campaign.id).query("UPDATE newsletter_deliveries SET due_at=DATEADD(MINUTE,-1,SYSUTCDATETIME()) WHERE campaign_id=@id AND status='pending'");
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  current = (await service.list()).campaigns.find(row => row.id === campaign.id);
  assert.equal(current.status, 'sent'); assert.equal(current.sent, 2);
  campaign = await start();
  failNext = Object.assign(new Error('simulated'), { code: 'EENVELOPE', command: 'RCPT TO', responseCode: 550 });
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  current = (await service.list()).campaigns.find(row => row.id === campaign.id);
  assert.equal(current.failed, 1);
  await service.retryCampaign(campaign.id, { revision: current.revision });
  await service.runNewsletterQueue({ pool: qa, mailer: transport });
  assert.equal((await service.list()).campaigns.find(row => row.id === campaign.id).sent, 2);
  const oneClick = await fetch(base + '/newsletter/unsubscribe?token=' + token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  assert.deepEqual(await oneClick.json(), { ok: true });
  const preview = await api('/newsletter/preview', { content: data });
  assert.equal(preview.status, 200); assert(preview.data.html.includes('https://bloomskin.cl/brand/bloomskin-logo.png'));
  const beforeTest = sent.length;
  assert.equal((await api('/newsletter/test', { email: 'qa-test@example.invalid', content: data })).status, 200);
  assert.equal(sent.length, beforeTest + 1);
  assert.equal((await service.state()).welcome.enabled, false);
  console.log('PASS: isolated SQL schema, admin authorization, draft approval/revisions, Chile schedule, welcome once, cancellation, opt-out, safe retry, ambiguous delivery suppression, preview and fake email.');
  console.log('QA database retained:', fixture.name, '| No real email sent; production data untouched.');
}

run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await qa?.close(); await master?.close();
  await require('../config/db').sql.close();
});
