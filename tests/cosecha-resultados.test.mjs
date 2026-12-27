/* Resultado de la cosecha (results.js): estado, avance físico, cumplimiento y resultado productivo no se mezclan. Datos inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute} from '../modules/cosecha/js/metrics.js';
import {results, byFarm, total, tone, comparative, delivered, entries, season} from '../modules/cosecha/js/results.js';
import {onlyDecember, compare, totalNotes} from '../modules/cosecha/js/compare.js';
import {executiveBook, fileName} from '../modules/cosecha/js/reports.js';
import {resolveLot, scopeOf} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import * as F from './cosecha-sinteticos.mjs';

const maestro = maestroReader(buildMaestroView(F.cronologico())).list(), zafra = '26/27', near = (a, b, m = '') => assert.ok(a !== null && a !== undefined && Math.abs(a - b) < 0.006, `${m} ${a} ≠ ${b}`);
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, sources = [src('op', F.operativo()), src('plan', F.plan())];
let n = 0; const dec = (type, target, value, data = null) => ({id: 'd' + n++, type, target, value, data, at: new Date(Date.UTC(2026, 11, 25, 12, 0, n)).toISOString(), device: 'P'});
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
const book = () => { globalThis.window = globalThis; if (!globalThis.XLSX) vm.runInThisContext(fs.readFileSync(new URL('../modules/cosecha/vendor/xlsx.bundle.js', import.meta.url), 'utf8')); return globalThis.XLSX; };
/** Lee una hoja del Excel: encabezado en la fila 4 (doble si agrupa columnas), datos y total. Las columnas se nombran «grupo + rótulo». */
const sheet = (X, wb, name) => { const A = X.utils.sheet_to_json(wb.Sheets[name], {header: 1, defval: ''}), two = A[3].includes('TCH'); let group = ''; const keys = A[3].map((top, c) => { const low = two ? A[4][c] : ''; if (!low) { group = ''; return top; } if (top) group = top; return group + ' ' + low; }), rows = A.slice(two ? 5 : 4).map(r => Object.fromEntries(keys.map((k, c) => [k, r[c]]))), at = rows.findIndex(r => /^TOTAL/.test(r[keys[0]])); return {top: A.slice(0, 3).map(r => r[0]), keys, rows: at < 0 ? rows : rows.slice(0, at), total: rows[at]}; };
const NUM = ['Área (ha)', 'TCH Estimado', 'TCH Real', 'TCH Diferencia', 'TONELADAS Estimadas', 'TONELADAS Reales', 'TONELADAS Diferencia', 'Variación % TCH'], same = (r, want, msg) => want.forEach((v, i) => assert.ok(Math.abs(r[NUM[i]] - v) < 1e-9, `${msg} · ${NUM[i]}: ${r[NUM[i]]} ≠ ${v}`));
test('Excel de cosecha: el resultado es solo de los finalizados, lo demás va en su hoja, y el reestimado cambia el estimado sin quitar el oficial', () => {
  const X = book(), s = state([...close('801|01', 10), ...close('803|02A', 12)]), rows = growers(s), m = {title: 'Productores', zafra, cut: s.cut, hour: '18:05', at: '2026-12-26T12:00:00Z', note: '', blocks: []}, tickets = rows.flatMap(r => r.tickets);
  const read = withDic => { const bytes = executiveBook(results(rows, {hide: withDic ? null : onlyDecember}), {...m, withDic}, X, {tickets}), wb = X.read(new Uint8Array(bytes), {type: 'array'}), z = X.CFB.read(new Uint8Array(bytes), {type: 'array'}); return {wb, frozen: z.FullPaths.filter((p, i) => /worksheets\/sheet\d+\.xml$/.test(p) && new TextDecoder().decode(new Uint8Array(z.FileIndex[i].content)).includes('state="frozen"')).length, text: wb.SheetNames.map(n => JSON.stringify(X.utils.sheet_to_json(wb.Sheets[n], {header: 1}))).join('\n')}; };
  const a = read(false), b = read(true), SHEETS = ['Resumen', 'Por finca', 'Detalle', 'En cosecha', 'Pendientes', 'Báscula']; assert.deepEqual(a.wb.SheetNames, SHEETS); assert.deepEqual(b.wb.SheetNames, SHEETS); assert.equal(a.frozen, 6); assert.equal(b.frozen, 6);
  assert.doesNotMatch(a.text, /reest|diciembre|09A/i); assert.match(a.text, /Datos de báscula al 24-Dic-2026 18:05 · Estimado: oficial/); assert.match(b.text, /Estimado: Reestimado Dic\./); assert.doesNotMatch(a.text + b.text, /parcial|no oficial/i);
  // 801|01: 63.50 t en 10 ha contra 650 t a 65 · 803|02A: 56.00 t en 12 ha contra 684 t a 57. El total es Σt ÷ Σha de los mismos lotes.
  const fin = sheet(X, a.wb, 'Detalle'); assert.deepEqual(fin.rows.map(r => [r.Finca, r.Lote]), [['Finca Prueba Tres', '02A'], ['Finca Prueba Uno', '01']]); same(fin.rows[0], [12, 57, 56 / 12, 56 / 12 - 57, 684, 56, -628, 56 / 12 / 57 - 1], '803|02A'); same(fin.rows[1], [10, 65, 6.35, -58.65, 650, 63.5, -586.5, 6.35 / 65 - 1], '801|01'); same(fin.total, [22, 1334 / 22, 119.5 / 22, 119.5 / 22 - 1334 / 22, 1334, 119.5, -1214.5, 119.5 / 1334 - 1], 'total');
  const farms = sheet(X, a.wb, 'Por finca'); assert.deepEqual(farms.rows.map(r => [r.Finca, r.Lotes]), [['Finca Prueba Tres', 1], ['Finca Prueba Uno', 1]]); same(farms.total, NUM.map(k => fin.total[k]), 'el consolidado es el del detalle');
  const act = sheet(X, a.wb, 'En cosecha'); assert.deepEqual(act.rows.map(r => [r.Finca, r.Lote, r['Área (ha)'], r['TCH estimado'], r['Toneladas estimadas'], r['Toneladas recibidas']]), [['Finca Prueba Uno', '02', 20, 75, 1500, 33.65]]); near(act.rows[0]['% recibido'], 33.65 / 1500); assert.ok(!act.keys.some(k => /TCH real|Diferencia|Variación/.test(k)), 'un lote en cosecha no lleva resultado');
  const R = results(rows, {hide: onlyDecember}), wait = sheet(X, a.wb, 'Pendientes'); near(wait.total['Toneladas estimadas'], 5236.9 - 2834); near(wait.rows.reduce((n, r) => n + (r['Toneladas estimadas'] || 0), 0), 5236.9 - 2834); near(R.plan.official.tons, 5236.9);
  const sum = Object.fromEntries(X.utils.sheet_to_json(a.wb.Sheets.Resumen, {header: 1, defval: ''}).slice(3).filter(r => r[0]).map(r => [r[0], r[1]])); near(sum['Diferencia toneladas'], -1214.5); near(sum['Meta oficial'], 5236.9);
  // Con el reestimado: 500 t a 50 y 720 t a 60; lo real no cambia y las toneladas oficiales quedan al lado.
  const dic = sheet(X, b.wb, 'Detalle'); same(dic.rows[1], [10, 50, 6.35, -43.65, 500, 63.5, -436.5, 6.35 / 50 - 1], '801|01 con reestimado'); same(dic.total, [22, 1220 / 22, 119.5 / 22, 119.5 / 22 - 1220 / 22, 1220, 119.5, -1100.5, 119.5 / 1220 - 1], 'total con reestimado'); near(dic.total['Toneladas oficiales'], 1334);
  const bas = X.utils.sheet_to_json(a.wb.Sheets['Báscula'], {range: 3}); assert.equal(bas.length, tickets.length + 1); assert.equal(bas.at(-1)['Guía'], 'TOTAL'); near(bas.at(-1).Toneladas, 153.15);
  assert.equal(fileName({...m, withDic: false, hasDic: true}, 'Cosecha'), 'Cosecha_Productores_24-Dic-2026'); assert.match(fileName({...m, withDic: true, hasDic: true, partial: true}, 'Cosecha'), /_seleccion_con_reestimado_/);
});

