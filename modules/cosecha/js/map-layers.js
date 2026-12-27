/* Capas del mapa de cosecha: qué color lleva cada lote y qué dice la leyenda. Lo usan la pantalla y los reportes.
   Los colores salen de los datos del lote; un lote sin polígono en el Maestro no se dibuja (no se inventa geometría). */
import {reference} from '../../../core/harvest/program.js';
import {num, date} from '../../../core/harvest/format.js';
import {versus, clusters} from './metrics.js';
import {lotChange} from './compare.js';
export const LAYERS = [['avance', 'Cumplimiento'], ['semana', 'Semana'], ['estado', 'Estado'], ['tch', 'TCH'], ['variacion', 'Variación'], ['frente', 'Frente'], ['corte', 'Corte']];
/** Capas que se leen contra una referencia elegida: plan oficial o diciembre. */
export const BY_REF = new Set(['avance', 'tch']);
export const NONE = '#B9C7CF';
const STATE = {cosecha: ['En cosecha', '#23809B'], probable: ['Cierre por confirmar', '#C98A12'], final: ['Finalizado', '#2E7D5B'], revisar: ['Por revisar', '#C2412F'], sin: ['Sin ingresos', NONE], montelimar: ['Montelimar', '#8A6FB0']};
// Categorías: tonos separados entre sí y legibles sobre imagen satelital y sobre blanco.
const CATEGORY = ['#1B6F8A', '#D9822B', '#3F8F5B', '#B4477A', '#6C5FB3', '#A8891A', '#2F9E9E', '#C4523B', '#5C7A29', '#8A5A3C'];
// Semanas: una rampa continua de frío a cálido; el orden de la zafra se lee de un vistazo.
const RAMP = [[27, 78, 121], [32, 129, 153], [63, 160, 120], [140, 178, 74], [222, 184, 60], [226, 132, 46], [196, 74, 58], [142, 62, 122]];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
export const ramp = t => { const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)); return hex(mix(RAMP[i], RAMP[i + 1], x - i)); };
// Avance: un solo tono que se intensifica al completar; pasarse de la referencia es otro color.
const ADVANCE = [['sin', 'Sin ingresos', '#D5DEE3'], ['a', 'Menos de 50 %', '#A9D3DF'], ['b', '50 a 90 %', '#4E9DB5'], ['c', '90 a 110 %', '#14566C'], ['d', 'Más de 110 %', '#D9912B'], ['nr', 'Sin referencia', '#8A7FB5'], ['conj', 'Resultado conjunto', '#6F7F88']];
const TCH = [['t0', 'Menos de 45', '#CDE5D3', 45], ['t1', '45 a 60', '#93C5A1', 60], ['t2', '60 a 75', '#54A06D', 75], ['t3', '75 a 90', '#2C7A4B', 90], ['t4', 'Más de 90', '#154F2E', Infinity], ['nr', 'Sin dato', NONE]];
const CHANGE = [['v0', 'Baja más de 25 %', '#B4531F'], ['v1', 'Baja hasta 25 %', '#E3A56F'], ['v2', 'Sin cambio', '#CDD6DB'], ['v3', 'Sube', '#4E9DB5'], ['v4', 'Sin producción', '#5A3A2C'], ['nr', 'Sin reajuste', '#EEF1F3'], ['conj', 'Resultado conjunto', '#6F7F88']];
const ref = l => reference.dic(l) || reference.oficial(l);
const band = s => s < 0.5 ? 'a' : s < 0.9 ? 'b' : s <= 1.1 ? 'c' : 'd';
/** Avance del lote: recibido sobre su referencia (diciembre si es válida; si no, el plan oficial). Lo inseparable lleva el avance del conjunto, el mismo de su ficha. */
export function advanceOf(r, key = '', rows = [r]) {
  if (key) { const u = clusters(rows, key).find(x => x.unit.some(y => y.id === r.id)); if (!u.unit.some(x => x.tons !== null && x.tons !== undefined)) return 'sin'; if (u.missing) return 'conj'; const v = versus(u.unit, key); return v.share === null ? 'nr' : band(v.share); }
  if (r.tons === null || r.tons === undefined) return 'sin'; const t = ref(r.lot)?.tons; return t > 0 ? band(r.tons / t) : 'nr';
}
const tchOf = (r, key) => { const v = (key ? reference[key](r.lot) : ref(r.lot))?.tch; return v > 0 ? TCH.find(x => v < x[3])[0] : 'nr'; };
/** Variación de diciembre contra el plan oficial. Los dos lotes de una división comparten el renglón del plan: se comparan juntos. */
export function changeOf(r, rows = [r]) {
  const kin = (r.united || []).map(id => rows.find(x => x.id === id)); if (kin.some(x => !x)) return 'conj';
  const all = [r, ...kin].map(x => lotChange(x.lot)).filter(Boolean), plan = all.reduce((n, x) => n + (x.plan?.tons || 0), 0), dic = all.reduce((n, x) => n + (x.dic?.tons || 0), 0); if (!(plan > 0)) return 'nr';
  const s = dic / plan - 1; return dic <= 0 ? 'v4' : s < -.25 ? 'v0' : s < -.005 ? 'v1' : s <= .005 ? 'v2' : 'v3';
}
const memo = f => { const seen = new Map(); return r => { if (!seen.has(r.id)) seen.set(r.id, f(r)); return seen.get(r.id); }; };
/** Los grupos se arman una sola vez para todo el mapa. */
function advances(rows, key) { if (!key) return r => advanceOf(r); const of = new Map(); for (const u of clusters(rows, key)) for (const r of u.unit) of.set(r.id, u.unit); return r => advanceOf(r, key, of.get(r.id) || [r]); }
const text = v => String(v ?? '').trim();
/**
 * @param rows filas de lote ({lot, state, tons}) · @param layer capa elegida
 * @returns {colorOf(row), keyOf(row), legend: [{key, label, color, lots}]}
 */
