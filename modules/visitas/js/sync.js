/* Sincronización offline-first de Visitas.
   - IndexedDB es el almacenamiento operativo: todo se guarda primero en el teléfono.
   - Cada escritura deja su entrada en la cola persistente («outbox») en la MISMA transacción (store.js).
   - Un registro pasa a «Sincronizado» solo cuando el servidor confirmó sus datos y, si es una foto, el archivo original
     (verificado por SHA-256). Nunca antes.
   - Operaciones idempotentes: ids globales (UUID) + revisión; reenviar lo mismo no duplica.
   - Conflictos: el servidor rechaza un cambio basado en una revisión que ya no es la vigente; se muestra y el técnico
     decide (conservar la suya o usar la del servidor). Nada se pisa en silencio.
   - Reintentos con espera creciente al recuperar conexión, al volver a la app y periódicamente.
   - Sin servidor autorizado configurado, el estado es «Guardado localmente»: no se simula sincronización.
   Protocolo HTTP (docs/VISITAS_SINCRONIZACION.md): POST /auth/login · POST /v1/changes · GET /v1/changes?since=
   · HEAD/PUT/GET /v1/blobs/{sha256}. Credenciales: token de sesión del técnico; ninguna clave administrativa en el cliente. */
import * as store from './store.js';
import {sha256} from './photos.js';

export const SYNC_LABEL = {local: 'Guardado localmente', pendiente: 'Pendiente de sincronizar', sincronizado: 'Sincronizado', conflicto: 'Conflicto', error: 'Error'};
const STORES = ['visits', 'findings', 'followups', 'photos'];
const BATCH = 50, MAX_BLOB = 25 * 1024 * 1024;
const state = {running: null, timer: null, listeners: new Set(), last: null};
export const onSync = fn => { state.listeners.add(fn); return () => state.listeners.delete(fn); };
const emit = info => { state.last = info; state.listeners.forEach(fn => { try { fn(info); } catch { /* aislado */ } }); };

/* ---------- Configuración y sesión (por técnico; el token vive solo en este dispositivo) ---------- */
export async function config() { return store.getSetting('sync', null); }
export async function deviceId() {
  let id = await store.getSetting('deviceId', null);
  if (!id) { id = store.newId('dispositivo'); await store.setSetting('deviceId', id); }
  return id;
}
export async function login(endpoint, username, password) {
  const base = String(endpoint || '').replace(/\/+$/, '');
  if (!/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(base)) throw Error('El servidor debe usar HTTPS (o ser local, solo para desarrollo).');
  const r = await fetch(base + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username, password})});
  if (!r.ok) throw Error(r.status === 401 ? 'Usuario o contraseña incorrectos' : `El servidor respondió ${r.status}`);
  const {token, user, expiresAt = null} = await r.json();
  await store.setSetting('sync', {endpoint: base, token, user, expiresAt, since: 0, configuredAt: new Date().toISOString()});
  await enqueueAll();   // la primera vez se envía todo lo que ya estaba en el teléfono
  schedule(500);
  return user;
}
export async function logout() { await store.setSetting('sync', null); emit({status: 'local'}); }

/** Encola todos los registros que no tienen estado remoto confirmado (registros previos a configurar la sincronización). */
export async function enqueueAll() {
  const [syncState, outbox] = await Promise.all([store.all('syncState'), store.all('outbox')]);
  const known = new Set([...syncState.filter(s => s.status === 'sincronizado').map(s => s.key), ...outbox.map(o => o.key)]), ops = [];
  for (const name of STORES) for (const r of await store.all(name)) if (!known.has(`${name}:${r.id}`))
    ops.push(['outbox', {key: `${name}:${r.id}`, store: name, id: r.id, rev: r.rev ?? null, deleted: !!r.deletedAt, blob: name === 'photos' && r.blob ? r.sha256 : null, queuedAt: new Date().toISOString(), attempts: 0, nextAt: 0, status: 'pendiente', error: null}]);
  if (ops.length) await store.putMany(ops, {fromSync: true});
  return ops.length;
}

/* ---------- Estado visible ---------- */
export async function statusOf(storeName, id) {
  const key = `${storeName}:${id}`, [o, s, cfg] = await Promise.all([store.get('outbox', key), store.get('syncState', key), config()]);
  if (!cfg) return 'local';
  if (o) return o.status === 'conflicto' ? 'conflicto' : o.status === 'error' ? 'error' : 'pendiente';
  return s?.status === 'sincronizado' ? 'sincronizado' : 'pendiente';
}
export async function summary() {
  const [outbox, syncState, cfg] = await Promise.all([store.all('outbox'), store.all('syncState'), config()]);
  const count = st => outbox.filter(o => o.status === st).length;
  return {configured: !!cfg, endpoint: cfg?.endpoint || null, user: cfg?.user || null, pending: count('pendiente'), errors: count('error'), conflicts: outbox.filter(o => o.status === 'conflicto'),
    synced: syncState.filter(s => s.status === 'sincronizado').length, lastSyncAt: (await store.getSetting('lastSyncAt', null)), lastError: (await store.getSetting('lastSyncError', null)), running: !!state.running};
}

