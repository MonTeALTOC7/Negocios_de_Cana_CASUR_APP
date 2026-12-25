/* Corregir registros existentes (UX05 F2.1). Reglas puras: no leen ni escriben; model.js las aplica en una transacción.

   - El identificador, la autoría, la fecha de creación y el historial no cambian. Cada corrección sube UNA revisión y
     deja en `revisions` quién, cuándo, qué, el valor anterior y el motivo.
   - La lectura del GPS (`gps` del hallazgo, `location` de la foto) y los archivos de las fotos no se tocan nunca.
   - Dos registros de productores distintos no pueden quedar vinculados: el que no se mueve se desvincula.
   - Nada se deduce: si una suerte no tiene equivalente claro en el destino, se pregunta. */
import * as R from './rules.js';
import {jsonBytes, visitBytes, RECORD_SAFE_BYTES, LOCAL_VISIT_FIELDS} from './snapshot.js';

/* ---------- Historial de cambios ---------- */
// Un campo que nunca se llenó (sin dato) y uno vacío son lo mismo: abrir el formulario no es un cambio.
const bare = v => v === undefined || v === '' ? null : v;
const same = (a, b) => JSON.stringify(bare(a)) === JSON.stringify(bare(b));
export const diffKeys = (a, b, keys) => keys.filter(k => !same(a?.[k], b?.[k]));
const pick = (r, keys) => Object.fromEntries(keys.map(k => [k, r?.[k] ?? null]));
/** Ventana en la que los guardados automáticos de una misma edición son UN cambio (escribir un párrafo guarda cada
 *  medio segundo: sin esto, el historial repetía el texto decenas de veces y podía pasar el límite del servidor). */
export const EDIT_WINDOW_MS = 10 * 60000;
/** Agrega un cambio al historial. `merge`: se une al anterior si es de la misma persona, sin motivo y reciente (conserva
 *  el valor de ANTES de empezar a editar). */
export function withRevision(cur, next, {by = '', at = new Date().toISOString(), reason = '', changed, kind = null, merge = false, extra = {}, previous = null}) {
  const list = cur.revisions || [], last = list.at(-1), rev = (cur.rev || 0) + 1, prev = previous || pick(cur, changed), why = String(reason || '').trim();
  if (merge && last && !last.kind && !last.reason && !why && (last.by || '') === (by || '') && Date.parse(at) - Date.parse(last.at) < EDIT_WINDOW_MS && Date.parse(at) >= Date.parse(last.at)) {
    const joined = {...last, rev, at, since: last.since || last.at, changed: [...new Set([...(last.changed || []), ...changed])], previous: {...prev, ...(last.previous || {})}};
    return {...next, revisions: [...list.slice(0, -1), joined]};
  }
  return {...next, revisions: [...list, {rev, at, by, changed, reason: why, ...(kind ? {kind} : {}), ...extra, previous: prev}]};
}
/** Tamaño de lo que viaja al servidor (sin archivos ni campos locales). */
export function recordBytes(storeName, rec) {
  if (storeName === 'visits') return visitBytes(rec);
  if (storeName !== 'photos') return jsonBytes(rec);
  const {blob, thumb, blobSha, ...rest} = rec; return jsonBytes(rest);
}
/** Se avisa ANTES de guardar: un registro que el servidor rechazaría no se guarda a medias. */
export function assertFits(storeName, rec) {
  const n = recordBytes(storeName, rec);
  if (n > RECORD_SAFE_BYTES) throw Object.assign(Error(`El registro, con su historial de cambios, quedaría demasiado grande para sincronizarse (${Math.round(n / 1024)} KB). Acortá el texto o seguí en un registro nuevo. No se guardó el cambio.`), {code: 'TOO_LARGE'});
  return rec;
}

/* ---------- Edición simultánea ----------
   `base`: lo que se abrió · `mine`: lo escrito · `theirs`: lo guardado mientras tanto. Lo que cambió un solo lado se une
   solo; lo que cambiaron los dos se pregunta. */
