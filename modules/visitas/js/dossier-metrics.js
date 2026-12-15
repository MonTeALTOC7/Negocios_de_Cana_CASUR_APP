/* Indicadores del expediente técnico y de la gestión del período (UX04). Módulo PURO (sin interfaz ni
   almacenamiento): lo usan la pantalla del expediente, el catálogo de productores, los informes y las pruebas.

   Reglas:
   - Agronómicos: SOLO del Maestro (lectura) y con los criterios oficiales del Cronológico
     (docs/CRONOLOGICO_PARTICIPACION_OPERATIVA.md y docs/QA_PR45_KPI_GENERALES.md):
       Área vigente        = Σ área de las suertes que participan del área activa (state.participatesCurrentArea).
       TCH estimado        = Σ(área × TCH utilizable) / Σ(área de molienda con estimado utilizable).
       TCH zafra anterior  = Σ(área activa × TCH ejecutado > 0) / Σ(área activa con TCH ejecutado > 0).
       Edad ponderada      = Σ(área activa × edad válida) / Σ(área activa con edad válida); con cobertura parcial
                             el valor no se presenta como total (N/D) y se informa la cobertura.
     Nunca promedios simples, nunca rendimientos inventados ni extrapolados.
   - Gestión: reutiliza R.indicators (mismo período civil de Managua, sin doble conteo). Cada indicador trae la lista
     de registros que lo componen, para abrir su detalle y garantizar la paridad pantalla = informe = exportación.
   - Situación agronómica: conteos de hallazgos, NUNCA porcentajes de incidencia, área afectada ni pérdida de TCH. */
import {stateOf, isFinal, familyOf} from './catalog.js';
import * as R from './rules.js';
import {cropCycle} from './agro.js';
import {civilDate, civilAddDays} from './dates.js';

const fin = v => Number.isFinite(v) ? v : null;
const DAYS_PER_MONTH = 30.4375;   // misma duración mensual del Cronológico
const round = (n, d = 2) => n === null ? null : Math.round(n * 10 ** d) / 10 ** d;

/* ---------- Sistema productivo ---------- */
/** Riego / secano / no identificado de una suerte, según el tipo de riego del Maestro (Secano → secano; cualquier
 *  método de riego → riego). Una finca con ambos es «mixto». */
export function irrigationClass(type) {
  const t = String(type ?? '').trim().toLowerCase();
  if (!t) return 'no identificado';
  return t === 'secano' ? 'secano' : 'riego';
}
export const SYSTEM_LABEL = {riego: 'Riego', secano: 'Secano', mixto: 'Mixto', 'no identificado': 'No identificado'};
export function farmSystem(records) {
  const set = new Set(records.filter(r => r?.state?.presence !== 'absent').map(r => irrigationClass(r.attributes?.irrigationType)).filter(c => c !== 'no identificado'));
  return set.size > 1 ? 'mixto' : set.size ? [...set][0] : 'no identificado';
}

