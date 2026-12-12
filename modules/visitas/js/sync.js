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
   - Un dispositivo pertenece a un técnico a la vez: cerrar sesión borra sus datos locales SOLO cuando el servidor ya
     confirmó todo; otro usuario no puede entrar mientras queden datos del anterior.
   - Entorno: cada registro enviado lleva `env` (desarrollo / pruebas / produccion); el servidor rechaza los de otro entorno.
   Protocolo HTTP (infra/visitas/worker, docs/VISITAS_SINCRONIZACION.md): POST /auth/login · POST /auth/refresh ·
   POST /auth/logout · POST /v1/changes · GET /v1/changes?since= · HEAD/PUT/GET /v1/blobs/{sha256}. */
import * as store from './store.js';
import {sha256, thumbnail} from './photos.js';

export const SYNC_LABEL = {local: 'Guardado localmente', pendiente: 'Pendiente de sincronizar', sincronizado: 'Sincronizado', conflicto: 'Conflicto', error: 'Error'};
export const ENV_LABEL = {desarrollo: 'Desarrollo', pruebas: 'Pruebas', produccion: 'Producción'};
const STORES = ['visits', 'findings', 'followups', 'photos'];
const BATCH = 50, MAX_BLOB = 25 * 1024 * 1024, DOWNLOADS_PER_CYCLE = 300;
const state = {running: null, timer: null, listeners: new Set(), last: null, refreshing: null, quota: null};
export const onSync = fn => { state.listeners.add(fn); return () => state.listeners.delete(fn); };
const emit = info => { state.last = info; state.listeners.forEach(fn => { try { fn(info); } catch { /* aislado */ } }); };
export const lastEvent = () => state.last;
const fail = (message, code, extra = {}) => Object.assign(Error(message), {code, ...extra});

/* ---------- Configuración y sesión (por técnico; los tokens viven solo en este dispositivo) ---------- */
export async function config() { return store.getSetting('sync', null); }
async function patchConfig(patch) { const c = await config(); if (!c) throw fail('Sin sesión', 'LOCAL'); const next = {...c, ...patch}; await store.setSetting('sync', next); return next; }
export async function deviceId() {
  let id = await store.getSetting('deviceId', null);
  if (!id) { id = store.newId('dispositivo'); await store.setSetting('deviceId', id); }
  return id;
}
export const lastEndpoint = () => store.getSetting('syncEndpoint', '');
const cleanUser = u => ({id: u?.id || null, name: u?.name || u?.username || '', role: u?.role || null, assignments: Array.isArray(u?.assignments) ? u.assignments : []});
/** ¿Hay datos del técnico en el teléfono? (registros, fotos, respaldos o cambios en cola) */
export async function localDataCount() {
  const n = await Promise.all([...STORES, 'backups', 'outbox'].map(s => store.all(s).then(x => x.length)));
  return n.reduce((a, b) => a + b, 0);
}

/**
 * Inicia sesión. Devuelve {user, adopted}: `adopted` es la cantidad de registros guardados localmente antes de la
 * primera sesión, que pasan a sincronizarse a nombre de este usuario. Si el teléfono conserva datos de OTRO usuario
 * (o de otro entorno), se rechaza: primero esa persona debe sincronizar y cerrar sesión.
 */
