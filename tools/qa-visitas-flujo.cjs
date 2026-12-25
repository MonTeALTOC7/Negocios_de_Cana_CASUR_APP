// UX05 1.15.0 · flujo de trabajo: acciones en todas las pantallas, visita con observaciones, recomendación sin hallazgo, Atrás.
// Datos sintéticos (Pansaco); sin servidor. Uso: node tools/qa-visitas-flujo.cjs BASE_URL OUT_DIR [secciones separadas por coma]
// Secciones: acciones, recomendacion, visita, registrar, permisos.
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, only] = process.argv.slice(2); if (!base || !out) throw Error('Uso: node tools/qa-visitas-flujo.cjs BASE_URL OUT_DIR [secciones]');
fs.mkdirSync(out, {recursive: true}); process.stdout.on('error', () => {});
const V = new URL('modules/visitas/', base).href, results = [], pageErrors = [], FARM = '993';
const first = e => String(e?.message || e).split('\n').filter(Boolean).slice(0, 4).join(' ').slice(0, 700);
async function check(name, fn) { try { const note = await fn(); results.push(['PASS', name]); console.log('PASS · ' + name + (note ? ' · ' + note : '')); } catch (e) { results.push(['FAIL', name, first(e)]); console.log('FAIL · ' + name + ' · ' + first(e)); } }
const mobile = {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, locale: 'es-NI', serviceWorkers: 'block'};
async function open(browser, o = {}) { const ctx = await browser.newContext({...mobile, ...o}), p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => pageErrors.push(String(e?.message ?? e))); await p.goto(V + '#/inicio'); await p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 60000}); return {ctx, p}; }
const run = (p, body, arg) => p.evaluate(async ([src, arg]) => { const imp = f => import(new URL('js/' + f, location.href).href); return (0, eval)('(' + src + ')')(imp, arg); }, [body.toString(), arg]);
async function go(p, hash, css) { await p.evaluate(h => { location.hash = h; }, hash); if (css) await p.waitForSelector(css); await p.waitForTimeout(300); }
const get = (p, st, id) => run(p, async (imp, [st, id]) => { const {blob, thumb, ...r} = await (await imp('store.js')).get(st, id) || {}; return r; }, [st, id]);
const all = (p, st) => run(p, async (imp, st) => (await (await imp('store.js')).all(st)).filter(r => !r.deletedAt).map(({blob, thumb, ...r}) => r), st);
const shot = (p, n, o = {}) => p.screenshot({path: path.join(out, n + '.png'), ...o});
const hash = p => p.evaluate(() => location.hash);
/** Visita en dos suertes con hallazgo, una recomendación del hallazgo, una suelta de la visita y una sin visita. */
const scene = p => run(p, async (imp, farm) => {
  const M = await imp('model.js'), s = await imp('store.js'), P = await imp('photos.js'), {reader} = await (await imp('maestro.js')).maestro(); await s.setSetting('author', 'Técnico QA');
  const lots = reader.lotsOf(farm).filter(r => r.state.presence !== 'absent').map(r => r.key), v = await M.createVisit({farmCode: farm, lotKeys: lots.slice(0, 2)});
  const f = await M.createFinding({visit: v, lotKey: lots[0], categoryId: 'malezas', observation: 'Malezas en la cabecera'});
  const r = await M.createFollowup({kind: 'recomendacion', visit: v, finding: f, lotKey: lots[0], text: 'Control manual de malezas'}), rv = await M.createFollowup({kind: 'recomendacion', visit: v, lotKey: lots[1], text: 'Revisar la compuerta'});
  const rs = await M.createFollowup({kind: 'recomendacion', context: await M.contextFor(farm, lots[0]), text: 'Muestreo de suelo'}), at = await M.createFollowup({kind: 'atencion', context: {producer: v.producer}, text: 'Consulta por teléfono', extra: {medium: 'Teléfono', attendedAt: new Date().toISOString()}});
  const so = await M.createFollowup({kind: 'solicitud', visit: v, lotKey: lots[0], text: 'Urea', extra: {items: [{type: 'fertilizantes', name: 'Urea', quantity: 5, unit: 'qq', area: null, notes: ''}], category: 'fertilizantes', attentionId: at.id}}), co = await M.createFollowup({kind: 'compromiso', visit: v, finding: f, lotKey: lots[0], text: 'Volver con el resultado', extra: {dueDate: '2030-01-10'}});
  const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#4d7c3a'; x.fillRect(0, 0, 800, 600); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  const {record} = await P.createPhotoRecord(new File([b], 'x.jpg', {type: 'image/jpeg'}), {source: 'camera', visitId: v.id, producer: v.producer, lotKey: lots[0]}); await s.put('photos', record);
  return {v: v.id, f: f.id, r: r.id, rv: rv.id, rs: rs.id, at: at.id, so: so.id, co: co.id, ph: record.id, lots};
}, FARM);
/** Controles visibles, desde una pantalla y sin abrir la ficha, para editar o eliminar un registro. */
const reach = (p, store, id) => p.evaluate(([store, id]) => { const vis = e => !!e && e.getClientRects().length > 0, q = s => [...document.querySelectorAll(s)].some(vis), key = `${store}:${id}`, menu = q(`[data-rec-menu="${key}"]`);
  return {shown: q(`a[href*="${id}"]`) || menu || q(`[data-rec-card="${key}"]`), edit: menu || q(`[data-rec-edit="${key}"]`), remove: menu || q(`[data-rec-del="${key}"]`)}; }, [store, id]);

