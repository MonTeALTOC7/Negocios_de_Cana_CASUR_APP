// Visitas UX04 · Indicadores del expediente y de la gestión: ponderación oficial con denominador y cobertura,
// paridad con R.indicators, situación agronómica sin porcentajes, cronología sin duplicados, abastecimiento por
// unidad, estado del catálogo e integridad histórica.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../modules/visitas/js/dossier-metrics.js';
import * as R from '../modules/visitas/js/rules.js';

const lot = (n, o = {}) => ({key: `993|${n}`, identity: {farmCode: '993', lot: String(n), lotCode: `993${n}`}, farm: {code: '993', name: 'Pansaco', zone: '2-Centro'},
  attributes: {area: 10, irrigationType: 'Gravedad', plantingDate: '2025-01-01', lastCutDate: '2026-01-01', variety: 'CP72-2086', ...o.attributes},
  areas: {milling: o.milling ?? (o.attributes?.area ?? 10)}, state: {presence: 'present', participatesCurrentArea: true, participatesMilling: true, ...o.state},
  estimate: {season: '26/27', status: 'usable', available: true, tch: 80, ...o.estimate}, layers: {executed: {season: '25/26', tch: 70, ...o.executed}}});

test('sistema productivo: secano, riego, mixto y no identificado', () => {
  assert.equal(D.irrigationClass('Secano'), 'secano');
  assert.equal(D.irrigationClass('Goteo'), 'riego');
  assert.equal(D.irrigationClass(null), 'no identificado');
  assert.equal(D.farmSystem([lot(1), lot(2, {attributes: {irrigationType: 'Secano'}})]), 'mixto');
  assert.equal(D.farmSystem([lot(1, {attributes: {irrigationType: null}})]), 'no identificado');
});

test('TCH y edad ponderados por área válida, con denominador y cobertura (no promedio simple)', () => {
  const recs = [lot(1, {attributes: {area: 30}, estimate: {tch: 90}, executed: {tch: 60}}), lot(2, {attributes: {area: 10}, estimate: {tch: 50}, executed: {tch: 100}})];
  const s = D.agronomicSummary(recs, {at: '2026-07-01T12:00:00Z', version: {aforoDate: '2026-10-12', dataVersion: 'g1'}});
  assert.equal(s.activeArea, 40);
  assert.equal(s.tchEst.value, (30 * 90 + 10 * 50) / 40, 'ponderado = 80, no la media simple 70');
  assert.equal(s.tchPrev.value, (30 * 60 + 10 * 100) / 40);
  assert.equal(s.tchEst.denominator, 40); assert.equal(s.tchEst.coverage, 1);
  assert.equal(s.age.complete, true); assert.ok(s.age.value > 5 && s.age.value < 6);
  assert.equal(s.tchEst.aforoDate, '2026-10-12'); assert.equal(s.tchEst.season, '26/27'); assert.equal(s.tchPrev.season, '25/26');
});

test('estimado no utilizable sale del denominador y queda como área pendiente; nada se inventa', () => {
  const s = D.agronomicSummary([lot(1), lot(2, {estimate: {status: 'zero', tch: 0}})]);
  assert.equal(s.tchEst.value, 80); assert.equal(s.tchEst.denominator, 10); assert.equal(s.tchEst.pendingArea, 10); assert.equal(s.tchEst.coverage, 0.5);
  const none = D.agronomicSummary([lot(1, {estimate: {status: 'missing', tch: null}, executed: {tch: null}})]);
  assert.equal(none.tchEst.value, null); assert.equal(none.tchPrev.value, null);
});

test('edad con cobertura parcial: no se presenta como total (N/D) y conserva el valor parcial y la cobertura', () => {
  const s = D.agronomicSummary([lot(1), lot(2, {attributes: {plantingDate: null, lastCutDate: null}})], {at: '2026-07-01T12:00:00Z'});
  assert.equal(s.age.value, null); assert.ok(s.age.partialValue > 0); assert.equal(s.age.coverage, 0.5);
});

test('suertes inactivas o ausentes no suman área vigente; riego/secano por área activa', () => {
  const s = D.agronomicSummary([lot(1), lot(2, {state: {participatesCurrentArea: false, participatesMilling: false}}), lot(3, {state: {presence: 'absent'}}), lot(4, {attributes: {irrigationType: 'Secano', area: 5}})]);
  assert.equal(s.activeArea, 15); assert.equal(s.lots, 3); assert.equal(s.areaBySystem.riego, 10); assert.equal(s.areaBySystem.secano, 5);
});

