// QA Visitas 1.6.6 — protección de ediciones no guardadas en Datos (formulario Configuración), con la pila local REAL:
//   PWA en Chromium (dos pestañas A y B del mismo perfil) → Worker real en workerd con R2 local → API Supabase emulada
//   → PostgreSQL 16 con la migración real. Token de acceso de vida corta (TTL_S) para que la renovación ordinaria de
//   sesión ocurra durante las pruebas, como en el uso real. Datos sintéticos; no se contacta ningún servicio real.
// En A se registra cada mensaje entre pestañas, cada evento de sincronización y cada reconstrucción de la pantalla
// (el campo «Nombre del técnico» pasa a ser otro elemento): es el diagnóstico de qué provoca cada pérdida.
// Secuencias (REPS repeticiones cada una, cambio de pestaña con visibilitychange como en el navegador real):
//  1. Fotografía con conexión desde B (ficha del hallazgo), esperando el fin COMPLETO de la sincronización (registro y
//     original confirmados, sin ciclo en curso, 2 s sin cambios).
//  2. Sin conexión: fotografía y recomendación desde B; reconexión y fin completo de la sincronización.
//  3. Sincronización (A y B, con renovación de token) mientras hay cambios de configuración sin guardar.
//  Tras cada repetición: nombre, categorías favoritas y ubicación automática sin guardar intactos; foco y cursor
//  conservados; la configuración guardada NO cambió (no hay guardado automático).
//  4. Guardar: persiste tras recargar; el borrador se descarta.
//  5. Cambio real de identidad en B (entra otro usuario): A queda desactualizada (STALE_TAB) y el borrador no pasa a la
//     otra identidad; la contraseña nunca forma parte del borrador.
// Uso: node tools/qa-visitas-166.cjs BASE_URL OUT_DIR [REPS]   (BASE_URL = servidor local de la PWA, p. ej. http://127.0.0.1:8093/)
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, repsArg] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-166.cjs BASE_URL OUT_DIR [REPS]');
fs.mkdirSync(out, {recursive: true});
const REPS = Number(repsArg || process.env.REPS || 10), TTL_S = Number(process.env.TTL_S || 20);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null, run = k => !ONLY || ONLY.has(k);   // p. ej. ONLY=2 (solo la secuencia 2)
const V = base + 'modules/visitas/', results = [], diag = [];
const check = async (name, fn) => { try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 3).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 3).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});
const ev = (p, src, arg) => p.evaluate(async ([s, a]) => (0, eval)(s)(f => import(new URL('js/' + f, location.href).href), a), [src.toString(), arg]);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Registro en A: mensajes entre pestañas y reconstrucciones del campo (antes de que arranque la app).
const HOOK = () => {
  const log = window.__qaLog = [], t0 = performance.now(), now = () => Math.round(performance.now() - t0);
  try { new BroadcastChannel('casur-visitas').onmessage = e => log.push({t: now(), k: 'msg', m: JSON.stringify(e.data).slice(0, 220)}); } catch { /* sin canal */ }
  let el = null;
  new MutationObserver(() => { const cur = document.querySelector('[data-author]'); if (cur && cur !== el) { if (el) log.push({t: now(), k: 'REBUILD', hash: location.hash, vis: document.visibilityState}); el = cur; } })
    .observe(document, {childList: true, subtree: true});
};
const setVisible = (p, visible) => p.evaluate(v => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => v ? 'visible' : 'hidden'});
  Object.defineProperty(document, 'hidden', {configurable: true, get: () => !v}); document.dispatchEvent(new Event('visibilitychange')); }, visible);

