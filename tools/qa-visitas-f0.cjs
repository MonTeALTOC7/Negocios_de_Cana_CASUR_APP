// QA visual Visitas 1.6.1 · F0-R1 — Protección y recuperación documental. Perfil aislado; datos SINTÉTICOS sobre fincas
// reales del Maestro (solo lectura); servidor de sincronización SIMULADO (page.route, https://visitas.test): no se
// contacta ningún servicio real. Verifica en la app completa: indicadores verificados en la tarjeta de documentos,
// cuarentena (sin «Es mío», sin contenido a la vista, «Recuperar» con evidencia), nombre de descarga de la copia JPEG de
// un PNG, pantalla Datos (cerrar sesión ≠ retirar datos), respaldo generado ≠ comprobado sin tocar las fotos, flujo de
// retirada (reautenticación + ZIP en el flujo + motivo de bloqueo), bloqueo de acceso local sin retirada, rechazo de
// otro usuario y una retirada AUTORIZADA completa (consentimiento explícito) seguida de restauración.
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

    await check(`${label} · Documentos: indicadores verificados; el histórico queda en cuarentena (no se muestra ni ofrece «Es mío»)`, async () => {
      await go('#/seguimiento/' + ids.req); await page.waitForSelector('[data-doc-state]');
      const chips = await page.locator('[data-doc-state] [data-doc-chip]').evaluateAll(n => n.map(x => x.dataset.docChip));
      assert.ok(chips.includes('local') && chips.includes('unverified') && chips.includes('sync'), chips.join(','));
      assert.match(await page.locator('[data-doc-chip="sync"]').innerText(), /Sincronización documental deshabilitada/);
      assert.equal(await page.locator('[data-doc-chip="zip"]').count(), 0, 'sin respaldo comprobado no se afirma «En respaldo ZIP»');
      const folderTags = await page.locator('[data-doc-original="sin-comprobar"] [data-tag]').allInnerTexts();
      assert.ok(folderTags.includes('Original en carpeta sin comprobar') && folderTags.includes('Solo ficha'), folderTags.join('|'));
      assert.equal(await page.locator('[data-doc-original="sin-comprobar"] [data-doc-open]').count(), 0, 'sin carpeta de este usuario no se ofrece «Abrir»');
      assert.equal(await page.locator('[data-doc-own]').count(), 0, '«Es mío» ya no existe');
      assert.doesNotMatch(await page.locator('body').innerText(), /Comprobante de entrega \(1\.5/, 'el contenido en cuarentena no se muestra');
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
    await check(`${label} · Datos: cerrar sesión ≠ retirar; cuarentena con «Recuperar» por evidencia; los documentos se comprueban en el flujo`, async () => {
      await go('#/datos'); await page.waitForSelector('[data-sync-card]');
      assert.equal(await page.locator('[data-sync-end]').count(), 1); assert.equal(await page.locator('[data-sync-remove]').count(), 1);
      assert.match(await page.locator('[data-removal="ok"]').innerText(), /se comprobarán contra los respaldos ZIP/);
      assert.match(await page.locator('[data-session-help]').innerText(), /siempre se puede/);
      assert.equal(await page.locator('[data-docn="review"]').innerText(), '1');
      assert.equal(await page.locator('[data-review-list] [data-doc-recover]').count(), 1, 'el registro vinculado está confirmado: recuperable');
      assert.doesNotMatch(await page.locator('[data-review-list]').innerText(), /1\.5, histórico/, 'la cuarentena no expone el título (solo tipo y fecha)');
      await page.locator('[data-quarantine]').scrollIntoViewIfNeeded(); await shot('03-datos-cuarentena');
    });
    let zipFile = null;
    await check(`${label} · Respaldo generado ≠ comprobado; comprobar no toca las fotos ni la cola`, async () => {
      const before = await page.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); return JSON.stringify({p: (await s.all('photos')).map(p => [p.id, p.rev]), o: (await s.all('outbox')).length}); });
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-backup="all"]')]);
      zipFile = path.join(out, `${label}-respaldo.zip`); await dl.saveAs(zipFile); await page.waitForTimeout(800);
      assert.match(await page.locator('[data-backup-state]').first().innerText(), /Generado, sin comprobar/);
      await page.setInputFiles('[data-verify]', zipFile); await page.waitForSelector('[data-verify-result]');
      assert.match(await page.locator('[data-backup-state]').first().innerText(), /Comprobado/);
      assert.match(await page.locator('[data-verify-result]').innerText(), /Comprobar no retira nada/);
      const after = await page.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); return JSON.stringify({p: (await s.all('photos')).map(p => [p.id, p.rev]), o: (await s.all('outbox')).length}); });
      assert.equal(after, before, 'P2-01: comprobar no cambia fotos ni cola');
      await page.locator('[data-backup-list]').scrollIntoViewIfNeeded(); await shot('04-respaldo-comprobado');
    });
    await check(`${label} · Retirar: exige reautenticación y ZIP en el flujo; se bloquea con motivo (original de carpeta sin comprobar)`, async () => {
      await page.click('[data-sync-remove]'); await page.waitForSelector('[data-removal-flow]');
      await page.fill('[data-removal-user]', 'a@qa'); await page.fill('[data-removal-pass]', 'x');
      await page.click('[data-removal-prepare]'); await page.waitForSelector('[data-removal-blocked]');
      assert.match(await page.locator('[data-removal-blocked]').innerText(), /sin respaldo ZIP comprobado idéntico/, 'sin elegir ZIP en el flujo no cuenta la comprobación anterior');
      await page.setInputFiles('[data-removal-files]', zipFile); await page.fill('[data-removal-pass]', 'x');
      await page.click('[data-removal-prepare]'); await page.waitForTimeout(600); await page.waitForSelector('[data-removal-blocked]');
      const txt = await page.locator('[data-removal-blocked]').innerText();
      assert.match(txt, /original de carpeta/); assert.doesNotMatch(txt, /sin respaldo ZIP comprobado idéntico/, 'con el ZIP elegido los documentos quedan cubiertos');
      assert.equal(await page.locator('[data-removal-go]').count(), 0, 'sin autorización no hay botón de borrado');
      await page.locator('[data-removal-blocked]').scrollIntoViewIfNeeded(); await page.screenshot({path: path.join(out, `${label}-05-retirada-bloqueada.png`)});
      await page.click('.vc-sheet__head [data-close]');
    });
    await check(`${label} · Cerrar sesión: siempre se puede, no borra, bloquea el acceso local y no ofrece retirar`, async () => {
      await page.click('[data-sync-end]'); await page.click('.vc-sheet [data-r="1"]');
      await page.waitForSelector('[data-sync-card][data-locked]'); await go('#/inicio'); await page.waitForSelector('[data-sync-card][data-locked]');
      assert.match(page.url(), /#\/datos/, 'con acceso bloqueado solo se ve Datos');
      assert.deepEqual(await page.locator('#nav a:visible').evaluateAll(n => n.map(a => a.dataset.r)), label === 'pc' ? ['datos'] : [], 'navegación reducida a Datos');
      assert.equal(await page.locator('[data-sync-remove]').count(), 0); assert.equal(await page.locator('[data-locked-removal]').count(), 1);
      const docs = await page.evaluate(async () => (await (await import(new URL('js/store.js', location.href).href)).all('documents')).length); assert.equal(docs, 4, 'nada se borró');
      await shot('06-acceso-bloqueado');
    });
    await check(`${label} · Otro usuario no puede entrar mientras queden datos`, async () => {
      await page.fill('[data-sync-endpoint]', 'https://visitas.test'); await page.fill('[data-sync-user]', 'b@qa'); await page.fill('[data-sync-pass]', 'x');
      await page.click('[data-sync-login]'); await page.waitForSelector('.vc-toast, [role="status"]'); await page.waitForTimeout(400);
      assert.match(await page.locator('body').innerText(), /conserva datos de Técnico QA A/);
      await shot('07-otro-usuario-rechazado');
    });
    if (zipFile) fs.rmSync(zipFile, {force: true});
    await ctx.close();
    // Retirada AUTORIZADA completa (perfil nuevo): exportar → retirar con ZIP en el flujo y consentimiento → restaurar.
    const ctx2 = await browser.newContext({viewport, deviceScaleFactor: 2, acceptDownloads: true}); await mockServer(ctx2);
    const p2 = await ctx2.newPage(); p2.setDefaultTimeout(60000); p2.on('pageerror', e => errors.push(String(e?.message ?? e)));
    await p2.goto(V); await ready(p2);
    await p2.evaluate(async () => { const imp = f => import(new URL('js/' + f, location.href).href); const s = await imp('store.js'), M = await imp('model.js'), D = await imp('documents.js'), SY = await imp('sync.js');
      await s.setSetting('author', 'Técnico QA'); await SY.login('https://visitas.test', 'a@qa', 'x'); const c7 = await M.contextFor('7', '7|01');
      const f = await M.createFollowup({kind: 'solicitud', context: c7, lotKeys: ['7|01'], text: 'Solicitud QA retirada', extra: {items: []}});
      await D.addDocument(new File(['%PDF-1.4\n% acta retirada QA\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'], 'acta.pdf', {type: 'application/pdf'}), {recordStore: 'followups', recordId: f.id, docTypeId: 'acta', title: 'Acta QA', mode: 'app', producer: c7.producer, author: 'Técnico QA'});
      const key = await SY.currentOwnerKey();
      const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
      for (const n of [1, 2]) { const copy = new Blob(['%PDF-1.4\n% hist ' + n + '\n%%EOF\n'], {type: 'application/pdf'}); await s.put('documents', {id: 'documento-hist-' + n, copySha256: await hex(copy), copySize: copy.size, schema: 2, ownerKey: null, ownerHint: key, review: true, provenance: 'historico-1.5', recordStore: 'followups', recordId: f.id, docType: 'entrega', title: 'Histórico ' + n, mode: 'app', producerCode: '7',
        createdAt: '2026-12-01T10:00:00.000Z', rev: 1, copy, copyType: 'application/pdf'}); }
      await s.put('documents', {id: 'documento-hist-sin', schema: 2, ownerKey: null, ownerHint: key, review: true, provenance: 'historico-1.5', recordStore: 'followups', recordId: 'registro-ausente', docType: 'acta', title: 'Histórico sin registro', mode: 'app', createdAt: '2026-11-20T10:00:00.000Z', rev: 1, copy: null});
      await SY.syncNow(); location.hash = '#/datos'; });
    await p2.waitForSelector('[data-sync-card]'); await p2.waitForTimeout(800);
    await check(`${label} · «Recuperar todos»: recupera los históricos con evidencia y conserva el que no la tiene`, async () => {
      await p2.waitForSelector('[data-doc-recover-all]'); assert.match(await p2.locator('[data-doc-recover-all]').innerText(), /Recuperar todos \(2\)/);
      await p2.locator('[data-quarantine]').scrollIntoViewIfNeeded(); await p2.screenshot({path: path.join(out, `${label}-11-recuperar-todos-antes.png`)});
      await p2.click('[data-doc-recover-all]'); await p2.waitForFunction(() => !document.querySelector('[data-doc-recover-all]'));
      await p2.waitForTimeout(500);
      assert.equal(await p2.locator('[data-docn="review"]').innerText(), '1', 'queda 1 en cuarentena');
      assert.match(await p2.locator('[data-review-list]').innerText(), /no está en este equipo/);
      await p2.locator('[data-quarantine]').scrollIntoViewIfNeeded(); await p2.screenshot({path: path.join(out, `${label}-12-recuperar-todos-despues.png`)});
      // El histórico sin evidencia no se retira: se conserva aislado.
      await p2.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); window.__docsBefore = (await s.all('documents')).length; });
    });
    await check(`${label} · Retirada autorizada: reautenticación + ZIP en el flujo + consentimiento → retira; después se restaura todo`, async () => {
      const [dl] = await Promise.all([p2.waitForEvent('download'), p2.click('[data-backup="all"]')]);
      const z = path.join(out, `${label}-respaldo-retirada.zip`); await dl.saveAs(z); await p2.waitForTimeout(600);
      await p2.click('[data-sync-remove]'); await p2.waitForSelector('[data-removal-flow]');
      await p2.setInputFiles('[data-removal-files]', z); await p2.fill('[data-removal-user]', 'a@qa'); await p2.fill('[data-removal-pass]', 'x');
      await p2.click('[data-removal-prepare]'); await p2.waitForSelector('[data-removal-ready]');
      assert.match(await p2.locator('[data-removal-ready]').innerText(), /5 minutos, un solo uso/);
      await p2.locator('[data-removal-ready]').scrollIntoViewIfNeeded(); await p2.screenshot({path: path.join(out, `${label}-08-retirada-autorizada.png`)});
      await p2.click('[data-removal-go]'); await p2.waitForTimeout(400);
      assert.equal(await p2.locator('[data-removal-ready]').count(), 1, 'sin consentimiento explícito no retira');
      await p2.check('[data-removal-consent]'); await p2.click('[data-removal-go]');
      await p2.waitForFunction(() => !document.querySelector('[data-removal-flow]')); await p2.waitForTimeout(800);
      const counts = await p2.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); return [(await s.all('followups')).length, (await s.all('documents')).length]; });
      assert.deepEqual(counts, [0, 1], 'se retiran los propios; el histórico en cuarentena se conserva');
      await p2.screenshot({path: path.join(out, `${label}-09-datos-retirados.png`), fullPage: true});
      // Restaurar después de volver a entrar.
      await p2.evaluate(() => document.querySelectorAll('[data-sync-card] details').forEach(d => { d.open = true; }));
      await p2.fill('[data-sync-endpoint]', 'https://visitas.test'); await p2.fill('[data-sync-user]', 'a@qa'); await p2.fill('[data-sync-pass]', 'x'); await p2.click('[data-sync-login]');
      await p2.waitForSelector('[data-restore]', {state: 'attached'}); await p2.waitForTimeout(600);
      await p2.setInputFiles('[data-restore]', z); await p2.waitForTimeout(500);
      const ok = p2.locator('.vc-sheet [data-r="1"]'); if (await ok.count()) await ok.click();
      await p2.waitForFunction(async () => { const s = await import(new URL('js/store.js', location.href).href); return (await s.all('documents')).length === 4; }, null, {timeout: 20000});
      await p2.waitForTimeout(800); await p2.screenshot({path: path.join(out, `${label}-10-restaurado.png`), fullPage: true});
      fs.rmSync(z, {force: true});
    });
    await ctx2.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(out, 'resultado.json'), JSON.stringify({results, errors}, null, 2));
  console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} PASS · errores JS: ${errors.length}`);
  if (results.some(r => r[0] !== 'PASS') || errors.length) process.exitCode = 1;
})();
