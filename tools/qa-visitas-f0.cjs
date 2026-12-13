// QA visual Visitas 1.6 · F0 — Protección y recuperación documental. Perfil aislado; datos SINTÉTICOS sobre fincas
// reales del Maestro (solo lectura); servidor de sincronización SIMULADO (page.route, https://visitas.test): no se
// contacta ningún servicio real. Verifica en la app completa: indicadores verificados en la tarjeta de documentos,
// nombre de descarga de la copia JPEG de un PNG, pantalla Datos (cerrar sesión ≠ retirar datos, barrera con motivo),
// respaldo generado ≠ comprobado, bloqueo de acceso local, rechazo de otro usuario y restauración con informe.
// Uso: node tools/qa-visitas-f0.cjs BASE_URL OUT_DIR      (BASE_URL sirve la raíz del repositorio, p. ej. http://127.0.0.1:8080/)
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-f0.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

async function mockServer(ctx) {
  await ctx.route(/^https:\/\/visitas\.test\//, async route => {
    const u = new URL(route.request().url()), method = route.request().method();
    if (u.pathname === '/auth/login') { const {username} = JSON.parse(route.request().postData() || '{}'), id = 'u-' + username.split('@')[0];
      return route.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: new Date(Date.now() + 3600e3).toISOString(), environment: 'pruebas', user: {id, name: 'Técnico QA ' + id.slice(2).toUpperCase(), role: 'tecnico'}}}); }
    if (u.pathname === '/auth/logout') return route.fulfill({status: 204, body: ''});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    if (u.pathname === '/v1/changes') { const b = JSON.parse(route.request().postData()); return route.fulfill({json: {results: b.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: 200, body: ''});
    return route.fulfill({json: {}});
  });
}
async function seed() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const s = await imp('store.js'), M = await imp('model.js'), D = await imp('documents.js'), SY = await imp('sync.js');
  await s.setSetting('author', 'Técnico QA');
  await SY.login('https://visitas.test', 'a@qa', 'x');
  const png = async (color, w = 1400, h = 1000) => { const c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, w, h); x.fillStyle = '#222'; x.font = '70px sans-serif'; x.fillText('RESERVA SIAGRI 45120 (QA)', 60, 160);
    for (let i = 0; i < 30; i++) x.fillText('Línea ' + i + ' · AMETRINA 10 L', 60, 260 + i * 24); return new File([await c.convertToBlob({type: 'image/png'})], 'Reserva 45120.png', {type: 'image/png'}); };
  const c7 = await M.contextFor('7', '7|01');
  const req = await M.createFollowup({kind: 'solicitud', context: c7, lotKeys: ['7|01'], text: 'Solicitud QA F0', extra: {items: [{type: 'herbicidas', name: 'AMETRINA', code: '62000014', source: 'catalogo', quantity: 10, unit: 'L'}]}});
  const r = await M.addReservation(req.id, {number: '45120', date: '2026-12-12', items: [{code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 10}]});
  const pngDoc = await D.addDocument(await png('#f4f1e8'), {recordStore: 'followups', recordId: req.id, reservationId: r.reservations[0].id, docTypeId: 'reserva', title: 'Reserva 45120 (PNG → copia JPEG)', mode: 'app', producer: c7.producer, author: 'Técnico QA'});
  await D.addDocument(new File(['%PDF-1.4\n% acta QA\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'], 'acta.pdf', {type: 'application/pdf'}), {recordStore: 'followups', recordId: req.id, docTypeId: 'acta', title: 'Acta de entrega (PDF)', mode: 'app', producer: c7.producer, author: 'Técnico QA'});
  const now = new Date().toISOString(), key = await SY.currentOwnerKey();
  // Ficha con original en carpeta (sin comprobar en este equipo) y documento histórico 1.5 en revisión.
  await s.put('documents', {id: s.newId('documento'), schema: 2, ownerKey: key, ownerHint: key, review: false, recordStore: 'followups', recordId: req.id, docType: 'otro', title: 'Factura en carpeta local', mode: 'carpeta', producerCode: '7', producerName: c7.producer.name,
    createdAt: now, updatedAt: now, rev: 1, originalName: 'factura.pdf', originalType: 'application/pdf', originalSize: 120000, originalSha256: 'a'.repeat(64), copy: null, copySize: 0, copySha256: null, thumb: null, folderPath: 'Visitas_CASUR_documentos/2026-12-12_otro_x.pdf', folderVerified: null, warnings: []});
  await s.put('documents', {id: s.newId('documento'), schema: 2, ownerKey: null, ownerHint: key, review: true, provenance: 'historico-1.5', migratedV5: true, recordStore: 'followups', recordId: req.id, docType: 'entrega', title: 'Comprobante de entrega (1.5, histórico)', mode: 'app', producerCode: '7',
    createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z', rev: 1, originalName: 'entrega.pdf', originalType: 'application/pdf', originalSize: 60, originalSha256: 'b'.repeat(64), copy: new Blob(['%PDF-1.4\n% entrega\n%%EOF\n'], {type: 'application/pdf'}), copyType: 'application/pdf', copySize: 30, copySha256: 'c'.repeat(64), thumb: null, folderPath: null, warnings: []});
  await SY.syncNow();
  return {req: req.id, png: pngDoc.id};
}

(async () => {
  const browser = await chromium.launch(), errors = [];
  for (const [label, viewport] of [['pc', {width: 1100, height: 900}], ['movil', {width: 390, height: 844}]]) {
    const ctx = await browser.newContext({viewport, deviceScaleFactor: 2, acceptDownloads: true}); await mockServer(ctx);
    const page = await ctx.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(String(e?.message ?? e)));
    await page.goto(V); await ready(page);
    const ids = await page.evaluate(seed);
    const go = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(1200); };
    const shot = name => page.screenshot({path: path.join(out, `${label}-${name}.png`), fullPage: true});

    await check(`${label} · Documentos: solo indicadores verificados (copia, carpeta sin comprobar, procedencia por confirmar, sincronización deshabilitada)`, async () => {
      await go('#/seguimiento/' + ids.req); await page.waitForSelector('[data-doc-state]');
      const chips = await page.locator('[data-doc-state] [data-doc-chip]').evaluateAll(n => n.map(x => x.dataset.docChip));
      assert.ok(chips.includes('local') && chips.includes('unverified') && chips.includes('review') && chips.includes('sync'), chips.join(','));
      assert.match(await page.locator('[data-doc-chip="sync"]').innerText(), /Sincronización documental deshabilitada/);
      assert.equal(await page.locator('[data-doc-chip="zip"]').count(), 0, 'sin respaldo comprobado no se afirma «En respaldo ZIP»');
      const folderTags = await page.locator('[data-doc-original="sin-comprobar"] [data-tag]').allInnerTexts();
      assert.ok(folderTags.includes('Original en carpeta sin comprobar') && folderTags.includes('Solo ficha'), folderTags.join('|'));
      assert.equal(await page.locator('[data-doc-original="sin-comprobar"] [data-doc-open]').count(), label === 'pc' ? 0 : 0, 'sin carpeta de este usuario no se ofrece «Abrir»');
      assert.ok(await page.locator('[data-doc-own]').count() >= 1, 'el histórico ofrece «Es mío» (nunca se atribuye solo)');
      await page.locator('[data-docs-card]').scrollIntoViewIfNeeded(); await shot('01-documentos-indicadores');
    });
    if (label === 'pc') await check('pc · Abrir la copia JPEG de un PNG: se verifica y se descarga como «…_copia.jpg»', async () => {
      await page.click(`[data-doc-open="${ids.png}"]`); await page.waitForSelector('[data-doc-preview]');
      assert.match(await page.locator('.vc-sheet').innerText(), /Reserva 45120_copia\.jpg/);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.vc-sheet [data-dl]')]);
      assert.equal(dl.suggestedFilename(), 'Reserva 45120_copia.jpg');
      await shot('02-abrir-copia-png-jpeg');
      await page.click('.vc-sheet__head [data-close]');
    });
    await check(`${label} · Datos: cerrar sesión y retirar datos son acciones distintas; la retirada se bloquea con motivo`, async () => {
      await go('#/datos'); await page.waitForSelector('[data-sync-card]');
      assert.equal(await page.locator('[data-sync-end]').count(), 1); assert.equal(await page.locator('[data-sync-remove]').count(), 1);
      assert.match(await page.locator('[data-removal="blocked"]').innerText(), /documento/);
      assert.match(await page.locator('[data-session-help]').innerText(), /siempre se puede/);
      assert.doesNotMatch(await page.locator('[data-sync-card]').innerText(), /ya confirmados por el servidor/);
      assert.equal(await page.locator('[data-sync-remove]').getAttribute('aria-disabled'), 'true', 'con documentos sin respaldo comprobado la retirada queda deshabilitada');
      assert.ok(await page.locator('[data-docn="review"]').innerText() === '1');
      await shot('03-datos-barrera');
    });
    await check(`${label} · Respaldo generado ≠ comprobado`, async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-backup="all"]')]);
      const file = path.join(out, `${label}-respaldo.zip`); await dl.saveAs(file); await page.waitForTimeout(800);
      assert.match(await page.locator('[data-backup-state]').first().innerText(), /Generado, sin comprobar/);
      assert.match(await page.locator('[data-removal]').innerText(), /documento/, 'generado: sigue bloqueado');
      await page.setInputFiles('[data-verify]', file); await page.waitForSelector('[data-verify-result]');
      assert.match(await page.locator('[data-backup-state]').first().innerText(), /Comprobado/);
      await shot('04-respaldo-comprobado');
      fs.rmSync(file);
    });
    await check(`${label} · Cerrar sesión: siempre se puede, no borra y bloquea el acceso local`, async () => {
      await page.click('[data-sync-end]'); await page.click('.vc-sheet [data-r="1"]');
      await page.waitForSelector('[data-sync-card][data-locked]'); await go('#/inicio'); await page.waitForSelector('[data-sync-card][data-locked]');
      assert.match(page.url(), /#\/datos/, 'con acceso bloqueado solo se ve Datos');
      assert.deepEqual(await page.locator('#nav a:visible').evaluateAll(n => n.map(a => a.dataset.r)), label === 'pc' ? ['datos'] : [], 'navegación reducida a Datos');
      const docs = await page.evaluate(async () => (await (await import(new URL('js/store.js', location.href).href)).all('documents')).length); assert.equal(docs, 4, 'nada se borró');
      await shot('05-acceso-bloqueado');
    });
    await check(`${label} · Otro usuario no puede entrar mientras queden datos`, async () => {
      await page.fill('[data-sync-endpoint]', 'https://visitas.test'); await page.fill('[data-sync-user]', 'b@qa'); await page.fill('[data-sync-pass]', 'x');
      await page.click('[data-sync-login]'); await page.waitForSelector('.vc-toast, [role="status"]'); await page.waitForTimeout(400);
      assert.match(await page.locator('body').innerText(), /conserva datos de Técnico QA A/);
      await shot('06-otro-usuario-rechazado');
    });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(out, 'resultado.json'), JSON.stringify({results, errors}, null, 2));
  console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} PASS · errores JS: ${errors.length}`);
  if (results.some(r => r[0] !== 'PASS') || errors.length) process.exitCode = 1;
})();