const DAY = '2026-12-15';
const data = () => ({
  visits: [{id: 'v1', startedAt: '2026-12-10T14:00:00Z', producer: {code: '993'}, scope: 'suertes', lotKeys: ['993|21']}],
  findings: [
    {id: 'h1', category: 'plagas', observedAt: '2026-12-10T15:00:00Z', lotKey: '993|21', status: 'Registrado', producer: {code: '993'}, severity: {source: 'tecnico', value: 'Alta'}, visitId: 'v1'},
    {id: 'h2', category: 'plagas', observedAt: '2026-11-01T15:00:00Z', lotKey: '993|22', status: 'Resuelto', producer: {code: '993'}},
    {id: 'h3', category: 'malezas', observedAt: '2026-12-12T15:00:00Z', lotKey: null, status: 'Registrado', producer: {code: '993'}},
  ],
  followups: [
    {id: 'r1', kind: 'recomendacion', findingId: 'h1', state: 'Verificada', producerCode: '993', createdAt: '2026-12-10T16:00:00Z', history: [{state: 'Emitida', at: '2026-12-10T16:00:00Z'}, {state: 'Ejecutada', at: '2026-12-11T16:00:00Z'}, {state: 'Verificada', at: '2026-12-12T16:00:00Z'}]},
    {id: 'r2', kind: 'recomendacion', findingId: 'h2', state: 'Emitida', producerCode: '993', createdAt: '2026-11-01T16:00:00Z', history: [{state: 'Emitida', at: '2026-11-01T16:00:00Z'}]},
    {id: 'c1', kind: 'compromiso', state: 'Pendiente', dueDate: '2026-12-01', producerCode: '993', createdAt: '2026-11-20T16:00:00Z', history: [{state: 'Pendiente', at: '2026-11-20T16:00:00Z'}]},
    {id: 'a1', kind: 'atencion', medium: 'Teléfono', state: 'Registrada', producerCode: '993', attendedAt: '2026-12-13T16:00:00Z', createdAt: '2026-12-13T16:00:00Z', history: []},
    {id: 's1', kind: 'solicitud', state: 'Atendida parcialmente', producerCode: '993', createdAt: '2026-12-09T16:00:00Z', attentionId: 'a1',
      items: [{name: 'Urea', quantity: 10, unit: 'qq'}, {name: 'Urea', quantity: 2, unit: 'kg'}, {name: 'Aplicación aérea', area: 3.5}],
      reservations: [{id: 'res1', number: 'R-1', date: '2026-12-10', createdAt: '2026-12-10T10:00:00Z', items: [{name: 'Urea', quantity: 8, unit: 'qq'}], deliveries: [{id: 'd1', date: '2026-12-11', createdAt: '2026-12-11T10:00:00Z', items: [{name: 'Urea', quantity: 5, unit: 'qq'}]}]}],
      history: [{state: 'Solicitada', at: '2026-12-09T16:00:00Z'}, {state: 'Solicitada', at: '2026-12-10T10:00:00Z', note: 'Reserva SIAGRI R-1 registrada'}, {state: 'Atendida parcialmente', at: '2026-12-11T10:00:00Z', note: 'Entrega de la reserva R-1: 5 qq Urea (Entregada parcialmente)'}]},
  ],
  photos: [{id: 'p1', findingId: 'h1', lotKey: '993|21', takenAt: '2026-12-10T15:05:00Z', addedAt: '2026-12-10T15:06:00Z'}, {id: 'p2', findingId: 'h1', lotKey: '993|21', takenAt: '2026-12-10T15:07:00Z'}],
});

test('gestión: paridad con R.indicators en 7 días, 30 días y todo; vencidos y obligaciones al día de consulta', () => {
  for (const k of ['7d', '30d', 'todo']) {
    const p = D.periodRange(k, {day: DAY}), g = D.gestionKpis(data(), p, {day: DAY});
    assert.equal(g.parity, true, 'paridad ' + k);
  }
  const g7 = D.gestionKpis(data(), D.periodRange('7d', {day: DAY}), {day: DAY});
  assert.deepEqual([g7.visits.n, g7.findings.n, g7.evidences.n, g7.recommendations.n, g7.executed.n, g7.verified.n, g7.requests.n, g7.attentions.n], [1, 2, 2, 1, 1, 1, 1, 1]);
  assert.deepEqual(g7.overdue.ids, ['c1'], 'el compromiso vencido sigue vencido aunque se creó antes del período');
  assert.deepEqual(g7.openFindings.ids.sort(), ['h1', 'h3'], 'hallazgos sin cierre: informativos, distintos de obligaciones');
  assert.deepEqual(g7.obligations.ids, ['c1']);
  const all = D.gestionKpis(data(), D.periodRange('todo'), {day: DAY});
  assert.equal(all.findings.n, 3); assert.equal(all.recommendations.n, 2); assert.equal(all.commitments.n, 1);
});

