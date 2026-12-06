const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const research=require('../../database/research/product-content-2026-12-05.json');
const identities=require('../../database/research/product-content-identities-2026-12-05.json');
const base=process.env.QA_BASE_URL||'http://127.0.0.1:4186';
const screenshots=fs.mkdtempSync(path.join(os.tmpdir(),'bloomskin-product-content-'));
const get=id=>research.products.find(row=>row.ids.includes(id));
const product=id=>({...identities.find(p=>p.id===id),...get(id),details:{...get(id).details},stock:5,precio_clp:19990,activo:true,publication_status:'published',usa_tonos:false,tonos:[],tonos_stock:{},resenas:0,estrellas:0,imagen_url:'/brand/bloomskin-logo.png'});
const fullFixture='Water, Glycerin, Niacinamide, Panthenol, 1,2-Hexanediol.';
const unsafeFixture='Water, Glycerin. <img src=x onerror="window.qaInjected=true"> <script>window.qaInjected=true</script> <a href="https://www.yesstyle.com/en/info.html/pid.123">Source</a> https://yesstyle.com.evil.example/en/info.html/pid.123 https://user:password@www.yesstyle.com/en/info.html/pid.123';
const longToken='PolymerQA'.repeat(70);
const paletteFixture=['NO1 All of Glitter',...Array.from({length:9},(_,i)=>'[QA pan '+(i+1)+'] Mica, Calcium Aluminum Borosilicate, Dimethicone, Titanium Dioxide, 1,2-Hexanediol. '+longToken),'NO3 All of Coralpink',...Array.from({length:9},(_,i)=>'[QA coral pan '+(i+1)+'] Talc, Mica, Silica, Iron Oxides (CI 77491), Dimethicone.')].join('\n');
const products=[
  {...product(129),details:{...get(129).details,ingredientes_completos:fullFixture}},
  {...product(79),details:{...get(79).details,ingredientes:'Base hidrocoloide; calamina y vitamina C como componentes destacados.',ingredientes_completos:''}},
  {...product(39),details:{...get(39).details,ingredientes:'Destacados: Glicerina.',ingredientes_completos:unsafeFixture}},
  {...product(58),details:{...get(58).details,ingredientes:'',ingredientes_completos:get(58).details.ingredientes.split('\n\n')[0]}},
  {...product(61),details:{...get(61).details,ingredientes_completos:paletteFixture}},
  {...product(80),details:{...get(80).details,ingredientes:'',ingredientes_completos:''}},
];

async function openIngredients(info){
  await info.locator('details.ingredients-section > summary').click();
  await info.getByRole('tablist',{name:'Ingredientes del producto',exact:true}).waitFor();
}

async function assertInternalTabs(info){
  assert.equal(await info.locator('a').count(),0,'Ingredient information must not link outside the store');
  assert.equal(await info.locator('.ingredient-note').count(),0);
  assert.doesNotMatch(await info.innerText(),/Este resumen no es la lista INCI completa|Ver lista INCI completa en YesStyle|INCI completo por sombra|https?:\/\//i);
}

async function assertSelected(info,label){
  const tab=info.getByRole('tab',{name:label,exact:true});
  assert.equal(await tab.getAttribute('aria-selected'),'true');
  assert.equal(await tab.getAttribute('tabindex'),'0');
  const panel=info.getByRole('tabpanel',{name:label,exact:true});
  await panel.waitFor({state:'visible'});
  assert.equal(await tab.getAttribute('aria-controls'),await panel.getAttribute('id'));
  assert.equal(await panel.getAttribute('aria-labelledby'),await tab.getAttribute('id'));
  assert.equal(await info.getByRole('tabpanel').count(),1,'Only the active panel is exposed');
  for(const other of await info.getByRole('tab').all()){
    if(await other.getAttribute('id')!==await tab.getAttribute('id'))assert.equal(await other.getAttribute('tabindex'),'-1');
  }
  return panel;
}

async function keyboardTabs(info,page){
  await info.getByRole('tab',{name:'Destacados',exact:true}).focus();
  for(const [key,label]of [['ArrowRight','Ingredientes completos'],['ArrowRight','Destacados'],['ArrowLeft','Ingredientes completos'],['Home','Destacados'],['End','Ingredientes completos']]){
    await page.keyboard.press(key);
    const panel=await assertSelected(info,label);
    assert.equal(await info.getByRole('tab',{name:label,exact:true}).evaluate(el=>el===document.activeElement),true,key+' must move focus with selection');
    assert.equal(await panel.getAttribute('tabindex'),'0');
  }
  await page.keyboard.press('Tab');
  assert.equal(await info.getByRole('tabpanel',{name:'Ingredientes completos',exact:true}).evaluate(el=>el===document.activeElement),true,'Tab must enter the selected panel');
}

async function assertWrapped(info,page,expected){
  const text=info.locator('.full-ingredient-list');
  assert.equal(await text.textContent(),expected,'Full ingredient strings must not be shortened');
  const layout=await text.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,height:el.getBoundingClientRect().height,clientHeight:el.clientHeight,scrollHeight:el.scrollHeight,lineHeight:parseFloat(getComputedStyle(el).lineHeight),whiteSpace:getComputedStyle(el).whiteSpace}));
  assert.ok(layout.width>0&&layout.scrollWidth<=layout.width+1,'Even uninterrupted ingredient names must wrap');
  assert.ok(layout.height>layout.lineHeight*2,'Long lists must occupy multiple lines');
  assert.ok(layout.scrollHeight<=layout.clientHeight+1,'The ingredient list must not be vertically clipped');
  assert.equal(layout.whiteSpace,'pre-line');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
}

