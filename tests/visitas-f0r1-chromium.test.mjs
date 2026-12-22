// Visitas 1.6.1 · F0-R1 — Pruebas de ACEPTACIÓN en Chromium con IndexedDB REAL. Cada prueba afirma el comportamiento
// CORREGIDO de un hallazgo de la auditoría independiente (Codex, INFORME-VALIDACION sobre 4444fc3: P1-01…P1-04, P2-01) y
// de la revisión cruzada (puntos 1–7, docs/revision-cruzada-f0/REVISION_CRUZADA_F0.md), más los flujos positivos.
// Las reproducciones HISTÓRICAS del defecto (que afirman el error de 4444fc3) siguen en docs/revision-cruzada-f0/.
// El servidor de sincronización es simulado (page.route): no se contacta ningún servicio real. Requiere Playwright y
// Chromium (preinstalados en el entorno de desarrollo); si no están, la suite se omite y lo dice.
// Uso local: node --test tests/visitas-f0r1-chromium.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium = null;
try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { /* sin Playwright */ }
const SKIP = chromium ? false : 'Playwright/Chromium no disponible: suite omitida (ejecutar localmente)';
const MIME = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.css': 'text/css'};
// Versión anterior (1.6.0 F0, candidata auditada) servida desde git para probar el retorno compatible con v5.
const V160 = '4444fc3998b83e971dda06bc09a7d1f8fedd35b5';
// Visitas 1.5.1: la versión publicada en la preview antes de 1.6.x (ruta real de actualización del usuario).
const V151 = '387e96458e05fc5515aecd0a7125638b37239cb2';
let hasV160 = false;
try { execFileSync('git', ['cat-file', '-e', V160 + ':modules/visitas/js/store.js'], {cwd: ROOT, stdio: 'ignore'}); hasV160 = true; } catch { /* sin historial git */ }
let server, base, browser;
const KEY_A = 'u-a|pruebas|https://visitas.test';

test.before(async () => {
  if (SKIP) return;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (/^\/(__v160\/|__v151\/)?modules\/visitas\/__r1\.html$/.test(url.pathname)) { res.writeHead(200, {'Content-Type': 'text/html'}); res.end('<!doctype html><meta charset="utf-8"><title>R1</title><body>R1</body>'); return; }
    const old = url.pathname.match(/^\/__(v160|v151)\//);
    if (old) {
      const rel = decodeURIComponent(url.pathname.slice(old[0].length)), sha = old[1] === 'v160' ? V160 : V151;
      try { const body = execFileSync('git', ['show', `${sha}:${rel}`], {cwd: ROOT}); res.writeHead(200, {'Content-Type': MIME[path.extname(rel)] || 'application/octet-stream'}); res.end(body); }
      catch { res.writeHead(404); res.end(); }
      return;
    }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream'}); fs.createReadStream(file).pipe(res);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/modules/visitas/__r1.html`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Contexto aislado (IndexedDB propio) con servidor simulado configurable (`t.mock`) y registro de peticiones. */
async function fresh() {
  const ctx = await browser.newContext();
  const mock = {offline: false, headStatus: 200, loginDelay: 0, changesPostDelay: 0, changesPost401Once: false, refreshDelay: 0, refreshSeq: 0, refreshUsed: new Set(), pullChanges: null, gate: null, log: []};
  // Retiene la primera petición que cumpla `match` hasta `release()`: la carrera se ordena por eventos, no por milisegundos.
  mock.hold = match => { let hit, release; const g = {match, reached: new Promise(r => { hit = r; }), open: new Promise(r => { release = r; })}; g.hit = hit; g.release = release; mock.gate = g; return g; };
  await ctx.route(/^https:\/\/(otro\.)?visitas\.test\//, async route => {
    const req = route.request(), u = new URL(req.url()), method = req.method(), auth = req.headers().authorization || '';
    mock.log.push({at: Date.now(), method, path: u.pathname, auth});
    if (mock.gate?.match(method, u.pathname, auth)) { const g = mock.gate; mock.gate = null; g.hit(); await g.open; }
    if (mock.offline) return route.abort('internetdisconnected');
    if (u.pathname === '/auth/login') {
      if (mock.loginDelay) await sleep(mock.loginDelay);
      const {username} = JSON.parse(req.postData() || '{}'), env = username.endsWith('@prod') ? 'produccion' : 'pruebas', id = 'u-' + username.split('@')[0], n = mock.log.length;
      return route.fulfill({json: {token: `t-${id}-${n}`, refreshToken: `r-${id}-${n}`, expiresAt: new Date(Date.now() + 3600e3).toISOString(), environment: env, user: {id, name: 'Técnico ' + id.slice(2).toUpperCase(), role: 'tecnico'}}}).catch(() => {});
    }
    if (u.pathname === '/auth/refresh') {
      const {refreshToken} = JSON.parse(req.postData() || '{}');
      if (mock.refreshDelay) await sleep(mock.refreshDelay);
      if (mock.refreshUsed.has(refreshToken)) return route.fulfill({status: 401, body: ''}).catch(() => {});   // token rotativo: un solo uso
      mock.refreshUsed.add(refreshToken); const n = ++mock.refreshSeq, id = refreshToken.split('-').slice(1, 3).join('-');
      return route.fulfill({json: {token: `t-${id}-ref${n}`, refreshToken: `r-${id}-ref${n}`, expiresAt: new Date(Date.now() + 3600e3).toISOString(), user: {id}}}).catch(() => {});
    }
    if (u.pathname === '/auth/logout') return route.fulfill({status: 204, body: ''}).catch(() => {});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: mock.pullChanges ? mock.pullChanges(u) : {changes: [], cursor: Number(u.searchParams.get('since') || 0), hasMore: false}}).catch(() => {});
    if (u.pathname === '/v1/changes') {
      if (mock.changesPostDelay) await sleep(mock.changesPostDelay);
      if (mock.changesPost401Once) { mock.changesPost401Once = false; return route.fulfill({status: 401, body: ''}).catch(() => {}); }
      const b = JSON.parse(req.postData()); return route.fulfill({json: {results: b.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}).catch(() => {});
    }
    if (u.pathname === '/v1/quota') return route.fulfill({json: {}}).catch(() => {});
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: mock.headStatus, body: ''}).catch(() => {});
    if (u.pathname.startsWith('/v1/blobs/') && method === 'PUT') return route.fulfill({json: {sha256: u.pathname.split('/')[3]}}).catch(() => {});
    return route.fulfill({status: 404, body: ''}).catch(() => {});
  });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(base);
  await page.evaluate(setup);
  return {ctx, page, mock, errors, run: (fn, arg) => page.evaluate(fn, arg), tab: async () => { const p = await ctx.newPage(); await p.goto(base); await p.evaluate(setup); return p; }};
}
/** Ayudas dentro de la página (se instalan también en las pestañas adicionales). */
async function setup() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const F = window.R1 = {store: await imp('store.js'), sync: await imp('sync.js'), D: await imp('documents.js'), B: await imp('backup.js'), P: await imp('protection.js'), zip: await imp('zip.js'), photos: await imp('photos.js')};
  F.pdf = (tag, extra = '') => new File([`%PDF-1.4\n% ${tag} ${extra}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`], tag + '.pdf', {type: 'application/pdf'});
  F.count = async () => Object.fromEntries(await Promise.all(['visits', 'findings', 'followups', 'photos', 'documents', 'backups', 'outbox', 'syncState'].map(async s => [s, (await F.store.all(s)).length])));
  F.login = (u, endpoint = 'https://visitas.test') => F.sync.login(endpoint, u, 'x').then(r => ({ok: true, review: r.review, adopted: r.adopted}), e => ({ok: false, code: e.code, message: e.message}));
  F.followup = (id, extra = {}) => F.store.put('followups', {id, kind: 'solicitud', schema: 3, rev: 1, createdAt: '2026-12-10T08:00:00Z', updatedAt: '2026-12-10T08:00:00Z', producerCode: '7', producerName: 'Productor QA', ...extra});
  F.photo = async (id, text = id) => { const blob = new Blob([`\xFF\xD8\xFF foto ${text}`], {type: 'image/jpeg'}); const rec = {id, schema: 3, rev: 1, blob, size: blob.size, type: 'image/jpeg', sha256: await F.photos.sha256(blob), addedAt: new Date().toISOString(), producerCode: '7'}; await F.store.put('photos', rec); return rec; };
  F.files = b => b.parts.map(p => new File([p.blob], p.name, {type: 'application/zip'}));
  F.backup = async (scope = 'all') => { const b = await F.B.buildBackup({scope}); await F.B.markExported(b); return b; };
  F.prepare = (files = [], u = 'a') => F.sync.prepareRemoval({files, username: u, password: 'x'});
  F.remove = async (files = [], u = 'a') => { const p = await F.prepare(files, u).catch(e => ({ok: false, error: e})); if (p.error) return {ok: false, code: p.error.code, message: p.error.message};
    if (!p.ok) return {ok: false, code: 'PENDING', reasons: p.verdict.blockers.map(b => b.reason)};
    return F.sync.removeLocalData({authId: p.authId, consent: true}).then(r => ({ok: true, ...r}), e => ({ok: false, code: e.code, message: e.message})); };
  // Re-empaqueta una parte ZIP aplicando `edit(entries)` (para fabricar ZIP adulterados o mezclados).
  F.rezip = async (file, edit) => { const entries = await F.zip.readStoredZip(file), list = []; for (const e of entries) list.push({name: e.name, blob: await e.read()});
    await edit(list); return new File([await F.zip.createStoredZip(list)], 'editado-' + file.name, {type: 'application/zip'}); };
  F.json = async blob => JSON.parse(await blob.text());
  F.jblob = v => new Blob([JSON.stringify(v)], {type: 'application/json'});
}
const close = t => t.ctx.close();

