/* Almacenamiento propio de Visitas de Campo: IndexedDB «casur-visitas».
   - No abre ni escribe ninguna otra base. Nada se borra automáticamente (los borrados son lógicos y reversibles).
   - Las escrituras son transacciones completas y se serializan: un error se propaga, nunca se ignora.
   - Cada registro lleva `rev`; una escritura con una revisión vieja se rechaza (otra pestaña cambió el registro).
   - Los cambios se anuncian a otras pestañas por BroadcastChannel. */
export const DB_NAME = 'casur-visitas';
export const DB_VERSION = 5;
/* v3: hallazgos, fotos y seguimientos tienen identidad y contexto propios (productor, suerte, instantánea agronómica);
   `visitId` es opcional. Los índices nuevos se agregan a los almacenes existentes sin recrearlos.
   v4: almacén «documents» (soportes documentales). Solo se agrega: los datos existentes no se tocan.
   v5 (1.6 F0): documentos con procedencia (`ownerKey`, `ownerHint`, `review`), comprobaciones locales y el índice
   `ownerKey`. Solo AGREGA campos: ningún documento, copia, foto ni registro se borra o se reescribe en su contenido.
   Los documentos históricos NO se atribuyen al dueño actual: quedan «en revisión» con el dueño probable como pista.
   La carpeta elegida antes de 1.6 (`docFolder`) no se reutiliza sola: queda como carpeta anterior por revincular. */
import {ownerKey, evaluateRemoval, stamp, authProblem, isGuardedSetting} from './protection.js';
import {isHeld} from './photo-file.js';
const STORES = {
  visits: {keyPath: 'id', indexes: [['updatedAt', 'updatedAt'], ['producerCode', 'producer.code'], ['status', 'status']]},
  findings: {keyPath: 'id', indexes: [['visitId', 'visitId'], ['producerCode', 'producerCode'], ['observedAt', 'observedAt'], ['lotKey', 'lotKey']]},
  followups: {keyPath: 'id', indexes: [['visitId', 'visitId'], ['state', 'state'], ['kind', 'kind'], ['findingId', 'findingId'], ['producerCode', 'producerCode']]},
  photos: {keyPath: 'id', indexes: [['visitId', 'visitId'], ['backupState', 'backupState'], ['findingId', 'findingId'], ['producerCode', 'producerCode']]},
  backups: {keyPath: 'id', indexes: [['createdAt', 'createdAt']]},
  documents: {keyPath: 'id', indexes: [['recordId', 'recordId'], ['producerCode', 'producerCode'], ['ownerKey', 'ownerKey']]},
  settings: {keyPath: 'key'},
  // Sincronización (offline-first): cola persistente de cambios y estado remoto confirmado de cada registro.
  outbox: {keyPath: 'key', indexes: [['status', 'status'], ['store', 'store']]},
  syncState: {keyPath: 'key'},
};
/** Almacenes cuyos cambios se sincronizan. Cada escritura deja su entrada en la cola en la MISMA transacción. */
export const SYNC_STORES = new Set(['visits', 'findings', 'followups', 'photos']);
/** ¿Este cambio debe entrar en la cola? Una foto que nadie eligió subir (F4) se guarda sin encolarse. */
const queues = (store, value) => SYNC_STORES.has(store) && !(store === 'photos' && isHeld(value));
const outboxEntry = (store, value) => ({key: `${store}:${value.id}`, store, id: value.id, rev: value.rev ?? null, deleted: !!value.deletedAt,
  blob: store === 'photos' && value.blob ? value.sha256 : null, queuedAt: new Date().toISOString(), attempts: 0, nextAt: 0, status: 'pendiente', error: null});

/** Migración v1 → v2 de un registro de visita (VC01): los hallazgos embebidos pasan a su propio almacén y la
 *  evaluación general queda como sección opcional. Pura: también se usa al restaurar respaldos de VC01. */
export function migrateVisitV1(v) {
  if (!v || (v.schema ?? 1) >= 2) return {visit: v, findings: []};
  const findings = (v.findings || []).map(f => ({id: f.id, schema: 2, visitId: v.id, producerCode: v.producer?.code ?? null, lotKey: f.lotKey || null,
    category: categoryFromV1(f.category), observedAt: v.startedAt, createdAt: v.createdAt, updatedAt: v.updatedAt, rev: 1, observation: f.text || '',
    severity: f.severity ? {value: f.severity, source: 'tecnico'} : null, details: {}, gps: null, status: 'abierto', history: [], migratedFrom: 1}));
  const {findings: _drop, fields = {}, observations = '', lots: _lots, ...rest} = v;
  const lotKeys = (v.lots || []).map(l => l.key), lotSources = Object.fromEntries((v.lots || []).map(l => [l.key, l.selection === 'gps' ? 'gps' : 'manual']));
  return {findings, visit: {...rest, schema: 2, status: v.status === 'cerrada' ? 'cerrada' : 'abierta', lotKeys, lotSources,
    general: {...fields, notes: observations}, migratedFrom: 1}};
}
const V1_CATEGORY = {'Cultivo': 'desarrollo', 'Riego y drenaje': 'riego', 'Nutrición': 'fertilizacion', 'Malezas': 'malezas', 'Plagas y enfermedades': 'plagas',
  'Infraestructura': 'caminos', 'Cosecha': 'cosecha', 'Otro': 'otros'};
const categoryFromV1 = c => V1_CATEGORY[c] || 'otros';

