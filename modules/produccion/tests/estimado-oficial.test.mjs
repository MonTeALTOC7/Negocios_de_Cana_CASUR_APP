// El estimado oficial es el de octubre (12-Oct-2026). Optimista y Reestimado Dic. son alternativas no oficiales; el plan de cosecha solo
// programa. Las cifras de control se calcularon aparte, sumando a mano las columnas de data/cronologico.json, sin el motor de la app.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {AMBITOS, scopeOf, inAmbito} from '../../../core/harvest/program.js';
const E = createRequire(import.meta.url)('../../../core/imports/operational-import.js'), read = p => fs.readFileSync(new URL('../js/' + p, import.meta.url), 'utf8');
const near = (a, b, what = '') => assert.ok(Math.abs(a - b) < 0.011, `${what}: ${a} ≠ ${b}`), UX = read('maestro-ux.js');
const block = (start, end) => { const i = UX.indexOf(start), j = UX.indexOf(end, i); assert.ok(i >= 0 && j > i, start); return UX.slice(i, j); };

/* ---------- El Maestro publicado, con el motor de Cronológico y la capa de cosecha de verdad ---------- */
const listeners = {}, fire = type => (listeners[type] || []).forEach(f => f({type})), store = new Map(), local = new Map();
const host = {dataset: {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}}, selects = {}; let asked = false;   // la capa toma su panel al cargar; después no hay pantalla que dibujar
Object.assign(globalThis, {window: globalThis, MutationObserver: class { observe() {} }, BroadcastChannel: class {}, CASUR_OPERATIONAL_IMPORT: E,
  document: {getElementById: id => id === 'cronoContent' ? asked ? null : (asked = !!window.CASUR_ESTIMATE_PERIOD, host) : selects[id] || null, querySelector: () => null, addEventListener: (t, f) => (listeners[t] ||= []).push(f), dispatchEvent: e => (listeners[e.type] || []).forEach(f => f(e))},
  addEventListener: (t, f) => (listeners['window:' + t] ||= []).push(f), sessionStorage: {getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v))}, localStorage: {getItem: k => local.get(k) ?? null, setItem: (k, v) => local.set(k, v)}});
globalThis.CRONO_DATA = JSON.parse(fs.readFileSync(new URL('../data/cronologico.json', import.meta.url), 'utf8'));
vm.runInThisContext(read('casur-enhancements.js')); vm.runInThisContext(block('window.CASUR_AMBITO = ', '/* Fase 1: presentation adapter.')); vm.runInThisContext(block('window.CASUR_SCREEN_WORDS = ', '(() => {\n  const words = window.CASUR_LOT_WORDS')); vm.runInThisContext(UX.slice(UX.indexOf('window.CASUR_ESTIMATE_PERIOD = ')));
await import('../js/harvest-layer.js');
const settle = async (ok, what) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 10)); assert.ok(ok(), what); };
await settle(() => window.CASUR_DECEMBER?.hasPlan(), 'la capa de cosecha leyó el plan incorporado');
const D = window.CASUR_DECEMBER, P = window.CASUR_ESTIMATE_PERIOD, rows = CRONO_DATA.producers.flatMap(p => p.details), codes = key => rows.filter(r => CASUR_AMBITO.has(r.zona, key)).map(r => String(r.codLote)), refs = key => Object.fromEntries(D.references(codes(key), {farms: null, zone: key}).map(r => [r.key, r]));
const CONTROL = {
  '1-Sur': {octubre: [230, 1900.30, 136159.82, 71.65], optimista: [230, 1900.30, 146219.08, 76.95]}, '2-Centro': {octubre: [228, 2490.02, 147651.81, 59.30], optimista: [228, 2490.02, 158748.01, 63.75]}, '3-Norte': {octubre: [284, 3152.32, 188741.94, 59.87], optimista: [284, 3152.32, 200358.94, 63.56]},
  '5-Productores': {octubre: [204, 1559.04, 89104.70, 57.15], optimista: [204, 1559.04, 92562.37, 59.37], diciembre: [193, 1450.00, 75014.63, 51.73]},
  CASUR: {octubre: [742, 7542.64, 472553.57, 62.65], optimista: [742, 7542.64, 505326.03, 67.00]}, '': {octubre: [946, 9101.68, 561658.27, 61.71], optimista: [946, 9101.68, 597888.40, 65.69]}};

