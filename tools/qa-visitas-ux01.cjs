// QA visual Visitas UX01 — Inicio, Gestión, navegación (lateral y móvil), cabecera y contexto de finca, acciones
// principales, «Por completar», tarjetas, botones y estados. PC 1536 y móvil 390. Perfil aislado; datos SINTÉTICOS sobre
// fincas reales del Maestro (solo lectura); servidor de sincronización SIMULADO (https://visitas.test, entorno «pruebas»,
// para que se vea el indicador de entorno). No contacta ningún servicio real.
// Comprueba además navegación, acciones principales, filtros de período, enlaces de los indicadores, «Por completar»
// completo (nada oculto), objetivos táctiles en móvil, indicador de entorno visible y reapertura sin conexión (PWA).
// Uso: node tools/qa-visitas-ux01.cjs BASE_URL OUT_DIR [--solo-capturas]
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, flag] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-ux01.cjs BASE_URL OUT_DIR [--solo-capturas]');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [], ONLY_SHOTS = flag === '--solo-capturas';
const check = async (name, fn) => { if (ONLY_SHOTS) { try { await fn(); } catch { /* capturas: sin evaluar */ } return; }
  try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 3).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 3).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

async function mockServer(ctx) {
  await ctx.route(/^https:\/\/visitas\.test\//, async route => {
    const u = new URL(route.request().url()), method = route.request().method();
    if (u.pathname === '/auth/login') return route.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u-carlos', name: 'Carlos Téllez', role: 'tecnico'}}});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    if (u.pathname === '/v1/changes') { const b = JSON.parse(route.request().postData()); return route.fulfill({json: {results: b.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: 200, body: ''});
    return route.fulfill({json: {}});
  });
}
async function seed() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const s = await imp('store.js'), M = await imp('model.js'), SY = await imp('sync.js'), P = await imp('photos.js');
  await s.setSetting('author', 'Carlos Téllez');
  await SY.login('https://visitas.test', 'carlos@qa', 'x');
  await M.setManualTarget('993', '993|21');
  const ctx21 = await M.contextFor('993', '993|21'), ctx22 = await M.contextFor('993', '993|22');
  const day = n => new Date(Date.now() - n * 86400000).toISOString();
  const f1 = await M.createFinding({context: ctx21, categoryId: 'malezas', observation: 'Coquito en calles 4 a 9', severity: 'Media', observedAt: day(1)});
  const f2 = await M.createFinding({context: ctx22, categoryId: 'plagas', observation: 'Barrenador en bordes', severity: 'Alta', observedAt: day(2)});
  await M.createFinding({context: ctx21, categoryId: 'riego', observation: 'Surcos sin humedad en la cabecera', observedAt: day(3)});
  await M.createFollowup({kind: 'recomendacion', finding: f1, text: 'Control químico dirigido a coquito'});
  await M.createFollowup({kind: 'recomendacion', finding: f2, text: 'Liberar Cotesia en bordes', followup: {dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10), reason: 'Verificar liberación'}});
  await M.createFollowup({kind: 'solicitud', context: ctx21, lotKeys: ['993|21'], text: 'Urea para resiembra', extra: {items: [{type: 'insumos', name: 'Urea 46%', source: 'manual', quantity: 5, unit: 'qq'}]}});
  await M.createFollowup({kind: 'compromiso', context: ctx22, lotKeys: ['993|22'], text: 'Reparar compuerta del canal', followup: {dueDate: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10), reason: 'Compromiso del productor'}});
  await M.createFollowup({kind: 'atencion', context: ctx21, lotKeys: ['993|21'], text: 'Consulta sobre fecha de cosecha', extra: {medium: 'Teléfono'}}).catch(() => {});
  await M.createVisit({farmCode: '993', lotKeys: ['993|21', '993|22']});
  // Por completar: hallazgos sin identificar (lista larga) y evidencias sin identificar.
  for (const [i, c] of ['plagas', 'malezas', 'enfermedades', 'drenaje', 'riego', 'labores', 'caminos', 'estres'].entries()) await M.createFinding({categoryId: c, observedAt: day(i % 4)});
  const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 240; const g = canvas.getContext('2d'); g.fillStyle = '#3E7B4F'; g.fillRect(0, 0, 320, 240);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.8));
  for (const n of [1, 2]) { const {record} = await P.createPhotoRecord(new File([blob], `campo-${n}.jpg`, {type: 'image/jpeg'}), {source: 'gallery'}); await s.put('photos', record); }
  await SY.syncNow();
}

