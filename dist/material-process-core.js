// Board-only route preview. No writes to prices, stock, financial lines or snapshots.
(function(root){
'use strict';
const codes=Object.freeze({sanding:'Р187',chamfer:'Р185',endChamfer:'Р186',crosscut:'ДР.ТОРЦ'});
const units={sanding:'м²',chamfer:'м',endChamfer:'торец',crosscut:'торец'};
const finite=x=>Number.isFinite(x)&&x>=0, positive=x=>finite(x)&&x>0;
const count=(x,min=1,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const mul=(a,b)=>finite(a)&&finite(b)&&finite(a*b)?a*b:null;
const sum=xs=>xs.every(finite)&&finite(xs.reduce((a,b)=>a+b,0))?xs.reduce((a,b)=>a+b,0):null;
function metrics(stock){
 const {lengthMm:l,widthMm:w,thicknessMm:t,quantity:n,densityKgM3:rho}=stock;
 if(![l,w,t].every(positive)||!count(n)||rho!=null&&!positive(rho))throw Error('Проверьте размеры доски в мм, целое количество и плотность.');
 const lengthM=n*l/1000,volumeM3=n*l*w*t/1e9,wideFaceM2=n*l*w/1e6,wideFacesM2=2*wideFaceM2,
 narrowFacesM2=2*n*l*t/1e6,endsM2=2*n*w*t/1e6,longFacesM2=wideFacesM2+narrowFacesM2;
 const result={quantity:n,lengthM,volumeM3,wideFaceM2,wideFacesM2,narrowFacesM2,endsM2,longFacesM2,
  surfaceM2:longFacesM2+endsM2,longEdgesM:4*lengthM,endPerimetersM:4*n*(w+t)/1000,endCount:2*n,massKg:rho==null?null:rho*volumeM3};
 if(Object.values(result).some(v=>v!==null&&!positive(v)))throw Error('Размеры вне диапазона.');
 return result;
}
function geometry(s,op,b){
 const m=metrics(b),n=b.quantity;
 const choice=(key,max)=>{const value=op[key]===undefined?max:op[key];if(!count(value,0,max))throw Error('Выберите число граней, рёбер или торцов в допустимых пределах.');return value;};
 switch(op.type){
 case 'sanding':
  s.autoQuantity=m.wideFaceM2*choice('faces',2)+m.narrowFacesM2*choice('sides',2)/2+m.endsM2*choice('ends',2)/2;break;
 case 'chamfer':s.autoQuantity=m.lengthM*choice('edges',4);break;
 case 'endChamfer':s.autoQuantity=n*choice('ends',2);break;
 case 'crosscut': {
  const {cutsPerBoard:c,targetLengthMm:l,kerfMm:k}=op,p=op.piecesPerBoard===undefined?1:op.piecesPerBoard;
  if(!count(c)||!count(c*n))throw Error('Подтвердите фактическое число резов на заготовку.');
  s.autoQuantity=c*n;
  if(l==null){s.after=null;s.outputPending=true;return;}
  if(!positive(l)||!count(p)||!count(p*n)||p>c+1||k!=null&&!finite(k))throw Error('Проверьте длину, пропил и выход деталей на доску.');
  const rest=b.lengthMm-l*p;
  if(rest<0||k!=null&&c*k>rest+1e-9||p===c+1&&k!=null&&rest-c*k>1e-9)throw Error('Выход деталей не соответствует длине заготовки и числу резов.');
  s.after={...b,lengthMm:l,quantity:n*p};
  s.balance={lossAndRemainderM:n*rest/1000,lossAndRemainderM3:n*rest*b.widthMm*b.thicknessMm/1e9,
   kerfM:k==null?null:n*c*k/1000,remainderM:k==null?null:n*Math.max(0,rest-c*k)/1000};
  metrics(s.after);return;
 }
 default:throw Error('Неизвестная операция с доской.');
 }
 if(!positive(s.autoQuantity))throw Error('Выберите обрабатываемые поверхности или рёбра.');
}
// Use the installed calculation engine for production definitions. Resource-only
// fixtures also work in isolation. Consumables are included once, not a surcharge.
function priceStep(s,op,d,engine){
 const q=s.quantity,P=k=>d.parameters?.[k]?.value;
 const crew=d.calculation_method==='crew_cycle';
 s.source={id:d.id,code:d.code,revision:d.reference_revision??null,status:d.status??null,record:d.source_record??null};
 const person=crew?mul(d.cycle?.workers,d.cycle?.minutes_per_unit):P('person_hours_per_unit');
 s.personHours=mul(q,crew&&finite(person)?person/60:person);
 s.machineHours=mul(q,P('machine_hours_per_unit'));
 const manual=op.personHoursOverride!=null;
 if(manual){
  if(!finite(op.personHoursOverride)||!s.overrideReason)throw Error('Укажите корректные ручные часы и причину.');
  s.personHours=op.personHoursOverride;
 }
 const resources=d.consumables;
 if(Array.isArray(resources)&&resources.length){
  s.resources=resources.map(r=>{const quantity=mul(q,r.perUnit);return {name:r.name,unit:r.unit,quantity,amount:mul(quantity,r.price)};});
  s.suppliesCost=sum(s.resources.map(r=>r.amount));
 }else s.suppliesCost=mul(q,crew?d.cost_model?.consumables_per_unit??P('supplies_or_purchased_cost_per_unit'):P('supplies_or_purchased_cost_per_unit'));
 const cost=(hours,rate)=>hours===0?0:mul(hours,rate);
 s.amount=mul(q,d.pricing?.current_unit_price);
 s.plannedCost=d.resource_costing?sum([cost(s.personHours,crew?d.cost_model?.labor_cost_per_person_hour:P('cost_per_person_hour')),
  cost(s.machineHours,P('cost_per_machine_hour')),s.suppliesCost]):mul(q,d.cost_model?.unit_cost);
 if(crew&&!d.pricing?.manual_override)s.amount=sum([mul(s.personHours,d.pricing?.hourly_rate),mul(q,d.pricing?.consumables_per_unit)]);
 if(engine&&d.calculation_method&&!manual&&!s.resources&&q>0){
  const result=engine.calculateLine(d,{quantity:q});
  s.amount=result.amount;s.plannedCost=result.plannedCost;
 }
 if(![s.amount,s.plannedCost,s.personHours,s.machineHours,s.suppliesCost].every(finite))s.issues.push('В справочнике не хватает цены, норм времени или расходников.');
}
function plan({stock,operations=[],catalog,quantityBasis='batch',productQuantity=1,engine=root.ProductionModelCore}={}){
 const rows=Array.isArray(catalog)?catalog:catalog?.operations||[];
 const steps=[],issues=[],ids=new Set(),totals={};
 let current={...stock},inputMetrics=null;
 try{
  if(!['product','batch'].includes(quantityBasis)||!count(productQuantity))throw Error('Проверьте тираж и базу количества.');
  if(quantityBasis==='product'){metrics(current);current.quantity*=productQuantity;}
  inputMetrics=metrics(current);
 }catch(e){issues.push(e.message);current=null;}
 const inputStock=current;
 for(const op of operations){
  const type=op.type,code=op.code===undefined?codes[type]:op.code;
  const s={id:op.id,type,code,unit:units[type],before:current,after:current,autoQuantity:null,quantity:null,
   amount:null,plannedCost:null,personHours:null,machineHours:null,suppliesCost:null,source:null,issues:[],
   overrideReason:String(op.overrideReason??'').trim(),overridden:op.quantityOverride!=null};
  steps.push(s);
  try{
   if(!current)throw Error('Укажите размеры и количество деталей после раскроя.');
   if(op.id!=null&&ids.has(op.id))throw Error('Повтор идентификатора операции.');
   ids.add(op.id);
   geometry(s,op,current);
   s.quantity=s.overridden?op.quantityOverride:s.autoQuantity;
   if(!finite(s.quantity)||s.overridden&&!s.overrideReason||s.unit==='торец'&&!count(s.quantity,0))throw Error('Проверьте ручной объём и укажите причину изменения.');
   const defs=rows.filter(d=>d.code===code);
   if(code!==codes[type]||defs.length!==1)throw Error('Нужна однозначная производственная операция '+codes[type]+'.');
   const d=defs[0];
   if(d.unit!==s.unit||d.scope&&d.scope!=='product_manufacturing'||['inactive','out_of_scope'].includes(d.status))throw Error('Несовместимая единица или недействующая операция.');
   priceStep(s,op,d,engine);
  }catch(e){s.issues.push(e.message);if(s.autoQuantity==null||type==='crosscut'&&s.after===s.before)s.after=null;}
  current=s.after;
  issues.push(...s.issues.map(msg=>(steps.length)+'. '+msg));
 }
 for(const k of ['amount','plannedCost','personHours','machineHours','suppliesCost'])totals[k]=inputMetrics?sum(steps.map(s=>s[k])):null;
 return {ok:!issues.length,issues,inputStock,inputMetrics,stock:current,metrics:current?metrics(current):null,steps,totals};
}
const api=Object.freeze({plan,metrics,codes});
root.CJMaterialProcessCore=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
