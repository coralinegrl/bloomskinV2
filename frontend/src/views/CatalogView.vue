<template>
  <div class="catalog-page">
    <AnnouncementBar />
    <AppHeader
      v-model:search-term="searchQuery"
      :account-label="customerAuth.isAuthenticated ? (customerAuth.user?.nombre || 'Mi cuenta') : 'Entrar'"
      :is-authenticated="customerAuth.isAuthenticated"
      :cart-count="cart.count"
      @search-submit="syncRouteQuery"
      @account-click="handleAccountClick"
      @favorites-click="handleFavoritesClick"
      @cart-click="cart.openDrawer('cart')"
      @category-select="setCategory"
    />

    <section class="catalog-hero" :class="{'catalog-hero--christmas':storeConfig.christmasActive}">
      <div>
        <div class="section-tag" :class="{'catalog-season-label':storeConfig.christmasActive}"><TreePine v-if="storeConfig.christmasActive" :size="18" data-christmas-decoration aria-hidden="true"/>{{ storeConfig.christmasActive ? 'Navidad Bloomskin' : 'Catálogo Bloomskin' }}</div>
        <h1>{{ storeConfig.christmasActive ? 'Regalos y favoritos' : 'Tu próximo favorito' }}</h1>
        <p>{{ storeConfig.christmasActive ? 'Un detalle para regalar o un favorito para tu rutina.' : 'Skincare y maquillaje coreano para tu rutina.' }}</p>
      </div>
      <ChristmasAccent v-if="storeConfig.christmasActive" class="catalog-season-ornaments"/>
    </section>

    <section class="catalog-shell">
      <div class="products-tabs">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="tab"
          :class="{ active: activeTab === tab.key }"
          @click="setCategory(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>

      <div class="catalog-toolbar">
        <span role="status" aria-live="polite">{{ loading ? 'Cargando productos…' : `${filteredProducts.length} productos` }}</span>
        <button class="filters-toggle" type="button" :aria-expanded="filtersOpen" aria-controls="catalog-filters" @click="toggleFilters">
          <SlidersHorizontal :size="18" aria-hidden="true" /> Filtros y orden
          <span v-if="activeFilterChips.length" class="filter-count">{{ activeFilterChips.length }}</span>
        </button>
      </div>
      <div v-if="activeFilterChips.length" class="active-filter-chips applied-filters" aria-label="Filtros aplicados">
        <button v-for="chip in activeFilterChips" :key="chip.key" class="filter-chip" type="button" :aria-label="`Quitar ${chip.label}`" @click="clearFilter(chip.key)">
          {{ chip.label }} <X :size="14" aria-hidden="true" />
        </button>
      </div>
      <div v-show="filtersOpen" id="catalog-filters" class="filters-panel">
        <div class="filters-grid">
          <label class="filter-field">
            <span>Tipo de piel</span>
            <StoreSelect v-model="skinFilter" :options="skinOptions" label="Tipo de piel" />
          </label>
          <label class="filter-field">
            <span>Necesidad</span>
            <StoreSelect v-model="needFilter" :options="needOptions" label="Necesidad" />
          </label>
          <label class="filter-field">
            <span>Marca</span>
            <StoreSelect v-model="brandFilter" :options="brandOptions" label="Marca" />
          </label>
          <label class="filter-field">
            <span>Stock</span>
            <StoreSelect v-model="stockFilter" :options="stockOptions" label="Stock" />
          </label>
          <label class="filter-field">
            <span>Precio</span>
            <StoreSelect v-model="priceFilter" :options="priceOptions" label="Precio" />
          </label>
          <label class="filter-field">
            <span>Promoción</span>
            <StoreSelect v-model="badgeFilter" :options="badgeOptions" label="Promoción" />
          </label>
          <label class="filter-field">
            <span>Orden</span>
            <StoreSelect v-model="sortBy" :options="sortOptions" label="Orden" />
          </label>
        </div>

        <div class="filters-footer">
          <div>
            <button class="clear-btn show-results" type="button" @click="filtersOpen = false">Ver {{ filteredProducts.length }} productos</button>
          </div>
          <button class="clear-btn" type="button" @click="resetFilters">Limpiar filtros</button>
        </div>
      </div>

      <div v-if="loading" class="loading-grid">
        <div v-for="n in 8" :key="n" class="skeleton-card"></div>
      </div>
      <div v-else-if="catalogError" class="no-results" role="alert">
        <strong>No pudimos cargar los productos.</strong>
        <button class="clear-btn" type="button" @click="loadCatalog">Reintentar</button>
      </div>
      <div v-else-if="filteredProducts.length === 0" class="no-results">
        <strong>No encontramos productos con esa combinación.</strong>
        <p>Prueba limpiar filtros o buscar por otra marca, categoría o producto.</p>
        <div class="no-results-actions">
          <button class="clear-btn" type="button" @click="resetFilters">Ver todo el catálogo</button>
          <a class="clear-btn whatsapp-empty" href="https://wa.me/56994841853" target="_blank" rel="noreferrer">Pedir ayuda</a>
        </div>
      </div>
      <div v-else class="products-grid">
        <ProductCard
          v-for="product in filteredProducts"
          :key="product.id"
          :producto="product"
          quick-view
          @quick-view="openQuickView"
        />
      </div>
    </section>

    <ProductQuickViewModal :product="quickViewProduct" @close="quickViewProduct = null" />
    <StoreFooter />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SlidersHorizontal, X, TreePine } from 'lucide-vue-next'
