// Matriz de seguridad del esquema remoto de Visitas, ejecutada contra PostgreSQL 16 REAL con la migración real
// (infra/visitas/supabase/migrations) y el shim mínimo de Supabase. Datos sintéticos.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startPostgres, asUser} from '../dev/pg.mjs';

let S;
const uuid = () => crypto.randomUUID();
const finding = (code, zone, extra = {}) => { const id = 'hallazgo-' + uuid(); return {id, producer: code ? {code, name: 'P ' + code, zone} : null, lotKey: code ? `${code}|01` : null, category: 'malezas', observation: 'QA', rev: 1, ...extra}; };
const push = async (who, changes) => (await asUser(S.url, who && S.ids[who], 'select visitas_api.push($1, $2::jsonb) as r', ['dev-test', JSON.stringify(changes)])).rows[0].r.results;
const pull = async (who, since = 0, limit = 200) => (await asUser(S.url, S.ids[who], 'select visitas_api.pull($1, $2) as r', [since, limit])).rows[0].r;
const change = (data, {store = 'findings', rev = data.rev ?? 1, baseRev = null} = {}) => ({store, id: data.id, rev, baseRev, data: {...data, rev}});
const sign = (sha, size, who, issued = Math.floor(Date.now() / 1000), type = 'image/jpeg') => ({issued, sig: crypto.createHmac('sha256', S.blobSecret).update(`${sha}:${size}:${type}:${S.ids[who]}:${issued}`).digest('hex')});
const as = (who, sql, params) => asUser(S.url, S.ids[who], sql, params);

before(async () => { S = await startPostgres({port: 54331}); });
after(async () => { await S?.stop(); });

