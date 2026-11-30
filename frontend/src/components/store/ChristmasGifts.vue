<template>
  <section id="regalitos-navidad" class="christmas-gifts" aria-labelledby="christmas-gifts-title">
    <div class="christmas-gifts-heading"><div><p class="gift-eyebrow"><TreePine :size="17" aria-hidden="true"/> Detallitos que se disfrutan <CandyCane :size="16" data-christmas-decoration aria-hidden="true"/></p><h2 id="christmas-gifts-title">Regalitos Bloomskin</h2></div><ChristmasAccent compact class="gift-heading-ornaments"/><RouterLink :to="catalogLink" class="gift-catalog-link">Ver catálogo <ArrowUpRight :size="18" aria-hidden="true"/></RouterLink></div>
    <div class="gift-budgets" role="radiogroup" aria-label="Presupuesto para regalos"><button v-for="(option,index) in budgets" :key="option.value" type="button" role="radio" :aria-checked="budget===option.value" :tabindex="budget===option.value?0:-1" :class="{active:budget===option.value}" @click="budget=option.value" @keydown="changeBudget($event,index)">{{ option.label }}</button></div>
    <div v-if="gifts.length" class="gift-products"><ProductCard v-for="product in gifts" :key="product.id" :producto="product" quick-view @quick-view="$emit('quick-view',$event)"/></div>
    <p v-else class="gift-empty" role="status">{{ loading ? 'Buscando regalitos…' : 'Por ahora no hay productos disponibles en este presupuesto.' }} <RouterLink v-if="!loading" to="/catalogo?stock=in">Ver productos disponibles</RouterLink></p>
  </section>
</template>
<script setup>
import {computed,ref} from 'vue'
import {RouterLink} from 'vue-router'
import {TreePine,CandyCane,ArrowUpRight} from 'lucide-vue-next'
import ChristmasAccent from './ChristmasAccent.vue'
import ProductCard from './ProductCard.vue'
import {catalogProductPrice,matchesPriceFilter} from '../../utils/catalogFilters.mjs'
const props=defineProps({products:{type:Array,default:()=>[]},loading:{type:Boolean,default:false}})
defineEmits(['quick-view'])
const budget=ref('all')
const budgets=[{value:'all',label:'Todos'},{value:'under-15000',label:'Hasta $15.000'},{value:'15000-30000',label:'$15.000 a $30.000'},{value:'30000-50000',label:'$30.000 a $50.000'}]
function changeBudget(event,index){
  const moves={ArrowRight:(index+1)%budgets.length,ArrowLeft:(index+budgets.length-1)%budgets.length,Home:0,End:budgets.length-1}
  if(!(event.key in moves))return
  event.preventDefault();const next=moves[event.key];budget.value=budgets[next].value
  event.currentTarget.parentElement.querySelectorAll('button')[next]?.focus()
}
const catalogLink=computed(()=>({path:'/catalogo',query:{stock:'in',...(budget.value!=='all'?{price:budget.value}:{})}}))
const gifts=computed(()=>props.products.filter(p=>Number(p.stock)>0 && matchesPriceFilter(catalogProductPrice(p),budget.value)).sort((a,b)=>Number(b.badge==='hot')-Number(a.badge==='hot') || catalogProductPrice(a)-catalogProductPrice(b)).slice(0,4))
</script>
<style scoped>
.christmas-gifts{max-width:1264px;margin:0 auto;padding:36px 24px 44px;scroll-margin-top:110px}
.christmas-gifts-heading{display:flex;gap:18px;align-items:flex-end;justify-content:space-between;margin-bottom:22px}
.gift-heading-ornaments{align-self:center;margin-left:auto;margin-right:28px}
.gift-eyebrow{display:flex;align-items:center;gap:8px;color:#315a46;font-size:13px;font-weight:500;margin:0 0 8px}
h2{font-family:'Cormorant Garamond',serif;font-size:38px;font-weight:400;line-height:1.15;color:var(--dark);margin:0;letter-spacing:0}
.gift-catalog-link{display:flex;align-items:center;gap:6px;font-size:13px;min-height:44px;white-space:nowrap;color:#8c304c}
.gift-budgets{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:24px}
.gift-budgets button{font:inherit;font-size:13px;min-height:42px;padding:9px 17px;background:#fff;border:1px solid #dbb8c4;border-radius:6px;color:#67354a;transition:background .16s,color .16s}
.gift-budgets button.active{background:#2e5845;color:white;border-color:#2e5845}
.gift-products{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:20px}.gift-products>*{min-width:0}
.gift-empty{font-size:14px;color:var(--dark-mid);padding:24px 0;line-height:1.8}.gift-empty a{text-decoration:underline}
@media(max-width:960px){.gift-products{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}}
@media(max-width:600px){.christmas-gifts{padding:26px 16px 32px}.christmas-gifts-heading{gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:14px}h2{font-size:30px}.gift-eyebrow{font-size:12px}.gift-catalog-link{font-size:12px;min-height:36px}.gift-budgets{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-bottom:20px}.gift-budgets button{min-height:44px;padding:8px;font-size:12px}.gift-products{gap:12px}}
@media(max-width:720px){.gift-heading-ornaments{display:none}}
</style>
