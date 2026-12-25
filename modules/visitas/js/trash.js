/* Eliminar y recuperar registros (UX05 F2.3). Reglas puras: no leen ni escriben; model.js las aplica en una transacción.

   - Eliminar OCULTA: el registro, su historial, sus vínculos, su lectura de GPS y sus archivos siguen guardados. No libera
     espacio ni en el teléfono ni en la nube (eso sería otro mecanismo, con otra autorización).
   - Eliminar un registro no elimina lo que cuelga de él: los relacionados no cambian (ni su revisión).
   - Recuperar lo deja como estaba; quedan en el historial quién lo eliminó, cuándo, por qué y quién lo recuperó.
   - Los seguimientos llevan además `removedFromVisit`, que es lo que 1.10.0 entiende en sus listas. */
import * as R from './rules.js';
import {withRevision, recordBytes, dependents, keyOf, codeOf, lotsOf, LINKS} from './edits.js';

const SERVER_MAX = 64 * 1024 - 512;   // el servidor admite 64 KB por registro
export const isDeleted = r => !!r && !R.isLive(r);
/** Cuándo se eliminó (los seguimientos quitados con 1.10.0 no lo guardaban: se usa su última modificación). */
export const deletedAtOf = r => isDeleted(r) ? r.deletedAt || r.updatedAt || null : null;
const minimal = (rec, at, storeName) => ({...rec, deletedAt: at, ...(storeName === 'followups' ? {removedFromVisit: true} : {}), updatedAt: at, rev: (rec.rev || 0) + 1});
/** Una versión está eliminada y la otra no: lo decide una persona, nunca un botón rápido ni un valor por defecto. */
export const deletionClash = (a, b) => !!a && !!b && R.isLive(a) !== R.isLive(b);
/** ¿`incoming` volvió activo sin haberse enterado de la eliminación que consta aquí? Le pasa a un equipo con una versión
 *  anterior a 1.14.1 que eligió «Conservar la del teléfono». Quien recupera a propósito trae esa eliminación en su historial.
 *  Si la eliminación se hizo con 1.10.0 (sin historial) no se puede distinguir, y no se avisa. */
export function lostDeletion(local, incoming) {
  if (!isDeleted(local) || !local.deletedAt || !R.isLive(incoming)) return false;
  const knows = r => (r.revisions || []).some(x => x.kind === 'eliminado' && x.at === local.deletedAt);
  return knows(local) && !knows(incoming);
}
/** Marca un registro como eliminado. `null` si ya lo estaba. */
export function removeRecord(storeName, rec, {by = '', at = new Date().toISOString(), reason = ''} = {}) {
  if (isDeleted(rec)) return null;
  const why = String(reason || '').trim(), base = minimal(rec, at, storeName);
  const next = {...withRevision(rec, {...base, deletedBy: by, deleteReason: why}, {by, at, reason: why, changed: ['deletedAt'], kind: 'eliminado', previous: {deletedAt: null}}), rev: base.rev};
  // Un registro que ya está al límite del servidor se elimina igual, con el motivo en la ficha y sin sumar al historial.
  return recordBytes(storeName, next) <= SERVER_MAX ? next : {...base, deletedBy: by};
}
/** Lo recupera tal como estaba. `null` si no estaba eliminado. */
export function recoverRecord(storeName, rec, {by = '', at = new Date().toISOString(), reason = '', unlink = []} = {}) {
  if (!isDeleted(rec)) return null;
  const {deletedAt, deletedBy, deleteReason, removedFromVisit, ...rest} = rec, base = {...rest, ...Object.fromEntries(unlink.map(f => [f, null])), ...(unlink.includes('visitId') && rest.observationId ? {observationId: null} : {}), updatedAt: at, rev: (rec.rev || 0) + 1};
  const previous = {deletedAt: deletedAtOf(rec) || at, ...Object.fromEntries(unlink.map(f => [f, rec[f]]))};
  const next = {...withRevision(rec, base, {by, at, reason, changed: ['deletedAt', ...unlink], kind: 'recuperado', previous}), rev: base.rev};
  return recordBytes(storeName, next) <= SERVER_MAX ? next : base;
}

/** Vínculos que ya no valen al recuperar: mientras estaba en la papelera, el otro registro se corrigió a otro productor. */
export function foreignLinks(storeName, rec, data) {
  const mine = codeOf(rec); if (!mine) return [];
  return Object.entries(LINKS[storeName] || {}).filter(([field, target]) => { if (!rec[field]) return false; const t = (target ? [target] : ['findings', 'followups', 'visits']).map(s => (data[s] || []).find(x => x.id === rec[field])).find(Boolean), other = t && codeOf(t); return !!other && other !== mine; }).map(([field]) => field);
}

/* ---------- ¿Quién puede? (decisión F2-D3: el autor y el administrador) ---------- */
const plain = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** Quién registró: su nombre, o '' si no consta (las fotos anteriores a 1.13.0 no lo guardaban: se usa el del registro al que pertenecen). */
export function authorOf(storeName, rec, data = {}) {
  const own = typeof rec?.author === 'string' ? rec.author : rec?.author?.name; if (own) return own;
  const first = (rec?.history || [])[0]?.by; if (first) return first;
  if (storeName !== 'photos') return '';
  for (const [s, f] of [['followups', 'followupId'], ['findings', 'findingId'], ['visits', 'visitId']]) { const p = rec[f] && (data[s] || []).find(x => x.id === rec[f]); const a = p && authorOf(s, p, data); if (a) return a; }
  return '';
}
/** `who`: {signed, admin, names: [nombres con los que firma este usuario]}. Sin sesión, los registros son solo de este teléfono.
 *  Quien eliminó un registro también puede recuperarlo. `known: false`: no consta el autor (se permite y se avisa). */