export function threeWay(base, mine, theirs, keys) {
  const take = [], conflicts = [];
  for (const k of keys) {
    if (same(mine?.[k], theirs?.[k])) continue;
    const iChanged = base === null || !same(base?.[k], mine?.[k]), theyChanged = base === null || !same(base?.[k], theirs?.[k]);
    if (iChanged && theyChanged) conflicts.push(k); else if (iChanged) take.push(k);
  }
  return {take, conflicts};
}
/** Une las dos versiones. `choice[k]`: 'mine' (por omisión) · 'theirs' · 'both' (textos, uno debajo del otro). La versión que
 *  no queda va al historial: ningún texto se pierde. */
export function mergeVersions({base, mine, theirs, keys, choice = {}, by = '', at = new Date().toISOString()}) {
  const {take, conflicts} = threeWay(base, mine, theirs, keys), out = {...theirs}, kept = {};
  for (const k of take) out[k] = mine[k];
  for (const k of conflicts) {
    const c = choice[k] || 'mine', texts = typeof mine[k] === 'string' && typeof theirs[k] === 'string';
    if (c === 'both' && texts) out[k] = [theirs[k], mine[k]].filter(t => t.trim()).join('\n\n');
    else { out[k] = c === 'theirs' ? theirs[k] : mine[k]; kept[k] = (c === 'theirs' ? mine[k] : theirs[k]) ?? null; }
  }
  const lost = Object.keys(kept);
  return {value: lost.length ? withRevision(theirs, out, {by, at, changed: lost, kind: 'edicion-simultanea', previous: kept}) : out, take, conflicts, lost};
}

/* Conflicto con el servidor: dos equipos cambiaron el mismo registro sin verse. No hay una base común: se comparan los
   campos editables uno por uno y el resto por grupos con sentido propio. El historial de los dos se une siempre. */
export const GROUPS = {lugar: {label: 'Finca y suerte', keys: ['producer', 'producerCode', 'producerName', 'lotKey', 'lotKeys', 'scope', 'lotSources', 'record', 'dataVersion', 'masterSnapshot']},
  estado: {label: 'Estado', keys: ['status', 'state', 'closedAt', 'draft']}, vinculos: {label: 'Vínculos', keys: ['visitId', 'findingId', 'followupId', 'attentionId', 'followupOf', 'relatedTo', 'observationId']},
  seguimiento: {label: 'Seguimiento programado', keys: ['followup']}, reservas: {label: 'Reservas y entregas', keys: ['reservations']}, eliminado: {label: 'Eliminación', keys: ['deletedAt', 'removedFromVisit', 'deletedBy', 'deleteReason']}};
const union = (a, b) => { const seen = new Set(), out = []; for (const x of [...(a || []), ...(b || [])]) { const k = JSON.stringify(x); if (!seen.has(k)) { seen.add(k); out.push(x); } } return out.sort((x, y) => String(x.at || '').localeCompare(String(y.at || ''))); };
/** Qué difiere entre lo de este teléfono y lo del servidor: {fields: [editables], groups: [grupos]}. */
export const serverDiff = (mine, theirs, keys) => ({fields: diffKeys(mine, theirs, keys), groups: Object.keys(GROUPS).filter(g => diffKeys(mine, theirs, GROUPS[g].keys).length)});
/** Une las dos según lo elegido. Lo que no queda va al historial (salvo las instantáneas, que son del Maestro). */
export function mergeServer(mine, theirs, keys, choice = {}, {by = '', at = new Date().toISOString()} = {}) {
  const d = serverDiff(mine, theirs, keys), out = {...theirs}, kept = {}, put = (k, v) => { if (v === undefined) delete out[k]; else out[k] = v; };
  for (const k of d.fields) {
    const c = choice[k] || 'mine';
    if (c === 'both' && typeof mine[k] === 'string' && typeof theirs[k] === 'string') out[k] = [theirs[k], mine[k]].filter(t => t.trim()).join('\n\n');
    else { put(k, c === 'theirs' ? theirs[k] : mine[k]); kept[k] = (c === 'theirs' ? mine[k] : theirs[k]) ?? null; }
  }
  for (const g of d.groups) for (const k of GROUPS[g].keys) {
    if (same(mine[k], theirs[k])) continue;
    const c = choice[g] || 'mine'; put(k, c === 'theirs' ? theirs[k] : mine[k]);
    if (!['record', 'masterSnapshot', 'dataVersion', 'lotSources', 'producerCode', 'producerName'].includes(k)) kept[k] = (c === 'theirs' ? mine[k] : theirs[k]) ?? null;
  }
  for (const k of ['history', 'linkHistory', 'revisions', 'communications']) if (mine[k] || theirs[k]) out[k] = union(theirs[k], mine[k]);
  const changed = Object.keys(kept);
  return {...(changed.length ? withRevision(out, out, {by, at, changed, kind: 'edicion-simultanea', previous: kept}) : out), updatedAt: at, rev: Math.max(mine.rev || 0, theirs.rev || 0) + 1};
}

