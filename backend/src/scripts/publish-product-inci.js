const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {sanitizeDetails,parse}=require('../lib/productCommerce');
const {validSource}=require('./enrich-product-content');
const root=path.resolve(__dirname,'../../..');
const manifestFile=path.join(root,'database/research/product-inci-2026-12-05.json');
const identities=require(path.join(root,'database/research/product-content-identities-2026-12-05.json'));
const reviewedAdditionalSources=new Set([
  "https://petitemaisonglobal.com/product/petite-maison-tonic/",
  "https://anua.com/products/azelaic-acid-10-hyaluron-redness-soothing-serum",
  "https://en.koreadepart.com/item/1791173496",
  "https://www.frudia.com/product/product01.php?catcode=11100000&prdcode=2407040001&ptype=view",
  "https://lhbg.de/frudia-glow-juicy-jam/FFDFKTGJ104",
  "https://doctoraltheaglobal.com/products/345-relief-cream-mist",
  "https://us.oliveyoung.com/products/UA24826409",
  "https://www.belieef.com/it-s-skin-snail-collagen-active-toner-120ml-404675.html",
  "https://www.ksecret.co.id/products/seoul-1988-boosting-ball-collagen-100",
  "https://us.numbuzin.com/products/no-9-nad-bio-lifting-sil-essence",
  "https://us.oliveyoung.com/products/UA27020263",
  "https://hikoco.com/collections/available/products/root-biome-caffeine-scalp-ampoule",
  "https://us.numbuzin.com/products/no-3-blue-bio-retinol-pore-refining-serum",
  "https://www.skin1004.com/products/hyalu-cica-gentle-cleansing-milk",
  "https://www.skin1004.com/products/hyalu-teca-glass-skin-milk",
  "https://www.skin1004.com/products/retinol-0-2-boosting-shot-ampoule",
  "https://us.oliveyoung.com/products/UA12838307",
  "https://www.sallybeauty.com/happybeautyco/happy-beauty-co/makeup/lip/lip-oil/juicy-berry-plumping-lip-oil---rosy-girl/SBS-031437.html",
  "https://unleashiaworld.com/products/shaper-pomade-eyebrow-fixer",
  "https://www.heb.com/product-detail/hero-mighty-patch-surface/8893004",
  "https://www.skin1004.com/products/skin1004-madagascar-centella-ampoule",
  "https://tirtir.global/products/mini-waterism-glow-tint",
  "https://docs.google.com/spreadsheets/d/1l_7KS-Dh7T797XeSZ-Zk0AuqLj5WMU7m/edit?gid=570798155"
]);
function validInciSource(value){
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&(validSource(value)||reviewedAdditionalSources.has(value));
  }catch{return false;}
}