/* ---------- Indicadores agronómicos (Maestro vigente) ---------- */
const activeArea = r => r?.state?.participatesCurrentArea && fin(r.attributes?.area) > 0 ? r.attributes.area : 0;
const millingArea = r => r?.state?.participatesMilling && fin(r.areas?.milling ?? r.attributes?.area) > 0 ? (r.areas?.milling ?? r.attributes.area) : 0;
/** Media ponderada con numerador, denominador, base y cobertura explícitos. */
function weighted(items, base) {
  let num = 0, den = 0, lots = 0;
  for (const {w, v} of items) if (w > 0 && v !== null) { num += w * v; den += w; lots++; }
  const coverage = base > 0 ? den / base : null;
  return {value: den > 0 ? num / den : null, numerator: num, denominator: den, base, lots, coverage, complete: base > 0 && Math.abs(base - den) <= 1e-7};
}
/** Resumen agronómico de una finca a la fecha `at`. `version`: reader.version() (aforo y generación). */
export function agronomicSummary(records, {at = new Date().toISOString(), version = {}} = {}) {
  const present = records.filter(r => r?.state?.presence !== 'absent');
  const active = present.filter(r => activeArea(r) > 0), area = active.reduce((s, r) => s + activeArea(r), 0);
  const milling = present.filter(r => millingArea(r) > 0), millArea = milling.reduce((s, r) => s + millingArea(r), 0);
  const est = weighted(milling.map(r => ({w: millingArea(r), v: r.estimate?.status === 'usable' && fin(r.estimate?.tch) > 0 ? r.estimate.tch : null})), millArea);
  const prevTch = r => fin(r.layers?.executed?.tch ?? r.executed?.tch);
  const prev = weighted(active.map(r => ({w: activeArea(r), v: prevTch(r) > 0 ? prevTch(r) : null})), area);
  const age = weighted(active.map(r => { const c = cropCycle(r, at); return {w: activeArea(r), v: c ? c.ageDays / DAYS_PER_MONTH : null}; }), area);
  const bySystem = {riego: 0, secano: 0, 'no identificado': 0}, lotsBySystem = {riego: 0, secano: 0, 'no identificado': 0};
  for (const r of active) { const c = irrigationClass(r.attributes?.irrigationType); bySystem[c] += activeArea(r); lotsBySystem[c]++; }
  const executedSeason = present.map(r => r.layers?.executed?.season ?? r.executed?.season).find(Boolean) || version.executedSeason || null;
  const estimateSeason = present.map(r => r.estimate?.season).find(Boolean) || version.estimateSeason || null;
  return {
    lots: present.length, activeLots: active.length, activeArea: area, millingArea: millArea, system: farmSystem(present),
    areaBySystem: bySystem, lotsBySystem,
    tchPrev: {...prev, season: executedSeason},
    tchEst: {...est, season: estimateSeason, pendingArea: Math.max(0, millArea - est.denominator), aforoDate: version.aforoDate || null},
    age: {...age, value: age.complete ? age.value : null, partialValue: age.value},
    dataVersion: version.dataVersion || null, generatedAt: version.generatedAt || null, aforoDate: version.aforoDate || null,
  };
}

/* ---------- Períodos ---------- */
export const PERIODS = {'7d': 'Últimos 7 días', '30d': 'Últimos 30 días', todo: 'Todo el historial', rango: 'Fechas personalizadas'};
export function periodRange(kind, {from = '', to = '', day = R.today()} = {}) {
  if (kind === '7d') return {kind, from: civilAddDays(day, -6), to: day};
  if (kind === '30d') return {kind, from: civilAddDays(day, -29), to: day};
  if (kind === 'rango' && from && to) return {kind, from: from <= to ? from : to, to: from <= to ? to : from};
  return {kind: 'todo', from: '', to: '9999-12-31'};
}
export const periodLabel = p => p.kind === 'todo' ? PERIODS.todo : `${p.from} al ${p.to}`;
const inPeriod = (p) => iso => { const d = civilDate(iso || ''); return !!d && d >= (p.from || '') && d <= (p.to || '9999-12-31'); };

/* ---------- Indicadores de gestión técnica ---------- */
const reached = (r, kind, states, inP) => (r.history || []).some(h => h.state && states.includes(stateOf(kind, h.state)) && inP(h.at));
/** Indicadores de gestión de un conjunto de registros en un período. Cada uno: {n, ids}. Los de «al día de consulta»
 *  (vencidos, obligaciones vigentes, hallazgos sin cierre) describen el estado ACTUAL, no el del período: el historial
 *  no permite reconstruir con certeza un estado pasado y no se finge. */
