/* Reglas PURAS del archivo de una fotografía (UX05 F0 · cliente tolerante). Sin DOM, sin base de datos, sin red.

   Semántica de los campos (docs/VISITAS_UX05_F0_F1.md § 3):
     HISTÓRICA (≤ 1.10.0)   sha256 = huella del ORIGINAL, que es también el archivo remoto. No existe `originalSha256`.
     FUTURA (F3/F4)         sha256 = huella del ARCHIVO REMOTO (una copia optimizada) y `originalSha256` = huella del
                            original, que puede estar solo en el teléfono que tomó la foto. `cloudPolicy: 'local'`:
                            por decisión del usuario no hay archivo remoto (la ficha puede venir sin `sha256`).
   ESTA VERSIÓN SOLO LEE los formatos futuros: ninguna ruta los escribe (formats.js los mantiene apagados).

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
  if (!p || p.blob || p.deletedAt || !remoteSha(p) || p.unavailable) return false;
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
