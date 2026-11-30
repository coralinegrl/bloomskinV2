<template>
  <section class="christmas-hero" aria-labelledby="christmas-title">
    <picture class="christmas-hero-picture"><source media="(max-width:600px)" srcset="/seasonal/bloomskin-christmas-mobile-2026.jpg"><img class="christmas-hero-photo" src="/seasonal/bloomskin-christmas-2026.jpg" alt="" width="1774" height="887" fetchpriority="high" decoding="async"></picture>
    <ChristmasSnow />
    <ChristmasAccent compact class="christmas-hero-ornaments" />
    <div class="christmas-hero-inner">
      <div class="christmas-hero-copy">
        <p class="christmas-eyebrow"><Gift :size="17" aria-hidden="true"/> Un diciembre muy Bloomskin</p>
        <h1 id="christmas-title">Navidad en<br><em>Bloomskin</em></h1>
        <p class="christmas-description">Un poquito de glow para regalar.<br>Y otro poquito para ti.</p>
        <div class="christmas-hero-actions"><a href="#regalitos-navidad" class="christmas-primary">Encontrar mi regalito <ArrowDown :size="18" data-season-animate aria-hidden="true"/></a><RouterLink to="/catalogo" class="christmas-secondary">Ver todo el catálogo <ArrowUpRight :size="17" aria-hidden="true"/></RouterLink></div>
        <p v-if="deliveryNote" class="christmas-delivery"><Truck :size="17" aria-hidden="true"/><span>{{ deliveryNote }}</span></p>
        <RouterLink v-else to="/envios" class="christmas-shipping">Consulta tiempos y opciones de envío <ArrowUpRight :size="14" aria-hidden="true"/></RouterLink>
      </div>
    </div>
    <button class="christmas-motion-control" type="button" :aria-label="motionLabel" :title="motionLabel" :aria-pressed="storeConfig.christmasMotionPaused" @click="storeConfig.toggleChristmasMotion()">
      <Play v-if="storeConfig.christmasMotionPaused" :size="17" aria-hidden="true"/><Pause v-else :size="17" aria-hidden="true"/>
    </button>
  </section>
</template>
<script setup>
import {RouterLink} from 'vue-router'
import {computed} from 'vue'
import {Gift,ArrowDown,ArrowUpRight,Truck,Pause,Play} from 'lucide-vue-next'
import ChristmasAccent from './ChristmasAccent.vue'
import ChristmasSnow from './ChristmasSnow.vue'
import {useStoreConfig} from '../../stores/storeConfig.js'
const storeConfig=useStoreConfig()
const motionLabel=computed(()=>storeConfig.christmasMotionPaused?'Activar animaciones navideñas':'Pausar animaciones navideñas')
defineProps({deliveryNote:{type:String,default:''}})
</script>
<style scoped>
.christmas-hero{position:relative;isolation:isolate;min-height:min(560px,calc(100svh - 230px));display:grid;align-items:center;overflow:hidden;background:#f8dce5;color:#57283a}
.christmas-hero-picture{position:absolute;inset:0;z-index:-1}.christmas-hero-photo{width:100%;height:100%;object-fit:cover;object-position:center;display:block}
.christmas-hero-inner{width:100%;max-width:1264px;margin:0 auto;padding:42px 24px}
.christmas-hero-copy{max-width:540px}
.christmas-hero-inner{position:relative;z-index:1;pointer-events:none}.christmas-hero-copy{pointer-events:auto}
.christmas-hero-ornaments{position:absolute;right:max(28px,calc((100% - 1160px)/2));top:0;width:190px;max-width:190px;height:76px;gap:34px}
.christmas-hero-ornaments :deep(.christmas-ornament){padding-top:27px}.christmas-hero-ornaments :deep(.christmas-ornament::before){height:23px}.christmas-hero-ornaments :deep(svg){width:28px;height:28px}
.christmas-hero-ornaments :deep(.christmas-ornament--1){padding-top:16px}.christmas-hero-ornaments :deep(.christmas-ornament--1::before){height:12px}
.christmas-motion-control{position:absolute;right:18px;bottom:14px;z-index:2;display:grid;place-items:center;width:44px;height:44px;border:1px solid #d7a8ba;border-radius:50%;background:#fff9fbed;color:#86334f;cursor:pointer;transition:background .2s}
.christmas-motion-control:hover{background:#fff}.christmas-motion-control:focus-visible{outline:2px solid #315b47;outline-offset:3px}
.christmas-primary svg{animation:christmas-arrow 3.6s ease-in-out infinite}
@keyframes christmas-arrow{0%,65%,100%{transform:translateY(0)}78%{transform:translateY(4px)}88%{transform:translateY(0)}}
@media(max-width:600px){.christmas-hero-ornaments{right:8px;max-width:90px;width:90px;gap:12px}.christmas-hero-ornaments :deep(.christmas-ornament:last-child){display:none}.christmas-hero-ornaments :deep(svg){width:20px;height:20px}.christmas-motion-control{right:12px;bottom:12px}}
@media(prefers-reduced-motion:reduce){.christmas-motion-control{display:none}}
.christmas-eyebrow{display:flex;gap:9px;align-items:center;color:#305942;font-size:13px;font-weight:600;margin:0 0 16px;letter-spacing:0}
h1{font-family:'Cormorant Garamond',serif;font-size:66px;font-weight:400;line-height:.99;margin:0;color:#57283a;letter-spacing:0}
h1 em{color:#a62e50;font-weight:400}
.christmas-description{font-size:18px;line-height:1.6;margin:22px 0 24px;max-width:390px}
.christmas-hero-actions{display:flex;gap:20px;align-items:center;flex-wrap:wrap}
.christmas-primary,.christmas-secondary{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:48px;font-size:14px;font-weight:600;line-height:1.4;text-decoration:none}
.christmas-primary{padding:12px 20px;background:#a82e50;color:#fff;border:1px solid #a82e50;border-radius:6px}
.christmas-primary:hover{background:#87213f}
.christmas-secondary{color:#5f2d45;border-bottom:1px solid #a9627b}
.christmas-shipping{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:#643a4b;margin-top:20px;min-height:30px;text-decoration:underline;text-underline-offset:4px}
.christmas-delivery{display:flex;align-items:flex-start;gap:9px;line-height:1.6;font-size:14px;max-width:440px;margin:18px 0 0;overflow-wrap:anywhere}
.christmas-delivery svg{flex-shrink:0;margin-top:3px}
@media(min-width:1600px){.christmas-hero{min-height:580px}.christmas-hero-photo{object-position:center 56%}}
@media(max-width:960px){.christmas-hero-photo{object-position:42% center}.christmas-hero-copy{max-width:470px}h1{font-size:60px}.christmas-hero-inner{padding:40px 28px}}
@media(max-width:600px){.christmas-hero{min-height:0}.christmas-hero-photo{object-position:center 45%}.christmas-hero-inner{padding:24px 20px}.christmas-hero-copy{max-width:100%}h1{font-size:48px}.christmas-description{font-size:16px;line-height:1.5;margin:14px 0 16px;max-width:260px}.christmas-eyebrow{font-size:12px;margin-bottom:12px}.christmas-hero-actions{gap:8px 18px;max-width:280px}.christmas-primary,.christmas-secondary{font-size:13px;min-height:44px}.christmas-primary{padding:10px 14px}.christmas-secondary{min-height:36px}.christmas-shipping{font-size:12px;margin-top:10px;max-width:220px;line-height:1.5}.christmas-delivery{font-size:13px;max-width:230px}}
</style>
