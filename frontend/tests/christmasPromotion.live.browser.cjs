const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const base=process.env.PROMOTION_LIVE_URL||'http://127.0.0.1:4186';
const screenshots=fs.mkdtempSync(path.join(os.tmpdir(),'bloomskin-promotion-live-'));
(async()=>{
  const response=await fetch(base+'/api/descuentos/promotion');assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const {promotion}=await response.json();
  if(promotion)assert.deepEqual(Object.keys(promotion).sort(),['code','discount_percent','ends_at','min_subtotal_clp']);
  for(const [engine,launch,width]of [[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'},1440],[webkit,{},320],[webkit,{},390]]){
    const browser=await engine.launch({headless:true,...launch});
    try{
      const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',hasTouch:width<721}),errors=[],writes=[];
      await context.route(url=>url.pathname.startsWith('/api/'),async route=>{
        if(!['GET','HEAD','OPTIONS'].includes(route.request().method())){writes.push(route.request().url());await route.abort();return;}
        await route.continue();
      });
      await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async code=>{window.qaPromotionCopied=code}},configurable:true}));
      const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
      const responses=[];
      page.on('response',response=>{if(/\/api\/(settings\/site|descuentos\/promotion)$/.test(response.url()))responses.push({path:new URL(response.url()).pathname,status:response.status()});});
      page.on('requestfailed',request=>{if(request.url().includes('/api/'))responses.push({path:new URL(request.url()).pathname,error:request.failure()?.errorText});});
      for(const route of ['/','/catalogo','/producto/96']){
        try{
        await page.goto(base+route,{waitUntil:'domcontentloaded'});
        await page.locator('.app-header').waitFor();
        const bar=page.getByRole('region',{name:'Anuncios Bloomskin',exact:true});
        if(promotion){
          const button=bar.getByRole('button',{name:'Copiar cupón '+promotion.code,exact:true});await button.waitFor();
          await bar.getByText('Navidad: '+promotion.discount_percent+'% OFF',{exact:true}).waitFor();
          if(promotion.min_subtotal_clp)await bar.getByText('Desde $'+promotion.min_subtotal_clp.toLocaleString('es-CL')+' en productos',{exact:true}).waitFor();
          const b=await button.boundingBox(),a=await bar.boundingBox(),h=await page.locator('.app-header').boundingBox();
          assert.ok(b.width>=44&&b.height>=44&&b.x>=0&&b.x+b.width<=width);
          assert.ok(a.y+a.height<=h.y+1,'Promotion and navigation must not overlap');
          await button.click();assert.equal(await page.evaluate(()=>window.qaPromotionCopied),promotion.code);
          await bar.getByRole('status').getByText('Cupón copiado',{exact:true}).waitFor();
        }else assert.equal(await bar.locator('.announcement-promo').count(),0);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(route==='/')await page.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-home.png`)});
        }catch(error){
          console.error(JSON.stringify({engine:engine.name(),width,url:page.url(),responses,errors,bar:await page.locator('.announcement-bar').innerText().catch(()=>''),season:await page.locator('html').getAttribute('data-season')}));
          await page.screenshot({path:path.join(screenshots,`${engine.name()}-${width}-failure.png`)});throw error;
        }
      }
      assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
      console.log(`PASS ${engine.name()} ${width}: real home/catalog/product promotion, copy, terms, layout and GET-only traffic`);
      await context.close();
    }finally{await browser.close();}
  }
  console.log('Screenshots: '+screenshots);
})().catch(error=>{console.error(error);process.exitCode=1;});