test('rango personalizado invertido se ordena', () => {
  assert.deepEqual(D.periodRange('rango', {from: '2026-12-10', to: '2026-12-01'}), {kind: 'rango', from: '2026-12-01', to: '2026-12-10'});
});

test('situación agronómica: conteos, recurrencia por fechas distintas, finca completa aparte; sin porcentajes', () => {
  const s = D.agronomicSituation(data().findings, data().followups, {farmSys: 'riego'});
  const pl = s.find(x => x.category === 'plagas');
  assert.equal(pl.count, 2); assert.equal(pl.recurrence, 2); assert.deepEqual(pl.lots, ['993|21', '993|22']); assert.equal(pl.fincaCompleta, 0);
  assert.equal(pl.recommendations, 2); assert.equal(pl.recStates.Verificada, 1); assert.equal(pl.severities.Alta, 1); assert.equal(pl.family, 'sanidad');
  const ma = s.find(x => x.category === 'malezas');
  assert.deepEqual(ma.lots, [], 'el hallazgo de finca completa no se atribuye a cada suerte'); assert.equal(ma.fincaCompleta, 1); assert.equal(ma.system, 'riego');
  for (const x of s) for (const k of Object.keys(x)) assert.ok(!/percent|incid|loss|area/i.test(k), 'sin campos de incidencia ni área afectada: ' + k);
});

test('cronología integral: reservas y entregas desde su dato, sin duplicar la nota del historial; filtros', () => {
  const ev = D.integralEvents(data());
  assert.equal(new Set(ev.map(e => e.id)).size, ev.length, 'ids únicos');
  assert.equal(ev.filter(e => e.type === 'reserva').length, 1); assert.equal(ev.filter(e => e.type === 'entrega').length, 1);
  assert.equal(ev.filter(e => e.type === 'verificacion').length, 1);
  assert.equal(ev.filter(e => e.type === 'evidencia').length, 1, 'dos fotos del mismo hallazgo y día: un evento');
  const r = ev.find(e => e.type === 'reserva'); assert.equal(r.at, '2026-12-10'); assert.equal(r.registeredAt, '2026-12-10T10:00:00Z');
  assert.ok(D.filterEvents(ev, {lot: '993|21'}).every(e => e.lots.includes('993|21')));
  assert.ok(!D.filterEvents(ev, {lot: '993|21'}).some(e => e.id === 'h:h3'), 'finca completa no aparece al filtrar una suerte');
  assert.ok(D.filterEvents(ev, {lot: 'finca'}).some(e => e.id === 'h:h3'));
  assert.equal(D.filterEvents(ev, {category: 'plagas', type: 'hallazgo'}).length, 2);
  assert.equal(D.filterEvents(ev, {period: D.periodRange('rango', {from: '2026-12-11', to: '2026-12-11'})}).every(e => e.at.startsWith('2026-12-11')), true);
});

test('abastecimiento por concepto y unidad: qq y kg NUNCA se suman; labor por área en ha; saldos', () => {
  const s = D.supplyByConcept(data().followups);
  const qq = s.find(x => x.unit === 'qq'), kg = s.find(x => x.unit === 'kg'), ha = s.find(x => x.unit === 'ha');
  assert.deepEqual([qq.requested, qq.reserved, qq.delivered, qq.toReserve, qq.toDeliver, qq.balance], [10, 8, 5, 2, 3, 5]);
  assert.deepEqual([kg.requested, kg.reserved, kg.delivered], [2, 0, 0]);
  assert.equal(ha.requested, 3.5);
  const m = D.managementStates(data().followups);
  assert.deepEqual(m.recExecuted.map(x => x.id), ['r1']); assert.deepEqual(m.reqDelivered.map(x => x.id), ['s1']); assert.deepEqual(m.comOpen.map(x => x.id), ['c1']);
  assert.deepEqual(m.noFollowup.map(x => x.id).sort(), ['r1', 'r2'], 'recomendaciones sin seguimiento: válidas, no obligaciones');
});

