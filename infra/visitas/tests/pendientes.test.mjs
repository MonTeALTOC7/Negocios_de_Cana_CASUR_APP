// 1.4.1 · Originales pendientes de registro: el fallo POSTERIOR a PHOTOS.put no descuenta bytes, los reintentos son idempotentes,
// las reservas vencidas siguen contando y la conciliación del administrador las resuelve verificando R2 (sin borrar objetos).
// PostgreSQL 16 REAL con las tres migraciones, API Supabase emulada, módulo real del Worker con un R2 espía (fallos inyectados) y
// el mismo módulo en workerd (Miniflare) con R2 local para la conciliación de punta a punta. Datos y contadores SINTÉTICOS.
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {startStack} from '../dev/stack.mjs';
import {startPostgres, asUser} from '../dev/pg.mjs';
import worker, {reconcileLimit} from '../worker/src/index.js';
import {r2Receive} from '../dev/r2-fiel.mjs';

const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const rnd = () => crypto.randomBytes(32).toString('hex');
const photo = (n = 3000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(n), Buffer.from([0xff, 0xd9])]);
const key = h => `originales/${h.slice(0, 2)}/${h}`;
const MB = 1e6;

/* Interceptor de fetch (el módulo del Worker usa el fetch global): permite simular respuestas 503 de PostgREST. */
const realFetch = globalThis.fetch;
let hook = null;
globalThis.fetch = async (input, init) => { const u = String(input?.url ?? input); if (hook) { const r = await hook(u, init); if (r) return r; } return realFetch(input, init); };
const failRpc = (fn, mode, times = 1) => { let n = 0; hook = async (u, init) => {
  if (!u.endsWith('/rest/v1/rpc/' + fn) || n >= times) return null;
  n++;
  if (mode === 'network') throw new TypeError('fetch failed');
  if (mode === 'after-commit') { await realFetch(u, init); }     // la base confirmó, pero la respuesta se pierde (ambigua)
  return new Response(JSON.stringify({message: 'Service Unavailable'}), {status: 503});
}; };

/* R2 espía con suma SHA-256 como la guarda R2 cuando el PUT la incluye. */
function mkR2() {
  const store = new Map(), calls = []; let failPut = 0, failHead = 0;
  return {calls, store, failPuts(n = 1) { failPut = n; }, failHeads(n = 1) { failHead = n; },
    async put(k, v, o = {}) { calls.push('put'); if (failPut > 0) { failPut--; throw new Error('R2 no respondió'); } const {bytes, obj} = await r2Receive(k, v, o); store.set(k, {bytes, sha256: o.sha256 || null, type: o.httpMetadata?.contentType}); return obj; },
    async head(k) { calls.push('head'); if (failHead > 0) { failHead--; throw new Error('R2 no respondió'); } const o = store.get(k); if (!o) return null;
      return {size: o.bytes.byteLength, checksums: {sha256: o.sha256 ? Uint8Array.from(Buffer.from(o.sha256, 'hex')).buffer : undefined}, httpMetadata: {contentType: o.type}}; },
    async get(k) { calls.push('get'); const o = store.get(k); return o ? {body: new Blob([o.bytes]).stream(), size: o.bytes.byteLength, httpMetadata: {contentType: o.type}} : null; },
    async delete() { calls.push('delete'); }, async list() { calls.push('list'); return {objects: []}; }};
}

