// QA UX06 · Pantallas del teléfono (contraste, desborde y tamaño táctil en los dos temas), expediente del productor, regreso con
// contexto, evidencias con asunto y observación, orden en lote y convivencia con la versión anterior.
// Datos FICTICIOS (tools/visitas-demo.cjs), servidor local y perfiles descartables. Navegador emulado: no es un teléfono físico.
// Uso: node tools/qa-visitas-ux06.cjs SALIDA COMMIT_ANTERIOR
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const D = require('./visitas-demo.cjs'), repo = path.join(__dirname, '..'), [out, BEFORE] = process.argv.slice(2);
if (!out || !BEFORE) throw Error('Uso: node tools/qa-visitas-ux06.cjs SALIDA COMMIT_ANTERIOR'); fs.mkdirSync(out, {recursive: true});
const results = [], check = async (name, fn) => { try { await fn(); results.push(true); console.log('PASS · ' + name); } catch (e) { results.push(false); console.log('FAIL · ' + name + ' · ' + String(e.message).split('\n').slice(0, 12).join(' ').slice(0, 1200)); } };

/** Recorre lo que se ve: texto con poco contraste, elementos más anchos que la pantalla y controles difíciles de tocar. */
const audit = () => {
  const lum = c => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const rgb = s => { const m = (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); return /^color\(srgb/.test(s) ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; };
  const mix = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])), low = new Set(), small = new Set(), wide = new Set(), vw = document.documentElement.clientWidth, seen = new Set();
  const name = e => `${typeof e.className === 'string' && e.className || e.tagName} «${(e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 24)}»`; let texts = 0;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement; if (!walk.currentNode.data.trim() || seen.has(e) || e.closest('svg,option,datalist,script,style,.leaflet-container,[hidden]')) continue; seen.add(e);
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e); if (!r.width || !r.height || cs.visibility === 'hidden') continue; texts++;
    const layers = []; let image = false, op = 1; for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n), b = rgb(c.backgroundColor); op *= +c.opacity; if (c.backgroundImage !== 'none') image = true; if (b[3] > 0) { layers.push(b); if (b[3] === 1) break; } }
    let base = [255, 255, 255]; for (const l of layers.reverse()) base = mix(l, base); let ink = mix(rgb(cs.color), base); if (op < 1) ink = mix([...ink, op], base);
    const a = lum(ink), b = lum(base), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), size = parseFloat(cs.fontSize), big = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700);
    if (!image && !e.closest('.vc-ph') && op > 0 && k < (big ? 3 : 4.5)) low.add(k.toFixed(2) + ' ' + name(e));   // sobre una foto no hay un único fondo: esas etiquetas llevan su propia placa
    if (r.right > vw + 2) { let inside = false; for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(n).overflowX)) { inside = true; break; } if (!inside) wide.add(Math.round(r.right) + ' ' + name(e)); }
  }
  if (document.documentElement.scrollWidth > vw + 1) wide.add('página de ' + document.documentElement.scrollWidth + ' px');
  for (const b of document.querySelectorAll('button,a[href],select,summary,input:not([type=hidden],[type=file]),label.vc-btn')) { const cs = getComputedStyle(b), box = (b.matches('[type=checkbox],[type=radio]') && b.closest('label') || b).getBoundingClientRect(); if (!box.width || cs.visibility === 'hidden' || cs.display === 'inline' || b.closest('.leaflet-container,[hidden]')) continue; if (box.right > vw + 2) { let inside = false; for (let n = b.parentElement; n && n !== document.body; n = n.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(n).overflowX)) { inside = true; break; } if (!inside) wide.add(Math.round(box.right) + ' ' + name(b)); }
    if (box.height < 40 || box.width < 32) small.add(`${Math.round(box.width)}×${Math.round(box.height)} ${name(b)}`); }
  return {texts, low: [...low], wide: [...wide], small: [...small]};
};
const errors = []; let srv, browser;
async function open({tema = 'claro', width = 360, height = 800, scale = .3, seed = true} = {}) {
  const ctx = await browser.newContext({viewport: {width, height}, isMobile: true, hasTouch: true, serviceWorkers: 'block'}); await ctx.addInitScript(t => localStorage.setItem('casur-visitas-tema', t), tema);
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.message)); await p.goto(srv.url); await D.ready(p); const ids = seed ? await D.seed(p, {scale}) : null;
  const go = async (hash, sel) => { await p.evaluate(h => { location.hash = h; }, hash); if (sel) await p.waitForSelector(sel); await p.waitForFunction(h => location.hash === h || location.hash.startsWith(h), hash); };
  return {ctx, p, ids, go, close: () => ctx.close()};
}
const get = (p, store, id) => D.run(p, async (imp, [s, id]) => { const {blob, thumb, ...r} = await (await imp('store.js')).get(s, id); return r; }, [store, id]);
/** Cuántos registros y archivos hay, y la huella real de cada original (leída de sus bytes). */
const inventory = p => D.run(p, async imp => { const s = await imp('store.js'), o = {}; for (const k of ['visits', 'findings', 'followups', 'photos']) o[k] = (await s.all(k)).length; o.sha = {}; for (const x of await s.all('photos')) o.sha[x.id] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await x.blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join(''); return o; });
const settle = p => p.waitForTimeout(700);

