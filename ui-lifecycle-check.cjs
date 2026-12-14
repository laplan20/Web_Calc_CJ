const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const lifecycle=require('./dist/ui-lifecycle-core.js').create(),screens=require('./dist/ui-screens.js');
const events=[],receiver={id:1};
lifecycle.use('save','outer',20,function(next,value){assert.equal(this,receiver);events.push('before:'+value);const result=next();events.push('after');return result;});
lifecycle.use('save','inner',10,function(next){events.push('inner');return next();});
lifecycle.use('open','inner',10,()=>false);
assert.equal(lifecycle.run('save',function(value){assert.equal(this,receiver);events.push('base:'+value);return false;},receiver,['value']),false);
assert.deepEqual(events,['before:value','inner','base:value','after']);
assert.equal(lifecycle.run('open',()=>{throw Error('Intercepted base called');},null,[]),false);
assert.throws(()=>lifecycle.use('save','inner',30,()=>{}),/Duplicate/);
lifecycle.use('save','late',30,()=>17);
assert.equal(lifecycle.run('save',()=>0,null,[]),17);
assert.throws(()=>lifecycle.list(''),/Invalid/);
assert.equal(screens.ids.length,22);assert.equal(new Set(screens.ids).size,22);
for(const id of [3,20,0,19,21])assert.equal(screens.canRestore(id),true);
for(const id of [10,-1,22,'3'])assert.equal(screens.canRestore(id),false);
assert.equal(screens.phase(20),2);assert.equal(screens.phase(21),2);assert.equal(screens.phase(3),4);
let routed=0;const scope={renderResult:()=>routed++};assert.equal(screens.render(4,scope),true);scope.renderResult=()=>routed+=2;screens.render(4,scope);assert.equal(routed,3);
assert.equal(screens.render(0,scope),false);assert.equal(screens.render('4',scope),false);
assert.throws(()=>screens.render(20,{}),/Missing screen/);
assert.ok(Object.isFrozen(screens.groups[0][1]));
// Frozen IDs/time make this an equivalence check against the pre-refactor UI,
// including saved drafts and archive signatures, rather than a second formula.
const RealDate=Date;
class FixedDate extends RealDate{constructor(...args){super(...(args.length?args:['2026-12-03T00:00:00.000Z']));}static now(){return 1796256000000;}}
let sequence=0;
const nativeRequire=require;
function frozenRequire(name){if(name==='node:crypto')return {...nativeRequire(name),randomUUID:()=>('00000000-0000-4000-8000-'+String(++sequence).padStart(12,'0'))};return nativeRequire(name);}
const harness=fs.readFileSync('ui-smoke-check.cjs','utf8').split('vm.runInContext(`(()=>{const original=state;')[0].replace('Intl,Date,Math','Intl,Date:FixedDate,Math');
const scenario=`
assert.deepEqual(Array.from(vm.runInContext('UiLifecycle.list("editLine").map(x=>x.name)',context)),['review-fields','input-assistance','installation-material','linked-quantity','material-processes','advanced-fields','production-editor','apply-and-continue']);
assert.deepEqual(Array.from(vm.runInContext('UiLifecycle.list("commitLine").map(x=>x.name)',context)),['review-fields','welding-consumables','installation-material']);
assert.deepEqual(Array.from(vm.runInContext('UiLifecycle.list("persist").map(x=>x.name)',context)),['review-approval','working-draft','installation-review']);
const snapshots=vm.runInContext(\`(()=>{
 const output=[];
 function capture(label){output.push({label,state:structuredClone(state),result:structuredClone(CalculationArchive.result(state)),stored:[...store.entries()]});}
 state=blank();state.lines=[{...lineFrom(),id:'line-test',name:'Панель',kind:'material',group:'Группа',unit:'шт.',qty:2,price:100,reserve:0,pack:1,mass:null,scope:'unit',allocation:'whole',confirmed:true}];state.installationSpec={notes:'Без монтажа',reviewed:true};
 const line=state.lines[0];
 state.approval={signature:ReviewCore.signature(state)};
 editLine(line.id);
 for(const [k,v] of Object.entries({name:'Панель',unit:'шт.',group:'Группа',date:'',physicalUnit:'',qty:'3',price:'100',reserve:'0',pack:'1',mass:'',physicalQuantity:'',productivity:'',materialType:'',scope:'unit',allocation:'whole',workshop:''}))$('l-'+k).value=v;
 $('l-confirmed').checked=true;$('line-installation').checked=false;
 // Minimal DOM harness creates missing controls. Select a valid review mode.
 $('reviewPricing').value='cost';$('reviewCategory').value='production';$('reviewNorm').value='Проверено';
 commitLine({preventDefault(){}},line.id);capture('edit-and-save');
 const before=JSON.stringify(state);editLine(line.id);$('l-qty').value='-1';commitLine({preventDefault(){}},line.id);
 output.push({label:'rejected-edit',unchanged:JSON.stringify(state)===before,modalOpen:$('modal').open});$('modal').close();
 const copy=cleanCalculation(state);output.push({label:'copy',copy,result:CalculationArchive.result(copy)});
 state=CalculationArchive.capture(state);output.push({label:'archived-copy',copy:cleanCalculation(state)});
 state.lines[0].qty=0;persist();capture('zero-persist');
 const scriptsRender=render,scriptsEdit=editLine,scriptsCommit=commitLine,scriptsPersist=persist,scriptsClean=cleanCalculation;
 for(const section of [0,1,2,3,4,19,20]){go(section);output.push({label:'screen-'+section,body:$('app').innerHTML,overview:$('workspaceOverview').innerHTML});}
 output.push({label:'stable-functions',value:render===scriptsRender&&editLine===scriptsEdit&&commitLine===scriptsCommit&&persist===scriptsPersist&&cleanCalculation===scriptsClean});
 return output;
})()\`,context);
globalThis.snapshots=JSON.parse(JSON.stringify(snapshots));
`;
// Expose only the synthetic storage of this harness to the VM scenario.
const runtime={require:frozenRequire,console,Buffer,structuredClone,TextEncoder,Blob,URL,FixedDate};
vm.runInNewContext(harness.replace('vm.createContext(context);','vm.createContext(context);context.store=store;')+scenario,runtime,{filename:__filename});
const fixturePath='tests/fixtures/ui-lifecycle-equivalence.json';
if(process.argv.includes('--capture')){
 fs.writeFileSync(fixturePath,JSON.stringify(runtime.snapshots,null,2)+'\n');
 console.log('Captured synthetic UI behavior before lifecycle refactor.');
}else{
 assert.deepEqual(JSON.parse(JSON.stringify(runtime.snapshots)),JSON.parse(fs.readFileSync(fixturePath,'utf8')));
 for(const file of fs.readdirSync('dist').filter(f=>f.endsWith('.js')&&fs.statSync('dist/'+f).size<150000))assert.ok(!/\b(editLine|commitLine|persist|cleanCalculation|go)\s*=\s*function/.test(fs.readFileSync('dist/'+file,'utf8')),'Action wrapper reintroduced: '+file);
 console.log('PASS: lifecycle behavior matches pre-refactor edits, rejection, copies, archive, approval, zero, drafts and screen output.');
}
