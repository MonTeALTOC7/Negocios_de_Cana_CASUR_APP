// Puesta en operación Zafra 2026/2027 · ensayo en AISLAMIENTO de infra/visitas/operacion/ (inventario, transición,
// verificación y reversión) con psql real sobre PostgreSQL con las migraciones y las propuestas aplicadas en QA.
// Datos y usuarios SINTÉTICOS. No sustituye la ejecución supervisada de Work sobre el proyecto real.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startPostgres, asUser, PG_VERSION} from '../dev/pg.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), OP = path.join(root, 'operacion');
const HUELLA = fs.readFileSync(path.join(root, 'tools/huella-visitas.sql'), 'utf8');
const LOTE = 'zafra-2026-27';
let S, corte;
const huella = async () => { const h = JSON.parse((await S.db.query(HUELLA)).rows[0].huella); delete h.servidor; return h; };
const psql = (file, vars) => spawnSync('psql', [S.url, '-X', '-A', '-F', '|', ...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), '-f', path.join(OP, file)], {encoding: 'utf8'});
const push = async (who, changes) => (await asUser(S.url, S.ids[who], 'select visitas_api.push($1, $2::jsonb) as r', ['equipo-prueba', JSON.stringify(changes)])).rows[0].r.results;
const rec = (store, prefix, data, env) => { const id = `${prefix}-${crypto.randomUUID()}`; return {store, id, rev: 1, baseRev: null, data: {id, ...data, ...(env ? {env} : {})}}; };
const at = ms => new Date(Date.now() + ms).toISOString();
const ids = {};

before(async () => {
  S = await startPostgres({port: 54480 + Number(PG_VERSION) % 10});
  // --- Datos de PRUEBA (anteriores al corte) ---
  const v = rec('visits', 'visita', {producer: {code: '993'}, createdAt: at(-86400000)});
  const f = rec('findings', 'hallazgo', {producer: {code: '993'}, lotKey: '993|01', visitId: v.id, createdAt: at(-86000000)});
  const borrado = rec('findings', 'hallazgo', {producer: {code: '993'}, lotKey: '993|01', createdAt: at(-80000000), deletedAt: at(-70000000)});
  const sha = crypto.createHash('sha256').update('foto ' + crypto.randomUUID()).digest('hex'), issued = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', S.blobSecret).update(`${sha}:4096:image/jpeg:${S.ids.tecnicoA}:${issued}`).digest('hex');
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [sha, 4096, 'image/jpeg']);
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [sha, 4096, 'image/jpeg', issued, sig]);
  const foto = rec('photos', 'foto', {sha256: sha, producer: {code: '993'}, lotKey: '993|01', findingId: f.id, createdAt: at(-85000000)});
  for (const r of await push('admin', [v])) assert.equal(r.status, 'ok');
  for (const r of await push('tecnicoA', [f, borrado, foto])) assert.equal(r.status, 'ok', JSON.stringify(r));
  const sup = rec('findings', 'hallazgo', {producer: {code: '993'}, createdAt: at(-60000000)});
  for (const r of await push('supervisor', [sup])) assert.equal(r.status, 'ok');
  Object.assign(ids, {v: v.id, f: f.id, borrado: borrado.id, foto: foto.id, sup: sup.id, sha});
  // Propuestas aplicadas en QA (posesiones r3 y confirmación de archivo), después de existir datos, como en QA.
  await S.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8'));
  await S.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql'), 'utf8'));
  await new Promise(r => setTimeout(r, 50));
  corte = new Date().toISOString();
  await new Promise(r => setTimeout(r, 50));
  // --- Después del corte: uno capturado sin conexión ANTES del corte (prueba) y uno real (operativo) ---
  const offline = rec('findings', 'hallazgo', {producer: {code: '993'}, createdAt: at(-3600000)});
  const real = rec('visits', 'visita', {producer: {code: '993'}, createdAt: at(1000)});
  for (const r of await push('admin', [offline, real])) assert.equal(r.status, 'ok');
  Object.assign(ids, {offline: offline.id, real: real.id});
});
after(async () => { await S?.stop(); });

