const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const research=require('../../database/research/product-content-2026-12-05.json');
const inciResearch=require('../../database/research/product-inci-2026-12-05.json');
const base=process.env.CONTENT_LIVE_URL||'http://127.0.0.1:3000';
const screenshots=fs.mkdtempSync(path.join(os.tmpdir(),'bloomskin-content-live-'));
(async()=>{
  const response=await fetch(base+'/api/productos');assert.equal(response.status,200);
  const products=await response.json();let verified=0;
  for(const row of research.products.filter(row=>row.details))for(const id of row.ids){
    const product=products.find(product=>product.id===id);assert.ok(product,`Public product ${id}`);
    assert.equal(product.descripcion,row.descripcion);
    for(const [key,value]of Object.entries(row.details))assert.equal(product.details[key],value,`Unchanged product ${id} field ${key}`);
    if(row.categoria_correcta)assert.equal(product.categoria,row.categoria_correcta);
    assert.equal(Object.hasOwn(product,'costs'),false);assert.equal(Object.hasOwn(product,'costs_json'),false);verified++;
  }
  assert.equal(verified,171);
  let complete=0;
  for(const row of inciResearch.products.filter(row=>row.status!=='pending'))for(const id of row.ids){
    assert.equal(products.find(product=>product.id===id).details.ingredientes_completos,row.ingredientes_completos,`Product ${id} full composition`);complete++;
  }
  const reference=products.find(product=>product.id===96);
  for(const [engine,options,width]of [[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'},1440],[webkit,{},390]]){
    const browser=await engine.launch({headless:true,...options});
    try{
      const context=await browser.newContext({viewport:{width,height:844},hasTouch:width<721,reducedMotion:'reduce'}),errors=[],writes=[];
      await context.route(url=>url.pathname.startsWith('/api/'),async route=>{
        if(!['GET','HEAD','OPTIONS'].includes(route.request().method())){writes.push(new URL(route.request().url()).pathname);await route.abort();return;}
        await route.continue();
      });
      const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
      await page.goto(base+'/producto/96',{waitUntil:'domcontentloaded'});
      const info=page.getByRole('region',{name:'Ficha del producto'});await info.getByText(reference.details.modo_uso,{exact:true}).waitFor();
      await info.getByText(reference.details.precauciones,{exact:true}).waitFor();
      await info.locator('summary').filter({hasText:/^Ingredientes$/}).click();
      await info.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
      await info.getByRole('tabpanel').getByText(reference.details.ingredientes_completos,{exact:true}).waitFor();
      assert.equal(await info.getByText(/Este resumen no es la lista INCI completa/).count(),0);
      assert.equal(await info.locator('.ingredient-tabs a').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await info.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-product.png`)});
      await page.goto(base+'/catalogo?brand='+encodeURIComponent(reference.marca),{waitUntil:'domcontentloaded'});
      const card=page.locator('.product-card').filter({hasText:reference.nombre});await card.waitFor();await card.locator('.product-name').click();
      const modal=page.getByRole('dialog');await modal.waitFor();const url=page.url(),y=await page.evaluate(()=>scrollY);
      const quick=modal.getByRole('region',{name:'Ficha del producto'});await quick.getByText(reference.details.modo_uso,{exact:true}).scrollIntoViewIfNeeded();
      await quick.getByText(reference.details.precauciones,{exact:true}).scrollIntoViewIfNeeded();
      await quick.locator('summary').filter({hasText:/^Ingredientes$/}).click();
      await quick.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
      await quick.getByRole('tabpanel').getByText(reference.details.ingredientes_completos,{exact:true}).scrollIntoViewIfNeeded();
      const close=await modal.getByRole('button',{name:'Cerrar vista rápida',exact:true}).boundingBox();assert.ok(close&&close.y>=0&&close.y+close.height<=844);
      assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await page.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-quick-view.png`)});
      await modal.getByRole('button',{name:'Cerrar vista rápida',exact:true}).click();await modal.waitFor({state:'hidden'});
      assert.equal(page.url(),url);assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<3);
      await page.goto(base+'/producto/58',{waitUntil:'domcontentloaded'});
      const inci=page.getByRole('region',{name:'Ficha del producto'});await inci.getByText('Ingredientes',{exact:true}).click();
      await inci.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
      await inci.getByRole('tabpanel').getByText(products.find(p=>p.id===58).details.ingredientes_completos,{exact:true}).waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await inci.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-full-inci.png`)});
      await page.goto(base+'/producto/61',{waitUntil:'domcontentloaded'});
      const palette=page.getByRole('region',{name:'Ficha del producto'});await palette.getByText('Ingredientes',{exact:true}).click();
      await palette.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
      await palette.getByRole('tabpanel').getByText(products.find(p=>p.id===61).details.ingredientes_completos,{exact:true}).waitFor();
      assert.equal(await palette.locator('.ingredients-section a').count(),0);
      assert.match(await palette.getByRole('tabpanel').innerText(),/NO1 All of Glitter[\s\S]*NO3 All of Coralpink/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await palette.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-palette-inci-tabs.png`)});
      assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
      console.log(`PASS ${engine.name()} ${width}: real product detail, public quick view, preserved catalog, safe layout and no writes`);
      await context.close();
    }finally{await browser.close();}
  }
  console.log(`Verified ${verified} live product cards and ${complete} sourced full-composition fields. Screenshots: ${screenshots}`);
})().catch(error=>{console.error(error);process.exitCode=1;});
