// Visitas UX04-R1 · Detección de páginas PDF sin contenido sustantivo: una página con solo el encabezado o el pie
// institucional (o vacía) es un salto innecesario y debe fallar el QA de informes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {pageSubstance, MIN_CHARS} = createRequire(import.meta.url)('../tools/pdf-substance.cjs');

test('página con solo el pie institucional: sin contenido sustantivo', () => {
  const r = pageSubstance('\n\n          Negocios de Caña · CASUR\n\n');
  assert.equal(r.substantive, false); assert.equal(r.institutionalOnly, true); assert.equal(r.chars, 0);
});
test('página con solo encabezado (marca, consulta, numeración): sin contenido sustantivo', () => {
  assert.equal(pageSubstance('Negocios de Caña · CASUR\nConsulta: 14-Dic-2026 · 20:46\nPágina 2 de 3\n2/3').substantive, false);
  assert.equal(pageSubstance('CASUR\nNegocios de Cana - CASUR').substantive, false);
});
test('página vacía: sin contenido', () => { const r = pageSubstance(''); assert.equal(r.substantive, false); assert.equal(r.empty, true); });
test('una fila real de tabla o un párrafo es contenido; una foto también', () => {
  assert.equal(pageSubstance('Fecha  Evento  Detalle\n14-Dic-2026 20:46  Recomendación emitida  Control dirigido de coquito\nNegocios de Caña · CASUR').substantive, true);
  assert.equal(pageSubstance('Negocios de Caña · CASUR', {images: 1}).substantive, true);
});
test('el umbral no se cumple con un texto mínimo suelto', () => {
  assert.equal(pageSubstance('x'.repeat(MIN_CHARS - 1)).substantive, false);
  assert.equal(pageSubstance('x'.repeat(MIN_CHARS)).substantive, true);
});

/* ---------- UX04-R2 · uso visual de la última página ---------- */
const {fillFromRows, underusedPage, MIN_LAST_FILL} = createRequire(import.meta.url)('../tools/pdf-substance.cjs');
const rows = (n, inkUntil) => Array.from({length: n}, (_, i) => i <= inkUntil);
test('R2 · uso visual: fracción del alto útil hasta la última fila con tinta', () => {
  assert.equal(fillFromRows(rows(100, -1)), 0, 'página en blanco');
  assert.ok(Math.abs(fillFromRows(rows(100, 13)) - 10 / 92) < 1e-9, 'tinta hasta la fila 13 con márgenes 4 % / 96 %');
  assert.equal(fillFromRows(rows(100, 99)), 1, 'tinta en el margen inferior no supera 1');
});
test('R2 · última página subutilizada: solo la final de un documento de varias páginas y sin imagen de contenido', () => {
  assert.equal(underusedPage({page: 3, pages: 3, fill: 0.12}), true, 'dos filas de tabla y el pie al final');
  assert.equal(underusedPage({page: 2, pages: 3, fill: 0.12}), false, 'una página intermedia no se juzga por su uso');
  assert.equal(underusedPage({page: 1, pages: 1, fill: 0.12}), false, 'documento de una página: es su contenido completo');
  assert.equal(underusedPage({page: 2, pages: 2, fill: 0.2, images: 1}), false, 'una foto o un mapa rasterizado al final no es falso positivo');
  assert.equal(underusedPage({page: 2, pages: 2, fill: MIN_LAST_FILL}), false);
});
