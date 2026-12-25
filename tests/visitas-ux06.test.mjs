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
test('Sin su visita, la foto deja de apuntar a una observación: al desvincular, al corregir la ubicación y al recuperarla', async () => {
  const R = await import('../modules/visitas/js/rules.js'), T = await import('../modules/visitas/js/trash.js'), at = '2026-12-01T12:00:00.000Z';
  const photo = {id: 'f', visitId: 'v1', findingId: 'h1', observationId: 'o1', producer: {code: '1', name: 'A'}, producerCode: '1', lotKey: '1|01', rev: 3};
  assert.equal(R.link(photo, 'visitId', 'v2', {at}).observationId, null); assert.equal(R.link(photo, 'findingId', null, {at}).observationId, 'o1', 'otro vínculo no la toca');
  assert.ok(!('observationId' in R.link({id: 'g', visitId: 'v1'}, 'visitId', null, {at})), 'no agrega el campo donde no existía');
  const moved = E.applyMove({store: 'photos', rec: photo, from: ['1|01'], to: ['2|05'], unlink: ['visitId']}, {producer: {code: '2', name: 'B'}, records: new Map(), dataVersion: 1}, {at, reason: 'x'}); assert.deepEqual([moved.visitId, moved.observationId, moved.findingId], [null, null, 'h1']);
  const gone = {...photo, deletedAt: at}; assert.equal(T.recoverRecord('photos', gone, {at, unlink: ['visitId']}).observationId, null); assert.equal(T.recoverRecord('photos', gone, {at}).observationId, 'o1');
});
