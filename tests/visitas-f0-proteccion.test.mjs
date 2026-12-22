// Visitas 1.6 · F0 / 1.6.1 F0-R1 — Protección y recuperación documental. Reglas puras (Node, sin navegador) y validación
// de ZIP. Cada prueba afirma el comportamiento CORREGIDO; los defectos reproducidos (H1–H12, P1-03, P2-02, P2-03, mezcla
// de usuarios; y en F0-R1 los hallazgos de Codex P1-01…P1-04, P2-01) se documentan en la matriz de
// docs/VISITAS_V16_DISENO_DOCUMENTAL.md § 10. Las pruebas de integración están en tests/visitas-f0r1-chromium.test.mjs.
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
  assert.ok(PERSONAL_SETTINGS.includes('removalAuth') && PERSONAL_SETTINGS.includes('docReplay'));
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

test('visibilidad F0-R1: otra identidad oculta; procedencia incierta en CUARENTENA (sin contenido); ownerHint no es dueño', () => {
  assert.equal(P.docVisibility({ownerKey: KA}, KA), 'propio');
  assert.equal(P.docVisibility({ownerKey: KA}, KB), 'oculto');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: KA}, KB), 'oculto', 'dueño probable distinto: oculto');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: KA}, KA), 'cuarentena', 'la pista no es propiedad');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: null}, KB), 'cuarentena', 'sin procedencia: nunca a una identidad nueva');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: null}, null), 'local', 'modo local sin identidad');
  assert.equal(P.docVisibility({ownerKey: null, ownerHint: KA}, null), 'oculto', 'sin sesión no se ve lo que tiene pista');
  assert.equal(P.docContentVisible({ownerKey: null, ownerHint: KA}, KA), false);
  assert.equal(P.docContentVisible({ownerKey: KA}, KA), true);
  assert.equal(P.docSyncEligible({ownerKey: null, ownerHint: KA, review: true}, KA), false, 'en cuarentena: nunca se envía');
  assert.equal(P.docSyncEligible({ownerKey: KA}, KA), true);
  assert.equal(P.docSyncEligible({ownerKey: KA}, KB), false);
});

test('recuperación de cuarentena: exige registro vinculado confirmado por el servidor y deja traza; «es mío» no basta', () => {
  const doc = {id: 'd', ownerKey: null, ownerHint: KA, review: true, recordStore: 'followups', recordId: 's1', producerCode: '7', provenance: 'historico-1.5'};
  const rec = {id: 's1', rev: 2, producerCode: '7'}, ok = {status: 'sincronizado', remoteRev: 2};
  assert.equal(P.recoveryEvidence(doc, {currentKey: null, record: rec, recordSync: ok}).ok, false, 'sin sesión');
  assert.equal(P.recoveryEvidence(doc, {currentKey: KB, record: rec, recordSync: ok}).ok, false, 'otra identidad');
  assert.equal(P.recoveryEvidence(doc, {currentKey: KA, record: null, recordSync: ok}).ok, false, 'registro ausente');
  assert.equal(P.recoveryEvidence(doc, {currentKey: KA, record: rec, recordSync: {status: 'sincronizado'}}).ok, false, 'sin remoteRev');
  assert.equal(P.recoveryEvidence(doc, {currentKey: KA, record: rec, recordSync: {status: 'sincronizado', remoteRev: 1}}).ok, false, 'revisión posterior');
  assert.equal(P.recoveryEvidence(doc, {currentKey: KA, record: {...rec, producerCode: '8'}, recordSync: ok}).ok, false, 'otro productor');
  assert.equal(P.recoveryEvidence({...doc, recordStore: 'documents'}, {currentKey: KA, record: rec, recordSync: ok}).ok, false);
  const r = P.recoveryEvidence(doc, {currentKey: KA, record: rec, recordSync: ok, at: 'T'});
  assert.equal(r.ok, true);
  assert.deepEqual(r.trace, {method: 'registro-confirmado', by: KA, at: 'T', recordStore: 'followups', recordId: 's1', recordRev: 2, remoteRev: 2, producerCode: '7', previousHint: KA, previousProvenance: 'historico-1.5'});
});