/** Migración v2 → v3 de un hallazgo, foto o seguimiento: completa su contexto propio desde la visita a la que pertenece
 *  (productor, suerte e instantánea agronómica). Pura y no destructiva: conserva id, fechas, relaciones y todos los campos;
 *  solo AGREGA lo que falta. Un registro sin visita ni productor queda como borrador por identificar (nunca se inventa). */
export function migrateItemV3(kind, item, visit) {
  if (!item || (item.schema ?? 2) >= 3) return item;
  const pv = visit?.producer || null;
  const producer = item.producer ?? (pv ? {code: pv.code, name: pv.name ?? null, zone: pv.zone ?? null}
    : item.producerCode ? {code: String(item.producerCode), name: item.producerName ?? null, zone: null} : null);
  const lotKey = item.lotKey || null;
  const record = item.record !== undefined ? item.record : (lotKey && visit?.masterSnapshot?.records?.find(r => r.key === lotKey)) || null;
  const out = {...item, schema: 3, visitId: item.visitId || null, producer, producerCode: producer?.code ?? null, lotKey,
    dataVersion: item.dataVersion ?? visit?.masterSnapshot?.dataVersion ?? null, migratedV3: true};
  if (kind === 'findings') { out.record = record; if (out.status === 'abierto') out.status = 'Abierto'; }
  if (kind === 'photos') { out.record = record; out.findingId = item.findingId || null; out.followupId = item.followupId || null; }
  if (kind === 'followups') { out.producerName = item.producerName ?? producer?.name ?? null; out.findingId = item.findingId || null; }
  return out;
}

/** Migración v4 → v5 de un documento (pura): agrega procedencia y comprobaciones; no toca copia, miniatura ni metadatos.
 *  `hint` es la identidad del dueño del equipo al migrar: solo una pista, nunca una atribución. */
export function migrateDocV5(doc, hint = null) {
  if (!doc || (doc.schema ?? 1) >= 2) return doc;
  return {...doc, schema: 2, ownerKey: null, ownerHint: hint, review: true, provenance: 'historico-1.5', env: doc.env ?? null,
    folderDevice: doc.folderDevice ?? null, folderVerified: null, copyVerifiedAt: null, migratedV5: true};
}

let dbPromise = null;
export function openStore() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = event => {
      const db = req.result, tx = req.transaction;
      for (const [name, def] of Object.entries(STORES)) {
        const store = db.objectStoreNames.contains(name) ? tx.objectStore(name) : db.createObjectStore(name, {keyPath: def.keyPath});
        for (const [index, path] of def.indexes || []) if (!store.indexNames.contains(index)) store.createIndex(index, path);
      }
      // Toda la migración ocurre dentro de la transacción de actualización: o se completa o no cambia nada.
      // v5: documentos históricos con procedencia «en revisión» (nunca atribuidos al dueño actual) y carpeta anterior.
      let pendingSteps = 1;
      const stepDone = () => { if (--pendingSteps === 0 && globalThis.__VISITAS_ABORT_UPGRADE__ === true) tx.abort(); };   // prueba de actualización interrumpida
      if (event.oldVersion >= 4 && event.oldVersion < 5) {
        pendingSteps++;
        const settings = tx.objectStore('settings');
        settings.get('deviceOwner').onsuccess = e => {
          const hint = ownerKey(e.target.result?.value) || null;
          settings.get('docFolder').onsuccess = f => { if (f.target.result) settings.put({key: 'docFolderLegacy', value: {ownerHint: hint, migratedAt: new Date().toISOString()}}); };
          tx.objectStore('documents').openCursor().onsuccess = c => {
            const cursor = c.target.result; if (!cursor) { stepDone(); return; }
            const next = migrateDocV5(cursor.value, hint); if (next !== cursor.value) cursor.update(next);
            cursor.continue();
          };
        };
      }
      if (event.oldVersion >= 1 && event.oldVersion < 3) {
        const visitsStore = tx.objectStore('visits'), byId = new Map();
        const step3 = () => { for (const kind of ['findings', 'photos', 'followups']) tx.objectStore(kind).openCursor().onsuccess = e => {
          const cursor = e.target.result; if (!cursor) return;
          const next = migrateItemV3(kind, cursor.value, byId.get(cursor.value.visitId));
          if (next !== cursor.value) cursor.update(next);
          cursor.continue();
        }; };
        visitsStore.openCursor().onsuccess = e => {
          const cursor = e.target.result;
          if (!cursor) { step3(); return; }
          let visit = cursor.value;
          if (event.oldVersion === 1) {   // VC01 → v2: los hallazgos embebidos pasan a su almacén
            const m = migrateVisitV1(visit); visit = m.visit; cursor.update(visit);
            m.findings.forEach(f => tx.objectStore('findings').put(f));
          }
          byId.set(visit.id, visit); cursor.continue();
        };
      }
      stepDone();
    };
    req.onsuccess = () => { const db = req.result; db.onversionchange = () => { db.close(); dbPromise = null; }; bindFromDb(db).then(() => resolve(db), reject); };
    req.onerror = e => {
      // Compatibilidad hacia adelante: una versión posterior de Visitas ya actualizó la base (p. ej. un retorno desde 1.7).
      // Se abre en su versión vigente, sin actualizar ni borrar nada, si conserva todos los almacenes que esta versión usa.
      if (req.error?.name === 'VersionError') {
        e.preventDefault?.();
        const again = indexedDB.open(DB_NAME);
        again.onsuccess = () => { const db = again.result, missing = Object.keys(STORES).filter(n => !db.objectStoreNames.contains(n));
          if (missing.length) { db.close(); dbPromise = null; reject(Error('La base local es de una versión posterior e incompatible de Visitas (faltan ' + missing.join(', ') + '). No se modificó nada.')); return; }
          db.onversionchange = () => { db.close(); dbPromise = null; }; bindFromDb(db).then(() => resolve(db), reject); };
        again.onerror = () => { dbPromise = null; reject(again.error); };
        return;
      }
      dbPromise = null; reject(req.error);
    };
    req.onblocked = () => reject(Error('Visitas está abierta en una versión anterior en otra ventana. Cerrala para continuar.'));
  });
  return dbPromise;
}
/* ---------- Identidad ligada a esta pestaña (F0-R1) ----------
   Al abrir la base, la pestaña queda ligada a la identidad dueña del equipo en ese momento (o a «sin dueño»). Toda
   escritura de datos personales comprueba, DENTRO de su transacción, que el dueño del equipo sigue siendo esa identidad:
   una pestaña antigua no puede escribir después de una retirada o de un cambio de identidad (STALE_TAB). Solo el inicio
   de sesión (claimOwner) y la retirada (wipePersonalData) de ESTA pestaña cambian el vínculo; las demás deben recargarse. */
