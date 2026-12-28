// La migración propuesta de Cosecha sobre PostgreSQL real: es aditiva, se niega a pisar, no toca otros esquemas y se revierte.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {startDatabase, MIGRACION, PROPUESTAS} from '../dev/emulador.mjs';
import {asUser} from '../../visitas/dev/pg.mjs';
import {wire, decision} from './ayuda.mjs';

const huella = async db => (await db.query(`select n.nspname || '.' || c.relname || ':' || c.relkind::text || ':' || coalesce(c.relacl::text, '') as x from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname not in ('cosecha', 'cosecha_api', 'pg_catalog', 'information_schema', 'pg_toast') order by 1`)).rows.map(r => r.x).join('\n')
  + '\n' + (await db.query(`select n.nspname || '.' || p.proname || ':' || coalesce(p.proacl::text, '') as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname not in ('cosecha', 'cosecha_api', 'pg_catalog', 'information_schema') order by 1`)).rows.map(r => r.x).join('\n')
  + '\n' + (await db.query(`select rolname || ':' || rolsuper::text || rolbypassrls::text || rolcreaterole::text as x from pg_roles where rolname !~ '^pg_' order by 1`)).rows.map(r => r.x).join('\n')
  + '\n' + (await db.query(`select coalesce(string_agg(defaclrole::regrole::text || ':' || defaclnamespace::text || ':' || defaclobjtype::text || ':' || defaclacl::text, E'\n' order by 1), '') as x from pg_default_acl`)).rows[0].x;
const psql = (url, args) => execFileSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A', ...args], {stdio: 'pipe'}).toString();
// Los textos se envían enteros en una sola consulta, como hace el editor SQL del panel.
const texto = f => fs.readFileSync(path.resolve(PROPUESTAS, `../provision/${f}.sql`), 'utf8'), REVERSION = fs.readFileSync(path.join(PROPUESTAS, '20261226000100_cosecha_sync.rollback.sql'), 'utf8'), retirada = REVERSION.replace("api_retirada constant text := 'no'", "api_retirada constant text := 'si'");

