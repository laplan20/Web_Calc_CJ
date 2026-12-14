// Local, deterministic production observations. Never reads or writes tariffs.
// Intervals are half-open Unix milliseconds. Labor and machine totals include
// setup, servicing and rework; pauses are reported separately, not billable.
// good = NEW accepted pieces only. Use reprocessed for already counted pieces.
(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJProductionFactCore = factory();
})(globalThis, function() {
  'use strict';
  const HOUR = 3600000;
  function check(ok, code) {
    if (!ok) throw new Error('production-fact: ' + code);
  }
  function id(x) {
    check(typeof x === 'string' && x.trim() && x === x.trim(), 'invalid identifier');
    return x;
  }
  function qty(x) {
    check(Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER, 'invalid quantity');
    return x;
  }
  function integer(n) {
    check(Number.isSafeInteger(n) && n >= 0, 'invalid integer');
    return n;
  }
  // Stable JSON replay: same ID + same payload is a retry, otherwise conflict.
  function key(v) {
    if (Array.isArray(v)) return '[' + v.map(key).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + key(v[k])).join(',') + '}';
    }
    check(v === null || ['string','boolean'].includes(typeof v) || Number.isFinite(v), 'non JSON value');
    return JSON.stringify(v);
  }
  function unique(rows) {
    check(Array.isArray(rows), 'array expected');
    const index = new Map();
    for (const row of rows) {
      const k = id(row.id);
      if (index.has(k)) check(key(row) === key(index.get(k)), 'revision conflict: ' + k);
      else index.set(k,row);
    }
    return [...index.values()];
  }
  function clock() { return {work:0, setup:0, service:0, rework:0, pause:0}; }
  function active(t) { return integer(t.work + t.setup + t.service + t.rework); }
  function summarize(sessions) {
    const rows = unique(sessions);
    const times = {labor:clock(), machine:clock()};
    const byResource = new Map(), materials = new Map(), events = new Set();
    let good = 0, scrap = 0, reprocessed = 0;
    for (const s of rows) {
      if (!Number.isSafeInteger(s.operationId)) id(s.operationId);
      else integer(s.operationId);
      const status = s.status === undefined ? 'draft' : s.status;
      check(['draft','submitted','approved'].includes(status), 'status');
      if (status === 'approved') id(s.reviewer);
      if (s.good != null) integer(s.good);
      good = s.good == null || good === null ? null : integer(good + s.good);
      scrap = integer(scrap + integer(s.scrap === undefined ? 0 : s.scrap));
      reprocessed = integer(reprocessed + integer(s.reprocessed === undefined ? 0 : s.reprocessed));
      check(Array.isArray(s.intervals) && s.intervals.length, 'missing intervals');
      for (const i of s.intervals) {
        check(i.kind === 'labor' || i.kind === 'machine', 'resource kind');
        const t = times[i.kind];
        check(typeof i.phase === 'string' && Object.hasOwn(t,i.phase), 'phase');
        if (i.phase === 'pause') id(i.reason);
        check(integer(i.end) > integer(i.start), 'duration');
        const k = i.kind + ':' + id(i.resourceId);
        if (!byResource.has(k)) byResource.set(k,[]);
        byResource.get(k).push({...i,session:s.id});
        t[i.phase] = integer(t[i.phase] + (i.end - i.start));
      }
      for (const c of unique(s.consumption === undefined ? [] : s.consumption)) {
        check(!events.has(c.id), 'duplicate consumption across sessions');
        events.add(c.id);
        const resourceId = id(c.resourceId), unit = id(c.unit);
        const k = JSON.stringify([resourceId,unit]);
        const m = materials.get(k) || {resourceId,unit,quantity:0};
        if (c.quantity === null || m.quantity === null) {
          if (c.quantity !== null) qty(c.quantity);
          m.quantity = null;
        } else m.quantity = qty(m.quantity + qty(c.quantity));
        materials.set(k,m);
      }
    }
    for (const [resource,list] of byResource) {
      // A paused worker may be reassigned; overlapping activity in that same
      // session is still invalid. Never choose a job for disputed minutes.
      list.sort((a,b) => a.start-b.start);
      let busyEnd = 0;
      const ends = new Map();
      for (const i of list) {
        const until = Math.max(ends.get(i.session) || 0, i.phase === 'pause' ? 0 : busyEnd);
        if (until > i.start) {
          const err = new Error('production-fact: overlap ' + resource);
          err.overlapMs = Math.min(until,i.end) - i.start;
          throw err;
        }
        ends.set(i.session,i.end);
        if (i.phase !== 'pause') busyEnd = i.end;
      }
    }
    return {
      laborHours:active(times.labor)/HOUR, machineHours:active(times.machine)/HOUR,
      setupLaborHours:times.labor.setup/HOUR, setupMachineHours:times.machine.setup/HOUR,
      timesMs:times, consumption:[...materials.values()], good,scrap,reprocessed,
      approved:rows.length > 0 && rows.every(s=>s.status === 'approved')
    };
  }
  // One homogeneous station profile, not a proposed or approved new norm.
  function compare(sessions,volume,planMinutesPerUnit = null) {
    const s = summarize(sessions);
    check(new Set(sessions.map(x=>x.operationId)).size <= 1,'mixed operations');
    const t = s.timesMs.labor;
    if (planMinutesPerUnit !== null) qty(planMinutesPerUnit);
    if (volume !== null) qty(volume);
    const full = integer(active(t)+t.pause);
    const reason = !s.good ? 'no_good_output' : !volume ? 'missing_volume' :
      !t.work ? 'no_processing_time' : null;
    const per = ms => reason ? null : ms / 60000 / volume;
    const pure = per(t.work);
    return {reason,approved:s.approved,pure,withService:per(t.work+t.service),
      withSetup:per(t.work+t.service+t.setup),full:per(full),
      workShare:full ? t.work/full : null,
      deviationPercent:pure !== null && planMinutesPerUnit > 0 ?
        (pure/planMinutesPerUnit-1)*100 : null};
  }
  // Integer allocation (kopecks, Wh or ms), largest remainder; exact decimal
  // weights, deterministic tie by original order. No phantom job for idle heat.
  function allocate(total,jobs) {
    integer(total);
    check(Array.isArray(jobs) && jobs.length,'jobs');
    const seen = new Set();
    const parts = jobs.map(({jobId,weight},index)=>{
      check(!seen.has(id(jobId)),'duplicate job');
      seen.add(jobId);
      const [v,e='0'] = String(qty(weight)).split('e');
      const [whole,fract=''] = v.split('.');
      return {jobId,index,base:BigInt(whole+fract),exp:Number(e)-fract.length};
    });
    const min = parts.reduce((n,p)=>Math.min(n,p.exp),0);
    let sum = 0n;
    for (const p of parts) {
      p.w = p.base * 10n ** BigInt(p.exp-min);
      sum += p.w;
    }
    check(sum > 0n,'no allocation basis');
    let residual = total;
    for (const p of parts) {
      const num = p.w * BigInt(total);
      p.amount = Number(num/sum);
      p.rest = num%sum;
      residual -= p.amount;
    }
    const order = parts.slice().sort((a,b)=>a.rest===b.rest ? a.index-b.index : a.rest>b.rest ? -1 : 1);
    for (let i=0;i<residual;i++) order[i].amount++;
    return parts.map(({jobId,amount})=>({jobId,amount}));
  }
  // Pure transitions return detached JSON snapshots. Caller retains originals,
  // authenticates the reviewer and supplies the complete conflict-check set.
  function submit(session) {
    check(session.status === undefined || session.status === 'draft','draft required');
    const next = {...session,status:'submitted'};
    summarize([next]);
    return JSON.parse(key(next));
  }
  function approve(session, reviewer, otherSessions=[]) {
    check(session.status === 'submitted','submitted required');
    const next = {...session,status:'approved',reviewer:id(reviewer)};
    summarize([...otherSessions,next]);
    return JSON.parse(key(next));
  }
  return Object.freeze({summarize,compare,allocate,submit,approve});
});