let boundOwner;   // undefined: base sin abrir · null: equipo sin dueño · 'id|entorno|servidor'
export const boundIdentity = () => boundOwner;
async function bindFromDb(db) {
  if (boundOwner !== undefined) return;
  const v = await req(db.transaction('settings').objectStore('settings').get('deviceOwner'));
  if (boundOwner === undefined) { boundOwner = ownerKey(v?.value) || null; markOwner(); }
}
const done = tx => new Promise((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error); tx.onabort = () => ko(tx.error || Error('Transacción cancelada')); });
const req = r => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

/* Cola de escrituras: una a la vez, en orden; un fallo rechaza esa escritura y la cola sigue. */
let queue = Promise.resolve();
function serial(fn) { const run = queue.then(fn); queue = run.catch(() => {}); return run; }

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('casur-visitas') : null;
channel?.unref?.();   // Node (pruebas): no mantener vivo el proceso; en el navegador no existe y no hace nada
const listeners = new Set();
export function onExternalChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
channel?.addEventListener('message', e => listeners.forEach(fn => { try { fn(e.data); } catch { /* aislado */ } }));
const localListeners = new Set();
/** Escrituras de ESTA pestaña (p. ej. para programar una sincronización). */
export function onLocalChange(fn) { localListeners.add(fn); return () => localListeners.delete(fn); }
function announce(ops) { localListeners.forEach(fn => { try { fn(ops); } catch { /* aislado */ } }); try { channel?.postMessage({type: 'changed', items: ops.map(([store, v]) => ({store, id: v.id ?? v.key, rev: v.rev ?? null}))}); } catch { /* sin canal */ } }

/** Fallo simulado para pruebas de robustez (solo si la página lo activa explícitamente). */
const failing = () => globalThis.__VISITAS_FAIL_WRITES__ === true;

export async function get(store, key) { const db = await openStore(); return req(db.transaction(store).objectStore(store).get(key)); }
export async function all(store) { const db = await openStore(); return req(db.transaction(store).objectStore(store).getAll()); }
export async function byIndex(store, index, value) { const db = await openStore(); return req(db.transaction(store).objectStore(store).index(index).getAll(value)); }

const staleTab = () => Object.assign(Error('Esta ventana quedó desactualizada: la identidad del equipo cambió (se cerró la sesión, se retiraron los datos o entró otro usuario). Recargá la app; no se guardó nada.'), {code: 'STALE_TAB'});
const staleSession = () => Object.assign(Error('La sesión cambió mientras llegaba la respuesta: se descartó sin modificar los datos.'), {code: 'STALE_SESSION'});
/** ¿La escritura toca datos personales (o configuración que decide la retirada)? */
const personal = (store, value) => GUARDED_STORES.has(store) || (store === 'settings' && isGuardedSetting(value?.key ?? value));
/**
 * Transacción de escritura con las guardias de F0-R1, todas en la MISMA transacción que la escritura:
 *  - identidad: el dueño del equipo sigue siendo el de esta pestaña (si toca datos personales);
 *  - sesión: si viene de una respuesta del servidor (`epoch`), la sesión que la pidió sigue vigente y abierta;
 *  - generación de datos: si toca datos personales, `dataGen` aumenta (invalida cualquier autorización de retirada).
 * `apply(tx)` hace las escrituras (puede leer con await sobre solicitudes de la misma transacción).
 */
async function guardedWrite(storeNames, {touches, epoch}, apply) {
  if (failing()) throw Error('Escritura rechazada (simulación de fallo de almacenamiento)');
  const names = [...new Set([...storeNames, ...(touches || epoch !== undefined ? ['settings'] : [])])];
  const db = await openStore(), tx = db.transaction(names, 'readwrite'), st = names.includes('settings') ? tx.objectStore('settings') : null;
  let failure = null, result;
  const fail = e => { failure = e; try { tx.abort(); } catch { /* ya terminada */ } };
  try {
    if (st) {
      const [owner, sync, gen] = await Promise.all(['deviceOwner', 'sync', 'dataGen'].map(k => req(st.get(k))));
      if (touches && (ownerKey(owner?.value) || null) !== boundOwner) fail(staleTab());
      else if (epoch !== undefined && (!epoch || sync?.value?.epoch !== epoch || sync?.value?.sessionEnded)) fail(staleSession());
      else { result = await apply(tx); if (touches && result !== SKIP) st.put({key: 'dataGen', value: (gen?.value || 0) + 1}); }
    } else result = await apply(tx);
  } catch (e) { if (!failure) fail(e); }
  try { await done(tx); } catch (e) { throw failure || e; }
  if (failure) throw failure;
  return result;
}
const SKIP = Symbol('sin cambios');

