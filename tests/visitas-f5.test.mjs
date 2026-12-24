// UX05 F5 · selección única de los informes y libro de Excel (sin navegador).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../modules/visitas/js/report-data.js';
import {day, moment, workbook} from '../modules/visitas/js/xlsx.js';
import {gestionKpis, scopeFilter} from '../modules/visitas/js/dossier-metrics.js';

const P = {code: '1', name: 'Finca Uno', zone: 'Norte'}, at = d => `${d}T15:00:00.000Z`;
const data = () => ({visits: [{id: 'v1', startedAt: at('2026-12-10'), producer: P, scope: 'suertes', lotKeys: ['1|01', '1|02'], author: {name: 'Ana'}, status: 'cerrada'}, {id: 'v2', startedAt: at('2026-12-11'), producer: P, scope: 'finca', lotKeys: [], deletedAt: at('2026-12-12')}],
  findings: [{id: 'f1', visitId: 'v1', observedAt: at('2026-12-10'), producer: P, lotKey: '1|01', category: 'malezas', status: 'Registrado', author: 'Ana', observation: '=1+1'}],
  followups: [{id: 'r1', kind: 'recomendacion', producerCode: '1', producerName: 'Finca Uno', lotKey: '1|01', createdAt: at('2026-10-01'), state: 'Ejecutada', history: [{at: at('2026-12-11'), state: 'Ejecutada'}]}, {id: 'a1', kind: 'atencion', producerCode: '1', producerName: 'Finca Uno', createdAt: at('2026-12-20'), attendedAt: at('2026-12-09'), state: 'Registrada'}, {id: 'c1', kind: 'compromiso', producerCode: '1', producerName: 'Finca Uno', lotKeys: ['1|01', '1|02'], createdAt: at('2026-10-02'), dueDate: '2026-10-05', state: 'Pendiente', responsible: 'Luis'}],
  photos: [{id: 'p1', findingId: 'f1', producer: P, lotKey: '1|01', takenAt: at('2026-12-10'), location: {lat: 11.5, lon: -85.8}, sha256: 'x'}]});
const period = {from: '2026-12-08', to: '2026-12-15'};

test('períodos · los fijos se calculan; la zafra no se supone y el histórico empieza en el primer registro', () => {
  const o = {today: '2026-12-23', season: null, first: '2026-11-30'}, d = k => F.periodDates(k, o);
  assert.deepEqual([d('hoy').from, d('semana').from, d('mes').from, d('historico').from, d('zafra'), d('rango')], ['2026-12-23', '2026-12-21', '2026-12-01', '2026-11-30', null, null]); assert.equal(F.periodDates('semana', {today: '2026-12-27'}).from, '2026-12-21', 'domingo');
  assert.equal(F.periodKind('2026-11-01', '2027-05-31', {...o, season: {from: '2026-11-01', to: '2027-05-31'}}), 'zafra'); assert.equal(F.periodKind('2026-12-02', '2026-12-03', o), 'rango'); assert.equal(F.validSeason({from: '2027-01-01', to: '2026-01-01'}), false); assert.equal(F.firstDay(data()), '2026-10-01');
});
test('selección · lo eliminado no entra; lo gestionado en el período y lo pendiente sí; cada registro una vez', () => {
  const s = F.periodScope(data(), period); assert.deepEqual(s.visits.map(v => v.id), ['v1']); assert.deepEqual(s.followups.map(f => f.id), ['r1', 'a1', 'c1']); assert.deepEqual(F.periodScope({followups: [{...data().followups[0], history: []}]}, period).followups, []);
});
test('Excel · indicadores iguales a los de la pantalla, sin repetidos y con marca de lo emitido en el período', () => {
  const all = data(), sel = F.periodScope(all, period), sheets = F.reportSheets(sel, {all, period}), by = n => { const s = sheets.find(x => x.name === n), [h, ...r] = s.rows; return r.map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); }, g = gestionKpis(all, {kind: 'rango', ...period});
  assert.equal(sheets.length, 12); const sum = Object.fromEntries(sheets[0].rows.filter(r => typeof r[1] === 'number')); for (const [k, l] of [...F.KPI_PERIOD, ...F.KPI_NOW]) assert.equal(sum[l], g[k].n, l);
  assert.deepEqual(by('Seguimiento').map(r => [r.ID, r['Emitido en el período'], r['Todas las suertes']]), [['r1', 'No', '01'], ['a1', 'Sí', ''], ['c1', 'No', '01, 02']]); assert.equal(by('Pendientes').length, g.obligations.n); assert.equal(by('Hallazgos')[0].Fecha.s, 'day'); assert.equal(by('Fotos')[0].Latitud, 11.5);
  assert.equal(F.reportSheets({photos: sel.photos}, {complete: false}).map(s => s.name).join(), 'Resumen,Productores,Suertes,Fotos');
});
test('filtro por responsable · quien registró o quien tiene a cargo', () => {
  const s = scopeFilter(data(), {responsable: 'Luis'}); assert.deepEqual([s.visits.length, s.findings.length, s.followups.map(f => f.id)], [0, 0, ['c1']]); assert.equal(scopeFilter(data(), {responsable: 'Ana'}).findings.length, 1);
});
test('XLSX · fechas en hora de Nicaragua, texto que no se vuelve fórmula y nombres de hoja válidos', async () => {
  assert.equal(day('2026-12-23').v, 46379); assert.equal(day('2026-12-24T03:00:00Z').v, 46379, 'las 9 p. m. siguen siendo el 23'); assert.equal(moment('2026-12-23T18:00:00Z').v, 46379.5); assert.equal(day(''), ''); assert.equal(day('sin fecha'), '');
  const b = await workbook([{name: 'A/B:*', rows: [['Texto', 'N', 'F'], ['=1+1 <&>\u0001', 2.5, day('2026-12-23')], ['x'.repeat(40000), null, '']]}, {name: 'a b', rows: [['Solo encabezado']]}]), t = new TextDecoder().decode(await b.arrayBuffer());
  assert.match(t, /t="inlineStr"><is><t xml:space="preserve">=1\+1 &lt;&amp;&gt;<\/t>/); assert.doesNotMatch(t, /<f>/); assert.match(t, /<c r="B2"><v>2\.5<\/v>/); assert.match(t, /<c r="C2" s="2"><v>46379<\/v>/); assert.match(t, /<autoFilter ref="A1:C3"\/>/); assert.ok(!t.includes('x'.repeat(32768)) && t.includes('x'.repeat(32767))); assert.match(t, /sheet name="A B  "/);
});
test('Excel · recomendaciones, compromisos y atenciones se distinguen y se filtran por la primera columna', async () => {
  const all = data(), sheets = F.reportSheets(F.periodScope(all, period), {all, period}), s = sheets.find(x => x.name === 'Seguimiento'), p = sheets.find(x => x.name === 'Pendientes');
  assert.equal(s.rows[0][0], 'Tipo'); assert.deepEqual(new Set(s.rows.slice(1).map(r => r[0])), new Set(['Recomendación', 'Atención al productor', 'Compromiso'])); assert.ok(p.rows[0].includes('Tipo')); assert.equal(s.rows.length - 1, new Set(s.rows.slice(1).map(r => r[s.rows[0].indexOf('ID')])).size);
  const t = new TextDecoder().decode(await (await workbook([s])).arrayBuffer()); assert.match(t, /<autoFilter ref="A1:[A-Z]+4"\/>/, 'el filtro cubre todas las columnas y filas');
});
