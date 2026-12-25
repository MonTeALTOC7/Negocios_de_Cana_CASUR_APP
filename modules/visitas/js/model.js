/* Reglas de negocio de Visitas (sin interfaz).
   Conceptos separados, nunca mezclados:
     1. Ubicación física del dispositivo (gps.fix)          4. Ubicación de cada foto/hallazgo (con procedencia)
     2. Suerte detectada por GPS (gps.detected)              5. Selección manual (destino fijado por el técnico)
     3. Finca/suerte OBJETO del registro (target)
   UX05 F1 (decisión D4): la ubicación actual confiable es el destino predeterminado. Solo la reemplaza un destino
   EXPLÍCITO: el que el técnico fijó (vigente 4 h) o el del registro, suerte o mapa desde donde abrió el formulario. Una
   selección anterior nunca decide sola: se muestra rotulada y hay que tocarla. Si el destino explícito contradice al
   GPS, se pide confirmación antes de guardar (views-main.js `confirmPlace`). */
import * as store from './store.js';
import {civilDate, sameCivilDay} from './dates.js';
import {maestro, snapshotFor, snapshotRecord, refreshMaestro, snapshotRecordOf, withLotRecord} from './maestro.js';
import {gps, latestFix, reliableLot} from './geo.js';
import {phenology} from './agro.js';
import {STATES, category} from './catalog.js';
import * as R from './rules.js';
import {communication} from './ficha-data.js';
import * as E from './edits.js';
import * as T from './trash.js';
import {compactHistory} from './annotations.js';
import {lotGap} from './relations.js';
import {RECORD_SAFE_BYTES} from './snapshot.js';

export const nowIso = () => new Date().toISOString();
const sameDay = (a, b) => sameCivilDay(a, b);   // mismo día civil de Managua (no el día UTC)
/** Creación idempotente: si el identificador ya existe, devuelve el registro existente y no escribe nada. */
async function createOnce(storeName, value) {
  return await store.update(storeName, value.id, cur => cur ? null : value) || store.get(storeName, value.id);
}

/** Cambia un registro VIVO. Uno que está en la papelera no se modifica sin que nadie lo note: primero se recupera. */
const inTrash = (storeName, rec) => Object.assign(Error('Este registro está en la papelera. Recuperalo para seguir trabajando en él.'), {code: 'DELETED', store: storeName, id: rec.id, current: rec});
export const alter = (storeName, id, fn) => store.update(storeName, id, cur => { if (cur && !R.isLive(cur)) throw inTrash(storeName, cur); return fn(cur); });
/** Para las pantallas: el registro vivo, o un error que lleva a su ficha de recuperación. */
export async function getLive(storeName, id, missing = 'El registro no existe en este teléfono.') {
  const rec = await store.get(storeName, id); if (!rec) throw Error(missing); if (!R.isLive(rec)) throw inTrash(storeName, rec); return rec;
}

/* ---------- Destino del registro ---------- */
/** Vigencia de un destino fijado a mano (también el que quedó de 1.10.0). Es un mecanismo complementario: nunca una prioridad sobre el GPS. */
export const PIN_MS = 4 * 3600000;
let target = null;   // {farmCode, lotKey|null, source: 'manual', at}
export async function loadTarget() { target = await store.getSetting('target', null); return target; }
export async function setManualTarget(farmCode, lotKey = null) { target = farmCode ? {farmCode, lotKey, source: 'manual', at: nowIso()} : null; await store.setSetting('target', target); return target; }
export const clearTarget = () => setManualTarget(null);
/** 'vigente' · 'vencido' (hace más de 4 h: es historia, ya no decide) · null. */
export function pinState(t = target, now = Date.now()) {
  if (!t?.farmCode) return null;
  const age = now - Date.parse(t.at || 0); return age >= 0 && age <= PIN_MS ? 'vigente' : 'vencido';
}
/**
 * Destino de un registro nuevo. `context`: {farmCode, lotKey} explícito de la pantalla de origen (no se guarda).
 * Devuelve {farmCode, farm, lotKey, record, source: 'contexto'|'manual'|'gps'|null, detected, discrepancy, pin, previous}.
 * `detected` es siempre la ubicación FÍSICA actual (o null); `previous`, la selección que ya no decide sola.
 */
export async function resolveTarget({context = null} = {}) {
  const {reader, byLotCode} = await maestro(), lotId = reliableLot();
  const det = lotId ? byLotCode.get(lotId) || null : null;
  const detected = det ? {farmCode: det.identity.farmCode, lotKey: det.key, record: det} : null;
  const pin = pinState(), chosen = context?.farmCode ? {...context, source: 'contexto'} : pin === 'vigente' ? {...target, source: 'manual'} : null;
  const previous = target && pin !== 'vigente' && reader.farm(target.farmCode) ? {farmCode: target.farmCode, farm: reader.farm(target.farmCode), lotKey: target.lotKey, record: target.lotKey ? reader.byKey(target.lotKey) : null, at: target.at || null} : null;
  const base = {detected, pin, pinnedAt: pin === 'vigente' ? target.at : null, previous};
  if (chosen) {
    const rec = chosen.lotKey ? reader.byKey(chosen.lotKey) : null, farm = reader.farm(chosen.farmCode);
    const discrepancy = detected && (detected.farmCode !== chosen.farmCode ? 'farm' : chosen.lotKey && detected.lotKey !== chosen.lotKey ? 'lot' : null);
    return {...base, farmCode: chosen.farmCode, farm, lotKey: chosen.lotKey || null, record: rec, source: chosen.source, discrepancy: discrepancy || null};
  }
  if (detected) return {...base, farmCode: detected.farmCode, farm: reader.farm(detected.farmCode), lotKey: detected.lotKey, record: det, source: 'gps', discrepancy: null};
  return {...base, farmCode: null, farm: null, lotKey: null, record: null, source: null, discrepancy: null};
}
/** Suertes posibles cuando la lectura es imprecisa o cae en un lindero: se ofrecen, nunca se asignan solas. */
export async function nearbyLots(max = 3) {
  if (reliableLot() || !latestFix(60000)) return [];
  const {byLotCode} = await maestro();
  return gps.candidates.map(c => ({record: byLotCode.get(c.lotId), inside: c.inside, edge: Math.round(c.edge)})).filter(c => c.record).slice(0, max);
}
/** Última suerte atendida por este técnico (registros guardados, no selecciones). Solo informa. */
export async function lastAttended() {
  const [visits, findings, followups, me] = await Promise.all([store.all('visits'), store.all('findings'), store.all('followups'), author()]);
  const by = r => (typeof r.author === 'string' ? r.author : r.author?.name) || r.history?.[0]?.by || '';
  const list = [...visits.map(v => ({r: v, producer: v.producer, lotKey: v.lotKeys?.length ? v.lotKeys[v.lotKeys.length - 1] : null})),
    ...findings.map(f => ({r: f, producer: f.producer, lotKey: f.lotKey})), ...followups.map(f => ({r: f, producer: f.producer, lotKey: f.lotKey}))]
    .filter(x => R.isLive(x.r) && x.producer?.code && x.lotKey && (!me || !by(x.r) || by(x.r) === me));
  const last = list.sort((a, b) => String(b.r.createdAt).localeCompare(String(a.r.createdAt)))[0];
  return last ? {farmCode: last.producer.code, name: last.producer.name, lotKey: last.lotKey, at: last.r.createdAt} : null;
}

