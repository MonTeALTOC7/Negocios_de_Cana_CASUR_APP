/* Worker «visitas-api» de CASUR: API de sincronización de Visitas de Campo.
   - Autenticación individual con Supabase Auth (contraseña del técnico → JWT). El Worker verifica cada JWT: firma
     (HS256 con el secreto del proyecto o claves públicas JWKS ES256/RS256), emisor, audiencia, vigencia y sesión
     (la sesión revocada con «cerrar sesión» deja de valer antes del vencimiento del token).
   - Datos estructurados: se reenvían a las funciones visitas_api (Supabase PostgREST) CON EL TOKEN DEL USUARIO, de modo
     que la RLS de PostgreSQL decide qué puede leer y escribir. El Worker no usa la clave service_role.
   - Fotografías originales: bucket R2 PRIVADO (binding PHOTOS). Orden obligatorio antes de tocar R2:
       1) token y sesión válidos · 2) perfil ACTIVO de Visitas (RPC me) · 3) cuerpo leído con tope de tamaño aunque no haya
       Content-Length · 4) tipo y firma de contenido (bytes iniciales) · 5) SHA-256 coincide · 6) reserva atómica de cuota
       (bytes y operación clase A) en la base · 7) PUT en R2 · 8) registro del original con firma HMAC (sha:tamaño:tipo:usuario:instante).
     1.5.4: en una IMAGEN con Content-Length (lo que envía la PWA), 4) mira solo los primeros bytes, 6) reserva y 7) el cuerpo
     va directo a R2 por un FixedLengthStream con la opción sha256: R2 verifica el SHA-256 de los bytes y rechaza si no
     coincide; 8) se registra solo si R2 confirma ese SHA-256 y el tamaño. Si el original ya existía no se escribe: el
     Worker calcula el SHA-256 del cuerpo completo antes de acreditar la posesión. PDF o cuerpo sin longitud: orden 1–8.
     1.5.5: si el original ya existía y el usuario YA lo posee, o el registro que edita ya refiere ese mismo archivo, se
     confirma sin leer el cuerpo (200, verified: false; sin acreditar nada nuevo). PDF o sin longitud nuevos: el SHA-256 lo
     verifica R2, como en las imágenes; el Worker lo calcula solo para acreditar una posesión.
     1.5.6: cabecera de diagnóstico X-Visitas-Aislamiento en /v1 (aislamiento, orden y primeros usos; sin datos personales
     ni secretos) para distinguir en QA el arranque en frío del primer uso de cada pieza. Sin cambios de comportamiento.
     Si cualquier verificación o la cuota no puede comprobarse, NO se escribe (falla cerrado: 503). Lecturas: perfil activo,
     RLS y cargo de una operación clase B antes de leer R2. HEAD se resuelve en la base, sin tocar R2.
     1.5.3 (con la propuesta r3 aplicada): POSESIÓN de archivos (visitas.blob_grants) para fotos y documentos. Solo se posee
     por carga verificada, conciliación autorizada o deduplicación demostrando el contenido completo (PUT con SHA correcto →
     claim_blob firmado). Conocer un SHA o recibir «exists» no da posesión. HEAD responde 200 solo al poseedor; quien solo
     puede leer recibe 404 y sube los bytes una vez (sin escribir en R2). Base sin r3: comportamiento anterior intacto.
     Desde 1.4.1, una reserva concedida NO se libera aunque fallen el PUT o el registro: el original pudo quedar en R2 y sigue
     contando para el bloqueo de 8 GB. El reintento de la misma foto reutiliza la reserva (sin duplicar bytes) y un
     administrador concilia las estancadas con POST /v1/admin/reconcile (HEAD en R2: presente → se registra, ausente → se libera).
   - Ningún secreto se expone: todos son «secrets» del Worker (wrangler secret put), nunca variables públicas.
   Protocolo (modules/visitas/js/sync.js): /auth/login · /auth/refresh · /auth/logout · /v1/changes · /v1/blobs · /v1/quota.
   Administración: POST /v1/admin/reconcile?limit=N (conciliación de originales pendientes). */

import {validatePdf} from './pdf.js';

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const b64urlToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const SHA_RE = /^[0-9a-f]{64}$/, UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IMAGE_TYPES = /^image\/(jpeg|png|webp|heic|heif|gif)$/;
/* 1.5 (propuesta, desactivada por defecto): copias de soportes documentales en PDF. Solo con ACCEPT_DOCUMENTS = '1'
   y después de aplicar supabase/propuestas/20261210000100_visitas_documentos.sql (ver DOCUMENTOS_WORK.md). */
const acceptsDocuments = env => String(env.ACCEPT_DOCUMENTS || '') === '1';
const acceptsType = (env, type) => IMAGE_TYPES.test(type) || (type === 'application/pdf' && acceptsDocuments(env));
/* 1.5.2: tope propio de las copias PDF (por defecto 2,5 MiB, igual que el cliente; nunca más de 25 MiB). */
export const maxBytesFor = (env, type) => type === 'application/pdf'
  ? Math.min(Math.max(Math.trunc(Number(env.MAX_DOCUMENT_BYTES)) || 2621440, 1), 26214400)
  : Math.min(Number(env.MAX_PHOTO_BYTES || 26214400), 26214400);

class HttpError extends Error { constructor(status, message, code, extra = {}, headers = {}) { super(message); this.status = status; this.code = code; this.extra = extra; this.headers = headers; } }

