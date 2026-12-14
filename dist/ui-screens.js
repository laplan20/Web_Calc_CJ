/* Screen IDs are persisted in routes: keep them stable when adding navigation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.UiScreens=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const groups=[
  ['Расчёт изделия',[[0,'1 · Заказ'],[1,'2 · Материалы и детали'],[2,'3 · Изготовление'],[21,'Материалы и изготовление'],[19,'4 · Монтаж'],[4,'5 · Проверка и цена']]],
  ['Изделия и КП',[[7,'База изделий'],[8,'Коммерческое предложение'],[9,'Реестр КП'],[18,'Реестр проектов']]],
  ['Дополнительные инструменты',[[5,'Аналитика партии'],[12,'Сравнение вариантов'],[13,'Целевая цена'],[14,'План закупки'],[15,'Структура стоимости']]],
  ['Настройки и данные',[[6,'Справочники'],[11,'Закупочные цены'],[16,'Источники цен'],[17,'Хранение и копии']]]
 ];
 const phases=[{label:'Заказ',pages:[0]},{label:'Материалы и детали',pages:[1]},{label:'Изготовление',pages:[2,20,21]},{label:'Монтаж',pages:[19]},{label:'Проверка и цена',pages:[3,4]}];
 const handlers={4:'renderResult',5:'renderAnalytics',6:'renderCatalog',7:'renderLibrary',8:'renderQuote',9:'renderQuoteHistory',10:'renderIssued',11:'renderPurchases',12:'renderVariants',13:'renderTarget',14:'renderStockPlan',15:'renderBreakdown',16:'renderPriceSources',17:'renderCloud',18:'renderProjects',19:'renderInstallation',20:'renderProcessGraph',21:'renderCJMaterialRoute'};
 const ids=[0,1,2,3,...Object.keys(handlers).map(Number)];
 const visible=new Set(groups.flatMap(([,items])=>items.map(([id])=>id)).concat(3,20));
 function render(id,scope){
  if(!Number.isInteger(id))return false;
  if(!Object.hasOwn(handlers,id))return false;
  const handler=scope[handlers[id]];
  if(typeof handler!=='function')throw Error('Missing screen renderer: '+handlers[id]);
  handler();return true;
 }
 // Configuration is shared by navigation and workflow, never calculation state.
 function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
 return freeze({groups,phases,ids,render,canRestore:id=>visible.has(id),phase:id=>phases.findIndex(x=>x.pages.includes(id))});
});
