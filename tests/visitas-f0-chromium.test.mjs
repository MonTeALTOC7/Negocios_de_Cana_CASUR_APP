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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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
    if (u.pathname === '/auth/logout') return route.fulfill({status: 204, body: ''});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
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
    // Retirada F0-R1: preparar (reautenticación + ZIP en el flujo) → consentimiento → retirar.
    window.F0.prepare = (files = [], u = 'a') => window.F0.sync.prepareRemoval({files, username: u, password: 'x'});
    window.F0.remove = async (files = [], u = 'a') => { const p = await window.F0.prepare(files, u).catch(e => ({error: e})); if (p.error) return {ok: false, code: p.error.code, message: p.error.message}; if (!p.ok) return {ok: false, code: 'PENDING', verdict: p.verdict, docs: p.verdict.blockers.filter(b => b.store === 'documents').length};
      return window.F0.sync.removeLocalData({authId: p.authId, consent: true}).then(r => ({ok: true, ...r}), e => ({ok: false, code: e.code, message: e.message})); };
    window.F0.followup = async (id, extra = {}) => { await window.F0.store.put('followups', {id, kind: 'solicitud', schema: 3, rev: 1, createdAt: '2026-12-10T08:00:00Z', updatedAt: '2026-12-10T08:00:00Z', producerCode: '7', producerName: 'Productor QA', ...extra}); };
  });
  return {ctx, page, errors, run: (fn, arg) => page.evaluate(fn, arg)};
}
const close = async t => { await t.ctx.close(); };

