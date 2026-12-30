/* Proyección de cierre (projection.js) y comparativo ejecutivo: las mismas toneladas, áreas y estimados de results.js, sin contar nada dos veces. Datos inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute} from '../modules/cosecha/js/metrics.js';
import {results, comparative, season, byZone} from '../modules/cosecha/js/results.js';
import {onlyDecember} from '../modules/cosecha/js/compare.js';
import {projection, projectionNotes, scenarios, goalName} from '../modules/cosecha/js/projection.js';
import {resolveLot, inAmbito, scopeOf, AMBITOS} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import * as F from './cosecha-sinteticos.mjs';

const zafra = '26/27', near = (a, b, m = '', e = 0.006) => assert.ok(a !== null && a !== undefined && Math.abs(a - b) < e, `${m} ${a} ≠ ${b}`), sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; };
let n = 0; const dec = (type, target, value, data = null) => ({id: 'd' + n++, type, target, value, data, at: new Date(Date.UTC(2026, 11, 25, 12, 0, n)).toISOString(), device: 'P'}), close = (id, ha) => [dec('area', id, ha, {final: true}), dec('estado', id, 'final', {last: null, cut: '2026-12-24', date: '2026-12-24'})];
const world = (crono, op, plan) => { const maestro = maestroReader(buildMaestroView(crono)).list(), sources = [src('op', op), src('plan', plan)]; return (decisions = [], tickets = F.TICKETS, since = null) => { const empty = compute({sources, loads: [], decisions, maestro, zafra}), review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return compute({sources, decisions, maestro, zafra, since, loads: [makeLoad({id: 'a', review, zafra, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]}); }; };
const state = world(F.cronologico(), F.operativo(), F.plan()), Z = F.cuatroZonas(), company = world(Z.maestro, Z.operativo, Z.plan), rowsIn = (s, k) => [...s.rows.values()].filter(r => inAmbito(r.lot, k)), R = (rows, ref = 'octubre') => results(rows, {hide: ref === 'dic' ? null : onlyDecember}), [A, B, C] = [0, 1, 2];

test('las tres cuentas dan los valores de comprobación de la gerencia (29-Dic-2026 15:57, Todo CASUR)', () => {
  const x = scenarios({tReal: 29463.36, area: 489.5, tEst: 30550}, [{area: 9101.68 - 489.5, tons: 561658.27 - 30550, got: 0}]);
  near(x.list[A].tons, 547836.72, 'escenario 1', 0.5); near(x.list[B].tons, 541680.52, 'escenario 2', 0.5); near(x.list[C].tons, 560571.63, 'escenario 3'); near(x.goal, 561658.27); near(x.area, 9101.68); near(x.list[C].dT, 29463.36 - 30550); near(x.list[C].change, 560571.63 / 561658.27 - 1, '', 1e-9); for (const s of x.list) near(s.tch, s.tons / 9101.68);
});
test('productores: cada escenario sale de sus lotes; lo ya ingresado está adentro y es el mínimo de cada lote', () => {
  const s = state([...close('801|01', 10), ...close('803|02A', 12)]), r = R(rowsIn(s, 'productores')), P = projection(r);   // reales 119.5 t en 22 ha contra 1,260 t · 801|02 lleva 33.65 t
  const open = r.units.filter(u => u.state !== 'final' && u.octubre), tch = 119.5 / 22, f = 119.5 / 1260; near(P.real, 119.5); near(P.tch, tch); near(P.factor, f); near(P.goal, 5710.35); near(P.restTons, 5710.35 - 1260); near(P.area, 95.37);
  const by = g => 119.5 + sum(open, u => Math.max(g(u), u.tons || 0)); near(P.list[A].tons, by(u => u.octubre.area * tch)); near(P.list[B].tons, by(u => u.octubre.tons * f)); near(P.list[C].tons, 119.5 + 5710.35 - 1260); assert.equal(P.out, null); assert.equal(P.list[C].raised, 0);
  // La báscula del lote abierto no se suma aparte: con el estimado cumplido, el total es lo real más lo que falta estimar.
  near(P.list[C].dT, 119.5 - 1260); assert.equal(comparative(r.final).tchReal, P.tch, 'el mismo TCH ponderado del informe');
});
test('un lote abierto que ya superó su estimado no baja de lo ingresado, en ningún escenario', () => {
  const s = state(close('803|02A', 12), [...F.TICKETS, [6001, '2026-12-23', '09:00', '801', '01', 'JCPRU05', 700]]), P = projection(R(rowsIn(s, 'productores')));   // 801|01: 763.5 t contra 600
  near(P.list[C].tons, 56 + (5710.35 - 660 - 600) + 763.5); assert.deepEqual(P.list.map(x => x.raised >= 1), [true, true, true]); assert.match(projectionNotes(P).join(' '), /Donde ya ingresó más de lo proyectado se toma lo ingresado/);
});
test('cargas mezcladas: el mínimo y la proyección son del bloque, no de cada lote', () => {
  const mix = dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true}), t = [...F.TICKETS, [6001, '2026-12-23', '09:00', '801', '01', 'JCPRU05', 700]], one = projection(R(rowsIn(state([mix, ...close('803|02A', 12)], t), 'productores')));   // 797.15 t del bloque contra 2,000: no supera, aunque el 01 sí
  assert.equal(one.list[C].raised, 0); near(one.list[C].tons, 56 + 5710.35 - 660);
});
test('sin finalizados no hay TCH ni cumplimiento: datos insuficientes, y no se inventan; sin estimado, ninguno', () => {
  const P = projection(R(rowsIn(state(), 'productores'))); assert.deepEqual(P.list.map(x => x.tons === null), [true, true, false]); near(P.list[C].tons, 5710.35); near(P.list[C].dT, 0); assert.match(projectionNotes(P)[0], /Todavía no hay resultados finalizados/);
  const s = state([], [...F.TICKETS, [6003, '2026-12-23', '09:00', '880', '01', 'JCPRU05', 200]]), x = projection(R([s.rows.get('?|88001')])); assert.deepEqual(x.list.map(q => q.tons), [null, null, null]); assert.equal(x.out.lots, 1); near(x.out.tons, 200);
});
test('un estimado ausente no vale cero: su lote queda afuera y se dice; un finalizado sin área confirmada, también', () => {
  const s = state([...close('801|01', 10), dec('estado', '803|02A', 'final')], [...F.TICKETS, [6003, '2026-12-23', '09:00', '880', '01', 'JCPRU05', 200]]), rows = [...rowsIn(s, 'productores'), s.rows.get('?|88001')], P = projection(R(rows));
  near(P.goal, 5710.35 - 660); near(P.real, 63.5); assert.equal(P.out.lots, 2); near(P.out.tons, 256); assert.match(projectionNotes(P).join(' '), /Cobertura parcial: 2 lotes sin estimado o sin resultado comparable quedan afuera \(256\.00 Ton ingresadas y 660\.00 Ton estimadas\)/); assert.equal(goalName(P, 'Estimado oficial'), 'Estimado oficial de los lotes incluidos', 'la meta ya no es el estimado de todo el ámbito'); assert.equal(goalName(projection(R(rowsIn(s, 'productores').filter(r => r.id !== '803|02A'))), 'Estimado oficial'), 'Estimado oficial');
});
test('un lote cerrado con menos área no deja superficie por cosechar: lo restante es solo de los lotes abiertos', () => {
  const P = projection(R(rowsIn(state(close('801|01', 4)), 'productores'))); near(P.doneArea, 4); near(P.restArea, 95.37 - 10); near(P.area, 95.37 - 6); near(P.tch, 63.5 / 4);
});
test('un lote cerrado sin entregas cuenta como cero, igual que en los resultados, y se dice', () => {
  const P = projection(R(rowsIn(state([...close('801|01', 10), dec('estado', '802|01', 'final', {date: '2026-12-24'})]), 'productores'))); near(P.tch, 63.5 / 22.37); near(P.idle.area, 12.37); assert.equal(P.idle.lots, 1); assert.match(projectionNotes(P).join(' '), /1 lote se cerró sin entregas \(12\.37 ha\): cuenta como cero/);
});
test('con un filtro de entregas no hay proyección', () => {
  const P = projection(R(rowsIn(state(close('801|01', 10), F.TICKETS, '2026-12-22'), 'productores'))); assert.equal(P.blocked, true); assert.ok(P.list.every(s => s.tons === null)); assert.match(projectionNotes(P)[0], /mostrá todas las entregas/);
});
test('ámbitos: Todo CASUR es la suma de CASUR y Productores, CASUR la de sus tres zonas, y el intercambio queda afuera', () => {
  const closed = ['811|01', '821|01', '831|02', '801|01'], s0 = company([], F.TICKETS_ZONAS), s = company(closed.flatMap(id => { const r = s0.rows.get(id); return r?.lot.app ? close(id, r.lot.app.area) : []; }), F.TICKETS_ZONAS), at = k => R(rowsIn(s, k)), all = at('todo'), own = at('casur'), growers = at('productores');
  assert.ok(own.final.lots >= 2 && growers.final.lots === 1, 'hay finalizados en los dos lados'); assert.deepEqual(AMBITOS.todo.zones.slice().sort(), ['centro', 'norte', 'productores', 'sur']);
  for (const k of ['octubre', 'optimista']) { const [T, C1, P1] = [all, own, growers].map(r => comparative(r.final, k)), zones = byZone(own.final.units).map(z => comparative(z, k)); for (const f of ['area', 'tReal', 'tEst', 'lots']) { near(T[f], C1[f] + P1[f], f); near(C1[f], sum(zones, z => z[f]), 'zonas ' + f); }
    near(T.tchReal, T.tReal / T.area); near(season(all, k).goal, season(own, k).goal + season(growers, k).goal);
    const [x, y, z] = [all, own, growers].map(r => projection(r, k)); near(x.goal, y.goal + z.goal); near(x.real, y.real + z.real); near(x.list[C].tons, y.list[C].tons + z.list[C].tons, 'el escenario 3 suma'); }
  assert.ok(all.units.every(u => u.zone !== 'intercambio') && [...s.rows.values()].some(r => scopeOf(r.lot) === 'intercambio'), 'hay intercambio y no entra');
});
test('la proyección no escribe en los resultados ni cambia ningún estimado', () => {
  const r = R(rowsIn(state(close('801|01', 10)), 'productores')), was = JSON.stringify([comparative(r.final), r.all, r.units.map(u => u.octubre)]); for (const k of ['octubre', 'optimista']) projection(r, k); assert.equal(JSON.stringify([comparative(r.final), r.all, r.units.map(u => u.octubre)]), was);
});
test('Excel: siempre trae el detalle por lote y la hoja de bloques, y nunca la proyección, se pida lo que se pida', async () => {
  const {executiveBook} = await import('../modules/cosecha/js/reports.js'), box = {}; box.window = box.globalThis = box; vm.createContext(box); vm.runInContext(fs.readFileSync(new URL('../modules/cosecha/vendor/xlsx.bundle.js', import.meta.url), 'utf8'), box); const X = box.XLSX || box.window.XLSX;
  const mix = dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true}), s = state([mix, ...close('801|01', 10), ...close('801|02', 20)]), rows = rowsIn(s, 'productores'), read = extra => { const w = X.read(new Uint8Array(executiveBook(R(rows), {title: 'P', zafra, cut: s.cut, note: '', blocks: s.blocks, ...extra}, X, {tickets: rows.flatMap(q => q.tickets)})), {type: 'array'}); return w.SheetNames.map(m => [m, X.utils.sheet_to_json(w.Sheets[m], {header: 1, defval: ''})]); }, plain = read({});
  assert.ok(['Detalle por lote', 'Detalle por bloque'].every(m => plain.some(x => x[0] === m))); for (const extra of [{proj: true}, {full: false}, {kids: false}, {kids: true}]) assert.equal(JSON.stringify(read(extra)), JSON.stringify(plain)); assert.doesNotMatch(JSON.stringify(plain), /[Pp]royecci|escenario/);
});