test('migración de Cosecha', async t => {
  const d = await startDatabase({port: 54371, migrate: false}); t.after(() => d.stop());
  // Otros módulos del mismo proyecto: no deben cambiar.
  await d.db.query(`create schema visitas; create table visitas.records (id text primary key, v text); insert into visitas.records values ('a', 'visita');
    create table public.riegos (id int primary key, v text); insert into public.riegos values (1, 'riego'); create table public.inventario (id int primary key, v text); insert into public.inventario values (1, 'inv');`);
  const antes = await huella(d.db), datos = async () => JSON.stringify((await d.db.query(`select (select array_agg(r order by id) from visitas.records r) a, (select array_agg(r order by id) from public.riegos r) b, (select array_agg(r order by id) from public.inventario r) c`)).rows);
  const datosAntes = await datos();

  await t.test('se aplica y crea solo cosecha y cosecha_api', async () => {
    const esquemas = async () => (await d.db.query(`select nspname from pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema' order by 1`)).rows.map(r => r.nspname);
    const previos = await esquemas(); await d.apply();
    assert.deepEqual((await esquemas()).filter(s => !previos.includes(s)), ['cosecha', 'cosecha_api']);
  });
  await t.test('no modifica objetos, permisos, roles ni datos de otros esquemas', async () => {
    assert.equal(await huella(d.db), antes); assert.equal(await datos(), datosAntes);
  });
  await t.test('no menciona otros esquemas de la aplicación', () => {
    const sql = fs.readFileSync(MIGRACION, 'utf8').replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(sql, /\b(visitas|visitas_api|public|storage|riego|inventario)\./i);
    assert.doesNotMatch(sql, /\b(alter\s+role|alter\s+default\s+privileges|create\s+extension|drop\s+|truncate\s+(?!on\b)|alter\s+database|create\s+role)\b/i);
  });
  await t.test('repetirla aborta sin cambiar nada', async () => {
    await d.db.query(`insert into cosecha.registros (id, clase, contenido, sha256, bytes, autor) values ('registro-previo', 'decisions', '{}', repeat('0', 64), 2, gen_random_uuid())`);
    await assert.rejects(d.db.query(fs.readFileSync(MIGRACION, 'utf8')), /ya existe el esquema cosecha/);
    assert.equal((await d.db.query('select count(*)::int n from cosecha.registros')).rows[0].n, 1);
  });
  await t.test('la verificación de solo lectura aprueba todos los controles', () => {
    const out = psql(d.url, ['-f', path.resolve(PROPUESTAS, '../provision/02_verificacion.sql')]).trim().split('\n').filter(l => /\|[tf]$/.test(l));
    assert.equal(out.length, 8); for (const l of out) assert.match(l, /\|t$/, l);
  });
  await t.test('el alta de una persona usa su cuenta existente y se puede repetir', async () => {
    for (const rol of ['consulta', 'operador']) assert.equal((await d.db.query(texto('01_miembro').replace('EL_CORREO', ' SIN.ALTA@cosecha.dev ').replace("v_rol constant text := 'administrador'", `v_rol constant text := '${rol}'`))).at(-1).rows[0].resultado, 'Alta correcta');
    assert.equal((await d.db.query('select count(*)::int n from cosecha.miembros where user_id = $1', [d.ids.sinAlta])).rows[0].n, 1);
    assert.equal((await asUser(d.url, d.ids.sinAlta, 'select cosecha_api.estado() r')).rows[0].r.rol, 'operador');
    await d.db.query('delete from cosecha.miembros where user_id = $1', [d.ids.sinAlta]);
  });
  await t.test('el alta avisa si el correo no existe o quedó sin reemplazar, y no agrega a nadie', async () => {
    const n = async () => (await d.db.query('select count(*)::int n from cosecha.miembros')).rows[0].n, antes = await n();
    await assert.rejects(d.db.query(texto('01_miembro')), /Alta NO realizada/); await assert.rejects(d.db.query(texto('01_miembro').replace('EL_CORREO', 'nadie@cosecha.dev')), /Alta NO realizada/); assert.equal(await n(), antes);
  });
  await t.test('la verificación detecta un pegado sin la última línea', async () => {
    await d.db.query('begin; revoke execute on function cosecha_api.enviar(jsonb, text, boolean) from authenticated'); const {rows} = await d.db.query(texto('02_verificacion')); await d.db.query('rollback');
    assert.deepEqual(rows.filter(r => r.ok === false).map(r => r.control), ['con cuenta se puede enviar']);
  });
  await t.test('los textos para el panel no usan órdenes de psql', () => {
    for (const s of [fs.readFileSync(MIGRACION, 'utf8'), REVERSION, texto('01_miembro'), texto('02_verificacion')]) assert.doesNotMatch(s, /^\s*\\|:'/m);
  });
  await t.test('la reversión se niega si cosecha_api sigue expuesto o si hay registros sin confirmar', async () => {
    await assert.rejects(d.db.query(REVERSION), /primero quitá cosecha_api de Exposed schemas/);
    await assert.rejects(d.db.query(retirada), /hay 1 registros de Cosecha/);
    assert.equal((await d.db.query(`select count(*)::int n from pg_namespace where nspname in ('cosecha', 'cosecha_api')`)).rows[0].n, 2);
  });
  await t.test('la reversión confirmada quita solo cosecha y cosecha_api', async () => {
    const r = await d.db.query(retirada.replace("confirmacion constant text := 'no'", "confirmacion constant text := 'BORRAR REGISTROS'")); assert.equal(r.at(-1).rows[0].resultado, 'Cosecha retirada');
    assert.equal((await d.db.query(`select count(*)::int n from pg_namespace where nspname in ('cosecha', 'cosecha_api')`)).rows[0].n, 0);
    assert.equal(await huella(d.db), antes); assert.equal(await datos(), datosAntes);
  });
  await t.test('después de revertir se puede volver a aplicar', async () => {
    await d.apply(); const r = wire('decisions', decision('estado', '90|01', 'final'));
    assert.deepEqual((await asUser(d.url, d.ids.admin, 'select cosecha_api.enviar($1::jsonb) r', [JSON.stringify([r])])).rows[0].r.agregados, [r.id]);
  });
});