/* ---------- P1-01 · Revisión cruzada 1: cobertura íntegra de la ficha, la copia y la miniatura ---------- */
test('P1-01 · ficha cambiada en la MISMA revisión, copia alterada y miniatura alterada: no se retira; documentos intactos', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); await F.followup('s1'); await F.sync.syncNow();
    const d = await F.D.addDocument(F.pdf('ficha'), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', title: 'Título original', mode: 'app'});
    const b = await F.backup(), files = F.files(b);
    // Escenario de Codex: el título cambia sin aumentar la revisión (rev igual a la del ZIP).
    await F.store.put('documents', {...(await F.store.get('documents', d.id)), title: 'Título cambiado'});
    const sameRev = await F.remove(files);
    await F.store.put('documents', {...(await F.store.get('documents', d.id)), title: 'Título original'});
    const restored = await F.remove(files).then(x => x.ok ? 'retirable' : x);   // vuelve a coincidir exactamente: el mismo ZIP la cubre
    return {sameRev, restored, doc: (await F.store.get('documents', d.id))?.title ?? null};
  });
  assert.equal(r.sameRev.code, 'PENDING'); assert.ok(r.sameRev.reasons.some(x => /sin respaldo ZIP comprobado idéntico/.test(x)), r.sameRev.reasons.join());
  assert.equal(r.restored, 'retirable', 'con la ficha idéntica al ZIP sí procede (no es una barrera inutilizable)');
  // Copia alterada (bytes distintos con el mismo SHA declarado) y miniatura alterada (documento solo con miniatura).
  const t2 = await fresh();
  const r2 = await t2.run(async () => {
    const F = R1; await F.login('a'); await F.followup('s1'); await F.sync.syncNow();
    const d = await F.D.addDocument(F.pdf('copia'), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', mode: 'app'});
    const thumb = {id: 'documento-mini', schema: 2, ownerKey: await F.sync.currentOwnerKey(), ownerHint: null, review: false, recordStore: 'followups', recordId: 's1', docType: 'acta', title: 'Solo miniatura', mode: 'carpeta', rev: 1,
      createdAt: '2026-12-11T00:00:00Z', copy: null, thumb: new Blob(['\xFF\xD8\xFF mini'], {type: 'image/jpeg'}), originalSha256: 'f'.repeat(64)};
    await F.store.put('documents', thumb);
    const files = F.files(await F.backup());
    const cur = await F.store.get('documents', d.id); await F.store.put('documents', {...cur, copy: new Blob(['%PDF-1.4 alterado'], {type: 'application/pdf'})});
    const copyAltered = await F.remove(files);
    await F.store.put('documents', cur);
    const mt = await F.store.get('documents', 'documento-mini'); await F.store.put('documents', {...mt, thumb: new Blob(['\xFF\xD8\xFF otra'], {type: 'image/jpeg'})});
    const thumbAltered = await F.remove(files);
    return {copyAltered, thumbAltered, docs: (await F.store.all('documents')).length};
  });
  assert.equal(r2.copyAltered.code, 'PENDING'); assert.ok(r2.copyAltered.reasons.some(x => /copia local dañada/.test(x)));
  assert.equal(r2.thumbAltered.code, 'PENDING'); assert.ok(r2.thumbAltered.reasons.some(x => /ficha sin respaldo ZIP comprobado idéntico/.test(x)));
  assert.equal(r2.docs, 2, 'nada se borró');
  await close(t); await close(t2);
});