(async()=>{
  const settings=await fetch(base+'/api/settings/site').then(r=>r.json());
  const engines=process.env.QA_WEBKIT_ONLY?[[webkit,{}]]:[[chromium,{executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'}],[webkit,{}]];
  const widths=process.env.QA_WIDTHS?process.env.QA_WIDTHS.split(',').map(Number):[320,390,768,1440];
  for(const [engine,launch]of engines){
    const browser=await engine.launch({headless:true,...launch});
    try{for(const width of widths){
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
        await openIngredients(info);
        const summary=await assertSelected(info,'Destacados');
        assert.equal(await summary.locator('p').textContent(),get(129).details.ingredientes.replace(/^Destacados:\s*/i,''));
        assert.equal((await summary.innerText()).includes(fullFixture),false,'The full list must not replace highlights');
        await keyboardTabs(info,page);
        assert.equal(await info.locator('.full-ingredient-list').textContent(),fullFixture);
        await assertInternalTabs(info);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await info.screenshot({path:path.join(screenshots,engine.name()+'-'+width+'-details.png')});

        await page.goto(base+'/producto/79',{waitUntil:'networkidle'});
        const pending=page.getByRole('region',{name:'Ficha del producto'});await openIngredients(pending);
        await pending.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
        const pendingPanel=await assertSelected(pending,'Ingredientes completos');
        assert.equal(await pendingPanel.locator('.ingredient-empty').textContent(),'Lista completa pendiente de confirmar.');
        assert.equal(await pendingPanel.locator('.full-ingredient-list').count(),0,'An explicit empty full field must not reuse its non-prefixed summary');
        await assertInternalTabs(pending);

        await page.goto(base+'/producto/80',{waitUntil:'networkidle'});
        const empty=page.getByRole('region',{name:'Ficha del producto'});await empty.waitFor();
        assert.equal(await empty.locator('.ingredients-section').count(),0,'No ingredient section is fabricated when both fields are empty');
        await empty.getByText(get(80).details.modo_uso,{exact:true}).waitFor();

        await page.goto(base+'/producto/39',{waitUntil:'networkidle'});
        const safe=page.getByRole('region',{name:'Ficha del producto'});await openIngredients(safe);
        await safe.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
        assert.equal(await safe.locator('.full-ingredient-list').textContent(),unsafeFixture);
        assert.equal(await safe.locator('img,script,a').count(),0,'HTML-like ingredients must be plain text, never markup or links');
        assert.equal(await page.evaluate(()=>Boolean(window.qaInjected)),false);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

        await page.goto(base+'/producto/58',{waitUntil:'networkidle'});
        const inci=page.getByRole('region',{name:'Ficha del producto'});await openIngredients(inci);
        assert.equal(await inci.getByRole('tab',{name:'Destacados',exact:true}).count(),0);
        const inciPanel=await assertSelected(inci,'Ingredientes completos');
        assert.equal(await inciPanel.locator('p').textContent(),products[3].details.ingredientes_completos);
        await inci.getByRole('tab',{name:'Ingredientes completos',exact:true}).focus();
        for(const key of ['ArrowRight','ArrowLeft','Home','End']){await page.keyboard.press(key);await assertSelected(inci,'Ingredientes completos');}
        await assertInternalTabs(inci);
        await inci.screenshot({path:path.join(screenshots,engine.name()+'-'+width+'-full-inci.png')});

        await page.goto(base+'/producto/61',{waitUntil:'networkidle'});
        const palettes=page.getByRole('region',{name:'Ficha del producto'});await openIngredients(palettes);
        await assertInternalTabs(palettes);
        await palettes.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
        await assertWrapped(palettes,page,paletteFixture);
        await palettes.screenshot({path:path.join(screenshots,engine.name()+'-'+width+'-palette-full-inci.png')});

        await page.goto(base+'/catalogo?brand='+encodeURIComponent(products[4].marca),{waitUntil:'networkidle'});
        const card=page.locator('.product-card').filter({hasText:products[4].nombre});await card.waitFor();
        await card.locator('.product-name').scrollIntoViewIfNeeded();const catalogUrl=page.url();
        await card.locator('.product-name').click();const modal=page.getByRole('dialog');await modal.waitFor();
        await page.waitForFunction(()=>document.body.classList.contains('quick-view-lock'));
        // Playwright may scroll the trigger during click; preserve the locked catalog position while reading.
        const catalogY=await page.evaluate(()=>scrollY);
        const quickInfo=modal.getByRole('region',{name:'Ficha del producto'});
        await quickInfo.getByText(get(61).details.modo_uso,{exact:true}).scrollIntoViewIfNeeded();
        await quickInfo.getByText(get(61).details.precauciones,{exact:true}).scrollIntoViewIfNeeded();
        await openIngredients(quickInfo);await keyboardTabs(quickInfo,page);
        await assertWrapped(quickInfo,page,paletteFixture);await assertInternalTabs(quickInfo);
        assert.equal(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
        assert.equal(page.url(),catalogUrl);
        const close=await modal.getByRole('button',{name:'Cerrar vista r\u00e1pida',exact:true}).boundingBox();
        assert.ok(close&&close.x>=0&&close.y>=0&&close.x+close.width<=width&&close.y+close.height<=844,'Close control must stay onscreen while reading');
        await page.screenshot({path:path.join(screenshots,engine.name()+'-'+width+'-quick-view.png')});
        await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
        assert.equal(page.url(),catalogUrl);const restoredY=await page.evaluate(()=>scrollY);assert.ok(Math.abs(restoredY-catalogY)<3,'Catalog scroll changed from '+catalogY+' to '+restoredY+' after reading the full list');
        await card.locator('.product-name').click();await modal.waitFor();
        const reopened=modal.getByRole('region',{name:'Ficha del producto'});await openIngredients(reopened);
        await assertSelected(reopened,'Destacados');
        await modal.getByRole('button',{name:'Ver detalle completo',exact:true}).click();
        await page.waitForURL('**/producto/61*');await modal.waitFor({state:'hidden'});
        const detail=page.getByRole('region',{name:'Ficha del producto'});await detail.waitFor();
        await openIngredients(detail);await detail.getByRole('tab',{name:'Ingredientes completos',exact:true}).click();
        assert.equal(await detail.locator('.full-ingredient-list').textContent(),paletteFixture);
        assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
        console.log('PASS '+engine.name()+' '+width+': internal tabs, keyboard/ARIA, pending/empty/full-only states, safe text, long wrapped lists, quick view and preserved catalog/detail');
      }catch(error){console.error({errors,writes,url:page.url()});await page.screenshot({path:path.join(screenshots,engine.name()+'-'+width+'-failure.png')});throw error;}
      finally{await context.close();}
    }}finally{await browser.close();}
  }
  console.log('Screenshots: '+screenshots);
})().catch(error=>{console.error(error);process.exitCode=1;});
