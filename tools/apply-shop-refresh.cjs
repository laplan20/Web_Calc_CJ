// Apply the reviewed workbook extract to built-in catalogs; never opens a user database.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');process.chdir(root);
const source=require('../inputs/shop-refresh/2026-11-24.json'),core=require('../dist/production-model-core.js');
const data=structuredClone(require('../dist/production-catalog.js'));
const load=file=>{const c={};c.window=c;vm.runInNewContext(fs.readFileSync(file,'utf8'),c);return JSON.parse(JSON.stringify(c.CATALOG));};
const catalog=load('dist/catalog.js'),changes=new Map(source.materialChanges.map(r=>[r.id,r]));
for(const row of catalog){const change=changes.get(row.id);if(!change)continue;assert.ok(JSON.stringify(row)===JSON.stringify(change.before)||JSON.stringify(row)===JSON.stringify(change.after),'Unreviewed material change '+row.id);Object.assign(row,change.after);}
const byId=new Map(data.operations.map(d=>[d.id,d])),seen=new Set(),changedOperations=new Set();
for(const r of source.costParameters){
 assert.ok(!seen.has(r.id+'|'+r.key),'Duplicate common parameter');seen.add(r.id+'|'+r.key);
 const d=byId.get(r.id);assert.ok(d,'Unknown operation '+r.id);
 if(!d.parameters?.[r.key]||d.parameters[r.key].value===r.value)continue;
 d.parameters[r.key]={...d.parameters[r.key],value:r.value,refresh_source:source.file+' · Параметры операций!'+r.cell};
 if(r.key==='cost_per_person_hour'&&Object.hasOwn(d.cost_model,'labor_cost_per_person_hour'))d.cost_model.labor_cost_per_person_hour=r.value;
 changedOperations.add(d.id);
}
for(const id of changedOperations){const d=byId.get(id);d.cost_model.unit_cost=core.resourceUnitCost(d);if(d.parameters.unit_planned_cost)d.parameters.unit_planned_cost.value=d.cost_model.unit_cost;core.definition(d);}
data.panelSaw.operator_cost=byId.get('production-ФРС.ОП').parameters.cost_per_person_hour.value;
data.panelSaw.helper_cost=byId.get('production-ФРС.ПОМ').parameters.cost_per_person_hour.value;
const rates={format:'izdelie-operation-rates',version:1,rates:source.rates};
require('../dist/operation-rates-core.js').validate(rates);
// All inputs are checked before writing any catalog. Keep the source backup outside publication.
const backup='outputs/before-shop-refresh-20261124';
if(!fs.existsSync(backup)){fs.mkdirSync(backup,{recursive:true});for(const f of ['catalog.js','production-catalog.js','operation-rates.json'])fs.copyFileSync('dist/'+f,path.join(backup,f));}
fs.writeFileSync('dist/catalog.js','window.CATALOG='+JSON.stringify(catalog)+';\n');
fs.writeFileSync('dist/production-catalog.js','(function(root){const data='+JSON.stringify(data)+';root.PRODUCTION_CATALOG=data;if(typeof module!=="undefined")module.exports=data;})(typeof window!=="undefined"?window:globalThis);\n');
fs.writeFileSync('dist/operation-rates.json',JSON.stringify(rates,null,2)+'\n');
const report={file:source.file,sha256:source.sha256,materials:source.materialChanges.map(x=>({id:x.id,before:x.before.price,after:x.after.price})),operations:[...changedOperations],equipmentRates:rates.rates.length,exclusions:source.exclusions};
fs.mkdirSync('docs/shop-refresh',{recursive:true});fs.writeFileSync('docs/shop-refresh/2026-11-24.json',JSON.stringify(report,null,2)+'\n');
// Historical byte guard now expects the reviewed material-price patch.
const baseline=require('../tests/fixtures/catalog-normalization-baseline.json');baseline.files['dist/catalog.js']=crypto.createHash('sha256').update(fs.readFileSync('dist/catalog.js')).digest('hex');fs.writeFileSync('tests/fixtures/catalog-normalization-baseline.json',JSON.stringify(baseline,null,2)+'\n');
console.log('SHOP refresh: '+changes.size+' materials, '+changedOperations.size+' operation resource costs, '+rates.rates.length+' equipment rates.');
