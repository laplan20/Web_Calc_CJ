const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const registry=require('./dist/ui-render-core.js');
const hooks=registry.create(),calls=[],receiver={value:7};
hooks.after('last',30,function(value){assert.equal(this,receiver);calls.push('last:'+value);});
hooks.after('first',10,function(value){assert.equal(this,receiver);calls.push('first:'+value);});
hooks.use('archive',20,function(next,value){if(value==='archive')calls.push('archive');else next();});
function base(value){assert.equal(this,receiver);calls.push('base:'+value);}
hooks.run(base,receiver,['normal']);assert.deepEqual(calls,['base:normal','first:normal','last:normal']);
calls.length=0;hooks.run(base,receiver,['archive']);assert.deepEqual(calls,['archive','last:archive']);
assert.throws(()=>hooks.after('first',40,()=>{}),/Duplicate/);
assert.throws(()=>hooks.after('',40,()=>{}),/Invalid/);
assert.throws(()=>hooks.after('invalid',NaN,()=>{}),/Invalid/);
hooks.after('new',40,()=>calls.push('new'));calls.length=0;hooks.run(base,receiver,['normal']);
assert.deepEqual(calls,['base:normal','first:normal','last:normal','new']);
// Use the actual browser script order, without coupling the test to UI wrappers.
const harness=fs.readFileSync('ui-smoke-check.cjs','utf8').split('vm.runInContext(`(()=>{const original=state;')[0];
const scenarios=`
assert.deepEqual(Array.from(vm.runInContext('UiRender.list().map(x=>x.name)',context)),['review','monthly-prices','material-suggestions','workspace-overview','workspace-navigation','workflow','model-specification','production-model','retired-method','quick-input']);
vm.runInContext(\`(()=>{
 const stableRender=render,serialized=JSON.stringify(state),amounts=JSON.stringify(CalculationArchive.result(state));
 for(const value of [0,1,2,3,4,5,6,7,8,9,11,12,13,14,15,16,17,18,19,20]){page=value;render();}
 if(render!==stableRender)throw Error('Render dispatcher changed');
 if(JSON.stringify(state)!==serialized||JSON.stringify(CalculationArchive.result(state))!==amounts)throw Error('Rendering changed calculation');
 const originalState=state,previousView=retiredV2View,previousQuick=window.QuickInputUI;
 let archiveViews=0;retiredV2View=()=>{archiveViews++;$('app').innerHTML='archive-marker';};
 state={engineVersion:'production-v2'};page=1;window.QuickInputUI={};render();
 if(archiveViews!==1||$('app').innerHTML!=='archive-marker')throw Error('Archive guard did not bypass inner render hooks');
 state=originalState;retiredV2View=previousView;window.QuickInputUI=previousQuick;
})()\`,context);
`;
vm.runInNewContext(harness+scenarios,{require,console,Buffer,structuredClone,TextEncoder,Blob,URL},{filename:__filename});
for(const file of fs.readdirSync('dist').filter(x=>x.endsWith('.js')&&!['graph-react.js','input-react.js'].includes(x))){
 const source=fs.readFileSync('dist/'+file,'utf8');
 assert.ok(!/\brender\s*=\s*function/.test(source),'Render wrapper reintroduced: '+file);
}
console.log('PASS: named render order, late registration/cache, duplicate guards, receiver/arguments, archive short circuit, stable dispatcher, all screens and unchanged calculation.');
