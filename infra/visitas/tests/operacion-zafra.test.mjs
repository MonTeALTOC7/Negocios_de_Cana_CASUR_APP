// Puesta en operación Zafra 2026/2027 · ensayo en AISLAMIENTO del procedimiento completo de infra/visitas/operacion/:
// inventario → exportación con huellas SHA-256 → inventario y respaldo R2 (bytes + metadatos) → cierre de sesiones →
// limpieza integral → eliminación R2 (fallo parcial y reintento; huérfanos y ajenos intactos) → base de bytes →
// verificación en cero → recuperación (R2 verificada por descarga + Supabase con huellas idénticas).
// psql real sobre PostgreSQL con migraciones y propuestas aplicadas en QA; tablas mínimas auth.sessions/refresh_tokens
// como en Supabase; R2 simulado con la API S3 (tests/fixtures/r2-simulado.mjs). Datos y usuarios SINTÉTICOS.
// La revocación de sesión en el Worker (401 también al subir originales, sin tocar R2) está en worker.test.mjs.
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
const BUCKET = 'casur-visitas-originales-desarrollo', JWT_EXP = 900;
let S, dir, r2dir, resp, exportFile;
const k = {};
const huella = async () => { const h = JSON.parse((await S.db.query(HUELLA)).rows[0].huella); delete h.servidor; return h; };
const psql = (file, vars) => spawnSync('psql', [S.url, '-X', '-A', '-F', '|', ...Object.entries(vars).flatMap(([a, v]) => ['-v', `${a}=${v}`]), '-f', path.join(OP, file)], {encoding: 'utf8'});
const r2 = (args, env = {}) => spawnSync(process.execPath, [path.join(OP, 'r2-lote.mjs'), ...args], {encoding: 'utf8',
  env: {...process.env, R2_CMD: `${process.execPath} ${path.join(here, 'fixtures/r2-simulado.mjs')}`, R2_ENDPOINT: 'https://cuenta.r2.cloudflarestorage.com', FAKE_R2_DIR: r2dir, FAKE_R2_PAGINA: '2', ...env}});
const one = async (sql, p = []) => (await S.db.query(sql, p)).rows[0];
const push = async (who, changes) => (await asUser(S.url, S.ids[who], 'select visitas_api.push($1, $2::jsonb) as r', ['equipo-prueba', JSON.stringify(changes)])).rows[0].r.results;
const rec = (store, prefix, data, env) => { const id = `${prefix}-${crypto.randomUUID()}`; return {store, id, rev: 1, baseRev: null, data: {id, ...data, ...(env ? {env} : {})}}; };
const objPath = (sha, b = BUCKET) => path.join(r2dir, b, 'originales', sha.slice(0, 2), sha);
const workerPut = (sha, bytes, user) => { const f = objPath(sha); fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, bytes);   // como PHOTOS.put del Worker
  fs.writeFileSync(f + '.__meta', JSON.stringify({ContentType: 'image/jpeg', Metadata: {uploadedby: user, environment: 'desarrollo', uploadedat: '2026-12-10T15:00:00.000Z'},
    ChecksumSHA256: Buffer.from(sha, 'hex').toString('base64'), LastModified: '2026-12-10T15:00:00.000Z'})); };
const shaOf = b => crypto.createHash('sha256').update(b).digest('hex');
const params = () => { const l = r2(['parametros', exportFile]).stdout.split('\n')[0]; return {huellas: /-v huellas='([^']+)'/.exec(l)[1], seq_congelacion: /seq_congelacion=(\d+)/.exec(l)[1]}; };
const limpiar = extra => psql('04_limpieza.sql', {...params(), admin_id: S.ids.admin, sinteticos: k.sinteticos, jwt_exp_segundos: JWT_EXP, ...extra});
const sesion = async who => (await one(`insert into auth.sessions (user_id) values ($1) returning id`, [S.ids[who]])).id;
const result = (out, header) => { const l = out.split('\n'); return l[l.findIndex(x => x.startsWith(header)) + 1]; };

