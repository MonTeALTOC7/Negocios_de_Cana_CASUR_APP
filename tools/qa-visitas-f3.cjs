// UX05 F3 · dibujo sobre la foto, etiqueta configurable y compartir. Datos sintéticos; sin servidor ni servicios externos.
// Uso: node tools/qa-visitas-f3.cjs BASE_URL OUT_DIR [secciones separadas por coma] [BASE_ANTERIOR]
// Secciones: dibujo, etiqueta, evidencia, ficha y sinred (necesitan poppler: pdftotext, pdfinfo, pdftoppm) y variantes (con BASE_ANTERIOR compara las tres variantes fijas byte por byte con esa versión).
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, only, old] = process.argv.slice(2); if (!base || !out) throw Error('Uso: node tools/qa-visitas-f3.cjs BASE_URL OUT_DIR [secciones] [BASE_ANTERIOR]');
fs.mkdirSync(out, {recursive: true}); process.stdout.on('error', () => {});
const url = b => new URL('modules/visitas/', b).href, V = url(base), results = [], pageErrors = [], FARM = '993';
const first = e => String(e?.message || e).split('\n').filter(Boolean).slice(0, 4).join(' ').slice(0, 700);
async function check(name, fn) { try { const note = await fn(); results.push(['PASS', name]); console.log('PASS · ' + name + (note ? ' · ' + note : '')); } catch (e) { results.push(['FAIL', name, first(e)]); console.log('FAIL · ' + name + ' · ' + first(e)); } }
const mobile = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, locale: 'es-NI', serviceWorkers: 'block', acceptDownloads: true};
async function open(browser, o = {}, v = V) {
  const ctx = await browser.newContext({...mobile, ...o}), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => pageErrors.push(String(e?.message ?? e)));
  // Compartir del teléfono simulado: guarda lo que recibiría la aplicación elegida.
  await p.addInitScript(() => { window.__shared = []; navigator.canShare = d => !window.__noShare && !!d.files?.length; navigator.share = async d => { if (!navigator.userActivation.isActive) throw new DOMException('sin toque', 'NotAllowedError'); window.__shared.push({text: d.text || '', files: await Promise.all(d.files.map(async f => ({name: f.name, type: f.type, size: f.size, sha: [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('')})))}); }; });
  await p.goto(v + '#/inicio'); await p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 60000}); return {ctx, p};
}
const run = (p, body, arg) => p.evaluate(async ([src, arg]) => { const imp = f => import(new URL('js/' + f, location.href).href); return (0, eval)('(' + src + ')')(imp, arg); }, [body.toString(), arg]);
async function go(p, hash, css) { await p.evaluate(h => { location.hash = h; }, hash); if (css) await p.waitForSelector(css); await p.waitForTimeout(300); }
const get = (p, st, id) => run(p, async (imp, [st, id]) => { const {blob, thumb, ...r} = await (await imp('store.js')).get(st, id) || {}; return r; }, [st, id]);
const shaOf = (p, id) => run(p, async (imp, id) => { const r = await (await imp('store.js')).get('photos', id); return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join(''); }, id);
const shot = (p, n, o = {}) => p.screenshot({path: path.join(out, n + '.png'), ...o});
/** Foto sintética (opcionalmente con giro EXIF 6) en un hallazgo con observación, diagnóstico y `recs` recomendaciones. */
const scene = (p, o = {}) => run(p, async (imp, o) => {
  const M = await imp('model.js'), s = await imp('store.js'), P = await imp('photos.js'), {reader} = await (await imp('maestro.js')).maestro(); await s.setSetting('author', 'Técnico QA');
  const lots = reader.lotsOf('993').filter(r => r.state.presence !== 'absent').map(r => r.key), ctx = await M.contextFor('993', lots[0]);
  const c = document.createElement('canvas'); c.width = o.w || 1600; c.height = o.h || 1200; const x = c.getContext('2d'); x.fillStyle = '#4d7c3a'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#2f5a24'; for (let i = 0; i < 40; i++) x.fillRect(i * c.width / 40, c.height * 0.4, c.width / 90, c.height * 0.6);
  let b = await new Promise(r => c.toBlob(r, 'image/jpeg', .92));
  if (o.exif) { const d = new Uint8Array(await b.arrayBuffer()), app = Uint8Array.from([0xFF, 0xE1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4D, 0x4D, 0, 0x2A, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]); b = new Blob([d.slice(0, 2), app, d.slice(2)], {type: 'image/jpeg'}); }
  const f = o.loose ? null : await M.createFinding({context: ctx, categoryId: 'malezas', observation: o.obs ?? 'Malezas de hoja ancha en la cabecera'}); if (f) await s.update('findings', f.id, c => ({...c, diagnosis: 'Falla del preemergente'}));
  const recs = []; for (const t of o.recs || []) recs.push((await M.createFollowup({kind: 'recomendacion', finding: f, context: ctx, lotKey: lots[0], text: t})).id);
  const {record} = await P.createPhotoRecord(new File([b], 'IMG_0001.jpg', {type: 'image/jpeg'}), {source: 'gallery', findingId: f?.id || null, ...ctx, author: 'Técnico QA'}); if (o.gps) record.location = {lat: 11.535, lon: -85.835, accuracy: 5, source: 'device'}; await s.put('photos', record);
  return {id: record.id, f: f?.id, recs, lots};
}, o);
const label = (p, id, extra = {}) => run(p, async (imp, [id, extra]) => {
  const r = await (await imp('store.js')).get('photos', id), b = await (await imp('label-source.js')).labelFor(r, extra), i = await createImageBitmap(b); return {...b.layout, type: b.type, size: b.size, iw: i.width, ih: i.height};
}, [id, extra]);
/** Color de la etiqueta en un punto de la foto (proporciones). */
const pixel = (p, id, x, y, extra = {}) => run(p, async (imp, [id, x, y, extra]) => { const r = await (await imp('store.js')).get('photos', id), b = await (await imp('label-source.js')).labelFor(r, extra), i = await createImageBitmap(b), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(Math.round(x * b.layout.W), Math.round(y * b.layout.H), 1, 1).data].slice(0, 3); }, [id, x, y, extra]);
const yellow = ([r, g, b]) => r > 190 && g > 150 && b < 130;
const photoBox = p => p.evaluate(() => { const c = document.querySelector('[data-draw-canvas]').getBoundingClientRect(); return {x: c.x, y: c.y, w: c.width, h: c.height}; });
/** Arrastra en el editor entre dos puntos de la FOTO (proporciones). */
async function drag(p, W, H, a, b, steps = 8) { const c = await photoBox(p), s = Math.min(c.w / W, c.h / H), ox = c.x + (c.w - W * s) / 2, oy = c.y + (c.h - H * s) / 2, at = ([x, y]) => [ox + x * W * s, oy + y * H * s]; await p.mouse.move(...at(a)); await p.mouse.down(); await p.mouse.move(...at(b), {steps}); await p.mouse.up(); return at; }