test('migración v5 de un documento: solo agrega campos, no lo atribuye al dueño actual (mezcla de usuarios)', () => {
  const v4 = {id: 'documento-1', schema: 1, recordStore: 'followups', recordId: 's1', copy: {fake: 1}, copySha256: 'c', thumb: {t: 1}, folderPath: 'Visitas_CASUR_documentos/x.pdf', rev: 3, title: 'Reserva'};
  const v5 = migrateDocV5(v4, KA);
  for (const [k, v] of Object.entries(v4)) if (k !== 'schema') assert.deepEqual(v5[k], v, k + ' se conserva');
  assert.deepEqual([v5.schema, v5.ownerKey, v5.ownerHint, v5.review, v5.folderVerified, v5.copyVerifiedAt], [2, null, KA, true, null, null]);
  assert.equal(migrateDocV5(v5, KB), v5, 'idempotente');
});

const docA = (extra = {}) => ({id: 'documento-a', ownerKey: KA, rev: 2, recordStore: 'followups', recordId: 's1', mode: 'app', title: 'Reserva', copy: {size: 10}, copySha256: 'c1', copyType: 'application/pdf', thumb: null, ...extra});
const synced = (store, r, extra = {}) => ({key: `${store}:${r.id}`, status: 'sincronizado', remoteRev: r.rev ?? 0, ...extra});
const snapWith = (extra = {}) => ({visits: [], findings: [], followups: [], photos: [], documents: [], outbox: [], syncState: [], backups: [], ...extra});
/** Evidencia de UNA instantánea verificada que coincide exactamente con el documento (como la produce backup.js). */
const evidenceOf = async (d, extra = {}) => ({id: d.id, rev: d.rev, metaSha256: await P.docMetaSha256(d), deleted: P.isDeleted(d), recordStore: d.recordStore, recordId: d.recordId, mode: d.mode,
  copySha256: d.copy ? d.copySha256 : null, copySize: d.copy?.size ?? null, copyType: d.copy ? d.copyType : null, thumbSha256: null, snapshotId: 'snap-1', backupId: 'r1', ownerKey: KA, ...extra});
const localOf = async (d, extra = {}) => ({id: d.id, rev: d.rev, metaSha256: await P.docMetaSha256(d), copySha256: d.copy ? d.copySha256 : null, thumbSha256: null, folder: d.folderPath ? {ok: true} : null, ...extra});
const final = async (docs, {evidence = [], local = null, ...ctx} = {}) => {
  const loc = local || Object.fromEntries(await Promise.all(docs.map(async d => [d.id, await localOf(d)])));
  return P.evaluateRemoval(snapWith({documents: docs}), {currentKey: KA, mode: 'final', evidence, local: loc, ...ctx});
};

test('barrera F0-R1 (P1-01): cola vacía, ficha, ZIP generado o comprobado ANTES no bastan; solo evidencia idéntica de una instantánea', async () => {
  const d = docA();
  assert.equal((await final([d])).ok, false, 'sin evidencia');
  assert.equal(P.evaluateRemoval(snapWith({documents: [d]}), {currentKey: KA}).ok, true, 'vista previa: el documento se comprueba en el flujo');
  assert.deepEqual(P.evaluateRemoval(snapWith({documents: [d]}), {currentKey: KA}).toVerify, ['documento-a']);
  const e = await evidenceOf(d);
  assert.equal((await final([d], {evidence: [e]})).ok, true, 'evidencia idéntica');
  // Codex P1-01: cambio de metadatos con la MISMA revisión → otro SHA de ficha canónica → no cubre.
  const same = docA({title: 'Otro título'});
  assert.equal((await final([same], {evidence: [e]})).ok, false);
  // Copia alterada: el SHA real (huella local) difiere del declarado.
  const v = await final([d], {evidence: [e], local: {[d.id]: await localOf(d, {copySha256: 'alterado'})}});
  assert.ok(v.blockers.some(b => /copia local dañada/.test(b.reason)));
  // Evidencia sin instantánea, de otra identidad, de otra revisión o con otro tamaño/tipo de copia: no cubre.
  for (const bad of [{snapshotId: null}, {ownerKey: KB}, {rev: 1}, {copySize: 11}, {copyType: 'image/jpeg'}, {deleted: true}, {recordId: 's2'}, {mode: 'hibrido'}])
    assert.equal((await final([d], {evidence: [{...e, ...bad}]})).ok, false, JSON.stringify(bad));
  // Sin identidad: nada.
  assert.equal((await final([d], {evidence: [e], currentKey: null})).ok, false);
});

