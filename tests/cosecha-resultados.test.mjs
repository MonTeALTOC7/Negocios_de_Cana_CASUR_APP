/* Resultado de la cosecha (results.js): estado, avance físico, cumplimiento y resultado productivo no se mezclan. Datos inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute} from '../modules/cosecha/js/metrics.js';
import {results, byFarm, total, tone} from '../modules/cosecha/js/results.js';
import {onlyDecember, compare} from '../modules/cosecha/js/compare.js';
import {executiveBook, fileName} from '../modules/cosecha/js/reports.js';
import {resolveLot, scopeOf} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import * as F from './cosecha-sinteticos.mjs';

const maestro = maestroReader(buildMaestroView(F.cronologico())).list(), zafra = '26/27', near = (a, b, m = '') => assert.ok(a !== null && a !== undefined && Math.abs(a - b) < 0.006, `${m} ${a} ≠ ${b}`);
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, sources = [src('op', F.operativo()), src('plan', F.plan())];
let n = 0; const dec = (type, target, value, data = null) => ({id: 'd' + n++, type, target, value, data, at: `2026-12-25T12:00:${String(n).padStart(2, '0')}Z`, device: 'P'});
/** Cierre como lo guarda la app: área confirmada y estado finalizado con su fecha. */
const close = (id, ha, date = '2026-12-24') => [dec('area', id, ha, {final: true}), dec('estado', id, 'final', {last: null, cut: '2026-12-24', date})];
const state = (decisions = [], tickets = F.TICKETS, since = null) => { const empty = compute({sources, loads: [], decisions, maestro, zafra}), review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return compute({sources, decisions, maestro, zafra, since, loads: [makeLoad({id: 'a', review, zafra, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]}); };
const growers = s => [...s.rows.values()].filter(r => scopeOf(r.lot) === 'productores'), unit = (R, id) => R.units.find(u => u.rows.some(r => r.id === id));

test('un lote finalizado con toda su área: avance físico 100 %, aunque haya rendido menos; la diferencia es déficit, no pendiente', () => {
  const R = results(growers(state(close('801|01', 10)))), u = unit(R, '801|01');   // plan: 10 ha, 65 TCH, 650 t · real 63.50 t
  assert.equal(u.state, 'final'); near(u.physical, 1); near(u.tch.value, 6.35); assert.equal(u.tch.confirmed, true); near(u.official.tchChange, 6.35 - 65); near(u.official.surplus, 63.5 - 650); near(u.official.share, 63.5 / 650); near(u.official.change, 63.5 / 650 - 1);
  assert.equal(u.pending, 0, 'no quedan toneladas por cosechar'); assert.equal(u.closed, '2026-12-24'); assert.equal(tone(u.official.surplus), 'down');
});
test('un lote en cosecha que ya superó su estimación sigue en cosecha, sin pendiente y sin resultado definitivo', () => {
  const R = results(growers(state([], [...F.TICKETS, [6001, '2026-12-23', '09:00', '801', '01', 'JCPRU05', 700]]))), u = unit(R, '801|01');
  assert.equal(u.state, 'cosecha'); near(u.official.share, 763.5 / 650); assert.equal(u.pending, 0); assert.equal(u.tch, null, 'sin área no hay TCH: no se deduce de las toneladas'); assert.equal(u.physical, null); assert.equal(u.why, 'Falta el área cosechada');
});
test('los finalizados se comparan solo con su propia estimación; el TCH consolidado es toneladas ÷ hectáreas', () => {
  const R = results(growers(state([...close('801|01', 10), ...close('803|02A', 12)])));   // 63.5 t en 10 ha y 56 t en 12 ha · oficial 650 y 684 t
  assert.equal(R.final.lots, 2); near(R.final.official.tons, 1334); near(R.final.tons, 119.5); near(R.final.official.surplus, 119.5 - 1334); near(R.final.tch.value, 119.5 / 22); assert.notEqual(Math.round(R.final.tch.value * 100), Math.round((6.35 + 56 / 12) / 2 * 100), 'no es el promedio de los TCH');
  near(R.final.official.tch, 1334 / 22); near(R.final.official.tchChange, 119.5 / 22 - 1334 / 22); assert.equal(R.final.tch.confirmed, true); assert.equal(R.final.pending, 0);
  // El lote todavía en cosecha y los pendientes no entran en el resultado de los finalizados, pero sí en el plan.
  assert.equal(R.active.lots, 1); near(R.active.tons, 33.65); near(R.active.pending, 1500 - 33.65); near(R.plan.official.tons, 5236.9); near(R.plan.tons, 153.15); near(R.plan.pending, R.active.pending + R.pending.pending); near(R.done.tons, 153.15);
  const farms = byFarm(R.final.units); assert.deepEqual(farms.map(f => [f.name, f.lots]), [['Finca Prueba Tres', 1], ['Finca Prueba Uno', 1]]); near(farms.reduce((n, f) => n + f.official.surplus, 0), R.final.official.surplus);
});
test('área cosechada menor que la oficial: finalizado, avance físico parcial y superficie sin cosechar; el plan no cambia', () => {
  const R = results(growers(state(close('801|01', 4)))), u = unit(R, '801|01'); assert.equal(u.state, 'final'); near(u.physical, .4); near(u.uncut, 6); near(u.official.area, 10); near(u.official.tons, 650); near(u.tch.value, 63.5 / 4); near(u.official.tchChange, 63.5 / 4 - 65);
});
test('sin área confirmada el TCH es provisional; sin área no hay TCH; finalizado sin área avisa', () => {
  let u = unit(results(growers(state([dec('area', '801|01', 10)]))), '801|01'); assert.equal(u.tch.confirmed, false); assert.equal(u.provisional, true); assert.equal(u.why, 'Provisional');
  const R = results(growers(state([dec('estado', '801|01', 'final')]))); u = unit(R, '801|01'); assert.equal(u.state, 'final'); assert.equal(u.tch, null); assert.equal(u.physical, null); assert.equal(R.final.noArea, 1); near(R.final.official.surplus, 63.5 - 650);
});
test('un lote cerrado sin entregas produjo cero: su estimación entera es déficit, en su renglón y en el total', () => {
  const R = results(growers(state([dec('estado', '802|01', 'final', {date: '2026-12-24'})]))), u = unit(R, '802|01'); assert.equal(u.state, 'final'); assert.equal(u.tons, null); assert.equal(u.harvested, null); near(u.official.surplus, -594.9); near(u.official.change, -1); near(R.final.official.surplus, -594.9); assert.equal(R.final.under, 1);
});
test('cargas mezcladas: un solo resultado para el bloque, sin repartir toneladas; a medias queda por conciliar', () => {
  const mix = dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true}), s = state([mix, ...close('801|01', 10), ...close('801|02', 20)]), R = results(growers(s)), u = unit(R, '801|01');
  assert.equal(u.lots, 2); assert.equal(u.name, 'Bloque Mezcla'); near(u.tons, 97.15); near(u.tch.value, 97.15 / 30); near(u.official.tons, 2150); assert.equal(R.units.filter(x => x.rows.some(r => r.farm === '801' || r.lot.farm === '801')).reduce((n, x) => n + (x.tons || 0), 0), 97.15);
  const half = results(growers(s).filter(r => r.id !== '801|02')), h = unit(half, '801|01'); assert.equal(h.unsettled, true); assert.equal(h.tch, null); assert.equal(h.why, 'Pendiente de conciliación');
});
test('caña que entra después del cierre: el resultado se actualiza y el lote lo avisa', () => {
  const tickets = [...F.TICKETS, [6002, '2026-12-24', '20:00', '801', '01', 'JCPRU05', 40]], s = state([dec('area', '801|01', 10, {final: true}), dec('estado', '801|01', 'final', {last: '2026-12-21T09:00', cut: '2026-12-24', date: '2026-12-21'})], tickets), u = unit(results(growers(s)), '801|01');
  assert.equal(u.state, 'final'); assert.equal(u.late, true); near(u.tons, 103.5); near(u.tch.value, 10.35); assert.equal(u.closed, '2026-12-21');
});
test('estimación en cero o lote fuera del plan: se cuenta lo real, sin porcentaje ni división por cero', () => {
  const R = results(growers(state([], [...F.TICKETS, [6003, '2026-12-23', '09:00', '802', '04', 'JCPRU05', 20], [6004, '2026-12-23', '10:00', '803', '01', 'JCPRU06', 15]])));   // 802|04: sin caña, fuera del plan · 803|01: 3 ha y 30 TCH
  const out = unit(R, '802|04'); assert.equal(out.official, null); near(out.tons, 20); assert.equal(out.pending, 0); near(R.plan.tons, 188.15); assert.ok(Number.isFinite(R.plan.official.share));
  assert.equal(total([]).official, null); assert.equal(total([]).tons, null); assert.equal(tone(null), 'same'); assert.equal(tone(0.001), 'same'); assert.equal(tone(2), 'up');
});
test('con entregas fuera del filtro de fechas no hay TCH, y el estado no cambia', () => {
  const d = close('801|01', 10), a = unit(results(growers(state(d))), '801|01'), b = unit(results(growers(state(d, F.TICKETS, '2026-12-21'))), '801|01'); assert.equal(b.state, a.state); assert.equal(b.tch, null); near(b.tons, 28.5); assert.equal(b.pending, 0);
});
test('un lote finalizado fuera del plan no mejora el resultado de los demás: su caña se informa aparte', () => {
  const R = results(growers(state([...close('801|01', 10), ...close('802|04', 5)], [...F.TICKETS, [6003, '2026-12-23', '09:00', '802', '04', 'JCPRU05', 200]]))), f = R.final;
  near(f.tons, 263.5, 'la caña recibida se cuenta toda'); near(f.official.surplus, 63.5 - 650, 'el déficit es solo de lo estimado'); near(f.official.share, 63.5 / 650); near(f.physical, 1, 'la tierra fuera del plan no es avance'); near(f.official.tchChange, 6.35 - 65);
  assert.deepEqual([f.extra.lots, f.extra.tons], [1, 200]); assert.equal(unit(R, '801|01').official.surplus, f.official.surplus);
});
test('con el filtro de entregas un lote en cosecha no pasa a pendiente', () => {
  const R = results(growers(state([], F.TICKETS, '2026-12-23'))), u = unit(R, '801|01'); assert.equal(u.tons, null, 'sin entregas en esas fechas'); assert.equal(u.state, 'cosecha'); assert.ok(!R.pending.units.includes(u));
});
test('«por cosechar» es el mismo en la pantalla y en los reportes, también con un lote cerrado sin entregas', () => {
  for (const d of [[], [dec('estado', '802|01', 'final', {last: null, cut: '2026-12-24', date: '2026-12-24'})], close('801|01', 10)]) { const rows = growers(state(d)); near(compare(rows).plan.pending, results(rows).plan.pending, `con ${d.length} decisiones`); }
});
test('un bloque mezclado con un lote fuera del plan no se mide contra la estimación del otro', () => {
  const mix = dec('bloque', 'b9', {name: 'Mz', lots: ['801|01', '802|04'], mixed: true}), rows = growers(state([mix], [...F.TICKETS, [6003, '2026-12-23', '09:00', '802', '04', 'JCPRU05', 200]])), R = results(rows), u = unit(R, '801|01');
  assert.equal(u.official.apart, true); assert.deepEqual([u.official.share, u.official.surplus, u.physical], [null, null, null]); near(R.plan.extra.tons, 263.5); near(R.plan.pending, compare(rows).plan.pending);
});
test('con el filtro de entregas un finalizado no muestra un déficit que no es suyo, y una unidad no cambia de estado', () => {
  for (const since of ['2026-12-21', '2026-12-23']) { const R = results(growers(state(close('801|01', 10), F.TICKETS, since))), u = unit(R, '801|01'); assert.equal(u.state, 'final'); assert.deepEqual([u.official.surplus, u.official.change, R.final.official.surplus, R.final.under], [null, null, null, 0], since); }
  const tk = [...F.TICKETS, [6005, '2026-12-20', '10:00', '801', '09A', 'JCPRU06', 100]], d = [dec('division', '801|09', 'separados'), ...close('801|09', 6)], a = results(growers(state(d, tk))), b = results(growers(state(d, tk, '2026-12-22')));
  assert.equal(unit(b, '801|09').state, unit(a, '801|09').state); assert.equal(b.final.lots, a.final.lots);
});
test('«En cosecha» decidido por una persona cuenta aunque no haya entregas; el TCH de un conjunto con lotes abiertos no es definitivo', () => {
  const R = results(growers(state([dec('estado', '802|01', 'cosecha', {last: null, cut: '2026-12-24'})]))); assert.equal(unit(R, '802|01').state, 'cosecha');
  const P = results(growers(state(close('801|01', 10)))); assert.equal(P.final.tch.confirmed, true); assert.equal(P.plan.tch.confirmed, false);
});
test('reporte oficial: el lote que existe solo en el reestimado no se nombra ni se cuenta, y su caña sigue en el renglón del plan', () => {
  const s = state([], [...F.TICKETS, [6005, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 300]]), rows = growers(s), off = results(rows, {hide: onlyDecember}), all = results(rows), u = unit(off, '801|09');
  assert.equal(u.name, 'Lote 09'); assert.equal(u.lots, 1); near(u.official.share, 300 / 558); assert.equal(unit(all, '801|09').name, 'Lotes 09 y 09A'); assert.equal(off.plan.lots + 1, all.plan.lots); near(off.plan.tons, all.plan.tons);
});
test('Excel ejecutivo: hoja de resumen, encabezados fijos y el reestimado solo si se pide', () => {
  globalThis.window = globalThis; vm.runInThisContext(fs.readFileSync(new URL('../modules/cosecha/vendor/xlsx.bundle.js', import.meta.url), 'utf8')); const X = globalThis.XLSX;
  const s = state([...close('801|01', 10), ...close('803|02A', 12)]), rows = growers(s), m = {title: 'Productores', zafra, cut: s.cut, at: '2026-12-26T12:00:00Z', note: ''}, tickets = rows.flatMap(r => r.tickets);
  const read = withDic => { const bytes = executiveBook(results(rows, {hide: withDic ? null : onlyDecember}), {...m, withDic}, X, {tickets}), wb = X.read(new Uint8Array(bytes), {type: 'array'}), z = X.CFB.read(new Uint8Array(bytes), {type: 'array'}); return {wb, frozen: z.FullPaths.filter((p, i) => /worksheets\/sheet\d+\.xml$/.test(p) && new TextDecoder().decode(new Uint8Array(z.FileIndex[i].content)).includes('state="frozen"')).length, text: wb.SheetNames.map(n => JSON.stringify(X.utils.sheet_to_json(wb.Sheets[n], {header: 1}))).join('\n')}; };
  const a = read(false), b = read(true); assert.deepEqual(a.wb.SheetNames, ['Resumen', 'En cosecha', 'Finalizadas', 'Lotes', 'Báscula']); assert.deepEqual(b.wb.SheetNames, [...a.wb.SheetNames, 'Reestimado Dic.']); assert.equal(a.frozen, 4); assert.doesNotMatch(a.text, /reest|diciembre|09A/i); assert.match(b.text, /Reestimado Dic\. \(no oficial\) t/);
  const R = results(rows, {hide: onlyDecember}), fin = X.utils.sheet_to_json(a.wb.Sheets.Finalizadas), tot = fin.at(-1), lots = X.utils.sheet_to_json(a.wb.Sheets.Lotes); assert.equal(fin.length, 3); near(tot['Real t'], R.final.tons); near(tot['Variación t'], R.final.official.surplus); near(tot['TCH real'], R.final.tch.value);
  near(lots.slice(0, -1).reduce((n, r) => n + (r['Oficial t'] || 0), 0), 5236.9); near(lots.at(-1)['Real t'], 153.15); assert.equal(X.utils.sheet_to_json(a.wb.Sheets['Báscula']).length, tickets.length + 1); assert.match(JSON.stringify(X.utils.sheet_to_json(a.wb.Sheets.Resumen, {header: 1})), /Cosechas finalizadas/);
  assert.equal(fileName({...m, withDic: false, hasDic: true}, 'Estatus'), 'Estatus_Productores_24-Dic-2026'); assert.match(fileName({...m, withDic: true, hasDic: true, partial: true}, 'Estatus'), /_seleccion_con_reestimado_/);
});
