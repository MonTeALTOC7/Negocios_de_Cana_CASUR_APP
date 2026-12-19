// Puesta en operación Zafra 2026/2027 · ensayo en AISLAMIENTO del procedimiento completo de infra/visitas/operacion/:
// inventario → exportación → respaldo R2 verificado → limpieza integral de Supabase → eliminación en R2 (con fallo
// parcial y reintento) → base de bytes → verificación en cero → recuperación (R2 + Supabase) idéntica.
// psql real sobre PostgreSQL con migraciones y propuestas aplicadas en QA; R2 simulado (tests/fixtures/r2-simulado.mjs).
// Datos y usuarios SINTÉTICOS. No sustituye la ejecución supervisada de Work sobre el proyecto real.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startPostgres, asUser, PG_VERSION} from '../dev/pg.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), OP = path.join(root, 'operacion');
const HUELLA = fs.readFileSync(path.join(root, 'tools/huella-visitas.sql'), 'utf8');
const BUCKET = 'casur-visitas-originales-desarrollo';
let S, dir, r2dir, resp, exportFile;
const k = {};
const huella = async () => { const h = JSON.parse((await S.db.query(HUELLA)).rows[0].huella); delete h.servidor; return h; };
const psql = (file, vars) => spawnSync('psql', [S.url, '-X', '-A', '-F', '|', ...Object.entries(vars).flatMap(([a, v]) => ['-v', `${a}=${v}`]), '-f', path.join(OP, file)], {encoding: 'utf8'});
const r2 = (args, env = {}) => spawnSync(process.execPath, [path.join(OP, 'r2-lote.mjs'), ...args], {encoding: 'utf8',
  env: {...process.env, R2_CMD: `${process.execPath} ${path.join(here, 'fixtures/r2-simulado.mjs')}`, FAKE_R2_DIR: r2dir, ...env}});
const one = async (sql, p = []) => (await S.db.query(sql, p)).rows[0];
const push = async (who, changes) => (await asUser(S.url, S.ids[who], 'select visitas_api.push($1, $2::jsonb) as r', ['equipo-prueba', JSON.stringify(changes)])).rows[0].r.results;
const rec = (store, prefix, data, env) => { const id = `${prefix}-${crypto.randomUUID()}`; return {store, id, rev: 1, baseRev: null, data: {id, ...data, ...(env ? {env} : {})}}; };
const objPath = sha => path.join(r2dir, BUCKET, 'originales', sha.slice(0, 2), sha);
const putObj = (sha, bytes) => { fs.mkdirSync(path.dirname(objPath(sha)), {recursive: true}); fs.writeFileSync(objPath(sha), bytes); };
const params = () => Object.fromEntries(r2(['parametros', exportFile]).stdout.split('\n')[0].match(/-v [^ ]+/g).map(s => s.slice(3).split('=')));

