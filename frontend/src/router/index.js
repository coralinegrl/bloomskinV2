import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth.js'
import { useCustomerAuthStore } from '../stores/customerAuth.js'

const routes = [
  { path: '/favoritos', name: 'saved-products', component: () => import('../views/SavedProductsView.vue') },
  { path: '/pedido/:id', name: 'order-access', component: () => import('../views/OrderAccessView.vue') },
  {
    path: '/',
    name: 'store',
    component: () => import('../views/StoreView.vue'),
  },
  {
    path: '/catalogo',
    name: 'catalog',
    component: () => import('../views/CatalogView.vue'),
  },
  {
    path: '/producto/:id',
    name: 'product-detail',
    component: () => import('../views/ProductDetailView.vue'),
  },
  {
    path: '/admin/login',
    name: 'login',
    component: () => import('../views/LoginView.vue'),
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../views/AdminView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/mi-cuenta',
    name: 'customer-account',
    component: () => import('../views/CustomerAccountView.vue'),
    meta: { requiresClientAuth: true },
  },
  {
    path: '/envios',
    name: 'shipping-policy',
    component: () => import('../views/SiteContentView.vue'),
    meta: { contentKey: 'shipping_policy' },
  },
  {
    path: '/cambios-y-devoluciones',
    name: 'returns-policy',
    component: () => import('../views/SiteContentView.vue'),
    meta: { contentKey: 'returns_policy' },
  },
  {
    path: '/condiciones-de-envio',
    name: 'shipping-conditions',
    component: () => import('../views/SiteContentView.vue'),
    meta: { contentKey: 'shipping_conditions' },
  },
  {
    path: '/terminos-y-condiciones',
    name: 'terms-conditions',
    component: () => import('../views/SiteContentView.vue'),
    meta: { contentKey: 'terms_conditions' },
  },
  {
    path: '/contacto',
    name: 'contact',
    component: () => import('../views/ContactView.vue'),
  },
  {
    path: '/quienes-somos',
    name: 'about',
    component: () => import('../views/AboutView.vue'),
  },
  {
    path: '/recuperar-contrasena',
    name: 'password-reset',
    component: () => import('../views/PasswordResetView.vue'),
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue'),
  },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if(to.hash==='#regalitos-navidad')return new Promise(resolve=>{
      let attempts=0
      const locate=()=>{
        if(document.getElementById('regalitos-navidad'))return resolve({el:to.hash,top:110,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'})
        if(++attempts>=30)return resolve({top:0})
        setTimeout(locate,50)
      }
      locate()
    })
    if (to.name === 'catalog' && from.name === 'catalog') return false
    return { top: 0 }
  },
})

router.beforeEach((to) => {
  const adminAuth = useAuthStore()
  const customerAuth = useCustomerAuthStore()
  if (to.meta.requiresAuth && !adminAuth.isAuthenticated) {
    return { name: 'login' }
  }
  if (to.meta.requiresClientAuth && !customerAuth.isAuthenticated) {
    return { name: 'store' }
  }
})

export default router
