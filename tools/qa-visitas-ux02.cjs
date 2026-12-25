// QA visual y funcional Visitas UX02 — formularios y operaciones de campo: Registrar, hallazgo (formulario y ficha),
// visita de campo (creación y ficha), solicitud (vacía, con varios conceptos, ficha con reservas y registro de entrega),
// atención (con finca y general), recomendación (formulario y ficha) y compromiso. Anchos 360, 390 y 412 (táctil) y
// 1536 (PC). Perfil aislado; datos SINTÉTICOS sobre fincas reales del Maestro (solo lectura); servidor de sincronización
// SIMULADO (https://visitas.test, entorno «pruebas»). No contacta ningún servicio real.
// Uso: node tools/qa-visitas-ux02.cjs BASE_URL OUT_DIR [--solo-capturas] [--anchos=360,390,412,1536]
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, ...flags] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-ux02.cjs BASE_URL OUT_DIR [--solo-capturas] [--anchos=360,390,412,1536]');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [], ONLY_SHOTS = flags.includes('--solo-capturas');
const WIDTHS = (flags.find(f => f.startsWith('--anchos='))?.split('=')[1] || '360,390,412,1536').split(',').map(Number);
const check = async (name, fn) => { if (ONLY_SHOTS) { try { await fn(); } catch { /* solo capturas */ } return; }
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
  const day = n => new Date(Date.now() - n * 86400000).toISOString(), inDays = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const visit = await M.createVisit({farmCode: '993', lotKeys: ['993|21', '993|22'], startedAt: day(1)});
  await M.saveVisit({...visit, general: {...visit.general, notes: 'Cañal con buen desarrollo general; cabeceras con malezas y humedad desigual en surcos.'}}, visit.rev);
  const f1 = await M.createFinding({visit, context: ctx21, categoryId: 'malezas', observation: 'Coquito en calles 4 a 9', severity: 'Media', observedAt: day(1), details: {}});
  const f2 = await M.createFinding({visit, context: ctx22, categoryId: 'plagas', observation: 'Barrenador en bordes', severity: 'Alta', observedAt: day(1)});
  const fField = await M.createFinding({context: ctx21, categoryId: 'riego', observation: 'Surcos sin humedad en la cabecera', observedAt: day(2)});
  const rec = await M.createFollowup({kind: 'recomendacion', finding: f1, text: 'Control químico dirigido a coquito', followup: {dueDate: inDays(5), reason: 'Verificar control'}});
  await M.createFollowup({kind: 'recomendacion', finding: f2, text: 'Liberar Cotesia en bordes'});
  const comp = await M.createFollowup({kind: 'compromiso', visit, context: ctx22, lotKeys: ['993|22'], text: 'Reparar compuerta del canal', extra: {dueDate: inDays(-2), responsible: 'Productor'}});
  const req = await M.createFollowup({kind: 'solicitud', visit, context: ctx21, lotKeys: ['993|21', '993|22'], text: 'Urea, herbicida y limpia manual',
    extra: {category: 'fertilizantes', requiredDate: inDays(7), priority: 'Alta', items: [{type: 'fertilizantes', name: 'Urea 46%', source: 'manual', quantity: 12, unit: 'qq'}, {type: 'herbicidas', name: 'Glifosato', source: 'manual', quantity: 8, unit: 'L'}, {type: 'labores', name: 'Limpia manual', source: 'manual', area: 3.5}]}});
  const full = await s.get('followups', req.id);
  const r1 = (await M.addReservation(req.id, {number: '45120', date: inDays(-1), items: [{name: 'Urea 46%', unit: 'qq', quantity: 12}, {name: 'Glifosato', unit: 'L', quantity: 8}]})).reservations[0];
  await M.addDelivery(req.id, r1.id, {date: inDays(0), items: [{name: 'Urea 46%', unit: 'qq', quantity: 6}]});
  const att = await M.createFollowup({kind: 'atencion', context: ctx21, lotKeys: ['993|21'], text: 'Consulta sobre fecha de cosecha', extra: {medium: 'Teléfono', attendedAt: day(0), agreements: 'Confirmar programa con el ingenio'}});
  const gen = await M.createFollowup({kind: 'atencion', context: {producer: null}, text: 'Charla general sobre manejo de malezas', extra: {medium: 'Reunión', attendedAt: day(0)}});
  const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 240; const g = canvas.getContext('2d'); g.fillStyle = '#3E7B4F'; g.fillRect(0, 0, 320, 240);
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.8));
  for (const [n, extra] of [[1, {visitId: visit.id, findingId: f1.id, producer: ctx21.producer, lotKey: '993|21'}], [2, {visitId: visit.id, producer: ctx21.producer, lotKey: '993|22'}]]) {
    const {record} = await P.createPhotoRecord(new File([blob], `campo-${n}.jpg`, {type: 'image/jpeg'}), {source: 'gallery', ...extra}); await s.put('photos', record); }
  await SY.syncNow().catch(() => {});
  return {visit: visit.id, f1: f1.id, fField: fField.id, rec: rec.id, comp: comp.id, req: req.id, att: att.id, gen: gen.id, items: full.items.length};
}

