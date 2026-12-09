// Shortcuts use existing editors and calculation rules; view state is kept in memory.
const uxCatalogMemory={};
function uxCanEditQuantity(line){return !!line&&!line.operation&&!line.production&&!line.processKey&&!line.processBinding&&!line.processOutput&&!(line.productivity>0)&&line.physicalQuantity==null;}
function uxQuantityHTML(line){if(!uxCanEditQuantity(line))return '';return `<input class="ux-quantity" id="ux-qty-${esc(line.id)}" type="number" min="0" step="any" value="${esc(line.qty??'')}" aria-label="Объём: ${esc(line.name)}" onchange="uxSetQuantity('${esc(line.id)}',this.value)"><span class="source">${line.scope==='unit'?'На изделие':'На партию'} · ${esc(MaterialCore.unitLabel(line.unit))}</span>`;}
function uxRestoreDrafts(value){try{if(value===null)localStorage.removeItem(WORKING_KEY);else localStorage.setItem(WORKING_KEY,value);}catch{/* Keep the active calculation intact even if storage remains unavailable. */}}
function uxSetQuantity(id,value){
 const line=state.lines.find(l=>l.id===id);if(!uxCanEditQuantity(line))return false;
 const text=String(value).trim(),quantity=text===''?null:Number(text.replace(',','.')),input=$('ux-qty-'+id);
 if(quantity!==null&&(!Number.isFinite(quantity)||quantity<0)){if(input)input.value=line.qty??'';toast('Введите объём не меньше нуля');return false;}
 if(line.qty===quantity)return true;
 const before=structuredClone(state),drafts=localStorage.getItem(WORKING_KEY),next=structuredClone(state);next.lines.find(l=>l.id===id).qty=quantity;
 try{DomainSchema.calculation(next);state=next;persist();if(window.draftSaveFailed)throw Error('Не удалось сохранить объём');}
 catch(e){state=before;uxRestoreDrafts(drafts);if(input)input.value=line.qty??'';toast(e.message);return false;}
 uxRefreshQuantities();refreshSummary();return true;
}
function uxRefreshQuantities(){
 if(!document.querySelectorAll)return;
 const result=CostEngine.calculate(state),rows=new Map(result.rows.map(l=>[l.id,l]));
 document.querySelectorAll('[data-ux-material]').forEach(element=>{const l=rows.get(element.dataset.uxMaterial);if(!l)return;const need=element.querySelector('[data-ux-need]');if(need)need.textContent='Потребность: '+dec(l.need)+' '+MaterialCore.unitLabel(l.unit);for(const [label,value]of [['Покупаем',dec(l.purchase)+' '+MaterialCore.unitLabel(l.unit)],['Остаток',l.purchase===null||l.need===null?'—':dec(l.purchase-l.need)+' '+MaterialCore.unitLabel(l.unit)],['Платим поставщику',money(l.purchase===null||l.price===null?null:l.purchase*l.price)],['В себестоимости',money(l.amount)]]){const cell=element.querySelector('[data-label="'+label+'"]');if(cell)cell.textContent=value;}});
 const groups=MaterialGroupingCore.group(result.rows.filter(l=>l.kind==='material'),CATALOG),byId=new Map();for(const group of groups){byId.set(group.id,group);for(const type of group.types)byId.set(type.id,type);}
 document.querySelectorAll('[data-material-group]').forEach(element=>{const group=byId.get(element.dataset.materialGroup),summary=element.querySelector('summary');if(group&&summary)summary.innerHTML=materialGroupSummary(group);});
 document.querySelectorAll('[data-work-id]').forEach(element=>{const l=rows.get(element.dataset.workId);if(l&&uxCanEditQuantity(l)&&element.cells?.[4])element.cells[4].textContent=money(l.amount);});
}
const uxMaterialRows=materialPurchaseRows;
materialPurchaseRows=function(rows){return rows.map(l=>{let html=uxMaterialRows([l]);if(!uxCanEditQuantity(l))return html;html=html.replace('<tr>','<tr data-ux-material="'+esc(l.id)+'">');return html.replace(/<td data-label="Нужно">[\s\S]*?<\/td>/,'<td data-label="Нужно"><div class="ux-quantity-block">'+uxQuantityHTML(l)+'<span class="source" data-ux-need>Потребность: '+dec(l.need)+' '+esc(MaterialCore.unitLabel(l.unit))+'</span></div></td>');}).join('');};
const uxWorkRows=workRowsHTML;
workRowsHTML=function(rows){return uxWorkRows(rows).replace(/<tr class="work-line" data-work-id="([^"]+)"[\s\S]*?<\/tr>/g,html=>{const l=rows.find(row=>html.startsWith('<tr class="work-line" data-work-id="'+esc(row.id)+'"'));return uxCanEditQuantity(l)?html.replace('<td>'+dec(l.qty)+' '+esc(MaterialCore.unitLabel(l.unit))+'</td>','<td>'+uxQuantityHTML(l)+'</td>'):html;});};
const uxSearchCatalog=searchCatalog;
searchCatalog=function(full=false){uxSearchCatalog(full);if(!full)uxCatalogMemory[filterKind]={query:$('search')?.value||'',category:$('cat')?.value||''};};
const uxPicker=picker;
picker=function(kind){const saved=uxCatalogMemory[kind];uxPicker(kind);if(kind==='work'&&state.engineVersion===ProductionModelCore.VERSION)return;if(saved){$('search').value=saved.query;$('cat').value=saved.category;searchCatalog();}$('search')?.setAttribute?.('aria-label','Поиск в справочнике');$('cat')?.setAttribute?.('aria-label','Раздел справочника');};