test('catálogo: «sin registros disponibles» ≠ «sin atención registrada»; ausencia no es incumplimiento', () => {
  assert.equal(D.producerStatus(null, {available: false}).key, 'sin-datos');
  assert.equal(D.producerStatus(null).key, 'sin-atencion');
  assert.equal(D.producerStatus({records: 3, lastAttention: {at: '2026-12-01T10:00:00Z', kind: 'Visita de campo'}}).key, 'al-dia');
  assert.equal(D.producerStatus({records: 3, overdue: 1, pending: 2}).key, 'vencido');
});

test('integridad histórica: calidad de la instantánea y diferencias sin reemplazar', () => {
  assert.equal(D.snapshotQuality({}).key, 'ausente');
  assert.equal(D.snapshotQuality({masterSnapshot: {format: 2, records: [{}]}}).key, 'completa');
  assert.equal(D.snapshotQuality({masterSnapshot: {format: 2, records: [], lots: {rows: [[1]]}}}).key, 'compacta');
  assert.equal(D.snapshotQuality({masterSnapshot: {format: 2, compactedFrom: {format: 1}}}).key, 'compactada');
  assert.equal(D.snapshotQuality({masterSnapshot: {format: 2, truncated: true}}).key, 'truncada');
  const d = D.historicalDiff(lot(1, {attributes: {variety: 'CP72'}}), lot(1, {attributes: {variety: 'CC01'}}));
  assert.deepEqual(d.map(x => [x.field, x.historical, x.current]), [['variety', 'CP72', 'CC01']]);
});

test('R.indicators no cambió: el expediente lo reutiliza', () => {
  const K = R.indicators(data(), {from: '', to: '9999-12-31', day: DAY});
  assert.equal(K.findings, 3); assert.equal(K.overdue, 1);
});

test('alcance del período: productor, suerte, sistema, categoría, tipo y estado', () => {
  const d = data(), sys = r => (r.lotKey === '993|22' ? 'secano' : 'riego');
  assert.equal(D.scopeFilter(d, {productor: '7'}).findings.length, 0);
  assert.deepEqual(D.scopeFilter(d, {suerte: '993|21'}).findings.map(x => x.id), ['h1']);
  assert.deepEqual(D.scopeFilter(d, {sistema: 'secano'}, {systemOf: sys}).findings.map(x => x.id), ['h2']);
  const cat = D.scopeFilter(d, {categoria: 'plagas'});
  assert.deepEqual(cat.findings.map(x => x.id).sort(), ['h1', 'h2']); assert.deepEqual(cat.followups.map(x => x.id).sort(), ['r1', 'r2']); assert.equal(cat.photos.length, 2);
  const t = D.scopeFilter(d, {tipo: 'solicitudes'}); assert.deepEqual([t.visits.length, t.findings.length, t.photos.length, t.followups.map(x => x.id)], [0, 0, 0, ['s1']]);
  const v = D.scopeFilter(d, {estado: 'vencidos'}, {day: DAY}); assert.deepEqual(v.followups.map(x => x.id), ['c1']); assert.equal(v.photos.length, 0, 'las evidencias no tienen estado');
  assert.deepEqual(D.scopeFilter(d, {estado: 'cerrados'}).findings.map(x => x.id), ['h2']);
});

/* ---------- UX04-R1 ---------- */
test('R2 · catálogo oficial de riego: los tipos del Maestro (Ventana incluida) son riego; desconocido o vacío → no identificado', () => {
  for (const t of ['Gravedad', 'Goteo', 'Aspersion', 'Aspersión', 'Mini-Aspersion', 'MINI ASPERSION', 'Pivote']) assert.equal(D.irrigationClass(t), 'riego', t);
  assert.equal(D.irrigationClass('Secano'), 'secano');
  assert.equal(D.irrigationClass('Ventana'), 'riego', 'Ventana es un tipo de riego (Producción: Amayo 31,64 ha de riego)');
  assert.equal(D.irrigationTypeLabel('VENTANA'), 'Ventana'); assert.equal(D.irrigationTypeLabel('mini aspersion'), 'Mini-Aspersión'); assert.equal(D.irrigationTypeLabel('Bombeo'), null);
  for (const t of ['Bombeo', 'Riego', 'Sin dato', 'N/D', '—', '', null, undefined]) assert.equal(D.irrigationClass(t), 'no identificado', String(t));
});

