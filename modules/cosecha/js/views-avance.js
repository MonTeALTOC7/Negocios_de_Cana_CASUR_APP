/* Resumen de Avance, en tres grupos que no se mezclan: cómo va la zafra, qué rindió lo finalizado y qué queda por hacer.
   Todas las cifras son de results.js, las mismas de las tablas y los informes. Las hectáreas cosechadas son las confirmadas al finalizar: nunca salen de las toneladas. */
import {esc, num, signed, pct, plural} from '../../../core/harvest/format.js';
import {NAME, DIC, totalNotes} from './compare.js';
import {STATES} from './metrics.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v), P = v => none(v) ? '—' : pct(v), tone = v => none(v) || Math.abs(v) < 0.005 ? 'same' : v > 0 ? 'up' : 'down';
const diff = (v, unit = '') => none(v) ? '—' : `<i class="co-v co-v--arrow" data-v="${tone(v)}">${signed(v)}${unit}</i>`;
/** Área del plan ya cosechada y confirmada en lotes finalizados, y la que se cosechó fuera del plan. */
export function harvestedArea(R) { const l = R.final.units.filter(u => u.harvested !== null && u.rows.every(r => r.harvested === null || r.area?.data?.final)), plan = l.filter(u => u.official && !u.official.apart); return {plan: sum(plan, u => u.harvested), out: sum(l, u => u.harvested) - sum(plan, u => u.harvested), goal: R.plan.official?.area ?? null}; }
/** Una barra de avance con lo hecho, lo esperado y su porcentaje. */
const progress = (key, label, done, goal, unit, note = '', lead = true) => `<div class="co-prog" data-k="${key}"><p><span>${label}</span><b>${goal > 0 ? P(done / goal) : '—'}</b></p><div class="co-prog__bar" role="img" aria-label="${label}: ${goal > 0 ? P(done / goal) : 'sin dato'}"><i style="width:${goal > 0 ? Math.min(100, Math.max(0, done / goal * 100)).toFixed(2) : 0}%"></i></div><p class="co-prog__ref"><span>${lead ? `<strong>${T(done)}</strong> ` : ''}de ${T(goal)} ${unit}</span>${note ? `<span>${note}</span>` : ''}</p></div>`;
/** Lo real sobre lo estimado, que es la marca. Solo la diferencia lleva color. */
const against = (real, est) => { if (none(real) || !(est > 0)) return ''; const top = Math.max(real, est) * 1.04, w = v => (v / top * 100).toFixed(2); return `<span class="co-vs" aria-hidden="true"><i style="width:${w(real)}%"></i><i data-v="${tone(real - est)}" style="left:${w(Math.min(real, est))}%;width:${w(Math.abs(real - est))}%"></i><u style="left:${w(est)}%"></u></span>`; };
/**
 * @param R resultados del ámbito · @param Z la zafra del ámbito (season) · @param states lotes por estado de pantalla · @param dic totales del reestimado · @param more botón de detalles · @param since hay un filtro de entregas
 */
