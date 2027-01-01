<template>
  <div>
    <AnnouncementBar />
    <AppHeader
      v-model:search-term="headerSearch"
      :account-label="customerAuth.isAuthenticated ? (customerAuth.user?.nombre || 'Mi cuenta') : 'Entrar'"
      :is-authenticated="customerAuth.isAuthenticated"
      :cart-count="cart.count"
      @search-submit="submitHeaderSearch"
      @account-click="handleAccountClick"
      @favorites-click="handleFavoritesClick"
      @cart-click="cart.openDrawer('cart')"
      @category-select="selectCategory"
    />

    <ChristmasHero v-if="storeConfig.christmasActive" :delivery-note="storeConfig.operations.christmas_delivery_note"/>
    <section v-else class="hero">
      <div class="hero-left">
        <div class="hero-tag">{{ homeContent.hero.tag }}</div>
        <h1 class="hero-title">{{ homeContent.hero.title }}<br /><em>{{ homeContent.hero.emphasis }}</em></h1>
        <p class="hero-desc">
          {{ homeContent.hero.description }}
        </p>
        <div class="hero-trust-row" aria-label="Beneficios Bloomskin">
          <span>Stock real</span>
          <span>Productos originales</span>
          <span>Asesoría por WhatsApp</span>
        </div>
        <div class="hero-btns">
          <a href="#mas-vendidos" class="btn-primary">{{ homeContent.hero.primary_cta_label }}</a>
          <RouterLink to="/catalogo" class="btn-outline">{{ homeContent.hero.secondary_cta_label }}</RouterLink>
          <a v-if="whatsappClub.enabled" class="btn-whatsapp-hero" :href="whatsappGroupUrl" target="_blank" rel="noreferrer">Grupo WhatsApp</a>
        </div>
      </div>

      <div class="hero-right">
        <button
          v-for="tile in heroTiles"
          :key="tile.name"
          class="hero-tile"
          :class="`tile-${tile.name.toLowerCase().replaceAll(' ', '-')}`"
          type="button"
          @click="selectCategory(tile.name)"
        >
          <div class="tile-visual">
            <img v-if="tile.image_url" :src="tile.image_url" :alt="tile.label" class="tile-photo" />
            <div v-else :class="tile.shape"></div>
          </div>
          <div class="tile-name">{{ tile.label }}</div>
          <div class="tile-count">{{ tile.count }} productos</div>
        </button>
      </div>
    </section>

    <ChristmasGifts v-if="storeConfig.christmasActive" :products="productos" :loading="productsLoading" @quick-view="openQuickView"/>
    <div class="promo-band">
      <component
        :is="promoIconKey(promo.icon) === 'whatsapp' ? 'a' : 'div'"
        v-for="(promo, index) in visiblePromoItems"
        :key="`promo-${index}`"
        class="promo-item"
        :class="{ 'promo-link-item': promoIconKey(promo.icon) === 'whatsapp' }"
        v-bind="promoIconKey(promo.icon) === 'whatsapp' ? { href: whatsappGroupUrl, target: '_blank', rel: 'noreferrer' } : {}"
      >
        <div class="promo-icon" :class="{ 'promo-flag-icon': promoIconKey(promo.icon) === 'flag-kr' }" aria-hidden="true">
          <svg v-if="promoIconKey(promo.icon) === 'truck'" viewBox="0 0 24 24" class="promo-svg" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M3 7h11v8H3z" />
            <path d="M14 10h3l3 3v2h-6z" />
            <circle cx="7.5" cy="17.5" r="1.5" />
            <circle cx="17.5" cy="17.5" r="1.5" />
          </svg>
          <svg v-else-if="promoIconKey(promo.icon) === 'gift'" viewBox="0 0 24 24" class="promo-svg" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 9h16v11H4z" />
            <path d="M12 9v11" />
            <path d="M3 9h18v-3H3z" />
            <path d="M12 9H7.5a2.5 2.5 0 1 1 0-5c2.4 0 3.6 2.5 4.5 5Z" />
            <path d="M12 9h4.5a2.5 2.5 0 1 0 0-5C14.1 4 12.9 6.5 12 9Z" />
          </svg>
          <svg v-else-if="promoIconKey(promo.icon) === 'whatsapp'" viewBox="0 0 24 24" class="promo-svg whatsapp-mark" aria-hidden="true">
            <path d="M12 3.5a8.5 8.5 0 0 0-7.2 13L3.9 20l3.6-1a8.5 8.5 0 1 0 4.5-15.5Zm0 1.8a6.7 6.7 0 1 1 0 13.4c-1.2 0-2.4-.3-3.4-.9l-.3-.2-1.9.5.5-1.8-.2-.3A6.7 6.7 0 0 1 12 5.3Z" />
            <path d="M9.6 8.1c.2-.3.4-.4.7-.4h.5c.2 0 .4.1.5.4l.6 1.4c.1.3.1.5-.1.7l-.4.5c-.1.2-.1.3 0 .5.5.8 1.2 1.5 2 2 .2.1.3.1.5 0l.6-.4c.2-.2.4-.2.7-.1l1.4.6c.3.1.4.3.4.6v.5c0 .3-.1.5-.4.7-.5.3-1.1.5-1.8.4-1-.1-2.4-.7-3.7-2-1.3-1.3-1.9-2.7-2-3.7-.1-.7.1-1.3.4-1.8Z" />
          </svg>
          <!-- Public-domain source: commons.wikimedia.org/wiki/File:Flag_of_South_Korea.svg -->
          <img v-else-if="promoIconKey(promo.icon) === 'flag-kr'" src="/brand/flag-south-korea.png" class="promo-flag" width="36" height="24" alt="" />
          <span v-else class="promo-fallback">{{ promo.title?.slice(0, 1) || 'B' }}</span>
        </div>
        <div class="promo-text"><strong>{{ promo.title }}</strong><span>{{ promo.copy }}</span></div>
      </component>
    </div>

    <section class="showcase-section showcase-section-centered" id="mas-vendidos">
      <ChristmasAccent v-if="storeConfig.christmasActive"/>
      <div class="section-header section-header-centered">
        <div>
          <div class="section-tag">{{ homeContent.bestSellers.tag }}</div>
          <h2 class="section-title">{{ homeContent.bestSellers.title }}</h2>
          <p class="section-copy section-copy-centered">{{ homeContent.bestSellers.copy }}</p>
        </div>
        <RouterLink class="section-link" to="/catalogo">{{ homeContent.bestSellers.link_label }}</RouterLink>
      </div>

      <div v-if="bestSellers.length" class="best-seller-carousel" aria-live="polite">
        <div class="best-seller-viewport">
          <div
            class="best-seller-track"
            :class="{ resetting: bestSellerResetting }"
            :style="{ '--carousel-index': renderedBestSellerIndex }"
            @transitionend="handleBestSellerTransitionEnd"
          >
          <ProductCard
            v-for="(product, index) in carouselBestSellers"
            :key="`best-seller-${product.id}-${index}`"
            :producto="product"
            quick-view
            @quick-view="openQuickView"
          />
          </div>
        </div>
        <div v-if="bestSellers.length > 1" class="carousel-progress" aria-hidden="true">
          <span
            v-for="(_, index) in bestSellers"
            :key="`best-seller-dot-${index}`"
            :class="{ active: index === activeBestSellerIndex }"
          ></span>
        </div>
      </div>
    </section>

    <section v-if="tiktokProducts.length" class="showcase-section home-tiktok-section" aria-labelledby="home-tiktok-title">
      <div class="section-header"><h2 id="home-tiktok-title" class="section-title">Míralo en acción</h2></div>
      <div class="home-tiktok-grid">
        <ProductTikTok v-for="product in tiktokProducts" :key="product.id" :product="product" :suspended="!!quickViewProduct || cart.open || ui.authModalOpen" @select="openQuickView" />
      </div>
    </section>

    <div v-if="sectionVisibility.reviews && homeReviews.length" class="section-divider" aria-hidden="true"></div>

    <section v-if="sectionVisibility.reviews && homeReviews.length" class="home-reviews-section home-reviews-priority">
      <div class="section-header section-header-centered">
        <div>
          <div class="section-tag">Reseñas reales</div>
          <h2 class="section-title">Lo que cuentan las clientas</h2>
          <p class="section-copy section-copy-centered">
            Opiniones verificadas de compras entregadas, para comprar con más confianza desde experiencias reales.
          </p>
        </div>
      </div>

      <div class="home-reviews-grid">
        <RouterLink
          v-for="review in homeReviews"
          :key="review.id"
          class="home-review-card"
          :to="{ name: 'product-detail', params: { id: review.producto_id } }"
        >
          <div class="home-review-top">
            <div>
              <span>{{ review.producto_marca }}</span>
              <strong>{{ review.producto_nombre }}</strong>
            </div>
            <StarRating :value="review.rating" />
          </div>
          <p>{{ review.contenido }}</p>
          <small>{{ review.cliente_nombre }}</small>
        </RouterLink>
      </div>
    </section>

    <div v-if="whatsappClub.enabled" class="section-divider" aria-hidden="true"></div>

    <section v-if="whatsappClub.enabled" class="whatsapp-club-section whatsapp-priority-section">
      <div class="whatsapp-club-card">
        <div class="whatsapp-club-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" class="whatsapp-club-svg whatsapp-mark" aria-hidden="true">
            <path d="M12 3.5a8.5 8.5 0 0 0-7.2 13L3.9 20l3.6-1a8.5 8.5 0 1 0 4.5-15.5Zm0 1.8a6.7 6.7 0 1 1 0 13.4c-1.2 0-2.4-.3-3.4-.9l-.3-.2-1.9.5.5-1.8-.2-.3A6.7 6.7 0 0 1 12 5.3Z" />
            <path d="M9.6 8.1c.2-.3.4-.4.7-.4h.5c.2 0 .4.1.5.4l.6 1.4c.1.3.1.5-.1.7l-.4.5c-.1.2-.1.3 0 .5.5.8 1.2 1.5 2 2 .2.1.3.1.5 0l.6-.4c.2-.2.4-.2.7-.1l1.4.6c.3.1.4.3.4.6v.5c0 .3-.1.5-.4.7-.5.3-1.1.5-1.8.4-1-.1-2.4-.7-3.7-2-1.3-1.3-1.9-2.7-2-3.7-.1-.7.1-1.3.4-1.8Z" />
          </svg>
        </div>
        <div class="whatsapp-club-copy">
          <div class="section-tag">{{ whatsappClub.tag }}</div>
          <h2 class="section-title">{{ whatsappClub.title }}</h2>
          <p class="section-copy left">
            {{ whatsappClub.copy }}
          </p>
        </div>
        <a class="btn-primary whatsapp-club-btn" :href="whatsappGroupUrl" target="_blank" rel="noreferrer">
          {{ whatsappClub.button_label }}
        </a>
      </div>
    </section>

    <div v-if="sectionVisibility.editorial" class="section-divider" aria-hidden="true"></div>

    <section v-if="sectionVisibility.editorial" class="editorial-section">
      <div class="section-header">
        <div class="section-tag">{{ homeContent.editorial.tag }}</div>
        <h2 class="section-title">{{ homeContent.editorial.title }}</h2>
        <p class="section-copy section-copy-centered">{{ homeContent.editorial.copy }}</p>
      </div>

      <div class="editorial-grid">
        <button
          v-for="(card, index) in homeContent.editorial.cards"
          :key="`editorial-${index}`"
          class="editorial-card"
          :class="`editorial-${card.tone || 'rose'}`"
          @click="selectCategory(card.category)"
        >
          <span class="editorial-kicker">{{ card.kicker }}</span>
          <strong>{{ card.title }}</strong>
          <p>{{ card.copy }}</p>
          <span class="editorial-link">{{ card.link_label }}</span>
        </button>
      </div>
    </section>

    <section v-if="sectionVisibility.newIn" class="showcase-section showcase-section-centered">
      <div class="section-header section-header-centered">
        <div>
          <div class="section-tag">{{ homeContent.newIn.tag }}</div>
          <h2 class="section-title">{{ homeContent.newIn.title }}</h2>
          <p class="section-copy section-copy-centered">{{ homeContent.newIn.copy }}</p>
        </div>
        <RouterLink class="section-link" to="/catalogo">{{ homeContent.newIn.link_label }}</RouterLink>
      </div>

      <div class="showcase-grid compact">
        <ProductCard
          v-for="product in newArrivals"
          :key="product.id"
          :producto="product"
          quick-view
          @quick-view="openQuickView"
        />
      </div>
    </section>

    <div class="section-divider" aria-hidden="true"></div>

    <section class="catalog-cta-section">
      <div class="catalog-cta-card">
        <div>
          <div class="section-tag">{{ homeContent.catalogCta.tag }}</div>
          <h2 class="section-title">{{ homeContent.catalogCta.title }}</h2>
          <p class="section-copy left">{{ homeContent.catalogCta.copy }}</p>
        </div>
        <RouterLink class="btn-primary" to="/catalogo">{{ homeContent.catalogCta.button_label }}</RouterLink>
      </div>
    </section>

    <div v-if="sectionVisibility.news && (newsItems.length || newsLoading)" class="section-divider" aria-hidden="true"></div>

    <section v-if="sectionVisibility.news && newsItems.length" class="news-section">
      <div class="section-header section-header-centered">
        <div>
          <div class="section-tag">K-Beauty News</div>
          <h2 class="section-title">Qué se está moviendo en Corea del Sur</h2>
          <p class="section-copy section-copy-centered">
            Noticias y señales de la industria coreana para entender lanzamientos, marcas y tendencias que hoy inspiran el skincare.
          </p>
        </div>
      </div>

      <div class="news-grid">
        <a
          v-for="item in newsItems"
          :key="item.url"
          class="news-card"
          :href="item.url"
          target="_blank"
          rel="noreferrer"
        >
          <span class="news-source">{{ item.source }}</span>
          <strong>{{ item.title }}</strong>
          <span class="news-link">Leer noticia</span>
        </a>
      </div>
    </section>

    <div v-else-if="sectionVisibility.news && newsLoading" class="news-loading">Cargando noticias de K-Beauty...</div>

    <section v-if="sectionVisibility.newsletter" class="newsletter-section">
      <div class="newsletter-tag">{{ homeContent.newsletter.tag }}</div>
      <h2 class="newsletter-title">{{ homeContent.newsletter.title }}<br /><em>{{ homeContent.newsletter.emphasis }}</em></h2>
      <p class="newsletter-sub">{{ homeContent.newsletter.copy }}</p>
      <form class="newsletter-form" @submit.prevent="suscribir" :aria-busy="newsletterLoading">
        <input v-model.trim="newsletterEmail" type="email" name="email" autocomplete="email" aria-label="Correo electrónico" required :placeholder="homeContent.newsletter.placeholder" />
        <button type="submit" :disabled="newsletterLoading || suscritoOk">
          {{ suscritoOk ? 'Suscripción lista' : newsletterLoading ? 'Enviando...' : homeContent.newsletter.button_label }}
        </button>
      </form>
    </section>

    <RecentlyViewed :catalog-products="productos" />
    <StoreFooter />
    <ProductQuickViewModal :product="quickViewProduct" @close="quickViewProduct = null" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {useStoreConfig} from '../stores/storeConfig.js'