test('R1 · sistema de la finca solo con área vigente: una suerte inactiva de secano no la vuelve mixta', () => {
  const recs = [lot(1), lot(2), lot(3, {attributes: {irrigationType: 'Secano'}, state: {participatesCurrentArea: false}}), lot(4, {attributes: {irrigationType: 'Secano'}, state: {presence: 'absent'}})];
  const d = D.farmSystemDetail(recs);
  assert.equal(d.system, 'riego'); assert.equal(d.complete, true); assert.equal(d.activeLots, 2);
  const s = D.agronomicSummary(recs);
  assert.equal(s.system, 'riego'); assert.equal(s.areaBySystem.secano, 0, 'las inactivas no suman área de secano'); assert.equal(s.inactiveLots, 1);
  assert.equal(D.farmSystem([lot(1, {state: {participatesCurrentArea: false}})]), 'no identificado', 'sin área vigente');
  // Desconocido junto a riego: la finca es riego, pero no completa; nunca se suma el desconocido al riego.
  const u = D.agronomicSummary([lot(1), lot(2, {attributes: {irrigationType: 'Bombeo', area: 5}})]);
  assert.equal(u.system, 'riego'); assert.equal(u.systemComplete, false); assert.equal(u.areaBySystem.riego, 10); assert.equal(u.areaBySystem['no identificado'], 5);
  const sum = s => Object.values(s.areaBySystem).reduce((a, b) => a + b, 0);
  assert.equal(sum(u), u.activeArea, 'riego + secano + no identificado = área vigente');
});

test('R1 · sistema de un registro con varias suertes: todas cuentan y el orden no cambia el resultado', () => {
  const cur = new Map([lot(1), lot(2, {attributes: {irrigationType: 'Secano'}}), lot(3)].map(r => [r.key, r]));
  const opts = {currentOf: k => cur.get(k), farmLotsOf: () => [...cur.values()]};
  const a = D.recordSystem({lotKeys: ['993|1', '993|2']}, opts), b = D.recordSystem({lotKeys: ['993|2', '993|1']}, opts);
  assert.equal(a.system, 'mixto'); assert.deepEqual(a, b, 'independiente del orden de selección');
  assert.equal(D.recordSystem({lotKeys: ['993|1', '993|3']}, opts).system, 'riego');
  assert.equal(D.recordSystem({lotKeys: ['993|9']}, opts).system, 'no identificado', 'suerte inexistente: no identificado');
  assert.equal(D.recordSystem({producerCode: '993'}, opts).system, 'mixto', 'finca completa: área vigente de la finca');
  assert.equal(D.recordSystem({producerCode: '993'}, opts).source, 'vigente');
});

test('R1 · registros históricos: prioriza el dato registrado y declara cuando usa el Maestro vigente', () => {
  const cur = new Map([lot(1, {attributes: {irrigationType: 'Gravedad'}})].map(r => [r.key, r]));
  const opts = {currentOf: k => cur.get(k)};
  const hist = {lotKey: '993|1', record: {key: '993|1', attributes: {irrigationType: 'Secano'}}};
  assert.deepEqual([D.recordSystem(hist, opts).system, D.recordSystem(hist, opts).source], ['secano', 'historico'], 'el dato histórico prevalece sobre el vigente');
  const noHist = {lotKey: '993|1'};
  assert.deepEqual([D.recordSystem(noHist, opts).system, D.recordSystem(noHist, opts).source], ['riego', 'vigente']);
  // Visita con instantánea: sus suertes salen de la instantánea.
  const visit = {lotKeys: ['993|1'], masterSnapshot: {records: [{key: '993|1', attributes: {irrigationType: 'Secano', area: 10}, state: {participatesCurrentArea: true}}]}};
  assert.equal(D.recordSystem(visit, opts).source, 'historico'); assert.equal(D.recordSystem(visit, opts).system, 'secano');
  // Situación agronómica: declara la procedencia.
  const sit = D.agronomicSituation([{id: 'h', category: 'malezas', lotKey: '993|1', observedAt: '2026-12-01T10:00:00Z', status: 'Registrado'}], [], {recordOf: k => cur.get(k)});
  assert.equal(sit[0].system, 'riego'); assert.equal(sit[0].systemSource, 'vigente');
});

test('R1 · TCH zafra anterior con el criterio oficial: un TCH 0 entra al denominador; sin dato no', () => {
  const s = D.agronomicSummary([lot(1, {executed: {tch: 90}}), lot(2, {executed: {tch: 0}}), lot(3, {executed: {tch: null}})]);
  assert.equal(s.tchPrev.denominator, 20, '0 es dato (Producción: «cero no equivale a vacío»)');
  assert.equal(s.tchPrev.value, 45); assert.equal(s.tchPrev.coverage, 20 / 30);
});

