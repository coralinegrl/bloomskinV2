<template>
  <div class="detail-page">
    <AnnouncementBar />
    <AppHeader v-model:search-term="headerSearch" :cart-count="cart.count" :is-authenticated="customerAuth.isAuthenticated" @search-submit="router.push({ name: 'catalog', query: { q: headerSearch } })" @category-select="category => router.push({ name: 'catalog', query: { category } })" @cart-click="cart.openDrawer()" @favorites-click="router.push('/favoritos')" @account-click="customerAuth.isAuthenticated ? router.push('/mi-cuenta') : ui.openAuthModal()" />
    <div class="detail-shell">
      <RouterLink :to="{ name: 'catalog' }" class="back-link">← Volver al catálogo</RouterLink>

      <div v-if="loading" class="detail-loading">Cargando producto...</div>
      <div v-else-if="!producto" class="detail-empty">No pudimos encontrar este producto.</div>

      <template v-else>
        <div class="detail-grid">
          <div class="gallery-card">
            <div class="gallery-image" :class="producto.img_clase">
              <img
                v-if="hasRealImage"
                :src="displayProduct.imagen_url"
                :alt="producto.nombre"
                class="gallery-photo"
                @error="imageBroken = true"
              >
              <div v-else class="gallery-fallback">
                <div class="fallback-orb"></div>
                <div class="fallback-copy">
                  <span>Bloomskin</span>
                  <strong>{{ producto.marca }}</strong>
                  <p>Imagen oficial en actualización.</p>
                </div>
              </div>
            </div>
          </div>

          <div class="detail-card">
            <div class="detail-category">{{ producto.categoria }}</div>
            <h1>{{ producto.nombre }}</h1>
            <div class="detail-brand">{{ producto.marca }}</div>

            <div class="detail-rating">
              <StarRating :value="producto.estrellas" />
              <span>({{ producto.resenas || 0 }} reseñas)</span>
            </div>

            <div class="detail-price-row">
              <strong>{{ fmt(displayProduct.precio_clp) }}</strong>
              <span v-if="offerActive" class="detail-price-old">{{ fmt(producto.precio_oferta_clp) }}</span>
            </div>

            <p class="detail-description">
              {{ producto.descripcion || 'Producto del catálogo Bloomskin disponible para compra online.' }}
            </p>

            <div v-if="hasToneOptions" class="tone-block">
              <span class="tone-label">Tipo</span>
              <div class="tone-grid">
                <button
                  v-for="tone in producto.tonos"
                  :key="tone"
                  class="tone-chip"
                  :class="{ active: selectedTone === tone }"
                  type="button"
                  :disabled="toneStock(tone) === 0"
                  @click="selectedTone = tone"
                >
                  {{ tone }}
                  <small>{{ toneStock(tone) }} disp.</small>
                </button>
              </div>
            </div>

            <div class="detail-meta">
              <div><span>Categoría</span><strong>{{ producto.categoria }}</strong></div>
              <div><span>Disponibilidad</span><strong>{{ availabilityLabel }}</strong></div>
            </div>

            <div class="detail-actions">
              <div class="qty-control">
                <button @click="qty = Math.max(1, qty - 1)">-</button>
                <span>{{ qty }}</span>
                <button :disabled="qty >= selectedStock" @click="qty = Math.min(selectedStock, qty + 1)">+</button>
              </div>
              <button class="add-btn" :disabled="selectedStock === 0 || (hasToneOptions && !selectedTone)" @click="addToCart">
                {{ selectedStock === 0 ? 'Sin stock' : 'Agregar al carrito' }}
              </button>
            </div>

            <RestockAlert :product="producto" />
            <ProductDelivery :operations="storeConfig.operations" />
            <div class="detail-notes">
              <div v-if="storeConfig.operations.free_shipping_enabled && storeConfig.operations.delivery_enabled">Envío gratis desde {{ fmt(storeConfig.operations.free_shipping_threshold) }}</div>
              <div>Compra con tu cuenta o como invitada</div>
              <div>Selección original de K-Beauty</div>
            </div>
          </div>
        </div>

        <ProductInformation :product="producto" />
        <section class="reviews-section">
          <div class="reviews-head">
            <div>
              <div class="eyebrow">Reseñas verificadas</div>
              <h2>Opiniones de este producto</h2>
            </div>
            <span>{{ productReviews.length }} publicadas</span>
          </div>

          <div v-if="reviewsLoading" class="reviews-state">Cargando reseñas...</div>
          <div v-else-if="productReviews.length" class="reviews-grid">
            <article v-for="review in productReviews" :key="review.id" class="review-card">
              <div class="review-card-head">
                <div>
                  <strong>{{ review.cliente_nombre }}</strong>
                  <small>{{ formatReviewDate(review.creado_en) }}</small>
                </div>
                <StarRating :value="review.rating" />
              </div>
              <p>{{ review.contenido }}</p>
            </article>
          </div>
          <div v-else class="reviews-state">
            Aún no hay reseñas verificadas para este producto.
          </div>
        </section>

        <section v-if="relatedProducts.length" class="related-section">
          <div class="related-head">
            <div>
              <div class="eyebrow">Relacionados</div>
              <h2>Más en {{ producto.categoria }}</h2>
            </div>
          </div>
          <div class="related-grid">
            <ProductCard v-for="item in relatedProducts" :key="item.id" :producto="item" />
          </div>
        </section>

        <div class="mobile-purchase-bar"><strong>{{ fmt(displayProduct.precio_clp) }}</strong><button type="button" :disabled="Number(producto.stock) === 0 || (Boolean(selectedTone) && selectedStock === 0)" @click="mobileBuy">{{ hasToneOptions && !selectedTone ? 'Elegir tipo' : 'Agregar al carrito' }}</button></div>
        <StoreFooter />
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ProductInformation from '../components/store/ProductInformation.vue'
import ProductDelivery from '../components/store/ProductDelivery.vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AppHeader from '../components/store/AppHeader.vue'
import AnnouncementBar from '../components/ui/AnnouncementBar.vue'
import StoreFooter from '../components/store/StoreFooter.vue'
import ProductCard from '../components/store/ProductCard.vue'
import StarRating from '../components/store/StarRating.vue'
import { productosApi, reviewsApi } from '../api/index.js'
import { useCartStore } from '../stores/cart.js'
import { useUiStore } from '../stores/ui.js'
import { useCustomerAuthStore } from '../stores/customerAuth.js'
import { variantDisplay } from '../utils/productVariants.js'
import { rememberProduct } from '../utils/browserStorage.js'
import RestockAlert from '../components/store/RestockAlert.vue'
import {useStoreConfig} from '../stores/storeConfig.js'
const storeConfig=useStoreConfig()