UiLifecycle.after('editLine','apply-and-continue',80,function(id){const l=editableLine(id);if(l&&pendingNewLine===l&&!l.operation&&!l.production)$('lineForm')?.insertAdjacentHTML('beforeend',`<div class="mini-actions"><button type="button" onclick="uxApplyAndContinue(event,'${esc(id)}')">Применить и добавить ещё</button></div>`);});
function uxApplyAndContinue(event,id){
 event.preventDefault();const line=editableLine(id);if(!line||pendingNewLine!==line)return;
 const kind=line.kind,before=structuredClone(state),drafts=localStorage.getItem(WORKING_KEY);commitLine(event,id);
 if($('modal').open)return;
 if(window.draftSaveFailed){const edited=state.lines.find(l=>l.id===id);state=before;pendingNewLine=edited?structuredClone(edited):line;uxRestoreDrafts(drafts);editLine(id);toast('Позиция не сохранена. Проверьте свободное место или скачайте JSON.');return;}
 if(state.lines.some(l=>l.id===id))picker(kind);
}
const uxLibraryRows=libraryRows;
libraryRows=function(){uxLibraryRows();$('libRows').innerHTML=$('libRows').innerHTML.replace(/<button class="iconbtn" onclick="libraryDetail\('([a-zA-Z0-9-]+)'\)">/g,(_,id)=>'<button class="iconbtn" onclick="uxOpenLatest(\''+id+'\')">Открыть</button><button class="iconbtn" onclick="libraryDetail(\''+id+'\')">');};
function uxOpenLatest(id){const entry=library().find(e=>e.id===id);if(entry?.revisions.length)openLibrary(id,entry.revisions.length-1,false);}
const uxProductionMemory={},uxProductionCatalog=productionCatalog,uxProductionResults=productionCatalogResults;
function uxProductionContext(){return page===19?'site':'work';}
productionCatalogResults=function(){uxProductionResults();uxProductionMemory[uxProductionContext()]={query:$('production-search').value,shop:$('production-shop').value,post:$('production-post').value,scope:$('production-scope').value};};
productionCatalog=function(){const saved=uxProductionMemory[uxProductionContext()];uxProductionCatalog();if(saved){$('production-search').value=saved.query;$('production-shop').value=saved.shop;$('production-scope').value=saved.scope;productionCatalogPosts();$('production-post').value=saved.post;productionCatalogResults();}$('production-search')?.focus();};
render();
