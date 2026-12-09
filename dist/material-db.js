/* Device-local catalog. Rows, revision and recovery are committed in one IDB transaction. */
(function(root){
'use strict';
function create(factory){
 let opening;
 function open(){if(!factory)return Promise.reject(Error('IndexedDB недоступна. Откройте калькулятор в обычном профиле Chrome или Edge'));if(!opening)opening=new Promise((resolve,reject)=>{const r=factory.open('izdelie-materials-local',1);r.onupgradeneeded=()=>{r.result.createObjectStore('materials',{keyPath:'id'});r.result.createObjectStore('meta')};r.onerror=()=>{opening=null;reject(r.error)};r.onblocked=()=>{opening=null;reject(Error('Закройте другие вкладки калькулятора и повторите'))};r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>{db.close();opening=null};resolve(db)}});return opening;}
 async function run(mode,body){const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction(['materials','meta'],mode);let result,error;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(error||tx.error||Error('Запись локальной базы отменена'));tx.onerror=()=>{};try{body(tx,value=>{result=value},e=>{error=e;tx.abort()})}catch(e){error=e;tx.abort()}});}
 function snapshot(){return run('readonly',(tx,done)=>{const r=tx.objectStore('materials').getAll(),m=tx.objectStore('meta').get('state');m.onsuccess=()=>done({rows:r.result,revision:0,...m.result})});}
 function commit(list,expected,options={}){const clean=list.length?root.MaterialImportCore.rows(list):[];return run('readwrite',(tx,done,fail)=>{const rows=tx.objectStore('materials'),meta=tx.objectStore('meta'),request=meta.get('state');request.onsuccess=()=>{const state={revision:0,...request.result};if(state.revision!==expected){fail(Error('База изменилась в другой вкладке. Обновите список и повторите'));return}const previous=rows.getAll();previous.onsuccess=()=>{const next={revision:state.revision+1,legacyMigrated:state.legacyMigrated===true,recovery:{rows:previous.result},...options};rows.clear();for(const row of clean)rows.put(row);meta.put(next,'state');done({rows:clean,...next})}}});}
 function finishRestore(expected){return run('readwrite',(tx,done,fail)=>{const meta=tx.objectStore('meta'),r=meta.get('state');r.onsuccess=()=>{if(r.result?.revision!==expected){fail(Error('База изменилась во время восстановления'));return}const state={...r.result};delete state.restoreJournal;meta.put(state,'state');done(true)}});}
 function preference(key,value){return run(value===undefined?'readonly':'readwrite',(tx,done)=>{const store=tx.objectStore('meta');if(value===undefined){const r=store.get(key);r.onsuccess=()=>done(r.result)}else{store.put(value,key);done(value)}});}
 return {snapshot,commit,finishRestore,preference};
}
function lock(task){return root.navigator?.locks?.request?root.navigator.locks.request('izdelie-local-data',task):task();}
root.MaterialDB={create,lock};if(typeof module!=='undefined')module.exports=root.MaterialDB;
})(typeof window!=='undefined'?window:globalThis);
