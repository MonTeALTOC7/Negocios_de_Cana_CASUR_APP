/* F4 · Subida selectiva: qué archivo de cada foto NUEVA va a la nube, por decisión expresa de la persona.
   - Nada se sube solo: una foto nueva queda en este teléfono («retenida») hasta que se elige miniatura, copia u original.
   - El original de este teléfono no se modifica, recorta ni reemplaza: la copia es OTRO archivo.
   - Copia habitual: hasta 500 KB, la que alcanza para reconocer hojas, malezas y daños en pantalla. Más detalle: hasta 2.000.000 bytes.
     Las dos se guardan como 'copia': las versiones anteriores las leen igual.
   - La copia elegida se guarda aparte hasta que el servidor la confirma (volver a comprimir daría otros bytes y otra huella).
   - Las fotos anteriores a F4 y sus cargas en cola no pasan por aquí.
   La elección, la cola y la copia se escriben en UNA transacción: una interrupción no deja nada a medias. */
import * as store from './store.js';
import {sha256} from './photos.js';
import {WRITES} from './formats.js';
import {MAX_COPY, USUAL_COPY, FILE_FIELDS, RANK, cloudRank, fileGroup, hasOriginal, isManaged, originalSha, originalSize, remoteSha} from './photo-file.js';
import {assertFits} from './edits.js';

export const KINDS = {mini: 'Miniatura', copia: 'Copia optimizada', detalle: 'Copia de más detalle', original: 'Original'};
const ORDER = {...RANK, detalle: 2.5}, stored = kind => kind === 'detalle' ? 'copia' : kind;
export const copyKey = id => 'copia:' + id;   // en syncState: solo de este teléfono, nunca se envía
const MAX_ORIGINAL = 25 * 1024 * 1024;
/* Tamaño y calidad de cada copia, de mayor a menor: se queda con la primera que entra en `max`. La habitual prefiere conservar
   píxeles (2048 px de lado) con calidad ≥ 0,68 y recién después achica. */
const steps = (sides, qs) => sides.flatMap(side => qs.map(q => [side, q]));
const SPECS = {
  mini: {max: 60000, steps: steps([480, 360, 270, 200], [.86, .78, .68, .58])},
  copia: {max: USUAL_COPY, steps: [...steps([2048, 1800, 1600, 1440, 1280], [.88, .8, .74, .68]), ...steps([1280, 1120, 960, 800, 640], [.6, .5])]},
  detalle: {max: MAX_COPY, steps: steps([2560, 1920, 1440, 1080, 810], [.9, .82, .74, .64])},
};
/** JPEG derecho (orientación aplicada) de hasta `max` bytes y más liviano que el original. null: formato que no se puede leer. */
async function encode(blob, spec) {
  let bmp; try { bmp = await createImageBitmap(blob, {imageOrientation: 'from-image'}); } catch { return null; }
  const c = document.createElement('canvas'), long = Math.max(bmp.width, bmp.height); let at = 0; const tried = new Set();
  try {
    for (const [side, q] of spec.steps) {
      const s = Math.min(side, long); if (tried.has(s + '|' + q)) continue; tried.add(s + '|' + q);   // foto más chica que ese paso: ya se probó a su tamaño
      if (at !== s) { const k = s / long; c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k)); const g = c.getContext('2d'); if (!g) throw Error('memoria'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); at = s; }
      const out = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (!out) throw Error('memoria'); if (out.size <= spec.max && out.size < blob.size) return Object.assign(out, {w: c.width, h: c.height});
    }
    throw Error('liviana');
  } finally { bmp.close?.(); c.width = c.height = 0; }
}
/** Archivo derivado que se subiría. Lanza con un motivo comprensible; nunca devuelve el original en su lugar. */
export async function derivedFile(photo, kind) {
  let out; try { out = await encode(photo.blob, SPECS[kind]); }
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
  const has = confirmedKind(sync), rank = !has ? 0 : sync.cloud.sha === remoteSha(p) ? cloudRank(p) : has === 'copia' ? ORDER.detalle : RANK[has];   // sin saber cuánto pesa la que hay, se supone la mejor
  if (kind === 'detalle' && originalSize(p) <= USUAL_COPY) return 'La foto ya es liviana: alcanza con la copia habitual o el original';
  if (rank && ORDER[kind] <= rank) return rank === ORDER[kind] ? `${KINDS[kind]}: ya está en la nube` : 'En la nube ya hay un archivo mejor';
  return null;
}
/** La copia preparada es, byte por byte, la que la nube ya tiene: elegirla otra vez no aporta nada (una foto chica da lo mismo con más detalle). */
const alreadySent = (p, sync, sha) => !!confirmedKind(sync) && sync.cloud.sha === sha && remoteSha(p) === sha;
const SENT = 'En la nube ya está ese mismo archivo';
/** Prepara las copias SIN elegir ni subir nada: para ver el peso real y el ahorro antes de decidir. Devuelve {files: Map id → archivo
 *  (null: el original), before, after, skipped}. */
