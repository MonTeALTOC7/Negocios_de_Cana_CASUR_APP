/* Visitas 1.6 · F0 — Protección y recuperación documental (reglas PURAS, sin IndexedDB ni red).
   Las usan store.js (dentro de la transacción de borrado), sync.js, backup.js, documents.js y la interfaz, y se prueban
   en Node sin navegador.

   Tres acciones distintas (nunca una sola «cerrar sesión que borra»):
     1. Cerrar sesión: revoca los tokens (en el servidor si hay conexión) y los quita del equipo. SIEMPRE se permite,
        aunque haya datos pendientes o la sesión haya vencido: no obliga a conservar credenciales para proteger archivos.
        Los datos quedan en el equipo, ligados a su dueño, y el equipo pasa a «acceso local bloqueado».
     2. Bloqueo de acceso local: mientras no vuelva a entrar el MISMO usuario (mismo id, entorno y servidor), la app no
        muestra registros, fotos ni documentos. Otro usuario no puede entrar (OTHER_OWNER).
     3. Retirar datos del equipo: borra lo personal SOLO si cada elemento puede recuperarse íntegramente: registros y
        fotos confirmados por el servidor; documentos confirmados por el servidor (deshabilitado en F0) o cubiertos por
        un respaldo ZIP COMPROBADO (releído y verificado por SHA-256: ficha en su revisión, copia, miniatura) y con el
        original de carpeta comprobado si existe. No hay borrado forzado.

   No bastan: cola vacía, miniatura, ruta de carpeta, existencia de ficha, ZIP generado, `markExported` ni un estado
   local «sincronizado» sin confirmación verificable. */

/** Clave de identidad: usuario + entorno + servidor. Dos claves distintas nunca comparten datos. */
export function ownerKey(o) {
  if (!o?.id) return null;
  const endpoint = String(o.endpoint || '').trim().replace(/\/+$/, '');
  return `${o.id}|${o.environment ?? o.env ?? ''}|${endpoint}`;
}
export const sameOwner = (a, b) => !!a && !!b && ownerKey(a) === ownerKey(b);

/* ---------- Procedencia y visibilidad de documentos ----------
   - ownerKey: dueño confirmado (creado con sesión, o confirmado expresamente por el técnico).
   - review: procedencia por confirmar (históricos migrados, creados sin sesión, restaurados de respaldos sin dueño o de
     un dueño distinto). Nunca se envían; nunca se muestran a otra identidad; no se atribuyen solos a nadie.
   - ownerHint: dueño probable (el del equipo al migrar o el del respaldo). Solo orienta; no da acceso a otra identidad. */
export function docVisibility(doc, currentKey) {
  if (!doc) return 'oculto';
  if (doc.ownerKey) return doc.ownerKey === currentKey ? 'propio' : 'oculto';
  // Sin dueño confirmado: visible solo para el dueño probable, o en modo local si nunca tuvo dueño probable.
  if (doc.ownerHint) return doc.ownerHint === currentKey ? 'revision' : 'oculto';
  return 'revision';   // nunca tuvo dueño probable (creado sin sesión): visible marcado, nunca se envía ni se atribuye solo
}
/** ¿Puede enviarse este documento (cuando la sincronización documental exista)? Nunca uno en revisión o ajeno. */
export function docSyncEligible(doc, currentKey) {
  return !!doc && !!currentKey && doc.ownerKey === currentKey && !doc.review && !doc.quarantine;
}

/* ---------- Cobertura de respaldos ----------
   backups[].parts[].docs  = lo que el ZIP GENERADO declara (no prueba nada: el archivo pudo no guardarse).
   backups[].verified      = lo que se comprobó releyendo los archivos: {at, owner, docs:[{id, rev, metaSha256, copySha256,
                             thumbSha256}], photos:[{id, sha256}]}. Solo esto cuenta como evidencia. */
export function coverageIndex(backups = [], currentKey = null) {
  const generated = new Map(), verified = new Map();
  for (const b of backups) {
    if (currentKey && b.ownerKey && b.ownerKey !== currentKey) continue;   // respaldos de otra identidad no cubren nada
    for (const p of b.parts || []) for (const d of p.docs || []) keep(generated, d, b.id);
    if (b.verified?.at && (!currentKey || !b.verified.ownerKey || b.verified.ownerKey === currentKey)) for (const d of b.verified.docs || []) keep(verified, d, b.id);
  }
  return {generated, verified};
}
function keep(map, d, backupId) { const list = map.get(d.id) || []; list.push({...d, backupId}); map.set(d.id, list); }
/** ¿El elemento `d` (de un respaldo) cubre el documento local `doc` en su estado actual? */
export function coversDoc(d, doc) {
  if (!d || !doc || d.id !== doc.id || (d.rev ?? 0) !== (doc.rev ?? 0)) return false;
  if (doc.copy && d.copySha256 !== doc.copySha256) return false;   // la copia local debe estar en el ZIP, con su SHA
  if (!doc.copy && doc.thumb && !d.thumbSha256) return false;      // sin copia: la miniatura es la única imagen local
  return true;
}
export function docBackupState(doc, cov) {
  if (!cov) return 'elegible';
  if ((cov.verified.get(doc.id) || []).some(d => coversDoc(d, doc))) return 'comprobado';
  if ((cov.generated.get(doc.id) || []).some(d => coversDoc(d, doc))) return 'generado';
  return 'elegible';
}