/* ---------- Corregir la ubicación ---------- */
export const codeOf = r => r?.producer?.code || r?.producerCode || null;
export const keyOf = (s, r) => `${s}:${r.id}`;
/** Suertes que declara un registro. */
export const lotsOf = (storeName, r) => storeName === 'visits' ? (r.scope === 'finca' ? [] : [...(r.lotKeys || [])]) : R.scopeOf(r).lotKeys;
export const LINKS = {visits: {followupOf: null}, findings: {visitId: 'visits'}, followups: {visitId: 'visits', findingId: 'findings', attentionId: 'followups', relatedTo: null}, photos: {visitId: 'visits', findingId: 'findings', followupId: 'followups'}};
/** Registros VIVOS que cuelgan de uno (y los que cuelgan de esos), en orden y sin repetir. `data`: {visits, findings, followups, photos}. */
export function dependents(storeName, rec, data) {
  const out = new Map(), queue = [[storeName, rec]], FIELD = {visits: 'visitId', findings: 'findingId'};
  while (queue.length) {
    const [s, r] = queue.shift();
    for (const child of ['findings', 'followups', 'photos']) for (const x of data[child] || []) {
      if (!R.isLive(x) || (child === storeName && x.id === rec.id) || out.has(keyOf(child, x))) continue;
      const f = s === 'followups' ? (child === 'photos' ? 'followupId' : child === 'followups' ? 'attentionId' : null) : s === 'findings' && child === 'findings' ? null : FIELD[s];
      if (!f || x[f] !== r.id) continue;
      out.set(keyOf(child, x), {store: child, rec: x, parent: keyOf(s, r)}); queue.push([child, x]);
    }
  }
  return [...out.values()];
}
export const UNLINK = 'desvincular';
/**
 * Plan de una corrección: qué registros cambian y cómo, sin escribir nada.
 *  dest: {farmCode, lotKeys: [] (ninguna = finca completa)} · selected: Set de claves «almacén:id» que se mueven con él ·
 *  map: {suerteVieja: suerteNueva | '' (finca completa) | UNLINK (sacar de la visita; solo en la misma finca)}
 * Una visita que pasa a «finca completa» sigue incluyendo todas sus suertes: no pide equivalencias.
 * Devuelve {changes: [{store, rec, from, to, main, unlink: [campos], leaves}], asks: [suertes sin equivalente], farmChange, unlinks}.
 */
