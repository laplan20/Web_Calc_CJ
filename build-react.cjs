const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild');
const loaders={'.js':'js','.cjs':'js','.mjs':'js','.jsx':'jsx','.css':'css','.json':'json'};
const files={name:'node-file-resolver',setup(build){
 build.onResolve({filter:/.*/},args=>{
  if(args.kind==='entry-point')return {path:path.resolve(args.path)};
  if(args.path.startsWith('.'))return {path:path.resolve(args.resolveDir,args.path)};
  const resolved=require.resolve(args.path,{paths:[args.resolveDir]});
  // Parcel's browser/ESM distribution permits tree shaking of React Aria.
  const esm=resolved.replace(/\.(cjs|js)$/,'.mjs');
  return {path:args.kind==='import-statement'&&esm!==resolved&&fs.existsSync(esm)?esm:resolved};
 });
 build.onLoad({filter:/.*/},args=>{const loader=loaders[path.extname(args.path)];if(!loader)throw Error('Unsupported React source: '+args.path);return {contents:fs.readFileSync(args.path),loader,resolveDir:path.dirname(args.path)};});
}};
async function buildReact(){
 for(const [source,name]of [['graph','graph-react'],['input','input-react']]){
  const result=await esbuild.build({entryPoints:[path.join(__dirname,'react/'+source+'.jsx')],bundle:true,format:'iife',platform:'browser',target:['es2020'],write:false,outfile:path.join(__dirname,'dist/'+name+'.js'),minify:true,legalComments:'none',plugins:[files]});
  for(const file of result.outputFiles){
   // Browser components stay dormant in the Node checks' minimal DOM harness.
   const content=source==='input'&&file.path.endsWith('.js')?'if(typeof document!=="undefined"&&typeof document.querySelector==="function"){'+file.text+'}\n':file.contents;
   fs.writeFileSync(file.path,content);
  }
 }
 console.log('Built React graph and quick input modules.');
}
buildReact().catch(error=>{console.error(error);process.exitCode=1});