function cors(env, request) {
  const origin = request.headers.get('Origin'), allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const h = {'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Photo-Id', 'Access-Control-Allow-Methods': 'GET, POST, PUT, HEAD, OPTIONS', 'Access-Control-Max-Age': '600'};
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}
const SECURITY = {'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'};
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json', ...SECURITY, ...headers}});

/* ---------- Configuración: lo que falta se informa, nunca se asume ---------- */
const secretOk = v => typeof v === 'string' && v.length >= 32;
export function readiness(env) {
  return {supabase: !!(env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY), photos: !!(env.PHOTOS && typeof env.PHOTOS.put === 'function'),
    signing: secretOk(env.BLOB_SIGNING_SECRET), links: secretOk(env.FILE_URL_SECRET)};
}
function need(env, ...parts) {
  const r = readiness(env), missing = parts.filter(p => !r[p]);
  if (missing.length) throw new HttpError(503, 'Servicio no configurado por completo', 'CONFIG', {missing});
}
const base = env => String(env.SUPABASE_URL || '').replace(/\/$/, '');

/* 1.5.6 · Diagnóstico de primer uso (CPU_WORKER_WORK.md § 3.9). Por aislamiento: un identificador aleatorio, el orden de cada
   petición /v1 y cuántas veces se usó cada pieza con costo de primer uso: validación PDF, descarga de claves JWKS, importación
   de la clave HMAC y consulta de sesión a Auth. Con «n=1» la petición fue la primera del aislamiento; con «pdf=1», el primer
   PDF validado en él. Con peticiones concurrentes en el mismo aislamiento los contadores son el estado al responder. No
   expone datos personales ni secretos; no cambia ninguna decisión. */
const iso = {id: '', n: 0, pdf: 0, jwks: 0, claves: 0, sesiones: 0};
const isoHeader = () => `id=${iso.id};n=${iso.n};pdf=${iso.pdf};jwks=${iso.jwks};claves=${iso.claves};sesiones=${iso.sesiones}`;

/* ---------- JWT ---------- */
let jwksCache = null;
async function jwks(env) {
  if (jwksCache && jwksCache.until > Date.now()) return jwksCache.keys;
  iso.jwks++;
  const r = await fetch(`${base(env)}/auth/v1/.well-known/jwks.json`).catch(() => null);
  if (!r?.ok) throw new HttpError(503, 'No se pudieron obtener las claves públicas de autenticación', 'UNAVAILABLE');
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
  const now = Date.now();
  if (!claims.exp || claims.exp * 1000 < now) throw new HttpError(401, 'La sesión venció', 'AUTH');
  if (claims.iat && claims.iat * 1000 > now + 60000) throw new HttpError(401, 'Token inválido', 'AUTH');
  if (claims.iss !== `${base(env)}/auth/v1`) throw new HttpError(401, 'Token de otro proyecto', 'AUTH');                    // emisor
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes('authenticated')) throw new HttpError(401, 'Token con audiencia inválida', 'AUTH');                       // audiencia
  if (claims.role !== 'authenticated' || !claims.sub || !claims.session_id) throw new HttpError(401, 'Token sin usuario o sesión', 'AUTH');
  return claims;
}

/* Sesión vigente en Auth: un «cerrar sesión» (o la revocación del administrador) invalida el token antes de que venza.
   Se consulta GET /auth/v1/user (GoTrue verifica que la sesión del claim session_id exista) y se recuerda SESSION_CHECK_TTL
   segundos por sesión (30 por defecto, máximo 120; 0 = siempre consultar). Si Auth no responde, se rechaza (503). */
const sessionOk = new Map();
export async function checkSession(env, token, claims) {
  const ttl = Math.min(Math.max(Number(env.SESSION_CHECK_TTL ?? 30) || 0, 0), 120) * 1000, hit = sessionOk.get(claims.session_id);
  if (ttl && hit && hit > Date.now()) return;
  let r; iso.sesiones++;
  try { r = await fetch(`${base(env)}/auth/v1/user`, {headers: {apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token}}); }
  catch { throw new HttpError(503, 'No se pudo verificar la sesión', 'UNAVAILABLE'); }
  if (r.status === 401 || r.status === 403 || r.status === 404) { sessionOk.delete(claims.session_id); throw new HttpError(401, 'La sesión ya no es válida', 'AUTH'); }
  if (!r.ok) throw new HttpError(503, 'No se pudo verificar la sesión', 'UNAVAILABLE');
  if (ttl) { if (sessionOk.size > 500) sessionOk.clear(); sessionOk.set(claims.session_id, Date.now() + ttl); }
}

