// CASUR · Prueba de navegador de una preview: SHA, generación de datos, fecha efectiva del aforo,
// fecha de los datos en Novedades («datos del DD-MMM-AAAA»), PWA controlada por el Service Worker y reapertura sin conexión.
//   node tools/preview/smoke-preview.cjs <URL app> <sha> <dataVersion> <aforoISO> <generadoISO>
const {chromium} = require('playwright');
const [base, sha, dataVersion, aforo, generated] = process.argv.slice(2);
const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const fmt = iso => `${iso.slice(8, 10)}-${MES[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}`;
(async () => {
  const b = await chromium.launch(); const results = [];
  for (const width of [390, 1536]) {
    const ctx = await b.newContext({viewport: {width, height: 900}, isMobile: width < 700, hasTouch: width < 700});
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const meta = await (await ctx.request.get(base + '__preview.json')).json();
    if (meta.head !== sha) throw Error('SHA distinto en __preview.json');
    await p.goto(base + '#/modulo/produccion', {waitUntil: 'domcontentloaded'});
    const ready = () => p.waitForFunction(() => { const w = document.querySelector('#mFrame')?.contentWindow; return w && w.CASUR_PRODUCTION_READY && w.CRONO_DATA?.meta?.dataVersion; }, null, {timeout: 300000});
    const info = () => p.frames().find(f => f.url().includes('/modules/produccion/')).evaluate(() => ({
      gen: CRONO_DATA.meta.dataVersion, aforo: CRONO_DATA.meta.tchEst2627EffectiveDate,
      news: /datos del (\S+)$/.exec(document.getElementById('productionDataProvenance')?.textContent || '')?.[1] || null}));
    await ready(); const online = await info();
    await p.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout: 120000});
    await p.waitForTimeout(3000); await ctx.setOffline(true); await p.reload({waitUntil: 'domcontentloaded'}); await ready();
    const offline = await info();
    for (const [k, v] of Object.entries({online, offline})) {
      if (v.gen !== dataVersion) throw Error(`${width}px ${k}: generación ${v.gen}`);
      if (v.aforo !== aforo) throw Error(`${width}px ${k}: aforo ${v.aforo}`);
      if (v.news !== fmt(generated)) throw Error(`${width}px ${k}: fecha de los datos en Novedades ${v.news}`);
    }
    if (errs.length) throw Error(`${width}px errores de página: ${errs.join(' | ')}`);
    results.push({width, online, offline}); await ctx.close();
  }
  // Aislamiento: el inicio de sesión de Visitas contra otro servidor se bloquea en el navegador, con conexión y sin ella
  // (la copia sin conexión conserva la política). Se prueban por separado las dos barreras: la política del navegador, con un
  // envío directo que no pasa por la app, y el inicio de sesión de la app (desde 1.12.0 lo rechaza antes de enviar). No se usa ninguna credencial real ni se contacta el servidor operativo.
  const iso = await b.newContext(), v = await iso.newPage(); let salio = 0; iso.on('response', r => { if (new URL(r.url()).origin !== new URL(base).origin) salio++; });
  for (const phase of ['online', 'service-worker']) {
    await v.goto(base + 'modules/visitas/', {waitUntil: 'load'});
    const r = await v.evaluate(async () => {
      const seen = []; document.addEventListener('securitypolicyviolation', e => seen.push(e.effectiveDirective));
      const raw = await fetch('https://servidor-no-permitido.example/directo', {method: 'POST', mode: 'no-cors', body: 'x'}).then(() => 'SALIO', () => 'bloqueado');
      const Y = await import(new URL('js/sync.js', location.href).href), code = await Y.login('https://servidor-no-permitido.example', 'vista-previa', 'sin-clave').then(() => 'ENTRO', e => e.message);
      await new Promise(ok => setTimeout(ok, 300)); return {seen, raw, code};
    });
    if (r.code === 'ENTRO' || r.raw !== 'bloqueado' || !r.seen.includes('connect-src') || salio) throw Error(`Preview sin aislamiento de red (${phase}): ${JSON.stringify(r)} respuestas externas=${salio}`);
    results.push({isolation: phase, blocked: true});
    if (phase === 'online') await v.waitForFunction(() => navigator.serviceWorker.controller, null, {timeout: 120000});
  }
  await b.close(); console.log('SMOKE_OK ' + JSON.stringify(results));
})().catch(e => { console.error(e); process.exit(1); });