before(async () => {
  S = await startPostgres({port: 54490 + Number(PG_VERSION) % 10});
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-operacion-')); r2dir = path.join(dir, 'r2'); resp = path.join(dir, 'respaldo'); exportFile = path.join(dir, 'exportacion.json');
  // Foto con original real en R2 (registrada), reserva con objeto subido sin registrar y reserva sin objeto.
  const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(5000)]);
  k.sha = crypto.createHash('sha256').update(bytes).digest('hex'); putObj(k.sha, bytes);
  const issued = Math.floor(Date.now() / 1000), sig = crypto.createHmac('sha256', S.blobSecret).update(`${k.sha}:${bytes.length}:image/jpeg:${S.ids.tecnicoA}:${issued}`).digest('hex');
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [k.sha, bytes.length, 'image/jpeg']);
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [k.sha, bytes.length, 'image/jpeg', issued, sig]);
  const huerfano = crypto.randomBytes(3000); k.reserva = crypto.createHash('sha256').update(huerfano).digest('hex'); putObj(k.reserva, huerfano);
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [k.reserva, huerfano.length, 'image/jpeg']);
  k.ausente = crypto.randomBytes(32).toString('hex');
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [k.ausente, 2000, 'image/jpeg']);
  // Objeto ajeno al manifiesto en el mismo bucket (p. ej. prueba de conectividad previa): nunca se toca.
  fs.mkdirSync(path.join(r2dir, BUCKET, 'conectividad'), {recursive: true}); fs.writeFileSync(path.join(r2dir, BUCKET, 'conectividad/prueba.txt'), 'x'.repeat(1234));
  const v = rec('visits', 'visita', {producer: {code: '993'}});
  const f = rec('findings', 'hallazgo', {producer: {code: '993'}, lotKey: '993|01', visitId: v.id});
  const borrado = rec('findings', 'hallazgo', {producer: {code: '993'}, deletedAt: new Date().toISOString()});
  const foto = rec('photos', 'foto', {sha256: k.sha, producer: {code: '993'}, lotKey: '993|01', findingId: f.id});
  for (const r of await push('admin', [v])) assert.equal(r.status, 'ok');
  for (const r of await push('tecnicoA', [f, borrado, foto])) assert.equal(r.status, 'ok', JSON.stringify(r));
  for (const r of await push('supervisor', [rec('followups', 'seguimiento', {producer: {code: '993'}})])) assert.equal(r.status, 'ok');
  await S.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8'));
  await S.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql'), 'utf8'));
  await S.db.query(`insert into visitas.ops_usage (period, op_class, used) values (visitas.period_now(), 'A', 17), (visitas.period_now(), 'B', 42)
    on conflict (period, op_class) do update set used = excluded.used`);
  await S.db.query(`insert into visitas.settings (key, value) values ('r2_baseline_bytes', '1234') on conflict (key) do update set value = excluded.value`);
  k.sinteticos = [S.ids.tecnicoA, S.ids.tecnicoB, S.ids.supervisor, S.ids.inactivo].join(',');
});
after(async () => { await S?.stop(); if (dir) fs.rmSync(dir, {recursive: true, force: true}); });

test(`1 · inventario de solo lectura (PostgreSQL ${PG_VERSION})`, async () => {
  const pre = await huella(), r = psql('01_inventario.sql', {});
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(await huella(), pre);
  const lines = r.stdout.split('\n'), g = lines[lines.findIndex(l => l.startsWith('esperados_registros|')) + 1].split('|');
  assert.deepEqual(g.slice(0, 2), ['5', '1']);
  assert.ok(!r.stdout.includes('@visitas.dev') && !r.stdout.includes(S.blobSecret), 'sin correos ni secretos');
});

test('2 · exportación externa completa, sin secretos ni correos', async () => {
  const pre = await huella(), r = psql('02_exportar.sql', {salida: exportFile});
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(await huella(), pre);
  const raw = fs.readFileSync(exportFile, 'utf8'), e = JSON.parse(raw);
  assert.equal(e.records.length, 5); assert.equal(e.blobs.length, 1); assert.equal(e.blob_grants.length, 1); assert.equal(e.quota_reservations.length, 2);
  assert.equal(e.registros_md5, (await one(`select md5(string_agg(store || ':' || id || ':' || rev || ':' || md5(data::text), ',' order by store, id)) as m from visitas.records`)).m);
  assert.ok(!raw.includes(S.blobSecret) && !raw.includes('@visitas.dev'));
  assert.match(r2(['parametros', exportFile]).stdout, /esperados_registros=5 -v esperados_originales=1 .*\n# manifiesto R2: 3 objetos \(1 registrados/);
});

test('3 · respaldo R2 verificado por SHA-256; idempotente; detecta y repara una copia dañada', () => {
  let r = r2(['respaldar', exportFile, resp, '--bucket', BUCKET]);
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /3 objetos · 2 verificados · 0 con problema/);
  const inf = JSON.parse(fs.readFileSync(path.join(resp, 'informe-respaldar.json'), 'utf8'));
  assert.equal(inf.detalle.find(d => d.sha256 === k.ausente).estado, 'ausente-en-r2', 'reserva sin objeto: no es un error');
  fs.writeFileSync(path.join(resp, 'objetos', k.sha), 'dañado');
  r = r2(['verificar', exportFile, resp]); assert.equal(r.status, 1); assert.match(r.stdout, /registrado [0-9a-f]+: (tamano|sha)-distinto/);
  r = r2(['respaldar', exportFile, resp, '--bucket', BUCKET]); assert.equal(r.status, 0, r.stdout);
  assert.equal(r2(['verificar', exportFile, resp]).status, 0, 'reparada; la reserva sin objeto no es un problema');
  assert.equal(r2(['respaldar', exportFile, resp, '--bucket', 'otro-bucket']).status, 2, 'solo el bucket de Visitas');
});

