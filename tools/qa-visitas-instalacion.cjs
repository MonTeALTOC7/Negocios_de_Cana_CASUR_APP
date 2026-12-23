/* Primera instalación de Visitas con dos pestañas, sin depender del azar: el servidor retiene archivos para que el worker tome
   el control justo a mitad de la carga de la segunda. Navegador aislado; sin datos reales.
   Uso: node tools/qa-visitas-instalacion.cjs x OUT_DIR [CARPETA_A_SERVIR]  (con la carpeta de una versión anterior, reproduce la falla) */
const http = require('http'), fs = require('fs'), path = require('path'), {chromium} = require('playwright');
const root = path.resolve(process.argv[4] || path.join(__dirname, '..')), out = process.argv[3]; if (!out) throw Error('Uso: node tools/qa-visitas-instalacion.cjs x OUT_DIR [CARPETA]'); fs.mkdirSync(out, {recursive: true});
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.geojson': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png'};
const gate = () => { let open; const wait = new Promise(r => { open = r; }); return {wait, open}; };
let g, down = false;
const server = http.createServer(async (req, res) => {
  const file = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\//, '').replace(/(^|\/)$/, '$1index.html'), page = req.headers['sec-fetch-dest'] === 'script';
  if (down) return req.socket.destroy();
  if (file === 'core/versions/runtime-assets.json') await g.install.wait;                                       // el worker no termina de instalarse…
  if (g.second && page && file === 'modules/visitas/js/app.js') { g.asked.open(); await g.app.wait; }            // …hasta que la 2.ª pestaña está a medio cargar
  if (!page && file.startsWith('modules/visitas/vendor/')) await g.bundle.wait;                                  // y el módulo sigue sin prepararse
  fs.readFile(path.join(root, file), (e, b) => { res.writeHead(e ? 404 : 200, {'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'}); res.end(e ? '' : b); });
});
const results = [], check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} · ${n}${ok ? '' : ' · ' + d}`); };
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const V = `http://127.0.0.1:${server.address().port}/modules/visitas/`, browser = await chromium.launch();
  const ready = (p, t) => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: t}).then(() => true, () => false);
  for (const [name, viewport] of [['pc', {width: 1536, height: 900}], ['móvil', {width: 390, height: 844}]]) {
    g = {install: gate(), asked: gate(), app: gate(), bundle: gate(), second: false}; down = false;
    const ctx = await browser.newContext({viewport}), A = await ctx.newPage(), B = await ctx.newPage(), bad = [], errors = [];
    B.on('response', r => { if (r.status() >= 400 && /\.(js|css)$/.test(new URL(r.url()).pathname)) bad.push(r.status() + ' ' + new URL(r.url()).pathname); }); B.on('pageerror', e => errors.push(e.message));
    await A.goto(V); check(name + ' · la primera pestaña abre', await ready(A, 20000));
    g.second = true; await B.goto(V + '#/datos', {waitUntil: 'commit'}); await g.asked.wait; const free = await B.evaluate(() => !navigator.serviceWorker.controller);
    g.install.open(); await B.waitForFunction(() => !!navigator.serviceWorker.controller, null, {timeout: 20000}); g.app.open();
    const ok = await ready(B, 15000), marked = await B.evaluate(async () => (await (await caches.open('casur_master_bundle_meta')).keys()).some(r => r.url.endsWith('/visitas')));
    check(name + ' · el worker tomó el control a mitad de la carga, con el módulo sin preparar', free && !marked, JSON.stringify({free, marked}));
    check(name + ' · la segunda pestaña termina de abrir', ok, (await B.evaluate(() => document.body.innerText.slice(0, 80))).replace(/\s+/g, ' ')); check(name + ' · sin archivos rechazados ni errores', !bad.length && !errors.length, bad.slice(0, 3).concat(errors).join(' | '));
    g.bundle.open(); const off = await A.waitForFunction(() => window.CASUR_VISITAS_OFFLINE, null, {timeout: 40000}).then(h => h.jsonValue(), () => 'timeout'); check(name + ' · después el módulo queda preparado', off === 'ready', String(off));
    down = true; await B.reload().catch(() => {}); check(name + ' · y abre sin conexión', await ready(B, 20000)); await B.screenshot({path: path.join(out, name + '.png')}); await ctx.close();
  }
  await browser.close(); server.close(); server.closeAllConnections(); const n = results.filter(Boolean).length; console.log(`\n${n}/${results.length} ${n === results.length ? 'PASS' : 'FAIL'}`); process.exit(n === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
