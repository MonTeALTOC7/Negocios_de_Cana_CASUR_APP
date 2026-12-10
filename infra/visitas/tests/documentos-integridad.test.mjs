// 1.5.2–1.5.3 · Integridad documental de la PROPUESTA (r3) (supabase/propuestas, NO en migrations) sobre PostgreSQL REAL (16 por
// defecto; PG_VERSION=17 para 17.x, p. ej. 17.11 como en el preflight de Work). Reproduce el fallo bloqueante A (copia
// obligatoria aceptada sin SHA-256) y verifica el contrato de modalidades, la posesión del archivo (un SHA-256 ajeno no
// da acceso), la asociación con un registro autorizado, la deduplicación legítima, las fotos sin regresión y la
// reversión. Datos SINTÉTICOS.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startPostgres, asUser, PG_VERSION} from '../dev/pg.mjs';
import {documentForSync, validateDocumentPayload, syncPlan, copyState} from '../contracts/documentos.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.join(here, '../supabase/propuestas');
const APPLY = fs.readFileSync(path.join(dir, '20261210000100_visitas_documentos.sql'), 'utf8'), ROLLBACK = fs.readFileSync(path.join(dir, '20261210000100_visitas_documentos.rollback.sql'), 'utf8');
const PORT = 54350 + Number(PG_VERSION) % 10 * 4;
let S, parentA, parentB;
const uuid = () => crypto.randomUUID(), shaOf = s => crypto.createHash('sha256').update(s).digest('hex');
const q = (who, sql, params) => asUser(S.url, S.ids[who], sql, params);
const push = async (who, changes) => (await q(who, 'select visitas_api.push($1, $2::jsonb) as r', ['dev-test', JSON.stringify(changes)])).rows[0].r.results;
const pushOne = async (who, data, {rev = 1, baseRev = null, store = 'documents'} = {}) => (await push(who, [{store, id: data.id, rev, baseRev, data: {...data, rev}}]))[0];
const sign = (who, sha, size, type) => { const issued = Math.floor(Date.now() / 1000); return {issued, sig: crypto.createHmac('sha256', S.blobSecret).update(`${sha}:${size}:${type}:${S.ids[who]}:${issued}`).digest('hex')}; };
const register = async (who, sha, size, type) => { await q(who, 'select visitas_api.reserve_upload($1, $2, $3)', [sha, size, type]); const g = sign(who, sha, size, type); return q(who, 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [sha, size, type, g.issued, g.sig]); };
const claim = async (who, sha, size, type, {forge = false} = {}) => { const g = sign(who, sha, size, type); return q(who, 'select visitas_api.claim_blob($1, $2, $3, $4, $5) as r', [sha, size, type, g.issued, forge ? 'f'.repeat(64) : g.sig]); };
const canRead = async (who, sha) => (await q(who, 'select visitas_api.authorize_read($1, false) as r', [sha])).rows[0].r.allowed;
const newBlob = async (who, type = 'application/pdf', size = 1200) => { const sha = shaOf(type + uuid()); await register(who, sha, size, type); return {sha, size, type}; };
/* Documento local tal como lo guarda la app (IndexedDB) y su carga por el contrato. */
const local = (parent, extra = {}) => ({id: 'documento-' + uuid(), schema: 1, recordStore: 'followups', recordId: parent.id, reservationId: null, deliveryId: null, docType: 'reserva', title: 'Reserva QA',
  mode: 'app', producerCode: parent.producer?.code ?? null, producerName: 'Productor QA', author: 'Técnico QA', createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z', rev: 1,
  originalName: 'reserva.pdf', originalType: 'application/pdf', originalSize: 1200, originalSha256: shaOf('orig' + uuid()), copy: {fake: 'Blob'}, copyType: null, copySize: 0, copySha256: null, thumb: null, folderPath: null, pages: 1, warnings: [], ...extra});
