// Visitas 1.6.3 · pruebas enfocadas (Node, sin navegador): fechas civiles de Managua, cantidades/unidades/saldos de
// reservas y entregas, e instantánea del Maestro por alcance (formato 2) con compactación de visitas antiguas.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Dt from '../modules/visitas/js/dates.js';
import * as R from '../modules/visitas/js/rules.js';
import * as S from '../modules/visitas/js/snapshot.js';
import {agroCard} from '../modules/visitas/js/agro.js';

/* ---------- 2 · Fechas locales (America/Managua, UTC−6 sin horario de verano) ---------- */
test('fecha civil de Managua: después de las 6:00 p. m. sigue siendo el mismo día (la UTC ya es el siguiente)', () => {
  const at1801 = new Date('2026-12-15T00:01:00Z');            // 14-Dic 18:01 en Managua
  assert.equal(at1801.toISOString().slice(0, 10), '2026-12-15', 'la fecha UTC (defecto anterior) ya cambió de día');
  assert.equal(Dt.civilDate(at1801), '2026-12-14');
  assert.equal(Dt.civilToday(new Date('2026-12-15T05:59:00Z')), '2026-12-14', '23:59 de Managua');
  assert.equal(Dt.civilToday(new Date('2026-12-15T06:00:00Z')), '2026-12-15', 'medianoche de Managua: cambio de día');
  assert.equal(R.today(at1801), '2026-12-14', 'el «hoy» de agendas y vencidos usa la misma fecha civil');
  assert.equal(Dt.civilDate('2026-12-14'), '2026-12-14', 'una fecha civil se conserva tal cual');
  assert.equal(Dt.civilAddDays('2026-12-31', 1), '2027-01-01');
  assert.equal(Dt.civilAddDays('2026-03-01', -1), '2026-02-28');
});
test('hora civil para formularios: ida y vuelta exacta; las marcas técnicas siguen en UTC', () => {
  assert.equal(Dt.civilInput('2026-12-15T00:30:00Z'), '2026-12-14T18:30');
  assert.equal(Dt.fromCivilInput('2026-12-14T18:30'), '2026-12-15T00:30:00.000Z');
  assert.equal(Dt.fromCivilInput('2026-12-14T23:59'), '2026-12-15T05:59:00.000Z');
  assert.equal(Dt.civilDayStart('2026-12-14'), '2026-12-14T06:00:00.000Z');
  assert.ok(Dt.sameCivilDay('2026-12-15T01:00:00Z', '2026-12-14T15:00:00Z'), '19:00 y 09:00 del mismo día civil');
  assert.ok(!Dt.sameCivilDay('2026-12-15T06:30:00Z', '2026-12-14T15:00:00Z'));
});
test('períodos de indicadores por día civil: un registro de las 7:00 p. m. cuenta en su día', () => {
  const v = {id: 'v', startedAt: '2026-12-01T01:00:00Z', producer: {code: '7'}, lotKeys: []};   // 30-Nov 19:00 Managua
  assert.equal(R.indicators({visits: [v]}, {from: '2026-11-01', to: '2026-11-30'}).fieldVisits, 1);
  assert.equal(R.indicators({visits: [v]}, {from: '2026-12-01', to: '2026-12-31'}).fieldVisits, 0);
});

/* ---------- 3 · Cantidades y unidades de labores ---------- */
const madurante = (deliveries = [{items: [{name: 'Aplicación aérea Madurante', unit: '', quantity: 1.5}]}]) => ({kind: 'solicitud',
  items: [{type: 'labor', name: 'Aplicación aérea Madurante', quantity: null, unit: '', area: 3.5}],
  reservations: [{id: 'r1', number: '45200', items: [{name: 'Aplicación aérea Madurante', unit: '', quantity: 3.5}], deliveries}]});
