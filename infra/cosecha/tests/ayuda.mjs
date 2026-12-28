// Datos SINTÉTICOS para las pruebas de sincronización: ningún nombre, lote ni cifra es real.
import crypto from 'node:crypto';
export const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
export const uid = () => crypto.randomUUID();
export const wire = (clase, rec) => { const contenido = JSON.stringify(rec); return {id: rec.id, clase, zafra: rec.zafra ?? null, contenido, sha256: sha(contenido)}; };
let clock = Date.parse('2026-12-20T12:00:00Z');
export const tick = () => new Date(clock += 1000).toISOString();
export const decision = (type, target, value, extra = {}) => ({id: uid(), type, target, value, data: null, zafra: '26/27', at: tick(), device: 'Equipo de prueba', ...extra});
export const source = (rows = 3) => ({id: uid(), fileName: 'plan-sintetico.xlsx', sha256: sha('plan' + Math.random()), loadedAt: tick(), device: 'Equipo de prueba', zafra: '26/27', start: '2026-12-21',
  parts: {plan: Array.from({length: rows}, (_, i) => ({code: '9' + String(i + 1).padStart(4, '0'), name: 'Finca sintética', area: 10 + i, tch: 80, tons: (10 + i) * 80, week: 1 + i % 4, day: null, zone: 'Zona de prueba', category: 'Productores'}))}});
export const load = (n = 2, from = 1000) => ({id: uid(), fileName: 'bascula-sintetica.xlsx', sha256: sha('bascula' + Math.random()), loadedAt: tick(), device: 'Equipo de prueba', zafra: '26/27', cut: {date: '2026-12-22'}, scope: 'completo', farms: null,
  counts: {nuevos: n}, seen: {}, absent: [], first: null, last: null, tons: n * 20, tickets: Array.from({length: n}, (_, i) => ({guide: String(from + i), ts: '2026-12-22T08:' + String(i % 60).padStart(2, '0'), farm: '90', lot: '01', tons: 20, area: null, cut: '2026-12-21'}))});
/** Base local de un equipo, en memoria, con la misma interfaz que core/harvest/db.js. */
export function memoryStore(device = 'Equipo') {
  const data = {sources: [], loads: [], decisions: []}, meta = new Map([['device', device]]);
  return {data, meta, getMeta: async k => structuredClone(meta.get(k) ?? null), setMeta: async (k, v) => { meta.set(k, structuredClone(v)); }, read: async () => structuredClone(data), readEvery: async () => structuredClone(data),
    apply: async (recs, state, from) => { if ((meta.get('sync')?.cursor || 0) !== from) return null; let n = 0; for (const s of Object.keys(data)) for (const r of recs[s] || []) if (!data[s].some(x => x.id === r.id)) { data[s].push(structuredClone(r)); n++; } meta.set('sync', structuredClone(state)); return n; },
    add: async recs => { const added = {}; for (const s of Object.keys(data)) { added[s] = 0; for (const r of recs[s] || []) if (!data[s].some(x => x.id === r.id)) { data[s].push(structuredClone(r)); added[s]++; } } return added; }};
}
