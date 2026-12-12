// Visitas 1.5 · Etapa A: seguimiento OPCIONAL, estados independientes, agenda solo con pendientes reales, alcance
// flexible, vínculos trazados, cronología sin etapas supuestas e indicadores sin doble conteo.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../modules/visitas/js/rules.js';
import {stateOf, stateOptions, isFinal, STATES, PROGRESS, progressOf} from '../modules/visitas/js/catalog.js';

const DAY = '2026-12-09';
const rec = (o = {}) => ({id: 'r1', kind: 'recomendacion', state: 'Emitida', producer: {code: '7', name: 'P'}, producerCode: '7', createdAt: '2026-12-01T10:00:00Z', history: [{state: 'Emitida', at: '2026-12-01T10:00:00Z'}], ...o});

test('emitir una recomendación, registrar un hallazgo o recibir una solicitud NO genera pendientes', () => {
  assert.equal(R.isRealPending(rec()), false);
  assert.equal(R.isRealPending({id: 'h', category: 'malezas', observedAt: '2026-12-01', status: 'Registrado'}), false);
  assert.equal(R.isRealPending({id: 'h', category: 'malezas', observedAt: '2026-12-01', status: 'Abierto'}), false, 'un hallazgo «Abierto» heredado no es obligación');
  const sol = {id: 's', kind: 'solicitud', state: 'Solicitada', requiredDate: '2026-11-01'};
  assert.equal(R.isRealPending(sol), false); assert.equal(R.isOverdue(sol, DAY), false, 'la fecha requerida por el productor no vence');
  assert.equal(R.isOverdue({...sol, requiredDate: undefined, dueDate: '2026-11-01'}, DAY), false, 'solicitud heredada con dueDate: fecha requerida, no vence');
  assert.equal(R.requiredDateOf({kind: 'solicitud', dueDate: '2026-11-01'}), '2026-11-01');
  assert.deepEqual(R.agenda({followups: [rec(), sol], findings: [{id: 'h', status: 'Abierto', observedAt: 'x', category: 'malezas'}]}, {day: DAY}), []);
});
test('pendientes reales: compromisos explícitos y seguimientos activados por el usuario', () => {
  const c = {id: 'c', kind: 'compromiso', state: 'Pendiente', dueDate: '2026-12-01'};
  assert.equal(R.isRealPending(c), true); assert.equal(R.isOverdue(c, DAY), true);
  assert.equal(R.isRealPending({...c, state: 'Cumplido'}), false); assert.equal(R.isOverdue({...c, state: 'Incumplido'}, DAY), false);
  const planned = R.activateFollowup(rec(), {dueDate: '2026-12-20', reason: 'Ver rebrote'}, {by: 'CT', at: '2026-12-02T00:00:00Z'});
  assert.equal(R.isRealPending(planned), true); assert.equal(R.isOverdue(planned, DAY), false); assert.equal(R.isOverdue(planned, '2026-12-21'), true);
  const ag = R.agenda({followups: [c, planned, rec({id: 'r2'})]}, {day: DAY});
  assert.deepEqual(ag.map(a => a.id), ['c', 'r1']); assert.equal(ag[0].overdue, true);
  assert.deepEqual(R.agenda({followups: [c, planned]}, {day: DAY, horizonDays: 7}).map(a => a.id), ['c'], 'el horizonte excluye lo lejano');
});
test('seguimiento programado: activar, reprogramar, realizar y retirar con historial', () => {
  let r = R.activateFollowup(rec(), {dueDate: '2026-12-20'}, {by: 'CT', at: 't1'});
  r = R.activateFollowup(r, {dueDate: '2026-12-27', reason: 'Lluvia'}, {by: 'CT', at: 't2'});
  assert.equal(r.followup.activatedAt, 't1'); assert.deepEqual(r.followup.history.map(h => h.action), ['activado', 'reprogramado']);
  const done = R.completeFollowup(r, {note: 'Sin rebrote', visitId: 'v1'}, {by: 'CT', at: 't3'});
  assert.equal(R.isRealPending(done), false); assert.equal(R.followupDone(done), true); assert.equal(done.followup.doneVisitId, 'v1');
  const off = R.cancelFollowup(r, {note: 'No aplica'}, {by: 'CT', at: 't3'});
  assert.equal(R.isRealPending(off), false); assert.equal(off.followup.history.at(-1).action, 'sin seguimiento');
  assert.throws(() => R.completeFollowup(rec(), {}), /no tiene un seguimiento/);
  assert.throws(() => R.activateFollowup(rec(), {dueDate: '20-12-2026'}), /inválida/);
  // Un plan retirado puede activarse otra vez y conserva el historial.
  const again = R.activateFollowup(off, {dueDate: '2027-01-10'}, {by: 'CT', at: 't4'});
  assert.equal(again.followup.history.length, 4); assert.equal(again.followup.activatedAt, 't4');
});
test('heredado: una recomendación con fecha escrita por el técnico se interpreta como seguimiento, sin reescribirse', () => {
  const old = rec({state: 'Pendiente', dueDate: '2026-12-01'});
  assert.equal(R.plannedFollowup(old).legacy, true); assert.equal(R.isOverdue(old, DAY), true);
  assert.equal(old.followup, undefined, 'el registro no se modifica');
  assert.equal(R.isRealPending({...old, state: 'Ejecutado'}), false);
  const closed = R.completeFollowup(old, {}, {by: 'CT', at: 't'});
  assert.equal(R.isRealPending(closed), false, 'marcar realizado cierra también el seguimiento heredado');
});
test('estados independientes con equivalencias de versiones anteriores (sin reescribir lo guardado)', () => {
  assert.equal(stateOf('hallazgo', 'Abierto'), 'Registrado'); assert.equal(stateOf('hallazgo', 'En seguimiento'), 'En atención');
  assert.equal(stateOf('recomendacion', 'Pendiente'), 'Emitida'); assert.equal(stateOf('recomendacion', 'Ejecutado'), 'Ejecutada');
  assert.equal(stateOf('solicitud', 'Rechazada'), 'No autorizada'); assert.equal(stateOf('solicitud', 'En gestión'), 'Gestionada');
  assert.equal(stateOf('recomendacion', 'En gestión'), 'En gestión', 'sin equivalencia exacta se muestra tal cual');
  assert.deepEqual(stateOptions('recomendacion', 'En gestión').slice(0, 2), ['En gestión', 'Emitida']);
  assert.equal(isFinal('solicitud', 'Atendida parcialmente'), false); assert.equal(isFinal('solicitud', 'Atendida'), true);
  assert.equal(isFinal('hallazgo', 'Sin acción requerida'), true);
  for (const k of Object.keys(STATES)) assert.equal(new Set(STATES[k]).size, STATES[k].length);
  assert.ok(STATES.solicitud.includes('Autorizada') && STATES.solicitud.includes('No autorizada'));
});
test('avance heredado interpreta valores antiguos y nuevos (solo compatibilidad)', () => {
  const f = {id: 'h', status: 'Registrado'};
  assert.equal(PROGRESS[progressOf(f, [{findingId: 'h', kind: 'recomendacion', state: 'Emitida'}])], 'Recomendado');
  assert.equal(PROGRESS[progressOf(f, [{findingId: 'h', kind: 'recomendacion', state: 'Ejecutada'}])], 'En ejecución');
  assert.equal(PROGRESS[progressOf(f, [{findingId: 'h', kind: 'recomendacion', state: 'Cancelado'}])], 'Observado');
});
test('alcance geográfico flexible', () => {
  const base = {producer: {code: '7'}, producerCode: '7'};
  assert.deepEqual(R.scopeOf({...base, lotKey: '7|01'}), {type: 'suerte', lotKeys: ['7|01']});
  assert.equal(R.scopeOf({...base, lotKeys: ['7|01', '7|02'], lotKey: '7|01'}).type, 'suertes');
  assert.equal(R.scopeOf(base).type, 'productor'); assert.equal(R.scopeOf({}).type, 'general');
  const multi = R.withScope(base, {type: 'suertes', lotKeys: ['7|02', '7|03', '7|02']});
  assert.deepEqual(multi.lotKeys, ['7|02', '7|03']); assert.equal(multi.lotKey, '7|02', 'la primera suerte queda como clave indexada');
  assert.equal(R.scopeLabel(multi), 'Suertes 02, 03');
  assert.equal(R.withScope({...base, lotKey: '7|01'}, {type: 'productor'}).lotKey, null);
  const pt = R.withScope(base, {type: 'punto', point: {lat: 12, lon: -86}}); assert.equal(R.scopeOf(pt).type, 'punto');
  assert.throws(() => R.withScope(base, {type: 'suertes', lotKeys: ['7|01']}), /dos suertes/);
});
test('vínculos explícitos: mismo productor, sin duplicar, con historial', () => {
  const photo = {id: 'f1', producer: {code: '7'}, visitId: null};
  const linked = R.link(photo, 'visitId', 'v1', {by: 'CT', at: 't'});
  assert.equal(linked.id, 'f1'); assert.equal(linked.visitId, 'v1'); assert.deepEqual(linked.linkHistory[0], {field: 'visitId', from: null, to: 'v1', at: 't', by: 'CT', note: ''});
  assert.equal(R.link(linked, 'visitId', 'v1'), null, 'sin cambio no hay escritura');
  assert.equal(R.link(linked, 'visitId', null).visitId, null);
  assert.throws(() => R.link(photo, 'producer', 'x'), /no admitido/);
  assert.equal(R.canLink(photo, {producer: {code: '8'}}).ok, false);
  assert.deepEqual(R.canLink({id: 'x'}, {producer: {code: '7'}}), {ok: true, adopt: true});
});
test('cronología: solo lo que ocurrió, en orden, sin etapas supuestas', () => {
  const f = {id: 'h', observedAt: '2026-12-01T10:00:00Z', status: 'Registrado', history: [{state: 'Abierto', at: '2026-12-01T10:00:00Z'}, {state: 'Resuelto', at: '2026-12-05T10:00:00Z', note: 'ok'}]};
  const r = R.activateFollowup(rec({findingId: 'h', createdAt: '2026-12-02T10:00:00Z'}), {dueDate: '2026-12-10'}, {at: '2026-12-02T11:00:00Z'});
  const ev = R.chronology(f, {followups: [r], photos: [{findingId: 'h', takenAt: '2026-12-01T10:01:00Z'}]});
  assert.deepEqual(ev.map(e => e.label), ['Hallazgo registrado', '1 evidencia fotográfica', 'Recomendación emitida', 'Seguimiento programado', 'Estado: Resuelto']);
  assert.ok(!ev.some(e => /Verificad|Diagnosticado/.test(e.label)), 'no se inventan etapas');
});
test('indicadores sin doble conteo: atención por teléfono no es visita; productores y suertes únicos', () => {
  const data = {
    visits: [{id: 'v', producer: {code: '7'}, startedAt: '2026-12-02T10:00:00Z', lotKeys: ['7|01']}],
    findings: [{id: 'h', producer: {code: '7'}, observedAt: '2026-12-02T10:05:00Z', lotKey: '7|01', visitId: 'v'}],
    followups: [
      {id: 'a', kind: 'atencion', medium: 'Teléfono', producerCode: '8', createdAt: '2026-12-03T10:00:00Z'},
      {id: 'a2', kind: 'atencion', medium: 'Campo', producerCode: '7', createdAt: '2026-12-03T10:00:00Z'},
      {id: 's', kind: 'solicitud', producerCode: '8', createdAt: '2026-12-03T10:00:00Z', reservations: [{number: 'R-1'}, {number: ''}], history: [{state: 'Solicitada', at: '2026-12-03T10:00:00Z'}, {state: 'Gestionada', at: '2026-12-04T10:00:00Z'}]},
      R.activateFollowup(rec({id: 'r', producerCode: '7', createdAt: '2026-12-02T10:10:00Z'}), {dueDate: '2026-12-05'}, {at: '2026-12-02T10:10:00Z'}),
      {id: 'c', kind: 'compromiso', state: 'Pendiente', producerCode: '7', createdAt: '2026-11-01T10:00:00Z'},
    ], photos: [{id: 'p', producer: {code: '7'}, takenAt: '2026-12-02T10:06:00Z', lotKey: '7|01'}]};
  const k = R.indicators(data, {from: '2026-12-01', day: DAY});
  assert.equal(k.fieldVisits, 1); assert.equal(k.attentionsOther, 1); assert.equal(k.attentionsField, 1);
  assert.equal(k.producers, 2); assert.equal(k.lots, 1); assert.equal(k.findings, 1); assert.equal(k.evidences, 1);
  assert.equal(k.recommendations, 1); assert.equal(k.requestsReceived, 1); assert.equal(k.requestsManaged, 1); assert.equal(k.reservations, 1);
  assert.equal(k.followupsScheduled, 1); assert.equal(k.realPending, 2); assert.equal(k.overdue, 1, 'el compromiso sin fecha no vence; el seguimiento del 05 sí');
});