const base = () => ({corte, archivar: '', conservar: ''});

test(`inventario: clasifica sin modificar nada (PostgreSQL ${PG_VERSION})`, async () => {
  const pre = await huella();
  const r = psql('01_inventario.sql', base());
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(await huella(), pre, 'el inventario no cambia nada');
  const resumen = r.stdout.split('\n').find((l, i, a) => a[i - 1]?.startsWith('a_archivar|'));
  assert.equal(resumen, '6|1|1|0|1', 'a_archivar|a_conservar|eliminaciones|documentos|capturados antes de enviarse');
  assert.ok(!r.stdout.includes('@visitas.dev'), 'sin correos en la salida');
  assert.ok(!r.stdout.includes(S.blobSecret), 'sin secretos en la salida');
  assert.match(r.stdout, /prueba\|findings\|/); assert.match(r.stdout, new RegExp(`operativo\\|visits\\|${ids.real}`));
});

test('inventario: «conservar» y «archivar» corrigen casos puntuales', () => {
  const r = psql('01_inventario.sql', {...base(), conservar: `findings:${ids.offline}`, archivar: `visits:${ids.real}`});
  assert.equal(r.status, 0, r.stderr);
  const resumen = r.stdout.split('\n').find((l, i, a) => a[i - 1]?.startsWith('a_archivar|'));
  assert.equal(resumen.split('|').slice(0, 2).join('|'), '6|1');
  assert.match(r.stdout, new RegExp(`operativo\\|findings\\|${ids.offline}`)); assert.match(r.stdout, new RegExp(`prueba\\|visits\\|${ids.real}`));
});

test('transición: con un conteo distinto al del inventario se detiene sin cambiar nada', async () => {
  const pre = await huella();
  const r = psql('02_transicion.sql', {...base(), esperados: 5, lote: LOTE, admin_id: S.ids.admin, sinteticos: ''});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /Se esperaban 5 registros de prueba y la clasificación da 6/);
  assert.deepEqual(await huella(), pre);
  assert.equal((await S.db.query(`select to_regnamespace('visitas_archivo') as n`)).rows[0].n, null, 'ni siquiera crea el esquema');
});

test('transición: el perfil personal no puede marcarse como sintético', () => {
  const r = psql('02_transicion.sql', {...base(), esperados: 6, lote: LOTE, admin_id: S.ids.admin, sinteticos: S.ids.admin});
  assert.notEqual(r.status, 0); assert.match(r.stderr, /perfil personal/);
});

