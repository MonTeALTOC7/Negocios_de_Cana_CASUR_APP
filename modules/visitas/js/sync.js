/* Sincronización offline-first de Visitas.
   - IndexedDB es el almacenamiento operativo: todo se guarda primero en el teléfono.
   - Cada escritura deja su entrada en la cola persistente («outbox») en la MISMA transacción (store.js).
   - Un registro pasa a «Sincronizado» solo cuando el servidor confirmó sus datos y, si es una foto, el archivo original
     (verificado por SHA-256 en el Worker y de nuevo al descargarlo). Nunca antes.
   - Operaciones idempotentes: ids globales (UUID) + revisión; reenviar lo mismo no duplica.
   - Conflictos: el servidor rechaza un cambio basado en una revisión que ya no es la vigente; se muestra y el técnico
     decide (conservar la suya o usar la del servidor). Nada se pisa en silencio.
   - Reintentos con espera creciente al recuperar conexión, al volver a la app y periódicamente.
   - Sin servidor autorizado configurado, el estado es «Guardado localmente»: no se simula sincronización.
   - Sesión individual (v1.4): token de acceso corto + token de renovación rotativo. Los permisos los decide el servidor
     (RLS); el cliente solo muestra el resultado.
   - Un dispositivo pertenece a un técnico a la vez (identidad = usuario + entorno + servidor). Desde 1.6 F0 son tres
     acciones distintas (protection.js): cerrar sesión (revoca tokens; siempre permitido; deja el acceso local bloqueado),
     bloqueo de acceso local, y retirar datos del equipo (solo si todo es recuperable). Otro usuario no puede entrar
     mientras queden datos —registros, fotos, documentos, respaldos, cola o formularios— de otra identidad.
   - Entorno: cada registro enviado lleva `env` (desarrollo / pruebas / produccion); el servidor rechaza los de otro entorno.
   Protocolo HTTP (infra/visitas/worker, docs/VISITAS_SINCRONIZACION.md): POST /auth/login · POST /auth/refresh ·
   POST /auth/logout · POST /v1/changes · GET /v1/changes?since= · HEAD/PUT/GET /v1/blobs/{sha256}. */
import * as store from './store.js';
import {sha256, thumbnail} from './photos.js';
import {ownerKey, evaluateRemoval, AUTH_TTL_MS, LOCAL_PHOTO_FIELDS} from './protection.js';
import {DOC_SYNC} from './documents.js';
import {MAX_COPY, fileGroup, isStaleCopy, remoteSha, canUpload, cloudKind, cloudRank, isHeld, isLocalOnly, localFileSha, mergeFile, mergeLocalFile, keepConfirmation, shouldDownload, downloadFailure, photoAvailability, withDownloaded} from './photo-file.js';
import {clientTag} from './formats.js';
import {copyKey} from './cloud.js';
import {LOCAL_VISIT_FIELDS, RECORD_SAFE_BYTES, jsonBytes, repairOversizedVisits} from './snapshot.js';
import {mergeServer, assertFits} from './edits.js';
import {EDITABLE, flat, unflat} from './model.js';
import * as R from './rules.js';
import {deletionClash, lostDeletion} from './trash.js';

export const SYNC_LABEL = {retenida: 'Solo en este teléfono: no se eligió subirla', local: 'Guardado localmente', pendiente: 'Pendiente de sincronizar', sincronizando: 'Sincronizando', sincronizado: 'Sincronizado', conflicto: 'Conflicto: requiere atención', error: 'Requiere atención'};
export const ENV_LABEL = {desarrollo: 'Desarrollo', pruebas: 'Pruebas', produccion: 'Producción'};
const STORES = ['visits', 'findings', 'followups', 'photos'];
const BATCH = 50, MAX_BLOB = 25 * 1024 * 1024, DOWNLOADS_PER_CYCLE = 300;
const state = {running: null, timer: null, listeners: new Set(), last: null, refreshing: null, quota: null, paused: false, pauseTimer: null, version: null};
export const onSync = fn => { state.listeners.add(fn); return () => state.listeners.delete(fn); };
const emit = info => { state.last = info; state.listeners.forEach(fn => { try { fn(info); } catch { /* aislado */ } }); };
export const lastEvent = () => state.last;
const fail = (message, code, extra = {}) => Object.assign(Error(message), {code, ...extra});

/* ---------- Configuración y sesión (por técnico; los tokens viven solo en este dispositivo) ----------
   F0-R1: cada sesión tiene una generación (`epoch`) persistente. Cerrar sesión la invalida PRIMERO, en una transacción
   local (store.endSessionTx), sin esperar a la red. Toda petición se hace con la generación vigente al empezar y su
   respuesta se DESCARTA si la generación cambió (no guarda tokens, no desbloquea, no escribe datos, no mueve el cursor).
   Las peticiones en curso se cancelan cuando es posible; cancelar no deshace lo que el servidor ya hizo, por eso la
   barrera es la generación, comprobada dentro de la transacción de cada escritura (store.guardedWrite). */
export async function config() { return store.getSetting('sync', null); }
const staleSession = () => fail('La sesión cambió mientras llegaba la respuesta: se descartó sin modificar los datos.', 'STALE_SESSION');
/** Cambia la sesión solo si sigue siendo la misma generación y no se cerró (comparación atómica). */
async function patchConfig(patch, epoch) {
  const next = await store.updateSession(cur => cur && epoch && cur.epoch === epoch && !cur.sessionEnded ? {...cur, ...patch} : null);
  if (!next) throw staleSession();
  return next;
}
const controllers = new Set();
function abortAll() { for (const c of controllers) { try { c.abort(); } catch { /* ya terminada */ } } controllers.clear(); }
async function tracked(url, init = {}) {
  const c = new AbortController(); controllers.add(c);
  try { return await fetch(url, {...init, signal: c.signal}); }
  catch (e) { if (c.signal.aborted) throw staleSession(); throw fail('Sin conexión con el servidor de sincronización', 'NETWORK'); }
  finally { controllers.delete(c); }
}
/** Revoca una sesión en el servidor (mejor esfuerzo; sin conexión, el token vence solo). */
async function revoke(endpoint, token) {
  if (!endpoint || !token) return false;
  try { const r = await Promise.race([fetch(endpoint + '/auth/logout', {method: 'POST', headers: {Authorization: 'Bearer ' + token}}), new Promise((_, ko) => setTimeout(() => ko(Error('timeout')), 8000))]); return !!r?.ok; }
  catch { return false; }
}
export async function deviceId() {
  let id = await store.getSetting('deviceId', null);
  if (!id) { id = store.newId('dispositivo'); await store.setSetting('deviceId', id); }
  return id;
}
export const lastEndpoint = () => store.getSetting('syncEndpoint', '');
const cleanUser = u => ({id: u?.id || null, name: u?.name || u?.username || '', role: u?.role || null, assignments: Array.isArray(u?.assignments) ? u.assignments : []});
/** Detalle de los datos personales del equipo: registros, fotos, documentos (incluidos los retirados y en cuarentena),
 *  respaldos, cola y formularios sin guardar. Cualquiera distinto de cero impide que entre otra identidad. */
