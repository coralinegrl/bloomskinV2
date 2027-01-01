const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { sanitizeTikTokUrl, hydrateTikTokUrl } = require('./productTikTok');
const { sanitizeProduct } = require('./catalog');

const ID = '7454123456789012345';
const URL_VALUE = `https://www.tiktok.com/@bloom.skin_cl/video/${ID}`;
const product = () => ({
  id: 7, marca: 'Bloomskin', nombre: 'Producto QA', categoria: 'Serums', imagen_url: '/catalogo/qa.png',
  precio_clp: 9990, stock: 2, publication_status: 'published', usa_tonos: false, tonos_json: '[]',
});
const plain = value => JSON.parse(JSON.stringify(value));

function invalid(value) {
  assert.throws(() => sanitizeTikTokUrl(value), error => error.code === 'INVALID_TIKTOK' && error.status === 400,
    `Expected rejection: ${String(value)}`);
}

test('accepts only nullable strings and returns canonical video URLs without tracking', () => {
  for (const empty of [null, undefined, '']) assert.equal(sanitizeTikTokUrl(empty), null);
  assert.equal(sanitizeTikTokUrl(URL_VALUE), URL_VALUE);
  for (const suffix of ['?_r=1&_t=ZM-normal#comments', '#comments', '?is_from_webapp=1', '?', '#']) {
    assert.equal(sanitizeTikTokUrl(URL_VALUE + suffix), URL_VALUE);
  }
  assert.equal(sanitizeTikTokUrl(`HTTPS://WWW.TIKTOK.COM/@User.Name_1/video/${ID}`), `https://www.tiktok.com/@User.Name_1/video/${ID}`);
  for (const value of [0, false, [], {}, new URL(URL_VALUE), new String(URL_VALUE)]) invalid(value);
});

test('checks username bounds and integer IDs without JavaScript Number precision loss', () => {
  for (const username of ['a', 'A.b_C', 'a'.repeat(24)]) {
    assert.equal(sanitizeTikTokUrl(`https://www.tiktok.com/@${username}/video/100000000000000`),
      `https://www.tiktok.com/@${username}/video/100000000000000`);
  }
  assert.equal(sanitizeTikTokUrl('https://www.tiktok.com/@a/video/18446744073709551615'), 'https://www.tiktok.com/@a/video/18446744073709551615');
  for (const username of ['', 'a'.repeat(25), 'a-b', 'a@b', 'a/b', '\u00e1', 'user name']) invalid(`https://www.tiktok.com/@${username}/video/${ID}`);
  for (const id of ['0', '012345678901234', '99999999999999', '1'.repeat(21), '18446744073709551616',
    '99999999999999999999', '7454123456789012345x', '+7454123456789012345', '7.454123456789012345e18']) {
    invalid(`https://www.tiktok.com/@a/video/${id}`);
  }
});

test('rejects short links, spoofed hosts, credentials, and explicit ports including HTTPS defaults', () => {
  const route = `/@a/video/${ID}`;
  for (const authority of ['http://www.tiktok.com', 'https://tiktok.com', 'https://vm.tiktok.com', 'https://vt.tiktok.com',
    'https://m.tiktok.com', 'https://www.tiktok.com.evil.invalid', 'https://evil.tiktok.com', 'https://www.tiktok.com.',
    'https://www.tiktok.com:443', 'https://www.tiktok.com:8443', 'https://www.tiktok.com:',
    'https://user@www.tiktok.com', 'https://user:pass@www.tiktok.com', 'https://www.tiktok.com@evil.invalid',
    'https://www.tiktok.com%2eevil.invalid', '//www.tiktok.com', 'https:/www.tiktok.com']) invalid(authority + route);
  for (const value of ['javascript:alert(1)', 'data:text/html,hello', '/@a/video/' + ID,
    `https://www.tiktok.com/embed/v2/${ID}`, '<iframe src="' + URL_VALUE + '"></iframe>']) invalid(value);
});

test('rejects raw and encoded path tricks before URL normalization', () => {
  for (const route of [`/x/../@a/video/${ID}`, `/./@a/video/${ID}`, `/@a/./video/${ID}`,
    `/@a/video/../video/${ID}`, `/@a/video/${ID}/..`, `/@a/video/${ID}/`, `/@a/VIDEO/${ID}`,
    `/@a//video/${ID}`, `/@a/video/${ID}/extra`, `/%40a/video/${ID}`, `/@a/%76ideo/${ID}`,
    `/@a/video/%37${ID.slice(1)}`, `/%2e%2e/@a/video/${ID}`, `/%252e/@a/video/${ID}`]) invalid('https://www.tiktok.com' + route);
  for (const suffix of ['\\', '\r\n', '\t', '\0', '\u007f', '\u0085', '\u200b', '\u202e', '?x=%0a', '#%252f', '?x=%20', '?x=<script>']) invalid(URL_VALUE + suffix);
  invalid(' ' + URL_VALUE);
  invalid(URL_VALUE + ' ');
  invalid(URL_VALUE.replace('https://', 'https:\\\\'));
});

