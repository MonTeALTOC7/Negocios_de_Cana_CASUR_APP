/* Vista ejecutiva de Avance: el mismo motor y las mismas cifras de la vista operativa y de los informes, en el orden en que las lee la gerencia:
   lo finalizado, su comparativo por ámbito, el avance de la zafra, el seguimiento y, si se abre, la proyección de cierre.
   El comparativo es también la navegación: elegir un renglón cambia el ámbito de toda la pantalla y de sus reportes. */
import {esc, num, signed, pct, date, plural} from '../../../core/harvest/format.js';
import {AMBITOS, OFFICIAL} from '../../../core/harvest/program.js';
import {S} from './state.js';
import {comparative, byFarm, entries, SOFT, tone} from './results.js';
import {totalNotes, refLabel, NAMES} from './compare.js';
import {advance, follow, against, harvestedArea} from './views-avance.js';
import {cells, headOf, RESULT} from './views-board.js';
import {projection, projectionNotes, goalName, PROJECTION_TITLE, PROJECTION_WARN} from './projection.js';

const none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v), url = id => '#/lote/' + encodeURIComponent(id);
const CHEVRON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
/** El orden de la empresa. Productores es la zona 5: un solo renglón. La caña de intercambio no está: va aparte. */
const NODES = {todo: {name: 'Todo CASUR', sub: 'Zonas 1, 2, 3 y 5', level: 0, kids: ['casur', 'productores'], zones: AMBITOS.todo.zones}, casur: {name: 'CASUR', sub: 'Zonas 1, 2 y 3', level: 1, up: 'todo', kids: ['zona:sur', 'zona:centro', 'zona:norte'], zones: AMBITOS.casur.zones},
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
const node = (k, now) => { const n = NODES[k], units = unitsIn(n.zones); return row({key: k, name: n.name, sub: [n.sub, units.length ? plural(units.reduce((a, u) => a + u.lots, 0), 'lote') : ''].filter(Boolean).join(' · '), level: n.level, c: comparative({units}, tree.k), scope: k, fold: n.kids || units.length ? k : null}, now); };
/** Lo que se ve al abrir un renglón: las zonas de un ámbito, las fincas de una zona, o los bloques y lotes de una finca. */
export function branch(key, now = tree.now) {
  const n = NODES[key]; if (n?.kids) return n.kids.map(k => node(k, now)).join('');
  if (n) return byFarm(unitsIn(n.zones)).map(f => row({name: f.name, sub: plural(f.lots, 'lote'), level: n.level + 1, c: comparative(f, tree.k), scope: 'finca:' + f.farm + (tree.split.has(f.farm) ? '@' + n.zones[0] : ''), fold: `${key}>${f.farm}`}, now)).join('');
  const [zone, farm] = key.split(/>(.*)/s), level = (NODES[zone]?.level ?? 1) + 2, list = entries(unitsIn(NODES[zone]?.zones || []).filter(u => u.farm === farm), S.calc.blocks, tree.k);
  // El rendimiento de un bloque es el del conjunto: sus lotes van debajo, con lo que báscula registró en cada uno.
  return list.map(e => row({name: e.name, sub: e.sub, level, kind: 'lote', c: e.c, href: e.block ? '#/bloque/' + encodeURIComponent(e.block) : url(e.id)}, now) + e.kids.map(x => row({name: x.name, sub: x.tickets ? plural(x.tickets, 'boleto') : '', level: level + 1, kind: 'parte', c: {...x.c, lots: 1}, href: url(x.id)}, now)).join('')).join('') + (list.some(e => e.kids.some(x => x.c.ref)) ? `<p class="co-small co-muted co-rt__note">${SOFT}</p>` : '');
}
/** @param roots de dónde arranca: toda la empresa o, con el reestimado, solo los productores que cubre. */
function comparativo(R, k, now, split) {
  tree = {R, k, now, split}; const root = k === 'dic' ? 'productores' : 'todo', all = comparative({units: unitsIn(NODES[root].zones)}, k);
  return `<section class="co-card co-tree" id="comparativo" aria-label="Comparativo de resultados"><div class="co-row co-row--between"><h2>Comparativo de resultados</h2><span class="co-muted co-small">Lotes finalizados</span></div><div class="co-rt" data-cols="final">${headOf(RESULT, 'Ámbito, finca y lote')}${node(root, now)}</div>${k === 'dic' ? '<p class="co-small co-muted">El reestimado de diciembre cubre solo Productores.</p>' : ''}${now === root ? '' : totalNotes(all, k).map(n => `<p class="co-small co-muted">${esc(n)}</p>`).join('')}</section>`;
}

/* ---------- Resultados de lo finalizado ---------- */
const diff = (v, text, final) => `<i class="co-v${final ? ' co-v--arrow' : ''}" data-v="${final ? tone(v) : 'same'}">${text}</i>`;
function results(R, Z, k) {
  const r = Z.result, n = Z.lots.final, own = harvestedArea(R, k), idle = r.rated ? Math.max(0, r.area - own.done) : 0, cell = (key, label, value, unit, sub) => `<div class="co-xk__c" data-k="${key}"><dt>${label}</dt><dd><strong>${value}</strong>${unit ? ` <span>${unit}</span>` : ''}</dd><dd class="co-xk__s">${sub}</dd></div>`, day = v => v ? date(v.slice(0, 10)).slice(0, 6) : '';
  if (!n) return '<section class="co-card co-xk" aria-label="Resultados de cosecha finalizada"><h2>Resultados de cosecha finalizada</h2><p class="co-muted">Todavía no hay lotes finalizados. El resultado aparece al cerrar el primero con su área.</p></section>';
  const range = r.first && r.last ? `Ingresos del ${day(r.first)} al ${day(r.last)}` : '', bare = r.rated ? '' : 'sin resultado comparable';
  return `<section class="co-card co-xk" aria-label="Resultados de cosecha finalizada"><div class="co-row co-row--between"><h2>Resultados de cosecha finalizada</h2><span class="co-muted co-small">${range}</span></div><dl>
  ${cell('toneladas', 'Toneladas reales', T(r.tReal), 'Ton', r.rated ? `${diff(r.dT, signed(r.dT), true)} contra ${T(r.tEst)} estimadas` : bare)}
  ${cell('tch', 'TCH real', T(r.tchReal), 'Ton/ha', r.rated ? `${diff(r.dTch, signed(r.dTch), true)} contra ${T(r.tchEst)} estimado` : bare)}
  ${cell('area', 'Área cosechada confirmada', T(own.done + own.out), 'ha', plural(n, 'lote finalizado', 'lotes finalizados') + (idle > 0.005 ? ` · ${T(idle)} ha cerradas sin entregas` : ''))}
  ${cell('variacion', 'Variación TCH', r.rated ? diff(r.varTch * 100, `${signed(r.varTch * 100, 1)} %`, true) : '—', '', r.rated && r.tEst > 0 ? `Cumplimiento en toneladas: ${pct(r.tReal / r.tEst).replace(' ', '\u00a0')}` : bare)}</dl>${totalNotes(r, k).map(x => `<p class="co-small co-muted">${esc(x)}</p>`).join('')}</section>`;
}

/* ---------- Proyección de cierre ---------- */
function proyeccion(R, k) {
  const P = projection(R, k), card = (s, i) => `<article class="co-pj__c" data-k="${s.key}"><h3><small>Escenario ${i + 1}</small>${s.name}</h3>${s.tons === null ? '<p class="co-pj__no">Datos insuficientes</p>' : `<p class="co-pj__t"><strong>${T(s.tons)}</strong> <span>Ton al cierre</span></p>${against(s.tons, P.goal)}<dl><div><dt>TCH proyectado</dt><dd>${T(s.tch)}</dd></div><div><dt>Diferencia</dt><dd>${signed(s.dT)} Ton</dd></div><div><dt>Variación</dt><dd>${signed(s.change * 100, 1)} %</dd></div></dl>`}<p class="co-small co-muted">${s.hint}${s.key === 'tch' && P.tch !== null ? `: ${T(P.tch)}` : s.key === 'cumplimiento' && P.factor !== null ? `: ${pct(P.factor)}` : ''}.</p></article>`;
  return `<section class="co-card co-pj" id="proyeccion"><details class="co-det" data-farm="proyeccion"${S.openFarms.has('proyeccion') ? ' open' : ''}><summary>${PROJECTION_TITLE}</summary><div class="co-pj__b"><p class="co-pj__w">${PROJECTION_WARN} Contra ${goalName(P, NAMES[k].low)}${P.goal > 0 ? `: ${T(P.goal)} Ton` : ''}.</p><div class="co-pj__g">${P.list.map(card).join('')}</div>${projectionNotes(P).map(n => `<p class="co-small co-muted">${esc(n)}</p>`).join('')}</div></details></section>`;
}

/* ---------- Pantalla ---------- */
/** Selector del estimado, en una sola lista. Lo no oficial lo dice su nombre. */
function estimate(refs, can, now, {aforo, zafra, zones}) {
  if (refs.length < 2 || !can.length) return ''; const no = r => r === 'dic' && !zones.every(z => z === 'productores') ? ' (solo Productores)' : ' (sin dato)'; const month = refLabel(OFFICIAL, {aforo, zafra}).replace(/^Est\. /, ''), label = {octubre: `Oficial ${month}`, optimista: `Optimista ${month} · no oficial`, dic: `Reestimado Dic-${String(zafra).slice(0, 2)} · no oficial`};
  return `<label class="co-xsel"${now === OFFICIAL ? '' : ' data-off'}><span>${now === OFFICIAL ? 'Estimado' : 'No oficial'}</span><select data-act-change="referencia" data-casur-query aria-label="Estimado con el que se compara">${refs.map(r => `<option value="${r}"${r === now ? ' selected' : ''}${can.includes(r) ? '' : ' disabled'}>${label[r]}${can.includes(r) ? '' : no(r)}</option>`).join('')}</select></label>`;
}
/**
 * @param o.s ámbito elegido · o.title su nombre · o.zones zonas de sus lotes · o.split fincas con lotes en más de una zona · o.R y o.Z sus resultados y su zafra · o.tree resultados de toda la empresa · o.k estimado
 * @param o.refs, o.can estimados que existen y los que valen para este ámbito · o.combo buscador · o.exports botones de reportes · o.fresh estado de los datos · o.since filtro de entregas activo
 */
export function executive(o) {
  const path = pathOf(o.s, o.zones), back = '<nav class="co-xpath" aria-label="Ámbito"><button type="button" data-act="nivel" data-value="todo">‹ Volver a Todo CASUR</button></nav>', crumbs = o.s === 'todo' ? '' : path.length ? `<nav class="co-xpath" aria-label="Ámbito">${path.map(k => `<button type="button" data-act="nivel" data-value="${k}">${NODES[k].name}</button>`).join('<i aria-hidden="true">›</i>')}<i aria-hidden="true">›</i></nav>` : back;
  // El renglón de lo elegido queda a la vista: se abren los que lo contienen, una vez por cada cambio de ámbito.
  if (S.treeFor !== o.s) { S.treeFor = o.s; for (const k of path) S.openTree.add(k); }
  return `<header class="co-xhead"><div class="co-xhead__t">${crumbs}<h1 tabindex="-1">${esc(o.title)}</h1>${o.fresh}</div><div class="co-xhead__do">${o.combo}${estimate(o.refs, o.can, o.k, o)}<div class="co-row co-scope__do">${o.exports}</div></div></header>${o.since}${o.need}
  ${results(o.R, o.Z, o.k)}${comparativo(o.tree, o.k, o.s, o.split)}
  <section class="co-sum co-sum--x" aria-label="Zafra">${advance(o.R, o.Z, {states: o.states, notes: o.notes, title: 'Avance general de la zafra'})}${follow(o.Z, {since: !!S.calc.since})}</section>
  ${proyeccion(o.R, o.k)}${o.aside}`;
}