test('4 · limpieza: se detiene sin cambios si la congelación se rompe o queda otro perfil activo', async () => {
  const pre = await huella(), p = params();
  let r = psql('03_limpieza.sql', {...p, registros_md5: '0'.repeat(32), admin_id: S.ids.admin, sinteticos: k.sinteticos});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /congelación rota/);
  r = psql('03_limpieza.sql', {...p, admin_id: S.ids.admin, sinteticos: S.ids.tecnicoB});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /Quedaría activo un perfil/);
  r = psql('03_limpieza.sql', {...p, admin_id: S.ids.admin, sinteticos: S.ids.admin});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /perfil personal/);
  assert.deepEqual(await huella(), pre);
});

test('5 · limpieza integral: todo en cero, producción, contadores y auditoría conservados, sin reingreso', async () => {
  const pre = await huella(), ops = (await S.db.query('select * from visitas.ops_usage order by 1, 2')).rows, audit = Number((await one('select count(*) from visitas.audit')).count);
  const seq = Number((await one('select last_value from visitas.change_seq')).last_value);
  const r = psql('03_limpieza.sql', {...params(), admin_id: S.ids.admin, sinteticos: k.sinteticos});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const h = await huella();
  assert.equal(h.records, null); assert.equal(h.blobs, 0); assert.deepEqual(h.posesiones, {}); assert.deepEqual(h.catalogo, pre.catalogo);
  assert.equal(Number((await one('select count(*) from visitas.quota_reservations')).count), 0);
  assert.deepEqual((await S.db.query('select * from visitas.ops_usage order by 1, 2')).rows, ops, 'contadores reales de R2 intactos');
  assert.equal(Number((await one('select count(*) from visitas.audit')).count), audit + 1, 'auditoría conservada + constancia');
  assert.ok(Number((await one('select last_value from visitas.change_seq')).last_value) >= seq, 'secuencia no reiniciada');
  assert.equal((await one(`select value from visitas.settings where key = 'r2_baseline_bytes'`)).value, String(1234 + 5003 + 3000 + 2000), 'base transitoria = lo que sigue en R2');
  assert.equal((await one(`select count(*)::int as n from visitas.profiles where active`)).n, 1); assert.equal((await one(`select count(*)::int as n from visitas.profiles`)).n, 5, 'perfiles no borrados');
  assert.equal((await asUser(S.url, S.ids.admin, 'select visitas_api.me() as m')).rows[0].m.environment, 'produccion');
  // Un equipo con sesión de desarrollo no reintroduce datos; un perfil sintético ya no escribe; un equipo nuevo no recibe nada.
  assert.equal((await push('admin', [rec('findings', 'hallazgo', {producer: {code: '993'}}, 'desarrollo')]))[0].status, 'rejected');
  await assert.rejects(push('tecnicoA', [rec('findings', 'hallazgo', {producer: {code: '993'}}, 'produccion')]), /sin perfil activo/i);
  assert.deepEqual((await asUser(S.url, S.ids.admin, 'select visitas_api.pull(0, 500) as p')).rows[0].p.changes, []);
  const again = psql('03_limpieza.sql', {...params(), admin_id: S.ids.admin, sinteticos: k.sinteticos});
  assert.notEqual(again.status, 0); assert.match(again.stderr, /no es «desarrollo»/);
});