/** Escribe varios registros en una sola transacción (todo o nada). ops: [[store, value], …].
 *  `fromSync`: viene del servidor (no entra en la cola); `epoch`: generación de la sesión que pidió los datos. */
export function putMany(ops, {fromSync = false, epoch} = {}) {
  if (!ops.length) return Promise.resolve();
  return serial(async () => {
    const queued = fromSync ? [] : ops.filter(([s, v]) => queues(s, v)), touches = ops.some(([s, v]) => personal(s, v)) || queued.length > 0;
    const names = [...new Set([...ops.map(([s]) => s), ...(queued.length ? ['outbox'] : [])])];
    await guardedWrite(names, {touches, epoch}, tx => {
      for (const [store, value] of ops) tx.objectStore(store).put(value);
      for (const [store, value] of queued) tx.objectStore('outbox').put(outboxEntry(store, value));
    });
    announce(ops);
  });
}
export const put = (store, value) => putMany([[store, value]]);

/** Lectura-modificación-escritura atómica. `fn(actual)` devuelve el nuevo valor, null para no escribir, o lanza.
 *  `fromSync`: la escritura viene del servidor (no es un cambio del técnico) y no entra en la cola. */
export function update(store, key, fn, {fromSync = false, epoch} = {}) {
  return serial(async () => {
    const sync = SYNC_STORES.has(store) && !fromSync, touches = personal(store, key);
    const result = await guardedWrite(sync ? [store, 'outbox'] : [store], {touches, epoch}, async tx => {
      const s = tx.objectStore(store), next = fn((await req(s.get(key))) ?? null);
      if (!next) return SKIP;
      s.put(next); if (sync && queues(store, next)) tx.objectStore('outbox').put(outboxEntry(store, next));
      return next;
    });
    if (result === SKIP) return null;
    announce([[store, result]]);
    return result;
  });
}
/** Lectura-modificación-escritura de VARIOS registros en una sola transacción: todo o nada (F2.1). `keys`: [[almacén, id], …];
 *  `fn(actuales)` recibe los valores guardados en ese orden y devuelve [[almacén, valor], …] (vacío: no escribe) o lanza. Si
 *  [almacén, null, id] lo quita. Si la app se cierra o una escritura falla a la mitad, no queda ningún cambio. */
export function updateMany(keys, fn) {
  return serial(async () => {
    const names = [...new Set(keys.map(([s]) => s))], sync = names.some(s => SYNC_STORES.has(s));
    const ops = await guardedWrite(sync ? [...names, 'outbox'] : names, {touches: true}, async tx => {
      const list = fn((await Promise.all(keys.map(([s, k]) => req(tx.objectStore(s).get(k))))).map(x => x ?? null));
      if (!list?.length) return SKIP;
      for (const [s, v, id] of list) { if (v === null) { tx.objectStore(s).delete(id); continue; } tx.objectStore(s).put(v); if (queues(s, v)) tx.objectStore('outbox').put(outboxEntry(s, v)); }
      return list;
    });
    if (ops === SKIP) return [];
    announce(ops.filter(([, v]) => v !== null));
    return ops;
  });
}
/** Quita la entrada de la cola solo si sigue correspondiendo a la revisión confirmada (atómico frente a escrituras
 *  nuevas) y si la sesión que recibió la confirmación sigue vigente. */
export function deleteOutboxIf(key, rev, {epoch} = {}) {
  return serial(() => guardedWrite(['outbox'], {touches: true, epoch}, async tx => {
    const os = tx.objectStore('outbox'), cur = await req(os.get(key));
    if (!cur || (rev !== undefined && cur.rev !== rev)) return SKIP;
    os.delete(key);
  }));
}
/** Quita la copia temporal de una foto (F4) si sigue siendo esa. Nunca toca la foto. */
export function dropCopy(key, sha, {epoch} = {}) {
  return serial(() => guardedWrite(['syncState'], {touches: true, epoch}, async tx => { const s = tx.objectStore('syncState'), c = await req(s.get(key)); if (!c || c.sha !== sha) return SKIP; s.delete(key); }));
}
/** Escritura con control de concurrencia: falla si el registro guardado ya no tiene la revisión `baseRev`. */
export function putChecked(store, value, baseRev) {
  return update(store, value.id, cur => {
    if (cur && baseRev !== undefined && (cur.rev || 0) !== baseRev) {
      const e = Error('El registro cambió en otra ventana. Se recargó la versión más reciente; revisá y volvé a guardar.'); e.code = 'CONFLICT'; e.current = cur; throw e;
    }
    return {...value, rev: (cur?.rev || 0) + 1};
  });
}
/** Datos del técnico en este dispositivo: registros, fotos, documentos, respaldos, cola y estado remoto, más la
 *  configuración personal. Las preferencias de pantalla (mapa, GPS, favoritos) y el identificador del dispositivo se conservan. */
