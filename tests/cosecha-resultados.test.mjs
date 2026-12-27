/* Resultado de la cosecha (results.js): estado, avance físico, cumplimiento y resultado productivo no se mezclan. Datos inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute} from '../modules/cosecha/js/metrics.js';
import {results, byFarm, total, tone, comparative, delivered} from '../modules/cosecha/js/results.js';
import {onlyDecember, compare, totalNotes} from '../modules/cosecha/js/compare.js';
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
test('Excel ejecutivo: cuatro hojas con consolidado y TOTAL, encabezados fijos y el reestimado como estimado solo si se pide', () => {
  globalThis.window = globalThis; vm.runInThisContext(fs.readFileSync(new URL('../modules/cosecha/vendor/xlsx.bundle.js', import.meta.url), 'utf8')); const X = globalThis.XLSX;
  const s = state([...close('801|01', 10), ...close('803|02A', 12)]), rows = growers(s), m = {title: 'Productores', zafra, cut: s.cut, at: '2026-12-26T12:00:00Z', note: ''}, tickets = rows.flatMap(r => r.tickets);
  const read = withDic => { const bytes = executiveBook(results(rows, {hide: withDic ? null : onlyDecember}), {...m, withDic}, X, {tickets}), wb = X.read(new Uint8Array(bytes), {type: 'array'}), z = X.CFB.read(new Uint8Array(bytes), {type: 'array'}); return {wb, frozen: z.FullPaths.filter((p, i) => /worksheets\/sheet\d+\.xml$/.test(p) && new TextDecoder().decode(new Uint8Array(z.FileIndex[i].content)).includes('state="frozen"')).length, text: wb.SheetNames.map(n => JSON.stringify(X.utils.sheet_to_json(wb.Sheets[n], {header: 1}))).join('\n')}; };
  /** Una hoja del comparativo: tres filas de encabezado, rótulos, «Consolidado», fila vacía, encabezado agrupado de dos filas, datos y TOTAL. Las columnas se nombran «grupo + rótulo». */
  const table = (wb, name) => { const A = X.utils.sheet_to_json(wb.Sheets[name], {header: 1, defval: ''}), h = A.findIndex(r => r[0] === 'Productor'); assert.equal(h, 6, name + ': el encabezado agrupado va en la fila 7'); let group = '';
    const keys = A[h].map((top, c) => { const low = A[h + 1][c]; if (!low) { group = ''; return top; } if (top) group = top; return group + ' ' + low; }), obj = r => Object.fromEntries(keys.map((k, c) => [k, r[c]])), rows = A.slice(h + 2).map(obj);
    // Una hoja con lotes en cosecha, sola o mezclada con finalizados, no rotula «TCH real» a secas: su TCH es a la fecha (antes la mezcla decía «TCH real»: era el defecto).
    assert.deepEqual(A[3].filter(Boolean), ['Área (ha)', 'TCH estimado', keys.includes('TCH A la fecha') || keys.includes('TCH Real / a la fecha') ? 'TCH a la fecha' : 'TCH real', 'Diferencia TCH', 'Toneladas estimadas', 'Toneladas reales', 'Diferencia toneladas', 'Variación % TCH'], name + ': rótulos del consolidado'); assert.equal(A[4][0], 'Consolidado'); assert.deepEqual(A[5].filter(v => v !== ''), [], name + ': fila vacía antes de la tabla');
    // Debajo de la fila TOTAL van los avisos del total, uno por fila y solo con texto en la primera celda.
    const at = rows.findIndex(r => r[keys[0]] === 'TOTAL'), notes = rows.slice(at + 1); assert.ok(at >= 0, name + ': fila TOTAL'); for (const r of notes) assert.deepEqual(Object.values(r).filter(v => v !== '').length, 1, name + ': un aviso ocupa una sola celda');
    return {top: A.slice(0, 3).map(r => r[0]), keys, consolidated: obj(A[4]), rows: rows.slice(0, at), total: rows[at], notes: notes.map(r => r[keys[0]])}; };
  const NUM = ['Área (ha)', 'TCH Estimado', 'TCH Real', 'TCH Diferencia', 'TONELADAS Estimadas', 'TONELADAS Reales', 'TONELADAS Diferencia', 'Variación % TCH'], figures = (r, real = 'TCH Real') => NUM.map(k => Math.round(r[k === 'TCH Real' ? real : k] * 1e4) / 1e4), same = (got, want, msg) => want.forEach((v, i) => assert.ok(Math.abs(got[i] - v) < 1e-4, `${msg} · ${NUM[i]}: ${got[i]} ≠ ${v}`));
  const a = read(false), b = read(true), SHEETS = ['En cosecha', 'Finalizados', 'Por productor', 'Báscula']; assert.deepEqual(a.wb.SheetNames, SHEETS); assert.deepEqual(b.wb.SheetNames, SHEETS, 'el reestimado no agrega hojas: cambia el estimado'); assert.equal(a.frozen, 4); assert.equal(b.frozen, 4); assert.doesNotMatch(a.text, /reest|diciembre|09A/i); assert.match(a.text, /Estimado: plan oficial/); assert.match(b.text, /Estimado: Reestimado Dic\. \(no oficial\)/); assert.doesNotMatch(b.text, /Estimado: plan oficial/);
  // Finalizados, contra el plan oficial: 801|01 dio 63.50 t en 10 ha (650 t a 65) y 803|02A 56.00 t en 12 ha (684 t a 57). El total es Σt ÷ Σha de los mismos lotes.
  const R = results(rows, {hide: onlyDecember}), fin = table(a.wb, 'Finalizados'), tot = fin.total; assert.equal(fin.top[0], 'Cosechas finalizadas · Productores'); assert.match(fin.top[1], /Zafra 2026-2027 · Corte de báscula: 24-Dic-2026 · Estimado: plan oficial$/); assert.equal(fin.rows.length, 2); assert.equal(tot.Productor, 'TOTAL');
  near(tot['TONELADAS Reales'], R.final.tons); near(tot['TONELADAS Diferencia'], R.final.official.surplus); near(tot['TCH Real'], R.final.tch.value);
  assert.deepEqual(fin.rows.map(r => [r.Productor, r.Lote, r.Estado]), [['Finca Prueba Tres', '02A', 'Finalizado'], ['Finca Prueba Uno', '01', 'Finalizado']]);
  same(figures(fin.rows[0]), [12, 57, 56 / 12, 56 / 12 - 57, 684, 56, -628, 56 / 12 / 57 - 1], '803|02A'); same(figures(fin.rows[1]), [10, 65, 6.35, -58.65, 650, 63.5, -586.5, 6.35 / 65 - 1], '801|01');
  same(figures(tot), [22, 1334 / 22, 119.5 / 22, 119.5 / 22 - 1334 / 22, 1334, 119.5, -1214.5, 119.5 / 1334 - 1], 'TOTAL de finalizados'); assert.deepEqual(figures(fin.consolidated), figures(tot), 'el consolidado de arriba es la fila TOTAL');
  // En cosecha: 801|02 lleva 33.65 t sin área cortada; su TCH a la fecha es sobre las 20 ha del lote (1,500 t a 75).
  const act = table(a.wb, 'En cosecha'); assert.ok(act.keys.includes('TCH A la fecha') && !act.keys.includes('TCH Real')); assert.deepEqual(act.rows.map(r => [r.Productor, r.Lote, r.Estado]), [['Finca Prueba Uno', '02', 'En cosecha']]);
  same(figures(act.rows[0], 'TCH A la fecha'), [20, 75, 33.65 / 20, 33.65 / 20 - 75, 1500, 33.65, -1466.35, 33.65 / 20 / 75 - 1], '801|02'); assert.deepEqual(figures(act.total, 'TCH A la fecha'), figures(act.rows[0], 'TCH A la fecha'));
  // Por productor: un renglón por productor y estado; solo los lotes con entregas (2,834.00 t estimadas de las 5,236.90 del plan) y las 153.15 t recibidas.
  const prod = table(a.wb, 'Por productor'); assert.deepEqual(prod.rows.map(r => [r.Productor, r.Estado, r.Lotes]), [['Finca Prueba Tres', 'Finalizado', '1'], ['Finca Prueba Uno', 'En cosecha', '1'], ['Finca Prueba Uno', 'Finalizado', '1']]);
  near(prod.rows.reduce((n, r) => n + r['TONELADAS Estimadas'], 0), 2834); near(prod.total['TONELADAS Estimadas'], 2834); near(prod.total['TONELADAS Reales'], 153.15); near(prod.rows.reduce((n, r) => n + r['TONELADAS Reales'], 0), 153.15); near(R.plan.official.tons, 5236.9);
  // La hoja mezcla finalizados y en cosecha: el TCH del total es a la fecha. El encabezado dice «Real / a la fecha» (antes «Real») y hay un aviso bajo el TOTAL.
  assert.ok(prod.keys.includes('TCH Real / a la fecha') && !prod.keys.includes('TCH Real')); assert.deepEqual(prod.notes, ['Lotes en cosecha: TCH a la fecha, no definitivo.']); assert.deepEqual([fin.notes, act.notes], [[], []], 'sin mezcla no hay aviso');
  same(figures(prod.total, 'TCH Real / a la fecha'), [42, 2834 / 42, 153.15 / 42, 153.15 / 42 - 2834 / 42, 2834, 153.15, -2680.85, 153.15 / 2834 - 1], 'TOTAL por productor');
  // Con el reestimado, el estimado pasa a ser el de diciembre: 500 t a 50 y 720 t a 60; lo real no cambia.
  const dic = table(b.wb, 'Finalizados'); same(figures(dic.rows[1]), [10, 50, 6.35, -43.65, 500, 63.5, -436.5, 6.35 / 50 - 1], '801|01 con reestimado'); same(figures(dic.total), [22, 1220 / 22, 119.5 / 22, 119.5 / 22 - 1220 / 22, 1220, 119.5, -1100.5, 119.5 / 1220 - 1], 'TOTAL con reestimado');
  // Báscula: encabezado en la fila 4, un renglón por boleto y TOTAL.
  const bas = X.utils.sheet_to_json(a.wb.Sheets['Báscula'], {range: 3}); assert.equal(bas.length, tickets.length + 1); assert.equal(bas.at(-1)['Guía'], 'TOTAL'); near(bas.at(-1).Toneladas, 153.15); near(bas.slice(0, -1).reduce((n, r) => n + r.Toneladas, 0), 153.15);
  assert.equal(fileName({...m, withDic: false, hasDic: true}, 'Estatus'), 'Estatus_Productores_24-Dic-2026'); assert.match(fileName({...m, withDic: true, hasDic: true, partial: true}, 'Estatus'), /_seleccion_con_reestimado_/);
});

