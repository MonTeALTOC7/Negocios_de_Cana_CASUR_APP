// 1.5.6 · C12 en aislamiento: el arnés QA separado (qa/c12) deja reservas pendientes con el original completo en R2 y sin
// registro; la conciliación real del Worker operativo las resuelve. Lotes de 3 y 5, lote mixto, suma y tamaño incorrectos
// con recuperación por el reintento normal, reintento de conciliación sin doble conteo, controles del arnés y separación
// del Worker operativo. El único atajo de prueba es adelantar el vencimiento de 15 minutos en la base local (en QA, Work
// espera el plazo real).
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {startPostgres, USERS, PG_VERSION} from '../dev/pg.mjs';
import {startSupabaseApi} from '../dev/supabase-api.mjs';
import {preparar, conciliar, recuperar, verificar, c12Bytes, PRESETS} from '../tools/c12-qa.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const v = Number(PG_VERSION) % 10;
const R3 = fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8');
const P155 = fs.readFileSync(path.join(root, 'supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql'), 'utf8');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const key = h => `originales/${h.slice(0, 2)}/${h}`;
const SECRET = crypto.randomBytes(24).toString('hex');

describe(`C12: conciliación con originales presentes (arnés QA + Worker operativo, PostgreSQL ${PG_VERSION})`, () => {
  let db, api, mf, url, arnes, tok = {}, dir;
  const q = (sql, a) => db.db.query(sql, a);
  const harness = (name, extra = {}) => ({name, modules: true, modulesRoot: root, modulesRules: [{type: 'ESModule', include: ['**/*.js']}],
    scriptPath: path.join(root, 'qa/c12/index.js'), compatibilityDate: '2026-08-01', r2Buckets: {PHOTOS: 'originales'},
    bindings: {ENVIRONMENT: db.environment, SUPABASE_URL: api.url, SUPABASE_PUBLISHABLE_KEY: api.anonKey, ...(api.jwtSecret ? {SUPABASE_JWT_SECRET: api.jwtSecret} : {}),
      QA_C12_SECRET: SECRET, QA_C12_USERS: `${db.ids.tecnicoA},${db.ids.admin}`, SESSION_CHECK_TTL: '0', ...extra}});
  const call = async (name, body, headers = {}) => {
    const r = await (await mf.getWorker(name)).fetch('http://arnes/qa/c12/preparar', {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(body)});
    return {status: r.status, body: await r.json()};
  };
  const hdr = who => ({Authorization: 'Bearer ' + tok[who], 'X-QA-C12': SECRET});
  const expire = shas => q(`update visitas.quota_reservations set expires_at = now() - interval '1 minute' where sha256 = any($1)`, [shas]);
  const run = async (escenario, id) => {
    const estado = path.join(dir, `c12-${id}.json`);
    const s = await preparar({arnes, url, escenario, ejecucion: id, tecnico: tok.tecnicoA, secreto: SECRET, estado});
    await expire(s.elementos.map(e => e.sha256));
    const st = JSON.parse(fs.readFileSync(estado, 'utf8')); for (const e of st.elementos) e.reserva.vence = new Date(Date.now() - 60000).toISOString(); fs.writeFileSync(estado, JSON.stringify(st));
    return {s, estado};
  };
  const counts = async () => (await q(`select (select count(*) from visitas.blobs)::int blobs, (select count(*) from visitas.quota_reservations)::int reservas,
    (select count(*) from visitas.blob_grants)::int posesiones, (select coalesce(sum(used), 0)::int from visitas.ops_usage where op_class = 'A') ops_a`)).rows[0];

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c12-'));
    db = await startPostgres({port: 54560 + v}); await q(R3); await q(P155);
    api = await startSupabaseApi({dbUrl: db.url, port: 54570 + v});
    mf = new Miniflare({host: '127.0.0.1', port: 4750 + v, workers: [
      {name: 'visitas', modules: true, modulesRoot: root, modulesRules: [{type: 'ESModule', include: ['**/*.js']}], scriptPath: path.join(root, 'worker/src/index.js'),
        compatibilityDate: '2026-08-01', r2Buckets: {PHOTOS: 'originales'},
        bindings: {ENVIRONMENT: db.environment, SUPABASE_URL: api.url, SUPABASE_PUBLISHABLE_KEY: api.anonKey, ...(api.jwtSecret ? {SUPABASE_JWT_SECRET: api.jwtSecret} : {}),
          BLOB_SIGNING_SECRET: db.blobSecret, FILE_URL_SECRET: 'f'.repeat(64), MAX_PHOTO_BYTES: '26214400', SESSION_CHECK_TTL: '0', RECONCILE_DEFAULT_LIMIT: '5'}},
      {...harness('c12'), unsafeDirectSockets: [{host: '127.0.0.1', port: 4760 + v}]},
      harness('c12-sin-secreto', {QA_C12_SECRET: ''}),
      harness('c12-produccion', {ENVIRONMENT: 'produccion'}),
      harness('c12-otro-entorno', {ENVIRONMENT: 'qa-otro'}),
    ]});
    url = String(await mf.ready).replace(/\/$/, ''); arnes = `http://127.0.0.1:${4760 + v}`;
    for (const who of ['tecnicoA', 'tecnicoB', 'admin']) tok[who] = (await (await fetch(`${api.url}/auth/v1/token?grant_type=password`, {method: 'POST',
      headers: {apikey: api.anonKey, 'Content-Type': 'application/json'}, body: JSON.stringify({email: USERS[who].email, password: db.passwords[who]})})).json()).access_token;
  });
  after(async () => { await mf?.dispose(); await api?.stop(); await db?.stop(); fs.rmSync(dir, {recursive: true, force: true}); });

  test('el arnés no forma parte del Worker operativo', () => {
    for (const f of fs.readdirSync(path.join(root, 'worker/src'))) {
      const src = fs.readFileSync(path.join(root, 'worker/src', f), 'utf8');
      assert.ok(!/qa\/c12|QA_C12|c12Bytes|X-QA-C12/.test(src), `${f} no debe referir el arnés`);
    }
    const ex = fs.readFileSync(path.join(root, 'qa/c12/wrangler.toml.example'), 'utf8');
    assert.match(ex, /name = "casur-visitas-c12-qa"/); assert.doesNotMatch(ex, /BLOB_SIGNING_SECRET\s*=/);
    assert.doesNotMatch(fs.readFileSync(path.join(root, 'qa/c12/index.js'), 'utf8'), /register_blob'|claim_blob'|admin_resolve_upload'|\.delete\(/, 'el arnés no registra, no acredita ni borra');
  });

  test('controles del arnés: secreto, entorno, usuario sintético listado, rol técnico, confirmación y límites', async () => {
    const ok = {confirmar: 'C12', ejecucion: 'control-1', items: [{escenario: 'presente', tamano: 2000}]}, c0 = await counts();
    assert.equal((await call('c12-sin-secreto', ok, hdr('tecnicoA'))).status, 503);
    assert.equal((await call('c12', ok, {Authorization: 'Bearer ' + tok.tecnicoA})).status, 403, 'sin cabecera del arnés');
    assert.equal((await call('c12', ok, {...hdr('tecnicoA'), 'X-QA-C12': SECRET.slice(1) + 'x'})).status, 403, 'secreto incorrecto');
    assert.equal((await call('c12-produccion', ok, hdr('tecnicoA'))).status, 403, 'nunca en producción');
    assert.equal((await call('c12-otro-entorno', ok, hdr('tecnicoA'))).status, 403, 'entorno distinto del de la base');
    assert.equal((await call('c12', ok, hdr('tecnicoB'))).status, 403, 'técnico no listado');
    assert.equal((await call('c12', ok, hdr('admin'))).status, 403, 'un administrador, aunque esté listado, no');
    assert.equal((await call('c12', ok, {'X-QA-C12': SECRET})).status, 401, 'sin sesión');
    assert.equal((await call('c12', {...ok, confirmar: 'si'}, hdr('tecnicoA'))).status, 400);
    assert.equal((await call('c12', {...ok, items: Array(7).fill(ok.items[0])}, hdr('tecnicoA'))).status, 400);
    assert.equal((await call('c12', {...ok, items: [{escenario: 'presente', tamano: 6000000}]}, hdr('tecnicoA'))).status, 400);
    assert.equal((await call('c12', {...ok, items: [{escenario: 'registrar', tamano: 2000}]}, hdr('tecnicoA'))).status, 400);
    const r = await (await mf.getWorker('c12')).fetch('http://arnes/v1/blobs/' + 'a'.repeat(64), {method: 'PUT', headers: hdr('tecnicoA'), body: 'x'});
    assert.equal(r.status, 404, 'el arnés no expone otras rutas');
    assert.deepEqual(await counts(), c0, 'ningún rechazo reserva, cobra ni escribe');
  });

  test('lote de 3 presentes: conciliación real → registered, posesión «conciliacion», descarga íntegra, sin doble conteo', async () => {
    const c0 = await counts(), {s, estado} = await run('lote3', 'lote3-1');
    assert.equal(s.elementos.length, 3);
    const c1 = await counts();
    assert.deepEqual([c1.blobs, c1.reservas, c1.posesiones, c1.ops_a], [c0.blobs, c0.reservas + 3, c0.posesiones, c0.ops_a + 3], 'reserva oficial, cobrada; sin registro ni posesión');
    for (const e of s.elementos) {
      const o = await (await mf.getR2Bucket('PHOTOS')).get(key(e.sha256));
      assert.equal(sha(Buffer.from(await o.arrayBuffer())), e.sha256);
      assert.equal(o.httpMetadata.contentType, 'image/jpeg'); assert.equal(o.customMetadata.uploadedBy, db.ids.tecnicoA); assert.equal(o.customMetadata.environment, db.environment);
      assert.equal((await fetch(`${url}/v1/blobs/${e.sha256}`, {method: 'HEAD', headers: {Authorization: 'Bearer ' + tok.tecnicoA}})).status, 404, 'aún no registrado');
    }
    await assert.rejects(conciliar({url, admin: tok.admin, estado: estado + '.x', lote: 3}), /ENOENT/);
    const {respuesta, ajenos} = await conciliar({url, admin: tok.admin, estado, lote: 3});
    assert.deepEqual([respuesta.checked, respuesta.registered, ajenos.length], [3, 3, 0]);
    const g = (await q(`select sha256, user_id, source from visitas.blob_grants where sha256 = any($1) order by sha256`, [s.elementos.map(e => e.sha256)])).rows;
    assert.deepEqual(g.map(x => [x.user_id, x.source]), Array(3).fill([db.ids.tecnicoA, 'conciliacion']));
    const again = await conciliar({url, admin: tok.admin, estado, lote: 3});   // reintento de conciliación
    assert.equal(again.respuesta.checked, 0, 'nada pendiente: no registra ni cuenta otra vez');
    const {cuota, fallas} = await verificar({url, tecnico: tok.tecnicoA, estado});
    assert.deepEqual(fallas, []); assert.equal(cuota.bytesGuardados, 300000 + 1000000 + 2000000); assert.equal(cuota.opsA, 3);
    const c2 = await counts(); assert.deepEqual([c2.blobs, c2.reservas, c2.posesiones], [c0.blobs + 3, c0.reservas, c0.posesiones + 3]);
  });

  test('lote de 5 presentes y lote mixto (presentes y ausentes) en una sola invocación de 5', async () => {
    const a = await run('lote5', 'lote5-1');
    const r5 = await conciliar({url, admin: tok.admin, estado: a.estado, lote: 5});
    assert.deepEqual([r5.respuesta.checked, r5.respuesta.registered], [5, 5]);
    assert.deepEqual((await verificar({url, tecnico: tok.tecnicoA, estado: a.estado})).fallas, []);
    const b = await run('mixto', 'mixto-1'), keysBefore = (await (await mf.getR2Bucket('PHOTOS')).list()).objects.length;
    const rm = await conciliar({url, admin: tok.admin, estado: b.estado, lote: 5});
    assert.deepEqual([rm.respuesta.checked, rm.respuesta.registered, rm.respuesta.released, rm.respuesta.mismatch], [5, 3, 2, 0]);
    assert.equal((await (await mf.getR2Bucket('PHOTOS')).list()).objects.length, keysBefore, 'la conciliación no escribe ni borra objetos');
    const v2 = await verificar({url, tecnico: tok.tecnicoA, estado: b.estado});
    assert.deepEqual(v2.fallas, []); assert.equal(v2.cuota.bytesGuardados, 400000 + 800000 + 1500000);
  });

  for (const [escenario, label] of [['suma', 'suma incorrecta'], ['tamano', 'tamaño inconsistente']]) {
    test(`${label}: «mismatch» sin registro; el reintento normal del técnico lo corrige; la conciliación repetida no duplica`, async () => {
      const {s, estado} = await run(escenario, `${escenario}-1`), bad = s.elementos[1];
      assert.notEqual(bad.objeto.sha256, bad.sha256, 'en R2 queda otro contenido bajo esa clave');
      if (escenario === 'tamano') assert.equal(bad.objeto.tamano, bad.tamano - 1);
      const r = await conciliar({url, admin: tok.admin, estado, lote: 5});
      assert.deepEqual([r.respuesta.registered, r.respuesta.mismatch], [1, 1]);
      assert.equal((await q(`select count(*)::int n from visitas.blobs where sha256 = $1`, [bad.sha256])).rows[0].n, 0, 'nada se registra con contenido distinto');
      const pre = await verificar({url, tecnico: tok.tecnicoA, estado});
      assert.ok(pre.fallas.some(f => /quedan reservas/.test(f)), 'la reserva sigue pendiente (y contando) hasta corregirla');
      const [h] = await recuperar({url, tecnico: tok.tecnicoA, estado});
      assert.deepEqual([h.status, h.carga], [201, 'flujo'], 'reintento normal: reutiliza la reserva y R2 verifica');
      const o = await (await mf.getR2Bucket('PHOTOS')).get(key(bad.sha256));
      assert.equal(sha(Buffer.from(await o.arrayBuffer())), bad.sha256, 'el objeto quedó con el contenido correcto');
      const again = await conciliar({url, admin: tok.admin, estado, lote: 5});
      assert.equal(again.respuesta.checked, 0);
      const fin = await verificar({url, tecnico: tok.tecnicoA, estado});
      assert.deepEqual(fin.fallas, []); assert.equal(fin.cuota.opsA, 3, '2 reservas + 1 reintento'); assert.equal(fin.cuota.bytesGuardados, 300000 + 600000);
    });
  }

  test('ejecución repetida: se detiene antes de reservar o escribir; el contenido es reproducible fuera del arnés', async () => {
    const id = 'repetida-1', body = {confirmar: 'C12', ejecucion: id, items: [{escenario: 'presente', tamano: 5000}]};
    const first = await call('c12', body, hdr('tecnicoA')); assert.equal(first.status, 200);
    assert.equal(first.body.elementos[0].sha256, sha(c12Bytes(id, db.ids.tecnicoA, 0, 5000)));
    const c0 = await counts(), again = await call('c12', body, hdr('tecnicoA'));
    assert.equal(again.status, 409); assert.match(again.body.error, /repetida/);
    assert.deepEqual(await counts(), c0, 'sin reserva, cargo ni escritura nuevos');
    const abs = {confirmar: 'C12', ejecucion: 'repetida-2', items: [{escenario: 'ausente', tamano: 5000}]};
    assert.equal((await call('c12', abs, hdr('tecnicoA'))).status, 200);
    const r = await call('c12', abs, hdr('tecnicoA'));
    assert.equal(r.status, 409, 'una reserva repetida sin objeto también se detiene (con el cargo de ese intento, contabilizado)');
    assert.ok(PRESETS.lote5.length === 5 && PRESETS.lote3.length === 3);
    await expire([first.body.elementos[0].sha256, r.body.sha256]);
    const res = await (await fetch(`${url}/v1/admin/reconcile?limit=5`, {method: 'POST', headers: {Authorization: 'Bearer ' + tok.admin}})).json();
    assert.deepEqual([res.registered, res.released], [1, 1], 'quedan limpias para las demás pruebas');
  });
});
