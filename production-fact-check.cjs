'use strict';
const assert = require('node:assert/strict');
const core = require('./dist/production-fact-core.js');
const vm = require('node:vm');
const fs = require('node:fs');
const offline = {};
vm.runInNewContext(fs.readFileSync(require.resolve('./dist/production-fact-core.js'),'utf8'), offline);
const interval = (start,end,phase='work',resourceId='a',kind='labor') =>
  ({kind,resourceId,start:start*60000,end:end*60000,phase});
const sample = {id:'s',operationId:'test-only',good:10,intervals:[
  interval(0,25,'setup'), interval(25,205), interval(205,220,'service'),
  {...interval(220,240,'pause'),reason:'material'}
],consumption:[{id:'c',resourceId:'disc',quantity:1.2,unit:'pcs'}]};
const {summarize,allocate,submit,approve,compare} = core;
const snapshot = JSON.stringify(sample);
const submitted = submit(sample);
const approved = approve(submitted,'reviewer');
assert.equal(JSON.stringify(sample),snapshot);
assert.equal(submitted.status,'submitted');
assert.throws(()=>approve(sample,'r'));
assert.throws(()=>approve(submitted,' '));
assert.throws(()=>submit(approved));
assert.equal(summarize([approved]).approved,true);
assert.equal(summarize([submitted]).approved,false);
assert.deepEqual(compare([approved],12,14),{reason:null,approved:true,pure:15,
  withService:16.25,withSetup:220/12,full:20,workShare:0.75,deviationPercent:(15/14-1)*100});
assert.deepEqual(summarize([sample,JSON.parse(snapshot)]),summarize([sample]));
assert.equal(JSON.stringify(offline.CJProductionFactCore.summarize([sample])),JSON.stringify(summarize([sample])));
assert.equal(summarize([sample]).consumption[0].quantity,1.2);
assert.throws(()=>summarize([sample,{...sample,good:11}]),/conflict/);
const row = (id,...intervals)=>({id,operationId:1,good:1,intervals});
const machine = summarize([row('m',interval(0,120,'work','cnc','machine'),interval(0,25))]);
assert.equal(machine.machineHours,2);
assert.equal(machine.laborHours,25/60);
assert.equal(summarize([row('w',interval(0,90),interval(0,90,'work','b'))]).laborHours,3);
const a = row('a',interval(0,60)), b = row('b',interval(30,90));
assert.throws(()=>approve(submit(a),'r',[b]), e=>e.overlapMs===1800000);
assert.equal(summarize([a,row('b',interval(60,90))]).laborHours,1.5);
assert.equal(summarize([sample,row('b',interval(220,240))]).laborHours,4);
assert.throws(()=>summarize([row('a',interval(1,0))]));
assert.throws(()=>summarize([row('a',interval(0,5,'pause'))]));
assert.throws(()=>summarize([{...a,consumption:[{...sample.consumption[0],quantity:-1}]}]));
assert.equal(summarize([{...a,consumption:[{...sample.consumption[0],quantity:null}]}]).consumption[0].quantity,null);
assert.equal(compare([{...a,good:0}],1).pure,null);
assert.equal(compare([a],null).reason,'missing_volume');
const redo = {...row('redo',interval(240,260,'rework')),good:0,reprocessed:2};
assert.equal(summarize([sample,redo]).good,10);
assert.equal(summarize([sample,redo]).reprocessed,2);
assert.equal(summarize([sample,redo]).laborHours,4);
const jobs = (...values)=>values.map((weight,i)=>({jobId:String(i),weight}));
assert.deepEqual(allocate(400000,jobs(30,70)).map(x=>x.amount),[120000,280000]);
assert.deepEqual(allocate(14400000,jobs(.3,.7)).map(x=>x.amount),[4320000,10080000]);
assert.deepEqual(allocate(100,jobs(1,1,1)).map(x=>x.amount),[34,33,33]);
assert.throws(()=>allocate(1,jobs(0,0)));
assert.throws(()=>allocate(1,jobs(-1,1)));
for (const n of [0,1,2,17,123456789,Number.MAX_SAFE_INTEGER]) {
  const result = allocate(n,jobs(0,1e-8,.2,1,.009,111));
  assert.equal(result.reduce((sum,x)=>sum+x.amount,0),n);
  assert.equal(result[0].amount,0);
}
console.log('production-fact-core: offline, approvals, overlaps, plan/fact and allocation OK');
