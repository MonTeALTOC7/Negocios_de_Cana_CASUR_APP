// Migración ADITIVA sobre un proyecto Supabase COMPARTIDO simulado: PostgreSQL 16 con los roles y privilegios por defecto de
// Supabase y objetos sintéticos de Riego e Inventario. Se demuestra que Visitas no cambia nada fuera de sus esquemas
// (instantánea del catálogo antes/después, también tras la reversión), que falla cerrado sin configuración y que las
// plantillas de aprovisionamiento funcionan.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {startPostgres, asUser} from '../dev/pg.mjs';
import {catalogFrom, canonicalLot, canonicalFarm} from '../tools/generar-catalogo.mjs';

let P;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const run = (sql, vars = {}) => P.db.query(Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`:'${k}'`, `'${String(v).replace(/'/g, "''")}'`), sql));

/* Objetos de «otras aplicaciones» del mismo proyecto. */
const OTHER_APPS = `
  create schema if not exists riego; create schema if not exists inventario;
  create table riego.programaciones (id bigserial primary key, finca text not null, litros numeric, creada timestamptz default now());
  create table inventario.articulos (id bigserial primary key, sku text unique not null, existencias integer not null default 0);
  create table public.perfiles_app (id uuid primary key references auth.users(id) on delete cascade, nombre text);
  alter table riego.programaciones enable row level security; alter table inventario.articulos enable row level security; alter table public.perfiles_app enable row level security;
  create policy leer_riego on riego.programaciones for select to authenticated using (true);
  create policy leer_inv on inventario.articulos for select to authenticated using (existencias >= 0);
  create policy propio on public.perfiles_app for all to authenticated using (id = auth.uid());
  create function public.resumen_inventario() returns bigint language sql stable as $$ select coalesce(sum(existencias), 0) from inventario.articulos $$;
  create view riego.v_litros as select finca, sum(litros) litros from riego.programaciones group by finca;
  grant usage on schema riego, inventario to authenticated, anon;
  insert into riego.programaciones (finca, litros) values ('F1', 1200), ('F2', 800);
  insert into inventario.articulos (sku, existencias) values ('A-1', 10), ('B-2', 4);
  insert into auth.users (email, encrypted_password) values ('riego@otra-app.test', 'x'), ('inventario@otra-app.test', 'x');
  insert into public.perfiles_app select id, 'otra app' from auth.users;`;

/* Instantánea del catálogo de TODO lo que no es de Visitas. */
async function snapshot() {
  const q = async sql => (await P.db.query(sql)).rows;
  const notV = `n.nspname not in ('visitas', 'visitas_api', 'pg_catalog', 'information_schema', 'pg_toast') and n.nspname not like 'pg_temp%' and n.nspname not like 'pg_toast%'`;
  return {
    schemas: await q(`select n.nspname, n.nspacl::text acl, pg_get_userbyid(n.nspowner) owner from pg_namespace n where ${notV} order by 1`),
    relations: await q(`select n.nspname, c.relname, c.relkind, c.relacl::text acl, c.relrowsecurity rls, c.relforcerowsecurity frls, c.reltuples::int, pg_get_userbyid(c.relowner) owner from pg_class c join pg_namespace n on n.oid = c.relnamespace where ${notV} order by 1, 2`),
    columns: await q(`select n.nspname, c.relname, a.attname, format_type(a.atttypid, a.atttypmod) t, a.attnotnull from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace where a.attnum > 0 and not a.attisdropped and ${notV} order by 1, 2, a.attnum`),
    functions: await q(`select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) args, p.proacl::text acl, p.prosecdef, md5(p.prosrc) src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where ${notV} order by 1, 2, 3`),
    policies: await q(`select schemaname, tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname not in ('visitas', 'visitas_api') order by 1, 2, 3`),
    constraints: await q(`select n.nspname, c.conrelid::regclass::text rel, c.conname, pg_get_constraintdef(c.oid) def from pg_constraint c join pg_namespace n on n.oid = c.connamespace where ${notV} order by 1, 2, 3`),
    triggers: await q(`select tgrelid::regclass::text rel, tgname, tgisinternal from pg_trigger where tgrelid::regclass::text not like 'visitas.%' and tgrelid::regclass::text not like 'visitas_api.%' order by 1, 2`),
    defaultAcl: await q(`select pg_get_userbyid(defaclrole) r, defaclnamespace::regnamespace::text n, defaclobjtype, defaclacl::text from pg_default_acl order by 1, 2, 3`),
    extensions: await q(`select extname, extnamespace::regnamespace::text n, extversion from pg_extension order by 1`),
    roles: await q(`select rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolbypassrls, rolconfig::text from pg_roles where rolname !~ '^pg_' order by 1`),
    members: await q(`select pg_get_userbyid(roleid) r, pg_get_userbyid(member) m from pg_auth_members where pg_get_userbyid(roleid) !~ '^pg_' order by 1, 2`),
    settings: await q(`select setdatabase, setrole, setconfig::text from pg_db_role_setting order by 1, 2`),
    rows: {riego: await q('select * from riego.programaciones order by id'), inv: await q('select * from inventario.articulos order by id'), users: await q('select id, email from auth.users order by email'), perfiles: await q('select * from public.perfiles_app order by id')},
  };
}

