// UX05 F2.1 · corregir registros existentes. Datos sintéticos; servidor simulado dentro del navegador (nunca producción).
// Uso: node tools/qa-visitas-ux05-f2.cjs BASE_URL OUT_DIR [secciones separadas por coma]
// Secciones: ubicacion, visita, editor, textos, simultanea, conflicto, soportes.
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const [base, out, only] = process.argv.slice(2); if (!base || !out) throw Error('Uso: node tools/qa-visitas-ux05-f2.cjs BASE_URL OUT_DIR [secciones]');
fs.mkdirSync(out, {recursive: true}); process.stdout.on('error', () => {});
const V = new URL('modules/visitas/', base).href, results = [], pageErrors = [], FARM = '993';
const first = e => String(e?.message || e).split('\n').filter(Boolean).slice(0, 4).join(' ').slice(0, 900);
async function check(name, fn) { try { const note = await fn(); results.push(['PASS', name]); console.log('PASS · ' + name + (note ? ' · ' + note : '')); } catch (e) { results.push(['FAIL', name, first(e)]); console.log('FAIL · ' + name + ' · ' + first(e)); } }
const mobile = {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-NI', serviceWorkers: 'block'};
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 60000});
async function open(browser, {route = null} = {}) {
  const ctx = await browser.newContext(mobile); if (route) await ctx.route(/^https:\/\/visitas\.test\//, route);
  return {ctx, p: await tab(ctx)};
}
async function tab(ctx, hash = '#/inicio') { const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => pageErrors.push(String(e?.message ?? e))); await p.goto(V + hash); await ready(p); return p; }
const run = (p, body, arg) => p.evaluate(async ([src, arg]) => { const imp = f => import(new URL('js/' + f, location.href).href); return (0, eval)('(' + src + ')')(imp, arg); }, [body.toString(), arg]);
async function go(p, hash, css) { await p.evaluate(h => { location.hash = h; }, hash); if (css) await p.waitForSelector(css); await p.waitForTimeout(250); }
const get = (p, st, id) => run(p, async (imp, [st, id]) => { const {blob, thumb, ...r} = await (await imp('store.js')).get(st, id) || {}; return r; }, [st, id]);
const toastText = p => p.evaluate(() => [...document.querySelectorAll('.vc-toast')].map(t => t.innerText).join(' | '));
const shot = (p, n, o = {}) => p.screenshot({path: path.join(out, n + '.png'), ...o});
const S = '.vc-sheet:last-of-type';
/** Visita en dos suertes con hallazgo, recomendación y dos fotos reales; envejecida para que toda edición se registre. */
const scene = (p, {closed = false} = {}) => run(p, async (imp, [farm, closed]) => {
  const M = await imp('model.js'), s = await imp('store.js'), P = await imp('photos.js'), {reader} = await (await imp('maestro.js')).maestro(); await s.setSetting('author', 'Técnico QA');
  const lots = reader.lotsOf(farm).filter(r => r.state.presence !== 'absent').map(r => r.key), other = reader.farms ? null : null, old = '2026-12-01T15:00:00.000Z';
  const v = await M.createVisit({farmCode: farm, lotKeys: lots.slice(0, 2), startedAt: old});
  const f = await M.createFinding({visit: v, lotKey: lots[0], categoryId: 'malezas', observation: 'Presencia de malezas en la cabecera', observedAt: old, gpsFix: {lat: 11.41234, lon: -85.81234, accuracy: 8, at: old}});
  const g = await M.createFinding({visit: v, lotKey: lots[1], categoryId: 'plagas', observation: 'Daño puntual', observedAt: old});
  const r = await M.createFollowup({kind: 'recomendacion', visit: v, finding: f, lotKey: lots[0], text: 'Control manual de malezas'});
  const pic = async (color, extra) => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 800, 600); x.fillStyle = '#fff'; x.font = '60px sans-serif'; x.fillText('Foto sintética', 200, 320); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
    const {record} = await P.createPhotoRecord(new File([b], 'x.jpg', {type: 'image/jpeg'}), {source: 'camera', visitId: v.id, producer: v.producer, lotKey: lots[0], ...extra}); await s.put('photos', {...record, location: {source: 'device', status: 'fresh', lat: 11.41234, lon: -85.81234, accuracy: 8}}); return record.id; };
  const p1 = await pic('#4d7c3a', {findingId: f.id}), p2 = await pic('#8a5a2b', {followupId: r.id});
  for (const [st, id, k] of [['visits', v.id, 'createdAt'], ['findings', f.id, 'createdAt'], ['findings', g.id, 'createdAt'], ['followups', r.id, 'createdAt'], ['photos', p1, 'addedAt'], ['photos', p2, 'addedAt']]) await s.update(st, id, c => ({...c, [k]: old, ...(st === 'visits' && closed ? {status: 'cerrada', closedAt: old} : {})}));
  return {v: v.id, f: f.id, g: g.id, r: r.id, p1, p2, lots};
}, [FARM, closed]);
/** Otra hacienda del Maestro (solo su código y suertes; no aparece en evidencias). */
const otherFarm = p => run(p, async (imp, farm) => { const {reader, byLotCode} = await (await imp('maestro.js')).maestro(); const codes = [...new Set([...byLotCode.values()].map(r => r.identity.farmCode))].filter(c => c !== farm); for (const c of codes) { const l = reader.lotsOf(c).filter(r => r.state.presence !== 'absent'); if (l.length >= 3) return {code: c, name: reader.farm(c).name, lots: l.slice(0, 3).map(r => r.key)}; } }, FARM);
const shas = (p, ids) => run(p, async (imp, ids) => { const s = await imp('store.js'), o = []; for (const id of ids) { const x = await s.get('photos', id), h = await crypto.subtle.digest('SHA-256', await x.blob.arrayBuffer()); o.push([x.sha256, [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('')]); } return o; }, ids);
const totals = p => run(p, async imp => { const s = await imp('store.js'), o = {}; for (const k of ['visits', 'findings', 'followups', 'photos']) o[k] = (await s.all(k)).length; return o; });
const dump = p => run(p, async imp => { const s = await imp('store.js'), o = {}; for (const k of ['visits', 'findings', 'followups', 'photos', 'outbox']) o[k] = (await s.all(k)).map(({blob, thumb, ...r}) => r); return JSON.stringify(o); });
const n = k => k.split('|')[1];
const pickLots = async (p, keys) => { await p.evaluate(keys => { for (const i of document.querySelectorAll('[data-move-lot]')) if (i.checked !== keys.includes(i.value)) i.click(); }, keys); await p.waitForTimeout(80); };
/** Elige otra finca en el selector existente de la app. */
async function changeFarm(p, farm) { await p.click('[data-move-change]'); await p.waitForFunction(() => document.querySelectorAll('.vc-sheet').length > 1); const s = p.locator('.vc-sheet').last(); await s.locator('input[type=search]').first().fill(farm.code); await s.locator(`[data-farm="${farm.code}"]`).first().click(); await p.waitForTimeout(300);
  if (await p.locator('.vc-sheet').count() > 1) { const l = p.locator('.vc-sheet').last(); await l.locator('[data-lot=""],[data-whole],[data-finca]').first().click(); } await p.waitForFunction(() => document.querySelectorAll('.vc-sheet').length === 1); }

/* ---------- Corregir ubicación ---------- */
async function ubicacion(browser) {
  const {ctx, p} = await open(browser), x = await scene(p), before = {}, keep = async () => { for (const [st, id] of [['visits', x.v], ['findings', x.f], ['findings', x.g], ['followups', x.r], ['photos', x.p1], ['photos', x.p2]]) before[id] = await get(p, st, id); }; await keep();
  const h0 = await shas(p, [x.p1, x.p2]), t0 = await totals(p), dest = x.lots[2];
  await check('Hallazgo en la suerte equivocada: vista previa con todo marcado, un guardado mueve hallazgo, recomendación y fotos', async () => {
    await go(p, '#/hallazgo/' + x.f, '[data-move-open]'); await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); assert.equal(await p.isDisabled('[data-move-save]'), true, 'sin cambio no se guarda');
    await pickLots(p, [dest]); assert.equal(await p.locator('[data-kid]').count(), 3); assert.equal(await p.locator('[data-kid]:checked').count(), 3); const sum = await p.innerText('[data-move-sum]'); assert.match(sum, new RegExp(`suerte ${n(x.lots[0])}[\\s\\S]*suerte ${n(dest)}`)); assert.match(sum, /1 hallazgo, 1 seguimiento, 2 fotos/); assert.match(await p.innerText('[data-move-why]'), /opcional/);
    assert.match(await p.innerText('[data-move-dyn]'), new RegExp('Agregar la suerte ' + n(dest))); await shot(p, 'corregir-ubicacion'); await p.locator('.vc-sheet__body').evaluate(e => { e.scrollTop = e.scrollHeight; }); await shot(p, 'corregir-ubicacion-2');
    await p.click('[data-move-save]'); await p.waitForFunction(() => !document.querySelector('[data-move]')); assert.match(await toastText(p), /Ubicación corregida/);
    for (const [st, id] of [['findings', x.f], ['followups', x.r], ['photos', x.p1], ['photos', x.p2]]) { const r = await get(p, st, id); assert.equal(r.lotKey, dest, st); assert.equal(r.rev, before[id].rev + 1); assert.equal(r.revisions.at(-1).previous.lotKey, x.lots[0]); assert.equal(r.revisions.at(-1).by, 'Técnico QA'); }
    const v = await get(p, 'visits', x.v); assert.deepEqual(v.lotKeys, [x.lots[0], x.lots[1], dest], 'la visita se amplía'); const f = await get(p, 'findings', x.f); assert.equal(f.record.key, dest); assert.equal(f.visitId, x.v);
  });
  await check('El GPS original, las huellas y los bytes de las fotos no cambian; tampoco la cantidad de registros', async () => {
    assert.deepEqual((await get(p, 'findings', x.f)).gps, before[x.f].gps); for (const id of [x.p1, x.p2]) { const a = await get(p, 'photos', id); assert.deepEqual(a.location, before[id].location); assert.equal(a.size, before[id].size); assert.equal(a.type, before[id].type); }
    const h = await shas(p, [x.p1, x.p2]); assert.deepEqual(h, h0); for (const [a, b] of h) assert.equal(a, b); assert.deepEqual(await totals(p), t0);
  });
  await check('La ficha y el historial dicen antes, después, quién y la lectura original del GPS', async () => {
    await go(p, '#/hallazgo/' + x.f, '[data-changes]'); await p.click('[data-changes] > summary'); const t = await p.innerText('[data-changes]'); assert.match(t, /Ubicación corregida/); assert.match(t, new RegExp(`Antes\\s+Suerte ${n(x.lots[0])}`)); assert.match(t, new RegExp(`Después\\s+Suerte ${n(dest)}`)); assert.match(t, /Técnico QA/); assert.match(await p.innerText('[data-gps-kept]'), /11\.41234, -85\.81234/); await p.locator('[data-changes]').scrollIntoViewIfNeeded(); await shot(p, 'historial-claro', {fullPage: true});
  });
  await check('Interrupción a mitad del traslado: no queda nada a medias (fallo en la 3.ª escritura y cierre inmediato)', async () => {
    const a = await dump(p); const err = await run(p, async (imp, [f, to]) => { const M = await imp('model.js'), E = await imp('edits.js'), d = await M.allData(), rec = d.findings.find(r => r.id === f), real = IDBObjectStore.prototype.put; let i = 0; IDBObjectStore.prototype.put = function (...x) { if (++i === 3) throw new DOMException('QA', 'QuotaExceededError'); return real.apply(this, x); };
      try { await M.correctLocation('findings', f, {farmCode: '993', lotKeys: [to]}, {selected: new Set(E.dependents('findings', rec, d).map(c => c.store + ':' + c.rec.id))}); return 'guardó'; } catch (e) { return 'falló'; } finally { IDBObjectStore.prototype.put = real; } }, [x.f, x.lots[1]]);
    assert.equal(err, 'falló'); assert.equal(await dump(p), a);
    for (const ms of [0, 4, 15]) { await go(p, '#/hallazgo/' + x.f, '[data-move-open]'); await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); const from = (await get(p, 'findings', x.f)).lotKey, to = from === dest ? x.lots[1] : dest; await pickLots(p, [to]); await p.evaluate(() => { document.querySelector('[data-move-save]').click(); }); await p.waitForTimeout(ms); await p.reload(); await ready(p);
      const l = [(await get(p, 'findings', x.f)).lotKey, (await get(p, 'followups', x.r)).lotKey, (await get(p, 'photos', x.p1)).lotKey, (await get(p, 'photos', x.p2)).lotKey]; assert.equal(new Set(l).size, 1, `a los ${ms} ms: ` + l); }
  });
  await check('Dos toques en «Guardar corrección» = una sola corrección', async () => {
    await go(p, '#/hallazgo/' + x.f, '[data-move-open]'); await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); const r0 = (await get(p, 'findings', x.f)); await pickLots(p, [r0.lotKey === x.lots[0] ? dest : x.lots[0]]); await p.evaluate(() => { const b = document.querySelector('[data-move-save]'); b.click(); b.click(); }); await p.waitForFunction(() => !document.querySelector('[data-move]')); assert.equal((await get(p, 'findings', x.f)).rev, r0.rev + 1);
  });
  await check('Alguien cambia un registro mientras se revisa la corrección: no se escribe nada y se avisa', async () => {
    await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); const cur = await get(p, 'findings', x.f); await pickLots(p, [cur.lotKey === x.lots[0] ? dest : x.lots[0]]); await run(p, async (imp, id) => { await (await imp('store.js')).update('photos', id, c => ({...c, caption: 'otro equipo', rev: c.rev + 1})); }, x.p1); await p.click('[data-move-save]'); await p.waitForTimeout(400); assert.match(await toastText(p), /No se modificó nada/); assert.equal((await get(p, 'findings', x.f)).rev, cur.rev);
    await p.click('[data-move-save]'); await p.waitForFunction(() => !document.querySelector('[data-move]')); assert.equal((await get(p, 'photos', x.p1)).caption, 'otro equipo');
  });
  await check('Cambio de finca: motivo obligatorio, confirmación, y lo desmarcado se queda y se desvincula', async () => {
    const o = await otherFarm(p); await keep(); await go(p, '#/hallazgo/' + x.f, '[data-move-open]'); await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); await changeFarm(p, o); await pickLots(p, [o.lots[0]]); assert.match(await p.innerText('[data-move-why]'), /obligatorio/);
    await p.uncheck(`[data-kid="followups:${x.r}"]`); assert.equal(await p.isChecked(`[data-kid="photos:${x.p2}"]`), false, 'su foto se desmarca con él'); assert.match(await p.innerText('[data-move-sum]'), /Se quitan 3 vínculos/); await p.click('[data-move-save]'); assert.match(await toastText(p), /motivo del cambio de finca/); assert.equal((await get(p, 'findings', x.f)).producer.code, FARM);
    await p.fill('[data-move-reason]', 'Se registró en la hacienda vecina'); await p.click('[data-move-save]'); await p.waitForSelector('.vc-sheet [data-r="1"]'); await p.click('.vc-sheet [data-r="1"]'); await p.waitForFunction(() => !document.querySelector('[data-move]'));
    const f = await get(p, 'findings', x.f), r = await get(p, 'followups', x.r), a = await get(p, 'photos', x.p1), b = await get(p, 'photos', x.p2); assert.equal(f.producer.code, o.code); assert.equal(f.producerCode, o.code); assert.equal(f.visitId ?? null, null); assert.equal(f.revisions.at(-1).reason, 'Se registró en la hacienda vecina'); assert.equal(a.producer.code, o.code); assert.equal(r.producerCode, FARM); assert.equal(r.findingId ?? null, null); assert.equal(r.visitId, x.v); assert.equal(b.producer.code, FARM); assert.deepEqual(f.gps, before[x.f].gps); assert.deepEqual(await shas(p, [x.p1, x.p2]), h0); assert.deepEqual(await totals(p), t0);
    const [there, here] = await run(p, async (imp, [id, a, b]) => { const e = await (await imp('model.js')).everything(); const f = e.findings.find(f => f.id === id); return [f?.producer?.code === a, f?.producer?.code === b]; }, [x.f, o.code, FARM]); assert.deepEqual([there, here], [true, false]);
  });
  await ctx.close();
}