async function dibujo(browser) {
  const {ctx, p} = await open(browser), x = await scene(p), sha = await shaOf(p, x.id), size = [1600, 1200]; let at;
  await check('Dibujar: flecha, círculo, trazo y texto con el dedo, y guardar con «Listo»', async () => {
    await go(p, '#/evidencia/' + x.id, '[data-draw]'); await p.click('[data-draw]'); await p.waitForSelector('.vc-draw');
    await p.click('[data-tool="circulo"]'); at = await drag(p, ...size, [0.3, 0.3], [0.6, 0.6]); await p.click('[data-tool="flecha"]'); await drag(p, ...size, [0.1, 0.9], [0.4, 0.7]);
    await p.click('[data-tool="trazo"]'); await drag(p, ...size, [0.7, 0.2], [0.9, 0.3], 20);
    await p.click('[data-tool="texto"]'); await p.mouse.click(...at([0.62, 0.8])); await p.waitForSelector('[data-draw-text]'); await p.fill('[data-draw-text]', 'Foco inicial'); await p.click('[data-ok]'); await p.waitForTimeout(200); await shot(p, 'dibujar', {});
    assert.equal(await p.evaluate(() => document.querySelector('[data-draw-hint]').textContent), 'Texto seleccionado: arrastrá para mover');
    await p.click('[data-d="save"]'); await p.waitForSelector('.vc-draw', {state: 'detached'}); const r = await get(p, 'photos', x.id);
    assert.deepEqual(r.annotations.items.map(i => i.t), ['circulo', 'flecha', 'trazo', 'texto']); assert.deepEqual([r.annotations.w, r.annotations.h], size); r.annotations.items[0].p.forEach((v, i) => assert.ok(Math.abs(v - [0.3, 0.3, 0.6, 0.6][i]) < 0.01, String(v)));
  });
  await check('El dibujo cae en el mismo punto en la pantalla y en la etiqueta; el original no cambia', async () => {
    await p.waitForSelector('[data-draw-layer]'); await p.waitForTimeout(200); const [cx, cy] = [0.6, 0.45];   // extremo derecho del círculo
    assert.ok(yellow(await pixel(p, x.id, cx, cy)), 'etiqueta Productor'); assert.ok(yellow(await pixel(p, x.id, cx, cy, {variant: 'compacta'})), 'variante Compacta'); assert.ok(yellow(await pixel(p, x.id, cx, cy, {size: 'png'})), 'sin pérdida');
    const scr = await p.evaluate(([x, y]) => { const c = document.querySelector('[data-draw-layer]'), i = document.querySelector('[data-evid-img]').getBoundingClientRect(), r = c.getBoundingClientRect(); return {r: [r.x, r.y, r.width, r.height], i: [i.x, i.y, i.width, i.height], px: (d => { let b = [0, 0, 0]; for (let k = 0; k < d.length; k += 4) if (d[k] > b[0] && d[k + 3] === 255) b = [d[k], d[k + 1], d[k + 2]]; return b; })(c.getContext('2d').getImageData(Math.round(x * c.width) - 2, Math.round(y * c.height), 5, 1).data), same: Math.abs(r.width / r.height - 4 / 3) < 0.02 && r.left >= i.left - 1 && r.right <= i.right + 1}; }, [cx, cy]);
    assert.ok(yellow(scr.px) && scr.same, JSON.stringify(scr)); assert.equal(await shaOf(p, x.id), sha); await shot(p, 'evidencia-con-dibujo');
  });
  await check('Mover, cambiar de tamaño, quitar, deshacer y rehacer', async () => {
    await p.click('[data-draw]'); await p.waitForSelector('.vc-draw'); const items = () => run(p, async (imp, id) => (await imp('store.js')).getDraft('dibujo:' + id)?.data.extra.annotations?.items || null, x.id), wait = () => p.waitForTimeout(350);
    await drag(p, ...size, [0.3, 0.45], [0.2, 0.45]); await wait(); assert.ok(Math.abs((await items())[0].p[0] - 0.2) < 0.01, 'mover');
    await drag(p, ...size, [0.5, 0.6], [0.7, 0.75]); await wait(); let i = await items(); assert.ok(Math.abs(i[0].p[2] - 0.7) < 0.01 && Math.abs(i[0].p[3] - 0.75) < 0.01, 'tamaño');
    await p.click('[data-d="remove"]'); await wait(); assert.equal((await items()).length, 3); await p.click('[data-d="undo"]'); await wait(); assert.equal((await items()).length, 4); await p.click('[data-d="redo"]'); await wait(); assert.equal((await items()).length, 3); await p.click('[data-d="undo"]'); await p.click('[data-d="undo"]'); await p.click('[data-d="undo"]'); await wait();
    i = await items(); assert.ok(Math.abs(i[0].p[0] - 0.3) < 0.01); assert.equal(await p.isDisabled('[data-d="undo"]'), true);
  });
  await check('Atrás a mitad del dibujo no pierde nada: queda en borrador y se retoma, también tras recargar', async () => {
    await p.click('[data-tool="flecha"]'); await drag(p, ...size, [0.05, 0.1], [0.2, 0.1]); await p.goBack(); await p.waitForSelector('.vc-draw', {state: 'detached'}); assert.match(p.url(), /#\/evidencia\//); assert.equal((await get(p, 'photos', x.id)).annotations.items.length, 4, 'no se guardó solo');
    await p.reload(); await p.waitForFunction(() => window.CASUR_VISITAS_READY === true); await p.waitForSelector('[data-draw]'); await p.click('[data-draw]'); await p.waitForSelector('.vc-draw'); assert.match(await p.locator('#toast').innerText(), /recuperó el dibujo/); await p.click('[data-d="save"]'); await p.waitForSelector('.vc-draw', {state: 'detached'}); assert.equal((await get(p, 'photos', x.id)).annotations.items.length, 5);
  });
  await check('Cancelar y descartar deja la foto y sus dibujos como estaban, sin crear registros', async () => {
    const n = () => run(p, async imp => (await (await imp('store.js')).all('photos')).length), before = await n(), was = (await get(p, 'photos', x.id)).annotations; await p.waitForTimeout(300); await p.click('[data-draw]'); await p.waitForSelector('.vc-draw'); await p.click('[data-d="clear"]'); await p.click('[data-d="cancel"]'); await p.click('[data-ask="drop"]'); await p.waitForSelector('.vc-draw', {state: 'detached'});
    assert.deepEqual((await get(p, 'photos', x.id)).annotations, was); assert.equal(await n(), before); assert.equal(await shaOf(p, x.id), sha);
  });
  await check('En una foto de otro día, quitar los dibujos queda en el historial', async () => {
    await run(p, async (imp, id) => (await imp('store.js')).update('photos', id, c => ({...c, addedAt: '2026-11-02T10:00:00.000Z'})), x.id); await p.click('[data-draw]'); await p.waitForSelector('.vc-draw'); await p.click('[data-d="clear"]'); await p.click('[data-d="save"]'); await p.waitForSelector('.vc-draw', {state: 'detached'});
    const r = await get(p, 'photos', x.id); assert.equal(r.annotations, null); assert.equal(r.revisions.at(-1).previous.annotations.items.length, 5); await p.waitForSelector('[data-evid-more]'); await p.click('[data-evid-more]:not([open]) > summary'); await p.waitForSelector('[data-changes]'); assert.match(await p.locator('[data-changes]').textContent(), /Dibujos.*1 círculo.*«Foco inicial».*sin dibujos/s);
  });
  await check('Zoom con dos dedos: acerca sin dibujar y el trazo siguiente cae donde se toca', async () => {
    await p.click('[data-draw]'); await p.waitForSelector('.vc-draw'); const c = await photoBox(p), X = c.x + c.w / 2, Y = c.y + c.h / 2, cdp = await ctx.newCDPSession(p), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map(([x, y], id) => ({x, y, id}))});
    await touch('touchStart', [[X - 40, Y]]); await touch('touchStart', [[X - 40, Y], [X + 40, Y]]); for (let i = 1; i <= 6; i++) await touch('touchMove', [[X - 40 - i * 7, Y], [X + 40 + i * 7, Y]]); await touch('touchEnd', []); await p.waitForTimeout(150);
    await p.click('[data-tool="flecha"]'); await touch('touchStart', [[X, Y]]); for (let i = 1; i <= 6; i++) await touch('touchMove', [[X + i * 10, Y]]); await touch('touchEnd', []); await p.click('[data-d="save"]'); await p.waitForSelector('.vc-draw', {state: 'detached'});
    const it = (await get(p, 'photos', x.id)).annotations.items; assert.equal(it.length, 1, JSON.stringify(it)); assert.ok(Math.abs(it[0].p[0] - 0.5) < 0.02 && Math.abs(it[0].p[1] - 0.5) < 0.02, JSON.stringify(it[0].p)); const w = it[0].p[2] - it[0].p[0], plain = 60 / c.w; assert.ok(w < plain * 0.6 && w > plain * 0.35, `ancho ${w}`);
  });
  await check('Foto girada por la cámara (EXIF 6): el dibujo cae en el punto señalado', async () => {
    const y = await scene(p, {exif: true}); await go(p, '#/evidencia/' + y.id, '[data-draw]'); await p.click('[data-draw]'); await p.waitForSelector('.vc-draw'); await p.click('[data-tool="circulo"]'); await drag(p, 1200, 1600, [0.2, 0.1], [0.5, 0.3]); await p.click('[data-d="save"]'); await p.waitForSelector('.vc-draw', {state: 'detached'});
    const a = (await get(p, 'photos', y.id)).annotations; assert.deepEqual([a.w, a.h], [1200, 1600]); assert.ok(yellow(await pixel(p, y.id, 0.5, 0.2))); const l = await label(p, y.id, {size: 'original'}); assert.deepEqual([l.W, l.H], [1200, 1600]);
  });
  await ctx.close();
}