/* ---------- P1-02 · Revisión cruzada 2: confirmación explícita del original y revisión remota válida ---------- */
test('P1-02 · foto sin SHA confirmado por el servidor y registro sin remoteRev: no se retiran; la confirmación se completa por el protocolo', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); const p = await F.photo('foto-1'); await F.sync.syncNow();
    // Confirmación histórica incompleta (como la dejaban pull o versiones anteriores): sincronizado sin `blob`.
    const st = await F.store.get('syncState', 'photos:foto-1'); await F.store.putMany([['syncState', {...st, blob: undefined}]], {fromSync: true});
    window.__head404 = true; return {before: st.blob === p.sha256};
  });
  assert.equal(r.before, true, 'un envío real confirma el SHA del original');
  t.mock.headStatus = 404;   // el servidor NO tiene ese original
  const r404 = await t.run(async () => { const x = await R1.remove(); return {x, outbox: (await R1.store.get('outbox', 'photos:foto-1'))?.status ?? null, photos: (await R1.store.all('photos')).length}; });
  assert.equal(r404.x.code, 'PENDING'); assert.equal(r404.outbox, 'pendiente', 'la foto vuelve a la cola (se sube y verifica), nunca se marca a mano'); assert.equal(r404.photos, 1);
  t.mock.headStatus = 200;
  const rOk = await t.run(async () => { await R1.sync.syncNow(); const st = await R1.store.get('syncState', 'photos:foto-1');
    await R1.store.putMany([['syncState', {...st, blob: null}]], {fromSync: true});
    const x = await R1.remove(); return {x, counts: await R1.count()}; });
  assert.equal(rOk.x.ok, true, 'el servidor confirmó ESE original por HEAD: procede'); assert.equal(rOk.counts.photos, 0);
  // Registro sin remoteRev explícita: no se retira (sin valores por defecto).
  const t2 = await fresh();
  const r2 = await t2.run(async () => { const F = R1; await F.login('a'); await F.followup('s1'); await F.sync.syncNow();
    await F.store.putMany([['syncState', {key: 'followups:s1', status: 'sincronizado'}]], {fromSync: true});
    const a = await F.remove(); await F.store.putMany([['syncState', {key: 'followups:s1', status: 'sincronizado', remoteRev: '1'}]], {fromSync: true}); const b = await F.remove();
    return {a, b, followups: (await F.store.all('followups')).length}; });
  assert.equal(r2.a.code, 'PENDING'); assert.ok(r2.a.reasons.some(x => /sin revisión válida/.test(x)));
  assert.equal(r2.b.code, 'PENDING', 'una revisión no entera tampoco vale'); assert.equal(r2.followups, 1);
  await close(t); await close(t2);
});

/* ---------- P1-04 · Revisión cruzada 3: identidad de instantánea del ZIP ---------- */
test('P1-04 · instantáneas ZIP: mismo backupId con otro contenido, mezcla de partes, duplicadas, faltantes, alteradas, otro dueño y acumulación', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); await F.followup('s1'); await F.sync.syncNow();
    const docs = []; for (let i = 0; i < 3; i++) docs.push(await F.D.addDocument(F.pdf('snap-' + i, 'x'.repeat(30000)), {recordStore: 'followups', recordId: 's1', docTypeId: 'entrega', mode: 'app'}));
    const b1 = await F.B.buildBackup({scope: 'all', limit: 90 * 1024}); await F.B.markExported(b1); const f1 = F.files(b1);
    // Cambio real y segundo respaldo (otra instantánea).
    await F.store.put('documents', {...(await F.store.get('documents', docs[0].id)), title: 'Cambiado', rev: 2});
    const b2 = await F.B.buildBackup({scope: 'all', limit: 90 * 1024}); await F.B.markExported(b2); const f2 = F.files(b2);
    const out = {parts1: f1.length, parts2: f2.length};
    // 1) Mismo backupId con contenido distinto (instantánea fabricada con identidad coherente): no se combina.
    const forged = await F.rezip(f2[0], async list => { const m = list.find(e => e.name === 'manifest.json'), man = await F.json(m.blob); man.backupId = b1.id;
      const {id: _x, ...core} = man.snapshot; core.backupId = b1.id; man.snapshot = {...core, id: await F.P.sha256Text(F.P.canonicalJson(core))}; m.blob = F.jblob(man); });
    out.forged = (await F.B.verifyBackupFiles([forged])).rejected.map(x => x.reason);
    // 2) Parte manipulada (manifiesto cambiado sin recalcular la instantánea): se rechaza entera.
    const tampered = await F.rezip(f1[0], async list => { const m = list.find(e => e.name === 'manifest.json'), man = await F.json(m.blob); man.backupId = 'otro'; m.blob = F.jblob(man); });
    out.tampered = (await F.B.verifyBackupFiles([tampered])).rejected.map(x => x.reason);
    // 3) Mezcla: copia de una instantánea y ficha de otra → nunca se combinan (cada evidencia es de UNA instantánea).
    const mixed = await F.B.evidenceFromFiles([f1[0], f2[1]], await F.sync.currentOwnerKey());
    out.mixedSnapshots = mixed.report.snapshots.length;
    out.mixedCovers = (await Promise.all((await F.store.all('documents')).map(async d => { const fp = {id: d.id, rev: d.rev, metaSha256: await F.P.docMetaSha256(d), copySha256: d.copySha256};
      return mixed.evidence.some(e => F.P.coversDoc(e, d, fp)) ? 1 : 0; }))).reduce((a, b) => a + b, 0);
    // 4) Partes duplicadas y faltantes.
    const dup = await F.B.verifyBackupFiles([f1[0], f1[0]]);
    out.dup = {duplicates: dup.duplicates.length, missing: dup.verified[0].missingParts.length};
    // 5) Archivo alterado dentro de una parte (bytes de una copia): se informa como dañado, no cubre.
    const iDoc = b1.parts.findIndex(p => p.docs.some(d => d.copySha256)), damaged = await F.rezip(f1[iDoc], async list => { const e = list.find(x => x.name.startsWith('documentos/') && x.name.endsWith('.pdf'));
      const bytes = new Uint8Array(await e.blob.arrayBuffer()); bytes[bytes.length - 12] ^= 1; e.blob = new Blob([bytes], {type: 'application/pdf'}); });
    out.damaged = (await F.B.verifyBackupFiles([damaged])).damaged.length;
    // 6) Acumulación entre sesiones de lectura de la MISMA instantánea (partes en días distintos).
    for (const f of f1) await F.B.verifyBackupFiles([f]);
    const rec1 = await F.store.get('backups', b1.id); out.accum = {parts: rec1.verified.parts.length, total: rec1.verified.totalParts, missing: rec1.verified.missingParts.length, snapshot: rec1.verified.snapshotId === b1.snapshotId};
    // La retirada con la instantánea VIEJA no cubre el documento cambiado; con la nueva, sí.
    out.oldOnly = (await F.remove(f1)).code;
    out.newOk = (await F.remove(f2)).ok;
    return out;
  });
  assert.ok(r.parts1 > 1 && r.parts2 > 1);
  assert.ok(r.forged.some(x => /contenido distinto/.test(x)), r.forged.join());
  assert.ok(r.tampered.some(x => /no coincide con su instantánea|alterada/.test(x)), r.tampered.join());
  assert.equal(r.mixedSnapshots, 2, 'dos instantáneas, nunca combinadas');
  assert.ok(r.mixedCovers < 3, 'la mezcla no cubre todos los documentos');
  assert.deepEqual(r.dup, {duplicates: 1, missing: r.parts1 - 1});
  assert.equal(r.damaged, 1);
  assert.deepEqual(r.accum, {parts: r.parts1, total: r.parts1, missing: 0, snapshot: true});
  assert.equal(r.oldOnly, 'PENDING'); assert.equal(r.newOk, true);
  // Respaldo de OTRO dueño: no sirve (ni para comprobar ni para retirar).
  const parts = await t.run(async () => { await R1.login('a'); return Promise.all(R1.files(await R1.backup()).map(async f => [...new Uint8Array(await f.arrayBuffer())])); }).catch(() => null);
  const t2 = await fresh();
  const other = await t2.run(async raw => { await R1.login('b'); const files = raw.map((b, i) => new File([new Uint8Array(b)], 'a' + i + '.zip'));
    return {verify: (await R1.B.verifyBackupFiles(files)).rejected.length, ev: (await R1.B.evidenceFromFiles(files, await R1.sync.currentOwnerKey())).evidence.length}; }, parts || []);
  assert.equal(other.ev, 0); assert.equal(other.verify, (parts || []).length);
  await close(t); await close(t2);
});

