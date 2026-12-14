// Visitas 1.6.3 · pruebas en Chromium con IndexedDB REAL y el Maestro REAL del repositorio:
//  - instantánea por alcance en TODAS las fincas (Pansaco, San Jerónimo y las demás) bajo el límite del servidor;
//  - una visita pendiente por «Registro demasiado grande» (formato 1, como la dejó 1.6.2) se recupera: se compacta en
//    sitio, se reintenta con el MISMO id, sin duplicados, y la instantánea original queda archivada en el teléfono;
//  - el resumen de sincronización identifica los errores (tipo, productor, finca, suerte, fecha y motivo).
// El servidor es simulado (page.route) y aplica el mismo límite que la base (65 536 bytes). Requiere Playwright/Chromium.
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
let server, base, browser;

test.before(async () => {
  if (SKIP) return;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/modules/visitas/__163.html') { res.writeHead(200, {'Content-Type': 'text/html'}); res.end('<!doctype html><meta charset="utf-8"><title>163</title><body>163</body>'); return; }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': MIME[path.extname(file)] || 'application/octet-stream'}); fs.createReadStream(file).pipe(res);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/modules/visitas/__163.html`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); server?.close(); });

async function fresh() {
  const ctx = await browser.newContext(), mock = {received: [], stored: new Map(), seq: 0};
  await ctx.route(/^https:\/\/visitas\.test\//, async route => {
    const req = route.request(), u = new URL(req.url()), method = req.method();
    if (u.pathname === '/auth/login') return route.fulfill({json: {token: 't-a', refreshToken: 'r-a', expiresAt: new Date(Date.now() + 3600e3).toISOString(), environment: 'pruebas', user: {id: 'u-a', name: 'Carlos', role: 'tecnico'}}});
    if (u.pathname === '/auth/logout') return route.fulfill({status: 204, body: ''});
    if (u.pathname === '/v1/quota') return route.fulfill({json: {}});
    if (u.pathname === '/v1/changes' && method === 'GET') {
      const since = Number(u.searchParams.get('since') || 0), changes = [...mock.stored.values()].filter(c => c.seq > since);
      return route.fulfill({json: {changes, cursor: Math.max(since, ...changes.map(c => c.seq)), hasMore: false}});
    }
    if (u.pathname === '/v1/changes') {
      const b = JSON.parse(req.postData());
      return route.fulfill({json: {results: b.changes.map(c => {
        const bytes = Buffer.byteLength(JSON.stringify(c.data)); mock.received.push({store: c.store, id: c.id, rev: c.rev, bytes, keys: Object.keys(c.data)});
        if (bytes > 65536) return {store: c.store, id: c.id, status: 'error', message: 'Registro demasiado grande'};   // mismo límite que la base
        mock.stored.set(`${c.store}:${c.id}`, {store: c.store, id: c.id, rev: c.rev, data: c.data, seq: ++mock.seq});
        return {store: c.store, id: c.id, status: 'ok', remoteRev: c.rev};
      })}});
    }
    return route.fulfill({status: 404, body: ''});
  });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(base);
  await page.evaluate(async () => {
    const imp = f => import(new URL('js/' + f, location.href).href);
    window.T = {store: await imp('store.js'), sync: await imp('sync.js'), M: await imp('maestro.js'), S: await imp('snapshot.js'), A: await imp('agro.js'), model: await imp('model.js')};
  });
  return {ctx, page, mock, errors, run: (fn, arg) => page.evaluate(fn, arg)};
}

test('instantánea por alcance con el Maestro real: todas las fincas caben; fichas idénticas en Pansaco y San Jerónimo', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const {M, S, A} = T, {reader, resolution} = await M.maestro(), out = {farms: 0, over: [], truncated: [], sizes: {}, diffs: 0};
    for (const f of reader.farms()) {
      const keys = reader.lotsOf(f.code).map(x => x.key); if (!keys.length) continue; out.farms++;
      for (const [scope, lotKeys] of [['finca', []], ['suertes', keys.slice(0, 1)], ['suertes', keys.slice(0, 5)], ['suertes', keys]]) {
        const s = S.snapshotFor(reader, resolution, f.code, {scope, lotKeys}), b = S.jsonBytes(s);
        if (b > S.SNAPSHOT_BUDGET) out.over.push([f.code, scope, lotKeys.length, b]); if (s.truncated) out.truncated.push(f.code);
        if (S.snapshotRecords(s).length !== (scope === 'finca' ? keys.length : lotKeys.length)) out.over.push([f.code, scope, 'registros']);
      }
    }
    for (const [code, name] of [['993', 'pansaco'], ['2', 'sanjeronimo']]) {
      const keys = reader.lotsOf(code).map(x => x.key), v1 = {records: reader.lotsOf(code).map(S.snapshotRecord)};
      const fin = S.snapshotFor(reader, resolution, code, {scope: 'finca'}), one = S.snapshotFor(reader, resolution, code, {scope: 'suertes', lotKeys: [keys[21]]});
      out.sizes[name] = {lots: keys.length, antes: S.jsonBytes(v1), finca: S.jsonBytes(fin), unaSuerte: S.jsonBytes(one), varias: S.jsonBytes(S.snapshotFor(reader, resolution, code, {scope: 'suertes', lotKeys: keys.slice(0, 5)}))};
      for (const r of v1.records) { const h = S.snapshotRecordOf(fin, r.key); for (const at of ['2026-11-20T15:00:00Z', '2026-01-10T15:00:00Z']) { const a = A.agroCard(r, at), b = A.agroCard(h, at); delete a.planting; delete b.planting; if (JSON.stringify(a) !== JSON.stringify(b)) out.diffs++; } }
      out.sizes[name].lotCodes = S.snapshotLotCodes(fin).length;
      // Copia completa (suertes visitadas): igual al registro del Maestro, campo por campo (ignorando nulos/ausentes).
      const norm = v => JSON.stringify(v, (k, x) => x === null ? undefined : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x);
      const all = S.snapshotFor(reader, resolution, code, {scope: 'suertes', lotKeys: keys.slice(0, 5)});
      for (const k of keys.slice(0, 5)) if (norm(S.snapshotRecordOf(all, k)) !== norm(v1.records.find(x => x.key === k))) out.fullDiffs = (out.fullDiffs || 0) + 1;
    }
    return out;
  });
  assert.ok(r.farms >= 90, `fincas evaluadas: ${r.farms}`);
  assert.deepEqual(r.over, []); assert.deepEqual(r.truncated, []); assert.equal(r.diffs, 0); assert.equal(r.fullDiffs || 0, 0, 'copia completa idéntica');
  assert.ok(r.sizes.pansaco.antes > 65000 && r.sizes.pansaco.lots === 49, JSON.stringify(r.sizes.pansaco));
  assert.ok(r.sizes.pansaco.finca < 20000 && r.sizes.pansaco.unaSuerte < 4000, JSON.stringify(r.sizes.pansaco));
  assert.ok(r.sizes.sanjeronimo.lots === 98 && r.sizes.sanjeronimo.finca < 40000 && r.sizes.sanjeronimo.lotCodes === 98, JSON.stringify(r.sizes.sanjeronimo));
  console.log('# tamaños (bytes JSON):', JSON.stringify(r.sizes));
  assert.deepEqual(t.errors, []); await t.ctx.close();
});

test('Pansaco · Hacienda 993 · Suerte 22 pendiente por tamaño: se recupera sin pérdida ni duplicados', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const {store, sync, M, S} = T, {reader, resolution} = await M.maestro(), farm = reader.farm('993');
    await sync.login('https://visitas.test', 'a', 'x');
    // Visita tal como la guardó 1.6.2 (formato 1: las 49 suertes) y su error en la cola.
    const v1 = {takenAt: '2026-12-13T21:10:00Z', contractVersion: 1, dataVersion: reader.version().dataVersion, origin: 'official', aforoDate: reader.version().aforoDate,
      farm: {code: farm.code, name: farm.name, zone: farm.zone}, records: reader.lotsOf('993').map(S.snapshotRecord)};
    const visit = {id: 'visita-0d91e75a', schema: 2, status: 'abierta', rev: 1, createdAt: '2026-12-13T21:10:00Z', updatedAt: '2026-12-13T21:10:00Z', startedAt: '2026-12-13T21:10:00Z',
      author: {name: 'Carlos'}, producer: {code: '993', name: farm.name, zone: farm.zone}, scope: 'suertes', lotKeys: ['993|22'], lotSources: {'993|22': 'manual'}, general: {}, masterSnapshot: v1, revisions: []};
    await store.put('visits', visit);
    const o = await store.get('outbox', 'visits:visita-0d91e75a');
    await store.putMany([['outbox', {...o, status: 'error', attempts: 3, nextAt: 0, error: 'Registro demasiado grande'}]], {fromSync: true});
    const before = await sync.summary(), err = before.errorDetails[0];
    const res = await sync.syncNow();
    const after = await sync.summary(), local = await store.get('visits', 'visita-0d91e75a'), st = await store.get('syncState', 'visits:visita-0d91e75a');
    // Segunda sincronización: el servidor devuelve la visita (eco) y el archivo local se conserva.
    const res2 = await sync.syncNow(), local2 = await store.get('visits', 'visita-0d91e75a');
    return {before: {errors: before.errors, state: before.state, type: err.type, farm: err.farm, lots: err.lots, date: err.date, reason: err.reason},
      res: res.status, repaired: res.report.repaired, res2: res2.status, after: {errors: after.errors, pending: after.pending, state: after.state}, st: st?.status,
      visits: (await store.all('visits')).length, outbox: (await store.all('outbox')).length,
      localRev: local.rev, format: local.masterSnapshot.format, scope: local.masterSnapshot.scope, compactedFrom: local.masterSnapshot.compactedFrom?.records,
      archived: local2.masterSnapshotOriginal?.records?.length, takenAt: local.masterSnapshot.takenAt, rec22: S.snapshotRecordOf(local.masterSnapshot, '993|22')?.identity?.lotCode,
      lotCodes: S.snapshotLotCodes(local.masterSnapshot).length};
  });
  assert.deepEqual(r.before, {errors: 1, state: 'atencion', type: 'Visita', farm: 'Pansaco · Hacienda 993', lots: '22', date: '2026-12-13T21:10:00Z',
    reason: 'El registro supera el tamaño máximo que acepta el servidor (64 KB). Se compacta y reintenta solo; si persiste, avisá.'});
  assert.equal(r.res, 'done'); assert.equal(r.repaired, 1); assert.equal(r.res2, 'done');
  assert.deepEqual(r.after, {errors: 0, pending: 0, state: 'sincronizado'}); assert.equal(r.st, 'sincronizado');
  assert.equal(r.visits, 1, 'sin duplicados'); assert.equal(r.outbox, 0);
  assert.equal(r.localRev, 2); assert.equal(r.format, 2); assert.equal(r.scope, 'suerte'); assert.equal(r.compactedFrom, 49);
  assert.equal(r.archived, 49, 'la instantánea original sigue en el teléfono tras recibir el eco del servidor');
  assert.equal(r.takenAt, '2026-12-13T21:10:00Z'); assert.equal(r.rec22, '99322'); assert.equal(r.lotCodes, 49);
  const sent = t.mock.received.filter(x => x.id === 'visita-0d91e75a');
  assert.equal(sent.length, 1, 'un solo envío (el registro grande no se reenvió)');
  assert.ok(sent[0].bytes < 10000, `enviado: ${sent[0].bytes} bytes`); assert.equal(sent[0].rev, 2);
  assert.ok(!sent[0].keys.includes('masterSnapshotOriginal'), 'el archivo local no viaja');
  assert.deepEqual(t.errors, []); await t.ctx.close();
});

test('visita nueva de finca completa en San Jerónimo (98 suertes) se crea y se sincroniza bajo el límite', {skip: SKIP}, async () => {
  const t = await fresh();
  const r = await t.run(async () => {
    const {sync, model, S} = T;
    await sync.login('https://visitas.test', 'a', 'x');
    const fin = await model.createVisit({farmCode: '2', scope: 'finca'}), one = await model.createVisit({farmCode: '993', lotKeys: ['993|22']});
    const added = await model.addLotToVisit(one.id, '993|21');
    const res = await sync.syncNow();
    return {res: res.status, errors: res.report.errors, fin: [fin.masterSnapshot.scope, S.snapshotRecords(fin.masterSnapshot).length], one: one.masterSnapshot.scope,
      added: S.snapshotRecords(added.masterSnapshot).map(x => x.key), addedFull: !!S.snapshotRecordOf(added.masterSnapshot, '993|21')?.areas};
  });
  assert.deepEqual(r, {res: 'done', errors: 0, fin: ['finca', 98], one: 'suerte', added: ['993|21', '993|22'], addedFull: true});
  assert.ok(t.mock.received.every(x => x.bytes < 40000), JSON.stringify(t.mock.received.map(x => x.bytes)));
  assert.deepEqual(t.errors, []); await t.ctx.close();
});
