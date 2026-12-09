const fs=require('node:fs'),assert=require('node:assert/strict'),Module=require('node:module');
const harness=fs.readFileSync('production-ui-check.cjs','utf8'),boundary=harness.indexOf('\nrun(`');
const scenarios=`
run('state=blank();state.lines=[{...lineFrom(CATALOG.find(x=>x.kind==="material")),qty:1,price:null,confirmed:false}];const releaseBefore=JSON.stringify(state);page=15;renderBreakdown();');
assert.ok(elements.get('app').innerHTML.includes('Доля не определена'));
assert.ok(!elements.get('app').innerHTML.includes('0% себестоимости'),'Unknown totals must not be shown as a zero share');
assert.equal(run('JSON.stringify(state)'),run('releaseBefore'),'Presentation does not change calculation inputs');
run('state.lines[0].price=0;renderBreakdown();');assert.ok(elements.get('app').innerHTML.includes('0% себестоимости'),'An explicit zero remains a zero');
run('state.lines[0].price=100;const releaseResult=CostEngine.calculate(state);renderBreakdown();');assert.ok(elements.get('app').innerHTML.includes(run('dec(releaseResult.M/releaseResult.C*100)+"% себестоимости"')));
assert.equal(run('breakdownShareLabel(null,100)'),'Доля не определена');assert.equal(run('breakdownShareLabel(10,null)'),'Доля не определена');assert.equal(run('breakdownShareLabel(25,100)'),'25% себестоимости');
assert.equal(run('money(-0)'),run('money(0)'));assert.equal(run('dec(-0)'),run('dec(0)'));assert.equal(run('money(null)'),'—');assert.ok(run('money(-1)').includes('-'),'Real negative amounts retain their sign');
assert.ok(run('clientCostSelector("release-select","total","")').includes('>Единая сумма</option>'));
assert.ok(run('clientCostSelector("release-select","sections","")').includes('>По разделам</option>'));
console.log('PASS: cost share presentation distinguishes unknown/zero/known, rendering preserves inputs, and short cost-view labels retain values.');
`;
const check=new Module(__filename+'-harness',module);check.filename=__filename+'-harness';check.paths=module.paths;check._compile(harness.slice(0,boundary)+scenarios,check.filename);