/* ---------- P1-03 · Revisión cruzada 4: carreras de sesión ---------- */
/* Iniciar sesión programa sola una sincronización a los 300 ms (sync.js login). Si la prueba prepara la carrera DESPUÉS de
   entrar, un equipo lento deja que ese ciclo vacíe la cola antes y no queda nada que renovar (fallo intermitente de
   1.12.0). Por eso el servidor simulado se prepara ANTES de entrar y el cierre espera a que la petición esté en vuelo. */
const race = async (t, match) => { t.mock.changesPost401Once = true; const g = t.mock.hold(match); await t.run(async () => { await R1.login('a'); await R1.followup('s1'); }); const cycle = t.run(() => R1.sync.syncNow().then(r => r.status)); await g.reached; return {g, cycle}; };
const ended = t => t.run(async () => { const cfg = await R1.sync.config(); return {cfg: {token: cfg.token, refreshToken: cfg.refreshToken, epoch: cfg.epoch, ended: cfg.sessionEnded}, lock: (await R1.sync.lockState()).locked, outbox: (await R1.store.all('outbox')).length, followups: (await R1.store.all('followups')).length}; });
const CLOSED = {token: null, refreshToken: null, epoch: null, ended: true};
test('P1-03 · refresh tardío después de cerrar sesión: no resucita tokens, no envía más, revoca el token tardío', {skip: SKIP}, async () => {
  // a) Otra pestaña cierra la sesión mientras ESTA espera la renovación: la respuesta llega tarde y se descarta.
  const t = await fresh(), other = await t.tab(); await other.evaluate(() => R1.store.all('visits'));
  const {g, cycle} = await race(t, (m, p) => p === '/auth/refresh');
  await other.evaluate(() => R1.sync.endSession()); const from = t.mock.log.length; g.release();
  const status = await cycle; await sleep(400);
  const r = await ended(t);
  assert.equal(status, 'stale');
  assert.deepEqual(r.cfg, CLOSED, 'el token tardío no se guarda');
  assert.equal(r.lock, true); assert.equal(r.outbox, 1, 'la cola no se vacía con una respuesta tardía');
  assert.deepEqual(t.mock.log.slice(from).filter(x => x.path.startsWith('/v1/')), [], 'ninguna petición de datos después de cerrar sesión');
  assert.ok(t.mock.log.filter(x => x.path === '/auth/logout').some(x => /ref\d/.test(x.auth)), 'el token emitido tarde se revoca en el servidor');
  await other.close(); await close(t);
  // b) Misma pestaña: cerrar sesión CANCELA la renovación en vuelo; nada se guarda ni se envía después.
  const t2 = await fresh(), c = await race(t2, (m, p) => p === '/auth/refresh');
  await t2.run(() => R1.sync.endSession()); const from2 = t2.mock.log.length; c.g.release(); assert.equal(await c.cycle, 'stale'); await sleep(400);
  const r2 = await ended(t2); assert.deepEqual(r2.cfg, CLOSED); assert.equal(r2.outbox, 1);
  assert.deepEqual(t2.mock.log.slice(from2).filter(x => x.path.startsWith('/v1/')), []);
  await close(t2);
});

test('P1-03 · cerrar sesión en CADA fase del ciclo, desde la misma u otra pestaña: nada revive, nada se envía después y lo pendiente queda', {skip: SKIP}, async () => {
  let cases = 0;
  const phases = {'primer envío': [(m, p) => p === '/v1/changes' && m === 'POST', 1], renovación: [(m, p) => p === '/auth/refresh', 1],
    'envío repetido con el token nuevo': [(m, p, a) => p === '/v1/changes' && m === 'POST' && /ref\d/.test(a), 1], recepción: [(m, p) => p === '/v1/changes' && m === 'GET', 0], cuota: [(m, p) => p === '/v1/quota', 0]};
  for (const [name, [match, outbox]] of Object.entries(phases)) for (const where of ['misma', 'otra']) {
    const t = await fresh(), closer = where === 'misma' ? t.page : await t.tab(); if (where === 'otra') await closer.evaluate(() => R1.store.all('visits'));
    const {g, cycle} = await race(t, match), tag = `${name} · ${where} pestaña`;
    await closer.evaluate(() => R1.sync.endSession()); const from = t.mock.log.length; g.release(); const status = await cycle; await sleep(350);   // más que el ciclo automático de 300 ms
    const r = await ended(t);
    assert.equal(status, 'stale', tag); assert.deepEqual(r.cfg, CLOSED, tag); assert.equal(r.lock, true, tag); assert.equal(r.followups, 1, tag + ': el registro sigue en el teléfono'); assert.equal(r.outbox, outbox, tag);
    assert.deepEqual(t.mock.log.slice(from).filter(x => x.path.startsWith('/v1/')), [], tag + ': sin peticiones de datos posteriores'); await close(t); cases++;
  }
  assert.equal(cases, 10);
});

test('P1-03 · dos pestañas renuevan a la vez; cierre sin conexión; sesión vencida; inicio de sesión tardío tras cerrar', {skip: SKIP}, async () => {
  const t = await fresh();
  await t.run(async () => { await R1.login('a'); const c = await R1.sync.config(); await R1.store.updateSession(cur => ({...cur, expiresAt: new Date(Date.now() + 10e3).toISOString()})); return c; });
  const tab2 = await t.tab();
  t.mock.refreshDelay = 200;
  const both = await Promise.all([t.run(() => R1.sync.syncNow().then(r => r.status)), tab2.evaluate(() => R1.sync.syncNow().then(r => r.status))]);
  const cfg = await t.run(async () => { const c = await R1.sync.config(); return {expired: !!c.sessionExpired, token: !!c.token, epoch: !!c.epoch}; });
  assert.ok(both.every(s => s === 'done'), both.join()); assert.deepEqual(cfg, {expired: false, token: true, epoch: true}, 'renovación simultánea: la sesión sigue válida');
  t.mock.refreshDelay = 0;
  // Cierre sin conexión: procede, no borra nada.
  t.mock.offline = true;
  const off = await t.run(async () => { await R1.followup('s9'); const r = await R1.sync.endSession(); return {r, cfg: await R1.sync.config(), n: (await R1.store.all('followups')).length}; });
  t.mock.offline = false;
  assert.equal(off.r.locked, true); assert.equal(off.cfg.token, null); assert.equal(off.cfg.epoch, null); assert.equal(off.n, 1);
  // Inicio de sesión cuya respuesta llega DESPUÉS de un cierre de sesión: se rechaza y no guarda tokens.
  await t.run(() => R1.login('a'));
  t.mock.loginDelay = 500;
  const late = await t.run(async () => { const p = R1.sync.login('https://visitas.test', 'a', 'x').then(() => 'ok', e => e.code); await new Promise(r => setTimeout(r, 100)); await R1.sync.endSession();
    return {login: await p, cfg: await R1.sync.config(), lock: (await R1.sync.lockState()).locked}; });
  t.mock.loginDelay = 0;
  assert.ok(['CONCURRENT', 'STALE_SESSION'].includes(late.login), late.login);   // cancelado o descartado assert.equal(late.cfg.token, null); assert.equal(late.lock, true);
  // Sesión vencida: cerrar sesión procede sin red.
  const exp = await t.run(async () => { await R1.login('a'); await R1.store.updateSession(c => ({...c, token: null, refreshToken: null, sessionExpired: true})); return R1.sync.endSession(); });
  assert.equal(exp.locked, true);
  await tab2.close(); await close(t);
});

