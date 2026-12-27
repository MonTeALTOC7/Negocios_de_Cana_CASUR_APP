/* Cosecha · seguimiento de la zafra por lote. Datos privados de este equipo; el Maestro publicado es de solo lectura. */
import {protectModuleActivity} from '../../../core/updates/activity-guard.js';
import {CHANNEL, WINDOW} from '../../../core/harvest/db.js';
import {S, start, reload, loadMaestro, pickSeason, recompute, decide, decision, save as store, uid, db, onSave} from './state.js';
import {finalizeSheet, finalizePreview, needsArea} from './views-board.js';
import {createSync} from '../../../core/harvest/sync.js';
import {SYNC} from '../../../core/harvest/sync-config.js';
import {valid} from './package.js';
import * as M from './views-map.js';
import {planDateOf} from '../../../core/harvest/maestro-source.js';
import * as PR from './program-report.js';
import {preview} from './preview.js';
import {$, $$, ICON, toast, busy, save, setTheme, sheet} from './ui.js';
import {date, civil, num} from '../../../core/harvest/format.js';
import {weekName, scopeOf, reference} from '../../../core/harvest/program.js';
import * as R from './reports.js';
import {onlyDecember, NAME, DIC} from './compare.js';
import {results as summarize} from './results.js';
import * as SR from './status-report.js';
import * as V from './views.js';
import * as D from './views-data.js';
import * as A from './views-audit.js';

export const COSECHA_VERSION = '2.5.0';
protectModuleActivity(window);
/* Cosecha es una vista del Maestro de Lotes. Integrada, comparte su navegación: abre la ficha, el histórico y el mapa del lote
   en el Maestro, y el Maestro abre acá el lote o la finca que se estaba viendo. Abierta sola (enlace antiguo) funciona igual. */
const HOST = (() => { try { return new URLSearchParams(location.search).get('en') === 'maestro' && window.parent !== window ? window.parent.CASUR_COSECHA_HOST || null : null; } catch { return null; } })();
if (HOST) document.documentElement.dataset.en = 'maestro';
V.setHost(HOST);
window.CASUR_COSECHA_GO = route => { if (location.hash === route) void paint(); else location.hash = route; };
const NAV = [['hoy', 'Avance'], ['lotes', 'Lotes'], ['programa', 'Programa'], ['mapa', 'Mapa'], ['datos', 'Datos']], view = $('#view'), PARENT = {lote: 'lotes', bloque: 'lotes', conciliar: 'datos', auditoria: 'datos', fuentes: 'datos', cargar: 'datos', revisar: 'hoy'};
let depth = history.state?.n || 0, listY = 0, paintedPackage = null, dirty = false, savedForm = '', wait = 0;
history.scrollRestoration = 'manual';
const formOpen = () => !!document.querySelector('form[data-form=area],form[data-form=bloque],form[data-form=tramo]') && dirty;
window.CASUR_MODULE_BRIDGE = Object.freeze({protocolVersion: 1, moduleId: 'cosecha', getActiveContext: () => ({route: location.hash}),
  async checkpoint() {
    if (document.body.getAttribute('aria-busy') === 'true') return {ok: false, status: 'operation-active'};
    if (D.hasPending() || formOpen()) { toast('Hay algo revisado o escrito sin guardar. Guardalo o cancelalo antes de salir.', 7000); return {ok: false, status: 'form-pending'}; }
    return {ok: true, status: 'saved'};
  }});
