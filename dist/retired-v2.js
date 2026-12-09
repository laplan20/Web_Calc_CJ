// production-v2 is retired. Its records remain readable; working copies use GitHub methods.
function retiredV2Original(s){
 if(s.engineVersion!=='production-v2')throw Error('Это не расчёт production-v2');
 DomainSchema.calculation(s);
 const next=structuredClone(s),from=s.costV2.audit?.find(x=>x.action==='explicit_migration')?.from;
 if(from&&!['cost-v1','cost-review-v1','production-v1'].includes(from))throw Error('Неизвестная исходная методика: '+from);
 if(!from&&s.lines.length&&!s.lines.some(l=>l.production))throw Error('Для исходного состава не указана прежняя методика');
 next.engineVersion=s.lines.some(l=>l.production)?'production-v1':from||'cost-review-v1';
 for(const key of ['costV2','archive','approval','libraryId','draftId'])delete next[key];
 next.draftId=uid();next.updated=stamp();DomainSchema.calculation(next);return next;
}
function retiredV2Restore(){
 if(state.engineVersion!=='production-v2')return false;
 const before=state,oldState=localStorage.getItem('izdelie-state'),oldDrafts=localStorage.getItem(WORKING_KEY);
 try{
  const next=retiredV2Original(before),drafts=readJSON(WORKING_KEY,{}),id='retired-v2-'+uid();
  drafts[id]={updatedAt:stamp(),calculation:structuredClone(before),quote:structuredClone(quoteDraft)};
  drafts[reviewDevice]={updatedAt:stamp(),calculation:structuredClone(next),quote:structuredClone(quoteDraft)};
  const data=JSON.stringify(drafts);DomainSchema.dataset({[WORKING_KEY]:data});
  // Both local writes complete before the active state changes. The v2 backup is never overwritten.
  try{localStorage.setItem(WORKING_KEY,data);localStorage.setItem('izdelie-state',JSON.stringify(next));}
  catch(error){for(const [key,value]of [[WORKING_KEY,oldDrafts],['izdelie-state',oldState]])try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}throw error;}
  state=next;window.draftSaveFailed=false;cloudDirty++;if(cloudReady&&!cloudConflict)scheduleCloud();
  page=0;render();$('modal').close();toast('Методика GitHub восстановлена. Версия v2 сохранена в рабочих черновиках.');return true;
 }catch(error){state=before;toast('Возврат не выполнен: '+error.message+'. Скачайте JSON текущего расчёта.');return false;}
}
function retiredV2View(){
 const s=state,r=CalculationArchive.result(s),rows=s.costV2.operations;
 $('crumb').textContent=s.name;$('workspaceOverview').innerHTML='';
 $('nav').innerHTML='<button onclick="go(0)" class="active">Архивный расчёт</button><button onclick="newProject()">Новый расчёт</button><button onclick="go(7)">База изделий</button><button onclick="go(9)">Реестр КП</button><button onclick="go(17)">Хранение и копии</button>';
 $('app').innerHTML=title('Архив методики',esc(s.name),'production-v2 отключена. Эта версия доступна для просмотра и выгрузки.','Только просмотр')+'<div class="card"><p>Можно открыть исходный состав по методике GitHub. Дополнения, внесённые только в v2, останутся в отдельной сохранённой копии.</p><div class="mini-actions"><button class="primary" onclick="retiredV2Restore()">Открыть исходный состав в прежней методике</button><button onclick="saveFile()">Скачать JSON v2</button><button onclick="newProject()">Новый расчёт</button></div></div><div class="card"><h2>Сохранённые итоги</h2><div class="metricline"><span>Себестоимость партии</span><b>'+money(r.C)+'</b></div><div class="metricline"><span>Цена партии с НДС</span><b>'+money(r.total)+'</b></div><p class="small">Количество изделий: '+esc(s.qty)+'. Ставки и объёмы ниже относятся к этой версии.</p><div class="tablewrap"><table><thead><tr><th>Операция / ресурс</th><th>Объём</th><th>Ставка</th></tr></thead><tbody>'+rows.flatMap(o=>o.resource_usages.map(u=>{const resource=s.costV2.resources[u.resource_id];return '<tr><td>'+esc(o.name)+'<span class="source">'+esc(resource.name)+'</span></td><td>'+esc(CostV2Physics.effective(u.quantity)??'Не указано')+' '+esc({person_hour:'чел·ч',machine_hour:'маш·ч'}[resource.unit]||resource.unit)+'</td><td>'+money(resource.rate)+'</td></tr>';})).join('')+'</tbody></table></div></div>';
}
(function(){
 
 UiRender.use('retired-method',90,function(next){if(state.engineVersion==='production-v2'&&![7,8,9,10,17].includes(page)){retiredV2View();return;}next();});
 const previousTotals=BusinessCore.quoteTotals;
 BusinessCore.quoteTotals=function(draft,calculate){const result=previousTotals(draft,calculate);if(draft.items?.some(x=>x.calculation?.engineVersion==='production-v2'))result.errors=[...result.errors,'production-v2 отключена. Для нового КП используйте расчёт по прежней методике.'];return result;};
 // An active unsaved v2 draft returns to its original method once, with a separate full backup.
 if(state.engineVersion==='production-v2'&&!state.archive)retiredV2Restore();
 render();
})();