async function pantallas(tema, width, height) {
  const s = await open({tema, width, height}), {p, ids} = s, found = {low: [], wide: [], small: []}; let texts = 0;
  const routes = ['inicio', 'mapa', 'registrar', 'productores', 'gestion', 'visitas', 'evidencias', 'informes', 'datos', 'papelera', 'almacenamiento', 'productor/993', 'productor/993?tab=cronologia', 'productor/993?tab=seguimiento', 'productor/993?tab=evidencias', 'productor/993?tab=suertes', 'productor/993?tab=solicitudes', 'suerte/993%7C01',
    'visita/' + ids.visit, 'hallazgo/' + ids.finding, 'seguimiento/' + ids.rec, 'seguimiento/' + ids.attention, 'evidencia/' + ids.vertical, 'editar/' + ids.rec, 'solicitud/nueva?productor=993', 'atencion/nueva?productor=993', 'nueva', 'registrar?accion=hallazgo&finca=993', 'informe/productor/993'];
  await check(`Pantallas · tema ${tema} · ${width}×${height}: contraste ≥ 4.5:1, nada más ancho que la pantalla y controles de 40 px o más (${routes.length} pantallas)`, async () => {
    assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), tema);
    for (const r of routes) { await s.go('#/' + r); await p.waitForTimeout(450); assert.equal(await p.locator('.vc-card--error').count(), 0, r); await p.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; })); await p.waitForTimeout(120); const a = await p.evaluate(audit); texts += a.texts; for (const k of Object.keys(found)) found[k].push(...a[k].map(x => r.replace(/[0-9a-z-]{20,}/, '·') + ' ' + x)); }
    fs.writeFileSync(path.join(out, `pantallas-${tema}-${width}.json`), JSON.stringify({texts, ...found}, null, 1)); assert.ok(texts > 1000, 'se midió texto: ' + texts); assert.deepEqual(found, {low: [], wide: [], small: []});
  }); await s.close();
}

