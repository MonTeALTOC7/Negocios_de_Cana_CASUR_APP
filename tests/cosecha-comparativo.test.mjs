import test from 'node:test';
import assert from 'node:assert/strict';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute, versus, blockStatus} from '../modules/cosecha/js/metrics.js';
import {compare, compareBy, compareUnits, curve, conciliation, against, unfit, choices, lotChange, NAMES, DIC} from '../modules/cosecha/js/compare.js';
import {paint, advanceOf, changeOf} from '../modules/cosecha/js/map-layers.js';
import {resolveLot, reference, sumReference, scopeOf, OFFICIAL, REFERENCES} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import {dayOrMonth} from '../core/harvest/format.js';
import {maestroSources, planNote} from '../core/harvest/maestro-source.js';
import {buildProgram} from '../core/harvest/program.js';
import {programModel} from '../modules/cosecha/js/program-report.js';
import * as F from './cosecha-sinteticos.mjs';

const list = c => maestroReader(buildMaestroView(c)).list(), maestro = list(F.cronologico()), zafra = '26/27', near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≠ ${b}`);
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, op = src('op', F.operativo()), plan = src('plan', F.plan());
const dec = (type, target, value, data = null) => ({id: type + target, type, target, value, data, at: '2026-12-25T12:00:00Z', device: 'P'});
const state = (decisions = [], {sources = [op, plan], tickets = F.TICKETS, maestro: base = maestro} = {}) => { const empty = compute({sources, loads: [], decisions, maestro: base, zafra}); if (!tickets) return empty; const review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return compute({sources, decisions, maestro: base, zafra, loads: [makeLoad({id: 'a', review, zafra, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]}); };
/** `every`: todo lo que tiene fila, también la caña de intercambio (88001), que está en el plan y no tiene aforo. */
const every = s => [...s.rows.values()], producers = s => every(s).filter(r => scopeOf(r.lot) === 'productores');
/* Cifras a mano. Octubre: 600 + 1,400 + 630 + 680.35 + 240 + 180 + 200 + 90 + 660 + 630 + 400 = 5,710.35 t en 95.37 ha. Optimista: 4 TCH más = 6,091.83 t.
   Diciembre: 500 + 1,170 + 330 + 120 + 618.50 + 0 + 720 = 3,458.50 t en 64.37 ha. Plan: 5,236.90 t de productores y 990 de intercambio.
   Diciembre no trae el 803|05 (630 t) ni el 803|10 (400 t): los que sí evaluó sumaban 4,680.35 t en octubre. */

test('se mide contra una referencia a la vez: ninguna completa a otra, la oficial queda al lado y la caña real es una sola', () => {
  const rows = producers(state()), o = compare(rows), d = compare(rows, {ref: 'dic'}), b = compare(rows, {ref: 'optimista'});
  near(o.est.tons, 5710.35); near(d.est.tons, 3458.5); near(b.est.tons, 6091.83); for (const c of [o, d, b]) { near(c.real.tons, 153.15); near(c.official.tons, 5710.35); near(c.est.share, 153.15 / c.est.tons); }
  assert.deepEqual([o.est.lots, b.est.lots, d.est.lots], [11, 11, 7]); assert.deepEqual([o.lots, b.lots, d.lots], [11, 11, 12], 'el 09A existe solo en diciembre'); assert.equal(o.change, null, 'la oficial no varía contra sí misma');
  // El 803|05 y el 803|10 tienen aforo y diciembre no los trae: no cuentan como una baja de 1,030 t.
  near(d.change.tons, 3458.5 - 4680.35); near(d.change.area, 64.37 - 81.37); near(b.change.tons, 4 * 95.37); near(b.change.area, 0);
});
test('el reestimado no se completa en ninguna zona: donde diciembre no trae el lote no hay cifra', () => {
  const s = state(), by = Object.fromEntries(compareBy(every(s), 'zona', {ref: 'dic'}).map(g => [g.key, g])); assert.deepEqual([by.intercambio.est.tons, by.intercambio.est.share, by.intercambio.change, by.intercambio.official.tons], [null, null, null, null], 'el intercambio no hereda sus 990 t del plan'); near(by.productores.est.tons, 3458.5);
  const l = s.program.lots.get('803|05'); assert.equal(reference.dic(l), null); assert.equal(lotChange(l), null); assert.equal(reference.octubre(l).tons, 630); assert.equal(reference.plan(l).tons, 720);
});
test('sin ningún diciembre no se presenta octubre ni el plan como si fueran diciembre', () => {
  const rows = producers(state([], {sources: [plan]})), c = compare(rows, {ref: 'dic'}); assert.equal(c.est.tons, null); assert.equal(c.est.share, null); assert.equal(c.change, null); near(c.official.tons, 5710.35); assert.deepEqual(choices(rows), ['octubre', 'optimista'], 'y no se ofrece');
});
test('un lote que diciembre dejó sin producción no recupera octubre ni el plan en la columna Diciembre', () => {
  const s = state(); for (const [id, oct] of [['802|02', 240], ['802|03', 180], ['802|04', 200]]) { const l = s.program.lots.get(id); assert.equal(l.withheld, true, id); assert.equal(reference.dic(l), null, id); assert.equal(reference.octubre(l).tons, oct, 'el aforo oficial se conserva'); assert.deepEqual([lotChange(l).was.tons, lotChange(l).now], [oct, null]); }
});
test('cada desglose suma el total del ámbito, lotes incluidos, con cualquier referencia', () => {
  const rows = every(state());
  for (const ref of REFERENCES) { const total = compare(rows, {ref}); for (const by of ['finca', 'zona', 'semana', 'frente', 'corte', 'condicion']) { const g = compareBy(rows, by, {ref}), sum = f => g.reduce((n, x) => n + (f(x) || 0), 0); assert.equal(sum(x => x.lots), total.lots, by + ref); near(sum(x => x.est.tons), total.est.tons); near(sum(x => x.official.tons), total.official.tons); near(sum(x => x.real.tons), total.real.tons); near(sum(x => x.change?.tons), total.change?.tons || 0); near(sum(x => x.change?.area), total.change?.area || 0); } }
});
test('la división 09 y 09A: octubre, el optimista y el plan quedan una vez, y diciembre en los dos lotes', () => {
  const s = state(), rows = ['801|09', '801|09A'].map(i => s.rows.get(i)), o = compare(rows), c = compare(rows, {ref: 'dic'}); near(o.est.tons, 630); near(o.est.area, 9); assert.equal(o.lots, 1); near(compare(rows, {ref: 'optimista'}).est.tons, 666); near(versus(rows, 'plan').tons, 558); near(c.est.tons, 330 + 120); near(c.est.area, 9); assert.equal(c.lots, 2); near(c.change.tons, 450 - 630); near(c.change.area, 0);
  assert.ok(conciliation(s.program).filter(x => ['801|09', '801|09A'].includes(x.lot.id)).every(x => x.kind === 'division'));
});
test('la curva es la del plan de cosecha por semana, y lo real por fecha de ingreso hasta el corte', () => {
  const s = state(), rows = every(s), c = curve(rows, {start: s.program.start, cut: '2026-12-24'}), last = c.points.at(-1); near(last.cumPlan, 6226.9); near(curve(producers(s), {start: s.program.start, cut: '2026-12-24'}).points.at(-1).cumPlan, 5236.9); assert.equal(c.now, 1); near(c.points[0].cumReal, 153.15); assert.equal(c.points[1].cumReal, null, 'no se dibuja lo que todavía no pasó');
  const week = compareBy(rows, 'semana').find(g => g.key === 7), point = c.points.find(p => p.week === 7); near(point.plan, 558, 'el 09 a 62: ni los 630 de octubre ni los 450 de diciembre'); near(point.plan, versus(week.rows, 'plan').tons); assert.ok(c.points.every(p => !('dic' in p) && !('cumDic' in p)), 'la curva no lleva el reestimado');
  near(curve(rows, {start: s.program.start, cut: '2026-12-24', loose: [{ts: '2026-12-22T10:00', tons: 12}]}).points[0].cumReal, 165.15);
});
test('TCH real: sin área cosechada no hay; con área es provisional hasta confirmar', () => {
  assert.equal(compare(every(state())).real.tch, null); const c = compare([state([dec('area', '801|01', 1.27)]).rows.get('801|01')]); near(c.real.tch.value, 50); assert.equal(c.real.tch.confirmed, false);
});
test('conciliación: un resultado por lote y sumas iguales a cada fuente', () => {
  const s = state(), all = conciliation(s.program), n = {}, sum = f => all.reduce((t, x) => t + (f(x) || 0), 0), at = id => all.find(x => x.lot.id === id); for (const x of all) n[x.kind] = (n[x.kind] || 0) + 1; assert.equal(new Set(all.map(x => x.lot.id)).size, all.length);
  assert.deepEqual(n, {ajuste: 4, area: 1, division: 2, noapta: 2, sincana: 1, sin: 1, montelimar: 1, sinoct: 1}); near(sum(x => x.octubre?.tons), 5710.35); near(sum(x => x.optimista?.tons), 6091.83); near(sum(x => x.dic?.tons), 3458.5); near(sum(x => x.plan?.tons), 6226.9); near(sum(x => x.change), compare(producers(s), {ref: 'dic'}).change.tons); near(sum(x => x.change), -1221.85);
  assert.equal(at('801|02').kind, 'area'); near(at('802|02').change, -240); assert.deepEqual([at('803|05').kind, at('803|05').change, at('803|05').dic], ['sin', null, null], 'diciembre no lo trae'); assert.deepEqual([at('803|10').kind, at('803|10').plan], ['montelimar', null]); assert.deepEqual([at('?|88001').kind, at('?|88001').octubre, at('?|88001').change, at('?|88001').scope], ['sinoct', null, null, 'intercambio']);
});
test('el mapa colorea el avance contra la referencia elegida', () => {
  const s = state(), r = s.rows.get('801|01'); assert.equal(advanceOf(r, 'octubre'), 'a'); assert.equal(advanceOf({...r, tons: 460}, 'octubre'), 'b'); assert.equal(advanceOf({...r, tons: 460}, 'optimista'), 'b'); assert.equal(advanceOf({...r, tons: 460}, 'dic'), 'c', '460 Ton: 77 % de octubre, 72 % del optimista y 92 % de diciembre');
  for (const key of REFERENCES) { const {legend} = paint(producers(s), 'avance', key); assert.equal(legend.reduce((n, x) => n + x.lots, 0), producers(s).length); }
});
/** La finca 801 como si fuera de CASUR, con el lote 09 evaluado sin TCH y el 09A con estimación. */
const norte = () => { const move = b => b.map(h => ({...h, rows: h.rows.map(r => r.some(v => String(v).includes('Finca Prueba Uno')) ? r.map(v => v === '5-Productores' ? '3-Norte' : v) : r)})); return [src('op', move(F.operativo(F.LOTS.map(l => l[2] === 80109 ? [...l.slice(0, 6), '-', ...l.slice(7)] : l)))), src('plan', move(F.plan()))]; };
test('un lote dividido con diciembre a medias: no hereda octubre ni el plan, y su tierra no se cuenta dos veces', () => {
  const m = F.cronologico(), farm = m.producers.find(p => p.code === '801'); farm.zone = '3-Norte'; for (const d of farm.details) d.zona = '3-Norte';
  const s = state([], {sources: norte(), maestro: list(m), tickets: [...F.TICKETS, [5050, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 300]]}), [a, b] = ['801|09', '801|09A'].map(i => s.rows.get(i)); assert.equal(scopeOf(a.lot), 'norte');
  const c = compare([a, b]); near(c.est.area, 9); near(c.est.tons, 630); near(c.est.share, 300 / 630); near(c.real.tons, 300); assert.equal(reference.dic(a.lot), null, 'el 09 sin TCH de diciembre queda sin dato'); near(reference.dic(b.lot).tons, 120); assert.equal(reference.octubre(b.lot), null, 'el 09A no existía en octubre');
  assert.equal(b.lot.unpaired, true); assert.equal(compare([a, b], {ref: 'dic'}).change, null, 'con uno solo de los dos no hay variación'); assert.equal(versus([a, b], 'dic').share, null, 'a un par inseparable no le puede faltar una estimación'); assert.equal(versus([b], 'dic').share, null, 'el lote nuevo solo no se compara'); assert.deepEqual(choices([a, b]), ['octubre', 'optimista'], 'y en la zona 3 diciembre no se ofrece');
});
test('una finca que diciembre dejó sin producción pesa igual en su fila que en el total', () => {
  const s = state(), c = compare(['802|02', '802|03'].map(i => s.rows.get(i)), {ref: 'dic'}); assert.equal(c.est.tons, null); near(c.change.tons, -420); near(c.change.share, -1); near(c.change.area, -10);
});
test('cargas mezcladas y división sin distinguir van en un renglón conjunto, en la tabla y en el mapa', () => {
  const mix = dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true}), s = state([mix], {tickets: [...F.TICKETS, [5050, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 300]]}), rows = producers(s), g = compareUnits(rows);
  for (const ref of REFERENCES) assert.deepEqual(compareUnits(rows, undefined, undefined, {ref}).map(x => [x.key, x.name, x.real.tons]), g.map(x => [x.key, x.name, x.real.tons]), 'los renglones y la caña son los mismos con ' + ref);
  const block = g.find(x => x.name === 'Bloque Mezcla'), pair = g.find(x => x.name === 'Lotes 09 y 09A'); assert.equal(block.rows.length, 2); near(block.real.tons, 97.15); near(pair.real.tons, 300); near(block.est.tons, 2000); near(pair.est.tons, 630); near(g.reduce((n, x) => n + (x.real.tons || 0), 0), compare(rows).real.tons);
  const half = compareUnits(rows.filter(r => r.id !== '801|02')).find(x => x.part); assert.equal(half.real.tons, null); assert.equal(half.name, 'Parte de Mezcla');
  for (const key of REFERENCES) { const {keyOf, legend} = paint(rows, 'avance', key), share = versus(pair.rows, key).share, want = share < .5 ? 'a' : share < .9 ? 'b' : 'c'; assert.equal(keyOf(s.rows.get('801|09')), want); assert.equal(keyOf(s.rows.get('801|09A')), want); assert.equal(legend.reduce((n, x) => n + x.lots, 0), rows.length); }
  assert.equal(advanceOf(s.rows.get('801|01'), 'octubre'), 'conj', 'sin el resto del bloque no hay porcentaje'); assert.equal(advanceOf(s.rows.get('801|01'), 'dic'), 'conj');
});
test('mapa: la variación de diciembre se mide contra octubre, y los dos lotes de una división comparten la suya', () => {
  const s = state(), rows = every(s), of = id => changeOf(s.rows.get(id), rows); for (const id of ['801|09', '801|09A']) assert.equal(of(id), 'v0', '450 contra 630 Ton: baja 29 %');
  assert.equal(of('801|01'), 'v1', '500 contra 600: baja 17 %'); assert.equal(of('803|02A'), 'v3', '720 contra 660'); assert.equal(of('802|02'), 'v4', 'no apta'); assert.equal(of('803|05'), 'nr', 'diciembre no lo trae'); assert.equal(of('?|88001'), 'nr', 'el intercambio no tiene con qué compararse');
});
test('en un bloque completo, el TCH del informe es el del bloque: sin todas las áreas no hay', () => {
  const s = state([dec('area', '801|01', 1.27)]), rows = ['801|01', '801|02'].map(i => s.rows.get(i)); near(compare(rows).real.tch.value, 50); assert.equal(compare(rows, {block: blockStatus(rows)}).real.tch, null);
});
test('sin diciembre, la conciliación no dice que un lote cambió ni que conserva otra fuente', () => {
  const all = conciliation(state([], {sources: [plan]}).program), of = k => all.filter(x => x.kind === k).map(x => x.lot.id); assert.deepEqual([...new Set(all.map(x => x.kind))].sort(), ['montelimar', 'sin', 'sinoct', 'sinplan']); assert.deepEqual([of('sinplan'), of('montelimar'), of('sinoct')], [['802|04'], ['803|10'], ['?|88001']]); assert.ok(all.every(x => x.dic === null && x.change === null));
});
test('la caña de lotes No apta cuenta contra octubre; contra diciembre va aparte, porque ahí no tienen estimado', () => {
  const s = state([], {tickets: [...F.TICKETS, [5060, '2026-12-23', '09:00', '802', '02', 'JCPRU05', 120], [5061, '2026-12-23', '10:00', '802', '04', 'JCPRU06', 30]]}), rows = producers(s), c = compare(rows), d = compare(rows, {ref: 'dic'});
  for (const x of [c, d]) near(x.real.tons, 303.15); near(c.est.share, 303.15 / 5710.35); assert.equal(c.est.out, 0); assert.deepEqual(c.unfit, []); near(d.est.share, 153.15 / 3458.5); near(d.est.out, 150); assert.deepEqual(d.unfit.map(x => [x.label, x.lots, x.tons]), [['No apta', 1, 120], ['Sin caña', 1, 30]]);
  const loose = compare(rows, {loose: 12}); near(loose.real.tons, 315.15); near(loose.est.share, 303.15 / 5710.35, 'un boleto sin lote se ve en lo recibido y no mejora el avance');
  for (const by of ['finca', 'semana', 'zona']) near(compareBy(rows, by, {ref: 'dic'}).flatMap(g => g.unfit).reduce((n, x) => n + x.tons, 0), 150);
  const one = against([s.rows.get('802|02')], 'dic'); assert.equal(one.share, null, 'un lote sin producción en diciembre no tiene porcentaje propio'); assert.equal(one.out, 120); near(against([s.rows.get('802|02')], 'octubre').share, .5); assert.deepEqual(unfit([s.rows.get('801|01')]), []);
});
test('una parte de un bloque mezclado no se atribuye al avance de la selección', () => {
  const s = state([dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true})]), v = against(['801|01', '803|02A'].map(i => s.rows.get(i)), 'octubre'); near(v.share, 56 / 660); near(v.real, 56); near(v.tons, 600 + 660);
});
test('octubre es el único que se llama oficial, haya o no un plan; el plan nunca se presenta como estimado', () => {
  assert.deepEqual([NAMES.octubre.plan, NAMES.octubre.short, NAMES.octubre.tag], ['Estimado oficial', 'Oficial', '']); assert.deepEqual([NAMES.optimista.plan, NAMES.optimista.pick, NAMES.optimista.tag], ['Estimado optimista', 'Optimista', 'No oficial']); assert.deepEqual([DIC.plan, DIC.short, DIC.pick, DIC.tag], ['Reestimado Dic.', 'Reest. Dic.', 'Reestimado Dic.', 'No oficial']);
  for (const k of ['optimista', 'dic', 'plan']) assert.doesNotMatch([NAMES[k].plan, NAMES[k].short, NAMES[k].low, NAMES[k].pick].join(), /oficial/i, k); assert.equal(NAMES.plan.plan, 'Plan de cosecha'); assert.equal(NAMES.plan.pick, undefined, 'el plan no se elige como referencia'); assert.deepEqual(REFERENCES, ['octubre', 'optimista', 'dic']);
  const view = buildMaestroView(F.cronologico()), P = buildProgram({base: maestroSources(view), maestro, zafra}); for (const p of [P, state().program]) { assert.doesNotMatch(planNote(p), /oficial/i); near(sumReference([...p.lots.values()], OFFICIAL).tons, 5710.35); }
});
test('diciembre sin día en el archivo se dice solo con su mes', () => { assert.equal(dayOrMonth('2026-12'), 'Diciembre 2026'); assert.equal(dayOrMonth('2026-12-21'), '21-Dic-2026'); });
test('la programación para productores usa el plan de cosecha; el reestimado reemplaza las cifras solo si se elige', () => {
  // El 803|10 lo cosecha Montelimar: no está en el plan y trae sus 400 t de la otra hoja. Va aparte en el informe y no suma: el total es el del plan.
  const all = producers(state()), rows = all, o = {title: 'Productores', zafra, at: '2026-12-26T12:00:00Z'}, off = programModel(rows, o), dic = programModel(rows, {...o, withDic: true}), find = (m, id) => m.lots.find(x => x.id === id);
  assert.equal(off.base, 'plan'); near(off.total.tons, 5236.9); near(find(off, '801|01').tons, 650); near(find(off, '802|02').tons, 252); assert.equal(find(off, '801|09A'), undefined, 'el lote nuevo no está en el plan de cosecha');
  assert.equal(dic.base, 'dic'); near(dic.total.tons, 3458.5); near(find(dic, '801|01').tons, 500); assert.equal(find(dic, '802|02').tons, null, 'no apta: sin toneladas'); assert.equal(find(dic, '801|09A').week, 7, 'el lote separado sigue la semana del que salió'); assert.equal(find(off, '803|10'), undefined); assert.deepEqual([off.other, dic.other], [{lots: 1, area: 5, tons: 400}, {lots: 1, area: 5, tons: 400}]); assert.equal(off.lots.length, 9); near(off.total.area, 82.91);
  const alone = programModel(all.filter(r => r.id === '803|10'), o); near(find(alone, '803|10').tons, 400, 'pedido solo, se lista'); assert.equal(alone.other, null);
});
test('las entregas anteriores al inicio se cuentan siempre y se pueden dejar afuera sin perderlas', () => {
  const args = {sources: [op, plan], maestro, zafra, decisions: [dec('area', '801|01', 1.27), dec('estado', '801|01', 'final')], loads: state().active}, all = compute(args), late = compute({...args, since: '2026-12-21'}), tons = s => compare(every(s)).real.tons;
  assert.deepEqual([all.before.tickets, all.before.tons, all.before.from], [2, 35, '2026-12-20']); assert.deepEqual(late.before, all.before); near(tons(all), 153.15); near(tons(late), 118.15); assert.equal(late.tickets.size, all.tickets.size, 'ningún boleto se borra');
  const a = all.rows.get('801|01'), b = late.rows.get('801|01'); assert.equal(a.state, b.state, 'el estado se decide con todas'); near(a.tch.value, 50); assert.equal(b.tch, null, 'con entregas afuera no hay TCH real'); assert.match(b.tchWhy, /filtro de fechas/); assert.equal(compare([b]).real.tch, null);
});
test('el filtro de entregas no cambia estados, pendientes ni cierres', () => {
  const tickets = [...F.TICKETS, [5070, '2026-12-19', '09:00', '803', '77', 'JCPRU07', 9], [5071, '2026-12-20', '10:00', '803', '01', 'JCPRU08', 25]], final = dec('estado', '803|01', 'final'), loads = state([], {tickets}).active, run = since => compute({sources: [op, plan], maestro, zafra, decisions: [final], loads, since}), all = run(null), late = run('2026-12-21');
  for (const [id, r] of all.rows) assert.equal(late.rows.get(id).state, r.state, id); assert.equal(late.rows.get('803|02A').suggestion.reason, all.rows.get('803|02A').suggestion.reason);
  const one = s => compare([s.rows.get('803|01')]); near(one(all).est.pending, 0); near(one(late).est.pending, 0); assert.equal(one(all).closed.lots, 1); assert.equal(one(late).closed.lots, 0, 'con entregas afuera no se mide un cierre');
});
test('la programación dice cuánto dejó afuera por decisión, para que cuadre con el plan', () => {
  const s = state([dec('aptitud', '802|02', 'excluir')]), m = programModel(producers(s), {title: 'Productores', zafra, at: '2026-12-26T12:00:00Z'}); assert.deepEqual(m.left, {lots: 1, tons: 252}); near(m.total.tons + m.left.tons, 5236.9);
});
