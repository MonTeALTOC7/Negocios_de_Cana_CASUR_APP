// Visitas 1.5.1 · Consolidación: modos de la agenda, filtros en cascada de evidencias y estado de los documentos.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../modules/visitas/js/rules.js';
import {evidenceCascade, EVIDENCE_LEVELS, INDIVIDUAL_TYPES, REPORT_TYPES} from '../modules/visitas/js/report-engine.js';
import {docStatus, docsSummary, DOC_SYNC} from '../modules/visitas/js/documents.js';

const day = '2026-12-10';
const fu = (id, extra) => ({id, kind: 'compromiso', state: 'Acordado', text: id, ...extra});
const records = {
  followups: [
    fu('vencido-antes', {dueDate: '2026-11-01'}),          // vencido, anterior al período
    fu('vencido-en-periodo', {dueDate: '2026-12-05'}),     // vencido, dentro del período
    fu('futuro-en-periodo', {dueDate: '2026-12-15'}),
    fu('fuera-despues', {dueDate: '2027-02-01'}),
    fu('sin-fecha', {}),
    {id: 'rec-sin-plan', kind: 'recomendacion', state: 'Emitida', text: 'Recomendación emitida (no es pendiente)'},
    {id: 'rec-con-plan', kind: 'recomendacion', state: 'Emitida', followup: {active: true, dueDate: '', reason: 'Revisar'}},
  ],
};
const items = R.agenda(records, {day});
const ids = list => list.map(i => i.id).sort();

test('agenda: «todos» son solo los pendientes reales (una recomendación sin seguimiento no aparece)', () => {
  const s = R.agendaSelect(items, {mode: 'todos'});
  assert.deepEqual(ids(s.main), ['fuera-despues', 'futuro-en-periodo', 'rec-con-plan', 'sin-fecha', 'vencido-antes', 'vencido-en-periodo']);
  assert.ok(!ids(s.main).includes('rec-sin-plan'));
});
test('agenda: vencidos y sin fecha programada', () => {
  assert.deepEqual(ids(R.agendaSelect(items, {mode: 'vencidos'}).main), ['vencido-antes', 'vencido-en-periodo']);
  assert.deepEqual(ids(R.agendaSelect(items, {mode: 'sin-fecha'}).main), ['rec-con-plan', 'sin-fecha']);
});
test('agenda del período: no oculta los vencidos anteriores (se devuelven aparte) ni crea pendientes', () => {
  const s = R.agendaSelect(items, {mode: 'periodo', from: '2026-12-01', to: '2026-12-31'});
  assert.deepEqual(ids(s.main), ['futuro-en-periodo', 'vencido-en-periodo']);
  assert.deepEqual(ids(s.priorOverdue), ['vencido-antes']);
  const total = new Set([...ids(s.main), ...ids(s.priorOverdue)]);
  assert.ok([...total].every(id => ids(items).includes(id)), 'todo sale de la agenda real');
  assert.equal(R.agendaSelect(items, {mode: 'inventado'}).mode, 'todos');
});

const P = (id, zone, code, name, lot, cat) => ({id, producer: code ? {code, name, zone} : null, lotKey: lot, category: cat});
const photos = [
  P('a', '1-Norte', '993', 'Pansaco', '993|01', 'malezas'), P('b', '1-Norte', '993', 'Pansaco', '993|02', 'plagas'),
  P('c', '1-Norte', '7', 'Hacienda Siete', '7|01', 'malezas'), P('d', '5-Productores', '242', 'Agustín', '242|01', 'riego'),
  P('e', null, null, null, null, null),
];
const topicOf = p => p.category ? {id: 'cat:' + p.category, label: p.category} : {id: '__none', label: 'Sin tema'};

test('evidencias: sin filtros devuelve todo y cada nivel ofrece opciones', () => {
  const c = evidenceCascade(photos, {}, {topicOf});
  assert.equal(c.photos.length, 5); assert.deepEqual(EVIDENCE_LEVELS, ['zona', 'productor', 'finca', 'suerte', 'tema']);
  assert.equal(c.options.zona.length, 3); assert.equal(c.options.productor.length, 4); assert.deepEqual(c.applied, []);
});
test('evidencias: cascada zona → productor → finca → suerte → tema', () => {
  let c = evidenceCascade(photos, {zona: '1-Norte'}, {topicOf});
  assert.deepEqual(c.options.productor.map(o => o[0]).sort(), ['7', '993']); assert.equal(c.photos.length, 3);
  c = evidenceCascade(photos, {zona: '1-Norte', productor: '993'}, {topicOf});
  assert.deepEqual(c.options.finca, [['993', 'Hacienda 993']]); assert.deepEqual(c.options.suerte.map(o => o[1]), ['Suerte 01', 'Suerte 02']);
  c = evidenceCascade(photos, {zona: '1-Norte', productor: '993', suerte: '993|02'}, {topicOf});
  assert.deepEqual(c.photos.map(p => p.id), ['b']); assert.deepEqual(c.options.tema.map(o => o[0]), ['cat:plagas']);
  assert.deepEqual(c.applied, ['1-Norte', 'Pansaco', 'Suerte 02']);
});
test('evidencias: un valor que deja de existir en la cascada se descarta (no deja el informe vacío por error)', () => {
  const c = evidenceCascade(photos, {zona: '5-Productores', productor: '993', tema: 'cat:riego'}, {topicOf});
  assert.equal(c.filters.productor, undefined); assert.equal(c.filters.tema, 'cat:riego'); assert.deepEqual(c.photos.map(p => p.id), ['d']);
  const f = evidenceCascade(photos, {finca: '7'}, {topicOf}); assert.deepEqual(f.photos.map(p => p.id), ['c']);
  const none = evidenceCascade(photos, {productor: '__none'}, {topicOf}); assert.deepEqual(none.photos.map(p => p.id), ['e']);
});