export function gestionKpis({visits = [], findings = [], followups = [], photos = []} = {}, period = periodRange('todo'), {day = R.today()} = {}) {
  const inP = inPeriod(period), fu = followups.filter(f => !f.removedFromVisit && !f.deletedAt);
  const K = R.indicators({visits, findings, followups, photos}, {from: period.from || '', to: period.to || '9999-12-31', day});
  const pick = list => ({n: list.length, ids: list.map(x => x.id)});
  const V = visits.filter(v => inP(v.startedAt)), H = findings.filter(f => inP(f.observedAt)), P = photos.filter(p => inP(p.takenAt || p.addedAt));
  const A = fu.filter(f => f.kind === 'atencion' && inP(f.attendedAt || f.createdAt));
  const REC = fu.filter(f => f.kind === 'recomendacion' && inP(f.createdAt)), SOL = fu.filter(f => f.kind === 'solicitud' && inP(f.createdAt));
  const COM = fu.filter(f => f.kind === 'compromiso' && inP(f.createdAt));
  const allRec = fu.filter(f => f.kind === 'recomendacion');
  // Ejecutada o verificada EN el período (por su historial de estados). Una verificada también se ejecutó.
  const EXE = allRec.filter(f => reached(f, 'recomendacion', ['Ejecutada', 'Verificada'], inP));
  const VER = allRec.filter(f => reached(f, 'recomendacion', ['Verificada'], inP));
  const all = [...findings, ...fu, ...visits];
  const plansIds = [...new Set(all.flatMap(r => (r.followup?.history || []).filter(h => ['activado', 'reprogramado'].includes(h.action) && inP(h.at)).map(() => r.id)))];
  const out = {
    visits: pick(V), attentions: pick(A), findings: pick(H), evidences: pick(P), recommendations: pick(REC),
    executed: pick(EXE), verified: pick(VER), requests: pick(SOL), commitments: pick(COM),
    followupsScheduled: {n: plansIds.length, ids: plansIds},
    // Al día de consulta:
    overdue: pick(all.filter(r => R.isOverdue(r, day))),
    obligations: pick(all.filter(R.isRealPending)),
    openFindings: pick(findings.filter(f => !f.deletedAt && !isFinal('hallazgo', f.status))),
  };
  // Paridad con R.indicators (el mismo motor de los informes del período).
  out.parity = out.visits.n === K.fieldVisits && out.findings.n === K.findings && out.evidences.n === K.evidences && out.recommendations.n === K.recommendations
    && out.requests.n === K.requestsReceived && out.attentions.n === K.attentionsField + K.attentionsOther && out.followupsScheduled.n === K.followupsScheduled
    && out.overdue.n === K.overdue && out.obligations.n === K.realPending;
  out.indicators = K;
  return out;
}

/* ---------- Situación agronómica ---------- */
/** Hallazgos por familia y categoría. `recordOf(key)`: registro del Maestro de la suerte (para el sistema productivo
 *  cuando el hallazgo no guardó su instantánea). `farmSys`: sistema de la finca (hallazgos de finca completa). */
export function agronomicSituation(findings, followups = [], {recordOf = () => null, farmSys = 'no identificado'} = {}) {
  const byCat = new Map();
  for (const f of findings.filter(x => !x.deletedAt)) {
    const o = byCat.get(f.category) || {category: f.category, family: familyOf(f.category), findings: [], lots: new Set(), finca: 0, dates: new Set(), severities: {}, last: '', systems: new Set(), open: 0};
    o.findings.push(f); o.dates.add(civilDate(f.observedAt || ''));
    if (f.lotKey) {
      o.lots.add(f.lotKey);
      const rec = f.record || recordOf(f.lotKey);
      o.systems.add(irrigationClass(rec?.attributes?.irrigationType));
    } else { o.finca++; o.systems.add(farmSys); }
    if (f.severity?.source === 'tecnico' && f.severity.value) o.severities[f.severity.value] = (o.severities[f.severity.value] || 0) + 1;
    if (String(f.observedAt) > o.last) o.last = f.observedAt;
    if (!isFinal('hallazgo', f.status)) o.open++;
    byCat.set(f.category, o);
  }
  return [...byCat.values()].map(o => {
    const ids = new Set(o.findings.map(f => f.id));
    const recs = followups.filter(x => x.kind === 'recomendacion' && ids.has(x.findingId) && !x.removedFromVisit && !x.deletedAt);
    const recStates = recs.reduce((a, r) => { const s = stateOf('recomendacion', r.state); a[s] = (a[s] || 0) + 1; return a; }, {});
    const systems = [...o.systems].filter(s => s !== 'no identificado');
    return {category: o.category, family: o.family, count: o.findings.length, ids: [...ids], lots: [...o.lots].sort(), fincaCompleta: o.finca,
      recurrence: o.dates.size, last: o.last, severities: o.severities, open: o.open,
      system: systems.length > 1 ? 'mixto' : systems[0] || 'no identificado', recommendations: recs.length, recStates};
  }).sort((a, b) => b.count - a.count || String(b.last).localeCompare(String(a.last)));
}

