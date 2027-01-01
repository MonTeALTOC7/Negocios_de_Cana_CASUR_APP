/* Lectura de los archivos de Excel. Se usan los valores guardados en las celdas: nada depende de fórmulas ni de tablas dinámicas.
   Las columnas se reconocen por su encabezado, no por su posición. */
import {canonicalFarm, canonicalLot} from '../../../core/shared-data/maestro-central.js';
import {norm, cleanCode} from '../../../core/harvest/program.js';
import {fromDays, zafraOf} from '../../../core/harvest/format.js';

const isNum = v => typeof v === 'number' && Number.isFinite(v), pad = n => String(n).padStart(2, '0');
const key = v => norm(v).replace(/[^a-z0-9]/g, '');
/** Número de una celda; null si falta o si es un guion. El cero se conserva. */
export function number(v) {
  if (isNum(v)) return v; const t = String(v ?? '').trim(); if (!t || t === '-') return null;
  const n = Number(/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.')); return Number.isFinite(n) ? n : null;
}
const text = v => { const t = String(v ?? '').trim(); return t && t !== '-' ? t.replace(/\s+/g, ' ').slice(0, 400) : null; };   // mismo límite que acepta el paquete
/** Fecha de Excel (número de serie), Date o texto → «AAAA-MM-DD» o «AAAA-MM-DDTHH:mm». Sin zona horaria. */
export function excelDate(v, withTime = false) {
  if (v instanceof Date) v = (v.getTime() - v.getTimezoneOffset() * 60000) / 864e5 + 25569;
  if (isNum(v)) {
    if (v < 36526 || v > 73050) return null;      // entre el año 2000 y el 2099
    // Se corta al minuto, sin redondear: las 23:59:40 siguen siendo de ese día. La tolerancia (0.6 s) es por los decimales del número de serie.
    const minutes = Math.floor((v - 25569) * 1440 + 0.01), day = Math.floor(minutes / 1440), m = minutes - day * 1440, d = fromDays(day);
    return withTime ? `${d}T${pad(Math.floor(m / 60))}:${pad(m % 60)}` : d;
  }
  const t = String(v ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(t), y, mo, d, h, mi;
  if (m) [, y, mo, d, h, mi] = m; else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(t))) [, d, mo, y, h, mi] = m; else return null;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return null;
  const day = `${y}-${pad(mo)}-${pad(d)}`; return withTime ? `${day}T${pad(h || 0)}:${pad(mi || 0)}` : day;
}
/** Encabezados: primera fila con todas las columnas exigidas. `want`: {campo: [nombres posibles]}; un «*» final compara el inicio. */
export function table(rows, want, required) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const heads = (rows[i] || []).map(key), col = {};
    for (const [field, names] of Object.entries(want)) { const at = heads.findIndex(h => h && names.some(n => n.endsWith('*') ? h.startsWith(key(n)) : h === key(n))); if (at >= 0) col[field] = at; }
    if (required.every(f => col[f] !== undefined)) return {head: i, col, rows: rows.slice(i + 1).map((r, k) => ({r: r || [], line: i + 2 + k})), titles: rows[i]};
  }
  return null;
}
const at = (t, r, f) => t.col[f] === undefined ? null : r[t.col[f]];
export const cutText = v => { const t = norm(v); return /mecan/.test(t) ? 'Mecánico' : /manual/.test(t) ? 'Manual' : text(v); };
const zafraFrom = s => { const m = /(\d{2})\s*[-/]\s*(\d{2})(?!\d)/.exec(String(s ?? '')); return m && (+m[1] + 1) % 100 === +m[2] ? `${m[1]}/${m[2]}` : null; };
const LOT = {code: ['Lote', 'Hda_lote', 'HHHSSS'], name: ['Hacienda', 'Nombre Hacienda'], zone: ['Zona'], variety: ['Variedad'], area: ['Área (ha)', 'Area Ha', 'Área'], week: ['Semana'], front: ['Frente'], sequence: ['Secuencia'],
  day: ['Fecha media de corte', 'Fecha_Media_Corte*'], cutType: ['Tipo de corte'], condition: ['Condición', 'Condicion Corte'], age: ['Edad al corte*', 'Edad_Media_Corte*']};

