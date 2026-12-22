const {chromium}=require('playwright');const S=process.argv[2];const V='http://127.0.0.1:4590/modules/visitas/';
const R={};const rec=(k,v)=>{R[k]=v;console.log('\n##',k,'\n',JSON.stringify(v,null,1));};
const ready=p=>p.waitForFunction(()=>window.CASUR_VISITAS_READY===true,null,{timeout:120000});
const step=async(n,f)=>{try{await f()}catch(e){rec(n+' ERROR',e.message.split('\n').slice(0,4).join(' | '))}};
(async()=>{
 const b=await chromium.launch();
 const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,permissions:['geolocation'],geolocation:{latitude:0,longitude:0,accuracy:8}});
 let blobMode='404',feed=[],posts=[],gets=0;
 await ctx.route(/^https:\/\/visitas\.test\//,async r=>{const u=new URL(r.request().url()),m=r.request().method();
  if(u.pathname==='/auth/login')return r.fulfill({json:{token:'t',refreshToken:'r',expiresAt:'2030-01-01T00:00:00.000Z',environment:'pruebas',user:{id:'u-qa',name:'QA',role:'tecnico'}}});
  if(u.pathname==='/v1/changes'&&m==='GET'){const s=+u.searchParams.get('since')||0;return r.fulfill({json:{changes:s?[]:feed,cursor:feed.length||s,hasMore:false}});}
  if(u.pathname==='/v1/changes'){const x=JSON.parse(r.request().postData());posts.push(...x.changes);return r.fulfill({json:{results:x.changes.map(c=>({store:c.store,id:c.id,status:'ok',remoteRev:c.rev}))}});}
  if(u.pathname.startsWith('/v1/blobs/')){ if(m==='GET'){gets++;return r.fulfill({status:404,json:{}});} if(m==='HEAD')return r.fulfill({status:404,body:''}); if(m==='PUT')return r.fulfill({status:507,json:{error:'x'}});}
  return r.fulfill({json:{}});});
 const p=await ctx.newPage();p.setDefaultTimeout(30000);const errs=[];p.on('pageerror',e=>errs.push(String(e)));
 await p.goto(V);await ready(p);
 const go=async(h,ms=1200)=>{await p.evaluate(x=>{location.hash=x},h);await p.waitForTimeout(ms)};
 // lugares
 const places=await p.evaluate(async()=>{const imp=f=>import(new URL('js/'+f,location.href).href);const G=await imp('geo.js'),MA=await imp('maestro.js'),M=await imp('model.js'),s=await imp('store.js');
  const {byLotCode}=await MA.maestro();const lots=await G.allLotFeatures();await s.setSetting('author','Usuario de prueba');
  const a=lots.find(f=>f.properties.lotId==='99321');const c=lots.map(f=>({f,r:byLotCode.get(f.properties.lotId)})).filter(x=>x.r&&x.r.identity.farmCode!=='993'&&x.f.properties.zone==='5-Productores'&&(x.f.bbox[2]-x.f.bbox[0])>0.004)[0];
  await M.setManualTarget('993','993|21');const t=await s.getSetting('target');await s.setSetting('target',{...t,at:'2026-10-01T15:00:00.000Z'});
  return {other:{farm:c.r.identity.farmCode,key:c.r.key,anchor:c.f.properties.anchor}};});
 await step('R1',async()=>{
  await ctx.setGeolocation({latitude:places.other.anchor[1],longitude:places.other.anchor[0],accuracy:6});
  await p.reload();await ready(p);
  for(let i=0;i<8;i++){await ctx.setGeolocation({latitude:places.other.anchor[1]+i*1e-7,longitude:places.other.anchor[0],accuracy:6});await p.waitForTimeout(700);}
  await go('#/registrar',1500);await p.screenshot({path:S+'/shots/hoy-registrar-destino-viejo.png'});
  const o=await p.evaluate(async()=>{const imp=f=>import(new URL('js/'+f,location.href).href);const G=await imp('geo.js'),M=await imp('model.js');const t=await M.resolveTarget();return {gps:G.gps.state,detected:G.gps.detected?.lotId,targetFarm:t.farmCode,targetLot:t.lotKey,source:t.source,discrepancy:t.discrepancy}});
  await p.locator('[data-cat]').first().click();await p.waitForTimeout(1500);
  const f=await p.evaluate(async()=>{const s=await import(new URL('js/store.js',location.href).href);const a=await s.all('findings');const x=a[a.length-1];return {n:a.length,farm:x.producer?.code,lot:x.lotKey,gps:x.gps&&{lat:x.gps.lat,lon:x.gps.lon}}});
  rec('R1 destino guardado hace 82 días vs GPS en otra hacienda',{gpsEn:places.other,resuelto:o,hallazgoCreado:f});
 });
 await step('R2',async()=>{
  const n=async()=>p.evaluate(async()=>{const s=await import(new URL('js/store.js',location.href).href);const f=await s.all('followups');return {findings:(await s.all('findings')).length,visits:(await s.all('visits')).length,rec:f.filter(x=>x.kind==='recomendacion').length,at:f.filter(x=>x.kind==='atencion').length,com:f.filter(x=>x.kind==='compromiso').length,sol:f.filter(x=>x.kind==='solicitud').length}});
  const dbl=async sel=>{const l=p.locator(sel).first();await l.scrollIntoViewIfNeeded();const bb=await l.boundingBox();const x=bb.x+bb.width/2,y=bb.y+bb.height/2;await p.mouse.click(x,y);await p.waitForTimeout(40);await p.mouse.click(x,y);await p.waitForTimeout(1800);};
  const out={};let a,z;
  a=await n();await p.locator('[data-rec]').fill('Control de malezas en la cabecera');await dbl('[data-add-rec]');z=await n();out.recomendacion=z.rec-a.rec;
  await p.screenshot({path:S+'/shots/hoy-recomendacion-duplicada.png'});
  await go('#/registrar');a=await n();await dbl('[data-cat]');z=await n();out.hallazgo=z.findings-a.findings;
  await go('#/atencion/nueva?finca=993',1500);if(await p.locator('.vc-sheet').count()){out.nota='hoja de destino';}
  await p.locator('[data-text]').first().fill('Consulta por fertilización');a=await n();await dbl('[data-save]');z=await n();out.atencion=z.at-a.at;
  await go('#/nueva?finca=993&suerte='+encodeURIComponent('993|21'),1500);a=await n();await dbl('[data-create]');z=await n();out.visita=z.visits-a.visits;
  await p.evaluate(()=>0);await go('#/seguimiento/nuevo?tipo=compromiso&finca=993',1500);const has=await p.locator('[data-save]').count();
  if(has){const t=p.locator('textarea').first();await t.fill('Limpiar drenajes');a=await n();await dbl('[data-save]');z=await n();out.compromiso=z.com-a.com;}else out.compromiso='sin formulario ('+await p.evaluate(()=>location.hash)+')';
  rec('R2 registros creados con dos toques a 40 ms (esperado 1)',out);
 });
 await step('R3',async()=>{
  await go('#/inicio');await go('#/registrar',1500);const h0=await p.evaluate(()=>[location.hash,history.length]);
  await p.locator('[data-change]').first().click();await p.waitForTimeout(500);const open=await p.locator('.vc-sheet').count(),h1=await p.evaluate(()=>[location.hash,history.length]);
  await p.goBack();await p.waitForTimeout(1200);
  rec('R3 Atrás con una hoja abierta',{antes:h0,conHoja:h1,hojasAbiertas:open,trasAtras:await p.evaluate(()=>location.hash),hojasTrasAtras:await p.locator('.vc-sheet').count()});
  await p.screenshot({path:S+'/shots/hoy-atras-hoja.png'});
  await p.keyboard.press('Escape');
 });
 await p.reload();await ready(p);
 await step('R4',async()=>{
  const o={};
  await go('#/productores',1500);await p.locator('input[data-q]').fill('san');await p.waitForTimeout(500);await p.evaluate(()=>scrollTo(0,900));await p.waitForTimeout(200);
  o.prodAntes=await p.evaluate(()=>({q:document.querySelector('[data-q]').value,filas:document.querySelectorAll('[data-prod-row]').length,y:scrollY}));
  const code=await p.locator('[data-prod-row]').nth(3).getAttribute('data-prod-row');await go('#/productor/'+code,1500);await p.goBack();await p.waitForTimeout(1500);
  o.prodDespues=await p.evaluate(()=>({q:document.querySelector('[data-q]').value,filas:document.querySelectorAll('[data-prod-row]').length,y:scrollY}));
  await go('#/atencion/nueva?finca=993',1500);await p.locator('[data-text]').first().fill('Texto largo escrito en campo');await p.goBack();await p.waitForTimeout(1000);const dlg=await p.locator('.vc-sheet,[role=dialog],dialog[open]').count();await p.goForward();await p.waitForTimeout(1500);
  o.atencion={avisoAlSalir:dlg,textoAlVolver:await p.locator('[data-text]').first().inputValue()};
  rec('R4 contexto al volver',o);
 });
 await step('R4map',async()=>{
  await go('#/mapa?suerte='+encodeURIComponent('993|21')+'&finca=993',4000);
  const tr=()=>p.evaluate(()=>({sel:document.querySelector('[data-card] h2')?.innerText||null,card:!document.querySelector('[data-card]')?.hidden,tiles:[...document.querySelectorAll('.leaflet-tile')].map(t=>t.src).filter(Boolean).slice(0,1),head:document.querySelector('[data-map-head]')?.innerText,labels:[...document.querySelectorAll('.vc-maplabel')].map(x=>x.innerText.trim()).slice(0,5)}));
  await p.locator('[data-q]').fill('pansaco 5');await p.waitForTimeout(400);await p.locator('[data-goto-lot]').first().click();await p.waitForTimeout(1500);
  const a=await tr();await p.locator('[data-card] a[href*="suerte/"]').first().click();await p.waitForTimeout(1500);await p.goBack();await p.waitForTimeout(4000);
  rec('R4b mapa al volver',{antes:a,despues:await tr()});
 });
 await step('R5',async()=>{
  const T='2026-12-20T15:00:00.000Z';feed=[{store:'photos',id:'foto-remota-1',rev:1,seq:1,data:{id:'foto-remota-1',rev:1,sha256:'a'.repeat(64),type:'image/jpeg',size:1000,name:'x.jpg',takenAt:T,addedAt:T,updatedAt:T,location:{source:'none'},producer:{code:'993',name:'Pansaco',zone:'5-Productores'}}}];
  await p.evaluate(async()=>{const Y=await import(new URL('js/sync.js',location.href).href);await Y.login('https://visitas.test','qa','x');});
  const per=[];for(let i=0;i<4;i++){const g=gets;await p.evaluate(async()=>{const Y=await import(new URL('js/sync.js',location.href).href);await Y.syncNow()});await p.waitForTimeout(500);per.push(gets-g);}
  rec('R5 descargas pedidas por ciclo para una ficha sin archivo en la nube (404)',per);
 });
 await step('R6',async()=>{
  const id=await p.evaluate(async()=>{const imp=f=>import(new URL('js/'+f,location.href).href);const P=await imp('photos.js'),s=await imp('store.js'),M=await imp('model.js');
   const c=document.createElement('canvas');c.width=4000;c.height=3000;const g=c.getContext('2d');const gr=g.createLinearGradient(0,0,4000,3000);gr.addColorStop(0,'#7fb3d5');gr.addColorStop(.45,'#4d7c3a');gr.addColorStop(1,'#8a6b3d');g.fillStyle=gr;g.fillRect(0,0,4000,3000);for(let i=0;i<9000;i++){g.strokeStyle=`hsl(${80+Math.random()*50},50%,${20+Math.random()*45}%)`;g.lineWidth=2+Math.random()*6;const x=Math.random()*4000,y=900+Math.random()*2100;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+Math.random()*160-80,y-200,x+Math.random()*300-150,y-Math.random()*420);g.stroke();}
   const bl=await new Promise(r=>c.toBlob(r,'image/jpeg',.95));const ctx=await M.contextFor('993','993|21');
   const {record}=await P.createPhotoRecord(new File([bl],'IMG_0001.jpg',{type:'image/jpeg'}),{source:'gallery',producer:ctx.producer,lotKey:'993|21',record:ctx.record});await s.put('photos',{...record,category:'malezas',caption:'Foto sintética'});return record.id;});
  await go('#/evidencia/'+id,2000);await p.selectOption('[data-category]','');await p.waitForTimeout(800);
  const o=await p.evaluate(async id=>{const imp=f=>import(new URL('js/'+f,location.href).href);const s=await imp('store.js'),L=await imp('labels.js');const x=await s.get('photos',id);const r=await L.labeledPhoto({photo:x});const bl=r.blob||r;const bm=await createImageBitmap(bl);return {categoriaTrasQuitar:x.category,original:{bytes:x.size,sha:x.sha256===undefined?null:'ok',dim:'4000x3000'},etiquetada:{bytes:bl.size,tipo:bl.type,dim:bm.width+'x'+bm.height}}},id);
  await p.screenshot({path:S+'/shots/hoy-evidencia.png',fullPage:true});
  await p.waitForTimeout(500);posts.length=0;await p.evaluate(async()=>{const Y=await import(new URL('js/sync.js',location.href).href);await Y.syncNow()});await p.waitForTimeout(800);
  o.sync=await p.evaluate(async id=>{const s=await import(new URL('js/store.js',location.href).href);const q=await s.get('outbox','photos:'+id);return q&&{status:q.status,error:q.error}},id);o.fichaEnviada=posts.some(c=>c.store==='photos'&&c.id===id);
  rec('R6 categoría, etiqueta y cuota agotada',o);
 });
 await step('R7',async()=>{
  const o=await p.evaluate(async()=>{const imp=f=>import(new URL('js/'+f,location.href).href);const s=await imp('store.js'),M=await imp('model.js');const f=(await s.all('followups'))[0],ph=(await s.all('photos')).find(x=>x.id!=='foto-remota-1');const at=new Date().toISOString();
   await s.put('followups',{...f,deletedAt:at,rev:f.rev+1});await s.put('photos',{...ph,deletedAt:at,rev:(ph.rev||1)+1});const e=await M.everything();return {seguimientoBorradoVisible:e.followups.some(x=>x.id===f.id),fotoBorradaVisible:e.photos.some(x=>x.id===ph.id)}});
  rec('R7 el cliente 1.10.0 ante borrados de seguimientos/fotos hechos por una versión futura',o);
 });
 await step('R8',async()=>{
  const o=await p.evaluate(async()=>{const res=[];const mk=(w,h,noise)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');const id=g.createImageData(w,h),d=id.data;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;const n=(Math.random()-.5)*noise;const v=110+60*Math.sin(x/9)*Math.cos(y/13);d[i]=v*.8+n;d[i+1]=v+n;d[i+2]=v*.5+n;d[i+3]=255;}g.putImageData(id,0,0);return c;};
   for(const [w,h,n] of [[4000,3000,30],[4000,3000,255],[8000,6000,60]]){const src=mk(w,h,n);const orig=await new Promise(r=>src.toBlob(r,'image/jpeg',.95));let side=2560,q=.85,tries=[],bl;const t=performance.now();const bm=await createImageBitmap(orig);
     while(true){const k=Math.min(1,side/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(bm,0,0,c.width,c.height);bl=await new Promise(r=>c.toBlob(r,'image/jpeg',q));tries.push([c.width+'x'+c.height,q,bl.size]);if(bl.size<=2000000)break;if(q>.7)q=+(q-.05).toFixed(2);else{side=Math.round(side*.85);q=.8;}if(side<1280)break;}
     res.push({original:[w+'x'+h,orig.size],intentos:tries,ms:Math.round(performance.now()-t)});}return res;});
  rec('R8 factibilidad copia ≤ 2.000.000 B (ruido sintético, peor caso)',o);
 });
 rec('errores de página',errs);
 require('fs').writeFileSync(S+'/repro.json',JSON.stringify(R,null,1));await b.close();
})();
