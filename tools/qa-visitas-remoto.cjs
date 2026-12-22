// QA de punta a punta de la persistencia remota de Visitas 1.4 (SOLO DESARROLLO):
//   PWA real en Chromium (varios «dispositivos») → Worker real en workerd (Miniflare) con R2 local privado →
//   API Supabase emulada (Auth + RPC) → PostgreSQL 16 con la migración y la RLS reales.
// Cubre las 10 validaciones de la v1.4 más sesión, entorno, cambio de usuario y cierre seguro. Datos sintéticos.
// IMPORTANTE: pasar contra esta pila NO certifica la sincronización en producción (Supabase y Cloudflare reales).
// Uso: node tools/qa-visitas-remoto.cjs BASE_URL OUT_DIR   (BASE_URL = servidor local de la PWA, p. ej. http://127.0.0.1:4590/)
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-remoto.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});
const mod = (p, file, fn, arg) => p.evaluate(async ([f, src, a]) => { const s = await import(new URL('js/' + f, location.href).href); return (0, eval)(src)(s, a); }, [file, fn.toString(), arg]);
const db = (p, fn, arg) => mod(p, 'store.js', fn, arg), sync = (p, fn, arg) => mod(p, 'sync.js', fn, arg);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const unblock = p => db(p, async s => { const o = await s.all('outbox'); await s.putMany(o.map(x => ['outbox', {...x, nextAt: 0}]), {fromSync: true}); });   // QA: sin esperar la espera creciente
// Espera real de una condición asíncrona de la página (waitForFunction NO espera promesas: una promesa es «verdadera»).
const until = async (p, fn, arg, {timeout = 30000, what = 'condición'} = {}) => { const t0 = Date.now(); for (;;) { if (await p.evaluate(fn, arg)) return; if (Date.now() - t0 > timeout) throw Error('Tiempo agotado esperando ' + what); await new Promise(r => setTimeout(r, 400)); } };
const status = (p, store, id) => sync(p, (s, [st, i]) => s.statusOf(st, i), [store, id]);