/* ---------- Renglón comparativo (comparative): el de la pantalla, el PDF, la imagen y el Excel. Cifras calculadas a mano. ----------
   Plan oficial: 801|01 10 ha a 65 = 650 t · 801|02 20 ha a 75 = 1,500 t · 803|02A 12 ha a 57 = 684 t · 802|01 9.91 ha = 594.90 t · 802|04 fuera del plan.
   Reestimado: 801|02 18 ha a 65 = 1,170 t. Báscula: 63.50 t (801|01), 33.65 t (801|02) y 56.00 t (803|02A). */
const T200 = [...F.TICKETS, [6003, '2026-12-23', '09:00', '802', '04', 'JCPRU05', 200]], farm = (units, name) => comparative(byFarm(units).find(f => f.name === name)), block = (id, name, lots, mixed) => dec('bloque', id, {name, lots, mixed}), blocksOf = s => s.blocks, VOID = {tchReal: null, dTch: null, dT: null, varTch: null}, has = (c, o, msg) => { for (const [k, v] of Object.entries(o)) v === null ? assert.equal(c[k], null, `${msg} ${k}`) : near(c[k], v, `${msg} ${k}`); };
test('comparativo: área, toneladas y TCH de un total salen de los mismos lotes; la caña sin estimación se informa aparte', () => {
  const R = results(growers(state([...close('801|01', 10), ...close('802|04', 5)], T200))), c = comparative({units: delivered(R, 'final')});
  has(c, {area: 10, tReal: 63.5, tchReal: 6.35, tEst: 650, dT: -586.5, extra: 200}, 'solo 801|01'); near(c.tReal / c.area, c.tchReal); assert.equal(c.rated, true); assert.equal(c.missing, null); assert.deepEqual(totalNotes(c), ['Sin estimación oficial: 200.00 t recibidas, que no entran en este comparativo.']);
  const D = results(growers(state([], [...F.TICKETS, [6009, '2026-12-23', '09:00', '802', '02', 'JCPRU05', 50]]))), d = comparative({units: delivered(D)}, 'dic'); near(d.tReal, 153.15); assert.equal(d.extra, 50); assert.match(totalNotes(d, 'dic')[0], /^Sin estimación del reestimado: 50\.00 t/);
});
test('comparativo: una finca cuyos lotes no tienen estimación muestra las toneladas que entregó, sin contarlas dos veces', () => {
  let c = farm(delivered(results(growers(state([...close('801|01', 10), ...close('802|04', 5)], T200))), 'final'), 'Finca Prueba Dos'); assert.deepEqual([c.area, c.tReal, c.extra, c.tEst, c.dT, c.varTch, c.rated], [5, 200, null, null, null, null, false]);
  const units = delivered(results(growers(state([], T200))), 'cosecha'); c = farm(units, 'Finca Prueba Dos'); assert.deepEqual([c.tReal, c.extra], [200, null]); const all = comparative({units}); near(all.tReal, 153.15); assert.equal(all.extra, 200);
});
test('comparativo: un finalizado sin área confirmada no entra en el resultado y se dice cuánto es', () => {
  // 803|02A sin área; después con un área anotada pero sin confirmar: en los dos casos no hay TCH ni diferencia.
  for (const more of [[], [dec('area', '803|02A', 12)]]) { const R = results(growers(state([...close('801|01', 10), ...more, dec('estado', '803|02A', 'final')]))), c = comparative({units: delivered(R, 'final')}), lot = comparative(unit(R, '803|02A'));
    has(lot, {...VOID, tReal: 56, tEst: 684}, 'renglón'); assert.equal(lot.rated, false); has(c, {area: 10, tReal: 63.5, tEst: 650, tchReal: 6.35, dT: -586.5}, 'total'); assert.deepEqual(c.missing, {lots: 1, tons: 56}); assert.match(totalNotes(c)[0], /^Falta confirmar el área de 1 lote finalizado \(56\.00 t\)/); }
});
test('comparativo: un lote en cosecha no lleva TCH real, diferencia ni variación, aunque pase del estimado o tenga área trabajada', () => {
  const R = results(growers(state([dec('area', '801|01', 4)], [...F.TICKETS, [6001, '2026-12-23', '09:00', '801', '01', 'JCPRU05', 700]]))), c = comparative(unit(R, '801|01')), all = comparative({units: delivered(R)});
  has(c, {...VOID, area: 10, tEst: 650, tReal: 763.5, share: 763.5 / 650, worked: 4}, '801|01'); assert.equal(c.final, false); has(all, {...VOID, tReal: 853.15, tEst: 2834, share: 853.15 / 2834}, 'conjunto'); assert.equal(unit(R, '801|01').state, 'cosecha', 'pasar del 100 % no lo finaliza');
  const dic = comparative(unit(R, '801|02'), 'dic'); has(dic, {area: 18, tchEst: 65, tEst: 1170, tReal: 33.65}, 'con el reestimado, el área y el estimado son los de diciembre');
});
test('comparativo: finalizados y en cosecha juntos no dan un resultado; cada parte da el suyo', () => {
  const R = results(growers(state(close('801|01', 10)))), all = comparative({units: delivered(R)}); has(all, VOID, 'mezcla'); assert.equal(all.state, 'mixto'); has(comparative(R.final), {tReal: 63.5, dT: -586.5}, 'finalizados'); near(comparative(R.active).tReal, 89.65);
});
test('comparativo: un finalizado sin entregas con área cosechada registrada usa esa área, en su renglón y en el total', () => {
  const R = results(growers(state([...close('802|01', 5), ...close('801|01', 10)]))), c = comparative(unit(R, '802|01')), all = comparative({units: delivered(R, 'final')});
  has(c, {area: 5, tchReal: 0, tReal: 0, tEst: 594.9, dT: -594.9, tchEst: 594.9 / 9.91, varTch: -1}, '802|01'); has(all, {area: 15, tchReal: 63.5 / 15, tReal: 63.5, tEst: 1244.9, tchEst: 1244.9 / 19.91}, 'total');
  near(comparative(unit(results(growers(state([dec('estado', '802|01', 'final', {date: '2026-12-24'})]))), '802|01')).area, 9.91);
});
test('bloque con cargas mezcladas: el resultado es del conjunto y cada lote conserva sus toneladas y boletos, sin rendimiento propio', () => {
  const s = state([block('b1', '01 y 02', ['801|01', '801|02'], true), ...close('801|01', 10), ...close('801|02', 20)]), R = results(growers(s)), [e] = entries(delivered(R, 'final'), blocksOf(s));
  assert.deepEqual([e.name, e.sub, e.codes, e.tickets], ['Bloque 01+02', '', '01+02', 5]); has(e.c, {area: 30, tEst: 2150, tReal: 97.15, tchReal: 97.15 / 30, tchEst: 2150 / 30, dT: 97.15 - 2150}, 'bloque');
  assert.deepEqual(e.kids.map(k => [k.name, k.tickets]), [['Lote 01', 3], ['Lote 02', 2]]); has(e.kids[0].c, {...VOID, area: 10, tEst: 650, tReal: 63.5}, 'lote 01'); has(e.kids[1].c, {...VOID, area: 20, tEst: 1500, tReal: 33.65}, 'lote 02');
  has(comparative(R.final), {area: 30, tReal: 97.15}, 'el total no cuenta dos veces'); assert.equal(entries([unit(results(growers(s).filter(r => r.id !== '801|02')), '801|01')], blocksOf(s))[0].c.rated, false, 'elegido a medias no tiene resultado');
});
test('bloque sin mezclar: el total y cada lote con su resultado; con estados distintos no se consolida', () => {
  const b = block('b2', 'Los de arriba', ['801|01', '801|02'], false), s = state([b, ...close('801|01', 10), ...close('801|02', 16)]), R = results(growers(s)), [e] = entries(delivered(R, 'final'), blocksOf(s));
  assert.deepEqual([e.name, e.sub, e.block], ['Bloque Los de arriba', 'Lotes 01+02', 'b2']); has(e.c, {area: 26, tReal: 97.15, tchReal: 97.15 / 26, tEst: 2150}, 'bloque'); has(e.kids[1].c, {area: 16, tchReal: 33.65 / 16, dT: 33.65 - 1500}, 'lote 02 con su área corregida'); has(comparative(R.final), {area: 26, tReal: 97.15}, 'total');
  const half = state([b, ...close('801|01', 10)]), H = results(growers(half)); assert.deepEqual(entries(delivered(H, 'final'), blocksOf(half)).map(x => [x.name, x.kids.length]), [['Lote 01', 0]]);
});
test('zafra: lo pendiente es lo estimado de los lotes sin empezar, no la meta menos lo recibido', () => {
  const R = results(growers(state(close('801|01', 10))), {hide: onlyDecember}), Z = season(R); has(Z, {goal: 5236.9, got: 153.15, share: 153.15 / 5236.9}, 'avance'); near(Z.waiting.tEst, 5236.9 - 2834); assert.ok(Math.abs(Z.waiting.tEst - (Z.goal - Z.got)) > 1000); near(Z.result.dT, -586.5); near(Z.open.tReal, 89.65); assert.equal(Z.lots.final, 1); near(season(R, 'official', 10).got, 163.15, 'con boletos sin conciliar');
});
test('un boleto que SIAGRI corrige después del cierre actualiza las toneladas y no se confunde con una entrega nueva', () => {
  const load = (id, tickets, cut, prev) => makeLoad({id, review: reviewFile(recognize(F.bascula(tickets)).tickets, {current: prev?.tickets || new Map(), zafra, resolve: (f, l) => resolveLot(compute({sources, loads: [], decisions: [], maestro, zafra}).program, f, l)}), zafra, fileName: id, sha256: id, loadedAt: cut + 'T20:00:00Z', device: 'P', cut: {date: cut}, scope: 'completo'}), a = load('a', F.TICKETS, '2026-12-24'), run = (loads, d) => compute({sources, loads, decisions: d, maestro, zafra}), one = run([a], []);
  const d = [dec('area', '801|01', 10, {final: true}), dec('estado', '801|01', 'final', {last: one.rows.get('801|01').lastSeen, cut: '2026-12-24'})], fixed = run([a, load('b', F.TICKETS.map(t => t[0] === 5003 ? [5003, '2026-12-22', '07:00', ...t.slice(3, 6), 30] : t), '2026-12-25', one)], d), extra = run([a, load('c', [...F.TICKETS, [6100, '2026-12-25', '07:00', '801', '01', 'JCPRU09', 10]], '2026-12-25', one)], d);
  near(fixed.rows.get('801|01').tons, 65); assert.equal(fixed.rows.get('801|01').late.length, 0, 'corregido, no nuevo'); assert.equal(fixed.rows.get('801|01').state, 'final'); assert.equal(extra.rows.get('801|01').late.length, 1, 'una entrega nueva sí avisa'); assert.equal(extra.rows.get('801|01').state, 'final', 'y no cambia la decisión');
});