test('solicitudes: varios conceptos, catálogo oficial con código, manual marcado y registros heredados de una línea', async () => {
  const {SIAGRI_PRODUCTS, SIAGRI_LABORS} = await import('../modules/visitas/js/catalog-siagri.js');
  const {ACTIVE_REQUEST_TYPES, requestType, MEDIUMS} = await import('../modules/visitas/js/catalog.js');
  assert.ok(SIAGRI_PRODUCTS.length > 10 && Object.keys(SIAGRI_LABORS).length > 5);
  assert.ok(SIAGRI_PRODUCTS.every(p => p.code && p.name && !('cantidad' in p) && !('productor' in p)), 'solo referencia: sin cantidades ni productores');
  const hit = R.normalizeItem({type: 'herbicidas', name: ' ametrina. ', quantity: '10', unit: 'L'}, SIAGRI_PRODUCTS);
  assert.deepEqual([hit.source, hit.code, hit.name, hit.quantity], ['catalogo', '62000014', 'AMETRINA.', 10]);
  const man = R.normalizeItem({type: 'fertilizantes', name: 'Abono X', area: '2'}, SIAGRI_PRODUCTS);
  assert.deepEqual([man.source, man.code, man.unit, man.area], ['manual', null, '', 2]);
  assert.throws(() => R.normalizeItem({name: 'x', quantity: '-1'}), /Cantidad inválida/);
  assert.deepEqual(R.itemsOf({kind: 'solicitud', category: 'fertilizantes', product: 'Urea', quantity: 5, unit: 'qq'}).map(i => [i.name, i.source, i.legacy]), [['Urea', 'manual', true]]);
  assert.deepEqual(R.itemsOf({kind: 'solicitud', text: 'Solo texto'}), []);
  assert.equal(R.itemsSummary([hit, man], t => requestType(t).label), 'AMETRINA. · 10 L; Abono X · 2 ha');
  for (const id of ['fertilizantes', 'herbicidas', 'insecticidas', 'madurantes', 'semilla', 'insumos', 'labores', 'preparacion', 'maquinaria', 'riego', 'servicios', 'asistencia', 'otras']) assert.ok(ACTIVE_REQUEST_TYPES.some(t => t.id === id), id);
  assert.equal(requestType('planimetria').label, 'Planimetría', 'tipos heredados siguen legibles'); assert.ok(!ACTIVE_REQUEST_TYPES.some(t => t.id === 'planimetria'));
  assert.deepEqual(MEDIUMS, ['Campo', 'Oficina', 'Teléfono', 'WhatsApp', 'Reunión', 'Otro']);
});
test('catálogo derivado al día con su fuente (Insumos, solo lectura)', async () => {
  const {execFileSync} = await import('node:child_process');
  assert.match(execFileSync('node', ['tools/visitas-catalogo-siagri.mjs', '--check'], {encoding: 'utf8'}), /al día/);
});
