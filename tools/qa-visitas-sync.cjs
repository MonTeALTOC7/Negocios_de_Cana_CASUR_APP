// QA del cliente de sincronización de Visitas contra el servidor de DESARROLLO (tools/visitas-sync-dev-server.mjs).
// Valida el cliente: cola persistente, idempotencia, fotos (original verificado antes de marcar «Sincronizado»),
// reintentos tras error de red y carga interrumpida, offline, segundo dispositivo, conflicto y control de acceso.
// NO prueba un backend operativo de CASUR (no existe uno autorizado todavía): ver docs/VISITAS_SINCRONIZACION.md.
// Uso: node tools/qa-visitas-sync.cjs BASE_URL OUT_DIR
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), crypto = require('crypto'), {spawn} = require('child_process');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-sync.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', SERVER = 'http://127.0.0.1:4610', results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});
const db = (p, fn, arg) => p.evaluate(async ([src, a]) => { const s = await import(new URL('js/store.js', location.href).href); return (0, eval)(src)(s, a); }, [fn.toString(), arg]);
const sync = (p, fn, arg) => p.evaluate(async ([src, a]) => { const s = await import(new URL('js/sync.js', location.href).href); return (0, eval)(src)(s, a); }, [fn.toString(), arg]);
const srv = async (pathname, body) => (await fetch(SERVER + pathname, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {})).json();
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

