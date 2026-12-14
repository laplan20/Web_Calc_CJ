'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module');
const B=require('./dist/business-core.js');
const source={qty:2,code:'F-01',name:'Ограждение',vat:22,notes:'PRIVATE'};
const item={calculation:source,name:'Ограждение',saleScope:'Участок A',saleUnit:'м.п.',qty:34.5,saleBasisQty:10,override:null};
const draft={items:[item],discount:0};
function price(c,q){
 assert.equal(q,2,'A measured quantity must not become a fractional production lot');
 return {total:16055.2,unit:8027.6,errors:[],warnings:[],preliminary:false};
}
const doc=B.publicDocument(draft,{},price);
assert.equal(doc.total,55390.44);
assert.equal(doc.items[0].unit,1605.52);
assert.equal(doc.items[0].qty,34.5);
assert.equal(doc.tax,B.round(doc.total-doc.total/1.22));
assert.equal(doc.preliminary,true);
assert.doesNotMatch(JSON.stringify(doc),/PRIVATE|saleBasisQty|calculation/);
for(const saleUnit of ['м','м.п.','м²','м³','кг']){
 const r=B.quoteTotals({items:[{...item,saleUnit,qty:.125,override:800,saleBasisQty:null}],discount:10},price);
 assert.deepEqual(r.errors,[]);assert.equal(r.total,90);
}
for(const fields of [{qty:0},{qty:-1},{qty:Infinity},{saleUnit:'шт.'},{saleUnit:undefined},{saleUnit:'<img>'},{saleBasisQty:null},{saleBasisQty:0},{saleScope:42}]){
 assert.throws(()=>B.publicDocument({...draft,items:[{...item,...fields}]},{},price));
}
const another={...item,saleScope:'Участок B',qty:1.25};
const both=B.publicDocument({...draft,items:[item,another]},{},price);
assert.equal(both.total,57397.34);assert.equal(both.items[1].saleScope,'Участок B');
for(const saleScope of ['','   УЧАСТОК   A ',undefined]){
 assert.throws(()=>B.publicDocument({...draft,items:[item,{...another,saleScope}]},{},price),/повтор/);
}
assert.equal(B.quoteTotals({...draft,items:[item,{...item,calculation:{...source,code:'F-02'}}]},price).errors.length,0);
const harness=fs.readFileSync('production-ui-check.cjs','utf8'),boundary=harness.indexOf('\nrun(`');
assert.ok(boundary>0);
async function scenarios(){
 run('state=blank();state.name="Ограждение";state.code="F-01";state.qty=2;state.requiredServices={};state.lines=["production","installation"].map((category,i)=>({...lineFrom(CATALOG.find(c=>c.kind==="work")),id:"public-"+i,catalogId:"",group:category,name:category,qty:2,price:100*(i+1),scope:"batch",costCategory:category,confirmed:true}));quoteDraft=newQuoteDraft();addQuoteCalculation(state,"q1");');
 run('const row=quoteDraft.items[0];row.override=888;changeQuoteUnit(row.id,"м.п.");');
 assert.equal(run('row.override'),null);assert.equal(run('row.qty'),null);
 run('row.saleScope="Участок A";row.qty=34.5;row.override=1605.52;quoteSeparateScope(row.id);');
 assert.equal(run('quoteDraft.items.length'),2);
 assert.ok(run('BusinessCore.quoteTotals(quoteDraft,CostEngine.calculate).errors.length'));
 run('quoteDraft.items[1].saleScope="Участок B";quoteDraft.items[1].qty=1.25;');
 const frozen=run('JSON.stringify(state)');
 for(const mode of ['total','sections']){
  context.modeForTest=mode;
  const issued=run('quoteDraft.costDisplay=modeForTest;BusinessCore.publicDocument(quoteDraft,{},CostEngine.calculate)');
  assert.equal(issued.total,57397.34);
  assert.equal(issued.items.length,mode==='total'?2:4);
  assert.equal(issued.items.filter(l=>l.saleUnit==='м.п.').length,2);
  if(mode==='sections')assert.equal(issued.items[1].saleUnit,'шт.');
  context.record=issued;
  const html=run('clientQuoteHTML(record,1)');
  assert.ok(html.includes('34,5 м.п.')&&html.includes('Участок B'));
  assert.equal(run('JSON.stringify(state)'),frozen);
 }
 run('const oldDoc=structuredClone(record);oldDoc.items[0].qty=3;delete oldDoc.items[0].saleUnit;delete oldDoc.items[0].saleScope;');
 const oldBefore=run('JSON.stringify(oldDoc)');
 assert.ok(run('clientQuoteHTML(oldDoc,1)').includes('3 шт.'));
 assert.equal(run('JSON.stringify(oldDoc)'),oldBefore);
 const fileEvent=body=>({target:{files:[{size:JSON.stringify(body).length,text:async()=>JSON.stringify(body)}]}});
 context.historyEvent=fileEvent({format:'izdelie-quote-history',version:2,quotes:[{version:1,document:run('structuredClone(record)')}]});
 await run('importQuoteHistory(historyEvent)');
 await run('importQuoteHistory(historyEvent)');
 assert.equal(run('quoteHistoryRecords().length'),1);
 assert.equal(run('quoteHistoryRecords()[0].document.items[0].saleUnit'),'м.п.');
 assert.equal(run('quoteHistoryRecords()[0].document.items[0].saleScope'),'Участок A');
 assert.equal(run('quoteHistoryRecords()[0].document.items[0].qty'),34.5);
 const backup=run('row.saleBasisQty=10;({format:"izdelie-quote-draft",version:2,draft:structuredClone(quoteDraft),company:companyProfile()})');
 context.draftEvent=fileEvent(backup);
 await run('quoteDraft=newQuoteDraft();importQuoteDraft(draftEvent)');
 assert.equal(run('quoteDraft.items[0].saleScope'),'Участок A');
 assert.equal(run('quoteDraft.items[0].saleUnit'),'м.п.');
 assert.equal(run('quoteDraft.items[0].saleBasisQty'),10);
 assert.equal(run('quoteDraft.items[1].qty'),1.25);
 const restored=run('JSON.stringify(quoteDraft)');
 backup.draft.items[1].saleUnit='шт.';
 context.invalidEvent=fileEvent(backup);
 await run('importQuoteDraft(invalidEvent)');
 assert.equal(run('JSON.stringify(quoteDraft)'),restored);
 run('record.items[0].saleScope="<img src=x>";');
 assert.ok(run('clientQuoteHTML(record,1)').includes('&lt;img'));
 console.log('PASS: measured sales, price basis, protected integer batches, scopes, discounts and VAT, frozen client documents, total/section rendering.');
}
const check=new Module(__filename+'-harness',module);
check.filename=__filename+'-harness';check.paths=module.paths;
check._compile(harness.slice(0,boundary)+'\n('+scenarios.toString()+')().catch(e=>{console.error(e);process.exitCode=1;});',check.filename);
