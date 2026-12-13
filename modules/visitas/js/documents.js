/* Soportes documentales de Visitas (solicitudes, reservas, entregas, actas, atenciones).
   - Copia optimizada para la app: imágenes de documentos se reducen a ~150–500 KB por página (JPEG, lado mayor
     ≤ 1800 px, calidad decreciente hasta entrar en el límite). Los PDF no se recomprimen (no hay librerías
     externas): se guardan tal cual si caben en el límite de la copia; si no, solo en la carpeta local.
   - Carpeta local del dispositivo (File System Access API, Chrome/Edge de escritorio): el ORIGINAL se guarda allí
     con nombre trazable; la app guarda el identificador de la carpeta y el SHA-256 del original.
   - Modos: «app» (solo copia optimizada), «carpeta» (solo original en la carpeta; la app guarda metadatos y una
     miniatura si es imagen) e «híbrido» (copia en la app + original en la carpeta).
   - Almacén local «documents» (no se sincroniza todavía: ver infra/visitas/DOCUMENTOS_WORK.md). Nada se borra
     automáticamente: retirar un documento es lógico y reversible.
   - 1.6 F0: cada documento lleva su procedencia (`ownerKey` = usuario + entorno + servidor). Los creados sin sesión,
     los históricos y los restaurados sin dueño quedan «en revisión»: no se muestran a otra identidad, no se envían y
     solo el técnico los confirma como propios. La carpeta local es POR identidad; nunca se reutiliza la de otro. */
import * as store from './store.js';
import {sha256} from './photos.js';
import {ownerKey, docVisibility, docBackupState, downloadName, sniffMime, sameFamily} from './protection.js';

export const DOC_TYPES = [
  {id: 'solicitud', label: 'Solicitud firmada'},
  {id: 'reserva', label: 'Comprobante de reserva SIAGRI'},
  {id: 'entrega', label: 'Comprobante de entrega'},
  {id: 'acta', label: 'Acta o minuta'},
  {id: 'informe', label: 'Informe o constancia'},
  {id: 'otro', label: 'Otro documento'},
];
export const docType = id => DOC_TYPES.find(t => t.id === id) || DOC_TYPES.at(-1);
export const DOC_MODES = {app: 'Copia optimizada en la app', carpeta: 'Solo original en carpeta local', hibrido: 'Copia en la app + original en carpeta'};
export const COPY_TARGET = {min: 150 * 1024, max: 500 * 1024, maxSide: 1800};
export const PDF_COPY_LIMIT = 2.5 * 1024 * 1024;
export const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

/* ---------- Estado de almacenamiento (indicadores compactos, 1.6 F0) ----------
   Solo se declara lo VERIFICADO (H5): una ruta de carpeta, una miniatura o un ZIP generado no prueban nada.
   - Copia local verificada: la copia de la app coincide con su SHA-256 (al crearla, al abrirla o al comprobarla).
   - Original comprobado en carpeta: leído en ESTE equipo y con el SHA-256 del original registrado.
   - Respaldo comprobado: un ZIP releído desde donde se guardó contiene la ficha en su revisión y la copia con su SHA.
   La sincronización DOCUMENTAL sigue deshabilitada (DOC_SYNC.enabled = false; ver infra/visitas/DOCUMENTOS_WORK.md). */
