const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { sanitizeProductAttributes, mergeProductAttributes, hydrateProductAttributes } = require('../lib/productAttributes');
const root = path.resolve(__dirname, '../../..');
const manifestFile = path.join(root, 'database/research/skin-classification-2026-11-30.json');
const snapshotFile = path.join(root, 'database/research/catalog-identities-2026-11-30.json');
const statuses = new Set(['verified', 'not_applicable', 'needs_identity', 'not_found']);
const reviewedProductSources = new Set([
  'https://purito.com/product/mighty-bamboo-panthenol-cream/',
  'https://www.herocosmetics.us/products/mighty-patch-surface',
  'https://salcobrand.cl/products/la-bonita-golden-cocoon-foam-cleanser',
  'https://petitemaisonglobal.com/product/petite-maison-tonic/',
  'https://globalvt-cosmetics.com/products/pdrn-r5-firming-ampoule',
]);
function codes(value, dictionary) {
  const keys = value ? value.split(',') : [];
  if (keys.some(key => !Object.hasOwn(dictionary, key))) throw new Error('Unknown classification code');
  return keys.map(key => dictionary[key]);
}
function validSource(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port
      && (url.hostname === 'yesstyle.com' || url.hostname.endsWith('.yesstyle.com')
        || url.hostname === 'jolse.com' || url.hostname.endsWith('.jolse.com') || url.hostname === 'global.oliveyoung.com'
        || reviewedProductSources.has(value));
  } catch { return false; }
}
function classificationPlan(manifest, snapshot, current, requireCoverage = true) {
  if (manifest.version !== 1 || !Array.isArray(manifest.products) || !Array.isArray(snapshot)) throw new Error('Invalid research manifest');
  const expected = new Map(snapshot.map(product => [product.id, product]));
  const live = new Map(current.map(product => [product.id, product]));
  const reviewed = new Set(), changes = [], pending = [], notApplicable = [];
  for (const row of manifest.products) {
    if (!statuses.has(row.status) || !Array.isArray(row.ids) || !row.ids.length || typeof row.evidence !== 'string' || !row.evidence.trim()) throw new Error('Every row needs an identity, review status and evidence');
    if (['verified','not_applicable'].includes(row.status) && !validSource(row.url)) throw new Error('Verified rows require an allowed retailer source');
    if ((row.additional_sources || []).some(url => !validSource(url))) throw new Error('Unapproved additional source');
    const additions = sanitizeProductAttributes({tipos_piel: codes(row.skin, manifest.taxonomy.skin), necesidades: codes(row.needs, manifest.taxonomy.needs)});
    if (row.status !== 'verified' && (additions.tipos_piel.length || additions.necesidades.length)) throw new Error('Unverified and inapplicable rows cannot introduce labels');
    if (row.status === 'verified' && !additions.tipos_piel.length && !additions.necesidades.length) throw new Error('Verified rows need at least one supported label');
    for (const id of row.ids) {
      if (!Number.isSafeInteger(id) || reviewed.has(id)) throw new Error(`Invalid or repeated product ${id}`);
      const before = expected.get(id), product = live.get(id);
      if (!before || !product || before.nombre !== product.nombre || before.marca !== product.marca) throw new Error(`Product ${id} changed identity; review again before applying`);
      reviewed.add(id);
      if (row.status === 'not_applicable') { notApplicable.push(id); continue; }
      if (row.status !== 'verified') { pending.push(id); continue; }
      const attributes = mergeProductAttributes(product, additions);
      if (['tipos_piel','necesidades'].some(field => JSON.stringify(attributes[field]) !== JSON.stringify(hydrateProductAttributes(product)[field]))) {
        changes.push({ id, nombre: product.nombre, marca: product.marca,
          before: {tipos_piel_json: product.tipos_piel_json, necesidades_json: product.necesidades_json},
          ...attributes, sources: [row.url, ...(row.additional_sources || [])] });
      }
    }
  }
  const unreviewed = [...live.keys()].filter(id => !reviewed.has(id));
  if (requireCoverage && (unreviewed.length || snapshot.some(product => !live.has(product.id)))) throw new Error(`Catalog coverage changed; unreviewed products: ${unreviewed.join(', ')}`);
  return { changes, pending, notApplicable, unreviewed, reviewed: reviewed.size };
}
function stableProduct(product) {
  const {tipos_piel_json, necesidades_json, ...otherFields} = product;
  return JSON.stringify(otherFields);
}
async function run() {
  if (process.argv.slice(2).some(arg => !['--snapshot', '--check', '--apply'].includes(arg)) || process.argv.slice(2).length > 1) throw new Error('Use no argument, --check, --apply or --snapshot');
  require('dotenv').config();
  const {getPool, sql} = require('../config/db');
  let transaction;
  try {
    const pool = await getPool();
    const products = (await pool.request().query('SELECT * FROM productos ORDER BY id')).recordset;
    if (process.argv.includes('--snapshot')) {
      if (fs.existsSync(snapshotFile)) throw new Error('Identity snapshot already exists; do not overwrite reviewed identities');
      fs.mkdirSync(path.dirname(snapshotFile), {recursive: true});
      fs.writeFileSync(snapshotFile, JSON.stringify(products.map(({id,marca,nombre,categoria,activo,publication_status,tonos_json})=>({id,marca,nombre,categoria,activo,publication_status,tonos_json})), null, 2) + '\n');
      console.log(`Exported ${products.length} product identities; no private costs or customer data included.`);
      return;
    }
    const manifestText = fs.readFileSync(manifestFile,'utf8');
    const manifest = JSON.parse(manifestText);
    const snapshot = JSON.parse(fs.readFileSync(snapshotFile,'utf8'));
    const apply = process.argv.includes('--apply');
    const preview = classificationPlan(manifest, snapshot, products, apply || process.argv.includes('--check'));
    console.log(JSON.stringify({mode: apply ? 'apply' : 'preview', catalog: products.length, reviewed: preview.reviewed, changes: preview.changes.length, pending: preview.pending, not_applicable: preview.notApplicable.length, unreviewed: preview.unreviewed}));
    if (!apply || !preview.changes.length) return;
    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const locked = (await new sql.Request(transaction).query('SELECT * FROM productos WITH(UPDLOCK,HOLDLOCK) ORDER BY id')).recordset;
    const plan = classificationPlan(manifest, snapshot, locked);
    const dataDir = require('../lib/adminFiles').dataDir;
    const backupDir = path.join(dataDir, 'classification-backups');
    fs.mkdirSync(backupDir, {recursive:true});
    const backup = path.join(backupDir, `attributes-${crypto.randomUUID()}.json`);
    const audit = {created_at: new Date().toISOString(), manifest_sha256: crypto.createHash('sha256').update(manifestText).digest('hex'), changes: plan.changes};
    fs.writeFileSync(backup, JSON.stringify(audit, null, 2), {flag:'wx'});
    for (const row of plan.changes) {
      const result = await new sql.Request(transaction).input('id',sql.Int,row.id)
        .input('skin',sql.NVarChar(sql.MAX),JSON.stringify(row.tipos_piel)).input('needs',sql.NVarChar(sql.MAX),JSON.stringify(row.necesidades))
        .query('UPDATE productos SET tipos_piel_json=@skin,necesidades_json=@needs WHERE id=@id');
      if (result.rowsAffected[0] !== 1) throw new Error('Unexpected update count');
    }
    const after = (await new sql.Request(transaction).query('SELECT * FROM productos ORDER BY id')).recordset;
    if (after.length !== locked.length || after.some((product,index)=>stableProduct(product)!==stableProduct(locked[index]))) throw new Error('A non-attribute field changed; transaction aborted');
    const applied = new Map(after.map(product => [product.id, hydrateProductAttributes(product)]));
    if (plan.changes.some(row => JSON.stringify(applied.get(row.id)) !== JSON.stringify({tipos_piel:row.tipos_piel,necesidades:row.necesidades}))) throw new Error('Stored labels differ from research plan; transaction aborted');
    await transaction.commit(); transaction = null;
    console.log(`Applied ${plan.changes.length} attribute-only updates. Original labels and source audit: ${backup}`);
  } finally {
    if (transaction) try { await transaction.rollback(); } catch {}
    await sql.close();
  }
}
if (require.main === module) run().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports = { classificationPlan, validSource, stableProduct };