describe('originales pendientes de registro', () => {
  let S;
  const q = (sql, p) => S.db.db.query(sql, p);
  const jwtFor = who => S.api.sign({sub: S.users[who].id, email: S.users[who].email, role: 'authenticated', aud: 'authenticated', iss: S.api.url + '/auth/v1', session_id: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000)});
  const direct = (r2 = mkR2()) => { const env = {ENVIRONMENT: 'desarrollo', SUPABASE_URL: S.api.url, SUPABASE_PUBLISHABLE_KEY: S.api.anonKey, SUPABASE_JWT_SECRET: S.api.jwtSecret,
    BLOB_SIGNING_SECRET: S.db.blobSecret, FILE_URL_SECRET: crypto.randomBytes(32).toString('hex'), PHOTOS: r2, MAX_PHOTO_BYTES: '26214400', SESSION_CHECK_TTL: '0'};
    return {r2, env, fetch: (p, {token, method = 'GET', body, headers = {}} = {}) => worker.fetch(new Request('https://worker.test' + p, {method, headers: {...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers}, body}), env)}; };
  const put = (d, token, body, h = sha(body)) => d.fetch('/v1/blobs/' + h, {token, method: 'PUT', body, headers: {'Content-Type': 'image/jpeg'}});
  const head = (d, token, h) => d.fetch('/v1/blobs/' + h, {token, method: 'HEAD'});
  const reconcile = (d, token, limit) => d.fetch('/v1/admin/reconcile' + (limit ? '?limit=' + limit : ''), {token, method: 'POST'});
  const quota = async () => (await asUser(S.db.url, S.db.ids.admin, 'select visitas_api.quota_status() as r')).rows[0].r;
  const as = (who, sql, p) => asUser(S.db.url, S.db.ids[who], sql, p);
  const set = (k, v) => q(`insert into visitas.settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`, [k, String(v)]);
  const expire = h => q(`update visitas.quota_reservations set expires_at = now() - interval '1 second'${h ? ' where sha256 = $1' : ''}`, h ? [h] : []);
  const reset = () => q(`delete from visitas.quota_reservations; delete from visitas.ops_usage; delete from visitas.records where store = 'photos'; delete from visitas.blobs; delete from visitas.audit; delete from visitas.settings where key not in ('environment', 'blob_secret');`);
  const signFor = (who, h, size, type) => { const issued = Math.floor(Date.now() / 1000); return {issued, sig: crypto.createHmac('sha256', S.db.blobSecret).update(`${h}:${size}:${type}:${S.db.ids[who]}:${issued}`).digest('hex')}; };

  before(async () => { S = await startStack({pgPort: 54361, apiPort: 54362, workerPort: 4631, alg: 'HS256'}); });
  after(async () => { hook = null; await S?.stop(); });

  /* ---------- El defecto reproducido por infraestructura ---------- */
  test('PUT correcto + register_blob 503: el original queda contabilizado (no se libera) y el reintento lo registra sin duplicar', async () => {
    await reset(); const d = direct(), t = jwtFor('tecnicoA'), body = photo(), h = sha(body);
    failRpc('register_blob', '503');
    const r = await put(d, t, body); hook = null;
    assert.equal(r.status, 503); const e = await r.json(); assert.equal(e.code, 'REGISTER_PENDING'); assert.equal(e.pending, true);
    assert.deepEqual(d.r2.calls, ['put'], 'el objeto quedó escrito en R2'); assert.ok(d.r2.store.has(key(h)));
    let s = await quota(); assert.deepEqual([s.bytes.stored, s.bytes.reserved, s.bytes.used, s.pending.count], [0, body.length, body.length, 1], 'sus bytes SIGUEN en el total del bloqueo');
    const {rows: aud} = await q(`select action from visitas.audit where action like 'quota_release%'`); assert.equal(aud.length, 0, 'el Worker ya no pide liberar');
    assert.equal((await head(d, t, h)).status, 404, 'aún no registrado: el cliente reintentará el PUT');
    const again = await put(d, t, body); assert.equal(again.status, 201);
    s = await quota(); assert.deepEqual([s.bytes.stored, s.bytes.reserved, s.bytes.used, s.pending.count], [body.length, 0, body.length, 0], 'registrado una sola vez: el total no cambió');
    assert.equal(s.ops.A.used, 2, 'dos escrituras reales en R2 = dos operaciones clase A (ni más ni menos)');
    assert.equal(d.r2.store.size, 1, 'misma clave: no hay originales duplicados');
    assert.equal((await head(d, t, h)).status, 200);
  });
  test('respuesta ambigua: register_blob confirma en la base pero la respuesta se pierde → el reintento es idempotente (sin nueva escritura)', async () => {
    await reset(); const d = direct(), t = jwtFor('tecnicoA'), body = photo(), h = sha(body);
    failRpc('register_blob', 'after-commit'); const r = await put(d, t, body); hook = null;
    assert.equal(r.status, 503); assert.equal((await r.json()).code, 'REGISTER_PENDING');
    let s = await quota(); assert.deepEqual([s.bytes.stored, s.bytes.reserved], [body.length, 0], 'la base sí lo registró');
    assert.equal((await head(d, t, h)).status, 200, 'el cliente lo ve con HEAD y no reenvía');
    const again = await put(d, t, body); assert.equal(again.status, 201); assert.equal((await again.json()).existed, true);
    assert.deepEqual(d.r2.calls, ['put'], 'un PUT repetido igual no vuelve a escribir');
    s = await quota(); assert.deepEqual([s.bytes.used, s.ops.A.used], [body.length, 1]);
  });
  test('corte de red hacia la base después del PUT (o Worker interrumpido): igual que un 503, la foto sigue contando', async () => {
    await reset(); const d = direct(), t = jwtFor('tecnicoB'), body = photo();
    failRpc('register_blob', 'network'); const r = await put(d, t, body); hook = null;
    assert.equal(r.status, 503); assert.equal((await quota()).bytes.reserved, body.length);
  });
  test('fallo del PUT en R2: 502 «pendiente», la reserva no se libera (el objeto pudo escribirse) y el reintento completa', async () => {
    await reset(); const d = direct(), t = jwtFor('tecnicoA'), body = photo(), h = sha(body);
    d.r2.failPuts(1); const r = await put(d, t, body);
    assert.equal(r.status, 502); const e = await r.json(); assert.equal(e.code, 'R2'); assert.equal(e.pending, true);
    assert.equal((await quota()).bytes.reserved, body.length);
    assert.equal((await put(d, t, body)).status, 201); const s = await quota(); assert.deepEqual([s.bytes.stored, s.bytes.reserved, s.ops.A.used], [body.length, 0, 2]);
    const {rows} = await q(`select count(*)::int n from visitas.blobs where sha256 = $1`, [h]); assert.equal(rows[0].n, 1);
  });
  test('rechazo explícito del registro (p. ej. firma inválida): se informa tal cual, marcado como pendiente, y la reserva sigue contando', async () => {
    await reset(); const r2 = mkR2(), d = direct(r2); d.env.BLOB_SIGNING_SECRET = 'x'.repeat(40);    // secreto distinto del de la base
    const t = jwtFor('tecnicoA'), body = photo(), r = await put(d, t, body);
    assert.equal(r.status, 403); assert.equal((await r.json()).pending, true); assert.equal((await quota()).bytes.reserved, body.length);
  });

  /* ---------- Expiración ---------- */
  test('expiración: una reserva vencida sigue contando para el bloqueo de 8 GB y no se borra al reservar otra foto', async () => {
    await reset(); const d = direct(), t = jwtFor('tecnicoA'), a = photo(), b = photo();
    failRpc('register_blob', '503'); assert.equal((await put(d, t, a)).status, 503); hook = null;
    await expire(sha(a));
    await set('r2_baseline_bytes', 8e9 - a.length - b.length + 1);        // con «a» contada, «b» ya no entra
    const r = await put(d, t, b); assert.equal(r.status, 507, 'antes de 1.4.1 la reserva vencida se borraba y «b» entraba: sobrepaso de 8 GB');
    assert.deepEqual(d.r2.calls, ['put'], 'la carga bloqueada no tocó R2');
    const {rows} = await q(`select count(*)::int n from visitas.quota_reservations where sha256 = $1`, [sha(a)]); assert.equal(rows[0].n, 1, 'la reserva vencida no se eliminó');
    const s = await quota(); assert.deepEqual([s.pending.stale, s.pending.staleBytes], [1, a.length]);
    await set('r2_baseline_bytes', 0); assert.equal((await put(d, t, a)).status, 201, 'el reintento tras el vencimiento registra');
    assert.equal((await quota()).pending.count, 0);
  });
  test('el reintento de una foto pendiente renueva su plazo y suma intentos, sin volver a contar sus bytes', async () => {
    await reset(); const h = rnd();
    await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h, 5 * MB, 'image/jpeg']); await expire(h);
    const r = (await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3) as r', [h, 5 * MB, 'image/jpeg'])).rows[0].r;
    assert.equal(r.status, 'reserved'); assert.equal(r.retry, true); assert.equal(r.quota.bytes.reserved, 5 * MB);
    const {rows: [x]} = await q(`select attempts, expires_at > now() vigente from visitas.quota_reservations where sha256 = $1`, [h]); assert.deepEqual([x.attempts, x.vigente], [2, true]);
    // 1.6.4: otro tamaño para el mismo SHA (intento incompleto) ya no bloquea: la reserva queda con el MAYOR y solo se cobra la diferencia.
    const r2 = (await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3) as r', [h, 5 * MB + 1, 'image/jpeg'])).rows[0].r;
    assert.equal(r2.status, 'reserved'); assert.equal(r2.quota.bytes.reserved, 5 * MB + 1, 'cuenta el mayor, una sola vez');
    const r3 = (await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3) as r', [h, 3 * MB, 'image/jpeg'])).rows[0].r;
    assert.equal(r3.status, 'reserved'); assert.equal(r3.quota.bytes.reserved, 5 * MB + 1, 'un tamaño menor no descuenta');
    const {rows: [y]} = await q(`select size::bigint, attempts from visitas.quota_reservations where sha256 = $1`, [h]); assert.deepEqual([Number(y.size), y.attempts], [5 * MB + 1, 4]);
  });
  test('1.6.4 · tamaño distinto al registrar (firma del Worker = tamaño confirmado por R2): consume la reserva y guarda el tamaño real', async () => {
    await reset(); const h = rnd();
    await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h, 2 * MB, 'image/jpeg']);
    const {issued, sig} = signFor('tecnicoA', h, 3 * MB, 'image/jpeg');
    await as('tecnicoA', 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [h, 3 * MB, 'image/jpeg', issued, sig]);
    const s = await quota(); assert.deepEqual([s.bytes.stored, s.bytes.reserved, s.pending.count], [3 * MB, 0, 0]);
    const {rows} = await q(`select count(*)::int n from visitas.audit where action = 'quota_reservation_size_corrected' and detail ->> 'sha256' = $1`, [h]); assert.equal(rows[0].n, 1);
  });
  test('1.6.4 · el tamaño mayor cuenta contra el bloqueo de 8 GB: solo la diferencia, y se bloquea si no entra', async () => {
    await reset(); const h = rnd();
    await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h, 1 * MB, 'image/jpeg']);
    await set('r2_baseline_bytes', 8e9 - 1 * MB - 2 * MB + 1);
    const r = (await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3) as r', [h, 3 * MB, 'image/jpeg'])).rows[0].r;
    assert.deepEqual([r.status, r.reason], ['blocked', 'bytes']);
    await set('r2_baseline_bytes', 0);
  });

  /* ---------- Concurrencia ---------- */
  test('concurrencia: la misma foto subida a la vez desde dos dispositivos se guarda y se cuenta una vez', async () => {
    await reset(); const d = direct(), body = photo(20000), h = sha(body), [ta, tb] = [jwtFor('tecnicoA'), jwtFor('tecnicoA')];
    const rs = await Promise.all([put(d, ta, body), put(d, tb, body), put(d, ta, body)]);
    assert.ok(rs.every(r => r.status === 201), rs.map(r => r.status).join(','));
    const s = await quota(); assert.deepEqual([s.bytes.stored, s.bytes.reserved], [body.length, 0]);
    assert.equal(s.ops.A.used, d.r2.calls.filter(c => c === 'put').length, 'cada escritura efectiva en R2 tiene su cargo clase A');
    const {rows} = await q(`select count(*)::int n from visitas.blobs where sha256 = $1`, [h]); assert.equal(rows[0].n, 1); assert.equal(d.r2.store.size, 1);
  });
  test('concurrencia con poco espacio: fotos distintas a la vez nunca superan 8 GB aunque haya pendientes vencidas', async () => {
    await reset(); const h0 = rnd(); await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h0, 1 * MB, 'image/jpeg']); await expire(h0);
    await set('r2_baseline_bytes', 8e9 - 3.5 * MB);                      // 1 MB pendiente vencido + espacio para 2 de 1 MB
    const out = await Promise.all(Array.from({length: 8}, (_, i) => as(i % 2 ? 'tecnicoA' : 'tecnicoB', 'select visitas_api.reserve_upload($1, $2, $3) as r', [rnd(), 1 * MB, 'image/jpeg']).then(r => r.rows[0].r)));
    assert.equal(out.filter(r => r.status === 'reserved').length, 2); const s = await quota(); assert.ok(s.bytes.used <= 8e9); assert.equal(s.bytes.reserved, 3 * MB);
  });
  test('registro concurrente de la misma foto: ambos confirman, una sola fila, la reserva se consume una vez', async () => {
    await reset(); const h = rnd(), size = 1234;
    await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h, size, 'image/jpeg']);
    const reg = () => { const g = signFor('tecnicoA', h, size, 'image/jpeg'); return as('tecnicoA', 'select visitas_api.register_blob($1, $2, $3, $4, $5) as r', [h, size, 'image/jpeg', g.issued, g.sig]); };
    await Promise.all([reg(), reg(), reg()]);
    const s = await quota(); assert.deepEqual([s.bytes.stored, s.bytes.reserved], [size, 0]);
    const {rows} = await q(`select count(*)::int n from visitas.audit where action = 'blob'`); assert.equal(rows[0].n, 1, 'un solo registro de auditoría del alta');
  });

  /* ---------- Release y tope de pendientes ---------- */
  test('release_upload (Worker anterior o llamada directa) ya no descuenta bytes y queda auditado', async () => {
    await reset(); const h = rnd(); await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h, 2 * MB, 'image/jpeg']);
    assert.equal((await as('tecnicoA', 'select visitas_api.release_upload($1) as r', [h])).rows[0].r, false);
    assert.equal((await quota()).bytes.reserved, 2 * MB);
    const {rows} = await q(`select count(*)::int n from visitas.audit where action = 'quota_release_ignored'`); assert.equal(rows[0].n, 1);
  });
  test('tope de pendientes por usuario: bloquea fotos nuevas (503 QUOTA_PENDING sin tocar R2), no los reintentos ni a otros usuarios', async () => {
    await reset(); await set('pending_max_per_user', 2); const d = direct(), t = jwtFor('tecnicoA'), a = photo(), b = photo();
    failRpc('register_blob', '503', 2); await put(d, t, a); await put(d, t, b); hook = null;
    const c = await put(d, t, photo()); assert.equal(c.status, 503); assert.equal((await c.json()).code, 'QUOTA_PENDING');
    assert.deepEqual(d.r2.calls, ['put', 'put']);
    assert.equal((await put(d, jwtFor('tecnicoB'), photo())).status, 201, 'otro usuario no se ve afectado');
    assert.equal((await put(d, t, a)).status, 201, 'el reintento de una pendiente sí pasa y libera cupo');
    assert.equal((await put(d, t, photo())).status, 201);
    await assert.rejects(as('tecnicoA', 'select visitas_api.admin_set_quota($1, $2)', ['pending_max_per_user', 99]), /Solo un administrador/);
    assert.equal((await as('admin', 'select visitas_api.admin_set_quota($1, $2) as r', ['pending_max_per_user', 30])).rows[0].r.pending.maxPerUser, 30);
  });

  /* ---------- Conciliación ---------- */
  test('conciliación: presente e íntegro → se registra a nombre de quien reservó; ausente → se libera; B cobrado; nada se borra', async () => {
    await reset(); const r2 = mkR2(), d = direct(r2), t = jwtFor('tecnicoA'), body = photo(), h = sha(body), ghost = rnd();
    failRpc('register_blob', '503'); await put(d, t, body); hook = null;                         // escrito en R2, sin registro
    await as('tecnicoB', 'select visitas_api.reserve_upload($1, $2, $3)', [ghost, 7 * MB, 'image/png']);   // reservado, nunca escrito
    const fresh = rnd(); await as('tecnicoB', 'select visitas_api.reserve_upload($1, $2, $3)', [fresh, MB, 'image/png']);   // carga en curso: plazo vigente
    await expire(h); await expire(ghost);
    const before = await quota(); assert.equal(before.bytes.reserved, body.length + 8 * MB);
    const r = await reconcile(d, jwtFor('admin')); assert.equal(r.status, 200); const out = await r.json();
    assert.deepEqual([out.checked, out.registered, out.released, out.mismatch, out.errors], [2, 1, 1, 0, 0]);
    assert.deepEqual(r2.calls.filter(c => c !== 'put').sort(), ['head', 'head'], 'solo HEAD; ningún delete ni list');
    const s = out.quota; assert.deepEqual([s.bytes.stored, s.bytes.reserved, s.pending.count, s.pending.stale], [body.length, MB, 1, 0], 'la vigente no se tocó');
    assert.equal(s.ops.B.used - before.ops.B.used, 2, 'una operación clase B por cada HEAD, cobrada antes');
    const {rows: [b]} = await q(`select uploaded_by from visitas.blobs where sha256 = $1`, [h]); assert.equal(b.uploaded_by, S.users.tecnicoA.id);
    assert.ok(r2.store.has(key(h)), 'el original sigue en R2');
    const {rows: aud} = await q(`select action from visitas.audit where action in ('blob_reconciled', 'quota_reservation_absent') order by id`); assert.deepEqual(aud.map(x => x.action).sort(), ['blob_reconciled', 'quota_reservation_absent']);
    assert.equal((await head(d, t, h)).status, 200, 'el cliente ya lo ve y no reenvía');
  });
  test('conciliación: diferencia de tamaño o suma, o error de R2 → queda pendiente (sigue contando) para revisión', async () => {
    await reset(); const r2 = mkR2(), d = direct(r2), h1 = rnd(), h2 = rnd();
    await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h1, 4000, 'image/jpeg']); await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h2, 4000, 'image/jpeg']);
    r2.store.set(key(h2), {bytes: new Uint8Array(3999), sha256: h2, type: 'image/jpeg'});       // tamaño distinto en R2
    await expire(); r2.failHeads(1);                                                            // el primer HEAD (h1, la más antigua) falla
    const out = await (await reconcile(d, jwtFor('admin'))).json();
    assert.deepEqual([out.checked, out.registered, out.released, out.mismatch, out.errors].map(Number), [2, 0, 0, 1, 1]);
    assert.equal(out.quota.bytes.reserved, 8000, 'nada se descontó'); assert.ok(!r2.calls.includes('delete'));
  });
  test('conciliación: solo administradores; respeta el tope B (429 sin HEAD); límite de 20 por petición; firma obligatoria', async () => {
    await reset(); await set('pending_max_per_user', 100); const r2 = mkR2(), d = direct(r2);
    for (let i = 0; i < 25; i++) await as('admin', 'select visitas_api.reserve_upload($1, $2, $3)', [rnd(), 100, 'image/jpeg']);
    await expire();
    const no = await reconcile(d, jwtFor('tecnicoA')); assert.equal(no.status, 403); assert.deepEqual(r2.calls, []);
    await set('ops_b_monthly_cap', 3); const capped = await reconcile(d, jwtFor('admin'), 5); assert.equal(capped.status, 429); assert.equal((await capped.json()).code, 'QUOTA_OPS_B'); assert.deepEqual(r2.calls, [], 'sin cupo B no se hace ningún HEAD');
    await set('ops_b_monthly_cap', 1000); const big = await (await reconcile(d, jwtFor('admin'), 500)).json();
    assert.equal(big.checked, 20, 'máximo 20 por petición (subpeticiones de Workers Free)'); assert.equal(big.released, 20); assert.equal(big.quota.pending.count, 5);
    const g = {issued: Math.floor(Date.now() / 1000), sig: 'a'.repeat(64)}; const {rows: [p]} = await q(`select sha256 from visitas.quota_reservations limit 1`);
    await assert.rejects(as('admin', 'select visitas_api.admin_resolve_upload($1, false, null, null, $2, $3)', [p.sha256, g.issued, g.sig]), /Firma de conciliación inválida/, 'el admin no puede descontar sin la verificación firmada del Worker');
    await assert.rejects(as('tecnicoA', 'select visitas_api.admin_pending_uploads(5, false)'), /Solo un administrador/);
  });
  test('1.5 · conciliación en lotes sucesivos: lote por defecto 5 (CPU acotado), `more` indica si quedan y se encadena hasta vaciar', async () => {
    await reset(); await set('pending_max_per_user', 100); const r2 = mkR2(), d = direct(r2);
    for (let i = 0; i < 12; i++) await as('admin', 'select visitas_api.reserve_upload($1, $2, $3)', [rnd(), 100, 'image/jpeg']);
    await expire();
    const seen = [];
    for (let i = 0; i < 6; i++) { const o = await (await reconcile(d, jwtFor('admin'))).json(); seen.push([o.limit, o.checked, o.more]); if (!o.more) break; }
    assert.deepEqual(seen, [[5, 5, true], [5, 5, true], [5, 2, false]], 'tres lotes: 5 + 5 + 2');
    assert.equal(r2.calls.filter(c => c === 'head').length, 12, 'un HEAD por original, sin repetir');
    assert.deepEqual([reconcileLimit(undefined), reconcileLimit('3'), reconcileLimit(500), reconcileLimit(0, {RECONCILE_DEFAULT_LIMIT: '8'}), reconcileLimit(null, {RECONCILE_DEFAULT_LIMIT: '99'})], [5, 3, 20, 8, 20]);
  });
  test('conciliación frente a un reintento simultáneo: si el plazo se renovó, no libera («busy»)', async () => {
    await reset(); const h = rnd(); await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h, 900, 'image/jpeg']); await expire(h);
    const issued = Math.floor(Date.now() / 1000), sig = crypto.createHmac('sha256', S.db.blobSecret).update(`${h}:0:absent:${S.db.ids.admin}:${issued}`).digest('hex');
    await as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', [h, 900, 'image/jpeg']);    // el técnico reintenta entre el HEAD y la resolución
    const r = (await as('admin', 'select visitas_api.admin_resolve_upload($1, false, null, null, $2, $3) as r', [h, issued, sig])).rows[0].r; assert.equal(r.result, 'busy');
    assert.equal((await quota()).bytes.reserved, 900);
  });

  /* ---------- workerd real (Miniflare) con R2 local: suma SHA-256 de R2 y conciliación de punta a punta ---------- */
  test('workerd + R2 local: un registro fallido queda pendiente y la conciliación lo registra con la suma que guardó R2', async () => {
    await reset(); const call = (p, o = {}) => realFetch(S.workerUrl + p, o);
    const login = async u => (await (await call('/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[u].email, password: S.users[u].password})})).json()).token;
    const [ta, tadm] = [await login('tecnicoA'), await login('admin')], body = photo(50000), h = sha(body);
    await q('alter function visitas_api.register_blob(text, bigint, text, bigint, text) rename to register_blob_off');
    let r; try { r = await call('/v1/blobs/' + h, {method: 'PUT', headers: {Authorization: 'Bearer ' + ta, 'Content-Type': 'image/jpeg'}, body}); }
    finally { await q('alter function visitas_api.register_blob_off(text, bigint, text, bigint, text) rename to register_blob'); }
    assert.notEqual(r.status, 201); assert.equal((await r.json()).pending, true);
    assert.deepEqual(await S.r2Keys(), [key(h)], 'el objeto quedó en R2'); assert.equal((await quota()).bytes.reserved, body.length);
    const obj = await (await S.mf.getR2Bucket('PHOTOS')).head(key(h)); assert.equal(Buffer.from(obj.checksums.sha256).toString('hex'), h, 'R2 guarda la suma SHA-256 enviada en el PUT');
    await expire(h);
    const out = await (await call('/v1/admin/reconcile', {method: 'POST', headers: {Authorization: 'Bearer ' + tadm}})).json();
    assert.deepEqual([out.checked, out.registered], [1, 1]); assert.deepEqual([out.quota.bytes.stored, out.quota.bytes.reserved], [body.length, 0]);
    const got = await call('/v1/blobs/' + h, {headers: {Authorization: 'Bearer ' + ta}}); assert.equal(got.status, 200); assert.equal(sha(Buffer.from(await got.arrayBuffer())), h, 'original íntegro');
  });
});

/* ---------- La reversión deja las funciones de cuota exactamente como en 20261208000100 ---------- */
test('reversión de 1.4.1: restaura idénticas las funciones, columnas y permisos de la migración de cuotas', async () => {
  const P = await startPostgres({port: 54363, bare: true});
  try {
    const dir = path.join(P.root, 'supabase'), read = f => fs.readFileSync(path.join(dir, f), 'utf8');
    const shot = async () => (await P.db.query(`select p.oid::regprocedure::text f, pg_get_functiondef(p.oid) d, coalesce(p.proacl::text, '') acl from pg_proc p
      where p.pronamespace in ('visitas'::regnamespace, 'visitas_api'::regnamespace) order by 1`)).rows
      .concat((await P.db.query(`select column_name f, data_type d, '' acl from information_schema.columns where table_schema = 'visitas' and table_name = 'quota_reservations' order by ordinal_position`)).rows);
    await P.db.query(read('migrations/20261202000100_visitas_schema.sql')); await P.db.query(read('migrations/20261208000100_visitas_cuotas.sql'));
    const before = await shot();
    await P.db.query(read('migrations/20261209000100_visitas_cuota_pendientes.sql'));
    assert.notDeepEqual(await shot(), before);
    await P.db.query(read('rollback/20261209000100_visitas_cuota_pendientes_down.sql'));
    assert.deepEqual(await shot(), before);
    await P.db.query(read('migrations/20261209000100_visitas_cuota_pendientes.sql'));   // y vuelve a aplicarse
  } finally { await P.stop(); }
});