import {useProductSearchStore} from '../stores/productSearch.js'
const productSearch=useProductSearchStore()
const storeConfig=useStoreConfig()
import { defaultHomeSections, defaultWhatsappClub } from '../constants/storeContent.js'
import RecentlyViewed from '../components/store/RecentlyViewed.vue'
import { RouterLink, useRouter } from 'vue-router'
import { mensajesApi, newsApi, productosApi, resolveAssetUrl, reviewsApi, settingsApi } from '../api/index.js'
import AppHeader from '../components/store/AppHeader.vue'
import ProductCard from '../components/store/ProductCard.vue'
import ProductQuickViewModal from '../components/store/ProductQuickViewModal.vue'
import ProductTikTok from '../components/store/ProductTikTok.vue'
import { hasPublishedTikTok } from '../utils/productTikTok.mjs'
import StarRating from '../components/store/StarRating.vue'
import StoreFooter from '../components/store/StoreFooter.vue'
import AnnouncementBar from '../components/ui/AnnouncementBar.vue'
import ChristmasHero from '../components/store/ChristmasHero.vue'
import ChristmasGifts from '../components/store/ChristmasGifts.vue'
import ChristmasAccent from '../components/store/ChristmasAccent.vue'
import { useCartStore } from '../stores/cart.js'
import { useCustomerAuthStore } from '../stores/customerAuth.js'
import { useUiStore } from '../stores/ui.js'

