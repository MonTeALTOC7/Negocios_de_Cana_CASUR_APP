/* Vista ejecutiva de Avance: el mismo motor y las mismas cifras de la vista operativa y de los informes, en el orden en que las lee la gerencia:
   lo finalizado, su comparativo por ámbito, el avance de la zafra, el seguimiento y, si se abre, la proyección de cierre.
   El comparativo es también la navegación: elegir un renglón cambia el ámbito de toda la pantalla y de sus reportes. */
import {esc, num, signed, pct, date, plural} from '../../../core/harvest/format.js';
import {AMBITOS, OFFICIAL} from '../../../core/harvest/program.js';
import {S} from './state.js';
import {comparative, byFarm, entries, total, countText, SOFT, tone, madeWord} from './results.js';
import {totalNotes, refLabel, NAMES} from './compare.js';
import {harvestedArea, waitingText} from './views-avance.js';
import {cells, headOf, RESULT} from './views-board.js';
import {projection, projectionNotes, goalName, PROJECTION_TITLE, PROJECTION_WARN} from './projection.js';

const none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v), url = id => '#/lote/' + encodeURIComponent(id);
const CHEVRON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
/** El orden de la empresa. Productores es la zona 5: un solo renglón. La caña de intercambio no está: va aparte. */
const NODES = {todo: {name: 'Todo CASUR', row: 'General', sub: 'Zonas 1, 2, 3 y 5', level: 0, kids: ['casur', 'productores'], zones: AMBITOS.todo.zones}, casur: {name: 'CASUR', sub: 'Zonas 1, 2 y 3', level: 1, up: 'todo', kids: ['zona:sur', 'zona:centro', 'zona:norte'], zones: AMBITOS.casur.zones},
  'zona:sur': {name: 'Zona 1 - Sur', level: 2, up: 'casur', zones: ['sur']}, 'zona:centro': {name: 'Zona 2 - Centro', level: 2, up: 'casur', zones: ['centro']}, 'zona:norte': {name: 'Zona 3 - Norte', level: 2, up: 'casur', zones: ['norte']}, productores: {name: 'Productores', sub: 'Zona 5', level: 1, up: 'todo', zones: AMBITOS.productores.zones}};
export const nodeName = s => NODES[s]?.name || null;
/** Los ámbitos que contienen a otro, del más amplio al más cercano. `zones`: dónde están los lotes de una finca; con más de una zona, el ámbito que las reúne. */
export function pathOf(s, zones = []) { const up = NODES[s] ? NODES[s].up : s.startsWith('finca:') ? Object.keys(NODES).filter(k => zones.length && zones.every(z => NODES[k].zones.includes(z))).sort((a, b) => NODES[b].level - NODES[a].level)[0] : null, out = []; for (let k = up; k; k = NODES[k].up) out.unshift(k); return out; }

/* ---------- Comparativo jerárquico ---------- */
const row = ({key, name, sub = '', level, c, kind = '', scope = null, href = null, fold = null, tag = ''}, now) => {
  const on = fold && S.openTree.has(fold), empty = none(c.tReal) && none(c.tchReal) && !c.lots, label = scope ? `<button type="button" class="co-tr__n" data-act="nivel" data-value="${esc(scope)}"${scope === now ? ' aria-current="true"' : ''}>${esc(name)}</button>` : href ? `<a class="co-tr__n" href="${href}">${esc(name)}</a>` : `<b class="co-tr__n">${esc(name)}</b>`;
  return `<div class="co-rt__r co-tr" data-level="${level}"${kind ? ` data-kind="${kind}"` : ''}${scope && scope === now ? ' data-now' : ''}${empty ? ' data-empty' : ''}><span class="co-rt__n">${fold ? `<button type="button" class="co-tr__x" data-act="rama" data-value="${esc(fold)}" aria-expanded="${on}" aria-label="Detalle de ${esc(name)}">${CHEVRON}</button>` : '<i class="co-tr__x" aria-hidden="true"></i>'}<span class="co-tr__t">${label}${sub || empty ? `<small>${[sub, empty ? 'sin lotes finalizados' : ''].filter(Boolean).join(' · ')}</small>` : ''}${tag}</span></span>${cells(RESULT, c, {})}</div>${fold ? `<div class="co-tr__kids" data-rama="${esc(fold)}"${on ? '' : ' hidden'}>${on ? branch(fold, now) : ''}</div>` : ''}`; };
