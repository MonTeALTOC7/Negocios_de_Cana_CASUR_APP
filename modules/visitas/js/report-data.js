/* Contenido de un informe (UX05 F5): una sola selección de registros para la pantalla, el PDF y el Excel. Cada registro
   aparece una vez, por su identificador. Puro: no lee el almacenamiento ni el DOM; tests/visitas-f5.test.mjs lo comprueba. */
import * as R from './rules.js';
import * as D from './dossier-metrics.js';
import {civilDate} from './dates.js';
import {category, filledDetails, KIND, requestType, stateOf, conditionLabel} from './catalog.js';
import {locationLabel, backupStateOf} from './photos.js';
import {originalSha} from './photo-file.js';
import {day, moment, styled} from './xlsx.js';

export const lotNum = k => k ? String(k).split('|')[1] : '';
const codeOf = r => r.producer?.code ?? r.producerCode ?? '', nameOf = r => r.producer?.name || r.producerName || 'Sin identificar', zoneOf = r => r.producer?.zone || '';
export const attendedOf = f => f.attendedAt || f.createdAt;

/** Períodos del Centro de informes. La zafra usa las fechas que define la persona: aquí no se supone ninguna. */
export const REPORT_PERIODS = [['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes'], ['zafra', 'Zafra actual'], ['historico', 'Histórico'], ['rango', 'Rango']];
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
export function validSeason(s) { return !!s && isDay(s.from) && isDay(s.to) && s.from <= s.to; }
/** Fechas de un período. `first`: primer día con registros (histórico). null: la zafra no está definida. */
export function periodDates(kind, {today = R.today(), season = null, first = ''} = {}) {
  if (kind === 'hoy') return {from: today, to: today};
  if (kind === 'semana') { const d = new Date(today + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return {from: d.toISOString().slice(0, 10), to: today}; }
  if (kind === 'mes') return {from: today.slice(0, 8) + '01', to: today};
  if (kind === 'zafra') return validSeason(season) ? {from: season.from, to: season.to} : null;
  if (kind === 'historico') return {from: first && first < today ? first : today, to: today};
  return null;
}
export const firstDay = ({visits = [], findings = [], followups = [], photos = []}) => [...visits.map(v => v.startedAt), ...findings.map(f => f.observedAt), ...followups.flatMap(f => [f.createdAt, f.attendedAt]), ...photos.map(p => p.takenAt || p.addedAt)].filter(Boolean).map(civilDate).filter(isDay).sort()[0] || '';
/** Qué botón corresponde a unas fechas. */
export const periodKind = (from, to, o = {}) => (REPORT_PERIODS.find(([k]) => { const d = periodDates(k, o); return d && d.from === from && d.to === to; }) || ['rango'])[0];

/** Registros que entran en el informe de un período: lo ocurrido en él y los pendientes vigentes al día de consulta. */
export function inPeriodOf({from = '', to = ''} = {}) { const a = from || '', b = to || '9999-12-31'; return iso => { const d = civilDate(iso || ''); return !!d && d >= a && d <= b; }; }
export function periodScope({visits = [], findings = [], followups = [], photos = []}, period) {
  const inP = inPeriodOf(period), live = l => l.filter(R.isLive);
  return {visits: live(visits).filter(v => inP(v.startedAt)), findings: live(findings).filter(f => inP(f.observedAt)), photos: live(photos).filter(p => inP(p.takenAt || p.addedAt)),
    followups: live(followups).filter(f => issuedIn(f, inP) || R.isRealPending(f) || (f.history || []).some(h => inP(h.at)) || (f.followup?.history || []).some(h => inP(h.at)))};
}
/** Emitido en el período: el mismo criterio de los indicadores (una atención cuenta el día en que se atendió). */
export const issuedIn = (f, inP) => inP(f.kind === 'atencion' ? attendedOf(f) : f.createdAt);
export const pendingOf = scope => [...scope.followups, ...scope.findings, ...scope.visits].filter(r => R.isLive(r) && R.isRealPending(r));

const lotsOf = r => R.scopeOf(r).lotKeys, latest = (a, b) => !a || String(b || '') > a ? String(b || '') : a;
/** Una fila por productor: visitas, hallazgos, recomendaciones, pendientes y última atención en el informe. */
export function producerRows(scope, all = scope, period = {}) {
  const inP = inPeriodOf(period), m = new Map(), at = r => { const k = String(codeOf(r)) || 'n:' + nameOf(r); if (!m.has(k)) m.set(k, {code: codeOf(r), name: nameOf(r), zone: zoneOf(r), lots: new Set(), visits: 0, findings: 0, attentions: 0, recommendations: 0, requests: 0, commitments: 0, photos: 0, pending: 0, overdue: 0, last: ''}); const o = m.get(k); if (!o.zone) o.zone = zoneOf(r); return o; };
  for (const v of scope.visits) { const o = at(v); o.visits++; (v.scope === 'finca' ? [] : v.lotKeys || []).forEach(k => o.lots.add(k)); o.last = latest(o.last, v.startedAt); }
  for (const f of scope.findings) { const o = at(f); o.findings++; lotsOf(f).forEach(k => o.lots.add(k)); o.last = latest(o.last, f.observedAt); }
  const KEY = {atencion: 'attentions', recomendacion: 'recommendations', solicitud: 'requests', compromiso: 'commitments'};
  for (const f of scope.followups) if (issuedIn(f, inP)) { const o = at(f); o[KEY[f.kind]]++; lotsOf(f).forEach(k => o.lots.add(k)); if (f.kind === 'atencion') o.last = latest(o.last, attendedOf(f)); }
  for (const p of scope.photos) { const o = at(p); o.photos++; if (p.lotKey) o.lots.add(p.lotKey); }
  for (const r of pendingOf(all)) { const o = at(r); o.pending++; if (R.isOverdue(r)) o.overdue++; }
  return [...m.values()].map(o => ({...o, lots: o.lots.size})).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
/** Una fila por suerte con registros en el informe. */
export function lotRows(scope, period = {}) {
  const inP = inPeriodOf(period), m = new Map(), at = (k, r) => { if (!m.has(k)) m.set(k, {key: k, code: codeOf(r), name: nameOf(r), lot: lotNum(k), visits: 0, findings: 0, followups: 0, photos: 0, last: ''}); return m.get(k); };
  const add = (keys, r, f, when) => keys.forEach(k => { const o = at(k, r); o[f]++; o.last = latest(o.last, when); });
  for (const v of scope.visits) add(v.scope === 'finca' ? [] : v.lotKeys || [], v, 'visits', v.startedAt);
  for (const f of scope.findings) add(lotsOf(f), f, 'findings', f.observedAt);
  for (const f of scope.followups) if (issuedIn(f, inP)) add(lotsOf(f), f, 'followups', attendedOf(f));
  for (const p of scope.photos) add(p.lotKey ? [p.lotKey] : [], p, 'photos', p.takenAt || p.addedAt);
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.lot.localeCompare(b.lot, 'es', {numeric: true}));
}

export const KPI_PERIOD = [['visits', 'Visitas de campo'], ['attentions', 'Atenciones'], ['findings', 'Hallazgos'], ['evidences', 'Evidencias'], ['recommendations', 'Recomendaciones emitidas'], ['executed', 'Recomendaciones ejecutadas'], ['verified', 'Recomendaciones verificadas'], ['requests', 'Solicitudes'], ['commitments', 'Compromisos acordados'], ['followupsScheduled', 'Seguimientos programados']];
export const KPI_NOW = [['overdue', 'Vencidos'], ['obligations', 'Compromisos y seguimientos vigentes'], ['openFindings', 'Hallazgos sin cierre']];

/**
 * Libro de Excel de un informe. `scope`: {visits, findings, followups, photos} ya seleccionados (los mismos de la pantalla) ·
 * `all`: alcance sin recortar por fecha, para los indicadores · `gone`: visitas en la papelera · `lines`: título y alcance.
 * Devuelve las hojas para xlsx.js.
 */
export function reportSheets(scope, {all = scope, period = {from: '', to: ''}, gone = new Set(), title = 'Visitas de Campo', lines = [], management = true, complete = true, findingsByVisit = null} = {}) {
  const live = o => Object.fromEntries(['visits', 'findings', 'followups', 'photos'].map(k => [k, (o[k] || []).filter(R.isLive)])); scope = live(scope); all = live(all);
  const inP = inPeriodOf(period), inVisit = r => !!r.visitId && !gone.has(r.visitId), yes = v => v ? 'Sí' : '', gps = f => f.gps?.source === 'device' ? f.gps : null, findingsBy = findingsByVisit || new Map();
  if (!findingsByVisit) for (const f of all.findings) if (f.visitId) findingsBy.set(f.visitId, (findingsBy.get(f.visitId) || 0) + 1);
  const visits = {name: 'Visitas de campo', rows: [['Fecha', 'Hora', 'Código', 'Productor', 'Zona', 'Alcance', 'Suertes', 'Técnico', 'Estado', 'Generación del Maestro', 'ID', 'Condición', 'Observación general', 'Hallazgos', 'Finalizada'],
    ...scope.visits.map(v => [day(v.startedAt), hour(v.startedAt), v.producer?.code, v.producer?.name, v.producer?.zone, v.scope === 'finca' ? 'Finca completa' : 'Suertes', (v.lotKeys || []).map(lotNum).join(', '), v.author?.name, v.status, v.masterSnapshot?.dataVersion, v.id, conditionLabel(v.condition), v.general?.notes, findingsBy.get(v.id) || 0, moment(v.closedAt)])]};
  const notes = {name: 'Observaciones', rows: [['Fecha', 'Código', 'Productor', 'Suerte', 'Condición', 'Observación', 'Técnico', 'Visita'],
    ...scope.visits.flatMap(v => (v.observationList || []).map(o => [day(o.at || v.startedAt), v.producer?.code, v.producer?.name, lotNum(o.lotKey) || 'General', conditionLabel(o.condition), o.text, o.by || v.author?.name, v.id]))]};
  const findings = {name: 'Hallazgos', rows: [['Fecha', 'Origen', 'Código', 'Productor', 'Suerte', 'Código de suerte', 'Categoría', 'Observación', 'Diagnóstico o hipótesis', 'Detalles', 'Severidad evaluada', 'Etapa probable', 'Etapa corregida', 'Estado', 'Técnico', 'Latitud', 'Longitud', 'Precisión (m)', 'Visita', 'ID', 'Todas las suertes', 'Seguimiento programado', 'Vencido'],
    ...scope.findings.map(f => [day(f.observedAt), inVisit(f) ? 'Visita de campo' : 'Hallazgo de campo', codeOf(f), nameOf(f), lotNum(f.lotKey) || 'Finca', f.record?.identity?.lotCode ?? '', category(f.category).label, f.observation, f.diagnosis || '', filledDetails(f.category, f.details).map(d => `${d.label}: ${d.value}`).join(' · '), f.severity?.source === 'tecnico' ? f.severity.value : '', f.phenology?.computed, f.phenology?.corrected, stateOf('hallazgo', f.status), typeof f.author === 'string' ? f.author : f.author?.name, gps(f)?.lat, gps(f)?.lon, gps(f)?.accuracy, f.visitId || '', f.id, lotsOf(f).map(lotNum).join(', '), day(R.dueOf(f)), yes(R.isOverdue(f))])]};
  const followups = {name: 'Seguimiento', rows: [['Tipo', 'Emitido', 'Origen', 'Código', 'Productor', 'Suerte', 'Detalle', 'Producto o servicio', 'Cantidad', 'Unidad', 'Área (ha)', 'Prioridad', 'Responsable', 'Fecha del compromiso', 'Fecha requerida por el productor', 'Seguimiento programado', 'Seguimiento realizado', 'Estado', 'Vencido', 'Medio', 'Hallazgo', 'Visita', 'ID', 'Emitido en el período', 'Todas las suertes', 'Atendido', 'Acuerdos'],
    ...scope.followups.map(f => [KIND[f.kind].label, day(f.createdAt), inVisit(f) ? 'Visita de campo' : 'Campo', f.producerCode, nameOf(f), lotNum(f.lotKey), f.text, [f.category ? requestType(f.category).label : '', f.product].filter(Boolean).join(' · '), number(f.quantity), f.unit, number(f.area), f.priority, f.responsible, f.kind === 'compromiso' ? day(f.dueDate) : '', day(R.requiredDateOf(f)), R.plannedFollowup(f) ? day(R.plannedFollowup(f).dueDate) || 'Sin fecha' : '', day(f.followup?.doneAt), stateOf(f.kind, f.state), yes(R.isOverdue(f)), f.medium || '', f.findingId || '', f.visitId || '', f.id, issuedIn(f, inP) ? 'Sí' : 'No', lotsOf(f).map(lotNum).join(', '), f.kind === 'atencion' ? day(attendedOf(f)) : '', f.agreements])]};
  const requests = scope.followups.filter(f => f.kind === 'solicitud'), head = f => [day(f.createdAt), codeOf(f), nameOf(f)];
  const items = {name: 'Conceptos solicitados', rows: [['Fecha', 'Código', 'Productor', 'Tipo', 'Concepto', 'Código SIAGRI', 'Origen', 'Cantidad', 'Unidad', 'Área (ha)', 'Notas', 'Estado', 'Solicitud'],
    ...requests.flatMap(f => R.itemsOf(f).map(i => [...head(f), i.type ? requestType(i.type).label : '', i.name, i.code, i.source === 'catalogo' ? 'Catálogo SIAGRI' : i.source === 'manual' ? 'Ingreso manual' : '', number(i.quantity), i.unit, number(i.area), i.notes, stateOf('solicitud', f.state), f.id]))]};
  const reserves = {name: 'Reservas', rows: [['Fecha', 'Reserva', 'Estado', 'Código', 'Productor', 'Concepto', 'Unidad', 'Reservado', 'Entregado', 'Pendiente', 'Solicitud'],
    ...requests.flatMap(f => R.reservationsOf(f).flatMap(r => R.reservationTotals(r, f).map(t => [day(r.date), r.number, R.reservationState(r, f), codeOf(f), nameOf(f), t.name, t.unit, t.reserved, t.delivered, r.annulledAt ? '' : t.pending, f.id])))]};
  const deliveries = {name: 'Entregas', rows: [['Fecha', 'Reserva', 'Código', 'Productor', 'Concepto', 'Cantidad', 'Unidad', 'Nota', 'Reserva anulada', 'Solicitud'],
    ...requests.flatMap(f => R.reservationsOf(f).flatMap(r => { const units = new Map((r.items || []).map(i => [i.code || i.name, i.unit])); return (r.deliveries || []).filter(d => !d.removedAt).flatMap(d => (d.items || []).map(i => [day(d.date), r.number, codeOf(f), nameOf(f), i.name, number(i.quantity), i.unit || units.get(i.code || i.name) || '', d.note, yes(r.annulledAt), f.id])); }))]};
  const pend = pendingOf(all), pending = {name: 'Pendientes', rows: [['Fecha', 'Vencido', 'Tipo', 'Código', 'Productor', 'Alcance', 'Detalle', 'Motivo', 'Responsable', 'ID'],
    ...pend.map(f => { const plan = R.plannedFollowup(f); return [day(R.dueOf(f)), yes(R.isOverdue(f)), f.kind ? KIND[f.kind].label : all.visits.includes(f) ? 'Visita' : 'Hallazgo', codeOf(f), nameOf(f), all.visits.includes(f) ? f.scope === 'finca' ? 'Finca completa' : 'Suertes ' + (f.lotKeys || []).map(lotNum).join(', ') : R.scopeLabel(f, lotNum), f.text || (f.category && !f.kind ? category(f.category).label : ''), plan?.reason, plan?.responsible || f.responsible, f.id]; })]};
  const photos = {name: 'Fotos', rows: [['Fecha', 'Origen', 'Código', 'Productor', 'Suerte', 'Comentario', 'Ubicación', 'Latitud', 'Longitud', 'Visita', 'Hallazgo', 'Seguimiento', 'Respaldo', 'SHA-256', 'ID', 'Imagen en este equipo'],
    ...scope.photos.map(p => [moment(p.takenAt || p.addedAt), p.followupId ? 'Seguimiento' : p.findingId ? 'Hallazgo' : inVisit(p) ? 'Visita de campo' : 'Evidencia rápida', p.producer?.code ?? '', nameOf(p), lotNum(p.lotKey), p.caption, locationLabel(p.location), number(p.location?.lat), number(p.location?.lon), p.visitId || '', p.findingId || '', p.followupId || '', backupStateOf(p), originalSha(p), p.id, p.blob ? 'Sí' : p.thumb ? 'Miniatura' : 'No'])]};
  const producers = {name: 'Productores', rows: [['Código', 'Productor', 'Zona', 'Suertes', 'Visitas de campo', 'Hallazgos', 'Atenciones', 'Recomendaciones', 'Solicitudes', 'Compromisos', 'Evidencias', 'Pendientes vigentes', 'Vencidos', 'Última atención'],
    ...producerRows(scope, all, period).map(o => [o.code, o.name, o.zone, o.lots, o.visits, o.findings, o.attentions, o.recommendations, o.requests, o.commitments, o.photos, o.pending, o.overdue, day(o.last)])]};
  const lots = {name: 'Suertes', rows: [['Código', 'Productor', 'Suerte', 'Visitas de campo', 'Hallazgos', 'Seguimiento', 'Evidencias', 'Último registro'], ...lotRows(scope, period).map(o => [o.code, o.name, o.lot, o.visits, o.findings, o.followups, o.photos, day(o.last)])]};
  const tables = [producers, lots, visits, notes, findings, followups, items, reserves, deliveries, pending, photos].filter(s => complete || s.rows.length > 1);
  const g = D.gestionKpis(all, {kind: 'rango', from: period.from || '', to: period.to || '9999-12-31'}), top = [[styled(title, 'title')], ...lines.filter(Boolean).map(l => [styled(l, 'soft')]), []];
  const kpis = management ? [...KPI_PERIOD, ...KPI_NOW].map(([k, l]) => [l, g[k].n]) : [['Visitas de campo', scope.visits.length], ['Hallazgos', scope.findings.length], ['Seguimiento', scope.followups.length], ['Evidencias', scope.photos.length]];
  return [{name: 'Resumen', head: top.length, filter: false, rows: [...top, ['Indicador', 'Cantidad'], ...kpis]}, ...tables];
}
const number = v => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '' : Number(v);
const hour = iso => { const m = moment(iso); return m?.s === 'moment' ? new Intl.DateTimeFormat('es-NI', {timeZone: 'America/Managua', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).format(new Date(iso)) : ''; };
