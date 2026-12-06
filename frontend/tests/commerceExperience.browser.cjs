const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os')
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base=process.env.QA_BASE_URL || 'http://127.0.0.1:4185'
const fullInciFixture='Water, Glycerin, Panthenol, 1,2-Hexanediol.'
const editedHighlights='Destacados: Pantenol verificado QA.'
const editedFullInci=Array.from({length:160},(_,index)=>'[QA shade '+(index+1)+'] Water, Glycerin, Panthenol, Dimethicone, 1,2-Hexanediol.').join('\n')+'\n<img src=x onerror="window.qaAdminInjected=true">'
const product={id:9901,nombre:'Sérum de prueba Bloomskin',marca:'Marca QA',categoria:'Serums',precio_clp:10000,stock:5,activo:true,publication_status:'published',usa_tonos:true,tonos:['Rosa','Rojo'],tonos_stock:{Rosa:3,Rojo:2},tonos_stock_json:'{"Rosa":3,"Rojo":2}',variant_meta:{},imagen_url:'/brand/bloomskin-logo.png',tipos_piel:['Piel sensible'],necesidades:['Hidratación'],details:{contenido:'30 ml',textura:'Gel ligero',paso_rutina:'Después de la limpieza',modo_uso:'Aplicar según las instrucciones del fabricante.\nEvitar el contacto con los ojos.',ingredientes:'Ingredientes verificados QA. '+('Texto largo de ingredientes. '.repeat(18)),ingredientes_completos:fullInciFixture,precauciones:'Solo uso externo. <script>NO EJECUTAR</script>'},costs:{base_clp:4000,variants:{Rosa:3500}}}
const report={summary:{sales_clp:21000,product_revenue_clp:19000,estimated_contribution_clp:3700,orders:2,complete_orders:1,incomplete_orders:1},rows:[{id:9901,creado_en:new Date().toISOString(),origen:'store',product_revenue_clp:9000,cost_total_clp:5000,fee_clp:300,contribution_clp:3700,margin_percent:41.11,captured_at:new Date().toISOString()},{id:9902,creado_en:new Date().toISOString(),origen:'manual',product_revenue_clp:10000,cost_total_clp:null,fee_clp:null,contribution_clp:null,margin_percent:null,captured_at:null}]}
;(async()=>{
 const original=await fetch(base+'/api/settings/site').then(r=>r.json())
 const engines=process.env.QA_WEBKIT_ONLY?[[webkit,{}]]:[[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}],[webkit,{}]]
 const widths=process.env.QA_WIDTHS?process.env.QA_WIDTHS.split(',').map(Number):[320,390,768,1440]
 for(const [engine,launch] of engines){
  const browser=await engine.launch({...launch,headless:true})
  try{for(const width of widths){
   const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<500,reducedMotion:'reduce'}),errors=[],writes=[]
   let savedProduct=null,savedSettings=null,savedConfig=null,financeFail=false,financeEmpty=false
   const settings=structuredClone(original);settings.operations.delivery_estimates={preparation:{min:1,max:2},local:null,national:{min:2,max:5}};settings.operations.national_estimate_basis='payment';settings.operations.local_delivery_note='Repartos los sábados o domingos, previa coordinación.';settings.operations.delivery_note='Aviso de entrega de prueba';settings.seo.ga_measurement_id='';settings.home.sections.news=false
   await context.route(url=>url.pathname.startsWith('/api/'),async route=>{
    const request=route.request(),p=new URL(request.url()).pathname,method=request.method();let body=[],status=200
    if(!['GET','HEAD','OPTIONS'].includes(method))writes.push({path:p,body:request.postDataJSON()})
    if(p==='/api/settings/site'){if(method==='PUT'){savedSettings=request.postDataJSON();body={ok:true,site:savedSettings}}else body=settings}
    else if(p==='/api/productos/admin')body=[product]
    else if(p==='/api/productos/9901' && method==='PUT'){savedProduct=request.postDataJSON();body={...product,...savedProduct}}
    else if(p==='/api/productos/9901'){const {costs,...publicProduct}=product;body=publicProduct}
    else if(p==='/api/productos'){const {costs,...publicProduct}=product;body=[publicProduct]}
    else if(p==='/api/management/finance/config'){if(method==='PUT'){savedConfig=request.postDataJSON();body=savedConfig}else body={flow_percent:null,flow_fixed_clp:null}}
    else if(p==='/api/management/finance'){if(financeFail){status=503;body={error:'Error de conexión QA'}}else body=financeEmpty?{summary:{sales_clp:0,product_revenue_clp:0,estimated_contribution_clp:null,orders:0,complete_orders:0,incomplete_orders:0},rows:[]}:report}
    else if(p==='/api/pedidos/stats')body={ventas_mes:0}
    else if(p==='/api/flow/config')body={enabled:false}
    else if(p==='/api/pedidos/payment-config')body={transfer:{is_complete:true}}
    else if(p==='/api/pedidos/shipping-quote')body={fee_clp:3990,method:'blue_express',delivery_scope:'national',provider:'Blue Express',tier_label:'Despacho nacional',distance_km:null}
    await route.fulfill({status,json:body})
   })
   try{
    const page=await context.newPage();page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept())
    await page.goto(base+'/producto/9901',{waitUntil:'networkidle'});await page.locator('.detail-card h1').waitFor()
    assert((await page.locator('.detail-actions .add-btn').boundingBox()).height>=51,'The main purchase button must keep its touch height on mobile')
    const info=page.getByRole('region',{name:'Ficha del producto'});await info.waitFor();await info.getByText('30 ml',{exact:true}).waitFor();await info.getByText('Gel ligero',{exact:true}).waitFor()
    await info.locator('.ingredients-section > summary').click();const highlights=info.getByRole('tab',{name:'Destacados',exact:true}),complete=info.getByRole('tab',{name:'Ingredientes completos',exact:true});assert.equal(await highlights.getAttribute('aria-selected'),'true');await complete.click();assert.equal(await info.locator('.full-ingredient-list').textContent(),fullInciFixture);assert.equal(await info.locator('a,.ingredient-note').count(),0);assert.doesNotMatch(await info.innerText(),/Este resumen no es la lista INCI completa|Ver lista INCI completa en YesStyle/);assert.equal(await info.locator('details').filter({hasText:'Precauciones'}).getAttribute('open'),'');assert.equal(await info.locator('script').count(),0);await info.getByText(product.details.precauciones,{exact:true}).waitFor()
    await page.locator('.product-delivery').getByText('Repartos los sábados o domingos, previa coordinación.',{exact:true}).waitFor()
    await page.getByLabel('Destino de entrega').selectOption('national');await page.locator('.product-delivery').getByText(/2 a 5 días hábiles desde el pago/).waitFor()
    await page.getByLabel('Destino de entrega').selectOption('pickup');await page.locator('.product-delivery').getByText(/1 a 2 días hábiles desde el pago/).waitFor();assert.equal(await page.locator('.product-delivery .delivery-total').count(),0)
    await page.getByLabel('Destino de entrega').selectOption('local');await noOverflow(page)
    await info.screenshot({path:path.join(os.tmpdir(),`bloomskin-product-info-${engine.name()}-${width}.png`)})
    assert(!await page.locator('body').innerText().then(text=>text.includes('base_clp')))
    await page.locator('.tone-chip').first().click();await page.locator('.detail-actions .add-btn').click();await page.getByRole('button',{name:'Carrito',exact:true}).filter({visible:true}).click();const cart=page.getByRole('dialog',{name:'Carrito de compras'});await cart.waitFor()
    await cart.locator('.shipping-estimator summary').click();await cart.getByLabel('Retiro sin costo',{exact:true}).check();await cart.getByText(/1 a 2 días hábiles desde el pago/).waitFor()
    await cart.getByLabel('Despacho a domicilio',{exact:true}).check();await cart.getByLabel('Región',{exact:true}).selectOption('Metropolitana de Santiago');await cart.getByLabel('Comuna / ciudad',{exact:true}).fill('Santiago');await cart.getByLabel('Calle',{exact:true}).fill('Av. de Prueba');await cart.getByLabel('Número',{exact:true}).fill('123');await cart.getByRole('button',{name:'Calcular despacho',exact:true}).click();await cart.getByText(/2 a 5 días hábiles desde el pago/).waitFor();await cart.getByText('$13.990',{exact:true}).waitFor();await page.getByRole('button',{name:'Cerrar carrito',exact:true}).click()
    await page.addInitScript(()=>{localStorage.setItem('bs_admin_token','qa-no-real-token');localStorage.setItem('bs_admin_user',JSON.stringify({nombre:'Admin QA'}));sessionStorage.setItem('bs_admin_section','finanzas')})
    await page.goto(base+'/admin',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Ventas y márgenes',exact:true}).waitFor();await page.getByText('Sin registro histórico de costos',{exact:true}).waitFor();await noOverflow(page)
    await page.locator('.finance-config summary').click();await page.getByLabel('Porcentaje total (%)',{exact:true}).fill('3.25');await page.getByLabel('Cargo fijo total (CLP)',{exact:true}).fill('100');await page.getByRole('button',{name:'Guardar comisión',exact:true}).click();await page.getByText('Comisión guardada para los próximos pedidos.',{exact:true}).waitFor();assert.equal(Number(savedConfig.flow_percent),3.25)
    await page.screenshot({path:path.join(os.tmpdir(),`bloomskin-finance-${engine.name()}-${width}.png`),fullPage:true})
    financeFail=true;await page.getByRole('button',{name:'Recargar',exact:true}).click();await page.getByRole('alert').filter({hasText:'Error de conexión QA'}).waitFor();financeFail=false;financeEmpty=true;await page.getByRole('button',{name:'Actualizar',exact:true}).click();await page.getByText('No hay ventas pagadas en este período.',{exact:true}).waitFor()
    async function section(name){const nav=page.locator('#admin-navigation');if(!(await nav.isVisible()))await page.locator('.mobile-admin-bar button').click();await nav.getByRole('button',{name,exact:true}).click()}
    await section('Catálogo');if(width<=720)await page.locator('.mobile-product-row').first().getByRole('button',{name:'Editar producto y tipos',exact:true}).click();else await page.locator('.btn-edit').first().click()
    await page.locator('.commerce-fields summary').filter({hasText:'Ficha del producto'}).click();await page.getByLabel('Contenido / tamaño',{exact:true}).fill('50 ml');await page.getByLabel('Cómo usarlo',{exact:true}).fill('Nueva indicación verificada QA')
    const highlightsField=page.getByLabel('Ingredientes destacados',{exact:true}),fullField=page.getByLabel('Ingredientes completos (INCI)',{exact:true})
    assert.equal(await fullField.evaluate(el=>el.tagName),'TEXTAREA');assert.equal(await fullField.getAttribute('maxlength'),'20000');assert.equal(await highlightsField.getAttribute('maxlength'),'3000')
    assert.equal(await fullField.inputValue(),fullInciFixture);assert.equal(await highlightsField.inputValue(),'Destacados: '+product.details.ingredientes.trim(),'Admin helper must keep highlights separate from the full INCI')
    assert.ok(editedFullInci.length>3000&&editedFullInci.length<20000);await highlightsField.fill(editedHighlights);await fullField.fill(editedFullInci)
    await page.locator('.commerce-fields summary').filter({hasText:'Costos privados'}).click();await page.getByLabel('Costo de compra por unidad (CLP)',{exact:true}).fill('4500');await page.getByLabel('Costo de Rosa (CLP)',{exact:true}).fill('3600');await noOverflow(page)
    await page.locator('.modal-overlay').getByRole('button',{name:'Vista previa',exact:true}).click();const preview=page.getByRole('dialog');await preview.getByText('50 ml · Gel ligero',{exact:true}).waitFor();await preview.getByText('Nueva indicación verificada QA',{exact:true}).waitFor()
    const previewInfo=preview.getByRole('region',{name:'Ficha del producto'});await previewInfo.locator('.ingredients-section > summary').click()
    const previewHighlights=previewInfo.getByRole('tabpanel',{name:'Destacados',exact:true});assert.equal(await previewHighlights.locator('p').textContent(),editedHighlights.replace(/^Destacados:\s*/i,''))
    await previewInfo.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();assert.equal(await previewInfo.locator('.full-ingredient-list').textContent(),editedFullInci);assert.equal(await previewInfo.locator('img,script,a,.ingredient-note').count(),0);assert.equal(await page.evaluate(()=>Boolean(window.qaAdminInjected)),false)
    assert.equal(await previewInfo.locator('.full-ingredient-list').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);assert.equal(savedProduct,null,'Preview must not publish the ingredient edits');await noOverflow(page);await page.getByRole('button',{name:'Cerrar vista rápida',exact:true}).click()
    await page.getByRole('button',{name:'Publicar producto',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.modal-overlay'));assert.equal(savedProduct.details.contenido,'50 ml');assert.equal(savedProduct.details.ingredientes,editedHighlights);assert.equal(savedProduct.details.ingredientes_completos,editedFullInci);assert.equal(savedProduct.details.precauciones,product.details.precauciones);assert.equal(Number(savedProduct.costs.variants.Rosa),3600)
    await section('Mi tienda');await page.getByLabel('Preparación desde el pago confirmado: mínimo',{exact:true}).fill('2');await page.getByLabel('Preparación desde el pago confirmado: máximo',{exact:true}).fill('3');await page.getByLabel('Aviso de entrega (opcional)',{exact:true}).fill('Aviso actualizado QA');await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();await page.getByText('Sin cambios pendientes',{exact:true}).waitFor();assert.equal(savedSettings.operations.delivery_estimates.preparation.min,'2');assert.equal(savedSettings.operations.delivery_note,'Aviso actualizado QA');await noOverflow(page)
    assert.deepEqual(errors,[]);assert(writes.every(write=>['/api/productos/9901','/api/settings/site','/api/management/finance/config','/api/pedidos/shipping-quote'].includes(write.path)))
    console.log(`PASS ${engine.name()} ${width}: product facts/escaped text, delivery estimates, pickup, admin cost editing/preview, finance coverage/errors/empty, mobile layout, only mocked writes`)
   }catch(error){const page=context.pages()[0];await page?.screenshot({path:path.join(os.tmpdir(),`bloomskin-commerce-failure-${engine.name()}-${width}.png`)});throw error}finally{await context.close()}
  }}finally{await browser.close()}
 }
})().catch(error=>{console.error(error);process.exitCode=1})
async function noOverflow(page){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Overflow at ${page.url()}`)}
