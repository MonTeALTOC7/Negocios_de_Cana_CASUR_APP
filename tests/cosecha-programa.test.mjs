import test from 'node:test';
import assert from 'node:assert/strict';
import {recognize, excelDate, number} from '../modules/cosecha/js/excel.js';
import {buildProgram, resolveLot, weekText, estimateState, reducedArea, reference, sumReference} from '../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../core/shared-data/maestro-central.js';
import {num, date, zafraOf, daysBetween} from '../core/harvest/format.js';
import * as F from './cosecha-sinteticos.mjs';

const maestro = maestroReader(buildMaestroView(F.cronologico())).list(), aforo = {date: '2026-10-25'};
const src = (id, sheets, loadedAt = '2026-12-25T10:00:00Z') => { const g = recognize(sheets); return {id, zafra: g.zafra, fileName: id + '.xlsx', loadedAt, start: g.start, parts: g.parts}; };
const both = () => [src('op', F.operativo()), src('plan', F.plan())];
const build = (decisions = [], sources = both()) => buildProgram({sources, decisions, maestro, aforo, zafra: '26/27'});
const dec = (type, target, value, at = '2026-12-25T12:00:00Z', data = null) => ({id: at + type + target, type, target, value, data, at, device: 'Prueba'});
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ''} ${a} ≠ ${b}`);

test('los archivos se reconocen por su contenido, con zafra e inicio de zafra', () => {
  const op = recognize(F.operativo()), pl = recognize(F.plan());
  assert.deepEqual([op.kind, op.zafra, op.start, op.parts.maestro.length, op.parts.logistica.length], ['programa', '26/27', '2026-12-21', 10, 10]);
  assert.deepEqual([pl.kind, pl.zafra, Object.keys(pl.parts).join()], ['programa', '26/27', 'plan,montelimar']);
  assert.equal(recognize([{name: 'Otra', rows: [['a', 'b']]}]).kind, null);
});
test('cero, faltante y guion no son lo mismo', () => {
  assert.equal(number(0), 0); assert.equal(number('-'), null); assert.equal(number(''), null); assert.equal(number('1,234.5'), 1234.5); assert.equal(num(null), '—'); assert.equal(num(0), '0.00');
  assert.equal(estimateState({tch: 0}, 'Molienda'), 'cero'); assert.equal(estimateState({tch: 0}, 'Sin Caña'), 'sin-estimacion'); assert.equal(estimateState({tch: null}, 'Molienda'), 'falta'); assert.equal(estimateState(null), 'falta');
  const p = build(), z = p.lots.get('803|01'); assert.equal(z.current.tch, 0); assert.equal(z.current.zero, true); assert.equal(z.current.isDecember, true);
});
test('diciembre es el último dato técnico del lote; octubre, que es el oficial, y el plan se conservan', () => {
  const p = build(), l = p.lots.get('801|01');
  assert.deepEqual([l.current.month, l.current.tch, l.current.tons], ['dic', 50, 500]); assert.equal(l.oct.tch, 60); assert.equal(l.plan.tch, 65); assert.equal(l.plan.tons, 650);
  assert.deepEqual([reference.octubre(l).tch, reference.octubre(l).tons], [60, 600], 'el último dato no es el oficial'); near(sumReference([...p.lots.values()], 'octubre').tons, 5710.35);
});
test('sin diciembre se muestra el último dato con su mes y su fuente, nunca como diciembre', () => {
  const p = build(), o = p.lots.get('802|04'), a = p.lots.get('803|05');
  assert.deepEqual([o.current.monthLabel, o.current.isDecember, o.current.tch, o.classification], ['octubre', false, 40, 'Sin Caña']);
  assert.deepEqual([a.current.month, a.current.isDecember, a.current.tch, a.current.source], ['aforo', false, 70, 'Maestro publicado']); assert.match(a.current.monthLabel, /25-Oct-2026/);
});
test('09 y 09A son lotes distintos aunque la columna Ste diga 09; la división se deduce solo si las áreas cierran', () => {
  const p = build(), a = p.lots.get('801|09'), b = p.lots.get('801|09A');
  assert.equal(a.current.area, 6); assert.equal(b.current.area, 3); assert.equal(b.splitFrom, '801|09'); assert.deepEqual(a.splitTo, ['801|09A']); assert.equal(b.splitArea, 9); assert.equal(b.plan, null); assert.equal(a.plan.area, 9);
  const other = F.LOTS.map(r => r[2] === '80109A' ? [...r.slice(0, 5), 3.5, ...r.slice(6)] : r); assert.equal(build([], [src('op', F.operativo(other)), src('plan', F.plan())]).lots.get('801|09A').splitFrom, null);
});
test('la semana es el dato principal cuando la fecha es el punto medio', () => {
  const p = build(), l = p.lots.get('801|01'); assert.equal(l.week.midpoint, true); assert.deepEqual([l.week.from, l.week.to], ['2026-12-21', '2026-12-27']); assert.equal(weekText(l.week), 'Semana 1');
  assert.equal(weekText(p.lots.get('803|10').week), '19-Ene-2027'); assert.equal(weekText(null), 'Sin semana programada');
  assert.equal(build([], [src('plan', F.plan())]).start, '2026-12-21', 'sin la logística, el inicio se deduce del plan');
});
test('los dos tramos se conservan y el área repetida se corrige sin tocar el renglón del plan ni el aforo', () => {
  const l = build().lots.get('802|01'); assert.equal(l.tramos.length, 2); assert.deepEqual(l.tramos.map(t => t.inPlan), [true, false]);
  near(l.tramos.reduce((n, t) => n + t.area, 0), 12.37, 'suma exacta, sin redondear cada tramo'); assert.equal(l.tramos[1].areaDerived, true); near(l.tramos[1].areaInFile, 9.91499999998); assert.equal(l.plan.area, 9.91); assert.equal(l.current.tons, 618.5); near(reference.octubre(l).area, 12.37); near(reference.octubre(l).tons, 680.35);
});
test('los no aptos quedan pendientes, fuera de la meta y dentro del plan original', () => {
  const p = build(), T = p.totals; assert.deepEqual(T.pending.ids.sort(), ['802|02', '802|03']); assert.equal(T.pending.tons, 440); assert.equal(T.pending.area, 10); assert.equal(T.plan.lots, 10); near(T.plan.tons, 6226.9);
  assert.equal(p.lots.get('802|02').target, null);
});
test('cada diferencia entre plan y meta está explicada y la suma cierra', () => {
  const p = build(), T = p.totals, direct = [...p.lots.values()].reduce((n, l) => n + (l.target?.tons || 0), 0) + p.lots.get('801|09A').dic.tons; near(T.target.tons, direct); near(T.steps.reduce((n, s) => n + s.tons, 0), T.target.tons);
  const s = Object.fromEntries(T.steps.map(x => [x.key, x.tons])); near(s.tramos, 147.3); near(s.division, 120); near(s.pendiente, -440); assert.equal(T.montelimar.tons, 400);
  assert.equal(p.lots.get('803|05').target.basis, 'plan'); assert.equal(p.lots.get('803|05').target.tons, 720);
});
test('la aptitud se confirma lote por lote y se puede volver a pendiente', () => {
  const a = build([dec('aptitud', '802|02', 'incluir')]); assert.equal(a.lots.get('802|02').aptitude, 'incluida'); assert.equal(a.lots.get('802|02').target.tons, 252); assert.equal(a.totals.pending.lots, 1);
  const b = build([dec('aptitud', '802|02', 'incluir'), dec('aptitud', '802|02', 'excluir', '2026-12-25T13:00:00Z')]); assert.equal(b.lots.get('802|02').aptitude, 'excluida'); assert.equal(b.totals.steps.find(s => s.key === 'excluida').tons, -252); near(b.totals.plan.tons, 6226.9);
  assert.equal(build([dec('aptitud', '802|02', 'incluir'), dec('aptitud', '802|02', null, '2026-12-25T13:00:00Z')]).lots.get('802|02').aptitude, 'pendiente');
});
test('el archivo más nuevo manda por parte y deshacer devuelve el anterior', () => {
  const later = src('op2', F.operativo(F.LOTS.map(r => r[2] === 80101 ? [...r.slice(0, 6), 55, ...r.slice(7)] : r)), '2026-12-26T10:00:00Z'), list = [...both(), later];
  assert.equal(build([], list).lots.get('801|01').current.tch, 55); assert.equal(build([], list).lots.get('801|01').plan.tch, 65);
  assert.equal(build([dec('deshacer', 'op2', true)], list).lots.get('801|01').current.tch, 50); assert.equal(build([], [...list].reverse()).lots.get('801|01').current.tch, 55);
});
test('los lotes de báscula se resuelven por hacienda y lote; un código desconocido no se adivina', () => {
  const p = build(); assert.equal(resolveLot(p, '0801', '1').id, '801|01'); assert.equal(resolveLot(p, '801', '09A').id, '801|09A'); assert.deepEqual([resolveLot(p, '880', '01').id, resolveLot(p, '880', '01').known], ['?|88001', true]);
  assert.equal(resolveLot(p, '999', '07').known, false); assert.equal(resolveLot(build([dec('alias', '999|07', '801|02')]), '999', '07').id, '801|02'); assert.equal(resolveLot(build([dec('alias', '999|07', '@externo')]), '999', '07').external, true);
});
test('sin archivos privados el programa queda vacío y el Maestro intacto', () => {
  const p = buildProgram({maestro, aforo}); assert.equal(p.totals.plan.lots, 0); assert.equal(p.lots.size, maestro.length); assert.ok([...p.lots.values()].every(l => !l.current || !l.current.isDecember));
});
test('fechas civiles, sin zona horaria', () => {
  assert.equal(excelDate(46380.8521, true), '2026-12-24T20:27'); assert.equal(excelDate('24/12/2026 6:05', true), '2026-12-24T06:05'); assert.equal(excelDate('2026-12-24'), '2026-12-24'); assert.equal(excelDate(0), null); assert.equal(excelDate('31/31/2026'), null);
  assert.equal(date('2026-12-24'), '24-Dic-2026'); assert.equal(zafraOf('2026-12-19'), '26/27'); assert.equal(zafraOf('2027-05-01'), '26/27'); assert.equal(zafraOf('2027-11-02'), '27/28'); assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
});
test('lo decidido sobre un lote conocido solo por código se conserva cuando aparece en el Maestro o en diciembre', () => {
  const plan = [src('plan', F.plan())], ds = [dec('aptitud', '?|80202', 'incluir'), dec('area', '?|80101', 9), dec('estado', '?|80101', 'final'), dec('alias', '999|07', '?|80102'), dec('bloque', 'b', {name: 'B', lots: ['?|80101', '?|80102']})];
  const alone = buildProgram({sources: plan, decisions: ds, zafra: '26/27'}); assert.equal(alone.decisions.get('area|?|80101').value, 9);
  const p = build(ds); assert.equal(p.decisions.get('area|801|01').value, 9); assert.equal(p.decisions.get('estado|801|01').value, 'final'); assert.equal(p.lots.get('802|02').aptitude, 'incluida'); assert.equal(resolveLot(p, '999', '07').id, '801|02'); assert.deepEqual(p.decisions.get('bloque|b').value.lots, ['801|01', '801|02']);
  assert.equal(build([...ds, dec('area', '801|01', 8, '2026-12-25T13:00:00Z')]).decisions.get('area|801|01').value, 8, 'vale la más reciente'); assert.equal(buildProgram({sources: plan, decisions: [dec('area', '801|01', 7)], zafra: '26/27'}).decisions.get('area|?|80101').value, 7, 'y al revés, si el Maestro no se pudo leer');
});
test('división sin TCH de diciembre en el lote original: el terreno no se cuenta dos veces', () => {
  const lots = F.LOTS.map(r => r[2] === 80109 ? [...r.slice(0, 6), '-', ...r.slice(7)] : r), p = build([], [src('op', F.operativo(lots)), src('plan', F.plan())]), a = p.lots.get('801|09'), b = p.lots.get('801|09A'), T = p.totals;
  assert.deepEqual(a.splitTo, ['801|09A']); assert.equal(a.target.tons, 558); assert.equal(T.steps.find(s => s.key === 'division').lots, 0); near(T.target.tons, [...p.lots.values()].reduce((n, l) => n + (l.target?.tons || 0), 0)); assert.equal(a.current.isDecember, false); assert.equal(a.current.area + b.current.area, 9); assert.equal(a.current.tons, 6 * 70); assert.equal(a.oct.area, 9);
});
test('los segundos no pasan un ingreso al día siguiente', () => {
  const at = (h, m, s) => 46380 + (h * 3600 + m * 60 + s) / 86400; assert.equal(excelDate(at(23, 59, 40), true), '2026-12-24T23:59'); assert.equal(excelDate(at(0, 0, 30), true), '2026-12-24T00:00'); for (let m = 0; m < 1440; m++) assert.equal(excelDate(46380 + m / 1440, true).slice(11), `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
});
const lotsWith = (code, f) => [src('op', F.operativo(F.LOTS.map(r => r[2] === code ? f([...r]) : r))), src('plan', F.plan())], put = (i, v) => r => { r[i] = v; return r; };
test('división con el lote original no apto: el lote nuevo sigue contando', () => {
  const sources = lotsWith(80109, r => { r[6] = '-'; r[7] = 'No Apta para Cosecha'; return r; });
  for (const [ds, step] of [[[], 'pendiente'], [[dec('aptitud', '801|09', 'excluir')], 'excluida']]) { const p = build(ds, sources), T = p.totals, s = Object.fromEntries(T.steps.map(x => [x.key, x])); assert.ok(s[step].ids.includes('801|09')); assert.equal(s.division.tons, 120, step); assert.equal(p.lots.get('801|09A').inTarget, true); near(T.target.tons, T.steps.reduce((n, x) => n + x.tons, 0)); }
  const back = build([dec('aptitud', '801|09', 'incluir')], sources); assert.equal(back.lots.get('801|09').target.basis, 'plan'); assert.equal(back.totals.steps.find(s => s.key === 'division').lots, 0);
});
test('lote nuevo de una división sin TCH de diciembre: no se presenta como cero y se avisa', () => {
  const p = build([], lotsWith('80109A', put(6, '-'))), b = p.lots.get('801|09A'); assert.equal(b.splitFrom, '801|09'); assert.equal(b.current, null); assert.equal(b.dic.area, 3); assert.deepEqual(p.totals.splitPending, ['801|09A']); assert.deepEqual(build().totals.splitPending, []);
});
test('el aforo de otra zafra no se usa como estimación de esta', () => {
  const later = maestro.map(r => ({...r, estimate: {...r.estimate, season: '27/28'}})), plan = [src('plan', F.plan())], get = (m, a = aforo) => buildProgram({sources: plan, maestro: m, aforo: a, zafra: '26/27'}).lots.get('803|05').current;
  assert.equal(get(maestro).tch, 70); assert.equal(get(later), null); assert.equal(get(maestro.map(r => ({...r, estimate: {...r.estimate, season: null}})), {date: '2027-10-25', season: '27/28'}), null);
});

