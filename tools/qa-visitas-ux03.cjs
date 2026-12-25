// QA visual y funcional Visitas UX03 — iconografía agronómica, mapas y evidencias: colección ilustrada y compacta
// (sin repetidos, también en Canvas), catálogo de hallazgos equilibrado, mapa de Pansaco y de otra hacienda (contorno de
// la hacienda, suerte elegida visible sobre la ficha, evidencias GPS / GPS aproximado / sin ubicación), selector de
// suertes con las 49 suertes de Pansaco (búsqueda, varias, todas, finca completa), galerías con etapa y antes/después
// solo cuando existe el par real, etiquetas con y sin minimapa (vertical y horizontal) con el original intacto y
// reapertura sin conexión. Anchos 360, 390, 412, 768 y 1536. Perfil aislado; datos SINTÉTICOS sobre fincas reales del
// Maestro (solo lectura); servidor de sincronización SIMULADO (https://visitas.test). No contacta ningún servicio real.
// Uso: node tools/qa-visitas-ux03.cjs BASE_URL OUT_DIR [--solo-capturas] [--anchos=360,390,412,768,1536]
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, ...flags] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-ux03.cjs BASE_URL OUT_DIR [--solo-capturas] [--anchos=360,390,412,768,1536]');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [], ONLY_SHOTS = flags.includes('--solo-capturas');
const WIDTHS = (flags.find(f => f.startsWith('--anchos='))?.split('=')[1] || '360,390,412,768,1536').split(',').map(Number);
const check = async (name, fn) => { if (ONLY_SHOTS) { try { await fn(); } catch { /* solo capturas */ } return; }
  try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 3).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 3).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

async function mockServer(ctx) {
  await ctx.route(/^https:\/\/visitas\.test\//, async route => {
    const u = new URL(route.request().url()), method = route.request().method();
    if (u.pathname === '/auth/login') return route.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u-qa', name: 'Técnico QA', role: 'tecnico'}}});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    if (u.pathname === '/v1/changes') { const b = JSON.parse(route.request().postData()); return route.fulfill({json: {results: b.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: 200, body: ''});
    return route.fulfill({json: {}});
  });
}
// Semilla: hallazgos con GPS del dispositivo dentro de la suerte 21 de Pansaco (agrupables), uno sin GPS; fotos con GPS
// de cámara, GPS aproximado y sin ubicación; una recomendación con foto de VERIFICACIÓN (par antes/después real) y otro
// hallazgo con foto pero sin seguimiento (no debe generar par).
async function seed() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const s = await imp('store.js'), M = await imp('model.js'), SY = await imp('sync.js'), P = await imp('photos.js'), G = await imp('geo.js'), MA = await imp('maestro.js');
  await s.setSetting('author', 'Técnico QA');
  await SY.login('https://visitas.test', 'qa@qa', 'x');
  await M.setManualTarget('993', '993|21');
  const lots = await G.allLotFeatures(), f21 = lots.find(f => f.properties.lotId === '99321'), [lon, lat] = f21.properties.anchor;
  const ctx21 = await M.contextFor('993', '993|21'), ctx22 = await M.contextFor('993', '993|22');
  const fix = (i, acc = 6) => ({lat: lat + (i % 3) * 0.00012, lon: lon + Math.floor(i / 3) * 0.00012, accuracy: acc, at: new Date().toISOString()});
  const fs = [];
  for (let i = 0; i < 6; i++) fs.push(await M.createFinding({context: ctx21, categoryId: ['malezas', 'plagas', 'riego', 'enfermedades', 'cosecha', 'drenaje'][i], observation: 'QA UX03 ' + i, gpsFix: fix(i)}));
  const noGps = await M.createFinding({context: ctx22, categoryId: 'estres', observation: 'Sin GPS (no se dibuja)'});
  const mk = async (color, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#E8D27A'; for (let x = 0; x < w; x += 24) g.fillRect(x, 0, 6, h); return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)); };
  const put = async (blob, name, extra, loc) => { const {record} = await P.createPhotoRecord(new File([blob], name, {type: 'image/jpeg'}), {source: 'gallery', ...extra}); if (loc) record.location = loc; await s.put('photos', record); return record; };
  const before = await put(await mk('#3E7B4F', 1200, 1600), 'antes.jpg', {findingId: fs[0].id, producer: ctx21.producer, lotKey: '993|21', record: ctx21.record}, {lat: lat + 0.0001, lon, accuracy: 5, source: 'exif'});
  const rec = await M.createFollowup({kind: 'recomendacion', finding: fs[0], text: 'Control dirigido de coquito'});
  const after = await put(await mk('#5E8F3A', 1600, 1200), 'despues.jpg', {followupId: rec.id, producer: ctx21.producer, lotKey: '993|21', record: ctx21.record, role: 'verificacion'}, {lat: lat + 0.0003, lon: lon + 0.0001, accuracy: 70, source: 'device-before', approximate: true});
  const lone = await put(await mk('#4C7A3D', 900, 1200), 'sin-par.jpg', {findingId: fs[1].id, producer: ctx21.producer, lotKey: '993|21', record: ctx21.record}, {source: 'none'});
  await SY.syncNow().catch(() => {});
  const {reader, byLotCode} = await MA.maestro();
  const other = lots.map(f => byLotCode.get(f.properties.lotId)).find(r => r && r.identity.farmCode !== '993' && ['CV', 'Compra Venta'].includes(r.farm?.tenure));
  return {f0: fs[0].id, noGps: noGps.id, before: before.id, after: after.id, lone: lone.id, rec: rec.id, otherFarm: other?.identity.farmCode || null, otherName: other?.farm?.name || '', pansacoLots: reader.lotsOf('993').filter(r => r.state.presence !== 'absent').length};
}

