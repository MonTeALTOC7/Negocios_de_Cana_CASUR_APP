/* Resumen de Avance, en tres grupos que no se mezclan: cómo va la zafra, qué rindió lo finalizado y qué queda por hacer.
   Todas las cifras son de results.js, las mismas de las tablas y los informes. Las hectáreas cosechadas son las confirmadas al finalizar: nunca salen de las toneladas. */
import {esc, num, signed, pct, plural} from '../../../core/harvest/format.js';
import {NAMES, totalNotes} from './compare.js';
import {countText, madeWord} from './results.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v), P = v => none(v) ? '—' : pct(v), tone = v => none(v) || Math.abs(v) < 0.005 ? 'same' : v > 0 ? 'up' : 'down';
const diff = (v, unit = '') => none(v) ? '—' : `<i class="co-v co-v--arrow" data-v="${tone(v)}">${signed(v)}${unit}</i>`;
/** Área ya cosechada y confirmada en lotes finalizados: la de lotes con estimado, que mide el avance, y la de lotes que no lo tienen. */
export function harvestedArea(R, k = 'octubre') { const l = R.final.units.filter(u => u.harvested !== null && u.rows.every(r => r.harvested === null || r.area?.data?.final)), own = l.filter(u => u[k] && !u[k].apart); return {done: sum(own, u => u.harvested), out: sum(l, u => u.harvested) - sum(own, u => u.harvested), goal: R.all[k]?.area ?? null}; }
/** Una medida del avance: lo hecho y lo estimado, los dos a la vista, con su porcentaje y su barra. */
const progress = (key, label, share, [a, done], [b, goal], unit) => `<div class="co-prog" data-k="${key}"><p class="co-prog__t"><span>${label}</span><b>${P(share)}</b></p><div class="co-prog__bar" role="img" aria-label="${label}: ${none(share) ? 'sin estimado' : P(share)}"><i style="width:${none(share) ? 0 : Math.min(100, Math.max(0, share * 100)).toFixed(2)}%"></i></div>
  <dl><div data-r="real"><dt>${a}</dt><dd><span data-k="${key === 'ton' ? 'ingresadas' : 'cosechadas'}">${T(done)}</span> <small>${unit}</small></dd></div><div data-r="est"><dt>${b}</dt><dd>${T(goal)}${none(goal) ? '' : ` <small>${unit}</small>`}</dd></div></dl></div>`;
/** Lo real sobre lo estimado, que es la marca. Solo la diferencia lleva color. En teléfono no se dibuja: repite la tabla. */
const against = (real, est) => { if (none(real) || !(est > 0)) return ''; const top = Math.max(real, est) * 1.04, w = v => (v / top * 100).toFixed(2); return `<span class="co-vs" aria-hidden="true"><i style="width:${w(real)}%"></i><i data-v="${tone(real - est)}" style="left:${w(Math.min(real, est))}%;width:${w(Math.abs(real - est))}%"></i><u style="left:${w(est)}%"></u></span>`; };
/**
 * @param R resultados del ámbito · @param Z la zafra del ámbito (season), que dice contra qué estimado · @param states lotes por estado de pantalla
 * @param more botón de detalles · @param since hay un filtro de entregas · @param alerts lo que falta revisar · @param notes aclaraciones de estos totales
 */
