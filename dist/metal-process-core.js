// Pilot: rectangular carbon-steel blanks. No cut path, yield, bend allowance,
// hole count, material price or CNC program is inferred from bounding dimensions.
(function(root){
'use strict';
const positive=x=>Number.isFinite(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>0;
const valid=x=>Number.isFinite(x)&&x>=0;
const catalogRows=c=>Array.isArray(c)?c:Array.isArray(c?.operations)?c.operations:[];
const keys=['amount','plannedCost','personHours','machineHours','suppliesCost'];
const unknown=()=>Object.fromEntries(keys.map(k=>[k,null]));
const routePart=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,42}$/.test(x);
const live=d=>d?.scope==='product_manufacturing'&&['confirmed','preliminary','needs_review'].includes(d.status)&&!d.unit_change_notice;
const rules={
 cut:{post:'P02',unit:'м реза',driver:'contourM',codes:{2:133,3:134,4:135,5:136,6:137,8:138,10:130,12:131,16:132,20:191}},
 bend:{post:'P09',unit:'гиб',driver:'bends',codes:{3:10,4:11,5:12,6:13,8:14,10:9}},
 drill:{post:'P25',unit:'отверстие',driver:'holes'}
};
function options(type,stock,catalog){
 if(!Object.hasOwn(rules,type)||stock?.family!=='carbon-steel'||!positive(stock.thicknessMm))return [];
 const r=rules[type],t=stock.thicknessMm;
 const number=type==='drill'?153:type==='cut'&&t<2?129:type==='bend'&&t<3?15:r.codes[t];
 if(!number)return [];
 const code='Р'+number;
 return catalogRows(catalog).filter(d=>live(d)&&d.id==='production-'+code&&d.code===code&&
  d.post_id===r.post&&d.unit===r.unit&&d.calculation_method==='direct_unit_rate'&&
  d.resource_type===(type==='drill'?'labor':'machine'));
}
function metrics(stock){
 const {lengthMm:l,widthMm:w,thicknessMm:t,quantity:n,densityKgM3:rho}=stock||{};
 if(stock?.family!=='carbon-steel')throw Error('Нужна подтверждённая заготовка из листовой углеродистой стали.');
 if(![l,w,t].every(positive)||!count(n)||rho!=null&&!positive(rho))throw Error('Проверьте размеры листа в мм, целое количество и плотность.');
 const areaM2=n*l*w/1e6,volumeM3=n*l*w*t/1e9,edgeAreaM2=2*n*(l+w)*t/1e6;
 const data={quantity:n,areaM2,volumeM3,edgeAreaM2,surfaceM2:2*areaM2+edgeAreaM2,massKg:rho==null?null:volumeM3*rho};
 if(!Object.values(data).every(v=>v===null||positive(v)))throw Error('Размеры заготовки вне диапазона.');
 return {...data,basis:'incoming-blank'};
}
function supportDefinition(catalog,post){
 const code='Р103.'+post;
 const rows=catalogRows(catalog).filter(d=>live(d)&&d.id==='production-'+code&&d.code===code&&
  d.post_id===post&&d.calculation_method==='operator_support'&&d.resource_type==='operator_support'&&d.unit==='н·ч');
 if(rows.length!==1)throw Error('Нужна единственная действующая ставка сопровождения '+post+'.');
 return rows[0];
}
function buildStep(step,stock,op,routeId,catalog,engine){
 if(!Object.hasOwn(rules,op.type))throw Error('Неизвестная операция с листовой сталью.');
 const rule=rules[op.type],driver=op[rule.driver];
 step.unit=rule.unit;
 if(!(op.type==='cut'?positive(driver):count(driver)))throw Error('Укажите фактический объём на один лист: '+rule.unit+'.');
 step.quantity=driver*stock.quantity;
 if(!positive(step.quantity)||op.type!=='cut'&&!count(step.quantity))throw Error('Объём вне диапазона.');
 const choices=options(op.type,stock,catalog);
 if(choices.length!==1||!op.definitionId||op.definitionId!==choices[0].id)throw Error('Выберите совместимую операцию для данной толщины листа, единицы и поста.');
 const d=choices[0];
 step.code=d.code;step.definitionId=d.id;
 step.source={id:d.id,code:d.code,status:d.status,revision:d.reference_revision??null,record:d.source_record??null};
 if(!engine?.makeLine||!engine.operatorSource||!engine.calculate)throw Error('Производственная модель недоступна.');
 const id='met'+routeId.length+'_'+routeId+'_'+step.id.length+'_'+step.id;
 const group={workPackage:'Лист '+routeId,segment:'Операция '+step.id};
 const line=engine.makeLine(d,id,{quantity:step.quantity},group);
 line.scope='unit';
 step.lineId=id;
 if(!engine.operatorSource(d))return [line];
 const support=supportDefinition(catalog,d.post_id);
 const operator=engine.makeLine(support,id+'_op',{quantity:null,machine_line_ids:[id]},{...group,autoSupport:true});
 operator.scope='batch';step.operatorLineId=operator.id;
 return [line,operator];
}
function summarize(step,rows){
 const row=rows.find(r=>r.id===step.lineId);
 const support=step.operatorLineId?rows.find(r=>r.id===step.operatorLineId):null;
 if(!row||step.operatorLineId&&!support)throw Error('Неполный результат расчёта поста.');
 const components=support?[row,support]:[row];
 if(support)step.operator={id:support.id,code:support.production.definition.code,personHours:support.personHours,amount:support.amount,plannedCost:support.plannedCost};
 for(const key of keys){
  if(key==='suppliesCost')continue;
  // Support references machine hours to compute attendance; it does not run a second machine.
  const values=(key==='machineHours'?[row]:components).map(r=>r[key]);
  if(!values.every(valid))throw Error('Не подтверждены норма или стоимость операции.');
  step[key]=values.reduce((a,b)=>a+b,0);
 }
 // Descriptive breakdown only; supplies are already part of plannedCost.
 const rate=row.production.definition.parameters?.supplies_or_purchased_cost_per_unit?.value;
 if(!valid(rate))throw Error('Не определён расход материалов операции.');
 step.suppliesCost=rate*step.quantity;
 if(!keys.every(k=>valid(step[k])))throw Error('Результат расчёта вне диапазона.');
}
function plan({stock,operations=[],catalog,engine=root.ProductionModelCore,routeId='preview'}={}){
 const issues=[],warnings=[],steps=[],lines=[],ids=new Set();
 let inputMetrics=null;
 try{
  inputMetrics=metrics(stock);
  if(!routePart(routeId))throw Error('Некорректный идентификатор маршрута.');
  if(!Array.isArray(operations))throw Error('Нужен список операций.');
 }catch(e){issues.push(e.message);return {ok:false,issues,warnings,steps,lines,inputMetrics,metrics:inputMetrics,totals:unknown()};}
 for(const [i,op] of operations.entries()){
  const id=op?.id??'step'+(i+1);
  const step={id,type:op?.type,unit:null,quantity:null,source:null,operator:null,...unknown(),issues:[]};
  steps.push(step);
  try{
   if(!op||!routePart(id)||ids.has(id))throw Error('Нужен уникальный идентификатор операции.');
   ids.add(id);
   lines.push(...buildStep(step,stock,op,routeId,catalog,engine));
  }catch(e){step.issues.push(e.message);}
 }
 if(lines.length){
  try{
   // Isolated one-product preview, using production-v1 invariants, not a quotation.
   const result=engine.calculate({engineVersion:engine.VERSION,name:'Лист',qty:1,markup:40,vat:0,overhead:0,transport:0,lines});
   issues.push(...result.errors);warnings.push(...result.warnings);
   for(const step of steps)if(!step.issues.length){
    try{summarize(step,result.rows);}catch(e){step.issues.push(e.message);}
   }
  }catch(e){issues.push(e.message);}
 }
 steps.forEach((s,i)=>issues.push(...s.issues.map(m=>(i+1)+'. '+m)));
 const totals=unknown();
 if(!issues.length)for(const key of keys){
  const value=steps.reduce((v,s)=>v+s[key],0);
  if(!valid(value)){issues.push('Переполнение итогов.');break;}
  totals[key]=value;
 }
 // No partial financial transfer. Geometry remains the original blank only.
 return {ok:!issues.length,issues,warnings,inputMetrics,metrics:inputMetrics,steps,
  lines:issues.length?[]:lines,totals:issues.length?unknown():totals};
}
const api=Object.freeze({options,metrics,plan});
root.CJMetalProcessCore=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