/* ---------- Supabase (con el token del usuario: aplica la RLS) ---------- */
export async function rpc(env, token, fn, args) {
  let r;
  try {
    r = await fetch(`${base(env)}/rest/v1/rpc/${fn}`, {method: 'POST', headers: {apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json', 'Content-Profile': 'visitas_api', 'Accept-Profile': 'visitas_api'}, body: JSON.stringify(args)});
  } catch { throw new HttpError(503, 'Servicio de datos no disponible', 'UNAVAILABLE'); }
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    if (r.status === 401) throw new HttpError(401, 'La sesión venció', 'AUTH');
    if (r.status >= 500) throw new HttpError(503, 'Servicio de datos no disponible', 'UNAVAILABLE');
    throw new HttpError(body?.code === '42501' || r.status === 403 ? 403 : 400, body?.message || `Supabase respondió ${r.status}`, body?.code);
  }
  return body;
}
/* Funciones de cuota y lectura: cualquier fallo distinto de «sin permiso» es «no verificable» → no se escribe ni se lee. */
async function guardedRpc(env, token, fn, args) {
  try { return await rpc(env, token, fn, args); }
  catch (e) {
    if (e instanceof HttpError && (e.status === 401 || e.code === '42501')) throw e;
    throw new HttpError(503, 'No se pudo verificar la cuota de almacenamiento', 'QUOTA_UNVERIFIABLE', {detail: e.code || null});
  }
}
async function authGrant(env, grant, payload) {
  const r = await fetch(`${base(env)}/auth/v1/token?grant_type=${grant}`, {method: 'POST', headers: {apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(payload)}).catch(() => null);
  if (!r) throw new HttpError(503, 'Servicio de autenticación no disponible', 'UNAVAILABLE');
  if (!r.ok) throw new HttpError(401, grant === 'password' ? 'Usuario o contraseña incorrectos' : 'La sesión venció: volvé a iniciar sesión', 'AUTH');
  const t = await r.json(), me = await rpc(env, t.access_token, 'me', {});
  if (!me) throw new HttpError(403, 'Usuario sin perfil activo en Visitas', 'FORBIDDEN');
  return {token: t.access_token, refreshToken: t.refresh_token, expiresAt: new Date(Date.now() + (t.expires_in || 3600) * 1000).toISOString(), user: me, environment: me.environment || env.ENVIRONMENT};
}
/* Perfil activo de Visitas: se exige ANTES de leer el cuerpo de una carga o de tocar R2. */
async function requireProfile(env, token) {
  const me = await rpc(env, token, 'me', {});
  if (!me) throw new HttpError(403, 'Usuario sin perfil activo en Visitas', 'FORBIDDEN');
  return me;
}

/* ---------- Originales (R2 privado) ---------- */
export const objectKey = sha => `originales/${sha.slice(0, 2)}/${sha}`;
/* La clave HMAC se importa una vez por aislamiento y secreto (importKey es lo más costoso en CPU de cada firma). */
const hmacKeys = new Map();
function hmacKey(secret) {
  let k = hmacKeys.get(secret);
  if (!k) { iso.claves++; k = crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']); if (hmacKeys.size > 4) hmacKeys.clear(); hmacKeys.set(secret, k); }
  return k;
}
async function hmacHex(secret, text) {
  return hex(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(text)));
}
/* Comparación en tiempo constante de una firma hexadecimal. */
async function hmacValid(secret, text, sigHex) {
  if (!SHA_RE.test(sigHex || '')) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, Uint8Array.from(sigHex.match(/../g), h => parseInt(h, 16)), enc.encode(text));
}
/* 1.5.4 · Longitud declarada (Content-Length): entero exacto o null si no viene (cuerpo «chunked»). Un valor mal formado se
   rechaza. Con longitud declarada, el marco HTTP garantiza que el cuerpo no la excede; si llega incompleto, la lectura falla. */
export function declaredLength(request) {
  const v = request.headers.get('Content-Length');
  if (v == null || v === '') return null;
  if (!/^\d{1,10}$/.test(v)) throw new HttpError(400, 'Content-Length inválido', 'LENGTH');
  return Number(v);
}
const concatBytes = (parts, n) => { if (parts.length === 1) return parts[0]; const out = new Uint8Array(n); let o = 0; for (const c of parts) { out.set(c, o); o += c.byteLength; } return out; };
/* 1.5.4 · Lee solo los primeros bytes (firma de contenido) y LIBERA el flujo: el resto sigue sin pasar por JavaScript. */
async function peekHead(body, need = 16) {
  const reader = body.getReader(), parts = []; let n = 0, done = false;
  try { while (n < need) { const r = await reader.read(); if (r.done) { done = true; break; } parts.push(r.value); n += r.value.byteLength; } }
  finally { reader.releaseLock(); }
  return {head: concatBytes(parts, n), done};
}
/* 1.5.4 · Cuerpo completo en UNA lectura nativa (sin el bucle de fragmentos ni la copia de readCapped) cuando la longitud
   está declarada y dentro del tope; si no, lectura acotada por fragmentos (readCapped). Siempre comprueba el tamaño. */
async function readBody(request, len, max, what) {
  if (len === null) return readCapped(request, max, what);
  if (!request.body || len === 0) return new Uint8Array(0);
  let buf;
  try { buf = new Uint8Array(await request.arrayBuffer()); } catch { throw new HttpError(400, `${what} llegó incompleto; se reintentará`, 'INCOMPLETE'); }
  if (buf.byteLength !== len) throw new HttpError(400, `${what} llegó incompleto; se reintentará`, 'INCOMPLETE');
  return buf;
}
const hexOf = v => v == null ? null : typeof v === 'string' ? v.toLowerCase() : hex(v);
/* Lee el cuerpo respetando el tope aunque no exista Content-Length (o sea falso). */
async function readCapped(request, max, what = 'La foto') {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader(), chunks = []; let total = 0;
  for (;;) {
    const {done, value} = await reader.read(); if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); throw new HttpError(413, `${what} supera el máximo permitido`); }
    chunks.push(value);
  }
  const out = new Uint8Array(total); let o = 0; for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return out;
}
/* Firma de contenido: los primeros bytes deben corresponder al tipo declarado (no basta el encabezado Content-Type). */
export function sniffsAs(type, b) {
  const at = (i, s) => b.length >= i + s.length && [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  switch (type) {
    case 'image/jpeg': return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case 'image/png': return b[0] === 0x89 && at(1, 'PNG') && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a;
    case 'image/gif': return at(0, 'GIF87a') || at(0, 'GIF89a');
    case 'image/webp': return at(0, 'RIFF') && at(8, 'WEBP');
    case 'application/pdf': return at(0, '%PDF-');
    case 'image/heic': case 'image/heif': return at(4, 'ftyp') && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(String.fromCharCode(...b.subarray(8, 12)));
    default: return false;
  }
}
const secondsToNextMonth = () => { const n = new Date(); return Math.max(60, Math.ceil((Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1) - n.getTime()) / 1000)); };
function quotaError(reason, quota) {
  if (reason === 'pending') return new HttpError(503, 'Hay originales anteriores pendientes de confirmar; se reintentará cuando se confirmen o la administración los concilie', 'QUOTA_PENDING', {quota});
  if (reason === 'bytes') return new HttpError(507, 'Se alcanzó el límite de almacenamiento de originales; no se aceptan más fotos hasta que la administración libere o amplíe el espacio', 'QUOTA_BYTES', {quota});
  const cls = reason === 'ops_b' ? 'B' : 'A';
  return new HttpError(429, `Se alcanzó el tope mensual de operaciones de clase ${cls} del almacenamiento`, 'QUOTA_OPS_' + cls, {quota}, {'Retry-After': String(secondsToNextMonth())});
}