export const PERSONAL_STORES = ['visits', 'findings', 'followups', 'photos', 'documents', 'backups', 'outbox', 'syncState'];
const GUARDED_STORES = new Set(PERSONAL_STORES);
export const PERSONAL_SETTINGS = ['sync', 'deviceOwner', 'lastSyncAt', 'lastSyncError', 'author', 'authorNames', 'target', 'recentCats', 'localLock', 'removalAuth', 'docReplay', 'reactivated', 'signature'];
/** Lee, en UNA transacción, todo lo que decide si los datos pueden retirarse. */
async function snapshotIn(tx) {
  const names = [...PERSONAL_STORES, 'settings'], values = await Promise.all(names.map(n => req(tx.objectStore(n).getAll())));
  return Object.fromEntries(names.map((n, i) => [n, values[i]]));
}
const settingOf = (snap, key) => snap.settings.find(x => x.key === key)?.value ?? null;
/** Instantánea coherente (una transacción de lectura) + su generación y huella. */
export async function readSnapshot() {
  const db = await openStore(), tx = db.transaction([...PERSONAL_STORES, 'settings']), snap = await snapshotIn(tx);
  return {snap, gen: settingOf(snap, 'dataGen') || 0, stamp: stamp(snap), owner: settingOf(snap, 'deviceOwner'), deviceId: settingOf(snap, 'deviceId'), sync: settingOf(snap, 'sync')};
}
export async function dataGeneration() { return (await get('settings', 'dataGen'))?.value || 0; }
/** Evaluación de solo lectura (interfaz, antes del flujo de retirada). */
export async function removalCheck() {
  const {snap, owner} = await readSnapshot();
  return evaluateRemoval(snap, {mode: 'preview', drafts: ownForms(), currentKey: ownerKey(owner)});
}
const countAll = async tx => (await Promise.all(PERSONAL_STORES.map(n => req(tx.objectStore(n).count())))).reduce((a, b) => a + b, 0);
const coded = (message, code, extra = {}) => Object.assign(Error(message), {code, ...extra});

/**
 * Inicio de sesión: adquiere el equipo para la identidad de forma ATÓMICA entre pestañas (una transacción sobre los
 * datos personales y la configuración). Se rechaza si:
 *  - otro inicio o cierre de sesión ocurrió mientras viajaba la respuesta (`authSeq` cambió: CONCURRENT);
 *  - quedan datos de OTRA identidad (OTHER_OWNER), incluidos documentos de dueño probable distinto.
 * Graba sesión con una generación nueva (`epoch`), dueño, desbloqueo y descarta cualquier autorización de retirada.
 * BroadcastChannel solo AVISA a las otras pestañas; la barrera es esta transacción.
 */
export function claimOwner({base, user, environment, session, authSeq0, drafts = 0, newEpoch}) {
  return serial(async () => {
    const db = await openStore(), tx = db.transaction([...PERSONAL_STORES, 'settings'], 'readwrite'), st = tx.objectStore('settings');
    let failure = null, out = null;
    const fail = e => { failure = e; try { tx.abort(); } catch { /* ya terminada */ } };
    try {
      const [seq, ownerRec, prevRec, genRec] = await Promise.all(['authSeq', 'deviceOwner', 'sync', 'dataGen'].map(k => req(st.get(k))));
      const key = ownerKey({id: user.id, environment, endpoint: base}), owner = ownerRec?.value || null, prev = prevRec?.value || null;
      const count = await countAll(tx) + Math.max(drafts, unsavedForms().length), docs = await req(tx.objectStore('documents').getAll());
      if ((seq?.value || 0) !== authSeq0) fail(coded('Otro inicio o cierre de sesión ocurrió al mismo tiempo en este equipo. Volvé a intentar.', 'CONCURRENT'));
      else if (owner && ownerKey(owner) !== key && count) fail(coded('', 'OTHER_OWNER', {who: owner.name || 'otro usuario', env: owner.environment || null}));
      else if (docs.some(d => (d.ownerKey && d.ownerKey !== key) || (!d.ownerKey && d.ownerHint && d.ownerHint !== key))) fail(coded('', 'OTHER_OWNER', {who: 'otra identidad (documentos en cuarentena)', env: null}));
      else if ((!owner || ownerKey(owner) !== key) && foreignForms(key)) fail(coded('', 'OTHER_OWNER', {who: 'otra identidad (formularios sin guardar)', env: null}));
      else {
        const same = !!prev && prev.user?.id === user.id && prev.endpoint === base && prev.environment === environment;
        const adopted = owner ? 0 : (await Promise.all(['visits', 'findings', 'followups', 'photos'].map(n => req(tx.objectStore(n).count())))).reduce((a, b) => a + b, 0);
        const now = new Date().toISOString();
        st.put({key: 'sync', value: {endpoint: base, ...session, user, environment, epoch: newEpoch, since: same ? prev.since || 0 : 0, sessionExpired: false, sessionEnded: false,
          configuredAt: same ? prev.configuredAt : now, loginAt: now}, updatedAt: now});
        st.put({key: 'deviceOwner', value: {id: user.id, name: user.name, environment, endpoint: base, since: owner && ownerKey(owner) === key ? owner.since : now}, updatedAt: now});
        st.put({key: 'syncEndpoint', value: base, updatedAt: now});
        st.delete('localLock'); st.delete('removalAuth');
        st.put({key: 'authSeq', value: (seq?.value || 0) + 1, updatedAt: now});
        st.put({key: 'dataGen', value: (genRec?.value || 0) + 1, updatedAt: now});
        out = {key, adopted, review: docs.filter(d => !d.ownerKey && (!d.ownerHint || d.ownerHint === key)).length, same};
      }
    } catch (e) { if (!failure) fail(e); }
    try { await done(tx); } catch (e) { throw failure || e; }
    if (failure) throw failure;
    boundOwner = out.key; markOwner(); adoptForms();
    try { channel?.postMessage({type: 'identity', ownerKey: out.key}); } catch { /* sin canal */ }
    return out;
  });
}
/** Lee la secuencia de autenticación (se captura ANTES de enviar las credenciales). */
export async function authSequence() { return (await get('settings', 'authSeq'))?.value || 0; }
/**
 * Cierre de sesión ATÓMICO y local (no necesita conexión): en una transacción quita los tokens, invalida la generación
 * de sesión (las respuestas tardías se descartan), incrementa `authSeq` (un inicio de sesión en curso se rechaza),
 * descarta la autorización de retirada y, si quedan datos, bloquea el acceso local. No borra datos.
 * Devuelve {previous (para revocar en el servidor), locked}.
 */