before(async () => {
  S = await startPostgres({port: 54490 + Number(PG_VERSION) % 10});
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-operacion-')); r2dir = path.join(dir, 'r2'); resp = path.join(dir, 'respaldo'); exportFile = path.join(dir, 'exportacion.json');
  await S.db.query(`create table if not exists auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null, created_at timestamptz not null default now());
    create table if not exists auth.refresh_tokens (id bigserial primary key, token text, user_id varchar(255), session_id uuid references auth.sessions(id) on delete cascade, revoked boolean default false)`);
  // Foto con original en R2 (registrada), reserva con objeto subido sin registrar y reserva sin objeto.
  const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), crypto.randomBytes(5000)]); k.sha = shaOf(bytes); k.fotoBytes = bytes; workerPut(k.sha, bytes, S.ids.tecnicoA);
  const issued = Math.floor(Date.now() / 1000), sig = crypto.createHmac('sha256', S.blobSecret).update(`${k.sha}:${bytes.length}:image/jpeg:${S.ids.tecnicoA}:${issued}`).digest('hex');
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [k.sha, bytes.length, 'image/jpeg']);
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [k.sha, bytes.length, 'image/jpeg', issued, sig]);
  const parcial = crypto.randomBytes(3000); k.reserva = shaOf(parcial); workerPut(k.reserva, parcial, S.ids.tecnicoA);
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [k.reserva, parcial.length, 'image/jpeg']);
  k.ausente = crypto.randomBytes(32).toString('hex');
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [k.ausente, 2000, 'image/jpeg']);
  // Huérfano de Visitas (originales/… sin blob ni reserva) y objeto ajeno: se inventarían, nunca se eliminan.
  const h = crypto.randomBytes(777); k.huerfano = shaOf(h); workerPut(k.huerfano, h, S.ids.admin);
  fs.mkdirSync(path.join(r2dir, BUCKET, 'conectividad'), {recursive: true}); fs.writeFileSync(path.join(r2dir, BUCKET, 'conectividad/prueba.txt'), 'x'.repeat(1234));
  const v = rec('visits', 'visita', {producer: {code: '993'}});
  const f = rec('findings', 'hallazgo', {producer: {code: '993'}, lotKey: '993|01', visitId: v.id});
  const borrado = rec('findings', 'hallazgo', {producer: {code: '993'}, deletedAt: new Date().toISOString()});
  const foto = rec('photos', 'foto', {sha256: k.sha, producer: {code: '993'}, lotKey: '993|01', findingId: f.id});
  Object.assign(k, {f: f.id});
  for (const r of await push('admin', [v])) assert.equal(r.status, 'ok');
  for (const r of await push('tecnicoA', [f, borrado, foto])) assert.equal(r.status, 'ok', JSON.stringify(r));
  for (const r of await push('supervisor', [rec('followups', 'seguimiento', {producer: {code: '993'}})])) assert.equal(r.status, 'ok');
  await S.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8'));
  await S.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql'), 'utf8'));
  await S.db.query(`insert into visitas.ops_usage (period, op_class, used) values (visitas.period_now(), 'A', 17), (visitas.period_now(), 'B', 42)
    on conflict (period, op_class) do update set used = excluded.used`);
  await S.db.query(`insert into visitas.settings (key, value) values ('r2_baseline_bytes', '1234') on conflict (key) do update set value = excluded.value`);
  // Sesiones abiertas: la cuenta personal (dos equipos), un sintético y una cuenta de OTRA aplicación del proyecto.
  k.sesAdmin = [await sesion('admin'), await sesion('admin')]; await sesion('tecnicoA'); k.sesOtra = await sesion('sinPerfil');
  await S.db.query(`insert into auth.refresh_tokens (token, user_id, session_id) values ('t1', $1, $2), ('t2', $1, null)`, [S.ids.admin, k.sesAdmin[0]]);
  k.sinteticos = [S.ids.tecnicoA, S.ids.tecnicoB, S.ids.supervisor, S.ids.inactivo].join(',');
});
after(async () => { await S?.stop(); if (dir) fs.rmSync(dir, {recursive: true, force: true}); });