test('barrera F0-R1: cuarentena y ajenos se CONSERVAN; retirados se protegen; miniatura y carpeta comprobadas en el flujo', async () => {
  const q = docA({ownerKey: null, ownerHint: KA, review: true}), other = docA({id: 'documento-b', ownerKey: KB});
  const v = await final([q, other]);
  assert.equal(v.ok, true, 'no bloquean: se conservan sin borrarlos ni atribuirlos');
  assert.deepEqual(v.preserved.map(x => [x.id, x.visibility]), [['documento-a', 'cuarentena'], ['documento-b', 'oculto']]);
  const removed = docA({removedAt: '2026-12-01'});
  assert.equal((await final([removed])).ok, false, 'un retirado puede tener la única copia');
  assert.equal((await final([removed], {evidence: [await evidenceOf(docA())]})).ok, false, 'evidencia de cuando no estaba retirado');
  assert.equal((await final([removed], {evidence: [await evidenceOf(removed)]})).ok, true);
  // Solo miniatura: el SHA real de la miniatura debe estar en la MISMA evidencia.
  const t = docA({copy: null, copySha256: null, copyType: null, thumb: {}}), et = await evidenceOf(t, {thumbSha256: 't1'});
  assert.equal((await final([t], {evidence: [et], local: {[t.id]: await localOf(t, {thumbSha256: 't2'})}})).ok, false, 'miniatura alterada');
  assert.equal((await final([t], {evidence: [et], local: {[t.id]: await localOf(t, {thumbSha256: 't1'})}})).ok, true);
  // Carpeta: comprobada DURANTE la autorización (permiso, existencia, tamaño y SHA); `folderVerified` antiguo no cuenta.
  const f = docA({copy: null, copySha256: null, copyType: null, mode: 'carpeta', folderPath: 'Visitas_CASUR_documentos/x.pdf', originalSha256: 'o1', folderVerified: {device: 'dev-1', sha256: 'o1'}}), ef = await evidenceOf(f);
  for (const folder of [null, {ok: false, reason: 'sin permiso'}, {ok: false, reason: 'no está en la carpeta'}])
    assert.equal((await final([f], {evidence: [ef], local: {[f.id]: await localOf(f, {folder})}})).ok, false, JSON.stringify(folder));
  assert.equal((await final([f], {evidence: [ef], local: {[f.id]: await localOf(f, {folder: {ok: true}})}})).ok, true);
  assert.equal(await P.docMetaSha256(f), await P.docMetaSha256({...f, folderVerified: null, copyVerifiedAt: 'x'}), 'marcas locales transitorias no cambian la ficha');
});