test('labor por área (caso real): solicitado 3.5 ha, reservado 3.5 ha, entregado 1.5 ha, pendiente 2 ha', () => {
  const f = madurante(), [s] = R.requestSupply(f);
  assert.deepEqual({unit: s.unit, requested: s.requested, reserved: s.reserved, delivered: s.delivered, toReserve: s.toReserve, toDeliver: s.toDeliver, balance: s.balance},
    {unit: 'ha', requested: 3.5, reserved: 3.5, delivered: 1.5, toReserve: 0, toDeliver: 2, balance: 2});
  assert.deepEqual(R.reservationTotals(f.reservations[0], f).map(t => [t.unit, t.reserved, t.delivered, t.pending]), [['ha', 3.5, 1.5, 2]]);
  assert.deepEqual(R.measureOf(f.items[0]), {quantity: 3.5, unit: 'ha', byArea: true});
  // Entrega nueva en ha sobre la reserva antigua sin unidad: se valida contra el pendiente correcto.
  assert.deepEqual(R.validateDelivery(f.reservations[0], [{name: 'Aplicación aérea Madurante', unit: 'ha', quantity: 2}], f), [{code: null, name: 'Aplicación aérea Madurante', unit: 'ha', quantity: 2}]);
  assert.throws(() => R.validateDelivery(f.reservations[0], [{name: 'Aplicación aérea Madurante', unit: 'ha', quantity: 2.5}], f), /quedan 2 ha pendientes/);
});
test('saldos diferenciados: por reservar, por entregar de las reservas y saldo total; anuladas fuera', () => {
  const f = {kind: 'solicitud', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 10}],
    reservations: [{id: 'a', number: '1', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 6}], deliveries: [{items: [{code: '62000014', quantity: 2}]}]},
      {id: 'b', number: '2', annulledAt: 'x', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 99}], deliveries: []}]};
  const [s] = R.requestSupply(f);
  assert.deepEqual([s.requested, s.reserved, s.delivered, s.toReserve, s.toDeliver, s.balance], [10, 6, 2, 4, 4, 8]);
});
test('nunca se suman unidades distintas del mismo producto', () => {
  const f = {kind: 'solicitud', items: [{name: 'Urea', unit: 'qq', quantity: 10}, {name: 'Urea', unit: 'kg', quantity: 5}],
    reservations: [{id: 'a', number: '1', items: [{name: 'Urea', unit: 'qq', quantity: 8}, {name: 'Urea', unit: 'kg', quantity: 5}], deliveries: [{items: [{name: 'Urea', unit: 'kg', quantity: 5}]}]}]};
  assert.deepEqual(R.requestSupply(f).map(s => [s.unit, s.requested, s.reserved, s.delivered, s.balance]), [['qq', 10, 8, 0, 10], ['kg', 5, 5, 5, 0]]);
  assert.throws(() => R.validateDelivery(f.reservations[0], [{name: 'Urea', unit: 'L', quantity: 1}], f), /no está en la reserva/);
  assert.equal(R.unitKey('Hectáreas'), 'ha'); assert.equal(R.unitKey('ha.'), 'ha');
});
test('solicitudes antiguas de una línea (≤ 1.4) y reservas sin unidad siguen leyéndose igual', () => {
  const old = {kind: 'solicitud', category: 'insumo', product: 'Glifosato', quantity: 4, unit: 'L', reservations: [{id: 'r', number: '9', items: [{name: 'Glifosato', unit: 'L', quantity: 4}], deliveries: [{items: [{name: 'Glifosato', quantity: 1}]}]}]};
  assert.deepEqual(R.requestSupply(old).map(s => [s.unit, s.requested, s.reserved, s.delivered, s.toDeliver]), [['L', 4, 4, 1, 3]]);
});

