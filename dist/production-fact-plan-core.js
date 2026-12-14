// Offline assignment snapshot. No lookup of today's catalog and no financial fields.
// quantityBasis describes the *result.steps* payload, not the purchased stock:
// product = one product (multiply once); batch = already scaled order.
(function(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CJProductionFactPlanCore = api;
})(typeof window === 'object' ? window : globalThis, function(){
  'use strict';
  function check(ok,message) {
    if (!ok) throw Error(message);
  }
  function identifier(value) {
    check(typeof value==='string' && value.length>0 && value.length<=256 && value.trim()===value,
      'Не указан идентификатор маршрута, материала или операции.');
    return value;
  }
  function revision(v) {
    if (v == null) return null;
    if (Number.isSafeInteger(v) && v>=0) return v;
    return identifier(v);
  }
  function count(n) {
    check(Number.isSafeInteger(n) && n>0,'Проверьте целое количество изделий и деталей.');
    return n;
  }
  function metric(v) {
    check(Number.isFinite(v) && v>=0 && v<=Number.MAX_SAFE_INTEGER,'Некорректная площадь или время шлифования.');
    return v;
  }
  function create({snapshot,productQuantity,quantityBasis,stepId,sourceRevision=null}={}) {
    const route = snapshot?.route, steps = snapshot?.result?.steps;
    check(snapshot?.version===1 && Array.isArray(steps) && Array.isArray(route?.operations),
      'Нужен сохранённый маршрут изготовления.');
    check(quantityBasis==='product' || quantityBasis==='batch','Укажите объём на изделие или на партию.');
    count(productQuantity);
    const batch = quantityBasis==='batch';
    const scale = batch ? 1 : productQuantity;
    identifier(stepId);
    const selected = steps.filter(s=>s?.id===stepId);
    const operations = route.operations.filter(o=>o?.id===stepId);
    check(selected.length===1 && operations.length===1,'Выберите единственный этап шлифования.');
    const s = selected[0], op = operations[0], src = s.source;
    check(s.type==='sanding' && op.type==='sanding' && op.enabled!==false &&
      (op.code===undefined || op.code==='Р187') && s.code==='Р187' && s.unit==='м²' &&
      src?.code===s.code && src.id==='production-Р187' &&
      !['inactive','out_of_scope'].includes(src.status),'Нужна активная операция Р187 в м².');
    const manualArea = op.quantityOverride!=null;
    const manualTime = op.personHoursOverride!=null;
    check(Boolean(s.overridden)===manualArea && (!manualArea || op.quantityOverride===s.quantity) &&
      (!manualTime || op.personHoursOverride===s.personHours) &&
      (!(manualArea || manualTime) || (typeof op.overrideReason==='string' && op.overrideReason.trim())),
      'Проверьте ручные изменения и причину корректировки.');
    check(s.quantity!=null && metric(s.quantity)>0 && s.before,
      'Для задания подтвердите ненулевую площадь и размеры деталей.');
    if (!manualArea) check(s.autoQuantity===s.quantity,'Площадь не совпадает с маршрутом.');
    const areaM2 = metric(s.quantity*scale);
    const partCount = count(count(s.before.quantity)*scale);
    const hours = s.personHours==null ? null : metric(s.personHours);
    const personMinutes = hours==null ? null : metric(hours*60*scale);
    // A manual budget of hours is not a time norm. Neither is a monetary tariff,
    // setup, operator presence, an elapsed machine cycle, or total route time.
    const minutesPerM2 = manualTime || personMinutes==null ? null : metric(personMinutes/areaM2);
    const catalogRevision = revision(snapshot.catalogRevision);
    const operationRevision = revision(src.revision);
    const buildRevision = revision(sourceRevision);
    const pin = operationRevision ?? catalogRevision ?? buildRevision;
    return Object.freeze({
      version:1, routeId:identifier(route.routeId), materialId:identifier(route.materialId),
      stepId, operationId:src.id, code:s.code,
      sourceRevision:pin, catalogRevision, operationRevision, buildRevision,
      quantityBasis, productQuantity, partCount, areaM2,
      areaPerProductM2:batch ? null : s.quantity,
      lengthMm:metric(s.before.lengthMm), widthMm:metric(s.before.widthMm),
      thicknessMm:metric(s.before.thicknessMm),
      manualArea, personMinutes, minutesPerM2,
      timeBasis:hours==null ? 'unknown' : manualTime ? 'manual_hours' : 'calculated_person_hours'
    });
  }
  return Object.freeze({create});
});
