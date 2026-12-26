import test from 'node:test';
import assert from 'node:assert/strict';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute, versus, blockStatus} from '../modules/cosecha/js/metrics.js';
import {compare, compareBy, compareUnits, curve, conciliation, against, unfit, nameReference, onlyOfficial, onlyDecember, NAME, DIC} from '../modules/cosecha/js/compare.js';
import {paint, advanceOf, changeOf} from '../modules/cosecha/js/map-layers.js';
import {resolveLot, reference, scopeOf} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import {dayOrMonth} from '../core/harvest/format.js';
import {maestroSources} from '../core/harvest/maestro-source.js';
import {buildProgram} from '../core/harvest/program.js';
import {programModel} from '../modules/cosecha/js/program-report.js';
import {model, fileName, workbook} from '../modules/cosecha/js/reports.js';
import * as F from './cosecha-sinteticos.mjs';

const list = c => maestroReader(buildMaestroView(c)).list(), maestro = list(F.cronologico()), zafra = '26/27', near = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} ≠ ${b}`);
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, op = src('op', F.operativo()), plan = src('plan', F.plan());
const dec = (type, target, value, data = null) => ({id: type + target, type, target, value, data, at: '2026-12-25T12:00:00Z', device: 'P'});
const state = (decisions = [], {sources = [op, plan], tickets = F.TICKETS, maestro: base = maestro} = {}) => { const empty = compute({sources, loads: [], decisions, maestro: base, zafra}); if (!tickets) return empty; const review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return compute({sources, decisions, maestro: base, zafra, loads: [makeLoad({id: 'a', review, zafra, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]}); };
const casur = s => [...s.rows.values()].filter(r => scopeOf(r.lot) !== 'montelimar'), producers = s => casur(s).filter(r => scopeOf(r.lot) === 'productores');

test('plan oficial y diciembre se miden a la vez: ninguno sustituye al otro y la caña real es una sola', () => {
  const rows = casur(state()), c = compare(rows); near(c.plan.tons, 6226.9); near(c.dic.tons, 3458.5 + 990); near(c.real.tons, 153.15);
  near(c.plan.share, 153.15 / 6226.9); near(c.dic.share, 153.15 / 4448.5); assert.equal(c.kept, 1);
  // El 803|05 está en el plan y diciembre no lo trae: se informa aparte y no cuenta como una baja de 720 t.
  near(c.change.tons, 4448.5 - (6226.9 - 720)); assert.deepEqual(c.still, {lots: 1, tons: 720});
});
test('fuera de productores se conserva el plan donde no hay reajuste; un productor sin diciembre no lo hereda', () => {
  const s = state(), by = Object.fromEntries(compareBy(casur(s), 'zona').map(g => [g.key, g])); near(by.intercambio.dic.tons, 990); near(by.intercambio.change.tons, 0); near(by.productores.dic.tons, 3458.5);
  assert.equal(reference.ajuste(s.program.lots.get('803|05')), null); assert.equal(s.program.lots.get('803|05').keepsPlan, false);
});
test('sin ningún diciembre no se presenta el plan como si fuera diciembre', () => {
  const c = compare(casur(state([], {sources: [plan]}))); assert.equal(c.dic.tons, null); assert.equal(c.change, null); assert.equal(c.kept, 0); near(c.plan.tons, 6226.9);
});
test('un lote que diciembre dejó sin producción no recupera el plan en la columna Diciembre', () => {
  const s = state(); for (const id of ['802|02', '802|03', '802|04']) { const l = s.program.lots.get(id); assert.equal(l.withheld, true, id); assert.equal(l.keepsPlan, false, id); assert.equal(reference.ajuste(l), null, id); }
});
test('cada desglose suma el total del ámbito, lotes incluidos', () => {
  const rows = casur(state()), total = compare(rows);
  for (const by of ['finca', 'zona', 'semana', 'frente', 'corte', 'condicion']) { const g = compareBy(rows, by), sum = f => g.reduce((n, x) => n + (f(x) || 0), 0); assert.equal(sum(x => x.lots), total.lots, by); near(sum(x => x.plan.tons), total.plan.tons); near(sum(x => x.dic.tons), total.dic.tons); near(sum(x => x.real.tons), total.real.tons); near(sum(x => x.change?.tons), total.change.tons); near(sum(x => x.still.tons), total.still.tons); }
});
test('la división 09 y 09A: el plan queda una vez y diciembre en los dos lotes', () => {
  const s = state(), rows = ['801|09', '801|09A'].map(i => s.rows.get(i)), c = compare(rows); near(c.plan.tons, 558); near(c.dic.tons, 330 + 120); near(c.dic.area, 9); assert.equal(c.lots, 2);
  assert.ok(conciliation(s.program).filter(x => ['801|09', '801|09A'].includes(x.lot.id)).every(x => x.kind === 'division'));
});
test('la curva reparte plan y diciembre por semana, y lo real por fecha de ingreso hasta el corte', () => {
  const s = state(), rows = casur(s), c = curve(rows, {start: s.program.start, cut: '2026-12-24'}), last = c.points.at(-1); near(last.cumPlan, 6226.9); near(last.cumDic, 4448.5); assert.equal(c.now, 1); near(c.points[0].cumReal, 153.15); assert.equal(c.points[1].cumReal, null, 'no se dibuja lo que todavía no pasó');
  const week = compareBy(rows, 'semana').find(g => g.key === 7), point = c.points.find(p => p.week === 7); near(point.dic, week.dic.tons); near(point.dic, 450);
  near(curve(rows, {start: s.program.start, cut: '2026-12-24', loose: [{ts: '2026-12-22T10:00', tons: 12}]}).points[0].cumReal, 165.15);
});
test('TCH real: sin área cosechada no hay; con área es provisional hasta confirmar', () => {
  assert.equal(compare(casur(state())).real.tch, null); const c = compare([state([dec('area', '801|01', 1.27)]).rows.get('801|01')]); near(c.real.tch.value, 50); assert.equal(c.real.tch.confirmed, false);
});
test('conciliación: un resultado por lote y sumas iguales a las dos referencias', () => {
  const s = state(), all = conciliation(s.program), n = {}; for (const x of all) n[x.kind] = (n[x.kind] || 0) + 1; assert.equal(new Set(all.map(x => x.lot.id)).size, all.length);
  assert.deepEqual(n, {ajuste: 4, area: 1, division: 2, noapta: 2, sincana: 1, plan: 1, sin: 1}); near(all.reduce((t, x) => t + (x.plan?.tons || 0), 0), 6226.9); near(all.reduce((t, x) => t + (x.dic?.tons || 0), 0), 4448.5); near(all.reduce((t, x) => t + (x.change || 0), 0), compare(casur(s)).change.tons); assert.equal(all.find(x => x.kind === 'plan').change, 0); assert.equal(all.find(x => x.kind === 'sin').change, null);
  assert.equal(all.find(x => x.lot.id === '801|02').kind, 'area'); near(all.find(x => x.lot.id === '802|02').change, -252);
});
test('el mapa colorea el avance contra la referencia elegida', () => {
  const s = state(), r = s.rows.get('801|01'); assert.equal(advanceOf(r, 'oficial'), 'a'); assert.equal(advanceOf({...r, tons: 460}, 'oficial'), 'b'); assert.equal(advanceOf({...r, tons: 460}, 'ajuste'), 'c', '460 t: 71 % del plan y 92 % de diciembre');
  for (const key of ['oficial', 'ajuste']) { const {legend} = paint(producers(s), 'avance', key); assert.equal(legend.reduce((n, x) => n + x.lots, 0), producers(s).length); }
});
/** La finca 801 como si fuera de CASUR, con el lote 09 evaluado sin TCH y el 09A con estimación. */
const norte = () => { const move = b => b.map(h => ({...h, rows: h.rows.map(r => r.some(v => String(v).includes('Finca Prueba Uno')) ? r.map(v => v === '5-Productores' ? '3-Norte' : v) : r)})); return [src('op', move(F.operativo(F.LOTS.map(l => l[2] === 80109 ? [...l.slice(0, 6), '-', ...l.slice(7)] : l)))), src('plan', move(F.plan()))]; };
test('división fuera de productores: si el original conserva el plan, su tierra no se cuenta otra vez con el lote nuevo', () => {
  const m = F.cronologico(), farm = m.producers.find(p => p.code === '801'); farm.zone = '3-Norte'; for (const d of farm.details) d.zona = '3-Norte';
  const s = state([], {sources: norte(), maestro: list(m), tickets: [...F.TICKETS, [5050, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 300]]}), [a, b] = ['801|09', '801|09A'].map(i => s.rows.get(i)); assert.equal(scopeOf(a.lot), 'norte'); assert.equal(a.lot.keepsPlan, true); assert.equal(b.lot.covered, true);
  const c = compare([a, b]); near(c.dic.area, 9); near(c.dic.tons, 558); near(c.change.tons, 0); near(c.dic.share, 300 / 558); near(c.real.tons, 300); assert.equal(versus([b], 'ajuste').share, null, 'el lote nuevo solo no se compara');
});
test('una finca que diciembre dejó sin producción pesa igual en su fila que en el total', () => {
  const s = state(), c = compare(['802|02', '802|03'].map(i => s.rows.get(i))); assert.equal(c.dic.tons, null); near(c.change.tons, -440); near(c.change.share, -1);
});
test('cargas mezcladas y división sin distinguir van en un renglón conjunto, en la tabla y en el mapa', () => {
  const mix = dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true}), s = state([mix], {tickets: [...F.TICKETS, [5050, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 300]]}), rows = producers(s), g = compareUnits(rows);
  const block = g.find(x => x.name === 'Bloque Mezcla'), pair = g.find(x => x.name === 'Lotes 09 y 09A'); assert.equal(block.rows.length, 2); near(block.real.tons, 97.15); near(pair.real.tons, 300); near(g.reduce((n, x) => n + (x.real.tons || 0), 0), compare(rows).real.tons);
  const half = compareUnits(rows.filter(r => r.id !== '801|02')).find(x => x.part); assert.equal(half.real.tons, null); assert.equal(half.name, 'Parte de Mezcla');
  for (const key of ['oficial', 'ajuste']) { const {keyOf, legend} = paint(rows, 'avance', key), share = versus(pair.rows, key).share, want = share < .5 ? 'a' : share < .9 ? 'b' : 'c'; assert.equal(keyOf(s.rows.get('801|09')), want); assert.equal(keyOf(s.rows.get('801|09A')), want); assert.equal(legend.reduce((n, x) => n + x.lots, 0), rows.length); }
  assert.equal(advanceOf(s.rows.get('801|01'), 'ajuste'), 'conj', 'sin el resto del bloque no hay porcentaje'); for (const id of ['801|09', '801|09A']) assert.equal(changeOf(s.rows.get(id), rows), 'v1', '450 contra 558 t: baja 19 %');
});
test('en un bloque completo, el TCH del informe es el del bloque: sin todas las áreas no hay', () => {
  const s = state([dec('area', '801|01', 1.27)]), rows = ['801|01', '801|02'].map(i => s.rows.get(i)); near(compare(rows).real.tch.value, 50); assert.equal(compare(rows, {block: blockStatus(rows)}).real.tch, null);
});
test('sin diciembre, la conciliación no dice que un lote conserva el plan', () => {
  assert.deepEqual([...new Set(conciliation(state([], {sources: [plan]}).program).map(x => x.kind))], ['sin']);
});
test('el cumplimiento usa toda la caña recibida; la de lotes No apta cuenta y además se muestra aparte', () => {
  const s = state([], {tickets: [...F.TICKETS, [5060, '2026-12-23', '09:00', '802', '02', 'JCPRU05', 120], [5061, '2026-12-23', '10:00', '802', '04', 'JCPRU06', 30]]}), rows = casur(s), c = compare(rows);
  near(c.real.tons, 303.15); near(c.plan.share, 303.15 / 6226.9); near(c.dic.share, 303.15 / 4448.5); assert.deepEqual(c.unfit.map(x => [x.label, x.lots, x.tons]), [['No apta', 1, 120], ['Sin caña', 1, 30]]);
  const loose = compare(rows, {loose: 12}); near(loose.real.tons, 315.15); near(loose.dic.share, 315.15 / 4448.5); near(loose.plan.share, 315.15 / 6226.9);
  for (const by of ['finca', 'semana', 'zona']) near(compareBy(rows, by).flatMap(g => g.unfit).reduce((n, x) => n + x.tons, 0), 150);
  const one = against([s.rows.get('802|02')], 'ajuste'); assert.equal(one.share, null, 'un lote sin producción en diciembre no tiene porcentaje propio'); assert.deepEqual(unfit([s.rows.get('801|01')]), []);
});
test('una parte de un bloque mezclado no se atribuye al avance de la selección', () => {
  const s = state([dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true})]), v = against(['801|01', '803|02A'].map(i => s.rows.get(i)), 'oficial'); near(v.share, 56 / 684); near(v.real, 56); near(v.tons, 650 + 684);
});
test('octubre nunca se llama plan oficial', () => {
  const view = buildMaestroView(F.cronologico()), P = buildProgram({base: maestroSources(view), maestro, zafra}); nameReference(P); assert.deepEqual({...NAME}, {plan: 'Octubre', short: 'Oct.', low: 'octubre', official: false});
  nameReference(state().program); assert.deepEqual({...NAME}, {plan: 'Oficial', short: 'Oficial', low: 'oficial', official: true}); assert.deepEqual({...DIC}, {plan: 'Reestimado Dic.', short: 'Reest. Dic.', low: 'reest. dic.', tag: 'No oficial'});
});
test('diciembre sin día en el archivo se dice solo con su mes', () => { assert.equal(dayOrMonth('2026-12'), 'Diciembre 2026'); assert.equal(dayOrMonth('2026-12-21'), '21-Dic-2026'); });
test('los reportes salen con el oficial; el reestimado de diciembre solo si se pide, y dicho en el nombre del archivo', () => {
  const rows = producers(state()), at = '2026-12-26T12:00:00Z', off = model(rows, {title: 'Productores', zafra, at, withDic: false}), both = model(rows, {title: 'Productores', zafra, at});
  assert.deepEqual([off.dic.tons, off.cmp.dic.tons, off.cmp.change, off.cmp.unfit.length, off.hasDic], [null, null, null, 0, true]); near(off.official.tons, 5236.9); near(off.cmp.real.tons, both.cmp.real.tons); near(both.dic.tons, 3458.5);
  assert.doesNotMatch(fileName(off, 'Informe'), /reestimado/); assert.match(fileName(both, 'Informe'), /_con_reestimado_/); assert.equal(onlyOfficial(both.cmp).plan.tons, both.cmp.plan.tons);
  const sheets = m => { const X = {utils: {book_new: () => ({}), encode_cell: ({r, c}) => r + ':' + c, encode_range: () => 'A1', aoa_to_sheet: a => { a.forEach((r, i) => r.forEach((v, j) => { said.push(v); a[i + ':' + j] = {v}; })); return a; }, book_append_sheet: (_, __, n) => names.push(n)}, write: () => null}, said = [], names = []; workbook(m, X, {program: state().program}); return {names, text: said.join(' | ')}; };
  const a = sheets(off), b = sheets(both); assert.ok(!a.names.includes('Conciliación') && b.names.includes('Conciliación')); assert.doesNotMatch(a.text, /reest|diciembre|no apta/i); assert.match(b.text, /Reestimado Dic\. \(no oficial\) t/);
});
test('la programación para productores usa el plan oficial; el reestimado reemplaza las cifras solo si se elige', () => {
  const rows = producers(state()), o = {title: 'Productores', zafra, at: '2026-12-26T12:00:00Z'}, off = programModel(rows, o), dic = programModel(rows, {...o, withDic: true}), find = (m, id) => m.lots.find(x => x.id === id);
  assert.equal(off.base, 'oficial'); near(off.total.tons, 5236.9); near(find(off, '801|01').tons, 650); near(find(off, '802|02').tons, 252); assert.equal(find(off, '801|09A'), undefined, 'el lote nuevo no está en el plan oficial');
  assert.equal(dic.base, 'dic'); near(dic.total.tons, 3458.5); near(find(dic, '801|01').tons, 500); assert.equal(find(dic, '802|02').tons, null, 'no apta: sin toneladas'); assert.equal(find(dic, '801|09A').week, 7, 'el lote separado sigue la semana del que salió');
});
test('las entregas anteriores al inicio se cuentan siempre y se pueden dejar afuera sin perderlas', () => {
  const args = {sources: [op, plan], maestro, zafra, decisions: [dec('area', '801|01', 1.27), dec('estado', '801|01', 'final')], loads: state().active}, all = compute(args), late = compute({...args, since: '2026-12-21'}), tons = s => compare(casur(s)).real.tons;
  assert.deepEqual([all.before.tickets, all.before.tons, all.before.from], [2, 35, '2026-12-20']); assert.deepEqual(late.before, all.before); near(tons(all), 153.15); near(tons(late), 118.15); assert.equal(late.tickets.size, all.tickets.size, 'ningún boleto se borra');
  const a = all.rows.get('801|01'), b = late.rows.get('801|01'); assert.equal(a.state, b.state, 'el estado se decide con todas'); near(a.tch.value, 50); assert.equal(b.tch, null, 'con entregas afuera no hay TCH real'); assert.match(b.tchWhy, /filtro de fechas/); assert.equal(compare([b]).real.tch, null);
});
test('un reporte solo oficial no cuenta ni nombra el lote que existe nada más en el reestimado', () => {
  const s = state([], {tickets: [...F.TICKETS, [5050, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 300]]}), farm = producers(s).filter(r => r.lot.farm === '801'), fresh = s.rows.get('801|09A'), hide = r => onlyDecember(r); assert.equal(onlyDecember(fresh), true); assert.equal(onlyDecember(s.rows.get('801|09')), false);
  const off = compareUnits(farm, () => false, hide), both = compareUnits(farm); assert.deepEqual(off.map(u => u.name), ['Lote 01', 'Lote 02', 'Lote 09']); assert.ok(both.some(u => u.name === 'Lotes 09 y 09A')); near(off.find(u => u.name === 'Lote 09').plan.share, 300 / 558);
  assert.equal(onlyOfficial(compare(farm)).lots, 3); assert.equal(compare(farm).lots, 4);
  const m = model(farm, {title: 'Finca', zafra, at: '2026-12-26T12:00:00Z', withDic: false}); assert.deepEqual(m.detail.map(x => x.name).sort(), ['Lote 01', 'Lote 02', 'Lote 09']); const sheets = {}; let last; const X = {utils: {book_new: () => ({}), encode_cell: ({r, c}) => r + ':' + c, encode_range: () => 'A1', aoa_to_sheet: a => { last = a.map(r => [...r]); return Object.assign([], Object.fromEntries(a.flatMap((r, i) => r.map((v, j) => [i + ':' + j, {v}])))); }, book_append_sheet: (_, __, n) => { sheets[n] = last; }}, write: () => null};
  workbook(m, X, {}); assert.deepEqual(sheets.Lotes.slice(1).map(r => r[2]), ['01', '02', '09']); assert.equal(sheets.Productores[1][1], 3); assert.doesNotMatch(JSON.stringify(sheets), /09A|división/);
});
test('el filtro de entregas no cambia estados, pendientes ni cierres', () => {
  const tickets = [...F.TICKETS, [5070, '2026-12-19', '09:00', '803', '77', 'JCPRU07', 9], [5071, '2026-12-20', '10:00', '803', '01', 'JCPRU08', 25]], final = dec('estado', '803|01', 'final'), loads = state([], {tickets}).active, run = since => compute({sources: [op, plan], maestro, zafra, decisions: [final], loads, since}), all = run(null), late = run('2026-12-21');
  for (const [id, r] of all.rows) assert.equal(late.rows.get(id).state, r.state, id); assert.equal(late.rows.get('803|02A').suggestion.reason, all.rows.get('803|02A').suggestion.reason);
  const one = s => compare([s.rows.get('803|01')]); near(one(all).plan.pending, 0); near(one(late).plan.pending, 0); assert.equal(one(all).closed.lots, 1); assert.equal(one(late).closed.lots, 0, 'con entregas afuera no se mide un cierre');
});
test('la programación dice cuánto dejó afuera por decisión, para que cuadre con el plan', () => {
  const s = state([dec('aptitud', '802|02', 'excluir')]), m = programModel(producers(s), {title: 'Productores', zafra, at: '2026-12-26T12:00:00Z'}); assert.deepEqual(m.left, {lots: 1, tons: 252}); near(m.total.tons + m.left.tons, 5236.9);
});
