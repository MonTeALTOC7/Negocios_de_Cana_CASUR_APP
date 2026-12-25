/* Indicadores del expediente técnico y de la gestión del período (UX04). Módulo PURO (sin interfaz ni
   almacenamiento): lo usan la pantalla del expediente, el catálogo de productores, los informes y las pruebas.

   Reglas:
   - Agronómicos: SOLO del Maestro (lectura) y con los criterios oficiales del Cronológico
     (docs/CRONOLOGICO_PARTICIPACION_OPERATIVA.md y docs/QA_PR45_KPI_GENERALES.md):
       Área vigente        = Σ área de las suertes que participan del área activa (state.participatesCurrentArea).
       TCH estimado        = Σ(área × TCH utilizable) / Σ(área de molienda con estimado utilizable).
       TCH zafra anterior  = Σ(área activa × TCH ejecutado) / Σ(área activa con TCH ejecutado registrado, incluido 0).
     Conciliado con Producción en las 100 fincas (tools/conciliacion-visitas-produccion.cjs).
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
import {snapshotRecordOf, snapshotRecords} from './snapshot.js';

const fin = v => Number.isFinite(v) ? v : null;
const DAYS_PER_MONTH = 30.4375;   // misma duración mensual del Cronológico
const round = (n, d = 2) => n === null ? null : Math.round(n * 10 ** d) / 10 ** d;

/* ---------- Sistema productivo ---------- */
/* Catálogo oficial de tipos de riego del Maestro (docs/MAESTRO_UX14_ZONA.md y MAESTRO_REFINAMIENTO_CIERRE.md). El
   SISTEMA PRODUCTIVO tiene solo dos clases conocidas: riego (Gravedad, Goteo, Aspersión, Mini-Aspersión, Pivote y
   Ventana; Producción cuenta Ventana dentro de `areaRiego`, p. ej. Amayo 31,64 ha) y secano. El TIPO de riego se
   conserva aparte como desglose (`irrigationTypeLabel`, `areaByType`) y no se confunde con el sistema. Un valor
   ausente o desconocido NUNCA se clasifica como riego: queda «no identificado». */
const TYPES = [['gravedad', 'Gravedad', 'riego'], ['goteo', 'Goteo', 'riego'], ['aspersion', 'Aspersión', 'riego'], ['miniaspersion', 'Mini-Aspersión', 'riego'],
  ['pivote', 'Pivote', 'riego'], ['ventana', 'Ventana', 'riego'], ['secano', 'Secano', 'secano']];
export const IRRIGATION_CATALOG = Object.freeze(Object.fromEntries(TYPES.map(([k, , c]) => [k, c])));
const TYPE_LABEL = Object.fromEntries(TYPES.map(([k, l]) => [k, l]));
const catalogKey = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
/** Sistema productivo de una suerte según su tipo de riego: riego / secano / no identificado. */
export function irrigationClass(type) { return IRRIGATION_CATALOG[catalogKey(type)] || 'no identificado'; }
/** Tipo de riego canónico del catálogo (Gravedad, Ventana, Secano…) o null si no es un valor del catálogo. */
export function irrigationTypeLabel(type) { return TYPE_LABEL[catalogKey(type)] || null; }
export const SYSTEM_CLASSES = ['riego', 'secano', 'no identificado'];
/** Desglose legible del área de riego por tipo (sin Secano ni Sin dato), p. ej. «Gravedad 10 ha, Ventana 4 ha».
 *  Es informativo: el sistema productivo sigue siendo riego, secano, mixto o no identificado. */
export function typeBreakdown(byType = {}, fmt = String) {
  const list = Object.entries(byType).filter(([t, a]) => a > 1e-9 && IRRIGATION_CATALOG[catalogKey(t)] === 'riego');
  return list.length ? list.map(([t, a]) => `${t} ${fmt(a)}`).join(', ') : '';
}
export const SYSTEM_LABEL = {riego: 'Riego', secano: 'Secano', mixto: 'Mixto', 'no identificado': 'No identificado'};
/** Combina clases sin depender del orden: dos o más clases identificadas → «mixto»; una sola → esa clase; ninguna →
 *  «no identificado». `complete` indica si todas las suertes evaluadas tienen clase identificada. */
