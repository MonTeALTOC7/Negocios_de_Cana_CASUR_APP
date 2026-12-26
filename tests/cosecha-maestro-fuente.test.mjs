// Cosecha lee el plan que ya publica Cronológico: mismas cifras, sin copiarlo, y con la referencia y las semanas bien rotuladas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import {maestroSources, officialNote, planDateOf} from '../core/harvest/maestro-source.js';
import {buildProgram, sumReference, scopeOf, weekName, weekShort, weekText, weekByDate, mondayOf} from '../core/harvest/program.js';
import {compute, groupRows, versus} from '../modules/cosecha/js/metrics.js';
import {paint} from '../modules/cosecha/js/map-layers.js';
import {programModel} from '../modules/cosecha/js/program-report.js';

const crono = JSON.parse(fs.readFileSync(new URL('../modules/produccion/data/cronologico.json', import.meta.url), 'utf8')), details = crono.producers.flatMap(p => p.details), milling = details.filter(d => d.participatesMilling);
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.005, `${m || ''} ${a} ≠ ${b}`), load = c => { const v = buildMaestroView(c); return {v, base: maestroSources(v), ctx: {maestro: maestroReader(v).list(), aforo: {date: v.aforoDate, season: v.estimateSeason}, zafra: v.estimateSeason}}; };
const M = load(crono), P = buildProgram({base: M.base, ...M.ctx}), sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);

