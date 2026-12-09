// Cuota de originales (avisos a 6 y 7 GB, bloqueo preventivo a 8 GB) y topes mensuales de operaciones clase A y B.
// PostgreSQL 16 REAL con las migraciones reales; contadores y base SINTÉTICOS (no se llena ningún bucket).
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startPostgres, asUser} from '../dev/pg.mjs';

let S;
const GB = 1e9, MB = 1e6;
const sha = () => crypto.randomBytes(32).toString('hex');
const as = (who, sql, params) => asUser(S.url, S.ids[who], sql, params);
const reserve = async (who, h, size, type = 'image/jpeg') => (await as(who, 'select visitas_api.reserve_upload($1, $2, $3) as r', [h, size, type])).rows[0].r;
const status = async who => (await as(who, 'select visitas_api.quota_status() as r')).rows[0].r;
const setQuota = (key, v) => as('admin', 'select visitas_api.admin_set_quota($1, $2)', [key, v]);
const sign = (h, size, who, type = 'image/jpeg', issued = Math.floor(Date.now() / 1000)) => ({issued, sig: crypto.createHmac('sha256', S.blobSecret).update(`${h}:${size}:${type}:${S.ids[who]}:${issued}`).digest('hex')});
const register = async (who, h, size) => { const g = sign(h, size, who); return (await as(who, 'select visitas_api.register_blob($1, $2, $3, $4, $5) as r', [h, size, 'image/jpeg', g.issued, g.sig])).rows[0].r; };
const reset = async () => { await S.db.query('delete from visitas.quota_reservations; delete from visitas.ops_usage; delete from visitas.records; delete from visitas.blobs;'); await S.db.query(`delete from visitas.settings where key not in ('environment', 'blob_secret')`); };

before(async () => { S = await startPostgres({port: 54351}); });
after(async () => { await S?.stop(); });

