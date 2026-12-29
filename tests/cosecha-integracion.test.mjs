// Cosecha 2.0: decisiones contradictorias entre equipos, capas del mapa, programación para productores y registro del módulo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {currentDecisions, decided, conflictsOf, supersedes, STRICT, buildProgram} from '../core/harvest/program.js';
import {paint, advanceOf, ramp, inkOn, LAYERS, NONE} from '../modules/cosecha/js/map-layers.js';
import {programModel} from '../modules/cosecha/js/program-report.js';
import {valid, pack, unpack} from '../modules/cosecha/js/package.js';
import {visible, isReader} from '../core/harvest/official.js';
import {createSync} from '../core/harvest/sync.js';
import {SYNC} from '../core/harvest/sync-config.js';
import {byId, homeModules} from '../core/module-registry/registry.js';

let n = 0; const at = () => new Date(Date.parse('2026-12-20T12:00:00Z') + 1000 * ++n).toISOString();
const d = (type, target, value, extra = {}) => ({id: 'd' + (++n), type, target, value, data: null, zafra: '26/27', at: at(), device: 'Equipo', ...extra});

test('decisiones sin «prev» (anteriores a 2.0): sigue valiendo la más reciente', () => {
  const a = d('area', '90|01', 10), b = d('area', '90|01', 12), m = currentDecisions([b, a], '26/27');
  assert.equal(decided(m, 'area', '90|01').id, b.id); assert.equal(conflictsOf(m).length, 0);
});
test('corregir una decisión vista la reemplaza sin conflicto, aunque el reloj del equipo esté atrasado', () => {
  const a = d('area', '90|01', 10, {prev: null}), b = {...d('area', '90|01', 12, {prev: a.id}), at: '2026-12-01T00:00:00.000Z'}, m = currentDecisions([a, b], '26/27');
  assert.equal(decided(m, 'area', '90|01').value, 12); assert.equal(conflictsOf(m).length, 0);
});
test('dos equipos que deciden distinto sin verse: ninguna vale y el conflicto queda a la vista', () => {
  const base = d('area', '90|01', 10, {prev: null}), a = d('area', '90|01', 8, {prev: base.id}), b = d('area', '90|01', 9, {prev: base.id});
  for (const order of [[base, a, b], [b, a, base], [a, base, b]]) { const m = currentDecisions(order, '26/27'), c = m.get('area|90|01'); assert.equal(decided(m, 'area', '90|01'), null); assert.deepEqual(c.conflict.map(x => x.id).sort(), [a.id, b.id].sort()); assert.equal(c.value, null); }
});
test('el orden de llegada no decide: el resultado es el mismo en los dos equipos', () => {
  const a = d('estado', '90|02', 'final', {prev: null}), b = d('estado', '90|02', 'cosecha', {prev: null}), x = currentDecisions([a, b], '26/27').get('estado|90|02'), y = currentDecisions([b, a], '26/27').get('estado|90|02');
  assert.deepEqual(x.conflict.map(c => c.id), y.conflict.map(c => c.id)); assert.equal(x.value, null); assert.equal(y.value, null);
});
test('la misma decisión tomada en dos equipos no es conflicto', () => {
  const a = d('estado', '90|03', 'final', {prev: null}), b = d('estado', '90|03', 'final', {prev: null}), m = currentDecisions([a, b], '26/27');
  assert.equal(conflictsOf(m).length, 0); assert.equal(decided(m, 'estado', '90|03').value, 'final');
});
test('resolver reemplaza a todas las decisiones en conflicto y deja una sola vigente', () => {
  const a = d('area', '90|04', 8, {prev: null}), b = d('area', '90|04', 9, {prev: null}), m = currentDecisions([a, b], '26/27'), prev = supersedes(m, 'area', '90|04');
  assert.deepEqual([...prev].sort(), [a.id, b.id].sort());
  const fix = d('area', '90|04', 9, {prev}), after = currentDecisions([a, b, fix], '26/27'); assert.equal(decided(after, 'area', '90|04').id, fix.id); assert.equal(conflictsOf(after).length, 0);
  assert.equal(supersedes(after, 'area', '90|04'), fix.id); assert.equal(supersedes(after, 'area', '90|99'), null);
});
test('una decisión nueva hecha viendo solo una de las dos ramas mantiene el conflicto con la otra', () => {
  const a = d('area', '90|05', 8, {prev: null}), b = d('area', '90|05', 9, {prev: null}), c = d('area', '90|05', 7, {prev: a.id}), m = currentDecisions([a, b, c], '26/27');
  assert.deepEqual(m.get('area|90|05').conflict.map(x => x.id).sort(), [b.id, c.id].sort());
});
test('una decisión antigua sin «prev» queda reemplazada por la que la tuvo a la vista y por las posteriores', () => {
  const old = d('area', '90|06', 5), seen = d('area', '90|06', 6, {prev: old.id}), m = currentDecisions([old, seen], '26/27'); assert.equal(decided(m, 'area', '90|06').id, seen.id); assert.equal(conflictsOf(m).length, 0);
});
test('una decisión antigua de otro equipo, posterior y distinta, sí entra en conflicto con la nueva', () => {
  const base = d('estado', '90|07', 'cosecha'), mine = d('estado', '90|07', 'final', {prev: base.id}), theirs = d('estado', '90|07', null), m = currentDecisions([base, mine, theirs], '26/27');
  assert.equal(m.get('estado|90|07').conflict.length, 2); assert.equal(decided(m, 'estado', '90|07'), null);
});
test('área, estado, aptitud, división, tramo, boleto, conciliación y deshacer son estrictas; un bloque conserva el más reciente y avisa', () => {
  for (const t of ['estado', 'area', 'aptitud', 'division', 'tramo', 'boleto', 'alias', 'deshacer']) assert.ok(STRICT.has(t), t); assert.ok(!STRICT.has('bloque'));
  const a = d('bloque', 'b1', {name: 'A', lots: ['90|01']}, {prev: null}), b = d('bloque', 'b1', {name: 'B', lots: ['90|02']}, {prev: null}), c = currentDecisions([a, b], '26/27').get('bloque|b1');
  assert.equal(c.value.name, 'B'); assert.equal(c.conflict.length, 2);
});
test('cada zafra resuelve sus propias decisiones', () => {
  const a = d('area', '90|08', 8, {prev: null, zafra: '25/26'}), b = d('area', '90|08', 9, {prev: null, zafra: '26/27'}); assert.equal(decided(currentDecisions([a, b], '26/27'), 'area', '90|08').value, 9); assert.equal(conflictsOf(currentDecisions([a, b], '26/27')).length, 0);
});
test('un conflicto de área deja al lote sin área decidida en el programa, sin tocar el plan', () => {
  const src = {id: 's1', fileName: 'x', loadedAt: at(), zafra: '26/27', parts: {plan: [{code: '9001', name: 'Finca', area: 10, tch: 80, tons: 800, week: 1}]}}, a = d('area', '?|9001', 8, {prev: null}), b = d('area', '?|9001', 9, {prev: null});
  const P = buildProgram({sources: [src], decisions: [a, b], zafra: '26/27'}); assert.equal(decided(P.decisions, 'area', '?|9001'), null); assert.equal(P.lots.get('?|9001').plan.area, 10); assert.equal(P.totals.plan.tons, 800);
});
test('el paquete y la sincronización aceptan «prev» y rechazan formas inválidas', async () => {
  assert.ok(valid('decisions', d('area', '90|01', 8, {prev: 'd1'}))); assert.ok(valid('decisions', d('area', '90|01', 8, {prev: ['d1', 'd2']}))); assert.ok(valid('decisions', d('area', '90|01', 8)));
  assert.ok(!valid('decisions', d('area', '90|01', 8, {prev: 5}))); assert.ok(!valid('decisions', d('area', '90|01', 8, {prev: ['']}))); assert.ok(!valid('decisions', d('area', '90|01', -1))); assert.ok(!valid('otra', {})); assert.ok(!valid('decisions', d('inventada', 'x', 1)));
  const data = {sources: [], loads: [], decisions: [d('area', '90|01', 8, {prev: null}), d('area', '90|01', 9, {prev: ['a', 'b']})]}, back = await unpack(await pack(data, {createdAt: at(), device: 'Equipo'}));
  assert.deepEqual(back.data.decisions.map(x => x.prev), [null, ['a', 'b']]);
});
test('el servicio de sincronización viene sin activar y, así, la app no llama a ningún servidor', async () => {
  assert.deepEqual(SYNC, {url: '', key: ''}); let calls = 0;
  const s = createSync({config: SYNC, store: {getMeta: async () => null, setMeta: async () => {}, readEvery: async () => ({sources: [], loads: [], decisions: []}), apply: async () => 0}, validate: valid, fetch: async () => { calls++; throw Error('no'); }});
  assert.equal(s.configured, false); assert.equal((await s.run()).kind, 'sin-servicio'); assert.equal((await s.status()).signedIn, false); assert.equal(calls, 0);
});
test('datos oficiales: un equipo de consulta calcula solo con lo publicado, uno de administración con lo suyo, y sin servicio nada cambia', () => {
  const d = {sources: [{id: 's1'}], loads: [{id: 'l1'}, {id: 'mio-l'}], decisions: [{id: 'd1'}, {id: 'mio-d'}, {id: 'viejo'}]}, ids = x => Object.values(x.data).flat().map(r => r.id), known = ['s1', 'l1', 'd1'];
  for (const [sync, on] of [[{cursor: 3, known}, false], [null, true], [{cursor: 0, known: []}, true]]) { const x = visible(d, sync, on); assert.equal(x.reader, false); assert.equal(ids(x).length, 6); assert.equal(x.own, 0); }
  const r = visible(d, {cursor: 3, known}, true); assert.deepEqual([r.reader, r.own, ids(r)], [true, 3, known]);
  const a = visible(d, {cursor: 3, known, admin: true, approved: true, aside: ['viejo']}, true); assert.deepEqual([a.reader, a.own, ids(a).includes('mio-d'), ids(a).includes('viejo')], [false, 1, true, false]);
  assert.equal(isReader({cursor: 3, admin: true, approved: false}), true, 'mientras no decide qué hacer con lo suyo, ve lo oficial'); assert.equal(isReader({cursor: 0}), false); assert.equal(d.decisions.length, 3, 'no toca lo guardado');
});
test('la dirección del servicio está solo en su archivo, con la clave pública y nunca una privada', () => {
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const f of ['core/harvest/sync.js', 'core/harvest/auto.js', 'core/harvest/db.js', 'modules/cosecha/js/app.js']) assert.doesNotMatch(read(f), /supabase\.co|sb_publishable_|sb_secret_|service_role|eyJ[A-Za-z0-9_-]{20,}/, f);
  const c = read('core/harvest/sync-config.js'); assert.doesNotMatch(c, /sb_secret_|service_role|eyJ[A-Za-z0-9_-]{20,}|password|contraseña:/);
  assert.match(c, /PUBLISHED = \{url: '(|https:\/\/[a-z0-9]{20}\.supabase\.co)', key: '(|sb_publishable_[A-Za-z0-9_-]+)'\}/); assert.equal((c.match(/sb_publishable_/g) || []).length <= 1, true);
});
test('el servicio funciona solo en la dirección publicada: una copia local o de prueba nunca toca los datos reales', async () => {
  const text = fs.readFileSync(new URL('../core/harvest/sync-config.js', import.meta.url), 'utf8'), line = /const PUBLISHED = \{url: '[^']*', key: '[^']*'\}/, none = {url: '', key: ''}; assert.match(text, line);
  const at = async (code, hostname) => { const had = Object.getOwnPropertyDescriptor(globalThis, 'location'); Object.defineProperty(globalThis, 'location', {value: hostname === null ? undefined : {hostname}, configurable: true}); try { return (await import('data:text/javascript;base64,' + Buffer.from(`${code}\n// ${hostname}`).toString('base64'))).SYNC; } finally { if (had) Object.defineProperty(globalThis, 'location', had); else delete globalThis.location; } };
  // Los dos estados que puede tener el archivo, activo y apagado, se prueban siempre: el apagado de emergencia tiene que poder publicarse sin tocar pruebas.
  const off = text.replace(line, "const PUBLISHED = {url: '', key: ''}"), on = off.replace(line, "const PUBLISHED = {url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_prueba'}");
  assert.deepEqual(await at(on, 'montealtoc7.github.io'), {url: 'https://abcdefghijklmnopqrst.supabase.co', key: 'sb_publishable_prueba'}); assert.deepEqual(await at(off, 'montealtoc7.github.io'), none);
  const real = await at(text, 'montealtoc7.github.io'); assert.ok(text === off ? real.url === '' && real.key === '' : /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(real.url) && /^sb_publishable_/.test(real.key), 'dirección y clave van juntas');
  for (const code of [on, off, text]) for (const h of ['127.0.0.1', 'localhost', '', 'otro.github.io', 'montealtoc7.github.io.otro.test', 'visitas.test', null]) assert.deepEqual(await at(code, h), none, String(h));
  assert.deepEqual(SYNC, none, 'en las pruebas no hay servicio');
});
test('la comprobación al abrir la app no depende de que Cosecha esté preparada en el equipo', () => {
  const start = new Set(JSON.parse(fs.readFileSync(new URL('../core/versions/runtime-assets.json', import.meta.url), 'utf8')).bundles.core), seen = new Set(), walk = f => { if (seen.has(f)) return; seen.add(f); assert.ok(start.has(f), `${f} no está en el paquete inicial`); const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'); for (const [, a, b] of s.matchAll(/(?:from|import)\s*'(\.[^']+)'|import\('(\.[^']+)'\)/g)) walk(new URL(a || b, 'http://x/' + f).pathname.slice(1)); };
  walk('core/harvest/auto.js'); for (const f of ['sync.js', 'db.js', 'valid.js', 'official.js', 'sync-config.js']) assert.ok(seen.has('core/harvest/' + f), f);
});

const row = (id, lot, extra = {}) => ({id, lot: {name: 'Finca', lot: id, code: '90' + id, week: null, front: null, cutType: null, plan: null, aptitude: 'apta', ...lot}, state: 'sin', tons: null, ...extra});
test('capas del mapa: una entrada de leyenda por valor, con su cantidad de lotes', () => {
  const rows = [row('01', {week: {week: 1}, front: 'F1', cutType: 'Mecánico'}, {state: 'final', tons: 100}), row('02', {week: {week: 3}, front: 'F2', cutType: 'Manual'}, {state: 'cosecha', tons: 10}), row('03', {week: {week: 3}, front: 'F1'}), row('04', {})];
  assert.deepEqual(LAYERS.map(l => l[0]), ['avance', 'semana', 'estado', 'tch', 'variacion', 'frente', 'corte']);
  const w = paint(rows, 'semana'); assert.deepEqual(w.legend.map(e => [e.label, e.lots]), [['Semana 1', 1], ['Semana 3', 2], ['Sin semana', 1]]); assert.notEqual(w.colorOf(rows[0]), w.colorOf(rows[1])); assert.equal(w.colorOf(rows[1]), w.colorOf(rows[2])); assert.equal(w.colorOf(rows[3]), NONE);
  assert.deepEqual(paint(rows, 'estado').legend.map(e => [e.label, e.lots]), [['En cosecha', 1], ['Finalizado', 1], ['Sin ingresos', 2]]);
  assert.deepEqual(paint(rows, 'frente').legend.map(e => [e.label, e.lots]), [['F1', 2], ['F2', 1], ['Sin frente', 1]]);
  assert.deepEqual(paint(rows, 'corte').legend.map(e => e.label), ['Manual', 'Mecánico', 'Sin tipo de corte']);
  assert.equal(paint([], 'semana').legend.length, 0);
});
test('avance del lote: contra octubre, que es el oficial, salvo que se elija otra referencia; sin estimado no se inventa un porcentaje', () => {
  // Octubre 1,000 t · plan 800 t · diciembre 500 t · optimista 1,200 t, en 10 ha. El plan nunca decide el color.
  const none = {octubre: [], optimista: [], dic: [], plan: []}, app = {area: 10, tch: 100, tons: 1000}, at = (tons, extra = {}) => ({id: '1|01', tons, state: 'sin', united: [], unitedBy: none, lot: {app, plan: {area: 10, tch: 80, tons: 800}, optimistic: null, dicState: 'falta', dic: null, splitTo: [], ...extra}});
  assert.equal(advanceOf(at(null)), 'sin'); assert.equal(advanceOf(at(400)), 'a', '400 de 1,000; contra el plan sería la mitad'); assert.equal(advanceOf(at(700)), 'b'); assert.equal(advanceOf(at(1000)), 'c'); assert.equal(advanceOf(at(1200)), 'd');
  const dic = {dicState: 'valido', dic: {area: 10, tch: 50, tons: 500}, optimistic: {area: 10, tch: 120, tons: 1200}}; assert.equal(advanceOf(at(500, dic)), 'b', 'tener diciembre no cambia la referencia'); assert.equal(advanceOf(at(500, dic), 'dic'), 'c', 'se elige'); assert.equal(advanceOf(at(500, dic), 'optimista'), 'a');
  assert.equal(advanceOf(at(50, {app: null})), 'nr', 'solo con el plan no hay porcentaje'); assert.equal(advanceOf(at(50), 'dic'), 'nr', 'diciembre no se completa con octubre');
});
test('la rampa de semanas va de frío a cálido y el texto contrasta con su fondo', () => {
  assert.match(ramp(0), /^#[0-9a-f]{6}$/); assert.notEqual(ramp(0), ramp(1)); assert.equal(ramp(-1), ramp(0)); assert.equal(ramp(2), ramp(1)); assert.equal(inkOn('#FFFFFF'), '#12252D'); assert.equal(inkOn('#143A46'), '#FFFFFF');
});
// El aforo de cada lote es distinto del plan a propósito: la programación lleva las cifras del plan.
const prow = (farm, lot, week, ref, extra = {}) => ({id: `${farm}|${lot}`, tons: null, state: 'sin', lot: {farm, name: 'Finca ' + farm, lot, code: farm + lot, week: week ? {week, from: `2026-12-${20 + week}`, to: `2026-12-${26 + week}`} : null, front: 'F1', cutType: 'Mecánico', plan: ref, app: ref && {area: ref.area + 1, tch: 90, tons: (ref.area + 1) * 90}, dicState: 'falta', dic: null, aptitude: 'apta', ...extra}});
test('programación para productores: por semana o por finca, con totales que cierran y TCH como toneladas entre área', () => {
  const rows = [prow('1', '01', 2, {area: 10, tch: 80, tons: 800}), prow('1', '02', 1, {area: 5, tch: 60, tons: 300}), prow('2', '01', 1, {area: 4, tch: 50, tons: 200}), prow('2', '09', 3, {area: 6, tch: 70, tons: 420}, {aptitude: 'excluida'}), prow('3', '01', null, null)];
  const m = programModel(rows, {title: 'Productores', zafra: '26/27', at: '2026-12-26T12:00:00Z'});
  assert.equal(m.by, 'semana'); assert.equal(m.many, true); assert.deepEqual(m.groups.map(g => [g.label, g.items.map(x => x.id)]), [['Semana 1', ['1|02', '2|01']], ['Semana 2', ['1|01']]]);
  assert.equal(m.total.lots, 3); assert.equal(m.total.area, 19); assert.equal(m.total.tons, 1300); assert.ok(Math.abs(m.total.tch - 1300 / 19) < 1e-9); assert.equal(m.groups[0].total.tons, 500); assert.equal(m.groups[0].range, '21-Dic-2026 al 27-Dic-2026');
  assert.equal(m.first, '2026-12-21'); assert.equal(m.last, '2026-12-28'); assert.equal(m.tone.legend.length, 2);
  const f = programModel(rows, {title: 'Productores', zafra: '26/27', at: '2026-12-26T12:00:00Z', group: 'finca'}); assert.equal(f.by, 'finca'); assert.deepEqual(f.groups.map(g => [g.label, g.items.map(x => x.lot)]), [['Finca 1', ['02', '01']], ['Finca 2', ['01']]]);
  const one = programModel(rows.slice(0, 2), {title: 'Finca 1', zafra: '26/27', at: '2026-12-26T12:00:00Z', group: 'finca'}); assert.equal(one.by, 'semana', 'una sola finca siempre va por semana'); assert.equal(one.many, false);
});
test('la programación sale con el plan de cosecha; con diciembre elegido no restaura el área del plan ni inventa toneladas para un lote no apto', () => {
  const dic = prow('1', '01', 1, {area: 10, tch: 80, tons: 800}, {dicState: 'valido', dic: {area: 7, tch: 60, tons: 420}}), out = prow('1', '02', 1, {area: 5, tch: 60, tons: 300}, {aptitude: 'excluida'}), o = {title: 'Finca 1', zafra: '26/27', at: '2026-12-26T12:00:00Z'};
  const off = programModel([dic, out], o); assert.equal(off.lots.length, 1); assert.equal(off.lots[0].area, 10); assert.equal(off.total.tons, 800);
  const m = programModel([dic, out], {...o, withDic: true}); assert.equal(m.lots.length, 1); assert.equal(m.lots[0].area, 7); assert.equal(m.lots[0].tons, 420); assert.equal(m.total.tons, 420);
  assert.doesNotMatch(fs.readFileSync(new URL('../modules/cosecha/js/program-report.js', import.meta.url), 'utf8'), /sujeta a cambios|no oficial`/, 'el pie de la programación no lleva textos extensos ni repite rótulos');
});
test('Cosecha ya no es una tarjeta del menú: vive dentro del Maestro y conserva su registro y su dirección', () => {
  const c = byId('cosecha'); assert.equal(c.visible, false); assert.equal(c.within, 'produccion'); assert.equal(c.enabled, true); assert.ok(!homeModules().some(m => m.moduleId === 'cosecha')); assert.ok(homeModules().some(m => m.moduleId === 'produccion'));
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8'); assert.match(app, /m\.within && registry\.byId\(m\.within\)\?\.enabled/); assert.match(app, /kind: 'view', view: id/);
});
test('el Maestro declara la vista Cosecha fuera de sus informes y del HTML exportado', () => {
  const ux = fs.readFileSync(new URL('../modules/produccion/js/maestro-ux.js', import.meta.url), 'utf8'), panel = fs.readFileSync(new URL('../modules/produccion/js/cosecha-panel.js', import.meta.url), 'utf8');
  assert.match(ux, /\['cosecha', 'Cosecha', 'cosechaSection'\]/); assert.match(ux, /panel\.dataset\.exportExclude = 'true'; panel\.dataset\.masterRuntimeOnly = 'true'/); assert.match(ux, /cosecha-panel\.js/); assert.match(panel, /\?en=maestro/); assert.doesNotMatch(panel, /localStorage|indexedDB|fetch\(/);
});
