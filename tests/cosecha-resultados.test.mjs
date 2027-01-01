/* Resultado de la cosecha (results.js): estado, avance físico, cumplimiento y resultado productivo no se mezclan. Datos inventados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {recognize} from '../modules/cosecha/js/excel.js';
import {reviewFile, makeLoad} from '../modules/cosecha/js/tickets.js';
import {compute, versus} from '../modules/cosecha/js/metrics.js';
import {results, byFarm, total, tone, comparative, delivered, entries, season, shown} from '../modules/cosecha/js/results.js';
import {onlyDecember, compare, totalNotes} from '../modules/cosecha/js/compare.js';
import {arrivalText} from '../core/harvest/format.js';
import {weighing} from '../modules/cosecha/js/weighing.js';
import {auditRows} from '../modules/cosecha/js/audit.js';
import {resolveLot, scopeOf} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import * as F from './cosecha-sinteticos.mjs';

const maestro = maestroReader(buildMaestroView(F.cronologico())).list(), zafra = '26/27', near = (a, b, m = '') => assert.ok(a !== null && a !== undefined && Math.abs(a - b) < 0.006, `${m} ${a} ≠ ${b}`);
const src = (id, sheets) => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id, loadedAt: '2026-12-20T10:00:00Z', device: 'P', start: g.start, parts: g.parts}; }, sources = [src('op', F.operativo()), src('plan', F.plan())];
let n = 0; const dec = (type, target, value, data = null) => ({id: 'd' + n++, type, target, value, data, at: new Date(Date.UTC(2026, 11, 25, 12, 0, n)).toISOString(), device: 'P'});
/** Cierre como lo guarda la app: área confirmada y estado finalizado con su fecha. */
const close = (id, ha, date = '2026-12-24') => [dec('area', id, ha, {final: true}), dec('estado', id, 'final', {last: null, cut: '2026-12-24', date})];
const state = (decisions = [], tickets = F.TICKETS, since = null) => { const empty = compute({sources, loads: [], decisions, maestro, zafra}), review = reviewFile(recognize(F.bascula(tickets)).tickets, {current: empty.tickets, zafra, resolve: (f, l) => resolveLot(empty.program, f, l)}); return compute({sources, decisions, maestro, zafra, since, loads: [makeLoad({id: 'a', review, zafra, fileName: 'a', sha256: 'a', loadedAt: '2026-12-25T01:00:00Z', device: 'P', cut: {date: '2026-12-24'}, scope: 'completo'})]}); };
// Las pantallas y los archivos se importan dentro de su prueba: si uno no carga, falla la suya y las del motor se siguen ejecutando.
const reports = () => import('../modules/cosecha/js/reports.js'), avance = () => import('../modules/cosecha/js/views-avance.js');
const growers = s => [...s.rows.values()].filter(r => scopeOf(r.lot) === 'productores'), unit = (R, id) => R.units.find(u => u.rows.some(r => r.id === id));
/** Productores más el lote de intercambio (88001): está en el plan (11 ha, 990 t) y no tiene estimado oficial. */
const T200 = [...F.TICKETS, [6003, '2026-12-23', '09:00', '880', '01', 'JCPRU05', 200]], wide = s => [...growers(s), s.rows.get('?|88001')];

