const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {contentPlan,contentHash,stableProduct,validSource}=require('./enrich-product-content');
const root=path.resolve(__dirname,'../../..');
const research=require(path.join(root,'database/research/product-content-2026-12-05.json'));
const catalog=require(path.join(root,'database/research/product-content-identities-2026-12-05.json'));
const product={id:1,nombre:'Product',marca:'Brand',categoria:'Serums',tonos_json:'[]',descripcion:'Original',details_json:null,stock:9,precio_clp:12000,costs_json:'{"base_clp":1000}'};
const snapshot=p=>({...p,content_sha256:contentHash(p)});
const fixture=()=>({version:1,products:[{ids:[1],status:'verified',note:'Reviewed exact identity.',sources:[{url:'https://www.yesstyle.com/en/info.html/pid.123',checked_at:'2026-12-05'}],descripcion:'New researched description.',details:{contenido:'30 ml',textura:'Gel',paso_rutina:'After toner',modo_uso:'Apply gently.',ingredientes:'Destacados: Glycerin.',precauciones:'External use only.'}}]});

test('all catalog identities are reviewed and have sourced ingredient information',()=>{
  const products=catalog.map(p=>({...p,descripcion:'Original',details_json:null}));
  const plan=contentPlan(research,products.map(snapshot),products);
  assert.equal(plan.reviewed,171);
  assert.equal(plan.changes.length,171);
  assert.deepEqual(plan.pending,[]);
  assert.equal(plan.partial.length,11);
  assert.deepEqual(plan.unreviewed,[]);
  for(const change of plan.changes){
    assert.ok(change.details.modo_uso&&change.details.precauciones);
    assert.ok(change.details.ingredientes);
  }
});

test('published content can receive a sourced follow-up without rebasing the original snapshot',()=>{
  const first=fixture(),change=contentPlan(first,[snapshot(product)],[product]).changes[0];
  const published={...product,descripcion:change.descripcion,details_json:JSON.stringify(change.details)};
  const followup=fixture(),row=followup.products[0];row.details.ingredientes='Water, Glycerin, Panthenol.';
  assert.throws(()=>contentPlan(followup,[snapshot(product)],[published]),/edited after/);
  row.previously_published_content_sha256=contentHash(published);row.previously_published_revision='6fd7355';
  assert.equal(contentPlan(followup,[snapshot(product)],[published]).changes.length,1);
  assert.throws(()=>contentPlan(followup,[snapshot(product)],[{...published,descripcion:'Owner changed this after publication'}]),/edited after/);
  row.previously_published_content_sha256='invalid';assert.throws(()=>contentPlan(followup,[snapshot(product)],[published]),/audited content hash/);
});

test('new INCI lists retain version distinctions and makeup summaries never pretend to be full lists',()=>{
  const get=id=>research.products.find(row=>row.ids.includes(id));
  assert.deepEqual(research.ingredient_review.full_lists,[17,48,58,68,76,130,155]);
  for(const id of research.ingredient_review.full_lists){assert.doesNotMatch(get(id).details.ingredientes,/^Destacados:/);assert.match(get(id).details.ingredientes,/envase/);}
  assert.match(get(17).details.ingredientes,/Ceramide NP/);assert.doesNotMatch(get(17).details.ingredientes,/Lactobionic Acid/);
  assert.match(get(58).details.ingredientes,/Vigna Radiata/);assert.doesNotMatch(get(58).details.ingredientes,/Homosalate/);
  assert.match(get(68).details.ingredientes,/versión 2024/);assert.match(get(68).details.ingredientes,/BIOTIN/);
  assert.match(get(61).details.ingredientes,/NO1 All of Glitter/);assert.match(get(61).details.ingredientes,/NO3 All of Coralpink/);assert.match(get(61).details.ingredientes,/resúmenes/);
  assert.match(get(79).details.ingredientes,/calamina/);assert.match(get(79).details.ingredientes,/no es la composición completa/);
});

test('research sources require allowed HTTPS URLs without credentials or lookalikes',()=>{
  for(const url of ['https://www.yesstyle.com/en/info.html/pid.123','https://jolse.com/product/test/1/','https://global.oliveyoung.com/product/detail?prdtNo=1','https://www.herocosmetics.us/products/mighty-patch-surface','https://salcobrand.cl/products/la-bonita-golden-cocoon-foam-cleanser'])assert.ok(validSource(url));
  for(const url of ['http://yesstyle.com/','https://yesstyle.com.evil.example/','https://name:secret@jolse.com/','https://jolse.com:8443/','https://www.herocosmetics.us/products/other','https://salcobrand.cl/products/other','not a url'])assert.equal(validSource(url),false);
});