const withCopy = (parent, blob, extra = {}) => documentForSync(local(parent, {copySha256: blob.sha, copySize: blob.size, copyType: blob.type, ...extra}), {parent});

before(async () => {
  S = await startPostgres({port: PORT});
  parentA = {id: 'solicitud-' + uuid(), kind: 'solicitud', producer: {code: '993', zone: '5-Productores'}, lotKey: '993|01'};
  parentB = {id: 'solicitud-' + uuid(), kind: 'solicitud', producer: {code: '10', zone: '1-Sur'}};
});
after(async () => { await S?.stop(); });

test(`PostgreSQL ${PG_VERSION}: versión del servidor de prueba`, async () => {
  const v = (await S.db.query('show server_version')).rows[0].server_version;
  assert.match(v, new RegExp('^' + PG_VERSION + '\\.')); console.log('# server_version', v);
});

test('aplicación de la propuesta y registros padre', async () => {
  await S.db.query(APPLY);
  assert.equal((await pushOne('tecnicoA', parentA, {store: 'followups'})).status, 'ok');
  assert.equal((await pushOne('tecnicoB', parentB, {store: 'followups'})).status, 'ok');
});

test('FALLO A (reproducción): modalidad «app» sin SHA-256, con SHA-256 vacío o inválido → rechazado', async () => {
  for (const [name, extra] of [['sin SHA-256', {}], ['SHA-256 vacío', {copySha256: ''}], ['SHA-256 inválido', {copySha256: 'xyz'}], ['SHA-256 en mayúsculas', {copySha256: 'A'.repeat(64)}]]) {
    const d = documentForSync(local(parentA, {copyType: 'application/pdf', copySize: 1200, ...extra}), {parent: parentA});
    if (name === 'SHA-256 vacío') d.copySha256 = '';
    const r = await pushOne('tecnicoA', d);
    assert.equal(r.status, 'rejected', name + ': ' + JSON.stringify(r)); assert.match(r.message, /Copia obligatoria sin SHA-256 válido/, name);
  }
});

test('app: copia válida aceptada; blob inexistente = copia pendiente; tamaño o MIME incoherentes rechazados', async () => {
  const b = await newBlob('tecnicoA');
  const ok = withCopy(parentA, b); assert.deepEqual(validateDocumentPayload(ok), []);
  assert.equal((await pushOne('tecnicoA', ok)).status, 'ok');
  assert.equal(await canRead('tecnicoA', b.sha), true);
  const missing = withCopy(parentA, {sha: shaOf('nada' + uuid()), size: 1200, type: 'application/pdf'}), r1 = await pushOne('tecnicoA', missing);
  assert.equal(r1.status, 'rejected'); assert.match(r1.message, /Falta la copia verificada/, 'copia pendiente de carga');
  const r2 = await pushOne('tecnicoA', withCopy(parentA, {...b, size: b.size + 1})); assert.match(r2.message, /no coincide/, 'tamaño incorrecto');
  const r3 = await pushOne('tecnicoA', withCopy(parentA, {...b, type: 'image/jpeg'})); assert.match(r3.message, /no coincide/, 'MIME distinto del blob');
  const r4 = await pushOne('tecnicoA', withCopy(parentA, {...b, type: 'text/html'})); assert.match(r4.message, /Tipo de copia no permitido/, 'MIME no permitido');
  for (const size of [0, -5, 12.5, '1200', null]) { const d = withCopy(parentA, b); d.copySize = size; const r = await pushOne('tecnicoA', d); assert.match(r.message, /Tamaño de copia inválido/, 'tamaño ' + size); }
});

