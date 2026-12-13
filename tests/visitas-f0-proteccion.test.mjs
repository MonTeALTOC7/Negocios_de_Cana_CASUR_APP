// Visitas 1.6 · F0 — Protección y recuperación documental. Reglas puras (Node, sin navegador) y validación de ZIP.
// Cada prueba afirma el comportamiento CORREGIDO; los defectos reproducidos (H1–H12, P1-03, P2-02, P2-03, mezcla de
// usuarios) se documentan en docs/VISITAS_V16_DISENO_DOCUMENTAL.md § 10 (matriz).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../modules/visitas/js/protection.js';
import {migrateDocV5, DB_VERSION, PERSONAL_SETTINGS, SYNC_STORES} from '../modules/visitas/js/store.js';
import {DOC_SYNC} from '../modules/visitas/js/documents.js';
import {partition, zipOverhead, docMeta, docPath, inspectBackup, BACKUP_SCHEMA, BACKUP_SCHEMA_VERSION} from '../modules/visitas/js/backup.js';
import {createStoredZip} from '../modules/visitas/js/zip.js';
import {createHash} from 'node:crypto';

const A = {id: 'u-a', environment: 'pruebas', endpoint: 'https://visitas.example/'}, B = {id: 'u-b', environment: 'pruebas', endpoint: 'https://visitas.example'};
const KA = P.ownerKey(A), KB = P.ownerKey(B);
const sha = buf => createHash('sha256').update(buf).digest('hex');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'), JPG = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xFF, 0xD9]);
const PNG = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0]);

test('F0 · sigue deshabilitada la sincronización documental (no se implementa F2/F3)', () => {
  assert.equal(DOC_SYNC.enabled, false);
  assert.equal(SYNC_STORES.has('documents'), false);
  assert.equal(DB_VERSION, 5);
  assert.ok(PERSONAL_SETTINGS.includes('localLock'));
});

test('identidad = usuario + entorno + servidor (la barra final no cambia la identidad)', () => {
  assert.equal(KA, 'u-a|pruebas|https://visitas.example');
  assert.notEqual(KA, P.ownerKey({...A, environment: 'produccion'}), 'otro entorno es otra identidad');
  assert.notEqual(KA, P.ownerKey({...A, endpoint: 'https://otro.example'}), 'otro servidor es otra identidad');
  assert.equal(P.ownerKey(null), null);
});

test('visibilidad: un documento de otra identidad nunca se muestra; los de procedencia incierta quedan en revisión', () => {
  assert.equal(P.docVisibility({ownerKey: KA}, KA), 'propio');
  assert.equal(P.docVisibility({ownerKey: KA}, KB), 'oculto');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: KA}, KB), 'oculto', 'dueño probable distinto: oculto');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: KA}, KA), 'revision');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: null}, null), 'revision', 'creado sin sesión');
  assert.equal(P.docSyncEligible({ownerKey: null, ownerHint: KA, review: true}, KA), false, 'en revisión: nunca se envía');
  assert.equal(P.docSyncEligible({ownerKey: KA}, KA), true);
  assert.equal(P.docSyncEligible({ownerKey: KA}, KB), false);
});

test('migración v5 de un documento: solo agrega campos, no lo atribuye al dueño actual (mezcla de usuarios)', () => {
  const v4 = {id: 'documento-1', schema: 1, recordStore: 'followups', recordId: 's1', copy: {fake: 1}, copySha256: 'c', thumb: {t: 1}, folderPath: 'Visitas_CASUR_documentos/x.pdf', rev: 3, title: 'Reserva'};
  const v5 = migrateDocV5(v4, KA);
  for (const [k, v] of Object.entries(v4)) if (k !== 'schema') assert.deepEqual(v5[k], v, k + ' se conserva');
  assert.deepEqual([v5.schema, v5.ownerKey, v5.ownerHint, v5.review, v5.folderVerified, v5.copyVerifiedAt], [2, null, KA, true, null, null]);
  assert.equal(migrateDocV5(v5, KB), v5, 'idempotente');
});

