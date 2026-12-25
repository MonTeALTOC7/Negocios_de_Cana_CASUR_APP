/* Datos en memoria: lo guardado en este equipo + el Maestro publicado (solo lectura). */
import * as db from '../../../core/harvest/db.js';
import {loadMaestroCentral} from '../../../core/shared-data/maestro-central.js';
import {zafraOf, civil} from '../../../core/harvest/format.js';
import {compute} from './metrics.js';
export const S = {data: {sources: [], loads: [], decisions: []}, maestro: [], aforo: {}, maestroError: null, zafra: '26/27', calc: null, device: null, selected: new Set(), filters: {}};
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
export async function start() {
  S.device = await db.getMeta('device');
  if (!S.device) { S.device = `${matchMedia('(pointer: coarse)').matches ? 'Teléfono' : 'Computadora'} ${uid().slice(0, 4).toUpperCase()}`; await db.setMeta('device', S.device); }
  try { const m = await loadMaestroCentral({withGis: false}); S.maestro = m.reader.list(); S.aforo = {date: m.reader.view.aforoDate, season: m.reader.view.estimateSeason}; }
  catch { S.maestroError = 'No se pudo leer el Maestro en este equipo. Abrí la app una vez con conexión para tenerlo disponible.'; }
  S.zafra = await db.getMeta('zafra') || S.aforo.season || zafraOf(civil());
  await reload();
}
export async function reload() { S.data = await db.read(); recompute(); }
export function recompute() { S.calc = compute({...S.data, maestro: S.maestro, aforo: S.aforo, zafra: S.zafra}); }
export const seasons = () => [...new Set([S.zafra, ...S.data.sources.map(s => s.zafra), ...S.data.loads.map(l => l.zafra)])].sort();
/** Una decisión se agrega; nunca reemplaza a la anterior. */
export async function decide(type, target, value, data = null) {
  // Si el reloj de un equipo está atrasado, la decisión nueva igual queda después de la que el usuario tenía a la vista.
  const last = S.data.decisions.reduce((n, d) => d.type === type && d.target === target ? Math.max(n, Date.parse(d.at) || 0) : n, 0);
  await save({decisions: [{id: uid(), type, target, value, data, at: new Date(Math.max(Date.now(), last + 1)).toISOString(), device: S.device}]});
}
export async function save(records) { const added = await db.add(records); await reload(); navigator.storage?.persist?.().catch(() => {}); return added; }
export const count = () => S.data.sources.length + S.data.loads.length + S.data.decisions.length;
const ids = d => ['sources', 'loads', 'decisions'].flatMap(k => d[k].map(x => x.id));
/** Lo que ya está en otro lado: en un respaldo, enviado o recibido del otro equipo. */
export async function markShared(data, at = null) { const old = await db.getMeta('backup'); await db.setMeta('backup', {at: at || old?.at || null, ids: [...new Set([...(old?.ids || []), ...ids(data)])]}); }
export async function sharing() { const b = await db.getMeta('backup'), known = new Set(b?.ids || []); return {at: b?.at || null, pending: ids(S.data).filter(i => !known.has(i)).length}; }
export {db};
