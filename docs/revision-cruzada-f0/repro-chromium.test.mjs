// HISTÓRICO — reproducciones del DEFECTO en 4444fc3 (pasar = reproducido). NO es una suite de aceptación ni la ejecuta el
// Release Gate. Ejecutar sobre un worktree de 4444fc3 (docs/VISITAS_V161_F0R1.md § 8). Aceptación: tests/visitas-f0r1-chromium.test.mjs.
// REVISIÓN CRUZADA de 4444fc3 — reproducciones (no es una suite de aprobación: cada aserción afirma un DEFECTO).
// Visitas 1.6 · F0 — Pruebas en Chromium con IndexedDB REAL (migración, aislamiento, barrera de retirada con pestañas
// concurrentes, respaldo y restauración ZIP, persistencia). El servidor de sincronización es simulado (page.route): no
// se contacta ningún servicio real. Requiere Playwright y Chromium (preinstalados en el entorno de desarrollo); si no
// están disponibles, la suite se omite y lo dice (el Release Gate de CI no los instala).
// Uso local: node --test tests/visitas-f0-chromium.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let chromium = null;
try { ({chromium} = createRequire(import.meta.url)('playwright')); } catch { /* sin Playwright */ }
const SKIP = chromium ? false : 'Playwright/Chromium no disponible: suite omitida (ejecutar localmente)';
const MIME = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.css': 'text/css'};
const SERVER = 'https://visitas.test';
let server, base, browser;

test.before(async () => {
  if (SKIP) return;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/modules/visitas/__f0.html') { res.writeHead(200, {'Content-Type': 'text/html'}); res.end('<!doctype html><meta charset="utf-8"><title>F0</title><body>F0</body>'); return; }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream'}); fs.createReadStream(file).pipe(res);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/modules/visitas/__f0.html`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

/** Contexto aislado (IndexedDB propio) con el servidor de sincronización simulado. */
async function fresh() {
  const ctx = await browser.newContext();
  await ctx.route(/^https:\/\/(otro\.)?visitas\.test\//, async route => {
    const u = new URL(route.request().url()), method = route.request().method();
    if (globalThis.__F0_OFFLINE__) return route.abort('internetdisconnected');
    if (u.pathname === '/auth/login') {
      const {username} = JSON.parse(route.request().postData() || '{}'), env = username.endsWith('@prod') ? 'produccion' : 'pruebas', id = 'u-' + username.split('@')[0];
      return route.fulfill({json: {token: 't-' + id, refreshToken: 'r-' + id, expiresAt: new Date(Date.now() + 3600e3).toISOString(), environment: env, user: {id, name: 'Técnico ' + id.slice(2).toUpperCase(), role: 'tecnico'}}});
    }
    if (u.pathname === '/auth/refresh') { globalThis.__REFRESHES__ = (globalThis.__REFRESHES__ || 0) + 1; return route.fulfill({json: {token: 't-resucitado', refreshToken: 'r-resucitado', expiresAt: new Date(Date.now() + 3600e3).toISOString()}}); }
    if (u.pathname === '/v1/changes' && method === 'POST' && globalThis.__SLOW_401__) { globalThis.__SLOW_401__ = false; globalThis.__POSTS_AFTER__ = []; await new Promise(r => setTimeout(r, 6500)); return route.fulfill({status: 401, json: {error: 'token'}}); }
    if (u.pathname === '/auth/logout') return route.fulfill({status: 204, body: ''});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    if (u.pathname === '/v1/changes' && globalThis.__POSTS_AFTER__) globalThis.__POSTS_AFTER__.push(route.request().headers().authorization);
    if (u.pathname === '/v1/changes') { const b = JSON.parse(route.request().postData()); return route.fulfill({json: {results: b.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
    if (u.pathname === '/v1/quota') return route.fulfill({json: {}});
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: 200, body: ''});   // el servidor ya tiene el original
    return route.fulfill({status: 404, body: ''});
  });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(base);
  await page.evaluate(async () => {
    const imp = f => import(new URL('js/' + f, location.href).href);
    window.F0 = {store: await imp('store.js'), sync: await imp('sync.js'), D: await imp('documents.js'), B: await imp('backup.js'), P: await imp('protection.js'), zip: await imp('zip.js')};
    window.F0.pdf = (tag, extra = '') => new File([`%PDF-1.4\n% ${tag} ${extra}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`], tag + '.pdf', {type: 'application/pdf'});
    window.F0.png = async (color, w = 1400, h = 1000) => { const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, w, h); x.fillStyle = '#000'; x.font = '80px sans-serif'; x.fillText('F0 ' + color, 40, 140);
      for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${i * 7 % 360},60%,50%)`; x.fillRect((i * 37) % w, (i * 53) % h, 30, 30); } return new File([await c.convertToBlob({type: 'image/png'})], 'Reserva ' + color + '.png', {type: 'image/png'}); };
    window.F0.count = async () => Object.fromEntries(await Promise.all(['visits', 'findings', 'followups', 'photos', 'documents', 'backups', 'outbox', 'syncState'].map(async s => [s, (await window.F0.store.all(s)).length])));
    window.F0.login = (u, endpoint = 'https://visitas.test') => window.F0.sync.login(endpoint, u, 'x').then(r => ({ok: true, review: r.review, adopted: r.adopted}), e => ({ok: false, code: e.code, message: e.message}));
    window.F0.followup = async (id, extra = {}) => { await window.F0.store.put('followups', {id, kind: 'solicitud', schema: 3, rev: 1, createdAt: '2026-12-10T08:00:00Z', updatedAt: '2026-12-10T08:00:00Z', producerCode: '7', producerName: 'Productor QA', ...extra}); };
  });
  return {ctx, page, errors, run: (fn, arg) => page.evaluate(fn, arg)};
}
const close = async t => { await t.ctx.close(); };

