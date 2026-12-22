// UX05 F0–F1 · base segura y campo confiable. Datos sintéticos; servidor simulado dentro del navegador (nunca producción).
// Uso: node tools/qa-visitas-ux05.cjs BASE_URL OUT_DIR [secciones separadas por coma]
// Secciones: integridad, integridad-lenta, gps, navegacion, borradores, fotos. Sirve también contra 1.10.0 (evidencia «antes»).
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, only] = process.argv.slice(2); if (!base || !out) throw Error('Uso: node tools/qa-visitas-ux05.cjs BASE_URL OUT_DIR [secciones]');
fs.mkdirSync(out, {recursive: true}); process.stdout.on('error', () => {});
const V = new URL('modules/visitas/', base).href, results = [], pageErrors = [];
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
    ['visita formal', async () => { await go(p, '#/nueva?finca=993&suerte=' + encodeURIComponent(A.key), '[data-create]'); await p.locator('[data-lotpick] [data-lot]').nth(2).check(); await p.fill('[data-when]', '2026-12-01T08:30'); await p.locator('[data-when]').dispatchEvent('change'); },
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
  const S = {integridad: integridad(1), 'integridad-lenta': integridad(6), gps, navegacion, borradores, fotos}, names = only ? only.split(',') : Object.keys(S), browser = await chromium.launch(), queue = [...names];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) { const n = queue.shift(); await S[n](browser).catch(e => { results.push(['FAIL', n, first(e)]); console.log('FAIL · sección ' + n + ' · ' + first(e)); }); } }));
  await check('Sin errores de página', async () => assert.deepEqual([...new Set(pageErrors)], []));
  await browser.close(); fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
  const ok = results.filter(r => r[0] === 'PASS').length; console.log(`${ok}/${results.length} PASS`); process.exit(ok === results.length ? 0 : 1);
})();
