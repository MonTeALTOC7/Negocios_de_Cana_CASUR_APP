const {chromium}=require('playwright');const V='http://127.0.0.1:4590/modules/visitas/';
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844}});let feed=[],gets=0,puts=[];
await ctx.route(/^https:\/\/visitas\.test\//,async r=>{const u=new URL(r.request().url()),m=r.request().method();
 if(u.pathname==='/auth/login')return r.fulfill({json:{token:'t',refreshToken:'r',expiresAt:'2030-01-01T00:00:00.000Z',environment:'pruebas',user:{id:'u',name:'QA',role:'tecnico'}}});
 if(u.pathname==='/v1/changes'&&m==='GET'){const s=+u.searchParams.get('since')||0;return r.fulfill({json:{changes:feed.filter(c=>c.seq>s),cursor:Math.max(s,...feed.map(c=>c.seq)),hasMore:false}});}
 if(u.pathname==='/v1/changes'){const x=JSON.parse(r.request().postData());return r.fulfill({json:{results:x.changes.map(c=>({store:c.store,id:c.id,status:'ok',remoteRev:c.rev}))}});}
 if(u.pathname.startsWith('/v1/blobs/')){if(m==='GET')gets++;if(m==='PUT')puts.push(u.pathname);return r.fulfill({status:m==='HEAD'?200:404,body:''});}
 return r.fulfill({json:{}});});
const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)));await p.goto(V);await p.waitForFunction(()=>window.CASUR_VISITAS_READY===true,null,{timeout:120000});
const prep=await p.evaluate(async()=>{const imp=f=>import(new URL('js/'+f,location.href).href);const P=await imp('photos.js'),s=await imp('store.js'),M=await imp('model.js'),Y=await imp('sync.js');await Y.login('https://visitas.test','q','x');
 const mk=async(c,id)=>{const k=document.createElement('canvas');k.width=k.height=400;const g=k.getContext('2d');g.fillStyle=c;g.fillRect(0,0,400,400);const bl=await new Promise(r=>k.toBlob(r,'image/jpeg'));const x=await M.contextFor('993','993|21');const {record}=await P.createPhotoRecord(new File([bl],id+'.jpg',{type:'image/jpeg'}),{source:'gallery',producer:x.producer,lotKey:'993|21',record:x.record});return record};
 const a=await mk('#234','a'),c=await mk('#743','c');const sh='b'.repeat(64);
 // A) forma propuesta: misma forma local y remota (sha256 = copia nube, originalSha256 = original)
 const A={...a,originalSha256:a.sha256,sha256:sh};await s.put('photos',A);
 // B) forma desaconsejada: local guarda sha256 = original y el servidor devuelve otro
 await s.put('photos',c);await Y.syncNow();const strip=({blob,thumb,...r})=>r;return {A:strip(A),B:{...strip(c),originalSha256:c.sha256,sha256:sh},idA:a.id,idB:c.id};});
const T='2026-12-20T15:00:00.000Z';
feed=[{store:'photos',id:prep.idA,rev:5,seq:11,data:{...prep.A,rev:5}},{store:'photos',id:prep.idB,rev:5,seq:12,data:{...prep.B,rev:5}},
 {store:'photos',id:'foto-solo-local',rev:1,seq:13,data:{id:'foto-solo-local',rev:1,cloudPolicy:'local',originalSha256:'c'.repeat(64),type:'image/jpeg',size:1000,name:'x.jpg',caption:'Solo local en otro teléfono',takenAt:T,addedAt:T,updatedAt:T,location:{source:'none'},producer:{code:'993',name:'Pansaco',zone:'5-Productores'}}}];
gets=0;const res=await p.evaluate(async pr=>{const s=await import(new URL('js/store.js',location.href).href),Y=await import(new URL('js/sync.js',location.href).href);await Y.syncNow();const a=await s.get('photos',pr.idA),b=await s.get('photos',pr.idB),c=await s.get('photos','foto-solo-local');return {A_conservaOriginal:!!a.blob,B_conservaOriginal:!!b.blob,soloLocalRecibida:!!c}},prep);
const g1=gets;await p.evaluate(async()=>{const Y=await import(new URL('js/sync.js',location.href).href);await Y.syncNow()});res.descargasTotal=[g1,gets-g1];
for(const h of ['#/evidencia/foto-solo-local','#/evidencias','#/gestion?k=todos','#/productor/993','#/datos']){await p.evaluate(x=>{location.hash=x},h);await p.waitForTimeout(1200);(res.pantallas??={})[h]=await p.evaluate(()=>document.querySelector('.vc-card--error')?'ERROR':'abre');}
res.errs=errs;console.log(JSON.stringify(res,null,1));await b.close()})();
