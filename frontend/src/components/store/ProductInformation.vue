<template>
  <section v-if="hasContent" class="product-information" aria-label="Ficha del producto">
    <h2>Conoce tu producto</h2>
    <div class="product-information-grid">
      <dl>
        <template v-for="item in facts" :key="item.label"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></template>
      </dl>
      <div class="product-information-sections">
        <details v-if="product.details?.modo_uso" open>
          <summary>Cómo usarlo<ChevronDown :size="18" aria-hidden="true"/></summary>
          <p>{{ product.details.modo_uso }}</p>
        </details>
        <details v-if="ingredients.summary || ingredients.complete" class="ingredients-section">
          <summary>Ingredientes<ChevronDown :size="18" aria-hidden="true"/></summary>
          <div class="ingredient-tabs" role="tablist" aria-label="Ingredientes del producto">
            <button v-for="(tab,index) in tabs" :id="panelId+'-tab-'+tab.key" :key="tab.key" type="button" role="tab"
              :aria-selected="activeTab===tab.key" :aria-controls="panelId+'-panel-'+tab.key" :tabindex="activeTab===tab.key?0:-1"
              @click="activeTab=tab.key" @keydown="moveTab($event,index)">{{ tab.label }}</button>
          </div>
          <div v-for="tab in tabs" v-show="activeTab===tab.key" :id="panelId+'-panel-'+tab.key" :key="tab.key" class="ingredient-panel"
            role="tabpanel" :aria-labelledby="panelId+'-tab-'+tab.key" tabindex="0">
            <p v-if="tab.key==='summary'">{{ ingredients.summary }}</p>
            <p v-else-if="ingredients.complete" class="full-ingredient-list">{{ ingredients.complete }}</p>
            <p v-else class="ingredient-empty">Lista completa pendiente de confirmar.</p>
          </div>
        </details>
        <details v-if="product.details?.precauciones" open>
          <summary>Precauciones<ChevronDown :size="18" aria-hidden="true"/></summary>
          <p>{{ product.details.precauciones }}</p>
        </details>
      </div>
    </div>
  </section>
</template>
<script setup>
import {computed,ref,watch} from 'vue'
import {ChevronDown} from 'lucide-vue-next'
import {ingredientContent} from '../../utils/productIngredients.mjs'
const props=defineProps({product:{type:Object,required:true}})
const panelId='ingredients-'+Math.random().toString(36).slice(2)
const activeTab=ref('summary')
const ingredients=computed(()=>ingredientContent(props.product.details))
const tabs=computed(()=>[...(ingredients.value.summary?[{key:'summary',label:'Destacados'}]:[]),{key:'complete',label:'Ingredientes completos'}])
watch([()=>props.product.id,()=>ingredients.value.summary,()=>ingredients.value.complete],()=>{activeTab.value=ingredients.value.summary?'summary':'complete'},{immediate:true})
const facts=computed(()=>[
  {label:'Contenido',value:props.product.details?.contenido},{label:'Textura',value:props.product.details?.textura},
  {label:'Tipo de piel',value:(props.product.tipos_piel||[]).join(', ')},{label:'Necesidades',value:(props.product.necesidades||[]).join(', ')},
  {label:'Paso de la rutina',value:props.product.details?.paso_rutina},
].filter(item=>item.value))
const hasContent=computed(()=>facts.value.length||props.product.details?.modo_uso||ingredients.value.summary||ingredients.value.complete||props.product.details?.precauciones)
function moveTab(event,index){
  const count=tabs.value.length
  const target=event.key==='Home'?0:event.key==='End'?count-1:event.key==='ArrowRight'?(index+1)%count:event.key==='ArrowLeft'?(index+count-1)%count:null
  if(target===null)return
  event.preventDefault()
  activeTab.value=tabs.value[target].key
  document.getElementById(panelId+'-tab-'+activeTab.value)?.focus()
}
</script>
<style scoped>
.product-information{border-top:1px solid var(--line-soft);margin:36px 0;padding:28px 0 0;color:var(--dark)}
h2{font-family:'Cormorant Garamond',serif;font-size:28px;font-weight:500;line-height:1.2;margin:0 0 24px}
.product-information-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px}
dl{display:grid;grid-template-columns:minmax(100px,.45fr) minmax(0,1fr);gap:12px 20px;margin:0;align-content:start;font-size:14px;line-height:1.6}
dt{color:var(--text-muted)}dd{margin:0;overflow-wrap:anywhere;white-space:pre-line}
.product-information-sections{min-width:0}details{border-top:1px solid var(--line-soft)}details:last-child{border-bottom:1px solid var(--line-soft)}
summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;cursor:pointer;font-size:15px;list-style:none}
summary::-webkit-details-marker{display:none}summary svg{flex-shrink:0}details[open]>summary svg{transform:rotate(180deg)}
p{font-size:14px;line-height:1.8;white-space:pre-line;overflow-wrap:anywhere;margin:0 0 20px;color:var(--dark-mid)}
.ingredient-tabs{display:flex;gap:16px;border-bottom:1px solid var(--line-soft);margin:0 0 18px}
.ingredient-tabs button{flex:0 1 auto;min-width:0;min-height:48px;padding:10px 0;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--text-muted);font:inherit;font-size:14px;line-height:1.4;text-align:left;cursor:pointer}
.ingredient-tabs button[aria-selected="true"]{border-bottom-color:var(--rose-dark);color:var(--rose-dark);font-weight:500}
.ingredient-panel{min-width:0}.ingredient-empty{color:var(--text-muted)}
summary:focus-visible,.ingredient-tabs button:focus-visible,.ingredient-panel:focus-visible{outline:2px solid var(--rose-dark);outline-offset:3px}
@media(max-width:720px){.product-information-grid{grid-template-columns:1fr;gap:24px}h2{font-size:26px}.product-information{margin-top:28px}dl{gap:10px 16px}.ingredient-tabs{gap:14px}}
</style>
