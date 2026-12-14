// 1.5.4 · Carga de originales EN FLUJO (ruta A de putBlob) en workerd real (Miniflare) con el simulador R2, que verifica
// la opción sha256 como el R2 real (código 10037). PostgreSQL 16 o 17 (PG_VERSION) con la propuesta r3 aplicada, como QA.
// Datos SINTÉTICOS. Cubre: cargas nuevas de varios tamaños, deduplicación, contenido o tamaño alterados, cuerpo sin
// Content-Length (ruta B), topes, corte de conexión, concurrencia y fallos de R2 (binding envoltorio controlado desde Node).
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {startStack} from '../dev/stack.mjs';
import {PG_VERSION} from '../dev/pg.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const APPLY = fs.readFileSync(path.join(here, '../supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const jpeg = n => { const b = crypto.randomBytes(n); b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); b.set([0xff, 0xd9], n - 2); return b; };
const png = n => { const b = crypto.randomBytes(n); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); return b; };
const key = h => `originales/${h.slice(0, 2)}/${h}`;
const v = Number(PG_VERSION) % 10;

describe(`Carga en flujo (workerd, PostgreSQL ${PG_VERSION})`, () => {
  let S, tok = {};
  const q = (sql, a) => S.db.db.query(sql, a);
  const put = (who, body, h = sha(body), type = 'image/jpeg', extra = {}) => fetch(`${S.workerUrl}/v1/blobs/${h}`, {method: 'PUT', body, headers: {Authorization: 'Bearer ' + tok[who], 'Content-Type': type}, ...extra});
  const stored = async () => Number((await q(`select coalesce(sum(size), 0) as n from visitas.blobs`)).rows[0].n);
  const reservation = async h => (await q(`select size, attempts from visitas.quota_reservations where sha256 = $1`, [h])).rows[0] || null;
  const r2obj = async h => { const o = await (await S.mf.getR2Bucket('PHOTOS')).get(key(h)); return o ? Buffer.from(await o.arrayBuffer()) : null; };
  const grants = async (h, who) => (await q(`select source from visitas.blob_grants where sha256 = $1 and user_id = $2`, [h, S.users[who].id])).rows.map(r => r.source);
  const login = async who => (await (await fetch(S.workerUrl + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[who].email, password: S.users[who].password})})).json()).token;

  before(async () => {
    S = await startStack({pgPort: 54480 + v, apiPort: 54490 + v, workerPort: 4670 + v, maxPhotoBytes: 12000000});
    await S.db.db.query(APPLY);
    for (const who of ['tecnicoA', 'tecnicoB', 'supervisor', 'admin']) tok[who] = await login(who);
  });
  after(async () => { await S?.stop(); });

  test('cargas nuevas de 250 KB a 10 MB (JPEG y PNG): 201, original idéntico en R2, cuota exacta, sin duplicar', async () => {
    for (const [mk, type] of [[jpeg, 'image/jpeg'], [png, 'image/png']]) for (const n of [250000, 1000000, 5000000, 10000000]) {
      const b = mk(n), h = sha(b), s0 = await stored();
      const r = await put('tecnicoA', b, h, type); const j = await r.json();
      assert.equal(r.status, 201, `${type} ${n}: ${JSON.stringify(j)}`); assert.deepEqual([j.sha256, j.size, j.existed], [h, n, undefined]);
      assert.equal(r.headers.get('X-Visitas-Carga'), 'flujo', 'ruta en flujo');
      assert.equal(sha(await r2obj(h)), h, 'bytes idénticos (SHA-256) en R2');
      assert.equal(await stored(), s0 + n, 'cuenta una vez'); assert.equal(await reservation(h), null, 'reserva consumida');
      assert.deepEqual(await grants(h, 'tecnicoA'), ['carga']);
      const again = await put('tecnicoA', b, h, type); assert.equal(again.status, 200); assert.equal((await again.json()).existed, true, 'reenvío idempotente');
      assert.equal(again.headers.get('X-Visitas-Carga'), 'poseido', '1.5.5: el poseedor se confirma sin releer');
      assert.equal(await stored(), s0 + n, 'el reenvío no suma bytes');
    }
  });

  test('deduplicación: otro usuario con los bytes completos se acredita sin segunda escritura; con otros bytes o incompletos, no', async () => {
    const b = jpeg(3000000), h = sha(b);
    assert.equal((await put('tecnicoA', b)).status, 201);
    const keys = (await S.r2Keys()).length, s0 = await stored();
    const alterado = Buffer.from(b); alterado[1500000] ^= 0xff;
    const r1 = await put('tecnicoB', alterado, h); assert.equal(r1.status, 422, 'mismo tamaño, otro contenido'); assert.deepEqual(await grants(h, 'tecnicoB'), []);
    const r2 = await put('tecnicoB', b.subarray(0, 2000000), h); assert.ok([400, 422].includes(r2.status), 'incompleto: ' + r2.status); assert.deepEqual(await grants(h, 'tecnicoB'), []);
    const r3 = await put('tecnicoB', b, h); assert.equal(r3.status, 201); assert.equal((await r3.json()).existed, true);
    assert.deepEqual(await grants(h, 'tecnicoB'), ['duplicado']);
    assert.equal((await S.r2Keys()).length, keys, 'sin escritura nueva en R2'); assert.equal(await stored(), s0, 'sin bytes nuevos');
  });

  test('firma de contenido: tipo declarado falso → 415 sin reservar, sin cobrar ni escribir', async () => {
    const b = png(500000), h = sha(b), opsA = async () => Number((await q(`select coalesce(sum(used), 0) as n from visitas.ops_usage where op_class = 'A'`)).rows[0].n);
    const a0 = await opsA();
    const r = await put('tecnicoA', b, h, 'image/jpeg'); assert.equal(r.status, 415);
    assert.equal(await reservation(h), null); assert.equal(await r2obj(h), null); assert.equal(await opsA(), a0, 'sin operación A');
  });

  test('contenido alterado con el tamaño correcto: R2 rechaza (422), no queda objeto; la reserva pendiente se reutiliza al reintentar', async () => {
    const b = jpeg(1000000), h = sha(b), bad = Buffer.from(b); bad[600000] ^= 1;
    const s0 = await stored();
    const r = await put('tecnicoA', bad, h); assert.equal(r.status, 422); assert.equal((await r.json()).code, 'SHA');
    assert.equal(await r2obj(h), null, 'R2 no guardó nada');
    assert.deepEqual(await reservation(h), {size: '1000000', attempts: 1}, 'pendiente y contabilizada (como una carga interrumpida)');
    const ok = await put('tecnicoA', b, h); assert.equal(ok.status, 201);
    assert.equal(await reservation(h), null); assert.equal(await stored(), s0 + 1000000, 'cuenta una sola vez');
  });

  test('1.6.4 · tamaño falso (carga incompleta con Content-Length menor): el reintento completo se recupera solo, sin conciliación', async () => {
    const b = jpeg(800000), h = sha(b), s0 = await stored();
    const r = await put('tecnicoB', b.subarray(0, 300000), h); assert.equal(r.status, 422, 'R2 rechaza el SHA');
    assert.equal((await reservation(h)).size, '300000'); assert.equal(await r2obj(h), null, 'no queda objeto');
    const ok = await put('tecnicoA', b, h); assert.equal(ok.status, 201, 'antes de 1.6.4: 503 hasta conciliar');
    assert.equal(sha(await r2obj(h)), h, 'original íntegro'); assert.equal(await reservation(h), null, 'reserva consumida');
    assert.equal(await stored(), s0 + 800000, 'cuenta el tamaño REAL, una sola vez');
    const {rows} = await q(`select action, detail from visitas.audit where action in ('quota_reservation_resized', 'quota_reservation_size_corrected') and detail ->> 'sha256' = $1 order by id`, [h]);
    assert.deepEqual(rows.map(x => x.action), ['quota_reservation_resized'], 'queda constancia (el mayor ya era el real: nada que corregir al registrar)');
  });

  test('1.6.4 · también con la reserva vencida y con un tamaño falso MAYOR: se recupera y cuenta el tamaño real', async () => {
    const b = jpeg(600000), h = sha(b), s0 = await stored();
    const big = Buffer.concat([b, Buffer.alloc(50000, 7)]);
    assert.equal((await put('tecnicoA', big, h)).status, 422);
    assert.equal((await reservation(h)).size, '650000');
    await q(`update visitas.quota_reservations set expires_at = now() - interval '1 second' where sha256 = $1`, [h]);   // estancada
    const ok = await put('tecnicoA', b, h); assert.equal(ok.status, 201);
    assert.equal(sha(await r2obj(h)), h); assert.equal(await reservation(h), null); assert.equal(await stored(), s0 + 600000);
    const {rows} = await q(`select count(*)::int n from visitas.audit where action = 'quota_reservation_size_corrected' and detail ->> 'sha256' = $1`, [h]); assert.equal(rows[0].n, 1, 'registrado con el tamaño real, con constancia');
    const rc = await (await fetch(S.workerUrl + '/v1/admin/reconcile?limit=20', {method: 'POST', headers: {Authorization: 'Bearer ' + tok.admin}})).json();
    assert.ok(!rc.items.some(i => i.sha256 === h), 'nada que conciliar');
  });

  test('sin Content-Length (cuerpo «chunked»): ruta en memoria con tope; 201 dentro del tope, 413 por encima', async () => {
    const stream = buf => new ReadableStream({start(c) { for (let i = 0; i < buf.length; i += 65536) c.enqueue(buf.subarray(i, i + 65536)); c.close(); }});
    const b = jpeg(700000), h = sha(b);
    const r = await put('tecnicoA', stream(b), h, 'image/jpeg', {duplex: 'half'}); assert.equal(r.status, 201, JSON.stringify(await r.clone().json()));
    assert.equal(r.headers.get('X-Visitas-Carga'), 'memoria', 'sin longitud declarada: ruta en memoria');
    assert.equal(sha(await r2obj(h)), h);
    const big = jpeg(12500000);
    const r2 = await put('tecnicoA', stream(big), sha(big), 'image/jpeg', {duplex: 'half'}); assert.equal(r2.status, 413);
    assert.equal(await reservation(sha(big)), null); assert.equal(await r2obj(sha(big)), null);
  });

  test('Content-Length mayor que el tope: 413 antes de leer, reservar o escribir', async () => {
    const big = jpeg(12500000), h = sha(big);
    const r = await put('tecnicoA', big, h); assert.equal(r.status, 413);
    assert.equal(await reservation(h), null); assert.equal(await r2obj(h), null);
  });

  test('pérdida de conexión a mitad del cuerpo: no queda objeto; la reserva sigue contando y el reintento completa', async () => {
    const b = jpeg(2000000), h = sha(b), u = new URL(S.workerUrl);
    await new Promise(resolve => {
      const req = http.request({host: u.hostname, port: u.port, path: '/v1/blobs/' + h, method: 'PUT', headers: {Authorization: 'Bearer ' + tok.tecnicoA, 'Content-Type': 'image/jpeg', 'Content-Length': b.length}});
      req.on('error', () => resolve()); req.on('response', res => { res.resume(); res.on('end', resolve); });
      req.write(b.subarray(0, 700000), () => setTimeout(() => { req.destroy(); resolve(); }, 300));
    });
    for (let i = 0; i < 40 && !(await reservation(h)); i++) await new Promise(r => setTimeout(r, 50));
    assert.equal(await r2obj(h), null, 'R2 no guarda un objeto incompleto');
    const ok = await put('tecnicoA', b, h); assert.equal(ok.status, 201);
    assert.equal(sha(await r2obj(h)), h); assert.equal(await reservation(h), null);
  });

  test('simultáneas: la misma foto desde dos dispositivos y desde dos usuarios → un objeto, contado una vez', async () => {
    const b = jpeg(1500000), h = sha(b), s0 = await stored();
    const rs = await Promise.all([put('tecnicoA', b), put('tecnicoA', b), put('supervisor', b)]);
    // 1.5.5: si una del mismo técnico llega cuando la otra ya registró, es una confirmación del poseedor (200 «poseido»).
    for (const r of rs) assert.ok([200, 201, 503].includes(r.status), 'creada, confirmada, existente o pendiente: ' + r.status);
    for (let i = 0; i < 3 && rs.some(r => r.status === 503); i++) await put('tecnicoA', b);   // un reintento resuelve una carrera
    assert.equal(sha(await r2obj(h)), h); assert.equal(await stored(), s0 + 1500000, 'una sola vez');
    assert.equal((await S.r2Keys()).filter(k => k === key(h)).length, 1);
  });
});

