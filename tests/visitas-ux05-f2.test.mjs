import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../modules/visitas/js/edits.js';
import * as C from '../modules/visitas/js/changes.js';
import * as R from '../modules/visitas/js/rules.js';

const A = {code: '900', name: 'Finca Uno', zone: 'Z'}, B = {code: '901', name: 'Finca Dos', zone: 'Z'};
const k = (f, n) => `${f}|${n}`, at = '2026-12-10T10:00:00.000Z', who = {by: 'Ana', at};
const rec = key => ({key, identity: {farmCode: key.split('|')[0], lot: key.split('|')[1]}});
const base = () => {
  const visit = {id: 'v1', rev: 3, producer: A, scope: 'suertes', lotKeys: [k('900', '001'), k('900', '002')], lotSources: {[k('900', '001')]: 'gps', [k('900', '002')]: 'manual'}, startedAt: at, status: 'cerrada', masterSnapshot: {dataVersion: 'm1', takenAt: at, records: []}, revisions: []};
  const f1 = {id: 'h1', rev: 2, producer: A, producerCode: '900', visitId: 'v1', lotKey: k('900', '001'), record: rec(k('900', '001')), category: 'plagas', observation: 'Daño', observedAt: at, status: 'observado', gps: {source: 'device', lat: 12.1, lon: -86.2, accuracy: 7}, history: [{state: 'observado', at}]};
  const f2 = {id: 'h2', rev: 1, producer: A, producerCode: '900', visitId: 'v1', lotKey: k('900', '002'), category: 'malezas', observation: '', observedAt: at, status: 'observado'};
  const s1 = {id: 's1', rev: 1, kind: 'recomendacion', state: 'pendiente', producer: A, producerCode: '900', producerName: 'Finca Uno', visitId: 'v1', findingId: 'h1', lotKey: k('900', '001'), text: 'Aplicar', createdAt: at, history: []};
  const p1 = {id: 'p1', rev: 1, producer: A, producerCode: '900', visitId: 'v1', findingId: 'h1', lotKey: k('900', '001'), sha256: 'abc', originalSha256: 'def', location: {lat: 12.1, lon: -86.2}, addedAt: at};
  const p2 = {id: 'p2', rev: 1, producer: A, producerCode: '900', visitId: 'v1', followupId: 's1', lotKey: k('900', '001'), sha256: 'ghi', addedAt: at};
  return {visits: [visit], findings: [f1, f2], followups: [s1], photos: [p1, p2]};
};
const all = kids => new Set(kids.map(c => E.keyOf(c.store, c.rec)));
const ctx = (producer, ...keys) => ({producer, records: new Map(keys.map(x => [x, rec(x)])), dataVersion: 'm2', stage: r => r ? {computed: 'Gran crecimiento', ageDays: 90, type: 'plantia'} : null, snapshot: {dataVersion: 'm2', takenAt: at, records: []}, resnap: true});

