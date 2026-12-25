// UX06: asunto y observación de una fotografía son campos añadidos, trazados y tolerantes; el informe y la etiqueta los usan sin inventar.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src = f => readFileSync(new URL('../modules/visitas/js/' + f, import.meta.url), 'utf8');
const E = await import('../modules/visitas/js/edits.js');

test('Asunto y observación se registran en la traza de cambios de la foto y no se marcan si nada cambió', () => {
  const cur = {id: 'a', caption: 'x', category: null};
  assert.deepEqual(E.diffKeys(cur, {...cur, subject: 'Canal 3'}, ['caption', 'category', 'subject', 'observationId']), ['subject']);
  assert.deepEqual(E.diffKeys(cur, {...cur}, ['caption', 'category', 'subject', 'observationId']), []);
});
test('El vínculo con la observación viaja en el mismo grupo que los demás vínculos: un conflicto nunca los separa', () => {
  const g = Object.values(E.GROUPS ?? {}).flat().length ? JSON.stringify(E.GROUPS) : src('edits.js'); assert.match(g, /relatedTo[^\]]*observationId/);
});
test('Los cambios se leen en palabras: Asunto y Observación de la visita', () => { const s = src('changes.js'); assert.match(s, /subject: 'Asunto'/); assert.match(s, /observationId: 'Observación de la visita'/); });
test('F4 sigue apagada en el repositorio: la activación necesita autorización propia', () => assert.match(src('f4-activation.js'), /"?active"?:\s*false/));
test('«Visita formal» ya no se muestra; el identificador interno del tipo de registro sigue igual', () => {
  for (const f of ['views-main.js', 'views-more.js', 'views-dossier.js', 'views-actions.js', 'reports.js', 'components.js']) assert.doesNotMatch(src(f), /visitas? formal/i, f);
});
test('Ordenar en lote cambia registros, nunca archivos: el módulo no lee ni escribe el contenido de una foto', () => assert.doesNotMatch(src('views-tidy.js'), /\.blob|createPhotoRecord|store\.put|toBlob/));
