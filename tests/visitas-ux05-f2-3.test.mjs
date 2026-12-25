import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../modules/visitas/js/trash.js';
import * as E from '../modules/visitas/js/edits.js';
import * as R from '../modules/visitas/js/rules.js';
import {changeList} from '../modules/visitas/js/changes.js';
import {renderReport, periodReportHtml, geojsonExport} from '../modules/visitas/js/reports.js';

const A = {code: '900', name: 'Finca Uno', zone: 'Z'}, at = '2026-12-10T10:00:00.000Z', later = '2026-12-11T09:00:00.000Z', by = 'Ana Pérez';
const base = () => ({
  visits: [{id: 'v1', rev: 3, producer: A, scope: 'suertes', lotKeys: ['900|001'], lotSources: {'900|001': 'gps'}, startedAt: at, status: 'cerrada', author: by, masterSnapshot: {dataVersion: 'm1', records: []}, general: {notes: 'n'}}],
  findings: [{id: 'h1', rev: 2, producer: A, producerCode: '900', visitId: 'v1', lotKey: '900|001', category: 'plagas', observation: 'Daño', observedAt: at, status: 'observado', author: by, gps: {source: 'device', lat: 12.1, lon: -86.2, accuracy: 6}, history: [{state: 'observado', at, by}]}],
  followups: [{id: 's1', rev: 1, kind: 'solicitud', state: 'pendiente', producer: A, producerCode: '900', producerName: 'Finca Uno', visitId: 'v1', findingId: 'h1', lotKey: '900|001', text: 'Urea', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq'}], createdAt: at, history: [{state: 'pendiente', at, by}]}],
  photos: [{id: 'p1', rev: 1, producer: A, producerCode: '900', visitId: 'v1', findingId: 'h1', lotKey: '900|001', sha256: 'abc', originalSha256: 'def', location: {source: 'exif', lat: 12.1, lon: -86.2}, addedAt: at}]});
const tec = (...names) => ({signed: true, admin: false, names}), omit = (o, ...ks) => Object.fromEntries(Object.entries(o).filter(([k]) => !ks.includes(k)));

test('Eliminar y recuperar cada tipo: vuelve idéntico; quedan dos revisiones con quién, cuándo y por qué', () => {
  const d = base();
  for (const s of ['visits', 'findings', 'followups', 'photos']) {
    const r = d[s][0], before = structuredClone(r), x = T.removeRecord(s, r, {by, at: later, reason: ' repetido '});
    assert.deepEqual(r, before, 'el original no se altera'); assert.equal(R.isLive(x), false); assert.equal(x.rev, r.rev + 1); assert.deepEqual([x.deletedAt, x.deletedBy, x.deleteReason, x.updatedAt], [later, by, 'repetido', later]);
    assert.equal(x.removedFromVisit, s === 'followups' ? true : undefined, 'lo que 1.10.0 entiende'); assert.equal(T.removeRecord(s, x, {by}), null, 'eliminar dos veces no escribe');
    const y = T.recoverRecord(s, x, {by: 'Admin', at: later}); assert.equal(R.isLive(y), true); assert.equal(y.rev, r.rev + 2);
    assert.deepEqual(omit(y, 'rev', 'updatedAt', 'revisions'), omit(r, 'rev', 'updatedAt', 'revisions'), 'vínculos, GPS, huellas e historial'); assert.deepEqual(y.revisions.map(v => [v.kind, v.by]), [['eliminado', by], ['recuperado', 'Admin']]); assert.equal(y.revisions[0].reason, 'repetido');
    assert.equal(T.recoverRecord(s, y, {by}), null); const l = changeList(s, y); assert.deepEqual(l.map(c => [c.kind, c.items[0].before, c.items[0].after]), [['recuperado', 'En la papelera', 'Vigente'], ['eliminado', 'Vigente', 'En la papelera']]);
  }
});
test('Seguimiento quitado con una versión anterior (sin fecha): aparece en la papelera y se recupera', () => {
  const f = {...base().followups[0], removedFromVisit: true, updatedAt: at}; assert.equal(T.isDeleted(f), true); assert.equal(T.deletedAtOf(f), at); assert.equal(R.isLive(T.recoverRecord('followups', f, {by, at: later})), true);
});
test('Un registro al límite de tamaño también se puede eliminar y recuperar', () => {
  const f = {...base().findings[0], observation: 'á'.repeat(32200)}; while (E.recordBytes('findings', f) < 64 * 1024 - 700) f.observation += 'xxxxxxxxxx';
  const x = T.removeRecord('findings', f, {by, at: later, reason: 'z'.repeat(900)}); assert.equal(R.isLive(x), false); assert.equal(x.deletedBy, by); assert.ok(E.recordBytes('findings', x) <= 64 * 1024); const y = T.recoverRecord('findings', x, {by, at: later}); assert.equal(R.isLive(y), true); assert.equal(y.observation, f.observation); assert.ok(E.recordBytes('findings', y) <= 64 * 1024);
});
test('Permiso: autor y administrador; quien eliminó puede recuperar; sin sesión es solo este teléfono', () => {
  const d = base(), f = d.findings[0]; assert.equal(T.permission('findings', f, tec('ana  perez'), d).ok, true, 'sin importar tildes ni espacios'); const no = T.permission('findings', f, tec('Luis'), d); assert.deepEqual([no.ok, no.author], [false, by]);
  assert.equal(T.permission('findings', f, {signed: true, admin: true, names: ['Luis']}, d).ok, true); assert.equal(T.permission('findings', f, {signed: false, names: ['Luis']}, d).ok, true);
  assert.equal(T.permission('photos', d.photos[0], tec('Luis'), d).ok, false, 'una foto sin autor toma el del hallazgo'); assert.equal(T.permission('photos', {...d.photos[0], author: 'Luis'}, tec('Luis'), d).ok, true);
  assert.deepEqual(T.permission('photos', {id: 'x'}, tec('Luis'), d), {ok: true, known: false}, 'no consta: se permite y se avisa');
  assert.equal(T.permission('findings', {...f, author: 'Luis'}, tec(by), d).ok, true, 'quien lo creó, aunque figure otra persona como técnico');
  assert.equal(T.permission('findings', {...f, deletedAt: at, deletedBy: 'Luis'}, tec('Luis'), d).ok, true); assert.equal(T.permission('findings', {...f, deletedAt: at, deletedBy: 'Admin'}, tec('Luis'), d).ok, false);
  assert.match(T.blockReason('findings', f, tec('Luis'), d), /Ana Pérez/); assert.equal(T.blockReason('findings', f, tec(by), d), '');
});
test('Una solicitud con reserva vigente no se elimina; con la reserva anulada, sí', () => {
  const d = base(), f = {...d.followups[0], reservations: [{id: 'r1', number: '45120', items: [{name: 'UREA', unit: 'qq', quantity: 5}], deliveries: []}]}; assert.match(T.blockReason('followups', f, tec(by), d), /45120/);
  assert.equal(T.blockReason('followups', {...f, reservations: [{...f.reservations[0], annulledAt: at}]}, tec(by), d), '');
});
test('Relacionados: se cuentan una vez y se conservan; al recuperar se ofrecen los padres y los de la misma operación', () => {
  const d = base(), items = [{store: 'visits', rec: d.visits[0]}, {store: 'findings', rec: d.findings[0]}]; assert.deepEqual(T.relatedTo(items, d).map(x => x.rec.id).sort(), ['p1', 's1']);
  const x = {...d, visits: [T.removeRecord('visits', d.visits[0], {by, at: later})], findings: [T.removeRecord('findings', d.findings[0], {by, at: later})], followups: [T.removeRecord('followups', d.followups[0], {by, at})]};
  const m = T.trashMates([{store: 'findings', rec: x.findings[0]}], x); assert.deepEqual([m.parents.map(p => p.rec.id), m.batch.map(p => p.rec.id)], [['v1'], []]); const v = T.trashMates([{store: 'visits', rec: x.visits[0]}], x); assert.deepEqual([v.parents.map(p => p.rec.id), v.batch.map(p => p.rec.id)], [[], ['h1']], 'lo eliminado en otro momento no se mezcla');
});
test('Parecidos: mismo tipo, lugar y texto con minutos de diferencia, o la misma foto; el resto no se señala', () => {
  const f = base().findings[0], mk = (id, o = {}) => ({store: 'findings', rec: {...f, id, ...o}}), min = n => new Date(Date.parse(at) + n * 60000).toISOString();
  const k = T.similarKeys([mk('a'), mk('b', {observedAt: min(2), observation: 'DANO '}), mk('c', {observedAt: min(200)}), mk('d', {category: 'malezas'}), mk('e', {lotKey: '900|002'}), mk('g', {observation: 'Otro'}), {store: 'photos', rec: {id: 'p', originalSha256: 'x'}}, {store: 'photos', rec: {id: 'q', sha256: 'x', addedAt: at}}, {store: 'photos', rec: {id: 'r', sha256: 'y'}}]);
  assert.deepEqual([...k].sort(), ['findings:a', 'findings:b', 'photos:p', 'photos:q']);
});
test('Deshacer la anulación de una reserva o de una entrega: vuelve a contar, si todavía cabe', () => {
  const f = {id: 's', kind: 'solicitud', items: [{name: 'UREA', unit: 'qq', quantity: 20}], reservations: [{id: 'r1', number: '1', items: [{name: 'UREA', unit: 'qq', quantity: 10}], deliveries: [{id: 'd1', items: [{name: 'UREA', unit: 'qq', quantity: 6}]}]}]}, w = {by, at};
  const a = E.annulDelivery(f, 'r1', 'd1', {...w, reason: 'no'}).next, b = E.restoreDelivery(a, 'r1', 'd1', {by, at: later}).next, del = b.reservations[0].deliveries[0]; assert.deepEqual(omit(del, 'revisions'), f.reservations[0].deliveries[0]); assert.equal(del.revisions[0].previous.annulNote, 'no'); assert.equal(E.restoreDelivery(b, 'r1', 'd1', w), null);
  const full = {...a, reservations: [{...a.reservations[0], deliveries: [...a.reservations[0].deliveries, {id: 'd2', items: [{name: 'UREA', unit: 'qq', quantity: 8}]}]}]}; assert.throws(() => E.restoreDelivery(full, 'r1', 'd1', w), /quedan|supera|pendiente/i);
  const n = {...f, reservations: [{...f.reservations[0], annulledAt: at, annulledBy: by, annulNote: 'x'}]}; assert.equal(E.restoreReservation(n, 'r1', w).next.reservations[0].annulledAt, undefined); assert.throws(() => E.restoreReservation({...n, reservations: [...n.reservations, {id: 'r2', number: '1', items: [], deliveries: []}]}, 'r1', w), /ya está registrada/);
});
test('Conflicto eliminar / editar: se une sin perder la edición y sin que nada reaparezca solo', () => {
  const f = base().findings[0], gone = {...T.removeRecord('findings', f, {by, at: later, reason: 'dup'}), rev: 3}, edited = {...f, observation: 'Corregido', rev: 3}, KEYS = ['observation', 'diagnosis', 'category'], d = E.serverDiff(gone, edited, KEYS); assert.ok(d.groups.includes('eliminado')); assert.ok(d.fields.includes('observation')); assert.ok(!d.fields.some(k => ['deletedAt', 'deletedBy', 'deleteReason'].includes(k)));
  const keep = E.mergeServer(gone, edited, KEYS, {observation: 'theirs', eliminado: 'mine'}, {by}), back = E.mergeServer(gone, edited, KEYS, {observation: 'theirs', eliminado: 'theirs'}, {by});
  assert.deepEqual([R.isLive(keep), keep.observation, keep.deleteReason], [false, 'Corregido', 'dup']); assert.deepEqual([R.isLive(back), back.observation, back.deletedBy, back.deleteReason], [true, 'Corregido', undefined, undefined]);
});
test('Una versión eliminada y la otra activa: se detecta en los cuatro tipos y en los dos sentidos', () => {
  const d = base(); for (const s of ['visits', 'findings', 'followups', 'photos']) { const r = d[s][0], x = T.removeRecord(s, r, {by, at: later}); assert.deepEqual([T.deletionClash(r, x), T.deletionClash(x, r), T.deletionClash(r, {...r, rev: 9}), T.deletionClash(x, {...x, rev: 9}), T.deletionClash(r, null), T.deletionClash(null, x)], [true, true, false, false, false, false], s); }
  assert.equal(T.deletionClash(d.followups[0], {...d.followups[0], removedFromVisit: true}), true, 'seguimiento quitado con 1.10.0');
});
test('Reactivado sin saber de la eliminación: se distingue de una recuperación hecha a propósito', () => {
  const d = base(); for (const s of ['visits', 'findings', 'followups', 'photos']) {
    const r = d[s][0], gone = T.removeRecord(s, r, {by, at: later}), back = T.recoverRecord(s, gone, {by, at: '2026-12-12T00:00:00.000Z'});
    assert.equal(T.lostDeletion(gone, {...r, rev: 9}), true, s); assert.equal(T.lostDeletion(gone, back), false, s); assert.equal(T.lostDeletion(gone, gone), false, s); assert.equal(T.lostDeletion(r, {...r, rev: 9}), false, s); assert.equal(T.lostDeletion(undefined, r), false, s);
    assert.equal(T.lostDeletion(T.removeRecord(s, back, {by, at: '2026-12-13T00:00:00.000Z'}), {...back, rev: 12}), true, 'segunda eliminación, copia que solo conoce la primera');
    const old = {...r, deletedAt: later}; assert.equal(T.lostDeletion(old, {...r, rev: 9}), false, 'eliminado con 1.10.0: sin historial no se puede saber, no se avisa');
  }
});
test('Informes: el hallazgo de una visita que está en la papelera sigue en el informe, como hallazgo de campo', () => {
  const d = base(), data = {visits: [], incompleteVisits: [], findings: d.findings, followups: [], photos: [], goneVisits: new Set(['v1'])}, input = {...data, from: '2026-12-01', to: '2026-12-31', all: data, applied: []};
  const h = renderReport(periodReportHtml, input, {}); assert.match(h, /Hallazgos de campo \(sin visita de campo\)[\s\S]*Finca Uno/); assert.doesNotMatch(renderReport(periodReportHtml, {...input, findings: [T.removeRecord('findings', d.findings[0], {by, at: later})]}, {}), /sin visita de campo/);
  return geojsonExport(data).text().then(t => assert.match(t, /campo/i));
});
test('Recuperar un registro cuyo hallazgo pasó a otro productor: se quita ese vínculo y queda en el historial', () => {
  const d = base(), s = T.removeRecord('followups', d.followups[0], {by, at}), data = {...d, followups: [s], findings: [{...d.findings[0], producer: {code: '901', name: 'Finca Dos'}, producerCode: '901', visitId: null}]};
  assert.deepEqual(T.foreignLinks('followups', s, data), ['findingId']); assert.deepEqual(T.foreignLinks('followups', s, {...d, followups: [s]}), []); const r = T.recoverRecord('followups', s, {by, at: later, unlink: ['findingId']}); assert.equal(r.findingId, null); assert.equal(r.visitId, 'v1'); assert.equal(r.revisions.at(-1).previous.findingId, 'h1');
});
