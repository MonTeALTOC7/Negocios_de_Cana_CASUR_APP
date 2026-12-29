/* Programación de cosecha para productores: páginas listas para imprimir o enviar (PNG y PDF), con el mapa coloreado por semana.
   Usa las mismas filas y la misma capa de colores que la pantalla. Los polígonos son los del Maestro: un lote sin polígono va en la
   tabla y no en el mapa. Las páginas se dibujan una sola vez y de ahí salen la imagen y el PDF. */
import {num, date, civil, plural} from '../../../core/harvest/format.js';
import {reference, weekName} from '../../../core/harvest/program.js';
import {farmOf} from './metrics.js';
import {paint, NONE} from './map-layers.js';
import {canvas, crop, density, fonts, logoOf, mapBox, mapHeight} from './map-image.js';
import {DIC} from './compare.js';

const C = {ink: '#1E293B', soft: '#475569', faint: '#64748B', line: '#D5DEE4', petrol: '#143A46', band: '#EEF3F6', bg: '#F6F8FA', land: '#F1F4EE'};
const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
/** Lo programado en el plan de cosecha. No es el estimado de producción: por eso se rotula «del plan». El reestimado de diciembre, no oficial, solo sale si se pide. */
const aside = l => l.montelimar ? {area: l.montelimar.area, tch: null, tons: l.montelimar.tons} : l.plan ? {area: l.plan.area, tch: null, tons: null} : null;
const planned = (l, withDic) => withDic ? reference.dic(l) || (l.withheld ? {area: l.dic?.area ?? null, tch: null, tons: null} : aside(l)) : reference.plan(l) || aside(l);
const natural = (a, b) => String(a).localeCompare(String(b), 'es', {numeric: true});

