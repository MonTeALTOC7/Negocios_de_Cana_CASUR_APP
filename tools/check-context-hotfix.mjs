import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
import {APP_VERSION,MODULE_VERSIONS} from '../core/versions/versions.js';
const base='4125f61498e428d4c3be10ddacabc290cbe3d44a',git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:64e6}).trim(),sha=b=>createHash('sha256').update(b).digest('hex');
git('merge-base','--is-ancestor',base,'HEAD');
// Exact scope/count/version constraints describe the original hotfix only.
// Data integrity, artifact hygiene and executable context tests remain required
// on every later release. Scoped version increments are enforced separately.
const originalHotfix = APP_VERSION === '1.5.2' && MODULE_VERSIONS.produccion === 'V1.7.2';
assert.equal(MODULE_VERSIONS.tch,'2.8.1');
const manifest=JSON.parse(fs.readFileSync('tools/release-c4-manifest.json'));
assert.equal(manifest.dataVersion,'2026.10.25-aforo.1101');
// A later data generation must be declared in a reviewed manifest chained to C4 (Issue #67: 1102; 1103 adds the official harvest plan and the December re-estimate).
const currentData=JSON.parse(fs.readFileSync('modules/produccion/data/version.json')).version;
const dataManifest=currentData===manifest.dataVersion?manifest:JSON.parse(fs.readFileSync('tools/release-data-manifest.json'));
assert.equal(dataManifest.dataVersion,currentData,'data generation declared in its manifest');
if(dataManifest!==manifest){const chain=dataManifest.chain||[dataManifest.previousDataVersion];assert.equal(chain[0],manifest.dataVersion,'chained to C4');assert.equal(chain.at(-1),dataManifest.previousDataVersion,'chain ends in the previous generation');assert.equal(new Set([...chain,currentData]).size,chain.length+1,'no generation repeated');assert.match(dataManifest.sources?.aforo?.sha256||'',/^[a-f0-9]{64}$/);assert.equal(Object.keys(dataManifest.files).length,7);}
for(const [file,h]of Object.entries(dataManifest.files)){
 const p='modules/produccion/data/'+file;assert.equal(sha(fs.readFileSync(p)),h,p);
 if(dataManifest===manifest)assert.equal(git('rev-parse',base+':'+p),git('hash-object',p),p+' byte-identical to published main');
}
assert.equal(JSON.parse(fs.readFileSync('modules/produccion/data/version.json')).publishedAt,null);
// Later visual releases may recolor CSS and PWA chrome; never change the actual sources.
const previousManifest=JSON.parse(git('show',base+':manifest.webmanifest'));
const currentManifest=JSON.parse(fs.readFileSync('manifest.webmanifest','utf8'));
for(const key of ['id','name','short_name','start_url','scope','display','icons'])
 assert.deepEqual(currentManifest[key],previousManifest[key],'PWA identity unchanged: '+key);
assert.equal(git('diff',base,'--','shared/geo/data','shared/geo/geo-data.js',
 'shared/geo/geo-map.js','modules/tch/js','modules/tch/data','modules/tch/assets',
 'modules/tch/version.json'),'','GIS/TCH datasets and engines remain unchanged');
const allowed=new Set(['.github/workflows/casur-release-gate.yml','app.js','core/updates/pwa-update.js','core/updates/context-store.js','core/module-registry/registry.js','core/versions/versions.js','core/versions/runtime-assets.json','index.html','sw.js','modules/produccion/index.html','modules/produccion/js/official-data-updates.js','modules/produccion/package.json','modules/produccion/VERSION.txt','modules/produccion/README_GITHUB.md','modules/produccion/tests/geo-integration.test.mjs','tests/app-version.test.mjs','tests/preview-release.test.mjs','tests/context-store.test.mjs','tools/check-context-hotfix.mjs','tools/qa-context-hotfix.cjs','tools/qa-c2-updates.cjs','docs/HOTFIX_CONTEXTO_PWA.md']);
const changed=[...git('diff','--name-only',base).split('\n'),...git('ls-files','--others','--exclude-standard').split('\n')].filter(Boolean);
if(originalHotfix) assert.deepEqual(changed.filter(p=>!allowed.has(p)),[],'Only focused hotfix files');
assert.ok(!changed.some(p=>/\.(zip|xlsx?|enc|pem|key|bak)$|(^|\/)(profiles?|snapshots?|node_modules|recovery-private)(\/|$)/i.test(p)),'No QA/private artifacts');
if(originalHotfix) assert.equal(Object.keys(JSON.parse(fs.readFileSync('core/versions/runtime-assets.json')).assets).length,167);
execFileSync(process.execPath,['--test','tests/context-store.test.mjs'],{stdio:'inherit'});
for(const script of ['tools/sync-versions.mjs','tools/runtime-assets.mjs','tools/production-integrity.mjs'])execFileSync(process.execPath,[script],{stdio:'inherit'});
if(process.argv.includes('--for-push')){assert.ok(git('log','-1','--format=%s').startsWith('[CF-Pages-Skip]'));assert.equal(git('status','--porcelain'),'');}
console.log(`CONTEXT_CONTINUITY_PASS: App ${APP_VERSION}, Producción ${MODULE_VERSIONS.produccion}, seven official SHA ${dataManifest===manifest?'unchanged':'verified for '+currentData}; original hotfix scope ${originalHotfix ? 'applied' : 'historical only'}`);
