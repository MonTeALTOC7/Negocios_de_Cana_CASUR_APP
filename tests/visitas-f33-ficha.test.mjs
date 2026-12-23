// UX05 F3.3 · contenido de la ficha de atención, mensaje y constancia (reglas puras).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as F from '../modules/visitas/js/ficha-data.js';
import * as E from '../modules/visitas/js/edits.js';
const P = {code: '993', name: 'Pansaco'}, day = '2026-12-20T15:00:00.000Z', rec = (id, o = {}) => ({id, kind: 'recomendacion', state: 'Emitida', text: 'Texto ' + id, createdAt: day, producer: P, history: [], ...o});
const finding = {id: 'f1', category: 'malezas', observation: 'Hoja ancha', diagnosis: 'Falla del preemergente', producer: P, lotKey: '993|21', observedAt: day}, blob = {size: 1}, photo = (id, o = {}) => ({id, blob, takenAt: day, producer: P, ...o});
const content = (t, d = {}) => F.fichaContent(t, {findings: [], followups: [], photos: [], ...d});

test('cada recomendación es un bloque propio; eliminadas, canceladas y de otro hallazgo no entran', () => {
  const c = content({finding}, {followups: [rec('a', {findingId: 'f1'}), rec('b', {findingId: 'f1', createdAt: '2026-12-21T00:00:00Z'}), rec('c', {findingId: 'f1', deletedAt: day}), rec('d', {findingId: 'f1', state: 'Cancelada'}), rec('e', {findingId: 'otro'})]});
  assert.deepEqual(c.recs.map(r => r.id), ['b', 'a']); assert.deepEqual([c.producer.name, c.lots], ['Pansaco', ['21']]);
  const only = F.applyOptions(c, {noRecs: new Set(['b'])}); assert.deepEqual(only.recs.map(r => r.id), ['a']); assert.ok(!F.messageText(only).includes('Texto b'));
});
test('el mensaje copia las palabras exactas y no deja títulos vacíos', () => {
  const text = 'Aplicar 1.5 L/ha  (dos espacios)\n\n— "sin viento" ✅', c = F.applyOptions(content({finding}, {followups: [rec('a', {findingId: 'f1', text})]})), m = F.messageText(c, {sign: ['Ana', 'Asesora']});
  assert.equal(m, `Pansaco · Suerte 21\n20-Dic-2026\n\nMalezas\n\nObservación:\nHoja ancha\n\nDiagnóstico:\nFalla del preemergente\n\nRecomendación:\n${text}\n\nAna\nAsesora\nNegocios de Caña · CASUR`);
  const bare = F.applyOptions(content({finding: {...finding, observation: ' ', diagnosis: ''}}, {followups: [rec('a', {findingId: 'f1'})]})); assert.ok(!/Observación|Diagnóstico|Próxima/.test(F.messageText(bare)));
});
test('la próxima revisión solo aparece con un seguimiento programado', () => {
  const plan = {active: true, dueDate: '2027-01-08'}; assert.match(F.messageText(F.applyOptions(content({finding: {...finding, followup: plan}}))), /Próxima revisión: 08-Ene-2027/); assert.ok(!/Próxima/.test(F.messageText(F.applyOptions(content({finding: {...finding, followup: {...plan, active: false, doneAt: day}}})))));
});
test('hasta cuatro fotos por registro; sin archivo o eliminadas no cuentan', () => {
  const c = content({finding}, {photos: [...'123456'].map(n => photo('p' + n, {findingId: 'f1'})).concat(photo('x', {findingId: 'f1', deletedAt: day}), photo('y', {findingId: 'f1', blob: null}))});
  assert.equal(c.blocks[0].photos.length, 6); assert.equal(F.applyOptions(c).blocks[0].photos.length, F.MAX_PHOTOS); assert.deepEqual(F.applyOptions(c, {noPhotos: new Set(['p1', 'p2'])}).blocks[0].photos.map(p => p.id), ['p3', 'p4', 'p5', 'p6']);
});
test('visita con varias suertes: orden por suerte, sin perder ningún texto', () => {
  const visit = {id: 'v', producer: P, scope: 'suertes', lotKeys: ['993|21', '993|22'], startedAt: day, general: {notes: 'General'}, observationList: [{id: 'o', text: 'Riego', lotKey: '993|22'}]}, f = {...finding, visitId: 'v'};
  const c = F.applyOptions(content({visit}, {findings: [f, {...f, id: 'f2', deletedAt: day}], followups: [rec('a', {visitId: 'v', findingId: 'f1'}), rec('b', {visitId: 'v', lotKey: '993|22'})]}));
  assert.deepEqual(c.lots, ['21', '22']); assert.deepEqual(c.blocks.map(b => F.blockTitle(c, b)), ['General', 'Suerte 21 · Malezas', 'Suerte 22']); const m = F.messageText(c); for (const t of ['General', 'Riego', 'Hoja ancha', 'Texto a', 'Texto b']) assert.ok(m.includes(t), t); assert.equal(c.recs.length, 2);
});
test('nombre del archivo según el estándar, sin tildes', () => {
  assert.equal(F.fichaName({farm: 'San José', lots: ['01'], at: day}), 'Ficha_Atencion_San_Jose_Suerte_01_20-Dic-2026.pdf'); assert.equal(F.fichaName({farm: 'San José', lots: [], at: day}), 'Ficha_Atencion_San_Jose_20-Dic-2026.pdf');
});
test('constancia: guarda la versión comunicada, avisa si cambió texto o dosis y conserva el orden del servidor', () => {
  const r = rec('a', {product: 'Glifosato', quantity: 2, unit: 'L'}), c = F.communication({via: 'WhatsApp', text: F.recText(r), rev: 3, id: 'x', by: 'Ana', at: day}); assert.deepEqual(Object.keys(c), Object.keys(c).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)));
  const told = {...r, communications: [c]}; assert.equal(F.changedSince(told), false); assert.equal(F.changedSince({...told, text: 'Otro'}), true); assert.equal(F.changedSince({...told, quantity: 3}), true); assert.equal(F.changedSince(r), false);
});
test('conflicto con el servidor: las constancias de los dos equipos se conservan', () => {
  const a = rec('a', {rev: 2, communications: [F.communication({at: '2026-12-20T10:00:00Z', id: '1', rev: 1, text: 't', via: 'WhatsApp'})]}), b = {...rec('a', {rev: 2, text: 'cambiado'}), communications: [F.communication({at: '2026-12-20T11:00:00Z', id: '2', rev: 1, text: 't', via: 'En persona'})]};
  assert.deepEqual(E.mergeServer(a, b, ['text'], {text: 'theirs'}, {by: 'QA'}).communications.map(c => c.id), ['1', '2']);
});
test('firma apagada por omisión y teléfono solo si se agregó', () => { assert.deepEqual(F.signatureLines(null, 'Ana'), []); assert.deepEqual(F.signatureLines({on: true, role: 'Asesora', phone: ''}, 'Ana'), ['Ana', 'Asesora']); });
test('jsPDF y las fuentes son copias exactas de las de Producción, con su licencia', () => {
  const same = (a, b) => assert.ok(fs.readFileSync(new URL('../modules/' + a, import.meta.url)).equals(fs.readFileSync(new URL('../modules/' + b, import.meta.url))), a); for (const f of ['jspdf.umd.min.js', 'LICENSE.txt']) same('visitas/vendor/jspdf/' + f, 'produccion/vendor/jspdf/' + f); for (const f of ['Inter-Regular.ttf', 'Inter-SemiBold.ttf', 'Inter-Bold.ttf', 'OFL-Inter.txt']) same('visitas/vendor/inter/' + f, 'produccion/assets/fonts/report/' + f);
});