/* Fallos de R2 en la ruta en flujo: binding envoltorio cuyo comportamiento decide Node. */
describe(`Carga en flujo: fallos de R2 (workerd, PostgreSQL ${PG_VERSION})`, () => {
  let S, mf, url, tok, mode = 'ok';
  const objs = new Map();
  const q = (sql, a) => S.db.db.query(sql, a);
  before(async () => {
    S = await startStack({pgPort: 54500 + v, apiPort: 54510 + v, workerPort: 4690 + v});
    await S.db.db.query(APPLY);
    mf = new Miniflare({host: '127.0.0.1', port: 4700 + v, workers: [
      {name: 'visitas', modules: true, modulesRoot: path.join(here, '../worker/src'), modulesRules: [{type: 'ESModule', include: ['**/*.js']}], scriptPath: path.join(here, '../worker/src/index.js'),
        compatibilityDate: '2026-08-01', wrappedBindings: {PHOTOS: {scriptName: 'r2ctl'}},
        bindings: {ENVIRONMENT: S.db.environment, SUPABASE_URL: S.api.url, SUPABASE_PUBLISHABLE_KEY: S.api.anonKey, ...(S.api.jwtSecret ? {SUPABASE_JWT_SECRET: S.api.jwtSecret} : {}),
          BLOB_SIGNING_SECRET: S.db.blobSecret, FILE_URL_SECRET: 'x'.repeat(64), MAX_PHOTO_BYTES: '26214400', SESSION_CHECK_TTL: '0'}},
      {name: 'r2ctl', modules: true, serviceBindings: {CTL: async req => {
        const body = Buffer.from(await req.arrayBuffer()), k = new URL(req.url).pathname.slice(1), h = sha(body);
        if (mode === 'falla') return new Response(JSON.stringify({error: 'R2 no respondió'}), {status: 500});
        objs.set(k, body);
        return Response.json({key: k, size: mode === 'tamano' ? body.length - 1 : body.length, sha256: mode === 'sinsuma' ? null : h});
      }}, script: `
        const toBuf = h => h ? Uint8Array.from(h.match(/../g), x => parseInt(x, 16)).buffer : undefined;
        export default function (env) { return {
          async put(key, value, opts) {
            const r = await env.CTL.fetch('http://r2/' + key, {method: 'PUT', body: value});
            if (!r.ok) throw new Error('R2: ' + (await r.text()));
            const j = await r.json(); return {key, size: j.size, checksums: {sha256: toBuf(j.sha256)}};
          },
          async head() { return null; }, async get() { return null; }, async list() { return {objects: []}; } }; }`},
    ]});
    url = String(await mf.ready).replace(/\/$/, '');
    tok = (await (await fetch(url + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users.tecnicoA.email, password: S.users.tecnicoA.password})})).json()).token;
  });
  after(async () => { await mf?.dispose(); await S?.stop(); });
  const put = b => fetch(`${url}/v1/blobs/${sha(b)}`, {method: 'PUT', body: b, headers: {Authorization: 'Bearer ' + tok, 'Content-Type': 'image/jpeg'}});
  const registered = async h => (await q(`select count(*)::int as n from visitas.blobs where sha256 = $1`, [h])).rows[0].n;
  const reserved = async h => (await q(`select count(*)::int as n from visitas.quota_reservations where sha256 = $1`, [h])).rows[0].n;

  for (const [m, why] of [['falla', 'R2 no responde'], ['sinsuma', 'R2 no informa el SHA-256'], ['tamano', 'R2 informa otro tamaño']]) {
    test(`${why}: 502 pendiente, NO se registra ni se acredita, la reserva sigue contando; el reintento sano completa`, async () => {
      const b = jpeg(400000), h = sha(b);
      mode = m; const r = await put(b); const j = await r.json(); mode = 'ok';
      assert.equal(r.status, 502, JSON.stringify(j)); assert.equal(j.pending, true);
      assert.equal(await registered(h), 0, 'sin registro firmado'); assert.equal(await reserved(h), 1, 'la reserva sigue contando');
      assert.equal((await q(`select count(*)::int as n from visitas.blob_grants where sha256 = $1`, [h])).rows[0].n, 0, 'sin posesión');
      const ok = await put(b); assert.equal(ok.status, 201); assert.equal(await registered(h), 1); assert.equal(await reserved(h), 0);
      assert.equal(sha(objs.get(`originales/${h.slice(0, 2)}/${h}`)), h);
    });
  }
});
