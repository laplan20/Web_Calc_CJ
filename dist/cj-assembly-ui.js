// One assembly route, many existing material lines. Confirmed transfers only.
(function(){
  'use strict';
  const families={'carbon-steel':'Углеродистая сталь',aisi304:'Нержавеющая сталь AISI 304',mixed:'Разнородные материалы'};
  const types={weld:'Сварка с подгонкой',metalAssembly:'Сборка металлоконструкции',assembly:'Финальная сборка'};
  const fields={weld:{massKg:'Масса обрабатываемого узла, кг',seamM:'Подтверждённая длина швов, м',weldHours:'Оценка времени сварки, ч (справочно)'},metalAssembly:{massKg:'Масса узла, кг'},assembly:{personHours:'Трудозатраты на один узел, чел·ч'}};
  const basis={assemblies:'Количество узлов',weldLengthMm:'Протяжённость швов, мм',laborMinutes:'Труд, мин',machineMinutes:'Станок, мин'};
  let active,splitModel;
  function initial(){return {version:1,routeId:crypto.randomUUID(),materialIds:[],family:'',scope:'unit',quantity:null,separateAssembly:false,operations:[]};}
  function local(){
    const key=state.draftId?'cj-assembly-route/1/'+state.draftId:null;
    if(key ? active?.key===key : active?.state===state)return active;
    let raw=null,d=initial(),invalid=false;
    try{
      raw=key?localStorage.getItem(key):null;
      if(raw!==null){const s=JSON.parse(raw);if(s?.version!==1||!Array.isArray(s.materialIds)||!Array.isArray(s.operations))throw Error();d=s;}
    }catch{invalid=true;}
    active={key,raw,d,invalid,state};splitModel=null;return active;
  }
  function save(){
    const s=local();if(s.invalid)throw Error('Локальный черновик не распознан; запись не изменена.');
    if(s.key){
      if(localStorage.getItem(s.key)!==s.raw)throw Error('Черновик изменён в другой вкладке. Перезагрузите страницу.');
      const raw=JSON.stringify(s.d);
      try{localStorage.setItem(s.key,raw);}catch{throw Error('Не удалось сохранить черновик на устройстве.');}
      s.raw=raw;
    }
  }
  function calc(d,defs){
    if(!d.operations.length)return null;
    try{return CJAssemblyProcessCore.plan({...d,catalog:defs,engine:ProductionModelCore,existingLines:state.lines});}catch(e){return {ok:false,issues:[e.message]};}
  }
  function applied(d){return state.lines.some(l=>l.cjAssemblyProcess?.routeId===d.routeId||l.cjMaterialProcess?.kind==='assembly'&&l.cjMaterialProcess.routeId===d.routeId);}
  function locked(){return !!(state.archive||state.approval||state.engineVersion!==ProductionModelCore.VERSION);}
  function transfer(){
    try{
      const d=local().d,p=calc(d,productionDefinitions());
      if(locked()||applied(d)||!p?.ok||!p.lines?.length)throw Error('Нельзя перенести: проверьте состав узла, расчётные данные и дубли работ.');
      if(p.lines.some(l=>state.lines.some(o=>o.id===l.id)))throw Error('Работы этого узла уже есть.');
      const next=structuredClone(state);
      next.lines.push(...structuredClone(p.lines).map(l=>({...l,cjAssemblyProcess:{...l.cjAssemblyProcess,routeId:d.routeId,materialIds:d.materialIds.slice(),scope:d.scope}})));
      const checked=ProductionModelCore.calculate(next,next.qty);
      if(p.lines.some(l=>!checked.rows.some(x=>x.id===l.id&&Number.isFinite(x.plannedCost)&&Number.isFinite(x.amount))))throw Error('Нет полного расчёта работ для текущей партии.');
      const snapshot={route:structuredClone(d),steps:structuredClone(p.steps),catalogRevision:PRODUCTION_CATALOG.referenceRevision??null};
      const prior=next.cjAssemblyPilot;
      const archive=prior?.routes??(prior?.route?[{route:prior.route,steps:prior.steps,catalogRevision:prior.catalogRevision}]:[]);
      next.cjAssemblyPilot={version:2,routes:[...archive,snapshot]};
      save();
      if(productionStore(next)){toast('Операции узла перенесены в текущий черновик');render();}
    }catch(e){toast(e.message);}
  }
  function numeric(k,value,group,label){
    return '<label class="cj-pilot-field">'+esc(label)+'<input type="number" min="0" step="any" data-assm="'+group+'" data-field="'+k+'" value="'+esc(value??'')+'"></label>';
  }
  function messages(v){return (v||[]).map(e=>'<li>'+esc(typeof e==='string'?e:e?.message||'Проверьте расчёт')+'</li>').join('');}
  function initialSplit(){return {id:crypto.randomUUID(),basis:'assemblies',amount:'',weights:[null,null]};}
  function cents(raw){
    if(!/^(?:0|[1-9]\d*)(?:[.,]\d{1,2})?$/.test(raw))return null;
    const [rub,k='']=raw.replace(',','.').split('.');
    const n=Number(rub)*100+Number(k.padEnd(2,'0'));return Number.isSafeInteger(n)?n:null;
  }
  function splitPane(){
    if(!window.CJSharedSetupCore)return '';
    splitModel ||= initialSplit();
    const m=splitModel,costKopecks=cents(m.amount);
    let p;
    try{p=CJSharedSetupCore.plan({setups:[{id:m.id,operationId:'shared-preparation',basis:m.basis,costKopecks,
      targets:m.weights.map((quantity,i)=>({jobId:'group-'+(i+1),basis:m.basis,quantity}))}]});}
    catch(e){p={ok:false,issues:[e.message]};}
    const preview=p.ok?'<p>Общая подготовка: <strong>'+money(p.totalKopecks/100)+'</strong>. Распределение только для сверки:</p><ol>'+
      p.jobs.map(r=>'<li>'+money(r.amountKopecks/100)+'</li>').join('')+'</ol>':
      (m.amount?'<ul class="note info">'+messages(p.issues)+'</ul>':'');
    return '<details class="card" id="cj-shared-setup" '+(m.amount||m.weights.some(x=>x!==null)?'open':'')+'><summary>Одна подготовка на несколько групп · предпросмотр</summary>'+
      '<p>Укажите стоимость всей подготовки один раз и одну базу распределения. Предпросмотр не добавляет расходы в калькуляцию и не меняет расценки.</p>'+
      '<div class="cj-pilot-grid"><label class="cj-pilot-field">Общая себестоимость, ₽<input data-asrm="amount" value="'+esc(m.amount)+'" inputmode="decimal"></label>'+
      '<label class="cj-pilot-field">База<select data-asrm="basis">'+Object.keys(basis).map(k=>'<option value="'+k+'" '+(m.basis===k?'selected':'')+'>'+basis[k]+'</option>').join('')+'</select></label>'+
      m.weights.map((w,i)=>'<label class="cj-pilot-field">Группа '+(i+1)+'<input type="number" min="0" step="any" data-asrm="'+i+'" value="'+esc(w??'')+'"></label>').join('')+'</div>'+
      '<button type="button" data-asrm-add>＋ Группа</button> '+(m.weights.length>2?'<button type="button" data-asrm-remove>− Последняя группа</button>':'')+preview+'</details>';
  }
  function mount(){
    const host=$('cj-assembly-pilot');if(!host||!window.CJAssemblyProcessCore)return;
    const {d,invalid}=local(),defs=productionDefinitions(),p=calc(d,defs),done=applied(d),disabled=done?'disabled':'';
    const materials=state.lines.filter(l=>l.kind==='material');
    const checked=materials.map(l=>'<label><input type="checkbox" data-assm-material="'+esc(l.id)+'" '+(d.materialIds.includes(l.id)?'checked':'')+'> '+esc(l.name)+'</label>').join('');
    const rows=d.operations.map((op,i)=>{
      const stage=p?.steps?.[i],available=CJAssemblyProcessCore.options(op.type,d.family,defs);
      return '<section class="card"><h3>'+String(i+1)+'. '+esc(types[op.type])+'</h3><fieldset class="cj-pilot-grid" '+disabled+'>'+
        Object.entries(fields[op.type]||{}).map(([k,label])=>numeric(k,op[k],i,label)).join('')+
        '<label class="cj-pilot-field">Операция из справочника<select data-assm="'+i+'" data-field="definitionId"><option value="">Не выбрана</option>'+
        available.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===op.definitionId?'selected':'')+'>'+esc(x.code+' · '+x.name+' · '+x.unit)+'</option>').join('')+'</select></label></fieldset>'+
        (stage?'<p>К расчёту: '+dec(stage.quantity)+' '+esc(stage.unit)+' · себестоимость: '+money(stage.plannedCost)+'</p>':'')+
        (done?'':'<button type="button" data-assm-remove="'+i+'">Удалить операцию</button>')+'</section>';
    }).join('');
    const info=p?.issues?.length?'<ul class="note info">'+messages(p.issues)+'</ul>':'';
    const warnings=p?.warnings?.length?'<details><summary>Что входит в норму и что нужно уточнить</summary><ul>'+messages(p.warnings)+'</ul></details>':'';
    host.innerHTML='<details class="card" id="cj-assembly-details" '+(d.materialIds.length||d.operations.length?'open':'')+'><summary>Сварка и сборка узла</summary>'+
      '<p>Выберите материалы одного узла. Они остаются в закупке и не начисляются здесь повторно. Действующие сварочные ставки считают работу по массе; метры швов и время не образуют вторую стоимость. Расход проволоки и газа этой ставкой не подтверждён.</p>'+
      '<fieldset class="cj-pilot-grid" '+disabled+'><legend>Состав узла</legend>'+(checked||'<p>Добавьте материалы в калькуляцию.</p>')+'</fieldset>'+
      '<fieldset class="cj-pilot-grid" '+disabled+'><label class="cj-pilot-field">Материал сварного узла<select data-assm="route" data-field="family"><option value="">Выберите материал</option>'+
      Object.entries(families).map(([k,v])=>'<option value="'+k+'" '+(d.family===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
      '<label class="cj-pilot-field">Количество<select data-assm="route" data-field="scope"><option value="unit" '+(d.scope==='unit'?'selected':'')+'>Узлов на изделие</option><option value="batch" '+(d.scope==='batch'?'selected':'')+'>Узлов на всю партию</option></select></label>'+
      numeric('quantity',d.quantity,'route','Количество одинаковых узлов')+
      '<label><input type="checkbox" data-assm="route" data-field="separateAssembly" '+(d.separateAssembly?'checked':'')+'> Финальная сборка — отдельный этап, не входит в работы по металлу</label></fieldset>'+
      (done?'':'<div class="mini-actions">'+Object.entries(types).map(([k,v])=>'<button type="button" data-assm-add="'+k+'">＋ '+v+'</button>').join('')+'</div>')+
      rows+info+warnings+(p?.totals?'<p>Работы: '+money(p.totals.plannedCost)+' себестоимость · '+money(p.totals.amount)+' тарифная база. Количество задано '+(d.scope==='unit'?'на изделие':'на партию')+'.</p>':'')+
      (done?'<p>Работы уже перенесены.</p>'+(!locked()?'<button type="button" data-assm-new>Новый узел</button>':''):d.operations.length?'<button type="button" data-assm-apply '+(p?.ok&&p.lines?.length&&!locked()&&!invalid?'':'disabled')+'>Перенести работы узла в калькуляцию</button>':'')+
      (invalid?'<p class="note info">Локальный черновик не распознан. Записи не перезаписаны.</p>':'')+'</details>'+splitPane();
    function edit(action){try{action();save();mount();}catch(e){toast(e.message);}}
    host.querySelectorAll?.('[data-assm]').forEach(el=>el.addEventListener('change',()=>edit(()=>{
      if(applied(d))return;
      const k=el.dataset.field,j=el.dataset.assm,target=j==='route'?d:d.operations[Number(j)];
      if(target)target[k]=el.type==='number'?(el.value===''?null:Number(el.value)):el.type==='checkbox'?el.checked:el.value;
    })));
    host.querySelectorAll?.('[data-assm-material]').forEach(el=>el.addEventListener('change',()=>edit(()=>{
      if(applied(d))return;
      const id=el.dataset.assmMaterial;
      d.materialIds=el.checked?[...new Set([...d.materialIds,id])]:d.materialIds.filter(x=>x!==id);
    })));
    host.querySelectorAll?.('[data-assm-add]').forEach(el=>el.addEventListener('click',()=>edit(()=>{
      if(!applied(d))d.operations.push({id:crypto.randomUUID(),type:el.dataset.assmAdd,definitionId:''});
    })));
    host.querySelectorAll?.('[data-assm-remove]').forEach(el=>el.addEventListener('click',()=>edit(()=>{
      if(!applied(d))d.operations.splice(Number(el.dataset.assmRemove),1);
    })));
    host.querySelector?.('[data-assm-apply]')?.addEventListener('click',transfer);
    host.querySelector?.('[data-assm-new]')?.addEventListener('click',()=>edit(()=>{
      if(applied(d)&&!locked())local().d=initial();
    }));
    host.querySelectorAll?.('[data-asrm]').forEach(el=>el.addEventListener('change',()=>{
      const k=el.dataset.asrm;
      if(k==='basis'){if(k in splitModel&&splitModel.basis!==el.value)splitModel.weights=splitModel.weights.map(()=>null);splitModel.basis=el.value;}
      else if(k==='amount')splitModel.amount=el.value.trim();
      else splitModel.weights[Number(k)]=el.value===''?null:Number(el.value);
      mount();
    }));
    host.querySelector?.('[data-asrm-add]')?.addEventListener('click',()=>{if(splitModel.weights.length<30)splitModel.weights.push(null);mount();});
    host.querySelector?.('[data-asrm-remove]')?.addEventListener('click',()=>{if(splitModel.weights.length>2)splitModel.weights.pop();mount();});
  }
  window.CJAssemblyPilot={mount};
})();