export async function localDataDetail() {
  const names = [...STORES, 'documents', 'backups', 'outbox'], n = await Promise.all(names.map(s => store.all(s).then(x => x.length)));
  const detail = Object.fromEntries(names.map((s, i) => [s, n[i]])); detail.drafts = store.unsavedForms().length;
  return detail;
}
export async function localDataCount() { return Object.values(await localDataDetail()).reduce((a, b) => a + b, 0); }
/** Identidad dueña de los datos locales (o null). */
export async function currentOwnerKey() { return ownerKey(await store.getSetting('deviceOwner', null)); }
/** Vista previa de una candidata (Cloudflare Pages): para probar con datos propios de este navegador, nunca con producción. */
export const isPreview = () => typeof location !== 'undefined' && /\.pages\.dev$/.test(location.hostname || '');
const validBase = base => /^https:\/\/[^/\s]+|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base);
async function postLogin(base, username, password) {
  const r = await tracked(base + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username, password})});
  if (!r.ok) throw fail(r.status === 401 ? 'Usuario o contraseña incorrectos' : r.status === 403 ? 'El usuario no tiene un perfil activo en Visitas' : `El servidor respondió ${r.status}`, r.status === 401 || r.status === 403 ? 'AUTH' : 'HTTP');
  const s = await r.json(), user = cleanUser(s.user), environment = s.environment || s.user?.environment || null;
  if (!s.token || !user.id) throw fail('Respuesta de inicio de sesión incompleta', 'HTTP');
  return {s, user, environment};
}

/**
 * Inicia sesión. Devuelve {user, adopted, review}: `adopted` son los registros guardados antes de la primera sesión,
 * que pasan a sincronizarse a nombre de este usuario; los DOCUMENTOS no se atribuyen solos: quedan en cuarentena
 * (`review`) y solo se recuperan con evidencia de procedencia. Se rechaza si el teléfono conserva datos de OTRA
 * identidad (otro usuario, otro entorno u otro servidor), o si otro inicio o cierre de sesión ocurrió mientras viajaba
 * la respuesta (la adquisición del equipo es atómica entre pestañas: store.claimOwner).
 */
export async function login(endpoint, username, password) {
  const base = String(endpoint || '').trim().replace(/\/+$/, '');
  // Vista previa: se rechaza ANTES de enviar nada. Ni la contraseña ni un aviso previo salen del navegador.
  if (isPreview()) throw fail('Esta es una vista previa: el acceso al servidor está desactivado y no se envió ningún dato. Usá la app instalada para trabajar con tu cuenta.', 'PREVIEW');
  if (!validBase(base)) throw fail('El servidor debe usar HTTPS (o ser local, solo para desarrollo).', 'CONFIG');
  const authSeq0 = await store.authSequence();   // antes de enviar credenciales: cualquier cierre o inicio posterior la invalida
  const {s, user, environment} = await postLogin(base, username, password);
  const epoch = store.newId('sesion');
  let out;
  try { out = await store.claimOwner({base, user, environment, session: {token: s.token, refreshToken: s.refreshToken || null, expiresAt: s.expiresAt || null}, authSeq0, drafts: store.unsavedForms().length, newEpoch: epoch}); }
  catch (e) {
    void revoke(base, s.token);   // la sesión recién abierta no se usa
    if (e.code === 'OTHER_OWNER') throw fail(`Este teléfono conserva datos de ${e.who}${e.env ? ` (${ENV_LABEL[e.env] || e.env})` : ''}. Esa persona debe volver a entrar y retirar sus datos del equipo (con todo confirmado o respaldado y comprobado) antes de que entre otro usuario.`, 'OTHER_OWNER');
    throw e;
  }
  store.broadcast({type: 'unlocked'});
  await enqueueAll(epoch).catch(() => 0);   // la primera vez se envía todo lo que ya estaba en el teléfono (los documentos no: F0)
  emit({status: 'session'}); schedule(300);
  return {user, adopted: out.adopted, review: out.review};
}

/**
 * Cerrar sesión: SIEMPRE procede, también sin conexión, con cambios pendientes o con la sesión vencida. Primero, en una
 * transacción local, invalida la generación de sesión y quita los tokens (las respuestas tardías se descartan y un
 * inicio de sesión en curso se rechaza); después cancela las peticiones en curso y, si hay conexión, revoca la sesión
 * en el servidor. Los datos NO se borran: quedan ligados a su dueño y el equipo pasa a «acceso local bloqueado».
 */
export async function endSession() {
  const {previous, locked} = await store.endSessionTx();
  abortAll(); clearTimeout(state.timer); resumeSync();
  if (previous?.token) await revoke(previous.endpoint, previous.token);
  store.broadcast({type: 'locked'});
  emit({status: 'local'});
  return {locked};
}
/** Acceso local bloqueado: hay datos de un dueño y no hay una sesión activa suya. */
export async function lockState() {
  const lock = await store.getSetting('localLock', null);
  return lock ? {locked: true, ...lock} : {locked: false};
}
/** Evaluación de solo lectura: ¿qué impide empezar a retirar los datos? (interfaz) */
export const removalCheck = () => store.removalCheck();
/** ¿Se puede ofrecer la retirada? Sesión activa del dueño, conexión y acceso local no bloqueado. */
export async function removalAvailability() {
  const [cfg, lock] = await Promise.all([config(), store.getSetting('localLock', null)]);
  if (lock) return {ok: false, reason: 'El acceso local está bloqueado: el dueño debe iniciar sesión.'};
  if (!cfg || cfg.sessionEnded || !cfg.epoch) return {ok: false, reason: 'Se necesita una sesión activa del dueño de los datos.'};
  if (cfg.sessionExpired || !cfg.token) return {ok: false, reason: 'La sesión venció: volvé a iniciar sesión.'};
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return {ok: false, reason: 'Sin conexión: la retirada exige conexión con el servidor.'};
  return {ok: true, reason: null};
}

/* ---------- Retirar datos del equipo (F0-R1): preparar → consentimiento → retirar ----------
   prepareRemoval: reautentica al MISMO dueño (mismo usuario, entorno y servidor), completa las confirmaciones de
   originales con el protocolo existente, lee una instantánea, comprueba los ZIP elegidos EN ESTE FLUJO (una
   comprobación anterior no basta), calcula el SHA-256 real de copias, miniaturas y originales de carpeta, evalúa y,
   si todo se cumple, guarda una autorización de un solo uso por 5 minutos ligada a ese contenido exacto. La
   sincronización queda en pausa mientras la autorización está vigente (una escritura la invalidaría).
   removeLocalData({authId, consent: true}): borra en una transacción que vuelve a comprobar todo y consume la
   autorización. Comprobar un respaldo NUNCA inicia una retirada. */
