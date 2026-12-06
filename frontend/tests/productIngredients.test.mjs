import test from 'node:test'
import assert from 'node:assert/strict'
import {ingredientContent,editableIngredientDetails} from '../src/utils/productIngredients.mjs'

test('legacy highlights never become a complete INCI list',()=>{
  assert.deepEqual(ingredientContent({ingredientes:'Destacados: Niacinamida y centella.'}),{summary:'Niacinamida y centella.',complete:''})
  assert.deepEqual(ingredientContent(null),{summary:'',complete:''})
})
test('a separated complete list remains distinct from highlights, including explicit empty values',()=>{
  assert.deepEqual(ingredientContent({ingredientes:'Destacados: Pantenol.',ingredientes_completos:'Water, Panthenol, Glycerin.'}),{summary:'Pantenol.',complete:'Water, Panthenol, Glycerin.'})
  assert.deepEqual(ingredientContent({ingredientes:'Pantenol.',ingredientes_completos:''}),{summary:'Pantenol.',complete:''})
})
test('full legacy lists stay complete, not relabelled as highlights or duplicated after migration',()=>{
  const list='Water, Panthenol, Glycerin.'
  assert.deepEqual(ingredientContent({ingredientes:list}),{summary:'',complete:list})
  assert.deepEqual(ingredientContent({ingredientes:list+'\n\nLegacy disclaimer.',ingredientes_completos:list}),{summary:'',complete:list})
})
test('obsolete external palette links do not replace the full tab',()=>{
  const value='Destacados: Mica y sílice.\n\nINCI completo por sombra de NO1:\nhttps://www.yesstyle.com/en/info.html/pid.123'
  assert.deepEqual(ingredientContent({ingredientes:value,ingredientes_completos:'NO1: Mica, Silica, Talc.'}),{summary:'Mica y sílice.',complete:'NO1: Mica, Silica, Talc.'})
})
test('admin editing separates both fields without discarding other details or changing the source object',()=>{
  const details={contenido:'30 ml',ingredientes:'Water, Glycerin.'},before=JSON.stringify(details)
  assert.deepEqual(editableIngredientDetails(details),{contenido:'30 ml',ingredientes:'',ingredientes_completos:'Water, Glycerin.'})
  assert.equal(JSON.stringify(details),before)
  assert.equal(editableIngredientDetails({ingredientes:'Destacados: Centella.'}).ingredientes,'Destacados: Centella.')
})