test('umbrales por defecto: aviso a 6 GB, alerta a 7 GB y bloqueo preventivo a 8 GB', async () => {
  await reset();
  let q = (await status('tecnicoA')).bytes; assert.deepEqual([q.warn, q.alert, q.block, q.level], [6 * GB, 7 * GB, 8 * GB, 'ok']);
  await setQuota('r2_baseline_bytes', 6 * GB - 25 * MB); q = (await status('tecnicoA')).bytes; assert.equal(q.level, 'ok', 'justo debajo de 6 GB');
  const a = await reserve('tecnicoA', sha(), 25 * MB); assert.equal(a.status, 'reserved'); assert.equal(a.quota.bytes.used, 6 * GB); assert.equal(a.quota.bytes.level, 'aviso', 'exactamente 6 GB ya avisa');
  await setQuota('r2_baseline_bytes', 7 * GB - 25 * MB); q = (await status('tecnicoA')).bytes; assert.equal(q.used, 7 * GB); assert.equal(q.level, 'alerta', 'exactamente 7 GB: alerta');
  await setQuota('r2_baseline_bytes', 8 * GB - 25 * MB - 20 * MB); q = (await status('tecnicoA')).bytes; assert.equal(q.level, 'alerta', 'bajo 8 GB sigue la alerta');
  // La reserva vigente de 25 MB ya cuenta. Una carga que haría superar 8 GB se rechaza ANTES de escribir:
  const over = await reserve('tecnicoA', sha(), 20 * MB + 1); assert.equal(over.status, 'blocked'); assert.equal(over.reason, 'bytes');
  const exact = await reserve('tecnicoA', sha(), 20 * MB); assert.equal(exact.status, 'reserved', 'llegar exactamente a 8 GB se permite'); assert.equal(exact.quota.bytes.level, 'bloqueo');
  const next = await reserve('tecnicoA', sha(), 1); assert.equal(next.status, 'blocked', 'con 8 GB no entra ni un byte');
  assert.equal((await status('tecnicoB')).bytes.used, 8 * GB, 'el estado es el mismo para todos los perfiles activos');
});
test('la base del inventario previo se configura solo por administradores y con valores válidos', async () => {
  await assert.rejects(as('tecnicoA', 'select visitas_api.admin_set_quota($1, $2)', ['r2_baseline_bytes', 1]), /Solo un administrador/);
  await assert.rejects(setQuota('r2_baseline_bytes', -1), /Valor inválido/);
  await assert.rejects(setQuota('blob_secret', 1), /desconocido/, 'no se puede tocar otra configuración');
  await setQuota('r2_baseline_bytes', 94297);
  const {rows} = await S.db.query(`select detail from visitas.audit where action = 'quota_setting' order by id desc limit 1`); assert.equal(rows[0].detail.value, 94297);
});
test('reglas inválidas de umbrales vuelven a los valores seguros', async () => {
  await reset(); await setQuota('quota_warn_bytes', 9 * GB); await setQuota('quota_alert_bytes', 1 * GB);
  const b = (await status('tecnicoA')).bytes; assert.deepEqual([b.warn, b.alert, b.block], [6 * GB, 7 * GB, 8 * GB]);
});
test('simultáneas: con espacio para 2 de 10 cargas, exactamente 2 se reservan (sin sobrepasar)', async () => {
  await reset(); await setQuota('r2_baseline_bytes', 8 * GB - 2_500_000);
  const out = await Promise.all(Array.from({length: 10}, (_, i) => reserve(i % 2 ? 'tecnicoA' : 'tecnicoB', sha(), 1_000_000)));
  assert.equal(out.filter(r => r.status === 'reserved').length, 2); assert.equal(out.filter(r => r.status === 'blocked').length, 8);
  const q = await status('admin'); assert.equal(q.bytes.reserved, 2_000_000); assert.ok(q.bytes.used <= 8 * GB);
  assert.equal(q.ops.A.used, 2, 'solo las reservas concedidas cuestan una operación de clase A');
});
test('la misma foto reservada varias veces cuenta una sola vez; una ya registrada no cuesta nada', async () => {
  await reset(); const h = sha();
  const rs = await Promise.all([reserve('tecnicoA', h, 5 * MB), reserve('tecnicoB', h, 5 * MB), reserve('admin', h, 5 * MB)]);
  assert.ok(rs.every(r => r.status === 'reserved')); assert.equal((await status('admin')).bytes.reserved, 5 * MB);
  await register('tecnicoA', h, 5 * MB);
  const q0 = await status('admin'); assert.equal(q0.bytes.stored, 5 * MB); assert.equal(q0.bytes.reserved, 0);
  const again = await reserve('tecnicoB', h, 5 * MB); assert.equal(again.status, 'exists');
  const q1 = await status('admin'); assert.equal(q1.ops.A.used, q0.ops.A.used, 'el reenvío idempotente no cuesta operación clase A'); assert.equal(q1.bytes.used, q0.bytes.used);
});
test('tope mensual de clase A: se cuenta antes de escribir y se rechaza al llegar al tope', async () => {
  await reset(); await setQuota('ops_a_monthly_cap', 3);
  const r = []; for (let i = 0; i < 5; i++) r.push(await reserve('tecnicoA', sha(), 1000));
  assert.deepEqual(r.map(x => x.status), ['reserved', 'reserved', 'reserved', 'blocked', 'blocked']); assert.equal(r[3].reason, 'ops_a');
  const q = await status('tecnicoA'); assert.deepEqual([q.ops.A.used, q.ops.A.cap, q.ops.A.level], [3, 3, 'bloqueo']);
  assert.equal(q.bytes.reserved, 3000, 'las cargas bloqueadas no reservan bytes');
});
test('tope mensual de clase B: lecturas y enlaces cuestan; HEAD (solo base) no; aviso al 80 %', async () => {
  await reset(); const h = sha(); await as('tecnicoA', 'select visitas_api.reserve_upload($1, 1000, $2)', [h, 'image/jpeg']); await register('tecnicoA', h, 1000);
  await setQuota('ops_b_monthly_cap', 5);
  const read = async (who, charge = true) => (await as(who, 'select visitas_api.authorize_read($1, $2) as r', [h, charge])).rows[0].r;
  for (let i = 0; i < 10; i++) assert.equal((await read('tecnicoA', false)).allowed, true, 'HEAD no consume');
  assert.equal((await status('tecnicoA')).ops.B.used, 0);
  const seq = []; for (let i = 0; i < 6; i++) seq.push(await read(i % 2 ? 'tecnicoA' : 'admin'));
  assert.deepEqual(seq.map(x => x.allowed), [true, true, true, true, true, false]); assert.equal(seq[5].reason, 'ops_b');
  const q = await status('admin'); assert.deepEqual([q.ops.B.used, q.ops.B.level], [5, 'bloqueo']);
  assert.equal((await read('tecnicoA', false)).allowed, true, 'con el tope alcanzado se puede seguir consultando metadatos (sin tocar R2)');
  await setQuota('ops_b_monthly_cap', 6); assert.equal((await status('admin')).ops.B.level, 'aviso', '5 de 6 = más del 80 %');
});
test('los contadores son por mes calendario UTC: otro período no cuenta', async () => {
  await reset(); await setQuota('ops_a_monthly_cap', 2);
  await S.db.query(`insert into visitas.ops_usage (period, op_class, used) values ('2020-01', 'A', 1999999)`);
  assert.equal((await reserve('tecnicoA', sha(), 100)).status, 'reserved');
  const {rows} = await S.db.query(`select period, used::int from visitas.ops_usage where op_class = 'A' order by period`); assert.equal(rows.length, 2); assert.equal(rows[1].used, 1);
  assert.match(rows[1].period, /^\d{4}-\d{2}$/);
});
test('reservas (1.4.1): el vencimiento ya no descuenta bytes, nadie las libera a pedido y registrar sigue siendo posible', async () => {
  await reset(); const h = sha();
  await reserve('tecnicoA', h, 4 * MB); assert.equal((await status('admin')).bytes.reserved, 4 * MB);
  assert.equal((await as('tecnicoB', 'select visitas_api.release_upload($1) as r', [h])).rows[0].r, false, 'otro usuario no libera');
  assert.equal((await as('tecnicoA', 'select visitas_api.release_upload($1) as r', [h])).rows[0].r, false, 'tampoco el dueño: el original pudo quedar en R2');
  assert.equal((await status('admin')).bytes.reserved, 4 * MB);
  await S.db.query(`update visitas.quota_reservations set expires_at = now() - interval '1 second'`);
  const q = await status('admin'); assert.equal(q.bytes.reserved, 4 * MB, 'una reserva vencida SIGUE contando'); assert.deepEqual([q.pending.count, q.pending.stale, q.pending.staleBytes], [1, 1, 4 * MB]);
  await assert.rejects(register('tecnicoA', h, 4 * MB + 1), /Tamaño distinto/, 'tamaño distinto del reservado');
  await register('tecnicoA', h, 4 * MB);
  const q2 = await status('admin'); assert.deepEqual([q2.bytes.stored, q2.bytes.reserved, q2.pending.count], [4 * MB, 0, 0], 'registrar tras el vencimiento: pasa a «stored» sin contarse dos veces');
  const {rows} = await S.db.query('select count(*)::int n from visitas.quota_reservations'); assert.equal(rows[0].n, 0, 'registrar consume la reserva');
});
test('perfil activo obligatorio y entradas inválidas: sin perfil no se reserva, no se cuenta y no se lee', async () => {
  await reset(); const h = sha();
  await assert.rejects(reserve('inactivo', h, 1000), /sin perfil activo/i);
  await assert.rejects(as('inactivo', 'select visitas_api.authorize_read($1) as r', [h]), /sin perfil activo/i);
  await assert.rejects(as('inactivo', 'select visitas_api.quota_status()'), /sin perfil activo/i);
  await assert.rejects(asUser(S.url, null, 'select visitas_api.reserve_upload($1, 1000, $2)', [h, 'image/jpeg']), /permission denied/);
  for (const [args, re] of [[['xx', 1000, 'image/jpeg'], /inválido/], [[h, 0, 'image/jpeg'], /inválido/], [[h, 26214401, 'image/jpeg'], /inválido/], [[h, 1000, 'text/html'], /inválido/]])
    await assert.rejects(as('tecnicoA', 'select visitas_api.reserve_upload($1, $2, $3)', args), re);
  const q = await status('admin'); assert.equal(q.ops.A.used, 0); assert.equal(q.bytes.reserved, 0);
});
test('un técnico no puede leer ni cobrar sobre originales que no le corresponden', async () => {
  await reset(); const h = sha(); await reserve('tecnicoA', h, 1000); await register('tecnicoA', h, 1000);
  assert.equal((await as('tecnicoB', 'select visitas_api.authorize_read($1) as r', [h])).rows[0].r.allowed, false, 'tecnicoB no lo ve (RLS)');
  assert.equal((await status('admin')).ops.B.used, 0, 'una lectura denegada no cuesta');
});