function readMaestro(rows) {
  const t = table(rows, {farm: ['Cod. Hacienda'], ...LOT, lot: ['Ste'], octA: ['Area Oct', 'Octubre Area'], octT: ['TCH-Oct', 'Octubre TCH'], octQ: ['Toneladas Oct'], novA: ['Noviembre Area', 'Area Nov'], novT: ['Noviembre TCH', 'TCH-Nov'], novQ: ['Toneladas Nov'],
    dicA: ['Diciembre Area', 'Area Dic'], dicT: ['Diciembre TCH', 'TCH-Dic'], dicQ: ['Toneladas Dic'], classification: ['Clasificacion Dic'], cycle: ['Nombre Destino del Cultivo']}, ['farm', 'code', 'dicT']);
  if (!t) return null;
  const out = [], issues = [], seen = new Set(), est = (r, m) => { const e = {area: number(at(t, r, m + 'A')), tch: number(at(t, r, m + 'T')), tons: number(at(t, r, m + 'Q'))}; return e.area === null && e.tch === null && e.tons === null ? null : e; };
  for (const {r, line} of t.rows) {
    const farm = canonicalFarm(at(t, r, 'farm')), code = cleanCode(at(t, r, 'code')); if (!farm || !code) continue;
    // El código completo manda sobre la columna Ste: distingue «09» de «09A».
    const lot = code.startsWith(farm) && code.length > farm.length ? canonicalLot(code.slice(farm.length)) : canonicalLot(at(t, r, 'lot')), id = farm + '|' + lot;
    if (!/^\d+$/.test(farm) || !/^\d+[A-Z]*$/.test(lot)) { issues.push({line, text: `Código no reconocido: «${code}»`}); continue; }
    if (seen.has(id)) { issues.push({line, text: `Lote repetido: ${code}`}); continue; } seen.add(id);
    if (canonicalLot(at(t, r, 'lot')) !== lot) issues.push({line, text: `${code}: la columna Ste dice «${text(at(t, r, 'lot')) || ''}»; se usa el código completo.`, note: true});
    const estimates = Object.fromEntries(['oct', 'nov', 'dic'].map(m => [m, est(r, m)]).filter(x => x[1]));
    out.push({code, farm, lot, name: text(at(t, r, 'name')), zone: text(at(t, r, 'zone')), variety: text(at(t, r, 'variety')), classification: text(at(t, r, 'classification')), estimates,
      front: text(at(t, r, 'front')), week: number(at(t, r, 'week')), day: excelDate(at(t, r, 'day')), cutType: cutText(at(t, r, 'cutType')), condition: text(at(t, r, 'condition'))});
  }
  return {rows: out, issues, zafra: zafraFrom((t.titles || []).find(h => /corte/i.test(h || '') && zafraFrom(h)))};
}
function readLots(rows, extra, required) {
  const t = table(rows, {...LOT, ...extra}, required); if (!t) return null;
  const out = [], issues = [];
  for (const {r, line} of t.rows) {
    const code = cleanCode(at(t, r, 'code')); if (!code) continue;
    if (!/^\d+[A-Z]*$/.test(code)) { issues.push({line, text: `Código no reconocido: «${code}»`}); continue; }
    out.push({code, name: text(at(t, r, 'name')), zone: text(at(t, r, 'zone')), variety: text(at(t, r, 'variety')), category: text(at(t, r, 'category')), classification: text(at(t, r, 'classification')), area: number(at(t, r, 'area')), tch: number(at(t, r, 'tch')), tons: number(at(t, r, 'tons')),
      week: number(at(t, r, 'week')), day: excelDate(at(t, r, 'day')), front: text(at(t, r, 'front')), sequence: text(at(t, r, 'sequence')), cutType: cutText(at(t, r, 'cutType')), condition: text(at(t, r, 'condition')), age: number(at(t, r, 'age'))});
  }
  return {rows: out, issues, zafra: zafraFrom((t.titles || []).find(h => /corte/i.test(h || '') && zafraFrom(h)))};
}
const SETTLED = {cod: ['COD', 'Código', 'Código Montelimar'], cf: ['CF'], campo: ['Campo'], farm: ['Finca', 'Hacienda'], zone: ['Zona origen reporte', 'Zona'], variety: ['Variedad'], planned: ['HA', 'Área'], area: ['HA real', 'Área real', 'Área cosechada'], tch: ['TCH real'], tons: ['TM real', 'Ton real', 'Toneladas reales'], age: ['Edad real', 'Edad'], katm: ['KATM real', 'KATM'], core: ['CORE real', 'CORE'],
  week: ['Semana'], status: ['Estado'], method: ['Tipo corte', 'Tipo de corte'], condition: ['Corte', 'Condición'], day: ['Fecha corte', 'Fecha de corte']};
