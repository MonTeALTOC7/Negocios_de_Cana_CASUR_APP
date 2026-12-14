// QA Visitas 1.6.5 — edición entre pestañas en Datos (PC 1536 y móvil 390). Perfil aislado; datos SINTÉTICOS sobre
// fincas reales del Maestro (solo lectura); servidor de sincronización SIMULADO (https://visitas.test): no se contacta
// ningún servicio real. Dos pestañas del mismo perfil (A y B), ambas en #/datos:
//  1. A escribe «Nombre del técnico» SIN guardar (cursor a mitad del texto); B crea una recomendación → en A el texto,
//     el foco y el cursor siguen; el campo es el mismo elemento (no se reconstruyó); los indicadores se actualizan.
//  2. Igual, pero B adjunta una fotografía (por la ficha del hallazgo, como el técnico).
//  3. Igual, sin conexión (B crea una recomendación) y al reconectar (sincronización de ambas pestañas).
//  4. A guarda el campo → persiste tras recargar.
//  5. Un cambio real de sesión/bloqueo sigue reconstruyendo (o bloqueando) la pantalla como antes.
// Uso: node tools/qa-visitas-165.cjs BASE_URL OUT_DIR      (BASE_URL sirve la raíz del repositorio)
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-165.cjs BASE_URL OUT_DIR');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 4).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 4).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

