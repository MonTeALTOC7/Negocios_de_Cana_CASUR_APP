/* Primera instalación: el worker toma el control de una página de Visitas a mitad de su carga, con el bundle sin preparar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
const read = f => readFileSync(new URL('../' + f, import.meta.url)), script = read('sw.js').toString(), manifest = JSON.parse(read('core/versions/runtime-assets.json')), root = 'https://casur.test/';
async function harness({url = root + 'modules/visitas/index.html#/datos', serve = f => new Response(read(f))} = {}) {
  const stores = new Map(), handlers = {}, asked = [], state = {serve};
  const caches = {keys: async () => [...stores.keys()], delete: async n => stores.delete(n), async open(n) { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n); return {keys: async () => [...m.keys()].map(u => ({url: u})), match: async k => m.get(String(k.url || k))?.clone(), put: async (k, v) => { m.set(String(k.url || k), v.clone()); }}; }};
  const self = {addEventListener: (t, f) => { handlers[t] = f; }, registration: {scope: root}, location: {origin: root.slice(0, -1)}, clients: {get: async id => id === 'pagina' ? {id, url} : undefined, matchAll: async () => [], claim: async () => {}}};
  const ctx = vm.createContext({self, URL, Response, Headers, TextEncoder, Uint8Array, AbortController, MessageChannel, crypto: webcrypto, caches, setTimeout, clearTimeout, console,
    fetch: async input => { const f = new URL(input).pathname.slice(1); asked.push(f); return f === 'core/versions/runtime-assets.json' ? new Response(JSON.stringify(manifest)) : state.serve(f); }});
  vm.runInContext(script, ctx); let p; handlers.install({waitUntil: x => { p = x; }}); await p; asked.length = 0;
  const get = async (file, {clientId = 'pagina', mode = 'cors'} = {}) => { let r; handlers.fetch({clientId, request: {method: 'GET', mode, url: root + file}, respondWith: x => { r = x; }}); return r; };
  return {get, asked, stores, state};
}
const APP = 'modules/visitas/js/app.js', GEO = 'shared/geo/geo-map.js';

test('la página que ya estaba cargando recibe cada archivo, verificado, sin descargar el módulo entero', async () => {
  const h = await harness(), before = [...h.stores.keys()];
  for (const f of [APP, GEO]) { const r = await h.get(f + '?v=1'); assert.equal(r.status, 200); assert.equal(await r.text(), read(f).toString()); }
  assert.deepEqual(h.asked, [APP, GEO]);
  assert.deepEqual([...h.stores.keys()].filter(n => !before.includes(n)).filter(n => n.includes('bundle_stage')), [], 'no se guarda ni se da por preparado');
});
test('un archivo de otra versión, ausente o sin red nunca se entrega; se puede reintentar', async () => {
  for (const serve of [() => new Response('otra versión'), () => new Response('x', {status: 404}), () => { throw Error('sin red'); }]) {
    const h = await harness(); h.state.serve = serve; const r = await h.get(APP); assert.equal(r.status, 503); assert.match(await r.text(), /no preparado/);
    h.state.serve = f => new Response(read(f)); assert.equal((await h.get(APP)).status, 200);
  }
});
test('no abre la puerta a otras páginas ni a otros módulos', async () => {
  const other = await harness({url: root + 'modules/riego/index.html'}); assert.equal((await other.get(APP)).status, 503); assert.equal((await other.get(GEO)).status, 503);
  const h = await harness(); assert.equal((await h.get(manifest.bundles.riego[0])).status, 503); assert.equal((await h.get(APP, {clientId: 'desconocida'})).status, 503); assert.equal((await h.get(APP, {clientId: ''})).status, 503);
  assert.deepEqual([...other.asked, ...h.asked], []);
});
test('una página anclada a una versión anterior no recibe código de esta', async () => {
  const h = await harness(), old = {...manifest, releaseId: '1.0.0-anterior', appVersion: '1.0.0'};
  h.stores.set('casur_master_client_releases', new Map([[root + '__client__/pagina', new Response(JSON.stringify({version: '1.0.0', releaseId: old.releaseId}))]]));
  h.stores.get('casur_master_release_manifests').set(root + '__manifest__/' + old.releaseId, new Response(JSON.stringify(old)));
  assert.equal((await h.get(APP)).status, 503); assert.deepEqual(h.asked, []);
});
test('se entregan exactamente los bytes verificados, no el flujo de la caché', async () => {
  const h = await harness(), name = [...h.stores.keys()].find(n => n.includes('bundle_stage') && n.includes('_core_')), png = 'shared/assets/icons/icon-192.png', js = 'app.js', core = h.stores.get(name);
  const r = await h.get(png); assert.equal(r.status, 200); assert.deepEqual(Buffer.from(await r.arrayBuffer()), read(png));
  // Un flujo que al duplicarlo se lee bien y al entregarlo no: nunca llega a la página.
  const good = () => new Response(read(js)); core.set(root + js, {clone: () => ({status: 200, statusText: '', headers: new Headers({'content-encoding': 'gzip', 'content-type': 'text/javascript'}), clone: good, text: () => good().text(), body: new Response('cortado').body, arrayBuffer: () => new Response('cortado').arrayBuffer()})});
  assert.equal((await h.get(js)).status, 503);
  core.set(root + js, new Response(read(js), {headers: {'content-encoding': 'gzip', 'content-length': '3', 'content-type': 'text/javascript'}})); const ok = await h.get(js);
  assert.deepEqual([ok.status, ok.headers.get('content-type'), ok.headers.get('content-encoding'), ok.headers.get('content-length')], [200, 'text/javascript', null, null]); assert.equal(await ok.text(), read(js).toString());
});
