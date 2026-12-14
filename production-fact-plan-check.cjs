'use strict';
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const assert = require('node:assert/strict');
const src = path.resolve(process.argv[2] || __dirname,'dist');
const planner = require(path.join(src,'material-process-core.js'));
const core = require('./dist/production-fact-plan-core.js');
const ctx = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'dist/production-fact-plan-core.js'),'utf8'),ctx);
const def = {code:'Р187',id:'production-Р187',scope:'product_manufacturing',unit:'м²',
  parameters:{person_hours_per_unit:{value:0.2}},reference_revision:'r1',pricing:{current_unit_price:123}};
const route = {routeId:'example',materialId:'test-board',stock:{lengthMm:3000,widthMm:100,thicknessMm:40,quantity:10},
  operations:[{id:'s',type:'sanding',code:'Р187',faces:2,sides:0,ends:0}]};
function input(basis='product',d=def,r=route) {
  const result = planner.plan({...r,catalog:[d],engine:null,quantityBasis:basis==='product'?'batch':'product',productQuantity:3});
  return {snapshot:{version:1,route:r,result,catalogRevision:'catalog1'},productQuantity:3,quantityBasis:basis,stepId:'s',sourceRevision:'build1'};
}
const original=input();
const immutable=JSON.stringify(original);
const p=core.create(original);
assert.equal(JSON.stringify(original),immutable);
assert.equal(p.areaM2,18);
assert.equal(p.areaPerProductM2,6);
assert.equal(p.partCount,30);
assert(Math.abs(p.personMinutes-216)<1e-8);
assert(Math.abs(p.minutesPerM2-12)<1e-8);
assert.equal(p.sourceRevision,'r1');
assert.equal(p.catalogRevision,'catalog1');
assert.equal(p.buildRevision,'build1');
assert(Object.isFrozen(p));
assert.throws(()=>{p.areaM2=10;});
assert.equal(JSON.stringify(ctx.window.CJProductionFactPlanCore.create(original)),JSON.stringify(p));
original.snapshot.result.steps[0].source.revision='changed';
original.snapshot.result.steps[0].before.lengthMm=4;
assert.equal(p.sourceRevision,'r1');
assert.equal(p.lengthMm,3000);
assert(!JSON.stringify(p).includes('123'));
const batch=core.create(input('batch'));
assert.equal(batch.areaM2,18);
assert.equal(batch.partCount,30);
assert.equal(batch.areaPerProductM2,null); // no assumption of equal use in a mixed batch
const missing=input('product',{...def,parameters:{},reference_revision:null});
assert.equal(core.create(missing).minutesPerM2,null);
assert.equal(core.create(missing).personMinutes,null);
assert.equal(core.create(missing).sourceRevision,'catalog1');
missing.snapshot.catalogRevision=null;
assert.equal(core.create(missing).sourceRevision,'build1');
missing.sourceRevision=null;
assert.equal(core.create(missing).sourceRevision,null);
const manual=structuredClone(route);
Object.assign(manual.operations[0],{personHoursOverride:0,overrideReason:'test'});
const m=core.create(input('product',def,manual));
assert.equal(m.personMinutes,0);
assert.equal(m.minutesPerM2,null);
assert.equal(m.timeBasis,'manual_hours');
Object.assign(manual.operations[0],{quantityOverride:4,personHoursOverride:null});
assert.equal(core.create(input('product',def,manual)).areaM2,12);
for (const mutate of [
  x=>x.productQuantity=0, x=>x.quantityBasis=null, x=>x.stepId='other',
  x=>x.snapshot.result.steps.push(x.snapshot.result.steps[0]),
  x=>x.snapshot.result.steps[0].source.id='other',
  x=>x.snapshot.result.steps[0].unit='м',
  x=>x.snapshot.result.steps[0].personHours=-1,
  x=>x.snapshot.result.steps[0].quantity=0,
  x=>x.snapshot.result.steps[0].source.status='inactive'
]) {
  const v=input(); mutate(v); assert.throws(()=>core.create(v));
}
console.log('Sanding plan: source pinning, immutable projection, unit/batch, unknowns and manual overrides OK.');