const route = useRoute()
const router = useRouter()
const customerAuth = useCustomerAuthStore(), headerSearch = ref('')
function mobileBuy() {
  if (hasToneOptions.value && !selectedTone.value) document.querySelector('.tone-block')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  else addToCart()
}
const cart = useCartStore()
const ui = useUiStore()

const loading = ref(true)
const producto = ref(null)
const allProducts = ref([])
const productReviews = ref([])
const reviewsLoading = ref(false)
const qty = ref(1)
const imageBroken = ref(false)
const selectedTone = ref('')
let productLoadToken = 0

const displayProduct = computed(() => variantDisplay(producto.value, selectedTone.value))
const hasRealImage = computed(() => Boolean(displayProduct.value?.imagen_url) && !imageBroken.value)
watch(selectedTone, () => { imageBroken.value = false })
const hasToneOptions = computed(() => Boolean(producto.value?.usa_tonos && producto.value?.tonos?.length))
const selectedStock = computed(() => {
  if (!producto.value) return 0
  if (!hasToneOptions.value) return Number(producto.value.stock || 0)
  return toneStock(selectedTone.value)
})
const availabilityLabel = computed(() => {
  if (!producto.value) return 'Sin stock'
  if (hasToneOptions.value && selectedTone.value) {
    const stock = selectedStock.value
    return stock > 0 ? `${stock} en stock para ${selectedTone.value}` : `Sin stock para ${selectedTone.value}`
  }
  return Number(producto.value.stock || 0) > 0 ? `${producto.value.stock} en stock` : 'Sin stock'
})
const offerActive = computed(() => {
  if (producto.value?.variant_meta?.[selectedTone.value]?.precio_clp) return false
  if (!producto.value?.precio_oferta_clp) return false
  if (!producto.value?.oferta_hasta) return true
  const end = new Date(`${String(producto.value.oferta_hasta).slice(0, 10)}T23:59:59`)
  return Number.isFinite(end.getTime()) && end.getTime() >= Date.now()
})

const relatedProducts = computed(() => {
  if (!producto.value) return []
  return allProducts.value
    .filter(item => item.id !== producto.value.id && item.categoria === producto.value.categoria)
    .slice(0, 4)
})

