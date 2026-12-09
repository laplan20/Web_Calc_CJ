const assert=require('node:assert/strict'),fs=require('node:fs');
require('./dist/domain-schema.js');require('./dist/operations-core.js');const engine=require('./dist/engine.js');require('./dist/review-core.js');const report=require('./dist/internal-report.js');
const line=(name,amount,extra={})=>({id:name,name,group:'Общее изделие',kind:'material',qty:1,price:amount,unit:'шт.',scope:'batch',reserve:0,pack:1,allocation:'share',confirmed:true,...extra});
const s={name:'Скамья «Берег»',code:'ДЕМО-016',qty:10,overhead:7,transport:6,royalty:5,markup:40,markupBase:'cost',vat:22,lines:[line('Сталь',100),line('Покупной элемент',30,{group:'Материалы из заказов поставщикам'}),line('Сварка',40,{kind:'work',costCategory:'production'}),line('Чертежи',20,{kind:'work',costCategory:'design'}),line('Установка',10,{kind:'work',costCategory:'installation'}),line('Перевозка',15,{kind:'work',costCategory:'delivery'})]};
const r=engine.calculate(s),before=JSON.stringify({s,r}),m=report.model(s,r),d=m.dashboard;
const bucket=(d,k)=>[...d.cards,...d.extras].find(g=>g.key===k);
const reconcile=d=>assert.ok(Math.abs([...d.cards,...d.extras].reduce((n,g)=>n+g.known,0)-d.total)<.001);
assert.equal(JSON.stringify({s,r}),before);assert.deepEqual(d.cards.map(g=>g.name),['Материалы','Изготовление','Проектирование','Монтаж']);
for(const [k,v]of [['material',130],['production',40],['design',20],['installation',10],['delivery',15]])assert.equal(bucket(d,k).known,v);
reconcile(d);assert.equal(d.extras.length,2);assert.equal(bucket(d,'charges').known,r.overhead+r.transport+r.royalty);
assert.equal(d.metrics[0][1],r.total);assert.equal(d.metrics[3][1],r.P);
const html=report.html(m);assert.ok(html.includes('Бюджет заказа по категориям'));assert.ok(html.includes('Полный состав категорий'));assert.ok(!html.includes('Ещё '));
assert.ok(html.includes('class="cost-bars vertical-bars" data-complete="true"'));
const fills=[...html.matchAll(/class="cost-bar-fill" data-amount="([\d.]+)" style="height:([\d.]+)%/g)].map(x=>[+x[1],+x[2]]);
assert.deepEqual(fills,[[130,65],[40,20],[20,10],[10,5]],'All bars must use the same zero-based currency scale');
const first=html.split('<section class="section category-details">')[0];assert.ok(!first.includes('Общее изделие'));assert.ok(!first.includes('Материалы из заказов поставщикам'));
const detail=html.split('<section class="section category-details">')[1].split('<section class="section economy">')[0];for(const l of s.lines)assert.ok(detail.includes(l.name));
const saved=structuredClone(r);saved.rows[0].amount+=123;saved.C+=123;assert.equal(bucket(report.model({...s,lines:[]},saved).dashboard,'material').known,253);
const partialS=structuredClone(s);partialS.lines[0].price=null;const partial=report.model(partialS,engine.calculate(partialS));assert.equal(bucket(partial.dashboard,'material').missing,1);assert.equal(partial.dashboard.metrics[3][1],null);assert.ok(!report.html(partial).includes('class="budget-strip"'));assert.ok(report.html(partial,{includeWarnings:false}).includes('Итоговая стоимость и прибыль не определены'));
assert.ok(report.html(partial).includes('class="cost-bars vertical-bars" data-complete="false"'));
assert.ok(report.html(partial).includes('data-ready="true"'));
assert.ok([...report.html(partial).matchAll(/class="cost-bar-fill"[^>]+height:([\d.]+)%/g)].some(m=>+m[1]>0),'Known amounts must remain visible in incomplete reports');
assert.ok(report.html(partial).includes('Показаны только известные затраты'));
assert.ok(!report.html(partial).includes('Сравнение и доли недоступны'));
const clientS={...s,lines:[...s.lines,line('Доставка клиенту',15000,{kind:'work',pricingMode:'client',costCategory:'delivery'})]};const client=report.model(clientS,engine.calculate(clientS));assert.equal(client.dashboard.client[0].amount,15000);assert.equal(bucket(client.dashboard,'delivery').known,15);assert.equal(client.dashboard.metrics[3][1],null);reconcile(client.dashboard);
const zeroS={...s,lines:[line('Бесплатный материал',0)],overhead:0,transport:0,royalty:0};const zero=report.model(zeroS,engine.calculate(zeroS));assert.equal(bucket(zero.dashboard,'material').missing,0);assert.equal(bucket(zero.dashboard,'material').known,0);assert.equal(bucket(zero.dashboard,'production').items.length,0);assert.ok(report.html(zero).includes('Нет позиций'));assert.ok(report.html(zero).includes('Нет положительных сумм'));
const manyS={...zeroS,lines:Array.from({length:20},(_,i)=>line('Позиция '+i,i+1,{group:'Произвольная группа '+i}))};const many=report.model(manyS,engine.calculate(manyS));assert.equal(many.dashboard.cards.length,4);assert.equal(bucket(many.dashboard,'material').items.length,20);reconcile(many.dashboard);assert.ok(report.html(many).includes('Позиция 19'));assert.ok(!report.html(many).includes('Ещё '));
const rows=[{name:'Комплекс',amount:500,displayOnly:true},{name:'Выключенная',amount:500,excluded:true},...['material','production','design','installation','delivery'].map((key,i)=>({name:'Строка '+i,kind:i?'work':'material',amount:10,costCategory:key,production:i===2?{definition:{scope:'product_design'}}:i===3?{definition:{scope:'site_installation'}}:undefined}))];
const prod=report.model({...s,engineVersion:'production-v1'},{...r,preMarkupBase:50,plannedCost:null,profit:null,rows});for(const g of [...prod.dashboard.cards,...prod.dashboard.extras])assert.equal(g.known,10);reconcile(prod.dashboard);assert.equal(prod.dashboard.metrics[2][1],null);assert.equal(prod.dashboard.metrics[3][1],null);assert.ok(report.html(prod).includes('Тарифная база заказа'));
const escS={...zeroS,lines:[line('<script>тест</script>',1)]};const esc=report.html(report.model(escS,engine.calculate(escS)));assert.ok(!esc.includes('<script>'));assert.ok(esc.includes('&lt;script&gt;'));
if(process.argv.includes('--preview'))fs.writeFileSync('outputs/internal-dashboard-preview.html',html);
console.log('PASS: semantic categories, full item lists, charges/delivery, mixed source groups, archive amounts, incomplete/zero/client/production totals and escaping.');

// Subdivision totals use saved result amounts and never inflate zero/unknown segments.
const segmentedS={...zeroS,lines:[line('Лист A',10,{materialType:'metal.sheet'}),line('Лист B',20,{materialType:'metal.sheet'}),line('Сварка',15,{kind:'work'}),line('Сварка',5,{id:'weld2',kind:'work',group:'Другая секция'}),line('Резка',10,{kind:'work'}),line('Нулевая',0,{kind:'work'})]};
const segmented=report.model(segmentedS,engine.calculate(segmentedS));
assert.deepEqual(segmented.dashboard.cards[0].subdivisions.map(p=>[p.name,p.known,p.items.length]),[['Листовой металл',30,2]]);
assert.deepEqual(segmented.dashboard.cards[1].subdivisions.map(p=>[p.code,p.name,p.known]),[['2.1','Сварка',20],['2.2','Резка',10],['2.3','Нулевая',0]]);
for(const g of segmented.dashboard.cards)assert.equal(g.subdivisions.reduce((sum,p)=>sum+p.known,0),g.known);
const segmentedHTML=report.html(segmented);assert.equal([...segmentedHTML.matchAll(/class="cost-segment"/g)].length,3);assert.ok(segmentedHTML.includes('2.3 · Нулевая'));assert.ok(segmentedHTML.includes('subdivision-swatch'));
const unknown=structuredClone(segmentedS);unknown.lines[3].price=null;assert.equal(report.model(unknown,engine.calculate(unknown)).dashboard.cards[1].subdivisions[0].missing,1);
const negative=structuredClone(engine.calculate(segmentedS));negative.rows[2].amount=-1;negative.C-=16;assert.ok(report.html(report.model(segmentedS,negative)).includes('data-complete="false"'));
console.log('PASS: stacked subdivisions aggregate saved material types and operations, preserve zero/unknown values, totals and complete legends.');

const unknownWorkS=structuredClone(s);unknownWorkS.lines.find(l=>l.name==='Сварка').price=null;
const unknownWorkHTML=report.html(report.model(unknownWorkS,engine.calculate(unknownWorkS)));
assert.ok(unknownWorkHTML.includes('data-ready="true"'));assert.ok(unknownWorkHTML.includes('Сумма не определена'));
assert.ok(!unknownWorkHTML.split('<section class="section category-details">')[0].includes('0,00 ₽ · известная часть'));
console.log('PASS: incomplete reports retain positive bars and subdivisions while unknown work remains unknown.');

const percentLabels=[...segmentedHTML.matchAll(/class="cost-segment"[^>]*>([\s\S]*?)<\/span>/g)].map(m=>m[1]);
assert.ok(percentLabels.every(label=>/^<small>\d+\.\d+ · <\/small><b>[\d,<]+%<\/b>$/.test(label)),'Segment labels match legend codes and percentages');
assert.ok(segmentedHTML.includes('66,7%'));assert.ok(segmentedHTML.includes('33,3%'));assert.ok(segmentedHTML.includes('Легенда гистограммы'));
assert.ok(segmentedHTML.includes('В категории'));assert.ok(segmentedHTML.includes('проценты — доля подраздела в известной сумме своей категории'));
console.log('PASS: legend codes and percent segment labels, explicit category denominator and complete color legend.');

const colorS={...zeroS,lines:Array.from({length:12},(_,i)=>line('Цвет '+i,i+1))};
const colorM=report.model(colorS,engine.calculate(colorS));const palette=colorM.dashboard.cards[0].subdivisions.map(p=>p.color);
assert.equal(new Set(palette).size,12,'First twelve subdivisions use distinct colors');
const luminance=hex=>hex.match(/[a-f0-9]{2}/gi).map(c=>parseInt(c,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0);
const colorHTML=report.html(colorM);assert.equal([...colorHTML.matchAll(/background:(#[a-f0-9]{6});color:(#[a-f0-9]{6})/g)].length,12);for(const [bg,fg]of [...colorHTML.matchAll(/background:(#[a-f0-9]{6});color:(#[a-f0-9]{6})/g)].map(m=>[m[1],m[2]])){const a=luminance(bg),b=luminance(fg);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,'Segment text contrast');}
console.log('PASS: distinct categorical colors and readable segment text.');

const mountingS={...s,lines:[...s.lines,line('Монтажный анкер',60,{installation:true,materialType:'hardware.anchor'}),line('Материал без цены',null,{installation:true})]};
const mountingR=engine.calculate(mountingS),mountingBefore=JSON.stringify({s:mountingS,r:mountingR}),mountingReport=report.model(mountingS,mountingR);
assert.equal(bucket(mountingReport.dashboard,'material').known,130);assert.equal(bucket(mountingReport.dashboard,'installation').known,70);
assert.equal(bucket(mountingReport.dashboard,'installation').missing,1);assert.equal(mountingReport.installationTotals.total.missing,1);
assert.equal(mountingReport.installationRows.length,3);assert.equal(mountingReport.summary.find(l=>l[0]==='Монтаж — работы и материалы')[1],null);
const mountSheet=report.sheets(mountingReport).find(s=>s.name==='Монтаж');assert.ok(mountSheet);assert.ok(mountSheet.rows.some(r=>r[0]==='Монтажный анкер'&&r[8]===60));
const mountHTML=report.html(mountingReport),mountDetails=mountHTML.split('<h3>Монтажные работы</h3>')[1].split('</table>')[0];
assert.ok(mountDetails.includes('Монтажный анкер'));assert.ok(mountDetails.includes('Материал без цены'));assert.ok(mountDetails.includes('Крепёж и материалы для монтажа'));
assert.equal(JSON.stringify({s:mountingS,r:mountingR}),mountingBefore);
const savedMount=structuredClone(mountingR);savedMount.rows.find(l=>l.name==='Монтажный анкер').amount=777;
assert.equal(bucket(report.model({...mountingS,lines:[]},savedMount).dashboard,'installation').known,787);
console.log('PASS: mounting materials move to installation once, exported mounting sheet, unknown amounts and immutable archive values.');
