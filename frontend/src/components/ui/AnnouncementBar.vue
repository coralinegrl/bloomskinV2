<template>
  <div class="announcement-bar" :class="{ 'has-coupon': visiblePromotion }" role="region" aria-label="Anuncios Bloomskin">
    <div v-if="visiblePromotion" class="announcement-promo">
      <Gift :size="21" class="promotion-gift" data-christmas-decoration aria-hidden="true" />
      <div class="promotion-copy">
        <strong>Navidad: {{ visiblePromotion.discount_percent }}% OFF</strong>
        <span v-if="visiblePromotion.min_subtotal_clp">Desde {{ money(visiblePromotion.min_subtotal_clp) }} en productos</span>
        <span v-else>En productos</span>
      </div>
      <button class="promotion-code" type="button" :aria-label="`Copiar cupón ${visiblePromotion.code}`" :title="copied ? 'Cupón copiado' : `Copiar cupón ${visiblePromotion.code}`" :disabled="copying" @click="copyPromotion">
        <span>{{ visiblePromotion.code }}</span><Check v-if="copied" :size="17" aria-hidden="true" /><Copy v-else :size="17" aria-hidden="true" />
      </button>
      <span class="promotion-feedback" :class="{ 'promotion-feedback--error': copyError }" role="status" aria-live="polite">{{ copyError ? 'No se pudo copiar el cupón.' : copied ? 'Cupón copiado' : '' }}</span>
    </div>
    <div class="announcement-scroller">
      <span class="announcement-accessible">{{ items.join('. ') }}</span>
      <div class="announcement-track" aria-hidden="true">
        <div v-for="loop in 2" :key="loop" class="announcement-row" aria-hidden="true">
          <span v-for="(item, index) in items" :key="`${loop}-${index}`" class="announcement-item">
            <component v-if="config.christmasActive" :is="festiveIcons[index%festiveIcons.length]" :size="15" :stroke-width="1.8" class="announcement-season-icon" data-christmas-decoration/>
            {{ item }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import {computed,onMounted,onBeforeUnmount,ref,watch} from 'vue'
import {TreePine,CandyCane,Bell,Star,Gift,Copy,Check} from 'lucide-vue-next'
import {useStoreConfig} from '../../stores/storeConfig.js'
import {descuentosApi} from '../../api/index.js'
const config=useStoreConfig()
const promotion=ref(null),copied=ref(false),copyError=ref(false),copying=ref(false)
let refreshing=false,refreshAgain=false,requestVersion=0,disposed=false,refreshTimer,copyTimer
const visiblePromotion=computed(()=>config.christmasActive&&promotion.value&&config.now<Date.parse(promotion.value.ends_at)?promotion.value:null)
function money(value){return '$'+Number(value).toLocaleString('es-CL')}
async function refreshPromotion(){
  if(disposed||!config.christmasActive)return
  if(refreshing){refreshAgain=true;return}
  refreshing=true
  const version=requestVersion
  try{
    const {data}=await descuentosApi.promocion(),value=data?.promotion
    if(disposed||version!==requestVersion)return
    promotion.value=value&&value.code==='NAVIDAD10'&&Number.isInteger(value.discount_percent)&&value.discount_percent>0&&value.discount_percent<=100&&Number.isSafeInteger(value.min_subtotal_clp)&&value.min_subtotal_clp>=0&&Number.isFinite(Date.parse(value.ends_at))?value:null
  }catch{if(!disposed&&version===requestVersion)promotion.value=null}
  finally{refreshing=false;if(refreshAgain&&!disposed){refreshAgain=false;void refreshPromotion()}}
}
async function copyPromotion(){
  if(copying.value||!visiblePromotion.value)return
  const code=visiblePromotion.value.code,version=requestVersion
  copying.value=true;copied.value=false;copyError.value=false
  clearTimeout(copyTimer)
  try{await navigator.clipboard.writeText(code);if(!disposed&&version===requestVersion){copied.value=true;copyTimer=setTimeout(()=>{copied.value=false},3000)}}
  catch{if(!disposed&&version===requestVersion)copyError.value=true}
  finally{if(version===requestVersion)copying.value=false}
}
watch(()=>config.christmasActive,active=>{
  requestVersion++;promotion.value=null;refreshAgain=false;copied.value=false;copyError.value=false;copying.value=false;clearTimeout(copyTimer)
  if(active)void refreshPromotion()
},{immediate:true})
onMounted(()=>{refreshTimer=setInterval(()=>{if(document.visibilityState==='visible')void refreshPromotion()},60000)})
onBeforeUnmount(()=>{disposed=true;requestVersion++;clearInterval(refreshTimer);clearTimeout(copyTimer)})
const festiveIcons=[TreePine,CandyCane,Bell,Star]
const items = computed(()=>[
  ...(config.christmasActive ? ['Navidad en Bloomskin','Regalitos de K-Beauty para compartir'] : []),
  config.operations.free_shipping_enabled && config.operations.delivery_enabled ? `Envío gratis desde $${Number(config.operations.free_shipping_threshold).toLocaleString('es-CL')}` : '',
  config.operations.delivery_enabled ? config.operations.national_enabled ? 'Envíos a todo Chile continental' : `Despacho local en ${config.operations.pickup_city}` : '',
  'Skincare coreano 100% original',
  config.operations.pickup_enabled ? `Retiro en ${config.operations.pickup_address}` : '',
  'Ayuda por WhatsApp para elegir tu rutina',
  'Novedades y lanzamientos de K-Beauty',
].filter(Boolean))
</script>

<style scoped>
.announcement-season-icon{flex-shrink:0}
.announcement-bar {
  display: flex;
  align-items: center;
  background: linear-gradient(90deg, #bf547a, #cf6d8f, #bf547a);
  color: #fff;
  overflow: hidden;
  position: relative;
  border-bottom: 1px solid rgba(255, 255, 255, 0.18);
}
.announcement-scroller { flex: 1; min-width: 0; overflow: hidden; }
.announcement-promo { display: grid; grid-template-columns: auto minmax(0,1fr) auto; align-items: center; gap: 12px; flex: 0 0 auto; padding: 7px 22px; border-right: 1px solid #ffffff40; }
.promotion-gift { color: #f5dcac; flex-shrink: 0; }
.promotion-copy { display: grid; gap: 1px; line-height: 1.4; }
.promotion-copy strong { font-size: 14px; font-weight: 600; letter-spacing: 0; }
.promotion-copy > span { font-size: 12px; letter-spacing: 0; }
.promotion-code { display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 44px; min-width: 138px; padding: 10px 12px; border: 1px solid #fff; border-radius: 6px; background: #fff; color: #244a37; font: inherit; font-size: 14px; font-weight: 700; letter-spacing: 0; cursor: pointer; user-select: none; }
.promotion-code svg { flex-shrink: 0; }
.promotion-code:hover { background: #edf5ef; }
.promotion-code:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
.promotion-code:disabled { cursor: progress; }
.announcement-accessible,.promotion-feedback { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; }
.promotion-feedback--error { position: static; grid-column: 1/-1; width: auto; height: auto; overflow: visible; clip: auto; white-space: normal; font-size: 12px; line-height: 1.4; }
.announcement-bar:focus-within .announcement-track,.announcement-scroller:hover .announcement-track { animation-play-state: paused; }

.announcement-track {
  display: flex;
  width: max-content;
  animation: ticker 28s linear infinite;
}

.announcement-row {
  display: flex;
  align-items: center;
  gap: 0;
  flex-shrink: 0;
}

.announcement-item {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  padding: 10px 18px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  white-space: nowrap;
}

.announcement-item::after {
  content: '•';
  opacity: 0.55;
}

@keyframes ticker {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}

@media (max-width: 720px) {
  .has-coupon .announcement-scroller { display: none; }
  .announcement-promo { flex: 1; grid-template-columns: minmax(0,1fr) auto; gap: 10px; padding: 7px 12px; border-right: 0; }
  .promotion-gift { display: none; }
  .promotion-code { min-width: 132px; }
  .announcement-item {
    padding: 9px 14px;
    font-size: 10px;
    letter-spacing: 0.1em;
  }
}
</style>
