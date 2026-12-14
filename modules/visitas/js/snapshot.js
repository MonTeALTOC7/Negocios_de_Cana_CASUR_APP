/* Instantánea del Maestro guardada en cada visita (módulo puro, sin dependencias: lo usan el modelo, la
   sincronización y las pruebas). */
/** Copia reducida y congelada en la visita: lo que el técnico vio al registrar (sin celdas de procedencia). */
export function snapshotRecord(r) {
  if (!r) return null;
  return JSON.parse(JSON.stringify({
    key: r.key, identity: r.identity, farm: r.farm, attributes: r.attributes, areas: r.areas, state: r.state,
    estimate: {season: r.estimate.season, available: r.estimate.available, status: r.estimate.status, tch: r.estimate.tch, tons: r.estimate.tons},
    executed: r.layers.executed, plan: r.layers.plan ? {date: r.layers.plan.date?.iso ?? null, cut: r.layers.plan.cut ?? null} : null,
    gis: r.gis, provenance: {dataVersion: r.provenance.dataVersion, source: r.provenance.source, sourceDate: r.provenance.sourceDate},
  }));
}
/* ---------- Instantánea del Maestro en la visita (formato 2, Visitas 1.6.3) ----------
   Antes (formato 1) la visita copiaba TODAS las suertes de la finca con todos sus campos: Pansaco (49 suertes) pesaba
   66 117 bytes y el servidor rechazaba el registro (límite 65 536). Ahora la instantánea depende del alcance:
   - suerte / varias suertes: copia completa (`records`) SOLO de las suertes visitadas;
   - finca completa: ficha agronómica esencial de cada suerte en una tabla compacta (`lots`: columnas + filas), con lo
     que usan las fichas, los informes y los mapas; las suertes marcadas en la visita, además, con copia completa.
   La finca, la procedencia común (generación, fuente, fecha) y el código de finca se guardan UNA vez en la cabecera;
   `lotCodes` conserva el catálogo de suertes de la finca para el contexto del mapa. Lectura: `snapshotRecords`. */
export const SNAPSHOT_FORMAT = 2;
export const SNAPSHOT_BUDGET = 40000;   // bytes JSON de la instantánea; deja margen al resto de la visita (servidor: 65 536)
const LOT_COLS = ['key', 'lot', 'lotCode', 'erp', 'area', 'variety', 'texture', 'irrigationType', 'plantingDate', 'lastCutDate', 'cut', 'destination', 'cropType',
  'presence', 'operationalState', 'classification', 'estSeason', 'estAvailable', 'estTch', 'exeSeason', 'exeTch', 'planDate', 'tenure', 'provenance', 'zone'];
