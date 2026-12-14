// Sheet-metal pilot. Preview only until an explicit transfer to an unissued estimate.
(function(){
  'use strict';
  const controls={cut:['Лазерный раскрой','contourM','Длина контура на заготовку, м'],
    drill:['Сверление','holes','Отверстий на заготовку, шт.'],
    bend:['Гибка','bends','Гибов на заготовку, шт.']};
  const dimensions={lengthMm:'Длина листовой заготовки, мм',widthMm:'Ширина, мм',thicknessMm:'Толщина, мм',quantity:'Заготовок на изделие'};
  let session;
  const record=l=>CATALOG.find(x=>x.id===l?.catalogId);
  function nominal(l){
    const value=record(l)?.details?.['Толщина, мм'];
    if(value==null||value==='')return null;
    const n=Number(String(value).replace(',','.'));
    return Number.isFinite(n)&&n>0?n:null;
  }
  function materialAllowed(l){
    if(l.kind!=='material')return false;
    const c=record(l);
    if(!c||c.kind!=='material')return false;
    const s=[c.name,c.sourceName,c.category,c.details?.['Материал'],c.details?.['Марка']].filter(Boolean).join(' ');
    return /лист/i.test(s)&&/ст\.?\s*[0-6](?!\d)|углеродист/i.test(s)&&
      !/09Г2С|нерж|оцинк|алюмин|латун|медн|рифл|ПВЛ|перфор|профнастил|ПНД|пласт|фанер|покрыти|AISI/i.test(s);
  }
  function materials(){return state.lines.filter(materialAllowed);}
  function cache(){
    const key=state.draftId?'cj-metal-route/1/'+state.draftId:null;
    if(session?.key===key&&session?.estimate===state)return session;
    // productionStore replaces the state object; draft ID remains stable.
    if(key&&session?.key===key)return session;
    let d={version:1,selected:'',routes:[]},raw=null;
    try{raw=key?localStorage.getItem(key):null;if(raw){const x=JSON.parse(raw);if(x?.version!==1||!Array.isArray(x.routes))throw Error();d=x;}}
    catch{d.invalid=true;}
    session={key,estimate:state,d,raw};return session;
  }
  function store(){
    const owner=cache(),{key,d}=owner;
    if(d.invalid)throw Error('Маршрут не сохранён: найден нераспознанный локальный файл.');
    if(key){
      let current;try{current=localStorage.getItem(key);}catch{throw Error('Не удалось прочитать черновик маршрута.');}
      if(current!==owner.raw)throw Error('Маршрут изменён в другой вкладке. Перезагрузите страницу.');
      const raw=JSON.stringify(d);
      try{localStorage.setItem(key,raw);}catch{throw Error('Не удалось сохранить маршрут на устройстве.');}
      owner.raw=raw;
    }
  }
  function routeOf(d){return d.routes.find(r=>r.materialId===d.selected);}
  function select(id){
    const {d}=cache();d.selected=id;
    if(id&&!routeOf(d))d.routes.push({routeId:crypto.randomUUID(),materialId:id,
      stock:{family:'carbon-steel',lengthMm:null,widthMm:null,thicknessMm:nominal(materials().find(l=>l.id===id)),quantity:null},operations:[]});
  }
  function applied(r){return r&&state.lines.some(l=>l.cjMaterialProcess?.routeId===r.routeId);}
  function approved(){return state.archive||state.approval||state.engineVersion!==ProductionModelCore.VERSION;}
  function preview(r,defs){
    if(!r||!materials().some(l=>l.id===r.materialId))return null;
    if(!r.operations.length)return null;
    const thickness=nominal(materials().find(l=>l.id===r.materialId));
    if(thickness!==null&&thickness!==r.stock.thicknessMm)return {ok:false,issues:['Толщина маршрута не совпадает с материалом из справочника.']};
    try{return CJMetalProcessCore.plan({...r,catalog:defs,engine:ProductionModelCore});}
    catch(e){return {ok:false,issues:[e.message]};}
  }
  function conflicts(rows){
    const codes=new Set(rows.map(r=>r.production?.definition.code));
    return state.lines.some(l=>l.kind==='work'&&!l.cjMaterialProcess&&l.production?.selected!==false&&codes.has(l.production?.definition.code));
  }
  function apply(){
    try{
      const r=routeOf(cache().d),p=preview(r,productionDefinitions());
      if(!p?.ok||approved()||applied(r)||!p.lines?.length||conflicts(p.lines))throw Error('Перенос заблокирован. Проверьте маршрут, состояние расчёта и возможные дубли работ.');
      const rows=structuredClone(p.lines).map(l=>({...l,cjMaterialProcess:{routeId:r.routeId,materialId:r.materialId,kind:'steel-sheet'}}));
      if(rows.some(l=>state.lines.some(x=>x.id===l.id)))throw Error('Строки этого маршрута уже есть.');
      const next=structuredClone(state);next.lines.push(...rows);
      const calculated=ProductionModelCore.calculate(next,next.qty);
      const effective=calculated.rows.filter(l=>rows.some(x=>x.id===l.id));
      if(effective.length!==rows.length||effective.some(l=>l.amount==null||l.plannedCost==null))throw Error('Не хватает расчётных данных для партии. Работы не добавлены.');
      next.cjMetalProcessPilot={version:1,routes:[...(next.cjMetalProcessPilot?.routes||[]),
        {route:structuredClone(r),steps:structuredClone(p.steps),catalogRevision:PRODUCTION_CATALOG.referenceRevision??null}]};
      store();
      if(productionStore(next)){toast('Маршрут листовой стали добавлен в текущий черновик');render();}
    }catch(e){toast(e.message);}
  }
  function inp(k,v,group,label){return '<label class="cj-pilot-field">'+esc(label)+'<input type="number" min="0" step="any" data-metal="'+group+'" data-field="'+k+'" value="'+esc(v??'')+'"></label>';}
  function messages(issues){return (issues||[]).map(i=>'<li>'+esc(typeof i==='string'?i:i.message||i.code||'Проверьте параметры')+'</li>').join('');}
  function mount(){
    const host=$('cj-metal-pilot');if(!host||!window.CJMetalProcessCore)return;
    const {d}=cache(),r=routeOf(d),defs=productionDefinitions(),p=preview(r,defs),done=applied(r);
    const options=materials().map(l=>'<option value="'+esc(l.id)+'" '+(d.selected===l.id?'selected':'')+'>'+esc(l.name)+'</option>').join('');
    const fields=r?Object.entries(dimensions).map(([k,label])=>inp(k,r.stock[k],'stock',label)).join(''):'';
    const rows=r?.operations.map((op,i)=>{
      const [title,driver,label]=controls[op.type];
      const defsFor=CJMetalProcessCore.options(op.type,r.stock,defs);
      const step=p?.steps?.[i];
      return '<section class="card"><h3>'+String(i+1)+'. '+title+'</h3><fieldset '+(done?'disabled ':'')+'class="cj-pilot-grid">'+inp(driver,op[driver],i,label)+
        '<label class="cj-pilot-field">Норма из справочника<select data-metal="'+i+'" data-field="definitionId"><option value="">Выбрать</option>'+
        defsFor.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===op.definitionId?'selected':'')+'>'+esc(x.name+' · '+x.unit)+'</option>').join('')+
        '</select></label></fieldset>'+(step?'<p>Объём: '+dec(step.quantity)+' '+esc(step.unit)+' · труд: '+dec(step.personHours)+' чел·ч · станок: '+dec(step.machineHours)+' маш·ч · себестоимость: '+money(step.plannedCost)+'</p>':'')+
        (done?'':'<button type="button" data-metal-remove="'+i+'">Удалить</button>')+'</section>';
    }).join('')||'';
    const metrics=p?.inputMetrics,totals=p?.totals;
    host.innerHTML='<details class="card" id="cj-sheet-details" '+(r?'open':'')+'><summary>Листовая углеродистая сталь</summary>'+
      '<p>Контур реза, отверстия и гибы берутся с чертежа. Калькулятор не выводит контур из размера листа, не рассчитывает раскрой и не назначает режим станка.</p>'+
      '<label class="cj-pilot-field">Материал из текущего расчёта<select data-metal="material"><option value="">Выберите лист углеродистой стали</option>'+options+'</select></label>'+
      (!options?'<p>Добавьте подходящий стандартный лист во вкладке «Материалы». Нержавейка, алюминий и профили пока не входят в пилот.</p>':'')+
      (r?'<fieldset '+(done?'disabled ':'')+'class="cj-pilot-grid">'+fields+'</fieldset>':'')+
      (metrics?'<p>Входные заготовки: '+dec(metrics.areaM2)+' м² с одной стороны · '+dec(metrics.volumeM3)+' м³. Закупочная строка не меняется.</p>':'')+
      (r&&!done?'<div class="mini-actions">'+Object.entries(controls).map(([k,a])=>'<button data-metal-add="'+k+'" type="button">＋ '+a[0]+'</button>').join('')+'</div>':'')+
      rows+(p?.issues?.length?'<ul class="note info">'+messages(p.issues)+'</ul>':'')+
      (totals?'<p>Работы на изделие: '+money(totals.plannedCost)+' себестоимость · '+money(totals.amount)+' тарифная база.</p>':'')+
      (done?'<p>Маршрут уже перенесён.</p>':r?'<button type="button" data-metal-apply '+(p?.ok&&p.lines?.length&&!approved()&&!conflicts(p.lines)?'':'disabled')+'>Перенести работы в текущую калькуляцию</button>':'')+
      (d.invalid?'<p class="note info">Локальный маршрут не распознан; записи не перезаписываются.</p>':'')+'</details>';
    function edit(action){try{action();store();mount();}catch(e){toast(e.message);}}
    host.querySelectorAll?.('[data-metal]').forEach(el=>el.addEventListener('change',()=>edit(()=>{
      const group=el.dataset.metal,k=el.dataset.field,v=el.type==='number'?(el.value===''?null:Number(el.value)):el.value;
      if(group==='material'){select(v);return;}
      if(!r||applied(r))return;
      if(group==='stock')r.stock[k]=v;else r.operations[Number(group)][k]=v;
    })));
    host.querySelectorAll?.('[data-metal-add]').forEach(el=>el.addEventListener('click',()=>edit(()=>{
      if(!r||applied(r))return;
      const type=el.dataset.metalAdd;
      r.operations.push({id:crypto.randomUUID(),type,definitionId:'',[controls[type][1]]:null});
    })));
    host.querySelectorAll?.('[data-metal-remove]').forEach(el=>el.addEventListener('click',()=>edit(()=>{if(r&&!applied(r))r.operations.splice(Number(el.dataset.metalRemove),1); })));
    host.querySelector?.('[data-metal-apply]')?.addEventListener('click',apply);
  }
  window.CJMetalPilot={mount};
})();
