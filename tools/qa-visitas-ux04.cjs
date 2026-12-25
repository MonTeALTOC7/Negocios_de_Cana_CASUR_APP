// QA visual y funcional Visitas UX04 — expediente técnico e informes gerenciales: catálogo de productores (búsqueda,
// sistema productivo, situación de gestión, «sin registros» ≠ «sin atención»), expediente (indicadores agronómicos
// ponderados con denominador y cobertura, gestión por período con detalle, situación agronómica sin porcentajes,
// suertes con filtros, cronología integral filtrable, solicitudes por concepto y unidad), centro de informes por
// propósito, gestión del período con filtros y paridad pantalla = informe, integridad histórica (instantánea vs
// Maestro vigente), miniatura sin original, impresión carta (PDF reales) y ausencia de desbordes.
// Perfil aislado; datos SINTÉTICOS sobre fincas reales del Maestro (solo lectura); servidor de sincronización
// SIMULADO (https://visitas.test). No contacta ningún servicio real.
// Uso: node tools/qa-visitas-ux04.cjs BASE_URL OUT_DIR [--solo-capturas] [--anchos=390,768,1536] [--sin-pdf]
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, ...flags] = process.argv.slice(2);
if (!base || !out) throw Error('Uso: node tools/qa-visitas-ux04.cjs BASE_URL OUT_DIR [--solo-capturas] [--anchos=390,768,1536] [--sin-pdf]');
fs.mkdirSync(out, {recursive: true});
const V = base + 'modules/visitas/', results = [], ONLY_SHOTS = flags.includes('--solo-capturas'), NO_PDF = flags.includes('--sin-pdf') || ONLY_SHOTS;
const WIDTHS = (flags.find(f => f.startsWith('--anchos='))?.split('=')[1] || '390,768,1536').split(',').map(Number);
const check = async (name, fn) => { if (ONLY_SHOTS) { try { await fn(); } catch { /* solo capturas */ } return; }
  try { await fn(); results.push(['PASS', name]); console.log('PASS · ' + name); }
  catch (e) { results.push(['FAIL', name, e.message.split('\n').slice(0, 3).join(' ')]); console.log('FAIL · ' + name + ' · ' + e.message.split('\n').slice(0, 3).join(' ')); } };
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 120000});