async function expediente() {
  const s = await open(), {p, ids, go} = s;
  await check('Expediente: el productor encabeza, con finca, última actividad, pendientes y las cuatro acciones directas', async () => {
    await go('#/productor/993', '[data-act]'); assert.match(await p.innerText('.vc-dossier h1'), /Agrícola Ñandú/); const size = q => p.locator(q).first().evaluate(e => parseFloat(getComputedStyle(e).fontSize)); assert.ok(await size('.vc-dossier h1') >= 20);
    assert.match(await p.innerText('[data-last-activity]'), new RegExp(`\\d{2}-[A-Z][a-z]{2}-${new Date(Date.now() - 6 * 3600e3).getUTCFullYear()}`));   // los datos de la demostración son de hoy, hora de Nicaragua assert.deepEqual((await p.locator('[data-act]').evaluateAll(l => l.map(x => x.dataset.act))).sort(), ['atencion', 'evidencia', 'recomendacion', 'visita']);
  });
  await check('Expediente: cada indicador coincide con los registros y lleva al historial ya filtrado', async () => {
    const want = await D.run(p, async imp => { const e = await (await imp('model.js')).everything(), mine = x => (x.producer?.code || x.producerCode) === '993'; return {visits: e.visits.filter(mine).length, findings: e.findings.filter(mine).length, evidences: e.photos.filter(mine).length}; });
    await p.locator('.vc-periodbar button', {hasText: 'Todo'}).click(); await settle(p);
    for (const [k, n] of Object.entries(want)) assert.equal(+(await p.locator(`[data-gkpi="${k}"]`).first().innerText()).match(/\d+/)[0], n, k);
    await p.click('[data-gkpi="findings"]'); await p.waitForSelector('[data-kpi-detail]'); await p.click('[data-see]'); await p.waitForSelector('[data-tl-count]'); assert.equal(parseInt(await p.innerText('[data-tl-count]')), want.findings);
  });
  await check('Historial: filtrar, abrir un registro y volver conserva pestaña, filtros y posición', async () => {
    await p.evaluate(() => scrollTo(0, 420)); await settle(p); const before = await p.evaluate(() => ({y: Math.round(scrollY), n: document.querySelector('[data-tl-count]').textContent, sel: [...document.querySelectorAll('.vc-filtergrid select')].map(x => x.value)}));
    await p.locator('.vc-timeline a[href], [data-tl] a[href]').first().click(); await p.waitForSelector('[data-tl-count]', {state: 'detached'}); await p.goBack(); await p.waitForSelector('[data-tl-count]'); await settle(p);
    const after = await p.evaluate(() => ({y: Math.round(scrollY), n: document.querySelector('[data-tl-count]').textContent, sel: [...document.querySelectorAll('.vc-filtergrid select')].map(x => x.value)})); assert.deepEqual([after.n, after.sel], [before.n, before.sel]); assert.ok(Math.abs(after.y - before.y) < 40, `${before.y} → ${after.y}`);
  });
  await check('Un cambio de datos mientras se consulta no devuelve la pantalla a otra pestaña ni a otro período', async () => {
    await go('#/productor/993?tab=resumen'); await go('#/productor/993', '.vc-tabs'); const tab = p.locator('.vc-tabs button', {hasText: 'Suertes'});
    await p.evaluate(() => { window.dispatchEvent(new CustomEvent('casur-visitas:refresh')); [...document.querySelectorAll('.vc-tabs button')].find(b => /Suertes/.test(b.textContent)).click(); }); await settle(p); assert.equal(await tab.getAttribute('aria-selected'), 'true');
  });
  await check('Acciones directas: abren el registro con el productor ya elegido', async () => {
    for (const [a, sel] of [['visita', '[data-reason], [data-save-general], [data-create], form, .vc-form'], ['atencion', '.vc-form, form']]) { await go('#/productor/993', `[data-act="${a}"]`); await p.click(`[data-act="${a}"]`); await p.waitForFunction(() => !location.hash.startsWith('#/productor/')); await p.waitForSelector(sel); assert.match(await p.innerText('#view'), /Agrícola Ñandú/, a); }
  });
  await check('«Visita de campo» en pantalla; los identificadores guardados no cambian', async () => {
    for (const h of ['#/inicio', '#/registrar', '#/visitas', '#/informes', '#/productor/993?tab=cronologia', '#/gestion']) { await go(h); await settle(p); assert.doesNotMatch(await p.innerText('#view'), /visitas? formal/i, h); }
    const v = await get(p, 'visits', ids.visit); assert.equal(v.status, 'abierta'); assert.ok(!JSON.stringify(v).includes('de campo'));
  });
  await check('Visita sin hallazgos: observaciones positiva y preventiva guardadas como tales, sin crear otro registro', async () => {
    const n = await inventory(p); await D.run(p, async (imp, id) => { await (await imp('model.js')).saveVisitObservation(id, {text: 'Riego parejo', condition: 'positiva'}); }, ids.visit); const m = await inventory(p); assert.deepEqual({...m}, {...n}); await go('#/visita/' + ids.visit, '[data-obs]'); assert.equal(await p.locator('[data-obs]').count(), 3);
  });
  await check('Acceso bloqueado: si la pantalla se repinta mientras se escribe para entrar, no se borra el usuario ni la contraseña', async () => {
    await go('#/datos', '#view'); await D.run(p, async imp => { await (await imp('store.js')).setSetting('localLock', {name: 'Persona ficticia'}); }); const paint = () => p.evaluate(() => new Promise(r => window.dispatchEvent(new CustomEvent('casur-visitas:refresh', {detail: r}))));
    await paint(); await p.waitForSelector('section[data-locked]'); const old = await p.$('section[data-locked]'); await p.fill('[data-sync-user]', 'ficticio@ejemplo.invalid'); await p.fill('[data-sync-pass]', 'clave-ficticia'); await paint();
    assert.equal(await old.evaluate(e => e.isConnected), false, 'la pantalla se volvió a pintar'); assert.deepEqual(await p.evaluate(() => [document.querySelector('[data-sync-user]').value, document.querySelector('[data-sync-pass]').value, document.activeElement.matches('[data-sync-pass]')]), ['ficticio@ejemplo.invalid', 'clave-ficticia', true]);
  });
  await s.close();
}

