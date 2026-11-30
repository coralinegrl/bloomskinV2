<template>
  <div class="delivery-estimate" aria-label="Plazos de entrega">
    <div v-if="summary.total" class="delivery-total"><Truck :size="18" aria-hidden="true"/><strong>Entrega estimada: {{ summary.total }} desde el pago confirmado</strong></div>
    <dl><template v-if="summary.preparation"><dt>Preparación{{ scope==='pickup'?' para retiro':'' }}</dt><dd>{{ summary.preparation }} desde el pago confirmado</dd></template><template v-if="summary.transit"><dt>Transporte</dt><dd>{{ summary.transit }} después del despacho</dd></template></dl>
    <p v-if="scope==='local' && operations.local_delivery_note" class="local-delivery-note">{{ operations.local_delivery_note }}</p>
    <p v-if="!summary.total && (!summary.preparation || (scope!=='pickup' && !summary.transit)) && !(scope==='local' && operations.local_delivery_note)">{{ scope==='pickup'?'Te avisaremos cuando tu pedido esté listo para retirar.':'El plazo de entrega se confirma al coordinar el despacho.' }}</p>
    <p v-if="summary.preparation || summary.transit || summary.total">Plazos estimados en días hábiles: no incluyen fines de semana ni feriados.</p>
    <p v-if="operations.delivery_note">{{ operations.delivery_note }}</p>
  </div>
</template>
<script setup>
import {computed} from 'vue'
import {Truck} from 'lucide-vue-next'
import {deliverySummary} from '../../utils/deliveryEstimates.mjs'
const props=defineProps({operations:{type:Object,required:true},scope:{type:String,default:'local'}})
const summary=computed(()=>deliverySummary(props.operations,props.scope))
</script>
<style scoped>
.delivery-estimate{font-size:13px;line-height:1.6;color:var(--dark-mid);overflow-wrap:anywhere}.delivery-total{display:flex;align-items:flex-start;gap:8px;color:#315b47}.delivery-total svg{flex-shrink:0;margin-top:2px}.delivery-total strong{font-size:13px;font-weight:600}dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;margin:10px 0}dl:empty{display:none}dt{font-weight:500}dd{margin:0}p{margin:8px 0 0;color:var(--text-muted);font-size:12px}@media(max-width:420px){dl{grid-template-columns:1fr;gap:2px}dd{margin-bottom:6px}}
</style>
