// Cosecha lee el aforo y la programación que ya publica Cronológico: mismas cifras, sin copiarlos, y con las fechas y las semanas bien rotuladas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import {maestroSources, planNote, referenceDate, planDateOf} from '../core/harvest/maestro-source.js';
import {buildProgram, sumReference, scopeOf, weekName, weekShort, weekText, weekByDate, mondayOf} from '../core/harvest/program.js';
import {date} from '../core/harvest/format.js';
import * as F from './cosecha-sinteticos.mjs';
import {recognize} from '../modules/cosecha/js/excel.js';
import {cronologicoFromReportRows} from '../core/shared-data/maestro-central.js';
import {compute, groupRows, versus} from '../modules/cosecha/js/metrics.js';
import {paint} from '../modules/cosecha/js/map-layers.js';
import {programModel} from '../modules/cosecha/js/program-report.js';

const crono = JSON.parse(fs.readFileSync(new URL('../modules/produccion/data/cronologico.json', import.meta.url), 'utf8')); delete crono.harvest;   // lo deducido se prueba igual cuando la generación ya incorpore el plan
const details = crono.producers.flatMap(p => p.details), milling = details.filter(d => d.participatesMilling);
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.005, `${m || ''} ${a} ≠ ${b}`), load = c => { const v = buildMaestroView(c); return {v, base: maestroSources(v), ctx: {maestro: maestroReader(v).list(), aforo: {date: v.aforoDate, season: v.estimateSeason}, zafra: v.estimateSeason}}; };
const M = load(crono), P = buildProgram({base: M.base, ...M.ctx}), all = p => [...p.lots.values()], sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
/** El estimado oficial no depende del plan: el que haya cargado o incorporado cambia semanas y frentes, nunca estas cifras. */
const official = (p, m) => { const s = sumReference(all(p), 'octubre'); assert.equal(s.lots, 946, m); near(s.area, 9101.68, m); near(s.tons, 561658.27, m); };