(async () => {
  const {startStack} = await import(path.join(__dirname, '../infra/visitas/dev/stack.mjs'));
  const P0 = Number(process.env.PORT_OFFSET || 0), S = await startStack({pgPort: 54347 + P0, apiPort: 54355 + P0, workerPort: 4635 + P0, ttl: TTL_S, origins: [new URL(base).origin]});
  const API = S.workerUrl, browser = await chromium.launch(), errors = [];
  const jpg = async text => Buffer.from(await (await browser.newPage()).evaluate(async t => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#3E7B4F'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.font = '24px sans-serif'; g.fillText(t, 20, 240); return [...new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer())]; }, text));
  try {
    const ctx = await browser.newContext({viewport: {width: 1366, height: 900}}); await ctx.addInitScript(HOOK);
    const A = await ctx.newPage(), B = await ctx.newPage();
    for (const [n, p] of [['A', A], ['B', B]]) { p.setDefaultTimeout(60000); p.on('pageerror', e => errors.push(n + ': ' + (e?.message ?? e))); }
    await A.goto(V + '#/datos'); await ready(A);
    await A.locator('[data-sync-card] details').first().evaluate(d => { d.open = true; });
    await A.fill('[data-sync-endpoint]', API); await A.fill('[data-sync-user]', S.users.tecnicoA.email); await A.fill('[data-sync-pass]', S.users.tecnicoA.password); await A.click('[data-sync-login]');
    await A.waitForFunction(() => /Sesión de/.test(document.querySelector('[data-sync-card]')?.innerText || ''), null, {timeout: 30000});
    const seed = await ev(A, async imp => { const s = await imp('store.js'), M = await imp('model.js'), SY = await imp('sync.js');
      await s.setSetting('author', 'Carlos'); await s.setSetting('favorites', ['plagas', 'malezas']); await s.setSetting('gpsAuto', true);
      const f = await M.createFinding({context: await M.contextFor('993', '993|21'), categoryId: 'plagas', observation: 'QA 1.6.6'}); await SY.syncNow(); return {findingId: f.id}; });
    await A.goto(V + '#/datos'); await ready(A); await B.goto(V + '#/datos'); await ready(B);
    await setVisible(B, false);
    await ev(A, async imp => { const SY = await imp('sync.js'); SY.onSync(e => window.__qaLog.push({t: Math.round(performance.now()), k: 'sync', m: e.status}));
      // Diagnóstico: qué campos de la sesión cambian cuando otra pestaña reescribe la configuración «sync».
      const s = await imp('store.js'); let prev = null;
      s.onExternalChange(async m => { if (!m?.items?.some(i => i.store === 'settings' && i.id === 'sync')) return; const c = await s.getSetting('sync', null);
        const k = {endpoint: c?.endpoint, user: c?.user, environment: c?.environment, epoch: c?.epoch, sessionExpired: !!c?.sessionExpired, sessionEnded: !!c?.sessionEnded};
        if (prev) { const d = Object.keys(k).filter(x => JSON.stringify(k[x]) !== JSON.stringify(prev[x])); if (d.length) window.__qaLog.push({t: Math.round(performance.now()), k: 'sesion', m: d.map(x => x + ': ' + JSON.stringify(prev[x]).slice(0, 60) + ' → ' + JSON.stringify(k[x]).slice(0, 60)).join(' ; ')}); }
        prev = k; }); });

    const saved = () => ev(A, async imp => { const s = await imp('store.js'); return {author: await s.getSetting('author', ''), favorites: await s.getSetting('favorites', []), gpsAuto: await s.getSetting('gpsAuto', true)}; });
    // Fin COMPLETO de la sincronización: nada pendiente, ningún ciclo en curso en A ni en B, y 2 s sin mensajes nuevos.
    const settled = async (what, {timeout = 90000} = {}) => {
      const t0 = Date.now();
      for (;;) {
        const st = await Promise.all([A, B].map(p => ev(p, async imp => { const SY = await imp('sync.js'), x = await SY.summary(); return {pend: x.pendingRecords + x.pendingPhotos + x.errors, running: !!x.running}; })));
        const n = await A.evaluate(() => window.__qaLog.length);
        if (st.every(x => !x.pend && !x.running)) { await sleep(2000); if (await A.evaluate(() => window.__qaLog.length) === n) return; }
        if (Date.now() - t0 > timeout) throw Error('La sincronización no terminó: ' + what + ' ' + JSON.stringify(st));
        await sleep(500);
      }
    };
    let draftN = 0;
    /** A edita la configuración SIN guardar (nombre, favoritas, ubicación automática) y deja el cursor a mitad del nombre. */
    const editA = async () => {
      await setVisible(B, false); await A.bringToFront(); await setVisible(A, true);
      const name = `Carlos Téllez (borrador ${++draftN})`;
      await A.locator('[data-author]').fill(name);
      const favs = await A.evaluate(() => { const boxes = [...document.querySelectorAll('[data-fav]')]; boxes.forEach((b, i) => { b.checked = i % 2 === 1; b.dispatchEvent(new Event('input', {bubbles: true})); b.dispatchEvent(new Event('change', {bubbles: true})); }); return boxes.filter(b => b.checked).map(b => b.value); });
      await A.evaluate(() => { const g = document.querySelector('[data-gpsauto]'); g.checked = false; g.dispatchEvent(new Event('input', {bubbles: true})); g.dispatchEvent(new Event('change', {bubbles: true})); });
      await A.evaluate(() => { const i = document.querySelector('[data-author]'); i.focus(); i.setSelectionRange(7, 7); window.__qaLog.push({t: Math.round(performance.now()), k: 'edit'}); });
      return {name, favs};
    };
    const toB = async () => { await setVisible(A, false); await B.bringToFront(); await setVisible(B, true); };
    const toA = async () => { await setVisible(B, false); await A.bringToFront(); await setVisible(A, true); };
    const stateA = () => A.evaluate(() => { const i = document.querySelector('[data-author]');
      return {name: i?.value, favs: [...document.querySelectorAll('[data-fav]')].filter(b => b.checked).map(b => b.value), gps: document.querySelector('[data-gpsauto]')?.checked,
        focused: document.activeElement === i, caret: [i?.selectionStart, i?.selectionEnd], records: document.querySelector('[data-sync-n="records"]')?.textContent, photos: document.querySelector('[data-sync-n="photos"]')?.textContent,
        rebuilds: window.__qaLog.slice(window.__qaLog.map(x => x.k).lastIndexOf('edit')).filter(x => x.k === 'REBUILD').length}; });
    const verify = async (label, draft, before) => {
      const s = await stateA(), log = await A.evaluate(() => { const L = window.__qaLog, i = L.map(x => x.k).lastIndexOf('edit'); return L.slice(i); });
      diag.push({label, rebuilds: s.rebuilds, log});
      const lost = [];
      if (s.name !== draft.name) lost.push(`nombre «${s.name}»`);
      if (JSON.stringify(s.favs) !== JSON.stringify(draft.favs)) lost.push('favoritas');
      if (s.gps !== false) lost.push('ubicación automática');
      if (!s.focused) lost.push('foco'); else if (s.caret[0] !== 7 || s.caret[1] !== 7) lost.push('cursor ' + s.caret);
      const now = await saved(); if (JSON.stringify(now) !== JSON.stringify(before)) lost.push('se guardó solo: ' + JSON.stringify(now));
      if (lost.length) throw Error(`${label}: ${lost.join(', ')} · reconstrucciones: ${s.rebuilds} · causa: ${log.filter(x => x.k !== 'edit').slice(-8).map(x => x.k === 'msg' ? x.m : x.k + (x.m ? ':' + x.m : '')).join(' | ')}`);
      return s;
    };
    const savedBefore = await saved();

    // 1 · Fotografía con conexión desde B.
    const photoOnline = [];
    if (run('1')) for (let i = 1; i <= REPS; i++) await check(`1 · fotografía con conexión desde otra pestaña · repetición ${i}/${REPS}`, async () => {
      const draft = await editA(); await toB();
      await B.goto(V + '#/hallazgo/' + seed.findingId); await ready(B);
      await B.setInputFiles('[data-gal] [data-gallery]', {name: `online-${i}.jpg`, mimeType: 'image/jpeg', buffer: await jpg('online ' + i + ' ' + Math.random())});
      await B.waitForFunction(n => import(new URL('js/store.js', location.href).href).then(s => s.all('photos')).then(l => l.some(x => x.originalName === n)), `online-${i}.jpg`);
      await B.goto(V + '#/datos'); await ready(B);
      await toA(); await settled('foto con conexión');
      const s = await verify('foto con conexión ' + i, draft, savedBefore); photoOnline.push(s.rebuilds);
      if (i === 1) await A.screenshot({path: path.join(out, '01-foto-con-conexion.png'), fullPage: false});
    });
    // 2 · Sin conexión: fotografía y recomendación; luego reconexión.
    if (run('2')) for (let i = 1; i <= REPS; i++) await check(`2 · sin conexión (fotografía + recomendación) y reconexión · repetición ${i}/${REPS}`, async () => {
      const draft = await editA();
      await ctx.setOffline(true); await sleep(300); await toB();
      await B.goto(V + '#/hallazgo/' + seed.findingId); await ready(B);
      await B.setInputFiles('[data-gal] [data-gallery]', {name: `offline-${i}.jpg`, mimeType: 'image/jpeg', buffer: await jpg('offline ' + i + ' ' + Math.random())});
      await B.waitForFunction(n => import(new URL('js/store.js', location.href).href).then(s => s.all('photos')).then(l => l.some(x => x.originalName === n)), `offline-${i}.jpg`);
      await ev(B, async (imp, n) => { const M = await imp('model.js'); await M.createFollowup({kind: 'recomendacion', context: await M.contextFor('993', '993|21'), lotKeys: ['993|21'], text: 'Recomendación sin conexión ' + n}); }, i);
      await B.goto(V + '#/datos'); await ready(B);
      await toA(); await sleep(800);
      await verify('sin conexión ' + i, draft, savedBefore);
      if (i === 1) await A.screenshot({path: path.join(out, '02-sin-conexion.png'), fullPage: false});
      await ctx.setOffline(false); await settled('reconexión');
      await verify('reconexión ' + i, draft, savedBefore);
      if (i === 1) await A.screenshot({path: path.join(out, '03-reconectado.png'), fullPage: false});
    });
    // 3 · Sincronización (con renovación de token) mientras hay cambios de configuración sin guardar.
    if (run('3')) for (let i = 1; i <= REPS; i++) await check(`3 · sincronización con configuración sin guardar · repetición ${i}/${REPS}`, async () => {
      const draft = await editA();
      if (i % 2) await sleep((TTL_S + 1) * 1000);   // token vencido: la próxima sincronización lo renueva
      await ev(B, async (imp, n) => { const M = await imp('model.js'); await M.createFollowup({kind: 'recomendacion', context: await M.contextFor('993', '993|21'), lotKeys: ['993|21'], text: 'Recomendación ' + n}); }, i);
      await Promise.all([ev(A, async imp => (await imp('sync.js')).syncNow()), ev(B, async imp => (await imp('sync.js')).syncNow())]);
      await settled('sincronización');
      await verify('sincronización ' + i, draft, savedBefore);
    });
    await A.screenshot({path: path.join(out, '04-sincronizacion-borrador.png'), fullPage: false});
    // 3b · Independencia del DOM: Datos SE RECONSTRUYE (cambio no ordinario en otra pestaña o pintado directo de viewData)
    //      y el borrador, el foco y el cursor se reponen igual.
    if (run('3b')) for (let i = 1; i <= REPS; i++) await check(`3b · reconstrucción forzada de Datos (${i % 2 ? 'cambio no ordinario en otra pestaña' : 'llamada directa a viewData'}) · repetición ${i}/${REPS}`, async () => {
      const draft = await editA();
      if (i % 2) await ev(B, async (imp, n) => (await imp('store.js')).setSetting('recentCats', ['plagas', 'qa-' + n]), i);
      else await ev(A, async imp => (await imp('views-more.js')).viewData());
      await A.waitForFunction(() => { const L = window.__qaLog, j = L.map(x => x.k).lastIndexOf('edit'); return L.slice(j).some(x => x.k === 'REBUILD'); }, null, {timeout: 15000});
      await sleep(800);
      const st = await verify('reconstrucción forzada ' + i, draft, savedBefore);
      assert.ok(st.rebuilds >= 1);
      assert.ok(await A.locator('[data-cfg-dirty]').isVisible(), 'no se indica «Cambios sin guardar»');
      if (i <= 2) await A.screenshot({path: path.join(out, `04${i === 1 ? 'b' : 'c'}-reconstruccion-forzada.png`), fullPage: false});
    });
    // 4 · Guardar: persiste tras recargar; el borrador se descarta.
    if (run('4')) await check('4 · guardar el borrador: persiste tras recargar', async () => {
      const draft = await editA(); await A.click('[data-save-cfg]');
      await A.waitForFunction(n => import(new URL('js/store.js', location.href).href).then(s => s.getSetting('author', '')).then(v => v === n), draft.name);
      const now = await saved(); assert.deepEqual(now, {author: draft.name, favorites: draft.favs.slice(0, 8), gpsAuto: false});
      await A.reload(); await ready(A);
      assert.equal(await A.locator('[data-author]').inputValue(), draft.name);
      assert.equal(await A.locator('[data-gpsauto]').isChecked(), false);
      await A.screenshot({path: path.join(out, '05-guardado.png'), fullPage: false});
    });
    // 5a · Cierre de sesión en B (bloqueo local): A no lo impide, queda bloqueada sin mostrar el borrador; al volver a
    //      entrar (misma identidad, sesión nueva) Datos muestra la configuración guardada: el borrador se descartó.
    if (run('5a')) await check('5a · cierre de sesión y bloqueo desde otra pestaña: no se impide y el borrador se descarta', async () => {
      const draft = await editA(); await toB();
      await ev(B, async imp => (await imp('sync.js')).endSession());
      await toA();
      await A.waitForFunction(() => !!document.querySelector('[data-locked]'), null, {timeout: 15000});
      assert.ok(!(await A.content()).includes(draft.name), 'el borrador se ve con el acceso local bloqueado');
      await A.screenshot({path: path.join(out, '06-bloqueo-sin-borrador.png'), fullPage: false});
      await A.fill('[data-sync-user]', S.users.tecnicoA.email); await A.fill('[data-sync-pass]', S.users.tecnicoA.password); await A.click('[data-sync-login]');
      await A.waitForSelector('[data-author]', {timeout: 30000}); await sleep(800);
      const saved = await stateA();
      assert.equal(saved.name, (await ev(A, async imp => (await imp('store.js')).getSetting('author', ''))), 'tras volver a entrar no se muestra la configuración guardada');
      assert.notEqual(saved.name, draft.name);
      assert.ok(await A.locator('[data-cfg-dirty]').isHidden());
    });
    await ctx.close();
    // 5b · Cambio real de identidad (equipo sin dueño → entra un usuario en B): A queda desactualizada (STALE_TAB), sus
    //      escrituras se rechazan, el formulario deja de verse y, al recargar, el borrador anterior no aparece. Ninguna contraseña queda guardada.
    if (run('5b')) await check('5b · cambio real de identidad: protección STALE_TAB vigente y borrador no trasladado', async () => {
      const c2 = await browser.newContext({viewport: {width: 1366, height: 900}}), A2 = await c2.newPage(), B2 = await c2.newPage();
      await A2.goto(V + '#/datos'); await ready(A2);
      const name = 'Borrador sin dueño ' + Date.now();
      await A2.locator('[data-author]').fill(name); await A2.evaluate(() => { const i = document.querySelector('[data-author]'); i.focus(); i.setSelectionRange(3, 3); });
      await B2.goto(V + '#/datos'); await ready(B2);
      await B2.locator('[data-sync-card] details').first().evaluate(d => { d.open = true; });
      await B2.fill('[data-sync-endpoint]', API); await B2.fill('[data-sync-user]', S.users.tecnicoB.email); await B2.fill('[data-sync-pass]', S.users.tecnicoB.password); await B2.click('[data-sync-login]');
      await B2.waitForFunction(() => /Sesión de/.test(document.querySelector('[data-sync-card]')?.innerText || ''), null, {timeout: 30000});
      await A2.waitForFunction(() => /desactualizada/i.test(document.body.innerText), null, {timeout: 15000});
      await A2.screenshot({path: path.join(out, '07-identidad-desactualizada.png'), fullPage: false});
      assert.ok(await A2.locator('[data-stale-tab]').isVisible(), 'falta el aviso de ventana desactualizada');
      assert.equal(await A2.locator('[data-author]').count(), 0, 'el formulario (y su borrador) sigue a la vista con la identidad cambiada');
      // Una escritura de datos personales desde A2 con la identidad anterior se rechaza (barrera F0-R1, sin cambios).
      const w = await ev(A2, async imp => { try { await (await imp('model.js')).createFollowup({kind: 'recomendacion', context: await (await imp('model.js')).contextFor('993', '993|21'), lotKeys: ['993|21'], text: 'no debe guardarse'}); return 'escribió'; } catch (e) { return e.code || e.message; } });
      assert.equal(w, 'STALE_TAB', 'escritura con la identidad anterior: ' + w);
      await A2.reload(); await ready(A2); await A2.waitForSelector('[data-author]');
      assert.notEqual(await A2.locator('[data-author]').inputValue(), name, 'el borrador pasó a la otra identidad');
      assert.ok(!(await A2.content()).includes(name));
      const kept = await A2.evaluate(() => JSON.stringify({...sessionStorage}) + JSON.stringify({...localStorage}));
      assert.ok(!kept.includes(S.users.tecnicoB.password) && !kept.includes(S.users.tecnicoA.password), 'una contraseña quedó guardada en el navegador');
      await c2.close();
    });
    console.log('Reconstrucciones de Datos por repetición (foto con conexión): ' + photoOnline.join(','));
  } finally {
    await browser.close(); await S.stop?.();
  }
  const real = errors.filter(e => !/STALE_TAB|desactualizada|sesión cambió/.test(e));
  if (real.length) results.push(['FAIL', 'Errores de página', real.slice(0, 5).join(' | ')]);
  fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
  fs.writeFileSync(path.join(out, 'diagnostico.json'), JSON.stringify(diag, null, 1));
  const fails = results.filter(r => r[0] !== 'PASS');
  console.log(`\n${results.length - fails.length}/${results.length} PASS`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