import ChristmasAccent from '../components/store/ChristmasAccent.vue'
import { normalizeSearch } from '../utils/browserStorage.js'
import { attributeKey, attributeFilterOptions, matchesProductAttributes, matchesPriceFilter, catalogProductPrice } from '../utils/catalogFilters.mjs'
import { productosApi } from '../api/index.js'
import AppHeader from '../components/store/AppHeader.vue'
import ProductCard from '../components/store/ProductCard.vue'
import ProductQuickViewModal from '../components/store/ProductQuickViewModal.vue'
import StoreFooter from '../components/store/StoreFooter.vue'
import StoreSelect from '../components/store/StoreSelect.vue'
import AnnouncementBar from '../components/ui/AnnouncementBar.vue'
import { useCartStore } from '../stores/cart.js'
import { useCustomerAuthStore } from '../stores/customerAuth.js'
import { useUiStore } from '../stores/ui.js'
import {useStoreConfig} from '../stores/storeConfig.js'
import {useProductSearchStore} from '../stores/productSearch.js'
const productSearch=useProductSearchStore()
const storeConfig=useStoreConfig()

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const cart = useCartStore()
const customerAuth = useCustomerAuthStore()

const productos = ref([])
const loading = ref(true)
const filtersOpen = ref(false)
const catalogError = ref(false)
const searchQuery = ref('')
const activeTab = ref('todos')
const brandFilter = ref('all')
const skinFilter = ref('all')
const needFilter = ref('all')
const stockFilter = ref('all')
const priceFilter = ref('all')
const badgeFilter = ref('all')
const sortBy = ref('featured')
const quickViewProduct = ref(null)

const categoryOrder = ['Limpiadores', 'Tónicos', 'Esencias', 'Serums', 'Ampollas', 'Contorno de Ojos', 'Hidratantes', 'Protección Solar', 'Maquillaje', 'Extras']
const categoryAliases = {
  'TÃ³nicos': 'Tónicos',
  'Tónicos': 'Tónicos',
  'ProtecciÃ³n Solar': 'Protección Solar',
  'Protección Solar': 'Protección Solar',
}

const tabs = computed(() => {
  const seen = new Set()
  const items = [{ key: 'todos', label: 'Todos' }]
  for (const product of productos.value) {
    const category = normalizeCategory(product.categoria)
    if (!category || seen.has(category)) continue
    seen.add(category)
    items.push({ key: category, label: category })
  }
  return items.sort((a, b) => {
    if (a.key === 'todos') return -1
    if (b.key === 'todos') return 1
    const aIndex = categoryOrder.indexOf(a.key)
    const bIndex = categoryOrder.indexOf(b.key)
    return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex)
  })
})

