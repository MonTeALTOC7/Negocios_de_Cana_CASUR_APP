/* Reglas puras de seguimiento, agenda, alcance y cronología (sin interfaz ni almacenamiento: se prueban en Node).

   Principio rector: el seguimiento, la ejecución y la verificación de una recomendación son OPCIONALES. Emitir una
   recomendación, registrar un hallazgo o recibir una solicitud NO genera obligaciones para el técnico. Solo existen
   pendientes reales cuando:
     a) hay un COMPROMISO explícito (tipo «compromiso») sin estado final, o
     b) el usuario ACTIVÓ un seguimiento programado en un registro (`followup.active`).
   La «fecha requerida» de una solicitud es del productor: informa, no obliga al técnico ni vence.

   Seguimiento programado (opcional) en cualquier registro (hallazgo, recomendación, solicitud, atención, visita):
     followup = {active, dueDate, reason, responsible, priority, activatedAt, activatedBy,
                 doneAt, doneBy, doneNote, doneVisitId, cancelledAt, cancelledBy, cancelNote, history: [...]}
   Heredado (≤ 1.4): una recomendación con `dueDate` escrita por el técnico se interpreta como seguimiento programado
   (lo pidió una persona), sin reescribir el registro. Una solicitud con `dueDate` es «fecha requerida». */
import {stateOf, isFinal} from './catalog.js';
import {civilDate, civilAddDays} from './dates.js';

/** «Hoy» operativo: fecha civil de Managua (dates.js). */
export const today = (now = new Date()) => civilDate(now);
const kindOf = r => r?.kind || (r?.category !== undefined && r?.observedAt ? 'hallazgo' : r?.masterSnapshot || r?.lotSources ? 'visita' : null);

/** Plan de seguimiento vigente del registro, o null. Nunca se deduce de estados, fechas requeridas ni de la emisión. */
export function plannedFollowup(r) {
  if (!r || r.deletedAt || r.removedFromVisit) return null;
  const f = r.followup;
  if (f && typeof f === 'object') return f.active ? {...f, legacy: false} : null;
  // Heredado: recomendación con fecha escrita por el técnico y sin estado final.
  if (r.kind === 'recomendacion' && r.dueDate && !isFinal('recomendacion', r.state))
    return {active: true, dueDate: r.dueDate, reason: 'Fecha indicada en la recomendación (versión anterior)', responsible: r.responsible || '', priority: r.priority || null, legacy: true};
  return null;
}
/** Registro vivo. `deletedAt`: eliminado (recuperable); `removedFromVisit`: seguimiento quitado (forma ≤ 1.10.0). */
export const isLive = r => !!r && !r.deletedAt && !r.removedFromVisit;
/** Compromiso explícito sin estado final. */
export const isOpenCommitment = r => !!r && !r.deletedAt && !r.removedFromVisit && r.kind === 'compromiso' && !isFinal('compromiso', r.state);
/** ¿Genera un pendiente real para el técnico? */
export const isRealPending = r => isOpenCommitment(r) || !!plannedFollowup(r);
/** Fecha que vence (solo para pendientes reales). */
export const dueOf = r => plannedFollowup(r)?.dueDate || (isOpenCommitment(r) ? r.dueDate || '' : '');
export const isOverdue = (r, day = today()) => { const d = dueOf(r); return !!d && isRealPending(r) && d < day; };
/** Fecha requerida por el productor (solicitudes): informativa. */
export const requiredDateOf = r => r?.kind === 'solicitud' ? r.requiredDate || r.dueDate || '' : '';

/** Agenda: SOLO compromisos explícitos y seguimientos activados por el usuario, ordenados por fecha. */
export function agenda({findings = [], followups = [], visits = []} = {}, {day = today(), horizonDays = null} = {}) {
  const limit = horizonDays == null ? null : civilAddDays(day, horizonDays);
  const items = [];
  for (const [type, list] of [['hallazgo', findings], ['seguimiento', followups], ['visita', visits]]) for (const r of list) {
    if (!isRealPending(r)) continue;
    const due = dueOf(r);
    if (limit && due && due > limit) continue;
    items.push({type, kind: type === 'seguimiento' ? r.kind : type, id: r.id, record: r, due, overdue: !!due && due < day, plan: plannedFollowup(r), commitment: isOpenCommitment(r)});
  }
  return items.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
}

