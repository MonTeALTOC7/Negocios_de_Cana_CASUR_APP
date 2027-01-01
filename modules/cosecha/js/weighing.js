/* Detalle de báscula de un informe: los boletos vigentes que forman sus toneladas, en orden de llegada. Motor puro.
   Un boleto no siempre es una jaula: la misma jaula en la misma entrada puede traer dos. El detalle va por ingreso físico, con sus boletos; el promedio por
   jaula es el peso que llegó en jaulas entre sus ingresos. El reporte trae una sola cifra de peso, las toneladas de caña. */
import {trips, haul, isCage} from './metrics.js';
import {comparative, delivered} from './results.js';
import {OFFICIAL} from '../../../core/harvest/program.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), natural = (a, b) => String(a).localeCompare(String(b), 'es', {numeric: true});
const span = l => ({first: l[0]?.ts || null, last: l.at(-1)?.ts || null});
/**
 * @param tickets boletos vigentes del ámbito · @param R resultado del informe (results.js) · @param nameOf boleto → {farm, lot}: finca y lote con que se identifica
 * @param k referencia del informe: decide qué lotes entran en sus totales
 * @param partial ingreso → ¿trae además caña que este informe no incluye?: su peso está incompleto y no entra en el promedio por jaula
 * @param inRange toneladas recibidas en las fechas elegidas, si el informe tiene ese filtro: el detalle es solo de esas entregas
 */
export function weighing(tickets, R, {nameOf = q => ({farm: q.name || '', lot: q.lot}), inRange = null, k = OFFICIAL, partial = () => false} = {}) {
  const list = [...new Map(tickets.filter(q => !q.excluded).map(q => [q.guide, {...q, at: nameOf(q)}])).values()].sort((a, b) => a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : natural(a.guide, b.guide)), T = trips(list), tons = T.tons || 0, H = haul(list, partial), turn = new Map(H.list.flatMap((a, i) => a.tickets.map(q => [q.guide, i + 1]))); for (const q of list) q.trip = turn.get(q.guide);
  const mixes = l => { const all = new Map(H.list.map(a => [a.key, a.tickets.length])); return haul(l, a => a.tickets.length < all.get(a.key) || partial(a)); };   // de una jaula con caña de dos lotes, cada lote tiene solo una parte
  const group = key => { const m = new Map(); for (const q of list) { const k = key(q); if (!m.has(k)) m.set(k, []); m.get(k).push(q); } return [...m.values()]; };
  const stat = l => { const h = mixes(l); return {n: l.length, trips: h.n, arrivals: h.list, tons: sum(l, q => q.tons), mean: h.perCage, cages: cagesOf(l), ...span(l)}; };
  const lots = group(q => q.at.farm + '|' + q.at.lot).map(l => ({farm: l[0].at.farm, lot: l[0].at.lot, ...stat(l)})).sort((a, b) => natural(a.farm, b.farm) || natural(a.lot, b.lot));
  const farms = group(q => q.at.farm).map(l => ({farm: l[0].at.farm, list: l, ...stat(l)})).sort((a, b) => natural(a.farm, b.farm)), days = group(q => q.ts.slice(0, 10)).map(l => ({day: l[0].ts.slice(0, 10), list: l, ...stat(l)}));
  // Lo que el informe muestra en sus totales, y lo que lista fuera de ellos (sin área confirmada, sin estimación, un bloque a medias): se dicen por separado.
  const scaled = l => l.filter(u => !u.settled), fin = scaled(delivered(R, 'final')), act = delivered(R, 'cosecha'), part = l => l.length ? comparative({units: l}, k).tReal || 0 : 0, done = part(fin), open = part(act), total = inRange ?? sum([...fin, ...act], u => u.tons), aside = inRange === null && Math.abs(total - done - open) >= 0.005 ? total - done - open : 0;
  return {list, lots, farms, days, n: list.length, tons, trips: H.n, arrivals: H.list, haul: H, mean: H.perCage, cages: cagesOf(list), others: T.others, unknown: T.unknown, onlyCages: list.every(q => !q.cage || isCage(q.cage)), ...span(list), done, open, aside, ranged: inRange !== null, total, matches: Math.abs(tons - total) < 0.005,
    decimals: list.some(q => Math.abs(q.tons * 100 - Math.round(q.tons * 100)) > 1e-4) ? 3 : 2};   // si un peso trae tres decimales se muestran: así los renglones suman el total
}
/** Jaulas distintas; null si algún boleto no dice en qué llegó: no se inventa un total. */
function cagesOf(l) { const x = trips(l); return x.unknown ? null : x.cages; }