export function endSessionTx() {
  return serial(async () => {
    const db = await openStore(), tx = db.transaction([...PERSONAL_STORES, 'settings'], 'readwrite'), st = tx.objectStore('settings');
    const [syncRec, ownerRec, seq] = await Promise.all(['sync', 'deviceOwner', 'authSeq'].map(k => req(st.get(k))));
    const previous = syncRec?.value || null, owner = ownerRec?.value || null, now = new Date().toISOString(), count = await countAll(tx) + unsavedForms().length;
    if (previous) st.put({key: 'sync', value: {...previous, token: null, refreshToken: null, expiresAt: null, epoch: null, sessionEnded: true, endedAt: now}, updatedAt: now});
    st.put({key: 'authSeq', value: (seq?.value || 0) + 1, updatedAt: now});
    st.delete('removalAuth');
    const locked = !!owner && count > 0;
    if (locked) st.put({key: 'localLock', value: {ownerKey: ownerKey(owner), name: owner.name || '', environment: owner.environment || null, at: now}, updatedAt: now});
    await done(tx);
    try { channel?.postMessage({type: 'locked'}); } catch { /* sin canal */ }
    return {previous, locked};
  });
}
/** Actualización atómica de la sesión con comparación: `fn(actual)` devuelve el nuevo valor o null (no escribe). */
export const updateSession = fn => update('settings', 'sync', cur => { const next = fn(cur?.value ?? null); return next ? {key: 'sync', value: next, updatedAt: new Date().toISOString()} : null; }).then(r => r?.value ?? null);

/** Guarda la autorización de retirada si los datos no cambiaron desde la instantánea evaluada (`gen`). */
export function saveRemovalAuth(auth) {
  return serial(async () => {
    const db = await openStore(), tx = db.transaction('settings', 'readwrite'), st = tx.objectStore('settings');
    let failure = null;
    const [gen, sync] = await Promise.all(['dataGen', 'sync'].map(k => req(st.get(k))));
    if ((gen?.value || 0) !== auth.gen) { failure = coded('Los datos cambiaron mientras se preparaba la retirada. Volvé a prepararla.', 'CHANGED'); tx.abort(); }
    else if (!sync?.value?.epoch || sync.value.epoch !== auth.epoch || sync.value.sessionEnded) { failure = coded('La sesión cambió mientras se preparaba la retirada.', 'STALE_SESSION'); tx.abort(); }
    else st.put({key: 'removalAuth', value: auth, updatedAt: new Date().toISOString()});
    try { await done(tx); } catch (e) { throw failure || e; }
    return auth;
  });
}
export function clearRemovalAuth() { return serial(async () => { const db = await openStore(), tx = db.transaction('settings', 'readwrite'); tx.objectStore('settings').delete('removalAuth'); await done(tx); }); }

/**
 * Retirada de los datos personales del equipo (sync.removeLocalData). Todo se decide DENTRO de la transacción de
 * borrado, con lo leído en ella:
 *  - la autorización (`authId`) existe, no venció, no se usó, y corresponde a esta identidad, equipo y sesión;
 *  - los datos no cambiaron desde que se autorizó: misma generación (`dataGen`) y misma huella (`stamp`);
 *  - `evaluateRemoval` en modo final, con la evidencia y las huellas reales registradas en la autorización.
 * Si algo falla, se aborta sin cambiar nada y la autorización se descarta (un solo uso). Si todo se cumple, la
 * autorización se consume en la MISMA transacción. Se borran solo los datos de esta identidad: los documentos en
 * cuarentena o de otra identidad se conservan. La carpeta local en disco nunca se toca (solo se olvida el acceso).
 */