export async function login(endpoint, username, password) {
  const base = String(endpoint || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[^/\s]+|^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) throw fail('El servidor debe usar HTTPS (o ser local, solo para desarrollo).', 'CONFIG');
  let r;
  try { r = await fetch(base + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username, password})}); }
  catch { throw fail('Sin conexión con el servidor de sincronización', 'NETWORK'); }
  if (!r.ok) throw fail(r.status === 401 ? 'Usuario o contraseña incorrectos' : r.status === 403 ? 'El usuario no tiene un perfil activo en Visitas' : `El servidor respondió ${r.status}`, r.status === 401 || r.status === 403 ? 'AUTH' : 'HTTP');
  const s = await r.json(), user = cleanUser(s.user), environment = s.environment || s.user?.environment || null;
  if (!s.token || !user.id) throw fail('Respuesta de inicio de sesión incompleta', 'HTTP');
  const owner = await store.getSetting('deviceOwner', null), prev = await config();
  if (owner && (owner.id !== user.id || owner.environment !== environment || owner.endpoint !== base) && await localDataCount()) {
    void fetch(base + '/auth/logout', {method: 'POST', headers: {Authorization: 'Bearer ' + s.token}}).catch(() => {});   // la sesión recién abierta no se usa
    throw fail(`Este teléfono conserva datos de ${owner.name || 'otro usuario'}${owner.environment ? ` (${ENV_LABEL[owner.environment] || owner.environment})` : ''}. Esa persona debe sincronizar y cerrar sesión antes de que entre otro usuario.`, 'OTHER_OWNER');
  }
  const same = prev && prev.user?.id === user.id && prev.endpoint === base && prev.environment === environment;
  const adopted = owner ? 0 : await localDataCount();
  await store.setSetting('sync', {endpoint: base, token: s.token, refreshToken: s.refreshToken || null, expiresAt: s.expiresAt || null, user, environment,
    since: same ? prev.since || 0 : 0, sessionExpired: false, configuredAt: same ? prev.configuredAt : new Date().toISOString()});
  await store.setSetting('deviceOwner', {id: user.id, name: user.name, environment, endpoint: base, since: owner?.id === user.id ? owner.since : new Date().toISOString()});
  await store.setSetting('syncEndpoint', base);
  await enqueueAll();   // la primera vez se envía todo lo que ya estaba en el teléfono
  emit({status: 'session'}); schedule(300);
  return {user, adopted};
}

/**
 * Cierra la sesión y borra del teléfono los datos del técnico. Solo procede si el servidor ya confirmó TODO (cola
 * vacía) y no hay formularios sin guardar; si no, lanza `PENDING` con los conteos y no cambia nada.
 */
export async function logout() {
  await state.running?.catch?.(() => {});
  const [outbox, drafts, cfg] = [await store.all('outbox'), store.listPending(), await config()];
  if (outbox.length || drafts.length) {
    const photos = outbox.filter(o => o.store === 'photos').length;
    throw fail(`No se puede cerrar la sesión todavía: ${outbox.length - photos} registro${outbox.length - photos === 1 ? '' : 's'} y ${photos} foto${photos === 1 ? '' : 's'} sin confirmar por el servidor${drafts.length ? ` y ${drafts.length} formulario${drafts.length === 1 ? '' : 's'} sin guardar` : ''}. Sincronizá o exportá un respaldo ZIP.`,
      'PENDING', {records: outbox.length - photos, photos, drafts: drafts.length});
  }
  if (cfg?.token) { try { await fetch(cfg.endpoint + '/auth/logout', {method: 'POST', headers: {Authorization: 'Bearer ' + cfg.token}}); } catch { /* sin conexión: el token vence solo */ } }
  await store.wipePersonalData();
  clearTimeout(state.timer);
  emit({status: 'local'});
}

/* Renovación de la sesión con el token rotativo. Una sola a la vez; si otra pestaña ya la renovó, se usa esa. */
async function refreshSession(cfg) {
  state.refreshing ??= (async () => {
    if (!cfg.refreshToken) throw await expire();
    let r;
    try { r = await fetch(cfg.endpoint + '/auth/refresh', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({refreshToken: cfg.refreshToken})}); }
    catch { throw fail('Sin conexión con el servidor de sincronización', 'NETWORK'); }
    if (!r.ok) {
      const now = await config();
      if (now?.refreshToken && now.refreshToken !== cfg.refreshToken && !now.sessionExpired) return now;   // otra pestaña renovó primero
      throw await expire();
    }
    const s = await r.json();
    if (s.user?.id && s.user.id !== cfg.user?.id) throw await expire();
    return patchConfig({token: s.token, refreshToken: s.refreshToken || null, expiresAt: s.expiresAt || null, sessionExpired: false, ...(s.user ? {user: cleanUser(s.user)} : {})});
  })().finally(() => { state.refreshing = null; });
  return state.refreshing;
}
async function expire() {
  await patchConfig({token: null, refreshToken: null, sessionExpired: true}).catch(() => {});
  return fail('La sesión venció: volvé a iniciar sesión. Los registros siguen guardados en el teléfono.', 'AUTH');
}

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
  const [outbox, syncState, cfg, photos] = await Promise.all([store.all('outbox'), store.all('syncState'), config(), store.all('photos')]);
  const open = outbox.filter(o => o.status !== 'conflicto');
  return {configured: !!cfg, endpoint: cfg?.endpoint || null, user: cfg?.user || null, environment: cfg?.environment || null, sessionExpired: !!cfg?.sessionExpired,
    pending: open.filter(o => o.status === 'pendiente').length, errors: open.filter(o => o.status === 'error').length, conflicts: outbox.filter(o => o.status === 'conflicto'),
    pendingRecords: open.filter(o => o.store !== 'photos').length, pendingPhotos: open.filter(o => o.store === 'photos').length,
    missingOriginals: photos.filter(p => !p.blob && p.sha256 && !p.unavailable).length, errorSamples: open.filter(o => o.status === 'error').slice(0, 3).map(o => ({key: o.key, error: o.error})),
    synced: syncState.filter(s => s.status === 'sincronizado').length, lastSyncAt: (await store.getSetting('lastSyncAt', null)), lastError: (await store.getSetting('lastSyncError', null)),
    quota: cfg ? state.quota : null, running: !!state.running, online: typeof navigator === 'undefined' || navigator.onLine !== false};
}