/* ---------- Visita formal ---------- */
async function visita(browser) {
  const {ctx, p} = await open(browser), x = await scene(p, {closed: true}), h0 = await shas(p, [x.p1, x.p2]), t0 = await totals(p);
  await check('Quitar una suerte de la visita: pregunta por su hallazgo y permite reasignarlo o sacarlo', async () => {
    await go(p, '#/visita/' + x.v, '[data-move-open]'); await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); await pickLots(p, [x.lots[0]]); assert.equal(await p.locator('[data-map]').count(), 1); assert.equal(await p.isDisabled('[data-move-save]'), true); await shot(p, 'visita-quitar-suerte');
    await p.selectOption('[data-map]', 'desvincular'); await p.click('[data-move-save]'); await p.waitForFunction(() => !document.querySelector('[data-move]')); const g = await get(p, 'findings', x.g), v = await get(p, 'visits', x.v); assert.deepEqual(v.lotKeys, [x.lots[0]]); assert.equal(g.visitId ?? null, null); assert.equal(g.lotKey, x.lots[1]); assert.equal(v.revisions.at(-1).afterClose, true); assert.equal(v.status, 'cerrada');
  });
  await check('Agregar una suerte (la lista sale del Maestro) y pasar a finca completa', async () => {
    await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); assert.ok(await p.locator('[data-move-lot]').count() > 2, 'ofrece las suertes no visitadas'); await pickLots(p, [x.lots[0], x.lots[2]]); await p.click('[data-move-save]'); await p.waitForFunction(() => !document.querySelector('[data-move]')); let v = await get(p, 'visits', x.v); assert.deepEqual(v.lotKeys, [x.lots[0], x.lots[2]]); assert.ok(JSON.stringify(v.masterSnapshot).includes(x.lots[2].split('|')[1]));
    await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); await pickLots(p, []); assert.equal(await p.locator('[data-map]').count(), 0); await p.click('[data-move-save]'); await p.waitForFunction(() => !document.querySelector('[data-move]')); v = await get(p, 'visits', x.v); assert.equal(v.scope, 'finca');
  });
  await check('Visita entera en la finca equivocada: se mueve con todo lo suyo, sin romper vínculos ni bytes', async () => {
    const o = await otherFarm(p); await p.click('[data-move-open]'); await p.waitForSelector('[data-move]'); await changeFarm(p, o); await pickLots(p, [o.lots[0]]); for (const s of await p.locator('[data-map]').all()) await s.selectOption(o.lots[0]); await p.fill('[data-move-reason]', 'Visita cargada a otro productor'); await p.click('[data-move-save]'); await p.click('.vc-sheet [data-r="1"]'); await p.waitForFunction(() => !document.querySelector('[data-move]'));
    const v = await get(p, 'visits', x.v); assert.equal(v.producer.code, o.code); assert.deepEqual(v.lotKeys, [o.lots[0]]); assert.ok(v.masterSnapshotOriginal, 'la instantánea original queda en el teléfono'); for (const [st, id] of [['findings', x.f], ['followups', x.r], ['photos', x.p1], ['photos', x.p2]]) { const r = await get(p, st, id); assert.equal(r.producer.code, o.code); assert.equal(r.visitId, x.v); assert.equal(r.lotKey, o.lots[0]); } assert.equal((await get(p, 'findings', x.g)).producer.code, FARM, 'el que ya había salido no se toca'); assert.deepEqual(await shas(p, [x.p1, x.p2]), h0); assert.deepEqual(await totals(p), t0);
  });
  await check('Corregir notas, fecha y técnico de una visita cerrada; sin cambios no se escribe', async () => {
    const r0 = (await get(p, 'visits', x.v)).rev; await p.locator('[data-g="notes"]').evaluate(e => e.closest('details')?.setAttribute('open', '')); await p.fill('[data-g="notes"]', 'Nota corregida'); await p.fill('[data-reason]', 'Faltaba un dato'); await p.click('[data-save-general]'); await p.waitForFunction(() => /Corrección guardada/.test(document.body.innerText)); let v = await get(p, 'visits', x.v); assert.equal(v.general.notes, 'Nota corregida'); assert.equal(v.rev, r0 + 1); assert.equal(v.revisions.at(-1).reason, 'Faltaba un dato');
    await p.waitForTimeout(400); await p.locator('[data-save-general]').evaluate(e => e.click()); await p.waitForFunction(() => /Sin cambios/.test(document.body.innerText)); v = await get(p, 'visits', x.v); assert.equal(v.rev, r0 + 1);
  });
  await check('Informe de la visita: anota la corrección, dónde estaba y el motivo', async () => { const h = await run(p, async (imp, id) => { const s = await imp('store.js'), R = await imp('reports.js'), v = await s.get('visits', id), f = (await s.all('findings')).filter(x => x.visitId === id); return R.visitReportHtml({visit: v, findings: f, followups: [], photos: []}); }, x.v); assert.match(h, /Ubicación corregida el/); assert.match(h, /Motivo: Visita cargada a otro productor/); });
  await ctx.close();
}