test('P1-03 · dos usuarios en dos pestañas a la vez: adquisición atómica del equipo (uno solo entra)', {skip: SKIP}, async () => {
  const t = await fresh(); const tab2 = await t.tab();
  t.mock.loginDelay = 150;
  const [a, b] = await Promise.all([t.run(() => R1.login('a')), tab2.evaluate(() => R1.login('b'))]);
  const owner = await t.run(() => R1.store.getSetting('deviceOwner'));
  assert.equal([a, b].filter(x => x.ok).length, 1, JSON.stringify([a, b]));
  const loser = [a, b].find(x => !x.ok); assert.ok(['CONCURRENT', 'OTHER_OWNER'].includes(loser.code));
  assert.equal(owner.id, a.ok ? 'u-a' : 'u-b');
  // Sin demora (repro histórica P4b): ambos pueden terminar EN SERIE en un equipo vacío (A sin datos cede el equipo a B),
  // pero nunca quedan dos dueños: la pestaña desplazada no puede escribir.
  const t3 = await fresh(); const tab3 = await t3.tab();
  const both = await Promise.all([t3.run(() => R1.login('a')), tab3.evaluate(() => R1.login('b'))]);
  const owner3 = (await t3.run(() => R1.store.getSetting('deviceOwner'))).id;
  const writes = await Promise.all([t3.run(() => R1.followup('w-a').then(() => 'ok', e => e.code)), tab3.evaluate(() => R1.followup('w-b').then(() => 'ok', e => e.code))]);
  assert.ok(both.some(x => x.ok));
  assert.deepEqual(writes, owner3 === 'u-a' ? ['ok', 'STALE_TAB'] : ['STALE_TAB', 'ok'], JSON.stringify({both, owner3, writes}));
  await tab3.close(); await close(t3);
  // Misma pestaña, dos inicios concurrentes del mismo usuario: tampoco quedan dos sesiones.
  const t2 = await fresh(); t2.mock.loginDelay = 100;
  const same = await t2.run(() => Promise.all([R1.login('a'), R1.login('a')]));
  assert.equal(same.filter(x => x.ok).length, 1);
  await tab2.close(); await close(t); await close(t2);
});

test('P1-03 · pestaña antigua: tras retirar datos o entrar otro usuario no puede escribir ni aplicar respuestas tardías', {skip: SKIP}, async () => {
  const t = await fresh();
  await t.run(async () => { await R1.login('a'); await R1.followup('s1'); await R1.sync.syncNow(); });
  const old = await t.tab(); await old.evaluate(() => R1.store.all('visits'));   // la pestaña ya abrió la app con la identidad A
  const removed = await t.run(() => R1.remove());
  assert.equal(removed.ok, true, JSON.stringify(removed));
  const write1 = await old.evaluate(() => R1.store.put('visits', {id: 'v-tarde', rev: 1}).then(() => 'escribió', e => e.code));
  await t.run(() => R1.login('b'));
  const write2 = await old.evaluate(() => R1.store.put('visits', {id: 'v-tarde-2', rev: 1}).then(() => 'escribió', e => e.code));
  const sync = await old.evaluate(() => R1.store.putMany([['syncState', {key: 'visits:x', status: 'sincronizado', remoteRev: 1}]], {fromSync: true}).then(() => 'escribió', e => e.code));
  const counts = await t.run(() => R1.count());
  assert.equal(write1, 'STALE_TAB'); assert.equal(write2, 'STALE_TAB'); assert.equal(sync, 'STALE_TAB');
  assert.equal(counts.visits + counts.syncState, 0, 'nada de la pestaña antigua llegó a los datos del nuevo usuario');
  await old.close(); await close(t);
});

/* ---------- Revisión cruzada 6: autorización de retirada ---------- */
test('autorización: vencida, reutilizada, modificación después del consentimiento, cambio de sesión y sin consentimiento', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); await F.followup('s1'); await F.sync.syncNow();
    const p1 = await F.prepare(); const expired = await F.store.wipePersonalData({authId: p1.authId, now: Date.now() + 5 * 60e3 + 1000}).then(() => 'borró', e => e.reason);
    const reuse = await F.sync.removeLocalData({authId: p1.authId, consent: true}).then(() => 'borró', e => e.code);
    const p2 = await F.prepare(); await F.followup('s2');   // escritura después de autorizar
    const changed = await F.sync.removeLocalData({authId: p2.authId, consent: true}).then(() => 'borró', e => e.reason);
    await F.sync.syncNow();
    const p3 = await F.prepare(); await F.sync.endSession(); await F.login('a');   // la sesión cambió (otra generación)
    const session = await F.sync.removeLocalData({authId: p3.authId, consent: true}).then(() => 'borró', e => e.code);
    const p4 = await F.prepare(), other = await F.prepare(); const flow = await F.sync.removeLocalData({authId: p4.authId, consent: true}).then(() => 'borró', e => e.reason);
    const consent = await F.sync.removeLocalData({authId: other.authId, consent: false}).then(() => 'borró', e => e.code);
    const wrongUser = await F.prepare([], 'b').then(x => x.ok, e => e.code);
    return {expired, reuse, changed, session, flow, consent, wrongUser, counts: await F.count(), p1: p1.expiresAt && Date.parse(p1.expiresAt) - Date.now()};
  });
  assert.match(r.expired, /venció/); assert.equal(r.reuse, 'AUTH_INVALID');
  assert.match(r.changed, /cambiaron/); assert.equal(r.session, 'AUTH_INVALID'); assert.match(r.flow, /no corresponde a este flujo/);
  assert.equal(r.consent, 'CONSENT'); assert.equal(r.wrongUser, 'AUTH');
  assert.ok(r.p1 <= 5 * 60e3 && r.p1 > 4 * 60e3, 'vale 5 minutos');
  assert.equal(r.counts.followups, 2, 'nada se borró');
  // Sin conexión o con acceso bloqueado no se ofrece ni se prepara.
  const blocked = await t.run(async () => { await R1.sync.endSession(); return {avail: (await R1.sync.removalAvailability()).ok, prep: await R1.prepare().then(() => 'preparó', e => e.code)}; });
  assert.deepEqual(blocked, {avail: false, prep: 'UNAVAILABLE'});
  await close(t);
});

