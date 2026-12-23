// UX05 F0/F1 · Reglas puras: archivo de la foto (original, copia y remoto), reintentos, formatos, destino e informes.
// Datos sintéticos. La integración en navegador está en tools/qa-visitas-ux05.cjs y tools/qa-visitas-compat.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as F from '../modules/visitas/js/photo-file.js';
import {READS_FORMAT, WRITES, clientTag, parseClientTag} from '../modules/visitas/js/formats.js';
import {DB_VERSION} from '../modules/visitas/js/store.js';
import * as R from '../modules/visitas/js/rules.js';
import {pinState, PIN_MS} from '../modules/visitas/js/model.js';
import {liveData} from '../modules/visitas/js/reports.js';

const O = 'a'.repeat(64), C = 'b'.repeat(64), blob = {size: 10}, thumb = {size: 1};
const legacy = {id: 'foto-1', sha256: O}, copied = {id: 'foto-1', sha256: C, originalSha256: O}, local = {id: 'foto-1', originalSha256: O, cloudPolicy: 'local'};

test('huellas · forma histórica: sha256 es a la vez el original y el archivo remoto', () => {
  assert.deepEqual([F.originalSha(legacy), F.remoteSha(legacy)], [O, O]);
  assert.equal(F.canUpload({...legacy, blob}), true); assert.equal(F.isOnlyHere({...legacy, blob}), false);
});
test('huellas · forma futura: sha256 es la copia remota; el original nunca se sube con esa huella', () => {
  assert.deepEqual([F.originalSha(copied), F.remoteSha(copied)], [O, C]);
  const mine = {...copied, blob}; assert.equal(F.localFileSha(mine), O); assert.equal(F.canUpload(mine), false); assert.equal(F.isOnlyHere(mine), true);
});
test('huellas · solo en el teléfono: no hay archivo remoto que pedir ni subir', () => {
  assert.equal(F.remoteSha(local), null); assert.equal(F.remoteSha({...local, sha256: O}), null, 'también si trae sha256');
  assert.equal(F.canUpload({...local, blob}), false); assert.equal(F.isOnlyHere({...local, blob}), true); assert.equal(F.shouldDownload(local, null), false);
});
test('unir fichas · el archivo y la miniatura locales nunca se descartan', () => {
  const same = F.mergeLocalFile(legacy, {...legacy, blob, thumb}); assert.equal(same.blob, blob); assert.equal(same.thumb, thumb); assert.equal('blobSha' in same, false);
  const promoted = F.mergeLocalFile(copied, {...legacy, blob, thumb}); assert.equal(promoted.blob, blob); assert.equal(F.localFileSha(promoted), O); assert.equal(F.isOnlyHere(promoted), true);
  const other = F.mergeLocalFile({id: 'foto-1', sha256: C}, {...legacy, blob}); assert.equal(other.blob, blob); assert.equal(other.blobSha, O, 'la ficha describe otro archivo: los bytes conservan su huella'); assert.equal(F.canUpload(other), false);
  const downloaded = F.mergeLocalFile(copied, {...copied, blob, blobSha: C}); assert.equal(F.localFileSha(downloaded), C); assert.equal(F.photoAvailability(downloaded), 'copia');
});
test('unir fichas · no se aceptan bytes ni campos locales que lleguen del servidor', () => {
  const m = F.mergeLocalFile({...legacy, blob: 'x', thumb: 'y', blobSha: C}, null); assert.equal('blob' in m || 'thumb' in m || 'blobSha' in m, false);
});
test('confirmación remota · solo vale para el archivo que la ficha declara hoy', () => {
  assert.equal(F.keepConfirmation({blob: O}, legacy), O); assert.equal(F.keepConfirmation({blob: O}, copied), null); assert.equal(F.keepConfirmation({blob: O}, local), null);
});
test('reintentos · cada motivo tiene su espera y un final; a mano o con otra sesión se vuelve a intentar', () => {
  const run = (state, max = 40) => { let dl = null, now = 0, n = 0; while (n < max && F.shouldDownload(legacy, dl, {epoch: 1, now})) { dl = F.downloadFailure(dl, state, {sha: O, epoch: 1, now}); n++; assert.equal(F.shouldDownload(legacy, dl, {epoch: 1, now: now + 60000 - 1}), false, 'nunca en el ciclo siguiente'); now = dl.nextAt ?? now + 1e12; } return {n, dl}; };
  assert.equal(run('inexistente').n, 5); assert.equal(run('sin-permiso').n, 2); assert.equal(run('danado').n, 3); assert.equal(run('temporal').n, 12);
  const end = run('temporal').dl; assert.equal(F.photoAvailability(legacy, end), 'agotado');
  assert.equal(F.shouldDownload(legacy, end, {epoch: 2}), true, 'otra sesión'); assert.equal(F.shouldDownload(legacy, null, {epoch: 1}), true, '«Reintentar» borra el registro de intentos'); assert.equal(F.shouldDownload({...legacy, sha256: C}, end, {epoch: 1}), true, 'otro archivo');
  assert.equal(F.downloadFailure(end, 'inexistente', {sha: O, epoch: 1}).attempts, 1, 'otro motivo: cuenta nueva');
});
test('disponibilidad · distingue inexistente, temporal, sin permiso, dañado y ausencia intencional', () => {
  const dl = s => F.downloadFailure(null, s, {sha: O});
  assert.deepEqual(['inexistente', 'temporal', 'sin-permiso', 'danado'].map(s => F.photoAvailability(legacy, dl(s))), ['inexistente', 'temporal', 'sin-permiso', 'danado']);
  assert.equal(F.photoAvailability(local), 'solo-origen'); assert.equal(F.photoAvailability({id: 'x'}), 'sin-archivo'); assert.equal(F.photoAvailability(legacy), 'por-descargar'); assert.equal(F.photoAvailability({...legacy, blob}), 'original');
  for (const k of ['inexistente', 'temporal', 'agotado', 'sin-permiso', 'danado', 'por-descargar']) assert.equal(F.AVAILABILITY[k].retry, true, k); assert.equal(F.AVAILABILITY['solo-origen'].retry, undefined);
});
test('formatos · se leen los futuros; con el control apagado no se escribe ninguno; la base sigue en la versión 5', () => {
  assert.equal(READS_FORMAT, 2); assert.deepEqual(Object.values(WRITES), [false, false, false]); assert.ok(Object.isFrozen(WRITES)); assert.equal(DB_VERSION, 5);
  const dir = new URL('../modules/visitas/js/', import.meta.url);   // solo cloud.js y la foto nueva con el control encendido producen los campos nuevos (F4)
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js') && !['photo-file.js', 'cloud.js', 'photos.js'].includes(f))) assert.doesNotMatch(fs.readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /(originalSha256|cloudPolicy)\s*:/, f);
  assert.match(fs.readFileSync(new URL('photos.js', dir), 'utf8'), /\.\.\.\(f4Active\(\) \? \{cloudPolicy: 'local'\} : \{\}\)/); assert.equal(fs.readFileSync(new URL('photos.js', dir), 'utf8').match(/cloudPolicy\s*:/g).length, 1);
});
test('identificación del equipo · versión y formato en cada envío; 1.10.0 se reconoce por su ausencia', () => {
  const t = clientTag('dispositivo-' + '1'.repeat(36), '1.11.0'); assert.ok(t.length <= 80); assert.deepEqual(parseClientTag(t), {deviceId: 'dispositivo-' + '1'.repeat(36), version: '1.11.0', reads: 2});
  assert.deepEqual(parseClientTag('dispositivo-abc'), {deviceId: 'dispositivo-abc', version: null, reads: 0}); assert.deepEqual(parseClientTag(null), {deviceId: null, version: null, reads: 0});
});
test('destino · una selección manual vale 4 h; después es historia y no decide', () => {
  const now = Date.parse('2026-12-22T18:00:00Z'), at = ms => ({farmCode: '993', lotKey: '993|21', at: new Date(now - ms).toISOString()});
  assert.equal(pinState(at(0), now), 'vigente'); assert.equal(pinState(at(PIN_MS), now), 'vigente'); assert.equal(pinState(at(PIN_MS + 1000), now), 'vencido');
  assert.equal(pinState({farmCode: '993'}, now), 'vencido', 'sin fecha'); assert.equal(pinState(at(-3600000), now), 'vencido', 'fecha futura (reloj cambiado)'); assert.equal(pinState(null, now), null);
});
test('eliminados · fuera de informes e indicadores, y los datos de origen no se alteran', () => {
  const T = '2026-12-10T15:00:00.000Z', p = {code: '993', name: 'Sintético', zone: '5-Productores'}, mk = (id, x = {}) => ({id, kind: 'compromiso', state: 'pendiente', dueDate: '2026-12-01', text: id, createdAt: T, updatedAt: T, producer: p, ...x});
  const raw = {visits: [{id: 'v1', deletedAt: T, producer: p, startedAt: T, createdAt: T, updatedAt: T, lotKeys: []}], findings: [], followups: [mk('vivo'), mk('borrado', {deletedAt: T}), mk('retirado', {removedFromVisit: true})], photos: [{id: 'f1', deletedAt: T, producer: p, takenAt: T}]};
  const live = liveData(raw); assert.deepEqual([live.visits.length, live.followups.map(x => x.id), live.photos.length], [0, ['vivo'], 0]); assert.equal(raw.followups.length, 3);
  const k = JSON.stringify(R.indicators(raw, {from: '2026-01-01', to: '2027-01-01'})); assert.deepEqual(JSON.stringify(R.indicators(live, {from: '2026-01-01', to: '2027-01-01'})), k, 'los indicadores dan lo mismo con y sin los eliminados');
});