test('6 · R2: eliminación con fallo parcial, reintento idempotente y objeto ajeno intacto', () => {
  assert.equal(r2(['eliminar', exportFile, resp, '--bucket', BUCKET]).status, 2, 'exige --autorizado');
  let r = r2(['eliminar', exportFile, resp, '--bucket', BUCKET, '--autorizado'], {FAKE_R2_FALLA: k.sha});
  assert.equal(r.status, 1); assert.match(r.stdout, /1 eliminados · 1 no existían · 1 pendientes/); assert.ok(fs.existsSync(objPath(k.sha)));
  r = r2(['eliminar', exportFile, resp, '--bucket', BUCKET, '--autorizado']);
  assert.equal(r.status, 0, r.stdout); assert.ok(!fs.existsSync(objPath(k.sha)) && !fs.existsSync(objPath(k.reserva)));
  assert.ok(fs.existsSync(path.join(r2dir, BUCKET, 'conectividad/prueba.txt')), 'objeto fuera del manifiesto conservado');
  assert.ok(fs.existsSync(path.join(resp, 'objetos', k.sha)), 'el respaldo temporal se conserva');
});

test('7 · base de bytes definitiva y verificación final en cero', async () => {
  let r = psql('04_base_r2.sql', {bytes_bucket: 1234}); assert.equal(r.status, 0, r.stderr);
  const st = (await one('select visitas.bytes_state() as s')).s; assert.deepEqual([st.baseline, st.stored, st.reserved], [1234, 0, 0]);
  r = psql('05_verificacion.sql', {admin_id: S.ids.admin});
  assert.equal(r.status, 0, r.stderr); assert.doesNotMatch(r.stdout, /\|f$/m, r.stdout); assert.match(r.stdout, /registros = 0 \(activos y eliminados\)\|t/);
});

test('8 · recuperación: no mezcla con operativos; luego restaura R2 y Supabase idénticos', async () => {
  const op = rec('visits', 'visita', {producer: {code: '993'}}, 'produccion');
  assert.equal((await push('admin', [op]))[0].status, 'ok');
  let r = psql('06_recuperacion.sql', {entrada: exportFile, admin_id: S.ids.admin, restaurar_entorno: 'si'});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /Ya hay registros/);
  await S.db.query('delete from visitas.records where id = $1', [op.id]);   // solo en el ensayo: el propietario decidiría
  r = r2(['restaurar', exportFile, resp, '--bucket', BUCKET]); assert.equal(r.status, 0, r.stdout);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(objPath(k.sha))).digest('hex'), k.sha);
  r = psql('06_recuperacion.sql', {entrada: exportFile, admin_id: S.ids.admin, restaurar_entorno: 'si'});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const h = await huella(), e = JSON.parse(fs.readFileSync(exportFile, 'utf8'));
  assert.deepEqual(h.records, {visits: 1, findings: 2, photos: 1, followups: 1}); assert.equal(h.blobs, 1); assert.equal(h.fotos_sin_blob, 0); assert.equal(h.asociaciones_no_verificadas, 0);
  assert.equal((await one(`select value from visitas.settings where key = 'environment'`)).value, 'desarrollo');
  assert.equal((await one(`select count(*)::int as n from visitas.quota_reservations`)).n, 2);
  assert.deepEqual((await S.db.query('select user_id, active from visitas.profiles order by user_id')).rows.map(x => [x.user_id, x.active]), e.profiles.map(x => [x.user_id, x.active]));
  const pulled = (await asUser(S.url, S.ids.admin, 'select visitas_api.pull(0, 500) as p')).rows[0].p.changes;
  assert.equal(pulled.length, 5, 'los equipos vuelven a recibir los registros');
});
