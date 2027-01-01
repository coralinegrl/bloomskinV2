<template>
  <article v-if="video" class="product-tiktok" :aria-label="`Video de ${product.nombre}`">
    <div ref="frameElement" class="product-tiktok-frame">
      <iframe v-if="loaded" :key="playerUrl" :src="playerUrl" :title="`TikTok de @${video.creator}: ${product.nombre}`"
        :allow="automatic ? 'autoplay; fullscreen' : 'fullscreen'" allowfullscreen
        sandbox="allow-scripts allow-same-origin allow-presentation" referrerpolicy="strict-origin-when-cross-origin" @error="failed = true"></iframe>
      <div v-else class="product-tiktok-placeholder">
        <button type="button" class="product-tiktok-play" :aria-label="`Reproducir video de @${video.creator}`" @click="playManually"><Play :size="28" aria-hidden="true" /><span>Reproducir video</span></button>
        <p v-if="failed" role="status">No se pudo cargar el video.</p>
      </div>
      <button v-if="loaded" type="button" class="product-tiktok-pause" :aria-label="`Pausar video de @${video.creator}`" title="Pausar video" @click="pause"><Pause :size="20" aria-hidden="true" /></button>
    </div>
    <div class="product-tiktok-caption">
      <a :href="video.url" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" :aria-label="`Ver en TikTok: @${video.creator}`"><span>TikTok · @{{ video.creator }}</span><ExternalLink :size="15" aria-hidden="true" /></a>
      <h3>{{ product.nombre }}</h3>
      <button type="button" class="product-tiktok-select" :aria-label="`Ver producto: ${product.nombre}`" @click="$emit('select', product)">Ver producto<ArrowUpRight :size="18" aria-hidden="true" /></button>
    </div>
  </article>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowUpRight, ExternalLink, Pause, Play } from 'lucide-vue-next'
import { parseProductTikTok, productTikTokPlayerUrl } from '../../utils/productTikTok.mjs'

const props = defineProps({ product: { type: Object, required: true }, suspended: { type: Boolean, default: false } })
defineEmits(['select'])
const video = computed(() => parseProductTikTok(props.product.tiktok_url))
const frameElement = ref(null), inView = ref(false), pageVisible = ref(false), reducedMotion = ref(true)
const manualRequested = ref(false), userPaused = ref(false), failed = ref(false), observerAvailable = ref(false)
const automatic = computed(() => observerAvailable.value && !reducedMotion.value && !userPaused.value)
const loaded = computed(() => !!video.value && inView.value && pageVisible.value && !props.suspended && !failed.value && (manualRequested.value || automatic.value))
const playerUrl = computed(() => productTikTokPlayerUrl(props.product.tiktok_url, { autoplay: automatic.value }))
let observer, motion, disposed = false

function measure() {
  const rect = frameElement.value?.getBoundingClientRect()
  inView.value = !!rect && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth
}
function visibilityChanged() { pageVisible.value = document.visibilityState === 'visible' }
function motionChanged() { reducedMotion.value = motion.matches; manualRequested.value = false }
function pause() { userPaused.value = true; manualRequested.value = false; nextTick(() => frameElement.value?.querySelector('button')?.focus()) }
function playManually() {
  measure(); failed.value = false; userPaused.value = true; manualRequested.value = true
  nextTick(() => frameElement.value?.querySelector('iframe')?.focus())
}
function observe() {
  observer?.disconnect(); inView.value = false
  if (!frameElement.value || disposed) return
  if (observer) observer.observe(frameElement.value)
}
watch([inView, pageVisible, () => props.suspended], ([visible, active, suspended]) => {
  if (!visible || !active || suspended) { manualRequested.value = false; failed.value = false }
}, { flush: 'sync' })
watch([() => props.product.id, () => props.product.tiktok_url], async () => {
  manualRequested.value = false; userPaused.value = false; failed.value = false; inView.value = false
  await nextTick(); observe()
}, { flush: 'sync' })
onMounted(() => {
  visibilityChanged()
  motion = window.matchMedia('(prefers-reduced-motion: reduce)'); motionChanged()
  motion.addEventListener('change', motionChanged)
  document.addEventListener('visibilitychange', visibilityChanged)
  if ('IntersectionObserver' in window) {
    observerAvailable.value = true
    observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1]
      if (!disposed) inView.value = entry.isIntersecting && entry.intersectionRatio >= .25
    }, { threshold: [0, .25], rootMargin: '0px' })
    observe()
  } else {
    // Older browsers stay manual, with geometry checks only to unload off-screen frames.
    measure(); window.addEventListener('scroll', measure, true); window.addEventListener('resize', measure)
  }
})
onBeforeUnmount(() => {
  disposed = true; observer?.disconnect(); motion?.removeEventListener('change', motionChanged)
  document.removeEventListener('visibilitychange', visibilityChanged)
  window.removeEventListener('scroll', measure, true); window.removeEventListener('resize', measure)
})
</script>

<style scoped>
.product-tiktok{min-width:0;display:grid;align-content:start;gap:16px;scroll-snap-align:start;color:var(--dark,#30242a);letter-spacing:0}
.product-tiktok *{box-sizing:border-box;letter-spacing:0}
.product-tiktok-frame{position:relative;justify-self:center;width:min(100%,300px,36.5625svh);aspect-ratio:9/16;background:#f4f1f3;border:1px solid var(--line-soft,#e5dce0);border-radius:6px;overflow:hidden}
.product-tiktok iframe,.product-tiktok-placeholder{width:100%;height:100%;position:absolute;inset:0;border:0}
.product-tiktok-placeholder{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;gap:12px}
.product-tiktok button,.product-tiktok a{font:inherit;min-height:44px;cursor:pointer}
.product-tiktok-play{display:grid;justify-items:center;align-content:center;gap:12px;background:none;border:0;color:var(--rose-dark,#913b5a);padding:16px;max-width:100%;font-size:14px!important}
.product-tiktok-placeholder p{font-size:13px;line-height:1.5;text-align:center;margin:0}
.product-tiktok-pause{position:absolute;top:8px;right:8px;width:44px;min-height:44px;display:grid;place-items:center;border:1px solid #fff9;border-radius:5px;background:#241b22;color:#fff;z-index:1}
.product-tiktok-caption{display:grid;gap:8px;min-width:0;max-width:320px;width:100%;justify-self:center}
.product-tiktok-caption a{display:flex;align-items:center;justify-content:space-between;gap:8px;overflow-wrap:anywhere;text-decoration:none;color:var(--text-muted,#6c5762);font-size:12px}
.product-tiktok-caption a span{min-width:0}.product-tiktok svg{flex-shrink:0}
.product-tiktok h3{font-family:inherit;font-size:15px;line-height:1.5;font-weight:600;margin:0;overflow-wrap:anywhere}
.product-tiktok-select{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border:0;border-bottom:1px solid var(--line-soft,#e5dce0);background:none;text-align:left;color:var(--rose-dark,#913b5a);font-size:13px!important}
.product-tiktok :focus-visible{outline:2px solid var(--rose-dark,#913b5a);outline-offset:3px}
</style>