test('anónimo y usuario inactivo: sin acceso', async () => {
  await assert.rejects(asUser(S.url, null, 'select visitas_api.me()'), /permission denied/);
  await assert.rejects(asUser(S.url, null, 'select * from visitas.records'), /permission denied/);
  await assert.rejects(push('inactivo', [change(finding('993', '5-Productores'))]), /sin perfil activo/i);
});
test('técnico: escribe dentro de sus asignaciones (productor y finca) y no fuera', async () => {
  const [a, b, c] = await push('tecnicoA', [change(finding('993', '5-Productores')), change(finding('7', '5-Productores')), change(finding('242', '5-Productores'))]);
  assert.equal(a.status, 'ok'); assert.equal(b.status, 'ok'); assert.equal(c.status, 'forbidden');
});
test('borrador sin productor: lo ve solo su dueño (y el administrador)', async () => {
  const d = finding(null, null); assert.equal((await push('tecnicoA', [change(d)]))[0].status, 'ok');
  const seen = async who => (await pull(who)).changes.some(x => x.id === d.id);
  assert.equal(await seen('tecnicoA'), true); assert.equal(await seen('tecnicoB'), false); assert.equal(await seen('supervisor'), false); assert.equal(await seen('admin'), true);
});
test('aislamiento entre técnicos y alcance del supervisor por zona; el dueño no cambia', async () => {
  const f = finding('993', '5-Productores'); await push('tecnicoA', [change(f)]);
  assert.equal((await pull('tecnicoB')).changes.some(x => x.id === f.id), false, 'otro técnico no lo ve');
  assert.equal((await push('tecnicoB', [change({...f, observation: 'intruso'}, {rev: 2, baseRev: 1})]))[0].status, 'forbidden');
  assert.equal((await pull('supervisor')).changes.some(x => x.id === f.id), true, 'supervisor de la zona lo ve');
  const r = await push('supervisor', [change({...f, observation: 'verificado por supervisor'}, {rev: 2, baseRev: 1})]); assert.equal(r[0].status, 'ok');
  const {rows: [row]} = await S.db.query('select owner_id, rev from visitas.records where id = $1', [f.id]);
  assert.equal(row.owner_id, S.ids.tecnicoA, 'el dueño se conserva'); assert.equal(row.rev, 2);
  assert.ok((await pull('admin')).changes.some(x => x.id === f.id), 'admin ve todo');
});
test('idempotencia y conflicto de revisiones', async () => {
  const f = finding('993', '5-Productores'), ch = change(f);
  await push('tecnicoA', [ch]); const {rows: [{count: logs1}]} = await S.db.query('select count(*) from visitas.audit');
  const again = await push('tecnicoA', [ch]); assert.equal(again[0].status, 'ok'); assert.equal(again[0].idempotent, true);
  const {rows: [{count: logs2}]} = await S.db.query('select count(*) from visitas.audit'); assert.equal(logs2, logs1, 'el reenvío no registra un cambio nuevo');
  assert.equal((await push('tecnicoA', [change({...f, observation: 'v2'}, {rev: 2, baseRev: 1})]))[0].status, 'ok');
  const stale = await push('supervisor', [change({...f, observation: 'basada en v1'}, {rev: 2, baseRev: 1})]);
  assert.equal(stale[0].status, 'conflict'); assert.equal(stale[0].remoteRev, 2); assert.equal(stale[0].remote.observation, 'v2');
});
test('fotos: el registro exige un original verificado por el Worker (firma HMAC no forjable); la reserva se consume si existe', async () => {
  const sha = crypto.createHash('sha256').update('original ' + uuid()).digest('hex'), photo = {id: 'foto-' + uuid(), sha256: sha, producer: {code: '993', zone: '5-Productores'}, lotKey: '993|01', rev: 1};
  const reg = (who, size, type, i, g) => as(who, 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [sha, size, type, i, g]);
  assert.equal((await push('tecnicoA', [change(photo, {store: 'photos'})]))[0].status, 'rejected', 'sin original registrado');
  await assert.rejects(reg('tecnicoA', 1000, 'image/jpeg', Math.floor(Date.now() / 1000), 'f'.repeat(64)), /Firma/);
  await assert.rejects(reg('tecnicoA', 1000, 'image/jpeg', Math.floor(Date.now() / 1000), null), /Firma/, 'firma ausente');
  const old = sign(sha, 1000, 'tecnicoA', Math.floor(Date.now() / 1000) - 3600);
  await assert.rejects(reg('tecnicoA', 1000, 'image/jpeg', old.issued, old.sig), /vencida/, 'firma vencida');
  const other = sign(sha, 1000, 'tecnicoB');   // firma emitida para otro usuario
  await assert.rejects(reg('tecnicoA', 1000, 'image/jpeg', other.issued, other.sig), /Firma/);
  const ok = sign(sha, 1000, 'tecnicoA');
  await assert.rejects(reg('tecnicoA', 1000, 'image/png', ok.issued, ok.sig), /Firma/, 'el tipo forma parte de la firma');
  await assert.rejects(reg('tecnicoA', 999, 'image/jpeg', ok.issued, ok.sig), /Firma/, 'el tamaño forma parte de la firma');
  assert.equal((await as('tecnicoA', 'select visitas_api.reserve_upload($1, 1000, $2) as r', [sha, 'image/jpeg'])).rows[0].r.status, 'reserved');
  await reg('tecnicoA', 1000, 'image/jpeg', ok.issued, ok.sig);
  assert.equal((await S.db.query('select count(*)::int n from visitas.quota_reservations where sha256 = $1', [sha])).rows[0].n, 0, 'el registro consume la reserva');
  // 1.4.1: con firma válida y SIN reserva (p. ej. conciliada mientras el PUT seguía en curso) también se registra: el original ya
  // está en R2 y registrarlo solo puede hacer el total más exacto. La firma prueba que pasó por la verificación del Worker.
  const sha2 = crypto.createHash('sha256').update('sin reserva ' + uuid()).digest('hex'), s2 = sign(sha2, 1000, 'tecnicoA');
  await as('tecnicoA', 'select visitas_api.register_blob($1, 1000, $2, $3, $4)', [sha2, 'image/jpeg', s2.issued, s2.sig]);
  assert.equal((await S.db.query('select count(*)::int n from visitas.blobs where sha256 = $1', [sha2])).rows[0].n, 1);
  assert.equal((await push('tecnicoA', [change(photo, {store: 'photos'})]))[0].status, 'ok');
  const can = async who => (await asUser(S.url, S.ids[who], 'select visitas_api.can_read_blob($1) as v', [sha])).rows[0].v;
  assert.equal(await can('tecnicoA'), true); assert.equal(await can('supervisor'), true); assert.equal(await can('tecnicoB'), false);
});
test('alcance en el servidor: la zona la fija el catálogo del Maestro, no el cliente', async () => {
  // El técnico B (zona 1-Sur) declara que el productor 993 es de «1-Sur»: el servidor lo ignora y lo rechaza.
  const lie = finding('993', '1-Sur'); assert.equal((await push('tecnicoB', [change(lie)]))[0].status, 'forbidden');
  const ok = finding('993', '1-Sur'); assert.equal((await push('tecnicoA', [change(ok)]))[0].status, 'ok');
  const {rows: [r]} = await S.db.query('select zone from visitas.records where id = $1', [ok.id]); assert.equal(r.zone, '5-Productores', 'zona derivada del catálogo');
  assert.equal((await pull('tecnicoB')).changes.some(x => x.id === ok.id), false);
  assert.equal((await pull('supervisor')).changes.some(x => x.id === ok.id), true, 'el supervisor de la zona real sí lo ve');
  // Productor inexistente en el Maestro: rechazado para no administradores; suerte de otro productor: rechazada.
  assert.equal((await push('tecnicoA', [change(finding('999999', '5-Productores'))]))[0].status, 'rejected');
  assert.equal((await push('tecnicoA', [change(finding('993', '5-Productores', {lotKey: '7|01'}))]))[0].status, 'rejected', 'la suerte no corresponde al productor');
});
test('asignaciones validadas contra el catálogo (productor, finca, zona y suerte) y administrador único protegido', async () => {
  const set = (a, v) => as('admin', 'select visitas_api.admin_set_assignments($1, $2::jsonb)', [S.ids.tecnicoB, JSON.stringify(v)]);
  await assert.rejects(set('admin', [{scope: 'productor', value: '999999'}]), /fuera del catálogo/);
  await assert.rejects(set('admin', [{scope: 'zona', value: '9-Inexistente'}]), /fuera del catálogo/);
  await assert.rejects(set('admin', [{scope: 'suerte', value: '993|99'}]), /fuera del catálogo/);
  await set('admin', [{scope: 'suerte', value: '993|01'}]);
  const f = finding('993', '5-Productores', {lotKey: '993|01'}), g = finding('993', '5-Productores', {lotKey: '993|02'});
  await push('tecnicoA', [change(f), change(g)]);
  const seen = async id => (await pull('tecnicoB')).changes.some(x => x.id === id);
  assert.equal(await seen(f.id), true, 'asignación por suerte'); assert.equal(await seen(g.id), false, 'otra suerte del mismo productor: no');
  await set('admin', [{scope: 'zona', value: '1-Sur'}]);
  await assert.rejects(as('admin', 'select visitas_api.admin_set_profile($1, $2, $3, $4)', [S.ids.admin, 'Administración (prueba)', 'tecnico', true]), /al menos un administrador/);
  await assert.rejects(as('admin', 'select visitas_api.admin_set_profile($1, $2, $3, $4)', [crypto.randomUUID(), 'Fantasma', 'tecnico', true]), /no existe en Auth/);
});
test('separación de entornos: un registro de otro entorno se rechaza', async () => {
  const r = await push('tecnicoA', [change(finding('993', '5-Productores', {env: 'produccion'}))]);
  assert.equal(r[0].status, 'rejected'); assert.match(r[0].message, /otro entorno/);
  const {rows} = await S.db.query(`select distinct environment from visitas.records`); assert.deepEqual(rows.map(x => x.environment), ['desarrollo']);
});
test('lectura incremental: cursor y paginación sin pérdidas', async () => {
  const list = Array.from({length: 7}, () => change(finding('7', '5-Productores'))); await push('tecnicoA', list);
  let since = 0, got = [], more = true;
  while (more) { const r = await pull('tecnicoA', since, 3); got.push(...r.changes.map(c => c.id)); since = r.cursor; more = r.hasMore; }
  for (const c of list) assert.ok(got.includes(c.id));
  assert.equal(new Set(got).size, got.length, 'sin duplicados');
});
test('no se puede eludir la API: escritura directa ajena, configuración y administración', async () => {
  await assert.rejects(asUser(S.url, S.ids.tecnicoB, `insert into visitas.records (store, id, rev, data, owner_id, environment) values ('findings', 'hallazgo-x1', 1, '{"id":"hallazgo-x1"}', $1, 'desarrollo')`, [S.ids.tecnicoA]), /row-level security/);
  await assert.rejects(asUser(S.url, S.ids.tecnicoA, 'select value from visitas.settings'), /permission denied/, 'la configuración (secreto) no es legible');
  await assert.rejects(asUser(S.url, S.ids.tecnicoA, 'select visitas_api.admin_set_assignments($1, $2::jsonb)', [S.ids.tecnicoA, '[{"scope":"zona","value":"1-Sur"}]']), /administrador/);
  await asUser(S.url, S.ids.admin, 'select visitas_api.admin_set_assignments($1, $2::jsonb)', [S.ids.tecnicoB, '[{"scope":"zona","value":"1-Sur"},{"scope":"productor","value":"993"}]']);
  assert.ok((await pull('tecnicoB')).changes.some(x => x.data.producer?.code === '993'), 'la nueva asignación habilita la lectura');
});
test('validaciones del servidor: identificador, tamaño y coherencia', async () => {
  const bad = await push('tecnicoA', [{store: 'findings', id: 'hallazgo-a', rev: 1, data: {id: 'hallazgo-b'}}, {store: 'secretos', id: 'x-1', rev: 1, data: {id: 'x-1'}},
    change(finding('993', '5-Productores', {observation: 'x'.repeat(70000)}))]);
  assert.deepEqual(bad.map(r => r.status), ['rejected', 'rejected', 'rejected']);
});
