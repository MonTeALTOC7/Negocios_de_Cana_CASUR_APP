// Incorpora a la generación del Maestro (Cronológico) el plan de cosecha y la estimación de diciembre. El plan programa la
// cosecha; el estimado oficial es el aforo de octubre, que esta herramienta no toca. Es el mismo mecanismo de build-aforo-z2627.cjs: los
// Excel NO se versionan, se leen de rutas locales, se validan y se escribe una generación nueva con sus huellas.
// Los campos vigentes de Cronológico (área, aforo, fecha y corte de cada lote) y el Histórico no cambian: se agrega el bloque «harvest».
//
// Uso: node tools/plan-z2627/incorporar-cosecha.mjs PLAN.xlsx DICIEMBRE.xlsx --control CONTROL.json --salida CARPETA
//        --version 2026.12.25-aforo.1103 --plan-fecha 2026-12-25 --diciembre-fecha 2026-12-21 [--datos CARPETA] [--write]
//   Si el archivo de diciembre no trae el día, --diciembre-fecha lleva solo el mes (2026-12): no se inventa un día.
//   Sin --write solo compara y deja todo en CARPETA (comparacion.json y data/). Con --write reemplaza modules/produccion/data y el manifiesto.
//   CONTROL.json trae los totales esperados, como números, y vive fuera del repositorio: {"plan": {"lots", "area", "tons"}, "productores": {…},
//   "diciembre": {…}, "evaluados": n}. Si falta uno o no coincide, no se escribe ningún dato.
//   Se incorporan solo el plan y diciembre. Las demás hojas de los archivos (logística, Montelimar) se informan y quedan afuera, salvo que el control
//   también traiga sus totales: {"partes": {"logistica": {"lots", "area", "tons"}, "montelimar": {…}}}.
//
// ATENCIÓN: los datos del Maestro son públicos. Usar --write y subir el resultado publica esas cifras: exige autorización expresa.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {workbookSheets} from '../../core/imports/workbook-reader.js';
import {buildMaestroView, maestroReader} from '../../core/shared-data/maestro-central.js';
import {compareMaestroVersions, parseMaestroVersion} from '../../master/adapters/master-to-riego-adapter.js';
import {maestroSources} from '../../core/harvest/maestro-source.js';
import {buildProgram, sumReference, scopeOf, deduceStart, weekInfo} from '../../core/harvest/program.js';
import {recognize} from '../../modules/cosecha/js/excel.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), argv = process.argv.slice(2), files = [], opt = {};
for (let i = 0; i < argv.length; i++) if (argv[i] === '--write') opt.write = true; else if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else files.push(argv[i]);
const iso = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v, month = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(v || ''), fail = m => { console.error(m); process.exit(1); };
if (!files.length || !opt.control || !opt.salida || !opt.version || !iso(opt['plan-fecha']) || !(iso(opt['diciembre-fecha']) || month(opt['diciembre-fecha']))) fail('Faltan datos. Uso en el encabezado de tools/plan-z2627/incorporar-cosecha.mjs');
const version = parseMaestroVersion(opt.version); if (!version) fail('Versión inválida: se espera AAAA.MM.DD-aforo.N.');
for (const k of ['plan-fecha', 'diciembre-fecha']) if (Number(opt[k].replaceAll('-', '').padEnd(8, '0')) > version.date) fail(`--${k} (${opt[k]}) es posterior a la versión ${opt.version}.`);
if (opt.write && opt.datos) fail('--write solo se usa con los datos del repositorio: quitá --datos.');
if (!path.relative(root, path.resolve(opt.salida)).startsWith('..')) fail('--salida tiene que estar fuera del repositorio.');
const dataDir = path.resolve(opt.datos || path.join(root, 'modules/produccion/data')), sha = b => crypto.createHash('sha256').update(b).digest('hex'), read = f => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
globalThis.window = globalThis; vm.runInThisContext(fs.readFileSync(path.join(root, 'modules/produccion/vendor/xlsx.bundle.js'), 'utf8')); const X = globalThis.XLSX;

/* ---------- Lectura: el mismo lector que usa Cosecha ---------- */
const parts = {}, sources = [], zafras = []; let start = null, issues = [];
for (const f of files) {
  const bytes = fs.readFileSync(f), got = recognize(workbookSheets(X.read(bytes, {type: 'buffer'}), X)); if (got.kind !== 'programa') fail(`«${path.basename(f)}» no es un plan de cosecha ni una estimación.`);
  for (const [k, rows] of Object.entries(got.parts)) { if (parts[k]) fail(`La parte «${k}» viene en más de un archivo.`); parts[k] = rows; }
  start = got.start || start; zafras.push([path.basename(f), got.zafra]); issues.push(...got.issues.map(i => ({file: path.basename(f), ...i}))); sources.push({parts: Object.keys(got.parts), sha256: sha(bytes)});
}
if (!parts.plan) fail('Falta el plan de cosecha.'); if (!parts.maestro) fail('Falta la estimación de diciembre (hoja Cronologico).');

