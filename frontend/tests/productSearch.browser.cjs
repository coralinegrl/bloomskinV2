const assert=require('node:assert/strict'),os=require('node:os'),path=require('node:path')
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base=process.env.QA_BASE_URL || 'http://127.0.0.1:4185'
const products=Array.from({length:8},(_,i)=>({id:9901+i,nombre:i===0?'Sérum hidratante de arroz':`Sérum facial ${i}`,marca:'Beauty of Joseon',categoria:'Serums',descripcion:'Hidratacion para piel sensible',tipos_piel:['Piel sensible'],precio_clp:10000+i*1000,stock:i===7?0:4,badge:'hot',imagen_url:'/brand/bloomskin-logo.png',usa_tonos:i===0,tonos:i===0?['Claro','Oscuro']:[],tonos_stock:{Claro:2,Oscuro:2},variant_meta:{Oscuro:{precio_clp:12000}},resenas:0}))
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
;(async()=>{
 const original=await fetch(base+'/api/settings/site').then(r=>r.json())
 const engines=process.env.QA_WEBKIT_ONLY?[[webkit,{}]]:[[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}],[webkit,{}]]
 const widths=process.env.QA_WIDTHS?process.env.QA_WIDTHS.split(',').map(Number):[320,390,768,1440]
 for(const [engine,options] of engines){
  const browser=await engine.launch({...options,headless:true})
  try{for(const width of widths)for(const festive of [false,true]){
   const context=await browser.newContext({viewport:{width,height:width<500?740:900},hasTouch:width<500,reducedMotion:'reduce'}),errors=[],writes=[]
   let requests=0,failProducts=false,delayProducts=0
   const settings=structuredClone(original);settings.operations={...settings.operations,christmas_enabled:festive,christmas_ends_at:'2026-12-26T03:00:00.000Z'};settings.season={server_now:'2026-12-01T12:00:00.000Z'};settings.home.sections.news=false;settings.seo.ga_measurement_id=''
   await context.route(url=>url.pathname.startsWith('/api/'),async route=>{
    const request=route.request(),pathname=new URL(request.url()).pathname;let body=[]
    if(!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(pathname)
    if(pathname==='/api/settings/site')body=settings
    else if(pathname==='/api/productos'){requests++;if(delayProducts)await pause(delayProducts);if(failProducts)return route.fulfill({status:503,json:{error:'QA unavailable'}});body=products}
    else if(pathname.startsWith('/api/productos/'))body=products.find(p=>p.id===Number(pathname.split('/').pop()))
    else if(pathname==='/api/flow/config')body={enabled:false}
    else if(pathname==='/api/pedidos/payment-config')body={transfer:{is_complete:true}}
    await route.fulfill({json:body})
   })
   try{
    const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message))
    await page.goto(base,{waitUntil:'networkidle'});await page.locator('#mas-vendidos .product-card').first().waitFor()
    const search=page.getByRole('combobox',{name:'Buscar productos'}),dropdown=page.locator('.search-dropdown'),options=dropdown.getByRole('option')
    const baseline=requests
    await search.fill('SERUM');await options.first().waitFor();assert.equal(await options.count(),6)
    assert.equal(await search.getAttribute('aria-expanded'),'true')
    await search.fill('arroz joseon');await options.first().waitFor();assert.equal(await options.count(),1);assert.match(await options.first().innerText(),/Desde/)
    assert.equal(await options.first().locator('img').evaluate(img=>img.complete&&img.naturalWidth>0),true)
    await search.fill('sensible');assert.equal(await options.count(),6)
    await search.fill('nada-coincide');await page.getByRole('status').filter({hasText:'No encontramos'}).waitFor()
    await search.fill('arroz');await page.keyboard.press('ArrowDown');assert(await search.getAttribute('aria-activedescendant'));await page.keyboard.press('Enter')
    await page.getByRole('dialog',{name:products[0].nombre}).waitFor();assert.equal(await dropdown.isVisible(),false)
    await page.getByRole('button',{name:'Cerrar vista rápida',exact:true}).click();await search.focus();await search.fill('facial 7');assert.match(await options.first().innerText(),/Agotado/)
    if(width<500)await options.first().tap();else await options.first().click()
    await page.getByRole('dialog',{name:products[7].nombre}).waitFor();await page.getByRole('button',{name:'Cerrar vista rápida',exact:true}).click()
    await search.focus();await search.fill('arroz');await dropdown.waitFor()
    const box=await dropdown.boundingBox();assert(box.x>=0&&box.x+box.width<=width+1);assert(box.y+box.height<=page.viewportSize().height+1)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    if(festive&&[390,1440].includes(width))await page.screenshot({path:path.join(os.tmpdir(),`bloomskin-product-search-${engine.name()}-${width}.png`)})
    await page.keyboard.press('Escape');assert.equal(await dropdown.isVisible(),false)
    await search.fill('serum');await dropdown.waitFor();await page.locator('.logo:visible').first().click();assert.equal(await dropdown.isVisible(),false)
    await search.focus();await search.fill('serum');await page.getByRole('button',{name:'Limpiar búsqueda',exact:true}).click();assert.equal(await search.inputValue(),'');assert.equal(await dropdown.isVisible(),false)
    await search.fill('arroz');await search.dispatchEvent('compositionstart');await page.keyboard.press('Enter');assert.equal(new URL(page.url()).pathname,'/');await search.dispatchEvent('compositionend')
    assert.equal(requests,baseline,'Typing and modal interactions must reuse the loaded catalog')
    await page.keyboard.press('Enter');await page.waitForURL('**/catalogo?*');await dropdown.waitFor({state:'hidden'})
    await search.fill('facial');await options.first().waitFor();await page.waitForURL('**/catalogo?*q=facial*');assert.equal(await dropdown.isVisible(),true,'Catalog query updates must not dismiss suggestions')
    await page.keyboard.press('ArrowUp');assert(await search.getAttribute('aria-activedescendant'));await page.keyboard.press('Enter');await page.getByRole('dialog').waitFor();await page.getByRole('button',{name:'Ver detalle completo'}).click();await page.waitForURL(/\/producto\/\d+/);await page.locator('.detail-card h1').waitFor()
    await search.fill('arroz');await options.first().waitFor();await page.getByRole('button',{name:'Ver todos los resultados',exact:true}).click();await page.waitForURL('**/catalogo?*');await page.locator('.catalog-page').waitFor()
    if(width===390&&festive){
     await search.fill('serum');await options.first().waitFor();await page.setViewportSize({width,height:430});await pause(80)
     const small=await dropdown.boundingBox();assert(small.y+small.height<=431,'Dropdown must fit reduced mobile visual space');await options.last().scrollIntoViewIfNeeded();await options.last().click();await page.getByRole('dialog').waitFor();await page.getByRole('button',{name:'Cerrar vista rápida',exact:true}).click()
    }
    // A page without a product feed must report errors and allow an explicit retry.
    if(width===1440&&festive){
     failProducts=true;delayProducts=300
     await page.goto(base+'/contacto',{waitUntil:'networkidle'});await search.fill('serum');await page.getByRole('status').filter({hasText:'Buscando'}).waitFor();await page.getByRole('alert').filter({hasText:'sugerencias'}).waitFor()
     const failedCount=requests;await search.fill('arroz');assert.equal(requests,failedCount)
     failProducts=false;await page.getByRole('button',{name:'Reintentar',exact:true}).click();await options.first().waitFor();assert.equal(await options.count(),1)
    }
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[])
    console.log(`PASS ${engine.name()} ${width} festive=${festive}: matching, cached requests, keyboard, quick view, catalog, layout, no writes`)
   }finally{await context.close()}
  }}finally{await browser.close()}
 }
})().catch(error=>{console.error(error);process.exitCode=1})