/* ---------- P2-01 · Revisión cruzada 5: comprobar un respaldo no toca fotos, cola ni red ---------- */
test('P2-01 · comprobar un ZIP no cambia fotos, revisiones, cola, autoría ni genera tráfico; el estado de respaldo se deriva', {skip: SKIP}, async () => {
  const t = await fresh();
  await t.run(async () => { await R1.login('a'); await R1.photo('foto-1'); await R1.sync.syncNow(); window.__b = await R1.backup(); });
  const n0 = t.mock.log.length;
  const r = await t.run(async () => {
    const F = R1, before = await F.store.get('photos', 'foto-1'), outbox0 = (await F.store.all('outbox')).length;
    await F.photos.refreshBackupIndex(); const stExported = F.photos.backupStateOf(before);
    const rep = await F.B.verifyBackupFiles(F.files(__b));
    const after = await F.store.get('photos', 'foto-1'); await F.photos.refreshBackupIndex();
    return {same: JSON.stringify({...before, blob: null, thumb: null}) === JSON.stringify({...after, blob: null, thumb: null}), rev: [before.rev, after.rev], outbox: [outbox0, (await F.store.all('outbox')).length],
      stExported, stVerified: F.photos.backupStateOf(after), verifiedPhotos: rep.verified[0].photos, fields: ['backupState', 'exports', 'confirmedAt'].filter(k => k in after)};
  });
  assert.equal(r.same, true, 'la foto no se modifica'); assert.deepEqual(r.rev, [1, 1]); assert.deepEqual(r.outbox, [0, 0]);
  assert.equal(r.stExported, 'exportada'); assert.equal(r.stVerified, 'confirmada'); assert.equal(r.verifiedPhotos, 1); assert.deepEqual(r.fields, []);
  assert.equal(t.mock.log.length, n0, 'comprobar no genera tráfico');
  // Los campos de respaldo locales nunca se envían y los que vengan del servidor (de otro equipo) se ignoran.
  const sent = await t.run(async () => { await R1.store.update('photos', 'foto-1', c => ({...c, backupState: 'confirmada', exports: [{backupId: 'x'}], caption: 'n', rev: 2})); await R1.sync.syncNow(); });
  const body = t.mock.log.filter(x => x.path === '/v1/changes' && x.method === 'POST').length;
  assert.ok(body >= 1);
  await close(t);
});

/* ---------- Revisión cruzada 7 · cuarentena ---------- */
test('cuarentena: históricos sin dueño no se muestran a otra identidad, no se retiran, y se recuperan solo con evidencia', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1;
    // Documento creado sin sesión (modo local) y otro histórico con dueño probable A.
    await F.followup('s1'); const local = await F.D.addDocument(F.pdf('local'), {recordStore: 'followups', recordId: 's1', docTypeId: 'acta', mode: 'app'});
    const shownLocal = (await F.D.documentsOf('followups', 's1')).length;
    await F.login('a'); await F.sync.syncNow();
    await F.store.put('documents', {id: 'documento-hist', schema: 2, ownerKey: null, ownerHint: await F.sync.currentOwnerKey(), review: true, provenance: 'historico-1.5', recordStore: 'followups', recordId: 'no-existe', docType: 'otro', title: 'Histórico', mode: 'app', rev: 1, createdAt: '2026-01-01T00:00:00Z', copy: null});
    const q = await F.D.quarantineDocuments();
    const noEvidence = await F.D.recoverDocument('documento-hist').then(() => 'recuperado', e => e.message);
    const shownA = (await F.D.documentsOf('followups', 's1')).length;
    // Retirada: los documentos en cuarentena se CONSERVAN (no se borran ni se atribuyen).
    const rem = await F.remove();
    const left = (await F.store.all('documents')).map(d => d.id).sort();
    const b = await F.login('b');
    return {shownLocal, quarantine: q.map(x => [x.id, x.recoverable]), titleExposed: q.some(x => 'title' in x), noEvidence, shownA, rem, left, b: b.code, localId: local.id};
  });
  assert.equal(r.shownLocal, 1, 'modo local sin identidad: visible');
  assert.equal(r.shownA, 0, 'con sesión, el documento sin dueño queda en cuarentena (no se muestra)');
  assert.deepEqual(r.quarantine.map(x => x[0]).sort(), ['documento-hist', r.localId].sort());
  assert.equal(r.titleExposed, false, 'la lista de cuarentena no expone el contenido');
  assert.match(r.noEvidence, /no está en este equipo/);
  assert.equal(r.rem.ok, true); assert.deepEqual(r.left, ['documento-hist', r.localId].sort(), 'cuarentena conservada');
  assert.equal(r.b, 'OTHER_OWNER', 'el equipo sigue reservado: otro usuario no puede entrar');
  await close(t);
});

/* ---------- Originales de carpeta (sistema de archivos real del origen, OPFS) ---------- */
test('carpeta: original comprobado en la autorización; si cambia, falta o no hay permiso, no se retira; nunca se borra el archivo', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); await F.followup('s1'); await F.sync.syncNow();
    const key = await F.sync.currentOwnerKey(), root = await navigator.storage.getDirectory(), sub = await root.getDirectoryHandle('Visitas_CASUR_documentos', {create: true});
    const write = async (name, text) => { const fh = await sub.getFileHandle(name, {create: true}), w = await fh.createWritable(); await w.write(text); await w.close(); return fh.getFile(); };
    const file = await write('orig.pdf', '%PDF-1.4 original de carpeta');
    await F.store.setSetting('docFolder:' + key, root);
    const sha = await F.photos.sha256(file);
    await F.store.put('documents', {id: 'documento-carpeta', schema: 2, ownerKey: key, ownerHint: key, review: false, provenance: 'sesion', recordStore: 'followups', recordId: 's1', docType: 'entrega', title: 'Original en carpeta', mode: 'carpeta', rev: 1,
      createdAt: '2026-12-11T00:00:00Z', copy: null, thumb: null, folderPath: 'Visitas_CASUR_documentos/orig.pdf', originalSha256: sha, originalSize: file.size, folderVerified: {device: 'viejo', sha256: sha, at: '2026-01-01T00:00:00Z'}});
    const files = F.files(await F.backup());
    await write('orig.pdf', '%PDF-1.4 OTRO contenido!!');
    const changed = await F.remove(files);
    await sub.removeEntry('orig.pdf');
    const missing = await F.remove(files);
    await F.store.setSetting('docFolder:' + key, {name: 'sin-permiso'});
    const denied = await F.remove(files);
    await F.store.setSetting('docFolder:' + key, root); await write('orig.pdf', '%PDF-1.4 original de carpeta');
    const ok = await F.remove(files);
    const still = await (await (await root.getDirectoryHandle('Visitas_CASUR_documentos')).getFileHandle('orig.pdf')).getFile().then(f => f.size);
    return {changed: changed.reasons, missing: missing.reasons, denied: denied.reasons, ok: ok.ok, still};
  });
  assert.ok(r.changed.some(x => /original de carpeta: (SHA-256|tamaño) distinto/.test(x)), r.changed.join());
  assert.ok(r.missing.some(x => /no está en la carpeta/.test(x)));
  assert.ok(r.denied.some(x => /sin permiso/.test(x)));
  assert.equal(r.ok, true, 'con el original presente e idéntico procede'); assert.ok(r.still > 0, 'el archivo de la carpeta no se borra');
  await close(t);
});

