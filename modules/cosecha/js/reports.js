/* Excel de Cosecha: el comparativo y la conciliación lote por lote. Los informes por páginas están en status-report.js y la programación en program-report.js. */
import {date, daysBetween, civil} from '../../../core/harvest/format.js';
import {conciliation, NAME, DIC, KINDS, totalNotes, MIXED} from './compare.js';
import {byFarm, comparative, delivered} from './results.js';
import {GROUPS, auditGroups, auditTotal, otherText} from './audit.js';

/** `withDic`: agrega el reestimado de diciembre, que no es oficial. En la app se elige al generar; sin elegirlo sale solo el oficial. */
export const fileName = (m, kind) => `${kind}_${m.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}${m.partial ? '_seleccion' : ''}${m.withDic && m.hasDic ? '_con_reestimado' : ''}_${date(m.cut?.date || civil(m.at))}`;
/* ---------- Excel comparativo: las mismas tablas del informe ---------- */
const N = '#,##0.00', HOUR = 'dd-mmm-yyyy hh:mm', GREEN = '1B7A47', RED = 'B3372B', PETROL = '143A46', MID = '1F5564';
const DIFF = '"▲ "+#,##0.00;"▼ "-#,##0.00;0.00', DPCT = '"▲ "+0.0%;"▼ "-0.0%;0.0%', LIVE = '+#,##0.00;-#,##0.00;0.00', LPCT = '+0.0%;-0.0%;0.0%';
const serial = v => v ? daysBetween('1899-12-30', v.slice(0, 10)) + (v.length > 10 ? (Number(v.slice(11, 13)) * 60 + Number(v.slice(14, 16))) / 1440 : 0) : null;
const edge = {style: 'thin', color: {rgb: 'D5DEE4'}}, BOX = {top: edge, bottom: edge, left: edge, right: edge}, fill = rgb => ({patternType: 'solid', fgColor: {rgb}});
const HEAD = {font: {bold: true, color: {rgb: 'FFFFFF'}}, fill: fill(PETROL), alignment: {vertical: 'center', horizontal: 'center', wrapText: true}, border: BOX}, GROUP = {...HEAD, fill: fill(MID)};
const TOTAL = {font: {bold: true, color: {rgb: PETROL}}, fill: fill('E6EEF1'), border: {...BOX, top: {style: 'medium', color: {rgb: PETROL}}}}, BODY = {border: BOX};
const S = (v, s = {}) => ({v: v ?? '', t: 's', s});
/** Celda numérica; `sign`: 'final' verde o rojo con flecha, 'live' con signo y sin color. */
const cell = (v, z, {sign = '', style = BODY, pct = false} = {}) => { if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return S(typeof v === 'string' ? v : '', style); if (typeof v !== 'number') return S(v, style);
  const c = {v, t: 'n', s: {...style}, z: sign === 'final' ? (pct ? DPCT : DIFF) : sign === 'live' ? (pct ? LPCT : LIVE) : z || N}; if (sign === 'final' && Math.abs(v) >= 0.005) c.s = {...c.s, font: {...(c.s.font || {}), bold: true, color: {rgb: v > 0 ? GREEN : RED}}}; return c; };
/** Inmoviliza los encabezados y prepara la impresión: la librería no lo escribe, así que se agrega al archivo ya armado. */
function freeze(X, bytes, panes) {
  try { const z = X.CFB.read(new Uint8Array(bytes), {type: 'array'});
    panes.forEach((rows, i) => { if (!rows) return; const k = z.FullPaths.findIndex(p => p.endsWith(`worksheets/sheet${i + 1}.xml`)); if (k < 0) return; const xml = new TextDecoder().decode(new Uint8Array(z.FileIndex[k].content)).replace('<sheetView workbookViewId="0"/>', `<sheetView workbookViewId="0"><pane ySplit="${rows}" topLeftCell="A${rows + 1}" activePane="bottomLeft" state="frozen"/></sheetView>`)
      // Para imprimir: apaisado y ajustado al ancho de una página.
      .replace('<dimension ', '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ').replace(/(<ignoredErrors|<\/worksheet>)/, '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>$1'); z.FileIndex[k].content = new TextEncoder().encode(xml); z.FileIndex[k].size = z.FileIndex[k].content.length; });
    return X.CFB.write(z, {fileType: 'zip', type: 'array'}); } catch { return bytes; }
}
const STATE = {final: 'Finalizado', cosecha: 'En cosecha', pendiente: 'Pendiente'};
/**
 * Excel comparativo: En cosecha, Finalizados, Por productor y Báscula. Cada hoja lleva encabezado, corte, totales y la tabla con columnas agrupadas.
 * @param R resultado de results.js · @param m {title, zafra, cut, at, note, withDic}: con `withDic` el estimado es el reestimado de diciembre, no oficial.
 */