const req = (id, items, reservations = []) => ({id, kind: 'solicitud', state: 'Solicitada', producerCode: '993', createdAt: '2026-12-01T10:00:00Z', items, reservations});
const res = (id, items, deliveries = [], o = {}) => ({id, number: id, date: '2026-12-02', createdAt: '2026-12-02T10:00:00Z', items, deliveries: deliveries.map((d, i) => ({id: id + 'd' + i, date: '2026-12-03', items: d})), ...o});
test('R1 · consolidado: el excedente de una solicitud NO compensa el pendiente de otra del mismo insumo y unidad', () => {
  const s = D.supplyByConcept([
    req('A', [{name: 'Urea', quantity: 20, unit: 'qq'}], [res('RA', [{name: 'Urea', quantity: 30, unit: 'qq'}], [[{name: 'Urea', quantity: 30, unit: 'qq'}]])]),
    req('B', [{name: 'Urea', quantity: 20, unit: 'qq'}]),
  ]);
  const u = s.find(x => x.unit === 'qq');
  assert.equal(u.requested, 40); assert.equal(u.reserved, 30); assert.equal(u.delivered, 30);
  assert.equal(u.toReserve, 20, 'B sigue con 20 qq por reservar (antes: max(0, 40 − 30) = 10)');
  assert.equal(u.balance, 20, 'saldo = 0 de A + 20 de B');
  assert.equal(u.excessReserved, 10); assert.equal(u.excessDelivered, 10);
  assert.match(D.supplyNote(u), /reservado por encima/);
});

test('R1 · consolidado: una solicitud sin cantidad determinada no oculta el saldo de otra', () => {
  const s = D.supplyByConcept([
    req('A', [{name: 'Urea', unit: 'qq'}], [res('RA', [{name: 'Urea', quantity: 15, unit: 'qq'}], [[{name: 'Urea', quantity: 15, unit: 'qq'}]])]),
    req('B', [{name: 'Urea', quantity: 10, unit: 'qq'}]),
  ]);
  const u = s.find(x => x.unit === 'qq');
  assert.equal(u.requested, 10); assert.equal(u.toReserve, 10); assert.equal(u.balance, 10, 'lo entregado a A no descuenta de B');
  assert.deepEqual(u.undetermined, ['A']); assert.match(D.supplyNote(u), /sin cantidad determinada/);
  const only = D.supplyByConcept([req('A', [{name: 'Urea', unit: 'qq'}])]).find(x => x.unit === 'qq');
  assert.equal(only.toReserve, null); assert.equal(only.balance, null, 'sin cantidad determinada el saldo no se calcula');
});

test('R1 · consolidado: reservas anuladas no suman; entregas parciales de varias solicitudes por solicitud', () => {
  const s = D.supplyByConcept([
    req('A', [{name: 'Urea', quantity: 20, unit: 'qq'}], [res('RA', [{name: 'Urea', quantity: 20, unit: 'qq'}], [[{name: 'Urea', quantity: 6, unit: 'qq'}], [{name: 'Urea', quantity: 4, unit: 'qq'}]]),
      res('RX', [{name: 'Urea', quantity: 20, unit: 'qq'}], [], {annulledAt: '2026-12-04T10:00:00Z'})]),
    req('B', [{name: 'Urea', quantity: 5, unit: 'qq'}, {name: 'Urea', quantity: 50, unit: 'kg'}], [res('RB', [{name: 'Urea', quantity: 5, unit: 'qq'}], [[{name: 'Urea', quantity: 5, unit: 'qq'}]])]),
  ]);
  const qq = s.find(x => x.unit === 'qq'), kg = s.find(x => x.unit === 'kg');
  assert.deepEqual([qq.requested, qq.reserved, qq.delivered, qq.toReserve, qq.toDeliver, qq.balance], [25, 25, 15, 0, 10, 10]);
  assert.deepEqual(qq.byRequest.map(x => [x.id, x.toDeliver, x.balance]), [['A', 10, 10], ['B', 0, 0]]);
  assert.deepEqual([kg.requested, kg.reserved, kg.balance], [50, 0, 50], 'kg en su propia fila');
});