(async () => {
  const {startStack} = await import(path.join(__dirname, '../infra/visitas/dev/stack.mjs'));
  const ENTORNO = process.env.QA_SCHEMA === 'produccion' ? 'produccion' : 'desarrollo';   // esquema y entorno del servidor operativo, reproducidos en aislamiento
  const S = await startStack({produccion: process.env.QA_SCHEMA === 'produccion', pgPort: 54337, apiPort: 54345, workerPort: 4625, ttl: 3600, origins: [new URL(base).origin]});
  const API = S.workerUrl, q = (sql, params) => S.db.db.query(sql, params).then(r => r.rows);
  const browser = await chromium.launch(), errors = [];
  try {
    const device = async () => { const ctx = await browser.newContext({viewport: {width: 412, height: 900}}); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); if (process.env.QA_DEBUG) p.on('response', async r => { if (r.url().startsWith(API)) console.log('  ·', r.request().method(), r.url().slice(API.length), r.status(), /changes$/.test(r.url()) && r.request().method() === 'POST' ? (await r.text().catch(() => '')).slice(0, 400) : ''); }); await p.goto(V + '#/inicio'); await ready(p); if (process.env.QA_DEBUG) { p.on('console', m => /^\[sync\]/.test(m.text()) && console.log('  ' + m.text().slice(0, 300))); p.on('framenavigated', f => f === p.mainFrame() && console.log('  nav', f.url().slice(-40))); await sync(p, s => { s.onSync(e => console.log('[sync] ' + JSON.stringify(e).slice(0, 250))); }); } return {ctx, p}; };
    const jpgOf = async text => Buffer.from(await (await browser.newPage()).evaluate(async t => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#3E7B4F'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.font = '28px sans-serif'; g.fillText(t, 30, 240); return [...new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer())]; }, text));
    const login = async (p, who, {expectOk = true} = {}) => {
      await p.goto(V + '#/datos'); await ready(p);
      await p.locator('[data-sync-card] details').first().evaluate(d => { d.open = true; });
      await p.fill('[data-sync-endpoint]', API); await p.fill('[data-sync-user]', S.users[who].email); await p.fill('[data-sync-pass]', S.users[who].password); await p.click('[data-sync-login]');
      if (expectOk) await p.waitForFunction(() => /Sesión de/.test(document.querySelector('[data-sync-card]')?.innerText || ''), null, {timeout: 30000});
    };
    const addPhoto = async (p, findingId, name, buffer) => {
      await p.goto(V + '#/hallazgo/' + findingId); await ready(p);
      await p.setInputFiles('[data-gal] [data-gallery]', {name, mimeType: 'image/jpeg', buffer});
      await until(p, ([id, n]) => import(new URL('js/store.js', location.href).href).then(s => s.byIndex('photos', 'findingId', id)).then(l => l.some(x => x.originalName === n)), [findingId, name], {what: 'la foto ' + name});
      return (await db(p, (s, [id, n]) => s.byIndex('photos', 'findingId', id).then(l => l.find(x => x.originalName === n)), [findingId, name])).id;
    };
    const jpg1 = await jpgOf('QA remoto 1 · ' + crypto.randomUUID()), jpg2 = await jpgOf('QA remoto 2 · ' + crypto.randomUUID());
    const A = await device(), B = await device(), C = await device();

    // El supervisor de prueba queda asignado a la zona real del productor 993 según el Maestro.
    const zone993 = await A.p.evaluate(async () => (await (await import(new URL('js/maestro.js', location.href).href)).maestro()).reader.farm?.('993')?.zone ?? null).catch(() => null);
    const farm993 = await A.p.evaluate(async () => { const M = await import(new URL('js/model.js', location.href).href); return (await M.contextFor('993')).producer; });
    await q(`update visitas.assignments set value = $1 where user_id = $2 and scope = 'zona'`, [farm993.zone || zone993, S.users.supervisor.id]);

    let findingId, photo1, photo2;
    await check('0 · Inicio de sesión individual contra el Worker; entorno DESARROLLO visible; la contraseña no se guarda', async () => {
      await login(A.p, 'tecnicoA');
      const cfg = await db(A.p, s => s.getSetting('sync'));
      assert.ok(cfg.token && cfg.refreshToken && cfg.user.id === S.users.tecnicoA.id); assert.equal(cfg.environment, ENTORNO);
      assert.ok(!JSON.stringify(cfg).includes(S.users.tecnicoA.password), 'la contraseña no se guarda');
      if (ENTORNO !== 'produccion') await A.p.waitForFunction(() => !document.querySelector('#envBadge').hidden && !document.querySelector('#syncChip').hidden);
      if (ENTORNO === 'produccion') assert.equal(await A.p.locator('#envBadge').isVisible(), false, 'en producción no hay franja'); else assert.match(await A.p.locator('#envBadge').innerText(), /desarrollo/i);
      await A.p.screenshot({path: path.join(out, 'remoto-sesion-desarrollo.png')});
    });
    await check('1 · Hallazgo independiente sin conexión: queda en el teléfono, sin crear visita, pendiente en el indicador', async () => {
      await A.p.evaluate(async () => (await import(new URL('js/model.js', location.href).href)).setManualTarget('993', '993|21'));
      await A.ctx.setOffline(true); await A.p.evaluate(() => dispatchEvent(new Event('offline')));
      const f = await A.p.evaluate(async () => (await import(new URL('js/model.js', location.href).href)).quickFinding('plagas'));
      findingId = f.id || f.finding?.id || (await db(A.p, s => s.all('findings')))[0].id;
      await db(A.p, async (s, id) => { const cur = await s.get('findings', id); await s.putChecked('findings', {...cur, observation: 'Barrenador (QA remoto, sin conexión).'}, cur.rev); }, findingId);
      assert.equal((await db(A.p, s => s.all('visits'))).length, 0, 'el registro rápido no crea visitas');
      assert.equal(await status(A.p, 'findings', findingId), 'pendiente');
      assert.equal((await sync(A.p, s => s.syncNow())).status, 'offline');
      await A.p.waitForFunction(() => document.querySelector('#syncChip')?.dataset.s === 'pendiente', null, {timeout: 5000});
    });
    await check('2 · Fotografía sin conexión: original con SHA-256 y etiqueta generada localmente', async () => {
      photo1 = await addPhoto(A.p, findingId, 'campo-1.jpg', jpg1);
      const ph = await db(A.p, (s, id) => s.get('photos', id).then(p => ({sha: p.sha256, size: p.blob.size, producer: p.producerCode})), photo1);
      assert.equal(ph.sha, sha(jpg1)); assert.equal(ph.size, jpg1.length); assert.equal(ph.producer, '993');
      const label = await A.p.evaluate(async id => { const L = await import(new URL('js/labels.js', location.href).href), s = await import(new URL('js/store.js', location.href).href); const photo = await s.get('photos', id), finding = await s.get('findings', photo.findingId); const b = await L.labeledPhoto({photo, finding, record: photo.record}); return b && {size: b.size, type: b.type}; }, photo1);
      assert.ok(label?.size > 10000 && /image/.test(label.type), 'etiqueta: ' + JSON.stringify(label));
      if (process.env.QA_DEBUG) console.log('  outbox t2', JSON.stringify(await db(A.p, async s => ({o: (await s.all('outbox')).map(x => [x.key, x.status, x.rev]), st: (await s.all('syncState')).map(x => [x.key, x.status])}))));
      const sum = await sync(A.p, s => s.summary()); assert.ok(sum.pendingRecords >= 1 && sum.pendingPhotos === 1, JSON.stringify(sum));
      assert.match(await A.p.locator('#syncChip').getAttribute('aria-label'), /foto.*pendientes[\s\S]*Sin conexión/);
      await A.p.screenshot({path: path.join(out, 'remoto-pendiente-sin-conexion.png')});
      assert.equal((await q('select count(*)::int n from visitas.records'))[0].n, 0, 'nada llegó al servidor sin conexión');
    });
    await check('3 · Al reconectar se sincroniza solo: datos en PostgreSQL y original en R2 privado', async () => {
      if (process.env.QA_DEBUG) console.log('  outbox antes', JSON.stringify(await db(A.p, async s => ({o: (await s.all('outbox')).map(x => [x.key, x.status, x.rev]), st: (await s.all('syncState')).map(x => [x.key, x.status])}))));
      await A.ctx.setOffline(false); await A.p.evaluate(() => dispatchEvent(new Event('online')));
      await until(A.p, async ([f, p]) => { const s = await import(new URL('js/sync.js', location.href).href); return (await s.statusOf('findings', f)) === 'sincronizado' && (await s.statusOf('photos', p)) === 'sincronizado'; }, [findingId, photo1], {what: 'la sincronización automática'});
      const rows = await q('select id, store, owner_id, environment, producer_code, data->>\'env\' env from visitas.records order by store');
      assert.ok(rows.some(r => r.id === findingId && r.owner_id === S.users.tecnicoA.id && r.producer_code === '993'), JSON.stringify({findingId, rows, a: S.users.tecnicoA.id}));
      assert.ok(rows.every(r => r.environment === ENTORNO && r.env === ENTORNO), 'registros marcados con su entorno');
      assert.deepEqual(await S.r2Keys(), [`originales/${sha(jpg1).slice(0, 2)}/${sha(jpg1)}`]);
      await A.p.waitForFunction(() => document.querySelector('#syncChip')?.dataset.s === 'ok', null, {timeout: 10000});
      await A.p.screenshot({path: path.join(out, 'remoto-sincronizado.png')});
    });
    await check('4 · Los mismos registros en otro dispositivo del técnico', async () => {
      await login(B.p, 'tecnicoA'); await sync(B.p, s => s.syncNow());
      const f = await db(B.p, (s, id) => s.get('findings', id), findingId);
      assert.equal(f?.observation, 'Barrenador (QA remoto, sin conexión).', JSON.stringify({f, ids: await db(B.p, s => s.all('findings').then(l => l.map(x => x.id))), sum: await sync(B.p, s => s.summary()), err: await db(B.p, s => s.getSetting('lastSyncError'))})); assert.equal(f.visitId ?? null, null);
      await B.p.goto(V + '#/gestion?k=hallazgos&f=todos'); await ready(B.p); assert.match(await B.p.locator('[data-list]').innerText(), /Plagas/);
      await B.p.screenshot({path: path.join(out, 'remoto-segundo-dispositivo.png'), fullPage: true});
    });
    await check('5 · Descarga de originales verificada por SHA-256 (dispositivo y enlace temporal firmado)', async () => {
      const ph = await B.p.evaluate(async id => { const s = await import(new URL('js/store.js', location.href).href), p = await s.get('photos', id), b = new Uint8Array(await p.blob.arrayBuffer()), h = await crypto.subtle.digest('SHA-256', b); return {size: b.length, sha: [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join(''), thumb: !!p.thumb}; }, photo1);
      assert.deepEqual(ph, {size: jpg1.length, sha: sha(jpg1), thumb: true});
      const token = (await db(B.p, s => s.getSetting('sync'))).token;
      const {url} = await (await fetch(`${API}/v1/blobs/${sha(jpg1)}/link`, {method: 'POST', headers: {Authorization: 'Bearer ' + token}})).json();
      assert.equal(sha(Buffer.from(await (await fetch(url)).arrayBuffer())), sha(jpg1));
    });
    await check('6 · Carga interrumpida (cuerpo incompleto y corte de red): se reintenta sin perder ni marcar antes de tiempo', async () => {
      photo2 = await addPhoto(A.p, findingId, 'campo-2.jpg', jpg2);
      let puts = 0;
      await A.ctx.route('**/v1/blobs/*', async route => {
        if (route.request().method() !== 'PUT') return route.continue();
        puts++;
        if (puts === 1) return route.continue({postData: jpg2.subarray(0, Math.floor(jpg2.length / 2))});   // subida parcial → el Worker responde 422
        if (puts === 2) return route.abort('connectionreset');                                               // corte de red a mitad
        return route.continue();
      });
      const r1 = await sync(A.p, s => s.syncNow());
      assert.notEqual(await status(A.p, 'photos', photo2), 'sincronizado', 'sin original verificado no se marca');
      assert.ok(!(await S.r2Keys()).some(k => k.endsWith(sha(jpg2))), 'R2 no guardó la carga incompleta');
      assert.equal((await q('select count(*)::int n from visitas.records where id = $1', [photo2]))[0].n, 0, 'el registro de la foto no llegó sin su original');
      for (let i = 0; i < 4 && await status(A.p, 'photos', photo2) !== 'sincronizado'; i++) { await unblock(A.p); await sync(A.p, s => s.syncNow()); }
      await A.ctx.unroute('**/v1/blobs/*');
      assert.equal(await status(A.p, 'photos', photo2), 'sincronizado', JSON.stringify(r1) + ' · cola: ' + JSON.stringify(await db(A.p, (s, id) => s.get('outbox', 'photos:' + id), photo2)) + ' · puts ' + puts); assert.ok(puts >= 3, 'hubo reintentos: ' + puts);
      assert.ok((await S.r2Keys()).some(k => k.endsWith(sha(jpg2))));
    });
    await check('7 · Sin duplicados: reenvíos y reintentos no crean registros, revisiones ni archivos nuevos', async () => {
      const count = async () => ({rec: (await q('select count(*)::int n from visitas.records'))[0].n, audit: (await q('select count(*)::int n from visitas.audit'))[0].n, r2: (await S.r2Keys()).length});
      const before = await count();
      for (const p of [A.p, B.p]) { await db(p, async s => { const all = await s.all('syncState'); await s.putMany(all.map(x => ['syncState', {...x, status: 'pendiente'}]), {fromSync: true}); }); await sync(p, s => s.enqueueAll()); await sync(p, s => s.syncNow()); await sync(p, s => s.syncNow()); }
      assert.deepEqual(await count(), before);
    });
    let jpg3;
    await check('Cuota de originales: aviso visible a 6 GB; con 8 GB la foto queda en el teléfono con mensaje claro y se envía al liberar espacio', async () => {
      const base = v => q(`insert into visitas.settings (key, value) values ('r2_baseline_bytes', $1) on conflict (key) do update set value = excluded.value`, [String(v)]);
      await base(6.2e9); await sync(A.p, s => s.syncNow());
      await A.p.goto(V + '#/datos'); await ready(A.p);
      assert.match(await A.p.locator('[data-sync-card]').innerText(), /Almacenamiento de originales en 6,2 GB/);
      await A.p.screenshot({path: path.join(out, 'remoto-cuota-aviso.png'), fullPage: true});
      await base(8e9);                                                     // lleno: el servidor rechaza toda carga nueva
      jpg3 = await jpgOf('QA cuota · ' + crypto.randomUUID());
      const photo3 = await addPhoto(A.p, findingId, 'campo-cuota.jpg', jpg3);
      await sync(A.p, s => s.syncNow());
      const o = await db(A.p, (s, id) => s.get('outbox', 'photos:' + id), photo3), local = await db(A.p, async (s, id) => !!(await s.get('photos', id)).blob, photo3);
      assert.equal(o.status, 'error'); assert.match(o.error, /lleno/); assert.equal(local, true, 'el original sigue en el teléfono');
      assert.ok(o.nextAt - Date.now() > 30 * 60000, 'el reintento se espacia: no se insiste contra un almacenamiento lleno');
      assert.equal((await q('select count(*)::int n from visitas.records where id = $1', [photo3]))[0].n, 0); assert.ok(!(await S.r2Keys()).some(k => k.endsWith(sha(jpg3))), 'nada se escribió en R2');
      await A.p.goto(V + '#/datos'); await ready(A.p);
      assert.match(await A.p.locator('[data-sync-card]').innerText(), /lleno/); await A.p.screenshot({path: path.join(out, 'remoto-cuota-lleno.png'), fullPage: true});
      assert.equal((await sync(A.p, s => s.syncNow())).status, 'done', 'el resto de los datos sigue sincronizando');
      await base(94297);                                                   // la administración libera espacio
      for (let i = 0; i < 4 && await status(A.p, 'photos', photo3) !== 'sincronizado'; i++) { await unblock(A.p); await sync(A.p, s => s.syncNow()); }
      assert.equal(await status(A.p, 'photos', photo3), 'sincronizado'); assert.ok((await S.r2Keys()).some(k => k.endsWith(sha(jpg3))));
    });
    await check('Cola ante caída: la app se cierra con el cambio ya confirmado en el servidor; al reabrir no se pierde ni se duplica', async () => {
      const id = (await A.p.evaluate(async () => (await import(new URL('js/model.js', location.href).href)).quickFinding('malezas'))).finding.id;
      let crashed = false;
      await A.ctx.route('**/v1/changes', async route => {
        if (route.request().method() !== 'POST' || crashed) return route.continue();
        crashed = true; await route.fetch();                       // el servidor recibe y confirma…
        await A.p.close({runBeforeUnload: false}).catch(() => {});  // …y la app muere antes de procesar la respuesta
      });
      await A.p.evaluate(() => import(new URL('js/sync.js', location.href).href).then(s => s.syncNow())).catch(() => {});
      await A.ctx.unroute('**/v1/changes');
      assert.ok(crashed, 'se simuló la caída');
      assert.equal((await q('select count(*)::int n from visitas.records where id = $1', [id]))[0].n, 1, 'el servidor lo tiene');
      const audit = (await q('select count(*)::int n from visitas.audit'))[0].n;
      A.p = await A.ctx.newPage(); A.p.on('pageerror', e => errors.push(e.message)); await A.p.goto(V + '#/inicio'); await ready(A.p);
      assert.equal(await status(A.p, 'findings', id), 'pendiente', 'tras la caída sigue en cola');
      await sync(A.p, s => s.syncNow());
      assert.equal(await status(A.p, 'findings', id), 'sincronizado');
      assert.equal((await q('select count(*)::int n from visitas.records where id = $1', [id]))[0].n, 1, 'sin duplicado');
      assert.equal((await q('select count(*)::int n from visitas.audit'))[0].n, audit, 'el reenvío fue idempotente');
    });
    await check('Cola ante edición en vuelo: si el registro cambia mientras se envía, la cola no se limpia y se envía la versión nueva', async () => {
      const id = (await A.p.evaluate(async () => (await import(new URL('js/model.js', location.href).href)).quickFinding('drenaje'))).finding.id;
      let edited = false;
      await A.ctx.route('**/v1/changes', async route => {
        if (route.request().method() === 'POST' && !edited) {
          edited = true;
          await A.p.evaluate(async fid => { const M = await import(new URL('js/model.js', location.href).href), s = await import(new URL('js/store.js', location.href).href); const f = await s.get('findings', fid); await M.saveFinding({...f, observation: 'Editado durante el envío'}, f.rev); }, id);
        }
        return route.continue();
      });
      await sync(A.p, s => s.syncNow());
      await A.ctx.unroute('**/v1/changes');
      assert.ok(edited);
      assert.equal(await status(A.p, 'findings', id), 'pendiente', 'la edición posterior sigue en cola');
      await unblock(A.p); await sync(A.p, s => s.syncNow());
      assert.equal(await status(A.p, 'findings', id), 'sincronizado');
      assert.equal((await q(`select data->>'observation' o from visitas.records where id = $1`, [id]))[0].o, 'Editado durante el envío');
    });
    await check('8 · Conflicto entre dispositivos: se detecta, se muestra y el técnico decide', async () => {
      await sync(B.p, s => s.syncNow());
      const edit = (p, text) => p.evaluate(async ([id, t]) => { const M = await import(new URL('js/model.js', location.href).href), s = await import(new URL('js/store.js', location.href).href); const f = await s.get('findings', id); await M.saveFinding({...f, observation: t}, f.rev); }, [findingId, text]);
      await edit(A.p, 'Versión del teléfono A'); await sync(A.p, s => s.syncNow());
      await edit(B.p, 'Versión del teléfono B'); const r = await sync(B.p, s => s.syncNow());
      assert.equal(r.report.conflicts, 1, JSON.stringify(r)); assert.equal(await status(B.p, 'findings', findingId), 'conflicto');
      await B.p.waitForFunction(() => document.querySelector('#syncChip')?.dataset.s === 'conflicto', null, {timeout: 5000});
      await B.p.goto(V + '#/datos'); await ready(B.p); assert.match(await B.p.locator('[data-sync-card]').innerText(), /Conflicto/);
      await B.p.screenshot({path: path.join(out, 'remoto-conflicto.png'), fullPage: true});
      await B.p.click('[data-resolve][data-choice="mine"]');
      await until(B.p, id => import(new URL('js/sync.js', location.href).href).then(s => s.statusOf('findings', id)).then(x => x === 'sincronizado'), findingId, {what: 'la resolución del conflicto'});
      assert.equal((await q('select data->>\'observation\' o from visitas.records where id = $1', [findingId]))[0].o, 'Versión del teléfono B');
      await sync(A.p, s => s.syncNow()); assert.equal((await db(A.p, (s, id) => s.get('findings', id), findingId)).observation, 'Versión del teléfono B', 'A recibe la decisión');
    });
    await check('9 · Acceso no autorizado rechazado por el servidor (no por la interfaz)', async () => {
      await login(C.p, 'tecnicoB'); await sync(C.p, s => s.syncNow());
      assert.equal(await db(C.p, (s, id) => s.get('findings', id), findingId) ?? null, null, 'otro técnico no recibe registros ajenos');
      const tokenC = (await db(C.p, s => s.getSetting('sync'))).token;
      const forged = await (await fetch(API + '/v1/changes', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + tokenC}, body: JSON.stringify({changes: [{store: 'findings', id: findingId, rev: 99, baseRev: 3, data: {id: findingId, producer: {code: '993'}, observation: 'intruso'}}]})})).json();
      assert.equal(forged.results[0].status, 'forbidden');
      assert.equal((await fetch(`${API}/v1/blobs/${sha(jpg1)}`, {headers: {Authorization: 'Bearer ' + tokenC}})).status, 404, 'original ajeno');
      assert.equal((await fetch(API + '/v1/changes?since=0', {headers: {Authorization: 'Bearer falso'}})).status, 401);
      // Un registro fuera de las asignaciones del técnico A queda con error visible (no se envía a escondidas).
      const outside = await A.p.evaluate(async () => { const M = await import(new URL('js/model.js', location.href).href), cat = await import(new URL('js/maestro.js', location.href).href); const {reader} = await cat.maestro(); const other = reader.farms().find(f => f.code !== '993' && f.code !== '7'); const ctx = await M.contextFor(other.code); return (await M.createFinding({context: ctx, categoryId: 'malezas', observation: 'fuera de asignación'})).id; });
      await sync(A.p, s => s.syncNow());
      assert.equal(await status(A.p, 'findings', outside), 'error');
      assert.match((await sync(A.p, s => s.summary())).errorSamples.map(x => x.error).join(' '), /asignaciones/);
      // El supervisor de la zona ve el hallazgo de A.
      const D = await device(); await login(D.p, 'supervisor'); await sync(D.p, s => s.syncNow());
      assert.ok(await db(D.p, (s, id) => s.get('findings', id), findingId), 'supervisor de la zona lo ve');
      await D.ctx.close();
      await db(A.p, async (s, id) => { const cur = await s.get('findings', id); await s.putMany([['findings', {...cur, deletedAt: new Date().toISOString(), rev: cur.rev + 1}]]); }, outside);   // QA: retira el caso para seguir
      await q(`insert into visitas.assignments (user_id, scope, value) select $1, 'productor', $2 on conflict do nothing`, [S.users.tecnicoA.id, (await A.p.evaluate(async id => (await (await import(new URL('js/store.js', location.href).href)).get('findings', id)).producer.code, outside))]);
      await unblock(A.p); await sync(A.p, s => s.syncNow()); assert.equal(await status(A.p, 'findings', outside), 'sincronizado');
    });
    await check('Sesión: renovación automática al vencer el token; otro usuario no puede entrar con datos del anterior', async () => {
      const t0 = (await db(A.p, s => s.getSetting('sync'))).token;
      await db(A.p, async s => s.setSetting('sync', {...(await s.getSetting('sync')), expiresAt: new Date(Date.now() - 1000).toISOString()}));
      assert.equal((await sync(A.p, s => s.syncNow())).status, 'done');
      assert.notEqual((await db(A.p, s => s.getSetting('sync'))).token, t0, 'token renovado');
      const r = await B.p.evaluate(async ([api, u, pw]) => { const s = await import(new URL('js/sync.js', location.href).href); try { await s.login(api, u, pw); return 'entró'; } catch (e) { return e.code; } }, [API, S.users.tecnicoB.email, S.users.tecnicoB.password]);
      assert.equal(r, 'OTHER_OWNER');
      assert.equal((await db(B.p, s => s.getSetting('sync'))).user.id, S.users.tecnicoA.id, 'la sesión de B sigue siendo del técnico A');
    });
    await check('Cierre de sesión (desde 1.6.0): siempre posible, sin red; no borra nada y bloquea el acceso local', async () => {
      await A.ctx.setOffline(true); await A.p.evaluate(() => dispatchEvent(new Event('offline')));
      await A.p.evaluate(async () => (await import(new URL('js/model.js', location.href).href)).quickFinding('riego'));
      const before = await db(A.p, async s => ({findings: (await s.all('findings')).length, photos: (await s.all('photos')).length, outbox: (await s.all('outbox')).length}));
      const r = await sync(A.p, s => s.endSession());
      const left = await db(A.p, async s => ({findings: (await s.all('findings')).length, photos: (await s.all('photos')).length, outbox: (await s.all('outbox')).length}));
      assert.deepEqual(left, before, 'cerrar sesión no borra registros, fotos ni cola'); assert.ok(before.outbox >= 1, 'quedaba un pendiente');
      assert.equal(r.locked, true, 'con datos en el equipo, el acceso local queda bloqueado');
      await A.ctx.setOffline(false); await A.p.evaluate(() => dispatchEvent(new Event('online')));
      await A.p.goto(V + '#/datos'); await ready(A.p);
      assert.match(await A.p.locator('[data-sync-card]').innerText(), /Acceso local bloqueado/i);
      await A.p.screenshot({path: path.join(out, 'remoto-sesion-cerrada.png')});
    });
    await check('10 · Recuperación después de reinstalar: dispositivo limpio recupera registros y originales verificados', async () => {
      const E = await device(); await login(E.p, 'tecnicoA');
      for (let i = 0; i < 3; i++) await sync(E.p, s => s.syncNow());
      const got = await E.p.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); const ph = await s.all('photos'); return {findings: (await s.all('findings')).filter(f => !f.deletedAt).length, photos: ph.length, withOriginal: ph.filter(p => p.blob && p.thumb).length, sizes: ph.map(p => p.blob?.size).sort()}; });
      const server = await q(`select count(*) filter (where store = 'findings' and not deleted)::int f, count(*) filter (where store = 'photos')::int p from visitas.records where owner_id = $1`, [S.users.tecnicoA.id]);
      assert.equal(got.findings, server[0].f); assert.equal(got.photos, server[0].p); assert.equal(got.withOriginal, got.photos, JSON.stringify(got));
      assert.deepEqual(got.sizes, [jpg1.length, jpg2.length, jpg3.length].sort());
      await E.p.goto(V + '#/evidencias'); await ready(E.p); await E.p.screenshot({path: path.join(out, 'remoto-reinstalacion.png'), fullPage: true});
      await E.ctx.close();
    });
    await check('Sin errores de página', async () => assert.deepEqual(errors, []));
  } finally { await browser.close(); await S.stop(); }
  const pass = results.filter(r => r[0] === 'PASS').length;
  fs.writeFileSync(path.join(out, 'qa-visitas-remoto.json'), JSON.stringify({base, pila: 'DESARROLLO local: PostgreSQL 16 + API Supabase emulada + Worker workerd + R2 local (no certifica producción)', results}, null, 1));
  console.log(`${pass}/${results.length} ${pass === results.length ? 'PASS' : 'FAIL'}`); if (pass !== results.length) process.exitCode = 1;
})();
