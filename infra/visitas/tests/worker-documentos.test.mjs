// 1.5.2 · Fallo B: validación estructural de PDF en el Worker ANTES de reservar cuota o escribir en R2.
// - validatePdf sobre PDF reales sintéticos (tests/fixtures/pdf, generados con tools/generar-fixtures-pdf.mjs y comprobados
//   con qpdf --check) y sobre casos negativos construidos a partir de ellos.
// - Worker importado en Node (R2 espía: se cuentan las escrituras) y Worker real en workerd (Miniflare: DecompressionStream
//   para referencias cruzadas comprimidas), sobre PostgreSQL con la propuesta documental aplicada. Datos SINTÉTICOS.
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startStack} from '../dev/stack.mjs';
import {PG_VERSION} from '../dev/pg.mjs';
import worker, {maxBytesFor} from '../worker/src/index.js';
import {validatePdf, PDF_LIMITS} from '../worker/src/pdf.js';
import {r2Receive} from '../dev/r2-fiel.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), FIX = path.join(here, 'fixtures/pdf');
const APPLY = fs.readFileSync(path.join(here, '../supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const fixture = n => fs.readFileSync(path.join(FIX, n));
const FIXTURES = {   // nombre → [versión, tipo de referencias, incremental]
  'digital.pdf': ['1.4', 'tabla', false], 'escaneado.pdf': ['1.4', 'tabla', false], 'multipagina.pdf': ['1.4', 'tabla', false],
  'xref-comprimida.pdf': ['1.5', 'flujo', false], 'linealizada.pdf': ['1.4', 'tabla', true], 'incremental.pdf': ['1.4', 'tabla', true],
  'incremental-comprimida.pdf': ['1.5', 'flujo', true]};
const minimal = (trailer, start) => {   // PDF mínimo con offsets exactos (para variaciones controladas)
  const head = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n';
  return Buffer.from(head + `xref\n0 2\n0000000000 65535 f \n0000000009 00000 n \ntrailer\n<< /Size 2 ${trailer} >>\nstartxref\n${start ?? head.length}\n%%EOF\n`);
};
/* PDF válido y ÚNICO (para cargas que no deben coincidir con otra ya registrada). */
const uniquePdf = () => {
  const o1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', o2 = '2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n';
  const o3 = `3 0 obj\n(${crypto.randomBytes(16).toString('hex')})\nendobj\n`, head = '%PDF-1.4\n';
  const offs = [head.length, head.length + o1.length, head.length + o1.length + o2.length], body = head + o1 + o2 + o3;
  const xref = `xref\n0 4\n0000000000 65535 f \n${offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`;
  return Buffer.from(body + xref + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
};
const HEAD_LEN = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n'.length;
/* Inválidos: cada uno debe rechazarse con su motivo. */
const invalid = () => {
  const dig = fixture('digital.pdf'), cmp = fixture('xref-comprimida.pdf');
  return {
    'vacío': Buffer.alloc(0),
    'solo «%PDF-»': Buffer.from('%PDF-'),
    'solo cabecera y relleno': Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(500, 0x20)]),
    'truncado al 10 %': dig.subarray(0, Math.floor(dig.length * 0.1)),
    'truncado al 50 %': dig.subarray(0, Math.floor(dig.length * 0.5)),
    'truncado al 95 %': dig.subarray(0, Math.floor(dig.length * 0.95)),
    'sin los últimos 6 bytes («%%EOF»)': dig.subarray(0, dig.length - 6),
    'comprimido truncado': cmp.subarray(0, Math.floor(cmp.length * 0.8)),
    'estructura aparente (startxref falso)': Buffer.from('%PDF-1.4\n' + 'x'.repeat(200) + '\nstartxref\n9\n%%EOF\n'),
    'startxref fuera del archivo': minimal('/Root 1 0 R', 999999),
    'referencias con offsets falsos': Buffer.from(minimal('/Root 1 0 R').toString().replace('0000000009 00000 n', '0000000020 00000 n')),
    'sin /Root': minimal(''),
    '/Root no es catálogo': Buffer.from(minimal('/Root 1 0 R').toString().replace('/Catalog', '/Outline')),
    '/Prev circular': minimal(`/Root 1 0 R /Prev ${HEAD_LEN}`),
    'contenido tras %%EOF': Buffer.concat([dig, Buffer.from('<script>alert(1)</script>')]),
    'flujo de referencias alterado': (() => { const b = Buffer.from(cmp); const i = b.indexOf('stream', b.indexOf('/XRef')) + 8; b[i] ^= 0xff; b[i + 1] ^= 0xff; return b; })(),
    'JPEG con extensión PDF': Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(400)]),
    'versión no admitida': Buffer.from(dig.toString('latin1').replace('%PDF-1.4', '%PDF-9.9'), 'latin1'),
  };
};