test('un tramo más no es un lote más: lotes y tramos cierran por separado', () => {
  const T = build().totals, by = Object.fromEntries(T.steps.map(s => [s.key, [s.dLots, s.dTramos]]));
  assert.deepEqual([by.plan, by.pendiente, by.tramos, by.division], [[10, 10], [-2, -2], [0, 1], [1, 1]]); assert.equal(T.steps.reduce((n, s) => n + s.dLots, 0), T.target.lots); assert.equal(T.target.lots, 9); assert.equal(T.target.tramos, 10);
});
test('el área inferida se informa aparte; confirmar o corregir no toca el archivo ni las toneladas', () => {
  const files = both(), was = JSON.stringify(files), p = build([], files), l = p.lots.get('802|01'), q = l.tramos[1]; assert.deepEqual(p.totals.review.ids, ['802|01']); assert.equal(q.areaDerived, true); near(q.areaInferred, 2.455);
  assert.deepEqual([p.totals.target.inferred.lots, l.target.basis], [0, 'dic'], 'con diciembre la meta no usa el área inferida');
  const yes = build([dec('tramo', q.id, q.area)], files), fix = build([dec('tramo', q.id, 2.6), ], files), back = build([dec('tramo', q.id, 2.6), dec('tramo', q.id, null, '2026-12-25T13:00:00Z')], files);
  assert.deepEqual([yes.totals.review.ids, yes.totals.reviewed], [[], ['802|01']]); const t = fix.lots.get('802|01').tramos[1]; assert.deepEqual([t.area, t.areaDerived, t.tons], [2.6, false, 147.3]); near(t.areaInferred, 2.455); near(t.areaInFile, 9.91499999998); assert.equal(back.lots.get('802|01').tramos[1].areaDerived, true);
  for (const x of [yes, fix, back]) { near(x.totals.target.tons, p.totals.target.tons); assert.equal(x.totals.plan.area, p.totals.plan.area); } assert.equal(JSON.stringify(files), was);
});
const broken = () => { const g = F.plan(), row = g[0].rows.find(r => r[4] === '80305'); row[9] = 2.9; const o = F.operativo(); for (const r of o[2].rows) if (r[0] === 80305) r[4] = 2.9; return [src('op', o), src('plan', g)]; };
test('un renglón del plan que se contradice queda por revisar y su área inferida se cuenta aparte', () => {
  const p = build([], broken()), l = p.lots.get('803|05'), T = p.totals, step = T.steps.find(s => s.key === 'contradiccion'); assert.equal(l.plan.conflict, true); assert.equal(l.plan.area, 2.9, 'el plan original no cambia'); assert.equal(l.tramos.length, 1); near(l.tramos[0].area, 9); assert.equal(l.matchesMaestro, true);
  assert.deepEqual([step.lots, step.dLots, step.dTramos, step.tons], [1, 0, 0, 0]); near(step.area, 6.1); assert.deepEqual([T.target.inferred.lots, T.target.inferred.tramos], [1, 1]); near(T.target.inferred.area, 9); near(T.steps.reduce((n, s) => n + s.area, 0), T.target.area); near(l.target.tons, 720);
  const d = build([dec('tramo', l.tramos[0].id, 8)], broken()); assert.equal(d.totals.target.inferred.lots, 0); near(d.lots.get('803|05').target.area, 8); near(d.lots.get('803|05').target.tch, 90); near(d.totals.target.tons, T.target.tons);
  assert.equal(build().lots.get('803|05').plan.conflict, undefined); assert.equal([...build().lots.values()].filter(x => x.plan?.conflict).length, 0, 'el redondeo del archivo no es una contradicción');
});
test('si un archivo nuevo cambia las toneladas del tramo, lo confirmado no se arrastra: se revisa otra vez', () => {
  const id = build([], broken()).lots.get('803|05').tramos[0].id, next = broken(); for (const r of next[1].parts.plan) if (r.code === '80305') r.tons = 800; for (const r of next[0].parts.logistica) if (String(r.code) === '80305') r.tons = 800; next[1].id = 'plan-2';
  assert.deepEqual(build([dec('tramo', id, 9)], next).totals.review.ids.includes('803|05'), true);
});
test('09A: se deduce de las áreas y nunca lleva geometría', () => { const l = build().lots.get('801|09A'); assert.equal(l.splitFrom, '801|09'); assert.equal(l.inMaestro, false); assert.doesNotMatch(JSON.stringify(l), /geometry|coordinates|polygon|bbox/i); });
test('lo que diciembre dejó sin producción no recupera octubre, el aforo ni el plan', () => {
  const p = build(), at = i => p.lots.get(i);
  for (const [i, tch] of [['802|02', 0], ['802|03', null], ['802|04', null]]) { const l = at(i); assert.deepEqual([l.withheld, l.estimate, l.dic.tch, l.target], [true, null, tch, null], i); assert.ok(l.oct.tch > 0, 'octubre se conserva'); assert.equal(reference.dic(l), null); assert.equal(reference.octubre(l).tch, l.oct.tch, 'y sigue siendo el oficial'); }
  assert.deepEqual([at('802|02').plan.area, at('802|02').plan.tch, at('802|02').plan.tons], [6, 42, 252], 'el plan no cambia'); assert.equal(at('801|01').estimate.tch, 50); assert.equal(at('801|01').withheld, false);
  assert.equal(at('803|05').withheld, false, 'un lote que diciembre no evaluó conserva su referencia'); assert.equal(at('803|05').target.tons, 720);
});
test('un área cero de diciembre se respeta: ni se restaura ni se confunde con un dato que falta', () => {
  const zero = (code, tch, cl) => lotsWith(code, r => { r[5] = 0; r[6] = tch; r[7] = cl; return r; });
  const a = build([], zero(80201, '-', 'No Apta para Cosecha')).lots.get('802|01'); assert.deepEqual([a.dic.area, a.withheld, a.estimate, a.target, a.plan.tons], [0, true, null, null, 594.9]);
  const p = build([], zero(80201, '-', 'Molienda')), b = p.lots.get('802|01'), T = p.totals; assert.deepEqual([b.withheld, b.estimate, b.target, b.aptitude, b.aptitudeReason], [true, null, null, 'pendiente', 'Área cero']); assert.ok(T.pending.ids.includes('802|01')); near(T.steps.reduce((n, s) => n + s.tons, 0), T.target.tons); near(T.plan.tons, 6226.9);
  const c = build([], zero(80201, 40, 'Molienda')).lots.get('802|01'); assert.deepEqual([c.withheld, c.estimate.area, c.target.area, c.target.tons], [false, 0, 0, 0]);
});
test('un área reducida en diciembre se usa tal cual; la del aforo y la del plan quedan aparte', () => {
  const l = build().lots.get('801|02'); assert.deepEqual([l.plan.area, l.dic.area, l.estimate.area, l.target.area, l.target.tons], [20, 18, 18, 18, 1170]); assert.equal(reference.octubre(l).area, 20);
});
test('un no apto con producción en diciembre se señala y su dato no se cambia', () => {
  const p = build([], lotsWith(80202, put(6, 30))), l = p.lots.get('802|02'); assert.deepEqual([l.aptitudeConflict, l.aptitude, l.dic.tch, l.dic.tons, l.target], [true, 'pendiente', 30, 180, null]);
  assert.equal([...build().lots.values()].filter(x => x.aptitudeConflict).length, 0);
});
test('un no apto con producción que no está en el plan también se señala y no entra en la proyección hasta decidirlo', () => {
  const split = lotsWith('80109A', put(7, 'No Apta para Cosecha')), p = build([], split), T = p.totals; assert.deepEqual(T.conflicts, ['801|09A']); assert.equal(T.steps.find(s => s.key === 'division').lots, 0); near(T.target.tons, build().totals.target.tons - 120);
  assert.equal(build([dec('aptitud', '801|09A', 'incluir')], split).totals.steps.find(s => s.key === 'division').tons, 120);
  const q = build([], lotsWith(80204, put(6, 30))).totals; assert.deepEqual([q.conflicts, q.unscheduled], [['802|04'], []]); assert.deepEqual(build([dec('aptitud', '802|04', 'incluir')], lotsWith(80204, put(6, 30))).totals.unscheduled, ['802|04']); assert.deepEqual(build().totals.conflicts, []);
});
test('área reducida: ni una división ni un dato en blanco cuentan como reducción', () => {
  const n = p => [...p.lots.values()].filter(l => reducedArea(l, p.lots)).map(l => l.id); assert.deepEqual(n(build()), ['801|02']); assert.deepEqual(n(build([], lotsWith(80101, put(5, '-')))), ['801|02']); assert.deepEqual(n(build([], lotsWith(80101, put(5, 0)))), ['801|01', '801|02']);
});