test('un lote finalizado con toda su área: avance físico 100 %, aunque haya rendido menos; la diferencia es déficit, no pendiente', () => {
  const R = results(growers(state(close('801|01', 10)))), u = unit(R, '801|01');   // octubre: 10 ha, 60 TCH, 600 t · real 63.50 t
  assert.equal(u.state, 'final'); near(u.physical, 1); near(u.tch.value, 6.35); assert.equal(u.tch.confirmed, true); near(u.octubre.tchChange, 6.35 - 60); near(u.octubre.surplus, 63.5 - 600); near(u.octubre.share, 63.5 / 600); near(u.octubre.change, 63.5 / 600 - 1);
  for (const [key, tch] of [['optimista', 64], ['dic', 50], ['plan', 65]]) { near(u[key].surplus, 63.5 - 10 * tch, key); near(u[key].tchChange, 6.35 - tch, key); }
  assert.equal(u.pending, 0, 'no quedan toneladas por cosechar'); assert.equal(u.closed, '2026-12-24'); assert.equal(tone(u.octubre.surplus), 'down');
});
test('un lote en cosecha que ya superó su estimación sigue en cosecha, sin pendiente y sin resultado definitivo', () => {
  const R = results(growers(state([], [...F.TICKETS, [6001, '2026-12-23', '09:00', '801', '01', 'JCPRU05', 700]]))), u = unit(R, '801|01');
  assert.equal(u.state, 'cosecha'); near(u.octubre.share, 763.5 / 600); assert.equal(u.pending, 0); assert.equal(u.tch, null, 'sin área no hay TCH: no se deduce de las toneladas'); assert.equal(u.physical, null); assert.equal(u.why, 'Falta el área cosechada');
});
test('los finalizados se comparan solo con su propia estimación; el TCH consolidado es toneladas ÷ hectáreas', () => {
  const R = results(growers(state([...close('801|01', 10), ...close('803|02A', 12)])));   // 63.5 t en 10 ha y 56 t en 12 ha · octubre 600 y 660 t
  assert.equal(R.final.lots, 2); near(R.final.octubre.tons, 1260); near(R.final.tons, 119.5); near(R.final.octubre.surplus, 119.5 - 1260); near(R.final.tch.value, 119.5 / 22); assert.notEqual(Math.round(R.final.tch.value * 100), Math.round((6.35 + 56 / 12) / 2 * 100), 'no es el promedio de los TCH');
  near(R.final.octubre.tch, 1260 / 22); near(R.final.octubre.tchChange, 119.5 / 22 - 1260 / 22); assert.equal(R.final.tch.confirmed, true); assert.equal(R.final.pending, 0);
  // El lote todavía en cosecha y los pendientes no entran en el resultado de los finalizados, pero sí en el conjunto.
  assert.equal(R.active.lots, 1); near(R.active.tons, 33.65); near(R.active.pending, 1400 - 33.65); near(R.all.octubre.tons, 5710.35); near(R.all.tons, 153.15); near(R.all.pending, R.active.pending + R.pending.pending); near(R.done.tons, 153.15);
  const farms = byFarm(R.final.units); assert.deepEqual(farms.map(f => [f.name, f.lots]), [['Finca Prueba Tres', 1], ['Finca Prueba Uno', 1]]); near(farms.reduce((n, f) => n + f.octubre.surplus, 0), R.final.octubre.surplus);
});
test('área cosechada menor que la oficial: finalizado, avance físico parcial y superficie sin cosechar; el estimado no cambia', () => {
  const R = results(growers(state(close('801|01', 4)))), u = unit(R, '801|01'); assert.equal(u.state, 'final'); near(u.physical, .4); near(u.uncut, 6); near(u.octubre.area, 10); near(u.octubre.tons, 600); near(u.tch.value, 63.5 / 4); near(u.octubre.tchChange, 63.5 / 4 - 60);
});
test('sin área confirmada el TCH es provisional; sin área no hay TCH; finalizado sin área avisa', () => {
  let u = unit(results(growers(state([dec('area', '801|01', 10)]))), '801|01'); assert.equal(u.tch.confirmed, false); assert.equal(u.provisional, true); assert.equal(u.why, 'Provisional');
  const R = results(growers(state([dec('estado', '801|01', 'final')]))); u = unit(R, '801|01'); assert.equal(u.state, 'final'); assert.equal(u.tch, null); assert.equal(u.physical, null); assert.equal(R.final.noArea, 1); near(R.final.octubre.surplus, 63.5 - 600);
});
test('un lote cerrado sin entregas produjo cero: su estimación entera es déficit, en su renglón y en el total', () => {
  const R = results(growers(state([dec('estado', '802|01', 'final', {date: '2026-12-24'})]))), u = unit(R, '802|01'); assert.equal(u.state, 'final'); assert.equal(u.tons, null); assert.equal(u.harvested, null); near(u.octubre.surplus, -680.35); near(u.octubre.change, -1); near(R.final.octubre.surplus, -680.35); assert.equal(R.final.under, 1);
});
test('cargas mezcladas: un solo resultado para el bloque, sin repartir toneladas; a medias queda por conciliar', () => {
  const mix = dec('bloque', 'b1', {name: 'Mezcla', lots: ['801|01', '801|02'], mixed: true}), s = state([mix, ...close('801|01', 10), ...close('801|02', 20)]), R = results(growers(s)), u = unit(R, '801|01');
  assert.equal(u.lots, 2); assert.equal(u.name, 'Bloque Mezcla'); near(u.tons, 97.15); near(u.tch.value, 97.15 / 30); near(u.octubre.tons, 2000); assert.equal(R.units.filter(x => x.rows.some(r => r.farm === '801' || r.lot.farm === '801')).reduce((n, x) => n + (x.tons || 0), 0), 97.15);
  const half = results(growers(s).filter(r => r.id !== '801|02')), h = unit(half, '801|01'); assert.equal(h.unsettled, true); assert.equal(h.tch, null); assert.equal(h.why, 'Pendiente de conciliación');
});
test('caña que entra después del cierre: el resultado se actualiza y el lote lo avisa', () => {
  const tickets = [...F.TICKETS, [6002, '2026-12-24', '20:00', '801', '01', 'JCPRU05', 40]], s = state([dec('area', '801|01', 10, {final: true}), dec('estado', '801|01', 'final', {last: '2026-12-21T09:00', cut: '2026-12-24', date: '2026-12-21'})], tickets), u = unit(results(growers(s)), '801|01');
  assert.equal(u.state, 'final'); assert.equal(u.late, true); near(u.tons, 103.5); near(u.tch.value, 10.35); assert.equal(u.closed, '2026-12-21');
});
test('estimación en cero o lote sin estimado: se cuenta lo real, sin porcentaje ni división por cero', () => {
  // 88001: intercambio, sin aforo · 802|04: fuera del plan, con 200 t en octubre · 803|01: 3 ha, 90 t en octubre y cero en diciembre.
  const R = results(wide(state([], [...F.TICKETS, [6003, '2026-12-23', '09:00', '880', '01', 'JCPRU05', 20], [6004, '2026-12-23', '10:00', '803', '01', 'JCPRU06', 15], [6005, '2026-12-23', '11:00', '802', '04', 'JCPRU07', 50]])));
  const out = unit(R, '?|88001'), zero = unit(R, '803|01'), aside = unit(R, '802|04'); assert.equal(out.octubre, null); near(out.tons, 20); assert.equal(out.pending, 0); near(R.all.tons, 238.15); near(R.all.octubre.share, 218.15 / 5710.35, 'el intercambio no entra en el avance'); assert.deepEqual([zero.dic.tons, zero.dic.share, zero.dic.surplus], [0, null, null]); near(zero.octubre.share, 15 / 90); assert.equal(aside.plan, null); near(aside.octubre.share, .25);
  assert.equal(total([]).octubre, null); assert.equal(total([]).tons, null); assert.equal(tone(null), 'same'); assert.equal(tone(0.001), 'same'); assert.equal(tone(2), 'up');
});
test('con entregas fuera del filtro de fechas no hay TCH, y el estado no cambia', () => {
  const d = close('801|01', 10), a = unit(results(growers(state(d))), '801|01'), b = unit(results(growers(state(d, F.TICKETS, '2026-12-21'))), '801|01'); assert.equal(b.state, a.state); assert.equal(b.tch, null); near(b.tons, 28.5); assert.equal(b.pending, 0);
});
test('un lote finalizado sin estimado oficial no mejora el resultado de los demás: su caña se informa aparte', () => {
  const R = results(wide(state([...close('801|01', 10), ...close('?|88001', 5)], T200))), f = R.final;
  near(f.tons, 263.5, 'la caña recibida se cuenta toda'); near(f.octubre.surplus, 63.5 - 600, 'el déficit es solo de lo estimado'); near(f.octubre.share, 63.5 / 600); near(f.physical, 1, 'la tierra sin estimado no es avance'); near(f.octubre.tchChange, 6.35 - 60);
  assert.deepEqual([f.extra.lots, f.extra.tons], [1, 200]); assert.equal(unit(R, '801|01').octubre.surplus, f.octubre.surplus);
});
test('con el filtro de entregas un lote en cosecha no pasa a pendiente', () => {
  const R = results(growers(state([], F.TICKETS, '2026-12-23'))), u = unit(R, '801|01'); assert.equal(u.tons, null, 'sin entregas en esas fechas'); assert.equal(u.state, 'cosecha'); assert.ok(!R.pending.units.includes(u));
});
test('«por cosechar» es el mismo en la pantalla y en los reportes, también con un lote cerrado sin entregas', () => {
  for (const d of [[], [dec('estado', '802|01', 'final', {last: null, cut: '2026-12-24', date: '2026-12-24'})], close('801|01', 10)]) { const rows = growers(state(d)); near(compare(rows).est.pending, results(rows).all.pending, `con ${d.length} decisiones`); }
});
test('un bloque mezclado con un lote sin estimado oficial no se mide contra la estimación del otro', () => {
  const mix = dec('bloque', 'b9', {name: 'Mz', lots: ['801|01', '?|88001'], mixed: true}), rows = wide(state([mix], T200)), R = results(rows), u = unit(R, '801|01');
  assert.equal(u.octubre.apart, true); assert.deepEqual([u.octubre.share, u.octubre.surplus, u.physical], [null, null, null]); near(R.all.extra.tons, 263.5); near(R.all.pending, versus(rows, 'octubre').pending); near(u.plan.share, 263.5 / 1640, 'el plan sí trae los dos lotes');
});
test('con el filtro de entregas un finalizado no muestra un déficit que no es suyo, y una unidad no cambia de estado', () => {
  for (const since of ['2026-12-21', '2026-12-23']) { const R = results(growers(state(close('801|01', 10), F.TICKETS, since))), u = unit(R, '801|01'); assert.equal(u.state, 'final'); assert.deepEqual([u.octubre.surplus, u.octubre.change, R.final.octubre.surplus, R.final.under], [null, null, null, 0], since); }
  const tk = [...F.TICKETS, [6005, '2026-12-20', '10:00', '801', '09A', 'JCPRU06', 100]], d = [dec('division', '801|09', 'separados'), ...close('801|09', 6)], a = results(growers(state(d, tk))), b = results(growers(state(d, tk, '2026-12-22')));
  assert.equal(unit(b, '801|09').state, unit(a, '801|09').state); assert.equal(b.final.lots, a.final.lots);
});
test('«En cosecha» decidido por una persona cuenta aunque no haya entregas; el TCH de un conjunto con lotes abiertos no es definitivo', () => {
  const R = results(growers(state([dec('estado', '802|01', 'cosecha', {last: null, cut: '2026-12-24'})]))); assert.equal(unit(R, '802|01').state, 'cosecha');
  const P = results(growers(state(close('801|01', 10)))); assert.equal(P.final.tch.confirmed, true); assert.equal(P.all.tch.confirmed, false);
});
test('reporte oficial: el lote que existe solo en el reestimado no se nombra ni se cuenta, y su caña sigue en el renglón de octubre', () => {
  const s = state([], [...F.TICKETS, [6005, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 300]]), rows = growers(s), off = results(rows, {hide: onlyDecember}), all = results(rows), u = unit(off, '801|09');
  assert.equal(u.name, 'Lote 09'); assert.equal(u.lots, 1); near(u.octubre.share, 300 / 630); assert.equal(unit(all, '801|09').name, 'Lotes 09 y 09A'); assert.equal(off.all.lots + 1, all.all.lots); near(off.all.tons, all.all.tons);
});
const book = () => { globalThis.window = globalThis; if (!globalThis.XLSX) vm.runInThisContext(fs.readFileSync(new URL('../modules/cosecha/vendor/xlsx.bundle.js', import.meta.url), 'utf8')); return globalThis.XLSX; };
/** Lee una hoja del Excel: encabezado en la fila 4 (doble si agrupa columnas), datos y total. Las columnas se nombran «grupo + rótulo». */
const sheet = (X, wb, name) => { const A = X.utils.sheet_to_json(wb.Sheets[name], {header: 1, defval: ''}), two = A[3].includes('TCH'); let group = ''; const keys = A[3].map((top, c) => { const low = two ? A[4][c] : ''; if (!low) { group = ''; return top; } if (top) group = top; return group + ' ' + low; }), rows = A.slice(two ? 5 : 4).map(r => Object.fromEntries(keys.map((k, c) => [k, r[c]]))), at = rows.findIndex(r => /^TOTAL/.test(r[keys[0]])); return {top: A.slice(0, 3).map(r => r[0]), keys, rows: at < 0 ? rows : rows.slice(0, at), total: rows[at]}; };
const NUM = ['Área (ha)', 'TCH Estimado', 'TCH Real', 'TCH Diferencia', 'TONELADAS Estimadas', 'TONELADAS Reales', 'TONELADAS Diferencia', 'Variación TCH (%)'], same = (r, want, msg) => want.forEach((v, i) => assert.ok(Math.abs(r[NUM[i]] - v) < 1e-9, `${msg} · ${NUM[i]}: ${r[NUM[i]]} ≠ ${v}`));
test('Excel de cosecha: el resultado es solo de los finalizados, lo demás va en su hoja, y el reestimado cambia el estimado sin quitar el oficial', async () => {
  const {executiveBook, fileName} = await reports(), X = book(), s = state([...close('801|01', 10), ...close('803|02A', 12)]), rows = growers(s), m = {title: 'Productores', zafra, cut: s.cut, hour: '18:05', at: '2026-12-26T12:00:00Z', note: '', blocks: []}, tickets = rows.flatMap(r => r.tickets);
  const read = ref => { const bytes = executiveBook(results(rows, {hide: ref === 'dic' ? null : onlyDecember}), {...m, ref}, X, {tickets}), wb = X.read(new Uint8Array(bytes), {type: 'array'}), z = X.CFB.read(new Uint8Array(bytes), {type: 'array'}); return {wb, frozen: z.FullPaths.filter((p, i) => /worksheets\/sheet\d+\.xml$/.test(p) && new TextDecoder().decode(new Uint8Array(z.FileIndex[i].content)).includes('state="frozen"')).length, text: wb.SheetNames.map(n => JSON.stringify(X.utils.sheet_to_json(wb.Sheets[n], {header: 1}))).join('\n')}; };
  const a = read('octubre'), b = read('dic'), SHEETS = ['Resumen', 'Por finca', 'Detalle por lote', 'En cosecha', 'Pendientes', 'Báscula']; assert.deepEqual(a.wb.SheetNames, SHEETS); assert.deepEqual(b.wb.SheetNames, SHEETS); assert.equal(a.frozen, 6); assert.equal(b.frozen, 6);
  assert.doesNotMatch(a.text, /reest|diciembre|09A/i); assert.match(a.text, /Datos de báscula al 24-Dic-2026 18:05 · Est\. oficial/); assert.match(b.text, /Reest\. Dic-26, no oficial/); assert.doesNotMatch(a.text, /no oficial/i); assert.doesNotMatch(a.text + b.text, /parcial/i);
  // 801|01: 63.50 t en 10 ha contra 600 t a 60 · 803|02A: 56.00 t en 12 ha contra 660 t a 55. El total es Σt ÷ Σha de los mismos lotes.
  const fin = sheet(X, a.wb, 'Detalle por lote'); assert.deepEqual(fin.rows.map(r => [r.Finca, r.Lote]), [['Finca Prueba Tres', '02A'], ['Finca Prueba Uno', '01']]); same(fin.rows[0], [12, 55, 56 / 12, 56 / 12 - 55, 660, 56, -604, 56 / 12 / 55 - 1], '803|02A'); same(fin.rows[1], [10, 60, 6.35, -53.65, 600, 63.5, -536.5, 6.35 / 60 - 1], '801|01'); same(fin.total, [22, 1260 / 22, 119.5 / 22, 119.5 / 22 - 1260 / 22, 1260, 119.5, -1140.5, 119.5 / 1260 - 1], 'total');
  const farms = sheet(X, a.wb, 'Por finca'); assert.deepEqual(farms.rows.map(r => [r.Finca, r.Lotes]), [['Finca Prueba Tres', 1], ['Finca Prueba Uno', 1]]); same(farms.total, NUM.map(k => fin.total[k]), 'el consolidado es el del detalle');
  const act = sheet(X, a.wb, 'En cosecha'); assert.deepEqual(act.rows.map(r => [r.Finca, r.Lote, r['Área (ha)'], r['TCH estimado'], r['Toneladas estimadas'], r['Toneladas recibidas']]), [['Finca Prueba Uno', '02', 20, 70, 1400, 33.65]]); near(act.rows[0]['% recibido'], 33.65 / 1400); assert.ok(!act.keys.some(k => /TCH real|Diferencia|Variación/.test(k)), 'un lote en cosecha no lleva resultado');
  const R = results(rows, {hide: onlyDecember}), wait = sheet(X, a.wb, 'Pendientes'); near(wait.total['Toneladas estimadas'], 5710.35 - 2660); near(wait.rows.reduce((n, r) => n + (r['Toneladas estimadas'] || 0), 0), 5710.35 - 2660); near(R.all.octubre.tons, 5710.35);
  const sum = Object.fromEntries(X.utils.sheet_to_json(a.wb.Sheets.Resumen, {header: 1, defval: ''}).slice(3).filter(r => r[0]).map(r => [r[0], r[1]])); near(sum['Diferencia (Ton)'], -1140.5); near(sum['Estimado oficial'], 5710.35); near(sum['Saldo de la zafra'], 5710.35 - 153.15);
  // Con el reestimado: 500 t a 50 y 720 t a 60; lo real no cambia y las toneladas oficiales quedan al lado.
  const dic = sheet(X, b.wb, 'Detalle por lote'); same(dic.rows[1], [10, 50, 6.35, -43.65, 500, 63.5, -436.5, 6.35 / 50 - 1], '801|01 con reestimado'); same(dic.total, [22, 1220 / 22, 119.5 / 22, 119.5 / 22 - 1220 / 22, 1220, 119.5, -1100.5, 119.5 / 1220 - 1], 'total con reestimado'); near(dic.total['Toneladas oficiales'], 1260);
  const bas = X.utils.sheet_to_json(a.wb.Sheets['Báscula'], {range: 3}); assert.equal(bas.length, tickets.length + 1); assert.equal(bas.at(-1)['Guía'], 'TOTAL'); near(bas.at(-1).Toneladas, 153.15);
  assert.equal(fileName({...m, ref: 'octubre'}, 'Cosecha'), 'Cosecha_Productores_24-Dic-2026'); assert.match(fileName({...m, ref: 'dic', partial: true}, 'Cosecha'), /_seleccion_reestimado_/); assert.match(fileName({...m, ref: 'optimista'}, 'Cosecha'), /_optimista_/);
  // Optimista: octubre + 4 TCH en cada lote del ejemplo. Cambia lo estimado; lo real, el área y los finalizados quedan iguales.
  const c = read('optimista'), opt = sheet(X, c.wb, 'Detalle por lote'); assert.match(c.text, /Est\. optimista, no oficial/); same(opt.rows[1], [10, 64, 6.35, -57.65, 640, 63.5, -576.5, 6.35 / 64 - 1], '801|01 con optimista'); near(opt.total['Área (ha)'], 22); near(opt.total['TONELADAS Reales'], 119.5); near(opt.total['Toneladas oficiales'], 1260);
});

