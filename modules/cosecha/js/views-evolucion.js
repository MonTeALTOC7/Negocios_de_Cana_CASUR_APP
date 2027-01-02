/* Evolución: cómo cambió el resultado con cada cierre, qué se veía en una fecha y qué quedaría sin algunos cierres. Las cuentas son de evolution.js;
   acá solo se eligen, se dibujan y se exportan. Nada de esta pantalla modifica un dato. */
import {esc, num, signed, date, arrival, civil, plural} from '../../../core/harvest/format.js';
import {S} from './state.js';
import {$, ICON, seg} from './ui.js';
import {timeline, story, stateAt, gather, matcher, simulate, recordsAt, local, fromLocal, KINDS, METRICS} from './evolution.js';
import {REASONS, CONDITIONS, METHODS} from './cuts.js';
import {tone} from './results.js';

const none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v), P = v => none(v) ? '—' : num(v * 100, 1) + ' %', LIMIT = 60;
const E = () => S.evo ||= {metric: 'tch', by: '', desde: '', hasta: '', reason: '', condition: '', method: '', kind: '', q: '', sort: 'recientes', at: null, limit: LIMIT, off: new Set(), find: ''};
const dif = (v, unit = '', digits = 2) => none(v) ? '—' : `<i class="co-v co-v--arrow" data-v="${Math.abs(v) < .005 ? 'same' : tone(v)}">${signed(v, digits)}${unit}</i>`, stamp = at => { const v = local(at); return `${date(v.slice(0, 10))} ${v.slice(11)}`; }, dayOf = v => v ? date(v.slice(0, 10)) : '—', arrived = v => { if (!v) return '—'; const a = arrival(v); return a.day.slice(0, 6) + (a.hour ? ' ' + a.hour : ''); };
/* La historia se arma una vez por cada cambio de los datos y del estimado. */
let memo = {calc: null}, ctx = null, turn = 0; const kept = {};
const ready = ref => memo.calc === S.calc ? memo[ref] || null : null;
/** Un solo cálculo por estimado aunque se entre dos veces; se abandona si cambian los datos o se sale de la pantalla. */
function load(ref) {
  if (memo.calc !== S.calc) memo = {calc: S.calc}; const calc = S.calc, mine = memo; if (mine[ref]) return Promise.resolve(mine[ref]);
  return mine['·' + ref] ||= timeline({...S.data, base: S.base, maestro: S.maestro, aforo: S.aforo, zafra: S.zafra}, {ref, keep: kept[ref] ||= {}, pause: done => new Promise(r => setTimeout(() => { const n = $('#evoWait b,#evoNow b'); if (n) n.textContent = `${Math.round(done * 100)} %`; r(S.calc === calc && !!$('#evoRoot')); }, 0))}).then(x => { delete mine['·' + ref]; if (x) mine[ref] = x; return x; });
}
const refCell = t => { const [name, f, unit] = METRICS[E().metric]; return {name, value: f(t), unit}; }, show = (v, unit) => none(v) ? '—' : unit === '%' ? num(v, 1) + ' %' : num(v), step = (v, unit) => none(v) ? '—' : dif(v, unit === '%' ? ' pts' : '', unit === '%' ? 1 : 2);

