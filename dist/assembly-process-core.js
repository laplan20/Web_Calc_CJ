// Shop assemblies only. Input materials already exist in the estimate. A seam
// measurement is never a substitute for the catalogued mass of a welded assembly.
(function(root){
'use strict';
const rules={
 weld:{scope:'product_manufacturing',post:'P12',unit:'кг',driver:'massKg'},
 metalAssembly:{scope:'product_manufacturing',post:'P12',unit:'кг',driver:'massKg'},
 assembly:{scope:'inhouse_assembly_and_finishing',post:'P28',unit:'чел·ч',driver:'personHours'}
};
const families=['carbon-steel','aisi304','mixed'];
const keys=['amount','plannedCost','personHours','machineHours','suppliesCost'];
const blank=()=>Object.fromEntries(keys.map(k=>[k,null]));
const positive=v=>Number.isFinite(v)&&v>0;
const valid=v=>Number.isFinite(v)&&v>=0;
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,42}$/.test(v);
function options(type,family,catalog){
 if(!Object.hasOwn(rules,type)||!families.includes(family))return [];
 if(type==='weld'&&family==='mixed')return [];
 const code=type==='assembly'?'Р149':type==='metalAssembly'?'Р151':family==='aisi304'?'Р96':'Р95';
 const r=rules[type],defs=Array.isArray(catalog)?catalog:catalog?.operations;
 if(!Array.isArray(defs))return [];
 return defs.filter(d=>d?.id==='production-'+code&&d.code===code&&d.scope===r.scope&&d.post_id===r.post&&
  d.unit===r.unit&&d.calculation_method==='direct_unit_rate'&&!d.unit_change_notice&&
  ['confirmed','preliminary','needs_review'].includes(d.status));
}
function alternatives(a,b){
 const group=['Р95','Р96','Р151'];
 return a.code===b.code||group.includes(a.code)&&group.includes(b.code)||
  a.incompatible_in_same_work_package?.includes(b.code)||b.incompatible_in_same_work_package?.includes(a.code)||
  a.alternative_group_id&&a.alternative_group_id===b.alternative_group_id;
}
function inspectInputs(routeId,materialIds,existingLines,issues){
 if(!Array.isArray(materialIds)||materialIds.length<2||new Set(materialIds).size!==materialIds.length||
   materialIds.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id))){
  issues.push('Выберите как минимум две разные строки материалов.');return;
 }
 if(!Array.isArray(existingLines)){issues.push('Нужны исходные строки расчёта.');return;}
 for(const id of materialIds){
  const matches=existingLines.filter(l=>l?.id===id);
  if(matches.length!==1||matches[0].kind!=='material')issues.push('Не найдена однозначная строка материала: '+id+'.');
 }
 for(const l of existingLines){
  const ref=l?.cjAssemblyProcess;
  if(!ref)continue;
  if(ref.routeId===routeId){issues.push('Этот маршрут уже добавлен.');break;}
  if(!Array.isArray(ref.materialIds)||ref.materialIds.some(id=>materialIds.includes(id))){
   issues.push('Материал уже связан с другой сборкой. Разделите объём на самостоятельные строки.');break;
  }
 }
}
function build(step,op,ctx){
 const {catalog,engine,routeId,materialIds,scope,quantity,family,separateAssembly}=ctx;
 const type=op.type;
 if(!Object.hasOwn(rules,type))throw Error('Неизвестная сборочная операция.');
 const rule=rules[type];
 step.unit=rule.unit;
 const defs=options(type,family,catalog);
 if(defs.length!==1||defs[0].id!==op.definitionId)throw Error('Выберите действующую цеховую операцию для указанного материала и единицы.');
 const d=defs[0];
 step.definitionId=d.id;step.code=d.code;
 step.source={id:d.id,code:d.code,status:d.status,record:d.source_record??null,revision:d.reference_revision??null};
 if(type==='weld'){
  if(op.seamM==null&&op.weldHours==null)throw Error('Укажите длину швов либо время сварки по карте. Из размеров детали они не выводятся.');
  if([op.seamM,op.weldHours].some(v=>v!=null&&(!positive(v)||!positive(v*quantity))))throw Error('Проверьте длину швов и время сварки.');
  step.seamM=op.seamM==null?null:op.seamM*quantity;
  step.weldHours=op.weldHours==null?null:op.weldHours*quantity;
 }
 const driver=op[rule.driver];
 if(!positive(driver)||!positive(driver*quantity))throw Error(type==='weld'?'Укажите массу свариваемой конструкции. Отдельной нормы на метр шва или час сварки нет.':
  type==='assembly'?'Укажите суммарные человеко-часы участников на одну сборку.':'Укажите массу собираемого металла на одну сборку.');
 step.quantity=driver*quantity;
 if(!engine?.makeLine||!engine.calculate||engine.operatorSource(d))throw Error('Требуется совместимая производственная модель.');
 const id='asm'+routeId.length+'_'+routeId+'_'+step.id;
 const row=engine.makeLine(d,id,{quantity:step.quantity},{workPackage:'Сборка '+routeId,segment:'Группа '+routeId});
 row.scope=scope;
 row.cjAssemblyProcess={version:1,routeId,materialIds:[...materialIds],operationId:step.id,type,definitionId:d.id,
  family,scope,quantity,driver:rule.driver,perGroup:driver,separateAssembly:separateAssembly===true,
  seamM:type==='weld'?op.seamM??null:null,weldHours:type==='weld'?op.weldHours??null:null};
 step.lineId=id;
 return row;
}
function plan({routeId='preview',materialIds,family,scope,quantity,operations=[],catalog,engine=root.ProductionModelCore,
 existingLines,separateAssembly=false}={}){
 const issues=[],warnings=[],steps=[],lines=[],ids=new Set();
 function finish(){
  const totals=blank();
  if(!issues.length)for(const k of keys){
   const value=steps.reduce((acc,s)=>acc+s[k],0);
   if(!valid(value)){issues.push('Итоги вне диапазона.');break;}
   totals[k]=value;
  }
  return {ok:!issues.length,issues:[...new Set(issues)],warnings:[...new Set(warnings)],steps,
   lines:issues.length?[]:lines,totals:issues.length?blank():totals};
 }
 if(!key(routeId))issues.push('Некорректный идентификатор сборки.');
 if(!families.includes(family))issues.push('Выберите материал сборки.');
 if(!['unit','batch'].includes(scope))issues.push('Выберите объём на одно изделие или на всю партию.');
 if(!Number.isSafeInteger(quantity)||quantity<1)issues.push('Укажите целое количество сборок больше нуля.');
 if(!Array.isArray(operations)||!operations.length)issues.push('Добавьте операцию сборки.');
 inspectInputs(routeId,materialIds,existingLines,issues);
 if(issues.length)return finish();
 const ctx={catalog,engine,routeId,materialIds,scope,quantity,family,separateAssembly};
 for(const [index,op] of operations.entries()){
  const step={id:op?.id??'step'+(index+1),type:op?.type,source:null,unit:null,quantity:null,issues:[],...blank()};
  steps.push(step);
  try{
   if(!op||!key(step.id)||ids.has(step.id))throw Error('Нужен уникальный идентификатор операции.');
   ids.add(step.id);
   const line=build(step,op,ctx),d=line.production.definition;
   if(lines.some(l=>alternatives(l.production.definition,d)))throw Error('Повтор или несовместимая альтернатива. Сборка металла уже включена в сварочный комплекс.');
   for(const l of existingLines){
    if(l.id===line.id)throw Error('Такая строка уже существует.');
    if(l.kind!=='work'||l.cjAssemblyProcess)continue;
    const other=l.production?.definition;
    if(other?alternatives(d,other):l.name===d.name||l.catalogId===d.id)
     throw Error('В расчёте уже есть такая или альтернативная работа. Сверьте объёмы, ручные строки не изменены.');
   }
   if(step.type==='weld')warnings.push('Слесарная сборка и сварка рассчитаны по массе. Длина швов и время сохранены для сверки, отдельно не начислены.');
   lines.push(line);
  }catch(e){step.issues.push(e.message);issues.push((index+1)+'. '+e.message);}
 }
 if(lines.length>1&&steps.some(s=>s.type==='assembly')&&separateAssembly!==true)
  issues.push('Подтвердите, что финальная сборка не включена в работы по металлу.');
 if(lines.length)try{
  const result=engine.calculate({engineVersion:engine.VERSION,name:'Сборка',qty:1,markup:40,vat:0,overhead:0,transport:0,lines});
  issues.push(...result.errors);warnings.push(...result.warnings);
  for(const step of steps)if(!step.issues.length){
   const row=result.rows.find(r=>r.id===step.lineId);
   const supplies=row?.production.definition.parameters?.supplies_or_purchased_cost_per_unit?.value;
   if(!row||!valid(supplies)||!valid(supplies*step.quantity)||!keys.slice(0,4).every(k=>valid(row[k]))){
    step.issues.push('Не подтверждены норма, ставка или состав затрат.');
    issues.push(step.code+': '+step.issues[0]);continue;
   }
   for(const k of keys.slice(0,4))step[k]=row[k];
   step.suppliesCost=step.quantity*supplies;
  }
 }catch(e){issues.push(e.message);}
 return finish();
}
const api=Object.freeze({options,plan});
root.CJAssemblyProcessCore=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