/* ---------- Evaluación de la retirada de datos ----------
   snap: {visits, findings, followups, photos, documents, outbox, syncState, backups, settings?}; ctx: {drafts, currentKey,
   deviceId, docSyncEnabled}. Devuelve {ok, blockers:[{kind, store, id, reason}], counts}. Es la MISMA función que corre
   dentro de la transacción de borrado (store.wipePersonalData), con lo leído en esa transacción: una escritura de otra
   pestaña antes del borrado se ve; una posterior encuentra el almacén vacío y se anuncia por BroadcastChannel. */
export const SYNCED_STORES = ['visits', 'findings', 'followups', 'photos'];
export function evaluateRemoval(snap, ctx = {}) {
  const blockers = [], add = (kind, store, id, reason) => blockers.push({kind, store, id, reason});
  const sync = new Map((snap.syncState || []).map(s => [s.key, s]));
  for (const o of snap.outbox || []) add('cola', o.store, o.id, o.status === 'conflicto' ? 'conflicto sin resolver' : o.status === 'error' ? 'error al enviar' : 'pendiente de enviar');
  const queued = new Set((snap.outbox || []).map(o => o.key));
  for (const name of SYNCED_STORES) for (const r of snap[name] || []) {
    const key = `${name}:${r.id}`; if (queued.has(key)) continue;
    const s = sync.get(key);
    if (s?.status !== 'sincronizado') { add('sin-confirmar', name, r.id, 'sin confirmación del servidor'); continue; }
    if ((s.remoteRev ?? 0) < (r.rev ?? 0)) { add('sin-confirmar', name, r.id, 'revisión local posterior a la confirmada'); continue; }
    if (name === 'photos' && r.blob && s.blob && s.blob !== r.sha256) add('sin-confirmar', name, r.id, 'el original confirmado no coincide con el del equipo');
  }
  for (const id of ctx.drafts || []) add('borrador', 'formularios', id, 'formulario sin guardar');
  const cov = coverageIndex(snap.backups, ctx.currentKey);
  for (const doc of snap.documents || []) {
    // Retirados (lógicamente) incluidos: su copia puede ser la única que existe.
    const s = sync.get(`documents:${doc.id}`);
    const serverOk = ctx.docSyncEnabled && s?.status === 'sincronizado' && (s.remoteRev ?? 0) >= (doc.rev ?? 0) && (!doc.copy || s.copyConfirmed === doc.copySha256);
    if (serverOk) continue;
    if (ctx.currentKey && doc.ownerKey && doc.ownerKey !== ctx.currentKey) { add('documento', 'documents', doc.id, 'documento de otra identidad'); continue; }
    // Procedencia por confirmar (review): igual que los propios, solo un respaldo comprobado lo protege.
    if (docBackupState(doc, cov) !== 'comprobado') { add('documento', 'documents', doc.id, doc.copy ? 'copia sin respaldo comprobado' : 'ficha sin respaldo comprobado'); continue; }
    if (doc.folderPath && !(doc.folderVerified?.sha256 === doc.originalSha256 && doc.folderVerified?.device && doc.folderVerified.device === ctx.deviceId))
      add('documento', 'documents', doc.id, 'original de carpeta sin comprobar en este equipo');
  }
  const counts = {};
  for (const b of blockers) counts[b.kind] = (counts[b.kind] || 0) + 1;
  return {ok: !blockers.length, blockers, counts};
}
export function removalMessage({counts}) {
  const parts = [];
  if (counts.cola) parts.push(`${counts.cola} cambio${counts.cola === 1 ? '' : 's'} sin confirmar por el servidor`);
  if (counts['sin-confirmar']) parts.push(`${counts['sin-confirmar']} registro${counts['sin-confirmar'] === 1 ? '' : 's'} o foto${counts['sin-confirmar'] === 1 ? '' : 's'} sin confirmación verificable`);
  if (counts.borrador) parts.push(`${counts.borrador} formulario${counts.borrador === 1 ? '' : 's'} sin guardar`);
  if (counts.documento) parts.push(`${counts.documento} documento${counts.documento === 1 ? '' : 's'} sin respaldo comprobado`);
  return parts.length ? `No se pueden retirar los datos de este equipo: ${parts.join(', ')}.` : '';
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