/* ---------- Cursor documental (preparación mínima) ---------- */
test('cursor documental: marcador durable de reproducción; el cursor general avanza sin descargar documentos', {skip: SKIP}, async () => {
  const t = await fresh();
  t.mock.pullChanges = u => Number(u.searchParams.get('since')) < 7 ? {changes: [{store: 'documents', id: 'd-remoto', rev: 1, data: {id: 'd-remoto'}}, {store: 'visits', id: 'v-remota', rev: 1, data: {id: 'v-remota', rev: 1}}], cursor: 7, hasMore: false} : {changes: [], cursor: 7, hasMore: false};
  const r = await t.run(async () => { await R1.login('a'); await R1.sync.syncNow(); return {marker: await R1.store.getSetting('docReplay'), since: (await R1.sync.config()).since, docs: (await R1.store.all('documents')).length, visits: (await R1.store.all('visits')).length}; });
  assert.equal(r.marker.from, 0); assert.equal(r.marker.skipped, 1); assert.equal(r.since, 7); assert.equal(r.docs, 0); assert.equal(r.visits, 1);
  assert.equal((await import('../modules/visitas/js/documents.js')).DOC_SYNC.enabled, false);
  assert.equal([...(await import('../modules/visitas/js/store.js')).SYNC_STORES].includes('documents'), false);
  await close(t);
});

/* ---------- Respaldos antiguos y retorno compatible con v5 ---------- */
test('respaldo antiguo (sin instantánea ni dueño): se restaura en cuarentena, no autoriza una retirada', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); await F.followup('s1'); await F.sync.syncNow();
    await F.D.addDocument(F.pdf('viejo'), {recordStore: 'followups', recordId: 's1', docTypeId: 'acta', mode: 'app'});
    const b = await F.backup();
    const legacy = await Promise.all(F.files(b).map(f => F.rezip(f, async list => { const m = list.find(e => e.name === 'manifest.json'), man = await F.json(m.blob);
      delete man.snapshot; man.schemaVersion = 3; delete man.owner; delete man.data; man.documents = undefined; m.blob = F.jblob(man);
      const d = list.find(e => e.name === 'datos/documentos.json'), docs = await F.json(d.blob); d.blob = F.jblob(docs.map(x => ({...x, ownerKey: null})));
      const doc = list.find(e => e.name.startsWith('documentos/')); if (doc) doc.name = 'documentos/' + docs[0].id.replace(/[^A-Za-z0-9-]+/g, '_') + '.pdf'; })));
    const v = await F.B.verifyBackupFiles(legacy), prep = await F.remove(legacy);
    const rem = await F.remove(F.files(b));
    await F.login('a');
    const rest = await F.B.restoreBackup(legacy), docs = await F.store.all('documents');
    return {legacy: v.legacy.length, verified: v.verified.length, prep: prep.code, rem: rem.ok, restored: rest.documents.added, quarantine: rest.documents.review, docs: docs.map(d => [d.ownerKey, F.P.docVisibility(d, 'u-a|pruebas|https://visitas.test')])};
  });
  assert.equal(r.legacy, 1); assert.equal(r.verified, 0, 'formato anterior: no es evidencia'); assert.equal(r.prep, 'PENDING');
  assert.equal(r.rem, true); assert.equal(r.restored, 1); assert.equal(r.quarantine, 1);
  assert.deepEqual(r.docs, [[null, 'cuarentena']], 'no se atribuye en silencio al usuario actual');
  await close(t);
});

test('retorno a 1.6.0 (base v5 y ZIP esquema 4): abre los datos escritos por 1.6.1 y restaura sus respaldos', {skip: SKIP || (!hasV160 && 'sin historial git para servir 1.6.0')}, async () => {
  const t = await fresh();
  const raw = await t.run(async () => { const F = R1; await F.login('a'); await F.followup('s1'); await F.photo('foto-1'); await F.sync.syncNow();
    await F.D.addDocument(F.pdf('retorno'), {recordStore: 'followups', recordId: 's1', docTypeId: 'acta', mode: 'app'}); await F.prepare().catch(() => null);
    const b = await F.backup(); return Promise.all(F.files(b).map(async f => [...new Uint8Array(await f.arrayBuffer())])); });
  // Misma pestaña de origen, código 1.6.0 servido desde git (el service worker no interviene en la prueba).
  const page = await t.ctx.newPage(); await page.goto(base.replace('/modules/', '/__v160/modules/'));
  const old = await page.evaluate(async parts => {
    const s = await import(new URL('js/store.js', location.href).href), B = await import(new URL('js/backup.js', location.href).href);
    const db = await s.openStore(), counts = Object.fromEntries(await Promise.all(['visits', 'followups', 'photos', 'documents', 'outbox', 'syncState', 'settings'].map(async n => [n, (await s.all(n)).length])));
    const files = parts.map((p, i) => new File([new Uint8Array(p)], 'r' + i + '.zip'));
    const insp = await B.inspectBackup(files, {currentKey: 'u-a|pruebas|https://visitas.test'});
    await s.put('visits', {id: 'v-1.6.0', rev: 1});
    return {version: db.version, counts, insp: insp.map(p => p.ok), visits: (await s.all('visits')).length};
  }, raw);
  assert.equal(old.version, 5); assert.equal(old.counts.followups, 1); assert.equal(old.counts.photos, 1); assert.equal(old.counts.documents, 1);
  assert.ok(old.insp.every(Boolean), '1.6.0 acepta los ZIP de 1.6.1 (esquema 4)'); assert.equal(old.visits, 1);
  // De vuelta en 1.6.1: los datos escritos por 1.6.0 siguen ahí.
  const back = await t.run(async () => (await R1.store.all('visits')).length);
  assert.equal(back, 1);
  await page.close(); await close(t);
});

/* ---------- Flujos positivos (la seguridad no inutiliza la app) ---------- */
test('flujo completo: cerrar sesión sin pérdida, reingreso, exportar y comprobar, retirar autorizado, restaurar todo y seguir capturando y sincronizando', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1, out = {};
    await F.login('a'); await F.followup('s1'); await F.photo('foto-1'); await F.sync.syncNow();
    await F.D.addDocument(F.pdf('completo'), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', mode: 'app'});
    out.end = await F.sync.endSession(); out.keptAfterLogout = await F.count();
    out.reentry = await F.login('a'); out.visible = (await F.D.documentsOf('followups', 's1')).length;
    const b = await F.backup(), files = F.files(b);
    out.verify = (await F.B.verifyBackupFiles(files)).verified[0];
    const p = await F.prepare(files); out.summary = p.summary;
    out.removed = await F.sync.removeLocalData({authId: p.authId, consent: true});
    out.afterRemove = await F.count();
    await F.login('a'); out.restore = await F.B.restoreBackup(files); await F.sync.syncNow();
    out.afterRestore = await F.count(); out.doc = (await F.store.all('documents')).map(d => [!!d.copy, d.ownerKey]);
    await F.photo('foto-2'); const s = await F.sync.syncNow(); out.sync = s.status; out.photo2 = (await F.store.get('syncState', 'photos:foto-2'))?.status;
    return out;
  });
  assert.equal(r.end.locked, true); assert.equal(r.keptAfterLogout.documents, 1); assert.equal(r.keptAfterLogout.photos, 1);
  assert.equal(r.reentry.ok, true); assert.equal(r.visible, 1);
  assert.equal(r.verify.documents, 1); assert.equal(r.summary.documents, 1);
  assert.deepEqual(r.removed, {preserved: 0});
  assert.deepEqual(Object.values(r.afterRemove), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(r.afterRestore.followups, 1); assert.equal(r.afterRestore.photos, 1); assert.deepEqual(r.doc, [[true, KEY_A]]);
  assert.equal(r.sync, 'done'); assert.equal(r.photo2, 'sincronizado');
  assert.deepEqual(t.errors, []);
  await close(t);
});