onMounted(async () => {
  window.addEventListener('focus', refreshProductData)
  document.addEventListener('visibilitychange', refreshProductData)
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshProductData)
  document.removeEventListener('visibilitychange', refreshProductData)
})

watch(
  () => route.params.id,
  async productId => {
    await loadProductData(productId, { scrollToTop: true })
  },
  { immediate: true }
)

async function loadProductData(productId = route.params.id, options = {}) {
  if (!productId) {
    loading.value = false
    producto.value = null
    productReviews.value = []
    reviewsLoading.value = false
    return
  }

  const token = ++productLoadToken
  loading.value = true
  producto.value = null
  productReviews.value = []
  imageBroken.value = false
  qty.value = 1
  selectedTone.value = ''

  try {
    const [{ data: detail }, { data: listing }] = await Promise.all([
      productosApi.obtener(productId),
      productosApi.listar(),
    ])
    if (token !== productLoadToken) return
    producto.value = detail
    rememberProduct(detail)
    allProducts.value = listing
    selectedTone.value = firstAvailableTone(detail)
    await loadProductReviews(productId, token)
    if (options.scrollToTop) window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (error) {
    if (token !== productLoadToken) return
    console.error(error)
    ui.error('No pudimos cargar este producto.')
  } finally {
    if (token === productLoadToken) loading.value = false
  }
}

async function refreshProductData() {
  if (document.visibilityState && document.visibilityState !== 'visible') return
  if (!route.params.id) return
  try {
    const [{ data: detail }, { data: listing }] = await Promise.all([
      productosApi.obtener(route.params.id),
      productosApi.listar(),
    ])
    producto.value = detail
    allProducts.value = listing
    await loadProductReviews()
    if (detail?.usa_tonos && detail?.tonos?.length) {
      if (!detail.tonos.includes(selectedTone.value) || toneStock(selectedTone.value) === 0) selectedTone.value = firstAvailableTone(detail)
    } else {
      selectedTone.value = ''
    }
  } catch (error) {
    console.error('No pudimos refrescar este producto.', error)
  }
}

async function loadProductReviews(productId = route.params.id, token = productLoadToken) {
  if (!productId) {
    productReviews.value = []
    reviewsLoading.value = false
    return
  }

  reviewsLoading.value = true
  try {
    const { data } = await reviewsApi.product(productId)
    if (token !== productLoadToken) return
    productReviews.value = Array.isArray(data) ? data : []
  } catch (error) {
    if (token !== productLoadToken) return
    console.error('No pudimos cargar las reseñas del producto.', error)
    productReviews.value = []
  } finally {
    if (token === productLoadToken) reviewsLoading.value = false
  }
}

function addToCart() {
  if (!producto.value) return
  if (hasToneOptions.value && !selectedTone.value) {
    ui.info('Elige un tipo antes de agregar este producto.')
    return
  }
  const existing = cart.items.find(item =>
    item.id === producto.value.id
    && String(item.tono_seleccionado || '') === String(selectedTone.value || '')
  )
  const currentInCart = existing?.cantidad || 0
  const availableStock = selectedStock.value
  if (currentInCart + qty.value > availableStock) {
    ui.info('No puedes agregar más unidades que el stock disponible para este tipo.')
    qty.value = Math.max(1, availableStock - currentInCart)
    return
  }
  for (let i = 0; i < qty.value; i += 1) {
    cart.agregar({
      ...displayProduct.value,
      stock: availableStock,
      tono_seleccionado: hasToneOptions.value ? selectedTone.value : null,
    })
  }
  ui.pushToast({ title: 'Agregado al carrito', message: producto.value.nombre, tone: 'success', duration: 5000, actionLabel: 'Ver carrito', action: () => cart.openDrawer() })
}

function fmt(n) {
  return '$' + Number(n || 0).toLocaleString('es-CL')
}

function toneStock(tone) {
  if (!tone) return 0
  return Math.max(0, Math.floor(Number(producto.value?.tonos_stock?.[tone] || 0)))
}

function firstAvailableTone(product) {
  if (!product?.usa_tonos || !product?.tonos?.length) return ''
  return product.tonos.find(tone => Number(product.tonos_stock?.[tone] || 0) > 0) || product.tonos[0]
}

function formatReviewDate(value) {
  return new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium' }).format(new Date(value))
}
</script>

<style scoped>
.mobile-purchase-bar { display: none; }
@media(max-width:640px) {
  .detail-page { padding-bottom: calc(80px + env(safe-area-inset-bottom)); }
  .mobile-purchase-bar { position: fixed; bottom: 0; left: 0; right: 0; z-index: 80; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); background: white; border-top: 1px solid #f1cddd; }
  .mobile-purchase-bar strong { font-size: 18px; white-space: nowrap; }
  .mobile-purchase-bar button { min-height: 44px; padding: 8px 16px; background: #bd4f7a; color: white; border: 0; border-radius: 6px; }
  .mobile-purchase-bar button:disabled { opacity: .5; }
}
.detail-page {
  min-height: 100vh;
  background: linear-gradient(180deg, #fffafc 0%, #f7f1f3 100%);
}
.detail-shell {
  width: min(1180px, calc(100vw - 32px));
  margin: 0 auto;
  padding: 28px 0 56px;
}
.back-link {
  display: inline-flex;
  margin-bottom: 24px;
  color: var(--rose-dark);
  font-size: 12px;
  letter-spacing: .08em;
  text-transform: uppercase;
}
.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(380px, 460px);
  gap: 28px;
  align-items: start;
}
.gallery-card,
.detail-card {
  background: rgba(255,255,255,.82);
  border: 1px solid rgba(139,63,85,.08);
  border-radius: 28px;
  box-shadow: 0 20px 50px rgba(139,63,85,.08);
}
.gallery-card { padding: 18px; }
.gallery-image {
  min-height: 640px;
  border-radius: 22px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.gallery-photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.gallery-fallback {
  width: 100%;
  height: 100%;
  position: relative;
  display: grid;
  place-items: center;
  background:
    radial-gradient(circle at 22% 20%, rgba(255,255,255,.55), transparent 26%),
    radial-gradient(circle at 78% 76%, rgba(255,255,255,.32), transparent 24%),
    linear-gradient(145deg, rgba(255,250,252,.98), rgba(243,226,232,.96));
}
.fallback-orb {
  width: 220px;
  height: 220px;
  border-radius: 50%;
  background: radial-gradient(circle at 30% 30%, #fff, #f2d3df 72%);
  box-shadow: 0 28px 50px rgba(164, 92, 118, .18);
}
.fallback-copy {
  position: absolute;
  inset: auto 28px 28px 28px;
  padding: 22px 24px;
  border-radius: 24px;
  background: rgba(255,255,255,.8);
  border: 1px solid rgba(180,126,145,.16);
  backdrop-filter: blur(10px);
}
.fallback-copy span {
  display: block;
  font-size: 10px;
  letter-spacing: .2em;
  text-transform: uppercase;
  color: var(--rose);
}
.fallback-copy strong {
  display: block;
  margin-top: 10px;
  font-family: 'Cormorant Garamond', serif;
  font-size: 36px;
  line-height: 1;
  color: var(--rose-dark);
}
.fallback-copy p {
  margin: 10px 0 0;
  color: var(--text-muted);
  font-size: 13px;
}
.detail-card {
  padding: 32px;
  position: sticky;
  top: 96px;
}
.detail-category {
  font-size: 11px;
  letter-spacing: .22em;
  text-transform: uppercase;
  color: var(--rose);
  font-weight: 600;
}
.detail-card h1 {
  margin: 10px 0 8px;
  font-family: 'Cormorant Garamond', serif;
  font-size: 42px;
  line-height: 1.02;
  color: var(--dark);
}
.detail-brand {
  color: var(--dark-mid);
  font-size: 14px;
}
.detail-rating {
  display: flex;
  gap: 10px;
  margin: 18px 0;
  color: #b0843c;
  font-size: 13px;
}
.detail-price-row {
  display: flex;
  gap: 12px;
  align-items: baseline;
}
.detail-price-row strong {
  font-size: 34px;
  color: var(--rose-dark);
}
.detail-price-old {
  color: var(--text-muted);
  text-decoration: line-through;
}
.detail-description {
  margin: 18px 0 24px;
  color: var(--dark-mid);
  line-height: 1.7;
}
.tone-block {
  margin-bottom: 22px;
}
.tone-label {
  display: block;
  margin-bottom: 10px;
  font-size: 11px;
  letter-spacing: .12em;
  text-transform: uppercase;
  color: var(--rose);
  font-weight: 600;
}
.tone-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.tone-chip {
  border: 1px solid rgba(191,84,122,.18);
  background: #fff;
  color: var(--rose-dark);
  border-radius: 999px;
  padding: 10px 14px;
  font-size: 12px;
  line-height: 1;
  display: inline-grid;
  gap: 4px;
  justify-items: center;
}
.tone-chip small {
  font-size: 10px;
  color: var(--text-muted);
}
.tone-chip.active {
  background: var(--rose-dark);
  border-color: var(--rose-dark);
  color: #fff;
}
.tone-chip.active small {
  color: rgba(255,255,255,.78);
}
.tone-chip:disabled {
  opacity: .5;
  cursor: not-allowed;
}
.detail-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
  padding: 18px 0 24px;
  border-top: 1px solid rgba(139,63,85,.08);
  border-bottom: 1px solid rgba(139,63,85,.08);
}
.detail-meta span {
  display: block;
  font-size: 11px;
  letter-spacing: .08em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.detail-meta strong {
  display: block;
  margin-top: 8px;
  color: var(--dark);
  font-size: 14px;
}
.detail-actions {
  display: grid;
  grid-template-columns: 112px 1fr;
  gap: 16px;
  margin-top: 24px;
}
.qty-control {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border: 1px solid #ead7dd;
  border-radius: 999px;
  overflow: hidden;
  height: 52px;
}
.qty-control button,
.qty-control span {
  display: flex;
  align-items: center;
  justify-content: center;
}
.qty-control button {
  background: #fff9fa;
  border: none;
  color: var(--rose-dark);
}
.add-btn {
  min-height: 52px;
  padding: 12px 16px;
  line-height: 1.4;
  border: none;
  background: var(--rose-dark);
  color: white;
  border-radius: 999px;
  font-size: 14px;
  letter-spacing: 0;
  text-transform: uppercase;
}
.detail-notes {
  margin-top: 20px;
  display: grid;
  gap: 8px;
  color: var(--text-muted);
  font-size: 12px;
}
.reviews-section {
  margin-top: 38px;
}
.reviews-head {
  display: flex;
  justify-content: space-between;
  gap: 18px;
  align-items: end;
}
.reviews-head h2 {
  margin-top: 8px;
  font-family: 'Cormorant Garamond', serif;
  font-size: 42px;
  line-height: 1;
  color: var(--dark);
}
.reviews-head span {
  color: var(--text-muted);
  font-size: 12px;
  letter-spacing: .1em;
  text-transform: uppercase;
}
.reviews-grid {
  margin-top: 18px;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}
.review-card,
.reviews-state {
  background: rgba(255,255,255,.82);
  border: 1px solid rgba(139,63,85,.08);
  border-radius: 24px;
  padding: 22px;
  box-shadow: 0 16px 38px rgba(139,63,85,.06);
}
.review-card-head {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  align-items: start;
}
.review-card strong {
  display: block;
  color: var(--rose-dark);
}
.review-card small,
.reviews-state {
  color: var(--text-muted);
}
.review-card p {
  margin-top: 14px;
  color: var(--dark-mid);
  line-height: 1.75;
}
.related-section {
  margin-top: 40px;
}
.related-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
  margin-top: 18px;
}
.eyebrow {
  font-size: 11px;
  letter-spacing: .22em;
  text-transform: uppercase;
  color: var(--rose);
  font-weight: 600;
}

@media (max-width: 980px) {
  .detail-grid,
  .reviews-grid,
  .related-grid {
    grid-template-columns: 1fr;
  }
  .detail-card {
    position: static;
  }
}

@media (max-width: 640px) {
  .detail-shell {
    width: min(100vw, calc(100vw - 20px));
    padding: 18px 0 40px;
  }

  .gallery-card,
  .detail-card {
    border-radius: 22px;
  }

  .gallery-card {
    padding: 12px;
  }

  .gallery-image {
    min-height: 320px;
  }

  .fallback-orb {
    width: 160px;
    height: 160px;
  }

  .fallback-copy {
    inset: auto 16px 16px 16px;
    padding: 18px;
  }

  .fallback-copy strong {
    font-size: 28px;
  }

  .detail-card {
    padding: 22px 18px;
  }

  .detail-card h1 {
    font-size: 34px;
  }

  .detail-meta,
  .detail-actions,
  .related-grid {
    grid-template-columns: 1fr;
  }

  .detail-price-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .reviews-head {
    flex-direction: column;
    align-items: flex-start;
  }
}

@media (max-width: 420px) {
  .detail-shell {
    width: min(100vw, calc(100vw - 16px));
  }

  .gallery-image {
    min-height: 280px;
  }

  .detail-card {
    padding: 20px 16px;
  }

  .detail-card h1 {
    font-size: 30px;
  }

  .tone-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .reviews-head h2 {
    font-size: 34px;
  }

  .review-card,
  .reviews-state {
    border-radius: 20px;
    padding: 18px;
  }
}
</style>
