/* Reglas PURAS del archivo de una fotografía (UX05 F0 · cliente tolerante). Sin DOM, sin base de datos, sin red.

   Semántica de los campos (docs/VISITAS_UX05_F0_F1.md § 3):
     HISTÓRICA (≤ 1.10.0)   sha256 = huella del ORIGINAL, que es también el archivo remoto. No existe `originalSha256`.
     FUTURA (F3/F4)         sha256 = huella del ARCHIVO REMOTO (una copia optimizada) y `originalSha256` = huella del
                            original, que puede estar solo en el teléfono que tomó la foto. `cloudPolicy: 'local'`:
                            por decisión del usuario no hay archivo remoto (la ficha puede venir sin `sha256`).
   F4 (1.19.0): solo cloud.js los escribe, solo en fotos NUEVAS y solo con el control de activación encendido (formats.js).
     `cloudPolicy: 'local'` + `sha256` = foto retenida: nadie decidió subirla; no entra en la cola (isHeld).
     `cloudPolicy: 'mini' | 'copia'`: `sha256` es la huella de ese archivo y `originalSha256` la del original.
     `cloudPolicy: 'original'`: se subió el original por decisión expresa; `sha256` es su huella, como en las históricas.

   Regla de oro: la huella con la que se comprueba un archivo es la de SUS bytes. Un original local nunca se sube, se
   declara ni se descarta bajo la huella de otro archivo. */
export const isLocalOnly = p => p?.cloudPolicy === 'local';
/** Huella del archivo que existe (o debe existir) en la nube; null si por decisión del usuario no hay ninguno. */
export const remoteSha = p => isLocalOnly(p) ? null : p?.sha256 || null;
/** Huella del original que entregó la cámara. */
export const originalSha = p => p?.originalSha256 || p?.sha256 || null;
/** Huella de los bytes guardados en ESTE teléfono. `blobSha` (campo local) solo existe si no son los del original. */
export const localFileSha = p => !p?.blob ? null : p.blobSha || originalSha(p);
export const originalSize = p => p?.originalSize ?? p?.size ?? null;
/** ¿Los bytes locales son exactamente el archivo remoto? Solo entonces pueden subirse. */
export const canUpload = p => !!p?.blob && !!remoteSha(p) && localFileSha(p) === remoteSha(p);
/** ¿El original de este teléfono no tiene copia idéntica en la nube? Retirarlo sin respaldo lo perdería. */
export const isOnlyHere = p => !!p?.blob && localFileSha(p) !== remoteSha(p);