export function paint(rows, layer, key = '') {
  const count = new Map(), add = k => count.set(k, (count.get(k) || 0) + 1);
  let keyOf, entries;
  if (layer === 'estado') { keyOf = r => STATE[r.state] ? r.state : 'sin'; rows.forEach(r => add(keyOf(r))); entries = Object.keys(STATE).filter(k => count.has(k)).map(k => ({key: k, label: STATE[k][0], color: STATE[k][1]})); }
  else if (layer === 'tch' || layer === 'variacion') { const list = layer === 'tch' ? TCH : CHANGE; keyOf = layer === 'tch' ? r => tchOf(r, key) : memo(r => changeOf(r, rows)); rows.forEach(r => add(keyOf(r))); entries = list.filter(a => count.has(a[0])).map(([key, label, color]) => ({key, label, color})); }
  else if (layer === 'avance') { keyOf = memo(advances(rows, key)); rows.forEach(r => add(keyOf(r))); entries = ADVANCE.filter(a => count.has(a[0])).map(([key, label, color]) => ({key, label, color})); }
  else if (layer === 'frente' || layer === 'corte') {
    keyOf = r => text(layer === 'frente' ? r.lot.front : r.lot.cutType) || ''; rows.forEach(r => add(keyOf(r)));
    const keys = [...count.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es', {numeric: true}));
    entries = keys.map((k, i) => ({key: k, label: (layer === 'frente' && /^\d+$/.test(k) ? 'Frente ' : '') + k, color: CATEGORY[i % CATEGORY.length]}));
    if (count.has('')) entries.push({key: '', label: layer === 'frente' ? 'Sin frente' : 'Sin tipo de corte', color: NONE});
  } else {
    keyOf = r => r.lot.week?.week ?? ''; rows.forEach(r => add(keyOf(r)));
    const named = new Map(rows.filter(r => r.lot.week?.byDate).map(r => [r.lot.week.week, date(r.lot.week.from).slice(0, 6)])), weeks = [...count.keys()].filter(k => k !== '').sort((a, b) => a - b), lo = weeks[0], span = Math.max(1, weeks.at(-1) - lo);
    entries = weeks.map(w => ({key: w, label: named.get(w) || 'Semana ' + w, short: named.get(w) || String(w), color: ramp((w - lo) / span)}));
    if (count.has('')) entries.push({key: '', label: 'Sin semana', short: '—', color: NONE});
  }
  const colors = new Map(entries.map(e => [e.key, e.color]));
  return {layer, keyOf, colorOf: r => colors.get(keyOf(r)) || NONE, legend: entries.map(e => ({...e, lots: count.get(e.key) || 0}))};
}
export const legendText = e => `${e.label} · ${num(e.lots, 0)}`;
/** Contorno del mismo tono, un poco más oscuro: separa lotes sin taparlos cuando se ven muchos. */
export const shade = (color, k = .72) => '#' + [1, 3, 5].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
/** Texto negro o blanco según el fondo. */
export const inkOn = color => { const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)); return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#12252D' : '#FFFFFF'; };
