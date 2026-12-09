// Read bundled references only. Never opens browser storage, a user database or a remote service.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),date='2026-12-09';
const sources=['dist/catalog.js','dist/metal-catalog.js','dist/production-catalog.js'];
const hashes=()=>Object.fromEntries(sources.map(file=>[file,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));
const before=hashes(),context={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,sources[0]),'utf8'),context,{timeout:5000});
context.CATALOG=context.window.CATALOG;
vm.runInNewContext(fs.readFileSync(path.join(root,sources[1]),'utf8'),context,{timeout:5000});
const catalog=JSON.parse(JSON.stringify(context.CATALOG)),materials=catalog.filter(x=>x.kind==='material'),works=catalog.filter(x=>x.kind==='work');
const production=require('../dist/production-catalog.js'),grouping=require('../dist/material-grouping-core.js');
const units=require('../dist/material-core.js'),graph=require('../dist/process-graph-core.js'),model=require('../dist/production-model-core.js');
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const fields={faceArea:'Площадь поверхности, м2',area:'Площадь ВСЕХ поверхностей, м2',volume:'Объем материала, м3',thickness:'Толщина, мм',length:'Длина изделия, мм'};
const count=(rows,key)=>rows.filter(x=>positive(x.metrics[key])).length;
const tally=(rows,key)=>rows.reduce((result,x)=>{const k=x[key]??'не задано';result[k]=(result[k]||0)+1;return result;},{});
const metrics=materials.map(row=>{
 const type=grouping.resolve(row,catalog),values={mass:row.mass??null};
 for(const [key,label]of Object.entries(fields))values[key]=positive(row.details?.[label])?row.details[label]:null;
 const inherited=graph.catalogMetrics({kind:'material',unit:row.unit,mass:row.mass},row);
 return {id:row.id,name:row.name,section:type.sectionLabel,type:type.label,unit:row.unit,metrics:values,
  availableToCurrentGraph:Object.fromEntries(Object.keys(graph.METRICS).map(key=>[key,inherited[key]??null])),
  rawGeometry:Object.fromEntries(Object.entries(row.details||{}).filter(([key])=>/площад|объем|объём|масс|толщ|длин|ширин|диаметр|высот|периметр/i.test(key))),
  note:'Наличие числового поля не подтверждает его смысл, единицу, источник и применимость к готовой детали.'};
});
const materialSummary=grouping.sections.map(section=>{
 const rows=metrics.filter(x=>x.section===section.label);
 return {section:section.label,total:rows.length,...Object.fromEntries(['mass',...Object.keys(fields)].map(key=>[key,count(rows,key)]))};
});
const operations=production.operations.map(row=>({id:row.id,code:row.code,name:row.name,post:row.post_id,postName:production.postNames[row.post_id]||row.post_id,
 scope:row.scope,unit:row.unit,method:row.calculation_method,status:row.status,sourceRecord:row.source_record??null,sourceWorkId:row.source_work_id??null}));
const sourceCoverage=works.map(row=>{
 const direct=operations.filter(x=>x.sourceRecord===row.id||x.sourceWorkId===row.row),mapping=production.sourceMapping.find(x=>x.work_id===row.row),excluded=production.outsideActive.find(x=>x.work_id===row.row);
 return {id:row.id,name:row.name,unit:row.unit,status:direct.length?'has_variants':excluded?'explicitly_excluded':mapping?'mapping_only':'no_direct_mapping',
  codes:direct.map(x=>x.code),mappingCodes:mapping?.active_codes||[],reason:excluded?.reason||''};
});
const fasteners=materials.filter(x=>x.sheet==='Крепежные_элементы').map(row=>{
 const text=[row.name,row.details?.['Материал']].join(' '),stainless=/нержав|(?<![\p{L}\p{N}])[AА][24](?![\p{L}\p{N}])/iu.test(text),zinc=/оцинк|цинков/i.test(text);
 return {id:row.id,name:row.name,type:row.category,materialDescription:row.details?.['Материал']??null,
  hint:stainless&&zinc?'ambiguous':stainless?'stainless':zinc?'zinc_coated':'unspecified',
  note:'Только явная текстовая подсказка. Это не нормализованная характеристика и не подтверждение совместимости.'};
});
const posts=Object.entries(production.postNames).map(([id,name])=>({id,name,count:operations.filter(x=>x.post===id).length}));
const programReview=operations.filter(x=>/управляющ|чертеж/i.test(x.name));
const checks={
 catalogIdsUnique:new Set(catalog.map(x=>x.id)).size===catalog.length,
 operationIdsUnique:new Set(operations.map(x=>x.id)).size===operations.length,
 sourceCoverageComplete:sourceCoverage.length===works.length,
 materialCoverageComplete:metrics.length===materials.length&&materialSummary.reduce((n,x)=>n+x.total,0)===materials.length,
 operationSchemaErrors:[]
};
// Synthetic geometry only; uses the existing sanding definition, without editing its rate or norm.
const probeWork=model.makeLine(production.operations.find(x=>x.code==='Р187'),'audit-sanding',{quantity:1});
probeWork.processKey='audit-sanding';
probeWork.processBinding={from:'audit-material',metric:'area',mode:'direct',factor:1,unit:'м²',note:'Синтетическая проверка передачи объёма'};
const probeState={engineVersion:'production-v1',name:'Аудит',qty:1,markup:40,vat:0,overhead:0,transport:0,lines:[
 {id:'audit-material',processKey:'audit-material',kind:'material',name:'Синтетический источник',unit:'шт.',qty:1,price:null,mass:null,scope:'unit',reserve:0,pack:1,allocation:'share',processMetrics:{unit:'шт.',area:2,source:'Только геометрия для проверки кода'}},probeWork]};
