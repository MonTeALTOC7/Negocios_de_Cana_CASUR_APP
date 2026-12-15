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