test('bounds the original input at 500 characters and does not silently truncate', () => {
  const maximum = URL_VALUE + '?x=' + 'a'.repeat(500 - URL_VALUE.length - 3);
  assert.equal(maximum.length, 500);
  assert.equal(sanitizeTikTokUrl(maximum), URL_VALUE);
  invalid(maximum + 'a');
});

test('hydrates legacy or corrupt rows as null and validates catalog imports identically', () => {
  for (const value of [undefined, null, '', {}, 'javascript:alert(1)', 'https://evil.invalid']) assert.equal(hydrateTikTokUrl(value), null);
  assert.equal(hydrateTikTokUrl(URL_VALUE + '?_r=1'), URL_VALUE);
  assert.equal(sanitizeProduct(product()).tiktok_url, null);
  assert.equal(sanitizeProduct({ ...product(), tiktok_url: URL_VALUE + '#comment' }).tiktok_url, URL_VALUE);
  assert.throws(() => sanitizeProduct({ ...product(), tiktok_url: 'https://vm.tiktok.com/short' }), { code: 'INVALID_TIKTOK', status: 400 });
});

function routesFixture(initial = product()) {
  const filename = path.resolve(__dirname, '../routes/productos.js');
  const localRequire = createRequire(filename);
  const state = { row: { ...initial }, calls: [], batches: [], writes: [], poolCalls: 0, transactions: 0 };
  const auth = () => {};
  class Transaction {
    async begin() { state.transactions++; }
    async commit() {}
    async rollback() {}
  }
  class Request {
    constructor() { this.values = {}; this.types = {}; }
    input(name, type, value) { this.values[name] = value; this.types[name] = type; return this; }
    async batch(text) { state.batches.push(text); return {}; }
    async query(text) {
      const values = { ...this.values };
      state.calls.push({ text, values, types: { ...this.types } });
      if (/SELECT DISTINCT marca/.test(text)) return { recordset: [{ marca: 'Bloomskin' }] };
      if (/INSERT INTO productos/.test(text)) state.row = { ...state.row, ...values };
      if (/UPDATE productos SET/.test(text)) {
        const oldUrl = state.row.tiktok_url;
        state.row = { ...state.row, ...values, tiktok_url: values.has_tiktok_url ? values.tiktok_url : oldUrl };
      }
      return { recordset: [state.row] };
    }
  }
  const pool = { request: () => new Request() };
  const multer = () => ({ single: () => (_req, _res, next) => next() });
  multer.diskStorage = () => ({});
  multer.memoryStorage = () => ({});
  multer.MulterError = class extends Error {};
  const dependencies = {
    express: localRequire('express'), fs: { mkdirSync() {} }, path: require('node:path'), multer,
    '../lib/catalog': { sanitizeProduct, readCatalogFile: () => [], writeCatalogFile: rows => state.writes.push(rows) },
    '../config/db': { getPool: async () => { state.poolCalls++; return pool; }, sql: {
      Request, Transaction, Bit: 'Bit', Int: 'Int', Date: 'Date', MAX: 'MAX',
      NVarChar: length => ({ type: 'NVarChar', length }), Decimal: () => 'Decimal',
    } },
    '../middleware/auth': { requireAdminAuth: auth },
    '../lib/variants': localRequire('../lib/variants'),
    '../lib/productAttributes': localRequire('../lib/productAttributes'),
    '../lib/productPublication': localRequire('../lib/productPublication'),
    '../lib/productCommerce': localRequire('../lib/productCommerce'),
    '../lib/productTikTok': { sanitizeTikTokUrl, hydrateTikTokUrl },
  };
  const module = { exports: {} };
  vm.runInNewContext(`(function(require,module){${fs.readFileSync(filename, 'utf8')}\n})`, {
    __dirname: path.dirname(filename), process: { env: {} }, console: { error() {} }, URL,
    fetch() { throw new Error('External fetch is forbidden in product TikTok tests'); },
  }, { filename })(name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency ${name}`);
    return dependencies[name];
  }, module);
  async function invoke(method, routePath, body = {}) {
    const route = module.exports.stack.find(layer => layer.route?.path === routePath && layer.route.methods[method]).route;
    const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(value) { this.body = plain(value); return this; } };
    await route.stack.at(-1).handle({ body, params: { id: '7' }, query: {} }, response);
    return response;
  }
  return { state, invoke, router: module.exports, auth };
}

test('public list/admin/detail hydrate legacy nulls and expose status for the HOME publication guard', async () => {
  for (const route of ['/', '/admin', '/:id']) {
    const f = routesFixture();
    const res = await f.invoke('get', route);
    const row = Array.isArray(res.body) ? res.body[0] : res.body;
    assert.equal(row.tiktok_url, null);
    assert.equal(row.publication_status, 'published');
    if (route === '/') {
      const select = f.state.calls.find(call => call.text.includes('FROM productos'));
      assert.match(select.text, /imagen_url, tiktok_url, publication_status/);
      assert.match(select.text, /activo = 1 AND publication_status = 'published'/);
    }
  }
  const valid = routesFixture({ ...product(), tiktok_url: URL_VALUE + '?_r=1' });
  assert.equal((await valid.invoke('get', '/')).body[0].tiktok_url, URL_VALUE);
  const corrupt = routesFixture({ ...product(), tiktok_url: 'https://evil.invalid' });
  assert.equal((await corrupt.invoke('get', '/')).body[0].tiktok_url, null);
});

test('POST uses a typed 500-character parameter and returns the canonical stored URL', async () => {
  for (const value of [URL_VALUE + '?_r=1#comments', null, '']) {
    const f = routesFixture();
    const res = await f.invoke('post', '/', { ...product(), tiktok_url: value });
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.tiktok_url, value ? URL_VALUE : null);
    const insert = f.state.calls.find(call => /INSERT INTO productos/.test(call.text));
    assert.deepEqual(insert.types.tiktok_url, { type: 'NVarChar', length: 500 });
    assert.equal(insert.values.tiktok_url, value ? URL_VALUE : null);
    assert.match(insert.text, /@tiktok_url/);
    assert.ok(!insert.text.includes(URL_VALUE));
  }
});

test('PUT omission preserves TikTok, explicit null/empty clears, and client presence flags are ignored', async () => {
  const cases = [
    [{ has_tiktok_url: true }, false, URL_VALUE],
    [{ tiktok_url: null }, true, null],
    [{ tiktok_url: '' }, true, null],
    [{ tiktok_url: URL_VALUE + '#comment', has_tiktok_url: false }, true, URL_VALUE],
  ];
  for (const [patch, hasValue, expected] of cases) {
    const f = routesFixture({ ...product(), tiktok_url: URL_VALUE });
    const res = await f.invoke('put', '/:id', { ...product(), ...patch, precio_clp: 10000 });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.tiktok_url, expected);
    const update = f.state.calls.find(call => /UPDATE productos SET/.test(call.text));
    assert.equal(update.values.has_tiktok_url, hasValue);
    assert.deepEqual(update.types.tiktok_url, { type: 'NVarChar', length: 500 });
    assert.match(update.text, /tiktok_url=CASE WHEN @has_tiktok_url=1 THEN @tiktok_url ELSE tiktok_url END/);
    assert.match(update.text, /@expected_stock/);
    assert.match(update.text, /checkout_reservation_items/);
  }
});

test('invalid POST/PUT/import/catalog values return INVALID_TIKTOK 400 before DB or file writes', async () => {
  for (const [method, route, body] of [
    ['post', '/', { ...product(), tiktok_url: 'https://evil.invalid' }],
    ['put', '/:id', { ...product(), tiktok_url: 'https://evil.invalid' }],
    ['put', '/catalogo-json', { products: [{ ...product(), tiktok_url: 'https://evil.invalid' }] }],
    ['post', '/catalogo-json/import', { products: [{ ...product(), tiktok_url: 'https://evil.invalid' }] }],
  ]) {
    const f = routesFixture();
    const res = await f.invoke(method, route, body);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'INVALID_TIKTOK');
    assert.equal(f.state.poolCalls, 0);
    assert.equal(f.state.transactions, 0);
    assert.equal(f.state.writes.length, 0);
  }
});

test('schema change and standalone migration are guarded additive SQL only', async () => {
  const f = routesFixture();
  await f.invoke('get', '/');
  await f.invoke('get', '/');
  const additions = f.state.batches.filter(text => text.includes("'tiktok_url'"));
  assert.equal(additions.length, 2);
  for (const sql of additions) {
    assert.match(sql, /IF COL_LENGTH\('dbo.productos', 'tiktok_url'\) IS NULL ALTER TABLE dbo.productos ADD tiktok_url NVARCHAR\(500\) NULL/);
  }
  const migration = fs.readFileSync(path.resolve(__dirname, '../../../database/migrations/012_add_product_tiktok_url.sql'), 'utf8');
  assert.match(migration, /IF COL_LENGTH\('dbo.productos', 'tiktok_url'\) IS NULL/);
  assert.match(migration, /ADD tiktok_url NVARCHAR\(500\) NULL/);
  assert.doesNotMatch(migration, /\b(?:UPDATE|DELETE|INSERT|DROP|TRUNCATE)\b/i);
});

test('TikTok additions preserve existing admin authorization boundaries', () => {
  const f = routesFixture();
  for (const layer of f.router.stack.filter(layer => layer.route)) {
    if (layer.route.methods.get && ['/', '/:id'].includes(layer.route.path)) continue;
    assert.equal(layer.route.stack[0].handle, f.auth, `Missing auth on ${layer.route.path}`);
  }
});
