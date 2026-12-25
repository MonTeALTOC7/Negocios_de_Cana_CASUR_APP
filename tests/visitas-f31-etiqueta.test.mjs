// UX05 F3.1: dibujos (formato, límites, geometría, historial) y datos de la etiqueta configurable. Reglas puras.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../modules/visitas/js/annotations.js';
import {LABEL_DATA, LABEL_TEMPLATES, templateItems, labelValues, recommendationsFor, stageName, dateText} from '../modules/visitas/js/label-data.js';
import {threeWay, mergeServer} from '../modules/visitas/js/edits.js';

const ctx = {save() {}, restore() {}, measureText: t => ({width: t.length * 10}), set font(v) {}};
const bytes = o => Buffer.byteLength(JSON.stringify(o));
// Orden de claves de jsonb en PostgreSQL: por largo y después alfabético.
const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v;

test('dibujos: formato 1, con el mismo orden de claves que devuelve el servidor', () => {
  const a = A.cleanAnnotations({items: [{id: 'a1', t: 'circulo', p: [0.41, 0.38, 0.62, 0.55]}, {id: 'a2', t: 'texto', p: [0.1, 0.08], s: '  Foco   inicial ', k: 1.5}]}, {w: 4000, h: 3000});
  assert.equal(JSON.stringify(a), JSON.stringify(jsonb(a)), 'comparar con la copia del servidor no muestra diferencias');
  assert.deepEqual([a.v, a.w, a.h, a.items[1].s, a.items[1].k], [1, 4000, 3000, 'Foco inicial', 1.5]);
  assert.equal(JSON.stringify(A.cleanAnnotations(a)), JSON.stringify(a), 'limpiar dos veces no cambia nada');
});
test('dibujos: límites de 30 figuras, 200 puntos, 40 letras y 16 KB; lo que no se entiende se descarta', () => {
  assert.equal(A.cleanAnnotations({items: Array.from({length: 50}, () => ({t: 'flecha', p: [0, 0, 1, 1]}))}).items.length, 30);
  const wild = () => ({t: 'trazo', p: Array.from({length: 4000}, (_, i) => (i % 2 ? Math.sin(i * 1.7) : Math.cos(i * 0.9)) / 2 + 0.5)});
  const big = A.cleanAnnotations({items: Array.from({length: 30}, wild)}, {w: 4000, h: 3000});
  assert.equal(big.items.length, 30, 'no se pierde ninguna figura'); assert.ok(bytes(big) <= A.LIMITS.bytes, String(bytes(big))); assert.ok(big.items.every(i => i.p.length <= 400));
  assert.equal([...A.cleanAnnotations({items: [{t: 'texto', p: [0, 0], s: 'ñ'.repeat(90)}]}).items[0].s].length, 40);
  for (const bad of [null, {}, {items: [{t: 'nuevo', p: [1, 2]}]}, {items: [{t: 'flecha', p: [0, NaN, 1, 1]}]}, {items: [{t: 'texto', p: [0, 0], s: '  '}]}]) assert.equal(A.cleanAnnotations(bad), null);
  assert.deepEqual(A.cleanAnnotations({items: [{t: 'flecha', p: [-4, 0.123456, 9, 1]}]}).items[0].p, [0, 0.1235, 1, 1]);
});
test('trazo: se simplifica sin cambiar su forma', () => {
  const line = Array.from({length: 300}, (_, i) => i / 299).flatMap(t => [t, t]); assert.deepEqual(A.simplify(line), [0, 0, 1, 1]);
  const curve = Array.from({length: 600}, (_, i) => i / 599).flatMap(t => [t, 0.5 + 0.4 * Math.sin(t * 9)]), s = A.simplify(curve); assert.ok(s.length > 20 && s.length <= 400);
  for (let i = 0; i < s.length; i += 2) assert.ok(Math.abs(s[i + 1] - (0.5 + 0.4 * Math.sin(s[i] * 9))) < 0.01);
});
test('mover y cambiar de tamaño nunca saca la figura de la foto', () => {
  const c = {id: 'a1', t: 'circulo', p: [0.2, 0.2, 0.6, 0.5]};
  assert.deepEqual(A.moveItem(c, 5, -5).p, [0.6, 0, 1, 0.3]); assert.deepEqual(A.moveItem(c, 0.1, 0.1).p, [0.3, 0.3, 0.7, 0.6]);
  assert.deepEqual(A.resizeItem(ctx, c, 1, 0.9, 0.9, 1000, 800).p, [0.2, 0.2, 0.9, 0.9]);
  const t = A.resizeItem(ctx, {id: 'a', t: 'trazo', p: [0.5, 0.5, 0.7, 0.7]}, 0, 3, 3, 1000, 800); assert.ok(Math.max(...t.p) <= 1);
  const b = A.textBox(ctx, {t: 'texto', p: [0.99, 0.99], s: 'Compuerta'}, 1000, 800); assert.ok(b.x + b.w <= 1000 && b.y + b.h <= 800);
});
test('tocar: la línea se selecciona, el centro vacío del círculo no', () => {
  const c = {t: 'circulo', p: [0.2, 0.2, 0.8, 0.8]};
  assert.equal(A.hits(ctx, c, 500, 500, 1000, 1000, 20), false); assert.equal(A.hits(ctx, c, 805, 500, 1000, 1000, 20), true);
  assert.equal(A.hits(ctx, {t: 'flecha', p: [0, 0, 1, 1]}, 500, 510, 1000, 1000, 20), true); assert.equal(A.hits(ctx, {t: 'flecha', p: [0, 0, 1, 1]}, 500, 700, 1000, 1000, 20), false);
});
test('historial: descripción legible y resumen de los dibujos viejos sin perder sus textos', () => {
  const a = A.cleanAnnotations({items: [{t: 'flecha', p: [0, 0, 1, 1]}, {t: 'flecha', p: [0, 0, 1, 1]}, {t: 'texto', p: [0, 0], s: 'Foco'}]});
  assert.equal(A.describeAnnotations(a), '2 flechas · 1 texto: «Foco»'); assert.equal(A.describeAnnotations(null), 'sin dibujos');
  const rec = {annotations: a, caption: 'Texto', revisions: [{previous: {annotations: a, caption: 'Antes'}}, {previous: {annotations: a}}]};
  assert.equal(A.compactHistory(rec, () => true), rec, 'si cabe, no se toca');
  let n = 0; const out = A.compactHistory(rec, () => n++ > 0);
  assert.deepEqual(out.revisions[0].previous, {annotations: {resumen: '2 flechas · 1 texto: «Foco»'}, caption: 'Antes'}); assert.equal(out.revisions[1], rec.revisions[1]); assert.equal(out.annotations, a);
  assert.equal(A.describeAnnotations(out.revisions[0].previous.annotations), '2 flechas · 1 texto: «Foco»');
});
test('dos equipos dibujan a la vez: se elige, no se mezcla; el que no dibujó no borra', () => {
  const A1 = {h: 1, v: 1, w: 1, items: [{p: [0, 0, 1, 1], t: 'flecha', id: 'a1'}]}, A2 = {...A1, items: [{p: [0, 0, 1, 1], t: 'circulo', id: 'a1'}]}, keys = ['caption', 'category', 'annotations'];
  assert.deepEqual(threeWay({}, {annotations: A1}, {annotations: A2}, keys), {take: [], conflicts: ['annotations']});
  assert.deepEqual(threeWay({}, {caption: 'x'}, {annotations: A2}, keys), {take: ['caption'], conflicts: []});
  const m = mergeServer({annotations: A1, rev: 2}, {annotations: A2, rev: 3}, keys, {annotations: 'theirs'}, {by: 'QA', at: '2026-12-23T00:00:00Z'}); assert.deepEqual(m.annotations, A2); assert.deepEqual(m.revisions[0].previous.annotations, A1);
});

