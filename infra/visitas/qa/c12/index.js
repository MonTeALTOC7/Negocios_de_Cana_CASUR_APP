/* SOLO QA · Arnés C12 (Visitas 1.5.6): crea, de forma DETERMINISTA, reservas pendientes con el original completo en R2 y
   SIN registro, para probar la conciliación real del Worker normal (POST /v1/admin/reconcile) sin depender de cortar
   una carga en una ventana de milisegundos. Ver CPU_WORKER_WORK.md § 3.10 y tools/c12-qa.mjs.

   Es un Worker APARTE (otro nombre, otra configuración: wrangler.toml.example de esta carpeta). No forma parte del
   Worker operativo: worker/src no lo importa ni lo referencia (lo vigila tests/c12-conciliacion.test.mjs).

   Hace exactamente lo que hace el Worker operativo en una carga nueva, con las mismas funciones y el token del usuario:
     1) JWT verificado y sesión vigente · 2) perfil activo (me) · 3) reserva oficial (reserve_upload: cuenta bytes y
     cobra la operación clase A) · 4) escritura en R2 con la opción sha256 y los MISMOS metadatos (putOptions) ·
     5) comprobación del tamaño y la suma que informa R2 · y SE DETIENE: no firma ni llama a register_blob.
   La reserva queda pendiente; vence a los 15 minutos según el procedimiento normal y la concilia el Worker operativo.

   Escenarios por elemento:
     presente           original completo y correcto en R2 (debe conciliarse como «registered», posesión «conciliacion»)
     ausente            solo la reserva, sin objeto (debe liberarse: «released»)
     suma-incorrecta    reserva del contenido correcto; en R2, bajo su clave, el mismo tamaño con un byte distinto
                        (R2 guarda la suma real): la conciliación debe dar «mismatch» y no registrar
     tamano-incorrecto  reserva del contenido correcto; en R2, un byte menos: «mismatch» por tamaño
   Los dos últimos se corrigen con el reintento NORMAL del técnico (PUT del contenido correcto por el Worker operativo:
   reutiliza la reserva, R2 verifica y se registra). Nada se borra.

   Controles (todos obligatorios; si falta uno, no hace nada):
   - QA_C12_SECRET (secreto del Worker, ≥ 32 caracteres) y la cabecera X-QA-C12 con ese valor (comparación en tiempo
     constante). Sin el secreto configurado el arnés responde 503 a todo.
   - ENVIRONMENT del arnés no vacío, distinto de «produccion», e IGUAL al entorno que informa la base (me.environment).
   - Usuario en la lista QA_C12_USERS (UUID de técnicos SINTÉTICOS), con rol «tecnico» y perfil activo. Nunca un
     administrador ni una cuenta personal.
   - Cuerpo con confirmar: "C12" y un identificador de ejecución. El contenido lo genera el arnés a partir de la ejecución,
     el usuario, el índice y el tamaño: el cliente NO elige bytes ni SHA, así que nunca puede apuntar a un original real.
   - Repetición accidental: si la clave ya tiene objeto, si el original ya está registrado o si la reserva ya existía
     («retry»), se detiene sin escribir. Máximo 6 elementos por llamada, de 1 KB a 5 MB; el tope de 20 pendientes por
     usuario de la base sigue vigente.
   - No tiene BLOB_SIGNING_SECRET: no puede registrar, conciliar ni acreditar posesiones. No borra nada. */
import {verifyJwt, checkSession, rpc, objectKey, putOptions} from '../../worker/src/index.js';

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RUN_RE = /^[A-Za-z0-9-]{6,40}$/;
export const C12_SCENARIOS = ['presente', 'ausente', 'suma-incorrecta', 'tamano-incorrecto'];
export const C12_LIMITS = Object.freeze({items: 6, min: 1000, max: 5000000});
const TYPE = 'image/jpeg';

class Refused extends Error { constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; } }
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}});

async function sameSecret(a, b) {
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  const u = new Uint8Array(x), w = new Uint8Array(y); let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ w[i];
  return d === 0;
}
/* Contenido sintético reproducible (JPEG con cabecera y cierre reales; resto pseudoaleatorio AES-256-CTR). El mismo
   algoritmo está en tools/c12-qa.mjs para que Work pueda volver a generar los bytes y comprobar el SHA. */
export async function c12Bytes(run, user, index, size) {
  const seed = await crypto.subtle.digest('SHA-256', enc.encode(`c12|${run}|${user}|${index}|${size}`));
  const key = await crypto.subtle.importKey('raw', seed, 'AES-CTR', false, ['encrypt']);
  const b = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-CTR', counter: new Uint8Array(16), length: 64}, key, new Uint8Array(size)));
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); b.set([0xff, 0xd9], size - 2);
  return b;
}