/* ---------- F4 · Qué hay en la nube, por decisión de la persona ---------- */
export const MAX_COPY = 2000000;   // bytes, límite de cualquier copia (también lo comprueba la sincronización)
export const USUAL_COPY = 500000;   // bytes, tope de la copia habitual: por encima es la de más detalle
/** Foto creada con F4: su archivo no se sube solo. Las anteriores no llevan `cloudPolicy` y siguen como siempre. */
export const isManaged = p => ['local', 'mini', 'copia', 'original'].includes(p?.cloudPolicy) && !!p.sha256;
/** Retenida: nadie eligió subirla. Ni el archivo ni la ficha salen del teléfono. */
export const isHeld = p => isLocalOnly(p) && !!p.sha256;
/** Archivo que la ficha declara en la nube: null · 'mini' · 'copia' · 'original'. */
export const cloudKind = p => !remoteSha(p) ? null : !p.originalSha256 || p.originalSha256 === p.sha256 ? 'original' : p.cloudPolicy === 'mini' ? 'mini' : 'copia';
export const RANK = {mini: 1, copia: 2, original: 3};
/** Orden de calidad. La copia de más detalle se guarda como 'copia' (la entienden todas las versiones) y se distingue por su peso. */
export const isDetailed = p => cloudKind(p) === 'copia' && p.cloudSize > USUAL_COPY;
export const cloudRank = p => p === null || typeof p === 'string' ? RANK[p] || 0 : isDetailed(p) ? 2.5 : RANK[cloudKind(p)] || 0;
/** ¿Los bytes de este teléfono son el original? (no una copia descargada). */
export const hasOriginal = p => !!p?.blob && localFileSha(p) === originalSha(p);
export const hasOnlyCopy = p => !!p?.blob && !hasOriginal(p);
/** Copia descargada que ya no es el archivo de la nube (allá hay uno mejor). Un ORIGINAL local nunca lo es. */
export const isStaleCopy = p => hasOnlyCopy(p) && !!remoteSha(p) && localFileSha(p) !== remoteSha(p);
/** Guarda en una copia descargada el archivo nuevo. Devuelve null si pisaría un original. */
export function withDownloaded(cur, blob, sha) {
  if (!cur || remoteSha(cur) !== sha || (cur.blob && !isStaleCopy(cur))) return null;
  const {blobSha, ...rest} = cur;
  return {...rest, blob, ...(sha !== originalSha(cur) ? {blobSha: sha} : {})};
}
export const CLOUD_STATES = {
  'solo-local': {label: 'Solo local: está en este teléfono', short: 'Solo local'},
  pendiente: {label: 'Pendiente de subir', short: 'Pendiente'},
  mini: {label: 'Miniatura en la nube', short: 'Miniatura en la nube', tag: 'Miniatura'},
  copia: {label: 'Optimizada en la nube', short: 'Optimizada en la nube', tag: 'Optimizada'},
  original: {label: 'Original respaldado en la nube', short: 'Original respaldado', tag: 'Original'},
};
/** Lo que se muestra: además, un «pendiente» que se está enviando y un envío con error (el estado de fondo no cambia). */
export const SHOWN_STATES = {...CLOUD_STATES, sincronizando: {label: 'Sincronizando', short: 'Sincronizando'}, error: {label: 'Error al sincronizar', short: 'Error'}};
/** Estado de una foto respecto de la nube. `sync`: estado remoto · `queue`: entrada de la cola. Solo cuenta lo que el servidor
 *  confirmó: una elección sin confirmar es «pendiente». → {state, issue, was: archivo anterior que sigue en la nube, dirty} */
export function cloudState(p, sync = null, queue = null) {
  if (isLocalOnly(p) || !remoteSha(p)) return {state: 'solo-local', issue: null, was: null, dirty: false};
  const sha = remoteSha(p), known = Number.isInteger(sync?.remoteRev), at = sync?.cloud?.sha || null;
  // Sin la anotación de F4 (fotos anteriores): el servidor solo acepta la ficha si ya verificó ese archivo.
  const ok = known && (at ? at === sha : sync.blob === sha || (sync.status === 'sincronizado' && !queue));
  const issue = queue && ['error', 'conflicto'].includes(queue.status) ? queue.status : null;
  return ok ? {state: cloudKind(p), issue, was: null, dirty: !!queue} : {state: 'pendiente', issue, was: known && at && at !== sha ? sync.cloud.kind : null, dirty: false};
}
/** Estado que se muestra. `sending`: hay una sincronización en curso. */
export const shownState = (st, sending = false) => st.issue ? 'error' : st.state === 'pendiente' && sending ? 'sincronizando' : st.state;
/** Original que existe solo en este teléfono: ni en la nube ni en un respaldo comprobado (`backup`: photoBackupState). */
export const originalAtRisk = (p, st, backup) => hasOriginal(p) && !p.deletedAt && st.state !== 'original' && backup !== 'confirmada';
/* La elección de archivo viaja como un grupo: nunca se mezclan huellas de dos versiones. */
export const FILE_FIELDS = ['sha256', 'originalSha256', 'originalSize', 'cloudPolicy', 'cloudSize', 'cloudAt'];
export const fileGroup = p => Object.fromEntries(FILE_FIELDS.filter(k => p?.[k] !== undefined).map(k => [k, p[k]]));
/** Conflicto entre dos equipos: gana el archivo de más calidad; a igual calidad, el del servidor. Nunca se degrada. */
export function mergeFile(record, mine, theirs) {
  const out = {...record}; for (const k of FILE_FIELDS) delete out[k];
  return {...out, ...fileGroup(cloudRank(mine) > cloudRank(theirs) && originalSha(mine) === originalSha(theirs) ? mine : theirs)};
}

/** Une la ficha recibida con el archivo local. El archivo y la miniatura de este teléfono NUNCA se descartan: si la
 *  ficha pasó a describir otro archivo remoto, los bytes locales conservan su propia huella en `blobSha`. */
