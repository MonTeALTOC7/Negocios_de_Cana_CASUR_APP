// 1.5.2 · Procedimiento de respaldo y restauración de DOCUMENTOS_WORK.md § 2, ensayado en AISLAMIENTO: base de origen con
// datos sintéticos (registros, foto con original, cuotas) → huella (tools/huella-visitas.sql) → pg_dump de visitas y
// visitas_api → restauración en un PostgreSQL limpio (tools/verificar-respaldo.mjs) → huellas idénticas. Un volcado
// alterado debe detectarse. No sustituye el ensayo de Work con el volcado real de QA.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startPostgres, asUser, PG_VERSION} from '../dev/pg.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const HUELLA = fs.readFileSync(path.join(root, 'tools/huella-visitas.sql'), 'utf8');
let S, dir;
const push = async (who, changes) => (await asUser(S.url, S.ids[who], 'select visitas_api.push($1, $2::jsonb) as r', ['dev-respaldo', JSON.stringify(changes)])).rows[0].r.results;

before(async () => {
  S = await startPostgres({port: 54470 + Number(PG_VERSION) % 10});
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-respaldo-'));
  const f = {store: 'findings', id: 'hallazgo-' + crypto.randomUUID(), rev: 1, baseRev: null, data: {producer: {code: '993', zone: '5-Productores'}, lotKey: '993|01', category: 'plagas'}}; f.data.id = f.id;
  assert.equal((await push('tecnicoA', [f]))[0].status, 'ok');
  const sha = crypto.createHash('sha256').update('foto ' + crypto.randomUUID()).digest('hex'), issued = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', S.blobSecret).update(`${sha}:4096:image/jpeg:${S.ids.tecnicoA}:${issued}`).digest('hex');
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.reserve_upload($1, $2, $3)', [sha, 4096, 'image/jpeg']);
  await asUser(S.url, S.ids.tecnicoA, 'select visitas_api.register_blob($1, $2, $3, $4, $5)', [sha, 4096, 'image/jpeg', issued, sig]);
  const p = {store: 'photos', id: 'foto-' + crypto.randomUUID(), rev: 1, baseRev: null, data: {sha256: sha, producer: {code: '993', zone: '5-Productores'}, lotKey: '993|01'}}; p.data.id = p.id;
  assert.equal((await push('tecnicoA', [p]))[0].status, 'ok');
});
after(async () => { await S?.stop(); if (dir) fs.rmSync(dir, {recursive: true, force: true}); });

const verify = (dump, huella) => spawnSync(process.execPath, [path.join(root, 'tools/verificar-respaldo.mjs'), dump, huella], {encoding: 'utf8', env: {...process.env, PG_VERSION}});

test(`respaldo pg_dump (visitas + visitas_api) restaurado en aislamiento con huella idéntica (PostgreSQL ${PG_VERSION})`, async () => {
  const huella = JSON.parse((await S.db.query(HUELLA)).rows[0].huella);
  assert.equal(huella.records.findings, 1); assert.equal(huella.records.photos, 1); assert.equal(huella.blobs, 1); assert.equal(huella.fotos_sin_blob, 0);
  assert.equal(huella.blob_secret_longitud, 64); assert.ok(!JSON.stringify(huella).includes(S.blobSecret), 'la huella no expone el secreto');
  const dump = path.join(dir, 'visitas.sql'), hfile = path.join(dir, 'huella-qa.json');
  execFileSync(`/usr/lib/postgresql/${PG_VERSION}/bin/pg_dump`, ['--dbname', S.url, '--schema=visitas', '--schema=visitas_api', '--no-owner', '--format=plain', '--file', dump]);
  fs.writeFileSync(hfile, JSON.stringify(huella));
  const r = verify(dump, hfile);
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /Restauración verificada/);
  // Volcado alterado (se pierde un registro): debe detectarse.
  const bad = path.join(dir, 'alterado.sql'), lines = fs.readFileSync(dump, 'utf8').split('\n');
  const i = lines.findIndex(l => l.startsWith('findings\t')); assert.ok(i > 0, 'fila de registro en el volcado'); lines.splice(i, 1);
  fs.writeFileSync(bad, lines.join('\n'));
  const r2 = verify(bad, hfile); assert.equal(r2.status, 1); assert.match(r2.stdout, /DIFERENCIAS[\s\S]*records/);
});

test(`1.5.3: con la propuesta r3 aplicada la huella incluye posesiones y la restauración las conserva (PostgreSQL ${PG_VERSION})`, async () => {
  const pre = JSON.parse((await S.db.query(HUELLA)).rows[0].huella);
  assert.equal(pre.posesiones, null, 'antes de la propuesta: sin tabla de posesiones');
  await S.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8'));
  const huella = JSON.parse((await S.db.query(HUELLA)).rows[0].huella);
  assert.equal(huella.propuesta_documental, '20261210000100-r3');
  assert.deepEqual(huella.posesiones, {existente: 1}); assert.equal(huella.asociaciones_no_verificadas, 0); assert.match(huella.posesiones_md5, /^[0-9a-f]{32}$/);
  assert.equal(huella.records_md5, pre.records_md5, 'la propuesta no toca registros'); assert.equal(huella.blobs_md5, pre.blobs_md5);
  const dump = path.join(dir, 'visitas-r3.sql'), hfile = path.join(dir, 'huella-r3.json');
  execFileSync(`/usr/lib/postgresql/${PG_VERSION}/bin/pg_dump`, ['--dbname', S.url, '--schema=visitas', '--schema=visitas_api', '--no-owner', '--format=plain', '--file', dump]);
  fs.writeFileSync(hfile, JSON.stringify(huella));
  const r = verify(dump, hfile);
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /Restauración verificada/);
});
