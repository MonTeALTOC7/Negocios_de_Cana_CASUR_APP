import test from 'node:test';
import assert from 'node:assert/strict';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, contrastPivot, makeLoad, foldTickets, packGuides, unpackGuides, holds} from '../modules/cosecha/js/tickets.js';
import {compute, suggest, blockStatus, byDay, versus, groupRows, areaProgress, measured, landArea} from '../modules/cosecha/js/metrics.js';
import {pack, unpack, planMerge} from '../modules/cosecha/js/package.js';
import {results} from '../modules/cosecha/js/results.js';
import {currentDecisions, resolveLot, sumReference} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import {auditRows, auditFilter, auditTotal, auditGroups} from '../modules/cosecha/js/audit.js';
import * as F from './cosecha-sinteticos.mjs';

const maestro = maestroReader(buildMaestroView(F.cronologico())).list(), Z = '26/27';
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, sources = [src('op', F.operativo()), src('plan', F.plan())];
const dec = (type, target, value, {at = '2026-12-25T12:00:00Z', data = null, id = at + type + target} = {}) => ({id, type, target, value, data, at, device: 'P'});
const state = (loads = [], decisions = []) => compute({sources, loads, decisions, maestro, zafra: Z});
const read = (tickets, o) => recognize(F.bascula(tickets, o)).tickets;
function review(tickets, st = state(), o) { return reviewFile(read(tickets, o), {current: st.tickets, zafra: Z, resolve: (f, l) => resolveLot(st.program, f, l)}); }
const load = (id, tickets, cut, {st = state(), scope = 'completo', at = `2026-12-25T0${id.length}:00:00Z`, ...x} = {}) => makeLoad({id, review: review(tickets, st), zafra: Z, fileName: id, sha256: id, loadedAt: at, device: 'P', cut: typeof cut === 'string' ? {date: cut} : cut, scope, ...x});
const first = () => load('a', F.TICKETS, '2026-12-24'), near = (a, b, m = '') => assert.ok(typeof a === 'number' && Math.abs(a - b) < 1e-9, `${m} ${a} ≠ ${b}`);