let tree = null;   // resultados de toda la empresa con el estimado que se está viendo
const unitsIn = zones => tree.R.final.units.filter(u => zones.includes(u.zone));
const node = (k, now) => { const n = NODES[k], units = unitsIn(n.zones); return row({key: k, name: n.row || n.name, sub: [n.sub, units.length ? countText(total(units)) : ''].filter(Boolean).join(' · '), level: n.level, c: comparative({units}, tree.k), scope: k, fold: n.kids || units.length ? k : null}, now); };
/** Lo que se ve al abrir un renglón: las zonas de un ámbito, las fincas de una zona, o los bloques y lotes de una finca. */
export function branch(key, now = tree.now) {
  const n = NODES[key]; if (n?.kids) return n.kids.map(k => node(k, now)).join('');
  if (n) return byFarm(unitsIn(n.zones)).map(f => row({name: f.name, sub: countText(f), level: n.level + 1, c: comparative(f, tree.k), scope: 'finca:' + f.farm + (tree.split.has(f.farm) ? '@' + n.zones[0] : ''), fold: `${key}>${f.farm}`}, now)).join('');
  const [zone, farm] = key.split(/>(.*)/s), level = (NODES[zone]?.level ?? 1) + 2, list = entries(unitsIn(NODES[zone]?.zones || []).filter(u => u.farm === farm), S.calc.blocks, tree.k);
  // El rendimiento de un bloque es el del conjunto: sus lotes van debajo, con lo que báscula registró en cada uno.
  return list.map(e => row({name: e.name, sub: e.sub, level, kind: 'lote', c: e.c, href: e.block ? '#/bloque/' + encodeURIComponent(e.block) : url(e.id)}, now) + e.kids.map(x => row({name: x.name, sub: [x.sub, x.tickets ? plural(x.tickets, 'boleto') : ''].filter(Boolean).join(' · '), level: level + 1, kind: 'parte', c: {...x.c, lots: 1}, href: url(x.id)}, now)).join('')).join('') + (list.some(e => e.kids.some(x => x.c.ref)) ? `<p class="co-small co-muted co-rt__note">${SOFT}</p>` : '');
}
/** @param roots de dónde arranca: toda la empresa o, con el reestimado, solo los productores que cubre. */
function comparativo(R, k, now, split) {
  tree = {R, k, now, split}; const root = k === 'dic' ? 'productores' : 'todo', all = comparative({units: unitsIn(NODES[root].zones)}, k);
  return `<section class="co-card co-tree" id="comparativo" aria-label="Comparativo de resultados"><div class="co-row co-row--between"><h2>Comparativo de resultados</h2><a class="co-evl" href="#/evolucion">Evolución</a></div><div class="co-rt" data-cols="final">${headOf(RESULT, 'Ámbito, finca y lote', all.origin)}${node(root, now)}</div>${k === 'dic' ? '<p class="co-small co-muted">El reestimado de diciembre cubre solo Productores.</p>' : ''}${now === root ? '' : totalNotes(all, k).map(n => `<p class="co-small co-muted">${esc(n)}</p>`).join('')}</section>`;
}

