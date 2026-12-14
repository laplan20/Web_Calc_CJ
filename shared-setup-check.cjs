// Synthetic only. No rates, application data, storage, or network access.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const core=require('./dist/shared-setup-core.js');
const ctx={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'dist/shared-setup-core.js'),'utf8'),ctx);
function fixture(id,basis,costKopecks,weights) {
  return {id,operationId:'op-example',basis,costKopecks,
    targets:weights.map((quantity,i)=>({jobId:'job-'+i,basis,quantity}))};
}
const run=(...setups)=>core.plan({setups});
const amounts=r=>r.jobs.map(x=>x.amountKopecks);
function blocked(result) {
  assert.equal(result.ok,false);
  assert.equal(result.totalKopecks,null);
  assert.deepEqual(result.jobs,[]);
  assert.deepEqual(result.allocations,[]);
  assert(result.issues.length);
}
const weld=fixture('single-weld-prep','weldLengthMm',10001,[300,700]);
const reference={...weld,targets:weld.targets.slice().reverse()};
const original=JSON.stringify(weld);
const one=run(weld,reference);
assert.deepEqual(one,run(reference));
assert.equal(one.totalKopecks,10001);
assert.deepEqual(amounts(one),[3000,7001]);
assert.equal(JSON.stringify(weld),original);
assert.equal(JSON.stringify(ctx.window.CJSharedSetupCore.plan({setups:[weld,reference]})),JSON.stringify(one));
const fixtureSetup=fixture('assembly-jig','assemblies',100,[1,1,1]);
const both=run(weld,fixtureSetup,reference);
assert.equal(both.totalKopecks,10101);
assert.deepEqual(amounts(both),[3034,7034,33]);
assert.deepEqual(amounts(run(fixtureSetup)),[34,33,33]);
assert.deepEqual(amounts(run(fixture('m','laborMinutes',100,[.1,.2,.7]))),[10,20,70]);
assert.deepEqual(amounts(run(fixture('m','machineMinutes',0,[2,1]))),[0,0]);
assert.equal(run({...weld,id:'other'},weld).totalKopecks,20002);
for (const costKopecks of [null,undefined,NaN,Infinity,1.1,-1,'100',Number.MAX_SAFE_INTEGER+1]) {
  blocked(run(weld,{...fixtureSetup,costKopecks}));
}
for (const quantity of [0,-1,null,undefined,'1',NaN,Infinity,1.5]) {
  blocked(run(fixture('m','assemblies',100,[1,quantity])));
}
for (const bad of [
  null,{}, {...weld,id:''}, {...weld,operationId:null}, {...weld,targets:[]},
  {...weld,basis:'equal'}, {...weld,targets:[weld.targets[0],weld.targets[0]]},
  {...weld,targets:[{...weld.targets[0],basis:'laborMinutes'}]},
  {...weld,targets:[{jobId:'test',quantity:1}]}
]) blocked(run(bad));
blocked(run());
blocked(core.plan());
blocked(run(weld,{...weld,costKopecks:10002}));
blocked(run(weld,{...weld,operationId:'different'}));
blocked(run(weld,{...weld,targets:[weld.targets[0]]}));
blocked(run(weld,{...fixtureSetup,costKopecks:Number.MAX_SAFE_INTEGER}));
for (const cents of [0,1,2,3,17,10001,2**48,Number.MAX_SAFE_INTEGER]) {
  for (let n=1;n<=32;n++) {
    const q=Array.from({length:n},(_,i)=>(i+1)*10**(i%12-10));
    const item=fixture('batch','machineMinutes',cents,q);
    const r=run(item);
    assert.equal(r.ok,true);
    assert.equal(r.totalKopecks,cents);
    assert.equal(r.jobs.length,n);
    assert(amounts(r).every(x=>Number.isSafeInteger(x)&&x>=0));
    assert.equal(amounts(r).reduce((a,b)=>a+b,0),cents);
    assert.equal(r.allocations.reduce((sum,x)=>sum+x.amountKopecks,0),cents);
    assert.deepEqual(run({...item,targets:item.targets.reverse()}),r);
  }
}
console.log('Shared setup: deduplication, mixed measures, missing data, allocation and 256 conservation tests OK.');
