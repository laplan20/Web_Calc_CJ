'use strict';
// Disposable SQLite file, not a production binding. Run with --bundle after build-worker.cjs.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
async function check() {
  const api=process.argv.includes('--bundle')?(await import('./dist/server/index.js')).default.fetch:(await import('./worker/api.js')).api;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cj-facts-')), file=path.join(dir,'test.sqlite');
  let db=new DatabaseSync(file);
  try {
    for(const {tag} of require('./drizzle/meta/_journal.json').entries)
      db.exec(fs.readFileSync(path.join(__dirname,'drizzle',tag+'.sql'),'utf8'));
    const DB={prepare(sql){return {args:[],bind(...a){this.args=a;return this;},
      async first(){return db.prepare(sql).get(...this.args)||null;},
      async all(){return {results:db.prepare(sql).all(...this.args)};}};}};
    const worker={tenantId:'test',userId:'u',workerId:'w',role:'operator'};
    const master={tenantId:'test',userId:'m',role:'master'};
    const origin='https://test.invalid', endpoint='/api/production-facts';
    async function call(actor,body,status=200,url=endpoint,from=origin){
      const request=new Request(origin+url,{headers:{origin:from,'content-type':'application/json','x-role':'master'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      const response=await api(request,{DB,...(actor?{CJ_FACT_AUTH:{resolve:async()=>actor}}:{})});
      const data=await response.json();
      if(status)assert.equal(response.status,status,JSON.stringify(data));
      return {...data,status:response.status};
    }
    const submit=(id,start=0)=>({id,expectedRevision:0,session:{id,job:'fixture',operationId:'production-Р187',status:'submitted',
      good:2,plan:12,processedAreaM2:4,intervals:[{resourceId:'w',kind:'labor',phase:'work',start,end:start+10}],
      consumption:[{id:id+':discs',unit:'шт.',resourceId:'sanding-disc',quantity:null}]}});
    const approve=id=>({id,expectedRevision:1,action:'approve'});
    const first=submit('a');
    await call(null,first,403);
    await call(worker,null,403,'/api/state');
    await call(master,null,403,'/api/records');
    await call(worker,first,403,endpoint,'https://elsewhere.invalid');
    await call(worker,{...first,role:'master'},400);
    await call(worker,{...first,session:{...first.session,price:123}},400);
    await call(worker,{...first,session:{...first.session,assignment:{rate:123}}},400);
    await call(worker,{...first,session:{...first.session,good:-1}},400);
    await call({...worker,workerId:'other'},first,403);
    await call(worker,{...first,expectedRevision:5},409);
    await call(master,first,403);
    const pair=await Promise.all([call(worker,first),call(worker,first)]);
    assert.deepEqual(pair.map(r=>r.replayed).sort(),[false,true]);
    assert.equal(pair[0].record.revision,1);
    await call(worker,{...first,session:{...first.session,good:3}},409);
    await call(worker,approve('a'),403);
    await call({...master,userId:'u'},approve('a'),403);
    assert.equal((await call({...worker,userId:'x'})).records.length,0);
    assert.equal((await call({...master,tenantId:'elsewhere'})).records.length,0);
    await call({...master,tenantId:'elsewhere'},approve('a'),409);
    assert.equal((await call(master,approve('a'))).record.session.reviewer,'m');
    await call({...master,userId:'another'},approve('a'),409);
    assert.equal((await call(master,approve('a'))).replayed,true);
    assert.equal((await call(worker,first)).record.revision,2);
    await call(worker,submit('b',5));
    await call(master,approve('b'),409);
    await call(worker,submit('c',10)); await call(worker,submit('d',10));
    const race=await Promise.all(['c','d'].map(id=>call(master,approve(id),0)));
    assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
    db.close(); db=new DatabaseSync(file);
    const records=(await call(master)).records;
    assert.equal(records.length,4);
    assert.equal(records.filter(r=>r.revision===2).length,2);
    assert.equal(db.prepare('SELECT count(*) AS n FROM production_fact_events').get().n,6);
    assert.equal(db.prepare('SELECT count(*) AS n FROM entity_records').get().n,0);
    console.log('Production fact journal: roles, tenant isolation, retries, revision/overlap races and SQLite reopen OK');
  } finally { db.close();fs.rmSync(dir,{recursive:true,force:true}); }
}
check().catch(error=>{console.error(error);process.exitCode=1;});