test('transición completa: archiva, pasa a producción, reclasifica y bloquea el reingreso de datos de prueba', async () => {
  const pre = await huella(), seqPre = Number((await S.db.query('select last_value from visitas.change_seq')).rows[0].last_value);
  const r = psql('02_transicion.sql', {...base(), esperados: 6, lote: LOTE, admin_id: S.ids.admin, sinteticos: `${S.ids.tecnicoB},${S.ids.supervisor}`});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const post = await huella();
  assert.deepEqual(post.records, {visits: 1}); assert.equal(post.blobs, pre.blobs); assert.equal(post.blobs_md5, pre.blobs_md5, 'originales intactos');
  assert.equal(post.posesiones_md5, pre.posesiones_md5, 'posesiones intactas'); assert.deepEqual(post.catalogo, pre.catalogo);
  const arch = (await S.db.query(`select store, id, rev, data from visitas_archivo.records where lote = $1`, [LOTE])).rows;
  assert.equal(arch.length, 6); assert.ok(arch.some(a => a.id === ids.borrado && a.data.deletedAt), 'eliminación lógica archivada');
  const live = (await S.db.query(`select id, environment, seq, rev from visitas.records`)).rows;
  assert.deepEqual(live.map(x => [x.id, x.environment, x.rev]), [[ids.real, 'produccion', 1]]); assert.ok(Number(live[0].seq) > seqPre, 'seq nuevo, sin reinicio');
  // La API informa «produccion» (la franja de desarrollo desaparece por la razón correcta).
  assert.equal((await asUser(S.url, S.ids.admin, 'select visitas_api.me() as m')).rows[0].m.environment, 'produccion');
  // Un equipo que aún conserve la sesión de desarrollo no puede volver a subir datos de prueba.
  const viejo = {store: 'findings', id: ids.f, rev: 2, baseRev: 1, data: {id: ids.f, producer: {code: '993'}, env: 'desarrollo'}};
  assert.equal((await push('admin', [viejo]))[0].status, 'rejected');
  const nuevo = rec('findings', 'hallazgo', {producer: {code: '993'}, createdAt: at(0)}, 'produccion');
  assert.equal((await push('admin', [nuevo]))[0].status, 'ok');
  assert.equal((await S.db.query(`select environment from visitas.records where id = $1`, [nuevo.id])).rows[0].environment, 'produccion');
  // Un equipo nuevo (cursor 0) recibe solo lo operativo.
  const pulled = (await asUser(S.url, S.ids.admin, 'select visitas_api.pull(0, 500) as p')).rows[0].p.changes.map(c => c.id).sort();
  assert.deepEqual(pulled, [ids.real, nuevo.id].sort());
  // Perfiles sintéticos desactivados (no borrados); el archivo no es accesible por la API.
  await assert.rejects(push('tecnicoB', [rec('findings', 'hallazgo', {producer: {code: '993'}}, 'produccion')]), /sin perfil activo/i);
  assert.equal((await S.db.query(`select count(*)::int as n from visitas.profiles where user_id = $1`, [S.ids.tecnicoB])).rows[0].n, 1);
  await assert.rejects(asUser(S.url, S.ids.admin, 'select count(*) from visitas_archivo.records'), /permission denied/);
  // Verificación posterior: todo ok.
  const v = psql('04_verificacion.sql', {lote: LOTE});
  assert.equal(v.status, 0, v.stderr); assert.doesNotMatch(v.stdout, /\|f$/m, v.stdout); assert.match(v.stdout, /constancia en auditoría\|t/);
  // No se puede aplicar dos veces.
  const again = psql('02_transicion.sql', {...base(), esperados: 0, lote: 'otro-lote', admin_id: S.ids.admin, sinteticos: ''});
  assert.notEqual(again.status, 0); assert.match(again.stderr, /no es «desarrollo»/);
});

test('reversión: devuelve los registros idénticos con número de cambio nuevo, reactiva perfiles y restaura el entorno', async () => {
  const seqPre = Number((await S.db.query('select last_value from visitas.change_seq')).rows[0].last_value);
  const r = psql('03_reversion.sql', {lote: LOTE, admin_id: S.ids.admin, restaurar_entorno: 'si'});
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const rows = (await S.db.query(`select r.id, r.environment, r.seq from visitas.records r join visitas_archivo.records a on a.store = r.store and a.id = r.id and a.rev = r.rev and a.data = r.data where a.lote = $1`, [LOTE])).rows;
  assert.equal(rows.length, 6, 'los 6 vuelven idénticos'); assert.ok(rows.every(x => Number(x.seq) > seqPre), 'los equipos los vuelven a recibir');
  assert.ok((await S.db.query(`select bool_and(environment = 'desarrollo') as ok from visitas.records`)).rows[0].ok);
  assert.equal((await S.db.query(`select value from visitas.settings where key = 'environment'`)).rows[0].value, 'desarrollo');
  assert.equal((await S.db.query(`select active from visitas.profiles where user_id = $1`, [S.ids.tecnicoB])).rows[0].active, true);
  assert.equal((await S.db.query(`select count(*)::int as n from visitas_archivo.records where lote = $1`, [LOTE])).rows[0].n, 6, 'el archivo se conserva');
  const h = await huella(); assert.equal(h.fotos_sin_blob, 0); assert.equal(h.asociaciones_no_verificadas, 0);
});
