// Isolated browser-like DOM harness; never opens or writes user storage.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const elements=new Map(),store=new Map();
function element(id=''){return {innerHTML:'',textContent:'',style:{},value:'',open:false,dataset:{},classList:{remove(){}},
 setAttribute(){},removeAttribute(){},append(){},prepend(){},replaceChildren(){},insertAdjacentHTML(where,s){this.innerHTML+=s;},focus(){},showModal(){this.open=true;},close(){this.open=false;},
 addEventListener(k,fn){this[k]=fn;},querySelectorAll(){return [];},
 querySelector(s){if(id==='cj-assembly-pilot'&&s==='[data-assm-apply]'&&this.innerHTML.includes('data-assm-apply')&&!this.innerHTML.includes('data-assm-apply disabled'))return get('test-assembly-apply');if(id==='cj-metal-pilot'&&s==='[data-metal-apply]'&&this.innerHTML.includes('data-metal-apply')&&!this.innerHTML.includes('data-metal-apply disabled'))return get('test-metal-apply');if(id==='app'&&s==='[data-cj-apply]'){if(this.innerHTML.includes('data-cj-apply')&&!this.innerHTML.includes('data-cj-apply disabled'))return get('test-apply');}return null;}};}
const get=id=>{if(!elements.has(id))elements.set(id,element(id));return elements.get(id);};
const c={console,crypto,structuredClone,TextEncoder,Intl,Date,Math,JSON,Map,Set,WeakMap,Number,String,Object,Array,Blob,URL,setTimeout(){},clearTimeout(){},location:{protocol:'file:'},document:{body:element(),getElementById:get,createElement:()=>element(),querySelectorAll(){return[];}},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},fetch:async()=>{throw Error('offline')},navigator:{onLine:false},addEventListener(){},matchMedia(){return {matches:false}},scrollTo(){}};
c.window=c;vm.createContext(c);
const scripts=[...fs.readFileSync('dist/index.html','utf8').matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]);
for(const script of scripts)if(script!=='graph-react.js')vm.runInContext(fs.readFileSync('dist/'+script,'utf8'),c,{filename:script});
const run=source=>vm.runInContext(source,c);
const id=run(`(() => {
 const record=CATALOG.find(x=>x.kind==='material'&&x.sheet==='Пиломатериалы'&&/доска|брус/i.test(x.name)&&!/фанера|палуба|плита|шпон/i.test(x.name));
 if(!record)throw Error('Cannot locate board test record');
 state=ProductionModelCore.migrate(blank(),productionDefinitions());
 state.qty=3;
 state.lines=[{...lineFrom(record),id:'wood',qty:1}];
 return state.draftId;
})()`);
store.set('cj-material-route-pilot/1/'+id,JSON.stringify({version:1,materialId:'wood',stock:{lengthMm:3000,widthMm:100,thicknessMm:40,quantity:10},operations:[{id:'sand',type:'sanding',code:'Р187',faces:2,sides:0,ends:0},{id:'trim',type:'crosscut',code:'ДР.ТОРЦ',cutsPerBoard:2}]}));
const before=run('JSON.stringify(state)');
run('page=21;render()');
assert.match(get('app').innerHTML,/Объём: 6 м²/);
assert.match(get('app').innerHTML,/Объём: 20 торец/);
assert.match(get('cj-local-pilots').innerHTML,/Журнал только на этом устройстве/);
assert.equal(run('JSON.stringify(state)'),before,'Opening the pilot does not write into the estimate');
const apply=get('test-apply').click;assert.equal(typeof apply,'function');apply();apply();
assert.match(get('app').innerHTML,/Работы уже перенесены/);
const audit=JSON.parse(run(`JSON.stringify(state.lines.filter(l=>l.cjMaterialProcess).map(l=>[l.production.definition.code,l.production.inputs.quantity,l.scope==='unit']))`));
assert.deepEqual(audit,[['Р187',6,true],['ДР.ТОРЦ',20,true]]);
assert.equal(run('state.lines.find(l=>l.id==="wood").qty'),1,'Purchasing geometry is untouched');
assert.equal(run('CostEngine.calculate(state).rows.find(l=>l.production?.definition.code==="Р187").measure'),18);
assert.match(run('JSON.stringify(state.cjMaterialProcessPilot)'),/referenceRevision|catalogRevision/);
assert.equal(run("state.cjMaterialProcessPilot.productQuantity"),3);
assert.match(get('cj-local-pilots').innerHTML,/План из перенесённого маршрута/);
assert.match(get('cj-local-pilots').innerHTML,/18 м² на партию/);
run('state=CalculationArchive.capture(state);render()');
const archived=run('JSON.stringify(state.archive)');
apply();
assert.equal(run('JSON.stringify(state.archive)'),archived,'A saved quote cannot change');
console.log('Pilot UI: route preview, layer quantities, idempotent transfer, batch scaling and archive protection passed.');