export const DOC_SYNC = {enabled: false};
export const DOC_SYNC_LABELS = {'no-habilitada': 'Sincronización documental deshabilitada', pendiente: 'Documento pendiente de sincronizar', sincronizado: 'Documento sincronizado', error: 'Error al sincronizar el documento'};
export const DOC_LABELS = {
  'solo-ficha': 'Solo ficha', 'solo-miniatura': 'Solo miniatura', 'copia-verificada': 'Copia local verificada', 'copia-sin-verificar': 'Copia local sin verificar',
  'copia-danada': 'Copia local dañada', 'original-comprobado': 'Original comprobado en carpeta', 'original-no-encontrado': 'Original no encontrado',
  'original-sin-comprobar': 'Original en carpeta sin comprobar', 'original-distinto': 'Archivo de carpeta distinto del original',
  elegible: 'Elegible para respaldo', generado: 'Respaldo generado', comprobado: 'Respaldo comprobado', revision: 'Procedencia por confirmar',
};
/** Estado puro de un documento. ctx: {sync, deviceId, coverage (protection.coverageIndex)}. */
export function docStatus(doc, {sync = DOC_SYNC, deviceId = null, coverage = null} = {}) {
  const d = doc || {};
  const copy = !d.copy ? 'ninguna' : d.copyCorrupt ? 'danada' : d.copyVerifiedAt ? 'verificada' : 'sin-verificar';
  const fv = d.folderVerified, here = !!fv && !!deviceId && fv.device === deviceId;
  const original = !d.folderPath ? 'ninguno' : here && fv.missing ? 'no-encontrado' : here && fv.sha256 && fv.sha256 !== d.originalSha256 ? 'distinto'
    : here && fv.sha256 === d.originalSha256 ? 'comprobado' : 'sin-comprobar';
  const backup = docBackupState(d, coverage);
  const state = !sync.enabled ? 'no-habilitada' : ['pendiente', 'sincronizado', 'error'].includes(d.remote?.state) ? d.remote.state : 'pendiente';
  const tags = [];
  if (!d.ownerKey) tags.push('revision');
  if (copy === 'verificada') tags.push('copia-verificada'); else if (copy === 'sin-verificar') tags.push('copia-sin-verificar'); else if (copy === 'danada') tags.push('copia-danada');
  if (original === 'comprobado') tags.push('original-comprobado'); else if (original === 'no-encontrado') tags.push('original-no-encontrado');
  else if (original === 'distinto') tags.push('original-distinto'); else if (original === 'sin-comprobar') tags.push('original-sin-comprobar');
  if (copy === 'ninguna' && original !== 'comprobado') tags.push(d.thumb ? 'solo-miniatura' : 'solo-ficha');
  tags.push(backup);
  const local = copy === 'verificada' || original === 'comprobado';
  return {copy, original, backup, review: !d.ownerKey, thumbOnly: copy === 'ninguna' && !!d.thumb && original !== 'comprobado', local,
    inApp: copy !== 'ninguna' && copy !== 'danada', inFolder: original === 'comprobado', inBackup: backup === 'comprobado', backupMetaOnly: !d.copy,
    sync: state, syncLabel: DOC_SYNC_LABELS[state], tags, labels: tags.map(t => DOC_LABELS[t])};
}
/** Resumen de una lista (para la cabecera de la tarjeta): solo cuenta lo verificado. */
export function docsSummary(docs, opts) {
  const st = docs.map(d => docStatus(d, opts)), n = f => st.filter(f).length;
  return {count: docs.length, local: n(s => s.local), unverified: n(s => s.copy === 'sin-verificar' || s.original === 'sin-comprobar'), missing: n(s => s.original === 'no-encontrado' || s.copy === 'danada'),
    fichaOnly: n(s => s.tags.includes('solo-ficha') || s.tags.includes('solo-miniatura')), inBackup: n(s => s.inBackup), backupGenerated: n(s => s.backup === 'generado'),
    inFolder: n(s => s.inFolder), review: n(s => s.review),
    sync: st.length ? st.every(s => s.sync === st[0].sync) ? st[0].sync : 'mixto' : (opts?.sync || DOC_SYNC).enabled ? 'pendiente' : 'no-habilitada'};
}

export const isPdf = f => f?.type === 'application/pdf' || /\.pdf$/i.test(f?.name || '');
/** Calidad inicial y pasos (puro, verificable): baja la calidad y luego el tamaño hasta entrar en `max`. */
export function nextAttempt({quality, side}, size, {max = COPY_TARGET.max} = {}) {
  if (size <= max) return null;
  if (quality > 0.5) return {quality: Math.round((quality - 0.1) * 100) / 100, side};
  return side > 900 ? {quality: 0.72, side: Math.round(side * 0.8)} : null;
}

