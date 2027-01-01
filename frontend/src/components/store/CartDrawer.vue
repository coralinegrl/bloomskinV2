<template>
  <Transition name="drawer">
    <div v-if="cart.open" class="drawer-overlay" @click.self="closeDrawer">
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="Carrito de compras">
        <div class="drawer-header">
          <div>
            <div class="drawer-eyebrow">{{ currentStepLabel }}</div>
            <div class="drawer-title" :class="{'drawer-title--christmas':storeConfig.christmasActive}"><Gift v-if="storeConfig.christmasActive" :size="21" :stroke-width="1.7" class="drawer-season-icon" data-christmas-decoration aria-hidden="true"/>{{ currentTitle }}</div>
          </div>
          <button class="drawer-close" type="button" aria-label="Cerrar carrito" @click="closeDrawer"><X :size="20" aria-hidden="true" /></button>
        </div>

        <div v-if="cart.items.length > 0" class="drawer-steps">
          <button class="step-chip" :class="{ active: cart.view === 'cart' }" :aria-current="cart.view === 'cart' ? 'step' : undefined" type="button" @click="cart.view = 'cart'">
            1. Carrito
          </button>
          <button
            class="step-chip"
            :class="{ active: cart.view === 'checkout' }"
            :aria-current="cart.view === 'checkout' ? 'step' : undefined"
            type="button"
            @click="openCheckoutStep"
          >
            2. Datos y pago
          </button>
        </div>

        <div v-if="cart.items.length === 0 && !checkoutOk" class="drawer-empty">
          <strong>Tu carrito está vacío</strong>
          <p>Agrega productos desde la tienda o el catálogo para empezar tu compra.</p>
          <button class="ghost-btn" type="button" @click="returnToCatalog">Volver al catálogo</button>
          <a v-if="lastOrder" class="ghost-btn" :href="`/pedido/${lastOrder.id}`" @click="closeDrawer">Ver mi último pedido {{ lastOrder.codigo }}</a>
        </div>

        <template v-else>
          <div v-if="cart.view === 'cart'" class="drawer-body">
            <div class="cart-list">
              <article v-for="item in cart.items" :key="item.cart_key || item.id" class="cart-item">
                <div class="cart-item-img" :class="item.img_clase">
                  <img v-if="item.imagen_url" :src="item.imagen_url" :alt="item.nombre" class="cart-photo" />
                </div>

                <div class="cart-item-main">
                  <div class="cart-item-brand">{{ item.marca }}</div>
                  <div class="cart-item-name">{{ item.nombre }}</div>
                  <div v-if="item.tono_seleccionado" class="cart-item-tone">Tipo: {{ item.tono_seleccionado }}</div>
                  <div class="cart-item-price">{{ fmt(item.precio_clp) }}</div>
                </div>

                <div class="cart-item-side">
                  <button class="remove-btn" type="button" :aria-label="`Quitar ${item.nombre}`" @click="cart.quitar(item.cart_key || item.id)"><Trash2 :size="16" aria-hidden="true" /> Quitar</button>
                  <div class="qty-control">
                    <button type="button" :aria-label="`Disminuir cantidad de ${item.nombre}`" title="Disminuir cantidad" @click="cart.cambiarCantidad(item.cart_key || item.id, item.cantidad - 1)"><Minus :size="16" aria-hidden="true" /></button>
                    <span :aria-label="`Cantidad: ${item.cantidad}`">{{ item.cantidad }}</span>
                    <button type="button" :aria-label="`Aumentar cantidad de ${item.nombre}`" title="Aumentar cantidad" :disabled="item.cantidad >= Number(item.stock || 0)" @click="cart.cambiarCantidad(item.cart_key || item.id, item.cantidad + 1)"><Plus :size="16" aria-hidden="true" /></button>
                  </div>
                </div>
              </article>
            </div>

            <div class="summary-card">
              <details class="shipping-estimator">
                <summary><Truck :size="18" aria-hidden="true" /><span>Calcular despacho o elegir retiro</span><ChevronDown :size="18" class="shipping-chevron" aria-hidden="true" /></summary>
                <div class="payment-options"><label v-if="operations.delivery_enabled"><input v-model="deliveryMode" type="radio" value="delivery"> Despacho a domicilio</label><label v-if="operations.pickup_enabled"><input v-model="deliveryMode" type="radio" value="pickup"> Retiro sin costo</label></div>
                <div v-if="deliveryMode === 'delivery'" class="form-grid">
                  <label class="field-block"><span>Región</span><select v-model="shippingForm.region" aria-label="Región"><option value="">Selecciona una región</option><option v-for="region in CHILE_REGIONS" :key="region" :value="region">{{ region }}</option></select></label>
                  <label class="field-block"><span>Comuna / ciudad</span><input v-model.trim="shippingForm.city" autocomplete="address-level2"></label>
                  <label class="field-block"><span>Calle</span><input v-model.trim="shippingForm.street" autocomplete="address-line1"></label>
                  <label class="field-block"><span>Número</span><input v-model.trim="shippingForm.number" inputmode="numeric"></label>
                  <button class="ghost-btn" :disabled="shippingLoading" type="button" @click="calculateShipping">{{ shippingLoading ? 'Calculando…' : 'Calcular despacho' }}</button>
                </div>
                <p v-else class="panel-copy">Retiro en {{ operations.pickup_address }}, {{ operations.pickup_city }}. {{ operations.pickup_hours }}.</p>
                <p v-if="shippingError" role="alert" class="panel-error">{{ shippingError }}</p>
                <p v-if="shippingQuote" class="panel-ok">{{ shippingQuote.provider }} · {{ shippingQuote.tier_label }}</p>
                <DeliveryEstimate v-if="shippingQuote || deliveryMode==='pickup'" :operations="operations" :scope="deliveryScope" />
              </details>
              <div class="summary-row">
                <span>Subtotal</span>
                <strong>{{ fmt(cart.total) }}</strong>
              </div>
              <div v-if="cart.savings > 0" class="summary-row">
                <span>Ahorro</span>
                <strong class="summary-save">-{{ fmt(cart.savings) }}</strong>
              </div>
              <div v-if="appliedDiscount" class="summary-row">
                <span>Cupón {{ appliedDiscount.code }}</span>
                <strong class="summary-save">-{{ fmt(displayDiscount) }}</strong>
              </div>
              <div class="summary-row muted">
                <span>Envío</span>
                <span>{{ shippingValueLabel }}</span>
              </div>
              <div class="summary-row total"><span>Total {{ shippingQuote || deliveryMode === 'pickup' ? '' : 'sin despacho' }}</span><strong>{{ fmt(orderTotal) }}</strong></div>
              <div v-if="operations.free_shipping_enabled && operations.delivery_enabled" class="summary-banner">
                <strong>{{ discountedSubtotal >= operations.free_shipping_threshold ? 'Cumples el mínimo para envío gratis según cobertura.' : `Te faltan ${fmt(operations.free_shipping_threshold - discountedSubtotal)} para envío gratis.` }}</strong>
                <span>Despacho local en {{ operations.pickup_city }}{{ operations.national_enabled ? ` y nacional con ${operations.national_carrier}` : '' }}.</span>
              </div>
              <a class="ghost-btn whatsapp-btn" :href="whatsappUrl" target="_blank" rel="noreferrer">Hablar por WhatsApp</a>
              <p v-if="!operations.accepting_orders || previewMode" class="panel-error" role="status">{{ previewMode ? 'Las compras están desactivadas en la vista previa.' : operations.pause_message }}</p>
              <button class="primary-btn" type="button" :disabled="!operations.accepting_orders || previewMode" @click="openCheckoutStep">Ir a datos y pago</button>
              <button class="ghost-btn" type="button" @click="returnToCatalog">Volver al catálogo</button>
            </div>
          </div>

          <div v-else class="drawer-body checkout-body">
            <div v-if="reservationInfo && cart.items.length > 0 && !checkoutOk" class="checkout-panel reservation-panel">
              <strong>Tu carrito está reservado por {{ reservationCountdownLabel }}</strong>
              <p class="panel-copy">Tienes 20 minutos para terminar la compra antes de que el stock vuelva a liberarse automáticamente.</p>
              <p v-if="reservationLoading" class="panel-copy">Actualizando reserva...</p>
              <p v-if="reservationError" class="panel-error">{{ reservationError }}</p>
            </div>

            <div class="checkout-panel compact">
              <div class="panel-head">
                <strong>Resumen rápido</strong>
                <button class="text-btn" type="button" @click="cart.view = 'cart'"><PencilLine :size="16" aria-hidden="true" /> Editar carrito</button>
              </div>
              <div class="summary-row">
                <span>Productos</span>
                <strong>{{ cart.count }}</strong>
              </div>
              <div class="summary-row">
                <span>Subtotal</span>
                <strong>{{ fmt(displaySubtotal) }}</strong>
              </div>
              <div v-if="displayDiscount > 0" class="summary-row">
                <span>Descuento</span>
                <strong class="summary-save">-{{ fmt(displayDiscount) }}</strong>
              </div>
              <div class="summary-row">
                <span>Envío</span>
                <strong>{{ shippingValueLabel }}</strong>
              </div>
              <div class="summary-row total">
                <span>Total</span>
                <strong>{{ fmt(orderTotal) }}</strong>
              </div>
            </div>

            <div v-if="!customerAuth.isAuthenticated && !checkoutOk" class="checkout-panel login-panel">
              <strong>Compra como invitada</strong>
              <p>No necesitas crear una cuenta. Te enviaremos un enlace seguro para seguir tu pedido.</p>
              <div class="login-actions">
                <button class="text-btn" type="button" @click="ui.openAuthModal('login')"><LogIn :size="18" aria-hidden="true" /> Iniciar sesión</button>
              </div>
            </div>

            <template v-if="!checkoutOk">
              <div class="checkout-panel">
                <div class="panel-head">
                  <strong>Cómo quieres recibir tu pedido</strong>
                </div>
                <div class="delivery-mode-grid" role="radiogroup" aria-label="Forma de entrega">
                  <button
                    v-if="operations.delivery_enabled"
                    class="delivery-mode-card"
                    :class="{ active: deliveryMode === 'delivery' }"
                    type="button"
                    role="radio"
                    :aria-pressed="deliveryMode === 'delivery'"
                    :aria-checked="deliveryMode === 'delivery'"
                    @click="deliveryMode = 'delivery'"
                  >
                    <span class="delivery-radio" aria-hidden="true"></span>
                    <span class="delivery-copy">
                      <strong>Despacho a domicilio</strong>
                      <small>Calculamos el despacho según tu comuna y dirección.</small>
                    </span>
                  </button>
                  <button
                    v-if="operations.pickup_enabled"
                    class="delivery-mode-card"
                    :class="{ active: deliveryMode === 'pickup' }"
                    type="button"
                    role="radio"
                    :aria-pressed="deliveryMode === 'pickup'"
                    :aria-checked="deliveryMode === 'pickup'"
                    @click="deliveryMode = 'pickup'"
                  >
                    <span class="delivery-radio" aria-hidden="true"></span>
                    <span class="delivery-copy">
                      <strong>Retiro en {{ operations.pickup_address }}</strong>
                      <small>{{ operations.pickup_hours }}. Sin costo cuando tu pedido esté listo.</small>
                    </span>
                  </button>
                </div>
              </div>

              <div class="checkout-panel" v-if="deliveryMode === 'delivery'">
                <div class="panel-head">
                  <strong>Datos de envío</strong>
                  <button class="text-btn" type="button" :disabled="shippingLoading" @click="calculateShipping">
                    <RefreshCw :size="16" :class="{ 'action-spin': shippingLoading }" aria-hidden="true" />
                    {{ shippingLoading ? 'Calculando...' : shippingQuote ? 'Recalcular envío' : 'Calcular envío' }}
                  </button>
                </div>

                <div class="form-grid">
                  <label class="field-block">
                    <span>Región</span>
                    <select v-model="shippingForm.region" aria-label="Región" :disabled="submitting || shippingLoading">
                      <option value="">Selecciona una región</option>
                      <option v-for="region in CHILE_REGIONS" :key="region" :value="region">{{ region }}</option>
                    </select>
                    <small v-if="shippingErrors.region" class="field-error">{{ shippingErrors.region }}</small>
                  </label>

                  <label class="field-block">
                    <span>Comuna / Ciudad</span>
                    <input v-model.trim="shippingForm.city" type="text" placeholder="Antofagasta" :disabled="submitting || shippingLoading" />
                    <small v-if="shippingErrors.city" class="field-error">{{ shippingErrors.city }}</small>
                  </label>

                  <label class="field-block">
                    <span>Calle</span>
                    <input v-model.trim="shippingForm.street" type="text" placeholder="Av. Grecia" :disabled="submitting || shippingLoading" />
                    <small v-if="shippingErrors.direccion" class="field-error">{{ shippingErrors.direccion }}</small>
                  </label>

                  <label class="field-block">
                    <span>Número</span>
                    <input v-model.trim="shippingForm.number" type="text" placeholder="860" :disabled="submitting || shippingLoading" />
                  </label>

                  <label class="field-block">
                    <span>Depto / Oficina</span>
                    <input v-model.trim="shippingForm.apartment" type="text" placeholder="Depto 402" :disabled="submitting || shippingLoading" />
                  </label>

                  <label class="field-block">
                    <span>Referencia</span>
                    <input v-model.trim="shippingForm.reference" type="text" placeholder="Casa verde, portón negro" :disabled="submitting || shippingLoading" />
                  </label>
                </div>

                <p class="panel-copy">
                  Despacho local por distancia desde {{ operations.pickup_address }}, {{ operations.pickup_city }}.<template v-if="operations.national_enabled"> Despacho nacional con {{ operations.national_carrier }} por {{ fmt(operations.national_fee) }}.</template><template v-if="operations.free_shipping_enabled"> Envío gratis desde {{ fmt(operations.free_shipping_threshold) }} según cobertura.</template>
                </p>
                <p v-if="shippingQuote" class="panel-ok">
                  {{ shippingQuote.provider }} - {{ shippingQuote.tier_label }}
                  <span v-if="shippingQuote.distance_km !== null"> - {{ shippingQuote.distance_km }} km</span>
                </p>
                <DeliveryEstimate v-if="shippingQuote" :operations="operations" :scope="deliveryScope" />
                <p v-if="shippingError" class="panel-error">{{ shippingError }}</p>
              </div>

              <div v-else class="checkout-panel">
                <strong>Retiro coordinado</strong>
                <p class="panel-copy">
                  Retiro en {{ operations.pickup_address }}, {{ operations.pickup_city }}. {{ operations.pickup_hours }}.
                  Tu dirección personal puede seguir guardada en tu cuenta para futuras compras con despacho.
                </p>
                <p class="panel-ok">No se cobrará envío en este pedido.</p>
                <DeliveryEstimate :operations="operations" scope="pickup" />
              </div>

              <div class="checkout-panel">
                <strong>Datos de contacto y facturación</strong>
                <div class="form-grid">
                  <label class="field-block">
                    <span>Nombre completo</span>
                    <input v-model.trim="profileForm.nombre" type="text" placeholder="Nombre completo" :disabled="submitting" />
                    <small v-if="profileErrors.nombre" class="field-error">{{ profileErrors.nombre }}</small>
                  </label>

                  <label class="field-block">
                    <span>Email</span>
                    <input v-model.trim="guestEmail" type="email" autocomplete="email" :disabled="customerAuth.isAuthenticated || submitting" />
                  </label>

                  <label class="field-block">
                    <span>RUT</span>
                    <input :value="profileForm.rut" type="text" placeholder="12.345.678-5" :disabled="submitting" @input="profileForm.rut = formatRutInput($event.target.value)" />
                    <small v-if="profileErrors.rut" class="field-error">{{ profileErrors.rut }}</small>
                  </label>

                  <label class="field-block">
                    <span>Teléfono</span>
                    <input :value="profileForm.telefono" type="text" placeholder="+56 9 1234 5678" :disabled="submitting" @input="profileForm.telefono = formatPhoneInput($event.target.value)" />
                    <small v-if="profileErrors.telefono" class="field-error">{{ profileErrors.telefono }}</small>
                  </label>

                  <label class="field-block full-span">
                    <span>Notas del pedido</span>
                    <textarea v-model.trim="checkoutNotas" rows="3" placeholder="Notas del pedido (opcional)" :disabled="submitting"></textarea>
                  </label>
                </div>
              </div>

              <div class="checkout-panel coupon-panel">
                <label class="coupon-label" for="checkout-discount-code"><TicketPercent :size="19" aria-hidden="true" /> Cupón de descuento</label>
                <form class="discount-row" :aria-busy="discountLoading" @submit.prevent="applyDiscountCode">
                  <input
                    id="checkout-discount-code"
                    ref="discountInput"
                    v-model.trim="discountCode"
                    type="text"
                    placeholder="Ej. APERTURA15"
                    autocomplete="off"
                    autocapitalize="characters"
                    :spellcheck="false"
                    enterkeyhint="done"
                    :aria-invalid="Boolean(discountError)"
                    :aria-describedby="discountError ? 'checkout-coupon-error' : 'checkout-coupon-status'"
                    :disabled="submitting || discountLoading"
                    @input="discountError = ''"
                  />
                  <button class="coupon-apply" :class="{ 'is-applied': Boolean(appliedDiscount) && !discountLoading }" type="submit" :disabled="submitting || discountLoading || Boolean(appliedDiscount)">
                    <LoaderCircle v-if="discountLoading" :size="18" class="action-spin" aria-hidden="true" />
                    <Check v-else-if="appliedDiscount" :size="18" aria-hidden="true" />
                    <TicketPercent v-else :size="18" aria-hidden="true" />
                    {{ discountLoading ? 'Aplicando...' : appliedDiscount ? 'Aplicado' : 'Aplicar cupón' }}
                  </button>
                </form>
                <div id="checkout-coupon-status" class="coupon-status" role="status" aria-live="polite" aria-atomic="true">
                  <div v-if="appliedDiscount" class="coupon-success">
                    <CircleCheck :size="20" aria-hidden="true" />
                    <div><strong>Cupón {{ appliedDiscount.code }} aplicado</strong><span>Descuento: -{{ fmt(appliedDiscount.discount_clp) }}</span></div>
                  </div>
                  <p v-else-if="!discountLoading && discountCode && !discountError" class="coupon-pending"><Clock3 :size="16" aria-hidden="true" /> Cupón pendiente de aplicar</p>
                </div>
                <p v-if="discountError" id="checkout-coupon-error" class="coupon-error" role="alert"><CircleAlert :size="18" aria-hidden="true" />{{ discountError }}</p>
                <button v-if="discountCode || appliedDiscount" class="text-btn discount-clear" type="button" :disabled="submitting || discountLoading" @click="clearDiscountCode"><X :size="16" aria-hidden="true" />{{ appliedDiscount ? 'Quitar cupón' : 'Borrar código' }}</button>
              </div>

              <div class="checkout-panel">
                <strong>Forma de pago</strong>
                <div class="payment-options"><label><input v-model="paymentMethod" type="radio" value="bank_transfer"> Transferencia bancaria</label><label v-if="flowEnabled"><input v-model="paymentMethod" type="radio" value="flow"> Débito / crédito y otros medios con Flow</label></div>
                <p class="panel-copy">{{ paymentMethod === 'flow' ? 'Abriremos el pago seguro de Flow en otra pestaña. Tu pedido seguirá disponible aquí.' : 'Creas el pedido, transfieres el total exacto y luego subes tu comprobante.' }}</p>
                <p v-if="paymentMethod === 'bank_transfer' && transferConfigWarning" class="panel-error">{{ transferConfigWarning }}</p>
                <p v-else-if="checkoutError" class="panel-error">{{ checkoutError }}</p>
                <a class="ghost-btn whatsapp-btn" :href="whatsappUrl" target="_blank" rel="noreferrer">Ayuda por WhatsApp</a>
                <button class="primary-btn" type="button" :disabled="submitting || shippingLoading || discountLoading || (paymentMethod === 'bank_transfer' && !isTransferReady)" @click="handleCheckout">
                  {{ submitting ? 'Creando pedido...' : paymentMethod === 'flow' ? 'Continuar a Flow' : 'Crear pedido por transferencia' }}
                </button>
              </div>
            </template>

            <template v-else>
              <div class="checkout-panel success-panel">
                <strong>Pedido {{ checkoutOk.codigo }} creado</strong>
                <p>{{ checkoutOk.metodo_pago === 'flow' ? 'Continúa el pago seguro desde el enlace de tu pedido.' : `Transfiere ${fmt(checkoutOk.total_clp)} y luego sube tu comprobante.` }}</p>
                <a class="primary-btn" :href="checkoutOk.access_url">Ver y continuar mi pedido</a>
                <p class="panel-copy">Usa <strong>{{ checkoutOk.codigo }}</strong> como asunto o referencia de la transferencia.</p>
                <p class="panel-copy" v-if="checkoutOk.comprobante_limite_en">
                  Tienes <strong>{{ uploadProofCountdownLabel }}</strong> para subir tu comprobante antes de que el pedido se cancele automáticamente.
                </p>
                <a class="ghost-btn whatsapp-btn" :href="whatsappUrl" target="_blank" rel="noreferrer">Enviar dudas por WhatsApp</a>
              </div>

              <div v-if="checkoutOk.metodo_pago !== 'flow'" class="checkout-panel">
                <div class="panel-head">
                  <strong>Datos de transferencia</strong>
                  <button class="text-btn" type="button" @click="copyAllTransferData"><Copy :size="16" aria-hidden="true" /> Copiar todo</button>
                </div>
                <div class="transfer-grid">
                  <span>Banco</span><strong>{{ paymentConfig?.transfer?.bank_name || 'Por definir' }}</strong>
                  <span>Tipo</span><strong>{{ paymentConfig?.transfer?.account_type || 'Por definir' }}</strong>
                  <span>Número</span><strong>{{ paymentConfig?.transfer?.account_number || 'Por definir' }}</strong>
                  <span>Titular</span><strong>{{ paymentConfig?.transfer?.account_holder || 'Bloomskin' }}</strong>
                  <span>RUT</span><strong>{{ paymentConfig?.transfer?.account_rut || 'Por definir' }}</strong>
                  <span>Email</span><strong>{{ paymentConfig?.transfer?.transfer_email || 'Por definir' }}</strong>
                  <span>Asunto</span><strong>{{ checkoutOk.codigo }}</strong>
                  <span>Total</span><strong>{{ fmt(checkoutOk.total_clp) }}</strong>
                </div>
                <p class="panel-copy">{{ paymentConfig?.transfer?.instructions }}</p>
              </div>

              <div v-if="checkoutOk.metodo_pago !== 'flow'" class="checkout-panel">
                <strong>Sube tu comprobante</strong>
                <input class="proof-input" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/bmp,image/tiff" @change="handleProofSelected" :disabled="proofUploading" />
                <p class="panel-copy">Aceptamos imágenes JPG, PNG, WebP, HEIC, BMP o TIFF de hasta 5 MB.</p>
                <button class="primary-btn" type="button" :disabled="proofUploading || !proofFile" @click="uploadProof">
                  {{ proofUploading ? 'Subiendo comprobante...' : 'Subir comprobante' }}
                </button>
                <p v-if="proofUploadedUrl" class="panel-ok">Comprobante recibido correctamente.</p>
                <p v-if="checkoutError" class="panel-error">{{ checkoutError }}</p>
              </div>
            </template>
          </div>
        </template>
      </aside>

      <div v-if="proofSuccessModalOpen" class="proof-modal-backdrop" @click.self="goToOrdersFromProofModal">
        <div class="proof-modal">
          <div class="proof-modal-tag">Comprobante recibido</div>
          <h3>Tu pedido quedó en espera de confirmación</h3>
          <p>
            Ya recibimos tu comprobante para el pedido <strong>{{ checkoutOk?.codigo }}</strong>.
            Ahora nuestro equipo revisará el pago y te avisaremos por correo cada vez que el estado cambie.
          </p>
          <button class="primary-btn" type="button" @click="goToOrdersFromProofModal">OK, ir a mis pedidos</button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { X, Gift, Trash2, Minus, Plus, PencilLine, LogIn, RefreshCw, TicketPercent, LoaderCircle, Check, CircleCheck, CircleAlert, Clock3, Copy, Truck, ChevronDown } from 'lucide-vue-next'