const router = useRouter()
const ui = useUiStore()
const cart = useCartStore()
const customerAuth = useCustomerAuthStore()

const productos = ref([])
const productsLoading = ref(true)
const siteSettings = ref({
  home: {
    hero: {
      tag: 'K-Beauty original en Chile',
      title: 'Skincare coreano',
      emphasis: 'listo para tu rutina',
      description: 'Productos originales, stock real y asesoría cercana para elegir limpiadores, serums, hidratantes y solares sin perderte entre mil opciones.',
      primary_cta_label: 'Ver más vendidos',
      secondary_cta_label: 'Ver catálogo',
    },
    categoryTiles: [],
    promoItems: [
      { icon: 'truck', title: 'Envío gratis', copy: 'Sobre $49.990 según cobertura vigente' },
      { icon: 'flag-kr', title: 'Originales de Corea', copy: 'Selección auténtica de K-Beauty' },
      { icon: 'gift', title: 'Stock real', copy: 'Compras con disponibilidad actualizada' },
      { icon: 'whatsapp', title: 'Grupo de ofertas', copy: 'Drops y descuentos secretos por WhatsApp' },
    ],
    bestSellers: {
      tag: 'Best Sellers',
      title: 'Favoritos Bloomskin',
      copy: 'Los productos que más se repiten en carritos y rutinas: una entrada rápida a lo que mejor se mueve en Bloomskin.',
      link_label: 'Ver catálogo',
    },
    editorial: {
      tag: 'Descubre por necesidad',
      title: 'Compra por necesidad',
      copy: 'Elige según el momento de tu rutina y llega más rápido al tipo de producto que estás buscando.',
      cards: [
        { kicker: 'Rutina base', title: 'Empieza por una limpieza suave', copy: 'Espumas, geles y básicos suaves para empezar una rutina coreana sin complicarte.', link_label: 'Explorar limpiadores →', category: 'Limpiadores', tone: 'rose' },
        { kicker: 'Uso diario', title: 'Protección solar que sí vas a querer usar', copy: 'Filtros ligeros, cómodos y amables con el maquillaje para todos los días.', link_label: 'Ver solares →', category: 'Protección Solar', tone: 'sage' },
        { kicker: 'Tratamiento', title: 'Serums para hidratación y glow', copy: 'Serums para hidratación, luminosidad, textura y manchas con una selección más clara y útil.', link_label: 'Ir a serums →', category: 'Serums', tone: 'cream' },
      ],
    },
    newIn: {
      tag: 'New In',
      title: 'Novedades y hallazgos',
      copy: 'Novedades, lanzamientos y fórmulas que están marcando tendencia en el universo K-Beauty.',
      link_label: 'Ver novedades',
    },
    catalogCta: {
      tag: 'Catálogo completo',
      title: '¿Quieres verlo todo?',
      copy: 'Abre el catálogo completo con filtros por categoría, marca, precio, stock y promociones.',
      button_label: 'Abrir catálogo',
    },
    newsletter: {
      tag: 'Correo Bloomskin',
      title: 'Lanzamientos, tips y',
      emphasis: 'cupones especiales',
      copy: 'Suscríbete para recibir novedades, favoritos coreanos y beneficios ocasionales sin depender de redes sociales.',
      placeholder: 'tu@email.com',
      button_label: 'Suscribirme',
    },
  },
})
const headerSearch = ref('')
const newsletterEmail = ref('')
const newsletterLoading = ref(false)
const suscritoOk = ref(false)
const newsItems = ref([])
const newsLoading = ref(false)
const homeReviews = ref([])
const bestSellerIndex = ref(0)
const renderedBestSellerIndex = ref(0)
const bestSellerResetting = ref(false)
const quickViewProduct = ref(null)
const tiktokProducts = computed(() => productos.value.filter(hasPublishedTikTok))
const whatsappClub = computed(() => ({ ...defaultWhatsappClub, ...siteSettings.value.home?.whatsappClub }))
const sectionVisibility = computed(() => ({ ...defaultHomeSections, ...siteSettings.value.home?.sections }))
const whatsappGroupUrl = computed(() => whatsappClub.value.url)
const visiblePromoItems = computed(() => homeContent.value.promoItems.filter(promo => whatsappClub.value.enabled || promoIconKey(promo.icon) !== 'whatsapp'))
let bestSellerTimer = null

