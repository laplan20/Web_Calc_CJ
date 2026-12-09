/* UI actions have stable entry points; extensions declare their execution order. */
(function(root,factory){
 const render=typeof module==='object'&&module.exports?require('./ui-render-core.js'):root.UiRender;
 const api=factory(render);if(typeof module==='object'&&module.exports)module.exports=api;root.UiLifecycle=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(render){
 'use strict';
 function create(){
  const actions=new Map();
  function action(name){
   if(typeof name!=='string'||!name)throw Error('Invalid UI action');
   if(!actions.has(name))actions.set(name,render.create());
   return actions.get(name);
  }
  return {
   use:(name,id,order,handler)=>action(name).use(id,order,handler),
   after:(name,id,order,handler)=>action(name).after(id,order,handler),
   run:(name,base,receiver,args)=>action(name).run(base,receiver,args),
   list:name=>action(name).list()
  };
 }
 return Object.assign(create(),{create});
});
