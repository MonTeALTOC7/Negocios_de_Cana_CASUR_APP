/* Programación de cosecha para productores: páginas listas para imprimir o enviar (PNG y PDF), con el mapa coloreado por semana.
   Usa las mismas filas y la misma capa de colores que la pantalla. Los polígonos son los del Maestro: un lote sin polígono va en la
   tabla y no en el mapa. Las páginas se dibujan una sola vez y de ahí salen la imagen y el PDF. */
import {num, date, moment, civil, plural} from '../../../core/harvest/format.js';
import {reference, weekName} from '../../../core/harvest/program.js';
import {farmOf} from './metrics.js';
import {paint, inkOn, shade, NONE} from './map-layers.js';
import {NAME, DIC} from './compare.js';
import {dayOrMonth} from '../../../core/harvest/format.js';

const C = {ink: '#1E293B', soft: '#475569', faint: '#64748B', line: '#D5DEE4', petrol: '#143A46', band: '#EEF3F6', bg: '#F6F8FA', land: '#F1F4EE'};
export const NOTE = 'Programación sujeta a cambios según clima y operación.';
const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
/** Lo que se le dice a un productor es el plan oficial. El reestimado de diciembre, todavía no oficial, solo sale si se pide. */
const aside = l => l.montelimar ? {area: l.montelimar.area, tch: null, tons: l.montelimar.tons} : l.plan ? {area: l.plan.area, tch: null, tons: null} : null;
const estimate = (l, withDic) => withDic ? reference.ajuste(l) || (l.withheld ? {area: l.dic?.area ?? null, tch: null, tons: null} : aside(l)) : reference.oficial(l) || aside(l);
const natural = (a, b) => String(a).localeCompare(String(b), 'es', {numeric: true});

/** Modelo del reporte: lotes programados, agrupados por semana o por finca. */
export function programModel(rows, {title, zafra, at, group = 'semana', selection = false, planDate = null, withDic = false, dicDate = null}) {
  // Un lote recién separado sigue la programación del que salió.
  const dic = withDic, all = new Map(rows.map(r => [r.id, r.lot])), from = l => dic && !l.plan && !l.week && reference.dic(l) && all.get(l.splitFrom) || null;
  const list = rows.filter(r => (r.lot.plan || r.lot.montelimar || (dic && (r.lot.week ? reference.dic(r.lot) : from(r.lot)))) && r.lot.aptitude !== 'excluida').map(r => { const l = from(r.lot) ? {...r.lot, week: from(r.lot).week, front: r.lot.front || from(r.lot).front, cutType: r.lot.cutType || from(r.lot).cutType} : r.lot, e = estimate(l, dic); return {id: r.id, row: l === r.lot ? r : {...r, lot: l}, farm: l.name || 'Sin nombre', farmKey: farmOf(l), lot: l.lot || l.code || '', week: l.week?.week ?? null, weekLabel: weekName(l.week), byDate: !!l.week?.byDate, from: l.week?.from || null, to: l.week?.to || null, day: l.week?.day || null, front: l.front || '', cut: l.cutType || '', area: e?.area ?? null, tch: e?.tch ?? null, tons: e?.tons ?? null}; });
  // Lo que se decidió no cosechar no se le programa a nadie; se dice cuánto es, para que cuadre con el plan.
  const out = rows.filter(r => r.lot.plan && r.lot.aptitude === 'excluida'), left = {lots: out.length, tons: sum(out, r => estimate(r.lot, dic)?.tons)};
  const order = (a, b) => (a.week ?? 999) - (b.week ?? 999) || natural(a.farm, b.farm) || natural(a.lot, b.lot);
  const farms = new Set(list.map(x => x.farmKey)), many = farms.size > 1, by = group === 'finca' && many ? 'finca' : 'semana', groups = new Map();
  for (const x of list.slice().sort(by === 'finca' ? (a, b) => natural(a.farm, b.farm) || order(a, b) : order)) { const k = by === 'finca' ? x.farmKey : x.week ?? ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const weeks = [...new Set(list.map(x => x.week).filter(w => w !== null))].sort((a, b) => a - b), span = w => list.find(x => x.week === w && x.from);
  const total = l => { const area = sum(l, x => x.area), tons = sum(l, x => x.tons); return {lots: l.length, area, tons, tch: area > 0 && l.every(x => x.tons !== null) ? tons / area : dic ? (a => a > 0 ? tons / a : null)(sum(l.filter(x => x.tons !== null), x => x.area)) : null}; };
  return {title, zafra, at, planDate, left, dicDate, base: dic ? 'dic' : 'oficial', by, many, selection, lots: list, groups: [...groups].map(([key, items]) => ({key, label: by === 'finca' ? items[0].farm : key === '' ? 'Sin semana programada' : items[0].weekLabel, range: by === 'semana' && items[0].from ? `${date(items[0].from)} al ${date(items[0].to)}` : '', items, total: total(items)})),
    total: total(list), weeks, first: weeks.length ? span(weeks[0])?.from || null : null, last: weeks.length ? span(weeks.at(-1))?.to || null : null, tone: paint(list.map(x => x.row), 'semana')};
}
const image = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const rings = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];