/** Modelo del reporte: lotes programados, agrupados por semana o por finca. */
export function programModel(rows, {title, zafra, at, group = 'semana', selection = false, planDate = null, withDic = false}) {
  // Un lote recién separado sigue la programación del que salió.
  const dic = withDic, all = new Map(rows.map(r => [r.id, r.lot])), from = l => dic && !l.plan && !l.week && reference.dic(l) && all.get(l.splitFrom) || null;
  // Un lote que cosecha Montelimar y no está en el plan de CASUR va aparte y no suma; solo se lista si no hay otros.
  const scheduled = l => l.plan || (dic && (l.week || l.montelimar ? reference.dic(l) : from(l))), away = rows.filter(r => r.lot.montelimar && !scheduled(r.lot) && r.lot.aptitude !== 'excluida'), alone = away.length > 0 && !rows.some(r => scheduled(r.lot)), other = alone || !away.length ? null : {lots: away.length, area: sum(away, r => r.lot.montelimar.area), tons: sum(away, r => r.lot.montelimar.tons)};
  const list = rows.filter(r => (scheduled(r.lot) || (alone && r.lot.montelimar)) && r.lot.aptitude !== 'excluida').map(r => { const l = from(r.lot) ? {...r.lot, week: from(r.lot).week, front: r.lot.front || from(r.lot).front, cutType: r.lot.cutType || from(r.lot).cutType} : r.lot, e = planned(l, dic); return {id: r.id, row: l === r.lot ? r : {...r, lot: l}, farm: l.name || 'Sin nombre', farmKey: farmOf(l), lot: l.lot || l.code || '', week: l.week?.week ?? null, weekLabel: weekName(l.week), byDate: !!l.week?.byDate, from: l.week?.from || null, to: l.week?.to || null, day: l.week?.day || null, front: l.front || '', cut: l.cutType || '', area: e?.area ?? null, tch: e?.tch ?? null, tons: e?.tons ?? null}; });
  // Lo que se decidió no cosechar no se le programa a nadie; se dice cuánto es, para que cuadre con el plan.
  const out = rows.filter(r => r.lot.plan && r.lot.aptitude === 'excluida'), left = {lots: out.length, tons: sum(out, r => planned(r.lot, dic)?.tons)};
  const order = (a, b) => (a.week ?? 999) - (b.week ?? 999) || natural(a.farm, b.farm) || natural(a.lot, b.lot);
  const farms = new Set(list.map(x => x.farmKey)), many = farms.size > 1, by = group === 'finca' && many ? 'finca' : 'semana', groups = new Map();
  for (const x of list.slice().sort(by === 'finca' ? (a, b) => natural(a.farm, b.farm) || order(a, b) : order)) { const k = by === 'finca' ? x.farmKey : x.week ?? ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const weeks = [...new Set(list.map(x => x.week).filter(w => w !== null))].sort((a, b) => a - b), span = w => list.find(x => x.week === w && x.from);
  const total = l => { const area = sum(l, x => x.area), tons = sum(l, x => x.tons); return {lots: l.length, area, tons, tch: area > 0 && l.every(x => x.tons !== null) ? tons / area : dic ? (a => a > 0 ? tons / a : null)(sum(l.filter(x => x.tons !== null), x => x.area)) : null}; };
  return {title, zafra, at, planDate, left, other, base: dic ? 'dic' : 'plan', by, many, selection, lots: list, groups: [...groups].map(([key, items]) => ({key, label: by === 'finca' ? items[0].farm : key === '' ? 'Sin semana programada' : items[0].weekLabel, range: by === 'semana' && items[0].from ? `${date(items[0].from)} al ${date(items[0].to)}` : '', items, total: total(items)})),
    total: total(list), weeks, first: weeks.length ? span(weeks[0])?.from || null : null, last: weeks.length ? span(weeks.at(-1))?.to || null : null, tone: paint(list.map(x => x.row), 'semana')};
}
/**
 * @param m modelo de programModel · @param shapes [{row, feature, color, ink}] con la capa «semana»
 * @returns canvases de 1240 × 1754 px (A4 vertical)
 */
export async function programPages(m, shapes = []) {
  await fonts(); const logo = await logoOf(), DK = density(m.lots.length + m.groups.length), W = 1240, H = 1754, P = 64, ROW = 40, pages = [];
  let cv, g, y;
  const text = (s, x, yy, size = 22, color = C.ink, weight = 400, align = 'left', w = 0) => { let v = String(s ?? ''); const set = () => { g.font = `${weight} ${size}px Inter, sans-serif`; }; set(); while (w && size > 13 && g.measureText(v).width > w) { size -= 1; set(); } g.fillStyle = color; g.textAlign = align; if (w && g.measureText(v).width > w) { while (v.length > 1 && g.measureText(v + '…').width > w) v = v.slice(0, -1); v += '…'; } g.fillText(v, x, yy); };
  const box = (x, yy, w, h, color, r = 12) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, yy, w, h, r); g.fill(); };
  const colorOf = week => m.tone.legend.find(e => e.key === (week ?? ''))?.color || NONE;
  // Columnas: con varias fincas se agrega la finca (o la semana, si se agrupa por finca).
  const cols = m.by === 'finca' ? [['Semana', 0, 150], ['Fechas', 150, 300], ['Lote', 456, 120], ['Frente', 580, 110], ['Corte', 694, 150]] : m.many ? [['Finca', 0, 330], ['Lote', 336, 110], ['Frente', 450, 110], ['Corte', 564, 280]] : [['Lote', 0, 200], ['Frente', 206, 200], ['Corte', 410, 430]];
  const nums = [['Área ha', W - 2 * P - 300], [m.base === 'dic' ? 'TCH' : 'TCH plan', W - 2 * P - 160], ['Toneladas', W - 2 * P - 14]];
  const head = () => { box(P, y, W - 2 * P, 46, C.petrol, 8); cols.forEach(([h, x]) => text(h, P + 16 + x, y + 31, 20, '#fff', 700)); nums.forEach(([h, x]) => text(h, P + x, y + 31, 20, '#fff', 700, 'right')); y += 52; };
  const numbers = (v, yy, weight = 400, color = C.ink) => { text(v.area === null ? '—' : num(v.area), P + nums[0][1], yy, 21, color, weight, 'right'); text(v.tch === null ? '—' : num(v.tch), P + nums[1][1], yy, 21, color, weight, 'right'); text(v.tons === null ? '—' : num(v.tons), P + nums[2][1], yy, 21, color, 700, 'right'); };
  const cells = x => m.by === 'finca' ? [x.week === null ? 'Sin semana' : x.byDate ? date(x.from).slice(0, 6) : 'Semana ' + x.week, x.from ? `${date(x.from)} al ${date(x.to)}` : x.day ? date(x.day) : '—', x.lot, x.front || '—', x.cut || '—'] : m.many ? [x.farm, x.lot, x.front || '—', x.cut || '—'] : ['Lote ' + x.lot, x.front ? 'Frente ' + x.front : '—', x.cut || '—'];
  const start = first => {
    [cv, g] = canvas(W, H, DK); pages.push(cv); const band = first ? 176 : 96; g.fillStyle = C.petrol; g.fillRect(0, 0, W, band);
    if (first) {
      if (logo) { box(P, 46, 200, 86, '#fff'); g.drawImage(logo, P + 12, 55, 176, 176 * logo.height / logo.width); } const X = P + (logo ? 226 : 0);
      text('PROGRAMACIÓN DE COSECHA', X, 70, 24, '#BFD9E2', 700); let big = 44; while (big > 28 && (g.font = `700 ${big}px Inter, sans-serif`, g.measureText(m.title).width > 560)) big -= 2; text(m.title, X, 118, big, '#fff', 700, 'left', 560);
      text(`Zafra 20${m.zafra.replace('/', '-20')}${m.selection ? ' · Selección de lotes' : ''}${m.base === 'dic' ? ` · ${DIC.plan} · ${DIC.tag}` : m.planDate ? ` · Plan del ${date(m.planDate)}` : ''}`, X, 152, 23, '#DCEAEF');
      text('Negocios de Caña · CASUR', W - P, 70, 23, '#fff', 600, 'right'); text(`Emitida el ${date(civil(m.at))}`, W - P, 118, 25, '#fff', 700, 'right');
    } else { text('PROGRAMACIÓN DE COSECHA', P, 42, 20, '#BFD9E2', 700); text(m.title, P, 76, 28, '#fff', 700, 'left', 760); text(`Emitida el ${date(civil(m.at))}`, W - P, 76, 22, '#fff', 600, 'right'); }
    y = band + 28;
  };
  const bottom = H - 96;
  start(true);
  // Resumen
  const cw = (W - 2 * P - 36) / 4, kp = [['Lotes programados', num(m.total.lots, 0)], ['Área', `${num(m.total.area)} ha`], [m.base === 'dic' ? DIC.plan : 'Toneladas del plan', `${num(m.total.tons)} Ton`], ['Período', m.first ? `${date(m.first).slice(0, 6)} al ${date(m.last)}` : '—']];
  kp.forEach(([k, v], i) => { const x = P + i * (cw + 12); box(x, y, cw, 94, C.bg); text(k, x + 16, y + 34, 20, C.soft, 600); let s = 30; while (s > 18 && (g.font = `700 ${s}px Inter, sans-serif`, g.measureText(v).width > cw - 28)) s -= 1; text(v, x + 16, y + 74, s, C.ink, 700); }); y += 118;
  // Mapa por semana y su leyenda
  if (shapes.length) {
    // Una sola página si la tabla cabe con un mapa legible; si no, el mapa conserva su tamaño y la tabla sigue en la página siguiente.
    const names = m.tone.legend.map(e => { const sp = m.lots.find(x => (x.week ?? '') === e.key && x.from); return e.key === '' ? 'Sin semana' : sp?.byDate ? date(sp.from).slice(0, 6) : `Sem. ${e.key}${sp ? ' · ' + date(sp.from).slice(0, 6) : ''}`; }); g.font = '600 19px Inter, sans-serif';
    let legendRows = 1, run = P; for (const n of names) { const tw = g.measureText(n).width + 44; if (run + tw > W - P) { run = P; legendRows++; } run += tw + 14; }
    const table = 52 + sum(m.groups, gr => ROW + 10 + gr.items.length * ROW) + 58, room = bottom - y - (18 + legendRows * 34 + 46) - table, mh = Math.min(mapHeight(shapes, W - 2 * P, 420, 760), room >= 260 ? room : 760); await mapBox(cv, g, shapes, P, y, W - 2 * P, mh);
    y += mh + 18; let lx = P;
    for (const [i, e] of m.tone.legend.entries()) { const label = names[i]; g.font = '600 19px Inter, sans-serif'; const tw = g.measureText(label).width + 44; if (lx + tw > W - P) { lx = P; y += 34; } box(lx, y, 26, 22, e.color, 5); text(label, lx + 34, y + 18, 19, C.ink, 600); lx += tw + 14; }
    y += 46;
    const missing = m.lots.length - new Set(shapes.map(s => s.row.id)).size; if (missing > 0) { text(`${plural(missing, 'lote')} de la tabla no ${missing === 1 ? 'tiene' : 'tienen'} polígono en el mapa.`, P, y, 18, C.faint); y += 30; }
  }
  head();
  for (const gr of m.groups) {
    if (y + ROW * 2 > bottom) { start(false); head(); }
    box(P, y, W - 2 * P, ROW, C.band, 6);
    if (m.by === 'semana') box(P + 12, y + 9, 22, 22, colorOf(gr.key === '' ? null : gr.key), 5);
    text(gr.label + (gr.range ? '  ·  ' + gr.range : ''), P + (m.by === 'semana' ? 46 : 16), y + 28, 21, C.ink, 700, 'left', 620); numbers(gr.total, y + 28, 700); y += ROW + 2;
    for (const x of gr.items) {
      if (y + ROW > bottom) { start(false); head(); }
      const c = cells(x); c.forEach((v, i) => { const [, cx, wd] = cols[i]; if (m.by === 'finca' && i === 0) { box(P + 16, y + 10, 18, 18, colorOf(x.week), 4); text(v, P + 42 + cx, y + 27, 21, C.ink, 400, 'left', wd - 30); } else text(v, P + 16 + cx, y + 27, 21, C.ink, i === (m.many && m.by !== 'finca' ? 1 : m.by === 'finca' ? 2 : 0) ? 600 : 400, 'left', wd); });
      numbers(x, y + 27); g.fillStyle = C.line; g.fillRect(P, y + ROW - 1, W - 2 * P, 1); y += ROW;
    }
    y += 8;
  }
  const extra = [m.left.lots ? `No incluye ${plural(m.left.lots, 'lote')} marcado${m.left.lots === 1 ? '' : 's'} «No se cosecha»${m.left.tons ? `: ${num(m.left.tons)} Ton` : ''}.` : '', m.other ? `Aparte, lo cosecha Montelimar: ${plural(m.other.lots, 'lote')} · ${num(m.other.area)} ha · ${num(m.other.tons)} Ton.` : ''].filter(Boolean);
  if (y + 60 + extra.length * 30 > bottom) { start(false); }
  box(P, y, W - 2 * P, 50, C.petrol, 8); text(`Total · ${plural(m.total.lots, 'lote')}`, P + 16, y + 33, 22, '#fff', 700); numbers(m.total, y + 33, 700, '#fff'); extra.forEach((x, i) => text(x, P, y + 76 + i * 26, 18, C.faint));
  y += extra.length ? 64 + extra.length * 26 : 62; const foot = pages.length === 1 ? Math.min(H, Math.ceil(y) + 70) : H; if (pages.length === 1) [pages[0]] = crop(pages[0], foot);   // una sola página mide lo que ocupa
  pages.forEach((p, i) => { g = p.getContext('2d'); g.fillStyle = C.line; g.fillRect(P, foot - 60, W - 2 * P, 2); text('Negocios de Caña · CASUR', P, foot - 28, 18, C.soft, 600); if (pages.length > 1) text(`Página ${i + 1} de ${pages.length}`, W - P, foot - 28, 18, C.soft, 600, 'right'); });
  return pages;
}
