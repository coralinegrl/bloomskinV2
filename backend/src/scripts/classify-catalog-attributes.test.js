const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { classificationPlan, validSource, stableProduct } = require('./classify-catalog-attributes');
const root = path.resolve(__dirname, '../../..');
const catalog = require(path.join(root, 'database/research/catalog-identities-2026-11-30.json'));
const research = require(path.join(root, 'database/research/skin-classification-2026-11-30.json'));
const source = 'https://www.yesstyle.com/en/info.html/pid.1137372821';
const fixture = () => ({version:1, taxonomy:{skin:{A:'Todo tipo de piel',S:'Sensible'},needs:{hyd:'Hydration'}}, products:[{ids:[1],skin:'A',needs:'hyd',url:source,status:'verified',evidence:'Explicit retailer benefits.'}]});
const product = {id:1,marca:'Brand',nombre:'Product',stock:8,precio_clp:12000};

test('all 171 catalog identities are reviewed, with attributable sources or explicit pending status', () => {
  const plan = classificationPlan(research, catalog, catalog);
  assert.equal(plan.reviewed, 171);
  assert.equal(plan.changes.length, 156);
  assert.equal(plan.notApplicable.length, 9);
  assert.deepEqual(plan.pending.sort((a,b)=>a-b), [48,67,82,113,130,155]);
  assert.deepEqual(plan.unreviewed, []);
});

test('only allowed HTTPS retailer hosts pass, not lookalikes or credential-bearing URLs', () => {
  for (const url of [source,'https://jolse.com/product/test/123/','https://global.oliveyoung.com/product/detail?prdtNo=test']) assert.ok(validSource(url));
  for (const url of ['http://yesstyle.com/test','https://yesstyle.com.evil.example/test','https://evil.example/yesstyle.com','https://admin:secret@jolse.com/product/test/1/','https://jolse.com:8443/test','not a url']) assert.equal(validSource(url),false);
});

test('label additions preserve existing labels, do not mutate products, and are idempotent', () => {
  const live = {...product,tipos_piel_json:'["Sensible"]',necesidades_json:'["Existing"]'};
  const before = JSON.stringify(live);
  const {changes} = classificationPlan(fixture(),[product],[live]);
  assert.deepEqual(changes[0].tipos_piel,['Sensible','Todo tipo de piel']);
  assert.deepEqual(changes[0].necesidades,['Existing','Hydration']);
  assert.equal(JSON.stringify(live),before);
  const applied = {...live,tipos_piel_json:JSON.stringify(changes[0].tipos_piel),necesidades_json:JSON.stringify(changes[0].necesidades)};
  assert.equal(classificationPlan(fixture(),[product],[applied]).changes.length,0);
});

test('pending and non-facial items never receive inferred facial labels', () => {
  for (const status of ['not_found','needs_identity','not_applicable']) {
    const manifest = fixture();
    Object.assign(manifest.products[0],{status,skin:'',needs:''});
    const plan = classificationPlan(manifest,[product],[product]);
    assert.equal(plan.changes.length,0);
    manifest.products[0].skin='S';
    assert.throws(()=>classificationPlan(manifest,[product],[product]),/cannot introduce/);
  }
});

test('renamed, duplicated, missing, extra and unknown-code products block writes', () => {
  for (const field of ['nombre','marca']) assert.throws(()=>classificationPlan(fixture(),[product],[{...product,[field]:'Changed'}]),/changed identity/);
  assert.throws(()=>classificationPlan(fixture(),[product],[]),/changed identity/);
  assert.throws(()=>classificationPlan(fixture(),[product],[product,{...product,id:2}]),/coverage changed/);
  const repeated=fixture(); repeated.products.push({...repeated.products[0]});
  assert.throws(()=>classificationPlan(repeated,[product],[product]),/repeated/);
  const unknown=fixture(); unknown.products[0].skin='D';
  assert.throws(()=>classificationPlan(unknown,[product],[product]),/Unknown classification/);
  const empty=fixture(); empty.products[0].skin=''; empty.products[0].needs='';
  assert.throws(()=>classificationPlan(empty,[product],[product]),/supported label/);
});

test('unapproved evidence and missing evidence reject a verified classification', () => {
  for (const patch of [{url:'https://other-shop.example/product'},{additional_sources:['https://other.example/test']},{evidence:''},{status:'guessed'}]) {
    const manifest=fixture(); Object.assign(manifest.products[0],patch);
    assert.throws(()=>classificationPlan(manifest,[product],[product]));
  }
});

test('attribute-only stability includes stock, prices, variants, private costs and all other fields', () => {
  const before={...product,costs_json:'{"secret":8}',tonos_json:'["A"]'};
  assert.equal(stableProduct(before),stableProduct({...before,tipos_piel_json:'["Seca"]',necesidades_json:'["Hydration"]'}));
  for (const field of ['stock','precio_clp','costs_json','tonos_json']) assert.notEqual(stableProduct(before),stableProduct({...before,[field]:'changed'}));
});

test('real researched labels work in combined customer filters without assuming sensitive skin', async () => {
  const {matchesProductAttributes,attributeFilterOptions}=await import('../../../frontend/src/utils/catalogFilters.mjs');
  const plan=classificationPlan(research,catalog,catalog);
  const get=id=>plan.changes.find(row=>row.id===id);
  assert.ok(matchesProductAttributes(get(169),'seca','hidratacion'));
  assert.equal(matchesProductAttributes(get(169),'sensible','hidratacion'),false);
  assert.ok(matchesProductAttributes(get(88),'sensible','hidratacion'));
  assert.equal(matchesProductAttributes(get(114),'sensible','all'),false);
  assert.ok(attributeFilterOptions(plan.changes,'necesidades','all','All').some(option=>option.value==='manchas y tono desigual'));
});