export function wipePersonalData({authId, now = Date.now()} = {}) {
  return serial(async () => {
    const db = await openStore(), tx = db.transaction([...PERSONAL_STORES, 'settings'], 'readwrite');
    let failure = null, verdict = null;
    const fail = e => { failure = e; try { tx.abort(); } catch { /* ya terminada */ } };
    try {
      const snap = await snapshotIn(tx), owner = settingOf(snap, 'deviceOwner'), key = ownerKey(owner), cfg = settingOf(snap, 'sync'), auth = settingOf(snap, 'removalAuth');
      const problem = authProblem(auth, {authId, now, ownerKey: key, deviceId: settingOf(snap, 'deviceId'), epoch: cfg?.epoch, sessionEnded: !!cfg?.sessionEnded,
        gen: settingOf(snap, 'dataGen') || 0, stampNow: stamp(snap)});
      if (problem) fail(coded('No se retiraron los datos: ' + problem + '.', 'AUTH_INVALID', {reason: problem}));
      else if (key !== boundOwner) fail(staleTab());
      else {
        verdict = evaluateRemoval(snap, {mode: 'final', drafts: ownForms(), currentKey: key, evidence: auth.evidence, local: auth.local});
        if (!verdict.ok) fail(coded('Hay datos que todavía no pueden recuperarse fuera de este equipo', 'PENDING', {verdict}));
        else {
          for (const s of ['visits', 'findings', 'followups', 'photos', 'outbox', 'syncState']) tx.objectStore(s).clear();
          const docs = tx.objectStore('documents'), backups = tx.objectStore('backups'), st = tx.objectStore('settings');
          for (const d of snap.documents) if (d.ownerKey === key) docs.delete(d.id);   // cuarentena y ajenos se conservan
          for (const b of snap.backups) if (b.ownerKey === key) backups.delete(b.id);
          for (const k of PERSONAL_SETTINGS) st.delete(k);   // incluye removalAuth: la autorización se consume aquí
          st.delete('docFolder:' + key);
          const legacy = settingOf(snap, 'docFolderLegacy');
          if (legacy && legacy.ownerHint === key) { st.delete('docFolderLegacy'); st.delete('docFolder'); }   // acceso (handle) del mismo dueño; los archivos quedan
          const at = new Date().toISOString();
          st.put({key: 'authSeq', value: (settingOf(snap, 'authSeq') || 0) + 1, updatedAt: at});
          st.put({key: 'dataGen', value: (settingOf(snap, 'dataGen') || 0) + 1, updatedAt: at});
          verdict = {...verdict, removedBy: key, previous: cfg};
        }
      }
    } catch (e) { if (!failure) fail(e); }
    try { await done(tx); } catch (e) { failure = failure || Object.assign(e || Error('Transacción cancelada'), {code: e?.code || 'ABORTED'}); }
    if (failure) {
      // Un solo uso: un intento fallido también descarta la autorización.
      await (async () => { const t = (await openStore()).transaction('settings', 'readwrite'); t.objectStore('settings').delete('removalAuth'); await done(t); })().catch(() => {});
      throw failure;
    }
    boundOwner = null; markOwner();
    try { channel?.postMessage({type: 'wiped'}); channel?.postMessage({type: 'identity', ownerKey: null}); } catch { /* sin canal */ }
    return verdict;
  });
}
/** Aviso a otras pestañas (p. ej. bloqueo de acceso local tras cerrar sesión). */
export function broadcast(message) { try { channel?.postMessage(message); } catch { /* sin canal */ } localListeners.forEach(fn => { try { fn([]); } catch { /* aislado */ } }); }
export async function getSetting(key, fallback = null) { return (await get('settings', key))?.value ?? fallback; }
export async function setSetting(key, value) { return put('settings', {key, value, updatedAt: new Date().toISOString()}); }

/** Identificador estable generado en el dispositivo. */
export function newId(prefix) {
  const uuid = crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  return `${prefix}-${uuid}`;
}

/* Persistencia y cuota */
export async function storageState() {
  const persisted = await navigator.storage?.persisted?.().catch(() => null) ?? null;
  const estimate = await navigator.storage?.estimate?.().catch(() => null) ?? null;
  return {persisted, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null, ratio: estimate?.quota ? estimate.usage / estimate.quota : null};
}
export async function requestPersistence() {
  if (!navigator.storage?.persist) return null;
  try { return await navigator.storage.persist(); } catch { return null; }
}

/* ---------- Lo escrito y todavía no guardado (localStorage, síncrono) ----------
   Dos clases: copias de emergencia de un hallazgo (si IndexedDB falla) y borradores de formularios (UX05 F1).
   AISLAMIENTO DE IDENTIDAD. Cada una lleva la identidad dueña del equipo al escribirse y solo esa identidad la ve, la
   cambia o la borra. localStorage no participa en las transacciones de IndexedDB: por eso la identidad vigente se
   publica también en una marca síncrona (OWNER) que se compara antes de leer o escribir. Una pestaña ligada a otra
   identidad no lee, no escribe y no borra (igual que STALE_TAB en guardedWrite). La marca es un aviso rápido; la verdad
   sigue en IndexedDB: verifyIdentity la comprueba y la corrige.
   Lo guardado sin dueño (antes del primer inicio de sesión) pasa, como los registros, al primer usuario que entra.
   Todo cuenta como dato del equipo: impide retirar los datos o que entre otra persona. */
