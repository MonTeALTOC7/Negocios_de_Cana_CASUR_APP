/* Proyección de cierre de zafra: tres escenarios calculados con los resultados de results.js. No guarda nada y no cambia ningún estimado.
   Todo sale del mismo conjunto de lotes: los finalizados con resultado y los abiertos con estimado. Lo que no se puede medir queda afuera y se dice.
   Lo ya ingresado de un lote o bloque abierto está dentro de su proyección: no se suma aparte, y la proyección nunca queda por debajo de eso. */
import {OFFICIAL} from '../../../core/harvest/program.js';
import {comparative, liveOf} from './results.js';
import {num, pct, plural} from '../../../core/harvest/format.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), T = v => v === null || v === undefined ? '—' : num(v);
export const SCENARIOS = [
  {key: 'tch', name: 'TCH actual', hint: 'El área restante rinde el TCH real de lo finalizado'},
  {key: 'cumplimiento', name: 'Tendencia de cumplimiento', hint: 'Lo restante cumple en la misma proporción que lo finalizado'},
  {key: 'estimado', name: 'Sin pérdidas adicionales', hint: 'Lo restante cumple su estimado'}];
/** Las tres cuentas. @param done {tReal, area, tEst, tGoal} de los finalizados comparables: `tEst`, lo estimado para lo cosechado; `tGoal`, todo su estimado, que es lo que está en la meta · @param open [{area, tons, got}] estimado y lo ya ingresado de cada lote o bloque abierto */
export function scenarios(done, open) {
  const tch = done.area > 0 ? done.tReal / done.area : null, factor = done.tEst > 0 ? done.tReal / done.tEst : null, area = (done.area || 0) + sum(open, u => u.area), goal = (done.tGoal ?? done.tEst ?? 0) + sum(open, u => u.goal ?? u.tons);
  const rule = {tch: tch === null ? null : u => u.area * tch, cumplimiento: factor === null ? null : u => u.tons * factor, estimado: u => u.tons};
  return {tch, factor, area, goal, restArea: sum(open, u => u.area), restTons: sum(open, u => u.tons), list: SCENARIOS.map(s => {
    const f = rule[s.key]; if (!f || !(goal > 0) || !(area > 0)) return {...s, tons: null, tch: null, dT: null, change: null, raised: 0};
    const tons = (done.tReal || 0) + sum(open, u => Math.max(f(u), u.got || 0)); return {...s, tons, tch: tons / area, dT: tons - goal, change: tons / goal - 1, raised: open.filter(u => (u.got || 0) > f(u) + 0.005).length}; })};
}
/** La proyección de lo que se está viendo (results.js). `out`: lotes que quedaron afuera, con sus toneladas ingresadas y estimadas · `blocked`: con un filtro de entregas no hay proyección. */
export function projection(R, k = OFFICIAL) {
  const own = u => u.unsettled ? null : liveOf(u, k), open = R.units.filter(u => u.state !== 'final'), blocked = R.units.some(u => u.filtered);
  const rated = R.final.units.filter(u => own(u) && comparative(u, k).rated), rest = open.filter(own), used = new Set([...rated, ...rest]), out = R.units.filter(u => !used.has(u)), c = comparative({units: rated}, k);
  const x = scenarios(rated.length ? {tReal: c.tReal, area: c.area, tEst: c.tEst, tGoal: c.tFull} : {tReal: 0, area: 0, tEst: 0}, blocked ? [] : rest.map(u => ({area: own(u).area, tons: own(u).tons, goal: u[k].tons, got: u.tons})));
  return {...x, key: k, blocked, list: blocked ? x.list.map(s => ({...s, tons: null, tch: null, dT: null, change: null, raised: 0})) : x.list, real: rated.length ? c.tReal : 0, doneArea: rated.length ? c.area : 0, idle: {lots: sum(rated.filter(u => u.tons === null), u => u.lots), area: sum(rated.filter(u => u.tons === null), u => comparative(u, k).area)}, lots: {done: sum(rated, u => u.lots), cuts: rated.filter(u => u.tramo && u.lotOpen).length, rest: sum(rest, u => u.lots)}, out: out.length ? {lots: sum(out, u => u.lots), tons: sum(out, u => u.tons), est: sum(out, u => u[k]?.tons)} : null};
}
/** Lo que se dice de una proyección: su base, los mínimos aplicados, la cobertura y los cierres sin entregas. */
export function projectionNotes(P) {
  const base = P.lots.done || P.lots.cuts ? `Base: ${[P.lots.done || !P.lots.cuts ? plural(P.lots.done, 'lote finalizado', 'lotes finalizados') : '', P.lots.cuts ? plural(P.lots.cuts, 'tramo cerrado', 'tramos cerrados') : ''].filter(Boolean).join(' y ')}, ${T(P.doneArea)} ha (${pct(P.doneArea / P.area)} del área) y ${T(P.real)} Ton. Restan ${T(P.restArea)} ha con ${T(P.restTons)} Ton estimadas.` : `Todavía no hay resultados finalizados. Restan ${T(P.restArea)} ha con ${T(P.restTons)} Ton estimadas.`, up = P.list.filter(s => s.raised);
  return P.blocked ? ['Con un filtro de entregas no hay proyección: mostrá todas las entregas.'] : [base, up.length ? `Donde ya ingresó más de lo proyectado se toma lo ingresado (${up.map(s => `${s.name}: ${plural(s.raised, 'lote o bloque', 'lotes o bloques')}`).join('; ')}).` : '',
    P.out ? `Cobertura parcial: ${plural(P.out.lots, 'lote')} sin estimado o sin resultado comparable ${P.out.lots === 1 ? 'queda' : 'quedan'} afuera${P.out.tons || P.out.est ? ` (${[P.out.tons ? `${T(P.out.tons)} Ton ingresadas` : '', P.out.est ? `${T(P.out.est)} Ton estimadas` : ''].filter(Boolean).join(' y ')})` : ''}.` : '',
    P.idle.lots ? `${plural(P.idle.lots, 'lote se cerró', 'lotes se cerraron')} sin entregas (${T(P.idle.area)} ha): ${P.idle.lots === 1 ? 'cuenta' : 'cuentan'} como cero.` : ''].filter(Boolean);
}
/** Cómo se llama la meta: si algún estimado quedó afuera, ya no es el total del ámbito. */
export const goalName = (P, name) => name + (P.out?.est > 0 ? ' de los lotes incluidos' : '');
export const PROJECTION_TITLE = 'Proyección de cierre de zafra', PROJECTION_WARN = 'Escenarios proyectados: no son resultados confirmados ni una predicción garantizada.';