/* ---------- Acciones en todas las pantallas ---------- */
async function acciones(browser) {
  const {ctx, p} = await open(browser), x = await scene(p), lot = encodeURIComponent(x.lots[0]);
  const screens = [['Formulario del hallazgo', '#/registrar?hallazgo=' + x.f, ['followups', x.r]], ['Ficha del hallazgo', '#/hallazgo/' + x.f, ['followups', x.r]], ['Visita · recomendación del hallazgo', '#/visita/' + x.v, ['followups', x.r]], ['Visita · recomendación propia', '#/visita/' + x.v, ['followups', x.rv]], ['Visita · solicitud', '#/visita/' + x.v, ['followups', x.so]], ['Visita · hallazgo', '#/visita/' + x.v, ['findings', x.f]],
    ['Gestión · recomendaciones', '#/gestion?k=recomendacion', ['followups', x.rs]], ['Gestión · todos', '#/gestion?k=todos&f=todos', ['followups', x.co]], ['Gestión · hallazgos', '#/gestion?k=hallazgos&f=todos', ['findings', x.f]], ['Ficha de la suerte', '#/suerte/' + lot, ['followups', x.r]], ['Ficha de la suerte · hallazgo', '#/suerte/' + lot, ['findings', x.f]],
    ['Expediente · seguimiento', `#/productor/${FARM}?tab=seguimiento`, ['followups', x.rs]], ['Expediente · solicitudes', `#/productor/${FARM}?tab=solicitudes`, ['followups', x.so]], ['Expediente · cronología', `#/productor/${FARM}?tab=cronologia`, ['visits', x.v]], ['Atención · solicitud vinculada', '#/seguimiento/' + x.at, ['followups', x.so]], ['Visitas de campo', '#/visitas', ['visits', x.v]], ['Inicio · visita en curso', '#/inicio', ['visits', x.v]], ['Agenda', '#/gestion?k=todos&f=agenda', ['followups', x.co]]];
  for (const [name, h, [st, id]] of screens) await check(`${name}: se puede editar y eliminar sin salir de la pantalla`, async () => { await go(p, h, '#view .vc-card:visible'); await p.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; }); await p.waitForTimeout(250); const r = await reach(p, st, id); assert.deepEqual(r, {shown: true, edit: true, remove: true}); });
  await ctx.close();
}
const S = '.vc-sheet:last-of-type', toastText = p => p.locator('#toast').innerText(), rec = async (p, id) => get(p, 'followups', id);