test('la revisión previa separa nuevos y no guarda el nombre del operador', () => {
  const r = review(F.TICKETS); assert.deepEqual([r.nuevos.length, r.repetidos.length, r.invalidos.length, r.sinConciliar.length], [7, 0, 0, 0]); assert.equal(r.lastDay, '2026-12-24'); assert.equal(r.suggestedScope, 'completo');
  const l = first(); assert.doesNotMatch(JSON.stringify(l), /OPERADOR INVENTADO/); assert.equal(l.tickets[0].lot, '01'); assert.equal(l.tickets[0].ts, '2026-12-20T08:10');
});
test('volver a cargar el mismo reporte no duplica nada', () => {
  const a = first(), st = state([a]), r = review(F.TICKETS, st); assert.deepEqual([r.nuevos.length, r.repetidos.length, r.modificados.length], [0, 7, 0]);
  const again = load('bb', F.TICKETS, '2026-12-24', {st}); assert.equal(again.tickets.length, 0); assert.equal(state([a, again]).tickets.size, 7);
  // Dos equipos que cargaron el mismo archivo por separado tampoco duplican al unirse.
  assert.equal(state([a, load('ccc', F.TICKETS, '2026-12-24')]).tickets.size, 7);
});
test('un reporte acumulado agrega solo lo nuevo', () => {
  const a = first(), st = state([a]), more = [...F.TICKETS, [5010, '2026-12-25', '07:00', '801', '02', 'JCPRU02', 30]], r = review(more, st); assert.deepEqual([r.nuevos.length, r.repetidos.length], [1, 7]);
  const s = state([a, load('bb', more, '2026-12-25', {st})]); assert.equal(s.tickets.size, 8); assert.equal(s.cut.date, '2026-12-25');
});
test('un boleto modificado muestra la diferencia, conserva la versión anterior y no se duplica', () => {
  const a = first(), st = state([a]), mod = F.TICKETS.map(t => t[0] === 5003 ? [...t.slice(0, 6), 26] : t), r = review(mod, st);
  assert.equal(r.modificados.length, 1); assert.deepEqual(r.modificados[0].diff.map(d => [d.field, d.from, d.to]), [['tons', 28.5, 26]]);
  const s = state([a, load('bb', mod, '2026-12-25', {st})]), t = s.tickets.get('5003'); assert.equal(t.tons, 26); assert.equal(t.history[0].tons, 28.5); assert.equal(s.tickets.size, 7);
});
test('un reporte viejo cargado después no pisa datos más recientes', () => {
  const mod = F.TICKETS.map(t => t[0] === 5003 ? [...t.slice(0, 6), 26] : t), recent = load('a', mod, '2026-12-25'), st = state([recent]), old = load('bb', F.TICKETS, '2026-12-24', {st});
  assert.equal(state([recent, old]).tickets.get('5003').tons, 26); assert.equal(state([old, recent]).tickets.get('5003').tons, 26);
});
test('una guía con otra jaula y otra fecha queda para revisar', () => {
  const st = state([first()]), r = review([[5001, '2026-12-23', '12:00', '801', '01', 'JCPRU07', 30]], st); assert.equal(r.dudosos.length, 1);
  assert.equal(makeLoad({id: 'x', review: r, zafra: Z, loadedAt: 'z', cut: {date: '2026-12-24'}, scope: 'parcial'}).tickets.length, 0); assert.equal(makeLoad({id: 'x', review: r, zafra: Z, loadedAt: 'z', cut: {date: '2026-12-24'}, scope: 'parcial', includeDoubtful: true}).tickets.length, 1);
});
test('los inválidos explican el motivo y no se guardan', () => {
  const T = F.TICKETS[0], v = (i, x) => T.map((q, k) => k === i ? x : q), r = review([v(0, null), v(1, null), v(6, 0), v(6, 'x'), v(3, ''), [6001, '2025-12-20', '08:00', '801', '01', 'JC', 3], [6002, '2026-12-20', '08:00', '801', '01', 'JC', 3], [6002, '2026-12-20', '08:00', '801', '01', 'JC', 4]]);
  assert.equal(r.nuevos.length, 0); assert.equal(r.invalidos.length, 8); assert.ok(r.invalidos.every(i => i.why)); assert.ok(r.invalidos.some(i => /Fuera de la zafra/.test(i.why))); assert.ok(r.invalidos.some(i => /cero/.test(i.why)));
});
test('ausencia no es anulación y un archivo parcial se reconoce', () => {
  const a = first(), st = state([a]), part = [F.TICKETS[0], F.TICKETS[6]], r = review(part, st); assert.equal(r.ausentes.length, 5); assert.equal(r.suggestedScope, 'parcial');
  const s = state([a, load('bb', part, '2026-12-24', {st, scope: 'parcial'})]); assert.equal(s.tickets.size, 7);
});
test('la tabla dinámica se contrasta con los valores del REPORTE', () => {
  const g = recognize(F.bascula()); assert.equal(contrastPivot(g.tickets, g.pivot).ok, true); const h = recognize(F.bascula(F.TICKETS, {pivotOff: 1})); const c = contrastPivot(h.tickets, h.pivot); assert.equal(c.ok, false); assert.deepEqual(c.different, ['5001']);
  assert.equal(contrastPivot(g.tickets, recognize(F.bascula(F.TICKETS, {pivot: false})).pivot), null);
});
test('regla: más de dos días hasta el corte confirmado, no hasta hoy', () => {
  const t = d => [{ts: d + 'T10:00'}], cut = {date: '2026-12-24'};
  assert.deepEqual([suggest({tickets: t('2026-12-21'), cut}).state, suggest({tickets: t('2026-12-21'), cut}).days], ['probable', 3]); assert.equal(suggest({tickets: t('2026-12-22'), cut}).state, 'cosecha'); assert.equal(suggest({tickets: [], cut}).state, 'sin');
  assert.equal(suggest({tickets: t('2026-12-21'), cut: {...cut, incomplete: true}}).state, 'cosecha', 'día incompleto: no cuenta'); assert.equal(suggest({tickets: t('2026-12-21'), cut: null}).state, 'revisar');
  const s = state([first()]); assert.equal(s.rows.get('801|01').state, 'probable'); assert.equal(s.rows.get('801|02').state, 'cosecha'); assert.equal(s.rows.get('803|02A').state, 'cosecha'); assert.equal(s.rows.get('801|09').state, 'sin'); assert.equal(s.rows.get('803|10').state, 'montelimar');
});
test('un reporte parcial no sugiere cierre a los lotes que no trae', () => {
  const a = load('a', F.TICKETS.slice(0, 5), '2026-12-22'), st = state([a]), p = load('bb', [F.TICKETS[6]], '2026-12-24', {st, scope: 'parcial'}), s = state([a, p]);
  assert.equal(s.rows.get('801|01').cut.date, '2026-12-22'); assert.equal(s.rows.get('801|01').state, 'cosecha'); assert.equal(s.rows.get('803|02A').cut.date, '2026-12-24'); assert.equal(s.cut.date, '2026-12-22', 'el corte general es el último completo');
});
test('la decisión manual prevalece y un ingreso posterior solo avisa', () => {
  const a = first(), done = dec('estado', '801|01', 'final', {data: {last: '2026-12-21T09:00'}}), s = state([a], [done]); assert.equal(s.rows.get('801|01').state, 'final'); assert.equal(s.rows.get('801|01').late.length, 0);
  const b = load('bb', [...F.TICKETS, [5020, '2026-12-25', '09:00', '801', '01', 'JCPRU02', 20]], '2026-12-25', {st: s}), x = state([a, b], [done]).rows.get('801|01'); assert.equal(x.state, 'final'); assert.equal(x.late.length, 1);
  assert.equal(state([a], [done, dec('estado', '801|01', 'cosecha', {at: '2026-12-26T00:00:00Z'})]).rows.get('801|01').state, 'cosecha'); assert.equal(state([a], [done, dec('estado', '801|01', null, {at: '2026-12-26T00:00:00Z'})]).rows.get('801|01').state, 'probable');
});
test('«Sigue en cosecha» se vuelve a preguntar solo con un corte posterior', () => {
  const a = first(), d = dec('estado', '801|01', 'cosecha', {data: {cut: '2026-12-24'}}), st = state([a], [d]); assert.equal(st.rows.get('801|01').recheck, false);
  assert.equal(state([a, load('bb', F.TICKETS, '2026-12-26', {st})], [d]).rows.get('801|01').recheck, true); assert.equal(state([a, load('bb', F.TICKETS, '2026-12-26', {st})], [d]).rows.get('801|01').state, 'cosecha');
});
test('boletos sin conciliar limitan la sugerencia de su hacienda', () => {
  const s = state([load('a', [...F.TICKETS, [5030, '2026-12-23', '09:00', '801', '77', 'JCPRU02', 20]], '2026-12-24')]); assert.equal(s.unmatched.size, 1); assert.equal(s.rows.get('801|01').state, 'revisar'); assert.match(s.rows.get('801|01').suggestion.reason, /sin conciliar/);
  const x = state([load('a', [...F.TICKETS, [5030, '2026-12-23', '09:00', '801', '77', 'JCPRU02', 20]], '2026-12-24')], [dec('alias', '801|77', '801|02')]); assert.equal(x.unmatched.size, 0); assert.equal(x.rows.get('801|02').trips.tickets, 3); assert.equal(x.rows.get('801|01').state, 'probable');
});
test('boletos, cargas y jaulas se cuentan distinto', () => {
  const x = state([first()]).rows.get('801|01').trips; assert.deepEqual([x.tickets, x.loads, x.cages, x.others], [3, 2, 2, 0]); assert.equal(x.perTicket, 63.5 / 3); assert.equal(x.perLoad, 31.75); assert.equal(x.double, 1);
  const y = state([first()]).rows.get('801|02').trips; assert.deepEqual([y.cages, y.others], [1, 1]);
  const z = state([load('a', [...F.TICKETS, [5040, '2026-12-22', '10:15', '801', '02', null, 9]], '2026-12-24')]).rows.get('801|02').trips; assert.equal(z.loads, null); assert.equal(z.perLoad, null); assert.equal(z.tickets, 3);
  const shared = state([load('a', [...F.TICKETS, [5041, '2026-12-21', '09:00', '801', '02', 'JCPRU02', 9]], '2026-12-24')]).rows.get('801|02').trips; assert.equal(shared.sharedLoads, 1); assert.equal(shared.perLoad, null);
});
test('TCH real: sin área no se calcula, es provisional hasta confirmar y no se redondea a 100 %', () => {
  const a = first(), r = d => state([a], d).rows.get('801|01'); assert.equal(r([]).tch, null); const p = r([dec('area', '801|01', 1)]); assert.deepEqual(p.tch, {value: 63.5, confirmed: false});
  const area = dec('area', '801|01', 1, {data: {final: true}}); assert.equal(r([area]).tch.confirmed, false, 'área final sin lote finalizado'); assert.equal(r([area, dec('estado', '801|01', 'final')]).tch.confirmed, true);
  const over = state([load('a', [[1, '2026-12-24', '08:00', '803', '01', 'JC1', 40], [2, '2026-12-24', '08:00', '801', '01', 'JC1', 600]], '2026-12-24')]); assert.equal(over.rows.get('801|01').share, 1.2); assert.equal(over.rows.get('801|01').state, 'cosecha', 'pasar de 100 % no finaliza'); assert.equal(over.rows.get('803|01').share, null, 'sobre estimación cero no hay porcentaje');
});
test('bloque: toneladas totales entre hectáreas totales, nunca promedio de TCH', () => {
  const s = state([first()], [dec('area', '801|01', 1), dec('area', '801|02', 4)]), rows = ['801|01', '801|02'].map(i => s.rows.get(i)), b = blockStatus(rows); assert.ok(Math.abs(b.tch.value - 97.15 / 5) < 1e-9); assert.ok(Math.abs(b.current.tch - (500 + 1170) / 28) < 1e-9); assert.equal(b.trips.tickets, 5); assert.equal(b.trips.cages, 2);
  assert.equal(blockStatus([rows[0]]).tch.value, 63.5); assert.equal(blockStatus([...rows, s.rows.get('803|02A')]).tch, null, 'falta un área'); assert.equal(blockStatus([s.rows.get('801|09')]).tons, null);
});
test('cargas mezcladas: solo se muestra el total del bloque', () => {
  const s = state([first()], [dec('area', '801|01', 1), dec('area', '801|02', 4), dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true})]); assert.equal(s.rows.get('801|01').tch, null); assert.match(s.rows.get('801|01').tchWhy, /mezcladas/); assert.ok(blockStatus(['801|01', '801|02'].map(i => s.rows.get(i))).tch); assert.equal(blockStatus([s.rows.get('801|01')]).tch, null);
});
test('09 y 09A: si báscula trae solo el 09, el resultado es conjunto y no se reparte', () => {
  const extra = [...F.TICKETS, [5050, '2026-12-20', '09:00', '801', '09', 'JCPRU05', 30]], l = load('a', extra, '2026-12-24'), s = state([l], [dec('area', '801|09', 5)]), a = s.rows.get('801|09'), b = s.rows.get('801|09A');
  assert.equal(a.joint.pending, true); assert.equal(a.state, 'revisar'); assert.equal(a.tch, null); assert.equal(b.tons, null); assert.equal(b.state, 'revisar'); assert.equal(blockStatus([a, b]).current.tons, 330 + 120);
  const sep = state([l], [dec('division', '801|09', 'separados')]); assert.equal(sep.rows.get('801|09').joint, null); assert.equal(sep.rows.get('801|09').state, 'probable');
  const two = state([load('a', [...extra, [5051, '2026-12-24', '09:00', '801', '09A', 'JCPRU05', 12]], '2026-12-24')]); assert.equal(two.rows.get('801|09').joint, null); assert.equal(two.rows.get('801|09A').tons, 12);
});
test('comparación por semanas del primer ingreso', () => { const s = state([first()]); assert.deepEqual(s.rows.get('801|01').timing, {days: -1, kind: 'Adelantado'}); assert.equal(s.rows.get('801|02').timing.days, 0); });
test('ingresos por día', () => { const d = byDay([...state([first()]).tickets.values()]); assert.deepEqual(d.map(x => [x.day, x.tickets, x.lots]), [['2026-12-20', 2, 1], ['2026-12-21', 1, 1], ['2026-12-22', 2, 1], ['2026-12-24', 2, 1]]); });
test('deshacer una carga retira lo que aportó y conserva el resto', () => {
  const a = first(), b = load('bb', [...F.TICKETS, [5010, '2026-12-25', '07:00', '801', '02', 'JCPRU02', 30]], '2026-12-25', {st: state([a])}), map = currentDecisions([dec('deshacer', 'bb', true)]); assert.equal(foldTickets([a, b], map, Z).size, 7); assert.equal(foldTickets([a, b], currentDecisions([]), Z).size, 8);
});
test('paquete: ida y vuelta, daño y formato ajeno', async () => {
  const data = {sources, loads: [first()], decisions: [dec('area', '801|01', 1)]}, text = await pack(data, {createdAt: 'x', device: 'P'}), back = await unpack(text); assert.deepEqual(back.data.loads, JSON.parse(JSON.stringify(data.loads))); assert.equal(back.data.sources.length, 2);
  const j = JSON.parse(text); await assert.rejects(unpack(JSON.stringify({...j, sha256: '0'})), /dañado/); await assert.rejects(unpack(JSON.stringify({...j, data: j.data.slice(0, 200)})), /dañado/); await assert.rejects(unpack(text.slice(0, 300)), /incompleto/); await assert.rejects(unpack('{"a":1}'), /no es un paquete/); await assert.rejects(unpack(JSON.stringify({...j, version: 9})), /más nueva/);
});
test('unir dos equipos: mismo resultado en cualquier orden, sin duplicar y con aviso de decisiones distintas', () => {
  const base = first(), pc = {sources, loads: [base, load('bb', [...F.TICKETS, [5010, '2026-12-25', '07:00', '801', '02', 'JCPRU02', 30]], '2026-12-25', {st: state([base])})], decisions: [dec('estado', '801|01', 'final', {id: 'p1'})]}, tel = {sources: [], loads: [base], decisions: [dec('estado', '801|01', 'cosecha', {id: 't1', at: '2026-12-25T15:00:00Z'}), dec('area', '801|02', 4, {id: 't2'})]};
  const join = (x, y) => { const m = planMerge(x, y).missing; return Object.fromEntries(Object.keys(x).map(k => [k, [...x[k], ...m[k]]])); }, one = join(pc, tel), two = join(tel, pc), view = d => { const s = state(d.loads, d.decisions); return [s.tickets.size, s.rows.get('801|01').state, s.rows.get('801|02').harvested, s.cut.date]; };
  assert.deepEqual(view(one), [8, 'cosecha', 4, '2026-12-25']); assert.deepEqual(view(two), view(one)); const p = planMerge(pc, tel); assert.equal(p.conflicts.length, 1); assert.equal(p.conflicts[0].wins, 'theirs'); assert.equal(planMerge(one, tel).total, 0); assert.equal(planMerge(one, two).conflicts.length, 0);
});
const NEW = [5010, '2026-12-25', '07:00', '801', '02', 'JCPRU02', 30], undo = (id, at) => dec('deshacer', id, true, {at}), tons = s => [...s.tickets.values()].reduce((n, t) => n + t.tons, 0);
test('deshacer la carga que trajo primero los boletos no se los quita a otra que también los trae', () => {
  const a = first(), b = load('bb', [...F.TICKETS, NEW], '2026-12-25', {st: state([a])}); assert.equal(b.tickets.length, 1, 'no se guardan copias');
  const s = state([a, b], [undo('a')]); assert.equal(s.tickets.size, 8); assert.ok(Math.abs(tons(s) - 183.15) < 1e-9); assert.equal(s.rows.get('801|01').tons, 63.5); assert.equal(state([a, b], [undo('a'), undo('bb')]).tickets.size, 0);
  // Una tercera carga que ve los mismos boletos sigue apuntando a donde está su contenido.
  const c = load('ccc', [...F.TICKETS, NEW], '2026-12-26', {st: s}); assert.equal(c.tickets.length, 0); assert.equal(state([a, b, c], [undo('a'), undo('bb')]).tickets.size, 8);
});
test('manda el corte más reciente en cualquier orden de carga, también si ese reporte vio el boleto repetido', () => {
  const alt = n => F.TICKETS.map(t => t[0] === 5003 ? [...t.slice(0, 6), n] : t), files = {a: [F.TICKETS, '2026-12-24'], b: [F.TICKETS, '2026-12-26'], c: [alt(20), '2026-12-25']};
  for (const order of ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']) { const done = []; [...order].forEach((k, i) => done.push(load(k, files[k][0], files[k][1], {st: state(done), at: `2026-12-27T0${i}:00:00Z`}))); const s = state(done); assert.equal(s.tickets.get('5003').tons, 28.5, order); assert.equal(s.tickets.size, 7); }
  const full = load('a', alt(26), '2026-12-24', {at: '2026-12-24T23:00:00Z'}), half = load('bb', F.TICKETS, {date: '2026-12-24', incomplete: true}, {st: state([full]), at: '2026-12-25T08:00:00Z'}); assert.equal(state([full, half]).tickets.get('5003').tons, 26, 'el día incompleto no reemplaza al terminado');
});
test('la lista compacta de guías conserva cada una', () => {
  const g = ['12', '10', '11', '20', '007', 'A-1 B', '999999999999999', '0']; assert.deepEqual(unpackGuides(packGuides(g)).sort(), [...g].sort()); assert.equal(packGuides(['10', '11', '12']), '10+2'); assert.deepEqual(unpackGuides(''), []);
});
test('las decisiones de un lote valen para su zafra y no para la siguiente', () => {
  const z = d => ({...d, zafra: Z}), ds = [z(dec('estado', '801|01', 'final')), z(dec('area', '801|01', 10, {data: {final: true}})), z(dec('bloque', 'b', {name: 'M', lots: ['801|01', '801|02'], mixed: true}))];
  assert.equal(state([first()], ds).rows.get('801|01').state, 'final'); const l = {id: 'n', zafra: '27/28', fileName: 'n', loadedAt: '2027-12-21T00:00:00Z', cut: {date: '2027-12-20'}, scope: 'completo', tickets: [{guide: '1', ts: '2027-12-20T08:00', farm: '801', lot: '01', tons: 400, cage: 'JC1'}]};
  const x = compute({sources, loads: [l], decisions: ds, maestro, zafra: '27/28'}), r = x.rows.get('801|01'); assert.equal(x.blocks.length, 0); assert.deepEqual([r.state, r.manual, r.harvested, r.tch, r.tons], ['cosecha', null, null, null, 400]);
});
test('TCH del bloque: exige el área de todo lote cuya caña está en esas toneladas', () => {
  const one = [['5001', '2026-12-24', '08:10', '801', '01', 'JCPRU01', 63.5]], ok = [dec('area', '801|01', 1, {data: {final: true}}), dec('estado', '801|01', 'final'), dec('bloque', 'b', {name: 'M', lots: ['801|01', '801|02'], mixed: true})], pair = (s, a, b) => blockStatus([s.rows.get(a), s.rows.get(b)]);
  const m = pair(state([load('a', one, '2026-12-24')], ok), '801|01', '801|02'); assert.equal(m.tch, null); assert.match(m.tchWhy, /1 lote/);
  const full = pair(state([load('a', one, '2026-12-24')], [...ok, dec('area', '801|02', 1, {data: {final: true}})]), '801|01', '801|02'); assert.deepEqual(full.tch, {value: 31.75, confirmed: false});
  const j = pair(state([load('a', [[1, '2026-12-24', '08:00', '801', '09', 'JC1', 450]], '2026-12-24')], [dec('area', '801|09', 6)]), '801|09', '801|09A'); assert.equal(j.tch, null); assert.equal(j.noArea, 1);
});
test('con cargas mezcladas no hay avance, diferencia ni cierre por lote', () => {
  const s = state([load('a', [[1, '2026-12-23', '08:00', '801', '01', 'JC1', 60], [2, '2026-12-20', '08:00', '801', '02', 'JC1', 9]], '2026-12-24')], [dec('bloque', 'b', {name: 'M', lots: ['801|01', '801|02', '801|09'], mixed: true})]);
  for (const id of ['801|01', '801|02', '801|09']) { const r = s.rows.get(id); assert.deepEqual([r.share, r.diff, versus([r], 'octubre').share, versus([r], 'optimista').share, versus([r], 'dic').share, r.state], [null, null, null, null, null, 'cosecha'], id); assert.match(r.suggestion.reason, /bloque «M»/); }
  const b = blockStatus(['801|01', '801|02', '801|09'].map(i => s.rows.get(i))); assert.equal(b.tons, 69); assert.ok(b.share > 0); assert.equal(blockStatus([s.rows.get('801|01')]).share, null, 'falta parte del bloque');
});
test('la caña de lotes sin estimación no infla el avance', () => {
  const s = state([load('a', [...F.TICKETS, [9, '2026-12-24', '09:00', '880', '01', 'JC1', 900]], '2026-12-24')]), b = blockStatus(['801|01', '?|88001'].map(i => s.rows.get(i))); assert.equal(b.tons, 963.5); assert.ok(Math.abs(b.share - 0.127) < 1e-9); assert.equal(b.diff, 63.5 - 500); assert.deepEqual(b.noEstimate, {lots: 1, tons: 900, estimated: 0});
});
test('boletos sin conciliar también limitan a los lotes identificados solo por código', () => {
  const s = state([load('a', [[1, '2026-12-20', '09:00', '880', '01', 'JC1', 30], [2, '2026-12-24', '09:00', '880', '02', 'JC1', 30]], '2026-12-24')]); assert.equal(s.rows.get('?|88001').state, 'revisar');
  assert.match(suggest({tickets: [{ts: '2026-12-20T10:00'}], cut: {date: '2026-12-24', incomplete: true}}).reason, /incompleto/);
});
test('un lote finalizado sin ingresos avisa con cualquier boleto que entre después', () => {
  const d = dec('estado', '803|01', 'final', {at: '2026-12-26T01:30:00Z', data: {last: null, cut: '2026-12-24'}}), s = state([load('a', [...F.TICKETS, [1, '2026-12-25', '08:00', '803', '01', 'JC1', 20], [2, '2026-12-26', '08:00', '803', '01', 'JC1', 20]], '2026-12-26')], [d]).rows.get('803|01'); assert.equal(s.state, 'final'); assert.equal(s.late.length, 2); assert.equal(s.closedOn, '2026-12-25', 'fecha de Managua');
});
test('paquete: un registro con otra forma se rechaza entero, también si trae código', async () => {
  const good = {sources, loads: [first()], decisions: [dec('bloque', 'b', {name: 'M', lots: ['801|01'], mixed: true}), dec('deshacer', 'x', true), dec('alias', '1|1', '@externo'), dec('estado', '801|01', null)]}, send = async d => unpack(await pack(d, {createdAt: 'x', device: 'P'})); await send(good);
  const evil = '"><img src=x onerror=alert(1)>', bad = [dec('estado', '801|01', evil), dec('bloque', 'b', {lots: ['801|01']}), dec('bloque', 'b', {name: 'x', lots: {length: evil}}), dec('area', '801|01', evil), dec('otro', 'x', 1), dec('constructor', 'x', 1), dec('area', '801|01', 1, {at: 'ayer'})];
  for (const d of bad) await assert.rejects(send({...good, decisions: [d]}), /no se reconocen/, d.type); const L = first();
  for (const l of [{...L, cut: {date: evil}}, {...L, scope: 1}, {...L, counts: {nuevos: evil}}, {...L, tickets: [{...L.tickets[0], tons: '5'}]}, {...L, seen: {a: '1+99999999'}}, {...L, zafra: evil}]) await assert.rejects(send({...good, loads: [l]}), /no se reconocen/);
  await assert.rejects(send({...good, sources: [{...sources[1], parts: {plan: [{code: 1}]}}]}), /no se reconocen/); await assert.rejects(send({...good, sources: [{...sources[1], parts: {raro: []}}]}), /no se reconocen/);
});
const T9 = [[1, '2026-12-23', '08:00', '801', '09', 'JC1', 400]];
test('división pendiente de conciliar: ni avance ni diferencia para un solo lote', () => {
  const s = state([load('a', T9, '2026-12-24')]), a = s.rows.get('801|09'), b = s.rows.get('801|09A'); assert.deepEqual([a.share, a.diff, versus([a], 'octubre').share, versus([a], 'optimista').share, versus([a], 'dic').share, b.share, versus([b], 'octubre').share, versus([b], 'dic').share], [null, null, null, null, null, null, null, null]);
  assert.match(b.suggestion.reason, /solo registra el lote 09/); const one = blockStatus([a]); assert.deepEqual([one.share, one.diff], [null, null]); assert.match(one.partial, /división/); const both = blockStatus([a, b]); assert.equal(both.partial, ''); assert.ok(Math.abs(both.share - 400 / 450) < 1e-9);
});
test('bloque con cargas mezcladas: un solo corte, un solo último ingreso y un solo estado', () => {
  const full = load('a', [[1, '2026-12-23', '08:00', '801', '01', 'JC1', 60], [2, '2026-12-24', '08:00', '802', '01', 'JC2', 9]], '2026-12-24'), part = load('bb', [[3, '2026-12-26', '09:00', '801', '01', 'JC1', 30]], '2026-12-30', {st: state([full]), scope: 'parcial'});
  const s = state([full, part], [dec('bloque', 'b', {name: 'Mez', lots: ['801|01', '802|01', '802|04'], mixed: true})]), rows = ['801|01', '802|01', '802|04'].map(i => s.rows.get(i));
  assert.deepEqual(rows.map(r => r.suggestion.state), ['probable', 'probable', 'probable']); assert.deepEqual(rows.map(r => r.lastSeen), Array(3).fill('2026-12-26T09:00')); assert.match(rows[2].tchWhy, /se calcula en el bloque «Mez»/);
});
test('toneladas por carga del bloque: no se calculan si a una carga le falta la caña de un lote de afuera', () => {
  const s = state([load('a', [[1, '2026-12-23', '08:00', '801', '01', 'JC1', 20], [2, '2026-12-23', '08:00', '801', '02', 'JC1', 10]], '2026-12-24')]), [a, b] = ['801|01', '801|02'].map(i => s.rows.get(i)); assert.equal(blockStatus([a]).trips.perLoad, null); assert.equal(blockStatus([a, b]).trips.perLoad, 30);
});
test('todo lo que se puede guardar se puede volver a leer: textos largos y nombres vacíos', async () => {
  const sheets = F.bascula(), row = sheets.at(-1).rows[1], i = sheets.at(-1).rows[0].indexOf('Nombre Contratista'); row[i] = 'x'.repeat(900); const r = reviewFile(recognize(sheets).tickets, {current: new Map(), zafra: Z, resolve: (f, l) => resolveLot(state().program, f, l)});
  const l = makeLoad({id: 'a', review: r, zafra: Z, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'}), back = await unpack(await pack({sources, loads: [l], decisions: [dec('bloque', 'b', {name: '', lots: ['801|01'], mixed: false})]}, {createdAt: 'x', device: 'P'})); assert.equal(back.data.loads[0].tickets.length, 7);
});
test('una carga deshecha se puede volver a usar', () => {
  const a = first(), again = {...dec('deshacer', 'a', null, {at: '2026-12-26T13:00:00Z'})}; assert.equal(state([a], [undo('a')]).tickets.size, 0); assert.equal(state([a], [undo('a'), again]).tickets.size, 7);
});
test('al azar: el boleto vigente es el del corte activo más reciente que lo trae', () => {
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let k = 0; k < 150; k++) {
    const loads = [], seenIn = [], off = [];
    for (let i = 0; i < 2 + rnd(6); i++) {
      const date = `2026-12-${20 + rnd(6)}`, rows = Array.from({length: 6}, (_, g) => g).filter(() => rnd(4)).map(g => [100 + g, '2026-12-20', '08:00', '801', '01', 'JC1', 10 + rnd(3)]); if (!rows.length) continue;
      const id = 'L' + i, st = state(loads, off), l = load(id, rows, date, {st, at: `2026-12-27T0${i}:00:00Z`}); loads.push(l); seenIn.push({id, date, i, rows}); if (rnd(3) === 0) off.push(undo(loads[rnd(loads.length)].id));
    }
    const dead = new Set(off.map(d => d.target)), want = {}; for (const s of seenIn.filter(s => !dead.has(s.id)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.i - b.i)) for (const r of s.rows) want[r[0]] = r[6];
    assert.deepEqual(Object.fromEntries([...state(loads, off).tickets.values()].map(t => [t.guide, t.tons])), want, `caso ${k}`);
  }
});
test('corregir un reporte conserva los boletos que ya aportaba, aunque otro los haya reemplazado', () => {
  const a = first(), re = [...F.TICKETS.slice(1), [5001, '2026-12-25', '11:00', '802', '01', 'JCPRU07', 25]], b = load('bb', re, '2026-12-25', {st: state([a]), includeDoubtful: true}), st = state([a, b]); assert.equal(st.tickets.get('5001').tons, 25);
  assert.deepEqual([...holds(b)].sort(), F.TICKETS.map(t => String(t[0])).sort()); const fixed = load('ccc', F.TICKETS, {date: '2026-12-24', incomplete: true}, {st, keep: holds(a)}), s = state([a, b, fixed], [undo('a')]); assert.equal(s.tickets.get('5001').tons, 25, 'manda el más reciente');
  const back = state([a, b, fixed], [undo('a'), undo('bb')]); assert.equal(back.tickets.size, 7); assert.equal(back.tickets.get('5001').tons, 30);
});
test('avance: un grupo inseparable con un lote sin estimación no entra y se informa', () => {
  const lots = F.LOTS.map(r => r[2] === '80109A' ? [...r.slice(0, 6), '-', ...r.slice(7)] : r), own = [src('op', F.operativo(lots)), src('plan', F.plan())], l = load('a', [[1, '2026-12-23', '08:00', '801', '09', 'JC1', 480], [2, '2026-12-23', '09:00', '801', '01', 'JC2', 250]], '2026-12-24');
  const s = compute({sources: own, loads: [l], decisions: [], maestro, zafra: Z}), at = i => s.rows.get(i), j = blockStatus([at('801|09'), at('801|09A')]); assert.deepEqual([j.share, j.diff, j.tons, j.noEstimate], [null, null, 480, {lots: 1, tons: 480, estimated: 330}]);
  const more = blockStatus([at('801|09'), at('801|09A'), at('801|01')]); assert.deepEqual([more.share, more.diff], [.5, -250]);
  const m = compute({sources, loads: [load('a', [[1, '2026-12-23', '08:00', '801', '01', 'JC1', 900]], '2026-12-24')], decisions: [dec('bloque', 'b', {name: 'M', lots: ['801|01', '?|88001'], mixed: true})], maestro, zafra: Z}), b = blockStatus(['801|01', '?|88001'].map(i => m.rows.get(i))); assert.equal(b.share, null); assert.equal(b.noEstimate.tons, 900);
});
test('avance: Montelimar, no aptos y aptitud pendiente sin ingresos no cuentan como faltante', () => {
  const l = load('a', [[1, '2026-12-23', '08:00', '803', '02A', 'JC1', 720]], '2026-12-24'), s = state([l]), b = blockStatus(['803|02A', '803|10', '802|02'].map(i => s.rows.get(i))); assert.deepEqual([b.share, b.diff, b.away], [1, 0, {lots: 2, tons: 5 * 80 + 6 * 40}]); assert.equal(b.current.tons, 720 + 400 + 240);
  const entered = state([load('a', [[1, '2026-12-23', '08:00', '802', '02', 'JC1', 120]], '2026-12-24')]); assert.equal(blockStatus([entered.rows.get('802|02')]).share, .5, 'si trajo caña, cuenta');
  const dry = blockStatus(['803|02A', '802|04'].map(i => s.rows.get(i))); assert.deepEqual([dry.share, dry.diff, dry.away], [1, 0, {lots: 1, tons: 200}], '«Sin Caña» fuera del plan tampoco es un faltante');
});
test('cumplimiento oficial: contra las toneladas del aforo de octubre, y nunca contra uno solo de dos lotes divididos', () => {
  const s = state([load('a', [[1, '2026-12-23', '08:00', '802', '01', 'JC1', 618.5], [2, '2026-12-23', '09:00', '801', '09', 'JC2', 330], [3, '2026-12-23', '10:00', '801', '09A', 'JC3', 12]], '2026-12-24')]), t = s.rows.get('802|01'), d = s.rows.get('801|09'), e = s.rows.get('801|09A');
  // 802|01: 12.37 ha a 55 en octubre; el plan trae solo un tramo (9.91 ha, 594.90 t) y no mide el cumplimiento.
  const o = versus([t], 'octubre'); near(o.tons, 680.35); near(o.share, 618.5 / 680.35); assert.equal(o.tch, 55); assert.equal(versus([t], 'dic').tons, 618.5); near(versus([t], 'optimista').tons, 729.83); assert.deepEqual([versus([t], 'plan').tons, versus([t], 'plan').tch], [594.9, 60], 'el tramo que falta en el plan no cambia el renglón del plan');
  assert.deepEqual([d.share, versus([d], 'octubre').share, versus([d], 'octubre').tons], [1, null, 630]); assert.equal(versus([e], 'octubre').tons, null);
  // 09 y 09A: octubre 9 ha a 70, optimista a 74 y plan a 62 traen un solo renglón; diciembre trae 330 + 120.
  for (const [key, tons] of [['octubre', 630], ['optimista', 666], ['plan', 558], ['dic', 450]]) { const both = versus([d, e], key); assert.equal(both.tons, tons, key); near(both.share, 342 / tons, 'los dos juntos sí se comparan con su renglón: ' + key); }
});
test('octubre, diciembre y el plan conviven: cada total sale de su archivo y ningún lote del aforo se quita del oficial', () => {
  const s = state([first()]), all = [...s.rows.values()], o = versus(all, 'octubre'), d = versus(all, 'dic'), p = versus(all, 'plan'); assert.equal(o.lots, 11); near(o.tons, 5710.35); near(o.area, 95.37); near(o.tch, 5710.35 / 95.37); assert.equal(p.lots, 10); near(p.tons, 6226.9, 'el plan conserva su cuenta, con el intercambio');
  const unfit = ['802|02', '802|03'].map(i => s.rows.get(i)); assert.equal(versus(unfit, 'octubre').tons, 240 + 180, 'los no aptos siguen en el oficial'); assert.equal(versus(unfit, 'dic').tons, null); assert.equal(versus(unfit, 'plan').tons, 440);
  assert.equal(d.tons, 500 + 1170 + 330 + 120 + 618.5 + 0 + 720); assert.equal(o.real, d.real, 'una sola báscula'); near(o.real, [...s.tickets.values()].reduce((n, t) => n + t.tons, 0)); assert.ok(o.share !== d.share);
});
test('la caña de lotes sin referencia se informa aparte y no infla el cumplimiento', () => {
  // El intercambio no tiene aforo; el 802|04 sí lo tiene (5 ha a 40), pero diciembre lo dejó sin caña y el plan no lo programa.
  const s = state([load('a', [...F.TICKETS, [9, '2026-12-24', '09:00', '880', '01', 'JC1', 900], [10, '2026-12-24', '09:00', '802', '04', 'JC2', 70]], '2026-12-24')]), rows = ids => ids.map(i => s.rows.get(i)), o = versus(rows(['801|01', '?|88001']), 'octubre'); assert.equal(o.share, 63.5 / 600); assert.equal(o.diff, 63.5 - 600); assert.deepEqual(o.outside, {lots: 1, tons: 900});
  for (const [key, base] of [['dic', 500], ['plan', 650]]) { const v = versus(rows(['801|01', '802|04']), key); assert.equal(v.share, 63.5 / base, key); assert.deepEqual(v.outside, {lots: 1, tons: 70}, key); } const own = versus(rows(['801|01', '802|04']), 'octubre'); near(own.share, 133.5 / 800); assert.deepEqual(own.outside, {lots: 0, tons: 0});
});
test('pendiente: un lote finalizado ya no espera caña, uno abierto sí', () => {
  const rows = s => ['801|01', '801|02'].map(i => s.rows.get(i)); near(versus(rows(state([first()])), 'octubre').pending, 600 - 63.5 + 1400 - 33.65); const f = versus(rows(state([first()], [dec('estado', '801|01', 'final')])), 'octubre'); near(f.pending, 1400 - 33.65); near(f.diff, 97.15 - 2000, 'la diferencia no cambia');
});
test('desglose: zonas, semanas y frentes suman lo mismo que el total, sin repetir lotes, con cada referencia', () => {
  const s = state([first()]), rows = [...s.rows.values()]; for (const key of ['octubre', 'optimista', 'dic', 'plan']) { const T = versus(rows, key); for (const by of ['zona', 'finca', 'frente', 'semana', 'corte', 'condicion']) { const g = [...groupRows(rows, by).values()]; assert.equal(g.reduce((n, l) => n + l.length, 0), rows.length, by); assert.ok(Math.abs(g.reduce((n, l) => n + (versus(l, key).tons || 0), 0) - T.tons) < 1e-6, by + key); assert.ok(Math.abs(g.reduce((n, l) => n + l.reduce((m, r) => m + (r.tons || 0), 0), 0) - T.real) < 1e-6, by + key); } }
  assert.ok(groupRows(rows, 'zona').get('intercambio').every(r => r.id === '?|88001')); assert.ok(groupRows(rows, 'semana').get(7).some(r => r.id === '801|09A'), 'el lote nuevo acompaña al que tiene semana');
});
test('avance en hectáreas: solo áreas registradas, distinto del avance en toneladas', () => {
  const s = state([first()], [dec('area', '801|01', 2)]), rows = ['801|01', '801|02'].map(i => s.rows.get(i)), a = areaProgress(rows); assert.deepEqual([a.harvested, a.lots, a.missing, a.goal], [2, 1, 1, 30]); near(a.share, 2 / 30); assert.equal(areaProgress([rows[1]]).share, null);
  near(areaProgress(rows, 'dic').share, 2 / 28, 'contra diciembre, sus hectáreas: 10 + 18');
});

test('paquete: la revisión de un tramo viaja, avisa si los equipos decidieron distinto y rechaza un área imposible', async () => {
  const q = state([]).program.lots.get('802|01').tramos[1], d = dec('tramo', q.id, 2.6, {data: {how: 'corregida', file: q.areaInFile, inferred: q.areaInferred, tch: q.tch, tons: q.tons, why: 'Medición inventada'}}), other = {...d, id: 'zz', value: 2.4, at: '2026-12-27T10:00:00.000Z'};
  const back = await unpack(await pack({sources, loads: [], decisions: [d]}, {createdAt: 'x', device: 'P'})); assert.deepEqual(back.data.decisions, JSON.parse(JSON.stringify([d])));
  const m = planMerge({sources: [], loads: [], decisions: [d]}, {sources: [], loads: [], decisions: [other]}, state([]).program.canon); assert.equal(m.conflicts.length, 1); assert.equal(m.conflicts[0].wins, 'theirs');
  for (const value of [0, -1, 'x', 1e9]) await assert.rejects(unpack(await pack({sources, loads: [], decisions: [{...d, value}]}, {createdAt: 'x', device: 'P'})), /no se reconocen/);
});

const closed = (id, ha) => [dec('estado', id, 'final'), dec('area', id, ha, {data: {final: true}})];
test('TCH del bloque: divide solo entre las hectáreas de los lotes que trajeron esa caña', () => {
  const s = state([first()], [...closed('801|01', 2), dec('area', '801|09', 8)]), b = blockStatus(['801|01', '801|09'].map(i => s.rows.get(i))); assert.equal(b.tch.value, 63.5 / 2); assert.equal(b.harvested, 2);
});
test('TCH de una vista: no es final mientras quede algún lote por medir o cerrar; el bloque mezclado completo sí cuenta', () => {
  const s = state([first()], closed('801|01', 2)), one = [s.rows.get('801|01')]; assert.equal(measured(one).tch.confirmed, true); assert.deepEqual(measured([...s.rows.values()]).tch, {value: 31.75, confirmed: false});
  const m = state([first()], [dec('bloque', 'b', {name: 'M', lots: ['801|01', '801|02'], mixed: true}), ...closed('801|01', 10), ...closed('801|02', 20)]), pair = ['801|01', '801|02'].map(i => m.rows.get(i)); assert.ok(Math.abs(measured(pair).tch.value - 97.15 / 30) < 1e-9); assert.equal(measured(pair).tch.confirmed, true); assert.equal(measured([pair[0]]).tch, null);
});
test('hectáreas: lo cosechado sin estimado no infla el avance y la tierra dividida se cuenta una vez', () => {
  const s = state([first()], [dec('area', '?|88001', 5), dec('area', '802|04', 4)]), a = areaProgress(['802|01', '?|88001'].map(i => s.rows.get(i))); assert.equal(a.harvested, 5); assert.equal(a.share, 0, 'el intercambio no tiene aforo');
  const own = ['802|01', '802|04'].map(i => s.rows.get(i)); near(areaProgress(own).share, 4 / 17.37, 'el 802|04 está fuera del plan y sí tiene aforo'); assert.equal(areaProgress(own, 'dic').share, 0); assert.equal(landArea(['801|09', '801|09A'].map(i => s.rows.get(i))), 9); assert.equal(landArea([s.rows.get('801|09A')]), 3);
});
test('plan: dos renglones del mismo lote dan el TCH ponderado; un lote sin finca conocida se agrupa por nombre y código', () => {
  const plan = F.plan(), base = plan[0].rows[4], extra = (code, name, ha, tch, tons) => { const r = base.slice(); Object.assign(r, {4: String(code), 5: name, 9: ha, 10: tch, 11: tons}); return r; }; plan[0].rows.push(extra(80101, base[5], 30, 20, 600), extra(80399, F.FARMS[803], 10, 50, 500));
  const s = compute({sources: [src('op', F.operativo()), src('p2', plan)], loads: [], decisions: [], maestro, zafra: Z}), l = s.program.lots.get('801|01'); assert.deepEqual([l.plan.area, l.plan.tons, l.plan.tch], [40, 1250, 31.25]);
  const farm = groupRows([...s.rows.values()], 'finca').get('803'); assert.ok(farm.some(r => r.lot.code === '80399')); assert.equal(sumReference(farm.map(r => r.lot), 'plan').tons, 1494 + 500); assert.equal(sumReference(farm.map(r => r.lot), 'octubre').tons, 90 + 660 + 630 + 400, 'el plan no agrega estimado oficial');
});
test('reporte: los lotes que báscula no distingue van en un solo renglón y el detalle suma lo mismo que el total', () => {
  const s = state([load('a', [[1, '2026-12-23', '08:00', '801', '09', 'JC1', 30], [2, '2026-12-23', '09:00', '801', '01', 'JC2', 20], [3, '2026-12-23', '10:00', '801', '02', 'JC3', 10]], '2026-12-24')], [dec('bloque', 'b', {name: 'M', lots: ['801|01', '801|02'], mixed: true})]), rows = ['801|01', '801|02', '801|09', '801|09A'].map(i => s.rows.get(i));
  const R = results(rows); assert.deepEqual(R.units.map(u => [u.name, u.tons]), [['Bloque M', 30], ['Lotes 09 y 09A', 30]]); assert.equal(R.all.tons, 60); near(R.units[1].octubre.share, 30 / 630);
});
test('vistas parciales: un bloque incompleto no da sus toneladas a un lote y un bloque sin caña no cuenta como medido', () => {
  const s = state([first()], [dec('bloque', 'b', {name: 'M', lots: ['801|01', '801|02'], mixed: true})]), at = i => s.rows.get(i), R = results([at('801|01'), at('801|09')]), p = R.units.find(u => u.unsettled); assert.deepEqual([p.name, p.tch, p.octubre.tons, p.why], ['Parte de M', null, 600, 'Pendiente de conciliación']);
  const q = state([first()], [...closed('801|01', 2), dec('bloque', 'c', {name: 'N', lots: ['802|01', '802|02'], mixed: true}), dec('area', '802|01', 3), dec('area', '802|02', 3)]), b = measured(['801|01', '802|01', '802|02'].map(i => q.rows.get(i))); assert.deepEqual([b.lots, b.tch.value, b.tch.confirmed], [1, 31.75, false]);
  const a = state([first()], [dec('area', '801|09A', 3)]); assert.equal(areaProgress(['801|09A', '802|01'].map(i => a.rows.get(i))).share, 0); assert.ok(areaProgress(['801|09', '801|09A'].map(i => a.rows.get(i))).share > .3);
});
test('la caña de un lote no apto se conserva entera y aparte del cumplimiento de diciembre', () => {
  const s = state([load('a', [[1, '2026-12-23', '08:00', '802', '02', 'JC1', 120], [2, '2026-12-23', '09:00', '801', '01', 'JC2', 250]], '2026-12-24')]), rows = ['802|02', '801|01'].map(i => s.rows.get(i)), d = versus(rows, 'dic'), o = versus(rows, 'octubre');
  assert.deepEqual([d.real, d.base, d.share, d.outside], [250, 500, .5, {lots: 1, tons: 120}]); assert.deepEqual([o.real, o.base], [370, 240 + 600]); assert.equal(s.rows.get('802|02').tons, 120);
});

const tweak = map => F.TICKETS.map(t => map[t[0]] ? map[t[0]](t) : t), weigh = v => t => [...t.slice(0, 6), v];
test('auditoría de báscula: cada cambio de cada guía, con totales por productor, finca y lote, y el último valor en los cálculos', () => {
  const a = first(), s1 = state([a]), b = load('bb', tweak({5003: weigh(26), 5004: weigh(33.25)}), '2026-12-25', {st: s1}), s2 = state([a, b]);
  const c = load('ccc', tweak({5003: weigh(27), 5004: weigh(33.25), 5006: t => [...t.slice(0, 4), '01', ...t.slice(5)]}), '2026-12-26', {st: s2}), s = state([a, b, c]), rows = auditRows(s, [a, b, c]);
  assert.deepEqual(rows.map(r => [r.guide, r.from, r.to, r.delta, r.date]), [['5003', 26, 27, 1, '2026-12-26'], ['5006', 29, 29, 0, '2026-12-26'], ['5003', 28.5, 26, -2.5, '2026-12-25'], ['5004', 31.25, 33.25, 2, '2026-12-25']]);
  assert.deepEqual(rows[1].other.map(d => [d.label, d.from, d.to]), [['Lote', '02A', '01']]); assert.deepEqual(auditTotal(rows), {n: 4, guides: 3, up: 3, down: -2.5, net: .5});
  assert.deepEqual(auditGroups(rows, 'lote').map(g => [g.farm, g.lot, g.up, g.down, g.net]), [['803', '01', 0, 0, 0], ['801', '01', 1, -2.5, -1.5], ['801', '02', 2, 0, 2]]);
  assert.deepEqual(auditGroups(rows, 'productor').map(g => [g.producer, g.n, g.net]), [['Finca Prueba Tres', 1, 0], ['Finca Prueba Uno', 3, .5]]); assert.deepEqual(auditFilter(rows, {tipo: 'menos', finca: '801', desde: '2026-12-25', hasta: '2026-12-25', q: '5003'}).map(r => r.delta), [-2.5]);
  assert.equal(s.tickets.get('5003').tons, 27); assert.equal(auditRows(s1, [a]).length, 0);
});
test('auditoría de báscula: un respaldo conserva todas las modificaciones, y el cambio lleva la fecha del reporte que lo trajo', async () => {
  const a = first(), s1 = state([a]), b = load('bb', tweak({5003: weigh(26)}), '2026-12-25', {st: s1}), c = load('ccc', tweak({5003: weigh(28.5)}), '2026-12-26', {st: state([a, b])}), before = auditRows(state([a, b, c]), [a, b, c]);
  assert.deepEqual(before.map(r => [r.from, r.to, r.date]), [[26, 28.5, '2026-12-26'], [28.5, 26, '2026-12-25']]);
  const back = (await unpack(await pack({sources: [], loads: [a, b, c], decisions: []}, {createdAt: '2026-12-26T12:00:00Z', device: 'P'}))).data.loads, st = compute({sources, loads: back, decisions: [], maestro, zafra: Z}); assert.deepEqual(auditRows(st, back), before);
  // Se deshace la carga que trajo el cambio; un reporte posterior lo confirma: consta con la fecha del que quedó vigente.
  const d = load('dddd', tweak({5003: weigh(26)}), '2026-12-27', {st: state([a, b])}), undone = [a, b, d]; assert.deepEqual(auditRows(state(undone, [dec('deshacer', 'bb', true)]), undone).map(r => [r.from, r.to, r.date]), [[28.5, 26, '2026-12-27']]);
});
