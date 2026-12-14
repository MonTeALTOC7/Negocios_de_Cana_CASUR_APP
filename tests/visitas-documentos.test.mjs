// Visitas 1.5 · Etapa E: reservas y entregas SIAGRI (registro manual) y copia optimizada de documentos.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../modules/visitas/js/rules.js';
import {nextAttempt, COPY_TARGET, folderName, DOC_MODES} from '../modules/visitas/js/documents.js';

const sol = {kind: 'solicitud', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 10}, {name: 'Abono orgánico QA', unit: 'qq', quantity: 20, source: 'manual'}]};
const res = (extra = {}) => ({id: 'r1', number: '45120', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 8}, {name: 'Abono orgánico QA', unit: 'qq', quantity: 20}], deliveries: [], ...extra});

test('estado de la reserva calculado con sus entregas parciales', () => {
  assert.equal(R.reservationState(res()), 'Reservada');
  const p = res({deliveries: [{items: [{code: '62000014', quantity: 5}]}]});
  assert.equal(R.reservationState(p), 'Entregada parcialmente');
  assert.deepEqual(R.reservationTotals(p).map(t => [t.name, t.reserved, t.delivered, t.pending]), [['AMETRINA', 8, 5, 3], ['Abono orgánico QA', 20, 0, 20]]);
  const full = res({deliveries: [{items: [{code: '62000014', quantity: 5}]}, {items: [{code: '62000014', quantity: 3}, {name: 'abono orgánico qa', quantity: 20}]}]});
  assert.equal(R.reservationState(full), 'Entregada');
  assert.equal(R.reservationState(res({annulledAt: '2026-12-09T10:00:00Z'})), 'Anulada');
  assert.equal(R.reservationState(res({deliveries: [{removedAt: 'x', items: [{code: '62000014', quantity: 8}]}]})), 'Reservada', 'una entrega retirada no cuenta');
});

test('una entrega no puede superar lo pendiente ni incluir conceptos ajenos', () => {
  const p = res({deliveries: [{items: [{code: '62000014', quantity: 5}]}]});
  assert.throws(() => R.validateDelivery(p, [{code: '62000014', name: 'AMETRINA', quantity: 4}]), /quedan 3 L pendientes/);
  assert.throws(() => R.validateDelivery(p, [{name: 'Urea', quantity: 1}]), /no está en la reserva/);
  assert.throws(() => R.validateDelivery(p, [{code: '62000014', quantity: 0}]), /al menos una cantidad/);
  assert.throws(() => R.validateDelivery(res({annulledAt: 'x'}), [{code: '62000014', quantity: 1}]), /anulada/);
  assert.deepEqual(R.validateDelivery(p, [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: '3'}, {name: 'Abono orgánico QA', quantity: ''}]), [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 3}]);
});

test('solicitado ≠ reservado ≠ entregado: varias reservas, sin contar las anuladas', () => {
  const r = {...sol, reservations: [res({deliveries: [{items: [{code: '62000014', quantity: 8}]}]}), {id: 'r2', number: '45121', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 2}], deliveries: []},
    {id: 'r3', number: '45122', annulledAt: 'x', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 99}], deliveries: []}]};
  assert.deepEqual(R.requestSupply(r).map(s => [s.name, s.requested, s.reserved, s.delivered]), [['AMETRINA', 10, 10, 8], ['Abono orgánico QA', 20, 20, 0]]);
  assert.equal(R.indicators({followups: [{...r, createdAt: '2026-12-09T08:00:00'}]}, {from: '2026-12-01', to: '2026-12-31'}).reservations, 2, 'las anuladas no se cuentan');
});

test('copia optimizada: baja la calidad y luego el tamaño hasta 500 KB', () => {
  assert.equal(nextAttempt({quality: 0.82, side: 1800}, 300 * 1024), null, 'ya está dentro del límite');
  assert.deepEqual(nextAttempt({quality: 0.82, side: 1800}, 900 * 1024), {quality: 0.72, side: 1800});
  assert.deepEqual(nextAttempt({quality: 0.5, side: 1800}, 900 * 1024), {quality: 0.72, side: 1440});
  assert.equal(nextAttempt({quality: 0.5, side: 880}, 900 * 1024), null, 'no degrada por debajo de lo legible');
  assert.equal(COPY_TARGET.max, 500 * 1024); assert.equal(COPY_TARGET.min, 150 * 1024);
  assert.deepEqual(Object.keys(DOC_MODES), ['app', 'carpeta', 'hibrido']);
});

test('nombre trazable del original en la carpeta local', () => {
  const n = folderName({id: 'documento-abc12345', createdAt: '2026-12-09T10:00:00Z', docType: 'reserva', producerName: 'Pansaco'}, {name: 'Foto reserva.JPG', type: 'image/jpeg'});
  assert.equal(n, '2026-12-09_reserva_Pansaco_abc12345.jpg');
  assert.match(folderName({id: 'x-1', createdAt: '2026-12-09', docType: 'acta', producerName: ''}, {name: 'acta', type: 'application/pdf'}), /_acta_general_x-1\.pdf$/);
});