/* ---------- Cronología integral ---------- */
const STATE_EV = {Verificada: 'verificacion', Verificado: 'verificacion'};
/** Eventos de todo el expediente, sin duplicados (cada evento tiene id único). Fechas: `at` = ocurrencia (observación,
 *  atención, fecha de reserva/entrega), `registeredAt` = alta del registro, `updatedAt` = última actualización. */
export function integralEvents({visits = [], findings = [], followups = [], photos = []} = {}, {lotNum = k => String(k).split('|')[1]} = {}) {
  const ev = new Map(), put = e => { if (e.at && !ev.has(e.id)) ev.set(e.id, e); };
  const lotsOf = r => r.lotKeys?.length ? [...r.lotKeys] : r.lotKey ? [r.lotKey] : [];
  for (const v of visits.filter(x => !x.deletedAt)) put({id: 'v:' + v.id, type: 'visita', at: v.startedAt, registeredAt: v.createdAt || v.startedAt, updatedAt: v.updatedAt || null, lots: v.scope === 'finca' ? [] : [...(v.lotKeys || [])], finca: v.scope === 'finca', ref: {store: 'visits', id: v.id}, by: v.author?.name || ''});
  for (const f of findings.filter(x => !x.deletedAt)) {
    put({id: 'h:' + f.id, type: 'hallazgo', at: f.observedAt, registeredAt: f.createdAt || f.observedAt, updatedAt: f.updatedAt || null, lots: lotsOf(f), finca: !f.lotKey, category: f.category, ref: {store: 'findings', id: f.id}, by: f.author || ''});
    (f.history || []).slice(1).forEach((h, i) => h.state && put({id: `h:${f.id}:s${i}`, type: STATE_EV[stateOf('hallazgo', h.state)] || 'estado', at: h.at, registeredAt: h.at, lots: lotsOf(f), finca: !f.lotKey, category: f.category, state: stateOf('hallazgo', h.state), note: h.note || '', ref: {store: 'findings', id: f.id}, by: h.by || ''}));
  }
  for (const x of followups.filter(r => !r.deletedAt && !r.removedFromVisit)) {
    put({id: 'f:' + x.id, type: x.kind, at: x.kind === 'atencion' ? x.attendedAt || x.createdAt : x.createdAt, registeredAt: x.createdAt, updatedAt: x.updatedAt || null, lots: lotsOf(x), finca: !lotsOf(x).length, ref: {store: 'followups', id: x.id}, by: x.author || ''});
    (x.history || []).slice(1).forEach((h, i) => {
      // Las reservas y entregas se listan desde su propio dato (no desde la nota del historial): sin duplicados.
      if (/^(Reserva SIAGRI|Entrega de la reserva)/.test(h.note || '')) return;
      const changed = h.state && stateOf(x.kind, h.state) !== stateOf(x.kind, (x.history[i] || {}).state);
      if (changed || h.note) put({id: `f:${x.id}:s${i}`, type: changed ? STATE_EV[stateOf(x.kind, h.state)] || 'estado' : 'actualizacion', at: h.at, registeredAt: h.at, lots: lotsOf(x), finca: !lotsOf(x).length, kind: x.kind, state: stateOf(x.kind, h.state), note: h.note || '', ref: {store: 'followups', id: x.id}, by: h.by || ''});
    });
    for (const r of R.reservationsOf(x)) {
      put({id: `r:${r.id}`, type: 'reserva', at: r.date, registeredAt: r.createdAt || r.date, lots: lotsOf(x), finca: !lotsOf(x).length, number: r.number, annulled: !!r.annulledAt, ref: {store: 'followups', id: x.id}, by: r.by || ''});
      for (const d of (r.deliveries || []).filter(d => !d.removedAt)) put({id: `d:${d.id}`, type: 'entrega', at: d.date, registeredAt: d.createdAt || d.date, lots: lotsOf(x), finca: !lotsOf(x).length, number: r.number, items: d.items || [], ref: {store: 'followups', id: x.id}, by: d.by || ''});
    }
  }
  for (const r of [...findings, ...followups, ...visits]) (r.followup?.history || []).forEach((h, i) => put({id: `p:${r.id}:${i}`, type: 'seguimiento', at: h.at, registeredAt: h.at, lots: lotsOf(r), finca: !lotsOf(r).length, action: h.action, due: h.dueDate || '', note: h.reason || h.note || '', ref: {store: r.kind ? 'followups' : r.observedAt ? 'findings' : 'visits', id: r.id}, by: h.by || ''}));
  // Evidencias agrupadas por origen y día (una fila por grupo, no una por foto).
  const groups = photos.filter(p => !p.deletedAt).reduce((a, p) => { const k = `${p.visitId || p.findingId || p.followupId || 'rapida'}|${civilDate(p.takenAt || p.addedAt)}|${p.lotKey || ''}`; (a[k] ??= []).push(p); return a; }, {});
  for (const [k, list] of Object.entries(groups)) { const first = [...list].sort((a, b) => String(a.takenAt || a.addedAt).localeCompare(String(b.takenAt || b.addedAt)))[0];
    put({id: 'e:' + k, type: 'evidencia', at: first.takenAt || first.addedAt, registeredAt: first.addedAt || first.takenAt, lots: first.lotKey ? [first.lotKey] : [], finca: !first.lotKey, count: list.length, photoIds: list.map(p => p.id), ref: {store: 'photos', id: first.id}}); }
  return [...ev.values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
export const EVENT_TYPES = {visita: 'Visita formal', hallazgo: 'Hallazgo', atencion: 'Atención', recomendacion: 'Recomendación', solicitud: 'Solicitud', reserva: 'Reserva SIAGRI', entrega: 'Entrega',
  compromiso: 'Compromiso', seguimiento: 'Seguimiento', verificacion: 'Verificación', estado: 'Cambio de estado', actualizacion: 'Actualización', evidencia: 'Evidencias'};
/** Filtro de eventos: suerte (clave o «finca»), tipo, categoría y período. Un evento de finca completa NO se atribuye
 *  a cada suerte: aparece solo con el filtro «finca completa» o sin filtro de suerte. */
export function filterEvents(events, {lot = '', type = '', category = '', period = null} = {}) {
  const inP = period ? inPeriod(period) : () => true;
  return events.filter(e => (!lot || (lot === 'finca' ? e.finca : e.lots.includes(lot))) && (!type || e.type === type) && (!category || e.category === category) && inP(e.at));
}

/* ---------- Solicitudes y abastecimiento ---------- */
/** Consolidado por concepto y unidad de varias solicitudes (unidades distintas NUNCA se suman). */
export function supplyByConcept(requests) {
  const m = new Map();
  for (const s of requests.filter(x => x.kind === 'solicitud' && !x.deletedAt && !x.removedFromVisit)) for (const t of R.requestSupply(s)) {
    const o = m.get(t.key) || {key: t.key, name: t.name, unit: t.unit, requested: null, reserved: 0, delivered: 0, requests: new Set()};
    if (t.requested !== null) o.requested = (o.requested || 0) + t.requested;
    o.reserved += t.reserved; o.delivered += t.delivered; o.requests.add(s.id); m.set(t.key, o);
  }
  return [...m.values()].map(o => ({...o, requests: [...o.requests], requested: o.requested === null ? null : round(o.requested, 3), reserved: round(o.reserved, 3), delivered: round(o.delivered, 3),
    toReserve: o.requested === null ? null : round(Math.max(0, o.requested - o.reserved), 3), toDeliver: round(Math.max(0, o.reserved - o.delivered), 3),
    balance: o.requested === null ? null : round(Math.max(0, o.requested - o.delivered), 3)})).sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit));
}
/** Separación de estados de gestión: cada cosa es un dato propio, nada se deduce de otra. */
export function managementStates(followups) {
  const fu = followups.filter(f => !f.deletedAt && !f.removedFromVisit), st = (k, list) => fu.filter(f => f.kind === k && list.includes(stateOf(k, f.state)));
  const req = fu.filter(f => f.kind === 'solicitud');
  return {
    recEmitted: fu.filter(f => f.kind === 'recomendacion'),
    recExecuted: st('recomendacion', ['Ejecutada', 'Verificada']),
    recVerified: st('recomendacion', ['Verificada']),
    reqManaged: req.filter(f => stateOf('solicitud', f.state) !== 'Solicitada'),
    reqDelivered: req.filter(f => R.reservationsOf(f).some(r => !r.annulledAt && (r.deliveries || []).some(d => !d.removedAt))),
    comFulfilled: st('compromiso', ['Cumplido']),
    comOpen: fu.filter(R.isOpenCommitment),
    noFollowup: fu.filter(f => f.kind === 'recomendacion' && !R.plannedFollowup(f) && !f.followup?.doneAt),
  };
}

