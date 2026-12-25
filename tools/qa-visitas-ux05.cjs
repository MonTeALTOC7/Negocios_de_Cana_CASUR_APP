// UX05 F0–F1 · base segura y campo confiable. Datos sintéticos; servidor simulado dentro del navegador (nunca producción).
// Uso: node tools/qa-visitas-ux05.cjs BASE_URL OUT_DIR [secciones separadas por coma]
// Secciones: integridad, integridad-lenta, gps, navegacion, borradores, persistencia, identidad, fotos. Sirve también contra 1.10.0 (evidencia «antes»).
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, only] = process.argv.slice(2); if (!base || !out) throw Error('Uso: node tools/qa-visitas-ux05.cjs BASE_URL OUT_DIR [secciones]');
fs.mkdirSync(out, {recursive: true}); process.stdout.on('error', () => {});
const out_ = out, V = new URL('modules/visitas/', base).href, results = [], pageErrors = [];
const first = e => String(e?.message || e).split('\n').filter(Boolean).slice(0, 3).join(' ').slice(0, 900);
async function check(name, fn) { try { const note = await fn(); results.push(['PASS', name]); console.log('PASS · ' + name + (note ? ' · ' + note : '')); } catch (e) { results.push(['FAIL', name, first(e)]); console.log('FAIL · ' + name + ' · ' + first(e)); } }
const mobile = {viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'es-NI', serviceWorkers: 'block'};
const A = {farm: '993', key: '993|21'};
/** Página lista, con acceso a los módulos: `mod(p, 'store.js', (m, arg) => …)`. */
async function open(browser, {geo = null, cpu = 1, route = null} = {}) {
  const ctx = await browser.newContext({...mobile, ...(geo ? {permissions: ['geolocation'], geolocation: geo} : {})});
  if (route) await ctx.route(/^https:\/\/visitas\.test\//, route);
  const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => pageErrors.push(String(e?.message ?? e)));
  await p.goto(V); await ready(p);
  if (cpu > 1) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', {rate: cpu});
  return {ctx, p};
}
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 60000});
const run = (p, body, arg) => p.evaluate(async ([src, arg]) => { const imp = f => import(new URL('js/' + f, location.href).href); return (0, eval)('(' + src + ')')(imp, arg); }, [body.toString(), arg]);
const sel = p => p.locator('.vc-sheet').count();
async function go(p, hash, css) { await p.evaluate(h => { location.hash = h; }, hash); if (css) await p.waitForSelector(css); await p.waitForTimeout(250); }
const counts = p => run(p, async imp => { const s = await imp('store.js'), f = await s.all('followups'), k = x => f.filter(y => y.kind === x).length;
  return {hallazgo: (await s.all('findings')).length, visita: (await s.all('visits')).length, recomendacion: k('recomendacion'), atencion: k('atencion'), compromiso: k('compromiso'), solicitud: k('solicitud')}; });