export async function prepareRemoval({files = [], username = '', password = '', onProgress = () => {}} = {}) {
  const avail = await removalAvailability(); if (!avail.ok) throw fail(avail.reason, 'UNAVAILABLE');
  const cfg = await config(), owner = await store.getSetting('deviceOwner', null), key = ownerKey(owner);
  if (!key || key !== ownerKey({id: cfg.user?.id, environment: cfg.environment, endpoint: cfg.endpoint})) throw fail('La sesión no corresponde al dueño de los datos de este equipo.', 'AUTH');
  await clearRemoval();
  state.paused = true; clearTimeout(state.timer);
  await state.running?.catch?.(() => {});
  let keep = false;
  try {
    onProgress({phase: 'reautenticacion'});
    const {s, user, environment} = await postLogin(cfg.endpoint, username, password);
    if (user.id !== cfg.user?.id || environment !== cfg.environment) { void revoke(cfg.endpoint, s.token); throw fail('La reautenticación debe hacerla el mismo dueño de los datos (mismo usuario y entorno).', 'AUTH'); }
    const epoch = store.newId('sesion'), at = new Date().toISOString();
    const next = await store.updateSession(cur => cur && cur.epoch === cfg.epoch && !cur.sessionEnded ? {...cur, token: s.token, refreshToken: s.refreshToken || null, expiresAt: s.expiresAt || null, epoch, reauthAt: at, sessionExpired: false} : null);
    if (!next) { void revoke(cfg.endpoint, s.token); throw staleSession(); }
    abortAll(); void revoke(cfg.endpoint, cfg.token);   // la sesión anterior deja de usarse
    onProgress({phase: 'originales'});
    const completion = await completeOriginalConfirmations(epoch);
    onProgress({phase: 'instantanea'});
    const snapshot = await store.readSnapshot();
    onProgress({phase: 'respaldos'});
    const {evidenceFromFiles} = await import('./backup.js'), {removalFingerprints} = await import('./documents.js');
    const zip = files.length ? await evidenceFromFiles(files, key) : {evidence: [], report: {snapshots: [], legacy: [], rejected: [], damaged: []}};
    onProgress({phase: 'huellas'});
    const own = snapshot.snap.documents.filter(d => d.ownerKey === key);
    const local = await removalFingerprints(own, {deviceId: snapshot.deviceId});
    const verdict = evaluateRemoval(snapshot.snap, {mode: 'final', drafts: store.ownForms(), currentKey: key, evidence: zip.evidence, local});
    if (!verdict.ok) return {ok: false, verdict, message: removalText(verdict), zip: zip.report, completion};
    const auth = {id: store.newId('retirada'), ownerKey: key, deviceId: snapshot.deviceId, epoch, gen: snapshot.gen, stamp: snapshot.stamp, createdAt: at,
      expiresAt: new Date(Date.now() + AUTH_TTL_MS).toISOString(), evidence: zip.evidence, local,
      summary: {visits: snapshot.snap.visits.length, findings: snapshot.snap.findings.length, followups: snapshot.snap.followups.length, photos: snapshot.snap.photos.length,
        documents: own.length, preserved: verdict.preserved.length, backups: zip.report.snapshots.length}};
    await store.saveRemovalAuth(auth);
    keep = true; state.pauseTimer = setTimeout(() => void clearRemoval(), AUTH_TTL_MS);
    return {ok: true, authId: auth.id, expiresAt: auth.expiresAt, summary: auth.summary, verdict, zip: zip.report, completion};
  } finally { if (!keep) resumeSync(); }
}
/** Descarta la autorización vigente y reanuda la sincronización. */
export async function clearRemoval() { clearTimeout(state.pauseTimer); await store.clearRemovalAuth().catch(() => {}); resumeSync(); }
function resumeSync() { if (!state.paused) return; state.paused = false; clearTimeout(state.pauseTimer); void config().then(c => c && !c.sessionEnded && !c.sessionExpired && schedule(1000)); }
export async function removeLocalData({authId = null, consent = false} = {}) {
  if (consent !== true) throw fail('La retirada necesita tu consentimiento expreso.', 'CONSENT');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw fail('Sin conexión: la retirada exige conexión con el servidor.', 'NETWORK');
  let v;
  try { v = await store.wipePersonalData({authId}); }
  catch (e) { resumeSync(); if (e.code === 'PENDING') throw fail(removalText(e.verdict), 'PENDING', {verdict: e.verdict, ...legacyCounts(e.verdict)}); throw e; }
  abortAll(); clearTimeout(state.timer); clearTimeout(state.pauseTimer); state.paused = false;
  if (v.previous?.token) await revoke(v.previous.endpoint, v.previous.token);
  store.broadcast({type: 'wiped'});
  emit({status: 'local'});
  return {preserved: v.preserved.length};
}
const legacyCounts = v => ({records: v.blockers.filter(b => !['borrador', 'identidad'].includes(b.kind) && b.store !== 'photos' && b.store !== 'documents').length,
  photos: v.blockers.filter(b => b.store === 'photos').length, documents: v.blockers.filter(b => b.store === 'documents').length, drafts: v.counts.borrador || 0});
export function removalText(v) {
  const c = legacyCounts(v);
  return `No se pueden retirar los datos todavía: ${[c.records && `${c.records} registro${c.records === 1 ? '' : 's'}`, c.photos && `${c.photos} foto${c.photos === 1 ? '' : 's'}`,
    c.documents && `${c.documents} documento${c.documents === 1 ? '' : 's'}`].filter(Boolean).join(', ') || 'nada'} sin confirmación verificable${c.drafts ? ` y ${c.drafts} formulario${c.drafts === 1 ? '' : 's'} sin guardar` : ''}. Sincronizá; los documentos requieren elegir en este paso los respaldos ZIP que los contienen tal como están ahora.`;
}
/** Compatibilidad (≤ 1.5.x): «cerrar sesión» borraba los datos. Ahora la retirada exige autorización y consentimiento. */
export const logout = removeLocalData;
/**
 * Completa confirmaciones históricas de originales con el protocolo existente (HEAD /v1/blobs/{sha}: el Worker responde
 * 200 solo a quien posee ese archivo verificado). Nunca las inventa ni marca nada como sincronizado a mano: si el
 * servidor no confirma, la foto vuelve a la cola y se sube (y se verifica) en la próxima sincronización.
 */
async function completeOriginalConfirmations(epoch) {
  const [photos, states] = await Promise.all([store.all('photos'), store.all('syncState')]), byKey = new Map(states.map(s => [s.key, s]));
  const out = {confirmed: 0, requeued: 0, failed: 0};
  for (const p of photos) {
    const s = byKey.get(`photos:${p.id}`);
    if (!canUpload(p) || s?.status !== 'sincronizado' || s.blob === p.sha256 || !Number.isInteger(s.remoteRev) || !Number.isInteger(p.rev) || s.remoteRev < p.rev) continue;
    let r; try { r = await call('/v1/blobs/' + p.sha256, {method: 'HEAD'}, {epoch}); } catch (e) { if (['STALE_SESSION', 'AUTH'].includes(e.code)) throw e; out.failed++; continue; }
    const size = Number(r.headers.get('X-Original-Size') || NaN);
    if (r.ok && (!Number.isFinite(size) || size === (p.blob.size ?? p.size))) {
      await store.update('syncState', s.key, cur => cur && cur.status === 'sincronizado' && cur.remoteRev === s.remoteRev ? {...cur, blob: p.sha256, blobConfirmedAt: new Date().toISOString()} : null, {fromSync: true, epoch});
      out.confirmed++;
    } else if (r.status === 404) {
      await store.putMany([['outbox', {key: `photos:${p.id}`, store: 'photos', id: p.id, rev: p.rev, deleted: !!p.deletedAt, blob: p.sha256, queuedAt: new Date().toISOString(), attempts: 0, nextAt: 0, status: 'pendiente', error: null}]], {fromSync: true, epoch});
      out.requeued++;
    } else out.failed++;
  }
  return out;
}

/* Renovación de la sesión con el token rotativo. Una sola a la vez por generación; si otra pestaña ya la renovó, se
   usa esa. La respuesta se guarda solo si la sesión sigue siendo la misma (comparación atómica); si no, el token
   recién emitido se revoca y la respuesta se descarta. */