/* ---------- Catálogo de productores ---------- */
/** Estado de gestión de una hacienda en este teléfono. Distingue «sin registros disponibles» (no hay datos locales
 *  legibles) de «sin atención registrada» (hay datos, pero ninguno de esta hacienda). Un dato ausente NO es
 *  incumplimiento. */
export function producerStatus(stats, {available = true} = {}) {
  if (!available) return {key: 'sin-datos', label: 'Sin registros disponibles'};
  if (!stats || !stats.records) return {key: 'sin-atencion', label: 'Sin atención registrada'};
  if (stats.overdue) return {key: 'vencido', label: `${stats.overdue} vencido${stats.overdue > 1 ? 's' : ''}`};
  if (stats.pending) return {key: 'pendiente', label: `${stats.pending} pendiente${stats.pending > 1 ? 's' : ''}`};
  return {key: 'al-dia', label: 'Sin pendientes'};
}

/* ---------- Integridad histórica ---------- */
const HIST_FIELDS = [['variety', 'Variedad'], ['area', 'Área'], ['irrigationType', 'Riego'], ['cut', 'Corte'], ['plantingDate', 'Siembra'], ['lastCutDate', 'Último corte']];
/** Calidad de la instantánea de una visita: completa (copia completa de las suertes visitadas), compacta (formato 2,
 *  ficha esencial de algunas suertes), compactada desde el formato 1, truncada o ausente. */
