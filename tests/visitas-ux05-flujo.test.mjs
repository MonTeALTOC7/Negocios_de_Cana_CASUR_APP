// UX05 1.15.0 · Observaciones de visita con condición: textos del historial y comparación de versiones.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import {CONDITIONS, conditionLabel} from '../modules/visitas/js/catalog.js';
import * as E from '../modules/visitas/js/edits.js';
const read = f => fs.readFileSync(new URL('../modules/visitas/js/' + f, import.meta.url), 'utf8');

test('la condición es opcional y tiene cuatro valores', () => {
  assert.deepEqual(CONDITIONS.map(([id]) => id), ['positiva', 'normal', 'preventiva', 'negativa']); assert.equal(conditionLabel(''), ''); assert.equal(conditionLabel('preventiva'), 'Preventiva');
});
test('dos ediciones de la misma visita: la condición de una y la observación de la otra se conservan', () => {
  const keys = ['notes', 'condition', 'observationList', 'startedAt', 'technician'], base = {notes: 'a', condition: '', observationList: []}, mine = {...base, condition: 'positiva'}, theirs = {...base, notes: 'b', observationList: [{id: 'o1', text: 'x'}]};
  const {conflicts} = E.threeWay(base, mine, theirs, keys); assert.deepEqual(conflicts, []); const {value} = E.mergeVersions({base, mine, theirs, keys, choice: {}, by: 'QA', at: '2026-12-22T10:00:00.000Z'});
  assert.deepEqual([value.notes, value.condition, value.observationList], ['b', 'positiva', [{id: 'o1', text: 'x'}]]);
});
test('todo registro de una lista lleva su botón de opciones, y lo atiende un solo manejador', () => {
  const c = read('components.js'); for (const s of ["'findings', f.id", "'followups', f.id", "'visits', v.id"]) assert.ok(c.includes(s), s); assert.match(read('app.js'), /initRecordActions\(\)/);
  assert.ok(!/data-rec="/.test(c), 'data-rec es el cuadro de texto del hallazgo: una tarjeta no puede usar el mismo nombre');
});