test('migración v4 → v5: conserva visitas, hallazgos, seguimientos, solicitudes con reservas y entregas, fotos, documentos, cola y ajustes', {skip: SKIP}, async () => {
  const t = await fresh();
  // Base 1.5.x (DB_VERSION 4) creada con la API cruda, como la dejó 1.5.6.
  await t.run(async () => {
    await new Promise((ok, ko) => { const r = indexedDB.open('casur-visitas', 4); r.onupgradeneeded = () => { const db = r.result;
      for (const [n, k] of [['visits', 'id'], ['findings', 'id'], ['followups', 'id'], ['photos', 'id'], ['backups', 'id'], ['documents', 'id'], ['settings', 'key'], ['outbox', 'key'], ['syncState', 'key']]) db.createObjectStore(n, {keyPath: k}); };
      r.onsuccess = () => { const db = r.result, tx = db.transaction(db.objectStoreNames, 'readwrite'), s = n => tx.objectStore(n);
        s('visits').put({id: 'v1', schema: 2, rev: 3, producer: {code: '7'}, status: 'cerrada'});
        s('findings').put({id: 'h1', schema: 3, rev: 1, visitId: 'v1', producerCode: '7'});
        s('followups').put({id: 's1', schema: 3, kind: 'solicitud', rev: 4, reservations: [{id: 'r1', number: '45120', items: [{code: '62000014', quantity: 8}], deliveries: [{id: 'e1', items: [{code: '62000014', quantity: 5}]}]}]});
        s('photos').put({id: 'p1', schema: 3, rev: 1, blob: new Blob(['jpeg-bytes'], {type: 'image/jpeg'}), sha256: 'x', size: 10});
        s('documents').put({id: 'documento-app', schema: 1, recordStore: 'followups', recordId: 's1', mode: 'app', rev: 1, copy: new Blob(['%PDF-1.4 app'], {type: 'application/pdf'}), copySha256: 'c', copyType: 'application/pdf', createdAt: '2026-12-01T00:00:00Z'});
        s('documents').put({id: 'documento-carpeta', schema: 1, recordStore: 'followups', recordId: 's1', mode: 'carpeta', rev: 1, copy: null, thumb: new Blob(['t'], {type: 'image/jpeg'}), folderPath: 'Visitas_CASUR_documentos/x.jpg', createdAt: '2026-12-02T00:00:00Z'});
        s('documents').put({id: 'documento-hibrido', schema: 1, recordStore: 'followups', recordId: 's1', mode: 'hibrido', rev: 2, copy: new Blob(['jpg']), folderPath: 'Visitas_CASUR_documentos/y.pdf', createdAt: '2026-12-03T00:00:00Z'});
        s('outbox').put({key: 'visits:v1', store: 'visits', id: 'v1', status: 'pendiente'});
        s('syncState').put({key: 'findings:h1', status: 'sincronizado', remoteRev: 1});
        s('settings').put({key: 'deviceOwner', value: {id: 'u-a', name: 'A', environment: 'pruebas', endpoint: 'https://visitas.test'}});
        s('settings').put({key: 'docFolder', value: {name: 'carpeta-1.5'}}); s('settings').put({key: 'favorites', value: ['riego']}); s('settings').put({key: 'deviceId', value: 'dispositivo-1'});
        tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = () => ko(tx.error); }; r.onerror = () => ko(r.error); });
  });
  // Actualización interrumpida: la transacción de actualización se aborta → la base sigue en v4, intacta.
  const aborted = await t.run(async () => { globalThis.__VISITAS_ABORT_UPGRADE__ = true; try { await F0.store.openStore(); return 'abrió'; } catch (e) { return e?.name || 'error'; } finally { globalThis.__VISITAS_ABORT_UPGRADE__ = false; } });
  assert.notEqual(aborted, 'abrió');
  const still4 = await t.run(() => new Promise(ok => { const r = indexedDB.open('casur-visitas'); r.onsuccess = () => { const v = r.result.version, n = r.result.objectStoreNames.length; r.result.close(); ok({v, n}); }; }));
  assert.deepEqual(still4, {v: 4, n: 9}, 'la actualización interrumpida no cambia nada');
  // Actualización normal.
  const after = await t.run(async () => {
    const db = await F0.store.openStore(), docs = await F0.store.all('documents');
    return {version: db.version, counts: await F0.count(), s1: await F0.store.get('followups', 's1'), photo: (await F0.store.get('photos', 'p1')).blob.size,
      docs: docs.map(d => ({id: d.id, schema: d.schema, ownerKey: d.ownerKey, ownerHint: d.ownerHint, review: d.review, hasCopy: !!d.copy, hasThumb: !!d.thumb, folderPath: d.folderPath, rev: d.rev})),
      legacy: await F0.store.getSetting('docFolderLegacy'), docFolder: await F0.store.getSetting('docFolder'), fav: await F0.store.getSetting('favorites'), outbox: await F0.store.get('outbox', 'visits:v1'), idx: [...db.transaction('documents').objectStore('documents').indexNames]};
  });
  assert.equal(after.version, 5);
  assert.deepEqual(after.counts, {visits: 1, findings: 1, followups: 1, photos: 1, documents: 3, backups: 0, outbox: 1, syncState: 1});
  assert.equal(after.s1.reservations[0].deliveries[0].items[0].quantity, 5, 'reservas y entregas intactas');
  assert.equal(after.photo, 10, 'foto original intacta');
  for (const d of after.docs) { assert.equal(d.schema, 2); assert.equal(d.ownerKey, null, 'nunca atribuido al dueño actual'); assert.equal(d.ownerHint, 'u-a|pruebas|https://visitas.test'); assert.equal(d.review, true); }
  assert.deepEqual(after.docs.map(d => [d.id, d.hasCopy, d.hasThumb, d.folderPath, d.rev]), [['documento-app', true, false, undefined, 1], ['documento-carpeta', false, true, 'Visitas_CASUR_documentos/x.jpg', 1], ['documento-hibrido', true, false, 'Visitas_CASUR_documentos/y.pdf', 2]]);
  assert.equal(after.legacy.ownerHint, 'u-a|pruebas|https://visitas.test'); assert.deepEqual(after.docFolder, {name: 'carpeta-1.5'}, 'la carpeta anterior no se borra ni se reutiliza sola');
  assert.deepEqual(after.fav, ['riego']); assert.ok(after.outbox); assert.ok(after.idx.includes('ownerKey'));
  // Documentos históricos: en CUARENTENA para su dueño probable (no se muestra su contenido ni se atribuyen solos).
  const vis = await t.run(async () => ({shown: (await F0.D.documentsOf('followups', 's1')).length, quarantine: (await F0.D.quarantineDocuments()).length}));
  assert.deepEqual(vis, {shown: 0, quarantine: 3}, 'el dueño probable no ve su contenido: cuarentena');
  // Compatibilidad hacia adelante: una base v6 (retorno desde una versión futura) se abre sin tocarla.
  await t.run(() => { F0.store.openStore().then(db => db.close()); });
  await close(t);
  const t2 = await fresh();
  const fwd = await t2.run(async () => {
    await new Promise(ok => { const r = indexedDB.open('casur-visitas', 6); r.onupgradeneeded = () => { for (const [n, k] of [['visits', 'id'], ['findings', 'id'], ['followups', 'id'], ['photos', 'id'], ['backups', 'id'], ['documents', 'id'], ['settings', 'key'], ['outbox', 'key'], ['syncState', 'key'], ['futuro', 'id']]) r.result.createObjectStore(n, {keyPath: k}); }; r.onsuccess = () => { r.result.close(); ok(); }; });
    const db = await F0.store.openStore(); await F0.store.put('visits', {id: 'v9', rev: 1}); return {v: db.version, n: (await F0.store.all('visits')).length};
  });
  assert.deepEqual(fwd, {v: 6, n: 1});
  await close(t2);
});

