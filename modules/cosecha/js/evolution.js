/* Evolución de los resultados: cómo fue cambiando lo finalizado con cada cierre, reapertura, corrección o ingreso posterior. Motor puro.
   No guarda nada: cada decisión y cada carga de báscula quedan en el registro con su fecha y hora, y de ahí se reconstruye, paso a paso y con las mismas
   cuentas de la pantalla (metrics.js y results.js), lo que se veía en cada momento. Los estimados son siempre los vigentes. */
import {compute, clusters} from './metrics.js';
import {results, comparative} from './results.js';
import {onlyDecember} from './compare.js';
import {cutKind} from './cuts.js';
import {OFFICIAL, currentDecisions} from '../../../core/harvest/program.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), ratio = (a, b) => b > 0 ? a / b : null, SAME = 1e-6;
/** Decisiones que cambian solo el resultado de su lote; las demás (bloques, divisiones, códigos) mueven a varios y obligan a rehacer todo. */
const LOCAL = new Set(['estado', 'area', 'tramo']), GAP = 1500;
export const KINDS = {cierre: 'Finalización', tramo: 'Cierre de tramo', reapertura: 'Reapertura', conversion: 'Cierre pasado a tramo', area: 'Corrección de área', ingreso: 'Ingreso posterior', bascula: 'Corrección de báscula', cambio: 'Cierre modificado', dato: 'Cambio de motivo o corte', grupo: 'Cambio de bloque', conflicto: 'Decisiones distintas', liquidacion: 'Liquidación Montelimar', correccion: 'Liquidación corregida', anulada: 'Liquidación deshecha', choque: 'Ingresos en CASUR, por revisar'};
export const METRICS = {tch: ['TCH', t => t.tch, 'Ton/ha'], toneladas: ['Toneladas', t => t.tReal, 'Ton'], area: ['Área', t => t.area, 'ha'], cumplimiento: ['Cumplimiento', t => t.share === null ? null : t.share * 100, '%'], diferencia: ['Diferencia acumulada', t => t.dT, 'Ton']};