const categoryAliases = {
  'Tónicos': 'Tonicos',
  'Protección Solar': 'Protección Solar',
}

const tileStyles = ['bottle1', 'bottle2', 'bottle3', 'bottle4']
const homeContent = computed(() => ({...siteSettings.value.home,promoItems:(siteSettings.value.home.promoItems || []).map(item=>item.icon==='truck' ? {...item,title:storeConfig.operations.free_shipping_enabled ? 'Envío gratis' : 'Despachos',copy:storeConfig.operations.free_shipping_enabled ? `Desde $${Number(storeConfig.operations.free_shipping_threshold).toLocaleString('es-CL')} según cobertura vigente` : `Desde ${storeConfig.operations.pickup_city}`} : item)}))

const heroTiles = computed(() => {
  const counts = productos.value.reduce((acc, product) => {
    const category = normalizeCategory(product.categoria)
    acc[category] = (acc[category] || 0) + 1
    return acc
  }, {})

  return ['Serums', 'Hidratantes', 'Limpiadores', 'Protección Solar']
    .map((category, index) => {
      const config = homeContent.value.categoryTiles.find(tile => normalizeCategory(tile.category) === category)
      return {
        name: category,
        label: config?.label || category,
        count: counts[category] || 0,
        shape: tileStyles[index % tileStyles.length],
        image_url: resolveAssetUrl(config?.image_url || ''),
      }
    })
    .filter(tile => tile.count)
})

const bestSellers = computed(() => {
  return productos.value
    .filter(product => product.badge === 'hot')
    .sort((a, b) => {
      const reviewDelta = Number(b.resenas || 0) - Number(a.resenas || 0)
      if (reviewDelta !== 0) return reviewDelta
      return Number(b.stock || 0) - Number(a.stock || 0)
    })
})

const visibleBestSellerCount = computed(() => Math.min(4, bestSellers.value.length || 4))

const carouselBestSellers = computed(() => {
  const items = bestSellers.value
  if (!items.length) return []
  return [...items, ...items.slice(0, visibleBestSellerCount.value)]
})

const activeBestSellerIndex = computed(() => {
  const total = bestSellers.value.length
  if (!total) return 0
  return bestSellerIndex.value % total
})

const newArrivals = computed(() => {
  const newItems = productos.value.filter(product => product.badge === 'new')
  if (newItems.length >= 4) return newItems.slice(0, 4)
  return [...productos.value].sort((a, b) => b.id - a.id).slice(0, 4)
})

const newsletterButtonLabel = computed(() => {
  if (suscritoOk.value) return 'Suscripcion lista'
  if (newsletterLoading.value) return 'Enviando...'
  return homeContent.value.newsletter.button_label
})

onMounted(async () => {
  window.addEventListener('focus', handleVisibilityRefresh)
  document.addEventListener('visibilitychange', handleVisibilityRefresh)
  await loadStoreData()
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', handleVisibilityRefresh)
  document.removeEventListener('visibilitychange', handleVisibilityRefresh)
  stopBestSellerCarousel()
})

watch(
  () => bestSellers.value.length,
  length => {
    bestSellerIndex.value = 0
    renderedBestSellerIndex.value = 0
    bestSellerResetting.value = false
    if (length > 1) {
      startBestSellerCarousel()
    } else {
      stopBestSellerCarousel()
    }
  },
  { immediate: true }
)

