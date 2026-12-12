// Visitas 1.5.2 · Guarda de activación documental: la sincronización de documentos sigue APAGADA en el cliente hasta que
// Work complete el procedimiento de infra/visitas/DOCUMENTOS_WORK.md (respaldo y restauración verificados, SQL aprobado,
// Worker desplegado y validado, pruebas reales y medición de CPU). Además verifica la paridad entre el cliente vigente y
// el contrato que aplica el servidor (infra/visitas/contracts/documentos.mjs), sobre documentos como los que crea 1.5.x.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DOC_SYNC, DOC_MODES, PDF_COPY_LIMIT, folderName} from '../modules/visitas/js/documents.js';
import {SYNC_STORES} from '../modules/visitas/js/store.js';
import * as C from '../infra/visitas/contracts/documentos.mjs';

test('sincronización documental desactivada: DOC_SYNC.enabled = false y «documents» fuera de SYNC_STORES', () => {
  assert.equal(DOC_SYNC.enabled, false);
  assert.equal(SYNC_STORES.has('documents'), false);
  assert.deepEqual([...SYNC_STORES].sort(), ['findings', 'followups', 'photos', 'visits']);
});

test('paridad cliente ↔ contrato del servidor: modalidades y límite de copia PDF', () => {
  assert.deepEqual(Object.keys(DOC_MODES).sort(), [...C.DOC_MODES].sort());
  assert.equal(PDF_COPY_LIMIT, C.PDF_COPY_LIMIT);
});

test('documentos locales de 1.5.x → carga de sincronización válida según el contrato (sin binarios ni rutas absolutas)', () => {
  const parent = {id: 'solicitud-abc', producer: {code: '993', name: 'Productor QA'}};
  const base = {id: 'documento-1', schema: 1, recordStore: 'followups', recordId: parent.id, docType: 'reserva', title: 'Reserva', producerCode: '993', createdAt: '2026-12-01T10:00:00Z', rev: 1};
  const pdf = (size, extra) => ({...base, originalType: 'application/pdf', originalSize: size, originalSha256: 'a'.repeat(64), ...extra});
  const name = folderName(base, {name: 'r.pdf', type: 'application/pdf'});
  const cases = {
    app: pdf(100000, {mode: 'app', copy: {}, copyType: 'application/pdf', copySize: 100000, copySha256: 'a'.repeat(64)}),
    carpeta: pdf(100000, {mode: 'carpeta', copy: null, copyType: null, copySize: 0, copySha256: null, folderPath: `Visitas_CASUR_documentos/${name}`}),
    hibridoGrande: pdf(4000000, {mode: 'hibrido', copy: null, copyType: null, copySize: 0, copySha256: null, folderPath: `Visitas_CASUR_documentos/${name}`}),
    foto: {...base, mode: 'app', originalType: 'image/jpeg', originalSize: 3000000, copy: {}, thumb: 'data:', copyType: 'image/jpeg', copySize: 300000, copySha256: 'b'.repeat(64)},
  };
  for (const [k, local] of Object.entries(cases)) {
    const out = C.documentForSync(local, {parent});
    assert.deepEqual(C.validateDocumentPayload(out), [], k);
    assert.ok(!('copy' in out) && !('thumb' in out), k + ': sin binarios');
  }
  assert.equal(C.documentForSync(cases.hibridoGrande, {parent}).copyException, 'pdf-grande');
  assert.equal(C.copyState(C.documentForSync(cases.carpeta, {parent})), 'solo-metadatos');
  assert.equal(C.documentForSync({...cases.carpeta, folderPath: 'C:\\Users\\x\\r.pdf'}, {parent}).folderPath, null, 'ruta absoluta nunca se transmite');
  assert.deepEqual(C.syncPlan(cases.app, {parent}).steps.map(s => s.step), ['subir-copia', 'enviar-metadatos'], 'primero la copia, después los metadatos');
  assert.match(C.syncPlan({...cases.app, copy: null}, {parent}).error, /no está en este equipo/);
});
