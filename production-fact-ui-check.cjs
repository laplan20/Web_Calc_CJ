// In-memory station check. Does not open or persist any browser or production data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = path.resolve(process.argv[2] || __dirname, 'dist');
const key = 'cj-sanding-fact-local/1';
const storage = new Map(), errors = [], exportsMade = [];
let now = Date.UTC(2026,0,1), full = false;
function boot(estimate) {
  const fields = new Map(), buttons = new Map();
  function el(id) {
    if (!fields.has(id)) fields.set(id, {
      value:'', innerHTML:'', replaceChildren(){},addEventListener(){},
      querySelectorAll(selector) {
        assert.equal(selector,'[data-fact]');
        buttons.clear();
        return Array.from(this.innerHTML.matchAll(/data-fact="([^"]+)"/g), ([_,fact])=>({
          dataset:{fact},addEventListener(event,fn){assert.equal(event,'click');buttons.set(fact,fn);}
        }));
      }
    });
    return fields.get(id);
  }
  const ctx = { $:el, structuredClone, render(){}, esc:x=>String(x??'').replaceAll('<','&lt;'), dec:String,
    Date:class extends Date {static now(){return now;}},
    crypto:{randomUUID:()=> 'synthetic-only'}, toast:x=>errors.push(x),
    download:(name,text)=>exportsMade.push(JSON.parse(text)),
    localStorage:{
      getItem:k=>storage.get(k)??null,
      setItem(k,v){assert.equal(k,key);if(full)throw Error('quota');storage.set(k,v);}
    }
  };
  if(estimate)ctx.state=estimate;
  ctx.window=ctx;
  vm.createContext(ctx);
  for (const name of ['production-fact-core','production-fact-plan-core','cj-local-pilots']) {
    vm.runInContext(fs.readFileSync(path.join(src,name+'.js'),'utf8'),ctx,{filename:name});
  }
  ctx.CJLocalPilots.mount();
  return {
    set:(id,v)=>{el('cj-fact-'+id).value=String(v);},
    press:(btn,minutes=0)=>{now+=minutes*60000;assert(buttons.has(btn),btn);buttons.get(btn)();},
    compare:ctx.CJProductionFactCore.compare
  };
}
const journal=()=>JSON.parse(storage.get(key));
let ui=boot();
ui.set('worker','test-worker');
ui.set('job','test-job');
ui.set('plan',14);
ui.press('start');
ui.press('work',25);
const persisted=storage.get(key);
ui=boot();
assert.equal(storage.get(key),persisted);
ui.press('service',180);
ui.set('reason','test-wait');
ui.press('pause',15);
ui.set('good',10);
ui.set('volume',12);
full=true;
const beforeFinish=storage.get(key);
ui.press('finish',20);
assert.equal(storage.get(key),beforeFinish);
assert.equal(errors.length,1);
assert.match(errors.pop(),/сохран|место/);
full=false;
ui.press('finish');
assert.deepEqual(errors,[]);
const {sessions,open}=journal();
assert.equal(open,null);
assert.equal(sessions.length,1);
const [s]=sessions;
assert.equal(s.status,'submitted');
assert.equal(s.consumption[0].quantity,null);
assert.equal(s.intervals[3].reason,'test-wait');
const actual=ui.compare(sessions,s.processedAreaM2,s.plan);
assert.equal(actual.pure,15);
assert.equal(actual.withService,16.25);
assert.equal(actual.full,20);
assert.equal(actual.approved,false);
assert.equal(exportsMade.length,0);
ui=boot();
ui.press('export');
assert.deepEqual(exportsMade,[journal()]);
assert.deepEqual(errors,[]);
assert.equal(storage.size,1);
const catalog=require(path.join(src,'production-catalog.js'));
const matches=catalog.operations.filter(o=>o.id===s.operationId);
assert.equal(matches.length,1);
assert.match(matches[0].source_name,/шлифов/i);
console.log('Offline station: reload, interrupted write, retry, explicit export, operation identity OK.');
const beforeConflict=storage.get(key);
const validFromOtherTab=JSON.stringify({version:1,open:null,sessions:[]});
ui=boot();
storage.set(key,validFromOtherTab);
ui.set('worker','second-test');
ui.set('job','write-must-not-win');
ui.press('start');
assert.equal(storage.get(key),validFromOtherTab);
assert.match(errors.pop(),/изменён/);
storage.set(key,beforeConflict+'broken');
ui=boot();
ui.set('worker','third-test');
ui.set('job','must-preserve-damaged-data');
ui.press('start');
assert.equal(storage.get(key),beforeConflict+'broken');
assert.match(errors.pop(),/повреждён/);
console.log('No overwrite on competing edits or corrupt storage.');

storage.clear();
const pin={version:1,productQuantity:3,quantityBasis:'product',catalogRevision:'fixture-only',
 route:{routeId:'board-route',materialId:'board',operations:[{id:'sand',type:'sanding',code:'Р187'}]},
 result:{steps:[{id:'sand',type:'sanding',code:'Р187',unit:'м²',quantity:6,autoQuantity:6,personHours:1.5,
   before:{quantity:10,lengthMm:3000,widthMm:100,thicknessMm:40},source:{id:'production-Р187',code:'Р187',status:'confirmed'}}]}};
const estimate={qty:10,cjMaterialProcessPilot:pin,lines:[{cjMaterialProcess:{routeId:'board-route',operationId:'sand'},
 production:{selected:true,definition:{id:'production-Р187'},inputs:{quantity:6}}}]};
ui=boot(estimate);
ui.set('worker','planned-worker');ui.set('job','planned-job');ui.set('assignment','sand');ui.set('plan',99);
ui.press('start');
assert.equal(journal().open.assignment.areaM2,18);
assert.equal(journal().open.assignment.partCount,30);
assert.equal(journal().open.plan,15);
estimate.cjMaterialProcessPilot.productQuantity=100;
ui=boot(estimate);
ui.press('work',15);ui.set('good',30);ui.set('volume',18);
ui.press('finish',270);
assert.equal(journal().sessions[0].assignment.areaM2,18);
assert.equal(journal().sessions[0].assignment.sourceRevision,'fixture-only');
assert.equal(journal().sessions[0].plan,15);
assert.equal(ui.compare(journal().sessions,18,15).pure,15);
console.log('Plan snapshot survives source edits and reload without manual-rate overwrite.');
