import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as L from '../modules/visitas/js/relations.js';
import * as T from '../modules/visitas/js/trash.js';
import * as R from '../modules/visitas/js/rules.js';

const A = {code: '900', name: 'Finca Uno'}, B = {code: '901', name: 'Finca Dos'}, at = '2026-12-10T10:00:00.000Z', day = n => new Date(Date.parse(at) - n * 864e5).toISOString();
const visit = (id, o = {}) => ({id, producer: A, scope: 'suertes', lotKeys: ['900|001'], startedAt: at, status: 'abierta', ...o}), finding = (id, o = {}) => ({id, producer: A, producerCode: '900', lotKey: '900|001', category: 'plagas', observedAt: at, visitId: null, ...o});
const fu = (id, kind, o = {}) => ({id, kind, producer: A, producerCode: '900', lotKey: '900|001', createdAt: at, ...o}), photo = (id, o = {}) => ({id, producer: A, producerCode: '900', lotKey: '900|001', addedAt: at, ...o});
const group = (s, r, k) => L.groupsOf(s, r).find(g => L.groupId(g) === k), ids = l => l.map(r => r.id);

test('Cada ficha ofrece lo que puede tener; el vínculo se guarda siempre en el mismo lugar', () => {
  assert.deepEqual(L.groupsOf('visits', visit('v')).map(L.groupId), ['findings:visitId', 'followups:visitId', 'photos:visitId']); assert.deepEqual(L.groupsOf('findings', finding('h')).map(L.groupId), ['followups:findingId', 'photos:findingId']);
  assert.deepEqual(L.groupsOf('followups', fu('a', 'atencion')).map(L.groupId), ['followups:attentionId', 'photos:followupId']); assert.deepEqual(L.groupsOf('followups', fu('s', 'solicitud')).map(L.groupId), ['photos:followupId']); assert.deepEqual(L.groupsOf('photos', photo('p')), []);
});
test('Candidatos: mismo productor o sin identificar, vigentes, sin los ya vinculados y sin límite de 40', () => {
  const v = visit('v'), many = Array.from({length: 120}, (_, i) => finding('h' + i, {observedAt: day(i)}));
  const data = {visits: [v], findings: [...many, finding('ya', {visitId: 'v'}), finding('otro', {producer: B, producerCode: '901'}), finding('papelera', {deletedAt: at}), finding('sin', {producer: null, producerCode: null, lotKey: null, observedAt: day(500)})], followups: [], photos: []};
  const l = L.candidatesFor(group('visits', v, 'findings:visitId'), 'visits', v, data); assert.equal(l.length, 121); assert.equal(l[0].id, 'h0', 'lo más reciente primero'); assert.equal(l.at(-1).id, 'sin'); for (const no of ['ya', 'otro', 'papelera']) assert.equal(ids(l).includes(no), false, no);
  assert.deepEqual(ids(L.linkedIn(group('visits', v, 'findings:visitId'), v, data)), ['ya']);
});
test('Una atención no cuelga de otra atención ni de un hallazgo; un registro nunca se ofrece a sí mismo', () => {
  const a = fu('a', 'atencion'), data = {visits: [], findings: [], followups: [a, fu('b', 'atencion'), fu('s', 'solicitud'), fu('c', 'compromiso')], photos: []};
  assert.deepEqual(ids(L.candidatesFor(group('followups', a, 'followups:attentionId'), 'followups', a, data)).sort(), ['c', 's']); const h = finding('h'); assert.deepEqual(ids(L.candidatesFor(group('findings', h, 'followups:findingId'), 'findings', h, data)).sort(), ['c', 's']);
  assert.deepEqual(ids(L.parentsFor('attentionId', data.followups[2], data)).sort(), ['a', 'b']); assert.deepEqual(ids(L.parentsFor('followupId', photo('p'), data)).length, 4);
});
test('Destinos: todos los del productor, sin el actual, sin papelera y sin visitas incompletas', () => {
  const vs = Array.from({length: 90}, (_, i) => visit('v' + i, {startedAt: day(i)})), h = finding('h', {visitId: 'v0'}), l = L.parentsFor('visitId', h, {visits: [...vs, visit('x', {producer: B}), visit('g', {deletedAt: at}), visit('i', {producer: null})]});
  assert.equal(l.length, 89); assert.equal(l[0].id, 'v1'); assert.equal(l.at(-1).id, 'v89');
});
test('Suertes: avisa solo cuando el destino no incluye la del registro', () => {
  const h = finding('h', {lotKey: '900|002'}); assert.deepEqual(L.lotGap('findings', h, 'visits', visit('v')), ['900|002']); assert.deepEqual(L.lotGap('findings', h, 'visits', visit('v', {lotKeys: ['900|001', '900|002']})), []);
  assert.deepEqual(L.lotGap('findings', h, 'visits', visit('v', {scope: 'finca', lotKeys: []})), [], 'finca completa'); assert.deepEqual(L.lotGap('findings', finding('f', {lotKey: null}), 'visits', visit('v')), []); assert.deepEqual(L.lotGap('photos', photo('p', {lotKey: '900|002'}), 'findings', finding('g')), ['900|002']);
  assert.deepEqual(L.lotGap('photos', {id: 'p', lotKey: null}, 'findings', finding('g')), [], 'sin identificar: adopta la del destino');
});
test('Búsqueda: varias palabras, sin tildes y en cualquier orden', () => {
  assert.equal(L.matches('Recomendación · Suerte 01 · Aplicación de urea', 'urea recomendacion'), true); assert.equal(L.matches('Malezas · Suerte 01', 'malezas 02'), false); assert.equal(L.matches('x', '  '), true);
});
test('Vincular y volver atrás no toca nada más que el vínculo y su historial; repetirlo no escribe', () => {
  const h = finding('h', {gps: {source: 'device', lat: 1}, observation: 'x'}), a = R.link(h, 'visitId', 'v', {by: 'Ana', at}), b = R.link(a, 'visitId', null, {by: 'Ana', at}); assert.equal(R.link(a, 'visitId', 'v'), null);
  assert.deepEqual({...b, linkHistory: undefined}, {...h, linkHistory: undefined}); assert.deepEqual(b.linkHistory.map(x => [x.from, x.to, x.by]), [[null, 'v', 'Ana'], ['v', null, 'Ana']]);
});
test('Lo vinculado se sigue eliminando y recuperando con su vínculo (F2.3)', () => {
  const h = R.link(finding('h', {rev: 1}), 'visitId', 'v', {by: 'Ana', at}), y = T.recoverRecord('findings', T.removeRecord('findings', h, {by: 'Ana', at}), {by: 'Ana', at}); assert.equal(y.visitId, 'v'); assert.equal(y.linkHistory.length, 1);
});
test('Las listas para vincular ya no se cortan en silencio', () => {
  for (const f of ['components', 'views-links', 'relations']) assert.doesNotMatch(readFileSync(new URL(`../modules/visitas/js/${f}.js`, import.meta.url), 'utf8'), /slice\(0, 40\)/, f);
});