const ROUTES = {hoy: async (_, p) => { const f = p.get('finca'); if (f) { const k = V.farmScope(f); if (k) await setScope(k); history.replaceState(history.state, '', '#/hoy'); } return V.home(); }, lotes: (_, p) => V.lots(p), lote: id => V.lot(id), bloque: id => V.block(id), programa: () => V.programa(), fuentes: () => V.fuentes(), cargar: () => D.cargar(), conciliar: () => D.conciliar(), datos: () => D.datos(), auditoria: () => A.auditoria(), mapa: () => M.mapa(), revisar: () => D.revisar()};
let turn = 0;
async function paint(keep = false, top = 0) {
  if (!S.calc) return;   // todavía abriendo: la primera pantalla se pinta al terminar
  const mine = ++turn, [path, q = ''] = (location.hash.replace(/^#\/?/, '') || 'hoy').split('?'), [name, id] = path.split('/'), route = ROUTES[name] ? name : 'hoy', y = window.scrollY; let html;
  try { html = await ROUTES[route](id ? decodeURIComponent(id) : null, new URLSearchParams(q)); }
  catch (e) { console.error('[Cosecha]', e); html = `<section class="co-card co-card--err" role="alert"><h2>No se pudo abrir esta pantalla</h2><p>Tus datos no se modificaron. ${String(e.message).replace(/[<&]/g, '')}</p><div><a class="co-btn" href="#/hoy">Ir a Avance</a></div></section>`; }
  if (mine !== turn) return;
  if (route === 'lotes' && q) history.replaceState(history.state, '', '#/lotes');   // el filtro de «Avance» se aplica una vez; después mandan los que elija la persona
  // Guardar una decisión repinta la pantalla: lo que se estaba escribiendo en otro formulario se conserva.
  const typed = keep ? $$('form[data-form=area],form[data-form=bloque],form[data-form=tramo]').filter(f => `${f.dataset.form}|${f.dataset.id}` !== savedForm).map(f => [f.dataset.form, f.dataset.id, [...f.elements].filter(n => n.name && (n.type === 'checkbox' ? n.checked !== n.defaultChecked : n.value !== n.defaultValue)).map(n => [n.name, n.type === 'checkbox' ? n.checked : n.value])]).filter(x => x[2].length) : []; savedForm = '';
  // Cada detalle queda como la persona lo dejó: abierto o cerrado.
  const label = n => n.firstElementChild.textContent.replace(/[\d()]+/g, '') + '|' + (n.querySelector('form')?.dataset.id || n.closest('.co-item')?.querySelector('a')?.hash || n.closest('tr')?.cells[0].textContent || ''), open = new Map(keep ? $$('details', view).map(n => [label(n), n.open]) : []);
  view.innerHTML = html; dirty = false; for (const n of $$('details', view)) if (open.has(label(n))) n.open = open.get(label(n));
  for (const [kind, key, values] of typed) { const f = $$(`form[data-form=${kind}]`).find(n => n.dataset.id === key); if (f) { dirty = true; for (const [n, v] of values) if (typeof v === 'boolean') f.elements[n].checked = v; else f.elements[n].value = v; } }
  $('#season').textContent = 'Cosecha ' + S.zafra; $('#cutChip').textContent = V.header(); $('#back').hidden = !PARENT[route];
  for (const a of $$('#nav a')) if (a.dataset.r === (PARENT[route] || route)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  window.scrollTo(0, keep ? y : top);
  if (route === 'mapa') { M.unmount(); await M.mount(); if (mine !== turn) return; } else M.unmount();
  document.documentElement.dataset.ready = route;
}
/* Sincronización: sola al abrir, al volver la conexión, al volver a la app, cada pocos minutos y después de guardar algo. */
const sync = createSync({config: SYNC, store: db, validate: valid, version: COSECHA_VERSION});
const mark = () => JSON.stringify([S.sync.signedIn, S.sync.role, S.sync.pending, S.sync.rejected, S.sync.last?.ok, S.sync.last?.error]);
const quiet = () => !D.hasPending() && !formOpen() && document.body.getAttribute('aria-busy') !== 'true';
const onStatus = hash => ['', '#/hoy', '#/datos', '#/revisar'].includes(hash);
async function cycle(manual = false) {
  if (!sync.configured || !S.calc) return null;   // antes de terminar de abrir no hay nada que repintar
  const before = mark(), r = await sync.run(); S.sync = await sync.status();
  if (r.ok && r.got) await reload();
  if (((r.ok && r.got) || manual || (before !== mark() && onStatus(location.hash))) && (manual || quiet())) await paint(true);
  document.documentElement.dataset.sync = r.ok ? 'ok' : r.kind;
  return r;
}
let syncWait = 0;
const soon = (ms = 1500) => { clearTimeout(syncWait); syncWait = setTimeout(() => void cycle().catch(() => {}), ms); };
onSave(() => soon());
window.addEventListener('online', () => soon(300));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(300); });
setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine !== false) soon(0); }, 5 * 60 * 1000);
window.CASUR_COSECHA_SYNC = () => cycle(true);
$('#nav').innerHTML = NAV.map(([id, label]) => `<a href="#/${id}" data-r="${id}">${ICON[id]}${label}</a>`).join('');
$('#back').addEventListener('click', () => { const r = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]; if (depth > 0) history.back(); else location.hash = '#/' + (PARENT[r] || 'hoy'); });
document.addEventListener('click', e => { if (/^#\/lotes/.test(location.hash) && e.target.closest('a')) listY = window.scrollY; });
window.addEventListener('hashchange', () => {
  // Cada entrada del historial recuerda su profundidad: así se distingue volver de avanzar.
  clearTimeout(wait); const n = history.state?.n, back = Number.isInteger(n) && n < depth, top = back && location.hash === '#/lotes' ? listY : 0; if (Number.isInteger(n)) depth = n; else history.replaceState({n: ++depth}, ''); if (!back && /^#\/lotes/.test(location.hash)) S.limit = 60;
  if (!/^#\/(cargar|datos)/.test(location.hash) && D.hasPending()) { D.dropPending(); toast('El archivo revisado no se guardó.'); } void paint(false, top); });

/** Área de un tramo: la decisión guarda también lo que decía el archivo y lo que se infirió, para poder rastrearla. */
const tramo = (id, value, how, why = '') => { const q = S.calc.program.lots.get(id.split('#')[0])?.tramos.find(x => x.id === id); return decide('tramo', id, value, value === null || !q ? null : {how, file: q.areaInFile ?? null, inferred: q.areaInferred, tch: q.tch, tons: q.tons, why: why || null}); };
const results = (limit = 60) => { const box = $('#results'); if (!box) return; S.limit = limit; box.innerHTML = V.results(limit); const n = V.filterCount(); $('[data-count]').textContent = n ? `(${n})` : ''; $('[data-clear]').hidden = !n; };
/* Reportes: lo que se está viendo, con las mismas cuentas. */
const stampFile = (blob, name, type) => new File([blob], name, {type});
const plainName = l => l.name || 'Sin nombre', plainLot = l => l.lot || V.code(l);
/** De qué se informa: el ámbito, los lotes filtrados, un bloque o un lote; con su título, su nota de alcance y sus resultados. */
function subject(ctx, withDic = false) {
  const [kind, id] = ctx.split(/:(.*)/s), c = S.calc, f = S.filters, general = kind === 'ambito' && ['casur', 'propia'].includes(V.scope()), one = kind === 'lote' ? c.rows.get(id) : null, b = kind === 'bloque' ? V.blockRows(id) : null, all = ids => ids.map(i => c.rows.get(i)).filter(Boolean);
  // Un lote cuya caña no se puede separar se informa como en la pantalla: con su bloque o con el lote del que se dividió.
  const mixed = one?.mixed, joint = !mixed && one?.joint?.pending, linked = one && !mixed && !joint ? [one, ...one.united.map(i => c.rows.get(i)).filter(Boolean)] : null;
  const rows = [...(mixed ? all(mixed.lots) : joint ? all([one.id, one.joint.with]) : linked ? linked : b ? b.rows : kind === 'seleccion' ? all([...S.selected]) : kind === 'filtro' ? V.filtered() : V.scopeRows().filter(V.active))], names = [...new Set(rows.map(r => plainName(r.lot)))].join(', ');
  // En un reporte solo oficial no se nombra un lote que existe nada más en el reestimado: su renglón del plan es el del lote del que salió.
  // El lote que una división de diciembre separó va con el suyo aunque el filtro no lo traiga: sin él, el resultado quedaría «por conciliar».
  if (!one) { const ids = new Set(rows.map(r => r.id)); rows.push(...[...new Set(rows.flatMap(r => r.united || []))].filter(i => !ids.has(i)).map(i => c.rows.get(i)).filter(r => r && onlyDecember(r))); }
  const hide = withDic ? null : onlyDecember, named = hide && rows.some(r => !hide(r)) ? rows.filter(r => !hide(r)) : rows, tag = named.map(r => plainLot(r.lot)).sort();
  const title = mixed ? `Bloque ${mixed.name}` : one ? `${names} · ${tag.length > 1 ? 'Lotes' : 'Lote'} ${tag.join(' y ')}` : b ? b.saved?.name || `${names} · Lotes ${tag.join(', ')}` : kind === 'seleccion' ? (names.length < 40 ? names : 'Selección de lotes') : V.scopeTitle();
  const ranged = kind === 'filtro' && !!(f.desde || f.hasta), inside = ranged ? rows.flatMap(r => V.inRange(r, f)) : null, picked = kind === 'filtro' ? V.filterText(withDic) : '', chosen = (kind === 'filtro' && (V.filterCount() > 0 || !!String(f.q || '').trim() || !!f.estado || !!f.aviso)) || kind === 'seleccion', loose = general ? [...c.unmatched.values(), ...c.external.values()].flat() : [], out = loose.reduce((n, q) => n + q.tons, 0);
  const note = [mixed ? `Cargas mezcladas: lotes ${tag.join(', ')}` : joint && tag.length > 1 ? `Resultado conjunto de ${tag.join(' y ')}: báscula no los distingue` : chosen ? `Selección de ${named.length} ${named.length === 1 ? 'lote' : 'lotes'}${picked ? ': ' + picked : ''} · resultado acumulado de la zafra` : '', ranged ? `Real en esas fechas: ${num(inside.reduce((n, q) => n + q.tons, 0), 2)} t` : '', c.since ? `Entregas desde el ${date(c.since)}` : '', out > 0 ? `Sin contar ${num(out, 2)} t de boletos sin conciliar` : ''].filter(Boolean).join(' · ');
  return {ctx, kind, rows, one, title, note, general, ranged, inRange: ranged ? inside.reduce((n, q) => n + q.tons, 0) : null, partial: chosen, withDic, hasDic: rows.some(r => reference.dic(r.lot) || r.lot.withheld), zafra: S.zafra, cut: c.cut, at: new Date().toISOString(), R: summarize(rows, {hide}), tickets: inside || rows.flatMap(r => r.tickets)};
}
/** El estimado es el plan oficial; el reestimado de diciembre, no oficial, solo si se elige acá. */
const REFERENCE = () => [['', `Estimado: ${NAME.plan}`], ['dic', DIC.plan]];
const WHICH = [['todos', 'Con entregas'], ['cosecha', 'En cosecha'], ['final', 'Finalizados']];
const REPORTS = {
  comparativo: {name: 'Informe comparativo', file: 'Comparativo', options: WHICH, build: (m, o, w) => SR.comparativeReport(m.R, m, {which: o, k: w ? 'dic' : 'official', zones: m.general ? V.zoneName : null})},
  lote: {name: 'Ficha de lote', file: 'Lote', build: async (m, o, w) => SR.lotReport(m.R.units[0], m, {k: w ? 'dic' : 'official', shapes: (await M.shapes(m.rows.filter(r => w || !onlyDecember(r)), 'estado').catch(() => ({shapes: []}))).shapes})}};
/** Centro de reportes: lo que se puede generar de lo que se está viendo. */
function informe(b) {
  const ctx = b.dataset.ctx, lot = ctx.startsWith('lote:'), at = esc(ctx), item = (act, more, icon, name, hint) => `<button type="button" class="co-report" data-act="${act}" data-ctx="${at}" ${more}>${icon}<span><b>${name}</b><small>${hint}</small></span></button>`;
  sheet('Reportes', `<nav class="co-reports">${lot ? item('reporte', 'data-kind="lote"', ICON.pdf, 'Ficha del lote', 'Una página, con su mapa · PDF e imagen')
    : [['cosecha', 'En cosecha', 'Lotes que están entregando caña'], ['final', 'Finalizados', 'Resultado de las cosechas terminadas'], ['todos', 'Todos los lotes con entregas', 'En cosecha y finalizados']].map(([o, n, h]) => item('reporte', `data-kind="comparativo" data-option="${o}"`, ICON.pdf, n, `${h} · PDF e imagen`)).join('')}
  ${item('excel', '', ICON.excel, 'Excel', 'Las mismas tablas, con el detalle de báscula')}${lot ? '' : item('programacion', '', ICON.compartir, 'Programación', 'Fechas previstas para el productor, con mapa por semana').replace(`data-ctx="${at}"`, `data-ctx="${ctx === 'ambito' ? 'programa' : at}"`)}</nav>`); return false;
}
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const FILE = {todos: 'Comparativo', cosecha: 'En_cosecha', final: 'Finalizados'};
async function reporte(b) {
  const ctx = b.dataset.ctx, def = REPORTS[b.dataset.kind], base = subject(ctx), option = b.dataset.option || def.options?.[0]?.[0]; let chosen = option; document.querySelector('dialog.co-sheet')?.close();
  await preview({title: `${def.name} · ${base.title}`, name: ref => R.fileName(subject(ctx, !!ref), FILE[chosen] || def.file), dual: base.hasDic ? REFERENCE() : null, options: def.options || [], option, build: (o, ref) => { chosen = o; return def.build(subject(ctx, !!ref), o, !!ref); }}); return false;
}
async function conciliacion() { busy(true); try { save(`Conciliacion_${S.recon.scope === 'casur' ? 'CASUR' : 'Productores'}_${date(civil())}.xlsx`, new Blob([R.conciliationBook(S.calc.program, await D.loadXlsx(), S.recon.scope)], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); toast('Excel guardado.'); } finally { busy(false); } return false; }
/** Programación para productores: de lo que se está viendo (ámbito, filtros o lotes elegidos), con vista previa. */
async function programacion(ctx) {
  const [kind, id] = ctx.split(/:(.*)/s), rows = kind === 'seleccion' ? [...S.selected].map(i => S.calc.rows.get(i)).filter(Boolean) : kind === 'bloque' ? V.blockRows(id).rows : kind === 'filtro' ? V.filtered() : ctx === 'mapa' ? M.mapRows() : V.scopeRows(), sel = kind === 'seleccion' || kind === 'bloque' || (ctx === 'mapa' && S.selected.size > 0) || (kind === 'filtro' && rows.length < V.scopeRows().length);
  const names = [...new Set(rows.filter(r => r.lot.week || r.lot.plan).map(r => plainName(r.lot)))], title = names.length === 1 ? names[0] : V.scopeTitle(), at = new Date().toISOString();
  const probe = PR.programModel(rows, {title, zafra: S.zafra, at}); if (!probe.lots.length) { toast('No hay lotes programados en lo que estás viendo.'); return; }
  const dic = S.calc.program.parts.maestro?.source, dual = rows.some(r => reference.oficial(r.lot)) && rows.some(r => reference.dic(r.lot));
  const drawn = {}; const build = async (group, ref) => { const m = PR.programModel(rows, {title, zafra: S.zafra, at, group, selection: sel, planDate: planDateOf(S.calc.program), withDic: !!ref, dicDate: dic?.decemberDate || null}); if (!drawn[ref]) try { drawn[ref] = (await M.shapes(m.lots.map(x => x.row), 'semana')).shapes; } catch { drawn[ref] = []; } return PR.programPages(m, drawn[ref]); };
  await preview({title: 'Programación de cosecha · ' + title, dual: dual ? [['', NAME.plan], ['dic', DIC.plan]] : null, name: ref => `Programacion_${title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}${sel ? '_seleccion' : ''}${ref ? '_reestimado' : ''}_${date(at.slice(0, 10))}`, build, options: probe.many ? [['semana', 'Por semana'], ['finca', 'Por finca']] : []});
}
async function excel(b) {
  const ctx = b.dataset.ctx, base = subject(ctx), pick = b.dataset.ref;
  if (pick === undefined && base.hasDic) { sheet('Excel', `<div class="co-row">${REFERENCE().map(([v, x], i) => `<button class="co-btn${i ? '' : ' co-btn--main'}" data-act="excel" data-ctx="${esc(ctx)}" data-ref="${v}">${x}</button>`).join('')}</div>`); return false; }
  document.querySelector('dialog.co-sheet')?.close();
  busy(true); try { const m = subject(ctx, pick === 'dic'), X = await D.loadXlsx();
    save(R.fileName(m, 'Cosecha') + '.xlsx', new Blob([R.executiveBook(m.R, m, X, {tickets: m.tickets, resolve: q => S.calc.program.lots.get(q.lotId)?.code || ''})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); toast('Excel guardado.'); } finally { busy(false); } return false;
}
const setScope = async v => { S.scope = v; S.week = null; S.allGroups = false; S.filters = {}; S.limit = 60; await db.setMeta('ambito', v); };
const ACTIONS = {
  async estado(b) { const r = S.calc.rows.get(b.dataset.id), v = b.dataset.value || null, keep = v === 'final' && r?.manual?.value === 'final' && r.closedOn ? {date: r.closedOn} : {};   // mantener un cierre conserva su fecha
    await decide('estado', b.dataset.id, v, v ? {last: r?.lastSeen || null, cut: r?.cut?.date || null, ...keep} : null); toast(v === 'final' ? 'Lote finalizado.' : v ? 'Lote en cosecha.' : 'Vuelve a la sugerencia de báscula.'); },
  /** Abre el cierre: área cosechada, fecha y resultado, para un lote, los elegidos o un bloque. */
  finalizar(b) { if (S.calc.since) { toast('Para finalizar, mostrá todas las entregas: con el filtro de fechas el resultado no está completo.'); return false; } const ids = b.dataset.ids === 'seleccion' ? [...S.selected] : b.dataset.ids.split(',').filter(Boolean), x = finalizeSheet(ids); if (!x) { toast(ids.some(i => S.calc.rows.get(i)?.manual?.value === 'final') ? 'Esos lotes ya están finalizados. Para cambiar un cierre, abrí el lote y usá «Corregir cierre».' : 'Elegí al menos un lote.'); return false; } // Un área que se estaba escribiendo en la ficha, sin guardar, pasa al cierre: no se pierde.
    const typed = document.querySelector('#view form[data-form=area]'), ha = typed && String(typed.elements.ha.value).trim(); sheet(x.title, x.html);
    for (const f of document.querySelectorAll('dialog.co-sheet [data-fin]')) { if (ha && typed.dataset.id === f.dataset.fin && Math.abs(Number(ha) - Number(f.dataset.plan)) >= 0.005) { f.querySelector('input[value=other]').checked = true; f.querySelector('.co-fin__ha').value = ha; } finalizePreview(f); } return false; },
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
  async sincronizar() { const r = await cycle(true); toast(!r ? 'La sincronización no está activa.' : r.ok ? (r.got || r.sent ? `Listo: ${r.got} recibidos y ${r.sent} enviados.` : 'Todo está al día.') : r.message || 'Iniciá sesión para sincronizar.', 6000); return false; },
  async salir() { if (!confirm('¿Cerrar la sesión en este equipo? Los datos guardados no se borran.')) return false; await sync.signOut(); S.sync = await sync.status(); toast('Sesión cerrada.'); },
  async resolver(b) { const d = S.calc.program.decisions.get(b.dataset.type + '|' + b.dataset.target), h = d?.conflict?.[Number(b.dataset.pick)]; if (!h) return; await decide(h.type, d.target, h.value, h.data ?? null); toast('Decisión guardada.'); },
  capa(b) { M.setLayer(b.dataset.value); for (const x of $$('[data-act=capa]')) x.setAttribute('aria-pressed', String(x === b)); return false; },
  async 'soltar-mapa'() { S.selected.clear(); }, async 'limpiar-mapa'() { S.filters = {}; },
  async programacion(b) { busy(true); try { await programacion(b.dataset.ctx); } finally { busy(false); } return false; },
  async cancelar() { D.dropPending(); }, async limpiar() { S.filters = {}; S.limit = 60; history.replaceState(history.state, '', '#/lotes'); },
  async ambito(b) { await setScope(b.dataset.value); }, async grupo(b) { S.group = b.dataset.value; S.allGroups = false; }, async grupos() { S.allGroups = true; }, async grafico(b) { S.chart = b.dataset.value; }, async entregas(b) { S.since = b.dataset.value || null; recompute(); }, async programa(b) { S.program = b.dataset.value; },
  async info(b) { const x = V.infoSheet(b.dataset.key); sheet(x.title, x.html); return false; },
  async versemana(b) { S.week = Number(b.dataset.value); S.program = 'semana'; location.hash = '#/programa'; return false; }, async verlote(b) { location.hash = '#/lote/' + encodeURIComponent(b.dataset.value); return false; },
  async referencia(b) { S.mapRef = b.dataset.value; for (const x of $$('[data-act=referencia]')) x.setAttribute('aria-pressed', String(x === b)); M.setLayer(S.layer); return false; },
  async recon(b) { S.recon = {...S.recon, kind: b.dataset.value, limit: 60}; }, async 'recon-ambito'(b) { S.recon = {scope: b.dataset.value, kind: '', limit: 60}; }, async 'recon-mas'() { S.recon = {...S.recon, limit: S.recon.limit + 300}; },
  async semana(b) { S.week = Number(b.dataset.value); S.program = 'semana'; }, async porestado(b) { const {estado, aviso, ...rest} = S.filters; S.filters = b.dataset.value ? {...rest, estado: b.dataset.value} : rest; },
  filtros(b) { S.showFilters = $('#filters').hidden; $('#filters').hidden = !S.showFilters; b.setAttribute('aria-expanded', String(S.showFilters)); return false; },
  tema(b) { setTheme(b.dataset.value); for (const x of $$('[data-act=tema]')) x.setAttribute('aria-pressed', String(x === b)); return false; }, excel, informe, reporte, conciliacion,
  async auditar(b) { S.audit = {...S.audit, por: b.dataset.value}; },
  async 'auditoria-excel'() { busy(true); try { const x = A.auditView(); save(`Auditoria_bascula_${S.zafra.replace('/', '-')}_${date(civil())}.xlsx`, new Blob([R.auditBook(x.rows, await D.loadXlsx(), {zafra: S.zafra, cut: S.calc.cut, filtered: Object.entries(x.f).some(([k, v]) => k !== 'por' && v)})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})); toast('Excel guardado.'); } finally { busy(false); } return false; },
  mas(b) { results(Number(b.dataset.limit)); return false; },
  soltar() { S.selected.clear(); $$('[data-select]').forEach(c => { c.checked = false; }); $('[data-selbar]').innerHTML = ''; return false; },
  async enviar() { await send('enviar'); return false; }, async respaldar() { await send('respaldar'); },
};
// El navegador solo deja compartir justo después del toque: el paquete se prepara antes, al abrir la pantalla.
const ready = async () => { const n = S.data.sources.length + S.data.loads.length + S.data.decisions.length; if (paintedPackage?.count !== n) paintedPackage = await D.makePackage(); return paintedPackage; };
async function send(how) { const p = paintedPackage?.count === S.data.sources.length + S.data.loads.length + S.data.decisions.length ? paintedPackage : await ready(); if (await D.deliver(p, how)) { paintedPackage = null; void paint(true).then(prime); } }
const prime = () => { if (/^#\/datos/.test(location.hash)) void ready().catch(() => {}); };
window.addEventListener('hashchange', prime);
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; e.preventDefault(); if (document.body.getAttribute('aria-busy') === 'true') return;
  try { if (await ACTIONS[b.dataset.act](b) !== false) await paint(!['cancelar', 'omitir'].includes(b.dataset.act) && !(b.dataset.act === 'ambito' && b.classList.contains('co-link'))); } catch (err) { console.error('[Cosecha]', err); toast('No se pudo guardar en este equipo. ' + (err.message || ''), 9000); }
});
document.addEventListener('toggle', e => { const k = e.target.dataset?.farm; if (k) S.openFarms[e.target.open ? 'add' : 'delete'](k); }, true);
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); if (document.body.getAttribute('aria-busy') === 'true') return;   // un segundo Enter no guarda dos veces
  const v = Object.fromEntries(new FormData(f)), kind = f.dataset.form;
  busy(true); try {
    if (kind === 'finalizar') {
      const list = [...f.querySelectorAll('[data-fin]')].map(x => { const id = x.dataset.fin, full = v['m|' + id] === 'full'; return {id, ha: full ? Number(x.dataset.plan) : Number(String(v['ha|' + id] || '').replace(',', '.')), r: S.calc.rows.get(id)}; });
      const first = list.map(x => x.r?.first).filter(Boolean).sort()[0]?.slice(0, 10); const warn = msg => { const e = f.querySelector('[data-err]'); if (e) e.textContent = msg; toast(msg); };   // el aviso va dentro de la hoja: el de abajo queda tapado por ella
      if (v.date && first && v.date < first && !list.some(x => x.r?.closedOn === v.date)) { warn(`La fecha de finalización no puede ser anterior al primer ingreso (${date(first)}).`); return; }
      const bad = list.find(x => !(x.ha > 0) && x.r && needsArea(x.r)); if (bad) { warn('Escribí el área cosechada de cada lote con entregas.'); f.querySelector(`[name="ha|${CSS.escape(bad.id)}"]`)?.focus(); return; }
      // El área queda confirmada con el cierre. Un lote sin entregas se cierra sin área. Nada de esto cambia el plan oficial.
      const out = list.flatMap(x => [...(x.ha > 0 && x.r && needsArea(x.r) && !(x.r.harvested && Math.abs(x.r.harvested - x.ha) < 0.005 && x.r.area?.data?.final) ? [decision('area', x.id, x.ha, {final: true})] : []), decision('estado', x.id, 'final', {last: x.r?.lastSeen || null, cut: x.r?.cut?.date || null, date: v.date || null})]);
      await store({decisions: out}); document.querySelector('dialog.co-sheet')?.close(); S.selected.clear(); for (const a of document.querySelectorAll('#view form[data-form=area]')) if (list.some(x => x.id === a.dataset.id)) a.reset();   // el área escrita en la ficha ya quedó guardada con el cierre
       toast(list.length === 1 ? 'Cosecha finalizada.' : `${list.length} lotes finalizados.`); return void await paint(true);
    }
    if (kind === 'area') { const ha = Number(String(v.ha).replace(',', '.')); if (!String(v.ha).trim() && S.calc.rows.get(f.dataset.id)?.area) { savedForm = 'area|' + f.dataset.id; await decide('area', f.dataset.id, null); toast('Área quitada.'); return void await paint(true); } if (!(ha > 0)) { toast('Escribí el área cosechada en hectáreas.'); return; } await decide('area', f.dataset.id, ha, {final: !!v.final}); savedForm = 'area|' + f.dataset.id; toast('Área guardada.'); return void await paint(true); }
    if (kind === 'tramo') { const ha = Number(String(v.ha).replace(',', '.')); if (!(ha > 0)) { toast('Escribí el área del tramo en hectáreas.'); return; } await tramo(f.dataset.id, ha, 'corregida', v.why.trim()); savedForm = 'tramo|' + f.dataset.id; toast('Área del tramo guardada.'); return void await paint(true); }
    if (kind === 'bloque') { if (!v.name.trim()) { toast('Escribí un nombre para el bloque.'); f.elements.name.focus(); return; } const id = f.dataset.id || uid(), old = S.calc.blocks.find(b => b.id === id); await decide('bloque', id, {name: v.name.trim(), lots: old ? old.lots : [...S.selected], mixed: !!v.mixed}); savedForm = 'bloque|' + f.dataset.id; dirty = false; S.selected.clear(); toast('Bloque guardado.'); if (location.hash === '#/bloque/' + id) await paint(true); else location.hash = '#/bloque/' + id; return; }
    if (kind === 'sesion') { try { const r = await sync.signIn(String(v.email).trim(), String(v.password)); S.sync = await sync.status(); document.documentElement.dataset.sync = r.ok ? 'ok' : r.kind; if (r.ok && r.got) await reload(); toast(r.ok ? 'Sesión iniciada. Este equipo queda al día solo.' : r.message || 'Sesión iniciada.', 6000); } catch (err) { S.sync = await sync.status(); toast(err.message || 'No se pudo iniciar sesión.', 8000); return; } if (location.hash !== '#/hoy') { location.hash = '#/hoy'; return; } return void await paint(); }
    if (kind === 'alias') { if (!v.to) return; await decide('alias', f.dataset.id, v.to); toast('Código conciliado.'); return void await paint(true); }
    if (await D.commit(f)) { if (D.hasPending()) await paint(); else if (location.hash === '#/hoy') await paint(); else location.hash = '#/hoy'; }
  } catch (err) { console.error('[Cosecha]', err); toast('No se pudo guardar en este equipo; no se cambió nada. ' + (err.message || ''), 9000); } finally { busy(false); }
});
const filter = e => { const n = e.target; if (n.matches('[data-audit]')) { S.audit = {...S.audit, [n.name]: n.value}; $('#auditoria').innerHTML = A.auditResults(); return; } if (n.closest('form[data-form=area],form[data-form=bloque],form[data-form=tramo]')) dirty = true; if (!n.matches('[data-filter]')) return; S.filters = {...S.filters, [n.name]: n.value}; results(); };
document.addEventListener('input', e => { const fin = e.target.closest?.('[data-fin]'); if (fin) return finalizePreview(fin); if (e.target.type === 'search') { clearTimeout(wait); wait = setTimeout(() => filter(e), 160); } else filter(e); });
document.addEventListener('change', async e => {
  const n = e.target;
  if (n.matches('[data-files]') && n.files.length) { await D.openFiles([...n.files]); await paint(); }
  else if (n.closest('form[data-form=bascula]') && n.name !== 'confirmed') D.updateReview(n.form);
  else if (n.matches('[data-select]')) { S.selected[n.checked ? 'add' : 'delete'](n.dataset.select); $$(`[data-select="${CSS.escape(n.dataset.select)}"]`).forEach(c => { c.checked = n.checked; }); $('[data-selbar]').innerHTML = V.selbar(); }
  else if (n.matches('[data-act-change=ambito]')) { await setScope(n.value); await paint(); }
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
