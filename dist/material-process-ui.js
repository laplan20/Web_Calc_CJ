// Pilot editor. Existing estimates are touched only by the explicit apply action.
(function(){
  'use strict';
  const labels={sanding:'Шлифование',chamfer:'Фаска по длине',endChamfer:'Фаска на торцах',crosscut:'Торцовка'};
  const defaults={sanding:{faces:2,sides:0,ends:0},chamfer:{edges:2},endChamfer:{ends:2},crosscut:{cutsPerBoard:null,piecesPerBoard:1,kerfMm:null,targetLengthMm:null}};
  const fieldLabels={lengthMm:'Длина, мм',widthMm:'Ширина, мм',thicknessMm:'Толщина, мм',quantity:'Штук на изделие',faces:'Широкие грани',sides:'Узкие грани',ends:'Торцы',edges:'Продольные рёбра',cutsPerBoard:'Резов на заготовку',piecesPerBoard:'Деталей из заготовки',kerfMm:'Ширина пропила, мм',targetLengthMm:'Длина детали после торцовки, мм',quantityOverride:'Объём вручную'};
  const initial=()=>({version:1,materialId:'',stock:{lengthMm:null,widthMm:null,thicknessMm:null,quantity:null},operations:[]});
  const locked=()=>Boolean(state.archive||state.approval||state.engineVersion!==ProductionModelCore.VERSION);
  const quote=x=>esc(x);
  let fallbackId='';
  const key=()=> 'cj-material-route-pilot/1/'+(state.draftId||(fallbackId ||= crypto.randomUUID()));
  let cache;
  function draft(){
    const k=key();
    if(cache?.key===k)return cache.value;
    let value=initial();
    try{const saved=JSON.parse(localStorage.getItem(k)||'null');if(saved?.version===1&&saved.stock&&Array.isArray(saved.operations))value=saved;}catch{}
    cache={key:k,value};return value;
  }
  function save(){try{localStorage.setItem(key(),JSON.stringify(draft()));return true;}catch{toast('Не удалось сохранить маршрут на устройстве');return false;}}
  function catalog(){return productionDefinitions();}
  function rateOptions(op,rows){
    const code=CJMaterialProcessCore.codes[op.type];
    return rows.filter(d=>d.code===code&&d.scope==='product_manufacturing'&&!['inactive','out_of_scope'].includes(d.status));
  }
  function input(k,v,group,attrs=''){return '<label class="cj-pilot-field">'+quote(fieldLabels[k]||k)+'<input type="number" min="0" step="any" data-cj-route="'+group+'" data-field="'+k+'" value="'+quote(v??'')+'" '+attrs+'></label>';}
  function rowsForMaterial(){return state.lines.filter(l=>{if(l.kind!=='material')return false;const c=CATALOG.find(x=>x.id===l.catalogId);return c?.sheet==='Пиломатериалы'&&!/фанера|палуба|плита|шпон/i.test(c.name)||/^wood\.(board|timber|lumber|bar)(\.|$)/.test(l.materialType||'');});}
  function result(d,defs){
    if(!d.materialId||!rowsForMaterial().some(l=>l.id===d.materialId))return {issues:['Выберите строку материала из расчёта.']};
    try{return CJMaterialProcessCore.plan({stock:d.stock,operations:d.operations,catalog:defs});}
    catch(e){return {issues:[e.message]};}
  }
  function applied(d){return state.lines.some(l=>l.cjMaterialProcess?.routeId&&l.cjMaterialProcess.routeId===d.routeId);}
  function issueText(v){return typeof v==='string'?v:(v?.message||v?.code||'Требуется проверка');}
  function editableRows(d,res,defs){
    if(!d.operations.length||locked()||applied(d)||!res.ok||res.steps?.length!==d.operations.length)return null;
    const selectedCodes=new Set(res.steps.map(s=>s.code));
    if(state.lines.some(l=>l.production?.selected!==false&&selectedCodes.has(l.production?.definition.code)))return null;
    const lines=[];
    for(const [i,op] of d.operations.entries()){
      const s=res.steps[i],matches=rateOptions(op,defs).filter(def=>def.code===s.code);
      if(matches.length!==1||s.source==null||!Number.isFinite(s.quantity)||!Number.isFinite(s.plannedCost)||!Number.isFinite(s.amount)||!MaterialCore.sameUnit(matches[0].unit,s.unit))return null;
      const def=matches[0];
      if(!['direct_unit_rate','output_per_hour','crew_cycle'].includes(def.calculation_method)||ProductionModelCore.operatorSource(def))return null;
      const row=ProductionModelCore.makeLine(def,crypto.randomUUID(),{quantity:s.quantity},{workPackage:'Общее изделие',segment:'Общее изделие'});
      row.scope='unit';
      row.cjMaterialProcess={routeId:d.routeId,materialId:d.materialId,operationId:op.id,overrideReason:op.overrideReason||null};
      lines.push(row);
    }
    return lines;
  }
  function apply(){
    try{
      const d=draft();d.routeId ||= crypto.randomUUID();
      const defs=catalog(),res=result(d,defs),newRows=editableRows(d,res,defs);
      if(!newRows)throw Error('Перенос недоступен: проверьте материал, нормы, единицы и статус расчёта');
      const next=structuredClone(state);
      next.lines.push(...newRows);
      next.cjMaterialProcessPilot={version:1,productQuantity:next.qty,quantityBasis:'product',route:structuredClone(d),result:structuredClone(res),catalogRevision:PRODUCTION_CATALOG.referenceRevision??null};
      if(!save())return;
      if(productionStore(next)){toast('Работы добавлены в текущий черновик');render();}
    }catch(e){toast(e.message);}
  }
  function panel(){
    if(typeof productionDefinitions!=='function'){ $('app').textContent='Загрузка справочника операций…'; return; }
    const d=draft(),defs=catalog(),res=result(d,defs),material=rowsForMaterial().find(l=>l.id===d.materialId),transferred=applied(d);
    const selectOptions=rowsForMaterial().map(l=>'<option '+(l.id===d.materialId?'selected ':'')+'value="'+quote(l.id)+'">'+quote(l.name)+'</option>').join('');
    const stageRows=d.operations.map((op,i)=>{
      const step=res.steps?.[i],opts=rateOptions(op,defs),body=Object.keys(defaults[op.type]??{}).map(k=>input(k,op[k],i)).join('');
      const rateSelect='<label class="cj-pilot-field">Операция из справочника<select data-cj-route="'+i+'" data-field="code"><option value="">Не выбрана</option>'+opts.map(o=>'<option value="'+quote(o.code)+'" '+(op.code===o.code?'selected':'')+'>'+quote(o.code+' · '+o.name+' · '+o.unit)+'</option>').join('')+'</select></label>';
      const resultLine=step?'<p>Объём: '+dec(step.quantity)+' '+quote(step.unit)+' · Труд: '+dec(step.personHours)+' чел·ч · Станок: '+dec(step.machineHours)+' маш·ч · Расходники: '+money(step.suppliesCost)+' · Себестоимость: '+money(step.plannedCost)+'</p>':'';
      return '<section class="card"><h3>'+String(i+1)+'. '+quote(labels[op.type])+'</h3><fieldset '+(transferred?'disabled':'')+' class="cj-pilot-grid">'+body+rateSelect+input('quantityOverride',op.quantityOverride,i)+'<label class="cj-pilot-field">Причина ручного объёма<input data-cj-route="'+i+'" data-field="overrideReason" value="'+quote(op.overrideReason||'')+'" maxlength="300"></label></fieldset>'+resultLine+
      (transferred?'':'<button type="button" data-cj-move="'+i+'" '+(!i?'disabled':'')+'>Выше</button> <button type="button" data-cj-remove="'+i+'">Удалить</button>')+'</section>';
    }).join('');
    const totals=res.totals,metrics=res.metrics;
    const existingWork=state.lines.some(l=>l.production?.selected!==false&&d.operations.some(op=>op.code&&op.code===l.production?.definition.code));
    $('app').innerHTML=title('Пилот · дерево','Материалы и изготовление','Геометрия вводится один раз. Операции начисляются только после переноса в текущий черновик.','Действующий справочник')+
      '<div class="card"><fieldset '+(transferred?'disabled':'')+' class="cj-pilot-grid"><label class="cj-pilot-field">Материал из текущего расчёта<select data-cj-route="material"><option value="">Выберите позицию</option>'+selectOptions+'</select></label>'+
      Object.keys(d.stock).filter(k=>Object.hasOwn(fieldLabels,k)).map(k=>input(k,d.stock[k],'stock')).join('')+'</fieldset>'+
      (material?'<p>Текущая закупочная ставка: '+money(material.price)+' / '+quote(MaterialCore.unitLabel(material.unit))+'. Закупочное количество не меняется.</p>':'<p>Добавьте доску или брус во вкладке «Материалы», затем вернитесь сюда.</p>')+
      (metrics?'<p>Выход операции: '+dec(metrics.quantity??res.stock?.quantity)+' шт. · Объём: '+dec(metrics.volumeM3)+' м³</p>':'')+'</div>'+
      (transferred?'':'<div class="mini-actions">'+Object.entries(labels).map(([type,name])=>'<button type="button" data-cj-add="'+type+'">＋ '+name+'</button>').join('')+'</div>')+
      stageRows+(res.issues?.length?'<ul class="note info">'+res.issues.map(v=>'<li>'+quote(issueText(v))+'</li>').join('')+'</ul>':'')+
      (totals?'<p>Плановая себестоимость работ на изделие: '+money(totals.plannedCost)+' · тарифная база: '+money(totals.amount)+'</p>':'')+
      (transferred?'<p class="note info">Работы уже перенесены. Дальнейшие правки в существующих строках не перезаписываются.</p>':existingWork?'<p class="note info">Одноимённые работы уже есть в калькуляции. Сверьте их: повторный перенос блокируется, чтобы не задвоить стоимость.</p>':locked()?'<p class="note info">Перенос доступен только в невыданном черновике производственной методики. На архивы и старые КП предпросмотр не влияет.</p>':'<button type="button" data-cj-apply '+(editableRows(d,res,defs)?'':'disabled')+'>Перенести работы в текущую калькуляцию</button>');
    $('app').insertAdjacentHTML('beforeend','<section id="cj-metal-pilot"></section><section id="cj-assembly-pilot"></section><section id="cj-stage4-process"></section><section id="cj-local-pilots"></section>');
    const app=$('app');
    app.querySelectorAll('[data-cj-route]').forEach(el=>el.addEventListener('change',()=>{
      const group=el.dataset.cjRoute,k=el.dataset.field;
      const value=el.type==='number'?(el.value===''?null:Number(el.value)):el.value;
      if(group==='material')d.materialId=value;else if(group==='stock')d.stock[k]=value;else d.operations[Number(group)][k]=value;
      save();panel();
    }));
    app.querySelectorAll('[data-cj-add]').forEach(el=>el.addEventListener('click',()=>{const type=el.dataset.cjAdd;d.operations.push({id:crypto.randomUUID(),type,...defaults[type],code:CJMaterialProcessCore.codes[type],quantityOverride:null,overrideReason:''});save();panel();}));
    app.querySelectorAll('[data-cj-remove]').forEach(el=>el.addEventListener('click',()=>{d.operations.splice(Number(el.dataset.cjRemove),1);save();panel();}));
    app.querySelectorAll('[data-cj-move]').forEach(el=>el.addEventListener('click',()=>{const i=Number(el.dataset.cjMove);if(i>0){[d.operations[i-1],d.operations[i]]=[d.operations[i],d.operations[i-1]];save();panel();}}));
    app.querySelector?.('[data-cj-apply]')?.addEventListener('click',apply);
    window.CJMetalPilot?.mount();
    window.CJAssemblyPilot?.mount();
    window.CJProcessStageFour?.mount();
    window.CJLocalPilots?.mount();
  }
  window.renderCJMaterialRoute=panel;
})();
