// Both pilots are local previews. Neither updates ratebooks, user accounts or server records.
(function(){
  'use strict';
  const STORE='cj-sanding-fact-local/1', MAX=500, phaseNames={setup:'Подготовка',work:'Шлифование',pause:'Пауза',service:'Замена расходников'};
  let memory,originalRaw,storageError=false,rateResult=null,rateError='';
  function journal(){
    if(memory)return memory;
    try{
      originalRaw=localStorage.getItem(STORE);
      if(originalRaw===null)return (memory={version:1,open:null,sessions:[]});
      const item=JSON.parse(originalRaw);
      if(item?.version!==1||!Array.isArray(item.sessions)||!Object.hasOwn(item,'open'))throw Error('invalid journal');
      return (memory=item);
    }catch{storageError=true;return (memory={version:1,open:null,sessions:[]});}
  }
  function put(value){
    try{
      if(originalRaw===undefined||localStorage.getItem(STORE)!==originalRaw)throw Error('Журнал изменён или недоступен. Перезагрузите страницу, чтобы не затереть записи.');
      if(originalRaw!==null){
        let prior;try{prior=JSON.parse(originalRaw);}catch{throw Error('Журнал повреждён; записи не перезаписаны.');}
        if(prior?.version!==1||!Array.isArray(prior.sessions)||!Object.hasOwn(prior,'open'))throw Error('Формат журнала не распознан; записи не перезаписаны.');
      }
      const raw=JSON.stringify(value);
      try{localStorage.setItem(STORE,raw);}catch{throw Error('Журнал не сохранён. Проверьте место на устройстве.');}
      originalRaw=raw;memory=value;storageError=false;
    }catch(e){storageError=true;throw Error(e?.name==='QuotaExceededError'?'Журнал не сохранён. Проверьте место на устройстве.':(e?.message||'Не удалось сохранить журнал.'));}
  }
  function val(id){return $(id).value.trim();}
  function n(id){const s=val(id);return s===''?null:Number(s);}
  function now(){return Date.now();}
  function writeStep(d,kind){
    const o=d.open,t=now();
    if(o.phase!==kind&&o.at>=t)throw Error('Часы устройства не продвинулись. Повторите через секунду.');
    if(o.phase!==kind){o.intervals.push({kind:'labor',resourceId:o.workerId,start:o.at,end:t,phase:o.phase,...(o.reason?{reason:o.reason}:{})});o.phase=kind;o.at=t;o.reason=null;}
  }
  function allPlans(){
    if(typeof state==='undefined'||!window.CJProductionFactPlanCore||state.archive||state.approval)return [];
    const snapshot=state.cjMaterialProcessPilot;
    if(!Number.isSafeInteger(snapshot?.productQuantity)||snapshot.productQuantity<1)return [];
    const live=state.lines||[];
    return (snapshot.result?.steps||[]).filter(s=>s.type==='sanding'&&live.some(l=>l.production?.selected!==false&&l.cjMaterialProcess?.routeId===snapshot.route.routeId&&l.cjMaterialProcess?.operationId===s.id&&l.production?.definition?.id===s.source?.id&&l.production?.inputs?.quantity===s.quantity)).flatMap(s=>{
      try{return [CJProductionFactPlanCore.create({snapshot,productQuantity:snapshot.productQuantity,quantityBasis:snapshot.quantityBasis,stepId:s.id})];}
      catch{return [];}
    });
  }
  function start(){
    const d=structuredClone(journal());
    if(d.open)throw Error('Сначала завершите открытую сессию.');
    if(d.sessions.length>=MAX)throw Error('Журнал достиг лимита. Скачайте его перед запуском нового периода.');
    const job=val('cj-fact-job'),workerId=val('cj-fact-worker');
    const step=$('cj-fact-assignment')?.value||'';
    const assignment=step?allPlans().find(x=>x.stepId===step):null;
    if(step&&!assignment)throw Error('Задание изменилось. Обновите маршрут и выберите план ещё раз.');
    const plan=assignment?assignment.minutesPerM2:n('cj-fact-plan');
    if(!job||!workerId)throw Error('Укажите номер задания и рабочий ID сотрудника.');
    if(plan!==null&&!(Number.isFinite(plan)&&plan>0))throw Error('Укажите плановую норму выше нуля или оставьте пустой.');
    d.open={id:crypto.randomUUID(),operationId:'production-Р187',job,workerId,plan,...(assignment?{assignment}:{}),phase:'setup',at:now(),intervals:[]};
    put(d);
  }
  function change(kind){
    const d=structuredClone(journal());if(!d.open||d.open.phase===kind)return false;
    const reason=kind==='pause'?val('cj-fact-reason'):'';
    if(kind==='pause'&&!reason)throw Error('Укажите причину паузы.');
    writeStep(d,kind);if(reason)d.open.reason=reason;put(d);return true;
  }
  function finish(){
    const d=structuredClone(journal());if(!d.open)return;
    const volume=n('cj-fact-volume'),good=n('cj-fact-good'),disks=n('cj-fact-consumable'),scrap=n('cj-fact-scrap'),o=d.open;
    if(d.sessions.length>=MAX)throw Error('Локальный журнал заполнен.');
    if(volume!==null&&!(Number.isFinite(volume)&&volume>=0)||!Number.isSafeInteger(good)||good<0||scrap!==null&&!(Number.isSafeInteger(scrap)&&scrap>=0)||disks!==null&&!(Number.isInteger(disks)&&disks>=0))throw Error('Введите число годных деталей и проверьте площадь, брак и расходники.');
    writeStep(d,'done');
    const row=CJProductionFactCore.submit({id:o.id,operationId:o.operationId,intervals:o.intervals,good,...(scrap===null?{}:{scrap}),consumption:[{id:o.id+':discs',resourceId:'sanding-disc',unit:'шт.',quantity:disks}]});
    CJProductionFactCore.summarize([...d.sessions,row]);
    d.sessions.push({...row,job:o.job,plan:o.plan,processedAreaM2:volume,...(o.assignment?{assignment:o.assignment}:{})});d.open=null;put(d);
  }
  function mount(){
    const container=$('cj-local-pilots');if(!container)return;
    const d=journal(),o=d.open,long=d.sessions.slice(-12).reverse(),any=d.sessions.length>0;
    const countInput=(id,label,extra='')=>'<label class="cj-pilot-field">'+esc(label)+'<input id="'+id+'" '+extra+'></label>';
    const availablePlans=allPlans();
    const planPicker=availablePlans.length?'<label class="cj-pilot-field">План из перенесённого маршрута<select id="cj-fact-assignment"><option value="">Без привязки (ручной план)</option>'+
      availablePlans.map(x=>'<option value="'+esc(x.stepId)+'">'+dec(x.partCount)+' шт. · '+dec(x.areaM2)+' м² на партию · '+dec(x.minutesPerM2)+' чел·мин/м²</option>').join('')+'</select></label>':'';
    const startMarkup=planPicker+countInput('cj-fact-job','Номер задания','maxlength="120"')+countInput('cj-fact-worker','Рабочий ID исполнителя','maxlength="80"')+countInput('cj-fact-plan','План, мин/м² (если известен)','type="number" min="0" step="any"');
    const openMarkup='<p><strong>'+esc(o?.job)+'</strong> · '+esc(phaseNames[o?.phase])+' · открыта с '+esc(o?new Date(o.at).toLocaleTimeString('ru-RU'):'')+'</p>'+(o?.assignment?'<p>Зафиксированный план: '+dec(o.assignment.partCount)+' шт.; '+dec(o.assignment.areaM2)+' м² на партию. Изменения в расчёте не меняют это задание.</p>':'')+'<div class="cj-pilot-grid">'+countInput('cj-fact-reason','Причина паузы','maxlength="120"')+countInput('cj-fact-good','Годные детали, шт.','type="number" min="0" step="1"')+countInput('cj-fact-volume','Обработанная площадь, м² (если известна)','type="number" min="0" step="any"')+countInput('cj-fact-scrap','Брак, шт. (если известен)','type="number" min="0" step="1"')+countInput('cj-fact-consumable','Израсходовано кругов, шт.','type="number" min="0" step="1"')+'</div>';
    const summaryRows=long.map(s=>{
      try{
        const f=CJProductionFactCore.summarize([s]),cmp=CJProductionFactCore.compare([s],s.processedAreaM2??null,s.plan);
        return '<li>'+esc(s.job)+' · '+dec(s.good)+' годных шт. · '+dec(s.processedAreaM2)+' м² · '+dec(f.laborHours*60)+' мин труда · '+dec(cmp.full)+' мин/м² с подготовкой и паузами'+(s.plan==null?'':' · план '+dec(s.plan)+' чел·мин/м²')+(s.assignment?' · план площади '+dec(s.assignment.areaM2)+' м² · факт чистого времени '+dec(cmp.pure)+' мин/м²':'')+'</li>';
      }catch{return '<li>Запись требует проверки.</li>';}
    }).join('');
    container.innerHTML='<details class="card" id="cj-fact-details"><summary>Производственный факт · пилот шлифования</summary><p>Журнал только на этом устройстве. Не отправляет сведения на сервер и не меняет нормы. Фиксируется труд, машино-время здесь не измеряется.</p>'+
      (storageError?'<p class="note info">Есть ошибка чтения или записи журнала.</p>':'')+
      (o?openMarkup+'<div class="mini-actions">'+Object.entries(phaseNames).map(([k,label])=>'<button data-fact="'+k+'" '+(o.phase===k?'disabled':'')+'>'+label+'</button>').join('')+'<button data-fact="finish">Завершить</button></div>':'<div class="cj-pilot-grid">'+startMarkup+'</div><button data-fact="start">Начать подготовку</button>')+
      (any?'<p>Локально сохранено записей: '+d.sessions.length+'.</p><ul>'+summaryRows+'</ul><button data-fact="export">Скачать журнал JSON</button>':'')+
      '</details><details class="card" id="cj-rate-preview"><summary>Экономический справочник · предпросмотр JSON</summary><p>Файл остаётся в браузере. Предпросмотр не применяет ставки и не разрешает выдачу КП.</p><label>Выбрать файл <input id="cj-rates-file" type="file" accept=".json,application/json"></label><div id="cj-rates-result" aria-live="polite"></div></details><section id="cj-fact-sync"></section>';
    window.CJFactSyncUI?.mount($('cj-fact-sync'),d.sessions);
    if(o) $('cj-fact-details').open=true;
    $('cj-fact-assignment')?.addEventListener('change',event=>{
      const fromRoute=Boolean(event.currentTarget.value);
      const field=$('cj-fact-plan');
      if(field){field.disabled=fromRoute;if(fromRoute)field.value='';}
    });
    container.querySelectorAll('[data-fact]').forEach(b=>b.addEventListener('click',()=>{
      try{
        const action=b.dataset.fact;
        if(action==='export'){download('cj-sanding-fact-local.json',JSON.stringify(journal(),null,2),'application/json');return;}
        if(action==='start')start();else if(action==='finish')finish();else if(!change(action))return;
        mount();$('cj-fact-details').open=true;
      }catch(e){toast(e.message);}
    }));
    function rateTable(){
      const target=$('cj-rates-result'); if(!target)return;target.replaceChildren();
      if(rateError||!rateResult){target.textContent=rateError;return;}
      const p=document.createElement('p'),list=document.createElement('ul'),r=rateResult;
      p.textContent='Ревизия '+r.revision+' · операций '+r.operationCount+' · неполных '+r.incompleteCount+'. Сверены коды и единицы; совпадение контрольной суммы не подтверждено. Показаны первые 20 строк.';
      for(const x of r.rows.slice(0,20)){const li=document.createElement('li');li.textContent=x.code+' · '+x.name+' · '+x.unit+' · '+(x.fullReferenceCostRub==null?'Полная стоимость неизвестна':money(x.fullReferenceCostRub))+(x.fullReferenceCostRub==null&&x.knownPartialRub!=null?' (известная часть '+money(x.knownPartialRub)+')':'');list.append(li);}
      target.append(p,list);
    }
    $('cj-rates-file').addEventListener('change',async e=>{
      const file=e.currentTarget.files[0],input=e.currentTarget;if(!file)return;
      try{if(file.size>8_000_000)throw Error('Файл больше 8 МБ.');rateResult=CJEconomicRatebookPreview.preview(await file.text(),PRODUCTION_CATALOG);rateError='';}
      catch(error){rateResult=null;rateError=error.message||'Файл не прочитан.';}
      input.value='';rateTable();
    });
    rateTable();
  }
  window.CJLocalPilots={mount};
})();
