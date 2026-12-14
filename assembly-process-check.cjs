'use strict';
const assert=require('node:assert/strict');
const engine=require('./dist/production-model-core.js');
const catalog=require('./dist/production-catalog.js');
const schema=require('./dist/domain-schema.js');
const asm=require('./dist/assembly-process-core.js');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7);
const materialIds=['A','B'];
const material=id=>({id,kind:'material',name:'Материал '+id,group:'Группа',unit:'шт.',scope:'unit',allocation:'whole',qty:1,price:1,reserve:0,pack:1});
const existingLines=materialIds.map(material);
const weld={id:'join',type:'weld',definitionId:'production-Р95',massKg:25,seamM:3};
const metal={id:'fit',type:'metalAssembly',definitionId:'production-Р151',massKg:25};
const assembly={id:'assemble',type:'assembly',definitionId:'production-Р149',personHours:2};
const plan=(changes={})=>asm.plan({family:'carbon-steel',scope:'unit',routeId:'test',quantity:2,materialIds,
 operations:[weld,assembly],separateAssembly:true,existingLines,catalog,engine,...changes});
const result=plan();
assert.ok(result.ok,result.issues.join('; '));
assert.equal(result.lines.length,2);
assert.ok(result.lines.every(l=>l.kind==='work'));
assert.deepEqual(result.steps.map(s=>s.quantity),[50,4]);
assert.equal(result.steps[0].seamM,6);
assert.equal(result.lines[0].cjAssemblyProcess.seamM,3);
assert.equal(result.steps[0].weldHours,null);
assert.deepEqual(result.lines[0].cjAssemblyProcess.materialIds,materialIds);
assert.deepEqual(plan({operations:[{...weld,seamM:5,weldHours:10},assembly]}).totals,result.totals);
for(const scope of ['unit','batch']){
 const group=plan({scope});
 const state={engineVersion:engine.VERSION,version:3,name:'Узел',type:'',client:'',scope:'',code:'',notes:'',
  qty:3,markup:40,vat:0,transport:0,overhead:0,lines:[...existingLines,...group.lines]};
 const copy=JSON.parse(JSON.stringify(state));
 schema.calculation(copy);
 const calc=engine.calculate(copy);
 assert.deepEqual(calc.errors,[]);
 const multiplier=scope==='unit'?3:1;
 near(calc.M,6); // two synthetic one-ruble materials for each of three products, once only
 near(calc.plannedCost,group.totals.plannedCost*multiplier+calc.M);
 near(calc.preMarkupBase,group.totals.amount*multiplier+calc.M);
 near(calc.rows.reduce((n,r)=>n+(r.personHours||0),0),group.totals.personHours*multiplier);
 assert.equal(calc.rows.filter(r=>r.kind==='material').length,2);
}
assert.deepEqual(asm.options('weld','mixed',catalog),[]);
assert.equal(plan({family:'aisi304',operations:[{...weld,definitionId:'production-Р96',seamM:null,weldHours:1}]}).ok,true);
assert.equal(plan({operations:[metal]}).ok,true);
assert.equal(plan({family:'mixed',operations:[assembly]}).ok,true);
const conflict=engine.makeLine(catalog.operations.find(d=>d.code==='Р24'),'other',{quantity:1});
const manual=structuredClone(result.lines[0]);delete manual.cjAssemblyProcess;
manual.id='manual';manual.production.definition.pricing.manual_override=true;
const frozen=JSON.stringify(manual);
for(const changes of [
 {materialIds:['A']},{materialIds:['A','A']},{materialIds:['A','C']},{quantity:0},{quantity:1.1},{scope:'guess'},
 {family:'aisi304'},{family:'mixed'},{operations:[weld,metal]},{operations:[metal,weld]},
 {operations:[{...weld,massKg:null}]},{operations:[{...weld,seamM:null}]},{operations:[{...weld,weldHours:-1}]},
 {operations:[{...weld,definitionId:'production-М43'}]},{operations:[{...assembly,personHours:0}]},
 {operations:[assembly,{...assembly,id:'dup'}]},{operations:[assembly,{...metal,id:assembly.id}]},
 {separateAssembly:false},{existingLines:[...existingLines,conflict]},{existingLines:[...existingLines,manual]},
 {existingLines:[...existingLines,...result.lines]},{existingLines:[...existingLines,...result.lines],routeId:'different'},
 {catalog:catalog.operations.map(d=>d.code==='Р95'?{...d,unit:'м'}:d)},
 {catalog:catalog.operations.map(d=>d.code==='Р95'?{...d,status:'inactive'}:d)},
 {catalog:catalog.operations.map(d=>d.code==='Р95'?{...d,scope:'site_installation'}:d)}
]){
 const blocked=plan(changes);
 assert.equal(blocked.ok,false);assert.deepEqual(blocked.lines,[]);assert.equal(blocked.totals.plannedCost,null);
}
assert.equal(JSON.stringify(manual),frozen);
const other=plan({materialIds:['C','D'],routeId:'second',existingLines:[...existingLines,...result.lines,material('C'),material('D')]});
assert.equal(other.ok,true);
assert.deepEqual(engine.calculate({qty:1,markup:40,vat:0,transport:0,overhead:0,lines:[...result.lines,...other.lines]}).errors,[]);
assert.deepEqual(plan(),result);
console.log('Сборочные группы: проверены нормы, сохранение, альтернативы, исходные материалы, тираж и защита от повторов.');
