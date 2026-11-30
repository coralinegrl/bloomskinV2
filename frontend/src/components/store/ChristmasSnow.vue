<template>
  <div ref="scene" class="christmas-snow" :class="{'christmas-snow--visible':visible}" data-christmas-decoration aria-hidden="true">
    <span v-for="flake in flakes" :key="flake.id" class="christmas-snowflake" data-season-animate
      :style="{'--flake-x':`${flake.x}%`,'--flake-size':`${flake.size}px`,'--flake-delay':`${flake.delay}s`,'--flake-duration':`${flake.duration}s`,'--flake-drift':`${flake.drift}px`}">
      <component :is="flake.id % 4 === 0 ? Star : Snowflake" :size="flake.size" :stroke-width="1.25" />
    </span>
  </div>
</template>

<script setup>
import {onBeforeUnmount,onMounted,ref} from 'vue'
import {Snowflake,Star} from 'lucide-vue-next'
const scene=ref(null),visible=ref(false)
const flakes=Array.from({length:14},(_,id)=>({id,x:5+(id*29)%88,size:10+(id%4)*3,delay:-(id*2.3),duration:10+(id%5)*1.5,drift:id%2?22:-18}))
let observer
onMounted(()=>{
  if(!('IntersectionObserver' in window)){visible.value=true;return}
  observer=new IntersectionObserver(([entry])=>{visible.value=entry.isIntersecting})
  observer.observe(scene.value)
})
onBeforeUnmount(()=>observer?.disconnect())
</script>

<style scoped>
.christmas-snow{position:absolute;inset:0 0 0 52%;overflow:hidden;pointer-events:none;--snow-distance:650px}
.christmas-snowflake{position:absolute;left:var(--flake-x);top:-28px;width:var(--flake-size);height:var(--flake-size);color:#fff;opacity:0;animation:christmas-snowfall var(--flake-duration) linear infinite;animation-delay:var(--flake-delay);animation-play-state:paused}
.christmas-snow--visible .christmas-snowflake{animation-play-state:running}
.christmas-snowflake:nth-child(4n){color:#a54c68}.christmas-snowflake:nth-child(5n){color:#52755d}
@keyframes christmas-snowfall{0%{opacity:0;transform:translate3d(0,-20px,0) rotate(0)}10%,75%{opacity:.8}100%{opacity:0;transform:translate3d(var(--flake-drift),var(--snow-distance),0) rotate(110deg)}}
@media(min-width:601px) and (max-width:960px){.christmas-snow{left:70%}}
@media(max-width:600px){.christmas-snow{left:74%;--snow-distance:510px}.christmas-snowflake:nth-child(even){display:none}}
@media(prefers-reduced-motion:reduce){.christmas-snow{display:none}}
</style>