// 1.6 F0 (H5): estas aserciones reemplazan las de 1.5.1, que CONFIRMABAN el defecto (una ruta de carpeta contaba como
// «en este equipo» y cualquier copia como «en respaldo ZIP»). Ahora solo cuenta lo verificado.
test('documentos: indicadores solo verificados y sincronización documental separada', () => {
  assert.equal(DOC_SYNC.enabled, false);
  const app = docStatus({copy: {size: 1}, copyVerifiedAt: '2026-12-13T00:00:00Z', ownerKey: 'u|e|s', folderPath: null});
  assert.deepEqual([app.local, app.inBackup, app.inFolder, app.copy, app.sync], [true, false, false, 'verificada', 'no-habilitada'], 'copia verificada ≠ respaldo comprobado');
  assert.equal(app.syncLabel, 'Sincronización documental deshabilitada');
  assert.ok(app.tags.includes('elegible') && !app.tags.includes('comprobado'));
  const folder = docStatus({copy: null, folderPath: 'Visitas_CASUR_documentos/x.pdf', ownerKey: 'u|e|s'}, {deviceId: 'dispositivo-1'});
  assert.deepEqual([folder.local, folder.inBackup, folder.backupMetaOnly, folder.inFolder, folder.original], [false, false, true, false, 'sin-comprobar'], 'una ruta no prueba el original');
  assert.ok(folder.tags.includes('solo-ficha'));
  const checked = docStatus({folderPath: 'Visitas_CASUR_documentos/x.pdf', originalSha256: 'a', folderVerified: {device: 'dispositivo-1', sha256: 'a'}}, {deviceId: 'dispositivo-1'});
  assert.equal(checked.original, 'comprobado'); assert.equal(checked.inFolder, true);
  assert.equal(docStatus({folderPath: 'p/x.pdf', originalSha256: 'a', folderVerified: {device: 'otro', sha256: 'a'}}, {deviceId: 'dispositivo-1'}).original, 'sin-comprobar', 'comprobado en otro equipo no vale aquí');
  const later = docStatus({copy: {}, remote: {state: 'sincronizado'}}, {sync: {enabled: true}});
  assert.equal(later.sync, 'sincronizado'); assert.equal(docStatus({copy: {}}, {sync: {enabled: true}}).sync, 'pendiente');
  const sum = docsSummary([{copy: {}, copyVerifiedAt: 'x'}, {folderPath: 'x'}]);
  assert.deepEqual([sum.count, sum.local, sum.inBackup, sum.inFolder, sum.sync], [2, 1, 0, 0, 'no-habilitada']);
});
test('productos documentales: seis individuales y los cuatro consolidados se conservan', () => {
  assert.deepEqual(INDIVIDUAL_TYPES.map(t => t.id), ['evidencia', 'hallazgo', 'visita', 'atencion', 'solicitud', 'ficha']);
  for (const id of ['productor', 'periodo', 'pendientes', 'evidencias']) assert.ok(REPORT_TYPES.some(t => t.id === id), id);
});

test('documentos: sin documentos (o sin verificación) no se afirma «disponible en este equipo»', () => {
  const vacio = docsSummary([]);
  assert.equal(vacio.count, 0); assert.equal(vacio.local, 0); assert.equal(vacio.sync, 'no-habilitada');
  const s = docsSummary([{copy: {}}, {folderPath: 'CASUR/x.pdf'}, {}, {thumb: {}}]);
  assert.equal(s.local, 0, 'copia sin verificar, ruta sin comprobar, ficha y miniatura no son «disponible»');
  assert.equal(s.unverified, 2); assert.equal(s.fichaOnly, 3); assert.equal(s.inBackup, 0); assert.equal(s.inFolder, 0);
});