export function combineSystems(classes) {
  const list = [...classes], known = [...new Set(list.filter(c => c && c !== 'no identificado'))].sort();
  return {system: known.length > 1 ? 'mixto' : known[0] || 'no identificado', classes: known, complete: list.length > 0 && list.every(c => c && c !== 'no identificado')};
}
const isActive = r => !!r?.state?.participatesCurrentArea && fin(r?.attributes?.area) > 0;
/** Sistema productivo de una finca por ÁREA VIGENTE (las suertes inactivas o ausentes no lo determinan):
 *  riego si solo hay área irrigada, secano si solo hay área de secano, mixto si hay de ambas, no identificado si no hay
 *  área clasificada. `complete` es falso si parte del área vigente no tiene tipo de riego del catálogo; `coverage` es el
 *  área clasificada / área vigente. Riego + secano + sin dato = área vigente. */
export function farmSystemDetail(records) {
  const active = (records || []).filter(r => r?.state?.presence !== 'absent' && isActive(r));
  const area = {riego: 0, secano: 0, 'no identificado': 0};
  for (const r of active) area[irrigationClass(r.attributes?.irrigationType)] += r.attributes.area;
  const total = area.riego + area.secano + area['no identificado'], R = area.riego > 1e-9, S = area.secano > 1e-9;
  return {system: R && S ? 'mixto' : R ? 'riego' : S ? 'secano' : 'no identificado', classes: [R && 'riego', S && 'secano'].filter(Boolean),
    complete: active.length > 0 && area['no identificado'] <= 1e-9, coverage: total > 0 ? (area.riego + area.secano) / total : null,
    areaRiego: area.riego, areaSecano: area.secano, areaSinDato: area['no identificado'], unidentifiedArea: area['no identificado'],
    activeLots: active.length, reason: active.length ? null : 'Sin área vigente'};
}
export const farmSystem = records => farmSystemDetail(records).system;
/** Rótulo del sistema de una finca con su cobertura: «Riego», «Mixto (cobertura incompleta: 5 ha sin tipo de riego)». */
export function systemText(d, fmt = String) {
  if (!d || d.system === 'no identificado') return '';
  return SYSTEM_LABEL[d.system] + (d.complete ? '' : ` (cobertura incompleta: ${fmt(d.areaSinDato)} sin tipo de riego)`);
}
/** Sistema de un registro (visita, hallazgo, seguimiento, foto) evaluando TODAS sus suertes. Prioriza el dato histórico
 *  guardado en el propio registro (instantánea de la visita o ficha de la suerte al registrar); solo si falta usa el
 *  Maestro vigente y lo declara (`source: 'vigente'`). `currentOf(key)`: registro vigente; `farmLotsOf(code)`: suertes
 *  vigentes de la finca (registros de finca completa). */
