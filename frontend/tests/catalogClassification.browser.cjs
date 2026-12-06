const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium, webkit} = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const manifest = require('../../database/research/skin-classification-2026-11-30.json');
const baseUrl = process.env.CATALOG_QA_URL || 'http://127.0.0.1:3000';
const screenshots = fs.mkdtempSync(path.join(os.tmpdir(), 'bloomskin-classification-'));

(async () => {
  const {matchesProductAttributes} = await import('../src/utils/catalogFilters.mjs');
  for (const [name,engine,width] of [['chromium',chromium,1440],['webkit',webkit,390]]) {
    const executablePath = name === 'chromium'
      ? process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
      : process.env.WEBKIT_PATH;
    const browser = await engine.launch({headless:true,timeout:30000,...(executablePath?{executablePath}:{})});
    try {
      const context = await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce',...(width<721?{isMobile:true,hasTouch:true,deviceScaleFactor:2}:{})});
      // Production smoke: no login, cart actions, admin calls or write requests.
      await context.route(url=>url.pathname.startsWith('/api/'), route => ['GET','HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
      const response = await context.request.get(`${baseUrl}/api/productos`);
      assert.equal(response.status(),200);
      const products = await response.json();
      for (const row of manifest.products.filter(row=>row.status==='verified')) {
        for (const id of row.ids) {
          const product = products.find(product=>product.id===id);
          assert.ok(product,`public product ${id} exists`);
          for (const [field,codeField,dictionary] of [['tipos_piel','skin',manifest.taxonomy.skin],['necesidades','needs',manifest.taxonomy.needs]]) {
            for (const code of row[codeField].split(',').filter(Boolean)) assert.ok(product[field].includes(dictionary[code]),`${id}: ${dictionary[code]} persisted`);
          }
          assert.equal(Object.hasOwn(product,'costs_json'),false);
          assert.equal(Object.hasOwn(product,'costs'),false);
        }
      }
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const errors = [];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(`${baseUrl}/catalogo`,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(count=>document.querySelectorAll('.product-card').length===count,products.length);
      const openFilters = async () => {
        if (!await page.getByLabel('Tipo de piel',{exact:true}).isVisible()) await page.getByRole('button',{name:/Filtros y orden/}).click();
      };
      for (const [skin,need,requiredId] of [
        ['seca','hidratacion'],['sensible','calma y rojeces'],['grasa','poros y exceso de sebo'],
        ['seca','barrera cutanea',48],['sensible','imperfecciones',67],
        ['grasa','limpieza y desmaquillado',82],['normal','hidratacion',113],
        ['sensible','lineas finas y firmeza',130],['mixta','proteccion solar',155],
      ]) {
        await openFilters();
        await page.getByLabel('Tipo de piel',{exact:true}).selectOption(skin);
        await page.getByLabel('Necesidad',{exact:true}).selectOption(need);
        await page.waitForURL(url=>url.searchParams.get('skin')===skin&&url.searchParams.get('need')===need);
        const expected = products.filter(product=>matchesProductAttributes(product,skin,need));
        assert.ok(expected.length>0);
        if(requiredId)assert.ok(expected.some(product=>product.id===requiredId),`Updated product ${requiredId} must match ${skin} + ${need}`);
        await page.waitForFunction(count=>document.querySelectorAll('.product-card').length===count,expected.length);
        assert.deepEqual((await page.locator('.product-card .product-name').allTextContents()).map(value=>value.trim()).sort(),expected.map(product=>product.nombre.trim()).sort());
        await page.reload({waitUntil:'domcontentloaded'});
        await page.waitForFunction(count=>document.querySelectorAll('.product-card').length===count,expected.length);
        await openFilters();
        assert.equal(await page.getByLabel('Tipo de piel',{exact:true}).inputValue(),skin);
        assert.equal(await page.getByLabel('Necesidad',{exact:true}).inputValue(),need);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        console.log(`${name} ${width}px: ${skin} + ${need}, ${expected.length} real products, URL reload OK`);
      }
      await page.screenshot({path:path.join(screenshots,`${name}-${width}.png`)});
      await page.getByRole('button',{name:'Limpiar filtros',exact:true}).click();
      await page.waitForFunction(count=>document.querySelectorAll('.product-card').length===count,products.length);
      assert.deepEqual(errors,[]);
      await context.close();
    } finally { await browser.close(); }
  }
  console.log(`Read-only catalog classification smoke passed. Screenshots: ${screenshots}`);
})().catch(error=>{console.error(error);process.exitCode=1;});
