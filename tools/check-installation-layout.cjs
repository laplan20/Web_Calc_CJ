// Real browser check on synthetic data only. Start preview-server.cjs after building.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
let playwright;try{playwright=require('playwright')}catch{playwright=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'))}
const project=path.resolve(__dirname,'..'),out=path.join(project,'outputs','installation-layout');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await playwright.chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4188',{waitUntil:'networkidle'});
  await page.evaluate(()=>{
   state=blank();Object.assign(state,{name:'Проверка монтажной сметы',engineVersion:'production-v1',qty:3,markup:40,overhead:0,transport:0,vat:0,requiredServices:{installation:true},installationSpec:{notes:'Крепление к подготовленному бетонному основанию',reviewed:false}});
   const d=PRODUCTION_CATALOG.operations.find(x=>x.scope==='site_installation'&&x.calculation_method==='direct_unit_rate');
   state.lines=[ProductionModelCore.makeLine(d,'demo-install-work',{quantity:3}),{...lineFrom(),id:'demo-anchors',kind:'material',name:'Анкер для установки М12',qty:8,price:120,pack:4,scope:'batch',installation:true,group:'Монтаж'},{...lineFrom(),id:'demo-factory',kind:'material',name:'Материал для изготовления',qty:1,price:100,scope:'batch'}];persist();go(19);
  });
  assert.ok(await page.locator('.installation-materials').innerText().then(t=>t.includes('Анкер для установки М12')&&!t.includes('Материал для изготовления')));
  const before=await page.evaluate(()=>CostEngine.calculate(state).total);
  await page.locator('.installation-materials').getByRole('button',{name:'Свой крепёж / материал',exact:true}).click();
  assert.equal(await page.locator('#line-installation').isChecked(),true);assert.equal(await page.locator('#l-scope').inputValue(),'batch');
  await page.locator('#l-name').fill('Химический состав для установки анкеров');await page.locator('#l-qty').fill('2');await page.locator('#l-price').fill('90');
  await page.locator('#modal').getByRole('button',{name:'Применить',exact:true}).click();
  const saved=await page.evaluate(()=>({line:state.lines.find(l=>l.name==='Химический состав для установки анкеров'),total:CostEngine.calculate(state).total}));
  assert.equal(saved.line.installation,true);assert.equal(saved.line.scope,'batch');assert.equal(saved.total,Math.round((before+252)*100)/100);
  assert.equal(await page.locator('.installation-materials tbody tr').count(),2);
  await page.locator('.installation-materials').getByRole('button',{name:'Добавить из справочника',exact:true}).click();
  await page.locator('#modal').getByRole('button',{name:'Расширенный справочник',exact:true}).click();await page.locator('#search').fill('анкер');
  await page.locator('#results').getByRole('button',{name:'＋ Добавить',exact:true}).first().click();
  assert.equal(await page.locator('#line-installation').isChecked(),true);assert.equal(await page.locator('#l-scope').inputValue(),'batch');
  await page.locator('#modal').getByRole('button',{name:'Закрыть',exact:true}).click();
  assert.equal(await page.evaluate(()=>state.lines.length),4,'Cancel must not insert the catalog draft');
  await page.reload({waitUntil:'networkidle'});await page.evaluate(()=>go(19));await page.locator('main').focus();
  assert.equal(await page.locator('.installation-materials tbody tr').count(),2,'Purpose survives reload');
  await page.screenshot({path:path.join(out,'desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Installation page must fit 390px');
  await page.screenshot({path:path.join(out,'mobile.png'),fullPage:true});
  await page.evaluate(()=>go(4));assert.equal(await page.locator('.installation-estimate').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Estimate must fit 390px');
  const html=await page.evaluate(()=>InternalReport.html(InternalReport.model(state,CostEngine.calculate(state))));
  const reportPage=await browser.newPage({viewport:{width:1032,height:692}});
  await reportPage.goto('http://127.0.0.1:4188');await reportPage.setContent(html);await reportPage.emulateMedia({media:'print'});await reportPage.evaluate(()=>document.fonts.ready);
  const mounting=reportPage.locator('.category-detail').filter({has:reportPage.getByRole('heading',{name:'Монтажные работы',exact:true})});
  assert.ok((await mounting.innerText()).includes('Анкер для установки М12'));assert.ok((await mounting.innerText()).includes('Химический состав для установки анкеров'));
  assert.ok(!(await mounting.innerText()).includes('Материал для изготовления'));
  await reportPage.pdf({path:path.join(out,'mounting.pdf'),preferCSSPageSize:true,printBackground:true});
  fs.writeFileSync(path.join(out,'mounting.html'),html);
  // Legacy UI uses the same subsection and keeps per-unit/batch inputs.
  await page.evaluate(()=>{state=blank();state.lines=[{...lineFrom(),kind:'material',id:'legacy-anchor',name:'Анкер старой методики',qty:4,price:20,scope:'batch',installation:true}];go(19)});
  assert.ok((await page.locator('.installation-materials').innerText()).includes('Анкер старой методики'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  console.log('PASS: browser load, mounting manual/catalog inputs, cancel, batch totals once, reload, separate result, PDF grouping, legacy and 390px without overflow.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
