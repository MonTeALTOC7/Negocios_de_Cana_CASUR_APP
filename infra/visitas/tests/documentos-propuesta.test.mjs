// 1.5 · PROPUESTA de soportes documentales (supabase/propuestas, NO en migrations): se aplica sobre PostgreSQL 16 REAL
// con las migraciones vigentes, se verifica y se revierte. También comprueba que SIN la propuesta todo sigue igual
// (documentos rechazados, PDF no admitido) y que el Worker acepta PDF solo con ACCEPT_DOCUMENTS = '1'. Datos SINTÉTICOS.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startPostgres, asUser} from '../dev/pg.mjs';
import {sniffsAs} from '../worker/src/index.js';

const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.join(here, '../supabase/propuestas');
const APPLY = fs.readFileSync(path.join(dir, '20261210000100_visitas_documentos.sql'), 'utf8'), ROLLBACK = fs.readFileSync(path.join(dir, '20261210000100_visitas_documentos.rollback.sql'), 'utf8');
let S;
const uuid = () => crypto.randomUUID();
const push = async (who, changes) => (await asUser(S.url, S.ids[who], 'select visitas_api.push($1, $2::jsonb) as r', ['dev-test', JSON.stringify(changes)])).rows[0].r.results;
const pull = async who => (await asUser(S.url, S.ids[who], 'select visitas_api.pull($1, $2) as r', [0, 500])).rows[0].r;
const doc = (extra = {}) => { const id = 'documento-' + uuid(); return {id, recordStore: 'followups', recordId: 'solicitud-x', docType: 'reserva', title: 'Reserva QA', producer: {code: '993', zone: '5-Productores'}, producerCode: '993', rev: 1, ...extra}; };
const change = (data, rev = 1, baseRev = null) => ({store: 'documents', id: data.id, rev, baseRev, data: {...data, rev}});
const sign = (sha, size, who, type) => { const issued = Math.floor(Date.now() / 1000); return {issued, sig: crypto.createHmac('sha256', S.blobSecret).update(`${sha}:${size}:${type}:${S.ids[who]}:${issued}`).digest('hex')}; };
const register = async (who, sha, size, type) => { const g = sign(sha, size, who, type); return asUser(S.url, S.ids[who], 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [sha, size, type, g.issued, g.sig]); };

before(async () => { S = await startPostgres({port: 54336}); });
after(async () => { await S?.stop(); });

test('sin la propuesta: documentos rechazados y PDF no admitido (estado vigente intacto)', async () => {
  assert.equal((await push('tecnicoA', [change(doc())]))[0].status, 'rejected');
  const sha = crypto.createHash('sha256').update('pdf ' + uuid()).digest('hex');
  await assert.rejects(register('tecnicoA', sha, 1000, 'application/pdf'), /content_type|check/i);
});

test('propuesta aplicada: documento sin copia se sincroniza; con copia exige el blob; respeta asignaciones', async () => {
  await S.db.query(APPLY);
  const plain = doc(); assert.equal((await push('tecnicoA', [change(plain)]))[0].status, 'ok', 'metadatos sin copia (original en carpeta local)');
  const sha = crypto.createHash('sha256').update('copia ' + uuid()).digest('hex'), withCopy = doc({copySha256: sha, copyType: 'application/pdf', copySize: 1200});
  assert.equal((await push('tecnicoA', [change(withCopy)]))[0].status, 'rejected', 'falta la copia verificada');
  await register('tecnicoA', sha, 1200, 'application/pdf');
  assert.equal((await push('tecnicoA', [change(withCopy)]))[0].status, 'ok');
  assert.equal((await push('tecnicoA', [change(doc({producer: {code: '242', zone: '5-Productores'}, producerCode: '242'}))]))[0].status, 'forbidden', 'fuera de su asignación');
  assert.ok((await pull('tecnicoA')).changes.some(c => c.store === 'documents' && c.id === withCopy.id));
  assert.equal((await pull('tecnicoB')).changes.some(c => c.id === withCopy.id), false, 'aislamiento entre técnicos');
  const seen = await asUser(S.url, S.ids.supervisor, 'select count(*)::int as n from visitas.blobs where sha256 = $1', [sha]);
  assert.equal(seen.rows[0].n, 1, 'el supervisor de la zona lee el blob referido por un documento visible');
  const bad = doc({copySha256: 'xyz'}); assert.equal((await push('tecnicoA', [change(bad)]))[0].status, 'rejected');
});

test('las fotos siguen exigiendo su original (sin regresión) y la propuesta no se aplica dos veces', async () => {
  const photo = {id: 'foto-' + uuid(), sha256: crypto.createHash('sha256').update('f' + uuid()).digest('hex'), producer: {code: '993', zone: '5-Productores'}, lotKey: '993|01', rev: 1};
  assert.equal((await push('tecnicoA', [{store: 'photos', id: photo.id, rev: 1, baseRev: null, data: photo}]))[0].status, 'rejected');
  await assert.rejects(S.db.query(APPLY), /ya está aplicada|already exists|does not exist/);
});

test('reversión: se niega con datos; sin datos restituye el estado anterior', async () => {
  await assert.rejects(S.db.query(ROLLBACK), /no borra datos/);
  const T = await startPostgres({port: 54337});
  try {
    const before = (await T.db.query(`select pg_get_functiondef('visitas_api.push(text, jsonb)'::regprocedure) a, pg_get_functiondef('visitas.records_guard()'::regprocedure) b, pg_get_functiondef('visitas_api.reserve_upload(text, bigint, text)'::regprocedure) c`)).rows[0];
    await T.db.query(APPLY); await T.db.query(ROLLBACK);
    const afterR = (await T.db.query(`select pg_get_functiondef('visitas_api.push(text, jsonb)'::regprocedure) a, pg_get_functiondef('visitas.records_guard()'::regprocedure) b, pg_get_functiondef('visitas_api.reserve_upload(text, bigint, text)'::regprocedure) c`)).rows[0];
    assert.deepEqual(afterR, before, 'funciones idénticas a las vigentes');
    const ck = (await T.db.query(`select pg_get_constraintdef(oid) d from pg_constraint where conname in ('records_store_check', 'blobs_content_type_check') order by conname`)).rows.map(r => r.d);
    assert.ok(ck.every(d => !/documents|pdf/.test(d)), ck.join(' | '));
  } finally { await T.stop(); }
});

test('Worker: firma %PDF- reconocida; PDF solo con ACCEPT_DOCUMENTS = 1 (por defecto, solo imágenes)', async () => {
  assert.equal(sniffsAs('application/pdf', new TextEncoder().encode('%PDF-1.4 ...')), true);
  assert.equal(sniffsAs('application/pdf', new Uint8Array([0xff, 0xd8, 0xff])), false);
  const src = fs.readFileSync(path.join(here, '../worker/src/index.js'), 'utf8');
  assert.match(src, /type === 'application\/pdf' && String\(env\.ACCEPT_DOCUMENTS \|\| ''\) === '1'/);
});
