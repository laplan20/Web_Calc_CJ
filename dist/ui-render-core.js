/* Named render extensions. Higher order wraps lower order, matching legacy UI order. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.UiRender=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 function create(){
  const hooks=new Map();let compiled=null,compiledBase=null;
  function use(name,order,handler){
   if(typeof name!=='string'||!name||!Number.isFinite(order)||typeof handler!=='function')throw Error('Invalid render extension');
   if(hooks.has(name))throw Error('Duplicate render extension: '+name);
   hooks.set(name,{name,order,handler});compiled=null;
  }
  function sorted(){return [...hooks.values()].sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name));}
  function after(name,order,handler){
   if(typeof handler!=='function')throw Error('Invalid render extension');
   use(name,order,function(next,...args){next();handler.apply(this,args);});
  }
  function run(base,receiver,args){
   if(!compiled||compiledBase!==base){
    compiled=sorted().reduce((previous,hook)=>function(...values){return hook.handler.call(this,()=>previous.apply(this,values),...values);},base);
    compiledBase=base;
   }
   return compiled.apply(receiver,args);
  }
  return {use,after,run,list:()=>sorted().map(({name,order})=>({name,order}))};
 }
 return Object.assign(create(),{create});
});
