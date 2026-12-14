// Trusted binding only. Never interpret an actor, tenant or reviewer supplied by a browser.
// In the bundled Worker the core is installed by the concatenated browser-compatible UMD.
import * as sharedFactCore from '../dist/production-fact-core.js';
const factCore = globalThis.CJProductionFactCore || sharedFactCore.default;

function factText(x) {
  return typeof x==='string' && x.length>0 && x.length<=256 && x===x.trim() && !/[\x00-\x1f]/.test(x);
}
function factFields(object, names) {
  const allowed = names.split(' ');
  return object && typeof object==='object' && !Array.isArray(object) &&
    Object.keys(object).every(k=>allowed.includes(k));
}
function factMetric(x) {
  return x===null || (Number.isFinite(x) && x>=0 && x<=Number.MAX_SAFE_INTEGER);
}
function factAssignment(a,s) {
  const ids='routeId materialId stepId operationId code', pins='sourceRevision catalogRevision operationRevision buildRevision';
  const metrics='areaM2 areaPerProductM2 lengthMm widthMm thicknessMm personMinutes minutesPerM2';
  return factFields(a,[ids,pins,metrics,'version quantityBasis productQuantity partCount manualArea timeBasis'].join(' ')) &&
    ids.split(' ').every(k=>factText(a[k])) && a.operationId===s.operationId && a.version===1 &&
    pins.split(' ').every(k=>a[k]===null || factText(a[k]) || (Number.isSafeInteger(a[k]) && a[k]>=0)) &&
    metrics.split(' ').every(k=>factMetric(a[k])) && a.areaM2>0 && a.minutesPerM2===s.plan &&
    ['product','batch'].includes(a.quantityBasis) && typeof a.manualArea==='boolean' &&
    ['unknown','manual_hours','calculated_person_hours'].includes(a.timeBasis) &&
    [a.productQuantity,a.partCount].every(q=>Number.isSafeInteger(q) && q>0);
}
function factSession(s,id) {
  if (!factFields(s,'id operationId job status good scrap reprocessed intervals consumption assignment plan processedAreaM2') ||
      s.id!==id || s.status!=='submitted' || !factText(s.job) || !factText(s.operationId) ||
      !Number.isSafeInteger(s.good) || !factMetric(s.plan??null) || !factMetric(s.processedAreaM2??null) ||
      ('assignment' in s && !factAssignment(s.assignment,s)) ||
      !Array.isArray(s.intervals) || !s.intervals.every(i=>factFields(i,'kind resourceId phase start end reason') &&
        factText(i.resourceId) && (!('reason' in i) || factText(i.reason))) ||
      ('consumption' in s && (!Array.isArray(s.consumption) ||
        !s.consumption.every(c=>factFields(c,'id resourceId unit quantity') && [c.id,c.resourceId,c.unit].every(factText)))))
    return null;
  // The shared transition validates counts, intervals, material units and produces sorted JSON.
  return factCore.submit({...s,status:'draft'});
}
function factRecord(r) {
  return {id:r.fact_id,revision:r.revision,session:JSON.parse(r.payload),submittedBy:r.submitted_by,updatedAt:r.updated_at};
}
export async function productionFactsApi(request,env,json) {
  const deny=()=>json({error:'Нет доступа к общему журналу или чужой смене.'},403);
  const conflict=()=>json({error:'Запись или журнал изменились. Обновите журнал и проверьте интервалы и расход.'},409);
  const invalid=()=>json({error:'Проверьте формат записи, объёмы, интервалы и расход.'},400);
  const actor=await env.CJ_FACT_AUTH?.resolve?.(request);
  if (!actor || !factText(actor.tenantId) || !factText(actor.userId) ||
      !['operator','master'].includes(actor.role)) return deny();
  const {tenantId:tenant,userId:user,role}=actor, operator=role==='operator';
  const workerId=operator ? actor.workerId??user : null;
  if (operator && !factText(workerId)) return deny();
  const db=env.DB;
  if (request.method==='GET') {
    const sql='SELECT e.* FROM production_fact_events e WHERE e.tenant_id=? '+
      (operator?'AND e.submitted_by=? ':'')+
      'AND NOT EXISTS (SELECT 1 FROM production_fact_events n WHERE n.tenant_id=e.tenant_id AND n.fact_id=e.fact_id AND n.revision>e.revision) ORDER BY e.updated_at DESC,e.fact_id';
    const rows=await db.prepare(sql).bind(tenant,...(operator?[user]:[])).all();
    return json({ok:true,role,workerId,records:rows.results.map(factRecord)});
  }
  if (request.method!=='POST') return json({error:'Метод недоступен'},405);
  if (request.headers.get('origin')!==new URL(request.url).origin ||
      !/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||'')) return deny();
  const tooLarge=()=>json({error:'Слишком большая запись журнала.'},413);
  if (+request.headers.get('content-length')>65536) return tooLarge();
  const raw=await request.text();
  if (new TextEncoder().encode(raw).length>65536) return tooLarge();
  let body;
  try { body=JSON.parse(raw); } catch { return invalid(); }
  if (!factText(body?.id) || !Number.isSafeInteger(body.expectedRevision)) return invalid();
  const {id,expectedRevision}=body;
  if (operator ? body.action!==undefined : body.action!=='approve') return deny();
  if (!factFields(body,operator?'id expectedRevision session':'id expectedRevision action')) return invalid();
  if (expectedRevision!==(operator?0:1)) return conflict();
  const read=async()=> (await db.prepare('SELECT * FROM production_fact_events WHERE tenant_id=? AND fact_id=? ORDER BY revision').bind(tenant,id).all()).results;
  let next, submitter=user, approvedCount=0;
  if (operator) {
    try { next=factSession(body.session,id); } catch { return invalid(); }
    if (!next) return invalid();
    const labor=next.intervals.filter(i=>i.kind==='labor');
    if (!labor.length || labor.some(i=>i.resourceId!==workerId)) return deny();
  } else {
    const prior=await read();
    if (!prior.length) return conflict();
    submitter=prior[0].submitted_by;
    if (submitter===user) return deny();
    if (prior[1]) return prior[1].actor_id===user ?
      json({ok:true,record:factRecord(prior[1]),replayed:true}) : conflict();
    const approved=await db.prepare('SELECT payload FROM production_fact_events WHERE tenant_id=? AND revision=2').bind(tenant).all();
    approvedCount=approved.results.length;
    try {
      next=factCore.approve(JSON.parse(prior[0].payload),user,approved.results.map(r=>JSON.parse(r.payload)));
    } catch { return conflict(); }
  }
  // One atomic write. The append-only approved count guards the entire overlap check,
  // including two masters approving DIFFERENT sessions at the same time.
  const payload=JSON.stringify(next);
  const row=await db.prepare('INSERT INTO production_fact_events (tenant_id,fact_id,revision,submitted_by,actor_id,payload,updated_at) '+
    'SELECT ?,?,?,?,?,?,? WHERE ?=0 OR (SELECT COUNT(*) FROM production_fact_events WHERE tenant_id=? AND revision=2)=? '+
    'ON CONFLICT(tenant_id,fact_id,revision) DO NOTHING RETURNING *')
    .bind(tenant,id,expectedRevision+1,submitter,user,payload,new Date().toISOString(),expectedRevision,tenant,approvedCount).first();
  if (row) return json({ok:true,record:factRecord(row),replayed:false});
  const history=await read(), previous=history[expectedRevision];
  if (!previous || previous.actor_id!==user || previous.payload!==payload) return conflict();
  return json({ok:true,record:factRecord(history.at(-1)),replayed:true});
}