/* ---------- Renglón comparativo (comparative): el de la pantalla, el PDF, la imagen y el Excel. Cifras calculadas a mano. ----------
   Plan oficial: 801|01 10 ha a 65 = 650 t · 801|02 20 ha a 75 = 1,500 t · 803|02A 12 ha a 57 = 684 t · 802|01 9.91 ha = 594.90 t · 802|04 fuera del plan.
   Reestimado: 801|02 18 ha a 65 = 1,170 t. Báscula: 63.50 t (801|01), 33.65 t (801|02) y 56.00 t (803|02A). */
const T200 = [...F.TICKETS, [6003, '2026-12-23', '09:00', '802', '04', 'JCPRU05', 200]], farm = (units, name) => comparative(byFarm(units).find(f => f.name === name));
test('comparativo: área, toneladas y TCH de un total salen de los mismos lotes; la caña sin estimación se informa aparte', () => {
  const R = results(growers(state([...close('801|01', 10), ...close('802|04', 5)], T200))), units = delivered(R, 'final'), c = comparative({units});
  // Solo 801|01 tiene estimación: 10 ha, 63.50 t y 6.35 de TCH. Las 5 ha y las 200 t de 802|04 no entran (antes el área decía 15 con 63.50 t: 63.50 ÷ 15 ≠ 6.35).
  assert.equal(c.area, 10); near(c.tReal, 63.5); near(c.tchReal, 6.35); near(c.tReal / c.area, c.tchReal, 'TCH = toneladas ÷ área de las cifras mostradas'); near(c.tEst, 650); near(c.dT, -586.5); assert.equal(c.extra, 200);
  assert.equal(c.partial, false, 'no falta ningún área: lo que falta es la estimación'); assert.equal(c.finalTch, true);
  assert.deepEqual(totalNotes(c), ['Sin estimación oficial: 200.00 t recibidas, que no entran en este comparativo.']);
  // Con el reestimado como estimado: 50 t en 802|02, que no está en el reestimado. Su caña va aparte y el aviso lo nombra.
  const D = results(growers(state([], [...F.TICKETS, [6009, '2026-12-23', '09:00', '802', '02', 'JCPRU05', 50]]))), d = comparative({units: delivered(D)}, 'dic');
  assert.equal(d.area, 42); near(d.tReal, 153.15); assert.equal(d.extra, 50); assert.deepEqual(totalNotes(d, 'dic'), ['Sin estimación del reestimado: 50.00 t recibidas, que no entran en este comparativo.']);
});
test('comparativo: un productor cuyos lotes no tienen estimación muestra las toneladas que entregó, sin contarlas dos veces', () => {
  // Finalizado: 802|04 con 5 ha y 200 t. El renglón de su productor ya no sale vacío.
  let c = farm(delivered(results(growers(state([...close('801|01', 10), ...close('802|04', 5)], T200))), 'final'), 'Finca Prueba Dos');
  assert.deepEqual([c.area, c.tReal, c.extra], [5, 200, null]); assert.deepEqual([c.tEst, c.tchEst, c.tchReal, c.dTch, c.dT, c.varTch], [null, null, null, null, null, null], 'sin estimación no hay contra qué comparar');
  // En cosecha y sin área: solo las toneladas. En el total de todos, esas 200 t siguen aparte de las 153.15 t comparadas.
  const units = delivered(results(growers(state([], T200))), 'cosecha'); c = farm(units, 'Finca Prueba Dos'); assert.deepEqual([c.area, c.tReal, c.extra], [null, 200, null]);
  const all = comparative({units}); assert.equal(all.area, 42); near(all.tReal, 153.15); assert.equal(all.extra, 200); near(all.tchReal, 153.15 / 42);
});
test('comparativo: con un finalizado sin área, el TCH del total es solo de los demás y no se presenta como definitivo', () => {
  const R = results(growers(state([...close('801|01', 10), dec('estado', '803|02A', 'final')]))), units = delivered(R, 'final'), c = comparative({units}), lot = comparative(unit(R, '803|02A'));
  // 803|02A finalizó sin área: su renglón no tiene TCH. El total conserva área y toneladas de los dos (22 ha, 119.50 de 1,334 t) y el TCH parcial de 801|01.
  assert.deepEqual([lot.area, lot.tchReal, lot.tReal, lot.dT], [12, null, 56, -628]); assert.equal(c.area, 22); near(c.tReal, 119.5); near(c.tEst, 1334); near(c.dT, -1214.5); near(c.tchReal, 6.35); near(c.tchEst, 65);
  assert.deepEqual([c.final, c.partial, c.finalTch], [true, true, false], 'las toneladas son definitivas; el TCH, no'); assert.equal(lot.finalTch, true); assert.deepEqual(totalNotes(c), ['Hay lotes sin área registrada: su TCH no entra en el total.']);
  // El Excel lo hereda: en el TOTAL, las diferencias de TCH van sin flecha ni color, la de toneladas sí, y el aviso queda bajo el TOTAL.
  globalThis.window = globalThis; if (!globalThis.XLSX) vm.runInThisContext(fs.readFileSync(new URL('../modules/cosecha/vendor/xlsx.bundle.js', import.meta.url), 'utf8')); const X = globalThis.XLSX;
  const wb = X.read(new Uint8Array(executiveBook(R, {title: 'Productores', zafra, cut: {date: '2026-12-24'}, at: '2026-12-26T12:00:00Z', note: ''}, X)), {type: 'array', cellNF: true, cellStyles: true}), ws = wb.Sheets.Finalizados, A = X.utils.sheet_to_json(ws, {header: 1, defval: ''}), t = A.findIndex(r => r[0] === 'TOTAL');
  const z = c => ws[X.utils.encode_cell({r: t, c})].z, lotRow = A.findIndex(r => r[1] === '01'); assert.ok(t > 0 && lotRow > 0);
  assert.doesNotMatch(z(6), /▲|▼/, 'Diferencia TCH del TOTAL'); assert.doesNotMatch(z(10), /▲|▼/, 'Variación % TCH del TOTAL'); assert.match(z(9), /▲.*▼/, 'Diferencia de toneladas del TOTAL'); assert.match(ws[X.utils.encode_cell({r: lotRow, c: 6})].z, /▲.*▼/, 'un lote finalizado con área sí es definitivo');
  assert.deepEqual(A.slice(t + 1).map(r => r[0]), ['Hay lotes sin área registrada: su TCH no entra en el total.']);
});
test('comparativo: el TCH a la fecha y el área de un lote en cosecha no cambian con el estimado elegido', () => {
  const R = results(growers(state([]))), u = unit(R, '801|02'), off = comparative(u), dic = comparative(u, 'dic');
  // 33.65 t sobre las 20 ha del plan oficial = 1.6825, también contra el reestimado (18 ha, 65 TCH, 1,170 t). Antes, con el reestimado: 33.65 ÷ 18 = 1.8694.
  assert.equal(off.area, 20); assert.equal(dic.area, 20); near(off.tchReal, 1.6825); assert.equal(dic.tchReal, off.tchReal); assert.equal(dic.tReal, off.tReal);
  near(off.tchEst, 75); near(dic.tchEst, 65); near(dic.tEst, 1170); near(dic.dTch, 1.6825 - 65); near(dic.varTch, 1.6825 / 65 - 1); near(dic.dT, 33.65 - 1170);
  const a = comparative({units: delivered(R)}), b = comparative({units: delivered(R)}, 'dic'); assert.equal(a.area, 42); assert.equal(b.area, 42); near(a.tchReal, 153.15 / 42); assert.equal(b.tchReal, a.tchReal); near(b.tEst, 2390); near(b.tchEst, 2390 / 40);
});
test('comparativo: un finalizado sin entregas con área cosechada registrada usa esa área, en su renglón y en el total', () => {
  const R = results(growers(state([...close('802|01', 5), ...close('801|01', 10)]))), c = comparative(unit(R, '802|01')), all = comparative({units: delivered(R, 'final')});
  // 802|01: 5 ha cosechadas de 9.91, sin caña: produjo cero. El total es 63.50 t en 15 ha = 4.2333 (antes 19.91 ha y 3.189).
  assert.equal(c.area, 5); assert.equal(c.tchReal, 0); assert.equal(c.tReal, 0); near(c.tEst, 594.9); near(c.dT, -594.9); near(c.tchEst, 594.9 / 9.91); near(c.varTch, -1);
  assert.equal(all.area, 15); near(all.tchReal, 63.5 / 15); near(all.tReal, 63.5); near(all.tEst, 1244.9); near(all.tchEst, 1244.9 / 19.91); assert.equal(all.finalTch, true);
  // Sin área registrada sigue siendo la del lote.
  const plain = comparative(unit(results(growers(state([dec('estado', '802|01', 'final', {date: '2026-12-24'})]))), '802|01')); near(plain.area, 9.91); assert.equal(plain.tchReal, 0);
});
