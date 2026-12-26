/* Capas del mapa de cosecha: qué color lleva cada lote y qué dice la leyenda. Lo usan la pantalla y los reportes.
   Los colores salen de los datos del lote; un lote sin polígono en el Maestro no se dibuja (no se inventa geometría). */
import {reference} from '../../../core/harvest/program.js';
import {num, date} from '../../../core/harvest/format.js';
export const LAYERS = [['semana', 'Semana'], ['estado', 'Estado'], ['frente', 'Frente'], ['corte', 'Corte'], ['avance', 'Avance']];
export const NONE = '#B9C7CF';
const STATE = {cosecha: ['En cosecha', '#23809B'], probable: ['Cierre por confirmar', '#C98A12'], final: ['Finalizado', '#2E7D5B'], revisar: ['Por revisar', '#C2412F'], sin: ['Sin ingresos', NONE], montelimar: ['Montelimar', '#8A6FB0']};
// Categorías: tonos separados entre sí y legibles sobre imagen satelital y sobre blanco.
const CATEGORY = ['#1B6F8A', '#D9822B', '#3F8F5B', '#B4477A', '#6C5FB3', '#A8891A', '#2F9E9E', '#C4523B', '#5C7A29', '#8A5A3C'];
// Semanas: una rampa continua de frío a cálido; el orden de la zafra se lee de un vistazo.
const RAMP = [[27, 78, 121], [32, 129, 153], [63, 160, 120], [140, 178, 74], [222, 184, 60], [226, 132, 46], [196, 74, 58], [142, 62, 122]];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
export const ramp = t => { const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x)); return hex(mix(RAMP[i], RAMP[i + 1], x - i)); };
const ADVANCE = [['sin', 'Sin ingresos', NONE], ['a', 'Menos de 50 %', '#C4523B'], ['b', '50 a 90 %', '#DEB83C'], ['c', '90 a 110 %', '#3F8F5B'], ['d', 'Más de 110 %', '#1B6F8A'], ['nr', 'Con ingresos, sin referencia', '#6C5FB3']];
const ref = l => reference.dic(l) || reference.oficial(l);
/** Avance del lote: recibido sobre su referencia (diciembre si es válida; si no, el plan oficial). */
export function advanceOf(r) { if (r.tons === null || r.tons === undefined) return 'sin'; const t = ref(r.lot)?.tons; if (!(t > 0)) return 'nr'; const s = r.tons / t; return s < 0.5 ? 'a' : s < 0.9 ? 'b' : s <= 1.1 ? 'c' : 'd'; }
const text = v => String(v ?? '').trim();
/**
 * @param rows filas de lote ({lot, state, tons}) · @param layer capa elegida
 * @returns {colorOf(row), keyOf(row), legend: [{key, label, color, lots}]}
 */
export function paint(rows, layer) {
  const count = new Map(), add = k => count.set(k, (count.get(k) || 0) + 1);
  let keyOf, entries;
  if (layer === 'estado') { keyOf = r => STATE[r.state] ? r.state : 'sin'; rows.forEach(r => add(keyOf(r))); entries = Object.keys(STATE).filter(k => count.has(k)).map(k => ({key: k, label: STATE[k][0], color: STATE[k][1]})); }
  else if (layer === 'avance') { keyOf = advanceOf; rows.forEach(r => add(keyOf(r))); entries = ADVANCE.filter(a => count.has(a[0])).map(([key, label, color]) => ({key, label, color})); }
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
/** Texto negro o blanco según el fondo. */
export const inkOn = color => { const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16)); return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#12252D' : '#FFFFFF'; };