/* ---------- Transporte HTTP (con renovación automática de la sesión) ---------- */
async function call(path, init = {}, retried = false) {
  let cfg = await config();
  if (!cfg) throw fail('Sin sesión', 'LOCAL');
  if (cfg.sessionExpired || !cfg.token) throw fail('La sesión venció: volvé a iniciar sesión. Los registros siguen guardados en el teléfono.', 'AUTH');
  if (cfg.expiresAt && Date.parse(cfg.expiresAt) - Date.now() < 60000 && cfg.refreshToken) cfg = await refreshSession(cfg);
  let r;
  try { r = await fetch(cfg.endpoint + path, {...init, headers: {Authorization: 'Bearer ' + cfg.token, ...(init.headers || {})}}); }
  catch { throw fail('Sin conexión con el servidor de sincronización', 'NETWORK'); }
  if (r.status === 401 && !retried) { await refreshSession(cfg); return call(path, init, true); }
  if (r.status === 401) throw await expire();
  if (r.status === 403) throw fail('Acceso no autorizado para este usuario', 'FORBIDDEN');
  if (!r.ok && r.status !== 404) throw fail(`El servidor respondió ${r.status}`, 'HTTP', {status: r.status});
  return r;
}
const meta = (name, r) => { if (name !== 'photos') return r; const {blob, thumb, ...rest} = r; return rest; };

