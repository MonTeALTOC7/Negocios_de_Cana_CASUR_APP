// SOLO DESARROLLO: PostgreSQL efímero (16 por defecto; PG_VERSION=17 usa 17.x, p. ej. 17.11 como en la verificación de Work) (loopback, autenticación local «trust») con el shim mínimo de Supabase, la
// migración real de Visitas y una semilla de usuarios SINTÉTICOS. Los secretos se generan en cada ejecución.
import {execFileSync, spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import {catalogSql} from '../tools/generar-catalogo.mjs';

export const PG_VERSION = String(process.env.PG_VERSION || '16').replace(/[^0-9]/g, '') || '16';
const BIN = `/usr/lib/postgresql/${PG_VERSION}/bin`;
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(here, '..');
const asPostgres = (cmd, args) => execFileSync('runuser', ['-u', 'postgres', '--', path.join(BIN, cmd), ...args], {stdio: 'pipe'});

export const USERS = {   // usuarios de prueba (contraseñas efímeras de desarrollo)
  admin: {email: 'admin@visitas.dev', name: 'Administración (prueba)', role: 'admin', assignments: []},
  supervisor: {email: 'supervisor@visitas.dev', name: 'Supervisor zona 5 (prueba)', role: 'supervisor', assignments: [{scope: 'zona', value: '5-Productores'}]},
  tecnicoA: {email: 'tecnico.a@visitas.dev', name: 'Técnico A (prueba)', role: 'tecnico', assignments: [{scope: 'productor', value: '993'}, {scope: 'finca', value: '7'}]},
  tecnicoB: {email: 'tecnico.b@visitas.dev', name: 'Técnico B (prueba)', role: 'tecnico', assignments: [{scope: 'zona', value: '1-Sur'}]},
  sinPerfil: {email: 'sin.perfil@visitas.dev', name: null, role: null, assignments: []},   // cuenta de Auth de otra aplicación del proyecto: sin perfil de Visitas
  inactivo: {email: 'inactivo@visitas.dev', name: 'Usuario inactivo (prueba)', role: 'tecnico', assignments: [{scope: 'productor', value: '993'}], active: false},
};

export async function startPostgres({port = 54329, environment = 'desarrollo', bare = false} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-visitas-pg-'));
  execFileSync('chown', ['postgres:postgres', dir]);
  const data = path.join(dir, 'data');
  asPostgres('initdb', ['-D', data, '-A', 'trust', '-U', 'postgres', '--no-instructions', '-E', 'UTF8', '--locale', 'C']);
  const proc = spawn('runuser', ['-u', 'postgres', '--', path.join(BIN, 'postgres'), '-D', data, '-p', String(port), '-k', dir, '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'], {stdio: 'pipe'});
  const url = `postgresql://postgres@127.0.0.1:${port}/postgres`;
  for (let i = 0; i < 60; i++) { try { const c = new pg.Client(url); await c.connect(); await c.end(); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
  const db = new pg.Client(url); await db.connect();
  await db.query(fs.readFileSync(path.join(here, 'supabase-shim.sql'), 'utf8'));
  if (bare) return {url, db, root, migrate: async () => { for (const f of fs.readdirSync(path.join(root, 'supabase/migrations')).sort()) await db.query(fs.readFileSync(path.join(root, 'supabase/migrations', f), 'utf8')); },
    async stop() { try { await db.end(); } catch {} try { asPostgres('pg_ctl', ['-D', data, 'stop', '-m', 'fast', '-w']); } catch { proc.kill('SIGKILL'); } fs.rmSync(dir, {recursive: true, force: true}); }};
  for (const f of fs.readdirSync(path.join(root, 'supabase/migrations')).sort()) await db.query(fs.readFileSync(path.join(root, 'supabase/migrations', f), 'utf8'));
  const blobSecret = crypto.randomBytes(32).toString('hex'), passwords = {}, ids = {};
  await db.query(`insert into visitas.settings (key, value) values ('environment', $1), ('blob_secret', $2)`, [environment, blobSecret]);
  // Catálogo del Maestro vigente (la misma fuente publicada y el mismo generador que se usan al aprovisionar).
  await db.query(catalogSql(JSON.parse(fs.readFileSync(path.resolve(root, '../../modules/produccion/data/cronologico.json'), 'utf8'))));
  for (const [k, u] of Object.entries(USERS)) {
    passwords[k] = crypto.randomBytes(9).toString('base64url');
    const {rows: [r]} = await db.query(`insert into auth.users (email, encrypted_password) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 6))) returning id`, [u.email, passwords[k]]);
    ids[k] = r.id;
    if (!u.role) continue;
    await db.query(`insert into visitas.profiles (user_id, full_name, role, active) values ($1, $2, $3, $4)`, [r.id, u.name, u.role, u.active !== false]);
    for (const a of u.assignments) await db.query(`insert into visitas.assignments (user_id, scope, value) values ($1, $2, $3)`, [r.id, a.scope, a.value]);
  }
  return {url, db, blobSecret, passwords, ids, environment,
    async stop() {
      try { await db.end(); } catch { /* cerrada */ }
      try { asPostgres('pg_ctl', ['-D', data, 'stop', '-m', 'fast', '-w']); } catch { proc.kill('SIGKILL'); }
      fs.rmSync(dir, {recursive: true, force: true});
    }};
}

/** Ejecuta SQL como un usuario autenticado (rol authenticated + claims), igual que PostgREST en Supabase. */
export async function asUser(url, userId, sql, params = []) {
  const c = new pg.Client(url); await c.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(userId ? {sub: userId, role: 'authenticated'} : {role: 'anon'})]);
    await c.query(`set local role ${userId ? 'authenticated' : 'anon'}`);
    const r = await c.query(sql, params);
    await c.query('commit'); return r;
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { await c.end(); }
}
