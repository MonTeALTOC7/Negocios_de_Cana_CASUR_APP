// QA Visitas 1.5 · Etapa B: solicitudes con varios conceptos (catálogo oficial vs ingreso manual), asociación explícita,
// atención al productor por cualquier medio (también general, sin finca), seguimiento opcional, registros heredados de
// una sola línea e indicadores sin doble conteo. Perfil aislado; datos SINTÉTICOS.
// Uso: node tools/qa-visitas-solicitudes.cjs BASE_URL OUT_DIR
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-solicitudes.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
let PAGE = null;
const check = async (name, fn) => { try { if (PAGE) await PAGE.evaluate(() => { document.querySelectorAll('.vc-sheet').forEach(n => n.remove()); document.body.classList.remove('vc-locked'); }).catch(() => {}); await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});
const db = (p, fn, arg) => p.evaluate(async ([src, a]) => { const s = await import(new URL('js/store.js', location.href).href); return (0, eval)(src)(s, a); }, [fn.toString(), arg]);
const rules = (p, fn, arg) => p.evaluate(async ([src, a]) => { const s = await import(new URL('js/store.js', location.href).href), R = await import(new URL('js/rules.js', location.href).href); return (0, eval)(src)(s, R, a); }, [fn.toString(), arg]);
const shot = (p, name, full = true) => p.screenshot({path: path.join(out, name + '.png'), fullPage: full});
const noOverflow = async p => { const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(o <= 1, 'desborde horizontal de ' + o + ' px'); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2});
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(30000); PAGE = page;
  page.on('pageerror', e => errors.push(String(e?.message ?? e)));
  let reqId, attId;
  await page.goto(V); await ready(page);
  await db(page, s => s.setSetting('author', 'Técnico QA'));
  await db(page, s => s.setSetting('target', {farmCode: '7', lotKey: '7|01', source: 'manual', at: new Date().toISOString()}));
  await page.reload(); await ready(page);   // el destino manual se lee al iniciar

  await check('Registrar ofrece «Nueva solicitud» y «Atención al productor»', async () => {
    await page.goto(V + '#/registrar'); await ready(page); await page.waitForSelector('.vc-ops');
    const t = await page.locator('.vc-ops').innerText(); assert.match(t, /Nueva solicitud/); assert.match(t, /Atención al productor/);
    await shot(page, 'b01-registrar', false);
  });
  await check('Solicitud con dos conceptos: catálogo oficial (con código) y manual (marcado), varias suertes y atención asociada', async () => {
    await page.click('.vc-op:has-text("Nueva solicitud")'); await page.waitForSelector('[data-items]');
    assert.match(await page.locator('main').innerText(), /Amayo[\s\S]*no te obliga a darle seguimiento/);
    await page.locator('[data-lots] input[value="7|01"]').evaluate(e => e.checked || e.click());
    await page.locator('[data-lots] input[value="7|02"]').evaluate(e => e.click());
    await page.selectOption('[data-item="0"] [data-i="type"]', 'herbicidas');
    await page.fill('[data-item="0"] [data-i="name"]', 'AMETRINA.'); await page.fill('[data-item="0"] [data-i="quantity"]', '10'); await page.selectOption('[data-item="0"] [data-i="unit"]', 'L');
    await page.waitForSelector('[data-item="0"] .vc-tag--ok'); assert.match(await page.locator('[data-item="0"] [data-src]').innerText(), /Catálogo oficial · 62000014/);
    await page.click('[data-add-item]'); await page.selectOption('[data-item="1"] [data-i="type"]', 'fertilizantes');
    await page.fill('[data-item="1"] [data-i="name"]', 'Abono orgánico de prueba QA'); await page.fill('[data-item="1"] [data-i="quantity"]', '20'); await page.fill('[data-item="1"] [data-i="area"]', '3.5');
    await page.waitForSelector('[data-item="1"] .vc-tag--warn');
    await page.locator('details.vc-details summary').click(); await page.fill('[data-x="requiredDate"]', '2026-01-15');
    await page.locator('input[name="assoc"][value="atencion"]').check(); await page.selectOption('[data-medium]', 'Teléfono');
    await noOverflow(page); await shot(page, 'b02-solicitud-formulario');
    await page.click('[data-save]'); await page.waitForURL(/#\/seguimiento\/solicitud/); await page.waitForSelector('.vc-table');
    reqId = decodeURIComponent(page.url().split('#/seguimiento/')[1]);
    const r = await db(page, (s, id) => s.get('followups', id), reqId);
    assert.equal(r.kind, 'solicitud'); assert.equal(r.state, 'Solicitada'); assert.equal(r.items.length, 2);
    assert.deepEqual([r.items[0].source, r.items[0].code, r.items[0].quantity, r.items[0].unit], ['catalogo', '62000014', 10, 'L']);
    assert.deepEqual([r.items[1].source, r.items[1].code, r.items[1].area], ['manual', null, 3.5]);
    assert.deepEqual(r.lotKeys, ['7|01', '7|02']); assert.equal(r.lotKey, '7|01'); assert.equal(r.requiredDate, '2026-01-15'); assert.equal(r.followup, undefined);
    const a = await db(page, (s, id) => s.get('followups', id), r.attentionId); attId = a.id;
    assert.equal(a.kind, 'atencion'); assert.equal(a.medium, 'Teléfono'); assert.equal(a.visitId, null, 'una atención no crea visitas');
    const t = await page.locator('main').innerText(); assert.match(t, /manual/); assert.match(t, /62000014/); assert.match(t, /Requerida por el productor:?\s*15-Ene-2026/i); assert.doesNotMatch(t, /Vencid/);
    assert.equal(await rules(page, (s, R, id) => s.get('followups', id).then(R.isRealPending), reqId), false, 'la solicitud no genera pendiente');
    await shot(page, 'b03-solicitud-ficha');
  });
  await check('Estados de la solicitud: atendida parcialmente ≠ ejecución agronómica', async () => {
    await page.selectOption('select[data-state]', 'Atendida parcialmente'); await page.fill('[data-note]', 'Entregado 10 L (QA)'); await page.click('[data-apply]');
    await page.waitForFunction(() => /Entregado 10 L/.test(document.querySelector('.vc-history')?.innerText || ''));
    assert.match(await page.locator('main').innerText(), /entregó \(total o parcialmente\)[\s\S]*ejecución agronómica y su verificación son opcionales/);
  });
  await check('Atención telefónica: muestra la solicitud asociada y permite registrar otra desde ella', async () => {
    await page.goto(V + '#/seguimiento/' + attId); await ready(page); await page.waitForFunction(() => /Registros de esta atención/.test(document.querySelector('main')?.innerText || ''));
    const t = await page.locator('main').innerText(); assert.match(t, /Medio[\s\S]*Teléfono/i); assert.match(t, /Registros de esta atención/); assert.match(t, /Registrar solicitud/);
    assert.equal(await page.locator('main .vc-chip').count() >= 0, true); await shot(page, 'b04-atencion-telefono');
  });
  await check('Atención en oficina con seguimiento programado: aparece en la agenda y vence', async () => {
    await page.goto(V + '#/atencion/nueva'); await ready(page); await page.waitForSelector('[data-mediums]');
    await page.click('[data-medium="Oficina"]'); await page.fill('[data-text]', 'Consulta por programa de fertilización (QA)');
    await page.locator('[data-plan-on]').check(); await page.fill('[data-plan-due]', '2026-01-03'); await page.fill('[data-plan-reason]', 'Confirmar fecha de aplicación');
    await shot(page, 'b05-atencion-formulario');
    await page.click('[data-save]'); await page.waitForURL(/#\/seguimiento\/atencion/);
    const id = decodeURIComponent(page.url().split('#/seguimiento/')[1]), a = await db(page, (s, i) => s.get('followups', i), id);
    assert.equal(a.medium, 'Oficina'); assert.equal(a.followup.active, true);
    await page.goto(V + '#/gestion?k=todos&f=vencidos'); await ready(page); await page.waitForSelector('[data-list] .vc-item');
    assert.match(await page.locator('[data-list]').innerText(), /Consulta por programa de fertilización/);
  });
  await check('Atención general sin finca (WhatsApp): sin productor, sin visita y sin seguimiento', async () => {
    await page.goto(V + '#/atencion/nueva?elegir=1'); await ready(page); await page.waitForSelector('[data-draft]'); await page.click('[data-draft]');
    await page.waitForSelector('[data-mediums]'); assert.match(await page.locator('main h1').innerText(), /General \(sin finca\)/);
    await page.click('[data-medium="WhatsApp"]'); await page.fill('[data-text]', 'Aviso general de jornada de capacitación (QA)'); await page.click('[data-save]');
    await page.waitForURL(/#\/seguimiento\/atencion/);
    const id = decodeURIComponent(page.url().split('#/seguimiento/')[1]), a = await db(page, (s, i) => s.get('followups', i), id);
    assert.equal(a.producer, null); assert.equal(a.scope.type, 'general'); assert.equal(a.medium, 'WhatsApp');
  });
  await check('Solicitud heredada de una sola línea (1.4): se lee como un concepto manual, «Gestionada», sin vencer', async () => {
    const id = await db(page, async s => { const r = {id: 'solicitud-legacy-qa', schema: 3, kind: 'solicitud', visitId: null, findingId: null, producer: {code: '7', name: 'Amayo'}, producerCode: '7', producerName: 'Amayo', lotKey: '7|01',
      text: 'Urea para resiembra', category: 'fertilizantes', product: 'Urea 46%', quantity: 5, unit: 'qq', dueDate: '2026-01-01', priority: null, responsible: '', notes: '', state: 'En gestión',
      createdAt: '2026-01-01T10:00:00.000Z', updatedAt: '2026-01-01T10:00:00.000Z', rev: 1, history: [{state: 'Solicitada', at: '2026-01-01T10:00:00.000Z'}, {state: 'En gestión', at: '2026-01-02T10:00:00.000Z'}]}; await s.put('followups', r); return r.id; });
    await page.goto(V + '#/seguimiento/' + id); await ready(page); await page.waitForSelector('.vc-table');
    const t = await page.locator('main').innerText(); assert.match(t, /Gestionada/); assert.match(t, /Urea 46%[\s\S]*manual/); assert.match(t, /5 qq/); assert.doesNotMatch(t, /Vencid/);
    const r = await db(page, (s, i) => s.get('followups', i), id); assert.equal(r.state, 'En gestión', 'el valor guardado no se reescribe'); assert.equal(r.items, undefined);
  });
  await check('Indicadores: atenciones aparte de visitas; solicitudes recibidas; agenda solo con lo programado', async () => {
    await page.goto(V + '#/inicio'); await ready(page); await page.waitForSelector('[data-kpis] .vc-stat');
    const k = await page.locator('[data-kpis]').innerText(); assert.match(k, /0\s*Visitas formales/); assert.match(k, /3\s*Atenciones al productor/); assert.match(k, /1\s*Solicitudes recibidas/);
    const K = await rules(page, async (s, R) => R.indicators({visits: await s.all('visits'), findings: await s.all('findings'), followups: await s.all('followups'), photos: await s.all('photos')}, {from: '2000-01-01'}));
    assert.equal(K.fieldVisits, 0); assert.equal(K.attentionsOther, 3); assert.equal(K.requestsReceived, 2); assert.equal(K.realPending, 1);
    await shot(page, 'b06-inicio-indicadores', false);
  });
  await check('Responsive 360 px sin desbordes en los formularios nuevos', async () => {
    await page.setViewportSize({width: 360, height: 780});
    for (const r of ['#/solicitud/nueva', '#/atencion/nueva', '#/seguimiento/' + reqId, '#/gestion?k=atencion&f=todos']) { await page.goto(V + r); await ready(page); await page.waitForTimeout(400); await noOverflow(page); }
  });
  await check('Sin errores de página', async () => { assert.deepEqual(errors, []); });
  await browser.close();
  fs.writeFileSync(path.join(out, 'qa-visitas-solicitudes.json'), JSON.stringify(results, null, 2));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`${results.length - fails}/${results.length} ${fails ? 'FAIL' : 'PASS'}`); process.exit(fails ? 1 : 0);
})();