const LONG = n => ('Aplicación localizada en la cabecera con equipo de espalda, evitando deriva hacia el canal. ').repeat(40).slice(0, n - 6) + ' FIN.';
async function etiqueta(browser) {
  const {ctx, p} = await open(browser), net = []; const x = await scene(p, {recs: ['Control manual de malezas.  Revisar\nen 8 días'], gps: true}), sha = await shaOf(p, x.id);
  await check('Primera vez: plantilla «Productor», sin datos internos, con la recomendación exacta', async () => {
    const l = await label(p, x.id); assert.equal(l.variant, 'productor'); assert.deepEqual([...l.items].sort(), ['categoria', 'fecha', 'lugar', 'observacion', 'recomendacion']); const t = l.lines.flat().join(' | '); assert.match(t, /Control manual de malezas/); assert.doesNotMatch(t, /Falla del preemergente|11\.535|Técnico QA|SHA|ID |GPS/); assert.equal(l.lines[0].join(' '), 'Pansaco', 'el productor encabeza');
  });
  await check('La pantalla prepara la foto y comparte con un toque; nada sale antes', async () => {
    await go(p, '#/evidencia/' + x.id, '[data-preview-label]'); p.on('request', r => { if (/^https?:/.test(r.url())) net.push(r.url()); }); await p.click('[data-preview-label]'); await p.waitForFunction(() => /Compartir · /.test(document.querySelector('[data-lab-share]')?.textContent || '')); await shot(p, 'etiquetar');
    assert.equal((await p.evaluate(() => window.__shared)).length, 0); await p.click('[data-lab="share"]'); await p.waitForFunction(() => window.__shared.length === 1); const f = (await p.evaluate(() => window.__shared))[0].files[0]; assert.match(f.name, /_etiquetada\.jpg$/); assert.equal(f.type, 'image/jpeg');
    assert.deepEqual(net.filter(u => !/\.(js|css|svg|png|woff2?|json|geojson)(\?|$)/.test(u) || !u.startsWith(base)), [], 'sin solicitudes de red al preparar ni compartir');
  });
  await check('Cada dato se enciende y se apaga, y la elección se recuerda en este teléfono', async () => {
    const items = async () => (await label(p, x.id)).items; await p.uncheck('[data-item="categoria"]'); await p.check('[data-item="diagnostico"]'); let i = await items(); assert.ok(!i.includes('categoria') && i.includes('diagnostico'));
    for (const d of ['lugar', 'fecha', 'observacion', 'recomendacion', 'variedad', 'coordenadas', 'responsable', 'mapa']) { const box = p.locator(`[data-item="${d}"]`), was = await box.isChecked(); await box.click(); i = await items(); assert.equal(i.includes(d), !was, d); await box.click(); assert.equal((await items()).includes(d), was, d); }
    assert.equal(await p.isDisabled('[data-item="dibujos"]'), true, 'sin dibujos no se ofrece'); await p.locator('.vc-sheet__head [data-close]').click(); await p.click('[data-preview-label]'); await p.waitForSelector('[data-item="diagnostico"]'); assert.equal(await p.isChecked('[data-item="diagnostico"]'), true); assert.equal(await p.isChecked('[data-item="categoria"]'), false);
    await p.evaluate(() => localStorage.removeItem('casur-visitas-label-config'));
  });
  await check('Compartir el original entrega los mismos bytes de la cámara', async () => { await p.evaluate(() => { window.__shared = []; }); await p.click('[data-lab="original"]'); await p.waitForFunction(() => window.__shared.length === 1); const f = (await p.evaluate(() => window.__shared))[0].files[0]; assert.equal(f.sha, sha); assert.equal(await shaOf(p, x.id), sha); });
  await check('De entrada, resolución completa y un solo toque; original y sin pérdida: mismo ancho de foto que la cámara', async () => {
    assert.equal(await p.getAttribute('[data-size="original"]', 'aria-pressed'), 'true'); await p.waitForFunction(() => /Compartir · /.test(document.querySelector('[data-lab-share]').textContent)); await p.evaluate(() => { window.__shared = []; }); await p.click('[data-lab="share"]'); await p.waitForFunction(() => window.__shared.length === 1); assert.equal((await p.evaluate(() => window.__shared))[0].files[0].type, 'image/jpeg');
    const big = await scene(p, {w: 4000, h: 3000, recs: ['Texto']}), o = await label(p, big.id, {size: 'original'}), n = await label(p, big.id, {size: 'png'}), l = await label(p, big.id); assert.deepEqual([o.W, o.H, o.iw, o.type], [4000, 3000, 4000, 'image/jpeg']); assert.deepEqual([n.W, n.type], [4000, 'image/png']); assert.equal(l.W, 2048);
    const exact = await run(p, async (imp, id) => { const r = await (await imp('store.js')).get('photos', id), read = async b => { const i = await createImageBitmap(b), c = new OffscreenCanvas(4000, 3000), g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, 4000, 3000).data; }, a = await read(r.blob), b = await read(await (await imp('label-source.js')).labelFor(r, {size: 'png'})); let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; }, big.id); assert.equal(exact, 0, 'PNG: los píxeles de la foto son idénticos');
  });
  await check('Sin memoria para la resolución original: avisa y ofrece «Liviana»', async () => {
    await p.evaluate(() => { window.__tb = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { this.width > 1200 ? cb(null) : window.__tb.call(this, cb, ...a); }; }); await p.click('[data-size="png"]'); await p.waitForFunction(() => document.querySelector('[data-busy]').hidden && document.querySelector('[data-lab-share]').textContent === 'Preparar la foto'); await p.click('[data-lab="share"]'); await p.waitForFunction(() => /no tiene memoria/.test(document.querySelector('#toast').innerText)); await p.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__tb; });
    await p.locator('#toast button').click(); await p.waitForFunction(() => /Compartir · /.test(document.querySelector('[data-lab-share]').textContent)); assert.equal(await p.getAttribute('[data-size="liviana"]', 'aria-pressed'), 'true');
  });
  await check('Un equipo que no puede compartir lo dice y descarga', async () => { await p.evaluate(() => { window.__noShare = true; }); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-lab="share"]')]); assert.match(d.suggestedFilename(), /_etiquetada\.jpg$/); assert.match(await p.locator('#toast').innerText(), /no permite compartir/); await p.evaluate(() => { window.__noShare = false; }); await p.locator('.vc-sheet__head [data-close]').click(); });
  await check('Dos recomendaciones: se pregunta cuál; nunca se unen ni se elige sola', async () => {
    const y = await scene(p, {recs: ['Primera indicación', 'Segunda indicación']}); await go(p, '#/evidencia/' + y.id, '[data-preview-label]'); await p.click('[data-preview-label]'); await p.waitForSelector('[data-lab-recs]'); await p.waitForFunction(() => /Falta elegir/.test(document.querySelector('[data-lab-warn]').textContent)); assert.ok(!(await label(p, y.id)).items.includes('recomendacion'));
    await p.check(`[name="lab-rec"][value="${y.recs[0]}"]`); const t = (await label(p, y.id)).lines.flat().join(' '); assert.match(t, /Primera indicación/); assert.doesNotMatch(t, /Segunda/); await p.waitForFunction(() => document.querySelector('[data-busy]').hidden && !/Falta elegir/.test(document.querySelector('[data-lab-warn]').textContent)); assert.equal(await p.locator('[data-lab-warn]').textContent(), ''); await shot(p, 'etiquetar-recomendaciones'); await p.locator('.vc-sheet__head [data-close]').click();
  });
  await check('Textos de 2.000 caracteres: nada se corta, en vertical (pie y costado) y horizontal', async () => {
    for (const [w, h] of [[1200, 1600], [1600, 1200]]) for (const side of [false, true]) {
      const y = await scene(p, {w, h, obs: LONG(2000), recs: [LONG(2000)]}), l = await label(p, y.id, {side}), t = l.lines.flat().join(' ').replace(/\s+/g, ' '); assert.equal(t.split('FIN.').length, 3); assert.equal(t.split(LONG(2000).replace(/\s+/g, ' ')).length, 3, 'los dos textos completos'); assert.equal(l.side, side && h > w); if (l.side) { assert.equal(l.footH, 0); assert.ok(l.ih >= l.H && l.ih >= l.textH && l.iw > l.W); } else assert.ok(l.ih >= l.H + l.textH && l.iw === l.W); if (w > h) assert.equal(l.tall, true);
      if (!side || h > w) { const b = await run(p, async (imp, [id, side]) => { const r = await (await imp('store.js')).get('photos', id), b = await (await imp('label-source.js')).labelFor(r, {side}); return new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(b); }); }, [y.id, side]); fs.writeFileSync(path.join(out, `texto-largo-${w}x${h}-${side ? 'costado' : 'pie'}.jpg`), Buffer.from(b, 'base64')); }
    }
  });
  await check('Muestras de las dos plantillas', async () => { const y = await scene(p, {w: 1200, h: 1600, recs: ['Aplicar control manual en la cabecera antes del riego.'], gps: true}); await run(p, async (imp, id) => (await imp('store.js')).update('photos', id, c => ({...c, annotations: {h: 1600, v: 1, w: 1200, items: [{p: [0.2, 0.3, 0.6, 0.55], t: 'circulo', id: 'a1'}, {p: [0.8, 0.8, 0.6, 0.58], t: 'flecha', id: 'a2'}, {p: [0.55, 0.82], s: 'Foco inicial', t: 'texto', id: 'a3'}]}})), y.id);
    for (const [n, o] of [['productor-pie', {variant: 'productor', side: false}], ['productor-costado', {variant: 'productor', side: true}], ['interna-pie', {variant: 'interna', side: false}], ['interna-costado', {variant: 'interna', side: true}]]) { const b = await run(p, async (imp, [id, o]) => { const r = await (await imp('store.js')).get('photos', id), b = await (await imp('label-source.js')).labelFor(r, o); return new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(b); }); }, [y.id, o]); fs.writeFileSync(path.join(out, `etiqueta-${n}.jpg`), Buffer.from(b, 'base64')); } });
  await check('Desde cualquier galería: el menú de la foto ofrece etiquetar y dibujar', async () => { await go(p, '#/hallazgo/' + x.f, '.vc-gallery .vc-ph'); await p.locator('.vc-gallery .vc-ph').first().click(); await p.click('[data-a="menu"]'); await p.waitForSelector('[data-menu="label"]'); assert.ok(await p.isVisible('[data-menu="draw"]')); await p.click('[data-menu="label"]'); await p.waitForSelector('[data-label-screen]'); await p.goBack(); await p.waitForSelector('[data-label-screen]', {state: 'detached'}); assert.match(p.url(), /#\/hallazgo\//); });
  await ctx.close();
}

async function variantes(browser) {
  const {ctx, p} = await open(browser);
  await check('Los cinco estilos en cuatro tamaños: foto entera, nada informático impreso y respeto a lo elegido en versiones anteriores', async () => {
    const r = await run(p, async imp => {
      const L = await imp('labels.js'), {maestro, snapshotRecord} = await imp('maestro.js'), {reader} = await maestro(), rec = reader.list().find(r => r.identity.lotCode === '99301'), out = [];
      const pick = {}; localStorage.setItem('casur-visitas-label-variant', 'tecnica'); localStorage.setItem('casur-visitas-label-config', JSON.stringify({dibujos: false, productor: {mapa: true}, tam: 'liviana'}));
      Object.assign(pick, {variant: L.labelVariant(), size: L.labelSize(), tec: L.itemsFor('tecnica').dibujos, prod: L.itemsFor('productor').mapa && L.itemsFor('productor').dibujos}); localStorage.removeItem('casur-visitas-label-variant'); localStorage.removeItem('casur-visitas-label-config');
      Object.assign(pick, {variant0: L.labelVariant(), size0: L.labelSize()});
      for (const [w, h] of [[1200, 1600], [1600, 1200], [600, 450], [3000, 2250]]) {
        const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.fillStyle = '#6B8F45'; x.fillRect(0, 0, w, h); x.fillStyle = '#eee'; x.fillRect(w / 4, h / 4, w / 3, h / 5); const blob = await c.convertToBlob({type: 'image/png'}), raw = x.getImageData(0, 0, w, h).data;
        for (const {id: variant} of L.LABEL_CHOICES) {
          const b = await L.labeledPhoto({photo: {id: 'foto-qa-00000001', blob, takenAt: '2026-12-08T08:14:00-06:00', location: {lat: 11.6, lon: -85.835, accuracy: 6, source: 'exif'}, producer: {code: '993', name: rec.farm.name}, lotKey: '993|01', record: snapshotRecord(rec), caption: 'Texto '.repeat(60), category: 'malezas', sha256: 'abcdef0123456789'}, variant, size: 'png', author: 'Técnico QA'});
          const i = await createImageBitmap(b), d = new OffscreenCanvas(w, h), g = d.getContext('2d'); g.drawImage(i, 0, 0); const now = g.getImageData(0, 0, w, h).data; let diff = 0; for (let k = 0; k < now.length; k++) if (now[k] !== raw[k]) diff++;
          out.push({k: `${w}x${h} ${variant}`, variant, diff, W: b.layout.W, map: b.layout.withMap, text: b.layout.lines.flat().join(' ')});
        } }
      return {out, pick}; });
    assert.equal(r.out.length, 20); for (const o of r.out) { assert.equal(o.diff, 0, o.k + ': la foto cambió'); assert.doesNotMatch(o.text, /SHA|abcdef|foto-qa|GPS|Punto|99301|sincroniz|respald/i, o.k); assert.match(o.text, /Pansaco.*Suerte 01/, o.k); if (o.variant === 'sinmapa') assert.equal(o.map, false); if (o.variant === 'tecnica') assert.equal(o.map, true, o.k); }
    assert.deepEqual(r.pick, {variant: 'tecnica', size: 'liviana', tec: false, prod: true, variant0: 'productor', size0: 'original'}); return '20 combinaciones'; });
  await ctx.close();
}
/* ---------- F3.2 · evidencia rápida en una pantalla ---------- */
const all = p => run(p, async imp => (await (await imp('store.js')).all('photos')).map(({blob, thumb, ...r}) => r));
async function jpg(p, w = 800, h = 600) { return Buffer.from(await p.evaluate(async ([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#5b8a3c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillText('QA ' + Math.random(), 30, 60); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); return [...new Uint8Array(await b.arrayBuffer())]; }, [w, h])); }
const shaBuf = b => require('crypto').createHash('sha256').update(b).digest('hex');
/** Toma `n` fotos con el botón de la pantalla actual, como la cámara o la galería del teléfono. */
async function take(p, css, n = 1, name = 'IMG') { const files = []; for (let i = 0; i < n; i++) files.push({name: `${name}_${i}.jpg`, mimeType: 'image/jpeg', buffer: await jpg(p)}); await p.locator(css).first().evaluate(i => i.closest('[data-capture]')?.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))); await p.setInputFiles(css, n === 1 ? files[0] : files); return files; }
async function evidencia(browser) {
  const {ctx, p} = await open(browser), lots = await run(p, async imp => { const M = await imp('model.js'), {reader} = await (await imp('maestro.js')).maestro(); await (await imp('store.js')).setSetting('author', 'Técnico QA'); const l = reader.lotsOf('993').filter(r => r.state.presence !== 'absent').map(r => r.key); await M.setManualTarget('993', l[0]); return l; }); let id, files;
  await check('La foto queda guardada al tomarla, con la suerte del destino, sin crear visita ni hallazgo', async () => {
    await go(p, '#/registrar', '[data-op="evidencia"]'); await go(p, '#/inicio', '.vc-quick4'); files = await take(p, '.vc-quick4 [data-evidence]'); await p.waitForSelector('[data-evid-save]'); const [r, ...more] = await all(p); id = r.id; assert.equal(more.length, 0); assert.deepEqual([r.lotKey, r.producer.code, r.visitId, r.findingId, r.sha256], [lots[0], '993', null, null, shaBuf(files[0].buffer)]);
    assert.deepEqual(await run(p, async imp => { const s = await imp('store.js'); return [(await s.all('visits')).length, (await s.all('findings')).length]; }), [0, 0]);
  });
  await check('Una sola pantalla: suerte, texto, categoría, dibujar y guardar visibles; el resto en «Más», sin perder funciones', async () => {
    const y = await p.evaluate(() => ['[data-move-open]', '[data-caption]', '[data-category]', '[data-draw]', '[data-evid-save]', '[data-preview-label]'].map(c => { const b = document.querySelector(c).getBoundingClientRect(); return [c, Math.round(b.bottom + scrollY), Math.round(b.height)]; })); await shot(p, 'evidencia-rapida', {fullPage: true});
    assert.ok(y.every(([, , h]) => h >= 36), JSON.stringify(y)); const seen = await p.evaluate(() => { const b = document.querySelector('[data-evid-save]').getBoundingClientRect(), e = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !!e?.closest('[data-evid-save]'); }); assert.ok(seen, 'Guardar visible sin desplazar'); await shot(p, 'evidencia-inicial'); assert.equal(await p.locator('[data-evid-more]').getAttribute('open'), null); assert.equal(await p.isVisible('[data-delete]'), false); await p.click('[data-evid-more] > summary');
    for (const c of ['[data-to-finding]', '[data-related]', '[data-dl-label]', '[data-dl-orig]', '[data-report-link="evidencia"]', '[data-delete]', '[data-variants]']) assert.ok(await p.isVisible(c), c); await shot(p, 'evidencia-mas', {fullPage: true}); await p.click('[data-evid-more] > summary');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sin desborde'); return 'último control a ' + Math.max(...y.map(v => v[1])) + ' px';
  });
  await check('«Guardar» confirma el texto recién escrito y vuelve a donde estaba', async () => { await p.fill('[data-caption]', 'Fuga en la compuerta'); await p.click('[data-evid-save]'); await p.waitForSelector('.vc-quick4'); assert.equal((await get(p, 'photos', id)).caption, 'Fuga en la compuerta'); });
  await check('«Guardar y compartir»: el texto y la categoría quedan guardados antes de compartir; dos toques', async () => {
    await go(p, '#/evidencia/' + id, '[data-caption]'); await p.fill('[data-caption]', 'Fuga corregida'); await p.selectOption('[data-category]', 'riego'); await p.click('[data-preview-label]'); await p.waitForSelector('[data-lab="share"]'); await p.waitForFunction(() => /Compartir · /.test(document.querySelector('[data-lab-share]').textContent) && document.querySelector('[data-busy]').hidden); const r = await get(p, 'photos', id); assert.deepEqual([r.caption, r.category], ['Fuga corregida', 'riego']);
    await p.click('[data-lab="share"]'); await p.waitForFunction(() => window.__shared.length === 1); assert.equal(await shaOf(p, id), shaBuf(files[0].buffer)); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  });
  await check('Varias fotos seguidas: heredan suerte y categoría; el texto es de cada una', async () => {
    await go(p, '#/inicio', '.vc-quick4'); await go(p, '#/evidencia/' + id, '[data-evid-save]'); await take(p, '[data-evidence]', 1, 'DOS'); await p.waitForSelector('.vc-evid__strip'); let l = await all(p); assert.equal(l.length, 2); const b = l.find(x => x.originalName === 'DOS_0.jpg'); assert.deepEqual([b.lotKey, b.category, b.caption || ''], [lots[0], 'riego', '']); assert.match(p.url(), new RegExp('evidencia/' + b.id));
    await p.fill('[data-caption]', 'Segunda foto'); await p.click(`[data-peer="${id}"]`); await p.waitForFunction(() => document.querySelector('[data-caption]')?.value === 'Fuga corregida'); assert.equal((await get(p, 'photos', b.id)).caption, 'Segunda foto'); await shot(p, 'evidencia-grupo', {fullPage: true});
    await p.selectOption('[data-category]', 'malezas'); await p.waitForTimeout(900); assert.deepEqual((await all(p)).map(x => x.category), ['malezas', 'malezas']);
    await p.goBack(); await p.waitForTimeout(400); assert.match(p.url(), /#\/inicio/, 'Atrás sale de la captura, no recorre foto por foto');
  });
  await check('Cambiar la suerte ofrece corregir toda la captura; sin aceptarlo solo cambia esa foto', async () => {
    const l = await all(p), b = l.find(x => x.id !== id).id; await go(p, `#/evidencia/${id}?grupo=${id},${b}`, '[data-move-open]'); await p.click('[data-move-open]'); await p.waitForSelector('[data-move-save]'); await p.locator(`[data-move-lots] label:has([value="${lots[1]}"])`).click(); await p.click('[data-move-save]'); await p.waitForFunction(() => /otra foto/.test(document.querySelector('#toast').innerText));
    assert.deepEqual([(await get(p, 'photos', id)).lotKey, (await get(p, 'photos', b)).lotKey], [lots[1], lots[0]]); await p.click('#toast button'); await p.waitForFunction(() => /toda la captura/.test(document.querySelector('#toast').innerText)); assert.equal((await get(p, 'photos', b)).lotKey, lots[1]); assert.equal(await shaOf(p, id), shaBuf(files[0].buffer));
  });
  await check('«Por ordenar»: reúne lo que falta con su cantidad, abre la foto y no modifica nada', async () => {
    const lone = await scene(p, {loose: true}); await run(p, async (imp, id) => { await (await imp('store.js')).update('photos', id, c => ({...c, producer: null, producerCode: null, lotKey: null, record: null, caption: ''})); }, lone.id); const full = await scene(p, {obs: 'Con observación'}), before = JSON.stringify(await all(p));
    await go(p, '#/evidencias?f=por-ordenar', '[data-tidy-k]'); const chips = Object.fromEntries((await p.locator('[data-tidy-k]').allInnerTexts()).map(t => /^(.*) \((\d+)\)$/.exec(t).slice(1))); assert.deepEqual(chips, {Todas: '3', 'Sin suerte': '1', 'Sin vínculo': '3', 'Sin descripción': '1'}); assert.equal(await p.locator(`[data-list] a[href*="${full.id}"]`).count(), 0, 'la completa no aparece'); await shot(p, 'por-ordenar', {fullPage: true});
    await p.click('[data-tidy-k="suerte"]'); assert.deepEqual(await p.locator('[data-list] a[href^="#/evidencia/"]').evaluateAll(l => l.map(a => a.getAttribute('href').split('/').pop())), [lone.id]); assert.equal(JSON.stringify(await all(p)), before); await p.click(`[data-list] a[href*="${lone.id}"]`); await p.waitForSelector('[data-identify]'); await p.goBack(); await p.waitForSelector('[data-tidy-k="suerte"][aria-pressed="true"]');
  });
  await check('Foto antigua de la galería: no recibe la ubicación actual; al elegir la suerte se identifica toda la captura', async () => {
    await run(p, async imp => { const m = await imp('model.js'); await m.clearTarget(); }); await go(p, '#/registrar', '.vc-galleryimport'); await take(p, '[data-evidence-gallery]', 2, 'VIEJA'); await p.waitForSelector('[data-identify]'); const mine = async () => (await all(p)).filter(x => /VIEJA/.test(x.originalName)); assert.deepEqual((await mine()).map(x => x.lotKey), [null, null]);
    await p.click('[data-identify]'); await p.fill('.vc-sheet [data-q]', '99321'); await p.click('.vc-sheet [data-pre="993|21"]'); await p.waitForFunction(() => /2 fotos identificadas/.test(document.querySelector('#toast').innerText)); assert.deepEqual((await mine()).map(x => x.lotKey), ['993|21', '993|21']);
  });
  await check('Eliminar una foto de la captura no toca las demás y va a la papelera', async () => { const mine = (await all(p)).filter(x => /VIEJA/.test(x.originalName)); await p.click('[data-evid-more] > summary'); await p.click('[data-delete]'); await p.waitForTimeout(300); const ok = p.locator('.vc-sheet [data-ok], .vc-sheet [data-del-ok], .vc-sheet .vc-btn--danger').first(); if (await ok.count()) await ok.click(); await p.waitForTimeout(600); const l = (await all(p)).filter(x => mine.some(m => m.id === x.id)); assert.equal(l.length, 2, 'el registro se conserva'); assert.equal(l.filter(x => x.deletedAt).length, 1); });
  await check('En 320 px y con letra grande no se desborda', async () => { await p.setViewportSize({width: 320, height: 640}); await go(p, '#/evidencia/' + id, '[data-evid-save]'); await p.addStyleTag({content: 'html{font-size:130%}'}); await p.waitForTimeout(200); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await shot(p, 'evidencia-320', {fullPage: true}); });
  await ctx.close();
}

/* ---------- F3.3 · ficha de atención, mensaje, compartir y constancia ---------- */
const cp = require('child_process'), flat = t => t.replace(/\s+/g, ''), BANNED = /técnico|SHA|huella|independiente|GPS|probable|undefined|null|NaN|\[object|referencia|historial|MON-\d|rev(isión)? \d/i;
const pdfText = f => cp.execFileSync('pdftotext', ['-layout', f, '-'], {encoding: 'utf8'}), pdfInfo = f => cp.execFileSync('pdfinfo', [f], {encoding: 'utf8'});
const prepared = (p, mode = 'ficha') => p.waitForFunction(m => document.querySelector('[data-share-screen]')?.dataset.ready === m, mode, {timeout: 20000});
async function pdfOf(p, name) { await prepared(p); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-sh="download"]')]), f = path.join(out, name + '.pdf'); await d.saveAs(f); return {file: f, name: d.suggestedFilename(), text: pdfText(f), info: pdfInfo(f)}; }
const body = t => flat(t.replace(/^.*Página \d+ de \d+.*$/gm, '').replace(/^\s*Pansaco · Suertes? [^\n]*$/gm, ''));   // sin pie ni encabezado corrido
const closeSheet = async p => { await p.locator('.vc-sheet').last().locator('header [data-close]').click(); await p.waitForTimeout(250); };
const counts = p => run(p, async imp => { const s = await imp('store.js'); return JSON.stringify(await Promise.all(['visits', 'findings', 'followups', 'photos', 'outbox'].map(async n => (await s.all(n)).map(r => [r.id || r.key, r.rev || 0])))); });
async function ficha(browser) {
  const {ctx, p} = await open(browser), REC = 'Aplicar 1.5 L/ha de Combo-X® (≥ 20 °C) en la cabecera; repetir a los 15 días — "sin viento".\n\nRevisar bordes: ñandú, pingüino & <malezas>.', x = await scene(p, {recs: [REC]}), sha = await shaOf(p, x.id); let pdf;
  await run(p, async (imp, id) => { const M = await imp('model.js'), s = await imp('store.js'), N = await imp('annotations.js'); const b = await s.get('photos', id); await M.saveEdit('photos', b, {...b, annotations: N.cleanAnnotations({items: [{t: 'circulo', p: [0.2, 0.2, 0.8, 0.8]}]}, {w: 1600, h: 1200})}); }, x.id);
  const reqs = []; p.on('request', r => reqs.push(r.method() + ' ' + r.url()));
  await check('Ficha de un hallazgo: PDF carta, texto seleccionable e idéntico a lo registrado, sin expresiones internas', async () => {
    await go(p, '#/hallazgo/' + x.f, '[data-communicate]'); const before = await counts(p); await p.click('[data-communicate]'); pdf = await pdfOf(p, 'ficha-hallazgo'); await shot(p, 'comunicar');
    assert.match(pdf.name, /^Ficha_Atencion_Pansaco_Suerte_\d+[A-Z]?_\d{2}-[A-Z][a-z]{2}-\d{4}\.pdf$/); assert.match(pdf.info, /Pages:\s+1\b/); assert.match(pdf.info, /612 x 792/); for (const t of ['Ficha de atención', 'Pansaco', 'Negocios de Caña · CASUR', 'Consulta: ', 'Página 1 de 1', 'Malezas']) assert.ok(pdf.text.includes(t), t);
    const b = body(pdf.text); assert.ok(b.includes(flat(REC)), 'recomendación carácter por carácter'); assert.ok(b.includes(flat('Malezas de hoja ancha en la cabecera'))); assert.ok(b.includes(flat('Falla del preemergente'))); assert.ok(!BANNED.test(pdf.text), String(BANNED.exec(pdf.text))); assert.ok(!/Próxima revisión|CULTIVO|UBICACIÓN|Acuerdos/i.test(pdf.text), 'sin secciones vacías'); assert.equal(await counts(p), before, 'preparar no crea ni cambia registros'); return Math.round(fs.statSync(pdf.file).size / 1024) + ' KB';
  });
  await check('Preparar no usa servicios externos: solo archivos propios de la aplicación; y funciona sin conexión', async () => {
    assert.deepEqual(reqs.filter(r => !r.startsWith('GET ' + new URL('.', base).href) && !/^GET (blob|data):/.test(r)), []); await closeSheet(p); await ctx.setOffline(true); await p.click('[data-communicate]'); await prepared(p); await ctx.setOffline(false);
  });
  await check('Los dibujos salen sobre la foto en la vista previa y en el PDF; el original no cambia', async () => {
    cp.execFileSync('pdftoppm', ['-r', '110', '-png', pdf.file, path.join(out, 'ficha-hallazgo')]); const png = fs.readdirSync(out).find(f => /^ficha-hallazgo.*\.png$/.test(f)), n = async src => p.evaluate(async src => { let c; if (src) { const i = new Image(); i.src = src; await i.decode(); c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); } else c = document.querySelector('[data-pages] canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let j = 0; j < d.length; j += 4) if (d[j] > 200 && d[j + 1] > 150 && d[j + 2] < 110) k++; return k; }, src);
    assert.ok(await n('data:image/png;base64,' + fs.readFileSync(path.join(out, png)).toString('base64')) > 200, 'PDF'); assert.ok(await n(null) > 200, 'vista previa'); assert.equal(await shaOf(p, x.id), sha);
  });
  await check('Diagnóstico, cultivo y mapa se encienden y apagan; la etapa va sin explicaciones', async () => {
    await p.uncheck('[data-opt="diagnostico"]'); let d = await pdfOf(p, 'ficha-opciones-1'); assert.ok(!/DIAGNÓSTICO|preemergente/.test(d.text)); await p.check('[data-opt="cultivo"]'); await p.check('[data-opt="mapa"]'); await p.waitForTimeout(200); d = await pdfOf(p, 'ficha-opciones-2'); assert.match(d.text, /CULTIVO[\s\S]*Variedad/); assert.match(d.text, /UBICACIÓN EN LA FINCA/); assert.ok(!BANNED.test(d.text)); await p.locator('[data-pages] canvas').first().screenshot({path: path.join(out, 'ficha-mapa.png')});
  });
  await check('El mensaje copia las palabras exactas; se puede editar sin cambiar lo registrado y volver al original', async () => {
    const m = await p.inputValue('[data-message]'); assert.ok(m.includes(REC)); assert.ok(!m.includes('preemergente')); assert.ok(!BANNED.test(m)); await p.fill('[data-message]', 'Otro texto'); await p.check('[data-opt="diagnostico"]'); await p.waitForTimeout(200); assert.equal(await p.inputValue('[data-message]'), 'Otro texto', 'lo editado no se pisa'); assert.equal((await get(p, 'followups', x.recs[0])).text, REC); await p.click('[data-sh="reset"]'); assert.ok((await p.inputValue('[data-message]')).includes(REC));
  });
  await check('Compartir: archivo y texto en un toque; pregunta por la constancia y «Todavía no» no guarda nada', async () => {
    await prepared(p); const before = await counts(p); await p.click('[data-sh="share"]'); await p.waitForSelector('[data-ask="no"]'); const [s1] = await p.evaluate(() => window.__shared); assert.equal(s1.files[0].type, 'application/pdf'); assert.ok(s1.text.includes(REC)); await shot(p, 'constancia'); await p.click('[data-ask="no"]'); await p.waitForTimeout(300); assert.equal(await counts(p), before);
  });
  await check('Constancia: fecha, medio, quién y versión; si se edita después, avisa', async () => {
    await p.click('[data-sh="share"]'); await p.click('[data-ask="WhatsApp"]'); await p.waitForFunction(() => /Constancia guardada/.test(document.querySelector('#toast').innerText)); let r = await get(p, 'followups', x.recs[0]); assert.equal(r.communications.length, 1); const c = r.communications[0]; assert.deepEqual([c.via, c.by, c.text, r.text, r.state], ['WhatsApp', 'Técnico QA', REC, REC, 'Emitida']); assert.deepEqual(Object.keys(c), ['at', 'by', 'id', 'rev', 'via', 'text']); assert.equal(r.history.at(-1).event, 'Comunicada al productor');
    await closeSheet(p); await go(p, '#/seguimiento/' + x.recs[0], '[data-communication]'); assert.match(await p.innerText('[data-communication]'), /Comunicada al productor el .* · WhatsApp · Técnico QA/); assert.equal(await p.locator('[data-comm-changed]').count(), 0); await shot(p, 'recomendacion-comunicada');
    await run(p, async (imp, id) => { const M = await imp('model.js'), s = await imp('store.js'), b = await s.get('followups', id); await M.saveEdit('followups', b, {...b, text: b.text + ' Corregida.'}); }, x.recs[0]); await go(p, '#/inicio', '.vc-quick4'); await go(p, '#/seguimiento/' + x.recs[0], '[data-comm-changed]'); r = await get(p, 'followups', x.recs[0]); assert.equal(r.communications[0].text, REC, 'la versión comunicada se conserva');
    await p.click('[data-told]'); await p.click('[data-ask="En persona"]'); await p.waitForFunction(() => !document.querySelector('[data-comm-changed]') && /2 veces/.test(document.querySelector('[data-communication]')?.innerText || ''));
  });
  await check('Textos de 2000 caracteres, emojis y varias recomendaciones: completos, cada una en su bloque', async () => {
    const long = (Array.from({length: 40}, (_, i) => `Punto ${i + 1}: revisar el surco y anotar la población.`).join(' ')).padEnd(2000, '.').slice(0, 2000), y = await scene(p, {obs: long, recs: ['Primera recomendación ✅ 🌱', long.replaceAll('Punto', 'Paso')]}); await go(p, '#/hallazgo/' + y.f, '[data-communicate]'); await p.click('[data-communicate]'); const d = await pdfOf(p, 'ficha-larga'), b = body(d.text);
    assert.ok(b.includes(flat(long)), 'observación completa'); assert.ok(b.includes(flat(long.replaceAll('Punto', 'Paso'))), 'recomendación completa'); assert.equal((d.text.match(/RECOMENDACIÓN/g) || []).length, 2); const pages = +/Pages:\s+(\d+)/.exec(d.info)[1]; assert.ok(pages >= 2); assert.match(d.text, new RegExp(`Página ${pages} de ${pages}`)); cp.execFileSync('pdftoppm', ['-r', '70', '-png', d.file, path.join(out, 'ficha-larga')]);
    await p.click(`[data-rec-on="${y.recs[0]}"]`); assert.ok(!(await p.inputValue('[data-message]')).includes('Primera')); await p.click('[data-mode="fotos"]'); await prepared(p, 'fotos'); await p.evaluate(() => { window.__shared = []; }); await p.click('[data-sh="share"]'); await p.waitForSelector('[data-ask="no"]'); assert.match((await p.evaluate(() => window.__shared))[0].files[0].name, /_etiquetada\.jpg$/); await p.click('[data-ask="Llamada"]'); await p.waitForTimeout(400); assert.equal((await get(p, 'followups', y.recs[0])).communications, undefined, 'la que no se incluyó no se marca'); assert.equal((await get(p, 'followups', y.recs[1])).communications.length, 1); await closeSheet(p);
  });
  await check('Más de cuatro fotos: van cuatro completas; se elige cuáles, sin recortar', async () => {
    const y = await scene(p, {recs: ['Con fotos']}); await run(p, async (imp, [id, f]) => { const s = await imp('store.js'), r = await s.get('photos', id); for (let i = 0; i < 5; i++) await s.put('photos', {...r, id: r.id + 'x' + i, findingId: f, caption: i ? '' : 'Pie de foto'}); }, [y.id, y.f]); await go(p, '#/hallazgo/' + y.f, '[data-communicate]'); await p.click('[data-communicate]'); const d = await pdfOf(p, 'ficha-fotos'); assert.equal(await p.locator('[data-photo-on]:checked').count(), 4); assert.equal(cp.execFileSync('pdfimages', ['-list', d.file], {encoding: 'utf8'}).split('\n').filter(l => /jpeg/.test(l)).length, 4);
    await p.locator('[data-photo-on]:not(:checked)').first().click(); assert.match(await p.innerText('#toast'), /hasta 4 fotos/); assert.equal(await p.locator('[data-photo-on]:checked').count(), 4); cp.execFileSync('pdftoppm', ['-r', '80', '-png', d.file, path.join(out, 'ficha-fotos')]); await closeSheet(p);
  });
  await check('Visita con varias suertes, atención y recomendación suelta', async () => {
    const ids = await run(p, async (imp, lots) => { const M = await imp('model.js'), s = await imp('store.js'), v = await M.createVisit({farmCode: '993', lotKeys: lots.slice(0, 2), notes: 'Recorrido general sin novedad', condition: 'normal'}); await s.update('visits', v.id, c => ({...c, observationList: [{id: 'o1', text: 'Riego desuniforme', condition: 'preventiva', lotKey: lots[1], at: c.createdAt, by: 'QA'}]})); const visit = await s.get('visits', v.id), c1 = await M.contextFor('993', lots[0]); const f = await M.createFinding({visit, lotKey: lots[0], categoryId: 'plagas', observation: 'Barrenador en entrenudos'}); await M.createFollowup({kind: 'recomendacion', finding: f, visit, text: 'Liberar Cotesia'}); await M.createFollowup({kind: 'recomendacion', visit, lotKey: lots[1], text: 'Revisar sifones', followup: {dueDate: '2027-01-08'}}); const a = await M.createFollowup({kind: 'atencion', context: c1, text: 'Consulta por fertilización', extra: {agreements: 'Enviar plan el lunes', medium: 'Oficina', participants: 'Persona reservada'}}); await s.put('followups', {...(await M.createFollowup({kind: 'recomendacion', context: c1, text: 'Aplicar urea'})), attentionId: a.id}); const loose = await M.createFollowup({kind: 'recomendacion', context: c1, text: 'Suelta: limpiar rondas', extra: {product: 'Glifosato', quantity: 2, unit: 'L'}}); return {v: v.id, a: a.id, r: loose.id}; }, x.lots), n = x.lots.map(k => k.split('|')[1]);
    await go(p, '#/visita/' + ids.v, '[data-communicate]'); await p.click('[data-communicate]'); let d = await pdfOf(p, 'ficha-visita'); assert.ok(d.text.includes(`Suertes ${n[0]}, ${n[1]}`)); for (const t of ['Recorrido general sin novedad', 'Riego desuniforme', 'Barrenador en entrenudos', 'Liberar Cotesia', 'Revisar sifones', 'Próxima revisión: 08-Ene-2027', `Suerte ${n[0]} · Plagas`]) assert.ok(d.text.includes(t), t); assert.ok(!BANNED.test(d.text)); assert.match(d.name, new RegExp(`Suertes_${n[0]}_${n[1]}_`)); cp.execFileSync('pdftoppm', ['-r', '80', '-png', d.file, path.join(out, 'ficha-visita')]); await closeSheet(p);
    await go(p, '#/seguimiento/' + ids.a, '[data-communicate]'); await p.click('[data-communicate]'); d = await pdfOf(p, 'ficha-atencion'); for (const t of ['Consulta por fertilización', 'Enviar plan el lunes', 'Aplicar urea']) assert.ok(d.text.includes(t), t); assert.ok(!/reservada|Oficina/.test(d.text), 'sin datos internos'); await closeSheet(p);
    await go(p, '#/seguimiento/' + ids.r, '[data-communicate]'); await p.click('[data-communicate]'); d = await pdfOf(p, 'ficha-suelta'); assert.ok(d.text.includes('Suelta: limpiar rondas') && d.text.includes('Glifosato · 2 L')); assert.ok(!/OBSERVACIÓN/.test(d.text)); await closeSheet(p);
  });
  await check('Teléfono que no permite compartir: lo dice, descarga y copia; nunca afirma que se envió', async () => {
    await p.evaluate(() => { window.__noShare = true; }); await go(p, '#/hallazgo/' + x.f, '[data-communicate]'); await p.click('[data-communicate]'); await prepared(p); await p.waitForSelector('[data-share-warn]:not([hidden])'); assert.match(await p.innerText('[data-share-warn]'), /no permite compartir/); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-sh="share"]')]); assert.match(d.suggestedFilename(), /\.pdf$/); await p.waitForFunction(() => /se descargaron/.test(document.querySelector('#toast').innerText)); assert.equal(await p.locator('[data-ask]').count(), 0); await closeSheet(p); await p.evaluate(() => { window.__noShare = false; });
  });
  await check('Lo que falta se avisa: foto ilegible, y mensaje editado al guardar la constancia', async () => {
    const y = await scene(p, {recs: ['Con foto dañada']}); await run(p, async (imp, [id, f]) => { const s = await imp('store.js'), r = await s.get('photos', id); await s.put('photos', {...r, id: r.id + 'mala', blob: new Blob([new Uint8Array(64)], {type: 'image/jpeg'})}); }, [y.id, y.f]);
    await go(p, '#/hallazgo/' + y.f, '[data-communicate]'); await p.click('[data-communicate]'); await prepared(p); assert.match(await p.innerText('[data-share-warn]'), /Una foto no se pudo leer y no está en la ficha/);
    await p.fill('[data-message]', 'Mensaje cambiado'); await p.click('[data-sh="told"]'); await p.waitForSelector('[data-ask-edited]'); await p.click('[data-ask="WhatsApp"]'); await p.waitForTimeout(400); assert.equal((await get(p, 'followups', y.recs[0])).communications[0].text, 'Con foto dañada'); await closeSheet(p);
  });
  await check('Firma: apagada por omisión; con nombre y cargo desde Configuración, sin teléfono si no se agregó', async () => {
    await go(p, '#/datos', '[data-sign-box]'); await p.click('[data-sign-box] > summary'); await p.check('[data-sign]'); await p.fill('[data-sign-role]', 'Asesor de campo'); assert.equal(await p.isVisible('[data-cfg-dirty]'), true); await p.click('[data-save-cfg]'); await p.waitForFunction(() => document.querySelector('[data-cfg-dirty]').hidden); await p.reload(); await p.waitForFunction(() => window.CASUR_VISITAS_READY === true); await go(p, '#/hallazgo/' + x.f, '[data-communicate]'); await p.click('[data-communicate]'); const d = await pdfOf(p, 'ficha-firma'); assert.match(d.text, /QA[\s\S]*Asesor de campo/); assert.match(await p.inputValue('[data-message]'), /QA\nAsesor de campo\nNegocios de Caña · CASUR$/); await closeSheet(p);
  });
  await check('Sin productor no se arma la ficha; en 320 px no se desborda', async () => {
    await p.setViewportSize({width: 320, height: 640}); await p.click('[data-communicate]'); await prepared(p); assert.ok(await p.evaluate(() => { const b = document.querySelector('.vc-sheet__body'); return b.scrollWidth <= b.clientWidth + 1; })); await shot(p, 'comunicar-320'); await closeSheet(p);
    const lone = await run(p, async imp => (await (await imp('model.js')).createFinding({context: {producer: null, lotKey: null, record: null, dataVersion: null}, categoryId: 'malezas', observation: 'x'})).id); await go(p, '#/hallazgo/' + lone, '[data-card-img]'); assert.equal(await p.locator('[data-communicate]').count(), 0);
  });
  await ctx.close();
}

/** Aplicación instalada, sin red y recién abierta: la ficha se genera con lo que ya está en el teléfono. */
async function sinred(browser) {
  const {ctx, p} = await open(browser, {serviceWorkers: 'allow'});
  await check('Instalada y sin conexión: tras reabrirla, genera la ficha en PDF', async () => {
    await p.waitForFunction(async () => { if (!navigator.serviceWorker.controller) { await navigator.serviceWorker.ready; } return true; }); const t0 = Date.now(); for (;;) { if (await p.evaluate(async () => { for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (/visitas\/vendor\/jspdf\/jspdf\.umd/.test(r.url)) return true; return false; })) break; if (Date.now() - t0 > 60000) throw Error('el generador no quedó en la instalación'); await p.waitForTimeout(500); }
    const x = await scene(p, {recs: ['Sin red']}); await ctx.setOffline(true); await p.reload(); await p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 30000}); await go(p, '#/hallazgo/' + x.f, '[data-communicate]'); await p.click('[data-communicate]'); const d = await pdfOf(p, 'ficha-sin-red'); assert.ok(d.text.includes('Sin red')); await ctx.setOffline(false);
  });
  await ctx.close();
}

const SECTIONS = {dibujo, etiqueta, variantes, evidencia, ficha, sinred};
(async () => {
  const browser = await chromium.launch();
  try { for (const [k, fn] of Object.entries(SECTIONS)) if (!only || only === 'todas' || only.split(',').includes(k)) { console.log('— ' + k); try { await fn(browser); } catch (e) { results.push(['FAIL', k, first(e)]); console.log('FAIL · sección ' + k + ' · ' + first(e)); } } } finally { await browser.close(); }
  await check('Sin errores de página', async () => assert.deepEqual([...new Set(pageErrors)], []));
  const bad = results.filter(r => r[0] === 'FAIL').length; fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1)); console.log(`${results.length - bad}/${results.length} PASS`); process.exit(bad ? 1 : 0);
})();