export function summary(R, Z, {states = {}, more = '', since = false, alerts = '', notes = []} = {}) {
  const k = Z.key, r = Z.result;
  const row = (label, e, v, d) => `<tr><th scope="row">${label}</th><td>${T(e)}</td><td><b>${T(v)}</b></td><td>${d}</td></tr><tr class="co-res__bar" aria-hidden="true"><td colspan="4">${against(v, e)}</td></tr>`;
  return `<section class="co-sum" aria-label="Resumen de la zafra">
  ${advance(R, Z, {states, more, notes})}
  <div class="co-card co-sum__box" data-g="resultado"><h2>Resultado de lo finalizado<small>${Z.lots.final || Z.lots.cuts ? `${[r.lots ?? Z.lots.final ? plural(r.lots ?? Z.lots.final, 'lote') : '', Z.lots.cuts ? plural(Z.lots.cuts, 'tramo') : ''].filter(Boolean).join(' y ')}${none(r.area) ? '' : ` · ${T(r.area)} ha`}` : ''}</small></h2>
  ${r.rated ? `<div class="co-res"><p class="co-res__key" data-v="${tone(r.varTch * 100)}"><span>TCH real</span><strong>${T(r.tchReal)}</strong><b class="co-v co-v--arrow" data-v="${tone(r.varTch * 100)}">${signed(r.varTch * 100, 1)} %</b><small>contra ${T(r.tchEst)} estimado</small></p>
  <table><thead><tr><td></td><th scope="col">Estimado</th><th scope="col">Real</th><th scope="col">Diferencia</th></tr></thead><tbody>${row('TCH', r.tchEst, r.tchReal, diff(r.dTch))}${row('Toneladas', r.tEst, r.tReal, diff(r.dT))}</tbody></table></div>` : `<p class="co-muted">${Z.lots.final ? 'Lo finalizado todavía no tiene un resultado comparable.' : 'Todavía no hay lotes finalizados. El rendimiento aparece al cerrar el primero con su área.'}</p>`}${totalNotes(r, k).map(n => `<p class="co-small co-muted">${esc(n)}</p>`).join('')}${r.rated ? '<a class="co-evl" href="#/evolucion">Ver evolución</a>' : ''}</div>
  ${follow(Z, {states, since, alerts})}</section>`;
}
/** Cómo va la zafra: toneladas y área, hechas y estimadas, y los lotes por estado. */
function advance(R, Z, {states = {}, more = '', notes = []} = {}) {
  const k = Z.key, a = harvestedArea(R, k), one = Object.keys(states).filter(x => ['cosecha', 'probable', 'revisar'].includes(x)), count = (n, label, to, s) => `<a href="${to}" data-s="${s}"><b>${num(n, 0)}</b><span>${label}</span></a>`;
  return `<div class="co-card co-sum__box" data-g="avance"><h2>Avance de la zafra${more}</h2>
  ${progress('ton', 'Toneladas', Z.share, [madeWord(Z) === 'cosechadas' ? 'Cosechadas' : 'Ingresadas', Z.got ?? 0], [none(Z.goal) ? 'Sin estimado' : 'Estimadas', Z.goal], 'Ton')}${progress('area', 'Área', a.goal > 0 ? a.done / a.goal : null, ['Cosechada confirmada', a.done], ['Estimada', a.goal], 'ha')}
  <nav class="co-counts" aria-label="Lotes por estado">${count(Z.lots.final, Z.lots.final === 1 ? 'finalizado' : 'finalizados', '#/lotes?estado=final', 'final')}${count(Z.lots.active, 'en cosecha', `#/lotes?estado=${one.length === 1 ? one[0] : 'activos'}`, 'cosecha')}${Z.lots.partial ? count(Z.lots.partial, Z.lots.partial === 1 ? 'parcial' : 'parciales', '#/lotes?estado=parcial', 'parcial') : ''}${count(Z.lots.pending, Z.lots.pending === 1 ? 'pendiente' : 'pendientes', '#/lotes?estado=sin', 'sin')}</nav>
  ${[...notes, a.out > 0.005 ? `Además, ${T(a.out)} ha cosechadas en lotes sin ${NAMES[k].low}.` : ''].filter(Boolean).map(n => `<p class="co-small co-muted">${n}</p>`).join('')}</div>`;
}
/** «8 y 1 resto»: lo que queda de un lote con un tramo cerrado también está por cosechar, pero no es otro lote. */
export const waitingText = (Z, unit = false) => { const n = Z.lots.pending, p = Z.lots.partial; return n || !p ? `${unit ? plural(n, 'lote') : num(n, 0)}${p ? ` y ${plural(p, 'resto')}` : ''}` : plural(p, 'resto'); };
/** Lo que está en cosecha, lo pendiente y el saldo. */
function follow(Z, {states = {}, since = false, alerts = ''} = {}) {
  const item = (key, label, sub, value, small) => `<div data-k="${key}"><dt>${label}<small>${sub}</small></dt><dd>${value}<small>${small}</small></dd></div>`;
  return `<div class="co-card co-sum__box" data-g="seguimiento"><h2>Seguimiento</h2><dl class="co-follow">
  ${item('cosecha', 'En cosecha', Z.lots.active || !Z.open.after ? plural(Z.lots.active, 'lote') : countText(Z.open), `${T(Z.open.tReal ?? 0)} Ton`, none(Z.open.share) ? 'ingresadas' : `${P(Z.open.share)} de lo estimado`)}
  ${item('pendientes', 'Lotes pendientes', `${waitingText(Z)}${none(Z.waiting.area) ? '' : ` · ${T(Z.waiting.area)} ha`}`, none(Z.waiting.tEst) && Z.lots.pending ? '—' : `${T(Z.waiting.tEst ?? 0)} Ton`, none(Z.waiting.tEst) && Z.lots.pending ? 'sin estimado' : 'estimadas')}
  ${none(Z.left) ? '' : item('saldo', 'Saldo de la zafra', madeWord(Z) === 'cosechadas' ? 'estimado menos cosechado' : 'estimado menos ingresado', `${T(Z.left)} Ton`, since ? 'en las entregas elegidas' : '')}</dl>
  ${states.montelimar ? `<p class="co-small co-muted"><a href="#/lotes?estado=montelimar">${plural(states.montelimar, 'lote')}</a> ${states.montelimar === 1 ? 'lo' : 'los'} cosecha Montelimar.</p>` : ''}${alerts}</div>`;
}