test('ámbitos: los mismos en Maestro y Cosecha, con cualquier forma de escribir la zona', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(CASUR_AMBITO.GROUPS)), JSON.parse(JSON.stringify(AMBITOS)));
  for (const z of ['1-Sur', '1-ZONA SUR', '2-Centro', '3-Norte', '5-Productores', '5-PRODUCTORES', '7-ZONA TISMA', '0-MAQUILA', '']) { const zone = z.replace(/ZONA /, ''), own = CASUR_AMBITO.of(z); assert.equal(own, inAmbito({zone}, 'productores') ? 'productores' : inAmbito({zone}, 'casur') ? 'casur' : null, z); }
  assert.ok(CASUR_AMBITO.has('3-Norte', 'CASUR') && !CASUR_AMBITO.has('5-Productores', 'CASUR') && CASUR_AMBITO.has('5-Productores', '') && !CASUR_AMBITO.has('1-Sur', '2-Centro')); assert.equal(scopeOf({zone: '5-Productores', plan: {category: 'Caña Intercambio'}}), 'intercambio');
});
for (const [key, want] of Object.entries(CONTROL)) test(`cifras publicadas de ${CASUR_AMBITO.name(key)}: octubre, optimista${want.diciembre ? ' y diciembre' : '; diciembre no se ofrece ni se completa'}`, () => {
  const r = refs(key); assert.equal(D.references(codes(key), {farms: null, zone: key})[0].key, 'octubre', 'la oficial va primero');
  for (const [ref, [lots, area, tons, tch]] of Object.entries(want)) { assert.equal(r[ref].lots, lots, ref); near(r[ref].area, area, ref); near(r[ref].tons, tons, ref); assert.equal(r[ref].tch.toFixed(2), tch.toFixed(2)); near(r[ref].tch, r[ref].tons / r[ref].area, 'TCH = toneladas ÷ área'); }
  assert.equal('diciembre' in r, !!want.diciembre); assert.equal(D.covers(codes(key), {farms: null, zone: key}), !!want.diciembre); for (const k of ['oficial', 'plan', 'consolidado', 'ajuste']) assert.equal(k in r, false, k);
  // El mismo total que calcula el motor de Cronológico, que es el que muestran Resumen, Zonas y los informes.
  const s = CASUR_CRONO_PARTICIPATION.summary(rows.filter(x => CASUR_AMBITO.has(x.zona, key))); near(s.estimateTons, want.octubre[2], 'motor'); assert.equal(s.estimateLots, want.octubre[0]);
});
test('los ámbitos son una partición: Productores más CASUR da Todo CASUR, sin caña de intercambio', () => {
  for (const ref of ['octubre', 'optimista']) for (const f of ['lots', 'area', 'tons']) near(refs('5-Productores')[ref][f] + refs('CASUR')[ref][f], refs('')[ref][f], ref + ' ' + f);
  const e = D.exchange(), u = D.unplanned(); assert.equal(e.lots, 50); near(e.area, 551.44); near(e.tons, 49689.08); assert.equal(u.lots, 62); near(u.area, 621.40); near(u.tons, 40989.05); assert.equal(D.unplanned(codes('3-Norte')).lots, 62); assert.equal(D.unplanned(codes('5-Productores')), null);
});
test('diciembre se compara con octubre solo en los lotes que tienen los dos', () => {
  const list = D.references(codes('5-Productores'), {farms: null, zone: '5-Productores'}), r = refs('5-Productores'); near(list.compare.published.tons, 85599.50); near(list.compare.december.tons, 75014.63); assert.deepEqual(list.fresh, ['09A']); assert.equal(r.mismos.lots, 192); assert.equal(D.lot('609A').tons, 114.5);
});
test('lote 88001: cada referencia dice lo suyo y el plan, que tiene otras cifras, solo programa', () => {
  const r = Object.fromEntries(D.references(['88001']).map(x => [x.key, [x.area, x.tch, Math.round(x.tons * 100) / 100]])); assert.deepEqual([r.octubre, r.optimista, r.diciembre], [[4.57, 35, 159.95], [4.57, 37, 169.09], [4.57, 20, 91.4]]);
  const p = D.plan('88001'); assert.deepEqual([p.day, p.week.week, p.cutType, p.tch], ['2026-12-24', 1, 'Manual', 37]); const row = rows.find(x => x.codLote === '88001'); assert.equal(row.plan.date.iso, '2026-12-11', 'la fecha del aforo es otra: por eso la fecha sale siempre del plan');
  P.setView('optimista'); assert.deepEqual(D.plan('88001'), p); P.setView('diciembre'); assert.deepEqual(D.plan('88001'), p, 'cambiar la referencia no mueve la programación'); P.setView('octubre');
});
test('el plan de cosecha conserva sus fechas: 884 lotes con estimado programados por mes y 62 sin programar', () => {
  const months = {}; for (const r of rows.filter(x => E.participation(x).usable)) { const k = D.plan(r.codLote)?.day?.slice(0, 7) || 'sin'; months[k] = (months[k] || 0) + 1; } assert.deepEqual(months, {'2026-12': 97, '2027-01': 181, '2027-02': 169, '2027-03': 211, '2027-04': 226, sin: 62});
});

