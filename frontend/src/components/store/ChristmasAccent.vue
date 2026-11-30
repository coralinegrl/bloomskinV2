<template>
  <div class="christmas-accent" :class="{'christmas-accent--compact':compact}" data-christmas-decoration aria-hidden="true">
    <span class="christmas-accent-thread"></span>
    <span v-for="(ornament,index) in ornaments" :key="index" class="christmas-ornament" :class="`christmas-ornament--${index%3}`"><component :is="ornament" :size="compact?18:23" :stroke-width="1.7"/></span>
  </div>
</template>
<script setup>
import {computed} from 'vue'
import {TreePine,CandyCane,Bell,Star,Gift} from 'lucide-vue-next'
const props=defineProps({compact:{type:Boolean,default:false}})
const ornaments=computed(()=>props.compact?[TreePine,Star,CandyCane]:[CandyCane,Star,TreePine,Bell,Gift])
</script>
<style scoped>
.christmas-accent{position:relative;display:flex;align-items:flex-start;justify-content:center;gap:36px;max-width:340px;height:58px;margin:0 auto 16px;pointer-events:none}
.christmas-accent-thread{position:absolute;top:0;left:0;right:0;height:1px;background:#d5b0bf}
.christmas-ornament{position:relative;display:flex;align-items:center;flex-direction:column;gap:4px;color:#a73756;padding-top:16px}
.christmas-ornament::before{content:'';position:absolute;top:0;height:12px;width:1px;background:#d5b0bf}
.christmas-ornament--1{color:#94651e;padding-top:10px}.christmas-ornament--1::before{height:6px}
.christmas-ornament--2{color:#315b47;padding-top:21px}.christmas-ornament--2::before{height:17px}
.christmas-accent--compact{width:145px;max-width:145px;height:43px;gap:22px;margin:0}
.christmas-accent--compact .christmas-ornament{padding-top:12px}.christmas-accent--compact .christmas-ornament::before{height:8px}
.christmas-accent--compact .christmas-ornament--1{padding-top:7px}.christmas-accent--compact .christmas-ornament--1::before{height:3px}
@media(max-width:600px){.christmas-accent{max-width:260px;gap:24px;height:52px;margin-bottom:12px}}
</style>
