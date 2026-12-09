(function(root){
'use strict';
const EXTRA_KEYS=['izdelie-state','izdelie-recovery','izdelie-snapshots','izdelie-snapshots-migrated-v2','izdelie-quote-draft-v2','izdelie-quote-draft-recovery','izdelie-operation-drafts-v1','izdelie-material-groups-v1','izdelie-production-catalog-recovery-v1','izdelie-client-cost-display-v1'];
function validate(value){
 if(!value||value.format!=='izdelie-full-backup'||value.version!==5||!value.data||typeof value.data!=='object'||Array.isArray(value.data)||!Array.isArray(value.materials))throw Error('Требуется полная локальная копия версии 5');
 const allowed=[...root.DomainSchema.KEYS,...EXTRA_KEYS],cloud={};
 for(const [key,text] of Object.entries(value.data)){
  if(!allowed.includes(key)||typeof text!=='string')throw Error('Недопустимый ключ резервной копии: '+key);
  const data=JSON.parse(text);
  if(root.DomainSchema.KEYS.includes(key))cloud[key]=text;
  else if(['izdelie-state','izdelie-recovery'].includes(key))root.DomainSchema.calculation(data);
  else if(key==='izdelie-snapshots'){if(!Array.isArray(data))throw Error('Некорректные снимки');data.forEach(root.DomainSchema.calculation)}
  else if(['izdelie-quote-draft-v2','izdelie-quote-draft-recovery'].includes(key)){if(!data||!Array.isArray(data.items))throw Error('Некорректный черновик КП');data.items.forEach(i=>root.DomainSchema.calculation(i.calculation))}
  else if(key==='izdelie-snapshots-migrated-v2'){if(typeof data!=='boolean')throw Error('Некорректный признак миграции')}
  else if(key==='izdelie-client-cost-display-v1'){if(!['total','sections'].includes(data))throw Error('Некорректный вид стоимости')}
  else if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Некорректные локальные настройки');
 }
 root.DomainSchema.dataset(cloud);
 const materials=value.materials.length?root.MaterialImportCore.rows(value.materials):[];
 return {format:value.format,version:5,date:value.date,data:{...value.data},materials};
}
root.LocalBackupCore={EXTRA_KEYS,MAX_BYTES:256*1024*1024,validate};if(typeof module!=='undefined')module.exports=root.LocalBackupCore;
})(typeof window!=='undefined'?window:globalThis);
