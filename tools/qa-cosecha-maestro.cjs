// Cosecha integrada en el Maestro, con sincronización entre una computadora y un teléfono.
// Levanta una copia del sitio con el servicio de sincronización apuntando a un servidor LOCAL (PostgreSQL efímero con la migración
// propuesta de Cosecha) y recorre, con service worker: menú, navegación, datos que llegan solos, decisiones, conflictos, uso sin
// conexión, mapa y reportes. Los lotes se eligen del Maestro publicado (para tener polígono); todo valor de plan, diciembre y
// báscula es inventado. No toca ningún servicio externo.
// Uso: node tools/qa-cosecha-maestro.cjs SALIDA     (NODE_PATH con playwright; requiere PostgreSQL 16 y npm ci --prefix infra/visitas)
const {chromium} = require('playwright'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict'), vm = require('vm'), {execFileSync} = require('child_process');
const root = path.resolve(__dirname, '..'), out = path.resolve(process.argv[2] || '/tmp/qa-cosecha-maestro'); fs.mkdirSync(out, {recursive: true});
const MIME = {html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', geojson: 'application/json', webmanifest: 'application/manifest+json'};
let onFail = async () => {};
/** Finaliza la cosecha por la hoja de cierre: confirma el área que propone (o la que se estaba escribiendo) y guarda. */
const fin = async page => { await page.locator('[data-act=finalizar]').first().click(); await page.waitForSelector('form[data-form=finalizar] [data-confirm]'); await page.click('form[data-form=finalizar] [data-confirm]'); await page.waitForSelector('dialog.co-sheet', {state: 'detached'}); };
const results = [], check = async (name, fn) => { try { await fn(); results.push(true); console.log(`PASS · ${name}`); } catch (e) { results.push(false); console.log(`FAIL · ${name} ·`, String(e.message).split('\n').slice(0, 5).join(' ')); await onFail(results.length).catch(() => {}); } };
const maestroReady = () => !!window.CASUR_PRODUCTION_READY && !!window.CASUR_VISUAL_EXPORT && !document.documentElement.classList.contains('casur-booting') && !!window.CASUR_CANCEL_UPDATE_CONTEXT && !!window.CASUR_COSECHA && window.CASUR_MODULE_BRIDGE?.cosecha === true;
(async () => {
  const F = await import(path.join(root, 'tests/cosecha-sinteticos.mjs')), E = await import(path.join(root, 'infra/cosecha/dev/emulador.mjs'));
  globalThis.window = globalThis; vm.runInThisContext(fs.readFileSync(path.join(root, 'modules/cosecha/vendor/xlsx.bundle.js'), 'utf8')); const X = globalThis.XLSX;
  const xlsx = (name, sheets) => ({name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: F.toXlsx(sheets, X)});
  const db = await E.startDatabase({port: 54381}), api = await E.startApi({dbUrl: db.url, port: 54382});
  // Copia del sitio con el servicio activado: es exactamente el cambio que haría la activación (una línea de configuración).
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-cosecha-sitio-'));
  for (const n of ['index.html', 'app.js', 'sw.js', 'manifest.webmanifest', 'core', 'modules', 'shared', 'master', 'private']) if (fs.existsSync(path.join(root, n))) fs.cpSync(path.join(root, n), path.join(site, n), {recursive: true});
  // El sitio de prueba es un Maestro sin plan incorporado: el plan y diciembre inventados se cargan desde un equipo.
  for (const [f, b] of require('./qa-sin-plan.cjs')(root)) fs.writeFileSync(path.join(site, path.relative(root, f)), b);
  // Las tres fincas de la prueba llevan nombre inventado en toda la copia: las capturas no muestran nombres del Maestro junto a cifras inventadas.
  const crono = JSON.parse(fs.readFileSync(path.join(root, 'modules/produccion/data/cronologico.json'), 'utf8')), geo = JSON.parse(fs.readFileSync(path.join(root, 'shared/geo/data/manifest.json'), 'utf8')), hasGeo = c => Object.hasOwn(geo.lotIndex, String(c).toUpperCase());
  const count = new Map(); for (const q of crono.producers) count.set(q.name, (count.get(q.name) || 0) + 1);
  const farms = crono.producers.filter(q => q.zone === '5-Productores' && count.get(q.name) === 1 && q.name.length >= 12 && !crono.producers.some(o => o !== q && o.name.includes(q.name))).map(q => ({code: String(q.code), real: q.name, lots: q.details.filter(d => d.forecast?.tch > 0 && d.area > 1 && /^\d\d$/.test(d.suerte) && hasGeo(d.codLote)).slice(0, 4).map(d => ({lot: d.suerte, code: String(d.codLote), area: d.area, tch: d.forecast.tch}))})).filter(q => q.lots.length === 4).slice(0, 3);
  assert.equal(farms.length, 3, 'el Maestro publicado no tiene tres fincas de productores con cuatro lotes con polígono');
  const NAMES = ['Finca Prueba Uno', 'Finca Prueba Dos', 'Finca Prueba Tres']; farms.forEach((q, i) => { q.name = NAMES[i]; F.FARMS[q.code] = NAMES[i]; });
  const sha = b => require('crypto').createHash('sha256').update(b).digest('hex'), data = path.join(site, 'modules/produccion/data'), integrity = JSON.parse(fs.readFileSync(path.join(data, 'integrity.json'), 'utf8'));
  for (const f of [...Object.keys(integrity.files).map(n => path.join(data, n)), path.join(site, 'modules/produccion/index.html')]) { let s = fs.readFileSync(f, 'utf8'); for (const q of farms) s = s.split(q.real).join(q.name); fs.writeFileSync(f, s); }
  for (const n of Object.keys(integrity.files)) integrity.files[n] = sha(fs.readFileSync(path.join(data, n))); fs.writeFileSync(path.join(data, 'integrity.json'), JSON.stringify(integrity, null, 2) + '\n');
  fs.mkdirSync(path.join(site, 'tools')); fs.copyFileSync(path.join(root, 'tools/runtime-assets.mjs'), path.join(site, 'tools/runtime-assets.mjs'));
  fs.writeFileSync(path.join(site, 'core/harvest/sync-config.js'), `export const SYNC = {url: '${api.url}', key: '${api.key}'};\n`);
  execFileSync('node', ['tools/runtime-assets.mjs', '--write'], {cwd: site, stdio: 'pipe'});
  const server = http.createServer((q, r) => { let f = path.join(site, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': MIME[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-cache'}); r.end(b); }); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch(), errors = [];
  const local = u => u.origin === new URL(base).origin || u.origin === api.url;
  async function device(name, width, height) {
    const ctx = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1, timezoneId: 'America/Managua', hasTouch: width < 700, acceptDownloads: true});
    await ctx.route(u => !local(u), r => r.abort()); const p = await ctx.newPage(); p.setDefaultTimeout(30000); p.on('pageerror', e => errors.push(`${name}: ${e.message} ${String(e.stack || '').split('\n').slice(1, 3).join(' ').replace(/http:\/\/127\.0\.0\.1:\d+\//g, '')}`)); p.on('dialog', d => d.accept());
    const frame = async (part, ready) => { for (let i = 0; i < 200; i++) { const f = p.frames().find(f => f.url().includes(part)); if (f) try { if (await f.evaluate(ready)) return f; } catch { /* todavía carga */ } await p.waitForTimeout(250); } throw Error(`${name}: no abrió ${part}`); };
    const d = {name, width, ctx, p, frame,
      maestro: () => frame('modules/produccion/', maestroReady), cosecha: () => frame('modules/cosecha/', () => !!document.documentElement.dataset.ready),
      async start() { await p.goto(base); await p.waitForFunction(() => !!navigator.serviceWorker?.controller, null, {timeout: 90000}); },
      /** Abre Cosecha por el camino real: Maestro de Lotes → Cosecha. */
      async open(route = '#/hoy') { if (!p.frames().some(f => f.url().includes('modules/produccion/'))) { await p.goto(base + '#/modulo/produccion'); } const m = await d.maestro(), old = p.frames().find(f => f.url().includes('modules/cosecha/')); if (old) await old.evaluate(() => { delete document.documentElement.dataset.ready; }).catch(() => {}); await m.evaluate(r => { CASUR_CANCEL_UPDATE_CONTEXT(); CASUR_COSECHA.open(r); }, route); const c = await d.cosecha(); await c.waitForFunction(r => location.hash === r && document.documentElement.dataset.ready === r.split(/[/?]/)[1], route); return c; },
      async sync() { const c = await d.cosecha(); return c.evaluate(() => window.CASUR_COSECHA_SYNC()); },
      async signIn(who) { const c = await d.open('#/datos'); await c.fill('form[data-form=sesion] [name=email]', E.USERS[who].email); await c.fill('form[data-form=sesion] [name=password]', db.passwords[who]); await c.click('form[data-form=sesion] .co-btn--main'); await c.waitForFunction(() => document.documentElement.dataset.sync === 'ok' && location.hash === '#/hoy'); return c; },
      shot: file => p.screenshot({path: path.join(out, file)}),
      wide: async f => { const [a, b] = await f.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(a <= b + 1, `${name}: desborda ${a} > ${b}`); }};
    return d;
  }
  const pc = await device('computadora', 1280, 860), tel = await device('teléfono', 390, 844);
  onFail = async n => { for (const d of [pc, tel]) await d.shot(`fallo-${n}-${d.width}.png`); };
  const serverCount = async () => (await db.db.query('select count(*)::int n from cosecha.registros')).rows[0].n;

  // Lotes con polígono, del Maestro publicado: tres fincas de productores con cuatro lotes cada una. Los nombres se reemplazan.
  const all = farms.flatMap((q, i) => q.lots.map((l, k) => ({...l, farm: q.code, name: q.name, week: 1 + i + k, front: 'F' + (1 + (i + k) % 3), dic: Math.round(l.tch * (0.86 + 0.05 * k)), cut: k % 2 ? 'CORTE MANUAL' : 'CORTE MECANICO'}))), A = all[0], B = all[1];
  const book = F.operativo([])[0], dicRows = all.map(l => { const r = F.operativo([[Number(l.farm), l.lot, l.code, l.area, l.tch, l.area, l.dic, 'Molienda', l.front, l.week]])[0].rows[3]; r[2] = l.name; r[7] = `${l.name} (CODIGO: ${l.farm})`; r[21] = l.cut; return r; });
  const plan = F.plan(); plan.length = 1; const tpl = plan[0].rows[4]; plan[0].rows = [...plan[0].rows.slice(0, 4), ...all.map(l => { const r = tpl.slice(); Object.assign(r, {0: l.week, 2: l.front, 3: l.front + '.1', 4: l.code, 5: l.name, 7: 'Productores', 9: l.area, 10: Math.round(l.tch), 11: Math.round(l.area * Math.round(l.tch) * 100) / 100, 12: l.cut === 'CORTE MANUAL' ? 'Manual' : 'Mecánico'}); r[1] = tpl[1] + (l.week - tpl[0]) * 7; return r; })];
  const tickets = (list, from) => list.flatMap((l, i) => [0, 1].map(k => [from + i * 2 + k, `2026-12-2${2 + i % 3}`, `0${7 + k}:${10 + i}`, l.farm, l.lot, 'JCPRU0' + (1 + k), 24 + i + k * 3.5]));
  const T1 = tickets(all.slice(0, 4), 7001), T2 = [...T1, ...tickets(all.slice(4, 6), 7101)];
  const loadFiles = async (c, files, kinds) => { await c.setInputFiles('[data-files]', files); for (const k of kinds) { if (k === 'bascula') { await c.waitForSelector('form[data-form=bascula]'); await c.check('[name=confirmed]'); await c.click('form[data-form=bascula] .co-btn--main'); } else { await c.waitForFunction(x => document.querySelector('form[data-form]') && document.querySelector('#view').innerText.includes(x), k); await c.click('form[data-form] .co-btn--main'); } await c.waitForFunction(() => !document.querySelector('form[data-form=bascula],form[data-form=fuente],form[data-form=programa]') || true); await pc.p.waitForTimeout(300); } await c.waitForSelector('#view .co-hero'); };
  const received = c => c.evaluate(() => (document.querySelector('#view .co-hero__top strong')?.innerText || '').trim());
  let c, t;

  await pc.start(); await tel.start();
  await check('el menú principal ya no tiene tarjeta de Cosecha y el Maestro la ofrece en su navegación', async () => {
    for (const d of [pc, tel]) {
      assert.equal(await d.p.locator('[data-offline-module="cosecha"]').count(), 0); assert.equal(await d.p.locator('[data-rail-path="/modulo/cosecha"]').count(), 0);
      await d.p.locator('[data-offline-module="produccion"]').first().click(); const m = await d.maestro(); assert.equal(await m.locator('[data-maestro-tab="cosecha"]').count(), 1);
      if (d.width < 700) { await m.click('#maestroMenu'); await d.p.waitForTimeout(400); await d.shot('tel-01-menu-maestro.png'); } else await d.shot('pc-01-maestro.png');
      await m.locator('[data-maestro-tab="cosecha"]').click(); c = await d.cosecha(); assert.equal(await m.evaluate(() => document.body.dataset.maestroView), 'cosecha'); assert.equal(await c.evaluate(() => document.documentElement.dataset.en), 'maestro'); await d.wide(m); await d.wide(c);
    }
  });
  await check('un equipo nuevo ya tiene el plan del Maestro y no pide cargar archivos: ofrece iniciar sesión para la báscula', async () => {
    c = await tel.cosecha(); const text = await c.innerText('#view'); assert.match(text, /Iniciá sesión para recibir la báscula/); assert.match(text, /Octubre\s+89,104\.70 t/); assert.doesNotMatch(text, /Cargar archivos|Empezá cargando|\.xlsx/i); await c.click('.co-info'); assert.match(await c.innerText('dialog.co-sheet'), /Estimado del 12-Oct-2026, programación del 22-Nov-2026/); await c.click('dialog.co-sheet [data-close]'); assert.deepEqual(await c.$$eval('#nav a', l => l.map(a => a.textContent.trim())), ['Avance', 'Lotes', 'Programa', 'Mapa', 'Datos']); await tel.shot('tel-02-sin-sesion.png');
  });
  await check('la dirección anterior de Cosecha abre el Maestro en la vista Cosecha', async () => {
    await pc.p.goto(base + '#/inicio'); await pc.p.goto(base + '#/modulo/cosecha'); const m = await pc.maestro(); await pc.cosecha(); await m.waitForFunction(() => document.body.dataset.maestroView === 'cosecha');
    assert.equal(await pc.p.evaluate(() => location.hash), '#/modulo/produccion');
  });
  await check('recargar la página estando en Cosecha vuelve a Cosecha y a la misma pantalla, no al resumen', async () => {
    let k = await pc.cosecha(); await k.evaluate(() => { location.hash = '#/datos'; }); await k.waitForFunction(() => document.documentElement.dataset.ready === 'datos');
    await pc.p.reload(); const m = await pc.maestro(); await m.waitForFunction(() => document.body.dataset.maestroView === 'cosecha'); k = await pc.cosecha(); await k.waitForFunction(() => location.hash === '#/datos');
    assert.equal(await pc.p.evaluate(() => sessionStorage.getItem('casur_master_resume_view')), null, 'el recuerdo se usa una sola vez');
    // Fuera de Cosecha no se recuerda nada: el Maestro abre en su resumen, como siempre.
    await m.evaluate(() => document.querySelector('[data-maestro-tab="resumen"]').click()); await pc.p.reload(); const again = await pc.maestro(); await pc.p.waitForTimeout(800); assert.notEqual(await again.evaluate(() => document.body.dataset.maestroView), 'cosecha');
  });
  await check('una cuenta sin alta o con otra contraseña no entra y no deja sesión', async () => {
    c = await tel.open('#/datos'); for (const [who, pass, re] of [['sinAlta', db.passwords.sinAlta, /no está autorizada/], ['admin', 'equivocada', /no coinciden/]]) { await c.fill('[name=email]', E.USERS[who].email); await c.fill('[name=password]', pass); await c.click('form[data-form=sesion] .co-btn--main'); await c.waitForFunction(r => new RegExp(r).test(document.querySelector('#toast').innerText), re.source); }
    assert.equal(await c.locator('form[data-form=sesion]').count(), 1); assert.equal(await serverCount(), 0);
  });
  await check('la computadora inicia sesión y carga el plan, diciembre y la báscula una sola vez', async () => {
    c = await pc.signIn('admin'); assert.match(await c.innerText('#view'), /Falta el reporte de báscula/); assert.match(await c.innerText('#view'), /Octubre\s+89,104\.70 t/); c = await pc.open('#/cargar');
    await loadFiles(c, [xlsx('diciembre-inventado.xlsx', [{...book, rows: [...book.rows, ...dicRows]}]), xlsx('plan-inventado.xlsx', plan)], ['diciembre-inventado', 'plan-inventado']);
    c = await pc.open('#/cargar'); await loadFiles(c, [xlsx('bascula-inventada.xlsx', F.bascula(T1))], ['bascula']);
    await c.waitForFunction(() => document.documentElement.dataset.sync === 'ok'); const r = await pc.sync(); assert.equal(r.ok, true);
    assert.equal(await serverCount(), 3, 'dos archivos fuente y una carga de báscula'); c = await pc.open('#/hoy'); t = await received(c); assert.match(t, /\d/); await pc.wide(c); await pc.shot('pc-02-avance.png');
  });
  await check('el teléfono inicia sesión y recibe todo sin cargar ningún archivo', async () => {
    c = await tel.signIn('operador'); await c.waitForFunction(() => !/^0\.00/.test(document.querySelector('#view .co-hero__top strong')?.innerText || '0.00')); assert.equal(await received(c), t, 'mismas toneladas recibidas que en la computadora');
    const text = await c.innerText('#view'); assert.doesNotMatch(text, /\.xlsx|IndexedDB|Supabase|sha/i); await tel.wide(c); await tel.shot('tel-03-avance.png');
    c = await tel.open('#/programa'); assert.match(await c.innerText('#view'), /Semana/); await tel.shot('tel-04-programa.png');
    c = await tel.open('#/cargar'); assert.equal(await c.locator('[data-files]').count(), 0, 'operación no publica archivos'); assert.match(await c.innerText('#view'), /llega sola a este equipo/);
  });
  await check('una báscula nueva cargada en la computadora llega sola al teléfono', async () => {
    c = await pc.open('#/cargar'); await loadFiles(c, [xlsx('bascula-inventada-2.xlsx', F.bascula(T2))], ['bascula']); await pc.sync(); const now = await received(await pc.open('#/hoy')); assert.notEqual(now, t);
    const r = await tel.sync(); assert.equal(r.ok, true); assert.ok(r.got >= 1); c = await tel.open('#/hoy'); assert.equal(await received(c), now); t = now;
    assert.equal((await db.db.query(`select count(*)::int n from cosecha.registros where clase = 'loads'`)).rows[0].n, 2);
  });
  const lotId = `${A.farm}|${A.lot}`, lotB = `${B.farm}|${B.lot}`;
  await check('una decisión tomada en el teléfono aparece en la computadora', async () => {
    c = await tel.open('#/lote/' + encodeURIComponent(lotId)); await fin(c); await c.waitForFunction(() => document.querySelector('[data-act=finalizar]')?.getAttribute('aria-pressed') === 'true'); await tel.sync();
    await pc.sync(); c = await pc.open('#/lote/' + encodeURIComponent(lotId)); assert.equal(await c.getAttribute('[data-act=finalizar]', 'aria-pressed'), 'true'); assert.match(await c.innerText('#view'), /Finalizado/);
  });
  await check('sin conexión el teléfono sigue con lo último y lo decidido sale al volver la señal', async () => {
    await tel.ctx.setOffline(true); api.state.down = true; await tel.p.goto(base + '#/inicio'); await tel.p.reload(); c = await tel.open('#/hoy'); assert.equal(await received(c), t);
    c = await tel.open('#/lote/' + encodeURIComponent(lotB)); await c.fill('form[data-form=area] [name=ha]', '3.25'); await c.click('form[data-form=area] .co-btn--main'); await c.waitForFunction(() => /Área guardada/.test(document.querySelector('#toast').innerText));
    const off = await tel.sync(); assert.equal(off.ok, false); assert.equal(off.kind, 'red'); c = await tel.open('#/datos'); const text = await c.innerText('#sesion'); assert.match(text, /Sin conexión/); assert.match(text, /Por enviar desde este equipo\s*1/); await tel.shot('tel-05-sin-conexion.png');
    const before = await serverCount(); await tel.ctx.setOffline(false); api.state.down = false; const on = await tel.sync(); assert.equal(on.ok, true); assert.equal(on.sent, 1); assert.equal(await serverCount(), before + 1);
    await pc.sync(); c = await pc.open('#/lote/' + encodeURIComponent(lotB)); assert.equal(await c.inputValue('form[data-form=area] [name=ha]'), '3.25');
  });
  await check('dos áreas distintas decididas a la vez no se pisan: quedan por resolver y una persona elige', async () => {
    api.state.down = true;   // cada equipo decide sin ver al otro
    for (const [d, v] of [[pc, '4.10'], [tel, '2.80']]) { c = await d.open('#/lote/' + encodeURIComponent(lotB)); await c.fill('form[data-form=area] [name=ha]', v); await c.click('form[data-form=area] .co-btn--main'); await c.waitForFunction(() => /Área guardada/.test(document.querySelector('#toast').innerText)); }
    api.state.down = false; await pc.sync(); await tel.sync(); await pc.sync();
    for (const d of [pc, tel]) { c = await d.open('#/lote/' + encodeURIComponent(lotB)); assert.match(await c.innerText('#view'), /Dos equipos decidieron distinto/); assert.equal(await c.inputValue('form[data-form=area] [name=ha]'), '', `${d.name}: ninguna de las dos áreas se aplica`); }
    c = await tel.open('#/hoy'); assert.match(await c.innerText('#view'), /Decisiones distintas entre equipos/);
    c = await pc.open('#/revisar'); const text = await c.innerText('#view'); assert.match(text, /4\.10 ha/); assert.match(text, /2\.80 ha/); await pc.shot('pc-03-decisiones-distintas.png');
    await c.locator('[data-conflict] .co-item', {hasText: '2.80 ha'}).locator('[data-act=resolver]').click(); await c.waitForFunction(() => !document.querySelector('[data-conflict]')); await pc.sync(); await tel.sync();
    for (const d of [pc, tel]) { c = await d.open('#/lote/' + encodeURIComponent(lotB)); assert.equal(await c.inputValue('form[data-form=area] [name=ha]'), '2.8'); assert.doesNotMatch(await c.innerText('#view'), /decidieron distinto/); }
    assert.equal((await db.db.query(`select count(*)::int n from cosecha.registros where clase = 'decisions' and contenido like '%"type":"area"%'`)).rows[0].n, 5, 'las cinco decisiones de área se conservan: cuatro de esta prueba y la que confirmó el cierre anterior');
  });
  await check('el mapa colorea los lotes por semana, estado, frente, corte y avance, y abre el lote tocado', async () => {
    for (const d of [pc, tel]) {
      c = await d.open('#/mapa'); await c.waitForSelector('#coMap[data-state=listo]'); assert.equal(Number(await c.getAttribute('#coMap', 'data-lots')), all.length); assert.equal(await c.locator('#coMap path.leaflet-interactive').count() >= all.length, true);
      const legends = {}; for (const k of ['semana', 'estado', 'frente', 'corte', 'tch', 'variacion', 'avance']) { await c.click(`[data-act=capa][data-value=${k}]`); await c.waitForFunction(v => document.querySelector(`[data-act=capa][data-value=${v}]`).getAttribute('aria-pressed') === 'true', k); legends[k] = await c.innerText('#coLegend'); }
      assert.match(legends.semana, /Semana 1 · /); assert.match(legends.estado, /Finalizado · 1/); assert.match(legends.frente, /F1 · /); assert.match(legends.corte, /Manual · 6/); assert.match(legends.avance, /Sin ingresos · 6/);
      const fills = async () => new Set(await c.$$eval('#coMap path.leaflet-interactive', l => l.map(n => n.getAttribute('fill')))); assert.ok((await fills()).size >= 2);
      await c.click('[data-act=capa][data-value=semana]'); assert.ok((await fills()).size >= 5, 'un color por semana');
      await c.locator('#coMap path.leaflet-interactive').first().click({force: true}); await c.waitForSelector('#coMapLot:not([hidden])'); assert.match(await c.innerText('#coMapLot'), /Finca Prueba (Uno|Dos|Tres) · Lote \d\d/); assert.equal(await c.locator('#coMapLot a.co-btn--main').count(), 1);
      await d.wide(c); await d.p.waitForTimeout(500); await d.shot(d.width < 700 ? 'tel-06-mapa.png' : 'pc-04-mapa.png');
    }
  });
  /** Elige una finca o vuelve a todas con el buscador. */
  const scopeTo = async (c, name) => { if (!name) return void await c.click('.co-combo__x'); await c.fill('[data-combo]', name.toLowerCase()); await c.press('[data-combo]', 'Enter'); await c.waitForFunction(n => document.querySelector('[data-combo]')?.dataset.now === n && document.querySelector('.co-combo__x'), name); };
  await check('el mapa responde a la finca elegida y a los lotes seleccionados', async () => {
    c = await pc.open('#/mapa'); await c.waitForSelector('#coMap[data-state=listo]'); await scopeTo(c, 'Finca Prueba Dos');
    await c.waitForFunction(() => document.querySelector('#coMap')?.dataset.lots === '4'); c = await pc.open('#/lotes'); const boxes = c.locator('#results [data-select]:not(.co-pickbox):visible'); await boxes.nth(0).check(); await boxes.nth(1).check();
    await c.click('.co-selbar a[href="#/mapa"]'); await c.waitForFunction(() => document.querySelector('#coMap')?.dataset.lots === '2'); assert.match(await c.innerText('#coMapNote'), /2 lotes elegidos/); await pc.shot('pc-05-mapa-seleccion.png');
    await c.click('[data-act=soltar-mapa]'); await c.waitForFunction(() => document.querySelector('#coMap')?.dataset.lots === '4'); await scopeTo(c, ''); await c.waitForFunction(() => document.querySelector('#coMap')?.dataset.lots === '12');
  });
  await check('sin conexión el mapa abre con los polígonos guardados', async () => {
    await tel.ctx.setOffline(true); await tel.p.goto(base + '#/inicio'); await tel.p.reload(); c = await tel.open('#/mapa'); await c.waitForSelector('#coMap[data-state=listo]'); assert.equal(Number(await c.getAttribute('#coMap', 'data-lots')), all.length); await tel.ctx.setOffline(false);
  });
  const pdfPages = b => (b.toString('latin1').match(/\/Type \/Page\b/g) || []).length, pngSize = b => { if (b[0] !== 0xFF) return [b.readUInt32BE(16), b.readUInt32BE(20)]; for (let i = 2; i < b.length;) { const m = b[i + 1]; if (m >= 0xC0 && m <= 0xC3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } return [0, 0]; };   // PNG, o JPG si lleva imagen satelital
  const grab = async (d, click) => { const [dl] = await Promise.all([d.p.waitForEvent('download'), click()]); const file = path.join(out, dl.suggestedFilename()); await dl.saveAs(file); return {name: dl.suggestedFilename(), bytes: fs.readFileSync(file)}; };
  await check('programación para productores: vista previa, imagen y PDF con el mapa por semana', async () => {
    c = await pc.open('#/programa'); await c.click('[data-act=programacion][data-ctx=programa]'); await c.waitForSelector('dialog.co-preview[data-state=listo]'); assert.equal(await c.getAttribute('dialog.co-preview', 'data-pages'), '1');
    assert.deepEqual(await c.$$eval('dialog.co-preview [data-p=orden]', l => l.map(b => b.textContent)), ['Por semana', 'Por finca']);
    const png = await grab(pc, () => c.click('dialog.co-preview [data-p=png]')); assert.match(png.name, /^Programacion_Productores_\d\d-\w{3}-\d{4}\.png$/); assert.equal(pngSize(png.bytes)[0], 2480, 'doble resolución'); assert.ok(pngSize(png.bytes)[1] > 1600 && pngSize(png.bytes)[1] <= 3508); fs.renameSync(path.join(out, png.name), path.join(out, 'reporte-programacion-por-semana.png'));
    const pdf = await grab(pc, () => c.click('dialog.co-preview [data-p=pdf]')); assert.equal(pdf.bytes.subarray(0, 8).toString(), '%PDF-1.4'); assert.equal(pdfPages(pdf.bytes), 1); assert.match(pdf.bytes.subarray(-8).toString(), /%%EOF/); fs.renameSync(path.join(out, pdf.name), path.join(out, 'reporte-programacion-por-semana.pdf'));
    await c.click('dialog.co-preview [data-p=orden][data-value=finca]'); await c.waitForSelector('dialog.co-preview[data-state=listo]'); await pc.shot('pc-06-vista-previa-programacion.png');
    const byFarm = await grab(pc, () => c.click('dialog.co-preview [data-p=png]')); fs.renameSync(path.join(out, byFarm.name), path.join(out, 'reporte-programacion-por-finca.png')); assert.notEqual(Buffer.compare(byFarm.bytes, png.bytes), 0);
    await c.click('dialog.co-preview [data-p=cerrar]'); await c.waitForSelector('dialog.co-preview', {state: 'detached'});
  });
  await check('programación de una finca y de una selección de lotes, también en el teléfono', async () => {
    c = await tel.open('#/programa'); await scopeTo(c, 'Finca Prueba Uno');
    await c.click('[data-act=programacion][data-ctx=programa]'); await c.waitForSelector('dialog.co-preview[data-state=listo]'); assert.equal(await c.locator('dialog.co-preview [data-p=orden]').count(), 0, 'una sola finca: sin opción de orden'); await tel.wide(c); await tel.shot('tel-07-vista-previa-programacion.png');
    const one = await grab(tel, () => c.click('dialog.co-preview [data-p=png]')); assert.match(one.name, /^Programacion_Finca_Prueba_Uno_/); fs.renameSync(path.join(out, one.name), path.join(out, 'reporte-programacion-finca.png')); await c.click('dialog.co-preview [data-p=cerrar]');
    c = await tel.open('#/lotes'); await c.locator('.co-tick [data-select]').nth(0).check(); await c.locator('.co-tick [data-select]').nth(2).check(); await c.click('.co-selbar [data-act=programacion]'); await c.waitForSelector('dialog.co-preview[data-state=listo]');
    const sel = await grab(tel, () => c.click('dialog.co-preview [data-p=pdf]')); assert.match(sel.name, /_seleccion_/); assert.equal(pdfPages(sel.bytes), 1); fs.renameSync(path.join(out, sel.name), path.join(out, 'reporte-programacion-seleccion.pdf')); await c.click('dialog.co-preview [data-p=cerrar]'); await c.click('[data-act=soltar]');
    await scopeTo(c, '');
  });
  await check('reportes ejecutivos en imagen, PDF y Excel: comparativo, finalizados, en cosecha y zafra y lote con su mapa', async () => {
    const report = async (frame, from, kind, file, which = '') => { await frame.click(from); await frame.waitForSelector('dialog.co-preview[data-state=listo]'); if (which) { await frame.click(`dialog.co-preview [data-p=orden][data-value=${which}]`); await frame.waitForSelector('dialog.co-preview[data-state=listo]'); } const n = Number(await frame.getAttribute('dialog.co-preview', 'data-pages')), img = await grab(pc, () => frame.click('dialog.co-preview [data-p=png]')), pdf = await grab(pc, () => frame.click('dialog.co-preview [data-p=pdf]')); await frame.click('dialog.co-preview [data-p=cerrar]'); await frame.waitForSelector('dialog.co-preview', {state: 'detached'});
      const [w, h] = pngSize(img.bytes); if (n === 1) { assert.equal(w, 2480); assert.ok(h > 800 && h < 3508, 'una sola página mide lo que ocupa'); } else assert.ok(w >= 1240 && h / w > 3508 / 2480, 'con varias páginas, la imagen las lleva todas'); assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-'); assert.equal(pdfPages(pdf.bytes), n); fs.renameSync(path.join(out, img.name), path.join(out, file + path.extname(img.name))); fs.renameSync(path.join(out, pdf.name), path.join(out, file + '.pdf')); return {n, img: img.name, pdf: pdf.name}; };
    c = await pc.open('#/hoy'); const st = await report(c, '[data-act=informe][data-ctx=ambito]', 'comparativo', 'reporte-comparativo'); assert.match(st.img, /^Comparativo_Productores_\d\d-\w{3}-\d{4}\.png$/); assert.equal(st.n, 1, 'el comparativo ejecutivo cabe en una página');
    const done = await report(c, '[data-act=informe][data-ctx=ambito]', 'comparativo', 'reporte-finalizados', 'final'); assert.match(done.img, /^Finalizados_Productores_\d\d-\w{3}-\d{4}\.png$/); const farm = await report(c, '[data-act=informe][data-ctx=ambito]', 'comparativo', 'reporte-en-cosecha', 'cosecha'); assert.match(farm.pdf, /^En_cosecha_Productores_\d\d-\w{3}-\d{4}\.pdf$/); assert.ok(farm.n >= 1); const zafra = await report(c, '[data-act=informe][data-ctx=ambito]', 'zafra', 'reporte-zafra', 'zafra'); assert.match(zafra.pdf, /^Ejecutivo_zafra_Productores_/); assert.ok(zafra.n <= 2, 'el ejecutivo es breve');
    // El lote sale en una página. Con los mosaicos disponibles lleva la imagen satelital, la escala y la atribución; sin ellos, el contorno y un aviso.
    const zlib = require('zlib'), crc = b => { let r = 0xFFFFFFFF; for (const x of b) { r ^= x; for (let k = 0; k < 8; k++) r = r & 1 ? 0xEDB88320 ^ (r >>> 1) : r >>> 1; } return (r ^ 0xFFFFFFFF) >>> 0; }, chunk = (t, d) => { const l = Buffer.alloc(4), e = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(td)); return Buffer.concat([l, td, e]); };
    const head = Buffer.alloc(13); head.writeUInt32BE(256, 0); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = 2; const line = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({length: 768}, (_, i) => [40, 110, 60][i % 3]))]), tile = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(256).fill(line)))), chunk('IEND', Buffer.alloc(0))]);
    const draw = () => c.evaluate(async id => { const SR = await import('/modules/cosecha/js/map-image.js'), M = await import('/modules/cosecha/js/views-map.js'), {S} = await import('/modules/cosecha/js/state.js'), said = [], cv = document.createElement('canvas'); cv.width = 1128; cv.height = 520; const g = cv.getContext('2d'), write = g.fillText.bind(g); g.fillText = (t, ...a) => { said.push(String(t)); write(t, ...a); }; const {shapes} = await M.shapes([S.calc.rows.get(id)], 'estado'), sat = await SR.satelliteMap(g, shapes, 0, 0, 1128, 520); return {shapes: shapes.length, sat, corner: [...g.getImageData(60, 60, 1, 1).data].slice(0, 3), said}; }, lotId);
    const dry = await draw(); assert.equal(dry.shapes, 1, 'el polígono es el del Maestro'); assert.equal(dry.sat, false, 'sin mosaicos no se inventa una imagen');
    await pc.ctx.route('**/World_Imagery/MapServer/tile/**', r => r.fulfill({status: 200, contentType: 'image/png', headers: {'access-control-allow-origin': '*'}, body: tile})); const wet = await draw(); await pc.ctx.unroute('**/World_Imagery/MapServer/tile/**');
    assert.equal(wet.sat, true); assert.deepEqual(wet.corner, [40, 110, 60], 'el fondo es el mosaico del proveedor'); assert.ok(wet.said.some(x => /^\d+ (m|km)$/.test(x)), 'lleva escala'); assert.ok(wet.said.some(x => /Esri/.test(x)), 'lleva la atribución'); assert.ok(wet.said.includes(String(A.lot)), 'identifica el lote');
    c = await pc.open('#/lote/' + encodeURIComponent(lotId)); const one = await report(c, '#view [data-act=informe]', 'lote', 'reporte-lote'); assert.equal(one.n, 1, 'el lote va en una sola página'); assert.match(one.img, /\.jpg$/, 'con los mosaicos disponibles, el reporte exporta la imagen satelital'); assert.match(one.pdf, /^(Resultado|Seguimiento)_Finca_Prueba_Uno_Lote_/);
    c = await pc.open('#/hoy'); for (const ref of ['', 'dic']) { await c.click('[data-act=excel][data-ctx=ambito]'); const xl = await grab(pc, () => c.click(`dialog.co-sheet [data-ref="${ref}"]`)), wb = X.read(xl.bytes); assert.deepEqual([wb.SheetNames[0], wb.SheetNames.at(-1)], ['Resumen', 'Báscula']); assert.ok(wb.SheetNames.includes('En cosecha') && wb.SheetNames.includes('Pendientes')); for (const n of wb.SheetNames) { const A = X.utils.sheet_to_json(wb.Sheets[n], {header: 1, defval: ''}); assert.match(A[1][0], ref ? /Estimado: Reestimado Dic\.$/ : /Estimado: oficial$/, n); if (['En cosecha', 'Pendientes'].includes(n)) { assert.deepEqual(A[3].slice(0, 2), ['Finca', 'Lote / bloque'], n); assert.equal(A[3].includes('Toneladas oficiales'), !!ref, n + ': con el reestimado, el oficial va al lado'); } } if (ref) fs.renameSync(path.join(out, xl.name), path.join(out, 'reporte-ejecutivo.xlsx')); else fs.unlinkSync(path.join(out, xl.name)); }
  });
  await check('de la ficha del lote en el Maestro a su cosecha, y de Cosecha a la ficha y al histórico', async () => {
    for (const d of [pc, tel]) {
      const m = await d.maestro(); await m.evaluate(([f, l]) => { CASUR_CANCEL_UPDATE_CONTEXT(); CASUR_MAESTRO_UX.activate('cronologico'); selectCronoSuerteSuggestion(f, l); }, [A.farm, A.lot]); const box = m.locator('.casur-cosecha[data-scope=lot]'); await box.waitFor();
      const text = await box.innerText(); assert.match(text, /Cosecha prevista\s+\d\d-\w{3}-\d{4}\s+Semana 1/); assert.match(text, new RegExp(`Reestimado Dic\\.\\s*i?\\s+${A.dic}\\.00`)); assert.doesNotMatch(text, /\.xlsx/); if (d.width < 700) await d.shot('tel-08-ficha-lote-maestro.png'); else await d.shot('pc-07-ficha-lote-maestro.png');
      await box.locator('[data-cosecha]').click(); c = await d.cosecha(); await c.waitForFunction(id => decodeURIComponent(location.hash) === '#/lote/' + id && document.documentElement.dataset.ready === 'lote', lotId); assert.equal(await m.evaluate(() => document.body.dataset.maestroView), 'cosecha'); assert.match(await c.innerText('#view h1'), /Finca Prueba Uno · Lote/);
      assert.deepEqual(await c.$$eval('.co-links [data-act=maestro]', l => l.map(b => b.textContent)), ['Ficha del lote', 'Histórico']); if (d.width >= 700) await d.shot('pc-08-lote-en-cosecha.png'); else await d.shot('tel-09-lote-en-cosecha.png');
      await c.click('.co-links [data-kind=ficha]'); await m.waitForFunction(() => document.body.dataset.maestroView === 'cronologico'); await m.waitForSelector('.ux13-lot-history svg'); assert.equal(await m.evaluate(() => document.querySelector('#cronoProducerSelect').value), A.farm);
      await m.evaluate(r => CASUR_COSECHA.open(r), '#/lote/' + encodeURIComponent(lotId)); await m.waitForFunction(() => document.body.dataset.maestroView === 'cosecha'); c = await d.cosecha(); await c.click('.co-links [data-kind=historico]'); await m.waitForFunction(() => document.body.dataset.maestroView !== 'cosecha');
    }
  });
  await check('las demás vistas del Maestro siguen iguales y Cosecha no entra en sus informes', async () => {
    const m = await pc.maestro(); for (const v of ['overview', 'cronologico', 'historico', 'zonas', 'analisis']) if (await m.locator(`[data-maestro-tab="${v}"]`).count()) { await m.locator(`[data-maestro-tab="${v}"]`).click(); await m.waitForFunction(x => document.body.dataset.maestroView === x, v); assert.equal(await m.evaluate(() => getComputedStyle(document.getElementById('cosechaSection')).display), 'none'); }
    assert.equal(await m.evaluate(() => document.getElementById('cosechaSection').hasAttribute('data-master-runtime-only') && document.getElementById('cosechaSection').hasAttribute('data-export-exclude')), true);
  });
  // Denominación visible: «Maestro de Lotes» y «Lote». Se revisa lo que se ve (texto y rótulos accesibles), no los identificadores.
  const suertes = m => m.evaluate(() => { const seen = [], vis = n => !!n && !!(n.offsetParent || n.getClientRects().length), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) if (/suerte/i.test(t.nodeValue) && !/^(SCRIPT|STYLE|TEMPLATE)$/.test(t.parentElement?.tagName || '') && vis(t.parentElement)) seen.push(t.nodeValue.trim().slice(0, 80));
    for (const n of document.querySelectorAll('input:not([type=hidden]):not([type=password]),textarea')) if (vis(n) && /suerte/i.test(n.value)) seen.push('valor: ' + n.value.slice(0, 80));
    for (const n of document.querySelectorAll('[title],[aria-label],[placeholder],[alt]')) if (vis(n)) for (const k of ['title', 'aria-label', 'placeholder', 'alt']) { const v = n.getAttribute(k); if (v && /suerte/i.test(v)) seen.push(`${k}: ${v.slice(0, 80)}`); } return seen; });
  await check('el Maestro se llama Maestro de Lotes y sus vistas principales dicen Lote, no Suerte', async () => {
    for (const d of [pc, tel]) {
      const m = await d.maestro(); assert.equal(await m.evaluate(() => document.title), 'Maestro de Lotes · CASUR'); { const t = await m.evaluate(() => [...document.querySelectorAll('h1,h2,strong,b,span')].filter(n => /^Maestro de (Lotes|Suertes)$/.test(n.textContent.trim())).map(n => [n.textContent.trim(), !!n.offsetParent])); assert.ok(t.length && t.every(x => x[0] === 'Maestro de Lotes'), `${d.name}: título ${JSON.stringify(t)}`); if (d.width >= 700) assert.ok(t.some(x => x[1]), `${d.name}: título a la vista`); }
      assert.equal(await d.p.evaluate(async () => (await import('./core/module-registry/registry.js')).byId('produccion').name), 'Maestro de Lotes'); assert.equal((await d.p.evaluate(() => document.body.innerText)).includes('Maestro de Suertes'), false, `${d.name}: el menú`);
      for (const v of ['overview', 'cronologico', 'historico', 'zonas', 'analisis']) if (await m.locator(`[data-maestro-tab="${v}"]`).count()) { await m.evaluate(x => { CASUR_CANCEL_UPDATE_CONTEXT(); CASUR_MAESTRO_UX.activate(x); }, v); await d.p.waitForTimeout(500); assert.deepEqual(await suertes(m), [], `${d.name}: ${v}`); }
      await m.evaluate(f => { CASUR_MAESTRO_UX.activate('cronologico'); const s = document.querySelector('#cronoProducerSelect'); s.value = f; s.dispatchEvent(new Event('change', {bubbles: true})); }, A.farm); await m.waitForFunction(() => document.querySelector('#cronoContent').dataset.geoScope === 'farm'); await d.p.waitForTimeout(400); assert.deepEqual(await suertes(m), [], `${d.name}: ficha de finca`); assert.match(await m.innerText('#cronoContent'), /\bLotes?\b/);
      await m.evaluate(([f, l]) => selectCronoSuerteSuggestion(f, l), [A.farm, A.lot]); await m.waitForSelector('.ux13-lot-history svg'); await d.p.waitForTimeout(400); assert.deepEqual(await suertes(m), [], `${d.name}: ficha de lote`); assert.match(await m.innerText('#cronoContent'), /\bLote\b/);
    }
  });
  await check('los estimados de Cronológico y Zonas muestran el plan oficial por defecto y dejan consultar el Reestimado Dic. y octubre, sin rótulo grande', async () => {
    for (const d of [pc, tel]) {
      const m = await d.maestro(), bar = m.locator('[data-estimate-period]:visible'), stored = () => m.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
      const state = () => bar.evaluate(x => ({ref: x.dataset.reference, on: [...x.querySelectorAll('[data-ref][aria-pressed=true]')].map(b => b.dataset.ref), all: [...x.querySelectorAll('[data-ref]')].map(b => b.innerText.replace(/\s+/g, ' ').trim()), h: x.getBoundingClientRect().height, text: x.innerText, tip: x.querySelector('.ux14-tip p')?.textContent || '', tipShown: !!x.querySelector('.ux14-tip')?.matches(':popover-open')}));
      const pick = async ref => { await bar.locator(`[data-ref=${ref}]`).click(); await d.p.waitForTimeout(400); const s = await state(); assert.equal(s.ref, ref); assert.deepEqual(s.on, [ref]); return s; };
      await m.evaluate(() => { CASUR_CANCEL_UPDATE_CONTEXT(); CASUR_MAESTRO_UX.activate('cronologico'); document.getElementById('maestroGeneral').click(); }); await m.waitForFunction(() => !document.querySelector('#cronoProducerSelect').value); await m.locator('#cronoContent button[data-objective=estimate]').first().click(); await d.p.waitForTimeout(500);
      const kept = await stored(), report = await m.evaluate(() => [CASUR_ESTIMATE_PERIOD.includes('cronologico'), CASUR_ESTIMATE_PERIOD.includes('zona')]), head = () => m.innerText('.ux09-forecast-overview h3');
      assert.equal(await bar.count(), 1, `${d.name}: un solo selector`); let s = await state(); assert.equal(s.ref, 'oficial', `${d.name}: oficial por defecto`); assert.deepEqual(s.on, ['oficial']); assert.deepEqual(s.all, ['Oficial', 'Reestimado Dic. No oficial', 'Octubre']);
      assert.ok(s.h <= (d.width < 700 ? 80 : 48), `${d.name}: renglón compacto, ${s.h}px`); assert.doesNotMatch(s.text, /Estimados de esta vista|antecedente|aforo|archivo/i, 'sin rótulo técnico a la vista'); assert.equal(s.tipShown, false, 'la procedencia queda detrás del icono'); assert.match(s.tip, /^Plan oficial de zafra Z26\/27/); assert.equal(await m.locator('.casur-release-strip:visible, .casur-estimate-band:visible').count(), 0);
      assert.match(await head(), /^Plan oficial de zafra · Z26\/27$/); const off = await m.innerText('.ux09-forecast-overview'); assert.match(off, /Área programada\s+[\d,.]+ ha/); assert.doesNotMatch(off, /Área activa/, 'el área programada no se mezcla con el área activa');
      s = await pick('diciembre'); assert.match(await head(), /^Reestimado Dic\. · No oficial · Z26\/27$/); assert.match(s.tip, /no oficial/i); assert.match(await m.innerText('.ux09-forecast-overview'), /Área reestimada\s+[\d,.]+ ha/);
      s = await pick('octubre'); assert.match(await head(), /^Aforo y producción proyectada · Z26\/27$/); assert.match(s.tip, /^Estimación de octubre · \d\d-Oct-2026\. Antecedente: no es el plan oficial\./);
      await m.evaluate(() => CASUR_MAESTRO_UX.activate('zonas')); await d.p.waitForTimeout(600); s = await state(); assert.equal(s.ref, 'octubre', 'la referencia elegida acompaña a Zonas'); await pick('oficial'); assert.equal(await m.evaluate(() => document.querySelector('#cronoZoneSection [data-reference]:not([data-estimate-period])')?.dataset.reference), 'oficial'); assert.match(await m.innerText('#cronoZoneSection .ux14-zone'), /TCH estimado Z26\/27[\s\S]*Plan oficial[\s\S]*ha programadas/);
      await pick('diciembre'); assert.equal(await m.evaluate(() => document.querySelector('#cronoZoneSection [data-reference]:not([data-estimate-period])')?.dataset.reference), 'diciembre'); await pick('oficial'); await d.wide(m); await d.shot(d.width < 700 ? 'tel-11-zonas-oficial.png' : 'pc-10-zonas-oficial.png');
      assert.equal(await stored(), kept, 'elegir la referencia no guarda nada'); assert.deepEqual(await m.evaluate(() => [CASUR_ESTIMATE_PERIOD.includes('cronologico'), CASUR_ESTIMATE_PERIOD.includes('zona')]), report, 'ni cambia lo que llevan los informes');
    }
  });
  // Cifras de Estimados y de Zonas leídas de la página, en las tres referencias. Las cifras son las del equipo de prueba: se comprueban
  // las relaciones entre lo que se ve (restas, sumas e igualdad entre pestañas), no valores fijos.
  const num = x => { const t = String(x ?? '').replace(/,/g, '').match(/[-+]?\d+(?:\.\d+)?/); return t ? Number(t[0]) : null; };
  const figures = async (d, m, ref) => {
    await m.evaluate(() => { window.CASUR_CANCEL_UPDATE_CONTEXT?.(); CASUR_MAESTRO_UX.activate('cronologico'); document.getElementById('maestroGeneral').click(); }); await m.waitForFunction(() => !document.querySelector('#cronoProducerSelect').value); await m.locator('#cronoContent button[data-objective=estimate]').first().click(); await d.p.waitForTimeout(400);
    await m.locator(`[data-estimate-period]:visible [data-ref=${ref}]`).click(); await d.p.waitForTimeout(400);
    await m.evaluate(() => { for (const s of document.querySelectorAll('#cronoContent select')) if ([...s.options].some(x => x.value === 'zona') && s.value !== 'zona') { s.value = 'zona'; s.dispatchEvent(new Event('change', {bubbles: true})); } }); await d.p.waitForTimeout(400);
    const crono = await m.evaluate(() => { const own = td => { const x = td.cloneNode(true); x.querySelectorAll('small').forEach(n => n.remove()); return x.textContent.trim(); }, line = tr => ({name: own(tr.children[0]), outside: tr.classList.contains('casur-ref-outside'), cells: [...tr.children].slice(1).map(own), same: tr.querySelector('.casur-same-lots')?.textContent || null});
      return {head: document.querySelector('.ux09-forecast-overview h3').textContent, stats: [...document.querySelectorAll('.ux09-forecast-overview dl.ux09-forecast-stats:not(.ux15-compare-stats) > div')].map(x => [x.querySelector('dt').textContent, x.querySelector('dd').textContent]), cmp: [...document.querySelectorAll('.ux15-compare-stats > div')].map(x => [x.querySelector('dt').textContent, x.querySelector('dd').textContent]),
        rows: [...document.querySelectorAll('#cronoContent table.ux05-estimate tbody tr')].map(line), total: line(document.querySelector('#cronoContent table.ux05-estimate tfoot tr'))}; });
    await m.evaluate(() => CASUR_MAESTRO_UX.activate('zonas')); await d.p.waitForTimeout(600);
    const zonas = await m.evaluate(() => { const root = document.querySelector('#cronoZoneSection .ux14-zone'), cells = tr => [...tr.children].slice(1).map(td => td.textContent.trim());
      return {ref: document.querySelector('#cronoZoneSection [data-reference]:not([data-estimate-period])')?.dataset.reference, kpi: [...root.querySelectorAll('.ux14-kpi')].map(k => k.innerText.replace(/\s+/g, ' ').trim()),
        rows: [...root.querySelectorAll('.ux14-zone-list tbody tr[data-zone]:not(.ux14-hist-only)')].map(tr => ({name: tr.dataset.zone, cells: cells(tr)})), outside: [...root.querySelectorAll('.ux14-zone-list tr.casur-ref-outside')].map(cells), total: [...root.querySelectorAll('.ux14-zone-list tr.ux14-zone-total')].map(cells)}; });
    return {crono, zonas};
  };
  const near = (a, b, tol, what) => assert.ok(a != null && b != null && Math.abs(a - b) <= tol + 1e-9, `${what}: ${a} y ${b}`);
  await check('en Estimados, con plan oficial o reestimado, el ejecutado y el Δ son de los mismos lotes, el Δ es la resta de cifras a la vista y el TOTAL coincide con el encabezado', async () => {
    for (const d of [pc, tel]) { const m = await d.maestro(); let compared = 0;
      for (const ref of ['oficial', 'diciembre', 'octubre']) { const {crono: f} = await figures(d, m, ref), other = ref !== 'octubre', w = `${d.name} · ${ref}`, get = k => { const e = f.cmp.find(x => k.test(x[0])); return e ? num(e[1]) : null; };
        assert.deepEqual(f.cmp.map(x => x[0].replace(/Z\d\d\/\d\d/, 'Z')), [...(other ? ['TCH estimado · mismos lotes', 'Toneladas estimadas · mismos lotes'] : []), 'TCH Z · mismos lotes', 'Toneladas Z · mismos lotes', 'Δ TCH estimado − ejecutado', 'Δ toneladas'], `${w}: cifras de la comparación`);
        const est = other ? get(/^TCH estimado · mismos lotes/) : num(new Map(f.stats).get('TCH estimado')), tons = other ? get(/^Toneladas estimadas · mismos lotes/) : num(new Map(f.stats).get('Toneladas estimadas')), exe = get(/^TCH Z/), exeTons = get(/^Toneladas Z/), dTch = get(/^Δ TCH/), dTon = get(/^Δ toneladas/);
        if (dTch != null) { near(dTch, est - exe, 0.011, `${w}: Δ TCH del encabezado = estimado − ejecutado a la vista`); near(dTon, tons - exeTons, 1.01, `${w}: Δ toneladas del encabezado`); compared++; } else assert.ok(est == null || exe == null, `${w}: sin Δ solo si falta una de las dos cifras`);
        // TOTAL: el mismo ejecutado y el mismo Δ del encabezado; si el estimado de esos lotes no es el del ámbito, se muestra debajo.
        const tot = f.total.cells, totBase = f.total.same ? num(f.total.same) : num(tot[3]); if (!other) assert.equal(f.total.same, null, `${w}: octubre no cambia`);
        assert.equal(num(tot[4]), exe, `${w}: el TOTAL usa el ejecutado del encabezado`); assert.equal(num(tot[5]), dTch, `${w}: el TOTAL lleva el Δ del encabezado`); if (dTch != null) { assert.equal(totBase, est, `${w}: el TOTAL parte del estimado de los mismos lotes`); near(dTch, totBase - num(tot[4]), 0.011, `${w}: Δ del TOTAL = cifras a la vista`); }
        for (const r of f.rows) { const delta = num(r.cells[5]), base = r.same ? num(r.same) : num(r.cells[3]), ex = num(r.cells[4]); if (!other) assert.equal(r.same, null, `${w}: octubre no cambia`);
          if (delta != null) near(delta, base - ex, 0.011, `${w}: Δ de ${r.name} = cifras a la vista`); else assert.ok(base == null || ex == null || r.outside, `${w}: ${r.name} sin Δ solo si falta una cifra`);
          if (other && num(r.cells[3]) == null) assert.equal(ex, null, `${w}: ${r.name} no tiene lotes con esa referencia y no muestra ejecutado de otros lotes`); }
        // Los renglones, con el de los lotes fuera del catálogo, suman el TOTAL.
        const withTons = f.rows.filter(r => num(r.cells[1]) != null); if (withTons.length) near(withTons.reduce((n, r) => n + num(r.cells[1]), 0), num(tot[1]), 0.005 * (withTons.length + 1), `${w}: los renglones suman las toneladas del TOTAL`);
      }
      assert.ok(compared >= 2, `${d.name}: al menos dos referencias con comparación (${compared})`); await m.locator('[data-estimate-period]:visible [data-ref=oficial]').click(); await d.p.waitForTimeout(300);
    }
  });
  await check('cada zona da las mismas toneladas y TCH estimados en Zonas y en Cronológico → Estimados, y la tabla Zonas suma su indicador', async () => {
    // Además de los dos equipos (plan inventado de doce lotes), el Maestro tal como está en el repositorio, con su plan y su reestimado
    // incorporados: ahí hay lotes del plan sin área activa y lotes que el catálogo no tiene. Solo se comparan cifras entre sí.
    const plain = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, {'content-type': MIME[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-cache'}); r.end(b); }); });
    await new Promise(ok => plain.listen(0, '127.0.0.1', ok)); const ctx = await browser.newContext({viewport: {width: 1280, height: 860}, deviceScaleFactor: 1, timezoneId: 'America/Managua'}); await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
    const page = await ctx.newPage(); page.setDefaultTimeout(30000); page.on('pageerror', e => errors.push(`Maestro del repositorio: ${e.message}`)); await page.goto(`http://127.0.0.1:${plain.address().port}/modules/produccion/index.html`);
    await page.waitForFunction(() => !!window.CASUR_PRODUCTION_READY && !!window.CASUR_MAESTRO_UX && !!window.CASUR_DECEMBER && !document.documentElement.classList.contains('casur-booting') && !!document.getElementById('maestroGeneral'));
    const repo = {name: 'Maestro del repositorio', p: page, maestro: async () => page, wide: async () => {}};
    for (const d of [pc, tel, repo]) { const m = await d.maestro(); let zonesSeen = 0;
      for (const ref of ['oficial', 'diciembre', 'octubre']) { const {crono, zonas} = await figures(d, m, ref), other = ref !== 'octubre', w = `${d.name} · ${ref}`; assert.equal(zonas.ref, ref, `${w}: Zonas sigue la referencia`);
        const byZone = new Map(crono.rows.filter(r => !r.outside).map(r => [r.name, r]));
        for (const z of zonas.rows) { const c = byZone.get(z.name); assert.ok(c, `${w}: ${z.name} está en Estimados`); const tons = num(c.cells[1]), tch = num(c.cells[3]);
          if (tons == null) { assert.equal(num(z.cells[4]), null, `${w}: ${z.name} sin toneladas en las dos pestañas`); assert.equal(num(z.cells[2]), null); continue; }
          near(num(z.cells[4]), tons, 0.5, `${w}: toneladas de ${z.name} en Zonas y en Estimados`); assert.equal(num(z.cells[2]), tch, `${w}: TCH estimado de ${z.name} en Zonas y en Estimados`); zonesSeen++; }
        // La tabla suma el indicador «Ton. estimadas»: zonas más, si los hay, los lotes que el catálogo no tiene.
        const kpi = num(zonas.kpi.find(k => /^Ton\. estimadas/.test(k)).replace(/^Ton\. estimadas Z\d\d\/\d\d/, '')), parts = [...zonas.rows.map(z => num(z.cells[4])), ...zonas.outside.map(o => num(o[4]))].filter(v => v != null);
        if (parts.length) near(parts.reduce((n, v) => n + v, 0), kpi, (parts.length + 1) / 2, `${w}: la tabla Zonas suma su indicador`);
        assert.equal(zonas.outside.length, zonas.total.length, `${w}: el renglón fuera del catálogo va con su TOTAL`); assert.ok(zonas.outside.length <= 1); if (!other) assert.equal(zonas.outside.length, 0, `${w}: octubre no cambia`);
        if (zonas.total.length) { assert.equal(num(zonas.total[0][4]), kpi, `${w}: el TOTAL de Zonas es el indicador`); const out = crono.rows.find(r => r.outside); assert.ok(out, `${w}: Estimados también separa los lotes fuera del catálogo`); near(num(zonas.outside[0][4]), num(out.cells[1]), 0.5, `${w}: fuera del catálogo, igual en las dos pestañas`); }
        else assert.equal(crono.rows.some(r => r.outside), false, `${w}: sin lotes fuera del catálogo en ninguna de las dos pestañas`);
      }
      assert.ok(zonesSeen >= 2, `${d.name}: zonas comparadas (${zonesSeen})`); await m.locator('[data-estimate-period]:visible [data-ref=oficial]').click(); await d.p.waitForTimeout(300); await d.wide(m);
    }
    await ctx.close(); plain.close();
  });
  await check('la denominación Lote concuerda todos los adjetivos seguidos, no solo el primero', async () => {
    const cases = [['Seleccione una suerte histórica válida.', 'Seleccione un lote histórico válido.'], ['suertes activas evaluadas', 'lotes activos evaluados'], ['Primero seleccione una suerte histórica.', 'Primero seleccione un lote histórico.'], ['las suertes críticas activas del ámbito', 'los lotes críticos activos del ámbito'],
      ['suertes cosechadas incluidas como no aptas', 'lotes cosechados incluidos como no aptos'], ['Suertes seleccionadas como no aptas', 'Lotes seleccionados como no aptos'], ['suertes activas destacadas', 'lotes activos destacados'], ['SUERTES ACTIVAS EVALUADAS', 'LOTES ACTIVOS EVALUADOS'],
      ['suerte activa, histórica', 'lote activo, histórica'], ['la suerte válida para la zafra', 'el lote válido para la zafra'], ['Suerte 01 · activa', 'Lote 01 · activa'], ['CodSuerte', 'CodLote'], ['Finca La Suertuda', 'Finca La Suertuda']];
    for (const d of [pc, tel]) { const m = await d.maestro(); assert.deepEqual(await m.evaluate(list => list.map(x => CASUR_LOT_WORDS(x)), cases.map(x => x[0])), cases.map(x => x[1]), d.name);
      const said = []; const hear = x => said.push(x.message()); d.p.on('dialog', hear); await m.evaluate(() => alert('Seleccione una suerte histórica válida.')); d.p.off('dialog', hear); assert.deepEqual(said, ['Seleccione un lote histórico válido.'], `${d.name}: aviso del navegador`); }
  });
  await check('las sugerencias del buscador del editor Histórico dicen Lote y conservan el código que se guarda y se lee', async () => {
    for (const d of [pc, tel]) { const m = await d.maestro(), read = () => m.evaluate(() => [...document.querySelectorAll('#casurHistoryOptions option')].map(o => o.value));
      const options = await read(), codes = new Set(await m.evaluate(() => (window.APP_DATA?.lotCompact || []).map(l => String(l[0])))); assert.ok(options.length > 0, `${d.name}: hay sugerencias`);
      assert.deepEqual(options.filter(v => /suerte/i.test(v)).slice(0, 3), [], `${d.name}: ninguna sugerencia dice Suerte`); assert.ok(options.every(v => / · Lote /.test(v)), `${d.name}: todas dicen Lote`); assert.ok(options.every(v => codes.has(v.split(' · ')[0])), `${d.name}: el código de cada sugerencia es el del Histórico, sin cambios`); assert.equal(new Set(options.map(v => v.split(' · ')[0])).size, options.length);
      // Las sugerencias que el motor vuelve a generar también se rotulan, y el dato guardado no cambia.
      const kept = await m.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), (window.APP_DATA?.lotCompact || []).length, (window.APP_DATA?.lotCompact || []).slice(0, 5).map(l => [l[0], l[9], l[10]])]));
      await m.evaluate(() => { const list = document.getElementById('casurHistoryOptions'); list.innerHTML = '<option value="QA-1 · Finca Prueba · Suerte 07"></option>'; }); await m.waitForFunction(() => document.querySelector('#casurHistoryOptions option')?.value === 'QA-1 · Finca Prueba · Lote 07');
      await m.evaluate(v => { const list = document.getElementById('casurHistoryOptions'); list.innerHTML = v.map(() => '<option></option>').join(''); [...list.children].forEach((o, i) => { o.value = v[i]; }); }, options); assert.deepEqual(await read(), options);
      // El campo muestra el rótulo con Lote, y al cargar se usa solo el código: abre el lote sin aviso de error.
      assert.equal(await m.evaluate(() => { const i = document.getElementById('casurHistorySearch'); i.value = 'QA-1 · Finca Prueba · Suerte 07'; const v = i.value; i.value = ''; return v; }), 'QA-1 · Finca Prueba · Lote 07');
      const said = [], hear = x => said.push(x.message()); d.p.on('dialog', hear); const loaded = await m.evaluate(v => { const i = document.getElementById('casurHistorySearch'); i.value = v; window.casurLoadHistoryLot(); const n = document.querySelectorAll('#histSeason option').length; i.value = ''; return n; }, options[0]); d.p.off('dialog', hear);
      assert.deepEqual(said, [], `${d.name}: la sugerencia elegida carga sin aviso`); assert.ok(loaded > 0, `${d.name}: cargó las zafras del lote`); assert.equal(await m.evaluate(() => JSON.stringify([Object.entries(localStorage).sort(), (window.APP_DATA?.lotCompact || []).length, (window.APP_DATA?.lotCompact || []).slice(0, 5).map(l => [l[0], l[9], l[10]])])), kept, `${d.name}: no cambia nada guardado`);
    }
  });
  await check('con algo sin guardar en Cosecha, la app no deja salir ni actualizar sin avisar', async () => {
    c = await pc.open('#/lote/' + encodeURIComponent(lotId)); await c.fill('form[data-form=area] [name=ha]', '9.99'); const m = await pc.maestro();
    const r = await m.evaluate(() => CASUR_MODULE_BRIDGE.checkpoint('update')); assert.equal(r.ok, false); assert.equal(r.status, 'form-pending'); await c.fill('form[data-form=area] [name=ha]', ''); await c.evaluate(() => { location.hash = '#/hoy'; });
  });
  await check('cerrar sesión conserva los datos del equipo y deja de sincronizar', async () => {
    c = await tel.open('#/datos'); await c.click('[data-act=salir]'); await c.waitForSelector('form[data-form=sesion]'); c = await tel.open('#/hoy'); assert.equal(await received(c), t); const r = await tel.sync(); assert.equal(r.ok, false); assert.equal(r.kind, 'sesion');
  });
  await check('consulta recibe todo y no puede cargar ni publicar', async () => {
    c = await tel.signIn('consulta'); await c.waitForFunction(() => !/^0\.00/.test(document.querySelector('#view .co-hero__top strong')?.innerText || '0.00')); assert.equal(await received(c), t); c = await tel.open('#/datos'); assert.match(await c.innerText('#sesion'), /Consulta/); assert.equal(await c.locator('a[href="#/cargar"]', {hasText: 'Cargar el plan'}).count(), 0); await tel.shot('tel-10-datos.png');
    c = await pc.open('#/datos'); assert.match(await c.innerText('#sesion'), /Administración/); assert.match(await c.innerText('#sesion'), /Al día/); await pc.shot('pc-09-datos.png');
  });
  await check('tema oscuro en teléfono y computadora', async () => {
    for (const d of [pc, tel]) { c = await d.open('#/datos'); await c.click('[data-act=tema][data-value=oscuro]'); c = await d.open('#/hoy'); assert.equal(await c.evaluate(() => document.documentElement.dataset.tema), 'oscuro'); await d.wide(c); await d.shot(d.width < 700 ? 'tel-11-oscuro.png' : 'pc-10-oscuro.png'); c = await d.open('#/datos'); await c.click('[data-act=tema][data-value=claro]'); }
  });
  await check('ningún error de página y ningún pedido fuera del sitio y del servicio local', async () => { assert.deepEqual(errors, []); });

  await browser.close(); server.close(); await api.stop(); await db.stop(); fs.rmSync(site, {recursive: true, force: true});
  const ok = results.filter(Boolean).length; console.log(`\n${ok}/${results.length} ${ok === results.length ? 'PASS' : 'FAIL'}`); process.exit(ok === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
