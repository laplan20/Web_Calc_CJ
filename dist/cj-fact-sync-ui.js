// Optional shared journal. All authorization is enforced by the server resolver.
(function(){
'use strict';
const API='/api/production-facts';
async function call(method='GET',payload){
  const response=await fetch(API,{method,credentials:'same-origin',cache:'no-store',
    ...(payload?{headers:{'content-type':'application/json'},body:JSON.stringify(payload)}:{})});
  let data;try{data=await response.json();}catch{throw Error('Общий журнал недоступен в этой сборке.');}
  if(!response.ok||!data.ok){
    if(response.status===403)throw Error('Нет серверной роли для общего журнала. Локальные записи не отправлены.');
    if(response.status===409)throw Error('Версия записи на сервере отличается. Обновите журнал; локальная запись не перезаписана.');
    throw Error('Сервер не подтвердил операцию. Локальная запись сохранена.');
  }
  return data;
}
function mount(host,list){
  if(!host)return;
  host.innerHTML='<details class="card"><summary>Общий журнал · серверный доступ</summary><p>Локальный факт остаётся на устройстве. Для отправки и утверждения сервер должен подтвердить роль.</p>'+
    '<button data-sync="load" type="button">Проверить доступ и загрузить журнал</button><div data-sync-status role="status"></div><div data-sync-records></div></details>';
  const query=s=>host.querySelector?.(s);
  const status=query('[data-sync-status]'),rows=query('[data-sync-records]');
  if(!status||!rows)return;
  const write=(where,s)=>{where.textContent=s;};
  function render(data){
    rows.replaceChildren();
    write(status,data.role==='master'?'Сервер подтвердил роль мастера.':'Сервер подтвердил роль оператора.');
    const records=Array.isArray(data.records)?data.records:[];
    if(data.role==='operator'){
      const pending=(Array.isArray(list)?list:[]).filter(x=>x.status==='submitted'&&
        !records.some(r=>r.id===x.id)&&x.intervals?.filter(i=>i.kind==='labor').every(i=>i.resourceId===data.workerId));
      for(const s of pending){
        const b=document.createElement('button');b.type='button';b.textContent='Отправить факт: '+s.job;
        b.addEventListener('click',async()=>{b.disabled=true;try{
         // Preserve IDs, measured times and immutable snapshot as recorded.
         await call('POST',{id:s.id,expectedRevision:0,session:s});
         render(await call());write(status,'Запись синхронизирована.');
        }catch(e){write(status,e.message);b.disabled=false;}});
        rows.append(b);
      }
      if(!pending.length){const p=document.createElement('p');p.textContent='Нет новых записей с подтверждённым рабочим ID.';rows.append(p);}
    }
    for(const r of records){
      const row=document.createElement('p'),label=document.createElement('span');
      label.textContent=String(r.session?.job||r.id)+(r.session?.status==='approved'?' · утверждено':' · на проверке');
      row.append(label);
      if(data.role==='master'&&r.revision===1&&r.session?.status==='submitted'){
        const b=document.createElement('button');b.type='button';b.textContent='Утвердить';
        b.addEventListener('click',async()=>{b.disabled=true;try{
          await call('POST',{id:r.id,expectedRevision:r.revision,action:'approve'});
          render(await call());write(status,'Утверждение принято сервером.');
        }catch(e){write(status,e.message);b.disabled=false;}});
        row.append(b);
      }
      rows.append(row);
    }
  }
  query('[data-sync="load"]')?.addEventListener('click',async e=>{const b=e.currentTarget;b.disabled=true;try{render(await call());}
    catch(x){rows.replaceChildren();write(status,x.message);}finally{b.disabled=false;}});
}
window.CJFactSyncUI={mount};
})();
