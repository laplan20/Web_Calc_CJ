(function(root){
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
// Commercial measurements are independent of integer production batches.
const saleUnits=Object.freeze(['шт.','кг','м','м.п.','м²','м³']);
const saleUnit=item=>item.saleUnit===undefined?'шт.':item.saleUnit;
const measured=item=>saleUnit(item)!=='шт.';
const positive=v=>Number.isFinite(v)&&v>0&&v<=Number.MAX_SAFE_INTEGER;
const validSaleQuantity=item=>saleUnits.includes(saleUnit(item))&&positive(item.qty)&&(measured(item)||Number.isSafeInteger(item.qty));
const normalize=v=>String(v||'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru');
const validScope=item=>item.saleScope===undefined||typeof item.saleScope==='string'&&item.saleScope.length<=120;
function sameQuoteItem(a,b){
 const ca=a.calculation||{},cb=b.calculation||{},code=normalize(ca.code);
 return !!(a.key&&a.key===b.key||code&&code===normalize(cb.code)||
  (!code||!normalize(cb.code))&&normalize(ca.name||a.name)&&normalize(ca.name||a.name)===normalize(cb.name||b.name));
}
function salesFields(item){
 return {...(item.saleUnit!==undefined?{saleUnit:saleUnit(item)}:{}),...(typeof item.saleScope==='string'&&item.saleScope.trim()?{saleScope:item.saleScope.trim()}:{})};
}
function productionQty(item){return measured(item)?item.calculation.qty:item.qty;}
function quoteTotals(draft,calculate){
 const errors=[],items=Array.isArray(draft.items)?draft.items:[];
 if(!items.length)errors.push('Добавьте хотя бы одно изделие');
 if(!Number.isFinite(draft.discount)||draft.discount<0||draft.discount>100)errors.push('Скидка должна быть от 0 до 100%');
 const rows=items.map((item,i)=>{
  const error=msg=>errors.push('Позиция '+(i+1)+': '+msg);
  if(!validScope(item))error('участок должен быть строкой до 120 символов');
  for(let j=0;j<i;j++)if(sameQuoteItem(item,items[j])){
   const a=normalize(item.saleScope),b=normalize(items[j].saleScope);
   if(!a||!b||a===b){error('повтор позиции '+(j+1)+'. Укажите разные участки для обеих строк или объедините количество.');break;}
  }
  const isMeasured=measured(item),qty=productionQty(item);
  const validQty=validSaleQuantity(item)&&Number.isSafeInteger(qty)&&qty>0;
  if(!validQty)error(isMeasured?'проверьте единицу продажи, положительный объём и исходную партию':'количество должно быть целым и положительным');
  const validPrice=item.override===null||Number.isFinite(item.override)&&item.override>=0;
  if(!validPrice)error('некорректная цена');
  const basis=item.saleBasisQty;
  const validBasis=!isMeasured||positive(basis)||item.override!==null&&basis==null;
  if(!validBasis)error('укажите объём исходной партии в единицах продажи или свою цену');
  const result=validQty?calculate(item.calculation,qty):{errors:[],warnings:[],preliminary:true,unit:null,total:null};
  result.errors.forEach(error);
  const autoPrice=isMeasured?(positive(basis)&&Number.isFinite(result.total)?result.total/basis:null):result.unit;
  const price=item.override===null?autoPrice:item.override;
  const unit=validQty&&validBasis&&validPrice&&Number.isFinite(price)&&price>=0?round(price*(1-(draft.discount||0)/100)):null;
  const total=unit===null?null:round(unit*item.qty);
  const vat=item.calculation.engineVersion==='production-v2'?Number(item.calculation.costV2.pricing.output_vat_rate)*100:item.calculation.vat;
  const tax=total===null?null:round(total-total/(1+vat/100));
  if(validQty&&validBasis&&validPrice&&![unit,total,tax,vat].every(v=>Number.isFinite(v)&&v>=0&&v<=Number.MAX_SAFE_INTEGER/100))error('неполная цена или сумма вне диапазона');
  const actualProfit=!isMeasured&&total!==null&&item.calculation.engineVersion==='production-v2'&&Number.isFinite(result.fullCost)?round(total-tax-result.fullCost):null;
  const actualMargin=actualProfit===null||total-tax===0?null:actualProfit/(total-tax);
  return {...item,result,unit,total,tax,vat,profitAfterDiscount:actualProfit,marginAfterDiscount:actualMargin};
 });
 return {rows,errors:[...new Set(errors)],total:round(rows.reduce((s,r)=>s+(Number.isFinite(r.total)?r.total:0),0)),tax:round(rows.reduce((s,r)=>s+(Number.isFinite(r.tax)?r.tax:0),0)),preliminary:!!draft.discount||rows.some(r=>r.override!==null||measured(r)&&r.saleBasisQty!==r.qty)||rows.some(r=>r.result.preliminary!==false||r.result.partial||r.result.warnings.length>0)};
}
function publicDocument(draft,company,calculate){
 const totals=quoteTotals(draft,calculate);if(totals.errors.length)throw Error(totals.errors.join('\n'));
 // Whitelist client fields. Source calculations and internal comments never enter the issued document.
 return {number:String(draft.number),date:String(draft.date),validUntil:String(draft.validUntil),subject:String(draft.subject),client:String(draft.client),contact:String(draft.contact),company:{name:String(company.name||''),details:String(company.details||''),contacts:String(company.contacts||''),signer:String(company.signer||'')},terms:{payment:String(draft.payment),delivery:String(draft.delivery),leadtime:String(draft.leadtime),warranty:String(draft.warranty),comment:String(draft.comment)},items:totals.rows.map((r,i)=>({position:i+1,...salesFields(r),...(r.calculation.productImage?{productImage:r.calculation.productImage}:{}),name:String(r.name),code:String(r.calculation.code||''),description:String(r.description||''),qty:r.qty,unit:r.unit,total:r.total,vat:r.vat,tax:r.tax,limitations:String(r.calculation.clientNotes||'')})),total:totals.total,tax:totals.tax,preliminary:totals.preliminary};
}
root.BusinessCore={saleUnits,saleUnit,measured,validSaleQuantity,validScope,salesFields,productionQty,sameQuoteItem,quoteTotals,publicDocument,round};if(typeof module!=='undefined')module.exports=root.BusinessCore;
})(typeof window!=='undefined'?window:globalThis);