const record = {identity: {farmCode: '993', lot: '01', lotCode: '99301'}, farm: {name: 'Pansaco'}, attributes: {variety: 'CP72-2086', plantingDate: '2024-01-10', lastCutDate: '2026-02-01'}, state: {}};
const photo = {id: 'f1', producer: {code: '993', name: 'Juan Pérez'}, lotKey: '993|01', record, takenAt: '2026-12-08T14:14:00Z', caption: 'Comentario de la foto', category: 'malezas', author: 'Técnico QA', annotations: {items: [{t: 'flecha', p: [0, 0, 1, 1]}]}};
const finding = {id: 'h1', category: 'malezas', observation: 'Observación\nen dos líneas', diagnosis: 'Hipótesis', author: 'Técnico QA'}, rec = {id: 'r1', kind: 'recomendacion', text: 'Aplicar 2 L/ha.  Revisar  en 8 días'};
test('estilos: Productor sin datos internos; Interna para seguimiento; «Sin mapa» nunca lo lleva; los cambios se suman', () => {
  assert.equal(LABEL_DATA.length, 15); assert.equal(new Set(LABEL_DATA.map(d => d.id)).size, 15); const p = templateItems('productor'), i = templateItems('interna');
  assert.deepEqual(Object.keys(p).filter(k => p[k]), ['lugar', 'fecha', 'categoria', 'observacion', 'recomendacion', 'dibujos']);
  assert.deepEqual(Object.keys(i).filter(k => !i[k]), ['etapa', 'agro']); assert.equal(templateItems('productor', {mapa: true, fecha: false}).mapa, true); assert.equal(templateItems('productor', {fecha: false}).fecha, false);
  assert.deepEqual(LABEL_TEMPLATES.map(t => t.id), ['productor', 'interna', 'compacta', 'tecnica', 'sinmapa']);
  const t = templateItems('tecnica'), n = templateItems('sinmapa', {mapa: true}); assert.equal(n.mapa, false, 'ni pidiéndolo'); assert.deepEqual({...t, mapa: false}, n, '«Sin mapa» es la técnica sin mapa'); assert.ok(t.hora && t.variedad && t.mapa);
  assert.doesNotMatch(LABEL_DATA.map(d => d.label).join(' '), /SHA|identificador|sincroniz|respaldo|origen/i, 'ningún dato informático se ofrece');
});
test('etiqueta: cada dato se enciende y se apaga; el texto es idéntico al registrado', () => {
  const all = Object.fromEntries(LABEL_DATA.map(d => [d.id, true])), V = labelValues({photo, finding, rec, items: all, coords: '11.53° N'}).on;
  assert.equal(V.recomendacion, rec.text); assert.equal(V.observacion, finding.observation); assert.equal(V.diagnostico, 'Hipótesis');
  assert.deepEqual(V.lugar, {title: 'Juan Pérez', sub: 'Pansaco (993) · Suerte 01'}); assert.equal(V.fecha, '08-Dic-2026');
  for (const d of LABEL_DATA) assert.ok(!(d.id in labelValues({photo, finding, rec, items: {...all, [d.id]: false}, coords: 'x'}).on), d.id);
  assert.doesNotMatch(JSON.stringify(V), /99301/);
  assert.equal(labelValues({photo, items: all}).on.observacion, 'Comentario de la foto', 'sin hallazgo, el comentario');
});
test('etiqueta: un dato vacío no deja rastro', () => {
  const all = Object.fromEntries(LABEL_DATA.map(d => [d.id, true])), V = labelValues({photo: {id: 'x', addedAt: '2026-12-08T14:14:00Z', caption: '  '}, items: all});
  assert.deepEqual(Object.keys(V.on), ['fecha', 'hora']); assert.equal(V.has.recomendacion, false);
});
test('actividad sin suerte: ni suerte, ni variedad, ni edad, ni mapa; el tipo de actividad sale del registro', () => {
  const all = Object.fromEntries(LABEL_DATA.map(d => [d.id, true])), social = {id: 'x', producer: photo.producer, takenAt: photo.takenAt, caption: 'Reunión'};
  const V = labelValues({photo: social, followup: {kind: 'atencion', state: 'Realizada', producer: photo.producer}, items: all}).on;
  assert.deepEqual(V.lugar, {title: 'Juan Pérez', sub: 'Hacienda 993'}); assert.equal(V.categoria, 'Atención al productor'); for (const k of ['variedad', 'etapa', 'agro', 'mapa']) assert.ok(!(k in V), k);
  assert.match(labelValues({photo: social, items: all}).on.lugar.sub, /Finca completa/); assert.equal(labelValues({photo: {...social, category: 'riego'}, items: all}).on.categoria, 'Riego');
});
test('etapa: solo el nombre; la observada en campo manda', () => {
  assert.equal(stageName(null, record, '2026-12-08T14:14:00Z'), 'Maduración'); assert.equal(stageName({phenology: {corrected: 'Gran crecimiento'}}, record, '2026-12-08T14:14:00Z'), 'Gran crecimiento'); assert.equal(stageName(null, null, null), '');
  assert.equal(dateText('2026-12-08T14:14:00Z', true), '08-Dic-2026 · 08:14');
});
test('recomendaciones de una foto: solo vigentes, propias y de su suerte; varias no se unen', () => {
  const R = (id, o = {}) => ({id, kind: 'recomendacion', text: 'T ' + id, createdAt: '2026-12-0' + id.length, producerCode: '993', ...o}), visit = {id: 'v1'};
  const list = [R('a', {findingId: 'h1', visitId: 'v1'}), R('bb', {findingId: 'h1'}), R('c', {findingId: 'h1', deletedAt: 'x'}), R('d', {findingId: 'h1', state: 'Cancelada'}), R('e', {visitId: 'v1', lotKey: '993|02'}), R('f', {visitId: 'v1', lotKey: '993|01'}), R('g', {visitId: 'v1'}), {...R('h', {findingId: 'h1'}), kind: 'solicitud'}];
  assert.deepEqual(recommendationsFor({photo, finding, visit}, list).map(r => r.id), ['bb', 'a']);
  assert.deepEqual(recommendationsFor({photo, visit}, list).map(r => r.id).sort(), ['f', 'g']);
  assert.deepEqual(recommendationsFor({photo, followup: list[4], visit}, list).map(r => r.id), ['e']); assert.deepEqual(recommendationsFor({photo}, list), []);
});
