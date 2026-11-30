<template>
  <section class="christmas-hero" aria-labelledby="christmas-title">
    <picture class="christmas-hero-picture"><source media="(max-width:600px)" srcset="/seasonal/bloomskin-christmas-mobile-2026.jpg"><img class="christmas-hero-photo" src="/seasonal/bloomskin-christmas-2026.jpg" alt="" width="1774" height="887" fetchpriority="high" decoding="async"></picture>
    <div class="christmas-hero-inner">
      <div class="christmas-hero-copy">
        <p class="christmas-eyebrow"><Gift :size="17" aria-hidden="true"/> Un diciembre muy Bloomskin</p>
        <h1 id="christmas-title">Navidad en<br><em>Bloomskin</em></h1>
        <p class="christmas-description">Un poquito de glow para regalar.<br>Y otro poquito para ti.</p>
        <div class="christmas-hero-actions"><a href="#regalitos-navidad" class="christmas-primary">Encontrar mi regalito <ArrowDown :size="18" aria-hidden="true"/></a><RouterLink to="/catalogo" class="christmas-secondary">Ver todo el catálogo <ArrowUpRight :size="17" aria-hidden="true"/></RouterLink></div>
        <p v-if="deliveryNote" class="christmas-delivery"><Truck :size="17" aria-hidden="true"/><span>{{ deliveryNote }}</span></p>
        <RouterLink v-else to="/envios" class="christmas-shipping">Consulta tiempos y opciones de envío <ArrowUpRight :size="14" aria-hidden="true"/></RouterLink>
      </div>
    </div>
  </section>
</template>
<script setup>
import {RouterLink} from 'vue-router'
import {Gift,ArrowDown,ArrowUpRight,Truck} from 'lucide-vue-next'
defineProps({deliveryNote:{type:String,default:''}})
</script>
<style scoped>
.christmas-hero{position:relative;isolation:isolate;min-height:min(560px,calc(100svh - 230px));display:grid;align-items:center;overflow:hidden;background:#f8dce5;color:#57283a}
.christmas-hero-picture{position:absolute;inset:0;z-index:-1}.christmas-hero-photo{width:100%;height:100%;object-fit:cover;object-position:center;display:block}
.christmas-hero-inner{width:100%;max-width:1264px;margin:0 auto;padding:42px 24px}
.christmas-hero-copy{max-width:540px}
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