const docA = (extra = {}) => ({id: 'documento-a', ownerKey: KA, rev: 2, copy: {size: 10}, copySha256: 'c1', thumb: null, ...extra});
const synced = (store, r, extra = {}) => ({key: `${store}:${r.id}`, status: 'sincronizado', remoteRev: r.rev ?? 0, ...extra});
const snapWith = (extra = {}) => ({visits: [], findings: [], followups: [], photos: [], documents: [], outbox: [], syncState: [], backups: [], ...extra});

test('barrera: no bastan cola vacía, miniatura, ruta, ficha, ZIP generado ni markExported', () => {
  const ctx = {currentKey: KA, deviceId: 'dev-1'};
  // Cola vacía y documento sin respaldo → bloquea (H1/H2).
  let v = P.evaluateRemoval(snapWith({documents: [docA()]}), ctx);
  assert.equal(v.ok, false); assert.equal(v.counts.documento, 1);
  // Solo miniatura, solo ruta de carpeta, solo ficha: tampoco.
  for (const d of [docA({copy: null, thumb: {}}), docA({copy: null, folderPath: 'Visitas_CASUR_documentos/x.pdf'}), docA({copy: null})])
    assert.equal(P.evaluateRemoval(snapWith({documents: [d]}), ctx).ok, false);
  // ZIP generado (markExported) sin comprobar: no cuenta.
  const generated = {id: 'r1', ownerKey: KA, parts: [{photoIds: [], docs: [{id: 'documento-a', rev: 2, copySha256: 'c1'}]}], verified: null, confirmedAt: '2026-12-13'};
  v = P.evaluateRemoval(snapWith({documents: [docA()], backups: [generated]}), ctx);
  assert.equal(v.ok, false, 'confirmación manual o ZIP generado no son evidencia');
  // Respaldo comprobado con la revisión y la copia exactas: sí.
  const verified = {...generated, verified: {at: 'x', ownerKey: KA, docs: [{id: 'documento-a', rev: 2, copySha256: 'c1'}], photos: []}};
  assert.equal(P.evaluateRemoval(snapWith({documents: [docA()], backups: [verified]}), ctx).ok, true);
  // Revisión posterior al respaldo, o copia distinta: vuelve a bloquear.
  assert.equal(P.evaluateRemoval(snapWith({documents: [docA({rev: 3})], backups: [verified]}), ctx).ok, false);
  assert.equal(P.evaluateRemoval(snapWith({documents: [docA({copySha256: 'c2'})], backups: [verified]}), ctx).ok, false);
  // Respaldo comprobado de OTRA identidad: no cubre.
  assert.equal(P.evaluateRemoval(snapWith({documents: [docA()], backups: [{...verified, ownerKey: KB, verified: {...verified.verified, ownerKey: KB}}]}), ctx).ok, false);
});

test('barrera: documentos retirados (lógicamente) y en revisión también se protegen; el original de carpeta debe estar comprobado aquí', () => {
  const ctx = {currentKey: KA, deviceId: 'dev-1'};
  assert.equal(P.evaluateRemoval(snapWith({documents: [docA({removedAt: '2026-12-01'})]}), ctx).ok, false, 'un retirado puede tener la única copia');
  assert.equal(P.evaluateRemoval(snapWith({documents: [docA({ownerKey: null, ownerHint: KA, review: true})]}), ctx).ok, false);
  const folderDoc = docA({copy: null, folderPath: 'Visitas_CASUR_documentos/x.pdf', originalSha256: 'o1'});
  const cov = {id: 'r', ownerKey: KA, parts: [], verified: {at: 'x', ownerKey: KA, docs: [{id: 'documento-a', rev: 2}], photos: []}};
  assert.equal(P.evaluateRemoval(snapWith({documents: [folderDoc], backups: [cov]}), ctx).ok, false, 'original sin comprobar');
  assert.equal(P.evaluateRemoval(snapWith({documents: [{...folderDoc, folderVerified: {device: 'dev-2', sha256: 'o1'}}], backups: [cov]}), ctx).ok, false, 'comprobado en otro equipo');
  assert.equal(P.evaluateRemoval(snapWith({documents: [{...folderDoc, folderVerified: {device: 'dev-1', sha256: 'o1'}}], backups: [cov]}), ctx).ok, true);
  assert.equal(P.evaluateRemoval(snapWith({documents: [docA({ownerKey: KB})]}), ctx).ok, false, 'documento de otra identidad');
  // Miniatura como única imagen local: el respaldo debe contenerla.
  const thumbDoc = docA({copy: null, thumb: {}});
  assert.equal(P.evaluateRemoval(snapWith({documents: [thumbDoc], backups: [cov]}), ctx).ok, false);
  const covT = {...cov, verified: {...cov.verified, docs: [{id: 'documento-a', rev: 2, thumbSha256: 't'}]}};
  assert.equal(P.evaluateRemoval(snapWith({documents: [thumbDoc], backups: [covT]}), ctx).ok, true);
});