const metalDraft=run(`(() => {
 const record=CATALOG.find(x=>x.id==='Металлопрокат:46');
 if(!record)throw Error('Missing synthetic reference to public sheet');
 state=ProductionModelCore.migrate(blank(),productionDefinitions());
 state.qty=3;
 state.lines=[{...lineFrom(record),id:'plain-sheet',qty:1}];
 return state.draftId;
})()`);
const sheet={family:'carbon-steel',lengthMm:500,widthMm:400,thicknessMm:3,quantity:2};
const routes=[{routeId:'sheet-route',materialId:'plain-sheet',stock:sheet,operations:[
 {id:'cut',type:'cut',definitionId:'production-Р134',contourM:1.8},
 {id:'drill',type:'drill',definitionId:'production-Р153',holes:4},
 {id:'bend',type:'bend',definitionId:'production-Р10',bends:2}
]}];
store.set('cj-metal-route/1/'+metalDraft,JSON.stringify({version:1,selected:'plain-sheet',routes}));
const beforeMetal=run('JSON.stringify(state)');
run('page=21;render()');
assert.equal(run('JSON.stringify(state)'),beforeMetal);
assert.match(get('cj-metal-pilot').innerHTML, /Объём: 8 отверстие/);
const applyMetal=get('test-metal-apply').click;
assert.equal(typeof applyMetal,'function',get('cj-metal-pilot').innerHTML);applyMetal();applyMetal();
assert.match(get('cj-metal-pilot').innerHTML,/Маршрут уже перенесён/);
const metalActual=JSON.parse(run(`JSON.stringify(ProductionModelCore.calculate(state,state.qty).rows.filter(l=>l.cjMaterialProcess?.kind==='steel-sheet').map(l=>[l.production.definition.code,l.measure,l.scope,l.production.inputs.machine_line_ids??null]))`));
assert.equal(metalActual.length,5);
assert.equal(metalActual.filter(x=>x[3]&&x[2]==='batch').length,2);
assert.equal(metalActual.find(x=>x[0]==='Р153')[1],24);
assert.ok(Math.abs(metalActual.find(x=>x[0]==='Р134')[1]-10.8)<1e-9);
assert.equal(run('state.lines.find(l=>l.id==="plain-sheet").qty'),1);
console.log('Metal UI: explicit drivers, batch scaling, two linked operators, material untouched, idempotent transfer.');

const assemblyDraft=run(`(() => {
 const record=CATALOG.find(x=>x.id==='Металлопрокат:46');
 state=ProductionModelCore.migrate(blank(),productionDefinitions());
 state.qty=3;state.lines=[{...lineFrom(record),id:'frame-member-a',qty:1},{...lineFrom(record),id:'frame-member-b',qty:2}];
 return state.draftId;
})()`);
const route={version:1,routeId:'frame-group',materialIds:['frame-member-a','frame-member-b'],family:'carbon-steel',
 scope:'unit',quantity:2,separateAssembly:false,operations:[
 {id:'weld',type:'weld',definitionId:'production-Р95',massKg:10,seamM:2,weldHours:0.6},
 {id:'finish',type:'assembly',definitionId:'production-Р149',personHours:0.5}
]};
const aKey='cj-assembly-route/1/'+assemblyDraft;store.set(aKey,JSON.stringify(route));
const beforeAssembly=run('JSON.stringify(state)');run('page=21;render()');
assert.equal(run('JSON.stringify(state)'),beforeAssembly);
assert.match(get('cj-assembly-pilot').innerHTML,/не включена в работы по металлу/);
assert.match(get('cj-assembly-pilot').innerHTML,/data-assm-apply disabled/);
const separated=run(`(()=>{const d=JSON.parse(localStorage.getItem('${aKey}'));d.separateAssembly=true;return JSON.stringify(d);})()`);
store.set(aKey,separated);
run(`state.draftId='test-reset-assembly-cache';render();state.draftId='${assemblyDraft}';render()`);
const assemblyApply=get('test-assembly-apply').click;
assert.equal(typeof assemblyApply,'function',get('cj-assembly-pilot').innerHTML);
assemblyApply();assemblyApply();
assert.match(get('cj-assembly-pilot').innerHTML,/Работы уже перенесены/);
const assemblyRows=JSON.parse(run(`JSON.stringify(ProductionModelCore.calculate(state,state.qty).rows.filter(l=>l.cjAssemblyProcess).map(l=>[l.production.definition.code,l.measure,l.cjAssemblyProcess.materialIds.length]))`));
assert.deepEqual(assemblyRows,[['Р95',60,2],['Р149',3,2]]);
assert.equal(run('state.lines.filter(l=>l.kind==="material").reduce((s,l)=>s+l.qty,0)'),3);
assert.match(get('cj-assembly-pilot').innerHTML,/Предпросмотр не добавляет расходы/);
console.log('Assembly UI: multiple inputs preserved, overlap blocked, per-product quantity scaled, transfer is idempotent.');
