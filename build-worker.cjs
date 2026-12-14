const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
let reactBuilderAvailable=false;
try { require.resolve('esbuild'); reactBuilderAvailable=true; }
catch (error) { if (error.code!=='MODULE_NOT_FOUND') throw error; }
if (reactBuilderAvailable) {
  execFileSync(process.execPath,[path.join(__dirname,'build-react.cjs')],{stdio:'inherit'});
} else {
  // Offline source packages can reuse both supplied bundles. Actual build errors remain fatal.
  if (!fs.existsSync(path.join(__dirname,'dist/graph-react.js')) || !fs.existsSync(path.join(__dirname,'dist/input-react.js'))) throw Error('Install dependencies to build the React modules.');
  console.warn('esbuild is unavailable: using existing graph and quick input bundles.');
}
require('./build-rates.cjs');
require('./build-brand.cjs');
fs.writeFileSync(path.join(__dirname,'dist/model-spec-prompt.json'),JSON.stringify({text:fs.readFileSync(path.join(__dirname,'SKETCHUP_SPEC_PROMPT.txt'),'utf8')}));
const pwa=require('./build-pwa.cjs');
const project=__dirname,dist=path.join(project,'dist');
const assets=Object.fromEntries(fs.readdirSync(dist).filter(f=>/\.(js|css|html|json|webmanifest|png|woff2|ttf|txt|svg)$/.test(f)).map(f=>['/'+f,fs.readFileSync(path.join(dist,f),/\.(png|woff2|ttf)$/.test(f)?'base64':'utf8')]));
const shared=['cost-v2-money.js','cost-v2-physics.js','cost-v2-pricing.js','cost-v2-core.js','material-core.js','material-grouping-core.js','production-model-core.js','model-spec-core.js','process-graph-core.js','domain-schema.js','record-protocol.js','production-fact-core.js'].map(f=>fs.readFileSync(path.join(dist,f),'utf8')).join('\n');
const records=fs.readFileSync(path.join(project,'worker/records.js'),'utf8').replace('export async function recordsApi','async function recordsApi').replace('export {recordSnapshot};','');
const facts=fs.readFileSync(path.join(project,'worker/production-facts.js'),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export async function productionFactsApi','async function productionFactsApi');
const api=fs.readFileSync(path.join(project,'worker/api.js'),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export async function api','async function api');
const worker=fs.readFileSync(path.join(project,'worker/index.js'),'utf8');
fs.mkdirSync(path.join(dist,'server'),{recursive:true});fs.mkdirSync(path.join(dist,'.openai'),{recursive:true});
fs.writeFileSync(path.join(dist,'server/index.js'),'const PWA_VERSION='+JSON.stringify(pwa.version)+';\nconst ASSETS='+JSON.stringify(assets)+';\n'+shared+'\n'+records+'\n'+facts+'\n'+api+'\n'+worker);
fs.copyFileSync(path.join(project,'.openai/hosting.json'),path.join(dist,'.openai/hosting.json'));
fs.cpSync(path.join(project,'drizzle'),path.join(dist,'.openai/drizzle'),{recursive:true});
console.log('Built Worker with '+Object.keys(assets).length+' embedded assets and D1 migrations.');