/** Lo que un cierre aporta al resultado con un estimado: nulo si no se puede comparar. */
function record(u, k) {
  const c = comparative(u, k); if (!c.rated) return null; const r = u.rows[0], x = u.tramo || r.manual?.data || {}, kind = cutKind(u.rows.flatMap(q => q.tickets)), dates = u.rows.map(q => q.closedOn).filter(Boolean).sort();
  return {key: u.key || u.id, id: r.id, ids: u.rows.map(q => q.id), name: u.name, farm: u.farm, producer: u.producer, lot: r.lot, tramo: !!u.tramo, settled: u.settled, area: c.area, tReal: c.tReal, tEst: c.tEst, tickets: sum(u.rows, q => q.tickets.length), reason: x.reason || 'normal', condition: x.condition || kind.condition, method: x.method || kind.method, first: c.first, last: c.last, closed: u.tramo?.closed || dates.at(-1) || null};
}
const level = (a, b) => Math.abs(a.area - b.area) < SAME && Math.abs(a.tReal - b.tReal) < SAME && Math.abs(a.tEst - b.tEst) < SAME, equal = (a, b) => level(a, b) && a.reason === b.reason && a.condition === b.condition && a.method === b.method;
/** Los momentos en que algo se guardó: una carga, o las decisiones que un equipo guardó de una vez. */
function moments(decisions, loads, paid) {
  const all = [...loads.map(l => ({at: l.loadedAt, load: l, device: l.device})), ...paid.map(l => ({at: l.loadedAt, load: l, paid: true, device: l.device})), ...decisions.map(d => ({at: d.at, d, device: d.device}))].sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.load ? -1 : 1), out = [];
  for (const x of all) { const g = out.at(-1); if (x.d?.type === 'alias' && g?.paid && g.device === x.device && Date.parse(x.at) - Date.parse(g.at) <= GAP) g.with.push(x.d); else if (x.d && g?.list && g.device === x.device && Date.parse(x.at) - Date.parse(g.at) <= GAP) { g.list.push(x.d); g.at = x.at; } else out.push(x.load ? {at: x.at, device: x.device, load: x.load, paid: !!x.paid, with: []} : {at: x.at, device: x.device, list: [x.d]}); }
  return out;
}
const kindOf = (was, now, step, clash, hit) => {
  if (!now.length && clash) return 'conflicto'; const mix = l => l.map(r => r.ids.join('+')).filter((x, i, a) => a.indexOf(x) === i).sort().join(); if (was.length && now.length && mix(was) !== mix(now)) return 'grupo';
  // Lo liquidado: `hit`, el lote quedó además con ingresos en CASUR.
  const had = was.some(r => r.settled), has = now.some(r => r.settled); if (had || has || hit) return has ? (had ? 'correccion' : 'liquidacion') : hit ? 'choque' : 'anulada';
  if (!was.length) return now.every(r => r.tramo) ? 'tramo' : 'cierre'; if (!now.length) return 'reapertura';
  if (!was.some(r => r.tramo) && now.some(r => r.tramo)) return 'conversion'; if (now.length > was.length) return 'tramo'; const a = sum(was, r => r.area), b = sum(now, r => r.area);
  if (step.load) return sum(now, r => r.tickets) > sum(was, r => r.tickets) ? 'ingreso' : 'bascula'; if (now.length < was.length) return 'reapertura'; return Math.abs(a - b) >= SAME ? 'area' : was.every(x => now.some(y => x.key === y.key && level(x, y))) ? 'dato' : 'cambio';
};
/**
 * Todos los movimientos de la zafra. @param input lo mismo que recibe `compute` · @param ref estimado con el que se compara
 * @param pause se llama cada tanto, con lo avanzado, para no trabar la pantalla; si devuelve false, se abandona
 * @param keep objeto donde queda lo calculado: el registro solo crece, así que la vez siguiente se sigue desde ahí; si llegó algo anterior, se rehace
 * @returns {moves: [{i, at, device, kind, id, name, producer, lot, rec, was, now}], from, now} `was` y `now`: lo que el lote aportaba antes y después · `rec`: el cierre que cambió · `from`: desde cuándo hay registro
 */