test('R1 · «Última atención» solo por atención efectiva; fotos, hallazgos y actualizaciones son «Último registro»', () => {
  const a = D.activitySummary({
    visits: [{id: 'v', startedAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-14T10:00:00Z'}],
    findings: [{id: 'h', observedAt: '2026-12-05T10:00:00Z'}],
    followups: [{id: 'at', kind: 'atencion', attendedAt: '2026-12-03T10:00:00Z', createdAt: '2026-12-03T11:00:00Z'}, {id: 's', kind: 'solicitud', createdAt: '2026-12-06T10:00:00Z'}],
    photos: [{id: 'p', takenAt: '2026-12-10T10:00:00Z'}],
  }, {kindLabel: k => k});
  assert.equal(a.lastAttention.at, '2026-12-03T10:00:00Z'); assert.equal(a.lastAttention.kind, 'Atención al productor');
  assert.equal(a.lastRecord.at, '2026-12-10T10:00:00Z', 'la foto es el último registro, no una atención'); assert.equal(a.lastRecord.kind, 'Evidencia');
  assert.equal(a.records, 5);
  const none = D.activitySummary({photos: [{id: 'p', takenAt: '2026-12-10T10:00:00Z'}]});
  assert.equal(none.lastAttention, null); assert.equal(none.lastRecord.kind, 'Evidencia');
});

/* ---------- UX04-R2 · sistema productivo por área vigente (Ventana = riego) ---------- */
const sysOf = recs => { const d = D.farmSystemDetail(recs), a = D.agronomicSummary(recs); assert.equal(a.system, d.system); assert.equal(a.systemComplete, d.complete); return d; };
test('R2.1 · solo Ventana = Riego', () => {
  const d = sysOf([lot(1, {attributes: {irrigationType: 'Ventana'}}), lot(2, {attributes: {irrigationType: 'Ventana'}})]);
  assert.equal(d.system, 'riego'); assert.equal(d.complete, true); assert.equal(d.areaRiego, 20); assert.equal(d.areaSecano, 0);
  assert.deepEqual(D.agronomicSummary([lot(1, {attributes: {irrigationType: 'Ventana'}})]).areaByType, {Ventana: 10}, 'el tipo específico se conserva como desglose');
});
test('R2.2 · Gravedad + Ventana = Riego (no mixto)', () => {
  const recs = [lot(1), lot(2, {attributes: {irrigationType: 'Ventana', area: 4}})], d = sysOf(recs), a = D.agronomicSummary(recs);
  assert.equal(d.system, 'riego'); assert.equal(a.areaBySystem.riego, 14);
  assert.deepEqual(a.areaByType, {Gravedad: 10, Ventana: 4}, 'desglose por tipo separado del sistema productivo');
});
test('R2.3 · Gravedad + Secano = Mixto', () => {
  const d = sysOf([lot(1), lot(2, {attributes: {irrigationType: 'Secano', area: 3}})]);
  assert.equal(d.system, 'mixto'); assert.equal(d.areaRiego, 10); assert.equal(d.areaSecano, 3); assert.equal(d.complete, true);
});
test('R2.4 · Riego + área desconocida = Riego con cobertura incompleta', () => {
  const d = sysOf([lot(1), lot(2, {attributes: {irrigationType: 'Bombeo', area: 5}}), lot(3, {attributes: {irrigationType: '', area: 5}})]);
  assert.equal(d.system, 'riego'); assert.equal(d.complete, false); assert.equal(d.areaSinDato, 10); assert.equal(d.areaRiego, 10);
  assert.ok(Math.abs(d.coverage - 0.5) < 1e-9, 'cobertura = área clasificada / área vigente');
});
test('R2.5 · solo Secano = Secano', () => {
  const d = sysOf([lot(1, {attributes: {irrigationType: 'Secano'}}), lot(2, {attributes: {irrigationType: 'SECANO'}})]);
  assert.equal(d.system, 'secano'); assert.equal(d.complete, true); assert.equal(d.areaRiego, 0);
});
test('R2.6 · sistema completamente desconocido = No identificado', () => {
  const d = sysOf([lot(1, {attributes: {irrigationType: null}}), lot(2, {attributes: {irrigationType: 'Sin dato'}})]);
  assert.equal(d.system, 'no identificado'); assert.equal(d.complete, false); assert.equal(d.coverage, 0);
});
test('R2 · varias suertes Gravedad + Ventana en un registro = riego, sin depender del orden; filtro del informe gerencial', () => {
  const cur = new Map([lot(1), lot(2, {attributes: {irrigationType: 'Ventana'}}), lot(3, {attributes: {irrigationType: 'Secano'}})].map(r => [r.key, r]));
  const opts = {currentOf: k => cur.get(k)};
  assert.equal(D.recordSystem({lotKeys: ['993|2', '993|1']}, opts).system, 'riego');
  assert.equal(D.recordSystem({lotKeys: ['993|1', '993|2', '993|3']}, opts).system, 'mixto');
  assert.ok(!D.SYSTEM_CLASSES.includes('ventana') && !('ventana' in D.SYSTEM_LABEL), 'Ventana no es un sistema productivo');
  const d = {visits: [], followups: [], photos: [], findings: [{id: 'a', lotKeys: ['993|1', '993|2']}, {id: 'b', lotKey: '993|3'}]};
  const sys = f => D.recordSystem(f, opts).system;
  assert.deepEqual(D.scopeFilter(d, {sistema: 'riego'}, {systemOf: sys}).findings.map(x => x.id), ['a']);
});

/* ---------- UX04-R3 · «Sin atención registrada» por última atención efectiva ---------- */
const actOf = data => { const a = D.activitySummary(data); return {records: a.records, lastAttention: a.lastAttention, lastRecord: a.lastRecord, pending: 0, overdue: 0}; };
const AT = '2026-12-10T15:00:00.000Z';
test('R3 · fotografía sola: hay registro pero no atención', () => {
  const s = actOf({photos: [{id: 'p', takenAt: AT}]});
  assert.equal(s.records, 1); assert.equal(s.lastAttention, null); assert.equal(s.lastRecord.kind, 'Evidencia');
  assert.equal(D.matchesSituation(s, 'sin-atencion'), true); assert.equal(D.matchesSituation(s, 'con-registros'), true);
  assert.equal(D.producerStatus(s).key, 'sin-atencion');
});
test('R3 · hallazgo de campo solo (y solicitud suelta): no constituyen atención', () => {
  const h = actOf({findings: [{id: 'h', observedAt: AT, category: 'plagas'}]});
  assert.equal(h.lastAttention, null); assert.equal(D.matchesSituation(h, 'sin-atencion'), true); assert.equal(D.producerStatus(h).key, 'sin-atencion');
  const s = actOf({followups: [{id: 's', kind: 'solicitud', createdAt: AT}]});
  assert.equal(s.lastAttention, null); assert.equal(D.matchesSituation(s, 'sin-atencion'), true);
});
test('R3 · visita de campo: es atención y sale del filtro «sin atención»', () => {
  const s = actOf({visits: [{id: 'v', startedAt: AT}], photos: [{id: 'p', takenAt: '2026-12-11T15:00:00.000Z'}]});
  assert.equal(s.lastAttention.kind, 'Visita de campo'); assert.equal(s.lastAttention.at, AT, 'la foto posterior no reemplaza la fecha de atención');
  assert.equal(D.matchesSituation(s, 'sin-atencion'), false); assert.equal(D.producerStatus(s).key, 'al-dia');
});
test('R3 · atención al productor registrada: es atención', () => {
  const s = actOf({followups: [{id: 'a', kind: 'atencion', attendedAt: AT, createdAt: '2026-12-12T00:00:00.000Z'}]});
  assert.equal(s.lastAttention.kind, 'Atención al productor'); assert.equal(s.lastAttention.at, AT);
  assert.equal(D.matchesSituation(s, 'sin-atencion'), false);
});
test('R3 · error de lectura local: «sin registros disponibles», nunca «sin atención»', () => {
  for (const s of [undefined, actOf({}), actOf({photos: [{id: 'p', takenAt: AT}]})]) {
    assert.equal(D.producerStatus(s, {available: false}).key, 'sin-datos');
    for (const k of D.SITUATION_KEYS) assert.equal(D.matchesSituation(s, k, {available: false}), false, k + ' con datos ilegibles');
    assert.equal(D.matchesSituation(s, '', {available: false}), true, 'sin filtro de situación se muestra el catálogo');
  }
  assert.equal(D.matchesSituation(undefined, 'sin-atencion'), true, 'datos legibles y ningún registro: sin atención');
});
test('R3 · pendientes reales prevalecen en el estado, pero el filtro de atención sigue usando lastAttention', () => {
  const s = {...actOf({findings: [{id: 'h', observedAt: AT}]}), pending: 1};
  assert.equal(D.producerStatus(s).key, 'pendiente'); assert.equal(D.matchesSituation(s, 'sin-atencion'), true);
});