async function mockServer(ctx, mock) {
  await ctx.route(/^https:\/\/visitas\.test\//, async route => {
    const u = new URL(route.request().url()), method = route.request().method();
    mock.requests++;
    if (u.pathname === '/auth/login') return route.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u-carlos', name: 'Carlos', role: 'tecnico'}}});
    if (u.pathname === '/auth/logout') return route.fulfill({status: 204, body: ''});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    if (u.pathname === '/v1/changes') { const b = JSON.parse(route.request().postData()); return route.fulfill({json: {results: b.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: 200, body: ''});
    if (u.pathname.startsWith('/v1/blobs/')) return route.fulfill({json: {ok: true}});
    return route.fulfill({json: {}});
  });
}

(async () => {
  const browser = await chromium.launch(), errors = [];
  const jpg = Buffer.from(await (await browser.newPage()).evaluate(async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#3E7B4F'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.font = '28px sans-serif'; g.fillText('QA 1.6.5 · ' + Math.random(), 30, 240); return [...new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer())]; }));
  for (const [label, viewport] of [['pc', {width: 1536, height: 900}], ['movil', {width: 390, height: 844}]]) {
    const mock = {requests: 0};
    const ctx = await browser.newContext({viewport, deviceScaleFactor: 2}); await mockServer(ctx, mock);
    const A = await ctx.newPage(), B = await ctx.newPage();
    for (const p of [A, B]) { p.setDefaultTimeout(60000); p.on('pageerror', e => errors.push(String(e?.message ?? e))); }
    await A.goto(V); await ready(A);
    const seed = await A.evaluate(async () => {
      const imp = f => import(new URL('js/' + f, location.href).href), s = await imp('store.js'), M = await imp('model.js'), SY = await imp('sync.js');
      await s.setSetting('author', 'Carlos');
      await SY.login('https://visitas.test', 'carlos@qa', 'x'); await SY.syncNow();
      const finding = await M.createFinding({context: await M.contextFor('993', '993|21'), categoryId: 'plagas', observation: 'QA 1.6.5'});
      await SY.syncNow();
      return {findingId: finding.id};
    });
    await A.goto(V + '#/datos'); await ready(A);
    await B.goto(V + '#/datos'); await ready(B);
    const shot = (p, name) => p.screenshot({path: path.join(out, `${label}-${name}.png`), fullPage: true});

    let typed = 0;
    /** A escribe sin guardar y deja el cursor a mitad del texto; marca el elemento para saber si se reconstruyó. */
    const typeInA = async () => {
      const text = `Carlos Téllez (sin guardar ${++typed})`;
      await A.bringToFront();
      await A.locator('[data-author]').fill(text);
      await A.evaluate(() => { const i = document.querySelector('[data-author]'); i.focus(); i.setSelectionRange(6, 6); window.__qaAuthorEl = i;
        window.__qaMsgs = []; window.__qaBc ??= new BroadcastChannel('casur-visitas'); window.__qaBc.onmessage = e => window.__qaMsgs.push(JSON.stringify(e.data)); });
      return text;
    };
    const stateOfA = () => A.evaluate(() => { const i = document.querySelector('[data-author]');
      return {value: i?.value, sameEl: i === window.__qaAuthorEl, focused: document.activeElement === i, caret: [i?.selectionStart, i?.selectionEnd],
        records: document.querySelector('[data-sync-n="records"]')?.textContent, photos: document.querySelector('[data-sync-n="photos"]')?.textContent,
        line: document.querySelector('[data-storage-line]')?.textContent, last: document.querySelector('[data-sync-last]')?.textContent,
        chip: document.querySelector('[data-sync-state]')?.textContent, msgs: window.__qaMsgs}; });
    const assertKept = (s, text) => {
      assert.equal(s.value, text, 'el texto escrito sin guardar se perdió · mensajes recibidos: ' + (s.msgs || []).join(' ; ').slice(0, 900));
      assert.ok(s.sameEl, 'la pantalla Datos se reconstruyó (el campo es otro elemento)');
      assert.ok(s.focused, 'el campo perdió el foco');
      assert.deepEqual(s.caret, [6, 6], 'el cursor cambió de posición');
    };
    const newRecommendationInB = () => B.evaluate(async () => {
      const imp = f => import(new URL('js/' + f, location.href).href), M = await imp('model.js');
      return (await M.createFollowup({kind: 'recomendacion', context: await M.contextFor('993', '993|21'), lotKeys: ['993|21'], text: 'Recomendación QA 1.6.5 · ' + Date.now()})).id;
    });
    const waitA = (fn, arg, what) => A.waitForFunction(fn, arg, {timeout: 15000}).catch(() => { throw Error('A no se actualizó: ' + what); });

    await check(`${label} · Recomendación creada en otra pestaña: el texto, el foco y el cursor siguen; los indicadores se actualizan`, async () => {
      const text = await typeInA(), before = await stateOfA();
      await newRecommendationInB();
      // Sincronización en B: A debe pasar de «Registros pendientes 1» a 0 y mostrar la última sincronización nueva.
      await waitA(prev => document.querySelector('[data-sync-n="records"]')?.textContent !== prev, before.records, 'registros pendientes (alta)').catch(() => {});
      await B.evaluate(async () => (await import(new URL('js/sync.js', location.href).href)).syncNow());
      await waitA(() => document.querySelector('[data-sync-n="records"]')?.textContent === '0' && document.querySelector('[data-sync-state]')?.dataset.state === 'sincronizado', null, 'sincronización de la otra pestaña');
      await A.waitForTimeout(600);
      const after = await stateOfA(); assertKept(after, text);
      assert.equal(after.records, '0', 'los registros pendientes no reflejan la sincronización de la otra pestaña');
      await shot(A, '01-recomendacion-texto-conservado');
    });
    await check(`${label} · Fotografía adjuntada en otra pestaña: el texto, el foco y el cursor siguen; fotos y almacenamiento se actualizan`, async () => {
      const text = await typeInA(), before = await stateOfA();
      await B.bringToFront(); await B.goto(V + '#/hallazgo/' + seed.findingId); await ready(B);
      await B.setInputFiles('[data-gal] [data-gallery]', {name: 'qa-165.jpg', mimeType: 'image/jpeg', buffer: jpg});
      await B.waitForFunction(id => import(new URL('js/store.js', location.href).href).then(s => s.byIndex('photos', 'findingId', id)).then(l => l.length > 0), seed.findingId);
      await waitA(prev => document.querySelector('[data-storage-line]')?.textContent !== prev, before.line, 'línea de almacenamiento (fotos)');
      await A.waitForTimeout(600);
      const after = await stateOfA(); assertKept(after, text);
      assert.match(after.line, /1 foto/, 'el conteo de fotos no se actualizó: ' + after.line);
      await shot(A, '02-foto-texto-conservado');
      await B.goto(V + '#/datos'); await ready(B);
    });
    await check(`${label} · Sin conexión y al reconectar: el texto, el foco y el cursor siguen; pendientes y sincronización se actualizan`, async () => {
      await A.evaluate(async () => (await import(new URL('js/sync.js', location.href).href)).syncNow());
      const text = await typeInA(); await A.waitForTimeout(500);
      const before = await stateOfA();
      await ctx.setOffline(true);
      await waitA(() => /sin conexión/.test(document.querySelector('[data-sync-last]')?.textContent || ''), null, 'indicador sin conexión');
      await A.waitForTimeout(500); const reqs = mock.requests;   // solicitudes ya en curso al cortar la red no cuentan
      await newRecommendationInB();
      await waitA(prev => document.querySelector('[data-sync-n="records"]')?.textContent !== prev, before.records, 'registros pendientes sin conexión');
      await A.waitForTimeout(600);
      let s = await stateOfA(); assertKept(s, text);
      assert.ok(Number(s.records) >= 1, 'sin conexión, la recomendación de la otra pestaña no figura como pendiente');
      assert.equal(mock.requests, reqs, 'hubo solicitudes al servidor sin conexión');
      await shot(A, '03-sin-conexion-texto-conservado');
      await ctx.setOffline(false);
      await waitA(() => document.querySelector('[data-sync-n="records"]')?.textContent === '0' && !/sin conexión/.test(document.querySelector('[data-sync-last]')?.textContent || ''), null, 'sincronización al reconectar');
      await A.waitForTimeout(800);
      s = await stateOfA(); assertKept(s, text);
      await shot(A, '04-reconectado-texto-conservado');
    });
    await check(`${label} · Guardar el campo editado: persiste tras recargar`, async () => {
      const text = await typeInA();
      await A.locator('[data-save-cfg]').click();
      await A.waitForFunction(t => import(new URL('js/store.js', location.href).href).then(s => s.getSetting('author', '')).then(v => v === t), text);
      await A.reload(); await ready(A); await A.waitForSelector('[data-author]');
      assert.equal(await A.locator('[data-author]').inputValue(), text);
      await shot(A, '05-guardado-persistente');
    });
    await check(`${label} · Sesión vencida en otra pestaña: Datos sí se reconstruye (comportamiento previo)`, async () => {
      await A.evaluate(() => { window.__qaAuthorEl = document.querySelector('[data-author]'); document.querySelector('[data-author]').value = 'temporal'; });
      // Cambio de sesión REAL hecho en B (la sesión pasa a vencida, como cuando el servidor rechaza el token).
      await B.evaluate(async () => { const s = await import(new URL('js/store.js', location.href).href); await s.updateSession(cur => ({...cur, sessionExpired: true})); });
      await A.waitForFunction(() => document.querySelector('[data-author]') && document.querySelector('[data-author]') !== window.__qaAuthorEl, null, {timeout: 15000});
      assert.match(await A.locator('[data-sync-card]').innerText(), /venci/i, 'Datos no muestra la sesión vencida');
      await shot(A, '06-sesion-vencida-reconstruye');
      assert.equal(await A.locator('[data-author]').inputValue(), (await A.evaluate(() => import(new URL('js/store.js', location.href).href).then(s => s.getSetting('author', '')))));
    });
    await ctx.close();
  }
  await browser.close();
  const real = errors.filter(e => !/STALE_TAB|desactualizada/.test(e));
  if (real.length) results.push(['FAIL', 'Errores de página', real.slice(0, 5).join(' | ')]);
  fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
  const fails = results.filter(r => r[0] !== 'PASS');
  console.log(`\n${results.length - fails.length}/${results.length} PASS`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
