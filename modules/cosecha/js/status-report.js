/* Informes de cosecha en páginas A4 (1240 × 1754 px; la ficha de lote, apaisada): comparativo por finca, productor, zona o selección, y ficha de lote.
   De las mismas páginas salen el PDF y la imagen. Todas las cifras vienen de results.js (comparative): las mismas de la pantalla y del Excel.
   Todo texto se mide antes de dibujarse: se achica o se parte en renglones; nada se encima ni se recorta. */
import {num, signed, date, civil, plural} from '../../../core/harvest/format.js';
import {byFarm, byZone, comparative, delivered} from './results.js';
import {DIC, totalNotes} from './compare.js';
import {drawMap} from './program-report.js';

const C = {ink: '#1E293B', soft: '#475569', faint: '#64748B', line: '#D5DEE4', petrol: '#143A46', mid: '#1F5564', band: '#E6EEF1', bg: '#F5F8FA', up: '#1B7A47', down: '#B3372B', same: '#475569', green: '#6FA92F'};
const W = 1240, H = 1754, P = 56, ROW = 36;
const none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v, 2), D = v => none(v) ? '—' : signed(v, 2), PC = v => none(v) ? '—' : signed(v * 100, 1) + ' %', day = v => v ? date(v.slice(0, 10)) : '—';
const image = src => new Promise(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
/* ---------- Imagen satelital: los mismos mosaicos del mapa de la app. Si no hay conexión, el mapa sale sin fondo y lo dice. ---------- */
const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const merc = (lon, lat, z) => { const n = 256 * 2 ** z, s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
const rings = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
export async function satelliteMap(g, shapes, x, y, w, h) {
  const pts = shapes.flatMap(s => rings(s.feature.geometry).flatMap(p => p[0])); if (!pts.length || !navigator.onLine) return false;
  const lon = pts.map(p => p[0]), lat = pts.map(p => p[1]), box = [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
  // Encuadre: el lote ocupa hasta el 80 % del espacio. Se pide el nivel de mosaicos igual o más fino y se reduce, para no perder nitidez.
  const [a18, b18] = merc(box[0], box[3], 18), [c18, d18] = merc(box[2], box[1], 18), fit = Math.min(w * .8 / Math.max(1, c18 - a18), h * .8 / Math.max(1, d18 - b18)), z = Math.max(10, Math.min(18, Math.ceil(18 + Math.log2(fit)))), k = Math.min(1.5, fit * 2 ** (18 - z)), T = 256 * k;
  const at = (lo, la) => merc(lo, la, z).map(v => v * k), [ax, ay] = at(box[0], box[3]), [bx, by] = at(box[2], box[1]), ox = (ax + bx) / 2 - w / 2, oy = (ay + by) / 2 - h / 2, jobs = [];
  for (let tx = Math.floor(ox / T); tx <= Math.floor((ox + w) / T); tx++) for (let ty = Math.floor(oy / T); ty <= Math.floor((oy + h) / T); ty++) jobs.push(Promise.race([image(TILES.replace('{z}', z).replace('{x}', tx).replace('{y}', ty)), new Promise(ok => setTimeout(() => ok(null), 7000))]).then(img => ({img, tx, ty})));
  const tiles = await Promise.all(jobs); if (tiles.some(t => !t.img)) return false;
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip();
  for (const t of tiles) g.drawImage(t.img, x + t.tx * T - ox, y + t.ty * T - oy, T + .5, T + .5);
  for (const s of shapes) { g.beginPath(); for (const poly of rings(s.feature.geometry)) for (const ring of poly) { ring.forEach(([lo, la], i) => { const [mx, my] = at(lo, la); i ? g.lineTo(x + mx - ox, y + my - oy) : g.moveTo(x + mx - ox, y + my - oy); }); g.closePath(); }
    g.fillStyle = s.color + '59'; g.fill('evenodd'); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#FFD54A'; g.stroke(); }
  g.font = '700 22px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const s of shapes) { const an = s.feature.properties?.anchor, ring = rings(s.feature.geometry)[0]?.[0] || [], c = Array.isArray(an) ? an : [ring.reduce((n, p) => n + p[0], 0) / ring.length, ring.reduce((n, p) => n + p[1], 0) / ring.length], [mx, my] = at(c[0], c[1]), label = String(s.row.lot.lot || ''); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(label, x + mx - ox, y + my - oy); g.fillStyle = '#fff'; g.fillText(label, x + mx - ox, y + my - oy); }
  // Escala y atribución del proveedor.
  const mpp = 156543.03392 * Math.cos((box[1] + box[3]) / 2 * Math.PI / 180) / 2 ** z / k, m = [20, 50, 100, 200, 500, 1000, 2000, 5000].filter(v => v / mpp <= w * .3).pop() || 50, bw = m / mpp; g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(x + 14, y + h - 44, bw + 20, 32); g.fillStyle = C.ink; g.fillRect(x + 24, y + h - 22, bw, 4); g.font = '600 15px Inter, sans-serif'; g.textAlign = 'center'; g.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x + 24 + bw / 2, y + h - 27);
  g.font = '400 13px Inter, sans-serif'; g.textAlign = 'right'; const credit = 'Imagen: Esri, Maxar, Earthstar Geographics'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x + w - g.measureText(credit).width - 16, y + h - 24, g.measureText(credit).width + 16, 24); g.fillStyle = C.ink; g.fillText(credit, x + w - 8, y + h - 8);
  g.restore(); return true;
}


/* ---------- Lápiz: todo texto se mide antes de dibujarse ---------- */
const FONT = 'Inter, sans-serif';
function pen(g) {
  const set = (size, weight) => { g.font = `${weight} ${size}px ${FONT}`; }, width = (s, size = 17, weight = 400) => { set(size, weight); return g.measureText(String(s)).width; };
  const text = (s, x, y, {size = 17, color = C.ink, weight = 400, align = 'left'} = {}) => { set(size, weight); g.fillStyle = color; g.textAlign = align; g.fillText(String(s ?? ''), x, y); return g.measureText(String(s ?? '')).width; };
  /** Parte un texto en los renglones que hagan falta para un ancho; una palabra más larga que el renglón se parte por letras. */
  const wrap = (s, w, size = 17, weight = 400) => { set(size, weight); const lines = []; let cur = '';
    for (const word of String(s ?? '').split(/\s+/).filter(Boolean)) { let piece = word; const t = cur ? cur + ' ' + piece : piece; if (g.measureText(t).width <= w) { cur = t; continue; } if (cur) lines.push(cur); cur = '';
      while (g.measureText(piece).width > w && piece.length > 1) { let n = piece.length - 1; while (n > 1 && g.measureText(piece.slice(0, n)).width > w) n--; lines.push(piece.slice(0, n)); piece = piece.slice(n); } cur = piece; }
    if (cur) lines.push(cur); return lines.length ? lines : ['']; };
  /** El tamaño más grande, entre dos límites, con el que el texto cabe en un renglón. */
  const fit = (s, w, max, min, weight = 700) => { let size = max; while (size > min && width(s, size, weight) > w) size -= 1; return size; };
  const box = (x, y, w, h, color, r = 0) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }, rule = (x, y, w, color = C.line, h = 1) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  /** Flecha discreta: arriba si subió, abajo si bajó. */
  const arrow = (x, y, up, color, k = 1) => { const a = 10 * k, h = 9 * k; g.fillStyle = color; g.beginPath(); if (up) { g.moveTo(x, y); g.lineTo(x + a, y); g.lineTo(x + a / 2, y - h); } else { g.moveTo(x, y - h); g.lineTo(x + a, y - h); g.lineTo(x + a / 2, y); } g.closePath(); g.fill(); };
  /** Diferencia alineada a la derecha: definitiva en verde o rojo con flecha; a la fecha, en gris y sin flecha. */
  const diff = (s, v, xr, y, {size = 17, weight = 600, final = true} = {}) => { const live = none(v) || Math.abs(v) < 0.005 || !final, color = live ? C.same : v > 0 ? C.up : C.down, w = text(s, xr, y, {size, color, weight: live ? 400 : weight, align: 'right'}); const k = Math.max(1, size / 18); if (!live) arrow(xr - w - 6 - 10 * k, y - 2 * k, v > 0, color, k); return w + (live ? 0 : 8 + 10 * k); };
  /** Tamaño con el que una diferencia cabe en un ancho, contando su flecha si la lleva (la misma condición de `diff`). */
  const fitDiff = (s, v, w, max, min, {weight = 600, final = true} = {}) => { const live = none(v) || Math.abs(v) < 0.005 || !final; return fit(s, w - (live ? 0 : 8 + 10 * Math.max(1, max / 18)), max, min, live ? 400 : weight); };
  return {text, width, wrap, fit, fitDiff, box, rule, arrow, diff};
}
const canvas = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); return [cv, g]; };
const fonts = () => Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 30px Inter`))).catch(() => {});
const logoOf = () => image(new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href);
const cutText = m => m.cut ? date(m.cut.date) + (m.cut.incomplete ? ' · parcial' : '') : 'Sin báscula';
/** Encabezado corporativo compacto. El título ocupa lo que queda entre el logo y la fecha de corte: se achica y, si hace falta, sigue en otro renglón. */
function header(g, w, m, logo, first) {
  const p = pen(g);
  if (!first) { const room = w - 2 * P - 300, t = `${m.kicker} · ${m.title}`, size = p.fit(t, room, 20, 13), lines = p.wrap(t, room, size, 700), lh = size + 5;   // un título largo sigue en los renglones que necesite: nunca se corta
    lines.forEach((l, i) => p.text(l, P, 46 + i * lh, {size, color: C.petrol, weight: 700})); p.text(`Corte de báscula: ${cutText(m)}`, w - P, 46, {size: 16, color: C.soft, weight: 600, align: 'right'}); const end = 62 + (lines.length - 1) * lh; p.rule(P, end, w - 2 * P, C.petrol, 3); return end + 28; }
  const lw = logo ? 150 : 0, lh = logo ? lw * logo.height / logo.width : 0; if (logo) g.drawImage(logo, P, 38, lw, lh);
  const right = Math.max(p.width(cutText(m), 25, 700), p.width('CORTE DE BÁSCULA', 13, 700), p.width(`Emitido el ${date(civil(m.at))}`, 14)) + 4, x = P + (logo ? lw + 26 : 0), room = w - P - right - 32 - x;
  p.text('CORTE DE BÁSCULA', w - P, 56, {size: 13, color: C.faint, weight: 700, align: 'right'}); p.text(cutText(m), w - P, 88, {size: 25, color: C.petrol, weight: 700, align: 'right'}); p.text(`Emitido el ${date(civil(m.at))}`, w - P, 112, {size: 14, color: C.faint, align: 'right'});
  p.text(m.kicker.toUpperCase(), x, 56, {size: 14, color: C.mid, weight: 700});
  const size = p.fit(m.title, room, 34, 25), lines = p.wrap(m.title, room, size, 700), lh2 = size + 6; lines.forEach((l, i) => p.text(l, x, 92 + i * lh2, {size, color: C.petrol, weight: 700}));
  let y = 92 + (lines.length - 1) * lh2 + 26; for (const l of p.wrap(m.sub || '', room, 16)) { p.text(l, x, y, {size: 16, color: C.soft}); y += 22; }
  const end = Math.max(38 + lh + 14, y - 4, 128); p.rule(P, end, w - 2 * P, C.petrol, 4); p.rule(P, end + 4, w - 2 * P, C.green, 2); return end + 30;
}
function footer(pages, w, h, m) { pages.forEach((cv, i) => { const p = pen(cv.getContext('2d')); p.rule(P, h - 58, w - 2 * P, C.line, 2); p.text('CASUR · Negocios de Caña', P, h - 30, {size: 15, color: C.soft, weight: 600}); if (pages.length > 1) p.text(`Página ${i + 1} de ${pages.length}`, w - P, h - 30, {size: 15, color: C.soft, weight: 600, align: 'right'}); }); }

/* ---------- Bloques ---------- */
/** Franja de indicadores: una sola caja, con una celda por cifra. `tone`: valor con signo y flecha. */
function strip(g, cells, x, y, w, h = 86) {
  const p = pen(g), cw = w / cells.length; g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x + .75, y + .75, w - 1.5, h - 1.5, 8); g.stroke();
  cells.forEach((c, i) => { const cx = x + i * cw; if (i) p.rule(cx, y + 12, 1.5, C.line, h - 24); const lab = p.wrap(c.label, cw - 24, 13.5, 600).slice(0, 2); lab.forEach((l, k) => p.text(l, cx + 14, y + 24 + k * 16, {size: 13.5, color: C.faint, weight: 600}));
    const v = String(c.value), size = p.fit(v, cw - 28 - (c.diff !== undefined && c.final ? 30 : 0), h > 100 ? 34 : 25, 14), by = y + h - 18, k = Math.max(1, size / 18);
    if (c.diff !== undefined) { const live = none(c.diff) || Math.abs(c.diff) < 0.005 || !c.final, color = live ? C.ink : c.diff > 0 ? C.up : C.down; let tx = cx + 14; if (!live) { p.arrow(tx, by - 3 * k, c.diff > 0, color, k); tx += 10 * k + 7; } p.text(v, tx, by, {size, color, weight: 700}); }
    else p.text(v, cx + 14, by, {size, color: c.color || C.ink, weight: 700}); });
  return y + h + 22;
}
const STATE = {final: 'Finalizado', cosecha: 'En cosecha', pendiente: 'Pendiente'};
/** Tabla comparativa con columnas agrupadas: TCH (estimado, real, diferencia) y toneladas (estimadas, reales, diferencia). Devuelve la «y» final.
    `rows`: [{name, sub, c, state} | {section}] · `total`: {name, c} · `live`: todas las filas son a la fecha · `mark`: señalar con * el TCH a la fecha. */
function comparativeTable(S, t) {
  const g0 = () => S.g, w = S.w - 2 * P, defs = [{k: 'name', w: t.state ? 2.5 : 3.1}, ...(t.state ? [{k: 'state', w: 1.25}] : []), {k: 'area', w: .95}, {k: 'tchEst', w: 1}, {k: 'tchReal', w: 1.05}, {k: 'dTch', w: 1.15}, {k: 'tEst', w: 1.3}, {k: 'tReal', w: 1.3}, {k: 'dT', w: 1.4}, {k: 'varTch', w: 1.2}];
  const sum = defs.reduce((n, d) => n + d.w, 0), at = {}; let x = P; for (const d of defs) { at[d.k] = [x, d.w / sum * w]; x += d.w / sum * w; } const R = k => at[k][0] + at[k][1] - 10, span = (a, b) => [at[a][0], at[b][0] + at[b][1] - at[a][0]];
  const head = () => { const g = g0(), p = pen(g), y = S.y, h1 = 30, h2 = 30; p.box(P, y, w, h1 + h2, C.petrol, 6);
    for (const [a, b, label] of [['tchEst', 'dTch', 'TCH'], ['tEst', 'dT', 'TONELADAS']]) { const [gx, gw] = span(a, b); p.box(gx + 1, y + 1, gw - 2, h1 - 1, C.mid); p.text(label, gx + gw / 2, y + 21, {size: 14, color: '#fff', weight: 700, align: 'center'}); p.rule(gx, y + h1, 1, 'rgba(255,255,255,.35)', h2); p.rule(gx + gw, y + h1, 1, 'rgba(255,255,255,.35)', h2); }
    const one = (k, label) => { const [cx, cw] = at[k]; if (k === 'name') return void p.text(label, cx + 12, y + 37, {size: 15, color: '#fff', weight: 700}); const l = p.wrap(label, cw - 12, 14, 700); l.forEach((s, i) => p.text(s, cx + cw - 10, y + (l.length > 1 ? 26 : 37) + i * 17, {size: 14, color: '#fff', weight: 700, align: 'right'})); };
    one('name', t.first); if (t.state) p.text('Estado', at.state[0] + 8, y + 37, {size: 14, color: '#fff', weight: 700}); one('area', 'Área (ha)'); one('varTch', 'Variación % TCH');
    for (const [k, l] of [['tchEst', 'Estimado'], ['tchReal', t.live ? 'A la fecha' : 'Real'], ['dTch', 'Diferencia'], ['tEst', 'Estimadas'], ['tReal', 'Reales'], ['dT', 'Diferencia']]) p.text(l, R(k), y + h1 + 20, {size: 13.5, color: '#E3EEF2', weight: 600, align: 'right'});
    S.y = y + h1 + h2; };
  /** Renglones del nombre y alto de una fila, medidos antes de dibujarla. */
  const measure = (r, bold) => { const names = pen(g0()).wrap(r.name, at.name[1] - 22 - (r.indent ? 14 : 0), 16.5, bold || !r.indent ? 700 : 400); return {names, h: Math.max(ROW, names.length * 21 + (r.sub ? 17 : 0) + 15)}; };
  /** Franja de una sección (el productor). `more`: se repite al seguir en otra página. */
  const bandOf = (r, more) => { const names = pen(g0()).wrap(more ? `${r.section} (continúa)` : r.section, w * .6, 15.5, 700); return {names, h: names.length * 20 + 12}; };
  const band = (r, more = false) => { const {names, h} = bandOf(r, more), p = pen(g0()); p.box(P, S.y, w, h, C.band); names.forEach((s, k) => p.text(s, P + 12, S.y + 22 + k * 20, {size: 15.5, color: C.petrol, weight: 700})); if (r.side) p.text(r.side, P + w - 10, S.y + 22, {size: 14, color: C.soft, weight: 600, align: 'right'}); S.y += h; };
  let sec = null;
  /** `after`: alto que debe caber además de la fila (el TOTAL tras el último lote), para que nada quede solo en la página siguiente. */
  const line = (r, i, bold, after = 0) => { const {names, h} = measure(r, bold);
    if (S.y + h + after > S.bottom) { S.next(); head(); if (sec && !bold) band(sec, true); } const p = pen(g0()), y = S.y, c = r.c, base = y + (h - names.length * 21 - (r.sub ? 17 : 0)) / 2 + 16;
    if (bold) { p.box(P, y, w, h, C.band); p.rule(P, y, w, C.petrol, 2); } else if (i % 2) p.box(P, y, w, h, C.bg);
    names.forEach((s, k) => p.text(s, at.name[0] + 12 + (r.indent ? 14 : 0), base + k * 21, {size: 16.5, color: bold ? C.petrol : C.ink, weight: bold || !r.indent ? 700 : 400})); if (r.sub) p.text(r.sub, at.name[0] + 12, base + names.length * 21 - 3, {size: 13, color: C.faint});
    // Cada cifra se mide contra su columna y se achica si hace falta, con su flecha: ninguna invade la columna vecina.
    const mid = y + h / 2 + 6, room = k => at[k][1] - 16, num = (k, v, weight = bold ? 700 : 400) => p.text(v, R(k), mid, {size: p.fit(v, room(k), 16.5, 8, weight), weight, align: 'right'});
    const dif = (k, s, v, final) => p.diff(s, v, R(k), mid, {size: p.fitDiff(s, v, room(k), 16.5, 8, {final}), final});
    if (t.state && r.state) p.text(STATE[r.state], at.state[0] + 8, mid, {size: 14.5, color: r.state === 'final' ? C.petrol : C.soft, weight: 600});
    num('area', T(c.area)); num('tchEst', T(c.tchEst)); num('tchReal', T(c.tchReal) + (t.mark && c.kind !== 'final' && !none(c.tchReal) ? ' *' : ''), 700); num('tEst', T(c.tEst)); num('tReal', T(c.tReal), 700);
    // Las diferencias de TCH solo son definitivas (color y flecha) si el TCH lo es: no, si al total le faltan lotes sin área.
    dif('dTch', D(c.dTch), c.dTch, c.finalTch); dif('dT', D(c.dT), c.dT, c.final); dif('varTch', PC(c.varTch), c.varTch, c.finalTch);
    if (!bold) p.rule(P, y + h - 1, w, C.line); for (const k of ['tchEst', 'tEst', 'varTch']) p.rule(at[k][0], y, 1, C.line, h); S.y = y + h; };
  // Lo que una fila necesita debajo de sí: el último lote lleva consigo el TOTAL, y una franja de productor, su primera fila real.
  const rows = t.rows, last = rows.length - 1, totalH = t.total ? measure(t.total, true).h : 0, need = n => rows[n] && !rows[n].section ? measure(rows[n], false).h + (n === last ? totalH : 0) : 0;
  const first = !rows.length ? totalH : rows[0].section ? bandOf(rows[0]).h + need(1) : need(0);
  if (S.y + 60 + Math.max(ROW * 2, first) > S.bottom) S.next(); head(); let i = 0;
  rows.forEach((r, n) => { if (r.section) { if (S.y + bandOf(r).h + need(n + 1) > S.bottom) { S.next(); head(); } sec = r; band(r); i = 0; return; } line(r, i++, false, n === last ? totalH : 0); });
  sec = null; if (t.total) line(t.total, 0, true); pen(g0()).rule(P, S.y, w, C.petrol, 2); S.y += 20;
}
/** Páginas verticales: encabezado, y los bloques uno debajo de otro. */
async function portrait(m, build) {
  await fonts(); const logo = await logoOf(), pages = [], S = {w: W, bottom: H - 80, g: null, y: 0, next() { const [cv, g] = canvas(W, H); pages.push(cv); S.g = g; S.y = header(g, W, m, logo, pages.length === 1); }};
  S.next(); S.words = (s, {size = 14.5, color = C.faint, weight = 400} = {}) => { const lines = pen(S.g).wrap(s, W - 2 * P, size, weight); if (S.y + lines.length * (size + 6) > S.bottom) S.next(); lines.forEach(l => { pen(S.g).text(l, P, S.y + size, {size, color, weight}); S.y += size + 6; }); S.y += 6; };
  S.heading = s => { if (S.y + 40 + ROW * 4 > S.bottom) S.next(); pen(S.g).text(s, P, S.y + 22, {size: 21, color: C.petrol, weight: 700}); S.y += 36; };
  if (m.note) { const p = pen(S.g), lines = p.wrap(m.note, W - 2 * P - 28, 15, 600), h = lines.length * 21 + 16; p.box(P, S.y, W - 2 * P, h, '#FBF3DF', 6); lines.forEach((l, i) => p.text(l, P + 14, S.y + 24 + i * 21, {size: 15, color: '#7A4E06', weight: 600})); S.y += h + 16; }
  await build(S);
  // Una sola página mide lo que ocupa: sin media hoja en blanco al compartirla como imagen.
  if (pages.length === 1) { const h = Math.min(H, Math.ceil(S.y) + 84), [out, o] = canvas(W, h); o.drawImage(pages[0], 0, 0); pages[0] = out; footer(pages, W, h, m); return pages; }
  footer(pages, W, H, m); return pages;
}

/* ---------- Informes ---------- */
const REF = k => k === 'dic' ? `${DIC.plan} (${DIC.tag.toLowerCase()})` : 'plan oficial', zafra = m => `Zafra 20${m.zafra.replace('/', '-20')}`;
const KICKER = {todos: 'Comparativo de cosecha', cosecha: 'Lotes en cosecha', final: 'Cosechas finalizadas'};
/** `live`: todo en cosecha · `mark`: finalizados y en cosecha mezclados; el TCH del conjunto es a la fecha y lleva el asterisco de la tabla. */
const cellsOf = (c, live, mark = false) => [{label: 'Área (ha)', value: T(c.area)}, {label: 'TCH estimado', value: T(c.tchEst)}, {label: live || mark ? 'TCH a la fecha' : 'TCH real', value: T(c.tchReal) + (mark && !none(c.tchReal) ? ' *' : '')}, {label: 'Diferencia TCH', value: D(c.dTch), diff: c.dTch, final: c.finalTch},
  {label: 'Toneladas estimadas', value: T(c.tEst)}, {label: 'Toneladas reales', value: T(c.tReal)}, {label: 'Diferencia toneladas', value: D(c.dT), diff: c.dT, final: c.final}, {label: 'Variación % TCH', value: PC(c.varTch), diff: c.varTch, final: c.finalTch}];
/** Informe comparativo de lo que se está viendo. `which`: 'todos' (con entregas), 'cosecha' o 'final' · `k`: 'official' o 'dic' · `zones`: agrupar por zona. */
export function comparativeReport(R, m, {which = 'todos', k = 'official', zones = null} = {}) {
  // Por zona solo si hay más de una con entregas; si no, por productor, para que cada lote diga de quién es.
  const units = delivered(R, which), byZ = zones ? byZone(units, zones) : [], zoned = byZ.length > 1, groups = zoned ? byZ : byFarm(units), tot = comparative({units}, k), live = units.length > 0 && units.every(u => u.state !== 'final'), mark = !live && units.some(u => u.state !== 'final');
  const lot = u => ({name: u.name, c: comparative(u, k), state: u.state, indent: groups.length > 1}), people = new Set(units.map(u => u.farm)).size;
  return portrait({...m, kicker: KICKER[which], sub: `${zafra(m)} · Estimado: ${REF(k)} · ${plural(tot.lots || 0, 'lote')}${people > 1 ? ` · ${plural(people, 'productor', 'productores')}` : ''}`}, S => {
    if (!units.length) return S.words(which === 'final' ? 'Todavía no hay cosechas finalizadas.' : which === 'cosecha' ? 'No hay lotes en cosecha.' : 'Todavía no hay lotes con entregas.', {size: 17});
    S.y = strip(S.g, cellsOf(tot, live, mark), P, S.y, W - 2 * P);
    const total = {name: 'TOTAL', c: tot}, notes = () => { if (live) S.words('TCH a la fecha: toneladas recibidas sobre el área del lote, o sobre el área cortada si está registrada. Las diferencias de los lotes en cosecha no son un resultado definitivo.'); else if (mark) S.words('* Lote en cosecha: TCH a la fecha, no definitivo.');
      for (const n of totalNotes(tot, k)) S.words(n); };
    if (groups.length > 1) { comparativeTable(S, {first: zoned ? 'Zona' : 'Productor', live, mark, rows: groups.map(f => ({name: f.name, sub: plural(f.lots, 'lote'), c: comparative(f, k)})), total}); notes(); S.heading('Detalle por lote');
      comparativeTable(S, {first: 'Lote', live, mark, state: which === 'todos', rows: (zoned ? byFarm(units) : groups).flatMap(f => [{section: f.name, side: plural(f.lots, 'lote')}, ...f.units.map(lot)]), total}); }
    else { const own = groups[0], named = String(m.title).includes(own.name);   // un solo productor: se nombra, salvo que ya sea el título
      comparativeTable(S, {first: 'Lote', live, mark, state: which === 'todos' && mark, rows: [...(named ? [] : [{section: own.name, side: plural(own.lots, 'lote')}]), ...units.map(u => ({...lot(u), indent: !named}))], total}); notes(); }
  });
}
/** Ficha de un lote (o de un grupo que no se puede separar), en una página apaisada: datos a la izquierda y mapa a la derecha. */
export async function lotReport(u, m, {shapes = [], k = 'official'} = {}) {
  await fonts(); const logo = await logoOf(), LW = H, done = u?.state === 'final', c = u ? comparative(u, k) : null, left = 700;
  const notes = !u ? [] : [!done ? 'Lote en cosecha: las cifras son a la fecha y no constituyen un resultado definitivo.' : '', c.kind === 'fecha' && !none(c.tchReal) && !done ? 'TCH a la fecha: toneladas recibidas sobre el área del lote.' : '', u.unsettled ? 'Resultado pendiente de conciliación con los demás lotes del grupo.' : '', m.note || ''].filter(Boolean);
  // Lienzo de trabajo con lugar para todas las notas, por largas que sean; `close` lo recorta a lo que ocupa la ficha.
  const probe = pen(canvas(8, 8)[1]), noteLines = notes.flatMap(n => probe.wrap(n, left, 15)), [cv, g] = canvas(LW, W * 2 + noteLines.length * 22), p = pen(g), MAP = 560;
  /** La página mide lo que ocupa la ficha: sin espacio en blanco debajo. */
  const close = end => { const [out, o] = canvas(LW, end + 96); o.drawImage(cv, 0, 0); footer([out], LW, end + 96, m); return [out]; };
  let y = header(g, LW, {...m, kicker: 'Ficha de lote', sub: `${zafra(m)} · Estimado: ${REF(k)}`}, logo, true);
  if (!u) { p.text('Este lote no tiene estimación ni entregas: todavía no hay resultado que informar.', P, y + 20, {size: 18, color: C.soft}); return close(y + 60); }
  const mapX = P + left + 34, mapW = LW - P - mapX, top = y;
  y = strip(g, [{label: 'Estado', value: STATE[u.state], color: done ? C.petrol : C.mid}, {label: 'Área (ha)', value: T(c.area)}, {label: 'Recepción de caña', value: u.first ? `${day(u.first)} al ${day(u.last)}` : 'Sin ingresos'}], P, y, left, 104);
  // Tabla: TCH y toneladas, estimado contra real.
  const cols = [[0, 170], [170, 130], [300, 130], [430, 135], [565, 135]], heads = ['', 'Estimado', done ? 'Real' : 'A la fecha', 'Diferencia', 'Variación %'], rh = 78; p.box(P, y, left, 46, C.petrol, 6);
  heads.forEach((hd, i) => i && p.text(hd, P + cols[i][0] + cols[i][1] - 14, y + 30, {size: 15.5, color: '#fff', weight: 700, align: 'right'})); y += 46;
  const rowsOf = [['TCH', c.tchEst, c.tchReal, c.dTch, c.varTch], ['Toneladas', c.tEst, c.tReal, c.dT, c.tEst > 0 && !none(c.dT) ? c.dT / c.tEst : null]];
  rowsOf.forEach((r, i) => { if (i % 2) p.box(P, y, left, rh, C.bg); const mid = y + rh / 2 + 9, R = n => P + cols[n][0] + cols[n][1] - 14; p.text(r[0], P + 16, mid, {size: 21, color: C.petrol, weight: 700});
    // Cada cifra se ajusta al ancho de su columna, con su flecha.
    const room = n => cols[n][1] - 22, num = (n, v, weight) => p.text(v, R(n), mid, {size: p.fit(v, room(n), 23, 10, weight), weight, align: 'right'}), dif = (n, s, v) => p.diff(s, v, R(n), mid, {size: p.fitDiff(s, v, room(n), 22, 10, {final: done}), final: done});
    num(1, T(r[1]), 400); num(2, T(r[2]), 700); dif(3, D(r[3]), r[3]); dif(4, PC(r[4]), r[4]); p.rule(P, y + rh - 1, left, C.line); y += rh; });
  p.rule(P, y, left, C.petrol, 2); y += 24;
  // Resultado en grande: lo que el lote dio de más o de menos.
  y = strip(g, [{label: done ? 'Diferencia toneladas' : 'Diferencia toneladas a la fecha', value: none(c.dT) ? '—' : D(c.dT) + ' t', diff: c.dT, final: done}, {label: done ? 'Variación % TCH' : 'Variación % TCH a la fecha', value: PC(c.varTch), diff: c.varTch, final: done}], P, y, left, 128);
  for (const l of noteLines) { p.text(l, P, y + 14, {size: 15, color: C.faint}); y += 22; }
  // Mapa: imagen satelital real si hay conexión; si no, el contorno y el aviso.
  const mh = Math.max(MAP, y - top); if (shapes.length) { const sat = await satelliteMap(g, shapes, mapX, top, mapW, mh).catch(() => false); if (!sat) { p.box(mapX, top, mapW, mh, C.bg, 12); drawMap(g, shapes, mapX, top, mapW, mh); const note = 'Sin imagen satelital: se muestra el contorno del lote.'; p.box(mapX + 10, top + mh - 38, p.width(note, 14) + 20, 28, 'rgba(255,255,255,.92)', 6); p.text(note, mapX + 20, top + mh - 19, {size: 14, color: C.soft}); }
    g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.roundRect(mapX, top, mapW, mh, 12); g.stroke(); }
  else { p.box(mapX, top, mapW, mh, C.bg, 12); p.text('El lote no tiene polígono en el Maestro.', mapX + mapW / 2, top + mh / 2, {size: 16, color: C.faint, align: 'center'}); }
  return close(top + mh + 26);
}