export function permission(storeName, rec, who, data = {}) {
  if (!who?.signed || who.admin) return {ok: true, known: true};
  // Cuenta tanto quien figura como técnico como quien creó el registro (una visita cargada en la oficina a nombre de otra persona).
  const mine = (who.names || []).map(plain).filter(Boolean), a = plain(authorOf(storeName, rec, data)), creator = plain((rec?.history || [])[0]?.by);
  if (!a) return {ok: true, known: false};
  if (mine.includes(a) || (creator && mine.includes(creator)) || (isDeleted(rec) && mine.includes(plain(rec.deletedBy)))) return {ok: true, known: true};
  return {ok: false, known: true, author: authorOf(storeName, rec, data)};
}
/** Reservas que siguen contando en una solicitud: hay que anularlas antes de eliminarla. */
export const liveReservations = rec => rec?.kind === 'solicitud' ? R.reservationsOf(rec).filter(r => !r.annulledAt && !r.removedAt) : [];
/** Motivo por el que un registro no se puede eliminar, o ''. */
export function blockReason(storeName, rec, who, data = {}) {
  if (!rec) return 'Ya no está en este teléfono.'; if (isDeleted(rec)) return 'Ya está en la papelera.';
  const p = permission(storeName, rec, who, data); if (!p.ok) return `Lo registró ${p.author}: solo puede eliminarlo quien lo registró o un administrador.`;
  const res = liveReservations(rec); if (res.length) return `Tiene ${res.length > 1 ? 'las reservas ' : 'la reserva '}${res.map(r => r.number).join(', ')} vigente${res.length > 1 ? 's' : ''}: anulala${res.length > 1 ? 's' : ''} primero, con su motivo.`;
  return '';
}

/* ---------- Relacionados ---------- */
/** Registros vivos asociados a un conjunto, sin los del propio conjunto y sin repetir. */
export function relatedTo(items, data) {
  const own = new Set(items.map(i => keyOf(i.store, i.rec))), out = new Map();
  for (const i of items) for (const d of dependents(i.store, i.rec, data)) { const k = keyOf(d.store, d.rec); if (!own.has(k) && !out.has(k)) out.set(k, d); }
  return [...out.values()];
}
const PARENT = [['visits', 'visitId'], ['findings', 'findingId'], ['followups', 'followupId'], ['followups', 'attentionId']];
/** Al recuperar: a qué registros eliminados sigue vinculado, y qué se eliminó en la misma operación. */
export function trashMates(items, data) {
  const own = new Set(items.map(i => keyOf(i.store, i.rec))), parents = new Map(), batch = new Map(), queue = [...items];
  while (queue.length) { const {rec} = queue.shift();
    for (const [s, f] of PARENT) { const p = rec[f] && (data[s] || []).find(x => x.id === rec[f]); if (!p || !isDeleted(p) || own.has(keyOf(s, p)) || parents.has(keyOf(s, p))) continue; parents.set(keyOf(s, p), {store: s, rec: p}); queue.push({store: s, rec: p}); } }
  const when = new Set(items.map(i => i.rec.deletedAt).filter(Boolean));
  for (const s of ['visits', 'findings', 'followups', 'photos']) for (const r of data[s] || []) { const k = keyOf(s, r); if (isDeleted(r) && when.has(r.deletedAt) && !own.has(k) && !parents.has(k)) batch.set(k, {store: s, rec: r}); }
  return {parents: [...parents.values()], batch: [...batch.values()]};
}

/* ---------- Registros parecidos (posibles duplicados) ----------
   Solo se SEÑALAN: la app nunca elige, elimina ni une por su cuenta. */
export const SIMILAR_MS = 15 * 60000;
const whenOf = (s, r) => Date.parse((s === 'visits' ? r.startedAt : s === 'findings' ? r.observedAt : s === 'photos' ? r.takenAt || r.addedAt : r.attendedAt || r.createdAt) || 0);
const traits = (s, r) => s === 'photos' ? (r.originalSha256 || r.sha256 ? 'sha:' + (r.originalSha256 || r.sha256) : null)
  : JSON.stringify([codeOf(r) || '', [...lotsOf(s, r)].sort(), s === 'visits' ? r.scope || '' : s === 'findings' ? r.category : r.kind, plain(s === 'visits' ? r.general?.notes : s === 'findings' ? r.observation : r.text)]);
/** Claves «almacén:id» de los registros que tienen otro igual cerca: mismo tipo, finca, suertes y texto con minutos de
 *  diferencia, o la misma imagen byte a byte. */
export function similarKeys(items) {
  const groups = new Map(), out = new Set();
  for (const i of items) { const t = traits(i.store, i.rec); if (!t) continue; const k = i.store + t; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
  for (const g of groups.values()) { if (g.length < 2) continue; g.sort((a, b) => whenOf(a.store, a.rec) - whenOf(b.store, b.rec));
    for (let n = 1; n < g.length; n++) if (g[n].store === 'photos' || whenOf(g[n].store, g[n].rec) - whenOf(g[n - 1].store, g[n - 1].rec) <= SIMILAR_MS) { out.add(keyOf(g[n].store, g[n].rec)); out.add(keyOf(g[n - 1].store, g[n - 1].rec)); } }
  return out;
}