/* ---------- 1 · Instantánea por alcance (lector sintético con la forma real del Maestro) ---------- */
function fakeReader(n, code = '993', name = 'Pansaco') {
  const lots = Array.from({length: n}, (_, i) => { const lot = String(i + 1).padStart(2, '0');
    return {key: `${code}|${lot}`, identity: {farmCode: code, lot, lotCode: code + lot, erp: `1-1-3-1-090-0${lot}`}, farm: {code, name, zone: '5-Productores', tenure: 'CV'},
      attributes: {area: 10 + i / 10, variety: 'CP 72-2086', irrigationType: 'Gravedad', irrigationCount: 3, texture: 'Pesado', furrow: 1.5, cut: String(1 + (i % 8)), destination: 'Molienda', cropType: 'Sustentable', plantingDate: i % 5 ? null : '2020-01-16', lastCutDate: '2026-01-' + String(1 + (i % 28)).padStart(2, '0'), distanceKm: 12.4, observation: 'Observación de prueba del Maestro'},
      areas: {inventory: 10, active: 10, milling: 10, seed: 0, pendingEstimate: 0, physicalKnown: {value: 10, fromVersion: 'x', basis: 'aforo'}, lostDocumented: 0},
      state: {presence: 'present', operationalState: 'Molienda', classification: 'Molienda', operationalDestination: 'Molienda', participatesCurrentArea: true, participatesMilling: true, participationStatus: 'ok', decision: null, renovation: null, loss: null},
      estimate: {season: '26/27', available: true, status: 'ok', tch: 60 + i, tons: 600}, layers: {executed: {season: '25/26', tch: 80 + i}, plan: {date: {iso: '2026-12-17'}, cut: 3}},
      gis: {lotId: code + lot, zone: '5-Productores', hasGeometry: true, dataVersion: '2026.11.22-aforo.1102'}, provenance: {dataVersion: '2026.11.22-aforo.1102', source: 'Productores _Servicios_Z2627.xlsx', sourceDate: '2026-10-12'}}; });
  return {version: () => ({contractVersion: 1, dataVersion: '2026.11.22-aforo.1102', origin: 'official', aforoDate: '2026-10-12', estimateSeason: '26/27', executedSeason: '25/26', gisVersion: 'g'}),
    farm: c => c === code ? {code, name, zone: '5-Productores'} : null, lotsOf: c => c === code ? lots : [], byKey: k => lots.find(l => l.key === k) || null};
}
test('una suerte, varias suertes y finca completa: tamaño acotado y alcance correcto (finca de 98 suertes)', () => {
  const rd = fakeReader(98), keys = rd.lotsOf('993').map(r => r.key);
  const v1 = {records: rd.lotsOf('993').map(S.snapshotRecord)};
  assert.ok(S.jsonBytes(v1) > 65536, 'el formato anterior superaba el límite del servidor');
  const one = S.snapshotFor(rd, null, '993', {scope: 'suertes', lotKeys: [keys[21]]});
  const many = S.snapshotFor(rd, null, '993', {scope: 'suertes', lotKeys: keys.slice(0, 6)});
  const finca = S.snapshotFor(rd, null, '993', {scope: 'finca'});
  assert.equal(one.scope, 'suerte'); assert.equal(many.scope, 'suertes'); assert.equal(finca.scope, 'finca');
  for (const s of [one, many, finca]) { assert.ok(S.jsonBytes(s) <= S.SNAPSHOT_BUDGET, `${s.scope}: ${S.jsonBytes(s)} bytes`); assert.equal(s.lotCodes.length, 98, 'catálogo completo para el mapa'); assert.ok(!s.truncated); }
  assert.deepEqual(S.snapshotRecords(one).map(r => r.key), [keys[21]]);
  assert.equal(S.snapshotRecords(many).length, 6);
  assert.equal(S.snapshotRecords(finca).length, 98, 'finca completa: todas las suertes con su ficha esencial');
  assert.equal(S.snapshotLotCodes(finca).length, 98);
});
test('trazabilidad: generación, fuente, fecha y códigos se conservan; la ficha agronómica es idéntica', () => {
  const rd = fakeReader(49), lots = rd.lotsOf('993').map(S.snapshotRecord);
  for (const snap of [S.snapshotFor(rd, {reason: 'r'}, '993', {scope: 'finca'}), S.snapshotFor(rd, null, '993', {scope: 'suertes', lotKeys: lots.map(l => l.key)})]) {
    assert.equal(snap.dataVersion, '2026.11.22-aforo.1102'); assert.equal(snap.provenance.sourceDate, '2026-10-12'); assert.equal(snap.farm.name, 'Pansaco');
    for (const h of S.snapshotRecords(snap)) {
      const r = lots.find(x => x.key === h.key);
      assert.deepEqual([h.identity.farmCode, h.identity.lotCode, h.identity.erp, h.provenance.dataVersion, h.provenance.source, h.farm.tenure], [r.identity.farmCode, r.identity.lotCode, r.identity.erp, r.provenance.dataVersion, r.provenance.source, 'CV']);
      for (const at of ['2026-11-20T15:00:00Z', '2026-01-01T15:00:00Z']) {
        const a = agroCard(r, at), b = agroCard(h, at); delete a.planting; delete b.planting;   // nulo ↔ ausente
        assert.deepEqual(b, a, `${h.key} @ ${at}`);
      }
    }
  }
});
test('visita antigua (formato 1) que el servidor rechaza: se compacta en sitio, mismo id, revisión siguiente, original archivado', () => {
  const rd = fakeReader(49), full = {takenAt: '2026-12-10T15:00:00Z', dataVersion: '2026.11.22-aforo.1102', aforoDate: '2026-10-12', farm: {code: '993', name: 'Pansaco', zone: '5-Productores'}, records: rd.lotsOf('993').map(S.snapshotRecord)};
  const visit = {id: 'visita-0d91e75a', rev: 3, scope: 'suertes', lotKeys: ['993|22'], producer: {code: '993', name: 'Pansaco'}, masterSnapshot: full, general: {}, revisions: []};
  assert.ok(S.needsSnapshotCompaction(visit));
  const c = S.compactVisit(visit);
  assert.equal(c.id, visit.id); assert.equal(c.rev, 4);
  assert.ok(S.visitBytes(c) < 8000, `compactada: ${S.visitBytes(c)} bytes`);
  assert.equal(c.masterSnapshot.takenAt, '2026-12-10T15:00:00Z', 'conserva la fecha de toma original');
  assert.equal(c.masterSnapshot.compactedFrom.format, 1); assert.equal(c.masterSnapshot.compactedFrom.records, 49);
  assert.equal(c.masterSnapshotOriginal, full, 'la instantánea original queda archivada en el teléfono');
  assert.equal(S.visitBytes(c), S.jsonBytes({...c, masterSnapshotOriginal: undefined}), 'el archivo local no viaja al servidor');
  assert.deepEqual(S.snapshotRecordOf(c.masterSnapshot, '993|22').attributes, full.records[21].attributes);
  assert.ok(!S.needsSnapshotCompaction(c), 'idempotente');
  const small = {...visit, masterSnapshot: {...full, records: full.records.slice(0, 5)}};
  assert.ok(!S.needsSnapshotCompaction(small), 'las visitas que ya caben no se tocan');
});
test('agregar una suerte a la visita incorpora su copia completa (y su propia generación si difiere)', () => {
  const rd = fakeReader(10), snap = S.snapshotFor(rd, null, '993', {scope: 'suertes', lotKeys: ['993|01']});
  const next = S.withLotRecord(snap, rd, '993|05');
  assert.deepEqual(S.snapshotRecords(next).map(r => r.key), ['993|01', '993|05']);
  assert.ok(S.snapshotRecordOf(next, '993|05').areas, 'copia completa');
  assert.equal(S.withLotRecord(next, rd, '993|05'), next, 'sin duplicar');
});
test('reserva antigua sin unidad + entrega nueva en ha: el estado pasa a «Entregada» con la solicitud como referencia', () => {
  const f = madurante([{items: [{name: 'Aplicación aérea Madurante', unit: '', quantity: 1.5}]}, {items: [{name: 'Aplicación aérea Madurante', unit: 'ha', quantity: 2}]}]);
  assert.equal(R.reservationState(f.reservations[0], f), 'Entregada');
  assert.deepEqual(R.reservationTotals(f.reservations[0], f).map(t => [t.unit, t.delivered, t.pending]), [['ha', 3.5, 0]]);
  assert.equal(R.requestSupply(f)[0].balance, 0);
});