async function loadStoreData() {
  try {
    const [, { data }, { data: settingsData }] = await Promise.all([
      customerAuth.refreshProfile(),
      productosApi.listar(),
      settingsApi.site(),
    ])
    productos.value = data.map(product => ({
      ...product,
      categoria: normalizeCategory(product.categoria),
    }))
    productSearch.setProducts(productos.value)
    siteSettings.value = settingsData || siteSettings.value
    productsLoading.value = false
    if (sectionVisibility.value.reviews) await loadHomeReviews()
    if (!sectionVisibility.value.news) return
    newsLoading.value = true
    try {
      const { data: newsData } = await newsApi.kbeauty()
      newsItems.value = Array.isArray(newsData?.items) ? newsData.items.slice(0, 4) : []
    } catch (newsError) {
      console.error('Error cargando noticias K-Beauty', newsError)
    } finally {
      newsLoading.value = false
    }
  } catch (error) {
    console.error('Error cargando home', error)
    ui.error('No pudimos cargar la portada. Intenta nuevamente.')
  } finally {
    productsLoading.value = false
  }
}

async function handleVisibilityRefresh() {
  if (document.visibilityState && document.visibilityState !== 'visible') return
  try {
    const { data } = await productosApi.listar()
    productos.value = data.map(product => ({
      ...product,
      categoria: normalizeCategory(product.categoria),
    }))
    productSearch.setProducts(productos.value)
    await loadHomeReviews()
  } catch (error) {
    console.error('No se pudo refrescar la portada', error)
  }
}

async function loadHomeReviews() {
  try {
    const { data } = await reviewsApi.home(6)
    homeReviews.value = Array.isArray(data) ? data : []
  } catch (error) {
    console.error('No se pudieron cargar las reseñas del home', error)
    homeReviews.value = []
  }
}

function normalizeCategory(category) {
  if (!category) return 'Sin categoría'
  return categoryAliases[category] || category
}

function startBestSellerCarousel() {
  stopBestSellerCarousel()
  bestSellerTimer = window.setInterval(() => {
    const total = bestSellers.value.length
    if (total <= 1) return
    bestSellerResetting.value = false
    renderedBestSellerIndex.value += 1
    bestSellerIndex.value = renderedBestSellerIndex.value % total
  }, 4000)
}

function stopBestSellerCarousel() {
  if (!bestSellerTimer) return
  window.clearInterval(bestSellerTimer)
  bestSellerTimer = null
}

function handleBestSellerTransitionEnd(event) {
  if (!event.target?.classList?.contains('best-seller-track')) return
  const total = bestSellers.value.length
  if (!total || renderedBestSellerIndex.value < total) return

  bestSellerResetting.value = true
  renderedBestSellerIndex.value = 0
  bestSellerIndex.value = 0
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      bestSellerResetting.value = false
    })
  })
}

