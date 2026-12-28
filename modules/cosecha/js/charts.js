/* Gráficos del comparativo. Tres series fijas: plan oficial, diciembre y real, siempre con el mismo color. La lectura de cada punto sale en la
   línea de arriba al pasar, tocar o enfocar; ningún dato depende solo del color. */
import {esc, num, pct} from '../../../core/harvest/format.js';
import {weekName, weekShort} from '../../../core/harvest/program.js';
import {NAME, DIC} from './compare.js';
const T = v => num(v, Math.abs(v || 0) >= 1000 ? 0 : 1);
/** Eje con números redondos. */
export function scale(max, steps = 4) { if (!(max > 0)) return {top: 1, ticks: [0, 1]}; const raw = max / steps, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw), n = Math.ceil(max / s); return {top: s * n, ticks: Array.from({length: n + 1}, (_, i) => i * s)}; }
export const compact = v => v >= 1e6 ? num(v / 1e6, 1) + ' M' : v >= 1e4 ? num(v / 1e3, 0) + ' mil' : num(v, 0);
const series = () => [['plan', NAME.plan], ['dic', DIC.plan], ['real', 'Real']];
const legend = keys => `<span class="co-legend">${series().filter(([k]) => keys.includes(k)).map(([k, x]) => `<i data-k="${k}"></i>${x}`).join('')}</span>`;
const frame = (caption, tip, keys, body, y) => `<figure class="co-chart co-fig" aria-label="${esc(caption)}"><div class="co-chart__head"><output aria-live="polite">${tip}</output>${legend(keys)}</div><div class="co-plot"><div class="co-axis" aria-hidden="true">${y.ticks.slice().reverse().map(v => `<span>${compact(v)}</span>`).join('')}</div>${body}</div></figure>`;
const every = n => n > 14 ? 4 : n > 8 ? 2 : 1;
const xlabels = pts => `<div class="co-xlab" aria-hidden="true">${pts.map((p, i) => `<span${i % every(pts.length) ? ' data-minor' : ''}>${esc(p.info.byDate ? weekShort(p.info).replace('-', ' ') : String(p.week))}</span>`).join('')}</div>`;
const line = (k, v) => v === null || v === undefined ? '' : ` · ${k} <b>${T(v)} Ton</b>`;