test(`01 · inventario de solo lectura con huellas SHA-256 y sesiones (PostgreSQL ${PG_VERSION})`, async () => {
  const pre = await huella(), r = psql('01_inventario.sql', {});
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(await huella(), pre);
  assert.match(r.stdout, /"registros": \{\s*"n": 5,\s*"sha256": "[0-9a-f]{64}"/); assert.match(r.stdout, /"reservas": \{\s*"n": 2,/);
  assert.ok(!r.stdout.includes('@visitas.dev') && !r.stdout.includes(S.blobSecret), 'sin correos ni secretos');
  assert.match(r.stdout, /\|admin\|t\|t\|[^|]*\|1\|0\|2$/m, 'la cuenta personal tiene 2 sesiones abiertas');
});

test('02 · exportación externa con huellas SHA-256 del contenido completo, sin secretos ni correos', async () => {
  const pre = await huella(), r = psql('02_exportar.sql', {salida: exportFile});
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(await huella(), pre);
  const raw = fs.readFileSync(exportFile, 'utf8'), e = JSON.parse(raw);
  assert.equal(e.formato, 'casur-visitas-exportacion-2');
  assert.deepEqual([e.records.length, e.blobs.length, e.blob_grants.length, e.quota_reservations.length], [5, 1, 1, 2]);
  assert.deepEqual(Object.keys(e.huellas).sort(), ['originales', 'posesiones', 'registros', 'reservas']);
  for (const v of Object.values(e.huellas)) assert.match(v.sha256, /^[0-9a-f]{64}$/);
  assert.ok(!raw.includes(S.blobSecret) && !raw.includes('@visitas.dev'));
  assert.match(r2(['parametros', exportFile]).stdout, /-v huellas='\{.*\}' -v seq_congelacion=\d+\n# exportacion\.json SHA-256 [0-9a-f]{64} · 5 registros · 1 originales · 2 reservas\n# manifiesto R2: 3 objetos/);
});

test('03 · R2: inventario completo (paginado) clasifica manifiesto, huérfanos de Visitas y ajenos sin eliminar nada', () => {
  const r = r2(['inventario', exportFile, resp, '--bucket', BUCKET, '--nombre', 'antes']);
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /4 objetos · 2 del manifiesto · 1 huérfanos de Visitas \(777 B\) · 1 ajenos \(1234 B\) · bytes_restantes=2011/);
  const inv = JSON.parse(fs.readFileSync(path.join(resp, 'inventario-r2-antes.json'), 'utf8'));
  assert.deepEqual(inv.huerfanos.map(h => h.sha256), [k.huerfano]); assert.ok(fs.existsSync(objPath(k.huerfano)));
});

test('04 · R2: respaldo de bytes y METADATOS verificado por SHA-256; idempotente; repara una copia dañada', () => {
  let r = r2(['respaldar', exportFile, resp, '--bucket', BUCKET]);
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /3 objetos · 2 verificados · 0 con problema/);
  const m = JSON.parse(fs.readFileSync(path.join(resp, 'objetos', k.sha + '.meta.json'), 'utf8'));
  assert.deepEqual([m.contentType, m.metadata.uploadedby, m.metadata.environment, m.checksumSha256], ['image/jpeg', S.ids.tecnicoA, 'desarrollo', Buffer.from(k.sha, 'hex').toString('base64')]);
  fs.writeFileSync(path.join(resp, 'objetos', k.sha), 'dañado');
  r = r2(['verificar', exportFile, resp]); assert.equal(r.status, 1); assert.match(r.stdout, /registrado [0-9a-f]+: (tamano|sha)-distinto/);
  assert.equal(r2(['respaldar', exportFile, resp, '--bucket', BUCKET]).status, 0);
  assert.equal(r2(['verificar', exportFile, resp]).status, 0, 'reparada; la reserva sin objeto no es un problema');
  assert.equal(r2(['respaldar', exportFile, resp, '--bucket', 'otro-bucket']).status, 2, 'solo el bucket de Visitas');
});

test('05 · limpieza: la huella SHA-256 detecta un cambio de CONTENIDO con los mismos conteos y secuencia', async () => {
  const pre = await huella();
  // Cambio sin disparadores: mismos conteos y misma seq (una validación por conteo no lo vería).
  const sinDisparador = async (sql, p) => { await S.db.query('set session_replication_role = replica'); try { await S.db.query(sql, p); } finally { await S.db.query('set session_replication_role = origin'); } };
  await sinDisparador(`update visitas.records set data = data || '{"nota": "cambio"}' where id = $1`, [k.f]);
  let r = limpiar(); assert.notEqual(r.status, 0); assert.match(r.stderr, /contenido difiere de la exportación aprobada/);
  await sinDisparador(`update visitas.records set data = data - 'nota' where id = $1`, [k.f]);
  await S.db.query(`update visitas.blobs set uploaded_at = uploaded_at + interval '1 second'`);
  r = limpiar(); assert.notEqual(r.status, 0); assert.match(r.stderr, /contenido difiere/, 'también originales');
  await S.db.query(`update visitas.blobs set uploaded_at = uploaded_at - interval '1 second'`);
  await S.db.query(`update visitas.quota_reservations set expires_at = expires_at + interval '1 second' where sha256 = $1`, [k.ausente]);
  r = limpiar(); assert.notEqual(r.status, 0); assert.match(r.stderr, /contenido difiere/, 'también reservas');
  await S.db.query(`update visitas.quota_reservations set expires_at = expires_at - interval '1 second' where sha256 = $1`, [k.ausente]);
  assert.deepEqual(await huella(), pre);
});

test('06 · limpieza: exige cierre de sesiones, plazo de tokens vencido y solo el perfil personal activo', async () => {
  let r = limpiar(); assert.notEqual(r.status, 0); assert.match(r.stderr, /Falta el cierre de sesiones/);
  r = limpiar({sinteticos: S.ids.tecnicoB}); assert.notEqual(r.status, 0); assert.match(r.stderr, /Quedaría activo un perfil/);
  r = limpiar({sinteticos: S.ids.admin}); assert.notEqual(r.status, 0); assert.match(r.stderr, /perfil personal/);
  r = limpiar({jwt_exp_segundos: 60}); assert.notEqual(r.status, 0); assert.match(r.stderr, /≥ 300/);
});

test('07 · cierre de sesiones: solo usuarios de Visitas (personal y sintéticos); otras aplicaciones intactas', async () => {
  // Mientras la sesión antigua siga viva, un equipo olvidado PODRÍA volver a reservar un original (por eso se cierra).
  assert.equal((await asUser(S.url, S.ids.admin, 'select visitas_api.reserve_upload($1, $2, $3) as r', [crypto.randomBytes(32).toString('hex'), 100, 'image/jpeg'])).rows[0].r.status, 'reserved');
  await S.db.query(`delete from visitas.quota_reservations where sha256 not in (select sha256 from jsonb_populate_recordset(null::visitas.quota_reservations, $1::jsonb))`, [JSON.stringify(JSON.parse(fs.readFileSync(exportFile, 'utf8')).quota_reservations)]);
  const r = psql('03_cerrar_sesiones.sql', {}); assert.equal(r.status, 0, r.stderr);
  assert.equal(Number((await one(`select count(*) from auth.sessions where user_id in (select user_id from visitas.profiles)`)).count), 0);
  assert.equal(Number((await one(`select count(*) from auth.refresh_tokens`)).count), 0, 'sin tokens de renovación de la cuenta personal');
  assert.ok((await one(`select 1 as x from auth.sessions where id = $1`, [k.sesOtra])), 'la sesión de otra aplicación sigue');
  let l = limpiar(); assert.notEqual(l.status, 0); assert.match(l.stderr, /Esperar a que venzan los tokens/);
  await S.db.query(`update visitas.audit set at = at - interval '1021 seconds' where action = 'cierre-sesiones'`);   // simula el plazo vencido
  const tarde = await sesion('admin');   // alguien inicia sesión durante la congelación
  l = limpiar(); assert.notEqual(l.status, 0); assert.match(l.stderr, /sesiones abiertas de usuarios de Visitas/);
  await S.db.query('delete from auth.sessions where id = $1', [tarde]);
});

test('08 · limpieza integral: todo en cero; contadores, auditoría, perfiles y secuencia conservados; sin reingreso', async () => {
  const pre = await huella(), ops = (await S.db.query('select * from visitas.ops_usage order by 1, 2')).rows, audit = Number((await one('select count(*) from visitas.audit')).count);
  const seq = Number((await one('select last_value from visitas.change_seq')).last_value);
  const r = limpiar(); assert.equal(r.status, 0, r.stderr + r.stdout);
  const h = await huella();
  assert.equal(h.records, null); assert.equal(h.blobs, 0); assert.deepEqual(h.posesiones, {}); assert.deepEqual(h.catalogo, pre.catalogo);
  assert.equal(Number((await one('select count(*) from visitas.quota_reservations')).count), 0);
  assert.deepEqual((await S.db.query('select * from visitas.ops_usage order by 1, 2')).rows, ops, 'contadores reales de R2 intactos');
  assert.equal(Number((await one('select count(*) from visitas.audit')).count), audit + 1);
  assert.ok(Number((await one('select last_value from visitas.change_seq')).last_value) >= seq, 'secuencia no reiniciada');
  assert.equal((await one(`select value from visitas.settings where key = 'r2_baseline_bytes'`)).value, String(1234 + 5003 + 3000 + 2000), 'base transitoria = lo que sigue en R2');
  assert.equal((await one(`select count(*)::int as n from visitas.profiles where active`)).n, 1); assert.equal((await one(`select count(*)::int as n from visitas.profiles`)).n, 5);
  assert.equal((await asUser(S.url, S.ids.admin, 'select visitas_api.me() as m')).rows[0].m.environment, 'produccion');
  // Equipo olvidado de la MISMA cuenta personal (si aún tuviera token): registros y fotos de prueba con el entorno anterior se rechazan.
  assert.equal((await push('admin', [rec('findings', 'hallazgo', {producer: {code: '993'}}, 'desarrollo')]))[0].status, 'rejected');
  assert.equal((await push('admin', [{store: 'photos', id: 'foto-vieja', rev: 1, baseRev: null, data: {id: 'foto-vieja', sha256: k.sha, producer: {code: '993'}, env: 'desarrollo'}}]))[0].status, 'rejected');
  await assert.rejects(push('tecnicoA', [rec('findings', 'hallazgo', {producer: {code: '993'}}, 'produccion')]), /sin perfil activo/i);
  assert.deepEqual((await asUser(S.url, S.ids.admin, 'select visitas_api.pull(0, 500) as p')).rows[0].p.changes, []);
  const again = limpiar(); assert.notEqual(again.status, 0); assert.match(again.stderr, /no es «desarrollo»/);
});

test('09 · R2: eliminación con fallo parcial y reintento; huérfano y ajeno intactos; reintroducción detectada', () => {
  assert.equal(r2(['eliminar', exportFile, resp, '--bucket', BUCKET]).status, 2, 'exige --autorizado');
  let r = r2(['eliminar', exportFile, resp, '--bucket', BUCKET, '--autorizado'], {FAKE_R2_FALLA: k.sha});
  assert.equal(r.status, 1); assert.match(r.stdout, /1 eliminados · 1 no existían · 1 pendientes/); assert.ok(fs.existsSync(objPath(k.sha)));
  r = r2(['eliminar', exportFile, resp, '--bucket', BUCKET, '--autorizado']);
  assert.equal(r.status, 0, r.stdout); assert.ok(!fs.existsSync(objPath(k.sha)) && !fs.existsSync(objPath(k.reserva)));
  assert.match(r.stdout, /inventario \(despues-de-eliminar\): 2 objetos · 0 del manifiesto · 1 huérfanos de Visitas \(777 B\) · 1 ajenos \(1234 B\) · bytes_restantes=2011/);
  assert.ok(fs.existsSync(objPath(k.huerfano)) && fs.existsSync(path.join(r2dir, BUCKET, 'conectividad/prueba.txt')));
  // Si un equipo olvidado volviera a subir una foto de prueba, el inventario la mostraría como huérfano nuevo.
  workerPut(k.sha, k.fotoBytes, S.ids.admin);
  r = r2(['inventario', exportFile, resp, '--bucket', BUCKET, '--nombre', 'control']); assert.match(r.stdout, /1 del manifiesto/);
  fs.rmSync(objPath(k.sha)); fs.rmSync(objPath(k.sha) + '.__meta');
});

test('10 · base de bytes desde el inventario y verificación final en cero', async () => {
  const inv = JSON.parse(fs.readFileSync(path.join(resp, 'inventario-r2-despues-de-eliminar.json'), 'utf8'));
  let r = psql('05_base_r2.sql', {bytes_bucket: inv.bytes_restantes}); assert.equal(r.status, 0, r.stderr);
  const st = (await one('select visitas.bytes_state() as s')).s; assert.deepEqual([st.baseline, st.stored, st.reserved], [2011, 0, 0]);
  r = psql('06_verificacion.sql', {admin_id: S.ids.admin});
  assert.equal(r.status, 0, r.stderr); assert.doesNotMatch(r.stdout, /\|f$/m, r.stdout);
  assert.match(r.stdout, /huellas: registros, originales, posesiones y reservas en cero\|t/); assert.match(r.stdout, /sin sesiones de Visitas anteriores a la limpieza\|t/);
});

test('11 · recuperación: no mezcla con operativos; R2 restaurado y verificado por descarga + metadatos; huellas idénticas', async () => {
  const op = rec('visits', 'visita', {producer: {code: '993'}}, 'produccion');
  assert.equal((await push('admin', [op]))[0].status, 'ok');
  let r = psql('07_recuperacion.sql', {entrada: exportFile, admin_id: S.ids.admin, restaurar_entorno: 'si'});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /Ya hay registros/);
  await S.db.query('delete from visitas.records where id = $1', [op.id]);   // solo en el ensayo: lo decidiría el propietario
  r = r2(['restaurar', exportFile, resp, '--bucket', BUCKET]); assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /restaurar: 2 restaurados y verificados · 0 pendientes/);
  const meta = JSON.parse(fs.readFileSync(objPath(k.sha) + '.__meta', 'utf8'));
  assert.deepEqual([meta.ContentType, meta.Metadata, meta.ChecksumSHA256], ['image/jpeg', {environment: 'desarrollo', uploadedat: '2026-12-10T15:00:00.000Z', uploadedby: S.ids.tecnicoA}, Buffer.from(k.sha, 'hex').toString('base64')]);
  assert.equal(shaOf(fs.readFileSync(objPath(k.sha))), k.sha);
  r = psql('07_recuperacion.sql', {entrada: exportFile, admin_id: S.ids.admin, restaurar_entorno: 'si'});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const e = JSON.parse(fs.readFileSync(exportFile, 'utf8'));
  assert.deepEqual(JSON.parse(result(r.stdout, 'registros|').split('|')[4]), e.huellas, 'huellas SHA-256 idénticas a la exportación');
  const h = await huella(); assert.equal(h.fotos_sin_blob, 0); assert.equal(h.asociaciones_no_verificadas, 0);
  assert.equal((await one(`select value from visitas.settings where key = 'environment'`)).value, 'desarrollo');
  assert.equal((await asUser(S.url, S.ids.admin, 'select visitas_api.pull(0, 500) as p')).rows[0].p.changes.length, 5, 'los equipos vuelven a recibirlos');
});

