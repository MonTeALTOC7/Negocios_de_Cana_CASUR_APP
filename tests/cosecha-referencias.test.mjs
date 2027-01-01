/* Regla de la zafra 26/27: el estimado oficial es el aforo de octubre. El optimista y el reestimado de diciembre se eligen, ninguna fuente completa a otra y
   el plan de cosecha solo programa. Ámbitos: Productores = zona 5, CASUR = zonas 1, 2 y 3, Todo CASUR = las cuatro; el intercambio va aparte.
   Primero, el escenario inventado de cuatro zonas con cifras hechas a mano; después, los datos publicados contra una cuenta hecha sin el motor. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute, versus, landArea} from '../modules/cosecha/js/metrics.js';
import {compare, compareBy, compareUnits, curve, conciliation, choices, effective, lotChange, KINDS} from '../modules/cosecha/js/compare.js';
import {results, comparative, entries, season} from '../modules/cosecha/js/results.js';
import {resolveLot, reference, sumReference, scopeOf, inAmbito, outOfPlan, offPlan, unitedBy, AMBITOS, OFFICIAL, REFERENCES} from '../core/harvest/program.js';
import {maestroSources, referenceDate} from '../core/harvest/maestro-source.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import * as F from './cosecha-sinteticos.mjs';

const zafra = '26/27', near = (a, b, m = '') => assert.ok(typeof a === 'number' && Math.abs(a - b) < 0.006, `${m} ${a} ≠ ${b}`), sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), SOURCES = [...REFERENCES, 'plan'];
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, listOf = crono => maestroReader(buildMaestroView(crono)).list();
let n = 0; const dec = (type, target, value, data = null) => ({id: 'd' + n++, type, target, value, data, at: new Date(Date.UTC(2026, 11, 25, 12, 0, n)).toISOString(), device: 'P'}), close = (id, ha) => [dec('area', id, ha, {final: true}), dec('estado', id, 'final', {last: null, cut: '2026-12-24', date: '2026-12-24'})];
/** El escenario de cuatro zonas ya calculado. `edit` recibe {maestro, plan, operativo} antes de armarlo; `drop` deja afuera un archivo. */
const state = ({decisions = [], tickets = F.TICKETS_ZONAS, drop = '', edit = x => x, ...options} = {}) => {
  const z = F.cuatroZonas(options); edit(z); const args = {sources: [src('op', z.operativo), src('plan', z.plan)].filter(s => s.id !== drop), decisions, maestro: listOf(z.maestro), zafra, aforo: {date: '2026-10-25'}}, empty = compute({...args, loads: []});
  const review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return compute({...args, loads: [makeLoad({id: 'a', review, zafra, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]});
};
const every = s => [...s.rows.values()], within = (s, k) => every(s).filter(r => inAmbito(r.lot, k)), of = (s, k, ref) => { const x = sumReference(within(s, k).map(r => r.lot), ref); return [x.lots, x.area, x.tons]; }, same = (got, [lots, area, tons], m) => { assert.equal(got[0], lots, m + ' lotes'); near(got[1], area, m + ' ha'); tons === null ? assert.equal(got[2], null, m) : near(got[2], tons, m + ' t'); };

/* A mano, en t. Octubre: Sur 710 + 200 = 910 en 15 ha · Centro 496 + 360 = 856 en 12 · Norte 996 + 270 = 1,266 en 18 · CASUR 3,032 en 45 · Productores 5,710.35 en 95.37.
   Optimista: 990 + 896 + 1,362 = 3,248 · 6,091.83. Plan: 830 + 836 + 960 = 2,626 en 35.50 ha · 5,236.90 en 82.91. Diciembre: solo productores, 3,458.50 en 64.37. */
const HAND = {
  productores: {octubre: [11, 95.37, 5710.35], optimista: [11, 95.37, 6091.83], dic: [7, 64.37, 3458.5], plan: [9, 82.91, 5236.9]},
  casur: {octubre: [6, 45, 3032], optimista: [6, 45, 3248], dic: [0, 0, null], plan: [5, 35.5, 2626]},
  todo: {octubre: [17, 140.37, 8742.35], optimista: [17, 140.37, 9339.83], dic: [7, 64.37, 3458.5], plan: [14, 118.41, 7862.9]}};

test('los datos inventados distinguen las cuatro fuentes: ninguna confusión pasa inadvertida', () => {
  const lots = every(state()).map(r => r.lot), twin = []; for (const l of lots) { const seen = SOURCES.map(k => reference[k](l)?.tch).filter(v => v !== undefined); if (new Set(seen).size !== seen.length) twin.push(l.id); }
  assert.deepEqual(twin, ['803|01'], 'solo ese lote repite octubre en el plan (30 TCH), y diciembre lo pone en cero');
  for (const k of Object.keys(HAND)) { const t = SOURCES.map(r => HAND[k][r][2]).filter(v => v !== null); assert.equal(new Set(t).size, t.length, k); }
});
test('cada referencia y el plan, por separado, en los tres ámbitos', () => { const s = state(); for (const k of Object.keys(HAND)) for (const ref of SOURCES) same(of(s, k, ref), HAND[k][ref], `${k} · ${ref}`); assert.equal(OFFICIAL, 'octubre'); assert.deepEqual(REFERENCES, ['octubre', 'optimista', 'dic']); });
test('ninguna fuente completa a otra: al que le falta un dato le queda sin dato', () => {
  const s = state(), have = id => SOURCES.filter(k => reference[k](s.program.lots.get(id))); assert.deepEqual(Object.fromEntries(['811|01', '811|02', '811|09', '801|09A', '802|02', '802|04', '803|05', '803|10', '?|88001'].map(i => [i, have(i).join()])), {
    '811|01': 'octubre,optimista,plan', '811|02': 'octubre,optimista', '811|09': 'plan', '801|09A': 'dic', '802|02': 'octubre,optimista,plan', '802|04': 'octubre,optimista', '803|05': 'octubre,optimista,plan', '803|10': 'octubre,optimista', '?|88001': 'plan'});
  // Un lote sin su optimista no toma octubre; uno sin aforo no toma el plan, aunque traiga optimista.
  const m = state({edit: z => { const at = (f, l) => z.maestro.producers.find(p => p.code === f).details.find(d => d.suerte === l); at('811', '01').forecastOptimistic = null; at('821', '01').forecast = null; }}); same(of(m, 'casur', 'optimista'), [4, 27, 3248 - 770 - 544], 'optimista'); same(of(m, 'casur', 'octubre'), [5, 37, 3032 - 496], 'octubre'); same(of(m, 'casur', 'plan'), HAND.casur.plan, 'plan');
  // Un aforo o un optimista de otra zafra no estiman esta.
  const old = state({edit: z => z.maestro.producers.flatMap(p => p.details).forEach(d => { if (d.forecastOptimistic) d.forecastOptimistic.season = '25/26'; })}); assert.equal(of(old, 'todo', 'optimista')[2], null); same(of(old, 'todo', 'octubre'), HAND.todo.octubre, 'octubre');
});
test('el oficial no sale de las columnas de octubre del archivo de diciembre, sino del aforo publicado', () => {
  const s = state({edit: z => { z.operativo = F.operativo(F.LOTS.map(l => l[2] === 80101 ? [...l.slice(0, 4), 99, ...l.slice(5)] : l)); }}), l = s.program.lots.get('801|01'); assert.equal(l.oct.tch, 99); assert.equal(reference.octubre(l).tch, 60); same(of(s, 'productores', 'octubre'), HAND.productores.octubre, 'octubre');
});

test('ámbitos: Productores y CASUR parten Todo CASUR, también en lo recibido, los cierres y los pendientes', () => {
  assert.deepEqual(Object.entries(AMBITOS).map(([k, a]) => [k, a.name, a.hint, a.zones.length]), [['productores', 'Productores', 'Zona 5', 1], ['casur', 'CASUR', 'Zonas 1, 2 y 3', 3], ['todo', 'Todo CASUR', 'Zonas 1, 2, 3 y 5', 4]]);
  const s = state({decisions: [...close('801|01', 10), ...close('831|02', 6)]}), [p, c, t] = ['productores', 'casur', 'todo'].map(k => within(s, k)); assert.deepEqual([p, c, t].map(l => l.length), [12, 7, 19]); assert.ok(!p.some(r => c.includes(r))); assert.deepEqual(new Set([...p, ...c]), new Set(t));
  for (const ref of REFERENCES) { const [a, b, all] = [p, c, t].map(l => compare(l, {ref})); for (const f of [x => x.lots, x => x.est.lots, x => x.est.area, x => x.est.tons, x => x.official.tons, x => x.real.tons, x => x.est.pending, x => x.closed.lots, x => x.change?.tons]) near((f(a) || 0) + (f(b) || 0), f(all) || 0, ref); }
  const [a, b, all] = [p, c, t].map(l => results(l)); for (const f of [R => R.final.lots, R => R.active.lots, R => R.pending.lots, R => R.all.tons, R => R.final.octubre.tons, R => R.pending.octubre.tons]) near(f(a) + f(b), f(all)); near(b.all.tons, 35.5 + 24.8 + 27.1); near(a.all.tons, 153.15); near(all.all.tons, 240.55);
});
test('las zonas de un ámbito suman su total, y cada una da lo suyo', () => {
  const by = Object.fromEntries(compareBy(within(state(), 'todo'), 'zona').map(g => [g.key, [g.est.lots, g.est.area, g.est.tons]])); assert.deepEqual(Object.keys(by).sort(), ['centro', 'norte', 'productores', 'sur']); same(by.sur, [2, 15, 910], 'sur'); same(by.centro, [2, 12, 856], 'centro'); same(by.norte, [2, 18, 1266], 'norte'); same(by.productores, HAND.productores.octubre, 'productores');
});
test('el intercambio y lo que no tiene zona quedan fuera de los tres ámbitos, y se cuentan aparte: nada se pierde', () => {
  // La finca 811 pierde su zona en el Maestro: el 811|01 y el 811|09 la toman del plan; el 811|02, que nadie programó, queda sin zona.
  const s = state({edit: z => { const f = z.maestro.producers.find(p => p.code === '811'); f.zone = null; for (const d of f.details) d.zona = null; }, tickets: [...F.TICKETS_ZONAS, [5130, '2026-12-24', '14:00', '811', '02', 'JCPRU19', 7]]}), out = every(s).filter(r => !inAmbito(r.lot, 'todo'));
  assert.deepEqual(out.map(r => [r.id, scopeOf(r.lot), r.tons]).sort(), [['811|02', 'otros', 7], ['?|88001', 'intercambio', 12]]); same(of(s, 'casur', 'octubre'), [5, 40, 3032 - 200], 'casur'); near(sumReference(out.map(r => r.lot), 'octubre').tons, 200, 'lo que falta en los ámbitos está afuera, a la vista');
  assert.equal(within(s, 'todo').length + out.length, every(s).length); near(sum(every(s), r => r.tons) + 9.3, sum([...s.tickets.values()], t => t.tons), 'lo recibido está en una fila o sin conciliar'); assert.equal(s.unmatched.size, 1);
});
test('la caña de intercambio no pertenece a la zona que le ponga el archivo, no tiene estimado y no lleva déficit', () => {
  for (const exchange of ['Vecina', '5-Productores', '3-Norte', null]) {
    const s = state({exchange}), r = s.rows.get('?|88001'); assert.equal(scopeOf(r.lot), 'intercambio', String(exchange)); assert.ok(Object.keys(AMBITOS).every(k => !inAmbito(r.lot, k)));
    for (const k of Object.keys(HAND)) for (const ref of SOURCES) same(of(s, k, ref), HAND[k][ref], `${exchange} ${k} ${ref}`);
    const c = compare([r]); assert.deepEqual([c.est.tons, c.est.share, c.est.diff, c.est.pending, c.real.tons, c.est.out], [null, null, null, null, 12, 12]); near(versus([r], 'plan').tons, 990, 'lo programado se ve aparte'); assert.equal(results([r]).all.under, 0); assert.deepEqual(choices([r]), []);
  }
});

test('TCH de un conjunto: toneladas entre hectáreas, nunca el promedio de los TCH', () => {
  const s = state(), rows = within(s, 'casur'), t = 3032 / 45; near(t, 67.38); assert.ok(Math.abs((71 + 40 + 62 + 90 + 83 + 45) / 6 - t) > 2, 'el promedio de los lotes da 65.17'); assert.ok(Math.abs((910 / 15 + 856 / 12 + 1266 / 18) / 3 - t) > .05, 'y el de las zonas, 67.44');
  for (const got of [sumReference(rows.map(r => r.lot), 'octubre').tch, compare(rows).est.tch, results(rows).all.octubre.tch, season(results(rows)).tch, comparative({units: results(rows).units}).tchEst]) assert.ok(Math.abs(got - t) < 1e-9);
  for (const [ref, tons, ha] of [['optimista', 9339.83, 140.37], ['dic', 3458.5, 64.37], ['plan', 7862.9, 118.41]]) assert.ok(Math.abs(sumReference(within(s, 'todo').map(r => r.lot), ref).tch - tons / ha) < 1e-6, ref); assert.equal(sumReference([s.program.lots.get('811|01')], 'octubre').tch, 71, 'un solo lote da su propio TCH');
});
test('cambiar de referencia no cambia pesajes, estados, áreas ni qué lotes van juntos', () => {
  const s = state({decisions: [...close('801|01', 10), dec('area', '801|02', 4), dec('bloque', 'b1', {name: 'Mezcla', lots: ['811|01', '811|02'], mixed: true}), dec('bloque', 'b2', {name: 'Par', lots: ['801|01', '801|02'], mixed: false})]}), rows = within(s, 'todo'), R = results(rows), was = JSON.stringify(R.units.map(u => [u.id, u.state, u.tons, u.harvested]));
  const view = ref => { const c = compare(rows, {ref}), real = x => [x.tReal, x.state, x.lots, x.first, x.last]; return JSON.stringify({real: c.real, closed: c.closed.lots, official: c.official.tons, units: compareUnits(rows, undefined, undefined, {ref}).map(u => [u.key, u.name, u.real.tons, u.rows.length]), zones: compareBy(rows, 'zona', {ref}).map(g => [g.key, g.real.tons]), list: entries(R.units, s.blocks, ref).map(e => [e.id, e.name, e.tickets, real(e.c), e.kids.map(k => [k.name, k.c.tReal])]), got: season(R, ref).got, lots: season(R, ref).lots, tch: comparative(R.units.find(u => u.id === '801|01'), ref).tchReal}); };
  const base = view(OFFICIAL); for (const ref of REFERENCES) assert.equal(view(ref), base, ref); assert.equal(JSON.stringify(results(rows).units.map(u => [u.id, u.state, u.tons, u.harvested])), was); assert.notEqual(compare(rows, {ref: 'dic'}).est.tons, compare(rows).est.tons, 'lo que cambia es el estimado');
});
test('el plan no toca el estimado: con otro plan, o sin ninguno, cambian las semanas y no las cifras', () => {
  const bump = z => { for (const r of z.plan[0].rows.slice(4)) { r[0] += 2; r[1] += 14; r[2] = 'F9'; r[9] *= 2; r[10] *= 3; r[11] *= 6; } }, view = s => { const rows = within(s, 'todo'); return JSON.stringify([REFERENCES.map(ref => { const c = compare(rows, {ref}); return [c.est, c.official, c.change, c.real, c.closed]; }), rows.map(r => [r.id, r.state, r.tons]).sort(), season(results(rows)).left]); };
  const a = state(), b = state({edit: bump}), none = state({drop: 'plan'}); assert.equal(view(b), view(a), 'con otro plan'); assert.notEqual(b.program.lots.get('811|01').front, a.program.lots.get('811|01').front); near(of(b, 'casur', 'plan')[2], 2626 * 6); assert.equal(of(none, 'todo', 'plan')[2], null);
  for (const k of Object.keys(HAND)) for (const ref of REFERENCES) same(of(none, k, ref), HAND[k][ref], `sin plan ${k} ${ref}`);
});

test('qué se puede elegir: diciembre solo con productores, y lo que no vale vuelve al oficial', () => {
  const s = state(), at = (...ids) => ids.map(i => s.rows.get(i)); assert.deepEqual(['productores', 'casur', 'todo'].map(k => choices(within(s, k)).join()), ['octubre,optimista,dic', 'octubre,optimista', 'octubre,optimista']);
  assert.deepEqual(choices(at('801|01')), ['octubre', 'optimista', 'dic']); assert.deepEqual(choices(at('803|05')), ['octubre', 'optimista'], 'diciembre no trae ese lote'); assert.deepEqual(choices(at('801|01', '811|01')), ['octubre', 'optimista']); assert.deepEqual(choices([]), []);
  assert.deepEqual([effective('dic', within(s, 'productores')), effective('dic', within(s, 'casur')), effective('dic', within(s, 'todo')), effective('optimista', within(s, 'casur')), effective('octubre', []), effective('plan', within(s, 'todo')), effective('oficial', within(s, 'todo')), effective(undefined, within(s, 'todo'))], ['dic', 'octubre', 'octubre', 'optimista', 'octubre', 'octubre', 'octubre', 'octubre']);
  const plain = state({edit: z => z.maestro.producers.flatMap(p => p.details).forEach(d => { d.forecastOptimistic = null; })}); assert.deepEqual(choices(within(plain, 'casur')), ['octubre'], 'una generación sin optimista no lo ofrece');
});
test('un diciembre que trae un lote de otra zona no se ofrece ahí, y no mueve el oficial', () => {
  const s = state({trap: true}), r = s.rows.get('831|01'); assert.equal(r.lot.inDecember, true); assert.deepEqual(choices([r]), ['octubre', 'optimista']); for (const k of ['casur', 'todo']) { assert.ok(!choices(within(s, k)).includes('dic'), k); same(of(s, k, 'octubre'), HAND[k].octubre, k); } same(of(s, 'productores', 'dic'), HAND.productores.dic, 'productores');
});
test('fuera del plan: tiene estimado oficial y nadie lo programó; solo se dice cuando hay un plan de verdad', () => {
  const ids = p => [...p.lots.values()].filter(l => outOfPlan(l, p)).map(l => l.id).sort(), s = state(); assert.deepEqual(ids(s.program), ['802|04', '803|10', '811|02', '831|02']); near(sum(['802|04', '803|10', '811|02', '831|02'], i => reference.octubre(s.program.lots.get(i)).tons), 200 + 400 + 200 + 270); assert.deepEqual([...s.program.lots.values()].filter(l => offPlan(l, s.program)).map(l => l.id).sort(), ['802|04', '811|02', '831|02'], 'al 803|10 lo programa Montelimar'); assert.deepEqual(ids(state({drop: 'plan'}).program), []);
  const view = buildMaestroView(F.cuatroZonas().maestro), own = compute({base: maestroSources(view), loads: [], decisions: [], maestro: maestroReader(view).list(), zafra}); assert.equal(own.program.parts.plan.source.derived, true); assert.deepEqual(ids(own.program), [], 'lo deducido de Cronológico trae todos los lotes');
});
test('la curva es la del plan de cosecha: no cambia con el estimado y deja a la vista lo que nadie programó', () => {
  const s = state(), end = rows => curve(rows, {start: s.program.start, cut: '2026-12-24'}); for (const k of Object.keys(HAND)) near(end(within(s, k)).points.at(-1).cumPlan, HAND[k].plan[2], k);
  const c = end(within(s, 'casur')), at = w => c.points.find(p => p.week === w)?.plan; assert.deepEqual([1, 2, 3, 4, 5].map(at), [740, 472, 364, 90, 960]); near(c.points[0].cumReal, 87.4); near(HAND.casur.octubre[2] - sum(within(s, 'casur').filter(r => outOfPlan(r.lot, s.program)), r => reference.octubre(r.lot).tons), 710 + 496 + 360 + 996);
});
test('conciliación: cada lote cae en una sola clase, con sus cuatro fuentes al lado', () => {
  const kinds = s => { const o = {}; for (const x of conciliation(s.program)) (o[x.kind] ||= []).push(x.lot.id); for (const k of Object.keys(o)) { assert.ok(KINDS[k], k); o[k].sort(); } return o; }, all = conciliation(state().program);
  assert.deepEqual(kinds(state()), {ajuste: ['801|01', '802|01', '803|01', '803|02A'], area: ['801|02'], division: ['801|09', '801|09A'], noapta: ['802|02', '802|03'], sincana: ['802|04'], sin: ['803|05', '811|01', '821|01', '821|02', '831|01'], sinplan: ['811|02', '831|02'], montelimar: ['803|10'], sinoct: ['811|09', '?|88001']});
  for (const k of Object.keys(HAND)) for (const ref of SOURCES) { const own = all.filter(x => inAmbito(x.lot, k)); near(sum(own, x => x[ref]?.tons), HAND[k][ref][2] || 0, k + ref); } assert.ok(all.filter(x => ['sin', 'sinplan', 'sinoct'].includes(x.kind)).every(x => x.change === null && x.dic === null)); near(sum(all, x => x.change), 3458.5 - 4680.35);
  // Igual que octubre, nuevo (diciembre lo trae y no tenía aforo) y dejado fuera de molienda por otro motivo.
  const lots = [...F.LOTS.map(l => l[2] === 80101 ? [...l.slice(0, 6), 60, ...l.slice(7)] : l[2] === 80204 ? [...l.slice(0, 7), 'Baja rentabilidad', null, null] : l), [803, '20', 80320, 0, 0, 2, 50, 'Molienda', null, null]], x = kinds(state({edit: z => { z.operativo = F.operativo(lots); }})); assert.deepEqual([x.igual, x.nuevo, x.fuera], [['801|01'], ['803|20'], ['802|04']]);
});
test('zafra: la caña sin estimado se ve en lo recibido y no infla el avance; el saldo tampoco se achica con ella', () => {
  // 811|09 está en el plan y no es de molienda: 40 t recibidas que no tienen con qué compararse.
  const s = state({tickets: [...F.TICKETS_ZONAS, [5110, '2026-12-24', '13:00', '811', '09', 'JCPRU16', 40]]}), R = results(within(s, 'casur')), Z = season(R), L = season(R, OFFICIAL, 9.3); near(Z.goal, 3032); near(Z.got, 127.4); near(Z.counted, 87.4); near(Z.extra, 40); near(Z.share * 100, 87.4 / 3032 * 100); near(Z.left, 3032 - 87.4); near(L.got, 136.7); near(L.extra, 49.3); assert.deepEqual([L.share, L.left], [Z.share, Z.left]);
  const c = compare(within(s, 'casur'), {loose: 9.3}); near(c.real.tons, 136.7); near(c.est.real, 87.4); near(c.est.out, 40); assert.ok(Math.abs(c.est.share - Z.share) < 1e-12, 'el tablero y el informe dicen lo mismo'); near(season(results(within(s, 'todo'))).goal, 8742.35);
  const D = season(results(within(s, 'productores')), 'dic'); near(D.goal, 3458.5); near(D.counted, 153.15); const none = season(results(within(s, 'casur')), 'dic'); assert.deepEqual([none.goal, none.share, none.left], [null, null, null], 'sin diciembre no hay meta: no es cero');
});
test('un lote dividido, en cada referencia: el renglón de antes cubre a los dos y la tierra se cuenta una vez', () => {
  const s = state({tickets: [...F.TICKETS_ZONAS, [5120, '2026-12-23', '08:00', '801', '09', 'JCPRU17', 200], [5121, '2026-12-23', '09:00', '801', '09A', 'JCPRU18', 100]]}), pair = ['801|09', '801|09A'].map(i => s.rows.get(i)), lots = s.program.lots;
  for (const [ref, ha, tons] of [['octubre', 9, 630], ['optimista', 9, 666], ['plan', 9, 558], ['dic', 9, 450]]) { const v = versus(pair, ref); near(v.area, ha, ref); near(v.tons, tons, ref); near(v.share, 300 / tons, ref); assert.deepEqual(pair.map(r => unitedBy(r.lot, ref, lots)), ref === 'dic' ? [[], []] : [['801|09A'], ['801|09']], ref); if (ref !== 'dic') assert.equal(versus([pair[0]], ref).share, null, 'uno solo no se compara: ' + ref); }
  near(versus([pair[0]], 'dic').share, 200 / 330, 'en diciembre cada lote tiene lo suyo'); near(landArea(pair), 9);
});

/* ---------- Datos publicados ----------
   Totales de cronologico.json calculados aparte, sin este motor (generación 2026.12.26-aforo.1103): [lotes, ha, t]. Si se publica otra generación, se recalculan. */
const crono = JSON.parse(fs.readFileSync(new URL('../modules/produccion/data/cronologico.json', import.meta.url), 'utf8')), view = buildMaestroView(crono), real = compute({base: maestroSources(view), loads: [], decisions: [], maestro: maestroReader(view).list(), aforo: {date: view.aforoDate, season: view.estimateSeason}, zafra: view.estimateSeason}), P = real.program;
const PUBLISHED = {
  sur: {octubre: [230, 1900.3, 136159.82], optimista: [230, 1900.3, 146219.08], dic: [0, 0, null], plan: [232, 1873.72, 145953.81]},
  centro: {octubre: [228, 2490.02, 147651.81], optimista: [228, 2490.02, 158748.01], dic: [0, 0, null], plan: [228, 2490.02, 158748.01]},
  norte: {octubre: [284, 3152.32, 188741.94], optimista: [284, 3152.32, 200358.94], dic: [0, 0, null], plan: [222, 2529.91, 156641.54]},
  productores: {octubre: [204, 1559.04, 89104.7], optimista: [204, 1559.04, 92562.37], dic: [193, 1450, 75014.63], plan: [204, 1557.49, 92466.58]},
  casur: {octubre: [742, 7542.64, 472553.57], optimista: [742, 7542.64, 505326.03], dic: [0, 0, null], plan: [682, 6893.65, 461343.36]},
  todo: {octubre: [946, 9101.68, 561658.27], optimista: [946, 9101.68, 597888.4], dic: [193, 1450, 75014.63], plan: [886, 8451.14, 553809.94]}}, TCH = {sur: 71.65, centro: 59.3, norte: 59.87, productores: 57.15, casur: 62.65, todo: 61.71};
test('datos publicados: cada referencia y el plan, en los tres ámbitos y por zona', () => {
  assert.equal(view.dataVersion, '2026.12.26-aforo.1103', 'con otra generación hay que rehacer estas cifras'); assert.equal(referenceDate(P, 'octubre'), '2026-10-12');
  const part = k => every(real).filter(r => AMBITOS[k] ? inAmbito(r.lot, k) : scopeOf(r.lot) === k).map(r => r.lot); for (const [k, want] of Object.entries(PUBLISHED)) for (const ref of SOURCES) { const x = sumReference(part(k), ref); same([x.lots, x.area, x.tons], want[ref], `${k} · ${ref}`); if (ref === 'octubre') near(x.tch, TCH[k], 'TCH ' + k); }
  near(P.totals.plan.tons, 603499.02, 'todo el plan, con el intercambio'); const mean = sum(part('todo'), l => reference.octubre(l)?.tch) / 946; near(mean, 61.03, 'promedio simple'); assert.ok(Math.abs(mean - TCH.todo) > .5, 'no es el TCH del conjunto');
});
test('datos publicados: el tablero, el informe y la curva cierran con las mismas cifras', () => {
  for (const k of Object.keys(AMBITOS)) { const rows = within(real, k), R = results(rows); near(compare(rows).est.tons, PUBLISHED[k].octubre[2], k); near(R.all.octubre.tons, PUBLISHED[k].octubre[2], k); near(R.pending.octubre.tons, PUBLISHED[k].octubre[2], 'nada recibido: todo está por cosechar'); near(season(R, 'optimista').goal, PUBLISHED[k].optimista[2], k); near(curve(rows, {start: P.start}).points.at(-1).cumPlan, PUBLISHED[k].plan[2], k); near(sum(compareBy(rows, 'finca'), g => g.est.tons), PUBLISHED[k].octubre[2], k); }
  assert.deepEqual(['productores', 'casur', 'todo'].map(k => choices(within(real, k)).length), [3, 2, 2]);
});
test('datos publicados: los lotes que una fuente trae y otra no quedan contados, sin rellenarlos', () => {
  const lots = every(real).map(r => r.lot), size = (l, ref) => { const x = sumReference(l, ref); return [x.lots, x.area, x.tons]; }, bare = lots.filter(l => outOfPlan(l, P)); same(size(bare, 'octubre'), [62, 621.4, 40989.05], 'con aforo y sin plan'); assert.ok(bare.every(l => scopeOf(l) === 'norte')); assert.equal(sumReference(bare, 'plan').tons, null);
  const swap = lots.filter(l => scopeOf(l) === 'intercambio'); same(size(swap, 'plan'), [50, 551.44, 49689.08], 'intercambio'); for (const ref of REFERENCES) assert.equal(sumReference(swap, ref).tons, null, 'el intercambio no tiene ' + ref); assert.ok(lots.every(l => inAmbito(l, 'todo') || scopeOf(l) === 'intercambio' || !reference.octubre(l)), 'ningún estimado oficial queda fuera de los ámbitos');
  same(size(lots.filter(l => l.plan && !l.app && scopeOf(l) !== 'intercambio'), 'plan'), [2, 3.08, 184.8], 'investigación: programada, sin aforo de molienda');
  const own = lots.filter(l => inAmbito(l, 'productores')), left = own.filter(l => l.app && !reference.dic(l)); same(size(left, 'octubre'), [12, 85.09, 3505.2], 'con aforo y sin diciembre'); assert.ok(left.every(l => l.withheld)); same(size(own.filter(l => !l.app && reference.dic(l)), 'dic'), [1, 2.29, 114.5], 'solo en diciembre');
  const both = own.filter(l => l.app && reference.dic(l)); same(size(both, 'octubre'), [192, 1473.95, 85599.5], 'comunes, octubre'); same(size(both, 'dic'), [192, 1447.71, 74900.13], 'comunes, diciembre'); const c = compare(within(real, 'productores'), {ref: 'dic'}).change; near(c.tons, 75014.63 - 89104.7); near(c.area, 1450 - 1559.04);
  const low = lots.filter(l => l.app && reference.optimista(l).tch < l.app.tch); same(size(low, 'octubre'), [3, 32.42, 2086.23], 'optimista menor que octubre'); same(size(low, 'optimista'), [3, 32.42, 1725.69], 'optimista menor que octubre');
});
test('datos publicados: el 88001 es de productores y cada fuente conserva su cifra', () => {
  const l = P.lots.get(P.byCode.get('88001')); assert.equal(scopeOf(l), 'productores'); for (const [ref, tch, tons] of [['octubre', 35, 159.95], ['optimista', 37, 169.09], ['dic', 20, 91.4], ['plan', 37, 169.09]]) { const e = reference[ref](l); near(e.area, 4.57, ref); assert.equal(e.tch, tch, ref); near(e.tons, tons, ref); }
  near(lotChange(l).now.tons - lotChange(l).was.tons, -68.55);
});
test('datos publicados: el 609 se dividió; octubre, el optimista y el plan cuentan sus 7.82 ha una vez, y diciembre las reparte', () => {
  const pair = ['6|09', '6|09A'].map(i => real.rows.get(i)); assert.deepEqual(pair.map(r => r.lot.code), ['609', '609A']); for (const [ref, tons, lots] of [['octubre', 469.2, 1], ['optimista', 484.84, 1], ['plan', 484.84, 1], ['dic', 446.3, 2]]) { const x = sumReference(pair.map(r => r.lot), ref); same([x.lots, x.area, x.tons], [lots, 7.82, tons], ref); assert.equal(versus([pair[0]], ref).share, ref === 'dic' ? 0 : null, ref); near(versus(pair, ref).tons, tons, ref); }
  assert.deepEqual(pair.map(r => reference.dic(r.lot)).map(e => [e.area, e.tch]), [[5.53, 60], [2.29, 50]]); assert.equal(reference.octubre(pair[1].lot), null); near(landArea(pair), 7.82); near(compare(pair, {ref: 'dic'}).change.tons, 446.3 - 469.2);
});
