// Area-based finishing and read-only, approved CAM-map expectations.
(function(){
'use strict';
const labels={shot:'Дробеструйная очистка',glass:'Обработка стеклянной дробью',zinc:'Цинкование ПРАНС',passivation:'Пассивация',powder:'Порошковая окраска'};
let draft,planResult,batchError='';
function context(){const owner=state.draftId||state;if(draft?.owner!==owner){draft={owner,route:{routeId:crypto.randomUUID(),materialIds:[],scope:'unit',family:'',operations:[]}};planResult=null;batchError='';}return draft.route;}
function available(){return state.lines.filter(l=>l.kind==='material');}
function data(r){return {...r,catalog:productionDefinitions(),existingLines:state.lines,engine:ProductionModelCore};}
function locked(){return Boolean(state.archive||state.approval||state.engineVersion!==ProductionModelCore.VERSION);}
function transfer(){
 try{const r=context(),p=CJFinishProcessCore.plan(data(r));
  if(locked()||!p.ok||!p.lines.length)throw Error('Перенос недоступен. Проверьте площади, ставки и дубли.');
  const next=structuredClone(state);next.lines.push(...structuredClone(p.lines));
  const full=ProductionModelCore.calculate(next,next.qty);
  if(p.lines.some(l=>!full.rows.some(x=>x.id===l.id&&Number.isFinite(x.plannedCost)&&Number.isFinite(x.amount))))throw Error('Проверьте расчёт на тираж.');
  if(productionStore(next)){draft=null;toast('Работы по покрытиям перенесены в черновик');render();}
 }catch(e){toast(e.message);}
}
function mount(){
 const host=$('cj-stage4-process');if(!host||!window.CJBatchMachiningCore)return;
 const r=context(),defs=productionDefinitions(),p=r.operations.length?CJFinishProcessCore.plan(data(r)):null;
 host.innerHTML='<details class="card" id="cj-finishing" '+(r.operations.length||r.materialIds.length||r.family||r.scope!=='unit'?'open':'')+'><summary>Покрытия по подтверждённой площади</summary><p>Укажите площадь обработки. Габариты закупочного листа не подменяют площадь изделия. Тариф порошка уже содержит камеру и энергию.</p>'+
 '<fieldset class="cj-pilot-grid"><legend>Исходные материалы</legend>'+available().map(l=>'<label><input type="checkbox" data-fin-material="'+esc(l.id)+'" '+(r.materialIds.includes(l.id)?'checked':'')+'> '+esc(l.name)+'</label>').join('')+'</fieldset>'+
 '<fieldset class="cj-pilot-grid"><label class="cj-pilot-field">Материал покрытия<select data-fin-root="family"><option value="">Выберите</option><option value="carbon-steel" '+(r.family==='carbon-steel'?'selected':'')+'>Углеродистая сталь</option><option value="aisi304" '+(r.family==='aisi304'?'selected':'')+'>AISI 304</option></select></label>'+
 '<label class="cj-pilot-field">База расчёта<select data-fin-root="scope"><option value="unit" '+(r.scope==='unit'?'selected':'')+'>На изделие</option><option value="batch" '+(r.scope==='batch'?'selected':'')+'>На партию</option></select></label></fieldset>'+
 '<div class="mini-actions">'+Object.entries(labels).map(([k,v])=>'<button type="button" data-fin-add="'+k+'">'+esc(v)+'</button>').join('')+'</div>'+
 r.operations.map((o,i)=>'<fieldset class="cj-pilot-grid"><legend>'+esc(labels[o.type])+'</legend><label>Площадь, м² <input type="number" min="0" step="any" data-fin-area="'+i+'" value="'+esc(o.areaM2??'')+'"></label>'+
 '<label>Норма <select data-fin-code="'+i+'"><option value="">Выберите</option>'+CJFinishProcessCore.options(o.type,r.family,defs).map(d=>'<option value="'+esc(d.id)+'" '+(d.id===o.definitionId?'selected':'')+'>'+esc(d.code+' · '+d.name)+'</option>').join('')+'</select></label><button type="button" data-fin-del="'+i+'">Удалить</button></fieldset>').join('')+
 (p?'<p>Себестоимость работ: '+money(p.totals.plannedCost)+'</p><ul>'+[...p.issues,...p.warnings].map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul><button type="button" data-fin-transfer '+(p.ok&&!locked()?'':'disabled')+'>Перенести покрытие в черновик</button>':'')+'</details>'+
 '<details class="card" id="cj-cnc-layout" '+(planResult||batchError?'open':'')+'><summary>Общая раскладка и программа ЧПУ</summary><p>Загрузите утверждённую карту раскроя в JSON. Пять повторов контура учитываются в работе пять раз, а подготовка одной версии программы — один раз. Ни закупка, ни ставка от предпросмотра не меняются.</p>'+
 '<button type="button" data-cnc-example>Скачать шаблон</button> <label class="cj-pilot-field">Карта раскроя <input id="cj-cnc-file" type="file" accept=".json,application/json"></label>'+
 (batchError?'<p class="note info">'+esc(batchError)+'</p>':'')+
 (planResult?'<div aria-live="polite">'+(planResult.ok?'<p>Нужно листов: '+dec(planResult.totalSheets)+' · рез: '+dec(planResult.totalContourM)+' м · подготовка УП: '+dec(planResult.preparationContourM)+' м контура (без повторных запусков).</p>'+
 '<p>Расценка подготовки Р112 требует проверки. Строки в калькуляцию не добавлены.</p><ul>'+planResult.parts.map(x=>'<li>'+esc(x.jobId)+' / '+esc(x.partId)+' · '+dec(x.quantity)+' шт.</li>').join('')+'</ul>':'<ul class="note info">'+planResult.issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>')+'</div>':'')+'</details>';
 const on=(sel,event,fn)=>host.querySelectorAll?.(sel).forEach(el=>el.addEventListener(event,()=>{fn(el);mount();}));
 on('[data-fin-material]','change',el=>{const id=el.dataset.finMaterial;r.materialIds=el.checked?[...new Set([...r.materialIds,id])]:r.materialIds.filter(x=>x!==id);});
 on('[data-fin-root]','change',el=>{r[el.dataset.finRoot]=el.value;});
 on('[data-fin-add]','click',el=>r.operations.push({id:crypto.randomUUID(),type:el.dataset.finAdd,areaM2:null,definitionId:''}));
 on('[data-fin-area]','change',el=>{r.operations[el.dataset.finArea].areaM2=el.value===''?null:Number(el.value);});
 on('[data-fin-code]','change',el=>{r.operations[el.dataset.finCode].definitionId=el.value;});
 on('[data-fin-del]','click',el=>r.operations.splice(Number(el.dataset.finDel),1));
 host.querySelector?.('[data-fin-transfer]')?.addEventListener('click',transfer);
 host.querySelector?.('[data-cnc-example]')?.addEventListener('click',()=>download('cj-cnc-layout-template.json',JSON.stringify({layouts:[{id:'layout-1',revision:'rev-1',approved:false,materialId:'material-id',programId:'program-rev-1',sheets:5,contourM:12.5,parts:[{jobId:'job-1',partId:'part-1',perSheet:3},{jobId:'job-2',partId:'part-2',perSheet:2}]}]},null,2),'application/json'));
 $('cj-cnc-file')?.addEventListener('change',async e=>{
  const file=e.currentTarget.files?.[0];if(!file)return;
  try{if(file.size>1_000_000)throw Error('Файл больше 1 МБ.');
   planResult=CJBatchMachiningCore.plan(JSON.parse(await file.text()),{catalog:PRODUCTION_CATALOG,preparationId:'production-Р112'});
   batchError='';
  }catch(e){planResult=null;batchError=e instanceof SyntaxError?'Файл не соответствует шаблону JSON.':e.message;}
  mount();
 });
}
window.CJProcessStageFour={mount};
})();