const ATTRS = ['area', 'variety', 'texture', 'irrigationType', 'plantingDate', 'lastCutDate', 'cut', 'destination', 'cropType'];
const isEmpty = v => v === null || v === undefined || v === '' || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
const prune = o => { if (!o || typeof o !== 'object' || Array.isArray(o)) return o; const out = {}; for (const [k, v] of Object.entries(o)) { const pv = prune(v); if (!isEmpty(pv)) out[k] = pv; } return out; };
export const jsonBytes = v => new TextEncoder().encode(JSON.stringify(v)).length;
/** Procedencia propia del registro: solo lo que difiere de la común de la cabecera. */
const ownProvenance = (r, head) => { const p = r.provenance || {}, own = {}; for (const k of ['dataVersion', 'source', 'sourceDate']) if (p[k] !== undefined && p[k] !== head.provenance?.[k]) own[k] = p[k]; return Object.keys(own).length ? own : null; };
/** Copia completa de una suerte, sin lo que ya está en la cabecera. */
function fullRecord(r, head) {
  const out = {key: r.key, identity: {...r.identity}, attributes: r.attributes, areas: r.areas, state: r.state, estimate: r.estimate, executed: r.executed, plan: r.plan,
    gis: r.gis ? {...r.gis, dataVersion: r.gis.dataVersion === head.provenance?.dataVersion ? undefined : r.gis.dataVersion, zone: r.gis.zone === head.farm?.zone ? undefined : r.gis.zone} : undefined,
    provenance: ownProvenance(r, head), tenure: r.farm?.tenure !== undefined && r.farm.tenure !== head.farm?.tenure ? r.farm.tenure : undefined,
    zone: r.farm?.zone !== undefined && r.farm.zone !== head.farm?.zone ? r.farm.zone : undefined};   // fincas con suertes en varias zonas
  if (out.identity.farmCode === head.farm?.code) delete out.identity.farmCode;
  if (out.gis) out.gis = prune(out.gis);
  // Copia completa: los valores nulos del Maestro se conservan tal cual (solo se omiten los campos ausentes).
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== null && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)));
}
/** Ficha esencial de una suerte: una fila de la tabla `lots`. */
function lotRow(r, head) {
  const a = r.attributes || {}, st = r.state || {}, e = r.estimate || {}, x = r.executed || {};
  const row = [r.key, r.identity?.lot, r.identity?.lotCode, r.identity?.erp, ...ATTRS.map(k => a[k]), st.presence, st.operationalState, st.classification,
    e.season, e.available, e.tch, x.season, x.tch, r.plan?.date, r.farm?.tenure !== undefined && r.farm.tenure !== head.farm?.tenure ? r.farm.tenure : null, ownProvenance(r, head), r.farm?.zone !== undefined && r.farm.zone !== head.farm?.zone ? r.farm.zone : null].map(v => v === undefined ? null : v);
  while (row.length && row[row.length - 1] === null) row.pop();
  return row;
}
function rowRecord(row, head) {
  const v = Object.fromEntries(LOT_COLS.map((c, i) => [c, row[i] ?? null])), farm = head.farm || {};
  return {key: v.key, essential: true, identity: {farmCode: farm.code, lot: v.lot, lotCode: v.lotCode, erp: v.erp},
    farm: {code: farm.code, name: farm.name, zone: v.zone ?? farm.zone, tenure: v.tenure ?? farm.tenure}, attributes: Object.fromEntries(ATTRS.map(k => [k, v[k]])),
    areas: null, state: {presence: v.presence, operationalState: v.operationalState, classification: v.classification},
    estimate: {season: v.estSeason, available: v.estAvailable, tch: v.estTch}, executed: v.exeSeason || v.exeTch !== null ? {season: v.exeSeason, tch: v.exeTch} : null,
    plan: v.planDate ? {date: v.planDate} : null, gis: null, provenance: {...head.provenance, ...(v.provenance || {})}};
}
const table = rows => rows.length ? {cols: LOT_COLS, rows} : undefined;
const commonProvenance = recs => { const first = recs.find(Boolean)?.provenance || {}; return {dataVersion: first.dataVersion ?? null, source: first.source ?? null, sourceDate: first.sourceDate ?? null}; };
/** Arma la instantánea de formato 2 a partir de registros completos (del Maestro vigente o de una instantánea de formato 1). */
function buildSnapshot(header, fullRecords, {scope, lotKeys = []}) {
  const keys = new Set(lotKeys), visited = fullRecords.filter(r => keys.has(r.key)), others = fullRecords.filter(r => !keys.has(r.key));
  const fincaScope = scope === 'finca' || !keys.size;
  const head = {...header, format: SNAPSHOT_FORMAT, scope: fincaScope ? 'finca' : keys.size === 1 ? 'suerte' : 'suertes',
    provenance: commonProvenance(fullRecords), lotCodes: fullRecords.map(r => r.identity?.lotCode).filter(Boolean), lotCount: fullRecords.length};
  const make = (full, rows) => prune({...head, records: full.map(r => fullRecord(r, head)), lots: table(rows.map(r => lotRow(r, head)))});
  // Por orden de preferencia; se usa la primera que cabe.
  const options = fincaScope ? [() => make(visited, others), () => make([], fullRecords), () => make([], visited)] : [() => make(visited, []), () => make([], visited)];
  let snap;
  for (const build of options) { snap = build(); if (jsonBytes(snap) <= SNAPSHOT_BUDGET) return {...snap, records: snap.records || []}; }
  // Caso excepcional que aun así no cabe: se conserva lo visitado (ficha esencial) y se deja constancia.
  return {...snap, records: snap.records || [], truncated: true};
}
const headerOf = (v, resolution, farm) => ({takenAt: new Date().toISOString(), contractVersion: v.contractVersion, dataVersion: v.dataVersion, origin: v.origin,
  resolutionReason: resolution?.reason ?? null, aforoDate: v.aforoDate, estimateSeason: v.estimateSeason, executedSeason: v.executedSeason,
  gisVersion: v.gisVersion, farm: farm ? {code: farm.code, name: farm.name, zone: farm.zone, tenure: farm.tenure} : null});
export function snapshotFor(reader, resolution, farmCode, {scope = 'finca', lotKeys = []} = {}) {
  const farm = reader.farm(farmCode), lots = reader.lotsOf(farmCode).map(snapshotRecord);
  return buildSnapshot(headerOf(reader.version(), resolution, farm ? {...farm, tenure: lots[0]?.farm?.tenure} : null), lots, {scope, lotKeys});
}
/** Instantánea (formato 1 o 2) para el alcance actual de la visita. Formato 1: se compacta desde sus propios registros,
 *  con la MISMA generación y fecha de toma (nada se recalcula con el Maestro vigente). */
export function compactSnapshot(snap, {scope, lotKeys = []}) {
  if (!snap) return snap;
  const full = snapshotRecords(snap), {records, lots, format, scope: _s, provenance, lotCodes, lotCount, truncated, compactedFrom, ...header} = snap;
  const farm = header.farm ? {...header.farm, tenure: header.farm.tenure ?? full[0]?.farm?.tenure} : full[0]?.farm ? {...full[0].farm} : null;
  const out = buildSnapshot({...header, farm}, full, {scope, lotKeys});
  if (format === SNAPSHOT_FORMAT) { out.lotCodes = lotCodes || out.lotCodes; out.lotCount = lotCount ?? out.lotCount; if (truncated) out.truncated = true; if (compactedFrom) out.compactedFrom = compactedFrom; }
  else out.compactedFrom = {format: 1, bytes: jsonBytes(snap), records: (records || []).length, at: new Date().toISOString()};
  return out;
}
/** Registros de la instantánea con la forma de siempre (finca, procedencia y código de finca restituidos), en el
 *  orden del catálogo de la finca. La copia completa de una suerte prevalece sobre su ficha esencial. */