const withRefreshLock = fn => typeof navigator !== 'undefined' && navigator.locks?.request ? navigator.locks.request('casur-visitas-refresh', fn) : fn();
async function refreshSession(cfg) {
  if (state.refreshing?.epoch === cfg.epoch) return state.refreshing.promise;
  // Una sola renovación a la vez ENTRE PESTAÑAS (Web Locks; el token de renovación es de un solo uso): la que espera
  // vuelve a leer la sesión y usa el token que guardó la otra, en vez de gastar el mismo y vencer la sesión de ambas.
  const promise = withRefreshLock(async () => {
    const cur = await config();
    if (!cur || cur.sessionEnded || cur.epoch !== cfg.epoch) throw staleSession();
    if (cur.token && !cur.sessionExpired && cur.refreshToken !== cfg.refreshToken) return cur;   // otra pestaña ya renovó
    if (!cfg.refreshToken) throw await expire(cfg.epoch);
    const r = await tracked(cfg.endpoint + '/auth/refresh', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({refreshToken: cfg.refreshToken})});
    if (!r.ok) {
      const now = await config();
      if (now?.epoch === cfg.epoch && !now.sessionEnded && now.refreshToken && now.refreshToken !== cfg.refreshToken && !now.sessionExpired) return now;   // otra pestaña renovó primero
      throw await expire(cfg.epoch);
    }
    const s = await r.json();
    if (s.user?.id && s.user.id !== cfg.user?.id) { void revoke(cfg.endpoint, s.token); throw await expire(cfg.epoch); }
    const next = await store.updateSession(cur => cur && cur.epoch === cfg.epoch && !cur.sessionEnded && cur.refreshToken === cfg.refreshToken
      ? {...cur, token: s.token, refreshToken: s.refreshToken || null, expiresAt: s.expiresAt || null, sessionExpired: false, ...(s.user ? {user: cleanUser(s.user)} : {})} : null);
    if (next) return next;
    const now = await config();
    if (now?.epoch === cfg.epoch && !now.sessionEnded && now.token) return now;   // otra pestaña de la misma sesión renovó: se usa esa
    void revoke(cfg.endpoint, s.token);   // la sesión se cerró o cambió mientras viajaba: el token tardío no se guarda
    throw staleSession();
  }).finally(() => { if (state.refreshing?.promise === promise) state.refreshing = null; });
  state.refreshing = {epoch: cfg.epoch, promise};
  return promise;
}
async function expire(epoch) {
  await store.updateSession(cur => cur && cur.epoch === epoch && !cur.sessionEnded ? {...cur, token: null, refreshToken: null, sessionExpired: true} : null).catch(() => {});
  return fail('La sesión venció: volvé a iniciar sesión. Los registros siguen guardados en el teléfono.', 'AUTH');
}

/** Encola todos los registros que no tienen estado remoto confirmado (registros previos a configurar la sincronización). */
export async function enqueueAll(epoch) {
  const [syncState, outbox] = await Promise.all([store.all('syncState'), store.all('outbox')]);
  const known = new Set([...syncState.filter(s => s.status === 'sincronizado').map(s => s.key), ...outbox.map(o => o.key)]), ops = [];
  for (const name of STORES) for (const r of await store.all(name)) if (!known.has(`${name}:${r.id}`) && !(name === 'photos' && isHeld(r)))
    ops.push(['outbox', {key: `${name}:${r.id}`, store: name, id: r.id, rev: r.rev ?? null, deleted: !!r.deletedAt, blob: name === 'photos' && r.blob ? remoteSha(r) : null, queuedAt: new Date().toISOString(), attempts: 0, nextAt: 0, status: 'pendiente', error: null}]);
  if (ops.length) await store.putMany(ops, {fromSync: true, epoch: epoch ?? (await config())?.epoch ?? null});
  return ops.length;
}

/* ---------- Estado visible ---------- */
export async function statusOf(storeName, id) {
  const key = `${storeName}:${id}`, [o, s, cfg] = await Promise.all([store.get('outbox', key), store.get('syncState', key), config()]);
  if (storeName === 'photos' && isHeld(await store.get('photos', id))) return 'retenida';
  if (!cfg) return 'local';
  if (o) return o.status === 'conflicto' ? 'conflicto' : o.status === 'error' ? 'error' : state.running ? 'sincronizando' : 'pendiente';
  return s?.status === 'sincronizado' ? 'sincronizado' : 'pendiente';
}
const STORE_LABEL = {visits: 'Visita', findings: 'Hallazgo', followups: 'Seguimiento', photos: 'Foto', documents: 'Documento'};
const KIND_LABEL = {solicitud: 'Solicitud', atencion: 'Atención', recomendacion: 'Recomendación', compromiso: 'Compromiso'};
/** Motivo comprensible de un error de sincronización (los mensajes técnicos conocidos se traducen). */
export function reasonText(msg) {
  const m = String(msg || '');
  if (/Registro demasiado grande/i.test(m) && !/KB/.test(m)) return 'El registro supera el tamaño máximo que acepta el servidor (64 KB). Se compacta y reintenta solo; si persiste, avisá.';
  if (/Productor fuera del catálogo/i.test(m)) return 'El productor no está en el catálogo del Maestro del servidor.';
  if (/La suerte no corresponde/i.test(m)) return 'La suerte no pertenece al productor registrado.';
  if (/Falta el original verificado/i.test(m)) return 'Falta subir la foto original; se reintenta.';
  if (/forbidden|Fuera de las asignaciones/i.test(m)) return 'Fuera de las asignaciones de este usuario (productor, finca o zona).';
  if (/Failed to fetch|NetworkError|timeout/i.test(m)) return 'Sin conexión con el servidor; se reintenta.';
  return m || 'Error sin detalle';
}
/** Identificación legible de un registro de la cola: tipo, productor, finca, suerte y fecha (no solo su id interno). */
export function describeRecord(storeName, rec, id = rec?.id) {
  const r = rec || {}, prod = r.producer || (r.producerCode ? {code: r.producerCode, name: r.producerName} : null);
  const lots = (r.lotKeys?.length ? r.lotKeys : r.lotKey ? [r.lotKey] : []).map(k => String(k).split('|')[1] || k);
  return {store: storeName, type: (storeName === 'followups' && KIND_LABEL[r.kind]) || STORE_LABEL[storeName] || storeName, producer: prod?.name || null, producerCode: prod?.code || null,
    farm: prod?.name ? `${prod.name}${prod.code ? ' · Hacienda ' + prod.code : ''}` : null, lots: r.scope === 'finca' && storeName === 'visits' ? 'Finca completa' : lots.join(', ') || null,
    date: r.startedAt || r.observedAt || r.attendedAt || r.takenAt || r.createdAt || r.addedAt || null, shortId: String(id || '').slice(-8), missing: !rec};
}
/** Archivos que faltan en este teléfono: los que se descargarán solos y los que no, con su motivo. */
function originalsSummary(photos, states, epoch) {
  const byKey = new Map(states.map(s => [s.key, s.download])), out = {missingOriginals: 0, unavailable: {}, retryable: 0};
  for (const p of photos) {
    if ((p.blob && !isStaleCopy(p)) || p.deletedAt || p.unavailable) continue;
    const dl = byKey.get('photos:' + p.id) || null, st = photoAvailability(isStaleCopy(p) ? {...p, blob: null} : p, dl);
    if (st === 'sin-archivo') continue;
    if (st === 'por-descargar' || shouldDownload(p, dl, {epoch})) { out.missingOriginals++; if (st === 'por-descargar') continue; }
    out.unavailable[st] = (out.unavailable[st] || 0) + 1; if (st !== 'solo-origen') out.retryable++;
  }
  return out;
}
/** Estado general (cinco estados visibles): local · pendiente · sincronizando · sincronizado · atencion. */
export const overallState = s => !s.configured ? 'local' : s.running ? 'sincronizando' : s.sessionExpired || s.errors || s.conflicts.length || s.reactivated?.length ? 'atencion' : s.pending ? 'pendiente' : 'sincronizado';
export const OVERALL_LABEL = {local: 'Guardado localmente', pendiente: 'Pendiente de sincronizar', sincronizando: 'Sincronizando', sincronizado: 'Sincronizado', atencion: 'Requiere atención'};
/** Resumen local (solo IndexedDB y la cola: nunca consulta al servidor). */
export async function summary() {
  const [outbox, syncState, cfg, photos] = await Promise.all([store.all('outbox'), store.all('syncState'), config(), store.all('photos')]);
  const open = outbox.filter(o => o.status !== 'conflicto'), errs = open.filter(o => o.status === 'error');
  const errorDetails = await Promise.all(errs.sort((a, b) => String(b.queuedAt).localeCompare(String(a.queuedAt))).map(async o => ({key: o.key, error: o.error, reason: reasonText(o.error), attempts: o.attempts || 0, nextAt: o.nextAt || 0,
    ...describeRecord(o.store, await store.get(o.store, o.id).catch(() => null), o.id)})));
  const out = {configured: !!cfg, endpoint: cfg?.endpoint || null, user: cfg?.user || null, environment: cfg?.environment || null, sessionExpired: !!cfg?.sessionExpired && !cfg?.sessionEnded,
    sessionEnded: !!cfg?.sessionEnded, locked: !!(await store.getSetting('localLock', null)),
    pending: open.filter(o => o.status === 'pendiente').length, errors: errs.length, reactivated: await reactivated(),
    conflicts: await Promise.all(outbox.filter(o => o.status === 'conflicto').map(async o => ({...o, clash: deletionClash(await store.get(o.store, o.id), o.remote)}))),
    heldPhotos: photos.filter(p => isHeld(p) && !p.deletedAt).length,
    pendingRecords: open.filter(o => o.store !== 'photos').length, pendingPhotos: open.filter(o => o.store === 'photos').length,
    ...originalsSummary(photos, syncState, cfg?.epoch ?? null), errorSamples: errorDetails.slice(0, 3).map(x => ({key: x.key, error: x.error})), errorDetails,
    synced: syncState.filter(s => s.status === 'sincronizado').length, lastSyncAt: (await store.getSetting('lastSyncAt', null)), lastError: (await store.getSetting('lastSyncError', null)),
    quota: cfg ? state.quota : null, running: !!state.running, online: typeof navigator === 'undefined' || navigator.onLine !== false};
  out.state = overallState(out);
  return out;
}