/* 1.5.4 · Carga de originales optimizada para el límite de CPU de Workers Free (ver CPU_WORKER_WORK.md § 3.7).
   Dos rutas con las MISMAS garantías (tope, firma de contenido, cuota antes de escribir, SHA-256 verificado del lado
   confiable antes de registrar o acreditar, registro firmado, conciliación):
   A) IMAGEN con Content-Length (lo que envía la PWA): se leen solo los primeros bytes (firma de contenido), se reserva la
      cuota y el cuerpo va DIRECTO a R2 por un FixedLengthStream de la longitud declarada, con la opción sha256 = el SHA de
      la URL. R2 calcula el SHA-256 de los bytes recibidos y RECHAZA la escritura si no coincide (código 10037): no queda
      objeto. Antes de firmar el registro se comprueba además que R2 informe ese mismo SHA-256 y tamaño (falla cerrado).
      Si el original ya existía, NO se escribe: el cuerpo se lee una vez y se calcula su SHA-256 en el Worker antes de
      acreditar la posesión (claim_blob). Conocer el SHA sigue sin bastar.
   B) PDF (la validación estructural necesita el archivo completo antes de escribir) o cuerpo sin Content-Length: se lee
      el cuerpo (una lectura nativa si la longitud es conocida) y se valida ANTES de reservar; se escribe con la opción
      sha256 (1.5.5: R2 verifica; el Worker ya no repite el SHA-256 de una carga nueva).
   Diferencia con 1.5.3 en la ruta A: la reserva (y el cargo de una operación A) ocurre antes de que R2 verifique el SHA. Si
   R2 lo rechaza, la reserva queda pendiente como cualquier carga interrumpida (cuenta en el total; tope por usuario; la
   conciliación la libera al no hallar el objeto). */
async function putBlob(request, env, claims, token, sha) {
  need(env, 'supabase', 'photos', 'signing');
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim(), isPdf = type === 'application/pdf', max = maxBytesFor(env, type);
  const what = isPdf ? 'El documento' : 'La foto';
  if (!acceptsType(env, type)) throw new HttpError(415, isPdf ? 'Los documentos PDF no están habilitados en este servidor' : (acceptsDocuments(env) ? 'Solo se aceptan imágenes o PDF' : 'Solo se aceptan imágenes'), 'TYPE');
  await requireProfile(env, token);                                                                                          // 2) perfil activo
  const len = declaredLength(request);
  if (len !== null && len > max) throw new HttpError(413, `${what} supera el máximo permitido`);
  if (len === 0 || !request.body) throw new HttpError(400, 'Archivo vacío');
  if (!isPdf && len !== null && typeof FixedLengthStream === 'function') return putStreamed(request, env, claims, token, sha, type, len, what);
  return putBuffered(request, env, claims, token, sha, type, len, max, what, isPdf);
}

/* Ruta B: cuerpo en memoria (PDF, o sin Content-Length, o entorno sin FixedLengthStream).
   1.5.5: el SHA-256 de una carga NUEVA lo verifica R2 (opción sha256), como en la ruta A; el Worker lo calcula solo
   cuando el original ya existía y hay que acreditar la posesión. La validación PDF sigue antes de reservar. */