const availableBrands = computed(() => [...new Set(productos.value.map(product => product.marca).filter(Boolean))].sort((a, b) => a.localeCompare(b)))
const brandOptions = computed(() => [{ value: 'all', label: 'Todas las marcas' }, ...availableBrands.value.map(brand => ({ value: brand, label: brand }))])
const skinOptions = computed(() => attributeFilterOptions(productos.value, 'tipos_piel', skinFilter.value, 'Todos los tipos de piel'))
const needOptions = computed(() => attributeFilterOptions(productos.value, 'necesidades', needFilter.value, 'Todas las necesidades'))
const stockOptions = [{ value: 'all', label: 'Todo el stock' }, { value: 'in', label: 'Solo con stock' }, { value: 'low', label: 'Stock bajo' }, { value: 'out', label: 'Agotados' }]
const priceOptions = [{ value: 'all', label: 'Todos los precios' }, { value: 'under-15000', label: 'Hasta $15.000' }, { value: '15000-30000', label: '$15.000 a $30.000' }, { value: '30000-50000', label: '$30.000 a $50.000' }, { value: 'over-50000', label: 'Sobre $50.000' }]
const badgeOptions = [{ value: 'all', label: 'Todas las etiquetas' }, { value: 'hot', label: 'Más vendidos' }, { value: 'new', label: 'Nuevos' }, { value: 'sale', label: 'Ofertas' }]
const sortOptions = [{ value: 'featured', label: 'Destacados' }, { value: 'price-asc', label: 'Precio: menor a mayor' }, { value: 'price-desc', label: 'Precio: mayor a menor' }, { value: 'name-asc', label: 'Nombre: A-Z' }, { value: 'brand-asc', label: 'Marca: A-Z' }, { value: 'reviews-desc', label: 'Más reseñas' }]
const optionLabel = (options, value) => options.find(option => option.value === value)?.label || value

const activeFilterChips = computed(() => {
  const chips = []
  if (activeTab.value !== 'todos') chips.push({ key: 'category', label: activeTab.value })
  if (searchQuery.value.trim()) chips.push({ key: 'q', label: `Búsqueda: ${searchQuery.value.trim()}` })
  if (brandFilter.value !== 'all') chips.push({ key: 'brand', label: `Marca: ${brandFilter.value}` })
  if (skinFilter.value !== 'all') chips.push({ key: 'skin', label: `Piel: ${optionLabel(skinOptions.value, skinFilter.value)}` })
  if (needFilter.value !== 'all') chips.push({ key: 'need', label: `Necesidad: ${optionLabel(needOptions.value, needFilter.value)}` })
  if (stockFilter.value !== 'all') chips.push({ key: 'stock', label: optionLabel(stockOptions, stockFilter.value) })
  if (priceFilter.value !== 'all') chips.push({ key: 'price', label: optionLabel(priceOptions, priceFilter.value) })
  if (badgeFilter.value !== 'all') chips.push({ key: 'badge', label: optionLabel(badgeOptions, badgeFilter.value) })
  if (sortBy.value !== 'featured') chips.push({ key: 'sort', label: `Orden: ${optionLabel(sortOptions, sortBy.value)}` })
  return chips
})

const filteredProducts = computed(() => {
  let list = [...productos.value]
  if (activeTab.value !== 'todos') list = list.filter(product => normalizeCategory(product.categoria) === activeTab.value)
  if (searchQuery.value.trim()) {
    const query = normalizeSearch(searchQuery.value)
    list = list.filter(product =>
      query.split(/\s+/).every(term => normalizeSearch([product.nombre, product.marca, product.categoria, product.descripcion, ...(product.tipos_piel || []), ...(product.necesidades || [])].join(' ')).includes(term))
    )
  }
  if (brandFilter.value !== 'all') list = list.filter(product => product.marca === brandFilter.value)
  list = list.filter(product => matchesProductAttributes(product, skinFilter.value, needFilter.value))
  if (stockFilter.value === 'in') list = list.filter(product => Number(product.stock) > 0)
  else if (stockFilter.value === 'low') list = list.filter(product => Number(product.stock) > 0 && Number(product.stock) <= 5)
  else if (stockFilter.value === 'out') list = list.filter(product => Number(product.stock) === 0)
  if (priceFilter.value !== 'all') list = list.filter(product => matchesPriceFilter(catalogProductPrice(product), priceFilter.value))
  if (badgeFilter.value !== 'all') list = list.filter(product => product.badge === badgeFilter.value)
  sortProducts(list, sortBy.value)
  return list
})

onMounted(async () => {
  window.addEventListener('focus', refreshCatalogProducts)
  document.addEventListener('visibilitychange', refreshCatalogProducts)
  await loadCatalog()
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshCatalogProducts)
  document.removeEventListener('visibilitychange', refreshCatalogProducts)
})