test('sin ningún archivo, el plan de Cosecha es el de Cronológico lote por lote', () => {
  assert.equal(M.base.length, 1); assert.equal(P.totals.plan.lots, milling.length); near(P.totals.plan.area, crono.operational.totals.millingArea, 'área'); near(P.totals.plan.tons, crono.operational.totals.millingTons, 'toneladas');
  for (const d of milling) { const l = P.lots.get(P.byCode.get(String(d.codLote))); assert.ok(l?.plan && l.inMaestro, d.codLote); near(l.plan.area, d.millingArea, d.codLote); near(l.plan.tch, d.forecast.tch, d.codLote); near(l.plan.tons, d.forecast.tons, d.codLote); assert.equal(l.week.day, d.plan.date.iso, d.codLote); assert.equal(l.cutType, /MECAN/i.test(d.plan.cut) ? 'Mecánico' : 'Manual', d.codLote); }
  assert.ok(![...P.lots.values()].some(l => l.plan?.conflict || l.id.startsWith('?')), 'todos se reconocen y ninguno se contradice');
});
test('los lotes de semilla, inactivos o sin caña no entran al plan de cosecha', () => { const idle = details.filter(d => !d.participatesMilling); assert.ok(idle.length > 50); for (const d of idle) assert.ok(!P.lots.get(P.byCode.get(String(d.codLote)))?.plan, d.codLote); });
test('productores: mismas toneladas que la zona 5 de Cronológico', () => { const own = milling.filter(d => d.zona === '5-Productores'), s = sumReference([...P.lots.values()].filter(l => scopeOf(l) === 'productores'), 'oficial'); assert.equal(s.lots, own.length); near(s.tons, sum(own, d => d.forecast.tons)); });
test('dice de qué fecha es cada referencia y no la presenta como diciembre', () => { assert.equal(officialNote(P), 'Oficial: estimado del 12-Oct-2026 · programación del 22-Nov-2026'); assert.equal(planDateOf(P), '2026-11-22'); assert.equal(sumReference([...P.lots.values()], 'dic').lots, 0); });
test('las semanas salen de las fechas, de lunes a domingo, y nunca se muestran con un número que parezca oficial', () => {
  assert.equal(mondayOf('2026-12-21'), '2026-12-21'); assert.equal(mondayOf('2026-12-27'), '2026-12-21'); assert.equal(mondayOf('2027-01-03'), '2026-12-28'); assert.equal(P.byDate, true);
  const w = weekByDate('2026-12-24', P.start); assert.deepEqual([w.from, w.to, w.midpoint, weekName(w), weekShort(w), weekText(w)], ['2026-12-21', '2026-12-27', true, 'Semana del 21-Dic', '21-Dic', 'Semana del 21-Dic']); assert.equal(weekText(weekByDate('2026-12-23', P.start)), '23-Dic-2026', 'una fecha puntual se muestra como fecha');
  const lots = [...P.lots.values()].filter(l => l.plan); assert.ok(lots.every(l => l.week.day >= l.week.from && l.week.day <= l.week.to)); assert.equal(sum([...groupRows(lots.map(lot => ({id: lot.id, lot})), 'semana').values()], g => g.length), lots.length);
  const rows = lots.slice(0, 200).map(lot => ({id: lot.id, lot, tons: null, state: 'sin'})); assert.ok(paint(rows, 'semana').legend.every(e => /^\d\d-\w{3}$/.test(e.label))); const m = programModel(rows, {title: 'x', zafra: '26/27', at: '2026-12-26T12:00:00Z', planDate: planDateOf(P)}); assert.ok(m.groups.every(g => /^Semana del \d\d-\w{3}$/.test(g.label))); assert.equal(m.planDate, '2026-11-22');
  assert.equal(weekName({week: 3}), 'Semana 3'); assert.equal(weekName(null), 'Sin semana');
});
test('con la báscula sola ya hay avance: se concilia con los lotes del Maestro', () => {
  const [a, b] = milling.filter(d => d.zona === '5-Productores'), t = (g, d, tons) => ({guide: g, ts: '2026-12-22T08:00', farm: String(d.code), lot: d.suerte, name: 'x', tons, cage: 'JC1', cut: '2026-12-22'}), ld = {id: 'c1', zafra: '26/27', fileName: 'b', sha256: 'x', loadedAt: '2026-12-23T12:00:00.000Z', cut: {date: '2026-12-23'}, scope: 'completo', tickets: [t('1', a, 30), t('2', b, 20)], seen: {}, absent: [], counts: {}};
  const c = compute({base: M.base, loads: [ld], ...M.ctx}), rows = [...c.rows.values()].filter(r => scopeOf(r.lot) === 'productores'), v = versus(rows, 'oficial'); assert.equal(c.unmatched.size, 0); assert.equal(v.real, 50); near(v.share, 50 / sum(milling.filter(d => d.zona === '5-Productores'), d => d.forecast.tons));
});
const row = (d, extra = {}) => ({code: String(d.codLote), area: d.millingArea, tch: 50, tons: d.millingArea * 50, week: 2, day: '2026-12-31', front: 'F1', cutType: 'Manual', category: 'CASUR', ...extra}), src = (parts, extra = {}) => ({id: 's1', zafra: '26/27', fileName: 'plan.xlsx', loadedAt: '2026-01-01T00:00:00.000Z', parts, ...extra});
test('un plan cargado en el equipo reemplaza al deducido de Cronológico, sin mezclar renglones ni semanas', () => {
  const p = buildProgram({base: M.base, sources: [src({plan: [row(milling[0])]})], ...M.ctx}); assert.equal(p.totals.plan.lots, 1); assert.equal(p.byDate, false); assert.equal(officialNote(p), ''); assert.equal(weekText([...p.lots.values()].find(l => l.plan).week), 'Semana 2');
  const only = buildProgram({base: M.base, sources: [src({maestro: [{code: String(milling[0].codLote), farm: String(milling[0].code), lot: milling[0].suerte, classification: 'Molienda', estimates: {dic: {area: 5, tch: 40, tons: 200}}, week: 3, day: '2027-01-07'}]})], ...M.ctx}); assert.equal(only.totals.plan.lots, milling.length, 'diciembre solo no borra el plan del Maestro'); assert.equal(sumReference([...only.lots.values()], 'dic').tons, 200); near(only.totals.plan.tons, crono.operational.totals.millingTons, 'el oficial no cambia');
});
test('la generación con el plan incorporado manda sobre la deducida, y toma del catálogo los nombres que no repite', () => {
  const d = milling[0], c = {...crono, harvest: {schemaVersion: 1, season: '26/27', generatedAt: '2026-12-27', planDate: '2026-12-25', decemberDate: '2026-12-21', start: '2026-12-21', parts: {plan: [row(d)], maestro: [{code: String(d.codLote), farm: String(d.code), lot: d.suerte, classification: 'Molienda', estimates: {dic: {area: 4, tch: 30, tons: 120}}}]}}}, n = load(c), p = buildProgram({base: n.base, ...n.ctx}), l = p.lots.get(p.byCode.get(String(d.codLote)));
  assert.equal(p.totals.plan.lots, 1); assert.equal(l.name, d.name); assert.equal(l.dic.tons, 120); assert.equal(officialNote(p), 'Oficial: plan de cosecha del 25-Dic-2026'); assert.equal(weekText(l.week), 'Semana 2'); assert.equal(l.week.from, '2026-12-28');
  assert.equal(load({...c, harvest: {...c.harvest, season: '25/26'}}).base.length, 1, 'el bloque de otra zafra no se usa');
  const later = buildProgram({base: n.base, sources: [src({plan: [row(d, {tons: 1})]}, {loadedAt: '2026-12-28T00:00:00.000Z'})], ...n.ctx}); assert.equal(later.totals.plan.tons, 1, 'un archivo cargado después prevalece'); const older = buildProgram({base: n.base, sources: [src({plan: [row(d, {tons: 1})]})], ...n.ctx}); assert.notEqual(older.totals.plan.tons, 1, 'uno anterior a la generación, no');
});
test('de otra zafra o sin Maestro no se deduce nada', () => { assert.deepEqual(maestroSources(null), []); assert.equal(buildProgram({base: M.base, ...M.ctx, zafra: '27/28'}).totals.plan.lots, 0); });
test('el plan del Maestro no se guarda ni se envía, y la sincronización sigue sin activar', () => {
  const state = fs.readFileSync(new URL('../modules/cosecha/js/state.js', import.meta.url), 'utf8'), app = fs.readFileSync(new URL('../modules/cosecha/js/app.js', import.meta.url), 'utf8'), source = fs.readFileSync(new URL('../core/harvest/maestro-source.js', import.meta.url), 'utf8');
  assert.doesNotMatch(state, /db\.add\([^)]*base/); assert.doesNotMatch(app, /S\.base/); assert.doesNotMatch(source, /indexedDB|localStorage|fetch\(/); assert.match(fs.readFileSync(new URL('../core/harvest/sync-config.js', import.meta.url), 'utf8'), /url: '', key: ''/);
});
