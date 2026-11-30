<template>
  <div ref="root" class="product-search" @focusout="handleFocusOut">
    <form class="search-bar" role="search" @submit.prevent="submitSearch">
      <button class="search-submit" type="submit" aria-label="Buscar" title="Buscar"><Search :size="16" aria-hidden="true"/></button>
      <input ref="input" :value="query" type="search" role="combobox" aria-label="Buscar productos" :placeholder="placeholder" autocomplete="off" autocapitalize="off" :spellcheck="false" enterkeyhint="search" maxlength="160" aria-autocomplete="list" aria-haspopup="listbox" :aria-expanded="isOpen" :aria-controls="isOpen?listId:undefined" :aria-activedescendant="activeDescendant" :aria-busy="catalog.loading" @input="handleInput" @focus="handleFocus" @keydown="handleKeydown" @compositionstart="composing=true" @compositionend="composing=false">
      <button v-if="query" class="search-clear" type="button" aria-label="Limpiar búsqueda" title="Limpiar búsqueda" @click="clearSearch"><X :size="16" aria-hidden="true"/></button>
    </form>
    <section v-if="isOpen" class="search-dropdown" :class="{'search-dropdown--compact':panelHeight<180}" :style="{maxHeight:`${panelHeight}px`}" aria-label="Sugerencias de búsqueda">
      <div class="search-dropdown-heading"><span>Productos</span><span v-if="!catalog.loading && !catalog.error">{{ matches.length ? `${matches.length} sugerencia${matches.length===1?'':'s'}` : 'Sin coincidencias' }}</span></div>
      <ul :id="listId" class="search-options" role="listbox" aria-label="Productos sugeridos">
        <li v-for="(product,index) in displayedMatches" :key="product.id" role="presentation">
          <a :id="optionId(index)" :href="productLink(product)" role="option" :aria-selected="activeIndex===index" :aria-label="optionLabel(product)" tabindex="-1" class="search-result" :class="{active:activeIndex===index}" @mousedown.prevent @pointerenter="event=>{if(event.pointerType==='mouse')activeIndex=index}" @click="chooseProduct($event,product)">
            <span class="search-result-image"><img v-if="product.imagen_url && !brokenImages.has(product.id)" :src="resolveAssetUrl(product.imagen_url)" :alt="product.nombre" width="48" height="48" decoding="async" @error="markBroken(product.id)"><ImageIcon v-else :size="22" aria-hidden="true"/></span>
            <span class="search-result-copy"><strong class="search-result-name" :title="product.nombre">{{ product.nombre }}</strong><span class="search-result-brand">{{ product.marca }}<template v-if="product.categoria"> · {{ product.categoria }}</template></span><span class="search-result-bottom"><strong>{{ priceLabel(product) }}</strong><span v-if="Number(product.stock)===0" class="search-result-out">Agotado</span><span v-else-if="product.usa_tonos" class="search-result-types">Elegir tipo</span></span></span>
          </a>
        </li>
      </ul>
      <div v-if="catalog.error" class="search-state search-state--error" role="alert"><span>{{ catalog.error }}</span><button type="button" @mousedown.prevent @click="retrySearch"><RotateCw :size="15" aria-hidden="true"/> Reintentar</button></div>
      <div v-else-if="catalog.loading" class="search-state" role="status"><LoaderCircle :size="18" class="search-loading-icon" aria-hidden="true"/> Buscando productos…</div>
      <div v-else-if="!matches.length" class="search-state" role="status">No encontramos productos con esa búsqueda.</div>
      <button type="button" class="search-all-results" @mousedown.prevent @click="submitSearch"><span>Ver todos los resultados</span><ArrowUpRight :size="17" aria-hidden="true"/></button>
    </section>
  </div>
