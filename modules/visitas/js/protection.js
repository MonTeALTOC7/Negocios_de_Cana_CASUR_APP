/* Visitas 1.6 · F0 (R1 en 1.6.1) — Protección y recuperación documental (reglas PURAS, sin IndexedDB ni red).
   Las usan store.js (dentro de la transacción de borrado), sync.js, backup.js, documents.js y la interfaz, y se prueban
   en Node sin navegador.

   Tres acciones distintas (nunca una sola «cerrar sesión que borra»):
     1. Cerrar sesión: revoca los tokens (en el servidor si hay conexión) y los quita del equipo. SIEMPRE se permite,
        aunque no haya conexión, haya datos pendientes o la sesión haya vencido. No borra nada. El equipo pasa a «acceso
        local bloqueado».
     2. Bloqueo de acceso local: mientras no vuelva a entrar el MISMO usuario (mismo id, entorno y servidor), la app no
        muestra registros, fotos ni documentos. Otro usuario no puede entrar (OTHER_OWNER).
     3. Retirar datos del equipo (F0-R1): solo con sesión activa, conexión, reautenticación reciente del mismo dueño y
        una AUTORIZACIÓN de un solo uso (5 minutos) ligada a identidad, entorno, servidor, equipo, generación de sesión
        y al contenido EXACTO evaluado (generación de datos + huella). Exige:
          - registros y fotos confirmados por el servidor con `remoteRev` explícita y válida (sin valores por defecto) y,
            para cada foto con original local, confirmación explícita del servidor de ESE SHA-256;
          - documentos propios cubiertos por respaldos ZIP elegidos y comprobados DENTRO del flujo (instantánea v4 con
            dueño verificable): ficha canónica, revisión, SHA-256 real de la copia (o de la miniatura), tamaño, MIME,
            estado de retiro lógico y vínculos;
          - originales de carpeta presentes, con permiso y con el SHA-256 registrado.
        Los documentos de procedencia incierta (cuarentena) o de otra identidad NUNCA se borran. No hay borrado forzado.

   No bastan: cola vacía, miniatura, ruta de carpeta, existencia de ficha, id + revisión, ZIP generado, una comprobación
   histórica, `markExported`, «Es mío» ni un estado local «sincronizado» sin confirmación verificable. */
/** Clave de identidad: usuario + entorno + servidor. Dos claves distintas nunca comparten datos. */
import {localFileSha, isOnlyHere, isHeld} from './photo-file.js';
export function ownerKey(o) {
  if (!o?.id) return null;
  const endpoint = String(o.endpoint || '').trim().replace(/\/+$/, '');
  return `${o.id}|${o.environment ?? o.env ?? ''}|${endpoint}`;
}
export const sameOwner = (a, b) => !!a && !!b && ownerKey(a) === ownerKey(b);

/* ---------- Procedencia y visibilidad de documentos ----------
   - ownerKey: dueño confirmado (creado con sesión, o recuperado con evidencia de procedencia y traza).
   - ownerHint: dueño probable (el del equipo al migrar o el del respaldo). Solo orienta: NO es propiedad confirmada.
   Visibilidad para la identidad actual:
     propio      dueño confirmado = identidad actual: se muestra y se gestiona.
     local       sin sesión ni dueño en el equipo y sin dueño probable (modo local, nunca tuvo identidad): se muestra.
     cuarentena  sin dueño confirmado; su dueño probable es la identidad actual o no tiene ninguno. NO se muestra su
                 contenido (ni título, ni copia, ni miniatura), no se envía y no se retira: solo puede recuperarse con
                 evidencia de procedencia (recoveryEvidence) y queda la traza.
     oculto      de otra identidad (confirmada o probable): nunca se muestra ni se atribuye. */
export function docVisibility(doc, currentKey) {
  if (!doc) return 'oculto';
  if (doc.ownerKey) return doc.ownerKey === currentKey ? 'propio' : 'oculto';
  if (!currentKey) return doc.ownerHint ? 'oculto' : 'local';
  if (doc.ownerHint && doc.ownerHint !== currentKey) return 'oculto';
  return 'cuarentena';
}
/** ¿Puede mostrarse el CONTENIDO (título, copia, miniatura) del documento a la identidad actual? */
export const docContentVisible = (doc, currentKey) => ['propio', 'local'].includes(docVisibility(doc, currentKey));
/** ¿Puede enviarse este documento (cuando la sincronización documental exista)? Nunca uno en cuarentena o ajeno. */
export function docSyncEligible(doc, currentKey) {
  return !!doc && !!currentKey && doc.ownerKey === currentKey && !doc.review && !doc.quarantine;
}
/** Almacenes de registros a los que puede vincularse un documento. */
export const RECORD_STORES = ['visits', 'findings', 'followups'];
/**
 * Recuperación EXPLÍCITA de un documento en cuarentena (reemplaza «Es mío», que por sí solo no prueba nada).
 * Evidencia razonable de procedencia, toda local y verificable:
 *   - el documento está en cuarentena para esta identidad (su dueño probable es esta identidad o no tiene ninguno);
 *   - el registro al que está vinculado existe en el equipo y el servidor lo CONFIRMÓ para la sesión vigente de esta
 *     identidad (estado sincronizado, `remoteRev` entera y ≥ a la revisión local), es decir, el servidor aceptó a esta
 *     identidad como responsable del registro;
 *   - el productor y el entorno del documento coinciden con los del registro y de la sesión.
 * ctx: {currentKey, environment, record, recordSync}. Devuelve {ok, reason, trace}.
 */
export function recoveryEvidence(doc, {currentKey = null, environment = null, record = null, recordSync = null, at = new Date().toISOString()} = {}) {
  const no = reason => ({ok: false, reason, trace: null});
  if (!currentKey) return no('Iniciá sesión para recuperar documentos.');
  if (docVisibility(doc, currentKey) !== 'cuarentena') return no('Este documento no está en cuarentena para este usuario.');
  if (!RECORD_STORES.includes(doc.recordStore) || !doc.recordId) return no('El documento no está vinculado a un registro verificable.');
  if (!record) return no('El registro vinculado no está en este equipo: el documento queda aislado.');
  if (recordSync?.status !== 'sincronizado' || !validRev(recordSync.remoteRev) || !Number.isInteger(record.rev) || recordSync.remoteRev < record.rev)
    return no('El registro vinculado todavía no está confirmado por el servidor para este usuario: sincronizá y volvé a intentar.');
  const recordProducer = record.producer?.code ?? record.producerCode ?? null;
  if (doc.producerCode != null && recordProducer != null && String(doc.producerCode) !== String(recordProducer)) return no('El productor del documento no coincide con el del registro vinculado.');
  if (doc.env && environment && doc.env !== environment) return no('El documento es de otro entorno.');
  return {ok: true, reason: null, trace: {method: 'registro-confirmado', by: currentKey, at, recordStore: doc.recordStore, recordId: doc.recordId,
    recordRev: record.rev, remoteRev: recordSync.remoteRev, producerCode: recordProducer, previousHint: doc.ownerHint ?? null, previousProvenance: doc.provenance ?? null}};
}

/* ---------- Forma canónica (para huellas y evidencia) ---------- */
/** Campos de un documento que NO forman parte de su contenido: binarios (se prueban por su propio SHA-256) y marcas de
 *  comprobación local que cambian sin que cambie el documento. Cualquier otro campo cuenta. */
export const TRANSIENT_DOC_FIELDS = Object.freeze(['copy', 'thumb', 'copyVerifiedAt', 'copyCorrupt', 'copyMissing', 'folderVerified', 'relinkCandidate']);
export const sanitizeFolderPath = p => typeof p === 'string' && /^Visitas_CASUR_documentos\/[^/\\]+$/.test(p) ? p : null;
/** JSON con claves ordenadas, sin `undefined`. Binarios y accesos a carpetas se representan por su forma (no su contenido). */
export function canonicalJson(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
  if (typeof v === 'string' || typeof v === 'boolean') return JSON.stringify(v);
  if (typeof v === 'bigint') return JSON.stringify(String(v));
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (typeof Blob !== 'undefined' && v instanceof Blob) return `{"$blob":[${v.size},${JSON.stringify(v.type || '')}]}`;
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return `{"$bin":${v.byteLength}}`;
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (typeof v === 'object') {
    if (typeof v.kind === 'string' && typeof v.name === 'string' && typeof v.queryPermission === 'function') return `{"$handle":[${JSON.stringify(v.kind)},${JSON.stringify(v.name)}]}`;
    return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined && typeof v[k] !== 'function').map(k => JSON.stringify(k) + ':' + canonicalJson(v[k])).join(',') + '}';
  }
  return 'null';
}
/** Ficha canónica de un documento: todos sus campos salvo los transitorios, con la ruta de carpeta saneada igual que
 *  en el ZIP. Es la misma forma para la ficha local y para la del respaldo. */
