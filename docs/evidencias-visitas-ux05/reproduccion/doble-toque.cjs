const {chromium}=require('playwright');const V='http://127.0.0.1:4590/modules/visitas/';
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const p=await ctx.newPage();p.setDefaultTimeout(20000);
const ready=()=>p.waitForFunction(()=>window.CASUR_VISITAS_READY===true,null,{timeout:120000});await p.goto(V);await ready();
await p.evaluate(async()=>{const M=await import(new URL('js/model.js',location.href).href);await M.setManualTarget('993','993|21')});
const n=()=>p.evaluate(async()=>{const s=await import(new URL('js/store.js',location.href).href);const f=await s.all('followups');const k=x=>f.filter(y=>y.kind===x).length;return {hallazgo:(await s.all('findings')).length,visita:(await s.all('visits')).length,recomendacion:k('recomendacion'),atencion:k('atencion'),compromiso:k('compromiso'),solicitud:k('solicitud')}});
const go=async h=>{await p.evaluate(x=>{location.hash=x},'#/inicio');await p.waitForTimeout(600);await p.evaluate(x=>{location.hash=x},h);await p.waitForTimeout(1500)};
const out={};
for(const gap of [0,30,80,150,300]){
 const dbl=async(sel)=>{await p.evaluate(async([sel,gap])=>{const e=document.querySelector(sel);if(!e)throw Error('no '+sel);const r=e.getBoundingClientRect();e.click();await new Promise(r=>setTimeout(r,gap));const e2=document.querySelector(sel);(e2&&e2.isConnected&&!e2.closest('[hidden]')?e2:document.body).click();},[sel,gap]);await p.waitForTimeout(1800)};
 const run=async(k,setup,sel)=>{try{await setup();const a=await n();await dbl(sel);const z=await n();(out[k]??={})[gap+'ms']=z[k]-a[k];}catch(e){(out[k]??={})[gap+'ms']='ERR '+e.message.split('\n')[0].slice(0,100)}};
 await run('hallazgo',()=>go('#/registrar'),'[data-cat]');
 await run('recomendacion',async()=>{await p.waitForSelector('[data-rec]');await p.fill('[data-rec]','Texto '+gap)},'[data-add-rec]');
 await run('visita',()=>go('#/nueva?finca=993&suerte='+encodeURIComponent('993|21')),'[data-create]');
 await run('atencion',async()=>{await go('#/atencion/nueva?finca=993');await p.fill('[data-text]','Consulta '+gap)},'[data-save]');
 await run('compromiso',async()=>{await go('#/seguimiento/nuevo?tipo=compromiso&finca=993');await p.fill('textarea','Compromiso '+gap)},'[data-save]');
}
console.log(JSON.stringify(out,null,1));await b.close()})();
