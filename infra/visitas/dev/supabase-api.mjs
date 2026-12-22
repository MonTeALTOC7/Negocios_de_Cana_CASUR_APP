// SOLO DESARROLLO: emula los dos servicios de Supabase que usa el Worker, sobre el PostgreSQL local:
//   · Auth (GoTrue): POST /auth/v1/token?grant_type=password|refresh_token · GET /auth/v1/.well-known/jwks.json
//   · PostgREST RPC: POST /rest/v1/rpc/{fn} con Content-Profile visitas_api, ejecutado con rol «authenticated» y los
//     claims del JWT (la RLS real de la migración decide).
// Firma tokens HS256 (secreto) o ES256 (JWKS), para probar los dos caminos de verificación del Worker.
import http from 'node:http';
import crypto from 'node:crypto';
import pg from 'pg';

const b64u = buf => Buffer.from(buf).toString('base64url');
export async function startSupabaseApi({dbUrl, port = 54340, alg = 'HS256', ttl = 3600}) {
  const anonKey = 'dev-publishable-' + crypto.randomBytes(8).toString('hex'), jwtSecret = crypto.randomBytes(32).toString('hex');
  const {privateKey, publicKey} = crypto.generateKeyPairSync('ec', {namedCurve: 'P-256'}), kid = 'dev-' + crypto.randomBytes(4).toString('hex');
  const jwk = {...publicKey.export({format: 'jwk'}), kid, alg: 'ES256', use: 'sig'};
  const refresh = new Map(), pool = new pg.Pool({connectionString: dbUrl, max: 8});
  const state = {ttl, revoked: new Set(), revokedSessions: new Set()}, iss = () => `${base}/auth/v1`;
  let base = '';
  const sign = claims => {
    const header = b64u(JSON.stringify(alg === 'ES256' ? {alg, typ: 'JWT', kid} : {alg, typ: 'JWT'})), body = b64u(JSON.stringify(claims)), data = `${header}.${body}`;
    const sig = alg === 'ES256' ? crypto.sign('sha256', Buffer.from(data), {key: privateKey, dsaEncoding: 'ieee-p1363'}) : crypto.createHmac('sha256', jwtSecret).update(data).digest();
    return `${data}.${b64u(sig)}`;
  };
  const verify = token => {
    const [h, b, s] = String(token || '').split('.'); if (!s) return null;
    const ok = alg === 'ES256' ? crypto.verify('sha256', Buffer.from(`${h}.${b}`), {key: publicKey, dsaEncoding: 'ieee-p1363'}, Buffer.from(s, 'base64url'))
      : crypto.timingSafeEqual(crypto.createHmac('sha256', jwtSecret).update(`${h}.${b}`).digest(), Buffer.from(s, 'base64url'));
    const c = ok && JSON.parse(Buffer.from(b, 'base64url'));
    return c && c.exp * 1000 > Date.now() && !state.revoked.has(c.sub) ? c : null;
  };
  // Como GoTrue: la sesión (session_id) se mantiene al renovar; cerrar sesión revoca sus tokens de renovación. El token de
  // acceso ya emitido sigue siendo válido hasta su vencimiento (por eso conviene un vencimiento corto en el proyecto real).
  const issue = (id, email, sid = crypto.randomUUID()) => {
    const exp = Math.floor(Date.now() / 1000) + state.ttl, rt = crypto.randomBytes(24).toString('hex'); refresh.set(rt, {id, email, sid});
    return {access_token: sign({sub: id, email, role: 'authenticated', aud: 'authenticated', iss: iss(), exp, iat: Math.floor(Date.now() / 1000), session_id: sid, jti: crypto.randomUUID()}), refresh_token: rt, expires_in: state.ttl, token_type: 'bearer'};
  };
  const send = (res, code, body) => { res.writeHead(code, {'Content-Type': 'application/json'}); res.end(JSON.stringify(body)); };
  const read = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(c.length ? JSON.parse(Buffer.concat(c)) : {})); });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/auth/v1/.well-known/jwks.json') return send(res, 200, {keys: alg === 'ES256' ? [jwk] : []});
      if (req.headers.apikey !== anonKey) return send(res, 401, {message: 'apikey inválida'});
      if (url.pathname === '/auth/v1/token') {
        const body = await read(req), grant = url.searchParams.get('grant_type');
        if (grant === 'password') {
          const {rows: [u]} = await pool.query(`select id, email from auth.users where email = $1 and encrypted_password = extensions.crypt($2, encrypted_password)`, [body.email, body.password]);
          return u ? send(res, 200, issue(u.id, u.email)) : send(res, 400, {error: 'invalid_grant', error_description: 'Invalid login credentials'});
        }
        if (grant === 'refresh_token') { const u = refresh.get(body.refresh_token); if (!u) return send(res, 400, {error: 'invalid_grant'}); refresh.delete(body.refresh_token); return send(res, 200, issue(u.id, u.email, u.sid)); }
        return send(res, 400, {error: 'unsupported_grant_type'});
      }
      if (url.pathname === '/auth/v1/logout' && req.method === 'POST') {
        const claims = verify(String(req.headers.authorization || '').replace(/^Bearer /, ''));
        if (!claims) return send(res, 401, {message: 'JWT inválido o vencido'});
        for (const [rt, u] of refresh) if (u.sid === claims.session_id) refresh.delete(rt);
        state.revokedSessions.add(claims.session_id);
        res.writeHead(204); return res.end();
      }
      if (url.pathname === '/auth/v1/user' && req.method === 'GET') {   // como GoTrue: el token debe seguir ligado a una sesión vigente
        const claims = verify(String(req.headers.authorization || '').replace(/^Bearer /, ''));
        if (!claims) return send(res, 401, {message: 'JWT inválido o vencido'});
        if (state.revokedSessions.has(claims.session_id)) return send(res, 403, {code: 'session_not_found', message: 'Session from session_id claim in JWT does not exist'});
        return send(res, 200, {id: claims.sub, email: claims.email, aud: 'authenticated'});
      }
      const m = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
      if (m && req.method === 'POST') {
        if (req.headers['content-profile'] !== 'visitas_api') return send(res, 406, {code: 'PGRST106', message: 'Esquema no expuesto'});
        const claims = verify(String(req.headers.authorization || '').replace(/^Bearer /, ''));
        if (!claims) return send(res, 401, {code: 'PGRST301', message: 'JWT inválido o vencido'});
        const args = await read(req), names = Object.keys(args);
        if (names.some(n => !/^p_[a-z_]+$/.test(n))) return send(res, 400, {code: 'PGRST100', message: 'Parámetro inválido'});
        const c = await pool.connect();
        try {
          await c.query('begin');
          await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
          await c.query('set local role authenticated');
          const {rows: [r]} = await c.query(`select visitas_api.${m[1]}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`, names.map(n => typeof args[n] === 'object' && args[n] !== null ? JSON.stringify(args[n]) : args[n]));
          await c.query('commit'); return send(res, 200, r.r);
        } catch (e) {
          await c.query('rollback').catch(() => {});
          if (e.code === '42883') return send(res, 404, {code: 'PGRST202', message: 'Could not find the function visitas_api.' + m[1]});   // como PostgREST
          return send(res, e.code === '42501' ? 403 : 400, {code: e.code, message: e.message});
        }
        finally { c.release(); }
      }
      send(res, 404, {message: 'no encontrado'});
    } catch (e) { send(res, 500, {message: e.message}); }
  });
  // El puerto puede estar ocupado un instante por una conexión saliente (está en el rango efímero): se reintenta y, si no, se
  // informa. Sin atender el error, la prueba quedaba esperando para siempre.
  for (let i = 0; ; i++) {
    const e = await new Promise(r => { const bad = x => r(x); server.once('error', bad); server.listen(port, '127.0.0.1', () => { server.off('error', bad); r(null); }); });
    if (!e) break; if (e.code !== 'EADDRINUSE' || i >= 40) throw e; await new Promise(r => setTimeout(r, 250));
  }
  base = `http://127.0.0.1:${port}`;
  return {url: `http://127.0.0.1:${port}`, anonKey, jwtSecret: alg === 'HS256' ? jwtSecret : null, alg, state, sign,
    async stop() { await new Promise(r => server.close(r)); await pool.end(); }};
}