/* ---------- Transporte HTTP (con renovación automática de la sesión) ----------
   `epoch`: generación de sesión con la que empezó la operación (un ciclo de sincronización, la retirada). Si cambia en
   cualquier momento, la respuesta se descarta (STALE_SESSION). */
async function call(path, init = {}, {epoch, retried = false} = {}) {
  let cfg = await config();
  if (!cfg) throw fail('Sin sesión', 'LOCAL');
  if (cfg.sessionEnded || !cfg.epoch || (epoch !== undefined && cfg.epoch !== epoch)) throw staleSession();
  if (cfg.sessionExpired || !cfg.token) throw fail('La sesión venció: volvé a iniciar sesión. Los registros siguen guardados en el teléfono.', 'AUTH');
  if (cfg.expiresAt && Date.parse(cfg.expiresAt) - Date.now() < 60000 && cfg.refreshToken) cfg = await refreshSession(cfg);
  const r = await tracked(cfg.endpoint + path, {...init, headers: {Authorization: 'Bearer ' + cfg.token, ...(init.headers || {})}});
  const now = await config();
  if (!now || now.sessionEnded || now.epoch !== cfg.epoch) throw staleSession();   // la sesión cambió mientras viajaba
  if (r.status === 401 && !retried) { await refreshSession(cfg); return call(path, init, {epoch: cfg.epoch, retried: true}); }
  if (r.status === 401) throw await expire(cfg.epoch);
  if (r.status === 403) throw fail('Acceso no autorizado para este usuario', 'FORBIDDEN');
  if (!r.ok && r.status !== 404) throw fail(`El servidor respondió ${r.status}`, 'HTTP', {status: r.status});
  return r;
}
/** Datos que se envían: sin binarios ni campos de respaldo LOCAL (no dicen nada del servidor ni de otro equipo). */
const meta = (name, r) => {
  if (name === 'visits') { const out = {...r}; for (const k of LOCAL_VISIT_FIELDS) delete out[k]; return out; }
  if (name !== 'photos') return r; const {blob, thumb, ...rest} = r; for (const k of LOCAL_PHOTO_FIELDS) delete rest[k]; return rest;
};
/** Al recibir una visita del servidor se conservan sus campos locales (instantánea original archivada en el teléfono). */
const keepLocalVisit = (incoming, local) => { const out = {...incoming}; for (const k of LOCAL_VISIT_FIELDS) { delete out[k]; if (local && local[k] !== undefined) out[k] = local[k]; } return out; };
/** Al recibir una foto del servidor: los campos de respaldo son los LOCALES (o ninguno), nunca los remotos, y el archivo
 *  de este teléfono se conserva siempre (`blobSha` se recalcula frente a la ficha nueva). */
const keepLocalPhoto = (incoming, local) => {
  const {blobSha, ...out} = mergeLocalFile(incoming, local);
  for (const k of LOCAL_PHOTO_FIELDS) if (k !== 'blobSha') { delete out[k]; if (local && local[k] !== undefined) out[k] = local[k]; }
  return blobSha ? {...out, blobSha} : out;
};
const validRev = r => Number.isInteger(r) && r >= 0;

/* ---------- Ciclo de sincronización ---------- */
export const isSyncing = () => !!state.running;
export function syncNow() { state.running ??= cycle().finally(() => { state.running = null; }); return state.running; }
export function schedule(ms = 4000) { clearTimeout(state.timer); if (state.paused) return; state.timer = setTimeout(() => void syncNow(), ms); }
/** Sesión guardada por una versión anterior a 1.6.1 (sin generación `epoch`): se adopta UNA vez si es del mismo dueño
 *  del equipo, para que la sincronización siga sin volver a iniciar sesión. Si no coincide con el dueño, la sesión queda
 *  vencida (se pide iniciar sesión; no se borra nada). */