test('12 · R2 a escala de QA: 176 registrados, 0 reservas, 179 objetos; permisos denegados detienen sin tocar nada; huérfanos solo se informan', () => {
  // Réplica del inventario de Work (19-Dic-2026): 176 originales en visitas.blobs, 0 reservas, 179 objetos físicos.
  // Los 3 objetos de más se modelan como 2 huérfanos de Visitas y 1 ajeno (la clasificación real la dará el inventario).
  const base = fs.mkdtempSync(path.join(dir, 'escala-')), carpeta = path.join(base, 'respaldo'), bucketDir = path.join(base, 'r2');
  fs.mkdirSync(carpeta); const env = {FAKE_R2_DIR: bucketDir, FAKE_R2_PAGINA: '50'};
  const put = (bytes, user = 'u') => { const sha = shaOf(bytes), f = path.join(bucketDir, BUCKET, 'originales', sha.slice(0, 2), sha);
    fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, bytes);
    fs.writeFileSync(f + '.__meta', JSON.stringify({ContentType: 'image/jpeg', Metadata: {uploadedby: user, environment: 'desarrollo', uploadedat: '2026-12-01T00:00:00.000Z'}, ChecksumSHA256: Buffer.from(sha, 'hex').toString('base64')}));
    return {sha256: sha, size: bytes.length, content_type: 'image/jpeg'}; };
  const blobs = Array.from({length: 176}, (_, i) => put(Buffer.from(`foto-qa-${i}-` + 'x'.repeat(i))));
  const huerfanos = [put(Buffer.from('huerfano-1')), put(Buffer.from('huerfano-2'))];
  fs.mkdirSync(path.join(bucketDir, BUCKET, 'conectividad'), {recursive: true}); fs.writeFileSync(path.join(bucketDir, BUCKET, 'conectividad/prueba.txt'), 'ok');
  const exp = path.join(base, 'exportacion.json');
  fs.writeFileSync(exp, JSON.stringify({formato: 'casur-visitas-exportacion-2', blobs, quota_reservations: [], records: []}));
  const listado = () => fs.readdirSync(path.join(bucketDir, BUCKET), {recursive: true}).filter(f => !f.endsWith('.__meta') && fs.statSync(path.join(bucketDir, BUCKET, f)).isFile()).length;

  // Permisos denegados (token sin lectura): se detiene con código 3 y mensaje claro, sin copias ni informes engañosos.
  for (const op of ['list-objects-v2', 'head-object', 'get-object']) {
    const r = r2(['respaldar', exp, carpeta, '--bucket', BUCKET], {...env, FAKE_R2_DENEGAR: op});
    assert.equal(r.status, 3, op + r.stderr); assert.match(r.stderr, /R2 denegó «[a-z0-9-]+» \(permisos o credenciales\)/);
    assert.ok(!fs.existsSync(path.join(carpeta, 'informe-respaldar.json')));
  }
  // Token de solo lectura: la eliminación se detiene en el primer rechazo; nada se borra ni se informa como eliminado.
  let r = r2(['inventario', exp, carpeta, '--bucket', BUCKET, '--nombre', 'antes'], env);
  assert.equal(r.status, 0); assert.match(r.stdout, /179 objetos · 176 del manifiesto · 2 huérfanos de Visitas \(20 B\) · 1 ajenos \(2 B\) · bytes_restantes=22/);
  assert.equal((r.stdout.match(/HUÉRFANO \(no se elimina\)/g) || []).length, 2);
  r = r2(['respaldar', exp, carpeta, '--bucket', BUCKET], env); assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /176 objetos · 176 verificados · 0 con problema/);
  assert.equal(r2(['verificar', exp, carpeta], env).status, 0);
  r = r2(['eliminar', exp, carpeta, '--bucket', BUCKET, '--autorizado'], {...env, FAKE_R2_DENEGAR: 'delete-object'});
  assert.equal(r.status, 3); assert.equal(listado(), 179, 'nada eliminado'); assert.ok(!fs.existsSync(path.join(carpeta, 'informe-eliminacion.json')));
  // Bucket mal escrito (existe el patrón pero no el bucket): se detiene antes de clasificar «no existe» como «eliminado».
  r = r2(['eliminar', exp, carpeta, '--bucket', BUCKET + 'x', '--autorizado'], env);
  assert.equal(r.status, 2); assert.match(r.stderr, /no se pudo acceder al bucket/); assert.equal(listado(), 179);
  // Con permiso: elimina solo los 176 del manifiesto; quedan los 2 huérfanos y el ajeno, informados y con sus bytes.
  r = r2(['eliminar', exp, carpeta, '--bucket', BUCKET, '--autorizado'], env);
  assert.equal(r.status, 0, r.stdout); assert.match(r.stdout, /eliminar: 176 eliminados · 0 no existían · 0 pendientes/);
  assert.match(r.stdout, /inventario \(despues-de-eliminar\): 3 objetos · 0 del manifiesto · 2 huérfanos de Visitas \(20 B\) · 1 ajenos \(2 B\) · bytes_restantes=22/);
  assert.equal(listado(), 3); for (const h of huerfanos) assert.ok(fs.existsSync(path.join(bucketDir, BUCKET, 'originales', h.sha256.slice(0, 2), h.sha256)));
});