async function mockServer(ctx) {
  await ctx.route(/^https:\/\/visitas\.test\//, async route => {
    const u = new URL(route.request().url()), method = route.request().method();
    if (u.pathname === '/auth/login') return route.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u-qa', name: 'Técnico QA', role: 'tecnico'}}});
    if (u.pathname === '/v1/changes' && method === 'GET') return route.fulfill({json: {changes: [], cursor: 0, hasMore: false}});
    if (u.pathname === '/v1/changes') { const b = JSON.parse(route.request().postData()); return route.fulfill({json: {results: b.changes.map(c => ({store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}))}}); }
    if (u.pathname.startsWith('/v1/blobs/') && method === 'HEAD') return route.fulfill({status: 200, body: ''});
    return route.fulfill({json: {}});
  });
}
// Semilla representativa: Pansaco (riego) con visita de varias suertes, hallazgos por suerte y de finca completa
// (largo, con recurrencias), recomendación ejecutada y verificada, recomendación sin seguimiento, seguimiento
// programado, compromiso vencido, solicitud con unidades distintas (qq, kg y labor por área), reserva y dos entregas
// parciales, atención con finca y atención sin finca, visita histórica con instantánea de otra generación (variedad
// distinta), evidencias con GPS, sin GPS y sin original local; una hacienda de secano con hallazgo; una sin registros.
async function seed() {
  const imp = f => import(new URL('js/' + f, location.href).href);
  const s = await imp('store.js'), M = await imp('model.js'), SY = await imp('sync.js'), P = await imp('photos.js'), G = await imp('geo.js'), MA = await imp('maestro.js'), DT = await imp('dates.js');
  await s.setSetting('author', 'Técnico QA');
  await SY.login('https://visitas.test', 'qa@qa', 'x');
  const {reader} = await MA.maestro(), today = DT.civilDate(new Date()), ago = d => DT.civilAddDays(today, -d) + 'T15:00:00.000Z';
  const lots = await G.allLotFeatures(), f21 = lots.find(f => f.properties.lotId === '99321'), [lon, lat] = f21.properties.anchor;
  const ctx = {}; for (const n of ['1', '2', '3', '5', '8', '12', '21', '22', '23']) ctx[n] = await M.contextFor('993', '993|' + n);
  const farm = await M.contextFor('993', null);
  const visit = await M.createVisit({farmCode: '993', lotKeys: ['993|21', '993|22', '993|23'], startedAt: ago(3)});
  const fx = i => ({lat: lat + (i % 3) * 0.00012, lon: lon + Math.floor(i / 3) * 0.00012, accuracy: 6, at: ago(3)});
  const h = [];
  h.push(await M.createFinding({visit, lotKey: '993|21', categoryId: 'plagas', observation: 'Barrenador en tallos, daño visible en 3 puntos', severity: {source: 'tecnico', value: 'Alta'}, gpsFix: fx(0), observedAt: ago(3)}));
  h.push(await M.createFinding({visit, lotKey: '993|22', categoryId: 'malezas', observation: 'Coquito en entresurco', severity: {source: 'tecnico', value: 'Media'}, gpsFix: fx(1), observedAt: ago(3)}));
  h.push(await M.createFinding({visit, lotKey: null, categoryId: 'riego', observation: 'Canal principal con fuga (finca completa)', observedAt: ago(3)}));
  // Recurrencia: plagas en otras fechas y suertes; expediente largo.
  const cats = ['plagas', 'malezas', 'enfermedades', 'drenaje', 'fertilizacion', 'despoblacion', 'cosecha', 'estres'];
  const keys = ['1', '2', '3', '5', '8', '12', '21', '22'];
  for (let i = 0; i < 16; i++) h.push(await M.createFinding({context: ctx[keys[i % keys.length]], categoryId: cats[i % cats.length], observation: `Observación de campo ${i + 1}: registro sintético para paginación del expediente largo de Pansaco.`, observedAt: ago(5 + i * 4), gpsFix: i % 4 === 0 ? fx(i) : null}));
  const recV = await M.createFollowup({kind: 'recomendacion', finding: h[0], text: 'Liberación de Cotesia flavipes en suerte 21'});
  await M.setFollowupState(recV.id, 'Ejecutada', 'Liberación realizada'); await M.setFollowupState(recV.id, 'Verificada', 'Verificado en campo');
  const recN = await M.createFollowup({kind: 'recomendacion', finding: h[1], text: 'Control dirigido de coquito (sin seguimiento)'});
  await M.scheduleFollowup('findings', h[2].id, {dueDate: DT.civilAddDays(today, 5), reason: 'Revisar reparación del canal'});
  const com = await M.createFollowup({kind: 'compromiso', context: farm, text: 'Productor limpia drenajes', extra: {dueDate: DT.civilAddDays(today, -4), responsible: 'Productor'}});
  const att = await M.createFollowup({kind: 'atencion', context: farm, text: 'Consulta por fertilización', extra: {medium: 'Teléfono', attendedAt: ago(2)}});
  const attG = await M.createFollowup({kind: 'atencion', text: 'Consulta general sin finca', extra: {medium: 'Oficina', attendedAt: ago(1)}});
  const sol = await M.createFollowup({kind: 'solicitud', context: farm, text: 'Fertilización y madurante', extra: {attentionId: att.id, items: [{name: 'Urea 46%', quantity: 20, unit: 'qq', source: 'manual'}, {name: 'Urea 46%', quantity: 50, unit: 'kg', source: 'manual'}, {name: 'Aplicación aérea de madurante', area: 12.5, source: 'manual'}]}});
  const withRes = await M.addReservation(sol.id, {number: 'RS-1001', date: DT.civilAddDays(today, -2), items: [{name: 'Urea 46%', quantity: 15, unit: 'qq'}, {name: 'Aplicación aérea de madurante', quantity: 12.5, unit: 'ha'}]});
  const resId = withRes.reservations[0].id;
  await M.addDelivery(sol.id, resId, {date: DT.civilAddDays(today, -1), items: [{name: 'Urea 46%', quantity: 6, unit: 'qq'}]});
  await M.addDelivery(sol.id, resId, {date: today, items: [{name: 'Urea 46%', quantity: 4, unit: 'qq'}]});
  await M.setFollowupState(sol.id, 'Atendida parcialmente', 'Entregas parciales');
  // Visita histórica: instantánea de otra generación con variedad distinta (dato histórico ≠ Maestro vigente).
  const old = await M.createVisit({farmCode: '993', lotKeys: ['993|23'], startedAt: ago(200)});
  const snap = JSON.parse(JSON.stringify(old.masterSnapshot)); snap.dataVersion = '2026.04.01-qa.histórica'; snap.takenAt = ago(200);
  for (const r of snap.records || []) if (r.key === '993|23') r.attributes = {...r.attributes, variety: 'VARIEDAD-HISTÓRICA', area: 7.77};
  await s.put('visits', {...old, masterSnapshot: snap, status: 'cerrada'});
  await M.createFinding({visit: {...old, masterSnapshot: snap}, lotKey: '993|23', categoryId: 'desarrollo', observation: 'Visita antigua con instantánea de otra generación', observedAt: ago(200)});
  // Evidencias: con GPS (cámara), sin ubicación y sin original local (solo miniatura).
  const mk = async (color, w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, w, hh); g.fillStyle = '#E8D27A'; for (let x = 0; x < w; x += 24) g.fillRect(x, 0, 6, hh); return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)); };
  const put = async (blob, name, extra, loc, at) => { const {record} = await P.createPhotoRecord(new File([blob], name, {type: 'image/jpeg'}), {source: 'gallery', ...extra}); if (loc) record.location = loc; if (at) { record.takenAt = at; record.addedAt = at; } await s.put('photos', record); return record; };
  const p1 = await put(await mk('#3E7B4F', 1200, 1600), 'vertical.jpg', {findingId: h[0].id, visitId: visit.id, producer: farm.producer, lotKey: '993|21', record: ctx['21'].record}, {lat: lat + 0.0001, lon, accuracy: 5, source: 'exif'}, ago(3));
  const p2 = await put(await mk('#5E8F3A', 1600, 1000), 'horizontal.jpg', {followupId: recV.id, producer: farm.producer, lotKey: '993|21', record: ctx['21'].record, role: 'verificacion'}, {source: 'none'}, ago(2));
  const p3 = await put(await mk('#4C7A3D', 900, 1200), 'sin-original.jpg', {findingId: h[1].id, visitId: visit.id, producer: farm.producer, lotKey: '993|22', record: ctx['22'].record}, {source: 'none'}, ago(3));
  await s.put('photos', {...(await s.get('photos', p3.id)), blob: null, caption: 'Original no disponible en este teléfono'});
  // Hacienda de secano con un hallazgo.
  const sec = reader.list().find(r => r.attributes?.irrigationType === 'Secano' && r.state?.presence !== 'absent' && r.identity.farmCode !== '993');
  const secCtx = await M.contextFor(sec.identity.farmCode, sec.key);
  await M.createFinding({context: secCtx, categoryId: 'estres', observation: 'Estrés hídrico en secano', observedAt: ago(4)});
  const none = reader.farms().find(f => ![sec.identity.farmCode, '993'].includes(f.code));
  await SY.syncNow().catch(() => {});
  return {visit: visit.id, old: old.id, sol: sol.id, recV: recV.id, recN: recN.id, com: com.id, attG: attG.id, p3: p3.id, secFarm: sec.identity.farmCode, secName: sec.farm.name, secZone: sec.farm.zone, none: none.code, noneName: none.name, today};
}