async function loadCatalog() {
  loading.value = true
  catalogError.value = false
  try {
    await customerAuth.refreshProfile()
    const { data } = await productosApi.listar()
    productos.value = data.map(product => ({ ...product, categoria: normalizeCategory(product.categoria) }))
    productSearch.setProducts(productos.value)
    applyRouteFilters()
  } catch (error) {
    catalogError.value = true
    console.error(error)
    ui.error('No pudimos cargar el catálogo.')
  } finally {
    loading.value = false
  }
}

async function refreshCatalogProducts() {
  if (document.visibilityState && document.visibilityState !== 'visible') return
  try {
    const { data } = await productosApi.listar()
    productos.value = data.map(product => ({ ...product, categoria: normalizeCategory(product.categoria) }))
    productSearch.setProducts(productos.value)
  } catch (error) {
    console.error('No pudimos refrescar el catálogo.', error)
  }
}

watch(() => route.query, applyRouteFilters)
watch([activeTab, searchQuery, brandFilter, skinFilter, needFilter, stockFilter, priceFilter, badgeFilter, sortBy], () => {
  syncRouteQuery()
})

function applyRouteFilters() {
  const nextCategory = route.query.category ? normalizeCategory(String(route.query.category)) : 'todos'
  activeTab.value = tabs.value.some(tab => tab.key === nextCategory) ? nextCategory : 'todos'
  searchQuery.value = typeof route.query.q === 'string' ? route.query.q : ''
  brandFilter.value = typeof route.query.brand === 'string' && brandOptions.value.some(option => option.value === route.query.brand) ? route.query.brand : 'all'
  skinFilter.value = typeof route.query.skin === 'string' ? attributeKey(route.query.skin) || 'all' : 'all'
  needFilter.value = typeof route.query.need === 'string' ? attributeKey(route.query.need) || 'all' : 'all'
  stockFilter.value = typeof route.query.stock === 'string' && stockOptions.some(option => option.value === route.query.stock) ? route.query.stock : 'all'
  priceFilter.value = typeof route.query.price === 'string' && priceOptions.some(option => option.value === route.query.price) ? route.query.price : 'all'
  badgeFilter.value = typeof route.query.badge === 'string' && badgeOptions.some(option => option.value === route.query.badge) ? route.query.badge : 'all'
  sortBy.value = typeof route.query.sort === 'string' && sortOptions.some(option => option.value === route.query.sort) ? route.query.sort : 'featured'
}

function syncRouteQuery() {
  const nextQuery = {}
  if (activeTab.value !== 'todos') nextQuery.category = activeTab.value
  if (searchQuery.value.trim()) nextQuery.q = searchQuery.value.trim()
  if (brandFilter.value !== 'all') nextQuery.brand = brandFilter.value
  if (skinFilter.value !== 'all') nextQuery.skin = skinFilter.value
  if (needFilter.value !== 'all') nextQuery.need = needFilter.value
  if (stockFilter.value !== 'all') nextQuery.stock = stockFilter.value
  if (priceFilter.value !== 'all') nextQuery.price = priceFilter.value
  if (badgeFilter.value !== 'all') nextQuery.badge = badgeFilter.value
  if (sortBy.value !== 'featured') nextQuery.sort = sortBy.value
  const currentQuery = {
    category: typeof route.query.category === 'string' ? route.query.category : undefined,
    q: typeof route.query.q === 'string' ? route.query.q : undefined,
    brand: typeof route.query.brand === 'string' ? route.query.brand : undefined,
    skin: typeof route.query.skin === 'string' ? route.query.skin : undefined,
    need: typeof route.query.need === 'string' ? route.query.need : undefined,
    stock: typeof route.query.stock === 'string' ? route.query.stock : undefined,
    price: typeof route.query.price === 'string' ? route.query.price : undefined,
    badge: typeof route.query.badge === 'string' ? route.query.badge : undefined,
    sort: typeof route.query.sort === 'string' ? route.query.sort : undefined,
  }
  if (Object.keys(currentQuery).every(key => currentQuery[key] === nextQuery[key])) return
  router.replace({ name: 'catalog', query: nextQuery })
}