/* ---------- Agenda: modos de consulta (informe) ----------
   Ninguna opción crea pendientes: todas filtran la agenda real (compromisos explícitos y seguimientos activados).
   En «período», los vencidos con fecha ANTERIOR al período no se ocultan: se devuelven aparte (priorOverdue). */
export const AGENDA_MODES = {todos: 'Todos los pendientes reales', vencidos: 'Pendientes vencidos', periodo: 'Seguimientos del período', 'sin-fecha': 'Sin fecha programada'};
export function agendaSelect(items, {mode = 'todos', from = '', to = '9999-12-31'} = {}) {
  const m = AGENDA_MODES[mode] ? mode : 'todos';
  if (m === 'vencidos') return {mode: m, main: items.filter(i => i.overdue), priorOverdue: []};
  if (m === 'sin-fecha') return {mode: m, main: items.filter(i => !i.due), priorOverdue: []};
  if (m === 'periodo') return {mode: m, main: items.filter(i => i.due && i.due >= from && i.due <= to), priorOverdue: from ? items.filter(i => i.overdue && i.due < from) : []};
  return {mode: m, main: items, priorOverdue: []};
}

/* ---------- Operaciones puras sobre el plan (el modelo las persiste con rev e historial) ---------- */
const clean = v => String(v ?? '').trim();
export function activateFollowup(record, {dueDate = '', reason = '', responsible = '', priority = null} = {}, {by = '', at = new Date().toISOString()} = {}) {
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw Error('Fecha de seguimiento inválida');
  const prev = record.followup && typeof record.followup === 'object' ? record.followup : null;
  const plan = {active: true, dueDate, reason: clean(reason), responsible: clean(responsible), priority: priority || null, activatedAt: prev?.active ? prev.activatedAt : at, activatedBy: prev?.active ? prev.activatedBy : by,
    doneAt: null, doneBy: null, doneNote: '', doneVisitId: null, cancelledAt: null, cancelledBy: null, cancelNote: '',
    history: [...(prev?.history || []), {action: prev?.active ? 'reprogramado' : 'activado', at, by, dueDate, reason: clean(reason)}]};
  return {...record, followup: plan};
}
export function completeFollowup(record, {note = '', visitId = null} = {}, {by = '', at = new Date().toISOString()} = {}) {
  const prev = record.followup?.active ? record.followup : plannedFollowup(record);
  if (!prev) throw Error('Este registro no tiene un seguimiento programado activo.');
  const {legacy, ...base} = prev;
  return {...record, followup: {...base, active: false, doneAt: at, doneBy: by, doneNote: clean(note), doneVisitId: visitId,
    history: [...(base.history || []), {action: 'realizado', at, by, note: clean(note), visitId}]}};
}
export function cancelFollowup(record, {note = ''} = {}, {by = '', at = new Date().toISOString()} = {}) {
  const prev = record.followup?.active ? record.followup : plannedFollowup(record);
  if (!prev) throw Error('Este registro no tiene un seguimiento programado activo.');
  const {legacy, ...base} = prev;
  return {...record, followup: {...base, active: false, cancelledAt: at, cancelledBy: by, cancelNote: clean(note),
    history: [...(base.history || []), {action: 'sin seguimiento', at, by, note: clean(note)}]}};
}
/** Seguimientos realizados (para indicadores): planes cerrados como realizados. */
export const followupDone = r => !!r?.followup?.doneAt;

/* ---------- Alcance geográfico flexible ----------
   productor (toda la finca/productor) · suerte · suertes (varias) · punto (GPS sin suerte) · general (sin finca).
   El backend indexa una sola `lotKey`: con varias suertes se guarda `lotKeys` y `lotKey` queda en la primera. */