/* ---------- Ciclo de sincronización ---------- */
export function syncNow() { state.running ??= cycle().finally(() => { state.running = null; }); return state.running; }
export function schedule(ms = 4000) { clearTimeout(state.timer); state.timer = setTimeout(() => void syncNow(), ms); }
async function cycle() {
  const cfg = await config();
  if (!cfg) { emit({status: 'local'}); return {status: 'local'}; }
  if (cfg.sessionExpired) { emit({status: 'auth'}); return {status: 'auth', error: 'La sesión venció: volvé a iniciar sesión', code: 'AUTH'}; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { emit({status: 'offline'}); return {status: 'offline'}; }
  emit({status: 'running'});
  const report = {pushed: 0, blobs: 0, conflicts: 0, errors: 0, pulled: 0, downloaded: 0};
  try {
    await push(cfg, report);
    await pull(cfg, report);
    await refreshQuota();
    await store.setSetting('lastSyncAt', new Date().toISOString()); await store.setSetting('lastSyncError', null);
    emit({status: 'done', report}); return {status: 'done', report};
  } catch (e) {
    await store.setSetting('lastSyncError', {at: new Date().toISOString(), message: e.message, code: e.code || null});
    const status = e.code === 'AUTH' ? 'auth' : e.code === 'NETWORK' ? 'offline' : 'error';
    emit({status, error: e.message, report}); return {status, error: e.message, code: e.code, report};
  }
}
const backoff = attempts => Date.now() + Math.min(15 * 60000, 5000 * 2 ** Math.min(attempts, 8));
async function push(cfg, report) {
  const now = Date.now(), all = (await store.all('outbox')).filter(o => o.status !== 'conflicto' && (o.nextAt || 0) <= now).sort((a, b) => String(a.queuedAt).localeCompare(String(b.queuedAt)));
  const device = await deviceId();
  for (let i = 0; i < all.length; i += BATCH) {
    const batch = [];
    for (const o of all.slice(i, i + BATCH)) {
      const rec = await store.get(o.store, o.id); if (!rec) { await store.putMany([['syncState', {key: o.key, status: 'sincronizado', remoteRev: o.rev, syncedAt: new Date().toISOString(), gone: true}]], {fromSync: true}); await deleteOutbox(o.key, o.rev); continue; }
      // Foto: el original se sube (y el Worker verifica su SHA-256) ANTES de los datos; si falla, el registro no avanza.
      if (o.store === 'photos' && rec.blob) {
        try { if (await uploadBlob(rec)) report.blobs++; }
        catch (e) { await markError(o, e); report.errors++; if (['AUTH', 'NETWORK'].includes(e.code)) throw e; continue; }
      }
      const s = await store.get('syncState', o.key);
      // El entorno del registro: el que ya tenía (recibido o enviado antes) o el de la sesión. El servidor rechaza otro.
      batch.push({store: o.store, id: o.id, rev: rec.rev ?? null, baseRev: s?.remoteRev ?? null, deleted: !!rec.deletedAt, data: {...meta(o.store, rec), env: rec.env || cfg.environment || undefined}});
    }
    if (!batch.length) continue;
    const r = await call('/v1/changes', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({deviceId: device, changes: batch})});
    const {results = []} = await r.json();
    for (const res of results) {
      const key = `${res.store}:${res.id}`, o = all.find(x => x.key === key), sent = batch.find(b => b.store === res.store && b.id === res.id);
      if (!o || !sent) continue;
      if (res.status === 'ok') {
        // Solo se limpia la cola si nadie cambió el registro mientras viajaba (misma revisión).
        await store.putMany([['syncState', {key, status: 'sincronizado', remoteRev: res.remoteRev ?? sent.rev, syncedAt: new Date().toISOString(), blob: sent.data?.sha256 || null}]], {fromSync: true});
        await deleteOutbox(key, sent.rev);
        report.pushed++;
      } else if (res.status === 'conflict') {
        await store.putMany([['outbox', {...o, status: 'conflicto', remote: res.remote || null, remoteRev: res.remoteRev ?? null, error: 'Otra versión en el servidor'}]], {fromSync: true}); report.conflicts++;
      } else {
        const msg = res.status === 'forbidden' ? 'Fuera de las asignaciones de este usuario (productor, finca o zona)' : res.message || 'Rechazado por el servidor';
        await markError(o, fail(msg, res.status)); report.errors++;
      }
    }
  }
}
/* Cuota de originales en el servidor (6 GB aviso · 7 GB alerta · 8 GB bloqueo; topes mensuales de operaciones). Solo informativa:
   la aplica el servidor. Si no se puede consultar, la pantalla simplemente no la muestra. */
async function refreshQuota() {
  try { const r = await call('/v1/quota'); if (r.ok) state.quota = await r.json(); } catch (e) { if (['AUTH', 'NETWORK'].includes(e.code)) throw e; state.quota = null; }
}
const quotaFail = e => e.status === 507 ? fail('Almacenamiento de fotos originales lleno (límite de 8 GB). La foto queda guardada en el teléfono; avisá a la administración.', 'QUOTA_BYTES')
  : e.status === 429 ? fail('Se alcanzó el tope mensual de operaciones del almacenamiento. La foto queda en el teléfono y se enviará cuando se renueve el cupo.', 'QUOTA_OPS')
  : e.status === 503 ? fail('El servidor no pudo verificar el almacenamiento de originales. Se reintentará más tarde.', 'QUOTA_UNVERIFIABLE') : e;