(async () => {
  const server = spawn('node', [path.join(__dirname, 'visitas-sync-dev-server.mjs'), '--port', '4610'], {stdio: 'pipe'});
  await new Promise((r, no) => { let dicho = ''; server.stderr.on('data', d => { dicho += d; }); server.stdout.once('data', r);   // sin esto, si el servidor no arranca la prueba termina en silencio con código 0
    server.once('error', no); server.once('exit', c => no(Error(`el servidor de desarrollo no arrancó (código ${c}): ${/Error: .*/.exec(dicho)?.[0] || dicho.trim().slice(0, 200)}`))); });
  const browser = await chromium.launch(), errors = [];
  const device = async () => { const ctx = await browser.newContext({viewport: {width: 412, height: 900}}); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); return {ctx, p}; };
  const jpg = Buffer.from(await (await browser.newPage()).evaluate(async () => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#3E7B4F'; g.fillRect(0, 0, 320, 240); g.fillStyle = '#fff'; g.fillText('Sync QA ' + Math.random(), 20, 120); return [...new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg'))).arrayBuffer())]; }));
  const jpg2 = Buffer.concat([jpg, Buffer.from([0])]);
  const login = async (p, user, pass) => {
    await p.goto(V + '#/datos'); await ready(p);
    await p.locator('[data-sync-card] details').evaluate(d => { d.open = true; });
    await p.fill('[data-sync-endpoint]', SERVER); await p.fill('[data-sync-user]', user); await p.fill('[data-sync-pass]', pass); await p.click('[data-sync-login]');
    await p.waitForFunction(() => /Sesión de/.test(document.querySelector('[data-sync-card]')?.innerText || ''), null, {timeout: 20000});
  };
  const A = await device(), B = await device(), C = await device();
  let findingId, photoId;
  await check('Sin servidor configurado: estado «Guardado localmente», nada se envía', async () => {
    await A.p.goto(V + '#/datos'); await ready(A.p);
    assert.match(await A.p.locator('[data-sync-card]').innerText(), /No configurada[\s\S]*Guardado localmente/);
    assert.equal((await sync(A.p, s => s.syncNow())).status, 'local');
  });
  await check('Credenciales incorrectas rechazadas; inicio de sesión individual del técnico', async () => {
    await A.p.locator('[data-sync-card] details').evaluate(d => { d.open = true; });
    await A.p.fill('[data-sync-endpoint]', SERVER); await A.p.fill('[data-sync-user]', 'tecnico.a'); await A.p.fill('[data-sync-pass]', 'mala'); await A.p.click('[data-sync-login]');
    await A.p.waitForFunction(() => /incorrectos/.test(document.querySelector('#toast')?.innerText || ''), null, {timeout: 10000});
    await login(A.p, 'tecnico.a', 'prueba-a');
    const cfg = await db(A.p, s => s.getSetting('sync')); assert.ok(cfg.token && !JSON.stringify(cfg).includes('prueba-a'), 'la contraseña no se guarda');
  });
  await check('Hallazgo de campo con foto: se sincroniza; la foto solo queda «Sincronizado» con el original confirmado', async () => {
    await A.p.evaluate(async () => (await import(new URL('js/model.js', location.href).href)).setManualTarget('993', '993|21'));
    await A.p.goto(V + '#/registrar?accion=hallazgo'); await ready(A.p); await A.p.click('[data-cat="plagas"]'); await A.p.waitForSelector('[data-f="observation"]');
    findingId = decodeURIComponent(A.p.url().split('hallazgo=')[1]);
    await A.p.fill('[data-f="observation"]', 'Barrenador en la suerte 21 (QA sync).'); await A.p.waitForTimeout(900);
    await A.p.setInputFiles('[data-gal] [data-gallery]', {name: 'sync.jpg', mimeType: 'image/jpeg', buffer: jpg}); await A.p.waitForTimeout(1500);
    photoId = (await db(A.p, (s, id) => s.byIndex('photos', 'findingId', id), findingId))[0].id;
    assert.equal(await sync(A.p, (s, id) => s.statusOf('findings', id), findingId), 'pendiente');
    const r = await sync(A.p, s => s.syncNow()); assert.equal(r.status, 'done', JSON.stringify(r));
    const st = await srv('/__dev/state'); assert.ok(st.records.some(x => x.id === findingId)); assert.ok(st.records.some(x => x.id === photoId)); assert.ok(st.blobs.includes(sha(jpg)), 'original en el servidor');
    assert.equal(await sync(A.p, (s, id) => s.statusOf('findings', id), findingId), 'sincronizado'); assert.equal(await sync(A.p, (s, id) => s.statusOf('photos', id), photoId), 'sincronizado');
    await A.p.goto(V + '#/hallazgo/' + findingId); await ready(A.p); await A.p.waitForFunction(() => /Sincronizado/.test(document.querySelector('[data-sync]')?.innerText || ''));
    await A.p.screenshot({path: path.join(out, 'sync-hallazgo-sincronizado.png'), fullPage: true});
  });
  await check('Idempotencia: reenviar los mismos cambios no duplica registros', async () => {
    const before = await srv('/__dev/state');
    await db(A.p, async s => { const all = await s.all('syncState'); await s.putMany(all.map(x => ['syncState', {...x, status: 'pendiente'}]), {fromSync: true}); });
    await sync(A.p, s => s.enqueueAll()); await sync(A.p, s => s.syncNow()); await sync(A.p, s => s.syncNow());
    const after = await srv('/__dev/state'); assert.equal(after.records.length, before.records.length); assert.equal(after.log.length, before.log.length, 'ningún cambio duplicado');
  });
  await check('Sin conexión: el registro queda «Pendiente» y se envía solo al recuperar la conexión', async () => {
    await A.ctx.setOffline(true);
    await A.p.evaluate(async () => (await import(new URL('js/model.js', location.href).href)).quickFinding('malezas'));
    const f = await db(A.p, s => s.all('findings').then(l => l.find(x => x.category === 'malezas')));
    assert.equal(await sync(A.p, (s, id) => s.statusOf('findings', id), f.id), 'pendiente');
    assert.equal((await sync(A.p, s => s.syncNow())).status, 'offline');
    await A.ctx.setOffline(false); await A.p.evaluate(() => dispatchEvent(new Event('online')));
    // Espera real (waitForFunction no espera promesas: una promesa siempre es «verdadera»).
    for (let t0 = Date.now(); await sync(A.p, (s, id) => s.statusOf('findings', id), f.id) !== 'sincronizado';) { if (Date.now() - t0 > 20000) throw Error('No se sincronizó al recuperar la conexión'); await A.p.waitForTimeout(400); }
  });
  await check('Error de red del servidor y carga de foto interrumpida: reintento sin perder ni duplicar', async () => {
    await srv('/__dev/fault', {changes: 1, blobPuts: 1});
    await A.p.goto(V + '#/hallazgo/' + findingId); await ready(A.p);
    await A.p.setInputFiles('[data-gal] [data-gallery]', {name: 'sync2.jpg', mimeType: 'image/jpeg', buffer: jpg2}); await A.p.waitForTimeout(1500);
    const p2 = (await db(A.p, (s, id) => s.byIndex('photos', 'findingId', id), findingId)).find(x => x.originalName === 'sync2.jpg');
    const r1 = await sync(A.p, s => s.syncNow());
    assert.notEqual(await sync(A.p, (s, id) => s.statusOf('photos', id), p2.id), 'sincronizado', 'sin original confirmado no se marca sincronizado');
    assert.ok(!(await srv('/__dev/state')).blobs.includes(sha(jpg2)));
    for (let i = 0; i < 4 && await sync(A.p, (s, id) => s.statusOf('photos', id), p2.id) !== 'sincronizado'; i++) {
      await db(A.p, async s => { const o = await s.all('outbox'); await s.putMany(o.map(x => ['outbox', {...x, nextAt: 0}]), {fromSync: true}); });   // QA: sin esperar la espera creciente
      await sync(A.p, s => s.syncNow());
    }
    assert.equal(await sync(A.p, (s, id) => s.statusOf('photos', id), p2.id), 'sincronizado', JSON.stringify(r1));
    assert.ok((await srv('/__dev/state')).blobs.includes(sha(jpg2)));
  });
  await check('Segundo dispositivo del mismo técnico: recupera hallazgos y fotos (original verificado por SHA-256)', async () => {
    await login(B.p, 'tecnico.a', 'prueba-a'); await sync(B.p, s => s.syncNow());
    const f = await db(B.p, (s, id) => s.get('findings', id), findingId); assert.ok(f, 'hallazgo recibido'); assert.equal(f.observation, 'Barrenador en la suerte 21 (QA sync).');
    const ph = await B.p.evaluate(async id => { const s = await import(new URL('js/store.js', location.href).href), p = await s.get('photos', id); return p && {blob: !!p.blob, size: p.blob?.size, sha: p.sha256}; }, photoId);
    assert.ok(ph?.blob && ph.size === jpg.length && ph.sha === sha(jpg), 'original descargado: ' + JSON.stringify(ph));
    await B.p.goto(V + '#/gestion?k=hallazgos&f=todos'); await ready(B.p); assert.match(await B.p.locator('[data-list]').innerText(), /Plagas[\s\S]*Pansaco/);
    await B.p.screenshot({path: path.join(out, 'sync-segundo-dispositivo.png'), fullPage: true});
  });
  await check('Conflicto: dos dispositivos editan el mismo hallazgo; se informa y el técnico decide', async () => {
    const edit = (p, text) => p.evaluate(async ([id, t]) => { const M = await import(new URL('js/model.js', location.href).href), s = await import(new URL('js/store.js', location.href).href); const f = await s.get('findings', id); await M.saveFinding({...f, observation: t}, f.rev); }, [findingId, text]);
    await edit(A.p, 'Versión del teléfono A'); await sync(A.p, s => s.syncNow());
    await edit(B.p, 'Versión del teléfono B'); const r = await sync(B.p, s => s.syncNow());
    assert.equal(r.report.conflicts, 1, JSON.stringify(r)); assert.equal(await sync(B.p, (s, id) => s.statusOf('findings', id), findingId), 'conflicto');
    await B.p.goto(V + '#/datos'); await ready(B.p); assert.match(await B.p.locator('[data-sync-card]').innerText(), /Conflicto/);
    await B.p.screenshot({path: path.join(out, 'sync-conflicto.png'), fullPage: true});
    await B.p.click('[data-resolve][data-choice="server"]'); await B.p.waitForTimeout(1500);
    assert.equal((await db(B.p, (s, id) => s.get('findings', id), findingId)).observation, 'Versión del teléfono A');
    assert.equal(await sync(B.p, (s, id) => s.statusOf('findings', id), findingId), 'sincronizado');
  });
  await check('Acceso: otro técnico no ve ni puede modificar registros ajenos; token inválido rechazado', async () => {
    await login(C.p, 'tecnico.b', 'prueba-b'); await sync(C.p, s => s.syncNow());
    assert.equal(await db(C.p, (s, id) => s.get('findings', id), findingId) ?? null, null, 'no recibe registros de otro técnico');
    const res = await fetch(SERVER + '/v1/changes', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + (await db(C.p, s => s.getSetting('sync'))).token}, body: JSON.stringify({changes: [{store: 'findings', id: findingId, rev: 99, baseRev: 1, data: {id: findingId}}]})});
    assert.equal((await res.json()).results[0].status, 'forbidden');
    assert.equal((await fetch(SERVER + '/v1/changes?since=0', {headers: {Authorization: 'Bearer falso'}})).status, 401);
    await db(C.p, async s => s.setSetting('sync', {...(await s.getSetting('sync')), token: 'vencido'}));
    const r = await sync(C.p, s => s.syncNow()); assert.equal(r.code, 'AUTH');
  });
  await check('Sin errores de página', async () => assert.deepEqual(errors, []));
  await browser.close(); server.kill();
  const pass = results.filter(r => r[0] === 'PASS').length;
  fs.writeFileSync(path.join(out, 'qa-visitas-sync.json'), JSON.stringify({base, server: 'servidor de DESARROLLO local (no operativo)', results}, null, 1));
  console.log(`${pass}/${results.length} ${pass === results.length ? 'PASS' : 'FAIL'}`); if (pass !== results.length) process.exitCode = 1;
})();
