const defaults = {
  christmas_enabled: false, christmas_ends_at: require('./season').CHRISTMAS_END, christmas_delivery_note: '',
  accepting_orders: true, pause_message: 'Estamos preparando novedades. Vuelve pronto.',
  pickup_enabled: true, pickup_address: 'Oficina Lina 210', pickup_city: 'Antofagasta',
  pickup_hours: 'Retiro previa coordinación', delivery_enabled: true, national_enabled: true,
  national_carrier: 'Blue Express', national_fee: 3990, free_shipping_enabled: true,
  free_shipping_threshold: 49990, low_stock_threshold: 3,
  delivery_estimates: { preparation: null, local: null, national: null }, delivery_note: '', local_delivery_note: '', national_estimate_basis: 'dispatch',
  local_tiers: [{ km: 1.6, fee: 1000 }, { km: 2, fee: 1500 }, { km: 7, fee: 2000 }, { km: 10, fee: 2500 }, { km: 15, fee: 3500 }],
};
function invalid(message) { const error = new Error(message); error.code = 'INVALID_SITE_SETTINGS'; throw error; }
function text(value, fallback, max) { return String(value ?? fallback).trim().slice(0, max); }
function integer(value, fallback, max = 10000000) {
  const number = Number(value ?? fallback);
  if (!Number.isSafeInteger(number) || number < 0 || number > max) invalid('Las tarifas y los mínimos deben ser números enteros positivos o cero.');
  return number;
}
function sanitizeOperations(input = {}) {
  if(!input || typeof input!=='object' || Array.isArray(input)) invalid('La configuración de la tienda debe ser un objeto válido.');
  const result = {};
  for (const key of ['accepting_orders', 'pickup_enabled', 'delivery_enabled', 'national_enabled', 'free_shipping_enabled', 'christmas_enabled']) {
    if (input[key] !== undefined && typeof input[key] !== 'boolean') invalid('Los estados de la tienda deben ser activados o desactivados.');
    result[key] = input[key] ?? defaults[key];
  }
  const seasonEnd = String(input.christmas_ends_at ?? defaults.christmas_ends_at);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|[+-]\d{2}:\d{2})$/.test(seasonEnd) || !Number.isFinite(Date.parse(seasonEnd))) invalid('La fecha de término de Navidad debe incluir una zona horaria válida.');
  result.christmas_ends_at = new Date(seasonEnd).toISOString();
  result.christmas_delivery_note = text(input.christmas_delivery_note, '', 240);
  result.delivery_note = text(input.delivery_note, '', 400);
  result.local_delivery_note = text(input.local_delivery_note, '', 240);
  result.national_estimate_basis=input.national_estimate_basis ?? defaults.national_estimate_basis;
  if(!['dispatch','payment'].includes(result.national_estimate_basis)) invalid('El plazo nacional debe contarse desde el pago confirmado o desde el despacho.');
  const estimates=input.delivery_estimates ?? defaults.delivery_estimates;
  if (!estimates || typeof estimates!=='object' || Array.isArray(estimates)) invalid('Revisa los plazos de entrega.');
  result.delivery_estimates=Object.fromEntries(['preparation','local','national'].map(key=>{
    const range=estimates[key];
    if(range===null || range===undefined || (range.min==='' && range.max===''))return [key,null];
    if(typeof range!=='object' || Array.isArray(range) || [range.min,range.max].some(value=>value===null || value===undefined || value==='' || !['string','number'].includes(typeof value) || !String(value).trim() || !Number.isSafeInteger(Number(value)) || Number(value)<0 || Number(value)>60) || Number(range.min)>Number(range.max)) invalid('Completa mínimo y máximo de cada plazo (0 a 60 días hábiles), o deja ambos vacíos.');
    return [key,{min:Number(range.min),max:Number(range.max)}];
  }));
  for (const [key, max] of [['pickup_address', 200], ['pickup_city', 100], ['pickup_hours', 300], ['pause_message', 400], ['national_carrier', 80]]) {
    result[key] = text(input[key], defaults[key], max);
    if (!result[key]) invalid('Completa la dirección, ciudad, horario, transportista y mensaje de la tienda.');
  }
  for (const key of ['national_fee', 'free_shipping_threshold', 'low_stock_threshold']) result[key] = integer(input[key], defaults[key], key === 'low_stock_threshold' ? 1000 : 10000000);
  if (!result.delivery_enabled && !result.pickup_enabled && result.accepting_orders) invalid('Activa al menos una forma de entrega o pausa las compras.');
  const tiers = input.local_tiers ?? defaults.local_tiers;
  if (!Array.isArray(tiers) || !tiers.length || tiers.length > 10) invalid('Configura entre 1 y 10 tramos de despacho local.');
  result.local_tiers = tiers.map(tier => ({ km: Number(tier.km), fee: integer(tier.fee, 0) })).sort((a, b) => a.km - b.km);
  if (result.local_tiers.some((tier, i) => !Number.isFinite(tier.km) || tier.km <= 0 || tier.km > 500 || (i && tier.km === result.local_tiers[i - 1].km))) invalid('Las distancias deben ser distintas y estar entre 0 y 500 km.');
  return result;
}
function pickupLabel(config) { return `${config.pickup_address}, ${config.pickup_city}`; }
module.exports = { defaults, sanitizeOperations, pickupLabel };
