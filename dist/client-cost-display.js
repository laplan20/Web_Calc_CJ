// Presentation preferences are separate from calculation inputs and approval signatures.
var clientCostDisplay=readJSON('izdelie-client-cost-display-v1','sections');
if(!['total','sections'].includes(clientCostDisplay))clientCostDisplay='sections';
function clientCostSelector(id,value,handler){return `<div class="card print-hide"><div class="field"><label for="${id}">Стоимость в документе для заказчика</label><select id="${id}" onchange="${handler}"><option value="total" ${value==='total'?'selected':''}>Единая сумма</option><option value="sections" ${value!=='total'?'selected':''}>По разделам</option></select><span class="hint">По разделам: изделие, монтаж, проектирование. Общая сумма сохраняется.</span></div></div>`;}
function setClientCostDisplay(value){if(!['total','sections'].includes(value))return;try{localStorage.setItem('izdelie-client-cost-display-v1',JSON.stringify(value));}catch{toast('Не удалось сохранить вид документа');return;}clientCostDisplay=value;renderResult();}
function setQuoteCostDisplay(value){if(!['total','sections'].includes(value))return;const previous=quoteDraft.costDisplay;quoteDraft.costDisplay=value;if(!writeJSON(DRAFT_KEY,quoteDraft)){if(previous===undefined)delete quoteDraft.costDisplay;else quoteDraft.costDisplay=previous;return;}saveWorkingDraft();}
const clientCostNewQuote=newQuoteDraft;
newQuoteDraft=function(){return {...clientCostNewQuote(),costDisplay:clientCostDisplay};};
const clientCostFromCurrent=quoteFromCurrent;
quoteFromCurrent=function(){if(!quoteDraft.items.length)quoteDraft.costDisplay=clientCostDisplay;clientCostFromCurrent();saveDraft();};
const clientCostRenderQuote=renderQuote;
renderQuote=function(){clientCostRenderQuote();$('app').insertAdjacentHTML('afterbegin',clientCostSelector('quote-cost-display',quoteDraft.costDisplay,"setQuoteCostDisplay(this.value)"));};
const clientCostRenderResult=renderResult;
renderResult=function(){clientCostRenderResult();if(mode==='client')$('app').innerHTML=$('app').innerHTML.replace('<article class="document"',clientCostSelector('client-cost-display',clientCostDisplay,'setClientCostDisplay(this.value)')+'<article class="document"');};
const clientCostDocument=clientDocument;
clientDocument=function(r){let html=clientCostDocument(r);if(clientCostDisplay==='total')html=html.replace(/<tbody>[\s\S]*?<\/tbody>/,`<tbody><tr><td>${esc(state.name)}</td><td class="number">${dec(state.qty)} шт.</td><td class="number">${money(r.unit)}</td><td class="number">${money(r.total)}</td></tr></tbody>`);return html;};
// Production-v1 sections use the same tariff base and single markup as its engine.
const clientCostSectionRows=reviewPublicRows;
reviewPublicRows=function(c,r){if(c.engineVersion!=='production-v1')return clientCostSectionRows(c,r);const services=[];for(const [key,name]of [['site_installation','Монтаж'],['product_design','Проектирование']]){if(!r.rows.some(l=>!l.excluded&&!l.displayOnly&&l.production?.definition.scope===key))continue;const total=BusinessCore.round((r.scopeTotals?.[key]||0)*1.4);services.push({name,qty:1,unit:total,total});}const total=BusinessCore.round(r.total-services.reduce((s,l)=>s+l.total,0));return [{name:c.name,qty:c.qty,unit:total/c.qty,total},...services];};
const clientCostPublicDocument=BusinessCore.publicDocument;
BusinessCore.publicDocument=function(draft,company,calculate){return draft.costDisplay==='total'?reviewPublic(draft,company,calculate):clientCostPublicDocument(draft,company,calculate);};
// The production summary has its own renderer; expose the same client view there.
const clientCostProductionResult=productionResult;
productionResult=function(){if(mode==='client'){renderResult();return;}clientCostProductionResult();$('app').insertAdjacentHTML('afterbegin','<div class="toolbar print-hide"><button onclick="mode=\'client\';productionResult()">Для заказчика</button></div>');};
render();
