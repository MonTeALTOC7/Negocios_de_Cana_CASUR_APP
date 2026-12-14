/* Informes de Visitas (vista previa HTML imprimible = PDF del navegador) y exportaciones (Excel, GeoJSON).
   Norma editorial CASUR (docs/ESTANDAR_EDITORIAL_INFORMES.md): encabezado uniforme, fechas dd-MMM-aaaa, mapas
   vectoriales sobre fondo claro, sin textos metodológicos, versiones internas, campos vacíos ni valores inventados. */
import {esc, fdate, ftime, fnum, blobUrl} from './ui.js';
import {category, filledDetails, KIND, requestType, stateOf, isFinal} from './catalog.js';
import * as R from './rules.js';
import {agroCard, ageLabel} from './agro.js';
import {locationLabel, backupStateOf} from './photos.js';
import {placeText} from './labels.js';
import {workbook} from './xlsx.js';
import {civilDate} from './dates.js';
import {snapshotRecords, snapshotRecordOf} from './snapshot.js';
import * as E from './report-engine.js';
import {docType, docStatus, DOC_MODES} from './documents.js';
/* Opciones de impresión vigentes (color/gris, orden de la cronología, fotos y mapa): las fija renderReport. */
let O = E.DEFAULT_OPTIONS;
export function renderReport(build, data, opts) { const prev = O; O = E.normalizeOptions(opts); try { return build(data); } finally { O = prev; } }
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
  const sorted = [...list].sort((a, b) => (a.takenAt || a.addedAt).localeCompare(b.takenAt || b.addedAt));
  return `<div class="vc-report__photos">${sorted.map((p, i) => `<figure><img src="${blobUrl(p.blob || p.thumb)}" alt="Evidencia ${i + 1}"><figcaption><strong>${i + 1}</strong> · ${[fdate(p.takenAt || p.addedAt) + ' ' + ftime(p.takenAt || p.addedAt), placeText(p.location).text, extra(p), p.caption].filter(Boolean).map(esc).join(' · ')}</figcaption></figure>`).join('')}</div>`;
}

