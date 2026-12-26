// Permisos, inmutabilidad e idempotencia de la API de Cosecha, con la RLS y los roles reales de PostgreSQL.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startDatabase} from '../dev/emulador.mjs';
import {asUser} from '../../visitas/dev/pg.mjs';
import {wire, decision, source, load, sha, uid} from './ayuda.mjs';

test('API de Cosecha', async t => {
  const d = await startDatabase({port: 54372}); t.after(() => d.stop());
  const as = (who, sql, p) => asUser(d.url, who ? d.ids[who] : null, sql, p), enviar = async (who, recs, equipo = 'Equipo') => (await as(who, 'select cosecha_api.enviar($1::jsonb, $2) r', [JSON.stringify(recs), equipo])).rows[0].r;
  const traer = async (who, desde = 0, lim = 200) => (await as(who, 'select cosecha_api.traer($1, $2) r', [desde, lim])).rows[0].r, estado = async who => (await as(who, 'select cosecha_api.estado() r')).rows[0].r;
  const total = async () => (await d.db.query('select count(*)::int n from cosecha.registros')).rows[0].n;

  await t.test('sin sesión no se puede usar la API ni ver las tablas', async () => {
    for (const sql of ['select cosecha_api.estado()', 'select cosecha_api.traer(0, 10)', `select cosecha_api.enviar('[]'::jsonb)`, 'select * from cosecha.registros', 'select * from cosecha.miembros', 'select * from cosecha.ajustes'])
      await assert.rejects(as(null, sql), /permission denied/, sql);
  });
  await t.test('una cuenta con sesión no puede leer ni escribir las tablas directamente', async () => {
    for (const who of ['admin', 'consulta', 'sinAlta']) for (const sql of ['select * from cosecha.registros', 'select * from cosecha.miembros', `insert into cosecha.miembros (user_id, nombre, rol) values (gen_random_uuid(), 'Intruso', 'administrador')`, `update cosecha.miembros set rol = 'administrador'`, 'delete from cosecha.registros', 'select cosecha.rol()', `select cosecha.tope('total_bytes')`])
      await assert.rejects(as(who, sql), /permission denied/, who + ': ' + sql);
  });
  await t.test('una cuenta de otro módulo, sin alta, no obtiene nada', async () => {
    assert.deepEqual(await estado('sinAlta'), {protocolo: 1, miembro: false});
    await assert.rejects(traer('sinAlta'), /no está autorizada/); await assert.rejects(enviar('sinAlta', []), /no está autorizada/);
  });
  await t.test('una persona dada de baja pierde el acceso', async () => {
    assert.equal((await estado('inactivo')).miembro, false); await assert.rejects(traer('inactivo'), /no está autorizada/);
  });
  await t.test('el estado informa el rol y no expone identificadores', async () => {
    const e = await estado('operador'); assert.equal(e.rol, 'operador'); assert.equal(e.miembro, true);
    assert.doesNotMatch(JSON.stringify(e), /[0-9a-f]{8}-[0-9a-f]{4}-/);
  });
  const s = source(), l = load(3), d1 = decision('estado', '90|01', 'final');
  await t.test('administración envía fuentes, báscula y decisiones', async () => {
    const r = await enviar('admin', [wire('sources', s), wire('loads', l), wire('decisions', d1)]);
    assert.deepEqual(r.agregados, [s.id, l.id, d1.id]); assert.deepEqual(r.rechazados, []); assert.equal(r.ultimo, 3);
  });
  await t.test('repetir el envío no duplica', async () => {
    const r = await enviar('admin2', [wire('sources', s), wire('loads', l), wire('decisions', d1)]);
    assert.deepEqual(r.agregados, []); assert.deepEqual(r.repetidos, [s.id, l.id, d1.id]); assert.equal(await total(), 3);
  });
  await t.test('un identificador existente con otro contenido se rechaza: nunca se sobrescribe', async () => {
    const r = await enviar('admin', [wire('decisions', {...d1, value: 'cosecha'})]);
    assert.deepEqual(r.rechazados, [{id: d1.id, motivo: 'distinto'}]);
    assert.equal(JSON.parse((await traer('consulta')).registros.find(x => x.id === d1.id).contenido).value, 'final');
  });
  await t.test('el contenido se verifica contra su SHA-256', async () => {
    const w = wire('decisions', decision('estado', '90|02', 'final')); const r = await enviar('admin', [{...w, sha256: sha('otra cosa')}]);
    assert.deepEqual(r.rechazados, [{id: w.id, motivo: 'verificacion'}]);
  });
  await t.test('registros mal formados se rechazan uno por uno sin frenar a los válidos', async () => {
    const ok = wire('decisions', decision('area', '90|03', 12.5)), noJson = {id: uid(), clase: 'decisions', zafra: null, contenido: 'no es json', sha256: sha('no es json')}, otroId = {...wire('decisions', decision('area', '90|04', 3)), id: uid()};
    const r = await enviar('admin', [{id: 'x', clase: 'decisions', contenido: '{}', sha256: sha('{}')}, {...ok, id: uid(), clase: 'otra'}, noJson, otroId, ok, {...wire('decisions', decision('area', '90|05', 3)), zafra: '2026'}]);
    assert.deepEqual(r.agregados, [ok.id]); assert.deepEqual(r.rechazados.map(x => x.motivo), ['identificador', 'clase', 'json', 'json', 'zafra']);
  });
  await t.test('operación solo envía decisiones', async () => {
    const dd = decision('estado', '90|06', 'cosecha'), ss = source(), r = await enviar('operador', [wire('sources', ss), wire('loads', load(1, 5000)), wire('decisions', dd)]);
    assert.deepEqual(r.agregados, [dd.id]); assert.deepEqual(r.rechazados.map(x => x.motivo), ['permiso', 'permiso']);
  });
  await t.test('consulta lee todo y no envía nada', async () => {
    const n = await total(); await assert.rejects(enviar('consulta', [wire('decisions', decision('estado', '90|07', 'final'))]), /solo puede consultar/);
    assert.equal(await total(), n); assert.equal((await traer('consulta')).registros.length, n);
  });
  await t.test('traer devuelve en orden, desde el cursor, y avisa si queda más', async () => {
    const a = await traer('operador', 0, 2); assert.equal(a.registros.length, 2); assert.equal(a.mas, true); assert.deepEqual(a.registros.map(x => x.seq), [1, 2]);
    const b = await traer('operador', a.hasta, 500); assert.equal(b.mas, false); assert.equal(b.registros[0].seq, 3); assert.equal(b.hasta, b.ultimo);
    assert.deepEqual((await traer('operador', b.ultimo)).registros, []);
    for (const x of [...a.registros, ...b.registros]) assert.equal(sha(x.contenido), x.sha256);
  });
  await t.test('lo recibido es el texto exacto que se envió', async () => {
    const raro = decision('alias', '90|ñandú «x»', '90|01', {data: {nota: 'línea\ncon "comillas" y ünicode 𝄞'}}), w = wire('decisions', raro); await enviar('admin', [w]);
    assert.equal((await traer('admin')).registros.find(x => x.id === raro.id).contenido, w.contenido);
  });
  await t.test('nadie puede modificar ni borrar un registro, tampoco con acceso directo', async () => {
    await assert.rejects(d.db.query(`update cosecha.registros set contenido = '{}' where id = $1`, [d1.id]), /solo se agregan/);
    await assert.rejects(d.db.query('delete from cosecha.registros where id = $1', [d1.id]), /solo se agregan/);
    await assert.rejects(d.db.query('truncate cosecha.registros'), /solo se agregan/);
  });
  await t.test('topes: registro, cantidad por envío y cupo total', async () => {
    await d.db.query(`update cosecha.ajustes set valor = 600 where clave = 'registro_bytes'`);
    const grande = wire('decisions', decision('alias', '90|08', 'x'.repeat(380), {data: {a: 'y'.repeat(380)}}));
    assert.deepEqual((await enviar('admin', [grande])).rechazados, [{id: grande.id, motivo: 'tamano'}]);
    await d.db.query(`update cosecha.ajustes set valor = 3000000 where clave = 'registro_bytes'; update cosecha.ajustes set valor = 2 where clave = 'envio_registros'`);
    await assert.rejects(enviar('admin', [1, 2, 3].map(i => wire('decisions', decision('estado', '91|0' + i, 'final')))), /demasiados registros/);
    await d.db.query(`update cosecha.ajustes set valor = 200 where clave = 'envio_registros'; update cosecha.ajustes set valor = (select sum(bytes) + 300 from cosecha.registros) where clave = 'total_bytes'`);
    const [a, b] = [1, 2].map(i => wire('decisions', decision('estado', '92|0' + i, 'final'))), r = await enviar('admin', [a, b]);
    assert.deepEqual(r.agregados, [a.id]); assert.deepEqual(r.rechazados, [{id: b.id, motivo: 'cupo'}]);
    await d.db.query(`update cosecha.ajustes set valor = 80000000 where clave = 'total_bytes'`);
    assert.deepEqual((await enviar('admin', [b])).agregados, [b.id]);
  });
  await t.test('envíos simultáneos de dos equipos: todo entra una vez y con orden único', async () => {
    const antes = await total(), mk = n => Array.from({length: 40}, (_, i) => wire('decisions', decision('estado', `${n}|${i}`, 'final'))), A = mk(93), B = mk(94), comun = mk(95);
    const [ra, rb] = await Promise.all([enviar('admin', [...A, ...comun]), enviar('admin2', [...comun, ...B])]);
    assert.equal(ra.agregados.length + rb.agregados.length, 120); assert.equal(ra.repetidos.length + rb.repetidos.length, 40); assert.equal(await total(), antes + 120);
    const seqs = (await d.db.query('select seq from cosecha.registros order by seq')).rows.map(r => Number(r.seq)); assert.equal(new Set(seqs).size, seqs.length);
  });
  await t.test('queda registrado quién envió, sin exponerlo por la API', async () => {
    assert.equal((await d.db.query('select count(*)::int n from cosecha.registros where autor = $1', [d.ids.operador])).rows[0].n, 1);
    assert.doesNotMatch(JSON.stringify(await traer('consulta', 0, 500)), new RegExp(d.ids.admin));
  });
});