/* ---------- Referencia a la vista ---------- */
const zone = z => { selects.cronoZoneSelect = {value: z}; };
test('al abrir es la oficial; la elección se comparte con Cosecha en la pestaña y no toca nada guardado', () => {
  store.clear(); assert.equal(P.view(''), 'octubre'); assert.equal(P.view('zona'), 'octubre'); P.setView('optimista'); assert.equal(store.get('casur-referencia'), 'optimista'); assert.equal(P.view(''), 'optimista'); zone('5-Productores'); P.setView('diciembre'); assert.equal(store.get('casur-referencia'), 'dic', 'la clave que usa Cosecha'); assert.equal(P.view('zona'), 'diciembre');
  let seen = null; document.addEventListener('casur-estimate-view', e => { seen = e.detail?.reference; }); store.set('casur-referencia', 'optimista'); (listeners['window:storage'] || []).forEach(f => f({key: 'casur-referencia'})); assert.equal(seen, 'optimista', 'lo que se elige en Cosecha llega al Maestro'); assert.equal(P.view('zona'), 'optimista');
  store.set('casur-referencia', 'plan'); assert.equal(P.view('zona'), 'octubre', 'un valor desconocido no elige nada'); store.clear(); assert.equal(P.view('zona'), 'octubre', 'una pestaña nueva abre con la oficial'); assert.equal(local.size, 0);
});
test('diciembre se elige solo con un ámbito de productores; en los demás se ve la oficial y se dice por qué', () => {
  store.clear(); P.setView('diciembre'); for (const z of ['', 'CASUR', '1-Sur', '2-Centro', '3-Norte']) { zone(z); assert.equal(P.view('zona'), 'octubre', z); assert.deepEqual(P.options('zona'), ['octubre', 'optimista']); assert.equal(P.choices('zona').find(o => o.key === 'diciembre').off, 'Solo Productores'); }
  assert.equal(P.view('resumen'), 'octubre', 'el Resumen es de Todo CASUR'); zone('5-Productores'); assert.equal(P.view('zona'), 'diciembre', 'la elección no se pierde'); assert.deepEqual(P.options('zona'), ['octubre', 'optimista', 'diciembre']); store.clear();
});
test('rótulos: solo octubre se llama oficial, y el encabezado del informe dice la estimación y su fecha', () => {
  assert.deepEqual(['octubre', 'optimista', 'diciembre'].map(P.name), ['Oficial', 'Optimista', 'Reestimado Dic.']); assert.equal(P.caption('octubre'), 'Oficial · 12-Oct-2026'); assert.equal(P.caption('optimista'), 'Optimista · No oficial'); assert.equal(P.caption('diciembre'), 'Reestimado Dic. · No oficial');
  assert.match(P.origin('octubre'), /^Estimación oficial de la zafra 26\/27: aforo del 12-Oct-2026\./); for (const k of ['optimista', 'diciembre']) assert.match(P.origin(k), /No oficial/); assert.match(P.origin('diciembre'), /el resto no se completa/);
  assert.equal(P.report(), 'Estimación Z26/27: octubre · 12-Oct-2026'); assert.equal(P.report(['optimista']), 'Estimación Z26/27: octubre · 12-Oct-2026 · optimista aparte'); assert.equal(P.report(['optimista', 'diciembre']), 'Estimación Z26/27: octubre · 12-Oct-2026 · optimista aparte · diciembre aparte');
});
test('informes: las alternativas se suman solo si se marcan, para ese ámbito, y diciembre solo con productores', () => {
  zone('5-Productores'); assert.deepEqual([P.includes('zona'), P.includes('zona', 'optimista')], [false, false]); P.include('zona', true); P.include('zona', true, 'optimista'); assert.deepEqual([P.includes('zona'), P.includes('zona', 'optimista')], [true, true]); assert.equal(P.view('zona'), 'octubre', 'marcar no cambia la pantalla');
  zone('1-Sur'); assert.deepEqual([P.includes('zona'), P.includes('zona', 'optimista')], [false, false], 'en otra zona vuelven a quedar afuera'); P.include('zona', true); assert.equal(P.includes('zona'), false, 'ni forzándolo entra diciembre fuera de productores'); P.include('zona', false); P.setView('optimista'); assert.equal(P.includes('zona', 'optimista'), false, 'lo que se mira no decide el informe'); store.clear();
});