export const SCOPES = {productor: 'Productor / finca completa', suerte: 'Una suerte', suertes: 'Varias suertes', punto: 'Punto GPS', general: 'General (sin finca)'};
export function scopeOf(r) {
  if (!r) return {type: 'general', lotKeys: []};
  const keys = Array.isArray(r.lotKeys) && r.lotKeys.length ? [...new Set(r.lotKeys)] : r.lotKey ? [r.lotKey] : [];
  const declared = typeof r.scope === 'object' && r.scope ? r.scope.type : null;
  if (!r.producer?.code && !r.producerCode) return {type: 'general', lotKeys: []};
  if (declared === 'punto' && !keys.length) return {type: 'punto', lotKeys: [], point: r.scope.point || null};
  return {type: keys.length > 1 ? 'suertes' : keys.length ? 'suerte' : 'productor', lotKeys: keys};
}
export function withScope(record, {type, lotKeys = [], point = null}) {
  const keys = [...new Set(lotKeys.filter(Boolean))];
  if (type === 'suerte' && keys.length !== 1) throw Error('Elegí una suerte.');
  if (type === 'suertes' && keys.length < 2) throw Error('Elegí al menos dos suertes.');
  if (!SCOPES[type]) throw Error('Alcance no admitido: ' + type);
  const lots = type === 'suerte' || type === 'suertes';
  return {...record, scope: {type, ...(type === 'punto' && point ? {point} : {})}, lotKeys: lots ? keys : [], lotKey: lots ? keys[0] : null};
}
export const scopeLabel = (r, lotNum = k => String(k).split('|')[1]) => {
  const s = scopeOf(r);
  return s.type === 'suertes' ? 'Suertes ' + s.lotKeys.map(lotNum).join(', ') : s.type === 'suerte' ? 'Suerte ' + lotNum(s.lotKeys[0]) : s.type === 'punto' ? 'Punto GPS' : s.type === 'general' ? 'General' : 'Finca completa';
};

/* ---------- Vínculos explícitos (sin duplicar ni convertir) ----------
   Un vínculo cambia solo el campo de relación (`visitId`, `findingId`, `followupId`) del registro existente: el id,
   las fechas, el autor y las fotos se conservan. Cada cambio queda en `linkHistory`. */
export function link(record, field, value, {by = '', at = new Date().toISOString(), note = ''} = {}) {
  if (!['visitId', 'findingId', 'followupId', 'attentionId', 'followupOf', 'relatedTo'].includes(field)) throw Error('Vínculo no admitido: ' + field);
  const from = record[field] ?? null, to = value || null;
  if (from === to) return null;   // la observación de una foto es de SU visita: sin ese vínculo, se quita
  return {...record, [field]: to, ...(field === 'visitId' && record.observationId ? {observationId: null} : {}), linkHistory: [...(record.linkHistory || []), {field, from, to, at, by, note}]};
}
/** Un registro de un productor solo se vincula con otro del MISMO productor (o se identifica con el del destino). */
export function canLink(record, target) {
  const a = record?.producer?.code || record?.producerCode || null, b = target?.producer?.code || target?.producerCode || null;
  if (!b) return {ok: false, reason: 'El destino no tiene productor.'};
  if (a && a !== b) return {ok: false, reason: 'Pertenecen a productores distintos.'};
  return {ok: true, adopt: !a};
}

/* ---------- Cronología flexible ----------
   Lo que realmente ocurrió, en orden; sin etapas supuestas ni barra «Observado → … → Verificado». */
/** Nota de una entrada del historial. Las que no son un cambio de estado llevan `event` (su título); la nota lo repite al
 *  inicio porque las versiones anteriores solo muestran la nota. */