/* ---------- Control: qué entra y con qué totales ---------- */
const control = JSON.parse(fs.readFileSync(opt.control, 'utf8')), size = rows => ({lots: rows.length, area: Math.round(rows.reduce((n, r) => n + (r.area || 0), 0) * 100) / 100, tons: Math.round(rows.reduce((n, r) => n + (r.tons || 0), 0) * 100) / 100});
const extra = {}, omitted = {}; for (const k of Object.keys(parts)) if (!['plan', 'maestro'].includes(k)) { if (control.partes?.[k]) extra[k] = size(parts[k]); else { omitted[k] = size(parts[k]); delete parts[k]; } }

// El inicio de zafra sale de las fechas del plan. Si alguna está corrida y no dan un único inicio, vale el de la hoja de logística siempre que
// todas las fechas del plan caigan en su semana. Un inicio que contradiga al plan no se usa.
const planStart = deduceStart(parts.plan); if (extra.logistica && planStart && start && planStart !== start) fail(`El inicio de zafra de la logística (${start}) no es el del plan (${planStart}).`);
const fits = start && parts.plan.every(r => { if (!r.week || !r.day) return true; const w = weekInfo(r.week, r.day, start); return w.from <= r.day && r.day <= w.to; });
const seasonStart = planStart || (fits ? start : null); if (!seasonStart) issues.push({text: 'No se pudo establecer el inicio de zafra: Cosecha mostrará las semanas sin su período.'});

/* ---------- Generación nueva ---------- */
const crono = read('cronologico.json'), previous = crono.meta.dataVersion, season = crono.meta.estimateSeason || '26/27';
for (const [f, z] of zafras) if (z !== season) fail(`«${f}» es de la zafra ${z || 'sin identificar'}, no de ${season}.`);
if (compareMaestroVersions(opt.version, previous) !== 1) fail(`La versión debe ser posterior a ${previous}.`);
const inCatalog = new Set(crono.producers.flatMap(p => p.details).map(r => String(r.codLote).toUpperCase()));
// Lo que el catálogo ya publica (nombre, zona, variedad) no se repite; solo va en los lotes que el Maestro todavía no tiene.
const slim = rows => rows.map(r => {
  const o = Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined)); if (o.variety && o.variety === o.zone) delete o.variety;   // la fila nueva trae la zona en la columna de variedad: no es un dato
  if (inCatalog.has(r.code)) for (const k of ['name', 'zone', 'variety']) delete o[k]; return o; });
crono.harvest = {schemaVersion: 1, season, generatedAt: new Date().toISOString().slice(0, 10), planDate: opt['plan-fecha'], decemberDate: opt['diciembre-fecha'], start: seasonStart, parts: Object.fromEntries(Object.entries(parts).map(([k, rows]) => [k, slim(rows)])), sources};
crono.meta = {...crono.meta, dataVersion: opt.version, previousDataVersion: previous, generated: crono.harvest.generatedAt};

/* ---------- Comparación con lo publicado ---------- */
const build = c => { const v = buildMaestroView(c); return buildProgram({base: maestroSources(v), maestro: maestroReader(v).list(), aforo: {date: v.aforoDate, season: v.estimateSeason}, zafra: season}); };
const old = build({...crono, harvest: undefined, meta: {...crono.meta, dataVersion: previous}}), now = build(crono), all = [...now.lots.values()], before = [...old.lots.values()], r2 = v => v === null || v === undefined ? null : Math.round(v * 100) / 100;
const totals = l => { const s = sumReference(l, 'plan'); return {lots: s.lots, area: r2(s.area), tons: r2(s.tons), tch: r2(s.tch)}; }, own = l => l.filter(x => !['montelimar', 'intercambio'].includes(scopeOf(x))), prod = l => l.filter(x => scopeOf(x) === 'productores');
const dic = sumReference(all, 'dic'), got = {plan: totals(all), planSinIntercambio: totals(own(all)), productores: totals(prod(all)), diciembre: {lots: dic.lots, area: r2(dic.area), tons: r2(dic.tons)}, evaluados: all.filter(l => l.inDecember).length};
const differ = []; for (const l of all) { const o = old.lots.get(l.id); if (!l.plan && !o?.plan) continue; const row = {lote: l.code, solo: !o?.plan ? 'plan nuevo' : !l.plan ? 'Maestro' : undefined}; for (const k of ['area', 'tch', 'tons']) { const a = o?.plan?.[k], b = l.plan?.[k]; if (Math.abs((a || 0) - (b || 0)) > 0.005) row[k] = [r2(a), r2(b)]; } const a = o?.week?.day, b = l.week?.day; if (a !== b) row.fecha = [a || null, b || null]; if (Object.keys(row).filter(k => row[k] !== undefined).length > 1) differ.push(row); }
const summary = {version: opt.version, anterior: previous, inicioDeZafra: seasonStart, maestroPublicado: {total: totals(before), productores: totals(prod(before))}, incorporado: got, partesAdicionales: extra, hojasQueQuedanAfuera: omitted, lotesQueCambian: differ.length, soloEnElPlan: differ.filter(d => d.solo === 'plan nuevo').length, soloEnElMaestro: differ.filter(d => d.solo === 'Maestro').length, conFechaDistinta: differ.filter(d => d.fecha).length, avisos: issues.length};

