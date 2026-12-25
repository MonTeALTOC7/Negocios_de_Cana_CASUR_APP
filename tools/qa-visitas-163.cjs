// QA visual Visitas 1.6.3 — correcciones operativas y UX, en la app completa (PC 1536 y móvil 390). Perfil aislado; datos
// SINTÉTICOS sobre fincas reales del Maestro (solo lectura); servidor de sincronización SIMULADO (https://visitas.test,
// con el mismo límite de 65 536 bytes por registro que la base): no se contacta ningún servicio real.
//  1. Pansaco: visita pendiente por «Registro demasiado grande» (como la dejó 1.6.2) → se recupera y sincroniza.
//  2. Fechas: con el reloj en 18:30 de Managua (y el dispositivo en UTC), reserva y entrega proponen la fecha del día.
//  3. Labor «Aplicación aérea de madurante»: 3.5 ha solicitadas/reservadas, 1.5 ha entregadas, 2 ha pendientes.
//  4. Datos: los contadores se actualizan solos y los errores dicen tipo, productor, finca, suerte, fecha y motivo.
//  5. Mapa de una sola hacienda: «S. NN» en los polígonos y el nombre en el encabezado.
//  6. (1.6.4) Datos: el aviso de retirada se actualiza con los indicadores, sin red y sin repintar lo que se edita.
// Uso: node tools/qa-visitas-163.cjs BASE_URL OUT_DIR      (BASE_URL sirve la raíz del repositorio)
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-163.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});
// 14-Dic-2026 18:30 en Managua = 15-Dic 00:30 UTC: la fecha UTC ya es la del día siguiente.
const CLOCK = new Date('2026-12-15T00:30:00Z');

async function mockServer(ctx, mock) {
  await ctx.route(/^https:\/\/visitas\.test\//, async route => {
    const u = new URL(route.request().url()), method = route.request().method();
    if (u.pathname === '/auth/login') return route.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u-carlos', name: 'Carlos', role: 'tecnico'}}});
    if (u.pathname === '/auth/logout') return route.fulfill({status: 204, body: ''});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    if (u.pathname === '/v1/changes') {
      if (mock.hold) await new Promise(r => { mock.release = r; });
      const b = JSON.parse(route.request().postData());
      return route.fulfill({json: {results: b.changes.map(c => { const bytes = Buffer.byteLength(JSON.stringify(c.data)); mock.sent.push({id: c.id, bytes});
        return bytes > 65536 ? {store: c.store, id: c.id, status: 'error', message: 'Registro demasiado grande'} : {store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}; })}});
    }
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: 200, body: ''});
    return route.fulfill({json: {}});
  });
}
async function seed() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const s = await imp('store.js'), M = await imp('model.js'), SY = await imp('sync.js'), MA = await imp('maestro.js'), S = await imp('snapshot.js');
  await s.setSetting('author', 'Carlos');
  await SY.login('https://visitas.test', 'carlos@qa', 'x');
  // 1 · Visita de campo Pansaco · Suerte 22 guardada por 1.6.2 (instantánea con las 49 suertes) y rechazada por tamaño.
  const {reader} = await MA.maestro(), farm = reader.farm('993');
  const v1 = {takenAt: '2026-12-13T21:10:00Z', contractVersion: 1, dataVersion: reader.version().dataVersion, origin: 'official', aforoDate: reader.version().aforoDate, farm: {code: '993', name: farm.name, zone: farm.zone}, records: reader.lotsOf('993').map(S.snapshotRecord)};
  await s.put('visits', {id: 'visita-0d91e75a', schema: 2, status: 'abierta', rev: 1, createdAt: '2026-12-13T21:10:00Z', updatedAt: '2026-12-13T21:10:00Z', startedAt: '2026-12-13T21:10:00Z', author: {name: 'Carlos'},
    producer: {code: '993', name: farm.name, zone: farm.zone}, scope: 'suertes', lotKeys: ['993|22'], lotSources: {'993|22': 'manual'}, general: {}, masterSnapshot: v1, revisions: []});
  const o = await s.get('outbox', 'visits:visita-0d91e75a');
  await s.putMany([['outbox', {...o, status: 'error', attempts: 3, nextAt: Date.now() + 3600e3, error: 'Registro demasiado grande'}]], {fromSync: true});
  // 3 · Labor medida por área, con reserva y entrega guardadas como lo hacía 1.6.2 (sin unidad).
  const ctx = await M.contextFor('993', '993|21');
  const req = await M.createFollowup({kind: 'solicitud', context: ctx, lotKeys: ['993|21'], text: 'Aplicación aérea de madurante', extra: {items: [{type: 'labores', name: 'Aplicación aérea Madurante', source: 'manual', quantity: null, unit: '', area: 3.5}]}});
  const now = new Date().toISOString();
  await s.update('followups', req.id, cur => ({...cur, rev: cur.rev + 1, reservations: [{id: 'reserva-qa', number: '45200', date: '2026-12-13', items: [{code: null, name: 'Aplicación aérea Madurante', unit: '', quantity: 3.5}],
    deliveries: [{id: 'entrega-qa', date: '2026-12-13', items: [{code: null, name: 'Aplicación aérea Madurante', unit: '', quantity: 1.5}], note: '', createdAt: now, by: 'Carlos'}], note: '', createdAt: now, by: 'Carlos'}]}));
  return {req: req.id};
}