test('barrera: registros y fotos requieren confirmación VERIFICABLE del servidor (revisión y original), y formularios guardados', () => {
  const ctx = {currentKey: KA, deviceId: 'dev-1'}, v1 = {id: 'v1', rev: 2}, ph = {id: 'f1', rev: 1, blob: {}, sha256: 's1'};
  assert.equal(P.evaluateRemoval(snapWith({visits: [v1]}), ctx).ok, false, 'sin syncState');
  assert.equal(P.evaluateRemoval(snapWith({visits: [v1], syncState: [synced('visits', {id: 'v1', rev: 1})]}), ctx).ok, false, 'revisión local posterior');
  assert.equal(P.evaluateRemoval(snapWith({visits: [v1], syncState: [synced('visits', v1)]}), ctx).ok, true);
  assert.equal(P.evaluateRemoval(snapWith({photos: [ph], syncState: [synced('photos', ph, {blob: 's2'})]}), ctx).ok, false, 'otro original');
  assert.equal(P.evaluateRemoval(snapWith({photos: [ph], syncState: [synced('photos', ph, {blob: 's1'})]}), ctx).ok, true);
  assert.equal(P.evaluateRemoval(snapWith({outbox: [{key: 'visits:v1', store: 'visits', id: 'v1', status: 'pendiente'}], visits: [v1]}), ctx).counts.cola, 1);
  assert.equal(P.evaluateRemoval(snapWith(), {...ctx, drafts: ['h1']}).counts.borrador, 1);
  assert.equal(P.evaluateRemoval(snapWith(), ctx).ok, true, 'equipo vacío');
});

test('P2-03 · tipo real del contenido, extensión por MIME y nombre de descarga PNG → copia JPEG', () => {
  assert.equal(P.sniffMime(PDF), 'application/pdf'); assert.equal(P.sniffMime(JPG), 'image/jpeg'); assert.equal(P.sniffMime(PNG), 'image/png');
  assert.equal(P.extOf('image/jpeg'), 'jpg'); assert.equal(P.extOf('application/pdf'), 'pdf'); assert.equal(P.extOf('text/html'), null);
  const png = {originalName: 'Reserva 45120.PNG', originalType: 'image/png'};
  assert.equal(P.downloadName(png, 'image/jpeg'), 'Reserva 45120_copia.jpg', 'la copia JPEG no se entrega como .png');
  assert.equal(P.downloadName(png, 'image/png'), 'Reserva 45120.PNG', 'el original conserva su nombre');
  assert.equal(P.downloadName({originalName: 'foto.jpeg', originalType: 'image/jpeg'}, 'image/jpeg'), 'foto.jpeg');
  assert.equal(P.downloadName({originalName: 'r.pdf', originalType: 'application/pdf'}, 'application/pdf'), 'r.pdf');
  assert.equal(docPath({id: 'documento-1', copyType: 'image/jpeg'}), 'documentos/documento-1.jpg');
  assert.equal(docPath({id: 'documento-1', copyType: 'application/pdf'}), 'documentos/documento-1.pdf');
});

