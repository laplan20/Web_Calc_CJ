(function(root){
'use strict';
const KEY='izdelie-material-import-v1',RECOVERY=KEY+'-recovery',MAX_BYTES=100*1024*1024,MAX_ROWS=100000;
function rows(value){
 const list=Array.isArray(value)?value:value?.format==='izdelie-materials'&&value.version===1?value.materials:null;
 if(!Array.isArray(list)||!list.length||list.length>MAX_ROWS)throw Error('Нужен список от 1 до '+MAX_ROWS+' материалов');
 const ids=new Set();return list.map((r,i)=>{
  const fail=message=>{throw Error('Материал '+(i+1)+': '+message)};
  if(!r||typeof r!=='object'||Array.isArray(r))fail('ожидается объект');
  for(const k of ['id','name','unit'])if(typeof r[k]!=='string'||!r[k].trim()||r[k].length>500)fail('нужно текстовое поле '+k);
  if(!/^[\p{L}\p{N}_ .:\/-]{1,200}$/u.test(r.id)||r.id!==r.id.trim()||['__proto__','constructor','prototype'].includes(r.id)||ids.has(r.id))fail('некорректный или повторный id');ids.add(r.id);
  if(r.kind!==undefined&&r.kind!=='material')fail('импортируются только материалы');
  if(r.price!==null&&(typeof r.price!=='number'||!Number.isFinite(r.price)||r.price<0))fail('price: число ≥ 0 или null');
  if(r.mass!==undefined&&r.mass!==null&&(typeof r.mass!=='number'||!Number.isFinite(r.mass)||r.mass<0))fail('mass: число ≥ 0 или null');
  for(const k of ['sheet','category','date','source','note'])if(r[k]!==undefined&&(typeof r[k]!=='string'||r[k].length>2000))fail('некорректное поле '+k);
  if(r.estimate!==undefined&&typeof r.estimate!=='boolean')fail('estimate: true или false');
  if(r.sourcePack!==undefined&&(typeof r.sourcePack!=='number'||!Number.isFinite(r.sourcePack)||r.sourcePack<=0))fail('sourcePack: положительная закупочная кратность');
  return {id:r.id,name:r.name.trim(),unit:r.unit.trim(),price:r.price,mass:r.mass??null,kind:'material',sheet:r.sheet?.trim()||'Внешние материалы',category:r.category||'',date:r.date||'',source:r.source||'',note:r.note||'',estimate:r.estimate===true,...(r.sourcePack!==undefined?{sourcePack:r.sourcePack}:{})};
 });
}
function plan(catalog,incoming){const list=rows(incoming),byId=new Map(catalog.map(r=>[r.id,r]));let added=0,updated=0;
 for(const r of list){const old=byId.get(r.id);if(old&&(old.kind!=='material'||old.unit!==r.unit))throw Error(r.id+': вид позиции или единица отличаются. Для другой единицы задайте новый id');if(old)updated++;else added++;}
 return {rows:list,added,updated};
}
function catalogRows(list){return rows(list).map(r=>({...r,basePrice:r.price,baseUnit:r.unit,sourceFinalCost:r.price,book:r.source||'Внешний JSON',priceCell:'',purchaseSource:(r.source||'Внешний JSON')+(r.estimate?' · Предварительная оценка':'')+(r.note?' · '+r.note:''),details:{Источник:r.source,Примечание:r.note,'Предварительная оценка':r.estimate?'Да':'Нет'}}));}
function save(storage,list,expected){const clean=rows(list),old=storage.getItem(KEY);if(old!==expected)throw Error('База изменилась после предпросмотра. Загрузите файл заново');storage.setItem(RECOVERY,JSON.stringify({version:1,previous:old}));storage.setItem(KEY,JSON.stringify(clean));return clean;}
function undo(storage){const data=JSON.parse(storage.getItem(RECOVERY)||'null');if(!data||data.version!==1||!(data.previous===null||typeof data.previous==='string'))throw Error('Нет копии для отмены');if(data.previous!==null)rows(JSON.parse(data.previous));const current=storage.getItem(KEY);if(data.previous===null)storage.removeItem(KEY);else storage.setItem(KEY,data.previous);try{storage.removeItem(RECOVERY)}catch(e){if(current===null)storage.removeItem(KEY);else storage.setItem(KEY,current);throw e;}}
root.MaterialImportCore={KEY,RECOVERY,MAX_BYTES,MAX_ROWS,rows,plan,catalogRows,save,undo};if(typeof module!=='undefined')module.exports=root.MaterialImportCore;
})(typeof window!=='undefined'?window:globalThis);
