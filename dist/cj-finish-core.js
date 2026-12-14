// Coating workup from confirmed areas. This is not a coating specification.
(function(root){
'use strict';
const rules={
  shot:{code:'Р18',post:'P14',families:['carbon-steel']},
  glass:{code:'Р100',post:'P14',families:['aisi304']},
  zinc:{code:'Р190',post:'P16',families:['carbon-steel']},
  passivation:{code:'Р52',post:'P15',families:['aisi304']},
  powder:{code:'Р93',post:'P18',families:['carbon-steel']}
};
const keys=['amount','plannedCost','personHours','machineHours'];
const blank=()=>Object.fromEntries(keys.map(k=>[k,null]));
const valid=x=>Number.isFinite(x)&&x>=0;
const pos=x=>valid(x)&&x>0;
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,60}$/.test(x);
function options(type,family,catalog){
  const r=Object.hasOwn(rules,type)?rules[type]:null;
  const defs=Array.isArray(catalog)?catalog:catalog?.operations;
  if(!r?.families.includes(family)||!Array.isArray(defs))return [];
  return defs.filter(d=>d?.id==='production-'+r.code&&d.code===r.code&&d.scope==='product_manufacturing'&&d.post_id===r.post&&
    d.unit==='м²'&&d.calculation_method==='direct_unit_rate'&&['preliminary','confirmed','needs_review'].includes(d.status)&&!d.unit_change_notice);
}
function plan({routeId='preview',materialIds,scope,family,operations,catalog,existingLines,engine=root.ProductionModelCore}={}){
  const issues=[],warnings=[],steps=[],lines=[],seen=new Set();
  const result=()=>{const totals=blank();if(!issues.length)for(const k of keys){const v=steps.reduce((sum,l)=>sum+l[k],0);if(!valid(v)){issues.push('Слишком большой итог.');break;}totals[k]=v;}return {ok:!issues.length,issues,steps,warnings,lines:issues.length?[]:lines,totals:issues.length?blank():totals};};
  if(!id(routeId)||!['unit','batch'].includes(scope)||!['carbon-steel','aisi304'].includes(family))issues.push('Укажите материал и объём на изделие или на партию.');
  if(!Array.isArray(materialIds)||!materialIds.length||new Set(materialIds).size!==materialIds.length||!Array.isArray(existingLines)||
    materialIds.some(m=>typeof m!=='string'||existingLines.filter(l=>l.id===m&&l.kind==='material').length!==1))issues.push('Выберите однозначные исходные материалы.');
  if(!Array.isArray(operations)||!operations.length)issues.push('Добавьте операцию покрытия.');
  if(issues.length)return result();
  for(const [i,op] of operations.entries()){
    const s={id:op?.id,type:op?.type,code:null,quantity:null,unit:'м²',...blank()};
    steps.push(s);
    try{
      if(!id(s.id)||seen.has(s.id))throw Error('Укажите разные идентификаторы операций.');
      seen.add(s.id);
      const defs=options(s.type,family,catalog);
      if(defs.length!==1||op.definitionId!==defs[0].id)throw Error('Нужна совместимая действующая норма из справочника.');
      if(!pos(op.areaM2))throw Error('Введите подтверждённую площадь обработки, не площадь закупки.');
      const d=defs[0];s.code=d.code;s.quantity=op.areaM2;
      if(lines.some(l=>l.production.definition.code===d.code))throw Error('Повтор операции; объедините площадь одинаковой обработки.');
      if(existingLines.some(l=>l.cjFinishRoute?.routeId===routeId||
        l.production?.selected!==false&&l.production?.definition.code===d.code&&(!l.cjFinishRoute||l.cjFinishRoute.materialIds.some(m=>materialIds.includes(m)))))throw Error('В расчёте уже есть такая работа: проверьте дубли.');
      const calc=engine.calculateLine(d,{quantity:op.areaM2});
      if(!keys.every(k=>valid(calc[k])))throw Error('У справочника нет полного расчёта этой операции.');
      for(const k of keys)s[k]=calc[k];
      const row=engine.makeLine(d,'finish-'+routeId+'-'+op.id,{quantity:op.areaM2},{workPackage:'Покрытие '+routeId,segment:'Покрытия'});
      row.scope=scope;
      row.cjFinishRoute={version:1,routeId,materialIds:materialIds.slice(),scope,areaM2:op.areaM2};
      lines.push(row);
      if(d.status!=='confirmed')warnings.push(d.code+': норма предварительная или требует проверки.');
      if(op.type==='powder')warnings.push('Камера и энергия уже в составе порошковой ставки. Отдельный цикл печи не начислен.');
    }catch(e){issues.push((i+1)+'. '+e.message);}
  }
  return result();
}
const api=Object.freeze({options,plan});root.CJFinishProcessCore=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