async function adoptLegacySession() {
  const owner = await store.getSetting('deviceOwner', null), epoch = store.newId('sesion');
  await store.updateSession(cur => {
    if (!cur || cur.epoch || cur.sessionEnded) return null;
    const same = !!owner && !!cur.user?.id && ownerKey(owner) === ownerKey({id: cur.user.id, environment: cur.environment, endpoint: cur.endpoint});
    return same && (cur.token || cur.refreshToken) ? {...cur, epoch, legacyAdoptedAt: new Date().toISOString()} : {...cur, epoch, token: null, refreshToken: null, sessionExpired: true};
  }).catch(() => null);
  return config();
}
async function cycle() {
  let cfg = await config();
  if (!cfg) { emit({status: 'local'}); return {status: 'local'}; }
  if (!cfg.epoch && !cfg.sessionEnded) cfg = await adoptLegacySession();
  if (cfg.sessionEnded || !cfg.epoch) { emit({status: 'local'}); return {status: 'local'}; }   // sesión cerrada: no se envía nada
  if (state.paused) return {status: 'paused'};   // retirada en preparación: nada debe cambiar los datos evaluados
  if (cfg.sessionExpired) { emit({status: 'auth'}); return {status: 'auth', error: 'La sesión venció: volvé a iniciar sesión', code: 'AUTH'}; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { emit({status: 'offline'}); return {status: 'offline'}; }
  emit({status: 'running'});
  const report = {pushed: 0, blobs: 0, conflicts: 0, errors: 0, pulled: 0, downloaded: 0}, epoch = cfg.epoch;
  try {
    // Visitas guardadas con la instantánea antigua de una finca grande (el servidor las rechazaba por tamaño): se
    // compactan en sitio antes de enviar (mismo id, sin duplicados; la original queda archivada en el teléfono).
    report.repaired = (await repairOversizedVisits(store)).length;
    await push(cfg, report, epoch);
    await pull(cfg, report, epoch);
    await refreshQuota(epoch);
    if ((await config())?.epoch !== epoch) throw staleSession();
    await store.setSetting('lastSyncAt', new Date().toISOString()); await store.setSetting('lastSyncError', null);
    emit({status: 'done', report}); return {status: 'done', report};
  } catch (e) {
    if (e.code === 'STALE_SESSION') { emit({status: 'local'}); return {status: 'stale', code: e.code, report}; }   // respuesta tardía descartada
    if (e.code === 'STALE_TAB') { emit({status: 'error', error: e.message}); return {status: 'error', error: e.message, code: e.code, report}; }
    await store.setSetting('lastSyncError', {at: new Date().toISOString(), message: e.message, code: e.code || null});
    const status = e.code === 'AUTH' ? 'auth' : e.code === 'NETWORK' ? 'offline' : 'error';
    emit({status, error: e.message, report}); return {status, error: e.message, code: e.code, report};
  }
}
const backoff = attempts => Date.now() + Math.min(15 * 60000, 5000 * 2 ** Math.min(attempts, 8));
async function push(cfg, report, epoch) {
  const now = Date.now(), all = (await store.all('outbox')).filter(o => o.status !== 'conflicto' && (o.nextAt || 0) <= now).sort((a, b) => String(a.queuedAt).localeCompare(String(b.queuedAt)));
  const device = clientTag(await deviceId(), state.version), w = {fromSync: true, epoch}, downloads = new Map();
  for (let i = 0; i < all.length; i += BATCH) {
    const batch = [], blobOk = new Map();
    for (const o of all.slice(i, i + BATCH)) {
      const rec = await store.get(o.store, o.id); if (!rec) { await store.putMany([['syncState', {key: o.key, status: 'sincronizado', remoteRev: validRev(o.rev) ? o.rev : null, syncedAt: new Date().toISOString(), gone: true}]], w); await store.deleteOutboxIf(o.key, o.rev, {epoch}); continue; }
      // F4: retenida (nadie eligió subirla) o eliminada antes de haberse enviado: ni el archivo ni la ficha salen.
      const prior = await store.get('syncState', o.key);
      if (o.store === 'photos' && (isHeld(rec) || (rec.deletedAt && rec.cloudPolicy && !validRev(prior?.remoteRev)))) { await store.deleteOutboxIf(o.key, o.rev, {epoch}); continue; }
      // Foto: el archivo elegido (el original, en las anteriores a F4) se sube (y el Worker verifica su SHA-256) ANTES de los datos; si falla, el registro no avanza.
      // Solo se suben los bytes que la ficha declara como archivo remoto; sin archivo remoto por decisión, nada se sube.
      if (o.store === 'photos' && rec.blob && !isLocalOnly(rec)) {
        try { if (await uploadBlob(rec, epoch)) report.blobs++; if (localFileSha(rec) === remoteSha(rec)) blobOk.set(o.key, remoteSha(rec)); }   // `blob` confirma los bytes de ESTE teléfono: una copia no confirma al original
        catch (e) { if (e.code === 'STALE_SESSION') throw e; await markError(o, e, epoch); report.errors++; if (['AUTH', 'NETWORK'].includes(e.code)) throw e; continue; }
      }
      const s = prior; if (s?.download) downloads.set(o.key, s.download);
      // Registro que el servidor rechazaría por tamaño: no se envía (sin solicitud inútil) y queda con un motivo claro.
      const bytes = jsonBytes(meta(o.store, rec));
      if (bytes > RECORD_SAFE_BYTES) { await markError(o, fail(`Registro demasiado grande para el servidor (${Math.round(bytes / 1024)} KB; máximo 64 KB). Queda guardado en el teléfono.`, 'TOO_LARGE'), epoch); report.errors++; continue; }
      // El entorno del registro: el que ya tenía (recibido o enviado antes) o el de la sesión. El servidor rechaza otro.
      batch.push({store: o.store, id: o.id, rev: rec.rev ?? null, baseRev: s?.remoteRev ?? null, deleted: !!rec.deletedAt, data: {...meta(o.store, rec), env: rec.env || cfg.environment || undefined}});
    }
    if (!batch.length) continue;
    const r = await call('/v1/changes', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({deviceId: device, changes: batch})}, {epoch});
    const {results = []} = await r.json();
    for (const res of results) {
      const key = `${res.store}:${res.id}`, o = all.find(x => x.key === key), sent = batch.find(b => b.store === res.store && b.id === res.id);
      if (!o || !sent) continue;
      if (res.status === 'ok') {
        if (!validRev(res.remoteRev)) { await markError(o, fail('El servidor confirmó sin una revisión válida', 'HTTP'), epoch); report.errors++; continue; }
        // Solo se limpia la cola si nadie cambió el registro mientras viajaba (misma revisión). El original de una foto
        // queda confirmado solo si el servidor confirmó ESE SHA-256 en este envío.
        await store.putMany([['syncState', {key, status: 'sincronizado', remoteRev: res.remoteRev, syncedAt: new Date().toISOString(), blob: blobOk.get(key) || null, ...cloudMark(res.store, sent.data), ...(downloads.has(key) ? {download: downloads.get(key)} : {})}]], w);
        await store.deleteOutboxIf(key, sent.rev, {epoch});
        if (res.store === 'photos') await settleCopy(sent.id, sent.data, epoch);
        report.pushed++;
      } else if (res.status === 'conflict') {
        await store.putMany([['outbox', {...o, status: 'conflicto', remote: res.remote || null, remoteRev: res.remoteRev ?? null, error: 'Otra versión en el servidor'}]], w); report.conflicts++;
      } else {
        const msg = res.status === 'forbidden' ? 'Fuera de las asignaciones de este usuario (productor, finca o zona)' : res.message || 'Rechazado por el servidor';
        await markError(o, fail(msg, res.status), epoch); report.errors++;
      }
    }
  }
}
/* Cuota de originales en el servidor (6 GB aviso · 7 GB alerta · 8 GB bloqueo; topes mensuales de operaciones). Solo informativa:
   la aplica el servidor. Si no se puede consultar, la pantalla simplemente no la muestra. */
async function refreshQuota(epoch) {
  try { const r = await call('/v1/quota', {}, {epoch}); if (r.ok) state.quota = await r.json(); } catch (e) { if (['AUTH', 'NETWORK', 'STALE_SESSION'].includes(e.code)) throw e; state.quota = null; }
}
/** Archivo que el servidor confirmó para una foto. Se compara con la ficha para decir qué hay realmente en la nube. */
const cloudMark = (name, data) => name === 'photos' && remoteSha(data) ? {cloud: {sha: remoteSha(data), kind: cloudKind(data)}} : {};
/** Confirmado el envío: la copia temporal ya no hace falta (el original sigue intacto). Si mientras viajaba se canceló la subida,
 *  la ficha vuelve a decir la verdad: ese archivo está en la nube. */
async function settleCopy(id, data, epoch) {
  const c = await store.get('syncState', copyKey(id));
  if (c && (c.sha === remoteSha(data) || c.sha !== remoteSha(await store.get('photos', id)))) await store.dropCopy(copyKey(id), c.sha, {epoch});
  else if (c) await store.update('syncState', copyKey(id), cur => cur && {...cur, prev: fileGroup(data)}, {fromSync: true, epoch});   // se eligió otra mientras viajaba esta
  if (isHeld(await store.get('photos', id))) await adoptFile(id, data, epoch);
}
/** La nube ya tiene un archivo que la ficha local dice que no se subió: la ficha vuelve a decir la verdad y sus cambios se envían. */
const adoptFile = (id, data, epoch) => store.update('photos', id, cur => cur && remoteSha(data) ? isHeld(cur) ? {...cur, ...fileGroup(data)} : {...cur} : null, {epoch});
const quotaFail = e => e.status === 507 ? fail('Almacenamiento de fotos originales lleno (límite de 8 GB). La foto queda guardada en el teléfono; avisá a la administración.', 'QUOTA_BYTES')
  : e.status === 429 ? fail('Se alcanzó el tope mensual de operaciones del almacenamiento. La foto queda en el teléfono y se enviará cuando se renueve el cupo.', 'QUOTA_OPS')
  : e.status === 503 ? fail('El servidor no pudo verificar el almacenamiento de originales. Se reintentará más tarde.', 'QUOTA_UNVERIFIABLE') : e;
