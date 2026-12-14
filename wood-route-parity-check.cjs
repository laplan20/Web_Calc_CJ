'use strict';
// Synthetic boards only. Derive all financial expectations from the installed
// catalogue and public production engine, never from a stored private price.
const assert=require('node:assert/strict');
const route=require('./dist/material-process-core.js');
const model=require('./dist/production-model-core.js');
const catalog=require('./dist/production-catalog.js');
const stock={lengthMm:2080,widthMm:85,thicknessMm:30,quantity:7};
const operations=[{type:'crosscut',targetLengthMm:1010,piecesPerBoard:2,cutsPerBoard:2,kerfMm:4},
 {type:'sanding',faces:1,sides:2,ends:0},{type:'chamfer',edges:3},{type:'endChamfer',ends:1}];
const plan=route.plan({stock,operations,catalog,engine:model});
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7,'Данные маршрута расходятся с производственной моделью');
assert.ok(plan.ok,plan.issues.join('; '));
const expected=[14,14*1.01*(.085+2*.03),14*1.01*3,14];
const lines=plan.steps.map((s,index)=>{
 near(s.quantity,expected[index]);
 const d=catalog.operations.find(d=>d.code===s.code);
 assert.equal(d.scope,'product_manufacturing');
 assert.equal(d.unit,s.unit);
 assert.equal(model.operatorSource(d),false);
 const row=model.makeLine(d,'wood-'+index,{quantity:s.quantity},{segment:'Пилот '+index});
 row.scope='unit';
 return row;
});
for(const qty of [1,3]){
 const state={qty,lines,markup:40,vat:0,overhead:0,transport:0,engineVersion:'production-v1'};
 const result=model.calculate(JSON.parse(JSON.stringify(state)));
 assert.deepEqual(result.errors,[]);
 for(const [i,line] of lines.entries()){
  const row=result.rows.find(r=>r.id===line.id);
  for(const key of ['amount','plannedCost','personHours','machineHours'])near(row[key],qty*plan.steps[i][key]);
 }
}
const installation=route.plan({stock,operations:[{...operations[0],code:'М09'}],catalog,engine:model});
assert.equal(installation.ok,false);
const invalid=route.plan({stock,operations:[{...operations[0],targetLengthMm:1040}],catalog,engine:model});
assert.equal(invalid.ok,false);
console.log('Результаты маршрута досок совпадают с производственной моделью для единицы и тиража.');
