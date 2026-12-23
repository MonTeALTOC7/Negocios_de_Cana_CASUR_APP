/* F4 · Subida selectiva: qué archivo de cada foto NUEVA va a la nube, por decisión expresa de la persona.
   - Nada se sube solo: una foto nueva queda en este teléfono («retenida») hasta que se elige miniatura, copia u original.
   - El original de este teléfono no se modifica, recorta ni reemplaza: la copia es OTRO archivo.
   - La copia elegida se guarda aparte hasta que el servidor la confirma (volver a comprimir daría otros bytes y otra huella).
   - Las fotos anteriores a F4 y sus cargas en cola no pasan por aquí.
   La elección, la cola y la copia se escriben en UNA transacción: una interrupción no deja nada a medias. */
import * as store from './store.js';
import {sha256} from './photos.js';
import {WRITES} from './formats.js';
import {MAX_COPY, FILE_FIELDS, RANK, cloudRank, fileGroup, hasOriginal, isManaged, originalSha, originalSize, remoteSha} from './photo-file.js';
import {assertFits} from './edits.js';

export const KINDS = {mini: 'Miniatura', copia: 'Copia optimizada', original: 'Original'};
export const copyKey = id => 'copia:' + id;   // en syncState: solo de este teléfono, nunca se envía
const MAX_ORIGINAL = 25 * 1024 * 1024, MINI = {side: 480, max: 60000}, COPY = {side: 2560, max: MAX_COPY};

/** JPEG derecho (orientación aplicada) de hasta `max` bytes y más liviano que el original. null: formato que no se puede leer. */
async function encode(blob, {side, max}) {
  let bmp; try { bmp = await createImageBitmap(blob, {imageOrientation: 'from-image'}); } catch { return null; }
  const c = document.createElement('canvas');
  try {
    let scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    for (let round = 0; round < 6; round++, scale *= .75) {
      c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
      const g = c.getContext('2d'); if (!g) throw Error('memoria'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
      for (const q of [.86, .78, .68, .58]) { const out = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (!out) throw Error('memoria'); if (out.size <= max && out.size < blob.size) return out; }
    }
    throw Error('liviana');
  } finally { bmp.close?.(); c.width = c.height = 0; }
}
/** Archivo derivado que se subiría. Lanza con un motivo comprensible; nunca devuelve el original en su lugar. */
export async function derivedFile(photo, kind) {
  let out; try { out = await encode(photo.blob, kind === 'mini' ? MINI : COPY); }
  catch (e) { throw Error(e.message === 'liviana' ? 'Esta foto ya pesa menos que una copia: podés elegir el original' : 'El teléfono no tuvo memoria para preparar la copia: el original sigue intacto'); }
  if (!out) throw Error('Este teléfono no puede leer el formato de la foto para reducirla: queda guardada aquí y podés elegir el original');
  return out;
}
/** Archivo que el servidor ya confirmó para esta foto: null · 'mini' · 'copia' · 'original'. */
const confirmedKind = sync => Number.isInteger(sync?.remoteRev) ? sync.cloud?.kind || null : null;
/** ¿Por qué NO se puede elegir `kind`? null = se puede. Nunca se cambia un archivo de la nube por uno de menor calidad. */
export function choiceProblem(p, kind, sync = null) {
  if (!p || p.deletedAt) return 'La foto está en la papelera';
  if (!isManaged(p)) return 'Es una foto anterior: su original se sube como siempre';
  if (!hasOriginal(p)) return 'El original está en otro teléfono: se elige desde allá';
  if (kind !== 'original' && !WRITES.optimizedCopies) return 'La subida de copias está desactivada';
  if (kind === 'original' && originalSize(p) > MAX_ORIGINAL) return 'El original supera los 25 MB que acepta el servidor';
  const has = confirmedKind(sync); if (has && RANK[kind] <= cloudRank(has)) return has === kind ? `${KINDS[kind]}: ya está en la nube` : 'En la nube ya hay un archivo mejor';
  return null;
}
/** Elige qué subir de cada foto. Devuelve {done, bytes, skipped: [{id, reason}]}. Un problema con una no detiene las demás. */
export async function chooseCloud(ids, kind, {onProgress = () => {}} = {}) {
  if (!KINDS[kind]) throw Error('Elección no válida');
  const out = {done: 0, bytes: 0, skipped: []};
  for (const [i, id] of [...new Set(ids)].entries()) {
    onProgress(i + 1, ids.length);
    try {
      const p = await store.get('photos', id), why = choiceProblem(p, kind, await store.get('syncState', 'photos:' + id)); if (why) throw Error(why);
      const own = originalSha(p); if (await sha256(p.blob) !== own) throw Error('El archivo de este teléfono no coincide con su huella: no se sube');
      const file = kind === 'original' ? null : await derivedFile(p, kind), sha = file ? await sha256(file) : own, size = file ? file.size : p.blob.size;
      await store.updateMany([['photos', id], ['syncState', 'photos:' + id], ['syncState', copyKey(id)]], ([cur, sync, saved]) => {
        const no = choiceProblem(cur, kind, sync); if (no) throw Error(no); if (originalSha(cur) !== own) throw Error('La foto cambió mientras se preparaba: probá de nuevo');
        const next = {...cur, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1}; for (const k of FILE_FIELDS) delete next[k];
        Object.assign(next, {sha256: sha, cloudPolicy: kind, cloudSize: size, cloudAt: next.updatedAt}, file ? {originalSha256: own, originalSize: originalSize(cur)} : {});
        // `prev`: lo que la nube tiene hoy, para poder cancelar mientras no se envió.
        return [['photos', assertFits('photos', next)], ['syncState', {key: copyKey(id), sha, kind, blob: file, at: next.updatedAt, prev: confirmedKind(sync) && remoteSha(cur) === sync.cloud.sha ? fileGroup(cur) : saved?.prev || null}]];
      });
      out.done++; out.bytes += size;
    } catch (e) { if (['STALE_TAB', 'STALE_SESSION'].includes(e.code)) throw e; out.skipped.push({id, reason: e.message}); }
  }
  return out;
}
/** Cancela una subida que el servidor todavía no confirmó. La foto vuelve a quedar solo aquí (o con el archivo que ya tenía en la nube). */
export async function cancelCloud(id) {
  await store.updateMany([['photos', id], ['syncState', 'photos:' + id], ['syncState', copyKey(id)]], ([p, sync, saved]) => {
    if (!p || !isManaged(p) || !remoteSha(p) || !hasOriginal(p)) throw Error('No hay una subida para cancelar');
    const has = confirmedKind(sync); if (has && sync.cloud.sha === remoteSha(p)) throw Error('Ya está en la nube: no se puede cancelar');
    if (has && !saved?.prev) throw Error('Ya hay un archivo en la nube: esperá a que termine la sincronización');
    const next = {...p, updatedAt: new Date().toISOString(), rev: (p.rev || 0) + 1}, own = originalSha(p); for (const k of FILE_FIELDS) delete next[k];
    Object.assign(next, has ? saved.prev : {sha256: own, cloudPolicy: 'local'});
    return [['photos', next], ['syncState', null, copyKey(id)], ...(has ? [] : [['outbox', null, 'photos:' + id]])];
  });
}