export async function prepareCloud(ids, kind, {onProgress = () => {}, stop = () => false} = {}) {
  const out = {files: new Map(), before: 0, after: 0, skipped: []};
  for (const [i, id] of [...new Set(ids)].entries()) {
    if (stop()) return out; onProgress(i + 1, ids.length);
    try {
      const p = await store.get('photos', id), sync = await store.get('syncState', 'photos:' + id), why = choiceProblem(p, kind, sync); if (why) throw Error(why);
      const file = kind === 'original' ? null : await derivedFile(p, kind); if (file && alreadySent(p, sync, await sha256(file))) throw Error(SENT); out.files.set(id, file); out.before += p.blob.size; out.after += (file || p.blob).size;
    } catch (e) { if (['STALE_TAB', 'STALE_SESSION'].includes(e.code)) throw e; out.skipped.push({id, reason: e.message}); }
  }
  return out;
}
/** Elige qué subir de cada foto. `files`: copias ya preparadas y mostradas (se sube exactamente esa). Devuelve {done, bytes, skipped: [{id, reason}]}. Un problema con una no detiene las demás. */
export async function chooseCloud(ids, kind, {onProgress = () => {}, files = null} = {}) {
  if (!KINDS[kind]) throw Error('Elección no válida');
  const out = {done: 0, bytes: 0, skipped: []};
  for (const [i, id] of [...new Set(ids)].entries()) {
    onProgress(i + 1, ids.length);
    try {
      const p = await store.get('photos', id), why = choiceProblem(p, kind, await store.get('syncState', 'photos:' + id)); if (why) throw Error(why);
      const own = originalSha(p); if (await sha256(p.blob) !== own) throw Error('El archivo de este teléfono no coincide con su huella: no se sube');
      const file = kind === 'original' ? null : files?.get(id) || await derivedFile(p, kind), sha = file ? await sha256(file) : own, size = file ? file.size : p.blob.size;
      await store.updateMany([['photos', id], ['syncState', 'photos:' + id], ['syncState', copyKey(id)]], ([cur, sync, saved]) => {
        const no = choiceProblem(cur, kind, sync); if (no) throw Error(no); if (originalSha(cur) !== own) throw Error('La foto cambió mientras se preparaba: probá de nuevo'); if (alreadySent(cur, sync, sha)) throw Error(SENT);
        const next = {...cur, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1}; for (const k of FILE_FIELDS) delete next[k];
        Object.assign(next, {sha256: sha, cloudPolicy: stored(kind), cloudSize: size, cloudAt: next.updatedAt}, file ? {originalSha256: own, originalSize: originalSize(cur)} : {});
        // `prev`: lo que la nube tiene hoy, para poder cancelar mientras no se envió.
        return [['photos', assertFits('photos', next)], ['syncState', {key: copyKey(id), sha, kind: stored(kind), blob: file, at: next.updatedAt, prev: confirmedKind(sync) && remoteSha(cur) === sync.cloud.sha ? fileGroup(cur) : saved?.prev || null}]];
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