test('carpeta: solo metadatos; no puede declarar copia ni rutas absolutas', async () => {
  const d = documentForSync(local(parentA, {mode: 'carpeta', copy: null, folderPath: 'Visitas_CASUR_documentos/2026-12-10_reserva_QA_abcd1234.pdf'}), {parent: parentA});
  assert.equal(copyState(d), 'solo-metadatos');
  assert.equal((await pushOne('tecnicoA', d)).status, 'ok');
  const b = await newBlob('tecnicoA');
  const r = await pushOne('tecnicoA', {...documentForSync(local(parentA, {mode: 'carpeta'}), {parent: parentA}), copySha256: b.sha, copySize: b.size, copyType: b.type});
  assert.match(r.message, /no puede declarar copia/);
  for (const p of ['/home/tecnico/Documentos/reserva.pdf', 'C:\\Users\\tecnico\\reserva.pdf', '~/reserva.pdf', '\\\\servidor\\share\\x.pdf', 'Visitas/../../etc/passwd']) {
    const x = {...documentForSync(local(parentA, {mode: 'carpeta'}), {parent: parentA}), folderPath: p};
    assert.match((await pushOne('tecnicoA', x)).message, /Ruta de carpeta no permitida/, p);
    assert.equal(documentForSync({...local(parentA, {mode: 'carpeta'}), folderPath: p}, {parent: parentA}).folderPath, null, 'el contrato nunca transmite rutas absolutas: ' + p);
  }
});

test('híbrido: copia obligatoria; excepción «pdf-grande» legítima; excepciones ilegítimas rechazadas', async () => {
  const b = await newBlob('tecnicoA', 'image/jpeg', 300000);
  assert.equal((await pushOne('tecnicoA', withCopy(parentA, b, {mode: 'hibrido', originalType: 'image/jpeg', folderPath: 'Visitas_CASUR_documentos/f.jpg'}))).status, 'ok', 'híbrido con copia');
  const sin = {...documentForSync(local(parentA, {mode: 'hibrido', originalType: 'image/jpeg', originalSize: 900000}), {parent: parentA})};
  assert.match((await pushOne('tecnicoA', sin)).message, /Copia obligatoria sin SHA-256 válido/, 'híbrido sin copia');
  const grande = documentForSync(local(parentA, {mode: 'hibrido', originalSize: 3 * 1024 * 1024, copy: null, folderPath: 'Visitas_CASUR_documentos/grande.pdf', warnings: ['PDF grande: solo se conserva el original en la carpeta local.']}), {parent: parentA});
  assert.equal(grande.copyException, 'pdf-grande'); assert.equal(copyState(grande), 'solo-metadatos');
  assert.equal((await pushOne('tecnicoA', grande)).status, 'ok', 'excepción legítima');
  for (const [name, d] of [['PDF pequeño', {...grande, originalSize: 1000}], ['imagen', {...grande, originalType: 'image/jpeg'}], ['modo app', {...grande, mode: 'app'}], ['excepción inventada', {...grande, copyException: 'no-quiero'}]]) {
    const r = await pushOne('tecnicoA', {...d, id: 'documento-' + uuid()}); assert.equal(r.status, 'rejected', name); assert.match(r.message, /Excepción de copia no válida/, name);
  }
});

test('modalidad desconocida o ausente → rechazado', async () => {
  for (const mode of ['nube', '', null, undefined]) {
    const d = documentForSync(local(parentA, {mode: 'carpeta'}), {parent: parentA}); d.mode = mode; if (mode === undefined) delete d.mode;
    const r = await pushOne('tecnicoA', d); assert.equal(r.status, 'rejected', String(mode)); assert.match(r.message, /Modalidad documental desconocida/);
  }
});