export async function timeline(input, {ref = OFFICIAL, pause = null, keep = {}} = {}) {
  const hide = ref === 'dic' ? null : onlyDecember, zafra = input.zafra, season = l => !zafra || l.zafra === zafra, fixed = input.sources.filter(s => !s.liquidacion), steps = moments(input.decisions, input.loads.filter(season), input.sources.filter(s => s.liquidacion && season(s))), sign = s => `${s.at}|${s.device}|${s.load ? [s.load.id, ...s.with.map(d => d.id)].join() : s.list.map(d => d.id).join()}`, same = keep.ref === ref && keep.zafra === zafra && keep.maestro === input.maestro && keep.base === input.base && keep.sources === fixed.map(s => s.id).join() && keep.signs.every((x, i) => steps[i] && sign(steps[i]) === x);
  if (!same) Object.assign(keep, {ref, zafra, maestro: input.maestro, base: input.base, sources: fixed.map(s => s.id).join(), signs: [], D: [], L: [], Q: [], moves: [], calc: null, have: new Map(), closed: false});
  const {D, L, Q, moves} = keep; let {calc, have, closed} = keep, groups = null, n = keep.signs.length, mark = Date.now();
  const finals = rows => results(rows, {hide}).final.units.map(u => record(u, ref)).filter(Boolean), full = () => { calc = compute({...input, sources: [...fixed, ...Q], decisions: D, loads: L, since: null}); groups = null; };
  const kin = () => { if (!groups) { groups = new Map(); for (const c of clusters([...calc.rows.values()])) { const ids = c.unit.map(r => r.id); for (const i of ids) groups.set(i, ids); } } return groups; };
  for (const step of steps.slice(n)) {
    Object.assign(keep, {calc, have, closed}); n++; if (pause && Date.now() - mark > 30) { if (await pause(n / steps.length) === false) return null; mark = Date.now(); }
    keep.signs.push(sign(step)); if (step.load) { (step.paid ? Q : L).push(step.load); D.push(...step.with); } else D.push(...step.list);
    closed ||= step.paid || !step.load && step.list.some(d => (d.type === 'estado' && d.value === 'final') || d.type === 'tramo'); if (!closed) continue;   // antes del primer cierre no hay resultado que seguir
    const local = calc && !step.load && step.list.every(d => LOCAL.has(d.type)); let next, touched = null;
    if (local) {
      touched = [...new Set(step.list.map(d => calc.program.canon(d.target).split('#')[0]).flatMap(id => kin().get(id) || (calc.rows.has(id) ? [id] : [])))]; if (!touched.length) continue;
      const rows = calc.again(D, touched); for (const r of rows) calc.rows.set(r.id, r); const set = new Set(touched); next = new Map([...have].filter(([, r]) => !r.ids.some(i => set.has(i)))); for (const r of finals(rows)) next.set(r.key, r);
    } else { full(); next = new Map(finals([...calc.rows.values()]).map(r => [r.key, r])); }
    const split = l => { const m = currentDecisions(D, zafra); return l.some(r => (r.tramo && m.get('tramo|' + r.key)?.conflict) || r.ids.some(i => m.get('estado|' + i)?.conflict || m.get('area|' + i)?.conflict)); };
    // Antes contra después, lote por lote.
    const by = new Set(), at = new Map(), put = (r, side) => { const hit = [...new Set(r.ids.map(i => at.get(i)).filter(Boolean))], g = hit[0] || {was: [], now: []}; for (const o of hit.slice(1)) { g.was.push(...o.was); g.now.push(...o.now); by.delete(o); for (const [i, x] of at) if (x === o) at.set(i, g); } by.add(g); g[side].push(r); for (const i of r.ids) at.set(i, g); };   // los lotes que se juntaron o se separaron van en un solo movimiento
    const seen = touched && new Set(touched), look = m => [...m.values()].filter(r => !seen || r.ids.some(i => seen.has(i))); look(have).forEach(r => put(r, 'was')); look(next).forEach(r => put(r, 'now'));
    const cutDay = g => (g.now[0] || g.was[0])?.closed || ''; for (const {was, now} of step.paid ? [...by].sort((a, b) => cutDay(a) < cutDay(b) ? -1 : cutDay(a) > cutDay(b) ? 1 : 0) : by) { if (was.length === now.length && was.every(a => now.some(b => a.key === b.key && equal(a, b)))) continue; const r = now.findLast(b => !was.some(a => a.key === b.key && equal(a, b))) || was.findLast(a => !now.some(b => a.key === b.key)) || now.at(-1) || was.at(-1), clash = !now.length && !step.load && split(was); moves.push({i: moves.length, at: step.at, device: step.device, load: !!step.load, kind: kindOf(was, now, step, clash, [...was, ...now].some(x => x.ids.some(i => calc.rows.get(i)?.clashSettled))), id: r.id, name: r.name, producer: r.producer, farm: r.farm, lot: r.lot, rec: r, was, now}); }
    have = next;
  }
  Object.assign(keep, {calc, have, closed}); return {moves: moves.slice(), from: steps[0]?.at || null, now: [...have.values()]};
}
const totals = l => { const area = sum(l, r => r.area), tReal = sum(l, r => r.tReal), tEst = sum(l, r => r.tEst); return {n: l.length, area, tReal, tEst, tch: ratio(tReal, area), tchEst: ratio(tEst, area), share: ratio(tReal, tEst), dT: tReal - tEst}; };
export const totalOf = totals;
/** Qué registros entran: ámbito, finca, lote, motivo, condición y corte. */
export function matcher({scope = null, reason = '', condition = '', method = '', q = '', kind = ''} = {}) {
  const words = String(q).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
  return r => (!scope || scope(r.lot)) && (!reason || r.reason === reason) && (!condition || r.condition === condition) && (!method || r.method === method) && (!kind || (kind === 'tramo') === r.tramo) && (!words.length || words.every(w => `${r.producer || ''} ${r.name} ${r.lot.code || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(w)));
}
/** La historia de un conjunto: cada movimiento con el resultado de antes y de después. `was` y `now` del movimiento quedan reducidos a lo que cumple el filtro. */
export function story(T, match = () => true) {
  let area = 0, tReal = 0, tEst = 0, n = 0; const now = () => ({n, area, tReal, tEst, tch: ratio(tReal, area), tchEst: ratio(tEst, area), share: ratio(tReal, tEst), dT: tReal - tEst}), out = [];
  for (const m of T.moves) {
    const a = m.was.filter(match), b = m.now.filter(match); if (!a.length && !b.length) continue; const x = totals(a), y = totals(b); if (m.kind !== 'conversion' && a.length === b.length && Math.abs(x.area - y.area) < SAME && Math.abs(x.tReal - y.tReal) < SAME && Math.abs(x.tEst - y.tEst) < SAME) continue;
    const before = now(); n += b.length - a.length; area += y.area - x.area; tReal += y.tReal - x.tReal; tEst += y.tEst - x.tEst; if (!n) area = tReal = tEst = 0; const after = now(), own = {area: y.area - x.area, tReal: y.tReal - x.tReal, tEst: y.tEst - x.tEst};
    // El corte es el del cierre que se movió; en un cambio de bloque, el de sus lotes juntos.
    const rec = [...b, ...a].includes(m.rec) ? m.rec : b.at(-1) || a.at(-1), base = m.kind === 'grupo' ? (y.area > SAME ? y : x) : rec;
    out.push({...m, rec, was: a, now: b, before, after, own, tch: ratio(base.tReal, base.area), tchEst: ratio(base.tEst, base.area), impact: before.tch === null || after.tch === null ? null : after.tch - before.tch});
  }
  return out;
}
/** Los cierres vigentes en un momento. */
export function recordsAt(T, at) { const m = new Map(); for (const x of T.moves) { if (x.at > at) break; for (const r of x.was) m.delete(r.key); for (const r of x.now) m.set(r.key, r); } return [...m.values()]; }
/** El resultado que se veía en un momento. */
export const stateAt = (list, at) => { let r = null; for (const m of list) { if (m.at > at) break; r = m.after; } return r || totals([]); };
/** Hora de Nicaragua, que no cambia en el año. */
export const local = at => new Date(Date.parse(at) - 6 * 3600e3).toISOString().slice(0, 16);
export const fromLocal = v => new Date(Date.parse(v + (v.length > 10 ? ':00Z' : 'T00:00:00Z')) + 6 * 3600e3).toISOString();
const monday = day => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
/** Junta los movimientos por día, semana o mes: el resultado de antes del primero y el de después del último. */
export function gather(list, by = '') {
  if (!by) return list.map(m => ({key: m.at, at: m.at, moves: [m], before: m.before, after: m.after})); const out = [];
  for (const m of list) { const day = local(m.at).slice(0, 10), key = by === 'mes' ? day.slice(0, 7) : by === 'semana' ? monday(day) : day, g = out.at(-1); if (g?.key === key) { g.moves.push(m); g.after = m.after; g.at = m.at; } else out.push({key, at: m.at, moves: [m], before: m.before, after: m.after}); }
  return out;
}
/** Qué resultado quedaría sin algunos cierres. Es una resta: no dice por qué rindieron así ni cambia ningún dato. */
export function simulate(records, off) { const real = totals(records), sim = totals(records.filter(r => !off.has(r.key))), d = k => real[k] === null || sim[k] === null ? null : sim[k] - real[k]; return {real, sim, dif: Object.fromEntries(['area', 'tReal', 'tEst', 'tch', 'tchEst', 'share', 'dT'].map(k => [k, d(k)]))}; }