export function snapshotQuality(visit) {
  const s = visit?.masterSnapshot;
  if (!s) return {key: 'ausente', label: 'Sin instantánea del Maestro: los datos agronómicos de esa fecha no se conocen'};
  const base = {dataVersion: s.dataVersion || null, takenAt: s.takenAt || null, aforoDate: s.aforoDate || null};
  if (s.truncated) return {...base, key: 'truncada', label: 'Instantánea reducida por tamaño: solo la ficha esencial de lo visitado'};
  if (s.compactedFrom) return {...base, key: 'compactada', label: 'Instantánea compactada desde el formato anterior (misma generación)'};
  if (s.format === 2 && s.lots?.rows?.length) return {...base, key: 'compacta', label: 'Instantánea compacta: ficha esencial de las suertes no visitadas'};
  return {...base, key: 'completa', label: 'Instantánea completa de lo visitado'};
}
/** Diferencias entre el dato histórico (instantánea) y el Maestro vigente para una suerte. Nunca se reemplaza: se
 *  muestran ambos. */
export function historicalDiff(hist, current) {
  if (!hist || !current) return [];
  return HIST_FIELDS.map(([k, label]) => ({field: k, label, historical: hist.attributes?.[k] ?? null, current: current.attributes?.[k] ?? null}))
    .filter(d => String(d.historical ?? '') !== String(d.current ?? ''));
}
export {round};