const drafts = p => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('casur-visitas-borrador:')).length);
const lastRec = (p, store = 'findings') => run(p, async (imp, st) => { const s = await imp('store.js'), l = (await s.all(st)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)), x = l.at(-1); return x && {n: l.length, id: x.id, farm: x.producer?.code || null, lot: x.lotKey, text: x.text}; }, store);
/** Dos toques reales sobre el botón (el segundo cae donde esté el mismo botón, si sigue visible). */
const dbl = (p, css, gap) => p.evaluate(async ([css, gap]) => { const e = document.querySelector(css); if (!e) throw Error('sin ' + css); e.click(); await new Promise(r => setTimeout(r, gap)); const x = document.querySelector(css); (x || document.body).click(); }, [css, gap]);
const pin = (p, at = null) => run(p, async (imp, a) => { const s = await imp('store.js'), M = await imp('model.js'); await M.setManualTarget(a.farm, a.key); if (a.at) { await s.setSetting('target', {...await s.getSetting('target'), at: a.at}); await M.loadTarget(); } }, {...A, at});
/** Una suerte de OTRA hacienda, con su punto interior (geometría oficial publicada). */
const otherLot = p => run(p, async (imp, farm) => { const {byLotCode} = await (await imp('maestro.js')).maestro(), lots = await (await imp('geo.js')).allLotFeatures();
  const inside = ([x, y], f) => { let c = false; for (const poly of f.geometry.coordinates) for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const list = lots.map(f => ({f, r: byLotCode.get(f.properties.lotId)})).filter(x => x.r && x.r.identity.farmCode !== farm && x.f.properties.zone === '5-Productores' && x.f.bbox[2] - x.f.bbox[0] > .004 && inside(x.f.properties.anchor, x.f));
  return list.slice(0, 2).map(x => ({farm: x.r.identity.farmCode, key: x.r.key, name: x.r.farm.name, lot: x.r.identity.lot, at: x.f.properties.anchor})); }, A.farm);
async function walk(ctx, p, at, {accuracy = 6, want = 'confiable'} = {}) {
  for (let i = 0; i < 14; i++) { await ctx.setGeolocation({latitude: at[1] + i * 1e-7, longitude: at[0], accuracy}); await p.waitForTimeout(450);
    if (await p.evaluate(() => document.querySelector('#gpsChip')?.dataset.s) === want && i > 2) return; }
  throw Error('GPS sin llegar a «' + want + '»: ' + await p.evaluate(() => document.querySelector('#gpsChip')?.dataset.s));
}

/* ---------- Integridad: un formulario = un registro ---------- */
function integridad(cpu) { return async browser => {
  const {ctx, p} = await open(browser, {cpu}), tag = cpu > 1 ? `CPU ${cpu}× más lenta` : 'CPU normal', visita = '#/nueva?finca=993&suerte=' + encodeURIComponent(A.key);
  const forms = [
    ['hallazgo', async () => go(p, '#/registrar?accion=hallazgo&finca=993&suerte=' + encodeURIComponent(A.key), '[data-cat]'), '[data-cat]'],
    ['recomendacion', async g => { const f = await lastRec(p); await go(p, '#/registrar?hallazgo=' + f.id, '[data-rec]'); await p.fill('[data-rec]', 'Control de malezas ' + g); }, '[data-add-rec]'],
    ['visita', async () => go(p, visita, '[data-create]'), '[data-create]'],
    ['atencion', async g => { await go(p, '#/atencion/nueva?finca=993', '[data-save]'); await p.fill('[data-text]', 'Consulta ' + g); }, '[data-save]'],
    ['compromiso', async g => { await go(p, '#/seguimiento/nuevo?tipo=compromiso&finca=993', '[data-save]'); await p.fill('[data-text]', 'Limpiar drenajes ' + g); }, '[data-save]'],
    ['solicitud', async g => { await go(p, '#/solicitud/nueva?finca=993', '[data-save]'); await p.fill('[data-text]', 'Fertilizante ' + g); }, '[data-save]'],
  ];
  await pin(p);
  const bad = [], n = {};
  await check(`Un registro por formulario con toques a 0, 30, 80, 150 y 300 ms (${tag})`, async () => {
    for (const gap of [0, 30, 80, 150, 300]) for (const [kind, prep, css] of forms) {
      try { await prep(gap); const a = await counts(p); await dbl(p, css, gap);
        await p.waitForFunction(() => !document.querySelector('[aria-busy="true"]')); await p.waitForTimeout(cpu > 1 ? 700 : 350);
        const d = (await counts(p))[kind] - a[kind]; n[kind] = (n[kind] || 0) + 1; if (d !== 1) bad.push(`${kind} a ${gap} ms: ${d} registros`);
      } catch (e) { bad.push(`${kind} a ${gap} ms: ${first(e)}`); }
      await go(p, '#/inicio');
    }
    assert.ok(!bad.length, bad.length + ' de ' + Object.values(n).reduce((a, b) => a + b, 0) + ' fallan: ' + bad.join(' · ')); return Object.values(n).reduce((a, b) => a + b, 0) + ' combinaciones';
  });
  if (cpu === 1) await check('Interrupción justo al guardar (recarga a 0, 5, 20 y 60 ms): al reintentar sigue siendo un solo registro', async () => {
    for (const ms of [0, 5, 20, 60]) {
      await go(p, '#/atencion/nueva?finca=993', '[data-save]'); await p.fill('[data-text]', 'Interrumpida ' + ms); await p.waitForTimeout(260);
      const a = await counts(p); await p.evaluate(() => { document.querySelector('[data-save]').click(); }); await p.waitForTimeout(ms); await p.reload(); await ready(p);
      if (await p.evaluate(() => location.hash.startsWith('#/atencion/nueva')) && await p.inputValue('[data-text]').catch(() => '') === 'Interrumpida ' + ms) { await p.click('[data-save]'); await p.waitForURL(/#\/seguimiento\//); }
      await p.waitForTimeout(300); assert.equal((await counts(p)).atencion - a.atencion, 1, `recarga a los ${ms} ms`);
    }
    await go(p, '#/inicio'); assert.equal(await drafts(p), 0, 'sin borradores de registros ya guardados');
  });
  await ctx.close();
}; }

/* ---------- GPS y destino ---------- */
async function gps(browser) {
  const old = new Date(Date.now() - 82 * 86400000).toISOString(), {ctx, p} = await open(browser, {geo: {latitude: 0, longitude: 0, accuracy: 8}}), [B, C] = await otherLot(p);
  const save = async () => { await go(p, '#/inicio'); await go(p, '#/registrar', '[data-cat]'); await p.locator('[data-cat]').first().click(); await p.waitForTimeout(700); };
  await check('Selección histórica (82 días) y GPS confiable en otra hacienda: el registro va a donde está el técnico', async () => {
    await pin(p, old); await p.reload(); await ready(p); await walk(ctx, p, B.at); await save();
    assert.equal(await sel(p), 0); const f = await lastRec(p); assert.deepEqual([f.farm, f.lot], [B.farm, B.key]);
  });
  await check('Inicio distingue ubicación actual, destino y selección anterior', async () => {
    await go(p, '#/inicio'); await p.waitForFunction(() => /Estás en/.test(document.querySelector('[data-here]')?.innerText || '')); const t = await p.locator('[data-here]').innerText();
    assert.match(t, new RegExp(`Estás en[\\s\\S]*Suerte ${B.lot}[\\s\\S]*GPS ±\\d+ m`)); assert.match(t, /Se registrará en[\s\S]*La suerte donde estás/); await p.screenshot({path: path.join(out, 'gps-inicio.png')});
  });
  await check('Destino fijado que contradice al GPS: pide confirmación; cancelar no guarda nada', async () => {
    await pin(p); const a = await counts(p); await save(); assert.equal(await sel(p), 1); assert.match(await p.locator('.vc-sheet').innerText(), /Elegiste[\s\S]*Estás en/);
    await p.screenshot({path: path.join(out, 'gps-confirmacion.png')}); await p.goBack(); await p.waitForTimeout(400);
    assert.equal(await sel(p), 0); assert.equal((await counts(p)).hallazgo, a.hallazgo); assert.match(p.url(), /#\/registrar/);
  });
  await check('«Guardar donde estoy» usa la suerte del GPS', async () => {
    await save(); await p.click('[data-ask="gps"]'); await p.waitForSelector('[data-f="observation"]'); assert.equal((await lastRec(p)).lot, B.key); });
  await check('«Guardar en lo que elegí» respeta la selección y no vuelve a preguntar por la misma combinación', async () => {
    await save(); await p.click('[data-ask="elegido"]'); await p.waitForSelector('[data-f="observation"]'); assert.equal((await lastRec(p)).lot, A.key);
    await save(); assert.equal(await sel(p), 0); await p.waitForSelector('[data-f="observation"]'); assert.equal((await lastRec(p)).lot, A.key);
  });
  await check('Selección manual con más de 4 h: deja de decidir y queda como sugerencia rotulada', async () => {
    await pin(p, new Date(Date.now() - 4.2 * 3600000).toISOString()); await save(); assert.equal((await lastRec(p)).lot, B.key); });
  await check('Un formulario abierto no cambia de suerte al caminar a otra', async () => {
    await run(p, async imp => { await (await imp('model.js')).clearTarget(); }); await go(p, '#/atencion/nueva', '[data-save]'); assert.match(await p.locator('#view h1').innerText(), new RegExp(B.name.slice(0, 6), 'i'));
    await p.click('[data-medium="Campo"]'); await p.fill('[data-text]', 'Escrita en la primera suerte'); await walk(ctx, p, C.at); await p.click('[data-save]'); await p.waitForURL(/#\/seguimiento\//);
    assert.deepEqual([(await lastRec(p, 'followups')).farm, (await lastRec(p, 'followups')).lot], [B.farm, B.key]);
  });
  await check('Al reabrir la app, la suerte anterior no se usa hasta tener una lectura nueva', async () => {
    await p.reload(); await ready(p); const s = await run(p, async imp => { const G = await imp('geo.js'), M = await imp('model.js'), t = await M.resolveTarget(); return {rel: !!G.reliableLot(), lot: t.lotKey || null, src: t.source}; });
    if (!s.rel) assert.deepEqual([s.lot, s.src], [null, null]); else assert.equal(s.lot, C.key); });
  await check('GPS impreciso: no asigna suerte y ofrece candidatas cercanas con un toque', async () => {
    await walk(ctx, p, C.at, {accuracy: 90, want: 'aproximada'}); await go(p, '#/inicio'); await p.waitForFunction(() => /Sin finca seleccionada/.test(document.querySelector('[data-here]')?.innerText || ''));
    const t = await run(p, async imp => (await (await imp('model.js')).resolveTarget()).farmCode || null); assert.equal(t, null); await p.screenshot({path: path.join(out, 'gps-impreciso.png')});
    return (await p.locator('[data-near]').count()) + ' candidatas';
  });
  await ctx.close();
  const b = await open(browser), q = b.p;
  await check('Sin permiso de ubicación: se puede registrar eligiendo la suerte; nunca se asigna en silencio', async () => {
    await pin(q, old); await go(q, '#/registrar', '[data-cat]'); await q.locator('[data-cat]').first().click(); await q.waitForSelector('.vc-sheet [data-q]'); assert.equal((await counts(q)).hallazgo, 0);
    await q.fill('.vc-sheet [data-q]', '993'); await q.click('.vc-sheet [data-farm="993"]'); await q.click(`.vc-sheet [data-lot="${A.key}"]`); await q.waitForSelector('[data-f="observation"]'); assert.equal((await lastRec(q)).lot, A.key);
  });
  await b.ctx.close();
}

/* ---------- Navegación ---------- */
async function navegacion(browser) {
  const {ctx, p} = await open(browser); await pin(p);
  await check('Atrás cierra primero la hoja, el menú y la confirmación; después navega', async () => {
    await go(p, '#/inicio'); await go(p, '#/registrar', '[data-change]'); await p.click('[data-change]'); await p.waitForSelector('.vc-sheet'); await p.goBack(); await p.waitForTimeout(350);
    assert.equal(await sel(p), 0, 'hoja cerrada'); assert.match(p.url(), /#\/registrar/, 'misma pantalla');
    await p.click('#moreBtn'); await p.waitForSelector('.vc-sheet'); await p.goBack(); await p.waitForTimeout(350); assert.equal(await sel(p), 0, 'menú Más'); assert.match(p.url(), /#\/registrar/);
    await p.goBack(); await p.waitForTimeout(400); assert.match(p.url(), /#\/inicio|visitas\/$/);
  });
  await check('Hoja cerrada con la X: un solo Atrás vuelve a la pantalla anterior', async () => {
    await go(p, '#/inicio'); await go(p, '#/registrar', '[data-change]'); await p.click('[data-change]'); await p.waitForSelector('.vc-sheet'); await p.locator('.vc-sheet header button').click(); await p.waitForTimeout(200); assert.equal(await sel(p), 0);
    await p.goBack(); await p.waitForTimeout(600); assert.match(p.url(), /#\/inicio|visitas\/$/);
  });
  await check('Atrás cierra el visor de fotos sin salir de la pantalla', async () => {
    const id = await run(p, async (imp, a) => { const P = await imp('photos.js'), s = await imp('store.js'), M = await imp('model.js'), c = document.createElement('canvas'); c.width = c.height = 300; c.getContext('2d').fillRect(0, 0, 300, 300);
      const ctx = await M.contextFor(a.farm, a.key), {finding} = await M.quickFinding('malezas', {target: {farmCode: a.farm, lotKey: a.key}}), bl = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      const {record} = await P.createPhotoRecord(new File([bl], 'x.jpg', {type: 'image/jpeg'}), {source: 'gallery', findingId: finding.id, producer: ctx.producer, lotKey: a.key, record: ctx.record}); await s.put('photos', record); return finding.id; }, A);
    await go(p, '#/hallazgo/' + id, 'button[data-photo]'); await p.locator('button[data-photo]').first().click(); await p.waitForSelector('.vc-lightbox'); await p.goBack(); await p.waitForTimeout(350);
    assert.equal(await p.locator('.vc-lightbox').count(), 0); assert.match(p.url(), /#\/hallazgo\//);
  });
  const state = () => p.evaluate(() => ({q: document.querySelector('[data-q]')?.value, rows: document.querySelectorAll('[data-prod-row]').length, zone: document.querySelector('[data-zone]')?.value, y: Math.round(scrollY)}));
  await check('Productores: búsqueda, zona, páginas y desplazamiento idénticos al volver', async () => {
    await go(p, '#/productores', '[data-prod-row]'); await p.fill('[data-q]', 'a'); await p.selectOption('[data-zone]', '5-Productores'); await p.waitForTimeout(200); if (await p.locator('[data-page]').count()) await p.click('[data-page]'); await p.evaluate(() => scrollTo(0, 700)); await p.waitForTimeout(150);
    const a = await state(); assert.ok(a.y > 0); await p.locator('[data-prod-row]').nth(4).evaluate(n => n.click()); await p.waitForSelector('.vc-dossier'); await p.goBack(); await p.waitForSelector('[data-prod-row]'); await p.waitForTimeout(400);
    const z = await state(); assert.deepEqual({...z, y: 0}, {...a, y: 0}); assert.ok(Math.abs(z.y - a.y) <= 4, `desplazamiento ${a.y} → ${z.y}`);
    await go(p, '#/inicio'); await go(p, '#/productores', '[data-prod-row]'); assert.equal((await state()).q, 'a', 'al entrar de nuevo se conserva la búsqueda'); await p.click('[data-reset]'); assert.equal((await state()).q, '');
  });
  await check('Gestión, Visitas e Informes conservan pestaña, filtros y búsqueda', async () => {
    await go(p, '#/gestion', '[data-tab]'); await p.click('[data-f="sin-cierre"]'); await p.fill('[data-q]', 'pan'); await p.selectOption('[data-origin]', 'campo'); await p.waitForTimeout(150); await p.locator('.vc-finding').first().click(); await p.waitForURL(/#\/hallazgo/); await p.goBack(); await p.waitForSelector('[data-tab]'); await p.waitForTimeout(250);
    assert.deepEqual(await p.evaluate(() => [document.querySelector('[data-q]').value, document.querySelector('[data-origin]').value, document.querySelector('[data-f][aria-pressed="true"]').dataset.f]), ['pan', 'campo', 'sin-cierre']);
    await go(p, '#/visitas', '[data-q]'); await p.fill('[data-q]', 'pan'); await go(p, '#/inicio'); await p.goBack(); await p.waitForTimeout(400); assert.equal(await p.inputValue('[data-q]'), 'pan');
    await go(p, '#/informes', '[data-exp-q]'); await p.fill('[data-exp-q]', 'pansaco'); await p.waitForTimeout(300); await p.locator('[data-exp]').first().click(); await p.waitForURL(/informe\/productor/); await p.goBack(); await p.waitForSelector('[data-exp-q]'); await p.waitForTimeout(300); assert.equal(await p.inputValue('[data-exp-q]'), 'pansaco');
  });
  await check('Atrás mientras un informe todavía se está cargando (procesador lento): no devuelve al informe', async () => {
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', {rate: 4});
    for (let i = 0; i < 6; i++) { await go(p, '#/inicio'); await go(p, '#/informes', '[data-exp-q]'); await p.fill('[data-exp-q]', 'pansaco'); await p.waitForTimeout(250); await p.locator('[data-exp]').first().click(); await p.waitForURL(/informe\/productor/); await p.goBack(); await p.waitForTimeout(1500); assert.match(p.url(), /#\/informes$/, 'intento ' + (i + 1)); assert.equal(await p.inputValue('[data-exp-q]'), 'pansaco'); }
    await cdp.send('Emulation.setCPUThrottlingRate', {rate: 1});
  });
  await check('Mapa: suerte elegida, ficha y encuadre iguales al volver', async () => {
    const st = () => p.evaluate(() => ({sel: document.querySelector('[data-card] h2')?.innerText || null, open: !document.querySelector('[data-card]')?.hidden, labels: [...document.querySelectorAll('.vc-maplabel')].map(x => x.innerText.trim()).sort().join('|'), scope: document.querySelector('[data-scope][aria-pressed="true"]')?.dataset.scope}));
    await go(p, '#/mapa'); await p.waitForFunction(() => window.CASUR_VISITAS_MAP); await p.click('[data-scope="todo"]'); await p.fill('[data-q]', 'pansaco 5'); await p.waitForSelector('[data-goto-lot]'); await p.locator('[data-goto-lot]').first().click(); await p.waitForTimeout(900); await p.locator('.leaflet-control-zoom-in').click().catch(() => {}); await p.waitForTimeout(700);
    const a = await st(); assert.ok(a.sel && a.open); await p.locator('[data-card] a[href*="suerte/"]:not([data-reg])').first().click(); await p.waitForURL(/#\/suerte/); await p.evaluate(() => { delete window.CASUR_VISITAS_MAP; }); await p.goBack(); await p.waitForFunction(() => window.CASUR_VISITAS_MAP); await p.waitForTimeout(600);
    assert.deepEqual(await st(), a);
  });
  await ctx.close();
}

/* ---------- Borradores ---------- */
async function borradores(browser) {
  const {ctx, p: p0} = await open(browser); let p = p0; await pin(p);
  const kill = async () => { await p.close({runBeforeUnload: false}); p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => pageErrors.push(String(e))); await p.goto(V + '#/inicio'); await ready(p); };   // la app se cierra: solo queda lo guardado
  const resume = async () => { await p.waitForSelector('[data-drafts-card]'); await p.locator('[data-draft-id] a').first().click(); await p.waitForTimeout(700); };
  const forms = [
    ['atención', async () => { await go(p, '#/atencion/nueva?finca=993', '[data-save]'); await p.click('[data-medium="Oficina"]'); await p.fill('[data-text]', 'Tema con ñ y "comillas"'); await p.evaluate(() => { document.querySelector('details').open = true; }); await p.fill('[data-x="agreements"]', 'Acuerdo A'); },
      () => p.evaluate(() => [document.querySelector('[data-text]').value, document.querySelector('[data-x="agreements"]').value, document.querySelector('[data-medium][aria-pressed="true"]').dataset.medium]), ['Tema con ñ y "comillas"', 'Acuerdo A', 'Oficina']],
    ['solicitud con dos conceptos', async () => { await go(p, '#/solicitud/nueva?finca=993', '[data-save]'); await p.fill('[data-item="0"] [data-i="name"]', 'Urea'); await p.fill('[data-item="0"] [data-i="quantity"]', '12'); await p.click('[data-add-item]'); await p.selectOption('[data-item="1"] [data-i="type"]', 'herbicidas'); await p.fill('[data-item="1"] [data-i="name"]', 'Ametrina QA'); await p.check('[data-plan-on]'); await p.fill('[data-plan-due]', '2027-01-15'); },
      () => p.evaluate(() => [...document.querySelectorAll('[data-item]')].map(r => r.querySelector('[data-i="type"]').value + ':' + r.querySelector('[data-i="name"]').value).concat(document.querySelector('[data-item="0"] [data-i="quantity"]').value, document.querySelector('[data-plan-due]').value, String(document.querySelector('[data-plan-fields]').hidden))), ['fertilizantes:Urea', 'herbicidas:Ametrina QA', '12', '2027-01-15', 'false']],
    ['compromiso', async () => { await go(p, '#/seguimiento/nuevo?tipo=compromiso&finca=993', '[data-save]'); await p.fill('[data-text]', 'Limpiar drenajes'); await p.evaluate(() => { document.querySelector('details').open = true; }); await p.selectOption('[data-lot]', A.key); },
      () => p.evaluate(() => [document.querySelector('[data-text]').value, document.querySelector('[data-lot]').value]), ['Limpiar drenajes', A.key]],
    ['visita de campo', async () => { await go(p, '#/nueva?finca=993&suerte=' + encodeURIComponent(A.key), '[data-create]'); await p.click('[data-lots-show]'); await p.locator('[data-lotpick] [data-lot]').nth(2).check(); await p.fill('[data-when]', '2026-12-01T08:30'); await p.locator('[data-when]').dispatchEvent('change'); },
      () => p.evaluate(() => [document.querySelectorAll('[data-lot]:checked').length, document.querySelector('[data-when]').value]), [2, '2026-12-01T08:30']],
  ];
  for (const [name, fill, read, want] of forms) await check(`Borrador de ${name}: vuelve completo tras cerrar la app y se guarda una sola vez`, async () => {
    await go(p, '#/inicio'); await fill(); await p.waitForTimeout(300); const a = await counts(p); await kill(); await resume(); assert.deepEqual(await read(), want); await p.waitForSelector('[data-draft-note]');
    if (name === 'atención') await p.screenshot({path: path.join(out, 'borrador-recuperado.png')});
    await p.click('[data-save],[data-create]'); await p.waitForURL(/#\/(seguimiento|visita)\/[^n]/); await p.waitForTimeout(200); const z = await counts(p); assert.equal(Object.values(z).reduce((x, y) => x + y) - Object.values(a).reduce((x, y) => x + y), 1); assert.equal(await drafts(p), 0);
  });
  await check('Recargar y volver con Atrás/Adelante recuperan el formulario abierto', async () => {
    await go(p, '#/inicio'); await go(p, '#/atencion/nueva?finca=993', '[data-save]'); await p.fill('[data-text]', 'Persistente'); await p.waitForTimeout(260); await p.reload(); await ready(p); await p.waitForSelector('[data-text]'); assert.equal(await p.inputValue('[data-text]'), 'Persistente');
    await p.goBack(); await p.waitForTimeout(500); await p.goForward(); await p.waitForSelector('[data-text]'); assert.equal(await p.inputValue('[data-text]'), 'Persistente');
  });
  await check('Cancelar pregunta: conservar o descartar; «Descartar» desde Inicio pide confirmación', async () => {
    await p.click('[data-cancel]'); await p.waitForSelector('[data-ask="conservar"]'); await p.screenshot({path: path.join(out, 'borrador-cancelar.png')}); await p.click('[data-ask="conservar"]'); await p.waitForTimeout(600); assert.equal(await drafts(p), 1);
    await go(p, '#/inicio', '[data-drafts-card]'); await p.screenshot({path: path.join(out, 'borrador-inicio.png')}); await p.click('[data-drop]'); await p.locator('.vc-sheet [data-r="1"]').click(); await p.waitForTimeout(300); assert.equal(await drafts(p), 0); assert.equal(await p.locator('[data-drafts-card]').count(), 0);
  });
  await check('Recomendación rápida, nota de estado, reserva y entrega conservan lo escrito', async () => {
    const ids = await run(p, async (imp, a) => { const M = await imp('model.js'), c = await M.contextFor(a.farm, a.key), {finding} = await M.quickFinding('plagas', {target: {farmCode: a.farm, lotKey: a.key}});
      const s = await M.createFollowup({kind: 'solicitud', context: c, text: 'Urea', extra: {category: 'fertilizantes', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq'}]}}); await M.addReservation(s.id, {number: 'R-1', date: '2026-12-20', items: [{name: 'UREA', unit: 'qq', quantity: 6}]}); return {f: finding.id, s: s.id}; }, A);
    await go(p, '#/registrar?hallazgo=' + ids.f, '[data-rec]'); await p.fill('[data-rec]', 'Recomendación a medias'); await p.waitForTimeout(260); await go(p, '#/hallazgo/' + ids.f, '[data-note]'); await p.fill('[data-note]', 'Nota a medias'); await p.waitForTimeout(260);
    await go(p, '#/seguimiento/' + ids.s, '[data-del-add]'); await p.click('[data-del-add]'); await p.fill('[data-d-note]', 'Retira el productor'); await p.fill('[data-d-q="0"]', '2'); await p.waitForTimeout(260); await kill();
    await go(p, '#/registrar?hallazgo=' + ids.f, '[data-rec]'); assert.equal(await p.inputValue('[data-rec]'), 'Recomendación a medias'); await go(p, '#/hallazgo/' + ids.f, '[data-note]'); assert.equal(await p.inputValue('[data-note]'), 'Nota a medias');
    await go(p, '#/seguimiento/' + ids.s, '[data-del-add]'); await p.click('[data-del-add]'); assert.deepEqual([await p.inputValue('[data-d-note]'), await p.inputValue('[data-d-q="0"]')], ['Retira el productor', '2']); await dbl(p, '[data-d-save]', 30); await p.waitForTimeout(700);
    assert.equal(await run(p, async (imp, id) => (await (await imp('store.js')).get('followups', id)).reservations[0].deliveries.length, ids.s), 1);
  });
  await check('Con un formulario a medias, un cambio de otra pestaña no lo borra', async () => {
    await go(p, '#/atencion/nueva?finca=993', '[data-save]'); await p.fill('[data-text]', 'Sigo escribiendo'); await p.evaluate(() => document.activeElement.blur());
    const other = await ctx.newPage(); await other.goto(V + '#/inicio'); await ready(other); await run(other, async (imp, a) => { const M = await imp('model.js'); await M.createVisit({farmCode: a.farm, lotKeys: [a.key]}); }, A); await p.waitForTimeout(900); assert.equal(await p.inputValue('[data-text]'), 'Sigo escribiendo'); await other.close();
  });
  await ctx.close();
}

/* ---------- Persistencia de borradores: el teléfono se queda sin espacio ---------- */
/** Llena DE VERDAD el almacenamiento (QuotaExceededError real, sin simular la función) y lo libera. */
const fill = p => p.evaluate(() => { let n = 0; for (let size = 1 << 20; size >= 1; size = size >> 1) for (;;) { try { localStorage.setItem('lleno:' + n, 'x'.repeat(size)); n++; } catch { break; } } });
const free = p => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('lleno:')).forEach(k => localStorage.removeItem(k)));
const stored = (p, text) => p.evaluate(t => Object.keys(localStorage).some(k => k.startsWith('casur-visitas-borrador:') && localStorage.getItem(k).includes(t)), text);
const toastText = p => p.evaluate(() => { const t = document.querySelector('#toast'); return t.hidden ? '' : t.innerText; });
const checkpoint = p => p.evaluate(() => window.CASUR_MODULE_BRIDGE.checkpoint({reason: 'pwa-update'}));
async function persistencia(browser) {
  const {ctx, p} = await open(browser); await pin(p);
  const atencion = async text => { await go(p, '#/inicio'); await go(p, '#/atencion/nueva?finca=993', '[data-save]'); await fill(p); await p.fill('[data-text]', text); await p.waitForTimeout(320); };
  const clean = async () => { await free(p); await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('casur-visitas-borrador:')).forEach(k => localStorage.removeItem(k))); await p.goto('about:blank'); await p.goto(V); await ready(p); };
  await check('Sin espacio: la actualización se rechaza mientras lo escrito no esté en el teléfono, y se acepta al liberarlo', async () => {
    await atencion('Texto sin espacio A'); assert.equal(await stored(p, 'Texto sin espacio A'), false, 'de verdad no cupo');
    assert.equal((await checkpoint(p)).ok, false, 'el punto de control no puede decir que quedó guardado'); assert.equal(await p.inputValue('[data-text]'), 'Texto sin espacio A');
    await free(p); assert.equal((await checkpoint(p)).ok, true); assert.equal(await stored(p, 'Texto sin espacio A'), true);
  });
  await clean();
  await check('Sin espacio: aviso permanente en pantalla; «Reintentar» lo guarda al liberar espacio', async () => {
    await atencion('Texto sin espacio B'); await p.waitForSelector('[data-draft-alert]'); assert.match(await p.locator('[data-draft-alert]').innerText(), /NO quedó guardado/); await p.screenshot({path: path.join(out, 'sin-espacio-aviso.png')});
    await free(p); await p.click('[data-draft-alert] button'); await p.waitForTimeout(200); assert.equal(await p.locator('[data-draft-alert]').count(), 0); assert.equal(await stored(p, 'Texto sin espacio B'), true);
  });
  await clean();
  await check('Sin espacio: salir pregunta, nunca dice «quedó como borrador»; «Quedarme» deja el formulario intacto', async () => {
    await atencion('Texto sin espacio C'); await p.goBack(); await p.waitForTimeout(600); assert.doesNotMatch(await toastText(p), /quedó como borrador/);
    await p.waitForSelector('.vc-sheet [data-r="0"]'); assert.match(await p.locator('.vc-sheet').innerText(), /NO quedó guardado/); await p.screenshot({path: path.join(out, 'sin-espacio-salir.png')});
    await p.click('.vc-sheet [data-r="0"]'); await p.waitForTimeout(300); assert.match(p.url(), /#\/atencion\/nueva/); assert.equal(await p.inputValue('[data-text]'), 'Texto sin espacio C');
    await p.goBack(); await p.waitForSelector('.vc-sheet [data-r="1"]'); await p.click('.vc-sheet [data-r="1"]'); await p.waitForTimeout(500); assert.match(p.url(), /#\/inicio/, 'Atrás sigue llevando a la pantalla anterior');
    assert.match(await p.locator('[data-drafts-card]').innerText(), /Sin guardar en el teléfono/); assert.equal((await checkpoint(p)).ok, false, 'tampoco se actualiza desde otra pantalla');
    await p.locator('[data-draft-id] a').first().click(); await p.waitForSelector('[data-text]'); await p.waitForTimeout(300); assert.equal(await p.inputValue('[data-text]'), 'Texto sin espacio C', 'nada se perdió');
  });
  await check('Sin espacio: el registro sí puede guardarse, una sola vez, y el aviso desaparece', async () => {
    const a = await counts(p); await dbl(p, '[data-save]', 30); await p.waitForURL(/#\/seguimiento\//); await p.waitForTimeout(300); assert.equal((await counts(p)).atencion - a.atencion, 1); assert.equal(await p.locator('[data-draft-alert]').count(), 0); assert.equal((await checkpoint(p)).ok, true);
  });
  await clean();
  await check('Sin espacio: «Conservar como borrador» no sale ni promete lo que no guardó', async () => {
    await atencion('Texto sin espacio D'); await p.click('[data-cancel]'); await p.click('[data-ask="conservar"]'); await p.waitForTimeout(500); assert.match(p.url(), /#\/atencion\/nueva/); assert.equal(await p.inputValue('[data-text]'), 'Texto sin espacio D'); assert.match(await toastText(p), /NO quedó guardado/);
  });
  await clean();
  await check('Sin espacio: cerrar la hoja de una reserva no pierde lo escrito y lo avisa', async () => {
    const id = await run(p, async (imp, a) => { const M = await imp('model.js'), c = await M.contextFor(a.farm, a.key); return (await M.createFollowup({kind: 'solicitud', context: c, text: 'Urea', extra: {category: 'fertilizantes', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq'}]}})).id; }, A);
    await go(p, '#/seguimiento/' + id, '[data-res-add]'); await fill(p); await p.click('[data-res-add]'); await p.fill('[data-r-note]', 'Reserva sin espacio'); await p.waitForTimeout(300); await p.goBack(); await p.waitForTimeout(300); assert.equal(await sel(p), 0);
    assert.match(await toastText(p), /NO quedó guardado/); assert.equal((await checkpoint(p)).ok, false); await p.click('[data-res-add]'); assert.equal(await p.inputValue('[data-r-note]'), 'Reserva sin espacio'); await free(p); assert.equal((await checkpoint(p)).ok, true);
  });
  await clean();
  await check('Sin espacio: la edición de un hallazgo sin copia de emergencia se guarda antes de actualizar', async () => {
    const id = await run(p, async (imp, a) => { const {finding} = await (await imp('model.js')).quickFinding('malezas', {target: {farmCode: a.farm, lotKey: a.key}}); return finding.id; }, A);
    await go(p, '#/registrar?hallazgo=' + id, '[data-f="observation"]'); await fill(p);
    const r = await p.evaluate(async () => { const t = document.querySelector('[data-f="observation"]'); t.value = 'Observación recién escrita'; t.dispatchEvent(new Event('input', {bubbles: true})); return window.CASUR_MODULE_BRIDGE.checkpoint({reason: 'pwa-update'}); });
    const saved = await run(p, async (imp, id) => (await (await imp('store.js')).get('findings', id)).observation, id); assert.equal(r.ok, true); assert.equal(saved, 'Observación recién escrita');
    await p.evaluate(() => { window.__VISITAS_FAIL_WRITES__ = true; }); await p.fill('[data-f="observation"]', 'No cabe en ninguna parte'); await p.waitForTimeout(700); assert.match(await toastText(p), /Tampoco hay espacio para una copia/); assert.equal((await checkpoint(p)).ok, false);
    await p.evaluate(() => { window.__VISITAS_FAIL_WRITES__ = false; }); assert.equal((await checkpoint(p)).ok, true); assert.equal(await run(p, async (imp, id) => (await (await imp('store.js')).get('findings', id)).observation, id), 'No cabe en ninguna parte');
  });
  await free(p); await ctx.close();
}

/* ---------- Identidad: borradores de cada persona, pestañas desactualizadas y cambios de sesión ---------- */
async function identidad(browser) {
  const users = {ana: {id: 'u-ana', name: 'Ana QA', role: 'tecnico'}, beto: {id: 'u-beto', name: 'Beto QA', role: 'tecnico'}};
  const route = async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === '/auth/login') return r.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: users[JSON.parse(r.request().postData()).username]}});
    if (u.pathname === '/v1/changes' && m === 'GET') return r.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    return r.fulfill({json: {results: []}}); };
  const tab = async (ctx, hash = '#/inicio') => { const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => pageErrors.push(String(e?.message ?? e))); await p.goto(V + hash); await ready(p); return p; };
  const login = (p, who) => run(p, async (imp, who) => { try { await (await imp('sync.js')).login('https://visitas.test', who, 'x'); return 'ok'; } catch (e) { return e.code || e.message; } }, who);
  const raw = p => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => /^casur-visitas-(borrador|pendiente):/.test(k)).map(k => [k, localStorage.getItem(k)])));
  const list = p => run(p, async imp => (await imp('store.js')).listDrafts().map(d => ({id: d.id, owner: d.owner, text: JSON.stringify(d.data)})));
  /** Cambia el dueño del equipo como lo haría otra ventana SIN avisar (ventana congelada o versión anterior). */
  const silentOwner = (p, owner) => p.evaluate(owner => new Promise((ok, ko) => { const r = indexedDB.open('casur-visitas'); r.onsuccess = () => { const db = r.result, tx = db.transaction('settings', 'readwrite'), s = tx.objectStore('settings'); if (owner) s.put({key: 'deviceOwner', value: owner}); else s.delete('deviceOwner'); tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = () => ko(tx.error); }; }), owner);
  const write = async (p, text) => { await go(p, '#/atencion/nueva?finca=993', '[data-save]'); await p.fill('[data-text]', text); await p.waitForTimeout(320); };

  await check('Lo escrito antes de iniciar sesión pasa al primer usuario que entra y queda a su nombre', async () => {
    const {ctx, p} = await open(browser, {route}); await write(p, 'Escrito sin sesión'); await go(p, '#/inicio'); assert.equal(await login(p, 'ana'), 'ok');
    const d = await list(p); assert.equal(d.length, 1); assert.match(d[0].owner || '', /^u-ana\|/, 'con dueño explícito'); assert.match(d[0].text, /Escrito sin sesión/); await ctx.close();
  });
  await check('Con un borrador pendiente (también si solo está en memoria) no puede entrar otra persona', async () => {
    const {ctx, p} = await open(browser, {route}); assert.equal(await login(p, 'ana'), 'ok'); await write(p, 'Borrador de Ana'); await go(p, '#/inicio'); assert.equal(await login(p, 'beto'), 'OTHER_OWNER');
    await run(p, async imp => { const s = await imp('store.js'); s.listDrafts().forEach(d => s.deleteDraft(d.id)); }); await fill(p); await write(p, 'Solo en memoria'); assert.equal(await login(p, 'beto'), 'OTHER_OWNER'); await free(p); await ctx.close();
  });
  await check('Pestaña vieja: no escribe, no lee, no borra y no pisa el borrador de quien entró después', async () => {
    const {ctx, p} = await open(browser, {route}); assert.equal(await login(p, 'ana'), 'ok'); const q = await tab(ctx);
    // El equipo pasa a Beto en otra ventana; la de Ana sigue abierta con sus módulos cargados.
    await run(q, async imp => { await (await imp('sync.js')).endSession(); }); assert.equal(await login(q, 'beto'), 'ok');
    await run(q, async imp => { (await imp('store.js')).putDraft({id: 'nota-registro:mismo', form: 'nota-registro', title: 'De Beto', hash: '#/inicio', at: '2026-12-22T10:00:00Z', ids: {}, data: {fields: {t: 'TEXTO DE BETO'}}}); });
    const before = await raw(q), r = await run(p, async imp => { const s = await imp('store.js'); const put = s.putDraft({id: 'nota-registro:mismo', form: 'nota-registro', title: 'De Ana', hash: '#/inicio', at: '2026-12-22T11:00:00Z', ids: {}, data: {fields: {t: 'TEXTO DE ANA'}}});
      s.deleteDraft('nota-registro:mismo'); const kept = s.keepPending('hallazgo-x', {observation: 'de Ana'}); s.clearPending('hallazgo-x'); return {put: put === true || put?.ok === true, kept, list: s.listDrafts().length, get: !!s.getDraft('nota-registro:mismo')}; });
    assert.deepEqual(r, {put: false, kept: false, list: 0, get: false}); assert.deepEqual(await raw(q), before, 'nada cambió en el teléfono'); await p.waitForSelector('[data-stale-tab]'); await ctx.close();
  });
  await check('Mismo formulario, dos identidades: cada una conserva y ve solo el suyo', async () => {
    const {ctx, p} = await open(browser, {route}); assert.equal(await login(p, 'ana'), 'ok');
    const ana = 'casur-visitas-borrador:u-ana|pruebas|https://visitas.test#nota-registro:mismo', d = t => ({id: 'nota-registro:mismo', form: 'nota-registro', title: t, hash: '#/inicio', at: '2026-12-22T10:00:00Z', ids: {}, data: {fields: {t}}});
    await run(p, async (imp, d) => { (await imp('store.js')).putDraft(d); }, d('DE ANA')); assert.ok((await raw(p))[ana], 'clave propia');
    await silentOwner(p, {id: 'u-beto', name: 'Beto QA', environment: 'pruebas', endpoint: 'https://visitas.test'}); const q = await tab(ctx); assert.deepEqual(await list(q), [], 'Beto no ve lo de Ana');
    await run(q, async (imp, d) => { (await imp('store.js')).putDraft(d); }, d('DE BETO')); await run(q, async imp => { (await imp('store.js')).deleteDraft('nota-registro:mismo'); }); assert.match((await raw(q))[ana] || '', /DE ANA/, 'el de Ana sigue intacto');
    assert.deepEqual(await run(q, async imp => { const s = await imp('store.js'); return [s.unsavedForms().length, s.ownForms().length]; }), [1, 0], 'impide otra entrada, pero no que Beto retire lo suyo'); await ctx.close();
  });
  await check('Ventana congelada que no recibió el aviso: al volver a la app se detecta y se cierra lo que estaba a la vista', async () => {
    const {ctx, p} = await open(browser, {route}); assert.equal(await login(p, 'ana'), 'ok'); await go(p, '#/registrar', '[data-change]'); await p.click('[data-change]'); await p.waitForSelector('.vc-sheet');
    await silentOwner(p, {id: 'u-beto', name: 'Beto QA', environment: 'pruebas', endpoint: 'https://visitas.test'}); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('[data-stale-tab]', {state: 'attached'}); assert.equal(await sel(p), 0, 'hojas cerradas'); await ctx.close();
  });
  await check('Primer inicio de sesión en otra ventana: el formulario abierto no se pierde y lo posterior puede copiarse', async () => {
    const {ctx, p} = await open(browser, {route}); await write(p, 'Antes del aviso'); const q = await tab(ctx);
    await fill(p); await p.fill('[data-text]', 'Antes del aviso y algo más'); await p.waitForTimeout(300); await free(p); assert.equal(await login(q, 'ana'), 'ok'); await p.waitForSelector('[data-stale-tab]');
    assert.match((await list(q))[0]?.text || '', /Antes del aviso/); assert.match(await p.locator('[data-stray]').innerText(), /Copialo antes de recargar/); assert.equal((await checkpoint(p)).ok, false, 'no se actualiza hasta copiar o recargar');
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); await p.bringToFront(); await p.screenshot({path: path.join(out, 'ventana-desactualizada.png')}); await p.click('[data-copy-stray]'); await p.waitForTimeout(200); assert.match(await p.evaluate(() => navigator.clipboard.readText()), /Antes del aviso y algo más/); assert.equal((await checkpoint(p)).ok, true); await ctx.close();
  });
  await check('Cerrar sesión en otra ventana: el formulario y las hojas abiertas se guardan, se ocultan y vuelven solo con su dueño', async () => {
    const {ctx, p} = await open(browser, {route}); assert.equal(await login(p, 'ana'), 'ok'); const id = await run(p, async (imp, a) => { const M = await imp('model.js'), c = await M.contextFor(a.farm, a.key); return (await M.createFollowup({kind: 'solicitud', context: c, text: 'Urea', extra: {category: 'fertilizantes', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq'}]}})).id; }, A);
    await go(p, '#/seguimiento/' + id, '[data-res-add]'); await p.click('[data-res-add]'); await p.fill('[data-r-note]', 'Reserva a medias de Ana'); const q = await tab(ctx); await run(q, async imp => { await (await imp('sync.js')).endSession(); });
    await p.waitForFunction(() => document.body.hasAttribute('data-locked')); await p.waitForTimeout(400); assert.equal(await sel(p), 0, 'la hoja no queda a la vista'); assert.match(p.url(), /#\/datos/); assert.equal(await stored(p, 'Reserva a medias de Ana'), true);
    assert.equal(await login(q, 'beto'), 'OTHER_OWNER'); assert.equal(await login(q, 'ana'), 'ok'); await p.waitForFunction(() => !document.body.hasAttribute('data-locked')); assert.match((await list(p)).map(d => d.text).join(), /Reserva a medias de Ana/); await ctx.close();
  });
  await check('Copia de emergencia de otra persona: no se ofrece, no se recupera y no se borra', async () => {
    const {ctx, p} = await open(browser, {route}); assert.equal(await login(p, 'ana'), 'ok'); assert.equal(await run(p, async imp => (await imp('store.js')).keepPending('hallazgo-ana', {observation: 'De Ana'})), true);
    await silentOwner(p, {id: 'u-beto', name: 'Beto QA', environment: 'pruebas', endpoint: 'https://visitas.test'}); const q = await tab(ctx); assert.doesNotMatch(await toastText(q), /sin guardar de la sesión anterior/);
    assert.deepEqual(await run(q, async imp => { const s = await imp('store.js'); s.clearPending('hallazgo-ana'); return [s.listPending(), !!s.readPending('hallazgo-ana')]; }), [[], false]); assert.match(Object.values(await raw(q)).join(), /De Ana/); await ctx.close();
  });
  await check('Vista previa: se identifica en pantalla y el acceso se rechaza sin enviar nada al servidor', async () => {
    const H = 'https://pr-85.casur-maestro-ux-review.pages.dev/', ctx = await browser.newContext(mobile); let out = 0;
    await ctx.route(H + '**', async r => { const x = await ctx.request.get(new URL(r.request().url().slice(H.length), base).href); await r.fulfill({response: x}); });
    await ctx.route(/^https:\/\/visitas\.test\//, r => { out++; return r.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'produccion', user: users.ana}}); });
    const p = await ctx.newPage(); p.setDefaultTimeout(12000); await p.goto(H + 'modules/visitas/'); await ready(p); await p.waitForFunction(() => /VISTA PREVIA/.test(document.querySelector('#envBadge').innerText)); await p.screenshot({path: path.join(out_, 'vista-previa.png')});
    assert.equal(await login(p, 'ana'), 'PREVIEW'); await p.waitForTimeout(200); assert.equal(out, 0, 'ni la contraseña ni un aviso previo salen del navegador'); await go(p, '#/datos', '[data-preview-note]'); assert.equal(await p.locator('[data-sync-login]').count(), 0, 'no se ofrece escribir la contraseña'); assert.equal(await run(p, async imp => (await imp('store.js')).getSetting('deviceOwner', null)), null); await ctx.close();
  });
  await check('Marca de identidad vieja (tras usar 1.10.0): se corrige sola y no bloquea a la persona correcta', async () => {
    const {ctx, p} = await open(browser, {route}); assert.equal(await login(p, 'ana'), 'ok'); await p.evaluate(() => localStorage.setItem('casur-visitas-identidad', 'otra|x|y')); await write(p, 'Con marca vieja'); await p.waitForTimeout(500);
    assert.equal(await p.locator('[data-stale-tab]').count(), 0); assert.equal(await stored(p, 'Con marca vieja'), true); assert.equal(await p.inputValue('[data-text]'), 'Con marca vieja'); await ctx.close();
  });
}

/* ---------- Fotografías ---------- */
async function fotos(browser) {
  const T = '2026-12-20T15:00:00.000Z', sha = c => c.repeat(64), prod = {code: '993', name: 'Pansaco', zone: '5-Productores'}, gets = {}, mode = {}, puts = [], pushed = []; let feed = [];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), pngSha = require('crypto').createHash('sha256').update(png).digest('hex');
  const route = async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === '/auth/login') return r.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u-qa', name: 'QA', role: 'tecnico'}}});
    if (u.pathname === '/v1/changes' && m === 'GET') { const s = +u.searchParams.get('since') || 0; return r.fulfill({json: {changes: feed.filter(c => c.seq > s), cursor: Math.max(s, 0, ...feed.map(c => c.seq)), hasMore: false}}); }
    if (u.pathname === '/v1/changes') { const x = JSON.parse(r.request().postData()); pushed.push(...x.changes.map(c => ({...c, deviceId: x.deviceId}))); return r.fulfill({json: {results: x.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
    if (u.pathname.startsWith('/v1/blobs/')) { const h = u.pathname.split('/').pop(); if (m === 'GET') { gets[h] = (gets[h] || 0) + 1; const k = mode[h] || 404; return k === 'ok' ? r.fulfill({status: 200, contentType: 'image/png', body: png}) : r.fulfill({status: k, json: {error: 'x'}}); } if (m === 'HEAD') return r.fulfill({status: 404, body: ''}); puts.push(h); return r.fulfill({status: 507, json: {error: 'cuota'}}); }
    return r.fulfill({json: {}}); };
  const {ctx, p} = await open(browser, {route}), sync = () => run(p, async imp => { const Y = await imp('sync.js'); await Y.syncNow(); });
  const row = (id, seq, extra) => ({store: 'photos', id, rev: 1, seq, data: {id, rev: 1, type: 'image/png', size: png.length, name: id + '.png', takenAt: T, addedAt: T, updatedAt: T, location: {source: 'none'}, producer: prod, lotKey: A.key, ...extra}});
  await check('Archivo inexistente, sin permiso, error temporal, dañado y solo local: cada uno con su motivo, sin reintento infinito', async () => {
    feed = [row('foto-404', 1, {sha256: sha('a')}), row('foto-403', 2, {sha256: sha('b')}), row('foto-500', 3, {sha256: sha('c')}), row('foto-mal', 4, {sha256: sha('d')}), row('foto-local', 5, {cloudPolicy: 'local', originalSha256: sha('e')}), row('foto-ok', 6, {sha256: pngSha})];
    Object.assign(mode, {[sha('a')]: 404, [sha('b')]: 403, [sha('c')]: 500, [sha('d')]: 'ok', [pngSha]: 'ok'});
    await run(p, async imp => { await (await imp('sync.js')).login('https://visitas.test', 'qa', 'x'); }); for (let i = 0; i < 4; i++) await sync();
    assert.deepEqual([gets[sha('a')], gets[sha('b')], gets[sha('c')], gets[sha('d')], gets[pngSha]], [1, 1, 1, 1, 1], 'un intento por espera programada: ' + JSON.stringify(gets));
    const st = await run(p, async imp => { const s = await imp('store.js'), Y = await imp('sync.js'), o = {}; for (const x of await s.all('photos')) o[x.id] = await Y.availabilityOf(x); return o; });
    assert.deepEqual(st, {'foto-404': 'inexistente', 'foto-403': 'sin-permiso', 'foto-500': 'temporal', 'foto-mal': 'danado', 'foto-local': 'solo-origen', 'foto-ok': 'original'});
    await go(p, '#/datos', '[data-unavailable]'); await p.locator('[data-unavailable]').screenshot({path: path.join(out, 'fotos-motivos.png')});
  });
  await check('Recuperación manual: cuando el archivo ya está, «Reintentar» lo descarga', async () => {
    feed.push({...row('foto-404', 7, {sha256: pngSha}), rev: 2}); feed.at(-1).data.rev = 2; mode[pngSha] = 404; await sync(); assert.equal(await run(p, async imp => !!(await (await imp('store.js')).get('photos', 'foto-404')).blob), false);
    mode[pngSha] = 'ok'; await go(p, '#/evidencia/foto-404', '[data-retry-photo]'); await p.screenshot({path: path.join(out, 'foto-inexistente.png')}); await p.click('[data-retry-photo]'); await p.waitForFunction(() => !document.querySelector('[data-retry-photo]')); assert.equal(await run(p, async imp => !!(await (await imp('store.js')).get('photos', 'foto-404')).blob), true);
  });
  await check('Almacenamiento agotado (507): la foto espera y los demás registros se envían; el equipo se identifica', async () => {
    pushed.length = 0; await run(p, async (imp, a) => { const P = await imp('photos.js'), s = await imp('store.js'), M = await imp('model.js'), c = document.createElement('canvas'); c.width = c.height = 200; const x = await M.contextFor(a.farm, a.key), bl = await new Promise(r => c.toBlob(r, 'image/jpeg'));
      const {record} = await P.createPhotoRecord(new File([bl], 'y.jpg', {type: 'image/jpeg'}), {source: 'gallery', producer: x.producer, lotKey: a.key, record: x.record}); await s.put('photos', {...record, category: 'malezas'}); await M.createFollowup({kind: 'atencion', context: x, text: 'Llamada', extra: {medium: 'Teléfono'}}); }, A); await sync();
    assert.ok(pushed.some(c => c.store === 'followups'), 'la atención se envió'); assert.ok(puts.length >= 1); return 'deviceId ' + String(pushed[0].deviceId || '').replace(/[0-9a-f]{8}-[0-9a-f-]+/, 'UUID');
  });
  await check('Quitar la categoría de una foto la deja «Sin categoría»', async () => {
    const id = await run(p, async imp => (await (await imp('store.js')).all('photos')).find(x => x.category === 'malezas').id); await go(p, '#/evidencia/' + id, '[data-category]'); await p.selectOption('[data-category]', ''); await p.waitForTimeout(900);
    assert.equal(await run(p, async (imp, id) => (await (await imp('store.js')).get('photos', id)).category || null, id), null);
  });
  await check('Eliminados: fuera de listas, indicadores e informes; disponibles en la consulta de auditoría', async () => {
    const r = await run(p, async (imp, a) => { const s = await imp('store.js'), M = await imp('model.js'), RP = await imp('reports.js'), R = await imp('rules.js'), at = new Date().toISOString(), f = (await s.all('followups'))[0], ph = await s.get('photos', 'foto-ok');
      const v = await M.createVisit({farmCode: a.farm, lotKeys: [a.key]}); await s.put('visits', {...v, deletedAt: at, rev: v.rev + 1}); await s.put('followups', {...f, text: 'TEXTO-ELIMINADO', deletedAt: at, rev: f.rev + 1}); await s.put('photos', {...ph, deletedAt: at, rev: 9});
      const e = await M.everything(), raw = {visits: await s.all('visits'), findings: [], followups: await s.all('followups'), photos: await s.all('photos')}, d = await M.deletedRecords(), k = R.indicators(raw, {from: '2026-01-01', to: '2030-01-01'});
      return {vis: [e.visits.some(x => x.id === v.id), e.followups.some(x => x.id === f.id), e.photos.some(x => x.id === ph.id)], live: RP.liveData(raw).followups.some(x => x.id === f.id), aud: JSON.stringify(d).includes(f.id) && JSON.stringify(d).includes(v.id), k: JSON.stringify(k).includes(f.id)}; }, A);
    assert.deepEqual(r, {vis: [false, false, false], live: false, aud: true, k: false});
  });
  await ctx.close();
}

(async () => {
  const S = {integridad: integridad(1), 'integridad-lenta': integridad(6), gps, navegacion, borradores, persistencia, identidad, fotos}, names = only ? only.split(',') : Object.keys(S), browser = await chromium.launch(), queue = [...names];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) { const n = queue.shift(); await S[n](browser).catch(e => { results.push(['FAIL', n, first(e)]); console.log('FAIL · sección ' + n + ' · ' + first(e)); }); } }));
  await check('Sin errores de página', async () => assert.deepEqual([...new Set(pageErrors)], []));
  await browser.close(); fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
  const ok = results.filter(r => r[0] === 'PASS').length; console.log(`${ok}/${results.length} PASS`); process.exit(ok === results.length ? 0 : 1);
})();
