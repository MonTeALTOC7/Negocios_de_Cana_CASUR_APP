// QA Visitas 1.5 · Etapa E: reservas y entregas SIAGRI (registro manual, varias reservas y entregas parciales) y
// soportes documentales (copia optimizada 150–500 KB, PDF, retiro reversible, respaldo ZIP con documentos).
// Perfil aislado; datos e imágenes SINTÉTICOS. La carpeta local (File System Access) requiere un gesto del usuario
// y un selector del sistema: se verifica que el modo se ofrezca o se deshabilite según el navegador, no la escritura real.
// Uso: node tools/qa-visitas-documentos.cjs BASE_URL OUT_DIR
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-documentos.cjs BASE_URL OUT_DIR');
// 1.6.3: cuadro de saldos por concepto y unidad (Solicitado / Reservado / Entregado) en lugar de la tabla.
// 1.6.3: el formulario de adjuntar queda plegado bajo «Adjuntar documento».
const openDocForm = page => page.evaluate(() => { const d = document.querySelector('[data-docform]'); if (d && !d.open) d.querySelector('summary').click(); });
const supplyOf = page => page.locator('[data-supply-row]').first().locator('.vc-qty__grid:not(.vc-qty__grid--bal) dd').allTextContents();
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
let PAGE = null;
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2});
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(30000); PAGE = page;
  page.on('pageerror', e => errors.push(String(e?.message ?? e)));
  await page.goto(V); await ready(page);
  // Primera instalación del SW: espera a que controle la página (puede recargar una vez) antes de sembrar datos.
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, {timeout: 60000}).catch(() => {}); await page.waitForTimeout(2000); await page.goto(V); await ready(page);
  const fid = await page.evaluate(async () => {
    const s = await import(new URL('js/store.js', location.href).href), M = await import(new URL('js/model.js', location.href).href);
    await s.setSetting('author', 'Técnico QA');
    const context = await M.contextFor('993', null);
    const f = await M.createFollowup({kind: 'solicitud', context, text: 'Herbicida y abono para suertes 01–02 (QA)', extra: {category: 'herbicidas',
      items: [{type: 'herbicidas', code: '62000014', name: 'AMETRINA', unit: 'L', quantity: 10, source: 'catalogo'}, {type: 'fertilizantes', code: null, name: 'Abono orgánico QA', unit: 'qq', quantity: 20, source: 'manual'}]}});
    return f.id;
  });
  // Documento sintético grande (foto de un formulario a 4000×3000 con ruido, varios MB), generado con Python/PIL.
  const synth = path.join(out, 'documento-sintetico.png');
  require('child_process').execFileSync('python3', ['-c', `
import random
from PIL import Image, ImageDraw
im = Image.effect_noise((4000, 3000), 40).convert('RGB')
im = Image.blend(im, Image.new('RGB', (4000, 3000), (250, 248, 240)), 0.55)
d = ImageDraw.Draw(im)
for l in range(34): d.text((140, 200 + l * 80), 'COMPROBANTE DE RESERVA SIAGRI 45120 (QA SINTETICO) - AMETRINA 8 L - Abono 20 qq - firma ______', fill=(20, 20, 20))
im.save(${JSON.stringify(synth)})`]);
  const big = fs.readFileSync(synth);
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

  await check('Solicitud: sección de reservas SIAGRI con aviso de registro manual', async () => {
    await page.goto(V + '#/seguimiento/' + fid); await page.waitForSelector('[data-res-card]');
    assert.match(await page.locator('[data-res-card]').textContent(), /sin integración automática/);   // 1.6.3: ayuda plegable
    assert.match(await page.locator('[data-res-card]').innerText(), /Sin reservas registradas/);
  });
  await check('Reserva 45120 con cantidades parciales respecto de lo solicitado', async () => {
    await page.click('[data-res-add]'); await page.fill('[data-r-number]', '45120'); await page.fill('[data-r-q="0"]', '8'); await page.click('[data-r-save]');
    await page.waitForSelector('[data-res] [data-res-state]');
    assert.equal(await page.locator('[data-res-state]').innerText(), 'Reservada');
    assert.deepEqual(await supplyOf(page), ['10 L', '8 L', '0 L']);
  });
  await check('Número duplicado rechazado; segunda reserva aceptada (varias por solicitud)', async () => {
    await page.click('[data-res-add]'); await page.fill('[data-r-number]', '45120'); await page.click('[data-r-save]');
    await page.waitForSelector('.vc-toast:has-text("ya está registrada")');
    await page.evaluate(() => document.querySelectorAll('.vc-sheet').forEach(n => n.remove()));
    await page.click('[data-res-add]'); await page.fill('[data-r-number]', '45121'); await page.fill('[data-r-q="0"]', '2'); await page.fill('[data-r-q="1"]', '0'); await page.click('[data-r-save]');
    await page.waitForFunction(() => document.querySelectorAll('[data-res]').length === 2);
  });
  await check('Entregas parciales: estado calculado y tope en lo pendiente', async () => {
    await page.locator('[data-res]').first().locator('[data-del-add]').click();
    await page.fill('[data-d-q="0"]', '5'); await page.fill('[data-d-q="1"]', '0'); await page.click('[data-d-save]');
    await page.waitForFunction(() => document.querySelector('[data-res] [data-res-state]')?.textContent === 'Entregada parcialmente');
    await page.locator('[data-res]').first().locator('[data-del-add]').click();
    await page.fill('[data-d-q="0"]', '9'); await page.click('[data-d-save]');
    await page.waitForSelector('.vc-toast:has-text("pendientes")');
    await page.evaluate(() => document.querySelectorAll('.vc-sheet').forEach(n => n.remove()));
    await page.locator('[data-res]').first().locator('[data-del-add]').click(); await page.click('[data-d-save]');   // entrega el resto
    await page.waitForFunction(() => document.querySelector('[data-res] [data-res-state]')?.textContent === 'Entregada');
    assert.deepEqual(await supplyOf(page), ['10 L', '10 L', '8 L']);
    const st = await page.evaluate(async id => { const s = await import(new URL('js/store.js', location.href).href); const f = await s.get('followups', id); return [f.state, f.history.length]; }, fid);
    assert.equal(st[0], 'Solicitada', 'reservar o entregar no cambia el estado de la solicitud por sí solo'); assert.ok(st[1] >= 5);
    await page.screenshot({path: path.join(out, 'e01-reservas-entregas.png'), fullPage: true});
  });
  await check('Anular una reserva conserva el historial y deja de contarla', async () => {
    await page.locator('[data-res]').nth(1).locator('[data-res-annul]').click(); await page.fill('.vc-sheet [data-why]', 'Reserva duplicada en bodega (QA)'); await page.click('.vc-sheet [data-why-ok]');
    await page.waitForFunction(() => document.querySelectorAll('[data-res]')[1]?.querySelector('[data-res-state]')?.textContent === 'Anulada');
    assert.deepEqual(await supplyOf(page), ['10 L', '8 L', '8 L']);
  });
  await check('Documento (foto de varios MB): copia optimizada ≤ 500 KB, original intacto (SHA-256)', async () => {
    await openDocForm(page); await page.selectOption('[data-doc-type]', 'reserva'); await page.selectOption('[data-doc-res]', {index: 1});
    await page.setInputFiles('[data-doc-file]', {name: 'reserva-45120.png', mimeType: 'image/png', buffer: Buffer.from(big)});
    await page.waitForSelector('[data-doc]');
    const d = await page.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); const [x] = await s.all('documents'); return {copySize: x.copySize, originalSize: x.originalSize, mode: x.mode, type: x.copyType, res: x.reservationId, sha: x.originalSha256, w: x.copyWidth, h: x.copyHeight}; });
    assert.ok(d.originalSize > 1.5e6, 'el original sintético debe ser grande: ' + d.originalSize);
    assert.ok(d.copySize <= 500 * 1024, 'copia de ' + d.copySize); assert.ok(d.copySize >= 40 * 1024, 'copia legible: ' + d.copySize);
    assert.equal(d.type, 'image/jpeg'); assert.equal(d.mode, 'app'); assert.ok(d.res, 'vinculado a la reserva'); assert.ok(Math.max(d.w, d.h) <= 1800);
    const crypto = require('crypto'); assert.equal(d.sha, crypto.createHash('sha256').update(Buffer.from(big)).digest('hex'));
    await page.click('[data-doc-open]'); await page.waitForFunction(() => document.querySelector('[data-doc-preview]')?.naturalWidth > 0);
    await page.screenshot({path: path.join(out, 'e02-documento-abierto.png')});
    await page.evaluate(() => document.querySelectorAll('.vc-sheet').forEach(n => n.remove()));
  });
  await check('PDF liviano se guarda tal cual; retiro reversible', async () => {
    await openDocForm(page); await page.selectOption('[data-doc-type]', 'acta');
    await page.setInputFiles('[data-doc-file]', {name: 'acta.pdf', mimeType: 'application/pdf', buffer: pdf});
    await page.waitForFunction(() => document.querySelectorAll('[data-doc]').length === 2);
    await page.locator('[data-doc]').nth(1).locator('[data-doc-del]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-doc]').length === 1);
    const n = await page.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); return (await s.all('documents')).filter(d => d.removedAt).length; });
    assert.equal(n, 1, 'retirado lógicamente, no borrado');
    await page.screenshot({path: path.join(out, 'e03-soportes.png'), fullPage: true});
  });
  await check('Modos de carpeta local: ofrecidos solo si el navegador los admite', async () => {
    const sup = await page.evaluate(() => typeof window.showDirectoryPicker === 'function');
    const disabled = await page.locator('[data-doc-mode="hibrido"]').isDisabled();
    assert.equal(disabled, !sup);
  });
  await check('Respaldo ZIP incluye metadatos y copias de los documentos', async () => {
    const names = await page.evaluate(async () => {
      const B = await import(new URL('js/backup.js', location.href).href), Z = await import(new URL('js/zip.js', location.href).href);
      const b = await B.buildBackup({scope: 'all'}); const e = await Z.readStoredZip(new File([b.parts[0].blob], 'r.zip')); return e.map(x => x.name);
    });
    assert.ok(names.includes('datos/documentos.json')); assert.ok(names.some(n => /^documentos\/.+\.jpg$/.test(n))); assert.ok(names.some(n => /^documentos\/.+\.pdf$/.test(n)));
  });
  await check('Sin errores de página', async () => { assert.deepEqual(errors, []); });
  fs.writeFileSync(path.join(out, 'qa-visitas-documentos.json'), JSON.stringify({results}, null, 2));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`${results.length - fails}/${results.length} PASS`);
  await browser.close(); process.exit(fails ? 1 : 0);
})();