/* ---------- Visitas ---------- */
export async function author() { return store.getSetting('author', ''); }
/** Cambia el nombre del técnico en este teléfono. El anterior se recuerda: lo que registró con él sigue siendo suyo. */
export async function setAuthor(name, more = {}) {   // `more`: otros ajustes, guardados en la misma operación
  const old = await author(), next = String(name || '').trim(), past = await store.getSetting('authorNames', []);
  const at = nowIso(), set = {...more, ...(old && old !== next && !past.includes(old) ? {authorNames: [...past, old].slice(-10)} : {}), author: next};
  await store.putMany(Object.entries(set).map(([key, value]) => ['settings', {key, value, updatedAt: at}]));
}
export async function openVisits() { return (await store.all('visits')).filter(v => v.status === 'abierta' && !v.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
/** Crea una visita (manual, retrospectiva o desde la detección GPS). La instantánea del Maestro se toma ahora. */
export async function createVisit({farmCode, lotKeys = [], scope = lotKeys.length ? 'suertes' : 'finca', startedAt = nowIso(), lotSource = 'manual', followupOf = null, id = null, notes = '', condition = ''}) {
  await refreshMaestro();
  const {reader, resolution} = await maestro(), farm = reader.farm(farmCode);
  if (!farm) throw Error('Productor o finca no encontrado en el Maestro');
  const visit = {id: id || store.newId('visita'), schema: 2, status: 'abierta', rev: 1, createdAt: nowIso(), updatedAt: nowIso(), startedAt, closedAt: null,
    author: {name: await author()}, producer: {code: farm.code, name: farm.name, zone: farm.zone}, scope, lotKeys: [...new Set(lotKeys)],
    lotSources: Object.fromEntries(lotKeys.map(k => [k, lotSource])), general: String(notes || '').trim() ? {notes: String(notes).trim()} : {}, ...(condition ? {condition} : {}), masterSnapshot: snapshotFor(reader, resolution, farm.code, {scope, lotKeys}),
    deviceStart: latestFix(60000) ? {...latestFix(60000)} : null, followupOf, revisions: []};
  delete visit.deviceStart?.t;
  return createOnce('visits', visit);
}
/** Visita abierta del mismo productor y día; si no existe, se crea. La suerte se incorpora sin tocar lo anterior. */
export async function ensureVisit(farmCode, lotKey, lotSource) {
  const today = nowIso();
  let v = (await openVisits()).find(x => x.producer?.code === farmCode && sameDay(x.startedAt, today));
  if (!v) return createVisit({farmCode, lotKeys: lotKey ? [lotKey] : [], lotSource});
  if (lotKey && !v.lotKeys.includes(lotKey)) v = await addLotToVisit(v.id, lotKey, lotSource);
  return v;
}
export async function addLotToVisit(visitId, lotKey, lotSource = 'manual') {
  const {reader} = await maestro();
  return alter('visits', visitId, cur => {
    if (cur.lotKeys.includes(lotKey)) return null;
    // Si la suerte no estaba completa en la instantánea, se agrega desde el Maestro vigente (con su propia procedencia).
    const next = {...cur, scope: 'suertes', lotKeys: [...cur.lotKeys, lotKey], lotSources: {...cur.lotSources, [lotKey]: lotSource}, masterSnapshot: withLotRecord(cur.masterSnapshot, reader, lotKey), updatedAt: nowIso(), rev: cur.rev + 1};
    if (cur.status === 'cerrada') next.revisions = [...(cur.revisions || []), {rev: cur.rev + 1, at: nowIso(), changed: ['lotKeys'], afterClose: true, reason: 'Suerte agregada', previous: {lotKeys: cur.lotKeys, scope: cur.scope}}];
    return next;
  }).then(async r => r || store.get('visits', visitId));
}
/** Guarda una visita. Si está CERRADA, la edición se permite y queda trazada: qué cambió, valores previos, quién, cuándo
    y el motivo (opcional). La visita no se reabre ni pierde su fecha de cierre. */
export async function saveVisit(visit, baseRev, {reason = ''} = {}) {
  const cur = await store.get('visits', visit.id), by = await author();
  let next = {...visit, updatedAt: nowIso()};
  if (cur && (cur.status === 'cerrada' || settled(cur))) {
    const changed = E.diffKeys(cur, next, ['startedAt', 'scope', 'lotKeys', 'general', 'condition', 'observationList', 'author', 'medium', 'followup']), closed = cur.status === 'cerrada';
    if (changed.length) next = E.withRevision(cur, next, {by: by || next.author?.name || '', at: nowIso(), changed, reason, extra: closed ? {afterClose: true} : {}});
  }
  return store.putChecked('visits', E.assertFits('visits', next), baseRev);
}
export async function closeVisit(id) { return alter('visits', id, cur => ({...cur, status: 'cerrada', closedAt: nowIso(), updatedAt: nowIso(), rev: cur.rev + 1})); }
/** Agrega, cambia o quita una observación de la visita (por suerte o general, con su condición). Lo anterior queda en el
 *  historial. `text` vacío = quitarla. */
export async function saveVisitObservation(visitId, {id = null, text = '', condition = '', lotKey = null, at: when = null, by: who = null}) {
  const by = await author(), at = nowIso(), oid = id || store.newId('obs'), clean = String(text).trim();
  return alter('visits', visitId, cur => {
    if (!cur || !R.isLive(cur)) throw Error('La visita ya no está vigente.');
    const list = cur.observationList || [], old = list.find(o => o.id === oid); if (!old && !clean) return null;
    const item = {...(old || {id: oid, at: when || at, by: who || by}), text: clean, condition: condition || '', lotKey: lotKey || null}, next = !clean ? list.filter(o => o.id !== oid) : old ? list.map(o => o.id === oid ? item : o) : [...list, item];
    if (JSON.stringify(next) === JSON.stringify(list)) return null;
    const closed = cur.status === 'cerrada', value = {...cur, observationList: next};
    return E.assertFits('visits', {...(old || closed ? E.withRevision(cur, value, {by, at, changed: ['observationList'], extra: closed ? {afterClose: true} : {}}) : value), updatedAt: at, rev: (cur.rev || 0) + 1});
  });
}
export async function reopenVisit(id) { return alter('visits', id, cur => ({...cur, status: 'abierta', updatedAt: nowIso(), rev: cur.rev + 1, revisions: [...(cur.revisions || []), {rev: cur.rev + 1, at: nowIso(), changed: ['status'], previous: {status: 'cerrada'}}]})); }
export function recordOf(visit, lotKey) { return snapshotRecordOf(visit?.masterSnapshot, lotKey); }
export {LOCAL_VISIT_FIELDS, RECORD_SAFE_BYTES, visitBytes, needsSnapshotCompaction, compactVisit, repairOversizedVisits} from './snapshot.js';
/** Visita sin productor: borrador heredado de VC01 («Nueva visita» la creaba vacía). Se conserva y se puede completar. */
export const isIncompleteVisit = v => !v?.producer?.code;
export async function completeVisitProducer(id, farmCode, lotKeys = []) {
  const {reader, resolution} = await maestro(), farm = reader.farm(farmCode); if (!farm) throw Error('Productor no encontrado en el Maestro');
  return alter('visits', id, cur => ({...cur, producer: {code: farm.code, name: farm.name, zone: farm.zone}, masterSnapshot: cur.masterSnapshot || snapshotFor(reader, resolution, farm.code, {scope: lotKeys.length ? 'suertes' : cur.scope || 'finca', lotKeys: lotKeys.length ? lotKeys : cur.lotKeys || []}),
    lotKeys: lotKeys.length ? lotKeys : cur.lotKeys || [], scope: lotKeys.length ? 'suertes' : cur.scope || 'finca', updatedAt: nowIso(), rev: cur.rev + 1,
    revisions: [...(cur.revisions || []), {rev: cur.rev + 1, at: nowIso(), changed: ['producer'], previous: {producer: null}}]}));
}

/* ---------- Contexto propio de cada registro (v3) ----------
   Un hallazgo, una foto o un seguimiento lleva su productor, su suerte y la instantánea agronómica de esa suerte al
   registrarse. La visita es OPCIONAL: si existe, el contexto sale de ella; si no, del Maestro vigente. */
export const producerOf = x => x?.producer?.code ? x.producer : null;
export const isUnidentified = x => !producerOf(x);
export async function contextFor(farmCode, lotKey = null) {
  if (!farmCode) return {producer: null, lotKey: null, record: null, dataVersion: null};
  const {reader} = await maestro(), farm = reader.farm(farmCode);
  if (!farm) throw Error('Productor no encontrado en el Maestro');
  const r = lotKey ? reader.byKey(lotKey) : null;
  return {producer: {code: farm.code, name: farm.name, zone: farm.zone}, lotKey: r ? r.key : null, record: snapshotRecord(r), dataVersion: reader.version().dataVersion};
}
const contextOfVisit = (visit, lotKey) => ({producer: {...visit.producer}, lotKey, record: recordOf(visit, lotKey), dataVersion: visit.masterSnapshot?.dataVersion ?? null});

/* ---------- Hallazgos ---------- */
/** Crea un hallazgo. Con `visit` queda vinculado a esa visita; sin ella es un hallazgo de campo INDEPENDIENTE, con su
    propio contexto (`context` de contextFor). Nunca se crea una visita para sostenerlo. */
export async function createFinding({visit = null, context = null, lotKey = null, categoryId, observation = '', details = {}, severity = null, gpsFix = null, observedAt = nowIso(), draft = false, id = null}) {
  const ctx = visit ? contextOfVisit(visit, lotKey) : context || {producer: null, lotKey: null, record: null, dataVersion: null};
  const ph = phenology(ctx.record, observedAt);
  const loc = gpsFix ? {lat: gpsFix.lat, lon: gpsFix.lon, accuracy: gpsFix.accuracy, at: gpsFix.at, source: 'device'} : {source: 'none'};
  const f = {id: id || store.newId('hallazgo'), schema: 3, visitId: visit?.id || null, producer: ctx.producer, producerCode: ctx.producer?.code ?? null, lotKey: ctx.lotKey,
    record: ctx.record, dataVersion: ctx.dataVersion, author: await author(), category: categoryId, createdAt: nowIso(), updatedAt: nowIso(), rev: 1,
    observedAt, observation, details, severity, gps: loc, phenology: ph?.stage ? {computed: ph.stage, ageDays: ph.ageDays, type: ph.type, corrected: null} : null,
    status: STATES.hallazgo[0], draft: draft || !ctx.producer, history: [{state: STATES.hallazgo[0], at: nowIso(), note: ''}]};
  return createOnce('findings', f);
}
/** Identifica (o corrige) el productor y la suerte de un hallazgo independiente o borrador; queda en el historial. */
export async function setFindingContext(id, farmCode, lotKey = null) {
  const ctx = await contextFor(farmCode, lotKey);
  return alter('findings', id, cur => {
    if (cur.visitId) throw Error('Un hallazgo de una visita toma el productor de la visita.');
    const ph = phenology(ctx.record, cur.observedAt);
    return {...cur, ...ctx, producerCode: ctx.producer.code, draft: false, phenology: ph?.stage ? {computed: ph.stage, ageDays: ph.ageDays, type: ph.type, corrected: cur.phenology?.corrected ?? null} : null,
      updatedAt: nowIso(), rev: cur.rev + 1, history: [...(cur.history || []), {state: cur.status, at: nowIso(), note: `Identificado: ${ctx.producer.name}${ctx.lotKey ? ' · suerte ' + ctx.lotKey.split('|')[1] : ''}`}]};
  });
}
/* Edición trazable: un registro ya consolidado (no borrador y con más de 30 min) guarda qué cambió y el valor previo. Los
   guardados automáticos seguidos de una misma edición son un solo cambio (edits.js). */
const TRACKED = {findings: ['category', 'observation', 'details', 'severity', 'lotKey', 'lotKeys', 'scope', 'observedAt', 'diagnosis', 'phenology', 'author'],
  followups: ['text', 'category', 'lotKey', 'lotKeys', 'scope', 'items', 'product', 'quantity', 'unit', 'area', 'priority', 'responsible', 'dueDate', 'requiredDate', 'notes', 'medium', 'attendedAt', 'agreements', 'participants'],
  photos: ['caption', 'category', 'subject', 'observationId', 'annotations']};
const settled = r => !r.draft && Date.now() - Date.parse(r.createdAt || r.addedAt || 0) >= 30 * 60000;
function trace(storeName, cur, next, {by, reason = '', at = nowIso()}) {
  if (!cur || !settled(cur)) return next;
  const changed = E.diffKeys(cur, next, TRACKED[storeName]);
  return changed.length ? E.withRevision({...cur, revisions: next.revisions || cur.revisions}, next, {by, at, reason, changed, merge: true}) : next;
}
export async function traced(storeName, next, reason = '') {
  return E.assertFits(storeName, trace(storeName, await store.get(storeName, next.id), next, {by: await author(), reason}));
}
export const saveFinding = async (f, baseRev, {reason = ''} = {}) => store.putChecked('findings', await traced('findings', {...f, updatedAt: nowIso()}, reason), baseRev);
/** ¿El mismo cambio acaba de registrarse? (toque o evento repetido): no se duplica en el historial. */
const repeated = (cur, state, note) => { const h = (cur.history || []).at(-1); return !!h && h.state === state && (h.note || '') === (note || '') && Date.now() - Date.parse(h.at) < 3000; };
export async function setFindingState(id, state, note = '') {
  const by = await author();
  return alter('findings', id, cur => (cur.status === state && !note) || repeated(cur, state, note) ? null : {...cur, status: state, updatedAt: nowIso(), rev: cur.rev + 1, history: [...(cur.history || []), {state, at: nowIso(), note, by}]});
}
/** Registro rápido de un toque. Por omisión es un hallazgo INDEPENDIENTE (no crea ni reutiliza visitas) con el GPS
    reciente si existe. Con `visitId` se agrega a esa visita de campo; si es de otro día (retrospectiva) toma su fecha y
    NO recibe la ubicación actual del teléfono. */
export async function quickFinding(categoryId, {visitId = null, id = null, target: shown = null} = {}) {
  const t = shown || await resolveTarget();   // `shown`: el destino que el técnico está viendo al tocar
  if (visitId) {
    const visit = await getLive('visits', visitId, 'La visita no existe en este teléfono.');
    if (isIncompleteVisit(visit)) throw Object.assign(Error('Esta visita no tiene productor: completala primero.'), {code: 'INCOMPLETE_VISIT'});
    const lotKey = t.farmCode === visit.producer.code && t.lotKey && (visit.scope === 'finca' || visit.lotKeys.includes(t.lotKey)) ? t.lotKey : visit.lotKeys.length === 1 ? visit.lotKeys[0] : null;
    const today = sameDay(visit.startedAt, nowIso());
    const finding = await createFinding({id, visit, lotKey, categoryId, gpsFix: today ? latestFix(30000) : null, observedAt: today ? nowIso() : visit.startedAt});
    return {visit, finding, target: t};
  }
  if (!t.farmCode) throw Object.assign(Error('Elegí una finca o activá la ubicación'), {code: 'NO_TARGET'});
  const finding = await createFinding({id, context: await contextFor(t.farmCode, t.lotKey), categoryId, gpsFix: latestFix(30000)});
  return {visit: null, finding, target: t};
}

/* ---------- Recomendaciones, solicitudes, compromisos ---------- */
/** El contexto sale, en este orden, del hallazgo, de la visita o del productor/suerte indicados (`context`). */
/** Constancia de comunicación (F3.3): fecha, medio, quién y la versión exacta que recibió el productor. No cambia el estado de
 *  la recomendación ni su texto. `recs`: [{id, text}] tal como se comunicaron. */
export async function recordCommunication(recs, via) {
  const by = await author(), at = nowIso();
  for (const r of recs) await alter('followups', r.id, cur => {
    if (!cur) throw Error('La recomendación ya no está en este teléfono.');
    return E.assertFits('followups', {...cur, communications: [...(cur.communications || []), communication({at, by, id: store.newId('com'), rev: cur.rev || 0, text: r.text, via})],
      history: [...(cur.history || []), {state: cur.state, at, note: `Comunicada al productor: ${via}`, by, event: 'Comunicada al productor'}], updatedAt: at, rev: (cur.rev || 0) + 1});
  });
}
/** Recomendación, solicitud, compromiso o atención al productor. Emitir NO crea pendientes: un seguimiento solo existe
    si se pasa `followup` (activado por el usuario) o si es un compromiso. `lotKeys` admite varias suertes.
    Una atención «general» puede no tener productor (solo se sincroniza con perfiles que el servidor autorice). */
export async function createFollowup({kind, visit = null, finding = null, findingId = null, context = null, lotKey = null, lotKeys = null, text = '', extra = {}, relatedTo = null, followup = null, id = null}) {
  if (!STATES[kind]) throw Error('Tipo de registro no admitido: ' + kind);
  const by = await author(), initial = STATES[kind][0];
  finding ??= findingId ? await store.get('findings', findingId) : null;
  visit ??= finding?.visitId ? await store.get('visits', finding.visitId) : null;
  const producer = finding?.producer || visit?.producer || context?.producer || null;
  if (!producer?.code && kind !== 'atencion') throw Error('Indicá el productor antes de registrar el seguimiento.');
  const keys = [...new Set((lotKeys || []).filter(Boolean))], primary = keys[0] ?? lotKey ?? finding?.lotKey ?? context?.lotKey ?? null;
  let f = {id: id || store.newId(kind), schema: 4, kind, visitId: visit?.id || finding?.visitId || null, findingId: finding?.id || null, producer: producer?.code ? {...producer} : null, producerCode: producer?.code ?? null, producerName: producer?.name ?? null,
    lotKey: producer?.code ? primary : null, ...(keys.length > 1 ? {lotKeys: keys, scope: {type: 'suertes'}} : {}), text, priority: null, responsible: '', dueDate: '', notes: '', ...extra, relatedTo, state: initial,
    createdAt: nowIso(), updatedAt: nowIso(), rev: 1, history: [{state: initial, at: nowIso(), note: 'Registrada', by}]};
  if (!producer?.code) f.scope = {type: 'general'};
  if (followup) f = R.activateFollowup(f, followup, {by});
  return createOnce('followups', f);
}
/* ---------- Editores (F2.1) ----------
   Campos que cambia cada editor. La ubicación, los vínculos y el estado tienen su propia acción. */
export const EDITABLE = {findings: ['category', 'observation', 'diagnosis', 'details', 'severity', 'author', 'observedAt', 'phenology'],
  followups: ['text', 'items', 'category', 'product', 'quantity', 'unit', 'area', 'priority', 'responsible', 'dueDate', 'requiredDate', 'notes', 'medium', 'attendedAt', 'agreements', 'participants'],
  visits: ['notes', 'condition', 'observationList', 'startedAt', 'technician'], photos: ['caption', 'category', 'subject', 'annotations']};
/** Una visita se compara y se une por sus campos editables, no por el objeto que los contiene. */
export const flat = (storeName, r) => storeName === 'visits' && r ? {...r, notes: r.general?.notes ?? '', technician: r.author?.name ?? ''} : r;
export const unflat = (storeName, r) => { if (storeName !== 'visits') return r; const {notes, technician, ...v} = r; return {...v, general: {...v.general, notes}, author: {...v.author, name: technician}}; };
/**
 * Guarda una edición sin perder nada. `base`: el registro como se abrió; `mine`: con lo escrito. Si otro equipo u otra
 * ventana lo cambió mientras tanto, une lo que no se contradice; lo que cambiaron los dos se rechaza con CONFLICT
 * ({current, conflicts}) hasta que se elija (`choice`, edits.js mergeVersions). Si el registro se eliminó mientras tanto, se
 * rechaza con DELETED hasta que se elija `deleted`. Devuelve el registro, o null si no hubo cambios.
 */
export async function saveEdit(storeName, base, mine, {reason = '', choice = null, deleted = null} = {}) {
  const by = await author(), keys = EDITABLE[storeName], at = nowIso(), b = flat(storeName, base), m = flat(storeName, mine);
  return store.update(storeName, base.id, raw0 => {
    if (!raw0) throw Error('El registro ya no está en este teléfono. Copiá lo que escribiste antes de salir.');
    // Se eliminó mientras se editaba: no reaparece solo. `deleted`: 'recover' (recuperarlo con los cambios) o 'keep' (los
    // cambios se guardan y sigue en la papelera).
    if (!R.isLive(raw0) && !deleted) throw Object.assign(inTrash(storeName, raw0), {message: 'El registro se eliminó mientras lo editabas.'});
    const raw = !R.isLive(raw0) && deleted === 'recover' ? T.recoverRecord(storeName, raw0, {by, at}) : raw0;
    const cur = flat(storeName, raw), {conflicts} = E.threeWay(b, m, cur, keys);
    if (conflicts.length && !choice) throw Object.assign(Error('El registro cambió mientras lo editabas.'), {code: 'CONFLICT', current: raw, conflicts});
    const r = E.mergeVersions({base: b, mine: m, theirs: cur, keys, choice: choice || {}, by, at});
    if (!r.lost.length && !E.diffKeys(cur, r.value, keys).length) return raw === raw0 ? null : raw;
    const next = unflat(storeName, r.value);
    if (storeName === 'visits') {
      const changed = E.diffKeys(raw, next, ['startedAt', 'general', 'condition', 'observationList', 'author']), closed = raw.status === 'cerrada';
      const out = changed.length && (closed || settled(raw)) ? E.withRevision({...raw, revisions: next.revisions}, next, {by: by || next.author?.name || '', at, changed, reason, merge: !closed, extra: closed ? {afterClose: true} : {}}) : next;
      return E.assertFits(storeName, {...out, updatedAt: at, rev: (raw.rev || 0) + 1});
    }
    return E.assertFits(storeName, fitPhoto(storeName, {...trace(storeName, raw, next, {by, reason, at}), updatedAt: at, rev: (raw.rev || 0) + 1}));
  });
}
/** Los dibujos anteriores más viejos se resumen en el historial si la ficha de la foto no cabría en el servidor. */
const fitPhoto = (storeName, rec) => storeName === 'photos' ? compactHistory(rec, r => E.recordBytes('photos', r) <= RECORD_SAFE_BYTES) : rec;
/** Comentario, categoría, asunto y observación de una foto. El archivo y la ubicación no se tocan.
 *  `subject` (UX06): texto que agrupa varias fotos bajo un mismo asunto, sin crear un hallazgo ni copiar archivos.
 *  `observationId` (UX06): observación de SU visita a la que corresponde. Las versiones anteriores conservan ambos campos. */
export async function savePhotoInfo(id, {caption, category: cat, subject, observationId} = {}) {
  const by = await author();
  return alter('photos', id, cur => {
    if (!cur) return null; const next = {...cur, ...(caption === undefined ? {} : {caption}), ...(cat === undefined ? {} : {category: cat}),
      ...(subject === undefined || (subject || null) === (cur.subject || null) ? {} : {subject: subject || null}), ...(observationId === undefined || (observationId || null) === (cur.observationId || null) ? {} : {observationId: observationId || null})};
    return E.diffKeys(cur, next, ['caption', 'category', 'subject', 'observationId']).length ? E.assertFits('photos', fitPhoto('photos', {...trace('photos', cur, next, {by}), updatedAt: nowIso(), rev: (cur.rev || 0) + 1})) : null;
  });
}
export const saveFollowup = async (f, baseRev, {reason = ''} = {}) => store.putChecked('followups', await traced('followups', {...f, updatedAt: nowIso()}, reason), baseRev);
export async function setFollowupState(id, state, note = '', evidence = null) {
  const by = await author();
  return alter('followups', id, cur => (cur.state === state && !note && !evidence) || repeated(cur, state, note) ? null : {...cur, state, updatedAt: nowIso(), rev: cur.rev + 1,
    history: [...(cur.history || []), {state, at: nowIso(), note, by, visitId: evidence?.visitId || null}]});
}
/** Asuntos ya usados en las fotos de un productor (o en todas), del más reciente al más antiguo. */
export const subjectsOf = (photos, code = null) => [...new Set(photos.filter(p => p.subject && (!code || (producerOf(p)?.code ?? null) === code)).sort((a, b) => String(b.takenAt || b.addedAt).localeCompare(String(a.takenAt || a.addedAt))).map(p => p.subject))];
/** Vencido: SOLO compromisos explícitos o seguimientos activados por el usuario (ver rules.js). */
export const isOverdue = r => R.isOverdue(r);
export const isRealPending = r => R.isRealPending(r);

/* ---------- Seguimiento programado (opcional) en cualquier registro ---------- */
const PLAN_STORES = new Set(['findings', 'followups', 'visits']);
async function updatePlan(storeName, id, fn) {
  if (!PLAN_STORES.has(storeName)) throw Error('Almacén no admitido');
  const by = await author();
  return alter(storeName, id, cur => ({...fn(cur, {by, at: nowIso()}), updatedAt: nowIso(), rev: (cur.rev || 0) + 1}));
}
export const scheduleFollowup = (storeName, id, plan) => updatePlan(storeName, id, (cur, who) => R.activateFollowup(cur, plan, who));
export const completeScheduledFollowup = (storeName, id, data = {}) => updatePlan(storeName, id, (cur, who) => R.completeFollowup(cur, data, who));
export const cancelScheduledFollowup = (storeName, id, data = {}) => updatePlan(storeName, id, (cur, who) => R.cancelFollowup(cur, data, who));

/* ---------- Vínculos explícitos entre registros existentes ----------
   Nunca se crea una visita ni se duplica un registro: se cambia la relación del registro existente y queda trazada.
   Un hallazgo sin productor que se vincula a una visita adopta el contexto de la visita (identificación explícita). */
const LINKABLE = {findings: ['visitId'], photos: ['visitId', 'findingId', 'followupId'], followups: ['visitId', 'findingId', 'attentionId']};
const LINK_STORE = {visitId: 'visits', findingId: 'findings', followupId: 'followups', attentionId: 'followups'};
/** El registro con su vínculo nuevo, o null si no cambia. Sin productor, adopta el contexto del destino. */
function linkedRec(storeName, cur, field, target, {by, at, note = ''}) {
  const targetStore = LINK_STORE[field]; if (target) { const c = R.canLink(cur, target); if (!c.ok) throw Error(c.reason); }
  let next = R.link(cur, field, target?.id ?? null, {by, at, note}); if (!next) return null;
  if (field === 'visitId' && next.observationId) next = {...next, observationId: null};   // la observación era de la visita anterior
  if (target && !(cur.producer?.code || cur.producerCode)) {
    const ctx = targetStore === 'visits' ? contextOfVisit(target, cur.lotKey && target.lotKeys?.includes(cur.lotKey) ? cur.lotKey : target.lotKeys?.length === 1 ? target.lotKeys[0] : null)
      : {producer: {...target.producer}, lotKey: target.lotKey ?? null, record: target.record ?? null, dataVersion: target.dataVersion ?? null};
    next = {...next, ...ctx, producerCode: ctx.producer.code, ...(storeName === 'followups' ? {producerName: ctx.producer.name} : {}), draft: false};
  }
  return {...next, updatedAt: at, rev: (cur.rev || 0) + 1};
}
export async function linkRecord(storeName, id, field, targetId, {note = ''} = {}) {
  await linkMany([{store: storeName, id}], field, targetId, {note}); return store.get(storeName, id);
}
/**
 * Vincula (o desvincula, con `targetId` null) uno o varios registros en una sola operación: todos o ninguno.
 * `extend`: si el destino es una visita, le agrega las suertes que le falten. Lo que ya estaba así no se escribe.
 * Devuelve {items: [{store, id, from}], extended: [suertes]}; `items` sirve para relink («Deshacer»).
 */
export async function linkMany(items, field, targetId, {note = '', extend = false} = {}) {
  const targetStore = LINK_STORE[field], list = [...new Map(items.map(i => [`${i.store}:${i.id}`, i])).values()];
  for (const i of list) if (!LINKABLE[i.store]?.includes(field)) throw Error('Vínculo no admitido');
  const {reader} = extend && targetStore === 'visits' ? await maestro() : {}, by = await author(), at = nowIso(), out = {items: [], extended: []};
  await store.updateMany([...(targetId ? [[targetStore, targetId]] : []), ...list.map(i => [i.store, i.id])], curs => {
    const target = targetId ? curs[0] : null, recs = targetId ? curs.slice(1) : curs, ops = []; out.items = []; out.extended = [];
    if (targetId && !target) throw Error('El registro de destino no existe en este teléfono.');
    if (target && !R.isLive(target)) throw Error('Ese registro está en la papelera: recuperalo antes de vincularlo.');
    if (target && targetStore === 'visits' && isIncompleteVisit(target)) throw Error('La visita no tiene productor: completala primero.');
    recs.forEach((cur, n) => {
      const {store: s, id} = list[n]; if (!cur) throw Error('El registro ya no está en este teléfono.'); if (!R.isLive(cur)) throw inTrash(s, cur); if (targetId === id) throw Error('Un registro no se puede vincular consigo mismo.');
      const next = linkedRec(s, cur, field, target, {by, at, note}); if (!next) return; ops.push([s, next]); out.items.push({store: s, id, from: cur[field] ?? null});
      if (extend && targetStore === 'visits') out.extended.push(...lotGap(s, cur, 'visits', target));
    });
    out.extended = [...new Set(out.extended)].sort();
    if (out.extended.length) { const to = [...target.lotKeys, ...out.extended], v = E.applyMove({store: 'visits', rec: target, from: target.lotKeys, to, extend: true}, {producer: target.producer, records: new Map(), dataVersion: reader.version().dataVersion, stage: () => null, resnap: false, snapshot: to.reduce((s, k) => withLotRecord(s, reader, k), target.masterSnapshot)}, {by, at, reason: 'Suerte agregada al vincular un registro'}); if (v) ops.push(['visits', v]); }
    return ops;
  });
  return out;
}
/** Devuelve cada registro a donde estaba antes de linkMany. Si alguno ya cambió de lugar, no se toca nada. */
export async function relink(field, items) {
  const targets = [...new Set(items.map(i => i.from).filter(Boolean))], by = await author(), at = nowIso();
  return store.updateMany([...targets.map(id => [LINK_STORE[field], id]), ...items.map(i => [i.store, i.id])], curs => {
    const byId = new Map(curs.slice(0, targets.length).filter(Boolean).map(t => [t.id, t]));
    return curs.slice(targets.length).map((cur, n) => { const i = items[n]; if (!cur || !R.isLive(cur)) throw Error('El registro ya no está disponible.');
      if (i.from && !byId.has(i.from)) throw Error('El registro anterior ya no está en este teléfono.'); const next = R.link(cur, field, i.from, {by, at, note: 'Deshacer'}); return next && [i.store, {...next, updatedAt: at, rev: (cur.rev || 0) + 1}]; }).filter(Boolean);
  });
}

/* ---------- Corregir la ubicación (F2.1) ----------
   Un registro que quedó en la suerte o la finca equivocada se corrige EN SITIO: mismo id, una revisión más, valor anterior
   y motivo en su historial. Lo que se mueve con él, los vínculos que se quitan y la visita que se amplía se escriben en UNA
   transacción. No se tocan la lectura del GPS ni los archivos de las fotos. */
const allData = async () => { const n = ['visits', 'findings', 'followups', 'photos'], l = await Promise.all(n.map(x => store.all(x))); return Object.fromEntries(n.map((x, i) => [x, l[i]])); };
export {allData};
export async function correctLocation(storeName, id, dest, {selected = new Set(), map = {}, reason = '', extendVisit = true, seen = null} = {}) {
  await refreshMaestro();
  const {reader, resolution} = await maestro(), farm = reader.farm(dest.farmCode); if (!farm) throw Error('Productor no encontrado en el Maestro.');
  const data = await allData(), rec = data[storeName].find(r => r.id === id); if (!rec || !R.isLive(rec)) throw Error('El registro ya no está disponible.');
  const plan = E.planMove(storeName, rec, dest, data, {selected, map}), why = String(reason || '').trim();
  if (plan.farmChange && plan.from && !why) throw Object.assign(Error('Indicá el motivo del cambio de finca.'), {code: 'REASON'});
  if (plan.asks.length) throw Object.assign(Error('Indicá a qué suerte pasan los registros de la suerte ' + plan.asks.map(k => k.split('|')[1]).join(', ') + '.'), {code: 'MAP', asks: plan.asks});
  const by = await author(), at = nowIso(), producer = {code: farm.code, name: farm.name, zone: farm.zone};
  const visit = storeName !== 'visits' && rec.visitId ? data.visits.find(v => v.id === rec.visitId) : null, extend = extendVisit ? E.visitToExtend(storeName, rec, dest, visit) : [];
  // Instantánea agronómica de la suerte correcta: la de la visita (misma generación que vio el técnico) o el Maestro vigente.
  const records = new Map(); for (const c of plan.changes) for (const k of c.to) if (!records.has(k)) { const r = reader.byKey(k); if (r && r.identity.farmCode === farm.code) records.set(k, (codeOfVisit(visit) === farm.code && recordOf(visit, k)) || snapshotRecord(r)); }
  const unknown = plan.changes.flatMap(c => c.stays || c.leaves ? [] : c.to).filter(k => !records.has(k) && k.split('|')[0] !== farm.code); if (unknown.length) throw Error('Hay suertes que no pertenecen a esta finca.');
  const ctx = {producer, records, dataVersion: reader.version().dataVersion, stage: (r, t) => { const ph = phenology(r, t); return ph?.stage ? {computed: ph.stage, ageDays: ph.ageDays, type: ph.type} : null; }};
  if (storeName === 'visits') {
    const keys = plan.changes[0].to, widen = !keys.length && rec.scope !== 'finca'; ctx.resnap = plan.farmChange || widen;
    ctx.snapshot = ctx.resnap ? snapshotFor(reader, resolution, farm.code, {scope: keys.length ? 'suertes' : 'finca', lotKeys: keys}) : keys.reduce((s, k) => withLotRecord(s, reader, k), rec.masterSnapshot);
  }
  const work = plan.changes.map(c => ({c, key: [c.store, c.rec.id], rev: c.rec.rev || 0})), docs = [];
  if (extend.length) work.push({key: ['visits', visit.id], rev: visit.rev || 0, c: {store: 'visits', rec: visit, from: visit.lotKeys, to: [...visit.lotKeys, ...extend], extend: true}});
  // Los soportes documentales (solo locales) siguen al registro: su ficha declara el mismo productor.
  if (plan.farmChange) { const ids = new Set(plan.changes.filter(c => c.store === 'followups' && !c.stays && !c.leaves).map(c => c.rec.id)); if (ids.size) docs.push(...(await store.all('documents')).filter(d => d.recordStore === 'followups' && ids.has(d.recordId))); }
  for (const w of work) if (seen && w.key[1] in seen && seen[w.key[1]] !== w.rev) throw staleMove();
  const written = await store.updateMany([...work.map(w => w.key), ...docs.map(d => ['documents', d.id])], cur => {
    const out = [];
    work.forEach((w, i) => {
      if (!cur[i] || (cur[i].rev || 0) !== w.rev) throw staleMove();
      const mine = w.c.extend ? {...ctx, producer: visit.producer, resnap: false, snapshot: w.c.to.reduce((s, k) => withLotRecord(s, reader, k), cur[i].masterSnapshot)} : {...ctx, ...(w.c.main ? {} : {resnap: false, snapshot: null})};
      const next = E.applyMove({...w.c, rec: cur[i]}, mine, {by, at, reason: w.c.extend ? why || 'Suerte agregada al corregir un registro de la visita' : why});
      if (next) out.push([w.key[0], next]);
    });
    docs.forEach((d, i) => { const x = cur[work.length + i]; if (x) out.push(['documents', {...x, producerCode: producer.code, producerName: producer.name, updatedAt: at, rev: (x.rev || 0) + 1}]); });
    return out;
  });
  return {plan, written: written.length, records: written.filter(([s]) => s !== 'documents').length};
}
const codeOfVisit = v => v && R.isLive(v) ? v.producer?.code || null : null;
const staleMove = () => Object.assign(Error('Algún registro cambió mientras revisabas la corrección. No se modificó nada: revisá de nuevo.'), {code: 'CONFLICT'});

/* ---------- Eliminar y recuperar (F2.3) ----------
   Una operación, uno o muchos registros: todos o ninguno. Solo se escribe lo elegido; los relacionados no cambian. */
export async function whoAmI() {
  const [name, cfg, past] = await Promise.all([author(), store.getSetting('sync', null), store.getSetting('authorNames', [])]), user = cfg?.user || null;
  return {signed: !!user?.id, admin: user?.role === 'admin', names: [name, user?.name, ...past].filter(Boolean), by: name || user?.name || ''};
}
const uniqueKeys = items => [...new Map(items.map(i => [`${i.store}:${i.id}`, [i.store, i.id]])).values()];
const staleTrash = () => Object.assign(Error('Algún registro cambió mientras lo revisabas. No se modificó nada: revisá de nuevo.'), {code: 'CONFLICT'});
/** `items`: [{store, id}] · `seen`: {id: revisión que se mostró}. Devuelve {at, items} (para «Deshacer»). */
export async function removeRecords(items, {reason = '', seen = null} = {}) {
  const keys = uniqueKeys(items), who = await whoAmI(), data = await allData(), at = nowIso(); if (!keys.length) return {at, items: []};
  const ops = await store.updateMany(keys, curs => curs.map((cur, n) => {
    const [s, id] = keys[n]; if (!cur || !R.isLive(cur) || (seen && id in seen && (cur.rev || 0) !== seen[id])) throw staleTrash();
    const no = T.blockReason(s, cur, who, data); if (no) throw Error(no);
    return [s, T.removeRecord(s, cur, {by: who.by, at, reason})];
  }));
  return {at, items: ops.map(([s, v]) => ({store: s, id: v.id}))};
}
/** Recupera. Lo que ya estaba vivo no se toca (un «Deshacer» repetido no escribe nada). */
export async function recoverRecords(items, {seen = null} = {}) {
  const keys = uniqueKeys(items), who = await whoAmI(), data = await allData(), at = nowIso(); if (!keys.length) return {at, items: []};
  const ops = await store.updateMany(keys, curs => curs.map((cur, n) => {
    const [s, id] = keys[n]; if (!cur || (seen && id in seen && (cur.rev || 0) !== seen[id])) throw staleTrash(); if (R.isLive(cur)) return null;
    const p = T.permission(s, cur, who, data); if (!p.ok) throw Error(`Lo registró ${p.author}: solo puede recuperarlo quien lo registró, quien lo eliminó o un administrador.`);
    return [s, T.recoverRecord(s, cur, {by: who.by, at, unlink: T.foreignLinks(s, cur, data)})];
  }).filter(Boolean));
  return {at, items: ops.map(([s, v]) => ({store: s, id: v.id}))};
}
export const softDeleteFinding = id => removeRecords([{store: 'findings', id}]);
export const restoreFinding = id => recoverRecords([{store: 'findings', id}]);

/* ---------- Consultas ---------- */
/** Todos los registros vivos. Nada se descarta por estar incompleto: las visitas sin productor se informan aparte.
    Un registro eliminado (`deletedAt`, o `removedFromVisit` en los seguimientos) no aparece en consultas, informes ni
    indicadores; sigue guardado y se obtiene con `deletedRecords()` para auditoría y papelera. */
export async function everything() {
  const [visits, findings, followups, photos] = await Promise.all([store.all('visits'), store.all('findings'), store.all('followups'), store.all('photos')]);
  const live = visits.filter(R.isLive);
  return {visits: live.filter(v => !isIncompleteVisit(v)), incompleteVisits: live.filter(isIncompleteVisit),
    findings: findings.filter(R.isLive), followups: followups.filter(R.isLive), photos: photos.filter(R.isLive),
    goneVisits: new Set(visits.filter(v => !R.isLive(v)).map(v => v.id))};   // visitas en la papelera: sus registros siguen vigentes
}
/** Registros eliminados que se conservan (auditoría y papelera). */
export async function deletedRecords() {
  const names = ['visits', 'findings', 'followups', 'photos'], lists = await Promise.all(names.map(n => store.all(n)));
  return Object.fromEntries(names.map((n, i) => [n, lists[i].filter(r => !R.isLive(r))]));
}
export const isLive = R.isLive;
/** Registros vivos por índice (fotos de un hallazgo, seguimientos de una visita…). */
/** Registros vigentes de un almacén. */
export const liveAll = async storeName => (await store.all(storeName)).filter(R.isLive);
export const liveBy = async (storeName, index, value) => (await store.byIndex(storeName, index, value)).filter(R.isLive);
export const categoryLabel = id => category(id).label;
/** Productores atendidos en un conjunto de registros: visitas de campo, hallazgos independientes y evidencias. */
export function attendedProducers({visits = [], findings = [], photos = []}) {
  const m = new Map();
  for (const x of [...visits, ...findings, ...photos]) { const p = producerOf(x); if (p) m.set(p.code, p); }
  return m;
}
export {snapshotRecord};

/* ---------- Reservas y entregas SIAGRI (registro manual, trazable) ---------- */
export async function addReservation(followupId, {number, date, items, note = '', id = null}) {
  const n = String(number || '').trim(); if (!n) throw Error('Indicá el número de reserva de SIAGRI.');
  const list = (items || []).filter(i => Number(i.quantity) > 0).map(i => ({code: i.code || null, name: i.name || '', unit: i.unit || '', quantity: Number(i.quantity)}));
  if (!list.length) throw Error('Indicá al menos un concepto con cantidad reservada.');
  const by = await author(), at = nowIso();
  return alter('followups', followupId, cur => {
    if (!cur || cur.kind !== 'solicitud') throw Error('Solo las solicitudes llevan reservas.');
    if (id && (cur.reservations || []).some(r => r.id === id)) return null;   // ya guardada por este mismo formulario
    if ((cur.reservations || []).some(r => !r.removedAt && !r.annulledAt && r.number === n)) throw Error(`La reserva ${n} ya está registrada en esta solicitud.`);
    const res = {id: id || store.newId('reserva'), number: n, date: date || civilDate(at), items: list, deliveries: [], note: String(note).trim(), createdAt: at, by};
    return {...cur, reservations: [...(cur.reservations || []), res], updatedAt: at, rev: cur.rev + 1, history: [...(cur.history || []), {state: cur.state, at, by, note: `Reserva SIAGRI ${n} registrada`}]};
  });
}
export async function addDelivery(followupId, reservationId, {date, items, note = '', id = null}) {
  const by = await author(), at = nowIso();
  return alter('followups', followupId, cur => {
    const res = (cur?.reservations || []).find(r => r.id === reservationId); if (!res) throw Error('Reserva no encontrada.');
    if (id && (res.deliveries || []).some(d => d.id === id)) return null;   // ya guardada por este mismo formulario
    const list = R.validateDelivery(res, items, cur), del = {id: id || store.newId('entrega'), date: date || civilDate(at), items: list, note: String(note).trim(), createdAt: at, by};
    const next = {...res, deliveries: [...(res.deliveries || []), del]};
    return {...cur, reservations: cur.reservations.map(r => r.id === reservationId ? next : r), updatedAt: at, rev: cur.rev + 1,
      history: [...(cur.history || []), {state: cur.state, at, by, note: `Entrega de la reserva ${res.number}: ${list.map(i => `${i.quantity} ${i.unit} ${i.name}`.replace(/ +/g, ' ').trim()).join(', ')} (${R.reservationState(next, cur)})`}]};
  });
}
export async function annulReservation(followupId, reservationId, note) {
  const why = String(note || '').trim(); if (!why) throw Error('Indicá el motivo de la anulación.');
  const by = await author(), at = nowIso();
  return alter('followups', followupId, cur => {
    const res = (cur?.reservations || []).find(r => r.id === reservationId); if (!res) throw Error('Reserva no encontrada.');
    return {...cur, reservations: cur.reservations.map(r => r.id === reservationId ? {...r, annulledAt: at, annulledBy: by, annulNote: why} : r), updatedAt: at, rev: cur.rev + 1,
      history: [...(cur.history || []), {state: cur.state, at, by, note: `Reserva ${res.number} anulada: ${why}`}]};
  });
}
/* Corregir o anular con motivo (F2.1). Las reglas están en edits.js; cada corrección deja el valor anterior. */
async function supportEdit(followupId, fn) {
  const by = await author(), at = nowIso();
  return alter('followups', followupId, cur => {
    if (!cur) throw Error('Registro no encontrado.');
    const r = fn(cur, {by, at}); if (!r) return null;
    return E.assertFits('followups', {...r.next, updatedAt: at, rev: (cur.rev || 0) + 1, history: [...(cur.history || []), {state: cur.state, at, by, note: r.note}]});
  });
}
export const editReservation = (fid, id, data, reason) => supportEdit(fid, (cur, w) => E.editReservation(cur, id, data, {...w, reason}));
export const editDelivery = (fid, resId, id, data, reason) => supportEdit(fid, (cur, w) => E.editDelivery(cur, resId, id, data, {...w, reason}));
export const annulDelivery = (fid, resId, id, reason) => supportEdit(fid, (cur, w) => E.annulDelivery(cur, resId, id, {...w, reason}));
export const restoreReservation = (fid, id) => supportEdit(fid, (cur, w) => E.restoreReservation(cur, id, w));
export const restoreDelivery = (fid, resId, id) => supportEdit(fid, (cur, w) => E.restoreDelivery(cur, resId, id, w));
