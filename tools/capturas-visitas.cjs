// Capturas de las pantallas de Visitas en tamaños de teléfono, con datos FICTICIOS (tools/visitas-demo.cjs). Navegador emulado, no un Android físico.
// Uso: node tools/capturas-visitas.cjs SALIDA [CARPETA_DE_LA_APP] [claro|oscuro] [ANCHOxALTO]
const {chromium} = require('playwright'), fs = require('fs'), path = require('path'), D = require('./visitas-demo.cjs');
const [out, root = path.resolve(__dirname, '..'), tema = 'claro', tam = '360x800'] = process.argv.slice(2); if (!out) throw Error('Uso: node tools/capturas-visitas.cjs SALIDA [CARPETA] [claro|oscuro] [ANCHOxALTO]');
fs.mkdirSync(out, {recursive: true}); const [width, height] = tam.split('x').map(Number);
(async () => {
  const srv = await D.serve(path.resolve(root), {f4: true}), b = await chromium.launch();
  const c = await b.newContext({viewport: {width, height}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', colorScheme: tema === 'oscuro' ? 'dark' : 'light'}), p = await c.newPage(); p.setDefaultTimeout(20000);
  p.on('pageerror', e => console.log('ERROR ' + e.message));
  const shot = async (n, full = false) => { await p.waitForTimeout(350); await p.screenshot({path: path.join(out, n + '.jpg'), type: 'jpeg', quality: 72, fullPage: full}); console.log(n); };
  const go = async h => { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(900); };
  const soft = async (n, fn) => { try { await fn(); } catch (e) { console.log(`SIN CAPTURA ${n}: ${e.message.split('\n')[0]}`); } };
  try {
    await p.goto(srv.url); await D.ready(p); const ids = await D.seed(p);
    if (tema === 'oscuro') await p.evaluate(() => { try { localStorage.setItem('casur-visitas-tema', 'oscuro'); } catch { /* sin almacenamiento */ } });
    await p.reload(); await D.ready(p);
    for (const [n, h, full] of [['01-inicio', '#/inicio', 1], ['02-productores', '#/productores?f=atendidos'], ['03-expediente', '#/productor/993', 1], ['04-registrar', '#/registrar'], ['05-visita', '#/visita/' + ids.visit, 1], ['06-evidencia', '#/evidencia/' + ids.vertical, 1], ['07-evidencias', '#/evidencias'], ['08-gestion', '#/gestion'], ['09-por-ordenar', '#/evidencia/' + ids.ordenar, 1]])
      await soft(n, async () => { await go(h); await shot(n, !!full); });
    for (const [n, id] of [['vertical', ids.vertical], ['horizontal', ids.fuera]]) await soft('visor ' + n, async () => {
      await go('#/evidencia/' + id); await p.click('[data-open]'); await p.waitForSelector('.vc-lightbox img'); await shot('10-visor-original-' + n);
      await p.click('.vc-lightbox [data-mode="etiquetada"]'); await p.waitForSelector('.vc-lightbox [data-variant], .vc-lightbox [data-a="variants"]'); await p.waitForTimeout(1200); await shot('11-visor-etiquetada-' + n); await p.click('.vc-lightbox [data-a="close"]');
    });
    await soft('etiquetar', async () => { await go('#/evidencia/' + ids.vertical); await p.click('[data-preview-label]'); await p.waitForSelector('[data-label-preview][src]'); await p.waitForTimeout(1500); await shot('12-etiquetar'); await p.locator('[data-lab-opts]').evaluate(e => e.scrollIntoView()); await shot('13-etiquetar-opciones'); await p.reload(); await D.ready(p); });
    // Etiquetas generadas (no dependen del tema)
    if (tema === 'claro') for (const v of ['productor', 'tecnica', 'interna', 'compacta', 'sinmapa']) for (const k of ['vertical', 'fuera', 'cuadrada', 'reunion', 'rapida']) await soft(`etiqueta ${v} ${k}`, async () => {
      const u = await D.run(p, async (imp, [id, v]) => { const L = await imp('label-source.js'), s = await imp('store.js'), b = await L.labelFor(await s.get('photos', id), {variant: v}); const i = await createImageBitmap(b), c = document.createElement('canvas'), q = Math.min(1, 900 / Math.max(i.width, i.height)); c.width = i.width * q; c.height = i.height * q; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .82); }, [ids[k], v]);
      fs.writeFileSync(path.join(out, `etiqueta-${v}-${k}.jpg`), Buffer.from(u.split(',')[1], 'base64')); });
  } finally { await b.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });
