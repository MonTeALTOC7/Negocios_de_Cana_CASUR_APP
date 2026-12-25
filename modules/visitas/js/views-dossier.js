/* Atención técnica centrada en el productor: catálogo de Productores (Maestro completo), Expediente técnico (resumen,
   suertes, cronología, seguimiento por etapa y evidencias), Ficha de suerte, Gestión y Evidencias.
   Los registros pueden venir de visitas de campo o ser independientes (hallazgos de campo, evidencias rápidas): todo
   se agrupa por el productor que lleva cada registro. Ningún número se presenta como impacto agronómico. */
import {icon} from './icons.js';
import {civilDate} from './dates.js';
import {$, $$, esc, fdate, fdt, fha, fnum, relTime, blobUrl, toast} from './ui.js';
import * as M from './model.js';
import {maestro, searchFarms} from './maestro.js';
import {featuresFor} from './geo.js';
import {category, OPEN, KIND, FAMILIES, familyOf, PROGRESS, progressOf, requestType, stateOf, isFinal, MEDIUMS, conditionLabel} from './catalog.js';
import * as R from './rules.js';
import {agroHtml, phenologyHtml, findingRow, followupRow, visitRow, recordMenu, familyBadge, famVars, photoKind, compareHtml, photoTile} from './components.js';
import {agroCard, ageLabel} from './agro.js';
import {farmMapSvg} from './reports.js';
import {atRisk, backupStateOf, cloudStateOf} from './photos.js';
import {CLOUD_STATES, isManaged} from './photo-file.js';
import {exportOriginals, loadCloud, openCloudBulk, riskNote} from './views-cloud.js';
import {f4Active} from './formats.js';
import {numberedPoints} from './report-engine.js';
import {mount, initials, lotNum, errorCard, bindEvidence, placeQuery} from './views-main.js';
import {replaceUrl, keepView, recallView} from './nav.js';
import {tenureOf} from './views-map.js';
import * as D from './dossier-metrics.js';
import * as DOC from './documents.js';
import {longText} from './texts.js';
import {openTidy} from './views-tidy.js';
import {bindSelection, keptSelection, removeAction, selectButton} from './views-trash.js';

const byDate = (a, b) => String(b).localeCompare(String(a));
const plural = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;
const when = p => p.takenAt || p.addedAt;
const codeOf = x => M.producerOf(x)?.code ?? x?.producerCode ?? null;
/** Todo lo de un productor: visitas de campo y registros independientes (por su propio productor). */
async function dossierData(code) {
  const d = await M.everything();
  return {visits: d.visits.filter(v => v.producer.code === code), findings: d.findings.filter(f => codeOf(f) === code), followups: d.followups.filter(f => codeOf(f) === code), photos: d.photos.filter(p => codeOf(p) === code), goneVisits: d.goneVisits};
}
const tabsHtml = (tabs, cur) => `<nav class="vc-tabs" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === cur}">${l}${n ? `<span class="vc-tabs__n">${n}</span>` : ''}</button>`).join('')}</nav>`;
/** Miniaturas que abren la evidencia (identificar, comentar, etiquetar y compartir). */
const thumbs = list => `<div class="vc-gallery">${list.map(p => photoTile(p, {href: '#/evidencia/' + esc(p.id)})).join('')}</div>`;
const hydrate = (root, photos) => { const m = new Map(photos.map(p => [p.id, p])); for (const img of $$('[data-src-photo]', root)) { const p = m.get(img.dataset.srcPhoto), b = p?.thumb || p?.blob; if (b) img.src = blobUrl(b); } };
const group = (list, title = '') => list.length ? `<div class="vc-galgroup">${title ? `<p class="vc-galgroup__t">${title}</p>` : ''}${thumbs(list)}</div>` : '';
/** Pares antes/después: evidencia inicial del hallazgo frente a la evidencia del seguimiento de sus recomendaciones. */
function beforeAfter(findings, followups, photos) {
  return findings.map(f => {
    const fus = new Set(followups.filter(x => x.findingId === f.id).map(x => x.id));
    const before = photos.filter(p => p.findingId === f.id && (p.thumb || p.blob)).sort((a, b) => byDate(when(b), when(a)))[0];
    const after = photos.filter(p => fus.has(p.followupId) && (p.thumb || p.blob)).sort((a, b) => byDate(when(a), when(b)))[0];
    return before && after ? {finding: f, before, after} : null;
  }).filter(Boolean);
}
const compareBlock = pairs => pairs.map(({finding: f, before, after}) => compareHtml(before, after,
  {title: `${familyBadge(f.category)} <span>${esc(f.producer?.name || '')} · ${f.lotKey ? 'Suerte ' + esc(lotNum(f.lotKey)) : 'Finca completa'}</span>`}).replace(/<button class="vc-ph" type="button" data-photo="([^"]+)"[^>]*>/g, '<a class="vc-ph" href="#/evidencia/$1">').replace(/<\/button><figcaption>/g, '</a><figcaption>')).join('');

/* ---------- Productores: catálogo completo del Maestro vigente ----------
   UX04: búsqueda, tenencia, zona, sistema productivo y situación de gestión. «Sin registros disponibles» (no se
   pudieron leer los datos del teléfono) ≠ «Sin atención registrada» (hay datos, ninguno de esta hacienda). Un dato
   ausente no es incumplimiento. Productor y finca comparten el código de hacienda en el Maestro: se muestra una vez. */
const PAGE = 25;
const SITUATIONS = [['', 'Toda situación'], ['con-registros', 'Con registros'], ['sin-atencion', 'Sin atención registrada'], ['pendientes', 'Con pendientes'], ['vencidos', 'Con vencidos']];
const STATUS_CHIP = {vencido: 'vc-chip--err', pendiente: 'vc-chip--warn', 'al-dia': 'vc-chip--ok', 'sin-atencion': 'vc-chip--muted', 'sin-datos': 'vc-chip--muted'};
const cutClass = c => c.type === 'planta' ? 'planta' : c.cuts ? 'soca' : '';
const LOT_SORTS = [['area', 'mayor área'], ['age', 'mayor edad'], ['cut', 'más cortes'], ['tchPrev', 'mayor TCH zafra anterior'], ['tchEst', 'mayor TCH estimado']];
export async function viewProducers(params) {
  let reader; try { ({reader} = await maestro()); } catch (e) { mount(errorCard('El Maestro no está disponible todavía', e)); return; }
  const data = await M.everything().catch(e => ({error: e, visits: [], findings: [], photos: [], followups: []}));
  const available = !data.error, stats = new Map();
  // Por hacienda: actividad (última atención efectiva ≠ último registro) y obligaciones vigentes.
  const by = new Map(), bucket = c => { let o = by.get(c); if (!o) by.set(c, o = {visits: [], findings: [], followups: [], photos: [], pending: 0, overdue: 0}); return o; };
  const duty = (o, r) => { if (R.isRealPending(r)) o.pending++; if (M.isOverdue(r)) o.overdue++; };
  for (const v of data.visits) if (v.producer?.code) { const o = bucket(v.producer.code); o.visits.push(v); duty(o, v); }
  for (const f of data.findings) if (codeOf(f)) { const o = bucket(codeOf(f)); o.findings.push(f); duty(o, f); }
  for (const f of data.followups) if (codeOf(f)) { const o = bucket(codeOf(f)); o.followups.push(f); duty(o, f); }
  for (const p of data.photos) if (codeOf(p)) bucket(codeOf(p)).photos.push(p);
  for (const [c, o] of by) { const a = D.activitySummary(o, {kindLabel: k => (KIND[k] || {}).label || 'Registro'}); stats.set(c, {records: a.records, lastAttention: a.lastAttention, lastRecord: a.lastRecord, last: a.lastRecord?.at || '', pending: o.pending, overdue: o.overdue}); }
  // Resumen agronómico por hacienda (Maestro, solo lectura).
  const summary = new Map(reader.farms().map(f => {
    const lots = reader.lotsOf(f.code), present = lots.filter(r => r.state.presence !== 'absent');
    const active = lots.filter(r => r.state.participatesCurrentArea && Number.isFinite(r.attributes.area)).reduce((s, r) => s + r.attributes.area, 0);
    const dom = key => { const m = new Map(); for (const r of present) { const k = r.attributes[key]; if (k) m.set(k, (m.get(k) || 0) + (r.attributes.area || 0)); } return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || null; };
    return [f.code, {lots: present.length, active, tenures: [...new Set(lots.map(tenureOf))], zones: [...new Set(lots.map(r => r.farm.zone).filter(Boolean))], variety: dom('variety'), system: D.farmSystem(present)}];
  }));
  const statusOf = code => D.producerStatus(stats.get(code), {available});
  let filter = params.get('f') || 'todos', q = params.get('q') || '', zone = '', system = params.get('sistema') || '', situation = params.get('situacion') || '', shown = PAGE;
  // Volver a la lista la deja como estaba; un enlace con filtros propios manda sobre lo recordado.
  const kept = recallView('productores', {explicit: ['f', 'q', 'sistema', 'situacion'].some(k => params.has(k))});
  if (kept) ({filter, q, zone, system, situation, shown} = {filter, q, zone, system, situation, shown, ...kept});
  keepView('productores', () => ({filter, q, zone, system, situation, shown}));
  const FILTERS = [['todos', 'Todos'], ['Compra Venta', 'Compra Venta'], ['Arriendo', 'Arriendo'], ['Propio', 'Propio'], ['atendidos', 'Con registros'], ['pendientes', 'Con pendientes']];
  const sel = (attr, label, opts, cur) => `<select class="vc-input vc-input--pill" ${attr} aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const el = mount(`<section class="vc-card"><div class="vc-card__head"><div><h1>Productores y haciendas</h1><p class="vc-muted">Catálogo del Maestro ${esc(reader.version().dataVersion)} · aforo ${fdate(reader.version().aforoDate)}</p></div><a class="vc-btn vc-btn--sm" href="#/mapa">${icon('map')}Mapa</a></div>
    <label class="vc-search">${icon('search')}<input class="vc-input" type="search" placeholder="Nombre, código de hacienda o de suerte" data-q value="${esc(q)}" data-casur-query></label>
    <div class="vc-filters" style="margin-top:10px">${FILTERS.map(([k, l]) => `<button type="button" data-f="${esc(k)}" aria-pressed="${k === filter}">${l}</button>`).join('')}</div>
    <div class="vc-filters vc-filters--selects" style="margin-top:8px">${sel('data-zone', 'Zona', [['', 'Todas las zonas'], ...['1-Sur', '2-Centro', '3-Norte', '5-Productores'].map(z => [z, z])], zone)}
      ${sel('data-system', 'Sistema productivo', [['', 'Riego y secano'], ['riego', 'Riego'], ['secano', 'Secano'], ['mixto', 'Mixto'], ['no identificado', 'Sin sistema identificado']], system)}
      ${sel('data-situation', 'Situación de gestión', SITUATIONS, situation)}<button class="vc-link" type="button" data-reset hidden>Limpiar filtros</button></div>
    ${data.error ? `<p class="vc-note vc-note--err" style="margin-top:8px">${icon('alert')}<span>No se pudieron leer los registros de este teléfono (${esc(data.error.message)}): el catálogo se muestra sin ellos y la situación queda «sin registros disponibles».</span></p>` : ''}
    <p class="vc-muted vc-small" data-count style="margin-top:8px"></p><div class="vc-list" data-list></div><div data-more></div>
    <p class="vc-muted vc-small" style="margin-top:8px">«Sin atención registrada» significa que este teléfono no tiene visitas de campo ni atenciones al productor de esa hacienda: una foto, un hallazgo o una solicitud sueltos no cuentan como atención. No indica incumplimiento.</p></section>`);
  const list = () => {
    let farms = q ? searchFarms(reader, q, 500) : reader.farms();
    if (['Compra Venta', 'Arriendo', 'Propio'].includes(filter)) farms = farms.filter(f => summary.get(f.code).tenures.includes(filter));
    if (filter === 'atendidos') farms = farms.filter(f => stats.get(f.code)?.records).sort((a, b) => byDate(stats.get(a.code).last, stats.get(b.code).last));
    if (filter === 'pendientes') farms = farms.filter(f => stats.get(f.code)?.pending).sort((a, b) => (stats.get(b.code).overdue - stats.get(a.code).overdue) || (stats.get(b.code).pending - stats.get(a.code).pending));
    if (zone) farms = farms.filter(f => summary.get(f.code).zones.includes(zone));
    if (system) farms = farms.filter(f => summary.get(f.code).system === system);
    // UX04-R3: «sin atención» por última atención efectiva (activitySummary), no por registros; con datos locales
    // ilegibles no se afirma ninguna situación.
    if (situation) farms = farms.filter(f => D.matchesSituation(stats.get(f.code), situation, {available}));
    return farms;
  };
  const row = f => {
    const s = summary.get(f.code), o = stats.get(f.code), status = statusOf(f.code);
    return `<a class="vc-item vc-prod" href="#/productor/${esc(f.code)}" data-prod-row="${esc(f.code)}" data-sys="${esc(s.system)}"><span class="vc-avatar">${esc(initials(f.name))}</span>
      <span class="vc-item__body"><span class="vc-item__title">${esc(f.name || 'Hacienda sin nombre')}</span>
        <span class="vc-item__sub">${esc([`Cód. ${f.code}`, s.zones.join(', '), plural(s.lots, 'suerte'), s.active ? fha(s.active) + ' vigentes' : '', s.system !== 'no identificado' ? D.SYSTEM_LABEL[s.system] : ''].filter(Boolean).join(' · '))}</span>
        <span class="vc-prod__tags">${s.tenures.map(t => `<span class="vc-tag vc-tag--${t === 'Compra Venta' ? 'cv' : t === 'Arriendo' ? 'ca' : t === 'Propio' ? 'pr' : 'na'}">${esc(t)}</span>`).join('')}${s.variety ? `<span class="vc-tag">${esc(s.variety)}</span>` : ''}</span>
        ${o?.records ? `<span class="vc-prod__last" data-last>${o.lastAttention ? `Última atención ${fdate(o.lastAttention.at)} · ${esc(o.lastAttention.kind)}` : 'Sin atención registrada'}${o.lastRecord && o.lastRecord.at !== o.lastAttention?.at ? ` · Último registro ${fdate(o.lastRecord.at)} · ${esc(o.lastRecord.kind)}` : ''} · ${plural(o.records, 'registro')}</span>` : ''}</span>
      <span class="vc-item__side"><span class="vc-chip ${STATUS_CHIP[status.key] || ''}" data-status="${status.key}">${esc(status.label)}</span>${icon('chevron')}</span></a>`;
  };
  const render = () => {
    const farms = list(), page = farms.slice(0, shown); $('[data-reset]', el).hidden = !(q || zone || system || situation || filter !== 'todos');
    $('[data-count]', el).textContent = farms.length ? `Mostrando ${page.length} de ${farms.length} haciendas` : situation && !available ? 'No se puede determinar la situación de gestión: los registros de este teléfono no se pudieron leer (no significa «sin atención»).' : '';
    $('[data-list]', el).innerHTML = page.map(row).join('') || `<p class="vc-empty">${filter === 'atendidos' || situation === 'con-registros' ? 'Todavía no hay registros de ningún productor en este teléfono.' : filter === 'pendientes' || situation === 'pendientes' ? 'Ningún productor tiene pendientes abiertos.' : 'Sin coincidencias en el Maestro.'}</p>`;
    $('[data-more]', el).innerHTML = farms.length > shown ? `<button class="vc-btn vc-btn--block" type="button" data-page>Mostrar ${Math.min(PAGE, farms.length - shown)} más (quedan ${farms.length - shown})</button>` : '';
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; shown = PAGE; $$('[data-f]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); render(); }
    if (e.target.closest('[data-page]')) { shown += PAGE; render(); }
    if (e.target.closest('[data-reset]')) { filter = 'todos'; q = zone = system = situation = ''; shown = PAGE; $('[data-q]', el).value = ''; for (const x of $$('select', el)) x.value = ''; $$('[data-f]', el).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.f === filter))); render(); }
  });
  $('[data-q]', el).addEventListener('input', e => { q = e.target.value; shown = PAGE; render(); });
  el.addEventListener('change', e => {
    if (e.target.matches('[data-zone]')) zone = e.target.value; else if (e.target.matches('[data-system]')) system = e.target.value; else if (e.target.matches('[data-situation]')) situation = e.target.value; else return;
    shown = PAGE; render();
  });
  render();
}

