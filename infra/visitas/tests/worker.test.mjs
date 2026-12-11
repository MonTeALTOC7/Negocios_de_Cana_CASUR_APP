// Worker «visitas-api» real (workerd/Miniflare, R2 local privado) sobre la API Supabase emulada y PostgreSQL 16 con la
// migración real. Se prueba en los dos modos de firma de Supabase: HS256 (secreto) y ES256 (claves públicas JWKS).
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startStack} from '../dev/stack.mjs';
import worker, {sniffsAs} from '../worker/src/index.js';
import {r2Receive} from '../dev/r2-fiel.mjs';

const ORIGIN = 'https://pwa.visitas.dev';
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(2048), Buffer.from([0xff, 0xd9])]);

for (const [alg, ports] of [['HS256', [54334, 54342, 4622]], ['ES256', [54335, 54343, 4623]]]) {
  describe(`Worker con firma ${alg}`, () => {
    let S, A, B, SUP;
    const call = (path, {token, method = 'GET', body, headers = {}} = {}) => fetch(S.workerUrl + path, {method, headers: {...(token ? {Authorization: 'Bearer ' + token} : {}), ...(body && !(body instanceof Buffer) ? {'Content-Type': 'application/json'} : {}), ...headers}, body: body instanceof Buffer ? body : body ? JSON.stringify(body) : undefined});
    const login = async u => (await call('/auth/login', {method: 'POST', body: {username: S.users[u].email, password: S.users[u].password}})).json();
    before(async () => { S = await startStack({pgPort: ports[0], apiPort: ports[1], workerPort: ports[2], alg, origins: [ORIGIN], maxPhotoBytes: 1_000_000}); [A, B, SUP] = await Promise.all([login('tecnicoA'), login('tecnicoB'), login('supervisor')]); });
    after(async () => { await S?.stop(); });

    test('autenticación individual: credenciales, perfil inactivo, token falso o vencido', async () => {
      assert.ok(A.token && A.refreshToken); assert.equal(A.user.role, 'tecnico'); assert.equal(A.environment, 'desarrollo');
      assert.equal((await call('/auth/login', {method: 'POST', body: {username: S.users.tecnicoA.email, password: 'incorrecta'}})).status, 401);
      assert.equal((await call('/auth/login', {method: 'POST', body: {username: S.users.inactivo.email, password: S.users.inactivo.password}})).status, 403);
      assert.equal((await call('/v1/changes')).status, 401);
      assert.equal((await call('/v1/changes', {token: A.token.slice(0, -4) + 'AAAA'})).status, 401, 'firma alterada');
      const expired = S.api.sign({sub: S.users.tecnicoA.id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) - 10});
      assert.equal((await call('/v1/changes', {token: expired})).status, 401, 'token vencido');
      const r = await (await call('/auth/refresh', {method: 'POST', body: {refreshToken: A.refreshToken}})).json();
      assert.ok(r.token && r.token !== A.token && r.refreshToken !== A.refreshToken, 'sesión renovada con rotación');
      assert.equal((await call('/auth/refresh', {method: 'POST', body: {refreshToken: A.refreshToken}})).status, 401, 'refresh token reutilizado');
      A = r;
      const C = await login('tecnicoA');
      assert.equal((await call('/auth/logout', {token: C.token, method: 'POST'})).status, 204);
      assert.equal((await call('/auth/refresh', {method: 'POST', body: {refreshToken: C.refreshToken}})).status, 401, 'cerrar sesión revoca la renovación');
      assert.equal((await call('/auth/refresh', {method: 'POST', body: {refreshToken: A.refreshToken}})).status, 200, 'otras sesiones del mismo usuario siguen');
      A = await login('tecnicoA');
    });
    test('cambios: la RLS decide (asignación, aislamiento) y el lote es independiente', async () => {
      const mk = code => ({store: 'findings', id: 'hallazgo-' + crypto.randomUUID(), rev: 1, baseRev: null, data: {producer: {code, zone: '5-Productores'}, lotKey: `${code}|01`, category: 'plagas'}});
      const [own, foreign] = [mk('993'), mk('242')]; for (const c of [own, foreign]) c.data.id = c.id;
      const r = await (await call('/v1/changes', {token: A.token, method: 'POST', body: {deviceId: 'dev-a', changes: [own, foreign]}})).json();
      assert.deepEqual(r.results.map(x => x.status), ['ok', 'forbidden']);
      const seen = async t => (await (await call('/v1/changes?since=0', {token: t})).json()).changes.some(x => x.id === own.id);
      assert.equal(await seen(A.token), true); assert.equal(await seen(SUP.token), true); assert.equal(await seen(B.token), false);
    });
    test('originales en R2: SHA-256 verificado, carga incompleta rechazada, tipo y tamaño controlados', async () => {
      const h = sha(jpeg);
      // 1.5.4: el cuerpo truncado se rechaza (422) sin guardar nada. Se usa OTRO original: en la ruta en flujo la reserva
      // precede a la verificación de R2 y la del intento truncado queda pendiente hasta la conciliación (carga-flujo.test).
      const otro = Buffer.concat([jpeg, Buffer.from('otro')]);
      assert.equal((await call('/v1/blobs/' + sha(otro), {token: A.token, method: 'PUT', body: otro.subarray(0, 1000), headers: {'Content-Type': 'image/jpeg'}})).status, 422, 'carga incompleta');
      assert.equal((await call('/v1/blobs/' + h, {token: A.token, method: 'PUT', body: jpeg, headers: {'Content-Type': 'text/html'}})).status, 415);
      const big = Buffer.concat([jpeg, crypto.randomBytes(1_000_000)]);
      assert.equal((await call('/v1/blobs/' + sha(big), {token: A.token, method: 'PUT', body: big, headers: {'Content-Type': 'image/jpeg'}})).status, 413, 'tamaño excedido');
      assert.equal((await call('/v1/blobs/' + h, {method: 'PUT', body: jpeg, headers: {'Content-Type': 'image/jpeg'}})).status, 401, 'sin sesión');
      assert.equal((await S.r2Keys()).length, 0, 'nada guardado si no verifica');
      const ok = await call('/v1/blobs/' + h, {token: A.token, method: 'PUT', body: jpeg, headers: {'Content-Type': 'image/jpeg'}});
      assert.equal(ok.status, 201); const okBody = await ok.json(); assert.deepEqual([okBody.sha256, okBody.size], [h, jpeg.length]); assert.equal(okBody.quota.bytes.stored, jpeg.length);
      assert.deepEqual(await S.r2Keys(), [`originales/${h.slice(0, 2)}/${h}`]);
      const again = await call('/v1/blobs/' + h, {token: A.token, method: 'PUT', body: jpeg, headers: {'Content-Type': 'image/jpeg'}}); assert.equal(again.status, 201, 'idempotente'); assert.equal((await again.json()).existed, true);
      const photo = {store: 'photos', id: 'foto-' + crypto.randomUUID(), rev: 1, baseRev: null, data: {sha256: h, producer: {code: '993', zone: '5-Productores'}, lotKey: '993|01'}}; photo.data.id = photo.id;
      assert.equal((await (await call('/v1/changes', {token: A.token, method: 'POST', body: {changes: [photo]}})).json()).results[0].status, 'ok');
      const got = await call('/v1/blobs/' + h, {token: SUP.token}); assert.equal(got.status, 200); assert.equal(sha(Buffer.from(await got.arrayBuffer())), h, 'original íntegro para el supervisor');
      assert.equal((await call('/v1/blobs/' + h, {token: B.token})).status, 404, 'otro técnico no accede');
      assert.equal((await call('/v1/blobs/' + h, {token: A.token, method: 'HEAD'})).status, 200);
    });
    test('enlace temporal firmado: válido, alterado, vencido; solo para autorizados', async () => {
      const h = sha(jpeg);
      assert.equal((await call(`/v1/blobs/${h}/link`, {token: B.token, method: 'POST'})).status, 404);
      const {url, expiresAt} = await (await call(`/v1/blobs/${h}/link`, {token: A.token, method: 'POST'})).json();
      assert.ok(new Date(expiresAt) - Date.now() <= 600000);
      const r = await fetch(url); assert.equal(r.status, 200); assert.equal(sha(Buffer.from(await r.arrayBuffer())), h);
      assert.equal((await fetch(url.replace(/sig=[0-9a-f]{4}/, 'sig=0000'))).status, 403, 'firma alterada');
      const u = new URL(url); u.searchParams.set('exp', String(Math.floor(Date.now() / 1000) - 5)); assert.equal((await fetch(u)).status, 403, 'vencido');
    });
    /* ---- Orden de operaciones: el Worker real (módulo) con un R2 espía, sobre la misma base y la misma API de Auth ---- */
    const spy = () => { const calls = []; const mk = n => async (...a) => { calls.push(n); return n === 'get' || n === 'head' ? null : {}; }; return {calls, put: async (k, v, o) => { calls.push('put'); const {bytes, obj} = await r2Receive(k, v, o); store.set(k, bytes); return obj; }, get: async k => { calls.push('get'); return store.has(k) ? {body: new Blob([store.get(k)]).stream(), size: store.get(k).byteLength, httpMetadata: {contentType: 'image/jpeg'}} : null; }, head: mk('head'), list: mk('list'), delete: mk('delete')}; };
    const store = new Map();
    const direct = (extra = {}) => { const r2 = spy(), env = {ENVIRONMENT: 'desarrollo', SUPABASE_URL: S.api.url, SUPABASE_PUBLISHABLE_KEY: S.api.anonKey, ...(S.api.jwtSecret ? {SUPABASE_JWT_SECRET: S.api.jwtSecret} : {}),
      BLOB_SIGNING_SECRET: S.db.blobSecret, FILE_URL_SECRET: crypto.randomBytes(32).toString('hex'), PHOTOS: r2, MAX_PHOTO_BYTES: '1000000', SESSION_CHECK_TTL: '0', ...extra};
      return {r2, env, fetch: (path, {token, method = 'GET', body, headers = {}, duplex} = {}) => worker.fetch(new Request('https://worker.test' + path, {method, headers: {...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers}, body, ...(duplex ? {duplex} : {})}), env)}; };
    const jwtFor = (who, over = {}) => S.api.sign({sub: S.users[who].id, email: S.users[who].email, role: 'authenticated', aud: 'authenticated', iss: S.api.url + '/auth/v1', session_id: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000), ...over});
    const put = (d, token, body, h = sha(body), type = 'image/jpeg') => d.fetch('/v1/blobs/' + h, {token, method: 'PUT', body, headers: {'Content-Type': type}});
    const fresh = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(3000), Buffer.from([0xff, 0xd9])]);
    const resetQuota = () => S.db.db.query(`delete from visitas.quota_reservations; delete from visitas.ops_usage; delete from visitas.records where store = 'photos'; delete from visitas.blobs; delete from visitas.settings where key not in ('environment', 'blob_secret');`);
    const quotaOf = async d => (await (await d.fetch('/v1/quota', {token: A.token})).json());

    test('perfil activo ANTES de R2: una cuenta de Auth sin perfil de Visitas no lee, no cuenta ni escribe nada', async () => {
      await resetQuota(); const d = direct(), t = jwtFor('sinPerfil'), body = fresh();
      const r = await put(d, t, body); assert.equal(r.status, 403); assert.equal((await r.json()).code, 'FORBIDDEN');
      for (const [m, p] of [['GET', '/v1/blobs/' + sha(body)], ['HEAD', '/v1/blobs/' + sha(body)], ['POST', `/v1/blobs/${sha(body)}/link`], ['GET', '/v1/quota']]) assert.ok([403, 404].includes((await d.fetch(p, {token: t, method: m})).status), m + ' ' + p);
      assert.deepEqual(d.r2.calls, [], 'R2 no se tocó (ni head, ni get, ni put)');
      const {rows} = await S.db.db.query(`select (select count(*) from visitas.quota_reservations)::int r, (select coalesce(sum(used), 0) from visitas.ops_usage)::int o`); assert.deepEqual(rows[0], {r: 0, o: 0});
      const inactive = jwtFor('inactivo'); assert.equal((await put(d, inactive, body)).status, 403, 'perfil inactivo'); assert.deepEqual(d.r2.calls, []);
    });
    test('validaciones previas a R2: tipo, firma de contenido, tope de lectura sin Content-Length y SHA-256', async () => {
      const d = direct(), t = jwtFor('tecnicoA'), body = fresh();
      assert.equal((await put(d, t, body, sha(body), 'application/pdf')).status, 415);
      const fake = Buffer.from('<html>no soy una imagen</html>'); assert.equal((await put(d, t, fake, sha(fake))).status, 415, 'el contenido no coincide con image/jpeg');
      assert.equal((await put(d, t, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(100)]), undefined, 'image/jpeg')).status, 415, 'PNG declarado como JPEG');
      // Cuerpo en flujo SIN Content-Length que supera el tope: se corta durante la lectura.
      let sent = 0; const stream = new ReadableStream({pull(c) { if (sent > 3_000_000) return c.close(); sent += 100_000; c.enqueue(new Uint8Array(100_000).fill(0xff)); }});
      const big = await d.fetch('/v1/blobs/' + 'a'.repeat(64), {token: t, method: 'PUT', body: stream, duplex: 'half', headers: {'Content-Type': 'image/jpeg'}});
      assert.equal(big.status, 413); assert.ok(sent < 3_000_000, 'dejó de leer al pasar el tope: ' + sent);
      assert.equal((await put(d, t, new Uint8Array(0), sha(Buffer.alloc(0)))).status, 400, 'vacío');
      assert.deepEqual(d.r2.calls, []);
      // 1.5.5: el SHA-256 de una carga NUEVA lo verifica R2 (opción sha256), también en la ruta en memoria: R2 rechaza y
      // no queda objeto ni registro; la reserva queda pendiente para la conciliación (como en la ruta en flujo).
      const wrong = await put(d, t, body, 'b'.repeat(64)); assert.equal(wrong.status, 422, 'SHA-256 distinto'); assert.equal((await wrong.json()).code, 'SHA');
      assert.ok(!store.has(`originales/bb/${'b'.repeat(64)}`), 'R2 rechazó la escritura');
      assert.equal((await S.db.db.query(`select count(*)::int as n from visitas.blobs where sha256 = $1`, ['b'.repeat(64)])).rows[0].n, 0);
      assert.ok(sniffsAs('image/webp', Buffer.from('RIFF\0\0\0\0WEBPVP8 ')) && sniffsAs('image/gif', Buffer.from('GIF89a')) && sniffsAs('image/heic', Buffer.from('\0\0\0\x18ftypheic')) && !sniffsAs('image/jpeg', Buffer.from('GIF89a')));
    });
    test('un PUT correcto hace exactamente una escritura en R2; HEAD no toca R2; GET y enlace cuestan clase B', async () => {
      await resetQuota(); const d = direct(), t = jwtFor('tecnicoA'), body = fresh(), h = sha(body);
      const r = await put(d, t, body); assert.equal(r.status, 201); assert.deepEqual(d.r2.calls, ['put']);
      assert.equal((await put(d, t, body)).status, 201); assert.deepEqual(d.r2.calls, ['put'], 'reenvío idempotente: no vuelve a escribir');
      const head = await d.fetch('/v1/blobs/' + h, {token: t, method: 'HEAD'}); assert.equal(head.status, 200); assert.equal(head.headers.get('x-original-size'), String(body.length)); assert.deepEqual(d.r2.calls, ['put'], 'HEAD se resuelve en la base');
      const g = await d.fetch('/v1/blobs/' + h, {token: t}); assert.equal(g.status, 200); assert.equal(sha(Buffer.from(await g.arrayBuffer())), h); assert.deepEqual(d.r2.calls, ['put', 'get']);
      const {url} = await (await d.fetch(`/v1/blobs/${h}/link`, {token: t, method: 'POST'})).json(); const u = new URL(url);
      const f = await d.fetch(u.pathname + u.search); assert.equal(f.status, 200); assert.deepEqual(d.r2.calls, ['put', 'get', 'get']);
      const q = await quotaOf(d); assert.equal(q.ops.A.used, 1); assert.equal(q.ops.B.used, 2, 'una lectura y un enlace; HEAD y repeticiones por el enlace no se cuentan por separado'); assert.equal(q.bytes.stored, body.length);
    });
    test('bloqueo a 8 GB: la carga se rechaza con 507 antes de escribir; los avisos de 6 y 7 GB se informan', async () => {
      await resetQuota(); const d = direct(), t = jwtFor('tecnicoA');
      const lvl = async () => (await quotaOf(d)).bytes.level, set = (k, v) => S.db.db.query(`insert into visitas.settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`, [k, String(v)]);
      assert.equal(await lvl(), 'ok'); await set('r2_baseline_bytes', 6e9); assert.equal(await lvl(), 'aviso'); await set('r2_baseline_bytes', 7e9); assert.equal(await lvl(), 'alerta');
      const body = fresh(), r = await put(d, t, body); assert.equal(r.status, 201); const ok = await r.json(); assert.equal(ok.quota.bytes.level, 'alerta', 'la respuesta de la carga informa el nivel');
      await set('r2_baseline_bytes', 8e9 - body.length * 2 - 10);       // cabe una, no dos más
      assert.equal((await put(d, t, fresh())).status, 201);
      const blocked = await put(d, t, fresh()); const b = await blocked.json();
      assert.equal(blocked.status, 507); assert.equal(b.code, 'QUOTA_BYTES'); assert.equal(b.quota.bytes.level, 'alerta'); assert.deepEqual(d.r2.calls, ['put', 'put'], 'la carga bloqueada no tocó R2');
      assert.equal((await quotaOf(d)).bytes.stored, body.length * 2, 'las fotos ya confirmadas se conservan');
      const dup = await put(d, t, body); assert.equal(dup.status, 201, 'reenviar una foto ya guardada sigue siendo idempotente aun bloqueado'); assert.equal((await dup.json()).existed, true);
    });
    test('topes mensuales: clase A (escrituras) y clase B (lecturas) devuelven 429 con Retry-After sin tocar R2', async () => {
      await resetQuota(); const d = direct(), t = jwtFor('tecnicoA'), set = (k, v) => S.db.db.query(`insert into visitas.settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value`, [k, String(v)]);
      await set('ops_a_monthly_cap', 2); await set('ops_b_monthly_cap', 2);
      const a = fresh(), b = fresh(), c = fresh();
      assert.equal((await put(d, t, a)).status, 201); assert.equal((await put(d, t, b)).status, 201);
      const over = await put(d, t, c); assert.equal(over.status, 429); assert.equal((await over.json()).code, 'QUOTA_OPS_A'); assert.ok(Number(over.headers.get('retry-after')) >= 60);
      assert.deepEqual(d.r2.calls, ['put', 'put']);
      for (let i = 0; i < 2; i++) assert.equal((await d.fetch('/v1/blobs/' + sha(a), {token: t})).status, 200);
      const rb = await d.fetch('/v1/blobs/' + sha(a), {token: t}); assert.equal(rb.status, 429); assert.equal((await rb.json()).code, 'QUOTA_OPS_B');
      assert.equal((await d.fetch(`/v1/blobs/${sha(a)}/link`, {token: t, method: 'POST'})).status, 429, 'tampoco se emiten enlaces');
      assert.deepEqual(d.r2.calls, ['put', 'put', 'get', 'get'], 'ninguna lectura sobre el tope llegó a R2');
      assert.equal((await d.fetch('/v1/blobs/' + sha(a), {token: t, method: 'HEAD'})).status, 200, 'los metadatos siguen disponibles');
      assert.equal((await d.fetch('/v1/changes?since=0', {token: t})).status, 200, 'la sincronización de datos no depende de la cuota de fotos');
    });
    test('falla cerrado: si la cuota no se puede verificar o falta configuración, no se escribe', async () => {
      await resetQuota(); const body = fresh(), t = jwtFor('tecnicoA');
      const d1 = direct({BLOB_SIGNING_SECRET: ''}); const r1 = await put(d1, t, body); assert.equal(r1.status, 503); assert.equal((await r1.json()).code, 'CONFIG'); assert.deepEqual(d1.r2.calls, []);
      const d2 = direct({PHOTOS: undefined}); assert.equal((await put(d2, t, body)).status, 503);
      const d3 = direct({FILE_URL_SECRET: 'corto'}); assert.equal((await d3.fetch(`/v1/blobs/${sha(body)}/link`, {token: t, method: 'POST'})).status, 503);
      assert.equal((await (await direct({BLOB_SIGNING_SECRET: ''}).fetch('/health')).json()).ready.signing, false, '/health informa qué falta (sin revelar valores)');
      await S.db.db.query('alter function visitas_api.reserve_upload(text, bigint, text) rename to reserve_upload_off');
      try { const d = direct(), r = await put(d, t, body); assert.equal(r.status, 503); assert.equal((await r.json()).code, 'QUOTA_UNVERIFIABLE'); assert.deepEqual(d.r2.calls, []); }
      finally { await S.db.db.query('alter function visitas_api.reserve_upload_off(text, bigint, text) rename to reserve_upload'); }
      const d4 = direct({SUPABASE_URL: 'http://127.0.0.1:9'}); assert.equal((await put(d4, t, body)).status, 401, 'sin Auth alcanzable no se valida el token (emisor)'); assert.deepEqual(d4.r2.calls, []);
    });
    test('token: emisor, audiencia, sesión y revocación (el cierre de sesión invalida el token antes de vencer)', async () => {
      const d = direct(), chg = t => d.fetch('/v1/changes?since=0', {token: t});
      assert.equal((await chg(jwtFor('tecnicoA'))).status, 200);
      assert.equal((await chg(jwtFor('tecnicoA', {iss: 'https://otro-proyecto.supabase.co/auth/v1'}))).status, 401, 'emisor distinto');
      assert.equal((await chg(jwtFor('tecnicoA', {aud: 'anon'}))).status, 401, 'audiencia distinta');
      assert.equal((await chg(jwtFor('tecnicoA', {session_id: undefined}))).status, 401, 'sin sesión');
      assert.equal((await chg(jwtFor('tecnicoA', {iat: Math.floor(Date.now() / 1000) + 3600}))).status, 401, 'emitido en el futuro');
      assert.equal((await chg(jwtFor('tecnicoA', {role: 'service_role'}))).status, 401, 'rol de servicio rechazado');
      const sid = crypto.randomUUID(), tok = jwtFor('tecnicoA', {session_id: sid}); assert.equal((await chg(tok)).status, 200);
      S.api.state.revokedSessions.add(sid); assert.equal((await chg(tok)).status, 401, 'sesión revocada: el token aún no vence pero ya no sirve');
      assert.equal((await put(d, tok, fresh())).status, 401); assert.deepEqual(d.r2.calls, []);
      // Con memoria de 30 s la revocación se nota tarde (límite documentado), y «cerrar sesión» por el Worker la anula al instante.
      const c = direct({SESSION_CHECK_TTL: '30'}), s2 = crypto.randomUUID(), t2 = jwtFor('tecnicoB', {session_id: s2}), chg2 = () => c.fetch('/v1/changes?since=0', {token: t2});
      assert.equal((await chg2()).status, 200); S.api.state.revokedSessions.add(s2); assert.equal((await chg2()).status, 200, 'dentro de la ventana de 30 s');
      const s3 = crypto.randomUUID(), t3 = jwtFor('tecnicoB', {session_id: s3}), c3 = () => c.fetch('/v1/changes?since=0', {token: t3});
      assert.equal((await c3()).status, 200); assert.equal((await c.fetch('/auth/logout', {token: t3, method: 'POST'})).status, 204); assert.equal((await c3()).status, 401, 'tras cerrar sesión por el Worker, de inmediato');
    });
    test('enlaces temporales: vigencia máxima de 10 minutos, usuario con formato válido y firma comparada en tiempo constante', async () => {
      await resetQuota(); const d = direct(), t = jwtFor('tecnicoA'), body = fresh(), h = sha(body); await put(d, t, body);
      const sign = (exp, uid) => crypto.createHmac('sha256', d.env.FILE_URL_SECRET).update(`${h}:${exp}:${uid}`).digest('hex'), now = Math.floor(Date.now() / 1000), uid = S.users.tecnicoA.id;
      const get = (exp, u, sig) => d.fetch(`/v1/files/${h}?exp=${exp}&uid=${u}&sig=${sig}`);
      assert.equal((await get(now + 120, uid, sign(now + 120, uid))).status, 200);
      assert.equal((await get(now + 3600, uid, sign(now + 3600, uid))).status, 403, 'firmado pero con vigencia mayor a 10 minutos');
      assert.equal((await get(now - 1, uid, sign(now - 1, uid))).status, 403, 'vencido');
      assert.equal((await get(now + 120, 'no-es-uuid', sign(now + 120, 'no-es-uuid'))).status, 403);
      assert.equal((await get(now + 120, uid, 'z'.repeat(64))).status, 403); assert.equal((await get(now + 120, uid, '')).status, 403);
      assert.equal((await get(now + 120, S.users.tecnicoB.id, sign(now + 120, uid))).status, 403, 'la firma incluye al usuario');
      const long = await (await direct({FILE_URL_TTL: '99999'}).fetch(`/v1/blobs/${h}/link`, {token: t, method: 'POST'})).json(); assert.ok(new Date(long.expiresAt) - Date.now() <= 600000, 'FILE_URL_TTL excesivo se recorta a 10 minutos');
    });
    test('CORS solo para orígenes autorizados; respuestas sin caché', async () => {
      const okPre = await fetch(S.workerUrl + '/v1/changes', {method: 'OPTIONS', headers: {Origin: ORIGIN, 'Access-Control-Request-Method': 'POST'}});
      assert.equal(okPre.status, 204); assert.equal(okPre.headers.get('access-control-allow-origin'), ORIGIN);
      const bad = await fetch(S.workerUrl + '/v1/changes', {method: 'OPTIONS', headers: {Origin: 'https://otro.example', 'Access-Control-Request-Method': 'POST'}});
      assert.equal(bad.status, 403); assert.equal(bad.headers.get('access-control-allow-origin'), null);
      assert.match((await call('/health')).headers.get('cache-control'), /no-store/);
    });
  });
}