before(async () => { P = await startPostgres({port: 54352, bare: true}); await P.db.query(OTHER_APPS); });
after(async () => { await P?.stop(); });

let before0;
test('aplicar las migraciones, la configuración y el catálogo NO cambia nada fuera de visitas / visitas_api', async () => {
  before0 = await snapshot();
  await P.migrate();
  await run(read('supabase/provision/01_configuracion.sql'), {environment: 'desarrollo', blob_secret: crypto.randomBytes(32).toString('hex'), baseline_bytes: 94297});
  const {catalogSql} = await import('../tools/generar-catalogo.mjs');
  await P.db.query(catalogSql(JSON.parse(read('../../modules/produccion/data/cronologico.json'))));
  const after1 = await snapshot();
  assert.deepEqual(after1, before0, 'el catálogo de las demás aplicaciones quedó idéntico (objetos, permisos, políticas, roles, extensiones, ajustes y datos)');
  assert.ok(before0.relations.length > 5 && before0.policies.length === 3, 'la instantánea contiene los objetos sintéticos de Riego e Inventario');
});
test('el esquema queda cerrado: anon sin nada, authenticated sin acceso directo a tablas sensibles, RLS en todo y sin vínculos a auth.users', async () => {
  const [{rows: grants}, {rows: funcs}, {rows: rls}] = await Promise.all([
    P.db.query(`select grantee, table_schema, table_name, privilege_type from information_schema.role_table_grants where table_schema in ('visitas', 'visitas_api') and grantee in ('anon', 'public')`),
    P.db.query(`select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('visitas', 'visitas_api') and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('public', p.oid, 'execute'))`),
    P.db.query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'visitas' and c.relkind = 'r' and not c.relrowsecurity`)]);
  assert.deepEqual(grants, [], 'anon/public sin permisos de tabla'); assert.deepEqual(funcs, [], 'anon/public sin EXECUTE (pese a los privilegios por defecto de Supabase)'); assert.deepEqual(rls, [], 'todas las tablas con RLS');
  const {rows: [s]} = await P.db.query(`select has_schema_privilege('anon', 'visitas', 'usage') a, has_schema_privilege('anon', 'visitas_api', 'usage') b, has_schema_privilege('authenticated', 'visitas_api', 'usage') c`);
  assert.deepEqual([s.a, s.b, s.c], [false, false, true]);
  const {rows: direct} = await P.db.query(`select table_name, privilege_type from information_schema.role_table_grants where table_schema = 'visitas' and grantee = 'authenticated' and table_name in ('settings', 'audit', 'quota_lock', 'quota_reservations', 'ops_usage', 'catalog_haciendas', 'catalog_suertes', 'profiles_x')`);
  assert.deepEqual(direct, [], 'configuración, auditoría, cuota y catálogo no son accesibles directamente');
  const {rows: fk} = await P.db.query(`select 1 from pg_constraint where confrelid = 'auth.users'::regclass and connamespace in ('visitas'::regnamespace, 'visitas_api'::regnamespace)`); assert.equal(fk.length, 0);
});
test('las plantillas de aprovisionamiento funcionan: perfil administrador-técnico y verificación de solo lectura', async () => {
  await run(read('supabase/provision/02_perfil_administrador.sql'), {admin_email: 'riego@otra-app.test', admin_name: 'Administración (prueba)'});
  const {rows} = await run(read('supabase/provision/03_verificacion.sql'));
  assert.ok(rows.length >= 10 && rows.every(r => r.ok === true), JSON.stringify(rows.filter(r => r.ok !== true)));
  // La cuenta de la otra aplicación sigue existiendo en Auth y NO obtiene perfil salvo por esta habilitación explícita.
  const {rows: [other]} = await P.db.query(`select id from auth.users where email = 'inventario@otra-app.test'`);
  await assert.rejects(asUser(P.url, other.id, 'select visitas_api.quota_status()'), /sin perfil activo/i);
  await assert.rejects(asUser(P.url, other.id, 'select visitas_api.pull(0, 10)'), /sin perfil activo/i);
  assert.equal((await asUser(P.url, other.id, 'select visitas_api.me() as r')).rows[0].r, null, 'me() vacío: el Worker responde 403');
});
test('Visitas no impide que otra aplicación elimine sus cuentas de Auth', async () => {
  const {rows: [u]} = await P.db.query(`insert into auth.users (email, encrypted_password) values ('baja@otra-app.test', 'x') returning id`);
  await asUser(P.url, (await P.db.query(`select id from auth.users where email = 'riego@otra-app.test'`)).rows[0].id, 'select visitas_api.admin_set_profile($1, $2, $3, $4)', [u.id, 'Técnico de baja (prueba)', 'tecnico', true]);
  const f = 'hallazgo-' + crypto.randomUUID();
  await asUser(P.url, u.id, 'select visitas_api.push($1, $2::jsonb)', ['d', JSON.stringify([{store: 'findings', id: f, rev: 1, data: {id: f, producer: null, rev: 1}}])]);
  await P.db.query('delete from auth.users where id = $1', [u.id]);   // no falla: no hay clave foránea desde Visitas
  const {rows} = await P.db.query('select count(*)::int n from visitas.records where id = $1', [f]); assert.equal(rows[0].n, 1, 'el registro histórico se conserva (nunca se elimina por esta vía)');
});
test('reversión: borra solo Visitas y deja el proyecto compartido exactamente como estaba; rechaza borrar datos sin confirmación', async () => {
  await assert.rejects(P.db.query(read('supabase/rollback/20261209000100_visitas_cuota_pendientes_down.sql') + read('supabase/rollback/20261208000100_visitas_cuotas_down.sql') + read('supabase/rollback/20261202000100_visitas_schema_down.sql')), /confirmar_borrado/);
  const {rows: [still]} = await P.db.query(`select count(*)::int n from pg_namespace where nspname in ('visitas', 'visitas_api')`); assert.equal(still.n, 2, 'sin confirmación no se borró nada');
  await P.db.query(`set visitas.confirmar_borrado = 'si'`);
  await P.db.query(read('supabase/rollback/20261215000100_visitas_reserva_tamano_down.sql'));   // 1.6.4: restaura las funciones de 1.4.1
  assert.match((await P.db.query(`select pg_get_functiondef('visitas.reserve_original(text,bigint,text)'::regprocedure) d`)).rows[0].d, /Tamaño distinto del reservado/, 'vuelve la definición 1.4.1');
  await P.db.query(read('supabase/rollback/20261209000100_visitas_cuota_pendientes_down.sql'));
  assert.equal((await P.db.query(`select to_regprocedure('visitas_api.admin_pending_uploads(integer,boolean)') r`)).rows[0].r, null, 'la reversión de pendientes quita la conciliación');
  await P.db.query(read('supabase/rollback/20261208000100_visitas_cuotas_down.sql'));
  assert.equal((await P.db.query(`select to_regprocedure('visitas_api.reserve_upload(text,bigint,text)') r`)).rows[0].r, null, 'la reversión de cuotas quita sus funciones');
  assert.ok((await P.db.query(`select to_regclass('visitas.records') r`)).rows[0].r, 'pero conserva el esquema base y sus datos');
  await P.db.query(read('supabase/rollback/20261202000100_visitas_schema_down.sql'));
  assert.equal((await P.db.query(`select count(*)::int n from pg_namespace where nspname in ('visitas', 'visitas_api')`)).rows[0].n, 0);
  assert.deepEqual(await snapshot(), before0, 'tras revertir, el proyecto compartido es idéntico al original');
  await P.db.query(`reset visitas.confirmar_borrado`); await P.migrate();   // y vuelve a poder aplicarse
  assert.equal((await P.db.query(`select count(*)::int n from pg_namespace where nspname in ('visitas', 'visitas_api')`)).rows[0].n, 2);
});
test('preflight: si visitas o visitas_api ya existen, la migración aborta sin crear ni cambiar nada', async () => {
  await assert.rejects(P.migrate(), /Preflight: ya existe/);
  assert.equal((await P.db.query(`select count(*)::int n from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'visitas'`)).rows[0].n > 0, true, 'lo existente no se tocó');
});
test('falla cerrado sin configuración: sin entorno ni secreto no hay escrituras ni registros de originales (incluido el caso NULL)', async () => {
  await P.db.query(read('supabase/rollback/20261209000100_visitas_cuota_pendientes_down.sql') + read('supabase/rollback/20261208000100_visitas_cuotas_down.sql')); await P.db.query(`set visitas.confirmar_borrado = 'si'`); await P.db.query(read('supabase/rollback/20261202000100_visitas_schema_down.sql')); await P.migrate();
  const {rows: [u]} = await P.db.query(`select id from auth.users where email = 'riego@otra-app.test'`);
  await P.db.query(`insert into visitas.profiles (user_id, full_name, role, active) values ($1, 'Admin de prueba', 'admin', true)`, [u.id]);
  const f = 'hallazgo-' + crypto.randomUUID(), sha = crypto.randomBytes(32).toString('hex'), now = Math.floor(Date.now() / 1000);
  assert.equal((await asUser(P.url, u.id, 'select visitas.config_ready() as r')).rows[0].r, false);
  await assert.rejects(asUser(P.url, u.id, 'select visitas_api.push($1, $2::jsonb)', ['d', JSON.stringify([{store: 'findings', id: f, rev: 1, data: {id: f}}])]), /Configuración de Visitas incompleta/);
  // Sin blob_secret la firma NUNCA es válida (antes podía evaluarse a NULL): ni con firma vacía ni con cualquier valor.
  for (const sig of ['', 'a'.repeat(64), null]) {
    const {rows: [v]} = await asUser(P.url, u.id, 'select visitas.valid_blob_signature($1, 10, $2, $3, $4) as v', [sha, 'image/jpeg', now, sig]); assert.equal(v.v, false, 'false explícito, no NULL');
    await assert.rejects(asUser(P.url, u.id, 'select visitas_api.register_blob($1, 10, $2, $3, $4)', [sha, 'image/jpeg', now, sig]), /Configuración de Visitas incompleta/);
  }
  await P.db.query(`insert into visitas.settings (key, value) values ('environment', 'desarrollo'), ('blob_secret', 'corto')`);
  assert.equal((await asUser(P.url, u.id, 'select visitas.config_ready() as r')).rows[0].r, false, 'un secreto de menos de 32 caracteres no sirve');
  await assert.rejects(asUser(P.url, u.id, 'select visitas_api.reserve_upload($1, 10, $2)', [sha, 'image/jpeg']), /Configuración de Visitas incompleta/);
  await P.db.query(`update visitas.settings set value = 'produccion-x' where key = 'environment'`);
  assert.equal((await asUser(P.url, u.id, 'select visitas.config_ready() as r')).rows[0].r, false, 'entorno desconocido');
});
test('generador del catálogo: identidades canónicas del Maestro y cobertura completa', async () => {
  assert.equal(canonicalLot('1'), '01'); assert.equal(canonicalLot('5a'), '05A'); assert.equal(canonicalFarm('0993'), '993'); assert.equal(canonicalFarm('993.0'), '993');
  const crono = JSON.parse(read('../../modules/produccion/data/cronologico.json')), {farms, lots} = catalogFrom(crono);
  assert.equal(farms.length, crono.producers.length, 'una hacienda por productor del Maestro');
  assert.equal(lots.length, new Set(crono.producers.flatMap(p => p.details.map(d => `${canonicalFarm(d.permanentIdentity?.code ?? d.code)}|${canonicalLot(d.permanentIdentity?.lot ?? d.suerte)}`))).size, 'ninguna suerte omitida');
  assert.ok(farms.every(f => f.zone && /^[0-9A-Z]+$/.test(f.code)));
});