const PENDING = 'casur-visitas-pendiente:', DRAFT = 'casur-visitas-borrador:', OWNER = 'casur-visitas-identidad';
function markOwner() { try { localStorage.setItem(OWNER, boundOwner ?? ''); } catch { try { localStorage.removeItem(OWNER); } catch { /* sin almacenamiento */ } } }
/** ¿La identidad del equipo sigue siendo la de esta pestaña? Comprobación síncrona (sin marca: no se sabe, decide verifyIdentity). */
export function identityCurrent() {
  if (boundOwner === undefined) return false;
  try { const m = localStorage.getItem(OWNER); return m === null || m === (boundOwner ?? ''); } catch { return true; }
}
/** Comprobación contra IndexedDB. Si la identidad es la correcta y la marca no, la corrige (p. ej. tras usar una versión anterior). */
export async function verifyIdentity() {
  const ok = (ownerKey(await getSetting('deviceOwner', null)) || null) === (boundOwner ?? null);
  if (ok && !identityCurrent()) markOwner();
  return ok;
}
const isMine = d => d.owner === null || d.owner === undefined || d.owner === (boundOwner ?? null);
const visible = d => !!d && identityCurrent() && isMine(d);
/** Escribe y comprueba leyendo de vuelta: solo es «guardado» lo que se puede volver a leer. */
function writeText(key, text) { try { localStorage.setItem(key, text); return localStorage.getItem(key) === text; } catch { return false; } }
const parseText = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const keysOf = prefix => { try { return Object.keys(localStorage).filter(k => k.startsWith(prefix)); } catch { return []; } };
const dropKey = key => { try { localStorage.removeItem(key); } catch { /* sin almacenamiento */ } };

/* Copia de emergencia de un hallazgo: se elimina solo después de una escritura confirmada. Devuelve si quedó guardada. */
export function keepPending(id, data) {
  const cur = parseText(PENDING + id); if (!identityCurrent() || (cur && !isMine(cur))) return false;
  return writeText(PENDING + id, JSON.stringify({at: new Date().toISOString(), owner: boundOwner ?? null, data}));
}
export function readPending(id) { const p = parseText(PENDING + id); return visible(p) ? p : null; }
export function clearPending(id) { const p = parseText(PENDING + id); if (p ? visible(p) : identityCurrent()) dropKey(PENDING + id); }
const allPending = () => keysOf(PENDING).map(k => ({id: k.slice(PENDING.length), owner: parseText(k)?.owner}));
/** Copias de emergencia de la identidad de esta pestaña. */
export const listPending = () => allPending().filter(visible).map(p => p.id);

/* Borradores. Cada identidad tiene su propia clave: dos personas con el mismo formulario nunca se pisan. */
const slot = (id, owner) => DRAFT + (owner ? owner + '#' : '') + id;
/** Borradores que el teléfono no dejó guardar: siguen en la memoria de ESTA ventana, se reintentan y se avisa. */
const unsaved = new Map();
/** Guarda un borrador. {ok: true} solo si quedó en el teléfono; si no, {ok: false, reason: 'espacio' | 'identidad'}. */
export function putDraft(d) {
  if (!identityCurrent()) return {ok: false, reason: 'identidad'};
  const owner = boundOwner ?? null, {unsaved: _, ...value} = {...d, owner};
  if (writeText(slot(d.id, owner), JSON.stringify(value))) { if (owner) dropKey(slot(d.id, null)); unsaved.delete(d.id); return {ok: true}; }
  unsaved.set(d.id, {...value, unsaved: true}); return {ok: false, reason: 'espacio'};
}
export function deleteDraft(id) {
  if (!identityCurrent()) return;
  unsaved.delete(id); dropKey(slot(id, null)); if (boundOwner) dropKey(slot(id, boundOwner));
}
const storedDrafts = () => keysOf(DRAFT).map(parseText).filter(d => d?.id);
export function getDraft(id) { return [unsaved.get(id), parseText(slot(id, boundOwner)), parseText(slot(id, null))].find(d => d?.id && visible(d)) || null; }
/** Borradores visibles para la identidad de esta pestaña, del más reciente al más antiguo. `unsaved`: solo en memoria. */
export function listDrafts() {
  const own = [...unsaved.values(), ...storedDrafts()].filter(visible), seen = new Set();
  return own.filter(d => !seen.has(d.id) && seen.add(d.id)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
/** Los que no están en el teléfono (sin espacio): se pierden si la ventana se cierra. */
export const unsavedDrafts = () => [...unsaved.values()].filter(visible);
export function retryDrafts() { for (const d of unsavedDrafts()) putDraft(d); return unsavedDrafts(); }
/** Primer inicio de sesión: lo guardado sin dueño queda a nombre de quien entró. Si no cabe, sigue sin dueño (no se pierde). */
function adoptForms() {
  for (const d of unsaved.values()) d.owner ??= boundOwner;
  for (const d of storedDrafts()) if (!d.owner && writeText(slot(d.id, boundOwner), JSON.stringify({...d, owner: boundOwner}))) dropKey(slot(d.id, null));
  for (const {id, owner} of allPending()) if (!owner) writeText(PENDING + id, JSON.stringify({...parseText(PENDING + id), owner: boundOwner}));
}
const forms = () => [...allPending().map(p => ({id: p.id, owner: p.owner ?? null})), ...[...unsaved.values(), ...storedDrafts().filter(d => !unsaved.has(d.id))].map(d => ({id: 'borrador:' + d.id, owner: d.owner ?? null}))];
/** Todo lo escrito y no guardado, de cualquier identidad: impide que entre otra persona. */
export const unsavedForms = () => forms().map(f => f.id);
/** Lo de esta identidad (o sin dueño): impide retirar SUS datos. Lo ajeno se conserva, como los documentos en cuarentena. */
export const ownForms = () => forms().filter(isMine).map(f => f.id);
const foreignForms = key => forms().some(f => f.owner && f.owner !== key);
