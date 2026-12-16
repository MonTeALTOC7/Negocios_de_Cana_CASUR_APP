// Conciliación de los indicadores agronómicos del expediente de Visitas (dossier-metrics.agronomicSummary) con los
// cálculos oficiales vigentes de Producción / Cronológico (CASUR_CRONO_PARTICIPATION.summary y currentAgeSummary,
// TCH anterior de la finca), con la MISMA generación del Maestro y la MISMA fecha de consulta (reloj fijo, Managua).
// Solo lee: no modifica Producción, el Maestro ni el aforo.
//
// Uso: node tools/conciliacion-visitas-produccion.cjs BASE_URL OUT_DIR [--fecha=2026-12-15]
// Fincas: Pansaco (993) y, elegidas automáticamente por sus datos, una de secano, una mixta (riego y secano), una con
// semilla activa, una con suertes inactivas, una con estimados o edades incompletos y una con Ventana (si existen).
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const [base = 'http://127.0.0.1:8093/', out = 'docs/evidencias-visitas-ux04', ...flags] = process.argv.slice(2);
const DAY = (flags.find(f => f.startsWith('--fecha=')) || '--fecha=2026-12-15').split('=')[1];
const TOL = 0.005;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({timezoneId: 'America/Managua'});
  await ctx.clock.setFixedTime(new Date(`${DAY}T12:00:00-06:00`));
  const errors = [];
  const P = await ctx.newPage(); P.on('pageerror', e => errors.push('produccion: ' + e.message));
  await P.goto(new URL('modules/produccion/index.html', base).href, {waitUntil: 'load'});
  await P.waitForFunction(() => window.CRONO_DATA?.producers?.length && window.CASUR_CRONO_PARTICIPATION && window.CASUR_OPERATIONAL_IMPORT, null, {timeout: 90000});

  // ---- Producción: valores oficiales por finca ----
  const official = await P.evaluate(() => {
    const A = window.CASUR_CRONO_PARTICIPATION, OI = window.CASUR_OPERATIONAL_IMPORT, C = window.CRONO_DATA;
    // ageMonths() del Cronológico General (modules/produccion/index.html, mismo ámbito que renderCronoHome), literal.
    const parseISO = s => { if (!s) return null; const p = String(s).split('-').map(Number); if (p.length < 3 || !p[0] || !p[1] || !p[2]) return null; return new Date(p[0], p[1] - 1, p[2]); };
    const baseAgeDate = r => { const corte = parseISO(r && r.fUltCte), siembra = parseISO(r && r.fSiembra), fallback = parseISO(r && r.fBase); if (corte && siembra) return siembra.getTime() > corte.getTime() ? siembra : corte; return siembra || corte || fallback || null; };
    const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
    const ageMonths = r => { if (r && r.renovacion && !r.fSiembra) return 0; const b = baseAgeDate(r); if (!b) return null; const ms = today() - b; if (ms < 0) return 0; return ms / 86400000 / 30.4375; };
    return C.producers.map(p => {
      const rows = p.details || [], parts = rows.map(r => ({r, x: OI.participation(r)}));
      const s = A.summary(rows), age = A.currentAgeSummary(rows, ageMonths);
      let tn = 0, td = 0; for (const r of rows) { const a = Number(r.area), t = Number(r.tch); if (a > 0 && Number.isFinite(t) && r.tch !== null) { tn += a * t; td += a; } }
      // Sistema productivo: campos OFICIALES del productor en Producción (casur-enhancements.js / build-official-data.mjs),
      // sin clasificar nada aquí. El desglose por tipo de riego es solo informativo y se compara aparte.
      const bySys = {riego: p.areaRiego, secano: p.areaSecano, 'no identificado': p.areaSinDatoRiego}, byType = {};
      for (const {r, x} of parts) if (x.activeArea > 0) byType[r.tipoRiego || 'Sin dato'] = (byType[r.tipoRiego || 'Sin dato'] || 0) + x.activeArea;
      return {code: String(p.code), name: p.name,
        activeArea: parts.reduce((t, {x}) => t + (x.activeArea || 0), 0), displayedArea: p.area, millingArea: s.millingArea,
        tchPrev: {value: p.tch, numerator: tn, denominator: td},
        tchEst: {value: s.estimateTch, numerator: s.estimateTons, denominator: s.estimateArea, pendingArea: s.pendingMillingArea, state: s.estimateState},
        age: {value: age.months, numerator: age.numerator, denominator: age.validArea, base: age.activeArea, coverage: age.coveragePct, reason: age.reason},
        areaBySystem: bySys, areaByType: byType, riegoDom: p.riegoDom,
        lots: rows.length, activeLots: s.activeLots, seedLots: s.seedLots, seedArea: s.seedArea, inactiveLots: s.inactiveLots, absentLots: s.absentLots,
        dataVersion: C.meta.dataVersion};
    });
  });
  const gen = official[0]?.dataVersion;

  // ---- Selección de fincas por sus datos (no por nombre) ----
  const by = c => official.find(o => o.code === c);
  const sys = o => Object.entries(o.areaBySystem).filter(([k, v]) => v > 1e-7 && k !== 'no identificado').map(([k]) => k);
  // Sistema productivo esperado, derivado solo de las áreas oficiales de Producción.
  const officialSystem = o => { const r = o.areaBySystem.riego > 1e-7, s = o.areaBySystem.secano > 1e-7; return r && s ? 'mixto' : r ? 'riego' : s ? 'secano' : 'no identificado'; };
  const types = o => Object.keys(o.areaByType).filter(t => t !== 'Sin dato');
  const pick = (label, test) => { const o = official.filter(test).sort((a, b) => a.code.localeCompare(b.code, 'es', {numeric: true}))[0]; return o ? {label, code: o.code} : {label, code: null}; };
  const cases = [
    {label: 'Pansaco', code: '993'},
    pick('Secano', o => sys(o).length === 1 && sys(o)[0] === 'secano'),
    pick('Mixta (riego y secano)', o => sys(o).includes('riego') && sys(o).includes('secano')),
    {label: 'Ventana (Amayo)', code: '7'},
    pick('Riego con Ventana y otro tipo', o => types(o).includes('Ventana') && types(o).length > 1),
    pick('Semilla activa', o => o.seedLots > 0),
    pick('Suertes inactivas', o => o.inactiveLots > 0),
    pick('Estimado o edad incompletos', o => o.tchEst.pendingArea > 1e-7 || (o.age.coverage !== null && o.age.coverage < 100 - 1e-9)),
  ];
  const codes = official.map(o => o.code);   // todas las fincas: el detalle se publica para los casos, el resumen para todas

  // ---- Visitas: dossier-metrics sobre el mismo Maestro ----
  const V = await ctx.newPage(); V.on('pageerror', e => errors.push('visitas: ' + e.message));
  await V.goto(new URL('modules/visitas/index.html', base).href, {waitUntil: 'load'});
  const visitas = await V.evaluate(async ({codes, at}) => {
    const root = new URL('js/', location.href).href;
    const {maestro} = await import(root + 'maestro.js'), D = await import(root + 'dossier-metrics.js');
    const {reader} = await maestro(), version = {...reader.version(), generatedAt: reader.view?.generatedAt || null};
    return codes.map(code => { const recs = reader.lotsOf(code), a = D.agronomicSummary(recs, {at, version}), sd = D.farmSystemDetail(recs);
      return {code, dataVersion: version.dataVersion, activeArea: a.activeArea, millingArea: a.millingArea, tchPrev: a.tchPrev, tchEst: a.tchEst, age: a.age,
        areaBySystem: a.areaBySystem, areaByType: a.areaByType, system: sd.system, systemComplete: sd.complete, lots: a.lots, activeLots: a.activeLots, inactiveLots: a.inactiveLots}; });
  }, {codes, at: `${DAY}T18:00:00.000Z`});

  // ---- Comparación ----
  const n = v => v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);
  const cmp = (o, v, key, {noBase = false} = {}) => { const a = n(o), b = n(v);
    // Sin área con estimado utilizable Producción informa las toneladas como N/D y Visitas como 0 t: el TCH es N/D en los
    // dos y no hay diferencia de cálculo, solo de representación del numerador vacío.
    if (noBase && a === null && b === 0) return {key, produccion: a, visitas: b, ok: true, note: 'sin estimado utilizable: N/D en Producción, 0 t en Visitas'};
    return {key, produccion: a, visitas: b, ok: a === null && b === null || (a !== null && b !== null && Math.abs(a - b) <= TOL)}; };
  const canon = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  const fmtTypes = m => Object.entries(m || {}).filter(([, a]) => a > 1e-7).map(([t, a]) => [canon(t) || 'sindato', Math.round(a * 100) / 100]).sort().map(([t, a]) => `${t} ${a}`).join(', ');
  const evaluate = c => {
    if (!c.code) return {...c, missing: true};
    const o = by(c.code), v = visitas.find(x => x.code === c.code);
    const checks = [
      cmp(o.activeArea, v.activeArea, 'Área vigente (ha)'),
      cmp(o.millingArea, v.millingArea, 'Área de molienda (ha)'),
      cmp(o.tchPrev.value, v.tchPrev.value === null ? null : Math.round(v.tchPrev.value * 100) / 100, 'TCH Z25/26 (redondeo oficial a 2 decimales)'),
      cmp(o.tchPrev.numerator, v.tchPrev.numerator, 'TCH Z25/26 · numerador (ha·t/ha)'),
      cmp(o.tchPrev.denominator, v.tchPrev.denominator, 'TCH Z25/26 · denominador (ha)'),
      cmp(o.tchEst.value, v.tchEst.value === null ? null : Math.round(v.tchEst.value * 100) / 100, 'TCH estimado Z26/27 (redondeo oficial)'),
      cmp(o.tchEst.numerator, v.tchEst.numerator, 'TCH estimado · numerador (t)', {noBase: !(o.tchEst.denominator > 0) && !(v.tchEst.denominator > 0)}),
      cmp(o.tchEst.denominator, v.tchEst.denominator, 'TCH estimado · denominador (ha)'),
      cmp(o.age.value, v.age.value, 'Edad ponderada (meses)'),
      cmp(o.age.numerator, v.age.numerator, 'Edad · numerador (ha·mes)'),
      cmp(o.age.denominator, v.age.denominator, 'Edad · área con edad válida (ha)'),
      cmp(o.areaBySystem.riego, v.areaBySystem.riego, 'Área de riego (ha) · areaRiego'),
      cmp(o.areaBySystem.secano, v.areaBySystem.secano, 'Área de secano (ha) · areaSecano'),
      cmp(o.areaBySystem['no identificado'], v.areaBySystem['no identificado'], 'Área sin dato de riego (ha) · areaSinDatoRiego'),
      cmp(o.activeArea, o.areaBySystem.riego + o.areaBySystem.secano + o.areaBySystem['no identificado'], 'Producción: riego + secano + sin dato = área vigente'),
      cmp(v.activeArea, Object.values(v.areaBySystem).reduce((t, x) => t + x, 0), 'Visitas: riego + secano + no identificado = área vigente'),
      {key: 'Sistema productivo (Producción por áreas oficiales / Visitas)', produccion: officialSystem(o), visitas: v.system, ok: officialSystem(o) === v.system},
      {key: 'Desglose por tipo de riego (informativo)', produccion: fmtTypes(o.areaByType), visitas: fmtTypes(v.areaByType),
        ok: fmtTypes(o.areaByType) === fmtTypes(v.areaByType)},
    ];
    return {...c, name: o.name, sameGeneration: o.dataVersion === v.dataVersion, dataVersion: v.dataVersion, produccion: o, visitas: v, checks};
  };
  const rows = cases.map(evaluate);
  const all = official.map(o => evaluate({label: 'Todas', code: o.code})), bad = all.filter(r => !r.sameGeneration || r.checks.some(c => !c.ok));
  const allFarms = {farms: all.length, matching: all.length - bad.length, mismatches: bad.map(r => ({code: r.code, name: r.name, failed: r.checks.filter(c => !c.ok)}))};
  const result = {generatedFor: DAY, timezone: 'America/Managua', dataVersion: gen, tolerance: TOL, allFarms, cases: rows, errors};
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(path.join(out, 'conciliacion-produccion.json'), JSON.stringify(result, null, 1));
  const f = v => v === null ? 'N/D' : typeof v === 'string' ? (v || '—') : Number(v).toLocaleString('en-US', {maximumFractionDigits: 4});
  const md = [`# Conciliación Visitas ↔ Producción (${DAY}, generación ${gen})`, '', `Todas las fincas: ${allFarms.matching} de ${allFarms.farms} coinciden en los ${rows.find(r => r.checks)?.checks.length || 0} controles (tolerancia ${TOL}).`, '', 'El sistema productivo se valida contra los campos oficiales del productor en Producción (`areaRiego`, `areaSecano`, `areaSinDatoRiego`), sin reclasificar los tipos en esta herramienta; el sistema esperado se deriva solo de esas áreas (riego y secano → mixto). El desglose por tipo de riego es informativo y se compara aparte.', `${allFarms.mismatches.length ? ' Diferencias: ' + allFarms.mismatches.map(m => `${m.code} (${m.failed.map(c => c.key).join(', ')})`).join('; ') : ''}`, '',
    ...rows.flatMap(r => r.missing ? [`## ${r.label}`, '', 'No existe en esta generación ninguna finca con esa condición.', ''] : [
      `## ${r.label} · ${r.name} (${r.code})`, '', `Misma generación: ${r.sameGeneration ? 'sí' : 'NO'} · suertes ${r.produccion.lots} · activas ${r.produccion.activeLots} · semilla ${r.produccion.seedLots} · inactivas ${r.produccion.inactiveLots} · riego dominante (Producción): ${r.produccion.riegoDom || '—'} · tipos de riego: ${Object.entries(r.produccion.areaByType).map(([k, v]) => `${k} ${f(v)} ha`).join(', ')}`, '',
      '| Indicador | Producción | Visitas | Coincide |', '|---|---:|---:|:---:|', ...r.checks.map(c => `| ${c.key} | ${f(c.produccion)} | ${f(c.visitas)} | ${c.ok ? 'sí' + (c.note ? ' (' + c.note + ')' : '') : '**no**'} |`), '']),
    errors.length ? '## Errores de página\n\n' + errors.map(e => '- ' + e).join('\n') : ''].join('\n');
  fs.writeFileSync(path.join(out, 'conciliacion-produccion.md'), md);
  console.log(`Todas las fincas: ${allFarms.matching}/${allFarms.farms}`);
  for (const r of rows) console.log(r.missing ? `${r.label}: sin finca` : `${r.label} (${r.code}): ${r.checks.filter(c => !c.ok).map(c => c.key).join('; ') || 'todo coincide'}`);
  if (errors.length) console.log('Errores:', errors);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