/* ---------- Transporte HTTP ---------- */
async function call(cfg, path, init = {}) {
  let r;
  try { r = await fetch(cfg.endpoint + path, {...init, headers: {Authorization: 'Bearer ' + cfg.token, ...(init.headers || {})}}); }
  catch (e) { throw Object.assign(Error('Sin conexión con el servidor de sincronización'), {code: 'NETWORK'}); }
  if (r.status === 401) throw Object.assign(Error('La sesión venció o no es válida: volvé a iniciar sesión'), {code: 'AUTH'});
  if (r.status === 403) throw Object.assign(Error('Acceso no autorizado para este usuario'), {code: 'FORBIDDEN'});
  if (!r.ok && r.status !== 404) throw Object.assign(Error(`El servidor respondió ${r.status}`), {code: 'HTTP', status: r.status});
  return r;
}
const meta = (name, r) => { if (name !== 'photos') return r; const {blob, thumb, ...rest} = r; return rest; };

/* ---------- Ciclo de sincronización ---------- */
export function syncNow() { state.running ??= cycle().finally(() => { state.running = null; }); return state.running; }
export function schedule(ms = 4000) { clearTimeout(state.timer); state.timer = setTimeout(() => void syncNow(), ms); }
async function cycle() {
  const cfg = await config();
  if (!cfg) { emit({status: 'local'}); return {status: 'local'}; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { emit({status: 'offline'}); return {status: 'offline'}; }
  emit({status: 'running'});
  const report = {pushed: 0, blobs: 0, conflicts: 0, errors: 0, pulled: 0, downloaded: 0};
  try {
    await push(cfg, report);
    await pull(cfg, report);
    await store.setSetting('lastSyncAt', new Date().toISOString()); await store.setSetting('lastSyncError', null);
    emit({status: 'done', report}); return {status: 'done', report};
  } catch (e) {
    await store.setSetting('lastSyncError', {at: new Date().toISOString(), message: e.message, code: e.code || null});
    emit({status: 'error', error: e.message, report}); return {status: 'error', error: e.message, code: e.code, report};
  }
}
const backoff = attempts => Date.now() + Math.min(15 * 60000, 5000 * 2 ** Math.min(attempts, 8));
async function push(cfg, report) {
  const now = Date.now(), all = (await store.all('outbox')).filter(o => o.status !== 'conflicto' && (o.nextAt || 0) <= now).sort((a, b) => String(a.queuedAt).localeCompare(String(b.queuedAt)));
  const device = await deviceId();
  for (let i = 0; i < all.length; i += BATCH) {
    const batch = [], blobsFailed = new Set();
    for (const o of all.slice(i, i + BATCH)) {
      const rec = await store.get(o.store, o.id); if (!rec) { await store.putMany([['syncState', {key: o.key, status: 'sincronizado', remoteRev: o.rev, syncedAt: new Date().toISOString(), gone: true}]], {fromSync: true}); await deleteOutbox(o.key); continue; }
      // Foto: el original se sube (y se verifica) ANTES de los datos; si falla, el registro no se marca sincronizado.
      if (o.store === 'photos' && rec.blob) {
        try { await uploadBlob(cfg, rec); report.blobs++; }
        catch (e) { blobsFailed.add(o.key); await markError(o, e); report.errors++; if (['AUTH', 'NETWORK'].includes(e.code)) throw e; continue; }
      }
      const s = await store.get('syncState', o.key);
      batch.push({store: o.store, id: o.id, rev: rec.rev ?? null, baseRev: s?.remoteRev ?? null, deleted: !!rec.deletedAt, data: meta(o.store, rec)});
    }
    if (!batch.length) continue;
    const r = await call(cfg, '/v1/changes', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({deviceId: device, changes: batch})});
    const {results = []} = await r.json();
    for (const res of results) {
      const key = `${res.store}:${res.id}`, o = all.find(x => x.key === key), sent = batch.find(b => b.store === res.store && b.id === res.id);
      if (res.status === 'ok') {
        // Solo se limpia la cola si nadie cambió el registro mientras viajaba (misma revisión).
        const cur = await store.get('outbox', key);
        await store.putMany([['syncState', {key, status: 'sincronizado', remoteRev: res.remoteRev ?? sent.rev, syncedAt: new Date().toISOString(), blob: sent.data?.sha256 || null}]], {fromSync: true});
        if (cur && cur.rev === sent.rev) await deleteOutbox(key);
        report.pushed++;
      } else if (res.status === 'conflict') {
        await store.putMany([['outbox', {...o, status: 'conflicto', remote: res.remote || null, remoteRev: res.remoteRev ?? null, error: 'Otra versión en el servidor'}]], {fromSync: true}); report.conflicts++;
      } else { await markError(o, Object.assign(Error(res.message || 'Rechazado por el servidor'), {code: res.status})); report.errors++; }
    }
  }
}
async function uploadBlob(cfg, photo) {
  if (photo.size > MAX_BLOB) throw Object.assign(Error(`Foto de ${(photo.size / 1048576).toFixed(1)} MB: supera el máximo de 25 MB`), {code: 'TOO_LARGE'});
  const head = await call(cfg, '/v1/blobs/' + photo.sha256, {method: 'HEAD'});
  if (head.ok) return;   // ya estaba (subida previa completa): idempotente
  const r = await call(cfg, '/v1/blobs/' + photo.sha256, {method: 'PUT', headers: {'Content-Type': photo.type || 'application/octet-stream', 'X-Photo-Id': photo.id}, body: photo.blob});
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.sha256 !== photo.sha256) throw Object.assign(Error('El servidor no confirmó el archivo original'), {code: 'BLOB'});
}
async function markError(o, e) {
  const attempts = (o.attempts || 0) + 1;
  await store.putMany([['outbox', {...o, status: 'error', attempts, nextAt: backoff(attempts), error: e.message}]], {fromSync: true});
}
async function deleteOutbox(key) {
  const db = await store.openStore();
  await new Promise((ok, ko) => { const t = db.transaction('outbox', 'readwrite'); t.objectStore('outbox').delete(key); t.oncomplete = ok; t.onerror = () => ko(t.error); });
}
async function pull(cfg, report) {
  let since = cfg.since || 0, more = true;
  while (more) {
    const r = await call(cfg, `/v1/changes?since=${encodeURIComponent(since)}&limit=200`), {changes = [], cursor = since, hasMore = false} = await r.json();
    for (const c of changes) {
      if (!STORES.includes(c.store) || !c.data?.id) continue;
      const key = `${c.store}:${c.id}`, [local, pending] = await Promise.all([store.get(c.store, c.id), store.get('outbox', key)]);
      if (pending) continue;                                    // hay un cambio local sin enviar: se resuelve al empujar
      if (local && (local.rev || 0) > (c.rev || 0)) continue;   // lo local es más nuevo
      const value = c.store === 'photos' && local?.blob && local.sha256 === c.data.sha256 ? {...c.data, blob: local.blob, thumb: local.thumb} : c.data;
      await store.putMany([[c.store, value], ['syncState', {key, status: 'sincronizado', remoteRev: c.rev, syncedAt: new Date().toISOString()}]], {fromSync: true});
      report.pulled++;
    }
    since = cursor; more = hasMore && changes.length > 0;
  }
  await store.setSetting('sync', {...cfg, since});
  // Originales de fotos recibidas de otro dispositivo (con control de espacio).
  const est = await navigator.storage?.estimate?.().catch(() => null), full = est?.quota ? est.usage / est.quota > 0.9 : false;
  if (full) return;
  for (const p of (await store.all('photos')).filter(p => !p.blob && p.sha256 && !p.unavailable).slice(0, 20)) {
    const r = await call(cfg, '/v1/blobs/' + p.sha256); if (!r.ok) continue;
    const blob = await r.blob();
    if (await sha256(blob) !== p.sha256) continue;              // nunca se guarda un archivo que no coincide
    const cur = await store.get('photos', p.id);
    if (cur && !cur.blob) await store.putMany([['photos', {...cur, blob, backupState: cur.backupState || 'local'}]], {fromSync: true});   // la descarga no es un cambio del técnico
    report.downloaded++;
  }
}