(async () => {
  const browser = await chromium.launch(), errors = [];
  for (const w of WIDTHS) {
    const mobile = w < 720, label = mobile ? `movil${w}` : `pc${w}`;
    const ctx = await browser.newContext({viewport: {width: w, height: mobile ? 844 : 900}, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile}); await mockServer(ctx);
    const page = await ctx.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(`${label}: ${String(e?.message ?? e)}`));
    await page.goto(V); await ready(page); const ids = await page.evaluate(seed);
    const go = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(1300); };
    const shot = (name, full = true) => page.screenshot({path: path.join(out, `${label}-${name}.png`), fullPage: full});
    const noOverflow = async where => { const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 1, `${where}: desborde horizontal de ${o} px`); };
    const small = async (sel) => page.$$eval(sel, l => l.filter(e => e.offsetParent !== null && !e.closest('.vc-nav, .vc-head, [hidden]')).map(e => { const r = e.getBoundingClientRect(); return {t: (e.innerText || e.getAttribute('aria-label') || e.dataset.i || e.tagName).trim().slice(0, 30), h: Math.round(r.height)}; }).filter(x => x.h && x.h < 44));
    const toastText = () => page.locator('.vc-toast').last().innerText().catch(() => '');

    // ---------- Registrar ----------
    await go('#/registrar'); await shot('01-registrar');
    await check(`${label} · Registrar: ocho operaciones con familia semántica y destino propio`, async () => {
      const ops = await page.$$eval('.vc-op', l => l.map(e => ({fam: e.dataset.op || '', href: e.getAttribute('href') || (e.querySelector('input[type=file]') ? 'file' : '')})));
      assert.equal(ops.length, 8, 'operaciones: ' + ops.length);
      assert.deepEqual(ops.map(o => o.fam), ['evidencia', 'hallazgo', 'visita', 'solicitud', 'atencion', 'recomendacion', 'compromiso', 'seguimiento']);
      const colors = await page.$$eval('.vc-op:not([data-op="recomendacion"]):not([data-op="compromiso"])', l => l.map(e => getComputedStyle(e).getPropertyValue('--act').trim()));
      assert.equal(new Set(colors).size, 6, 'colores por familia: ' + colors.join(' '));
      await noOverflow('Registrar');
    });
    // Hallazgo de campo: un toque crea y guarda; la edición se guarda sola.
    await go('#/registrar?accion=hallazgo'); await page.click('[data-cat="malezas"]'); await page.waitForSelector('[data-f="observation"]'); await page.waitForTimeout(500);
    await page.fill('[data-f="observation"]', 'Coquito en cabecera norte'); await page.waitForTimeout(1200);
    await page.$eval('.vc-form details.vc-details', d => { d.open = true; }).catch(() => {});
    await shot('02-hallazgo-formulario');
    await check(`${label} · Hallazgo: un toque lo crea, contexto agronómico visible y guardado automático`, async () => {
      const id = await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('hallazgo'));
      assert.ok(id, 'sin identificador del hallazgo');
      assert.match(await page.locator('[data-saved]').innerText(), /Guardado/);
      const obs = await page.evaluate(async id => (await import(new URL('js/store.js', location.href).href)).get('findings', id).then(f => f.observation), id);
      assert.equal(obs, 'Coquito en cabecera norte');
      const agro = await page.locator('[data-agro-ctx]').first().innerText();
      for (const k of [/Área/i, /Variedad/i, /Edad/i, /Riego/i]) assert.match(agro, k);
      await noOverflow('Formulario de hallazgo');
    });
    await go('#/hallazgo/' + ids.f1); await shot('03-hallazgo-ficha');
    await check(`${label} · Ficha de hallazgo: observación, recomendación y estado diferenciados`, async () => {
      const t = await page.locator('#view').innerText();
      assert.match(t, /Lo observado/i); assert.match(t, /Recomendaci/i); assert.match(t, /Estado/i);
      assert.ok(await page.locator('.vc-kindtag[data-kind="recomendacion"]').count() >= 1, 'sin marca de recomendación');
      await noOverflow('Ficha de hallazgo');
    });

    // ---------- Visita de campo ----------
    await go('#/nueva'); await page.waitForSelector('[data-lots-show]'); await page.click('[data-lots-show]'); await page.waitForSelector('[data-lot]'); await shot('04-visita-nueva');
    await check(`${label} · Nueva visita: suertes con datos del Maestro, varias suertes y creación`, async () => {
      const n = await page.locator('[data-lot]').count(); assert.ok(n >= 2, 'suertes: ' + n);
      assert.match(await page.locator('[data-lotpick]').first().innerText(), /ha/);
      await page.locator('[data-lot][value="993|22"]').check({force: true});
      await noOverflow('Nueva visita');
      await page.click('[data-create]'); await page.waitForTimeout(1500);
      assert.match(await page.evaluate(() => location.hash), /#\/visita\//);
    });
    await go('#/visita/' + ids.visit); await shot('05-visita-ficha');
    await check(`${label} · Ficha de visita: secciones separadas y acciones principales visibles`, async () => {
      const heads = await page.$$eval('[data-vsec]', l => l.map(e => e.dataset.vsec));
      assert.deepEqual(heads, ['general', 'observaciones', 'evidencias', 'recomendaciones', 'hallazgos', 'seguimientos', 'relacionados']);
      const t = await page.locator('[data-vsec="recomendaciones"]').innerText(); assert.match(t, /Control químico/);
      const s = await page.locator('[data-vsec="seguimientos"]').innerText(); assert.match(s, /Urea|compuerta/);
      const act = page.locator('[data-visit-actions]'); assert.ok(await act.isVisible(), 'acciones principales no visibles');
      assert.ok(await page.locator('[data-visit-actions] [data-reg]').isVisible());
      assert.match(await page.locator('[data-vsec="observaciones"] [data-g="notes"]').inputValue(), /buen desarrollo/); assert.ok(await page.locator('[data-g="notes"]').isVisible());
      await noOverflow('Ficha de visita');
    });
    await check(`${label} · Ficha de visita: guardar la observación general (manual) y finalizar`, async () => {
      await page.$eval('[data-vsec="observaciones"] details', d => { d.open = true; }).catch(() => {});
      await page.fill('[data-g="notes"]', 'Observación general revisada'); await page.click('[data-save-general]'); await page.waitForTimeout(900);
      const notes = await page.evaluate(async id => (await (await import(new URL('js/store.js', location.href).href)).get('visits', id)).general.notes, ids.visit);
      assert.equal(notes, 'Observación general revisada');
    });

    // ---------- Solicitud ----------
    await go('#/solicitud/nueva'); await page.waitForSelector('[data-item="0"]'); await shot('06-solicitud-vacia');
    await check(`${label} · Solicitud: campo obligatorio (concepto o detalle) avisa sin guardar`, async () => {
      const before = await page.evaluate(async () => (await (await import(new URL('js/store.js', location.href).href)).all('followups')).length);
      await page.click('[data-save]'); await page.waitForTimeout(600);
      assert.match(await toastText(), /concepto|detalle/i);
      const after = await page.evaluate(async () => (await (await import(new URL('js/store.js', location.href).href)).all('followups')).length);
      assert.equal(after, before);
    });
    await page.fill('[data-item="0"] [data-i="name"]', 'Urea 46%'); await page.fill('[data-item="0"] [data-i="quantity"]', '10'); await page.selectOption('[data-item="0"] [data-i="unit"]', 'qq');
    await page.click('[data-add-item]'); await page.selectOption('[data-item="1"] [data-i="type"]', 'herbicidas'); await page.fill('[data-item="1"] [data-i="name"]', 'Glifosato'); await page.fill('[data-item="1"] [data-i="quantity"]', '4'); await page.selectOption('[data-item="1"] [data-i="unit"]', 'L');
    await page.click('[data-add-item]'); await page.selectOption('[data-item="2"] [data-i="type"]', 'labores'); await page.fill('[data-item="2"] [data-i="name"]', 'Limpia manual'); await page.fill('[data-item="2"] [data-i="area"]', '2.5');
    await page.waitForTimeout(300); await shot('07-solicitud-tres-conceptos');
    await check(`${label} · Solicitud: tres conceptos con unidades distintas, contador y guardado`, async () => {
      assert.match(await page.locator('[data-items-n]').innerText(), /3/);
      await noOverflow('Solicitud con conceptos');
      await page.click('[data-save]'); await page.waitForTimeout(1500);
      assert.match(await page.evaluate(() => location.hash), /#\/seguimiento\//);
      const rows = await page.locator('[data-supply-row]').count(); assert.ok(rows >= 2 && rows <= 3, 'filas de saldo por concepto y unidad: ' + rows);   // una fila por concepto y unidad (la labor, en ha)
      const t = await page.locator('[data-supply]').innerText(); assert.match(t, /qq/); assert.match(t, /\bL\b/);
      assert.doesNotMatch(t, /14 (qq|L)/, 'se sumaron unidades distintas');
    });
    await go('#/seguimiento/' + ids.req); await page.waitForSelector('[data-res-card]'); await shot('08-solicitud-ficha');
    await check(`${label} · Ficha de solicitud: saldos, reservas compactas y entrega con cantidades visibles`, async () => {
      const t = await page.locator('[data-supply]').first().innerText();
      for (const k of [/Solicitado/i, /Reservado/i, /Entregado/i, /Por reservar/i, /Por entregar/i, /Saldo/i]) assert.match(t, k);
      assert.match(await page.locator('[data-res-state]').first().innerText(), /parcial|Pendiente|Reservada/i);
      await page.click('[data-del-add]'); await page.waitForSelector('[data-delivery-summary]'); await page.waitForTimeout(400);
      await shot('09-solicitud-entrega', false);
      const vis = await page.$eval('[data-delivery-summary]', e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }); assert.ok(vis, 'resumen de cantidades fuera de la vista');
      await page.locator('.vc-sheet [data-d-save]').scrollIntoViewIfNeeded(); const vis2 = await page.$eval('.vc-sheet [data-delivery-summary]', e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
      assert.ok(vis2, 'el resumen no queda visible al llegar a «Guardar entrega»');
      await page.click('.vc-sheet [data-d-save]'); await page.waitForTimeout(1200);
      const st = await page.evaluate(async id => { const s = await import(new URL('js/store.js', location.href).href); const f = await s.get('followups', id); return f.reservations[0].deliveries.length; }, ids.req);
      assert.equal(st, 2);
    });

    // ---------- Atención ----------
    await go('#/atencion/nueva'); await page.waitForSelector('[data-mediums]'); await shot('10-atencion-nueva');
    await check(`${label} · Atención: medio con icono, tema obligatorio y guardado`, async () => {
      assert.equal(await page.locator('[data-mediums] [data-medium] .ic').count(), 6);
      await page.click('[data-save]'); await page.waitForTimeout(500); assert.match(await toastText(), /tema|resumen/i);
      await page.click('[data-medium="WhatsApp"]'); await page.fill('[data-text]', 'Consulta por WhatsApp sobre fertilización'); await noOverflow('Nueva atención');
      await page.click('[data-save]'); await page.waitForTimeout(1200); assert.match(await page.evaluate(() => location.hash), /#\/seguimiento\//);
      assert.match(await page.locator('#view').innerText(), /WhatsApp/);
    });
    await check(`${label} · Atención general sin finca: se registra y se muestra como General`, async () => {
      await go('#/atencion/nueva?elegir=1'); await page.waitForSelector('.vc-sheet [data-draft]'); await page.click('.vc-sheet [data-draft]'); await page.waitForSelector('[data-mediums]');
      await shot('11-atencion-general', false);
      assert.match(await page.locator('#view').innerText(), /General \(sin finca\)/);
      await page.fill('[data-text]', 'Reunión general de zona'); await page.click('[data-save]'); await page.waitForTimeout(1200);
      assert.match(await page.locator('#view').innerText(), /General \(sin finca\)/);
    });
    await go('#/seguimiento/' + ids.att); await shot('12-atencion-ficha');

    // ---------- Recomendación, seguimiento y compromiso ----------
    await go('#/seguimiento/nuevo?tipo=recomendacion&hallazgo=' + ids.f1); await page.waitForSelector('[data-text]'); await shot('13-recomendacion-nueva');
    await check(`${label} · Recomendación: texto obligatorio; seguimiento opcional; no se confunde con implementación`, async () => {
      await page.click('[data-save]'); await page.waitForTimeout(500); assert.match(await toastText(), /detalle/i);
      assert.match(await page.locator('#view').innerText(), /opcional/i);
      await page.fill('[data-text]', 'Aplicar herbicida preemergente en cabecera'); await page.click('[data-save]'); await page.waitForTimeout(1200);
      assert.match(await page.evaluate(() => location.hash), /#\/hallazgo\//);
    });
    await go('#/seguimiento/' + ids.rec); await shot('14-recomendacion-ficha');
    await check(`${label} · Ficha de recomendación: emitida ≠ implementada, fechas y acciones jerarquizadas`, async () => {
      const t = await page.locator('#view').innerText();
      assert.match(t, /Estado de ejecución/i); assert.match(t, /no significa que se haya (implementado|ejecutado)/i);
      assert.ok(await page.locator('[data-fu-dates]').count(), 'sin bloque de fechas');
      await page.selectOption('select[data-state]', {index: 1}); await page.fill('[data-note]', 'En ejecución por el productor'); await page.click('[data-apply]'); await page.waitForTimeout(900);
      assert.match(await toastText(), /Estado registrado/);
      await noOverflow('Ficha de recomendación');
    });
    await go('#/seguimiento/' + ids.comp); await shot('15-compromiso-ficha');
    await check(`${label} · Compromiso vencido: estado y fecha destacados`, async () => {
      assert.match(await page.locator('[data-fu-dates]').innerText(), /compromiso/i);
      assert.ok(await page.locator('.vc-fuhead .vc-chip--err').count(), 'vencido sin destacar');
    });

    // ---------- Táctil y refinamientos UX01 ----------
    if (mobile) {
      await check(`${label} · Formularios: controles táctiles ≥ 44 px`, async () => {
        const bad = [];
        for (const h of ['#/solicitud/nueva', '#/atencion/nueva', '#/seguimiento/nuevo?tipo=compromiso&hallazgo=' + ids.f1, '#/visita/' + ids.visit]) {
          await go(h); bad.push(...(await small('#view .vc-form .vc-btn, #view .vc-form input:not([type=checkbox]):not([type=radio]):not([type=file]), #view .vc-form select, #view .vc-form textarea, #view [data-visit-actions] .vc-btn')).map(x => h + ' ' + x.t + ' ' + x.h));
        }
        assert.deepEqual(bad, []);
      });
      await check(`${label} · Cabecera: título completo y buscador con denominación compacta`, async () => {
        await go('#/inicio'); await page.waitForSelector('[data-kpis]');
        const t = await page.$eval('.vc-head__title strong', e => ({cut: e.scrollWidth > e.clientWidth + 1, text: e.innerText}));
        assert.ok(!t.cut, 'título truncado: ' + t.text);
        // Peor caso: chip de sincronización con dos contadores de dos cifras (registros y fotos pendientes).
        const t2 = await page.evaluate(() => { const c = document.querySelector('#syncChip'), prev = [c.hidden, c.innerHTML];
          c.hidden = false; c.innerHTML = c.innerHTML.replace(/<span class="n">[\s\S]*$/, '') + '<span class="n">12</span><span class="n"><svg class="ic" viewBox="0 0 24 24"></svg>10</span>';
          const e = document.querySelector('.vc-head__title strong'), cut = e.scrollWidth > e.clientWidth + 1; [c.hidden, c.innerHTML] = prev; return cut; });
        assert.ok(!t2, 'título truncado con contadores de sincronización');
        const ph = await page.$eval('.vc-homesearch input', e => ({fits: e.scrollWidth <= e.clientWidth + 1, ph: e.placeholder, w: e.clientWidth, len: e.placeholder.length}));
        assert.ok(ph.len <= 30, 'denominación del buscador demasiado larga: ' + ph.ph);
        const hy = await page.$$eval('[data-kpis] .vc-stat > span:last-child', l => l.filter(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects().length > 2; }).map(e => e.innerText));
        assert.deepEqual(hy, [], 'denominaciones partidas en más de dos líneas');
      });
    }
    // ---------- Reapertura sin conexión ----------
    await check(`${label} · Sin conexión: reabren visita, solicitud y formulario de solicitud`, async () => {
      await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
      await ctx.setOffline(true);
      for (const [h, sel] of [['#/visita/' + ids.visit, '[data-vsec="hallazgos"]'], ['#/seguimiento/' + ids.req, '[data-supply]'], ['#/solicitud/nueva', '[data-item="0"]']]) {
        await page.goto(V + h, {waitUntil: 'load'}); await ready(page); await page.waitForSelector(sel, {timeout: 20000});
      }
      await ctx.setOffline(false);
    });
    await ctx.close();
  }
  await browser.close();
  if (errors.length) results.push(['FAIL', 'errores JS', errors.slice(0, 5).join(' | ')]);
  const pass = results.filter(r => r[0] === 'PASS').length;
  fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify({results, errors}, null, 1));
  console.log(`\n${pass}/${results.length} PASS · errores JS: ${errors.length}`);
  process.exit(ONLY_SHOTS || pass === results.length ? 0 : 1);
})();
