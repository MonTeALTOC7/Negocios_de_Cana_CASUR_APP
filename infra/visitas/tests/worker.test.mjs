// Worker «visitas-api» real (workerd/Miniflare, R2 local privado) sobre la API Supabase emulada y PostgreSQL 16 con la
// migración real. Se prueba en los dos modos de firma de Supabase: HS256 (secreto) y ES256 (claves públicas JWKS).
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startStack} from '../dev/stack.mjs';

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
      assert.equal((await call('/v1/blobs/' + h, {token: A.token, method: 'PUT', body: jpeg.subarray(0, 1000), headers: {'Content-Type': 'image/jpeg'}})).status, 422, 'carga incompleta');
      assert.equal((await call('/v1/blobs/' + h, {token: A.token, method: 'PUT', body: jpeg, headers: {'Content-Type': 'text/html'}})).status, 415);
      const big = Buffer.concat([jpeg, crypto.randomBytes(1_000_000)]);
      assert.equal((await call('/v1/blobs/' + sha(big), {token: A.token, method: 'PUT', body: big, headers: {'Content-Type': 'image/jpeg'}})).status, 413, 'tamaño excedido');
      assert.equal((await call('/v1/blobs/' + h, {method: 'PUT', body: jpeg, headers: {'Content-Type': 'image/jpeg'}})).status, 401, 'sin sesión');
      assert.equal((await S.r2Keys()).length, 0, 'nada guardado si no verifica');
      const ok = await call('/v1/blobs/' + h, {token: A.token, method: 'PUT', body: jpeg, headers: {'Content-Type': 'image/jpeg'}});
      assert.equal(ok.status, 201); assert.deepEqual(await ok.json(), {sha256: h, size: jpeg.length});
      assert.deepEqual(await S.r2Keys(), [`originales/${h.slice(0, 2)}/${h}`]);
      const again = await call('/v1/blobs/' + h, {token: A.token, method: 'PUT', body: jpeg, headers: {'Content-Type': 'image/jpeg'}}); assert.equal(again.status, 201, 'idempotente');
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
    test('CORS solo para orígenes autorizados; respuestas sin caché', async () => {
      const okPre = await fetch(S.workerUrl + '/v1/changes', {method: 'OPTIONS', headers: {Origin: ORIGIN, 'Access-Control-Request-Method': 'POST'}});
      assert.equal(okPre.status, 204); assert.equal(okPre.headers.get('access-control-allow-origin'), ORIGIN);
      const bad = await fetch(S.workerUrl + '/v1/changes', {method: 'OPTIONS', headers: {Origin: 'https://otro.example', 'Access-Control-Request-Method': 'POST'}});
      assert.equal(bad.status, 403); assert.equal(bad.headers.get('access-control-allow-origin'), null);
      assert.match((await call('/health')).headers.get('cache-control'), /no-store/);
    });
  });
}
