const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { readCatalogFile, writeCatalogFile, sanitizeProduct } = require('../lib/catalog');
const { getPool, sql } = require('../config/db');
const { requireAdminAuth } = require('../middleware/auth');
const { normalizeVariantMeta } = require('../lib/variants');
const { hydrateProductAttributes, attributeUpdateJson, validateBulkAttributes, mergeProductAttributes } = require('../lib/productAttributes');
const { validatePublication } = require('../lib/productPublication');
const { hydrateCommerce, ensureCommerceSchema, detailsUpdateSql } = require('../lib/productCommerce');
const { sanitizeTikTokUrl, hydrateTikTokUrl } = require('../lib/productTikTok');

const uploadsRoot = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.resolve(__dirname, '../../uploads');
const uploadsDir = path.join(uploadsRoot, 'productos');
fs.mkdirSync(uploadsDir, { recursive: true });

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const productCategories = [
  'Limpiadores',
  'Tónicos',
  'Esencias',
  'Serums',
  'Ampollas',
  'Contorno de Ojos',
  'Hidratantes',
  'Protección Solar',
  'Maquillaje',
  'Extras',
];

function imageOnlyFilter(_req, file, cb) {
  if (!allowedImageTypes.has(file.mimetype)) {
    cb(new Error('Solo se permiten imagenes JPG, PNG o WebP'));
    return;
  }
  cb(null, true);
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safeBase = path.basename(file.originalname, path.extname(file.originalname))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'producto';
    cb(null, `${Date.now()}-${safeBase}${path.extname(file.originalname).toLowerCase() || '.png'}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageOnlyFilter,
});

const scanUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: imageOnlyFilter,
});

function runImageUpload(uploadMiddleware, fieldName) {
  return (req, res, next) => {
    uploadMiddleware.single(fieldName)(req, res, err => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'La imagen es demasiado pesada.' });
      }
      return res.status(400).json({ error: err.message || 'No pudimos procesar la imagen.' });
    });
  };
}

function calcPrecio(usd) {
  return Math.ceil((parseFloat(usd) + 1) * 1000 * 1.19 * 1.3);
}

function normalizeOfferDate(value) {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 10);
}

function normalizeBrandName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

function brandCompareKey(value) {
  return normalizeBrandName(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');
}

async function resolveCanonicalBrand(pool, value) {
  const normalized = normalizeBrandName(value);
  if (!normalized) return '';

  const result = await pool.request().query(`
    SELECT DISTINCT marca
    FROM productos
    WHERE marca IS NOT NULL AND LTRIM(RTRIM(marca)) <> ''
  `);

  const existing = result.recordset.find(row => brandCompareKey(row.marca) === brandCompareKey(normalized));
  return normalizeBrandName(existing?.marca || normalized);
}

function getResponseText(payload) {
  if (typeof payload?.output_text === 'string') return payload.output_text;

  for (const output of payload?.output || []) {
    for (const content of output?.content || []) {
      if (typeof content?.text === 'string') return content.text;
    }
  }

  return '';
}

function cleanScanSuggestion(raw) {
  const category = productCategories.includes(raw?.categoria) ? raw.categoria : 'Extras';
  return {
    marca: normalizeBrandName(raw?.marca).slice(0, 80),
    nombre: normalizeBrandName(raw?.nombre).slice(0, 140),
    categoria: category,
    descripcion: String(raw?.descripcion || '').trim().replace(/\s+/g, ' ').slice(0, 320),
    confidence: Math.max(0, Math.min(1, Number(raw?.confidence || 0))),
  };
}

function openAiScanErrorMessage(data) {
  const code = data?.error?.code;
  const type = data?.error?.type;
  if (code === 'credit_balance_exhausted' || type === 'insufficient_quota') {
    return {
      status: 402,
      message: 'La cuenta de OpenAI no tiene creditos disponibles. Agrega saldo en OpenAI Billing para usar el analisis con foto.',
    };
  }

  if (code === 'invalid_api_key' || type === 'invalid_request_error') {
    return {
      status: 401,
      message: 'La llave de OpenAI no es valida o no tiene permisos para analizar imagenes.',
    };
  }

  return {
    status: 502,
    message: 'No pudimos analizar la imagen del producto en este momento.',
  };
}

function normalizeToneOptions(value) {
  const tones = Array.isArray(value)
    ? value
    : String(value || '')
      .split(/\r?\n|,/)
      .map(entry => String(entry || '').trim());

  return [...new Set(tones.filter(Boolean))].slice(0, 40);
}

function normalizeToneStock(value) {
  if (!value) return {};
  const raw = typeof value === 'string'
    ? (() => {
        try {
          return JSON.parse(value);
        } catch {
          return {};
        }
      })()
    : value;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .map(([key, stock]) => [String(key || '').trim(), Math.max(0, Math.floor(Number(stock || 0)))])
      .filter(([key]) => key)
  );
}

function buildToneStock(product, tones) {
  const provided = normalizeToneStock(product?.tonos_stock || product?.tonos_stock_json);
  const totalStock = Math.max(0, Math.floor(Number(product?.stock || 0)));
  const clean = {};
  for (const tone of tones) {
    clean[tone] = Number.isInteger(provided[tone]) ? provided[tone] : 0;
  }

  const hasProvidedStock = tones.some(tone => Number.isInteger(provided[tone]));
  if (!hasProvidedStock && tones.length) {
    const base = Math.floor(totalStock / tones.length);
    let remainder = totalStock % tones.length;
    for (const tone of tones) {
      clean[tone] = base + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder -= 1;
    }
  }
  return clean;
}

function sumToneStock(toneStock) {
  return Object.values(toneStock || {}).reduce((sum, value) => sum + Math.max(0, Math.floor(Number(value || 0))), 0);
}

function serializeToneOptions(product) {
  const tones = normalizeToneOptions(product?.tonos);
  const usesTones = Boolean(product?.usa_tonos && tones.length);
  const toneStock = usesTones ? buildToneStock(product, tones) : {};
  return {
    usa_tonos: usesTones,
    tonos: tones,
    tonos_json: JSON.stringify(tones),
    tonos_stock: toneStock,
    tonos_stock_json: usesTones ? JSON.stringify(toneStock) : null,
    variant_meta_json: JSON.stringify(normalizeVariantMeta(product.variant_meta, tones)),
    stock: usesTones ? sumToneStock(toneStock) : Math.max(0, Math.floor(Number(product?.stock || 0))),
  };
}

function hydrateProduct(product, admin = false) {
  const tones = normalizeToneOptions(product?.tonos_json ? JSON.parse(product.tonos_json) : product?.tonos);
  const usesTones = Boolean(product?.usa_tonos && tones.length);
  const toneStock = usesTones ? buildToneStock(product, tones) : {};
  return {
    ...hydrateCommerce(product, admin),
    ...hydrateProductAttributes(product),
    tiktok_url: hydrateTikTokUrl(product?.tiktok_url),
    usa_tonos: usesTones,
    tonos: tones,
    tonos_stock: toneStock,
    variant_meta: normalizeVariantMeta(product.variant_meta_json, tones),
    stock: usesTones ? sumToneStock(toneStock) : product.stock,
  };
}

async function ensureProductSchema(pool) {
  await ensureCommerceSchema(pool);
  await pool.request().batch(`
    IF COL_LENGTH('dbo.productos', 'tiktok_url') IS NULL ALTER TABLE dbo.productos ADD tiktok_url NVARCHAR(500) NULL;
    IF COL_LENGTH('productos', 'tipos_piel_json') IS NULL ALTER TABLE productos ADD tipos_piel_json NVARCHAR(MAX) NULL;
    IF COL_LENGTH('productos', 'necesidades_json') IS NULL ALTER TABLE productos ADD necesidades_json NVARCHAR(MAX) NULL;
    IF COL_LENGTH('productos', 'variant_meta_json') IS NULL ALTER TABLE productos ADD variant_meta_json NVARCHAR(MAX) NULL;
    IF COL_LENGTH('productos', 'usa_tonos') IS NULL
    BEGIN
      ALTER TABLE productos
      ADD usa_tonos BIT NOT NULL
        CONSTRAINT DF_productos_usa_tonos DEFAULT 0;
    END;

    IF COL_LENGTH('productos', 'tonos_json') IS NULL
    BEGIN
      ALTER TABLE productos
      ADD tonos_json NVARCHAR(MAX) NULL;
    END;

    IF COL_LENGTH('productos', 'tonos_stock_json') IS NULL
    BEGIN
      ALTER TABLE productos
      ADD tonos_stock_json NVARCHAR(MAX) NULL;
    END;
  `);
}

router.get('/', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureProductSchema(pool);
    const result = await pool.request().query(`
      SELECT id, marca, nombre, descripcion, categoria, precio_clp, precio_oferta_clp,
             oferta_hasta, stock, badge, estrellas, resenas, img_clase, imagen_url, tiktok_url, publication_status,
             usa_tonos, tonos_json, tonos_stock_json, variant_meta_json, tipos_piel_json, necesidades_json, details_json
      FROM productos
      WHERE activo = 1 AND publication_status = 'published'
      ORDER BY creado_en DESC
    `);
    res.json(result.recordset.map(product => hydrateProduct(product)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
});

router.get('/admin', requireAdminAuth, async (req, res) => {
  try {
    const pool = await getPool();
    await ensureProductSchema(pool);
    const result = await pool.request().query('SELECT * FROM productos ORDER BY creado_en DESC');
    res.json(result.recordset.map(product => hydrateProduct(product, true)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
});

router.get('/catalogo-json', requireAdminAuth, async (req, res) => {
  try {
    res.json({ products: readCatalogFile() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'No se pudo leer el catalogo JSON' });
  }
});

router.post('/upload-image', requireAdminAuth, runImageUpload(upload, 'image'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Debes adjuntar una imagen' });
  }

  res.status(201).json({
    ok: true,
    image_url: `/uploads/productos/${req.file.filename}`,
    filename: req.file.filename,
  });
});

router.post('/scan-image', requireAdminAuth, runImageUpload(scanUpload, 'image'), async (req, res) => {
  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({ error: 'Falta configurar OPENAI_API_KEY en el backend para analizar productos con foto.' });
  }

  if (!req.file) {
    return res.status(400).json({ error: 'Debes adjuntar una imagen JPG, PNG o WebP' });
  }

  try {
    const imageUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_PRODUCT_VISION_MODEL || 'gpt-4o-mini',
        input: [{
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: [
                'Analiza la foto de este producto de skincare, k-beauty o maquillaje para Bloomskin Chile.',
                'Devuelve solo datos probables y editables para completar un formulario admin.',
                `La categoria debe ser exactamente una de estas: ${productCategories.join(', ')}.`,
                'No inventes precio, stock, promociones, ingredientes ni beneficios medicos.',
                'La descripcion debe ser breve, comercial, natural y en espanol de Chile.',
              ].join(' '),
            },
            { type: 'input_image', image_url: imageUrl },
          ],
        }],
        text: {
          format: {
            type: 'json_schema',
            name: 'product_scan',
            strict: true,
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                marca: { type: 'string' },
                nombre: { type: 'string' },
                categoria: { type: 'string', enum: productCategories },
                descripcion: { type: 'string' },
                confidence: { type: 'number', minimum: 0, maximum: 1 },
              },
              required: ['marca', 'nombre', 'categoria', 'descripcion', 'confidence'],
            },
          },
        },
      }),
    });
    clearTimeout(timeout);

    const data = await response.json();
    if (!response.ok) {
      console.error('OpenAI product scan error:', data);
      const friendlyError = openAiScanErrorMessage(data);
      return res.status(friendlyError.status).json({ error: friendlyError.message });
    }

    const rawText = getResponseText(data);
    const suggestion = cleanScanSuggestion(JSON.parse(rawText));
    if (!suggestion.marca && !suggestion.nombre) {
      return res.status(422).json({ error: 'La foto no muestra suficiente informacion para completar el producto.' });
    }

    res.json({ ok: true, suggestion });
  } catch (err) {
    console.error(err);
    if (err.name === 'AbortError') {
      return res.status(504).json({ error: 'El analisis de la foto tardo demasiado. Intenta con una imagen mas liviana o prueba nuevamente.' });
    }
    res.status(500).json({ error: 'No pudimos leer la imagen del producto.' });
  }
});

router.put('/catalogo-json', requireAdminAuth, async (req, res) => {
  const products = Array.isArray(req.body?.products) ? req.body.products : null;
  if (!products) {
    return res.status(400).json({ error: 'products debe ser un arreglo JSON' });
  }

  try {
    const sanitized = products.map((product, index) => sanitizeProduct(product, index));
    writeCatalogFile(sanitized);
    res.json({ ok: true, total: sanitized.length });
  } catch (err) {
    console.error(err);
    if (err.code === 'INVALID_TIKTOK') return res.status(400).json({ error: err.message, code: err.code });
    res.status(['INVALID_ATTRIBUTE','INVALID_COMMERCE'].includes(err.code) ? 400 : 500).json({ error: ['INVALID_ATTRIBUTE','INVALID_COMMERCE'].includes(err.code) ? err.message : 'No se pudo guardar el catalogo JSON' });
  }
});

router.post('/catalogo-json/import', requireAdminAuth, async (req, res) => {
  let transaction;
  try {
    const products = Array.isArray(req.body?.products) ? req.body.products : readCatalogFile();
    const sanitized = products.map((product, index) => sanitizeProduct(product, index));
    const pool = await getPool();
    await ensureProductSchema(pool);
    transaction = new sql.Transaction(pool);
    await transaction.begin();
    await new sql.Request(transaction).query("IF OBJECT_ID('product_reviews', 'U') IS NOT NULL DELETE FROM product_reviews; DELETE FROM pedido_items; DELETE FROM pedidos; DELETE FROM productos; DBCC CHECKIDENT ('productos', RESEED, 0);");

    for (const [index, product] of sanitized.entries()) {
      await insertProduct(new sql.Request(transaction), product, index);
    }

    await transaction.commit();
    res.json({ ok: true, total: sanitized.length });
  } catch (err) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch (_) {
        // ignore rollback errors
      }
    }
    console.error(err);
    if (err.code === 'INVALID_TIKTOK') return res.status(400).json({ error: err.message, code: err.code });
    res.status(['INVALID_ATTRIBUTE','INVALID_COMMERCE'].includes(err.code) ? 400 : 500).json({ error: ['INVALID_ATTRIBUTE','INVALID_COMMERCE'].includes(err.code) ? err.message : 'No se pudo importar el catalogo JSON a la base' });
  }
});

router.post('/', requireAdminAuth, async (req, res) => {
  try {validatePublication(req.body);} catch(error){return res.status(400).json({error:error.message});}
  const { marca, nombre, precio_clp } = req.body;

  if (!nombre || (req.body.publication_status !== 'draft' && (!marca || !precio_clp))) {
    return res.status(400).json({ error: 'Marca, nombre y precio_clp son obligatorios' });
  }

  try {
    sanitizeTikTokUrl(req.body.tiktok_url);
    const pool = await getPool();
    await ensureProductSchema(pool);
    const product = sanitizeProduct({
      ...req.body,
      marca: await resolveCanonicalBrand(pool, req.body.marca),
      precio_usd: req.body.precio_usd || 0,
      precio_clp: req.body.precio_clp,
      oferta_hasta: normalizeOfferDate(req.body.oferta_hasta),
      publication_status: req.body.publication_status === 'draft' ? 'draft' : 'published',
    });
    product.marca = product.marca || '';

    const result = await insertProduct(pool.request(), product);
    res.status(201).json(hydrateProduct(result.recordset[0], true));
  } catch (err) {
    console.error(err);
    if (err.code === 'INVALID_TIKTOK') return res.status(400).json({ error: err.message, code: err.code });
    res.status(['INVALID_VARIANT', 'INVALID_ATTRIBUTE', 'INVALID_COMMERCE'].includes(err.code) ? 400 : 500).json({ error: ['INVALID_VARIANT', 'INVALID_ATTRIBUTE', 'INVALID_COMMERCE'].includes(err.code) ? err.message : 'Error al crear producto' });
  }
});

router.put('/:id', requireAdminAuth, async (req, res) => {
  try {validatePublication(req.body);} catch(error){return res.status(400).json({error:error.message});}
  try {
    sanitizeTikTokUrl(req.body.tiktok_url);
    const pool = await getPool();
    await ensureProductSchema(pool);
    const product = sanitizeProduct({
      ...req.body,
      marca: await resolveCanonicalBrand(pool, req.body.marca),
      precio_usd: req.body.precio_usd || 0,
      precio_clp: req.body.precio_clp,
      oferta_hasta: normalizeOfferDate(req.body.oferta_hasta),
    });
    const toneConfig = serializeToneOptions(product);

    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('details_json', sql.NVarChar(sql.MAX), Object.hasOwn(req.body,'details') ? JSON.stringify(product.details) : null)
      .input('has_complete_ingredients', sql.Bit, Boolean(req.body.details&&Object.hasOwn(req.body.details,'ingredientes_completos')))
      .input('costs_json', sql.NVarChar(sql.MAX), Object.hasOwn(req.body,'costs') ? JSON.stringify(product.costs) : null)
      .input('marca', sql.NVarChar, product.marca)
      .input('nombre', sql.NVarChar, product.nombre)
      .input('descripcion', sql.NVarChar, product.descripcion)
      .input('categoria', sql.NVarChar, product.categoria)
      .input('precio_usd', sql.Decimal(10, 2), product.precio_usd)
      .input('precio_clp', sql.Int, product.precio_clp)
      .input('precio_oferta_clp', sql.Int, product.precio_oferta_clp)
      .input('oferta_hasta', sql.Date, product.oferta_hasta)
      .input('stock', sql.Int, toneConfig.stock)
      .input('badge', sql.NVarChar, product.badge)
      .input('estrellas', sql.NVarChar, product.estrellas)
      .input('resenas', sql.Int, product.resenas)
      .input('img_clase', sql.NVarChar, product.img_clase)
      .input('imagen_url', sql.NVarChar, product.imagen_url)
      .input('has_tiktok_url', sql.Bit, Object.hasOwn(req.body, 'tiktok_url'))
      .input('tiktok_url', sql.NVarChar(500), product.tiktok_url)
      .input('usa_tonos', sql.Bit, toneConfig.usa_tonos)
      .input('tonos_json', sql.NVarChar(sql.MAX), toneConfig.tonos_json)
      .input('tonos_stock_json', sql.NVarChar(sql.MAX), toneConfig.tonos_stock_json)
      .input('variant_meta_json', sql.NVarChar(sql.MAX), toneConfig.variant_meta_json)
      .input('tipos_piel_json', sql.NVarChar(sql.MAX), attributeUpdateJson(req.body, product, 'tipos_piel'))
      .input('necesidades_json', sql.NVarChar(sql.MAX), attributeUpdateJson(req.body, product, 'necesidades'))
      .input('activo', sql.Bit, req.body.activo !== undefined ? req.body.activo : 1)
      .input('publication_status', sql.NVarChar, req.body.publication_status === 'draft' ? 'draft' : 'published')
      .input('expected_stock', sql.Int, req.body.expected_stock ?? null)
      .input('expected_tones', sql.NVarChar(sql.MAX), req.body.expected_tones_json ?? null)
      .query(`
        UPDATE productos SET
          details_json=${detailsUpdateSql},
          costs_json=COALESCE(@costs_json,costs_json),
          marca=@marca,
          nombre=@nombre,
          descripcion=@descripcion,
          categoria=@categoria,
          precio_usd=@precio_usd,
          precio_clp=@precio_clp,
          precio_oferta_clp=@precio_oferta_clp,
          oferta_hasta=@oferta_hasta,
          stock=@stock,
          badge=@badge,
          estrellas=@estrellas,
          resenas=@resenas,
          img_clase=@img_clase,
          imagen_url=@imagen_url,
          tiktok_url=CASE WHEN @has_tiktok_url=1 THEN @tiktok_url ELSE tiktok_url END,
          usa_tonos=@usa_tonos,
          tonos_json=@tonos_json,
          tonos_stock_json=@tonos_stock_json,
          variant_meta_json=@variant_meta_json,
          tipos_piel_json=COALESCE(@tipos_piel_json, tipos_piel_json),
          necesidades_json=COALESCE(@necesidades_json, necesidades_json),
          activo=@activo,
          publication_status=@publication_status,
          actualizado_en=GETDATE()
        WHERE id=@id AND (@expected_stock IS NULL OR (stock=@expected_stock AND (@expected_tones IS NULL OR ISNULL(tonos_stock_json,'')=@expected_tones)))
          AND ((usa_tonos=@usa_tonos AND ISNULL(tonos_json,'[]')=@tonos_json) OR
            (NOT EXISTS(SELECT 1 FROM checkout_reservation_items WHERE producto_id=@id)
             AND NOT EXISTS(SELECT 1 FROM pedido_items i JOIN pedidos p ON p.id=i.pedido_id WHERE i.producto_id=@id AND p.stock_comprometido=1 AND p.estado<>'cancelled')));
        IF @@ROWCOUNT=0 BEGIN ;THROW 51000,N'El stock cambió o hay pedidos que necesitan los tipos actuales. Actualiza el catálogo antes de editar el inventario o los tipos.',1; END;
        SELECT * FROM productos WHERE id=@id;
      `);

    if (!result.recordset[0]) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    res.json(hydrateProduct(result.recordset[0], true));
  } catch (err) {
    if (err.number===51000 || err.originalError?.info?.number===51000) return res.status(409).json({error:'El stock cambió o hay reservas/pedidos que necesitan los tipos actuales. Recarga el catálogo antes de guardar.'});
    console.error(err);
    if (err.code === 'INVALID_TIKTOK') return res.status(400).json({ error: err.message, code: err.code });
    res.status(['INVALID_VARIANT', 'INVALID_ATTRIBUTE', 'INVALID_COMMERCE'].includes(err.code) ? 400 : 500).json({ error: ['INVALID_VARIANT', 'INVALID_ATTRIBUTE', 'INVALID_COMMERCE'].includes(err.code) ? err.message : 'Error al actualizar producto' });
  }
});

router.patch('/atributos', requireAdminAuth, async (req, res) => {
  let transaction;
  try {
    const { ids, additions } = validateBulkAttributes(req.body);
    const pool = await getPool();
    await ensureProductSchema(pool);
    transaction = new sql.Transaction(pool);
    await transaction.begin();
    const request = new sql.Request(transaction);
    ids.forEach((id, index) => request.input(`id${index}`, sql.Int, id));
    const result = await request.query(`
      SELECT id, tipos_piel_json, necesidades_json FROM productos WITH (UPDLOCK, HOLDLOCK)
      WHERE id IN (${ids.map((_, index) => `@id${index}`).join(', ')})
    `);
    if (result.recordset.length !== ids.length) {
      await transaction.rollback();
      transaction = null;
      return res.status(404).json({ error: 'Uno de los productos ya no existe. Recarga el catálogo.' });
    }
    const products = result.recordset.map(product => ({ id: product.id, ...mergeProductAttributes(product, additions) }));
    for (const product of products) {
      await new sql.Request(transaction)
        .input('id', sql.Int, product.id)
        .input('tipos_piel_json', sql.NVarChar(sql.MAX), JSON.stringify(product.tipos_piel))
        .input('necesidades_json', sql.NVarChar(sql.MAX), JSON.stringify(product.necesidades))
        .query(`UPDATE productos SET tipos_piel_json=@tipos_piel_json, necesidades_json=@necesidades_json,
          actualizado_en=GETDATE() WHERE id=@id`);
    }
    await transaction.commit();
    transaction = null;
    res.json({ products });
  } catch (err) {
    if (transaction) {
      try { await transaction.rollback(); } catch (_) { /* Preserve the original error. */ }
    }
    console.error(err);
    res.status(err.code === 'INVALID_ATTRIBUTE' ? 400 : 500).json({ error: err.code === 'INVALID_ATTRIBUTE' ? err.message : 'No pudimos añadir las etiquetas.' });
  }
});

router.delete('/:id', requireAdminAuth, async (req, res) => {
  try {
    const pool = await getPool();
    await pool.request()
      .input('id', sql.Int, req.params.id)
      .query('UPDATE productos SET activo = 0, actualizado_en = GETDATE() WHERE id = @id');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar producto' });
  }
});

router.patch('/:id/stock', requireAdminAuth, async (req, res) => {
  const { stock } = req.body;
  if (!Number.isSafeInteger(stock) || stock<0 || stock>1000000) {
    return res.status(400).json({ error: 'El stock debe ser un entero entre 0 y 1.000.000.' });
  }

  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .input('stock', sql.Int, stock)
      .input('expected_stock', sql.Int, req.body.expected_stock ?? null)
      .query(`
        UPDATE productos
        SET stock = @stock,
            tonos_stock_json = CASE WHEN usa_tonos = 1 THEN NULL ELSE tonos_stock_json END,
            actualizado_en = GETDATE()
        WHERE id = @id AND usa_tonos=0 AND activo=1 AND (@expected_stock IS NULL OR stock=@expected_stock)
      `);
    if (!result.rowsAffected?.some(count=>count>0)) return res.status(409).json({error:'El stock cambió o el producto requiere un ajuste por tipo. Actualiza el inventario.'});
    res.json({ ok: true, stock });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar stock' });
  }
});

router.get('/utils/calcular-precio', requireAdminAuth, (req, res) => {
  const usd = parseFloat(req.query.usd);
  if (Number.isNaN(usd)) {
    return res.status(400).json({ error: 'usd invalido' });
  }

  const clp = calcPrecio(usd);
  res.json({
    precio_usd: usd,
    precio_clp: clp,
    detalle: {
      base_usd: usd,
      envio_usd: 1,
      subtotal_usd: usd + 1,
      en_clp: (usd + 1) * 1000,
      con_iva: Math.round((usd + 1) * 1000 * 1.19),
      precio_final: clp,
    },
  });
});

router.get('/:id', async (req, res) => {
  try {
    const pool = await getPool();
    await ensureProductSchema(pool);
    const result = await pool.request()
      .input('id', sql.Int, req.params.id)
      .query("SELECT * FROM productos WHERE id = @id AND activo = 1 AND publication_status = 'published'");

    if (!result.recordset[0]) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    res.json(hydrateProduct(result.recordset[0]));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al obtener producto' });
  }
});

async function insertProduct(request, product, index = 0) {
  const toneConfig = serializeToneOptions(product);
  return request
    .input('details_json', sql.NVarChar(sql.MAX), JSON.stringify(product.details || {}))
    .input('costs_json', sql.NVarChar(sql.MAX), JSON.stringify(product.costs || {}))
    .input('marca', sql.NVarChar, product.marca)
    .input('nombre', sql.NVarChar, product.nombre)
    .input('descripcion', sql.NVarChar, product.descripcion)
    .input('categoria', sql.NVarChar, product.categoria)
    .input('precio_usd', sql.Decimal(10, 2), product.precio_usd)
    .input('precio_clp', sql.Int, product.precio_clp)
    .input('precio_oferta_clp', sql.Int, product.precio_oferta_clp)
    .input('oferta_hasta', sql.Date, product.oferta_hasta)
    .input('stock', sql.Int, toneConfig.stock)
    .input('badge', sql.NVarChar, product.badge)
    .input('estrellas', sql.NVarChar, product.estrellas || '*****')
    .input('resenas', sql.Int, product.resenas || 0)
    .input('img_clase', sql.NVarChar, product.img_clase || `p-img-${(index % 8) + 1}`)
    .input('imagen_url', sql.NVarChar, product.imagen_url || null)
    .input('tiktok_url', sql.NVarChar(500), sanitizeTikTokUrl(product.tiktok_url))
    .input('usa_tonos', sql.Bit, toneConfig.usa_tonos)
    .input('tonos_json', sql.NVarChar(sql.MAX), toneConfig.tonos_json)
    .input('tonos_stock_json', sql.NVarChar(sql.MAX), toneConfig.tonos_stock_json)
    .input('variant_meta_json', sql.NVarChar(sql.MAX), toneConfig.variant_meta_json)
    .input('tipos_piel_json', sql.NVarChar(sql.MAX), JSON.stringify(product.tipos_piel || []))
    .input('necesidades_json', sql.NVarChar(sql.MAX), JSON.stringify(product.necesidades || []))
    .input('publication_status', sql.NVarChar, product.publication_status || 'published')
    .query(`
      INSERT INTO productos
      (marca, nombre, descripcion, categoria, precio_usd, precio_clp, precio_oferta_clp, oferta_hasta, stock, badge, estrellas, resenas, img_clase, imagen_url, tiktok_url, usa_tonos, tonos_json, tonos_stock_json, variant_meta_json, tipos_piel_json, necesidades_json, publication_status, details_json, costs_json)
      VALUES
      (@marca, @nombre, @descripcion, @categoria, @precio_usd, @precio_clp, @precio_oferta_clp, @oferta_hasta, @stock, @badge, @estrellas, @resenas, @img_clase, @imagen_url, @tiktok_url, @usa_tonos, @tonos_json, @tonos_stock_json, @variant_meta_json, @tipos_piel_json, @necesidades_json, @publication_status, @details_json, @costs_json);
      SELECT * FROM productos WHERE id=SCOPE_IDENTITY();
    `);
}

module.exports = router;