const QUOTA_CODES = ['QUOTA_BYTES', 'QUOTA_OPS'];
/** Sube el original si el servidor no lo tiene. Devuelve true si lo subió. */
async function uploadBlob(photo, epoch) {
  const sha = remoteSha(photo), saved = canUpload(photo) ? null : await store.get('syncState', copyKey(photo.id));
  const body = canUpload(photo) ? photo.blob : saved?.sha === sha ? saved.blob : null, size = (body || photo.blob).size;
  if (body && body !== photo.blob && size > MAX_COPY) throw fail('La copia supera los 2 MB: no se subió. Volvé a elegir qué subir.', 'TOO_LARGE');
  if (size > MAX_BLOB) throw fail(`Foto de ${(size / 1048576).toFixed(1)} MB: supera el máximo de 25 MB`, 'TOO_LARGE');
  const head = await call('/v1/blobs/' + sha, {method: 'HEAD'}, {epoch});
  if (!head.ok && !body) throw fail(photo.cloudPolicy && localFileSha(photo) !== sha ? 'La copia elegida ya no está en este teléfono. El original sigue intacto: volvé a elegir qué subir.' : 'Falta la copia de esta foto en la nube y este teléfono tiene otro archivo (el original). No se subió nada para no mezclarlos.', 'BLOB_MISMATCH');
  if (head.ok) return false;   // ya estaba (subida previa completa): idempotente
  let r; try { r = await call('/v1/blobs/' + sha, {method: 'PUT', headers: {'Content-Type': body === photo.blob ? photo.type || 'image/jpeg' : 'image/jpeg', 'X-Photo-Id': photo.id}, body}, {epoch}); } catch (e) { throw quotaFail(e); }
  const ack = await r.json().catch(() => ({}));
  if (ack.quota) state.quota = ack.quota;
  if (!r.ok || ack.sha256 !== sha) throw fail('El servidor no confirmó el archivo original', 'BLOB');
  return true;
}
async function markError(o, e, epoch) {
  const cur = await store.get('outbox', o.key); if (!cur) return;
  const attempts = (cur.attempts || 0) + 1;
  await store.putMany([['outbox', {...cur, status: 'error', attempts, nextAt: QUOTA_CODES.includes(e.code) ? Date.now() + 3600000 : backoff(attempts), error: e.message}]], {fromSync: true, epoch});
}
/* Marcador de reproducción documental (preparación mínima de F2, sin descargar documentos). Mientras la sincronización
   documental está deshabilitada, `pull` omite los cambios de «documents». El marcador registra, de forma durable,
   desde qué cursor habrá que volver a pedirlos. Si el historial omitido es desconocido (cursores avanzados antes de
   1.6.1), el marcador es 0: se reproducirá desde cero. El cursor general no se modifica ni se retrocede. */
async function markDocReplay({since, skipped, epoch}) {
  await store.update('settings', 'docReplay', cur => {
    const prev = cur?.value || null;
    if (prev && !skipped) return null;
    const from = prev ? Math.min(prev.from, since) : 0;   // sin marcador: historial desconocido (o inicio) → desde cero
    return {key: 'docReplay', value: {from, reason: prev ? prev.reason : since > 0 ? 'historial-desconocido' : 'inicio', skipped: (prev?.skipped || 0) + skipped, updatedAt: new Date().toISOString()}};
  }, {epoch});
}
async function pull(cfg, report, epoch) {
  let since = cfg.since || 0, more = true;
  const w = {fromSync: true, epoch};
  while (more) {
    const r = await call(`/v1/changes?since=${encodeURIComponent(since)}&limit=200`, {}, {epoch}), {changes = [], cursor = since, hasMore = false} = await r.json();
    await markDocReplay({since, skipped: changes.filter(c => c.store === 'documents').length, epoch});
    for (const c of changes) {
      if (!STORES.includes(c.store) || !c.data?.id) continue;
      if (!validRev(c.rev)) continue;                           // sin revisión válida no se confirma nada
      const key = `${c.store}:${c.id}`, [local, pending, prevState] = await Promise.all([store.get(c.store, c.id), store.get('outbox', key), store.get('syncState', key)]);
      if (pending) continue;                                    // hay un cambio local sin enviar: se resuelve al empujar
      if (local && (local.rev || 0) > c.rev) {                  // lo local es más nuevo
        // F4: el servidor recibió la foto pero la respuesta se perdió, y después aquí se canceló o se eliminó. Se anota lo que hay en la nube.
        if (c.store === 'photos' && local.cloudPolicy && remoteSha(c.data) && (isHeld(local) || !validRev(prevState?.remoteRev))) { await store.putMany([['syncState', {key, status: 'sincronizado', remoteRev: c.rev, syncedAt: new Date().toISOString(), blob: null, ...cloudMark('photos', c.data)}]], w); await adoptFile(c.id, c.data, epoch); }
        continue;
      }
      // La revisión local se alinea con la del servidor (que puede haberla aumentado al resolver un conflicto).
      const data = {...c.data, rev: Math.max(c.rev, c.data.rev || 0)};
      let value = c.store === 'visits' ? keepLocalVisit(data, local) : data, blob = null;
      if (c.store === 'photos') {
        value = keepLocalPhoto(data, local);                    // el archivo de este teléfono nunca se descarta
        blob = keepConfirmation(prevState, c.data);   // la confirmación del original no se hereda de otro SHA
      }
      // El aviso se anota ANTES: si la app se cierra entre las dos escrituras, no se pierde (solo cuentan los que están activos).
      if (lostDeletion(local, data)) await noteReactivated({key, store: c.store, id: c.id, deletedAt: local.deletedAt, deletedBy: local.deletedBy || '', reason: local.deleteReason || ''}, epoch);
      await store.putMany([[c.store, value], ['syncState', {key, status: 'sincronizado', remoteRev: c.rev, syncedAt: new Date().toISOString(), blob, ...cloudMark(c.store, c.data)}]], w);
      report.pulled++;
    }
    since = cursor; more = hasMore && changes.length > 0;
    await patchConfig({since}, epoch);   // el cursor avanza por página y solo con la misma sesión
  }
  await downloadOriginals(report, epoch);
}
/** Originales de fotos registradas en otro dispositivo (o tras reinstalar), por tandas, con control de espacio y SHA-256.
 *  UX05 F0: cada fallo queda anotado por foto (inexistente, sin permiso, dañado o temporal) con reintentos acotados
 *  (photo-file.js). Un fallo de UNA foto no detiene las demás; el cupo agotado o la falta de red detienen la tanda. */
