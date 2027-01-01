/* Cosecha · seguimiento de la zafra por lote. Datos privados de este equipo; el Maestro publicado es de solo lectura. */
import {protectModuleActivity} from '../../../core/updates/activity-guard.js';
import {CHANNEL, WINDOW} from '../../../core/harvest/db.js';
import {S, READER, readRef, setRef, setView, saveScope, start, reload, loadMaestro, pickSeason, recompute, decide, decision, save as store, uid, db, onSave, hooks} from './state.js';
import {areasSheet} from './views-board.js';
import {finalizeSheet, finalizePreview, readClosing, convertSheet, readConvert, cutSheet, readCut, absorb} from './views-cierre.js';
import {createSync} from '../../../core/harvest/sync.js';
import {SYNC} from '../../../core/harvest/sync-config.js';
import {valid} from './package.js';
import * as M from './views-map.js';
import * as PR from './program-report.js';
import {preview} from './preview.js';
import {$, $$, ICON, toast, busy, save, setTheme, sheet} from './ui.js';
import {date, civil, num, plural} from '../../../core/harvest/format.js';
import {norm, reference, scopeOf, AMBITOS, OFFICIAL} from '../../../core/harvest/program.js';
import * as R from './reports.js';
import {onlyDecember, curve, choices, effective, NAMES} from './compare.js';
import {results as summarize, total as totalOf, waitText, delivered, comparative, blockLabel, codesOf, entries} from './results.js';
import {farmOf, looseOf, areaOf} from './metrics.js';
import * as SR from './status-report.js';
import {weighing} from './weighing.js';
import {cutData, isCut} from './cuts.js';
import {layers} from './sector.js';
import {fonts, mapBox, mapHeight} from './map-image.js';
import * as V from './views.js';
import * as D from './views-data.js';
import * as A from './views-audit.js';
import * as EV from './views-evolucion.js';

export const COSECHA_VERSION = '2.15.0';
protectModuleActivity(window);
/* Cosecha es una vista del Maestro de Lotes. Integrada, comparte su navegación: abre la ficha, el histórico y el mapa del lote
   en el Maestro, y el Maestro abre acá el lote o la finca que se estaba viendo. Abierta sola (enlace antiguo) funciona igual. */
const HOST = (() => { try { return new URLSearchParams(location.search).get('en') === 'maestro' && window.parent !== window ? window.parent.CASUR_COSECHA_HOST || null : null; } catch { return null; } })();
if (HOST) document.documentElement.dataset.en = 'maestro';
V.setHost(HOST);
window.CASUR_COSECHA_GO = route => { if (location.hash === route) void paint(); else location.hash = route; };
const NAV = [['hoy', 'Avance'], ['lotes', 'Lotes'], ['programa', 'Programa'], ['mapa', 'Mapa'], ['datos', 'Datos']], view = $('#view'), PARENT = {lote: 'lotes', bloque: 'lotes', conciliar: 'datos', auditoria: 'datos', fuentes: 'datos', cargar: 'datos', publicar: 'datos', liquidacion: 'datos', revisar: 'hoy', evolucion: 'hoy'};
let depth = history.state?.n || 0, listY = 0, listAt = '', paintedPackage = null, dirty = false, savedForm = '', wait = 0;
history.scrollRestoration = 'manual';
const formOpen = () => !!document.querySelector('form[data-form=area],form[data-form=bloque],form[data-form=tramo]') && dirty;
window.CASUR_MODULE_BRIDGE = Object.freeze({protocolVersion: 1, moduleId: 'cosecha', getActiveContext: () => ({route: location.hash}),
  async checkpoint() {
    if (document.body.getAttribute('aria-busy') === 'true') return {ok: false, status: 'operation-active'};
    if (D.hasPending() || formOpen()) { toast('Hay algo revisado o escrito sin guardar. Guardalo o cancelalo antes de salir.', 7000); return {ok: false, status: 'form-pending'}; }
    return {ok: true, status: 'saved'};
  }});