(async () => {
  const browser = await chromium.launch(), errors = [];
  for (const [label, viewport, mobile] of [['pc', {width: 1536, height: 900}, false], ['movil', {width: 390, height: 844}, true]]) {
    const ctx = await browser.newContext({viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile}); await mockServer(ctx);
    const page = await ctx.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(String(e?.message ?? e)));
    await page.goto(V); await ready(page); await page.evaluate(seed);
    const go = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(1200); };
    const shot = (name, full = false) => page.screenshot({path: path.join(out, `${label}-${name}.png`), fullPage: full});
    await go('#/gestion'); await go('#/inicio'); await page.waitForSelector('[data-kpis] .vc-stat'); await page.waitForTimeout(600);
    await shot('01-inicio'); await shot('02-inicio-completo', true);
    await go('#/gestion?k=todos&f=todos'); await shot('03-gestion');
    if (mobile) { await page.click('#moreBtn'); await page.waitForTimeout(500); await shot('04-mas'); await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.locator('.vc-sheet [data-close], .vc-sheet__scrim').first().click().catch(() => {}); }
    else { await go('#/productores'); await shot('04-productores'); }
    await go('#/inicio'); await page.waitForSelector('[data-kpis] .vc-stat');

    await check(`${label} · Inicio: indicadores de Gestión ANTES de «Por completar» y dentro de la primera pantalla`, async () => {
      const r = await page.evaluate(() => { const k = document.querySelector('[data-kpis]'), p = document.querySelector('[data-pending]');
        return {order: k.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING ? 'kpis-primero' : 'pendientes-primero', kTop: k.getBoundingClientRect().top + scrollY, vh: innerHeight}; });
      assert.equal(r.order, 'kpis-primero'); assert.ok(r.kTop < r.vh, `los indicadores empiezan en ${Math.round(r.kTop)} px (pantalla ${r.vh} px)`);
    });
    await check(`${label} · Inicio: «Por completar» muestra TODOS los registros pendientes (nada oculto)`, async () => {
      const n = await page.evaluate(async () => { const M = await import(new URL('js/model.js', location.href).href), d = await M.everything();
        return d.incompleteVisits.length + (d.photos.some(p => !M.producerOf(p) && !p.visitId && !p.findingId && !p.followupId) ? 1 : 0) + d.findings.filter(f => !M.producerOf(f)).length; });
      const shown = await page.locator('.vc-card--pending .vc-item').evaluateAll(l => l.filter(a => a.offsetParent !== null).length);
      assert.equal(shown, n, `visibles ${shown} de ${n}`);
      assert.match(await page.locator('.vc-card--pending').innerText(), new RegExp(String(n)));
    });
    await check(`${label} · Inicio: KPI con número, icono y denominación; enlaces y cálculos intactos`, async () => {
      const k = await page.locator('[data-kpis]').innerText();
      assert.match(k, /Visitas formales[\s\S]*Hallazgos de campo[\s\S]*Evidencias[\s\S]*Productores atendidos[\s\S]*Atenciones al productor[\s\S]*Recomendaciones emitidas[\s\S]*Solicitudes recibidas[\s\S]*Seguimientos y compromisos/);
      assert.match(k, /1\s*Visitas formales/); assert.match(k, /2\s*Recomendaciones emitidas/); assert.match(k, /1\s*Vencidos/);
      const hrefs = await page.locator('[data-kpis] .vc-stat').evaluateAll(l => l.map(a => a.getAttribute('href')));
      assert.deepEqual(hrefs, ['#/visitas', '#/gestion?k=hallazgos&f=todos', '#/evidencias', '#/productores?f=atendidos', '#/gestion?k=atencion&f=todos', '#/gestion?k=recomendacion', '#/gestion?k=solicitud', '#/gestion?k=todos&f=agenda', '#/gestion?k=todos&f=vencidos']);
      await page.locator('[data-kpis] .vc-stat').evaluateAll(l => l.forEach(a => { if (!a.querySelector('b') || !a.querySelector('span')) throw Error('KPI sin número o denominación'); }));
    });
    await check(`${label} · Inicio: filtros de período (Hoy · 7 días · 30 días) recalculan y se recuerdan`, async () => {
      await page.click('[data-period="hoy"]'); await page.waitForTimeout(300);
      assert.equal(await page.getAttribute('[data-period="hoy"]', 'aria-pressed'), 'true');
      const hoy = await page.locator('[data-kpis]').innerText();
      await page.click('[data-period="mes"]'); await page.waitForTimeout(300);
      assert.notEqual(await page.locator('[data-kpis]').innerText(), hoy);
      assert.equal(await page.evaluate(() => import(new URL('js/store.js', location.href).href).then(s => s.getSetting('homePeriod'))), 'mes');
      await page.click('[data-period="semana"]');
    });
    await check(`${label} · Acciones principales: cada una lleva a su pantalla`, async () => {
      for (const [sel, hash] of [['.vc-quick4 a[href="#/registrar?accion=hallazgo"]', /#\/registrar/], ['.vc-quick4 a[href="#/nueva"]', /#\/nueva/], ['.vc-quick4 a[href^="#/gestion"]', /#\/gestion/], ['.vc-homesearch a[href="#/mapa"]', /#\/mapa/]]) {
        await go('#/inicio'); await page.click(sel); await page.waitForTimeout(800); assert.match(page.url(), hash);
      }
      await go('#/inicio'); assert.equal(await page.locator('.vc-quick4 [data-capture] input[data-evidence]').count(), 1, 'falta la evidencia rápida');
    });
    await check(`${label} · Navegación: todas las secciones abren y marcan la sección activa`, async () => {
      const items = mobile ? ['inicio', 'mapa', 'registrar', 'productores', 'gestion'] : ['inicio', 'mapa', 'registrar', 'productores', 'gestion', 'evidencias', 'visitas', 'informes', 'datos'];
      for (const id of items) { await page.click(`#nav [data-r="${id}"]`); await page.waitForTimeout(700); assert.equal(await page.getAttribute(`#nav [data-r="${id}"]`, 'aria-current'), 'page', id); }
      if (mobile) { await go('#/inicio'); await page.click('#moreBtn'); await page.waitForSelector('.vc-sheet'); assert.match(await page.locator('.vc-sheet').innerText(), /Evidencias[\s\S]*Visitas formales[\s\S]*Informes[\s\S]*Datos y respaldos/); await page.locator('.vc-sheet a[href="#/datos"], .vc-sheet [data-go="datos"]').first().click(); await page.waitForTimeout(800); assert.match(page.url(), /#\/datos/); }
      await go('#/inicio');
    });
    await check(`${label} · Indicador de entorno de pruebas visible`, async () => {
      assert.ok(await page.locator('#envBadge').isVisible()); assert.match(await page.locator('#envBadge').innerText(), /prueba/i);
    });
    await check(`${label} · Gestión: pestañas, filtros y lista funcionan`, async () => {
      await go('#/gestion?k=todos&f=todos'); assert.ok(await page.locator('[data-list] .vc-item').count() >= 4);
      await page.click('[data-tab="hallazgos"]'); await page.waitForTimeout(300); assert.match(page.url(), /k=hallazgos/);
      await page.click('[data-f="vencidos"]').catch(() => {}); await page.waitForTimeout(300);
      await page.fill('[data-q]', 'zzz-sin-resultado'); await page.waitForTimeout(300); assert.match(await page.locator('[data-list]').innerText(), /Sin /);
      await go('#/inicio');
    });
    if (mobile) await check(`${label} · Móvil: objetivos táctiles ≥ 44 px y sin desbordes horizontales`, async () => {
      await go('#/inicio');
      const small = await page.evaluate(() => [...document.querySelectorAll('#nav a, .vc-quick4 > *, [data-kpis] .vc-stat, .vc-card--pending .vc-item, [data-period], .vc-homesearch .vc-btn')]
        .filter(e => e.offsetParent !== null).map(e => [e.textContent.trim().slice(0, 24), Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44));
      assert.deepEqual(small, []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'desborde horizontal');
    });
    await check(`${label} · PWA: reapertura sin conexión de Inicio y Gestión`, async () => {
      await page.waitForFunction(() => navigator.serviceWorker?.controller, null, {timeout: 60000}).catch(() => {});
      await ctx.setOffline(true);
      await page.reload(); await ready(page); await page.waitForSelector('[data-kpis] .vc-stat');
      await go('#/gestion?k=todos&f=todos'); assert.ok(await page.locator('[data-list] .vc-item').count() >= 4);
      await ctx.setOffline(false);
    });
    await ctx.close();
  }
  await browser.close();
  if (!ONLY_SHOTS) {
    if (errors.length) results.push(['FAIL', 'Errores de página', errors.slice(0, 5).join(' | ')]);
    fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
    const fails = results.filter(r => r[0] !== 'PASS'); console.log(`\n${results.length - fails.length}/${results.length} PASS`); process.exit(fails.length ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(2); });
