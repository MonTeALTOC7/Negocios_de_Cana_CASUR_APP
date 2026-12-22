/* Vincular desde los dos extremos (UX05 F2.2). Reglas puras: qué puede colgar de cada registro, qué candidatos hay y
   cuándo las suertes no coinciden. Un vínculo se guarda siempre en el registro que «pertenece» (visitId, findingId,
   followupId, attentionId): agregarlo desde arriba o desde abajo es la misma escritura, sin copias. */
import * as R from './rules.js';
import {codeOf, lotsOf} from './edits.js';

const NOT_ATTENTION = r => r.kind !== 'atencion';
/** Grupos que se pueden agregar a un registro. `store`/`field`: dónde queda guardado el vínculo. */
const GROUPS = {
  visits: [{store: 'findings', field: 'visitId', title: 'Hallazgos', one: 'hallazgo'}, {store: 'followups', field: 'visitId', title: 'Recomendaciones y seguimientos', one: 'seguimiento'}, {store: 'photos', field: 'visitId', title: 'Fotos', one: 'foto'}],
  findings: [{store: 'followups', field: 'findingId', title: 'Recomendaciones y seguimientos', one: 'seguimiento', only: NOT_ATTENTION}, {store: 'photos', field: 'findingId', title: 'Fotos', one: 'foto'}],
  followups: [{store: 'followups', field: 'attentionId', title: 'Registros de esta atención', one: 'registro', only: NOT_ATTENTION, when: r => r.kind === 'atencion'}, {store: 'photos', field: 'followupId', title: 'Fotos', one: 'foto'}],
  photos: []};
export const groupsOf = (storeName, rec) => GROUPS[storeName].filter(g => !g.when || g.when(rec));
export const groupId = g => `${g.store}:${g.field}`;
export const PARENT_STORE = {visitId: 'visits', findingId: 'findings', followupId: 'followups', attentionId: 'followups'};
export const dateOf = (s, r) => String((s === 'visits' ? r.startedAt : s === 'findings' ? r.observedAt : s === 'photos' ? r.takenAt || r.addedAt : r.attendedAt || r.createdAt) || '');
const newest = s => (a, b) => dateOf(s, b).localeCompare(dateOf(s, a));
const usable = (s, r) => R.isLive(r) && !(s === 'visits' && !r.producer?.code);

/** Registros vigentes que ya cuelgan de `rec` en ese grupo. */
export const linkedIn = (group, rec, data) => (data[group.store] || []).filter(r => R.isLive(r) && r[group.field] === rec.id).sort(newest(group.store));
/** Todos los que se pueden agregar (sin límite de cantidad): del mismo productor o todavía sin identificar. */
export function candidatesFor(group, storeName, rec, data) {
  return (data[group.store] || []).filter(r => usable(group.store, r) && r.id !== rec.id && r[group.field] !== rec.id && (!group.only || group.only(r)) && R.canLink(r, rec).ok).sort(newest(group.store));
}
/** Todos los registros a los que `rec` puede pertenecer por ese campo. */
export function parentsFor(field, rec, data) {
  const s = PARENT_STORE[field];
  return (data[s] || []).filter(t => usable(s, t) && t.id !== rec.id && t.id !== rec[field] && (field !== 'attentionId' || t.kind === 'atencion') && R.canLink(rec, t).ok).sort(newest(s));
}
/** Suertes del registro que el destino no incluye. Vacío si alguno de los dos es de finca completa o no indica suerte. */
export function lotGap(storeName, rec, targetStore, target) {
  if (!codeOf(rec) || (targetStore === 'visits' && target.scope === 'finca')) return [];
  const mine = lotsOf(storeName, rec), theirs = lotsOf(targetStore, target); return mine.length && theirs.length ? mine.filter(k => !theirs.includes(k)) : [];
}
const plain = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Búsqueda por palabras, en cualquier orden y sin importar tildes. */
export const matches = (hay, q) => { const h = plain(hay); return plain(q).split(/\s+/).filter(Boolean).every(w => h.includes(w)); };
