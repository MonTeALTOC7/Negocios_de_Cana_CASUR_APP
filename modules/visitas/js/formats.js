/* Formatos de datos: qué entiende este cliente y qué escribe (UX05 F0).
   El orden es obligatorio: primero todos los teléfonos LEEN un formato y después alguno lo ESCRIBE. 1.10.0 pierde un
   original local si la ficha remota pasa a describir una copia (docs/VISITAS_UX05_AUDITORIA.md, compatibilidad). */
import {F4_ACTIVATION} from './f4-activation.js';
/** Nivel de lectura: 1 = entiende `originalSha256`, `cloudPolicy` y `deletedAt` en todos los registros. 2 (1.19.0) = además
 *  reemplaza una copia descargada cuando en la nube hay una mejor, y avisa antes de usar una copia en lugar del original. */
export const READS_FORMAT = 2;
/* ---------- Control de activación de F4 (subida selectiva) ----------
   `f4-activation.js` lo genera tools/activar-f4.mjs a partir del inventario de equipos; el Release Gate lo vuelve a comprobar. La
   aplicación también lo comprueba al arrancar: si falta algo o no cuadra, F4 queda apagado. */
export const F4_MIN_FORMAT = 2, F4_INVENTORY_DAYS = 7;
/** Motivos por los que una activación no es válida (vacío = válida). Puro: lo usan la app, la herramienta y el gate. */
export function activationProblems(a) {
  const out = [], list = Array.isArray(a?.devices) ? a.devices : [], live = list.filter(d => !d.retired), at = Date.parse(a?.activatedAt), inv = Date.parse(a?.inventoryAt);
  if (a?.active !== true) return ['apagada'];
  if (!Number.isInteger(a.devicesInUse) || a.devicesInUse < 1) out.push('falta declarar cuántos equipos usan Visitas');
  if (!Number.isFinite(at) || !Number.isFinite(inv)) out.push('falta la fecha del inventario o de la activación');
  else if (inv > at || at - inv > F4_INVENTORY_DAYS * 86400000) out.push(`el inventario debe tener ${F4_INVENTORY_DAYS} días o menos al activar`);
  if (!list.length) out.push('el inventario está vacío');
  if (new Set(list.map(d => d.id)).size !== list.length) out.push('hay equipos repetidos en el inventario');
  for (const d of live) if (!d.id || !Number.isInteger(d.format) || d.format < F4_MIN_FORMAT) out.push(`equipo ${d.id || 'sin identificar'} incompatible (versión ${d.version || 'desconocida'}, formato ${d.format ?? 0})`);
  for (const d of list.filter(d => d.retired)) if (String(d.retired).trim().length < 5) out.push(`equipo ${d.id}: falta el motivo del retiro`);
  if (live.length < a.devicesInUse) out.push(`se declararon ${a.devicesInUse} equipos en uso y solo ${live.length} confirmaron una versión compatible`);
  return out;
}
export const f4Active = () => activationProblems(F4_ACTIVATION).length === 0;
/** Escrituras de formatos nuevos. Las dos primeras dependen del control de F4; `deleteAllEntities` sigue apagada. */
export const WRITES = Object.freeze({get optimizedCopies() { return f4Active(); }, get localOnlyPhotos() { return f4Active(); }, deleteAllEntities: false});
/** Identificación que viaja con cada envío: «dispositivo-UUID;v1.11.0;f1» (el Worker ya guarda ≤ 80 caracteres).
 *  Un teléfono con 1.10.0 o anterior envía solo el UUID: la ausencia de «;f» lo delata. */
export const clientTag = (deviceId, version) => `${deviceId};v${String(version || '0').slice(0, 12)};f${READS_FORMAT}`.slice(0, 80);
export function parseClientTag(value) {
  const [id, ...rest] = String(value || '').split(';'), of = c => rest.find(x => x[0] === c)?.slice(1) || null;
  return {deviceId: id || null, version: of('v'), reads: Number(of('f') || 0)};
}
