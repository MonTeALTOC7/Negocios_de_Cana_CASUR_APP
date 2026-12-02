/* Worker «visitas-api» de CASUR: API de sincronización de Visitas de Campo.
   - Autenticación individual con Supabase Auth (contraseña del técnico → JWT). El Worker verifica cada JWT
     (HS256 con el secreto del proyecto o claves públicas JWKS ES256/RS256).
   - Datos estructurados: se reenvían a las funciones visitas_api (Supabase PostgREST) CON EL TOKEN DEL USUARIO, de modo
     que la RLS de PostgreSQL decide qué puede leer y escribir. El Worker no usa la clave service_role.
   - Fotografías originales: bucket R2 PRIVADO (binding PHOTOS). El Worker verifica tamaño, tipo y SHA-256 antes de
     guardarlas y registra el original en la base con una firma HMAC (BLOB_SIGNING_SECRET) que el cliente no conoce.
     Lectura solo para usuarios autorizados por la RLS; enlaces temporales firmados (≤ 10 min) para visualizar o compartir.
   - Ningún secreto se expone: todos son «secrets» del Worker (wrangler secret put), nunca variables públicas.
   Protocolo idéntico al cliente (modules/visitas/js/sync.js): /auth/login · /auth/refresh · /auth/logout · /v1/changes · /v1/blobs. */

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const b64urlToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const SHA_RE = /^[0-9a-f]{64}$/;

class HttpError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }

function cors(env, request) {
  const origin = request.headers.get('Origin'), allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = {'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Photo-Id', 'Access-Control-Allow-Methods': 'GET, POST, PUT, HEAD, OPTIONS', 'Access-Control-Max-Age': '600'};
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const SECURITY = {'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'};
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json', ...SECURITY, ...headers}});

/* ---------- JWT ---------- */
let jwksCache = null;
async function jwks(env) {
  if (jwksCache && jwksCache.until > Date.now()) return jwksCache.keys;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json`);
  if (!r.ok) throw new HttpError(503, 'No se pudieron obtener las claves públicas de autenticación');
  const {keys = []} = await r.json(); jwksCache = {keys, until: Date.now() + 600000}; return keys;
}
export async function verifyJwt(token, env) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new HttpError(401, 'Token inválido', 'AUTH');
  let header, claims;
  try { header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0]))); claims = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1]))); }
  catch { throw new HttpError(401, 'Token inválido', 'AUTH'); }
  const data = enc.encode(parts[0] + '.' + parts[1]), sig = b64urlToBytes(parts[2]);
  let ok = false;
  if (header.alg === 'HS256' && env.SUPABASE_JWT_SECRET) {
    const key = await crypto.subtle.importKey('raw', enc.encode(env.SUPABASE_JWT_SECRET), {name: 'HMAC', hash: 'SHA-256'}, false, ['verify']);
    ok = await crypto.subtle.verify('HMAC', key, sig, data);
  } else if (header.alg === 'ES256' || header.alg === 'RS256') {
    const jwk = (await jwks(env)).find(k => k.kid === header.kid);
    if (jwk) {
      const algo = header.alg === 'ES256' ? {name: 'ECDSA', namedCurve: 'P-256'} : {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'};
      const key = await crypto.subtle.importKey('jwk', jwk, algo, false, ['verify']);
      ok = await crypto.subtle.verify(header.alg === 'ES256' ? {name: 'ECDSA', hash: 'SHA-256'} : 'RSASSA-PKCS1-v1_5', key, sig, data);
    }
  }
  if (!ok) throw new HttpError(401, 'Token inválido', 'AUTH');
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new HttpError(401, 'La sesión venció', 'AUTH');
  if (claims.role !== 'authenticated' || !claims.sub) throw new HttpError(401, 'Token sin usuario', 'AUTH');
  return claims;
}

/* ---------- Supabase (con el token del usuario: aplica la RLS) ---------- */
async function rpc(env, token, fn, args) {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {method: 'POST', headers: {apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json', 'Content-Profile': 'visitas_api', 'Accept-Profile': 'visitas_api'}, body: JSON.stringify(args)});
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401) throw new HttpError(401, 'La sesión venció', 'AUTH');
    throw new HttpError(body?.code === '42501' || r.status === 403 ? 403 : 400, body?.message || `Supabase respondió ${r.status}`, body?.code);
  }
  return body;
}
async function authGrant(env, grant, payload) {
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, {method: 'POST', headers: {apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
  if (!r.ok) throw new HttpError(401, grant === 'password' ? 'Usuario o contraseña incorrectos' : 'La sesión venció: volvé a iniciar sesión', 'AUTH');
  const t = await r.json(), me = await rpc(env, t.access_token, 'me', {});
  if (!me) throw new HttpError(403, 'Usuario sin perfil activo en Visitas', 'FORBIDDEN');
  return {token: t.access_token, refreshToken: t.refresh_token, expiresAt: new Date(Date.now() + (t.expires_in || 3600) * 1000).toISOString(), user: me, environment: me.environment || env.ENVIRONMENT};
}

/* ---------- Originales (R2 privado) ---------- */
const objectKey = sha => `originales/${sha.slice(0, 2)}/${sha}`;
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
async function putBlob(request, env, claims, token, sha) {
  const max = Number(env.MAX_PHOTO_BYTES || 26214400), type = (request.headers.get('Content-Type') || '').split(';')[0].trim();
  if (!/^image\/(jpeg|png|webp|heic|heif|gif)$/.test(type)) throw new HttpError(415, 'Solo se aceptan imágenes');
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > max) throw new HttpError(413, 'La foto supera el máximo permitido');
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > max) throw new HttpError(bytes.byteLength ? 413 : 400, bytes.byteLength ? 'La foto supera el máximo permitido' : 'Archivo vacío');
  const got = hex(await crypto.subtle.digest('SHA-256', bytes));
  if (got !== sha) throw new HttpError(422, 'El contenido no coincide con su SHA-256 (carga incompleta o alterada)', 'SHA');
  if (!(await env.PHOTOS.head(objectKey(sha))))
    await env.PHOTOS.put(objectKey(sha), bytes, {sha256: sha, httpMetadata: {contentType: type}, customMetadata: {uploadedBy: claims.sub, environment: env.ENVIRONMENT || '', uploadedAt: new Date().toISOString()}});
  const issued = Math.floor(Date.now() / 1000), sig = await hmacHex(env.BLOB_SIGNING_SECRET, `${sha}:${bytes.byteLength}:${claims.sub}:${issued}`);
  await rpc(env, token, 'register_blob', {p_sha: sha, p_size: bytes.byteLength, p_type: type, p_issued: issued, p_sig: sig});
  return json({sha256: sha, size: bytes.byteLength}, 201);
}
async function serveObject(env, sha) {
  const obj = await env.PHOTOS.get(objectKey(sha));
  if (!obj) throw new HttpError(404, 'Original no encontrado');
  return new Response(obj.body, {headers: {'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream', 'Content-Length': String(obj.size), ...SECURITY, 'Cache-Control': 'private, no-store'}});
}

/* ---------- Enrutador ---------- */
export default {
  async fetch(request, env) {
    const c = cors(env, request), url = new URL(request.url), p = url.pathname;
    if (request.method === 'OPTIONS') return new Response(null, {status: c['Access-Control-Allow-Origin'] ? 204 : 403, headers: c});
    try {
      let res;
      if (p === '/health') res = json({ok: true, environment: env.ENVIRONMENT || null});
      else if (p === '/auth/login' && request.method === 'POST') { const {username, password} = await request.json(); res = json(await authGrant(env, 'password', {email: username, password})); }
      else if (p === '/auth/refresh' && request.method === 'POST') { const {refreshToken} = await request.json(); res = json(await authGrant(env, 'refresh_token', {refresh_token: refreshToken})); }
      else if (p === '/auth/logout' && request.method === 'POST') {   // revoca los tokens de renovación de esta sesión
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, ''); await verifyJwt(token, env);
        const r = await fetch(`${env.SUPABASE_URL}/auth/v1/logout?scope=local`, {method: 'POST', headers: {apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token}});
        res = new Response(null, {status: r.ok ? 204 : 502, headers: SECURITY});
      } else if (p.startsWith('/v1/files/')) {   // enlace temporal firmado (sin token): visualizar o compartir
        const sha = p.split('/')[3], exp = Number(url.searchParams.get('exp')), uid = url.searchParams.get('uid') || '', sig = url.searchParams.get('sig') || '';
        if (!SHA_RE.test(sha) || !exp || exp * 1000 < Date.now() || sig !== await hmacHex(env.FILE_URL_SECRET, `${sha}:${exp}:${uid}`)) throw new HttpError(403, 'Enlace vencido o inválido');
        res = await serveObject(env, sha);
      } else if (p.startsWith('/v1/')) {
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, ''), claims = await verifyJwt(token, env);
        const blob = p.match(/^\/v1\/blobs\/([0-9a-f]{64})(\/link)?$/);
        if (p === '/v1/changes' && request.method === 'POST') {
          if (Number(request.headers.get('Content-Length') || 0) > 2_000_000) throw new HttpError(413, 'Lote demasiado grande');
          const {deviceId = null, changes = []} = await request.json();
          res = json(await rpc(env, token, 'push', {p_device: String(deviceId || '').slice(0, 80), p_changes: changes}));
        } else if (p === '/v1/changes' && request.method === 'GET') {
          res = json(await rpc(env, token, 'pull', {p_since: Number(url.searchParams.get('since') || 0), p_limit: Math.min(Number(url.searchParams.get('limit') || 200), 500)}));
        } else if (blob && request.method === 'PUT') res = await putBlob(request, env, claims, token, blob[1]);
        else if (blob && (request.method === 'GET' || request.method === 'HEAD')) {
          if (!(await rpc(env, token, 'can_read_blob', {p_sha: blob[1]}))) throw new HttpError(404, 'Original no disponible para este usuario');
          if (request.method === 'HEAD') { const h = await env.PHOTOS.head(objectKey(blob[1])); res = new Response(null, {status: h ? 200 : 404, headers: SECURITY}); }
          else res = await serveObject(env, blob[1]);
        } else if (blob && blob[2] && request.method === 'POST') {
          if (!(await rpc(env, token, 'can_read_blob', {p_sha: blob[1]}))) throw new HttpError(404, 'Original no disponible para este usuario');
          const ttl = Math.min(Number(env.FILE_URL_TTL || 300), 600), exp = Math.floor(Date.now() / 1000) + ttl, uid = claims.sub;
          const sig = await hmacHex(env.FILE_URL_SECRET, `${blob[1]}:${exp}:${uid}`);
          res = json({url: `${url.origin}/v1/files/${blob[1]}?exp=${exp}&uid=${uid}&sig=${sig}`, expiresAt: new Date(exp * 1000).toISOString()});
        } else throw new HttpError(404, 'Ruta no encontrada');
      } else throw new HttpError(404, 'Ruta no encontrada');
      for (const [k, v] of Object.entries(c)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      return json({error: e instanceof HttpError ? e.message : 'Error interno', code: e.code || null}, status, c);
    }
  },
};