export function snapshotRecords(snap) {
  if (snap?.format !== SNAPSHOT_FORMAT) return snap?.records || [];
  const farm = snap.farm || {}, prov = snap.provenance || {};
  const full = (snap.records || []).map(r => ({...r, identity: {farmCode: farm.code, ...r.identity}, farm: {code: farm.code, name: farm.name, zone: r.zone ?? farm.zone, tenure: r.tenure ?? farm.tenure},
    attributes: r.attributes || {}, areas: r.areas || null, state: r.state || {}, estimate: r.estimate || {}, executed: r.executed || null, plan: r.plan || null,
    gis: r.gis ? {zone: farm.zone, dataVersion: prov.dataVersion, ...r.gis} : null, provenance: {...prov, ...(r.provenance || {})}}));
  const have = new Set(full.map(r => r.key)), rows = (snap.lots?.rows || []).map(row => rowRecord(row, snap)).filter(r => !have.has(r.key));
  const order = new Map((snap.lotCodes || []).map((c, i) => [c, i])), pos = r => order.get(r.identity?.lotCode) ?? 1e9;
  return [...full, ...rows].sort((x, y) => pos(x) - pos(y));
}
/** Códigos de suerte de la finca registrados en la instantánea (contexto del mapa). */
export const snapshotLotCodes = snap => snap?.format === SNAPSHOT_FORMAT ? (snap.lotCodes || []) : (snap?.records || []).map(r => r.identity?.lotCode).filter(Boolean);
export const snapshotRecordOf = (snap, lotKey) => snapshotRecords(snap).find(r => r.key === lotKey) || null;
/** Agrega a una instantánea la copia completa de una suerte (Maestro vigente) si no la tenía; su procedencia queda
 *  propia si la generación difiere. Si no cabe, la suerte queda con su ficha esencial. */
export function withLotRecord(snap, reader, lotKey) {
  if (!snap || snap.format !== SNAPSHOT_FORMAT || (snap.records || []).some(r => r.key === lotKey)) return snap;
  const r = snapshotRecord(reader.byKey(lotKey)); if (!r) return snap;
  const restRows = (snap.lots?.rows || []).filter(row => row[0] !== lotKey), hadRow = restRows.length !== (snap.lots?.rows || []).length;
  const full = prune({...snap, records: [...(snap.records || []), {...fullRecord(r, snap), addedAt: new Date().toISOString()}], lots: table(restRows)});
  if (jsonBytes(full) <= SNAPSHOT_BUDGET) return {...full, records: full.records || []};
  return hadRow ? snap : {...snap, lots: table([...restRows, lotRow(r, snap)])};
}
/* ---------- Visitas que no caben en el servidor (instantánea de formato 1 de una finca grande) ----------
   Se compactan EN SITIO: mismo id, revisión siguiente, la cola se reemplaza (sin duplicados) y el error se limpia.
   La instantánea original queda en el teléfono (`masterSnapshotOriginal`, campo local: no viaja al servidor y se
   conserva al recibir cambios), así que no se pierde nada. */
export const LOCAL_VISIT_FIELDS = ['masterSnapshotOriginal'];
/* Solo las que el servidor rechazaría (registro cerca del límite de 65 536 bytes): las demás quedan intactas. */
export const RECORD_SAFE_BYTES = 56000;
const sendable = v => { const o = {...v}; for (const k of LOCAL_VISIT_FIELDS) delete o[k]; return o; };
export const visitBytes = v => jsonBytes(sendable(v));
export const needsSnapshotCompaction = v => !!v?.masterSnapshot && !v.deletedAt && v.masterSnapshot.format !== SNAPSHOT_FORMAT && visitBytes(v) > RECORD_SAFE_BYTES;
export function compactVisit(v) {
  return {...v, masterSnapshot: compactSnapshot(v.masterSnapshot, {scope: v.scope, lotKeys: v.lotKeys || []}), masterSnapshotOriginal: v.masterSnapshotOriginal || v.masterSnapshot, rev: (v.rev || 0) + 1};
}
/** Compacta las visitas guardadas que el servidor rechazaría. `store`: el módulo de almacenamiento. */
export async function repairOversizedVisits(store) {
  const ids = (await store.all('visits')).filter(needsSnapshotCompaction).map(v => v.id), out = [];
  for (const id of ids) {
    const r = await store.update('visits', id, cur => needsSnapshotCompaction(cur) ? compactVisit(cur) : null);
    if (r) out.push({id, before: r.masterSnapshot.compactedFrom?.bytes, after: jsonBytes(r.masterSnapshot)});
  }
  return out;
}