/* ---------- Textos ---------- */
test('ninguna pantalla ni informe del Maestro vuelve a llamar oficial al plan ni completa diciembre', () => {
  const code = ['maestro-ux.js', 'harvest-layer.js', 'report-models.js'].map(read).join('\n').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, ''); for (const re of [/plan oficial/i, /consolidado'/, /hasOfficial/, /key === 'oficial'/, /ref ?=== ?'oficial'/, /motor oficial/i, /estimado utilizable'/, /generación efectiva/i, /CRONO_DATA\.global\.tch, zafra/, /\((BE|BF|AD\/AE)\)'/, /General CASUR/]) assert.doesNotMatch(code, re);
  assert.doesNotMatch(read('release-info.js'), /'Cron '/, 'la fecha del paquete de datos no va en la cabecera');
});
test('textos de pantalla: se traduce la jerga y nunca se oculta lo que falta', () => {
  const W = CASUR_SCREEN_WORDS; assert.equal(W('Fuente Rto: KATM'), null); assert.equal(W('Est. 26/27'), 'TCH oficial 26/27'); assert.equal(W('Geometrías oficiales CASUR · EPSG:4326 · vista por finca, encuadres independientes.'), null); assert.equal(W('3 lotes del inventario cargado sin geometría.'), '3 lotes sin polígono.'); assert.equal(W('Km pond. vigente'), 'Distancia (km)');
  for (const t of ['Parcial · 82.10% cobertura', 'Ordenado de mayor caída a mejor recuperación.', 'Finca Km 40', '2 lotes sin polígono', 'Revisar con Programación: 4.00 meses', 'Área última zafra: 10.00 ha']) assert.equal(W(t), t); assert.match(W('El polígono pertenece a la referencia histórica, pero este lote no figura en el Cronológico vigente.'), /ya no está en el Maestro/);
});

/* ---------- Una generación sin plan ni diciembre: va al final porque reemplaza los datos ---------- */
test('sin plan ni reestimado incorporados: la misma oficial y el mismo optimista, sin diciembre y con la fecha del aforo', async () => {
  delete CRONO_DATA.harvest; fire('casur-crono-effective-change'); await settle(() => !D.hasPlan(), 'se volvió a leer'); const r = refs(''); near(r.octubre.tons, 561658.27); near(r.optimista.tons, 597888.40); assert.deepEqual(Object.keys(refs('5-Productores')), ['octubre', 'optimista']); assert.equal(D.covers(), false); assert.equal(D.plan('88001'), null); assert.equal(D.exchange(), null); assert.equal(D.unplanned(), null);
  assert.deepEqual(P.choices('zona').map(o => o.key), ['octubre', 'optimista']); assert.equal(P.report(), 'Estimación Z26/27: octubre · 12-Oct-2026');
});
test('la zafra pasada es toneladas ÷ área de los lotes con dato: un 0 del Maestro es un faltante, no un rendimiento', () => {
  vm.runInThisContext(block('window.CASUR_PREVIOUS = ', 'window.CASUR_AMBITO = ')); globalThis.APP_DATA = {lotCompact: [['A1', '1-Sur', '1-ZONA SUR', '', '', '', '', '', '1', 'F', '01', [[2425, 9, 900, 100], [2526, 4, 200, 50]]], ['A2', '', '1-ZONA SUR', '', '', '', '', '', '1', 'F', '02', [[2526, 6, 540, 90]]], ['A3', '', '1-ZONA SUR', '', '', '', '', '', '1', 'F', '03', [[2425, 5, 100, 20]]], ['M', '', '0-MAQUILA', '', '', '', '', '', '1', 'F', '09', [[2526, 10, 10, 1]]]]};
  const lot = (code, tch, area = 5, extra = {}) => ({codLote: code, tch, area, inventoryArea: area, sourcePresence: 'present', ...extra}), P = CASUR_PREVIOUS, on = {classification: 'Molienda', destino: 'Molienda', participatesMilling: true}, rows = [lot('A1', 50, 5, on), lot('A2', 0, 5, on), lot('A3', 0, 5, on), lot('M', 1, 5, on)];
  const f = P.of(rows); near(f.tch, 740 / 10, '200 + 540 t en 10 ha; ni el lote sin dato ni la maquila'); assert.equal(f.lots, 2); assert.equal(P.lot(rows[0]), 50, 'manda el del Maestro'); assert.equal(P.lot(rows[1]), 90, 'si el Maestro trae 0, el del Histórico'); assert.equal(P.lot(rows[2]), null, 'sin dato, no cero'); assert.deepEqual([P.status(null), P.status(44.99), P.status(70), P.tone(null)], ['Sin dato', 'Crítico', 'Alto', 'warn']);
  assert.equal(P.of([lot('A3', 0, 5, on)]).tch, null); delete globalThis.APP_DATA;
});