export function recordSystem(r, {currentOf = () => null, farmLotsOf = () => []} = {}) {
  if (!r) return {system: 'no identificado', source: null, complete: false};
  const keys = [...new Set(r.lotKeys?.length ? r.lotKeys : r.lotKey ? [r.lotKey] : [])];
  const histOf = k => (r.record?.key === k ? r.record : null) || (r.masterSnapshot ? snapshotRecordOf(r.masterSnapshot, k) : null) || (keys.length === 1 && r.record && !r.record.key ? r.record : null);
  if (keys.length) {
    const sources = new Set(), classes = keys.map(k => { const h = histOf(k), rec = h || currentOf(k); sources.add(h ? 'historico' : rec ? 'vigente' : 'sin-dato'); return irrigationClass(rec?.attributes?.irrigationType); });
    const known = [...sources].filter(x => x !== 'sin-dato');
    return {...combineSystems(classes), source: known.length > 1 ? 'mixta' : known[0] || null};
  }
  const code = r.producer?.code ?? r.producerCode ?? null;
  const hist = r.masterSnapshot ? snapshotRecords(r.masterSnapshot) : [];
  if (hist.some(isActive)) return {...farmSystemDetail(hist), source: 'historico'};
  if (!code) return {system: 'no identificado', source: null, complete: false};
  return {...farmSystemDetail(farmLotsOf(code)), source: 'vigente'};
}
export const SOURCE_LABEL = {historico: 'dato registrado', vigente: 'Maestro vigente', mixta: 'dato registrado y Maestro vigente'};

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
  // Criterio oficial del Cronológico (TCH anterior de finca y global): un TCH ejecutado 0 ES un dato y entra al
  // denominador («cero no equivale a vacío»); solo se excluyen las suertes sin TCH registrado.
  const prev = weighted(active.map(r => ({w: activeArea(r), v: prevTch(r) !== null && prevTch(r) >= 0 ? prevTch(r) : null})), area);
  const age = weighted(active.map(r => { const c = cropCycle(r, at); return {w: activeArea(r), v: c ? c.ageDays / DAYS_PER_MONTH : null}; }), area);
  // Área y suertes por sistema: SOLO área vigente (las inactivas no suman). Riego + secano + no identificado = área vigente.
  // Desglose aparte por tipo de riego del catálogo (Gravedad, Ventana…): informativo, no es el sistema productivo.
  const bySystem = Object.fromEntries(SYSTEM_CLASSES.map(c => [c, 0])), lotsBySystem = Object.fromEntries(SYSTEM_CLASSES.map(c => [c, 0])), byType = {};
  for (const r of active) { const c = irrigationClass(r.attributes?.irrigationType), t = irrigationTypeLabel(r.attributes?.irrigationType) || 'Sin dato'; bySystem[c] += activeArea(r); lotsBySystem[c]++; byType[t] = (byType[t] || 0) + activeArea(r); }
  const sysDetail = farmSystemDetail(present);
  const executedSeason = present.map(r => r.layers?.executed?.season ?? r.executed?.season).find(Boolean) || version.executedSeason || null;
  const estimateSeason = present.map(r => r.estimate?.season).find(Boolean) || version.estimateSeason || null;
  return {
    lots: present.length, activeLots: active.length, inactiveLots: present.length - active.length, activeArea: area, millingArea: millArea, system: sysDetail.system, systemComplete: sysDetail.complete,
    areaBySystem: bySystem, lotsBySystem, areaByType: byType, systemCoverage: sysDetail.coverage,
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
export const inPeriod = (p) => iso => { const d = civilDate(iso || ''); return !!d && d >= (p.from || '') && d <= (p.to || '9999-12-31'); };

/* ---------- Indicadores de gestión técnica ---------- */
const reached = (r, kind, states, inP) => (r.history || []).some(h => h.state && states.includes(stateOf(kind, h.state)) && inP(h.at));
/** Indicadores de gestión de un conjunto de registros en un período. Cada uno: {n, ids}. Los de «al día de consulta»
 *  (vencidos, obligaciones vigentes, hallazgos sin cierre) describen el estado ACTUAL, no el del período: el historial
 *  no permite reconstruir con certeza un estado pasado y no se finge. */
/** Observaciones de una visita: la general y las agregadas (por suerte o de toda la finca), con su condición. No son hallazgos. */
export function observationsOf(v) {
  const at = v.startedAt, by = v.author?.name || '', whole = v.scope === 'finca' ? [] : [...(v.lotKeys || [])];
  return [...(String(v.general?.notes || '').trim() ? [{id: `${v.id}:general`, general: true, visitId: v.id, text: v.general.notes, condition: v.condition || '', lots: whole, at, by}] : []),
    ...(v.observationList || []).map(o => ({id: `${v.id}:${o.id}`, visitId: v.id, text: o.text, condition: o.condition || '', lots: o.lotKey ? [o.lotKey] : [], at: o.at || at, by: o.by || by}))];
}
export function gestionKpis({visits = [], findings = [], followups = [], photos = []} = {}, period = periodRange('todo'), {day = R.today()} = {}) {
  visits = visits.filter(R.isLive); findings = findings.filter(R.isLive); photos = photos.filter(R.isLive);
  const inP = inPeriod(period), fu = followups.filter(R.isLive);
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
    visits: pick(V), observations: pick(V.flatMap(observationsOf)), attentions: pick(A), findings: pick(H), evidences: pick(P), recommendations: pick(REC),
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
export function agronomicSituation(findings, followups = [], {recordOf = () => null, farmLotsOf = null, farmSys = 'no identificado'} = {}) {
  const byCat = new Map();
  for (const f of findings.filter(x => !x.deletedAt)) {
    const o = byCat.get(f.category) || {category: f.category, family: familyOf(f.category), findings: [], lots: new Set(), finca: 0, dates: new Set(), severities: {}, last: '', systems: new Set(), sources: new Set(), open: 0};
    o.findings.push(f); o.dates.add(civilDate(f.observedAt || ''));
    // Sistema: dato registrado en el hallazgo primero; Maestro vigente solo si falta (se declara la procedencia).
    const rs = f.lotKey || f.lotKeys?.length || farmLotsOf ? recordSystem(f, {currentOf: recordOf, farmLotsOf: farmLotsOf || (() => [])}) : {system: farmSys, source: 'vigente'};
    if (f.lotKey) o.lots.add(f.lotKey); else o.finca++;
    o.systems.add(rs.system); if (rs.source) o.sources.add(rs.source);
    if (f.severity?.source === 'tecnico' && f.severity.value) o.severities[f.severity.value] = (o.severities[f.severity.value] || 0) + 1;
    if (String(f.observedAt) > o.last) o.last = f.observedAt;
    if (!isFinal('hallazgo', f.status)) o.open++;
    byCat.set(f.category, o);
  }
  return [...byCat.values()].map(o => {
    const ids = new Set(o.findings.map(f => f.id));
    const recs = followups.filter(x => x.kind === 'recomendacion' && ids.has(x.findingId) && !x.removedFromVisit && !x.deletedAt);
    const recStates = recs.reduce((a, r) => { const s = stateOf('recomendacion', r.state); a[s] = (a[s] || 0) + 1; return a; }, {});
    const systems = [...o.systems].flatMap(x => x === 'mixto' ? ['riego', 'secano'] : [x]).filter(x => x !== 'no identificado');
    return {category: o.category, family: o.family, count: o.findings.length, ids: [...ids], lots: [...o.lots].sort(), fincaCompleta: o.finca,
      recurrence: o.dates.size, last: o.last, severities: o.severities, open: o.open,
      system: new Set(systems).size > 1 || o.systems.has('mixto') ? 'mixto' : systems[0] || 'no identificado', systemSource: o.sources.size > 1 ? 'mixta' : [...o.sources][0] || null, recommendations: recs.length, recStates};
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
  // La observación general ya va con su visita: `nested` la muestra aparte solo al filtrar por observaciones.
  for (const v of visits.filter(x => !x.deletedAt)) for (const o of observationsOf(v)) put({id: 'o:' + o.id, type: 'observacion', nested: !!o.general, at: o.at, registeredAt: o.at, lots: o.lots, finca: !o.lots.length, note: o.text, condition: o.condition, ref: {store: 'visits', id: v.id}, by: o.by});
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
export const EVENT_TYPES = {visita: 'Visita de campo', observacion: 'Observación', hallazgo: 'Hallazgo', atencion: 'Atención', recomendacion: 'Recomendación', solicitud: 'Solicitud', reserva: 'Reserva SIAGRI', entrega: 'Entrega',
  compromiso: 'Compromiso', seguimiento: 'Seguimiento', verificacion: 'Verificación', estado: 'Cambio de estado', actualizacion: 'Actualización', evidencia: 'Evidencias'};
/** Filtro de eventos: suerte (clave o «finca»), tipo, categoría y período. Un evento de finca completa NO se atribuye
 *  a cada suerte: aparece solo con el filtro «finca completa» o sin filtro de suerte. */
export function filterEvents(events, {lot = '', type = '', category = '', period = null} = {}) {
  const inP = period ? inPeriod(period) : () => true;
  return events.filter(e => (!lot || (lot === 'finca' ? e.finca : e.lots.includes(lot))) && (type ? e.type === type : !e.nested) && (!category || e.category === category) && inP(e.at));
}

/* ---------- Solicitudes y abastecimiento ---------- */
/** Consolidado por concepto y unidad de varias solicitudes. Los saldos se calculan POR SOLICITUD (R.requestSupply, que
 *  ya excluye reservas anuladas y nunca suma unidades distintas) y después se suman: el excedente de una solicitud o lo
 *  reservado/entregado de una solicitud sin cantidad determinada NUNCA compensa el pendiente de otra.
 *  - requested: Σ de las solicitudes con cantidad determinada (null si ninguna la tiene).
 *  - toReserve / balance: Σ de los saldos por solicitud con cantidad determinada.
 *  - toDeliver: Σ de lo reservado y aún no entregado, por solicitud.
 *  - excessReserved / excessDelivered: Σ de lo que superó lo solicitado en cada solicitud (se informa, no compensa).
 *  - undetermined: solicitudes de ese concepto y unidad sin cantidad determinada (su saldo no se puede calcular). */
export function supplyByConcept(requests) {
  const m = new Map();
  for (const s of requests.filter(x => x.kind === 'solicitud' && !x.deletedAt && !x.removedFromVisit)) for (const t of R.requestSupply(s)) {
    const o = m.get(t.key) || {key: t.key, name: t.name, unit: t.unit, requested: null, reserved: 0, delivered: 0, toReserve: 0, toDeliver: 0, balance: 0,
      excessReserved: 0, excessDelivered: 0, undetermined: [], requests: [], byRequest: []};
    o.reserved += t.reserved; o.delivered += t.delivered; o.toDeliver += t.toDeliver;
    if (t.requested === null) o.undetermined.push(s.id);
    else {
      o.requested = (o.requested || 0) + t.requested; o.toReserve += t.toReserve; o.balance += t.balance;
      o.excessReserved += Math.max(0, t.reserved - t.requested); o.excessDelivered += Math.max(0, t.delivered - t.requested);
    }
    if (!o.requests.includes(s.id)) o.requests.push(s.id);
    o.byRequest.push({id: s.id, requested: t.requested, reserved: t.reserved, delivered: t.delivered, toReserve: t.toReserve, toDeliver: t.toDeliver, balance: t.balance});
    m.set(t.key, o);
  }
  const r3 = n => round(n, 3);
  return [...m.values()].map(o => {
    const determined = o.byRequest.some(x => x.requested !== null);
    return {...o, requested: o.requested === null ? null : r3(o.requested), reserved: r3(o.reserved), delivered: r3(o.delivered), toDeliver: r3(o.toDeliver),
      toReserve: determined ? r3(o.toReserve) : null, balance: determined ? r3(o.balance) : null, excessReserved: r3(o.excessReserved), excessDelivered: r3(o.excessDelivered)};
  }).sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit));
}
/** Aclaración de una fila del consolidado: solicitudes sin cantidad determinada y excedentes (no compensan saldos). */
export function supplyNote(t, fmt = n => String(n)) {
  const u = t.unit ? ' ' + t.unit : '';
  return [t.undetermined?.length ? `${t.undetermined.length} solicitud${t.undetermined.length > 1 ? 'es' : ''} sin cantidad determinada (saldo no calculable)` : '',
    t.excessReserved > 0 ? `reservado por encima de lo solicitado: ${fmt(t.excessReserved)}${u}` : '',
    t.excessDelivered > 0 ? `entregado por encima de lo solicitado: ${fmt(t.excessDelivered)}${u}` : ''].filter(Boolean).join(' · ');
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
/** Actividad de una hacienda. «Última atención» = SOLO atención efectiva al productor: visita de campo (fecha de inicio)
 *  o atención registrada (fecha de atención). «Último registro» = cualquier registro (hallazgo, solicitud, compromiso,
 *  recomendación, evidencia), por su fecha de ocurrencia. Nunca se usa la fecha de actualización de un registro ni la
 *  de una fotografía como fecha de atención. */
export const ATTENTION_KINDS = {visita: 'Visita de campo', atencion: 'Atención al productor'};
export function activitySummary({visits = [], findings = [], followups = [], photos = []} = {}, {kindLabel = k => k} = {}) {
  let attention = null, record = null, n = 0;
  const seen = (at, kind, effective) => { if (!at) return; n++; const x = {at, kind};
    if (!record || String(at) > String(record.at)) record = x; if (effective && (!attention || String(at) > String(attention.at))) attention = x; };
  for (const v of visits) if (!v.deletedAt) seen(v.startedAt, ATTENTION_KINDS.visita, true);
  for (const f of findings) if (!f.deletedAt) seen(f.observedAt, f.visitId ? 'Hallazgo en visita' : 'Hallazgo de campo', false);
  for (const f of followups) if (!f.deletedAt && !f.removedFromVisit) seen(f.kind === 'atencion' ? f.attendedAt || f.createdAt : f.createdAt, f.kind === 'atencion' ? ATTENTION_KINDS.atencion : kindLabel(f.kind), f.kind === 'atencion');
  for (const p of photos) if (!p.deletedAt) seen(p.takenAt || p.addedAt, 'Evidencia', false);
  return {records: n, lastAttention: attention, lastRecord: record};
}

/** Estado de gestión de una hacienda en el catálogo. `stats`: {records, lastAttention, pending, overdue} con
 *  `lastAttention` de `activitySummary`. UX04-R3: «Sin atención registrada» se decide por `lastAttention` (visita
 *  formal o atención al productor), no por la existencia de registros: una foto, un hallazgo o una solicitud sueltos no
 *  son atención. Si los datos locales no se pudieron leer (`available: false`) el estado es «Sin registros disponibles»
 *  y nunca se afirma ausencia de atención. Los vencidos y pendientes reales tienen prioridad. */
export function producerStatus(stats, {available = true} = {}) {
  if (!available) return {key: 'sin-datos', label: 'Sin registros disponibles'};
  if (stats?.overdue) return {key: 'vencido', label: `${stats.overdue} vencido${stats.overdue > 1 ? 's' : ''}`};
  if (stats?.pending) return {key: 'pendiente', label: `${stats.pending} pendiente${stats.pending > 1 ? 's' : ''}`};
  if (!stats?.lastAttention) return {key: 'sin-atencion', label: 'Sin atención registrada'};
  return {key: 'al-dia', label: 'Sin pendientes'};
}
/** Filtro de situación del catálogo (UX04-R3). Con datos locales ilegibles ninguna situación se puede afirmar: el
 *  filtro no devuelve haciendas (en particular, no las presenta como «sin atención»). */
export const SITUATION_KEYS = ['con-registros', 'sin-atencion', 'pendientes', 'vencidos'];
export function matchesSituation(stats, situation, {available = true} = {}) {
  if (!situation) return true;
  if (!available) return false;
  if (situation === 'con-registros') return !!stats?.records;
  if (situation === 'sin-atencion') return !stats?.lastAttention;
  if (situation === 'pendientes') return !!stats?.pending;
  if (situation === 'vencidos') return !!stats?.overdue;
  return true;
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
export const SCOPE_TYPES = {visitas: 'Visitas de campo', hallazgos: 'Hallazgos', atenciones: 'Atenciones', recomendaciones: 'Recomendaciones', solicitudes: 'Solicitudes', compromisos: 'Compromisos', evidencias: 'Evidencias'};
/** Quien hizo o tiene a cargo el registro (filtro «Responsable»). */
export const peopleOf = r => [...new Set([typeof r.author === 'string' ? r.author : r.author?.name, r.responsible, r.followup?.responsible].map(v => String(v || '').trim()).filter(Boolean))];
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
    if (f.responsable && !peopleOf(r).includes(f.responsable)) return false;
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
