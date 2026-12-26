/* Informes de Visitas (vista previa HTML imprimible = PDF del navegador) y exportaciones (Excel, GeoJSON).
   Norma editorial CASUR (docs/ESTANDAR_EDITORIAL_INFORMES.md): encabezado uniforme, fechas dd-MMM-aaaa, mapas
   vectoriales sobre fondo claro, sin textos metodológicos, versiones internas, campos vacíos ni valores inventados. */
import {esc, fdate, ftime, fnum, blobUrl} from './ui.js';
import {category, filledDetails, KIND, requestType, stateOf, isFinal, FAMILIES, conditionLabel} from './catalog.js';
import * as R from './rules.js';
import {agroCard, ageLabel} from './agro.js';
import {stageName} from './label-data.js';
import {placeText} from './labels.js';
import {workbook} from './xlsx.js';
import {originalSha} from './photo-file.js';
import {civilDate} from './dates.js';
import {snapshotRecords, snapshotRecordOf} from './snapshot.js';
import * as E from './report-engine.js';
import {docType, docStatus, DOC_MODES} from './documents.js';
import * as D from './dossier-metrics.js';
import {correctionNote} from './changes.js';
import {reportSheets, periodScope, producerRows, KPI_PERIOD, KPI_NOW} from './report-data.js';
/* Opciones de impresión vigentes (color/gris, orden de la cronología, fotos y mapa): las fija renderReport. */
let O = E.DEFAULT_OPTIONS;
/* Visitas en la papelera: sus hallazgos y seguimientos siguen vigentes y se informan como registros de campo. */
let GONE = new Set();
const inVisit = x => !!x.visitId && !GONE.has(x.visitId);
/** Lo eliminado no aparece en ningún informe ordinario ni exportación, aunque la pantalla lo entregue por error. */
const LISTS = ['visits', 'findings', 'followups', 'photos', 'followPhotos', 'derived'];
export const liveData = d => { const out = {...d}; for (const k of LISTS) if (Array.isArray(out[k])) out[k] = out[k].filter(R.isLive); if (out.all) out.all = liveData(out.all); return out; };
export function renderReport(build, data, opts) { const prev = O, was = GONE; O = E.normalizeOptions(opts); GONE = data.goneVisits || GONE; try { return build(liveData(data)); } finally { O = prev; GONE = was; } }
const isOverdue = r => R.isOverdue(r);
const st = x => esc(isOverdue(x) ? 'Vencido' : stateOf(x.kind, x.state));
const dueCell = x => R.dueOf(x) ? fdate(R.dueOf(x)) : R.requiredDateOf(x) ? 'Requerida ' + fdate(R.requiredDateOf(x)) : '—';

const LOGO = new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href;
const lotNum = k => k ? k.split('|')[1] : '';
function header(title, lines) {
  const now = new Date().toISOString();
  return `<header class="vc-report__head"><div style="display:flex;gap:14px;align-items:center;min-width:0"><img src="${LOGO}" alt="CASUR"><div style="min-width:0"><h1>${esc(title)}</h1>${lines.filter(Boolean).map(l => `<p>${esc(l)}</p>`).join('')}</div></div>
    <div style="text-align:right;white-space:nowrap"><strong>Negocios de Caña · CASUR</strong><p>Consulta: ${fdate(now)} · ${ftime(now)}</p></div></header>`;
}
/** Alcance y actualización: solo en los informes de gestión (excepción D7 del estándar editorial). */
export const scopeLine = s => !s ? '' : ['Registros de este equipo', s.last ? `sincronizado el ${fdate(s.last)} · ${ftime(s.last)}` : '', s.pending ? `${s.pending} sin enviar` : ''].filter(Boolean).join(' · ');
/** Lo interno (historial, cronología, huellas digitales y coordenadas) no va en la versión para compartir. */
const internal = () => O.audience !== 'compartir';
const footer = () => `<footer class="vc-report__foot"><span>Negocios de Caña · CASUR</span><span></span></footer>`;

export {farmMapSvg, REPORT_TYPES} from './report-engine.js';
/** Puntos GPS verificables de hallazgos y fotos, numerados por hora (para el mapa de finca). */
function mapPoints({findings = [], photos = [], records = []}) {
  const lotLabel = key => key ? 'Suerte ' + lotNum(key) : 'Finca completa';
  return E.numberedPoints([
    ...findings.map(f => ({loc: f.gps, at: f.observedAt, label: 'Hallazgo · ' + category(f.category).label, lot: lotLabel(f.lotKey)})),
    ...photos.filter(p => !(p.findingId && findings.some(f => f.id === p.findingId && E.numberedPoints([{loc: f.gps}]).length))).map(p => ({loc: p.location, at: p.takenAt || p.addedAt, label: 'Foto' + (p.caption ? ' · ' + p.caption.slice(0, 60) : ''), lot: lotLabel(p.lotKey)})),
  ]);
}
/** Evidencias numeradas: foto completa (sin recorte) y leyenda completa con fecha, ubicación verificable y descripción. */
function photoGrid(list, extra = () => '', o = O) {
  if (!list.length || !o.photos) return '';
  const sorted = list.filter(p => p.thumb || p.blob).sort((a, b) => (a.takenAt || a.addedAt).localeCompare(b.takenAt || b.addedAt)), lost = list.length - sorted.length;
  // La imagen empieza por la miniatura; report-images.js pone después una copia liviana del original, de a una (memoria).
  return `${sorted.length ? `<div class="vc-report__photos">${sorted.map((p, i) => { const place = placeText(p.location); return `<figure${p.blob ? '' : ' class="is-thumb"'} data-id="${esc(p.id)}"><img data-photo="${esc(p.id)}" src="${blobUrl(p.thumb || p.blob)}" alt="Evidencia ${i + 1}"><figcaption><strong>${i + 1}</strong> · ${[fdate(p.takenAt || p.addedAt) + ' ' + ftime(p.takenAt || p.addedAt), internal() && place.ok ? place.text : '', extra(p), p.caption, p.blob ? '' : 'Se muestra la miniatura: el original no está en este teléfono'].filter(Boolean).map(esc).join(' · ')}</figcaption></figure>`; }).join('')}</div>` : ''}
    ${lost ? `<p class="vc-report__note" data-missing-photos="${lost}">${lost === 1 ? 'Una fotografía registrada no tiene imagen en este equipo.' : `${lost} fotografías registradas no tienen imagen en este equipo.`}</p>` : ''}`;
}

