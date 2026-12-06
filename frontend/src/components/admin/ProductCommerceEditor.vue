<template>
  <div class="product-commerce-editor">
    <details class="commerce-fields"><summary>Ficha del producto <ChevronDown :size="18" aria-hidden="true"/></summary><div class="commerce-fields-body"><label v-for="field in fields" :key="field.key">{{ field.label }}<textarea v-if="field.long" v-model="form.details[field.key]" :maxlength="field.max" rows="3"></textarea><input v-else v-model.trim="form.details[field.key]" :maxlength="field.max" type="text"></label></div></details>
    <details class="commerce-fields"><summary><span>Costos privados <LockKeyhole :size="14" aria-hidden="true"/></span><ChevronDown :size="18" aria-hidden="true"/></summary><div class="commerce-fields-body"><label>Costo de compra por unidad (CLP)<input v-model="form.costs.base_clp" type="number" min="0" max="100000000" step="1" inputmode="numeric" placeholder="Sin registrar"></label><label v-for="tone in tones" :key="tone">Costo de {{ tone }} (CLP)<input v-model="form.costs.variants[tone]" type="number" min="0" max="100000000" step="1" inputmode="numeric" placeholder="Usar costo base"></label><p v-if="baseMargin!==null" class="base-margin">Diferencia precio/costo base: <strong>{{ money(baseMargin) }}</strong> por unidad, antes de descuentos, comisiones y otros gastos.</p></div></details>
  </div>
</template>
<script setup>
import {computed} from 'vue'
import {ChevronDown,LockKeyhole} from 'lucide-vue-next'
const props=defineProps({modelValue:{type:Object,required:true},tones:{type:Array,default:()=>[]}})
const form=computed(()=>props.modelValue)
const fields=[{key:'contenido',label:'Contenido / tamaño',max:120},{key:'textura',label:'Textura',max:160},{key:'paso_rutina',label:'Paso de la rutina',max:160},{key:'modo_uso',label:'Cómo usarlo',max:1800,long:true},{key:'ingredientes',label:'Ingredientes destacados',max:3000,long:true},{key:'ingredientes_completos',label:'Ingredientes completos (INCI)',max:20000,long:true},{key:'precauciones',label:'Precauciones',max:1200,long:true}]
const baseMargin=computed(()=>{const cost=form.value.costs.base_clp,price=Number(form.value.precio_clp);return cost!=='' && cost!==null && cost!==undefined && Number.isFinite(Number(cost)) && price>0 ? price-Number(cost) : null})
const money=value=>new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP',maximumFractionDigits:0}).format(value)
</script>
<style scoped>
.product-commerce-editor{margin:20px 0}.commerce-fields{border-top:1px solid var(--ad-border);padding:0}.commerce-fields:last-child{border-bottom:1px solid var(--ad-border)}summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:52px;cursor:pointer;font-size:15px;font-weight:500;color:var(--ad-text);list-style:none}summary::-webkit-details-marker{display:none}summary span{display:flex;align-items:center;gap:8px}summary>svg{flex-shrink:0;transition:transform .15s}.commerce-fields[open] summary>svg{transform:rotate(180deg)}.commerce-fields-body{display:grid;gap:16px;padding:8px 0 24px}label{display:grid;gap:8px;font-size:14px;color:var(--ad-text);min-width:0}input,textarea{width:100%;min-width:0;min-height:44px;border:1px solid var(--ad-border);border-radius:6px;background:var(--ad-bg);padding:10px 12px;color:var(--ad-text);font:inherit;font-size:16px;line-height:1.5}textarea{resize:vertical}.base-margin{margin:0;font-size:13px;line-height:1.6;color:var(--ad-muted)}summary:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid #edabc8;outline-offset:2px}
</style>