test('blob ajeno: conocer el SHA-256 no da acceso ni permite asociarlo a un documento propio', async () => {
  const ajeno = await newBlob('tecnicoB');                                    // subido por el técnico B (otra zona)
  assert.equal(await canRead('tecnicoA', ajeno.sha), false);
  const r = await pushOne('tecnicoA', withCopy(parentA, ajeno));
  assert.equal(r.status, 'forbidden', JSON.stringify(r));
  assert.equal(await canRead('tecnicoA', ajeno.sha), false, 'sigue sin poder leerlo');
  await assert.rejects(claim('tecnicoA', ajeno.sha, ajeno.size, ajeno.type, {forge: true}), /Firma del original inválida/, 'reclamo sin firma del Worker');
  await assert.rejects(q('tecnicoA', `insert into visitas.blob_grants (sha256, user_id, source) values ($1, $2, 'carga')`, [ajeno.sha, S.ids.tecnicoA]), /permission denied/, 'sin escritura directa en blob_grants');
  await assert.rejects(q('tecnicoA', 'select count(*) from visitas.blob_grants'), /permission denied/, 'sin lectura directa en blob_grants');
});

test('duplicación legítima: el mismo contenido subido por otro usuario (verificado por el Worker) se comparte sin duplicar bytes', async () => {
  const x = await newBlob('tecnicoB', 'application/pdf', 2048);
  await assert.rejects(claim('tecnicoA', x.sha, x.size + 1, x.type), /no está registrado con ese tamaño y tipo/);
  await assert.rejects(claim('tecnicoA', shaOf('inexistente' + uuid()), 10, 'application/pdf'), /no está registrado/);
  await claim('tecnicoA', x.sha, x.size, x.type);                             // el Worker verificó los bytes del técnico A (PUT → «exists»)
  const d = withCopy(parentA, x); assert.equal((await pushOne('tecnicoA', d)).status, 'ok');
  assert.equal(await canRead('tecnicoA', x.sha), true);
  assert.equal((await S.db.query('select count(*)::int n from visitas.blobs where sha256 = $1', [x.sha])).rows[0].n, 1, 'un solo blob');
  assert.equal(await canRead('supervisor', x.sha), true, 'el supervisor de la zona del documento puede consultarlo');
});

test('modificación posterior: misma copia por otro usuario autorizado; cambio de copia exige posesión', async () => {
  const b = await newBlob('tecnicoA'); const d = withCopy(parentA, b);
  assert.equal((await pushOne('tecnicoA', d)).status, 'ok');
  assert.equal((await pushOne('supervisor', {...d, title: 'Título corregido por supervisión'}, {rev: 2, baseRev: 1})).status, 'ok', 'misma copia');
  const otra = await newBlob('tecnicoB');
  assert.equal((await pushOne('supervisor', {...d, copySha256: otra.sha, copySize: otra.size}, {rev: 3, baseRev: 2})).status, 'forbidden', 'el supervisor no posee la nueva copia');
  const propia = await newBlob('tecnicoA');
  assert.equal((await pushOne('tecnicoA', {...d, copySha256: propia.sha, copySize: propia.size}, {rev: 3, baseRev: 2})).status, 'ok', 'nueva copia propia');
  const sinSha = {...d}; delete sinSha.copySha256;
  assert.match((await pushOne('tecnicoA', sinSha, {rev: 4, baseRev: 3})).message, /Copia obligatoria sin SHA-256 válido/, 'una edición no puede quitar la copia obligatoria');
});

test('registro asociado: debe existir, ser visible para el usuario y ser del mismo productor', async () => {
  const b = await newBlob('tecnicoA');
  const ghost = withCopy({...parentA, id: 'solicitud-' + uuid()}, b);
  assert.match((await pushOne('tecnicoA', ghost)).message, /no existe o no es visible/);
  const ajeno = withCopy(parentB, b); ajeno.producer = parentA.producer; ajeno.producerCode = '993';
  assert.match((await pushOne('tecnicoA', ajeno)).message, /no existe o no es visible/, 'registro de otra zona');
  const cruzado = withCopy(parentA, b); cruzado.producer = {code: '7'}; cruzado.producerCode = '7';
  assert.match((await pushOne('tecnicoA', cruzado)).message, /productores distintos/);
  const sinPadre = withCopy(parentA, b); sinPadre.recordStore = 'photos';
  assert.match((await pushOne('tecnicoA', sinPadre)).message, /registro asociado válido/);
});

