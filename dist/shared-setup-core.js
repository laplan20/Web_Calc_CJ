// One id identifies one physical setup for the whole batch, NOT an input
// material. References from different materials must point to the same id
// and full target list. jobId identifies a cost recipient, not a material.
// Diagnostic projection only. Never append both source and allocated cost.
(function(root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CJSharedSetupCore = factory();
})(typeof window === 'object' ? window : globalThis, function(){
  'use strict';
  const bases = Object.freeze(['assemblies','weldLengthMm','laborMinutes','machineMinutes']);
  function requireThat(condition,message) {
    if (!condition) throw Error(message);
  }
  function code(value,field) {
    requireThat(typeof value==='string' && value.length>0 && value.length<=256 &&
      value.trim()===value && !/[\u0000-\u001f\u007f]/.test(value),
      'Не указан корректный идентификатор '+field+'.');
    return value;
  }
  function normalize(s) {
    const id=code(s?.id,'подготовки');
    const operationId=code(s.operationId,'операции');
    const {basis,costKopecks}=s;
    requireThat(bases.includes(basis),'Укажите единую базу распределения.');
    requireThat(Number.isSafeInteger(costKopecks) && costKopecks>=0,
      'Нужна известная суммарная стоимость подготовки в целых копейках.');
    requireThat(Array.isArray(s.targets) && s.targets.length>0,'Не выбраны получатели затрат.');
    const recipients=new Set(), targets=[];
    for (const row of s.targets) {
      const jobId=code(row?.jobId,'задания');
      requireThat(!recipients.has(jobId),'Один получатель указан несколько раз.');
      recipients.add(jobId);
      requireThat(row.basis===basis,'Единицы базы получателей отсутствуют или различаются.');
      const q=row.quantity;
      requireThat(Number.isFinite(q) && q>0 && q<=Number.MAX_SAFE_INTEGER,
        'Подтвердите положительный измеренный объём каждого задания.');
      requireThat(basis!=='assemblies' || Number.isSafeInteger(q),'Количество сборок должно быть целым.');
      targets.push({jobId,basis,quantity:q});
    }
    // Independent of UI ordering, browser locale or which material supplied the reference.
    targets.sort((a,b)=>a.jobId<b.jobId ? -1 : a.jobId>b.jobId ? 1 : 0);
    return {id,operationId,basis,costKopecks,targets};
  }
  // Convert a finite JS number's round-trip decimal to numerator & decimal scale.
  // All subsequent proportional arithmetic is integer, even for fractional minutes.
  function decimal(q) {
    const [mantissa,exponent='0']=String(q).split('e');
    const [digits,tail='']=mantissa.split('.');
    return {numerator:BigInt(digits+tail),scale:tail.length-Number(exponent)};
  }
  function split(setup) {
    const weights=setup.targets.map(row=>decimal(row.quantity));
    const scale=weights.reduce((max,x)=>Math.max(max,x.scale),0);
    const units=weights.map(x=>x.numerator*10n**BigInt(scale-x.scale));
    const sum=units.reduce((a,b)=>a+b,0n);
    let outstanding=setup.costKopecks;
    const shares=units.map((weight,index)=>{
      const product=weight*BigInt(setup.costKopecks);
      const amountKopecks=Number(product/sum);
      outstanding-=amountKopecks;
      return {index,amountKopecks,remainder:product%sum};
    });
    // Largest remainder, with stable jobId as the final tie-break.
    const priority=shares.slice().sort((a,b)=>a.remainder===b.remainder ?
      a.index-b.index : a.remainder>b.remainder ? -1 : 1);
    for (let i=0;i<outstanding;i++) priority[i].amountKopecks++;
    return shares.map(({index,amountKopecks})=>({
      setupId:setup.id,operationId:setup.operationId,...setup.targets[index],amountKopecks
    }));
  }
  function plan(input) {
    const issues=[], sources=new Map();
    const incomplete=()=>({ok:false,totalKopecks:null,allocations:[],jobs:[],issues});
    if (!Array.isArray(input?.setups) || !input.setups.length) {
      issues.push('Укажите хотя бы одну общую подготовку.');
      return incomplete();
    }
    for (const [i,raw] of input.setups.entries()) {
      try {
        const setup=normalize(raw);
        const existing=sources.get(setup.id);
        if (!existing) sources.set(setup.id,setup);
        else requireThat(JSON.stringify(existing)===JSON.stringify(setup),
          'Противоречивые данные одной подготовки. Сверьте операцию, сумму и получателей.');
      } catch (error) {
        issues.push('Подготовка '+(i+1)+': '+error.message);
      }
    }
    if (issues.length) return incomplete();
    let totalKopecks=0;
    const allocations=[], totals=new Map();
    for (const setup of sources.values()) {
      totalKopecks+=setup.costKopecks;
      if (!Number.isSafeInteger(totalKopecks)) {
        issues.push('Сумма подготовок превышает безопасный диапазон.');
        return incomplete();
      }
      for (const row of split(setup)) {
        allocations.push(row);
        totals.set(row.jobId,(totals.get(row.jobId)??0)+row.amountKopecks);
      }
    }
    const jobs=Array.from(totals,([jobId,amountKopecks])=>({jobId,amountKopecks}));
    return {ok:true,totalKopecks,allocations,jobs,issues};
  }
  return Object.freeze({plan,bases});
});
