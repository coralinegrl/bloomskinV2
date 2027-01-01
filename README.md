# Bloomskin

Tienda online de K-Beauty para Chile con:

- `frontend`: Vue 3 + Vite
- `backend`: Node.js + Express
- `database`: SQL Server

## Estado actual

El proyecto ya soporta:

- catálogo público
- home editable en gran parte desde admin
- carrito y checkout con cuenta
- cálculo de envío
- pedidos con transferencia bancaria
- subida de comprobante
- panel admin para productos, pedidos, clientes, mensajes, newsletter y contenido del sitio
- wishlist por usuaria

Incluye pagos online con Flow y transferencia manual. La confirmación de Flow se verifica en el servidor; abrir la página de pago no confirma una venta. El flujo de transferencia es:

1. la clienta crea el pedido
2. transfiere manualmente
3. sube comprobante
4. admin valida y mueve el pedido por estados

## Autogestión

- **Resumen**: pendientes por revisar, preparar y entregar. En móvil, las métricas se despliegan por separado.
- **Mi tienda**: dirección y horarios de retiro, cobertura, tarifas por distancia, envío gratis y pausa de nuevas compras. No modifica pedidos ya creados.
- **Inventario**: disponible y reservado por variante, ajustes con motivo e historial desde su activación. Los cambios de precio también aparecen en Actividad.
- **Ventas**: lista de preparación, contacto, dirección y seguimiento. Solo los pedidos con pago confirmado pueden prepararse.
- **Catálogo**: borradores, duplicación sin stock heredado, vista previa, publicación y archivo. Los borradores no se pueden comprar.
- **Contenido**: apartados, vista previa sin publicar y versiones recuperables. La vista previa no permite compras.
- **Correos y pagos**: momentos de envío, mensaje adicional, vista previa con datos ficticios e historial con reintento de correos fallidos vigentes.
- **Historial y respaldos**: copia automática diaria verificada de datos e imágenes, conservando siete copias en `DATA_DIR/backups`. La descarga contiene los datos y configuración en JSON comprimido, no las imágenes ni las variables secretas del servidor. Mantén una copia adicional fuera del servidor; el respaldo local no protege contra la pérdida de ese servidor. La restauración desde el panel es solo de contenido, nunca de pedidos o inventario.

Las clientas pueden solicitar un aviso de reposición por tipo y volver a comprar un pedido con precios y disponibilidad actuales. Los avisos de reposición no reservan unidades ni suscriben al newsletter.

### Fichas, Entrega y Márgenes

- **Catálogo > editar producto > Ficha del producto**: contenido/tamaño, textura, paso de rutina, uso, ingredientes y precauciones. Los campos vacíos no se publican. Completa solo información verificada del fabricante; el análisis de fotos no inventa estos datos.
- **Costos privados** en ese mismo modal: costo unitario base y excepciones por tipo. Un campo vacío no equivale a costo cero. Los costos nunca forman parte de las respuestas públicas del catálogo.
- **Mi tienda > Plazos estimados**: mínimo y máximo de preparación desde el pago confirmado, transporte local y transporte nacional después del despacho. Ambos extremos pueden quedar vacíos; no se inventan plazos ni fechas garantizadas. Se muestran en la ficha, el carrito y checkout.
- El plazo nacional también puede contarse desde el pago confirmado, sin volver a sumar la preparación. Los días de reparto local se pueden indicar como texto de coordinación, sin convertir fines de semana en días hábiles.
- **Márgenes**: solo ventas pagadas, enviadas o entregadas, excluyendo canceladas y eliminadas. Se conservan costos y comisión estimada al crear el pedido, incluidos pedidos invitados y ventas externas. Las ediciones posteriores no reescriben el historial. Los pedidos anteriores sin registro aparecen como incompletos.
- **Márgenes > Comisión estimada de Flow**: registra la tarifa total de tu contrato (porcentaje y cargo fijo, incluidos los impuestos de la comisión); no se asumen tarifas. La configuración solo afecta pedidos nuevos. Otros medios externos sin comisión conocida quedan sin estimación.
- El margen de productos usa ingresos de productos después de descuentos menos costo de compra y comisión estimada del pago completo. Excluye ingresos/gastos de despacho, embalaje, impuestos del negocio y otros gastos; no es utilidad neta ni conciliación de la liquidación de Flow. El informe indica cuántas ventas tienen datos completos.