/* ---------- Gráfico ---------- */
const W = 1000, H = 250, X0 = 62, X1 = 985, Y0 = 16, Y1 = 208;
function chart(points, now) {
  const [name, f, unit] = METRICS[E().metric], est = {tch: t => t.tchEst, toneladas: t => t.tEst}[E().metric] || null, base = {cumplimiento: 100, diferencia: 0}[E().metric], pts = points.map(p => ({p, v: f(p.after), e: est ? est(p.after) : null})), all = pts.flatMap(q => [q.v, q.e]).concat(none(base) ? [] : [base]).filter(v => !none(v)); if (!all.length) return '';
  let lo = Math.min(...all), hi = Math.max(...all); if (['toneladas', 'area'].includes(E().metric)) lo = 0; const pad = (hi - lo || Math.abs(hi) * .1 || 1) * .08; if (lo !== 0) lo -= pad; hi += pad;
  const raw = (hi - lo) / 4, p10 = 10 ** Math.floor(Math.log10(raw)), gap = [1, 2, 2.5, 5, 10].map(n => n * p10).find(n => n >= raw), X = i => pts.length < 2 ? (X0 + X1) / 2 : X0 + (X1 - X0) * i / (pts.length - 1), Y = v => Y1 - (Y1 - Y0) * (v - lo) / (hi - lo), ticks = []; for (let v = Math.ceil(lo / gap) * gap; v <= hi; v += gap) ticks.push(v);
  // Cada resultado dura hasta el movimiento siguiente: por eso la línea va en escalones.
  const path = g => { let d = '', on = false; pts.forEach((q, i) => { const v = g(q); if (none(v)) { on = false; return; } d += on ? `H${X(i).toFixed(1)}V${Y(v).toFixed(1)}` : `M${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; on = true; }); return d; }, at = pts.findIndex(q => q.p.key === now), many = Math.max(1, Math.ceil(pts.length / 7)), day = k => date(k.length > 10 ? local(k).slice(0, 10) : k.length === 7 ? k + '-01' : k), days = new Set(pts.map(q => local(q.p.at).slice(0, 10))).size, label = p => !E().by && days === 1 ? local(p.at).slice(11) : E().by === 'mes' ? day(p.day).slice(3) : day(p.day).slice(0, 6), digits = gap < 1 ? 1 : 0;
  return `<div class="co-ev__c" data-ev-chart data-n="${pts.length}" tabindex="0" role="slider" aria-label="${name}: elegí un movimiento con las flechas" aria-valuemin="1" aria-valuemax="${pts.length}" aria-valuenow="${at + 1}" aria-valuetext="${esc(at >= 0 ? `${stamp(pts[at].p.at)}: ${show(pts[at].v, unit)}` : '')}"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${ticks.map(v => `<line x1="${X0}" x2="${X1}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="co-ev__g${v === base ? ' co-ev__g--base' : ''}"/><text x="${X0 - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${num(v, digits)}</text>`).join('')}
  ${pts.map((q, i) => i % many === 0 || i === pts.length - 1 && i % many > many / 2 ? `<text x="${X(i).toFixed(1)}" y="${Y1 + 24}" text-anchor="${i === 0 && pts.length > 1 ? 'start' : i === pts.length - 1 && pts.length > 1 ? 'end' : 'middle'}">${label(q.p)}</text>` : '').join('')}
  ${est ? `<path class="co-ev__e" d="${path(q => q.e)}"/>` : ''}<path class="co-ev__r" d="${path(q => q.v)}"/>${at >= 0 ? `<line class="co-ev__x" x1="${X(at).toFixed(1)}" x2="${X(at).toFixed(1)}" y1="${Y0}" y2="${Y1}"/>` : ''}${pts.map((q, i) => none(q.v) || (pts.length > 70 && i !== at) ? '' : `<circle cx="${X(i).toFixed(1)}" cy="${Y(q.v).toFixed(1)}" r="${i === at ? 7 : 4}"${i === at ? ' class="co-ev__on"' : ''}/>`).join('')}</svg></div>${est ? '<p class="co-ev__k"><span data-k="r">Real</span><span data-k="e">Estimado</span></p>' : ''}`;
}

/* ---------- Un movimiento, por dentro ---------- */
function detail(p) {
  if (!p) return ''; const m = p.moves.at(-1), one = p.moves.length === 1, row = (k, a, b, c) => `<tr><th scope="row">${k}</th><td>${a}</td><td><b>${b}</b></td><td>${c}</td></tr>`, a = p.before, b = p.after, minus = k => none(a[k]) || none(b[k]) ? null : b[k] - a[k], rec = m.rec, plain = v => none(v) ? '—' : signed(v);
  return `<div class="co-ev__d"><div class="co-ev__dh"><h3>${one ? `${esc(m.producer || '')} · ${esc(m.name)}` : plural(p.moves.length, 'movimiento')}</h3><p>${one ? `${KINDS[m.kind]} · ${stamp(m.at)}` : `Hasta el ${stamp(p.at)}`}</p></div>
  <table><thead><tr><td></td><th scope="col">Antes</th><th scope="col">Después</th><th scope="col">Cambio</th></tr></thead><tbody>${row('Área (ha)', T(a.area), T(b.area), plain(minus('area')))}${row('Toneladas', T(a.tReal), T(b.tReal), plain(minus('tReal')))}${row('TCH', T(a.tch), T(b.tch), dif(minus('tch')))}${row('TCH estimado', T(a.tchEst), T(b.tchEst), plain(minus('tchEst')))}${row('Cumplimiento', P(a.share), P(b.share), none(minus('share')) ? '—' : dif(minus('share') * 100, ' pts', 1))}${row('Diferencia (Ton)', none(a.tch) ? '—' : signed(a.dT), none(b.tch) ? '—' : signed(b.dT), dif(minus('dT')))}</tbody></table>
  ${one && rec ? `<dl class="co-ev__f"><div><dt>Corte</dt><dd>${T(rec.area)} ha · ${T(rec.tReal)} Ton</dd></div><div><dt>TCH del corte</dt><dd>${T(m.tch)} contra ${T(m.tchEst)}</dd></div>${rec.settled ? '<div><dt>Fecha de corte</dt>' : `<div><dt>Ingresos de caña</dt><dd>${arrived(rec.first)} al ${arrived(rec.last)}</dd></div><div><dt>Cierre</dt>`}<dd>${dayOf(rec.closed)}</dd></div><div><dt>${['area', 'cambio', 'conversion', 'reapertura', 'bascula'].includes(m.kind) ? 'Corrección' : 'Registro'}</dt><dd>${stamp(m.at)}</dd></div>${rec.reason === 'normal' ? '' : `<div><dt>Motivo</dt><dd>${REASONS[rec.reason]}</dd></div>`}</dl>` : ''}</div>`;
}

/* ---------- Tabla ---------- */
const SORT = {recientes: ['Más recientes', () => 0], impacto: ['Mayor impacto', (a, b) => Math.abs(effect(b) ?? 0) - Math.abs(effect(a) ?? 0)], baja: ['Más bajaron el TCH', (a, b) => (effect(a) ?? 0) - (effect(b) ?? 0)], sube: ['Más subieron el TCH', (a, b) => (effect(b) ?? 0) - (effect(a) ?? 0)], desvio: ['Mayor desviación del estimado', (a, b) => gapOf(b) - gapOf(a)]};
const effect = p => none(p.before.tch) || none(p.after.tch) ? null : p.after.tch - p.before.tch, gapOf = p => { const m = p.moves[0]; return p.moves.length === 1 ? none(m.tch) || none(m.tchEst) ? 0 : Math.abs(m.tch - m.tchEst) : Math.abs((p.after.dT || 0) - (p.before.dT || 0)); };
const ordered = points => { const l = points.slice().reverse(), f = SORT[E().sort] || SORT.recientes; return E().sort === 'recientes' ? l : l.sort(f[1]); };
function table(points) {
  const one = !E().by, l = ordered(points), part = l.slice(0, E().limit), c = (k, v, at = '') => `<span role="cell" data-l="${k}"${at ? ` data-at="${at}"` : ''}>${v}</span>`, head = one ? ['Fecha', 'Finca', 'Lote', 'Área (ha)', 'Ton', 'TCH del corte', 'TCH anterior', 'TCH posterior', 'Impacto'] : [{dia: 'Día', semana: 'Semana del', mes: 'Mes'}[E().by], 'Movimientos', '', 'Área (ha)', 'Ton', 'TCH del período', 'TCH anterior', 'TCH posterior', 'Impacto'], key = p => E().by === 'mes' ? date(p.key + '-01').slice(3) : date(p.key);
  const line = p => { const m = p.moves[0], da = p.after.area - p.before.area, dt = p.after.tReal - p.before.tReal, v = effect(p), cut = one ? m.tch : da > 0.005 ? dt / da : null; return `<button type="button" role="row" class="co-et__r" data-act="evo-mov" data-value="${esc(sel(p))}" aria-pressed="${sel(p) === E().at}">${c(head[0], one ? stamp(m.at).replace(/ (?=\d\d:)/, '<small> ') + '</small>' : key(p), 'd')}${c('Finca', one ? esc(m.producer || '—') : num(p.moves.length, 0), 'n')}${c('Lote', one ? `${esc(m.name)}<small>${KINDS[m.kind]}${m.rec.reason !== 'normal' ? ` · ${REASONS[m.rec.reason]}` : ''}</small>` : '', 'l')}${c('Área', signed(da), 'a')}${c('Ton', signed(dt), 't')}${c('TCH del corte', `<b>${T(cut)}</b>`, 'c')}${c('Antes', T(p.before.tch), 'x')}${c('Después', `<b>${T(p.after.tch)}</b>`, 'y')}${c('Impacto', dif(v), 'i')}</button>`; };
  return `<div class="co-row co-row--between"><h2>Movimientos</h2><label class="co-field co-field--row">Ordenar por<select data-evo="sort" data-casur-query>${Object.entries(SORT).map(([k, v]) => `<option value="${k}"${k === E().sort ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label></div>
  <div class="co-et" role="table" aria-label="Movimientos"><div class="co-et__r co-et__h" role="row">${head.map(h => `<span role="columnheader">${h}</span>`).join('')}</div>${part.map(line).join('')}</div>${l.length > part.length ? `<button type="button" class="co-btn" data-act="evo-mas">Mostrar ${num(Math.min(LIMIT * 2, l.length - part.length), 0)} más de ${num(l.length - part.length, 0)}</button>` : ''}`;
}
const sel = p => p.key + (E().by ? '' : '|' + p.moves[0].i);

/* ---------- Simulador ---------- */
function simulator(records) {
  const e = E(), farms = new Map(); for (const r of records) { if (!farms.has(r.farm)) farms.set(r.farm, {name: r.producer, list: []}); farms.get(r.farm).list.push(r); } const gone = records.filter(r => e.off.has(r.key)).length;
  const x = simulate(records, e.off), words = e.find.trim().toLowerCase(), row = (k, a, b, c) => `<tr><th scope="row">${k}</th><td>${a}</td><td><b>${b}</b></td><td>${c}</td></tr>`, d = v => none(v) ? '—' : signed(v), l = [...farms].sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), 'es')).filter(([, f]) => !words || `${f.name} ${f.list.map(r => r.name).join(' ')}`.toLowerCase().includes(words));
  return `<div class="co-sim"><div class="co-sim__p"><input type="search" class="co-search" data-evo="find" data-casur-query placeholder="Buscar finca o lote" aria-label="Buscar finca o lote para excluir" value="${esc(e.find)}"><div class="co-sim__l">${l.map(([k, f]) => { const out = f.list.filter(r => e.off.has(r.key)).length; return `<fieldset><label class="co-check"><input type="checkbox" data-sim-farm="${esc(k)}" data-casur-query${out === f.list.length ? '' : ' checked'}${out && out < f.list.length ? ' data-some' : ''}><span><b>${esc(f.name || '—')}</b></span></label>${f.list.map(r => `<label class="co-check"><input type="checkbox" data-sim="${esc(r.key)}" data-casur-query${e.off.has(r.key) ? '' : ' checked'}><span>${esc(r.name)}<small>${T(r.area)} ha · ${T(r.tReal)} Ton · TCH ${T(r.tReal / r.area)}</small></span></label>`).join('')}</fieldset>`; }).join('') || '<p class="co-muted co-small">Nada coincide.</p>'}</div></div>
  <div class="co-sim__r"><p class="co-small co-muted">${gone ? `Sin ${plural(gone, 'cierre')}` : 'Quitá la marca de lo que querés dejar afuera.'}${gone ? ' <button type="button" class="co-link" data-act="evo-todo">Incluir todo</button>' : ''}</p><table><thead><tr><td></td><th scope="col">Real</th><th scope="col">Simulado</th><th scope="col">Diferencia</th></tr></thead><tbody>${row('TCH', T(x.real.tch), T(x.sim.tch), d(x.dif.tch))}${row('TCH estimado', T(x.real.tchEst), T(x.sim.tchEst), d(x.dif.tchEst))}${row('Área (ha)', T(x.real.area), T(x.sim.area), d(x.dif.area))}${row('Toneladas', T(x.real.tReal), T(x.sim.tReal), d(x.dif.tReal))}${row('Ton estimadas', T(x.real.tEst), T(x.sim.tEst), d(x.dif.tEst))}${row('Cumplimiento', P(x.real.share), P(x.sim.share), none(x.dif.share) ? '—' : `${signed(x.dif.share * 100, 1)} pts`)}${row('Diferencia (Ton)', signed(x.real.dT), x.sim.n ? signed(x.sim.dT) : '—', d(x.sim.n ? x.dif.dT : null))}</tbody></table></div></div>`;
}

/* ---------- Pantalla ---------- */
/** Lo que se está viendo: los movimientos que cumplen los filtros, dentro de las fechas, y los totales de sus dos puntas. */
function current() {
  const e = E(); if (e.desde && e.hasta && e.desde > e.hasta) [e.desde, e.hasta] = [e.hasta, e.desde]; const match = matcher({scope: ctx.scope, reason: e.reason, condition: e.condition, method: e.method, kind: e.kind, q: e.q}), all = story(ctx.T, match), from = e.desde ? fromLocal(e.desde) : '', to = e.hasta ? fromLocal(e.hasta) : '', upto = to ? new Date(Date.parse(to) + 59999).toISOString() : '', list = all.filter(m => (!from || m.at >= from) && (!upto || m.at <= upto));
  return {all, list, points: gather(list, e.by), start: from ? stateAt(all, new Date(Date.parse(from) - 1).toISOString()) : stateAt([], ''), end: upto ? stateAt(all, upto) : stateAt(all, '9999'), records: (upto ? recordsAt(ctx.T, upto) : ctx.T.now).filter(match)};
}
function body() {
  const e = E(), x = current(), {unit} = refCell(x.end), a = refCell(x.start).value, b = refCell(x.end).value, keyed = x.points.map(p => ({...p, sel: sel(p)})), at = keyed.find(p => p.sel === e.at) || keyed.at(-1) || null; e.at = at?.sel || null; ctx.points = keyed;
  if (!ctx.T.moves.length) return '<section class="co-card"><h2>Sin movimientos todavía</h2><p class="co-muted">La historia empieza con el primer lote que se finalice con su área.</p></section>';
  const points = keyed.map(p => ({...p, day: p.key, key: p.sel})), from = local(ctx.T.from).slice(0, 10);
  return `<section class="co-card co-ev"><div class="co-ev__t">${seg('evo-metric', Object.entries(METRICS).map(([k, v]) => [k, v[0]]), e.metric, 'Indicador')}<dl><div><dt>${e.hasta ? `Al ${stamp(fromLocal(e.hasta))}` : 'Ahora'}</dt><dd><strong>${show(b, unit)}</strong> ${unit === '%' ? '' : `<span>${unit}</span>`}</dd></div>${e.desde ? `<div><dt>Al ${stamp(fromLocal(e.desde))}</dt><dd>${show(a, unit)}</dd></div><div><dt>Cambio</dt><dd>${none(a) || none(b) ? '—' : step(b - a, unit)}</dd></div>` : ''}<div><dt>Movimientos</dt><dd>${num(x.list.length, 0)}</dd></div></dl></div>
  ${x.list.length ? chart(points, e.at) + detail(at) : '<p class="co-muted">Ningún movimiento con estos filtros.</p>'}</section>
  ${x.list.length ? `<section class="co-card">${table(keyed)}</section>` : ''}
  <section class="co-card"><details class="co-det" data-farm="evo-sim"${S.openFarms.has('evo-sim') ? ' open' : ''}><summary>Simular resultado${e.hasta ? ` al ${stamp(fromLocal(e.hasta))}` : ''}</summary><div data-sim-box>${simulator(x.records)}</div></details></section><p class="co-small co-muted">Registro completo desde el ${date(from)}. Hora de Nicaragua.</p>`;
}
const select = (k, label, options, all = 'Todos') => `<label class="co-field">${label}<select data-evo="${k}" data-casur-query><option value="">${all}</option>${Object.entries(options).map(([v, x]) => `<option value="${v}"${E()[k] === v ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`;
/** @param o.scope lote → ¿es del ámbito? · o.ref estimado · o.bar selector de ámbito y estimado · o.title ámbito */
export function evolucion(o) {
  const mine = ++turn, have = ready(o.ref); if (have) { ctx = {...o, T: have}; return `<div id="evoRoot" class="co-evr">${page(o)}</div>`; }
  // Con muchos cierres tarda: la pantalla abre enseguida, dice cuánto lleva y se completa sola.
  setTimeout(async () => { for (;;) { const T0 = await load(o.ref), box = $('#evoRoot'); if (mine !== turn || !box) return; if (!T0) continue; const y = window.scrollY; ctx = {...o, T: T0}; keep(() => { box.innerHTML = page(o); }); marks(); if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y); document.documentElement.dataset.evo = 'listo'; return; } }, 0);
  document.documentElement.dataset.evo = 'preparando';
  // Si solo llegaron datos nuevos, lo que se estaba leyendo sigue a la vista mientras se actualiza.
  if ($('#evoRoot .co-ev') && ctx?.ref === o.ref && ctx.title === o.title) return `<div id="evoRoot" class="co-evr">${page(ctx)}<p class="co-small co-muted" id="evoNow" role="status">Actualizando… <b></b></p></div>`;
  return `<div id="evoRoot" class="co-evr">${o.bar}<section class="co-card" id="evoWait" role="status"><p>Preparando la evolución… <b></b></p></section></div>`;
}
function page(o) {
  const e = E(), on = ['reason', 'condition', 'method', 'kind', 'q'].filter(k => e[k]).length;
  return `${o.bar}<div class="co-row co-row--between co-evh"><h1>Evolución · ${esc(o.title)}</h1><button class="co-btn co-btn--icon" data-act="evo-excel" aria-label="Descargar Excel" title="Excel">${ICON.excel}</button></div>
  <section class="co-card co-evf"><label class="co-field">Ver por<select data-evo="by" data-casur-query>${[['', 'Movimiento'], ['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']].map(([k, x]) => `<option value="${k}"${k === e.by ? ' selected' : ''}>${x}</option>`).join('')}</select></label><label class="co-field">Desde<input type="datetime-local" data-evo="desde" max="9999-12-31T23:59" data-casur-query value="${esc(e.desde)}"></label><label class="co-field">Hasta<input type="datetime-local" data-evo="hasta" max="9999-12-31T23:59" data-casur-query value="${esc(e.hasta)}"></label>
  <details class="co-det co-evf__m"${on ? ' open' : ''}><summary>Filtros${on ? ` (${on})` : ''}</summary><div class="co-evf__g">${select('kind', 'Cierre', {lote: 'Lote completo', tramo: 'Tramo'})}${select('reason', 'Motivo', REASONS)}${select('condition', 'Condición', CONDITIONS, 'Todas')}${select('method', 'Corte', METHODS)}<label class="co-field">Finca, bloque o lote<input type="search" data-evo="q" data-casur-query value="${esc(e.q)}"></label></div></details></section><div id="evo">${body()}</div>`;
}
/** Rehacer una parte no suelta el foco: vuelve al mismo control. */
const keep = f => { const n = document.activeElement, d = n?.dataset, q = !d || !n.closest('#evoRoot') ? '' : d.sim !== undefined ? `[data-sim="${CSS.escape(d.sim)}"]` : d.simFarm !== undefined ? `[data-sim-farm="${CSS.escape(d.simFarm)}"]` : d.evo ? `[data-evo=${d.evo}]` : d.act ? `[data-act="${d.act}"]${d.value === undefined ? '' : `[data-value="${CSS.escape(d.value)}"]`}` : ''; f(); if (q && document.activeElement === document.body) $(q)?.focus({preventScroll: true}); };
const redraw = () => keep(() => { const b = $('#evo'); if (b && ctx) b.innerHTML = body(); marks(); }), marks = () => { for (const n of document.querySelectorAll('[data-sim-farm][data-some]')) n.indeterminate = true; };
const redoSim = () => keep(() => { const b = $('[data-sim-box]'); if (!b) return; const top = b.querySelector('.co-sim__l')?.scrollTop || 0; b.innerHTML = simulator(current().records); const l = b.querySelector('.co-sim__l'); if (l) l.scrollTop = top; marks(); });
export const ACTS = {
  'evo-metric'(b) { E().metric = b.dataset.value; redraw(); return false; }, 'evo-mov'(b) { E().at = b.dataset.value; redraw(); $('.co-ev')?.scrollIntoView({block: 'nearest', behavior: 'smooth'}); return false; }, 'evo-mas'() { E().limit += LIMIT * 2; redraw(); return false; }, 'evo-todo'() { E().off.clear(); redoSim(); return false; },
};
/** Lo que se exporta: los movimientos a la vista con sus fechas, y el resultado antes y después de cada uno. */
export const exported = () => { const x = current(); return {title: ctx.title, ref: ctx.ref, moves: x.list, end: x.end, zafra: S.zafra, now: civil()}; };
let wait = 0;
document.addEventListener('input', e => { const k = e.target.dataset?.evo; if (!['q', 'find'].includes(k)) return; E()[k] = e.target.value; clearTimeout(wait); wait = setTimeout(() => { if (k === 'q') return redraw(); const at = e.target.selectionStart; redoSim(); const n = $('[data-evo=find]'); n?.focus(); n?.setSelectionRange(at, at); }, 250); });
document.addEventListener('change', e => {
  const n = e.target, k = n.dataset?.evo, off = E().off;
  if (k && !['q', 'find'].includes(k)) { E()[k] = ['desde', 'hasta'].includes(k) && !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(n.value) ? '' : n.value; if (k !== 'sort') E().at = null; E().limit = LIMIT; redraw(); if (k === 'sort') $('[data-evo=sort]')?.focus({preventScroll: true}); return; }
  if (n.dataset?.sim !== undefined) { off[n.checked ? 'delete' : 'add'](n.dataset.sim); redoSim(); } else if (n.dataset?.simFarm !== undefined) { for (const r of current().records) if (String(r.farm) === n.dataset.simFarm) off[n.checked ? 'delete' : 'add'](r.key); redoSim(); }
});
const pick = i => { const p = ctx?.points?.[i]; if (!p || p.sel === E().at) return; E().at = p.sel; const had = document.activeElement?.matches?.('[data-ev-chart]'); redraw(); if (had) $('[data-ev-chart]')?.focus({preventScroll: true}); };
const over = e => { const c = e.target.closest?.('[data-ev-chart]'); if (!c) return; const r = c.getBoundingClientRect(), n = Number(c.dataset.n), x = (e.clientX - r.left) / r.width * W; pick(Math.max(0, Math.min(n - 1, Math.round((x - X0) / (X1 - X0) * (n - 1))))); };
document.addEventListener('pointerdown', over); document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) over(e); });
document.addEventListener('keydown', e => { if (!e.target.matches?.('[data-ev-chart]')) return; const n = ctx.points.length, i = ctx.points.findIndex(p => p.sel === E().at), to = {ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1}[e.key]; if (to === undefined) return; e.preventDefault(); pick(Math.max(0, Math.min(n - 1, to))); });