</template>
<script setup>
import {computed,getCurrentInstance,nextTick,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {Search,X,Image as ImageIcon,RotateCw,LoaderCircle,ArrowUpRight} from 'lucide-vue-next'
import {resolveAssetUrl} from '../../api/index.js'
import {useProductSearchStore} from '../../stores/productSearch.js'
import {normalizeSearch} from '../../utils/browserStorage.js'
import {productSuggestions} from '../../utils/productSearch.mjs'
import {catalogProductPrice} from '../../utils/catalogFilters.mjs'
import {variantDisplay} from '../../utils/productVariants.mjs'

const props=defineProps({modelValue:{type:String,default:''},placeholder:{type:String,default:'Buscar productos...'}})
const emit=defineEmits(['update:modelValue','submit','select','focus'])
const catalog=useProductSearchStore(),router=useRouter(),route=useRoute()
const root=ref(null),input=ref(null),query=ref(props.modelValue),focused=ref(false),dismissed=ref(false),activeIndex=ref(-1),composing=ref(false),panelHeight=ref(460),brokenImages=ref(new Set())
const listId=`product-search-${getCurrentInstance().uid}`
const matches=computed(()=>productSuggestions(catalog.products,query.value))
const displayedMatches=computed(()=>catalog.loading || catalog.error?[]:matches.value)
const isOpen=computed(()=>focused.value&&!dismissed.value&&Boolean(normalizeSearch(query.value)))
const optionId=index=>`${listId}-option-${index}`
const activeDescendant=computed(()=>isOpen.value&&displayedMatches.value[activeIndex.value]?optionId(activeIndex.value):undefined)
const money=new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0})
const productLink=product=>router.resolve({name:'product-detail',params:{id:product.id}}).href
function priceLabel(product){
  const price=catalogProductPrice(product)
  if(!Number.isFinite(price))return 'Ver detalle'
  const prices=product.usa_tonos?(product.tonos || []).map(tone=>Number(variantDisplay(product,tone).precio_clp)):[price]
  return `${new Set(prices).size>1?'Desde ':''}${money.format(price)}`
}
const optionLabel=product=>`${product.nombre}, ${product.marca || 'Bloomskin'}, ${priceLabel(product)}${Number(product.stock)===0?', agotado':''}`
function updatePanelHeight(){
  if(!root.value || !isOpen.value)return
  const viewport=window.visualViewport,bottom=viewport?viewport.offsetTop+viewport.height:window.innerHeight
  panelHeight.value=Math.max(96,Math.min(480,bottom-root.value.getBoundingClientRect().bottom-12))
}
function close(){dismissed.value=true;activeIndex.value=-1}
function handleFocus(){focused.value=true;dismissed.value=false;emit('focus');void catalog.load();void nextTick(updatePanelHeight)}
function handleInput(event){query.value=event.target.value;activeIndex.value=-1;dismissed.value=false;emit('update:modelValue',query.value);void catalog.load();void nextTick(updatePanelHeight)}
function handleFocusOut(event){if(!root.value?.contains(event.relatedTarget)){focused.value=false;close()}}
function handleOutside(event){if(!root.value?.contains(event.target))close()}
function clearSearch(){query.value='';emit('update:modelValue','');close();input.value?.focus()}
function retrySearch(){input.value?.focus();dismissed.value=false;void catalog.load({force:true})}
function select(product){close();emit('select',product)}
function chooseProduct(event,product){if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;event.preventDefault();select(product)}
function submitSearch(){if(composing.value)return;close();emit('submit')}
function markBroken(id){brokenImages.value=new Set([...brokenImages.value,id])}
function handleKeydown(event){
  if(event.isComposing || composing.value)return
  if(event.key==='Escape'&&isOpen.value){event.preventDefault();event.stopPropagation();close();return}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    if(!normalizeSearch(query.value))return
    event.preventDefault();dismissed.value=false;void nextTick(updatePanelHeight)
    const size=displayedMatches.value.length;if(!size)return
    activeIndex.value=event.key==='ArrowDown'?(activeIndex.value+1)%size:activeIndex.value<0?size-1:(activeIndex.value+size-1)%size
    void nextTick(()=>document.getElementById(optionId(activeIndex.value))?.scrollIntoView({block:'nearest'}));return
  }
  if(event.key==='Enter'){event.preventDefault();const product=isOpen.value?displayedMatches.value[activeIndex.value]:null;if(product)select(product);else submitSearch()}
}
watch(()=>props.modelValue,value=>{query.value=value})
watch(()=>route.path,()=>{focused.value=false;close()})
watch(()=>displayedMatches.value.map(product=>product.id).join('|'),()=>{activeIndex.value=-1})
onMounted(()=>{
  document.addEventListener('pointerdown',handleOutside)
  window.addEventListener('resize',updatePanelHeight)
  window.addEventListener('scroll',updatePanelHeight,true)
  window.visualViewport?.addEventListener('resize',updatePanelHeight)
  window.visualViewport?.addEventListener('scroll',updatePanelHeight)
})
onBeforeUnmount(()=>{
  document.removeEventListener('pointerdown',handleOutside)
  window.removeEventListener('resize',updatePanelHeight)
  window.removeEventListener('scroll',updatePanelHeight,true)
  window.visualViewport?.removeEventListener('resize',updatePanelHeight)
  window.visualViewport?.removeEventListener('scroll',updatePanelHeight)
})
</script>
<style scoped>
.product-search{position:relative;min-width:0;z-index:3}
.search-bar{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;padding:9px 12px;border:1px solid #e9d6dc;border-radius:999px;background:#fff8fa;color:var(--text-muted)}
.search-bar:focus-within{outline:2px solid var(--rose-dark);outline-offset:2px}
.search-bar input{width:100%;min-width:0;border:0;outline:none;background:transparent;font:inherit;font-size:13px;color:var(--dark);line-height:1.5}
.search-bar input::placeholder{color:var(--text-muted)}
.search-bar input::-webkit-search-cancel-button{display:none}
.search-submit,.search-clear{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;min-width:24px;min-height:26px;border:0;padding:0;background:transparent;color:inherit}
.search-clear{color:var(--dark-mid)}
.search-dropdown{position:absolute;top:calc(100% + 8px);right:0;z-index:60;display:flex;flex-direction:column;width:max(100%,360px);max-width:calc(100vw - 32px);overflow:hidden;border:1px solid #e5c8d3;border-radius:8px;background:#fff;box-shadow:0 12px 30px #5f2d4524;color:var(--dark)}
.search-dropdown-heading{display:flex;justify-content:space-between;gap:12px;padding:10px 14px;border-bottom:1px solid var(--line-soft);font-size:12px;line-height:1.5;flex-shrink:0}.search-dropdown-heading span:first-child{font-weight:600}.search-dropdown-heading span:last-child{color:var(--text-muted)}
.search-options{list-style:none;margin:0;padding:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.search-result{display:grid;grid-template-columns:48px minmax(0,1fr);gap:12px;align-items:center;min-height:88px;padding:12px 14px;text-decoration:none;color:inherit;border-bottom:1px solid #f5e8ed}
.search-result.active,.search-result:hover{background:#fff1f6}.search-options li:last-child .search-result{border-bottom:0}
.search-result-image{display:grid;place-items:center;width:48px;height:48px;overflow:hidden;background:#faf6f8;border-radius:4px;color:var(--text-muted)}.search-result-image img{display:block;width:48px;height:48px;object-fit:contain}
.search-result-copy{display:grid;gap:3px;min-width:0}.search-result-name{font-size:14px;font-weight:500;line-height:1.4;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.search-result-brand{font-size:11px;line-height:1.5;color:var(--text-muted);overflow-wrap:anywhere}.search-result-bottom{display:flex;gap:10px;align-items:center;flex-wrap:wrap;line-height:1.5;font-size:12px}.search-result-bottom strong{color:var(--rose-dark);font-size:13px;font-weight:600}.search-result-out{color:#92516b}.search-result-types{color:var(--text-muted)}
.search-state{display:flex;align-items:center;gap:10px;min-height:66px;padding:16px;font-size:13px;line-height:1.6;overflow:auto;flex:1 1 auto}.search-state--error{flex-wrap:wrap}.search-state button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:40px;border:1px solid var(--line-soft);border-radius:5px;background:white;color:var(--rose-dark);font:inherit;font-size:13px;padding:7px 10px}.search-loading-icon{flex-shrink:0}
.search-all-results{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:46px;flex-shrink:0;border:0;border-top:1px solid var(--line-soft);background:#fff9fb;padding:12px 14px;color:var(--rose-dark);font:inherit;font-size:13px;font-weight:500;text-align:left}
.search-dropdown--compact .search-dropdown-heading{display:none}
@media(max-width:720px){.search-bar input{font-size:16px}.search-submit,.search-clear{min-width:28px;min-height:28px}.search-dropdown{width:100%;max-width:calc(100vw - 24px)}.search-result{gap:10px;padding:10px 12px}.search-result-name{font-size:14px}.search-result-brand{font-size:12px}.search-all-results{min-height:46px}}
</style>
