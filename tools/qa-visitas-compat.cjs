// UX05 F0 · Convivencia de Visitas 1.10.0 (publicada) y la versión en desarrollo. SOLO DESARROLLO, datos sintéticos.
//   A) Dos teléfonos A LA VEZ, uno con cada versión, contra el Worker, la RLS y PostgreSQL reales en local (dev/stack.mjs).
//   B) Los dos ante registros de formato FUTURO (servidor simulado): qué conserva y qué pierde cada uno.
//   C) Un teléfono que se ACTUALIZA de 1.10.0 a la nueva y vuelve atrás: IndexedDB, borradores, cachés y sin conexión.
// Uso: node tools/qa-visitas-compat.cjs OUT_DIR [COMMIT_BASE] [secciones a,b,c]
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process'), crypto = require('crypto');
const [out, BASE_SHA = '8e0612af1a064e206d236fba99187e541ff0da5d', only = 'a,b,c'] = process.argv.slice(2); if (!out) throw Error('Uso: node tools/qa-visitas-compat.cjs OUT_DIR [COMMIT_BASE] [secciones]');
fs.mkdirSync(out, {recursive: true}); process.stdout.on('error', () => {});
const repo = path.resolve(__dirname, '..'), P = '/Negocios_de_Cana_CASUR_APP/', results = [], sha = b => crypto.createHash('sha256').update(b).digest('hex'), A = {farm: '993', key: '993|21'};
const types = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.jpg': 'image/jpeg'};
const check = async (n, fn) => { try { const x = await fn(); results.push(['PASS', n, x || '']); console.log('PASS · ' + n + (x ? ' · ' + x : '')); } catch (e) { const m = String(e.message).split('\n').filter(Boolean).slice(0, 4).join(' ').slice(0, 600); results.push(['FAIL', n, m]); console.log('FAIL · ' + n + ' · ' + m); } };
function trees() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-visitas-compat-')), old = path.join(dir, 'old'), neu = path.join(dir, 'new'); fs.mkdirSync(old); fs.mkdirSync(neu);
  cp.execFileSync('bash', ['-c', `git archive ${BASE_SHA} | tar -x -C "${old}"`], {cwd: repo});
  for (const f of cp.execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26}).split('\n').filter(f => f && !f.startsWith('docs/'))) { if (!fs.existsSync(path.join(repo, f)) || fs.lstatSync(path.join(repo, f)).isSymbolicLink()) continue; fs.mkdirSync(path.dirname(path.join(neu, f)), {recursive: true}); fs.copyFileSync(path.join(repo, f), path.join(neu, f)); }
  [OLD, NEW] = [old, neu].map(d => read(d, 'modules/visitas/js/app.js', /VISITAS_VERSION = '([^']+)'/));
  return {dir, old, neu};
}
const read = (dir, f, re) => fs.readFileSync(path.join(dir, f), 'utf8').match(re)[1];
let OLD = '', NEW = '';   // versiones de Visitas de cada árbol (se leen del código)
async function serve(get) {
  const s = http.createServer((req, res) => { let f = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (!f.startsWith(P)) return void res.writeHead(404).end(); f = f.slice(P.length) || 'index.html'; if (f.endsWith('/')) f += 'index.html';
    const root = get(), full = path.join(root, f); if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return void res.writeHead(404).end(); res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store'}); res.end(fs.readFileSync(full)); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); return {url: `http://127.0.0.1:${s.address().port}${P}modules/visitas/`, origin: `http://127.0.0.1:${s.address().port}`, close: () => s.close()};
}
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 60000});
const run = (p, body, arg) => p.evaluate(async ([src, arg]) => { const imp = f => import(new URL('js/' + f, location.href).href); return (0, eval)('(' + src + ')')(imp, arg); }, [body.toString(), arg]);
const until = async (p, fn, arg, what, ms = 60000) => { const t0 = Date.now(); for (;;) { const ok = await Promise.race([p.evaluate(fn, arg).catch(() => false), new Promise(r => setTimeout(() => r(false), 5000))]); if (ok) return; if (Date.now() - t0 > ms) throw Error('Tiempo agotado: ' + what); await new Promise(r => setTimeout(r, 400)); } };
const sync = p => run(p, async imp => { const Y = await imp('sync.js'), s = await imp('store.js'), o = await s.all('outbox'); await s.putMany(o.map(x => ['outbox', {...x, nextAt: 0}]), {fromSync: true}); await Y.syncNow(); await Y.syncNow(); });
const addPhoto = (p, name) => run(p, async (imp, [a, name]) => { const P = await imp('photos.js'), s = await imp('store.js'), M = await imp('model.js'), c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#4d7c3a'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.fillText(name + Math.random(), 20, 40);
  const bl = await new Promise(r => c.toBlob(r, 'image/jpeg')), x = await M.contextFor(a.farm, a.key), {record} = await P.createPhotoRecord(new File([bl], name + '.jpg', {type: 'image/jpeg'}), {source: 'gallery', producer: x.producer, lotKey: a.key, record: x.record}); await s.put('photos', {...record, caption: name}); return {id: record.id, sha: record.sha256}; }, [A, name]);
