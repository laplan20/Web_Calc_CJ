/* Optional real-browser regression. PLAYWRIGHT_MODULE may point at a bundled runtime. */
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const root=path.resolve(__dirname,'../dist'),mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
 const server=http.createServer((req,res)=>{const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}fs.readFile(file,(error,body)=>{if(error){res.writeHead(404).end();return}res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream'});res.end(body)})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage(),errors=[],api=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().includes('/api/'))api.push(r.url())});
  await page.goto(url);await page.evaluate(()=>materialDatabaseReady);
  await page.evaluate(()=>localStorage.setItem(MaterialImportCore.KEY,JSON.stringify([{id:'legacy:1',name:'Прежний материал',unit:'шт.',price:null}])));
  await page.reload();await page.evaluate(()=>materialDatabaseReady);
  assert.equal(await page.evaluate(()=>materialLocal.rows.find(r=>r.id==='legacy:1').price),null);assert.equal(await page.evaluate(()=>localStorage.getItem(MaterialImportCore.KEY)),null);
  const rows=Array.from({length:12000},(_,i)=>({id:'large:'+i,name:'Большая база '+i,unit:'шт.',price:i===0?null:i===1?0:i,source:'Тестовый прайс',note:'Тест '.repeat(110)})),buffer=Buffer.from(JSON.stringify(rows));assert.ok(buffer.length>5*1024*1024);
  await page.evaluate(()=>{state=blank();state.name='До восстановления';state.lines=[{...lineFrom(CATALOG.find(r=>r.kind==='material')),qty:2,price:50}];window.originalCalculation=JSON.stringify(state);materialImportDialog()});
  await page.locator('#materialImportFile').setInputFiles({name:'large.json',mimeType:'application/json',buffer});await page.waitForFunction(()=>pendingMaterialImport!==null);
  await page.evaluate(()=>materialImportApply());assert.equal(await page.evaluate(()=>materialLocal.rows.length),12001);assert.equal(await page.evaluate(()=>JSON.stringify(state)===window.originalCalculation),true);
  assert.equal(await page.evaluate(()=>CATALOG.find(r=>r.id==='large:0').price),null);assert.equal(await page.evaluate(()=>CATALOG.find(r=>r.id==='large:1').price),0);
  await page.reload();await page.evaluate(()=>materialDatabaseReady);assert.equal(await page.evaluate(()=>materialLocal.rows.length),12001);
  // A second tab changes the revision while the first tab's import preview is open.
  await page.evaluate(()=>materialImportDialog());await page.locator('#materialImportFile').setInputFiles({name:'one.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{...rows[1],price:99}]))});await page.waitForFunction(()=>pendingMaterialImport!==null);
  const other=await context.newPage();await other.goto(url);await other.evaluate(()=>materialDatabaseReady);await other.evaluate(async()=>{const s=await materialDatabase.snapshot();s.rows.find(r=>r.id==='large:1').price=7;await materialDatabase.commit(s.rows,s.revision)});
  await page.evaluate(()=>materialImportApply());assert.match(await page.locator('#materialImportPreview').textContent(),/другой вкладке/);await other.close();
  await page.evaluate(()=>materialImportRefresh());assert.equal(await page.evaluate(()=>CATALOG.find(r=>r.id==='large:1').price),7);
  // Existing IDs with spaces must round-trip. Unknown price and explicit zero stay distinct.
  await page.evaluate(()=>materialEditor('Насыпные материалы:3'));await page.locator('#mat-price').fill('0');await page.evaluate(()=>materialEditorSave({preventDefault(){}}));assert.equal(await page.evaluate(()=>CATALOG.find(r=>r.id==='Насыпные материалы:3').price),0);
  await page.evaluate(()=>{state.name='Состояние в копии';quoteDraft.subject='Черновик в копии';window.testBackup=null});
  const stats=await page.evaluate(async()=>{window.testBackup=await createLocalBackup();return {rows:window.testBackup.materials.length,bytes:new Blob([JSON.stringify(window.testBackup)]).size,keys:Object.keys(window.testBackup.data)}});
  assert.ok(stats.bytes>5*1024*1024);assert.ok(stats.keys.includes('izdelie-state'));assert.ok(stats.keys.includes('izdelie-quote-draft-v2'));
  await page.evaluate(()=>{state.name='После копии';persist();quoteDraft.subject='После копии';saveDraft()});
  await page.evaluate(()=>fullBackupImportDialog());
  const backupBuffer=Buffer.from(await page.evaluate(()=>JSON.stringify(window.testBackup)));
  await page.locator('input[aria-label="Полная резервная копия"]').setInputFiles({name:'full-backup.json',mimeType:'application/json',buffer:backupBuffer});
  await page.waitForFunction(()=>pendingLocalRestore!==null);await page.evaluate(()=>applyLocalRestore());
  assert.equal(await page.evaluate(()=>state.name),'Состояние в копии');assert.equal(await page.evaluate(()=>quoteDraft.subject),'Черновик в копии');
  await page.evaluate(()=>undoLocalRestore());assert.equal(await page.evaluate(()=>state.name),'После копии');assert.equal(await page.evaluate(()=>quoteDraft.subject),'После копии');
  const rollback=await page.evaluate(async()=>{const before=localStorageSnapshot(),s=await materialImportRefresh(),rows=JSON.stringify(s.rows),set=Storage.prototype.setItem;let once=true;Storage.prototype.setItem=function(k,v){if(k==='izdelie-state'&&once){once=false;throw Error('Test quota')}return set.call(this,k,v)};let rejected=false;try{await replaceLocalData(window.testBackup,s.revision)}catch{rejected=true}finally{Storage.prototype.setItem=set}const after=await materialDatabase.snapshot();return {rejected,storage:JSON.stringify(localStorageSnapshot())===JSON.stringify(before),materials:JSON.stringify(after.rows)===rows,journal:!!after.restoreJournal}});
  assert.deepEqual(rollback,{rejected:true,storage:true,materials:true,journal:false});
  assert.equal(await page.evaluate(()=>{const b=structuredClone(window.testBackup);b.data['izdelie-state']='{}';try{LocalBackupCore.validate(b);return false}catch{return true}}),true);
  // Recovery after an interrupted cross-storage restore, before the next app start.
  await page.evaluate(async()=>{const s=await materialImportRefresh(),storage=localStorageSnapshot();await materialDatabase.commit([] ,s.revision,{restoreJournal:{storage,materials:s.rows}});localStorage.setItem('izdelie-state',JSON.stringify({...state,name:'Незавершённое восстановление'}))});
  await page.reload();await page.evaluate(()=>materialDatabaseReady);assert.equal(await page.evaluate(()=>state.name),'После копии');assert.equal(await page.evaluate(()=>!!materialLocal.restoreJournal),false);assert.ok(await page.evaluate(()=>materialLocal.rows.length>12000));
  await page.evaluate(()=>go(6));await page.screenshot({path:'outputs/local-materials-desktop.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.evaluate(()=>go(17));await page.screenshot({path:'outputs/local-storage-mobile.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);assert.deepEqual(api,[]);
  console.log('PASS: real IndexedDB migration; '+Math.round(buffer.length/1024/1024)+' MiB / 12,000-row import; reload; zero/null; existing IDs; multi-tab CAS; complete backup; restore/undo; quota rollback; crash recovery; narrow screen; no API requests.');
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
