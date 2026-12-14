const assert=require('node:assert/strict'),engine=require('./dist/production-model-core.js'),c=require('./dist/production-catalog.js'),f=require('./dist/cj-finish-core.js');
const material={id:'steel',kind:'material'};
const cut={id:'blast',type:'shot',definitionId:'production-Р18',areaM2:2.5};
const powder={id:'finish',type:'powder',definitionId:'production-Р93',areaM2:2.25};
const req={routeId:'sample',materialIds:['steel'],scope:'unit',family:'carbon-steel',operations:[cut,powder],catalog:c,existingLines:[material],engine};
const p=f.plan(req);assert.ok(p.ok,p.issues.join(';'));
assert.equal(p.lines.length,2);assert.deepEqual(p.lines.map(l=>l.scope),['unit','unit']);
assert.equal(p.totals.plannedCost,p.steps.reduce((n,x)=>n+x.plannedCost,0));
assert.match(p.warnings.join(' '),/камера|Камера/);
for(const v of [{family:'aisi304'},{scope:'piece'},{operations:[powder,{...powder,id:'second'}]},{operations:[{...powder,areaM2:null}]},{existingLines:[material,...p.lines]}]){const n=f.plan({...req,...v});assert.equal(n.ok,false);assert.equal(n.totals.plannedCost,null);assert.deepEqual(n.lines,[]);}
assert.equal(f.options('glass','carbon-steel',c).length,0);
assert.equal(f.options('glass','aisi304',c).length,1);
assert.equal(f.plan({...req,scope:'batch'}).lines[0].scope,'batch');
const calc=engine.calculate({name:'Synthetic',qty:3,markup:40,vat:0,overhead:0,transport:0,lines:p.lines});assert.deepEqual(calc.errors,[]);assert.equal(calc.rows[1].measure,6.75);
console.log('Finishing routes: sourced scope, explicit surface, total scaling and no double coating charge.');