export function executiveBook(R, m, X, {tickets = [], resolve = () => ''} = {}) {
  const wb = X.utils.book_new(), frozen = [], k = m.withDic ? 'dic' : 'official', lot = u => u.name.replace(/^Lotes? /, '');
  const title = {font: {bold: true, sz: 14, color: {rgb: PETROL}}}, sub = {font: {color: {rgb: '475569'}}}, small = {font: {sz: 9, color: {rgb: '64748B'}}, alignment: {horizontal: 'right'}}, big = {font: {bold: true, sz: 12}};
  const line2 = `CASUR · Negocios de Caña · Zafra 20${m.zafra.replace('/', '-20')} · Corte de báscula: ${m.cut ? date(m.cut.date) + (m.cut.incomplete ? ' (día incompleto)' : '') : 'sin báscula'} · Estimado: ${m.withDic ? `${DIC.plan} (${DIC.tag.toLowerCase()})` : 'plan oficial'}`;
  /** Una hoja: encabezado, indicadores del total y tabla. `lead`: columnas de texto antes de las cifras · `tail`: columnas después. */
  function sheetOf(name, heading, units, lead, tail, rowsOf) {
    const tot = comparative({units}, k), live = units.length > 0 && units.every(u => u.state !== 'final'), mixed = !live && units.some(u => u.state !== 'final'), n = lead.length, A = [], merges = [], wide = n + 8 + tail.length;
    const nums = (c, style = BODY) => { const sg = c.final ? 'final' : 'live', st = c.finalTch ? 'final' : 'live'; return [   // las diferencias de TCH solo llevan color y flecha si el TCH es definitivo
      cell(c.area, N, {style}), cell(c.tchEst, N, {style}), cell(c.tchReal, N, {style: {...style, font: {...(style.font || {}), bold: true}}}), cell(c.dTch, N, {sign: st, style}), cell(c.tEst, N, {style}), cell(c.tReal, N, {style: {...style, font: {...(style.font || {}), bold: true}}}), cell(c.dT, N, {sign: sg, style}), cell(c.varTch, N, {sign: st, pct: true, style})]; };
    A.push([S(`${heading} · ${m.title}`, title)], [S(line2, sub)], [S(m.note || '', sub)]);
    A.push([...Array(n).fill(S('')), ...['Área (ha)', 'TCH estimado', live || mixed ? 'TCH a la fecha' : 'TCH real', 'Diferencia TCH', 'Toneladas estimadas', 'Toneladas reales', 'Diferencia toneladas', 'Variación % TCH'].map(l => S(l, small))]);
    A.push([S('Consolidado', big), ...Array(n - 1).fill(S('')), ...nums(tot, {font: {bold: true, sz: 12}})], []);
    const h = A.length; A.push([...lead.map(c => S(c[0], HEAD)), S('Área (ha)', HEAD), S('TCH', GROUP), S('', GROUP), S('', GROUP), S('TONELADAS', GROUP), S('', GROUP), S('', GROUP), S('Variación % TCH', HEAD), ...tail.map(c => S(c[0], HEAD))]);
    A.push([...lead.map(() => S('', HEAD)), S('', HEAD), ...['Estimado', live ? 'A la fecha' : mixed ? 'Real / a la fecha' : 'Real', 'Diferencia', 'Estimadas', 'Reales', 'Diferencia'].map(l => S(l, HEAD)), S('', HEAD), ...tail.map(() => S('', HEAD))]);
    for (let c = 0; c < wide; c++) if (c < n + 1 || c >= n + 7) merges.push({s: {r: h, c}, e: {r: h + 1, c}}); merges.push({s: {r: h, c: n + 1}, e: {r: h, c: n + 3}}, {s: {r: h, c: n + 4}, e: {r: h, c: n + 6}}, ...[0, 1, 2].map(r => ({s: {r, c: 0}, e: {r, c: wide - 1}})));
    const body = rowsOf(); for (const r of body) A.push([...r.lead.map(v => S(v, BODY)), ...nums(r.c), ...r.tail.map((v, i) => cell(v, tail[i][2]))]);
    if (body.length) A.push([S('TOTAL', TOTAL), ...Array(n - 1).fill(S('', TOTAL)), ...nums(tot, TOTAL), ...tail.map(() => S('', TOTAL))]);
    // Avisos del total, debajo de la fila TOTAL: los mismos del informe.
    for (const note of [...(mixed ? [MIXED] : []), ...totalNotes(tot, k)]) { merges.push({s: {r: A.length, c: 0}, e: {r: A.length, c: wide - 1}}); A.push([S(note, sub)]); }
    const ws = X.utils.aoa_to_sheet(A); ws['!cols'] = [...lead.map(c => ({wch: c[1]})), {wch: 11}, {wch: 11}, {wch: 11}, {wch: 13}, {wch: 14}, {wch: 14}, {wch: 15}, {wch: 14}, ...tail.map(c => ({wch: c[1]}))]; ws['!merges'] = merges; ws['!rows'] = []; ws['!rows'][h] = {hpt: 20}; ws['!rows'][h + 1] = {hpt: 20};
    if (body.length) ws['!autofilter'] = {ref: X.utils.encode_range({s: {r: h + 1, c: 0}, e: {r: h + 1 + body.length, c: wide - 1}})}; X.utils.book_append_sheet(wb, ws, name); frozen.push(h + 2);
  }
  const lots = units => () => byFarm(units).flatMap(f => f.units).map(u => ({lead: [u.producer, lot(u), STATE[u.state]], c: comparative(u, k), tail: [serial(u.first), serial(u.last)]})), LEAD = [['Productor', 34], ['Lote', 10], ['Estado', 13]], TAIL = [['Primer ingreso', 18, HOUR], ['Último ingreso', 18, HOUR]];
  sheetOf('En cosecha', 'Lotes en cosecha', delivered(R, 'cosecha'), LEAD, TAIL, lots(delivered(R, 'cosecha')));
  sheetOf('Finalizados', 'Cosechas finalizadas', delivered(R, 'final'), LEAD, TAIL, lots(delivered(R, 'final')));
  const all = delivered(R, 'todos'); sheetOf('Por productor', 'Comparativo de cosecha', all, [['Productor', 34], ['Estado', 13], ['Lotes', 8]], [], () => byFarm(all).flatMap(f => ['cosecha', 'final'].map(st => ({st, units: f.units.filter(u => u.state === st), name: f.name})).filter(x => x.units.length).map(x => ({lead: [x.name, STATE[x.st], String(x.units.reduce((q, u) => q + u.lots, 0))], c: comparative({units: x.units}, k), tail: []}))));
  const B = [[S(`Detalle de báscula · ${m.title}`, title)], [S(line2, sub)], [S(m.note || '', sub)], ['Guía', 'Entrada', 'Hacienda', 'Lote en báscula', 'Lote conciliado', 'Productor', 'Jaula', 'Toneladas', 'Tipo de corte'].map(l => S(l, HEAD)), ...tickets.map(q => [S(q.guide, BODY), cell(serial(q.ts), HOUR), S(q.farm, BODY), S(q.lot, BODY), S(resolve(q), BODY), S(q.name, BODY), S(q.cage, BODY), cell(q.tons, N), S(q.cutType, BODY)]),
    ...(tickets.length ? [[S('TOTAL', TOTAL), ...Array(6).fill(S('', TOTAL)), cell(tickets.reduce((q, t) => q + t.tons, 0), N, {style: TOTAL}), S('', TOTAL)]] : [])], wb4 = X.utils.aoa_to_sheet(B);
  wb4['!cols'] = [12, 20, 10, 15, 15, 34, 14, 12, 16].map(wch => ({wch})); wb4['!merges'] = [0, 1, 2].map(r => ({s: {r, c: 0}, e: {r, c: 8}})); if (tickets.length) wb4['!autofilter'] = {ref: X.utils.encode_range({s: {r: 3, c: 0}, e: {r: 3 + tickets.length, c: 8}})}; X.utils.book_append_sheet(wb, wb4, 'Báscula'); frozen.push(4);
  return freeze(X, X.write(wb, {type: 'array', bookType: 'xlsx'}), frozen);
}
/** Auditoría de báscula: ajustes por productor, finca y lote, y el detalle por guía. */
export function auditBook(rows, X, {zafra, cut, filtered}) {
  const wb = X.utils.book_new(), frozen = [], sum = auditTotal(rows), diff = v => cell(v, N, {sign: 'final'}), foot = v => cell(v, N, {sign: 'final', style: TOTAL});
  const add = (name, cols, body, total) => { const n = cols.length, A = [[S(`Auditoría de báscula · ${name}`, {font: {bold: true, sz: 14, color: {rgb: PETROL}}})], [S(`CASUR · Negocios de Caña · Zafra 20${zafra.replace('/', '-20')} · Corte de báscula: ${date(cut?.date)}${filtered ? ' · Con filtros' : ''}`, {font: {color: {rgb: '475569'}}})], [], cols.map(c => S(c[0], HEAD)), ...body, total], ws = X.utils.aoa_to_sheet(A);
    ws['!cols'] = cols.map(c => ({wch: c[1]})); ws['!merges'] = [0, 1].map(r => ({s: {r, c: 0}, e: {r, c: n - 1}})); if (body.length) ws['!autofilter'] = {ref: X.utils.encode_range({s: {r: 3, c: 0}, e: {r: 3 + body.length, c: n - 1}})}; X.utils.book_append_sheet(wb, ws, name); frozen.push(4); };
  const LEAD = {productor: [['Productor', 34]], finca: [['Productor', 34], ['Finca', 10]], lote: [['Productor', 34], ['Finca', 10], ['Lote', 10]]}, pick = {productor: g => [g.producer], finca: g => [g.producer, g.farm], lote: g => [g.producer, g.farm, g.lot]};
  for (const [by, label] of GROUPS) add('Por ' + label.toLowerCase(), [...LEAD[by], ['Cambios', 10], ['Positivos t', 14], ['Negativos t', 14], ['Neto t', 14]], auditGroups(rows, by).map(g => [...pick[by](g).map(v => S(v, BODY)), cell(g.n, '0'), diff(g.up), diff(g.down), diff(g.net)]), [S('TOTAL', TOTAL), ...LEAD[by].slice(1).map(() => S('', TOTAL)), cell(sum.n, '0', {style: TOTAL}), foot(sum.up), foot(sum.down), foot(sum.net)]);
  add('Detalle', [['Guía', 12], ['Entrada', 18], ['Productor', 34], ['Finca', 10], ['Lote', 10], ['Anterior t', 13], ['Nuevo t', 13], ['Diferencia t', 14], ['Fecha', 14], ['Otros cambios', 44], ['Reporte', 34]], rows.map(r => [S(r.guide, BODY), cell(serial(r.ts), HOUR), S(r.producer, BODY), S(r.farm, BODY), S(r.lot, BODY), cell(r.from, N), cell(r.to, N), diff(r.delta), cell(serial(r.date), 'dd-mmm-yyyy'), S(otherText(r), BODY), S(r.file, BODY)]), [S('TOTAL', TOTAL), ...Array(6).fill(S('', TOTAL)), foot(sum.net), ...Array(3).fill(S('', TOTAL))]);
  return freeze(X, X.write(wb, {type: 'array', bookType: 'xlsx'}), frozen);
}
/** Hoja de conciliación: cada lote del plan y de diciembre, con su resultado. */
function conciliar(add, program, N, keep = () => true) {
  add('Conciliación', [['Código', 11], ['Productor', 30], ['Lote', 8], ['Zona', 14], ['Resultado', 18], [`Clasificación ${DIC.low}`, 24], [`Área ${NAME.low} ha`, 13, N], [`TCH ${NAME.low}`, 10, N], [`${NAME.plan} t`, 14, N], [`Área ${DIC.low} ha`, 13, N], [`TCH ${DIC.low}`, 11, N], [`${DIC.plan} (no oficial) t`, 18, N], ['Variación t', 13, N], ['Tramos', 8], ['Se dividió de', 14]],
    conciliation(program).filter(keep).map(x => [x.lot.code, x.producer, x.lot.lot, x.scope, KINDS[x.kind], x.lot.classification, x.plan?.area, x.plan?.tch, x.plan?.tons, x.dic?.area, x.dic?.tch, x.dic?.tons, x.change, x.tramos || null, x.lot.splitFrom ? program.lots.get(x.lot.splitFrom)?.lot : null]));
}
export function conciliationBook(program, X, scope) {
  const wb = X.utils.book_new(), N = '#,##0.00', add = (name, cols, rows) => { const ws = X.utils.aoa_to_sheet([cols.map(c => c[0]), ...rows]); cols.forEach(([, , z], c) => { const h = ws[X.utils.encode_cell({r: 0, c})]; h.s = {font: {bold: true, color: {rgb: 'FFFFFF'}}, fill: {patternType: 'solid', fgColor: {rgb: '143A46'}}, alignment: {wrapText: true, vertical: 'center'}}; if (z) for (let r = 1; r <= rows.length; r++) { const q = ws[X.utils.encode_cell({r, c})]; if (typeof q?.v === 'number') q.z = z; } }); ws['!cols'] = cols.map(c => ({wch: c[1]})); ws['!autofilter'] = {ref: X.utils.encode_range({s: {r: 0, c: 0}, e: {r: rows.length, c: cols.length - 1}})}; X.utils.book_append_sheet(wb, ws, name); };
  conciliar(add, program, N, x => scope === 'casur' || x.scope === 'productores'); return X.write(wb, {type: 'array', bookType: 'xlsx'});
}
