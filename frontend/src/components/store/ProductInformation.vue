<template>
  <section v-if="hasContent" class="product-information" aria-label="Ficha del producto">
    <h2>Conoce tu producto</h2>
    <div class="product-information-grid"><dl><template v-for="item in facts" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></template></dl><div class="product-information-sections"><details v-for="item in sections" :key="item.key" :open="item.key==='modo_uso' || item.key==='precauciones'"><summary>{{ item.label }}<ChevronDown :size="18" aria-hidden="true"/></summary><p><template v-for="(part,index) in item.parts" :key="index"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer">Ver lista INCI completa en YesStyle</a><template v-else>{{ part.text }}</template></template></p><p v-if="item.highlighted" class="ingredient-note">Este resumen no es la lista INCI completa. Revisa los ingredientes del envase de tu presentación, especialmente si tienes alergias.</p></details></div></div>
  </section>
</template>
<script setup>
import {computed} from 'vue'
import {ChevronDown} from 'lucide-vue-next'
const props=defineProps({product:{type:Object,required:true}})
function ingredientParts(value){
  return value.split(/(https:\/\/[^\s]+)/).map(text=>{
    try{
      const url=new URL(text)
      if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&(url.hostname==='yesstyle.com'||url.hostname==='www.yesstyle.com')&&/\/info\.html\/pid\.\d+$/.test(url.pathname))return {href:url.href}
    }catch{}
    return {text}
  })
}
const facts=computed(()=>[
  {label:'Contenido',value:props.product.details?.contenido},{label:'Textura',value:props.product.details?.textura},
  {label:'Tipo de piel',value:(props.product.tipos_piel || []).join(', ')},{label:'Necesidades',value:(props.product.necesidades || []).join(', ')},{label:'Paso de la rutina',value:props.product.details?.paso_rutina},
].filter(item=>item.value))
const sections=computed(()=>[{key:'modo_uso',label:'Cómo usarlo'},{key:'ingredientes',label:'Ingredientes'},{key:'precauciones',label:'Precauciones'}].map(item=>{
  const value=props.product.details?.[item.key] || ''
  const highlighted=item.key==='ingredientes' && /^Destacados:\s*/.test(value)
  const displayValue=highlighted?value.replace(/^Destacados:\s*/,''):value
  return {...item,label:highlighted?'Ingredientes destacados':item.label,highlighted,value,parts:item.key==='ingredientes'?ingredientParts(displayValue):[{text:displayValue}]}
}).filter(item=>item.value))
const hasContent=computed(()=>facts.value.length || sections.value.length)
</script>
<style scoped>.ingredient-note{padding-left:12px;border-left:2px solid var(--line-soft);font-size:13px;color:var(--text-muted)}a{color:var(--rose-dark);text-decoration:underline;text-underline-offset:3px}a:focus-visible{outline:2px solid var(--rose-dark);outline-offset:3px}</style>
<style scoped>
.product-information{border-top:1px solid var(--line-soft);margin:36px 0;padding:28px 0 0;color:var(--dark)}h2{font-family:'Cormorant Garamond',serif;font-size:28px;font-weight:500;line-height:1.2;margin:0 0 24px}.product-information-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px}dl{display:grid;grid-template-columns:minmax(100px,.45fr) minmax(0,1fr);gap:12px 20px;margin:0;align-content:start;font-size:14px;line-height:1.6}dt{color:var(--text-muted)}dd{margin:0;overflow-wrap:anywhere;white-space:pre-line}.product-information-sections{min-width:0}details{border-top:1px solid var(--line-soft)}details:last-child{border-bottom:1px solid var(--line-soft)}summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;cursor:pointer;font-size:15px;list-style:none}summary::-webkit-details-marker{display:none}summary svg{flex-shrink:0}details[open] summary svg{transform:rotate(180deg)}p{font-size:14px;line-height:1.8;white-space:pre-line;overflow-wrap:anywhere;margin:0 0 20px;color:var(--dark-mid)}summary:focus-visible{outline:2px solid var(--rose-dark);outline-offset:2px}@media(max-width:720px){.product-information-grid{grid-template-columns:1fr;gap:24px}h2{font-size:26px}.product-information{margin-top:28px}dl{gap:10px 16px}}
</style>