test('sin ningún archivo, el plan de Cosecha es el de Cronológico lote por lote', () => {
  assert.equal(M.base.length, 1); assert.equal(P.totals.plan.lots, milling.length); near(P.totals.plan.area, crono.operational.totals.millingArea, 'área'); near(P.totals.plan.tons, crono.operational.totals.millingTons, 'toneladas');
  for (const d of milling) { const l = P.lots.get(P.byCode.get(String(d.codLote))); assert.ok(l?.plan && l.inMaestro, d.codLote); near(l.plan.area, d.millingArea, d.codLote); near(l.plan.tch, d.forecast.tch, d.codLote); near(l.plan.tons, d.forecast.tons, d.codLote); assert.equal(l.week.day, d.plan.date.iso, d.codLote); assert.equal(l.cutType, /MECAN/i.test(d.plan.cut) ? 'Mecánico' : 'Manual', d.codLote); }
  assert.ok(![...P.lots.values()].some(l => l.plan?.conflict || l.id.startsWith('?')), 'todos se reconocen y ninguno se contradice');
});
test('los lotes de semilla, inactivos o sin caña no entran al plan de cosecha', () => { const idle = details.filter(d => !d.participatesMilling); assert.ok(idle.length > 50); for (const d of idle) assert.ok(!P.lots.get(P.byCode.get(String(d.codLote)))?.plan, d.codLote); });
test('productores: mismas toneladas que la zona 5 de Cronológico', () => { const own = milling.filter(d => d.zona === '5-Productores'), s = sumReference(all(P).filter(l => scopeOf(l) === 'productores'), 'octubre'); assert.equal(s.lots, own.length); near(s.tons, sum(own, d => d.forecast.tons)); assert.equal(s.lots, 204); near(s.tons, 89104.7); official(P, 'sin plan incorporado'); });
test('dice de qué fecha es cada referencia: el oficial es el aforo del 12-Oct-2026 y la programación va aparte', () => {
  assert.equal(date(referenceDate(P, 'octubre')), '12-Oct-2026'); assert.equal(referenceDate(P, 'optimista'), referenceDate(P, 'octubre'), 'sale del mismo aforo'); assert.equal(referenceDate(P, 'dic'), null, 'sin diciembre no hay fecha que mostrar');
  assert.equal(planNote(P), `Programación del ${date(crono.meta.generated)}`); assert.doesNotMatch(planNote(P), /oficial|estimad/i); assert.equal(planDateOf(P), crono.meta.generated); assert.equal(planNote(null), ''); assert.deepEqual([sumReference(all(P), 'dic').lots, sumReference(all(P), 'dic').tons], [0, null]);
});
test('las semanas salen de las fechas, de lunes a domingo, y nunca se muestran con un número que parezca oficial', () => {
  assert.equal(mondayOf('2026-12-21'), '2026-12-21'); assert.equal(mondayOf('2026-12-27'), '2026-12-21'); assert.equal(mondayOf('2027-01-03'), '2026-12-28'); assert.equal(P.byDate, true);
  const w = weekByDate('2026-12-24', P.start); assert.deepEqual([w.from, w.to, w.midpoint, weekName(w), weekShort(w), weekText(w)], ['2026-12-21', '2026-12-27', true, 'Semana del 21-Dic', '21-Dic', 'Semana del 21-Dic']); assert.equal(weekText(weekByDate('2026-12-23', P.start)), '23-Dic-2026', 'una fecha puntual se muestra como fecha');
  const lots = [...P.lots.values()].filter(l => l.plan); assert.ok(lots.every(l => l.week.day >= l.week.from && l.week.day <= l.week.to)); assert.equal(sum([...groupRows(lots.map(lot => ({id: lot.id, lot})), 'semana').values()], g => g.length), lots.length);
  const rows = lots.slice(0, 200).map(lot => ({id: lot.id, lot, tons: null, state: 'sin'})); assert.ok(paint(rows, 'semana').legend.every(e => /^\d\d-\w{3}$/.test(e.label)));
  assert.equal(weekName({week: 3}), 'Semana 3'); assert.equal(weekName(null), 'Sin semana');
});
test('programación: con semanas por fecha, cada grupo se nombra por su lunes y dice de cuándo es el plan', () => {
  const rows = all(P).filter(l => l.plan).slice(0, 200).map(lot => ({id: lot.id, lot, tons: null, state: 'sin'})), m = programModel(rows, {title: 'x', zafra: '26/27', at: '2026-12-26T12:00:00Z', planDate: planDateOf(P)}); assert.ok(m.groups.every(g => /^Semana del \d\d-\w{3}$/.test(g.label))); assert.equal(m.planDate, crono.meta.generated);
});
test('con la báscula sola ya hay avance: se concilia con los lotes del Maestro', () => {
  const [a, b] = milling.filter(d => d.zona === '5-Productores'), t = (g, d, tons) => ({guide: g, ts: '2026-12-22T08:00', farm: String(d.code), lot: d.suerte, name: 'x', tons, cage: 'JC1', cut: '2026-12-22'}), ld = {id: 'c1', zafra: '26/27', fileName: 'b', sha256: 'x', loadedAt: '2026-12-23T12:00:00.000Z', cut: {date: '2026-12-23'}, scope: 'completo', tickets: [t('1', a, 30), t('2', b, 20)], seen: {}, absent: [], counts: {}};
  const c = compute({base: M.base, loads: [ld], ...M.ctx}), rows = [...c.rows.values()].filter(r => scopeOf(r.lot) === 'productores'), v = versus(rows, 'octubre'); assert.equal(c.unmatched.size, 0); assert.equal(v.real, 50); near(v.share, 50 / sum(milling.filter(d => d.zona === '5-Productores'), d => d.forecast.tons));
});
const row = (d, extra = {}) => ({code: String(d.codLote), area: d.millingArea, tch: 50, tons: d.millingArea * 50, week: 2, day: '2026-12-31', front: 'F1', cutType: 'Manual', category: 'CASUR', ...extra}), src = (parts, extra = {}) => ({id: 's1', zafra: '26/27', fileName: 'plan.xlsx', loadedAt: '2026-01-01T00:00:00.000Z', parts, ...extra});
test('un plan cargado en el equipo reemplaza al deducido de Cronológico, sin mezclar renglones ni semanas', () => {
  const p = buildProgram({base: M.base, sources: [src({plan: [row(milling[0])]})], ...M.ctx}); assert.equal(p.totals.plan.lots, 1); assert.equal(p.byDate, false); assert.equal(planNote(p), '', 'un archivo cargado no trae fecha del plan: no se inventa'); official(p, 'con un plan de un solo lote'); assert.equal(weekText([...p.lots.values()].find(l => l.plan).week), 'Semana 2');
  const only = buildProgram({base: M.base, sources: [src({maestro: [{code: String(milling[0].codLote), farm: String(milling[0].code), lot: milling[0].suerte, classification: 'Molienda', estimates: {dic: {area: 5, tch: 40, tons: 200}}, week: 3, day: '2027-01-07'}]})], ...M.ctx}); assert.equal(only.totals.plan.lots, milling.length, 'diciembre solo no borra el plan del Maestro'); assert.equal(sumReference([...only.lots.values()], 'dic').tons, 200); near(only.totals.plan.tons, crono.operational.totals.millingTons, 'la programación no cambia'); official(only, 'con diciembre cargado');
});
test('la generación con el plan incorporado manda sobre la deducida, y toma del catálogo los nombres que no repite', () => {
  const d = milling[0], c = {...crono, harvest: {schemaVersion: 1, season: '26/27', generatedAt: '2026-12-27', planDate: '2026-12-25', decemberDate: '2026-12-21', start: '2026-12-21', parts: {plan: [row(d)], maestro: [{code: String(d.codLote), farm: String(d.code), lot: d.suerte, classification: 'Molienda', estimates: {dic: {area: 4, tch: 30, tons: 120}}}]}}}, n = load(c), p = buildProgram({base: n.base, ...n.ctx}), l = p.lots.get(p.byCode.get(String(d.codLote)));
  assert.equal(p.totals.plan.lots, 1); assert.equal(l.name, d.name); assert.equal(l.dic.tons, 120); assert.equal(planNote(p), 'Plan de cosecha del 25-Dic-2026'); assert.deepEqual(['octubre', 'optimista', 'dic'].map(k => referenceDate(p, k)), ['2026-10-12', '2026-10-12', '2026-12-21']); official(p, 'con el plan incorporado'); assert.equal(weekText(l.week), 'Semana 2'); assert.equal(l.week.from, '2026-12-28');
  assert.equal(load({...c, harvest: {...c.harvest, season: '25/26'}}).base.length, 1, 'el bloque de otra zafra no se usa');
  const later = buildProgram({base: n.base, sources: [src({plan: [row(d, {tons: 1})]}, {loadedAt: '2026-12-28T00:00:00.000Z'})], ...n.ctx}); assert.equal(later.totals.plan.tons, 1, 'un archivo cargado después prevalece'); const older = buildProgram({base: n.base, sources: [src({plan: [row(d, {tons: 1})]})], ...n.ctx}); assert.notEqual(older.totals.plan.tons, 1, 'uno anterior a la generación, no');
});
test('de otra zafra o sin Maestro no se deduce nada', () => { assert.deepEqual(maestroSources(null), []); assert.equal(buildProgram({base: M.base, ...M.ctx, zafra: '27/28'}).totals.plan.lots, 0); });
test('el plan del Maestro no se guarda ni se envía, y la sincronización sigue sin activar', () => {
  const state = fs.readFileSync(new URL('../modules/cosecha/js/state.js', import.meta.url), 'utf8'), app = fs.readFileSync(new URL('../modules/cosecha/js/app.js', import.meta.url), 'utf8'), source = fs.readFileSync(new URL('../core/harvest/maestro-source.js', import.meta.url), 'utf8');
  assert.doesNotMatch(state, /db\.add\([^)]*base/); assert.doesNotMatch(app, /S\.base/); assert.doesNotMatch(source, /indexedDB|localStorage|fetch\(/); assert.match(fs.readFileSync(new URL('../core/harvest/sync-config.js', import.meta.url), 'utf8'), /=== 'montealtoc7\.github\.io' \? PUBLISHED : \{url: '', key: ''\}/);
});

/* Datos inventados: Maestro con fecha y corte propios, y el Excel operativo cargado en el equipo. */
const fake = (day = '2027-02-04', first = '2026-12-11') => { const c = F.cronologico(); c.producers.flatMap(p => p.details).forEach((d, i) => { d.plan = {date: {iso: i ? day : first}, cut: 'MANUAL'}; }); return c; }, book = () => { const g = recognize(F.operativo()); return src(g.parts, {start: g.start}); };
test('el Excel operativo cargado en el equipo conserva su semana, su frente y su corte; Cronológico solo completa lo que falta', () => {
  const n = load(fake()), p = buildProgram({base: n.base, sources: [book()], ...n.ctx}), at = id => { const l = p.lots.get(id); return [l.week.from, l.front, l.cutType]; };
  assert.deepEqual(at('801|01'), ['2026-12-21', 'F1', 'Mecánico']); assert.deepEqual(at('803|05'), ['2026-12-28', 'F3', 'Manual'], 'solo está en Logística: semana y frente de ahí'); assert.deepEqual(at('802|04'), ['2027-02-01', null, 'Mecánico'], 'sin semana en el archivo: la de Cronológico');
  assert.equal(p.lots.get('801|01').plan.tons, 600, 'el plan sigue siendo el publicado'); near(sumReference(all(p), 'octubre').tons, 5710.35, 'y el oficial también'); const x = p.lots.get('802|01').extra; assert.equal(x.tramos, 1, 'dos tramos son uno más, no dos'); assert.match(p.totals.steps.find(q => q.key === 'tramos').label, /logística cargada y el Maestro/);
  const s = book(); for (const r of Object.values(s.parts).flat()) r.day = null; const q = buildProgram({base: n.base, sources: [s], ...n.ctx}); assert.equal(q.lots.get('801|01').week.from, '2026-12-21', 'sin fechas, el número de semana se ubica con el inicio de zafra del archivo');
});
test('un área de tramo ya revisada sigue valiendo con el plan de Cronológico', () => { const n = load(fake()), d = {id: 't1', type: 'tramo', target: '802|01#11-147.30', value: 2.5, data: null, zafra: '26/27', at: '2026-12-20T00:00:00.000Z', device: 'x'}, l = buildProgram({base: n.base, sources: [book()], decisions: [d], ...n.ctx}).lots.get('802|01'); assert.equal(l.reviewed.length, 1); assert.equal(l.inferred.length, 0); });
/** Una generación sin columna de toneladas y con el 801|01 sin estimado. */
const partial = () => { const c = F.cronologico(); c.meta.generated = '2026-12-26T15:04:05.000Z'; for (const d of c.producers.flatMap(p => p.details)) d.forecast.tons = null; c.producers[0].details[0].forecast.tch = null; const n = load(c); return {n, p: buildProgram({base: n.base, ...n.ctx})}; };
test('una generación sin estimados no se presenta como un plan de cero toneladas; sin columna de toneladas, se calculan como en Cronológico', () => {
  const only = load(cronologicoFromReportRows([{'Hac-Sue': '80101', Cod: '801', Hacienda: 'Finca Prueba Uno', Suerte: '01', Area: 10, Estado: 'Molienda', Destino: 'Molienda', TCH_Estimado_Z2627: null, Ton_Estimadas_Z2627: null, ZONA: '5-Productores'}], {dataVersion: '2026.12.26-siagri.1', generatedAt: '2026-12-26T15:04:05.000Z'})); assert.deepEqual(only.base, []);
  const {n, p} = partial(), s = sumReference(all(p), 'octubre'); assert.equal(s.lots, 10, 'el lote sin estimado no suma ni divide'); near(s.tons, 5710.35 - 600); near(s.area, 85.37); assert.equal(sumReference(all(p), 'plan').lots, 10, 'y tampoco se programa con cero toneladas');
  assert.ok(Number.isFinite(Date.parse(n.base[0].loadedAt)), 'fecha válida aunque la generación traiga hora'); assert.equal(planNote(p), 'Plan de cosecha', 'sin fechas de cosecha no se anuncia una programación'); assert.equal(planDateOf(p), null); assert.equal(referenceDate(p, 'octubre'), '2026-10-25');
});
test('un plan cargado sin Maestro no da estimado oficial: queda sin dato, nunca en cero ni con las toneladas del plan', () => {
  const g = recognize(F.plan()); g.parts.plan[0].tch = g.parts.plan[0].tons = null; const q = buildProgram({sources: [src(g.parts)], zafra: '26/27'}); for (const k of ['octubre', 'optimista', 'dic']) assert.deepEqual([sumReference(all(q), k).lots, sumReference(all(q), k).tons, sumReference(all(q), k).tch], [0, null, null], k);
  assert.equal(sumReference(all(q), 'plan').lots, 10, 'en un plan cargado el renglón incompleto se sigue contando, como en 2.0.0');
});
test('programación: el área conocida de un lote sin estimado no se pierde', () => {
  const {p} = partial(), m = programModel(all(p).filter(l => l.plan).map(lot => ({id: lot.id, lot, tons: null, state: 'sin'})), {title: 'x', zafra: '26/27', at: '2026-12-26T12:00:00Z'}); assert.equal(m.total.lots, 11); near(m.total.area, 95.37);
});