/* ---------- Expediente técnico (UX04) ----------
   Encabezado, indicadores agronómicos del Maestro vigente (ponderados, con denominador y cobertura), gestión técnica
   por período (cada indicador abre su detalle), situación agronómica, suertes con filtros, cronología integral,
   seguimiento, solicitudes y evidencias. Los números de gestión salen de dossier-metrics.js: los mismos del informe. */
const pct = c => c === null || c === undefined ? '—' : `${fnum(c * 100, 1)} %`;
const zLabel = s => s ? 'Z' + s : '';
/* UX06: [clave, nombre, icono, tipo en el historial]. Cada indicador abre sus registros. */
const GKPI = [['visits', 'Visitas', 'calendar', 'visita'], ['evidences', 'Evidencias', 'camera', 'evidencia'], ['findings', 'Hallazgos', 'alert', 'hallazgo'], ['observations', 'Observaciones', 'clipboard', 'observacion'],
  ['recommendations', 'Recomendaciones', 'recomendacion', 'recomendacion'], ['commitments', 'Compromisos', 'flag', 'compromiso'], ['requests', 'Solicitudes', 'solicitud', 'solicitud'], ['attentions', 'Atenciones', 'atencion', 'atencion']];
const GKPI_MORE = [['executed', 'Recomendaciones ejecutadas'], ['verified', 'Recomendaciones verificadas'], ['followupsScheduled', 'Seguimientos programados']];
const GKPI_NOW = [['overdue', 'Vencidos'], ['obligations', 'Por cumplir'], ['openFindings', 'Hallazgos sin cierre']], GKPI_ALL = [...GKPI, ...GKPI_MORE, ...GKPI_NOW];
export const periodBarHtml = p => `<div class="vc-periodbar" data-periodbar><div class="vc-seg vc-seg--wrap" role="group" aria-label="Período">${Object.entries({'7d': '7 días', '30d': '30 días', todo: 'Todo', rango: 'Fechas'}).map(([k, l]) => `<button type="button" data-period="${k}" aria-pressed="${p.kind === k}" title="${esc(D.PERIODS[k])}">${l}</button>`).join('')}</div>
  ${p.kind === 'rango' ? `<label class="vc-field vc-field--inline"><span>Desde</span><input type="date" class="vc-input vc-input--pill" data-pfrom value="${esc(p.from)}"></label><label class="vc-field vc-field--inline"><span>Hasta</span><input type="date" class="vc-input vc-input--pill" data-pto value="${esc(p.to)}"></label>` : ''}</div>`;
