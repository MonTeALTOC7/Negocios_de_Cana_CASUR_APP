// UX05 F5 · informes en PDF y Excel: los mismos totales e identificadores en pantalla, PDF y Excel. Datos sintéticos; sin servidor.
// Uso: node tools/qa-visitas-f5.cjs BASE_URL OUT_DIR [secciones: paridad,documentos,fotos,sinred]. Necesita poppler y python3 con openpyxl.
const {chromium} = require('playwright'), assert = require('assert/strict'), fs = require('fs'), path = require('path'), cp = require('child_process');
const [base, out, only] = process.argv.slice(2); if (!base || !out) throw Error('Uso: node tools/qa-visitas-f5.cjs BASE_URL OUT_DIR [secciones]');
fs.mkdirSync(out, {recursive: true}); const V = new URL('modules/visitas/', base).href, results = [], pageErrors = [];
const first = e => String(e?.message || e).split('\n').filter(Boolean).slice(0, 5).join(' ').slice(0, 800);
async function check(name, fn) { try { const n = await fn(); results.push(['PASS', name]); console.log('PASS · ' + name + (n ? ' · ' + n : '')); } catch (e) { results.push(['FAIL', name, first(e)]); console.log('FAIL · ' + name + ' · ' + first(e)); } }
async function open(browser, o = {}) {
  const ctx = await browser.newContext({viewport: {width: 1100, height: 900}, locale: 'es-NI', serviceWorkers: 'block', acceptDownloads: true, ...o}), p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => pageErrors.push(String(e?.message ?? e)));
  p.reqs = []; p.on('request', r => p.reqs.push(r.method() + ' ' + r.url())); await p.addInitScript(() => { window.__shared = []; navigator.canShare = d => !!d.files?.length; navigator.share = async d => { if (!navigator.userActivation.isActive) throw new DOMException('sin toque', 'NotAllowedError'); window.__shared.push(d.files.map(f => [f.name, f.type, f.size])); }; });
  await p.goto(V + '#/inicio'); await p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 60000}); return {ctx, p};
}
const run = (p, body, arg) => p.evaluate(async ([src, arg]) => { const imp = f => import(new URL('js/' + f, location.href).href); return (0, eval)('(' + src + ')')(imp, arg); }, [body.toString(), arg]);
async function go(p, hash, css = '.vc-report') { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForFunction(h => location.hash.startsWith(h.split('?')[0].slice(0, 20)), hash); await p.waitForSelector(css); await p.waitForTimeout(500); }
/** Datos de dos fincas con todo lo que un informe puede llevar. Fechas relativas a hoy. */
const seed = (p, photosN = 2) => run(p, async (imp, photosN) => {
  const M = await imp('model.js'), s = await imp('store.js'), P = await imp('photos.js'), dt = await imp('dates.js'), {reader} = await (await imp('maestro.js')).maestro(); await s.setSetting('author', 'Ana López');
  const hoy = dt.civilToday(), ago = n => dt.civilAddDays(hoy, -n), at = (n, h = '14:00:00') => `${ago(n)}T${h}.000Z`, farms = ['993', (reader.farms?.() || []).map(f => f.code).find(c => c !== '993' && reader.lotsOf(c).length > 2)].filter(Boolean), lots = c => reader.lotsOf(c).filter(r => r.state.presence !== 'absent').map(r => r.key);
  const c = new OffscreenCanvas(1600, 1200), x = c.getContext('2d'), out = {hoy, from: ago(20), visits: [], findings: [], farms}; let k = 0;
  const photo = async (o, when, cap) => { x.fillStyle = `hsl(${90 + k * 7 % 60} 40% ${35 + k % 4 * 5}%)`; x.fillRect(0, 0, 1600, 1200); x.fillStyle = '#fff'; x.font = '90px sans-serif'; x.fillText('Foto sintética ' + ++k, 80, 160); const {record} = await P.createPhotoRecord(new File([await c.convertToBlob({type: 'image/jpeg', quality: .85})], `F${k}.jpg`, {type: 'image/jpeg'}), {source: 'gallery', author: 'Ana López', ...o}); Object.assign(record, {takenAt: when, caption: cap || ''}); await s.put('photos', record); return record; };
  for (const [i, code] of farms.entries()) {
    const L = lots(code), v = await M.createVisit({farmCode: code, lotKeys: L.slice(0, 2), startedAt: at(6 + i), notes: 'Recorrido con humedad adecuada & «buen» estado <general>', condition: 'normal'}); out.visits.push(v.id);
    await s.update('visits', v.id, r => ({...r, observationList: [{id: 'o' + i, text: 'Riego desuniforme en la cabecera', condition: 'preventiva', lotKey: L[1], at: at(6 + i), by: 'Ana López'}]}));
    const f = await M.createFinding({visit: v, lotKey: L[0], categoryId: 'malezas', observation: 'Coyolillo en el entresurco', observedAt: at(6 + i, '15:10:00')}); await s.update('findings', f.id, r => ({...r, diagnosis: 'Falla del preemergente ' + code}));
    const g = await M.createFinding({visit: v, lotKey: L[1], categoryId: 'riego', observation: 'Fuga en hidrante', observedAt: at(6 + i, '15:40:00')}); out.findings.push(f.id, g.id);
    const ctx = await M.contextFor(code, L[0]), campo = await M.createFinding({context: ctx, categoryId: 'plagas', observation: 'Barrenador en entrenudos', observedAt: at(3)}); out.findings.push(campo.id);
    await M.createFollowup({kind: 'recomendacion', visit: v, finding: f, text: 'Aplicar herbicida en franjas'}); const old = await M.createFollowup({kind: 'recomendacion', context: ctx, lotKey: L[0], text: 'Recomendación anterior al período'}); await s.update('followups', old.id, r => ({...r, createdAt: at(60), history: (r.history || []).map(h => ({...h, at: at(60)}))}));
    const com = await M.createFollowup({kind: 'compromiso', context: ctx, lotKeys: L.slice(0, 3), text: 'Limpiar rondas', extra: {dueDate: ago(i ? -5 : 2), responsible: 'Carlos Pérez'}}); out.commitment ??= com.id;
    const att = await M.createFollowup({kind: 'atencion', context: ctx, text: 'Consulta por fertilización', extra: {medium: 'WhatsApp', attendedAt: at(4), agreements: 'Enviar plan el lunes'}}); out.attention ??= att.id;
    const sol = await M.createFollowup({kind: 'solicitud', context: ctx, lotKey: L[0], text: 'Insumos para la suerte', extra: {category: 'insumo', items: [{type: 'insumo', name: 'Urea 46 %', source: 'manual', quantity: 12.5, unit: 'qq'}, {type: 'insumo', name: 'Glifosato', source: 'manual', quantity: 4, unit: 'L'}]}});
    await s.update('followups', sol.id, r => ({...r, reservations: [{id: 'r1' + i, number: 'RS-10' + i, date: ago(4), items: [{name: 'Urea 46 %', quantity: 12.5, unit: 'qq'}], deliveries: [{id: 'd1' + i, date: ago(2), items: [{name: 'Urea 46 %', quantity: 5, unit: 'qq'}], note: 'Primera'}, {id: 'd2' + i, date: ago(1), items: [{name: 'Urea 46 %', quantity: 2.5, unit: 'qq'}]}]}]})); out.request ??= sol.id;
    for (let n = 0; n < photosN; n++) await photo({visitId: v.id, findingId: n % 2 ? null : f.id, ...ctx}, at(6 + i, '15:20:00'), n ? '' : 'Cabecera de la suerte');
  }
  const lost = await photo({visitId: out.visits[0], ...(await M.contextFor('993', lots('993')[0]))}, at(6)); await s.update('photos', lost.id, r => ({...r, blob: null, thumb: null})); out.lost = lost.id; return out;
}, photosN);
/** Genera el archivo desde la pantalla y lo guarda. */
async function file(p, sel, name) {
  await p.click(sel); await p.waitForSelector('[data-file-sheet][data-ready]', {timeout: 60000}); const state = await p.innerText('[data-file-state]'), [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-fs="download"]')]), f = path.join(out, name); await d.saveAs(f);
  await p.locator('.vc-sheet [data-close]').last().click(); await p.waitForSelector('[data-file-sheet]', {state: 'detached'}); return {file: f, name: d.suggestedFilename(), state};
}
const pdf = async (p, name) => { const d = await file(p, '[data-pdf]', name + '.pdf'); d.text = cp.execFileSync('pdftotext', ['-layout', d.file, '-'], {encoding: 'utf8'}); d.info = cp.execFileSync('pdfinfo', [d.file], {encoding: 'utf8'}); d.pages = +/Pages:\s+(\d+)/.exec(d.info)[1]; return d; };
const PY = `import sys,json,datetime,openpyxl
w=openpyxl.load_workbook(sys.argv[1]); f=lambda v: 'fecha:'+v.strftime('%Y-%m-%d') if isinstance(v,(datetime.datetime,datetime.date)) else v
print(json.dumps({s.title:{'rows':[[f(c.value) for c in r] for r in s.iter_rows()],'freeze':s.freeze_panes,'filter':s.auto_filter.ref,'fmt':sorted({c.number_format for r in s.iter_rows() for c in r if c.is_date})} for s in w}))`;
const book = f => JSON.parse(cp.execFileSync('python3', ['-I', '-c', PY, f], {encoding: 'utf8', maxBuffer: 1e8})), rowsOf = (b, s) => { const [h, ...r] = b[s].rows; return r.map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };
const excel = async (p, name) => { const d = await file(p, '[data-report-xlsx]', name + '.xlsx'); d.book = book(d.file); return d; };
const kpiScreen = p => p.$$eval('.vc-report [data-kpi-report]', l => Object.fromEntries(l.map(d => [d.querySelector('dt').textContent.trim(), Number(d.dataset.n)]))), flat = s => s.replace(/\s+/g, '').toUpperCase();
const BANNED = /ponderad|cobertura|motor oficial|no mide|undefined|NaN|\[object|Generación|SHA-256/i;
const ids = l => [...new Set(l)].sort(), shot = (p, n, o = {}) => p.screenshot({path: path.join(out, n + '.png'), fullPage: true, ...o});

async function paridad(browser) {
  const {ctx, p} = await open(browser), x = await seed(p); let xl, doc;
  /** Compara indicadores e identificadores de las tres salidas con los filtros vigentes. */
  const compare = async (tag) => {
    const k = await kpiScreen(p); doc = await pdf(p, 'gestion-' + tag); xl = await excel(p, 'gestion-' + tag); const sum = Object.fromEntries(xl.book.Resumen.rows.filter(r => typeof r[1] === 'number')), text = flat(doc.text);
    assert.deepEqual(sum, k, 'Excel = pantalla'); assert.equal(Object.keys(k).length, 13);
    const nums = await p.$$eval('.vc-report [data-kpi-report]', l => l.map(d => d.querySelector('dd').textContent.trim())), kpiPdf = doc.text.split(/PRODUCTORES|GESTIÓN POR TÉCNICO/)[0]; for (const n of new Set(nums)) assert.ok((kpiPdf.match(new RegExp(`(?<![\\d-])${n}(?![\\d-])`, 'g')) || []).length >= nums.filter(v => v === n).length, `PDF: indicador ${n}`);
    // Cada celda de cada tabla de la pantalla está en el PDF, con la misma cantidad de filas.
    const cells = await p.$$eval('.vc-report td', l => l.map(t => t.textContent.trim()).filter(t => t && t !== '—')); for (const c of new Set(cells)) for (const word of c.split(/\s+/)) assert.ok(text.includes(flat(word)), 'PDF sin «' + c + '»');
    const screen = sel => p.$$eval(sel, l => l.map(r => r.dataset.id)), H = s => rowsOf(xl.book, s), S = H('Seguimiento'), nIssued = t => S.filter(r => r.Tipo === t && r['Emitido en el período'] === 'Sí').length;
    assert.equal(H('Visitas de campo').length, k['Visitas de campo'], 'visitas'); assert.equal(H('Hallazgos').length, k.Hallazgos); assert.equal(H('Fotos').length, k.Evidencias); assert.equal(nIssued('Recomendación'), k['Recomendaciones emitidas'], 'recomendaciones'); assert.equal(nIssued('Solicitud'), k.Solicitudes); assert.equal(nIssued('Compromiso'), k['Compromisos acordados']); assert.equal(nIssued('Atención al productor'), k.Atenciones, 'atenciones'); assert.equal(H('Pendientes').length, k['Compromisos y seguimientos vigentes'], 'vigentes'); assert.equal(H('Pendientes').filter(r => r.Vencido === 'Sí').length, k.Vencidos, 'vencidos');
    for (const s of ['Visitas de campo', 'Hallazgos', 'Seguimiento', 'Fotos', 'Pendientes']) { const l = H(s).map(r => r.ID); assert.equal(new Set(l).size, l.length, s + ': sin repetidos'); }
    const tr = ids(await screen('.vc-report tr[data-id]')), all = new Set(['Visitas de campo', 'Hallazgos', 'Seguimiento', 'Pendientes'].flatMap(s => H(s).map(r => r.ID))); assert.ok(tr.every(i => all.has(i)), 'todo lo que está en pantalla está en el Excel'); assert.ok(H('Visitas de campo').every(r => tr.includes(r.ID)), 'toda visita del Excel está en pantalla');
    const pr = await p.$$eval('.vc-report [data-producers] tbody tr', l => l.map(r => [...r.children].map(c => c.textContent.trim()))); assert.deepEqual(H('Productores').map(r => [r.Productor, r.Suertes, r['Visitas de campo'], r.Hallazgos, r.Recomendaciones, r['Pendientes vigentes']].map(String)), pr.map(r => r.slice(0, 6))); return k;
  };
  await go(p, `#/informe/periodo/${x.from}_${x.hoy}`);
  await check('Gestión del período: pantalla, PDF y Excel con los mismos indicadores, filas e identificadores', async () => { const k = await compare('todo'); assert.deepEqual([k['Visitas de campo'], k.Hallazgos, k['Recomendaciones emitidas'], k.Evidencias, k.Vencidos], [2, 6, 2, 5, 1]); await shot(p, 'pantalla-periodo'); return `${doc.pages} páginas`; });
  await check('PDF: carta, texto seleccionable, encabezado y pie de la norma, sin notas de método', async () => {
    assert.match(doc.info, /612 x 792/); assert.match(doc.name, /^Gestion_\d{2}-[A-Z][a-z]{2}-\d{4}_\d{2}-[A-Z][a-z]{2}-\d{4}\.pdf$/); for (const t of ['Gestión del período', 'Negocios de Caña · CASUR', 'Consulta: ', `Página ${doc.pages} de ${doc.pages}`, 'Registros de este equipo']) assert.ok(doc.text.includes(t), t); assert.ok(!BANNED.test(doc.text), String(BANNED.exec(doc.text)));
    assert.equal((doc.text.match(/Negocios de Caña · CASUR/g) || []).length, doc.pages + 1); cp.execFileSync('pdftoppm', ['-r', '80', '-png', doc.file, path.join(out, 'pdf-periodo')]);
  });
  await check('Excel: doce hojas, fechas y números reales, encabezado fijo y filtros', async () => {
    const b = xl.book; assert.deepEqual(Object.keys(b), ['Resumen', 'Productores', 'Suertes', 'Visitas de campo', 'Observaciones', 'Hallazgos', 'Seguimiento', 'Conceptos solicitados', 'Reservas', 'Entregas', 'Pendientes', 'Fotos']);
    for (const [n, s] of Object.entries(b)) if (n !== 'Resumen') { assert.equal(s.freeze, 'A2', n); assert.match(s.filter, /^A1:/, n); }
    assert.match(rowsOf(b, 'Visitas de campo')[0].Fecha, /^fecha:/); assert.deepEqual(b['Visitas de campo'].fmt.map(f => f.replace(/\\/g, '')).sort(), ['[$-4C0A]dd-mmm-yyyy']); assert.ok(b.Fotos.fmt.some(f => /hh:mm/.test(f)));
    const c = rowsOf(b, 'Conceptos solicitados'); assert.equal(c.length, 4); assert.deepEqual([c[0].Concepto, c[0].Cantidad, c[0].Unidad], ['Urea 46 %', 12.5, 'qq']); const r = rowsOf(b, 'Reservas'); assert.deepEqual([r[0].Reservado, r[0].Entregado, r[0].Pendiente], [12.5, 7.5, 5]); assert.equal(rowsOf(b, 'Entregas').length, 4);
    assert.ok(rowsOf(b, 'Seguimiento').some(r => r.Tipo === 'Compromiso' && r['Todas las suertes'].split(', ').length === 3), 'suertes adicionales'); assert.equal(rowsOf(b, 'Observaciones').length, 2); assert.equal(rowsOf(b, 'Fotos').find(r => r.ID === x.lost)['Imagen en este equipo'], 'No'); assert.match(rowsOf(b, 'Visitas de campo')[0]['Observación general'], /& «buen» estado <general>/);
  });
  await check('Con cada filtro, las tres salidas siguen iguales', async () => {
    for (const [k, v] of [['productor', '993'], ['categoria', 'malezas'], ['tipo', 'visitas'], ['tipo', 'solicitudes'], ['estado', 'vencidos'], ['responsable', 'Carlos Pérez']]) { await p.selectOption(`[data-pf="${k}"]`, v); await p.waitForTimeout(200); await compare(k + '-' + v.replace(/\W/g, '')); if (v === 'visitas') { const n = await p.$$eval('.vc-report table tr[data-id] td:nth-child(4)', l => l.map(t => t.textContent)); assert.deepEqual(n, ['2', '2'], 'hallazgos por visita aunque se filtre por visitas'); } if (v === 'Carlos Pérez') assert.equal((await kpiScreen(p))['Compromisos acordados'], 2); await p.click('[data-pf-clear]'); await p.waitForTimeout(200); }
  });
  await check('Seis períodos; la zafra pide sus fechas una sola vez y no las supone', async () => {
    assert.deepEqual(await p.$$eval('[data-rp]', l => l.map(b => b.textContent)), ['Hoy', 'Semana', 'Mes', 'Zafra actual', 'Histórico', 'Rango']); const url = () => p.evaluate(() => location.hash);
    await p.click('[data-rp="historico"]'); await p.waitForTimeout(300); assert.equal((await kpiScreen(p))['Recomendaciones emitidas'], 4); await compare('historico'); await p.click('[data-rp="hoy"]'); await p.waitForTimeout(300); assert.ok((await url()).includes(`${x.hoy}_${x.hoy}`)); await compare('hoy');
    await p.click('[data-rp="zafra"]'); await p.waitForSelector('[data-season-form]'); await p.fill('[data-season-form] [name=from]', '2026-12-01'); await p.fill('[data-season-form] [name=to]', '2026-11-01'); await p.click('[data-season-form] [type=submit]'); await p.waitForSelector('[data-season-error]:not([hidden])'); await p.fill('[data-season-form] [name=from]', '2026-11-01'); await p.fill('[data-season-form] [name=to]', '2027-05-31'); await p.click('[data-season-form] [type=submit]'); await p.waitForFunction(() => location.hash.includes('2026-11-01_2027-05-31'));
    assert.equal(await p.getAttribute('[data-rp="zafra"]', 'aria-pressed'), 'true'); await p.click('[data-rp="mes"]'); await p.waitForTimeout(200); await p.click('[data-rp="zafra"]'); await p.waitForFunction(() => location.hash.includes('2026-11-01_2027-05-31')); assert.equal(await p.locator('[data-season-form]').count(), 0); assert.match((await pdf(p, 'zafra')).name, /01-Nov-2026_31-May-2027\.pdf$/);
  });
  await check('Consolidado y por técnico: menos detalle, los mismos totales', async () => {
    await go(p, `#/informe/tecnico/${x.from}_${x.hoy}`); const k = await kpiScreen(p); await p.click('[data-opt="detail"][data-val="resumido"]'); await p.waitForTimeout(200); assert.deepEqual(await kpiScreen(p), k); assert.equal(await p.locator('.vc-report h2:text-is("Visitas de campo")').count(), 0); const d = await pdf(p, 'consolidado'); assert.ok(d.text.includes('Ana López')); await p.click('[data-opt="detail"][data-val="detallado"]');
  });
  await check('Exportar todos los registros: el Excel del Centro de informes trae todo', async () => {
    await go(p, '#/informes', '[data-xlsx]'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-xlsx]')]); const f = path.join(out, 'todo.xlsx'); await d.saveAs(f); const b = book(f), n = await run(p, async imp => { const d = await (await imp('model.js')).everything(); return [d.visits.length, d.findings.length, d.followups.length, d.photos.length]; }); assert.deepEqual(['Visitas de campo', 'Hallazgos', 'Seguimiento', 'Fotos'].map(s => rowsOf(b, s).length), n); assert.deepEqual(await p.$$eval('[data-rp]', l => l.length), 6);
    cp.execFileSync('soffice', ['--headless', `-env:UserInstallation=file://${path.resolve(out)}/lo`, '--convert-to', 'csv', '--outdir', out, f], {stdio: 'ignore', timeout: 60000}); assert.match(fs.readFileSync(path.join(out, 'todo.csv'), 'utf8'), /Visitas de campo,2/); await shot(p, 'centro-informes');
  });
  await check('En 320 px nada se desborda', async () => { await p.setViewportSize({width: 320, height: 640}); for (const [h, c] of [['#/informes', '[data-xlsx]'], [`#/informe/periodo/${x.from}_${x.hoy}`, '.vc-report'], [`#/informe/evidencias/${x.from}_${x.hoy}`, '.vc-report']]) { await go(p, h, c); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), h + ' ' + JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('main *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('table')).slice(0, 4).map(e => e.outerHTML.slice(0, 120))))); } await shot(p, 'periodo-320', {fullPage: false}); });
  await ctx.close();
}

async function documentos(browser) {
  const {ctx, p} = await open(browser), x = await seed(p), before = await run(p, async imp => { const s = await imp('store.js'), o = {}; for (const k of ['visits', 'findings', 'followups', 'photos', 'outbox']) o[k] = JSON.stringify(await s.all(k)); return o; }); p.reqs.length = 0;
  const docs = {visita: ['#/informe/visita/' + x.visits[0], ['Informe de visita de campo', 'Diagnóstico o hipótesis', 'Falla del preemergente 993', 'Una fotografía registrada no tiene imagen']], hallazgo: ['#/informe/hallazgo/' + x.findings[0], ['Coyolillo', 'Falla del preemergente 993']], productor: ['#/informe/productor/993?p=todo', ['Expediente técnico', 'Pansaco', 'SITUACIÓN AGRONÓMICA']], agenda: ['#/informe/pendientes/todos', ['Agenda de seguimiento', 'Vencido', 'Limpiar rondas']], evidencias: [`#/informe/evidencias/${x.from}_${x.hoy}`, ['Evidencias fotográficas', 'Cabecera de la suerte']], solicitud: ['#/informe/solicitud/' + x.request, ['Urea 46 %', '12.5 qq', 'RS-100', 'ENTREGAS PARCIALES']], atencion: ['#/informe/atencion/' + x.attention, ['Consulta por fertilización', 'Enviar plan el lunes']]};
  for (const [k, [hash, words]] of Object.entries(docs)) await check(`Documento «${k}»: PDF y Excel desde lo que se ve`, async () => {
    await go(p, hash); await p.waitForTimeout(300); const d = await pdf(p, 'doc-' + k); for (const w of words) assert.ok(d.text.replace(/\s+/g, ' ').includes(w), w); assert.ok(d.text.includes(`Página ${d.pages} de ${d.pages}`)); const cells = await p.$$eval('.vc-report td, .vc-report__finding > p', l => l.map(t => t.textContent.trim())), t = flat(d.text); for (const c of cells) for (const w of c.split(/\s+/)) if (w.length < 30) assert.ok(t.includes(flat(w)), 'falta «' + w + '»');
    cp.execFileSync('pdftoppm', ['-r', '70', '-png', d.file, path.join(out, 'doc-' + k)]); const b = (await excel(p, 'doc-' + k)).book; assert.equal(b.Resumen.rows[0][0], await p.innerText('.vc-report h1')); if (k === 'agenda') assert.equal(rowsOf(b, 'Pendientes').length, await p.locator('.vc-report tbody tr').count()); if (k === 'solicitud') assert.equal(rowsOf(b, 'Entregas').length, 2); return `${d.pages} pág.`;
  });
  await check('Para compartir: sin historial, cronología, huellas ni coordenadas; los datos del productor siguen', async () => {
    await go(p, '#/informe/visita/' + x.visits[0]); await p.click('[data-opt="audience"][data-val="compartir"]'); await p.waitForTimeout(300); const d = await pdf(p, 'visita-compartir'); assert.ok(!/INTEGRIDAD HIST|CRONOLOG|Instantánea|SHA-256|GPS|Coordenadas/i.test(d.text), String(/INTEGRIDAD HIST|CRONOLOG|Instantánea|SHA-256|GPS|Coordenadas/i.exec(d.text))); assert.ok(d.text.includes('Falla del preemergente 993')); cp.execFileSync('pdftoppm', ['-r', '80', '-png', d.file, path.join(out, 'visita-compartir')]); await p.click('[data-opt="audience"][data-val="interno"]');
  });
  await check('Escala de grises: PDF sin color y con texto seleccionable', async () => {
    await p.click('[data-opt="color"][data-val="gris"]'); await p.waitForTimeout(300); const d = await pdf(p, 'visita-gris'); assert.ok(d.text.includes('Informe de visita')); const f = path.join(out, 'gris'); cp.execFileSync('pdftoppm', ['-r', '40', d.file, f]); let max = 0; for (const n of fs.readdirSync(out).filter(n => /^gris.*ppm$/.test(n))) { const b = fs.readFileSync(path.join(out, n)); for (let i = b.length - 3; i > 40; i -= 3) max = Math.max(max, Math.abs(b[i] - b[i + 1]), Math.abs(b[i + 1] - b[i + 2])); } assert.ok(max <= 40, 'color ' + max); await p.click('[data-opt="color"][data-val="color"]');
  });
  await check('Compartir desde el teléfono: un toque, con el nombre y el tipo correctos', async () => { await p.click('[data-pdf]'); await p.waitForSelector('[data-file-sheet][data-ready]'); await p.click('[data-fs="share"]'); await p.waitForFunction(() => window.__shared.length === 1); const [[n, t, z]] = await p.evaluate(() => window.__shared[0]); assert.match(n, /^Visita_Pansaco_.*\.pdf$/); assert.equal(t, 'application/pdf'); assert.ok(z > 5000); await p.locator('.vc-sheet [data-close]').last().click(); });
  await check('Imprimir sigue disponible y espera las fotografías', async () => { await p.evaluate(() => { window.print = () => { window.__printed = [...document.querySelectorAll('.vc-report img[data-photo]')].map(i => i.naturalWidth); }; }); await p.click('[data-print]'); await p.waitForFunction(() => window.__printed); assert.ok((await p.evaluate(() => window.__printed)).every(w => w === 1100)); });
  await check('Etapa sin «probable» repetido', async () => { const t = await run(p, async imp => { const {phenologyHtml} = await imp('components.js'), {stageName} = await imp('label-data.js'), {reader} = await (await imp('maestro.js')).maestro(); return reader.lotsOf('993').map(r => phenologyHtml(r, '2027-03-01T12:00:00Z') + stageName(null, r, '2027-03-01T12:00:00Z')).join(' '); }); assert.doesNotMatch(t, /probable <small>probable/); });
  await check('Generar informes no modifica ningún registro ni usa servicios externos', async () => { const after = await run(p, async imp => { const s = await imp('store.js'), o = {}; for (const k of ['visits', 'findings', 'followups', 'photos', 'outbox']) o[k] = JSON.stringify(await s.all(k)); return o; }); assert.deepEqual(after, before); assert.deepEqual(p.reqs.filter(r => !r.startsWith('GET ' + new URL('.', base).href) && !/^GET (blob|data):/.test(r)), []); });
  await check('Registros sin enviar: el informe lo dice en pantalla y en el alcance impreso', async () => {
    await run(p, async imp => { const {scopeLine} = await imp('reports.js'); window.__line = scopeLine({pending: 2, last: '2026-12-22T21:18:00Z'}); }); assert.equal(await p.evaluate(() => window.__line), 'Registros de este equipo · sincronizado el 22-Dic-2026 · 15:18 · 2 sin enviar');
  });
  await ctx.close();
}

/** Muchas fotos: el informe no carga todos los originales a la vez y el PDF sale completo. */
async function fotos(browser) {
  const {ctx, p} = await open(browser), x = await seed(p, 40);
  await check('81 fotografías: copias livianas de a una, PDF completo y originales intactos', async () => {
    const sha = () => run(p, async imp => (await (await imp('store.js')).all('photos')).map(r => [r.id, r.sha256, r.blob?.size])), a = await sha(); await go(p, `#/informe/evidencias/${x.from}_${x.hoy}`); assert.equal(await p.locator('.vc-report img[data-photo]').count(), 80); const t0 = Date.now(), d = await pdf(p, 'muchas-fotos'), ms = Date.now() - t0;
    const n = cp.execFileSync('pdfimages', ['-list', d.file], {encoding: 'utf8'}).split('\n').filter(l => /jpeg/.test(l)).length; assert.equal(n, 80); assert.ok(d.text.includes('Una fotografía registrada no tiene imagen')); assert.deepEqual(await sha(), a); const size = fs.statSync(d.file).size; assert.ok(size < 40e6); return `${d.pages} páginas, ${(size / 1e6).toFixed(1)} MB, ${(ms / 1000).toFixed(1)} s`;
  });
  await check('Cambiar de filtro a mitad de la carga no mezcla fotografías', async () => { await p.selectOption('[data-ef="productor"]', {index: 1}); await p.waitForTimeout(100); await p.click('[data-ef-clear]'); await p.waitForFunction(() => { const l = [...document.querySelectorAll('.vc-report img[data-photo]')]; return l.length === 80 && l.every(i => i.naturalWidth === 1100); }); });
  await ctx.close();
}

async function sinred(browser) {
  const {ctx, p} = await open(browser, {serviceWorkers: 'allow'});
  await check('Instalada y sin conexión: PDF y Excel se generan igual', async () => {
    const x = await seed(p); for (let i = 0; ; i++) { if (await p.evaluate(async () => { for (const k of await caches.keys()) if (/bundle_meta/.test(k)) return (await (await caches.open(k)).keys()).length >= 3; return false; })) break; assert.ok(i < 120, 'la instalación no terminó'); await p.waitForTimeout(500); }   // paquetes completos
    await p.evaluate(() => navigator.serviceWorker.ready); await ctx.setOffline(true); await p.reload(); await p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 30000});
    await go(p, `#/informe/periodo/${x.from}_${x.hoy}`); assert.ok((await pdf(p, 'sin-red')).text.includes('Gestión del período')); assert.equal(rowsOf((await excel(p, 'sin-red')).book, 'Hallazgos').length, 6);
  });
  await ctx.close();
}

const SECTIONS = {paridad, documentos, fotos, sinred};
(async () => {
  const browser = await chromium.launch();
  try { await Promise.all(Object.entries(SECTIONS).filter(([k]) => !only || only.split(',').includes(k)).map(async ([k, fn]) => { try { await fn(browser); } catch (e) { results.push(['FAIL', k, first(e)]); console.log('FAIL · sección ' + k + ' · ' + first(e)); } })); } finally { await browser.close(); }
  await check('Sin errores de página', async () => assert.deepEqual([...new Set(pageErrors)], []));
  const bad = results.filter(r => r[0] === 'FAIL').length; fs.writeFileSync(path.join(out, 'resultados.json'), JSON.stringify(results, null, 1)); console.log(`${results.length - bad}/${results.length} PASS`); process.exit(bad ? 1 : 0);
})();