test('barrera F0-R1 (P1-02): registros con remoteRev explícita válida; fotos con original confirmado explícitamente', () => {
  const ctx = {currentKey: KA, mode: 'final'}, v1 = {id: 'v1', rev: 2}, ph = {id: 'f1', rev: 1, blob: {}, sha256: 's1'};
  assert.equal(P.evaluateRemoval(snapWith({visits: [v1]}), ctx).ok, false, 'sin syncState');
  assert.equal(P.evaluateRemoval(snapWith({visits: [v1], syncState: [synced('visits', {id: 'v1', rev: 1})]}), ctx).ok, false, 'revisión local posterior');
  for (const remoteRev of [undefined, null, '2', 2.5, -1]) assert.equal(P.evaluateRemoval(snapWith({visits: [v1], syncState: [{key: 'visits:v1', status: 'sincronizado', remoteRev}]}), ctx).ok, false, String(remoteRev));
  assert.equal(P.evaluateRemoval(snapWith({visits: [{id: 'v1'}], syncState: [synced('visits', {id: 'v1', rev: 3})]}), ctx).ok, false, 'revisión local no entera');
  assert.equal(P.evaluateRemoval(snapWith({visits: [v1], syncState: [synced('visits', v1)]}), ctx).ok, true);
  // Foto: la ausencia de `blob` NO es confirmación (Codex P1-02).
  assert.equal(P.evaluateRemoval(snapWith({photos: [ph], syncState: [synced('photos', ph)]}), ctx).ok, false);
  const prev = P.evaluateRemoval(snapWith({photos: [ph], syncState: [synced('photos', ph)]}), {currentKey: KA});
  assert.deepEqual([prev.ok, prev.completable], [true, ['f1']], 'vista previa: se completa en el flujo con el protocolo existente');
  assert.equal(P.evaluateRemoval(snapWith({photos: [ph], syncState: [synced('photos', ph, {blob: 's2'})]}), {currentKey: KA}).ok, false, 'otro original');
  assert.equal(P.evaluateRemoval(snapWith({photos: [ph], syncState: [synced('photos', ph, {blob: 's1'})]}), ctx).ok, true);
  assert.equal(P.evaluateRemoval(snapWith({photos: [{...ph, sha256: null}], syncState: [synced('photos', ph, {blob: 's1'})]}), ctx).ok, false, 'sin SHA');
  assert.equal(P.evaluateRemoval(snapWith({photos: [{...ph, blob: null}], syncState: [synced('photos', ph)]}), ctx).ok, true, 'sin binario local no hay nada que proteger');
  assert.equal(P.evaluateRemoval(snapWith({outbox: [{key: 'visits:v1', store: 'visits', id: 'v1', status: 'pendiente'}], visits: [v1]}), ctx).counts.cola, 1);
  assert.equal(P.evaluateRemoval(snapWith(), {...ctx, drafts: ['h1']}).counts.borrador, 1);
  assert.equal(P.evaluateRemoval(snapWith(), ctx).ok, true, 'equipo vacío');
});

test('autorización de retirada: un uso, 5 minutos, ligada a identidad, equipo, sesión, generación y contenido', () => {
  const now = Date.parse('2026-12-13T10:00:00Z'), auth = {id: 'a1', ownerKey: KA, deviceId: 'dev', epoch: 'e1', gen: 7, stamp: 'h', createdAt: new Date(now).toISOString(), expiresAt: new Date(now + P.AUTH_TTL_MS).toISOString()};
  const ctx = {authId: 'a1', now: now + 1000, ownerKey: KA, deviceId: 'dev', epoch: 'e1', sessionEnded: false, gen: 7, stampNow: 'h'};
  assert.equal(P.AUTH_TTL_MS, 300000);
  assert.equal(P.authProblem(auth, ctx), null);
  const cases = {sin: [null, {}], flujo: [auth, {authId: 'a2'}], usada: [{...auth, usedAt: 'x'}, {}], vencida: [auth, {now: now + P.AUTH_TTL_MS}], identidad: [auth, {ownerKey: KB}],
    equipo: [auth, {deviceId: 'otro'}], sesion: [auth, {epoch: 'e2'}], cerrada: [auth, {sessionEnded: true}], datos: [auth, {gen: 8}], contenido: [auth, {stampNow: 'z'}]};
  for (const [k, [a, over]] of Object.entries(cases)) assert.ok(P.authProblem(a, {...ctx, ...over}), k);
});