export function mergeLocalFile(incoming, local) {
  const out = {...incoming}; delete out.blob; delete out.thumb; delete out.blobSha;
  if (!local) return out;
  if (local.thumb) out.thumb = local.thumb;
  if (local.blob) {
    out.blob = local.blob;
    const h = localFileSha(local);
    if (h && h !== originalSha(out)) out.blobSha = h;
  }
  return out;
}
/** La confirmación remota vale solo para el archivo remoto que la ficha declara hoy. */
export const keepConfirmation = (state, data) => state?.blob && state.blob === remoteSha(data) ? state.blob : null;

/* ---------- Disponibilidad del archivo y reintentos ----------
   El resultado de cada descarga queda en el estado de sincronización LOCAL de la foto (`syncState.download`): no cambia
   la foto ni se envía. Antes, un 404 se pedía de nuevo en cada ciclo (cada minuto) para siempre. */
const MIN = 60000, H = 60 * MIN;
const POLICY = {
  inexistente: [10 * MIN, 1 * H, 6 * H, 24 * H],       // 404: pudo no haberse subido todavía desde el otro teléfono
  'sin-permiso': [24 * H],                              // 403: depende de las asignaciones, no del tiempo
  danado: [1 * H, 24 * H],                              // llegó, pero su huella no coincide: no se guarda
  temporal: [5, 10, 20, 40, 80, 160, 360, 360, 360, 360, 360].map(m => m * MIN),
};
/** Registro siguiente tras un intento fallido. `nextAt: null` = no se reintenta solo (sí a mano o con otra sesión). */
export function downloadFailure(prev, outcome, {sha, epoch = null, now = Date.now()}) {
  const same = prev && prev.sha === sha && prev.state === outcome && prev.epoch === epoch, attempts = same ? prev.attempts + 1 : 1;
  const wait = POLICY[outcome]?.[attempts - 1];
  return {state: outcome, sha, epoch, attempts, at: new Date(now).toISOString(), nextAt: wait ? now + wait : null};
}
/** ¿Corresponde intentar la descarga ahora? */
export function shouldDownload(p, dl, {epoch = null, now = Date.now()} = {}) {
  if (!p || (p.blob && !isStaleCopy(p)) || p.deletedAt || !remoteSha(p) || p.unavailable) return false;
  if (!dl || dl.sha !== remoteSha(p) || dl.epoch !== epoch) return true;   // otro archivo u otra sesión: se empieza de nuevo
  return dl.nextAt !== null && dl.nextAt <= now;
}
export const AVAILABILITY = {
  original: {label: 'Original en este teléfono', short: ''},
  copia: {label: 'Copia en este teléfono; el original está en el teléfono que tomó la foto', short: 'Copia'},
  'por-descargar': {label: 'Se descargará en la próxima sincronización', short: 'Por descargar', retry: true},
  temporal: {label: 'No se pudo descargar por un error temporal; se reintenta solo', short: 'Error temporal', retry: true},
  agotado: {label: 'No se pudo descargar tras varios intentos', short: 'Error de descarga', retry: true},
  inexistente: {label: 'El archivo todavía no está en la nube: falta que lo envíe el teléfono que tomó la foto', short: 'No está en la nube', retry: true},
  'sin-permiso': {label: 'Tu usuario no tiene permiso para descargar este archivo', short: 'Sin permiso', retry: true},
  danado: {label: 'El archivo recibido no coincide con su huella y no se guardó', short: 'Archivo dañado', retry: true},
  'solo-origen': {label: 'Se decidió no subirla: el original está solo en el teléfono que tomó la foto', short: 'Solo en su teléfono'},
  'sin-archivo': {label: 'La ficha no tiene un archivo asociado', short: 'Sin archivo'},
};
/** Estado del archivo en este teléfono: distingue inexistente, error temporal, sin permiso y ausencia intencional. */
export function photoAvailability(p, dl = null) {
  if (p?.blob) return localFileSha(p) === originalSha(p) ? 'original' : 'copia';
  if (isLocalOnly(p)) return 'solo-origen';
  if (!remoteSha(p)) return 'sin-archivo';
  if (!dl || dl.sha !== remoteSha(p)) return 'por-descargar';
  return dl.state === 'temporal' && dl.nextAt === null ? 'agotado' : AVAILABILITY[dl.state] ? dl.state : 'por-descargar';
}
