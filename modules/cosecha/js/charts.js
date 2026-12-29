/* Gráficos de la zafra: lo programado en el plan de cosecha y lo real, siempre con el mismo color; el estimado elegido es la meta. La lectura de cada punto sale en la
   línea de arriba al pasar, tocar o enfocar; ningún dato depende solo del color. */
import {esc, num} from '../../../core/harvest/format.js';
import {weekName, weekShort} from '../../../core/harvest/program.js';
const T = v => num(v, Math.abs(v || 0) >= 1000 ? 0 : 1);
/** Eje con números redondos. */
export function scale(max, steps = 4) { if (!(max > 0)) return {top: 1, ticks: [0, 1]}; const raw = max / steps, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw), n = Math.ceil(max / s); return {top: s * n, ticks: Array.from({length: n + 1}, (_, i) => i * s)}; }
export const compact = v => v >= 1e6 ? num(v / 1e6, 1) + ' M' : v >= 1e4 ? num(v / 1e3, 0) + ' mil' : num(v, 0);
const legend = keys => `<span class="co-legend">${keys.map(([k, x]) => `<i data-k="${k}"></i>${esc(x)}`).join('')}</span>`, SERIES = [['plan', 'Programado'], ['real', 'Real']];
const frame = (caption, tip, keys, body, y) => `<figure class="co-chart co-fig" aria-label="${esc(caption)}"><div class="co-chart__head"><output aria-live="polite">${tip}</output>${legend(keys)}</div><div class="co-plot"><div class="co-axis" aria-hidden="true">${y.ticks.slice().reverse().map(v => `<span>${compact(v)}</span>`).join('')}</div>${body}</div></figure>`;
const every = n => n > 14 ? 4 : n > 8 ? 2 : 1;
const xlabels = pts => `<div class="co-xlab" aria-hidden="true">${pts.map((p, i) => `<span${i % every(pts.length) ? ' data-minor' : ''}>${esc(p.info.byDate ? weekShort(p.info).replace('-', ' ') : String(p.week))}</span>`).join('')}</div>`;
const line = (k, v) => v === null || v === undefined ? '' : ` · ${k} <b>${T(v)} Ton</b>`;

/** Barras por semana programada. */
export function weekBars(c, {act = '', current = null} = {}) {
  const pts = c.points, y = scale(Math.max(...pts.map(p => Math.max(p.plan, p.program)))), at = Math.max(0, pts.findIndex(p => String(p.week) === String(current ?? c.now ?? pts[0].week)));
  const tip = p => `<b>${esc(weekName(p.info))}</b>${line('Programado', p.plan)}${line('Real', p.program)}`, h = v => (v / y.top * 100).toFixed(2);
  const body = `<div class="co-area"><div class="co-gridlines" aria-hidden="true">${y.ticks.map(() => '<i></i>').join('')}</div><div class="co-cols3" role="group">${pts.map((p, i) => `<button type="button" data-tip="${esc(tip(p))}"${act ? ` data-act="${act}" data-value="${p.week}"` : ''} aria-label="${esc(tip(p).replace(/<[^>]+>/g, ''))}"${i === at ? ' data-on' : ''}><i data-k="plan" style="height:${h(p.plan)}%"></i><i data-k="real" style="height:${h(p.program)}%"></i></button>`).join('')}</div></div>${xlabels(pts)}`;
  return frame('Programado y real por semana', tip(pts[at]), SERIES, body, y);
}
/** Curva acumulada de la zafra. `goal`: total del estimado elegido, como línea de meta. */
export function curveChart(c, {goal = null, label = ''} = {}) {
  const pts = c.points, n = pts.length, y = scale(Math.max(c.max, goal || 0)), X = i => n > 1 ? (i + .5) / n * 100 : 50, Y = v => 100 - v / y.top * 100, at = Math.max(0, c.now ? pts.findIndex(p => p.week === c.now) : n - 1);
  const path = key => { let d = '', on = false; pts.forEach((p, i) => { const v = p[key]; if (v === null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(2)} ${Y(v).toFixed(2)}`; on = true; }); return d; }, real = pts.map((p, i) => [p.cumReal, i]).filter(x => x[0] !== null), tip = p => `<b>A ${esc(weekName(p.info).replace(/^S/, 's'))}</b>${line('Programado', p.cumPlan)}${line('Real', p.cumReal)}`;
  const wash = real.length > 1 ? `<path class="co-wash" d="${path('cumReal')}L${X(real.at(-1)[1]).toFixed(2)} 100L${X(real[0][1]).toFixed(2)} 100Z"/>` : '', dot = (k, v, i) => v === null || v === undefined ? '' : `<i class="co-dotend" data-k="${k}" style="left:${X(i).toFixed(2)}%;top:${Y(v).toFixed(2)}%"></i>`;
  const body = `<div class="co-area"><div class="co-gridlines" aria-hidden="true">${y.ticks.map(() => '<i></i>').join('')}</div><svg class="co-lines2" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${wash}${goal ? `<path data-k="goal" d="M0 ${Y(goal).toFixed(2)}L100 ${Y(goal).toFixed(2)}"/>` : ''}<path data-k="plan" d="${path('cumPlan')}"/><path data-k="real" d="${path('cumReal')}"/></svg>${dot('plan', pts.at(-1).cumPlan, n - 1)}${real.length ? dot('real', real.at(-1)[0], real.at(-1)[1]) : ''}
  <div class="co-cols3 co-cols3--hit" role="group">${pts.map((p, i) => `<button type="button" data-tip="${esc(tip(p))}" aria-label="${esc(tip(p).replace(/<[^>]+>/g, ''))}"${i === at ? ' data-on' : ''}></button>`).join('')}</div></div>${xlabels(pts)}`;
  return frame('Toneladas acumuladas de la zafra', tip(pts[at]), goal ? [...SERIES, ['goal', label]] : SERIES, body, y);
}
/** Barra en miniatura: lo recibido sobre lo estimado. */
export const mini = v => v === null || v === undefined ? '' : `<span class="co-twin" aria-hidden="true"><i><u style="width:${Math.min(100, Math.max(0, v * 100)).toFixed(1)}%"></u></i></span>`;