test('documentos históricos (creados localmente por 1.5.0 y 1.5.1): el contrato produce cargas válidas', async () => {
  const b = await newBlob('tecnicoA', 'image/jpeg', 180000);
  const v150 = {id: 'documento-' + uuid(), schema: 1, recordStore: 'followups', recordId: parentA.id, reservationId: 'reserva-1', deliveryId: null, docType: 'reserva', title: 'Comprobante', mode: 'app',
    producerCode: '993', producerName: 'Pansaco', author: 'Técnico 1.5.0', createdAt: '2026-12-09T10:00:00.000Z', updatedAt: '2026-12-09T10:00:00.000Z', rev: 1, originalName: 'IMG_0001.HEIC', originalType: 'image/heic',
    originalSize: 2400000, originalSha256: shaOf('heic'), copy: {fake: 'Blob'}, copyType: 'image/jpeg', copySize: b.size, copySha256: b.sha, copyWidth: 1800, copyHeight: 1350, thumb: {fake: 'Blob'}, folderPath: null, pages: 1, warnings: []};
  const plan = syncPlan(v150, {parent: parentA});
  assert.deepEqual(plan.steps.map(s => s.step), ['subir-copia', 'enviar-metadatos']); assert.equal(plan.error, null);
  assert.ok(!('copy' in plan.payload) && !('thumb' in plan.payload), 'sin binarios'); assert.deepEqual(validateDocumentPayload(plan.payload), []);
  assert.equal((await pushOne('tecnicoA', plan.payload)).status, 'ok');
  const sinCopia = syncPlan({...v150, id: 'documento-' + uuid(), copy: null}, {parent: parentA});
  assert.match(sinCopia.error, /no está en este equipo/, 'una copia obligatoria perdida no se sincroniza como si fuera local');
});

test('fotos sin regresión: siguen exigiendo su original registrado', async () => {
  const photo = {id: 'foto-' + uuid(), sha256: shaOf('f' + uuid()), producer: {code: '993', zone: '5-Productores'}, lotKey: '993|01'};
  assert.equal((await pushOne('tecnicoA', photo, {store: 'photos'})).status, 'rejected');
  const b = await newBlob('tecnicoA', 'image/jpeg', 5000);
  assert.equal((await pushOne('tecnicoA', {...photo, sha256: b.sha}, {store: 'photos'})).status, 'ok');
  assert.equal(await canRead('supervisor', b.sha), true);
  await assert.rejects(S.db.query(APPLY), /ya está aplicada/);
});

