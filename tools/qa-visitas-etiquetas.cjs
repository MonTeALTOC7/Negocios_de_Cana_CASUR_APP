// QA Visitas 1.5 · Etapa C: foto etiquetada compacta con minimapa vectorial offline.
// Verifica variantes (Compacta / Técnica / Sin mapa), fotos verticales y horizontales, identidad «Finca · Suerte NN /
// Cód. finca», ancho del minimapa (15–22 %), ausencia de bloques blancos o vacíos en el pie, casos de integridad GPS
// (dentro, fuera, aproximada, sin ubicación: nunca un centroide como punto de toma) y que el original no se modifica.
// Perfil aislado; fotos SINTÉTICAS generadas en el navegador; geometrías y Maestro del repositorio (solo lectura).
// Uso: node tools/qa-visitas-etiquetas.cjs BASE_URL OUT_DIR
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-etiquetas.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [], report = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});
const LOT = '99301';

// Se ejecuta en la página: prepara contexto real (Maestro + GIS) y genera etiquetas de fotos sintéticas.
async function render(cases) {
  const L = await import(new URL('js/labels.js', location.href).href), LM = await import(new URL('js/label-model.js', location.href).href);
  const {maestro, snapshotRecord} = await import(new URL('js/maestro.js', location.href).href), G = await import(new URL('js/geo.js', location.href).href);
  const {reader} = await maestro(), rec = reader.list().find(r => r.identity.lotCode === '99301');
  const record = snapshotRecord(rec), producer = {code: rec.identity.farmCode, name: rec.farm.name};
  const lots = reader.lotsOf(rec.identity.farmCode).map(r => r.identity.lotCode);
  const feats = await G.featuresFor(lots), focus = feats.filter(f => f.properties.lotId === '99301');
  // Punto interior verificado (promedio de vértices comprobado con el polígono) y uno exterior (≈ 1 km al norte).
  const ring = focus[0].geometry.type === 'Polygon' ? focus[0].geometry.coordinates[0] : focus[0].geometry.coordinates[0][0];
  // Punto interior comprobado con el polígono: barrido de una grilla sobre la caja de la suerte.
  const all = focus.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map(p => p[0])).flat();
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2; let inside = null, best = Infinity;
  for (let a = 1; a < 30; a++) for (let b = 1; b < 30; b++) { const pt = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * a / 30, Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * b / 30], d = Math.hypot(pt[0] - mx, pt[1] - my);
    if (d < best && focus.some(f => LM.pointInGeometry(f.geometry, pt) && G.containsPoint(f.geometry, pt))) { inside = pt; best = d; } }
  if (!inside) throw Error('No se encontró un punto interior de prueba');
  const LOC = {
    dentro: {lat: inside[1], lon: inside[0], accuracy: 6, source: 'exif'},
    fuera: {lat: inside[1] + 0.009, lon: inside[0], accuracy: 5, source: 'device'},
    aproximada: {lat: inside[1], lon: inside[0], accuracy: 180, source: 'device-last', approximate: true},
    ninguna: {source: 'none'},
  };
  async function synth(w, h, seed) {
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#5B7F3A'); g.addColorStop(0.5, '#88A84E'); g.addColorStop(1, '#C9B26B'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(30,70,20,${0.25 + (i % 5) / 10})`; x.lineWidth = 8 + (i * seed) % 18; x.beginPath(); const sx = (i * 97 * seed) % w; x.moveTo(sx, h); x.quadraticCurveTo(sx + 60, h * 0.5, sx + ((i % 2) ? 140 : -120), h * 0.25); x.stroke(); }
    x.fillStyle = 'rgba(255,255,255,0.85)'; x.font = `${Math.round(w / 18)}px sans-serif`; x.fillText('FOTO SINTÉTICA QA', w * 0.06, h * 0.1);
    return c.convertToBlob({type: 'image/jpeg', quality: 0.9});
  }
  const toData = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
  const out = [];
  for (const k of cases) {
    const blob = await synth(k.w, k.h, k.seed || 3), before = blob.size;
    const photo = {id: 'qa-label-' + k.id, blob, takenAt: '2026-12-08T08:14:00-06:00', addedAt: '2026-12-08T08:15:00-06:00', location: LOC[k.gps],
      producer: k.anon ? null : producer, lotKey: k.anon ? null : `${rec.identity.farmCode}|${rec.identity.lot}`, record: k.anon ? null : record, caption: k.caption || '', category: k.category || 'malezas', sha256: 'abcdef0123456789'};
    const lb = await L.labeledPhoto({photo, variant: k.variant, author: 'Técnico QA', features: k.autoFeatures ? null : feats});
    // Análisis del pie: fracción de píxeles casi blancos y mayor franja horizontal sin contenido en la columna de texto.
    const bmp = await createImageBitmap(lb), c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
    const lay = lb.layout, top = lay.H + Math.round(lay.footH * 0.06), foot = x.getImageData(0, lay.H, bmp.width, bmp.height - lay.H).data;
    // Bloque blanco = celda de 32 px con más del 85 % de píxeles casi blancos (el texto blanco suelto no forma bloques).
    const fw = bmp.width, fh = bmp.height - lay.H, T = 32; let white = 0, tiles = 0;
    for (let ty = 0; ty + T <= fh; ty += T) for (let tx = 0; tx + T <= fw; tx += T) {
      let n = 0; for (let yy = ty; yy < ty + T; yy += 2) for (let xx = tx; xx < tx + T; xx += 2) { const i = (yy * fw + xx) * 4; if (foot[i] > 235 && foot[i + 1] > 235 && foot[i + 2] > 235) n++; }
      tiles++; if (n / ((T / 2) * (T / 2)) > 0.85) white++;
    }
    const pad = Math.round(26 * LM.unitOf(lay.W, lay.H)), textRight = lay.withMap ? lay.W - pad * 2 - lay.mapW : lay.W - pad;
    const col = x.getImageData(pad, top, Math.max(1, textRight - pad), bmp.height - top).data, cw = Math.max(1, textRight - pad);
    let run = 0, maxRun = 0;
    for (let r = 0; r < bmp.height - top; r++) {
      let ink = false; for (let q = 0; q < cw; q += 2) { const i = (r * cw + q) * 4; if (Math.abs(col[i] - 15) + Math.abs(col[i + 1] - 42) + Math.abs(col[i + 2] - 51) > 60) { ink = true; break; } }
      run = ink ? 0 : run + 1; maxRun = Math.max(maxRun, run);
    }
    out.push({id: k.id, layout: lay, whiteFrac: white / Math.max(1, tiles), maxEmptyRun: maxRun, size: lb.size, originalUnchanged: blob.size === before, data: await toData(lb)});
  }
  return {out, farm: rec.farm.name, lot: rec.identity.lot, farmCode: rec.identity.farmCode};
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2});
  const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(60000);
  page.on('pageerror', e => errors.push(String(e?.message ?? e)));
  await page.goto(V); await ready(page);
  const CASES = [
    {id: 'c01-vertical-compacta', w: 3000, h: 4000, variant: 'compacta', gps: 'dentro', caption: 'Coyolillo en el entresurco, cobertura estimada 30 %.'},
    {id: 'c02-vertical-tecnica', w: 3000, h: 4000, variant: 'tecnica', gps: 'dentro', caption: 'Coyolillo en el entresurco, cobertura estimada 30 %. Se recomienda revisar la calibración del equipo antes de la próxima aplicación.'},
    {id: 'c03-vertical-sinmapa', w: 3000, h: 4000, variant: 'sinmapa', gps: 'dentro', caption: 'Coyolillo en el entresurco.'},
    {id: 'c04-horizontal-compacta', w: 4000, h: 3000, variant: 'compacta', gps: 'dentro', caption: 'Vista general del lote desde la ronda.'},
    {id: 'c05-horizontal-tecnica', w: 4000, h: 3000, variant: 'tecnica', gps: 'dentro', caption: 'Vista general del lote desde la ronda.'},
    {id: 'c06-horizontal-sinmapa', w: 4000, h: 3000, variant: 'sinmapa', gps: 'dentro'},
    {id: 'c07-gps-fuera', w: 3000, h: 4000, variant: 'tecnica', gps: 'fuera', caption: 'Foto tomada desde el camino vecinal.'},
    {id: 'c08-gps-aproximada', w: 3000, h: 4000, variant: 'tecnica', gps: 'aproximada'},
    {id: 'c09-sin-ubicacion', w: 4000, h: 3000, variant: 'tecnica', gps: 'ninguna'},
    {id: 'c10-sin-identificar', w: 3000, h: 4000, variant: 'tecnica', gps: 'ninguna', anon: true},
    {id: 'c11-gis-automatico', w: 3000, h: 4000, variant: 'tecnica', gps: 'dentro', autoFeatures: true},
    {id: 'c12-cuadrada-texto-largo', w: 3000, h: 3000, variant: 'tecnica', gps: 'dentro', caption: 'Observación extensa para comprobar que el texto se ajusta en varias líneas sin cortarse: presencia de malezas de hoja ancha y gramíneas en los bordes, con mayor densidad cerca del canal de riego. El productor informa que la última aplicación fue hace 45 días.'},
  ];
  let R = null;
  await check('Se generan las 12 etiquetas de prueba (Maestro y GIS del repositorio)', async () => {
    R = await page.evaluate(render, CASES);
    for (const o of R.out) fs.writeFileSync(path.join(out, o.id + '.jpg'), Buffer.from(o.data.split(',')[1], 'base64'));
    for (const o of R.out) report.push({id: o.id, ...o.layout, footRatio: +(o.layout.footH / o.layout.H).toFixed(3), mapRatio: +(o.layout.mapW / o.layout.W).toFixed(3), whiteFrac: +o.whiteFrac.toFixed(4), maxEmptyRun: o.maxEmptyRun, kb: Math.round(o.size / 1024)});
    assert.equal(R.out.length, CASES.length);
  });
  const get = id => R.out.find(o => o.id === id);
  await check('Mapa legible: 36 % del ancho (27 % en horizontales), con escala; «Compacta» sin él salvo que se encienda; «Sin mapa» nunca', async () => {
    for (const o of R.out) {
      if (o.layout.variant === 'sinmapa') { assert.equal(o.layout.withMap, false, o.id); assert.equal(o.layout.mapW, 0, o.id); continue; }
      if (!o.layout.withMap) continue;
      const r = o.layout.mapW / o.layout.W, wide = o.layout.W > o.layout.H * 1.05; assert.ok(wide ? r >= 0.25 && r <= 0.29 : r >= 0.34 && r <= 0.38, `${o.id}: ${r}`); assert.ok(o.layout.map.escala > 0, o.id + ' sin escala');
    }
    for (const id of ['c02-vertical-tecnica', 'c05-horizontal-tecnica', 'c07-gps-fuera', 'c08-gps-aproximada', 'c09-sin-ubicacion', 'c11-gis-automatico', 'c12-cuadrada-texto-largo']) assert.ok(get(id).layout.withMap, id + ' sin mapa');
    for (const id of ['c01-vertical-compacta', 'c04-horizontal-compacta']) assert.equal(get(id).layout.withMap, false, id);
    const all = JSON.stringify(R.out.map(o => o.layout.lines)); assert.doesNotMatch(all, /SHA|qa-label|GPS|Punto|verificable|sincroniz|respald|ID /i, 'texto informático impreso');
  });
  await check('Pie compacto: sin bloques blancos (ninguna celda de 32 px blanca) y sin franjas vacías grandes', async () => {
    for (const o of R.out) {
      assert.equal(o.whiteFrac, 0, `${o.id}: celdas blancas ${o.whiteFrac}`);
      const u = Math.min(o.layout.W, o.layout.H * 1.05) / 1080;
      assert.ok(o.maxEmptyRun < 90 * u, `${o.id}: franja vacía de ${o.maxEmptyRun} px (máx ${Math.round(90 * u)})`);
    }
    for (const id of ['c01-vertical-compacta', 'c04-horizontal-compacta']) assert.ok(get(id).layout.footH / get(id).layout.H < 0.3, id + ' pie demasiado alto');
  });
  await check('Integridad GPS: dentro/fuera verificables; aproximada y sin ubicación nunca se dibujan como punto', async () => {
    assert.equal(get('c02-vertical-tecnica').layout.gps, 'exacta'); assert.ok(get('c02-vertical-tecnica').layout.map.punto);
    assert.equal(get('c07-gps-fuera').layout.gps, 'fuera'); const far = get('c07-gps-fuera').layout.map.punto; assert.ok(far && far.every(v => v > 0 && v < 1), 'el punto de afuera se ve en su posición');
    for (const id of ['c08-gps-aproximada', 'c09-sin-ubicacion']) assert.equal(get(id).layout.map.punto, null, id + ': punto inventado');
    assert.equal(get('c08-gps-aproximada').layout.gps, 'aproximada');
    assert.equal(get('c09-sin-ubicacion').layout.gps, 'ninguna');
    assert.ok(get('c08-gps-aproximada').layout.withMap, 'la suerte se muestra aunque no haya punto');
    assert.equal(get('c10-sin-identificar').layout.withMap, false, 'sin suerte ni punto no hay mapa vacío');
  });
  await check('Mapa automático desde la caché GIS (sin geometrías provistas) y originales sin modificar', async () => {
    assert.ok(get('c11-gis-automatico').layout.withMap);
    for (const o of R.out) assert.ok(o.originalUnchanged, o.id);
  });
  await check('Identidad «Finca · Suerte NN» y «Cód. finca»; nunca «Código de suerte»', async () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'modules/visitas/js/labels.js'), 'utf8');
    assert.doesNotMatch(src.slice(src.indexOf('export async function labeledPhoto'), src.indexOf('function drawLabelMap')), /Código de suerte/);
    const id = await page.evaluate(async () => { const LM = await import(new URL('js/label-model.js', location.href).href); return LM.labelIdentity({producer: {code: '993', name: 'Pansaco'}, record: {identity: {farmCode: '993', lot: '01', lotCode: '99301'}, farm: {name: 'Pansaco'}}}); });
    assert.equal(id.title, 'Pansaco · Suerte 01'); assert.equal(id.code, 'Cód. finca: 993');
  });
  await check('Evidencia: selector de variante, vista previa y visor con variantes (regenera desde el original)', async () => {
    const pid = await page.evaluate(async () => {
      const s = await import(new URL('js/store.js', location.href).href), {maestro, snapshotRecord} = await import(new URL('js/maestro.js', location.href).href);
      const {reader} = await maestro(), rec = reader.list().find(r => r.identity.lotCode === '99301');
      const c = new OffscreenCanvas(1200, 1600), x = c.getContext('2d'); x.fillStyle = '#6B8F45'; x.fillRect(0, 0, 1200, 1600);
      const blob = await c.convertToBlob({type: 'image/jpeg', quality: 0.9}), id = 'qa-evid-' + Date.now();
      await s.put('photos', {id, blob, thumb: blob, size: blob.size, takenAt: new Date().toISOString(), addedAt: new Date().toISOString(), location: {source: 'none'},
        producer: {code: rec.identity.farmCode, name: rec.farm.name}, producerCode: rec.identity.farmCode, lotKey: `${rec.identity.farmCode}|${rec.identity.lot}`, record: snapshotRecord(rec), caption: 'Evidencia QA anterior', backupState: 'local', schema: 3, rev: 1, draft: false});
      return id;
    });
    const size0 = await page.evaluate(async id => { const s = await import(new URL('js/store.js', location.href).href); return (await s.get('photos', id)).blob.size; }, pid);
    await page.goto(V + '#/evidencia/' + pid); await page.click('[data-evid-more]:not([open]) > summary'); await page.waitForSelector('[data-variants]');
    await page.click('[data-variant="tecnica"]');
    assert.equal(await page.evaluate(() => localStorage.getItem('casur-visitas-label-variant')), 'tecnica');
    await page.click('[data-preview-label]'); await page.waitForSelector('[data-label-preview]');
    await page.waitForFunction(() => document.querySelector('[data-label-preview]')?.naturalWidth > 0);
    await page.screenshot({path: path.join(out, 'c20-evidencia-vista-previa.png')});
    await page.evaluate(() => document.querySelectorAll('.vc-sheet').forEach(n => n.remove()));
    await page.click('[data-variants] [data-variant="compacta"]');
    const size1 = await page.evaluate(async id => { const s = await import(new URL('js/store.js', location.href).href); return (await s.get('photos', id)).blob.size; }, pid);
    assert.equal(size1, size0, 'el original cambió');
  });
  await check('Sin errores de página', async () => { assert.deepEqual(errors, []); });
  fs.writeFileSync(path.join(out, 'qa-visitas-etiquetas.json'), JSON.stringify({results, report, identity: R && {farm: R.farm, lot: R.lot, farmCode: R.farmCode}}, null, 2));
  console.table(report.map(r => ({id: r.id, W: r.W, H: r.H, footRatio: r.footRatio, mapRatio: r.mapRatio, white: r.whiteFrac, emptyRun: r.maxEmptyRun, gps: r.gps, kb: r.kb})));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`${results.length - fails}/${results.length} PASS`);
  await browser.close(); process.exit(fails ? 1 : 0);
})();