describe('validatePdf (estructura acotada, sin dependencias)', () => {
  for (const [name, [version, xref, incremental]] of Object.entries(FIXTURES)) test(`válido: ${name}`, async () => {
    const r = await validatePdf(new Uint8Array(fixture(name)));
    assert.equal(r.ok, true, r.reason); assert.equal(r.version, version); assert.equal(r.xref, xref); assert.equal(r.incremental, incremental);
    assert.ok(r.checked >= 2 && r.objects >= 1);
  });
  test('linealizada: se reconoce y se valida por la sección final', async () => assert.equal((await validatePdf(new Uint8Array(fixture('linealizada.pdf')))).linearized, true));
  test('PDF mínimo correcto (tabla clásica de un objeto)', async () => assert.equal((await validatePdf(new Uint8Array(minimal('/Root 1 0 R')))).ok, true));
  for (const [name, bytes] of Object.entries(invalid())) test(`inválido: ${name}`, async () => {
    const r = await validatePdf(new Uint8Array(bytes)); assert.equal(r.ok, false, name); assert.ok(r.reason.length > 5);
  });
  test('nunca lanza: entradas arbitrarias devuelven {ok:false}', async () => {
    for (let i = 0; i < 200; i++) {
      const b = Buffer.concat([Buffer.from('%PDF-1.4\n'), crypto.randomBytes(1 + (i * 37) % 3000), Buffer.from(i % 2 ? '\nstartxref\n12\n%%EOF\n' : '')]);
      const r = await validatePdf(new Uint8Array(b)); assert.equal(r.ok, false);
    }
    assert.equal((await validatePdf(undefined)).ok, false);
  });
  test('límites declarados (documentados en DOCUMENTOS_WORK.md)', () => {
    assert.deepEqual(Object.keys(PDF_LIMITS).sort(), ['dict', 'entries', 'inflate', 'minBytes', 'sample', 'sections', 'tail'].sort());
    assert.ok(PDF_LIMITS.inflate <= 4 * 1024 * 1024 && PDF_LIMITS.sections <= 32);
  });
  test('tope por tipo: PDF 2,5 MiB por defecto, configurable hasta 25 MiB; fotos sin cambios', () => {
    assert.equal(maxBytesFor({}, 'application/pdf'), 2621440);
    assert.equal(maxBytesFor({MAX_DOCUMENT_BYTES: '99999999'}, 'application/pdf'), 26214400);
    assert.equal(maxBytesFor({MAX_DOCUMENT_BYTES: '1000000'}, 'application/pdf'), 1000000);
    assert.equal(maxBytesFor({MAX_PHOTO_BYTES: '1000000'}, 'image/jpeg'), 1000000);
    assert.equal(maxBytesFor({}, 'image/jpeg'), 26214400);
  });
});