test('huella síncrona (stamp): cambia con cualquier dato o ajuste protegido; no con ajustes de interfaz', () => {
  const base = {...snapWith({visits: [{id: 'v1', rev: 1}], documents: [docA()]}), settings: [{key: 'deviceOwner', value: A}, {key: 'favorites', value: ['x']}]};
  const h = P.stamp(base);
  assert.match(h, /^[0-9a-f]{16}$/);
  assert.equal(P.stamp(structuredClone(base)), h, 'determinista');
  assert.notEqual(P.stamp({...base, visits: [{id: 'v1', rev: 1, note: 'x'}]}), h);
  assert.notEqual(P.stamp({...base, documents: [docA({title: 'x'})]}), h, 'misma revisión, otro contenido');
  assert.notEqual(P.stamp({...base, settings: [{key: 'deviceOwner', value: B}, base.settings[1]]}), h);
  assert.notEqual(P.stamp({...base, settings: [...base.settings, {key: 'docFolder:' + KA, value: {name: 'c'}}]}), h);
  assert.equal(P.stamp({...base, settings: [base.settings[0], {key: 'favorites', value: ['y']}]}), h);
});

test('P2-01 · estado de respaldo de fotos DERIVADO de evidencia local; los campos locales no se sincronizan', () => {
  const p = {id: 'f1', blob: {}, sha256: 's1'}, empty = P.coverageIndex([], KA);
  assert.equal(P.photoBackupState(p, empty), 'local');
  assert.equal(P.photoBackupState({...p, blob: null}, empty), 'no-disponible');
  assert.equal(P.photoBackupState({...p, exports: [{backupId: 'x'}]}, empty), 'exportada', 'registro histórico ≤ 1.6.0');
  const gen = P.coverageIndex([{id: 'r', ownerKey: KA, parts: [{photos: [{id: 'f1', sha256: 's1'}]}]}], KA);
  assert.equal(P.photoBackupState(p, gen), 'exportada');
  const ver = P.coverageIndex([{id: 'r', ownerKey: KA, parts: [], verified: {at: 'x', snapshotId: 'sn', ownerKey: KA, photos: [{id: 'f1', sha256: 's1'}]}}], KA);
  assert.equal(P.photoBackupState(p, ver), 'confirmada');
  assert.equal(P.photoBackupState({...p, sha256: 's2'}, ver), 'local', 'otro original');
  const old = P.coverageIndex([{id: 'r', ownerKey: KA, parts: [], verified: {at: 'x', ownerKey: KA, photos: [{id: 'f1', sha256: 's1'}]}}], KA);
  assert.equal(P.photoBackupState(p, old), 'local', 'comprobación anterior a 1.6.1 (sin instantánea) no cuenta');
  assert.equal(P.photoBackupState(p, P.coverageIndex([{id: 'r', ownerKey: KB, parts: [{photos: [{id: 'f1', sha256: 's1'}]}]}], KA)), 'local', 'respaldo de otra identidad');
  assert.deepEqual([...P.LOCAL_PHOTO_FIELDS].sort(), ['backupState', 'blobSha', 'confirmedAt', 'exports', 'restoredAt']);   // UX05: blobSha = huella del archivo de este teléfono
});

test('forma canónica: claves ordenadas, binarios por forma, ruta de carpeta saneada, transitorios fuera', async () => {
  assert.equal(P.canonicalJson({b: 1, a: [true, null, undefined], c: undefined}), '{"a":[true,null,null],"b":1}');
  assert.equal(P.canonicalJson(new Blob(['abc'], {type: 'x/y'})), '{"$blob":[3,"x/y"]}');
  assert.equal(P.sanitizeFolderPath('C:/Users/x/doc.pdf'), null);
  assert.equal(P.sanitizeFolderPath('Visitas_CASUR_documentos/a.pdf'), 'Visitas_CASUR_documentos/a.pdf');
  const d = docA({folderPath: '/home/x/y.pdf'});
  assert.equal(P.canonicalDoc(d), P.canonicalDoc({...d, copy: null, thumb: {}, copyVerifiedAt: 'x', relinkCandidate: 1}));
  assert.ok(!P.canonicalDoc(d).includes('/home/'), 'la ruta absoluta no entra');
  assert.notEqual(await P.docMetaSha256(d), await P.docMetaSha256({...d, rev: 3}));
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