/* ---------- Editor ---------- */
async function editor(browser) {
  const {ctx, p} = await open(browser);
  const mk = (kind, text, extra = {}) => run(p, async (imp, [kind, text, extra]) => { const M = await imp('model.js'), s = await imp('store.js'), {reader} = await (await imp('maestro.js')).maestro(); await s.setSetting('author', 'Técnico QA'); const c = await M.contextFor('993', reader.lotsOf('993')[0].key), f = await M.createFollowup({kind, context: c, text, extra}); await s.update('followups', f.id, x => ({...x, createdAt: '2026-12-01T15:00:00.000Z'})); return f.id; }, [kind, text, extra]);
  const edit = async id => { await go(p, '#/seguimiento/' + id, '[data-edit-open]'); await p.click('[data-edit-open]'); await p.waitForSelector('.vc-editform'); await p.waitForTimeout(150); };
  const save = async id => { await p.click('[data-save]'); await p.waitForFunction(id => location.hash === '#/seguimiento/' + id && !document.querySelector('.vc-editform'), id); };
  const cases = [['recomendacion', {priority: 'Alta', responsible: 'QA'}, async () => { await p.fill('[data-e="responsible"]', 'Otro responsable'); }, r => assert.equal(r.responsible, 'Otro responsable')],
    ['compromiso', {dueDate: '2026-12-30', responsible: 'QA'}, async () => { await p.fill('[data-e="dueDate"]', '2027-01-05'); }, r => assert.equal(r.dueDate, '2027-01-05')],
    ['atencion', {medium: 'Oficina', agreements: 'Acuerdo'}, async () => { await p.fill('[data-e="agreements"]', 'Acuerdo corregido'); await p.fill('[data-e="participants"]', 'Encargado QA'); }, r => { assert.equal(r.agreements, 'Acuerdo corregido'); assert.equal(r.participants, 'Encargado QA'); }],
    ['solicitud', {category: 'fertilizantes', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq', area: null, notes: 'nota oculta'}, {type: 'topografia', name: 'Levantamiento', quantity: 3, unit: 'rollo raro', area: null}]}, async () => { await p.locator('[data-item="0"] [data-i="quantity"]').fill('12'); }, r => { assert.equal(r.items[0].quantity, 12); assert.equal(r.items[0].notes, 'nota oculta', 'lo que el formulario no muestra se conserva'); assert.equal(r.items[1].unit, 'rollo raro'); assert.equal(r.items[1].type, 'topografia'); }]];
  for (const [kind, extra, change, verify] of cases) await check(`Editar ${kind}: mismo registro, historial con antes y después`, async () => {
    const id = await mk(kind, 'Texto original de ' + kind, extra), a = await get(p, 'followups', id), t = await totals(p); await edit(id); assert.equal(await p.inputValue('[data-e="text"]'), a.text);
    if (kind === 'solicitud') await shot(p, 'editar-solicitud', {fullPage: true}); await p.fill('[data-e="text"]', 'Texto corregido'); await change(); await p.fill('[data-reason]', 'Dato mal escrito'); await save(id);
    const b = await get(p, 'followups', id); assert.equal(b.text, 'Texto corregido'); verify(b); assert.equal(b.id, a.id); assert.equal(b.rev, a.rev + 1); assert.equal(b.createdAt, a.createdAt); assert.equal(b.state, a.state); assert.equal(b.revisions.at(-1).previous.text, a.text); assert.equal(b.revisions.at(-1).reason, 'Dato mal escrito'); assert.deepEqual(await totals(p), t);
    await p.click('[data-changes] > summary'); assert.match(await p.innerText('[data-changes]'), /Antes[\s\S]*Texto original[\s\S]*Después[\s\S]*Texto corregido[\s\S]*Motivo/);
    await edit(id); await save(id); assert.equal((await get(p, 'followups', id)).rev, b.rev, 'abrir y guardar sin cambios no escribe');
  });
  await check('Borrador de edición: salir a medias y volver conserva lo escrito; el registro no cambia hasta guardar', async () => {
    const id = await mk('compromiso', 'Original'); await edit(id); await p.fill('[data-e="text"]', 'A medias'); await p.waitForTimeout(350); await p.reload(); await ready(p); await p.waitForSelector('.vc-editform'); assert.equal(await p.inputValue('[data-e="text"]'), 'A medias'); assert.equal((await get(p, 'followups', id)).text, 'Original'); await save(id); assert.equal((await get(p, 'followups', id)).text, 'A medias');
  });
  await check('Un concepto con reserva vigente no se puede quitar ni renombrar sin corregir la reserva', async () => {
    const id = await mk('solicitud', 'Fertilizante', {category: 'fertilizantes', items: [{type: 'fertilizantes', name: 'UREA', quantity: 10, unit: 'qq'}]}); await run(p, async (imp, id) => { await (await imp('model.js')).addReservation(id, {number: '77', items: [{name: 'UREA', unit: 'qq', quantity: 5}]}); }, id); const r0 = (await get(p, 'followups', id)).rev; await edit(id); await p.locator('[data-item="0"] [data-i="name"]').fill('POTASIO'); await p.click('[data-save]'); await p.waitForTimeout(250); assert.match(await toastText(p), /reserva vigente/); assert.equal((await get(p, 'followups', id)).rev, r0);
  });
  await check('Cambiar la categoría de un hallazgo conserva la observación y los detalles anteriores', async () => {
    const x = await scene(p); await run(p, async (imp, id) => { await (await imp('store.js')).update('findings', id, c => ({...c, details: {altura: 'dato previo'}})); }, x.f); await go(p, '#/registrar?hallazgo=' + x.f, '[data-fcat]'); await p.locator('[data-fcat]').evaluate(e => { e.closest('details').open = true; }); await p.selectOption('[data-fcat]', 'plagas'); await p.waitForTimeout(600); const f = await get(p, 'findings', x.f); assert.equal(f.category, 'plagas'); assert.equal(f.observation, 'Presencia de malezas en la cabecera'); assert.equal(f.details.altura, 'dato previo'); assert.equal(f.revisions.at(-1).previous.category, 'malezas');
  });
  await ctx.close();
}

/* ---------- Textos largos ---------- */
async function textos(browser) {
  const {ctx, p} = await open(browser), x = await scene(p), long = Array.from({length: 40}, (_, i) => `Línea ${i + 1}: observación detallada de campo, con <etiquetas> & signos.`).join('\n'); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const clip = () => p.evaluate(() => navigator.clipboard.readText());
  await check('Leer: plegado con «Ver completo» y «Copiar» exactos', async () => { await run(p, async (imp, [id, t]) => { await (await imp('store.js')).update('findings', id, c => ({...c, observation: t})); }, [x.f, long]); await go(p, '#/hallazgo/' + x.f, '[data-long-open]'); await p.bringToFront(); await shot(p, 'texto-plegado'); await p.locator('[data-long-copy]').first().click(); await p.waitForTimeout(200); assert.equal(await clip(), long); await p.locator('[data-long-open]').first().click(); assert.equal(await p.locator('[data-long-full]').evaluate(e => e.textContent), long); await p.click('.vc-sheet [data-close]:visible >> nth=-1'); await p.waitForTimeout(250); });
  await check('Escribir en grande: refleja cada tecla, se autoguarda y queda como un solo cambio en el historial', async () => {
    await go(p, '#/registrar?hallazgo=' + x.f, '[data-f="observation"]'); await p.locator('.vc-field:has([data-f="observation"]) [data-area-big]').click(); await p.waitForSelector('[data-big]'); assert.equal(await p.inputValue('[data-big]'), long); await p.waitForTimeout(150); await p.locator('[data-big]').press('End'); await p.locator('[data-big]').pressSequentially(' Escrito en el editor ampliado, letra por letra.', {delay: 25}); await shot(p, 'texto-ampliado'); assert.match(await p.inputValue('[data-f="observation"]'), /letra por letra\.$/); await p.waitForTimeout(700); await p.click('.vc-sheet [data-close]:has-text("Listo")'); await p.waitForTimeout(700);
    const f = await get(p, 'findings', x.f); assert.match(f.observation, /letra por letra\.$/); assert.equal((f.revisions || []).length, 1); assert.equal(f.revisions[0].previous.observation, long); await p.locator('.vc-field:has([data-f="observation"]) [data-area-copy]').click(); await p.waitForTimeout(150); assert.equal(await clip(), f.observation);
  });
  await check('Todos los cuadros de texto de los formularios se pueden ampliar y copiar; objetivos táctiles y sin desborde', async () => {
    const bad = []; for (const h of ['#/registrar?hallazgo=' + x.f, '#/solicitud/nueva?finca=993', '#/atencion/nueva?finca=993', '#/seguimiento/nuevo?tipo=compromiso&finca=993', '#/editar/' + x.r, '#/visita/' + x.v, '#/seguimiento/' + x.r]) { await go(p, h, 'main textarea, .vc-card textarea'); const r = await p.evaluate(() => ({n: [...document.querySelectorAll('textarea')].filter(a => !a.nextElementSibling?.matches('.vc-areatools')).length, of: document.documentElement.scrollWidth - innerWidth})); if (r.n || r.of > 0) bad.push(h + ' ' + JSON.stringify(r)); } assert.deepEqual(bad, []);
  });
  await check('Texto que pasaría el límite del servidor: se avisa y lo escrito sigue en pantalla', async () => { await go(p, '#/editar/' + x.r, '.vc-editform'); const big = 'á'.repeat(30000); await p.fill('[data-e="notes"]', big); await p.click('[data-save]'); await p.waitForTimeout(400); assert.match(await toastText(p), /demasiado grande/); assert.equal((await p.inputValue('[data-e="notes"]')).length, 30000); });
  await ctx.close();
}

/* ---------- Edición simultánea en el teléfono ---------- */
async function simultanea(browser) {
  const {ctx, p} = await open(browser), x = await scene(p), other = (id, patch, st = 'findings') => run(p, async (imp, [st, id, patch]) => { await (await imp('store.js')).update(st, id, c => ({...c, ...patch, updatedAt: new Date().toISOString(), rev: c.rev + 1})); }, [st, id, patch]);
  const form = async () => { await go(p, '#/inicio'); await go(p, '#/registrar?hallazgo=' + x.f, '[data-f="observation"]'); await p.waitForTimeout(150); };
  await check('Cambios en campos distintos: se unen solos y no se pierde una letra', async () => {
    await form(); await p.locator('[data-f="observation"]').fill('Lo que escribo yo'); await other(x.f, {diagnosis: 'Lo que escribió otro equipo'}); await p.waitForTimeout(900); const f = await get(p, 'findings', x.f); assert.deepEqual([f.observation, f.diagnosis], ['Lo que escribo yo', 'Lo que escribió otro equipo']); assert.equal(await p.inputValue('[data-f="observation"]'), 'Lo que escribo yo'); assert.equal(await p.inputValue('[data-f="diagnosis"]'), 'Lo que escribió otro equipo');
  });
  await check('Una sola persona editando: ningún aviso de unión y el cuadro no se vuelve a crear mientras se escribe', async () => {
    const y = await scene(p); await go(p, '#/inicio'); await go(p, '#/registrar?hallazgo=' + y.f, '[data-f="observation"]'); await p.waitForTimeout(4500); await p.evaluate(() => { document.querySelector('[data-f="observation"]').__qa = 1; const t = document.querySelector('#toast'); if (t) t.textContent = ''; }); await p.fill('[data-f="observation"]', 'Solo yo'); await p.waitForTimeout(900); await p.locator('[data-f="diagnosis"]').focus(); await p.waitForTimeout(700); assert.equal((await get(p, 'findings', y.f)).observation, 'Solo yo'); assert.equal(await p.evaluate(() => document.querySelector('[data-f="observation"]').__qa), 1); assert.doesNotMatch(await p.evaluate(() => document.querySelector('#toast')?.innerText || ''), /unieron/);
  });
  for (const [c, want] of [['mine', /^Mío$/], ['theirs', /^De otro$/], ['both', /^De otro\n\nMío$/]]) await check(`Mismo campo cambiado por los dos: se comparan y se elige («${c}»); la otra versión queda en el historial`, async () => {
    await run(p, async (imp, id) => { await (await imp('store.js')).update('findings', id, c => ({...c, observation: 'Base', rev: c.rev + 1})); }, x.f); await form(); await p.fill('[data-f="observation"]', 'Mío'); await other(x.f, {observation: 'De otro'}); await p.waitForSelector('[data-compare]'); if (c === 'mine') await shot(p, 'comparar-versiones'); assert.match(await p.innerText('[data-compare]'), /Mío[\s\S]*De otro/); await p.locator(`[data-compare] input[value="${c}"]`).check(); await p.click('[data-cmp-ok]'); await p.waitForTimeout(500);
    const f = await get(p, 'findings', x.f); assert.match(f.observation, want); assert.equal(await p.inputValue('[data-f="observation"]'), f.observation); if (c !== 'both') assert.equal(f.revisions.at(-1).previous.observation ?? f.revisions.at(-2).previous.observation, c === 'mine' ? 'De otro' : 'Mío');
  });
  await check('«Volver sin guardar»: lo escrito sigue en pantalla y nada se sobrescribe', async () => {
    await run(p, async (imp, id) => { await (await imp('store.js')).update('findings', id, c => ({...c, observation: 'Base 2', rev: c.rev + 1})); }, x.f); await form(); await p.fill('[data-f="observation"]', 'Sigo aquí'); await other(x.f, {observation: 'Otro 2'}); await p.waitForSelector('[data-compare]'); await p.click('[data-compare] .vc-row-actions [data-close]'); await p.waitForTimeout(900); assert.equal(await p.locator('[data-compare]').count(), 0, 'no vuelve a preguntar hasta que se escriba otra vez'); assert.equal(await p.inputValue('[data-f="observation"]'), 'Sigo aquí'); assert.equal((await get(p, 'findings', x.f)).observation, 'Otro 2');
    await go(p, '#/inicio'); await p.waitForTimeout(500); const f = await get(p, 'findings', x.f); assert.equal(f.observation, 'Sigo aquí', 'al salir se guarda lo escrito'); assert.ok(f.revisions.some(r => r.kind === 'edicion-simultanea' && r.previous.observation === 'Otro 2'), 'y la otra versión queda en el historial');
  });
  await check('Cambiar de pantalla con la comparación abierta: se llega a la pantalla elegida y no se pierde nada', async () => {
    await run(p, async (imp, id) => { await (await imp('store.js')).update('findings', id, c => ({...c, observation: 'Base 4', rev: c.rev + 1})); }, x.f); await form(); await p.fill('[data-f="observation"]', 'Me voy'); await other(x.f, {observation: 'Otro 4'}); await p.waitForSelector('[data-compare]'); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = '#/datos'; }); await p.waitForSelector('[data-sync-card]'); await p.waitForTimeout(400); assert.equal(await p.locator('.vc-sheet').count(), 0); const f = await get(p, 'findings', x.f); assert.equal(f.observation, 'Me voy'); assert.ok(f.revisions.some(v => v.previous.observation === 'Otro 4'));
  });
  await check('Actualizar la app con la comparación abierta: no se queda esperando y guarda lo escrito', async () => {
    await run(p, async (imp, id) => { await (await imp('store.js')).update('findings', id, c => ({...c, observation: 'Base 3', rev: c.rev + 1})); }, x.f); await form(); await p.fill('[data-f="observation"]', 'Antes de actualizar'); await other(x.f, {observation: 'Otro 3'}); await p.waitForSelector('[data-compare]');
    const r = await p.evaluate(() => Promise.race([window.CASUR_MODULE_BRIDGE.checkpoint({reason: 'pwa-update'}), new Promise(r => setTimeout(() => r({ok: false, status: 'colgado'}), 4000))])); assert.equal(r.ok, true, JSON.stringify(r)); const f = await get(p, 'findings', x.f); assert.equal(f.observation, 'Antes de actualizar'); assert.ok(f.revisions.some(v => v.previous.observation === 'Otro 3'));
  });
  await check('Editor de recomendación: otra ventana la cambió; se une o se compara', async () => {
    await go(p, '#/editar/' + x.r, '.vc-editform'); await p.fill('[data-e="text"]', 'Texto mío'); await other(x.r, {responsible: 'Otro equipo', text: 'Texto ajeno'}, 'followups'); await p.click('[data-save]'); await p.waitForSelector('[data-compare]'); await p.click('[data-cmp-ok]'); await p.waitForFunction(() => !document.querySelector('.vc-editform')); const r = await get(p, 'followups', x.r); assert.deepEqual([r.text, r.responsible], ['Texto mío', 'Otro equipo']); assert.ok(r.revisions.some(v => v.previous.text === 'Texto ajeno'));
  });
  await check('Copia de emergencia: tras un cierre inesperado no pisa la suerte corregida mientras tanto', async () => {
    await go(p, '#/inicio'); await run(p, async (imp, id) => { const s = await imp('store.js'), M = await imp('model.js'), f = await s.get('findings', id); s.keepPending(id, {observation: 'Rescatado', lotKey: 'vieja', base: Object.fromEntries(M.EDITABLE.findings.map(k => [k, f[k] ?? null]))}); }, x.f); await run(p, async (imp, [id, to]) => { await (await imp('model.js')).correctLocation('findings', id, {farmCode: '993', lotKeys: [to]}); }, [x.f, x.lots[3]]);
    await p.goto('about:blank'); await p.goto(V + '#/inicio'); await ready(p); await p.click('.vc-toast button:has-text("Recuperar")'); await p.waitForTimeout(600); const f = await get(p, 'findings', x.f); assert.deepEqual([f.observation, f.lotKey], ['Rescatado', x.lots[3]]);
  });
  await ctx.close();
}

/* ---------- Conflicto entre dos teléfonos (servidor simulado) ---------- */
async function conflicto(browser) {
  const db = new Map(); let seq = 0; const route = async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === '/auth/login') return r.fulfill({json: {token: 't', refreshToken: 'r', expiresAt: '2030-01-01T00:00:00.000Z', environment: 'pruebas', user: {id: 'u-qa', name: 'QA', role: 'tecnico'}}});
    if (u.pathname === '/v1/changes' && m === 'GET') { const s = +u.searchParams.get('since') || 0, l = [...db.values()].filter(c => c.seq > s).sort((a, b) => a.seq - b.seq); return r.fulfill({json: {changes: l, cursor: Math.max(s, ...l.map(c => c.seq)), hasMore: false}}); }
    if (u.pathname === '/v1/changes') { const x = JSON.parse(r.request().postData()); return r.fulfill({json: {results: x.changes.map(c => { const k = c.store + ':' + c.id, cur = db.get(k); if (cur && (c.baseRev ?? 0) !== cur.rev) return {store: c.store, id: c.id, status: 'conflict', remoteRev: cur.rev, remote: cur.data}; db.set(k, {store: c.store, id: c.id, rev: c.rev, seq: ++seq, data: c.data}); return {store: c.store, id: c.id, status: 'ok', remoteRev: c.rev}; })}}); }
    if (u.pathname.startsWith('/v1/blobs/')) return r.fulfill({status: m === 'GET' ? 404 : 200, body: ''}); return r.fulfill({json: {}}); };
  const [A, B] = [await open(browser, {route}), await open(browser, {route})], sync = p => run(p, async imp => { const Y = await imp('sync.js'), s = await imp('store.js'), o = await s.all('outbox'); await s.putMany(o.map(x => ['outbox', {...x, nextAt: 0}]), {fromSync: true}); await Y.syncNow(); await Y.syncNow(); });
  for (const {p} of [A, B]) await run(p, async imp => { await (await imp('store.js')).setSetting('author', 'QA'); await (await imp('sync.js')).login('https://visitas.test', 'qa', 'x'); });
  const x = await scene(A.p); await sync(A.p); await sync(B.p);
  const edit = (p, patch) => run(p, async (imp, [id, patch]) => { const M = await imp('model.js'), f = await (await imp('store.js')).get('findings', id); await M.saveFinding({...f, ...patch}, f.rev); }, [x.f, patch]);
  const clash = async (a, b) => { await edit(A.p, a); await sync(A.p); await edit(B.p, b); await sync(B.p); await go(B.p, '#/inicio'); await go(B.p, '#/datos', '[data-resolve]'); };
  await check('Dos teléfonos editan lo mismo: «Comparar y elegir» une los textos y los dos quedan iguales', async () => {
    await clash({observation: 'Del teléfono A', diagnosis: 'Solo A'}, {observation: 'Del teléfono B'}); await B.p.click('[data-choice="merge"]'); await B.p.waitForSelector('[data-compare]'); assert.match(await B.p.innerText('[data-compare]'), /En este teléfono[\s\S]*Del teléfono B[\s\S]*En el servidor[\s\S]*Del teléfono A/); await shot(B.p, 'conflicto-comparar'); await B.p.locator('[data-cmp="observation"] input[value="both"]').check(); await B.p.locator('[data-cmp="diagnosis"] input[value="theirs"]').check(); await B.p.click('[data-cmp-ok]'); await B.p.waitForFunction(() => !document.querySelector('[data-resolve]')); await sync(B.p); await sync(A.p);
    const [a, b] = [await get(A.p, 'findings', x.f), await get(B.p, 'findings', x.f)]; assert.equal(b.observation, 'Del teléfono A\n\nDel teléfono B'); assert.equal(b.diagnosis, 'Solo A'); assert.deepEqual(a, b);
  });
  for (const [choice, now, kept] of [['mine', 'B2', 'A2'], ['server', 'A3', 'B3']]) await check(`Botón rápido «${choice}»: la versión que no queda se conserva en el historial`, async () => {
    const k = choice === 'mine' ? '2' : '3'; await clash({observation: 'A' + k}, {observation: 'B' + k}); await B.p.click(`[data-choice="${choice}"]`); await B.p.waitForFunction(() => !document.querySelector('[data-resolve]')); await sync(B.p); await sync(A.p); const [a, b] = [await get(A.p, 'findings', x.f), await get(B.p, 'findings', x.f)]; assert.equal(b.observation, now); assert.equal(a.observation, now); assert.ok(b.revisions.some(r => r.previous.observation === kept)); });
  await check('Corregir la ubicación en un teléfono llega al otro: misma suerte, mismo id, sin duplicados', async () => {
    const t = await totals(B.p); await run(A.p, async (imp, [id, to]) => { const M = await imp('model.js'), E = await imp('edits.js'), d = await M.allData(), rec = d.findings.find(r => r.id === id); await M.correctLocation('findings', id, {farmCode: '993', lotKeys: [to]}, {selected: new Set(E.dependents('findings', rec, d).map(c => c.store + ':' + c.rec.id))}); }, [x.f, x.lots[3]]); await sync(A.p); await sync(B.p); for (const [st, id] of [['findings', x.f], ['followups', x.r], ['photos', x.p1], ['photos', x.p2]]) assert.equal((await get(B.p, st, id)).lotKey, x.lots[3], st); assert.deepEqual(await totals(B.p), t); for (const {data} of db.values()) assert.ok(!('masterSnapshotOriginal' in data) && !('blob' in data));
  });
  await A.ctx.close(); await B.ctx.close();
}

