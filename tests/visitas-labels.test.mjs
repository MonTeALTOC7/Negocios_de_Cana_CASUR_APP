// Visitas 1.5 · Etapa C: modelo puro de la foto etiquetada (identidad, integridad GPS y geometría del pie).
import test from 'node:test';
import assert from 'node:assert/strict';
import {labelIdentity, gpsCase, footerLayout, labelSpot, mapWidth, variantOf, mapLots, pointInGeometry, GPS_NOTE, LABEL_VARIANTS} from '../modules/visitas/js/label-model.js';

const square = {type: 'Feature', properties: {lotId: '99301'}, geometry: {type: 'Polygon', coordinates: [[[-85.84, 11.53], [-85.83, 11.53], [-85.83, 11.54], [-85.84, 11.54], [-85.84, 11.53]]]}};

test('identidad: «Finca · Suerte NN» y «Cód. finca», nunca el código concatenado de suerte', () => {
  const id = labelIdentity({producer: {code: '993', name: 'Pansaco'}, record: {identity: {farmCode: '993', lot: '01', lotCode: '99301'}, farm: {name: 'Pansaco'}}});
  assert.equal(id.title, 'Pansaco · Suerte 01'); assert.equal(id.code, 'Cód. finca: 993'); assert.equal(id.producer, '');
  assert.doesNotMatch(JSON.stringify(id), /99301/);
  assert.equal(labelIdentity({producer: {code: '993', name: 'Pansaco'}, lotKey: '993|07'}).title, 'Pansaco · Suerte 07');
  assert.equal(labelIdentity({producer: {code: '993', name: 'Pansaco'}}).title, 'Pansaco · Finca completa');
  assert.equal(labelIdentity({producer: {code: '993', name: 'Juan Pérez'}, record: {identity: {farmCode: '993', lot: '01'}, farm: {name: 'Pansaco'}}}).producer, 'Juan Pérez');
  assert.equal(labelIdentity({}).identified, false);
});

test('GPS: solo un punto verificable se dibuja; aproximadas, centroides y ausencias nunca', () => {
  assert.equal(gpsCase({lat: 11.535, lon: -85.835, accuracy: 5, source: 'exif'}, [square]).kind, 'exacta');
  assert.equal(gpsCase({lat: 11.6, lon: -85.835, accuracy: 5, source: 'device'}, [square]).kind, 'fuera');
  assert.equal(gpsCase({lat: 11.535, lon: -85.835, source: 'device'}, []).kind, 'sin-geometria');
  for (const loc of [{lat: 11.535, lon: -85.835, source: 'device-last', approximate: true}, {lat: 11.535, lon: -85.835, source: 'lot', centroid: true, approximate: true}]) {
    const g = gpsCase(loc, [square]); assert.equal(g.kind, 'aproximada'); assert.equal(g.point, null);
  }
  assert.equal(gpsCase({lat: 11.535, lon: -85.835, source: 'lot', centroid: true}, [square]).point, null, 'un centroide nunca es punto de toma');
  assert.deepEqual([gpsCase({source: 'none'}).kind, gpsCase(null).kind, gpsCase(undefined).point], ['ninguna', 'ninguna', null]);
  assert.match(GPS_NOTE.aproximada, /no es el punto de toma/);
});

test('punto en polígono con huecos y multipolígonos', () => {
  const holed = {type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]]};
  assert.equal(pointInGeometry(holed, [2, 2]), true); assert.equal(pointInGeometry(holed, [5, 5]), false);
  assert.equal(pointInGeometry({type: 'MultiPolygon', coordinates: [holed.coordinates, [[[20, 20], [30, 20], [30, 30], [20, 20]]]]}, [28, 22]), true);
});

test('pie: mapa legible (36 % del ancho; 27 % en horizontales), alto acompaña al texto y sin mapa ocupa el ancho completo', () => {
  for (const W of [720, 1080, 1536, 2048]) { const r = mapWidth(W, W * 4 / 3) / W; assert.ok(r >= 0.34 && r <= 0.38, String(W)); const h = mapWidth(W, W * 3 / 4) / W; assert.ok(h >= 0.25 && h <= 0.29, String(W)); }
  const a = footerLayout({W: 1536, textH: 120, pad: 30, gap: 20, withMap: true});
  assert.ok(a.mapH >= a.mapW * 0.7 - 1 && a.mapH <= a.mapW * 1.2 + 1);
  assert.equal(a.footH, Math.round(Math.max(120, a.mapH) + 60));
  const tall = footerLayout({W: 1536, textH: 900, pad: 30, gap: 20, withMap: true});
  assert.equal(tall.mapH, Math.round(tall.mapW * 1.2)); assert.equal(tall.footH, 960, 'el texto manda: el mapa no estira el pie');
  const nomap = footerLayout({W: 1536, textH: 200, pad: 30, gap: 20, withMap: false});
  assert.deepEqual([nomap.mapW, nomap.textW, nomap.footH], [0, 1476, 260]);
});

test('número de la suerte: dentro del polígono y lejos del punto de captura', () => {
  const L = {type: 'Feature', properties: {lotId: 'A'}, geometry: {type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 2], [2, 2], [2, 10], [0, 10], [0, 0]]]}}, p = labelSpot([L]); assert.ok(pointInGeometry(L.geometry, p), 'en una suerte en L el centro geométrico cae afuera');
  const q = labelSpot([L], p, 3); assert.ok(pointInGeometry(L.geometry, q)); assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) >= 3); assert.equal(labelSpot([]), null);
});

test('variantes y lotes del minimapa', () => {
  assert.deepEqual(LABEL_VARIANTS.map(v => v.id), ['compacta', 'tecnica', 'sinmapa']);
  assert.equal(variantOf('tecnica'), 'tecnica'); assert.equal(variantOf('x'), 'compacta'); assert.equal(variantOf(null), 'compacta');
  const visit = {masterSnapshot: {records: [{identity: {farmCode: '993', lotCode: '99302'}}, {identity: {farmCode: '7', lotCode: '701'}}]}};
  assert.deepEqual(mapLots({record: {identity: {farmCode: '993', lotCode: '99301'}}, visit}), ['99301', '99302']);
  assert.deepEqual(mapLots({}), []);
});
