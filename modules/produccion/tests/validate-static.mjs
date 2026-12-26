import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = path.resolve(root, "../..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const index = read("index.html");
const cronologico = JSON.parse(read("data/cronologico.json"));
const historico = JSON.parse(read("data/historico.json"));
const version = JSON.parse(read("data/version.json"));
// Plan de Cosecha Z26/27 (Issue #67): generación 1102 desde AFORO_26-27 con ajustes autorizados.
// 1103 conserva cada campo de 1102 y agrega el plan oficial de cosecha y el reestimado de diciembre (bloque harvest).
const cosecha = version.version === '2026.12.26-aforo.1103';
const plan = cosecha || version.version === '2026.11.22-aforo.1102';
const aforo = plan || version.version === '2026.10.25-aforo.1101';
assert.ok(aforo || version.version === '2026.09.06-siagri.1415', 'Generación oficial conocida');
const enhancement = read("js/casur-enhancements.js");
const historicalEngine = read("js/historical-engine.js");
const serviceWorker = fs.readFileSync(path.join(repositoryRoot, "sw.js"), "utf8");

const checks = [];
const check = (name, callback) => {
  callback(); checks.push(name);
};

check("base oficial completa", () => {
  assert.equal(cronologico.global.suertes, 1053);
  assert.equal(cronologico.global.productores, 100);
  assert.equal(cronologico.global.area, aforo ? 9574.66 : 10030.65);
  assert.equal(cronologico.meta.sheet, plan ? "AFORO_26-27" : aforo ? "Estimados_2627" : "REPORTE");
  if (aforo) {
    assert.equal(cronologico.meta.estimateSeason, '26/27');
    assert.equal(cronologico.global.estimateLots, plan ? 946 : 948);
    assert.equal(cronologico.global.estimateTons, plan ? 561658.27 : 563187.97);
    assert.equal(cronologico.global.estimateArea, plan ? 9101.68 : 9115.65);
  }
});

const records = cronologico.producers.flatMap((producer) => producer.details.map((row) => ({ ...row, parentCode: producer.code })));
check("llaves únicas y Sucuya excluida", () => {
  const keys = records.map((row) => `${row.parentCode}||${String(row.suerte).toUpperCase()}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(records.some((row) => String(row.parentCode) === "16" || /sucuya/i.test(row.name)), false);
  assert.equal(cronologico.groups.zona.some((zone) => /^0(?:-|$)/.test(zone.key)), false);
});

check("estimados 26/27 conservan nulos", () => {
  const valued = records.filter((row) => row.tchEst2627 !== null);
  const empty = records.filter((row) => row.tchEst2627 === null);
  assert.equal(valued.length + empty.length, records.length);
  assert.ok(empty.length > 0);
  if (plan) {
    // San Lucas 20/03 authorized at 90 TCH (AD) in Molienda; no zero estimates remain.
    assert.deepEqual(valued.filter(row => row.tchEst2627 === 0).map(row => row.codLote), []);
    const lot = valued.find(row => row.codLote === '2003');
    assert.equal(lot.tchEst2627, 90); assert.equal(lot.participatesMilling, true); assert.equal(lot.operationalDecision, undefined);
  } else if (aforo) {
    // Preserve the approved zero for active Semilla 2003, outside milling.
    assert.deepEqual(valued.filter(row => row.tchEst2627 === 0).map(row => row.codLote), ['2003']);
    const seed = valued.find(row => row.codLote === '2003');
    assert.equal(seed.participatesCurrentArea, true);
    assert.equal(seed.participatesMilling, false);
    assert.equal(seed.operationalDecision.destination, 'Semilla');
  } else assert.equal(valued.some((row) => row.tchEst2627 === 0), false);
  assert.equal(version.tchEst2627EffectiveDate, aforo ? "2026-10-12" : "2026-07-17");
  if (plan) {
    assert.equal(version.generated, cosecha ? "2026-12-26" : "2026-11-22", "La fecha de generación del plan no reemplaza la fecha oficial del aforo");
    assert.equal(cronologico.meta.tchEst2627EffectiveDate, "2026-10-12");
    assert.equal(cronologico.meta.generated, cosecha ? "2026-12-26" : "2026-11-22");
    records.filter(row => row.sourcePresence === "present").forEach(row => {
      assert.equal(row.source?.sourceDate, "2026-10-12", `${row.codLote}: fecha fuente del aforo`);
      if (row.forecast?.source?.sourceDate) assert.equal(row.forecast.source.sourceDate, "2026-10-12");
    });
  }
});

check("plan oficial de cosecha y reestimado de diciembre: totales de control y campos autorizados", () => {
  if (!cosecha) { assert.equal(cronologico.harvest, undefined); return; }
  const H = cronologico.harvest, sum = (rows, f) => Math.round(rows.reduce((n, r) => n + (f(r) || 0), 0) * 100) / 100, P = H.parts.plan, M = H.parts.maestro, own = P.filter(r => r.category === "CASUR"), swap = P.filter(r => r.category !== "CASUR");
  const zone = new Map(records.map(r => [String(r.codLote).toUpperCase(), r.zona])), growers = own.filter(r => /productores/i.test(r.zone || zone.get(r.code) || "")), dic = M.filter(r => r.estimates.dic?.tons > 0);
  assert.deepEqual([H.season, H.planDate, H.decemberDate, H.start], ["26/27", "2026-12-25", "2026-12-21", "2026-12-21"]);
  assert.deepEqual([P.length, sum(P, r => r.area), sum(P, r => r.tons)], [936, 9002.58, 603499.02]); assert.deepEqual([own.length, sum(own, r => r.tons)], [886, 553809.94]); assert.deepEqual([swap.length, sum(swap, r => r.tons)], [50, 49689.08]);
  assert.deepEqual([growers.length, sum(growers, r => r.area), sum(growers, r => r.tons)], [204, 1557.49, 92466.58]); assert.deepEqual([M.length, dic.length, sum(dic, r => r.estimates.dic.area), sum(dic, r => r.estimates.dic.tons)], [263, 193, 1450, 75014.63]);
  assert.equal(new Set(P.map(r => r.code)).size, P.length); assert.equal(new Set(M.map(r => r.code)).size, M.length); const fresh = M.find(r => r.code === "609A"); assert.deepEqual([fresh.farm, fresh.lot, fresh.estimates.dic.area, fresh.estimates.dic.tons], ["6", "09A", 2.29, 114.5]); assert.ok(!P.some(r => r.code === "609A"));
  // Solo los campos autorizados: ni guías, ni jaulas, ni choferes, ni nombres de archivo. El nombre va solo en lotes que el catálogo no tiene.
  const allowed = new Set(["code", "category", "area", "tch", "tons", "week", "day", "front", "sequence", "cutType", "condition", "age", "name", "zone", "variety", "farm", "lot", "classification", "estimates"]);
  for (const r of [...P, ...M]) { for (const k of Object.keys(r)) assert.ok(allowed.has(k), k); if (r.name) assert.ok(!zone.has(r.code), r.code); } assert.deepEqual(Object.keys(H.parts).sort(), ["maestro", "plan"]); assert.doesNotMatch(JSON.stringify(H), /\.xlsx|\.zip/i);
});

check("toneladas estimadas coherentes con contrato de generación", () => {
  records.filter((row) => row.tchEst2627 !== null).forEach((row) => {
    if (aforo && !plan && row.codLote === '2003') assert.equal(row.tonEst2627, null);
    else {
      // Official aforo preserves original precision; baseline used two decimals.
      const expected = aforo ? row.area * row.tchEst2627 : Math.round(row.area * row.tchEst2627 * 100) / 100;
      assert.ok(Math.abs(row.tonEst2627 - expected) < (aforo ? 1e-6 : 0.001), `${row.code}-${row.suerte}`);
    }
  });
  records.filter((row) => row.tchEst2627 === null).forEach((row) => assert.equal(row.tonEst2627, null));
});

check("histórico preservado", () => {
  assert.equal(historico.meta.rows, 11598);
  assert.equal(historico.meta.latestZafra, 2526);
  assert.equal(historico.lotCompact.length, 1547);
});

check("datos externos con fallback", () => {
  ["data/version.js", "data/historico.js", "data/cronologico.js"].forEach((name) => assert.ok(index.includes(name)));
  assert.ok(index.includes("window.APP_DATA=window.CASUR_REMOTE_HISTORICO||{"));
  assert.ok(index.includes("window.CRONO_DATA = window.CASUR_REMOTE_CRONO||{"));
  assert.equal(version.version, cronologico.meta.dataVersion);
  assert.equal(version.version, historico.meta.dataVersion);
});

check("Centro Maestro simplificado y bloqueado", () => {
  assert.ok(index.includes("Centro Maestro · Programador"));
  assert.ok(index.includes("casurCronoEditor"));
  assert.ok(index.includes("casurHistoryEditor"));
  assert.ok(index.includes("Paquete solo datos para GitHub"));
  assert.equal(index.includes("Plantilla Cronológico completo"), false);
  assert.equal(index.includes("Plantilla Corrección parcial"), false);
  const digest = crypto.createHash("sha256").update("151021").digest("hex");
  assert.ok(enhancement.includes(digest));
  assert.equal(enhancement.includes('=== "151021"'), false);
});

check("acceso técnico compacto, seguro y adaptable", () => {
  assert.ok(index.includes('id="masterAdminLauncher"'));
  assert.ok(index.includes('MASTER_ADMIN_LAUNCHER_START'));
  assert.equal(index.includes('id="masterDevSeparator"'), false);
  assert.ok(read("css/casur-upgrade.css").includes(".master-update-accordion.is-locked{display:none!important}"));
  assert.ok(read("css/casur-upgrade.css").includes(".casur-admin-launcher-copy,.casur-admin-launcher-arrow{display:none}"));
  assert.ok(enhancement.includes("function updateAdminLauncher"));
  assert.ok(index.includes("html=removeBlock(html,'<!-- MASTER_ADMIN_LAUNCHER_START -->','<!-- MASTER_ADMIN_LAUNCHER_END -->')"));
  assert.ok(index.includes("!text.includes('id=\"masterAdminLauncher\"')"));
});

check("estimado de la zafra de origen en fichas y tabla", () => {
  assert.ok(enhancement.includes('`TCH Estim. Z${season}`'));
  assert.ok(enhancement.includes('`TCH est. ${season}`'));
  assert.ok(enhancement.includes('`Ton. est. ${season}`'));
  assert.ok(enhancement.includes('window.CASUR_OPERATIONAL_IMPORT.participation(record)'));
  assert.ok(enhancement.includes("Estado maestro"));
  assert.ok(enhancement.includes("#cronoPrintPanel table"));
});

check("fecha del estimado visible una sola vez en la ficha", () => {
  assert.equal((enhancement.match(/formatCronoDate\(date\)/g) || []).length, 1);
  assert.ok(enhancement.includes('estimateCaption('));
  assert.ok(enhancement.includes("reason === 'Aforo autorizado' ? 'Último Aforo'"));
  assert.equal(enhancement.includes("Fecha efectiva ${formatDate(ESTIMATE_DATE)}"), false);
  assert.equal(enhancement.includes("formatDate(record.tchEst2627Fecha || ESTIMATE_DATE)"), false);
  assert.equal(enhancement.includes('actions.insertAdjacentHTML("afterbegin"'),false);
});

check("exportadores preservados", () => {
  ["masterExportHtmlBtn", "masterExportOperBtn", "masterExportZipBtn", "masterScopeSelect", "masterProfileSelect",
    "modCrono", "modHist", "modZones", "modExec", "masterDownloadUpdatedHtml", "masterDownloadUpdatedZip"]
    .forEach((token) => assert.ok(index.includes(token), token));
  assert.ok(index.includes("zip.file('data/cronologico.js'"));
  assert.ok(index.includes("zip.file('data/historico.js'"));
  assert.ok(index.includes("zip.file('data/version.json'"));
  assert.equal(index.includes("if(operative)return operativeTemplateSource();"), false);
  assert.ok(index.includes("legacyTemplate=root.querySelector('#casurOperativeTemplateB64')"));
  assert.ok(index.includes("!doc.getElementById('casurOperativeTemplateB64')"));
});

check("PNG de selección múltiple tiene composición propia", () => {
  assert.ok(index.includes("function buildCronoMultiple(node)"));
  assert.ok(index.includes("casur-report-multiple"));
  assert.ok(index.includes("kind==='cronologico-multiple'?1600:(cloneNode.classList.contains('casur-report-crono-general')?1400:960)"));
  assert.ok(index.includes("row.deleteCell(0)"));
  assert.ok(index.includes("function cloneWithBarStyles(sel,node)"));
  assert.ok(index.includes("grid-template-columns:repeat(4,minmax(0,1fr))"));
});

check("selección múltiple móvil está depurada", () => {
  assert.equal(index.includes("kpi('Edad productiva'"), false);
  assert.equal(index.includes("kpi('Ton. referenciales 25/26'"), false);
  assert.ok(index.includes("c==='R'||c==='RE'||c==='1'"));
  assert.ok(index.includes("if(renArea>0.005)"));
  assert.ok(index.includes("Área renovación / plantilla"));
  assert.ok(index.includes(".crono-multi-kpis .kpi:after"));
  const pansaco = cronologico.producers.find((producer) => String(producer.code) === "993");
  const renewalArea = pansaco.details
    .filter((row) => row.renovacion || ["R", "RE", "1"].includes(String(row.corte).trim().toUpperCase()))
    .reduce((sum, row) => sum + row.area, 0);
  assert.equal(Math.round(renewalArea * 100) / 100, aforo ? 16.24 : 17.92);
});

check("exportación de hacienda es gráfica y paginada", () => {
  assert.ok(index.includes("casur-report-crono-general"));
  assert.ok(index.includes("cloneWithBarStyles('.crono-summary-grid'"));
  assert.ok(index.includes("?1400:960"));
  assert.ok(index.includes("getImageData(0,0,canvas.width,canvas.height)"));
  assert.ok(index.includes("var pageCount=slices.length"));
  assert.ok(index.includes("var options=safe.filter"));
  assert.ok(index.includes("PDF paginado descargado correctamente"));
});

check("TCH estimado y porcentajes depurados por alcance", () => {
  assert.ok(index.includes("TCH estimado '+esc(estimateSeason())+' por zona"));
  assert.ok(index.includes("TCH est. '+esc(estimateSeason())+'</th><th>Ton. est. '+esc(estimateSeason())"));
  assert.equal(index.includes("Porcentaje sobre el área seleccionada."), false);
  assert.equal(index.includes("kpi('Cobertura estimado',f2(coverage"), false);
  assert.ok(index.includes("czhshare"));
  assert.ok(index.includes("Participación sobre "+"'+esc(zone)+'"));
  assert.ok(index.includes("function estimateNumber(v)"));
  assert.ok(index.includes("function estimateNum(v)"));
});

check("agregados cronológicos cuadran en zona Productores", () => {
  const zone = cronologico.groups.zona.find((row) => row.key === "5-Productores");
  const selected = records.filter((row) => row.zona === "5-Productores");
  const area = selected.reduce((sum, row) => sum + row.area, 0);
  const tchArea = selected.filter((row) => row.tch !== null).reduce((sum, row) => sum + row.area, 0);
  const tchTon = selected.filter((row) => row.tch !== null).reduce((sum, row) => sum + row.area * row.tch, 0);
  assert.equal(Math.round(area * 100) / 100, zone.area);
  assert.equal(selected.length, zone.suertes);
  assert.equal(Math.round(tchTon / tchArea * 100) / 100, zone.tch);
});

check("PWA sincroniza datos con red primero", () => {
  assert.ok(serviceWorker.includes("sw.js — ÚNICO Service Worker raíz"));
  assert.ok(serviceWorker.includes("PROD_DATA_RE"));
  assert.ok(serviceWorker.includes("produccionDataGate(event, req, url)"));
  assert.ok(serviceWorker.includes("bundleRuntime(event)") && serviceWorker.includes("pinnedManifest(event)"), 'código instalado fijado hasta activar actualización');
  assert.ok(fs.readFileSync(path.join(root,"js/official-data-updates.js"),"utf8").includes("data/version.json?check=1&ts="));
  assert.ok(fs.readFileSync(path.join(root,"js/official-data-updates.js"),"utf8").includes("location.reload()"));
});

check("referencias locales existentes", () => {
  ["css/casur-upgrade.css", "js/historical-engine.js", "js/casur-enhancements.js", "data/version.js", "data/version.json",
    "data/cronologico.js", "data/cronologico.json", "data/historico.js", "data/historico.json",
    "README_GITHUB.md", "VERSION.txt"]
    .forEach((name) => assert.ok(fs.existsSync(path.join(root, name)), name));
  ["manifest.webmanifest", "sw.js"]
    .forEach((name) => assert.ok(fs.existsSync(path.join(repositoryRoot, name)), name));
});

check("motor histórico integrado sin corte ficticio", () => {
  assert.ok(index.includes('<script src="js/historical-engine.js"></script>'));
  assert.ok(index.indexOf('js/historical-engine.js') < index.indexOf('js/casur-enhancements.js'));
  assert.ok(enhancement.includes("historicalEngine.aggregateHistoricalRows(rows)"));
  assert.equal(enhancement.includes('setValue("histCut", row[6])'), false);
  assert.equal(enhancement.includes('row[6] = round(finite($("histCut")?.value))'), false);
  assert.ok(index.includes('id="histCut" type="text" value="N/D" disabled'));
});

check("gráfico histórico comparte motor, periodo y métrica accesible", () => {
  assert.ok(historicalEngine.includes("function buildHistoricalChartModel"));
  assert.ok(index.includes("HISTORICAL_ENGINE.buildHistoricalChartModel(context.scopeRows,chartSeasons,metric)"));
  assert.ok(index.includes("const chartSeasons=context.selectedZafras;"));
  assert.ok(index.includes("const HISTORICAL_CHART_STATE = {historicalChartMetric:'tch'}"));
  assert.ok(index.includes('aria-label="Métrica del gráfico histórico"'));
  assert.ok(index.includes('data-selected="${point.selected}"'));
  assert.ok(index.includes('tabindex="0" role="img"'));
  assert.ok(index.includes("const trend=historicalChart(context)"));
});

check("gráfico histórico corrige referencia, tooltip y exportación", () => {
  assert.ok(index.includes('class="historical-chart-reference-badge"'));
  assert.equal(index.includes('class="historical-chart-reference-label"'), false);
  assert.ok(index.includes('class="historical-chart-tooltip"'));
  assert.ok(index.includes('onmouseenter="showHistoricalChartTooltip(this)"'));
  assert.ok(index.includes('onfocus="showHistoricalChartTooltip(this)"'));
  assert.ok(index.includes('onclick="pinHistoricalChartTooltip(this,event)"'));
  assert.equal(index.includes("activateHistoricalChartPoint"), false);
  assert.equal(index.includes("handleHistoricalChartPointKey"), false);
  assert.ok(index.includes("referenceText=metricLabel+' ponderado del periodo'"));
  assert.ok(index.includes('class="historical-chart-hit"'));
  assert.ok(index.includes('class="historical-chart-dot"'));
  assert.ok(index.includes('r="22" fill="transparent" stroke="none" pointer-events="all"'));
  assert.ok(index.includes('class="historical-chart-tooltip-grid"'));
  assert.ok(index.includes("anchor=point.querySelector('.historical-chart-dot')||point"));
  assert.ok(index.includes("data-area=\"${esc(area)}\""));
  assert.ok(index.includes("data-ton=\"${esc(ton)}\""));
  assert.ok(index.includes("data-tch=\"${esc(tch)}\""));
  assert.ok(index.includes("data-katm=\"${esc(katm)}\""));
  assert.ok(index.includes("data-edad=\"${esc(edad)}\""));
  assert.ok(index.includes('class="historical-chart-line" fill="none" stroke="#94a3b8"'));
  assert.ok(index.includes('class="historical-chart-selected-line" fill="none" stroke="#0b7f3a"'));
  assert.ok(index.includes('class="historical-chart-reference" fill="none" stroke="#0b4f9c"'));
  assert.ok(index.includes("clone('.historical-chart-card',node)"));
  assert.ok(index.includes(".historical-chart-tooltip,.historical-chart-hit',chart"));
  assert.ok(index.includes(".historical-chart-reference-badge{display:inline-flex!important"));
  assert.ok(index.includes(".chart-tip-bg,.chart-tip,.mobile-trend-card,.historical-chart-tooltip{display:none!important"));
});

check("scripts inline válidos", () => {
  const matcher = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  let count = 0;
  while ((match = matcher.exec(index))) {
    const attributes = match[1];
    const source = match[2];
    if (/\bsrc=/.test(attributes) || /type=["'](?:application\/json|application\/octet-stream|text\/plain)/.test(attributes)) continue;
    new vm.Script(source, { filename: `inline-${count}.js` });
    count += 1;
  }
  assert.ok(count >= 10);
  new vm.Script(historicalEngine, { filename: "historical-engine.js" });
  new vm.Script(enhancement, { filename: "casur-enhancements.js" });
  new vm.Script(serviceWorker, { filename: "sw.js" });
});

console.log(`OK · ${checks.length} controles`);
checks.forEach((name) => console.log(`  ✓ ${name}`));