// Cada aserción afirma el DEFECTO de 4444fc3: «ok» = reproducido.
test('P3 · verifyBackupFiles mezcla lecturas: un ZIP con el mismo backupId y otro manifiesto completa las partes faltantes', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    await F0.login('a'); await F0.followup('s1'); await F0.sync.syncNow();
    for (let i = 0; i < 3; i++) await F0.D.addDocument(F0.pdf('doc-' + i, 'x'.repeat(3000)), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', mode: 'app'});
    const b = await F0.B.buildBackup({scope: 'all', limit: 6000}); await F0.B.markExported(b);
    const files = b.parts.map(p => new File([p.blob], p.name, {type: 'application/zip'}));
    await F0.B.verifyBackupFiles([files[0]]);                        // lectura 1: solo la parte 1 (real)
    const after1 = (await F0.store.get('backups', b.id)).verified;
    // Lectura 2: ZIP fabricado con el MISMO backupId, otro createdAt y «parts: 1» (solo manifiesto + datos copiados de la parte 1).
    const ents = await F0.zip.readStoredZip(files[0]), byName = new Map(ents.map(e => [e.name, e]));
    const m = JSON.parse(await (await byName.get('manifest.json').read()).text());
    const forged = {...m, createdAt: '2020-01-01T00:00:00.000Z', parts: 1, part: 1, photos: [], documents: []};
    const blob = await F0.zip.createStoredZip([{name: 'manifest.json', blob: new Blob([JSON.stringify(forged)])}, ...await Promise.all(Object.keys(m.data).map(async n => ({name: n, blob: await byName.get(n).read()})))]);
    const rep = await F0.B.verifyBackupFiles([new File([blob], 'otro.zip', {type: 'application/zip'})]);
    const after2 = (await F0.store.get('backups', b.id)).verified;
    return {parts: b.parts.length, after1: after1.missingParts, rejected: rep.rejected.length, after2: after2.missingParts, createdAt: (await F0.store.get('backups', b.id)).createdAt};
  });
  assert.ok(r.parts >= 2); assert.ok(r.after1.length >= 1, 'tras la parte 1 faltan partes');
  assert.equal(r.rejected, 0, 'el ZIP fabricado (otro manifiesto) no se rechaza'); assert.deepEqual(r.after2, [], 'y el respaldo pasa a «comprobado completo»');
  await close(t);
});