test('planning does not mutate products and applying the same text is idempotent',()=>{
  const before=JSON.stringify(product),manifest=fixture(),plan=contentPlan(manifest,[snapshot(product)],[product]);
  assert.equal(JSON.stringify(product),before);
  const change=plan.changes[0],applied={...product,descripcion:change.descripcion,details_json:JSON.stringify(change.details)};
  assert.equal(stableProduct(applied),stableProduct(product));
  assert.equal(contentPlan(manifest,[snapshot(product)],[applied]).changes.length,0);
  const withComplete={...applied,details_json:JSON.stringify({...change.details,ingredientes_completos:'Water, Glycerin.'})};
  assert.equal(contentPlan(manifest,[snapshot(product)],[withComplete]).changes.length,0);
});

test('owner edits after research are never overwritten, including already researched details',()=>{
  for(const patch of [{descripcion:'Owner edited'},{details_json:'{"modo_uso":"Owner instructions"}'}])assert.throws(()=>contentPlan(fixture(),[snapshot(product)],[{...product,...patch}]),/edited after/);
});

test('pending identities remain unchanged and cannot supply guessed descriptions',()=>{
  const manifest={version:1,products:[{ids:[1],status:'pending',note:'Needs identity confirmation.'}]};
  assert.deepEqual(contentPlan(manifest,[snapshot(product)],[product]).changes,[]);
  manifest.products[0].descripcion='Guessed';
  assert.throws(()=>contentPlan(manifest,[snapshot(product)],[product]),/remain unchanged/);
});

test('partial records have explicit empty fields; complete records require all six fields',()=>{
  const manifest=fixture(),row=manifest.products[0];row.details.contenido='';
  assert.throws(()=>contentPlan(manifest,[snapshot(product)],[product]),/missing fields/);
  row.status='partial';row.missing_fields=['contenido'];
  assert.deepEqual(contentPlan(manifest,[snapshot(product)],[product]).partial,[1]);
  row.missing_fields=['ingredientes'];
  assert.throws(()=>contentPlan(manifest,[snapshot(product)],[product]),/explicit and empty/);
  row.missing_fields=['contenido'];row.details.modo_uso='';
  assert.throws(()=>contentPlan(manifest,[snapshot(product)],[product]),/Usage and precautions/);
});

test('duplicate, missing, additional, renamed or changed-variant products block writes',()=>{
  for(const field of ['nombre','marca','tonos_json','categoria','imagen_url'])assert.throws(()=>contentPlan(fixture(),[snapshot(product)],[{...product,[field]:'Changed'}]),/changed identity/);
  assert.throws(()=>contentPlan(fixture(),[snapshot(product)],[]),/changed identity/);
  assert.throws(()=>contentPlan(fixture(),[snapshot(product)],[product,{...product,id:2}]),/unreviewed products/);
  const duplicate=fixture();duplicate.products.push(structuredClone(duplicate.products[0]));
  assert.throws(()=>contentPlan(duplicate,[snapshot(product)],[product]),/duplicate/);
});

test('missing evidence, invalid descriptions, overlong fields and incomplete safety reject writes',()=>{
  for(const mutate of [row=>row.sources=[],row=>row.sources[0].url='https://other.example',row=>row.sources[0].checked_at='unknown',row=>row.descripcion='<script>bad</script>',row=>row.details.modo_uso='x'.repeat(1801),row=>row.details.precauciones='']){
    const manifest=fixture();mutate(manifest.products[0]);assert.throws(()=>contentPlan(manifest,[snapshot(product)],[product]));
  }
});

test('stock, prices, private costs, variants, filters and metadata are outside content updates',()=>{
  for(const field of ['stock','precio_clp','costs_json','tonos_json','tonos_stock_json','categoria','imagen_url','publication_status','tipos_piel_json','necesidades_json','activo'])assert.notEqual(stableProduct(product),stableProduct({...product,[field]:'Changed'}));
});

test('concentrated complexes and retinoid safety are described without misleading percentages',()=>{
  const get=id=>research.products.find(row=>row.ids.includes(id));
  assert.match(JSON.stringify(get(129)),/0,12/);
  assert.match(JSON.stringify(get(142)),/5%|5 %/);
  for(const id of [13,24,27,32,34,47,51,101,104,127,129,131,140,144])assert.match(get(id).details.precauciones,/embarazo/);
  assert.match(get(160).descripcion,/no reemplaza/i);
  assert.equal(get(98).details.contenido,'');
  assert.equal(get(42).sources.length,2);
  assert.match(get(42).details.ingredientes,/no son idénticas/);
});

test('explicit sourced category correction is backed up, idempotent and never accepts arbitrary categories',()=>{
  const manifest=fixture();manifest.products[0].categoria_correcta='Hidratantes';
  const change=contentPlan(manifest,[snapshot(product)],[product]).changes[0];
  assert.equal(change.categoria,'Hidratantes');assert.equal(change.before.categoria,'Serums');
  const applied={...product,categoria:change.categoria,descripcion:change.descripcion,details_json:JSON.stringify(change.details)};
  assert.equal(contentPlan(manifest,[snapshot(product)],[applied]).changes.length,0);
  manifest.products[0].categoria_correcta='Invented';
  assert.throws(()=>contentPlan(manifest,[snapshot(product)],[product]),/Category corrections/);
});