/* ---------- Resultados de lo finalizado ---------- */
const diff = (v, text, final) => `<i class="co-v${final ? ' co-v--arrow' : ''}" data-v="${final ? tone(v) : 'same'}">${text}</i>`;
function results(R, Z, k) {
  const r = Z.result, n = Z.lots.final, own = harvestedArea(R, k), idle = r.rated ? Math.max(0, r.area - own.done) : 0, cell = (key, label, value, unit, sub) => `<div class="co-xk__c" data-k="${key}"><dt>${label}</dt><dd><strong>${value}</strong>${unit ? ` <span>${unit}</span>` : ''}</dd><dd class="co-xk__s">${sub}</dd></div>`, day = v => v ? date(v.slice(0, 10)).slice(0, 6) : '';
  if (!n && !Z.lots.cuts) return '<section class="co-card co-xk" aria-label="Resultados de cosecha finalizada"><h2>Resultados de cosecha finalizada</h2><p class="co-muted">Todavía no hay lotes finalizados. El resultado aparece al cerrar el primero con su área.</p></section>';
  const range = r.first && r.last ? `${{liquidado: 'Cortes', mixto: 'Cosecha'}[r.origin] || 'Ingresos'} del ${day(r.first)} al ${day(r.last)}` : '', bare = r.rated ? '' : 'sin resultado comparable';
  return `<section class="co-card co-xk" aria-label="Resultados de cosecha finalizada"><div class="co-row co-row--between"><h2>Resultados de cosecha finalizada</h2><span class="co-muted co-small">${range}</span></div><dl>
  ${cell('toneladas', 'Toneladas reales', T(r.tReal), 'Ton', r.rated ? `${diff(r.dT, signed(r.dT), true)} contra ${T(r.tEst)} estimadas` : bare)}
  ${cell('tch', 'TCH real', T(r.tchReal), 'Ton/ha', r.rated ? `${diff(r.dTch, signed(r.dTch), true)} contra ${T(r.tchEst)} estimado` : bare)}
  ${cell('area', 'Área cosechada confirmada', T(own.done + own.out), 'ha', [n || !Z.lots.cuts ? plural(n, 'lote finalizado', 'lotes finalizados') : '', Z.lots.cuts ? plural(Z.lots.cuts, 'tramo cerrado', 'tramos cerrados') : ''].filter(Boolean).join(' y ') + (idle > 0.005 ? ` · ${T(idle)} ha cerradas sin entregas` : ''))}
  ${cell('variacion', 'Variación TCH', r.rated ? diff(r.varTch * 100, `${signed(r.varTch * 100, 1)} %`, true) : '—', '', r.rated && r.tEst > 0 ? `Cumplimiento en toneladas: ${pct(r.tReal / r.tEst).replace(' ', '\u00a0')}` : bare)}</dl>${totalNotes(r, k).map(x => `<p class="co-small co-muted">${esc(x)}</p>`).join('')}</section>`;
}

