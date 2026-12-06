require('dotenv').config();
const assert=require('node:assert/strict');
const {detailsUpdateSql}=require('../lib/productCommerce');
const {getPool,sql}=require('../config/db');
(async()=>{
  const pool=await getPool(),long='Water, Glycerin, Silica. '.repeat(400),stored={contenido:'30 ml',ingredientes_completos:long};
  for(const [input,hasComplete,expected]of [
    [{contenido:'50 ml'},false,{contenido:'50 ml',ingredientes_completos:long}],
    [{contenido:'50 ml',ingredientes_completos:''},true,{contenido:'50 ml',ingredientes_completos:''}],
    [{ingredientes_completos:'Water, Panthenol.'},true,{ingredientes_completos:'Water, Panthenol.'}],
    [null,false,stored],
  ]){
    const result=await pool.request().input('stored',sql.NVarChar(sql.MAX),JSON.stringify(stored))
      .input('details_json',sql.NVarChar(sql.MAX),input?JSON.stringify(input):null).input('has_complete_ingredients',sql.Bit,hasComplete)
      .query(`SELECT ${detailsUpdateSql} AS updated FROM (SELECT @stored AS details_json) AS products`);
    assert.deepEqual(JSON.parse(result.recordset[0].updated),expected);
  }
  console.log('PASS: exact production SQL retains >4000-character INCI for older admin tabs, supports explicit clearing/new values, and preserves omitted details. Read-only expressions; no table updates.');
})().catch(error=>{console.error(error.message);process.exitCode=1;}).finally(()=>sql.close());
