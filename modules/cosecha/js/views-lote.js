/* Ficha de un lote: qué tierra se cosechó, cuánta caña trajo y cómo rindió contra lo estimado para esa misma tierra. Todas las cifras salen de results.js. */
import {esc, num, signed, pct, date, arrival, plural} from '../../../core/harvest/format.js';
import {S} from './state.js';
import {haul, byDay, areaOf} from './metrics.js';
import {results as summarize, comparative, comparable} from './results.js';
import {REASONS, CONDITIONS, METHODS, cutKind, cutText} from './cuts.js';
import {doubtful} from './views-cierre.js';

const none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v), P = v => none(v) ? '—' : pct(v).replace(' ', '\u00a0'), tone = v => none(v) || Math.abs(v) < .005 ? 'same' : v > 0 ? 'up' : 'down';
const dif = (v, unit = '', firm = true) => none(v) ? '—' : `<i class="co-v${firm ? ' co-v--arrow' : ''}" data-v="${firm ? tone(v) : 'same'}">${signed(v)}${unit}</i>`, day = v => { if (!v) return '—'; const a = arrival(v); return a.day.slice(0, 6) + (a.hour ? ' ' + a.hour : ''); };
/** Cómo está el lote: su tierra, lo ya medido (tramos cerrados o el lote entero), lo que está abierto y su rendimiento provisional. */
export function situation(r, ref) {
  const units = summarize([r]).units, final = units.filter(u => u.state === 'final'), open = units.find(u => !u.tramo && u.state !== 'final') || null, done = final.length ? comparative({units: final}, ref) : null, live = open ? comparative(open, ref) : null, C = r.cuts, plan = areaOf(r.lot), over = r.manual?.value === 'final';
  const closed = C?.corte.length ? C.closed : done?.rated ? done.area : over ? r.harvested || 0 : 0, working = over ? 0 : r.working || 0, excluded = C?.excluded || 0, left = plan === null ? null : Math.max(0, plan - closed - excluded - working);
  return {units, done, live, prov: live?.prov || null, plan, closed, working, excluded, left: over ? 0 : left, gone: over && left > 0.005 ? left : 0, over, doubt: doubtful(r), cuts: C?.corte || [], tons: r.tons, est: over ? done?.tFull ?? null : null, loose: C?.corte.length ? C.loose : r.tickets, physical: plan > 0 ? (closed + working) / plan : null};
}
/** La tierra del lote en una sola barra. */
export function landBar(x) {
  const parts = [['final', x.closed, 'cosechadas'], ['cosecha', x.working, x.over ? '' : 'en proceso'], ['fuera', x.excluded + x.gone, x.doubt ? 'sin aclarar' : 'no se cosechan'], ['sin', x.left, 'por cosechar']].filter(p => p[1] > 0.005); if (!parts.length || x.plan === null) return '';
  return `<div class="co-land"><div class="co-land__bar" aria-hidden="true">${parts.map(([s, v]) => `<i data-s="${s}" style="flex:${v.toFixed(4)} 1 0"></i>`).join('')}</div><p class="co-land__k">${parts.map(([s, v, t]) => `<span data-s="${s}"><b>${T(v)} ha</b> ${t}</span>`).join('')}<span class="co-land__t">de ${T(x.plan)} ha</span></p></div>`;
}
const cell = (k, v, sub = '', main = false) => `<div${main ? ' data-main' : ''}><dt>${k}</dt><dd>${v}</dd>${sub ? `<dd class="co-fl__s">${sub}</dd>` : ''}</div>`;
/** Ingresos de báscula en una línea: boletos, ingresos por tipo de transporte y promedio por jaula. */
export function haulLine(tickets, partial) {
  const h = haul(tickets, partial); return [plural(tickets.length, 'boleto'), h.jaula.n ? plural(h.jaula.n, 'ingreso de jaula', 'ingresos de jaula') : '', h.perCage !== null ? `${T(h.perCage)} Ton/jaula` : '', h.carreta.n ? `${plural(h.carreta.n, 'carreta')} con ${T(h.carreta.tons)} Ton` : '', h.otro.n ? `${plural(h.otro.n, 'otro transporte', 'otros transportes')} con ${T(h.otro.tons)} Ton` : '', h.unknown ? `${h.unknown} sin transporte` : ''].filter(Boolean);
}
const shares = r => a => (S.calc.shared.get(a.key)?.size || 0) > 1;
/** El tablero de la ficha. @param ref estimado elegido */
export function lotPanel(r, ref) {
  const x = situation(r, ref), m = x.done?.rated ? x.done : null, p = x.prov, firm = m || null, c = firm || (p ? {...p, tReal: x.live.tReal} : null), info = r.area?.data || {}, kind = cutKind(x.loose), running = x.loose.length && !x.over ? cutText({reason: info.reason || 'normal', condition: info.condition || kind.condition, method: info.method || kind.method}) : '';
  const est = x.over ? m?.tFull : [x.done?.tFull, x.live?.tEst].some(v => !none(v)) ? (x.done?.tFull || 0) + (x.live?.tEst || 0) : null, whole = r.lot.app && ref === 'octubre' ? r.lot.app.tons : est, title = firm ? (x.over ? 'TCH real' : 'TCH de lo cerrado') : 'TCH provisional';
  const cells = [
    cell('Toneladas ingresadas', T(r.tons ?? 0), whole > 0 ? `${P((r.tons || 0) / whole)} del estimado del lote` : '', true),
    c ? cell(title, T(c.tchReal), `${none(c.tchEst) ? '' : `${dif(c.dTch, '', !!firm)} contra ${T(c.tchEst)}`}`) : cell('TCH', '—', r.tons === null ? `${T(x.live?.tchEst)} estimado` : 'falta el área trabajada'),
    c && !none(c.tEst) ? cell('Contra lo estimado', dif(c.dT, '', !!firm), `${T(c.tEst)} Ton para ${T(firm ? c.area : p.area)} ha · ${P(firm ? c.tReal / c.tEst : p.share)}`) : cell('Estimado', T(x.live?.tEst ?? est), 'Ton del lote'),
    x.over ? cell('Área cosechada', `${T(x.closed)}`, x.gone + x.excluded > 0.005 ? `de ${T(x.plan)} ha` : 'ha') : cell('Por cosechar', `${T(x.left)} <small>ha</small>`, none(x.live?.tEst) ? '' : `${T(Math.max(0, p ? x.live.tEst - (p.tEst || 0) : x.live.tEst - (x.live.tReal || 0)))} Ton estimadas`)];
  return `<section class="co-card co-fl" aria-label="Situación del lote"><div class="co-row co-row--between"><h2>${x.over ? 'Resultado' : x.cuts.length ? 'Cosecha por tramos' : r.tons === null ? 'Por cosechar' : 'Cosecha en marcha'}</h2><span class="co-small co-muted">${[running, none(x.physical) || !(x.closed + x.working) ? '' : `${P(x.physical)} del área`].filter(Boolean).join(' · ')}</span></div>${landBar(x)}<dl class="co-fl__g">${cells.join('')}</dl>${r.tickets.length ? `<p class="co-fl__h">${haulLine(r.tickets, shares(r)).map(t => `<span>${t}</span>`).join('')}<span>${r.first === r.last ? day(r.first) : `${day(r.first)} al ${day(r.last)}`}</span></p>` : ''}${doubtful(r) ? `<p class="co-fl__w"><span>Se cerró con ${T(r.harvested)} de ${T(x.plan)} ha.</span> <button type="button" class="co-btn" data-act="convertir" data-id="${esc(r.id)}">Revisar cierre</button></p>` : ''}</section>`;
}
/** Las intervenciones del lote, cada una con su resultado. */
export function cutsCard(r, ref) {
  const C = r.cuts; if (!C?.items.length) return ''; const pieces = summarize([r]).units.filter(u => u.tramo), units = new Map(pieces.map(u => [u.tramo.id, comparative(u, ref)])), units0 = new Map(pieces.map(u => [u.tramo.id, comparable(u.rows, ref)?.tons ?? null]));
  const row = c => { if (c.dup) return `<article class="co-cut" data-kind="exclusion"><h3>Cierre repetido<small>${esc(c.device || '')}</small></h3><p class="co-cut__m">${T(c.area)} ha con los mismos boletos de otro tramo: no cuenta.</p>${menu(c)}</article>`; if (c.kind === 'exclusion') return `<article class="co-cut" data-kind="exclusion"><h3>No se cosecha</h3><p class="co-cut__m">${T(c.area)} ha${c.note ? ` · ${esc(c.note)}` : ''}</p>${menu(c)}</article>`; const x = units.get(c.id), tch = c.tons > 0 ? c.tons / c.area : null, per = units0.get(c.id), y = x?.rated ? x : {tEst: per, tchReal: tch, dTch: tch === null || per === null ? null : tch - per / c.area};
    return `<article class="co-cut"><h3>Tramo ${c.no}<small>${esc(cutText(c)) || REASONS.normal}</small></h3><p class="co-cut__m">${[c.closed ? `cerrado el ${date(c.closed)}` : '', plural(c.tickets.length, 'boleto'), c.note ? esc(c.note) : ''].filter(Boolean).join(' · ')}</p><dl><div><dt>Área</dt><dd>${T(c.area)} ha</dd></div><div><dt>Toneladas</dt><dd>${T(c.tons)}</dd></div><div><dt>Estimadas</dt><dd>${T(y.tEst)}</dd></div><div><dt>TCH${x?.rated ? '' : ' prov.'}</dt><dd>${T(y.tchReal)}</dd></div><div><dt>Diferencia</dt><dd>${dif(y.dTch, '', !!x?.rated)}</dd></div><div><dt>Cumplimiento</dt><dd>${P(y.tEst > 0 ? c.tons / y.tEst : null)}</dd></div></dl>${menu(c)}</article>`; };
  const menu = c => `<details class="co-more"><summary aria-label="Opciones del tramo" title="Opciones">⋯</summary><div>${c.kind === 'corte' && !c.dup ? `<button type="button" data-act="corregir-tramo" data-id="${esc(c.id)}">Corregir</button><button type="button" data-act="sector" data-id="${esc(c.id)}">${c.geo ? 'Editar sector' : 'Dibujar sector'}</button><button type="button" data-act="informe" data-ctx="lote:${esc(r.id)}" data-cut="${esc(c.id)}">Informe</button>` : ''}<button type="button" data-act="anular-tramo" data-id="${esc(c.id)}">${c.kind === 'corte' && !c.dup ? 'Reabrir' : 'Quitar'}</button></div></details>`;
  return `<section class="co-card" id="tramos-lote"><h2>Tramos</h2>${C.clash === null || C.clash === undefined ? '' : `<div class="co-fl__w"><span>Otro equipo cerró el lote entero con ${T(C.clash)} ha. Elegí cuál vale.</span><span class="co-row"><button type="button" class="co-btn" data-act="elegir-cierre" data-id="${esc(r.id)}" data-value="tramos">Los tramos</button><button type="button" class="co-btn" data-act="elegir-cierre" data-id="${esc(r.id)}" data-value="entero">El cierre entero</button></span></div>`}<div class="co-cuts">${C.items.map(row).join('')}</div>${C.twice.length && !C.items.some(c => c.dup) ? `<p class="co-small co-fin__warn">${plural(C.twice.length, 'boleto figura', 'boletos figuran')} en dos tramos: ${C.twice.length === 1 ? 'cuenta' : 'cuentan'} solo en el primero.</p>` : ''}${C.over > 0.005 ? `<p class="co-small co-fin__warn">Los tramos suman ${T(C.over)} ha más que el lote.</p>` : ''}</section>`;
}
/** Ingresos por día: solo si hay más de uno; con un solo día ya lo dice el resumen. */
export const manyDays = r => byDay(r.tickets).length > 1;
export {CONDITIONS, METHODS};
