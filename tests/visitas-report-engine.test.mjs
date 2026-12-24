// Visitas 1.5 · Etapa D: motor común de informes (mapa de finca, puntos numerados, cronología y opciones).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../modules/visitas/js/report-engine.js';

const sq = (id, x, y, d = 0.001) => ({type: 'Feature', properties: {lotId: id}, geometry: {type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]]}});
// Suerte 01 fragmentada en dos partes contiguas (como en el GIS real) y suerte 02 al lado.
const FEATS = [sq('99301', -85.84, 11.53), {...sq('99301', -85.839, 11.53), geometry: {type: 'MultiPolygon', coordinates: [sq('', -85.839, 11.53).geometry.coordinates]}}, sq('99302', -85.84, 11.531)];

test('seis tipos de documento con un mismo motor', () => {
  assert.deepEqual(E.REPORT_TYPES.map(t => t.id), ['visita', 'hallazgo', 'productor', 'periodo', 'pendientes', 'evidencias']);
});

test('opciones: color o gris, cronología ascendente o descendente, fotos y mapa opcionales', () => {
  assert.deepEqual(E.normalizeOptions({}), {color: 'color', chrono: 'asc', photos: true, map: true, detail: 'detallado', audience: 'interno'});
  assert.deepEqual(E.normalizeOptions({color: 'gris', chrono: 'desc', photos: false, map: false}), {color: 'gris', chrono: 'desc', photos: false, map: false, detail: 'detallado', audience: 'interno'});
  assert.equal(E.normalizeOptions({detail: 'resumido'}).detail, 'resumido', 'UX04: informe resumido o detallado');
  assert.equal(E.docClass({color: 'gris'}), 'vc-report vc-report--gris'); assert.equal(E.docClass({}), 'vc-report');
});

test('puntos numerados por hora: solo ubicaciones verificables', () => {
  const pts = E.numberedPoints([
    {loc: {lat: 11.5305, lon: -85.8395, accuracy: 4, source: 'exif'}, at: '2026-12-08T10:00:00', label: 'B'},
    {loc: {lat: 11.5302, lon: -85.8398, accuracy: 6, source: 'device'}, at: '2026-12-08T08:00:00', label: 'A'},
    {loc: {lat: 11.5302, lon: -85.8398, source: 'device-last', approximate: true}, at: '2026-12-08T07:00:00', label: 'aprox'},
    {loc: {lat: 11.5302, lon: -85.8398, source: 'lot', centroid: true}, at: '2026-12-08T06:00:00', label: 'centroide'},
    {loc: {source: 'none'}, at: '2026-12-08T05:00:00', label: 'sin'},
  ]);
  assert.deepEqual(pts.map(p => [p.n, p.label]), [[1, 'A'], [2, 'B']]);
});

test('mapa de finca: contorno por unión, suertes agrupadas, norte, escala, leyenda y puntos numerados', () => {
  const pts = E.numberedPoints([{loc: {lat: 11.5305, lon: -85.8395, accuracy: 4, source: 'exif'}, at: '2026-12-08T10:00:00', label: 'Hallazgo · Malezas', lot: 'Suerte 01'}]);
  const svg = E.farmMapSvg(FEATS, {highlight: new Set(['99301']), labels: new Map([['99301', '01'], ['99302', '02']]), points: pts});
  assert.match(svg, /class="m-contour"/); assert.match(svg, /class="m-north"/); assert.match(svg, /class="m-scale"/);
  assert.equal((svg.match(/data-lot="/g) || []).length, 2, 'una capa por suerte (los fragmentos se agrupan)');
  assert.match(svg, /Contorno de la finca/); assert.match(svg, /Punto GPS verificable/);
  assert.match(svg, /<text[^>]*>1<\/text>/); assert.match(svg, /vc-report__points/); assert.match(svg, /Hallazgo · Malezas/);
  assert.match(svg, />\d+ m<\/text>/, 'barra de escala en metros');
  assert.equal(E.farmMapSvg([], {}), '');
  assert.match(E.farmMapSvg(FEATS, {}), /Sin puntos GPS verificables/);
});

test('escala «redonda» 1-2-5', () => {
  assert.equal(E.niceScale(130), 100); assert.equal(E.niceScale(260), 200); assert.equal(E.niceScale(740), 500); assert.equal(E.niceScale(1999), 1000);
});

test('cronología flexible: sin fechas inventadas y en el orden elegido', () => {
  const ev = [{at: '2026-12-02', label: 'B'}, {at: '2026-12-01', label: 'A'}, {at: null, label: 'sin fecha'}, {at: '2026-12-03T09:00:00', label: 'C'}];
  assert.deepEqual(E.orderEvents(ev).map(e => e.label), ['A', 'B', 'C']);
  assert.deepEqual(E.orderEvents(ev, 'desc').map(e => e.label), ['C', 'B', 'A']);
  const html = E.chronologyTable(ev, {order: 'desc'}); assert.ok(html.indexOf('>C<') < html.indexOf('>A<')); assert.doesNotMatch(html, /sin fecha/);
  assert.equal(E.chronologyTable([], {empty: 'x'}), 'x');
  const v = E.visitEvents({visit: {startedAt: '2026-12-01T08:00:00', closedAt: '2026-12-01T11:00:00', revisions: [{at: '2026-12-02T09:00:00', afterClose: true, reason: 'Corrección de área', by: 'Ana'}]},
    findings: [{observedAt: '2026-12-01T08:30:00', categoryLabel: 'Malezas'}], followups: [{kind: 'recomendacion', createdAt: '2026-12-01T09:00:00', text: 'Aplicar', followup: {history: [{action: 'activado', at: '2026-12-01T09:01:00', dueDate: '2026-12-15'}]}}], photos: []});
  assert.deepEqual(E.orderEvents(v).map(e => e.label), ['Inicio de la visita', 'Hallazgo registrado', 'Recomendación emitida', 'Seguimiento activado', 'Visita finalizada', 'Edición posterior al cierre']);
});