export function planMove(storeName, rec, dest, data, {selected = new Set(), map = {}} = {}) {
  const from = codeOf(rec), farmChange = from !== dest.farmCode, O = lotsOf(storeName, rec), N = [...new Set(dest.lotKeys || [])], gone = storeName === 'visits' && !farmChange && !N.length ? [] : O.filter(k => !N.includes(k)), added = N.filter(k => !O.includes(k));
  const kids = dependents(storeName, rec, data), asks = new Set(), auto = gone.length === 1 && added.length <= 1 && (storeName !== 'visits' || added.length === 1 || farmChange) ? {[gone[0]]: added[0] ?? ''} : {};
  const resolve = k => {
    if (!farmChange && !gone.includes(k)) return k;                    // sigue siendo una suerte válida: no se toca
    if (k in map && map[k] !== null && map[k] !== undefined) return map[k];
    if (k in auto) return auto[k];
    asks.add(k); return k;
  };
  const changes = [{store: storeName, rec, main: true, from: O, to: N}], moved = new Set([keyOf(storeName, rec)]);
  for (const c of kids) {
    if (!selected.has(keyOf(c.store, c.rec))) continue;
    const old = lotsOf(c.store, c.rec), to = old.map(resolve), leaves = to.includes(UNLINK);
    let next = [...new Set(to.filter(k => k && k !== UNLINK))];
    if (leaves) next = old;                                             // sale de la visita con su suerte tal como está
    if (!old.length && !O.length && N.length === 1 && storeName !== 'visits') next = N;   // hallazgo de «finca completa» que pasa a una suerte: sus fotos también
    moved.add(keyOf(c.store, c.rec));
    if (farmChange || leaves || !same(old, next)) changes.push({store: c.store, rec: c.rec, main: false, from: old, to: next, leaves});
  }
  // Vínculos entre productores distintos (o con la visita que se deja): se quitan del registro que los guarda.
  const newCode = (s, r) => moved.has(keyOf(s, r)) ? dest.farmCode : codeOf(r), byKey = new Map(changes.map(c => [keyOf(c.store, c.rec), c]));
  for (const s of ['visits', 'findings', 'followups', 'photos']) for (const r of data[s] || []) {
    const k = keyOf(s, r), cut = [];
    if (!R.isLive(r) && !moved.has(k)) continue;
    for (const [field, target] of Object.entries(LINKS[s])) {
      if (!r[field]) continue;
      const tStores = target ? [target] : ['findings', 'followups', 'visits'], ts = tStores.find(t => (data[t] || []).some(x => x.id === r[field])); if (!ts) continue;
      const t = data[ts].find(x => x.id === r[field]);
      if (!moved.has(k) && !moved.has(keyOf(ts, t))) continue;          // la corrección no toca ninguno de los dos
      const a = newCode(s, r), b = newCode(ts, t);
      if (a && b && a !== b) cut.push(field);
      else if (field === 'visitId' && byKey.get(k)?.leaves && storeName === 'visits' && r.visitId === rec.id) cut.push(field);
    }
    if (!cut.length) continue;
    if (byKey.has(k)) byKey.get(k).unlink = cut; else { const c = {store: s, rec: r, main: false, from: lotsOf(s, r), to: lotsOf(s, r), unlink: cut, stays: true}; byKey.set(k, c); changes.push(c); }
  }
  return {changes, asks: [...asks], farmChange, from, unlinks: changes.reduce((n, c) => n + (c.unlink?.length || 0), 0)};
}
/** Visita que habría que ampliar: el registro queda en una suerte que su visita (de la misma finca) no incluye. */
export function visitToExtend(storeName, rec, dest, visit) {
  if (storeName === 'visits' || !visit || !R.isLive(visit) || codeOf(visit) !== dest.farmCode || visit.scope === 'finca') return [];
  return (dest.lotKeys || []).filter(k => !visit.lotKeys.includes(k));
}
const lotText = keys => !keys?.length ? 'finca completa' : (keys.length > 1 ? 'suertes ' : 'suerte ') + keys.map(k => String(k).split('|')[1]).join(', ');
export const placeOf = (producer, keys) => `${producer?.name || 'sin identificar'} · ${lotText(keys)}`;
const LOC_KEYS = {findings: ['producer', 'lotKey', 'record', 'dataVersion', 'phenology'], followups: ['producer', 'lotKey', 'lotKeys', 'scope'], photos: ['producer', 'lotKey', 'record', 'dataVersion'], visits: ['producer', 'scope', 'lotKeys', 'lotSources']};
/**
 * Aplica un cambio del plan a un registro. `ctx`: {producer, records: Map(suerte → instantánea), dataVersion, stage(record, at), snapshot?}.
 */