export function canonicalDoc(doc) {
  const o = {};
  for (const k of Object.keys(doc || {})) if (!TRANSIENT_DOC_FIELDS.includes(k) && doc[k] !== undefined) o[k] = doc[k];
  if ('folderPath' in o) o.folderPath = sanitizeFolderPath(o.folderPath);
  return canonicalJson(o);
}
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export async function sha256Text(text) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
export async function sha256Blob(blob) { return hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())); }
export const docMetaSha256 = doc => sha256Text(canonicalDoc(doc));
const validRev = r => Number.isInteger(r) && r >= 0;
export const isDeleted = doc => !!(doc?.removedAt || doc?.deletedAt);

/* ---------- Evidencia de respaldo y cobertura ----------
   Evidencia de un documento (solo la produce la lectura de un ZIP v4 con instantánea verificada; backup.js):
     {id, rev, metaSha256, deleted, recordStore, recordId, mode, copySha256, copySize, copyType, thumbSha256,
      snapshotId, backupId, ownerKey, environment, endpoint}
   Huella local de un documento (sync.prepareRemoval la calcula con el SHA-256 REAL de los binarios; la interfaz, solo
   informativa, con el SHA declarado): {id, rev, metaSha256, copySha256, thumbSha256, folder}.
   Un documento está cubierto solo si UNA evidencia de UNA instantánea coincide en todo: nunca se combina la ficha de
   una instantánea con la copia de otra. */
export function coversDoc(e, doc, fp) {
  if (!e || !doc || !fp || e.id !== doc.id || fp.id !== doc.id) return false;
  if (!Number.isInteger(doc.rev) || e.rev !== doc.rev || fp.rev !== doc.rev) return false;
  if (!e.snapshotId || !fp.metaSha256 || e.metaSha256 !== fp.metaSha256) return false;
  if (e.deleted !== isDeleted(doc)) return false;
  if ((e.recordStore ?? null) !== (doc.recordStore ?? null) || (e.recordId ?? null) !== (doc.recordId ?? null) || (e.mode ?? null) !== (doc.mode ?? null)) return false;
  if (doc.copy) {
    if (!fp.copySha256 || fp.copySha256 !== doc.copySha256) return false;   // copia local dañada o sin SHA: nada la cubre
    if (e.copySha256 !== fp.copySha256 || e.copySize !== doc.copy.size || e.copyType !== (doc.copyType || doc.copy.type || null)) return false;
  } else if (doc.thumb) {
    if (!fp.thumbSha256 || e.thumbSha256 !== fp.thumbSha256) return false;   // sin copia: la miniatura es la única imagen local
  }
  return true;
}
/** Índice de respaldos de la identidad actual. `generated`: lo que declaran los ZIP generados (no prueba nada).
 *  `verified`: evidencia de comprobaciones (histórica e informativa; la retirada exige comprobar de nuevo en su flujo).
 *  Los registros anteriores a 1.6.1 (sin instantánea) no cuentan como comprobados. */
