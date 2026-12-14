'use strict';
const assert=require('node:assert/strict');
const api=require('./dist/material-process-core.js');
const stock=Object.freeze({lengthMm:3000,widthMm:100,thicknessMm:40,quantity:10});
const sanding={type:'sanding',faces:2,sides:0,ends:0};
const chamfer={type:'chamfer',edges:2};
const cut={type:'crosscut',cutsPerBoard:2};
const operations=[sanding,chamfer,cut];
const near=(actual,target)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-target)<1e-8,actual+' != '+target);
// Synthetic test rates only. Never load these into the application.
function fixture(type,unit,person,machine,supplies){
 const params={person_hours_per_unit:person,machine_hours_per_unit:machine,cost_per_person_hour:600,
  cost_per_machine_hour:300,supplies_or_purchased_cost_per_unit:supplies};
 return {code:api.codes[type],unit,resource_costing:true,pricing:{current_unit_price:600*person+300*machine+supplies},
  parameters:Object.fromEntries(Object.entries(params).map(([k,value])=>[k,{value}]))};
}
const catalog=[{...fixture('sanding','м²',.25,0,8),consumables:[{name:'Круг',unit:'шт.',perUnit:.2,price:40}]},
 fixture('chamfer','м',1/30,0,.5),fixture('crosscut','торец',.025,.025,0)];
const run=(ops=operations,extra={})=>api.plan({stock,operations:ops,catalog,...extra});
const p=run();
assert.equal(p.ok,true,p.issues.join(';'));
near(p.inputMetrics.lengthM,30);near(p.inputMetrics.volumeM3,.12);near(p.inputMetrics.surfaceM2,8.48);
assert.equal(p.inputMetrics.massKg,null);near(api.metrics({...stock,densityKgM3:500}).massKg,60);
assert.deepEqual(p.steps.map(s=>s.quantity),[6,60,20]);
near(p.steps[0].resources[0].quantity,1.2);
[948,1230,450].forEach((v,i)=>near(p.steps[i].plannedCost,v));
near(p.totals.plannedCost,2628);near(p.totals.personHours,4);near(p.totals.machineHours,.5);
const long=run([{...sanding,sides:2},chamfer,cut]);
near(long.steps[0].quantity,8.4);near(long.steps[0].personHours,2.1);near(long.steps[0].resources[0].quantity,1.68);
near(long.steps[0].plannedCost,1327.2);near(long.totals.plannedCost,3007.2);
near(run(operations,{stock:{...stock,quantity:20}}).totals.plannedCost,5256);
assert.equal(run(operations,{quantityBasis:'product',productQuantity:3}).inputMetrics.quantity,30);
assert.equal(run(operations,{quantityBasis:'batch',productQuantity:3}).inputMetrics.quantity,10);
const split={...cut,piecesPerBoard:2,targetLengthMm:1450,kerfMm:3};
const splitPlan=run([split,sanding]);
assert.equal(splitPlan.ok,true);
assert.equal(splitPlan.inputStock.quantity,10);assert.equal(splitPlan.stock.quantity,20);
near(splitPlan.metrics.lengthM,29);near(splitPlan.metrics.volumeM3,.116);near(splitPlan.metrics.surfaceM2,8.28);
near(splitPlan.metrics.longEdgesM,116);near(splitPlan.steps[1].quantity,5.8);
near(splitPlan.steps[0].balance.lossAndRemainderM3,.004);near(splitPlan.steps[0].balance.remainderM,.94);
assert.equal(run([cut,sanding]).ok,false);
assert.equal(run([{...split,targetLengthMm:1500}]).ok,false);
assert.equal(run([{type:'crosscut'}]).ok,false);
assert.equal(run([sanding],{catalog:[]}).totals.plannedCost,null);
assert.equal(run([sanding],{catalog:[{...catalog[0],unit:'м'}]}).ok,false);
assert.equal(run([{...cut,code:'М09'}]).ok,false);
assert.equal(run([{...chamfer,quantityOverride:50}]).ok,false);
for(const q of [0,50,null]){
 const override=run([{...chamfer,quantityOverride:q,overrideReason:'проверка'}],{stock:{...stock,quantity:20}});
 assert.equal(override.ok,true);near(override.steps[0].quantity,q??120);
 near(override.totals.plannedCost,(q??120)*20.5);
}
for(const h of [0,null])near(run([{...sanding,personHoursOverride:h,overrideReason:'проверка'}]).totals.plannedCost,h===0?48:948);
assert.equal(run([{...chamfer,id:'x'},{...chamfer,id:'x'}]).ok,false);
assert.equal(run([{...chamfer,id:'x'},{...chamfer,id:'y'}]).ok,true);
assert.equal(run(operations,{stock:{...stock,quantity:0}}).ok,false);
assert.deepEqual(run(),p);
// In an assembled distribution check every production line against CJ's own engine.
if(require('node:fs').existsSync(require('node:path').join(__dirname,'dist/production-catalog.js'))){
 const engine=require('./dist/production-model-core.js'),real=require('./dist/production-catalog.js');
 const route=run([sanding,chamfer,{type:'endChamfer',ends:2},cut],{catalog:real,engine});
 assert.equal(route.ok,true,route.issues.join(';'));
 for(const step of route.steps){
  const d=real.operations.find(d=>d.code===step.code);
  assert.equal(d.scope,'product_manufacturing');
  const ref=engine.calculateLine(d,{quantity:step.quantity});
  for(const k of ['amount','plannedCost','personHours','machineHours'])near(step[k],ref[k]);
 }
 console.log('CJ catalogue and production engine parity OK');
}
console.log('Board geometry, route order, test resources, scaling and overrides OK');