const probeResolved=graph.resolve(probeState).state.lines[1],probeCalculated=model.calculate(probeState).rows[1];
const bindingProbe={sourceArea:2,resolvedQty:probeResolved.qty,productionInput:probeResolved.production.inputs.quantity,calculatedMeasure:probeCalculated.measure};
for(const row of production.operations){try{model.definition(row);}catch(error){checks.operationSchemaErrors.push({id:row.id,error:error.message});}}
assert.equal(checks.catalogIdsUnique,true);assert.equal(checks.operationIdsUnique,true);
assert.equal(checks.sourceCoverageComplete,true);assert.equal(checks.materialCoverageComplete,true);
assert.equal(checks.operationSchemaErrors.length,0);
assert.deepEqual(hashes(),before);
const report={date,scope:'Встроенные справочники в порядке загрузки dist/index.html. Локальные и серверные пользовательские справочники не прочитаны.',
 productionSource:production.source,sourceHashes:before,
 counts:{catalog:catalog.length,materials:materials.length,sourceWorks:works.length,productionVariants:operations.length,fasteners:fasteners.length},
 statuses:tally(operations,'status'),scopes:tally(operations,'scope'),sourceCoverageSummary:tally(sourceCoverage,'status'),
 materialSummary,fastenerHintSummary:tally(fasteners,'hint'),posts,programReview,checks,bindingProbe,
 sourceCoverage,operations,materials:metrics,fasteners};
const lines=[`АУДИТ СПРАВОЧНИКОВ ДЛЯ ИЕРАРХИИ МАТЕРИАЛ → РАБОТЫ → РАСХОДНИКИ · ${date}`,'',report.scope,
 'Проверены все встроенные строки. Полнота реального производства этим не подтверждается.',
 'Источник производственного справочника: '+production.source,'',JSON.stringify(report.counts),
 'Статусы вариантов: '+JSON.stringify(report.statuses),'Сопоставление исходных работ: '+JSON.stringify(report.sourceCoverageSummary),'',
 'ПАРАМЕТРЫ МАТЕРИАЛОВ: число положительных числовых значений в явных полях',
 'Раздел | Всего | Масса | Одна поверхность | Все поверхности | Объём | Толщина | Длина'];
for(const row of materialSummary)lines.push([row.section,row.total,row.mass,row.faceArea,row.area,row.volume,row.thickness,row.length].join(' | '));
lines.push('','Это наличие полей, а не проверка геометрии. Пустые, текстовые и отсутствующие поля не заменяются нулями.',
 'Уточнение пользователя 09.12.2026: «Все поверхности» у досок включает торцы. Расхождения арифметики и справочника — вопросы к значениям, а не изменение смысла поля.',
 'Параметры некоторых материалов заданы на м.п., м², м³ или комплект. Нельзя читать их как параметры одной штуки.',
 'Поля поставщика «Профиль исходный», «Длина / формат» требуют отдельного разбора; в колонках выше не считаются нормализованной геометрией.',
 'Площади не обязательны для крепежа, химии и комплектующих; критерии полноты должны зависеть от выбранной работы.',
 '', 'КРЕПЁЖ: подсказки из наименования и описания материала',JSON.stringify(report.fastenerHintSummary),
 'Неуказанное покрытие не означает оцинкованное. Материал и покрытие должны храниться раздельно.',
 'Размер, шаг резьбы, стандарт, исполнение и прочность не представлены единым набором структурированных полей.',
 'Шайбы встречаются с диаметром отверстия в названии, гайки — с обозначением резьбы. Подбор по равенству чисел недопустим.',
 '', 'ПОЛНЫЙ СПИСОК ПРОИЗВОДСТВЕННЫХ ВАРИАНТОВ ПО ПОСТАМ');
for(const post of posts){lines.push('',`${post.id} · ${post.name} · ${post.count}`);for(const row of operations.filter(x=>x.post===post.id))lines.push(`${row.code} | ${row.name} | ${row.unit} | ${row.scope} | ${row.method} | ${row.status}`);}
lines.push('','ПОЛНЫЙ СПИСОК ИСХОДНЫХ РАБОТ И СОПОСТАВЛЕНИЕ');
for(const row of sourceCoverage)lines.push(`${row.id} | ${row.name} | ${row.unit} | ${row.status} | ${row.codes.join(', ')}${row.reason?' | '+row.reason:''}`);
lines.push('','Отсутствие прямого соответствия не доказывает отсутствие функции: возможны замена, комплекс или намеренное исключение.',
 'Не возвращать все старые строки автоматически; каждое исключение требует проверки назначения.',
 '', 'ПРОВЕРКА ПЕРЕДАЧИ ОБЪЁМА В production-v1',JSON.stringify(bindingProbe),
 'Источник с синтетической площадью 2 м²; начальный ввод работы 1. Сверьте resolvedQty, productionInput и calculatedMeasure.',
 '', 'ПРОВЕРКИ АУДИТА',JSON.stringify(checks),
 'SHA-256 входных файлов до и после чтения совпали. Цены, нормы, пользовательские данные и исполняемый код приложения не менялись.',
 'Построчные параметры всех материалов и крепежа: docs/research/material-work-hierarchy-audit-2026-12-09.json.',
 'Решения и предложения с учётом контекста предприятия: docs/material-work-hierarchy-design-2026-12-09.txt.','');
const output=path.join(root,'docs/research');fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,`material-work-hierarchy-audit-${date}.json`),JSON.stringify(report,null,2)+'\n');
fs.writeFileSync(path.join(root,`docs/material-work-hierarchy-audit-${date}.txt`),lines.join('\n'));
console.log(JSON.stringify({counts:report.counts,materialSummary,statuses:report.statuses,sourceCoverage:report.sourceCoverageSummary,fastenerHints:report.fastenerHintSummary,checks},null,2));