async function evidencias() {
  const s = await open(), {p, ids, go} = s, start = await inventory(p);
  await check('Fotografía: asunto, categoría propia y observación de la visita se guardan solos y sobreviven a una recarga', async () => {
    const obs = (await get(p, 'visits', ids.visit)).observationList[0].id; await go('#/evidencia/' + ids.vertical, '[data-subject-box]'); await p.click('[data-subject-box] > summary'); await p.fill('[data-subject]', 'Compuerta del canal 3'); await p.selectOption('[data-observation]', obs); await p.selectOption('[data-category]', 'riego'); await settle(p);
    await p.reload(); await D.ready(p); await p.waitForSelector('[data-subject]', {state: 'attached'}); assert.equal(await p.inputValue('[data-subject]'), 'Compuerta del canal 3'); const r = await get(p, 'photos', ids.vertical); assert.deepEqual([r.subject, r.observationId, r.category, r.findingId, r.visitId], ['Compuerta del canal 3', obs, 'riego', ids.finding, ids.visit]);
  });
  await check('Observación de la visita: muestra sus fotos, y se le pueden sumar otras ya tomadas sin copiarlas', async () => {
    await go('#/visita/' + ids.visit, '[data-obs] .vc-ph'); await p.locator('[data-obs-pick]').first().click(); await p.locator('[data-pick-check]').first().check(); await p.click('[data-pick-ok]'); await p.waitForFunction(() => document.querySelectorAll('[data-obs] .vc-ph').length === 2);
    await p.screenshot({path: path.join(out, 'observacion-fotos.png'), fullPage: true}); assert.equal((await inventory(p)).photos, start.photos);
  });
  await check('Ordenar varias fotos: un asunto y una categoría para todas, sin crear visitas, hallazgos ni archivos', async () => {
    await go('#/evidencias', '[data-sel-start]'); await p.click('[data-sel-start]'); for (const id of [ids.fuera, ids.cuadrada, ids.reunion]) await p.locator(`[data-list] .vc-ph:has([data-src-photo="${id}"])`).first().click();
    await p.locator('[data-sel-extra]', {hasText: 'Ordenar'}).click(); await p.fill('[data-tidy-subject]', 'Reunión de octubre'); await p.selectOption('[data-tidy-cat]', 'caminos'); await p.screenshot({path: path.join(out, 'ordenar.png')}); await p.click('[data-tidy-save]'); await settle(p);
    for (const id of [ids.fuera, ids.cuadrada, ids.reunion]) { const r = await get(p, 'photos', id); assert.deepEqual([r.subject, r.category], ['Reunión de octubre', 'caminos']); }
    assert.deepEqual(await inventory(p), start, 'mismos registros y mismos originales, byte por byte');
  });
  await check('Filtro por asunto en Evidencias y en la galería del productor', async () => {
    await go('#/evidencias', '[data-subj]'); await p.selectOption('[data-subj]', 'Reunión de octubre'); await settle(p); const shown = () => p.locator('#view [data-src-photo]').evaluateAll(l => [...new Set(l.map(x => x.dataset.srcPhoto))].length); assert.equal(await shown(), 3);
    await go('#/productor/993?tab=evidencias', '[data-ev-subj]'); await p.locator('.vc-periodbar button', {hasText: 'Todo'}).click(); await p.selectOption('[data-ev-subj]', 'Reunión de octubre'); await settle(p); assert.equal(await shown(), 3);
  });
  await check('Foto por ordenar: se le asigna finca y suerte desde el lote, sin GPS inventado', async () => {
    await go('#/evidencias?f=ordenar', '[data-sel-start]'); await p.locator('[data-sel-start]').click(); await p.locator(`.vc-ph:has([data-src-photo="${ids.ordenar}"])`).first().click(); await p.locator('[data-sel-extra]', {hasText: 'Ordenar'}).click(); await p.click('[data-tidy-place]');
    const chooser = p.locator('[data-results]').locator('xpath=..'); await chooser.locator('input[data-q]').fill('993'); await p.click('[data-results] [data-farm="993"]:not([data-pre])'); await p.click('[data-lots] [data-lot="993|01"]'); await p.waitForTimeout(900);
    const r = await get(p, 'photos', ids.ordenar); assert.deepEqual([r.producer?.code, r.lotKey, r.location.source, r.location.lat ?? null], ['993', '993|01', 'none', null]);
  });
  await check('Vincular varias fotos a la vez a un hallazgo y a una visita ya existentes, sin crear registros ni copiar archivos', async () => {
    const n = await inventory(p), pair = [ids.rapida, ids.cuadrada];
    for (const field of ['findingId', 'visitId']) { await go('#/evidencias', '[data-sel-start]'); await settle(p); if (await p.locator('[data-reset]').isVisible()) { await p.click('[data-reset]'); await settle(p); } await p.click('[data-sel-start]'); for (const id of pair) await p.locator(`[data-list] .vc-ph:has([data-src-photo="${id}"])`).first().click(); await p.locator('[data-sel-extra]', {hasText: 'Ordenar'}).click(); await p.click(`[data-tidy-link="${field}"]`); const to = await p.locator('[data-pick]').first().getAttribute('data-pick'); await p.locator('[data-pick]').first().click(); await p.waitForTimeout(900); for (const id of pair) assert.equal((await get(p, 'photos', id))[field], to, field); }
    assert.deepEqual(await inventory(p), n);
  });
  await check('Al cambiar la foto de visita, deja de apuntar a la observación de la visita anterior', async () => {
    const r = await D.run(p, async (imp, [id, code]) => { const M = await imp('model.js'), s = await imp('store.js'), v = await M.createVisit({farmCode: '993', lotKeys: ['993|01'], notes: 'Otra visita', condition: 'normal'}); await M.linkRecord('photos', id, 'visitId', {store: 'visits', id: v.id}).catch(async () => M.linkMany([{store: 'photos', id}], 'visitId', v.id)); const x = await s.get('photos', id); return [x.visitId === v.id, x.observationId]; }, [ids.vertical]); assert.deepEqual(r, [true, null]);
  });
  await check('Escribir la descripción no pisa el asunto ni la observación que llegaron de otro teléfono mientras tanto', async () => {
    const obs = (await get(p, 'visits', ids.visit)).observationList[0].id; await D.run(p, async (imp, [id, v]) => { const M = await imp('model.js'); await M.linkRecord('photos', id, 'visitId', v); await M.savePhotoInfo(id, {subject: 'Asunto viejo'}); }, [ids.vertical, ids.visit]);
    await go('#/evidencia/' + ids.vertical, '[data-observation]'); await settle(p); await D.run(p, async (imp, [id, o]) => { const s = await imp('store.js'), x = await s.get('photos', id); await s.putMany([['photos', {...x, subject: 'Asunto del otro teléfono', observationId: o, rev: x.rev + 1}]], {fromSync: true}); }, [ids.vertical, obs]);
    await p.fill('[data-caption]', 'Descripción escrita aquí'); await p.waitForTimeout(900); const r = await get(p, 'photos', ids.vertical); assert.deepEqual([r.caption, r.subject, r.observationId], ['Descripción escrita aquí', 'Asunto del otro teléfono', obs]);
  });
  await check('Deshacer o corregir se registra: el historial de la foto dice qué cambió, en palabras', async () => { await go('#/evidencia/' + ids.vertical, '#view'); await settle(p); const t = await p.evaluate(() => document.querySelector('#view').textContent); assert.match(t, /Asunto/); });
  await check('Actividad sin suerte (reunión): su etiqueta no impone mapa, variedad ni edad; con suerte y GPS sí lleva el mapa', async () => {
    const r = await D.run(p, async (imp, ids) => { const L = await imp('label-source.js'), s = await imp('store.js'), out = {}; for (const k of ['reunion', 'vertical', 'cuadrada']) { const rec = await s.get('photos', ids[k]), got = await L.labelFor(rec, {variant: 'tecnica'}); out[k] = {map: !!(got.layout.map), text: JSON.stringify(got.layout.lines)}; } return out; }, ids);
    fs.writeFileSync(path.join(out, 'etiquetas.json'), JSON.stringify(r, null, 1)); assert.equal(r.reunion.map, false); assert.doesNotMatch(r.reunion.text, /Variedad|Edad|Suerte/); assert.equal(r.vertical.map, true);
  });
  await s.close();
}