export function applyMove(change, ctx, {by = '', at = new Date().toISOString(), reason = ''} = {}) {
  const {store: s, rec, to, unlink = [], stays, leaves} = change;
  let next = {...rec};
  if (!stays && !leaves) {
    if (s === 'visits') {
      const scope = to.length ? 'suertes' : 'finca';
      next = {...next, producer: {...ctx.producer}, scope, lotKeys: [...to], lotSources: Object.fromEntries(to.map(k => [k, rec.lotSources?.[k] || 'manual'])), ...(ctx.snapshot ? {masterSnapshot: ctx.snapshot} : {})};
      // La instantánea original completa queda en ESTE teléfono (campo local); en el historial, solo su procedencia.
      if (ctx.resnap && rec.masterSnapshot) next[LOCAL_VISIT_FIELDS[0]] = rec[LOCAL_VISIT_FIELDS[0]] || rec.masterSnapshot;
    } else if (s === 'followups') {
      next = {...next, producer: {...ctx.producer}, producerCode: ctx.producer.code, producerName: ctx.producer.name, lotKey: to[0] ?? null};
      if (to.length > 1) { next.lotKeys = [...to]; next.scope = {type: 'suertes'}; } else { delete next.lotKeys; delete next.scope; }
    } else {
      const record = to[0] ? ctx.records.get(to[0]) || null : null;
      next = {...next, producer: {...ctx.producer}, producerCode: ctx.producer.code, lotKey: to[0] ?? null, record, dataVersion: ctx.dataVersion};
      if (s === 'findings') { next.draft = false; const st = ctx.stage?.(record, rec.observedAt); next.phenology = st ? {...st, corrected: rec.phenology?.corrected ?? null} : null; }
    }
  }
  for (const f of unlink) next = R.link(next, f, null, {by, at, note: 'Corrección de ubicación'}) || next;
  const changed = [...diffKeys(rec, next, LOC_KEYS[s]), ...unlink];
  if (!changed.length) return null;
  const previous = pick(rec, changed);
  if (s === 'visits' && ctx.resnap && !stays) previous.snapshot = {dataVersion: rec.masterSnapshot?.dataVersion ?? null, takenAt: rec.masterSnapshot?.takenAt ?? null};
  next = withRevision(rec, next, {by, at, reason, changed, kind: 'ubicacion', previous, extra: {...(rec.status === 'cerrada' ? {afterClose: true} : {})}});
  if (s === 'findings' || s === 'followups') {
    const was = placeOf(rec.producer || (rec.producerCode ? {name: rec.producerName} : null), change.from), now = stays || leaves ? '' : placeOf(ctx.producer, to);
    next.history = [...(rec.history || []), {state: s === 'findings' ? rec.status : rec.state, ...(now && was !== now ? {event: 'Ubicación corregida'} : {event: 'Vínculo retirado'}), at, by, note: [now && was !== now ? `Ubicación corregida: ${was} → ${now}` : 'Vínculo retirado: corrección de ubicación', String(reason || '').trim()].filter(Boolean).join('. ')}];
  }
  return assertFits(s, {...next, updatedAt: at, rev: (rec.rev || 0) + 1});
}