/* ---------- Controles ---------- */
const bad = [], want = (name, a, b) => { for (const f of ['lots', 'area', 'tons']) if (!Number.isFinite(a?.[f])) bad.push(`${name}.${f}: falta en el control o no es un número`); else if (!(Math.abs(a[f] - b[f]) <= 0.011)) bad.push(`${name}.${f}: ${b[f]} ≠ ${a[f]}`); };
for (const k of ['plan', 'productores', 'diciembre']) want(k, control[k], got[k]);
for (const k of Object.keys(control.partes || {})) if (extra[k]) want('partes.' + k, control.partes[k], extra[k]); else bad.push(`partes.${k}: el control la pide y los archivos no la traen`);
if (control.evaluados !== got.evaluados) bad.push(`evaluados: ${got.evaluados} ≠ ${control.evaluados ?? 'falta en el control'}`);
// El estimado oficial es el aforo de octubre: incorporar un plan no lo puede mover.
const aforo = l => { const s = sumReference(l, 'octubre'); return {lots: s.lots, area: r2(s.area), tons: r2(s.tons)}; }; want('aforo de octubre', aforo(before), aforo(all));
fs.mkdirSync(path.join(opt.salida, 'data'), {recursive: true}); fs.writeFileSync(path.join(opt.salida, 'comparacion.json'), JSON.stringify({...summary, controles: bad.length ? bad : 'todos coinciden', lotes: differ, avisos: issues}, null, 1) + '\n');
console.log(JSON.stringify(summary, null, 2)); if (bad.length) fail('Los totales no coinciden con el control; no se escribe ningún dato:\n  ' + bad.join('\n  '));

/* ---------- Escritura: mismos archivos y formato que la generación vigente ---------- */
const release = {...read('version.json'), version: opt.version, generated: crono.meta.generated}, historico = read('historico.json'); historico.meta = {...historico.meta, dataVersion: opt.version};
const target = opt.write ? dataDir : path.join(opt.salida, 'data'), outFiles = {'version.json': JSON.stringify(release) + '\n', 'version.js': 'window.CASUR_RELEASE=' + JSON.stringify(release) + ';\n', 'cronologico.json': JSON.stringify(crono) + '\n', 'cronologico.js': 'window.CASUR_REMOTE_CRONO=' + JSON.stringify(crono) + ';\n', 'historico.json': JSON.stringify(historico) + '\n', 'historico.js': 'window.CASUR_REMOTE_HISTORICO=' + JSON.stringify(historico) + ';\n'};
for (const [n, c] of Object.entries(outFiles)) fs.writeFileSync(path.join(target, n), c);
const integrity = {schemaVersion: 1, dataVersion: opt.version, files: Object.fromEntries(Object.entries(outFiles).map(([n, c]) => [n, sha(c)]))}; fs.writeFileSync(path.join(target, 'integrity.json'), JSON.stringify(integrity, null, 2) + '\n');
const M = path.join(root, 'tools/release-data-manifest.json'), m = JSON.parse(fs.readFileSync(M, 'utf8')), manifest = {...m, dataVersion: opt.version, previousDataVersion: previous, chain: [...new Set([...(m.chain || [m.previousDataVersion]), previous])], sources: {...m.sources, cosecha: sources}, files: {...integrity.files, 'integrity.json': sha(fs.readFileSync(path.join(target, 'integrity.json')))}};
fs.writeFileSync(opt.write ? M : path.join(opt.salida, 'release-data-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Generación ${opt.version} ${opt.write ? 'escrita en ' + dataDir : 'validada en ' + target}`);