export function coverageIndex(backups = [], currentKey = null) {
  const generated = new Map(), verified = new Map(), photosGenerated = new Map(), photosVerified = new Map();
  for (const b of backups || []) {
    if (!currentKey || b.ownerKey !== currentKey) continue;   // sin identidad o de otra: no cubre nada
    for (const p of b.parts || []) {
      for (const d of p.docs || []) keep(generated, d, b.id);
      for (const x of p.photos || []) photosGenerated.set(x.id, x.sha256 ?? null);
      for (const id of p.photoIds || []) if (!photosGenerated.has(id)) photosGenerated.set(id, null);
    }
    const v = b.verified;
    if (v?.at && v.snapshotId && v.ownerKey === currentKey) {
      for (const d of v.docs || []) keep(verified, {...d, at: v.at}, b.id);
      for (const x of v.photos || []) photosVerified.set(x.id, {sha256: x.sha256, at: v.at});
    }
  }
  return {generated, verified, photosGenerated, photosVerified};
}
function keep(map, d, backupId) { const list = map.get(d.id) || []; list.push({...d, backupId}); map.set(d.id, list); }
/** Estado de respaldo de un documento para la interfaz (informativo). Sin huella no hay «comprobado». */
export function docBackupState(doc, cov, fp = null) {
  if (!cov) return 'elegible';
  if (fp && (cov.verified.get(doc.id) || []).some(e => coversDoc(e, doc, fp))) return 'comprobado';
  if (fp && (cov.generated.get(doc.id) || []).some(e => coversDoc({...e, snapshotId: e.snapshotId || 'generado'}, doc, fp))) return 'generado';
  return 'elegible';
}
/** Huella INFORMATIVA (interfaz): ficha canónica exacta + SHA DECLARADO de la copia. La retirada nunca la usa. */
export async function declaredFingerprint(doc) {
  return {id: doc.id, rev: doc.rev, metaSha256: await docMetaSha256(doc), copySha256: doc.copy && !doc.copyCorrupt ? doc.copySha256 : null,
    thumbSha256: !doc.copy && doc.thumb ? await sha256Blob(doc.thumb) : null, declared: true};
}
/** Días de referencia (informativa) de una comprobación de respaldo. No autoriza nada por sí misma. */
export const BACKUP_EVIDENCE_REFERENCE_DAYS = 30;
/** Estado de respaldo de una foto, DERIVADO de evidencia local (ya no se escribe en la foto; 1.6.1). */
export function photoBackupState(p, cov) {
  if (!p) return 'local';
  if (!p.blob) return 'no-disponible';
  const v = cov?.photosVerified.get(p.id);
  const sha = localFileSha(p);   // huella de los bytes de ESTE teléfono (igual a sha256 en los formatos actuales)
  if (v && v.sha256 === sha) return 'confirmada';
  if (p.restoredAt) return 'restaurada';
  if (cov?.photosGenerated.has(p.id) && [null, sha].includes(cov.photosGenerated.get(p.id))) return 'exportada';
  if ((p.exports || []).length) return 'exportada';   // registro histórico (≤ 1.6.0) de un ZIP generado
  return 'local';
}
/** Campos de una foto que solo describen el respaldo LOCAL: nunca se envían ni se toman del servidor. */
export const LOCAL_PHOTO_FIELDS = Object.freeze(['backupState', 'exports', 'confirmedAt', 'restoredAt', 'blobSha']);

/* ---------- Huella del contenido evaluado y autorización ----------
   La autorización de retirada queda ligada a: identidad (usuario + entorno + servidor), equipo, generación de sesión
   (`epoch`), generación de datos (`gen`, se incrementa en la MISMA transacción de cada escritura relevante) y una huella
   síncrona del contenido (`stamp`, que también detecta escrituras de pestañas con código anterior). */
