// One approved layout = one revision of a complete sheet map. "sheets" is
// the total number of runs of that map for the batch, never a per-job quantity.
// This projection does not infer nesting, usable remnants, passes or machine time.
(function(root,factory) {
  'use strict';
  if (typeof module==='object' && module.exports) module.exports=factory();
  else root.CJBatchMachiningCore=factory();
})(typeof window==='object' ? window : globalThis,function(){
  'use strict';
  function ensure(valid,message) {
    if (!valid) throw Error(message);
  }
  function id(value,name) {
    ensure(typeof value==='string' && value.trim()===value && value.length>0 &&
      value.length<=256 && !/[\u0000-\u001f\u007f]/.test(value),'Укажите '+name+'.');
    return value;
  }
  function count(n) {
    ensure(Number.isSafeInteger(n) && n>0,'Число листов и деталей должно быть целым и положительным.');
    return n;
  }
  function length(n) {
    ensure(Number.isFinite(n) && n>0 && n<=Number.MAX_SAFE_INTEGER,'Нужна подтверждённая длина контура в метрах.');
    return n;
  }
  function normalize(row) {
    ensure(row?.approved===true,'Требуется подтверждённая карта раскроя.');
    const layoutId=id(row.id,'идентификатор карты');
    const revision=Number.isSafeInteger(row.revision) && row.revision>0 ? row.revision : id(row.revision,'ревизию карты');
    const materialId=id(row.materialId,'идентификатор точного листового материала');
    const programId=id(row.programId,'идентификатор версии управляющей программы');
    const sheets=count(row.sheets), contourM=length(row.contourM);
    ensure(Array.isArray(row.parts) && row.parts.length,'Нужна ведомость выхода с одного листа.');
    const parts=new Map();
    for (const part of row.parts) {
      const jobId=id(part?.jobId,'идентификатор задания');
      const partId=id(part.partId,'идентификатор детали');
      const key=JSON.stringify([jobId,partId]);
      ensure(!parts.has(key),'Повтор детали в задании: укажите единый выход с листа.');
      parts.set(key,{jobId,partId,perSheet:count(part.perSheet)});
    }
    return {layoutId,revision,materialId,programId,sheets,contourM,
      parts:[...parts.keys()].sort().map(k=>parts.get(k))};
  }
  // Only the explicit sheet-laser mapping is supported. A profile laser,
  // plywood router, and their prep rates must not be inferred by name.
  function definition(options) {
    if (options?.preparationId===undefined) return null;
    const catalog=options.catalog?.operations ?? options.catalog;
    ensure(Array.isArray(catalog),'Не передан справочник подготовки.');
    const rows=catalog.filter(d=>d?.id===options.preparationId);
    const d=rows[0];
    ensure(rows.length===1 && d.id==='production-Р112' && d.code==='Р112' &&
      d.source_work_id===112 && d.scope==='product_manufacturing' &&
      d.calculation_method==='unique_program_prep' && d.unit==='м контура' &&
      d.post_id==='P02' && !['inactive','out_of_scope'].includes(d.status),
      'Не найдена однозначная подготовка УП листового лазера Р112 в метрах контура.');
    return {id:d.id,status:typeof d.status==='string'?d.status:null};
  }
  function plan(input,options={}) {
    const issues=[], maps=new Map(), programIds=new Set();
    const invalid=()=>({ok:false,issues,totalSheets:null,totalContourM:null,
      preparationContourM:null,programs:[],parts:[],materials:[],preparation:null});
    if (!Array.isArray(input?.layouts) || !input.layouts.length) {
      issues.push('Добавьте подтверждённые карты раскроя.');
      return invalid();
    }
    let preparation;
    try { preparation=definition(options); } catch (e) { issues.push(e.message); }
    for (const [i,row] of input.layouts.entries()) {
      try {
        const map=normalize(row);
        const existing=maps.get(map.layoutId);
        if (existing) {
          ensure(JSON.stringify(existing)===JSON.stringify(map),
            'Одна карта имеет разные ревизии, тираж или состав. Уточните итоговую карту.');
          continue;
        }
        ensure(!programIds.has(map.programId),'Одна версия УП привязана к разным картам. Сверьте повторы.');
        maps.set(map.layoutId,map);
        programIds.add(map.programId);
      } catch (e) { issues.push('Карта '+(i+1)+': '+e.message); }
    }
    if (issues.length) return invalid();
    const programs=[], outputs=new Map(), materials=new Map();
    let totalSheets=0,totalContourM=0,preparationContourM=0;
    try {
      for (const map of maps.values()) {
        const {layoutId,revision,materialId,programId,sheets,contourM}=map;
        totalSheets=count(totalSheets+sheets);
        materials.set(materialId,count((materials.get(materialId)??0)+sheets));
        const runContourM=length(contourM*sheets);
        totalContourM=length(totalContourM+runContourM);
        preparationContourM=length(preparationContourM+contourM);
        programs.push({programId,layoutId,revision,materialId,sheets,contourM,runContourM,
          inputs:{unique_program_id:programId,quantity:contourM}});
        for (const {jobId,partId,perSheet} of map.parts) {
          const key=JSON.stringify([jobId,partId,materialId]);
          const quantity=count((outputs.get(key)?.quantity??0)+count(perSheet*sheets));
          outputs.set(key,{jobId,partId,materialId,quantity});
        }
      }
    } catch(e) { issues.push(e.message); return invalid(); }
    return {ok:true,issues,totalSheets,totalContourM,preparationContourM,programs,
      parts:[...outputs.values()],materials:Array.from(materials,([materialId,sheets])=>({materialId,sheets})),preparation};
  }
  return Object.freeze({plan});
});