const ROUTES = {hoy: async (_, p) => { const f = p.get('finca'); if (f) { const k = V.farmScope(f); if (k) await setScope(k); history.replaceState(history.state, '', '#/hoy'); } return V.home(); }, lotes: (_, p) => V.lots(p), lote: id => V.lot(id), bloque: id => V.block(id), programa: () => V.programa(), fuentes: () => V.fuentes(), cargar: () => D.cargar(), liquidacion: () => D.liquidacion(), conciliar: () => D.conciliar(), datos: () => D.datos(), auditoria: () => A.auditoria(), evolucion: () => EV.evolucion(V.evolutionOf()), mapa: () => M.mapa(), revisar: () => D.revisar(), publicar: async () => D.publicar(await sync.own())};
let turn = 0;
/** La barra de lo elegido y las casillas de la pantalla, siempre de acuerdo. */
function selection() {
  let bar = $('#selbar'); if (!bar) { bar = document.createElement('div'); bar.id = 'selbar'; view.before(bar); } const html = V.selbar(); if (bar.innerHTML !== html) bar.innerHTML = html; document.documentElement.dataset.elegidos = String(S.selected.size);
  for (const c of $$('[data-select]')) { const ids = c.dataset.select.split(' '), n = ids.filter(i => S.selected.has(i)).length; c.checked = n === ids.length; c.indeterminate = n > 0 && n < ids.length; }
}
/** Mapa fijo de un bloque: los mismos polígonos e imagen de sus reportes. */
async function blockMap(mine) {
  const cv = $('[data-blockmap]'); if (!cv) return; const rows = cv.dataset.blockmap.split(',').map(i => S.calc.rows.get(i)).filter(Boolean), box = cv.closest('section');
  try { const {shapes} = await M.shapes(rows, 'estado'); if (mine !== turn || !cv.isConnected) return; if (!shapes.length) return void (box.hidden = true); const w = 760, h = mapHeight(shapes, w, 260, 520), k = 2; cv.width = w * k; cv.height = h * k; const g = cv.getContext('2d'); g.scale(k, k); await fonts(); await mapBox(cv, g, shapes, 1, 1, w - 2, h - 2); cv.dataset.state = 'listo'; } catch { box.hidden = true; }
}
async function paint(keep = false, top = 0) {
  if (!S.calc) return;   // todavía abriendo: la primera pantalla se pinta al terminar
  const mine = ++turn, [path, q = ''] = (location.hash.replace(/^#\/?/, '') || 'hoy').split('?'), [name, id] = path.split('/'), route = ROUTES[name] ? name : 'hoy', y = window.scrollY; let html;
  try { html = await ROUTES[route](id ? decodeURIComponent(id) : null, new URLSearchParams(q)); }
  catch (e) { console.error('[Cosecha]', e); html = `<section class="co-card co-card--err" role="alert"><h2>No se pudo abrir esta pantalla</h2><p>Tus datos no se modificaron. ${why(e).replace(/[<&]/g, '') || 'Volvé a intentar; si sigue, cerrá la app y abrila de nuevo.'}</p><div><a class="co-btn" href="#/hoy">Ir a Avance</a></div></section>`; }
  if (mine !== turn) return;
  if (route === 'lotes' && q) history.replaceState(history.state, '', '#/lotes');   // el filtro de «Avance» se aplica una vez; después mandan los que elija la persona
  // Guardar una decisión repinta la pantalla: lo que se estaba escribiendo en otro formulario se conserva.
  const typed = keep ? $$('form[data-form=area],form[data-form=bloque],form[data-form=tramo]').filter(f => `${f.dataset.form}|${f.dataset.id}` !== savedForm).map(f => [f.dataset.form, f.dataset.id, [...f.elements].filter(n => n.name && (n.type === 'checkbox' ? n.checked !== n.defaultChecked : n.tagName === 'SELECT' ? n.selectedIndex !== Math.max(0, [...n.options].findIndex(o => o.defaultSelected)) : n.value !== n.defaultValue)).map(n => [n.name, n.type === 'checkbox' ? n.checked : n.value, n.type === 'checkbox' ? n.value : ''])]).filter(x => x[2].length) : []; savedForm = '';
  // Cada detalle queda como la persona lo dejó: abierto o cerrado.
  const label = n => n.firstElementChild.textContent.replace(/[\d()]+/g, '') + '|' + (n.querySelector('form')?.dataset.id || n.closest('.co-item')?.querySelector('a')?.hash || n.closest('tr')?.cells[0].textContent || ''), open = new Map(keep ? $$('details', view).map(n => [label(n), n.open]) : []);
  view.dataset.route = route; view.innerHTML = html; dirty = false; for (const n of $$('details', view)) if (open.has(label(n))) n.open = open.get(label(n));
  for (const [kind, key, values] of typed) { const f = $$(`form[data-form=${kind}]`).find(n => n.dataset.id === key); if (f) { dirty = true; for (const [n, v, own] of values) if (typeof v === 'boolean') { const c = [...f.elements].find(x => x.name === n && x.type === 'checkbox' && x.value === own); if (c && !c.disabled) c.checked = v; } else if (f.elements[n]) f.elements[n].value = v; } }
  $('#season').textContent = 'Cosecha ' + S.zafra; $('#cutChip').textContent = V.header(); // En la vista ejecutiva no hay menú operativo: de lo que se abre desde ella se vuelve con la flecha.
  const chief = S.view === 'ejecutiva' && !V.noData(); document.documentElement.dataset.menu = chief ? 'no' : 'si'; $('#back').hidden = chief ? route === 'hoy' : !PARENT[route]; $('#vista').innerHTML = route === 'hoy' && $('.co-vista--in') ? V.viewSwitch() : ''; document.documentElement.dataset.vista = route === 'hoy' ? S.view : '';
  for (const a of $$('#nav a')) if (a.dataset.r === (PARENT[route] || route)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  window.scrollTo(0, keep ? y : top); selection(); void blockMap(mine);
  if (route === 'mapa') { M.unmount(); await M.mount(); if (mine !== turn) return; } else M.unmount();
  document.documentElement.dataset.ready = route;
}
/* Datos oficiales: se comprueban solos al abrir la app, al entrar a Cosecha, al volver la conexión, al volver a la app, cada pocos minutos y después de
   guardar algo. Preguntar cuesta unos bytes; se descarga nada más lo que falta. */
const sync = createSync({config: SYNC, store: db, validate: valid});
const mark = () => JSON.stringify([S.reader, S.sync.signedIn, S.sync.role, S.sync.approved, S.sync.pending, S.sync.rejected, S.sync.last?.ok, S.sync.last?.error, S.sync.received?.at]);
const quiet = () => !D.hasPending() && !formOpen() && document.body.getAttribute('aria-busy') !== 'true';
const onStatus = hash => ['', '#/hoy', '#/datos', '#/revisar', '#/publicar'].includes(hash);
async function cycle(manual = false) {
  if (!sync.configured || !S.calc) return null;   // antes de terminar de abrir no hay nada que repintar
  const before = mark(), r = await sync.run(); S.sync = await sync.status();
  if (r.got || r.sent) await reload();
  if ((r.got || manual || (before !== mark() && onStatus(location.hash))) && (manual || quiet())) await paint(true);
  document.documentElement.dataset.sync = r.ok ? 'ok' : r.kind;
  return r;
}
let syncWait = 0;
const soon = (ms = 1500) => { clearTimeout(syncWait); syncWait = setTimeout(() => void cycle().catch(() => {}), ms); };
onSave(() => soon()); if (sync.configured) hooks.restore = ids => sync.restore(ids);
window.addEventListener('online', () => soon(300)); window.addEventListener('offline', () => { if (sync.configured && S.calc && onStatus(location.hash) && quiet()) void paint(true); });
// Integrada en el Maestro, la vista se esconde sin cerrarse: volver a verla también es entrar a Cosecha.
if (sync.configured && 'IntersectionObserver' in window) new IntersectionObserver(l => { if (l.some(x => x.isIntersecting)) soon(300); }).observe(document.body);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(300); });
setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine !== false) soon(0); }, 5 * 60 * 1000);
window.CASUR_COSECHA_SYNC = () => cycle(true);
$('#nav').innerHTML = NAV.map(([id, label]) => `<a href="#/${id}" data-r="${id}">${ICON[id]}${label}</a>`).join('');
$('#back').addEventListener('click', () => { const r = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]; if (depth > 0) history.back(); else if (S.view === 'ejecutiva') { history.replaceState(history.state, '', '#/hoy'); void paint(); } /* sin menú, volver termina siempre en Avance */ else location.hash = '#/' + (PARENT[r] || 'hoy'); });
document.addEventListener('click', e => { if (/^#\/(lotes|hoy)?/.test(location.hash) && e.target.closest('a')) { listY = window.scrollY; listAt = location.hash || '#/hoy'; } });
window.addEventListener('hashchange', () => {
  // Cada entrada del historial recuerda su profundidad: así se distingue volver de avanzar.
  clearTimeout(wait); const n = history.state?.n, back = Number.isInteger(n) && n < depth, top = back && (location.hash || '#/hoy') === listAt ? listY : 0; if (Number.isInteger(n)) depth = n; else history.replaceState({n: ++depth}, ''); if (!back && /^#\/lotes/.test(location.hash)) S.limit = 60;
  if (!/^#\/(cargar|datos|liquidacion)/.test(location.hash) && D.hasPending()) { D.dropPending(); toast('El archivo revisado no se guardó.'); } void paint(false, top); });

/** Área de un tramo: la decisión guarda también lo que decía el archivo y lo que se infirió, para poder rastrearla. */
const tramo = (id, value, how, why = '') => { const q = S.calc.program.lots.get(id.split('#')[0])?.tramos.find(x => x.id === id); return decide('tramo', id, value, value === null || !q ? null : {how, file: q.areaInFile ?? null, inferred: q.areaInferred, tch: q.tch, tons: q.tons, why: why || null}); };
const results = (limit = 60) => { const box = $('#results'); if (!box) return; S.limit = limit; box.innerHTML = V.results(limit); const n = V.filterCount(); $('[data-count]').textContent = n ? `(${n})` : ''; $('[data-clear]').hidden = !n; selection(); };
/* Reportes: lo que se está viendo, con las mismas cuentas. */
const stampFile = (blob, name, type) => new File([blob], name, {type});
const plainName = l => l.name || 'Sin nombre', plainLot = l => l.lot || V.code(l);
/** De qué se informa: el ámbito, los lotes filtrados, un bloque o un lote; con su título, su nota de alcance y sus resultados. */
function subject(ctx, want = OFFICIAL, off = new Set(), only = '') {
  const [kind, id] = ctx.split(/:(.*)/s), c = S.calc, f = S.filters, area = kind === 'ambito' && AMBITOS[V.scope()] ? V.scope() : '', general = ['casur', 'todo'].includes(area), one = kind === 'lote' ? c.rows.get(id) : null, b = kind === 'bloque' ? V.blockRows(id) : null, all = ids => ids.map(i => c.rows.get(i)).filter(Boolean);
  // Un lote cuya caña no se puede separar se informa como en la pantalla: con su bloque o con el lote del que se dividió.
  const mixed = one?.mixed, joint = !mixed && one?.joint?.pending, linked = one && !mixed && !joint ? [one, ...one.united.map(i => c.rows.get(i)).filter(Boolean)] : null;
  const rows = [...(mixed ? all(mixed.lots) : joint ? all([one.id, one.joint.with]) : linked ? linked : b ? b.rows : kind === 'seleccion' ? all([...S.selected]) : kind === 'filtro' ? V.filtered() : V.scopeRows().filter(V.active))], names = [...new Set(rows.map(r => plainName(r.lot)))].join(', ');
  // Al comparar con el oficial no se nombra un lote que existe nada más en el reestimado: su estimado es el del lote del que salió.
  // El lote que una división de diciembre separó va con el suyo aunque el filtro no lo traiga: sin él, el resultado quedaría «por conciliar».
  if (!one) { const ids = new Set(rows.map(r => r.id)); rows.push(...[...new Set(rows.flatMap(r => r.united || []))].filter(i => !ids.has(i)).map(i => c.rows.get(i)).filter(r => r && onlyDecember(r))); }
  const everyFarm = new Map(rows.filter(r => r.tons !== null || r.manual?.value === 'final').map(r => [farmOf(r.lot), plainName(r.lot)]).sort((a, b) => a[1].localeCompare(b[1], 'es'))); if (off.size) rows.splice(0, rows.length, ...rows.filter(r => !off.has(farmOf(r.lot))));   // fincas que se dejan afuera solo de este informe
  const ref = effective(want, rows), hide = ref === 'dic' ? null : onlyDecember, named = hide && rows.some(r => !hide(r)) ? rows.filter(r => !hide(r)) : rows, tag = named.map(r => plainLot(r.lot)).sort();
  const farmName = [...new Set(rows.map(r => plainName(r.lot)))], label = x => `${farmName.length === 1 ? farmName[0] + ' · ' : ''}${blockLabel(x.name, rows).name}`, title = mixed ? label(mixed) : one ? `${names} · ${tag.length > 1 ? 'Lotes' : 'Lote'} ${tag.join(' y ')}` : b ? (b.saved ? label(b.saved) : `${names} · Lotes ${tag.join(', ')}`) : kind === 'seleccion' ? (names.length < 40 ? names : 'Selección de lotes') : V.scopeTitle();
  const ranged = kind === 'filtro' && !!(f.desde || f.hasta), inside = ranged ? rows.flatMap(r => V.inRange(r, f)) : null, picked = kind === 'filtro' ? V.filterText(ref === 'dic') : '', chosen = (kind === 'filtro' && (V.filterCount() > 0 || !!String(f.q || '').trim() || !!f.estado || !!f.aviso)) || kind === 'seleccion', L = area ? looseOf(c, area) : null, loose = L && !off.size ? L.mine : [], aside = area === 'todo' && !off.size ? [[[...c.rows.values()].filter(r => scopeOf(r.lot) === 'intercambio').reduce((n, r) => n + (r.tons || 0), 0) + L.exchange.reduce((n, q) => n + q.tons, 0), 'caña de intercambio'], [L.external.reduce((n, q) => n + q.tons, 0), 'caña externa']].filter(x => x[0] > 0) : [], out = loose.reduce((n, q) => n + q.tons, 0), ids = new Set(rows.map(r => r.id));
  // Un bloque de cargas mezcladas elegido a medias no tiene resultado: se dice qué falta.
  const cutOff = [...new Set(rows.filter(r => r.mixed && !r.mixed.lots.every(i => ids.has(i))).map(r => r.mixed))].map(x => `Al ${blockLabel(x.name, x.lots.map(i => c.rows.get(i)).filter(Boolean)).name.replace(/^B/, 'b')} le ${x.lots.filter(i => !ids.has(i)).length === 1 ? 'falta el lote' : 'faltan los lotes'} ${x.lots.filter(i => !ids.has(i)).map(i => plainLot(c.program.lots.get(i) || {lot: i.split('|')[1] || i})).join(', ')}: sus cargas están mezcladas y no se le atribuye un resultado`);
  const note = [...cutOff, joint && tag.length > 1 ? `Resultado conjunto de ${tag.join(' y ')}: báscula no los distingue` : '', ranged ? `Recibido en esas fechas: ${num(inside.reduce((n, q) => n + q.tons, 0), 2)} Ton` : '', c.since ? `Entregas desde el ${date(c.since)}` : '', out > 0 ? `Sin contar ${num(out, 2)} Ton de boletos sin conciliar` : '', ...aside.map(([n, x]) => `Aparte: ${num(n, 2)} Ton de ${x}`)].filter(Boolean).join(' · '), last = [...c.tickets.values()].reduce((x, q) => !q.excluded && q.ts > x ? q.ts : x, '');
  return {ctx, kind, rows, one, title, note, general, ranged, loose: out, blocks: c.blocks, scopeNote: [area ? V.scopeNote(area) : '', off.size ? `${everyFarm.size - off.size} de ${everyFarm.size} fincas` : '', picked].filter(Boolean).join(' · '), farms: [...everyFarm], inRange: ranged ? inside.reduce((n, q) => n + q.tons, 0) : null, partial: chosen, ref, refs: choices(rows), aforo: c.program.aforo?.date || null, looseTickets: loose, zafra: S.zafra, cut: c.cut, hour: c.cut && last.slice(0, 10) === c.cut.date ? last.slice(11, 16) : '', at: new Date().toISOString(), ...cutOnly(summarize(rows, {hide}), only, one), tickets: inside || [...rows.flatMap(r => r.tickets), ...loose]};
}
/** Los estimados que cubren lo que se informa. Sale primero el que se está viendo en pantalla: el oficial, salvo que se haya elegido otro. */
const REFERENCE = m => m.refs.length > 1 ? m.refs.map(k => [k, NAMES[k].pick]) : null;
const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Lo que se le dice a la persona de un error: el motivo que escribió la app o la falta de espacio. Lo técnico queda en la consola. */
const why = e => e?.name === 'QuotaExceededError' ? 'El equipo no tiene espacio.' : e?.constructor === Error ? String(e.message || '') : '';
const FILE = {'': 'Comparativo', final: 'Finalizados', cosecha: 'En_cosecha', zafra: 'Ejecutivo_zafra', programacion: 'Programacion'};
/** Reportes de lo que se está viendo o de lo elegido, sin preguntar lo que la app ya sabe: un lote finalizado da su resultado, uno en cosecha su
    seguimiento, uno pendiente su programación, y lo mezclado va en secciones. Solo una zona entera ofrece además los informes por estado y el de zafra. */
/** El estimado marcado en la pantalla: la ficha de un lote o de un bloque resuelve con sus propios lotes; lo demás, con el ámbito. */
const seenRef = ctx => /^(lote|bloque):/.test(ctx) ? S.ref : V.refOf();
/** El informe de un solo tramo: su resultado y sus boletos, sin el resto del lote. */
function cutOnly(R, id, one) {
  const u = id ? R.units.find(x => x.tramo?.id === id) : null; if (!u) return {R}; const group = l => ({units: l, ...totalOf(l)}), none = group([]), it = group([{...u, tramo: {...u.tramo, of: areaOf(one.lot)}}]), done = u.state === 'final';
  return {R: {units: it.units, final: done ? it : none, active: done ? none : it, pending: none, all: it}, only: u};
}
/** Lo que se eligió en el último reporte: se recuerda en este equipo. */
const CHOICES = 'casur-cosecha-reporte', choicesOf = () => { try { return JSON.parse(localStorage.getItem(CHOICES)) || {}; } catch { return {}; } }, remember = x => { try { localStorage.setItem(CHOICES, JSON.stringify({...choicesOf(), ...x})); } catch { /* sin almacenamiento: vale para este reporte */ } };
/** El mapa de un lote con sus sectores dibujados: el incendio, lo cosechado y lo pendiente. */
async function sectored(r, only) { try { const {shapes} = await M.shapes([r], 'estado'), x = shapes[0] && layers(shapes[0], only); return x || {shapes, legend: []}; } catch { return {shapes: [], legend: []}; } }
async function informe(b) {
  const ctx = b.dataset.ctx, cutId = b.dataset.cut || '', liked = choicesOf(), subj = (...a) => { const m0 = subject(a[0], a[1], a[2], cutId), m = m0.only ? {...m0, tickets: m0.only.rows[0].tickets, title: `${m0.title} · Tramo ${m0.only.tramo.no}`} : m0; return ctx === 'ambito' ? m : {...m, perCage: m.tickets.length ? scaleOf(m).mean : null}; }, base = subj(ctx, seenRef(ctx)), wide = (ctx === 'ambito' || (ctx === 'filtro' && !base.partial)) && !V.scope().startsWith('finca:'), any = delivered(base.R).length > 0, plan = (wide && V.scope() === 'todo' ? [...new Set([...V.planRows(), ...base.rows])] : base.rows).filter(r => wide || r.manual?.value !== 'final'), P = programBuilder(plan, base.title, base.partial), withPlan = P.lots > 0;
  const options = [...(any || wide ? [['', wide ? 'Comparativo' : 'Resultado']] : []), ...(wide ? [['final', 'Finalizados'], ['cosecha', 'En cosecha'], ['zafra', 'Zafra']] : []), ...(withPlan ? [['programacion', 'Programación']] : [])];
  if (!options.length) { toast('Todavía no tiene programación ni entregas.'); return false; }
  const only = base.R.active.count === 0 ? 'Resultado' : base.R.final.count === 0 ? 'Seguimiento' : 'Comparativo'; if (!wide && options[0][0] === '') options[0][1] = only; let chosen = options[0][0]; const drawn = new Map();
  /** Los lotes con entregas, coloreados por estado; en una selección, también los pendientes. */
  const mapOf = async m => { const list = m.rows.filter(r => r.tons !== null || r.manual?.value === 'final' || (m.kind !== 'ambito' && m.kind !== 'filtro')), key = list.map(r => r.id).join(); if (!list.length || list.length > 400) return {shapes: [], legend: []}; if (list.length === 1 && list[0].cuts?.corte.some(c => c.geo)) return sectored(list[0], cutId); if (!drawn.has(key)) drawn.set(key, await M.shapes(list, 'estado').then(x => ({shapes: x.shapes, legend: x.tone.legend.length > 1 ? x.tone.legend.map(e => [e.color, e.label]) : []}), () => ({shapes: [], legend: []}))); return drawn.get(key); };
  const E = entries([...delivered(base.R), ...(wide ? [] : base.R.pending.units)], base.blocks), kids = blockDetail(base);   // un informe de un solo bloque trae sus lotes; los demás, solo si se piden
  const build = async (o, ref, {off, map, icons, kids, annex, full}) => {
    chosen = o; if (o === 'programacion') return (off.size ? programBuilder(plan.filter(r => !off.has(farmOf(r.lot))), base.title, true) : P).build('semana', map); const m = subj(ctx, ref, off), k = m.ref, wait = m.R.pending;
    if (o === 'zafra') return SR.seasonReport(m.R, m, {k, loose: m.loose, blocks: m.blocks, curve: curve(m.rows, {loose: m.looseTickets, start: S.calc.program.start, cut: S.calc.cut?.date})});
    if (!wide && m.kind !== 'seleccion' && m.kind !== 'lote' && m.kind !== 'bloque' && wait.lots) { const w = comparative(wait, k); m.waiting = `Pendientes: ${waitText(wait)} · ${num(w.area)} ha · ${num(w.tEst)} Ton estimadas.`; }
    return SR.comparativeReport(m.R, m, {which: o, k, zones: wide && m.general ? V.zoneName : null, blocks: m.blocks, kids, wide, annex: annex ? scaleOf(m) : null, full, icons, mapAt: map, pending: ['seleccion', 'bloque', 'lote'].includes(m.kind), ...(map !== 'no' ? await mapOf(m) : {})});
  };
  const excelOf = async (o, ref, off, kids, annex) => { const s = subj(ctx, ref, off), m = {...s, kids, annex: annex ? scaleOf(s) : null}, X = await D.loadXlsx(); save(R.fileName(m, 'Cosecha') + '.xlsx', new Blob([bookOf(m, X)], {type: xlsxType})); toast('Excel guardado.'); };
  await preview({title: base.title, name: ref => R.fileName(subj(ctx, chosen === 'programacion' ? OFFICIAL : ref), chosen === '' && !wide ? only : FILE[chosen]), dual: REFERENCE(base), initial: base.ref, options, build, farms: base.farms.length > 1 && ctx !== 'seleccion' ? base.farms : [], map: ['tabla', 'anexo', 'no'].includes(liked[wide ? 'mapWide' : 'map']) ? liked[wide ? 'mapWide' : 'map'] : wide ? 'no' : 'anexo', icons: wide ? null : !!liked.icons, remember: x => remember(wide && x.map ? {mapWide: x.map} : x), kids: E.some(e => e.kids.length) ? kids : null, annex: !wide && base.tickets.length ? !!liked.annex : null, lots: wide ? false : null, excel: excelOf}); return false;
}
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
/** ¿Lo que se informa es un solo bloque? Entonces su detalle va por defecto. */
const blockDetail = m => { const l = entries([...delivered(m.R), ...m.R.pending.units], m.blocks); return l.length === 1 && l[0].kids.length > 0; };
/** El detalle de báscula de lo que se informa. Un lote que existe solo en el reestimado se identifica como lo trae SIAGRI cuando el informe es oficial. */
const scaleOf = m => weighing(m.tickets, m.R, {k: m.ref, inRange: m.inRange, partial: a => [...(S.calc.shared.get(a.key) || [])].some(i => !m.rows.some(r => r.id === i)), nameOf: q => { const l = S.calc.program.lots.get(q.lotId), r = S.calc.rows.get(q.lotId); return {farm: l ? plainName(l) : q.name || '', lot: l && !(r && m.ref !== 'dic' && onlyDecember(r)) ? plainLot(l) : q.lot}; }});
const bookOf = (m, X) => R.executiveBook(m.R, m, X, {tickets: m.tickets, resolve: q => S.calc.program.lots.get(q.lotId)?.code || ''});
async function conciliacion() { busy(true); try { save(`Conciliacion_${(AMBITOS[S.recon.scope] || AMBITOS.productores).name.replace(/\s+/g, '_')}_${date(civil())}.xlsx`, new Blob([R.conciliationBook(S.calc.program, await D.loadXlsx(), S.recon.scope)], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); toast('Excel guardado.'); } finally { busy(false); } return false; }
/** Programación para productores: de lo que se está viendo (ámbito, filtros o lotes elegidos), con vista previa. */
async function programacion(ctx) {
  const [kind, id] = ctx.split(/:(.*)/s), rows = kind === 'seleccion' ? [...S.selected].map(i => S.calc.rows.get(i)).filter(Boolean) : kind === 'bloque' ? V.blockRows(id).rows : kind === 'filtro' ? V.filtered() : ctx === 'mapa' ? M.mapRows() : [...new Set([...V.planRows(), ...V.scopeRows()])], sel = kind === 'seleccion' || kind === 'bloque' || (ctx === 'mapa' && S.selected.size > 0) || (kind === 'filtro' && rows.length < V.scopeRows().length);
  const P = programBuilder(rows, V.scopeTitle(), sel); if (!P.lots) { toast('No hay lotes programados en lo que estás viendo.'); return; }
  await preview({title: 'Programación de cosecha · ' + P.title, dual: rows.some(r => reference.plan(r.lot)) && choices(rows).includes('dic') ? [['', NAMES.plan.plan], ['dic', NAMES.dic.pick]] : null, refsLabel: 'Toneladas de la programación', name: ref => `Programacion_${P.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}${sel ? '_seleccion' : ''}${ref ? '_reestimado' : ''}_${date(civil())}`, build: (o, ref, {map}) => P.build(o, map !== 'no', ref), map: 'si', options: P.many ? [['semana', 'Por semana'], ['finca', 'Por finca']] : []});
}
/** Páginas de programación de unos lotes, con su mapa por semana. Los polígonos se buscan una vez por referencia. */
function programBuilder(rows, scope, selection) {
  const names = [...new Set(rows.filter(r => r.lot.week || r.lot.plan).map(r => plainName(r.lot)))], title = names.length === 1 ? names[0] : scope, at = new Date().toISOString(), probe = PR.programModel(rows, {title, zafra: S.zafra, at}), drawn = {};
  return {title, lots: probe.lots.length, many: probe.many, async build(group, map = true, ref = '') { const m = PR.programModel(rows, {title, zafra: S.zafra, at, group, selection, planDate: S.calc.program.parts.plan?.source.planDate || null, withDic: ref === 'dic'}); if (map && !drawn[ref]) try { drawn[ref] = (await M.shapes(m.lots.map(x => x.row), 'semana')).shapes; } catch { drawn[ref] = []; } return PR.programPages(m, map ? drawn[ref] : []); }};
}
async function excel(b) {
  const ctx = b.dataset.ctx;
  document.querySelector('dialog.co-sheet')?.close();
  busy(true); try { const m = subject(ctx, seenRef(ctx)); m.kids = blockDetail(m); save(R.fileName(m, 'Cosecha') + '.xlsx', new Blob([bookOf(m, await D.loadXlsx())], {type: xlsxType})); toast('Excel guardado.'); } finally { busy(false); } return false;
}
const setScope = async v => { if (AMBITOS[v]) S.root = v; else if (AMBITOS[S.scope]) S.root = S.scope; S.scope = v; S.week = null; S.allGroups = false; S.filters = {}; S.limit = 60; await saveScope(v); };
/** Un lote liquidado por Montelimar no se cierra ni se reabre a mano: su resultado cambia con otra liquidación. */
const paid = () => { toast('El resultado viene de la liquidación de Montelimar. Para cambiarlo, cargá una corrección o deshacé la carga.', 7000); return false; };
const ACTIONS = {
  async estado(b) { const r = S.calc.rows.get(b.dataset.id); if (r?.settled) return paid(); const v = b.dataset.value || null, kept = v === 'final' && r?.manual?.value === 'final', keep = kept ? {...(r.manual.data || {}), ...(r.closedOn ? {date: r.closedOn} : {})} : {};   // mantener un cierre conserva su fecha, su motivo y lo que se dijo de su superficie
    await store({decisions: [...(kept ? absorb(r) : []), decision('estado', b.dataset.id, v, v ? {...keep, last: r?.lastSeen || null, cut: r?.cut?.date || null} : null)]}); toast(v === 'final' ? 'Lote finalizado.' : v ? 'Lote en cosecha.' : 'Vuelve a la sugerencia de báscula.'); },
  /** Abre el cierre: área cosechada, fecha y resultado, para un lote, los elegidos o un bloque. */
  finalizar(b) { if (S.calc.since) { toast('Para finalizar, mostrá todas las entregas: con el filtro de fechas el resultado no está completo.'); return false; } const ids = b.dataset.ids === 'seleccion' ? [...S.selected] : b.dataset.ids.split(',').filter(Boolean), x = finalizeSheet(ids); if (!x) { toast(ids.some(i => S.calc.rows.get(i)?.manual?.value === 'final') ? 'Esos lotes ya están finalizados. Para cambiar un cierre, abrí el lote y usá «Corregir cierre».' : 'Elegí al menos un lote.'); return false; } // Un área que se estaba escribiendo en la ficha, sin guardar, pasa al cierre: no se pierde.
    const typed = document.querySelector('#view form[data-form=area]'), ha = typed && String(typed.elements.ha.value).trim(); sheet(x.title, x.html);
    for (const f of document.querySelectorAll('dialog.co-sheet [data-fin]')) { if (ha && typed.dataset.id === f.dataset.fin && f.querySelector('input[value=other]') && Math.abs(Number(ha) - Number(f.dataset.plan)) >= 0.005) { f.querySelector('input[value=other]').checked = true; f.querySelector('.co-fin__ha').value = ha; } finalizePreview(f); } return false; },
  /** Revisa un cierre entero con menos tierra que el lote: fue una parte, terminó así o el resto no se cosecha. */
  convertir(b) { if (S.calc.since) { toast('Para revisar un cierre, mostrá todas las entregas.'); return false; } const x = convertSheet(b.dataset.id); if (!x) { toast('Ese lote no tiene un cierre para revisar.'); return false; } sheet(x.title, x.html); return false; },
  'corregir-tramo'(b) { if (S.calc.since) { toast('Para corregir, mostrá todas las entregas.'); return false; } const x = cutSheet(b.dataset.id); if (!x) { toast('Ese tramo ya no está vigente.'); return false; } sheet(x.title, x.html); return false; },
  /** Dibuja el sector de un tramo: solo cambia el dibujo; el resto del tramo se guarda igual. */
  sector(b) { const r = S.calc.rows.get(b.dataset.id.split('#')[0]), c = r?.cuts?.items.find(x => x.id === b.dataset.id); if (!c) { toast('Ese tramo ya no está vigente.'); return false; } void M.sectorSheet(r, c, async geo => { const now = S.calc.rows.get(r.id)?.cuts?.items.find(x => x.id === c.id); if (!now) { toast('Ese tramo ya no está vigente.'); return; } await store({decisions: [decision('tramo', now.id, now.area, cutData({...now, geo}))]}); toast(geo ? 'Sector guardado.' : 'Sector quitado.'); await paint(true); }); return false; },
  /** Dos equipos cerraron distinto: o vale el cierre entero, y los tramos se anulan, o valen los tramos. */
  async 'elegir-cierre'(b) { const r = S.calc.rows.get(b.dataset.id); if (!r?.cuts) return false; await store({decisions: b.dataset.value === 'entero' ? r.cuts.items.map(c => decision('tramo', c.id, null)) : [decision('area', r.id, null), ...(r.cuts.rest > 0.005 ? [decision('estado', r.id, 'cosecha', {last: r.lastSeen || null, cut: r.cut?.date || null})] : [])]}); toast(b.dataset.value === 'entero' ? 'Vale el cierre entero.' : 'Valen los tramos.'); },
  /** Un tramo anulado queda en el historial: sus boletos y su tierra vuelven a estar sin cerrar. */
  async 'anular-tramo'(b) { const lot = b.dataset.id.split('#')[0], r = S.calc.rows.get(lot), c = r?.cuts?.items.find(x => x.id === b.dataset.id), idle = !!c?.dup, over = !idle && r?.manual?.value === 'final'; if (!confirm(idle ? '¿Quitar este cierre repetido? No cuenta: el resultado no cambia. Queda en el historial.' : c?.kind === 'exclusion' ? `¿Quitar esta superficie? Vuelve a estar por cosechar${over ? ' y el lote se reabre' : ''}. Queda en el historial.` : `¿Reabrir este tramo? Su área y sus boletos vuelven a quedar sin cerrar${over ? ' y el lote se reabre' : ''}. Queda en el historial.`)) return false; await store({decisions: [decision('tramo', b.dataset.id, null), ...(over ? [decision('estado', lot, 'cosecha', {last: r.lastSeen || null, cut: r.cut?.date || null})] : [])]}); toast(idle ? 'Cierre repetido quitado.' : c?.kind === 'exclusion' ? 'Superficie quitada.' : 'Tramo reabierto.'); },
  async aptitud(b) { await decide('aptitud', b.dataset.id, b.dataset.value || null); toast('Decisión guardada.'); },
  async tramo(b) { await tramo(b.dataset.id, b.dataset.value === '' ? null : Number(b.dataset.value), 'confirmada'); toast(b.dataset.value === '' ? 'El área vuelve a quedar por revisar.' : 'Área del tramo confirmada.'); },
  async separar(b) { const v = b.dataset.value === '' ? null : 'separados'; await decide('division', b.dataset.id, v); toast(v ? 'Los dos lotes se muestran por separado.' : 'Los dos lotes se muestran en conjunto.'); },
  async 'quitar-area'(b) { savedForm = 'area|' + b.dataset.id; await decide('area', b.dataset.id, null); toast('Área quitada.'); },
  async reusar(b) { await decide('deshacer', b.dataset.id, null); toast('La carga vuelve a usarse.'); },
  async omitir() { D.next(); },
  async deshacer(b) { if (!confirm('¿Deshacer esta carga? Queda en el historial y podés volver a cargar el archivo.')) return false; await decide('deshacer', b.dataset.id, true); toast('Carga deshecha.'); },
  async externo(b) { await decide('alias', b.dataset.id, '@externo'); toast('Marcado como externo.'); },
  async 'quitar-alias'(b) { await decide('alias', b.dataset.id, null); toast('Conciliación deshecha.'); },
  async 'borrar-bloque'(b) { if (!confirm('¿Quitar este bloque? Los lotes y sus boletos no cambian.')) return false; await decide('bloque', b.dataset.id, null); location.hash = '#/bloque'; },
  maestro(b) { const {kind, farm, lot} = b.dataset, ok = kind === 'historico' ? HOST?.openHistory(farm, lot) : kind === 'finca' ? HOST?.openFarm(farm) : HOST?.openLot(farm, lot); if (!ok) toast('No está en el Maestro de Lotes.'); return false; },
  async sincronizar() { const r = await cycle(true); toast(!r ? 'La actualización automática no está activa.' : r.ok ? (r.hold ? 'Falta decidir qué hacer con lo que ya tenía este equipo.' : r.sent ? 'Publicado. Los demás equipos lo reciben solos.' : r.got ? 'Datos actualizados.' : 'Todo está al día.') : r.message, 6000); return false; },
  async salir() { const n = S.sync.pending; if (!confirm(`¿Dejar de administrar en este equipo? Pasa a consulta y no se borra nada.${n ? ` Hay ${plural(n, 'cambio')} sin publicar: ${n === 1 ? 'queda guardado' : 'quedan guardados'} y sin uso.` : ''}`)) return false; await sync.signOut(); S.sync = await sync.status(); await reload(); toast('Este equipo quedó de consulta.'); },
  /** Publica lo que el equipo ya tenía, o lo deja guardado aparte. Solo después de respaldarlo. */
  async publicar(b) { const yes = b.dataset.value === 'si', n = (await sync.own()).length; if (!confirm(yes ? `¿Publicar ${plural(n, 'registro')}? Todos los equipos pasan a usar estos datos.` : `¿Dejar aparte ${plural(n, 'registro')} de este equipo? Se conservan guardados y se usa lo oficial.`)) return false;
    busy(true); try { const r = await sync.settle(yes); S.sync = await sync.status(); await reload(); toast(!r.ok ? r.message : yes ? `Publicado: ${plural(r.sent, 'registro')}.` : 'Este equipo usa los datos oficiales.', 7000); if (r.ok) location.hash = '#/hoy'; } finally { busy(false); } },
  async resolver(b) { const d = S.calc.program.decisions.get(b.dataset.type + '|' + b.dataset.target), h = d?.conflict?.[Number(b.dataset.pick)]; if (!h) return; await decide(h.type, d.target, h.value, h.data && isCut(h) ? {...h.data, since: h.data.since || h.at} : h.data ?? null); toast('Decisión guardada.'); },
  capa(b) { M.setLayer(b.dataset.value); for (const x of $$('[data-act=capa]')) x.setAttribute('aria-pressed', String(x === b)); return false; },
  async 'soltar-mapa'() { S.selected.clear(); }, async 'limpiar-mapa'() { S.filters = {}; },
  async programacion(b) { busy(true); try { await programacion(b.dataset.ctx); } finally { busy(false); } return false; },
  async cancelar() { D.dropPending(); }, async limpiar() { S.filters = {}; S.limit = 60; history.replaceState(history.state, '', '#/lotes'); },
  async vista(b) { await setView(b.dataset.value); await paint(); $$(`[data-act=vista][data-value=${S.view}]`).find(n => n.offsetParent)?.focus({preventScroll: true}); return false; },
  /** Elegir un renglón del comparativo: toda la pantalla pasa a ese ámbito, desde arriba. */
  async nivel(b) { const v = b.dataset.value; await setScope(v); await paint(); $('#view h1')?.focus({preventScroll: true}); return false; },
  /** Abre o cierra un renglón del comparativo. Solo cambia lo que se ve. */
  rama(b) { const k = b.dataset.value, on = !S.openTree.has(k), box = b.closest('.co-tr').nextElementSibling; S.openTree[on ? 'add' : 'delete'](k); b.setAttribute('aria-expanded', String(on)); if (on) box.innerHTML = V.branch(k); box.hidden = !on; return false; },
  async ambito(b) { await setScope(b.dataset.value); }, async grupo(b) { S.group = b.dataset.value; S.allGroups = false; }, async grupos() { S.allGroups = true; }, async grafico(b) { S.chart = b.dataset.value; }, async entregas(b) { S.since = b.dataset.value || null; recompute(); }, async programa(b) { S.program = b.dataset.value; },
  async info(b) { const x = V.infoSheet(b.dataset.key); sheet(x.title, x.html); return false; },
  async versemana(b) { S.week = Number(b.dataset.value); S.program = 'semana'; location.hash = '#/programa'; return false; }, async verlote(b) { location.hash = '#/lote/' + encodeURIComponent(b.dataset.value); return false; },
  /** Cambia el estimado con el que se compara. En el mapa solo cambian los colores; lo real, los cierres y el plan no cambian nunca. */
  async referencia(b) { setRef(b.dataset.value); if (!$('#coMap')) return; for (const x of $$('[data-act=referencia]')) x.setAttribute('aria-pressed', String(x === b)); M.setLayer(S.layer); return false; },
  async recon(b) { S.recon = {...S.recon, kind: b.dataset.value, limit: 60}; }, async 'recon-ambito'(b) { S.recon = {scope: b.dataset.value, kind: '', limit: 60}; }, async 'recon-mas'() { S.recon = {...S.recon, limit: S.recon.limit + 300}; },
  async semana(b) { S.week = Number(b.dataset.value); S.program = 'semana'; }, async porestado(b) { const {estado, aviso, ...rest} = S.filters; S.filters = b.dataset.value ? {...rest, estado: b.dataset.value} : rest; },
  filtros(b) { S.showFilters = $('#filters').hidden; $('#filters').hidden = !S.showFilters; b.setAttribute('aria-expanded', String(S.showFilters)); return false; },
  tema(b) { setTheme(b.dataset.value); for (const x of $$('[data-act=tema]')) x.setAttribute('aria-pressed', String(x === b)); return false; }, excel, informe, conciliacion,
  /** Muestra u oculta los lotes de un bloque del tablero. Solo cambia lo que se ve. */
  plegar(b) { const k = b.dataset.value, on = !S.openBlocks.has(k); S.openBlocks[on ? 'add' : 'delete'](k); b.setAttribute('aria-expanded', String(on)); const box = b.closest('.co-rt__r').nextElementSibling; if (box?.dataset.kids === k) box.hidden = !on; return false; },
  async auditar(b) { S.audit = {...S.audit, por: b.dataset.value}; },
  ...EV.ACTS, async 'evo-excel'() { busy(true); try { const x = EV.exported(); save(`Evolucion_${x.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_')}_${date(civil())}.xlsx`, new Blob([R.evolutionBook(x, await D.loadXlsx())], {type: xlsxType})); toast('Excel guardado.'); } finally { busy(false); } return false; },
  async 'auditoria-excel'() { busy(true); try { const x = A.auditView(); save(`Auditoria_bascula_${S.zafra.replace('/', '-')}_${date(civil())}.xlsx`, new Blob([R.auditBook(x.rows, await D.loadXlsx(), {zafra: S.zafra, cut: S.calc.cut, filtered: Object.entries(x.f).some(([k, v]) => k !== 'por' && v)})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); toast('Excel guardado.'); } finally { busy(false); } return false; },
  mas(b) { results(Number(b.dataset.limit)); return false; },
  soltar() { S.selected.clear(); selection(); return false; },
  areas() { const x = areasSheet([...S.selected]); if (x) sheet(x.title, x.html); return false; },
  /** Reabre solo los lotes finalizados que se eligieron; el área guardada se conserva. */
  async reabrir(b) { const rows = (b.dataset.ids ? b.dataset.ids.split(',') : [...S.selected]).map(i => S.calc.rows.get(i)).filter(r => r?.manual?.value === 'final' && !r.settled); if (!rows.length && (b.dataset.ids ? b.dataset.ids.split(',') : [...S.selected]).some(i => S.calc.rows.get(i)?.settled)) return paid(); if (!rows.length || !confirm(rows.length === 1 ? '¿Reabrir este lote? El área guardada se conserva.' : `¿Reabrir ${rows.length} lotes? Las áreas guardadas se conservan.`)) return false; await store({decisions: rows.map(r => decision('estado', r.id, 'cosecha', {last: r.lastSeen || null, cut: r.cut?.date || null}))}); toast(rows.length === 1 ? 'Lote reabierto.' : `${rows.length} lotes reabiertos.`); },
  async enviar() { await send('enviar'); return false; }, async respaldar() { await send('respaldar'); },
};
/** Lo que cambia los datos oficiales: en un equipo de consulta no se ofrece y, si se intenta, no hace nada. */
const WRITES = new Set(['estado', 'finalizar', 'convertir', 'corregir-tramo', 'anular-tramo', 'elegir-cierre', 'sector', 'aptitud', 'tramo', 'separar', 'quitar-area', 'reusar', 'deshacer', 'externo', 'quitar-alias', 'borrar-bloque', 'reabrir', 'areas', 'resolver']);
// El navegador solo deja compartir justo después del toque: el paquete se prepara antes, al abrir la pantalla.
const ready = async () => { const n = S.total; if (paintedPackage?.count !== n) paintedPackage = await D.makePackage(); return paintedPackage; };
async function send(how) { const p = paintedPackage?.count === S.total ? paintedPackage : await ready(); if (await D.deliver(p, how)) { paintedPackage = null; void paint(true).then(prime); } }
const prime = () => { if (/^#\/(datos|publicar)/.test(location.hash)) void ready().catch(() => {}); };
window.addEventListener('hashchange', prime);
// El Maestro, en la misma pestaña, comparte el estimado elegido.
window.addEventListener('storage', e => { if (e.key === 'casur-referencia' && readRef() !== S.ref) { S.ref = readRef(); void paint(true); } });
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; e.preventDefault(); if (document.body.getAttribute('aria-busy') === 'true') return; if (S.reader && WRITES.has(b.dataset.act)) return void toast(READER, 6000);
  try { if (await ACTIONS[b.dataset.act](b) !== false) await paint(!['cancelar', 'omitir'].includes(b.dataset.act) && !(b.dataset.act === 'ambito' && b.classList.contains('co-link'))); } catch (err) { console.error('[Cosecha]', err); toast('No se pudo guardar en este equipo. ' + why(err), 9000); }
});
document.addEventListener('toggle', e => { const d = e.target, k = d.dataset?.farm; if (!k) return; S.openFarms[d.open ? 'add' : 'delete'](k); const body = d.open && d.dataset.kind ? d.querySelector('[data-body]') : null; if (body && !body.childElementCount) { body.innerHTML = V.boardBody(d.dataset.kind, d.dataset.key); selection(); } }, true);
// Un desplegable de información se cierra al tocar afuera o con Escape.
document.addEventListener('pointerdown', e => { for (const d of $$('details.co-tip[open],details.co-more[open]')) if (!d.contains(e.target)) d.open = false; });
document.addEventListener('click', e => { if (e.target.matches?.('details.co-tip[open]')) e.target.open = false; });   // el fondo oscurecido del teléfono
document.addEventListener('keydown', e => { const d = e.key === 'Escape' && $('details.co-tip[open]'); if (d) { d.open = false; d.firstElementChild.focus(); } });
document.addEventListener('toggle', e => { if (e.target.matches?.('details.co-tip[open]')) for (const d of $$('details.co-tip[open]')) if (d !== e.target) d.open = false; }, true);
// La casilla de una finca está dentro de su renglón: elegirla no lo abre ni lo cierra.
document.addEventListener('click', e => { if (e.target.matches?.('summary [data-select]')) e.stopPropagation(); }, true);
/* Buscador de finca, zona o lote. Con teclado: flechas, Enter y Escape. */
const combo = {n: null, at: -1, list: []};
function comboShow(n, text) { combo.n = n; combo.list = V.comboOptions(text); combo.at = text && combo.list.length ? 0 : -1; const ul = n.parentElement.querySelector('[role=listbox]'); ul.hidden = false; n.setAttribute('aria-expanded', 'true'); ul.innerHTML = combo.list.map((o, i) => `<li role="option" id="coOpt${i}" data-i="${i}" aria-selected="${i === combo.at}"><span>${esc(o.label)}</span><small>${esc(o.hint)}</small></li>`).join('') || '<li class="co-muted" aria-disabled="true">Sin resultados</li>'; n.setAttribute('aria-activedescendant', combo.at < 0 ? '' : 'coOpt' + combo.at); }
function comboHide() { const n = combo.n; if (!n) return; combo.n = null; n.setAttribute('aria-expanded', 'false'); const ul = n.parentElement?.querySelector('[role=listbox]'); if (ul) ul.hidden = true; n.value = n.dataset.now; }
async function comboPick(o) { if (!o) return; const n = combo.n; if (n) { n.dataset.now = o.label; } comboHide(); document.activeElement?.blur?.(); if (o.value.startsWith('lote:')) { location.hash = '#/lote/' + encodeURIComponent(o.value.slice(5)); return; } await setScope(o.value); await paint(); }
document.addEventListener('focusin', e => { if (e.target.matches?.('[data-combo]')) { e.target.select(); comboShow(e.target, ''); } else if (combo.n && !e.target.closest?.('.co-combo')) comboHide(); });
// Se elige al soltar, no al apoyar: en el teléfono la lista se desliza con el dedo.
document.addEventListener('mousedown', e => { if (e.target.closest?.('.co-combo [role=listbox]')) e.preventDefault(); });
document.addEventListener('click', e => { const li = e.target.closest?.('.co-combo [data-i]'); if (li) void comboPick(combo.list[Number(li.dataset.i)]); });
document.addEventListener('pointerdown', e => { if (combo.n && !e.target.closest?.('.co-combo')) comboHide(); });
document.addEventListener('keydown', e => {
  if (!e.target.matches?.('[data-combo]')) return; if (e.key === 'Escape') { comboHide(); return; } if (e.key === 'Enter') { e.preventDefault(); if (!combo.n) comboShow(e.target, ''); else void comboPick(combo.list[combo.at]); return; } if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); if (!combo.n) comboShow(e.target, ''); if (!combo.list.length) return;
  combo.at = (combo.at + (e.key === 'ArrowDown' ? 1 : -1) + combo.list.length) % combo.list.length; for (const li of e.target.parentElement.querySelectorAll('[data-i]')) { const on = Number(li.dataset.i) === combo.at; li.setAttribute('aria-selected', String(on)); if (on) li.scrollIntoView({block: 'nearest'}); } e.target.setAttribute('aria-activedescendant', 'coOpt' + combo.at); });
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); if (document.body.getAttribute('aria-busy') === 'true') return;   // un segundo Enter no guarda dos veces
  const v = Object.fromEntries(new FormData(f)), kind = f.dataset.form; if (S.reader && kind !== 'sesion') return void toast(READER, 6000);
  busy(true); try {
    if (kind === 'finalizar') {
      const list = [...f.querySelectorAll('[data-fin]')].map(x => { const id = x.dataset.fin, full = v['m|' + id] === 'full'; return {id, ha: full ? Number(x.dataset.plan) : Number(String(v['ha|' + id] || '').replace(',', '.')), r: S.calc.rows.get(id)}; });
      const first = list.map(x => x.r?.first).filter(Boolean).sort()[0]?.slice(0, 10); const warn = msg => { const e = f.querySelector('[data-err]'); if (e) e.textContent = msg; toast(msg); };   // el aviso va dentro de la hoja: el de abajo queda tapado por ella
      if (v.date && first && v.date < first && !list.some(x => x.r?.closedOn === v.date)) { warn(`La fecha de finalización no puede ser anterior al primer ingreso (${date(first)}).`); return; }
      const go = readClosing(f); if (go.moved) { ACTIONS.finalizar({dataset: {ids: list.map(x => x.id).join(',')}}); toast(go.error, 7000); return; } if (go.error) { warn(go.error); f.querySelector(`[name="${CSS.escape(go.focus)}"]`)?.focus(); return; }
      await store({decisions: go.records}); document.querySelector('dialog.co-sheet')?.close(); for (const a of document.querySelectorAll('#view form[data-form=area]')) if (list.some(x => x.id === a.dataset.id)) a.reset();   // el área escrita en la ficha ya quedó guardada con el cierre
       toast([go.done ? (go.done === 1 ? 'Cosecha finalizada.' : `${go.done} lotes finalizados.`) : '', go.parts ? (go.parts === 1 ? 'Tramo cerrado: el resto del lote sigue pendiente.' : `${go.parts} tramos cerrados.`) : ''].filter(Boolean).join(' '), go.parts ? 6000 : 4500); return void await paint(true);
    }
    if (kind === 'convertir' || kind === 'corte') { const go = kind === 'corte' ? readCut(f) : readConvert(f); if (go.moved) { ACTIONS[kind === 'corte' ? 'corregir-tramo' : 'convertir']({dataset: {id: f.dataset.id}}); toast(go.error, 7000); return; } if (go.error) { const e = f.querySelector('[data-err]'); if (e) e.textContent = go.error; toast(go.error); return; } await store({decisions: go.records}); document.querySelector('dialog.co-sheet')?.close(); toast(go.text || 'Tramo corregido.'); return void await paint(true); }
    if (kind === 'area') { const ha = Number(String(v.ha).replace(',', '.')); if (!String(v.ha).trim() && S.calc.rows.get(f.dataset.id)?.area) { savedForm = 'area|' + f.dataset.id; await decide('area', f.dataset.id, null); toast('Área quitada.'); return void await paint(true); } if (!(ha > 0)) { toast('Escribí el área cosechada en hectáreas.'); return; } const id = f.dataset.id, info = Object.fromEntries(['reason', 'condition', 'method'].map(k => [k, v[`${k}|${id}`]]).filter(([k, x]) => x && !(k === 'reason' && x === 'normal'))); await decide('area', id, ha, {final: !!v.final, ...(S.calc.rows.get(id)?.cuts?.corte.length ? {resto: 1} : {}), ...info}); savedForm = 'area|' + f.dataset.id; toast('Área guardada.'); return void await paint(true); }
    if (kind === 'areas') {
      // Se guarda solo lo que la persona cambió: un lote sin tocar conserva su área y su confirmación.
      const box = f.elements.final, all = box.checked !== box.defaultChecked, out = [...f.querySelectorAll('[data-area]')].filter(n => String(n.value).trim() && (all || n.value !== n.defaultValue)).map(n => ({r: S.calc.rows.get(n.dataset.area), ha: Number(String(n.value).replace(',', '.'))})).filter(x => x.r && x.ha > 0).map(x => ({...x, final: all || !x.r.area ? box.checked : !!x.r.area.data?.final})).filter(x => !((x.r.cuts?.corte.length ? x.r.working : x.r.harvested) && Math.abs((x.r.cuts?.corte.length ? x.r.working : x.r.harvested) - x.ha) < 0.005 && !!x.r.area?.data?.final === x.final)).map(x => decision('area', x.r.id, x.ha, {final: x.final, ...(x.r.cuts?.corte.length ? {resto: 1} : {})}));
      if (out.length) await store({decisions: out}); document.querySelector('dialog.co-sheet')?.close(); toast(out.length ? `Área guardada en ${plural(out.length, 'lote')}.` : 'Sin cambios.'); return void await paint(true);
    }
    if (kind === 'tramo') { const ha = Number(String(v.ha).replace(',', '.')); if (!(ha > 0)) { toast('Escribí el área del tramo en hectáreas.'); return; } await tramo(f.dataset.id, ha, 'corregida', v.why.trim()); savedForm = 'tramo|' + f.dataset.id; toast('Área del tramo guardada.'); return void await paint(true); }
    if (kind === 'bloque') { if (!v.name.trim()) { toast('Escribí un nombre para el bloque.'); f.elements.name.focus(); return; } const id = f.dataset.id || uid(), old = S.calc.blocks.find(b => b.id === id), marks = [...f.querySelectorAll('input[name=lot]')], lots = marks.length ? [...marks.filter(n => n.checked).map(n => n.value), ...old.lots.filter(i => !marks.some(n => n.value === i))] : old ? old.lots : [...S.selected];
      // Un bloque es de una sola finca y un lote está en un solo bloque. Un bloque ya guardado puede cambiar de nombre sin pasar por acá.
      const changed = !old || lots.length !== old.lots.length || lots.some(i => !old.lots.includes(i)), rows = lots.map(i => S.calc.rows.get(i)).filter(Boolean), twice = changed ? rows.map(r => [r, S.calc.blocks.find(b => b.id !== id && b.lots.includes(r.id) && !(old?.lots || []).includes(r.id))]).find(x => x[1]) : null;
      if (changed && rows.length < 2) { toast('Un bloque necesita al menos dos lotes.', 6000); return; }
      if (changed && new Set(rows.map(r => farmOf(r.lot))).size > 1) { toast('Un bloque solo puede tener lotes de la misma finca.', 6000); return; }
      if (twice) { toast(`El lote ${plainLot(twice[0].lot)} ya está en el bloque ${twice[1].name}.`, 6000); return; }
      const auto = old && changed && norm(v.name.trim()) === norm(old.name) && blockLabel(old.name, old.lots.map(i => S.calc.rows.get(i)).filter(Boolean)).sub === '' ? codesOf(rows) : v.name.trim();   // un nombre hecho con los códigos sigue a sus lotes
      await decide('bloque', id, {name: auto, lots, mixed: !!v.mixed}); savedForm = 'bloque|' + f.dataset.id; dirty = false; toast('Bloque guardado.'); if (location.hash === '#/bloque/' + id) await paint(true); else location.hash = '#/bloque/' + id; return; }
    if (kind === 'sesion') { try { const r = await sync.signIn(String(v.email).trim(), String(v.password)); S.sync = await sync.status(); document.documentElement.dataset.sync = r.ok ? 'ok' : r.kind; await reload(); toast(r.ok ? 'Este equipo administra los datos de Cosecha.' : r.message, 6000); if (r.hold) { location.hash = '#/publicar'; return; } } catch (err) { S.sync = await sync.status(); toast(err.message || 'No se pudo iniciar sesión.', 8000); return; } if (location.hash !== '#/hoy') { location.hash = '#/hoy'; return; } return void await paint(); }
    if (kind === 'alias') { if (!v.to) return; await decide('alias', f.dataset.id, v.to); toast('Código conciliado.'); return void await paint(true); }
    const done = await D.commit(f); if (done === 'otra') return void await paint(); if (done) { if (D.hasPending()) await paint(); else if (location.hash === '#/hoy') await paint(); else location.hash = '#/hoy'; }
  } catch (err) { console.error('[Cosecha]', err); toast('No se pudo guardar en este equipo; no se cambió nada. ' + why(err), 9000); } finally { busy(false); }
});
const filter = e => { const n = e.target; if (n.matches('[data-combo]')) { comboShow(n, n.value); return; } if (n.matches('[data-audit]')) { S.audit = {...S.audit, [n.name]: n.value}; $('#auditoria').innerHTML = A.auditResults(); return; } if (n.closest('form[data-form=area],form[data-form=bloque],form[data-form=tramo]')) dirty = true; if (!n.matches('[data-filter]')) return; S.filters = {...S.filters, [n.name]: n.value}; results(); };
document.addEventListener('input', e => { const fin = e.target.closest?.('[data-fin]'); if (fin) return finalizePreview(fin); if (e.target.type === 'search') { clearTimeout(wait); wait = setTimeout(() => filter(e), 160); } else filter(e); });
document.addEventListener('change', async e => {
  const n = e.target;
  if (n.matches('[data-files]') && n.files.length) { await D.openFiles([...n.files]); await paint(); }
  else if (n.closest('form[data-form=liquidacion]') && n.name.startsWith('alias|')) { D.pickAlias(n); await paint(true); }
  else if (n.closest('form[data-form=bascula]') && n.name !== 'confirmed') D.updateReview(n.form);
  else if (n.matches('[data-select]')) { for (const id of n.dataset.select.split(' ')) S.selected[n.checked ? 'add' : 'delete'](id); selection(); }
  else if (n.matches('[data-act-change=referencia]')) { setRef(n.value); await paint(true); $('[data-act-change=referencia]')?.focus({preventScroll: true}); }
  else if (n.matches('[data-act-change=orden]')) { S.boardSort = n.value; await paint(true); }
  else if (n.matches('[data-act-change=zafra]')) { S.zafra = n.value; S.since = null; S.filters = {}; S.audit = {}; S.selected.clear(); S.week = null; S.allGroups = false; S.limit = 60; await db.setMeta('zafra', n.value); await reload(); await paint(); }
});
// Lectura del gráfico: la barra señalada dice sus cifras arriba, sin tapar las demás.
const read = e => { const b = e.target.closest?.('[data-tip]'); if (!b) return; const box = b.closest('.co-chart'); for (const x of $$('[data-on]', box)) x.removeAttribute('data-on'); b.setAttribute('data-on', ''); $('output', box).innerHTML = b.dataset.tip; };
for (const type of ['pointerover', 'focusin', 'click']) document.addEventListener(type, read);
for (const type of ['dragover', 'dragleave', 'drop']) document.addEventListener(type, async e => { const d = e.target.closest?.('[data-drop]'); if (!d) return; e.preventDefault(); d.classList.toggle('is-over', type === 'dragover'); if (type === 'drop' && e.dataTransfer.files.length) { await D.openFiles([...e.dataTransfer.files]); await paint(); } });
/* El Maestro avisa que cambió su generación (importar o recuperar en el Módulo técnico): Cosecha la vuelve a leer sin perder lo que se está escribiendo. */
const fresh = async () => { if (!S.calc || !await loadMaestro()) return; await pickSeason(); recompute(); if (quiet()) await paint(true); };
window.CASUR_COSECHA_REFRESH = () => { void fresh().catch(() => {}); };
try { new BroadcastChannel(CHANNEL).onmessage = async ({data}) => { if (data === WINDOW) return; await reload(); if (!D.hasPending() && !formOpen()) await paint(true); }; } catch { /* navegador sin aviso entre ventanas */ }

try {
  if (!Number.isInteger(history.state?.n)) history.replaceState({n: 0}, '');
  await start();
  const open = localStorage.getItem('casur-cosecha-abrir'); if (open) { localStorage.removeItem('casur-cosecha-abrir'); history.replaceState(history.state, '', '#/lote/' + encodeURIComponent(open)); }
  S.sync = await sync.status();
  await paint(); prime(); void cycle().catch(() => {});
} catch (e) { console.error('[Cosecha]', e); view.innerHTML = '<section class="co-card co-card--err" role="alert"><h2>No se pudo abrir Cosecha</h2><p>El navegador no permitió leer los datos guardados. No se borró nada. Cerrá otras ventanas de la app y volvé a intentar.</p><div><button class="co-btn" onclick="location.reload()">Reintentar</button></div></section>'; }
