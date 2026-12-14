'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const metal=require('./dist/metal-process-core.js');
const catalog=require('./dist/production-catalog.js');
const engine=require('./dist/production-model-core.js');
const schema=require('./dist/domain-schema.js');
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-7,x+' != '+y);
const stock=Object.freeze({family:'carbon-steel',quantity:2,lengthMm:1000,widthMm:300,thicknessMm:3});
const operations=[
 {type:'cut',id:'a',definitionId:'production-Р134',contourM:5.2},
 {type:'drill',id:'a_op',definitionId:'production-Р153',holes:2},
 {type:'bend',id:'b',definitionId:'production-Р10',bends:3}
];
const plan=(extra={})=>metal.plan({stock,operations,catalog,engine,routeId:'routeA',...extra});
const result=plan();
assert.ok(result.ok,result.issues.join(';'));
assert.deepEqual(result.steps.map(s=>s.quantity),[10.4,4,6]);
near(result.inputMetrics.areaM2,.6);near(result.metrics.volumeM3,.0018);
near(result.metrics.surfaceM2,1.2156);assert.equal(result.metrics.massKg,null);
near(metal.metrics({...stock,densityKgM3:7800}).massKg,14.04);
assert.equal(result.lines.length,5);assert.equal(new Set(result.lines.map(l=>l.id)).size,5);
assert.deepEqual(result.steps.map(s=>s.operator?.code),['Р103.P02',undefined,'Р103.P09']);
for(const s of result.steps){
 const row=result.lines.find(l=>l.id===s.lineId);
 assert.equal(row.scope,'unit');
 const base=engine.calculateLine(row.production.definition,{quantity:s.quantity});
 near(s.machineHours,base.machineHours);
 near(s.amount,base.amount+(s.operator?.amount??0));
 near(s.plannedCost,base.plannedCost+(s.operator?.plannedCost??0));
 if(s.operator){
  const support=result.lines.find(l=>l.id===s.operator.id);
  assert.equal(support.scope,'batch');assert.equal(support.production.autoSupport,true);
  assert.deepEqual(support.production.inputs.machine_line_ids,[s.lineId]);
  near(s.operator.personHours,base.machineHours*row.production.definition.parameters.operator_minutes_per_machine_hour.value/60);
 }
}
for(const [type,thickness,code] of [['cut',1.5,'Р129'],['cut',2,'Р133'],['cut',20,'Р191'],['bend',2,'Р15'],['bend',3,'Р10'],['bend',10,'Р9'],['drill',3,'Р153']]){
 assert.deepEqual(metal.options(type,{...stock,thicknessMm:thickness},catalog).map(d=>d.code),[code]);
}
for(const type of ['bend','cut'])assert.equal(metal.options(type,{...stock,thicknessMm:7},catalog).length,0);
for(const family of [undefined,'stainless','aluminium','wood'])assert.equal(plan({stock:{...stock,family}}).ok,false);
for(const changes of [
 {operations:[{...operations[0],contourM:null}]},{operations:[{...operations[1],holes:1.2}]},
 {operations:[{...operations[2],bends:0}]},{operations:[{...operations[0],definitionId:'production-Р135'}]},
 {operations:[{...operations[1],definitionId:'production-Р152'}]},
 {operations:[operations[1],operations[1]]},{routeId:'in valid'},
 {catalog:catalog.operations.filter(d=>d.code!=='Р103.P09')},
 {catalog:catalog.operations.map(d=>d.code==='Р134'?{...d,unit:'м контура'}:d)},
 {catalog:catalog.operations.map(d=>d.code==='Р134'?{...d,scope:'site_installation'}:d)}
]){
 const rejected=plan(changes);
 assert.equal(rejected.ok,false);assert.deepEqual(rejected.lines,[]);assert.equal(rejected.totals.amount,null);
}
// Exercise real support synchronization and schema validation with in-memory storage.
const source=fs.readFileSync(path.join(__dirname,'dist/production-model-ui.js'),'utf8');
const end=source.indexOf('function productionEnable(');
assert.ok(end>source.indexOf('function productionStore('));
let saved;
const ctx={PRODUCTION_CATALOG:catalog,ProductionModelCore:engine,DomainSchema:schema,structuredClone,
 readJSON:()=>({}),persist:()=>{},toast:m=>assert.fail(m),uid:()=>assert.fail('Лишняя строка оператора'),
 localStorage:{setItem:(key,v)=>{saved=JSON.parse(v);}}};
vm.runInNewContext(source.slice(0,end),ctx);
const second=plan({routeId:'routeB'});
const state={engineVersion:engine.VERSION,version:3,name:'Тест',type:'',client:'',scope:'',code:'',notes:'',
 qty:3,markup:40,vat:0,transport:0,overhead:0,lines:[...result.lines,...second.lines]};
assert.ok(ctx.productionStore(state));assert.ok(ctx.productionStore(saved));
assert.equal(saved.lines.length,10);
assert.equal(saved.lines.filter(l=>l.production.autoSupport).length,4);
const total=engine.calculate(saved);
assert.deepEqual(total.errors,[]);
near(total.preMarkupBase,result.totals.amount*6);near(total.plannedCost,result.totals.plannedCost*6);
for(const key of ['personHours','machineHours'])near(total.rows.reduce((v,r)=>v+(key==='machineHours'&&r.production.autoSupport?0:r[key]),0),result.totals[key]*6);
assert.deepEqual(plan(),result);
console.log('Листовая сталь: совместимость, нормы, независимые маршруты, сопровождение, тираж и повторная запись проверены.');
