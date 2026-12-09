(function(root){'use strict';
const S=1000000n;
function decimal(v){if(typeof v==='number'){if(!Number.isFinite(v))throw Error('Некорректное число');v=v.toFixed(8);}if(typeof v!=='string'||!/^[-+]?\d+(?:\.\d+)?$/.test(v))throw Error('Ожидается десятичное число');const negative=v.startsWith('-'),[a,b='']=v.replace(/^[-+]/,'').split('.');let n=BigInt(a)*S+BigInt((b+'000000').slice(0,6));if((b[6]||'0')>='5')n++;return negative?-n:n;}
const rounded=(n,d)=>{if(d<=0n)throw Error('Делитель должен быть больше нуля');return n<0n?-rounded(-n,d):(n+d/2n)/d;};
const mul=(a,b)=>rounded(a*b,S),div=(a,b)=>rounded(a*S,b),number=n=>Number(n)/1e6,cents=n=>rounded(n,10000n),money=n=>Number(cents(n))/100;
function split(total,shares){if(!shares.length||shares.some(x=>decimal(x)<0n)||shares.reduce((a,x)=>a+decimal(x),0n)!==S)throw Error('Сумма долей должна быть 100%');let used=0n;return shares.map((x,i)=>{const n=i===shares.length-1?total-used:mul(total,decimal(x));used+=n;return n;});}
root.CostV2Money={S,decimal,mul,div,number,cents,money,split};if(typeof module!=='undefined')module.exports=root.CostV2Money;
})(typeof window!=='undefined'?window:globalThis);