async function downloadOriginals(report, epoch) {
  const states = new Map((await store.all('syncState')).map(s => [s.key, s.download]));
  const missing = (await store.all('photos')).filter(p => shouldDownload(p, states.get('photos:' + p.id), {epoch})).map(p => p.id);
  const keepStale = e => { if (e.code === 'STALE_SESSION' || e.code === 'STALE_TAB') throw e; return null; };
  const failed = async (p, outcome) => {
    report.unavailable = (report.unavailable || 0) + 1;
    await store.update('syncState', `photos:${p.id}`, cur => ({...(cur || {key: `photos:${p.id}`, status: 'desconocido', remoteRev: null}), download: downloadFailure(cur?.download, outcome, {sha: remoteSha(p), epoch})}), {fromSync: true, epoch}).catch(keepStale);
  };
  let inRow = 0;
  for (let i = 0; i < Math.min(missing.length, DOWNLOADS_PER_CYCLE); i++) {
    if (i % 20 === 0) { const est = await navigator.storage?.estimate?.().catch(() => null); if (est?.quota && est.usage / est.quota > 0.9) return; }
    emit({status: 'running', phase: 'originales', done: i, total: missing.length});
    const p = await store.get('photos', missing[i]), sha = remoteSha(p); if (!shouldDownload(p, null) || !sha) continue;
    let r;
    try { r = await call('/v1/blobs/' + sha, {}, {epoch}); }
    catch (e) {
      if (e.status === 429 || e.status === 503) return;         // sin cupo: se retoma otro día, sin gastar intentos
      if (e.code === 'FORBIDDEN') { await failed(p, 'sin-permiso'); continue; }
      if (e.code !== 'HTTP') throw e;                           // red o sesión: no dice nada de la foto
      await failed(p, 'temporal'); if (++inRow >= 5) return; continue;   // el servidor falla en general: se corta la tanda
    }
    if (!r.ok) { await failed(p, 'inexistente'); continue; }    // 404
    const blob = await r.blob();
    if (await sha256(blob) !== sha) { await failed(p, 'danado'); continue; }   // nunca se guarda un archivo que no coincide
    inRow = 0;
    const thumb = p.thumb || await thumbnail(blob).catch(() => null);
    // La descarga no es un cambio del técnico: no entra en la cola (fromSync) y se aplica solo si el registro no cambió.
    const saved = await store.update('photos', p.id, cur => { const next = withDownloaded(cur, blob, sha); return next && {...next, thumb: cur.thumb || thumb}; }, {fromSync: true, epoch}).catch(keepStale);   // nunca sobre un original
    // El servidor entregó esos bytes y coinciden con el SHA-256: el archivo remoto está confirmado.
    if (saved) await store.update('syncState', `photos:${p.id}`, cur => { if (!cur) return null; const {download, ...rest} = cur; return cur.status === 'sincronizado' ? {...rest, blob: sha} : download ? rest : null; }, {fromSync: true, epoch}).catch(keepStale);
    report.downloaded++;
  }
}
/** Recuperación manual: olvida los intentos fallidos (de una foto o de todas) y sincroniza ya. */
export async function retryDownloads(ids = null) {
  const want = ids && new Set(ids.map(id => 'photos:' + id));
  for (const s of await store.all('syncState')) if (s.download && (!want || want.has(s.key)))
    await store.update('syncState', s.key, cur => { if (!cur?.download) return null; const {download, ...rest} = cur; return rest; }, {fromSync: true});
  await state.running?.catch?.(() => {});
  return syncNow();
}
/** Disponibilidad del archivo de una foto en este teléfono (photo-file.js AVAILABILITY). */
export async function availabilityOf(photo) { return photoAvailability(photo, (await store.get('syncState', 'photos:' + photo.id))?.download || null); }

/* Reactivados por un equipo que no se enteró de la eliminación (1.14.1). Solo se AVISA: nada se vuelve a eliminar solo.
   La lista es de este equipo: no se envía ni modifica el registro. */
async function noteReactivated(item, epoch) {
  await store.update('settings', 'reactivated', cur => ({key: 'reactivated', value: [...(cur?.value || []).filter(x => x.key !== item.key), {...item, seenAt: new Date().toISOString()}].slice(-200)}), {epoch});
}
/** Los que siguen activos y nadie revisó todavía. */
export async function reactivated() {
  const out = []; for (const x of await store.getSetting('reactivated', [])) { const rec = await store.get(x.store, x.id); if (R.isLive(rec)) out.push({...x, rec}); }
  return out;
}
export const dismissReactivated = keys => store.update('settings', 'reactivated', cur => cur ? {key: 'reactivated', value: (cur.value || []).filter(x => !keys.includes(x.key))} : null);

/** Resolver un conflicto: conservar la versión del teléfono (se reenvía sobre la del servidor) o adoptar la del servidor.
 *  1.14.1: si una versión está eliminada y la otra no, los atajos no lo resuelven («DECISION»), y una combinación que no
 *  diga qué hacer con la eliminación la conserva: un registro eliminado solo vuelve si alguien lo elige expresamente. */
export async function resolveConflict(key, choice, picks = {}) {
  const o = await store.get('outbox', key); if (!o || o.status !== 'conflicto') return;
  const epoch = (await config())?.epoch ?? null;
  const here = await store.get(o.store, o.id), clash = deletionClash(here, o.remote);
  if (clash && choice !== 'merge') throw fail('Un equipo eliminó este registro y otro lo cambió: hay que decidir si queda eliminado o se recupera.', 'DECISION');
  if (clash && !['mine', 'theirs'].includes(picks.eliminado)) picks = {...picks, eliminado: R.isLive(here) ? 'theirs' : 'mine'};
  if (choice === 'merge' && o.remote) {
    // F2.1: se elige campo por campo. Lo que no queda pasa al historial del registro y el resultado se envía sobre la
    // revisión del servidor que se comparó.
    const local = await store.get(o.store, o.id); if (!local) return;
    const by = await store.getSetting('author', ''), rev = Math.max(local.rev || 0, o.remoteRev || 0) + 1;
    const joined = {...unflat(o.store, mergeServer(flat(o.store, local), flat(o.store, o.remote), EDITABLE[o.store], picks, {by})), rev}, merged = o.store === 'photos' ? mergeFile(joined, local, o.remote) : joined;
    const value = assertFits(o.store, o.store === 'photos' ? keepLocalPhoto(merged, local) : o.store === 'visits' ? keepLocalVisit(merged, local) : merged);
    await store.putMany([[o.store, value], ['syncState', {key, status: 'pendiente', remoteRev: o.remoteRev}], ['outbox', {...o, rev, deleted: !!value.deletedAt, status: 'pendiente', attempts: 0, nextAt: 0, error: null, remote: null, remoteRev: null}]], {fromSync: true, epoch});
  } else if (choice === 'mine') {
    // La versión del teléfono queda, pero el archivo de la nube nunca se cambia por uno de menor calidad.
    if (o.store === 'photos' && o.remote && cloudRank(o.remote) >= cloudRank(here)) await store.update('photos', o.id, cur => cur ? mergeLocalFile(mergeFile(cur, cur, o.remote), cur) : null, {fromSync: true, epoch});
    await store.putMany([['syncState', {key, status: 'pendiente', remoteRev: o.remoteRev}], ['outbox', {...o, status: 'pendiente', attempts: 0, nextAt: 0, error: null, remote: null}]], {fromSync: true, epoch});
  } else if (o.remote) {
    if (!validRev(o.remoteRev)) throw fail('La versión del servidor no tiene una revisión válida: sincronizá de nuevo.', 'HTTP');
    const local = await store.get(o.store, o.id);
    // La versión del servidor se adopta sin perder lo que solo existe en el teléfono: el archivo de la foto y la
    // instantánea original archivada de la visita (antes, esta última se perdía al resolver el conflicto).
    const value = o.store === 'photos' ? keepLocalPhoto(o.remote, local) : o.store === 'visits' ? keepLocalVisit(o.remote, local) : o.remote;
    await store.putMany([[o.store, value], ['syncState', {key, status: 'sincronizado', remoteRev: o.remoteRev, syncedAt: new Date().toISOString(), blob: null, ...cloudMark(o.store, o.remote)}]], {fromSync: true, epoch});
    await store.deleteOutboxIf(key, undefined, {epoch});
    if (o.store === 'photos') { const c = await store.get('syncState', copyKey(o.id)); if (c) await store.dropCopy(c.key, c.sha, {epoch}); }   // la copia elegida aquí ya no se usa
  }
  schedule(300);
}

/** Disparadores: arranque, conexión recuperada, regreso a la app, escrituras locales (diferidas) y cada minuto. */
export function initSync({version = null} = {}) {
  state.version = version;   // identifica la versión de este cliente en cada envío (formats.js clientTag)
  if (typeof window === 'undefined') return;
  addEventListener('online', () => schedule(500));
  addEventListener('offline', () => emit({status: 'offline'}));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(1500); });
  store.onLocalChange(ops => { if (ops.some(([s]) => STORES.includes(s) || s === 'outbox')) { emit({status: 'changed'}); void config().then(c => c && !c.sessionExpired && !c.sessionEnded && schedule(4000)); } });
  setInterval(() => { void config().then(c => c && !c.sessionExpired && !c.sessionEnded && schedule(0)); }, 60000);
  schedule(2500);
}