/* ---------- Renglón comparativo (comparative): el de la pantalla, el PDF, la imagen y el Excel. Cifras calculadas a mano. ----------
   Oficial (octubre): 801|01 10 ha a 60 = 600 t · 801|02 20 ha a 70 = 1,400 t · 803|02A 12 ha a 55 = 660 t · 802|01 12.37 ha a 55 = 680.35 t. El 88001 (intercambio) no tiene estimado oficial.
   Reestimado: 801|02 18 ha a 65 = 1,170 t. Báscula: 63.50 t (801|01), 33.65 t (801|02) y 56.00 t (803|02A). */
const farm = (units, name) => comparative(byFarm(units).find(f => f.name === name)), block = (id, name, lots, mixed) => dec('bloque', id, {name, lots, mixed}), blocksOf = s => s.blocks, VOID = {tchReal: null, dTch: null, dT: null, varTch: null}, has = (c, o, msg) => { for (const [k, v] of Object.entries(o)) v === null ? assert.equal(c[k], null, `${msg} ${k}`) : near(c[k], v, `${msg} ${k}`); };
test('comparativo: área, toneladas y TCH de un total salen de los mismos lotes; la caña sin estimación se informa aparte', () => {
  const R = results(wide(state([...close('801|01', 10), ...close('?|88001', 5)], T200))), c = comparative({units: delivered(R, 'final')});
  has(c, {area: 10, tReal: 63.5, tchReal: 6.35, tEst: 600, dT: -536.5, extra: 200}, 'solo 801|01'); near(c.tReal / c.area, c.tchReal); assert.equal(c.rated, true); assert.equal(c.missing, null); assert.deepEqual(totalNotes(c), ['Sin estimado oficial: 200.00 Ton recibidas, que no entran en este comparativo.']);
  const D = results(growers(state([], [...F.TICKETS, [6009, '2026-12-23', '09:00', '802', '02', 'JCPRU05', 50]]))), d = comparative({units: delivered(D)}, 'dic'); near(d.tReal, 153.15); assert.equal(d.extra, 50); assert.match(totalNotes(d, 'dic')[0], /^Sin reestimado de diciembre: 50\.00 Ton/); const o = comparative({units: delivered(D)}); near(o.tReal, 203.15, 'contra octubre esa caña sí tiene estimado'); assert.equal(o.extra, null);
});
test('comparativo: una finca cuyos lotes no tienen estimación muestra las toneladas que entregó, sin contarlas dos veces', () => {
  let c = farm(delivered(results(wide(state([...close('801|01', 10), ...close('?|88001', 5)], T200))), 'final'), 'Ingenio Vecino'); assert.deepEqual([c.area, c.tReal, c.extra, c.tEst, c.dT, c.varTch, c.rated], [5, 200, null, null, null, null, false]);
  const units = delivered(results(wide(state([], T200))), 'cosecha'); c = farm(units, 'Ingenio Vecino'); assert.deepEqual([c.tReal, c.extra], [200, null]); const all = comparative({units}); near(all.tReal, 153.15); assert.equal(all.extra, 200);
});
test('comparativo: un finalizado sin área confirmada no entra en el resultado y se dice cuánto es', () => {
  // 803|02A sin área; después con un área anotada pero sin confirmar: en los dos casos no hay TCH ni diferencia.
  for (const more of [[], [dec('area', '803|02A', 12)]]) { const R = results(growers(state([...close('801|01', 10), ...more, dec('estado', '803|02A', 'final')]))), c = comparative({units: delivered(R, 'final')}), lot = comparative(unit(R, '803|02A'));
    has(lot, {...VOID, tReal: 56, tEst: 660}, 'renglón'); assert.equal(lot.rated, false); has(c, {area: 10, tReal: 63.5, tEst: 600, tchReal: 6.35, dT: -536.5}, 'total'); assert.deepEqual(c.missing, {lots: 1, tons: 56}); assert.match(totalNotes(c)[0], /^Falta confirmar el área de 1 lote finalizado \(56\.00 Ton\)/); }
});
test('comparativo: un lote en cosecha no lleva TCH real, diferencia ni variación, aunque pase del estimado o tenga área trabajada', () => {
  const R = results(growers(state([dec('area', '801|01', 4)], [...F.TICKETS, [6001, '2026-12-23', '09:00', '801', '01', 'JCPRU05', 700]]))), c = comparative(unit(R, '801|01')), all = comparative({units: delivered(R)});
  has(c, {...VOID, area: 10, tEst: 600, tReal: 763.5, share: 763.5 / 600, worked: 4}, '801|01'); assert.equal(c.final, false); has(all, {...VOID, tReal: 853.15, tEst: 2660, share: 853.15 / 2660}, 'conjunto'); assert.equal(unit(R, '801|01').state, 'cosecha', 'pasar del 100 % no lo finaliza');
  const dic = comparative(unit(R, '801|02'), 'dic'); has(dic, {area: 18, tchEst: 65, tEst: 1170, tReal: 33.65}, 'con el reestimado, el área y el estimado son los de diciembre');
});
test('comparativo: finalizados y en cosecha juntos no dan un resultado; cada parte da el suyo', () => {
  const R = results(growers(state(close('801|01', 10)))), all = comparative({units: delivered(R)}); has(all, VOID, 'mezcla'); assert.equal(all.state, 'mixto'); has(comparative(R.final), {tReal: 63.5, dT: -536.5}, 'finalizados'); near(comparative(R.active).tReal, 89.65);
});
test('comparativo: un finalizado sin entregas con área cosechada registrada usa esa área, en su renglón y en el total', () => {
  const R = results(growers(state([...close('802|01', 5), ...close('801|01', 10)]))), c = comparative(unit(R, '802|01')), all = comparative({units: delivered(R, 'final')});
  has(c, {area: 5, tchReal: 0, tReal: 0, tEst: 680.35, dT: -680.35, tchEst: 55, varTch: -1}, '802|01'); has(all, {area: 15, tchReal: 63.5 / 15, tReal: 63.5, tEst: 1280.35, tchEst: 1280.35 / 22.37}, 'total');
  near(comparative(unit(results(growers(state([dec('estado', '802|01', 'final', {date: '2026-12-24'})]))), '802|01')).area, 12.37);
});
test('bloque con cargas mezcladas: el resultado es del conjunto y cada lote conserva sus toneladas y boletos, sin rendimiento propio', () => {
  const s = state([block('b1', '01 y 02', ['801|01', '801|02'], true), ...close('801|01', 10), ...close('801|02', 20)]), R = results(growers(s)), [e] = entries(delivered(R, 'final'), blocksOf(s));
  assert.deepEqual([e.name, e.sub, e.codes, e.tickets], ['Bloque 01+02', '', '01+02', 5]); has(e.c, {area: 30, tEst: 2000, tReal: 97.15, tchReal: 97.15 / 30, tchEst: 2000 / 30, dT: 97.15 - 2000}, 'bloque');
  assert.deepEqual(e.kids.map(k => [k.name, k.tickets]), [['Lote 01', 3], ['Lote 02', 2]]); has(e.kids[0].c, {...VOID, area: 10, tEst: 600, tReal: 63.5}, 'lote 01'); has(e.kids[1].c, {...VOID, area: 20, tEst: 1400, tReal: 33.65}, 'lote 02');
  has(comparative(R.final), {area: 30, tReal: 97.15}, 'el total no cuenta dos veces'); assert.equal(entries([unit(results(growers(s).filter(r => r.id !== '801|02')), '801|01')], blocksOf(s))[0].c.rated, false, 'elegido a medias no tiene resultado');
});
test('bloque sin mezclar: el total y cada lote con su resultado; con estados distintos no se consolida', () => {
  const b = block('b2', 'Los de arriba', ['801|01', '801|02'], false), s = state([b, ...close('801|01', 10), ...close('801|02', 16)]), R = results(growers(s)), [e] = entries(delivered(R, 'final'), blocksOf(s));
  assert.deepEqual([e.name, e.sub, e.block], ['Bloque Los de arriba', 'Lotes 01+02', 'b2']); has(e.c, {area: 26, tReal: 97.15, tchReal: 97.15 / 26, tEst: 600 + 16 * 70, dT: 97.15 - 1720, tFull: 2000}, 'bloque: contra lo estimado para las hectáreas cosechadas'); has(e.kids[1].c, {area: 16, tchReal: 33.65 / 16, tEst: 1120, dT: 33.65 - 1120, tFull: 1400}, 'lote 02 con su área corregida'); has(comparative(R.final), {area: 26, tReal: 97.15}, 'total');
  const half = state([b, ...close('801|01', 10)]), H = results(growers(half)); assert.deepEqual(entries(delivered(H, 'final'), blocksOf(half)).map(x => [x.name, x.kids.length]), [['Lote 01', 0]]);
});
test('zafra: lo pendiente es lo estimado de los lotes sin empezar, no la meta menos lo recibido', () => {
  const R = results(growers(state(close('801|01', 10))), {hide: onlyDecember}), Z = season(R); has(Z, {goal: 5710.35, area: 95.37, tch: 5710.35 / 95.37, got: 153.15, share: 153.15 / 5710.35, left: 5557.2}, 'avance'); near(Z.waiting.tEst, 5710.35 - 2660); assert.ok(Math.abs(Z.waiting.tEst - (Z.goal - Z.got)) > 1000); near(Z.result.dT, -536.5); near(Z.open.tReal, 89.65); assert.throws(() => season(R, 'oficial'), /Referencia desconocida/, 'una clave vieja no devuelve «sin estimación» en silencio'); assert.equal(Z.lots.final, 1); const L = season(R, 'octubre', 10); has(L, {got: 163.15, counted: 153.15, extra: 10, share: 153.15 / 5710.35, left: 5557.2}, 'los boletos sin conciliar se ven y no suben el avance');
});
test('un boleto que SIAGRI corrige después del cierre actualiza las toneladas y no se confunde con una entrega nueva', () => {
  const load = (id, tickets, cut, prev) => makeLoad({id, review: reviewFile(recognize(F.bascula(tickets)).tickets, {current: prev?.tickets || new Map(), zafra, resolve: (f, l) => resolveLot(compute({sources, loads: [], decisions: [], maestro, zafra}).program, f, l)}), zafra, fileName: id, sha256: id, loadedAt: cut + 'T20:00:00Z', device: 'P', cut: {date: cut}, scope: 'completo'}), a = load('a', F.TICKETS, '2026-12-24'), run = (loads, d) => compute({sources, loads, decisions: d, maestro, zafra}), one = run([a], []);
  const d = [dec('area', '801|01', 10, {final: true}), dec('estado', '801|01', 'final', {last: one.rows.get('801|01').lastSeen, cut: '2026-12-24'})], fixed = run([a, load('b', F.TICKETS.map(t => t[0] === 5003 ? [5003, '2026-12-22', '07:00', ...t.slice(3, 6), 30] : t), '2026-12-25', one)], d), extra = run([a, load('c', [...F.TICKETS, [6100, '2026-12-25', '07:00', '801', '01', 'JCPRU09', 10]], '2026-12-25', one)], d);
  near(fixed.rows.get('801|01').tons, 65); assert.equal(fixed.rows.get('801|01').late.length, 0, 'corregido, no nuevo'); assert.equal(fixed.rows.get('801|01').state, 'final'); assert.equal(extra.rows.get('801|01').late.length, 1, 'una entrega nueva sí avisa'); assert.equal(extra.rows.get('801|01').state, 'final', 'y no cambia la decisión');
});

