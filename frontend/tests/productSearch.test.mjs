import test from 'node:test'
import assert from 'node:assert/strict'
import {productSuggestions} from '../src/utils/productSearch.mjs'

const products=[
  {id:1,nombre:'Sérum facial',marca:'Beauty of Joseon',categoria:'Serums',stock:3,descripcion:'Hidratación intensa',tipos_piel:['Piel sensible'],necesidades:['Barrera cutánea']},
  {id:2,nombre:'Crema con sérum',marca:'Celimax',categoria:'Cremas',stock:2},
  {id:3,nombre:'Limpiador suave',marca:'Beauty of Joseon',categoria:'Limpieza',stock:0},
]
test('matches accents, case, whitespace and words across product fields',()=>{
  assert.deepEqual(productSuggestions(products,'  SERUM   joseon ').map(p=>p.id),[1])
  for(const query of ['hidratacion','piel sensible','barrera cutanea','serums'])assert.equal(productSuggestions(products,query)[0].id,1)
  assert.deepEqual(productSuggestions(products,'joseon inexistente'),[])
})
test('ranks names first and keeps sold-out products discoverable',()=>{
  assert.deepEqual(productSuggestions(products,'serum').map(p=>p.id),[1,2])
  assert.deepEqual(productSuggestions(products,'joseon').map(p=>p.id),[1,3])
})
test('ignores invalid, inactive and draft entries and bounds results',()=>{
  const hidden=[null,{...products[0],id:undefined},{...products[0],id:'undefined'},{...products[0],id:0},{...products[0],activo:false},{...products[0],activo:0},{...products[0],publication_status:'draft'},{...products[0],nombre:''}]
  assert.deepEqual(productSuggestions(hidden,'serum'),[])
  assert.deepEqual(productSuggestions(products,'   '),[])
  assert.deepEqual(productSuggestions(null,'serum'),[])
  assert.equal(productSuggestions(products,'serum',1).length,1)
  assert.equal(productSuggestions(Array.from({length:20},(_,i)=>({...products[0],id:i+1})),'serum').length,6)
})
