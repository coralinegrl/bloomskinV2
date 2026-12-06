const test=require('node:test');
const assert=require('node:assert/strict');
const {inciPlan,validateInci,stableProduct,validInciSource}=require('./publish-product-inci');
const catalog=require('../../../database/research/product-content-identities-2026-12-05.json');
const research=require('../../../database/research/product-inci-2026-12-05.json');
const product={id:1,nombre:'Product',marca:'Brand',tonos_json:'[]',imagen_url:'/product.png',stock:9,precio_clp:12000,costs_json:'{"base_clp":1000}',details_json:'{"ingredientes":"Destacados: Glicerina.","modo_uso":"Aplicar."}'};
const fixture=()=>({version:1,products:[{ids:[1],status:'verified',ingredientes_completos:'Water, Glycerin, Panthenol.',sources:[{url:'https://www.yesstyle.com/en/info.html/pid.123',checked_at:'2026-12-05'}],note:'Exact researched presentation.'}]});

test('all products are reviewed; confirmed composition is separate from highlights',()=>{
  const plan=inciPlan(research,catalog,catalog);
  assert.equal(plan.reviewed,171);
  assert.ok(plan.changes.length>=160);
  for(const row of research.products.filter(row=>row.status!=='pending')){
    assert.ok(row.ingredientes_completos);
    assert.doesNotMatch(row.ingredientes_completos,/^Destacados:|https?:|Este resumen no es la lista INCI/);
  }
  for(const id of [42,61,64,66,85,111,112]){
    const row=research.products.find(row=>row.ids.includes(id));
    assert.equal(row.status,'verified');
    assert.ok(row.ingredientes_completos.length>500);
  }
  assert.match(research.products.find(row=>row.ids.includes(42)).ingredientes_completos,/300 dL[\s\S]*700 dL/);
  assert.match(research.products.find(row=>row.ids.includes(112)).ingredientes_completos,/Probio-Cica Intensive Ampoule[\s\S]*Hyalu-Cica Water-Fit Sun Serum/);
});

test('planning is pure, new-field-only and idempotent; does not overwrite owner INCI',()=>{
  const before=JSON.stringify(product),manifest=fixture();
  const change=inciPlan(manifest,[product],[product]).changes[0];
  assert.equal(JSON.stringify(product),before);
  const applied={...product,details_json:JSON.stringify({...JSON.parse(product.details_json),ingredientes_completos:change.ingredientes_completos})};
  assert.equal(stableProduct(applied),stableProduct(product));
  assert.equal(inciPlan(manifest,[product],[applied]).changes.length,0);
  applied.details_json=JSON.stringify({ingredientes_completos:'Owner INCI'});
  assert.throws(()=>inciPlan(manifest,[product],[applied]),/edited by the owner/);
});

test('composition validation rejects links, summaries, markup, boilerplate and overflow',()=>{
  for(const value of ['',null,14,'Destacados: Niacinamida.','https://yesstyle.com/','Water <img>','Water {#item}','3.11% reduction after one use','Ingredients subject to change','Write your reviews','x'.repeat(20001)])assert.throws(()=>validateInci(value));
  assert.equal(validateInci('Water, '.repeat(1200)).length,'Water, '.repeat(1200).trim().length);
});

test('pending products cannot contain guessed composition; partial variants are explicit',()=>{
  const manifest=fixture(),row=manifest.products[0];row.status='pending';row.ingredientes_completos='';
  const plan=inciPlan(manifest,[product],[product]);assert.deepEqual(plan.pending,[1]);assert.deepEqual(plan.changes,[]);
  row.ingredientes_completos='Guessed';assert.throws(()=>inciPlan(manifest,[product],[product]),/guessed/);
  row.status='partial';row.ingredientes_completos='01: Water, Glycerin.\n02: Lista completa pendiente de confirmar.';
  assert.throws(()=>inciPlan(manifest,[product],[product]),/pending variants/);
  row.missing_variants=['02'];assert.equal(inciPlan(manifest,[product],[product]).changes.length,1);
});

test('identity or catalog changes and duplicate IDs stop publication',()=>{
  for(const field of ['nombre','marca','tonos_json','imagen_url'])assert.throws(()=>inciPlan(fixture(),[product],[{...product,[field]:'Changed'}]),/changed identity/);
  const duplicate=fixture();duplicate.products.push(structuredClone(duplicate.products[0]));
  assert.throws(()=>inciPlan(duplicate,[product],[product]),/Duplicate/);
  assert.throws(()=>inciPlan(fixture(),[product],[product,{...product,id:2}]),/coverage/);
  assert.throws(()=>inciPlan(fixture(),[product],[]),/changed identity/);
});

test('dated evidence must use reviewed HTTPS sources, not a self-approved manifest URL',()=>{
  for(const url of ['http://yesstyle.com/','https://yesstyle.com.evil.example/','https://user:secret@jolse.com/','https://jolse.com:8080/','https://anua.com/products/unreviewed','not a url'])assert.equal(validInciSource(url),false);
  for(const mutate of [row=>row.sources=[],row=>row.sources[0].url='https://example.com/',row=>row.sources[0].checked_at='unknown']){
    const manifest=fixture();mutate(manifest.products[0]);manifest.additional_source_urls=['https://example.com/'];
    assert.throws(()=>inciPlan(manifest,[product],[product]));
  }
});

test('all previous details, prices, stock, images and private fields are immutable',()=>{
  for(const field of ['stock','precio_clp','costs_json','tonos_json','imagen_url','publication_status','categoria','tipos_piel_json'])assert.notEqual(stableProduct(product),stableProduct({...product,[field]:'Changed'}));
  assert.notEqual(stableProduct(product),stableProduct({...product,details_json:'{"modo_uso":"Changed"}'}));
});