import { checkoutSessionApi } from '../../api/index.js'
import DeliveryEstimate from './DeliveryEstimate.vue'
import { useRouter } from 'vue-router'
import { descuentosApi, pedidosApi, productosApi, settingsApi } from '../../api/index.js'
import { variantDisplay } from '../../utils/productVariants.js'
import { reserveFlowTab, navigateFlowTab, closeFlowTab } from '../../utils/flowPayment.mjs'
import { useCartStore } from '../../stores/cart.js'
import { useCustomerAuthStore } from '../../stores/customerAuth.js'
import { useUiStore } from '../../stores/ui.js'
import {useStoreConfig} from '../../stores/storeConfig.js'
import {isContentPreview} from '../../utils/contentPreview.js'
const storeConfig=useStoreConfig(),operations=computed(()=>storeConfig.operations),previewMode=isContentPreview
import { validateCustomerProfile, validateShippingAddress } from '../../utils/validation.js'
import {
  buildApiCustomerPayload,
  buildProfileForm,
  buildShippingPayload,
  CHILE_REGIONS,
  formatPhoneInput,
  formatRutInput,
} from '../../utils/customerFields.js'

const cart = useCartStore()
const customerAuth = useCustomerAuthStore()
const ui = useUiStore()
const router = useRouter()