/* ---------- Información a pedido: un icono o un aviso corto que se abre al tocarlo ---------- */
const SVG = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`, INFO = SVG('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/>');
/** @param name para qué sirve, para el lector de pantalla · @param body párrafos, en HTML · @param chip texto a la vista, si es una advertencia · @param kind color del aviso */
const tip = (name, body, {chip = '', kind = ''} = {}) => { const l = body.filter(Boolean); return l.length ? `<details class="co-tip"${chip ? ` data-chip="${kind}"` : ''}><summary title="${esc(name)}">${chip ? `<b>${chip}</b>` : ''}<span class="co-sr">${esc(name)}</span>${INFO}</summary><div class="co-tip__b">${l.map(x => `<p>${x}</p>`).join('')}</div></details>` : ''; };

/* ---------- Avance general y seguimiento ---------- */
/** Anillo de avance: la vuelta completa es la meta. */
const ring = (share, label) => { const c = 2 * Math.PI * 50, v = none(share) ? 0 : Math.min(1, Math.max(0, share)); return `<div class="co-ring" role="img" aria-label="${label}: ${none(share) ? 'sin estimado' : pct(share) + ' de la meta'}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50"/>${v > 0 ? `<circle class="co-ring__v" cx="60" cy="60" r="50" stroke-dasharray="${Math.max(1.5, v * c).toFixed(2)} ${c.toFixed(2)}"/>` : ''}</svg><b aria-hidden="true">${none(share) ? '—' : `${num(share * 100, 1)}<small>%</small>`}</b></div>`; };
function progress(R, Z, k, states, notes) {
  const a = harvestedArea(R, k), L = Z.lots, one = Object.keys(states).filter(x => ['cosecha', 'probable', 'revisar'].includes(x)), all = L.final + L.active + L.partial + L.pending, extra = [...notes, a.out > 0.005 ? `Además, ${T(a.out)} ha cosechadas en lotes sin ${NAMES[k].low}.` : ''].filter(Boolean);
  const meter = (key, share, name, [la, va], [lb, vb], unit) => `<div class="co-za__m" data-k="${key}">${ring(share, name)}<dl><div><dt>${la}</dt><dd><strong data-k="${key === 'ton' ? 'ingresadas' : 'cosechadas'}">${T(va)}</strong> <span>${unit}</span></dd></div><div class="co-za__goal"><dt>${lb}</dt><dd>${T(vb)}${none(vb) ? '' : ` <span>${unit}</span>`}</dd></div></dl></div>`;
  const step = (n, label, to, s) => `<a href="${to}" data-s="${s}"><b>${num(n, 0)}</b><span>${label}</span></a>`;
  return `<article class="co-za" data-g="avance"><header><h2>Avance general de la zafra</h2>${tip('Sobre este avance', extra, {chip: 'Cobertura parcial', kind: 'dark'})}</header>
  <div class="co-za__g">${meter('ton', Z.share, 'Toneladas', ['Toneladas ' + madeWord(Z), Z.got ?? 0], ['Estimadas', Z.goal], 'Ton')}${meter('area', a.goal > 0 ? a.done / a.goal : null, 'Área', ['Área cosechada confirmada', a.done], ['Estimada', a.goal], 'ha')}</div>
  <div class="co-za__l"><div class="co-za__bar" aria-hidden="true">${all ? [['final', L.final], ['cosecha', L.active], ['parcial', L.partial], ['sin', L.pending]].filter(x => x[1]).map(([s, n]) => `<i data-s="${s}" style="flex:${n} 1 0"></i>`).join('') : ''}</div><nav aria-label="Lotes por estado">${step(L.final, L.final === 1 ? 'finalizado' : 'finalizados', '#/lotes?estado=final', 'final')}${step(L.active, 'en cosecha', `#/lotes?estado=${one.length === 1 ? one[0] : 'activos'}`, 'cosecha')}${L.partial ? step(L.partial, L.partial === 1 ? 'parcial' : 'parciales', '#/lotes?estado=parcial', 'parcial') : ''}${step(L.pending, L.pending === 1 ? 'pendiente' : 'pendientes', '#/lotes?estado=sin', 'sin')}</nav></div></article>`;
}
const STATE_ICON = {cosecha: SVG('<path d="M3 16V7h10v9M13 10h4l4 4v2"/><circle cx="7" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>'), pendientes: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), saldo: SVG('<path d="M5 21V4M5 5h13l-3 4 3 4H5"/>')};
/** En cosecha, pendientes y saldo: tres cosas distintas, cada una con su color. */
function tracking(Z) {
  const w = Z.waiting, o = Z.open, blind = none(w.tEst) && Z.lots.pending, tile = (key, label, sub, value, small, bar = null) => `<div class="co-zt" data-k="${key}"><span class="co-zt__i">${STATE_ICON[key]}</span><div class="co-zt__n"><h3>${label}</h3><p>${sub}</p></div><p class="co-zt__v"><strong>${value}</strong>${value === '—' ? '' : ' <span>Ton</span>'}<small>${small}</small></p>${bar === null ? '' : `<span class="co-zt__b" aria-hidden="true"><i style="width:${Math.min(100, Math.max(0, bar * 100)).toFixed(1)}%"></i></span>`}</div>`, ha = v => none(v) ? '' : ` · ${T(v)} ha`;
  return `<article class="co-zs" data-g="seguimiento"><header><h2>Seguimiento</h2>${tip('Qué es cada cifra', ['<b>En cosecha:</b> lo ingresado de los lotes que todavía no se cierran.', '<b>Pendientes:</b> lo estimado de los lotes que no empezaron.', none(Z.left) ? '' : '<b>Saldo:</b> la meta de la zafra menos lo ' + (madeWord(Z) === 'cosechadas' ? 'cosechado' : 'ingresado') + ' que cuenta en el avance. Incluye lo que falta de los lotes abiertos y lo que quedó por debajo del estimado en los finalizados.'])}</header>
  ${tile('cosecha', 'En cosecha', plural(Z.lots.active, 'lote') + (Z.lots.active ? ha(o.area) : ''), T(o.tReal ?? 0), none(o.share) ? 'ingresadas' : `<em>ingresadas · </em>${pct(o.share).replace(' ', '\u00a0')} de lo estimado`, none(o.share) ? null : o.share)}${tile('pendientes', 'Lotes pendientes', waitingText(Z, true) + ha(w.area), blind ? '—' : T(w.tEst ?? 0), blind ? 'sin estimado' : 'estimadas')}${none(Z.left) ? '' : tile('saldo', 'Saldo de la zafra', madeWord(Z) === 'cosechadas' ? 'Meta menos cosechado' : 'Meta menos ingresado', T(Z.left), S.calc.since ? 'en las entregas elegidas' : Z.goal > 0 ? `${pct(Z.left / Z.goal).replace(' ', '\u00a0')} de la meta` : '')}</article>`;
}

/* ---------- Proyección de cierre ---------- */
/** Contra la meta: arriba, cerca (hasta 2 % por debajo), abajo o igual. El signo y el texto lo dicen también, no solo el color. */
export const verdict = change => none(change) ? null : change >= 0.0005 ? ['up', '▲', 'Sobre la meta'] : change > -0.0005 ? ['same', '=', 'En la meta'] : change > -0.02 ? ['near', '≈', 'Cerca de la meta'] : ['down', '▼', 'Debajo de la meta'];
function proyeccion(R, k, label) {
  const P = projection(R, k), notes = projectionNotes(P), cover = notes.find(n => /^Cobertura/.test(n)) || '', most = Math.max(0, ...P.list.map(s => Math.abs(s.change || 0) * 100)), end = [1, 2, 3, 5, 10, 15, 20, 30, 50, 100].find(n => n >= most) || Math.ceil(most / 50) * 50;
  // Una sola escala para los tres, centrada en la meta: la barra es lo que sobra (derecha) o lo que falta (izquierda). Desde cero, una diferencia de 1 o 2 % no se vería.
  const chart = (s, v) => { const w = Math.min(50, Math.abs(s.change) * 5000 / end); return `<span class="co-pj__bar" aria-hidden="true"><i data-v="${v}" style="${s.change < 0 ? 'right' : 'left'}:50%;width:${w.toFixed(2)}%"></i><u></u></span><span class="co-pj__ax" aria-hidden="true"><small>−${end} %</small><small>Meta</small><small>+${end} %</small></span>`; };
  const card = s => { const v = verdict(s.change); return `<article class="co-pj__c" data-k="${s.key}"${v ? ` data-v="${v[0]}"` : ''}><header><h3>${s.name}</h3>${v ? `<span class="co-pj__s" data-v="${v[0]}"><i aria-hidden="true">${v[1]}</i> ${v[2]}</span>` : ''}</header>${v ? `<p class="co-pj__t"><strong>${T(s.tons)}</strong> <span>Ton proyectadas</span></p>${chart(s, v[0])}<dl><div><dt>TCH proyectado</dt><dd>${T(s.tch)}</dd></div><div><dt>Diferencia Ton</dt><dd data-v="${v[0]}">${signed(s.dT)}</dd></div><div><dt>Variación</dt><dd data-v="${v[0]}">${signed(s.change * 100, 1)} %</dd></div></dl>` : '<p class="co-pj__no">Datos insuficientes</p>'}</article>`; };
  const how = ['<b>TCH actual:</b> lo que falta cortar rinde el TCH real de lo finalizado' + (P.tch === null ? '.' : ` (${T(P.tch)}).`), '<b>Tendencia de cumplimiento:</b> lo que falta cumple su estimado en la proporción de lo finalizado' + (P.factor === null ? '.' : ` (${pct(P.factor)}).`), '<b>Sin pérdidas adicionales:</b> lo que falta cumple su estimado.', ...notes.filter(n => n !== cover && !P.blocked).map(esc), '«Cerca de la meta» es hasta 2 % por debajo.', PROJECTION_WARN];
  return `<section class="co-card co-pj" id="proyeccion"><details class="co-det" data-farm="proyeccion"${S.openFarms.has('proyeccion') ? ' open' : ''}><summary>${PROJECTION_TITLE}</summary><div class="co-pj__b"><div class="co-pj__h">${P.blocked ? '' : `<p class="co-pj__goal"><i aria-hidden="true"></i><span>${goalName(P, 'Meta')}${label ? ` · ${label}` : ''}</span> <strong>${P.goal > 0 ? `${T(P.goal)} Ton` : '—'}</strong></p>`}${P.blocked ? `<p class="co-pj__stop">${esc(notes[0])}</p>` : tip('Cobertura de la proyección', [esc(cover)].filter(Boolean), {chip: 'Cobertura parcial', kind: 'warn'})}${tip('Cómo se calcula', how)}</div><div class="co-pj__g">${P.list.map(card).join('')}</div></div></details></section>`;
}

/* ---------- Pantalla ---------- */
/** Nombres cortos de los estimados: «Oficial Oct-26», «Optimista Oct-26» y «Reest. Dic-26». */
const labels = ({aforo, zafra}) => { const month = refLabel(OFFICIAL, {aforo, zafra}).replace(/^Est\. /, ''); return {octubre: `Oficial ${month}`, optimista: `Optimista ${month}`, dic: `Reest. Dic-${String(zafra).slice(0, 2)}`}; };
/** Selector del estimado, en una sola lista. Los no oficiales van en su grupo y, elegidos, llevan su aviso a la vista. */
function estimate(refs, can, now, o) {
  if (refs.length < 2 || !can.length) return ''; const name = labels(o), no = r => r === 'dic' && !o.zones.every(z => z === 'productores') ? ' (solo Productores)' : ' (sin dato)', option = r => `<option value="${r}"${r === now ? ' selected' : ''}${can.includes(r) ? '' : ' disabled'}>${name[r]}${can.includes(r) ? '' : no(r)}</option>`;
  return `<label class="co-xsel"${now === OFFICIAL ? '' : ' data-off'}><select data-act-change="referencia" data-casur-query aria-label="Estimado con el que se compara">${refs.filter(r => r === OFFICIAL).map(option).join('')}<optgroup label="No oficiales">${refs.filter(r => r !== OFFICIAL).map(option).join('')}</optgroup></select>${now === OFFICIAL ? '' : '<b>No oficial</b>'}</label>`;
}
/** Estado de los datos en una palabra; cuándo se recibieron, al tocarlo. */
const freshChip = f => { if (!f) return ''; const [head, ...rest] = f.text.split(' · '); return tip('Estado de los datos', [esc(rest.length ? rest.join(' · ').replace(/^./, c => c.toUpperCase()) + '.' : f.text), f.own ? `<a href="#/datos">${plural(f.own, 'registro propio', 'registros propios')} sin uso</a>` : ''], {chip: esc(f.kind === 'ok' ? 'Actualizado' : head), kind: 'fresh-' + f.kind}); };
/**
 * @param o.s ámbito elegido · o.title su nombre · o.zones zonas de sus lotes · o.split fincas con lotes en más de una zona · o.R y o.Z sus resultados y su zafra · o.tree resultados de toda la empresa · o.k estimado
 * @param o.refs, o.can estimados que existen y los que valen para este ámbito · o.combo buscador · o.exports botones de reportes · o.fresh estado de los datos · o.since filtro de entregas activo
 */
export function executive(o) {
  const path = pathOf(o.s, o.zones), back = '<nav class="co-xpath" aria-label="Ámbito"><button type="button" data-act="nivel" data-value="todo">‹ Volver a Todo CASUR</button></nav>', crumbs = o.s === 'todo' ? '' : path.length ? `<nav class="co-xpath" aria-label="Ámbito">${path.map(k => `<button type="button" data-act="nivel" data-value="${k}">${NODES[k].name}</button>`).join('<i aria-hidden="true">›</i>')}<i aria-hidden="true">›</i></nav>` : back;
  // El renglón de lo elegido queda a la vista: se abren los que lo contienen, una vez por cada cambio de ámbito.
  if (S.treeFor !== o.s) { S.treeFor = o.s; for (const k of path) S.openTree.add(k); }
  return `<header class="co-xhead"><div class="co-xhead__t">${crumbs}<div class="co-xhead__h"><h1 tabindex="-1">${esc(o.title)}</h1>${freshChip(o.fresh)}</div></div><div class="co-xhead__do">${o.combo}${estimate(o.refs, o.can, o.k, o)}<div class="co-row co-scope__do">${o.exports}</div></div></header>${o.since}${o.need}
  ${results(o.R, o.Z, o.k)}${comparativo(o.tree, o.k, o.s, o.split)}
  <section class="co-z" aria-label="Zafra">${progress(o.R, o.Z, o.k, o.states, o.notes)}${tracking(o.Z)}</section>
  ${proyeccion(o.R, o.k, o.can.length ? labels(o)[o.k] : '')}${o.aside}`;
}
