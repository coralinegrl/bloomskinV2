const highlighted=/^Destacados:\s*/i

export function ingredientContent(details={}){
  details=details&&typeof details==='object'?details:{}
  const legacy=String(details.ingredientes||'').trim()
  const separated=Object.hasOwn(details,'ingredientes_completos')
  const complete=separated?String(details.ingredientes_completos||'').trim():highlighted.test(legacy)?'':legacy
  const duplicateLegacy=separated&&complete&&!highlighted.test(legacy)&&legacy.includes(complete)
  const summary=!duplicateLegacy&&(separated||highlighted.test(legacy))?legacy.replace(highlighted,'').split(/\n\nINCI completo por sombra/)[0].trim():''
  return {summary,complete}
}

export function editableIngredientDetails(details={}){
  const {summary,complete}=ingredientContent(details)
  return {...details,ingredientes:summary?'Destacados: '+summary:'',ingredientes_completos:complete}
}
