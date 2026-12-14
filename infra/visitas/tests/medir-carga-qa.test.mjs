// 1.5.4 · Herramienta de medición real en QA (tools/medir-carga-qa.mjs): guarda de host, resumen del tail y modo «cargar»
// de punta a punta contra el Worker local (workerd + simulador R2 + PostgreSQL con r3). Datos SINTÉTICOS.
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startStack} from '../dev/stack.mjs';
import {PG_VERSION} from '../dev/pg.mjs';
import {hostQa, parseConcatenated, summarize, pct, synth, loadFiles, pdfVariant, parseAislamiento, clasificarArranque} from '../tools/medir-carga-qa.mjs';
import {validatePdf} from '../worker/src/pdf.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const TOOL = path.join(here, '../tools/medir-carga-qa.mjs');
const APPLY = fs.readFileSync(path.join(here, '../supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8');
const v = Number(PG_VERSION) % 10;
const run = (args, env) => new Promise(r => execFile(process.execPath, [TOOL, ...args], {env: {PATH: process.env.PATH, ...env}, cwd: os.tmpdir()}, (err, stdout, stderr) => r({code: err ? err.code : 0, stdout, stderr})));

describe('medir-carga-qa: guardas y resumen', () => {
  test('solo acepta hosts QA (o locales) y https', () => {
    assert.equal(hostQa('https://casur-visitas-14-qa.ejemplo.workers.dev/x'), 'https://casur-visitas-14-qa.ejemplo.workers.dev');
    assert.throws(() => hostQa('https://casur-visitas.ejemplo.workers.dev'), /solo sube archivos sintéticos/);
    assert.throws(() => hostQa('https://casur-visitas-prod.ejemplo.workers.dev'), /Host rechazado/);
    assert.throws(() => hostQa('http://casur-visitas-14-qa.ejemplo.workers.dev'), /https/);
    assert.throws(() => hostQa('no es url'), /inválida/);
  });

  test('lee objetos JSON concatenados con formato y agrupa por caso; veredicto por máximo, P99 y exceededCpu', () => {
    const ev = (m, cpu, outcome = 'ok', method = 'PUT') => ({outcome, cpuTime: cpu, wallTime: cpu * 9, eventTimestamp: 1,
      event: {request: {method, url: `https://w-qa.x.dev/v1/blobs/${'a'.repeat(64)}?m=${m}`}, response: {status: outcome === 'ok' ? 201 : 500}}});
    const evs = [...Array.from({length: 30}, (_, i) => ev(`jpg-1M-nuevo-r${i + 1}`, 4 + (i % 3))),
      ev('jpg-5M-nuevo-r1', 9), ev('jpg-5M-nuevo-r2', 12), ev('jpg-5M-nuevo-r3', 3, 'exceededCpu'), ev('x', 1, 'ok', 'HEAD')];
    const text = 'línea de wrangler que no es JSON\n' + evs.map((e, i) => JSON.stringify(e, null, i % 2 ? 2 : 0)).join('\n') + '\n{"roto": "}"';
    const parsed = parseConcatenated(text);
    assert.equal(parsed.length, evs.length, 'ignora texto ajeno y objetos incompletos; respeta llaves dentro de cadenas');
    const rows = summarize(parsed), by = Object.fromEntries(rows.map(r => [r.grupo, r]));
    const a = by['PUT /v1/blobs/:sha [jpg-1M-nuevo]'], b = by['PUT /v1/blobs/:sha [jpg-5M-nuevo]'];
    assert.deepEqual([a.n, a.cpuP50, a.cpuMax, a.exceededCpu], [30, 5, 6, 0]);
    assert.equal(a.veredicto, 'CUMPLE (P99 no estimable, n<100)');
    assert.deepEqual([b.n, b.cpuMax, b.exceededCpu, b.noOk], [3, 12, 1, 1]);
    assert.equal(b.veredicto, 'NO CUMPLE');
    assert.equal(by['HEAD /v1/blobs/:sha [x]'].veredicto, undefined, 'solo se dictamina sobre PUT');
    assert.equal(pct([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50), 5); assert.equal(pct([], 50), null);
  });
  test('PDF sintéticos de tamaño exacto que pasan la validación 1.5.2 (comprobación controlada de documentos)', async () => {
    for (const size of [150000, 300000, 500000, 1000000, 2621440 - 100]) {
      const a = synth('application/pdf', size, 'pdf-qa', 1), b = synth('application/pdf', size, 'pdf-qa', 1);
      assert.equal(a.length, size); assert.ok(a.equals(b), 'reproducible con semilla');
      const v = await validatePdf(new Uint8Array(a)); assert.equal(v.ok, true, `${size}: ${v.reason || ''}`);
    }
  });
});

describe(`medir-carga-qa cargar contra el Worker local (PostgreSQL ${PG_VERSION})`, () => {
  let S, tok = {}, dir;
  const login = async who => (await (await fetch(S.workerUrl + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[who].email, password: S.users[who].password})})).json()).token;
  before(async () => {
    S = await startStack({pgPort: 54520 + v, apiPort: 54530 + v, workerPort: 4710 + v, maxPhotoBytes: 12000000, bindings: {ACCEPT_DOCUMENTS: '1'}});
    await S.db.db.query(APPLY);
    for (const who of ['tecnicoA', 'tecnicoB', 'supervisor']) tok[who] = await login(who);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medir-carga-'));
  });
  after(async () => { await S?.stop(); fs.rmSync(dir, {recursive: true, force: true}); });

  test('sin --confirmar no sube nada; con --confirmar registra nuevo / reintento / duplicado por la ruta en flujo, sin escribir tokens', async () => {
    const salida = path.join(dir, 'c.jsonl'), args = ['cargar', `--url=${S.workerUrl}`, '--tamanos=250000,1000000', '--tipos=image/jpeg,image/png', '--reps=2', '--pausa=0', `--salida=${salida}`];
    const env = {VISITAS_TECNICO_TOKEN: tok.tecnicoA, VISITAS_TECNICO2_TOKEN: tok.tecnicoB};
    const plan = await run(args, env);
    assert.equal(plan.code, 0, plan.stderr); assert.match(plan.stdout, /8 archivos nuevos/); assert.equal(fs.existsSync(salida), false);
    assert.equal((await S.r2Keys()).length, 0);
    assert.equal((await run(args, {VISITAS_TECNICO2_TOKEN: tok.tecnicoB})).code, 1, 'sin token del técnico 1 no corre');
    const r = await run([...args, '--probar-alterado', '--confirmar'], env);
    assert.match(r.stdout, /OK +verificación SHA-256 en R2: alterado 422/);
    assert.equal(r.code, 0, r.stderr + r.stdout);
    const raw = fs.readFileSync(salida, 'utf8'), rows = raw.trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(rows.slice(0, 2).map(x => [x.fase, x.status, x.carga]), [['alterado', 422, null], ['alterado-corregido', 201, 'flujo']]);
    rows.splice(0, 2);
    assert.equal(rows.length, 24);
    assert.equal(Number((await S.db.db.query(`select count(*) from visitas.quota_reservations`)).rows[0].count), 0, 'la prueba de alterado no deja reservas pendientes');
    assert.ok(!raw.includes(tok.tecnicoA) && !raw.includes(tok.tecnicoB) && !r.stdout.includes(tok.tecnicoA), 'los tokens no se escriben');
    for (const row of rows) assert.equal(row.status, row.fase === 'reintento' ? 200 : 201, JSON.stringify(row));
    assert.deepEqual([...new Set(rows.filter(x => x.fase === 'nuevo').map(x => x.carga))], ['flujo']);
    assert.deepEqual([...new Set(rows.filter(x => x.fase === 'reintento').map(x => x.carga))], ['poseido'], '1.5.5: el poseedor se confirma sin releer');
    assert.deepEqual([...new Set(rows.filter(x => x.fase === 'duplicado').map(x => x.carga))], ['flujo-existente']);
    assert.equal((await S.r2Keys()).length, 9, '8 + el corregido: un objeto por archivo: reintento y duplicado no escriben de nuevo');
    const g = (await S.db.db.query(`select source, count(*)::int as n from visitas.blob_grants group by source order by source`)).rows;
    assert.deepEqual(g, [{source: 'carga', n: 9}, {source: 'duplicado', n: 8}]);
    assert.ok(rows.every(x => /^[0-9a-f]{64}$/.test(x.sha)), '1.5.5: cada fila guarda el SHA-256');
    assert.ok(rows.every(x => parseAislamiento(x.aislamiento)), '1.5.6: cada fila guarda X-Visitas-Aislamiento');
  });

  test('reutilizar: mide HEAD, confirmación del poseedor y deduplicación sobre originales ya registrados, sin crear objetos nuevos', async () => {
    const lista = path.join(dir, 'c.jsonl'), salida = path.join(dir, 'r.jsonl'), keys0 = (await S.r2Keys()).length;
    const args = ['reutilizar', `--url=${S.workerUrl}`, `--lista=${lista}`, '--pausa=0', `--salida=${salida}`];
    // Técnico 2 = supervisor: puede leer los originales del técnico A pero aún no los posee → deduplicación verificada.
    const env = {VISITAS_TECNICO_TOKEN: tok.tecnicoA, VISITAS_TECNICO2_TOKEN: tok.supervisor};
    const plan = await run(args, env); assert.equal(plan.code, 0, plan.stderr); assert.match(plan.stdout, /8 originales ya registrados/);
    assert.equal(fs.existsSync(salida), false, 'sin --confirmar no envía nada');
    const r = await run([...args, '--confirmar'], env); assert.equal(r.code, 0, r.stderr + r.stdout);
    const rows = fs.readFileSync(salida, 'utf8').trim().split('\n').map(l => JSON.parse(l)), by = f => rows.filter(x => x.fase === f);
    assert.deepEqual([by('head').length, by('reintento').length, by('duplicado').length], [8, 8, 8]);
    assert.ok(by('head').every(x => x.status === 200), 'reintento real de la PWA: HEAD 200, no sube');
    assert.ok(by('reintento').every(x => x.status === 200 && x.carga === 'poseido'), 'confirmación del poseedor (cuerpo de relleno, no verificado)');
    assert.ok(by('duplicado').every(x => x.status === 201 && x.carga === 'flujo-existente'), 'deduplicación verificada con los bytes reales descargados');
    assert.equal((await S.r2Keys()).length, keys0, 'no se crea ningún objeto');
    // Repetir: el supervisor ya posee los archivos → «duplicado-omitido».
    const again = await run([...args, '--fases=duplicado', '--confirmar'], env); assert.equal(again.code, 0, again.stderr);
    assert.equal(fs.readFileSync(salida, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(x => x.fase === 'duplicado-omitido').length, 8);
    assert.ok(!fs.readFileSync(salida, 'utf8').includes(tok.supervisor), 'los tokens no se escriben');
  });

  test('semilla: bytes reproducibles para reutilizar sin lista; generar escribe archivos y manifiesto sin subir nada', async () => {
    assert.ok(synth('image/png', 5000, 'qa-155', 3).equals(synth('image/png', 5000, 'qa-155', 3)));
    assert.ok(!synth('image/png', 5000, 'qa-155', 3).equals(synth('image/png', 5000, 'qa-155', 4)));
    const salida = path.join(dir, 's.jsonl'), env = {VISITAS_TECNICO_TOKEN: tok.tecnicoA};
    const common = ['--tamanos=300000', '--tipos=image/jpeg', '--reps=2', '--semilla=qa-155', '--pausa=0', `--salida=${salida}`];
    assert.equal((await run(['cargar', `--url=${S.workerUrl}`, ...common, '--confirmar'], env)).code, 0);
    const shas = fs.readFileSync(salida, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(x => x.fase === 'nuevo').map(x => x.sha);
    assert.deepEqual(loadFiles({semilla: 'qa-155', tamanos: [300000], tipos: ['image/jpeg'], reps: 2}).map(f => f.sha), shas, 'la semilla regenera los mismos originales');
    const keys0 = (await S.r2Keys()).length;
    const r = await run(['reutilizar', `--url=${S.workerUrl}`, ...common.filter(a => !a.startsWith('--salida')), '--fases=head,reintento', `--salida=${path.join(dir, 's2.jsonl')}`, '--confirmar'], env);
    assert.equal(r.code, 0, r.stderr); assert.equal((await S.r2Keys()).length, keys0);
    const gen = path.join(dir, 'gen'), g = await run(['generar', '--semilla=qa-155', '--tamanos=300000', '--tipos=image/jpeg', '--reps=2', `--dir=${gen}`], {});
    assert.equal(g.code, 0, g.stderr);
    const man = fs.readFileSync(path.join(gen, 'manifiesto.tsv'), 'utf8').trim().split('\n').map(l => l.split('\t'));
    assert.deepEqual(man.map(m => m[0]), shas, 'generar produce exactamente los mismos archivos');
    for (const [h, , , name] of man) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(gen, name))).digest('hex'), h);
  });

  test('1.5.6 arranque: variantes de PDF válidas y únicas, cabecera por paso y clasificación frío / primer PDF / posterior', async () => {
    const base = fs.readFileSync(path.join(here, 'fixtures/pdf/digital.pdf')), a = pdfVariant(base, 1, 7), b = pdfVariant(base, 2, 7), c = pdfVariant(base, 1, 8);
    assert.equal(new Set([a, b, c].map(x => crypto.createHash('sha256').update(x).digest('hex'))).size, 3, 'cada variante es un original distinto');
    for (const x of [a, b, c]) { assert.ok(x.subarray(0, base.length).equals(base), 'el documento no cambia'); assert.equal((await validatePdf(new Uint8Array(x))).ok, true); }
    const h = n => `id=abcd1234;n=${n};pdf=0;jwks=0;claves=0;sesiones=${n}`;
    assert.deepEqual(clasificarArranque([{paso: 'quota', aislamiento: h(1)}, {paso: 'pdf', aislamiento: h(2).replace('pdf=0', 'pdf=1')}, {paso: 'pdf', aislamiento: h(3).replace('pdf=0', 'pdf=2')},
      {paso: 'pdf', aislamiento: 'id=ffff0000;n=1;pdf=1;jwks=0;claves=0;sesiones=1'}, {paso: 'foto', aislamiento: null}]).map(r => r.clase),
      ['frio', 'primer-pdf', 'posterior', 'otro-aislamiento', 'sin-cabecera']);
    const salida = path.join(dir, 'a.jsonl'), args = ['arranque', `--url=${S.workerUrl}`, '--secuencia=quota,head,foto,pdf,pdf', '--foto-bytes=200000',
      `--pdf=${path.join(here, 'fixtures/pdf/digital.pdf')}`, '--etiqueta=prueba', `--salida=${salida}`];
    const env = {VISITAS_TECNICO_TOKEN: tok.tecnicoA}, keys0 = (await S.r2Keys()).length;
    const plan = await run(args, env); assert.equal(plan.code, 0, plan.stderr); assert.match(plan.stdout, /Objetos nuevos en R2 QA: 3/); assert.equal(fs.existsSync(salida), false);
    assert.equal((await run(['arranque', `--url=${S.workerUrl}`, '--secuencia=quota,borrar'], env)).code, 1, 'pasos desconocidos se rechazan');
    const r = await run([...args, '--confirmar'], env); assert.equal(r.code, 0, r.stderr + r.stdout);
    const raw = fs.readFileSync(salida, 'utf8'), rows = raw.trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(rows.map(x => [x.paso, x.status]), [['quota', 200], ['head', 404], ['foto', 201], ['pdf', 201], ['pdf', 201]]);
    const iso = rows.map(x => parseAislamiento(x.aislamiento));
    assert.ok(iso.every(Boolean) && new Set(iso.map(x => x.id)).size === 1);
    assert.deepEqual(iso.map(x => x.n - iso[0].n), [0, 1, 2, 3, 4]); assert.equal(iso[4].pdf - iso[2].pdf, 2, 'dos validaciones de PDF');
    assert.ok(rows.every(x => x.clase === 'posterior' || x.clase === 'primer-pdf'), 'el aislamiento local ya estaba activo: nada es «frío»');
    assert.equal((await S.r2Keys()).length, keys0 + 3); assert.ok(!raw.includes(tok.tecnicoA) && !r.stdout.includes(tok.tecnicoA), 'los tokens no se escriben');
  });
});
