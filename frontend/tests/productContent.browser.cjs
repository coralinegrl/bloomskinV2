const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const research=require('../../database/research/product-content-2026-12-05.json');
const identities=require('../../database/research/product-content-identities-2026-12-05.json');
const base=process.env.QA_BASE_URL||'http://127.0.0.1:4186';
const screenshots=fs.mkdtempSync(path.join(os.tmpdir(),'bloomskin-product-content-'));
const get=id=>research.products.find(row=>row.ids.includes(id));
const product=id=>({...identities.find(p=>p.id===id),...get(id),details:get(id).details,stock:5,precio_clp:19990,activo:true,publication_status:'published',usa_tonos:false,tonos:[],tonos_stock:{},resenas:0,estrellas:0,imagen_url:'/brand/bloomskin-logo.png'});
const products=[product(129),{...product(79),details:{...get(79).details,ingredientes:''}},{...product(39),details:{...get(39).details,ingredientes:'Water, Glycerin. <img src=x onerror="window.qaInjected=true"> https://yesstyle.com.evil.example/en/info.html/pid.123 https://user:password@www.yesstyle.com/en/info.html/pid.123'}},product(58),product(61)];

(async()=>{
  const settings=await fetch(base+'/api/settings/site').then(r=>r.json());
  for(const [engine,launch]of [[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}],[webkit,{}]]){
    const browser=await engine.launch({headless:true,...launch});
    try{for(const width of [320,390,768,1440]){
      const context=await browser.newContext({viewport:{width,height:844},hasTouch:width<721,reducedMotion:'reduce'});
      const errors=[],writes=[];
      await context.route(url=>url.pathname.startsWith('/api/'),async route=>{
        const request=route.request(),p=new URL(request.url()).pathname;
        if(!['GET','HEAD','OPTIONS'].includes(request.method())){writes.push(p);await route.abort();return;}
        let body=[];
        if(p==='/api/settings/site')body=settings;
        else if(p==='/api/productos')body=products;
        else if(/^\/api\/productos\/\d+$/.test(p))body=products.find(product=>product.id===Number(p.split('/').pop()));
        else if(p==='/api/flow/config')body={enabled:false};
        await route.fulfill({json:body});
      });
      const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
      try{
        await page.goto(base+'/producto/129',{waitUntil:'networkidle'});
        const info=page.getByRole('region',{name:'Ficha del producto'});await info.waitFor();
        await info.getByText(get(129).details.modo_uso,{exact:true}).waitFor();
        await info.getByText(get(129).details.precauciones,{exact:true}).waitFor();
        await info.getByText('Ingredientes destacados',{exact:true}).click();
        await info.getByText(/Este resumen no es la lista INCI completa/).waitFor();
        assert.equal(await info.innerText().then(t=>t.includes('Destacados:')),false);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await info.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-details.png`)});
        await page.goto(base+'/producto/79',{waitUntil:'networkidle'});
        assert.equal(await page.getByRole('region',{name:'Ficha del producto'}).getByText('Ingredientes destacados',{exact:true}).count(),0);
        await page.goto(base+'/producto/39',{waitUntil:'networkidle'});
        const full=page.getByRole('region',{name:'Ficha del producto'});await full.getByText('Ingredientes',{exact:true}).click();
        await full.getByText(products[2].details.ingredientes,{exact:true}).waitFor();
        assert.equal(await full.locator('img').count(),0);assert.equal(await page.evaluate(()=>Boolean(window.qaInjected)),false);
        assert.equal(await full.locator('.ingredient-note').count(),0);
        assert.equal(await full.locator('a').count(),0);
        await page.goto(base+'/producto/58',{waitUntil:'networkidle'});
        const inci=page.getByRole('region',{name:'Ficha del producto'});await inci.getByText('Ingredientes',{exact:true}).click();
        await inci.getByText(get(58).details.ingredientes,{exact:true}).waitFor();assert.equal(await inci.locator('.ingredient-note').count(),0);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await inci.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-full-inci.png`)});
        await page.goto(base+'/producto/61',{waitUntil:'networkidle'});
        const palettes=page.getByRole('region',{name:'Ficha del producto'});await palettes.getByText('Ingredientes destacados',{exact:true}).click();
        const links=palettes.getByRole('link',{name:'Ver lista INCI completa en YesStyle',exact:true});assert.equal(await links.count(),2);
        for(const link of await links.all()){const url=new URL(await link.getAttribute('href'));assert.equal(url.hostname,'www.yesstyle.com');assert.equal(await link.getAttribute('target'),'_blank');assert.match(await link.getAttribute('rel'),/noopener/);}
        assert.match(await links.nth(1).getAttribute('href'),/cpid=1100580273/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await palettes.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-palette-sources.png`)});
        await page.goto(base+'/catalogo?brand='+encodeURIComponent(products[0].marca),{waitUntil:'networkidle'});
        const card=page.locator('.product-card').filter({hasText:products[0].nombre});await card.waitFor();
        await card.scrollIntoViewIfNeeded();const url=page.url();
        await card.locator('.product-name').click();const modal=page.getByRole('dialog');await modal.waitFor();
        const y=await page.evaluate(()=>scrollY);
        const quickInfo=modal.getByRole('region',{name:'Ficha del producto'});
        await quickInfo.getByText(get(129).details.modo_uso,{exact:true}).scrollIntoViewIfNeeded();
        await quickInfo.getByText(get(129).details.precauciones,{exact:true}).scrollIntoViewIfNeeded();
        await quickInfo.getByText('Ingredientes destacados',{exact:true}).click();
        await quickInfo.locator('.ingredient-note').scrollIntoViewIfNeeded();
        assert.equal(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
        assert.equal(page.url(),url);
        const close=await modal.getByRole('button',{name:'Cerrar vista rápida',exact:true}).boundingBox();
        assert.ok(close&&close.x>=0&&close.y>=0&&close.x+close.width<=width&&close.y+close.height<=844,'Close control must stay onscreen while reading');
        await page.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-quick-view.png`)});
        await page.getByRole('button',{name:'Cerrar vista rápida',exact:true}).click();await modal.waitFor({state:'hidden'});
        assert.equal(page.url(),url);assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<3,`Catalog scroll changed from ${y} to ${await page.evaluate(()=>scrollY)}`);
        await card.locator('.product-name').click();await modal.waitFor();
        await modal.getByRole('button',{name:'Ver detalle completo',exact:true}).click();
        await page.waitForURL('**/producto/129*');await page.getByRole('region',{name:'Ficha del producto'}).waitFor();
        assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
        console.log(`PASS ${engine.name()} ${width}: facts, visible use/safety, featured vs INCI, missing fields, escaped HTML, public quick view, preserved catalog and full detail`);
      }catch(error){console.error({errors,writes,url:page.url()});await page.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-failure.png`)});throw error;}
      finally{await context.close();}
    }}finally{await browser.close();}
  }
  console.log('Screenshots: '+screenshots);
})().catch(error=>{console.error(error);process.exitCode=1;});