async function putBuffered(request, env, claims, token, sha, type, len, max, what, isPdf) {
  const bytes = await readBody(request, len, max, what);                                                                    // 3) tope de lectura
  if (!bytes.byteLength) throw new HttpError(400, 'Archivo vacío');
  if (!sniffsAs(type, bytes)) throw new HttpError(415, isPdf ? 'El contenido no es un PDF' : 'El contenido no es una imagen del tipo declarado');   // 4) firma de contenido
  if (isPdf) {                                                                                                               // 4b) estructura PDF acotada (1.5.2)
    iso.pdf++; const v = await validatePdf(bytes);
    if (!v.ok) throw new HttpError(422, `El PDF está dañado, truncado o no es compatible: ${v.reason}`, 'PDF_INVALID');
  }
  const rsv = await reserve(env, token, sha, bytes.byteLength, type);                                                       // 6) cuota atómica (bytes + clase A)
  if (rsv.status === 'exists') {
    const ok = await confirmExisting(env, token, request, sha, type, bytes.byteLength, rsv);                               // 1.5.5: sin SHA si no hace falta
    if (ok) return ok;
    // 1.5.3: quien demuestra tener el contenido COMPLETO queda registrado como poseedor.
    if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== sha) throw new HttpError(422, 'El contenido no coincide con su SHA-256 (carga incompleta o alterada)', 'SHA');   // 5)
    await claimBlob(env, token, claims, sha, bytes.byteLength, type);
    return json({sha256: sha, size: bytes.byteLength, existed: true, quota: rsv.quota}, 201, {'X-Visitas-Carga': 'memoria-existente'});
  }
  // Desde aquí la reserva NO se libera (1.4.1): si el PUT o el registro fallan, el original pudo quedar en R2 y debe contar.
  let obj;
  try { obj = await env.PHOTOS.put(objectKey(sha), bytes, putOptions(env, claims, sha, type)); }                         // 5) y 7): R2 verifica el SHA-256
  catch (e) { throw r2Error(e); }
  return registerStored(env, token, claims, sha, bytes.byteLength, type, obj, 'memoria');
}

/* 1.5.5 · Original YA REGISTRADO: confirmación sin verificar los bytes de esta petición (se descartan), solo cuando no hace falta
   acreditar una posesión nueva. Responde 200 con «verified: false» (nunca 201: no hubo contenido verificado ahora).
   - «poseido»: el usuario YA posee el archivo (posesión acreditada antes con bytes verificados). Es el reintento cuya
     respuesta se perdió o el mismo archivo desde otro equipo de la cuenta. Equivale al HEAD 200 que la PWA ya usa.
   - «registro-existente»: el usuario NO lo posee, pero el registro de foto que envía (X-Photo-Id) ya existe, lo ve (RLS)
     y refiere ESTE mismo archivo: es una edición que conserva el archivo (pie, etiquetas, vínculos), que la r3 admite sin
     posesión (file_link_check). No se acredita posesión. Requiere la propuesta 20261211000100 (record_has_file).
   Tipo y tamaño deben coincidir con lo registrado. En cualquier otro caso (o si algo no puede comprobarse) devuelve null
   y la carga sigue por la verificación completa de los bytes + claim_blob: conocer un SHA nunca basta. */
const PHOTO_ID_RE = /^[a-z]+-[A-Za-z0-9-]{1,80}$/;
async function confirmExisting(env, token, request, sha, type, size, rsv) {
  let g;
  try { g = await rpc(env, token, 'authorize_read', {p_sha: sha, p_charge: false}); }
  catch (e) { if (e instanceof HttpError && e.status === 401) throw e; return null; }
  if (!g?.allowed || typeof g.held !== 'boolean' || g.type !== type || Number(g.size) !== size) return null;
  const out = {sha256: sha, size, existed: true, verified: false, quota: rsv.quota};
  if (g.held) return json({...out, held: true, confirmation: 'posesion'}, 200, {'X-Visitas-Carga': 'poseido'});
  const id = request.headers.get('X-Photo-Id') || '';
  if (!type.startsWith('image/') || !PHOTO_ID_RE.test(id)) return null;
  let same;
  try { same = await rpc(env, token, 'record_has_file', {p_store: 'photos', p_id: id, p_sha: sha}); }
  catch (e) { if (e instanceof HttpError && e.status === 401) throw e; return null; }   // sin la propuesta (PGRST202) u otro fallo: se verifica
  if (same !== true) return null;
  return json({...out, held: false, confirmation: 'registro'}, 200, {'X-Visitas-Carga': 'registro-existente'});
}