export const AUTH_TTL_MS = 5 * 60 * 1000;
export const STAMP_STORES = ['visits', 'findings', 'followups', 'photos', 'documents', 'backups', 'outbox', 'syncState'];
/** Configuración que forma parte de lo que se retira o decide la retirada. */
export const isGuardedSetting = k => ['deviceOwner', 'localLock', 'deviceId', 'docFolderLegacy'].includes(k) || String(k).startsWith('docFolder');
export function stamp(snap) {
  let h1 = 0xdeadbeef ^ 0x5f0, h2 = 0x41c6ce57 ^ 0x161;
  const feed = str => { for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } };
  for (const name of STAMP_STORES) { feed(`|${name}|`); for (const v of snap[name] || []) { feed(canonicalJson(v)); feed('\n'); } }
  feed('|settings|');
  for (const s of (snap.settings || []).filter(s => isGuardedSetting(s.key)).sort((a, b) => String(a.key).localeCompare(String(b.key)))) { feed(String(s.key)); feed(canonicalJson(s.value)); feed('\n'); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
/** Motivo por el que una autorización NO sirve (o null). Se evalúa dentro de la transacción de borrado. */
export function authProblem(auth, {authId, now = Date.now(), ownerKey: key, deviceId, epoch, sessionEnded, gen, stampNow}) {
  if (!auth) return 'no hay una autorización de retirada vigente (prepará la retirada de nuevo)';
  if (!authId || auth.id !== authId) return 'la autorización no corresponde a este flujo';
  if (auth.usedAt) return 'la autorización ya se usó';
  if (!(now < Date.parse(auth.expiresAt))) return 'la autorización venció (vale 5 minutos)';
  if (!key || auth.ownerKey !== key) return 'la identidad del equipo cambió';
  if (!deviceId || auth.deviceId !== deviceId) return 'la autorización es de otro equipo';
  if (!epoch || sessionEnded || auth.epoch !== epoch) return 'la sesión cambió o se cerró';
  if (auth.gen !== gen) return 'los datos cambiaron después de autorizar';
  if (auth.stamp !== stampNow) return 'el contenido cambió después de autorizar';
  return null;
}

/* ---------- Evaluación de la retirada de datos ----------
   snap: {visits, findings, followups, photos, documents, outbox, syncState, backups}; ctx: {mode, drafts, currentKey,
   evidence, local}. mode 'preview' (interfaz, antes del flujo): registros, fotos, cola y formularios con las mismas
   reglas; documentos y confirmaciones de originales completables se informan (se comprueban en el flujo).
   mode 'final' (autorización y transacción de borrado): exige evidencia completa de cada documento propio.
   Devuelve {ok, blockers:[{kind, store, id, reason}], counts, preserved, toVerify, completable}. */
export const SYNCED_STORES = ['visits', 'findings', 'followups', 'photos'];
export function evaluateRemoval(snap, ctx = {}) {
  const final = ctx.mode === 'final', key = ctx.currentKey || null;
  const blockers = [], add = (kind, store, id, reason) => blockers.push({kind, store, id, reason});
  const preserved = [], toVerify = [], completable = [];
  if (!key) add('identidad', 'settings', 'deviceOwner', 'sin identidad dueña de los datos');
  const sync = new Map((snap.syncState || []).map(s => [s.key, s]));
  for (const o of snap.outbox || []) add('cola', o.store, o.id, o.status === 'conflicto' ? 'conflicto sin resolver' : o.status === 'error' ? 'error al enviar' : 'pendiente de enviar');
  const queued = new Set((snap.outbox || []).map(o => o.key));
  for (const name of SYNCED_STORES) for (const r of snap[name] || []) {
    const k = `${name}:${r.id}`; if (queued.has(k)) continue;
    if (name === 'photos' && isHeld(r)) { add('sin-confirmar', name, r.id, 'foto solo en este equipo: no se eligió subirla'); continue; }
    const s = sync.get(k);
    if (s?.status !== 'sincronizado') { add('sin-confirmar', name, r.id, 'sin confirmación del servidor'); continue; }
    if (!validRev(s.remoteRev)) { add('sin-confirmar', name, r.id, 'confirmación del servidor sin revisión válida'); continue; }
    if (!Number.isInteger(r.rev)) { add('sin-confirmar', name, r.id, 'revisión local no válida'); continue; }
    if (s.remoteRev < r.rev) { add('sin-confirmar', name, r.id, 'revisión local posterior a la confirmada'); continue; }
    if (name === 'photos' && r.blob) {
      // Formatos futuros: un original sin copia idéntica en la nube existe solo aquí; retirarlo lo perdería.
      if ((r.originalSha256 || r.blobSha) && isOnlyHere(r)) { add('sin-confirmar', name, r.id, 'el original está solo en este equipo (la nube tiene una copia o nada)'); continue; }
      if (!r.sha256) { add('sin-confirmar', name, r.id, 'foto sin SHA-256'); continue; }
      if (s.blob !== r.sha256) {
        if (final) add('sin-confirmar', name, r.id, s.blob ? 'el original confirmado no coincide con el del equipo' : 'original sin confirmación explícita del servidor');
        else if (s.blob) add('sin-confirmar', name, r.id, 'el original confirmado no coincide con el del equipo');
        else completable.push(r.id);   // se completa en el flujo con el protocolo existente (HEAD del original)
      }
    }
  }
  for (const id of ctx.drafts || []) add('borrador', 'formularios', id, 'formulario sin guardar');
  const evidence = (ctx.evidence || []).filter(e => key && e.ownerKey === key && e.snapshotId);
  for (const doc of snap.documents || []) {
    // Solo se retiran los documentos con dueño confirmado = esta identidad. Cuarentena, sin dueño y de otra identidad
    // se CONSERVAN (no se borran ni se atribuyen).
    if (!key || doc.ownerKey !== key) { preserved.push({id: doc.id, visibility: docVisibility(doc, key)}); continue; }
    if (!final) { toVerify.push(doc.id); continue; }
    const fp = ctx.local?.[doc.id];
    if (!fp) { add('documento', 'documents', doc.id, 'sin comprobación local'); continue; }
    if (doc.copy && fp.copySha256 !== doc.copySha256) { add('documento', 'documents', doc.id, 'copia local dañada (SHA-256 distinto)'); continue; }
    if (!evidence.some(e => coversDoc(e, doc, fp))) { add('documento', 'documents', doc.id, doc.copy ? 'copia sin respaldo ZIP comprobado idéntico' : 'ficha sin respaldo ZIP comprobado idéntico'); continue; }
    if (doc.folderPath && !fp.folder?.ok) add('documento', 'documents', doc.id, 'original de carpeta: ' + (fp.folder?.reason || 'sin comprobar'));
  }
  const counts = {};
  for (const b of blockers) counts[b.kind] = (counts[b.kind] || 0) + 1;
  return {ok: !blockers.length, blockers, counts, preserved, toVerify, completable, mode: final ? 'final' : 'preview'};
}
export function removalMessage({counts}) {
  const parts = [], n = (k, s, p) => counts[k] ? `${counts[k]} ${counts[k] === 1 ? s : p}` : null;
  parts.push(n('cola', 'cambio sin confirmar por el servidor', 'cambios sin confirmar por el servidor'));
  parts.push(n('sin-confirmar', 'registro o foto sin confirmación verificable', 'registros o fotos sin confirmación verificable'));
  parts.push(n('borrador', 'formulario sin guardar', 'formularios sin guardar'));
  parts.push(n('documento', 'documento sin respaldo comprobado idéntico', 'documentos sin respaldo comprobado idéntico'));
  parts.push(n('identidad', 'problema de identidad', 'problemas de identidad'));
  const list = parts.filter(Boolean);
  return list.length ? `No se pueden retirar los datos de este equipo: ${list.join(', ')}.` : '';
}

/* ---------- Respaldo: tipos MIME, extensiones y firmas ---------- */
export const MIME_EXT = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf'};
export const extOf = type => MIME_EXT[String(type || '').toLowerCase()] || null;
/** Firma de los primeros bytes: el contenido debe ser del tipo que declara (P2-03). */
export function sniffMime(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const s = (i, txt) => [...txt].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x89 && s(1, 'PNG')) return 'image/png';
  if (s(0, '%PDF-')) return 'application/pdf';
  if (s(0, 'RIFF') && s(8, 'WEBP')) return 'image/webp';
  if (s(4, 'ftyp') && (s(8, 'heic') || s(8, 'heix') || s(8, 'mif1') || s(8, 'msf1') || s(8, 'heif'))) return 'image/heic';
  return null;
}
export const sameFamily = (a, b) => a === b || (/^image\/hei[cf]$/.test(a || '') && /^image\/hei[cf]$/.test(b || ''));
/** Nombre de descarga: conserva el nombre original para trazabilidad, con la extensión REAL del archivo entregado. */
export function downloadName(doc, fileType) {
  const original = String(doc?.originalName || 'documento');
  const base = original.replace(/\.[A-Za-z0-9]{1,5}$/, '') || 'documento', ext = extOf(fileType);
  if (!ext) return original;
  const origExt = (original.match(/\.([A-Za-z0-9]{1,5})$/) || [])[1]?.toLowerCase();
  const isCopy = fileType && doc?.originalType && !sameFamily(fileType, doc.originalType);
  if (isCopy) return `${base}_copia.${ext}`;   // PNG → copia JPEG: «nombre_copia.jpg» (el original sigue en la ficha)
  return origExt && (origExt === ext || (ext === 'jpg' && origExt === 'jpeg')) ? original : `${base}.${ext}`;
}
/** Ruta segura dentro del ZIP: relativa, sin «..», sin unidad ni barra inicial. */
export const safeZipPath = p => typeof p === 'string' && p.length > 0 && p.length < 300 && !/^([A-Za-z]:|[\\/])/.test(p) && !p.split(/[\\/]/).includes('..') && !/[\u0000-\u001f]/.test(p);