Pruebas aisladas de gestión: `cd backend` y `node src/scripts/qa-management.js`. No usa pedidos reales ni envía correos.

## Estructura

```text
bloomskin/
  backend/
  database/
  frontend/
  DEPLOY.md
```

## Desarrollo local

### Clasificación del catálogo

La revisión del 30-11-2026 cubre 171 productos. Las etiquetas de necesidades y tipos de piel, las fuentes de YesStyle/Jolse y las excepciones están documentadas en [database/research/README.md](database/research/README.md). No se deducen etiquetas desde ingredientes, marcas o descripciones locales.

La herramienta `backend/src/scripts/classify-catalog-attributes.js` solo modifica las dos columnas de atributos, conserva etiquetas manuales y respalda sus valores originales antes de aplicar la transacción. Desde `backend/`, `node src/scripts/classify-catalog-attributes.js --check` valida sin escribir; `--apply` requiere que todos los productos estén revisados y mantengan su identidad. Los costos, precios y stock no cambian.

Pruebas: `node --test backend/src/scripts/classify-catalog-attributes.test.js`. El smoke de catálogo real `frontend/tests/catalogClassification.browser.cjs` es de solo lectura y comprueba los filtros combinados en Chromium y WebKit móvil; usa `CATALOG_QA_URL` y, cuando corresponda, `PLAYWRIGHT_MODULE_PATH`.

### Navidad 2026

El interruptor se encuentra en **Admin > Mi tienda > Navidad Bloomskin**. El modo solo modifica la presentación pública y agrega una selección por presupuesto con productos disponibles; no crea descuentos ni promete fechas de entrega. El aviso navideño de despacho es opcional y editable.

Los iconos de temporada aparecen en la marca, anuncios, secciones, tarjetas de productos, carrito y pie de página. En escritorio, la navegación ocupa una fila propia debajo de la marca y la búsqueda. Las pruebas de espaciado y legibilidad están en `frontend/tests/festiveLayout.browser.cjs`.

La guirnalda del encabezado ilumina suavemente, los adornos colgantes se balancean y en la foto de portada caen copos y estrellas. Los indicadores de regalo y la flecha de la portada tienen movimientos suaves. El botón de pausa de la portada detiene las animaciones y recuerda la preferencia local, sin modificar la configuración de la tienda. Se respeta `prefers-reduced-motion`, la nieve y los adornos fuera de pantalla se pausan y al abrir un diálogo se detiene la decoración de fondo. No hay nieve sobre textos, filtros o botones de compra.

`frontend/tests/christmasMotion.browser.cjs` comprueba movimiento real, pausa persistente, reanudación, diálogos, ahorro fuera de pantalla, preferencia de movimiento reducido y regreso al diseño normal en Chromium y WebKit, a 320, 390, 768 y 1440 px. No crea pedidos ni modifica ajustes reales.

El cierre es el **26 de diciembre de 2026 a las 00:00 en America/Santiago** (`2026-12-26T03:00:00.000Z`). Se comprueba en el servidor y en las pestañas abiertas con un reloj sincronizado al servidor. El mantenimiento persiste el interruptor apagado. La portada y los contenidos originales no se sustituyen.

Las fotos decorativas de campaña fueron generadas con la herramienta integrada `image_gen` y optimizadas a JPEG. Recursos: `frontend/public/seasonal/bloomskin-christmas-2026.jpg` y `bloomskin-christmas-mobile-2026.jpg`. Los prompts completos y su procedencia están en `frontend/public/seasonal/christmas-2026.asset.json`.

Verificación: `node --test backend/src/lib/season.test.js`; navegador: `frontend/tests/christmas.browser.cjs` con Playwright. Las pruebas simulan el cierre a medianoche y no crean ventas ni envían correos reales.

### Videos de Productos

El modal de crear/editar producto admite el campo opcional `tiktok_url` (Enlace de
TikTok). Solo se aceptan URLs completas HTTPS de `www.tiktok.com`, con la ruta
`/@usuario/video/id`. No se resuelven enlaces cortos, no se consulta oEmbed ni se
descargan medios. Los parámetros de compartir se eliminan al guardar. Un PUT que
omite el campo conserva su valor; `null` o una cadena vacía lo eliminan.

