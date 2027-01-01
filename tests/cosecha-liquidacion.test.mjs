/* Liquidación Montelimar (settlement.js): lotes propios que cosecha y muele Montelimar. Su resultado llega en un archivo, no por la báscula. Datos inventados; los
   códigos, las fechas y las formas repiten las del archivo de trabajo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {recognize, readSettlement} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute, cutIssue} from '../modules/cosecha/js/metrics.js';
import {results, comparative, season, entries, byFarm, madeWord, dateWord} from '../modules/cosecha/js/results.js';
import {projection} from '../modules/cosecha/js/projection.js';
import {curve, onlyDecember} from '../modules/cosecha/js/compare.js';
import {weighing} from '../modules/cosecha/js/weighing.js';
import {reviewSettlement, makeSettlement, lotIdOf, orphansOf, settle, EQUIV, ORIGIN} from '../modules/cosecha/js/settlement.js';
import {timeline, story, matcher} from '../modules/cosecha/js/evolution.js';
import {valid} from '../core/harvest/valid.js';
import {resolveLot, inAmbito, scopeOf, offPlan as outOfPlan} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import * as F from './cosecha-sinteticos.mjs';

const zafra = '26/27', near = (a, b, m = '', e = 0.006) => assert.ok(a !== null && a !== undefined && Math.abs(a - b) < e, `${m} ${a} ≠ ${b}`), sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
// La finca 758 tiene, como la real, lotes con letra que Montelimar escribe solo con números.
const LOTS = [['01', 12.5, 80], ['02', 4.7, 90], ['15', 12, 60], ['15A', .85, 35], ['23', 4, 85], ['23A', 5.5, 80], ['33', 16.9, 75], ['33A', 6.2, 60], ['47', 2, 70], ['13', 15, 65], ['40', 18.8, 75]];
const crono = (() => { const c = structuredClone(F.cronologico()), base = c.producers[0].details[0]; c.producers.push({code: '758', name: 'Finca Prueba Montelimar', zone: '3-Norte', details: LOTS.map(([lot, area, tch]) => { const d = structuredClone(base), s = JSON.stringify(d).replaceAll('80101', '758' + lot); const x = JSON.parse(s); Object.assign(x, {code: '758', suerte: lot, codLote: '758' + lot, name: 'Finca Prueba Montelimar', zona: '3-Norte', tenencia: 'Propio', area, millingArea: area, inventoryArea: area}); for (const k of ['tchEst2627', 'tch', 'forecastTch']) if (k in x) x[k] = tch; if (x.forecast) x.forecast = {...x.forecast, tch}; return x; })}); return c; })();
const maestro = maestroReader(buildMaestroView(crono)).list(), at = i => new Date(Date.UTC(2027, 0, 2, 12, 0, i)).toISOString();
const H = ['Zona origen reporte', 'CF', 'Finca', 'COD', 'Campo', 'Variedad', 'HA', 'HA real', 'TCH real', 'TM real', 'Edad real', 'KATM real', 'CORE real', 'Semana', 'Estado', 'Tipo corte', 'Corte', 'Fecha corte'], serial = d => Date.parse(d + 'T00:00:00Z') / 864e5 + 25569;
const line = ([cod, area, tons, day, o = {}]) => [7, +cod.slice(0, 3), 'Finca Prueba Montelimar', cod, cod + '-0', 'CP PRUEBA', area, area, o.tch ?? Math.round(tons / area * 100) / 100, tons, 11.8, o.katm ?? 101.5, 122.4, 4, o.status ?? 'Terminado', 'Mecanizada', 'Verde', serial(day)];
const ROWS = [['758001', 12.5, 750, '2026-12-23'], ['758002', 4.7, 240, '2026-12-28'], ['758150', .85, 30, '2026-12-18'], ['758230', 5.5, 264, '2026-12-20'], ['758330', 6.2, 223, '2026-12-31'], ['758047', 2.05, 38.5, '2026-12-27']];
const book = (rows = ROWS, head = H) => [{name: 'Liquidacion', rows: [head, ...rows.map(line), [], ['Fuente: archivo inventado.']]}, {name: 'Conciliacion', rows: [['Código Montelimar', 'Lote CASUR propuesto', 'Área real', 'Ton real'], ['758001', '75801', 12.5, 750], ['TOTAL', null, 1, 1]]}];
const program = {id: 'mont', zafra, fileName: 'plan', loadedAt: at(0), device: 'P', start: null, parts: {montelimar: LOTS.map(([lot, area, tch], i) => ({code: '758' + lot, name: 'Finca Prueba Montelimar', zone: '3-Norte', area, tons: area * tch, day: lot === '33A' || lot === '47' ? '2027-02-02' : lot === '40' ? '2027-02-13' : lot === '13' ? '2027-03-09' : '2026-12-' + (17 + i)}))}};
const g = recognize(F.plan()), plan = {id: 'plan', zafra, fileName: 'p', loadedAt: at(0), device: 'P', start: g.start, parts: g.parts};
// El archivo del plan trae una hoja Montelimar con el 803|10: acá se usan las dos listas juntas.
program.parts.montelimar.push(...g.parts.montelimar); delete plan.parts.montelimar;
const loads = (() => { const e = compute({sources: [plan, program], loads: [], decisions: [], maestro, zafra}), review = reviewFile(recognize(F.bascula()).tickets, {current: e.tickets, zafra, resolve: (f, l) => resolveLot(e.program, f, l)}); return [makeLoad({id: 'b1', review, zafra, fileName: 'b', sha256: 'b', loadedAt: at(1), device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]; })();
const calc = (paid = [], decisions = [], own = loads) => compute({sources: [plan, program, ...paid], loads: own, decisions, maestro, zafra});
const check = (rows, s = calc(), alias = {}) => reviewSettlement(readSettlement(book(rows)[0].rows), {program: s.program, current: s.settled, rowOf: id => s.rows.get(id), zafra, alias});
let n = 1; const record = (rows, s, alias) => { n++; return makeSettlement({id: 'liq' + n, zafra, fileName: 'l' + n, sha256: 'h' + n, loadedAt: at(n), device: 'P', rows: check(rows, s, alias).rows}); };
const R = (s, f = r => r.lot.farm === '758') => results([...s.rows.values()].filter(f), {hide: onlyDecember}), dec = (type, target, value, data = null) => ({id: 'd' + ++n, type, target, value, data, at: at(n), device: 'P', zafra});

test('el archivo se reconoce por sus encabezados y guarda todo lo que trae, también lo que hoy no se usa', () => {
  const x = recognize(book()); assert.equal(x.kind, 'liquidacion'); assert.equal(x.rows.length, 6, 'ni el pie ni la hoja de conciliación son lotes'); const r = x.rows[0];
  assert.deepEqual([r.cod, r.area, r.tons, r.day, r.age, r.katm, r.core, r.method, r.condition, r.campo, r.week], ['758001', 12.5, 750, '2026-12-23', 11.8, 101.5, 122.4, 'Mecanizada', 'Verde', '758001-0', 4]);
  const extra = readSettlement([[...H, 'Brix'], [...line(ROWS[0]), 18.2]])[0]; assert.deepEqual(extra.mas, {Brix: 18.2}, 'una columna nueva se conserva con su nombre'); assert.equal(recognize(F.plan()).kind, 'programa'); assert.equal(recognize(F.bascula()).kind, 'bascula');
});
test('códigos: las tres equivalencias confirmadas, los de dos cifras, y nunca se adivina uno que no se conoce', () => {
  const P = calc().program, id = cod => lotIdOf(P, {cod, cf: '758'}).id; assert.deepEqual(Object.values(EQUIV), ['75815A', '75823A', '75833A']);
  assert.deepEqual(['758001', '758015', '758150', '758230', '758330', '758047'].map(id), ['758|01', '758|15', '758|15A', '758|23A', '758|33A', '758|47']); assert.equal(id('758130'), null); assert.equal(id('999001'), null);
  const v = check([...ROWS, ['758130', 3, 100, '2026-12-28']]); assert.equal(v.known, 6); assert.deepEqual(v.sinLote.map(x => x.raw), ['758|130']); assert.equal(v.avisos.filter(a => a.kind === 'codigo').length, 3);
  const named = check([['758130', 15, 900, '2026-12-28']], calc(), {'758|130': '758|13'}); assert.deepEqual(named.nuevos.map(x => x.id), ['758|13']);
  const s = calc([record([['758130', 15, 900, '2026-12-28']], calc(), {'758|130': '758|13'})], [dec('alias', '758|130', '758|13')]); near(s.rows.get('758|13').tons, 900, 'lo indicado queda guardado');
});
test('resultado liquidado: contra lo estimado para el área cosechada; el Maestro, el estimado y la meta no cambian', () => {
  const before = R(calc()), s = calc([record(ROWS)]), r = R(s), c = comparative(r.final), Z = season(r), est = 12.5 * 80 + 4.7 * 90 + .85 * 35 + 5.5 * 80 + 6.2 * 60 + 2.05 * 70;
  assert.deepEqual([r.final.lots, r.active.lots, r.pending.lots], [6, 0, 5], 'los demás lotes de la finca siguen pendientes'); near(c.area, 31.8); near(c.tReal, 1545.5); near(c.tEst, est); near(c.tchReal, 1545.5 / 31.8); near(c.dT, 1545.5 - est); near(c.varTch, c.dT / c.tEst, '', 1e-12); near(c.tFull, est - .05 * 70, 'el estimado oficial completo');
  near(Z.goal, season(before).goal); near(Z.goal, sum(LOTS, l => l[1] * l[2])); const l = s.rows.get('758|47'); near(l.harvested, 2.05); assert.deepEqual([l.lot.app.area, l.lot.maestroArea], [2, 2]); assert.equal(l.state, 'final'); assert.equal(l.tch.confirmed, true);
  near(s.program.totals.montelimar.area, sum(LOTS, x => x[1]) + 5); near(projection(r).goal, Z.goal); near(projection(r).real, 1545.5);
});
test('no se inventan boletos ni ingresos: la báscula de CASUR y Productores quedan iguales', () => {
  const a = calc(), b = calc([record(ROWS)]), prod = r => inAmbito(r.lot, 'productores'), all = r => inAmbito(r.lot, 'todo'); assert.equal(b.tickets.size, a.tickets.size); assert.ok([...b.settled.keys()].every(id => b.rows.get(id).tickets.length === 0 && b.rows.get(id).trips.tickets === 0));
  assert.deepEqual(R(b, prod).all, R(a, prod).all); assert.deepEqual(projection(R(b, prod)).list, projection(R(a, prod)).list); assert.equal(season(R(b, prod)).settled, 0); near(season(R(b, all)).got, season(R(a, all)).got + 1545.5); near(season(R(b, all)).settled, 1545.5);
  const w = weighing([...b.tickets.values()].filter(q => q.lotId && inAmbito(b.program.lots.get(q.lotId), 'todo')), R(b, all)); assert.equal(w.matches, true, 'el detalle de báscula no reclama lo liquidado'); assert.equal(cutIssue(b.rows.get('758|01')), false);
});
test('los nombres dicen de dónde viene la caña: ingresadas solo si toda pasó por la báscula', () => {
  const s = calc([record(ROWS)]), all = season(R(s, r => inAmbito(r.lot, 'todo'))), prod = season(R(s, r => inAmbito(r.lot, 'productores'))), own = comparative(R(s).final); assert.deepEqual([madeWord(all), madeWord(prod), madeWord(own)], ['cosechadas', 'ingresadas', 'cosechadas']);
  assert.equal(own.origin, 'liquidado'); assert.deepEqual([own.first, own.last], ['2026-12-18', '2026-12-31']); assert.deepEqual(['', 'liquidado', 'mixto'].map(o => dateWord('Primer ingreso', o)), ['Primer ingreso', 'Primer corte', 'Primer ingreso o corte']);
  const e = entries(R(s).final.units); assert.ok(e.every(x => x.sub === ORIGIN)); assert.equal(byFarm(R(s).final.units).length, 1);
});
test('programa de Montelimar: conserva su fecha y no es una anomalía; lo cortado antes figura finalizado', () => {
  const a = calc(), s = calc([record(ROWS)]), r = s.rows.get('758|33A'); assert.equal([...a.program.lots.values()].filter(l => l.farm === '758' && outOfPlan(l, a.program)).length, 0); assert.equal(a.rows.get('758|01').state, 'montelimar'); assert.equal(R(a).pending.lots, 11, 'pendientes como cualquier lote');
  assert.deepEqual([r.lot.montelimar.day, r.settled.day, r.timing.days, r.timing.kind, r.state], ['2027-02-02', '2026-12-31', -33, 'Adelantado', 'final']); const bare = compute({sources: [plan, record(ROWS)], loads: [], decisions: [], maestro, zafra}); assert.equal(outOfPlan(bare.program.lots.get('758|01'), bare.program), false, 'liquidado sin su programa cargado, tampoco');
});
test('la caña de intercambio que recibe CASUR, Productores y lo no terminado no se liquidan', () => {
  const v = check([['880010', 11, 500, '2026-12-28'], ['801001', 10, 500, '2026-12-28'], ['758013', 15, 900, '2026-12-28', {status: 'En proceso'}], ['758040', 18.8, 900, '2025-12-28'], ['758001', 12.5, 750, '2026-12-23'], ['758001', 12.5, 700, '2026-12-23']]);
  assert.equal(v.known, 0); assert.match(v.fuera.map(x => x.why).join(' | '), /todavía no terminado.*Fuera de la zafra|Fuera de la zafra.*todavía no terminado/); assert.match(v.fuera.map(x => x.why).join(' | '), /zonas 1, 2 y 3/); assert.equal(v.fuera.filter(x => /2 veces/.test(x.why)).length, 2);
  const a = calc(), b = calc([record(ROWS)]), swap = r => scopeOf(r.lot) === 'intercambio'; assert.deepEqual([...b.rows.values()].filter(swap).map(r => r.tons), [...a.rows.values()].filter(swap).map(r => r.tons));
});
test('la misma carga no suma dos veces; una posterior agrega, corrige y conserva la anterior; deshacerla la devuelve', () => {
  const one = record(ROWS), s1 = calc([one]), again = check(ROWS, s1); assert.deepEqual([again.nuevos.length, again.cambios.length, again.iguales.length], [0, 0, 6]);
  const twice = calc([one, {...one, id: 'otra', loadedAt: at(900)}]); near(R(twice).final.tons, 1545.5); assert.equal(twice.settled.get('758|01').history.length, 0);
  const more = [...ROWS.slice(1), ['758001', 12.5, 800, '2026-12-23'], ['758013', 15, 900, '2027-01-04']], v = check(more, s1); assert.deepEqual([v.nuevos.map(x => x.id), v.cambios.map(x => [x.id, ...x.diff.map(d => d.field)]), v.iguales.length], [['758|13'], [['758|01', 'tons', 'tch']], 5]);
  const two = record(more, s1), s2 = calc([two, one]); near(R(s2).final.tons, 1545.5 + 50 + 900, 'el orden en que llegan no importa'); assert.equal(R(s2).final.lots, 7); assert.equal(s2.settled.get('758|01').history[0].tons, 750);
  const back = calc([one, two], [dec('deshacer', two.id, true)]); near(R(back).final.tons, 1545.5); assert.equal(R(calc([one], [dec('deshacer', one.id, true)])).final.count, 0);
});
test('un lote con ingresos en CASUR y una liquidación no suma las dos cosas: queda por revisar', () => {
  const r = calc([record(ROWS)], [], [...loads]).rows.get('758|01'), with1 = settle({...r, settled: undefined, tickets: [{tons: 30}], omitted: 0, tons: 30, manual: null, state: 'cosecha', notes: []}, r.settled); assert.deepEqual([with1.tons, with1.state, with1.settled], [30, 'revisar', undefined]); assert.match(with1.notes[0], /cuentan solo los ingresos/);
  const closed = calc([record(ROWS)], [dec('area', '758|01', 10, {final: true}), dec('estado', '758|01', 'final')]).rows.get('758|01'); near(closed.tons, 750, 'un cierre a mano anterior cede ante la liquidación'); near(closed.harvested, 12.5);
});
test('evolución: la carga entra en su momento, lote por lote, y corregirla o deshacerla queda en la historia', async () => {
  const one = record(ROWS), two = record([['758001', 12.5, 800, '2026-12-23']], calc([one])), undo = dec('deshacer', one.id, true), input = (paid, decisions = []) => ({sources: [plan, program, ...paid], loads, decisions, maestro, zafra}), T = await timeline(input([one, two]));
  assert.deepEqual(T.moves.map(m => m.kind), [...Array(6).fill('liquidacion'), 'correccion']); assert.deepEqual(T.moves.slice(0, 6).map(m => m.rec.closed), ROWS.map(r => r[3]).sort(), 'por fecha de corte'); const S = story(T, matcher({})), end = S.at(-1).after, c = comparative(R(calc([one, two])).final); near(end.tReal, c.tReal); near(end.tEst, c.tEst); near(end.tch, c.tchReal);
  assert.equal(T.moves[0].rec.condition, 'verde'); assert.equal(T.moves[0].rec.method, 'mecanizada'); const U = await timeline(input([one], [undo])); assert.deepEqual([U.moves.at(-1).kind, U.now.length], ['anulada', 0]);
  const keep = {}; await timeline(input([one]), {keep}); const inc = await timeline(input([one, two]), {keep}); assert.deepEqual(inc.now.map(r => r.tReal).sort(), T.now.map(r => r.tReal).sort(), 'seguir desde lo ya calculado da lo mismo');
});
test('la curva de la zafra suma lo liquidado en la semana en que se cortó', () => {
  const rows = s => [...s.rows.values()].filter(r => inAmbito(r.lot, 'todo')), last = s => curve(rows(s), {start: s.program.start, cut: '2026-12-31'}).points.at(-1), a = calc(), b = calc([record(ROWS)]), total = s => sum(curve(rows(s), {start: s.program.start, cut: '2026-12-31'}).points, p => p.real); near(total(b) - total(a), 1545.5); near(last(b).cumPlan, last(a).cumPlan, 'el plan de CASUR no cambia');
});
test('sincronización: el registro tiene la forma que las versiones anteriores aceptan y la nueva valida sus renglones', () => {
  const one = record(ROWS); assert.equal(valid('sources', one), true); assert.deepEqual(one.parts, {}, 'sin partes de programa: una versión anterior lo guarda y no lo usa'); assert.equal(valid('sources', {...one, liquidacion: [{...one.liquidacion[0], area: 0}]}), false); assert.equal(valid('sources', {...one, liquidacion: [{...one.liquidacion[0], day: null}]}), false); assert.equal(valid('sources', {...one, liquidacion: [{...one.liquidacion[0], cod: 5}]}), false);
  const old = compute({sources: [plan, program, {...one, liquidacion: undefined}], loads, decisions: [], maestro, zafra}); assert.equal(old.rows.get('758|01').state, 'montelimar');
});
test('un lote propio sin estimado oficial, ya liquidado, suma en su zona y en sus ámbitos como caña sin estimado', () => {
  const bare = (() => { const c = structuredClone(crono), p = c.producers.find(x => x.code === '758'), d = structuredClone(p.details[0]); Object.assign(d, {suerte: '03', codLote: '75803'}); d.forecast = {...d.forecast, tch: null, status: 'missing'}; for (const k of ['tchEst2627', 'tonsEst2627', 'tch']) if (k in d) d[k] = null; p.details.push(d); return maestroReader(buildMaestroView(c)).list(); })();
  const at3 = (paid = []) => compute({sources: [plan, program, ...paid], loads, decisions: [], maestro: bare, zafra}), a = at3(), l = a.program.lots.get('758|03'); assert.equal(l?.app, null, 'el caso: está en el Maestro y no tiene estimado'); assert.equal(scopeOf(l), 'norte');
  const row = check([['758003', 15, 900, '2026-12-28']], a); assert.equal(row.nuevos.length, 1); assert.match(check([['758003', 30000, 900, '2026-12-28']], a).fuera[0].why, /Área de 30000 ha/, 'sin estimado, el área se contrasta con la del Maestro'); const b = at3([makeSettlement({id: 'sin', zafra, fileName: 's', sha256: 's', loadedAt: at(800), device: 'P', rows: row.rows})]); assert.equal(scopeOf(b.program.lots.get('758|03')), 'norte');
  for (const k of ['casur', 'todo']) { const f = r => inAmbito(r.lot, k), x = season(R(a, f)), y = season(R(b, f)); near(y.got, x.got + 900, k); near(y.extra, x.extra + 900, k); near(y.goal, x.goal, k); }
});
test('un bloque de cargas mezcladas con un lote liquidado: cada uno por su lado, esté en el orden que esté', () => {
  const own = [dec('area', '801|01', 10, {final: true}), dec('estado', '801|01', 'final'), dec('area', '801|02', 20, {final: true}), dec('estado', '801|02', 'final')], all = r => inAmbito(r.lot, 'todo'), one = record(ROWS), free = comparative(R(calc([one], own), all).final);
  for (const lots of [['758|01', '801|01'], ['801|01', '758|01']]) { const s = calc([one], [...own, dec('bloque', 'm1', {name: 'M', lots, mixed: true})]), c = comparative(R(s, all).final); near(c.tReal, free.tReal); assert.equal(c.partly, null); assert.equal(s.rows.get('801|01').mixed, null); assert.equal(R(calc([one], [dec('bloque', 'm2', {name: 'M', lots, mixed: true})]), all).final.lots, 6, 'el liquidado no deja de contar porque el otro siga abierto'); }
  const three = calc([one], [dec('bloque', 'm3', {name: 'M', lots: ['758|01', '801|01', '801|02'], mixed: true})]); assert.deepEqual(three.rows.get('801|01').mixed.lots, ['801|01', '801|02'], 'los otros dos siguen compartiendo su caña');
});
test('la curva llega hasta el último corte liquidado, aunque la báscula sea anterior', () => {
  const late = [['758001', 12.5, 750, '2026-12-23'], ['758002', 4.7, 240, '2027-01-06']], s = calc([record(late)]), rows = [...s.rows.values()].filter(r => inAmbito(r.lot, 'todo')), end = c => c.points.filter(p => p.cumReal !== null).at(-1).cumReal, tons = season(R(s, r => inAmbito(r.lot, 'todo'))).got; near(end(curve(rows, {start: s.program.start, cut: '2026-12-24'})), tons); near(end(curve(rows, {start: s.program.start, cut: null})), tons, 'sin corte de báscula, también');
});
test('evolución: cada movimiento dice lo que pasó', async () => {
  const one = record(ROWS), alias = record([['758130', 15, 900, '2026-12-29']], calc([one]), {'758|130': '758|13'}), run = async (paid, decisions = [], own = loads) => (await timeline({sources: [plan, program, ...paid], loads: own, decisions, maestro, zafra})).moves.at(-1);
  const m = await run([one, alias], [dec('alias', '758|130', '758|13')]); assert.deepEqual([m.id, m.kind], ['758|13', 'liquidacion'], 'la primera liquidación de un lote indicado a mano no es una corrección');
  const off = dec('deshacer', one.id, true), on = dec('deshacer', one.id, null); assert.equal((await run([one], [off])).kind, 'anulada'); assert.equal((await run([one], [off, on])).kind, 'liquidacion');
  const e = calc([one]), review = reviewFile(recognize(F.bascula([...F.TICKETS, [5990, '2026-12-26', '08:00', '758', '01', 'JCPRU09', 30]])).tickets, {current: e.tickets, zafra, resolve: (f, l) => resolveLot(e.program, f, l)}), more = makeLoad({id: 'b2', review, zafra, fileName: 'b2', sha256: 'b2', loadedAt: at(950), device: 'P', cut: {date: '2026-12-26'}, scope: 'completo'}); const hit = calc([one], [], [...loads, more]).rows.get('758|01'); assert.deepEqual([hit.state, hit.tons, hit.clashSettled.tons], ['revisar', 30, 750]); assert.equal((await run([one], [], [...loads, more])).kind, 'choque', 'llegar un boleto no es deshacer la liquidación');
});
test('lectura: nada con datos desaparece sin decirlo, y solo entra lo que el archivo da por terminado', () => {
  const sheet = rows => readSettlement([H, ...rows]), P = calc(), see = rows => reviewSettlement(rows, {program: P.program, zafra}), why = v => v.fuera.map(x => x.why).join(' | '), base = line(ROWS[0]), put = (o, r = base) => r.map((v, i) => o[H[i]] === undefined ? v : o[H[i]]);
  assert.match(why(see(sheet([put({Estado: 'No terminado'})]))), /todavía no terminado/); assert.match(why(see(sheet([put({Estado: null})]))), /Sin estado/); for (const x of ['TERMINADO', 'Lote terminado', 'Finalizada', 'Liquidado']) assert.equal(see(sheet([put({Estado: x})])).known, 1, x); for (const x of ['Terminado parcial', 'Parcialmente terminado', 'Sin terminar', 'Por liquidar', 'En proceso']) assert.equal(see(sheet([put({Estado: x})])).known, 0, x); const no = [...H]; no.splice(H.indexOf('Estado'), 1); assert.equal(see(readSettlement([no, base.filter((_, i) => i !== H.indexOf('Estado'))])).known, 1, 'sin esa columna, el área, las toneladas y la fecha bastan');
  const odd = see(sheet([put({COD: '758-013'}), put({COD: null}), ['', '', 'TOTAL', '', '', '', 1, 276, '', 11000]])); assert.equal(odd.known, 0); assert.match(why(odd), /Código no reconocido \| Sin código/); assert.equal(odd.total, 2, 'el total no es un lote');
  assert.match(why(see(sheet([put({'HA real': 125000})]))), /Área de 125000 ha en un lote de 12\.5 ha/); const two = recognize([{name: 'Semana 4', rows: [H, base]}, {name: 'Semana 5', rows: [H, line(ROWS[1])]}, ...F.plan()]); assert.deepEqual([two.kind, two.rows.length, two.sheet, Object.keys(two.also[0].parts).sort().join()], ['liquidacion', 2, 'Semana 4, Semana 5', 'montelimar,plan'], 'todas las hojas, y el plan aparte');
  const both = readSettlement([['COD', 'HA real', 'TM real', 'Fecha corte', 'Edad', 'Edad real', 'KATM', 'KATM real'], ['758001', 12, 700, serial('2026-12-23'), 9, 11.8, 90, 100.1]])[0]; assert.deepEqual([both.age, both.katm], [11.8, 100.1]); assert.equal(see(sheet([put({CF: '758.0', COD: '758001.0'})])).nuevos[0].id, '758|01');
});
test('el código se contrasta con la finca: con ceros perdidos o fincas de pocas cifras no cae en el lote de otra', () => {
  const lots = new Map([['3|01', '301'], ['30|01', '3001'], ['22|01', '2201'], ['220|01', '22001']].map(([id, code]) => { const [farm, lot] = id.split('|'); return [id, {id, farm, lot, code}]; })), P = {lots, byCode: new Map([...lots.values()].map(l => [l.code, l.id])), decisions: new Map()}, id = (cf, cod) => lotIdOf(P, {cf, cod}).id;
  assert.deepEqual([id('3', '3001'), id('3', '003001'), id('30', '30001'), id('22', '22001'), id('22', '022001'), id('220', '220001'), id('30', '3001')], ['3|01', '3|01', '30|01', '22|01', '22|01', '220|01', '30|01']); assert.equal(id('758', '3001'), null, 'de otra finca que la que dice el renglón: no se adivina');
  for (const cod of ['3001', '22001']) assert.equal(lotIdOf(P, {cf: null, cod}).vague, true, 'sin la columna CF hay dos lecturas: se informa'); assert.equal(id(null, '003001'), '3|01'); assert.equal(id(null, '220001'), '220|01');
});
test('un archivo que solo agrega una columna nueva trae algo nuevo, y queda guardado', () => {
  const one = record(ROWS), s = calc([one]), wide = readSettlement([[...H, 'Brix'], ...ROWS.map(r => [...line(r), 18.2])]), v = reviewSettlement(wide, {program: s.program, current: s.settled, zafra}); assert.deepEqual([v.cambios.length, v.cambios[0].diff.map(d => [d.label, d.to])], [6, [['Otros datos', 'Brix: 18.2']]]);
  const t = calc([one, makeSettlement({id: 'ancha', zafra, fileName: 'a', sha256: 'a', loadedAt: at(960), device: 'P', rows: v.rows})]); assert.deepEqual(t.settled.get('758|01').mas, {Brix: 18.2}); near(R(t).final.tons, 1545.5);
});
test('boletos en CASUR sobre un lote liquidado: un cierre anterior no los da por buenos; uno posterior, sí', async () => {
  const one = record(ROWS), e = calc([one]), review = reviewFile(recognize(F.bascula([...F.TICKETS, [5991, '2026-12-26', '08:00', '758', '01', 'JCPRU09', 30]])).tickets, {current: e.tickets, zafra, resolve: (f, l) => resolveLot(e.program, f, l)}), more = makeLoad({id: 'b3', review, zafra, fileName: 'b3', sha256: 'b3', loadedAt: at(960), device: 'P', cut: {date: '2026-12-26'}, scope: 'completo'}), own = [...loads, more];
  const shut = when => [{...dec('area', '758|01', 12.5, {final: true}), at: at(when)}, {...dec('estado', '758|01', 'final'), at: at(when)}], of = d => calc([one], d, own).rows.get('758|01'), old = of(shut(1)), late = of(shut(970));
  assert.deepEqual([old.state, old.manual, old.tons], ['revisar', null, 30]); assert.equal(R(calc([one], shut(1), own)).final.lots, 5); assert.deepEqual([late.state, late.manual.value, late.tons], ['final', 'final', 30], 'quien ya vio las dos cosas y lo cerró, decide');
  const T = await timeline({sources: [plan, program, one], loads: own, decisions: shut(1), maestro, zafra}); assert.deepEqual([T.moves.at(-1).kind, T.moves.at(-1).id], ['choque', '758|01']); const U = await timeline({sources: [plan, program, one], loads, decisions: [...shut(1), {...dec('deshacer', one.id, true), at: at(980)}], maestro, zafra}); assert.equal(U.moves.filter(m => m.id === '758|01').at(-1).kind, 'anulada');
});
test('un código indicado a mano: entra en su lugar por fecha, avisa si concilia boletos y, si se quita, el resultado queda señalado', async () => {
  const rows = [['758001', 12.5, 750, '2026-12-23'], ['758130', 15, 900, '2026-12-18'], ['758047', 2.05, 38.5, '2026-12-27']], one = record(rows, calc(), {'758|130': '758|13'}), al = {...dec('alias', '758|130', '758|13'), at: new Date(Date.parse(one.loadedAt) + 40).toISOString()}, T = await timeline({sources: [plan, program, one], loads, decisions: [al], maestro, zafra}); assert.deepEqual(T.moves.map(m => [m.id, m.kind]), [['758|13', 'liquidacion'], ['758|01', 'liquidacion'], ['758|47', 'liquidacion']]);
  const s = calc([one], [al]); assert.equal(s.orphans.length, 0); const off = calc([one], [al, {...dec('alias', '758|130', null), at: at(990)}]); assert.deepEqual(off.orphans.map(q => [q.raw, q.row.tons]), [['758|130', 900]]); near(R(off).final.tons, 788.5); assert.deepEqual(orphansOf([one], off.program, '25/26'), []);
  const v = reviewSettlement(readSettlement(book([['758130', 15, 900, '2026-12-18']])[0].rows), {program: calc().program, zafra, alias: {'758|130': '758|13'}, unmatched: new Map([['758|130', [{}]]])}); assert.ok(v.avisos.some(a => a.kind === 'bascula'));
});
test('la numeración de los renglones no es un dato; y una hoja junto al REPORTE de báscula también se lee', () => {
  const sheet = (name, rows) => ({name, rows: [['N°', ...H], ...rows.map((r, i) => [i + 1, ...line(r)])]}), x = recognize([sheet('Semana 4', [ROWS[0], ROWS[1]]), sheet('Semana 5', [ROWS[2], ROWS[0]])]), v = reviewSettlement(x.rows, {program: calc().program, zafra}); assert.deepEqual([v.known, v.fuera.length], [3, 0], 'el repetido es el mismo lote'); assert.equal(x.rows[0].mas, undefined);
  const y = recognize([...F.bascula(), sheet('Liquidacion', ROWS)]); assert.equal(y.kind, 'bascula'); assert.deepEqual([y.also[0].kind, y.also[0].rows.length], ['liquidacion', 6]);
});
