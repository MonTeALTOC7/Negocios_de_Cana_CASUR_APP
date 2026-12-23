// QA Visitas 1.5.1 · Ajustes de consolidación funcional. Perfil aislado; datos SINTÉTICOS sobre fincas reales del
// Maestro (solo lectura). Verifica: indicadores de soportes documentales (sin confundir la sincronización de los datos
// del registro con la de documentos), expediente desde Informes con búsqueda, filtros en cascada de evidencias, modos
// de la agenda (sin ocultar vencidos anteriores al período ni crear pendientes artificiales) y los informes
// individuales (evidencia, atención, solicitud con reservas/entregas/documentos y ficha de seguimiento).
// Uso: node tools/qa-visitas-consolidacion.cjs BASE_URL OUT_DIR
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-consolidacion.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
let PAGE = null;
const check = async (name, fn) => { try { if (PAGE) await PAGE.evaluate(() => { document.querySelectorAll('.vc-sheet').forEach(n => n.remove()); document.body.classList.remove('vc-locked'); }).catch(() => {}); await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

async function seed() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const s = await imp('store.js'), M = await imp('model.js'), D = await imp('documents.js');
  await s.setSetting('author', 'Técnico QA');
  const img = async (color, w = 1200, h = 900) => { const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = '60px sans-serif'; x.fillText('QA', 60, 120); return c.convertToBlob({type: 'image/jpeg', quality: 0.85}); };
  const photo = async (id, color, rec) => { const blob = await img(color); await s.put('photos', {id, blob, thumb: blob, size: blob.size, backupState: 'local', schema: 3, rev: 1, draft: false, ...rec}); };
  // Productor 993 (visita formal + hallazgo de malezas) y productor 7 (hallazgo de campo de riego + foto de plagas).
  const visit = await M.createVisit({farmCode: '993', lotKeys: [], startedAt: '2026-12-08T07:30:00'});
  const f1 = await M.createFinding({visit, categoryId: 'malezas', observation: 'Coyolillo en el entresurco (QA sintético).', observedAt: '2026-12-08T08:00:00'});
  const c7 = await M.contextFor('7', '7|01');
  const f2 = await M.createFinding({context: c7, lotKey: '7|01', categoryId: 'riego', observation: 'Fuga en hidrante (QA sintético).', observedAt: '2026-12-09T09:10:00'});
  await photo('qa-con-1', '#6B8F45', {visitId: visit.id, findingId: f1.id, producer: f1.producer, producerCode: '993', lotKey: f1.lotKey, takenAt: '2026-12-08T08:00:00', addedAt: '2026-12-08T08:00:00', caption: 'Malezas QA'});
  await photo('qa-con-2', '#3B6EA5', {findingId: f2.id, producer: f2.producer, producerCode: '7', lotKey: '7|01', record: f2.record, takenAt: '2026-12-09T09:10:00', addedAt: '2026-12-09T09:10:00', caption: 'Riego QA'});
  await photo('qa-con-3', '#A5533B', {producer: c7.producer, producerCode: '7', lotKey: '7|01', record: c7.record, category: 'plagas', takenAt: '2026-12-09T10:00:00', addedAt: '2026-12-09T10:00:00', caption: 'Plagas QA', sha256: 'b'.repeat(64)});
  // Seguimiento activado sobre el hallazgo (ficha de seguimiento) y recomendación SIN plan (no es pendiente).
  const rec = await M.createFollowup({kind: 'recomendacion', visit, finding: f1, text: 'Aplicar herbicida en franjas (QA).'});
  await M.scheduleFollowup('followups', rec.id, {dueDate: '2026-12-20', reason: 'Verificar control', responsible: 'Técnico QA'});
  await M.createFollowup({kind: 'recomendacion', visit, finding: f1, text: 'Recomendación sin seguimiento (QA).'});
  // Compromisos: vencido antes del período, vencido dentro del período y sin fecha.
  const c993 = await M.contextFor('993');
  await M.createFollowup({kind: 'compromiso', context: c993, text: 'Compromiso vencido en noviembre (QA)', extra: {dueDate: '2026-11-20'}});
  await M.createFollowup({kind: 'compromiso', context: c993, text: 'Compromiso vencido en diciembre (QA)', extra: {dueDate: '2026-12-05'}});
  await M.createFollowup({kind: 'compromiso', context: c7, text: 'Compromiso sin fecha (QA)'});
  // Atención por teléfono y solicitud con dos conceptos, reserva SIAGRI, entrega parcial y documento.
  const att = await M.createFollowup({kind: 'atencion', context: c7, text: 'Llamada del productor por insumos (QA).', extra: {medium: 'Teléfono'}});
  const req = await M.createFollowup({kind: 'solicitud', context: c7, lotKeys: ['7|01', '7|02'], relatedTo: null, text: 'Solicitud QA',
    extra: {attentionId: att.id, items: [{type: 'herbicidas', name: 'AMETRINA', code: '62000014', source: 'catalogo', quantity: 10, unit: 'L'}, {type: 'fertilizantes', name: 'Abono orgánico QA', code: null, source: 'manual', quantity: 20, unit: 'qq', area: 3.5}]}});
  let r = await M.addReservation(req.id, {number: 'RES-QA-001', date: '2026-12-09', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 10}]});
  const resId = r.reservations[0].id;
  r = await M.addDelivery(req.id, resId, {date: '2026-12-10', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 4}]});
  const file = new File([await img('#eeeeee', 900, 1200)], 'reserva-qa.jpg', {type: 'image/jpeg'});
  await D.addDocument(file, {recordStore: 'followups', recordId: req.id, reservationId: resId, docTypeId: 'reserva', title: 'Reserva SIAGRI QA', mode: 'app', producer: c7.producer, author: 'Técnico QA'});
  // Documento con original solo en carpeta local (el navegador headless no expone la carpeta: se inyecta la ficha).
  await s.put('documents', {id: s.newId('documento'), schema: 1, recordStore: 'followups', recordId: req.id, reservationId: null, deliveryId: null, docType: 'otro', title: 'Factura en carpeta QA', mode: 'carpeta', producerCode: '7', producerName: c7.producer.name, author: 'Técnico QA',
    createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z', rev: 1, originalName: 'factura.pdf', originalType: 'application/pdf', originalSize: 1000, originalSha256: 'a'.repeat(64), copy: null, copyType: null, copySize: 0, copySha256: null, thumb: null, folderPath: 'CASUR/factura.pdf', pages: 1, warnings: []});
  await M.closeVisit(visit.id);
  return {visitId: visit.id, f1: f1.id, rec: rec.id, att: att.id, req: req.id};
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 1024, height: 900}, deviceScaleFactor: 1});
  await ctx.clock.install({time: '2026-12-11T10:00:00'});   // los datos son de diciembre de 2026: con el reloj real la prueba caducó el 21-Dic-2026
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(60000); PAGE = page;
  page.on('pageerror', e => errors.push(String(e?.message ?? e)));
  await page.goto(V); await ready(page);
  const ids = await page.evaluate(seed);
  const go = async hash => { await page.goto(V + hash); await ready(page); await page.waitForTimeout(400); };
  const open = async route => { await go('#/informe/' + route); await page.waitForSelector('.vc-report'); };
  const text = () => page.locator('.vc-report').innerText();

  await check('Soportes documentales: indicadores compactos (equipo, sin sincronización documental, ZIP, carpeta)', async () => {
    await go('#/seguimiento/' + ids.req); await page.waitForSelector('[data-doc-state]');
    const chip = k => page.locator(`[data-doc-state] [data-doc-chip="${k}"]`);
    assert.match(await chip('local').innerText(), /Verificado en este equipo/);
    assert.match(await chip('sync').innerText(), /Sincronización documental deshabilitada/);
    assert.equal(await chip('sync').getAttribute('data-doc-sync'), 'no-habilitada');
    // Desde 1.6.0 (F0) solo se afirma lo verificado: un respaldo marcado en la ficha sin ZIP releído no es evidencia
    // (sin chip «Respaldo comprobado»), y el original en carpeta sin comprobar en este equipo no cuenta.
    assert.equal(await chip('zip').count(), 0, 'sin ZIP comprobado no se afirma respaldo');
    assert.match(await chip('ficha').innerText(), /Solo ficha o miniatura \(1\)/);
    const tags = await page.locator('[data-doc-tags]').allInnerTexts();
    assert.equal(tags.length, 2); assert.ok(tags.some(t => /Original en carpeta sin comprobar[\s\S]*Solo ficha/.test(t)), 'el documento solo en carpeta: ' + tags.join(' | '));
    assert.ok(tags.every(t => /Sin dueño confirmado/.test(t)), 'sin sesión no hay dueño confirmado');
    for (const t of await page.locator('[data-doc-state] .vc-tag').allInnerTexts()) assert.ok(t.length <= 45, 'texto corto: ' + t);
    await page.locator('[data-doc-state]').scrollIntoViewIfNeeded();
    await page.screenshot({path: path.join(out, 'c01-soportes-indicadores.png'), fullPage: true});
  });
  await check('Sin documentos adjuntos no se afirma «Disponible en este equipo»', async () => {
    const id = await page.evaluate(async () => { const M = await import(new URL('js/model.js', location.href).href); const c = await M.contextFor('7', '7|01');
      return (await M.createFollowup({kind: 'solicitud', context: c, text: 'Solicitud sin documentos (QA)', extra: {items: [{type: 'herbicidas', name: 'Manual QA', source: 'manual', quantity: 1, unit: 'L'}]}})).id; });
    await go('#/seguimiento/' + id); await page.waitForSelector('[data-doc-state]');
    assert.equal(await page.locator('[data-doc-chip="local"]').count(), 0);
    assert.match(await page.locator('[data-doc-chip="sync"]').innerText(), /Sincronización documental deshabilitada/);
    await go('#/seguimiento/' + ids.req); await page.waitForSelector('[data-doc-state]');
  });
  await check('La sincronización de datos del registro se rotula aparte de la documental', async () => {
    await page.waitForFunction(() => document.querySelector('[data-sync-scope="registro"]')?.textContent.trim().length > 0);
    assert.match(await page.locator('[data-sync-scope="registro"]').innerText(), /^Datos del registro: /);
    assert.match(await page.locator('[data-res-sync]').innerText(), /Datos de la solicitud/);
  });
  await check('Informes: expediente del productor con búsqueda por productor/finca', async () => {
    await go('#/informes'); await page.waitForSelector('[data-exp-card]');
    assert.ok(await page.locator('[data-exp-list] [data-exp="993"]').count() === 1, 'recientes incluyen 993');
    await page.fill('[data-exp-q]', 'Pansaco'); await page.waitForSelector('[data-exp-list] [data-exp="993"]');
    await page.screenshot({path: path.join(out, 'c02-informes-expediente.png'), fullPage: true});
    await page.click('[data-exp-list] [data-exp="993"]'); await page.waitForURL(/#\/informe\/productor\/993/); await page.waitForSelector('.vc-report');
    assert.match(await text(), /CRONOLOGÍA/i);
  });
  await check('Evidencias: filtros en cascada (zona → productor → finca → suerte → tema), en la URL y «Quitar filtros»', async () => {
    await open('evidencias/2026-12-01_2026-12-31'); await page.waitForSelector('[data-evfilters]');
    assert.equal(await page.locator('.vc-report__photos figure').count(), 3);
    await page.selectOption('[data-ef="productor"]', '7'); await page.waitForTimeout(300);
    assert.equal(await page.locator('.vc-report__photos figure').count(), 2);
    assert.deepEqual(await page.locator('[data-ef="finca"] option').evaluateAll(o => o.map(x => x.value)), ['', '7']);
    const temas = await page.locator('[data-ef="tema"] option').evaluateAll(o => o.map(x => x.value));
    assert.ok(temas.includes('cat:riego') && temas.includes('cat:plagas') && !temas.includes('cat:malezas'), 'temas en cascada: ' + temas);
    await page.selectOption('[data-ef="tema"]', 'cat:plagas'); await page.waitForTimeout(300);
    assert.equal(await page.locator('.vc-report__photos figure').count(), 1);
    assert.match(page.url(), /productor=7/); assert.match(page.url(), /tema=cat%3Aplagas|tema=cat:plagas/);
    assert.match(await text(), /Filtros:/);
    await page.screenshot({path: path.join(out, 'c03-evidencias-filtros.png'), fullPage: true});
    await page.reload(); await ready(page); await page.waitForSelector('.vc-report');
    assert.equal(await page.locator('.vc-report__photos figure').count(), 1, 'los filtros sobreviven a la recarga');
    await page.click('[data-ef-clear]'); await page.waitForTimeout(300);
    assert.equal(await page.locator('.vc-report__photos figure').count(), 3); assert.doesNotMatch(page.url(), /productor=/);
    await page.fill('[data-ef="from"]', '2026-12-09'); await page.locator('[data-ef="from"]').dispatchEvent('change'); await page.waitForTimeout(300);
    assert.equal(await page.locator('.vc-report__photos figure').count(), 2, 'filtro de período');
  });
  await check('Agenda: cuatro modos reales; el período no oculta vencidos anteriores; sin pendientes artificiales', async () => {
    await open('pendientes/todo'); await page.waitForSelector('[data-agenda-bar]');
    assert.equal(await page.locator('[data-ag-mode]').count(), 4);
    let t = await text();
    for (const s of ['Compromiso vencido en noviembre', 'Compromiso vencido en diciembre', 'Compromiso sin fecha', 'Aplicar herbicida']) assert.match(t, new RegExp(s));
    assert.doesNotMatch(t, /Recomendación sin seguimiento/); assert.doesNotMatch(t, /Solicitud QA|Llamada del productor/);
    await page.screenshot({path: path.join(out, 'c04-agenda-todos.png'), fullPage: true});
    await page.click('[data-ag-mode="vencidos"]'); await page.waitForTimeout(300); t = await text();
    assert.match(t, /vencido en noviembre/); assert.match(t, /vencido en diciembre/); assert.doesNotMatch(t, /sin fecha \(QA\)|Aplicar herbicida/);
    assert.match(page.url(), /pendientes\/vencidos_/);
    await page.click('[data-ag-mode="sin-fecha"]'); await page.waitForTimeout(300); t = await text();
    assert.match(t, /Compromiso sin fecha/); assert.doesNotMatch(t, /vencido en/);
    await page.click('[data-ag-mode="periodo"]'); await page.waitForSelector('[data-ag="from"]');
    await page.fill('[data-ag="from"]', '2026-12-01'); await page.locator('[data-ag="from"]').dispatchEvent('change'); await page.waitForTimeout(200);
    await page.fill('[data-ag="to"]', '2026-12-31'); await page.locator('[data-ag="to"]').dispatchEvent('change'); await page.waitForTimeout(300);
    t = await text(); assert.match(t, /vencido en diciembre/); assert.match(t, /Aplicar herbicida/);
    assert.equal(await page.locator('[data-prior-overdue]').count(), 1); assert.match(await page.locator('[data-prior-overdue]').innerText(), /\(1\)/);
    assert.match(t, /vencido en noviembre/, 'el vencido anterior al período se muestra aparte');
    assert.match(page.url(), /pendientes\/periodo_2026-12-01_2026-12-31/);
    await page.screenshot({path: path.join(out, 'c05-agenda-periodo.png'), fullPage: true});
  });
  await check('Informe individual de evidencia (desde la ficha de la foto)', async () => {
    await go('#/evidencia/qa-con-3'); await page.click('[data-evid-more]:not([open]) > summary'); await page.click('[data-report-link="evidencia"]'); await page.waitForURL(/#\/informe\/evidencia\/qa-con-3/); await page.waitForSelector('.vc-report');
    assert.equal(await page.locator('.vc-report[data-doc="evidencia"], .vc-report [data-doc="evidencia"]').count() >= 1, true);
    assert.match(await text(), /SHA-256/); assert.ok(await page.locator('.vc-report img').count() >= 1);
    await page.screenshot({path: path.join(out, 'c06-informe-evidencia.png'), fullPage: true});
  });
  await check('Informe individual de atención al productor', async () => {
    await go('#/seguimiento/' + ids.att); await page.click('[data-report-link="atencion"]'); await page.waitForSelector('.vc-report');
    const t = await text(); assert.match(t, /Teléfono/); assert.match(t, /Llamada del productor/);
    await page.screenshot({path: path.join(out, 'c07-informe-atencion.png'), fullPage: true});
  });
  await check('Informe individual de solicitud: conceptos, reservas SIAGRI, entrega parcial y documentos', async () => {
    await go('#/seguimiento/' + ids.req); await page.click('[data-report-link="solicitud"]'); await page.waitForSelector('.vc-report');
    const t = await text();
    for (const s of [/AMETRINA/, /62000014/, /Catálogo SIAGRI/, /manual/i, /Abono orgánico QA/, /RES-QA-001/, /Reserva SIAGRI QA/, /Factura en carpeta QA/, /Referencias documentales/i, /Entrega/]) assert.match(t, s);
    assert.match(t, /\b4\b/); assert.match(t, /\b10\b/);
    await page.emulateMedia({media: 'print'}); await page.pdf({path: path.join(out, 'c08-informe-solicitud.pdf'), format: 'A4', printBackground: true}); await page.emulateMedia({media: 'screen'});
    assert.equal(await page.locator('.vc-report-filters:visible').count(), 0);
    await page.screenshot({path: path.join(out, 'c08-informe-solicitud.png'), fullPage: true});
  });
  await check('Ficha de seguimiento técnico desde la ficha del seguimiento', async () => {
    await go('#/seguimiento/' + ids.rec); await page.click('[data-fsheet]');
    await page.waitForSelector('.vc-sheet img[alt="Ficha de seguimiento técnico"]');
    await page.waitForFunction(() => document.querySelector('.vc-sheet img')?.naturalWidth > 300);
    await page.screenshot({path: path.join(out, 'c09-ficha-seguimiento.png')});
  });
  await check('Cambiar el estado de un seguimiento sigue funcionando junto a la línea «Datos del registro»', async () => {
    await go('#/seguimiento/' + ids.req);
    const opts = await page.locator('select[data-state] option').allInnerTexts(), cur = await page.locator('select[data-state]').inputValue(), next = opts.find(o => o !== cur);
    await page.selectOption('select[data-state]', next); await page.fill('[data-note]', 'Cambio de estado (QA)'); await page.click('[data-apply]');
    await page.waitForFunction(([id, st]) => import(new URL('js/store.js', location.href).href).then(s => s.get('followups', id)).then(r => r.state === st), [ids.req, next]);
  });
  await check('Informes existentes siguen generándose (visita, hallazgo, período, técnico)', async () => {
    await open('visita/' + ids.visitId); assert.match(await text(), /CRONOLOGÍA/i);
    await open('hallazgo/' + ids.f1); assert.match(await text(), /Hallazgo registrado/);
    await open('periodo/2026-12-01_2026-12-31'); assert.match(await text(), /INDICADORES DEL PERÍODO/i);
    await open('tecnico/2026-12-01_2026-12-31'); assert.match(await text(), /GESTIÓN POR TÉCNICO/i);
  });
  await check('Sin errores de página', async () => { assert.deepEqual(errors, []); });
  fs.writeFileSync(path.join(out, 'qa-visitas-consolidacion.json'), JSON.stringify({results}, null, 2));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`${results.length - fails}/${results.length} PASS`);
  await browser.close(); process.exit(fails ? 1 : 0);
})();