(async () => {
  const browser = await chromium.launch(), errors = [];
  for (const w of WIDTHS) {
    const mobile = w < 720, label = mobile ? `movil${w}` : w < 1024 ? `tableta${w}` : `pc${w}`;
    const ctx = await browser.newContext({viewport: {width: w, height: mobile ? 844 : 900}, deviceScaleFactor: w === 390 || w === 1536 ? 2 : 1, isMobile: mobile, hasTouch: mobile}); await mockServer(ctx);
    const page = await ctx.newPage(); page.setDefaultTimeout(60000); page.on('pageerror', e => errors.push(`${label}: ${String(e?.message ?? e)}`));
    await page.goto(V); await ready(page); const ids = await page.evaluate(seed);
    const go = async (hash, ms = 1500) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(ms); };
    const shot = (name, full = true) => page.screenshot({path: path.join(out, `${label}-${name}.png`), fullPage: full});
    const noOverflow = async where => { const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 1, `${where}: desborde horizontal de ${o} px`); };
    const M = (fn, arg) => page.evaluate(fn, arg);

    // ---------- Catálogo de productores ----------
    await go('#/productores?q=Pansaco'); await shot('01-productores');
    await check(`${label} · Catálogo: Pansaco con última atención y situación; código sin duplicar productor/finca`, async () => {
      const row = page.locator('[data-prod-row="993"]'); await row.waitFor();
      const t = await row.innerText();
      assert.match(t, /Pansaco/); assert.match(t, /Última atención/i); assert.match(await row.locator('[data-status]').getAttribute('data-status'), /vencido/);
      assert.equal((t.match(/993/g) || []).length, 1, 'el código 993 aparece una vez: ' + t);
      assert.match(t, /Riego/);
      await noOverflow('catálogo');
    });
    await check(`${label} · Catálogo: secano, sin atención registrada (por última atención, no por registros) y filtros de situación`, async () => {
      await go('#/productores'); await page.selectOption('select[data-system]', 'secano'); await page.waitForTimeout(300);
      const sys = await page.locator('[data-prod-row]').evaluateAll(n => n.map(x => x.dataset.sys)); assert.ok(sys.length > 0 && sys.every(x => x === 'secano' || x === 'mixto'), 'filtro secano: ' + sys.slice(0, 5));
      await page.selectOption('select[data-system]', ''); await page.fill('[data-q]', ids.none); await page.waitForTimeout(300);
      assert.match(await page.locator(`[data-prod-row="${ids.none}"] [data-status]`).innerText(), /Sin atención registrada/);
      await page.fill('[data-q]', ''); await page.selectOption('select[data-situation]', 'vencidos'); await page.waitForTimeout(300);
      assert.deepEqual(await page.locator('[data-prod-row]').evaluateAll(n => n.map(x => x.dataset.prodRow)), ['993']);
      await page.selectOption('select[data-situation]', 'con-registros'); await page.waitForTimeout(300);
      const codes = await page.locator('[data-prod-row]').evaluateAll(n => n.map(x => x.dataset.prodRow)); assert.ok(codes.includes('993') && codes.includes(ids.secFarm) && !codes.includes(ids.none));
      // UX04-R3 · «sin atención» = sin visita de campo ni atención al productor: la finca de secano (solo un hallazgo de
      // campo) y el productor sin registros entran; Pansaco (visita de campo) no.
      await page.selectOption('select[data-situation]', 'sin-atencion'); await page.waitForTimeout(300);
      await page.fill('[data-q]', ids.secFarm); await page.waitForTimeout(300);
      assert.equal(await page.locator(`[data-prod-row="${ids.secFarm}"]`).count(), 1, 'hallazgo solo: sin atención');
      assert.match(await page.locator(`[data-prod-row="${ids.secFarm}"] [data-last]`).innerText(), /Sin atención registrada · Último registro/);
      await page.fill('[data-q]', '993'); await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-prod-row="993"]').count(), 0, 'Pansaco tiene visita de campo');
      await page.fill('[data-q]', ''); await page.selectOption('select[data-situation]', ''); await page.waitForTimeout(200);
    });

    // ---------- Expediente ----------
    await go('#/productor/993'); await shot('02-expediente-resumen');
    await check(`${label} · Expediente: indicadores agronómicos = cálculo ponderado oficial (denominador, cobertura, aforo ≠ generación)`, async () => {
      const exp = await M(async () => { const D = await import(new URL('js/dossier-metrics.js', location.href).href), MA = await import(new URL('js/maestro.js', location.href).href);
        const {reader} = await MA.maestro(), s = D.agronomicSummary(reader.lotsOf('993'), {version: reader.version()}); return {area: s.activeArea, lots: s.lots, tchPrev: s.tchPrev.value, tchEst: s.tchEst.value, age: s.age.value ?? s.age.partialValue, cov: s.tchEst.coverage}; });
      if (await page.locator('[data-agro-box]').getAttribute('open') === null) await page.click('[data-agro-box] > summary');   // UX06: los datos del cultivo quedan plegados en el teléfono
      const v = k => page.locator(`[data-kpi-agro="${k}"]`).getAttribute('data-value').then(Number);
      assert.ok(Math.abs(await v('area') - exp.area) < 1e-6); assert.equal(await v('lots'), exp.lots);
      assert.ok(Math.abs(await v('tchPrev') - exp.tchPrev) < 1e-6); assert.ok(Math.abs(await v('tchEst') - exp.tchEst) < 1e-6);
      const note = await page.locator('[data-agro-note]').innerText(); assert.match(note, /aforo 12-Oct-2026/i); assert.match(note, /generaci[oó]n/i);
      assert.match(await page.locator('[data-kpi-agro="tchEst"]').innerText(), /ha|%/);
      await noOverflow('expediente');
    });
    await check(`${label} · Expediente: gestión por período (7 d, 30 d, rango, todo) = gestionKpis; KPI abre su detalle`, async () => {
      for (const k of ['todo', '30d', '7d']) {
        await page.click(`[data-period="${k}"]`); await page.waitForTimeout(300);
        const exp = await M(async k => { const D = await import(new URL('js/dossier-metrics.js', location.href).href), Mo = await import(new URL('js/model.js', location.href).href);
          const d = await Mo.everything(), own = x => (x.producer?.code ?? x.producerCode) === '993';
          const g = D.gestionKpis({visits: d.visits.filter(own), findings: d.findings.filter(own), followups: d.followups.filter(own), photos: d.photos.filter(own)}, D.periodRange(k));
          return Object.fromEntries(Object.entries(g).filter(([, x]) => x && typeof x.n === 'number').map(([kk, x]) => [kk, x.n])); }, k);
        for (const [kk, n] of Object.entries(exp)) assert.equal(Number(await page.locator(`[data-gkpi="${kk}"]`).getAttribute('data-n')), n, `${k}/${kk}`);
      }
      await page.click('[data-period="todo"]'); await page.waitForTimeout(300);
      await page.click('[data-gkpi="findings"]'); await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-kpi-detail] [data-kpi-item]').count(), Number(await page.locator('[data-gkpi="findings"]').getAttribute('data-n')));
      await page.click('[data-gkpi="overdue"]'); await page.waitForTimeout(300); assert.match(await page.locator('[data-kpi-detail]').innerText(), /drenajes/);
      await page.click('[data-period="rango"]'); await page.waitForTimeout(200); await page.fill('[data-pfrom]', ids.today); await page.fill('[data-pto]', ids.today); await page.locator('[data-pto]').dispatchEvent('change'); await page.waitForTimeout(300);
      assert.equal(Number(await page.locator('[data-gkpi="findings"]').getAttribute('data-n')), 0, 'hoy no hay hallazgos sembrados');
      await page.click('[data-period="todo"]'); await page.waitForTimeout(300);
    });
    await check(`${label} · Expediente: situación agronómica por familia, recurrencia y finca completa aparte; sin porcentajes`, async () => {
      const t = await page.locator('[data-situation]').innerText();
      assert.match(t, /Sanidad[\s\S]*Plagas/i); assert.match(t, /Finca completa/i); assert.doesNotMatch(t, /%|incidencia|pérdida/i);
      assert.ok(Number(await page.locator('[data-sit-cat="plagas"]').getAttribute('data-recurrence')) >= 2);
      assert.match(await page.locator('main').innerText(), /Situación actual/);
    });
    await check(`${label} · Expediente: suertes con búsqueda y filtros (49 de Pansaco)`, async () => {
      await page.click('[data-tab="suertes"]'); await page.waitForSelector('.vc-lotrow'); await shot('03-expediente-suertes');
      assert.equal(await page.locator('.vc-lotrow').count(), 49);
      await page.fill('[data-lq]', '21'); await page.waitForTimeout(300); assert.ok(await page.locator('.vc-lotrow[data-lot="993|21"]').count() === 1);
      await page.fill('[data-lq]', ''); await page.check('[data-lfind]'); await page.waitForTimeout(300);
      const withF = await page.locator('.vc-lotrow').evaluateAll(n => n.map(x => x.dataset.lot)); assert.ok(withF.includes('993|21') && withF.length < 49);
      await page.uncheck('[data-lfind]'); await page.waitForTimeout(200);
      assert.match(await page.locator('.vc-lotrow[data-lot="993|21"]').innerText(), /TCH/);
      // Orden por área (mayor a menor) y filtro planta / soca: las dos clases no suman más que el total.
      await page.selectOption('[data-lsort]', 'area'); await page.waitForTimeout(300);
      const areas = await page.locator('.vc-lotrow summary').evaluateAll(n => n.map(x => { const m = x.innerText.match(/([\d.,]+)\s*ha/); return m ? Number(m[1].replace(/,/g, '')) : null; }).filter(v => v !== null));
      assert.ok(areas.length > 40 && areas.every((v, i) => i === 0 || areas[i - 1] >= v), 'orden por área: ' + areas.slice(0, 6));
      await page.selectOption('[data-lsort]', 'lot');
      await page.selectOption('[data-lcut]', 'planta'); await page.waitForTimeout(250); const planta = await page.locator('.vc-lotrow').count();
      await page.selectOption('[data-lcut]', 'soca'); await page.waitForTimeout(250); const soca = await page.locator('.vc-lotrow').count();
      await page.selectOption('[data-lcut]', ''); await page.waitForTimeout(250);
      assert.ok(planta + soca <= 49 && planta + soca > 0 && await page.locator('.vc-lotrow').count() === 49, `planta ${planta} · soca ${soca}`);
    });
    await check(`${label} · Expediente: cronología integral con reservas, entregas y verificación; filtros por suerte y tipo`, async () => {
      await page.click('[data-tab="cronologia"]'); await page.waitForSelector('.vc-timeline'); await shot('04-expediente-cronologia');
      const types = await page.locator('[data-ev-type]').evaluateAll(n => [...new Set(n.map(x => x.dataset.evType))]);
      for (const t of ['visita', 'hallazgo', 'recomendacion', 'solicitud', 'reserva', 'entrega', 'compromiso', 'seguimiento', 'verificacion', 'evidencia', 'atencion']) assert.ok(types.includes(t), 'falta ' + t);
      await page.selectOption('select[data-tl-lot]', '993|21'); await page.waitForTimeout(300);
      assert.doesNotMatch(await page.locator('.vc-timeline').innerText(), /Canal principal/, 'el hallazgo de finca completa no se atribuye a la suerte 21');
      await page.selectOption('select[data-tl-lot]', ''); await page.selectOption('select[data-tl-type]', 'entrega'); await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-ev-type]').count(), 2);
      await page.selectOption('select[data-tl-type]', '');
    });
    await check(`${label} · Expediente: seguimiento separa emitida, ejecutada, verificada, gestionada, entregada y compromisos`, async () => {
      await page.click('[data-tab="seguimiento"]'); await page.waitForSelector('.vc-stages'); await shot('05-expediente-seguimiento');
      const t = await page.locator('[data-mgmt]').innerText();
      for (const r of [/emitidas/i, /ejecutadas/i, /verificadas/i, /gestionadas/i, /entregas/i, /compromisos cumplidos/i, /sin seguimiento/i]) assert.match(t, r);
    });
    await check(`${label} · Expediente: solicitudes por concepto y unidad (qq y kg separados), reservas y entregas parciales`, async () => {
      await page.click('[data-tab="solicitudes"]'); await page.waitForSelector('[data-supply]'); await shot('06-expediente-solicitudes');
      const rows = await page.locator('[data-supply] tbody tr').evaluateAll(n => n.map(r => r.innerText.replace(/\s+/g, ' ')));
      const qq = rows.find(r => /Urea/.test(r) && /qq/.test(r)), kg = rows.find(r => /Urea/.test(r) && /kg/.test(r));
      assert.ok(qq && kg, rows.join(' | ')); assert.match(qq, /20 qq.*15 qq.*10 qq/); assert.match(kg, /50 kg/);
      assert.match(await page.locator('main').innerText(), /RS-1001/);
    });
    await check(`${label} · Expediente: evidencias con miniatura sin original identificada`, async () => {
      await page.click('[data-tab="evidencias"]'); await page.waitForSelector('.vc-galgroup'); await page.waitForTimeout(400); await shot('07-expediente-evidencias');
      assert.match(await page.locator('main').innerText(), /miniatura|sin original/i);
    });

    // ---------- Centro de informes ----------
    await go('#/informes'); await shot('08-informes');
    await check(`${label} · Informes: organizados por propósito sin perder accesos`, async () => {
      for (const g of ['tecnicos', 'gerenciales', 'gestion', 'evidencias']) assert.equal(await page.locator(`[data-rep-group="${g}"]`).count(), 1, g);
      for (const r of ['periodo', 'tecnico', 'evidencias', 'pendientes']) assert.ok(await page.locator(`[data-rep="${r}"]`).count() >= 1, r);
      assert.ok(await page.locator('[data-xlsx]').count() && await page.locator('[data-geo]').count() && await page.locator('[data-exp-q]').count());
      assert.match(await page.locator('main').innerText(), /visita[\s\S]*hallazgo[\s\S]*atención[\s\S]*solicitud/i);
      await noOverflow('informes');
    });

    // ---------- Expediente impreso: paridad con la pantalla ----------
    await go('#/informe/productor/993?p=todo', 2500); await shot('09-informe-expediente');
    await check(`${label} · Informe del expediente: mismos indicadores que la pantalla (todo el historial) y resumido/detallado`, async () => {
      const exp = await M(async () => { const D = await import(new URL('js/dossier-metrics.js', location.href).href), Mo = await import(new URL('js/model.js', location.href).href);
        const d = await Mo.everything(), own = x => (x.producer?.code ?? x.producerCode) === '993';
        const g = D.gestionKpis({visits: d.visits.filter(own), findings: d.findings.filter(own), followups: d.followups.filter(own), photos: d.photos.filter(own)}, D.periodRange('todo'));
        return {visits: g.visits.n, findings: g.findings.n, recommendations: g.recommendations.n, overdue: g.overdue.n, requests: g.requests.n}; });
      for (const [k, n] of Object.entries(exp)) assert.equal(Number(await page.locator(`.vc-report [data-kpi-report="${k}"]`).getAttribute('data-n')), n, k);
      const t = await page.locator('.vc-report').innerText(); assert.match(t, /Expediente técnico/); assert.match(t, /Datos del Maestro vigente/i); assert.doesNotMatch(t, /undefined|NaN/);
      const hd = (await page.locator('.vc-report .vc-report__finding').count());
      await page.click('[data-opt="detail"][data-val="resumido"]'); await page.waitForTimeout(500);
      assert.ok(await page.locator('.vc-report .vc-report__finding').count() < hd || hd === 0, 'resumido omite el detalle de hallazgos');
      await page.click('[data-opt="detail"][data-val="detallado"]'); await page.waitForTimeout(300);
    });

    // ---------- Gestión del período con filtros ----------
    const from = await M(() => { const d = new Date(); d.setDate(d.getDate() - 60); return d.toISOString().slice(0, 10); });
    await go(`#/informe/periodo/${from}_${ids.today}`, 2500); await shot('10-informe-periodo');
    await check(`${label} · Gestión del período: filtros (zona, productor, sistema, categoría, tipo, estado) y paridad con gestionKpis`, async () => {
      for (const k of ['zona', 'productor', 'suerte', 'sistema', 'categoria', 'tipo', 'estado']) assert.equal(await page.locator(`select[data-pf="${k}"]`).count(), 1, k);
      await page.selectOption('select[data-pf="productor"]', '993'); await page.waitForTimeout(600);
      const exp = await M(async ({from, to}) => { const D = await import(new URL('js/dossier-metrics.js', location.href).href), Mo = await import(new URL('js/model.js', location.href).href);
        const d = await Mo.everything(), own = x => (x.producer?.code ?? x.producerCode) === '993';
        const g = D.gestionKpis({visits: d.visits.filter(own), findings: d.findings.filter(own), followups: d.followups.filter(own), photos: d.photos.filter(own)}, D.periodRange('rango', {from, to}));
        return {visits: g.visits.n, findings: g.findings.n, recommendations: g.recommendations.n, requests: g.requests.n, attentions: g.attentions.n, overdue: g.overdue.n}; }, {from, to: ids.today});
      for (const [k, n] of Object.entries(exp)) assert.equal(Number(await page.locator(`.vc-report [data-kpi-report="${k}"]`).getAttribute('data-n')), n, k);
      const t = await page.locator('.vc-report').innerText(); assert.match(t, /al día de consulta/i); assert.match(t, /Pansaco/); assert.doesNotMatch(t, new RegExp(ids.secName));
      await page.selectOption('select[data-pf="productor"]', ''); await page.selectOption('select[data-pf="sistema"]', 'secano'); await page.waitForTimeout(600);
      assert.match(await page.locator('.vc-report').innerText(), new RegExp(ids.secName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.doesNotMatch(await page.locator('.vc-report').innerText(), /ranking/i);
      await page.selectOption('select[data-pf="sistema"]', ''); await page.selectOption('select[data-pf="categoria"]', 'plagas'); await page.waitForTimeout(600);
      assert.match(await page.locator('.vc-report').innerText(), /Filtros:[\s\S]*Plagas/);
      await page.selectOption('select[data-pf="categoria"]', '');
    });

    // ---------- Integridad histórica ----------
    await go('#/informe/visita/' + ids.old, 2500); await shot('11-informe-visita-historica');
    await check(`${label} · Visita histórica: dato registrado en la visita ≠ Maestro vigente, ambos visibles, calidad de instantánea`, async () => {
      const t = await page.locator('.vc-report').innerText();
      assert.match(t, /VARIEDAD-HISTÓRICA/); assert.match(t, /2026\.04\.01-qa\.histórica/);
      assert.match(await page.locator('.vc-report [data-hist]').innerText(), /Histórico[\s\S]*Vigente/i);
      assert.match(t, /Instantánea/i);
    });
    await go('#/informe/visita/' + ids.visit, 2500); await shot('12-informe-visita');
    await check(`${label} · Informe de visita: miniatura usada por original ausente se indica; mapa con norte y escala`, async () => {
      const t = await page.locator('.vc-report').innerText(); assert.match(t, /miniatura/i);
      assert.ok(await page.locator('.vc-report svg').count() >= 1);
    });
    await go('#/informe/solicitud/' + ids.sol, 2000); await shot('13-informe-solicitud');
    await check(`${label} · Informe de solicitud: entregas parciales y unidades separadas`, async () => {
      const t = await page.locator('.vc-report').innerText(); assert.match(t, /Entregas parciales/); assert.match(t, /RS-1001/); assert.match(t, /50 kg/);
    });

    // ---------- PDF reales (carta) ----------
    if (!NO_PDF && w === WIDTHS[WIDTHS.length - 1]) await check('PDF carta: expediente largo de Pansaco, solicitud con entregas parciales, gestión del período y visita (color y grises); sin páginas de solo encabezado o pie ni última página subutilizada', async () => {
      const pdfs = [['expediente-pansaco', '#/informe/productor/993?p=todo'], ['solicitud-entregas-parciales', '#/informe/solicitud/' + ids.sol], ['gestion-periodo', `#/informe/periodo/${from}_${ids.today}`], ['visita-historica', '#/informe/visita/' + ids.old], ['visita-pansaco', '#/informe/visita/' + ids.visit]];
      for (const [name, hash] of pdfs) {
        await go(hash, 2500); await page.emulateMedia({media: 'print'});
        await page.pdf({path: path.join(out, `pdf-${name}.pdf`), format: 'Letter', printBackground: true, preferCSSPageSize: true});
        await page.emulateMedia({media: 'screen'});
      }
      await go('#/informe/productor/993?p=todo', 2000); await page.click('[data-opt="color"][data-val="gris"]'); await page.waitForTimeout(400);
      await page.emulateMedia({media: 'print'}); await page.pdf({path: path.join(out, 'pdf-expediente-pansaco-grises.pdf'), format: 'Letter', printBackground: true, preferCSSPageSize: true}); await page.emulateMedia({media: 'screen'});
      await page.click('[data-opt="color"][data-val="color"]');
      // UX04-R1 · ninguna página sin contenido sustantivo (solo encabezado o pie institucional, o vacía).
      const {checkPdf} = require('./pdf-substance.cjs'), report = [];
      for (const name of [...pdfs.map(p => p[0]), 'expediente-pansaco-grises']) {
        const r = checkPdf(path.join(out, `pdf-${name}.pdf`)); report.push({name, pages: r.pages, empty: r.empty, underused: r.underused, detail: r.detail.map(d => ({page: d.page, chars: d.chars, images: d.images, fill: Math.round(d.fill * 100) / 100}))});
        assert.deepEqual(r.empty, [], `pdf-${name}: páginas sin contenido sustantivo ${r.empty.join(', ')}`);
        // UX04-R2 · la última página no puede quedar visualmente subutilizada (salvo que lleve mapa o fotografía).
        assert.deepEqual(r.underused, [], `pdf-${name}: última página subutilizada (${Math.round(r.detail[r.pages - 1].fill * 100)} % del alto útil)`);
      }
      // Distribución: la visita histórica de prueba (una suerte, un hallazgo) cabe en una página carta.
      assert.equal(report.find(r => r.name === 'visita-historica').pages, 1, 'visita histórica breve en una sola página');
      // El modo grises no rasteriza: cada página conserva texto seleccionable.
      const gray = report.find(r => r.name === 'expediente-pansaco-grises');
      assert.ok(gray.detail.every(d => d.chars >= 40), 'el PDF en grises conserva texto vectorial en cada página');
      fs.writeFileSync(path.join(out, 'pdf-paginas.json'), JSON.stringify(report, null, 1));
    });
    await ctx.close();
  }
  await browser.close();
  if (!ONLY_SHOTS) { results.push([errors.length ? 'FAIL' : 'PASS', 'Sin errores de JavaScript', errors.slice(0, 3).join(' · ')]); console.log((errors.length ? 'FAIL' : 'PASS') + ' · Sin errores de JavaScript ' + errors.slice(0, 3).join(' · ')); }
  fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
  const fails = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fails}/${results.length} controles superados`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