describe(`Worker con documentos (PostgreSQL ${PG_VERSION} + propuesta aplicada)`, () => {
  let S;
  const v = Number(PG_VERSION) % 10;
  const q = (sql, args) => S.db.db.query(sql, args);
  const store = new Map();
  const spy = () => { const calls = []; return {calls,
    put: async (k, val, o) => { calls.push('put'); const {bytes, obj} = await r2Receive(k, val, o); store.set(k, {bytes: Buffer.from(bytes), type: o?.httpMetadata?.contentType}); return obj; },
    get: async k => { calls.push('get'); const o = store.get(k); return o ? {body: new Blob([o.bytes]).stream(), size: o.bytes.length, httpMetadata: {contentType: o.type}} : null; },
    head: async () => { calls.push('head'); return null; }, list: async () => { calls.push('list'); return {objects: []}; }, delete: async () => { calls.push('delete'); }}; };
  const direct = (extra = {}) => { const r2 = spy(), env = {ENVIRONMENT: 'desarrollo', SUPABASE_URL: S.api.url, SUPABASE_PUBLISHABLE_KEY: S.api.anonKey, ...(S.api.jwtSecret ? {SUPABASE_JWT_SECRET: S.api.jwtSecret} : {}),
    BLOB_SIGNING_SECRET: S.db.blobSecret, FILE_URL_SECRET: crypto.randomBytes(32).toString('hex'), PHOTOS: r2, MAX_PHOTO_BYTES: '1000000', SESSION_CHECK_TTL: '0', ACCEPT_DOCUMENTS: '1', ...extra};
    return {r2, env, fetch: (p, {token, method = 'GET', body, headers = {}} = {}) => worker.fetch(new Request('https://worker.test' + p, {method, headers: {...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers}, body}), env)}; };
  const jwtFor = who => S.api.sign({sub: S.users[who].id, email: S.users[who].email, role: 'authenticated', aud: 'authenticated', iss: S.api.url + '/auth/v1', session_id: crypto.randomUUID(), exp: Math.floor(Date.now() / 1000) + 600, iat: Math.floor(Date.now() / 1000)});
  const put = (d, token, body, type = 'application/pdf', h = sha(body)) => d.fetch('/v1/blobs/' + h, {token, method: 'PUT', body, headers: {'Content-Type': type}});
  const counts = async () => (await q(`select (select count(*) from visitas.quota_reservations)::int as rsv, (select coalesce(sum(used), 0) from visitas.ops_usage)::int as ops, (select count(*) from visitas.blobs)::int as blobs`)).rows[0];
  const fresh = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(3000), Buffer.from([0xff, 0xd9])]);

  before(async () => {
    S = await startStack({pgPort: 54400 + v, apiPort: 54410 + v, workerPort: 4640 + v, bindings: {ACCEPT_DOCUMENTS: '1', MAX_DOCUMENT_BYTES: '2621440'}});
    await q(APPLY);
  });
  after(async () => { await S?.stop(); });

  test('workerd real (Miniflare): PDF comprimido válido se guarda; truncado se rechaza sin tocar R2', async () => {
    const login = async u => (await (await fetch(S.workerUrl + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[u].email, password: S.users[u].password})})).json()).token;
    const t = await login('tecnicoB');   // primera prueba del bloque: R2 de Miniflare vacío
    for (const name of ['xref-comprimida.pdf', 'incremental-comprimida.pdf', 'digital.pdf']) {
      const body = fixture(name), r = await fetch(S.workerUrl + '/v1/blobs/' + sha(body), {method: 'PUT', headers: {Authorization: 'Bearer ' + t, 'Content-Type': 'application/pdf'}, body});
      assert.equal(r.status, 201, name + ' ' + await r.text());
    }
    const bad = fixture('incremental-comprimida.pdf'); const cut = bad.subarray(0, bad.length - 300);
    const rb = await fetch(S.workerUrl + '/v1/blobs/' + sha(cut), {method: 'PUT', headers: {Authorization: 'Bearer ' + t, 'Content-Type': 'application/pdf'}, body: cut});
    assert.equal(rb.status, 422); assert.equal((await rb.json()).code, 'PDF_INVALID');
    const keys = await S.r2Keys(); assert.equal(keys.length, 3); assert.ok(!keys.some(k => k.endsWith(sha(cut))), 'el truncado no está en R2');
    const h = sha(fixture('xref-comprimida.pdf')), g = await fetch(S.workerUrl + '/v1/blobs/' + h, {headers: {Authorization: 'Bearer ' + t}});
    assert.equal(g.status, 200); assert.match(g.headers.get('content-disposition'), /^attachment; filename="documento-[0-9a-f]{12}\.pdf"$/);
  });

  test('1.5.6: cabecera X-Visitas-Aislamiento (workerd real): orden en el aislamiento y primeros usos, sin datos personales', async () => {
    const login = async u => (await (await fetch(S.workerUrl + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[u].email, password: S.users[u].password})})).json()).token;
    const t = await login('tecnicoB'), RE = /^id=([0-9a-f]{8});n=(\d+);pdf=(\d+);jwks=(\d+);claves=(\d+);sesiones=(\d+)$/;
    const iso = async (p, init = {}) => { const r = await fetch(S.workerUrl + p, {...init, headers: {Authorization: 'Bearer ' + t, ...(init.headers || {})}}); await r.arrayBuffer(); return [r.status, r.headers.get('x-visitas-aislamiento')]; };
    const parse = h => { const m = RE.exec(h || ''); assert.ok(m, 'formato: ' + h); return {id: m[1], n: +m[2], pdf: +m[3], jwks: +m[4], claves: +m[5], sesiones: +m[6]}; };
    const [s1, h1] = await iso('/v1/quota'), [s2, h2] = await iso('/v1/quota'); assert.deepEqual([s1, s2], [200, 200]);
    const a = parse(h1), b = parse(h2);
    assert.equal(b.id, a.id, 'mismo aislamiento en Miniflare'); assert.equal(b.n, a.n + 1, 'n cuenta las solicitudes /v1 del aislamiento');
    assert.equal(b.sesiones, a.sesiones + 1, 'SESSION_CHECK_TTL=0: cada solicitud verifica la sesión'); assert.equal(b.pdf, a.pdf);
    const body = uniquePdf(), [s3, h3] = await iso('/v1/blobs/' + sha(body), {method: 'PUT', headers: {'Content-Type': 'application/pdf'}, body});
    assert.equal(s3, 201); const c = parse(h3); assert.deepEqual([c.n, c.pdf], [b.n + 1, b.pdf + 1], 'una validación de PDF');
    const [s4, h4] = await iso('/v1/quota', {headers: {Authorization: 'Bearer x'}}); assert.equal(s4, 401); assert.equal(parse(h4).n, c.n + 1, 'también en errores');
    for (const h of [h1, h2, h3, h4]) for (const u of Object.values(S.users)) assert.ok(!h.includes(u.id) && !h.includes(u.email), 'sin identificadores de usuario');
    assert.equal((await fetch(S.workerUrl + '/health')).headers.get('x-visitas-aislamiento'), null, 'solo en /v1');
  });

  test('ACCEPT_DOCUMENTS desactivado: PDF válido → 415 sin reservar ni escribir; las fotos siguen igual', async () => {
    const d = direct({ACCEPT_DOCUMENTS: ''}), t = jwtFor('tecnicoA'), before0 = await counts();
    const r = await put(d, t, fixture('digital.pdf')); assert.equal(r.status, 415);
    assert.match((await r.json()).error || '', /PDF no están habilitados/);
    assert.deepEqual(d.r2.calls, []); assert.deepEqual(await counts(), before0);
    assert.equal((await put(d, t, fresh(), 'image/jpeg')).status, 201, 'foto válida');
  });

  test('PDF válidos (digital, escaneado, multipágina, xref clásica y comprimida, incremental, linealizado) → 201 y una escritura cada uno', async () => {
    const d = direct(), t = jwtFor('tecnicoA'); let written = 0;
    for (const name of Object.keys(FIXTURES)) {
      const b = fixture(name), r = await put(d, t, b); assert.equal(r.status, 201, name + ' ' + await r.clone().text());
      const j = await r.json(); assert.equal(j.size, b.length); if (!j.existed) written++;
    }
    assert.ok(written >= 4); assert.equal(d.r2.calls.filter(c => c === 'put').length, written, 'una escritura por archivo nuevo; los ya existentes no se reescriben');
    const g = (await q(`select g.source, count(*)::int as n from visitas.blob_grants g join visitas.blobs b using (sha256) where g.user_id = $1 and b.content_type = 'application/pdf' group by 1 order by 1`, [S.users.tecnicoA.id])).rows;
    assert.equal(g.reduce((s, r) => s + r.n, 0), Object.keys(FIXTURES).length, 'cada archivo cargado queda registrado como poseído por quien lo cargó');
    assert.deepEqual(g.find(r => r.source === 'carga')?.n, written);
  });

  test('PDF inválidos → 422 PDF_INVALID ANTES de reservar cuota, contar operaciones o escribir en R2', async () => {
    const d = direct(), t = jwtFor('tecnicoA'), before0 = await counts();
    for (const [name, b] of Object.entries(invalid())) {
      if (!b.length) continue;   // vacío: 400 (abajo)
      const r = await put(d, t, b), body = await r.json();
      if (name === 'JPEG con extensión PDF') { assert.equal(r.status, 415, name); continue; }   // ni siquiera la firma %PDF-
      assert.equal(r.status, 422, name + ' → ' + JSON.stringify(body)); assert.equal(body.code, 'PDF_INVALID', name);
    }
    assert.equal((await put(d, t, Buffer.alloc(0))).status, 400, 'vacío');
    assert.deepEqual(d.r2.calls, [], 'R2 intacto'); assert.deepEqual(await counts(), before0, 'sin reservas, operaciones ni blobs nuevos');
  });

  test('MIME falso y tamaño: PDF declarado como imagen, imagen declarada como PDF, HTML como PDF, PDF sobre el tope', async () => {
    const d = direct({MAX_DOCUMENT_BYTES: '15000'}), t = jwtFor('tecnicoA'), before0 = await counts();
    assert.equal((await put(d, t, fixture('escaneado.pdf'), 'image/jpeg')).status, 415, 'PDF como JPEG');
    assert.equal((await put(d, t, fresh(), 'application/pdf')).status, 415, 'JPEG como PDF');
    assert.equal((await put(d, t, Buffer.from('<html><body>%PDF-1.4</body></html>'), 'application/pdf')).status, 415, 'HTML como PDF');
    assert.equal((await put(d, t, fixture('digital.pdf'), 'text/html')).status, 415, 'tipo no admitido');
    const over = await put(d, t, fixture('digital.pdf')); assert.equal(over.status, 413); assert.match((await over.json()).error, /El documento supera/);
    assert.equal((await put(d, t, uniquePdf())).status, 201, 'bajo el tope configurado');
    assert.deepEqual(d.r2.calls, ['put']); const after0 = await counts(); assert.equal(after0.blobs - before0.blobs, 1, 'solo el válido se registra'); assert.equal(after0.rsv, before0.rsv, 'la reserva se consume al registrar');
  });

  test('SHA-256 conocido no basta: sin el contenido completo no hay posesión; con él, se registra como duplicado', async () => {
    const d = direct(), A = jwtFor('tecnicoA'), B = jwtFor('tecnicoB'), b = fixture('multipagina.pdf'), h = sha(b);
    const grants = async () => (await q(`select source from visitas.blob_grants where sha256 = $1 and user_id = $2`, [h, S.users.tecnicoB.id])).rows.map(r => r.source);
    assert.ok([200, 201].includes((await put(d, A, b)).status), 'A lo carga (o ya lo poseía: 1.5.5 confirma sin releer)');
    assert.equal((await put(d, B, b.subarray(0, 4000), 'application/pdf', h)).status, 422, 'contenido parcial con el SHA ajeno');
    assert.equal((await put(d, B, Buffer.from('%PDF-1.4 falso'), 'application/pdf', h)).status, 422);
    assert.deepEqual(await grants(), [], 'nada registrado para B');
    const g = await d.fetch('/v1/blobs/' + h, {token: B}); assert.equal(g.status, 404, 'B no lee el archivo de A');
    const r = await put(d, B, b); assert.equal(r.status, 201); assert.equal((await r.json()).existed, true);
    assert.deepEqual(await grants(), ['duplicado'], 'B demostró tener el archivo completo');
    assert.ok(d.r2.calls.filter(c => c === 'put').length <= 1, 'deduplicado: a lo sumo una escritura (ninguna si ya existía)');
  });

  test('1.5.3: con documentos desactivados, la deduplicación de FOTOS también acredita la posesión (no depende de ACCEPT_DOCUMENTS)', async () => {
    const on = direct(), off = direct({ACCEPT_DOCUMENTS: ''}), body = fresh(), h = sha(body);
    assert.equal((await put(on, jwtFor('tecnicoA'), body, 'image/jpeg')).status, 201);
    const r = await put(off, jwtFor('tecnicoB'), body, 'image/jpeg'); assert.equal(r.status, 201); assert.equal((await r.json()).existed, true);
    assert.deepEqual(off.r2.calls, [], 'sin escritura en R2');
    assert.deepEqual((await q(`select source from visitas.blob_grants where sha256 = $1 and user_id = $2`, [h, S.users.tecnicoB.id])).rows.map(x => x.source), ['duplicado']);
  });

  test('servicio privado: PDF como descarga (attachment) con CSP sandbox; fotos con CSP y sin descarga forzada', async () => {
    const d = direct(), t = jwtFor('tecnicoA'), b = fixture('incremental.pdf'), h = sha(b);
    assert.ok([200, 201].includes((await put(d, t, b)).status));
    const g = await d.fetch('/v1/blobs/' + h, {token: t}); assert.equal(g.status, 200);
    assert.equal(g.headers.get('content-type'), 'application/pdf');
    assert.equal(g.headers.get('content-disposition'), `attachment; filename="documento-${h.slice(0, 12)}.pdf"`);
    assert.equal(g.headers.get('content-security-policy'), "default-src 'none'; sandbox");
    assert.equal(g.headers.get('x-content-type-options'), 'nosniff'); assert.match(g.headers.get('cache-control'), /no-store/);
    assert.equal(sha(Buffer.from(await g.arrayBuffer())), h);
    const ph = fresh(); assert.equal((await put(d, t, ph, 'image/jpeg')).status, 201);
    const gp = await d.fetch('/v1/blobs/' + sha(ph), {token: t}); assert.equal(gp.headers.get('content-disposition'), null); assert.equal(gp.headers.get('content-security-policy'), "default-src 'none'; sandbox");
  });

  test('fotos válidas e inválidas sin regresión con documentos activados', async () => {
    const d = direct(), t = jwtFor('tecnicoA');
    assert.equal((await put(d, t, fresh(), 'image/jpeg')).status, 201);
    assert.equal((await put(d, t, Buffer.from('<html>no</html>'), 'image/jpeg')).status, 415);
    const r = await put(d, t, Buffer.from('%PDF-1.4\n'), 'image/png'); assert.equal(r.status, 415); assert.match((await r.json()).error, /imagen del tipo declarado/);
  });

});
