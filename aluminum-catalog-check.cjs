const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const c={};c.window=c;vm.createContext(c);
for(const file of ['material-core.js','catalog.js','metal-catalog.js','purchases-data.js','purchases-core.js'])vm.runInContext(fs.readFileSync('dist/'+file,'utf8'),c);
const before=JSON.stringify(c.CATALOG);
assert.equal(typeof c.PurchaseCore.addAluminumSheets,'function');
c.PurchaseCore.addAluminumSheets(c.CATALOG,c.PURCHASE_DATA);
const sheets=c.CATALOG.filter(x=>['procurement:purchase-1817','procurement:purchase-1818'].includes(x.id));
assert.equal(sheets.length,2);assert.equal(JSON.stringify(c.CATALOG.slice(0,-2)),before);
for(const sheet of sheets){const source=c.PURCHASE_DATA.records.find(x=>'procurement:'+x.id===sheet.id);assert.equal(sheet.price,source.price);assert.equal(sheet.unit,source.unit);assert.equal(sheet.date,source.date);assert.ok(sheet.purchaseSource.includes('Историческая цена'));assert.equal(sheet.mass,null);}
c.PurchaseCore.addAluminumSheets(c.CATALOG,c.PURCHASE_DATA);assert.equal(c.CATALOG.filter(x=>sheets.some(s=>s.id===x.id)).length,2);
const missing=[];c.PurchaseCore.addAluminumSheets(missing,{...c.PURCHASE_DATA,records:c.PURCHASE_DATA.records.map(x=>({...x,eligible:false}))});assert.equal(missing.length,0);
vm.runInContext(fs.readFileSync('dist/material-grouping-core.js','utf8'),c);
for(const sheet of sheets)assert.equal(c.MaterialGroupingCore.resolve(sheet).id,'metal.sheet');
console.log('PASS: aluminum sheets in material catalog, source prices/units/dates, historical provenance, idempotence and grouping.');