test('ZIP sin rutas absolutas, handles ni credenciales; rutas seguras', () => {
  assert.equal(docMeta({id: 'd', copy: 1, thumb: 2, folderPath: 'C:\\Users\\x\\r.pdf'}).folderPath, null);
  assert.equal(docMeta({id: 'd', folderPath: '/home/x/r.pdf'}).folderPath, null);
  assert.equal(docMeta({id: 'd', folderPath: 'Visitas_CASUR_documentos/r.pdf'}).folderPath, 'Visitas_CASUR_documentos/r.pdf');
  assert.ok(!('copy' in docMeta({id: 'd', copy: 1})) && !('thumb' in docMeta({id: 'd', thumb: 1})));
  for (const bad of ['/etc/x', 'C:/x', '../x', 'a/../../x', '\\x', '']) assert.equal(P.safeZipPath(bad), false, bad);
  assert.equal(P.safeZipPath('documentos/d.pdf'), true);
});

test('P2-02 · partición: fotos y documentos juntos, cuenta datos repetidos y cabeceras; nada supera el límite salvo un archivo mayor', () => {
  const items = Array.from({length: 30}, (_, i) => ({path: (i % 3 ? 'fotos/2026/12/x/' : 'documentos/') + 'item-' + i + '.jpg', size: 90_000}));
  const limit = 500_000, base = 120_000, groups = partition(items, {limit, base});
  assert.ok(groups.length > 1);
  for (const g of groups) { assert.ok(g.bytes <= limit, `parte de ${g.bytes}`); assert.ok(g.items.length > 0); }
  assert.equal(groups.flatMap(g => g.items).length, 30, 'nada se pierde');
  assert.ok(groups.some(g => g.items.some(x => x.path.startsWith('documentos/'))) && groups.filter(g => g.items.some(x => x.path.startsWith('documentos/'))).length > 1, 'los documentos ya no van solo en la parte 1');
  const big = partition([{path: 'documentos/a.pdf', size: 900_000}, {path: 'fotos/b.jpg', size: 10}], {limit, base});
  assert.equal(big.length, 2); assert.equal(big[0].oversize, true); assert.equal(big[1].oversize, false);
  assert.equal(zipOverhead('ab'), 30 + 46 + 4);
});

/* ---------- Validación de ZIP (inspectBackup) en Node con archivos construidos ---------- */
const blob = (b, type) => new Blob([b], {type});
const jsonB = v => blob(JSON.stringify(v), 'application/json');
async function makeZip({owner = {key: KA, id: 'u-a', name: 'A', environment: 'pruebas', endpoint: 'https://visitas.example'}, version = BACKUP_SCHEMA_VERSION, alter = {}, docFile = PDF, docType = 'application/pdf', docPathName, extra = []} = {}) {
  const doc = {id: 'documento-z1', rev: 1, ownerKey: owner?.key ?? null, copyType: docType, copySha256: sha(docFile), copySize: docFile.length, originalName: 'r.pdf', originalType: docType};
  const data = {'datos/visitas.json': [], 'datos/hallazgos.json': [], 'datos/seguimientos.json': [{id: 's1', rev: 1}], 'datos/fotos.json': [], 'datos/documentos.json': [doc]};
  const files = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, Buffer.from(JSON.stringify(v))]));
  const path = docPathName || docPath(doc);
  const manifest = {schema: BACKUP_SCHEMA, schemaVersion: version, backupId: 'respaldo-1', createdAt: '2026-12-13T00:00:00Z', part: 1, parts: 1, owner,
    data: Object.fromEntries(Object.entries(files).map(([k, b]) => [k, {sha256: sha(b), size: b.length}])),
    photos: [], documents: [{id: doc.id, rev: 1, kind: 'copia', path, sha256: sha(docFile), size: docFile.length, type: docType}]};
  if (alter.data) files['datos/seguimientos.json'] = Buffer.from(JSON.stringify([{id: 's1', rev: 99}]));
  const z = await createStoredZip([{name: 'manifest.json', blob: jsonB(manifest)}, ...Object.entries(files).map(([name, b]) => ({name, blob: blob(b)})), {name: path, blob: blob(alter.copy ? Buffer.concat([docFile, Buffer.from('x')]).subarray(0, docFile.length).fill(0x20, 5, 6) : docFile)}, ...extra]);
  return new File([z], 'Respaldo.zip', {type: 'application/zip'});
}