El home muestra "Míralo en acción" solo para productos publicados con enlace
válido. Usa el reproductor oficial `https://www.tiktok.com/player/v1/{id}`,
atribución y enlace alternativo. La carga automática es silenciosa y solo se
activa con el video visible y la pestaña activa; fuera de pantalla se retira el
iframe. Con movimiento reducido o navegadores sin IntersectionObserver se usa
carga manual. El autoplay depende de las políticas del navegador y TikTok; videos
privados, eliminados o restringidos pueden no reproducirse. No hay precarga de
TikTok fuera de la sección ni scripts de TikTok en la página principal.

La CSP del HTML restringe únicamente `frame-src` al propio origen y a la ruta
oficial del reproductor. No amplía `script-src`, `connect-src` ni permisos de Meta.
La migración `012_add_product_tiktok_url.sql` agrega una columna nullable. Antes
de aplicarla en producción, ejecutar desde `backend`:
`npm run migrate:product-tiktok -- --apply`. Crea y verifica un respaldo privado de productos y metadatos de
columnas en `DATA_DIR/migration-backups`, y comprueba que sus datos no cambian.
Sin `--apply`, el comando es de consulta. No agregar enlaces a productos reales
sin aprobación de la tienda y autorización para usar el video.

Pruebas: `npm run test:tiktok`, `npm run qa:tiktok` (SQL aislado), y
`frontend/tests/productTikTok.browser.cjs` (API y TikTok simulados, sin clips reales).

### Newsletter

En Admin > Campañas se guardan borradores, se previsualiza el correo y se puede
enviar una prueba a una dirección elegida. El envío a la base requiere aprobación
explícita: inmediato o con fecha y hora de `America/Santiago`. Editar una campaña
programada la devuelve a borrador y exige aprobarla otra vez.

La bienvenida empieza desactivada. Su activación solo afecta a suscriptoras nuevas,
sin envíos retroactivos; pausar cancela las bienvenidas pendientes. Cada correo
incluye baja de suscripción, también compatible con baja en un clic del proveedor.
Abrir el enlace de baja en un navegador no modifica la suscripción sin confirmar.
Los avisos transaccionales de pedidos permanecen independientes del newsletter.

La cola persiste en SQL Server y se revisa cada minuto con el backend encendido
(hasta 10 correos por ciclo). Reiniciar no borra la programación. Cancelar detiene
entregas pendientes, pero no puede retirar correos que ya están en transmisión.
El historial distingue fallos confirmados de entregas «Por verificar»: estas últimas
no se reenvían automáticamente porque SMTP pudo haberlas aceptado antes del corte.
La aceptación SMTP no demuestra que un mensaje llegó a la bandeja de entrada.

Pruebas desde `backend`: `npm run test:newsletter` y `npm run qa:newsletter`.
La segunda crea una base `bloomskin_qa_*` separada y usa transporte simulado;
no envía correos reales ni altera datos de producción. Navegadores y móviles:
`frontend/tests/newsletter.browser.cjs`, con todas las llamadas de API simuladas.

### Backend

```bash
cd backend
npm install
cp .env.example .env
npm run check-db
npm run seed-admin
npm run dev
```

API local:

- `http://localhost:3000`

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Sitio local:

- `http://localhost:5173`

Admin:

- `http://localhost:5173/admin/login`

## Variables importantes

Backend:

- `JWT_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `FRONTEND_URL`
- `FRONTEND_URLS`
- `DB_SERVER`
- `DB_PORT`
- `DB_NAME`
- `DB_USER`
- `DB_PASSWORD`
- `SMTP_HOST`
- `SMTP_PORT`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_FROM`
- `GOOGLE_MAPS_API_KEY`

Frontend:

- `VITE_API_BASE_URL`

## Deploy

Revisa [DEPLOY.md](/C:/Users/asaldana/Documents/New%20project/bloomskin/DEPLOY.md) para el checklist de despliegue y operación.

## Nota operativa

Antes de producción conviene:

- rotar la API key de Google Maps si fue expuesta
- cambiar credenciales admin
- definir datos bancarios finales desde el panel admin
- probar compra completa con una cuenta real
- validar persistencia de archivos subidos en el hosting final