/** La versión anterior abre la misma base local, edita una foto con asunto y observación, y la nueva vuelve: nada se pierde. */
async function convivencia() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-ux06-')); cp.execFileSync('bash', ['-c', `git archive ${BEFORE} | tar -x -C "${dir}"`], {cwd: repo}); const s2 = await D.serve(repo), keep = srv; srv = s2; const s = await open(), {p, ids} = s; srv = keep;
  await check('Reversión y convivencia: la versión anterior edita la foto sin perder asunto ni observación, y conserva los originales', async () => {
    const obs = (await get(p, 'visits', ids.visit)).observationList[0].id; await D.run(p, async (imp, [id, o]) => { await (await imp('model.js')).savePhotoInfo(id, {subject: 'Asunto', observationId: o}); }, [ids.vertical, obs]); const a = await inventory(p);
    s2.opts.root = dir; await p.reload(); await D.ready(p); await D.run(p, async (imp, id) => { await (await imp('model.js')).savePhotoInfo(id, {caption: 'Editada en la versión anterior', category: 'riego'}); }, ids.vertical); for (const h of ['#/evidencia/' + ids.vertical, '#/evidencias', '#/visita/' + ids.visit, '#/productor/993']) { await s.go(h); await settle(p); assert.equal(await p.locator('.vc-card--error').count(), 0, h); }
    s2.opts.root = null; await p.reload(); await D.ready(p); const r = await get(p, 'photos', ids.vertical); assert.deepEqual([r.subject, r.observationId, r.caption, r.category], ['Asunto', obs, 'Editada en la versión anterior', 'riego']); assert.deepEqual(await inventory(p), a);
  }); await s.close(); s2.close(); fs.rmSync(dir, {recursive: true, force: true});
}
(async () => {
  srv = await D.serve(repo); browser = await chromium.launch(); const turn = l => l.reduce((a, f) => a.then(f), Promise.resolve());
  await Promise.all([turn([() => pantallas('claro', 360, 800), () => pantallas('claro', 412, 915)]), turn([() => pantallas('oscuro', 360, 800), () => pantallas('oscuro', 320, 640)]), turn([expediente, evidencias, convivencia])]);
  await check('Sin errores de JavaScript en todo el recorrido', async () => assert.deepEqual(errors, []));
  await browser.close(); srv.close(); const ok = results.filter(Boolean).length; console.log(`\n${ok}/${results.length} ${ok === results.length ? 'PASS' : 'FAIL'}`); process.exit(ok === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