/* ---------- Reservas y entregas ---------- */
async function soportes(browser) {
  const {ctx, p} = await open(browser), id = await run(p, async imp => { const M = await imp('model.js'), s = await imp('store.js'), {reader} = await (await imp('maestro.js')).maestro(); await s.setSetting('author', 'Técnico QA'); const f = await M.createFollowup({kind: 'solicitud', context: await M.contextFor('993', reader.lotsOf('993')[0].key), text: 'Fertilizante', extra: {category: 'fertilizantes', items: [{type: 'fertilizantes', name: 'UREA', quantity: 20, unit: 'qq'}]}}); await M.addReservation(f.id, {number: '45120', items: [{name: 'UREA', unit: 'qq', quantity: 10}]}); const r = (await s.get('followups', f.id)).reservations[0]; await M.addDelivery(f.id, r.id, {items: [{name: 'UREA', unit: 'qq', quantity: 4}]}); return f.id; });
  const res = async () => (await get(p, 'followups', id)).reservations[0], cell = () => p.locator('[data-supply] dd').allInnerTexts();
  await go(p, '#/seguimiento/' + id, '[data-res-edit]');
  await check('Corregir una reserva: motivo obligatorio y nunca menos de lo entregado', async () => {
    await p.click('[data-res-edit]'); await p.fill('[data-fix-number]', '45121'); await p.fill('[data-fix-q="0"]', '3'); await p.click('[data-fix-save]'); assert.match(await toastText(p), /motivo/); await p.fill('.vc-sheet [data-why]', 'Número mal digitado'); await p.click('[data-fix-save]'); await p.waitForTimeout(250); assert.match(await toastText(p), /ya se entregaron 4/); await p.fill('[data-fix-q="0"]', '8'); await shot(p, 'corregir-reserva'); await p.click('[data-fix-save]'); await p.waitForFunction(() => !document.querySelector('.vc-sheet')); const r = await res(); assert.equal(r.number, '45121'); assert.equal(r.items[0].quantity, 8); assert.equal(r.revisions[0].previous.number, '45120'); await p.waitForFunction(() => /Corregida el[\s\S]*Número mal digitado[\s\S]*45120/.test(document.querySelector('[data-res]')?.innerText || ''));
  });
  await check('Corregir una entrega: no supera lo reservado; los saldos se recalculan', async () => {
    await p.click('[data-dlv-edit]'); await p.fill('.vc-sheet [data-why]', 'Eran cinco'); await p.fill('[data-fix-q="0"]', '9'); await p.click('[data-fix-save]'); await p.waitForTimeout(250); assert.match(await toastText(p), /quedan 8/); await p.fill('[data-fix-q="0"]', '5'); await p.click('[data-fix-save]'); await p.waitForFunction(() => !document.querySelector('.vc-sheet')); await p.waitForFunction(() => document.querySelectorAll('[data-supply] dd')[2]?.innerText === '5 qq'); assert.deepEqual((await cell()).slice(0, 3), ['20 qq', '8 qq', '5 qq']);
  });
  await check('Anular una entrega: con motivo, deja de contar y sigue a la vista', async () => {
    await p.click('[data-dlv-annul]'); await p.fill('.vc-sheet [data-why]', 'No se retiró'); await p.click('[data-why-ok]'); await p.waitForSelector('[data-voided]'); assert.deepEqual((await cell()).slice(0, 3), ['20 qq', '8 qq', '0 qq']); assert.match(await p.innerText('[data-voided]'), /anulada[\s\S]*No se retiró/); const r = await res(); assert.equal(r.deliveries.length, 1); assert.ok(r.deliveries[0].removedAt); await p.locator('[data-res]').scrollIntoViewIfNeeded(); await shot(p, 'entrega-anulada');
  });
  await ctx.close();
}

(async () => {
  const F = {ubicacion, visita, editor, textos, simultanea, conflicto, soportes}, names = only ? only.split(',') : Object.keys(F), browser = await chromium.launch(), queue = [...names];
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) { const k = queue.shift(); await F[k](browser).catch(e => { results.push(['FAIL', k, first(e)]); console.log('FAIL · sección ' + k + ' · ' + first(e)); }); } }));
  await check('Sin errores de página', async () => assert.deepEqual([...new Set(pageErrors)], []));
  await browser.close(); fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1));
  const ok = results.filter(r => r[0] === 'PASS').length; console.log(`${ok}/${results.length} PASS`); process.exit(ok === results.length ? 0 : 1);
})();
