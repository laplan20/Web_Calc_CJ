// Synthetic maps only. No orders, rate changes, machining instructions or CAD data.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const core=require('./dist/cj-batch-machining-core.js');
const ctx={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'dist/cj-batch-machining-core.js'),'utf8'),ctx);
const src=path.resolve(process.argv[2]||__dirname,'dist');
const catalog=require(path.join(src,'production-catalog.js'));
const options={catalog,preparationId:'production-Р112'};
const a={id:'map-a',revision:'v1',approved:true,materialId:'test-sheet',programId:'test-program-a',
  sheets:5,contourM:12.5,parts:[{jobId:'a',partId:'panel',perSheet:3},{jobId:'b',partId:'panel',perSheet:2}]};
const b={...a,id:'map-b',programId:'test-program-b',sheets:2,contourM:7};
const projection=layouts=>core.plan({layouts},options);
function reject(result) {
  assert.equal(result.ok,false);
  assert(result.issues.length>0);
  for (const field of ['totalSheets','totalContourM','preparationContourM']) assert.equal(result[field],null);
  for (const field of ['parts','materials','programs']) assert.deepEqual(result[field],[]);
}
const initial=JSON.stringify(a);
const one=projection([a]);
assert.equal(one.ok,true,one.issues.join('; '));
assert.equal(one.preparation.id,options.preparationId);
assert.equal(one.preparation.status,catalog.operations.find(x=>x.id===options.preparationId).status);
assert.equal(one.preparationContourM,12.5);
assert.equal(one.totalContourM,62.5);
assert.equal(one.totalSheets,5);
assert.deepEqual(one.parts.map(p=>p.quantity),[15,10]);
assert.deepEqual(one.programs[0].inputs,{unique_program_id:a.programId,quantity:12.5});
assert.equal(JSON.stringify(a),initial);
assert.deepEqual(projection([a,{...a,parts:a.parts.slice().reverse()}]),one);
const both=projection([a,b,a]);
assert.equal(both.totalSheets,7);
assert.equal(both.totalContourM,76.5);
assert.equal(both.preparationContourM,19.5);
assert.deepEqual(both.parts.map(p=>p.quantity),[21,14]);
assert.deepEqual(both.materials,[{materialId:a.materialId,sheets:7}]);
assert.equal(both.programs.length,2);
assert.equal(JSON.stringify(ctx.window.CJBatchMachiningCore.plan({layouts:[a,b]},options)),JSON.stringify(both));
const other=projection([a,{...b,materialId:'sheet-2'}]);
assert.deepEqual(other.parts.map(p=>p.quantity),[15,10,6,4]);
assert.equal(other.materials.length,2);
assert.equal(core.plan({layouts:[a]}).preparation,null);
for (const bad of [
  null,{...b,approved:false},{...b,approved:'true'},{...b,materialId:null},{...b,revision:''},
  {...b,parts:[]},{...b,parts:[a.parts[0],a.parts[0]]},{...b,parts:[{...a.parts[0],perSheet:0.5}]},
  {...b,sheets:Number.MAX_SAFE_INTEGER},{...b,sheets:2.5},{...b,contourM:Infinity},
  {...a,revision:'v2'},{...a,sheets:3},{...a,id:'other-map'}
]) reject(projection([a,bad]));
for (const v of [null,undefined,0,-1,'3',NaN]) {
  reject(projection([{...a,sheets:v}]));
  reject(projection([{...a,contourM:v}]));
}
reject(projection([]));
reject(core.plan({layouts:[a]},{catalog,preparationId:'production-Р113'}));
const d=catalog.operations.find(x=>x.id===options.preparationId);
for (const defs of [[d,d],[{...d,unit:'м реза'}],[{...d,status:'inactive'}]]) {
  reject(core.plan({layouts:[a]},{...options,catalog:defs}));
}
for (let n=1;n<=100;n++) {
  const map={...a,sheets:n};
  const result=projection([map,map]);
  assert.equal(result.totalSheets,n);
  assert.equal(result.preparationContourM,a.contourM);
  assert.equal(result.totalContourM,a.contourM*n);
  assert.equal(result.parts.reduce((v,p)=>v+p.quantity,0),5*n);
}
console.log('Batch maps: unique prep, shared sheet, actual output, public mapping and 100 repeat cases OK.');
