/* Cosecha por tramos (cuts.js) y estimado comparable: cada resultado se mide contra lo estimado para la tierra que se cosechó, sin tocar la meta. Datos inventados;
   los números de los casos «incendio» y «trabajada» son los del pedido del propietario, sin nombres. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute, haul, arrivals, transport} from '../modules/cosecha/js/metrics.js';
import {results, comparative, season, entries, byFarm} from '../modules/cosecha/js/results.js';
import {projection} from '../modules/cosecha/js/projection.js';
import {onlyDecember} from '../modules/cosecha/js/compare.js';
import {cutTarget, cutData, cutsOf, cutKind} from '../modules/cosecha/js/cuts.js';
import {timeline, story, stateAt, gather, matcher, simulate, local, fromLocal} from '../modules/cosecha/js/evolution.js';
import {ringArea, check as checkSector, tangled, readSector, layers} from '../modules/cosecha/js/sector.js';
import {valid} from '../core/harvest/valid.js';
import {currentDecisions, resolveLot, inAmbito} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import * as F from './cosecha-sinteticos.mjs';

const zafra = '26/27', near = (a, b, m = '', e = 0.006) => assert.ok(a !== null && a !== undefined && Math.abs(a - b) < e, `${m} ${a} ≠ ${b}`), sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
// Un lote de 20.84 ha a 110 TCH y otro de 3.56 ha a 80: las superficies de los dos casos reales.
const crono = (() => { const c = structuredClone(F.cronologico()), base = c.producers[0].details[0], add = (lot, area, tch) => { const d = structuredClone(base); Object.assign(d, {suerte: lot, codLote: '801' + lot, code: '801', area, millingArea: area, inventoryArea: area}); d.forecast = {...d.forecast, tch}; d.forecastOptimistic = {...d.forecastOptimistic, tch: tch + 5}; c.producers[0].details.push(d); }; add('31', 20.84, 110); add('32', 3.56, 80); return c; })();
const maestro = maestroReader(buildMaestroView(crono)).list(), src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, sources = [src('op', F.operativo()), src('plan', F.plan())];
let n = 0; const dec = (type, target, value, data = null) => ({id: 'd' + n++, type, target, value, data, at: new Date(Date.UTC(2026, 11, 25, 12, 0, n)).toISOString(), device: 'P', zafra});
const FIRE = [[30300107, 'JCP036', 22.869], [30300108, 'JCP036', 9.801], [30300109, 'JCP065', 32.54], [30300110, 'JCP082', 33.14, '13:34'], [30300111, 'JCP086', 34.48, '13:34'], [30300112, 'JCP088', 35.4, '15:34'], [30300114, 'JCP087', 20.391, '17:19'], [30300115, 'JCP087', 10, '17:19'], [30300116, 'JCP083', 30.57, '17:19'], [30300117, 'JCP092', 18.631, '17:19'], [30300118, 'JCP092', 10, '17:19'], [30300119, 'JCP059', 27.98, '17:19'], [30300120, 'JCP048', 27.611, '21:03'], [30300121, 'JCP048', 10, '21:03'], [30300113, 'JCP091', 33.53, '22:12']].map(([g, c, t, h = '12:32']) => [g, '2026-12-23', h, '801', '31', c, t]);
const WORKED = [[40300101, 'JCP01', 20, '07:00'], [40300102, 'JCP01', 15.18, '07:00'], [40300103, 'JCP02', 25, '07:00'], [40300104, 'JCP03', 25, '09:00'], [40300105, 'JCP04', 10, '10:00'], [40300106, 'JCP04', 10, '10:00']].map(([g, c, t, h]) => [g, '2026-12-22', h, '801', '32', c, t]);
const LATER = [[30300200, '2026-12-24', '08:00', '801', '31', 'JCP010', 40], [30300201, '2026-12-24', '09:00', '801', '31', 'CB004', 2.5]];
const state = (decisions = [], tickets = [...F.TICKETS, ...FIRE, ...WORKED], since = null) => { const empty = compute({sources, loads: [], decisions, maestro, zafra}), review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return compute({sources, decisions, maestro, zafra, since, loads: [makeLoad({id: 'a', review, zafra, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]}); };
const R = s => results([...s.rows.values()].filter(r => inAmbito(r.lot, 'productores')), {hide: onlyDecember}), of = (r, id) => r.units.filter(u => u.id === id), G = l => l.map(t => String(t[0]));
const whole = (id, ha) => [dec('area', id, ha, {final: true}), dec('estado', id, 'final', {last: null, cut: '2026-12-24', date: '2026-12-24'})], cut = (lot, key, ha, guides, o = {}) => dec('tramo', cutTarget(lot, key), ha, cutData({guides, closed: '2026-12-24', ...o})), fire = (o = {}) => cut('801|31', 'inc', 5.29, G(FIRE), {reason: 'incendio', condition: 'mixta', method: 'manual', opened: '2026-12-23T12:32', ...o});

test('cierre con menos área que la del lote: se compara con lo estimado para esas hectáreas y la meta no cambia', () => {
  const r = R(state(whole('801|31', 5.29))), [u] = of(r, '801|31'), c = comparative(u), before = R(state());
  near(c.area, 5.29); near(c.tchEst, 110); near(c.tEst, 581.9); near(c.tReal, 356.943); near(c.dT, -224.957); near(c.tchReal, 67.4750); near(c.dTch, -42.525); near(c.varTch, -.3866, '', 1e-4); near(c.varTch, c.dT / c.tEst, 'toneladas y TCH dicen lo mismo', 1e-12); near(c.tFull, 2292.4); near(season(r).goal, season(before).goal, 'la meta'); near(r.all.octubre.tons, before.all.octubre.tons);
});
test('un total de varios cierres: su TCH estimado es de las mismas hectáreas que el real, y las dos variaciones concilian', () => {
  const c = comparative(R(state([...whole('801|31', 5.29), ...whole('801|01', 10), ...whole('803|02A', 12)])).final); near(c.tEst, 581.9 + 600 + 660); near(c.area, 27.29); near(c.tchEst, c.tEst / c.area); near(c.tchReal, c.tReal / c.area); near(c.varTch, c.dT / c.tEst, '', 1e-12); near(c.dTch * c.area, c.dT);
  // Las cifras visibles de la captura del 31-Dic: corregir ese solo cierre da el total de la comprobación.
  const est = 13964.2 - 2292.4 + 581.9, real = 13089.73, ha = 230.54; near(est, 12253.7); near(real - est, 836.03); near(est / ha, 53.152, '', .001); near(real / ha, 56.779, '', .001); near(real / est - 1, .0682, '', 1e-4);
});
test('tramo por incendio: aporta su resultado, y el resto del lote sigue pendiente con su estimado', () => {
  const s = state([fire()]), row = s.rows.get('801|31'), r = R(s), [a, b] = of(r, '801|31'), c = comparative(a), w = comparative(b);
  assert.equal(row.state, 'parcial'); assert.deepEqual([a.state, b.state, a.lots, b.lots], ['final', 'pendiente', 0, 1], 'el lote se cuenta una vez'); near(c.tEst, 581.9); near(c.tReal, 356.943); near(c.dT, -224.957); near(w.area, 15.55); near(w.tEst, 1710.5); near(row.cuts.rest, 15.55);
  const Z = season(r), Z0 = season(R(state())); near(Z.goal, Z0.goal, 'meta'); assert.deepEqual([Z.lots.final, Z.lots.partial, Z.lots.cuts], [0, 1, 1]); assert.equal(Z.lots.final + Z.lots.active + Z.lots.pending + Z.lots.partial, Z0.lots.final + Z0.lots.active + Z0.lots.pending + Z0.lots.partial); near(Z.got, Z0.got, 'toneladas'); near(sum(of(r, '801|31'), u => u.octubre.tons), 2292.4); near(sum(of(r, '801|31'), u => u.optimista.tons), 20.84 * 115);
  assert.equal(entries(r.final.units)[0].name, 'Lote 31 · Tramo 1'); assert.equal(entries(r.final.units)[0].sub, 'Incendio · Verde y quemada · Manual'); assert.equal(byFarm(r.final.units)[0].lots, 0);
});
test('lo que entra después no toca el tramo cerrado: queda abierto, se puede cerrar en otro y al final el lote suma todo', () => {
  const all = [...F.TICKETS, ...FIRE, ...WORKED, ...LATER], s = state([fire()], all), r = R(s), [a, b] = of(r, '801|31'); assert.equal(s.rows.get('801|31').state, 'cosecha'); near(comparative(a).tReal, 356.943); near(comparative(b).tReal, 42.5); near(comparative(b).share, 42.5 / 1710.5); assert.equal(b.partial, false);
  const two = [fire(), cut('801|31', 'mec', 15, G(LATER), {method: 'mecanizada', condition: 'verde', opened: '2026-12-24T08:00'})], done = state([...two, dec('estado', '801|31', 'final', {date: '2026-12-24'})], all), q = R(done), U = of(q, '801|31'); assert.deepEqual(U.map(u => [u.state, u.lots, u.name]), [['final', 0, 'Lote 31 · Tramo 1'], ['final', 1, 'Lote 31 · Tramo 2']]);
  const c = comparative({units: U}); near(c.area, 20.29); near(c.tReal, 399.443); near(c.tEst, 20.29 * 110); near(c.tFull, 2292.4, 'lo no cosechado sigue en la meta'); near(season(q).goal, season(R(state())).goal); const e = entries(q.final.units).find(x => x.name === 'Lote 31'); assert.deepEqual(e.kids.map(x => x.name), ['Tramo 1', 'Tramo 2']); near(e.c.tReal, sum(e.kids, x => x.c.tReal)); const row = done.rows.get('801|31'); near(row.tch.value, 399.443 / 20.29); assert.equal(row.tch.confirmed, true);
});
test('un boleto es de un solo tramo, no se admite más tierra que la del lote y lo excluido no queda por cosechar ni baja la meta', () => {
  const s = state([fire(), cut('801|31', 'x', 3, G(FIRE).slice(0, 3), {opened: '2026-12-23T23:00'}), dec('tramo', cutTarget('801|31', 'e'), 2, cutData({kind: 'exclusion', note: 'camino'}))]), C = s.rows.get('801|31').cuts, r = R(s), U = of(r, '801|31'); assert.equal(C.twice.length, 3); near(sum(U, u => u.tons), 356.943, 'sin duplicar'); near(C.rest, 20.84 - 5.29 - 3 - 2); const w = comparative(U.at(-1)); near(w.area, 10.55); near(w.tEst, 1160.5); near(season(r).goal, season(R(state())).goal);
  near(state([cut('801|31', 'y', 25, G(FIRE))]).rows.get('801|31').cuts.over, 4.16);
});
test('área trabajada sin cerrar: rendimiento provisional aparte, sin entrar en el resultado; cerrada, el resto queda disponible', () => {
  const s = state([dec('area', '801|32', 1.86, {final: false}), dec('estado', '801|32', 'cosecha')]), r = R(s), [u] = of(r, '801|32'), c = comparative(u), p = c.prov; assert.equal(r.final.count, 0); near(c.tEst, 284.8); near(c.share, 105.18 / 284.8); near(p.tEst, 148.8); near(p.tchReal, 56.548); near(p.dT, -43.62); near(p.dTch, -23.452); near(p.share, .7069, '', 1e-4); near(p.area / c.area, .5225, '', 1e-4);
  const q = R(state([dec('area', '801|32', 1.86, {final: false}), cut('801|32', 'a', 1.86, G(WORKED), {reason: 'incendio'})])), [a, b] = of(q, '801|32'); near(comparative(a).tEst, 148.8); near(comparative(a).dT, -43.62); near(comparative(b).area, 1.7); near(comparative(b).tEst, 136); assert.equal(comparative(b).worked, null, 'el área escrita antes del cierre no se cuenta otra vez');
});
test('proyección: un tramo cerrado no saca de la cuenta el resto del lote y la meta sigue siendo la oficial', () => {
  const r = R(state([fire()])), P = projection(r), Z = season(r); near(P.goal, Z.goal); near(P.real, 356.943); near(P.doneArea, 5.29); near(P.restArea, Z.area - 5.29); near(P.list[2].tons, 356.943 + Z.goal - 581.9); near(P.list[2].dT, -224.957); near(P.factor, 356.943 / 581.9);
  // Cerrado entero con menos tierra: lo que no se cosechó falta contra la meta, pero no baja el cumplimiento de lo cosechado.
  const Q = projection(R(state(whole('801|31', 5.29)))); near(Q.factor, 356.943 / 581.9); near(Q.goal, Z.goal); near(Q.list[2].dT, 356.943 - 2292.4);
});
test('corregir y anular un tramo agrega registros: vale el último y los anteriores quedan', () => {
  const a = fire(), b = {...fire(), value: 5.4, prev: a.id}, map = currentDecisions([a, b], zafra); near(cutsOf(map).get('801|31')[0].area, 5.4); const c = {...a, id: 'z', value: null, data: null, at: '2026-12-26T00:00:00.000Z', prev: b.id}; assert.equal(cutsOf(currentDecisions([a, b, c], zafra)).size, 0); assert.equal(state([a, b, c]).rows.get('801|31').state, state().rows.get('801|31').state, 'como si no se hubiera cerrado');
});
test('el registro de un tramo tiene la forma que ya aceptan las versiones anteriores y el servicio, también con cientos de boletos y un sector dibujado', () => {
  const guides = Array.from({length: 400}, (_, i) => String(30300000 + i * 7)), geo = Array.from({length: 60}, (_, i) => [-86.02 + i * 1e-4, 11.76 - i * 1e-4]), d = {...dec('tramo', cutTarget('801|31', 'grande'), 12.5, cutData({guides, geo, reason: 'incendio', note: 'n'.repeat(500)})), prev: null}; assert.equal(valid('decisions', d), true); const c = cutsOf(currentDecisions([JSON.parse(JSON.stringify(d))], zafra)).get('801|31')[0]; assert.deepEqual(c.guides.slice().sort(), guides.slice().sort()); assert.equal(c.geo.length, 60); near(c.geo[59][0], geo[59][0], '', 1e-6);
});
test('con cargas mezcladas los tramos no se usan: el resultado sigue siendo del bloque', () => {
  const s = state([dec('bloque', 'b', {name: 'M', lots: ['801|31', '801|32'], mixed: true}), fire()]); assert.equal(s.rows.get('801|31').cuts, null); assert.match(s.rows.get('801|31').notes.join(), /sus tramos no se usan/); near(sum(of(R(s), '801|31'), u => u.tons), 356.943 + 105.18);
});
test('jaulas, carretas y boletos son cosas distintas: 15 boletos son 11 ingresos; una jaula que vuelve cuenta otra vez; el promedio es solo de jaulas', () => {
  const T = l => state([], [...F.TICKETS, ...l]).rows.get('801|31').tickets, h = haul(T(FIRE)); assert.deepEqual([h.jaula.n, h.jaula.tickets, h.n, h.split], [11, 15, 11, 4]); near(h.perCage, 32.449); assert.deepEqual(h.list.filter(a => a.tickets.length > 1).map(a => [a.tickets.map(t => t.guide).join('+'), Math.round(a.tons * 1000) / 1000]), [['30300107+30300108', 32.67], ['30300114+30300115', 30.391], ['30300117+30300118', 28.631], ['30300120+30300121', 37.611]]);
  const mix = haul(T([...FIRE, ...LATER, [30300300, '2026-12-24', '15:00', '801', '31', 'JCP036', 30]])); assert.deepEqual([mix.jaula.n, mix.carreta.n, mix.otro.n], [13, 1, 0]); near(mix.carreta.tons, 2.5); near(mix.perCage, (356.943 + 40 + 30) / 13); assert.deepEqual([transport('JCREQ044'), transport('CB004'), transport('VAG1'), transport('')], ['jaula', 'carreta', 'otro', null]);
  const shared = haul(T(FIRE), a => a.cage === 'JCP036'); near(shared.perCage, (356.943 - 32.67) / 10, 'una carga con caña de otro lote no entra en el promedio'); assert.equal(arrivals([{guide: '1', tons: 5}, {guide: '2', tons: 6}]).length, 2, 'sin transporte no se juntan');
});
/* ---------- Evolución ---------- */
const loadOf = (id, tickets, loadedAt, decisions = []) => { const empty = compute({sources, loads: [], decisions, maestro, zafra}), review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return makeLoad({id, review, zafra, fileName: id, sha256: id, loadedAt, device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'}); };
const at = (list, iso) => list.map((d, i) => ({...d, at: new Date(Date.parse(iso) + i).toISOString()})), input = (decisions, loads) => ({sources, base: [], loads, decisions, maestro, aforo: {}, zafra});
const HISTORY = () => { const D = [...at(whole('801|01', 10), '2026-12-25T10:00:00Z'), ...at(whole('801|31', 5.29), '2026-12-25T11:00:00Z'), ...at(whole('803|02A', 12), '2026-12-25T12:00:00Z'), ...at([dec('estado', '801|01', 'cosecha')], '2026-12-25T13:00:00Z'), ...at(whole('801|01', 10.5), '2026-12-25T14:00:00Z'), ...at([fire(), dec('area', '801|31', null), dec('estado', '801|31', 'cosecha')], '2026-12-26T02:00:00Z')], L = [loadOf('a', [...F.TICKETS, ...FIRE, ...WORKED], '2026-12-25T01:00:00Z'), loadOf('b', [...F.TICKETS.slice(0, 5), [5006, '2026-12-24', '06:40', '803', '02A', 'JCPRU03', 31], ...F.TICKETS.slice(6), ...FIRE, ...WORKED], '2026-12-25T12:30:00Z')]; return input(D, L); };
test('evolución: cada movimiento encadena con el anterior y el último es lo que muestra la pantalla; hacerlo de a pasos da lo mismo que recalcular en cada momento', async () => {
  const I = HISTORY(), T = await timeline(I), S0 = story(T); assert.deepEqual(S0.map(m => m.kind), ['cierre', 'cierre', 'cierre', 'bascula', 'reapertura', 'cierre', 'conversion']); S0.forEach((m, i) => { if (i) near(m.before.tReal, S0[i - 1].after.tReal, 'encadena', 1e-6); });
  for (const m of S0) { const c = compute({...I, decisions: I.decisions.filter(d => d.at <= m.at), loads: I.loads.filter(l => l.loadedAt <= m.at)}), x = comparative(results([...c.rows.values()], {hide: onlyDecember}).final); near(m.after.tReal, x.tReal ?? 0, m.kind, 1e-6); near(m.after.area, x.area ?? 0, m.kind, 1e-6); near(m.after.tEst, x.tEst ?? 0, m.kind, 1e-6); }
});
test('evolución: el impacto de cada cierre es el TCH de después menos el de antes, y se puede consultar cualquier momento', async () => {
  const L = story(await timeline(HISTORY())), two = L[1]; near(two.before.tch, 6.35); near(two.after.tch, (63.5 + 356.943) / 15.29); near(two.impact, two.after.tch - two.before.tch); near(two.tch, 67.475); near(stateAt(L, '2026-12-25T10:30:00Z').area, 10); assert.equal(stateAt(L, '2026-12-24T00:00:00Z').n, 0); assert.equal(stateAt(L, '2026-12-25T10:30:00Z').n, 1);
  const days = gather(L, 'dia'); assert.deepEqual(days.map(g => g.key), ['2026-12-25'], 'el cierre de las 02:00 UTC del 26 es del 25 en Nicaragua'); near(days[0].after.tReal, L.at(-1).after.tReal); assert.equal(local('2026-12-26T02:00:00Z'), '2026-12-25T20:00'); assert.equal(fromLocal('2026-12-25T20:00'), '2026-12-26T02:00:00.000Z');
});
test('evolución filtrada: solo lo que cumple, con sus propios totales; y simular sin un cierre es una resta que no toca nada', async () => {
  const T = await timeline(HISTORY()), one = story(T, matcher({reason: 'incendio'})); assert.equal(one.length, 1); near(one[0].after.area, 5.29); assert.equal(one[0].before.n, 0); const all = T.now, r = all.find(x => x.id === '801|31'), s = simulate(all, new Set([r.key])); near(s.real.tReal - s.sim.tReal, 356.943); near(s.sim.area, s.real.area - 5.29); near(s.dif.tch, s.sim.tch - s.real.tch); near(simulate(all, new Set()).dif.tch, 0); assert.equal(simulate(all, new Set(all.map(x => x.key))).sim.tch, null);
  // Las cifras del pedido: el consolidado de Productores del 31-Dic y sus dos cierres.
  const X = [{key: 'n', area: 5.22, tReal: 162.17, tEst: 261}, {key: 'a', area: 5.29, tReal: 356.943, tEst: 581.9}, {key: 'o', area: 230.54 - 10.51, tReal: 13089.73 - 519.113, tEst: 12253.7 - 842.9}], w = (...k) => simulate(X, new Set(k)).sim.tch; near(simulate(X, new Set()).real.tch, 56.78); near(w('n'), 57.37); near(w('a'), 56.53); near(w('n', 'a'), 57.13);
});
test('sector dibujado: mide, avisa si se sale del lote o pisa otro tramo, y lee GeoJSON y KML; las hectáreas del tramo no cambian', () => {
  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]], lot = {type: 'Polygon', coordinates: [[...sq(-86, 11.7, .004), [-86, 11.7]]]}; near(ringArea(sq(-86, 11.7, .004)), 19.37, '', .02); near(checkSector(sq(-86, 11.7, .002), lot).out, 0); near(checkSector(sq(-85.998, 11.7, .004), lot).out, .5, '', .02); near(checkSector(sq(-86, 11.7, .002), lot, [sq(-86, 11.7, .001)]).over, .25, '', .01);
  assert.equal(tangled([[0, 0], [1, 1], [1, 0], [0, 1]]), true); assert.equal(tangled(sq(0, 0, 1)), false); assert.deepEqual(readSector(JSON.stringify({type: 'FeatureCollection', features: [{type: 'Feature', geometry: lot}]})), sq(-86, 11.7, .004)); assert.deepEqual(readSector('<kml><coordinates>-86,11.7,0 -85.9,11.7,0 -85.9,11.8,0 -86,11.7,0</coordinates></kml>'), [[-86, 11.7], [-85.9, 11.7], [-85.9, 11.8]]); assert.equal(readSector('{'), null); assert.equal(readSector('{"type":"Point","coordinates":[1,2]}'), null);
  const geo = sq(-86, 11.7, .002), row = state([fire({geo})]).rows.get('801|31'); near(row.cuts.corte[0].area, 5.29); const x = layers({row, feature: {geometry: lot}}); assert.deepEqual(x.legend.map(l => l[1]), ['Incendio', 'Pendiente']); assert.equal(x.shapes.length, 2); assert.equal(layers({row: state([fire()]).rows.get('801|31')}), null, 'sin dibujo no se inventa un sector');
});
test('condición y modalidad salen de SIAGRI cuando las trae', () => {
  const t = (...l) => l.map(cutType => ({cutType})); assert.deepEqual(cutKind(t('Manual Quemado', 'Manual Crudo')), {condition: 'mixta', method: 'manual'}); assert.deepEqual(cutKind(t('Mecanico Crudo')), {condition: 'verde', method: 'mecanizada'}); assert.deepEqual(cutKind(t(null, '')), {condition: null, method: null});
});