/** Barras por semana programada. */
export function weekBars(c, {act = '', current = null} = {}) {
  const pts = c.points, y = scale(Math.max(...pts.map(p => Math.max(p.plan, p.dic, p.program)))), keys = c.hasDic ? ['plan', 'dic', 'real'] : ['plan', 'real'], at = Math.max(0, pts.findIndex(p => String(p.week) === String(current ?? c.now ?? pts[0].week)));
  const tip = p => `<b>${esc(weekName(p.info))}</b>${line(NAME.short, p.plan)}${c.hasDic ? line(DIC.short, p.dic) : ''}${line('Real', p.program)}`, h = v => (v / y.top * 100).toFixed(2);
  const body = `<div class="co-area"><div class="co-gridlines" aria-hidden="true">${y.ticks.map(() => '<i></i>').join('')}</div><div class="co-cols3" role="group">${pts.map((p, i) => `<button type="button" data-tip="${esc(tip(p))}"${act ? ` data-act="${act}" data-value="${p.week}"` : ''} aria-label="${esc(tip(p).replace(/<[^>]+>/g, ''))}"${i === at ? ' data-on' : ''}><i data-k="plan" style="height:${h(p.plan)}%"></i>${c.hasDic ? `<i data-k="dic" style="height:${h(p.dic)}%"></i>` : ''}<i data-k="real" style="height:${h(p.program)}%"></i></button>`).join('')}</div></div>${xlabels(pts)}`;
  return frame(`${NAME.plan}, ${DIC.plan} y Real por semana programada`, tip(pts[at]), keys, body, y);
}
/** Curva acumulada de la zafra. */
export function curveChart(c) {
  const pts = c.points, n = pts.length, y = scale(c.max), keys = c.hasDic ? ['plan', 'dic', 'real'] : ['plan', 'real'], X = i => n > 1 ? (i + .5) / n * 100 : 50, Y = v => 100 - v / y.top * 100, at = Math.max(0, c.now ? pts.findIndex(p => p.week === c.now) : n - 1);
  const path = key => { let d = '', on = false; pts.forEach((p, i) => { const v = p[key]; if (v === null) { on = false; return; } d += `${on ? 'L' : 'M'}${X(i).toFixed(2)} ${Y(v).toFixed(2)}`; on = true; }); return d; }, real = pts.map((p, i) => [p.cumReal, i]).filter(x => x[0] !== null), tip = p => `<b>A ${esc(weekName(p.info).replace(/^S/, 's'))}</b>${line(NAME.short, p.cumPlan)}${line(DIC.short, p.cumDic)}${line('Real', p.cumReal)}`;
  const wash = real.length > 1 ? `<path class="co-wash" d="${path('cumReal')}L${X(real.at(-1)[1]).toFixed(2)} 100L${X(real[0][1]).toFixed(2)} 100Z"/>` : '', dot = (k, v, i) => v === null || v === undefined ? '' : `<i class="co-dotend" data-k="${k}" style="left:${X(i).toFixed(2)}%;top:${Y(v).toFixed(2)}%"></i>`;
  const body = `<div class="co-area"><div class="co-gridlines" aria-hidden="true">${y.ticks.map(() => '<i></i>').join('')}</div><svg class="co-lines2" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${wash}<path data-k="plan" d="${path('cumPlan')}"/>${c.hasDic ? `<path data-k="dic" d="${path('cumDic')}"/>` : ''}<path data-k="real" d="${path('cumReal')}"/></svg>${dot('plan', pts.at(-1).cumPlan, n - 1)}${dot('dic', pts.at(-1).cumDic, n - 1)}${real.length ? dot('real', real.at(-1)[0], real.at(-1)[1]) : ''}
  <div class="co-cols3 co-cols3--hit" role="group">${pts.map((p, i) => `<button type="button" data-tip="${esc(tip(p))}" aria-label="${esc(tip(p).replace(/<[^>]+>/g, ''))}"${i === at ? ' data-on' : ''}></button>`).join('')}</div></div>${xlabels(pts)}`;
  return frame('Toneladas acumuladas de la zafra', tip(pts[at]), keys, body, y);
}
/** Dos anillos: avance contra el plan oficial (afuera) y contra diciembre (adentro). */
export function rings(plan, dic) {
  const arc = (r, share, k) => { const len = 2 * Math.PI * r, v = Math.min(1, Math.max(0, share || 0)); return `<circle class="co-ring__bg" cx="60" cy="60" r="${r}"/><circle class="co-ring__v" data-k="${k}" cx="60" cy="60" r="${r}" stroke-dasharray="${(len * v).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 60 60)"${v ? '' : ' hidden'}/>`; };
  return `<div class="co-ring" role="img" aria-label="Avance: ${[plan === null ? '' : `${pct(plan)} contra ${NAME.official ? 'el plan oficial' : NAME.low}`, dic === null ? '' : pct(dic) + ' contra el reestimado de diciembre, no oficial'].filter(Boolean).join(', ')}"><svg viewBox="0 0 120 120" aria-hidden="true">${plan === null ? '' : arc(52, plan, 'plan')}${dic === null ? '' : arc(plan === null ? 52 : 40, dic, 'dic')}</svg><div><small>Avance</small>${plan === null ? '' : `<b>${pct(plan)}</b>`}${dic === null ? '' : `<b data-k="dic">${pct(dic)}</b>`}</div></div>`;
}
/** Barra doble en miniatura para una lista. */
export const twin = (plan, dic) => `<span class="co-twin" aria-hidden="true">${[['plan', plan], ['dic', dic]].filter(x => x[1] !== null && x[1] !== undefined).map(([k, v]) => `<i><u data-k="${k}" style="width:${Math.min(100, Math.max(0, v * 100)).toFixed(1)}%"></u></i>`).join('')}</span>`;