test('P1-03 · validación previa del ZIP: válido, datos alterados, otra identidad, sin sesión, ruta insegura', async () => {
  const [ok] = await inspectBackup([await makeZip()], {currentKey: KA});
  assert.equal(ok.ok, true, ok.error); assert.equal(ok.docs[0].status, 'ok');
  const [altered] = await inspectBackup([await makeZip({alter: {data: true}})], {currentKey: KA});
  assert.equal(altered.ok, false); assert.match(altered.error, /alterado/);
  const [other] = await inspectBackup([await makeZip()], {currentKey: KB});
  assert.equal(other.ok, false); assert.match(other.error, /otra identidad/);
  const [noSession] = await inspectBackup([await makeZip()], {currentKey: null});
  assert.equal(noSession.ok, false, 'un respaldo con dueño no se restaura sin esa sesión'); assert.match(noSession.error, /iniciá sesión/);
  const [unsafe] = await inspectBackup([await makeZip({extra: [{name: '../fuera.txt', blob: blob('x')}]})], {currentKey: KA});
  assert.equal(unsafe.ok, false); assert.match(unsafe.error, /rutas/);
  const [notZip] = await inspectBackup([new File(['hola'], 'x.zip')], {currentKey: KA});
  assert.equal(notZip.ok, false);
  const [future] = await inspectBackup([await makeZip({version: 99})], {currentKey: KA});
  assert.equal(future.ok, false);
});

test('P1-03/P2-03 · archivo de documento dañado, de tipo distinto o con extensión que no corresponde: se excluye (no se escribe)', async () => {
  const [corrupt] = await inspectBackup([await makeZip({alter: {copy: true}})], {currentKey: KA});
  assert.equal(corrupt.ok, true); assert.equal(corrupt.docs[0].status, 'danado');
  const [mime] = await inspectBackup([await makeZip({docFile: JPG, docType: 'application/pdf', docPathName: 'documentos/documento-z1.pdf'})], {currentKey: KA});
  assert.equal(mime.docs[0].status, 'invalido'); assert.match(mime.docs[0].reason, /declarado/);
  const [ext] = await inspectBackup([await makeZip({docFile: JPG, docType: 'image/jpeg', docPathName: 'documentos/documento-z1.png'})], {currentKey: KA});
  assert.equal(ext.docs[0].status, 'invalido'); assert.match(ext.docs[0].reason, /extensión/);
});

test('compatibilidad: respaldo legítimo anterior (esquema 3, sin dueño ni hashes de datos) se acepta', async () => {
  const doc = {id: 'documento-l1', rev: 1, copyType: 'application/pdf', copySha256: sha(PDF), copySize: PDF.length};
  const manifest = {schema: BACKUP_SCHEMA, schemaVersion: 3, backupId: 'respaldo-old', createdAt: '2026-11-01T00:00:00Z', part: 1, parts: 1, photos: []};
  const z = await createStoredZip([{name: 'manifest.json', blob: jsonB(manifest)}, {name: 'datos/visitas.json', blob: jsonB([])}, {name: 'datos/hallazgos.json', blob: jsonB([])},
    {name: 'datos/seguimientos.json', blob: jsonB([])}, {name: 'datos/fotos.json', blob: jsonB([])}, {name: 'datos/documentos.json', blob: jsonB([doc])}, {name: 'documentos/documento-l1.pdf', blob: blob(PDF)}]);
  const [p] = await inspectBackup([new File([z], 'old.zip')], {currentKey: KA});
  assert.equal(p.ok, true, p.error); assert.equal(p.docs.length, 1); assert.equal(p.docs[0].status, 'ok');
});