/** Informe de visita (vista previa e impresión). data: {visit, findings, followups, photos, features}. */
export function visitReportHtml({visit, findings, followups, photos, features = [], current = null, currentVersion = ''}) {
  const recs = snapshotRecords(visit.masterSnapshot), visited = visit.scope === 'finca' ? recs : recs.filter(r => visit.lotKeys.includes(r.key));
  const used = new Set([...visited.map(r => r.key), ...findings.map(f => f.lotKey).filter(Boolean)]);
  const lots = recs.filter(r => used.has(r.key));
  const hl = new Set(lots.map(r => r.identity.lotCode)), labels = new Map(lots.map(r => [r.identity.lotCode, r.identity.lot]));
  const fusBy = k => followups.filter(f => f.kind === k && R.isLive(f));
  const row = (...c) => `<tr>${c.map(td).join('')}</tr>`;
  const lotTable = lots.length ? `<h2>Suertes visitadas · dato registrado en la visita</h2><table><thead><tr><th>Suerte</th><th>Área</th><th>Variedad</th><th>Edad</th><th>Riego</th><th>Estado</th></tr></thead><tbody>
    ${lots.map(r => { const c = agroCard(r, visit.startedAt); return row(esc(r.identity.lot), c.area !== null ? fnum(c.area) + ' ha' : '—', esc(c.variety || '—'), c.age !== null ? ageLabel(c.age) : '—', esc(c.irrigation || '—'), esc(c.state || '—')); }).join('')}</tbody></table>` : '';
  const general = Object.entries(visit.general || {}).filter(([k, v]) => v && k !== 'notes');
  return `<article class="${E.docClass(O)}" data-doc="visita">${header('Informe de visita de campo', [`${visit.producer?.name || 'Sin productor'} · Hacienda ${visit.producer?.code || '—'}`, [visit.producer?.zone, `${fdate(visit.startedAt)} ${ftime(visit.startedAt)}`, visit.author?.name ? `Técnico: ${visit.author.name}` : ''].filter(Boolean).join(' · ')])}
    ${O.map && features.length ? E.farmMapSvg(features, {highlight: hl, labels, points: internal() ? mapPoints({findings, photos}) : [], pointNote: internal()}) : ''}
    ${correction('visits', visit)}
    ${lotTable}
    ${internal() ? histHtml(visit, lots, current, currentVersion) : ''}
    ${visit.general?.notes || visit.condition ? `<h2>Observación general</h2><p data-visit-notes>${visit.condition ? `<strong>Condición ${esc(conditionLabel(visit.condition).toLowerCase())}.</strong> ` : ''}${esc(visit.general?.notes || '')}</p>` : ''}
    ${(visit.observationList || []).length ? `<h2>Observaciones por suerte</h2><table data-visit-obs><thead><tr><th>Suerte</th><th>Condición</th><th>Observación</th></tr></thead><tbody>${visit.observationList.map(o => row(o.lotKey ? esc(lotNum(o.lotKey)) : 'General', esc(conditionLabel(o.condition) || '—'), esc(o.text))).join('')}</tbody></table>` : ''}
    ${general.length ? `<p>${general.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ')}</p>` : ''}
    ${findings.length ? `<h2>Hallazgos</h2>${[...findings].sort((a, b) => a.observedAt.localeCompare(b.observedAt)).map(f => {
      const ph = photos.filter(p => p.findingId === f.id), det = filledDetails(f.category, f.details);
      const linked = followups.filter(x => x.findingId === f.id && R.isLive(x));
      return `<section class="vc-report__finding" data-id="${esc(f.id)}"><p><strong>${esc(category(f.category).label)}</strong> · ${f.lotKey ? 'Suerte ' + esc(lotNum(f.lotKey)) : 'Finca completa'} · ${fdate(f.observedAt)}${f.severity?.source === 'tecnico' ? ' · Severidad ' + esc(f.severity.value) : ''} · Estado: ${esc(stateOf('hallazgo', f.status))}</p>
        ${f.observation ? `<p>${esc(f.observation)}</p>` : ''}${f.diagnosis ? `<p><strong>Diagnóstico o hipótesis:</strong> ${esc(f.diagnosis)}</p>` : ''}${det.length ? `<p>${det.map(d => `${esc(d.label)}: <strong>${esc(d.value)}</strong>`).join(' · ')}</p>` : ''}
        ${correction('findings', f)}${linked.map(x => `<p class="vc-report__rec"><strong>${esc(KIND[x.kind].label)}:</strong> ${esc(x.text || '—')} <em>(${esc(stateOf(x.kind, x.state))})</em></p>`).join('')}
        ${photoGrid(ph)}</section>`;
    }).join('')}` : ''}
    ${(() => { const own = photos.filter(p => !p.findingId && !p.followupId); return own.length && O.photos ? `<h2>Evidencias de la visita</h2>${photoGrid(own)}` : ''; })()}
    ${(() => { const fu = photos.filter(p => p.followupId); if (!fu.length || !O.photos) return ''; const byId = new Map(followups.map(x => [x.id, x]));
      return `<h2>Evidencias del seguimiento</h2>${photoGrid(fu, p => byId.get(p.followupId) ? `${KIND[byId.get(p.followupId).kind].label}: ${byId.get(p.followupId).text}` : '')}`; })()}
    ${['recomendacion', 'solicitud', 'compromiso'].map(k => { const list = fusBy(k); if (!list.length) return '';
      return `<h2>${KIND[k].plural}</h2><table><thead><tr><th>Detalle</th><th>Suerte</th><th>Responsable</th><th>Seguimiento / fecha</th><th>Estado</th></tr></thead><tbody>${list.map(f => row(esc([f.category ? requestType(f.category).label : '', f.text, f.quantity ? `${f.quantity} ${f.unit || ''}` : ''].filter(Boolean).join(' · ')), esc(lotNum(f.lotKey) || '—'), esc(f.responsible || '—'), dueCell(f), st(f))).join('')}</tbody></table>`; }).join('')}
    ${!internal() ? '' : `<h2>Cronología</h2>${E.chronologyTable(E.visitEvents({visit, findings: findings.map(f => ({...f, categoryLabel: category(f.category).label, lotLabel: f.lotKey ? 'Suerte ' + lotNum(f.lotKey) : 'Finca completa'})), followups, photos, kindLabel: k => KIND[k]?.label || k, stateLabel: (k, x) => stateOf(k, x)}), {order: O.chrono})}`}
    ${footer()}</article>`;
}

/* Una fecha («11-Dic-2026», con o sin hora) no se parte en dos líneas: duplicaba la altura de las filas impresas. */
const td = v => `<td${/^\d{1,2}-[A-Za-zÁÉÍÓÚáéíóú]{3}-\d{4}( \d{1,2}:\d{2})?$/.test(String(v)) ? ' class="vc-nw"' : ''}>${v}</td>`;
const row = (...c) => `<tr>${c.map(td).join('')}</tr>`;
/** Fila de un registro: lleva su identificador, que no se imprime. */
const rec = (r, ...c) => row(...c).replace('<tr>', `<tr data-id="${esc(r.id)}">`);
/** Integridad histórica: el dato registrado en la visita (instantánea) y el del Maestro vigente, ambos visibles; nunca
    se reemplaza uno por otro ni se reconstruye un historial que no existe. */
function histHtml(visit, lots, current, currentVersion) {
  const q = D.snapshotQuality(visit), cur = current || new Map();
  const fmt = (k, v) => v === null || v === undefined || v === '' ? '—' : k === 'area' ? fnum(v) + ' ha' : /Date$/.test(k) ? fdate(v) : esc(v);
  const diffs = lots.flatMap(r => D.historicalDiff(r, cur.get(r.key)).map(d => ({r, d})));
  return `<h2>Integridad histórica</h2><p class="vc-report__note" data-snap-quality="${q.key}">Instantánea del Maestro ${esc(q.dataVersion || '—')}${q.takenAt ? ' tomada el ' + fdate(q.takenAt) : ''} · ${esc(q.label)}.${cur.size ? ` El Maestro vigente (${esc(currentVersion || '—')}) se muestra aparte y no reemplaza el dato de la visita.` : ''}</p>
    ${diffs.length ? `<table data-hist><thead><tr><th>Suerte</th><th>Dato</th><th>Histórico (visita)</th><th>Vigente (Maestro actual)</th></tr></thead><tbody>${diffs.map(({r, d}) => row(esc(r.identity.lot), esc(d.label), fmt(d.field, d.historical), fmt(d.field, d.current))).join('')}</tbody></table>`
      : cur.size && lots.length ? '<p class="vc-report__note">El dato registrado coincide con el Maestro vigente en variedad, área, riego, corte y fechas de las suertes visitadas.</p>' : ''}`;
}
/** Si la ubicación se corrigió después, el informe lo dice (dónde estaba y por qué). */
const correction = (storeName, r) => { const t = internal() && correctionNote(storeName, r); return t ? `<p class="vc-report__note" data-correction>${esc(t)}</p>` : ''; };
const origin = x => inVisit(x) ? 'Visita de campo' : 'Hallazgo de campo';
const pname = x => x.producer?.name || x.producerName || 'Sin identificar';
function findingBlock(f, followups, photos) {
  const ph = photos.filter(p => p.findingId === f.id), det = filledDetails(f.category, f.details), linked = followups.filter(x => x.findingId === f.id && R.isLive(x));
  return `<section class="vc-report__finding" data-id="${esc(f.id)}"><p><strong>${esc(category(f.category).label)}</strong> · ${esc(pname(f))} · ${f.lotKey ? 'Suerte ' + esc(lotNum(f.lotKey)) : 'Finca completa'} · ${fdate(f.observedAt)} · ${origin(f)}${f.severity?.source === 'tecnico' ? ' · Severidad ' + esc(f.severity.value) : ''} · Estado: ${esc(stateOf('hallazgo', f.status))}</p>
    ${f.observation ? `<p>${esc(f.observation)}</p>` : ''}${f.diagnosis ? `<p><strong>Diagnóstico o hipótesis:</strong> ${esc(f.diagnosis)}</p>` : ''}${det.length ? `<p>${det.map(d => `${esc(d.label)}: <strong>${esc(d.value)}</strong>`).join(' · ')}</p>` : ''}
    ${linked.map(x => `<p class="vc-report__rec"><strong>${esc(KIND[x.kind].label)}:</strong> ${esc(x.text || '—')} <em>(${esc(stateOf(x.kind, x.state))})</em></p>`).join('')}
    ${correction('findings', f)}${photoGrid(ph)}</section>`;
}

/** Hallazgo individual (de visita o de campo) con su seguimiento y evidencias antes/después. */
export function findingReportHtml({finding: f, visit = null, followups, photos, followPhotos = [], features = []}) {
  const rec = f.record || snapshotRecordOf(visit?.masterSnapshot, f.lotKey), c = rec ? agroCard(rec, f.observedAt) : null;
  return `<article class="${E.docClass(O)}">${header(`${inVisit(f) ? 'Hallazgo de una visita' : 'Hallazgo de campo'} · ${category(f.category).label}`, [`${pname(f)}${f.producer?.code ? ' · Hacienda ' + f.producer.code : ''}`, [f.lotKey ? `Suerte ${lotNum(f.lotKey)}${rec ? ' · código ' + rec.identity.lotCode : ''}` : 'Finca completa', `${fdate(f.observedAt)} ${ftime(f.observedAt)}`, f.author ? `Técnico: ${f.author}` : ''].filter(Boolean).join(' · ')])}
    ${O.map && features.length && rec ? E.farmMapSvg(features, {highlight: new Set([rec.identity.lotCode]), labels: new Map([[rec.identity.lotCode, rec.identity.lot]]), points: internal() ? mapPoints({findings: [f], photos: [...photos, ...followPhotos]}) : [], pointNote: internal()}) : ''}
    ${c ? `<p>${esc([c.variety ? 'Variedad ' + c.variety : '', c.age !== null ? 'Edad ' + ageLabel(c.age) : '', c.area !== null ? fnum(c.area) + ' ha' : '', c.irrigation, stageName(f, rec, f.observedAt) ? `Etapa ${stageName(f, rec, f.observedAt).toLowerCase()} (${f.phenology?.corrected ? 'corregida en campo' : 'probable por edad'})` : ''].filter(Boolean).join(' · '))}</p>` : ''}
    <h2>1 · Observado</h2>${findingBlock(f, followups, photos)}
    <h2>2 · Recomendación, solicitudes y compromisos</h2>${followups.length ? `<table><thead><tr><th>Tipo</th><th>Detalle</th><th>Responsable</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${followups.map(x => row(esc(KIND[x.kind].label), esc(x.text || '—'), esc(x.responsible || '—'), dueCell(x), st(x))).join('')}</tbody></table>` : '<p>Sin recomendaciones registradas.</p>'}
    ${internal() ? `<h2>3 · Cronología</h2>${E.chronologyTable(R.chronology(f, {followups, photos: [...photos, ...followPhotos]}), {order: O.chrono, empty: '<p>Sin eventos registrados.</p>'})}` : ''}
    ${followPhotos.length && O.photos ? `<h2>Evidencias del seguimiento (después)</h2>${photoGrid(followPhotos)}` : ''}
    ${footer()}</article>`;
}

/* ---------- Bloques compartidos UX04: indicadores con sus atributos de paridad ---------- */
const zl = s => s ? 'Z' + s : '';
const periodText = p => p.kind === 'todo' ? 'Todo el historial' : `Del ${fdate(p.from)} al ${fdate(p.to)}`;
function gestionBlock(g, title = 'Gestión técnica del período') {
  const cell = ([k, l]) => `<div data-kpi-report="${k}" data-n="${g[k].n}"><dt>${esc(l)}</dt><dd>${g[k].n}</dd></div>`;
  return `<h2>${esc(title)}</h2><dl class="vc-report__kpis">${KPI_PERIOD.map(cell).join('')}</dl>
    <h2>Pendientes al día de consulta</h2><dl class="vc-report__kpis">${KPI_NOW.map(cell).join('')}</dl>`;
}
/** De qué fecha es el TCH estimado. Va en el título: no agrega alto a la hoja. */
const estAt = a => a.aforoDate ? ` · TCH estimado al ${fdate(a.aforoDate)}` : '';
function agroBlock(a) {
  const cell = (l, v) => `<div><dt>${esc(l)}</dt><dd>${v}</dd></div>`, tch = x => x.value === null ? '—' : fnum(x.value, 1);
  return `<h2>Datos del Maestro vigente${estAt(a)}</h2><dl class="vc-report__kpis vc-report__kpis--agro">${cell('Área activa', fnum(a.activeArea) + ' ha')}${cell('Suertes activas', a.activeLots)}
    ${cell('TCH ' + (zl(a.tchPrev.season) || 'zafra anterior'), tch(a.tchPrev))}${cell('TCH estimado ' + zl(a.tchEst.season), tch(a.tchEst))}${cell('Edad', a.age.value === null ? '—' : fnum(a.age.value, 1) + ' meses')}
    ${a.areaBySystem.riego > 0 ? cell('Riego', fnum(a.areaBySystem.riego) + ' ha') : ''}${a.areaBySystem.secano > 0 ? cell('Secano', fnum(a.areaBySystem.secano) + ' ha') : ''}${a.areaBySystem['no identificado'] > 0 ? cell('Sin sistema identificado', fnum(a.areaBySystem['no identificado']) + ' ha') : ''}</dl>`;
}
function situationTable(sit) {
  if (!sit.length) return '';
  const sev = o => Object.entries(o).map(([k, n]) => `${k} ${n}`).join(' · ') || '—';
  return `<h2>Situación agronómica</h2><table class="vc-sit"><thead><tr><th>Familia · categoría</th><th>Hallazgos</th><th>Fechas distintas</th><th>Suertes</th><th>Finca completa</th><th>Severidad registrada</th><th>Última</th><th>Recomendaciones</th><th>Sistema</th></tr></thead><tbody>
    ${sit.map(x => row(esc(`${FAMILIES[x.family]?.label || ''} · ${category(x.category).label}`), x.count, x.recurrence, esc(x.lots.map(lotNum).join(', ') || '—'), x.fincaCompleta || '—', esc(sev(x.severities)), fdate(x.last), x.recommendations ? `${x.recommendations} · ${esc(Object.entries(x.recStates).map(([a, n]) => `${a} ${n}`).join(', '))}` : '—', esc(D.SYSTEM_LABEL[x.system]))).join('')}</tbody></table>`;
}
function supplyTable(requests) {
  const sup = D.supplyByConcept(requests); if (!sup.length) return '';
  const q = (n, u) => n === null || n === undefined ? '—' : `${fnum(n, 3)} ${u || ''}`.trim();
  return `<h2>Solicitudes y entregas</h2><table><thead><tr><th>Concepto</th><th>Solicitado</th><th>Reservado</th><th>Entregado</th><th>Por reservar</th><th>Por entregar</th><th>Saldo</th></tr></thead><tbody>${sup.map(t => row(esc(t.name || '—') + (D.supplyNote(t) ? `<br><small>${esc(D.supplyNote(t, n => fnum(n, 3)))}</small>` : ''), q(t.requested, t.unit), q(t.reserved, t.unit), q(t.delivered, t.unit), q(t.toReserve, t.unit), q(t.toDeliver, t.unit), q(t.balance, t.unit))).join('')}</tbody></table>`;
}
const EV_LABEL = ev => ({visita: 'Visita de campo', observacion: ['Observación', conditionLabel(ev.condition).toLowerCase()].filter(Boolean).join(' '), hallazgo: 'Hallazgo · ' + category(ev.category).label, reserva: 'Reserva SIAGRI ' + (ev.number || ''), entrega: 'Entrega · ' + (ev.number || ''), seguimiento: 'Seguimiento', evidencia: `${ev.count} evidencia${ev.count === 1 ? '' : 's'}`})[ev.type] || D.EVENT_TYPES[ev.type] || ev.type;

/** Expediente técnico del productor (UX04): Maestro vigente, gestión del período, situación agronómica, suertes,
    hallazgos, seguimiento, solicitudes, visitas y cronología integral. Resumido: sin detalle de hallazgos, evidencias
    ni cronología. Los indicadores son los mismos de la pantalla del expediente (dossier-metrics.js). */
export function producerReportHtml({farm, records, version = {}, visits, findings, followups, photos = [], features = [], period = D.periodRange('todo'), status = null}) {
  const full = O.detail !== 'resumido', sel = periodScope({visits, findings, followups, photos}, period);
  const agro = D.agronomicSummary(records, {version}), g = D.gestionKpis({visits, findings, followups, photos}, period), farmSys = D.farmSystem(records), recBy = new Map(records.map(r => [r.key, r]));
  const V = sel.visits, H = sel.findings, P = sel.photos, FU = sel.followups;
  const lastAt = key => [...visits.filter(v => v.scope === 'finca' || (v.lotKeys || []).includes(key)).map(v => v.startedAt), ...findings.filter(f => f.lotKey === key).map(f => f.observedAt)].sort().pop();
  const tenure = [...new Set(records.map(r => r.farm?.tenure).filter(Boolean))].join(' / ');
  const lotsShown = full ? records : records.filter(r => H.some(f => f.lotKey === r.key));
  const ev = full && internal() ? D.filterEvents(D.integralEvents({visits, findings, followups, photos}), {period}) : [];
  return `<article class="${E.docClass(O)}" data-doc="expediente">${header('Expediente técnico del productor', [`${farm.name} · Cód. ${farm.code}`, [farm.zone, tenure, D.systemText(D.farmSystemDetail(records), v => fnum(v) + ' ha'), 'Período: ' + periodText(period), full ? 'Detallado' : 'Resumido'].filter(Boolean).join(' · '), internal() ? scopeLine(status) : ''])}
    ${agroBlock(agro)}
    ${gestionBlock(g)}
    ${O.map && features.length ? E.farmMapSvg(features, {highlight: new Set([...H.map(f => recBy.get(f.lotKey)?.identity?.lotCode || f.record?.identity?.lotCode), ...P.map(p => recBy.get(p.lotKey)?.identity?.lotCode)].filter(Boolean)), labels: new Map(records.map(r => [r.identity.lotCode, r.identity.lot])), points: internal() ? mapPoints({findings: H, photos: P}) : [], pointNote: internal()}) : ''}
    ${situationTable(D.agronomicSituation(H, followups, {recordOf: k => recBy.get(k), farmSys}))}
    ${lotsShown.length ? `<h2>Suertes${full ? '' : ' con hallazgos en el período'}${estAt(agro)}</h2><table><thead><tr><th>Suerte</th><th>Estado</th><th>Área</th><th>Variedad</th><th>Edad</th><th>Riego</th><th>TCH ${zl(agro.tchPrev.season)}</th><th>TCH est. ${zl(agro.tchEst.season)}</th><th>Hallazgos</th><th>Último registro</th></tr></thead><tbody>
      ${lotsShown.map(r => { const c = agroCard(r, new Date().toISOString()), lv = lastAt(r.key), n = H.filter(f => f.lotKey === r.key).length;
        return row(esc(r.identity.lot), esc(r.state?.operationalState || '—'), c.area !== null ? fnum(c.area) + ' ha' : '—', esc(c.variety || '—'), c.age !== null ? ageLabel(c.age) : '—', esc(c.irrigation || '—'), c.tchPrev ? fnum(c.tchPrev, 1) : '—', c.tchEst ? fnum(c.tchEst, 1) : '—', n || '—', lv ? fdate(lv) : '—'); }).join('')}</tbody></table>` : ''}
    ${full && H.length ? `<h2>Hallazgos del período</h2>${[...H].sort((a, b) => b.observedAt.localeCompare(a.observedAt)).map(f => findingBlock(f, followups, photos)).join('')}` : ''}
    ${FU.length ? `<h2>Recomendaciones, solicitudes, compromisos y atenciones</h2><table><thead><tr><th>Tipo</th><th>Detalle</th><th>Alcance</th><th>Emitido</th><th>Seguimiento / fecha</th><th>Estado</th></tr></thead><tbody>${[...FU].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).map(f => rec(f, KIND[f.kind].label, esc(f.text || '—'), esc(R.scopeLabel(f, lotNum)), fdate(f.attendedAt || f.createdAt), f.kind === 'atencion' ? esc(f.medium || '—') : dueCell(f), f.kind === 'atencion' ? '—' : st(f))).join('')}</tbody></table>` : ''}
    ${supplyTable(FU.filter(f => f.kind === 'solicitud'))}
    ${V.length ? `<h2>Visitas de campo</h2><table><thead><tr><th>Fecha</th><th>Suertes</th><th>Hallazgos</th><th>Técnico</th></tr></thead><tbody>${[...V].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map(v => rec(v, fdate(v.startedAt), esc(v.scope === 'finca' ? 'Finca completa' : v.lotKeys.map(lotNum).join(', ') || '—'), findings.filter(f => f.visitId === v.id).length, esc(v.author?.name || '—'))).join('')}</tbody></table>` : ''}
    ${full && O.photos && P.length ? (() => { const own = P.filter(p => !p.findingId).slice(-12); return own.length ? `<h2>Evidencias del período (sin hallazgo asociado)</h2>${photoGrid(own)}${P.filter(p => !p.findingId).length > own.length ? `<p class="vc-report__note">Se muestran las 12 más recientes; las demás están en el informe de evidencias.</p>` : ''}` : ''; })() : ''}
    ${ev.length ? `<h2>Cronología integral</h2>${E.chronologyTable(ev.map(e => ({at: e.at, label: EV_LABEL(e), text: [e.finca ? 'Finca completa' : e.lots.map(k => 'Suerte ' + lotNum(k)).join(', '), e.state ? '→ ' + e.state : '', e.note || ''].filter(Boolean).join(' · '), by: e.by || ''})), {order: O.chrono})}` : ''}
    ${footer()}</article>`;
}

/** Gestión del período (UX04): filtros de alcance, actividad del período y pendientes al día de consulta. `all`: los
    registros del alcance (sin recortar por fecha) para los indicadores; las tablas usan lo del período. */
export function periodReportHtml({from, to, visits, findings, followups, photos = [], byTechnician = false, all = null, applied = [], status = null, findingsByVisit = null}) {
  const period = D.periodRange('rango', {from, to}), scope = all || {visits, findings, followups, photos}, full = O.detail !== 'resumido', count = v => findingsByVisit?.get(v.id) ?? findings.filter(f => f.visitId === v.id).length;
  const field = findings.filter(f => !inVisit(f)), K = R.indicators(scope, {from, to});
  const byCat = Object.entries(findings.reduce((a, f) => (a[f.category] = (a[f.category] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
  const pend = [...scope.followups, ...scope.findings, ...scope.visits].filter(R.isRealPending);
  const tech = () => { const m = new Map(), add = (who, k) => { const key = who || 'Sin técnico indicado'; const o = m.get(key) || {visitas: 0, campo: 0, visita: 0, seguimientos: 0}; o[k]++; m.set(key, o); };
    visits.forEach(v => add(v.author?.name, 'visitas')); findings.forEach(f => add(f.author, inVisit(f) ? 'visita' : 'campo'));
    followups.forEach(f => (f.history || []).slice(1).filter(h => civilDate(h.at) >= from && civilDate(h.at) <= to).forEach(h => add(h.by, 'seguimientos')));
    return `<h2>Gestión por técnico</h2><table><thead><tr><th>Técnico</th><th>Visitas de campo</th><th>Hallazgos en visitas</th><th>Hallazgos de campo</th><th>Seguimientos registrados</th></tr></thead><tbody>${[...m].map(([k, o]) => row(esc(k), o.visitas, o.visita, o.campo, o.seguimientos)).join('')}</tbody></table>`; };
  return `<article class="${E.docClass(O)}" data-doc="periodo">${header(byTechnician ? 'Gestión por técnico' : 'Gestión del período', [`Del ${fdate(from)} al ${fdate(to)}`, applied.length ? 'Filtros: ' + applied.join(' · ') : '', `${K.producers} productores atendidos · ${K.lots} suertes con registros en el período`, scopeLine(status)])}
    ${gestionBlock(D.gestionKpis(scope, period), 'Indicadores del período · actividad registrada')}
    ${byTechnician ? tech() : ''}
    ${producersTable({visits, findings, followups, photos}, scope, period)}
    ${situationTable(D.agronomicSituation(findings, scope.followups))}
    ${byCat.length ? `<h2>Hallazgos por categoría y origen</h2><table><thead><tr><th>Categoría</th><th>En visitas de campo</th><th>De campo</th></tr></thead><tbody>${byCat.map(([c]) => row(esc(category(c).label), findings.filter(f => f.category === c && inVisit(f)).length, findings.filter(f => f.category === c && !inVisit(f)).length)).join('')}</tbody></table>` : ''}
    ${full && visits.length ? `<h2>Visitas de campo</h2><table><thead><tr><th>Fecha</th><th>Productor</th><th>Suertes</th><th>Hallazgos</th><th>Técnico</th></tr></thead><tbody>${[...visits].sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map(v => rec(v, fdate(v.startedAt), esc(pname(v)), esc(v.scope === 'finca' ? 'Finca completa' : (v.lotKeys || []).map(lotNum).join(', ') || '—'), count(v), esc(v.author?.name || '—'))).join('')}</tbody></table>` : ''}
    ${full && field.length ? `<h2>Hallazgos de campo (sin visita de campo)</h2><table><thead><tr><th>Fecha</th><th>Productor</th><th>Suerte</th><th>Categoría</th><th>Estado</th><th>Técnico</th></tr></thead><tbody>${[...field].sort((a, b) => a.observedAt.localeCompare(b.observedAt)).map(f => rec(f, fdate(f.observedAt), esc(pname(f)), esc(lotNum(f.lotKey) || 'Finca'), esc(category(f.category).label), esc(stateOf('hallazgo', f.status)), esc(f.author || '—'))).join('')}</tbody></table>` : ''}
    ${supplyTable(followups.filter(f => f.kind === 'solicitud'))}
    ${pend.length ? `<h2>Compromisos y seguimientos vigentes al día de consulta</h2><table><thead><tr><th>Tipo</th><th>Productor</th><th>Detalle</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${pend.map(f => rec(f, f.kind ? KIND[f.kind].label : f.masterSnapshot ? 'Visita' : 'Hallazgo', esc(pname(f)), esc(f.text || (f.kind ? '—' : f.category ? category(f.category).label : '—')), dueCell(f), f.kind ? st(f) : esc(isOverdue(f) ? 'Vencido' : f.category ? stateOf('hallazgo', f.status) : 'Programado'))).join('')}</tbody></table>` : ''}
    ${footer()}</article>`;
}
/** Productores del informe: la misma tabla que la hoja «Productores» del Excel. */
function producersTable(sel, all, period) {
  const list = producerRows(liveData(sel), liveData(all), period); if (!list.length) return '';
  return `<h2>Productores</h2><table data-producers><thead><tr><th>Productor</th><th>Suertes</th><th>Visitas</th><th>Hallazgos</th><th>Recomendaciones</th><th>Pendientes</th><th>Última atención</th></tr></thead><tbody>${list.map(o => row(esc(o.name), o.lots, o.visits, o.findings, o.recommendations, o.pending, o.last ? fdate(o.last) : '—')).join('')}</tbody></table>`;
}
/** Agenda: SOLO compromisos explícitos y seguimientos activados por el usuario. Modos: todos, vencidos, del período
    (con los vencidos anteriores al período aparte, nunca ocultos) y sin fecha programada. Ningún modo crea pendientes. */
export function pendingReportHtml({followups, findings, visits = [], mode = 'todos', from = '', to = '', status = null}) {
  const all = R.agenda({followups, findings, visits}), byId = new Map(findings.map(f => [f.id, f]));
  const sel = R.agendaSelect(all, {mode, from, to: to || '9999-12-31'});
  const table = items => `<table><thead><tr><th>Fecha</th><th>Tipo</th><th>Productor</th><th>Suerte</th><th>Detalle</th><th>Hallazgo</th><th>Motivo</th><th>Responsable</th><th>Estado</th></tr></thead><tbody>${items.map(({record: f, type, due, overdue, plan}) => rec(f, due ? fdate(due) : 'Sin fecha', type === 'seguimiento' ? KIND[f.kind].label : type === 'hallazgo' ? 'Hallazgo' : 'Visita', esc(pname(f)), esc(R.scopeLabel(f, lotNum)), esc(f.text || (type === 'hallazgo' ? category(f.category).label : '—')), esc(byId.get(f.findingId) ? category(byId.get(f.findingId).category).label : '—'), esc(plan?.reason || (f.kind === 'compromiso' ? 'Compromiso' : '—')), esc(plan?.responsible || f.responsible || '—'), overdue ? 'Vencido' : due ? 'Programado' : 'Sin fecha')).join('')}</tbody></table>`;
  const scope = sel.mode === 'periodo' ? `${R.AGENDA_MODES.periodo}: del ${fdate(from)} al ${fdate(to)}` : R.AGENDA_MODES[sel.mode];
  return `<article class="${E.docClass(O)}" data-agenda-mode="${sel.mode}">${header('Agenda de seguimiento', [scope, `${sel.main.length} en la selección · ${all.length} pendientes reales en total · ${all.filter(a => a.overdue).length} vencidos`, scopeLine(status)])}
    ${sel.main.length ? table(sel.main) : `<p>${sel.mode === 'todos' ? 'Nada programado: los registros no generan pendientes por sí solos.' : 'Sin pendientes en esta selección.'}</p>`}
    ${sel.priorOverdue.length ? `<h2 data-prior-overdue>Vencidos con fecha anterior al período (${sel.priorOverdue.length})</h2>${table(sel.priorOverdue)}` : ''}
    ${footer()}</article>`;
}
/** Evidencias fotográficas de un período, por productor y origen. */
export function evidenceReportHtml({from, to, photos, applied = [], status = null}) {
  const groups = Object.entries(photos.reduce((a, p) => { const k = p.producer?.name || 'Sin identificar'; (a[k] ??= []).push(p); return a; }, {})).sort((a, b) => a[0].localeCompare(b[0]));
  const kind = p => p.followupId ? 'Seguimiento' : p.findingId ? 'Hallazgo' : inVisit(p) ? 'Visita de campo' : 'Evidencia rápida';
  return `<article class="${E.docClass(O)}">${header('Evidencias fotográficas', [`Del ${fdate(from)} al ${fdate(to)}`, applied.length ? 'Filtros: ' + applied.join(' · ') : '', `${photos.length} fotografía${photos.length === 1 ? '' : 's'}`, scopeLine(status)])}
    ${groups.map(([name, list]) => `<h2>${esc(name)}</h2>${photoGrid(list, p => [kind(p), p.lotKey ? 'Suerte ' + lotNum(p.lotKey) : ''].filter(Boolean).join(' · '))}`).join('') || '<p>Sin fotografías en el período.</p>'}
    ${footer()}</article>`;
}

/* ---------- Productos documentales individuales (desde la ficha de cada registro) ---------- */
const kv = pairs => `<dl class="vc-report__kv">${pairs.filter(([, v]) => v !== '' && v != null).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const photoOrigin = p => p.followupId ? 'Seguimiento' : p.findingId ? 'Hallazgo' : inVisit(p) ? 'Visita de campo' : 'Evidencia rápida';
/** Evidencia de campo: la foto etiquetada (regenerada desde el original) con su ficha; el original no se modifica. */
export function evidencePhotoReportHtml({photo: p, labeled = null, finding = null, visit = null, followup = null}) {
  const img = labeled || p.blob || p.thumb, at = p.takenAt || p.addedAt;
  return `<article class="${E.docClass(O)}" data-doc="evidencia">${header('Evidencia de campo', [`${pname(p)}${p.producer?.code ? ' · Hacienda ' + p.producer.code : ''}${p.lotKey ? ' · Suerte ' + lotNum(p.lotKey) : ''}`, `${fdate(at)} ${ftime(at)} · ${photoOrigin(p)}`])}
    ${img ? `<figure class="vc-report__evidence"><img src="${blobUrl(img)}" alt="Evidencia de campo"></figure>` : '<p>Original no disponible en este teléfono.</p>'}
    <h2>Datos de la evidencia</h2>${kv([['Fecha y hora', `${fdate(at)} ${ftime(at)}`], ['Productor', esc(pname(p))], ['Hacienda', esc(p.producer?.code || '')], ['Suerte', p.lotKey ? esc(lotNum(p.lotKey)) : 'Finca completa'],
      ['Ubicación', internal() || !placeText(p.location).ok ? esc(placeText(p.location).text) : ''], ['Origen', photoOrigin(p)], ['Hallazgo', finding ? esc(category(finding.category).label) : ''], ['Visita', visit ? fdate(visit.startedAt) : ''],
      ['Seguimiento', followup ? esc(`${KIND[followup.kind].label}: ${followup.text || ''}`) : ''], ['Asunto', esc(p.subject || '')], ['Comentario', esc(p.caption || '')], ['SHA-256 del original', internal() && originalSha(p) ? `<code>${esc(originalSha(p))}</code>` : '']])}
    ${footer()}</article>`;
}
/** Informe de atención al productor: medio, acuerdos y lo que se derivó de ella (solicitudes, compromisos). */
export function attentionReportHtml({attention: a, derived = [], visit = null, finding = null, photos = [], documents = []}) {
  return `<article class="${E.docClass(O)}" data-doc="atencion">${header('Informe de atención al productor', [`${pname(a)}${a.producerCode ? ' · Hacienda ' + a.producerCode : ''}`, `${fdate(a.attendedAt || a.createdAt)} · ${a.medium || 'Medio no indicado'}${a.author ? ' · ' + a.author : ''}`])}
    ${kv([['Medio', esc(a.medium || '—')], ['Fecha', fdate(a.attendedAt || a.createdAt)], ['Alcance', esc(R.scopeLabel(a, lotNum))], ['Participantes', esc(a.participants || '')], ['Visita vinculada', visit ? fdate(visit.startedAt) : ''], ['Hallazgo vinculado', finding ? esc(category(finding.category).label) : '']])}
    <h2>Motivo</h2><p>${esc(a.text || '—')}</p>
    ${a.agreements ? `<h2>Acuerdos</h2><p>${esc(a.agreements)}</p>` : ''}
    ${derived.length ? `<h2>Registros derivados de la atención</h2><table><thead><tr><th>Tipo</th><th>Detalle</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${derived.map(x => row(esc(KIND[x.kind].label), esc(x.text || '—'), dueCell(x), st(x))).join('')}</tbody></table>` : ''}
    ${docsTable(documents)}
    ${photos.length && O.photos ? `<h2>Evidencias</h2>${photoGrid(photos)}` : ''}
    ${internal() ? `<h2>Cronología</h2>${E.chronologyTable((a.history || []).map(h => ({at: h.at, label: stateOf('atencion', h.state), text: h.note || '', by: h.by || ''})), {order: O.chrono, empty: '<p>Sin eventos registrados.</p>'})}` : ''}
    ${footer()}</article>`;
}
function docsTable(documents) {
  if (!documents.length) return '';
  return `<h2>Referencias documentales</h2><table><thead><tr><th>Documento</th><th>Tipo</th><th>Fecha</th><th>Vinculado a</th>${internal() ? '<th>Almacenamiento</th><th>SHA-256 (original)</th>' : ''}</tr></thead><tbody>${documents.map(d => { const s = docStatus(d);
    return row(esc(d.title), esc(docType(d.docType).label), fdate(d.createdAt), esc(d.reservationLabel || 'Registro completo'), ...!internal() ? [] : [esc([DOC_MODES[d.mode] || d.mode, ...s.labels, s.syncLabel].join(' · ')), `<code>${esc(String(d.originalSha256 || '').slice(0, 16))}…</code>`]); }).join('')}</tbody></table>`;
}
/** Reporte de solicitud de insumos, labores o servicios: conceptos (catálogo o manual), cantidades y unidades,
    reservas SIAGRI, entregas parciales, estado operativo y referencias documentales. Nada se deduce: cada dato es el registrado. */
export function requestReportHtml({request: f, attention = null, visit = null, finding = null, photos = [], documents = []}) {
  const items = R.itemsOf(f), res = R.reservationsOf(f), supply = R.requestSupply(f), q = (n, u) => n || n === 0 ? `${fnum(n)} ${u || ''}`.trim() : '—';
  // La historia ya registra cada reserva, entrega y anulación (model.js): es la única fuente de la cronología.
  const events = (f.history || []).map(h => ({at: h.at, label: stateOf('solicitud', h.state), text: h.note || '', by: h.by || ''}));
  return `<article class="${E.docClass(O)}" data-doc="solicitud">${header('Reporte de solicitud', [`${pname(f)}${f.producerCode ? ' · Hacienda ' + f.producerCode : ''}`, `${f.category ? requestType(f.category).label + ' · ' : ''}${fdate(f.createdAt)} · Estado: ${stateOf('solicitud', f.state)}`])}
    ${kv([['Detalle', esc(f.text || '—')], ['Alcance', esc(R.scopeLabel(f, lotNum))], ['Fecha requerida por el productor', R.requiredDateOf(f) ? fdate(R.requiredDateOf(f)) : ''], ['Responsable', esc(f.responsible || '')], ['Atención de origen', attention ? `${esc(attention.medium || '')} · ${fdate(attention.attendedAt || attention.createdAt)}` : ''], ['Visita vinculada', visit ? fdate(visit.startedAt) : ''], ['Hallazgo vinculado', finding ? esc(category(finding.category).label) : '']])}
    <h2>Conceptos solicitados</h2>${items.length ? `<table><thead><tr><th>Concepto</th><th>Tipo</th><th>Origen</th><th>Cantidad</th><th>Área</th><th>Notas</th></tr></thead><tbody>${items.map(i => row(esc(i.name || '—'), esc(i.type ? requestType(i.type).label : '—'), i.source === 'catalogo' ? 'Catálogo SIAGRI' + (i.code ? ' · ' + esc(i.code) : '') : i.source === 'manual' ? 'Ingreso manual' : '—', q(i.quantity, i.unit), i.area || i.area === 0 ? fnum(i.area) + ' ha' : '—', esc(i.notes || ''))).join('')}</tbody></table>` : '<p>Sin conceptos detallados.</p>'}
    ${res.length ? `<h2>Reservas SIAGRI</h2><table><thead><tr><th>Reserva</th><th>Fecha</th><th>Estado</th><th>Concepto</th><th>Reservado</th><th>Entregado</th><th>Pendiente</th></tr></thead><tbody>${res.flatMap(r => R.reservationTotals(r, f).map((t, i) => row(i ? '' : esc(r.number), i ? '' : fdate(r.date), i ? '' : esc(R.reservationState(r, f)), esc(t.name), q(t.reserved, t.unit), q(t.delivered, t.unit), r.annulledAt ? '—' : q(t.pending, t.unit)))).join('')}</tbody></table>
      ${res.some(r => (r.deliveries || []).some(d => !d.removedAt)) ? `<h2>Entregas parciales</h2><table><thead><tr><th>Fecha</th><th>Reserva</th><th>Conceptos entregados</th><th>Nota</th></tr></thead><tbody>${res.flatMap(r => (r.deliveries || []).filter(d => !d.removedAt).map(d => row(fdate(d.date), esc(r.number), esc((d.items || []).map(i => `${i.name} ${q(i.quantity, i.unit)}`).join('; ')), esc(d.note || '')))).join('')}</tbody></table>` : ''}
      <h2>Solicitado, reservado, entregado y saldos</h2><table><thead><tr><th>Concepto</th><th>Solicitado</th><th>Reservado</th><th>Entregado</th><th>Por reservar</th><th>Por entregar de reservas</th><th>Saldo de la solicitud</th></tr></thead><tbody>${supply.map(t => row(esc(t.name), q(t.requested, t.unit), q(t.reserved, t.unit), q(t.delivered, t.unit), q(t.toReserve, t.unit), q(t.toDeliver, t.unit), q(t.balance, t.unit))).join('')}</tbody></table>` : ''}
    ${docsTable(documents)}
    ${photos.length && O.photos ? `<h2>Evidencias</h2>${photoGrid(photos)}` : ''}
    ${internal() ? `<h2>Cronología</h2>${E.chronologyTable(events, {order: O.chrono, empty: '<p>Sin eventos registrados.</p>'})}` : ''}
    ${footer()}</article>`;
}

/* ---------- Exportaciones ---------- */
/** Excel de lo que se ve: la misma selección del informe. Sin `opts`, todos los registros de este equipo. */
export function excelExport(data, opts = {}) {
  const {goneVisits = new Set()} = data;
  return workbook(reportSheets(liveData(data), {title: 'Visitas de Campo', lines: ['Todos los registros', scopeLine(data.status)], ...opts, all: liveData(opts.all || data), gone: goneVisits}));
}
export function geojsonExport(data) {
  const {findings, photos} = liveData(data), gone = data.goneVisits || new Set();
  const feat = (loc, props) => ({type: 'Feature', geometry: {type: 'Point', coordinates: [loc.lon, loc.lat]}, properties: props});
  return new Blob([JSON.stringify({type: 'FeatureCollection', features: [
    ...findings.filter(f => f.gps?.source === 'device').map(f => feat(f.gps, {tipo: 'hallazgo', origen: origin(gone.has(f.visitId) ? {...f, visitId: null} : f), id: f.id, fecha: f.observedAt, categoria: category(f.category).label, productor: pname(f), suerte: lotNum(f.lotKey), estado: f.status, precision_m: f.gps.accuracy})),
    ...photos.filter(p => p.location && p.location.source !== 'none' && Number.isFinite(p.location.lat)).map(p => feat(p.location, {tipo: 'foto', id: p.id, fecha: p.takenAt || p.addedAt, productor: pname(p), suerte: lotNum(p.lotKey), origen_ubicacion: p.location.source, aproximada: !!p.location.approximate, precision_m: p.location.accuracy ?? null, sha256: p.sha256})),
  ]}, null, 1)], {type: 'application/geo+json'});
}
