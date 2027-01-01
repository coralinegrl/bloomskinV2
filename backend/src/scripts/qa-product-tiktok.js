// All writes target a new QA database. No external media, payments, orders or email.
require('dotenv').config();
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os');
const crypto = require('node:crypto');
let qa, master, server;

async function run() {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'bloomskin-tiktok-qa-'));
  process.env.UPLOADS_DIR = path.join(scratch, 'uploads');
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.SMTP_HOST = ''; process.env.FLOW_ENABLED = 'false';
  const fixture = await require('./lib/qaDatabase').createQaDatabase();
  ({ qa, master } = fixture);
  const { sql } = fixture;
  assert.match((await qa.request().query('SELECT DB_NAME() AS name')).recordset[0].name, /^bloomskin_qa_\d+$/);
  require('../config/db').getPool = async () => qa;
  await qa.request().query(`ALTER TABLE dbo.productos DROP COLUMN tiktok_url;
    INSERT INTO productos(marca,nombre,precio_usd,precio_clp,stock) VALUES('QA','Producto antiguo QA',0,10000,4);
    INSERT INTO usuarios(nombre,email,password_hash) VALUES('QA','qa@example.invalid','not-a-login');`);
  const before = (await qa.request().query('SELECT * FROM productos ORDER BY id')).recordset;
  const migrate = require('./migrate-product-tiktok').migrateProductTikTok;
  const result = await migrate(qa, { backupDir: path.join(scratch, 'backups') });
  assert.equal(result.changed, true); assert.equal(result.products, before.length);
  assert.equal((await migrate(qa, { backupDir: path.join(scratch, 'backups') })).changed, false);
  const after = (await qa.request().query('SELECT * FROM productos ORDER BY id')).recordset;
  assert.deepEqual(after.map(({ tiktok_url, ...row }) => row), before); assert.equal(after[0].tiktok_url, null);
  const express = require('express'), app = express(); app.use(express.json());
  const pedidos = require('../routes/pedidos');
  await require('../lib/checkoutAccess').ensureCheckoutSchema(qa); await pedidos.ensurePedidosSchema(qa);
  await require('../lib/managementSchema').ensureManagementSchema(qa);
  app.use('/api/productos', require('../routes/productos'));
  server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/productos`;
  const jwt = require('jsonwebtoken');
  const adminId = (await qa.request().query('SELECT TOP 1 id FROM usuarios ORDER BY id')).recordset[0].id;
  const admin = jwt.sign({ id: adminId, tipo: 'admin' }, process.env.JWT_SECRET);
  const client = jwt.sign({ id: 1, tipo: 'cliente' }, process.env.JWT_SECRET);
  async function api(route = '', body, token = admin, method = body ? 'POST' : 'GET') {
    const response = await fetch(base + route, { method, headers: {
      ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}),
    }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  }
  const valid = 'https://www.tiktok.com/@bloomskin_qa/video/9999999999999999999';
  const data = { nombre: 'Producto ficticio TikTok', marca: 'QA', categoria: 'Serums', precio_clp: 10000, stock: 4, imagen_url: '/catalogo/qa.png', publication_status: 'published' };
  assert.equal((await api('', data, null)).status, 401);
  assert.equal((await api('', data, client)).status, 403);
  const legacy = await api('', data); assert.equal(legacy.status, 201); assert.equal(legacy.data.tiktok_url, null);
  const created = await api('', { ...data, tiktok_url: valid + '?share=1#test' });
  assert.equal(created.status, 201, JSON.stringify(created.data)); assert.equal(created.data.tiktok_url, valid);
  const id = created.data.id;
  assert.equal((await api('/' + id, null, null)).data.tiktok_url, valid);
  assert.equal((await api('', null, null)).data.find(row => row.id === id).tiktok_url, valid);
  assert.equal((await api('/admin')).data.find(row => row.id === id).tiktok_url, valid);
  const omitted = await api('/' + id, { ...data, nombre: 'Nombre editado QA' }, admin, 'PUT');
  assert.equal(omitted.status, 200); assert.equal(omitted.data.tiktok_url, valid);
  const editUrl = valid.replace('9999999999999999999', '9999999999999999998');
  assert.equal((await api('/' + id, { ...data, tiktok_url: editUrl }, admin, 'PUT')).data.tiktok_url, editUrl);
  for (const invalid of ['https://vm.tiktok.com/QA/', 'https://www.tiktok.com.evil.test/@a/video/9999999999999999999', 'javascript:alert(1)', 'https://www.tiktok.com:443/@a/video/9999999999999999999', 'https://www.tiktok.com/@a/../@a/video/9999999999999999999', '<iframe src=x></iframe>']) {
    assert.equal((await api('', { ...data, tiktok_url: invalid })).status, 400);
    assert.equal((await api('/' + id, { ...data, tiktok_url: invalid }, admin, 'PUT')).status, 400);
    assert.equal((await api('/' + id, null, null)).data.tiktok_url, editUrl, 'Invalid update must not overwrite a saved URL');
  }
  for (const clear of ['', null]) {
    const cleared = await api('/' + id, { ...data, tiktok_url: clear }, admin, 'PUT');
    assert.equal(cleared.status, 200); assert.equal(cleared.data.tiktok_url, null);
    assert.equal((await qa.request().input('id', sql.Int, id).query('SELECT tiktok_url FROM productos WHERE id=@id')).recordset[0].tiktok_url, null);
    if (clear === '') await api('/' + id, { ...data, tiktok_url: editUrl }, admin, 'PUT');
  }
  const draft = await api('', { ...data, publication_status: 'draft', tiktok_url: valid });
  assert.equal(draft.status, 201);
  assert(!(await api('', null, null)).data.some(row => row.id === draft.data.id));
  console.log('PASS: SQL migration backup/idempotence/legacy data, admin permissions, create/read/edit, omission preservation, explicit clearing, invalid URL rejection and draft exclusion.');
  console.log('QA database retained:', fixture.name, '| Production products untouched; no external video request.');
}

run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await qa?.close(); await master?.close(); await require('../config/db').sql.close();
});