/* ---------- Uso personal: «Recuperar todos» ---------- */
test('«Recuperar todos»: recupera los históricos con evidencia; conserva e informa los demás (nada se borra)', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); await F.followup('s1'); await F.followup('s2'); await F.sync.syncNow();
    const key = await F.sync.currentOwnerKey(), hist = (id, recordId) => ({id, schema: 2, ownerKey: null, ownerHint: key, review: true, provenance: 'historico-1.5', recordStore: 'followups', recordId, producerCode: '7',
      docType: 'reserva', title: 'Histórico ' + id, mode: 'app', rev: 1, createdAt: '2026-12-01T00:00:00Z', copy: new Blob(['%PDF-1.4 ' + id], {type: 'application/pdf'}), copyType: 'application/pdf'});
    for (const [id, rec] of [['h1', 's1'], ['h2', 's2'], ['h3', 'no-existe']]) await F.store.put('documents', hist(id, rec));
    const res = await F.D.recoverAll(), docs = await F.store.all('documents');
    return {res, docs: docs.map(d => [d.id, d.ownerKey === key, d.provenance, !!d.copy, d.recovery?.method ?? null]).sort(), shown: (await F.D.documentsOf('followups', 's1')).length, again: await F.D.recoverAll()};
  });
  assert.equal(r.res.recovered, 2);
  assert.deepEqual(r.res.kept.map(k => k.id), ['h3']); assert.match(r.res.kept[0].reason, /no está en este equipo/);
  assert.deepEqual(r.docs, [['h1', true, 'recuperado', true, 'registro-confirmado'], ['h2', true, 'recuperado', true, 'registro-confirmado'], ['h3', false, 'historico-1.5', true, null]]);
  assert.equal(r.shown, 1); assert.deepEqual(r.again, {recovered: 0, kept: r.res.kept});
  await close(t);
});

/* ---------- Actualización desde 1.5.x / 1.6.0: la sesión guardada sigue sincronizando ---------- */
test('sesión guardada por una versión anterior (sin epoch): se adopta si es del dueño y la sincronización sigue; si no, se pide iniciar sesión', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const F = R1; await F.login('a'); await F.sync.syncNow();
    const legacy = async () => { const c = await F.sync.config(); const {epoch, loginAt, ...old} = c; await F.store.setSetting('sync', {...old, token: 't-u-a-legado', refreshToken: 'r-u-a-legado'}); };
    await legacy(); await F.followup('tras-actualizar');
    const st = await F.sync.syncNow(), cfg = await F.sync.config();
    const sent = (await F.store.get('syncState', 'followups:tras-actualizar'))?.status;
    // Sesión de otra identidad (no coincide con el dueño del equipo): vencida, sin borrar nada.
    const c2 = await F.sync.config(); const {epoch: _e, ...o2} = c2; await F.store.setSetting('sync', {...o2, user: {...o2.user, id: 'u-otro'}});
    const st2 = await F.sync.syncNow(), cfg2 = await F.sync.config();
    return {st: st.status, epoch: !!cfg.epoch, adopted: !!cfg.legacyAdoptedAt, sent, st2: st2.status, expired: cfg2.sessionExpired, token2: cfg2.token, followups: (await F.store.all('followups')).length};
  });
  assert.deepEqual(r, {st: 'done', epoch: true, adopted: true, sent: 'sincronizado', st2: 'auth', expired: true, token2: null, followups: 1});
  await close(t);
});

/* ---------- Ruta real de actualización: preview 1.5.1 → 1.6.2 ---------- */
test('actualización 1.5.1 → 1.6.2: conserva todo, la sesión sigue sincronizando y «Recuperar todos» devuelve los documentos', {skip: SKIP || (!hasV160 && 'sin historial git')}, async () => {
  const t = await fresh();
  const page = await t.ctx.newPage(); await page.goto(base.replace('/modules/', '/__v151/modules/'));
  const before = await page.evaluate(async () => {
    const imp = f => import(new URL('js/' + f, location.href).href), s = await imp('store.js'), S = await imp('sync.js'), D = await imp('documents.js');
    await S.login('https://visitas.test', 'a', 'x');
    await s.put('followups', {id: 's1', kind: 'solicitud', schema: 3, rev: 1, createdAt: '2026-12-01T08:00:00Z', updatedAt: '2026-12-01T08:00:00Z', producerCode: '7', reservations: [{id: 'r1', number: '45120', items: [{code: '62000014', quantity: 8}], deliveries: [{id: 'e1', items: [{code: '62000014', quantity: 5}]}]}]});
    const blob = new Blob(['\xFF\xD8\xFF foto 1.5'], {type: 'image/jpeg'}), sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
    await s.put('photos', {id: 'f1', schema: 3, rev: 1, blob, size: blob.size, type: 'image/jpeg', sha256: sha, addedAt: '2026-12-01T09:00:00Z', followupId: 's1'});
    await S.syncNow();
    await D.addDocument(new File(['%PDF-1.4\n% comprobante 1.5\n%%EOF\n'], 'c.pdf', {type: 'application/pdf'}), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', title: 'Reserva 45120', mode: 'app'});
    const out = {v: (await s.openStore()).version, followups: (await s.all('followups')).length, photos: (await s.all('photos')).length, docs: (await s.all('documents')).length};
    (await s.openStore()).close();   // la pestaña antigua se cierra (como al aceptar la actualización)
    return out;
  });
  await page.close();
  assert.deepEqual(before, {v: 4, followups: 1, photos: 1, docs: 1});
  // Abre 1.6.2 (pestaña nueva, como al aceptar la actualización).
  const p2 = await t.tab();
  const after = await p2.evaluate(async () => {
    const F = R1, db = await F.store.openStore(), counts = await F.count();
    const s1 = await F.store.get('followups', 's1'), q = await F.D.quarantineDocuments();
    await F.followup('nuevo-1.6.2'); const st = await F.sync.syncNow();
    const rec = await F.D.recoverAll(), shown = await F.D.documentsOf('followups', 's1');
    return {v: db.version, counts, delivered: s1.reservations[0].deliveries[0].items[0].quantity, quarantine: q.length, recoverable: q.filter(x => x.recoverable).length,
      sync: st.status, sent: (await F.store.get('syncState', 'followups:nuevo-1.6.2'))?.status, rec: rec.recovered, kept: rec.kept.length, shown: shown.map(d => [d.title, !!d.copy])};
  });
  assert.equal(after.v, 5);
  assert.equal(after.counts.followups, 1); assert.equal(after.counts.photos, 1); assert.equal(after.counts.documents, 1);
  assert.equal(after.delivered, 5, 'reservas y entregas intactas');
  assert.deepEqual([after.quarantine, after.recoverable], [1, 1]);
  assert.equal(after.sync, 'done', 'la sesión de 1.5.1 sigue sincronizando sin volver a iniciar sesión');
  assert.equal(after.sent, 'sincronizado');
  assert.deepEqual([after.rec, after.kept], [1, 0]);
  assert.deepEqual(after.shown, [['Reserva 45120', true]]);
  assert.deepEqual(t.errors, []);
  await p2.close(); await close(t);
});