/* ---------- Recomendación: editar, eliminar, deshacer, recuperar y vincular desde donde se escribe ---------- */
async function recomendacion(browser) {
  const {ctx, p} = await open(browser), x = await scene(p);
  await run(p, async (imp, id) => (await imp('store.js')).update('followups', id, c => ({...c, createdAt: '2026-11-02T10:00:00.000Z', updatedAt: '2026-11-02T10:00:00.000Z'})), x.r);   // un registro de otro día: sus cambios quedan trazados
  await check('En el formulario del hallazgo: editar la recomendación y volver al mismo formulario', async () => {
    await go(p, '#/registrar?hallazgo=' + x.f, '[data-rec-card]'); await p.click(`[data-rec-edit="followups:${x.r}"]`); await p.waitForSelector('[data-e="text"]'); await p.fill('[data-e="text"]', 'Control químico en la cabecera'); await p.click('[data-save]');
    await p.waitForFunction(f => location.hash === '#/registrar?hallazgo=' + f, x.f); await p.waitForFunction(() => /Control químico en la cabecera/.test(document.querySelector('[data-rec-card]')?.innerText || '')); assert.equal((await rec(p, x.r)).revisions.at(-1).previous.text, 'Control manual de malezas'); await shot(p, 'formulario-hallazgo', {fullPage: true});
  });
  await check('En el mismo formulario: eliminar con dos toques, sin salir, y deshacer', async () => {
    await p.click(`[data-rec-del="followups:${x.r}"]`); await p.waitForSelector('[data-del-ok]'); await p.click('[data-del-ok]'); await p.waitForFunction(() => !document.querySelector('.vc-fform [data-rec-card]')); assert.equal(await hash(p), '#/registrar?hallazgo=' + x.f); assert.ok((await rec(p, x.r)).deletedAt);
    await p.locator('#toast button').click(); await p.waitForSelector('.vc-fform [data-rec-card]'); assert.ok(!(await rec(p, x.r)).deletedAt);
  });
  await check('Lo escrito en el hallazgo no se pierde al editar o eliminar su recomendación', async () => {
    await p.fill('[data-f="observation"]', 'Texto nuevo sin esperar'); await p.click(`[data-rec-del="followups:${x.r}"]`); await p.waitForSelector('[data-del-ok]'); await p.click('[data-del-ok]'); await p.waitForFunction(() => !document.querySelector('.vc-fform [data-rec-card]')); assert.equal((await get(p, 'findings', x.f)).observation, 'Texto nuevo sin esperar'); await p.locator('#toast button').click(); await p.waitForSelector('.vc-fform [data-rec-card]');
  });
  await check('Menú de opciones en una lista: vincular una recomendación suelta a la visita sin abrir su ficha', async () => {
    await go(p, '#/gestion?k=recomendacion', `[data-rec-menu="followups:${x.rs}"]`); await p.click(`[data-rec-menu="followups:${x.rs}"]`); await p.waitForSelector('[data-menu-of]'); await shot(p, 'menu-opciones'); await p.click('[data-menu="links"]'); await p.waitForSelector('[data-link="visitId"]'); await p.click('[data-link="visitId"]'); await p.waitForSelector('[data-pick]'); await p.click('[data-pick]');
    await p.waitForFunction(() => document.querySelector('[data-links-box] [data-unlink="visitId"]')); assert.equal((await rec(p, x.rs)).visitId, x.v); await p.click('[data-links-box] ~ * [data-close], [data-links-box] [data-close]'); assert.match(await hash(p), /^#\/gestion/);
  });
  await check('Menú: corregir la ubicación, y eliminar y recuperar desde la papelera', async () => {
    await p.click(`[data-rec-menu="followups:${x.rs}"]`); await p.click('[data-menu="move"]'); await p.waitForSelector('[data-move]'); await p.click(`${S} .vc-sheet__head [data-close]`); await p.waitForFunction(() => !document.querySelector('.vc-sheet'));
    await p.click(`[data-rec-menu="followups:${x.rs}"]`); await p.click('[data-menu="remove"]'); await p.waitForSelector('[data-del-ok]'); await p.click('[data-del-ok]'); await p.waitForFunction(id => !document.querySelector(`[data-rec-menu="followups:${id}"]`), x.rs); await go(p, '#/seguimiento/' + x.rs, '[data-recover-one]'); await p.click('[data-recover-one]'); await p.waitForTimeout(500); assert.ok(!(await rec(p, x.rs)).deletedAt);
  });
  await check('Visor de fotos: opciones de la foto (comentar, vincular, eliminar)', async () => { await go(p, '#/visita/' + x.v, '[data-photo]'); await p.locator('[data-photo]').first().click(); await p.waitForSelector('.vc-lightbox [data-rec-menu]'); await p.click('.vc-lightbox [data-rec-menu]'); await p.waitForSelector(`[data-menu-of="photos:${x.ph}"]`); assert.equal(await p.locator('.vc-lightbox').count(), 0); await p.click('[data-menu="edit"]'); await p.waitForSelector('[data-caption]'); assert.equal(await hash(p), '#/evidencia/' + x.ph); });
  await ctx.close();
}

/* ---------- Visita sin hallazgos ---------- */
async function visita(browser) {
  const {ctx, p} = await open(browser), lots = await run(p, async (imp, farm) => { const {reader} = await (await imp('maestro.js')).maestro(); await (await imp('store.js')).setSetting('author', 'Técnico QA'); return reader.lotsOf(farm).filter(r => r.state.presence !== 'absent').map(r => r.key); }, FARM); let v;
  await check('Con la suerte ya elegida, la visita se guarda con condición y observación en una sola pantalla', async () => {
    await go(p, `#/nueva?finca=${FARM}&suerte=${encodeURIComponent(lots[0])}`, '[data-notes]'); assert.equal(await p.locator('[data-lotpick]').count(), 0, 'no repite la lista de suertes'); await p.click('[data-cond="positiva"]'); await p.fill('[data-notes]', 'Buena población y macollaje parejo'); await shot(p, 'nueva-visita', {fullPage: true}); await p.click('[data-create]'); await p.waitForSelector('[data-visit-form]');
    v = (await all(p, 'visits'))[0]; assert.deepEqual([v.general.notes, v.condition, v.lotKeys], ['Buena población y macollaje parejo', 'positiva', [lots[0]]]); assert.equal((await all(p, 'findings')).length, 0); assert.equal(await p.getAttribute('[data-cond="positiva"]', 'aria-pressed'), 'true');
  });
  await check('Atrás después de guardar no vuelve al formulario ya guardado', async () => { await p.goBack(); await p.waitForTimeout(400); assert.ok(!/^#\/nueva/.test(await hash(p)), await hash(p)); await go(p, '#/visita/' + v.id, '[data-visit-form]'); });
  await check('La observación se guarda sola al salir de la visita', async () => { await p.fill('[data-g="notes"]', 'Buena población. Riego al día.'); await go(p, '#/inicio', '[data-here]'); assert.equal((await get(p, 'visits', v.id)).general.notes, 'Buena población. Riego al día.'); assert.equal(await p.locator('[data-draft-id]').count(), 0); await go(p, '#/visita/' + v.id, '[data-visit-form]'); assert.equal(await p.inputValue('[data-g="notes"]'), 'Buena población. Riego al día.'); });
  await check('Recomendación directa en la visita, sin hallazgo y sin cambiar de pantalla', async () => { await p.fill('[data-qr-text]', 'Mantener el turno de riego'); await p.click('[data-qr-save]'); await p.waitForSelector('[data-vsec="recomendaciones"] [data-rec-card]'); const [r] = await all(p, 'followups'); assert.deepEqual([r.kind, r.visitId, r.findingId, r.lotKey, r.text], ['recomendacion', v.id, null, lots[0], 'Mantener el turno de riego']); assert.equal(await hash(p), '#/visita/' + v.id); assert.equal(await p.inputValue('[data-qr-text]'), ''); });
  await check('Dos toques en «Agregar recomendación» = una sola', async () => { await p.fill('[data-qr-text]', 'Segunda recomendación'); await p.evaluate(() => { const b = document.querySelector('[data-qr-save]'); b.click(); b.click(); }); await p.waitForFunction(() => document.querySelectorAll('[data-vsec="recomendaciones"] [data-rec-card]').length === 2); await p.waitForTimeout(300); assert.equal((await all(p, 'followups')).length, 2); });
  await check('Observaciones por suerte con condición: agregar, editar, eliminar y deshacer', async () => {
    await p.click('[data-obs-add]'); await p.click(`${S} [data-cond="preventiva"]`); await p.fill('[data-obs-text]', 'Vigilar barrenador'); await p.click('[data-obs-save]'); await p.waitForSelector('[data-obs]'); let o = (await get(p, 'visits', v.id)).observationList; assert.deepEqual([o.length, o[0].text, o[0].condition, o[0].lotKey], [1, 'Vigilar barrenador', 'preventiva', lots[0]]);
    await p.click('[data-obs-edit]'); await p.fill('[data-obs-text]', 'Vigilar barrenador en 15 días'); await p.click('[data-obs-save]'); await p.waitForFunction(() => /15 días/.test(document.querySelector('[data-obs]')?.innerText || '')); await p.click('[data-obs-del]'); await p.waitForFunction(() => !document.querySelector('[data-obs]')); await p.locator('#toast button').click(); await p.waitForSelector('[data-obs]');
    o = await get(p, 'visits', v.id); assert.equal(o.observationList[0].text, 'Vigilar barrenador en 15 días'); assert.ok(o.revisions.some(r => r.changed.includes('observationList')));
  });
  await check('Solicitud y compromiso desde la visita: al guardar se vuelve a la visita', async () => {
    await p.locator('[data-visit-actions] a[href*="tipo=compromiso"]').click(); await p.waitForSelector('[data-text]'); await p.fill('[data-text]', 'Traer el resultado del análisis'); await p.click('[data-save]'); await p.waitForFunction(id => location.hash === '#/visita/' + id, v.id);
    await p.locator('[data-visit-actions] a[href*="tipo=solicitud"]').click(); await p.waitForSelector('[data-items]'); await p.fill('[data-i="name"]', 'Urea'); await p.click('[data-save]'); await p.waitForFunction(id => location.hash === '#/visita/' + id, v.id); await p.waitForFunction(() => document.querySelectorAll('[data-vsec="seguimientos"] [data-rec-card]').length === 2);
  });
  await check('Finalizar guarda lo escrito y la visita queda cerrada sin ningún hallazgo', async () => { await p.fill('[data-g="notes"]', 'Todo en orden.'); await shot(p, 'visita', {fullPage: true}); await p.locator('[data-close]').first().click(); await p.waitForSelector('[data-reopen]'); const c = await get(p, 'visits', v.id); assert.deepEqual([c.status, c.general.notes, c.condition], ['cerrada', 'Todo en orden.', 'positiva']); assert.equal((await all(p, 'findings')).length, 0); });
  await check('Visita cerrada: la corrección no se guarda sola, lleva botón y queda trazada', async () => { await p.fill('[data-g="notes"]', 'Todo en orden, corregido.'); await p.locator('[data-reason]').focus(); await p.waitForTimeout(300); assert.equal((await get(p, 'visits', v.id)).general.notes, 'Todo en orden.'); await p.fill('[data-reason]', 'Faltaba un dato'); await p.click('[data-save-general]'); await p.waitForFunction(() => /trazada/.test(document.querySelector('#toast').innerText)); const c = await get(p, 'visits', v.id); assert.equal(c.general.notes, 'Todo en orden, corregido.'); assert.equal(c.revisions.at(-1).reason, 'Faltaba un dato'); assert.equal(c.revisions.at(-1).afterClose, true); });
  await check('Informe de visita: condición, observaciones por suerte y recomendaciones', async () => { await go(p, '#/informe/visita/' + v.id, '[data-visit-notes]'); const t = await p.innerText('[data-report]'); assert.match(t, /Condición positiva\.\s+Todo en orden, corregido/); assert.match(t, /Preventiva\s+Vigilar barrenador en 15 días/); assert.match(t, /Mantener el turno de riego/); assert.ok(!/undefined|\[object/.test(t)); });
  await ctx.close();
}

/* ---------- Registrar suelto, cambiar destino y volver ---------- */
async function registrar(browser) {
  const {ctx, p} = await open(browser), x = await scene(p);
  await check('Registrar ofrece recomendación y compromiso sin hallazgo ni visita', async () => { await go(p, '#/registrar', '[data-op]'); assert.deepEqual(await p.locator('[data-op]').evaluateAll(l => l.map(e => e.dataset.op)), ['evidencia', 'hallazgo', 'visita', 'solicitud', 'atencion', 'recomendacion', 'compromiso', 'seguimiento']); await shot(p, 'registrar'); await go(p, '#/inicio', '.vc-quick4'); await p.waitForTimeout(500); await shot(p, 'inicio'); });
  await check('Cambiar finca o suerte en una recomendación suelta conserva lo escrito', async () => {
    await go(p, `#/seguimiento/nuevo?tipo=recomendacion&finca=${FARM}&suerte=${encodeURIComponent(x.lots[0])}`, '[data-text]'); await p.fill('[data-text]', 'Aplicar enmienda'); await p.click('[data-place-change]'); await p.fill(`${S} [data-q]`, FARM); await p.click(`${S} [data-farm="${FARM}"]:not([data-pre])`); await p.click(`${S} [data-lot="${x.lots[1]}"]`); await p.waitForFunction(k => document.querySelector('[data-lot]')?.value === k, x.lots[1]);
    assert.equal(await p.inputValue('[data-text]'), 'Aplicar enmienda'); await p.click('[data-save]'); await p.waitForFunction(() => /^#\/seguimiento\/(?!nuevo)/.test(location.hash)); const r = (await all(p, 'followups')).find(f => f.text === 'Aplicar enmienda'); assert.deepEqual([r.lotKey, r.visitId, r.findingId], [x.lots[1], null, null]); assert.equal(await run(p, async imp => (await imp('store.js')).listDrafts().length), 0);
  });
  await check('Volver de la cabecera: aparece en las fichas, no en las secciones, y lleva a la pantalla anterior', async () => {
    await go(p, '#/gestion?k=recomendacion', '.vc-list'); assert.equal(await p.isVisible('#backBtn'), false); await p.locator(`a[href="#/seguimiento/${x.r}"]`).first().click(); await p.waitForSelector('[data-edit-open]'); assert.equal(await p.isVisible('#backBtn'), true); await p.click('#backBtn'); await p.waitForFunction(() => location.hash.startsWith('#/gestion'));
  });
  await check('Volver con la app abierta directamente en una ficha lleva a su sección', async () => { const q = await ctx.newPage(); await q.goto(V + '#/visita/' + x.v); await q.waitForSelector('[data-visit-form]'); await q.click('#backBtn'); await q.waitForFunction(() => location.hash === '#/visitas'); await q.close(); });
  await check('Volver con un formulario empezado: queda como borrador, no se pierde ni se guarda a medias', async () => { await go(p, '#/registrar', '[data-op]'); await p.click('[data-op="compromiso"]'); await p.waitForSelector('.vc-sheet [data-q], [data-text]'); if (await p.locator(`${S} [data-q]`).count()) { await p.fill(`${S} [data-q]`, FARM); await p.click(`${S} [data-farm="${FARM}"]:not([data-pre])`); await p.click(`${S} [data-lot=""]`); } await p.waitForSelector('[data-text]'); const n = (await all(p, 'followups')).length; await p.fill('[data-text]', 'Compromiso a medias'); await p.click('#backBtn'); await p.waitForFunction(() => location.hash === '#/registrar'); assert.equal((await all(p, 'followups')).length, n); await go(p, '#/inicio', '[data-draft-id]'); });
  await check('Teléfono lento · Volver y tocar otra sección enseguida: manda el último toque (12 veces)', async () => {
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', {rate: 5}); const bad = [];
    for (let i = 1; i <= 12; i++) { await go(p, '#/registrar', '[data-op]'); await p.click('[data-op="compromiso"]'); await p.waitForSelector('.vc-sheet [data-q], [data-text]'); if (await p.locator(`${S} [data-q]`).count()) { await p.fill(`${S} [data-q]`, FARM); await p.click(`${S} [data-farm="${FARM}"]:not([data-pre])`); await p.click(`${S} [data-lot=""]`); }
      await p.waitForSelector('[data-text]'); await p.fill('[data-text]', 'Compromiso rápido ' + i); await p.click('#backBtn'); await p.waitForFunction(() => location.hash === '#/registrar'); await p.evaluate(() => { location.hash = '#/inicio'; }); await p.waitForTimeout(500);
      if (await hash(p) !== '#/inicio' || !await p.locator('[data-draft-id]').first().waitFor().then(() => true, () => false)) bad.push(i + ' ' + await hash(p)); }
    await cdp.send('Emulation.setCPUThrottlingRate', {rate: 1}); assert.deepEqual(bad, []); await run(p, async imp => { const s = await imp('store.js'); for (const d of s.listDrafts()) s.deleteDraft(d.id); });
  });
  await check('Eliminar desde la ficha vuelve a la lista donde se estaba', async () => { await go(p, '#/gestion?k=recomendacion', `a[href="#/seguimiento/${x.rv}"]`); await p.locator(`a[href="#/seguimiento/${x.rv}"]`).click(); await p.waitForSelector('[data-delete]'); await p.click('[data-delete]'); await p.click('[data-del-ok]'); await p.waitForFunction(() => location.hash.startsWith('#/gestion?k=recomendacion')); assert.ok((await rec(p, x.rv)).deletedAt); });
  await check('Sin desbordes en 320, 360 y 412 px', async () => { const bad = []; for (const w of [320, 360, 412]) { await p.setViewportSize({width: w, height: 780}); for (const h of ['#/inicio', '#/registrar', '#/visita/' + x.v, '#/hallazgo/' + x.f, '#/registrar?hallazgo=' + x.f, '#/gestion?k=todos&f=todos', '#/seguimiento/' + x.r]) { await go(p, h, '#view .vc-card:visible, #view .vc-loc:visible'); const o = await p.evaluate(() => { const W = document.documentElement.clientWidth; return document.documentElement.scrollWidth > W ? 'página' : [...document.querySelectorAll('.vc-rowx,.vc-reccard,.vc-conds,.vc-head__right,.vc-back')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > W + 1).map(e => e.className).join(); }); if (o) bad.push(`${w} ${h}: ${o}`); } } assert.deepEqual(bad, []); });
  await ctx.close();
}

/* ---------- ¿Quién puede? ---------- */
async function permisos(browser) {
  const {ctx, p} = await open(browser), x = await scene(p);
  const session = role => run(p, async (imp, role) => (await imp('store.js')).setSetting('sync', {user: {id: 'u1', name: 'Cuenta QA', role}}), role), can = () => run(p, async (imp, id) => { const M = await imp('model.js'), T = await imp('trash.js'), d = await M.allData(); return T.blockReason('followups', d.followups.find(f => f.id === id), await M.whoAmI(), d); }, x.r);
  await check('Quien cambia su nombre de técnico sigue pudiendo eliminar lo que registró antes', async () => { await session('tecnico'); assert.equal(await can(), ''); await run(p, async imp => (await imp('model.js')).setAuthor('Técnico QA Segundo')); assert.equal(await can(), ''); });
  await check('Lo registrado por otra persona sigue protegido; un administrador puede', async () => { await run(p, async (imp, id) => (await imp('store.js')).update('followups', id, c => ({...c, history: [{...c.history[0], by: 'Otra Persona'}]})), x.r); assert.match(await can(), /Lo registró Otra Persona/); await session('admin'); assert.equal(await can(), ''); });
  await ctx.close();
}
const SECTIONS = {acciones, recomendacion, visita, registrar, permisos};
(async () => {
  const browser = await chromium.launch();
  try { for (const [k, fn] of Object.entries(SECTIONS)) if (!only || only.split(',').includes(k)) { console.log('— ' + k); try { await fn(browser); } catch (e) { results.push(['FAIL', k, first(e)]); console.log('FAIL · sección ' + k + ' · ' + first(e)); } } } finally { await browser.close(); }
  if (pageErrors.length) { results.push(['FAIL', 'Sin errores de página', pageErrors.join(' | ')]); console.log('FAIL · errores de página: ' + [...new Set(pageErrors)].join(' | ')); } else { results.push(['PASS', 'Sin errores de página']); console.log('PASS · Sin errores de página'); }
  const bad = results.filter(r => r[0] === 'FAIL').length; fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1)); console.log(`${results.length - bad}/${results.length} PASS`); process.exit(bad ? 1 : 0);
})();
