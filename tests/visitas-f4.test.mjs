/* F4 · Subida selectiva: reglas puras y CONTROL DE ACTIVACIÓN. La primera prueba es el control del Release Gate: una PR que
   encienda F4 sin un inventario válido no pasa. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as F from '../modules/visitas/js/photo-file.js';
import {activationProblems, f4Active, F4_MIN_FORMAT, READS_FORMAT, WRITES} from '../modules/visitas/js/formats.js';
import {F4_ACTIVATION} from '../modules/visitas/js/f4-activation.js';
import {activation, parseInventory, render} from '../tools/activar-f4.mjs';
import {evaluateRemoval} from '../modules/visitas/js/protection.js';
const O = 'a'.repeat(64), C = 'b'.repeat(64), M = 'c'.repeat(64), blob = {size: 9}, day = 86400000, now = new Date('2027-01-10T12:00:00Z');
const held = {id: 'p', sha256: O, cloudPolicy: 'local', blob}, copia = {id: 'p', sha256: C, originalSha256: O, cloudPolicy: 'copia', blob}, mini = {id: 'p', sha256: M, originalSha256: O, cloudPolicy: 'mini', blob}, orig = {id: 'p', sha256: O, cloudPolicy: 'original', blob}, old = {id: 'p', sha256: O, blob};

test('GATE F4 · el archivo publicado está apagado o tiene un inventario válido, y salió de la herramienta', () => {
  assert.ok(F4_ACTIVATION.active === false || activationProblems(F4_ACTIVATION).length === 0, activationProblems(F4_ACTIVATION).join(' · '));
  assert.equal(fs.readFileSync(new URL('../modules/visitas/js/f4-activation.js', import.meta.url), 'utf8'), render(F4_ACTIVATION)); for (const d of F4_ACTIVATION.devices || []) assert.match(d.id, /^Equipo \d+$/); assert.equal(READS_FORMAT, F4_MIN_FORMAT);
  assert.deepEqual([WRITES.optimizedCopies, WRITES.localOnlyPhotos, WRITES.deleteAllEntities], [f4Active(), f4Active(), false]);
});
test('activación · un equipo incompatible, faltante, repetido o un inventario viejo la impiden', () => {
  const dev = (id, format = 2, o = {}) => ({id, version: '1.19.0', format, ...o}), base = {active: true, activatedAt: now.toISOString(), inventoryAt: new Date(now - day).toISOString(), devicesInUse: 2, devices: [dev('a'), dev('b')]}, bad = o => activationProblems({...base, ...o}).join('|');
  assert.equal(bad({}), ''); assert.match(bad({devices: [dev('a'), dev('b', 1)]}), /equipo b incompatible/); assert.match(bad({devices: [dev('a'), dev('b', 0)]}), /incompatible/); assert.match(bad({devicesInUse: 3}), /3 equipos en uso y solo 2/); assert.match(bad({devices: []}), /vacío/); assert.match(bad({devices: [dev('a'), dev('a')]}), /repetidos/);
  assert.match(bad({inventoryAt: new Date(now - 8 * day).toISOString()}), /7 días/); assert.match(bad({inventoryAt: new Date(+now + day).toISOString()}), /7 días/); assert.match(bad({inventoryAt: null}), /fecha/); assert.match(bad({devicesInUse: undefined}), /cuántos/); assert.equal(bad({active: 'true'}), 'apagada'); assert.deepEqual(activationProblems(null), ['apagada']);
  assert.equal(bad({devices: [dev('a'), dev('b'), dev('v', 0, {retired: 'Teléfono dañado'})]}), ''); assert.match(bad({devices: [dev('a'), dev('b'), dev('v', 0, {retired: 'x'})]}), /motivo/); assert.match(bad({devices: [dev('a'), dev('b', 2, {retired: 'Teléfono dañado'})]}), /solo 1/);
});
test('herramienta · lee el CSV, no publica identificadores y rechaza lo que no entiende', () => {
  const list = parseInventory('equipo,version,formato,ultimo_envio\ndispositivo-11111111-2222-3333,1.19.0,2,x\ndispositivo-99999999-2222-3333,1.10.0 o anterior,0,x\n'); assert.deepEqual(list.map(d => d.format), [2, 0]);
  const a = activation(list, {inUse: 1, inventoryAt: now.toISOString(), retired: {'dispositivo-99999999-2222-3333': 'Teléfono vendido'}, now}); assert.deepEqual(activationProblems(a), []); assert.deepEqual(a.devices.map(d => d.id), ['Equipo 1', 'Equipo 2']); assert.doesNotMatch(render(a), /1111|9999|dispositivo/); assert.throws(() => activation([list[0], list[0]], {inUse: 1, inventoryAt: ''}), /repetidos/); assert.ok(activationProblems(activation(list, {inUse: 1, inventoryAt: now.toISOString(), now})).length);
  assert.throws(() => parseInventory('version,equipos\n1,2'), /columnas/); assert.throws(() => activation(list, {inUse: 1, inventoryAt: '', retired: {zzz: 'x'}}), /no está/);
});
test('estados · solo local, pendiente, miniatura, copia y original, siempre según lo que confirmó el servidor', () => {
  const s = (p, sync, q) => F.cloudState(p, sync, q).state, ok = (sha, kind) => ({status: 'sincronizado', remoteRev: 2, cloud: {sha, kind}});
  assert.equal(s(held), 'solo-local'); for (const p of [mini, copia, orig, old]) assert.equal(s(p), 'pendiente'); assert.deepEqual([s(mini, ok(M, 'mini')), s(copia, ok(C, 'copia')), s(orig, ok(O, 'original')), s(old, ok(O, 'original'))], ['mini', 'copia', 'original', 'original']);
  const up = F.cloudState(copia, ok(M, 'mini'), {status: 'pendiente'}); assert.deepEqual([up.state, up.was], ['pendiente', 'mini']); assert.equal(s(copia, ok(C, 'copia'), {status: 'pendiente'}), 'copia', 'un comentario en cola no cambia lo que hay en la nube'); assert.equal(F.cloudState(copia, null, {status: 'error'}).issue, 'error');
  assert.equal(s(old, {status: 'sincronizado', remoteRev: 1, blob: O}), 'original', 'histórica, sin anotación'); assert.equal(s(old, {status: 'sincronizado', remoteRev: 1}), 'original'); assert.equal(s(old, {status: 'pendiente', remoteRev: 1}, {status: 'pendiente'}), 'pendiente'); assert.equal(new Set(Object.values(F.CLOUD_STATES).map(x => x.label)).size, 5);
});
test('original en riesgo · solo si estos bytes son el original y no están en la nube ni en un ZIP comprobado', () => {
  const at = (p, state, zip) => F.originalAtRisk(p, {state}, zip); assert.equal(at(held, 'solo-local', 'local'), true); assert.equal(at(copia, 'copia', 'exportada'), true); assert.equal(at(copia, 'copia', 'confirmada'), false); assert.equal(at(orig, 'original', 'local'), false); assert.equal(at({...copia, blobSha: C}, 'copia', 'local'), false, 'es una copia: el original está en otro teléfono'); assert.equal(at({...held, deletedAt: 'x'}, 'solo-local', 'local'), false);
});
test('descarga · nunca sobre un original; una copia se reemplaza solo por el archivo vigente de la nube', () => {
  const nb = {size: 20}; for (const p of [held, copia, mini, orig, old]) { assert.equal(F.withDownloaded(p, nb, F.remoteSha(p)), null); assert.equal(F.shouldDownload(p, null), false); }
  const stale = {...copia, blobSha: M}, next = F.withDownloaded(stale, nb, C); assert.equal(F.isStaleCopy(stale), true); assert.equal(F.shouldDownload(stale, null), true); assert.deepEqual([next.blob, next.blobSha], [nb, C]); assert.equal(F.withDownloaded(stale, nb, M), null, 'otra huella');
  const full = F.withDownloaded({...orig, blobSha: C}, nb, O); assert.deepEqual([full.blob, 'blobSha' in full], [nb, false]); assert.equal(F.withDownloaded({...copia, blob: null}, nb, C).blobSha, C);
  const merged = F.mergeLocalFile({...copia, blob: undefined}, held); assert.equal(merged.blob, blob); assert.equal(F.hasOriginal(merged), true, 'el original local conserva su huella al recibir la ficha de una copia');
});
test('conflicto · el archivo va en grupo, gana la mejor calidad y nunca se mezclan huellas', () => {
  const g = (a, b) => { const r = F.mergeFile({...a, caption: 'x'}, a, b); return [r.sha256, r.originalSha256, r.cloudPolicy, r.caption]; };
  assert.deepEqual(g(copia, mini), [C, O, 'copia', 'x']); assert.deepEqual(g(mini, copia), [C, O, 'copia', 'x']); assert.deepEqual(g(copia, orig), [O, undefined, 'original', 'x']); assert.deepEqual(g(orig, copia), [O, undefined, 'original', 'x']); assert.deepEqual(g(old, old), [O, undefined, undefined, 'x']); assert.deepEqual(g(copia, {...mini, originalSha256: 'd'.repeat(64)}), [M, 'd'.repeat(64), 'mini', 'x'], 'otra foto: no se mezcla');
});
test('retirar datos · una foto solo local o un original sin copia idéntica lo impiden', () => {
  const run = (p, s) => evaluateRemoval({visits: [], findings: [], followups: [], photos: [{rev: 2, ...p}], documents: [], outbox: [], syncState: s ? [{key: 'photos:p', status: 'sincronizado', remoteRev: 2, ...s}] : []}, {currentKey: 'u|e|s', mode: 'final'});
  assert.match(run(held).blockers[0].reason, /no se eligió/); assert.match(run(copia, {blob: C}).blockers[0].reason, /solo en este equipo/); assert.equal(run(orig, {blob: O}).ok, true); assert.equal(run({...copia, blobSha: C}, {blob: C}).ok, true);
});
