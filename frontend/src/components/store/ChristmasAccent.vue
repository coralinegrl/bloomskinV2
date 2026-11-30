<template>
  <div ref="accent" class="christmas-accent" :class="{'christmas-accent--compact':compact,'christmas-accent--visible':visible}" data-christmas-decoration aria-hidden="true">
    <span class="christmas-accent-thread"></span>
    <span v-for="(ornament,index) in ornaments" :key="index" class="christmas-ornament" :class="`christmas-ornament--${index%3}`" :style="{'--ornament-delay':`${-index*1.2}s`,'--ornament-duration':`${5.5+index*.65}s`}" data-season-animate><component :is="ornament" :size="compact?18:23" :stroke-width="1.7"/></span>
  </div>
</template>
<script setup>
import {computed,onBeforeUnmount,onMounted,ref} from 'vue'
import {TreePine,CandyCane,Bell,Star,Gift} from 'lucide-vue-next'
const props=defineProps({compact:{type:Boolean,default:false}})
const ornaments=computed(()=>props.compact?[TreePine,Star,CandyCane]:[CandyCane,Star,TreePine,Bell,Gift])
const accent=ref(null),visible=ref(false)
let observer
onMounted(()=>{
  if(!('IntersectionObserver' in window)){visible.value=true;return}
  observer=new IntersectionObserver(([entry])=>{visible.value=entry.isIntersecting})
  observer.observe(accent.value)
})
onBeforeUnmount(()=>observer?.disconnect())
</script>
<style scoped>
.christmas-accent{position:relative;display:flex;align-items:flex-start;justify-content:center;gap:36px;max-width:340px;height:58px;margin:0 auto 16px;pointer-events:none}
.christmas-accent-thread{position:absolute;top:0;left:0;right:0;height:1px;background:#d5b0bf}
.christmas-ornament{position:relative;display:flex;align-items:center;flex-direction:column;gap:4px;color:#a73756;padding-top:16px}
.christmas-ornament::before{content:'';position:absolute;top:0;height:12px;width:1px;background:#d5b0bf}
.christmas-ornament--1{color:#94651e;padding-top:10px}.christmas-ornament--1::before{height:6px}
.christmas-ornament--2{color:#315b47;padding-top:21px}.christmas-ornament--2::before{height:17px}
.christmas-ornament{transform-origin:50% 0;animation:christmas-sway var(--ornament-duration) ease-in-out infinite;animation-delay:var(--ornament-delay);animation-play-state:paused}
.christmas-accent--visible .christmas-ornament{animation-play-state:running}
.christmas-ornament--1 :deep(svg){fill:#f3dfae;fill-opacity:.55}
@keyframes christmas-sway{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg)}}
.christmas-accent--compact{width:145px;max-width:145px;height:43px;gap:22px;margin:0}
.christmas-accent--compact .christmas-ornament{padding-top:12px}.christmas-accent--compact .christmas-ornament::before{height:8px}
.christmas-accent--compact .christmas-ornament--1{padding-top:7px}.christmas-accent--compact .christmas-ornament--1::before{height:3px}
@media(max-width:600px){.christmas-accent{max-width:260px;gap:24px;height:52px;margin-bottom:12px}}
</style>