test('reversión: se niega con documentos; sobre una base sin datos restituye exactamente el estado anterior', async () => {
  await assert.rejects(S.db.query(ROLLBACK), /no borra datos/);
  const T = await startPostgres({port: PORT + 1});
  const snapshot = async () => (await T.db.query(`select
      pg_get_functiondef('visitas_api.push(text, jsonb)'::regprocedure) a, pg_get_functiondef('visitas.records_guard()'::regprocedure) b,
      pg_get_functiondef('visitas_api.reserve_upload(text, bigint, text)'::regprocedure) c, pg_get_functiondef('visitas_api.register_blob(text, bigint, text, bigint, text)'::regprocedure) d,
      pg_get_functiondef('visitas_api.admin_resolve_upload(text, boolean, bigint, text, bigint, text)'::regprocedure) e,
      (select string_agg(polname || ':' || pg_get_expr(polqual, polrelid), ' | ' order by polname) from pg_policy where polrelid = 'visitas.blobs'::regclass) f,
      (select string_agg(conname || ':' || pg_get_constraintdef(oid), ' | ' order by conname) from pg_constraint where conname in ('records_store_check', 'blobs_content_type_check', 'quota_reservations_content_type_check')) g,
      (select string_agg(p.oid::regprocedure::text, ',' order by p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('visitas', 'visitas_api')) h,
      (select string_agg(tablename, ',' order by tablename) from pg_tables where schemaname = 'visitas') i,
      (select string_agg(indexname, ',' order by indexname) from pg_indexes where schemaname = 'visitas') j,
      pg_get_functiondef('visitas_api.authorize_read(text, boolean)'::regprocedure) k`)).rows[0];
  try {
    const before = await snapshot();
    await T.db.query(APPLY);
    const applied = await snapshot(); assert.notDeepEqual(applied, before);
    assert.match(applied.i, /blob_grants/); assert.match(applied.h, /claim_blob/);
    await assert.rejects(T.db.query(APPLY), /ya está aplicada/, 'no se aplica dos veces');
    await T.db.query(ROLLBACK);
    assert.deepEqual(await snapshot(), before, 'funciones, políticas, restricciones, tablas e índices idénticos a los vigentes');
    await assert.rejects(T.db.query(ROLLBACK), /no está aplicada/, 'la reversión no se aplica dos veces');
    await T.db.query(APPLY); await T.db.query(ROLLBACK);                     // ciclo repetible
    assert.deepEqual(await snapshot(), before);
    // r3 con FOTOS y posesiones reconstruibles («carga»): la reversión procede y nadie pierde acceso ni datos.
    const tq = (who, sql, params) => asUser(T.url, T.ids[who], sql, params);
    const treg = async (who, sha, size) => { await tq(who, 'select visitas_api.reserve_upload($1, $2, $3)', [sha, size, 'image/jpeg']); const issued = Math.floor(Date.now() / 1000);
      return tq(who, 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [sha, size, 'image/jpeg', issued, crypto.createHmac('sha256', T.blobSecret).update(`${sha}:${size}:image/jpeg:${T.ids[who]}:${issued}`).digest('hex')]); };
    await T.db.query(APPLY);
    const f1 = shaOf('foto-r3-' + uuid()); await treg('tecnicoA', f1, 4000);
    const rec = {id: 'foto-' + uuid(), sha256: f1, producer: {code: '993'}, lotKey: '993|01', rev: 1};
    assert.equal((await tq('tecnicoA', 'select visitas_api.push($1, $2::jsonb) as r', ['d', JSON.stringify([{store: 'photos', id: rec.id, rev: 1, baseRev: null, data: rec}])])).rows[0].r.results[0].status, 'ok');
    const readT = async who => (await tq(who, 'select visitas_api.authorize_read($1, false) as r', [f1])).rows[0].r.allowed;
    assert.deepEqual([await readT('tecnicoA'), await readT('supervisor'), await readT('tecnicoB')], [true, true, false]);
    await T.db.query(ROLLBACK);
    assert.deepEqual(await snapshot(), before, 'reversión exacta también con fotos registradas bajo r3');
    assert.deepEqual([await readT('tecnicoA'), await readT('supervisor'), await readT('tecnicoB')], [true, true, false], 'mismo acceso tras revertir');
    assert.equal((await T.db.query(`select count(*)::int as n from visitas.records where id = $1`, [rec.id])).rows[0].n, 1, 'el registro sigue');
    // Con una posesión por deduplicación (no reconstruible desde uploaded_by): se niega sin tocar nada.
    await T.db.query(APPLY);
    const issued = Math.floor(Date.now() / 1000);
    await tq('tecnicoB', 'select visitas_api.claim_blob($1, $2, $3, $4, $5)', [f1, 4000, 'image/jpeg', issued, crypto.createHmac('sha256', T.blobSecret).update(`${f1}:4000:image/jpeg:${T.ids.tecnicoB}:${issued}`).digest('hex')]);
    await assert.rejects(T.db.query(ROLLBACK), /posesiones por deduplicación/);
    assert.equal((await T.db.query(`select value from visitas.settings where key = 'proposal_documents'`)).rows[0].value, '20261210000100-r3', 'sigue aplicada e intacta');
  } finally { await T.stop(); }
});
