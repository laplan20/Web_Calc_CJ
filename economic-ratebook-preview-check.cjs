'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require.resolve('./dist/economic-ratebook-preview-core.js');
const {preview} = require(path);
const op = {
  code:'EX1', name:'Пример', unit:'м', shop:'S', post:'P', center:'X', scope:'active',
  approval:'pending_cj', auto_apply:false, can_issue:false, blockers:'',
  direct_labor_rub:0, local_oh_rub:0, corporate_rub:0, machine_rub:0, consumables_or_external_rub:0,
  linked_operator_full_rub:0, base_without_linked_operator:0, full_reference_cost_rub:0, known_partial_rub:0
};
const incomplete = {...op, code:'EX2', blockers:'Нет нормы', full_reference_cost_rub:null,
  base_without_linked_operator:null, known_partial_rub:3, machine_rub:2, consumables_or_external_rub:1};
const book = {
  schema:'cj-economic-ratebook/1', revision:'synthetic', currency:'RUB', status:'estimated_unapproved',
  auto_apply:false, can_issue:false, employees:[{name:'PRIVATE_SENTINEL'}],
  summary:{catalog_blob_sha:'a'.repeat(40), operation_count:3, numeric_reference_count:1, blocked_active_count:1, excluded_count:1},
  centers:[{center:'X'}], machines:[{id:'M',full_resource_rub_h:2}], prices:[{id:'A',unit:'кг',price_rub:1}],
  operations:[op,incomplete,{...incomplete,code:'EX3',scope:'inactive'}],
  operation_components:[
    {component_type:'machine',code:'EX2',resource_id:'M',quantity:1,rate_rub:2,amount_rub:2,unit:'маш·ч'},
    {component_type:'consumable',code:'EX2',resource_id:'A',quantity:1,rate_rub:1,amount_rub:1,unit:'кг'}
  ]
};
const catalog = {operations:book.operations.map(x=>({code:x.code,unit:x.unit,shop_id:x.shop,post_id:x.post}))};
const original = JSON.stringify(book);
const result = preview(book,catalog);
assert.equal(JSON.stringify(book),original);
assert.equal(result.rows[0].fullReferenceCostRub,0);
assert.equal(result.rows[1].fullReferenceCostRub,null);
assert.equal(result.rows[1].knownPartialRub,3);
assert.equal(result.incompleteCount,2);
assert.equal(result.blockedActiveCount,1);
assert.equal(result.excludedCount,1);
assert.equal(result.can_issue,false);
assert.equal(result.auto_apply,false);
assert.equal(result.catalogChecked,true);
assert.equal(preview(original,null).catalogChecked,false);
assert(!JSON.stringify(result).includes('PRIVATE_SENTINEL'));
assert.throws(()=>{result.rows[0].fullReferenceCostRub=1;});
assert.throws(()=>preview('{'));
for (const mutate of [
  b=>b.schema='unknown', b=>b.status='approved', b=>b.auto_apply=true, b=>delete b.can_issue,
  b=>b.operations[0].can_issue=true, b=>b.operations[0].code='EX2', b=>b.operations[0].unit='шт',
  b=>b.operations[0].post='wrong', b=>b.operations[0].direct_labor_rub=null,
  b=>b.operations[1].full_reference_cost_rub=3, b=>b.operations[1].known_partial_rub=NaN,
  b=>b.operation_components[0].resource_id='?', b=>b.operation_components[0].code='?',
  b=>b.operation_components[1].unit='м', b=>b.prices[0].price_rub=null, b=>b.summary.excluded_count=0
]){
  const copy=JSON.parse(original);
  mutate(copy);
  assert.throws(()=>preview(copy,catalog));
}
const window = {PRODUCTION_CATALOG:catalog};
vm.runInNewContext(fs.readFileSync(path,'utf8'),{window});
assert.equal(JSON.stringify(window.CJEconomicRatebookPreview.preview('\uFEFF'+original)),JSON.stringify(result));
console.log('economic-ratebook-preview: OK');