export function summary(R, Z, {states = {}, dic = null, more = '', since = false} = {}) {
  const a = harvestedArea(R), r = Z.result, est = `Estimado ${NAME.low}`, count = (n, label, to, k) => `<a href="${to}" data-s="${k}"><b>${num(n, 0)}</b><span>${label}</span></a>`, one = Object.keys(states).filter(k => ['cosecha', 'probable', 'revisar'].includes(k));
  const row = (label, e, v, d, extra = '') => `<tr><th scope="row">${label}</th><td>${T(e)}</td><td><b>${T(v)}</b></td><td>${d}</td></tr><tr class="co-res__bar" aria-hidden="true"><td colspan="4">${against(v, e)}${extra}</td></tr>`;
  return `<section class="co-sum" aria-label="Resumen de la zafra">
  <div class="co-card co-sum__box" data-g="avance"><h2>Avance de la zafra${more}</h2><p class="co-sum__big"><span>Toneladas ingresadas</span><strong data-k="ingresadas">${T(Z.got ?? 0)}</strong></p>
  ${progress('ton', 'Avance en toneladas', Z.got ?? 0, Z.goal, 'Ton', est, false)}${progress('area', 'Avance en área', a.plan, a.goal, 'ha', a.out > 0.005 ? `+ ${T(a.out)} ha fuera del plan` : 'cosechada confirmada')}
  <nav class="co-counts" aria-label="Lotes por estado">${count(Z.lots.final, Z.lots.final === 1 ? 'finalizado' : 'finalizados', '#/lotes?estado=final', 'final')}${count(Z.lots.active, 'en cosecha', `#/lotes?estado=${one.length === 1 ? one[0] : 'activos'}`, 'cosecha')}${count(Z.lots.pending, Z.lots.pending === 1 ? 'pendiente' : 'pendientes', '#/lotes?estado=sin', 'sin')}</nav></div>
  <div class="co-card co-sum__box" data-g="resultado"><h2>Resultado de lo finalizado<small>${Z.lots.final ? `${plural(r.lots ?? Z.lots.final, 'lote')}${none(r.area) ? '' : ` · ${T(r.area)} ha cosechadas`}` : ''}</small></h2>
  ${r.rated ? `<div class="co-res"><p class="co-res__key" data-v="${tone(r.varTch * 100)}"><span>TCH real</span><strong>${T(r.tchReal)}</strong><b class="co-v co-v--arrow" data-v="${tone(r.varTch * 100)}">${signed(r.varTch * 100, 1)} %</b><small>contra el estimado</small></p>
  <table><thead><tr><td></td><th scope="col">Estimado</th><th scope="col">Real</th><th scope="col">Diferencia</th></tr></thead><tbody>${row('TCH', r.tchEst, r.tchReal, diff(r.dTch))}${row('Toneladas', r.tEst, r.tReal, diff(r.dT))}</tbody></table></div>` : `<p class="co-muted">${Z.lots.final ? 'Lo finalizado todavía no tiene un resultado comparable.' : 'Todavía no hay lotes finalizados. El rendimiento aparece al cerrar el primero con su área.'}</p>`}${totalNotes(r).map(n => `<p class="co-small co-muted">${esc(n)}</p>`).join('')}</div>
  <div class="co-card co-sum__box" data-g="seguimiento"><h2>Seguimiento</h2><dl class="co-follow">
  <div><dt>En cosecha <small>${plural(Z.lots.active, 'lote')}</small></dt><dd>${T(Z.open.tReal ?? 0)} Ton<small>ingresadas</small></dd></div>
  <div><dt>Pendientes <small>${plural(Z.lots.pending, 'lote')} · ${T(Z.waiting.area ?? 0)} ha</small></dt><dd>${T(Z.waiting.tEst ?? 0)} Ton<small>estimadas</small></dd></div>
  ${none(Z.goal) ? '' : `<div data-k="saldo"><dt>Saldo de la zafra <small>estimado total menos ingresado${since ? ' en las entregas elegidas' : ''}</small></dt><dd>${T(Z.goal - (Z.got ?? 0))} Ton</dd></div>`}
  ${none(dic?.tons) ? '' : `<div data-k="dic"><dt>${DIC.plan} <small>no oficial · TCH ${T(dic.tch)}</small></dt><dd>${T(dic.tons)} Ton${dic.change ? `<small>${signed(dic.change * 100, 1)} % contra el ${NAME.low}</small>` : ''}</dd></div>`}</dl>
  ${states.probable || states.revisar ? `<p class="co-small co-muted">Entre los que están en cosecha: ${[states.probable ? `<a href="#/lotes?estado=probable">${num(states.probable, 0)} con cierre sugerido</a>` : '', states.revisar ? `<a href="#/lotes?estado=revisar">${num(states.revisar, 0)} por revisar</a>` : ''].filter(Boolean).join(' y ')}.</p>` : ''}${states.montelimar ? `<p class="co-small co-muted"><a href="#/lotes?estado=montelimar">${plural(states.montelimar, 'lote')} de ${STATES.montelimar}</a>, aparte.</p>` : ''}</div></section>`;
}