async function authorize(request, env) {
  const secret = String(env.QA_C12_SECRET || '');
  if (secret.length < 32) throw new Refused(503, 'Arnés C12 no configurado (sin QA_C12_SECRET)');
  const envName = String(env.ENVIRONMENT || '').trim();
  if (!envName || /^prod/i.test(envName)) throw new Refused(403, 'El arnés C12 solo funciona en un entorno de QA');
  if (!(await sameSecret(request.headers.get('X-QA-C12') || '', secret))) throw new Refused(403, 'Falta la autorización del arnés');
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  let claims;
  try { claims = await verifyJwt(token, env); await checkSession(env, token, claims); }
  catch { throw new Refused(401, 'Sesión inválida'); }
  const allowed = String(env.QA_C12_USERS || '').split(',').map(s => s.trim().toLowerCase()).filter(s => UUID_RE.test(s));
  if (!allowed.includes(String(claims.sub).toLowerCase())) throw new Refused(403, 'Usuario no autorizado para el arnés (solo técnicos sintéticos listados)');
  const me = await rpc(env, token, 'me', {}).catch(() => null);
  if (!me || me.role !== 'tecnico') throw new Refused(403, 'Solo un técnico sintético con perfil activo');
  if (String(me.environment || '') !== envName) throw new Refused(403, 'El entorno de la base no coincide con el del arnés');
  return {token, claims};
}

function parseBody(body) {
  if (!body || body.confirmar !== 'C12') throw new Refused(400, 'Falta confirmar: "C12"');
  if (!RUN_RE.test(String(body.ejecucion || ''))) throw new Refused(400, 'Identificador de ejecución inválido (6–40 letras, números o guiones)');
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length || items.length > C12_LIMITS.items) throw new Refused(400, `Entre 1 y ${C12_LIMITS.items} elementos por llamada`);
  for (const it of items) {
    if (!C12_SCENARIOS.includes(it?.escenario)) throw new Refused(400, 'Escenario desconocido');
    if (!Number.isInteger(it.tamano) || it.tamano < C12_LIMITS.min || it.tamano > C12_LIMITS.max) throw new Refused(400, `Tamaño entre ${C12_LIMITS.min} y ${C12_LIMITS.max} bytes`);
  }
  return {run: body.ejecucion, items};
}

async function prepare(env, token, claims, run, items) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const {escenario, tamano} = items[i];
    const bytes = await c12Bytes(run, claims.sub, i, tamano), sha = hex(await crypto.subtle.digest('SHA-256', bytes)), key = objectKey(sha);
    const row = {indice: i, escenario, tamano, sha256: sha};
    if (await env.PHOTOS.head(key)) throw new Refused(409, 'Ya hay un objeto en esa clave: ejecución repetida; use otro identificador', {hechos: out, sha256: sha});
    const rsv = await rpc(env, token, 'reserve_upload', {p_sha: sha, p_size: tamano, p_type: TYPE});   // reserva OFICIAL
    if (rsv?.status === 'exists') throw new Refused(409, 'El original ya está registrado: ejecución repetida', {hechos: out, sha256: sha});
    if (rsv?.status !== 'reserved') throw new Refused(429, `Reserva rechazada por la cuota (${rsv?.reason || rsv?.status})`, {hechos: out, sha256: sha, quota: rsv?.quota});
    if (rsv.retry) throw new Refused(409, 'La reserva ya existía: ejecución repetida; no se escribe nada', {hechos: out, sha256: sha});
    row.reserva = {vence: new Date(Date.now() + 15 * 60000).toISOString()};
    if (escenario !== 'ausente') {
      let body = bytes;
      if (escenario === 'suma-incorrecta') { body = bytes.slice(); body[tamano >> 1] ^= 0xff; }
      if (escenario === 'tamano-incorrecto') body = bytes.slice(0, tamano - 1);
      const bodySha = body === bytes ? sha : hex(await crypto.subtle.digest('SHA-256', body));
      const obj = await env.PHOTOS.put(key, body, {...putOptions(env, claims, sha, TYPE), sha256: bodySha});   // R2 verifica lo que guarda
      const stored = obj?.checksums?.sha256 ? hex(obj.checksums.sha256) : null;
      if (!obj || obj.size !== body.byteLength || stored !== bodySha) throw new Refused(502, 'R2 no confirmó el tamaño y la suma de lo escrito', {hechos: out, sha256: sha});
      row.objeto = {tamano: obj.size, sha256: stored};
    }
    out.push(row);   // y aquí se detiene: sin firma ni register_blob
  }
  return out;
}

export default {
  async fetch(request, env) {
    const p = new URL(request.url).pathname;
    try {
      if (p !== '/qa/c12/preparar' || request.method !== 'POST') throw new Refused(404, 'Ruta no encontrada');
      const {token, claims} = await authorize(request, env);
      const {run, items} = parseBody(await request.json().catch(() => null));
      const hechos = await prepare(env, token, claims, run, items);
      return json({ok: true, ejecucion: run, usuario: claims.sub, entorno: env.ENVIRONMENT, elementos: hechos,
        siguiente: 'Esperar el vencimiento (15 min) y conciliar con el Worker operativo: POST /v1/admin/reconcile'});
    } catch (e) {
      if (e instanceof Refused) return json({ok: false, error: e.message, ...e.extra}, e.status);
      return json({ok: false, error: 'Error interno del arnés: no se completó la preparación'}, 500);
    }
  },
};