/** Copia optimizada de una imagen de documento. Devuelve {blob, width, height, quality} o null si no se puede leer. */
export async function optimizeImage(file, {max = COPY_TARGET.max, maxSide = COPY_TARGET.maxSide} = {}) {
  let bmp; try { bmp = await createImageBitmap(file, {imageOrientation: 'from-image'}); } catch { return null; }
  let attempt = {quality: 0.82, side: Math.min(maxSide, Math.max(bmp.width, bmp.height))}, out = null;
  for (let i = 0; i < 12 && attempt; i++) {
    const s = attempt.side / Math.max(bmp.width, bmp.height), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
    const blob = await c.convertToBlob({type: 'image/jpeg', quality: attempt.quality});
    out = {blob, width: w, height: h, quality: attempt.quality};
    attempt = nextAttempt(attempt, blob.size, {max});
  }
  bmp.close?.();
  // Una imagen ya liviana no se agranda: si el original es JPEG más chico que la copia, se usa el original.
  if (out && file.type === 'image/jpeg' && file.size <= out.blob.size) out = {...out, blob: file, quality: null};
  return out;
}
async function thumbOf(file) {
  try { const r = await optimizeImage(file, {max: 40 * 1024, maxSide: 360}); return r?.blob || null; } catch { return null; }
}

/* ---------- Identidad actual ---------- */
async function identity() {
  const [owner, lock, deviceId] = await Promise.all([store.getSetting('deviceOwner', null), store.getSetting('localLock', null), store.getSetting('deviceId', null)]);
  return {owner, key: ownerKey(owner), locked: !!lock, deviceId};
}

/* ---------- Carpeta local (File System Access API), por identidad ----------
   El acceso (handle) se guarda en «docFolder:<identidad>» (o «docFolder:local» sin sesión). La carpeta elegida antes de
   1.6 («docFolder») no se reutiliza sola: se ofrece como «carpeta anterior» solo a su dueño probable y solo se usa si
   el técnico la confirma y el navegador concede el permiso. Nunca se borran archivos del sistema. */
export const folderSupported = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
const folderKey = key => 'docFolder:' + (key || 'local');
export async function folderHandle() { const {key} = await identity(); return store.getSetting(folderKey(key), null); }
export async function chooseFolder() {
  if (!folderSupported()) throw Error('Este navegador no permite elegir una carpeta local. Usá el modo «Copia optimizada en la app».');
  const {key} = await identity();
  const h = await window.showDirectoryPicker({id: 'casur-visitas-documentos', mode: 'readwrite'});
  await store.setSetting(folderKey(key), h); return h;
}
/** Carpeta elegida antes de 1.6, si corresponde a esta identidad (dueño probable) o al modo local sin dueño. */
export async function legacyFolder() {
  const [{key}, meta, h] = await Promise.all([identity(), store.getSetting('docFolderLegacy', null), store.getSetting('docFolder', null)]);
  if (!h || !meta) return null;
  return meta.ownerHint === key || (!meta.ownerHint && !key) ? h : null;
}
/** Uso EXPLÍCITO de la carpeta anterior (el técnico la confirma; el navegador pide permiso). No mueve ni borra archivos. */
export async function adoptLegacyFolder() {
  const h = await legacyFolder(); if (!h) throw Error('No hay una carpeta anterior de esta identidad en este equipo.');
  if (await folderPermission(h, true) !== 'granted') throw Error('Sin permiso para usar la carpeta anterior.');
  const {key} = await identity(); await store.setSetting(folderKey(key), h); return h;
}
export async function folderPermission(h, ask = false) {
  if (!h?.queryPermission) return 'denied';
  let p = await h.queryPermission({mode: 'readwrite'}); if (p === 'prompt' && ask) p = await h.requestPermission({mode: 'readwrite'});
  return p;
}
const clean = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'documento';
/** Nombre trazable del original en la carpeta: AAAA-MM-DD_tipo_productor_id.ext */
export function folderName(doc, file) {
  const ext = (file.name.match(/\.[A-Za-z0-9]{1,5}$/) || [isPdf(file) ? '.pdf' : '.jpg'])[0].toLowerCase();
  return `${String(doc.createdAt).slice(0, 10)}_${clean(doc.docType)}_${clean(doc.producerName || 'general')}_${doc.id.slice(-8)}${ext}`;
}
async function writeToFolder(h, name, file) {
  if (await folderPermission(h, true) !== 'granted') throw Error('Sin permiso para escribir en la carpeta local.');
  const sub = await h.getDirectoryHandle('Visitas_CASUR_documentos', {create: true}), fh = await sub.getFileHandle(name, {create: true});
  const w = await fh.createWritable(); await w.write(file); await w.close();
  return `Visitas_CASUR_documentos/${name}`;
}
/** Lee un original de la carpeta de ESTA identidad, solo por ruta relativa. Devuelve el File o lanza con `code`
 *  NO_FOLDER, DENIED o MISSING. No crea ni borra nada. */
