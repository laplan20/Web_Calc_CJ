const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto'),Module=require('node:module');
const fixture=require('./tests/fixtures/github-method-baseline.json');
const hash=s=>crypto.createHash('sha256').update(s.replace(/\r\n/g,'\n')).digest('hex');
// Permit only the reviewed render-registration edits, then compare every other
// byte with GitHub. Formula/catalog baselines below remain unchanged.
const renderRefactor=require('./tests/fixtures/ui-render-refactor.json');
const lifecycleRefactor=require('./tests/fixtures/ui-lifecycle-refactor.json');
function originalUI(file){
 let source=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 // Restore only the approved client presentation bridge before comparing the old layout.
 for(const patch of require('./tests/fixtures/quote-measure-ui-edit.json')[file]||[]){
  assert.equal(source.split(patch.current).length,2,'Reviewed measured quote presentation: '+file);
  source=source.replace(patch.current,patch.previous);
 }

 for(const patch of [...(require('./tests/fixtures/installation-ui-edits.json')[file]||[])].reverse()){
  assert.equal(source.split(patch.current).length,2,'Reviewed installation presentation: '+file);
  source=source.replace(patch.current,patch.previous);
 }
 // Authorized workspace presentation changes are checked exactly before restoring
 // the original lifecycle offsets. Financial and storage baselines remain intact.
 for(const patch of [...(require('./tests/fixtures/workspace-ux-edits.json')[file]||[])].reverse()){
  assert.equal(source.split(patch.current).length,2,'Reviewed workspace presentation: '+file);
  source=source.replace(patch.current,patch.previous);
 }
 for(const [previous,current] of require('./tests/fixtures/local-storage-copy.json')[file]||[]){
  assert.ok(source.includes(current),'Reviewed local storage description: '+file);
  source=source.replaceAll(current,previous);
 }
 // The material import entry changes only the catalog toolbar, not the restored method.
 if(file==='dist/app.js'){
  const entry='<button onclick="materialImportDialog()">Загрузить материалы JSON</button>';
  assert.equal(source.split(entry).length,2,'Single material import entry');
  source=source.replace(entry,'');
  const create='<button onclick="materialEditor()">Новый материал</button>';
  assert.equal(source.split(create).length,2,'Single local material editor entry');
  source=source.replace(create,'');
  const edit="${isFull&&c.kind==='material'?`<button onclick=\"materialEditor('${esc(c.id)}')\">Изменить</button>`:''}";
  assert.equal(source.split(edit).length,2,'Single material row editor action');
  source=source.replace(edit,'');
 }
 for(const edits of [lifecycleRefactor,renderRefactor])for(const patch of [...(edits[file]||[])].reverse()){
   assert.equal(source.slice(patch.start,patch.end),patch.current,'Reviewed lifecycle/render edit: '+file);
   source=source.slice(0,patch.start)+patch.previous+source.slice(patch.end);
  }
 return file==='dist/app.js'?source.replaceAll('.format(x===0?0:x)','.format(x)'):source;
}
for(const [file,expected]of Object.entries(fixture.ui))assert.equal(hash(originalUI(file)),expected,'Original GitHub UI: '+file);
const html=fs.readFileSync('dist/index.html','utf8');
for(const old of ['cost-v2-ui.js','cost-v2.css','cost-v2-reference.js','comfortable-ui.js'])assert.ok(!html.includes(old)&&!fs.existsSync('dist/'+old),'Retired UI must not be loaded or published: '+old);
assert.equal(hash(fs.readFileSync('dist/engine.js','utf8').replace(/^ if\(s.engineVersion==='production-v2'.*\r?\n/m,'')),fixture.engine,'GitHub formulas stay unchanged');
assert.equal(hash(fs.readFileSync('dist/review-core.js','utf8').replace("if(['production-v1','production-v2'].includes(s.engineVersion))","if(s.engineVersion==='production-v1')")),fixture.review,'GitHub price and review rules stay unchanged');
const catalog=structuredClone(require('./dist/production-catalog.js'));
for(const o of catalog.operations){delete o.cost_model.unit_cost;delete o.cost_model.labor_cost_per_person_hour;for(const key of ['unit_planned_cost','cost_per_person_hour','cost_per_machine_hour'])if(o.parameters?.[key]){delete o.parameters[key].value;delete o.parameters[key].refresh_source;}}
delete catalog.panelSaw.operator_cost;delete catalog.panelSaw.helper_cost;
assert.equal(hash(JSON.stringify(catalog)),fixture.nonPriceProductionCatalog,'Only monetary production fields may differ from GitHub');
const harness=fs.readFileSync('production-ui-check.cjs','utf8'),boundary=harness.indexOf('\nrun(`');
assert.ok(boundary>0);
const scenarios=`
assert.equal(run('typeof v2Enable'), 'undefined');assert.equal(run('typeof v2Start'),'undefined');
assert.equal(run('typeof comfortableSetQuantity'),'undefined');
assert.equal(run('CostEngine.SUPPORTED_VERSIONS.includes("production-v2")'),false);
run('state=blank();state.lines=[{...lineFrom(CATALOG.find(c=>c.kind==="material")),id:"original-material",qty:2,price:10,confirmed:true}];const originalGitHub=structuredClone(state);state=CostEngineV2.migrate(state,"retired-order");state.costV2.resources["legacy-original-material"].rate=99;state.costV2.pricing={mode:"markup",percent:"0.4",discount:"0",output_vat_rate:"0",tax_policy_confirmed:true};state.costV2.resources["legacy-original-material"].purchase={price_includes_vat:false,input_vat_deductible:false,vat_rate:0};const originalV2=structuredClone(state);');
run('render();');assert.ok(elements.get('app').innerHTML.includes('Только просмотр'));
assert.ok(!elements.get('app').innerHTML.includes('v2EditOperation'));
const before=run('JSON.stringify(state)');
run('const originalSet=localStorage.setItem;localStorage.setItem=()=>{throw Error("quota")};retiredV2Restore();localStorage.setItem=originalSet;');
assert.equal(run('JSON.stringify(state)'),before,'No conversion when backup cannot be written');
const rawDrafts=store.get('izdelie-working-drafts-v1');
run('let failState=true;localStorage.setItem=(k,v)=>{if(k==="izdelie-state"&&failState){failState=false;throw Error("quota")};originalSet(k,v)};retiredV2Restore();localStorage.setItem=originalSet;');
assert.equal(run('JSON.stringify(state)'),before,'Failed state write leaves v2 intact');
assert.equal(store.get('izdelie-working-drafts-v1'),rawDrafts,'Failed state write rolls back draft map');
run('retiredV2Restore();');
assert.equal(run('state.engineVersion'),'cost-review-v1');
assert.equal(run('state.costV2'),undefined);
assert.equal(run('JSON.stringify(state.lines)'),run('JSON.stringify(originalGitHub.lines)'),'Original quantities and price snapshots preserved');
assert.equal(run('state.libraryId'),undefined,'Restoration starts a separate working copy');
const backups=JSON.parse(store.get('izdelie-working-drafts-v1'));
assert.deepEqual(Object.entries(backups).find(([id])=>id.startsWith('retired-v2-'))[1].calculation,JSON.parse(run('JSON.stringify(originalV2)')),'Full v2 data remains recoverable');
run('state=structuredClone(originalV2);const oldResult=CostEngine.calculate(state);state.archive={version:1,engineVersion:state.engineVersion,signature:CalculationArchive.signature(state),savedAt:"2026-11-24T00:00:00Z",result:structuredClone(oldResult)};const archivedV2=structuredClone(state);DomainSchema.calculation(state);render();');
assert.equal(run('JSON.stringify(CalculationArchive.result(state))'),run('JSON.stringify(archivedV2.archive.result)'));
run('state.costV2.resources["legacy-original-material"].rate=123;state=structuredClone(archivedV2);');
assert.equal(run('CostEngine.SUPPORTED_VERSIONS.includes(state.engineVersion)'),false);
assert.throws(()=>run('CalculationArchive.capture(state)'),/неизвестную/);
run('quoteDraft=newQuoteDraft();quoteDraft.items=[{id:uid(),name:"Архив",qty:1,override:null,calculation:structuredClone(state)}];');
assert.ok(run('BusinessCore.quoteTotals(quoteDraft,CostEngine.calculate).errors.some(x=>x.includes("production-v2 отключена"))'));
assert.equal(run('retiredV2Original({...originalV2,vat:0,overhead:0,transport:0,costV2:{...originalV2.costV2,audit:[{action:"explicit_migration",from:"production-v1"}]}}).engineVersion'),'production-v1','Keep original production method even with materials only');
assert.throws(()=>run('retiredV2Original({...originalV2,costV2:{...originalV2.costV2,audit:[{action:"explicit_migration",from:"future-method"}]}})'),/Неизвестная исходная методика/);
run('const issued={id:uid(),version:1,status:"saved",document:{number:"OLD",items:[],total:123,tax:0}};writeJSON(QUOTES_KEY,[issued]);');
const issuedBefore=store.get('izdelie-quotes-v2');run('retiredV2Restore();');assert.equal(store.get('izdelie-quotes-v2'),issuedBefore,'Issued quotes stay untouched');
run('state=blank();');for(const n of [0,1,2,3,4,19]){run('go('+n+')');assert.ok(!elements.get('app').innerHTML.includes('CJ Cost Model v2'));}
console.log('GitHub rollback: original UI/formulas/norms, price-only catalog updates, disabled v2 editing, full backups, storage rollback, archived totals and issued quotes passed.');
`;
const check=new Module(__filename+'-harness',module);check.filename=__filename+'-harness';check.paths=module.paths;check._compile(harness.slice(0,boundary)+scenarios,check.filename);