function validateInci(text){
  if(typeof text!=='string'||!text.trim()||/[<>{}【】]/.test(text)||/https?:|^Destacados:|This list of|Ingredients subject|Write your reviews|How to use|Clinical|\breduction\b|Copyright|Shipping/i.test(text))throw Error('Full INCI must be a sourced composition, not a summary, link or marketing text');
  return sanitizeDetails({ingredientes_completos:text}).ingredientes_completos;
}
function inciPlan(manifest,snapshot,products){
  if(manifest.version!==1||!Array.isArray(manifest.products))throw Error('Invalid INCI manifest');
  const current=new Map(products.map(p=>[p.id,p])),expected=new Map(snapshot.map(p=>[p.id,p]));
  const seen=new Set(),changes=[],pending=[];
  for(const row of manifest.products){
    if(!Array.isArray(row.ids)||!row.ids.length||!['verified','partial','pending'].includes(row.status)||typeof row.note!=='string'||!row.note.trim())throw Error('Every INCI row needs a review status and note');
    const value=row.status!=='pending'?validateInci(row.ingredientes_completos):'';
    if(row.status!=='pending'&&(!Array.isArray(row.sources)||!row.sources.length||row.sources.some(source=>!validInciSource(source.url))))throw Error('INCI needs reviewed product sources');
    if(row.status!=='pending'&&row.sources.some(source=>!/^2026-\d{2}-\d{2}$/.test(source.checked_at)))throw Error('INCI evidence needs a consultation date');
    if(row.status==='partial'&&(!Array.isArray(row.missing_variants)||!row.missing_variants.length||row.missing_variants.some(variant=>typeof variant!=='string'||!variant.trim())))throw Error('Partial INCI needs explicit pending variants');
    if(row.status==='pending'&&row.ingredientes_completos)throw Error('Pending formulas cannot contain guessed INCI');
    for(const id of row.ids){
      if(!Number.isSafeInteger(id)||seen.has(id))throw Error('Duplicate INCI product');
      const p=current.get(id),identity=expected.get(id);
      if(!p||!identity||p.nombre!==identity.nombre||p.marca!==identity.marca||p.tonos_json!==identity.tonos_json||p.imagen_url!==identity.imagen_url)throw Error(`Product ${id} changed identity; review INCI again`);
      seen.add(id);
      if(row.status==='pending'){pending.push(id);continue;}
      const details=parse(p.details_json??p.details),existing=details.ingredientes_completos??'';
      if(existing===value)continue;
      if(existing!=='')throw Error(`Product ${id} has an INCI edited by the owner; do not overwrite it`);
      changes.push({id,ingredientes_completos:value,before:p.details_json??null,sources:row.sources});
    }
  }
  if(seen.size!==products.length||snapshot.some(p=>!current.has(p.id)))throw Error('INCI catalog coverage changed');
  return {reviewed:seen.size,changes,pending};
}
function stableProduct(product){
  const {details_json,...rest}=product,details={...parse(details_json)};delete details.ingredientes_completos;
  return JSON.stringify({...rest,details});
}
async function run(){
  const args=process.argv.slice(2);
  if(args.length>1||args.some(arg=>!['--check','--apply'].includes(arg)))throw Error('Use --check or --apply');
  require('dotenv').config();
  const {getPool,sql}=require('../config/db');let transaction;
  try{
    const raw=fs.readFileSync(manifestFile,'utf8'),manifest=JSON.parse(raw),pool=await getPool();
    const products=(await pool.request().query('SELECT * FROM productos ORDER BY id')).recordset;
    const plan=inciPlan(manifest,identities,products);
    console.log(JSON.stringify({reviewed:plan.reviewed,changes:plan.changes.length,pending:plan.pending}));
    if(!args.includes('--apply')||!plan.changes.length)return;
    transaction=new sql.Transaction(pool);await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const before=(await new sql.Request(transaction).query('SELECT * FROM productos WITH(UPDLOCK,HOLDLOCK) ORDER BY id')).recordset;
    const locked=inciPlan(manifest,identities,before);
    const directory=path.join(require('../lib/adminFiles').dataDir,'product-content-backups');fs.mkdirSync(directory,{recursive:true});
    const backup=path.join(directory,'inci-'+crypto.randomUUID()+'.json');
    fs.writeFileSync(backup,JSON.stringify({created_at:new Date().toISOString(),manifest_sha256:crypto.createHash('sha256').update(raw).digest('hex'),changes:locked.changes},null,2),{flag:'wx'});
    for(const change of locked.changes){
      const result=await new sql.Request(transaction).input('id',sql.Int,change.id).input('inci',sql.NVarChar(sql.MAX),change.ingredientes_completos)
        .query("UPDATE productos SET details_json=JSON_MODIFY(COALESCE(details_json,'{}'),'$.ingredientes_completos',@inci) WHERE id=@id");
      if(result.rowsAffected[0]!==1)throw Error('Unexpected INCI update count');
    }
    const after=(await new sql.Request(transaction).query('SELECT * FROM productos ORDER BY id')).recordset;
    if(before.length!==after.length||after.some((p,i)=>stableProduct(p)!==stableProduct(before[i])))throw Error('A field outside full INCI changed; rolling back');
    if(inciPlan(manifest,identities,after).changes.length)throw Error('INCI did not persist exactly');
    await transaction.commit();transaction=null;console.log(`Published ${locked.changes.length} full INCI fields. Backup: ${backup}`);
  }finally{if(transaction)try{await transaction.rollback()}catch{}await sql.close();}
}
if(require.main===module)run().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={inciPlan,validateInci,stableProduct,validInciSource};
