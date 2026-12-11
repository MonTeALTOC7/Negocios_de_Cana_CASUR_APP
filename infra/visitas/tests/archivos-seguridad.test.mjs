// 1.5.3 · Seguridad de archivos (fotos y documentos) con la propuesta r3. Worker REAL (importado en Node con R2 espía, y
// en workerd/Miniflare) sobre la API Supabase emulada y PostgreSQL (16 o 17 con PG_VERSION). Datos SINTÉTICOS.
// Fase 1 (base vigente, SIN r3): se reproduce la vulnerabilidad (conocer el SHA de una foto ajena permite asociarla y
// leerla) y se crea historia. Fase 2: se aplica r3 y se verifican los 16 escenarios exigidos más regresiones.
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startStack} from '../dev/stack.mjs';
import {asUser, PG_VERSION} from '../dev/pg.mjs';
import worker from '../worker/src/index.js';
import {r2Receive} from '../dev/r2-fiel.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const APPLY = fs.readFileSync(path.join(here, '../supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const jpeg = (n = 3000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(n), Buffer.from([0xff, 0xd9])]);
const PDF = fs.readFileSync(path.join(here, 'fixtures/pdf/digital.pdf'));
const v = Number(PG_VERSION) % 10;

describe(`Seguridad de archivos r3 (PostgreSQL ${PG_VERSION})`, () => {
  let S;
  const store = new Map();   // R2 espía compartido: clave → {bytes, type}
  const spy = () => { const calls = []; return {calls,
    put: async (k, val, o) => { calls.push('put'); const {bytes, obj} = await r2Receive(k, val, o); store.set(k, {bytes: Buffer.from(bytes), type: o?.httpMetadata?.contentType}); return obj; },
    get: async k => { calls.push('get'); const o = store.get(k); return o ? {body: new Blob([o.bytes]).stream(), size: o.bytes.length, httpMetadata: {contentType: o.type}} : null; },
    head: async k => { calls.push('head'); const o = store.get(k); return o ? {size: o.bytes.length, checksums: {sha256: crypto.createHash('sha256').update(o.bytes).digest()}, httpMetadata: {contentType: o.type}} : null; },
    list: async () => ({objects: []}), delete: async () => { calls.push('delete'); }}; };
  const fileSecret = crypto.randomBytes(32).toString('hex');
  const direct = (extra = {}) => { const r2 = spy(), env = {ENVIRONMENT: 'desarrollo', SUPABASE_URL: S.api.url, SUPABASE_PUBLISHABLE_KEY: S.api.anonKey, ...(S.api.jwtSecret ? {SUPABASE_JWT_SECRET: S.api.jwtSecret} : {}),
    BLOB_SIGNING_SECRET: S.db.blobSecret, FILE_URL_SECRET: fileSecret, PHOTOS: r2, MAX_PHOTO_BYTES: '6000000', SESSION_CHECK_TTL: '0', ACCEPT_DOCUMENTS: '1', ...extra};
    return {r2, env, fetch: (p, {token, method = 'GET', body, headers = {}} = {}) => worker.fetch(new Request('https://worker.test' + p, {method, headers: {...(token ? {Authorization: 'Bearer ' + token} : {}), ...(body && !(body instanceof Buffer) ? {'Content-Type': 'application/json'} : {}), ...headers}, body: body instanceof Buffer ? body : body ? JSON.stringify(body) : undefined}), env)}; };
  const jwt = who => S.api.sign({sub: S.users[who].id, email: S.users[who].email, role: 'authenticated', aud: 'authenticated', iss: S.api.url + '/auth/v1', session_id: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000)});
  const put = (d, who, body, type = 'image/jpeg', h = sha(body)) => d.fetch('/v1/blobs/' + h, {token: jwt(who), method: 'PUT', body, headers: {'Content-Type': type}});
  const get = (d, who, h) => d.fetch('/v1/blobs/' + h, {token: jwt(who)});
  const head = (d, who, h) => d.fetch('/v1/blobs/' + h, {token: jwt(who), method: 'HEAD'});
  const link = (d, who, h) => d.fetch(`/v1/blobs/${h}/link`, {token: jwt(who), method: 'POST'});
  const photo = (h, code, extra = {}) => { const id = 'foto-' + crypto.randomUUID(); return {store: 'photos', id, rev: 1, baseRev: null, data: {id, sha256: h, producer: {code}, ...extra}}; };
  const edit = (c, data, rev = c.rev + 1) => ({...c, rev, baseRev: c.rev, data: {...c.data, ...data, rev}});
  const push = async (d, who, changes) => (await (await d.fetch('/v1/changes', {token: jwt(who), method: 'POST', body: {deviceId: 'dev-' + who, changes}})).json()).results;
  const q = (sql, args) => S.db.db.query(sql, args);
  const grants = async (h, who) => (await q(`select source from visitas.blob_grants where sha256 = $1 and user_id = $2 order by 1`, [h, S.users[who].id])).rows.map(r => r.source);
  const snapshot = async () => (await q(`select (select count(*) from visitas.records)::int as records, (select count(*) from visitas.blobs)::int as blobs,
    (select md5(string_agg(store || id || rev || data::text, ',' order by store, id)) from visitas.records) as datos, (select md5(string_agg(sha256 || size || content_type || uploaded_by, ',' order by sha256)) from visitas.blobs) as archivos`)).rows[0];

  const H = {};   // archivos y registros de la historia (fase 1)
  before(async () => { S = await startStack({pgPort: 54420 + v, apiPort: 54430 + v, workerPort: 4650 + v}); });
  after(async () => { await S?.stop(); });

  test('fase 1 (base vigente, sin r3): se REPRODUCE la vulnerabilidad de fotos y el Worker 1.5.3 sigue compatible', async () => {
    const d = direct({ACCEPT_DOCUMENTS: ''});
    H.a = jpeg(); H.ha = sha(H.a);
    assert.equal((await put(d, 'tecnicoA', H.a)).status, 201);
    H.recA = photo(H.ha, '993', {lotKey: '993|01'});
    assert.equal((await push(d, 'tecnicoA', [H.recA]))[0].status, 'ok');
    // Técnico B conoce el SHA, no tiene los bytes, crea su propia foto y lee el original ajeno: la vulnerabilidad.
    H.recAtaque = photo(H.ha, '10');
    assert.equal((await push(d, 'tecnicoB', [H.recAtaque]))[0].status, 'ok', 'sin r3 se acepta (vulnerabilidad preexistente)');
    assert.equal((await get(d, 'tecnicoB', H.ha)).status, 200, 'sin r3, B lee el original de A');
    // Deduplicación legítima histórica (1.5.1): B tiene los mismos bytes; no queda evidencia de posesión en el servidor.
    H.l = jpeg(); H.hl = sha(H.l);
    assert.equal((await put(d, 'tecnicoA', H.l)).status, 201);
    const re = await put(d, 'tecnicoB', H.l); assert.equal(re.status, 201, 'base sin r3: claim_blob no existe (PGRST202) y se mantiene el comportamiento previo');
    assert.equal((await re.json()).existed, true);
    H.recLegit = photo(H.hl, '10'); assert.equal((await push(d, 'tecnicoB', [H.recLegit]))[0].status, 'ok');
    assert.equal((await head(d, 'tecnicoB', H.ha)).status, 200, 'base sin r3: HEAD como antes');
    H.before = await snapshot();
  });

  test('aplicación de r3: no modifica registros ni blobs; identifica (sin acreditar ni borrar) las asociaciones no verificables', async () => {
    await q(APPLY);
    assert.deepEqual(await snapshot(), H.before, 'registros, SHA-256, revisiones, autoría y blobs intactos');
    assert.deepEqual(await grants(H.ha, 'tecnicoA'), ['existente']);
    assert.deepEqual(await grants(H.ha, 'tecnicoB'), [], 'el registro del ataque NO acredita posesión');
    const log = (await q(`select detail from visitas.audit where action = 'proposal_r3'`)).rows[0].detail;
    assert.equal(log.asociaciones_no_verificadas, 2);
    // Consola SQL del proyecto (operador): puede listar.
    const u = (await q(`select visitas_api.admin_unverified_files() as r`)).rows[0].r;
    assert.equal(u.total, 2); assert.deepEqual(u.items.map(i => i.id).sort(), [H.recAtaque.id, H.recLegit.id].sort());
    assert.ok(u.items.every(i => i.uploadedBy === S.users.tecnicoA.id && i.owner === S.users.tecnicoB.id));
    await assert.rejects(asUser(S.db.url, S.users.supervisor.id, 'select visitas_api.admin_unverified_files()'), /Solo un administrador/);
    assert.equal((await asUser(S.db.url, S.users.admin.id, 'select visitas_api.admin_unverified_files() as r')).rows[0].r.total, 2);
  });

  test('1–8: B conoce el SHA sin los bytes → no asocia, no descarga, no obtiene enlace; con los bytes completos se acredita y no se duplica', async () => {
    const d = direct({ACCEPT_DOCUMENTS: ''}), a = jpeg(), h = sha(a);
    assert.equal((await put(d, 'tecnicoA', a)).status, 201);                                              // 1
    const recA = photo(h, '993'); assert.equal((await push(d, 'tecnicoA', [recA]))[0].status, 'ok');
    const intento = photo(h, '10');                                                                          // 2–3
    const r = await push(d, 'tecnicoB', [intento]); assert.equal(r[0].status, 'forbidden', JSON.stringify(r[0]));   // 4
    assert.equal((await get(d, 'tecnicoB', h)).status, 404);                                                 // 5
    assert.equal((await head(d, 'tecnicoB', h)).status, 404);
    assert.equal((await link(d, 'tecnicoB', h)).status, 404);                                                // 6
    assert.deepEqual(d.r2.calls, ['put'], 'B no tocó R2');
    const partial = await put(d, 'tecnicoB', a.subarray(0, 1000), 'image/jpeg', h); assert.equal(partial.status, 422, 'bytes incompletos con el SHA ajeno');
    assert.deepEqual(await grants(h, 'tecnicoB'), [], '«existe» o conocer el SHA no acreditan nada');
    const ok = await put(d, 'tecnicoB', a); assert.equal(ok.status, 201); assert.equal((await ok.json()).existed, true);   // 7
    assert.deepEqual(await grants(h, 'tecnicoB'), ['duplicado']);
    assert.equal((await push(d, 'tecnicoB', [intento]))[0].status, 'ok', 'ahora B puede asociarlo');
    assert.equal((await get(d, 'tecnicoB', h)).status, 200);
    assert.deepEqual(d.r2.calls.filter(c => c === 'put'), ['put'], 'una sola escritura en R2');                // 8
    assert.equal((await q(`select count(*)::int as n from visitas.blobs where sha256 = $1`, [h])).rows[0].n, 1);
  });

  test('historia: el registro del ataque ya no da acceso; un caso legítimo se confirma manualmente con motivo (auditado)', async () => {
    const d = direct();
    assert.equal((await get(d, 'tecnicoB', H.ha)).status, 404, 'el registro creado bajo la vulnerabilidad no abre el original');
    assert.equal((await get(d, 'tecnicoB', H.hl)).status, 404, 'tampoco el legítimo sin evidencia, hasta su confirmación');
    await assert.rejects(asUser(S.db.url, S.users.supervisor.id, 'select visitas_api.admin_confirm_file($1, $2, $3)', ['photos', H.recLegit.id, 'motivo suficientemente largo']), /Solo un administrador/);
    await assert.rejects(asUser(S.db.url, S.users.admin.id, 'select visitas_api.admin_confirm_file($1, $2, $3)', ['photos', H.recLegit.id, 'corto']), /motivo/);
    const c = (await asUser(S.db.url, S.users.admin.id, 'select visitas_api.admin_confirm_file($1, $2, $3) as r', ['photos', H.recLegit.id, 'Mismo archivo recibido por el técnico B: verificado con el productor'])).rows[0].r;
    assert.equal(c.confirmed, true); assert.deepEqual(await grants(H.hl, 'tecnicoB'), ['revision']);
    assert.equal((await get(d, 'tecnicoB', H.hl)).status, 200);
    const a = (await q(`select user_id, detail from visitas.audit where action = 'file_confirm'`)).rows[0];
    assert.equal(a.user_id, S.users.admin.id); assert.match(a.detail.reason, /verificado/); assert.equal(a.detail.via, 'administrador');
    assert.equal((await q(`select visitas_api.admin_unverified_files() as r`)).rows[0].r.total, 1, 'queda solo el del ataque, sin borrarlo');
    assert.equal((await q(`select count(*)::int as n from visitas.records where id = $1`, [H.recAtaque.id])).rows[0].n, 1);
  });

  test('9: fotografía histórica: su autor y el supervisor de la zona la siguen viendo; HEAD 200 solo para quien la posee', async () => {
    const d = direct({ACCEPT_DOCUMENTS: ''});
    const g = await get(d, 'tecnicoA', H.ha); assert.equal(g.status, 200); assert.equal(sha(Buffer.from(await g.arrayBuffer())), H.ha, 'SHA-256 preservado');
    assert.equal((await get(d, 'supervisor', H.ha)).status, 200, 'supervisor de la zona 5 por el registro de A');
    assert.equal((await link(d, 'supervisor', H.ha)).status, 200);
    assert.equal((await head(d, 'tecnicoA', H.ha)).status, 200);
    assert.equal((await head(d, 'supervisor', H.ha)).status, 404, 'puede leerlo pero no lo posee: el cliente vuelve a subir los bytes');
    assert.equal((await get(d, 'tecnicoB', H.ha)).status, 404);
  });

  test('10–11: el supervisor edita sin reemplazar el archivo; nadie cambia el archivo de un registro sin poseerlo; B no toca registros ajenos', async () => {
    const d = direct({ACCEPT_DOCUMENTS: ''});
    const r1 = edit(H.recA, {caption: 'Revisado por supervisión'});
    assert.equal((await push(d, 'supervisor', [r1]))[0].status, 'ok');                                       // 10
    H.recA = r1;
    const otra = jpeg(), ho = sha(otra); assert.equal((await put(d, 'tecnicoB', otra)).status, 201);          // archivo de B
    assert.equal((await push(d, 'supervisor', [edit(H.recA, {sha256: ho})]))[0].status, 'forbidden', 'supervisor no posee el archivo nuevo');
    assert.equal((await push(d, 'tecnicoA', [edit(H.recA, {sha256: ho})]))[0].status, 'forbidden', 'A tampoco posee el archivo de B');
    const rb = (await push(d, 'tecnicoB', [edit(H.recA, {caption: 'B intenta editar'})]))[0];
    assert.notEqual(rb.status, 'ok', 'B no ve ni edita registros fuera de su alcance: ' + rb.status);
    // Cambiar el productor a uno fuera del alcance del editor: la RLS lo impide (no se amplía el acceso).
    const mv = (await push(d, 'tecnicoA', [edit(H.recA, {producer: {code: '10'}, lotKey: null})]))[0];
    assert.notEqual(mv.status, 'ok', 'A no puede llevar su foto a un productor fuera de su alcance: ' + mv.status);
    // Mover el registro del ataque (autor sin posesión) no abre nada: la lectura exige la posesión del autor.
    assert.equal((await get(d, 'tecnicoB', H.ha)).status, 404);
  });

  test('12–13: la ruta de fotos no abre un PDF ni la imagen de un documento ajenos; una foto nunca refiere un PDF', async () => {
    const d = direct();
    assert.equal((await put(d, 'tecnicoA', PDF, 'application/pdf')).status, 201);
    const hp = sha(PDF);
    assert.equal((await push(d, 'tecnicoB', [photo(hp, '10')]))[0].status, 'forbidden', '12: PDF ajeno por la ruta de fotos');
    const own = (await push(d, 'tecnicoA', [photo(hp, '993')]))[0];
    assert.equal(own.status, 'rejected', 'ni siquiera el poseedor: una foto solo refiere imágenes'); assert.match(own.error || own.message || JSON.stringify(own), /solo puede referir una imagen/);
    assert.equal((await get(d, 'tecnicoB', hp)).status, 404);
    // 13: imagen copia de un documento de A.
    const parent = {store: 'followups', id: 'solicitud-' + crypto.randomUUID(), rev: 1, baseRev: null, data: {kind: 'solicitud', producer: {code: '993'}}}; parent.data.id = parent.id;
    assert.equal((await push(d, 'tecnicoA', [parent]))[0].status, 'ok');
    const img = jpeg(), hi = sha(img); assert.equal((await put(d, 'tecnicoA', img)).status, 201);
    const docId = 'documento-' + crypto.randomUUID();
    const doc = {store: 'documents', id: docId, rev: 1, baseRev: null, data: {id: docId, mode: 'app', recordStore: 'followups', recordId: parent.id, producer: {code: '993'}, copySha256: hi, copyType: 'image/jpeg', copySize: img.length}};
    assert.equal((await push(d, 'tecnicoA', [doc]))[0].status, 'ok');
    assert.equal((await push(d, 'tecnicoB', [photo(hi, '10')]))[0].status, 'forbidden', '13: imagen documental ajena por la ruta de fotos');
    assert.equal((await get(d, 'tecnicoB', hi)).status, 404);
    assert.equal((await get(d, 'supervisor', hi)).status, 200, 'el supervisor de la zona la ve por el documento visible');
  });

  test('14: sin perfil activo o sin perfil de Visitas no hay lectura, HEAD, enlace ni carga', async () => {
    const d = direct();
    for (const who of ['inactivo', 'sinPerfil']) {
      for (const r of [await get(d, who, H.ha), await head(d, who, H.ha), await link(d, who, H.ha), await put(d, who, H.a)]) assert.ok([401, 403, 404].includes(r.status), who + ' ' + r.status);
    }
  });

  test('15: autorización retirada: GET y enlaces nuevos se niegan al instante; un enlace ya emitido vale solo hasta su vencimiento (≤ FILE_URL_TTL)', async () => {
    const d = direct({FILE_URL_TTL: '300'});
    const lr = await link(d, 'supervisor', H.ha); assert.equal(lr.status, 200); const {url} = await lr.json(); const u = new URL(url);
    const prev = (await q(`select scope, value from visitas.assignments where user_id = $1`, [S.users.supervisor.id])).rows;
    await asUser(S.db.url, S.users.admin.id, 'select visitas_api.admin_set_assignments($1, $2::jsonb)', [S.users.supervisor.id, '[]']);
    try {
      assert.equal((await get(d, 'supervisor', H.ha)).status, 404, 'lectura con token: negada de inmediato');
      assert.equal((await link(d, 'supervisor', H.ha)).status, 404, 'enlace nuevo: negado');
      assert.equal((await d.fetch(u.pathname + u.search)).status, 200, 'riesgo residual documentado: el enlace emitido antes vale hasta exp');
      const exp = Math.floor(Date.now() / 1000) - 1, sig = crypto.createHmac('sha256', fileSecret).update(`${H.ha}:${exp}:${S.users.supervisor.id}`).digest('hex');
      assert.equal((await d.fetch(`/v1/files/${H.ha}?exp=${exp}&uid=${S.users.supervisor.id}&sig=${sig}`)).status, 403, 'vencido: negado');
    } finally {
      await asUser(S.db.url, S.users.admin.id, 'select visitas_api.admin_set_assignments($1, $2::jsonb)', [S.users.supervisor.id, JSON.stringify(prev)]);
    }
    assert.equal((await get(d, 'supervisor', H.ha)).status, 200, 'restituida la asignación, vuelve el acceso');
  });

  test('16: el administrador lee todo, asocia cualquier imagen registrada y concilia (la conciliación acredita la posesión)', async () => {
    const d = direct({ACCEPT_DOCUMENTS: ''});
    assert.equal((await get(d, 'admin', H.ha)).status, 200);
    assert.equal((await push(d, 'admin', [photo(H.ha, '993')]))[0].status, 'ok', 'administrador: sin exigencia de posesión');
    // Reserva pendiente de A con el objeto ya en R2 → la conciliación lo registra y acredita a A.
    const p = jpeg(), hp = sha(p);
    await asUser(S.db.url, S.users.tecnicoA.id, 'select visitas_api.reserve_upload($1, $2, $3)', [hp, p.length, 'image/jpeg']);
    store.set(`originales/${hp.slice(0, 2)}/${hp}`, {bytes: p, type: 'image/jpeg'});
    await q(`update visitas.quota_reservations set expires_at = now() - interval '1 second' where sha256 = $1`, [hp]);   // estancada
    const rc = await (await d.fetch('/v1/admin/reconcile?limit=5', {token: jwt('admin'), method: 'POST'})).json();
    assert.ok(rc.items.some(i => i.sha256 === hp && i.result === 'registered'), JSON.stringify(rc));
    assert.deepEqual(await grants(hp, 'tecnicoA'), ['conciliacion']);
    assert.equal((await push(d, 'tecnicoA', [photo(hp, '993')]))[0].status, 'ok');
    assert.ok(!d.r2.calls.includes('delete'), 'la conciliación nunca borra objetos');
  });

  test('regresiones: fotos de 1, 3 y 5 MB; reenvío idempotente; otro dispositivo; pull; conflicto; cuota sin duplicar bytes', async () => {
    const d = direct({ACCEPT_DOCUMENTS: ''});
    for (const mb of [1, 3, 5]) {
      const b = jpeg(mb * 1_000_000 - 6), h = sha(b);
      const r = await put(d, 'tecnicoA', b); assert.equal(r.status, 201, mb + ' MB');
      const rec = photo(h, '993'); assert.equal((await push(d, 'tecnicoA', [rec]))[0].status, 'ok');
      const before0 = (await q(`select coalesce(sum(size), 0)::bigint as s from visitas.blobs`)).rows[0].s;
      const again = await put(d, 'tecnicoA', b);
      assert.equal(again.status, 200, 'reenvío idempotente (1.5.5: el poseedor se confirma sin releer los bytes)');
      assert.deepEqual((({existed, verified, held}) => ({existed, verified, held}))(await again.json()), {existed: true, verified: false, held: true});
      assert.equal((await q(`select coalesce(sum(size), 0)::bigint as s from visitas.blobs`)).rows[0].s, before0, 'sin bytes duplicados');
      const g = await get(d, 'tecnicoA', h); assert.equal(sha(Buffer.from(await g.arrayBuffer())), h, 'otro dispositivo (token nuevo): mismo SHA-256');
      assert.equal((await head(d, 'tecnicoA', h)).status, 200, 'el autor no vuelve a subir');
    }
    // Registro creado sin conexión y enviado después (mismo protocolo: original primero, metadatos después).
    const off = jpeg(), ho = sha(off), rec = photo(ho, '993', {createdOffline: true});
    assert.equal((await put(d, 'tecnicoA', off)).status, 201); assert.equal((await push(d, 'tecnicoA', [rec]))[0].status, 'ok');
    const pulled = await (await d.fetch('/v1/changes?since=0&limit=500', {token: jwt('supervisor')})).json();
    assert.ok(pulled.changes.some(c => c.id === rec.id && c.data.sha256 === ho), 'sincronización bidireccional: el supervisor lo recibe');
    const stale = await push(d, 'tecnicoA', [{...rec, rev: 2, baseRev: 0, data: {...rec.data, caption: 'versión vieja', rev: 2}}]);
    assert.equal(stale[0].status, 'conflict', 'conflicto de revisión preservado');
  });

  test('paridad: visitas.file_ref_visible coincide con la subconsulta evaluada bajo la RLS de records para todos los usuarios y archivos', async () => {
    const shas = (await q(`select distinct sha256 from visitas.blobs`)).rows.map(r => r.sha256);
    assert.ok(shas.length >= 10, 'datos suficientes');
    let visibles = 0;
    for (const who of ['tecnicoA', 'tecnicoB', 'supervisor', 'admin']) {
      const fast = (await asUser(S.db.url, S.users[who].id, `select s, visitas.file_ref_visible(s) as v from unnest($1::text[]) s order by s`, [shas])).rows;
      const rls = (await asUser(S.db.url, S.users[who].id, `select s, (exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = s and visitas.holds_blob(s, r.owner_id))
        or exists (select 1 from visitas.records r where r.store = 'documents' and r.data ->> 'copySha256' = s and visitas.holds_blob(s, r.owner_id))) as v from unnest($1::text[]) s order by s`, [shas])).rows;
      assert.deepEqual(fast, rls, who); visibles += fast.filter(r => r.v).length;
    }
    assert.ok(visibles > 0, 'la paridad incluye casos visibles');
    const plan = (await asUser(S.db.url, S.users.tecnicoB.id, `explain select 1 from visitas.blobs where sha256 = $1`, [shas[0]])).rows.map(r => r['QUERY PLAN']).join('\n');
    assert.match(plan, /Index/, 'la lectura de un blob usa índice');
  });

  test('workerd real (Miniflare): A carga; B recibe 404 en HEAD, sube los bytes, se acredita sin segunda escritura y asocia', async () => {
    const login = async u => (await (await fetch(S.workerUrl + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[u].email, password: S.users[u].password})})).json()).token;
    const [A, B] = [await login('tecnicoA'), await login('tecnicoB')], b = jpeg(), h = sha(b);
    const call = (t, p, o = {}) => fetch(S.workerUrl + p, {...o, headers: {Authorization: 'Bearer ' + t, ...(o.headers || {})}});
    assert.equal((await call(A, '/v1/blobs/' + h, {method: 'PUT', body: b, headers: {'Content-Type': 'image/jpeg'}})).status, 201);
    const k0 = (await S.r2Keys()).length;
    assert.equal((await call(B, '/v1/blobs/' + h, {method: 'HEAD'})).status, 404);
    const rec = photo(h, '10');
    const r1 = await (await call(B, '/v1/changes', {method: 'POST', body: JSON.stringify({changes: [rec]}), headers: {'Content-Type': 'application/json'}})).json();
    assert.equal(r1.results[0].status, 'forbidden');
    const pb = await call(B, '/v1/blobs/' + h, {method: 'PUT', body: b, headers: {'Content-Type': 'image/jpeg'}}); assert.equal(pb.status, 201); assert.equal((await pb.json()).existed, true);
    assert.equal((await S.r2Keys()).length, k0, 'sin segunda escritura');
    assert.equal((await call(B, '/v1/blobs/' + h, {method: 'HEAD'})).status, 200);
    const r2 = await (await call(B, '/v1/changes', {method: 'POST', body: JSON.stringify({changes: [rec]}), headers: {'Content-Type': 'application/json'}})).json();
    assert.equal(r2.results[0].status, 'ok');
  });
});