/** Dibuja los polígonos dentro de un recuadro, a escala y sin deformar. Devuelve cuántos metros mide un píxel. */
export function drawMap(g, shapes, x, y, w, h, {label = s => s.row.lot.lot || '', font = 'Inter, sans-serif'} = {}) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const s of shapes) for (const poly of rings(s.feature.geometry)) for (const [lon, lat] of poly[0]) { if (lon < a) a = lon; if (lon > c) c = lon; if (lat < b) b = lat; if (lat > d) d = lat; }
  if (!Number.isFinite(a)) return null;
  const k = Math.cos((b + d) / 2 * Math.PI / 180), pad = 22, dx = Math.max((c - a) * k, 1e-6), dy = Math.max(d - b, 1e-6), scale = Math.min((w - 2 * pad) / dx, (h - 2 * pad) / dy), ox = x + (w - dx * scale) / 2, oy = y + (h - dy * scale) / 2;
  const px = lon => ox + (lon - a) * k * scale, py = lat => oy + (d - lat) * scale;
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 14); g.clip(); g.fillStyle = C.land; g.fillRect(x, y, w, h);
  const boxes = [];
  for (const s of shapes) {
    let l = Infinity, t = Infinity, r = -Infinity, bt = -Infinity; g.beginPath();
    for (const poly of rings(s.feature.geometry)) for (const ring of poly) { ring.forEach(([lon, lat], i) => { const X = px(lon), Y = py(lat); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); if (X < l) l = X; if (X > r) r = X; if (Y < t) t = Y; if (Y > bt) bt = Y; }); g.closePath(); }
    g.fillStyle = s.color; g.fill('evenodd'); const tiny = shapes.length > 60; g.lineWidth = tiny ? 1.4 : 1.5; g.strokeStyle = tiny ? shade(s.color) : '#12252D'; g.stroke();   // con muchos lotes manda el color, no el contorno
    boxes.push([s, l, t, r, bt]);
  }
  // Identificación del lote: solo donde el nombre cabe dentro de su polígono.
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [s, l, t, r, bt] of boxes) {
    const text = String(label(s)); if (!text) continue; const size = Math.min(26, Math.max(13, (bt - t) * 0.42)); g.font = `700 ${size}px ${font}`;
    if (g.measureText(text).width + 6 > r - l || size + 4 > bt - t) continue;
    const an = s.feature.properties?.anchor, X = Array.isArray(an) ? px(an[0]) : (l + r) / 2, Y = Array.isArray(an) ? py(an[1]) : (t + bt) / 2;
    g.fillStyle = s.ink || inkOn(s.color); g.fillText(text, X, Y);
  }
  g.restore(); g.textBaseline = 'alphabetic';
  return 111320 / scale;
}
const niceBar = meters => { const steps = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000]; return steps.filter(s => s <= meters).pop() || 50; };

/**
 * @param m modelo de programModel · @param shapes [{row, feature, color, ink}] con la capa «semana»
 * @returns canvases de 1240 × 1754 px (A4 vertical)
 */