test('bloque mezclado: lo registrado en cada lote se consulta aparte, sin volverse un resultado', () => {
  const s = state([block('b1', '01 y 02', ['801|01', '801|02'], true), ...close('801|01', 10), ...close('801|02', 20), ...close('803|02A', 12)]), R = results(growers(s), {hide: onlyDecember}), e = entries(delivered(R, 'final'), blocksOf(s)).find(x => x.block);
  // Registrado: 63.50 t en 10 ha contra 60 y 33.65 t en 20 ha contra 70. El renglón sigue sin TCH real, diferencias ni color.
  has(e.kids[0].c, {...VOID}, 'modelo'); assert.equal(e.kids[0].c.rated ?? false, false); has(shown(e.kids[0].c), {tchReal: 6.35, dTch: -53.65, dT: -536.5, varTch: 6.35 / 60 - 1}, 'consulta 01'); has(shown(e.kids[1].c), {tchReal: 1.6825, dT: 33.65 - 1400}, 'consulta 02'); assert.equal(shown(e.kids[0].c).soft, true); assert.equal(shown(e.c), e.c, 'el bloque no lleva marca');
});
test('Excel con un bloque mezclado: mostrar u ocultar el detalle no cambia ninguna cifra', async () => {
  const {executiveBook} = await reports(), X = book(), s = state([block('b1', '01 y 02', ['801|01', '801|02'], true), ...close('801|01', 10), ...close('801|02', 20), ...close('803|02A', 12)]), rows = growers(s), R = results(rows, {hide: onlyDecember});
  const read = kids => X.read(new Uint8Array(executiveBook(R, {title: 'P', zafra, cut: s.cut, note: '', blocks: blocksOf(s), kids}, X, {tickets: rows.flatMap(r => r.tickets)})), {type: 'array', cellNF: true}), off = read(false), on = read(true), json = (wb, n) => X.utils.sheet_to_json(wb.Sheets[n], {header: 1, defval: ''});
  assert.deepEqual(off.SheetNames, on.SheetNames); for (const n of off.SheetNames) assert.deepEqual(json(off, n), json(on, n), n + ': el detalle por lote sale siempre, se vea o no en el informe');
  const lots = sheet(X, off, 'Detalle por lote'), group = sheet(X, off, 'Detalle por bloque'); assert.deepEqual(lots.rows.map(r => [r.CodLote, r.Lote, r.Bloque, r.Condición]), [['80302A', '02A', '', ''], ['80101', '01', 'Bloque 01+02', 'Cargas mezcladas'], ['80102', '02', 'Bloque 01+02', 'Cargas mezcladas']]); assert.ok(lots.rows.every(r => typeof r.Lote === 'string' && typeof r.CodLote === 'string'), 'los códigos son texto: conservan sus ceros');
  // Cada lote, lo que SIAGRI registró en él: 63.50 y 33.65. El rendimiento válido es el del bloque: 97.15 t en 30 ha.
  assert.deepEqual(lots.rows.slice(1).map(r => [r['Área (ha)'], r['TONELADAS Reales']]), [[10, 63.5], [20, 33.65]]); near(lots.total['TONELADAS Reales'], 153.15); near(lots.total['Área (ha)'], 42); assert.deepEqual(group.rows.map(r => [r.Bloque, r['Lotes integrantes'], r.Estado, r.Boletos]), [['Bloque 01+02', '01+02', 'Finalizado', 5]]); same(group.rows[0], [30, 2000 / 30, 97.15 / 30, 97.15 / 30 - 2000 / 30, 2000, 97.15, -1902.85, 97.15 / 2000 - 1], 'bloque'); same(group.total, NUM.map(k => group.rows[0][k]), 'total de los finalizados'); assert.ok(JSON.stringify(json(off, 'Detalle por lote')).includes('el rendimiento válido es el del bloque'));
});
test('Excel: las hojas de lotes y la de bloques concilian, sin repetir lotes, áreas, toneladas ni boletos, con finalizados y en cosecha por separado', async () => {
  // Bloque mezclado y finalizado (801|01 + 802|01), bloque sin mezclar en cosecha (801|02 + 803|02A) y un lote suelto; con las tres referencias.
  const {executiveBook} = await reports(), X = book(), s = state([block('b1', 'Los Cocos', ['802|01', '802|03'], true), ...close('802|01', 12), ...close('802|03', 4), block('b2', '', ['801|01', '801|02'], false)], [...F.TICKETS, [6010, '2026-12-22', '07:00', '802', '01', 'JCPRU01', 41.2], [6011, '2026-12-22', '08:00', '802', '03', 'JCPRU01', 12.4]]), rows = growers(s), sum = (l, k) => l.reduce((n, r) => n + (Number(r[k]) || 0), 0);
  for (const ref of ['octubre', 'optimista', 'dic']) { const wb = X.read(new Uint8Array(executiveBook(results(rows, {hide: ref === 'dic' ? null : onlyDecember}), {title: 'P', zafra, cut: s.cut, note: '', blocks: blocksOf(s), ref}, X, {tickets: rows.flatMap(r => r.tickets)})), {type: 'array'}), T = n => sheet(X, wb, n), fin = T('Detalle por lote'), act = T('En cosecha'), blk = T('Detalle por bloque'), wait = T('Pendientes');
    const codes = [...fin.rows, ...act.rows, ...wait.rows].map(r => r.CodLote); assert.equal(new Set(codes).size, codes.length, ref + ': ningún lote dos veces'); assert.ok(codes.every(Boolean)); assert.deepEqual(blk.rows.map(r => [r.Bloque, r.Estado]), [['Bloque Los Cocos', 'Finalizado'], ['Bloque 01+02', 'En cosecha']]);
    for (const b of blk.rows) { const mine = [...fin.rows, ...act.rows].filter(r => r.Bloque === b.Bloque); assert.equal(mine.map(r => r.Lote).join('+'), b['Lotes integrantes']); assert.ok(b.Estado === 'Finalizado' ? mine.every(r => fin.rows.includes(r)) : mine.every(r => act.rows.includes(r)), 'cada estado en su hoja'); near(sum(mine, 'Área (ha)'), b['Área (ha)'], b.Bloque + ' ha'); near(sum(mine, 'TONELADAS Estimadas') + sum(mine, 'Toneladas estimadas'), Number(b['TONELADAS Estimadas']) || 0, b.Bloque + ' estimadas'); if (b['TONELADAS Estimadas'] === '') assert.ok(mine.every(r => /falta un estimado del grupo/.test(r.Condición)), 'se dice por qué no hay comparación'); near(sum(mine, 'TONELADAS Reales') + sum(mine, 'Toneladas recibidas'), b['TONELADAS Reales'], b.Bloque + ' reales'); if (b['TCH Real'] !== '') near(b['TCH Real'], b['TONELADAS Reales'] / b['Área (ha)'], 'toneladas ÷ área, no un promedio'); }
    near(sum(fin.rows, 'TONELADAS Reales'), fin.total['TONELADAS Reales']); near(sum(act.rows, 'Toneladas recibidas'), act.total['Toneladas recibidas']); near(sum(fin.rows, 'TONELADAS Reales') + sum(act.rows, 'Toneladas recibidas'), 206.75, ref + ': toda la báscula, una vez'); if (ref !== 'octubre') near(sum(fin.rows, 'Toneladas oficiales'), fin.total['Toneladas oficiales']); }
});
test('ingresos: fecha y hora de la báscula, mínimo y máximo del conjunto; sin hora no se inventa una', async () => {
  const s = state(close('801|01', 10)), R = results(growers(s)), all = comparative({units: delivered(R)}); assert.deepEqual([comparative(unit(R, '801|01')).first, comparative(unit(R, '801|01')).last], ['2026-12-20T08:10', '2026-12-21T09:00']); assert.deepEqual([all.first, all.last], ['2026-12-20T08:10', '2026-12-24T18:05']);
  assert.equal(arrivalText('2026-12-27T04:35'), '27-Dic-2026 04:35 h'); assert.equal(arrivalText('2026-12-27T00:00'), '27-Dic-2026'); assert.equal(arrivalText(null), '—');
  const since = results(growers(state([], F.TICKETS, '2026-12-21'))); assert.equal(comparative(unit(since, '801|01')).first, '2026-12-21T09:00', 'respeta el período elegido');
  const {executiveBook} = await reports(), X = book(), wb = X.read(new Uint8Array(executiveBook(R, {title: 'P', zafra, cut: s.cut, note: '', blocks: []}, X)), {type: 'array', cellNF: true}), A = X.utils.sheet_to_json(wb.Sheets['Por finca'], {header: 1, defval: ''}), c = A[3].indexOf('Primer ingreso'), q = wb.Sheets['Por finca'][X.utils.encode_cell({r: 5, c})]; near(q.v % 1, (8 * 60 + 10) / 1440); assert.match(q.z, /hh:mm "h"/);
});
test('después del cierre: una corrección, una guía nueva, una descubierta tarde y una repetida actualizan las toneladas; el área y el cierre no cambian', () => {
  // Lote inventado con las cifras del caso pedido: 6.47 ha a 48 = 310.56 t, con 150.80 t recibidas.
  // El plan trae el mismo lote a 53 TCH: si se colara, la diferencia sería otra.
  const plus = structuredClone(sources), plan = plus.find(x => x.parts.plan).parts.plan; plan.push({...plan[0], code: '80305X', area: 6.47, tch: 53, tons: 342.91});
  const crono = F.cronologico(), farm3 = crono.producers.find(p => p.code === '803').details; farm3.push({...farm3[0], suerte: '05X', codLote: '80305X', area: 6.47, inventoryArea: 6.47, forecast: {season: '26/27', tch: 48, tons: 310.56}, forecastOptimistic: null}); const maestro = maestroReader(buildMaestroView(crono)).list(); const T0 = [...F.TICKETS, [7001, '2026-12-19', '09:52', '803', '05X', 'JCPRU01', 100], [7002, '2026-12-21', '11:55', '803', '05X', 'JCPRU02', 50.8]], ID = [...compute({sources: plus, loads: [], decisions: [], maestro, zafra}).program.lots.values()].find(l => l.code === '80305X').id;
  const run = (loads, d) => compute({sources: plus, loads, decisions: d, maestro, zafra}), load = (id, tickets, cut, prev) => makeLoad({id, review: reviewFile(recognize(F.bascula(tickets)).tickets, {current: prev?.tickets || new Map(), zafra, resolve: (f, l) => resolveLot(run([], []).program, f, l)}), zafra, fileName: id, sha256: id, loadedAt: cut + 'T20:00:00Z', device: 'P', cut: {date: cut}, scope: 'completo'}), a = load('a', T0, '2026-12-24'), one = run([a], []);
  const d = [dec('area', ID, 6.47, {final: true}), dec('estado', ID, 'final', {last: one.rows.get(ID).lastSeen, cut: '2026-12-24'})], see = loads => { const s = run(loads, d), r = s.rows.get(ID), c = comparative(results([...s.rows.values()]).units.find(u => u.rows.some(x => x.id === ID))); assert.deepEqual([r.state, r.harvested, r.area.data.final, c.rated], ['final', 6.47, true, true]); return {s, r, c}; };
  has(see([a]).c, {tReal: 150.8, tchReal: 150.8 / 6.47, dT: -159.76}, 'al cerrar');
  const fix = load('b', T0.map(t => t[0] === 7002 ? [...t.slice(0, 6), 55.8] : t), '2026-12-25', one), x = see([a, fix]); has(x.c, {tReal: 155.8, tchReal: 24.08, dT: -154.76, varTch: 155.8 / 310.56 - 1}, 'corrección de +5 t'); assert.equal((x.c.varTch * 100).toFixed(1), '-49.8'); assert.equal(x.r.late.length, 0); assert.deepEqual(auditRows(x.s, [a, fix]).map(r => [r.guide, r.from, r.to, r.delta]), [['7002', 50.8, 55.8, 5]], 'queda en la auditoría');
  const late = see([a, load('c', [...T0, [7003, '2026-12-25', '06:30', '803', '05X', 'JCPRU03', 10]], '2026-12-25', one)]); has(late.c, {tReal: 160.8, tchReal: 160.8 / 6.47}, 'entrega nueva'); assert.deepEqual(late.r.late.map(t => t.guide), ['7003'], 'avisa para revisar'); assert.equal(late.c.last, '2026-12-25T06:30');
  const found = see([a, load('d', [...T0, [7004, '2026-12-20', '14:10', '803', '05X', 'JCPRU04', 8]], '2026-12-25', one)]); has(found.c, {tReal: 158.8, tchReal: 158.8 / 6.47}, 'guía descubierta después'); assert.equal(found.r.late.length, 0, 'entró antes del cierre: no es un ingreso posterior'); assert.deepEqual([found.c.first, found.c.last], ['2026-12-19T09:52', '2026-12-21T11:55']);
  const again = see([a, load('e', T0, '2026-12-25', one)]); has(again.c, {tReal: 150.8}, 'repetida'); assert.equal(again.r.tickets.length, 2, 'no se duplica');
});
test('cuadro de Cosecha del Maestro: la fecha exacta es la del plan de cosecha; los tramos solo si la incluyen, y nada queda sin decir', async () => {
  const P = await import('../core/harvest/program.js'), f = await import('../core/harvest/format.js'), code = fs.readFileSync(new URL('../modules/produccion/js/harvest-layer.js', import.meta.url), 'utf8'), part = code.slice(code.indexOf('const planDays'), code.indexOf('function lotHtml'));
  const show = (id, op, plan) => { const program = P.buildProgram({sources: [src('op', op), src('plan', plan)], decisions: [], maestro, zafra}), html = new Function('program', 'hasPlan', 'weekText', 'weekRange', 'weekName', 'date', 'esc', part + ';return harvestCell;')(program, () => true, P.weekText, P.weekRange, P.weekName, f.date, f.esc)(program.lots.get(id), '05-Mar-2027'); return html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').slice(1, -1); };
  const plan = edit => { const s = F.plan(); s[0].rows.slice(4).forEach(edit || (() => {})); return s; }, legs = () => { const s = F.operativo(), r = s[2].rows.filter(x => String(x[0]) === '80201')[1]; r[9] += 2; r[11] += 14; return s; };
  assert.equal(show('801|01', F.operativo(), plan()), 'Cosecha prevista|24-Dic-2026|Semana 1 · Mecánico');
  assert.equal(show('802|01', legs(), plan()), 'Cosecha prevista|04-Mar-2027 y 18-Mar-2027|Semana 11 · Mecánico', 'los dos tramos');
  assert.equal(show('802|01', legs(), plan(r => { if (r[4] === '80201') r[1] += 20; })), 'Cosecha prevista|24-Mar-2027|Semana 11 · Mecánico', 'una logística vieja no reemplaza la fecha del plan');
  assert.equal(show('802|02', F.operativo(), plan(r => { if (r[4] === '80202') r[1] = null; })), 'Cosecha prevista|Semana 5|Mecánico · Otra fecha en el Maestro: 05-Mar-2027', 'con semana y sin fecha no es «Sin programar»');
  assert.equal(show('802|04', F.operativo(), plan()), 'Cosecha prevista|Sin programar|Mecánico · Otra fecha en el Maestro: 05-Mar-2027');
});
test('tablero: dos lotes divididos que la báscula no distingue se abren y se cierran cada uno por su cuenta', async () => {
  const {farmLots} = await import('../modules/cosecha/js/views-board.js'), {S} = await import('../modules/cosecha/js/state.js'), R = results(growers(state([], [...F.TICKETS, [6400, '2026-12-23', '09:00', '801', '09', 'JCPRU05', 30]]))), one = R.units.find(u => u.rows.length > 1 && !u.rows[0].mixed);
  assert.ok(one, 'hay un lote dividido con su caña junta'); S.calc = {blocks: []}; const other = {...one, id: 'otro'}, keys = [...farmLots('cosecha', [one, other]).matchAll(/data-act="plegar" data-value="([^"]+)"/g)].map(m => m[1]);
  assert.equal(keys.length, 2); assert.equal(new Set(keys).size, 2, keys.join()); assert.ok(keys.every(k => !/null/.test(k)));
});
test('detalle de báscula: cada boleto una vez, en orden de llegada, con lo vigente de SIAGRI y conciliado con el informe', () => {
  const s = state(close('801|01', 10)), rows = growers(s).filter(r => ['801|01', '801|02'].includes(r.id)), R = results(rows), list = rows.flatMap(r => r.tickets), w = weighing([...list, ...list], R);
  assert.equal(w.n, 5, 'repetir un boleto no lo cuenta dos veces'); near(w.tons, 97.15); assert.equal(w.matches, true); near(w.done, 63.5); near(w.open, 33.65); assert.deepEqual(w.list.map(q => q.ts), w.list.map(q => q.ts).sort()); assert.deepEqual(w.lots.map(l => [l.lot, l.n]), [['01', 3], ['02', 2]]); near(w.lots.reduce((n, l) => n + l.tons, 0), w.tons); near(w.days.reduce((n, l) => n + l.tons, 0), w.tons); assert.deepEqual([w.haul.jaula.n, w.haul.jaula.tickets, w.haul.carreta.n], [3, 4, 1]); near(w.mean, w.haul.jaula.tons / 3, 'el promedio es solo de jaulas'); near(w.haul.jaula.tons + w.haul.carreta.tons, 97.15);
  assert.deepEqual([w.cages, w.others, w.onlyCages], [2, 1, false], 'un camión no es una jaula, y una jaula que vuelve se cuenta una vez'); assert.equal(weighing(list.map((q, i) => i ? q : {...q, cage: null}), R).cages, null, 'sin la jaula de un boleto no hay total');
  assert.equal(weighing(list.slice(1), R).matches, false, 'si falta un boleto, lo dice'); assert.deepEqual([w.decimals, weighing([{...list[0], tons: 16.207}], R).decimals], [2, 3]); assert.equal(weighing([list[0]], R, {inRange: list[0].tons}).matches, true);
});
test('detalle de báscula después del cierre: la guía corregida entra una vez con su último peso y la nueva se suma, sin reabrir el lote', () => {
  const later = [...F.TICKETS.map((q, i) => i ? q : [...q.slice(0, 6), q[6] + 5]), [6500, '2026-12-26', '07:30', '801', '01', 'JCPRU05', 20]], s = state(close('801|01', 10), later), rows = growers(s).filter(r => r.id === '801|01'), R = results(rows), w = weighing(rows[0].tickets, R);
  assert.equal(R.final.lots, 1); assert.equal(w.n, 4); near(w.tons, 63.5 + 5 + 20); assert.equal(w.matches, true); assert.equal(w.last, '2026-12-26T07:30'); assert.equal(w.list.filter(q => q.guide === String(F.TICKETS[0][0])).length, 1);
});
test('detalle de báscula: lo que el informe deja fuera de sus totales se dice aparte y no se presenta como igual', async () => {
  const s = state([...close('801|01', 10), dec('estado', '803|02A', 'final', {last: null, cut: '2026-12-24', date: '2026-12-24'})]), rows = growers(s).filter(r => ['801|01', '803|02A'].includes(r.id)), R = results(rows), w = weighing(rows.flatMap(r => r.tickets), R), told = comparative({units: delivered(R, 'final')}).tReal;
  near(told, 63.5); near(w.done, told, 'la cifra que ve el productor'); near(w.aside, 56); near(w.tons, 119.5); assert.equal(w.matches, true); near(w.done + w.open + w.aside, w.tons);
  const {executiveBook} = await reports(), wb = book(), read = wb.read(new Uint8Array(executiveBook(R, {title: 'P', zafra, cut: {date: '2026-12-24'}, at: '2026-12-26T12:00:00Z', blocks: [], annex: w}, wb, {tickets: []})), {type: 'array'}), sum = Object.fromEntries(wb.utils.sheet_to_json(read.Sheets.Resumen, {header: 1}).map(r => [r[0], r[1]])); near(sum['Toneladas del informe'], 63.5); near(sum['Fuera de los totales del informe (Ton)'], 56); near(sum['Diferencia con el informe (Ton)'], 0);
});
test('Excel con detalle de báscula: reemplaza la hoja Báscula, resume y concilia; sin pedirlo, el libro queda como siempre', async () => {
  const {executiveBook} = await reports(), s = state(close('801|01', 10)), rows = growers(s).filter(r => r.id === '801|01'), R = results(rows), t = rows[0].tickets, m = {title: 'P', zafra, cut: {date: '2026-12-24'}, at: '2026-12-26T12:00:00Z', blocks: []}, lib = book();
  const names = annex => lib.read(new Uint8Array(executiveBook(R, {...m, annex}, lib, {tickets: t})), {type: 'array'}).SheetNames; assert.ok(names(null).includes('Báscula') && !names(null).includes('Detalle de báscula')); assert.ok(names(weighing(t, R)).includes('Detalle de báscula') && !names(weighing(t, R)).includes('Báscula'));
});
test('resumen de Avance: el área cosechada es la confirmada al finalizar, el TCH es toneladas ÷ hectáreas y lo que está en cosecha no entra en el resultado', async () => {
  const {harvestedArea, summary} = await avance(), plain = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  // 801|01: 63.50 en 10 ha (octubre 600) · 803|02A: 56.00 en 12 ha (octubre 660) · en cosecha 801|02 con 33.65 · estimado oficial 5,710.35 en 95.37 ha.
  const R = results(growers(state([...close('801|01', 10), ...close('803|02A', 12), dec('area', '801|02', 7)])), {hide: onlyDecember}), Z = season(R), a = harvestedArea(R), text = plain(summary(R, Z, {states: {final: 2, cosecha: 1}}));
  near(a.done, 22, 'el área de un lote que sigue en cosecha no cuenta como cosechada confirmada'); near(a.goal, 95.37); near(Z.result.tchReal, 119.5 / 22); assert.notEqual(Math.round(Z.result.tchReal * 100), Math.round((6.35 + 56 / 12) / 2 * 100), 'no es un promedio de TCH');
  for (const x of ['Toneladas 2.7 % Ingresadas 153.15 Ton Estimadas 5,710.35 Ton', 'Área 23.1 % Cosechada confirmada 22.00 ha Estimada 95.37 ha', '2 finalizados 1 en cosecha 8 pendientes', '2 lotes · 22.00 ha', 'TCH 57.27 5.43 -51.84', 'Toneladas 1,260.00 119.50 -1,140.50', '-90.5 %', 'En cosecha 1 lote 33.65 Ton 2.4 % de lo estimado', 'Lotes pendientes 8 · 53.37 ha 3,050.35 Ton estimadas', 'Saldo de la zafra estimado menos ingresado 5,557.20 Ton']) assert.ok(text.includes(x), `${x} en ${text}`);
  // Con el reestimado cambian lo estimado y el porcentaje; lo ingresado y el área cosechada, no.
  const dic = plain(summary(R, season(R, 'dic'))); assert.match(dic, /Ingresadas 153\.15 Ton Estimadas 3,458\.50 Ton/); assert.match(dic, /Cosechada confirmada 22\.00 ha/); assert.match(dic, /TCH 55\.45 5\.43/);
  const none = results(growers(state())), t0 = summary(none, season(none)); assert.match(t0, /Todavía no hay lotes finalizados/); assert.doesNotMatch(t0, /NaN|undefined|Infinity/); near(harvestedArea(none).done, 0);
  const noArea = results(growers(state([dec('estado', '801|01', 'final', {date: '2026-12-24'})]))); near(harvestedArea(noArea).done, 0, 'sin área confirmada no se deduce de las toneladas'); assert.doesNotMatch(summary(noArea, season(noArea)), /NaN|undefined/);
});
test('un grupo que no se puede separar y al que le falta un estimado no da porcentaje en ninguna pantalla', async () => {
  const {versus} = await import('../modules/cosecha/js/metrics.js'), {compare} = await import('../modules/cosecha/js/compare.js');
  // Bloque de cargas mezcladas del 801|01 (octubre 600 t, 63.50 recibidas) con el 88001 (sin estimado oficial, 200). Contra los 600 daría 43.9 %, y con más caña pasaría de 100.
  const all = wide(state([dec('bloque', 'b9', {name: 'Mz', lots: ['801|01', '?|88001'], mixed: true})], T200)), pick = ids => all.filter(r => ids.includes(r.id)), rows = pick(['801|01', '?|88001']), R = results(rows), v = versus(rows, 'octubre'), c = compare(rows).est, Z = season(R);
  assert.deepEqual([v.share, c.share, R.all.octubre.share, Z.share], [null, null, null, null]); near(c.out, 263.5, 'la caña se informa aparte'); near(Z.extra, 263.5); near(Z.got, 263.5); assert.equal(Z.counted, 0); near(Z.goal, 600, 'el estimado del lote no se toca');
  // Los demás lotes sí se miden, sin la caña ni el estimado de ese grupo: 801|02, 33.65 de 1,400.
  const more = pick(['801|01', '?|88001', '801|02']), w = compare(more).est; near(w.base, 1400); near(w.share, 33.65 / 1400); near(season(results(more)).share, 33.65 / 1400);
});
test('un bloque pendiente al que le falta un estimado sale del divisor igual en el resumen y en las tablas', async () => {
  const {compare} = await import('../modules/cosecha/js/compare.js');
  // 802|01 (reestimado 450 t) mezclado con 802|02 (no apta, sin reestimado), todavía sin caña. Diciembre: 3,458.50 − 450 = lo que se puede medir.
  const rows = growers(state([dec('bloque', 'b8', {name: 'Mz', lots: ['802|01', '802|02'], mixed: true})])), one = rows.find(r => r.id === '802|01').lot.dic, Z = season(results(rows), 'dic'), c = compare(rows, {ref: 'dic'}).est, tons = one.tons ?? one.area * one.tch;
  near(Z.goal, 3458.5); near(Z.base, 3458.5 - tons); near(Z.share, c.share, 'un solo porcentaje'); near(Z.share, 153.15 / (3458.5 - tons));
});
test('un boleto sin lote de una hacienda con lotes en dos zonas de CASUR cuenta en CASUR y en Todo CASUR; si cruza de ámbito, solo en Todo', async () => {
  const {ticketScope, looseOf} = await import('../modules/cosecha/js/metrics.js'), lot = (farm, zone, code) => [farm + code, {farm, zone, code, app: {area: 1, tch: 1, tons: 1}, plan: null}];
  const P = {lots: new Map([lot('2', '1-Sur', '201'), lot('2', '2-Centro', '202'), lot('7', '1-Sur', '701'), lot('7', '5-Productores', '702'), lot('9', '3-Norte', '901')])}; assert.deepEqual(['2', '7', '9', '55'].map(f => ticketScope(P, f)), ['casur', null, 'norte', null]);
  const calc = {unmatched: new Map([['x', [{tons: 100, scope: 'casur'}, {tons: 7, scope: null}, {tons: 3, scope: 'norte'}]]]), external: new Map()}, sum = k => looseOf(calc, k).mine.reduce((n, q) => n + q.tons, 0); assert.deepEqual(['productores', 'casur', 'todo'].map(sum), [0, 103, 110]);
});