/* Ruta A: imagen con longitud declarada; los bytes no pasan por JavaScript en una carga nueva. */
async function putStreamed(request, env, claims, token, sha, type, len, what) {
  let head, done;
  try { ({head, done} = await peekHead(request.body)); } catch { throw new HttpError(400, `${what} llegó incompleto; se reintentará`, 'INCOMPLETE'); }
  if (!head.byteLength) throw new HttpError(400, 'Archivo vacío');
  if (head.byteLength > len || (done && head.byteLength !== len)) throw new HttpError(400, `${what} llegó incompleto; se reintentará`, 'INCOMPLETE');
  if (!sniffsAs(type, head)) { await request.body.cancel().catch(() => {}); throw new HttpError(415, 'El contenido no es una imagen del tipo declarado'); }   // 4) firma de contenido
  let rsv;
  try { rsv = await reserve(env, token, sha, len, type); }                                                                   // 6) cuota ANTES de escribir
  catch (e) { await request.body.cancel().catch(() => {}); throw e; }
  if (rsv.status === 'exists') {
    const ok = await confirmExisting(env, token, request, sha, type, len, rsv);                                            // 1.5.5: sin verificar el cuerpo
    // El cuerpo se DESCARTA (sin copiarlo ni calcular su SHA) antes de responder: responder con la subida a medias
    // corta la conexión en algunos clientes (ECONNRESET en HTTP/1.1), que la PWA trataría como falta de red.
    if (ok) { await discard(len, head, request.body, done); return ok; }
    // Deduplicación: el contenido completo se verifica aquí (una lectura nativa + SHA-256) antes de acreditar la posesión.
    // Un flujo ya leído en parte no puede envolverse en Response: cabecera + resto se canalizan (nativo) por un
    // FixedLengthStream de la longitud declarada y se leen de una vez, sin concatenar.
    const t = new FixedLengthStream(len), whole = new Response(t.readable).arrayBuffer();
    const [a, f] = await Promise.allSettled([whole, feed(t.writable, head, request.body, done)]);
    if (a.status === 'rejected' || f.status === 'rejected' || a.value.byteLength !== len) throw new HttpError(400, `${what} llegó incompleto; se reintentará`, 'INCOMPLETE');
    if (hex(await crypto.subtle.digest('SHA-256', a.value)) !== sha) throw new HttpError(422, 'El contenido no coincide con su SHA-256 (carga incompleta o alterada)', 'SHA');
    await claimBlob(env, token, claims, sha, len, type);
    return json({sha256: sha, size: len, existed: true, quota: rsv.quota}, 201, {'X-Visitas-Carga': 'flujo-existente'});
  }
  // Carga nueva: R2 recibe exactamente `len` bytes y verifica el SHA-256 declarado. La reserva no se libera (1.4.1).
  const {readable, writable} = new FixedLengthStream(len);
  const stored = env.PHOTOS.put(objectKey(sha), readable, putOptions(env, claims, sha, type));                               // 7)
  const [p, f] = await Promise.allSettled([stored, feed(writable, head, request.body, done)]);
  if (p.status === 'rejected') throw r2Error(p.reason);
  if (f.status === 'rejected') throw new HttpError(502, 'La carga se interrumpió; la foto queda pendiente y se reintentará', 'R2', {pending: true});
  return registerStored(env, token, claims, sha, len, type, p.value, 'flujo');
}

/* 1.5.5 · Recibe y descarta el resto del cuerpo por la vía nativa (FixedLengthStream → arrayBuffer), sin SHA-256 ni
   bucles en JavaScript (un WritableStream de JS costaba más que el propio SHA-256 en el perfil local). */
async function discard(len, head, body, done) {
  const t = new FixedLengthStream(len);
  await Promise.allSettled([new Response(t.readable).arrayBuffer(), feed(t.writable, head, body, done)]);
}
/* Escribe la cabecera ya leída y canaliza el resto del cuerpo (sin pasar por JavaScript) hacia `writable`. */
async function feed(writable, head, body, done) {
  const w = writable.getWriter(); await w.write(head); w.releaseLock();
  if (done) await writable.close(); else await body.pipeTo(writable);
}
export const putOptions = (env, claims, sha, type) => ({sha256: sha, httpMetadata: {contentType: type},
  customMetadata: {uploadedBy: claims.sub, environment: env.ENVIRONMENT || '', uploadedAt: new Date().toISOString()}});
async function reserve(env, token, sha, size, type) {
  const rsv = await guardedRpc(env, token, 'reserve_upload', {p_sha: sha, p_size: size, p_type: type});
  if (rsv.status === 'blocked') throw quotaError(rsv.reason, rsv.quota);
  return rsv;
}
/* R2 rechazó por SHA-256 (código 10037): no hay objeto; el contenido estaba incompleto o alterado. Otro fallo: ambiguo. */
function r2Error(e) {
  if (/10037|checksum/i.test(String(e?.message || e))) return new HttpError(422, 'El contenido no coincide con su SHA-256 (carga incompleta o alterada)', 'SHA');
  return new HttpError(502, 'El almacenamiento de originales no respondió; la foto queda pendiente y se reintentará', 'R2', {pending: true});
}
/* Registro firmado, solo si R2 confirma el SHA-256 y el tamaño de lo que guardó (falla cerrado si no lo informa). */
async function registerStored(env, token, claims, sha, size, type, obj, via) {
  if (!obj || obj.size !== size || hexOf(obj.checksums?.sha256) !== sha) {
    throw new HttpError(502, 'El almacenamiento no confirmó la suma SHA-256 del original; queda pendiente para conciliación', 'R2', {pending: true});
  }
  const issued = Math.floor(Date.now() / 1000), sig = await hmacHex(env.BLOB_SIGNING_SECRET, `${sha}:${size}:${type}:${claims.sub}:${issued}`);
  let reg;
  try { reg = await rpc(env, token, 'register_blob', {p_sha: sha, p_size: size, p_type: type, p_issued: issued, p_sig: sig}); }   // 8)
  catch (e) {
    if (e instanceof HttpError && e.status !== 503) { e.extra = {...e.extra, pending: true}; throw e; }   // sesión vencida o rechazo explícito
    throw new HttpError(503, 'El original quedó guardado pero su registro no se confirmó; sigue contabilizado y se reintentará', 'REGISTER_PENDING', {pending: true});
  }
  return json({sha256: sha, size, quota: reg?.quota ?? null}, 201, {'X-Visitas-Carga': via});   // diagnóstico: ruta usada
}
async function claimBlob(env, token, claims, sha, size, type) {
  const issued = Math.floor(Date.now() / 1000), sig = await hmacHex(env.BLOB_SIGNING_SECRET, `${sha}:${size}:${type}:${claims.sub}:${issued}`);
  try { await rpc(env, token, 'claim_blob', {p_sha: sha, p_size: size, p_type: type, p_issued: issued, p_sig: sig}); }
  catch (e) {
    if (e instanceof HttpError && e.status === 401) throw e;
    // Base SIN la propuesta r3 (PostgREST PGRST202: la función no existe): no hay posesiones que registrar y la base
    // vigente no las exige; se mantiene el comportamiento anterior. Cualquier otro error falla cerrado.
    if (e instanceof HttpError && e.code === 'PGRST202') return;
    throw new HttpError(503, 'El archivo ya existía pero no se pudo confirmar que este usuario lo posee; se reintentará', 'CLAIM_PENDING', {pending: true});
  }
}
/* Conciliación de reservas estancadas (solo administradores). Por cada una: HEAD en R2 (clase B, cobrada antes en la base) y
   resolución firmada con BLOB_SIGNING_SECRET. Presente con el mismo tamaño y la misma suma SHA-256 guardada por R2 → se registra;
   ausente → se libera; cualquier diferencia o error → queda pendiente (sigue contando) para revisión. Nunca borra objetos.
   Máximo 20 por petición: 1 + 2 subpeticiones por original, dentro del límite de 50 de Workers Free.
   1.5: lote por defecto de 5 (RECONCILE_DEFAULT_LIMIT) para acotar el CPU por invocación (Work midió 20 ms con 20);
   la respuesta indica `more` y el administrador encadena lotes sucesivos (tools/conciliar-lotes.mjs). */
