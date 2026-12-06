const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {sanitizeDetails,hydrateCommerce}=require('../lib/productCommerce');
const {validSource:validRetailerSource}=require('./classify-catalog-attributes');
const root=path.resolve(__dirname,'../../..');
const manifestFile=path.join(root,'database/research/product-content-2026-12-05.json');
const identitiesFile=path.join(root,'database/research/product-content-identities-2026-12-05.json');
const detailKeys=['contenido','textura','paso_rutina','modo_uso','ingredientes','precauciones'];
const categories=new Set(['Limpiadores','Tónicos','Esencias','Serums','Ampollas','Contorno de Ojos','Hidratantes','Protección Solar','Maquillaje','Extras']);
const additionalSources=new Set([
  'https://www.herocosmetics.us/products/mighty-patch-surface',
  'https://salcobrand.cl/products/la-bonita-golden-cocoon-foam-cleanser',
  'https://www.beautyff.com/en/blog/discover-the-most-refreshing-step-of-your-skincare-routine-with-petite-maison-tonic',
  'https://int.etude.com/shop/category/eye/my-lash-serum-9g/',
  'https://globalvt-cosmetics.com/products/vt-cica-daily-soothing-mask-30pcs',
  'https://globalvt-cosmetics.com/products/pdrn-r5-firming-ampoule',
  'https://purito.com/product/mighty-bamboo-panthenol-cream/',
  'https://www.ariul.com/global/item/detail/ARTR015/ARTR020',
]);
function validSource(value){
  return validRetailerSource(value)||additionalSources.has(value);
}
function contentHash(product){return crypto.createHash('sha256').update(JSON.stringify({descripcion:product.descripcion??null,details_json:product.details_json??null})).digest('hex');}
function stableProduct(product){const {descripcion,details_json,...other}=product;return JSON.stringify(other);}
function contentPlan(manifest,identities,products,strict=true){
  if(manifest.version!==1||!Array.isArray(manifest.products)||!Array.isArray(identities))throw Error('Invalid content research manifest');
  const expected=new Map(identities.map(p=>[p.id,p])),current=new Map(products.map(p=>[p.id,p]));
  const seen=new Set(),changes=[],pending=[],partial=[];
  for(const row of manifest.products){
    if(!['verified','partial','pending'].includes(row.status)||!Array.isArray(row.ids)||!row.ids.length||typeof row.note!=='string'||!row.note.trim())throw Error('Each research row needs a status, identities and review note');
    if(row.previously_published_content_sha256!==undefined&&(!/^[a-f0-9]{64}$/.test(row.previously_published_content_sha256)||!/^[a-f0-9]{7,40}$/.test(row.previously_published_revision||'')))throw Error('Published revisions need an audited content hash and Git revision');
    if(row.categoria_correcta!==undefined&&(row.status==='pending'||!categories.has(row.categoria_correcta)))throw Error('Category corrections require a researched identity and an existing category');
    if(row.status!=='pending'){
      if(!Array.isArray(row.sources)||!row.sources.length||row.sources.some(source=>!validSource(source.url)||!/^2026-\d{2}-\d{2}$/.test(source.checked_at)))throw Error('A researched product needs dated retailer evidence');
      if(typeof row.descripcion!=='string'||!row.descripcion.trim()||row.descripcion.length>900||/[<>]/.test(row.descripcion))throw Error('Invalid researched description');
      const details=sanitizeDetails(row.details);
      if(!details.modo_uso||!details.precauciones)throw Error('Usage and precautions are required');
      if(row.status==='verified'&&detailKeys.some(key=>!details[key]))throw Error('A complete card cannot have missing fields');
      if(row.status==='partial'&&(!Array.isArray(row.missing_fields)||!row.missing_fields.length||row.missing_fields.some(key=>!detailKeys.includes(key)||details[key])||detailKeys.some(key=>!details[key]&&!row.missing_fields.includes(key))))throw Error('Missing fields must be explicit and empty');
    }else if(row.descripcion||row.details)throw Error('Pending identities must remain unchanged');
    for(const id of row.ids){
      if(!Number.isSafeInteger(id)||seen.has(id))throw Error(`Invalid or duplicate product ${id}`);
      const before=expected.get(id),product=current.get(id);
      if(!before||!product||before.nombre!==product.nombre||before.marca!==product.marca||before.tonos_json!==product.tonos_json||before.imagen_url!==product.imagen_url||(before.categoria!==product.categoria&&row.categoria_correcta!==product.categoria))throw Error(`Product ${id} changed identity or variants; review again`);
      seen.add(id);
      if(row.status==='pending'){pending.push(id);continue;}
      const details=sanitizeDetails({...hydrateCommerce(product).details,...row.details}),description=row.descripcion.trim();
      const category=row.categoria_correcta;
      const equal=description===product.descripcion&&JSON.stringify(details)===JSON.stringify(hydrateCommerce(product).details)&&(!category||category===product.categoria);
      const currentHash=contentHash(product);
      if(!equal&&before.content_sha256!==currentHash&&row.previously_published_content_sha256!==currentHash)throw Error(`Product ${id} was edited after the research snapshot; do not overwrite owner changes`);
      if(row.status==='partial')partial.push(id);
      if(!equal)changes.push({id,nombre:product.nombre,marca:product.marca,descripcion:description,details,...(category?{categoria:category}:{}),before:{descripcion:product.descripcion??null,details_json:product.details_json??null,...(category?{categoria:product.categoria}:{})},sources:row.sources});
    }
  }
  const unreviewed=products.filter(p=>!seen.has(p.id)).map(p=>p.id);
  if(strict&&(unreviewed.length||identities.some(p=>!current.has(p.id))))throw Error(`Catalog changed; unreviewed products: ${unreviewed.join(', ')}`);
  return{reviewed:seen.size,changes,pending,partial,unreviewed};
}
async function run(){
  const args=process.argv.slice(2);
  if(args.length>1||args.some(arg=>!['--snapshot','--check','--apply'].includes(arg)))throw Error('Use no argument, --snapshot, --check or --apply');
  require('dotenv').config();
  const {getPool,sql}=require('../config/db');let transaction;
  try{
    const pool=await getPool(),products=(await pool.request().query('SELECT * FROM productos ORDER BY id')).recordset;
    if(args.includes('--snapshot')){
      if(fs.existsSync(identitiesFile))throw Error('Do not overwrite an existing research snapshot');
      fs.mkdirSync(path.dirname(identitiesFile),{recursive:true});
      fs.writeFileSync(identitiesFile,JSON.stringify(products.map(p=>({id:p.id,marca:p.marca,nombre:p.nombre,categoria:p.categoria,tonos_json:p.tonos_json,imagen_url:p.imagen_url,content_sha256:contentHash(p)})),null,2)+'\n',{flag:'wx'});
      console.log(`Snapshotted ${products.length} public identities and content hashes; no private costs or customer data.`);return;
    }
    const raw=fs.readFileSync(manifestFile,'utf8'),manifest=JSON.parse(raw),identities=JSON.parse(fs.readFileSync(identitiesFile,'utf8'));
    const apply=args.includes('--apply'),plan=contentPlan(manifest,identities,products,apply||args.includes('--check'));
    console.log(JSON.stringify({mode:apply?'apply':'preview',reviewed:plan.reviewed,changes:plan.changes.length,pending:plan.pending,partial:plan.partial,unreviewed:plan.unreviewed}));
    if(!apply||!plan.changes.length)return;
    transaction=new sql.Transaction(pool);await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const before=(await new sql.Request(transaction).query('SELECT * FROM productos WITH(UPDLOCK,HOLDLOCK) ORDER BY id')).recordset;
    const lockedPlan=contentPlan(manifest,identities,before);
    const backupDir=path.join(require('../lib/adminFiles').dataDir,'product-content-backups');fs.mkdirSync(backupDir,{recursive:true});
    const backup=path.join(backupDir,`content-${crypto.randomUUID()}.json`);
    fs.writeFileSync(backup,JSON.stringify({created_at:new Date().toISOString(),manifest_sha256:crypto.createHash('sha256').update(raw).digest('hex'),changes:lockedPlan.changes},null,2),{flag:'wx'});
    for(const row of lockedPlan.changes){
      const request=new sql.Request(transaction).input('id',sql.Int,row.id).input('description',sql.NVarChar(sql.MAX),row.descripcion).input('details',sql.NVarChar(sql.MAX),JSON.stringify(row.details));
      if(row.categoria)request.input('category',sql.NVarChar(100),row.categoria);
      const result=await request.query(`UPDATE productos SET descripcion=@description,details_json=@details${row.categoria?',categoria=@category':''} WHERE id=@id`);
      if(result.rowsAffected[0]!==1)throw Error('Unexpected content update count');
    }
    const after=(await new sql.Request(transaction).query('SELECT * FROM productos ORDER BY id')).recordset;
    const categoryChanges=new Map(lockedPlan.changes.filter(row=>row.categoria).map(row=>[row.id,row]));
    if(after.length!==before.length||after.some((p,i)=>stableProduct(categoryChanges.has(p.id)?{...p,categoria:before[i].categoria}:p)!==stableProduct(before[i])))throw Error('A field outside researched content or explicit category corrections changed; aborting transaction');
    const stored=new Map(after.map(p=>[p.id,p]));
    if(lockedPlan.changes.some(row=>stored.get(row.id).descripcion!==row.descripcion||JSON.stringify(hydrateCommerce(stored.get(row.id)).details)!==JSON.stringify(row.details)||(row.categoria&&stored.get(row.id).categoria!==row.categoria)))throw Error('Stored content does not match research plan');
    await transaction.commit();transaction=null;
    console.log(`Applied ${lockedPlan.changes.length} content updates and ${categoryChanges.size} explicit category corrections. Original text and source audit: ${backup}`);
  }finally{if(transaction)try{await transaction.rollback()}catch{}await sql.close();}
}
if(require.main===module)run().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={contentPlan,contentHash,stableProduct,validSource};
