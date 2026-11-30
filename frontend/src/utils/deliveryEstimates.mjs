export function validRange(range){return range && Number.isInteger(range.min) && Number.isInteger(range.max) && range.min>=0 && range.max>=range.min && range.max<=60}
export function rangeLabel(range){return validRange(range) ? `${range.min===range.max ? range.min : `${range.min} a ${range.max}`} ${range.max===1?'día hábil':'días hábiles'}` : ''}
export function deliverySummary(operations,scope){
  const preparation=operations.delivery_estimates?.preparation,transit=operations.delivery_estimates?.[scope]
  if(scope==='pickup')return {preparation:rangeLabel(preparation),transit:'',total:''}
  if(scope==='national' && operations.national_estimate_basis==='payment')return {preparation:rangeLabel(preparation),transit:'',total:rangeLabel(transit)}
  return {preparation:rangeLabel(preparation),transit:rangeLabel(transit),total:validRange(preparation)&&validRange(transit) ? rangeLabelTotal(preparation.min+transit.min,preparation.max+transit.max) : ''}
}
function rangeLabelTotal(min,max){return `${min===max?min:`${min} a ${max}`} ${max===1?'día hábil':'días hábiles'}`}