const submitting = ref(false)
const shippingLoading = ref(false)
const proofUploading = ref(false)
const discountLoading = ref(false)
const checkoutError = ref('')
const shippingError = ref('')
const discountError = ref('')
const checkoutOk = ref(null)
const checkoutNotas = ref('')
const paymentConfig = ref(null)
const shippingQuote = ref(null)
const deliveryScope = computed(()=>deliveryMode.value==='pickup' ? 'pickup' : shippingQuote.value?.delivery_scope || (shippingQuote.value?.method==='blue_express' ? 'national' : 'local'))
const discountCode = ref('')
const discountInput = ref(null)
const appliedDiscount = ref(null)
const proofFile = ref(null)
const proofUploadedUrl = ref('')
const proofSuccessModalOpen = ref(false)
const whatsappUrl = ref('https://wa.me/56994841853')
const deliveryMode = ref('delivery')
watch(operations,config=>{if(deliveryMode.value==='delivery'&&!config.delivery_enabled&&config.pickup_enabled)deliveryMode.value='pickup';else if(deliveryMode.value==='pickup'&&!config.pickup_enabled&&config.delivery_enabled)deliveryMode.value='delivery';shippingQuote.value=null},{deep:true})
const reservationInfo = ref(null)
const reservationLoading = ref(false)
const reservationError = ref('')
const reservationCartKey = ref('')
const nowTick = ref(Date.now())
const MAX_PROOF_FILE_BYTES = 5 * 1024 * 1024
const ALLOWED_PROOF_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/bmp', 'image/tiff'])
const ALLOWED_PROOF_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'bmp', 'tif', 'tiff'])
let shippingDebounce = null
let reservationSyncDebounce = null
const timerInterval = window.setInterval(() => {
  nowTick.value = Date.now()
}, 1000)

