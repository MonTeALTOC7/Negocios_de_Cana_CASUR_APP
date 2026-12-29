/* Excel de Cosecha: el comparativo y la conciliación lote por lote. Los informes por páginas están en status-report.js y la programación en program-report.js. */
import {date, daysBetween, civil} from '../../../core/harvest/format.js';
import {conciliation, NAMES, KINDS, totalNotes, refLabel} from './compare.js';
import {weekName, inAmbito, AMBITOS, OFFICIAL} from '../../../core/harvest/program.js';
import {blockLabel, byFarm, codesOf, comparative, delivered, entries, members, season, shown, SOFT} from './results.js';
import {GROUPS, auditGroups, auditTotal, otherText} from './audit.js';

/** El nombre del archivo dice con qué se compara cuando no es el estimado oficial. */
export const fileName = (m, kind) => `${kind}_${m.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '')}${m.partial ? '_seleccion' : ''}${{optimista: '_optimista', dic: '_reestimado'}[m.ref] || ''}_${date(m.cut?.date || civil(m.at))}`;
/* ---------- Excel comparativo: las mismas tablas del informe ---------- */
const N = '#,##0.00', HOUR = 'dd-mmm-yyyy hh:mm', STAMP = v => /T(?!00:00)\d{2}:\d{2}/.test(v || '') ? 'dd-mmm-yyyy hh:mm "h"' : 'dd-mmm-yyyy', GREEN = '1B7A47', RED = 'B3372B', PETROL = '143A46', MID = '1F5564';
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
const STATE = {final: 'Finalizado', cosecha: 'En cosecha', pendiente: 'Pendiente', mixto: 'En cosecha'};
/**
 * Excel de cosecha: Resumen, Por finca, Detalle por lote, Detalle por bloque, En cosecha, Pendientes y Báscula. Las cifras son las del informe (results.js).
 * Las hojas de lotes llevan siempre una fila por lote, con su CodLote y las toneladas que SIAGRI registró en él; el resultado de un bloque está en la suya.
 * El resultado es solo de los finalizados; lo que está en cosecha va en su hoja con su propio subtotal.
 * @param R resultado de results.js · @param m {title, zafra, cut, hour, note, ref, blocks, annex}: `annex` (weighing.js) cambia Báscula por «Detalle de báscula», en orden de llegada y con su resumen; `ref` es el estimado con el que se compara; si no es el oficial, se agrega el oficial al lado.
 */
