const test=require('node:test'),assert=require('node:assert/strict');
const {sanitizeDetails,sanitizeCosts,unitCost,hydrateCommerce}=require('./productCommerce');
const {sanitizeFinanceConfig,costSnapshot,summarizeFinance}=require('./commerceFinance');
const {sanitizeOperations}=require('./storeOperations');
test('details validate types and lengths, trim text, and never fill missing information',()=>{
  assert.equal(sanitizeDetails({contenido:' 30 ml '}).contenido,'30 ml');assert.equal(sanitizeDetails().ingredientes,'');
  for(const input of [[],null,{modo_uso:123},{ingredientes:'x'.repeat(3001)},{textura:'bad\u0000'}])assert.throws(()=>sanitizeDetails(input),{code:'INVALID_COMMERCE'});
});

test('complete ingredients support long palette INCI, explicit clearing, and legacy detail shapes',()=>{
  assert.equal(Object.hasOwn(sanitizeDetails({ingredientes:'Destacados: Centella.'}),'ingredientes_completos'),false);
  const text='Water, Glycerin, Silica. '.repeat(500);
  assert.equal(sanitizeDetails({ingredientes_completos:text}).ingredientes_completos,text.trim());
  assert.equal(sanitizeDetails({ingredientes_completos:''}).ingredientes_completos,'');
  for(const value of [123,{},'x'.repeat(20001),'Water\u0000'])assert.throws(()=>sanitizeDetails({ingredientes_completos:value}),{code:'INVALID_COMMERCE'});
  const product=hydrateCommerce({details_json:JSON.stringify({ingredientes_completos:text}),costs_json:'{"base_clp":4242}'});
  assert.equal(product.details.ingredientes_completos,text.trim());assert.equal(Object.hasOwn(product,'costs'),false);
});
test('costs distinguish unknown from zero and resolve per-variant overrides',()=>{
  const costs=sanitizeCosts({base_clp:'4000',variants:{Rosa:0,Rojo:''}},['Rosa','Rojo']);
  assert.equal(unitCost({costs},'Rosa'),0);assert.equal(unitCost({costs},'Rojo'),4000);assert.equal(unitCost({}),null);
  for(const value of [-1,1.5,'abc',true,' ',Infinity])assert.throws(()=>sanitizeCosts({base_clp:value}));
  assert.throws(()=>sanitizeCosts({variants:{Otro:2000}},['Rosa']));
});
test('public hydration never exposes private costs or database JSON',()=>{
  const product={id:1,details_json:JSON.stringify({contenido:'50 ml'}),costs_json:JSON.stringify({base_clp:4242,variants:{}})};
  const publicProduct=hydrateCommerce(product);assert.equal(publicProduct.details.contenido,'50 ml');assert(!JSON.stringify(publicProduct).includes('4242'));assert(!('costs_json' in publicProduct));
  assert.equal(hydrateCommerce(product,true).costs.base_clp,4242);
});
test('snapshot preserves unknown costs/fees, zero costs and Flow rounding',()=>{
  const config=sanitizeFinanceConfig({flow_percent:'3.25',flow_fixed_clp:100});
  const items=[{producto_id:1,cantidad:2,tono_seleccionado:'Rosa',costs_json:JSON.stringify({base_clp:4000,variants:{Rosa:3500}})}];
  const snapshot=costSnapshot(items,'flow',9990,config);assert.equal(snapshot.cost_total_clp,7000);assert.equal(snapshot.fee_clp,425);
  assert.equal(costSnapshot(items,'flow',9990,sanitizeFinanceConfig()).fee_clp,null);
  assert.equal(costSnapshot([{producto_id:1,cantidad:1}],'bank_transfer',10000,config).cost_total_clp,null);
  assert.equal(costSnapshot([{producto_id:1,cantidad:1,costs:{base_clp:0}}],'cash',10000,config).cost_total_clp,0);
  assert.equal(costSnapshot(items,'other',9990,config).fee_clp,null);
  for(const flow_percent of [-1,101,1.234,true,'abc',' '])assert.throws(()=>sanitizeFinanceConfig({flow_percent}));
});
test('finance excludes shipping revenue, honors discounts and does not treat missing history as zero profit',()=>{
  const report=summarizeFinance([
    {id:1,total_clp:11000,subtotal_clp:10000,subtotal_pagado_clp:9000,envio_clp:2000,cost_total_clp:5000,fee_clp:300},
    {id:2,total_clp:10000,subtotal_clp:10000,cost_total_clp:null,fee_clp:null},
    {id:3,total_clp:0,subtotal_clp:10000,subtotal_pagado_clp:0,cost_total_clp:1000,fee_clp:0},
  ]);
  assert.equal(report.rows[0].contribution_clp,3700);assert.equal(report.rows[1].contribution_clp,null);assert.equal(report.rows[2].contribution_clp,-1000);
  assert.equal(report.summary.estimated_contribution_clp,2700);assert.equal(report.summary.complete_orders,2);assert.equal(report.summary.incomplete_orders,1);
  assert.equal(summarizeFinance([]).summary.estimated_contribution_clp,null);
});
test('delivery ranges are optional, bounded and must be ordered with both endpoints',()=>{
  assert.deepEqual(sanitizeOperations().delivery_estimates,{preparation:null,local:null,national:null});
  assert.deepEqual(sanitizeOperations({delivery_estimates:{preparation:{min:'1',max:'2'},local:{min:'',max:''}}}).delivery_estimates.preparation,{min:1,max:2});
  for(const range of [{min:1,max:''},{min:-1,max:2},{min:3,max:1},{min:1,max:61},{min:true,max:2},'bad'])assert.throws(()=>sanitizeOperations({delivery_estimates:{local:range}}));
  assert.equal(sanitizeOperations({national_estimate_basis:'payment',local_delivery_note:'Sábados o domingos'}).national_estimate_basis,'payment');
  assert.throws(()=>sanitizeOperations({national_estimate_basis:'invalid'}));
});