/** Liquidación de Montelimar: un renglón por lote terminado. Una columna que la app no conoce se guarda con su nombre, para usarla más adelante. */
export function readSettlement(rows) {
  const t = table(rows, SETTLED, ['cod', 'area', 'tons', 'day']); if (!t) return null; const heads = (t.titles || []).map(key); for (const [f, names] of Object.entries(SETTLED)) { const i = names.map(n => heads.indexOf(key(n))).find(i => i >= 0); if (i !== undefined) t.col[f] = i; }   // si está «Edad real» y también «Edad», vale la primera de la lista
  const used = new Set(Object.values(t.col)), more = (t.titles || []).map((h, i) => [String(h ?? '').trim().slice(0, 60), i]).filter(([h, i]) => !['', 'n', 'no', 'nro', 'num', 'numero', 'item'].includes(key(h)) && !used.has(i)), words = ['campo', 'farm', 'zone', 'variety', 'status', 'method', 'condition'], nums = ['planned', 'area', 'tch', 'tons', 'age', 'katm', 'core', 'week'], out = [];
  for (const {r, line} of t.rows) {
    const cod = cleanCode(at(t, r, 'cod')).replace(/\.0+$/, ''); const day = excelDate(at(t, r, 'day')), some = number(at(t, r, 'area')) !== null || number(at(t, r, 'tons')) !== null; if (!/^\d{4,}[A-Z]*$/.test(cod) && !(some && (day || /\d/.test(cod)))) continue;   // totales y notas al pie; un renglón con datos y un código raro se informa
    const mas = Object.fromEntries(more.map(([h, i]) => [h, r[i] instanceof Date ? excelDate(r[i]) : typeof r[i] === 'number' || typeof r[i] === 'boolean' ? r[i] : text(r[i])]).filter(([, v]) => v !== null));
    out.push({line, cod, cf: cleanCode(at(t, r, 'cf')).replace(/\.0+$/, '') || null, ...Object.fromEntries(words.map(k => [k, text(at(t, r, k))])), ...(t.col.status === undefined ? {} : {status: text(at(t, r, 'status')) || ''}), ...Object.fromEntries(nums.map(k => [k, number(at(t, r, k))])), day, ...(Object.keys(mas).length ? {mas} : {})});
  }
  return out.length ? out : null;
}
const TICKET = {ts: ['Fch.Entr'], hour: ['Hr.Entr'], cut: ['Fecha de Corte'], cutType: ['Nombre T. Corte'], contractor: ['Nombre Contratista'], farm: ['Hda'], name: ['Nombre Hda'], lot: ['Ste'], area: ['area'], truck: ['Equipo'], guide: ['Nro.Guías', 'Nro.Guias', 'Nro. Guía'], cage: ['Nro.Vag/Can'], tons: ['Ton.Cana', 'Ton.Caña']};
/** Boletos de la hoja REPORTE. El nombre del operador no se guarda: no hace falta para el seguimiento. */
export function readTickets(rows) {
  const t = table(rows, TICKET, ['ts', 'farm', 'lot', 'guide', 'tons']); if (!t) return null;
  const out = [];
  for (const {r, line} of t.rows) {
    if (!r.some(v => v !== null && v !== undefined && String(v).trim() !== '')) continue;
    const g = at(t, r, 'guide'), farm = text(at(t, r, 'farm')), lot = text(at(t, r, 'lot')), tons = number(at(t, r, 'tons'));
    let ts = excelDate(at(t, r, 'ts'), true); const h = /^(\d{1,2}):(\d{2})/.exec(String(at(t, r, 'hour') ?? '')); if (ts?.endsWith('T00:00') && h) ts = `${ts.slice(0, 11)}${pad(h[1])}:${h[2]}`;
    out.push({line, guide: g === null || g === undefined ? '' : cleanCode(g).replace(/\.0+$/, ''), ts, farm: farm ? canonicalFarm(farm) : null, lot: lot ? canonicalLot(lot) : null, name: text(at(t, r, 'name')), tons,
      cage: cleanCode(at(t, r, 'cage')) || null, truck: cleanCode(at(t, r, 'truck')) || null, cut: excelDate(at(t, r, 'cut')), cutType: cutText(at(t, r, 'cutType')), contractor: text(at(t, r, 'contractor')), area: number(at(t, r, 'area'))});
  }
  return out;
}
/** Tabla dinámica (TD), solo para contrastar: guía → toneladas guardadas en la celda. */
export function readPivot(rows) {
  const t = table(rows, {guide: ['Nro.Guías', 'Nro.Guias'], tons: ['Suma de Ton.Cana', 'Ton.Cana', 'Suma de Ton.Caña']}, ['guide', 'tons']); if (!t) return null;
  const map = new Map(); for (const {r} of t.rows) { const g = cleanCode(at(t, r, 'guide')), n = number(at(t, r, 'tons')); if (/^\d+$/.test(g) && n !== null) map.set(g, (map.get(g) || 0) + n); }
  return map.size ? map : null;
}
/** Reconoce el archivo por su contenido. sheets: [{name, rows}] */
export function recognize(sheets) {
  const find = re => sheets.find(s => re.test(norm(s.name))), rows = s => s?.rows || [];
  const report = find(/^reporte$/) || sheets.find(s => readTickets(s.rows.slice(0, 40)));
  const tickets = report && readTickets(rows(report));
  // Una liquidación puede venir en varias hojas, y en el mismo libro que la báscula o el plan: se leen todas y lo demás va aparte (`also`).
  const paid = sheets.filter(s => s !== report || !tickets).map(s => [s, readSettlement(s.rows)]).filter(x => x[1]), settled = paid.length ? {kind: 'liquidacion', sheet: paid.map(x => x[0].name).join(', '), rows: paid.flatMap(x => x[1])} : null;
  if (tickets) return {kind: 'bascula', sheet: report.name, tickets, pivot: sheets.filter(s => s !== report).map(s => readPivot(s.rows)).find(Boolean) || null, ...(settled ? {also: [settled]} : {})};
  if (settled) { const rest = sheets.filter(s => !paid.some(x => x[0] === s)), program = rest.length ? recognize(rest) : null; return {...settled, ...(program?.kind === 'programa' ? {also: [program]} : {})}; }
  const parts = {}, issues = [], zafras = new Set(); let start = null;
  const put = (part, sheet, got) => { if (!got?.rows.length) return; parts[part] = got.rows; issues.push(...got.issues.map(i => ({...i, sheet: sheet.name}))); if (got.zafra) zafras.add(got.zafra); };
  for (const s of sheets) {
    const m = readMaestro(s.rows); if (m) { put('maestro', s, m); continue; }
    if (/logistica/.test(norm(s.name))) {
      put('logistica', s, readLots(s.rows, {tch: ['TCH'], tons: ['Toneladas'], classification: ['Clasificacion']}, ['code', 'week', 'tons']));
      const r = s.rows[0] || [], i = r.findIndex(v => /inicio\s*zafra/i.test(String(v ?? ''))); if (i >= 0) start = excelDate(r[i + 1]); continue;
    }
    const plan = readLots(s.rows, {tch: ['TCH plan'], tons: ['Toneladas plan'], category: ['Categoría']}, ['code', 'tons', 'tch', 'week']); if (plan) { put('plan', s, plan); if (zafraFrom(s.rows[0]?.[0])) zafras.add(zafraFrom(s.rows[0][0])); continue; }
    if (/montelimar/.test(norm(s.name))) put('montelimar', s, readLots(s.rows, {tons: ['Toneladas estimadas'], day: ['Fecha programada']}, ['code', 'tons']));
  }
  if (!Object.keys(parts).length) return {kind: null};
  const day = Object.values(parts).flat().find(r => r.day)?.day;
  return {kind: 'programa', parts, issues, start, zafra: [...zafras][0] || zafraOf(start || day)};
}