/** Resolver un conflicto: conservar la versión del teléfono (se reenvía sobre la del servidor) o adoptar la del servidor. */
export async function resolveConflict(key, choice) {
  const o = await store.get('outbox', key); if (!o || o.status !== 'conflicto') return;
  if (choice === 'mine') {
    await store.putMany([['syncState', {key, status: 'pendiente', remoteRev: o.remoteRev}], ['outbox', {...o, status: 'pendiente', attempts: 0, nextAt: 0, error: null, remote: null}]], {fromSync: true});
  } else if (o.remote) {
    const local = await store.get(o.store, o.id);
    const value = o.store === 'photos' && local?.blob && local.sha256 === o.remote.sha256 ? {...o.remote, blob: local.blob, thumb: local.thumb} : o.remote;
    await store.putMany([[o.store, value], ['syncState', {key, status: 'sincronizado', remoteRev: o.remoteRev, syncedAt: new Date().toISOString()}]], {fromSync: true});
    await deleteOutbox(key);
  }
  schedule(300);
}

/** Disparadores: arranque, conexión recuperada, regreso a la app, escrituras locales (diferidas) y cada minuto. */
export function initSync() {
  if (typeof window === 'undefined') return;
  addEventListener('online', () => schedule(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(1500); });
  store.onLocalChange(ops => { if (ops.some(([s]) => STORES.includes(s))) void config().then(c => c && schedule(4000)); });
  setInterval(() => { void config().then(c => c && schedule(0)); }, 60000);
  schedule(2500);
}
