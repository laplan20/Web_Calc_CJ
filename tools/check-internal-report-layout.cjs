// Optional real Chromium print regression. Uses installed/bundled Playwright; no downloads.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const project=path.resolve(__dirname,'..');
const {spawnSync}=require('node:child_process');
let playwright;try{playwright=require('playwright')}catch{playwright=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'))}
require('../dist/domain-schema.js');require('../dist/operations-core.js');
const engine=require('../dist/engine.js');require('../dist/review-core.js');
const report=require('../dist/internal-report.js');
const output=path.join(project,'outputs','internal-report-layout');fs.mkdirSync(output,{recursive:true});
const longNames=['Производство (слесарные и сварочные работы) металлоконструкций навеса',
 'Поликарбонат сплошной (монолитный), защитное покрытие, толщина 8 мм, лист 2050 × 3050 мм',
 'Комплектующие и крепления для установки металлических опор на подготовленное основание',
 'Обработка и окраска металлоконструкций с подготовкой поверхности по согласованному образцу',
 'Доставка и разгрузка крупногабаритного изделия на объекте заказчика'];
function fixture(groups,extra={},missing=false){
 const names=['Общее изделие','Материалы из заказов поставщикам','Проектирование','Монтаж и доставка','Комплектующие и крепёж'];
 const s={name:'Проверка печати навеса',code:'PRINT-QA',projectName:'Демонстрационный проект',client:'Объект для проверки вёрстки',qty:1,overhead:7,transport:6,royalty:5,markup:40,markupBase:'cost',vat:22,lines:[],...extra};
 for(let g=0;g<groups;g++)for(let i=0;i<8;i++)s.lines.push({id:g+'-'+i,name:longNames[i%longNames.length]+' / '+(i+1),group:names[g],kind:g?'work':'material',costCategory:['material','production','design','installation','delivery'][g],unit:'шт.',qty:1,price:20000+g*1000+i*100,scope:'unit',reserve:0,pack:1,allocation:'share',confirmed:true});
 if(missing)s.lines[0].price=null;
 return report.model(s,engine.calculate(s),'2026-12-03T00:00:00Z');
}
const cases={four:fixture(3),six:fixture(5),image:fixture(3,{productImage:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#ededed"/><path d="M20 140V50H180V140M10 50L100 10L190 50" fill="none" stroke="#555" stroke-width="8"/></svg>')}),partial:fixture(3,{},true)};
cases.client=structuredClone(cases.image);cases.client.dashboard.client=[{name:'Готовая доставка',amount:150000}];cases.client.dashboard.metrics[3][1]=null;
cases.sixclient=structuredClone(cases.six);cases.sixclient.dashboard.client=[{name:'Готовая доставка',amount:150000}];cases.sixclient.dashboard.metrics[3][1]=null;
cases.one=fixture(1,{overhead:0,transport:0,royalty:0});
cases.two=fixture(2,{overhead:0,transport:0,royalty:0});
(async()=>{
 const browser=await playwright.chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1032,height:692}});
  for(const [name,m]of Object.entries(cases)){
   let html=report.html(m);
   for(const font of ['MedeoSans-Regular.ttf','MedeoSans-Bold.ttf'])html=html.replaceAll('/'+font,'data:font/ttf;base64,'+fs.readFileSync(path.join(project,'dist',font)).toString('base64'));
   fs.writeFileSync(path.join(output,name+'.html'),html);
   await page.setContent(html);await page.emulateMedia({media:'print'});
   await page.evaluate(async()=>{await Promise.all(['400 11pt "Medeo Report"','700 11pt "Medeo Report"'].map(f=>document.fonts.load(f)));await document.fonts.ready;await Promise.all(Array.from(document.images,i=>i.decode()))});
   const layout=await page.evaluate(()=>({sheet:document.querySelector('.dashboard-page').getBoundingClientRect().height,chart:document.querySelector('.cost-bars').getBoundingClientRect().height,ready:document.querySelector('.cost-bars').dataset.ready==='true',bars:Array.from(document.querySelectorAll('.cost-bar-fill'),e=>({amount:+e.dataset.amount,height:e.getBoundingClientRect().height,track:e.parentElement.getBoundingClientRect().height,segments:Array.from(e.querySelectorAll('.cost-segment'),s=>({amount:+s.dataset.amount,height:s.getBoundingClientRect().height,label:s.textContent}))}))}));
   console.log(name,JSON.stringify({sheet:layout.sheet,ready:layout.ready,bars:layout.bars.length}));
   for(const bar of layout.bars)for(const segment of bar.segments)assert.ok(segment.label===''||/^\d+\.\d+ · [\d,<]+%$/.test(segment.label),'Legend codes and percentages inside segments');
   assert.equal(layout.bars.length,4);
   if(layout.ready){const max=layout.bars.reduce((a,b)=>a.amount>b.amount?a:b);for(const bar of layout.bars)assert.ok(Math.abs(bar.height/max.height-bar.amount/max.amount)<.002,'Bar proportions must match amounts');}
   if(layout.ready)for(const bar of layout.bars){assert.ok(Math.abs(bar.segments.reduce((n,s)=>n+s.amount,0)-bar.amount)<.01);for(const segment of bar.segments)assert.ok(Math.abs(segment.height/bar.height-segment.amount/bar.amount)<.003,'Segment height must match its amount');}
   else assert.ok(layout.bars.every(b=>b.height===0),'Incomplete data must not produce comparative bars');
   await page.pdf({path:path.join(output,name+'.pdf'),preferCSSPageSize:true,printBackground:true});
   if(process.argv.includes('--check'))assert.ok(layout.sheet<=691.65,name+': dashboard exceeds the landscape A4 content height');
  }
  await page.addStyleTag({content:'@page{margin:0}@page dashboard{margin:0}'});
  const borderless=await page.evaluate(()=>({left:parseFloat(getComputedStyle(document.body).paddingLeft),top:parseFloat(getComputedStyle(document.querySelector('.dashboard-page')).paddingTop)}));
  assert.ok(borderless.left>=22&&borderless.top>=22,'Internal gutters survive borderless print');
  await page.pdf({path:path.join(output,'borderless.pdf'),preferCSSPageSize:true,printBackground:true});
  console.log('PASS: borderless printing retains internal gutters');
  await page.emulateMedia({media:'screen'});await page.setViewportSize({width:390,height:844});
  const mobile=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
  assert.ok(mobile.scroll<=mobile.width,'Narrow screen must not overflow');
  console.log('PASS: 390px screen without horizontal overflow');
 }finally{await browser.close()}
 if(process.argv.includes('--check')){
  const python=process.env.REPORT_PYTHON||path.resolve(path.dirname(process.execPath),'../../python/python.exe');
  const checked=spawnSync(python,[path.join(__dirname,'check-internal-report-pages.py')],{encoding:'utf8'});
  process.stdout.write(checked.stdout||'');if(checked.error||checked.status!==0)throw checked.error||Error(checked.stderr);
 }
})().catch(e=>{console.error(e);process.exitCode=1});