function agroStrip(agro) {
  const k = (key, label, value, raw, sub) => `<div class="vc-akpi" data-kpi-agro="${key}" data-value="${raw ?? ''}" tabindex="0" title="${esc(sub || '')}"><dt>${esc(label)}</dt><dd>${value}</dd>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  const tp = agro.tchPrev, te = agro.tchEst, ag = agro.age;
  return `<dl class="vc-akpis" data-agro-kpis>
    ${k('area', 'Área vigente', fha(agro.activeArea), agro.activeArea, `${plural(agro.activeLots, 'suerte activa', 'suertes activas')}`)}
    ${k('lots', 'Suertes', String(agro.lots), agro.lots, 'presentes en el Maestro')}
    ${k('tchPrev', `TCH ${zLabel(tp.season) || 'zafra anterior'}`, tp.value === null ? 'N/D' : fnum(tp.value, 1), tp.value, tp.value === null ? 'sin TCH ejecutado en el área activa' : `ponderado sobre ${fha(tp.denominator)} (${pct(tp.coverage)} del área activa)`)}
    ${k('tchEst', `TCH estimado ${zLabel(te.season)}`, te.value === null ? 'N/D' : fnum(te.value, 1), te.value, te.value === null ? 'sin estimado utilizable' : `sobre ${fha(te.denominator)} de molienda (${pct(te.coverage)})${te.pendingArea > 1e-7 ? ` · ${fha(te.pendingArea)} pendientes de estimado` : ''}`)}
    ${k('age', 'Edad ponderada', ag.value === null ? 'N/D' : `${fnum(ag.value, 1)} meses`, ag.partialValue, ag.value !== null ? `por área activa (${pct(ag.coverage)})` : ag.partialValue === null ? 'sin fechas de siembra o corte' : `cobertura incompleta: ${fha(ag.denominator)} de ${fha(ag.base)} (${pct(ag.coverage)})`)}
    ${k('riego', 'Área de riego', fha(agro.areaBySystem.riego), agro.areaBySystem.riego, [plural(agro.lotsBySystem.riego, 'suerte'), D.typeBreakdown(agro.areaByType, fha)].filter(Boolean).join(' · '))}
    ${k('secano', 'Área de secano', fha(agro.areaBySystem.secano), agro.areaBySystem.secano, plural(agro.lotsBySystem.secano, 'suerte'))}
    ${agro.areaBySystem['no identificado'] > 0 ? k('sinSistema', 'Sin sistema identificado', fha(agro.areaBySystem['no identificado']), agro.areaBySystem['no identificado'], plural(agro.lotsBySystem['no identificado'], 'suerte')) : ''}</dl>
  <p class="vc-muted vc-small" data-agro-note>Datos del Maestro vigente: generación ${esc(agro.dataVersion || '—')}${agro.generatedAt ? ` del ${fdate(agro.generatedAt)}` : ''} · TCH estimado del aforo ${fdate(agro.aforoDate)} · ponderaciones por área válida, sin promedios simples ni valores extrapolados.</p>`;
}
const normName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const atOf = r => r.startedAt || r.observedAt || r.attendedAt || r.takenAt || r.at || r.createdAt || r.addedAt;
const obsRow = o => `<a class="vc-item" href="#/visita/${esc(o.visitId)}"><span class="vc-item__ic">${icon('clipboard')}</span><span class="vc-item__body"><span class="vc-item__title">${esc(o.text)}</span><span class="vc-item__sub">${esc([fdate(o.at), o.lots.length ? 'Suerte ' + o.lots.map(lotNum).join(', ') : 'Finca completa', conditionLabel(o.condition)].filter(Boolean).join(' · '))}</span></span>${icon('chevron')}</a>`;
const recHref = r => r.masterSnapshot || r.lotSources ? '#/visita/' + r.id : r.kind ? '#/seguimiento/' + r.id : r.category && r.observedAt ? '#/hallazgo/' + r.id : '#/evidencia/' + r.id;
function situationHtml(sit) {
  if (!sit.length) return `<section class="vc-card" data-situation><div class="vc-card__head"><h2>${icon('gestion')}Situación agronómica</h2></div><p class="vc-muted">Sin hallazgos en el período.</p></section>`;
  const fams = Object.entries(FAMILIES).map(([k, f]) => [k, f, sit.filter(x => x.family === k)]).filter(([, , l]) => l.length);
  const sev = o => Object.entries(o).map(([k, n]) => `${k} ${n}`).join(' · ') || '—';
  return `<section class="vc-card" data-situation><div class="vc-card__head"><h2>${icon('gestion')}Situación agronómica</h2><span class="vc-muted vc-small">hallazgos del período por familia y categoría</span></div>
    <div class="vc-tablewrap"><table class="vc-table vc-sit"><thead><tr><th>Categoría</th><th>Hallazgos</th><th>Fechas distintas</th><th>Suertes</th><th>Finca completa</th><th>Severidad registrada</th><th>Última observación</th><th>Recomendaciones</th><th>Sistema</th></tr></thead><tbody>
    ${fams.map(([k, f, list]) => `<tr class="vc-sit__fam" style="--fam:${f.color};--fam-soft:${f.soft}"><th colspan="9">${esc(f.label)}</th></tr>${list.map(x => `<tr data-sit-cat="${esc(x.category)}" data-recurrence="${x.recurrence}" style="${famVars(x.category)}">
      <td><span class="vc-fam">${icon(category(x.category).icon)}<span>${esc(category(x.category).label)}</span></span></td><td>${x.count}${x.open ? ` <span class="vc-muted vc-small">(${x.open} sin cierre)</span>` : ''}</td><td>${x.recurrence}</td>
      <td>${esc(x.lots.map(lotNum).join(', ') || '—')}</td><td>${x.fincaCompleta || '—'}</td><td>${esc(sev(x.severities))}</td><td>${fdate(x.last)}</td>
      <td>${x.recommendations ? `${x.recommendations} · ${esc(Object.entries(x.recStates).map(([s, n]) => `${s} ${n}`).join(', '))}` : '—'}</td><td>${esc(D.SYSTEM_LABEL[x.system])}</td></tr>`).join('')}`).join('')}
    </tbody></table></div></section>
    <p class="vc-muted vc-small">Son conteos de registros del técnico: no miden la extensión del daño ni su efecto en el rendimiento. Un hallazgo de finca completa no se atribuye a cada suerte.</p>`;
}
export async function viewProducer(code, params = new URLSearchParams()) {
  const {reader} = await maestro(), farm = reader.farm(code); if (!farm) throw Error('Productor no encontrado en el Maestro.');
  const d = await dossierData(farm.code), {visits, findings, followups, photos} = d;
  visits.sort((a, b) => byDate(a.startedAt, b.startedAt));
  const records = reader.lotsOf(farm.code).filter(r => r.state.presence !== 'absent'), recByKey = new Map(records.map(r => [r.key, r]));
  const agro = D.agronomicSummary(records, {version: {...reader.version(), generatedAt: reader.view?.generatedAt || null}}), farmSys = D.farmSystem(records);
  // «Sin cierre» es información agronómica, no una obligación. Pendientes reales: compromisos y seguimientos activados.
  const openF = findings.filter(f => !isFinal('hallazgo', f.status)), agendaItems = R.agenda({findings, followups, visits}), overdue = agendaItems.filter(a => a.overdue);
  const act = D.activitySummary({visits, findings, followups, photos}, {kindLabel: k => (KIND[k] || {}).label || 'Registro'}), lastAt = act.lastAttention?.at, lastRec = act.lastRecord;
  const requests = followups.filter(f => f.kind === 'solicitud' && !f.removedFromVisit);
  const observations = visits.flatMap(D.observationsOf), byId = new Map([...visits, ...findings, ...followups, ...photos, ...observations].map(x => [x.id, x]));
  // Otras haciendas del Maestro con exactamente el mismo nombre: se enlazan; no se mezclan sus registros.
  const sameName = farm.name ? reader.farms().filter(f => f.code !== farm.code && normName(f.name) === normName(farm.name)) : [];
  let tab = params.get('tab') || 'resumen', period = D.periodRange(params.get('p') || 'todo', {from: params.get('desde') || '', to: params.get('hasta') || ''}), kpiSel = '', tl = {lot: '', type: '', category: ''}, lf = {q: '', state: '', sys: '', find: false, cut: '', sort: 'lot'}, ef = {lot: '', kind: '', subj: ''};
  const memo = 'productor:' + farm.code, kept = recallView(memo, {explicit: true});   // solo al volver: abrir el expediente empieza en su resumen
  if (kept) ({kpiSel, tl, lf, ef = ef, tab = tab, period = period} = kept);
  keepView(memo, () => ({kpiSel, tl, lf, ef, tab, period}));
  const inPeriod = () => { const inP = iso => { const x = civilDate(iso || ''); return !!x && x >= (period.from || '') && x <= period.to; }; return {visits: visits.filter(v => inP(v.startedAt)), findings: findings.filter(f => inP(f.observedAt))}; };
  const q = placeQuery(farm.code), act2 = (href, ic, label, attr = '') => `<a class="vc-dossier__act" href="${href}" ${attr}>${icon(ic)}<span>${label}</span></a>`;
  const tenures = [...new Set(records.map(tenureOf))], zones = [...new Set(records.map(r => r.farm.zone).filter(Boolean))];
  const el = mount(`<section class="vc-card vc-dossier">
      <div class="vc-dossier__id"><span class="vc-avatar vc-avatar--lg">${esc(initials(farm.name))}</span><div style="min-width:0"><p class="vc-eyebrow">Expediente del productor</p><h1>${esc(farm.name)}</h1>
        <p class="vc-dossier__meta">${esc([`Cód. ${farm.code}`, zones.join(', '), tenures.join(' / ')].filter(Boolean).join(' · '))}</p></div></div>
      <button class="vc-dossier__farm" type="button" data-go-tab="suertes">${icon('layers')}<span><strong>${plural(records.length, 'suerte')} · ${fha(agro.activeArea)}</strong><small>${esc(D.systemText(D.farmSystemDetail(records), fha) || 'Sistema productivo sin identificar')}</small></span>${icon('chevron')}</button>
      ${sameName.length ? `<p class="vc-small vc-dossier__same" data-same-name>Otras haciendas con este nombre: ${sameName.map(f => `<a class="vc-link" href="#/productor/${esc(f.code)}">Cód. ${esc(f.code)}</a>`).join(' ')}</p>` : ''}
      <p class="vc-dossier__state" data-last-activity>${lastRec ? `<span>Última actividad: <strong>${fdate(lastRec.at)}</strong> (${relTime(lastRec.at)}) · ${esc(lastRec.kind.toLowerCase())}</span>` : '<span>Sin actividad registrada en este teléfono.</span>'}${lastAt ? (lastAt !== lastRec.at ? `<span>Última atención: <strong>${fdate(lastAt)}</strong> · ${esc(act.lastAttention.kind.toLowerCase())}</span>` : '') : lastRec ? '<span>Sin visitas ni atenciones registradas.</span>' : ''}</p>
      ${agendaItems.length ? `<button class="vc-dossier__due ${overdue.length ? 'is-late' : ''}" type="button" data-go-tab="seguimiento" data-due>${icon(overdue.length ? 'alert' : 'flag')}<span><strong>${plural(agendaItems.length, 'pendiente')}</strong>${overdue.length ? ` · ${plural(overdue.length, 'vencido')}` : ' · ninguno vencido'}</span>${icon('chevron')}</button>` : ''}
      <div class="vc-dossier__acts" role="group" aria-label="Registrar para este productor">${act2('#/nueva?' + q, 'calendar', 'Visita de campo', 'data-act="visita"')}<label class="vc-dossier__act" data-capture data-act="evidencia">${icon('camera')}<span>Evidencia</span><input type="file" accept="image/*" capture="environment" data-evidence hidden></label>
        ${act2('#/seguimiento/nuevo?tipo=recomendacion&' + q, 'recomendacion', 'Recomendación', 'data-act="recomendacion"')}${act2('#/atencion/nueva?' + q, 'atencion', 'Atención', 'data-act="atencion"')}</div>
      <details class="vc-details vc-dossier__more" data-more-acts><summary>Más acciones${icon('chevron')}</summary><div class="vc-details__body"><div class="vc-row-actions vc-row-actions--start"><a class="vc-btn vc-btn--sm" href="#/registrar?accion=hallazgo&${q}" data-reg>${icon('hallazgo')}Hallazgo</a><a class="vc-btn vc-btn--sm" href="#/solicitud/nueva?${q}">${icon('solicitud')}Solicitud</a><a class="vc-btn vc-btn--sm" href="#/seguimiento/nuevo?tipo=compromiso&${q}">${icon('flag')}Compromiso</a>
        <a class="vc-btn vc-btn--sm" href="#/mapa?finca=${esc(farm.code)}">${icon('map')}Mapa</a><a class="vc-btn vc-btn--sm" href="#/informe/productor/${esc(farm.code)}" data-dossier-report>${icon('report')}Informe</a></div></div></details></section>
    ${tabsHtml([['resumen', 'Resumen'], ['cronologia', 'Historial'], ['seguimiento', 'Pendientes', agendaItems.length], ['evidencias', 'Evidencias', photos.length], ['suertes', 'Suertes', records.length], ['solicitudes', 'Solicitudes', requests.length]], tab)}
    <div class="vc-stack" data-pane></div>`);
  const pane = $('[data-pane]', el);
  const itemHtml = r => `<div data-kpi-item>${r.visitId && r.lots ? obsRow(r) : r.masterSnapshot || r.lotSources ? visitRow(r, {own: true, findings: findings.filter(f => f.visitId === r.id).length}) : r.kind ? followupRow(r) : r.category && r.observedAt ? findingRow(r, {photos}) : `<div class="vc-gallery">${photoTile(r, {href: '#/evidencia/' + esc(r.id)})}</div>`}</div>`;
  const panes = {
    resumen: () => {
      const g = D.gestionKpis(d, period), P = inPeriod();
      const btn = ([k, l, ic]) => `<button type="button" class="vc-gkpi" data-gkpi="${k}" data-n="${g[k].n}" aria-pressed="${kpiSel === k}">${ic ? icon(ic) : ''}<strong>${g[k].n}</strong><span>${esc(l)}</span></button>`, cur = GKPI_ALL.find(x => x[0] === kpiSel);
      const detail = keys => cur && keys.some(x => x[0] === kpiSel) ? `<div class="vc-gdetail" data-kpi-detail><p class="vc-label">${esc(cur[1])} · ${g[kpiSel].n}</p>${cur[3] && g[kpiSel].n ? `<button class="vc-link" type="button" data-see="${cur[3]}">Ver en el historial</button>` : ''}<div class="vc-list">${g[kpiSel].ids.map(id => byId.get(id)).filter(Boolean).sort((a, b) => byDate(atOf(a), atOf(b))).map(itemHtml).join('') || '<p class="vc-muted">Sin registros.</p>'}</div></div>` : '';
      const fams = Object.entries(FAMILIES).map(([k, f]) => [k, f, openF.filter(x => familyOf(x.category) === k)]).filter(([, , l]) => l.length);
      const due = agendaItems.slice(0, 5);
      return `<section class="vc-card"><div class="vc-card__head"><h2>${icon('clipboard')}Registros del productor</h2><span class="vc-muted vc-small">${esc(D.periodLabel(period).replace(/(\d{4}-\d{2}-\d{2})/g, m => fdate(m)))}</span></div>
          ${periodBarHtml(period)}
          <div class="vc-gkpis">${GKPI.map(btn).join('')}</div>${detail(GKPI)}
          <p class="vc-label" style="margin-top:12px">Pendiente hoy</p><div class="vc-gkpis vc-gkpis--now">${GKPI_NOW.map(btn).join('')}</div>${detail(GKPI_NOW)}
          <details class="vc-details" ${GKPI_MORE.some(x => x[0] === kpiSel) ? 'open' : ''} style="margin-top:10px"><summary>Resultado de las recomendaciones${icon('chevron')}</summary><div class="vc-details__body"><div class="vc-gkpis vc-gkpis--now">${GKPI_MORE.map(btn).join('')}</div>${detail(GKPI_MORE)}
            <p class="vc-muted vc-small">Cada registro cuenta una vez en su tipo. «Pendiente hoy» describe el estado actual, sin importar el período elegido.</p></div></details></section>
        <section class="vc-card"><div class="vc-card__head"><h2>${icon('flag')}Agenda del productor</h2></div>${due.length ? `<div class="vc-list">${due.map(a => a.type === 'seguimiento' ? followupRow(a.record) : a.type === 'hallazgo' ? findingRow(a.record, {photos}) : visitRow(a.record, {own: true})).join('')}</div>` : '<p class="vc-muted">Sin compromisos ni seguimientos programados.</p>'}</section>
        <section class="vc-card"><div class="vc-card__head"><h2>${icon('alert')}Situación actual</h2><span class="vc-muted vc-small">hallazgos sin cierre</span></div>
          ${fams.length ? `<div class="vc-famgrid">${fams.map(([k, f, l]) => `<div class="vc-famcard" style="--fam:${f.color};--fam-soft:${f.soft}"><p class="vc-famcard__t">${esc(f.label)}</p>
            ${[...new Set(l.map(x => x.category))].map(c => { const ls = l.filter(x => x.category === c); return `<p class="vc-famcard__row">${icon(category(c).icon)}<span><strong>${esc(category(c).label)}</strong> · ${esc([...new Set(ls.map(x => x.lotKey ? 'S ' + lotNum(x.lotKey) : 'Finca'))].join(', '))}</span></p>`; }).join('')}</div>`).join('')}</div>`
            : `<p class="vc-muted">${findings.length ? 'Todos los hallazgos registrados tienen un estado de cierre.' : 'Sin hallazgos registrados.'}</p>`}</section>
        ${situationHtml(D.agronomicSituation(P.findings, followups, {recordOf: k => recByKey.get(k), farmSys}))}
        ${visits[0] ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('calendar')}Última visita de campo</h2></div><div class="vc-list">${visitRow(visits[0], {own: true, findings: findings.filter(f => f.visitId === visits[0].id).length, photos: photos.filter(p => p.visitId === visits[0].id).length})}</div>
          ${visits[0].general?.notes ? longText(visits[0].general.notes, {label: 'Observación general', cls: 'vc-quote'}) : ''}</section>` : ''}
        <details class="vc-card vc-details vc-details--card" data-agro-box ${matchMedia('(min-width: 720px)').matches ? 'open' : ''}><summary>${icon('gestion')}Datos agronómicos de la hacienda${icon('chevron')}</summary><div class="vc-details__body">${agroStrip(agro)}</div></details>`;
    },
    suertes: () => {
      const states = [...new Set(records.map(r => r.state.operationalState).filter(Boolean))].sort();
      return `<section class="vc-card"><div class="vc-toolbar vc-toolbar--wrap"><label class="vc-search">${icon('search')}<input class="vc-input" type="search" placeholder="Suerte, código o variedad" data-lq value="${esc(lf.q)}"></label><div class="vc-filtergrid">
          <select class="vc-input vc-input--pill" data-lstate aria-label="Estado productivo"><option value="">Todo estado</option>${states.map(s => `<option ${s === lf.state ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <select class="vc-input vc-input--pill" data-lsys aria-label="Sistema"><option value="">Riego y secano</option>${D.SYSTEM_CLASSES.map(s => `<option value="${s}" ${s === lf.sys ? 'selected' : ''}>${D.SYSTEM_LABEL[s]}</option>`).join('')}</select>
          <select class="vc-input vc-input--pill" data-lcut aria-label="Corte"><option value="">Planta y soca</option>${[['planta', 'Planta'], ['soca', 'Soca']].map(([v, l]) => `<option value="${v}" ${v === lf.cut ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <select class="vc-input vc-input--pill" data-lsort aria-label="Ordenar"><option value="lot">Orden: n.º de suerte</option>${LOT_SORTS.map(([v, l]) => `<option value="${v}" ${v === lf.sort ? 'selected' : ''}>Orden: ${l}</option>`).join('')}</select></div>
          <label class="vc-check"><input type="checkbox" data-lfind ${lf.find ? 'checked' : ''}><span>Con hallazgos</span></label><span class="vc-muted vc-small" data-lcount></span></div>
        <p class="vc-muted vc-small" style="margin:8px 0">Datos del Maestro ${esc(reader.version().dataVersion)} (aforo ${fdate(reader.version().aforoDate)}). Los hallazgos de finca completa no se cuentan en cada suerte. Tocá una suerte para ver su ficha.</p><div class="vc-stack" data-lots></div></section>`;
    },
    cronologia: () => {
      const ev = D.integralEvents(d), lots = [...new Set(ev.flatMap(e => e.lots))].sort((a, b) => (parseInt(lotNum(a)) || 0) - (parseInt(lotNum(b)) || 0)), cats = [...new Set(ev.map(e => e.category).filter(Boolean))], types = [...new Set(ev.map(e => e.type))], shown = D.filterEvents(ev, {...tl, period});
      const sel = (attr, label, opts, cur) => `<select class="vc-input vc-input--pill" ${attr} aria-label="${label}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      return `<section class="vc-card"><div class="vc-card__head"><h2>${icon('timeline')}Historial</h2><span class="vc-muted vc-small" data-tl-count>${plural(shown.length, 'registro')}</span></div>${periodBarHtml(period)}
        <div class="vc-filtergrid">${sel('data-tl-lot', 'Finca o suerte', [['', 'Toda la finca y suertes'], ['finca', 'Finca completa'], ...lots.map(k => [k, 'Suerte ' + lotNum(k)])], tl.lot)}
          ${sel('data-tl-type', 'Tipo', [['', 'Todos los tipos'], ...Object.entries(D.EVENT_TYPES).filter(([k]) => types.includes(k))], tl.type)}${sel('data-tl-cat', 'Categoría', [['', 'Todas las categorías'], ...cats.map(c => [c, category(c).label])], tl.category)}${tl.lot || tl.type || tl.category || period.kind !== 'todo' ? '<button class="vc-btn vc-btn--sm" type="button" data-tl-reset>Quitar filtros</button>' : ''}</div></section>
        ${timelineHtml(shown, byId)}`;
    },
    seguimiento: () => { const m = D.managementStates(followups);
      const c = (l, list) => `<div><dt>${esc(l)}</dt><dd>${list.length}</dd></div>`;
      return `<section class="vc-card" data-mgmt><div class="vc-card__head"><h2>${icon('seguimiento')}Estado de la gestión</h2><span class="vc-muted vc-small">cada dato es propio: nada se deduce de otro</span></div>
        <dl class="vc-mgmt">${c('Recomendaciones emitidas', m.recEmitted)}${c('Recomendaciones ejecutadas', m.recExecuted)}${c('Recomendaciones verificadas', m.recVerified)}${c('Solicitudes gestionadas', m.reqManaged)}${c('Solicitudes con entregas', m.reqDelivered)}${c('Compromisos cumplidos', m.comFulfilled)}${c('Compromisos abiertos', m.comOpen)}${c('Recomendaciones sin seguimiento (válido)', m.noFollowup)}</dl></section>
        ${followupBoard({findings, followups, photos, visits})}`; },
    solicitudes: () => requestsHtml(requests),
    evidencias: () => {
      const pairs = ef.lot || ef.kind || ef.subj ? [] : beforeAfter(findings, followups, photos), all = photos.filter(p => p.thumb || p.blob), lots = [...new Set(all.map(p => p.lotKey || ''))].sort(), kinds = [...new Set(all.map(photoKind))].sort(), subjects = M.subjectsOf(all), inP = D.inPeriod(period);
      const live = all.filter(p => (!ef.lot || (p.lotKey || 'finca') === ef.lot) && (!ef.kind || photoKind(p) === ef.kind) && (!ef.subj || p.subject === ef.subj) && inP(when(p))), thumbOnly = live.filter(p => !p.blob);
      return `${pairs.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('compare')}Antes y después</h2><span class="vc-muted vc-small">solo pares reales: hallazgo y seguimiento de su recomendación</span></div><div class="vc-stack">${compareBlock(pairs)}</div></section>` : ''}
        <section class="vc-card"><div class="vc-card__head"><h2>${icon('evidence')}Galería</h2><span class="vc-muted vc-small" data-ev-count>${live.length === all.length ? plural(all.length, 'fotografía') : `${live.length} de ${plural(all.length, 'fotografía')}`}</span></div>
        ${all.length ? `${periodBarHtml(period)}<div class="vc-filtergrid"><select class="vc-input vc-input--pill" data-ev-lot aria-label="Finca o suerte"><option value="">Toda la finca y suertes</option>${lots.map(k => `<option value="${esc(k || 'finca')}" ${(k || 'finca') === ef.lot ? 'selected' : ''}>${k ? 'Suerte ' + esc(lotNum(k)) : 'Finca completa'}</option>`).join('')}</select><select class="vc-input vc-input--pill" data-ev-kind aria-label="Origen"><option value="">Todo origen</option>${kinds.map(k => `<option ${k === ef.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>${subjects.length ? `<select class="vc-input vc-input--pill" data-ev-subj aria-label="Asunto"><option value="">Todo asunto</option>${subjects.map(x => `<option ${x === ef.subj ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : ''}</div>` : ''}
        ${thumbOnly.length ? `<p class="vc-note">${icon('info')}<span>${plural(thumbOnly.length, 'evidencia se muestra', 'evidencias se muestran')} con miniatura: el original no está en este teléfono (sin original local).</span></p>` : ''}
        ${lots.map(k => group(live.filter(p => (p.lotKey || '') === k).sort((a, b) => byDate(when(a), when(b))), k ? `Suerte ${esc(lotNum(k))}` : 'Finca completa')).join('') || `<p class="vc-muted">${all.length ? 'Sin fotografías con estos filtros.' : 'Sin fotografías.'}</p>`}</section>`;
    },
  };
  const lotsList = () => {
    const box = $('[data-lots]', pane); if (!box) return;
    const now = new Date().toISOString(), q = lf.q.trim().toLowerCase();
    const shown = records.filter(r => { const fs = findings.filter(f => f.lotKey === r.key).length;
      return (!q || r.identity.lot.toLowerCase() === q || String(r.identity.lotCode).toLowerCase().includes(q) || String(r.attributes.variety || '').toLowerCase().includes(q)) && (!lf.state || r.state.operationalState === lf.state)
        && (!lf.sys || D.irrigationClass(r.attributes.irrigationType) === lf.sys) && (!lf.find || fs > 0)
        && (!lf.cut || cutClass(agroCard(r, now)) === lf.cut); });
    if (lf.sort !== 'lot') { const val = r => { const c = agroCard(r, now); return {area: c.area, age: c.age, cut: c.type === 'planta' ? 0 : c.cuts, tchPrev: c.tchPrev, tchEst: c.tchEst}[lf.sort]; };
      // Mayor a menor; las suertes sin el dato van al final (nunca se les inventa un valor).
      shown.sort((a, b) => { const x = val(a), y = val(b); return (x == null) - (y == null) || (y ?? 0) - (x ?? 0); }); }
    $('[data-lcount]', pane).textContent = `${shown.length} de ${records.length} suertes`;
    box.innerHTML = shown.map(r => {
      const c = agroCard(r, now), fs = findings.filter(f => f.lotKey === r.key), open = fs.filter(f => R.isRealPending(f)).length, sys = D.irrigationClass(r.attributes.irrigationType);
      const facts = [c.variety, c.area !== null ? fha(c.area) : '', c.age !== null ? ageLabel(c.age) : '', c.type === 'planta' ? 'Planta' : c.cuts ? `Soca · ${c.cuts}.º corte` : '', c.irrigation, c.texture].filter(Boolean);
      const tch = [c.tchPrev ? `TCH ${zLabel(c.prevSeason)} ${fnum(c.tchPrev, 1)}` : '', c.tchEst ? `TCH est. ${zLabel(c.estSeason)} ${fnum(c.tchEst, 1)}` : ''].filter(Boolean).join(' · ');
      return `<details class="vc-lotrow" data-lot="${esc(r.key)}" data-sys="${sys}" data-state="${esc(r.state.operationalState || '')}" data-find="${fs.length}"><summary><span class="vc-lotnum">${esc(r.identity.lot)}</span><span class="vc-item__body"><span class="vc-item__title">Suerte ${esc(r.identity.lot)} <span class="vc-muted vc-small">· ${esc(r.identity.lotCode)} · ${esc(tenureOf(r))}${r.state.operationalState ? ' · ' + esc(r.state.operationalState) : ''}</span></span>
          <span class="vc-item__sub">${esc(facts.join(' · ') || 'Sin datos agronómicos')}</span>${tch ? `<span class="vc-item__sub vc-lotrow__tch">${esc(tch)}</span>` : ''}<span class="vc-item__ph">${phenologyHtml(r, now)}${fs.length ? ` <span class="vc-chip">${plural(fs.length, 'hallazgo')}</span>` : ''}${open ? ` <span class="vc-chip vc-chip--warn">${plural(open, 'seguimiento')}</span>` : ''}</span></span>${icon('chevron')}</summary>
        <div class="vc-lotrow__body">${agroHtml(r, now)}<div class="vc-row-actions vc-row-actions--start"><a class="vc-btn vc-btn--sm vc-btn--primary" href="#/suerte/${encodeURIComponent(r.key)}">${icon('clipboard')}Ficha de la suerte</a><a class="vc-btn vc-btn--sm" href="#/mapa?finca=${esc(farm.code)}&suerte=${encodeURIComponent(r.key)}">${icon('map')}Mapa</a><button class="vc-btn vc-btn--sm" type="button" data-lot-history="${esc(r.key)}">${icon('timeline')}Historial</button></div></div></details>`; }).join('') || '<p class="vc-empty">Sin suertes con estos filtros.</p>';
  };
  const url = () => { const q = new URLSearchParams({tab}); if (period.kind !== 'todo') q.set('p', period.kind); if (period.kind === 'rango') { q.set('desde', period.from); q.set('hasta', period.to); } replaceUrl(`#/productor/${farm.code}?${q}`);
    const rep = $('[data-dossier-report]', el); if (rep) rep.href = `#/informe/productor/${farm.code}?${new URLSearchParams(period.kind === 'rango' ? {p: 'rango', desde: period.from, hasta: period.to} : {p: period.kind})}`; };
  const render = () => { pane.innerHTML = panes[tab](); hydrate(pane, photos); if (tab === 'suertes') lotsList(); if (tab === 'solicitudes') fillDocs(pane, requests); url(); };
  /** Cambia de pestaña y la deja a la vista desde su comienzo. */
  const goTab = k => { tab = k; $$('[data-tab]', el).forEach(x => x.setAttribute('aria-selected', String(x.dataset.tab === k))); render(); const bar = $('.vc-tabs', el), cur = $(`[data-tab="${k}"]`, el); if (cur) bar.scrollLeft = cur.offsetLeft - (bar.clientWidth - cur.offsetWidth) / 2; const y = pane.getBoundingClientRect().top - bar.getBoundingClientRect().bottom - 8; if (y < 0 || y > innerHeight / 2) scrollBy(0, y); };
  bindEvidence(el, {context: {farmCode: farm.code, lotKey: null}});
  el.addEventListener('click', async e => {
    const t = e.target.closest('[data-tab]'); if (t) goTab(t.dataset.tab);
    const g = e.target.closest('[data-go-tab]'); if (g) goTab(g.dataset.goTab);
    const see = e.target.closest('[data-see]'); if (see) { tl = {lot: '', type: see.dataset.see, category: ''}; goTab('cronologia'); }
    const lh = e.target.closest('[data-lot-history]'); if (lh) { tl = {lot: lh.dataset.lotHistory, type: '', category: ''}; goTab('cronologia'); }
    if (e.target.closest('[data-tl-reset]')) { tl = {lot: '', type: '', category: ''}; period = D.periodRange('todo'); render(); }
    const p = e.target.closest('[data-period]'); if (p) { period = D.periodRange(p.dataset.period, {from: period.from || D.periodRange('30d').from, to: period.kind === 'todo' ? R.today() : period.to}); render(); }
    const k = e.target.closest('[data-gkpi]'); if (k) { kpiSel = kpiSel === k.dataset.gkpi ? '' : k.dataset.gkpi; render(); $('[data-kpi-detail]', pane)?.scrollIntoView({block: 'nearest'}); }
  });
  el.addEventListener('change', e => {
    const x = e.target;
    if (x.matches('[data-pfrom],[data-pto]')) { const f = $('[data-pfrom]', el)?.value, to = $('[data-pto]', el)?.value; if (f && to) { period = D.periodRange('rango', {from: f, to}); render(); } return; }
    if (x.matches('[data-tl-lot]')) tl.lot = x.value; else if (x.matches('[data-tl-type]')) tl.type = x.value; else if (x.matches('[data-tl-cat]')) tl.category = x.value; else if (x.matches('[data-ev-lot]')) ef.lot = x.value; else if (x.matches('[data-ev-kind]')) ef.kind = x.value; else if (x.matches('[data-ev-subj]')) ef.subj = x.value;
    else if (x.matches('[data-lstate]')) { lf.state = x.value; lotsList(); return; } else if (x.matches('[data-lsys]')) { lf.sys = x.value; lotsList(); return; } else if (x.matches('[data-lfind]')) { lf.find = x.checked; lotsList(); return; } else if (x.matches('[data-lcut]')) { lf.cut = x.value; lotsList(); return; } else if (x.matches('[data-lsort]')) { lf.sort = x.value; lotsList(); return; } else return;
    render();
  });
  el.addEventListener('input', e => { if (e.target.matches('[data-lq]')) { lf.q = e.target.value; lotsList(); } });
  render();
}

/** Solicitudes del productor: consolidado por concepto y unidad (nunca se suman unidades distintas) y, por solicitud,
 *  reservas SIAGRI, entregas parciales y soportes documentales. Solicitud ≠ reserva ≠ entrega ≠ ejecución agronómica. */
function requestsHtml(requests) {
  if (!requests.length) return '<section class="vc-card"><p class="vc-empty">Sin solicitudes registradas para este productor.</p></section>';
  const q = (n, u) => n === null || n === undefined ? '—' : `${fnum(n, 3)} ${u || ''}`.trim();
  const sup = D.supplyByConcept(requests);
  return `<section class="vc-card"><div class="vc-card__head"><h2>${icon('clipboard')}Solicitado, reservado y entregado</h2><span class="vc-muted vc-small">por concepto y unidad</span></div>
      <div class="vc-tablewrap"><table class="vc-table" data-supply><thead><tr><th>Concepto</th><th>Solicitado</th><th>Reservado</th><th>Entregado</th><th>Por reservar</th><th>Por entregar</th><th>Saldo</th><th>Solicitudes</th></tr></thead><tbody>
      ${sup.map(t => `<tr data-supply-unit="${esc(t.unit)}"><td>${esc(t.name || '—')}${D.supplyNote(t) ? `<br><span class="vc-muted vc-small" data-supply-note>${esc(D.supplyNote(t, n => fnum(n, 3)))}</span>` : ''}</td><td>${q(t.requested, t.unit)}</td><td>${q(t.reserved, t.unit)}</td><td>${q(t.delivered, t.unit)}</td><td>${q(t.toReserve, t.unit)}</td><td>${q(t.toDeliver, t.unit)}</td><td>${q(t.balance, t.unit)}</td><td>${t.requests.length}</td></tr>`).join('')}</tbody></table></div>
      <p class="vc-muted vc-small">Los saldos se calculan por solicitud y luego se suman: el excedente de una solicitud no compensa el pendiente de otra. Las unidades distintas quedan en filas distintas. Las reservas anuladas no suman. Una entrega no implica ejecución agronómica: esa se registra en la recomendación o en el hallazgo.</p></section>
    ${[...requests].sort((a, b) => byDate(a.createdAt, b.createdAt)).map(f => { const res = R.reservationsOf(f);
      return `<section class="vc-card vc-reqcard"><div class="vc-list">${followupRow(f)}</div><p class="vc-muted vc-small">${esc(stateOf('solicitud', f.state))} · registrada ${fdate(f.createdAt)}${R.requiredDateOf(f) ? ' · requerida por el productor ' + fdate(R.requiredDateOf(f)) : ''} · <span data-docs="${esc(f.id)}">soportes…</span></p>
        ${res.length ? `<div class="vc-tablewrap"><table class="vc-table vc-table--sm"><thead><tr><th>Reserva</th><th>Fecha</th><th>Estado</th><th>Concepto</th><th>Reservado</th><th>Entregado</th><th>Pendiente</th></tr></thead><tbody>${res.flatMap(r => R.reservationTotals(r, f).map((t, i) => `<tr><td>${i ? '' : esc(r.number)}</td><td>${i ? '' : fdate(r.date)}</td><td>${i ? '' : esc(R.reservationState(r, f))}</td><td>${esc(t.name)}</td><td>${q(t.reserved, t.unit)}</td><td>${q(t.delivered, t.unit)}</td><td>${r.annulledAt ? '—' : q(t.pending, t.unit)}</td></tr>`)).join('')}</tbody></table></div>
          ${res.some(r => (r.deliveries || []).some(x => !x.removedAt)) ? `<p class="vc-label" style="margin-top:6px">Entregas parciales</p><ul class="vc-deliv">${res.flatMap(r => (r.deliveries || []).filter(x => !x.removedAt).map(x => `<li>${fdate(x.date)} · ${esc(r.number)} · ${esc((x.items || []).map(i => `${fnum(i.quantity, 3)} ${i.unit || ''} ${i.name}`.replace(/ +/g, ' ')).join('; '))}</li>`)).join('')}</ul>` : ''}` : '<p class="vc-muted vc-small">Sin reservas registradas.</p>'}</section>`; }).join('')}`;
}
async function fillDocs(root, requests) {
  for (const f of requests) { const n = await DOC.documentsOf('followups', f.id).then(l => l.filter(x => !x.removedAt).length).catch(() => null); const s = root.querySelector(`[data-docs="${CSS.escape(f.id)}"]`); if (s) s.textContent = n === null ? 'soportes no disponibles' : n ? plural(n, 'soporte documental', 'soportes documentales') : 'sin soportes documentales'; }
}

/** Cronología integral (eventos de dossier-metrics, sin duplicados) con el texto de cada registro original. */
function timelineHtml(events, byId) {
  if (!events.length) return '<section class="vc-card"><p class="vc-empty">Sin actividad registrada con estos filtros.</p></section>';
  const href = e => ({visits: '#/visita/', findings: '#/hallazgo/', followups: '#/seguimiento/', photos: '#/evidencia/'})[e.ref.store] + e.ref.id;
  const lots = e => e.finca ? 'Finca completa' : e.lots.length > 1 ? 'Suertes ' + e.lots.map(lotNum).join(', ') : e.lots.length ? 'Suerte ' + lotNum(e.lots[0]) : '';
  const PLAN = {activado: 'Seguimiento programado', reprogramado: 'Seguimiento reprogramado', realizado: 'Seguimiento realizado', 'sin seguimiento': 'Seguimiento retirado'};
  const OPEN = {recomendacion: 'Recomendación emitida', solicitud: 'Solicitud registrada', compromiso: 'Compromiso acordado', atencion: 'Atención al productor'};
  const view = e => { const r = byId.get(e.ref.id) || {};
    switch (e.type) {
      case 'visita': return {ic: 'calendar', title: r.followupOf ? 'Visita de campo de seguimiento' : 'Visita de campo', sub: e.finca ? 'Finca completa' : 'Suertes ' + e.lots.map(lotNum).join(', '), text: r.general?.notes || ''};
      case 'observacion': return {ic: 'clipboard', title: ['Observación', conditionLabel(e.condition).toLowerCase()].filter(Boolean).join(' '), sub: lots(e), text: e.note};
      case 'hallazgo': return {cat: e.category, title: `${r.visitId ? 'Hallazgo' : 'Hallazgo de campo'} · ${category(e.category).label}`, sub: lots(e), text: [r.observation, r.diagnosis ? 'Diagnóstico: ' + r.diagnosis : ''].filter(Boolean).join('\n')};
      case 'estado': case 'verificacion': case 'actualizacion': { const who = e.ref.store === 'findings' ? category(e.category).label : (KIND[e.kind] || KIND.recomendacion).label;
        return {ic: e.type === 'verificacion' ? 'check' : 'flag', title: e.type === 'actualizacion' ? `${who} · actualización` : `${who} → ${e.state}`, sub: e.ref.store === 'findings' ? lots(e) : r.text || '', text: e.note}; }
      case 'recomendacion': case 'solicitud': case 'compromiso': case 'atencion': return {ic: (KIND[e.type] || KIND.recomendacion).icon, title: OPEN[e.type] + (r.category ? ' · ' + requestType(r.category).label : '') + (r.medium ? ' · ' + r.medium : ''),
        sub: [r.lotKey || r.lotKeys ? R.scopeLabel(r, lotNum) : e.type === 'atencion' && !r.producerCode ? 'General (sin finca)' : '', r.kind === 'compromiso' && r.dueDate ? 'para el ' + fdate(r.dueDate) : '', r.responsible].filter(Boolean).join(' · '), text: r.text};
      case 'reserva': return {ic: 'archive', title: `Reserva SIAGRI ${e.number}${e.annulled ? ' (anulada)' : ''}`, sub: r.text || '', text: ''};
      case 'entrega': return {ic: 'check', title: `Entrega de la reserva ${e.number}`, sub: r.text || '', text: e.items.map(i => `${fnum(i.quantity, 3)} ${i.unit || ''} ${i.name}`.replace(/ +/g, ' ')).join('; ')};
      case 'seguimiento': return {ic: 'calendar', title: PLAN[e.action] || 'Seguimiento', sub: [e.due ? 'para el ' + fdate(e.due) : '', r.text || (r.category && !r.kind ? category(r.category).label : '')].filter(Boolean).join(' · '), text: e.note};
      case 'evidencia': { const list = e.photoIds.map(id => byId.get(id)).filter(Boolean); return {ic: 'camera', title: plural(e.count, 'fotografía'), sub: [lots(e), ...new Set(list.map(photoKind))].filter(Boolean).join(' · '), photos: list.filter(p => p.thumb || p.blob)}; }
      default: return {ic: 'flag', title: D.EVENT_TYPES[e.type] || 'Registro', sub: '', text: ''};
    } };
  const ev = [...events].sort((a, b) => byDate(a.at, b.at));
  let month = '';
  return `<section class="vc-card"><ol class="vc-timeline">${ev.map(e => { const v = view(e), m = fdate(e.at).slice(3), head = m !== month ? `<li class="vc-timeline__month">${esc(m)}</li>` : ''; month = m;
    const reg = e.registeredAt && civilDate(e.registeredAt) !== civilDate(e.at) ? ` · registrado ${fdate(e.registeredAt)}` : '', upd = e.updatedAt && civilDate(e.updatedAt) !== civilDate(e.registeredAt || e.at) ? ` · actualizado ${fdate(e.updatedAt)}` : '';
    return `${head}<li class="vc-timeline__ev vc-timeline__ev--${e.type}" data-ev-type="${e.type}" style="${v.cat ? famVars(v.cat) : ''}"><span class="vc-timeline__dot">${icon(v.cat ? category(v.cat).icon : v.ic)}</span>
      <a class="vc-timeline__body" href="${href(e)}"><span class="vc-timeline__when">${fdt(e.at)}${e.by ? ' · ' + esc(e.by) : ''}${reg}${upd}</span><strong>${esc(v.title)}</strong>${v.sub ? `<span class="vc-muted">${esc(v.sub)}</span>` : ''}
      ${v.text ? `<span class="vc-timeline__text">${esc(v.text)}</span>` : ''}${v.photos?.length ? `<span class="vc-thumbs">${v.photos.slice(0, 6).map(p => `<img alt="" data-src-photo="${esc(p.id)}">`).join('')}</span>` : ''}</a>${['visita', 'hallazgo', 'recomendacion', 'solicitud', 'compromiso', 'atencion'].includes(e.type) ? recordMenu(e.ref.store, e.ref.id, v.title) : ''}</li>`;
  }).join('')}</ol></section>`;
}

/** Agenda real (compromisos y seguimientos activados), hallazgos por estado y, aparte, cada tipo de registro. */
function followupBoard({findings, followups, photos, visits = []}) {
  const ag = R.agenda({findings, followups, visits});
  const byState = ['Registrado', 'En atención', 'Resuelto', 'Verificado', 'Sin acción requerida'].map(st => [st, findings.filter(f => stateOf('hallazgo', f.status) === st)]).filter(([, l]) => l.length);
  const kinds = ['recomendacion', 'solicitud', 'compromiso', 'atencion'].map(k => [k, followups.filter(f => f.kind === k).sort((a, b) => byDate(a.createdAt, b.createdAt))]);
  return `<section class="vc-card"><div class="vc-card__head"><h2>${icon('flag')}Agenda</h2><span class="vc-muted vc-small">compromisos y seguimientos activados</span></div>
      ${ag.length ? `<div class="vc-list">${ag.map(a => a.type === 'seguimiento' ? followupRow(a.record) : a.type === 'hallazgo' ? findingRow(a.record, {photos}) : visitRow(a.record)).join('')}</div>` : '<p class="vc-muted">Nada programado. Los registros no generan pendientes por sí solos.</p>'}</section>
    ${byState.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('gestion')}Hallazgos por estado</h2></div>
      <div class="vc-stages">${byState.map(([l, list]) => `<div class="vc-stage"><p class="vc-stage__t">${esc(l)} <span class="vc-muted">${list.length}</span></p><div class="vc-stack">${list.map(f => findingRow(f, {photos})).join('')}</div></div>`).join('')}</div></section>` : ''}
    ${kinds.map(([k, list]) => list.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon(KIND[k].icon)}${KIND[k].plural}</h2><span class="vc-muted vc-small">${list.length}</span></div><div class="vc-list">${list.map(followupRow).join('')}</div></section>` : '').join('')}
    <p class="vc-muted vc-small">Una recomendación no es una labor ejecutada y una solicitud atendida no es una ejecución agronómica: la ejecución y la verificación las declara el técnico con su nota y evidencia. El seguimiento es opcional, salvo los compromisos acordados.</p>`;
}

/* ---------- Ficha de suerte ---------- */
export async function viewLot(key) {
  const {reader} = await maestro(), r = reader.byKey(key); if (!r) throw Error('La suerte no está en el Maestro vigente.');
  const code = r.identity.farmCode, d = await dossierData(code), now = new Date().toISOString();
  const findings = d.findings.filter(f => f.lotKey === key).sort((a, b) => byDate(a.observedAt, b.observedAt)), followups = d.followups.filter(f => f.lotKey === key);
  const photos = d.photos.filter(p => p.lotKey === key && (p.thumb || p.blob)).sort((a, b) => byDate(when(a), when(b)));
  const visits = d.visits.filter(v => v.scope === 'finca' || v.lotKeys.includes(key)).sort((a, b) => byDate(a.startedAt, b.startedAt));
  const events = D.filterEvents(D.integralEvents(d), {lot: key}), byId = new Map([...d.visits, ...d.findings, ...d.followups, ...d.photos].map(x => [x.id, x]));
  const el = mount(`<section class="vc-card"><div class="vc-card__head"><div style="min-width:0"><p class="vc-eyebrow"><a class="vc-link" href="#/productor/${esc(code)}">${esc(r.farm.name)} · hacienda ${esc(code)}</a></p><h1>Suerte ${esc(r.identity.lot)} <span class="vc-muted vc-small">código ${esc(r.identity.lotCode)}</span></h1></div>
      <div class="vc-chips"><span class="vc-chip">${esc(tenureOf(r))}</span>${phenologyHtml(r, now)}</div></div>
      <div class="vc-lotgrid"><div>${agroHtml(r, now)}<p class="vc-muted vc-small" style="margin-top:6px">Maestro ${esc(reader.version().dataVersion)} · aforo ${fdate(reader.version().aforoDate)}</p></div><div class="vc-lotmap" data-map><p class="vc-muted vc-small">Cargando mapa…</p></div></div>
      <div class="vc-row-actions vc-row-actions--start"><a class="vc-btn vc-btn--primary" href="#/registrar?accion=hallazgo&${placeQuery(code, key)}" data-reg>${icon('hallazgo')}Hallazgo en esta suerte</a><label class="vc-btn" data-capture data-here-ev>${icon('camera')}Evidencia<input type="file" accept="image/*" capture="environment" data-evidence hidden></label>
        <a class="vc-btn" href="#/nueva?finca=${esc(code)}&suerte=${encodeURIComponent(key)}">${icon('calendar')}Visita de campo</a><a class="vc-btn" href="#/mapa?finca=${esc(code)}&suerte=${encodeURIComponent(key)}">${icon('map')}Mapa</a></div></section>
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('alert')}Hallazgos</h2><span class="vc-muted vc-small">${plural(findings.length, 'registrado')}</span></div>
      ${findings.length ? `<div class="vc-stack">${findings.map(f => findingRow(f, {photos: d.photos, followups, gone: d.goneVisits})).join('')}</div>` : '<p class="vc-muted">Sin hallazgos en esta suerte.</p>'}</section>
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('recomendacion')}Recomendaciones, solicitudes y compromisos</h2></div>${followups.length ? `<div class="vc-list">${followups.map(followupRow).join('')}</div>` : '<p class="vc-muted">Sin seguimiento registrado.</p>'}</section>
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('evidence')}Evidencias</h2><span class="vc-muted vc-small">${photos.length}</span></div>${photos.length ? group(photos) : '<p class="vc-muted">Sin fotografías de esta suerte.</p>'}</section>
    <section class="vc-card" data-lot-timeline><div class="vc-card__head"><h2>${icon('timeline')}Historial agronómico</h2><span class="vc-muted vc-small">${plural(events.length, 'registro')}</span></div><p class="vc-muted vc-small">Lo registrado en esta suerte, de lo más reciente a lo más antiguo. Lo de finca completa no se le atribuye.</p></section>${events.length ? timelineHtml(events, byId) : ''}
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('calendar')}Visitas de campo</h2></div>${visits.length ? `<div class="vc-list">${visits.map(v => visitRow(v, {own: true, findings: d.findings.filter(f => f.visitId === v.id && f.lotKey === key).length, photos: d.photos.filter(p => p.visitId === v.id && p.lotKey === key).length})).join('')}</div>` : '<p class="vc-muted">Sin visitas de campo a esta suerte.</p>'}</section>`);
  hydrate(el, d.photos);
  bindEvidence(el, {context: {farmCode: code, lotKey: key}});   // el destino es el de esta ficha, sin fijarlo para lo demás
  const feats = await featuresFor(reader.lotsOf(code).map(x => x.identity.lotCode)).catch(() => []), box = $('[data-map]', el);
  if (box) box.innerHTML = feats.length ? farmMapSvg(feats, {highlight: new Set([r.identity.lotCode]), labels: new Map(reader.lotsOf(code).map(x => [x.identity.lotCode, x.identity.lot])),
    points: numberedPoints(findings.map(f => ({loc: f.gps, at: f.observedAt, label: 'Hallazgo · ' + category(f.category).label, lot: f.lotKey ? 'Suerte ' + f.lotKey.split('|')[1] : 'Finca completa'})))}) : '<p class="vc-muted vc-small">Geometría no disponible sin la capa GIS.</p>';
}

/* ---------- Gestión ---------- */
const GKINDS = [['hallazgos', 'Hallazgos'], ['recomendacion', 'Recomendaciones'], ['solicitud', 'Solicitudes'], ['atencion', 'Atenciones'], ['compromiso', 'Compromisos'], ['todos', 'Todos']];
/* Filtros: «Agenda» = solo compromisos explícitos y seguimientos activados; «Sin cierre» = estado no final (informativo). */
const GFILTERS = [['todos', 'Todos'], ['agenda', 'Agenda'], ['vencidos', 'Vencidos'], ['sin-cierre', 'Sin cierre'], ['cerrados', 'Cerrados']];
const kindFor = x => x.kind || 'hallazgo', stOf = x => x.kind ? x.state : x.status;
const passFilter = (x, f) => f === 'agenda' ? R.isRealPending(x) : f === 'vencidos' ? M.isOverdue(x) : f === 'sin-cierre' ? !isFinal(kindFor(x), stOf(x)) : f === 'cerrados' ? isFinal(kindFor(x), stOf(x)) : true;
export async function viewGestion(params) {
  let data; try { data = await M.everything(); } catch (e) { mount(errorCard('No se pudieron leer los registros de este teléfono', e)); return; }
  let k = params.get('k') || 'hallazgos', f = params.get('f') || 'todos', q = '', origin = '', since = '', medium = '', zone = '';
  if (f === 'abiertos') f = 'sin-cierre';
  if (k === 'vencidos') { k = 'todos'; f = 'vencidos'; }
  const kept = recallView('gestion', {explicit: params.has('k') || params.has('f')});
  if (kept) ({k, f, q, origin, since, medium, zone} = {k, f, q, origin, since, medium, zone, ...kept});
  let sel = null; keepView('gestion', () => ({k, f, q, origin, since, medium, zone, sel: sel?.state() || null}));
  const el = mount(`<section class="vc-card vc-pagehead"><div class="vc-card__head"><div><h1>Gestión técnica</h1><p class="vc-muted">Problemas observados y lo que se recomendó, solicitó y acordó</p></div><a class="vc-btn vc-btn--sm vc-btn--primary" href="#/registrar">${icon('plus')}Registrar</a></div>
    ${tabsHtml(GKINDS, k)}<div class="vc-row-actions vc-row-actions--start" style="margin:8px 0 0">${selectButton}</div>
    <div class="vc-toolbar vc-toolbar--wrap" style="margin-top:10px"><label class="vc-search">${icon('search')}<input class="vc-input" type="search" placeholder="Productor, suerte o texto" data-q data-casur-query></label>
      <div class="vc-seg" role="group" aria-label="Estado">${GFILTERS.map(([x, l]) => `<button type="button" data-f="${x}" aria-pressed="${x === f}">${l}</button>`).join('')}</div>
      <select class="vc-input vc-input--pill" data-origin aria-label="Origen"><option value="">Visitas y campo</option><option value="campo">Solo hallazgos de campo</option><option value="visita">Solo de visitas de campo</option></select>
      <label class="vc-field vc-field--inline"><span>Desde</span><input type="date" class="vc-input vc-input--pill" data-since></label>
      <select class="vc-input vc-input--pill" data-zone aria-label="Zona"><option value="">Todas las zonas</option>${[...new Set([...data.findings, ...data.followups, ...data.visits].map(x => x.producer?.zone).filter(Boolean))].sort().map(z => `<option>${esc(z)}</option>`).join('')}</select>
      <select class="vc-input vc-input--pill" data-medium aria-label="Medio"><option value="">Todos los medios</option>${MEDIUMS.map(m => `<option>${m}</option>`).join('')}</select><button class="vc-link" type="button" data-reset hidden>Limpiar filtros</button></div></section>
    <div class="vc-stack" data-list></div>`, 'vc-main--wide');
  const paintFilters = () => { for (const [a, v] of [['q', q], ['origin', origin], ['since', since], ['zone', zone], ['medium', medium]]) { const c = $(`[data-${a}]`, el); if (c.value !== v) c.value = v; } $$('[data-f]', el).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.f === f))); };
  paintFilters();
  const inVisit = x => !!x.visitId && !data.goneVisits.has(x.visitId);   // una visita en la papelera no cuenta como origen
  const match = (x, ...texts) => !q || texts.join(' ').toLowerCase().includes(q.toLowerCase());
  const render = () => {
    const list = $('[data-list]', el); $('[data-reset]', el).hidden = !(q || origin || since || medium || zone || f !== 'todos');
    if (k === 'hallazgos') {
      const items = data.findings.filter(x => passFilter(x, f) && (!since || String(x.observedAt) >= since) && (!zone || x.producer?.zone === zone)
        && (!origin || (origin === 'campo' ? !inVisit(x) : inVisit(x))) && match(x, x.producer?.name || '', x.producer?.code || '', lotNum(x.lotKey), x.observation, x.diagnosis || '', category(x.category).label)).sort((a, b) => byDate(a.observedAt, b.observedAt));
      list.innerHTML = items.map(x => findingRow(x, {photos: data.photos, gone: data.goneVisits})).join('') || `<p class="vc-empty">Sin hallazgos con estos filtros.</p>`;
      hydrate(list, data.photos);
    } else {
      const items = data.followups.filter(x => (k === 'todos' || x.kind === k) && passFilter(x, f) && (!since || String(x.attendedAt || x.createdAt) >= since) && (!medium || x.medium === medium) && (!zone || x.producer?.zone === zone)
        && (!origin || (origin === 'campo' ? !inVisit(x) : inVisit(x))) && match(x, x.producerName || '', x.producerCode || '', lotNum(x.lotKey), x.text, x.responsible || '')).sort((a, b) => (R.dueOf(a) || '9').localeCompare(R.dueOf(b) || '9') || byDate(a.createdAt, b.createdAt));
      list.innerHTML = items.length ? `<section class="vc-card"><div class="vc-list">${items.map(followupRow).join('')}</div></section>` : `<p class="vc-empty">${f === 'agenda' ? 'Nada programado: los registros no generan pendientes por sí solos.' : f === 'vencidos' ? 'Nada vencido.' : 'Sin registros con estos filtros.'}</p>`;
    }
    replaceUrl(`#/gestion?k=${k}&f=${f}`); sel?.paint();
  };
  sel = bindSelection(el, {list: () => $('[data-list]', el), records: () => k === 'hallazgos' ? data.findings.map(rec => ({store: 'findings', rec})) : data.followups.filter(x => k === 'todos' || x.kind === k).map(rec => ({store: 'followups', rec})), action: removeAction, kept: keptSelection(kept)});
  el.addEventListener('click', e => {
    const tb = e.target.closest('[data-tab]'); if (tb) { k = tb.dataset.tab; $$('[data-tab]', el).forEach(x => x.setAttribute('aria-selected', String(x === tb))); render(); }
    if (e.target.closest('[data-reset]')) { q = origin = since = medium = zone = ''; f = 'todos'; paintFilters(); render(); return; }
    const b = e.target.closest('[data-f]'); if (b) { f = b.dataset.f; $$('[data-f]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); render(); }
  });
  $('[data-q]', el).addEventListener('input', e => { q = e.target.value; render(); });
  $('[data-origin]', el).addEventListener('change', e => { origin = e.target.value; render(); });
  $('[data-since]', el).addEventListener('change', e => { since = e.target.value; render(); });
  $('[data-zone]', el).addEventListener('change', e => { zone = e.target.value; render(); });
  $('[data-medium]', el).addEventListener('change', e => { medium = e.target.value; render(); });
  render();
}

/* ---------- Evidencias ---------- */
/** «Por ordenar»: qué le falta a una foto. Solo se muestra: nada se completa, vincula ni elimina solo. */
const TIDY = {'por-ordenar': ['Por ordenar', (p, d) => TIDY.suerte[1](p) || TIDY.vinculo[1](p) || TIDY.texto[1](p, d)], suerte: ['Sin suerte', p => !M.producerOf(p) || !p.lotKey], vinculo: ['Sin vínculo', p => !p.visitId && !p.findingId && !p.followupId], texto: ['Sin descripción', (p, d) => !String(p.caption || '').trim() && !p.subject && !(p.findingId && d.noted.has(p.findingId))]};
const KINDS = ['Evidencia rápida', 'Visita', 'Hallazgo', 'Seguimiento', 'Verificación'];
export async function viewEvidence(params) {
  let data; try { data = await M.everything(); await loadCloud(); } catch (e) { mount(errorCard('No se pudieron leer los registros de este teléfono', e)); return; }
  let prod = params.get('productor') || '', kind = '', backup = params.get('respaldo') || '', only = params.get('f') || '', subj = params.get('asunto') || '', cate = '';
  const kept = recallView('evidencias', {explicit: ['productor', 'f', 'respaldo', 'asunto'].some(k => params.has(k))});
  if (kept) ({prod, kind, backup, only, subj, cate} = {prod, kind, backup, only, subj, cate, ...kept});
  let picker = null; keepView('evidencias', () => ({prod, kind, backup, only, subj, cate, sel: picker?.state() || null}));
  data.noted = new Set(data.findings.filter(f => String(f.observation || '').trim()).map(f => f.id));
  const catById = new Map(data.findings.map(f => [f.id, f.category])), catOf = p => p.category || catById.get(p.findingId) || '', cats = [...new Set(data.photos.map(catOf).filter(Boolean))].sort((a, b) => category(a).label.localeCompare(category(b).label)), subjects = M.subjectsOf(data.photos);
  const producers = [...M.attendedProducers(data).values()].sort((a, b) => a.name.localeCompare(b.name));
  const el = mount(`<section class="vc-card"><div class="vc-card__head"><div><h1>Evidencias</h1><p class="vc-muted">Fotografías originales: rápidas, de hallazgos, de visitas y de seguimiento</p></div>
      <label class="vc-btn vc-btn--sm vc-btn--primary" data-capture>${icon('camera')}Nueva<input type="file" accept="image/*" capture="environment" data-evidence hidden></label></div>${data.photos.length ? `<div class="vc-row-actions vc-row-actions--start" style="margin:0 0 8px">${selectButton}</div>` : ''}
    ${riskNote(data.photos.filter(p => isManaged(p) && atRisk(p)))}<div class="vc-filters" style="margin-bottom:10px"><button type="button" data-only="" aria-pressed="${!only}">Todas</button><button type="button" data-only="sin-identificar" aria-pressed="${only === 'sin-identificar'}">Sin identificar</button><button type="button" data-only="por-ordenar" aria-pressed="${only in TIDY}">Por ordenar</button><button class="vc-link" type="button" data-reset hidden>Limpiar filtros</button></div>
    <div class="vc-seg vc-seg--wrap" role="group" aria-label="Qué falta" data-tidy hidden style="margin-bottom:10px"></div>
    <div class="vc-filtergrid"><select class="vc-input vc-input--pill" data-prod aria-label="Productor"><option value="">Todo productor</option>${producers.map(p => `<option value="${esc(p.code)}" ${p.code === prod ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <select class="vc-input vc-input--pill" data-kind aria-label="Origen"><option value="">Todo origen</option>${KINDS.map(x => `<option ${x === kind ? 'selected' : ''}>${x}</option>`).join('')}</select>
      ${subjects.length ? `<select class="vc-input vc-input--pill" data-subj aria-label="Asunto"><option value="">Todo asunto</option>${subjects.map(x => `<option ${x === subj ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : ''}
      ${cats.length ? `<select class="vc-input vc-input--pill" data-cate aria-label="Categoría"><option value="">Toda categoría</option>${cats.map(c => `<option value="${esc(c)}" ${c === cate ? 'selected' : ''}>${esc(category(c).label)}</option>`).join('')}</select>` : ''}
      <select class="vc-input vc-input--pill" data-backup aria-label="Respaldo"><option value="">Todo respaldo</option><option value="pendiente" ${backup === 'pendiente' ? 'selected' : ''}>Sin respaldo confirmado</option><option value="confirmada" ${backup === 'confirmada' ? 'selected' : ''}>Respaldo confirmado</option>${[['riesgo', 'Original solo en este teléfono'], ...Object.entries(CLOUD_STATES).map(([k, v]) => ['nube-' + k, 'Nube: ' + v.short.replace(' en la nube', '').toLowerCase()])].map(([k, l]) => `<option value="${k}" ${backup === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div></section>
    <div class="vc-stack" data-list></div>`);
  const render = () => {
    $('[data-reset]', el).hidden = !(prod || kind || backup || only || subj || cate);
    const sel = data.photos.filter(p => (!prod || codeOf(p) === prod) && (!subj || p.subject === subj) && (!cate || catOf(p) === cate) && (!kind || photoKind(p) === kind) && (!backup || (backup === 'riesgo' ? atRisk(p) : backup.startsWith('nube-') ? cloudStateOf(p).state === backup.slice(5) : backup === 'confirmada' ? backupStateOf(p) === 'confirmada' : backupStateOf(p) !== 'confirmada')) && (only !== 'sin-identificar' || !M.producerOf(p)) && (!(only in TIDY) || TIDY[only][1](p, data)));
    const tidy = $('[data-tidy]', el), base = data.photos.filter(p => !prod || codeOf(p) === prod); tidy.hidden = !(only in TIDY);
    if (!tidy.hidden) tidy.innerHTML = Object.entries(TIDY).map(([k, [l, t]]) => `<button type="button" data-tidy-k="${k}" aria-pressed="${only === k}">${k === 'por-ordenar' ? 'Todas' : l} (${base.filter(p => t(p, data)).length})</button>`).join('');
    const pairs = only || kind || backup || subj || cate ? [] : beforeAfter(data.findings.filter(f => !prod || codeOf(f) === prod), data.followups, data.photos);
    const groups = Object.entries(sel.reduce((a, p) => { const k = `${civilDate(when(p))}|${codeOf(p) || '—'}`; (a[k] ??= []).push(p); return a; }, {})).sort((a, b) => byDate(a[0], b[0]));
    $('[data-list]', el).innerHTML = (pairs.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('compare')}Antes y después</h2></div><div class="vc-stack">${compareBlock(pairs)}</div></section>` : '')
      + (groups.length ? groups.map(([key, list]) => { const [day] = key.split('|'), p = M.producerOf(list[0]);
        return `<section class="vc-card"><div class="vc-card__head"><div style="min-width:0"><h2 class="vc-truncate">${p ? esc(p.name) : 'Sin identificar'}</h2><p class="vc-muted">${fdate(day)} · ${plural(list.length, 'fotografía')}</p></div>${p ? `<a href="#/productor/${esc(p.code)}?tab=evidencias">Expediente</a>` : ''}</div>
          ${KINDS.map(x => group(list.filter(ph => photoKind(ph) === x).sort((a, b) => byDate(when(b), when(a))), x === 'Visita' ? 'De visitas de campo' : x === 'Hallazgo' ? 'De hallazgos' : x === 'Seguimiento' ? 'Del seguimiento' : x === 'Verificación' ? 'De verificación' : 'Evidencias rápidas')).join('')}</section>`; }).join('')
        : only in TIDY ? '<p class="vc-empty">No hay fotografías por ordenar.</p>' : '<p class="vc-empty">Sin fotografías con estos filtros.</p>');
    hydrate($('[data-list]', el), data.photos); picker?.paint();
  };
  picker = bindSelection(el, {list: () => $('[data-list]', el), records: () => data.photos.map(rec => ({store: 'photos', rec})), action: removeAction,
    extra: [{label: 'Ordenar', icon: 'folder', run: (refs, after) => openTidy(refs.map(r => r.id), after)}, ...(f4Active() || data.photos.some(isManaged) ? [{label: 'Subir', icon: 'sync', run: openCloudBulk}] : []), {label: 'Exportar', icon: 'archive', run: async (refs, after) => { try { if (await exportOriginals(refs.map(r => r.id))) await after(); } catch (e) { toast('No se pudo exportar: ' + e.message, {kind: 'error'}); } }}], kept: keptSelection(kept)});
  el.addEventListener('change', e => { if (e.target.matches('[data-prod]')) prod = e.target.value; if (e.target.matches('[data-kind]')) kind = e.target.value; if (e.target.matches('[data-backup]')) backup = e.target.value; if (e.target.matches('[data-subj]')) subj = e.target.value; if (e.target.matches('[data-cate]')) cate = e.target.value; if (e.target.matches('select')) render(); });
  el.addEventListener('click', e => {
    if (e.target.closest('[data-reset]')) { prod = kind = backup = only = subj = cate = ''; for (const x of $$('select', el)) x.value = ''; $$('[data-only]', el).forEach(x => x.setAttribute('aria-pressed', String(!x.dataset.only))); render(); return; }
    const td = e.target.closest('[data-tidy-k]'); if (td) { only = td.dataset.tidyK; render(); return; }
    const b = e.target.closest('[data-only]'); if (b) { only = b.dataset.only; $$('[data-only]', el).forEach(x => x.setAttribute('aria-pressed', String(x === b))); render(); } });
  bindEvidence(el);
  render();
}
