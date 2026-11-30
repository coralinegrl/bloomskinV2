const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os')
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base=process.env.QA_BASE_URL || 'http://127.0.0.1:4185'
const end=Date.parse('2026-12-26T03:00:00.000Z'),start=Date.parse('2026-12-25T12:00:00.000Z')
const products=[10000,22000,40000,12000].map((price,index)=>({id:9901+index,nombre:`Regalito QA ${index+1}`,marca:'Marca QA',categoria:'Serums',precio_clp:price,stock:index===3?0:4,usa_tonos:false,tonos:[],tonos_stock:{},variant_meta:{},badge:index===2?'hot':null,imagen_url:'/brand/bloomskin-logo.png',resenas:0,tipos_piel:[],necesidades:[]}))
;(async()=>{
  const original=await fetch(`${base}/api/settings/site`).then(r=>r.json())
  const engines=process.env.QA_WEBKIT_ONLY ? [[webkit,{}]] : [[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}],[webkit,{}]]
  for(const [engine,options] of engines){const browser=await engine.launch({...options,headless:true});try{for(const width of [320,390,768,1440]){
    const context=await browser.newContext({viewport:{width,height:width===320?640:900},reducedMotion:'reduce'})
    let settings=structuredClone(original),serverNow=start
    settings.operations={...settings.operations,christmas_enabled:true,christmas_ends_at:new Date(end).toISOString(),christmas_delivery_note:''}
    settings.home.sections.news=false;settings.seo.ga_measurement_id=''
    const baselineHero=structuredClone(settings.home.hero),errors=[],writes=[]
    try{
      await context.route(url=>url.pathname.startsWith('/api/'),async route=>{
        const req=route.request(),p=new URL(req.url()).pathname;let body=[]
        if(!['GET','HEAD'].includes(req.method()))writes.push(p)
        if(p==='/api/settings/site'){
          if(req.method()==='PUT'){settings=req.postDataJSON();body={ok:true,site:settings}}
          else body={...settings,season:{server_now:new Date(serverNow).toISOString(),christmas_active:settings.operations.christmas_enabled&&serverNow<end,christmas_ends_at:new Date(end).toISOString(),time_zone:'America/Santiago'}}
        }else if(p==='/api/productos'||p==='/api/productos/admin')body=products
        else if(p==='/api/pedidos/stats')body={}
        else if(p==='/api/flow/config')body={enabled:false}
        else if(p==='/api/pedidos/payment-config')body={transfer:{is_complete:true}}
        await route.fulfill({json:body})
      })
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message))
      await page.addInitScript(now=>{
        if(window.top!==window)return
        const NativeDate=window.Date
        window.__qaNow=now
        window.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[window.__qaNow]))}static now(){return window.__qaNow}}
        localStorage.setItem('bs_admin_token','qa-not-a-real-token');localStorage.setItem('bs_admin_user',JSON.stringify({nombre:'Admin QA'}));sessionStorage.setItem('bs_admin_section','configuracion')
      },start)
      await page.goto(base,{waitUntil:'networkidle'})
      await page.locator('.christmas-hero').waitFor()
      assert.equal(await page.locator('.hero').count(),0)
      assert.equal(await page.locator('html').getAttribute('data-season'),'christmas')
      assert.equal(await page.locator('.christmas-hero-photo').evaluate(img=>img.complete&&img.naturalWidth>0),true)
      assert.match(await page.locator('.christmas-hero-photo').evaluate(img=>img.currentSrc),width<=600?/christmas-mobile-2026\.jpg$/:/christmas-2026\.jpg$/)
      await page.waitForFunction(()=>document.querySelectorAll('.gift-products .product-card').length===3)
      assert.equal(await page.locator('.gift-products').getByRole('link',{name:'Ver Regalito QA 4',exact:true}).count(),0)
      await fits(page)
      const hero=await page.locator('.christmas-hero').boundingBox();assert(hero.y+hero.height<=(width===320?640:900),'Hero must leave the next section visible')
      await page.screenshot({path:path.join(os.tmpdir(),`bloomskin-christmas-${engine.name()}-${width}.png`)})
      await page.getByRole('radio',{name:'Hasta $15.000',exact:true}).click()
      await page.waitForFunction(()=>document.querySelectorAll('.gift-products .product-card').length===1)
      assert.match(await page.locator('.gift-products').innerText(),/Regalito QA 1/)
      await page.locator('.christmas-gifts').getByRole('link',{name:'Ver catálogo',exact:true}).click()
      await page.waitForURL(/price=under-15000/)
      assert.match(page.url(),/stock=in/)
      await page.getByRole('heading',{name:'Regalos y favoritos',exact:true}).waitFor()
      await fits(page)
      if(width<=720)await page.getByRole('button',{name:'Abrir menú',exact:true}).click()
      await page.locator('#store-navigation').getByRole('link',{name:'Regalitos',exact:true}).click()
      await page.waitForURL(/#regalitos-navidad$/)
      await page.locator('.gift-products .product-card').first().click()
      const quick=page.getByRole('dialog');await quick.waitFor()
      await quick.getByRole('button',{name:'Agregar al carrito',exact:true}).click()
      const bag=await page.evaluate(()=>JSON.parse(localStorage.getItem('bs_cart')))
      assert.equal(bag.length,1);assert.equal(bag[0].precio_clp,40000)
      await page.goto(`${base}/admin`,{waitUntil:'networkidle'})
      assert.equal(await page.locator('html').getAttribute('data-season'),null,'Admin must retain its normal palette')
      await page.getByLabel('Activar modo Navidad',{exact:true}).uncheck()
      await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();await page.getByText('Sin cambios pendientes',{exact:true}).waitFor()
      assert.equal(settings.operations.christmas_enabled,false);assert.deepEqual(settings.home.hero,baselineHero)
      await page.goto(base,{waitUntil:'networkidle'});await page.locator('.hero-title').waitFor()
      assert.equal(await page.locator('.christmas-hero').count(),0);assert.equal(await page.locator('.christmas-gifts').count(),0);assert.equal(await page.locator('html').getAttribute('data-season'),null)
      assert.equal(await page.locator('[data-christmas-decoration]').count(),0,'All seasonal icons must disappear with the switch')
      assert.match(await page.locator('.hero-title').innerText(),new RegExp(baselineHero.title))
      settings.operations.christmas_enabled=true
      await page.reload({waitUntil:'networkidle'});await page.locator('.christmas-hero').waitFor()
      serverNow=end-1;await page.evaluate(now=>{window.__qaNow=now},serverNow)
      await page.waitForTimeout(1100);assert.equal(await page.locator('.christmas-hero').count(),1)
      serverNow=end;await page.evaluate(now=>{window.__qaNow=now},serverNow)
      await page.locator('.hero-title').waitFor();assert.equal(await page.locator('.christmas-hero').count(),0);assert.equal(await page.locator('html').getAttribute('data-season'),null)
      assert.equal(await page.locator('[data-christmas-decoration]').count(),0,'All ornaments must disappear at the cutoff')
      await page.reload({waitUntil:'networkidle'});await page.locator('.hero-title').waitFor()
      assert.equal(await page.locator('.christmas-hero').count(),0,'Server clock must prevent reactivation on an incorrectly dated device')
      assert.deepEqual(errors,[]);assert.deepEqual(writes,['/api/settings/site']);await fits(page)
      console.log(`PASS ${engine.name()} ${width}: festive assets, budgets, navigation, quick buy, manual restore, midnight expiry, wrong-device-clock protection`)
    }finally{await context.close()}
  }}finally{await browser.close()}}
})().catch(e=>{console.error(e);process.exitCode=1})
async function fits(page){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal overflow')}
