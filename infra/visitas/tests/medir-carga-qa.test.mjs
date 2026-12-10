// 1.5.4 · Herramienta de medición real en QA (tools/medir-carga-qa.mjs): guarda de host, resumen del tail y modo «cargar»
// de punta a punta contra el Worker local (workerd + simulador R2 + PostgreSQL con r3). Datos SINTÉTICOS.
import {test, describe, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startStack} from '../dev/stack.mjs';
import {PG_VERSION} from '../dev/pg.mjs';
import {hostQa, parseConcatenated, summarize, pct} from '../tools/medir-carga-qa.mjs';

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
});

describe(`medir-carga-qa cargar contra el Worker local (PostgreSQL ${PG_VERSION})`, () => {
  let S, tok = {}, dir;
  const login = async who => (await (await fetch(S.workerUrl + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: S.users[who].email, password: S.users[who].password})})).json()).token;
  before(async () => {
    S = await startStack({pgPort: 54520 + v, apiPort: 54530 + v, workerPort: 4710 + v, maxPhotoBytes: 12000000});
    await S.db.db.query(APPLY);
    for (const who of ['tecnicoA', 'tecnicoB']) tok[who] = await login(who);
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
    for (const row of rows) assert.equal(row.status, 201, JSON.stringify(row));
    assert.deepEqual([...new Set(rows.filter(x => x.fase === 'nuevo').map(x => x.carga))], ['flujo']);
    assert.deepEqual([...new Set(rows.filter(x => x.fase !== 'nuevo').map(x => x.carga))], ['flujo-existente']);
    assert.equal((await S.r2Keys()).length, 9, '8 + el corregido: un objeto por archivo: reintento y duplicado no escriben de nuevo');
    const g = (await S.db.db.query(`select source, count(*)::int as n from visitas.blob_grants group by source order by source`)).rows;
    assert.deepEqual(g, [{source: 'carga', n: 9}, {source: 'duplicado', n: 8}]);
  });
});
