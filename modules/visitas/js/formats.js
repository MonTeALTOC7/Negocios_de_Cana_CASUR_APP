/* Formatos de datos: qué entiende este cliente y qué escribe (UX05 F0).
   El orden es obligatorio: primero todos los teléfonos LEEN un formato y después alguno lo ESCRIBE. 1.10.0 pierde un
   original local si la ficha remota pasa a describir una copia (docs/VISITAS_UX05_AUDITORIA.md, compatibilidad). */
/** Nivel de lectura: 1 = entiende `originalSha256`, `cloudPolicy` y `deletedAt` en todos los registros. */
export const READS_FORMAT = 1;
/** Escrituras de formatos nuevos: apagadas. Encenderlas exige otra versión, revisión y el control de la guía (§ 4). */
export const WRITES = Object.freeze({optimizedCopies: false, localOnlyPhotos: false, deleteAllEntities: false});
/** Identificación que viaja con cada envío: «dispositivo-UUID;v1.11.0;f1» (el Worker ya guarda ≤ 80 caracteres).
 *  Un teléfono con 1.10.0 o anterior envía solo el UUID: la ausencia de «;f» lo delata. */
export const clientTag = (deviceId, version) => `${deviceId};v${String(version || '0').slice(0, 12)};f${READS_FORMAT}`.slice(0, 80);
export function parseClientTag(value) {
  const [id, ...rest] = String(value || '').split(';'), of = c => rest.find(x => x[0] === c)?.slice(1) || null;
  return {deviceId: id || null, version: of('v'), reads: Number(of('f') || 0)};
}
