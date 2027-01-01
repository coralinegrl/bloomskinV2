const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const assert = require('node:assert/strict');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const digest = value => crypto.createHash('sha256').update(value).digest('hex');

async function migrateProductTikTok(pool, { backupDir } = {}) {
  const { sql } = require('../config/db');
  const tx = new sql.Transaction(pool);
  await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
  try {
    const exists = (await new sql.Request(tx).query("SELECT COL_LENGTH('dbo.productos','tiktok_url') AS bytes")).recordset[0].bytes;
    if (exists !== null) {
      assert.equal(exists, 1000, 'Existing TikTok column has an unexpected size');
      const column = (await new sql.Request(tx).query("SELECT TYPE_NAME(user_type_id) AS type,is_nullable FROM sys.columns WHERE object_id=OBJECT_ID('dbo.productos') AND name='tiktok_url'")).recordset[0];
      assert.equal(column?.type, 'nvarchar', 'Existing TikTok column has an unexpected type');
      assert.equal(column?.is_nullable, true, 'Existing TikTok column must be nullable');
      await tx.commit();
      return { changed: false };
    }
    // Keep the product snapshot and the additive DDL consistent during this short migration.
    const before = (await new sql.Request(tx).query('SELECT * FROM dbo.productos WITH (TABLOCKX,HOLDLOCK) ORDER BY id')).recordset;
    const columns = (await new sql.Request(tx).query(`SELECT c.name,t.name AS type,c.max_length,c.is_nullable,c.is_identity
      FROM sys.columns c JOIN sys.types t ON t.user_type_id=c.user_type_id
      WHERE c.object_id=OBJECT_ID('dbo.productos') ORDER BY c.column_id`)).recordset;
    const snapshot = Buffer.from(JSON.stringify({ version: 1, created_at: new Date().toISOString(), table: 'dbo.productos', columns, rows: before }));
    const compressed = await gzip(snapshot);
    const directory = path.resolve(backupDir || path.join(process.env.DATA_DIR || path.resolve(__dirname, '../../data'), 'migration-backups'));
    await fs.mkdir(directory, { recursive: true });
    const backup = path.join(directory, `product-tiktok-${crypto.randomUUID()}.json.gz`);
    await fs.writeFile(backup, compressed, { flag: 'wx', mode: 0o600 });
    const saved = await fs.readFile(backup);
    assert.equal(digest(await gunzip(saved)), digest(snapshot), 'Backup verification failed');
    const migration = await fs.readFile(path.resolve(__dirname, '../../../database/migrations/012_add_product_tiktok_url.sql'), 'utf8');
    for (const batch of migration.split(/^\s*GO\s*$/gim).filter(value => value.trim())) await new sql.Request(tx).batch(batch);
    const after = (await new sql.Request(tx).query('SELECT * FROM dbo.productos ORDER BY id')).recordset;
    assert(after.every(row => row.tiktok_url === null), 'New field must be empty for all legacy products');
    const originalFields = after.map(({ tiktok_url, ...row }) => row);
    assert.equal(JSON.stringify(originalFields), JSON.stringify(before), 'Migration must not change any existing product data');
    await tx.commit();
    return { changed: true, products: before.length, backup, backup_sha256: digest(saved), original_data_sha256: digest(Buffer.from(JSON.stringify(before))) };
  } catch (error) {
    try { await tx.rollback(); } catch { /* Preserve the original migration error. */ }
    throw error;
  }
}

if (require.main === module) {
  require('dotenv').config();
  const { getPool, sql } = require('../config/db');
  (async () => {
    const pool = await getPool();
    if (process.argv.includes('--apply')) console.log(JSON.stringify(await migrateProductTikTok(pool)));
    else console.log(JSON.stringify((await pool.request().query("SELECT COL_LENGTH('dbo.productos','tiktok_url') AS column_bytes")).recordset[0]));
  })().catch(error => { console.error('TikTok migration failed:', error.code || error.name); process.exitCode = 1; })
    .finally(() => sql.close());
}

module.exports = { migrateProductTikTok };
