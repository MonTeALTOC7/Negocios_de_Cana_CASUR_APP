/* Datos en memoria: lo guardado en este equipo + el Maestro publicado (solo lectura). */
import * as db from '../../../core/harvest/db.js';
import {loadMaestroCentral} from '../../../core/shared-data/maestro-central.js';
import {maestroSources} from '../../../core/harvest/maestro-source.js';
import {zafraOf, civil, daysBetween} from '../../../core/harvest/format.js';
import {SEASONAL, supersedes, OFFICIAL, REFERENCES} from '../../../core/harvest/program.js';
import {compute} from './metrics.js';
import {isCut} from './cuts.js';
export const S = {data: {sources: [], loads: [], decisions: []}, maestro: [], base: [], aforo: {}, maestroError: null, zafra: '26/27', calc: null, device: null, selected: new Set(), openFarms: new Set(), openBlocks: new Set(), openTree: new Set(['todo', 'casur']), view: 'operativa', filters: {}, scope: 'productores', group: '', chart: 'curva', program: 'semana', layer: 'avance', ref: OFFICIAL, root: 'productores', since: null, recon: {scope: 'productores', kind: '', limit: 60}, sync: {configured: false}, reader: false, own: 0, total: 0, week: null, showFilters: false, allGroups: false, limit: 60};
/** Estimado con el que se compara. Se comparte con el Maestro en esta pestaña y no se guarda: al abrir la app siempre es el oficial. */
const REF = 'casur-referencia';
export const readRef = () => { try { const v = sessionStorage.getItem(REF); return REFERENCES.includes(v) ? v : OFFICIAL; } catch { return OFFICIAL; } };
export function setRef(k) { S.ref = REFERENCES.includes(k) ? k : OFFICIAL; try { sessionStorage.setItem(REF, S.ref); } catch { /* sin almacenamiento: vale en esta pantalla */ } }
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
/** Lee la generación vigente del Maestro. Devuelve si cambió: el Módulo técnico puede importar otra con Cosecha abierta. */
export async function loadMaestro() {
  try {
    const m = await loadMaestroCentral({withGis: false}); S.maestroError = null; if (S.maestroSign && S.maestroSign === m.signature) return false;
    S.maestroSign = m.signature; S.maestro = m.reader.list(); S.base = maestroSources(m.reader.view); S.aforo = {date: m.reader.view.aforoDate, season: m.reader.view.estimateSeason}; return true;
  } catch { if (!S.maestro.length) S.maestroError = 'No se pudo leer el Maestro en este equipo. Abrí la app una vez con conexión para tenerlo disponible.'; return false; }
}
/** La zafra elegida a mano o, si nadie eligió, la del Maestro. Al cambiar se sueltan los filtros y la selección, que eran de la otra. */
export async function pickSeason() { const z = await db.getMeta('zafra') || S.aforo.season || zafraOf(civil()); if (z !== S.zafra) { S.zafra = z; S.since = null; S.filters = {}; S.week = null; S.selected.clear(); } }
export async function start() {
  S.device = await db.getMeta('device');
  if (!S.device) { S.device = `${matchMedia('(pointer: coarse)').matches ? 'Teléfono' : 'Computadora'} ${uid().slice(0, 4).toUpperCase()}`; await db.setMeta('device', S.device); }
  await loadMaestro();
  await pickSeason();
  // Hasta la 2.9.1 «casur» quería decir todo, con productores. El ámbito guardado se traduce y el nuevo va en otra clave: una versión anterior sigue leyendo la suya.
  await pickView(await db.getMeta('vista')); S.ref = readRef();
  await reload();
}
/** La vista de Avance de este equipo. Cada una recuerda su ámbito: la ejecutiva arranca en Todo CASUR; la operativa, donde siempre. */
const SCOPE_KEY = {operativa: 'ambito2', ejecutiva: 'ambitoEjecutivo'}, ROOT = {operativa: 'productores', ejecutiva: 'todo'};
async function pickView(v) {
  S.view = SCOPE_KEY[v] ? v : 'operativa'; const old = await db.getMeta('ambito'), saved = await db.getMeta(SCOPE_KEY[S.view]);
  S.scope = saved || (S.view === 'ejecutiva' ? 'todo' : {casur: 'todo', propia: 'todo'}[old] || old || 'productores'); S.root = ROOT[S.view];
}
export async function setView(v) { if (v === S.view) return; ROOT[S.view] = S.root; await db.setMeta('vista', v); await pickView(v); S.week = null; S.filters = {}; S.limit = 60; }
export const saveScope = v => db.setMeta(SCOPE_KEY[S.view], v);
/** Lo que se usa para calcular: en un equipo de consulta, solo lo publicado. `own`: registros propios que se conservan sin usarse. */
export async function reload() { const x = await db.readOfficial(); S.data = x.data; S.reader = x.reader; S.own = x.own; S.total = count() + x.own; document.documentElement.dataset.modo = x.reader ? 'consulta' : 'edicion'; recompute(); }
export const calculate = data => compute({...data, base: S.base, maestro: S.maestro, aforo: S.aforo, zafra: S.zafra});
export function recompute() {
  const old = S.calc?.program; S.calc = calculate({...S.data, since: S.since}); const now = S.calc.program;
  // Las semanas por fecha se numeran desde la primera: si cambia el inicio, la semana elegida se traslada a la del mismo lunes.
  if (!old || (old.byDate === now.byDate && old.start === now.start)) return;
  const move = v => { if (v === null || v === undefined || v === '' || !old.start || !now.start) return null; const n = Number(v) + daysBetween(now.start, old.start) / 7; return Number.isInteger(n) && [...S.calc.rows.values()].some(r => r.lot.week?.week === n) ? n : null; };
  S.week = move(S.week); if (S.filters.semana) { const n = move(S.filters.semana); S.filters = {...S.filters, semana: n === null ? '' : String(n)}; }
}
/** Hora de carga. Si el otro equipo tiene el reloj adelantado, lo que se carga ahora igual queda después de lo que ya estaba. */
export const stamp = () => new Date(Math.max(Date.now(), ...[...S.data.sources, ...S.data.loads].map(r => (Date.parse(r.loadedAt) || 0) + 1))).toISOString();
export const seasons = () => [...new Set([S.zafra, ...S.base.map(s => s.zafra), ...S.data.sources.map(s => s.zafra), ...S.data.loads.map(l => l.zafra)])].sort();
/** Una decisión se agrega; nunca reemplaza a la anterior. */
export const decide = async (type, target, value, data = null) => save({decisions: [decision(type, target, value, data)]});
export function decision(type, target, value, data = null) {
  // Si el reloj de un equipo está atrasado, la decisión nueva igual queda después de la que el usuario tenía a la vista.
  const same = S.calc.program.canon, mine = d => d.type === type ? same(d.target) === target : type === 'area' && isCut(d) && same(d.target).split('#')[0] === target, last = S.data.decisions.reduce((n, d) => mine(d) ? Math.max(n, Date.parse(d.at) || 0) : n, 0);
  // «prev»: la decisión que la persona tenía a la vista. Con eso se distingue corregir una decisión de contradecirla sin haberla visto.
  return {id: uid(), type, target, value, data, ...(SEASONAL.has(type) ? {zafra: S.zafra} : {}), at: new Date(Math.max(Date.now(), last + 1)).toISOString(), device: S.device, prev: supersedes(S.calc.program.decisions, type, target)};
}
/** Lo que app.js conecta: devolver a uso registros que se habían dejado aparte. */
export const hooks = {restore: null};
let afterSave = null;
/** Aviso de que hay algo nuevo en el equipo: la sincronización lo envía sola. */
export const onSave = f => { afterSave = f; };
export const READER = 'Este equipo es de consulta: recibe los datos oficiales y no los cambia.';
export async function save(records) { if (S.reader) throw Error(READER); const added = await db.add(records); await reload(); afterSave?.(); navigator.storage?.persist?.().catch(() => {}); return added; }
export const count = () => S.data.sources.length + S.data.loads.length + S.data.decisions.length;
const ids = d => ['sources', 'loads', 'decisions'].flatMap(k => d[k].map(x => x.id));
/** Lo que ya está en otro lado: en un respaldo, enviado o recibido del otro equipo. */
export async function markShared(data, at = null) { const old = await db.getMeta('backup'); await db.setMeta('backup', {at: at || old?.at || null, ids: [...new Set([...(old?.ids || []), ...ids(data)])]}); }
export async function sharing() { const b = await db.getMeta('backup'), out = await db.getMeta('sync'), known = new Set([...(b?.ids || []), ...(S.sync.configured && out?.known || [])]); return {at: b?.at || null, pending: ids(await db.readEvery()).filter(i => !known.has(i)).length}; }
/** ¿El último respaldo guardado tiene todo esto? */
export async function backedUp(records) { const b = new Set((await db.getMeta('backup'))?.ids || []); return records.every(r => b.has(r.id)); }
export {db};