(async () => {
  const browser = await chromium.launch(), errors = [];
  for (const [label, viewport] of [['pc', {width: 1536, height: 900}], ['movil', {width: 390, height: 844}]]) {
    const mock = {sent: [], hold: false};
    const ctx = await browser.newContext({viewport, deviceScaleFactor: 2, timezoneId: 'UTC'}); await mockServer(ctx, mock);
    const page = await ctx.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(String(e?.message ?? e)));
    await page.clock.install({time: CLOCK});
    await page.goto(V); await ready(page);
    const ids = await page.evaluate(seed);
    const go = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(1500); };
    const shot = (name, full = true, jpeg = false) => page.screenshot({path: path.join(out, `${label}-${name}.${jpeg ? 'jpg' : 'png'}`), fullPage: full, ...(jpeg ? {type: 'jpeg', quality: 80} : {})});   // mapas en JPEG: el ortomosaico pesa varios MB en PNG

    await check(`${label} · Datos: error legible de la visita de Pansaco (tipo, productor, finca, suerte, fecha, motivo)`, async () => {
      await go('#/datos');
      const t = await page.locator('[data-sync-errors]').innerText();
      assert.match(t, /Visita · Pansaco · Hacienda 993 · Suerte 22 · 13-Dic-2026 · 15:10/);
      assert.match(t, /supera el tamaño máximo que acepta el servidor \(64 KB\)/);
      assert.match(await page.locator('[data-sync-state]').innerText(), /Requiere atención · 1 error/);
      await page.locator('[data-sync-card]').screenshot({path: path.join(out, `${label}-01-datos-error-legible.png`)});
    });
    await check(`${label} · Datos: se actualiza sola al sincronizar (sin salir y volver a entrar); Pansaco se recupera`, async () => {
      mock.hold = true;
      const run = page.evaluate(() => import(new URL('js/sync.js', location.href).href).then(m => m.syncNow()));
      await page.waitForFunction(() => document.querySelector('[data-sync-state]')?.dataset.state === 'sincronizando', null, {timeout: 15000});
      await page.locator('[data-sync-card]').screenshot({path: path.join(out, `${label}-02-datos-sincronizando.png`)});
      mock.hold = false; mock.release?.();
      const r = await run; assert.equal(r.status, 'done'); assert.equal(r.report.repaired, 1);
      await page.waitForFunction(() => document.querySelector('[data-sync-state]')?.dataset.state === 'sincronizado', null, {timeout: 15000});
      assert.equal(await page.locator('[data-sync-errors]').count(), 0);
      assert.equal(await page.locator('[data-sync-n="records"]').innerText(), '0');
      const p = mock.sent.filter(x => x.id === 'visita-0d91e75a'); assert.equal(p.length, 1); assert.ok(p[0].bytes < 10000, `enviados ${p[0].bytes} bytes`);
      await page.locator('[data-sync-card]').screenshot({path: path.join(out, `${label}-03-datos-sincronizado.png`)});
      // Un registro nuevo hecho en otra pestaña aparece como pendiente sin recargar Datos.
      const other = await ctx.newPage(); await other.clock.install({time: CLOCK}); await other.goto(V); await ready(other);
      mock.hold = true;
      await other.evaluate(async () => { const M = await import(new URL('js/model.js', location.href).href); await M.createFollowup({kind: 'recomendacion', context: await M.contextFor('993', '993|22'), lotKeys: ['993|22'], text: 'Recomendación desde otra pestaña'}); });
      await page.waitForFunction(() => document.querySelector('[data-sync-n="records"]')?.textContent !== '0', null, {timeout: 15000});
      mock.hold = false; mock.release?.(); await other.close();
    });
    await check(`${label} · 1.6.4 · Datos: el aviso de retirada sigue el estado vigente sin salir de la pantalla ni repintar lo que se edita`, async () => {
      const SYNC = () => page.evaluate(() => import(new URL('js/sync.js', location.href).href).then(m => m.syncNow()));
      const notice = () => page.locator('[data-removal-live] [data-removal]').getAttribute('data-removal');
      await SYNC(); await page.waitForFunction(() => document.querySelector('[data-removal-live] [data-removal]')?.dataset.removal === 'ok', null, {timeout: 15000});
      assert.equal(await page.locator('[data-sync-remove]').isVisible(), true); assert.equal(await page.locator('[data-sync-remove]').getAttribute('aria-disabled'), null);
      await page.fill('[data-author]', 'Carlos (editando)');                                  // un campo que el usuario está editando
      const reqs = []; const onReq = r => { if (r.url().startsWith('https://visitas.test/')) reqs.push(r.url()); }; page.on('request', onReq);
      await ctx.setOffline(true); await page.evaluate(() => dispatchEvent(new Event('offline')));
      await page.evaluate(async () => { const M = await import(new URL('js/model.js', location.href).href); await M.createFollowup({kind: 'recomendacion', context: await M.contextFor('993', '993|22'), lotKeys: ['993|22'], text: 'Pendiente sin conexión (QA 1.6.4)'}); });
      await page.waitForFunction(() => document.querySelector('[data-removal-live] [data-removal]')?.dataset.removal === 'blocked', null, {timeout: 15000});
      assert.match(await page.locator('[data-removal-live]').innerText(), /sin confirmación|pendiente|no se pueden retirar/i);
      assert.equal(await page.locator('[data-sync-remove]').getAttribute('aria-disabled'), 'true');
      assert.equal(await page.inputValue('[data-author]'), 'Carlos (editando)', 'el campo en edición no se repintó');
      assert.deepEqual(reqs, [], 'repintar el aviso no hace peticiones al servidor');
      await page.locator('[data-sync-card]').screenshot({path: path.join(out, `${label}-07-retirada-aviso-bloqueado.png`)});
      page.off('request', onReq);
      await ctx.setOffline(false); await page.evaluate(() => dispatchEvent(new Event('online')));
      await SYNC(); await page.waitForFunction(() => document.querySelector('[data-removal-live] [data-removal]')?.dataset.removal === 'ok', null, {timeout: 15000});
      assert.equal(await notice(), 'ok'); assert.equal(await page.locator('[data-sync-remove]').getAttribute('aria-disabled'), null);
      assert.equal(await page.inputValue('[data-author]'), 'Carlos (editando)');
      await page.locator('[data-sync-card]').screenshot({path: path.join(out, `${label}-08-retirada-aviso-vigente.png`)});
    });
    await check(`${label} · solicitud de labor: unidades y saldos en todos los estados (3.5 / 3.5 / 1.5 / 2 ha)`, async () => {
      await go('#/seguimiento/' + ids.req);
      const sup = await page.locator('[data-res-card] [data-supply]').innerText();
      for (const re of [/Solicitado\s+3[.,]5 ha/i, /Reservado\s+3[.,]5 ha/i, /Entregado\s+1[.,]5 ha/i, /Por reservar\s+0 ha/i, /Por entregar de reservas\s+2 ha/i, /Saldo de la solicitud\s+2 ha/i]) assert.match(sup, re);
      const res = await page.locator('[data-res="reserva-qa"]').innerText();
      assert.match(res, /reservado 3[.,]5 ha · entregado 1[.,]5 ha · pendiente 2 ha/); assert.match(res, /1[.,]5 ha · Aplicación aérea Madurante/);
      assert.match(await page.locator('.vc-table').first().innerText(), /3[.,]5 ha \(por área\)/);
      await shot('04-solicitud-labor');
    });
    await check(`${label} · entrega: el resumen de cantidades queda visible y la fecha propuesta es la de Managua (14-Dic a las 18:30)`, async () => {
      await page.locator('[data-del-add="reserva-qa"]').click(); await page.waitForTimeout(400);
      assert.equal(await page.locator('[data-d-date]').inputValue(), '2026-12-14');
      await page.locator('.vc-sheet [data-d-note]').scrollIntoViewIfNeeded();
      assert.ok(await page.locator('[data-delivery-summary]').isVisible(), 'resumen visible al desplazarse');
      assert.match(await page.locator('[data-delivery-summary]').innerText(), /Por entregar de reservas\s+2 ha/i);
      await page.screenshot({path: path.join(out, `${label}-05-entrega-resumen-visible.png`)});
      await page.locator('[data-d-save]').click(); await page.waitForTimeout(800);
      const r = await page.evaluate(async id => { const s = await import(new URL('js/store.js', location.href).href); const f = await s.get('followups', id); return f.reservations[0].deliveries.map(d => [d.date, d.items[0].unit, d.items[0].quantity]); }, ids.req);
      assert.deepEqual(r.at(-1), ['2026-12-14', 'ha', 2]);
      assert.match(await page.locator('[data-res="reserva-qa"] [data-res-state]').innerText(), /^Entregada$/);
      await page.locator('[data-res-add]').click(); await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-r-date]').inputValue(), '2026-12-14', 'reserva: fecha civil de Managua');
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    });
    await check(`${label} · mapa de una sola hacienda: «S. NN» en los polígonos y PANSACO en el encabezado`, async () => {
      await go('#/mapa?finca=993'); await page.waitForFunction(() => window.CASUR_VISITAS_MAP?.visible() > 0, null, {timeout: 60000});
      for (let i = 0; i < 6 && !(await page.evaluate(() => window.CASUR_VISITAS_MAP.head())); i++) { await page.evaluate(() => document.querySelector('.leaflet-control-zoom-in').click()); await page.waitForTimeout(700); }
      const head = await page.evaluate(() => window.CASUR_VISITAS_MAP.head()), texts = await page.evaluate(() => window.CASUR_VISITAS_MAP.labelTexts());
      assert.match(head || '', /Pansaco · Cód\. finca 993/i);
      assert.ok(texts.length > 3, `etiquetas: ${texts.length}`);
      assert.ok(texts.filter(t => /^S\. \d+$/.test(t)).length >= Math.ceil(texts.length / 2), JSON.stringify(texts));
      assert.ok(!texts.some(t => /PANSACO/.test(t)), 'sin el nombre repetido en cada polígono');
      await shot('06-mapa-pansaco', false, true);
    });
  }
  await browser.close();
  const fails = results.filter(r => r[0] === 'FAIL');
  fs.writeFileSync(path.join(out, 'resultado-qa-163.json'), JSON.stringify({results, errors}, null, 2));
  console.log(`\n${results.length - fails.length}/${results.length} comprobaciones · errores JS: ${errors.length}`); if (errors.length) console.log(errors.join('\n'));
  process.exit(fails.length || errors.length ? 1 : 0);
})();
