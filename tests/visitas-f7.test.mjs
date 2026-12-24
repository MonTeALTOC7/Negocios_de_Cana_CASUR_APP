/* F7 · Consumo de almacenamiento: cuentas puras. Lo principal: no contar dos veces y no llamar «seguro» a lo que no lo es. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../modules/visitas/js/storage-data.js';
const sha = c => c.repeat(64), file = size => ({size}), NOW = Date.parse('2026-12-24T18:00:00Z'), day = n => new Date(NOW - n * 864e5).toISOString();
const P = [
  {id: 'nube', sha256: sha('a'), size: 12e6, blob: file(12e6), thumb: file(3e4), state: 'original', zip: 'local', producer: {code: '1', name: 'Uno'}, addedAt: day(6)},
  {id: 'repetida', sha256: sha('a'), size: 12e6, blob: file(12e6), state: 'original', zip: 'local', producer: {code: '1', name: 'Uno'}, addedAt: day(5)},
  {id: 'papelera', sha256: sha('b'), size: 6e6, blob: file(6e6), state: 'original', zip: 'confirmada', deletedAt: day(1), addedAt: day(4)},
  {id: 'riesgo', sha256: sha('c'), size: 9e6, blob: file(9e6), state: 'pendiente', zip: 'exportada', addedAt: day(3)},
  {id: 'zip', sha256: sha('d'), cloudPolicy: 'local', size: 5e6, blob: file(5e6), state: 'solo-local', zip: 'confirmada', addedAt: day(3)},
  {id: 'copia', sha256: sha('e'), originalSha256: sha('f'), originalSize: 14e6, cloudPolicy: 'copia', cloudSize: 15e5, blob: file(14e6), state: 'copia', zip: 'local', addedAt: day(2)},
  {id: 'ajena', sha256: sha('g'), size: 11e6, state: 'original', zip: 'no-disponible', producer: {code: '2', name: 'Dos'}, addedAt: day(1)},
  {id: 'bajada', sha256: sha('h'), originalSha256: sha('i'), originalSize: 8e6, cloudPolicy: 'copia', cloudSize: 1e6, blobSha: sha('h'), blob: file(1e6), state: 'copia', zip: 'local', addedAt: day(1)}];
const stateOf = p => ({state: p.state}), backupOf = p => p.zip, rep = (o = {}) => D.storageReport({photos: P, stateOf, backupOf, estimate: {usage: 8e7, quota: 1e9, ratio: .08}, ...o});

test('teléfono: bytes de los archivos que están aquí; la papelera se informa sin sumarla dos veces', () => {
  const {phone} = rep({docs: [{copy: file(4e5)}, {}], copies: [{blob: file(1e6)}, {blob: null}]});
  assert.deepEqual([phone.originales, phone.copias, phone.miniaturas, phone.documentos, phone.envio, phone.papelera].map(g => [g.n, g.bytes]), [[6, 58e6], [1, 1e6], [1, 3e4], [1, 4e5], [1, 1e6], [1, 6e6]]);
  assert.equal(phone.known, 6043e4); assert.equal(phone.other, 8e7 - 6043e4); assert.equal(rep({estimate: null}).phone.other, null);
});
test('nube: dos fichas con la misma imagen ocupan una vez; solo cuenta lo confirmado', () => {
  const {cloud} = rep(); assert.deepEqual([cloud.n, cloud.bytes], [5, 12e6 + 6e6 + 15e5 + 11e6 + 1e6]); assert.deepEqual([cloud.original.n, cloud.copia.n, cloud.papelera.bytes], [3, 2, 6e6]);
  const both = D.storageReport({photos: [P[0], {...P[1], deletedAt: day(0)}], stateOf, backupOf}); assert.equal(both.cloud.papelera.n, 0, 'si una ficha vigente usa el archivo, no es de la papelera');
});
test('originales: cada uno en un solo grupo; un ZIP sin comprobar o una copia en la nube no protegen el original', () => {
  const {originals: o} = rep(); assert.deepEqual([o.nube.n, o.zip.n, o.riesgo.n, o.fuera.n], [3, 1, 2, 1]); assert.equal(o.riesgo.bytes, 9e6 + 14e6); assert.equal(o.nube.n + o.zip.n + o.riesgo.n + o.fuera.n, P.filter(p => !p.deletedAt).length); assert.equal(o.pendiente.n, 1);
});
test('más pesados: orden por tamaño y consumo por finca', () => { const f = rep().files; assert.deepEqual(f.slice(0, 3).map(x => x.id), ['copia', 'nube', 'repetida']); assert.equal(f.length, P.length); assert.equal(f.find(x => x.id === 'ajena').bytes, 11e6); assert.deepEqual(D.byFarm(f).map(g => [g.code, g.n]).slice(0, 2), [['', 5], ['1', 2]]); });
test('liberación: solo originales con otra copia íntegra; nunca los que están en riesgo', () => {
  const o = D.freeingOptions(rep()); assert.deepEqual([o.telefono.n, o.telefono.bytes], [3, 3e7]); assert.deepEqual([o.papelera.n, o.papelera.ready], [1, 1]); assert.deepEqual([o.copias.n, o.copias.bytes, o.copias.ready], [2, 23e6 - 4e6, 0]);
  const risky = D.freeingOptions(D.storageReport({photos: [P[3], P[5]], stateOf, backupOf})); assert.deepEqual([risky.telefono.n, risky.papelera.n, risky.copias.n], [0, 0, 0]);
});
test('proyección: con pocos datos no inventa una fecha', () => {
  const b = {used: 1e9, block: 8e9}, f = D.forecast(P, b, {now: NOW, stateOf}); assert.equal(f.left, 7e9); assert.ok(f.perDay > 0 && f.date > day(0)); assert.equal(Math.round((Date.parse(f.date) - NOW) / 864e5), Math.round(7e9 / f.perDay));
  assert.equal(D.forecast(P.slice(0, 2), b, {now: NOW, stateOf}).date, null); assert.equal(D.forecast(P.map(p => ({...p, addedAt: day(1)})), b, {now: NOW, stateOf}).date, null); assert.deepEqual(D.forecast([], b, {now: NOW, stateOf}).photos, null); assert.equal(D.forecast(P, {used: 9e9, block: 8e9}, {now: NOW, stateOf}).left, 0);
});
test('alertas: niveles del servidor y del teléfono, la más grave primero', () => {
  const q = (level, A = 'ok') => ({bytes: {level}, ops: {A: {level: A}, B: {level: 'ok'}}}), ids = (r, ...a) => D.storageAlerts(r, ...a).map(x => x.id), clean = D.storageReport({photos: [P[0]], stateOf, backupOf, estimate: {usage: 1, quota: 10, ratio: .1}});
  assert.deepEqual(ids(clean, q('ok'), {persisted: true}), []); assert.deepEqual(ids(clean, null), []); assert.deepEqual(['aviso', 'alerta', 'bloqueo'].map(l => ids(clean, q(l))[0]), ['nube-aviso', 'nube-alerta', 'nube-llena']); assert.deepEqual(ids(clean, q('ok', 'bloqueo')), ['operaciones-tope']);
  const full = rep({estimate: {usage: 95, quota: 100, ratio: .95}}); assert.deepEqual(ids(full, q('aviso'), {persisted: false}), ['telefono-lleno', 'riesgo', 'nube-aviso', 'sin-persistencia']); assert.equal(ids(rep({estimate: {usage: 85, quota: 100, ratio: .85}}), q('ok'))[0], 'telefono-alerta');
});
test('la pantalla no tiene ninguna operación que borre o modifique registros', () => {
  const src = ['storage-data.js', 'views-storage.js'].map(f => fs.readFileSync(new URL('../modules/visitas/js/' + f, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(src, /store\.(put|putMany|update|updateMany|wipe\w*|dropCopy|delete\w*|setSetting)\b|removeRecord|removeLocalData|indexedDB|\.delete\(|DELETE/);
});