const profileForm = reactive(buildProfileForm(customerAuth.user))
const guestEmail = ref(customerAuth.user?.email || '')
const lastOrder = ref(readLastOrder())
function readLastOrder() { try { const value = JSON.parse(sessionStorage.getItem('bs_last_order') || 'null'); return Number.isSafeInteger(value?.id) && value.id > 0 ? value : null } catch { return null } }
const paymentMethod = ref('bank_transfer')
const flowEnabled = ref(false)
const shippingForm = reactive({
  street: '',
  number: '',
  apartment: '',
  city: '',
  region: '',
  reference: '',
})
const profileErrors = reactive({ nombre: '', rut: '', telefono: '', direccion: '', ciudad: '', region: '' })
const shippingErrors = reactive({ direccion: '', city: '', region: '' })

const currentStepLabel = computed(() => (cart.view === 'checkout' ? 'Checkout Bloomskin' : 'Tu selección'))
const currentTitle = computed(() => (cart.view === 'checkout' ? 'Carrito y envío' : `Tu carrito (${cart.count})`))
const displaySubtotal = computed(() => checkoutOk.value?.subtotal_clp || cart.total)
const displayDiscount = computed(() => checkoutOk.value?.descuento_clp || appliedDiscount.value?.discount_clp || 0)
const discountedSubtotal = computed(() => checkoutOk.value?.subtotal_pagado_clp || Math.max(0, cart.total - displayDiscount.value))
const orderTotal = computed(() => {
  if (checkoutOk.value) return checkoutOk.value.total_clp
  if (deliveryMode.value === 'pickup') return discountedSubtotal.value
  return discountedSubtotal.value + (shippingQuote.value?.fee_clp || 0)
})
const reservationSecondsLeft = computed(() => {
  if (!reservationInfo.value?.expires_en) return 0
  return Math.max(0, Math.floor((new Date(reservationInfo.value.expires_en).getTime() - nowTick.value) / 1000))
})
const reservationCountdownLabel = computed(() => {
  const minutes = String(Math.floor(reservationSecondsLeft.value / 60)).padStart(2, '0')
  const seconds = String(reservationSecondsLeft.value % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
})
const uploadProofSecondsLeft = computed(() => {
  if (!checkoutOk.value?.comprobante_limite_en) return 0
  return Math.max(0, Math.floor((new Date(checkoutOk.value.comprobante_limite_en).getTime() - nowTick.value) / 1000))
})
const uploadProofCountdownLabel = computed(() => {
  const minutes = String(Math.floor(uploadProofSecondsLeft.value / 60)).padStart(2, '0')
  const seconds = String(uploadProofSecondsLeft.value % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
})
const currentCartReservationKey = computed(() => cartReservationKey(cart.items))

const shippingValueLabel = computed(() => {
  if (checkoutOk.value) return fmt(checkoutOk.value.envio_clp)
  if (deliveryMode.value === 'pickup') return 'Retiro'
  if (shippingLoading.value) return 'Calculando...'
  if (!shippingQuote.value) return 'Pendiente'
  if (shippingQuote.value.fee_clp === 0) return 'Gratis'
  return fmt(shippingQuote.value.fee_clp)
})
const isTransferReady = computed(() => paymentConfig.value?.transfer?.is_complete === true)
const transferConfigWarning = computed(() => {
  if (isTransferReady.value) return ''
  return 'La tienda aún no tiene completos los datos bancarios para recibir transferencias. Configúralos en admin antes de crear pedidos.'
})

function resetProfileErrors() {
  Object.keys(profileErrors).forEach(key => { profileErrors[key] = '' })
}

function resetShippingErrors() {
  Object.keys(shippingErrors).forEach(key => { shippingErrors[key] = '' })
}

watch(
  () => customerAuth.user,
  user => {
    guestEmail.value = user?.email || guestEmail.value
    Object.assign(profileForm, buildProfileForm(user))
    if (!shippingForm.region) shippingForm.region = user?.region || ''
    if (!shippingForm.city) shippingForm.city = user?.ciudad || ''
    if (!shippingForm.street) shippingForm.street = buildProfileForm(user).street
    if (!shippingForm.number) shippingForm.number = buildProfileForm(user).number
    if (!shippingForm.apartment) shippingForm.apartment = buildProfileForm(user).apartment
  },
  { immediate: true }
)

watch(
  () => [profileForm.region, profileForm.city, profileForm.street, profileForm.number, profileForm.apartment],
  ([region, city, street, number, apartment]) => {
    if (customerAuth.isAuthenticated) {
      shippingForm.region = region || ''
      shippingForm.city = city || ''
      shippingForm.street = street || ''
      shippingForm.number = number || ''
      shippingForm.apartment = apartment || ''
    }
  }
)

watch(
  () => [shippingForm.region, shippingForm.city, shippingForm.street, shippingForm.number, shippingForm.apartment],
  () => {
    shippingQuote.value = null
    shippingError.value = ''
    if (checkoutOk.value || cart.view !== 'checkout' || deliveryMode.value !== 'delivery') return
    clearTimeout(shippingDebounce)
    shippingDebounce = setTimeout(() => {
      calculateShipping()
    }, 600)
  }
)

watch(deliveryMode, mode => {
  shippingQuote.value = null
  shippingError.value = ''
  resetShippingErrors()
  if (checkoutOk.value || cart.view !== 'checkout') return
  if (mode === 'delivery') {
    clearTimeout(shippingDebounce)
    shippingDebounce = setTimeout(() => {
      calculateShipping()
    }, 150)
  }
})

watch(
  () => [cart.total, cart.count],
  () => {
    if (checkoutOk.value) return
    if (appliedDiscount.value) {
      appliedDiscount.value = null
      discountError.value = ''
      if (cart.view === 'checkout') {
        void calculateShipping()
      }
    }
  }
)

watch(
  () => cart.items.map(item => `${item.id}:${item.cantidad}:${item.tono_seleccionado || ''}`).join('|'),
  () => {
    if (checkoutOk.value && cart.items.length) checkoutOk.value = null
    if (checkoutOk.value || cart.view !== 'checkout' || (!customerAuth.isAuthenticated && !sessionStorage.getItem('bs_checkout_token')) || cart.items.length === 0) return
    clearTimeout(reservationSyncDebounce)
    reservationSyncDebounce = setTimeout(() => {
      void syncCheckoutReservation()
    }, 250)
  }
)

watch(currentCartReservationKey, async key => {
  if (!reservationInfo.value || checkoutOk.value || cart.view !== 'cart') return
  if (!reservationCartKey.value || key === reservationCartKey.value) return
  await releaseCheckoutReservation()
})

watch(discountCode, value => {
  if (!appliedDiscount.value) return
  if (String(value || '').trim().toUpperCase() !== String(appliedDiscount.value.code || '').trim().toUpperCase()) {
    appliedDiscount.value = null
    discountError.value = ''
  }
})

watch(reservationSecondsLeft, seconds => {
  if (checkoutOk.value || !reservationInfo.value) return
  if (seconds > 0) return
  reservationInfo.value = null
  reservationCartKey.value = ''
  reservationError.value = 'Tu reserva de 20 minutos venció. Volvimos a liberar el stock.'
  checkoutError.value = reservationError.value
  cart.view = 'cart'
  ui.error(reservationError.value)
})

watch(
  () => cart.open,
  async isOpen => {
    if (!isOpen) return
    checkoutError.value = ''
    discountError.value = ''
    proofUploadedUrl.value = ''
    proofFile.value = null
    proofSuccessModalOpen.value = false
    reservationError.value = ''
    if (cart.view !== 'checkout') cart.view = 'cart'

    if (customerAuth.isAuthenticated) {
      Object.assign(profileForm, buildProfileForm(customerAuth.user))
      shippingForm.region = profileForm.region || ''
      shippingForm.city = profileForm.city || ''
      shippingForm.street = profileForm.street || ''
      shippingForm.number = profileForm.number || ''
      shippingForm.apartment = profileForm.apartment || ''
    } else {
      shippingForm.region = ''
      shippingForm.city = ''
      shippingForm.street = ''
      shippingForm.number = ''
      shippingForm.apartment = ''
    }

    if (!paymentConfig.value) {
      try {
        const [{ data }, { data: siteData }, { data: flowData }] = await Promise.all([
          pedidosApi.paymentConfig(),
          settingsApi.site(),
          checkoutSessionApi.config().catch(() => ({ data: { enabled: false } })),
        ])
        paymentConfig.value = data
        storeConfig.setSite(siteData)
        flowEnabled.value = flowData.enabled === true
        if (siteData?.footer?.whatsapp_url) whatsappUrl.value = siteData.footer.whatsapp_url
      } catch (error) {
        console.error(error)
      }
    }

    if (customerAuth.isAuthenticated && cart.view === 'checkout' && !checkoutOk.value && cart.items.length > 0) {
      void syncCheckoutReservation()
    }
  },
  { immediate: true }
)

function fmt(n) {
  return '$' + Number(n || 0).toLocaleString('es-CL')
}

function closeDrawer() {
  cart.open = false
  proofSuccessModalOpen.value = false
}

function returnToCatalog() {
  closeDrawer()
  router.push({ name: 'catalog' })
}

function cartReservationKey(items) {
  return [...(items || [])]
    .map(item => `${Number(item.id || item.producto_id)}:${Number(item.cantidad)}:${String(item.tono_seleccionado || '')}`)
    .sort()
    .join('|')
}

async function releaseCheckoutReservation() {
  if ((!customerAuth.isAuthenticated && !sessionStorage.getItem('bs_checkout_token')) || !reservationInfo.value) return
  try {
    await pedidosApi.liberarReserva()
  } catch (error) {
    console.error('No se pudo liberar la reserva del checkout', error)
  } finally {
    reservationInfo.value = null
    reservationCartKey.value = ''
  }
}

async function syncCheckoutReservation() {
  if ((!customerAuth.isAuthenticated && !sessionStorage.getItem('bs_checkout_token')) || checkoutOk.value || cart.items.length === 0) return
  reservationLoading.value = true
  reservationError.value = ''
  try {
    const { data } = await pedidosApi.reservarCheckout(cart.items.map(item => ({
      producto_id: item.id,
      cantidad: item.cantidad,
      tono_seleccionado: item.tono_seleccionado || null,
    })))
    reservationInfo.value = data?.reservation || null
    reservationCartKey.value = reservationInfo.value ? currentCartReservationKey.value : ''
  } catch (error) {
    reservationInfo.value = null
    reservationCartKey.value = ''
    reservationError.value = error.response?.data?.error || 'No pudimos reservar tu carrito en este momento.'
    ui.error(reservationError.value)
  } finally {
    reservationLoading.value = false
  }
}

async function openCheckoutStep() {
  if(!operations.value.accepting_orders || previewMode){ui.error(previewMode ? 'La vista previa no permite compras.' : operations.value.pause_message);return}
  if (checkoutOk.value) { cart.view = 'checkout'; return }
  try {
    if (!reservationInfo.value && (customerAuth.isAuthenticated || sessionStorage.getItem('bs_checkout_token'))) {
      const { data } = await pedidosApi.reservaActual()
      reservationInfo.value = data.reservation || null
      reservationCartKey.value = data.reservation ? cartReservationKey(data.reservation.items) : ''
    }
    const { data } = await productosApi.listar()
    const refreshed = cart.items.map(item => {
      const product = data.find(p => Number(p.id) === Number(item.id))
      if (!product) throw new Error(`${item.nombre} ya no está disponible. Quítalo del carrito para continuar.`)
      const tone = item.tono_seleccionado
      const held = reservationInfo.value?.items?.find(i => i.producto_id === item.id && String(i.tono_seleccionado || '') === String(tone || ''))?.cantidad || 0
      const stock = (tone ? Number(product.tonos_stock?.[tone] || 0) : Number(product.stock)) + held
      if (stock < item.cantidad) throw new Error(`Revisa ${item.nombre}: quedan ${stock} unidades de ese tipo.`)
      return { ...variantDisplay(product, tone), tono_seleccionado: tone, stock, cantidad: item.cantidad, cart_key: item.cart_key }
    })
    cart.items = refreshed
  } catch (error) { ui.error(error.response?.data?.error || error.message || 'No pudimos revisar el carrito. Intenta nuevamente.'); return }
  cart.view = 'checkout'
  void syncCheckoutReservation()
  if (deliveryMode.value === 'delivery' && !shippingQuote.value && !shippingLoading.value) {
    clearTimeout(shippingDebounce)
    shippingDebounce = setTimeout(() => {
      calculateShipping()
    }, 150)
  }
}

async function applyDiscountCode() {
  if (discountLoading.value || submitting.value || appliedDiscount.value) return
  const normalizedCode = normalizeDiscountInput(discountCode.value)
  discountCode.value = normalizedCode
  appliedDiscount.value = null

  if (!normalizedCode) {
    discountError.value = 'Ingresa un código antes de aplicarlo.'
    discountInput.value?.focus()
    return
  }

  if (cart.count <= 0 || cart.total <= 0) {
    discountError.value = 'Agrega productos al carrito antes de usar un código.'
    return
  }

  if (!isValidDiscountCode(normalizedCode)) {
    discountError.value = 'El código debe tener entre 3 y 50 caracteres y usar solo letras, números, guion o guion bajo.'
    discountInput.value?.focus()
    return
  }

  discountLoading.value = true
  discountError.value = ''
  const validationCartKey = currentCartReservationKey.value
  const validationSubtotal = cart.total

  try {
    const { data } = await descuentosApi.validar({ code: normalizedCode, subtotal_clp: validationSubtotal })
    if (currentCartReservationKey.value !== validationCartKey || cart.total !== validationSubtotal) {
      discountError.value = 'Tu carrito cambió. Vuelve a aplicar el cupón.'
      return
    }
    appliedDiscount.value = data
    discountCode.value = data.code
    if (isDiscountErrorMessage(checkoutError.value)) checkoutError.value = ''
    if (cart.view === 'checkout') {
      await calculateShipping()
    }
  } catch (error) {
    appliedDiscount.value = null
    discountError.value = apiErrorMessage(error, 'No pudimos aplicar ese código.')
  } finally {
    discountLoading.value = false
    if (discountError.value && cart.open && cart.view === 'checkout') {
      await nextTick()
      discountInput.value?.focus()
    }
  }
}

function clearDiscountCode() {
  appliedDiscount.value = null
  discountCode.value = ''
  discountError.value = ''
  checkoutError.value = ''
  nextTick(() => discountInput.value?.focus())
  if (cart.view === 'checkout') {
    void calculateShipping()
  }
}

async function calculateShipping() {
  if (checkoutOk.value) return
  if (deliveryMode.value !== 'delivery') {
    shippingQuote.value = null
    shippingError.value = ''
    return
  }

  resetShippingErrors()
  const shippingPayload = buildShippingPayload(shippingForm)
  const shippingValidation = validateShippingAddress(shippingPayload)
  if (shippingValidation.errors.length) {
    shippingErrors.region = shippingValidation.errors.find(msg => msg.startsWith('Región')) || ''
    shippingErrors.city = shippingValidation.errors.find(msg => msg.startsWith('Ciudad')) || ''
    shippingErrors.direccion = shippingValidation.errors.find(msg => msg.startsWith('Dirección')) || ''
    shippingError.value = shippingValidation.errors[0]
    return
  }

  shippingLoading.value = true
  shippingError.value = ''
  try {
    const { data } = await pedidosApi.quoteShipping({
      ciudad: shippingValidation.normalized.ciudad,
      direccion: shippingValidation.normalized.direccion,
      subtotal_clp: discountedSubtotal.value,
    })
    shippingQuote.value = data
  } catch (err) {
    shippingQuote.value = null
    shippingError.value = err.response?.data?.error || 'No se pudo calcular el envío.'
  } finally {
    shippingLoading.value = false
  }
}

async function handleCheckout() {
  if(!operations.value.accepting_orders || previewMode){checkoutError.value=operations.value.pause_message;return}
  if (submitting.value || discountLoading.value) return
  if (discountCode.value.trim() && !appliedDiscount.value) {
    discountError.value = 'Tienes un cupón pendiente de aplicar.'
    await nextTick()
    discountInput.value?.focus()
    return
  }
  let paymentTab = null
  let flowOpened = false
  checkoutError.value = ''
  checkoutOk.value = null
  proofFile.value = null
  proofUploadedUrl.value = ''
  submitting.value = true

  try {
    resetProfileErrors()
    resetShippingErrors()

    const profilePayload = buildApiCustomerPayload({
      ...profileForm,
      email: customerAuth.user?.email || guestEmail.value,
    })
    const profileValidation = validateCustomerProfile(profilePayload, {
      requirePassword: false,
      requireAddress: false,
    })
    if (profileValidation.errors.length) {
      profileErrors.nombre = profileValidation.errors.find(msg => msg.startsWith('Nombre')) || ''
      profileErrors.rut = profileValidation.errors.find(msg => msg.startsWith('RUT')) || ''
      profileErrors.telefono = profileValidation.errors.find(msg => msg.startsWith('Teléfono')) || ''
      profileErrors.direccion = profileValidation.errors.find(msg => msg.startsWith('Dirección')) || ''
      profileErrors.ciudad = profileValidation.errors.find(msg => msg.startsWith('Ciudad')) || ''
      profileErrors.region = profileValidation.errors.find(msg => msg.startsWith('Región')) || ''
      checkoutError.value = profileValidation.errors[0]
      return
    }

    const shippingPayload = buildShippingPayload(shippingForm)
    const shippingValidation = deliveryMode.value === 'delivery'
      ? validateShippingAddress(shippingPayload)
      : { errors: [], normalized: { region: '', ciudad: '', direccion: '', referencia: '' } }
    if (shippingValidation.errors.length) {
      shippingErrors.region = shippingValidation.errors.find(msg => msg.startsWith('Región')) || ''
      shippingErrors.city = shippingValidation.errors.find(msg => msg.startsWith('Ciudad')) || ''
      shippingErrors.direccion = shippingValidation.errors.find(msg => msg.startsWith('Dirección')) || ''
      checkoutError.value = shippingValidation.errors[0]
      return
    }

    if (paymentMethod.value === 'flow') paymentTab = reserveFlowTab()

    if (deliveryMode.value === 'delivery' && !shippingQuote.value) {
      await calculateShipping()
      if (!shippingQuote.value) {
        checkoutError.value = shippingError.value || 'No pudimos calcular el envío para este pedido.'
        return
      }
    }
    if (paymentMethod.value === 'bank_transfer' && !isTransferReady.value) {
      checkoutError.value = transferConfigWarning.value
      return
    }
    if (!customerAuth.isAuthenticated) {
      const { data } = await checkoutSessionApi.crear(profileValidation.normalized)
      sessionStorage.setItem('bs_checkout_token', data.token)
    }
    if (!reservationInfo.value) {
      await syncCheckoutReservation()
    }
    if (!reservationInfo.value) {
      checkoutError.value = reservationError.value || 'Tu reserva ya no está activa. Intenta nuevamente.'
      return
    }

    const profileUpdated = !customerAuth.isAuthenticated || await customerAuth.updateProfile({
      ...profileValidation.normalized,
      skip_address_validation: true,
    })
    if (!profileUpdated) {
      checkoutError.value = customerAuth.error || 'No se pudo actualizar tu perfil antes de comprar.'
      return
    }

    const { data: pedido } = await pedidosApi.crearCliente({
      items: cart.items.map(item => ({
        producto_id: item.id,
        cantidad: item.cantidad,
        tono_seleccionado: item.tono_seleccionado || null,
      })),
      notas: checkoutNotas.value || null,
      metodo_pago: paymentMethod.value,
      delivery_mode: deliveryMode.value,
      discount_code: appliedDiscount.value?.code || null,
      region_envio: shippingValidation.normalized.region,
      ciudad_envio: shippingValidation.normalized.ciudad,
      direccion_envio: shippingValidation.normalized.direccion,
      referencia_envio: shippingValidation.normalized.referencia || null,
    })

    checkoutOk.value = pedido
    sessionStorage.setItem(`bs_order_${pedido.id}`, pedido.access_token)
    sessionStorage.setItem('bs_last_order', JSON.stringify({ id: pedido.id, codigo: pedido.codigo, url: pedido.access_url }))
    lastOrder.value = { id: pedido.id, codigo: pedido.codigo }
    reservationInfo.value = null
    reservationCartKey.value = ''
    cart.vaciar()
    checkoutNotas.value = ''
    ui.success(pedido.metodo_pago === 'flow' ? `Tu pedido ${pedido.codigo} fue creado. Continúa con Flow.` : `Tu pedido ${pedido.codigo} fue creado. Ahora transfiere y sube tu comprobante.`)
    if (pedido.metodo_pago === 'flow' && paymentTab) {
      const { data } = await checkoutSessionApi.pagarFlow(pedido.id, pedido.access_token)
      flowOpened = navigateFlowTab(paymentTab, data.url)
      if (flowOpened) paymentTab = null
    }
  } catch (err) {
    const message = apiErrorMessage(err, 'No se pudo crear el pedido.')
    if (isDiscountErrorMessage(message)) {
      appliedDiscount.value = null
      discountError.value = message
      checkoutError.value = 'Revisa el código de descuento antes de continuar.'
    } else {
      checkoutError.value = message
    }
    ui.error(checkoutError.value)
  } finally {
    closeFlowTab(paymentTab)
    submitting.value = false
    if (checkoutOk.value?.metodo_pago === 'flow') {
      cart.open = false
      router.push({ name: 'order-access', params: { id: checkoutOk.value.id }, query: { flow: flowOpened ? 'opened' : 'pending' } })
    }
  }
}

function normalizeDiscountInput(value) {
  return String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
}

function isValidDiscountCode(value) {
  return /^[A-Z0-9_-]{3,50}$/.test(value)
}

function apiErrorMessage(error, fallback) {
  return error?.response?.data?.error || fallback
}

function isDiscountErrorMessage(message) {
  return /c[oó]digo|cup[oó]n|descuento|subtotal m[ií]nimo|vigencia|venci[oó]|usos|promoci[oó]n/i.test(String(message || ''))
}

function handleProofSelected(event) {
  proofUploadedUrl.value = ''
  checkoutError.value = ''
  const file = event.target.files?.[0] || null
  proofFile.value = null

  if (!file) return

  const fileType = String(file.type || '').toLowerCase()
  const fileExtension = String(file.name || '').split('.').pop()?.toLowerCase() || ''
  if (!ALLOWED_PROOF_TYPES.has(fileType) && !ALLOWED_PROOF_EXTENSIONS.has(fileExtension)) {
    checkoutError.value = 'El comprobante debe ser una imagen JPG, PNG, WebP, HEIC, BMP o TIFF. No se permiten videos, GIF ni PDF.'
    ui.error(checkoutError.value)
    event.target.value = ''
    return
  }

  if (file.size > MAX_PROOF_FILE_BYTES) {
    checkoutError.value = 'El comprobante no puede pesar más de 5 MB.'
    ui.error(checkoutError.value)
    event.target.value = ''
    return
  }

  proofFile.value = file
}

async function uploadProof() {
  if (!checkoutOk.value || !proofFile.value) return

  proofUploading.value = true
  checkoutError.value = ''
  try {
    const { data } = await pedidosApi.subirComprobante({
      pedidoId: checkoutOk.value.id,
      file: proofFile.value,
      email: null,
      codigo: checkoutOk.value.codigo,
      token: checkoutOk.value.access_token || customerAuth.token,
    })
    proofUploadedUrl.value = data.comprobante_url
    ui.success('Comprobante subido correctamente.')
    proofSuccessModalOpen.value = true
  } catch (err) {
    checkoutError.value = err.response?.data?.error || 'No se pudo subir el comprobante.'
    ui.error(checkoutError.value)
  } finally {
    proofUploading.value = false
  }
}

async function copyAllTransferData() {
  if (!checkoutOk.value || !paymentConfig.value?.transfer) return

  const transfer = paymentConfig.value.transfer
  const payload = [
    `Pedido: ${checkoutOk.value.codigo}`,
    `Banco: ${transfer.bank_name || 'Por definir'}`,
    `Tipo: ${transfer.account_type || 'Por definir'}`,
    `Número: ${transfer.account_number || 'Por definir'}`,
    `Titular: ${transfer.account_holder || 'Bloomskin'}`,
    `RUT: ${transfer.account_rut || 'Por definir'}`,
    `Email: ${transfer.transfer_email || 'Por definir'}`,
    `Asunto/Referencia: ${checkoutOk.value.codigo}`,
    `Monto: ${fmt(checkoutOk.value.total_clp)}`,
  ].join('\n')

  try {
    await navigator.clipboard.writeText(payload)
    ui.success('Datos completos de transferencia copiados.')
  } catch {
    ui.error('No se pudieron copiar todos los datos.')
  }
}
function goToOrdersFromProofModal() {
  proofSuccessModalOpen.value = false
  cart.open = false
  if (customerAuth.isAuthenticated) router.push({ name: 'customer-account', hash: '#mis-pedidos' })
  else router.push({ name: 'order-access', params: { id: checkoutOk.value.id } })
}

onBeforeUnmount(() => {
  if (timerInterval) window.clearInterval(timerInterval)
  if (shippingDebounce) clearTimeout(shippingDebounce)
  if (reservationSyncDebounce) clearTimeout(reservationSyncDebounce)
})
</script>

<style scoped>
.drawer-title.drawer-title--christmas{display:flex;align-items:center;gap:10px}.drawer-season-icon{color:#315b47;flex-shrink:0}
.shipping-estimator { margin-bottom: 18px; }
.shipping-estimator summary { display: flex; align-items: center; gap: 9px; cursor: pointer; min-height: 48px; padding: 10px 12px; border: 1px solid #dfb0c0; border-radius: 8px; background: #fff; color: var(--cart-action); font-size: 13px; font-weight: 600; list-style: none; }
.shipping-estimator summary::-webkit-details-marker { display: none; }
.shipping-estimator summary svg { flex-shrink: 0; }
.shipping-estimator summary span { flex: 1; }
.shipping-estimator[open] .shipping-chevron { transform: rotate(180deg); }
.shipping-estimator .form-grid { margin: 16px 0; }
.payment-options { display: grid; gap: 12px; margin: 16px 0; }
.payment-options label { display: flex; align-items: center; gap: 12px; min-height: 44px; font-size: 15px; }
.payment-options input { width: 20px; height: 20px; accent-color: var(--rose-dark); }
.drawer-overlay {
  --cart-action: #9b365c;
  position: fixed;
  inset: 0;
  background: rgba(42, 24, 32, 0.38);
  z-index: 300;
  display: flex;
  justify-content: flex-end;
}

.drawer {
  width: 100%;
  max-width: 500px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #fffefe, #fff6f8);
  box-shadow: -12px 0 36px rgba(98, 45, 64, 0.12);
}

.drawer-header {
  padding: 22px 24px 16px;
  border-bottom: 1px solid #edd8df;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.drawer-eyebrow {
  font-size: 10px;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--rose);
  font-weight: 600;
}

.drawer-title {
  margin-top: 6px;
  font-family: 'Cormorant Garamond', serif;
  font-size: 28px;
  line-height: 1;
  color: var(--dark);
}

.drawer-close {
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 20px;
  border-radius: 8px;
}

.drawer-steps {
  display: flex;
  gap: 10px;
  padding: 14px 24px 0;
}

.step-chip {
  min-height: 44px;
  border: 1px solid #ead7dd;
  border-radius: 999px;
  padding: 10px 14px;
  background: #fff;
  color: var(--text-muted);
  font-size: 13px;
  letter-spacing: 0;
}

.step-chip.active {
  background: var(--rose-dark);
  border-color: var(--rose-dark);
  color: #fff;
}

.step-chip.locked {
  opacity: 0.85;
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 24px 24px;
  display: grid;
  gap: 18px;
}

.drawer-empty {
  flex: 1;
  display: grid;
  align-content: center;
  place-items: center;
  text-align: center;
  gap: 12px;
  padding: 24px;
  color: var(--text-muted);
}

.cart-list,
.checkout-body {
  display: grid;
  gap: 16px;
}

.cart-item {
  display: grid;
  grid-template-columns: 72px 1fr auto;
  gap: 14px;
  padding: 16px;
  border-radius: 22px;
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(191, 84, 122, 0.08);
}
.cart-item-main { min-width: 0; overflow-wrap: anywhere; }

.cart-item-img {
  width: 72px;
  height: 72px;
  border-radius: 18px;
  overflow: hidden;
}

.cart-photo {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cart-item-brand {
  font-size: 10px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--rose);
  font-weight: 600;
}

.cart-item-name {
  margin-top: 4px;
  color: var(--dark);
  line-height: 1.35;
}

.cart-item-tone {
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-muted);
}

.cart-item-price {
  margin-top: 8px;
  color: var(--rose-dark);
  font-weight: 700;
}

.cart-item-side {
  display: grid;
  gap: 12px;
  align-content: space-between;
  justify-items: end;
}

.remove-btn,
.text-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  padding: 9px 12px;
  border: 1px solid #dfb0c0;
  border-radius: 8px;
  background: #fff;
  color: var(--cart-action);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.4;
}
.text-btn svg,.remove-btn svg { flex-shrink: 0; }
.text-btn:hover:not(:disabled),.remove-btn:hover { background: #fff0f5; border-color: var(--cart-action); }
.text-btn:disabled { opacity: .6; cursor: not-allowed; }

.qty-control {
  display: grid;
  grid-template-columns: repeat(3, 44px);
  align-items: center;
  border: 1px solid #ead7dd;
  border-radius: 999px;
  overflow: hidden;
  background: #fff;
}

.qty-control button {
  border: none;
  background: #fff;
  color: var(--rose-dark);
  height: 44px;
  display: grid;
  place-items: center;
}
.qty-control button:hover:not(:disabled) { background: #fff0f5; }
.qty-control button:disabled { color: #a9949f; cursor: not-allowed; }
.qty-control:focus-within { outline: 2px solid var(--cart-action); outline-offset: 3px; }

.qty-control span {
  text-align: center;
  font-size: 12px;
  font-weight: 600;
}

.summary-card,
.checkout-panel {
  border: 1px solid #ead7dd;
  background: rgba(255, 255, 255, 0.88);
  border-radius: 24px;
  padding: 18px;
  display: grid;
  gap: 12px;
}

.summary-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: var(--dark);
  font-size: 13px;
}

.summary-row.muted {
  color: var(--text-muted);
}

.summary-row.total,
.summary-banner strong {
  color: var(--rose-dark);
}

.summary-save {
  color: #54936c;
}

.summary-banner {
  display: grid;
  gap: 6px;
  padding: 14px;
  border-radius: 18px;
  background: linear-gradient(135deg, #fff7f9, #f8eef2);
  font-size: 12px;
  color: var(--text-muted);
}

.primary-btn,
.ghost-btn {
  border-radius: 999px;
  padding: 14px 16px;
  min-height: 48px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0;
  line-height: 1.4;
  text-align: center;
}

.primary-btn {
  border: none;
  background: var(--cart-action);
  color: #fff;
}

.primary-btn:disabled {
  opacity: .58;
  cursor: not-allowed;
  filter: grayscale(.08);
}

.ghost-btn {
  border: 1px solid #ead7dd;
  background: #fff;
  color: var(--dark-mid);
}

.whatsapp-btn {
  text-align: center;
}

.panel-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: center;
}

.panel-copy {
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.7;
}

.delivery-mode-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
}

.delivery-mode-card {
  width: 100%;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px;
  align-items: center;
  text-align: left;
  padding: 14px 15px;
  border: 1px solid rgba(191, 84, 122, .16);
  border-radius: 18px;
  background: linear-gradient(135deg, #fff, #fff8fb);
  color: var(--dark);
  box-shadow: 0 12px 28px rgba(139, 63, 85, .06);
  transition: border-color .2s ease, background .2s ease, box-shadow .2s ease, transform .2s ease;
}

.delivery-mode-card:hover {
  transform: translateY(-1px);
  border-color: rgba(191, 84, 122, .32);
  box-shadow: 0 16px 34px rgba(139, 63, 85, .09);
}

.delivery-mode-card.active {
  border-color: rgba(191, 84, 122, .58);
  background: linear-gradient(135deg, #fff4f8, #fceaf1);
}

.delivery-radio {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1.5px solid #e3c3ce;
  background: #fff;
  box-shadow: inset 0 0 0 4px #fff;
}

.delivery-mode-card.active .delivery-radio {
  border-color: var(--rose-dark);
  background: var(--rose-dark);
}

.delivery-copy {
  display: grid;
  gap: 4px;
}

.delivery-copy strong {
  font-size: 13px;
  color: var(--rose-dark);
}

.delivery-copy small {
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.45;
}

.delivery-mode-card > strong,
.delivery-mode-card > span:not(.delivery-radio):not(.delivery-copy) {
  display: none;
}

.discount-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 160px;
  gap: 10px;
  align-items: center;
}

.coupon-label { display: flex; align-items: center; gap: 9px; font-size: 14px; font-weight: 600; color: var(--dark); }
.discount-row input { width: 100%; min-width: 0; min-height: 48px; padding: 12px; border: 1px solid #d8b0c0; border-radius: 8px; background: #fff; color: var(--dark); font: inherit; font-size: 16px; line-height: 1.4; }
.discount-row input::placeholder { color: #866476; opacity: 1; }
.discount-row input[aria-invalid="true"] { border-color: #a52b4d; }
.coupon-apply { display: inline-flex; justify-content: center; align-items: center; gap: 8px; width: 100%; min-height: 48px; padding: 12px 16px; border: 1px solid var(--cart-action); border-radius: 8px; background: var(--cart-action); color: #fff; font-size: 14px; font-weight: 600; letter-spacing: 0; line-height: 1.4; white-space: nowrap; }
.coupon-apply svg { flex: 0 0 18px; }
.coupon-apply:hover:not(:disabled) { background: #7c2748; border-color: #7c2748; }
.coupon-apply:disabled { cursor: not-allowed; }
.coupon-apply.is-applied { background: #edf7f0; border-color: #a7cbb3; color: #276441; }
.discount-clear { min-width: 144px; justify-self: start; }
.coupon-status:empty { display: none; }
.coupon-success { display: flex; gap: 10px; align-items: flex-start; padding: 12px; border: 1px solid #bbd9c5; border-radius: 8px; background: #f0f8f3; color: #276441; font-size: 13px; line-height: 1.5; }
.coupon-success svg { flex: 0 0 20px; margin-top: 1px; }
.coupon-success div { min-width: 0; display: grid; gap: 3px; overflow-wrap: anywhere; }
.coupon-success strong { font-weight: 600; }
.coupon-pending,.coupon-error { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; line-height: 1.5; }
.coupon-pending { color: #79510e; }
.coupon-error { color: #a52b4d; }
.coupon-pending svg,.coupon-error svg { flex-shrink: 0; margin-top: 2px; }
.drawer button:focus-visible,.discount-row input:focus-visible { outline: 2px solid var(--cart-action); outline-offset: 3px; }
.action-spin { animation: cart-action-spin 1s linear infinite; }
@keyframes cart-action-spin { to { transform: rotate(360deg); } }
@media (max-width:400px) { .discount-row { grid-template-columns: 1fr; } .coupon-apply { width: 100%; } }
@media (prefers-reduced-motion:reduce) { .action-spin { animation: none; } }

.panel-ok {
  color: #4a8a63;
  font-size: 12px;
}

.panel-error,
.field-error {
  color: #b54768;
  font-size: 12px;
}

.form-grid {
  display: grid;
  gap: 10px;
  grid-template-columns: 1fr 1fr;
}

.field-block {
  display: grid;
  gap: 6px;
}

.field-block span {
  font-size: 12px;
  color: var(--dark-mid);
}

.full-span {
  grid-column: 1 / -1;
}

.form-grid input,
.form-grid textarea,
.form-grid select,
.proof-input {
  width: 100%;
  border: 1px solid #ead7dd;
  border-radius: 14px;
  background: #fff;
  padding: 12px 13px;
  font-size: 13px;
  outline: none;
}

.form-grid textarea {
  resize: vertical;
  font-family: inherit;
  min-height: 84px;
}

.login-panel strong,
.success-panel strong {
  font-size: 16px;
  color: var(--dark);
}

.login-panel p,
.success-panel p {
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.7;
}

.login-actions {
  display: grid;
  gap: 10px;
}

.transfer-grid {
  display: grid;
  grid-template-columns: 86px 1fr;
  gap: 10px 12px;
  font-size: 13px;
}

.transfer-grid span {
  color: var(--text-muted);
}

.transfer-grid strong {
  color: var(--dark);
  word-break: break-word;
}

.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.28s ease;
}

.drawer-enter-active .drawer,
.drawer-leave-active .drawer {
  transition: transform 0.28s ease;
}

.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}

.drawer-enter-from .drawer,
.drawer-leave-to .drawer {
  transform: translateX(100%);
}

.proof-modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(42, 24, 32, 0.48);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  z-index: 320;
}

.proof-modal {
  width: min(460px, 100%);
  border-radius: 28px;
  background: linear-gradient(180deg, #fffefe, #fff6f8);
  border: 1px solid rgba(191, 84, 122, 0.14);
  box-shadow: 0 24px 60px rgba(98, 45, 64, 0.16);
  padding: 28px 24px;
  display: grid;
  gap: 14px;
  text-align: center;
}

.proof-modal-tag {
  justify-self: center;
  border-radius: 999px;
  padding: 7px 12px;
  background: rgba(191, 84, 122, 0.1);
  color: var(--rose-dark);
  font-size: 10px;
  letter-spacing: .14em;
  text-transform: uppercase;
}

.proof-modal h3 {
  font-family: 'Cormorant Garamond', serif;
  font-size: 34px;
  line-height: 1;
  color: var(--dark);
}

.proof-modal p {
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.8;
}

@media (max-width: 640px) {
  .drawer-overlay {
    align-items: stretch;
  }

  .drawer {
    max-width: none;
    width: 100vw;
    height: 100dvh;
  }

  .drawer-header,
  .drawer-body {
    padding-left: 16px;
    padding-right: 16px;
  }

  .drawer-header {
    padding-top: 18px;
    padding-bottom: 14px;
  }

  .drawer-title {
    font-size: 24px;
  }

  .drawer-close {
    width: 44px;
    height: 44px;
    display: grid;
    place-items: center;
  }

  .drawer-steps {
    padding: 12px 16px 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .step-chip {
    width: 100%;
    text-align: center;
    padding: 10px 8px;
    letter-spacing: 0.05em;
  }

  .cart-item {
    grid-template-columns: 64px minmax(0, 1fr);
    gap: 12px;
    padding: 14px;
  }

  .cart-item-name,
  .cart-item-tone {
    overflow-wrap: anywhere;
  }

  .cart-item-side {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: row-reverse;
    align-items: center;
    justify-content: space-between;
  }

  .remove-btn {
    justify-self: flex-end;
  }

  .qty-control {
    justify-self: flex-start;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .summary-card,
  .checkout-panel {
    padding: 16px;
    border-radius: 20px;
  }

  .reservation-panel strong,
  .success-panel strong {
    line-height: 1.35;
  }

  .panel-head,
  .summary-row,
  .login-actions {
    grid-template-columns: 1fr;
  }

  .panel-head,
  .summary-row {
    align-items: flex-start;
    flex-direction: column;
  }

  .transfer-grid {
    grid-template-columns: 1fr;
    gap: 4px;
  }

  .transfer-grid strong {
    margin-bottom: 8px;
  }

  .primary-btn,
  .ghost-btn {
    width: 100%;
    min-height: 46px;
    text-align: center;
  }

  .proof-modal-backdrop {
    align-items: flex-end;
    padding: 12px;
  }

  .proof-modal {
    border-radius: 24px 24px 0 0;
    padding: 24px 18px;
  }

  .proof-modal h3 {
    font-size: 28px;
  }
}

@media (max-width: 380px) {
  .drawer-header,
  .drawer-body {
    padding-left: 12px;
    padding-right: 12px;
  }

  .drawer-steps {
    padding-left: 12px;
    padding-right: 12px;
    gap: 8px;
  }

  .step-chip {
    font-size: 10px;
  }

  .cart-item {
    grid-template-columns: 56px minmax(0, 1fr);
    border-radius: 18px;
  }

  .cart-item-img {
    width: 56px;
    height: 56px;
    border-radius: 14px;
  }

  .checkout-panel,
  .summary-card {
    padding: 14px;
  }
}
</style>