test('migración desde 1.0 (VC01, v1) hasta v5 en un paso', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    await new Promise(ok => { const q = indexedDB.open('casur-visitas', 1); q.onupgradeneeded = () => { for (const n of ['visits', 'photos', 'backups']) q.result.createObjectStore(n, {keyPath: 'id'}); q.result.createObjectStore('settings', {keyPath: 'key'}); };
      q.onsuccess = () => { const tx = q.result.transaction('visits', 'readwrite'); tx.objectStore('visits').put({id: 'v1', producer: {code: '7'}, findings: [{id: 'h1', text: 'Maleza', category: 'Malezas'}], startedAt: '2025-01-01', status: 'cerrada'}); tx.oncomplete = () => { q.result.close(); ok(); }; }; });
    const db = await F0.store.openStore();
    return {v: db.version, findings: (await F0.store.all('findings')).map(f => f.category), visit: (await F0.store.get('visits', 'v1')).schema, docs: (await F0.store.all('documents')).length};
  });
  assert.deepEqual(r, {v: 5, findings: ['malezas'], visit: 2, docs: 0});
  await close(t);
});

test('aislamiento: equipo con SOLO documentos, primera sesión, sesión vencida, otro servidor, otro entorno, bloqueo de acceso', {skip: SKIP}, async () => {
  const t = await fresh();
  // Primera sesión: documentos creados sin sesión quedan en revisión; no se atribuyen solos.
  const first = await t.run(async () => {
    await F0.followup('s1'); const d = await F0.D.addDocument(F0.pdf('sin-sesion'), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', mode: 'app'});
    const l = await F0.login('a'); const doc = await F0.store.get('documents', d.id);
    return {l, ownerKey: doc.ownerKey, review: doc.review, visible: (await F0.D.documentsOf('followups', 's1')).length, eligible: F0.P.docSyncEligible(doc, await F0.sync.currentOwnerKey())};
  });
  assert.equal(first.l.ok, true); assert.equal(first.l.review, 1); assert.equal(first.ownerKey, null); assert.equal(first.review, true); assert.equal(first.visible, 0, 'cuarentena: sin contenido a la vista'); assert.equal(first.eligible, false);
  // «Es mío» ya no existe; la recuperación exige evidencia: el registro vinculado confirmado por el servidor para esta identidad.
  const confirmed = await t.run(async () => {
    const [q] = await F0.D.quarantineDocuments(), before = await F0.D.recoverDocument(q.id).then(() => 'recuperado', e => e.message), oldApi = await F0.D.confirmOwnership(q.id).then(() => 'ok', e => 'rechazado');
    await F0.sync.syncNow(); const after = await F0.D.recoverDocument(q.id); return {before, oldApi, ownerKey: after.ownerKey, trace: after.recovery?.method, provenance: after.provenance};
  });
  assert.match(confirmed.before, /todavía no está confirmado/); assert.equal(confirmed.oldApi, 'rechazado');
  assert.equal(confirmed.ownerKey, 'u-a|pruebas|https://visitas.test', 'solo con evidencia de procedencia'); assert.equal(confirmed.trace, 'registro-confirmado'); assert.equal(confirmed.provenance, 'recuperado');
  // Reproducción de la mezcla de usuarios: equipo con SOLO documentos (sin registros, cola vacía) → B NO entra.
  const mix = await t.run(async () => {
    await F0.store.putMany([['followups', {id: 's1', deletedAt: null, rev: 1}]], {fromSync: true});
    for (const s of ['followups', 'outbox', 'syncState']) { const db = await F0.store.openStore(); await new Promise(ok => { const tx = db.transaction(s, 'readwrite'); tx.objectStore(s).clear(); tx.oncomplete = ok; }); }
    const detail = await F0.sync.localDataDetail(); const end = await F0.sync.endSession();
    const lock = await F0.sync.lockState(), hidden = (await F0.D.documentsOf('followups', 's1')).length;
    const b = await F0.login('b'); return {detail, end, lock: lock.locked, hidden, b, docs: (await F0.store.all('documents')).length, backupLocked: await F0.B.buildBackup().then(() => 'generó', e => e.message)};
  });
  assert.equal(mix.detail.documents, 1); assert.equal(mix.end.locked, true); assert.equal(mix.lock, true);
  assert.equal(mix.hidden, 0, 'con acceso bloqueado no se muestra nada');
  assert.equal(mix.b.ok, false); assert.equal(mix.b.code, 'OTHER_OWNER'); assert.equal(mix.docs, 1, 'nada se borró');
  assert.match(mix.backupLocked, /bloqueado/);
  // Otro servidor y otro entorno del mismo usuario: también otra identidad.
  const other = await t.run(async () => ({endpoint: await F0.login('a', 'https://otro.visitas.test'), env: await F0.login('a@prod')}));
  assert.equal(other.endpoint.ok, false); assert.equal(other.endpoint.code, 'OTHER_OWNER');
  assert.equal(other.env.ok, false); assert.equal(other.env.code, 'OTHER_OWNER');
  // El mismo usuario desbloquea; la sesión vencida se cierra sin red y sin borrar nada.
  globalThis.__F0_OFFLINE__ = false;
  const same = await t.run(async () => { const r = await F0.login('a'); const visible = (await F0.D.documentsOf('followups', 's1')).length; return {r, visible, lock: (await F0.sync.lockState()).locked}; });
  assert.equal(same.r.ok, true); assert.equal(same.lock, false); assert.equal(same.visible, 1);
  globalThis.__F0_OFFLINE__ = true;
  const expired = await t.run(async () => { const c = await F0.sync.config(); await F0.store.setSetting('sync', {...c, token: null, refreshToken: null, sessionExpired: true});
    const r = await F0.sync.endSession(); return {r, cfg: await F0.sync.config(), docs: (await F0.store.all('documents')).length}; }).catch(e => ({error: e.message}));
  globalThis.__F0_OFFLINE__ = false;
  assert.equal(expired.r.locked, true); assert.equal(expired.cfg.token, null); assert.equal(expired.cfg.refreshToken, null); assert.equal(expired.docs, 1);
  assert.deepEqual(t.errors, []);
  await close(t);
});

test('barrera de retirada: exige ZIP comprobado en el flujo, un ZIP solo generado no protege, y resiste otra pestaña que escribe', {skip: SKIP}, async () => {
  const t = await fresh();
  const r1 = await t.run(async () => {
    await F0.login('a'); await F0.followup('s1'); await F0.sync.syncNow();
    await F0.D.addDocument(F0.pdf('doc-1'), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', mode: 'app'});
    const blocked = await F0.remove([]);
    const b = await F0.B.buildBackup({scope: 'all'}); await F0.B.markExported(b);
    const generatedOnly = await F0.remove([]);   // generado (y aunque se compruebe después) no basta: el ZIP se elige en el flujo
    window.__parts = b.parts.map(p => new File([p.blob], p.name, {type: 'application/zip'}));
    const v = await F0.B.verifyBackupFiles(window.__parts), historicalOnly = await F0.remove([]);
    const p = await F0.prepare(window.__parts), noConsent = await F0.sync.removeLocalData({authId: p.authId}).then(() => 'borró', e => e.code);
    window.__auth = p.authId;
    return {blocked: {code: blocked.code, docs: blocked.docs}, generatedOnly: generatedOnly.code, historicalOnly: historicalOnly.code, v: v.verified[0], prepared: p.ok, noConsent, counts: await F0.count()};
  });
  assert.deepEqual(r1.blocked, {code: 'PENDING', docs: 1}); assert.equal(r1.generatedOnly, 'PENDING', 'un ZIP generado no protege');
  assert.equal(r1.historicalOnly, 'PENDING', 'una comprobación histórica no reemplaza la del flujo');
  assert.equal(r1.v.documents, 1); assert.equal(r1.v.copies, 1); assert.equal(r1.prepared, true); assert.equal(r1.noConsent, 'CONSENT');
  // Otra pestaña agrega un documento ENTRE la autorización y el borrado: la autorización queda anulada (generación).
  const tab2 = await t.ctx.newPage(); await tab2.goto(base);
  await tab2.evaluate(async () => { const D = await import(new URL('js/documents.js', location.href).href);
    await D.addDocument(new File(['%PDF-1.4\n% pestaña 2\n%%EOF'], 'p2.pdf', {type: 'application/pdf'}), {recordStore: 'followups', recordId: 's1', docTypeId: 'otro', mode: 'app'}); });
  const raced = await t.run(async () => ({wipe: await F0.sync.removeLocalData({authId: __auth, consent: true}).then(() => 'borró', e => e.code), docs: (await F0.store.all('documents')).length,
    reuse: await F0.sync.removeLocalData({authId: __auth, consent: true}).then(() => 'borró', e => e.code)}));
  assert.deepEqual(raced, {wipe: 'AUTH_INVALID', docs: 2, reuse: 'AUTH_INVALID'}, 'la escritura de la otra pestaña anula la autorización; no se reutiliza');
  // Escrituras simultáneas reales: el documento de la otra pestaña nunca se pierde (o se rechaza explícitamente).
  const sim = await Promise.all([
    t.run(async () => { const b = await F0.B.buildBackup({scope: 'all'}); await F0.B.markExported(b); const r = await F0.remove(b.parts.map(p => new File([p.blob], p.name))); return r.ok ? 'borró' : r.code; }),
    tab2.evaluate(async () => { const D = await import(new URL('js/documents.js', location.href).href); await new Promise(r => setTimeout(r, 30));
      return (await D.addDocument(new File(['%PDF-1.4\n% simultaneo\n%%EOF'], 's.pdf', {type: 'application/pdf'}), {recordStore: 'followups', recordId: 's1', docTypeId: 'otro', mode: 'app'}).then(d => d.id, e => 'rechazado: ' + e.code)); }),
  ]);
  const exists = await t.run(id => F0.store.get('documents', id).then(Boolean), sim[1]);
  if (!String(sim[1]).startsWith('rechazado')) assert.equal(exists, true, `el documento escrito por la otra pestaña sigue (${sim[0]})`);
  else assert.match(sim[1], /STALE_TAB/, 'la pestaña antigua no puede escribir después de la retirada');
  // Con todo respaldado y comprobado en el flujo, la retirada procede; la carpeta (handle) de este usuario se olvida; el deviceId queda.
  const done = await t.run(async () => {
    if (!(await F0.sync.config())?.epoch) await F0.login('a');
    await F0.sync.syncNow();
    await F0.store.setSetting('docFolder:' + await F0.sync.currentOwnerKey(), {name: 'carpeta-a'});
    const b = await F0.B.buildBackup({scope: 'all'}); await F0.B.markExported(b);
    const r = await F0.remove(b.parts.map(p => new File([p.blob], p.name)));
    const keys = (await F0.store.all('settings')).map(s => s.key);
    return {r, counts: await F0.count(), keys};
  });
  assert.equal(done.r.ok, true, JSON.stringify(done.r));
  assert.deepEqual(Object.values(done.counts), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.ok(!done.keys.some(k => k.startsWith('docFolder:')), 'el acceso a la carpeta de este usuario se olvida (los archivos no se tocan)');
  assert.ok(done.keys.includes('deviceId')); assert.ok(!done.keys.includes('removalAuth'), 'autorización consumida');
  await tab2.close(); await close(t);
});

test('respaldo ZIP 4: partición con fotos y documentos, comprobación, restauración atómica, reparación, rechazo y otra identidad', {skip: SKIP}, async () => {
  const t = await fresh();
  const built = await t.run(async () => {
    await F0.login('a'); await F0.followup('s1');
    for (let i = 0; i < 4; i++) { const blob = await F0.png(['#c33', '#3c3', '#33c', '#cc3'][i], 900, 700); await F0.store.put('photos', {id: 'foto-' + i, schema: 3, rev: 1, blob, size: blob.size, type: 'image/png', originalName: 'f.png', sha256: await (await import(new URL('js/photos.js', location.href).href)).sha256(blob), addedAt: '2026-12-1' + i, backupState: 'local'}); }
    const png = await F0.D.addDocument(await F0.png('#a5c'), {recordStore: 'followups', recordId: 's1', docTypeId: 'reserva', mode: 'app'});
    const pdfs = []; for (let i = 0; i < 3; i++) pdfs.push(await F0.D.addDocument(F0.pdf('F0-UNICO-' + i, 'x'.repeat(40000)), {recordStore: 'followups', recordId: 's1', docTypeId: 'entrega', mode: 'app'}));
    const opened = await F0.D.openDocument(await F0.store.get('documents', png.id));
    const b = await F0.B.buildBackup({scope: 'all', limit: 160 * 1024}); await F0.B.markExported(b);
    window.__b = b; window.__iDoc = b.parts.findIndex(p => p.docs.some(d => d.id === pdfs[0].id && d.copySha256));
    const insp = await F0.B.inspectBackup(b.parts.map(p => new File([p.blob], p.name)), {currentKey: await F0.sync.currentOwnerKey()});
    return {png: {copyType: png.copyType, originalType: png.originalType, name: opened.name, type: opened.file.type}, parts: b.parts.map(p => ({bytes: p.bytes, limit: p.limit, oversize: p.oversize, photos: p.photoIds.length, docs: p.docs.length})),
      inspect: insp.map(p => ({ok: p.ok, docs: p.docs.map(d => d.status), photos: p.photos.map(x => x.status)}))};
  });
  assert.equal(built.png.copyType, 'image/jpeg'); assert.equal(built.png.originalType, 'image/png');
  assert.equal(built.png.name, 'Reserva #a5c_copia.jpg', 'nombre de descarga con la extensión real (P2-03)'); assert.equal(built.png.type, 'image/jpeg');
  assert.ok(built.parts.length > 1, 'varias partes');
  for (const p of built.parts) assert.ok(p.oversize || p.bytes <= p.limit, `parte de ${p.bytes} > ${p.limit}`);
  assert.ok(built.parts.filter(p => p.docs > 0).length > 1, 'documentos repartidos, no solo en la parte 1 (P2-02)');
  assert.equal(built.parts.reduce((n, p) => n + p.photos, 0), 4);
  assert.ok(built.inspect.every(p => p.ok && p.docs.every(s => s === 'ok') && p.photos.every(s => s === 'ok')));
  // Una parte con un documento dañado (bytes alterados en el ZIP) y otra con los datos alterados.
  const partsB64 = await t.run(async () => Promise.all(__b.parts.map(async p => await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(p.blob); }))));
  const bufs = partsB64.map(s => Buffer.from(s, 'base64'));
  const iDoc = await t.run(() => __iDoc), corrupt = Buffer.from(bufs[iDoc]); corrupt[corrupt.lastIndexOf('F0-UNICO-0') + 3] = 0x58;   // bytes de la copia, no la ficha
  const tampered = Buffer.from(bufs[0]); const at = tampered.indexOf('"solicitud"'); tampered[at + 9] = 0x65;   // datos/seguimientos.json: misma longitud, otro contenido
  // Retirar datos tras comprobar; volver a entrar con el mismo usuario y restaurar en un equipo vacío.
  const restored = await t.run(async ({corruptB64, tamperedB64, iDoc}) => {
    const f = (b64, name) => new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name);
    await F0.B.verifyBackupFiles(__b.parts.map(p => new File([p.blob], p.name)));
    await F0.sync.syncNow();
    const rem = await F0.remove(__b.parts.map(p => new File([p.blob], p.name))), removed = rem.ok ? 'borró' : JSON.stringify(rem);
    await F0.login('a');
    const before = await F0.count();
    const rejected = await F0.B.restoreBackup([f(tamperedB64, 'alterado.zip')]);
    const afterRejected = await F0.count();
    const r1 = await F0.B.restoreBackup([f(corruptB64, 'danado.zip')]);
    const withCopy = async () => (await F0.store.all('documents')).filter(d => d.copy).length, ficha = (await F0.store.all('documents')).filter(d => !d.copy).length;
    // Fallo de almacenamiento durante la restauración de la parte buena: nada a medias.
    const failBefore = {counts: await F0.count(), copies: await withCopy()};
    globalThis.__VISITAS_FAIL_WRITES__ = true;
    const fail = await F0.B.restoreBackup([new File([__b.parts[iDoc].blob], 'p.zip')]).then(() => 'ok', e => e.message); globalThis.__VISITAS_FAIL_WRITES__ = false;
    const failAfter = {counts: await F0.count(), copies: await withCopy()};
    const r2 = await F0.B.restoreBackup(__b.parts.map(p => new File([p.blob], p.name)));
    const docs = await F0.store.all('documents');
    return {removed, before, rejected: {parts: rejected.parts, rejected: rejected.rejected.length}, afterRejected, r1: {damaged: r1.documents.damaged.length, fichaOnly: r1.documents.fichaOnly.length}, ficha,
      r2: {repaired: r2.documents.repaired, conflicts: r2.documents.conflicts.length, photos: r2.photos.restored + r2.photos.alreadyPresent}, docs: docs.map(d => ({copy: !!d.copy, verified: !!d.copyVerifiedAt, own: d.ownerKey})),
      thumbs: docs.filter(d => d.copyType === 'image/jpeg').map(d => !!d.thumb), counts: await F0.count(), fail, failBefore, failAfter};
  }, {corruptB64: corrupt.toString('base64'), tamperedB64: tampered.toString('base64'), iDoc});
  assert.equal(restored.removed, 'borró');
  assert.deepEqual(restored.rejected, {parts: 0, rejected: 1}); assert.deepEqual(restored.afterRejected, restored.before, 'un ZIP rechazado no escribe por ninguna vía');
  assert.ok(restored.r1.damaged >= 1); assert.ok(restored.ficha >= 1, 'el dañado queda como «solo ficha», no como completo');
  assert.ok(restored.r2.repaired >= 1, 'una parte válida posterior repara la copia'); assert.equal(restored.r2.conflicts, 0);
  assert.equal(restored.docs.length, 4); assert.ok(restored.docs.every(d => d.copy && d.verified && d.own === 'u-a|pruebas|https://visitas.test'));
  assert.ok(restored.thumbs.every(Boolean), 'la miniatura se regenera'); assert.equal(restored.counts.photos, 4);
  assert.notEqual(restored.fail, 'ok'); assert.deepEqual(restored.failAfter, restored.failBefore, 'un fallo de escritura no deja la parte a medias');
  // Otra identidad: el respaldo de A se rechaza para B (sin escribir nada).
  const t2 = await fresh();
  const cross = await t2.run(async b64s => { await F0.login('b'); const r = await F0.B.restoreBackup(b64s.map((s, i) => new File([Uint8Array.from(atob(s), c => c.charCodeAt(0))], 'p' + i + '.zip'))); return {r: r.rejected.map(x => x.reason), counts: await F0.count()}; }, partsB64);
  assert.ok(cross.r.length === partsB64.length && cross.r.every(x => /otra identidad/.test(x)));
  assert.equal(cross.counts.documents + cross.counts.followups + cross.counts.photos, 0);
  assert.deepEqual(t.errors, []);
  await close(t); await close(t2);
});

test('persistencia sin conexión: los datos y el bloqueo sobreviven a recargar la página', {skip: SKIP}, async () => {
  const t = await fresh();
  await t.run(async () => { await F0.login('a'); await F0.followup('s1'); await F0.D.addDocument(F0.pdf('persist'), {recordStore: 'followups', recordId: 's1', docTypeId: 'acta', mode: 'app'}); await F0.sync.endSession(); });
  await t.page.reload();
  const r = await t.page.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href), sy = await import(new URL('js/sync.js', location.href).href);
    return {docs: (await s.all('documents')).length, lock: (await sy.lockState()).locked, cfg: !!(await sy.config())?.token}; });
  assert.deepEqual(r, {docs: 1, lock: true, cfg: false});
  await close(t);
});