/* ---------- Reservas y entregas ---------- */
const cleanItems = items => (items || []).filter(i => Number(i.quantity) > 0).map(i => ({code: i.code || null, name: i.name || '', unit: i.unit || '', quantity: Number(i.quantity)}));
const liveDeliveries = res => (res.deliveries || []).filter(d => !d.removedAt);
const needReason = why => { const t = String(why || '').trim(); if (!t) throw Error('Indicá el motivo de la corrección.'); return t; };
const childRevision = (cur, next, {by, at, reason, keys}) => { const changed = diffKeys(cur, next, keys); return changed.length ? {...next, revisions: [...(cur.revisions || []), {at, by, reason, changed, previous: pick(cur, changed)}]} : null; };
const findRes = (f, id) => { const r = (f?.reservations || []).find(x => x.id === id); if (!r) throw Error('Reserva no encontrada.'); if (r.annulledAt) throw Error('La reserva está anulada: registrá una nueva.'); return r; };
const putRes = (f, res) => ({...f, reservations: f.reservations.map(r => r.id === res.id ? res : r)});
/** Corrige una reserva. Lo reservado nunca queda por debajo de lo ya entregado. */
export function editReservation(f, id, {number, date, items, note = ''}, {by = '', at, reason}) {
  const res = findRes(f, id), why = needReason(reason), n = String(number || '').trim(), list = cleanItems(items);
  if (!n) throw Error('Indicá el número de reserva de SIAGRI.'); if (!list.length) throw Error('Indicá al menos un concepto con cantidad reservada.');
  if (f.reservations.some(r => r.id !== id && !r.removedAt && !r.annulledAt && r.number === n)) throw Error(`La reserva ${n} ya está registrada en esta solicitud.`);
  const next = childRevision(res, {...res, number: n, date: date || res.date, items: list, note: String(note).trim()}, {by, at, reason: why, keys: ['number', 'date', 'items', 'note']});
  if (!next) return null;
  for (const t of R.reservationTotals(next, f)) if (t.delivered > t.reserved + 1e-9) throw Error(`«${t.name || t.code}»: ya se entregaron ${t.delivered} ${t.unit}; la reserva no puede quedar en ${t.reserved}.`.replace(/ +/g, ' '));
  return {next: putRes(f, next), note: `Reserva ${n} corregida: ${why}`};
}
/** Corrige una entrega; se valida contra lo reservado sin contarla a ella misma. */
export function editDelivery(f, resId, id, {date, items, note = ''}, {by = '', at, reason}) {
  const res = findRes(f, resId), del = liveDeliveries(res).find(d => d.id === id); if (!del) throw Error('Entrega no encontrada.');
  const why = needReason(reason), list = R.validateDelivery({...res, deliveries: res.deliveries.filter(d => d.id !== id)}, items, f);
  const next = childRevision(del, {...del, date: date || del.date, items: list, note: String(note).trim()}, {by, at, reason: why, keys: ['date', 'items', 'note']});
  return next && {next: putRes(f, {...res, deliveries: res.deliveries.map(d => d.id === id ? next : d)}), note: `Entrega de la reserva ${res.number} corregida: ${why}`};
}
/** Anula una entrega: deja de contar (también en 1.10.0, que ignora las que tienen `removedAt`) y queda a la vista con su motivo. */
export function annulDelivery(f, resId, id, {by = '', at, reason}) {
  const res = findRes(f, resId), del = liveDeliveries(res).find(d => d.id === id); if (!del) throw Error('Entrega no encontrada.');
  const why = needReason(reason);
  return {next: putRes(f, {...res, deliveries: res.deliveries.map(d => d.id === id ? {...d, removedAt: at, annulledAt: at, annulledBy: by, annulNote: why} : d)}), note: `Entrega de la reserva ${res.number} anulada: ${why}`};
}
/** Deshace la anulación de una reserva: vuelve a contar, con sus entregas. La anulación queda en el historial de la reserva. */
export function restoreReservation(f, id, {by = '', at}) {
  const res = (f?.reservations || []).find(r => r.id === id); if (!res) throw Error('Reserva no encontrada.'); if (!res.annulledAt) return null;
  if (f.reservations.some(r => r.id !== id && !r.removedAt && !r.annulledAt && r.number === res.number)) throw Error(`La reserva ${res.number} ya está registrada de nuevo en esta solicitud: anulá esa antes de deshacer.`);
  const {annulledAt, annulledBy, annulNote, ...rest} = res;
  return {next: putRes(f, {...rest, revisions: [...(res.revisions || []), {at, by, kind: 'anulacion-deshecha', reason: '', changed: ['annulledAt'], previous: {annulledAt, annulledBy: annulledBy || '', annulNote: annulNote || ''}}]}), note: `Anulación de la reserva ${res.number} deshecha`};
}
/** Deshace la anulación de una entrega, si todavía cabe en lo reservado. */
export function restoreDelivery(f, resId, id, {by = '', at}) {
  const res = findRes(f, resId), del = (res.deliveries || []).find(d => d.id === id); if (!del) throw Error('Entrega no encontrada.'); if (!del.annulledAt) return null;
  R.validateDelivery(res, del.items, f);
  const {removedAt, annulledAt, annulledBy, annulNote, ...rest} = del;
  return {next: putRes(f, {...res, deliveries: res.deliveries.map(d => d.id === id ? {...rest, revisions: [...(del.revisions || []), {at, by, kind: 'anulacion-deshecha', reason: '', changed: ['annulledAt'], previous: {annulledAt, annulledBy: annulledBy || '', annulNote: annulNote || ''}}]} : d)}), note: `Anulación de una entrega de la reserva ${res.number} deshecha`};
}
/** Conceptos con reserva vigente que la edición quitaría o cambiaría de nombre o unidad: primero se corrige la reserva. */
export function orphanReserved(f, items) {
  const before = R.requestSupply(f).filter(x => x.reserved > 0), after = new Set(R.requestSupply({...f, items, product: '', quantity: null, area: null}).filter(x => x.requested !== null || x.reserved === 0).map(x => x.key));
  return before.filter(x => x.requested !== null && !after.has(x.key)).map(x => x.name);
}