(async () => {
  const browser = await chromium.launch(), errors = [];
  for (const w of WIDTHS) {
    const mobile = w < 720, label = mobile ? `movil${w}` : w < 1024 ? `tableta${w}` : `pc${w}`;
    const ctx = await browser.newContext({viewport: {width: w, height: mobile ? 844 : 900}, deviceScaleFactor: w === 390 || w === 1536 ? 2 : 1, isMobile: mobile, hasTouch: mobile}); await mockServer(ctx);
    const page = await ctx.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(`${label}: ${String(e?.message ?? e)}`));
    await page.goto(V); await ready(page); const ids = await page.evaluate(seed);
    const go = async (hash, ms = 1400) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(ms); };
    const shot = (name, full = true) => page.screenshot({path: path.join(out, `${label}-${name}.png`), fullPage: full});
    const noOverflow = async where => { const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 1, `${where}: desborde horizontal de ${o} px`); };

    // ---------- Iconografía (una vez: es independiente del ancho) ----------
    if (w === WIDTHS[0]) await check('Iconografía: ilustrada y compacta sin repetidos, una por categoría y tipo, y render en Canvas', async () => {
      const r = await page.evaluate(async () => {
        const A = await import(new URL('js/agro-icons.js', location.href).href), L = await import(new URL('js/labels.js', location.href).href), C = await import(new URL('js/catalog.js', location.href).href);
        const names = A.AGRO_ICON_NAMES, ill = names.map(n => A.illustratedMarkup(n)), cmp = names.map(n => A.compactMarkup(n));
        const catIcons = C.CATEGORIES.map(c => c.icon), missing = catIcons.filter(i => !names.includes(i));
        const ink = [];
        for (const n of names) for (const [fn, box] of [[L.drawIllustration, 64], [L.drawIcon, 24]]) {
          const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); fn(g, n, 0, 0, 64, '#1B4D5C');
          const d = g.getImageData(0, 0, 64, 64).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) k++; ink.push({n, box, k});
        }
        return {n: names.length, uniqIll: new Set(ill).size, uniqCmp: new Set(cmp).size, cats: C.CATEGORIES.length, uniqCat: new Set(catIcons).size, missing, empty: ink.filter(x => x.k < 40).map(x => x.n + '@' + x.box), external: [...ill, ...cmp].filter(m => /https?:|xlink:href|<image/.test(m)).length};
      });
      assert.ok(r.n >= 28, 'íconos: ' + r.n); assert.equal(r.uniqIll, r.n, 'ilustraciones repetidas'); assert.equal(r.uniqCmp, r.n, 'compactos repetidos');
      assert.equal(r.uniqCat, r.cats, 'dos categorías comparten ícono'); assert.deepEqual(r.missing, []); assert.deepEqual(r.empty, [], 'render Canvas vacío'); assert.equal(r.external, 0, 'recursos externos en los SVG');
    });

    // ---------- Registrar: categorías equilibradas ----------
    await go('#/registrar?todas=1', 1800); await shot('01-registrar');
    await check(`${label} · Registrar: 20 categorías ilustradas, familias sin huecos ni tarjetas huérfanas estiradas`, async () => {
      const fam = await page.$$eval('.vc-family', l => l.map(f => { const chips = [...f.querySelectorAll('.vc-catchip')].map(c => { const r = c.getBoundingClientRect(); return {w: r.width, h: r.height, top: Math.round(r.top), ill: !!c.querySelector('svg.vc-agroill')}; }); return {n: chips.length, chips}; }));
      const all = fam.flatMap(f => f.chips); assert.equal(all.length, 20, 'categorías: ' + all.length); assert.ok(all.every(c => c.ill), 'categoría sin ilustración');
      for (const f of fam) {
        const ws = f.chips.map(c => c.w), ratio = Math.max(...ws) / Math.min(...ws); assert.ok(ratio <= 1.55, `familia de ${f.n}: anchos desiguales ×${ratio.toFixed(2)}`);
        const rows = Object.values(f.chips.reduce((a, c) => { (a[c.top] ??= []).push(c.h); return a; }, {})); for (const r of rows) assert.ok(Math.max(...r) - Math.min(...r) <= 1, 'alturas desiguales en una fila');
      }
      const hs = all.map(c => c.h); assert.ok(Math.max(...hs) <= 150, 'tarjeta demasiado alta: ' + Math.max(...hs));
      await noOverflow('Registrar');
    });

    // ---------- Mapa: Pansaco con la suerte 21 y evidencias ----------
    await go('#/mapa?finca=993&suerte=993%7C21', 5500); await shot('02-mapa-pansaco', false);
    await check(`${label} · Mapa Pansaco: contorno de hacienda, suerte elegida visible sobre la ficha y leyenda`, async () => {
      const d = await page.evaluate(() => { const m = window.CASUR_VISITAS_MAP; return {edge: m.farmEdge(), head: m.head(), ev: m.evidence(), legend: document.querySelector('[data-legend]')?.innerText || ''}; });
      assert.ok(d.edge, 'sin contorno de hacienda'); assert.match(d.head || '', /PANSACO|Pansaco/i); assert.match(d.head, /Cód\. finca 993/);
      assert.match(d.legend, /Límite de hacienda/); assert.match(d.legend, /Suerte elegida/);
      const vis = await page.evaluate(() => { const lab = [...document.querySelectorAll('.vc-maplabel')].find(n => n.textContent.trim() === 'S. 21'); const card = document.querySelector('[data-card]').getBoundingClientRect(); if (!lab) return {ok: false, why: 'sin etiqueta S. 21'}; const r = lab.getBoundingClientRect(); const wide = card.width < innerWidth * 0.7; return {ok: wide ? r.right < card.left : r.bottom < card.top, r: [r.left, r.top], card: [card.left, card.top]}; });
      assert.ok(vis.ok, 'la suerte elegida queda bajo la ficha: ' + JSON.stringify(vis));
    });
    await check(`${label} · Mapa: GPS verificable y aproximado diferenciados; sin coordenadas no se dibujan (nunca centroides)`, async () => {
      const ev = await page.evaluate(() => window.CASUR_VISITAS_MAP.evidence());
      assert.equal(ev.exact, 7, 'GPS verificables: 6 hallazgos + 1 foto EXIF'); assert.equal(ev.approx, 1, 'GPS aproximado: 1 foto');
      assert.ok(ev.drawn >= 1 && ev.drawn <= 8, 'marcas dibujadas: ' + ev.drawn);
      const card = await page.locator('[data-card]').innerText(); assert.match(card, /3 fotos \(2 con GPS\)/); assert.match(card, /hallazgos? \(6 con GPS\)/);
      // Alejar: los puntos cercanos se agrupan en un círculo con el número.
      await page.locator('.leaflet-control-zoom-out').click(); await page.waitForTimeout(700); await page.locator('.leaflet-control-zoom-out').click(); await page.waitForTimeout(900);
      const ev2 = await page.evaluate(() => window.CASUR_VISITAS_MAP.evidence()); assert.ok(ev2.clusters >= 1, 'sin agrupación al alejar');
    });
    // Otra hacienda (búsqueda) sin evidencias propias.
    await check(`${label} · Mapa de otra hacienda: encabezado y contorno propios`, async () => {
      assert.ok(ids.otherFarm, 'no se encontró otra hacienda con geometría');
      await page.goto(V + 'index.html#/mapa?finca=' + ids.otherFarm, {waitUntil: 'load'}); await ready(page); await page.waitForTimeout(5000);
      const d = await page.evaluate(() => ({edge: window.CASUR_VISITAS_MAP.farmEdge(), head: window.CASUR_VISITAS_MAP.head(), vis: window.CASUR_VISITAS_MAP.visible()}));
      assert.ok(d.edge, 'sin contorno'); assert.ok(d.vis > 0); if (d.head) assert.match(d.head, new RegExp('Cód\\. finca ' + ids.otherFarm));
      await shot('03-mapa-otra-hacienda', false);
    });

    // ---------- Nueva visita: selector de suertes (49 de Pansaco) ----------
    await page.goto(V + 'index.html#/nueva?finca=993&suerte=993%7C21', {waitUntil: 'load'}); await ready(page); await page.click('[data-lots-show]'); await page.waitForSelector('[data-lotpick]');
    await check(`${label} · Selector de suertes: 49 suertes de Pansaco con estado, búsqueda, varias, todas y finca completa`, async () => {
      assert.equal(ids.pansacoLots, 49); assert.equal(await page.locator('[data-lotpick]').count(), 49);
      const st = await page.$$eval('.vc-lotpick__st', l => [...new Set(l.map(e => e.textContent))]); assert.ok(st.includes('Molienda') && st.length >= 3, 'estados: ' + st);
      assert.match(await page.textContent('[data-lots-sum]'), /1 de 49 suertes elegidas: 21/);
      await page.fill('[data-lotq]', '22'); assert.equal(await page.locator('[data-lotpick]:visible').count(), 1); await page.locator('[data-lotpick]:visible [data-lot]').check();
      await page.fill('[data-lotq]', 'semilla'); const sem = await page.locator('[data-lotpick]:visible').count(); assert.ok(sem >= 1 && sem < 49, 'búsqueda por estado: ' + sem);
      await page.fill('[data-lotq]', ''); assert.match(await page.textContent('[data-lots-sum]'), /2 de 49 suertes elegidas: 21, 22/);
      await page.locator('[data-lots-all]').click(); assert.equal(await page.locator('[data-lot]:checked').count(), 49);
      const h = await page.locator('.vc-lotpicks').evaluate(e => e.getBoundingClientRect().height); assert.ok(h <= 470, 'lista sin desplazamiento propio: ' + h);
      await shot('04-nueva-visita-suertes');
      await page.locator('[data-lots-none]').click(); assert.equal(await page.locator('[data-lot]:checked').count(), 0);
      await page.locator('[data-scope="finca"]').click(); assert.match(await page.locator('.vc-fsec').first().innerText(), /finca completa.*49 suertes/i);
      await noOverflow('Nueva visita');
    });

    // ---------- Evidencias: miniaturas y antes/después real ----------
    await page.goto(V + 'index.html#/evidencias', {waitUntil: 'load'}); await ready(page); await page.waitForTimeout(1500); await shot('05-evidencias');
    await check(`${label} · Galería: etapa, suerte y fecha, GPS / GPS aprox. y antes/después solo con el par real`, async () => {
      const tiles = await page.$$eval('[data-list] .vc-gallery .vc-ph', l => l.map(t => ({st: t.querySelector('.vc-ph__stage')?.dataset.stage, id: t.querySelector('.vc-ph__id')?.innerText || '', tag: t.querySelector('.vc-ph__tag')?.innerText || ''})));
      assert.equal(tiles.length, 3); assert.deepEqual([...new Set(tiles.map(t => t.st))].sort(), ['inicial', 'verificacion']);
      assert.ok(tiles.every(t => /^S\. 21 · /.test(t.id)), 'identificación: ' + tiles.map(t => t.id));
      assert.ok(tiles.some(t => /GPS aprox\./.test(t.tag)) && tiles.some(t => /^GPS/.test(t.tag)), 'GPS: ' + tiles.map(t => t.tag));
      const pairs = await page.locator('.vc-compare').count(); assert.equal(pairs, 1, 'pares antes/después: ' + pairs);
      await noOverflow('Evidencias');
    });
    await check(`${label} · Visor: navegación entre fotos e identificación de la etapa`, async () => {
      await page.goto(V + 'index.html#/hallazgo/' + ids.f0, {waitUntil: 'load'}); await ready(page); await page.waitForTimeout(1200);
      const t = page.locator('[data-photo]').first(); assert.ok(await t.count(), 'el hallazgo no muestra su foto'); { await t.click(); await page.waitForSelector('.vc-lightbox'); const info = await page.locator('.vc-lightbox__who').innerText() + ' ' + await page.locator('.vc-lightbox__info').innerText(); assert.match(info, /Pansaco · Suerte 21/); assert.match(info, /Evidencia (inicial|verificación)/); await page.locator('[data-a="close"]').click(); }
    });

    // ---------- Etiquetas (una vez en móvil y una en PC) ----------
    if (w === 390 || w === 1536) await check(`${label} · Etiquetas: vertical/horizontal, con y sin mapa legible, GPS aproximado sin punto inventado y original intacto`, async () => {
      const r = await page.evaluate(async ({before, after}) => {
        const s = await import(new URL('js/store.js', location.href).href), L = await import(new URL('js/labels.js', location.href).href), P = await import(new URL('js/photos.js', location.href).href);
        const out = [];
        for (const [id, variant] of [[before, 'interna'], [after, 'tecnica'], [before, 'sinmapa']]) {
          const p = await s.get('photos', id), sha0 = p.sha256, b = await L.labeledPhoto({photo: p, variant});
          const again = await s.get('photos', id), shaNow = await P.sha256(again.blob);
          out.push({variant, layout: b.layout, same: again.sha256 === sha0 && again.blob.size === p.blob.size, shaNow: shaNow || null, sha0, url: URL.createObjectURL(b), orient: b.layout.W > b.layout.H ? 'h' : 'v'});
        }
        const quick = {id: 'foto-qa', blob: (await s.get('photos', before)).blob, location: {source: 'none'}, producer: {code: '993', name: 'Pansaco'}, lotKey: '993|21', addedAt: new Date().toISOString()};
        const qb = await L.labeledPhoto({photo: quick, variant: 'sinmapa'}); out.push({variant: 'rapida', layout: qb.layout, url: URL.createObjectURL(qb)});
        return out;
      }, ids);
      for (const x of r.slice(0, 2)) { const ratio = x.layout.mapW / x.layout.W; assert.ok(x.layout.withMap && ratio >= 0.25 && ratio <= 0.38, `${x.variant}: mapa ${ratio}`); assert.ok(x.same, 'el original cambió'); if (x.shaNow) assert.equal(x.shaNow, x.sha0); }
      assert.deepEqual(r.slice(0, 2).map(x => x.orient), ['v', 'h']); assert.equal(r[2].layout.mapW, 0); assert.equal(r[1].layout.gps, 'aproximada'); assert.equal(r[1].layout.map.punto, null, 'una posición aproximada no se dibuja como punto');
      for (const [i, x] of r.entries()) { const b64 = await page.evaluate(async u => { const b = await (await fetch(u)).blob(); return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(',')[1]); fr.readAsDataURL(b); }); }, x.url); fs.writeFileSync(path.join(out, `${label}-etiqueta-${i + 1}-${x.variant}.jpg`), Buffer.from(b64, 'base64')); }
    });

    // ---------- Reapertura sin conexión ----------
    await check(`${label} · Sin conexión: reabren Registrar, mapa, nueva visita y evidencias`, async () => {
      await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
      await ctx.setOffline(true);
      for (const [h, sel] of [['#/registrar', '.vc-catchip, .vc-op'], ['#/mapa?finca=993', '.vc-maplabel, [data-status]'], ['#/nueva?finca=993', '[data-lots-show]'], ['#/evidencias', '.vc-ph']]) {
        await page.goto(V + 'index.html' + h, {waitUntil: 'load'}); await ready(page); await page.waitForSelector(sel, {timeout: 20000});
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