function promoIconKey(icon) {
  return String(icon || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
}

function goToCatalog(category) {
  const query = category ? { category } : {}
  if (headerSearch.value) query.q = headerSearch.value
  router.push({ name: 'catalog', query })
}

function selectCategory(category) {
  goToCatalog(category)
}

function submitHeaderSearch() {
  goToCatalog()
}

function openQuickView(product) {
  quickViewProduct.value = product
}

function handleAccountClick() {
  if (customerAuth.isAuthenticated) {
    router.push({ name: 'customer-account' })
    return
  }

  ui.openAuthModal('login')
}

function handleFavoritesClick() {
  if (customerAuth.isAuthenticated) {
    router.push({ name: 'customer-account', hash: '#favoritos' })
    return
  }

  router.push({ name: 'saved-products' })
}

async function suscribir() {
  if (newsletterLoading.value || suscritoOk.value) return
  if (!newsletterEmail.value) {
    ui.info('Ingresa tu email para suscribirte.')
    return
  }

  newsletterLoading.value = true

  try {
    await mensajesApi.suscribir(newsletterEmail.value)
    suscritoOk.value = true
    newsletterEmail.value = ''
    ui.success('Te sumaste a la comunidad. Revisa tu correo para futuras novedades.')
  } catch (error) {
    console.error(error)
    ui.error(error.response?.data?.error || 'No pudimos registrar tu email.')
  } finally {
    newsletterLoading.value = false
  }
}
</script>

<style scoped>
.hero > *, .whatsapp-club-card > *, .promo-item > *, .catalog-cta-card > * { min-width: 0; }
.hero, .hero-right { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.home-tiktok-section{min-width:0}.home-tiktok-section .section-title{letter-spacing:0;font-size:36px;line-height:1.2;margin:0 0 28px}.home-tiktok-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:28px}
@media(max-width:760px){.home-tiktok-section .section-title{font-size:28px}.home-tiktok-grid{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:min(82vw,320px);gap:20px;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;padding:4px 3px 14px}}
.hero-desc, .section-copy, .whatsapp-club-copy { overflow-wrap: anywhere; }
header { background: var(--white); border-bottom: 1px solid #edd8df; position: sticky; top: 0; z-index: 50; }
.header-inner { max-width: 1280px; margin: 0 auto; padding: 0 32px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; min-height: 80px; gap: 20px; }
.logo { text-align: center; display: inline-flex; justify-content: center; }
.logo-lockup { display: inline-flex; align-items: center; gap: 10px; }
.logo-image { width: 46px; height: 46px; object-fit: contain; display: block; filter: drop-shadow(0 8px 18px rgba(217,109,144,.12)); border-radius: 14px; }
.logo-wording { display: flex; flex-direction: column; align-items: flex-start; }
.logo-text { font-family: 'Cormorant Garamond', serif; font-size: 28px; font-weight: 600; letter-spacing: .08em; color: var(--heart-deep); display: block; line-height: .9; }
.logo-sub { font-size: 8px; letter-spacing: .28em; color: var(--text-muted); text-transform: uppercase; display: block; margin-top: 4px; }
nav { display: flex; gap: 24px; }
.nav-link { background: none; border: none; font-size: 12px; font-weight: 500; letter-spacing: .1em; text-transform: uppercase; color: var(--dark-mid); padding: 4px 0; border-bottom: 1.5px solid transparent; transition: all .2s; }
.nav-link:hover { color: var(--rose); border-bottom-color: var(--rose); }
.header-right { display: flex; justify-content: flex-end; align-items: center; gap: 14px; }
.search-link { display: inline-flex; align-items: center; gap: 8px; padding: 9px 14px; min-width: 170px; border: 1px solid #e9d6dc; border-radius: 999px; background: linear-gradient(180deg,#fffafc,#fdf1f5); color: var(--text-muted); font-size: 12px; }
.search-link input { width: 100%; min-width: 0; border: none; background: transparent; outline: none; color: var(--dark); font-size: 12px; }
.search-link input::placeholder { color: var(--text-muted); }
.search-icon-btn { background: none; border: none; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
.account-btn { min-width: 0; border: 1px solid rgba(139, 63, 85, 0.12); background: linear-gradient(135deg, #fff9fa, #f8eff1); border-radius: 999px; padding: 9px 14px; text-align: center; }
.account-copy strong { font-size: 11px; color: var(--rose-dark); letter-spacing: .06em; text-transform: uppercase; white-space: nowrap; }
.icon-btn { background: none; border: none; color: var(--dark-mid); display: flex; align-items: center; transition: color .2s; position: relative; }
.icon-btn:hover { color: var(--rose); }
.cart-badge { position: absolute; top: -6px; right: -6px; background: var(--rose); color: white; border-radius: 50%; width: 16px; height: 16px; font-size: 9px; display: flex; align-items: center; justify-content: center; font-weight: 500; }
.hero { display: grid; grid-template-columns: 1.08fr .92fr; min-height: 560px; overflow: hidden; border-bottom: 1px solid rgba(139,63,85,.08); }
.hero-left { background: linear-gradient(135deg,#f9eaed,#f2d6de 50%,#e8c3cd); display: flex; flex-direction: column; justify-content: center; padding: 80px 72px; position: relative; overflow: hidden; }
.hero-tag,.section-tag,.newsletter-tag { display: inline-block; font-size: 10px; letter-spacing: .25em; text-transform: uppercase; color: var(--rose); background: rgba(196,100,122,.12); padding: 5px 14px; border-radius: 20px; width: fit-content; font-weight: 500; }
.hero-title,.section-title,.newsletter-title { font-family: 'Cormorant Garamond', serif; font-size: 58px; font-weight: 300; line-height: 1.06; color: var(--dark); }
.hero-title em,.newsletter-title em { font-style: italic; color: var(--rose); }
.hero-desc,.section-copy,.newsletter-sub,.footer-about { font-size: 14px; color: var(--dark-mid); line-height: 1.8; }
.hero-desc { max-width: 380px; margin-top: 18px; }
.hero-trust-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 22px;
}
.hero-trust-row span {
  padding: 7px 11px;
  border: 1px solid rgba(139,63,85,.12);
  border-radius: 999px;
  background: rgba(255,255,255,.42);
  color: var(--rose-dark);
  font-size: 11px;
  letter-spacing: .06em;
  text-transform: uppercase;
}
.hero-btns { display: flex; gap: 14px; margin-top: 32px; flex-wrap: wrap; }
.btn-primary,.btn-outline,.btn-whatsapp-hero { display: inline-flex; align-items: center; justify-content: center; border-radius: 2px; font-size: 12px; font-weight: 500; letter-spacing: .1em; text-transform: uppercase; padding: 13px 28px; }
.btn-primary { background: var(--rose-dark); color: #fff; border: none; }
.btn-outline { background: transparent; color: var(--rose-dark); border: 1.5px solid var(--rose-dark); }
.btn-whatsapp-hero {
  background: #278b55;
  color: #fff;
  border: 1.5px solid #278b55;
}

.hero-right { background: #edd8df; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 3px; }
.hero-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 28px 20px 24px; background: rgba(255,255,255,.25); border: none; text-align: center; }
.hero-tile:nth-child(1) { background: #f0dade; }
.hero-tile:nth-child(2) { background: #e8d0d8; }
.hero-tile:nth-child(3) { background: #d8c8cf; }
.hero-tile:nth-child(4) { background: #c8b8c0; }
.tile-visual { width: 150px; max-width: 100%; height: 190px; margin-bottom: 20px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.tile-photo { width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 12px 18px rgba(139,63,85,.16)); }
.bottle1 { width: 50px; height: 110px; background: linear-gradient(180deg,#faf0f3,#f0d8e0); border-radius: 25px 25px 8px 8px; border: 1px solid rgba(196,100,122,.2); }
.bottle2 { width: 70px; height: 90px; background: linear-gradient(180deg,#fff,#f4ebe2); border-radius: 8px; border: 1px solid rgba(196,100,122,.15); }
.bottle3 { width: 55px; height: 100px; background: linear-gradient(180deg,#9db8a3,#7a9e83); border-radius: 6px 6px 10px 10px; }
.bottle4 { width: 80px; height: 80px; background: linear-gradient(135deg,#f9eaed,#f0d4da); border-radius: 50%; }
.tile-name { font-size: 14px; letter-spacing: 0; color: var(--dark-mid); font-weight: 500; overflow-wrap: anywhere; }
.tile-count { font-size: 12px; color: var(--text-muted); margin-top: 6px; }

.promo-band,.showcase-section,.editorial-section,.catalog-cta-section,.home-reviews-section,.whatsapp-club-section,footer { max-width: 1280px; margin: 0 auto; padding-left: 32px; padding-right: 32px; }
.promo-band { display: grid; grid-template-columns: repeat(4,1fr); gap: 14px; margin-top: 28px; }
.promo-item { background: var(--sage-light); border: 1px solid #c8dcc8; border-radius: 22px; padding: 18px 18px; display: flex; align-items: center; gap: 12px; }
.promo-link-item {
  color: inherit;
  text-decoration: none;
  background: linear-gradient(135deg, #eef9f0, #fff6f9);
  border-color: rgba(72,151,107,.26);
  transition: transform .2s ease, box-shadow .2s ease;
}
.promo-link-item:hover {
  transform: translateY(-2px);
  box-shadow: 0 14px 28px rgba(39,139,85,.12);
}
.promo-icon { width: 40px; height: 40px; background: var(--sage); color: #335f4a; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.promo-flag-icon { padding: 0; background: transparent; border-radius: 0; }
.promo-svg { width: 20px; height: 20px; display: block; }
.whatsapp-mark { fill: currentColor; }
.promo-fallback { font-size: 13px; font-weight: 700; }
.promo-flag { width: 36px; height: 24px; object-fit: contain; display: block; box-shadow: 0 0 0 1px rgba(51,95,74,.12); }
.promo-text { overflow-wrap: anywhere; }
.promo-text strong { display: block; font-size: 14px; line-height: 1.4; }
.promo-text span { display: block; margin-top: 4px; font-size: 13px; line-height: 1.5; color: var(--dark-mid); }
#mas-vendidos { scroll-margin-top: 180px; }

.showcase-section,.editorial-section,.catalog-cta-section,.home-reviews-section,.whatsapp-club-section,.newsletter-section { padding-top: 58px; }
.section-header { text-align: center; }
.section-header.split { display: flex; justify-content: space-between; align-items: end; gap: 18px; text-align: left; }
.section-header-centered { display: grid; justify-items: center; text-align: center; gap: 10px; }
.showcase-section-centered { padding-top: 72px; }
.section-title { font-size: 50px; margin-top: 10px; }
.section-copy { margin-top: 14px; max-width: 560px; }
.section-copy-centered { margin-left: auto; margin-right: auto; text-align: center; }
.section-copy.left { max-width: 420px; }
.section-link { font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--rose-dark); }
.section-divider {
  width: min(180px, calc(100vw - 80px));
  height: 1px;
  margin: 26px auto 0;
  background: linear-gradient(90deg, transparent, rgba(191,84,122,.24), transparent);
  position: relative;
}
.section-divider::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f4dbe4;
  border: 1px solid rgba(191,84,122,.26);
  transform: translate(-50%, -50%);
}
.showcase-grid { margin-top: 24px; display: grid; grid-template-columns: repeat(4,1fr); gap: 22px; }
.best-seller-carousel {
  margin-top: 24px;
  display: grid;
  gap: 18px;
}
.best-seller-viewport {
  --best-seller-gap: 22px;
  --best-seller-visible: 4;
  overflow: hidden;
}
.best-seller-track {
  display: flex;
  gap: var(--best-seller-gap);
  transform: translateX(calc(var(--carousel-index) * -1 * ((100% + var(--best-seller-gap)) / var(--best-seller-visible))));
  transition: transform .72s cubic-bezier(.22, .8, .28, 1);
  will-change: transform;
}
.best-seller-track.resetting {
  transition: none;
}
.best-seller-track > * {
  flex: 0 0 calc((100% - (var(--best-seller-visible) - 1) * var(--best-seller-gap)) / var(--best-seller-visible));
  min-width: 0;
}
.carousel-progress {
  display: flex;
  justify-content: center;
  gap: 0;
  width: min(180px, 100%);
  height: 1px;
  margin: 6px auto 0;
  background: linear-gradient(90deg, transparent, rgba(191,84,122,.22), transparent);
  position: relative;
}
.carousel-progress span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f4dbe4;
  border: 1px solid rgba(191,84,122,.26);
  opacity: 0;
  transform: translateY(-4px) scale(.8);
  transition: opacity .25s ease, transform .25s ease;
}
.carousel-progress span.active {
  opacity: 1;
  transform: translateY(-4px) scale(1);
}
.editorial-grid { margin-top: 24px; display: grid; grid-template-columns: repeat(3,1fr); gap: 20px; }
.editorial-card { min-height: 280px; border: 1px solid rgba(139,63,85,.08); border-radius: 30px; padding: 28px; display: flex; flex-direction: column; justify-content: end; gap: 12px; text-align: left; }
.editorial-card strong { font-family: 'Cormorant Garamond', serif; font-size: 34px; line-height: 1.05; color: var(--dark); }
.editorial-card p { color: var(--dark-mid); line-height: 1.7; }
.editorial-kicker,.editorial-link { font-size: 11px; letter-spacing: .16em; text-transform: uppercase; color: var(--rose); }
.editorial-rose { background: linear-gradient(160deg,#fbebf0,#f3d4dd); }
.editorial-sage { background: linear-gradient(160deg,#eef8f1,#d8eadb); }
.editorial-cream { background: linear-gradient(160deg,#fff8f1,#f2e1cf); }

.catalog-cta-card { padding: 28px; border-radius: 30px; background: linear-gradient(135deg,#fff5f8,#f7e9ee); border: 1px solid rgba(191,84,122,.1); display: flex; justify-content: space-between; align-items: end; gap: 18px; }

.whatsapp-club-card {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 22px;
  padding: 26px 30px;
  border-radius: 28px;
  background:
    radial-gradient(circle at 11% 12%, rgba(78, 183, 129, .22), transparent 30%),
    linear-gradient(135deg, #f4fbf4, #fff4f8 58%, #f9eef3);
  border: 1px solid rgba(72, 151, 107, .18);
  box-shadow: 0 20px 48px rgba(139,63,85,.08);
}
.whatsapp-club-icon {
  width: 74px;
  height: 74px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #1f7c4a;
  background: #e5f6e9;
  border: 1px solid rgba(72, 151, 107, .22);
  box-shadow: inset 0 0 0 8px rgba(255,255,255,.55);
}
.whatsapp-club-svg { width: 34px; height: 34px; display: block; }
.whatsapp-club-copy { display: grid; gap: 8px; }
.whatsapp-club-copy .section-title { margin-top: 0; font-size: 42px; }
.whatsapp-club-copy .section-copy { max-width: 620px; }
.whatsapp-club-btn { white-space: nowrap; background: #278b55; }
.home-reviews-priority,
.whatsapp-priority-section {
  padding-top: 46px;
}

.home-reviews-grid { margin-top: 24px; display: grid; grid-template-columns: repeat(3,1fr); gap: 18px; }
.home-review-card {
  min-height: 230px;
  display: grid;
  align-content: space-between;
  gap: 16px;
  padding: 24px;
  border-radius: 24px;
  background: #fff;
  border: 1px solid rgba(191,84,122,.12);
  box-shadow: 0 16px 36px rgba(139,63,85,.06);
  color: var(--dark);
}
.home-review-top { display: flex; justify-content: space-between; gap: 14px; align-items: start; }
.home-review-top span {
  display: block;
  font-size: 10px;
  letter-spacing: .16em;
  text-transform: uppercase;
  color: var(--rose);
}
.home-review-top strong {
  display: block;
  margin-top: 6px;
  font-family: 'Cormorant Garamond', serif;
  font-size: 26px;
  line-height: 1.05;
}
.home-review-card p { color: var(--dark-mid); line-height: 1.75; }
.home-review-card small {
  font-size: 11px;
  letter-spacing: .12em;
  text-transform: uppercase;
  color: var(--rose-dark);
}

.news-section { max-width: 1280px; margin: 0 auto; padding: 58px 32px 0; }
.news-grid { margin-top: 24px; display: grid; grid-template-columns: repeat(4,1fr); gap: 18px; }
.news-card {
  display: grid;
  gap: 12px;
  align-content: start;
  min-height: 220px;
  padding: 24px;
  border-radius: 26px;
  background: linear-gradient(160deg,#fff9fb,#f5e9ef);
  border: 1px solid rgba(191,84,122,.12);
  color: var(--dark);
}
.news-source {
  font-size: 10px;
  letter-spacing: .16em;
  text-transform: uppercase;
  color: var(--rose);
}
.news-card strong {
  font-family: 'Cormorant Garamond', serif;
  font-size: 30px;
  line-height: 1.08;
  font-weight: 500;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  overflow: hidden;
}
.news-link {
  font-size: 11px;
  letter-spacing: .12em;
  text-transform: uppercase;
  color: var(--rose-dark);
}
.news-loading {
  max-width: 1280px;
  margin: 0 auto;
  padding: 22px 32px 0;
  color: var(--text-muted);
  text-align: center;
}

.newsletter-section { max-width: 920px; margin: 0 auto; padding-left: 32px; padding-right: 32px; padding-bottom: 72px; text-align: center; }
.newsletter-form { display: grid; grid-template-columns: 1fr auto; gap: 12px; margin-top: 22px; }
.newsletter-form input { min-width: 0; border: 1px solid #ead7dd; border-radius: 999px; padding: 15px 18px; font-size: 16px; }
.newsletter-form button:disabled { opacity: .65; cursor: default; }
.newsletter-form button { border: none; border-radius: 999px; padding: 15px 22px; background: var(--rose-dark); color: #fff; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; }

footer { padding-top: 36px; padding-bottom: 42px; }
.footer-top { display: grid; grid-template-columns: 1.2fr 1fr 1fr 1fr; gap: 24px; padding-top: 18px; border-top: 1px solid rgba(139,63,85,.08); }
.footer-brand { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.footer-brand-heart { color: var(--rose); }
.footer-brand-text { font-family: 'Cormorant Garamond', serif; font-size: 30px; color: var(--rose-dark); }
.social-links { display: flex; gap: 10px; margin-top: 14px; }
.social-btn { width: 36px; height: 36px; border-radius: 50%; background: var(--blush-light); display: flex; align-items: center; justify-content: center; font-size: 12px; }
.footer-col h4 { margin-bottom: 12px; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--dark-mid); }
.footer-col ul { list-style: none; display: grid; gap: 10px; }
.footer-col a,.footer-link { background: none; border: none; color: var(--text-muted); font-size: 13px; text-align: left; }
.footer-bottom { display: flex; justify-content: space-between; gap: 18px; margin-top: 26px; font-size: 12px; color: var(--text-muted); }

@media (max-width: 1080px) {
  .header-inner { grid-template-columns: 1fr; min-height: auto; padding: 16px 24px; }
  nav,.header-right { justify-content: center; flex-wrap: wrap; }
  .hero,.section-header.split,.catalog-cta-card,.whatsapp-club-card,.footer-top { grid-template-columns: 1fr; display: grid; }
  .promo-band,.showcase-grid,.editorial-grid,.home-reviews-grid,.news-grid { grid-template-columns: repeat(2,1fr); }
  .best-seller-viewport { --best-seller-visible: 2; }
  .whatsapp-club-card { justify-items: start; }
}

@media (max-width: 720px) {
  .search-link { order: 3; width: 100%; justify-content: center; }
  .account-btn { flex: 1; }
  .hero-left,.promo-band,.showcase-section,.editorial-section,.catalog-cta-section,.home-reviews-section,.whatsapp-club-section,footer,.newsletter-section,.news-section { padding-left: 20px; padding-right: 20px; }
  .hero {
    min-height: auto;
  }
  .hero-left {
    padding-top: 48px;
    padding-bottom: 44px;
  }
  .hero-desc {
    max-width: none;
  }
  .hero-title,.section-title,.newsletter-title { font-size: 42px; }
  .hero-btns {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .btn-primary,
  .btn-outline,
  .btn-whatsapp-hero {
    width: 100%;
    min-height: 46px;
    padding-left: 16px;
    padding-right: 16px;
    text-align: center;
  }
  .hero-trust-row span { font-size: 10px; }
  .promo-band,.showcase-grid,.editorial-grid,.home-reviews-grid,.newsletter-form,.footer-top,.news-grid { grid-template-columns: 1fr; }
  .hero-right {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: auto;
    gap: 1px;
  }
  .hero-tile {
    min-height: 150px;
    padding: 18px 12px;
  }
  .tile-visual {
    width: 92px;
    height: 104px;
    margin-bottom: 10px;
  }
  .promo-item {
    min-height: 78px;
  }
  .best-seller-viewport { --best-seller-visible: 1; }
  .whatsapp-club-card { padding: 24px; text-align: left; }
  .whatsapp-club-copy .section-title { font-size: 34px; }
  .whatsapp-club-btn { width: 100%; }
  .footer-bottom { flex-direction: column; }
}

@media (max-width: 420px) {
  .hero-left,
  .promo-band,
  .showcase-section,
  .editorial-section,
  .catalog-cta-section,
  .home-reviews-section,
  .whatsapp-club-section,
  footer,
  .newsletter-section,
  .news-section {
    padding-left: 16px;
    padding-right: 16px;
  }

  .hero-title,
  .section-title,
  .newsletter-title {
    font-size: 36px;
  }

  .hero-tile {
    min-height: 132px;
    padding: 16px 10px;
  }

  .tile-visual {
    width: 78px;
    height: 88px;
  }

  .editorial-card,
  .home-review-card,
  .news-card,
  .catalog-cta-card,
  .whatsapp-club-card {
    border-radius: 22px;
    padding: 22px;
  }

  .newsletter-form button {
    width: 100%;
  }
}
</style>