export const reconcileLimit = (limit, env = {}) => {
  const def = Math.min(Math.max(Math.trunc(Number(env.RECONCILE_DEFAULT_LIMIT)) || 5, 1), 20);
  return Math.min(Math.max(Math.trunc(Number(limit)) || def, 1), 20);
};
async function reconcile(env, claims, token, limit) {
  need(env, 'supabase', 'photos', 'signing');
  const n = reconcileLimit(limit, env);
  const list = await guardedRpc(env, token, 'admin_pending_uploads', {p_limit: n, p_charge: true});
  if (list.blocked) throw quotaError('ops_b', list.quota);
  const out = {checked: 0, registered: 0, released: 0, busy: 0, none: 0, mismatch: 0, errors: 0, items: []};
  for (const it of list.items || []) {
    out.checked++;
    const note = (result, extra = {}) => { out[result in out ? result : 'errors']++; out.items.push({sha256: it.sha256, result, ...extra}); };
    if (!SHA_RE.test(it.sha256 || '')) { note('errors'); continue; }
    let obj;
    try { obj = await env.PHOTOS.head(objectKey(it.sha256)); } catch { note('errors', {detail: 'R2'}); continue; }
    const issued = Math.floor(Date.now() / 1000);
    let args;
    if (!obj) args = {p_found: false, p_size: null, p_type: null, p_sig: await hmacHex(env.BLOB_SIGNING_SECRET, `${it.sha256}:0:absent:${claims.sub}:${issued}`)};
    else {
      const sum = obj.checksums?.sha256 ? hex(obj.checksums.sha256) : null, type = it.type || obj.httpMetadata?.contentType || '';
      if (obj.size !== it.size || sum !== it.sha256 || !acceptsType(env, type)) { note('mismatch', {r2Size: obj.size, r2Sha256: sum}); continue; }
      args = {p_found: true, p_size: obj.size, p_type: type, p_sig: await hmacHex(env.BLOB_SIGNING_SECRET, `${it.sha256}:${obj.size}:${type}:${claims.sub}:${issued}`)};
    }
    try { const r = await rpc(env, token, 'admin_resolve_upload', {p_sha: it.sha256, ...args, p_issued: issued}); note(r?.result || 'errors'); }
    catch (e) { if (e instanceof HttpError && e.status === 401) throw e; note('errors', {detail: e.code || null}); }
  }
  out.quota = out.checked ? await guardedRpc(env, token, 'quota_status', {}) : list.quota;
  out.limit = n; out.more = (list.items || []).length >= n;   // puede haber más pendientes: llamar de nuevo con otro lote
  return out;
}
/* Lectura de un original: perfil activo + RLS + cargo clase B antes de abrir R2. */
async function authorizeRead(env, token, sha, charge) {
  const g = await guardedRpc(env, token, 'authorize_read', {p_sha: sha, p_charge: charge});
  if (g.allowed) return g;
  if (g.reason === 'ops_b') throw quotaError('ops_b', g.quota);
  throw new HttpError(404, 'Original no disponible para este usuario');
}
async function serveObject(env, sha) {
  const obj = await env.PHOTOS.get(objectKey(sha));
  if (!obj) throw new HttpError(404, 'Original no encontrado');
  const type = obj.httpMetadata?.contentType || 'application/octet-stream';
  // 1.5.2: el contenido servido nunca ejecuta nada en el origen del Worker (CSP sandbox) y los PDF se entregan como
  // descarga (attachment), no como página: el visor del equipo los abre aislados.
  const extra = type === 'application/pdf' ? {'Content-Disposition': `attachment; filename="documento-${sha.slice(0, 12)}.pdf"`} : {};
  return new Response(obj.body, {headers: {'Content-Type': type, 'Content-Length': String(obj.size), ...SECURITY, 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox", ...extra}});
}

/* ---------- Enrutador ---------- */
export default {
  async fetch(request, env) {
    const c = cors(env, request), url = new URL(request.url), p = url.pathname;
    if (request.method === 'OPTIONS') return new Response(null, {status: c['Access-Control-Allow-Origin'] ? 204 : 403, headers: c});
    try {
      let res;
      if (p === '/health') res = json({ok: true, environment: env.ENVIRONMENT || null, ready: readiness(env)});
      else if (p === '/auth/login' && request.method === 'POST') { need(env, 'supabase'); const {username, password} = await request.json(); res = json(await authGrant(env, 'password', {email: username, password})); }
      else if (p === '/auth/refresh' && request.method === 'POST') { need(env, 'supabase'); const {refreshToken} = await request.json(); res = json(await authGrant(env, 'refresh_token', {refresh_token: refreshToken})); }
      else if (p === '/auth/logout' && request.method === 'POST') {   // revoca los tokens de renovación de esta sesión
        need(env, 'supabase');
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, ''), claims = await verifyJwt(token, env);
        const r = await fetch(`${base(env)}/auth/v1/logout?scope=local`, {method: 'POST', headers: {apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: 'Bearer ' + token}}).catch(() => null);
        sessionOk.delete(claims.session_id);
        res = new Response(null, {status: r?.ok ? 204 : 502, headers: SECURITY});
      } else if (p.startsWith('/v1/files/')) {   // enlace temporal firmado (sin token): visualizar o compartir
        need(env, 'photos', 'links');
        const sha = p.split('/')[3], exp = Number(url.searchParams.get('exp')), uid = url.searchParams.get('uid') || '', sig = url.searchParams.get('sig') || '', now = Math.floor(Date.now() / 1000);
        if (!SHA_RE.test(sha) || !Number.isInteger(exp) || exp <= now || exp - now > 600 || !UUID_RE.test(uid) || !(await hmacValid(env.FILE_URL_SECRET, `${sha}:${exp}:${uid}`, sig))) throw new HttpError(403, 'Enlace vencido o inválido');
        res = await serveObject(env, sha);
      } else if (p.startsWith('/v1/')) {
        iso.id ||= crypto.randomUUID().slice(0, 8); iso.n++; c['X-Visitas-Aislamiento'] = '';   // se completa al responder
        need(env, 'supabase');
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, ''), claims = await verifyJwt(token, env);
        await checkSession(env, token, claims);
        const blob = p.match(/^\/v1\/blobs\/([0-9a-f]{64})(\/link)?$/);
        if (p === '/v1/changes' && request.method === 'POST') {
          if (Number(request.headers.get('Content-Length') || 0) > 2_000_000) throw new HttpError(413, 'Lote demasiado grande');
          const {deviceId = null, changes = []} = await request.json();
          res = json(await rpc(env, token, 'push', {p_device: String(deviceId || '').slice(0, 80), p_changes: changes}));
        } else if (p === '/v1/changes' && request.method === 'GET') {
          res = json(await rpc(env, token, 'pull', {p_since: Number(url.searchParams.get('since') || 0), p_limit: Math.min(Number(url.searchParams.get('limit') || 200), 500)}));
        } else if (p === '/v1/quota' && request.method === 'GET') {
          res = json(await guardedRpc(env, token, 'quota_status', {}));
        } else if (p === '/v1/admin/reconcile' && request.method === 'POST') {
          res = json(await reconcile(env, claims, token, url.searchParams.get('limit')));
        } else if (blob && !blob[2] && request.method === 'PUT') res = await putBlob(request, env, claims, token, blob[1]);
        else if (blob && !blob[2] && request.method === 'HEAD') {              // se responde desde la base: no cuesta operación en R2
          const g = await authorizeRead(env, token, blob[1], false);
          // 1.5.3: 200 solo a quien POSEE el archivo (authorize_read informa «held»). Quien solo puede leerlo recibe 404 y
          // el cliente sube los bytes: el Worker acredita la posesión (claim_blob) sin escribir en R2. Base sin r3: «held» no existe.
          if (g.held === false) throw new HttpError(404, 'Original no disponible para este usuario');
          res = new Response(null, {status: 200, headers: {...SECURITY, 'X-Original-Size': String(g.size), 'X-Original-Type': g.type}});
        } else if (blob && !blob[2] && request.method === 'GET') {
          need(env, 'photos'); await authorizeRead(env, token, blob[1], true); res = await serveObject(env, blob[1]);
        } else if (blob && blob[2] && request.method === 'POST') {
          need(env, 'photos', 'links'); await authorizeRead(env, token, blob[1], true);   // el enlace reserva una lectura clase B
          const ttl = Math.min(Math.max(Number(env.FILE_URL_TTL || 300) || 300, 30), 600), exp = Math.floor(Date.now() / 1000) + ttl, uid = claims.sub;
          const sig = await hmacHex(env.FILE_URL_SECRET, `${blob[1]}:${exp}:${uid}`);
          res = json({url: `${url.origin}/v1/files/${blob[1]}?exp=${exp}&uid=${uid}&sig=${sig}`, expiresAt: new Date(exp * 1000).toISOString()});
        } else throw new HttpError(404, 'Ruta no encontrada');
      } else throw new HttpError(404, 'Ruta no encontrada');
      if ('X-Visitas-Aislamiento' in c) c['X-Visitas-Aislamiento'] = isoHeader();
      for (const [k, v] of Object.entries(c)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if ('X-Visitas-Aislamiento' in c) c['X-Visitas-Aislamiento'] = isoHeader();
      return json({error: e instanceof HttpError ? e.message : 'Error interno', code: e.code || null, ...(e.extra || {})}, status, {...c, ...(e.headers || {})});
    }
  },
};