function setCategory(category) {
  activeTab.value = category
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

function resetFilters() {
  searchQuery.value = ''
  activeTab.value = 'todos'
  brandFilter.value = 'all'
  skinFilter.value = 'all'
  needFilter.value = 'all'
  stockFilter.value = 'all'
  priceFilter.value = 'all'
  badgeFilter.value = 'all'
  sortBy.value = 'featured'
}

async function toggleFilters() {
  filtersOpen.value = !filtersOpen.value
  if (!filtersOpen.value) return
  await nextTick()
  document.getElementById('catalog-filters')?.scrollIntoView({ block: 'start' })
}

function clearFilter(key) {
  if (key === 'category') activeTab.value = 'todos'
  if (key === 'q') searchQuery.value = ''
  if (key === 'brand') brandFilter.value = 'all'
  if (key === 'skin') skinFilter.value = 'all'
  if (key === 'need') needFilter.value = 'all'
  if (key === 'stock') stockFilter.value = 'all'
  if (key === 'price') priceFilter.value = 'all'
  if (key === 'badge') badgeFilter.value = 'all'
  if (key === 'sort') sortBy.value = 'featured'
}

function openQuickView(product) {
  quickViewProduct.value = product
}

function normalizeCategory(category) {
  if (!category) return 'Sin categoría'
  return categoryAliases[category] || category
}

function sortProducts(list, mode) {
  if (mode === 'price-asc') return list.sort((a, b) => catalogProductPrice(a) - catalogProductPrice(b))
  if (mode === 'price-desc') return list.sort((a, b) => catalogProductPrice(b) - catalogProductPrice(a))
  if (mode === 'name-asc') return list.sort((a, b) => a.nombre.localeCompare(b.nombre))
  if (mode === 'brand-asc') return list.sort((a, b) => a.marca.localeCompare(b.marca))
  if (mode === 'reviews-desc') return list.sort((a, b) => Number(b.resenas || 0) - Number(a.resenas || 0))
  const badgeScore = { hot: 3, sale: 2, new: 1 }
  return list.sort((a, b) => {
    const badgeDelta = (badgeScore[b.badge] || 0) - (badgeScore[a.badge] || 0)
    if (badgeDelta !== 0) return badgeDelta
    return Number(b.resenas || 0) - Number(a.resenas || 0)
  })
}
</script>

<style scoped>
.catalog-hero.catalog-hero--christmas{grid-template-columns:minmax(0,1fr) minmax(160px,280px)}.catalog-hero .catalog-season-label{display:inline-flex;align-items:center;gap:8px;font-size:12px;letter-spacing:0}.catalog-season-ornaments{width:100%;margin:0 0 18px}@media(max-width:720px){.catalog-hero.catalog-hero--christmas{grid-template-columns:minmax(0,1fr);gap:12px}.catalog-season-ornaments{width:230px;margin:0;height:44px}.catalog-hero.catalog-hero--christmas{padding-top:28px}}
.catalog-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px; font-size: 14px; }
.filters-toggle { display: none; align-items: center; gap: 8px; min-height: 44px; padding: 8px 12px; background: white; color: var(--dark); border: 1px solid var(--line-soft); border-radius: 6px; font-size: 14px; }
.filter-count { background: var(--rose-dark); color: white; border-radius: 50%; min-width: 22px; }
.filter-chip { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; max-width: 100%; overflow-wrap: anywhere; text-align: left; }
.filter-chip svg { flex-shrink: 0; }
.applied-filters { margin-bottom: 16px; }
.show-results { display: none; }
@media (min-width: 721px) { .filters-panel { display: block !important; } }
.catalog-page {
  min-height: 100vh;
  background: #fffdfd;
}

.catalog-hero,
.catalog-shell {
  min-width: 0;
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding: 0 32px;
}

.catalog-hero {
  padding-top: 52px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 28px;
  align-items: end;
}

.section-tag {
  display: inline-block;
  font-size: 10px;
  letter-spacing: .24em;
  text-transform: uppercase;
  color: var(--rose);
  font-weight: 700;
}

.catalog-hero h1 {
  margin-top: 10px;
  font-family: 'Cormorant Garamond', serif;
  font-size: 44px;
  line-height: 1;
}

.catalog-hero p {
  margin-top: 14px;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.8;
  max-width: 620px;
}

.catalog-shell {
  padding-top: 30px;
  padding-bottom: 72px;
}