test('P4 · endSession con una sincronización lenta: la renovación posterior vuelve a guardar tokens en una sesión cerrada', {skip: SKIP}, async () => {
  const t = await fresh(); globalThis.__SLOW_401__ = true; globalThis.__REFRESHES__ = 0;
  const r = await t.run(async () => {
    await F0.login('a'); await F0.followup('s1', {rev: 1}); await F0.store.putMany([['followups', {...(await F0.store.get('followups', 's1')), rev: 2}]]);
    const running = F0.sync.syncNow();                     // push tarda 6,5 s y devuelve 401 → refresh
    await new Promise(r => setTimeout(r, 200));
    await F0.sync.endSession();                            // espera 5 s como máximo y cierra
    const right = await F0.store.getSetting('sync');
    await running.catch(() => {}); await new Promise(r => setTimeout(r, 500));
    const later = await F0.store.getSetting('sync');
    return {right: {token: right.token, ended: right.sessionEnded}, later: {token: later.token, refresh: later.refreshToken, ended: later.sessionEnded}, lock: !!(await F0.store.getSetting('localLock'))};
  });
  globalThis.__SLOW_401__ = false;
  assert.deepEqual(r.right, {token: null, ended: true});
  assert.equal(r.later.ended, true); assert.equal(r.later.token, 't-resucitado', 'tokens reaparecen tras cerrar sesión'); assert.ok(globalThis.__REFRESHES__ >= 1);
  assert.deepEqual(globalThis.__POSTS_AFTER__, ['Bearer t-resucitado'], 'y se envían cambios con la sesión ya cerrada'); globalThis.__POSTS_AFTER__ = null;
  await close(t);
});

test('P5 · comprobar un ZIP modifica fotos y crea entradas de cola (y la retirada vuelve a bloquearse)', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    await F0.login('a'); await F0.followup('s1');
    const blob = await (await F0.png('#3a7')).arrayBuffer(), sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', blob))].map(b => b.toString(16).padStart(2, '0')).join('');
    await F0.store.put('photos', {id: 'p1', rev: 1, followupId: 's1', sha256: sha, blob: new Blob([blob], {type: 'image/png'}), type: 'image/png', size: blob.byteLength, addedAt: '2026-12-10T08:00:00Z', backupState: 'local'});
    await F0.sync.syncNow();
    const before = {outbox: (await F0.store.all('outbox')).length, ok: (await F0.sync.removalCheck()).ok};
    const b = await F0.B.buildBackup({scope: 'all'}); await F0.B.markExported(b);
    const afterExport = (await F0.store.all('outbox')).map(o => o.key);
    await F0.B.verifyBackupFiles(b.parts.map(p => new File([p.blob], p.name)));
    const afterVerify = (await F0.store.all('outbox')).map(o => o.key), check = await F0.sync.removalCheck();
    return {before, afterExport, afterVerify, ok: check.ok, kinds: check.blockers.map(x => x.kind + ':' + x.store)};
  });
  assert.deepEqual(r.before, {outbox: 0, ok: true});
  assert.ok(r.afterExport.includes('photos:p1'), 'markExported encola la foto');
  assert.ok(r.afterVerify.includes('photos:p1'), 'verifyBackupFiles encola la foto'); assert.equal(r.ok, false); assert.ok(r.kinds.includes('cola:photos'));
  await close(t);
});

test('P7 · documento creado sin sesión: otra identidad lo ve y puede confirmarlo como suyo', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    await F0.store.put('followups', {id: 's1', kind: 'solicitud', schema: 3, rev: 1, producerCode: '7', createdAt: 'x', updatedAt: 'x'});
    const d = await F0.D.addDocument(F0.pdf('sin-sesion'), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', mode: 'app'});
    const login = await F0.login('b');                                      // B entra: no se considera ajeno
    const seen = (await F0.D.documentsOf('followups', 's1')).map(x => x.id);
    const own = await F0.D.confirmOwnership(d.id).then(x => x.ownerKey, e => 'rechazado: ' + e.message);
    return {login: login.ok, seen: seen.includes(d.id), own};
  });
  assert.equal(r.login, true); assert.equal(r.seen, true); assert.match(r.own, /^u-b\|/, 'B se atribuye un documento que no se sabe de quién es');
  await close(t);
});

test('P4b · login concurrente de A y B en dos pestañas de un equipo vacío: ambos pasan la barrera', {skip: SKIP}, async () => {
  const t = await fresh(); const tab2 = await t.ctx.newPage(); await tab2.goto(base);
  const r = await Promise.all([
    t.run(() => F0.login('a')),
    tab2.evaluate(async () => { const S = await import(new URL('js/sync.js', location.href).href); return S.login('https://visitas.test', 'b', 'x').then(() => ({ok: true}), e => ({ok: false, code: e.code})); }),
  ]);
  const owner = await t.run(async () => (await F0.store.getSetting('deviceOwner')).id);
  assert.deepEqual(r.map(x => x.ok), [true, true], 'ninguna pestaña es rechazada (la reclamación del equipo no es atómica)');
  console.log('dueño final del equipo:', owner);
  await tab2.close(); await close(t);
});
