import test from 'node:test'
import assert from 'node:assert/strict'
import {deliverySummary,rangeLabel} from '../src/utils/deliveryEstimates.mjs'
test('delivery distinguishes preparation, transit, pickup and unknown periods',()=>{
  const config={delivery_estimates:{preparation:{min:1,max:2},local:{min:1,max:1},national:{min:3,max:5}}}
  assert.equal(deliverySummary(config,'local').total,'2 a 3 días hábiles')
  assert.equal(deliverySummary(config,'national').total,'4 a 7 días hábiles')
  assert.deepEqual(deliverySummary(config,'pickup'),{preparation:'1 a 2 días hábiles',transit:'',total:''})
  assert.equal(deliverySummary({},'national').total,'')
  assert.deepEqual(deliverySummary({delivery_estimates:{national:{min:2,max:5}},national_estimate_basis:'payment'},'national'),{preparation:'',transit:'',total:'2 a 5 días hábiles'})
  assert.equal(rangeLabel({min:1,max:1}),'1 día hábil')
  assert.equal(rangeLabel({min:4,max:2}),'')
})