.products-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 24px;
  border-bottom: 1px solid #edd8df;
  overflow-x: auto;
}

.tab {
  background: none;
  border: none;
  padding: 12px 18px;
  white-space: nowrap;
  font-size: 12px;
  letter-spacing: .1em;
  text-transform: uppercase;
  color: var(--text-muted);
  border-bottom: 2px solid transparent;
}

.tab.active {
  color: var(--rose);
  border-bottom-color: var(--rose);
}

.filters-panel {
  padding: 22px;
  border: 1px solid #ead7dd;
  border-radius: 28px;
  background: linear-gradient(180deg, #fffdfd, #fff7f9);
  margin-bottom: 26px;
}

.filters-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.filter-field {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.filter-field span {
  font-size: 10px;
  letter-spacing: .2em;
  text-transform: uppercase;
  color: var(--text-muted);
}

.filters-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-top: 18px;
}

.toolbar-meta {
  font-size: 12px;
  color: var(--dark-mid);
}

.active-filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.filter-chip {
  border: 1px solid rgba(196,100,122,.24);
  background: #fff;
  color: var(--rose-dark);
  border-radius: 999px;
  padding: 7px 11px;
  font-size: 11px;
}

.clear-btn {
  border: 1px solid #dfbcc7;
  background: #fff;
  color: var(--rose-dark);
  border-radius: 999px;
  padding: 10px 16px;
  font-size: 11px;
  letter-spacing: .1em;
  text-transform: uppercase;
}

.products-grid,
.loading-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 24px;
}

.skeleton-card {
  height: 380px;
  background: linear-gradient(90deg, var(--blush-light) 25%, #f9f0f3 50%, var(--blush-light) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.5s infinite;
  border-radius: 16px;
}

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

.no-results {
  text-align: center;
  padding: 72px 20px;
  color: var(--text-muted);
  font-size: 14px;
  border: 1px dashed #ead7dd;
  border-radius: 28px;
  background: #fff9fb;
}

.no-results strong {
  display: block;
  color: var(--dark);
  font-size: 18px;
  margin-bottom: 8px;
}

.no-results p {
  margin: 0 auto;
  max-width: 420px;
  line-height: 1.7;
}

.no-results-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 18px;
}

.whatsapp-empty {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
}

@media (max-width: 1180px) {
  .catalog-hero,
  .filters-grid,
  .products-grid,
  .loading-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .catalog-hero {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .catalog-hero > *, .filters-grid > * { min-width: 0; }
  .filters-toggle { display: inline-flex; }
  .show-results { display: block; }
  .catalog-toolbar { position: sticky; top: 136px; background: #fffdfd; z-index: 10; padding: 8px 0; }
  .filters-panel { border-radius: 8px; scroll-margin-top: 200px; }
  .catalog-hero,
  .catalog-shell {
    padding-left: 20px;
    padding-right: 20px;
  }

  .filters-grid,
  .products-grid,
  .loading-grid {
    grid-template-columns: 1fr;
  }

  .filters-footer {
    flex-direction: column;
    align-items: flex-start;
  }

  .catalog-hero {
    padding-top: 34px;
  }

  .catalog-hero h1 {
    max-width: 320px;
    font-size: 31px;
    line-height: 1.08;
    overflow-wrap: normal;
  }

  .catalog-hero p {
    max-width: 320px;
    font-size: 13px;
    line-height: 1.75;
  }

  .products-tabs {
    justify-content: flex-start;
    overflow-x: auto;
    flex-wrap: nowrap;
    padding-bottom: 4px;
    -webkit-overflow-scrolling: touch;
  }

  .tab {
    flex: 0 0 auto;
  }

  .filters-panel {
    padding: 18px;
  }

  .clear-btn {
    width: 100%;
    min-height: 42px;
  }
}

@media (min-width: 360px) and (max-width: 720px) {
  .products-grid, .loading-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
}

@media (max-width: 420px) {
  .catalog-hero,
  .catalog-shell {
    padding-left: 16px;
    padding-right: 16px;
  }

  .catalog-hero h1 {
    max-width: 292px;
    font-size: 28px;
  }

  .catalog-hero p {
    max-width: 292px;
  }

  .no-results {
    padding: 48px 16px;
    border-radius: 22px;
  }
}
</style>