const fileOf = (p, id) => run(p, async (imp, id) => { const x = await (await imp('store.js')).get('photos', id); if (!x) return null; if (!x.blob) return {caption: x.caption || '', sha: null}; const h = await crypto.subtle.digest('SHA-256', await x.blob.arrayBuffer()); return {caption: x.caption || '', size: x.blob.size, sha: [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('')}; }, id);

async function simultaneo(browser, T) {
  const SO = await serve(() => T.old), SN = await serve(() => T.neu), {startStack} = await import(path.join(repo, 'infra/visitas/dev/stack.mjs')), S = await startStack({pgPort: 54371, apiPort: 54372, workerPort: 4671, origins: [SO.origin, SN.origin]});
  const q = (sql, a) => S.db.db.query(sql, a).then(r => r.rows), gets = {viejo: 0, nuevo: 0};
  try {
    const device = async (srv, who) => { const ctx = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'}), p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on('request', r => { if (r.method() === 'GET' && r.url().includes('/v1/blobs/')) gets[who]++; }); await p.goto(srv.url); await ready(p);
      await run(p, async (imp, [u, e, c]) => { await (await imp('store.js')).setSetting('author', 'QA'); await (await imp('sync.js')).login(u, e, c); }, [S.workerUrl, S.users.tecnicoA.email, S.users.tecnicoA.password]); return p; };
    const viejo = await device(SO, 'viejo'), nuevo = await device(SN, 'nuevo'); let a, b, fa, fb;
    await check(`A1 · ${OLD} y ${NEW} a la vez: fotos y seguimientos creados en cada uno llegan al otro con sus bytes idénticos`, async () => {
      a = await addPhoto(viejo, 'desde-' + OLD); b = await addPhoto(nuevo, 'desde-' + NEW);
      const mk = (p, t) => run(p, async (imp, [a, t]) => { const M = await imp('model.js'); return (await M.createFollowup({kind: 'compromiso', context: await M.contextFor(a.farm, a.key), text: t})).id; }, [A, t]); fa = await mk(viejo, 'Compromiso ' + OLD); fb = await mk(nuevo, 'Compromiso ' + NEW);
      await Promise.all([sync(viejo), sync(nuevo)]); await Promise.all([sync(viejo), sync(nuevo)]);
      for (const p of [viejo, nuevo]) { assert.equal((await fileOf(p, a.id))?.sha, a.sha); assert.equal((await fileOf(p, b.id))?.sha, b.sha); }
      const text = (p, id) => run(p, async (imp, id) => (await (await imp('store.js')).get('followups', id))?.text, id); assert.equal(await text(nuevo, fa), 'Compromiso ' + OLD); assert.equal(await text(viejo, fb), 'Compromiso ' + NEW);
    });
    await check('A2 · Edición cruzada de la descripción: cambia la ficha, no el original, y no se vuelve a descargar', async () => {
      const g0 = {...gets}, edit = (p, id, t) => run(p, async (imp, [id, t]) => { const s = await imp('store.js'); await s.update('photos', id, c => ({...c, caption: t, updatedAt: new Date().toISOString()})); }, [id, t]);
      await edit(nuevo, a.id, 'editada en ' + NEW); await edit(viejo, b.id, 'editada en ' + OLD); for (let i = 0; i < 3; i++) { await sync(nuevo); await sync(viejo); }
      for (const p of [viejo, nuevo]) { const x = await fileOf(p, a.id), y = await fileOf(p, b.id); assert.deepEqual([x.sha, x.caption, y.sha, y.caption], [a.sha, 'editada en ' + NEW, b.sha, 'editada en ' + OLD]); }
      assert.deepEqual(gets, g0, 'descargas repetidas');
    });
    await check(`A3 · El formato enviado por ${NEW} es el de ${OLD}: ningún campo futuro llega a la base`, async () => {
      const rows = await q(`select data from visitas.records`); assert.ok(rows.length >= 4); for (const {data} of rows) for (const k of ['originalSha256', 'cloudPolicy', 'originalSize', 'blobSha', 'blob', 'thumb']) assert.ok(!(k in data), k);
      const keys = await q(`select id, (select array_agg(k order by k) from jsonb_object_keys(data) k) as k from visitas.records where id = any($1)`, [[fa, fb]]), of = id => keys.find(x => x.id === id).k; assert.deepEqual(of(fa), of(fb)); return rows.length + ' registros';
    });
    if (OLD === '1.10.0') await check('A4 · Identificación de equipos: la base distingue quién sigue en 1.10.0 (08_clientes.sql)', async () => {
      const ids = (await q(`select distinct device_id from visitas.records`)).map(r => r.device_id); assert.ok(ids.some(x => x.endsWith(`;v${NEW};f1`)), ids.join()); assert.ok(ids.some(x => !x.includes(';')));
      const text = fs.readFileSync(path.join(repo, 'infra/visitas/operacion/08_clientes.sql'), 'utf8'), sql = text.slice(text.indexOf('with envios'), text.lastIndexOf('rollback;')), r = await q(sql); assert.deepEqual(r.map(x => [x.version, x.formato, Number(x.equipos)]), [['≤ 1.10.0', 0, 1], [NEW, 1, 1]]);
    });
    await check('A5 · Eliminar y recuperar un hallazgo entre versiones', async () => {
      const id = await run(nuevo, async (imp, a) => { const M = await imp('model.js'); return (await M.quickFinding('malezas', {target: {farmCode: a.farm, lotKey: a.key}})).finding.id; }, A); await sync(nuevo); await sync(viejo); const seen = p => run(p, async (imp, id) => (await (await imp('model.js')).everything()).findings.some(f => f.id === id), id); assert.equal(await seen(viejo), true);
      await run(nuevo, async (imp, id) => { await (await imp('model.js')).softDeleteFinding(id); }, id); await sync(nuevo); await sync(viejo); assert.deepEqual([await seen(nuevo), await seen(viejo)], [false, false]);
      await run(viejo, async (imp, id) => { await (await imp('model.js')).restoreFinding(id); }, id); await sync(viejo); await sync(nuevo); assert.deepEqual([await seen(nuevo), await seen(viejo)], [true, true]);
    });
    await check('A6 · Ubicación corregida, texto editado y entrega anulada en la versión nueva: la anterior los muestra en la suerte correcta', async () => {
      const id = await run(nuevo, async (imp, a) => { const M = await imp('model.js'), s = await imp('store.js'), P = await imp('photos.js'), {finding: f} = await M.quickFinding('malezas', {target: {farmCode: a.farm, lotKey: a.key}}), x = await M.contextFor(a.farm, a.key); await s.setSetting('author', 'QA');
        const r = await M.createFollowup({kind: 'solicitud', context: x, finding: f, lotKey: a.key, text: 'Urea', extra: {category: 'fertilizantes', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq'}]}}); await M.addReservation(r.id, {number: '1', items: [{name: 'UREA', unit: 'qq', quantity: 10}]}); const res = (await s.get('followups', r.id)).reservations[0]; await M.addDelivery(r.id, res.id, {items: [{name: 'UREA', unit: 'qq', quantity: 4}]}); return {f: f.id, r: r.id, res: res.id}; }, A);
      await sync(nuevo); await sync(viejo); const to = await run(nuevo, async (imp, [a, id]) => { const M = await imp('model.js'), E = await imp('edits.js'), s = await imp('store.js'), {reader} = await (await imp('maestro.js')).maestro(), to = reader.lotsOf(a.farm).find(r => r.key !== a.key && r.state.presence !== 'absent').key, d = await M.allData(), rec = d.findings.find(f => f.id === id.f);
        await M.correctLocation('findings', id.f, {farmCode: a.farm, lotKeys: [to]}, {selected: new Set(E.dependents('findings', rec, d).map(c => E.keyOf(c.store, c.rec))), reason: 'QA'}); const cur = await s.get('followups', id.r); await M.saveEdit('followups', cur, {...cur, text: 'Urea corregida'}); await M.annulDelivery(id.r, id.res, cur.reservations[0].deliveries[0].id, 'No se retiró'); return to; }, [A, id]);
      for (let i = 0; i < 2; i++) { await sync(nuevo); await sync(viejo); }
      const see = p => run(p, async (imp, id) => { const M = await imp('model.js'), R = await imp('rules.js'), e = await M.everything(), f = e.findings.filter(x => x.id === id.f), r = e.followups.filter(x => x.id === id.r); return [f.length, f[0].lotKey, r.length, r[0].lotKey, r[0].text, R.reservationTotals(r[0].reservations[0], r[0])[0].delivered]; }, id);
      assert.deepEqual(await see(viejo), [1, to, 1, to, 'Urea corregida', 0]); assert.deepEqual(await see(nuevo), await see(viejo));
      // La versión anterior edita después el mismo registro: conserva el historial nuevo que no conoce.
      await run(viejo, async (imp, id) => { const M = await imp('model.js'), f = await (await imp('store.js')).get('findings', id); await M.saveFinding({...f, observation: 'Escrito en la versión anterior'}, f.rev); }, id.f); await sync(viejo); await sync(nuevo); const f = await run(nuevo, async (imp, id) => (await imp('store.js')).get('findings', id), id.f); assert.equal(f.observation, 'Escrito en la versión anterior'); assert.ok(f.revisions.some(r => r.kind === 'ubicacion')); assert.equal(f.lotKey, to);
    });
  } finally { await S.stop(); SO.close(); SN.close(); }
}

async function futuro(browser, T) {
  const SO = await serve(() => T.old), SN = await serve(() => T.neu), D = '2026-12-20T15:00:00.000Z', copy = sha('copia optimizada');
  const probe = async srv => { let feed = [], gets = 0; const puts = [], pushed = [], ctx = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
    await ctx.route(/^https:\/\/visitas\.test\//, async r => { const u = new URL(r.request().url()), m = r.request().method(); if (u.pathname === '/auth/login') return r.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u', name: 'QA', role: 'tecnico'}}});
      if (u.pathname === '/v1/changes' && m === 'GET') { const s = +u.searchParams.get('since') || 0; return r.fulfill({json: {changes: feed.filter(c => c.seq > s), cursor: Math.max(s, 0, ...feed.map(c => c.seq)), hasMore: false}}); }
      if (u.pathname === '/v1/changes') { const x = JSON.parse(r.request().postData()); pushed.push(...x.changes); return r.fulfill({json: {results: x.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
      if (u.pathname.startsWith('/v1/blobs/')) { if (m === 'GET') gets++; if (m === 'PUT') puts.push(u.pathname.split('/').pop()); return r.fulfill({status: m === 'GET' ? 404 : 200, body: ''}); } return r.fulfill({json: {}}); });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(srv.url); await ready(p); await run(p, async imp => { await (await imp('sync.js')).login('https://visitas.test', 'q', 'x'); }); const ph = await addPhoto(p, 'original-local'); await sync(p);
    const {rec, fu} = await run(p, async (imp, [a, id]) => { const s = await imp('store.js'), M = await imp('model.js'), c = await M.contextFor(a.farm, a.key), fu = []; for (const t of ['x', 'y']) fu.push(await M.createFollowup({kind: 'compromiso', context: c, text: t})); const {blob, thumb, ...rec} = await s.get('photos', id); return {rec, fu}; }, [A, ph.id]); await sync(p); puts.length = 0; pushed.length = 0;
    const ch = (store, data, seq) => ({store, id: data.id, rev: data.rev, seq, data});
    feed = [ch('photos', {...rec, rev: 9, originalSha256: ph.sha, sha256: copy, size: 1000}, 21), ch('photos', {id: 'solo-local', rev: 1, cloudPolicy: 'local', originalSha256: sha('z'), type: 'image/jpeg', size: 1000, name: 'x.jpg', takenAt: D, addedAt: D, updatedAt: D, location: {source: 'none'}, producer: {code: '993', name: 'Pansaco', zone: '5-Productores'}}, 22),
      ch('followups', {...fu[0], rev: 9, deletedAt: D}, 23), ch('followups', {...fu[1], rev: 9, deletedAt: D, removedFromVisit: true}, 24)];
    gets = 0; for (let i = 0; i < 4; i++) await sync(p); const f = await fileOf(p, ph.id), vis = await run(p, async (imp, ids) => { const e = await (await imp('model.js')).everything(); return ids.map(i => e.followups.some(x => x.id === i)); }, fu.map(x => x.id));
    const screens = []; for (const h of ['#/evidencia/solo-local', '#/evidencias', '#/gestion', '#/productor/993', '#/datos']) { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(600); if (await p.locator('.vc-card--error').count()) screens.push(h); }
    await ctx.close(); return {conservaOriginal: f?.sha === ph.sha, borradoSimpleVisible: vis[0], borradoConMarcaVisible: vis[1], descargas: gets, subidasConOtraHuella: puts.length, pantallasConError: screens, errores: errs}; };
  const [viejo, nuevo] = await Promise.all([probe(SO), probe(SN)]); fs.writeFileSync(path.join(out, 'formato-futuro.json'), JSON.stringify({'1.10.0': viejo, 'nueva': nuevo}, null, 1));
  await check('B1 · ' + NEW + ' ante formatos futuros: conserva el original, oculta lo eliminado, no sube con otra huella ni descarga sin fin', async () => assert.deepEqual({...nuevo, descargas: nuevo.descargas <= 1}, {conservaOriginal: true, borradoSimpleVisible: false, borradoConMarcaVisible: false, descargas: true, subidasConOtraHuella: 0, pantallasConError: [], errores: []}));
  if (OLD === '1.10.0') await check('B2 · 1.10.0 ante los mismos formatos: confirma por qué NO se escriben todavía', async () => { assert.equal(viejo.conservaOriginal, false, '1.10.0 pierde el original local'); assert.equal(viejo.borradoSimpleVisible, true); assert.equal(viejo.borradoConMarcaVisible, false); assert.deepEqual(viejo.errores, []); return `${viejo.descargas} descargas pedidas en 4 rondas; ${NEW}: ${nuevo.descargas}`; });
  SO.close(); SN.close();
}

async function actualizacion(browser, T) {
  let root = T.old; const S = await serve(() => root), ctx = await browser.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = []; p.setDefaultTimeout(20000); p.on('pageerror', e => errs.push(e.message));
  const rel = d => JSON.parse(fs.readFileSync(path.join(d, 'core/versions/runtime-assets.json'))).releaseId, dump = () => run(p, async imp => { const s = await imp('store.js'), o = {}; for (const st of ['visits', 'findings', 'followups', 'photos']) o[st] = (await s.all(st)).map(({blob, thumb, ...r}) => ({...r, bytes: blob?.size || 0})).sort((a, b) => a.id.localeCompare(b.id)); return JSON.stringify(o); });
  const version = () => p.evaluate(async () => { const all = await indexedDB.databases(); return all.find(d => d.name === 'casur-visitas')?.version; });
  const upgrade = async to => { root = to; await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()); await p.waitForSelector('.casur-update:not([hidden])', {timeout: 60000}); await p.click('.casur-update button:has-text("Instalar actualización")');
    await until(p, r => fetch('../../core/versions/runtime-assets.json').then(x => x.json()).then(m => m.releaseId === r), rel(to), 'cambio de versión'); await p.waitForTimeout(800); await ready(p); };
  let before, ph;
  await check('C1 · ' + OLD + ' instalada con visita, hallazgo, seguimiento, foto y destino fijado', async () => { await p.goto(S.url); await p.waitForFunction(() => window.CASUR_VISITAS_OFFLINE === 'ready', null, {timeout: 60000}); await ready(p);
    await run(p, async (imp, a) => { const M = await imp('model.js'); await M.setManualTarget(a.farm, a.key); await M.createVisit({farmCode: a.farm, lotKeys: [a.key]}); await M.quickFinding('malezas'); await M.createFollowup({kind: 'atencion', context: await M.contextFor(a.farm, a.key), text: 'Atención', extra: {medium: 'Oficina'}}); }, A); ph = await addPhoto(p, 'antes'); before = await dump(); });
  await check('C2 · Actualización a la versión nueva: todos los registros idénticos, misma versión de IndexedDB y original intacto', async () => { const v = await version(); await upgrade(T.neu); assert.equal(await dump(), before); assert.equal(await version(), v); assert.equal((await fileOf(p, ph.id)).sha, ph.sha); return 'IndexedDB v' + v; });
  await check('C3 · Sin conexión con la versión nueva; las cachés de la versión anterior no sirven código mezclado', async () => { await p.waitForFunction(() => window.CASUR_VISITAS_OFFLINE === 'ready', null, {timeout: 60000}); await ctx.setOffline(true); await p.goto(S.url + '#/registrar'); await p.reload(); await ready(p); assert.equal(await p.evaluate(async () => (await import(new URL('js/app.js', location.href).href)).VISITAS_VERSION), NEW);
    const r = await p.evaluate(() => fetch('../../core/versions/runtime-assets.json').then(x => x.json()).then(m => m.releaseId)); assert.equal(r, rel(T.neu)); await ctx.setOffline(false); return (await p.evaluate(() => caches.keys())).length + ' cachés'; });
  await check('C4 · Formulario a medias durante una actualización: el borrador vuelve completo', async () => { const next = path.join(T.dir, 'next'); cp.execFileSync('cp', ['-r', T.neu, next]); fs.appendFileSync(path.join(next, 'modules/visitas/js/ui.js'), '\n// QA: liberación siguiente\n'); cp.execFileSync('node', ['tools/runtime-assets.mjs', '--write'], {cwd: next});
    await p.goto(S.url + '#/atencion/nueva?finca=993'); await p.waitForSelector('[data-text]'); await p.fill('[data-text]', 'Escrito justo antes de actualizar'); await upgrade(next); await p.waitForSelector('[data-text]'); assert.equal(await p.inputValue('[data-text]'), 'Escrito justo antes de actualizar'); });
  await check('C4b · Teléfono sin espacio con un formulario a medias: la actualización real se cancela; al liberar espacio se instala y lo escrito vuelve', async () => { const next = path.join(T.dir, 'next2'), text = 'Escrito con el teléfono lleno, más largo que el borrador anterior (que sí cabía en su lugar)'; cp.execFileSync('cp', ['-r', path.join(T.dir, 'next'), next]); fs.appendFileSync(path.join(next, 'modules/visitas/js/ui.js'), '\n// QA: segunda liberación\n'); cp.execFileSync('node', ['tools/runtime-assets.mjs', '--write'], {cwd: next});
    await p.evaluate(() => { let n = 0; for (let z = 1 << 20; z >= 1; z = z >> 1) for (;;) { try { localStorage.setItem('lleno:' + n, 'x'.repeat(z)); n++; } catch { break; } } }); await p.fill('[data-text]', text); await p.waitForTimeout(400); const r0 = await p.evaluate(() => fetch('../../core/versions/runtime-assets.json').then(x => x.json()).then(m => m.releaseId));
    root = next; await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update()); await p.waitForSelector('.casur-update:not([hidden])', {timeout: 60000}); await p.click('.casur-update button:has-text("Instalar actualización")'); await p.waitForFunction(() => /No se pudo guardar el estado/.test(document.querySelector('.casur-update').innerText)); await p.waitForTimeout(1500);
    assert.equal(await p.inputValue('[data-text]'), text, 'el formulario sigue en pantalla'); assert.equal(await p.evaluate(() => fetch('../../core/versions/runtime-assets.json').then(x => x.json()).then(m => m.releaseId)), r0, 'sigue la versión instalada'); await p.screenshot({path: path.join(out, 'actualizacion-cancelada.png')});
    await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('lleno:')).forEach(k => localStorage.removeItem(k))); await p.click('.casur-update button:has-text("Instalar actualización")'); await until(p, r => fetch('../../core/versions/runtime-assets.json').then(x => x.json()).then(m => m.releaseId === r), rel(next), 'cambio de versión'); await p.waitForTimeout(800); await ready(p); await p.waitForSelector('[data-text]'); assert.equal(await p.inputValue('[data-text]'), text); });
  await check('C5 · Reversión (código de ' + OLD + ' publicado con un número de App mayor): mismos registros y borradores nuevos intactos', async () => {
    // El service worker rechaza liberaciones de número menor: revertir es publicar HACIA ADELANTE el código anterior.
    const back = path.join(T.dir, 'back'); cp.execFileSync('cp', ['-r', T.neu, back]); fs.rmSync(path.join(back, 'modules/visitas'), {recursive: true}); cp.execFileSync('cp', ['-r', path.join(T.old, 'modules/visitas'), path.join(back, 'modules/visitas')]);
    const vf = path.join(back, 'core/versions/versions.js'), rf = path.join(back, 'core/module-registry/registry.js'); const app = read(back, 'core/versions/versions.js', /APP_VERSION = '([^']+)'/), up = app.replace(/\d+$/, n => +n + 1); fs.writeFileSync(vf, fs.readFileSync(vf, 'utf8').replaceAll(app, up).replaceAll(NEW, OLD)); fs.writeFileSync(rf, fs.readFileSync(rf, 'utf8').replace(NEW, OLD));
    for (const t of ['tools/sync-versions.mjs', 'tools/runtime-assets.mjs']) cp.execFileSync('node', [t, '--write'], {cwd: back});
    await upgrade(back); assert.equal(await p.evaluate(async () => (await import(new URL('js/app.js', location.href).href)).VISITAS_VERSION), OLD); await p.goto(S.url + '#/inicio'); await ready(p); assert.equal(await dump(), before); const n = await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('casur-visitas-borrador:')).length); assert.equal(n, 1); assert.equal((await fileOf(p, ph.id)).sha, ph.sha); });
  await check('C6 · Sin errores de página en la actualización y la reversión', async () => assert.deepEqual(errs, []));
  await ctx.close(); S.close();
}
(async () => {
  const T = trees(), browser = await chromium.launch(), F = {a: simultaneo, b: futuro, c: actualizacion};
  await Promise.all(only.split(',').map(k => F[k](browser, T).catch(e => { results.push(['FAIL', 'sección ' + k, e.message]); console.log('FAIL · sección ' + k + ' · ' + String(e.message).slice(0, 400)); })));
  await browser.close(); fs.rmSync(T.dir, {recursive: true, force: true}); fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
  const ok = results.filter(r => r[0] === 'PASS').length; console.log(`${ok}/${results.length} PASS`); process.exit(ok === results.length ? 0 : 1);
})();
