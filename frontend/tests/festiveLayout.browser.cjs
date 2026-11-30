const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os')
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright')
const base=process.env.QA_BASE_URL || 'http://127.0.0.1:4185'
const products=[1,2,3,4].map(id=>({id:9900+id,nombre:`Producto navideno QA ${id}`,marca:'Bloomskin QA',categoria:'Serums',precio_clp:10000,stock:4,badge:'hot',imagen_url:'/brand/bloomskin-logo.png',usa_tonos:false,tonos:[],tonos_stock:{},variant_meta:{},resenas:0}))
;(async()=>{
 const original=await fetch(base+'/api/settings/site').then(r=>r.json())
 const engines=process.env.QA_WEBKIT_ONLY ? [[webkit,{}]] : [[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}],[webkit,{}]]
 const widths=process.env.QA_WIDTHS ? process.env.QA_WIDTHS.split(',').map(Number) : [320,390,600,720,721,768,960,1024,1180,1280,1440,1920]
 for(const [engine,options] of engines){const browser=await engine.launch({...options,headless:true});try{
  for(const width of widths){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),errors=[],writes=[]
   const settings=structuredClone(original);settings.operations={...settings.operations,christmas_enabled:true,christmas_ends_at:'2026-12-26T03:00:00.000Z'};settings.season={server_now:'2026-12-01T12:00:00.000Z'};settings.home.sections.news=false;settings.seo.ga_measurement_id=''
   try{
    await context.route(url=>url.pathname.startsWith('/api/'),async route=>{
     const request=route.request(),pathname=new URL(request.url()).pathname;let body=[]
     if(!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(pathname)
     if(pathname==='/api/settings/site')body=settings
     else if(pathname==='/api/productos')body=products
     else if(pathname==='/api/flow/config')body={enabled:false}
     else if(pathname==='/api/pedidos/payment-config')body={transfer:{is_complete:true}}
     else if(pathname==='/api/auth/client/me')body={user:{id:99001,nombre:'Andrea Maria de los Angeles QA',email:'qa@example.invalid'}}
     await route.fulfill({json:body})
    })
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message))
    await page.addInitScript(()=>{localStorage.setItem('bs_client_token','qa-not-a-real-token');localStorage.setItem('bs_client_user',JSON.stringify({id:99001,nombre:'Andrea Maria de los Angeles QA'}))})
    await page.goto(base,{waitUntil:'networkidle'});await page.locator('.app-header--christmas').waitFor();await page.locator('.gift-products .product-card').first().waitFor()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    const nav=page.locator('#store-navigation')
    if(width>720){
      const links=await nav.locator('a').all(),boxes=await Promise.all(links.map(link=>link.boundingBox()));assert.equal(boxes.length,6)
      for(let i=1;i<boxes.length;i++){assert(Math.abs(boxes[i].y-boxes[0].y)<1,'All desktop links must occupy one navigation row');assert(boxes[i].x-boxes[i-1].x-boxes[i-1].width>=18,'Navigation links must have room between them')}
      const logo=await page.locator('.desktop-logo').boundingBox(),actions=await page.locator('.header-right').boundingBox(),navigation=await nav.boundingBox()
      assert(navigation.y>=Math.max(logo.y+logo.height,actions.y+actions.height)+8,'Navigation must be below brand and search')
      assert(logo.x+logo.width+12<=actions.x,'Brand and search must not collide')
      const search=await page.locator('.search-bar').boundingBox();assert(search.width>=159,'Search must remain usable')
    }else{
      const logo=await page.locator('.mobile-logo .logo-lockup').boundingBox(),actions=await page.locator('.mobile-actions').boundingBox();assert(logo.x+logo.width+3<=actions.x,'Mobile logo and shopping controls must not collide')
      await page.getByRole('button',{name:'Abrir menú',exact:true}).click();await nav.waitFor()
      for(const link of await nav.locator('a').all()){const box=await link.boundingBox();assert(box.x>=0&&box.x+box.width<=width+1);assert(box.height>=47);assert.equal(await link.evaluate(el=>el.scrollWidth<=el.clientWidth),true,'Menu text must not clip')}
      if(width===320||width===390)await page.screenshot({path:path.join(os.tmpdir(),`bloomskin-festive-menu-${engine.name()}-${width}.png`)})
      await page.keyboard.press('Escape');assert.equal(await nav.isVisible(),false)
    }
    assert(await page.locator('.logo-season svg').count()>=2)
    assert(await page.locator('.announcement-season-icon').count()>0)
    assert(await page.locator('.product-gift-mark').count()>0)
    assert.equal(await page.locator('#mas-vendidos .christmas-accent .lucide-candy-cane-icon').count(),1)
    assert.equal(await page.locator('.footer-christmas .lucide-bell-icon').count(),1)
    if([390,768,1440].includes(width)){
      await page.screenshot({path:path.join(os.tmpdir(),`bloomskin-festive-home-${engine.name()}-${width}.png`)})
      if(width===390||width===1440)await page.locator('#mas-vendidos').screenshot({path:path.join(os.tmpdir(),`bloomskin-festive-products-${engine.name()}-${width}.png`)})
    }
    await page.getByRole('button',{name:'Carrito',exact:true}).filter({visible:true}).click();await page.getByRole('dialog',{name:'Carrito de compras'}).waitFor();assert.equal(await page.locator('.drawer-season-icon').count(),1)
    await page.getByRole('button',{name:'Cerrar carrito',exact:true}).click()
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[])
    console.log(`PASS ${engine.name()} ${width}: spaced navbar, separate rows, legible mobile menu, festive icons beyond hero, cart, no writes or JS errors`)
   }finally{await context.close()}
  }
 }finally{await browser.close()}}
})().catch(error=>{console.error(error);process.exitCode=1})