/* ---------- Alcance de la gestión del período (filtros del informe) ----------
   zona, productor/hacienda, suerte, sistema productivo, categoría, tipo de registro y estado. El estado
   (abiertos / cerrados / vencidos) se evalúa AL DÍA DE CONSULTA. Las evidencias no tienen estado: con un filtro de
   estado quedan fuera y el informe lo dice. `systemOf(r)` y `zoneOf(r)` los resuelve la vista con el Maestro. */
export const SCOPE_TYPES = {visitas: 'Visitas formales', hallazgos: 'Hallazgos', atenciones: 'Atenciones', recomendaciones: 'Recomendaciones', solicitudes: 'Solicitudes', compromisos: 'Compromisos', evidencias: 'Evidencias'};
export const SCOPE_STATES = {abiertos: 'Sin estado final', cerrados: 'Con estado final', vencidos: 'Vencidos'};
const TYPE_OF = {visita: 'visitas', hallazgo: 'hallazgos', foto: 'evidencias', atencion: 'atenciones', recomendacion: 'recomendaciones', solicitud: 'solicitudes', compromiso: 'compromisos'};
export function scopeFilter({visits = [], findings = [], followups = [], photos = []} = {}, f = {}, {systemOf = () => 'no identificado', zoneOf = r => r?.producer?.zone || null, day = R.today()} = {}) {
  const code = r => r.producer?.code ?? r.producerCode ?? null, lots = r => r.lotKeys?.length ? r.lotKeys : r.lotKey ? [r.lotKey] : [];
  const catOf = new Map(findings.map(x => [x.id, x.category])), fuById = new Map(followups.map(x => [x.id, x]));
  const pass = (r, type) => {
    const t = type === 'seguimiento' ? r.kind : type;
    if (f.tipo && TYPE_OF[t] !== f.tipo) return false;
    if (f.zona && zoneOf(r) !== f.zona) return false;
    if (f.productor && String(code(r)) !== String(f.productor)) return false;
    if (f.suerte && !(type === 'visita' ? r.scope !== 'finca' && (r.lotKeys || []).includes(f.suerte) : lots(r).includes(f.suerte))) return false;
    if (f.sistema && systemOf(r) !== f.sistema) return false;
    if (f.categoria) { const c = type === 'hallazgo' ? r.category : type === 'foto' ? r.category || catOf.get(r.findingId) || catOf.get(fuById.get(r.followupId)?.findingId) : type === 'seguimiento' ? catOf.get(r.findingId) : null; if (c !== f.categoria) return false; }
    if (f.estado) {
      if (type === 'foto') return false;
      const final = type === 'visita' ? r.status === 'cerrada' : isFinal(type === 'hallazgo' ? 'hallazgo' : r.kind, type === 'hallazgo' ? r.status : r.state);
      if (f.estado === 'abiertos' && final) return false; if (f.estado === 'cerrados' && !final) return false; if (f.estado === 'vencidos' && !R.isOverdue(r, day)) return false;
    }
    return true;
  };
  return {visits: visits.filter(v => pass(v, 'visita')), findings: findings.filter(x => pass(x, 'hallazgo')), followups: followups.filter(x => pass(x, 'seguimiento')), photos: photos.filter(p => pass(p, 'foto'))};
}