/** Informe de visita (vista previa e impresión). data: {visit, findings, followups, photos, features}. */
export function visitReportHtml({visit, findings, followups, photos, features = []}) {
  const recs = snapshotRecords(visit.masterSnapshot), visited = visit.scope === 'finca' ? recs : recs.filter(r => visit.lotKeys.includes(r.key));
  const used = new Set([...visited.map(r => r.key), ...findings.map(f => f.lotKey).filter(Boolean)]);
  const lots = recs.filter(r => used.has(r.key));
  const hl = new Set(lots.map(r => r.identity.lotCode)), labels = new Map(lots.map(r => [r.identity.lotCode, r.identity.lot]));
  const fusBy = k => followups.filter(f => f.kind === k && !f.removedFromVisit);
  const row = (...c) => `<tr>${c.map(v => `<td>${v}</td>`).join('')}</tr>`;
  const lotTable = lots.length ? `<h2>Suertes visitadas</h2><table><thead><tr><th>Suerte</th><th>Área</th><th>Variedad</th><th>Edad</th><th>Riego</th><th>Estado</th></tr></thead><tbody>
    ${lots.map(r => { const c = agroCard(r, visit.startedAt); return row(esc(r.identity.lot), c.area !== null ? fnum(c.area) + ' ha' : '—', esc(c.variety || '—'), c.age !== null ? ageLabel(c.age) : '—', esc(c.irrigation || '—'), esc(c.state || '—')); }).join('')}</tbody></table>` : '';
  const general = Object.entries(visit.general || {}).filter(([k, v]) => v && k !== 'notes');
  return `<article class="${E.docClass(O)}">${header('Informe de visita formal', [`${visit.producer?.name || 'Sin productor'} · Hacienda ${visit.producer?.code || '—'}`, [visit.producer?.zone, `${fdate(visit.startedAt)} ${ftime(visit.startedAt)}`, visit.author?.name ? `Técnico: ${visit.author.name}` : ''].filter(Boolean).join(' · ')])}
    ${O.map && features.length ? E.farmMapSvg(features, {highlight: hl, labels, points: mapPoints({findings, photos})}) : ''}
    ${lotTable}
    ${visit.general?.notes ? `<h2>Observación general</h2><p>${esc(visit.general.notes)}</p>` : ''}
    ${general.length ? `<p>${general.map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ')}</p>` : ''}
    ${findings.length ? `<h2>Hallazgos</h2>${[...findings].sort((a, b) => a.observedAt.localeCompare(b.observedAt)).map(f => {
      const ph = photos.filter(p => p.findingId === f.id && (p.thumb || p.blob)), det = filledDetails(f.category, f.details);
      const linked = followups.filter(x => x.findingId === f.id && !x.removedFromVisit);
      return `<section class="vc-report__finding"><p><strong>${esc(category(f.category).label)}</strong> · ${f.lotKey ? 'Suerte ' + esc(lotNum(f.lotKey)) : 'Finca completa'} · ${fdate(f.observedAt)}${f.severity?.source === 'tecnico' ? ' · Severidad ' + esc(f.severity.value) : ''} · Estado: ${esc(stateOf('hallazgo', f.status))}</p>
        ${f.observation ? `<p>${esc(f.observation)}</p>` : ''}${det.length ? `<p>${det.map(d => `${esc(d.label)}: <strong>${esc(d.value)}</strong>`).join(' · ')}</p>` : ''}
        ${linked.map(x => `<p class="vc-report__rec"><strong>${esc(KIND[x.kind].label)}:</strong> ${esc(x.text || '—')} <em>(${esc(stateOf(x.kind, x.state))})</em></p>`).join('')}
        ${photoGrid(ph)}</section>`;
    }).join('')}` : ''}
    ${(() => { const own = photos.filter(p => !p.findingId && !p.followupId && (p.thumb || p.blob)); return own.length && O.photos ? `<h2>Evidencias de la visita</h2>${photoGrid(own)}` : ''; })()}
    ${(() => { const fu = photos.filter(p => p.followupId && (p.thumb || p.blob)); if (!fu.length || !O.photos) return ''; const byId = new Map(followups.map(x => [x.id, x]));
      return `<h2>Evidencias del seguimiento</h2>${photoGrid(fu, p => byId.get(p.followupId) ? `${KIND[byId.get(p.followupId).kind].label}: ${byId.get(p.followupId).text}` : '')}`; })()}
    ${['recomendacion', 'solicitud', 'compromiso'].map(k => { const list = fusBy(k); if (!list.length) return '';
      return `<h2>${KIND[k].plural}</h2><table><thead><tr><th>Detalle</th><th>Suerte</th><th>Responsable</th><th>Seguimiento / fecha</th><th>Estado</th></tr></thead><tbody>${list.map(f => row(esc([f.category ? requestType(f.category).label : '', f.text, f.quantity ? `${f.quantity} ${f.unit || ''}` : ''].filter(Boolean).join(' · ')), esc(lotNum(f.lotKey) || '—'), esc(f.responsible || '—'), dueCell(f), st(f))).join('')}</tbody></table>`; }).join('')}
    <h2>Cronología</h2>${E.chronologyTable(E.visitEvents({visit, findings: findings.map(f => ({...f, categoryLabel: category(f.category).label, lotLabel: f.lotKey ? 'Suerte ' + lotNum(f.lotKey) : 'Finca completa'})), followups, photos, kindLabel: k => KIND[k]?.label || k, stateLabel: (k, x) => stateOf(k, x)}), {order: O.chrono})}
    ${footer()}</article>`;
}

const row = (...c) => `<tr>${c.map(v => `<td>${v}</td>`).join('')}</tr>`;
const origin = x => x.visitId ? 'Visita formal' : 'Hallazgo de campo';
const pname = x => x.producer?.name || x.producerName || 'Sin identificar';
function findingBlock(f, followups, photos) {
  const ph = photos.filter(p => p.findingId === f.id && (p.thumb || p.blob)), det = filledDetails(f.category, f.details), linked = followups.filter(x => x.findingId === f.id && !x.removedFromVisit);
  return `<section class="vc-report__finding"><p><strong>${esc(category(f.category).label)}</strong> · ${esc(pname(f))} · ${f.lotKey ? 'Suerte ' + esc(lotNum(f.lotKey)) : 'Finca completa'} · ${fdate(f.observedAt)} · ${origin(f)}${f.severity?.source === 'tecnico' ? ' · Severidad ' + esc(f.severity.value) : ''} · Estado: ${esc(stateOf('hallazgo', f.status))}</p>
    ${f.observation ? `<p>${esc(f.observation)}</p>` : ''}${f.diagnosis ? `<p><strong>Diagnóstico o hipótesis:</strong> ${esc(f.diagnosis)}</p>` : ''}${det.length ? `<p>${det.map(d => `${esc(d.label)}: <strong>${esc(d.value)}</strong>`).join(' · ')}</p>` : ''}
    ${linked.map(x => `<p class="vc-report__rec"><strong>${esc(KIND[x.kind].label)}:</strong> ${esc(x.text || '—')} <em>(${esc(stateOf(x.kind, x.state))})</em></p>`).join('')}
    ${photoGrid(ph)}</section>`;
}

/** Hallazgo individual (de visita o de campo) con su seguimiento y evidencias antes/después. */
export function findingReportHtml({finding: f, visit = null, followups, photos, followPhotos = [], features = []}) {
  const rec = f.record || snapshotRecordOf(visit?.masterSnapshot, f.lotKey), c = rec ? agroCard(rec, f.observedAt) : null;
  return `<article class="${E.docClass(O)}">${header(`${f.visitId ? 'Hallazgo de visita formal' : 'Hallazgo de campo'} · ${category(f.category).label}`, [`${pname(f)}${f.producer?.code ? ' · Hacienda ' + f.producer.code : ''}`, [f.lotKey ? `Suerte ${lotNum(f.lotKey)}${rec ? ' · código ' + rec.identity.lotCode : ''}` : 'Finca completa', `${fdate(f.observedAt)} ${ftime(f.observedAt)}`, f.author ? `Técnico: ${f.author}` : ''].filter(Boolean).join(' · ')])}
    ${O.map && features.length && rec ? E.farmMapSvg(features, {highlight: new Set([rec.identity.lotCode]), labels: new Map([[rec.identity.lotCode, rec.identity.lot]]), points: mapPoints({findings: [f], photos: [...photos, ...followPhotos]})}) : ''}
    ${c ? `<p>${esc([c.variety ? 'Variedad ' + c.variety : '', c.age !== null ? 'Edad ' + ageLabel(c.age) : '', c.area !== null ? fnum(c.area) + ' ha' : '', c.irrigation, f.phenology?.corrected || c.phenology?.stage ? `${f.phenology?.corrected || c.phenology.stage} (${f.phenology?.corrected ? 'corregida en campo' : 'probable por edad'})` : ''].filter(Boolean).join(' · '))}</p>` : ''}
    <h2>1 · Observado</h2>${findingBlock(f, followups, photos)}
    <h2>2 · Recomendación, solicitudes y compromisos</h2>${followups.length ? `<table><thead><tr><th>Tipo</th><th>Detalle</th><th>Responsable</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${followups.map(x => row(esc(KIND[x.kind].label), esc(x.text || '—'), esc(x.responsible || '—'), dueCell(x), st(x))).join('')}</tbody></table>` : '<p>Sin recomendaciones registradas.</p>'}
    <h2>3 · Cronología</h2>${E.chronologyTable(R.chronology(f, {followups, photos: [...photos, ...followPhotos]}), {order: O.chrono, empty: '<p>Sin eventos registrados.</p>'})}
    ${followPhotos.length && O.photos ? `<h2>Evidencias del seguimiento (después)</h2>${photoGrid(followPhotos)}` : ''}
    ${footer()}</article>`;
}

/** Expediente técnico del productor: visitas formales y registros independientes. */
export function producerReportHtml({farm, records, visits, findings, followups, photos = [], features = []}) {
  const byCat = Object.entries(findings.reduce((a, f) => (a[f.category] = (a[f.category] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
  const lastAt = key => [...visits.filter(v => v.scope === 'finca' || v.lotKeys.includes(key)).map(v => v.startedAt), ...findings.filter(f => f.lotKey === key).map(f => f.observedAt)].sort().pop();
  const field = findings.filter(f => !f.visitId);
  return `<article class="${E.docClass(O)}">${header('Expediente técnico del productor', [`${farm.name} · Hacienda ${farm.code}`, `${farm.zone || ''} · ${visits.length} visitas formales · ${field.length} hallazgos de campo · ${photos.length} evidencias`])}
    ${O.map && features.length ? E.farmMapSvg(features, {highlight: new Set([...findings.map(f => f.record?.identity?.lotCode), ...photos.map(p => p.record?.identity?.lotCode)].filter(Boolean)), labels: new Map(records.map(r => [r.identity.lotCode, r.identity.lot])), points: mapPoints({findings, photos})}) : ''}
    <h2>Suertes</h2><table><thead><tr><th>Suerte</th><th>Código</th><th>Área</th><th>Variedad</th><th>Edad</th><th>Riego</th><th>Último registro</th><th>Sin cierre</th></tr></thead><tbody>
      ${records.map(r => { const c = agroCard(r, new Date().toISOString()), lv = lastAt(r.key), open = findings.filter(f => f.lotKey === r.key && !isFinal('hallazgo', f.status)).length;
        return row(esc(r.identity.lot), esc(r.identity.lotCode), c.area !== null ? fnum(c.area) + ' ha' : '—', esc(c.variety || '—'), c.age !== null ? ageLabel(c.age) : '—', esc(c.irrigation || '—'), lv ? fdate(lv) : '—', open || '—'); }).join('')}</tbody></table>
    ${byCat.length ? `<h2>Problemas registrados</h2><table><thead><tr><th>Categoría</th><th>Hallazgos</th><th>Suertes</th></tr></thead><tbody>${byCat.map(([c, n]) => row(esc(category(c).label), n, esc([...new Set(findings.filter(f => f.category === c).map(f => lotNum(f.lotKey) || 'Finca'))].join(', ')))).join('')}</tbody></table>` : ''}
    ${findings.length ? `<h2>Hallazgos</h2>${[...findings].sort((a, b) => b.observedAt.localeCompare(a.observedAt)).map(f => findingBlock(f, followups, photos)).join('')}` : ''}
    ${followups.length ? `<h2>Recomendaciones, solicitudes y compromisos</h2><table><thead><tr><th>Tipo</th><th>Detalle</th><th>Origen</th><th>Emitido</th><th>Seguimiento / fecha</th><th>Estado</th></tr></thead><tbody>${followups.map(f => row(KIND[f.kind].label, esc(f.text || '—'), f.visitId ? 'Visita formal' : 'Campo', fdate(f.createdAt), dueCell(f), st(f))).join('')}</tbody></table>` : ''}
    ${visits.length ? `<h2>Visitas formales</h2><table><thead><tr><th>Fecha</th><th>Suertes</th><th>Hallazgos</th><th>Técnico</th></tr></thead><tbody>${visits.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).map(v => row(fdate(v.startedAt), esc(v.scope === 'finca' ? 'Finca completa' : v.lotKeys.map(lotNum).join(', ') || '—'), findings.filter(f => f.visitId === v.id).length, esc(v.author?.name || '—'))).join('')}</tbody></table>` : ''}
    ${(() => { const ev = [...visits.map(v => ({at: v.startedAt, label: 'Visita de campo', text: v.scope === 'finca' ? 'Finca completa' : v.lotKeys.map(k => 'Suerte ' + lotNum(k)).join(', '), by: v.author?.name || ''})),
      ...findings.map(f => ({at: f.observedAt, label: 'Hallazgo · ' + category(f.category).label, text: f.lotKey ? 'Suerte ' + lotNum(f.lotKey) : 'Finca completa', by: f.author || ''})),
      ...followups.map(x => ({at: x.attendedAt || x.createdAt, label: KIND[x.kind]?.label || 'Registro', text: x.text || '', note: stateOf(x.kind, x.state)}))];
      return ev.length ? `<h2>Cronología</h2>${E.chronologyTable(ev, {order: O.chrono})}` : ''; })()}
    ${footer()}</article>`;
}

/** Gestión de un período: visitas formales, hallazgos de campo, evidencias y seguimiento; opcionalmente por técnico. */
export function periodReportHtml({from, to, visits, findings, followups, photos = [], byTechnician = false}) {
  const field = findings.filter(f => !f.visitId), producers = new Set([...visits.map(v => v.producer.code), ...findings.map(f => f.producer?.code), ...photos.map(p => p.producer?.code)].filter(Boolean));
  const byCat = Object.entries(findings.reduce((a, f) => (a[f.category] = (a[f.category] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
  const pend = [...followups, ...findings].filter(R.isRealPending);
  const tech = () => { const m = new Map(), add = (who, k) => { const key = who || 'Sin técnico indicado'; const o = m.get(key) || {visitas: 0, campo: 0, visita: 0, seguimientos: 0}; o[k]++; m.set(key, o); };
    visits.forEach(v => add(v.author?.name, 'visitas')); findings.forEach(f => add(f.author, f.visitId ? 'visita' : 'campo'));
    followups.forEach(f => (f.history || []).slice(1).filter(h => civilDate(h.at) >= from && civilDate(h.at) <= to).forEach(h => add(h.by, 'seguimientos')));
    return `<h2>Gestión por técnico</h2><table><thead><tr><th>Técnico</th><th>Visitas formales</th><th>Hallazgos en visitas</th><th>Hallazgos de campo</th><th>Seguimientos registrados</th></tr></thead><tbody>${[...m].map(([k, o]) => row(esc(k), o.visitas, o.visita, o.campo, o.seguimientos)).join('')}</tbody></table>`; };
  return `<article class="${E.docClass(O)}">${header(byTechnician ? 'Gestión por técnico' : 'Gestión del período', [`Del ${fdate(from)} al ${fdate(to)}`, `${visits.length} visitas formales · ${field.length} hallazgos de campo · ${photos.length} evidencias · ${producers.size} productores atendidos`])}
    ${(() => { const K = R.indicators({visits, findings, followups, photos}, {from, to}); const cell = (l, v) => `<div><dt>${l}</dt><dd>${v}</dd></div>`;
      return `<h2>Indicadores del período</h2><dl class="vc-report__kpis">${cell('Visitas de campo', K.fieldVisits)}${cell('Atenciones por otros medios', K.attentionsOther)}${cell('Atenciones en campo', K.attentionsField)}${cell('Productores', K.producers)}${cell('Suertes', K.lots)}${cell('Hallazgos', K.findings)}${cell('Evidencias', K.evidences)}${cell('Recomendaciones emitidas', K.recommendations)}${cell('Solicitudes recibidas', K.requestsReceived)}${cell('Solicitudes gestionadas', K.requestsManaged)}${cell('Reservas documentadas', K.reservations)}${cell('Seguimientos programados', K.followupsScheduled)}${cell('Seguimientos realizados', K.followupsDone)}${cell('Compromisos y seguimientos vigentes', K.realPending)}</dl>
        <p class="vc-report__note">Cada registro se cuenta una sola vez en su tipo: una atención por teléfono no es una visita de campo y una solicitud asociada a una atención sigue siendo una solicitud.</p>`; })()}
    ${byTechnician ? tech() : ''}
    ${byCat.length ? `<h2>Hallazgos por categoría</h2><table><thead><tr><th>Categoría</th><th>En visitas formales</th><th>De campo</th></tr></thead><tbody>${byCat.map(([c]) => row(esc(category(c).label), findings.filter(f => f.category === c && f.visitId).length, findings.filter(f => f.category === c && !f.visitId).length)).join('')}</tbody></table>` : ''}
    ${visits.length ? `<h2>Visitas formales</h2><table><thead><tr><th>Fecha</th><th>Productor</th><th>Suertes</th><th>Hallazgos</th><th>Técnico</th></tr></thead><tbody>${visits.sort((a, b) => a.startedAt.localeCompare(b.startedAt)).map(v => row(fdate(v.startedAt), esc(v.producer.name), esc(v.scope === 'finca' ? 'Finca completa' : v.lotKeys.map(lotNum).join(', ')), findings.filter(f => f.visitId === v.id).length, esc(v.author?.name || '—'))).join('')}</tbody></table>` : ''}
    ${field.length ? `<h2>Hallazgos de campo (sin visita formal)</h2><table><thead><tr><th>Fecha</th><th>Productor</th><th>Suerte</th><th>Categoría</th><th>Estado</th><th>Técnico</th></tr></thead><tbody>${field.sort((a, b) => a.observedAt.localeCompare(b.observedAt)).map(f => row(fdate(f.observedAt), esc(pname(f)), esc(lotNum(f.lotKey) || 'Finca'), esc(category(f.category).label), esc(stateOf('hallazgo', f.status)), esc(f.author || '—'))).join('')}</tbody></table>` : ''}
    ${pend.length ? `<h2>Seguimientos programados y compromisos</h2><table><thead><tr><th>Tipo</th><th>Productor</th><th>Detalle</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>${pend.map(f => row(f.kind ? KIND[f.kind].label : 'Hallazgo', esc(pname(f)), esc(f.text || (f.kind ? '—' : category(f.category).label)), dueCell(f), f.kind ? st(f) : esc(isOverdue(f) ? 'Vencido' : stateOf('hallazgo', f.status)))).join('')}</tbody></table>` : ''}
    ${footer()}</article>`;
}
/** Agenda: SOLO compromisos explícitos y seguimientos activados por el usuario. Modos: todos, vencidos, del período
    (con los vencidos anteriores al período aparte, nunca ocultos) y sin fecha programada. Ningún modo crea pendientes. */
export function pendingReportHtml({followups, findings, visits = [], mode = 'todos', from = '', to = ''}) {
  const all = R.agenda({followups, findings, visits}), byId = new Map(findings.map(f => [f.id, f]));
  const sel = R.agendaSelect(all, {mode, from, to: to || '9999-12-31'});
  const table = items => `<table><thead><tr><th>Fecha</th><th>Tipo</th><th>Productor</th><th>Suerte</th><th>Detalle</th><th>Hallazgo</th><th>Motivo</th><th>Responsable</th><th>Estado</th></tr></thead><tbody>${items.map(({record: f, type, due, overdue, plan}) => row(due ? fdate(due) : 'Sin fecha', type === 'seguimiento' ? KIND[f.kind].label : type === 'hallazgo' ? 'Hallazgo' : 'Visita', esc(pname(f)), esc(R.scopeLabel(f, lotNum)), esc(f.text || (type === 'hallazgo' ? category(f.category).label : '—')), esc(byId.get(f.findingId) ? category(byId.get(f.findingId).category).label : '—'), esc(plan?.reason || (f.kind === 'compromiso' ? 'Compromiso' : '—')), esc(plan?.responsible || f.responsible || '—'), overdue ? 'Vencido' : due ? 'Programado' : 'Sin fecha')).join('')}</tbody></table>`;
  const scope = sel.mode === 'periodo' ? `${R.AGENDA_MODES.periodo}: del ${fdate(from)} al ${fdate(to)}` : R.AGENDA_MODES[sel.mode];
  return `<article class="${E.docClass(O)}" data-agenda-mode="${sel.mode}">${header('Agenda de seguimiento', [scope, `${sel.main.length} en la selección · ${all.length} pendientes reales en total · ${all.filter(a => a.overdue).length} vencidos`, 'Incluye solo compromisos acordados y seguimientos activados por el técnico'])}
    ${sel.main.length ? table(sel.main) : `<p>${sel.mode === 'todos' ? 'Nada programado: los registros no generan pendientes por sí solos.' : 'Sin pendientes en esta selección.'}</p>`}
    ${sel.priorOverdue.length ? `<h2 data-prior-overdue>Vencidos con fecha anterior al período (${sel.priorOverdue.length})</h2>${table(sel.priorOverdue)}` : ''}
    ${footer()}</article>`;
}
/** Evidencias fotográficas de un período, por productor y origen. */
export function evidenceReportHtml({from, to, photos, applied = []}) {
  const groups = Object.entries(photos.reduce((a, p) => { const k = p.producer?.name || 'Sin identificar'; (a[k] ??= []).push(p); return a; }, {})).sort((a, b) => a[0].localeCompare(b[0]));
  const kind = p => p.followupId ? 'Seguimiento' : p.findingId ? 'Hallazgo' : p.visitId ? 'Visita formal' : 'Evidencia rápida';
  return `<article class="${E.docClass(O)}">${header('Evidencias fotográficas', [`Del ${fdate(from)} al ${fdate(to)}`, applied.length ? 'Filtros: ' + applied.join(' · ') : '', `${photos.length} fotografías originales`])}
    ${groups.map(([name, list]) => `<h2>${esc(name)}</h2>${photoGrid(list, p => [kind(p), p.lotKey ? 'Suerte ' + lotNum(p.lotKey) : ''].filter(Boolean).join(' · '))}`).join('') || '<p>Sin fotografías en el período.</p>'}
    ${footer()}</article>`;
}

/* ---------- Productos documentales individuales (desde la ficha de cada registro) ---------- */
const kv = pairs => `<dl class="vc-report__kv">${pairs.filter(([, v]) => v !== '' && v != null).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const photoOrigin = p => p.followupId ? 'Seguimiento' : p.findingId ? 'Hallazgo' : p.visitId ? 'Visita formal' : 'Evidencia rápida';
/** Evidencia de campo: la foto etiquetada (regenerada desde el original) con su ficha; el original no se modifica. */
export function evidencePhotoReportHtml({photo: p, labeled = null, finding = null, visit = null, followup = null}) {
  const img = labeled || p.blob || p.thumb, at = p.takenAt || p.addedAt;
  return `<article class="${E.docClass(O)}" data-doc="evidencia">${header('Evidencia de campo', [`${pname(p)}${p.producer?.code ? ' · Hacienda ' + p.producer.code : ''}${p.lotKey ? ' · Suerte ' + lotNum(p.lotKey) : ''}`, `${fdate(at)} ${ftime(at)} · ${photoOrigin(p)}`])}
    ${img ? `<figure class="vc-report__evidence"><img src="${blobUrl(img)}" alt="Evidencia de campo"></figure>` : '<p>Original no disponible en este teléfono.</p>'}
    <h2>Datos de la evidencia</h2>${kv([['Fecha y hora', `${fdate(at)} ${ftime(at)}`], ['Productor', esc(pname(p))], ['Hacienda', esc(p.producer?.code || '')], ['Suerte', p.lotKey ? esc(lotNum(p.lotKey)) : 'Finca completa'],
      ['Ubicación', esc(placeText(p.location).text)], ['Origen', photoOrigin(p)], ['Hallazgo', finding ? esc(category(finding.category).label) : ''], ['Visita', visit ? fdate(visit.startedAt) : ''],
      ['Seguimiento', followup ? esc(`${KIND[followup.kind].label}: ${followup.text || ''}`) : ''], ['Comentario', esc(p.caption || '')], ['SHA-256 del original', p.sha256 ? `<code>${esc(p.sha256)}</code>` : '']])}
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
    <h2>Cronología</h2>${E.chronologyTable((a.history || []).map(h => ({at: h.at, label: stateOf('atencion', h.state), text: h.note || '', by: h.by || ''})), {order: O.chrono, empty: '<p>Sin eventos registrados.</p>'})}
    ${footer()}</article>`;
}
function docsTable(documents) {
  if (!documents.length) return '';
  return `<h2>Referencias documentales</h2><table><thead><tr><th>Documento</th><th>Tipo</th><th>Fecha</th><th>Vinculado a</th><th>Almacenamiento</th><th>SHA-256 (original)</th></tr></thead><tbody>${documents.map(d => { const s = docStatus(d);
    return row(esc(d.title), esc(docType(d.docType).label), fdate(d.createdAt), esc(d.reservationLabel || 'Registro completo'), esc([DOC_MODES[d.mode] || d.mode, ...s.labels, s.syncLabel].join(' · ')), `<code>${esc(String(d.originalSha256 || '').slice(0, 16))}…</code>`); }).join('')}</tbody></table>`;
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
      <h2>Solicitado, reservado, entregado y saldos</h2><table><thead><tr><th>Concepto</th><th>Solicitado</th><th>Reservado</th><th>Entregado</th><th>Por reservar</th><th>Por entregar de reservas</th><th>Saldo de la solicitud</th></tr></thead><tbody>${supply.map(t => row(esc(t.name), q(t.requested, t.unit), q(t.reserved, t.unit), q(t.delivered, t.unit), q(t.toReserve, t.unit), q(t.toDeliver, t.unit), q(t.balance, t.unit))).join('')}</tbody></table>
      <p class="vc-report__note">Las reservas anuladas no suman en lo reservado. La entrega no implica ejecución agronómica: esa se registra en la recomendación o en el hallazgo.</p>` : ''}
    ${docsTable(documents)}
    ${photos.length && O.photos ? `<h2>Evidencias</h2>${photoGrid(photos)}` : ''}
    <h2>Cronología</h2>${E.chronologyTable(events, {order: O.chrono, empty: '<p>Sin eventos registrados.</p>'})}
    ${footer()}</article>`;
}

/* ---------- Exportaciones ---------- */
export function excelExport({visits, findings, followups, photos}) {
  return workbook([
    {name: 'Visitas formales', rows: [['Fecha', 'Hora', 'Código', 'Productor', 'Zona', 'Alcance', 'Suertes', 'Técnico', 'Estado', 'Generación del Maestro', 'ID'],
      ...visits.map(v => [fdate(v.startedAt), ftime(v.startedAt), v.producer?.code, v.producer?.name, v.producer?.zone, v.scope === 'finca' ? 'Finca completa' : 'Suertes', (v.lotKeys || []).map(lotNum).join(', '), v.author?.name, v.status, v.masterSnapshot?.dataVersion, v.id])]},
    {name: 'Hallazgos', rows: [['Fecha', 'Origen', 'Código', 'Productor', 'Suerte', 'Código de suerte', 'Categoría', 'Observación', 'Diagnóstico o hipótesis', 'Detalles', 'Severidad evaluada', 'Etapa probable', 'Etapa corregida', 'Estado', 'Técnico', 'Latitud', 'Longitud', 'Precisión (m)', 'Visita', 'ID'],
      ...findings.map(f => [fdate(f.observedAt), origin(f), f.producer?.code ?? '', pname(f), lotNum(f.lotKey) || 'Finca', f.record?.identity?.lotCode ?? '', category(f.category).label, f.observation, f.diagnosis || '', filledDetails(f.category, f.details).map(d => `${d.label}: ${d.value}`).join(' · '), f.severity?.source === 'tecnico' ? f.severity.value : '', f.phenology?.computed, f.phenology?.corrected, stateOf('hallazgo', f.status), f.author || '', f.gps?.source === 'device' ? f.gps.lat : '', f.gps?.source === 'device' ? f.gps.lon : '', f.gps?.source === 'device' ? f.gps.accuracy : '', f.visitId || '', f.id])]},
    {name: 'Seguimiento', rows: [['Tipo', 'Emitido', 'Origen', 'Código', 'Productor', 'Suerte', 'Detalle', 'Producto o servicio', 'Cantidad', 'Unidad', 'Área (ha)', 'Prioridad', 'Responsable', 'Fecha del compromiso', 'Fecha requerida por el productor', 'Seguimiento programado', 'Seguimiento realizado', 'Estado', 'Vencido', 'Medio', 'Hallazgo', 'Visita', 'ID'],
      ...followups.map(f => [KIND[f.kind].label, fdate(f.createdAt), f.visitId ? 'Visita formal' : 'Campo', f.producerCode, pname(f), lotNum(f.lotKey), f.text, [f.category ? requestType(f.category).label : '', f.product].filter(Boolean).join(' · '), f.quantity ?? '', f.unit, f.area ?? '', f.priority, f.responsible, f.kind === 'compromiso' && f.dueDate ? fdate(f.dueDate) : '', R.requiredDateOf(f) ? fdate(R.requiredDateOf(f)) : '', R.plannedFollowup(f) ? (R.plannedFollowup(f).dueDate ? fdate(R.plannedFollowup(f).dueDate) : 'Sí') : '', f.followup?.doneAt ? fdate(f.followup.doneAt) : '', stateOf(f.kind, f.state), isOverdue(f) ? 'Sí' : '', f.medium || '', f.findingId || '', f.visitId || '', f.id])]},
    {name: 'Fotos', rows: [['Fecha', 'Origen', 'Código', 'Productor', 'Suerte', 'Comentario', 'Ubicación', 'Latitud', 'Longitud', 'Visita', 'Hallazgo', 'Seguimiento', 'Respaldo', 'SHA-256', 'ID'],
      ...photos.map(p => [fdate(p.takenAt || p.addedAt), p.followupId ? 'Seguimiento' : p.findingId ? 'Hallazgo' : p.visitId ? 'Visita formal' : 'Evidencia rápida', p.producer?.code ?? '', pname(p), lotNum(p.lotKey), p.caption, locationLabel(p.location), p.location?.lat ?? '', p.location?.lon ?? '', p.visitId || '', p.findingId || '', p.followupId || '', backupStateOf(p), p.sha256, p.id])]},
  ]);
}
export function geojsonExport({findings, photos}) {
  const feat = (loc, props) => ({type: 'Feature', geometry: {type: 'Point', coordinates: [loc.lon, loc.lat]}, properties: props});
  return new Blob([JSON.stringify({type: 'FeatureCollection', features: [
    ...findings.filter(f => f.gps?.source === 'device').map(f => feat(f.gps, {tipo: 'hallazgo', origen: origin(f), id: f.id, fecha: f.observedAt, categoria: category(f.category).label, productor: pname(f), suerte: lotNum(f.lotKey), estado: f.status, precision_m: f.gps.accuracy})),
    ...photos.filter(p => p.location && p.location.source !== 'none' && Number.isFinite(p.location.lat)).map(p => feat(p.location, {tipo: 'foto', id: p.id, fecha: p.takenAt || p.addedAt, productor: pname(p), suerte: lotNum(p.lotKey), origen_ubicacion: p.location.source, aproximada: !!p.location.approximate, precision_m: p.location.accuracy ?? null, sha256: p.sha256})),
  ]}, null, 1)], {type: 'application/geo+json'});
}