export function executiveBook(R, m, X, {tickets = [], resolve = () => ''} = {}) {
  const wb = X.utils.book_new(), frozen = [], k = m.ref || OFFICIAL, blocks = m.blocks || [], fin = delivered(R, 'final'), act = delivered(R, 'cosecha'), wait = R.pending.units, all = u => comparative({units: u}, k), Z = season(R, k, m.loose || 0);
  const title = {font: {bold: true, sz: 14, color: {rgb: PETROL}}}, sub = {font: {color: {rgb: '475569'}}}, line2 = `Negocios de Caña · CASUR · Zafra 20${m.zafra.replace('/', '-20')} · Datos de báscula al ${m.cut ? date(m.cut.date) + (m.hour ? ' ' + m.hour : '') : '—'} · ${refLabel(k, m)}`;
  const num = (l, w, get, o = {}) => ({l, w, get, ...o}), txt = (l, w, get) => ({l, w, get, text: true}), when = (l, get) => ({l, w: 20, get: r => serial(get(r)), z: r => STAMP(get(r))}), FIRST = when('Primer ingreso', r => r.c.first), LAST = when('Último ingreso', r => r.c.last);
  const other = k === OFFICIAL ? [] : [num('TCH oficial', 11, r => (r.official || comparative({units: r.units || []}, OFFICIAL)).tchEst), num('Toneladas oficiales', 14, r => (r.official || comparative({units: r.units || []}, OFFICIAL)).tEst)];
  const RESULT = [num('Área (ha)', 11, r => r.c.area), num('Estimado', 11, r => r.c.tchEst, {group: 'TCH'}), num('Real', 11, r => r.c.tchReal, {group: 'TCH', bold: 1}), num('Diferencia', 13, r => r.c.dTch, {group: 'TCH', sign: 1}), num('Estimadas', 14, r => r.c.tEst, {group: 'TONELADAS'}), num('Reales', 14, r => r.c.tReal, {group: 'TONELADAS', bold: 1}), num('Diferencia', 15, r => r.c.dT, {group: 'TONELADAS', sign: 1}), num('Variación TCH (%)', 14, r => r.c.varTch, {sign: 1, pct: 1}), ...other, FIRST, LAST];
  const OPEN = [num('Área (ha)', 11, r => r.c.area), num('Área trabajada (ha)', 13, r => r.c.worked), num('TCH estimado', 11, r => r.c.tchEst), num('Toneladas estimadas', 14, r => r.c.tEst), num('Toneladas recibidas', 14, r => r.c.tReal, {bold: 1}), num('% recibido', 11, r => r.c.share, {z: '0.0%'}), ...other, FIRST, LAST];
  const WAIT = [num('Área (ha)', 11, r => r.c.area), num('TCH estimado', 11, r => r.c.tchEst), num('Toneladas estimadas', 14, r => r.c.tEst, {bold: 1}), ...other, txt('Semana programada', 20, r => r.week), txt('Frente', 10, r => r.front), txt('Corte', 14, r => r.cut)];
  // Los códigos van como texto: conservan sus ceros iniciales.
  const FARM = txt('Finca', 34, r => r.farm), BLOCK = txt('Bloque', 34, r => r.block), LOT = [FARM, txt('CodLote', 12, r => r.code), txt('Lote', 10, r => r.lot), BLOCK], NOTE = txt('Condición', 40, r => r.cond), info = u => { const l = u.rows.map(r => r.lot); return {week: l.map(x => x.week).filter(Boolean).map(weekName)[0] || '', front: l.map(x => x.front).find(Boolean) || '', cut: l.map(x => x.cutType).find(Boolean) || ''}; };
  /** Una hoja: encabezado, tabla con columnas agrupadas, filtro y total. */
  function sheetOf(name, heading, cols, rows, total = null, note = '') {
    const n = cols.length, A = [[S(`${heading} · ${m.title}`, title)], [S(line2, sub)], [S(m.note || '', sub)]], merges = [0, 1, 2].map(r => ({s: {r, c: 0}, e: {r, c: n - 1}})), h = 3, two = cols.some(c => c.group);
    A.push(cols.map(c => S(c.group || c.l, c.group ? GROUP : HEAD))); if (two) A.push(cols.map(c => S(c.group ? c.l : '', HEAD)));
    cols.forEach((c, i) => { if (two && !c.group) merges.push({s: {r: h, c: i}, e: {r: h + 1, c: i}}); if (c.group && cols[i - 1]?.group !== c.group) { let e = i; while (cols[e + 1]?.group === c.group) e++; merges.push({s: {r: h, c: i}, e: {r: h, c: e}}); } });
    const put = (r, base) => cols.map(c => { const v = c.get(r); return c.text ? S(v, base) : cell(v, (typeof c.z === 'function' ? c.z(r) : c.z) || N, {style: c.bold ? {...base, font: {...(base.font || {}), bold: true}} : base, sign: c.sign ? (r.c.rated ? 'final' : 'live') : '', pct: !!c.pct}); });
    for (const r of rows) A.push(put(r, BODY)); if (rows.length) for (const t of [].concat(total || [])) A.push(put(t, TOTAL).map((c, i) => i ? c : S(t.farm, TOTAL))); if (note) A.push([], [S(note, sub)]);
    const top = h + (two ? 2 : 1), ws = X.utils.aoa_to_sheet(A); ws['!cols'] = cols.map(c => ({wch: c.text ? Math.min(c.w, Math.max(9, c.l.length + 3, ...rows.map(r => String(c.get(r) ?? '').length + 2), ...(c === cols[0] ? [].concat(total || []).map(t => String(t.farm).length + 3) : []))) : c.w})); ws['!merges'] = merges; ws['!rows'] = []; for (let i = h; i < top; i++) ws['!rows'][i] = {hpt: two ? 20 : 32}; if (rows.length) ws['!autofilter'] = {ref: X.utils.encode_range({s: {r: top - 1, c: 0}, e: {r: top - 1 + rows.length, c: n - 1}})};
    X.utils.book_append_sheet(wb, ws, name); frozen.push(top);
  }
  /* Resumen: lo que se lee primero. */
  const rf = all(fin), ra = all(act), rw = all(wait), A = [[S(`Resumen de cosecha · ${m.title}`, title)], [S(line2, sub)], [S(m.note || '', sub)]], pair = (label, v, o) => A.push([S(label, BODY), cell(v, o?.z || N, {...o, style: {...BODY, font: {bold: true}}})]), head = t => A.push([S(t, HEAD), S('', HEAD)]);
  head('Resultados de lotes finalizados'); pair('Lotes finalizados', R.final.lots, {z: '0'}); pair('Área finalizada (ha)', rf.area); pair('Toneladas estimadas', rf.tEst); pair('Toneladas reales', rf.tReal); pair('TCH estimado', rf.tchEst); pair('TCH real', rf.tchReal); pair('Diferencia TCH', rf.dTch, {sign: 'final'}); pair('Diferencia (Ton)', rf.dT, {sign: 'final'}); pair('Variación TCH (%)', rf.varTch, {sign: 'final', pct: true}); A.push([]);
  head('En cosecha'); pair('Lotes en cosecha', R.active.lots, {z: '0'}); pair('Toneladas estimadas', ra.tEst); pair('Toneladas recibidas', ra.tReal); A.push([]);
  head('Pendientes'); pair('Lotes pendientes', R.pending.lots, {z: '0'}); pair('Área pendiente (ha)', rw.area); pair('Toneladas estimadas', rw.tEst); A.push([]);
  head('Avance de la zafra'); pair('Toneladas ingresadas', Z.got); pair(NAMES[k].plan, Z.goal); pair('Avance', Z.share, {z: '0.0%'}); pair('Saldo de la zafra', Z.left); pair('Área estimada (ha)', Z.area); if (Z.extra > 0.005) pair('Ingresadas sin estimado', Z.extra);
  const B = m.annex?.n ? m.annex : null, NB = B?.decimals === 3 ? '#,##0.000' : N; if (B) { const at = (l, v) => A.push([S(l, BODY), cell(serial(v), STAMP(v), {style: {...BODY, font: {bold: true}, alignment: {horizontal: 'right'}}})]); A.push([]); head('Detalle de báscula'); pair('Boleto/Jaula', B.n, {z: '0'}); pair('Toneladas ingresadas', B.tons, {z: NB}); pair('Promedio (Ton/Boleto)', B.mean); at('Primer ingreso', B.first); at('Último ingreso', B.last); pair(B.ranged ? 'Toneladas del informe en esas fechas' : 'Toneladas del informe', B.ranged ? B.total : B.done + B.open, {z: NB}); if (B.aside) pair('Fuera de los totales del informe (Ton)', B.aside, {z: NB}); pair('Diferencia con el informe (Ton)', Math.abs(B.tons - B.total) < .0005 ? 0 : B.tons - B.total, {z: NB}); }
  for (const n of [...totalNotes(rf, k), ...totalNotes(ra, k).slice(0, ra.extra ? 1 : 0)]) A.push([S(n, sub)]);
  const ws = X.utils.aoa_to_sheet(A); ws['!cols'] = [{wch: 38}, {wch: 20}]; ws['!merges'] = [0, 1, 2].map(r => ({s: {r, c: 0}, e: {r, c: 7}})); X.utils.book_append_sheet(wb, ws, 'Resumen'); frozen.push(3);
  const lotOf = r => r.lot.lot || r.lot.code || '', known = new Map(R.units.flatMap(u => u.rows).map(r => [r.id, r])), blockOf = new Map(blocks.flatMap(b => { const name = blockLabel(b.name, b.lots.map(id => known.get(id) || {lot: {lot: id.split('|')[1]}})).name; return b.lots.map(id => [id, name]); }));
  /** Una fila por lote, siempre. En un grupo que la báscula no separa cada lote lleva sus toneladas registradas: no se reparten, y su resultado es el del grupo. */
  const lotsOf = units => byFarm(units).flatMap(f => f.units.flatMap(u => { const group = members(u, k), base = group.length && k !== OFFICIAL ? new Map(members(u).map(x => [x.id, x.c])) : null, mixed = u.rows.some(r => r.mixed), joint = group.length > 0 && !mixed && u.state !== 'pendiente';   // sin entregas no hay nada que separar
    // Si a un lote del grupo le falta el estimado, el grupo no se compara: se dice, y las filas suman lo mismo que los totales.
    const lame = group.length > 0 && !!u[k]?.apart, NO = lame ? {tchEst: null, tEst: null, tchReal: null, dTch: null, dT: null, varTch: null, share: null} : null;
    return (group.length ? group : [{rows: [u.named[0]], c: comparative(u, k), one: true}]).map(({id, rows: [r], c, one}) => ({farm: f.name, code: r.lot.code || '', lot: lotOf(r), block: blockOf.get(r.id) || (joint ? u.name : ''), cond: [mixed ? 'Cargas mezcladas' : joint ? `Resultado conjunto: ${codesOf(u.named)}` : '', lame ? 'falta un estimado del grupo' : ''].filter(Boolean).join(' · '), mixed, c: one ? c : {...shown(c), area: u.state === 'final' ? r.harvested : c.area, ...NO}, units: one ? [u] : [], official: base?.get(id), ...info({rows: [r]})})); }).sort((a, b) => a.lot.localeCompare(b.lot, 'es', {numeric: true})));
  const lotSheet = (name, heading, cols, units, total) => { const rows = lotsOf(units); sheetOf(name, heading, [...LOT, ...cols, NOTE], rows, total, rows.some(r => r.mixed) ? SOFT.replace('‡ ', '') : ''); };
  if (fin.length) {
    const total = {farm: 'TOTAL FINALIZADO', c: rf, units: fin}; sheetOf('Por finca', 'Consolidado por finca, lotes finalizados', [FARM, num('Lotes', 8, r => r.n, {z: '0'}), ...RESULT], byFarm(fin).map(f => ({farm: f.name, n: f.lots, c: comparative(f, k), units: f.units})), {...total, n: R.final.lots});
    lotSheet('Detalle por lote', 'Detalle por lote, finalizados', RESULT, fin, total);
  }
  // Una fila por bloque, o por grupo que la báscula no separa: el resultado consolidado de los mismos lotes. Primero los finalizados, cada estado con su total.
  const AT = {final: 0, mixto: 1, cosecha: 1, pendiente: 2}, groups = byFarm(R.units).flatMap(f => entries(f.units, blocks, k).filter(e => e.kids.length && (e.block || e.c.state !== 'pendiente')).map(e => ({farm: f.name, block: e.name, codes: e.codes, c: e.c, units: e.units, n: e.tickets, at: AT[e.c.state]}))).sort((a, b) => a.at - b.at);
  const sumOf = (at, farm) => { const l = groups.filter(g => g.at === at), units = l.flatMap(g => g.units); return l.length ? [{farm, c: all(units), units, n: l.reduce((n, g) => n + g.n, 0)}] : []; };
  if (groups.length) sheetOf('Detalle por bloque', 'Detalle por bloque', [FARM, BLOCK, txt('Lotes integrantes', 24, r => r.codes || ''), ...RESULT.slice(0, 8), FIRST, LAST, txt('Estado', 13, r => r.codes ? STATE[r.c.state] : ''), num('Boletos', 9, r => r.n, {z: '0'})], groups, [...sumOf(0, 'TOTAL FINALIZADO'), ...sumOf(1, 'TOTAL EN COSECHA'), ...sumOf(2, 'TOTAL PENDIENTE')]);
  if (act.length) lotSheet('En cosecha', 'Lotes en cosecha', OPEN, act, {farm: 'TOTAL EN COSECHA', c: ra, units: act});
  if (wait.length) lotSheet('Pendientes', 'Lotes pendientes', WAIT, wait, {farm: 'TOTAL PENDIENTE', c: rw, units: wait});
  const list = B ? B.list : tickets; if (list.length) sheetOf(B ? 'Detalle de báscula' : 'Báscula', 'Detalle de báscula', [txt('Guía', 12, q => q.guide), {l: 'Entrada', w: 18, get: q => serial(q.ts), z: q => STAMP(q.ts)}, txt('Hacienda', 10, q => q.farm), txt('Lote en báscula', 14, q => q.lot), txt('Lote conciliado', 14, q => q.guide ? resolve(q) : ''), txt('Finca', 34, q => q.name), txt(B && !B.onlyCages ? 'Jaula o transporte' : 'Jaula', 20, q => q.cage), ...(B ? [txt('Equipo', 14, q => q.truck)] : []), num(B ? 'Toneladas netas' : 'Toneladas', 12, q => q.tons, {bold: 1, z: NB}), txt('Tipo de corte', 16, q => q.cutType)], list.map(q => ({...q, c: {}})), {farm: 'TOTAL', tons: list.reduce((n, q) => n + q.tons, 0), c: {}});
  return freeze(X, X.write(wb, {type: 'array', bookType: 'xlsx'}), frozen);
}
/** Auditoría de báscula: ajustes por productor, finca y lote, y el detalle por guía. */
export function auditBook(rows, X, {zafra, cut, filtered}) {
  const wb = X.utils.book_new(), frozen = [], sum = auditTotal(rows), diff = v => cell(v, N, {sign: 'final'}), foot = v => cell(v, N, {sign: 'final', style: TOTAL});
  const add = (name, cols, body, total) => { const n = cols.length, A = [[S(`Auditoría de báscula · ${name}`, {font: {bold: true, sz: 14, color: {rgb: PETROL}}})], [S(`Negocios de Caña · CASUR · Zafra 20${zafra.replace('/', '-20')} · Corte de báscula: ${date(cut?.date)}${filtered ? ' · Con filtros' : ''}`, {font: {color: {rgb: '475569'}}})], [], cols.map(c => S(c[0], HEAD)), ...body, total], ws = X.utils.aoa_to_sheet(A);
    ws['!cols'] = cols.map(c => ({wch: c[1]})); ws['!merges'] = [0, 1].map(r => ({s: {r, c: 0}, e: {r, c: n - 1}})); if (body.length) ws['!autofilter'] = {ref: X.utils.encode_range({s: {r: 3, c: 0}, e: {r: 3 + body.length, c: n - 1}})}; X.utils.book_append_sheet(wb, ws, name); frozen.push(4); };
  const LEAD = {productor: [['Productor', 34]], finca: [['Productor', 34], ['Finca', 10]], lote: [['Productor', 34], ['Finca', 10], ['Lote', 10]]}, pick = {productor: g => [g.producer], finca: g => [g.producer, g.farm], lote: g => [g.producer, g.farm, g.lot]};
  for (const [by, label] of GROUPS) add('Por ' + label.toLowerCase(), [...LEAD[by], ['Cambios', 10], ['Positivos Ton', 14], ['Negativos Ton', 14], ['Neto Ton', 14]], auditGroups(rows, by).map(g => [...pick[by](g).map(v => S(v, BODY)), cell(g.n, '0'), diff(g.up), diff(g.down), diff(g.net)]), [S('TOTAL', TOTAL), ...LEAD[by].slice(1).map(() => S('', TOTAL)), cell(sum.n, '0', {style: TOTAL}), foot(sum.up), foot(sum.down), foot(sum.net)]);
  add('Detalle', [['Guía', 12], ['Entrada', 18], ['Productor', 34], ['Finca', 10], ['Lote', 10], ['Anterior Ton', 13], ['Nuevo Ton', 13], ['Diferencia Ton', 14], ['Fecha', 14], ['Otros cambios', 44], ['Reporte', 34]], rows.map(r => [S(r.guide, BODY), cell(serial(r.ts), HOUR), S(r.producer, BODY), S(r.farm, BODY), S(r.lot, BODY), cell(r.from, N), cell(r.to, N), diff(r.delta), cell(serial(r.date), 'dd-mmm-yyyy'), S(otherText(r), BODY), S(r.file, BODY)]), [S('TOTAL', TOTAL), ...Array(6).fill(S('', TOTAL)), foot(sum.net), ...Array(3).fill(S('', TOTAL))]);
  return freeze(X, X.write(wb, {type: 'array', bookType: 'xlsx'}), frozen);
}
/** Hoja de conciliación: qué dice cada fuente de cada lote. */
const ZONE = {productores: '5 Productores', norte: '3 Norte', centro: '2 Centro', sur: '1 Sur', intercambio: 'Caña de intercambio'};
function conciliar(add, program, N, keep = () => true) {
  const cols = [['octubre', 'oficial'], ['optimista', 'optimista'], ['dic', 'reest. dic.'], ['plan', 'plan']].flatMap(([k, x]) => [[`Área ${x} ha`, 12, N, r => r[k]?.area], [`TCH ${x}`, 11, N, r => r[k]?.tch], [`Toneladas ${x}`, 14, N, r => r[k]?.tons]]);
  add('Conciliación', [['Código', 11], ['Productor', 30], ['Lote', 8], ['Zona', 16], ['Resultado', 20], ['Clasificación de diciembre', 24], ...cols, ['Variación dic. contra oficial, Ton', 16, N], ['Tramos', 8], ['Se dividió de', 14]],
    conciliation(program).filter(keep).map(x => [x.lot.code, x.producer, x.lot.lot, ZONE[x.scope] || x.lot.zone || '', KINDS[x.kind], x.lot.classification, ...cols.map(c => c[3](x)), x.change, x.tramos || null, x.lot.splitFrom ? program.lots.get(x.lot.splitFrom)?.lot : null]));
}
export function conciliationBook(program, X, scope) {
  const wb = X.utils.book_new(), N = '#,##0.00', add = (name, cols, rows) => { const ws = X.utils.aoa_to_sheet([cols.map(c => c[0]), ...rows]); cols.forEach(([, , z], c) => { const h = ws[X.utils.encode_cell({r: 0, c})]; h.s = {font: {bold: true, color: {rgb: 'FFFFFF'}}, fill: {patternType: 'solid', fgColor: {rgb: '143A46'}}, alignment: {wrapText: true, vertical: 'center'}}; if (z) for (let r = 1; r <= rows.length; r++) { const q = ws[X.utils.encode_cell({r, c})]; if (typeof q?.v === 'number') q.z = z; } }); ws['!cols'] = cols.map(c => ({wch: c[1]})); ws['!autofilter'] = {ref: X.utils.encode_range({s: {r: 0, c: 0}, e: {r: rows.length, c: cols.length - 1}})}; X.utils.book_append_sheet(wb, ws, name); };
  conciliar(add, program, N, x => inAmbito(x.lot, AMBITOS[scope] ? scope : 'productores') || (scope === 'todo' && x.scope === 'intercambio')); return X.write(wb, {type: 'array', bookType: 'xlsx'});
}
