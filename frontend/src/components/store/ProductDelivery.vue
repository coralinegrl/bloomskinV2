<template>
  <section class="product-delivery" aria-label="Despacho y retiro">
    <h2><Truck :size="18" aria-hidden="true"/> Despacho y retiro</h2>
    <label v-if="options.length">Destino<select v-model="scope" aria-label="Destino de entrega"><option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
    <template v-if="scope==='pickup'"><strong>Retiro sin costo</strong><p>{{ operations.pickup_address }}, {{ operations.pickup_city }}. {{ operations.pickup_hours }}.</p></template>
    <template v-else-if="options.length"><strong>{{ scope==='national' ? `${operations.national_carrier}: ${money(operations.national_fee)}` : `Despacho local desde ${money(localFrom)}` }}</strong><p v-if="scope==='local'">El valor exacto se calcula con tu dirección en el carrito.</p><p v-if="operations.free_shipping_enabled">Envío gratis desde {{ money(operations.free_shipping_threshold) }} según cobertura y total de tu compra.</p></template>
    <p v-else>No hay entregas disponibles temporalmente.</p>
    <DeliveryEstimate v-if="options.length" :operations="operations" :scope="scope"/>
  </section>
</template>
<script setup>
import {computed,ref,watch} from 'vue'
import {Truck} from 'lucide-vue-next'
import DeliveryEstimate from './DeliveryEstimate.vue'
const props=defineProps({operations:{type:Object,required:true}})
const scope=ref('local')
const options=computed(()=>[
  ...(props.operations.delivery_enabled?[{value:'local',label:props.operations.pickup_city}]:[]),
  ...(props.operations.delivery_enabled&&props.operations.national_enabled?[{value:'national',label:'Otras ciudades de Chile continental'}]:[]),
  ...(props.operations.pickup_enabled?[{value:'pickup',label:'Retiro en tienda'}]:[]),
])
watch(options,value=>{if(!value.some(option=>option.value===scope.value))scope.value=value[0]?.value || ''},{immediate:true})
const localFrom=computed(()=>Math.min(...(props.operations.local_tiers || []).map(tier=>Number(tier.fee))))
const money=value=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(value)
</script>
<style scoped>
.product-delivery{border-top:1px solid var(--line-soft);padding-top:20px;margin-top:24px;font-size:13px;line-height:1.6;overflow-wrap:anywhere}h2{display:flex;align-items:center;gap:8px;font-size:16px;margin:0 0 14px;color:var(--dark)}label{display:grid;gap:6px;margin-bottom:12px;color:var(--dark-mid)}select{width:100%;min-width:0;min-height:44px;padding:8px 10px;border:1px solid #e9d6dc;border-radius:6px;background:white;font:inherit;font-size:16px;color:var(--dark)}strong{font-weight:500;color:var(--dark)}p{margin:6px 0 10px;color:var(--text-muted)}
</style>