export const eventNote = h => { const n = h.note || ''; return h.event && n.startsWith(h.event + ': ') ? n.slice(h.event.length + 2) : n; };
export function chronology(finding, {followups = [], photos = [], visits = []} = {}) {
  const ev = []; photos = photos.filter(isLive);
  if (!finding) return ev;
  ev.push({at: finding.observedAt || finding.createdAt, type: 'hallazgo', label: 'Hallazgo registrado', id: finding.id});
  for (const h of (finding.history || []).slice(1)) ev.push({at: h.at, type: 'estado', label: h.event || (h.state ? `Estado: ${stateOf('hallazgo', h.state)}` : 'Actualización'), note: eventNote(h), by: h.by || ''});
  for (const f of followups.filter(x => x.findingId === finding.id && isLive(x))) {
    ev.push({at: f.createdAt, type: f.kind, label: ({recomendacion: 'Recomendación emitida', solicitud: 'Solicitud recibida', compromiso: 'Compromiso acordado', atencion: 'Atención al productor'})[f.kind] || 'Registro', text: f.text || '', id: f.id});
    for (const h of (f.history || []).slice(1)) ev.push({at: h.at, type: 'estado', label: `${({recomendacion: 'Recomendación', solicitud: 'Solicitud', compromiso: 'Compromiso'})[f.kind] || 'Registro'}: ${h.event ? h.event.toLowerCase() : stateOf(f.kind, h.state)}`, note: eventNote(h), id: f.id});
  }
  for (const rec of [finding, ...followups.filter(x => x.findingId === finding.id)]) for (const h of rec.followup?.history || [])
    ev.push({at: h.at, type: 'seguimiento', label: ({activado: 'Seguimiento programado', reprogramado: 'Seguimiento reprogramado', realizado: 'Seguimiento realizado', 'sin seguimiento': 'Seguimiento retirado'})[h.action] || 'Seguimiento', note: [h.dueDate ? 'para el ' + h.dueDate : '', h.reason || h.note || ''].filter(Boolean).join(' · ')});
  for (const v of visits.filter(x => x.followupOf === finding.id)) ev.push({at: v.startedAt, type: 'visita', label: 'Visita de seguimiento', id: v.id});
  const ph = photos.filter(p => p.findingId === finding.id);
  if (ph.length) { const first = ph.reduce((a, p) => (p.takenAt || p.addedAt) < (a.takenAt || a.addedAt) ? p : a); ev.push({at: first.takenAt || first.addedAt, type: 'evidencia', label: `${ph.length} evidencia${ph.length === 1 ? '' : 's'} fotográfica${ph.length === 1 ? '' : 's'}`}); }
  return ev.filter(e => e.at).sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
export {kindOf};

/* ---------- Indicadores sin doble conteo ----------
   Cada registro cuenta UNA vez en su propia categoría: una atención por teléfono no es visita de campo; un hallazgo
   de una visita no suma otra visita; una solicitud asociada a una atención sigue siendo una solicitud. Productores,
   fincas y suertes se cuentan como conjuntos únicos sobre todos los registros del período. */
export function indicators({visits = [], findings = [], followups = [], photos = []} = {}, {from = '', to = '9999', day = today()} = {}) {
  // Período por fecha civil de Managua (un registro de las 7:00 p. m. pertenece a ese día, no al siguiente en UTC).
  const inP = iso => { const d = civilDate(iso || ''); return !!d && d >= String(from).slice(0, 10) && d.slice(0, to.length) <= to; };
  visits = visits.filter(isLive); findings = findings.filter(isLive); photos = photos.filter(isLive);   // lo eliminado no cuenta
  const fu = followups.filter(isLive), V = visits.filter(v => inP(v.startedAt)), H = findings.filter(f => inP(f.observedAt)), P = photos.filter(p => inP(p.takenAt || p.addedAt));
  const A = fu.filter(f => f.kind === 'atencion' && inP(f.attendedAt || f.createdAt)), REC = fu.filter(f => f.kind === 'recomendacion' && inP(f.createdAt)), SOL = fu.filter(f => f.kind === 'solicitud' && inP(f.createdAt));
  const managed = fu.filter(f => f.kind === 'solicitud' && (f.history || []).some(h => inP(h.at) && h.state && stateOf('solicitud', h.state) !== 'Solicitada'));
  const producers = new Set(), lots = new Set();
  for (const r of [...V, ...H, ...P, ...A, ...REC, ...SOL]) { const c = r.producer?.code || r.producerCode; if (c) producers.add(String(c)); for (const k of r.lotKeys?.length ? r.lotKeys : r.lotKey ? [r.lotKey] : []) lots.add(k); }
  const all = [...findings, ...fu, ...visits], plans = all.flatMap(r => (r.followup?.history || []).map(h => ({...h, r})));
  return {
    fieldVisits: V.length,
    attentionsOther: A.filter(a => a.medium && a.medium !== 'Campo').length,
    attentionsField: A.filter(a => !a.medium || a.medium === 'Campo').length,
    producers: producers.size, farms: producers.size,   // en el Maestro la finca se identifica por el código del productor
    lots: lots.size, findings: H.length, evidences: P.length,
    recommendations: REC.length, requestsReceived: SOL.length, requestsManaged: managed.length,
    reservations: SOL.reduce((n, s) => n + (Array.isArray(s.reservations) ? s.reservations.filter(x => x?.number && !x.annulledAt && !x.removedAt).length : 0), 0),
    followupsScheduled: plans.filter(h => ['activado', 'reprogramado'].includes(h.action) && inP(h.at)).map(h => h.r.id).filter((x, i, a) => a.indexOf(x) === i).length,
    followupsDone: plans.filter(h => h.action === 'realizado' && inP(h.at)).length,
    realPending: all.filter(isRealPending).length,
    overdue: all.filter(r => isOverdue(r, day)).length,
  };
}

/* ---------- Solicitudes con varios conceptos ----------
   items = [{type, code, name, source: 'catalogo'|'manual', labor, quantity, unit, area, notes}]. Un registro de una
   sola línea (≤ 1.4: category, product, quantity, unit, area) se lee como un concepto, sin reescribirse. */
export function itemsOf(r) {
  if (Array.isArray(r?.items) && r.items.length) return r.items;
  if (r?.kind !== 'solicitud' || !(r.product || r.quantity || r.area)) return [];
  return [{type: r.category || null, code: null, name: r.product || '', source: r.product ? 'manual' : null, quantity: r.quantity ?? null, unit: r.quantity ? r.unit || '' : '', area: r.area ?? null, legacy: true}];
}
/** Normaliza un concepto: el nombre exacto de un producto del catálogo conserva su código; lo demás queda «manual». */
export function normalizeItem(item, catalog = []) {
  const name = String(item?.name || '').replace(/\s+/g, ' ').trim();
  const hit = item?.code ? catalog.find(p => p.code === item.code) : catalog.find(p => p.name.toLowerCase() === name.toLowerCase());
  const q = item?.quantity === '' || item?.quantity == null ? null : Number(item.quantity), a = item?.area === '' || item?.area == null ? null : Number(item.area);
  if (q !== null && !(q >= 0)) throw Error('Cantidad inválida en «' + (name || 'concepto') + '»');
  if (a !== null && !(a >= 0)) throw Error('Área inválida en «' + (name || 'concepto') + '»');
  return {type: item?.type || null, code: hit ? hit.code : null, name: hit ? hit.name : name, source: hit ? 'catalogo' : name ? 'manual' : null,
    labor: item?.labor || null, quantity: q, unit: q !== null ? item?.unit || '' : '', area: a, notes: String(item?.notes || '').trim()};
}
/** Resumen legible de los conceptos de una solicitud. */
export const itemsSummary = (items, typeLabel = t => t || '') => items.map(i => [i.name || typeLabel(i.type), i.quantity !== null && i.quantity !== undefined ? `${i.quantity} ${i.unit || ''}`.trim() : '', i.area ? `${i.area} ha` : ''].filter(Boolean).join(' · ')).join('; ');
/** Reservas documentadas (número de reserva SIAGRI); varias por solicitud. Las entregas parciales se suman aparte. */
export const reservationsOf = r => Array.isArray(r?.reservations) ? r.reservations.filter(x => x && !x.removedAt) : [];

/* ---------- Reservas y entregas SIAGRI (registro manual; sin integración automática) ----------
   Una solicitud puede tener varias reservas (número de SIAGRI) y cada reserva varias entregas parciales.
   Solicitud ≠ reserva ≠ entrega ≠ ejecución agronómica: cada una tiene su propio dato y nada se deduce de otra. */
const itemKey = i => i?.code ? 'c:' + i.code : 'n:' + String(i?.name || '').trim().toLowerCase();
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const has = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
/** Unidad normalizada para comparar (nunca se suman unidades distintas). */
export const unitKey = u => { const t = String(u || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\.$/, ''); return /^(ha|hectareas?|has)$/.test(t) ? 'ha' : t; };
/** Medida de un concepto (1.6.3): la cantidad con su unidad; si no tiene cantidad pero sí área (labores medidas por
 *  superficie: «Aplicación aérea de madurante, 3.5 ha»), el área en hectáreas. */
export function measureOf(it) {
  if (has(it?.quantity)) return {quantity: num(it.quantity), unit: it.unit || ''};
  if (has(it?.area)) return {quantity: num(it.area), unit: 'ha', byArea: true};
  return {quantity: null, unit: it?.unit || ''};
}
/** Unidad que corresponde a un concepto de reserva/entrega guardado sin unidad (registros anteriores a 1.6.3): la del
 *  concepto solicitado con el mismo nombre/código, si es una sola. Solo para mostrar: no reescribe nada. */
function unitHints(r, res = null) {
  const m = new Map(), put = (map, it, u) => { if (!u) return; const k = itemKey(it); map.set(k, map.has(k) && map.get(k) !== u ? null : u); };
  for (const it of itemsOf(r || {})) put(m, it, measureOf(it).unit);
  // La unidad de la propia reserva prevalece para sus entregas guardadas sin unidad.
  if (res) { const own = new Map(); for (const it of res.items || []) put(own, it, it.unit); for (const [k, u] of own) if (u) m.set(k, u); }
  return m;
}
const unitOf = (it, hints) => it?.unit || hints?.get(itemKey(it)) || '';
const lineKey = (it, hints) => itemKey(it) + '|' + unitKey(unitOf(it, hints));
/** Totales por concepto y unidad de una reserva: reservado, entregado y pendiente. `r` (la solicitud) completa la
 *  unidad de los conceptos guardados sin ella. */
export function reservationTotals(res, r = null) {
  const m = new Map(), hints = unitHints(r, res);
  const add = (it, field) => { const k = lineKey(it, hints), o = m.get(k) || {key: k, code: it.code || null, name: it.name || '', unit: unitOf(it, hints), reserved: 0, delivered: 0}; o[field] += num(it.quantity); m.set(k, o); };
  for (const it of res?.items || []) add(it, 'reserved');
  for (const d of (res?.deliveries || []).filter(d => !d.removedAt)) for (const it of d.items || []) add(it, 'delivered');
  return [...m.values()].map(o => ({...o, reserved: round3(o.reserved), delivered: round3(o.delivered), pending: round3(Math.max(0, o.reserved - o.delivered))}));
}
const round3 = n => Math.round(n * 1000) / 1000;
/** Estado de una reserva, calculado (no se guarda): Reservada · Entregada parcialmente · Entregada · Anulada. */
export function reservationState(res, r = null) {
  if (res?.annulledAt) return 'Anulada';
  const t = reservationTotals(res, r), delivered = t.some(x => x.delivered > 0);
  if (t.length && t.every(x => x.reserved > 0 && x.delivered >= x.reserved)) return 'Entregada';
  return delivered ? 'Entregada parcialmente' : 'Reservada';
}
/** Valida una entrega frente a lo pendiente de su reserva: no se entrega más de lo reservado, ni conceptos ajenos, ni
 *  en otra unidad. */
export function validateDelivery(res, items, r = null) {
  if (res?.annulledAt) throw Error('La reserva está anulada.');
  const list = (items || []).filter(i => num(i.quantity) > 0); if (!list.length) throw Error('Indicá al menos una cantidad entregada.');
  const hints = unitHints(r, res), pend = new Map(reservationTotals(res, r).map(t => [t.key, t]));
  for (const it of list) {
    const t = pend.get(lineKey(it, hints)); if (!t) throw Error(`«${it.name || it.code}»${it.unit ? ` en ${it.unit}` : ''} no está en la reserva.`);
    if (num(it.quantity) > t.pending + 1e-9) throw Error(`«${t.name}»: se entregan ${num(it.quantity)} ${t.unit} y quedan ${t.pending} ${t.unit} pendientes.`.replace(/ +/g, ' '));
  }
  return list.map(i => ({code: i.code || null, name: i.name || '', unit: i.unit || '', quantity: num(i.quantity)}));
}
/** Abastecimiento de una solicitud por concepto y unidad: solicitado, reservado (sin anuladas), entregado y los tres
 *  saldos: por reservar (solicitado − reservado), por entregar de las reservas (reservado − entregado) y saldo total de
 *  la solicitud (solicitado − entregado). Unidades distintas quedan en filas distintas: nunca se suman. */
export function requestSupply(r) {
  const m = new Map(), hints = unitHints(r);
  const row = (key, name, unit) => ({key, name, unit, requested: null, reserved: 0, delivered: 0});
  for (const it of itemsOf(r)) {
    const ms = measureOf(it), k = itemKey(it) + '|' + unitKey(ms.unit), o = m.get(k) || row(k, it.name || '', ms.unit);
    if (ms.quantity !== null) o.requested = (o.requested || 0) + ms.quantity; m.set(k, o);
  }
  for (const res of reservationsOf(r).filter(x => !x.annulledAt)) for (const t of reservationTotals(res, r)) {
    const o = m.get(t.key) || row(t.key, t.name, t.unit); o.reserved += t.reserved; o.delivered += t.delivered; m.set(t.key, o);
  }
  return [...m.values()].map(o => {
    const requested = o.requested === null ? null : round3(o.requested), reserved = round3(o.reserved), delivered = round3(o.delivered);
    return {...o, requested, reserved, delivered, toReserve: requested === null ? null : round3(Math.max(0, requested - reserved)),
      toDeliver: round3(Math.max(0, reserved - delivered)), balance: requested === null ? null : round3(Math.max(0, requested - delivered))};
  });
}