const QUOTA_CODES = ['QUOTA_BYTES', 'QUOTA_OPS'];
/** Sube el original si el servidor no lo tiene. Devuelve true si lo subió. */
async function uploadBlob(photo) {
  if (photo.size > MAX_BLOB) throw fail(`Foto de ${(photo.size / 1048576).toFixed(1)} MB: supera el máximo de 25 MB`, 'TOO_LARGE');
  const head = await call('/v1/blobs/' + photo.sha256, {method: 'HEAD'});
  if (head.ok) return false;   // ya estaba (subida previa completa): idempotente
  let r; try { r = await call('/v1/blobs/' + photo.sha256, {method: 'PUT', headers: {'Content-Type': photo.type || 'image/jpeg', 'X-Photo-Id': photo.id}, body: photo.blob}); } catch (e) { throw quotaFail(e); }
  const body = await r.json().catch(() => ({}));
  if (body.quota) state.quota = body.quota;
  if (!r.ok || body.sha256 !== photo.sha256) throw fail('El servidor no confirmó el archivo original', 'BLOB');
  return true;
}
async function markError(o, e) {
  const cur = await store.get('outbox', o.key); if (!cur) return;
  const attempts = (cur.attempts || 0) + 1;
  await store.putMany([['outbox', {...cur, status: 'error', attempts, nextAt: QUOTA_CODES.includes(e.code) ? Date.now() + 3600000 : backoff(attempts), error: e.message}]], {fromSync: true});
}
/** Quita la entrada de la cola solo si sigue correspondiendo a la revisión confirmada (atómico frente a escrituras nuevas). */
async function deleteOutbox(key, rev) {
  const db = await store.openStore();
  await new Promise((ok, ko) => {
    const t = db.transaction('outbox', 'readwrite'), os = t.objectStore('outbox'), g = os.get(key);
    g.onsuccess = () => { if (g.result && (rev === undefined || g.result.rev === rev)) os.delete(key); };
    t.oncomplete = ok; t.onerror = () => ko(t.error);
  });
}
async function pull(cfg, report) {
  let since = cfg.since || 0, more = true;
  while (more) {
    const r = await call(`/v1/changes?since=${encodeURIComponent(since)}&limit=200`), {changes = [], cursor = since, hasMore = false} = await r.json();
    for (const c of changes) {
      if (!STORES.includes(c.store) || !c.data?.id) continue;
      const key = `${c.store}:${c.id}`, [local, pending] = await Promise.all([store.get(c.store, c.id), store.get('outbox', key)]);
      if (pending) continue;                                    // hay un cambio local sin enviar: se resuelve al empujar
      if (local && (local.rev || 0) > (c.rev || 0)) continue;   // lo local es más nuevo
      // La revisión local se alinea con la del servidor (que puede haberla aumentado al resolver un conflicto).
      const data = {...c.data, rev: Math.max(c.rev || 0, c.data.rev || 0)};
      const value = c.store === 'photos' && local?.blob && local.sha256 === c.data.sha256 ? {...data, blob: local.blob, thumb: local.thumb} : data;
      await store.putMany([[c.store, value], ['syncState', {key, status: 'sincronizado', remoteRev: c.rev, syncedAt: new Date().toISOString()}]], {fromSync: true});
      report.pulled++;
    }
    since = cursor; more = hasMore && changes.length > 0;
    await patchConfig({since});   // el cursor avanza por página: una interrupción no repite ni pierde cambios
  }
  await downloadOriginals(report);
}
/** Originales de fotos registradas en otro dispositivo (o tras reinstalar), por tandas, con control de espacio y SHA-256. */
async function downloadOriginals(report) {
  const missing = (await store.all('photos')).filter(p => !p.blob && p.sha256 && !p.unavailable).map(p => p.id);
  for (let i = 0; i < Math.min(missing.length, DOWNLOADS_PER_CYCLE); i++) {
    if (i % 20 === 0) { const est = await navigator.storage?.estimate?.().catch(() => null); if (est?.quota && est.usage / est.quota > 0.9) return; }
    emit({status: 'running', phase: 'originales', done: i, total: missing.length});
    const p = await store.get('photos', missing[i]); if (!p || p.blob) continue;
    let r; try { r = await call('/v1/blobs/' + p.sha256); } catch (e) { if (e.status === 429 || e.status === 503) return; throw e; }   // sin cupo: se retoma otro día
    if (!r.ok) continue;
    const blob = await r.blob();
    if (await sha256(blob) !== p.sha256) continue;              // nunca se guarda un archivo que no coincide
    const thumb = p.thumb || await thumbnail(blob).catch(() => null);
    // La descarga no es un cambio del técnico: no entra en la cola (fromSync) y se aplica solo si el registro no cambió.
    await store.update('photos', p.id, cur => cur && !cur.blob && cur.sha256 === p.sha256 ? {...cur, blob, thumb: cur.thumb || thumb} : null, {fromSync: true}).catch(() => {});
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
  addEventListener('offline', () => emit({status: 'offline'}));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(1500); });
  store.onLocalChange(ops => { if (ops.some(([s]) => STORES.includes(s) || s === 'outbox')) { emit({status: 'changed'}); void config().then(c => c && !c.sessionExpired && schedule(4000)); } });
  setInterval(() => { void config().then(c => c && !c.sessionExpired && schedule(0)); }, 60000);
  schedule(2500);
}