export async function programPages(m, shapes = []) {
  await Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 30px Inter`))).catch(() => {});
  const logo = await image(new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href), W = 1240, H = 1754, P = 64, ROW = 40, pages = [];
  let cv, g, y;
  const text = (s, x, yy, size = 22, color = C.ink, weight = 400, align = 'left', w = 0) => { g.font = `${weight} ${size}px Inter, sans-serif`; g.fillStyle = color; g.textAlign = align; let v = String(s ?? ''); if (w && g.measureText(v).width > w) { while (v.length > 1 && g.measureText(v + '…').width > w) v = v.slice(0, -1); v += '…'; } g.fillText(v, x, yy); };
  const box = (x, yy, w, h, color, r = 12) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, yy, w, h, r); g.fill(); };
  const colorOf = week => m.tone.legend.find(e => e.key === (week ?? ''))?.color || NONE;
  // Columnas: con varias fincas se agrega la finca (o la semana, si se agrupa por finca).
  const cols = m.by === 'finca' ? [['Semana', 0, 150], ['Fechas', 150, 300], ['Lote', 456, 120], ['Frente', 580, 110], ['Corte', 694, 150]] : m.many ? [['Finca', 0, 330], ['Lote', 336, 110], ['Frente', 450, 110], ['Corte', 564, 280]] : [['Lote', 0, 200], ['Frente', 206, 200], ['Corte', 410, 430]];
  const nums = [['Área ha', W - 2 * P - 300], ['TCH', W - 2 * P - 160], ['Toneladas', W - 2 * P - 14]];
  const head = () => { box(P, y, W - 2 * P, 46, C.petrol, 8); cols.forEach(([h, x]) => text(h, P + 16 + x, y + 31, 20, '#fff', 700)); nums.forEach(([h, x]) => text(h, P + x, y + 31, 20, '#fff', 700, 'right')); y += 52; };
  const numbers = (v, yy, weight = 400, color = C.ink) => { text(v.area === null ? '—' : num(v.area), P + nums[0][1], yy, 21, color, weight, 'right'); text(v.tch === null ? '—' : num(v.tch), P + nums[1][1], yy, 21, color, weight, 'right'); text(v.tons === null ? '—' : num(v.tons), P + nums[2][1], yy, 21, color, 700, 'right'); };
  const cells = x => m.by === 'finca' ? [x.week === null ? 'Sin semana' : x.byDate ? date(x.from).slice(0, 6) : 'Semana ' + x.week, x.from ? `${date(x.from)} al ${date(x.to)}` : x.day ? date(x.day) : '—', x.lot, x.front || '—', x.cut || '—'] : m.many ? [x.farm, x.lot, x.front || '—', x.cut || '—'] : ['Lote ' + x.lot, x.front ? 'Frente ' + x.front : '—', x.cut || '—'];
  const start = first => {
    cv = document.createElement('canvas'); cv.width = W; cv.height = H; g = cv.getContext('2d'); g.textBaseline = 'alphabetic'; pages.push(cv);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); const band = first ? 176 : 96; g.fillStyle = C.petrol; g.fillRect(0, 0, W, band);
    if (first) {
      if (logo) { box(P, 46, 200, 86, '#fff'); g.drawImage(logo, P + 12, 55, 176, 176 * logo.height / logo.width); } const X = P + (logo ? 226 : 0);
      text('PROGRAMACIÓN DE COSECHA', X, 70, 24, '#BFD9E2', 700); let big = 44; while (big > 28 && (g.font = `700 ${big}px Inter, sans-serif`, g.measureText(m.title).width > 560)) big -= 2; text(m.title, X, 118, big, '#fff', 700, 'left', 560);
      text(`Zafra 20${m.zafra.replace('/', '-20')}${m.selection ? ' · Selección de lotes' : ''}${m.base === 'dic' ? ` · ${DIC.plan} no oficial` : ''}`, X, 152, 23, '#DCEAEF');
      text('Negocios de Caña · CASUR', W - P, 70, 23, '#fff', 600, 'right'); text(`Emitida el ${date(civil(m.at))}`, W - P, 118, 25, '#fff', 700, 'right'); text(moment(m.at).slice(-5) + ' h', W - P, 152, 21, '#BFD9E2', 400, 'right');
    } else { text('PROGRAMACIÓN DE COSECHA', P, 42, 20, '#BFD9E2', 700); text(m.title, P, 76, 28, '#fff', 700, 'left', 760); text(`Emitida el ${date(civil(m.at))}`, W - P, 76, 22, '#fff', 600, 'right'); }
    y = band + 28;
  };
  const bottom = H - 96;
  start(true);
  // Resumen
  const cw = (W - 2 * P - 36) / 4, kp = [['Lotes programados', num(m.total.lots, 0)], ['Área', `${num(m.total.area)} ha`], [m.base === 'dic' ? `${DIC.short} · no oficial` : `Toneladas · ${NAME.plan}`, `${num(m.total.tons)} t`], ['Período', m.first ? `${date(m.first)} al ${date(m.last)}` : '—']];
  kp.forEach(([k, v], i) => { const x = P + i * (cw + 12); box(x, y, cw, 94, C.bg); text(k, x + 16, y + 34, 20, C.soft, 600); let s = 30; while (s > 18 && (g.font = `700 ${s}px Inter, sans-serif`, g.measureText(v).width > cw - 28)) s -= 1; text(v, x + 16, y + 74, s, C.ink, 700); }); y += 118;
  // Mapa por semana y su leyenda
  if (shapes.length) {
    // Una sola página si la tabla cabe con un mapa legible; si no, el mapa conserva su tamaño y la tabla sigue en la página siguiente.
    const names = m.tone.legend.map(e => { const sp = m.lots.find(x => (x.week ?? '') === e.key && x.from); return e.key === '' ? 'Sin semana' : sp?.byDate ? date(sp.from).slice(0, 6) : `Sem. ${e.key}${sp ? ' · ' + date(sp.from).slice(0, 6) : ''}`; }); g.font = '600 19px Inter, sans-serif';
    let legendRows = 1, run = P; for (const n of names) { const tw = g.measureText(n).width + 44; if (run + tw > W - P) { run = P; legendRows++; } run += tw + 14; }
    const table = 52 + sum(m.groups, gr => ROW + 10 + gr.items.length * ROW) + 58, room = bottom - y - (18 + legendRows * 34 + 46) - table, mh = room >= 300 ? Math.min(room, 760) : 520, mpp = drawMap(g, shapes, P, y, W - 2 * P, mh);
    g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.roundRect(P, y, W - 2 * P, mh, 14); g.stroke();
    if (mpp) { const meters = niceBar(mpp * 220), bw = meters / mpp, bx = W - P - 24 - bw, by = y + mh - 26; box(bx - 12, by - 30, bw + 24, 44, 'rgba(255,255,255,.88)', 8); g.fillStyle = C.ink; g.fillRect(bx, by, bw, 4); g.fillRect(bx, by - 6, 2, 10); g.fillRect(bx + bw - 2, by - 6, 2, 10); text(meters >= 1000 ? `${num(meters / 1000, 0)} km` : `${meters} m`, bx + bw / 2, by - 10, 18, C.ink, 600, 'center'); }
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
  if (y + (m.left.lots ? 90 : 60) > bottom) { start(false); }
  box(P, y, W - 2 * P, 50, C.petrol, 8); text(`Total · ${plural(m.total.lots, 'lote')}`, P + 16, y + 33, 22, '#fff', 700); numbers(m.total, y + 33, 700, '#fff'); if (m.left.lots) text(`No incluye ${plural(m.left.lots, 'lote')} marcado${m.left.lots === 1 ? '' : 's'} «No se cosecha»${m.left.tons ? `: ${num(m.left.tons)} t` : ''}.`, P, y + 76, 18, C.faint);
  pages.forEach((p, i) => { g = p.getContext('2d'); g.fillStyle = C.line; g.fillRect(P, H - 70, W - 2 * P, 2); text(NOTE + (m.base === 'dic' ? ` ${DIC.plan}${m.dicDate ? (m.dicDate.length > 7 ? ` del ${dayOrMonth(m.dicDate)}` : '') : ''}, no oficial.` : m.planDate ? ` Plan ${NAME.official ? 'oficial ' : ''}del ${date(m.planDate)}.` : ''), P, H - 36, 19, C.faint); text(pages.length > 1 ? `CASUR · Página ${i + 1} de ${pages.length}` : 'Negocios de Caña · CASUR', W - P, H - 36, 19, C.soft, 600, 'right'); });
  return pages;
}
/** Varias páginas en una sola imagen, una debajo de otra. */
export function stack(pages) { if (pages.length === 1) return pages[0]; const cv = document.createElement('canvas'); cv.width = pages[0].width; cv.height = sum(pages, p => p.height); const g = cv.getContext('2d'); let y = 0; for (const p of pages) { g.drawImage(p, 0, y); y += p.height; } return cv; }

/* ---------- PDF: cada página es su imagen, al tamaño exacto ---------- */
const blobOf = (cv, type, q) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error('No se pudo generar la página.')), type, q));
export async function pdfOf(pages, {title = 'Cosecha CASUR', widthPt = 595.28} = {}) {
  const enc = new TextEncoder(), parts = [], offsets = []; let size = 0;
  const push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; parts.push(u); size += u.length; }, obj = (n, body) => { offsets[n] = size; push(`${n} 0 obj\n`); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
  const safe = String(title).normalize('NFD').replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, ' ');
  push('%PDF-1.4\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i], jpg = new Uint8Array(await (await blobOf(p, 'image/jpeg', 0.92)).arrayBuffer()), wp = p.width > 1240 ? widthPt * 1.41421 : widthPt, h = wp * p.height / p.width, n = 3 + i * 3, content = `q ${wp.toFixed(2)} 0 0 ${h.toFixed(2)} 0 0 cm /Im0 Do Q`;   // apaisada solo la página de lienzo ancho (la ficha): una vertical recortada a su contenido conserva el ancho A4
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wp.toFixed(2)} ${h.toFixed(2)}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(n + 2, [`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream']);
  }
  const info = 3 + pages.length * 3; obj(info, `<< /Title (${safe}) /Producer (App Maestra CASUR) >>`);
  const xref = size; push(`xref\n0 ${info + 1}\n0000000000 65535 f \n`); for (let n = 1; n <= info; n++) push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, {type: 'application/pdf'});
}
