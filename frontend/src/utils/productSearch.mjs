import {attributeKey as normalizeSearch} from './catalogFilters.mjs'

export function productSuggestions(products,query,limit=6){
  const phrase=normalizeSearch(query).replace(/\s+/g,' ')
  if(!phrase)return []
  const terms=phrase.split(' ')
  return (Array.isArray(products)?products:[]).flatMap(product=>{
    if(!Number.isSafeInteger(Number(product?.id)) || Number(product.id)<1 || !String(product.nombre || '').trim() || product.activo===false || product.activo===0 || product.publication_status==='draft')return []
    const name=normalizeSearch(product.nombre),brand=normalizeSearch(product.marca),category=normalizeSearch(product.categoria)
    const attributes=[...(Array.isArray(product.tipos_piel)?product.tipos_piel:[]),...(Array.isArray(product.necesidades)?product.necesidades:[])].filter(value=>typeof value==='string').join(' ')
    const haystack=[name,brand,category,normalizeSearch(product.descripcion),normalizeSearch(attributes)].join(' ')
    if(!terms.every(term=>haystack.includes(term)))return []
    let score=name===phrase?600:name.startsWith(phrase)?300:name.includes(phrase)?180:0
    if(brand===phrase)score+=120
    else if(brand.startsWith(phrase))score+=70
    score+=terms.reduce((sum,term)=>sum+(name.split(/\s+/).some(word=>word.startsWith(term))?24:name.includes(term)?12:brand.includes(term)?8:2),0)
    return [{product,score}]
  }).sort((a,b)=>b.score-a.score || Number(Number(b.product.stock)>0)-Number(Number(a.product.stock)>0) || String(a.product.nombre).localeCompare(String(b.product.nombre),'es'))
    .slice(0,Math.max(1,Math.min(10,Number(limit)||6))).map(entry=>entry.product)
}
