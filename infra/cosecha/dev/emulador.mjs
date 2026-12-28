// SOLO DESARROLLO: PostgreSQL efímero con la migración PROPUESTA de Cosecha y un emulador mínimo de los dos servicios de Supabase
// que usa la app (Auth por contraseña y PostgREST RPC sobre «cosecha_api»), con CORS como el servicio real.
// Usuarios sintéticos y secretos generados en cada ejecución. No se conecta a ningún servicio externo.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {startPostgres} from '../../visitas/dev/pg.mjs';
const pg = createRequire(new URL('../../visitas/package.json', import.meta.url))('pg');
const here = path.dirname(new URL(import.meta.url).pathname);
export const PROPUESTAS = path.resolve(here, '../supabase/propuestas'), MIGRACION = path.join(PROPUESTAS, '20261226000100_cosecha_sync.sql');
export const USERS = {
  admin: {email: 'admin@cosecha.dev', name: 'Administración (prueba)', role: 'administrador'},
  admin2: {email: 'admin2@cosecha.dev', name: 'Segunda administración (prueba)', role: 'administrador'},
  operador: {email: 'operador@cosecha.dev', name: 'Operación (prueba)', role: 'operador'},
  consulta: {email: 'consulta@cosecha.dev', name: 'Consulta (prueba)', role: 'consulta'},
  sinAlta: {email: 'sin.alta@cosecha.dev', name: null, role: null},   // cuenta de Auth de otro módulo del mismo proyecto
  inactivo: {email: 'inactivo@cosecha.dev', name: 'Baja (prueba)', role: 'administrador', active: false},
};
export async function startDatabase({port = 54361, migrate = true} = {}) {
  const base = await startPostgres({port, bare: true}), db = base.db, passwords = {}, ids = {};
  for (const [k, u] of Object.entries(USERS)) {
    passwords[k] = crypto.randomBytes(9).toString('base64url');
    ids[k] = (await db.query(`insert into auth.users (email, encrypted_password) values ($1, extensions.crypt($2, extensions.gen_salt('bf', 6))) returning id`, [u.email, passwords[k]])).rows[0].id;
  }
  const seed = async () => { for (const [k, u] of Object.entries(USERS)) if (u.role) await db.query('insert into cosecha.miembros (user_id, nombre, rol, activo) values ($1, $2, $3, $4)', [ids[k], u.name, u.role, u.active !== false]); };
  const apply = async () => { await db.query(fs.readFileSync(MIGRACION, 'utf8')); await seed(); };
  if (migrate) await apply();
  return {url: base.url, db, passwords, ids, apply, seed, stop: base.stop};
}
export async function startApi({dbUrl, port = 54362, ttl = 3600}) {
  const key = 'dev-publishable-' + crypto.randomBytes(8).toString('hex'), secret = crypto.randomBytes(32), refresh = new Map(), pool = new pg.Pool({connectionString: dbUrl, max: 8});
  const state = {ttl, down: false, tamper: null, calls: []}, b64 = x => Buffer.from(x).toString('base64url');
  const sign = c => { const d = `${b64(JSON.stringify({alg: 'HS256', typ: 'JWT'}))}.${b64(JSON.stringify(c))}`; return `${d}.${b64(crypto.createHmac('sha256', secret).update(d).digest())}`; };
  const verify = t => { const [h, b, s] = String(t || '').split('.'); if (!s) return null; const good = crypto.createHmac('sha256', secret).update(`${h}.${b}`).digest(), sig = Buffer.from(s, 'base64url'); if (sig.length !== good.length || !crypto.timingSafeEqual(good, sig)) return null; const c = JSON.parse(Buffer.from(b, 'base64url')); return c.exp * 1000 > Date.now() ? c : null; };
  const issue = (id, sid = crypto.randomUUID()) => { const iat = Math.floor(Date.now() / 1000), rt = crypto.randomBytes(24).toString('hex'); refresh.set(rt, {id, sid}); return {access_token: sign({sub: id, role: 'authenticated', aud: 'authenticated', exp: iat + state.ttl, iat, session_id: sid}), refresh_token: rt, expires_in: state.ttl, token_type: 'bearer'}; };
  const CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, content-profile', 'Access-Control-Allow-Methods': 'POST, OPTIONS'};
  const send = (res, code, body) => { res.writeHead(code, {'Content-Type': 'application/json', ...CORS}); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const read = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => { try { r(c.length ? JSON.parse(Buffer.concat(c)) : {}); } catch { r(null); } }); });
  const bearer = req => verify(String(req.headers.authorization || '').replace(/^Bearer /, ''));
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
      if (state.down) return req.socket.destroy();
      if (req.headers.apikey !== key) return send(res, 401, {message: 'apikey inválida'});
      const body = await read(req); if (body === null) return send(res, 400, {message: 'JSON inválido'});
      if (url.pathname === '/auth/v1/token') {
        const grant = url.searchParams.get('grant_type');
        if (grant === 'password') { const {rows: [u]} = await pool.query('select id from auth.users where email = $1 and encrypted_password = extensions.crypt($2, encrypted_password)', [String(body.email || ''), String(body.password || '')]); return u ? send(res, 200, issue(u.id)) : send(res, 400, {error: 'invalid_grant'}); }
        if (grant === 'refresh_token') { const u = refresh.get(body.refresh_token); if (!u) return send(res, 400, {error: 'invalid_grant'}); refresh.delete(body.refresh_token); return send(res, 200, issue(u.id, u.sid)); }
        return send(res, 400, {error: 'unsupported_grant_type'});
      }
      if (url.pathname === '/auth/v1/logout') { const c = bearer(req); if (!c) return send(res, 401, {message: 'JWT inválido'}); for (const [rt, u] of refresh) if (url.searchParams.get('scope') === 'local' ? u.sid === c.session_id : u.id === c.sub) refresh.delete(rt);   // sin alcance, el servicio real cierra todas las sesiones de la cuenta
        res.writeHead(204, CORS); return res.end(); }
      const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
      if (m && req.method === 'POST') {
        if (req.headers['content-profile'] !== 'cosecha_api') return send(res, 406, {code: 'PGRST106', message: 'Esquema no expuesto'});
        const claims = req.headers.authorization ? bearer(req) : {role: 'anon'}; if (!claims) return send(res, 401, {code: 'PGRST303', message: 'JWT expired'});
        const names = Object.keys(body); if (names.some(n => !/^p_[a-z_]+$/.test(n))) return send(res, 400, {code: 'PGRST100', message: 'Parámetro inválido'});
        state.calls.push(m[1]);
        const c = await pool.connect();
        try {
          await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]); await c.query(`set local role ${claims.sub ? 'authenticated' : 'anon'}`);
          const {rows: [r]} = await c.query(`select cosecha_api.${m[1]}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`, names.map(n => typeof body[n] === 'object' && body[n] !== null ? JSON.stringify(body[n]) : body[n]));
          await c.query('commit'); return send(res, 200, state.tamper ? state.tamper(m[1], r.r) : r.r);
        } catch (e) { await c.query('rollback').catch(() => {}); if (e.code === '42883') return send(res, 404, {code: 'PGRST202', message: 'No existe la función'}); return send(res, e.code === '42501' ? (claims.sub ? 403 : 401) : e.code === '54000' ? 500 : 400, {code: e.code, message: e.message}); }   // códigos como PostgREST 14
        finally { c.release(); }
      }
      send(res, 404, {message: 'no encontrado'});
    } catch (e) { send(res, 500, {message: e.message}); }
  });
  for (let i = 0; ; i++) { const e = await new Promise(r => { const bad = x => r(x); server.once('error', bad); server.listen(port, '127.0.0.1', () => { server.off('error', bad); r(null); }); }); if (!e) break; if (e.code !== 'EADDRINUSE' || i >= 40) throw e; await new Promise(r => setTimeout(r, 250)); }
  return {url: `http://127.0.0.1:${server.address().port}`, key, state, async stop() { server.closeAllConnections?.(); await new Promise(r => server.close(r)); await pool.end(); }};
}
/** Uso manual: node infra/cosecha/dev/emulador.mjs — deja el servicio local en marcha e imprime cómo conectarse. */
if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const d = await startDatabase(), api = await startApi({dbUrl: d.url});
  console.log(JSON.stringify({url: api.url, key: api.key, usuarios: Object.fromEntries(Object.entries(USERS).map(([k, u]) => [k, {correo: u.email, clave: d.passwords[k], rol: u.role}]))}, null, 2));
  const stop = async () => { await api.stop(); await d.stop(); process.exit(0); }; process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