test('Dependientes: hallazgo → seguimiento → foto, en cadena; lo eliminado no cuenta', () => {
  const d = base(); assert.deepEqual(E.dependents('findings', d.findings[0], d).map(c => c.rec.id), ['s1', 'p1', 'p2']);
  assert.deepEqual(E.dependents('visits', d.visits[0], d).map(c => c.rec.id).sort(), ['h1', 'h2', 'p1', 'p2', 's1']);
  d.followups[0].deletedAt = at; assert.deepEqual(E.dependents('findings', d.findings[0], d).map(c => c.rec.id), ['p1']);
});
test('Cambio de suerte: mueve lo marcado; GPS y huellas de las fotos no cambian; una revisión y el mismo id', () => {
  const d = base(), f = d.findings[0], dest = {farmCode: '900', lotKeys: [k('900', '003')]}, plan = E.planMove('findings', f, dest, d, {selected: all(E.dependents('findings', f, d))});
  assert.deepEqual(plan.changes.map(c => c.rec.id), ['h1', 's1', 'p1', 'p2']); assert.deepEqual(plan.asks, []); assert.equal(plan.unlinks, 0); assert.equal(plan.farmChange, false);
  const out = plan.changes.map(c => E.applyMove(c, ctx(A, k('900', '003')), who));
  for (const [i, o] of out.entries()) { const c = plan.changes[i].rec; assert.equal(o.id, c.id); assert.equal(o.rev, c.rev + 1); assert.equal(o.lotKey, k('900', '003')); assert.equal(o.revisions.length, 1); assert.equal(o.revisions[0].kind, 'ubicacion'); }
  assert.deepEqual(out[0].gps, f.gps); assert.equal(out[0].phenology.computed, 'Gran crecimiento'); assert.equal(out[2].sha256, 'abc'); assert.equal(out[2].originalSha256, 'def'); assert.deepEqual(out[2].location, d.photos[0].location); assert.match(out[0].history.at(-1).note, /suerte 001 → Finca Uno · suerte 003/);
  assert.equal(f.lotKey, k('900', '001'), 'el registro original no se altera');
  const h = out[0].history.at(-1); assert.equal(h.event, 'Ubicación corregida'); assert.equal(h.state, 'observado', 'las versiones anteriores siguen leyendo el estado'); assert.equal(R.eventNote(h), 'Finca Uno · suerte 001 → Finca Uno · suerte 003'); assert.equal(R.chronology(out[0]).find(e => e.label === 'Ubicación corregida').note, R.eventNote(h));
});
test('Cambio de finca sin llevar un seguimiento: se queda en su finca y se quitan los vínculos entre productores', () => {
  const d = base(), f = d.findings[0], plan = E.planMove('findings', f, {farmCode: '901', lotKeys: [k('901', '010')]}, d, {selected: new Set(['photos:p1'])});
  const by = Object.fromEntries(plan.changes.map(c => [c.rec.id, c]));
  assert.deepEqual(by.h1.unlink, ['visitId']); assert.deepEqual(by.p1.unlink, ['visitId']); assert.deepEqual(by.s1.unlink, ['findingId']); assert.equal(by.s1.stays, true); assert.equal(by.p2, undefined, 'la foto del seguimiento sigue con él'); assert.equal(plan.unlinks, 3);
  const s = E.applyMove(by.s1, ctx(B, k('901', '010')), {...who, reason: 'Finca equivocada'}); assert.equal(s.findingId ?? null, null); assert.equal(s.producerCode, '900'); assert.equal(s.lotKey, k('900', '001')); assert.equal(s.visitId, 'v1');
  const h = E.applyMove(by.h1, ctx(B, k('901', '010')), {...who, reason: 'Finca equivocada'}); assert.equal(h.producer.code, '901'); assert.equal(h.visitId ?? null, null); assert.equal(h.revisions[0].reason, 'Finca equivocada'); assert.equal(h.revisions[0].previous.producer.code, '900');
});
test('Visita: quitar una suerte con registros pregunta; se pueden reasignar o sacar de la visita', () => {
  const d = base(), v = d.visits[0], sel = all(E.dependents('visits', v, d)), dest = {farmCode: '900', lotKeys: [k('900', '001')]};
  assert.deepEqual(E.planMove('visits', v, dest, d, {selected: sel}).asks, [k('900', '002')]);
  const move = E.planMove('visits', v, dest, d, {selected: sel, map: {[k('900', '002')]: k('900', '001')}}); assert.deepEqual(move.asks, []); assert.deepEqual(move.changes.map(c => c.rec.id), ['v1', 'h2']);
  const out = E.planMove('visits', v, dest, d, {selected: sel, map: {[k('900', '002')]: E.UNLINK}}), h2 = out.changes.find(c => c.rec.id === 'h2'); assert.deepEqual(h2.unlink, ['visitId']); assert.equal(h2.leaves, true);
  const n = E.applyMove(h2, ctx(A), who); assert.equal(n.lotKey, k('900', '002'), 'conserva su suerte'); assert.equal(n.visitId ?? null, null);
  assert.deepEqual(E.planMove('visits', v, {farmCode: '900', lotKeys: []}, d, {selected: sel}).asks, [], 'pasar a finca completa no pide nada');
});
test('Visita que cambia de finca: nueva instantánea; la original queda solo en este teléfono', () => {
  const d = base(), v = d.visits[0], sel = all(E.dependents('visits', v, d)), dest = {farmCode: '901', lotKeys: [k('901', '010'), k('901', '011')]};
  assert.equal(E.planMove('visits', v, dest, d, {selected: sel}).asks.length, 2);
  const plan = E.planMove('visits', v, dest, d, {selected: sel, map: {[k('900', '001')]: k('901', '010'), [k('900', '002')]: k('901', '011')}}); assert.equal(plan.changes.length, 6); assert.equal(plan.unlinks, 0, 'todo se mueve junto: ningún vínculo se rompe');
  const n = E.applyMove(plan.changes[0], ctx(B, ...dest.lotKeys), {...who, reason: 'Era la otra finca'});
  assert.equal(n.masterSnapshot.dataVersion, 'm2'); assert.equal(n.masterSnapshotOriginal.dataVersion, 'm1'); assert.deepEqual(n.revisions[0].previous.snapshot, {dataVersion: 'm1', takenAt: at}); assert.equal(n.revisions[0].afterClose, true);
  assert.equal(E.recordBytes('visits', n) < E.recordBytes('visits', {...n, x: n.masterSnapshotOriginal}), true);
});
test('La visita se amplía solo si el registro queda en una suerte que no incluye', () => {
  const d = base(), v = d.visits[0], f = d.findings[0];
  assert.deepEqual(E.visitToExtend('findings', f, {farmCode: '900', lotKeys: [k('900', '003')]}, v), [k('900', '003')]);
  assert.deepEqual(E.visitToExtend('findings', f, {farmCode: '900', lotKeys: [k('900', '002')]}, v), []); assert.deepEqual(E.visitToExtend('findings', f, {farmCode: '901', lotKeys: [k('901', '1')]}, v), []);
});
test('Autoguardado: escribir un párrafo es UN cambio con el texto de antes de empezar', () => {
  let cur = {id: 'h', rev: 1, observation: 'Original', revisions: []};
  for (let i = 0; i < 200; i++) { const t = new Date(Date.parse(at) + i * 450).toISOString(); cur = {...E.withRevision(cur, {...cur, observation: 'x'.repeat(i)}, {by: 'Ana', at: t, changed: ['observation'], merge: true}), rev: cur.rev + 1}; }
  assert.equal(cur.revisions.length, 1); assert.equal(cur.revisions[0].previous.observation, 'Original');
  const later = E.withRevision(cur, {...cur, observation: 'y'}, {by: 'Ana', at: '2026-12-10T12:00:00.000Z', changed: ['observation'], merge: true}); assert.equal(later.revisions.length, 2, 'otra sesión de trabajo es otro cambio');
  assert.equal(E.withRevision(cur, {...cur, observation: 'y'}, {by: 'Beto', at: cur.revisions[0].at, changed: ['observation'], merge: true}).revisions.length, 2, 'otra persona es otro cambio');
});
test('Límite de tamaño: se avisa antes de guardar', () => {
  assert.throws(() => E.assertFits('findings', {id: 'x', observation: 'á'.repeat(40000)}), e => e.code === 'TOO_LARGE' && /demasiado grande/.test(e.message)); assert.ok(E.assertFits('photos', {id: 'x', thumb: 'z'.repeat(90000)}));
});
test('Edición simultánea: lo distinto se une solo, lo mismo se elige y nada se pierde', () => {
  const b = {observation: 'Base', diagnosis: ''}, mine = {...b, observation: 'Lo mío'}, theirs = {...b, diagnosis: 'Otro equipo', rev: 4}, keys = ['observation', 'diagnosis'];
  const r = E.mergeVersions({base: b, mine, theirs, keys, ...who}); assert.deepEqual(r.conflicts, []); assert.equal(r.value.observation, 'Lo mío'); assert.equal(r.value.diagnosis, 'Otro equipo'); assert.equal(r.value.revisions, undefined);
  const t2 = {...theirs, observation: 'Lo de ellos'}; assert.deepEqual(E.threeWay(b, mine, t2, keys).conflicts, ['observation']);
  for (const [c, now, kept] of [['mine', 'Lo mío', 'Lo de ellos'], ['theirs', 'Lo de ellos', 'Lo mío']]) { const x = E.mergeVersions({base: b, mine, theirs: t2, keys, choice: {observation: c}, ...who}).value; assert.equal(x.observation, now); assert.equal(x.revisions[0].previous.observation, kept); assert.equal(x.revisions[0].kind, 'edicion-simultanea'); }
  assert.equal(E.mergeVersions({base: b, mine, theirs: t2, keys, choice: {observation: 'both'}, ...who}).value.observation, 'Lo de ellos\n\nLo mío');
});
test('Un campo que nunca se llenó y uno vacío no son una edición: no hay conflicto falso', () => {
  assert.deepEqual(E.threeWay({observation: 'a'}, {observation: 'b', diagnosis: ''}, {observation: 'a', diagnosis: 'otro'}, ['observation', 'diagnosis']), {take: ['observation'], conflicts: []}); assert.deepEqual(E.diffKeys({x: null}, {x: ''}, ['x']), []);
});
test('Conflicto con el servidor: se elige por dato, la ubicación va completa y el historial se une', () => {
  const m = {id: 'h', rev: 5, observation: 'Mío', producer: A, producerCode: '900', lotKey: k('900', '001'), history: [{at: '1', n: 'a'}, {at: '3', n: 'm'}], revisions: [{at: '1', changed: []}]};
  const t = {...m, rev: 6, observation: 'Suyo', producer: B, producerCode: '901', lotKey: k('901', '9'), history: [{at: '1', n: 'a'}, {at: '2', n: 't'}], revisions: []};
  assert.deepEqual(E.serverDiff(m, t, ['observation', 'diagnosis']), {fields: ['observation'], groups: ['lugar']});
  const x = E.mergeServer(m, t, ['observation'], {observation: 'mine', lugar: 'theirs'}, who); assert.equal(x.observation, 'Mío'); assert.equal(x.producer.code, '901'); assert.equal(x.producerCode, '901'); assert.equal(x.lotKey, k('901', '9')); assert.equal(x.rev, 7);
  assert.deepEqual(x.history.map(h => h.n), ['a', 't', 'm']); assert.equal(x.revisions.at(-1).previous.observation, 'Suyo'); assert.equal(x.revisions.at(-1).previous.lotKey, k('900', '001'));
});
const request = () => ({id: 's', rev: 1, kind: 'solicitud', state: 'solicitada', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq'}], reservations: [{id: 'r1', number: '45', date: '2026-12-01', items: [{name: 'UREA', unit: 'qq', quantity: 10}], deliveries: [{id: 'd1', date: '2026-12-02', items: [{name: 'UREA', unit: 'qq', quantity: 4}]}, {id: 'd2', date: '2026-12-03', items: [{name: 'UREA', unit: 'qq', quantity: 3}]}]}]});
test('Reservas: corregir con motivo, sin bajar de lo entregado; anular una entrega la descuenta', () => {
  const f = request(), it = q => [{name: 'UREA', unit: 'qq', quantity: q}], w = {...who, reason: 'Error de dedo'};
  assert.throws(() => E.editReservation(f, 'r1', {number: '45', items: it(6)}, w), /ya se entregaron 7/); assert.throws(() => E.editReservation(f, 'r1', {number: '46', items: it(8)}, {...who, reason: ' '}), /motivo/);
  const a = E.editReservation(f, 'r1', {number: '46', date: '2026-12-01', items: it(8)}, w); assert.equal(a.next.reservations[0].number, '46'); assert.equal(a.next.reservations[0].revisions[0].previous.number, '45'); assert.equal(E.editReservation({...f, reservations: [{...f.reservations[0], items: a.next.reservations[0].items.map(i => ({...i, quantity: 10})), note: ''}]}, 'r1', {number: '45', date: '2026-12-01', items: it(10)}, w), null, 'sin cambios no escribe');
  assert.throws(() => E.editDelivery(f, 'r1', 'd1', {items: it(8)}, w), /quedan 7/); const b = E.editDelivery(f, 'r1', 'd1', {date: '2026-12-02', items: it(7)}, w); assert.equal(R.reservationTotals(b.next.reservations[0], b.next)[0].delivered, 10);
  const c = E.annulDelivery(f, 'r1', 'd1', w); assert.equal(R.reservationTotals(c.next.reservations[0], c.next)[0].delivered, 3); const d = c.next.reservations[0].deliveries[0]; assert.ok(d.removedAt && d.annulNote); assert.throws(() => E.annulDelivery(c.next, 'r1', 'd1', w), /no encontrada/);
});
test('Un concepto con reserva vigente no puede quedar huérfano al editar la solicitud', () => {
  const f = request(); assert.deepEqual(E.orphanReserved(f, [{type: 'fertilizantes', name: 'UREA', quantity: 5, unit: 'qq'}]), []); assert.deepEqual(E.orphanReserved(f, [{type: 'fertilizantes', name: 'POTASIO', quantity: 5, unit: 'qq'}]), ['UREA']);
});
test('Historial en lenguaje claro y nota de corrección para informes', () => {
  const d = base(), f = d.findings[0], plan = E.planMove('findings', f, {farmCode: '901', lotKeys: [k('901', '010')]}, d, {selected: new Set()});
  let h = E.applyMove(plan.changes[0], ctx(B, k('901', '010')), {...who, reason: 'Finca equivocada'}); h = {...E.withRevision(h, {...h, observation: 'Nueva'}, {by: 'Beto', at: '2026-12-11T10:00:00.000Z', changed: ['observation']}), rev: 4};
  const list = C.changeList('findings', h); assert.equal(list.length, 2); assert.deepEqual(list[0].items.map(i => [i.label, i.before, i.after]), [['Observación', 'Daño', 'Nueva']]);
  const m = Object.fromEntries(list[1].items.map(i => [i.key, i])); assert.equal(m.lotKey.before, 'Suerte 001'); assert.equal(m.lotKey.after, 'Suerte 010'); assert.match(m.producer.after, /Finca Dos/); assert.equal(m.visitId.after, 'sin vincular'); assert.equal(m.record, undefined);
  assert.match(C.correctionNote('findings', h), /Registro original: Finca Uno · suerte 001\. Motivo: Finca equivocada/); assert.equal(C.correctionNote('findings', f), '');
});
