const detailLimits = { contenido: 120, textura: 160, paso_rutina: 160, modo_uso: 1800, ingredientes: 3000, precauciones: 1200, ingredientes_completos: 20000 };
function invalid(message) { const error = new Error(message); error.code = 'INVALID_COMMERCE'; error.status = 400; throw error; }
function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(`${label} debe ser un objeto.`);
  return value;
}
function parse(value, fallback = {}) { try { return typeof value === 'string' ? JSON.parse(value) : value || fallback; } catch { return fallback; } }
// OPENJSON retains long INCI text when older admin clients omit the new field.
const detailsUpdateSql=`CASE
  WHEN @details_json IS NULL THEN details_json
  WHEN @has_complete_ingredients=1 THEN @details_json
  WHEN EXISTS(SELECT 1 FROM OPENJSON(COALESCE(details_json,'{}')) WHERE [key]='ingredientes_completos')
    THEN JSON_MODIFY(@details_json,'$.ingredientes_completos',(SELECT [value] FROM OPENJSON(details_json) WHERE [key]='ingredientes_completos'))
  ELSE @details_json END`;
function sanitizeDetails(input = {}) {
  object(input, 'La ficha');
  return Object.fromEntries(Object.entries(detailLimits).filter(([key])=>key!=='ingredientes_completos'||Object.hasOwn(input,key)).map(([key, limit]) => {
    const value = input[key] ?? '';
    if (typeof value !== 'string' || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) invalid(`Revisa el campo ${key} de la ficha (máximo ${limit} caracteres).`);
    return [key, value.trim()];
  }));
}
function optionalMoney(value) {
  if (value === '' || value === null || value === undefined) return null;
  if (!['number', 'string'].includes(typeof value) || !String(value).trim() || !Number.isSafeInteger(Number(value)) || Number(value) < 0 || Number(value) > 100000000) invalid('Los costos deben ser CLP enteros entre 0 y 100.000.000, o quedar vacíos.');
  return Number(value);
}
function sanitizeCosts(input = {}, tones = []) {
  object(input, 'Los costos');
  const variants = object(input.variants ?? {}, 'Los costos por tipo');
  if (Object.keys(variants).some(key => !tones.includes(key))) invalid('Hay costos de un tipo que no pertenece al producto.');
  return { base_clp: optionalMoney(input.base_clp), variants: Object.fromEntries(tones.map(tone => [tone, optionalMoney(variants[tone])])) };
}
function unitCost(product, variant = '') {
  const costs = parse(product.costs_json ?? product.costs);
  const value = variant ? costs.variants?.[variant] ?? costs.base_clp : costs.base_clp;
  return value === null || value === undefined || value === '' ? null : optionalMoney(value);
}
function hydrateCommerce(product, admin = false) {
  const { details_json, costs_json, costs: _privateCosts, ...publicProduct } = product;
  return { ...publicProduct, details: sanitizeDetails(parse(details_json ?? product.details)), ...(admin ? { costs: parse(costs_json, { base_clp: null, variants: {} }) } : {}) };
}
async function ensureCommerceSchema(pool) {
  await pool.request().batch(`
    IF COL_LENGTH('productos','details_json') IS NULL ALTER TABLE productos ADD details_json NVARCHAR(MAX) NULL;
    IF COL_LENGTH('productos','costs_json') IS NULL ALTER TABLE productos ADD costs_json NVARCHAR(MAX) NULL;
    IF OBJECT_ID('dbo.commerce_finance_config','U') IS NULL CREATE TABLE dbo.commerce_finance_config(id INT PRIMARY KEY, config_json NVARCHAR(MAX) NOT NULL);
    IF OBJECT_ID('dbo.order_financials','U') IS NULL CREATE TABLE dbo.order_financials(
      pedido_id INT PRIMARY KEY REFERENCES pedidos(id) ON DELETE CASCADE,
      cost_total_clp BIGINT NULL, missing_costs INT NOT NULL, fee_clp BIGINT NULL,
      items_json NVARCHAR(MAX) NOT NULL, fee_config_json NVARCHAR(MAX) NOT NULL,
      captured_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME());
  `);
}
module.exports = { sanitizeDetails, sanitizeCosts, optionalMoney, unitCost, hydrateCommerce, ensureCommerceSchema, parse, invalid, detailsUpdateSql };
