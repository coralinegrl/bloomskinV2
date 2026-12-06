const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {buildChristmasPromotion}=require('../lib/discounts');
const now=new Date('2026-12-05T12:00:00Z');
const season={christmas_active:true,christmas_ends_at:'2026-12-26T03:00:00.000Z'};
const fixture=()=>({id:9,code:'NAVIDAD10',name:'Private campaign',description:'Internal notes',discount_percent:10,min_subtotal_clp:9990,max_uses:null,used_count:1,active:true,starts_at:'2026-11-29T08:00:00Z',ends_at:'2026-12-31T07:59:59.999Z'});

test('promotion projects only public terms and does not consume or mutate the coupon',()=>{
  const row=fixture(),before=JSON.stringify(row);
  assert.deepEqual(buildChristmasPromotion(row,season,now),{code:'NAVIDAD10',discount_percent:10,min_subtotal_clp:9990,ends_at:season.christmas_ends_at});
  assert.equal(JSON.stringify(row),before);
});
test('real percent and minimum are reflected without hardcoding an offer',()=>{
  assert.equal(buildChristmasPromotion({...fixture(),discount_percent:15,min_subtotal_clp:20000},season,now).discount_percent,15);
  assert.equal(buildChristmasPromotion({...fixture(),min_subtotal_clp:20000},season,now).min_subtotal_clp,20000);
  assert.equal(buildChristmasPromotion({...fixture(),discount_percent:1,min_subtotal_clp:null},season,now).min_subtotal_clp,0);
});
test('missing, inactive, exhausted, future and expired codes are never advertised',()=>{
  for(const row of [null,{...fixture(),active:false},{...fixture(),max_uses:1,used_count:1},{...fixture(),starts_at:'2026-12-06T00:00:00Z'},{...fixture(),ends_at:'2026-12-04T23:59:59Z'},{...fixture(),discount_percent:0}])assert.equal(buildChristmasPromotion(row,season,now),null);
});
test('promotion ends at the earlier of coupon expiry or December 26 midnight in Chile',()=>{
  const ends_at='2026-12-10T15:00:00.000Z';
  assert.equal(buildChristmasPromotion({...fixture(),ends_at},season,now).ends_at,ends_at);
  assert.equal(buildChristmasPromotion({...fixture(),ends_at:null},season,now).ends_at,season.christmas_ends_at);
  assert.equal(buildChristmasPromotion(fixture(),season,new Date(season.christmas_ends_at)),null);
  assert.equal(buildChristmasPromotion(fixture(),{...season,christmas_active:false},now),null);
  assert.equal(buildChristmasPromotion(fixture(),{...season,christmas_ends_at:'invalid'},now),null);
  assert.equal(buildChristmasPromotion({...fixture(),ends_at:'invalid'},season,now),null);
});

function routerFixture(){
  const filename=path.join(__dirname,'descuentos.js'),localRequire=createRequire(filename);
  const state={row:fixture(),enabled:true,fail:false,calls:[]};
  const auth=()=>{};
  const pool={request(){const inputs={};return {
    input(name,_type,value){inputs[name]=value;return this;},
    async query(query){state.calls.push({query,inputs});return {recordset:state.row?[state.row]:[]};},
  };}};
  const customRequire=name=>{
    if(name==='../config/db')return {sql:localRequire('../config/db').sql,getPool:async()=>{if(state.fail)throw Error('QA unavailable');return pool;}};
    if(name==='../middleware/auth')return {requireAdminAuth:auth};
    if(name==='../lib/siteSettings')return {readSettings:()=>({operations:{christmas_enabled:state.enabled,christmas_ends_at:season.christmas_ends_at}})};
    if(name==='../lib/discounts')return {...localRequire(name),ensureDiscountSchema:async()=>{throw Error('GET promotion must not migrate or update orders');}};
    return localRequire(name);
  };
  class FixedDate extends Date{constructor(...args){super(...(args.length?args:[now.getTime()]));}static now(){return now.getTime();}}
  const module={exports:{}};
  vm.runInNewContext('(function(require,module,console){'+fs.readFileSync(filename,'utf8')+'\n})',{Date:FixedDate},{filename})(customRequire,module,{error(){}});
  const router=module.exports;
  async function invoke(){
    const res={statusCode:200,headers:{},set(name,value){this.headers[name]=value;return this;},status(code){this.statusCode=code;return this;},json(value){this.body=value;return this;}};
    const route=router.stack.find(layer=>layer.route?.path==='/promotion').route;
    assert.equal(route.stack.length,1,'Promotion must be public without exposing the admin list');
    await route.stack[0].handle({query:{code:'PRIVATE_CODE'}},res);return res;
  }
  return {state,router,auth,invoke};
}
test('public promotion GET is read-only, parameterized, uncached and excludes private data',async()=>{
  const {state,invoke}=routerFixture(),res=await invoke();
  assert.equal(res.statusCode,200);assert.equal(res.headers['Cache-Control'],'no-store');
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)),{promotion:buildChristmasPromotion(fixture(),season,now)});
  assert.equal(state.calls.length,1);
  assert.match(state.calls[0].query,/SELECT/);assert.match(state.calls[0].query,/WHERE code = @code/);
  assert.doesNotMatch(state.calls[0].query,/\b(?:INSERT|UPDATE|DELETE|ALTER|CREATE)\b/i);
  assert.deepEqual(state.calls[0].inputs,{code:'NAVIDAD10'});
  assert.equal(state.row.used_count,1);
});
test('promotion hides on exhaustion, disabled season and database failure',async()=>{
  const {state,invoke}=routerFixture();state.row.max_uses=1;
  assert.equal((await invoke()).body.promotion,null);
  state.enabled=false;state.calls=[];assert.equal((await invoke()).body.promotion,null);assert.equal(state.calls.length,0);
  state.enabled=true;state.fail=true;const result=await invoke();assert.equal(result.statusCode,503);assert.equal(result.body.promotion,null);
});
test('admin list and discount mutations retain their authentication middleware',()=>{
  const {router,auth}=routerFixture();
  for(const layer of router.stack.filter(layer=>layer.route)){
    const route=layer.route;
    if(['/promotion','/validate'].includes(route.path))continue;
    assert.equal(route.stack[0].handle,auth,route.path+' must remain admin-only');
  }
});
