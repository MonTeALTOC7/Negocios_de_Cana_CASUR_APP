// 1.5.5 · Reintentos y deduplicación en workerd real (Miniflare + simulador R2 que verifica sha256), PostgreSQL 16 o 17
// (PG_VERSION), con la r3 aplicada como en QA y, en la fase 2, la propuesta aditiva 20261211000100 (record_has_file).
// Datos SINTÉTICOS. Casos del encargo:
//   A carga nueva · B mismo usuario que ya posee (respuesta perdida) · C mismo usuario con objeto en R2 y registro pendiente
//   D otro usuario que puede leer pero no posee (edición de una foto ajena) · E usuario sin lectura que solo conoce el SHA
//   F otro usuario con todos los bytes · G concurrencia · H otro dispositivo de la misma cuenta · I PDF válido
//   J archivo alterado que se hace pasar por duplicado. Más: perfil desactivado, asignación revocada, tipo/tamaño incoherentes.
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startStack} from '../dev/stack.mjs';
import {PG_VERSION} from '../dev/pg.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const R3 = fs.readFileSync(path.join(here, '../supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8');
const P155 = fs.readFileSync(path.join(here, '../supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql'), 'utf8');
const P155_DOWN = fs.readFileSync(path.join(here, '../supabase/propuestas/20261211000100_visitas_confirmacion_archivo.rollback.sql'), 'utf8');
const HUELLA = fs.readFileSync(path.join(here, '../tools/huella-visitas.sql'), 'utf8');
const PDF = fs.readFileSync(path.join(here, 'fixtures/pdf/multipagina.pdf'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const jpeg = n => { const b = crypto.randomBytes(n); b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); b.set([0xff, 0xd9], n - 2); return b; };
const key = h => `originales/${h.slice(0, 2)}/${h}`;
const v = Number(PG_VERSION) % 10;

describe(`Reintentos y deduplicación 1.5.5 (workerd, PostgreSQL ${PG_VERSION})`, () => {
  let S; const tok = {};
  const q = (sql, a) => S.db.db.query(sql, a);
  const login = async who => (await (await fetch(S.workerUrl + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[who].email, password: S.users[who].password})})).json()).token;
  const call = (t, p, o = {}) => fetch(S.workerUrl + p, {...o, headers: {Authorization: 'Bearer ' + t, ...(o.headers || {})}});
  const put = (t, body, {h = sha(body), type = 'image/jpeg', photoId} = {}) => call(t, '/v1/blobs/' + h, {method: 'PUT', body, headers: {'Content-Type': type, ...(photoId ? {'X-Photo-Id': photoId} : {})}});
  const head = (t, h) => call(t, '/v1/blobs/' + h, {method: 'HEAD'});
  const photo = (h, code, extra = {}) => { const id = 'foto-' + crypto.randomUUID(); return {store: 'photos', id, rev: 1, baseRev: null, data: {id, sha256: h, producer: {code}, ...extra}}; };
  const edit = (c, data) => ({...c, rev: c.rev + 1, baseRev: c.rev, data: {...c.data, ...data, rev: c.rev + 1}});
  const push = async (t, changes) => (await (await call(t, '/v1/changes', {method: 'POST', body: JSON.stringify({deviceId: 'dev', changes}), headers: {'Content-Type': 'application/json'}})).json()).results;
  const grants = async (h, who) => (await q(`select source from visitas.blob_grants where sha256 = $1 and user_id = $2 order by 1`, [h, S.users[who].id])).rows.map(r => r.source);
  const state = async () => (await q(`select (select count(*) from visitas.blobs)::int as blobs, (select coalesce(sum(size), 0)::bigint from visitas.blobs)::text as bytes,
    (select count(*) from visitas.blob_grants)::int as grants, (select count(*) from visitas.quota_reservations)::int as pendientes,
    (select coalesce(sum(used), 0) from visitas.ops_usage where op_class = 'A')::int as opsA`)).rows[0];
  const r2 = async h => { const o = await (await S.mf.getR2Bucket('PHOTOS')).get(key(h)); return o ? {sha: sha(Buffer.from(await o.arrayBuffer())), meta: o.customMetadata} : null; };
  const body = async r => ({status: r.status, carga: r.headers.get('X-Visitas-Carga'), ...(await r.json())});

  before(async () => {
    S = await startStack({pgPort: 54540 + v, apiPort: 54550 + v, workerPort: 4730 + v, maxPhotoBytes: 12000000, bindings: {ACCEPT_DOCUMENTS: '1'}});
    await assert.rejects(S.db.db.query(P155), /Requiere la propuesta r3/, 'la propuesta 1.5.5 se niega sin la r3');
    await q(R3);
    for (const who of ['tecnicoA', 'tecnicoB', 'supervisor', 'admin']) tok[who] = await login(who);
  });
  after(async () => { await S?.stop(); });

  const F = {};
  test('A, B, H y G (sin la propuesta 1.5.5): carga nueva; el poseedor se confirma sin releer, también desde otro equipo y en paralelo', async () => {
    F.a = jpeg(5000000); F.ha = sha(F.a);
    const n = await body(await put(tok.tecnicoA, F.a));
    assert.deepEqual([n.status, n.carga, n.existed], [201, 'flujo', undefined], 'A: carga nueva en flujo');
    F.recA = photo(F.ha, '993', {lotKey: '993|01'}); assert.equal((await push(tok.tecnicoA, [F.recA]))[0].status, 'ok');
    const s0 = await state(), m0 = (await r2(F.ha)).meta;
    // B: la respuesta se perdió y el mismo usuario reenvía: 200 sin leer los bytes; no se afirma una verificación nueva.
    const b = await body(await put(tok.tecnicoA, F.a, {photoId: F.recA.id}));
    assert.deepEqual([b.status, b.carga, b.existed, b.verified, b.held, b.confirmation], [200, 'poseido', true, false, true, 'posesion']);
    // B con bytes ALTERADOS del mismo tamaño (J sobre un poseedor): se ignoran; nada se escribe ni se acredita.
    const alt = Buffer.from(F.a); alt[2500000] ^= 0xff;
    assert.equal((await put(tok.tecnicoA, alt, {h: F.ha})).status, 200);
    // H: otro dispositivo de la misma cuenta (sesión nueva): la PWA hace HEAD (200) y no sube; un PUT igual se confirma.
    const otro = await login('tecnicoA');
    assert.equal((await head(otro, F.ha)).status, 200, 'la PWA no vuelve a subir');
    assert.equal((await put(otro, F.a)).headers.get('X-Visitas-Carga'), 'poseido');
    // El cuerpo se recibe completo aunque no se verifique: responder con la subida a medias cortaba la conexión
    // (ECONNRESET) en clientes HTTP/1.1, que la PWA trataría como falta de red.
    for (let k = 0; k < 8; k++) assert.equal((await put(tok.tecnicoA, F.a)).status, 200, `confirmación ${k} sin corte de conexión`);
    // G: confirmaciones concurrentes del poseedor.
    const many = await Promise.all([1, 2, 3].map(() => put(tok.tecnicoA, F.a)));
    assert.deepEqual(many.map(r => r.status), [200, 200, 200]);
    assert.deepEqual(await state(), s0, 'sin bytes, posesiones, reservas ni operaciones nuevas');
    assert.deepEqual((await r2(F.ha)).meta, m0, 'el original no se reescribe: autoría y metadatos intactos');
    assert.equal((await r2(F.ha)).sha, F.ha);
    // Tipo o tamaño incoherentes con lo registrado: no se confirma; se verifican los bytes (y fallan).
    const png = Buffer.from(F.a); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal((await put(tok.tecnicoA, png, {h: F.ha, type: 'image/png'})).status, 422, 'tipo distinto del registrado');
    assert.equal((await put(tok.tecnicoA, F.a.subarray(0, 4000000), {h: F.ha})).status, 422, 'tamaño distinto del registrado');
  });

  test('D sin la propuesta 1.5.5: el supervisor que edita una foto ajena sube los bytes y se verifican (comportamiento 1.5.4)', async () => {
    assert.equal((await head(tok.supervisor, F.ha)).status, 404, 'no posee');
    assert.equal((await call(tok.supervisor, '/v1/blobs/' + F.ha)).status, 200, 'pero puede leerlo');
    const r = await body(await put(tok.supervisor, F.a, {photoId: F.recA.id}));
    assert.deepEqual([r.status, r.carga, r.existed], [201, 'flujo-existente', true]);
    assert.deepEqual(await grants(F.ha, 'supervisor'), ['duplicado']);
    assert.equal((await push(tok.supervisor, [F.recA = edit(F.recA, {caption: 'revisada'})]))[0].status, 'ok');
  });

  test('D con la propuesta 1.5.5: la edición de una foto ajena se confirma sin releer ni acreditar; la asociación nueva sigue exigiendo los bytes', async () => {
    await q(P155);
    F.b = jpeg(3000000); F.hb = sha(F.b);
    assert.equal((await put(tok.tecnicoA, F.b)).status, 201);
    F.recB = photo(F.hb, '993', {lotKey: '993|01'}); assert.equal((await push(tok.tecnicoA, [F.recB]))[0].status, 'ok');
    const s0 = await state();
    assert.equal((await head(tok.supervisor, F.hb)).status, 404);
    const d = await body(await put(tok.supervisor, F.b, {photoId: F.recB.id}));
    assert.deepEqual([d.status, d.carga, d.existed, d.verified, d.held, d.confirmation], [200, 'registro-existente', true, false, false, 'registro']);
    assert.deepEqual(await grants(F.hb, 'supervisor'), [], 'no se acredita posesión');
    assert.equal((await push(tok.supervisor, [F.recB = edit(F.recB, {caption: 'etiqueta del supervisor'})]))[0].status, 'ok', 'la edición que conserva el archivo se acepta (r3)');
    assert.equal((await call(tok.supervisor, '/v1/blobs/' + F.hb)).status, 200, 'sigue leyendo por el registro visible');
    // J: bytes alterados con el mismo registro: el cuerpo se ignora; nada se escribe ni se acredita.
    const alt = Buffer.from(F.b); alt[100] ^= 0xff;
    assert.equal((await put(tok.supervisor, alt, {h: F.hb, photoId: F.recB.id})).status, 200);
    assert.deepEqual(await state(), s0, 'sin bytes, posesiones, reservas ni operaciones nuevas');
    assert.equal((await r2(F.hb)).sha, F.hb, 'original intacto');
    // Registro NUEVO del supervisor con ese archivo: record_has_file no lo encuentra → se exigen los bytes completos.
    const nuevo = photo(F.hb, '993', {lotKey: '993|01'});
    assert.equal((await push(tok.supervisor, [nuevo]))[0].status, 'forbidden', 'sin posesión no asocia');
    assert.equal((await put(tok.supervisor, alt, {h: F.hb, photoId: nuevo.id})).status, 422, 'J: alterado con registro nuevo → 422');
    assert.deepEqual(await grants(F.hb, 'supervisor'), []);
    const ok = await body(await put(tok.supervisor, F.b, {photoId: nuevo.id}));
    assert.deepEqual([ok.status, ok.carga], [201, 'flujo-existente']);
    assert.deepEqual(await grants(F.hb, 'supervisor'), ['duplicado']);
    assert.equal((await push(tok.supervisor, [nuevo]))[0].status, 'ok', 'sin bucle: después de verificar, asocia');
    // Un X-Photo-Id de otro registro (que refiere otro archivo) tampoco confirma.
    F.c = jpeg(1000000); F.hc = sha(F.c); assert.equal((await put(tok.tecnicoA, F.c)).status, 201);
    const half = Buffer.from(F.c); half[10] ^= 1;
    assert.equal((await put(tok.supervisor, half, {h: F.hc, photoId: F.recB.id})).status, 422);
  });

  test('E, F y permisos: sin lectura no hay atajo; perfil desactivado 403; asignación revocada vuelve a la verificación', async () => {
    // E: técnico B no ve los registros del productor 993; conoce el SHA y el id del registro, no los bytes.
    assert.equal((await call(tok.tecnicoB, '/v1/blobs/' + F.hb)).status, 404);
    assert.equal((await put(tok.tecnicoB, F.b.subarray(0, 3000000 - 1), {h: F.hb, photoId: F.recB.id})).status, 422, 'tamaño distinto: se verifican los bytes');
    const fake = Buffer.from(F.b); fake[5] ^= 1;
    assert.equal((await put(tok.tecnicoB, fake, {h: F.hb, photoId: F.recB.id})).status, 422, 'sin lectura, el id del registro no sirve de atajo');
    assert.deepEqual(await grants(F.hb, 'tecnicoB'), []);
    assert.equal((await push(tok.tecnicoB, [photo(F.hb, '10')]))[0].status, 'forbidden');
    // F: técnico B tiene legítimamente todos los bytes: deduplicación verificada.
    const f = await body(await put(tok.tecnicoB, F.b));
    assert.deepEqual([f.status, f.carga, f.existed], [201, 'flujo-existente', true]);
    assert.deepEqual(await grants(F.hb, 'tecnicoB'), ['duplicado']);
    assert.equal((await push(tok.tecnicoB, [photo(F.hb, '10')]))[0].status, 'ok');
    // Perfil desactivado: 403 antes de cualquier atajo.
    await q(`update visitas.profiles set active = false where user_id = $1`, [S.users.supervisor.id]);
    try { assert.equal((await put(tok.supervisor, F.b, {photoId: F.recB.id})).status, 403); }
    finally { await q(`update visitas.profiles set active = true where user_id = $1`, [S.users.supervisor.id]); }
    // Asignación revocada: deja de ver el registro → no hay atajo «registro-existente»; con bytes ajenos/alterados, 422.
    F.d = jpeg(1000000); F.hd = sha(F.d); assert.equal((await put(tok.tecnicoA, F.d)).status, 201);
    F.recD = photo(F.hd, '993', {lotKey: '993|01'}); assert.equal((await push(tok.tecnicoA, [F.recD]))[0].status, 'ok');
    const saved = (await q(`delete from visitas.assignments where user_id = $1 returning scope, value`, [S.users.supervisor.id])).rows;
    try {
      const bad = Buffer.from(F.d); bad[9] ^= 1;
      assert.equal((await put(tok.supervisor, bad, {h: F.hd, photoId: F.recD.id})).status, 422);
      assert.deepEqual(await grants(F.hd, 'supervisor'), []);
    } finally { for (const a of saved) await q(`insert into visitas.assignments (user_id, scope, value) values ($1, $2, $3)`, [S.users.supervisor.id, a.scope, a.value]); }
    assert.equal((await body(await put(tok.supervisor, F.d, {photoId: F.recD.id}))).carga, 'registro-existente', 'restituida la asignación, vuelve el atajo');
  });

  test('C: objeto en R2 con registro pendiente; el reintento del mismo usuario lo completa sin duplicar', async () => {
    const b = jpeg(2000000), h = sha(b), s0 = await state();
    const secret = (await q(`select value from visitas.settings where key = 'blob_secret'`)).rows[0].value;
    await q(`update visitas.settings set value = 'otro-secreto-de-prueba-que-no-coincide-000000' where key = 'blob_secret'`);
    try { const r = await put(tok.tecnicoA, b); assert.ok(r.status >= 400); assert.equal((await r.json()).pending, true); }
    finally { await q(`update visitas.settings set value = $1 where key = 'blob_secret'`, [secret]); }
    assert.equal((await r2(h)).sha, h, 'el objeto quedó en R2');
    assert.equal((await state()).pendientes, s0.pendientes + 1, 'reserva pendiente');
    assert.equal((await head(tok.tecnicoA, h)).status, 404, 'sin registro, la PWA reintenta el PUT');
    const r = await body(await put(tok.tecnicoA, b));
    assert.deepEqual([r.status, r.carga], [201, 'flujo']);
    const s1 = await state();
    assert.deepEqual([s1.blobs, s1.pendientes, BigInt(s1.bytes) - BigInt(s0.bytes)], [s0.blobs + 1, s0.pendientes, 2000000n], 'un original, contado una vez, reserva consumida');
    assert.deepEqual(await grants(h, 'tecnicoA'), ['carga']);
  });

  test('I: PDF válido nuevo, reintento del poseedor sin releer, deduplicación verificada y PDF alterado rechazado por R2', async () => {
    const pdf = Buffer.concat([PDF, Buffer.from(' '.repeat(7))]), h = sha(pdf);
    const n = await body(await put(tok.tecnicoA, pdf, {type: 'application/pdf'}));
    assert.deepEqual([n.status, n.carga], [201, 'memoria']);
    const again = await body(await put(tok.tecnicoA, pdf, {type: 'application/pdf'}));
    assert.deepEqual([again.status, again.carga, again.verified], [200, 'poseido', false]);
    const dup = await body(await put(tok.tecnicoB, pdf, {type: 'application/pdf'}));
    assert.deepEqual([dup.status, dup.carga, dup.existed], [201, 'memoria-existente', true]);
    assert.deepEqual(await grants(h, 'tecnicoB'), ['duplicado']);
    // PDF estructuralmente válido pero con OTRO contenido para el SHA declarado: R2 rechaza; sin objeto ni registro.
    const other = Buffer.concat([PDF, Buffer.from(' '.repeat(9))]), ho = sha(Buffer.concat([PDF, Buffer.from(' '.repeat(11))]));
    const bad = await body(await put(tok.tecnicoA, other, {h: ho, type: 'application/pdf'}));
    assert.deepEqual([bad.status, bad.code], [422, 'SHA']);
    assert.equal(await r2(ho), null);
    const truncated = await put(tok.tecnicoA, PDF.subarray(0, 4000), {h: sha(PDF.subarray(0, 4000)), type: 'application/pdf'});
    assert.equal((await truncated.json()).code, 'PDF_INVALID', 'la validación estructural sigue antes de reservar');
  });

  test('reversión de la propuesta 1.5.5: el Worker vuelve a verificar los bytes, sin errores; se puede volver a aplicar', async () => {
    const huella = async () => { const j = JSON.parse((await q(HUELLA)).rows[0].huella); delete j.audit; return j; };
    const con = await huella();
    await q(P155_DOWN);
    assert.equal((await q(`select to_regprocedure('visitas_api.record_has_file(text, text, text)') as f`)).rows[0].f, null);
    const sin = await huella(), dif = Object.keys(con).filter(k => JSON.stringify(con[k]) !== JSON.stringify(sin[k])).sort();
    // La reversión solo quita la función, su permiso y la marca de settings: datos, políticas, tablas y restricciones intactos.
    assert.deepEqual(dif, ['ejecucion_md5', 'funciones', 'funciones_md5', 'settings_claves']);
    assert.equal(sin.funciones, con.funciones - 1);
    const b = jpeg(1000000), h = sha(b); assert.equal((await put(tok.tecnicoA, b)).status, 201);
    const rec = photo(h, '993', {lotKey: '993|01'}); assert.equal((await push(tok.tecnicoA, [rec]))[0].status, 'ok');
    const r = await body(await put(tok.supervisor, b, {photoId: rec.id}));
    assert.deepEqual([r.status, r.carga], [201, 'flujo-existente'], 'sin la función: verificación completa (no falla)');
    const antes = await huella();
    await q(P155);
    assert.equal((await q(`select value from visitas.settings where key = 'proposal_file_confirmation'`)).rows[0].value, '20261211000100');
    const despues = await huella();
    assert.deepEqual(['ejecucion_md5', 'funciones', 'funciones_md5', 'settings_claves'].map(k => despues[k]), ['ejecucion_md5', 'funciones', 'funciones_md5', 'settings_claves'].map(k => con[k]), 'reaplicar deja la misma definición');
    for (const k of Object.keys(antes)) if (!['ejecucion_md5', 'funciones', 'funciones_md5', 'settings_claves'].includes(k)) assert.deepEqual(despues[k], antes[k], `aplicar no cambia ${k}`);
    await assert.rejects(q(P155), /ya está aplicada/);
  });
});