export async function readFromFolder(path) {
  const h = await folderHandle(); if (!h) throw Object.assign(Error('No hay carpeta local de este usuario configurada en este equipo.'), {code: 'NO_FOLDER'});
  if (await folderPermission(h, true) !== 'granted') throw Object.assign(Error('Sin permiso para leer la carpeta local.'), {code: 'DENIED'});
  const parts = String(path || '').split('/');
  if (parts.length !== 2 || parts.some(p => !p || p === '..')) throw Object.assign(Error('Ruta de carpeta no válida.'), {code: 'MISSING'});
  try { const sub = await h.getDirectoryHandle(parts[0]), fh = await sub.getFileHandle(parts[1]); return await fh.getFile(); }
  catch (e) { if (e?.name === 'NotFoundError' || e?.name === 'TypeMismatchError') throw Object.assign(Error('El original no se encontró en la carpeta local de este equipo.'), {code: 'MISSING'}); throw e; }
}
/** Registra una comprobación local (no cambia la revisión ni los metadatos del documento). */
async function note(id, patch) { return store.update('documents', id, cur => cur && {...cur, ...patch}).catch(() => null); }

/* ---------- Registro ---------- */
/** Agrega un documento vinculado a un registro (p. ej. una solicitud y, si corresponde, su reserva o entrega). */
export async function addDocument(file, {recordStore, recordId, reservationId = null, deliveryId = null, docTypeId = 'otro', title = '', mode = 'app', producer = null, author = ''}) {
  if (!file) throw Error('Elegí un archivo.');
  if (!isPdf(file) && !/^image\//.test(file.type)) throw Error('Formato no admitido: usá una foto del documento o un PDF.');
  if ((mode === 'carpeta' || mode === 'hibrido') && !folderSupported()) throw Error('La carpeta local no está disponible en este navegador.');
  const who = await identity();
  if (who.locked) throw Error('El acceso local está bloqueado: volvé a iniciar sesión para agregar documentos.');
  const now = new Date().toISOString(), originalSha256 = await sha256(file);
  // Con sesión: dueño confirmado. Sin sesión: «en revisión» (se confirmará expresamente al entrar).
  const doc = {id: store.newId('documento'), schema: 2, ownerKey: who.key, ownerHint: who.key, review: !who.key, provenance: who.key ? 'sesion' : 'sin-sesion', env: who.owner?.environment ?? null, recordStore, recordId, reservationId, deliveryId, docType: docTypeId, title: title.trim() || docType(docTypeId).label,
    mode, producerCode: producer?.code ?? null, producerName: producer?.name ?? '', author, createdAt: now, updatedAt: now, rev: 1,
    originalName: file.name, originalType: file.type || (isPdf(file) ? 'application/pdf' : ''), originalSize: file.size, originalSha256,
    copy: null, copyType: null, copySize: 0, copySha256: null, copyVerifiedAt: null, thumb: null, folderPath: null, folderDevice: null, folderVerified: null, pages: 1, warnings: []};
  if (mode !== 'carpeta') {
    if (isPdf(file)) {
      if (file.size <= PDF_COPY_LIMIT) Object.assign(doc, {copy: file, copyType: 'application/pdf', copySize: file.size, copySha256: originalSha256, copyVerifiedAt: now});
      else if (mode === 'app') throw Error(`El PDF pesa ${(file.size / 1048576).toFixed(1)} MB: supera el límite de la copia (${PDF_COPY_LIMIT / 1048576} MB). Guardalo en la carpeta local o fotografiá las páginas.`);
      else doc.warnings.push('PDF grande: solo se conserva el original en la carpeta local.');
    } else {
      const o = await optimizeImage(file); if (!o) throw Error('No se pudo leer la imagen del documento.');
      Object.assign(doc, {copy: o.blob, copyType: o.blob.type || 'image/jpeg', copySize: o.blob.size, copySha256: await sha256(o.blob), copyVerifiedAt: now, copyWidth: o.width, copyHeight: o.height});
      if (o.blob.size > COPY_TARGET.max) doc.warnings.push('La copia supera 500 KB: el documento tiene mucho detalle.');
    }
  }
  if (!isPdf(file)) doc.thumb = await thumbOf(file);
  if (mode === 'carpeta' || mode === 'hibrido') {
    const h = await folderHandle(); if (!h) throw Error('Elegí primero la carpeta local de este usuario.');
    doc.folderPath = await writeToFolder(h, folderName(doc, file), file);
    doc.folderDevice = who.deviceId; doc.folderVerified = {device: who.deviceId, sha256: originalSha256, at: now, missing: false};
  }
  await store.put('documents', doc);
  return doc;
}
/** Documentos visibles de un registro para la identidad actual (los de otra identidad nunca se muestran). */
export async function documentsOf(recordStore, recordId) {
  const {key, locked} = await identity(); if (locked) return [];
  return (await store.all('documents')).filter(d => d.recordStore === recordStore && d.recordId === recordId && !d.removedAt && docVisibility(d, key) !== 'oculto')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
/** Documentos en revisión visibles para esta identidad (procedencia por confirmar). */
export async function reviewDocuments() {
  const {key, locked} = await identity(); if (locked) return [];
  return (await store.all('documents')).filter(d => !d.ownerKey && docVisibility(d, key) === 'revision');
}
/** El técnico confirma EXPRESAMENTE que un documento en revisión es suyo. Nunca se hace solo. */
export async function confirmOwnership(id) {
  const {key, owner} = await identity(); if (!key) throw Error('Iniciá sesión para confirmar la procedencia.');
  return store.update('documents', id, cur => {
    if (!cur || cur.ownerKey || docVisibility(cur, key) !== 'revision') throw Error('Este documento no puede confirmarse con este usuario.');
    const now = new Date().toISOString();
    return {...cur, ownerKey: key, review: false, provenance: 'confirmado', env: cur.env ?? owner?.environment ?? null, confirmedOwnerAt: now, updatedAt: now, rev: (cur.rev || 0) + 1};
  });
}
export async function removeDocument(id, by = '') {
  return store.update('documents', id, cur => cur && {...cur, removedAt: new Date().toISOString(), removedBy: by, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1});
}
export async function restoreDocument(id) {
  return store.update('documents', id, cur => { if (!cur) return null; const {removedAt, removedBy, ...rest} = cur; return {...rest, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1}; });
}
/** Comprueba la copia de la app contra su SHA-256 y lo registra (copyVerifiedAt o copyCorrupt). */
export async function verifyCopy(doc) {
  if (!doc?.copy) return null;
  const ok = !!doc.copySha256 && await sha256(doc.copy) === doc.copySha256, at = new Date().toISOString();
  await note(doc.id, ok ? {copyVerifiedAt: at, copyCorrupt: false} : {copyVerifiedAt: null, copyCorrupt: true});
  return ok;
}
/** Comprueba el original en la carpeta de este equipo (existencia y SHA-256). No lo presenta si no coincide. */
export async function verifyOriginal(doc) {
  if (!doc?.folderPath) return null;
  const {deviceId} = await identity(), at = new Date().toISOString();
  let file;
  try { file = await readFromFolder(doc.folderPath); }
  catch (e) { if (e.code === 'MISSING') await note(doc.id, {folderVerified: {device: deviceId, sha256: null, at, missing: true}}); throw e; }
  const sha = await sha256(file);
  await note(doc.id, {folderVerified: {device: deviceId, sha256: sha, at, missing: false}});
  if (sha !== doc.originalSha256) throw Object.assign(Error('El archivo de la carpeta no coincide con el original registrado (SHA-256 distinto): no se abre.'), {code: 'MISMATCH'});
  return file;
}
/** Comprueba todas las copias locales (por ejemplo, antes de retirar datos o generar un respaldo). */
export async function verifyDocuments({onProgress = () => {}} = {}) {
  const docs = (await store.all('documents')).filter(d => d.copy), out = {ok: 0, corrupt: []};
  for (let i = 0; i < docs.length; i++) { onProgress({done: i, total: docs.length}); if (await verifyCopy(docs[i])) out.ok++; else out.corrupt.push(docs[i].id); }
  return out;
}
/**
 * Archivo para abrir o descargar, SIEMPRE verificado: la copia de la app (SHA de la copia) o el original de la carpeta
 * de este equipo (existencia y SHA del original). Devuelve {file, name, source}. `name` conserva el nombre original
 * con la extensión real (una copia JPEG de un PNG se descarga como «nombre_copia.jpg»).
 */
export async function openDocument(doc) {
  if (doc.copy) {
    if (!await verifyCopy(doc)) throw Object.assign(Error('La copia guardada en la app está dañada (SHA-256 distinto): no se abre.'), {code: 'CORRUPT'});
    const head = new Uint8Array(await doc.copy.slice(0, 16).arrayBuffer()), sniff = sniffMime(head), type = doc.copyType || doc.copy.type;
    if (sniff && !sameFamily(sniff, type)) throw Object.assign(Error('La copia no corresponde al tipo declarado: no se abre.'), {code: 'CORRUPT'});
    const file = doc.copy.type === type ? doc.copy : doc.copy.slice(0, doc.copy.size, type);
    return {file, name: downloadName(doc, type), source: 'copia'};
  }
  if (doc.folderPath) { const file = await verifyOriginal(doc); return {file, name: downloadName(doc, doc.originalType || file.type), source: 'original'}; }
  throw Object.assign(Error(doc.thumb ? 'Solo hay una miniatura de este documento en este equipo.' : 'Solo hay la ficha de este documento en este equipo.'), {code: 'NO_FILE'});
}
/** Compatibilidad: solo el archivo (verificado). */
export async function documentFile(doc) { return (await openDocument(doc)).file; }
/**
 * Revinculación EXPLÍCITA desde la carpeta de esta identidad: recorre «Visitas_CASUR_documentos», calcula el SHA-256 de
 * cada archivo y registra la comprobación de los documentos cuyo original coincide. Los archivos que no coinciden con
 * ningún documento solo se informan (recuperación manual posterior): nada se adopta ni se crea en silencio.
 */
export async function relinkFromFolder({onProgress = () => {}} = {}) {
  const h = await folderHandle(); if (!h) throw Error('Elegí primero la carpeta local de este usuario.');
  if (await folderPermission(h, true) !== 'granted') throw Error('Sin permiso para leer la carpeta local.');
  const {key, deviceId} = await identity(), sub = await h.getDirectoryHandle('Visitas_CASUR_documentos').catch(() => null);
  if (!sub) return {matched: [], unmatched: [], scanned: 0};
  const docs = (await store.all('documents')).filter(d => docVisibility(d, key) !== 'oculto' && d.originalSha256), bySha = new Map();
  for (const d of docs) bySha.set(d.originalSha256, [...(bySha.get(d.originalSha256) || []), d]);
  const out = {matched: [], unmatched: [], scanned: 0}, at = new Date().toISOString();
  for await (const [name, fh] of sub.entries()) {
    if (fh.kind !== 'file') continue;
    out.scanned++; onProgress({scanned: out.scanned});
    const sha = await sha256(await fh.getFile()), list = bySha.get(sha) || [];
    if (!list.length) { out.unmatched.push({name, sha256: sha}); continue; }
    for (const d of list) { await note(d.id, {folderVerified: {device: deviceId, sha256: sha, at, missing: false}, ...(d.folderPath ? {} : {relinkCandidate: `Visitas_CASUR_documentos/${name}`})}); out.matched.push({id: d.id, name}); }
  }
  return out;
}
