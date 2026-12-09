function productionSearchText(d){return [productionDisplayName(d),d.shop_id,productionPostName(d.post_id),String(d.source_work_id??''),['P07','P08'].includes(d.post_id)?'ЧПУ фрезерование фрезеровка CNC milling':''].join(' ');}
const millingOriginalCatalogResults=productionCatalogResults;
productionCatalogResults=function(){const field=$('production-search'),query=field.value;field.value=query.replace(/фрезерование|фрезеровка|milling/gi,'фрезер');try{return millingOriginalCatalogResults();}finally{field.value=query;}};
// React views use the current calculation, schema and persistence boundaries.
const quickInputMemory={};
let quickInputReturnFocus=null;
function quickInputContext(kind){return (page===19?'site:':'order:')+kind;}
function quickInputItems(kind){
 if(kind==='work'&&state.engineVersion===ProductionModelCore.VERSION)return productionDefinitions().filter(d=>!['inactive','out_of_scope'].includes(d.status)&&(page!==19||d.scope==='site_installation')).map(d=>({id:d.id,name:productionDisplayName(d),category:d.shop_id+' / '+productionPostName(d.post_id),unit:MaterialCore.unitLabel(d.unit),price:ProductionModelCore.resourceUnitCost(d),search:productionSearchText(d),advanced:true,production:true}));
 const items=CATALOG.filter(c=>c.kind===kind).map(c=>({id:c.id,name:c.name,category:c.sheet.replaceAll('_',' '),unit:MaterialCore.unitLabel(c.unit),price:c.price,search:catalogSearchText(c)+' '+String(c.details?.['Артикул']||''),advanced:!!(c.productivity>0)}));
 if(kind==='work'&&page!==19)items.push(...operationRates().filter(r=>r.type==='milling').map(r=>({id:r.id,name:r.name,category:'ЧПУ цех / Фрезерование',unit:r.mode==='machine'?'ч':r.mode==='manual'?'изд.':'мин',price:r.mode==='machine'?r.hourRate:r.mode==='manual'?r.manual:r.rate,search:r.name+' '+r.material+' '+r.source,advanced:true,operationRate:true})));
 return items;
}
function quickInputRows(kind){
 const installation=page===19?new Set(MaterialSuggestionsCore.installationLines(state).map(l=>l.id)):null;
 return CostEngine.calculate(state).rows.filter(l=>installation?installation.has(l.id):l.kind===kind).map(l=>({id:l.id,name:l.name,unit:MaterialCore.unitLabel(l.unit),qty:l.qty,scope:l.scope,group:l.group||'',amount:l.amount,editable:uxCanEditQuantity(l),kind:l.kind,need:l.need,purchase:l.purchase}));
}
function quickInputSave(next){
 const before=structuredClone(state),saved=localStorage.getItem('izdelie-state'),drafts=localStorage.getItem(WORKING_KEY);
 try{DomainSchema.calculation(next);state=next;persist();if(window.draftSaveFailed)throw Error('Не удалось сохранить. Освободите место или скачайте JSON.');}
 catch(error){state=before;for(const [key,value]of [['izdelie-state',saved],[WORKING_KEY,drafts]])try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}return {ok:false,message:error.message};}
 render();return {ok:true};
}
function quickInputAdd(kind,id,values){
 const record=CATALOG.find(c=>c.id===id&&c.kind===kind);
 if(!record||kind==='work'&&state.engineVersion===ProductionModelCore.VERSION)return {ok:false,message:'Откройте настройку операции.'};
 const line=lineFrom(record);if(!uxCanEditQuantity(line))return {ok:false,message:'Для этой позиции требуется настройка операции.'};
 const text=String(values.qty??'').trim(),qty=text===''?null:Number(text.replace(',','.'));
 if(qty===null||!Number.isFinite(qty)||qty<0)return {ok:false,message:'Укажите объём не меньше нуля.'};
 if(!['unit','batch'].includes(values.scope))return {ok:false,message:'Выберите область учёта объёма.'};
 Object.assign(line,{qty,scope:values.scope,group:String(values.group||'').trim()||'Общее изделие'});
 if(kind==='work'){if(!['production','design','installation','delivery'].includes(values.category))return {ok:false,message:'Выберите назначение работы.'};line.costCategory=values.category;}
 if(page===19){if(MaterialSuggestionsCore.installationLines(state).some(l=>l.catalogId===id))return {ok:false,message:'Такая позиция уже есть в монтажной спецификации.'};markInstallation(line);}
 const next=structuredClone(state);next.lines.push(line);const result=quickInputSave(next);return {...result,message:result.ok?'Добавлено: '+line.name:result.message};
}
function quickInputBulk(kind,ids,values){
 if(!ids.length)return {ok:false,message:'Выберите позиции.'};
 const available=new Map(quickInputRows(kind).map(l=>[l.id,l]));
 if(ids.some(id=>!available.get(id)?.editable))return {ok:false,message:'Связанные и расчётные операции изменяются в своих редакторах.'};
 const group=String(values.group||'').trim(),scope=values.scope;
 if(!group&&!scope)return {ok:false,message:'Укажите новую группу или область учёта.'};
 if(scope&&!['unit','batch'].includes(scope))return {ok:false,message:'Выберите область учёта.'};
 if(page===19&&(scope&&scope!=='batch'||group&&group!=='Монтаж'))return {ok:false,message:'Монтажная спецификация учитывается на партию в группе «Монтаж».'};
 const next=structuredClone(state);for(const l of next.lines)if(ids.includes(l.id)){if(group)l.group=group;if(scope)l.scope=scope;l.confirmed=false;}
 return quickInputSave(next);
}
function quickInputAdvanced(kind,item,values){
 if(item.operationRate){operationDialog(null,'milling');$('op-name').value=item.name;$('op-rate-profile').value=item.id;applyOperationRate();return;}
 if(item.production){productionChoices=productionDefinitions().filter(d=>d.id===item.id);productionChoose(0);}else{addCatalog(item.id);if(values&&pendingNewLine){const text=String(values.qty??'').trim(),qty=text===''?null:Number(text.replace(',','.'));if(qty===null||Number.isFinite(qty)&&qty>=0)pendingNewLine.qty=qty;if(['unit','batch'].includes(values.scope))pendingNewLine.scope=values.scope;pendingNewLine.group=String(values.group||'').trim()||pendingNewLine.group;if(kind==='work')pendingNewLine.costCategory=values.category;editLine(pendingNewLine.id);}}
}
function quickInputOpen(kind,view='picker'){
 if(!window.QuickInputUI)return quickInputOriginalPicker(kind);
 quickInputReturnFocus={opener:document.activeElement,page,kind,view};
 filterKind=kind;const context=quickInputContext(kind),memory=quickInputMemory[context]||{};
 modal(view==='picker'?(kind==='material'?'Добавить материал':'Добавить операцию'):'Табличный ввод', '<div id="quick-input-root"></div>');
 window.QuickInputUI.mount($('quick-input-root'),{view,kind,installation:page===19,memory,items:quickInputItems(kind),rows:quickInputRows(kind),money,dec,match:(query,text)=>CatalogNormalization.matcher(query)(CatalogNormalization.search(text)),remember:value=>quickInputMemory[context]={...quickInputMemory[context],...value},add:(id,values)=>quickInputAdd(kind,id,values),advanced:(item,values)=>quickInputAdvanced(kind,item,values),source:item=>item.operationRate?ratesDialog():details(item.id),manual:()=>addManual(kind),legacy:()=>quickInputOriginalPicker(kind),quantity:(id,value)=>{const ok=uxSetQuantity(id,value);return {ok,rows:quickInputRows(kind)};},bulk:(ids,values)=>{const result=quickInputBulk(kind,ids,values);return {...result,rows:quickInputRows(kind)};},edit:id=>editLine(id)});
}
const quickInputOriginalModal=modal;
modal=function(title,html){window.QuickInputUI?.unmount();quickInputOriginalModal(title,html);};
const quickInputOriginalPicker=picker;
picker=function(kind){if(window.QuickInputUI)quickInputOpen(kind);else quickInputOriginalPicker(kind);};
const quickInputOriginalProductionView=productionLinesView;
productionLinesView=function(){quickInputOriginalProductionView();if(window.QuickInputUI)$('app').innerHTML=$('app').innerHTML.replace('onclick="productionCatalog()"','onclick="picker(\'work\')"');};

UiRender.after('quick-input',100,function(){if(window.QuickInputUI&&[1,2,19].includes(page))$('app').insertAdjacentHTML('afterbegin','<div class="quick-input-toolbar"><button type="button" onclick="quickInputOpen(\''+(page===1?'material':'work')+'\',\'sheet\')">Табличный ввод</button><span class="small">Объёмы, поиск и изменение группы нескольких позиций</span></div>');});
function quickInputRestoreFocus(){
 const previous=quickInputReturnFocus;quickInputReturnFocus=null;if(!previous||previous.page!==page)return;
 const opener=previous.opener;
 const target=opener?.isConnected&&opener!==document.body?opener:Array.from($('app').querySelectorAll('button')).find(button=>{const action=button.getAttribute('onclick')||'';return previous.view==='sheet'?action.startsWith('quickInputOpen(')&&action.includes("'sheet'"):action==="picker('"+previous.kind+"')";});
 (target||$('app')).focus();
}
if($('modal').addEventListener)$('modal').addEventListener('close',()=>{if(!$('modal').open){window.QuickInputUI?.unmount();quickInputRestoreFocus();}});
render();
