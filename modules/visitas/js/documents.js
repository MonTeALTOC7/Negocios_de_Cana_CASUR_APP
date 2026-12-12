/* Soportes documentales de Visitas (solicitudes, reservas, entregas, actas, atenciones).
   - Copia optimizada para la app: imágenes de documentos se reducen a ~150–500 KB por página (JPEG, lado mayor
     ≤ 1800 px, calidad decreciente hasta entrar en el límite). Los PDF no se recomprimen (no hay librerías
     externas): se guardan tal cual si caben en el límite de la copia; si no, solo en la carpeta local.
   - Carpeta local del dispositivo (File System Access API, Chrome/Edge de escritorio): el ORIGINAL se guarda allí
     con nombre trazable; la app guarda el identificador de la carpeta y el SHA-256 del original.
   - Modos: «app» (solo copia optimizada), «carpeta» (solo original en la carpeta; la app guarda metadatos y una
     miniatura si es imagen) e «híbrido» (copia en la app + original en la carpeta).
   - Almacén local «documents» (no se sincroniza todavía: ver infra/visitas/DOCUMENTOS_WORK.md). Nada se borra
     automáticamente: retirar un documento es lógico y reversible. */
import * as store from './store.js';
import {sha256} from './photos.js';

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

/* ---------- Estado de almacenamiento (indicadores compactos) ----------
   La sincronización DOCUMENTAL es independiente de la del registro: una solicitud o su reserva pueden estar
   sincronizadas mientras sus documentos siguen solo en este equipo. Hoy no está habilitada (propuesta en
   infra/visitas/DOCUMENTOS_WORK.md); cuando lo esté, `remote.state` de cada documento alimenta estos mismos
   indicadores sin cambiar la interfaz. */
export const DOC_SYNC = {enabled: false};
export const DOC_SYNC_LABELS = {'no-habilitada': 'Sincronización documental no habilitada', pendiente: 'Documento pendiente de sincronizar', sincronizado: 'Documento sincronizado', error: 'Error al sincronizar el documento'};
/** Estado puro de un documento: dónde está, si va en el respaldo ZIP y su sincronización documental. */
export function docStatus(doc, {sync = DOC_SYNC} = {}) {
  const inApp = !!doc?.copy, inFolder = !!doc?.folderPath;
  const state = !sync.enabled ? 'no-habilitada' : ['pendiente', 'sincronizado', 'error'].includes(doc?.remote?.state) ? doc.remote.state : 'pendiente';
  return {local: inApp || inFolder || !!doc?.thumb, inApp, inFolder, inBackup: inApp, backupMetaOnly: !inApp, sync: state, syncLabel: DOC_SYNC_LABELS[state]};
}
/** Resumen de una lista (para la cabecera de la tarjeta). */
export function docsSummary(docs, opts) {
  const st = docs.map(d => docStatus(d, opts));
  return {count: docs.length, local: st.filter(s => s.local).length, inBackup: st.filter(s => s.inBackup).length, inFolder: st.filter(s => s.inFolder).length, sync: st.length ? st.every(s => s.sync === st[0].sync) ? st[0].sync : 'mixto' : (opts?.sync || DOC_SYNC).enabled ? 'pendiente' : 'no-habilitada'};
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

/* ---------- Carpeta local (File System Access API) ---------- */
export const folderSupported = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
export async function folderHandle() { return store.getSetting('docFolder', null); }
export async function chooseFolder() {
  if (!folderSupported()) throw Error('Este navegador no permite elegir una carpeta local. Usá el modo «Copia optimizada en la app».');
  const h = await window.showDirectoryPicker({id: 'casur-visitas-documentos', mode: 'readwrite'});
  await store.setSetting('docFolder', h); return h;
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
export async function readFromFolder(path) {
  const h = await folderHandle(); if (!h) throw Error('No hay carpeta local configurada en este dispositivo.');
  if (await folderPermission(h, true) !== 'granted') throw Error('Sin permiso para leer la carpeta local.');
  const [dir, name] = path.split('/'), sub = await h.getDirectoryHandle(dir), fh = await sub.getFileHandle(name);
  return fh.getFile();
}

/* ---------- Registro ---------- */
/** Agrega un documento vinculado a un registro (p. ej. una solicitud y, si corresponde, su reserva o entrega). */
export async function addDocument(file, {recordStore, recordId, reservationId = null, deliveryId = null, docTypeId = 'otro', title = '', mode = 'app', producer = null, author = ''}) {
  if (!file) throw Error('Elegí un archivo.');
  if (!isPdf(file) && !/^image\//.test(file.type)) throw Error('Formato no admitido: usá una foto del documento o un PDF.');
  if ((mode === 'carpeta' || mode === 'hibrido') && !folderSupported()) throw Error('La carpeta local no está disponible en este navegador.');
  const now = new Date().toISOString(), originalSha256 = await sha256(file);
  const doc = {id: store.newId('documento'), schema: 1, recordStore, recordId, reservationId, deliveryId, docType: docTypeId, title: title.trim() || docType(docTypeId).label,
    mode, producerCode: producer?.code ?? null, producerName: producer?.name ?? '', author, createdAt: now, updatedAt: now, rev: 1,
    originalName: file.name, originalType: file.type || (isPdf(file) ? 'application/pdf' : ''), originalSize: file.size, originalSha256,
    copy: null, copyType: null, copySize: 0, copySha256: null, thumb: null, folderPath: null, pages: 1, warnings: []};
  if (mode !== 'carpeta') {
    if (isPdf(file)) {
      if (file.size <= PDF_COPY_LIMIT) Object.assign(doc, {copy: file, copyType: 'application/pdf', copySize: file.size, copySha256: originalSha256});
      else if (mode === 'app') throw Error(`El PDF pesa ${(file.size / 1048576).toFixed(1)} MB: supera el límite de la copia (${PDF_COPY_LIMIT / 1048576} MB). Guardalo en la carpeta local o fotografiá las páginas.`);
      else doc.warnings.push('PDF grande: solo se conserva el original en la carpeta local.');
    } else {
      const o = await optimizeImage(file); if (!o) throw Error('No se pudo leer la imagen del documento.');
      Object.assign(doc, {copy: o.blob, copyType: 'image/jpeg', copySize: o.blob.size, copySha256: await sha256(o.blob), copyWidth: o.width, copyHeight: o.height});
      if (o.blob.size > COPY_TARGET.max) doc.warnings.push('La copia supera 500 KB: el documento tiene mucho detalle.');
    }
  }
  if (!isPdf(file)) doc.thumb = await thumbOf(file);
  if (mode === 'carpeta' || mode === 'hibrido') doc.folderPath = await writeToFolder(await folderHandle(), folderName(doc, file), file);
  await store.put('documents', doc);
  return doc;
}
export async function documentsOf(recordStore, recordId) {
  return (await store.all('documents')).filter(d => d.recordStore === recordStore && d.recordId === recordId && !d.removedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function removeDocument(id, by = '') {
  return store.update('documents', id, cur => cur && {...cur, removedAt: new Date().toISOString(), removedBy: by, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1});
}
export async function restoreDocument(id) {
  return store.update('documents', id, cur => { if (!cur) return null; const {removedAt, removedBy, ...rest} = cur; return {...rest, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1}; });
}
/** Archivo para abrir/descargar: la copia de la app o, si no hay, el original de la carpeta local. */
export async function documentFile(doc) {
  if (doc.copy) return doc.copy;
  if (doc.folderPath) return readFromFolder(doc.folderPath);
  throw Error('Este documento no tiene copia en el teléfono.');
}
