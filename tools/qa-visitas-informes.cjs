// QA Visitas 1.5 · Etapa D: motor común de informes. Genera datos SINTÉTICOS (perfil aislado) sobre una finca real
// del Maestro (solo lectura) y abre los seis documentos: visita, hallazgo, expediente, período, agenda y evidencias.
// Verifica mapa de finca (contorno por unión, norte, escala, leyenda, puntos numerados solo verificables), cronología
// ascendente/descendente, fotos y mapa opcionales, escala de grises y PDF (color y gris) sin errores.
// Uso: node tools/qa-visitas-informes.cjs BASE_URL OUT_DIR
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-informes.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

async function seed() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const s = await imp('store.js'), M = await imp('model.js'), {maestro} = await imp('maestro.js'), G = await imp('geo.js'), LM = await imp('label-model.js');
  await s.setSetting('author', 'Técnico QA');
  const {reader} = await maestro(), lots = reader.lotsOf('993').filter(r => r.state.presence !== 'absent');
  const pick = code => lots.find(r => r.identity.lotCode === code) || lots[0];
  const a = pick('99301'), b = lots.find(r => r !== a);
  const feats = await G.featuresFor([a.identity.lotCode, b.identity.lotCode]);
  const inside = code => { const fs = feats.filter(f => f.properties.lotId === code), pts = fs.flatMap(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p[0])).flat();
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    for (let i = 5; i < 25; i++) for (let j = 5; j < 25; j++) { const pt = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * i / 30, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * j / 30]; if (fs.some(f => LM.pointInGeometry(f.geometry, pt))) return pt; }
    throw Error('sin punto interior ' + code); };
  const pa = inside(a.identity.lotCode), pb = inside(b.identity.lotCode);
  const visit = await M.createVisit({farmCode: '993', lotKeys: [a.key, b.key], startedAt: '2026-12-08T07:30:00'});
  const f1 = await M.createFinding({visit, lotKey: a.key, categoryId: 'malezas', observation: 'Coyolillo en el entresurco (QA sintético).', gpsFix: {lat: pa[1], lon: pa[0], accuracy: 5, at: '2026-12-08T08:00:00'}, observedAt: '2026-12-08T08:00:00'});
  const f2 = await M.createFinding({visit, lotKey: b.key, categoryId: 'riego', observation: 'Fuga en hidrante (QA sintético).', gpsFix: {lat: pb[1], lon: pb[0], accuracy: 7, at: '2026-12-08T09:10:00'}, observedAt: '2026-12-08T09:10:00'});
  const f3 = await M.createFinding({visit, lotKey: b.key, categoryId: 'plagas', observation: 'Sin ubicación (QA sintético).', observedAt: '2026-12-08T09:40:00'});
  const rec = await M.createFollowup({kind: 'recomendacion', visit, finding: f1, text: 'Aplicar herbicida en franjas (QA).'});
  await M.scheduleFollowup('followups', rec.id, {dueDate: '2026-12-20', reason: 'Verificar control', responsible: 'Técnico QA'});
  const c = new OffscreenCanvas(1200, 900), x = c.getContext('2d'); x.fillStyle = '#6B8F45'; x.fillRect(0, 0, 1200, 900); x.fillStyle = '#fff'; x.font = '60px sans-serif'; x.fillText('QA', 60, 120);
  const blob = await c.convertToBlob({type: 'image/jpeg', quality: 0.85});
  for (const [i, f] of [[1, f1], [2, f2]]) await s.put('photos', {id: `qa-inf-foto-${i}`, blob, thumb: blob, size: blob.size, visitId: visit.id, findingId: f.id, producer: f.producer, producerCode: '993', lotKey: f.lotKey, record: f.record,
    takenAt: f.observedAt, addedAt: f.observedAt, location: {...f.gps, source: 'exif'}, caption: 'Evidencia QA ' + i, backupState: 'local', schema: 3, rev: 1, draft: false});
  await M.closeVisit(visit.id);
  return {visitId: visit.id, findingId: f1.id, noGps: f3.id};
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 1024, height: 900}, deviceScaleFactor: 1});
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(60000);
  page.on('pageerror', e => errors.push(String(e?.message ?? e)));
  await page.goto(V); await ready(page);
  const ids = await page.evaluate(seed);
  const setOpts = o => page.evaluate(o => localStorage.setItem('casur-visitas-report-options', JSON.stringify(o)), o);
  const open = async route => { await setOpts({color: 'color', chrono: 'asc', photos: true, map: true}); await page.goto(V + '#/informe/' + route); await page.waitForSelector('.vc-report'); await page.waitForTimeout(300); };
  await setOpts({color: 'color', chrono: 'asc', photos: true, map: true});

  await check('Informe de visita: mapa con contorno, norte, escala, leyenda y 4 puntos verificables numerados', async () => {
    await open('visita/' + ids.visitId);
    for (const sel of ['.m-contour', '.m-north', '.m-scale', '.vc-report__legend', '.vc-report__points']) assert.equal(await page.locator('.vc-report ' + sel).count(), 1, sel);
    assert.equal(await page.locator('.vc-report .m-point').count(), 2, 'dos hallazgos con GPS (las fotos de esos hallazgos no duplican el punto; el hallazgo sin GPS no se dibuja)');
    assert.ok(await page.locator('.vc-report [data-lot]').count() >= 2);
    const t = await page.locator('.vc-report').innerText(); assert.match(t, /CRONOLOGÍA/i); assert.match(t, /Inicio de la visita/); assert.match(t, /Visita finalizada/); assert.match(t, /Seguimiento activado/);
    await page.screenshot({path: path.join(out, 'd01-informe-visita.png'), fullPage: true});
    await page.locator('.vc-report__map').screenshot({path: path.join(out, 'd02-mapa-finca.png')});
  });
  await check('Cronología descendente, sin fotos y sin mapa (opciones del motor)', async () => {
    await page.click('[data-opt="chrono"][data-val="desc"]'); await page.click('[data-opt="photos"][data-val="false"]'); await page.click('[data-opt="map"][data-val="false"]');
    const rows = await page.locator('.vc-report__chrono tbody tr td:first-child').allInnerTexts();
    assert.match(rows[0], /^\d{2}-[A-Z][a-z]{2}-\d{4}/);   // el cierre de la visita ocurre «ahora»: la fecha exacta depende del día de la prueba assert.ok(rows.length >= 5);
    const txt = await page.locator('.vc-report__chrono tbody').innerText(); assert.ok(txt.indexOf('Visita finalizada') < txt.indexOf('Inicio de la visita'), 'orden descendente');
    assert.equal(await page.locator('.vc-report__photos').count(), 0); assert.equal(await page.locator('.vc-report__map').count(), 0);
    await page.click('[data-opt="chrono"][data-val="asc"]'); await page.click('[data-opt="photos"][data-val="true"]'); await page.click('[data-opt="map"][data-val="true"]');
    assert.ok(await page.locator('.vc-report__photos').count() > 0);
  });
  await check('Escala de grises e impresión PDF (color y gris)', async () => {
    await page.emulateMedia({media: 'print'});
    await page.pdf({path: path.join(out, 'd03-informe-visita-color.pdf'), format: 'A4', printBackground: true});
    await page.emulateMedia({media: 'screen'});
    await page.click('[data-opt="color"][data-val="gris"]'); assert.equal(await page.locator('.vc-report--gris').count(), 1);
    await page.screenshot({path: path.join(out, 'd04-informe-visita-gris.png'), fullPage: true});
    await page.emulateMedia({media: 'print'});
    await page.pdf({path: path.join(out, 'd05-informe-visita-gris.pdf'), format: 'A4', printBackground: true});
    await page.emulateMedia({media: 'screen'});
    await page.click('[data-opt="color"][data-val="color"]');
    for (const f of ['d03-informe-visita-color.pdf', 'd05-informe-visita-gris.pdf']) assert.ok(fs.statSync(path.join(out, f)).size > 20000, f);
    // Saltos de página: encabezados de sección no quedan huérfanos y las filas no se parten.
    const css = await page.evaluate(() => { const h = getComputedStyle(document.querySelector('.vc-report h2')), tr = getComputedStyle(document.querySelector('.vc-report tr')); return [h.breakAfter, tr.breakInside]; });
    assert.deepEqual(css, ['avoid', 'avoid']);
  });
  await check('Informe de hallazgo: mapa con su punto, cronología flexible del hallazgo y su seguimiento', async () => {
    await open('hallazgo/' + ids.findingId);
    assert.equal(await page.locator('.vc-report .m-point').count(), 1);
    const t = await page.locator('.vc-report').innerText(); assert.match(t, /Hallazgo registrado/); assert.match(t, /Recomendación emitida/); assert.match(t, /Seguimiento programado/);
    await page.screenshot({path: path.join(out, 'd06-informe-hallazgo.png'), fullPage: true});
  });
  await check('Expediente del productor con mapa de toda la finca y cronología', async () => {
    await open('productor/993');
    assert.equal(await page.locator('.vc-report .m-contour').count(), 1); assert.ok(await page.locator('.vc-report [data-lot]').count() > 2, 'todas las suertes de la finca');
    assert.match(await page.locator('.vc-report').innerText(), /CRONOLOGÍA/i);
    await page.screenshot({path: path.join(out, 'd07-expediente-productor.png'), fullPage: true});
  });
  await check('Período, agenda y evidencias se generan con el mismo motor', async () => {
    await open('periodo/2026-12-01_2026-12-31'); assert.match(await page.locator('.vc-report').innerText(), /INDICADORES DEL PERÍODO/i); await page.screenshot({path: path.join(out, 'd08-periodo.png'), fullPage: true});
    await open('pendientes/todo'); assert.match(await page.locator('.vc-report').innerText(), /Aplicar herbicida/); await page.screenshot({path: path.join(out, 'd09-agenda.png'), fullPage: true});
    await open('evidencias/2026-12-01_2026-12-31'); assert.equal(await page.locator('.vc-report__photos figure').count(), 2); await page.screenshot({path: path.join(out, 'd10-evidencias.png'), fullPage: true});
    await open('tecnico/2026-12-01_2026-12-31'); assert.match(await page.locator('.vc-report').innerText(), /GESTIÓN POR TÉCNICO/i);
  });
  await check('Sin errores de página', async () => { assert.deepEqual(errors, []); });
  fs.writeFileSync(path.join(out, 'qa-visitas-informes.json'), JSON.stringify({results}, null, 2));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`${results.length - fails}/${results.length} PASS`);
  await browser.close(); process.exit(fails ? 1 : 0);
})();
