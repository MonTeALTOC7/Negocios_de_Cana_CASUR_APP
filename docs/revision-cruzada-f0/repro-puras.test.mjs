// HISTÓRICO — reproducciones del DEFECTO en 4444fc3 (pasar = reproducido). NO es una suite de aceptación ni la ejecuta el
// Release Gate. Ejecutar sobre un worktree de 4444fc3 (docs/VISITAS_V161_F0R1.md § 8). Aceptación: tests/visitas-f0r1-chromium.test.mjs.
// Reproducciones (Node) de los puntos 1, 2 y 7 de ChatGPT sobre 4444fc3. Cada aserción afirma el DEFECTO: pasar = reproducido.
import test from 'node:test'; import assert from 'node:assert/strict';
const P = await import(new URL('../../modules/visitas/js/protection.js', import.meta.url).href);
const K = 'u-a|pruebas|https://visitas.test', KB = 'u-b|pruebas|https://visitas.test';
const doc = (o = {}) => ({id: 'd1', rev: 2, ownerKey: K, review: false, title: 'Reserva 45120', recordId: 'sol-1', docType: 'reserva', originalSha256: 'o'.repeat(64), copy: {}, copySha256: 'c'.repeat(64), thumb: null, ...o});
const bk = docs => [{id: 'b1', ownerKey: K, parts: [], verified: {at: 'x', ownerKey: K, docs}}];

test('1a · coversDoc: ficha del ZIP con otro título/registro/original y misma rev → cubierto', () => {
  const v = {id: 'd1', rev: 2, copySha256: 'c'.repeat(64)};   // verified.docs no guarda metadatos: no hay con qué comparar
  assert.equal(P.coversDoc(v, doc({title: 'OTRO', recordId: 'sol-9', originalSha256: 'z'.repeat(64)})), true);
});
test('1b · coversDoc: miniatura distinta (solo se exige que exista thumbSha256)', () => {
  assert.equal(P.coversDoc({id: 'd1', rev: 2, thumbSha256: 'x'.repeat(64)}, doc({copy: null, copySha256: null, thumb: {}, thumbSha256: 't'.repeat(64)})), true);
});
test('1c · coversDoc: documento retirado tras el respaldo sin subir rev queda cubierto', () => {
  assert.equal(P.coversDoc({id: 'd1', rev: 2, copySha256: 'c'.repeat(64)}, doc({deletedAt: '2026-12-13'})), true);
});
const base = (rec, st) => ({visits: [], findings: [], followups: [], photos: [], documents: [], outbox: [], backups: [], ...rec, syncState: st});
test('2a · foto con original local y syncState sin blob confirmado → retirada permitida', () => {
  const v = P.evaluateRemoval(base({photos: [{id: 'p1', rev: 1, sha256: 's'.repeat(64), blob: {}}]}, [{key: 'photos:p1', status: 'sincronizado', remoteRev: 1}]), {currentKey: K});
  assert.equal(v.ok, true);
});
test('2b · registro sin rev y syncState sin remoteRev → retirada permitida', () => {
  const v = P.evaluateRemoval(base({visits: [{id: 'v1'}]}, [{key: 'visits:v1', status: 'sincronizado'}]), {currentKey: K});
  assert.equal(v.ok, true);
});
test('7a · documento sin dueño ni dueño probable: visible para cualquier identidad', () => {
  const d = {id: 'd9', ownerKey: null, ownerHint: null, review: true};
  assert.equal(P.docVisibility(d, K), 'revision'); assert.equal(P.docVisibility(d, KB), 'revision');
});
