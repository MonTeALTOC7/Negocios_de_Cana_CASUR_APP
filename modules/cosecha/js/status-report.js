/* Informes de cosecha en páginas verticales: comparativo (general, por finca, bloque, lote o selección) y ejecutivo de zafra. De las mismas páginas
   salen el PDF y la imagen. Todas las cifras vienen de results.js: las mismas de la pantalla y del Excel.
   Todo texto se mide antes de dibujarse: se achica o se parte en renglones; nada se encima ni se recorta. */
import {num, signed, date, arrival, arrivalText, civil, plural} from '../../../core/harvest/format.js';
import {weekShort, OFFICIAL} from '../../../core/harvest/program.js';
import {byFarm, byZone, comparative, delivered, entries, season, shown, SOFT, countText, madeWord, dateWord} from './results.js';
import {ORIGIN} from './settlement.js';
import {NAMES, totalNotes, refLabel} from './compare.js';
import {icon, WIDE} from './report-icons.js';
import {canvas, crop, density, fonts, logoOf, mapBox, mapHeight, pictureOf, stack} from './map-image.js';

const C = {ink: '#1E293B', soft: '#475569', faint: '#64748B', line: '#D5DEE4', petrol: '#143A46', mid: '#1F5564', band: '#E6EEF1', bg: '#F5F8FA', up: '#1B7A47', down: '#B3372B', same: '#475569', green: '#6FA92F', real: '#1B6F8A', plan: '#8FA3AE', fire: '#C2570C'};
const W = 1240, H = 1754, P = 52, IW = W - 2 * P;
const none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v, 2), D = v => none(v) ? '—' : signed(v, 2), PC = v => none(v) ? '—' : signed(v * 100, 1) + ' %', SH = v => none(v) ? '—' : num(v * 100, 1) + ' %', short = v => v ? date(v.slice(0, 10)).slice(0, 6) : '—', brief = v => { if (!v) return '—'; const a = arrival(v); return a.day.slice(0, 6) + (a.hour ? ' ' + a.hour : ''); }, full = v => v ? arrivalText(v) : '—', soft = (c, v) => c.soft && !none(v) ? ' ‡' : '';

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
/** Fecha del corte y, si el último ingreso es de ese día, su hora: la que trae la báscula. */
const cutText = m => m.cut ? date(m.cut.date) + (m.hour ? ' ' + m.hour : '') : 'Sin báscula';
/** Encabezado corporativo compacto. El título ocupa lo que queda entre el logo y la fecha de corte: se achica y, si hace falta, sigue en otro renglón. */
function header(g, w, m, logo, first) {
  const p = pen(g);
  if (!first) { const room = w - 2 * P - 330, t = `${m.kicker} · ${m.title}`, size = p.fit(t, room, 20, 14), lines = p.wrap(t, room, size, 700), lh = size + 5;   // un título largo sigue en los renglones que necesite: nunca se corta
    lines.forEach((l, i) => p.text(l, P, 46 + i * lh, {size, color: C.petrol, weight: 700})); p.text(m.paid ? `${ORIGIN}: ${date(m.paid)}` : `Báscula: ${cutText(m)}`, w - P, 46, {size: 17, color: C.soft, weight: 600, align: 'right'}); const end = 62 + (lines.length - 1) * lh; p.rule(P, end, w - 2 * P, C.petrol, 3); return end + 26; }
  const lw = logo ? 160 : 0, lh = logo ? lw * logo.height / logo.width : 0; if (logo) g.drawImage(logo, P, 36, lw, lh);
  const top = m.paid ? ORIGIN.toUpperCase() + ' AL' : 'DATOS DE BÁSCULA AL', when = m.paid ? date(m.paid) : cutText(m), right = Math.max(p.width(when, 25, 700), p.width(top, 13.5, 700)) + 4, x = P + (logo ? lw + 26 : 0), room = w - P - right - 32 - x;
  p.text(top, w - P, 60, {size: 13.5, color: C.faint, weight: 700, align: 'right'}); p.text(when, w - P, 94, {size: 25, color: C.petrol, weight: 700, align: 'right'});
  p.text(m.kicker.toUpperCase(), x, 56, {size: 15, color: m.fire ? C.fire : C.mid, weight: 700});
  // Si no cabe en un renglón, se parte entre el productor y su lote o bloque, no en medio de un nombre.
  const parts = p.width(m.title, 26, 700) > room ? String(m.title).split(/ · (?=Bloque |Lotes? )/) : [m.title], size = Math.min(...parts.map(t => p.fit(t, room, parts.length > 1 ? 30 : 36, 26))), lines = parts.flatMap(t => p.wrap(t, room, size, 700)), lh2 = size + 6; lines.forEach((l, i) => p.text(l, x, 94 + i * lh2, {size, color: C.petrol, weight: 700}));
  let y = 94 + (lines.length - 1) * lh2 + 28; for (const l of p.wrap(m.sub || '', room, 17)) { p.text(l, x, y, {size: 17, color: C.soft}); y += 23; }
  const end = Math.max(36 + lh + 14, y - 5, 130); p.rule(P, end, w - 2 * P, C.petrol, 4); p.rule(P, end + 4, w - 2 * P, C.green, 2); return end + 26;
}
function footer(pages, w, h, from = 0, of = pages.length) { pages.forEach((cv, i) => { const p = pen(cv.getContext('2d')); p.rule(P, h - 54, w - 2 * P, C.line, 2); p.text('Negocios de Caña · CASUR', P, h - 26, {size: 15, color: C.soft, weight: 600}); if (of > 1) p.text(`Página ${from + i + 1} de ${of}`, w - P, h - 26, {size: 15, color: C.soft, weight: 600, align: 'right'}); }); }

/* ---------- Bloques de página ---------- */
/** Ancho de cada indicador según su contenido: el mismo tamaño de cifra para todos —el mayor con el que caben— y lo que sobra, repartido en proporción. */
function measure(p, cells, w) {
  let size = 28, need = []; do { size--; need = cells.map(c => 26 + Math.max(p.width(c.label, 14.5, 600), p.width(c.value, size, 700) + (c.diff !== undefined && c.final ? 7 + 10 * Math.max(1, size / 18) : 0))); } while (size > 14 && need.reduce((n, x) => n + x, 0) > w);
  const sum = need.reduce((n, x) => n + x, 0); return {size, wide: need.map(x => x * w / sum)};
}
/** Franja de indicadores: una sola caja, con una celda por cifra. `diff`: valor con signo y flecha · `fluid`: cada celda mide lo que su contenido pide · `unit`: unidad debajo del valor. */
function strip(g, cells, x, y, w, h = 90) {
  const p = pen(g), fluid = cells.some(c => c.fluid) ? measure(p, cells, w) : null, unit = w / cells.reduce((n, c) => n + (c.w || 1), 0); let next = x; g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x + .75, y + .75, w - 1.5, h - 1.5, 8); g.stroke();
  cells.forEach((c, i) => { const cw = fluid ? fluid.wide[i] : unit * (c.w || 1), cx = next; next += cw; if (i) p.rule(cx, y + 12, 1.5, C.line, h - 24); const lab = p.wrap(c.label, cw - (fluid ? 14 : 24), 14.5, 600).slice(0, 2); lab.forEach((l, k) => p.text(l, cx + 14, y + 24 + k * 16, {size: 14.5, color: C.faint, weight: 600}));
    const v = String(c.value), size = fluid ? fluid.size : p.fit(v, cw - 28 - (c.diff !== undefined && c.final ? 30 : 0), h > 100 ? 34 : 27, 14), by = y + h - (fluid ? 33 : 18), k = Math.max(1, size / 18);
    if (c.diff !== undefined) { const live = none(c.diff) || Math.abs(c.diff) < 0.005 || !c.final, color = live ? C.ink : c.diff > 0 ? C.up : C.down; let tx = cx + 14; if (!live) { p.arrow(tx, by - 3 * k, c.diff > 0, color, k); tx += 10 * k + 7; } p.text(v, tx, by, {size, color, weight: 700}); }
    else p.text(v, cx + 14, by, {size, color: c.color || C.ink, weight: 700});
    if (c.unit) p.text(c.unit, cx + 14, by + 20, {size: 14.5, color: C.faint, weight: 600}); });
  return y + h + 22;
}
const STATE = {final: 'Finalizado', cosecha: 'En cosecha', pendiente: 'Pendiente'};
/** Columnas de cada tabla. `group`: encabezado doble · `v`: cifra con signo; en un resultado definitivo lleva color y flecha · `bold`: destacada · `left`: texto, a la izquierda. */
const RESULT = [{l: 'Área (ha)', w: .95, t: c => T(c.area)}, {l: 'Estimado', group: 'TCH', w: .95, t: c => T(c.tchEst)}, {l: 'Real', group: 'TCH', w: .95, bold: 1, t: c => T(c.tchReal) + soft(c, c.tchReal)}, {l: 'Diferencia', group: 'TCH', w: 1.2, t: c => D(c.dTch), v: c => c.dTch}, {l: 'Estimadas', group: 'TONELADAS', w: 1.15, t: c => T(c.tEst)}, {l: 'Reales', group: 'TONELADAS', w: 1.15, bold: 1, t: c => T(c.tReal)}, {l: 'Diferencia', group: 'TONELADAS', w: 1.35, t: c => D(c.dT), v: c => c.dT}, {l: 'Variación TCH (%)', w: 1.2, t: c => PC(c.varTch), v: c => c.varTch}, {l: 'Primer ingreso', ts: c => c.first}, {l: 'Último ingreso', ts: c => c.last}];
/** Las columnas del resultado según de dónde viene la caña: fechas de ingreso, de corte o de las dos. Si cada lote tiene una sola fecha de corte, va en una columna. */
const resultCols = (c, rows = []) => !c.origin ? RESULT : [...RESULT.slice(0, -2), ...(c.origin === 'liquidado' && rows.length && rows.every(x => x.first === x.last) ? [{l: 'Fecha de corte', ts: x => x.first === x.last ? x.first : null}] : [{l: dateWord('Primer ingreso', c.origin), ts: x => x.first}, {l: dateWord('Último ingreso', c.origin), ts: x => x.last}])];
const OPEN = worked => [{l: 'Área (ha)', w: .95, t: c => T(c.area)}, ...(worked ? [{l: 'Área trabajada', w: 1, t: c => T(c.worked)}] : []), {l: 'TCH estimado', w: 1, t: c => T(c.tchEst)}, {l: 'Estimadas', group: 'TONELADAS', w: 1.15, t: c => T(c.tEst)}, {l: 'Recibidas', group: 'TONELADAS', w: 1.15, bold: 1, t: c => T(c.tReal)}, {l: '% recibido', group: 'TONELADAS', w: 1.05, t: c => SH(c.share) + soft(c, c.share)}, {l: 'Primer ingreso', ts: c => c.first}, {l: 'Último ingreso', ts: c => c.last}];
const WAIT = [{l: 'Área (ha)', w: .95, t: c => T(c.area)}, {l: 'TCH estimado', w: 1, t: c => T(c.tchEst)}, {l: 'Toneladas estimadas', w: 1.25, bold: 1, t: c => T(c.tEst)}, {l: 'Semana', w: 1, t: (c, r) => r.week || ''}, {l: 'Frente', w: .8, t: (c, r) => r.front || ''}, {l: 'Corte', w: 1.2, t: (c, r) => r.cut || ''}];
/** Tabla con encabezado (doble si hay grupos), secciones, sangrías y total. `rows`: [{name, sub, c, level} | {section, side}] · `total`: {name, c}. */
function table(S, {first = '', cols, rows, total = null, dense = false}) {
  const ROW = dense ? 29 : 40, FS = dense ? 16.5 : 18, air = dense ? 7 : 16;
  // Cada columna mide lo que su contenido necesita; lo que sobra se reparte. Los ingresos van con año, sin año o en dos renglones, según el lugar.
  const defs = [{l: first}, ...cols.map(d => ({...d}))], [name, ...nums] = defs, R = d => d.x + d.wide - 9, all = [...rows.filter(r => !r.section), ...(total ? [{...total, total: 1}] : [])], q = pen(S.g), size0 = r => r.level > 1 ? FS - 1.5 : FS;
  const wide = (d, mode) => { let w = Math.max(...(d.group ? [q.width(d.l, 14.5, 600)] : d.l.split(' ').map(t => q.width(t, 14.5, 700)))); for (const r of all) { const c = shown(r.c), wt = r.total || d.bold ? 700 : 400; if (d.ts) { const a = arrival(d.ts(c)); w = Math.max(w, mode === 2 ? Math.max(q.width(a.day.slice(0, 6), 16, wt), q.width(a.hour, 14.5, 400)) : q.width((mode ? brief : full)(d.ts(c)), mode ? 16.5 : 16, wt)); } else w = Math.max(w, q.width(d.t(c, r), size0(r), d.v ? 600 : wt) + (d.v && c.rated ? 18 : 0)); } return w + 18; };
  const need = Math.max(q.width(first, 16, 700) + 24, ...all.map(r => q.width(r.name, size0(r), r.total || !r.level || r.kids ? 700 : 400) + 28 + (r.level || 0) * 18)), floor = Math.min(need, 300); let mode = 0, least = 0; name.need = Math.min(need, 420);
  for (;; mode++) { nums.forEach(d => { d.need = wide(d, mode); }); least = nums.reduce((n, d) => n + d.need, 0); if (least + (mode < 2 ? name.need : floor) <= IW || mode === 2 || !nums.some(d => d.ts)) break; }
  if (least + name.need > IW) name.need = Math.max(Math.min(floor, 220), IW - least); const spare = (IW - name.need - least) / (nums.length + .6), k0 = spare < 0 ? (IW - name.need) / least : 1; let x = P;
  for (const d of defs) { d.x = x; d.wide = d === name ? d.need + Math.max(0, spare) * .6 : spare < 0 ? d.need * k0 : d.need + spare; x += d.wide; }
  const spans = []; for (const d of nums) { const s = spans.at(-1); if (d.group && s?.group === d.group && s.end === d.x) s.end = d.x + d.wide; else if (d.group) spans.push({group: d.group, x: d.x, end: d.x + d.wide}); } const tall = spans.length ? 64 : 52;
  const head = () => { const p = pen(S.g), y = S.y; p.box(P, y, IW, tall, C.petrol, 6);
    for (const s of spans) { p.box(s.x + 1, y + 1, s.end - s.x - 2, 30, C.mid); p.text(s.group, (s.x + s.end) / 2, y + 21, {size: 14.5, color: '#fff', weight: 700, align: 'center'}); }
    p.text(name.l, P + 12, y + tall / 2 + 6, {size: 16, color: '#fff', weight: 700});
    for (const d of nums) { if (d.group) { p.text(d.l, R(d), y + 52, {size: p.fit(d.l, d.wide - 14, 14.5, 10, 600), color: '#E3EEF2', weight: 600, align: 'right'}); continue; } const l = p.wrap(d.l, d.wide - 12, 14.5, 700); l.forEach((t, i) => p.text(t, d.left ? d.x + 9 : R(d), y + tall / 2 + 5 - (l.length - 1) * 8.5 + i * 17, {size: 14.5, color: '#fff', weight: 700, align: d.left ? 'left' : 'right'})); }
    S.y = y + tall; };
  /** Renglones del nombre y alto de una fila, medidos antes de dibujarla. */
  const inset = r => (r.level || 0) * 18, measure = (r, bold) => { const weight = bold || !r.level || r.kids ? 700 : 400, size = r.level > 1 ? FS - 1.5 : FS, names = pen(S.g).wrap(r.name, name.wide - 20 - inset(r), size, weight); return {names, size, weight, h: Math.max(r.level > 1 ? ROW - 4 : ROW, names.length * 22 + (r.sub ? 18 : 0) + air, mode === 2 && nums.some(d => d.ts) ? 44 : 0)}; };
  /** Franja de una finca. `more`: se repite al seguir en otra página. */
  const bandOf = (r, more) => { const names = pen(S.g).wrap(more ? `${r.section} (continúa)` : r.section, IW * .62, 17, 700); return {names, h: names.length * 22 + 12}; };
  const band = (r, more = false) => { const {names, h} = bandOf(r, more), p = pen(S.g); p.box(P, S.y, IW, h, C.band); names.forEach((s, k) => p.text(s, P + 12, S.y + 23 + k * 22, {size: 17, color: C.petrol, weight: 700})); if (r.side) p.text(r.side, P + IW - 9, S.y + 23, {size: 15, color: C.soft, weight: 600, align: 'right'}); S.y += h; };
  let sec = null;
  const line = (r, i, bold, after = 0) => { const {names, size, weight, h} = measure(r, bold);
    if (S.y + h + after > S.bottom) { S.next(); head(); if (sec && !bold) band(sec, true); } const p = pen(S.g), y = S.y, c = shown(r.c), base = y + (h - names.length * 22 - (r.sub ? 18 : 0)) / 2 + 17, small = r.level > 1;
    if (bold) { p.box(P, y, IW, h, C.band); p.rule(P, y, IW, C.petrol, 2); } else if (r.level === 0 && r.kids) p.box(P, y, IW, h, C.bg); else if (i % 2 && !small) p.box(P, y, IW, h, C.bg);
    names.forEach((s, k) => p.text(s, P + 12 + inset(r), base + k * 22, {size, color: bold ? C.petrol : small ? C.soft : C.ink, weight})); if (r.sub) p.text(r.sub, P + 12 + inset(r), base + names.length * 22 - 3, {size: p.fit(r.sub, name.wide - 20 - inset(r), 14, 10, 400), color: C.faint});
    // Cada cifra se mide contra su columna y se achica si hace falta, con su flecha: ninguna invade la columna vecina.
    const mid = y + h / 2 + 6.5, top = small ? FS - 1.5 : FS;
    for (const d of nums) { if (d.ts) { const v = d.ts(c), a = arrival(v), color = small ? C.soft : C.ink, weight = bold ? 700 : 400; if (mode < 2 || !a.hour) { const s = mode === 2 ? short(v) : (mode ? brief : full)(v); p.text(s, R(d), mid, {size: p.fit(s, d.wide - 15, mode ? 16.5 : 16, 9, weight), weight, color, align: 'right'}); } else { p.text(a.day.slice(0, 6), R(d), y + h / 2 - 2, {size: 16, weight, color, align: 'right'}); p.text(a.hour, R(d), y + h / 2 + 16, {size: 14.5, color: C.soft, align: 'right'}); } continue; }
      const s = d.t(c, r), room = d.wide - 15; if (d.v) { const v = d.v(c), final = !!c.rated; p.diff(s, v, R(d), mid, {size: p.fitDiff(s, v, room, top, 9, {final}), final}); continue; } const wt = bold || (d.bold && !small) ? 700 : 400; if (d.left) { p.text(s, d.x + 9, mid, {size: p.fit(s, room, top, 9, wt), weight: wt}); continue; } p.text(s, R(d), mid, {size: p.fit(s, room, top, 9, wt), weight: wt, color: small ? C.soft : C.ink, align: 'right'}); }
    if (!bold) p.rule(P, y + h - 1, IW, C.line); let g0 = null; for (const d of nums) { if (d.group && d.group !== g0) p.rule(d.x, y, 1, C.line, h); if (g0 && d.group !== g0 && !d.group) p.rule(d.x, y, 1, C.line, h); g0 = d.group || null; } S.y = y + h; };
  // Lo que una fila necesita debajo de sí: la última lleva consigo el TOTAL, y una franja, su primera fila.
  const last = rows.length - 1, totalH = total ? measure(total, true).h : 0, below = n => rows[n] && !rows[n].section ? measure(rows[n], false).h + (n === last ? totalH : 0) : 0, begin = !rows.length ? totalH : rows[0].section ? bandOf(rows[0]).h + below(1) : below(0);
  if (S.y + tall + begin > S.bottom) S.next(); head(); let i = 0;
  rows.forEach((r, n) => { if (r.section) { if (S.y + bandOf(r).h + below(n + 1) > S.bottom) { S.next(); head(); } sec = r; band(r); i = 0; return; } line(r, i, false, n === last ? totalH : 0); if ((r.level || 0) < 2) i++; });
  sec = null; if (total) line(total, 0, true); pen(S.g).rule(P, S.y, IW, C.petrol, 2); S.y += 22;
}
/** Páginas verticales: encabezado, y los bloques uno debajo de otro. */
async function portrait(m, rows, build) {
  await fonts(); const logo = await logoOf(), pages = [], S = {bottom: H - 74, g: null, y: 0, next() { const [cv, g] = canvas(W, H, density(rows)); pages.push(cv); S.cv = cv; S.g = g; S.y = header(g, W, m, logo, pages.length === 1); }};
  S.next(); S.words = (s, {size = 15.5, color = C.faint, weight = 400} = {}) => { const lines = pen(S.g).wrap(s, IW, size, weight); if (S.y + lines.length * (size + 6) > S.bottom) S.next(); lines.forEach(l => { pen(S.g).text(l, P, S.y + size, {size, color, weight}); S.y += size + 6; }); S.y += 8; };
  S.heading = (s, side = '', room = 190) => { if (S.y + room > S.bottom) S.next(); const p = pen(S.g); p.text(s, P, S.y + 22, {size: 21, color: C.petrol, weight: 700}); if (side) p.text(side, W - P, S.y + 22, {size: 16, color: C.soft, weight: 600, align: 'right'}); S.y += 36; };
  S.trio = cells => { const h = m.icons ? 122 : 104; if (S.y + h > S.bottom) S.next(); S.y = trio(S.g, cells, P, S.y, IW, h, !!m.icons); };
  S.strip = (cells, h = 90) => { if (S.y + h > S.bottom) S.next(); S.y = strip(S.g, cells, P, S.y, IW, h); };
  /** Mapa proporcionado: ocupa lo que sus lotes necesitan dentro del lugar libre; solo pasa de página si no queda uno legible. `reserve`: lo que va debajo; si achicándolo entra todo en la hoja, se achica. */
  S.map = async (shapes, legend = [], title = '', reserve = 0) => { if (!shapes?.length) return; const want = mapHeight(shapes, IW, 400, 680), extra = (legend.length ? 38 : 8) + (title ? 36 : 0); let room = S.bottom - S.y - extra; if (room < Math.min(want, 230)) { S.next(); room = S.bottom - S.y - extra; } if (room - reserve >= 230) room -= reserve; const h = Math.min(want, room); if (title) S.heading(title, '', 0);
    await mapBox(S.cv, S.g, shapes, P, S.y, IW, h); S.y += h + 14; if (!legend.length) return; let x = P; const p = pen(S.g); for (const [color, label] of legend) { p.box(x, S.y, 24, 18, color, 4); x += 32 + p.text(label, x + 32, S.y + 15, {size: 16, color: C.ink, weight: 600}) + 24; } S.y += 30; };
  if (m.note) { const p = pen(S.g), lines = p.wrap(m.note, IW - 28, 15.5, 600), h = lines.length * 22 + 16; p.box(P, S.y, IW, h, '#FBF3DF', 6); lines.forEach((l, i) => p.text(l, P + 14, S.y + 25 + i * 22, {size: 15.5, color: '#7A4E06', weight: 600})); S.y += h + 16; }
  await build(S);
  // Una sola página mide lo que ocupa: sin media hoja en blanco al compartirla como imagen. En varias, se recorta solo la última.
  const h = Math.min(H, Math.ceil(S.y) + 66); if (pages.length === 1) { [pages[0]] = crop(pages[0], h); footer(pages, W, h); return pages; }
  // En varias, la última guarda además su versión recortada: la usa la imagen para no llevar media hoja en blanco.
  const last = pages.at(-1); if (h < H - 120) { const [out, o] = crop(last, h); const p = pen(o); p.rule(P, h - 54, IW, C.line, 2); p.text('Negocios de Caña · CASUR', P, h - 26, {size: 15, color: C.soft, weight: 600}); last.short = out; }
  footer(pages, W, H); return pages;
}

/* ---------- Informes ---------- */
const REF = refLabel, zafra = m => `Zafra 20${m.zafra.replace('/', '-20')}`;
/** Lo que un productor quiere saber primero: cuánto entregó y cuánto rindió. La comparación con el estimado va en la tabla. */
const producerCells = (c, m = {}, label = 'Área cosechada') => [{icon: 'campo', label, value: T(c.area), unit: 'ha'}, {icon: 'camion', label: 'Toneladas ' + madeWord(c), value: T(c.tReal), unit: 'Ton'}, {icon: 'cana', label: c.live ? 'TCH provisional' : 'TCH', value: T(c.tchReal), unit: 'Ton/ha'}, ...(none(m.perCage) ? [] : [{label: 'Promedio', value: T(m.perCage), unit: 'Ton/jaula'}])];
/** Los indicadores del productor: rótulo y cifra con su unidad, y su ilustración si se pidió (`art`). Cada celda mide según su contenido y las cifras llevan el mismo tamaño. */
function trio(g, cells, x, y, w, h = 122, art = true) {
  const p = pen(g), PAD = 20, GAP = 20, side = c => art && c.icon ? WIDE[c.icon] + GAP : 0, low = art ? 0 : 7, unit = c => c.value === '—' ? 0 : 8 + p.width(c.unit, 18, 600); let size = art ? 55 : 47, need = []; do { size--; need = cells.map(c => 2 * PAD + side(c) + Math.max(p.width(c.label, 16.5, 600), p.width(c.value, size, 700) + unit(c))); } while (size > 26 && need.reduce((n, v) => n + v, 0) > w);
  const spare = (w - need.reduce((n, v) => n + v, 0)) / cells.length; let next = x; if (!art) p.box(x, y, w, h, '#EDF4F3', 8); g.strokeStyle = C.line; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x + .75, y + .75, w - 1.5, h - 1.5, 8); g.stroke();
  cells.forEach((c, i) => { const cw = need[i] + spare, left = next + PAD + (art ? spare / 2 : 6), tx = left + side(c); if (i) p.rule(next, y + 16, 1.5, C.line, h - 32); next += cw; if (side(c)) icon(g, c.icon, left, y + (h - 84) / 2);
    p.text(c.label, tx, y + 40 - low, {size: 16.5, color: C.soft, weight: 600}); const vw = p.text(c.value, tx, y + 92 - 2 * low, {size, color: C.petrol, weight: 700}); if (c.value !== '—') p.text(c.unit, tx + vw + 8, y + 92 - 2 * low, {size: 18, color: C.faint, weight: 600}); });
  return y + h + 22;
}
const resultCells = c => [{label: 'Área finalizada', value: T(c.area), unit: none(c.area) ? '' : 'ha', fluid: true}, {label: 'Ton. estimadas', value: T(c.tEst)}, {label: 'Ton. reales', value: T(c.tReal)}, {label: 'Diferencia Ton.', value: D(c.dT), diff: c.dT, final: c.rated}, {label: 'TCH estimado', value: T(c.tchEst)}, {label: 'TCH real', value: T(c.tchReal)}, {label: 'Diferencia TCH', value: D(c.dTch), diff: c.dTch, final: c.rated}, {label: 'Variación TCH', value: PC(c.varTch), diff: c.varTch, final: c.rated}];
const openCells = c => [{label: 'Área (ha)', value: T(c.area)}, {label: 'TCH estimado', value: T(c.tchEst)}, {label: 'Toneladas estimadas', value: T(c.tEst)}, {label: 'Toneladas recibidas', value: T(c.tReal)}, {label: '% recibido', value: SH(c.share)}, {label: 'Primer ingreso', value: brief(c.first), w: 1.35}, {label: 'Último ingreso', value: brief(c.last), w: 1.35}];
const lots = n => plural(n, 'lote'), lotsIn = countText;
/** Renglones del detalle: cada finca, sus lotes y bloques, y debajo de un bloque sus lotes. */
const detail = (units, blocks, k, named, kids) => byFarm(units).flatMap(f => [...(named ? [] : [{section: f.name, side: lotsIn(f)}]), ...entries(f.units, blocks, k).flatMap(e => [{...extra(e), name: e.name, sub: e.sub, c: e.c, level: named ? 0 : 1, kids: e.kids.length}, ...(kids ? e.kids : []).map(x => ({...extra(x), name: x.tickets ? `${x.name} · ${plural(x.tickets, 'boleto')}` : x.name, sub: x.sub || '', c: x.c, level: 2}))])]);
const extra = e => { const l = e.rows.map(r => r.lot), w = l.map(x => x.week).find(x => x?.week || x?.day); return {week: w ? (!w.week ? short(w.day) : w.byDate ? weekShort(w) : 'Sem. ' + w.week) : '', front: l.map(x => x.front).find(Boolean) || (l.some(x => x.montelimar && !x.plan) ? 'Montelimar' : ''), cut: l.map(x => x.cutType).find(Boolean) || ''}; };
/**
 * Comparativo de lo que se está viendo. Primero los finalizados, con su resultado; después lo que está en cosecha, con su propio subtotal, que no
 * entra en las cifras definitivas; y al final lo pendiente, si se pidió.
 * `wide`: informe de una zona o de CASUR, que conserva sus indicadores comparativos; los demás son para el productor · @param annex detalle de báscula (weighing.js), si se pidió
 * @param mapAt dónde va el mapa: 'tabla', debajo de la comparación; 'anexo', al final de todo · @param icons ilustraciones en los indicadores del productor
 * @param full el detalle por lote y bloque; sin él, un informe general queda en sus consolidados por zona y finca
 * @param kids mostrar debajo de cada bloque sus lotes: solo cambia lo que se ve · @param which '' según lo que haya, 'final' o 'cosecha' · @param k estimado con el que se compara · @param shapes polígonos para el mapa, coloreados por estado
 */
export async function comparativeReport(R, m, {which = '', k = OFFICIAL, zones = null, blocks = [], shapes = [], legend = [], pending = false, kids = false, wide = false, annex = null, full = true, mapAt = 'anexo', icons = false} = {}) {
  const fin = which === 'cosecha' ? [] : delivered(R, 'final'), act = which === 'final' ? [] : delivered(R, 'cosecha'), wait = pending && !which ? R.pending.units : [], units = [...fin, ...act, ...wait], farms = byFarm(units), named = farms.length === 1, tot = comparative({units: fin}, k), open = comparative({units: act}, k), later = comparative({units: wait}, k);
  // Sin estimación no hay comparación, pero sí rendimiento: con el área de todos confirmada, el TCH real se dice.
  if (!wide && none(tot.tchReal) && tot.area > 0 && fin.length && fin.every(u => !none(comparative(u, k).tchReal))) tot.tchReal = tot.tReal / tot.area;
  const list = entries(units, blocks, k), one = list.length === 1 ? list[0] : null, brief = wide && !full, solo = !brief && one && !one.kids.length ? one : null, kicker = fin.length && act.length ? 'Comparativo de cosecha' : fin.length ? 'Resultado de cosecha' : act.length ? 'Seguimiento de cosecha' : 'Comparativo de cosecha';
  const cuts = tot.cuts, rest = wait.length === 1 && wait[0].cutsBefore > 0, count = [tot.lots ? `${lots(tot.lots)} ${tot.lots === 1 ? 'finalizado' : 'finalizados'}` : '', cuts && !(m.only && one?.tramo) ? plural(cuts, 'tramo cerrado', 'tramos cerrados') : '', act.length ? open.lots || !open.after ? `${lots(open.lots)} en cosecha` : countText(open) : '', rest ? `${T(later.area)} ha por cosechar` : wait.length ? `${lots(later.lots)} ${later.lots === 1 ? 'pendiente' : 'pendientes'}` : ''].filter(Boolean).join(' · ');
  // Todo sigue en la misma hoja mientras quepa. Lo que se comparte como imagen, si son varias, es el informe con su mapa y aparte el detalle de báscula.
  const scale = annex?.n ? annex : null, mapped = shapes.length > 0, cut = m.only && solo?.tramo && fin.length ? solo.tramo : null, soloName = solo ? solo.tramo && !m.only ? solo.name.split(' · ')[0] : solo.name : '', where = scale ? 'Ubicación' : '', head = {perCage: annex?.mean ?? m.perCage ?? null}, paid = tot.origin === 'liquidado' && !act.length ? tot.last : null, draw = part => portrait({...m, icons, paid, fire: cut?.reason === 'incendio', title: solo && !String(m.title).includes(soloName) ? `${farms[0].name} · ${soloName}` : named && !String(m.title).includes(farms[0].name) ? `${farms[0].name} · ${m.title}` : m.title, kicker: cut ? cut.reason === 'incendio' ? 'Cosecha por incendio' : 'Resultado de tramo' : solo?.c.prov ? 'Seguimiento de cosecha · provisional' : kicker, sub: [zafra(m), REF(k, m), cut ? `${T(cut.area)} de ${T(cut.of ?? null)} ha del lote` : solo && !fin.length ? '' : count, m.scopeNote, tot.origin === 'mixto' || (tot.origin && !paid) ? 'incluye ' + ORIGIN.toLowerCase().replace('montelimar', 'Montelimar') : ''].filter(Boolean).join(' · ')}, (part === 'todo' && scale ? scale.trips * 1.2 : 0) + (brief ? farms.length : units.length) * 1.6 + 30, async S => {
    if (!units.length) return S.words(which === 'final' ? 'Todavía no hay cosechas finalizadas.' : which === 'cosecha' ? 'No hay lotes en cosecha.' : 'Todavía no hay lotes con entregas.', {size: 18});
    const end = async () => { const compact = !wide && (!scale || scale.lots.length < 2) && (!act.length || !!solo); if (mapped && mapAt === 'tabla') await S.map(shapes, solo && !fin.length ? [] : legend, '', scale && part === 'todo' && compact ? 160 + scale.trips * 29 : 0); if (scale && part === 'todo') scaleSheets(S, scale, !compact); if (mapped && mapAt !== 'tabla') await S.map(shapes, solo && !fin.length ? [] : legend, part === 'todo' ? where : ''); };
    if (part === 'bascula') return scaleSheets(S, scale, true); if (solo && !fin.length) { ficha(S, solo, k, head); return void await end(); }
    const softNote = l => kids && l.some(e => e.kids.some(x => x.c.ref)) ? SOFT : '', notes = (c, extraNote = '') => [...totalNotes(c, k), extraNote].filter(Boolean).forEach(n => S.words(n));
    if (fin.length) {
      if (wide && !solo) S.strip(resultCells(tot)); else { if (act.length || wait.length) S.heading(tot.lots ? 'Resultado de lotes finalizados' : 'Tramos cerrados'); S.trio(producerCells(tot, act.length ? {} : head)); } const bz = zones ? byZone(fin, zones) : [], groups = byFarm(fin), total = {name: 'TOTAL FINALIZADO', c: tot};
      if (bz.length > 1) { S.heading('Consolidado por zona', 'Lotes finalizados'); table(S, {first: 'Zona', cols: resultCols(tot), rows: bz.map(z => ({name: z.name, sub: lotsIn(z), c: comparative(z, k)})), total}); }
      if (groups.length > 1 || brief) { S.heading('Consolidado por finca', 'Lotes finalizados'); table(S, {first: 'Finca', cols: resultCols(tot), rows: groups.map(f => ({name: f.name, sub: lotsIn(f), c: comparative(f, k)})), total}); }
      const ef = entries(fin, blocks, k); if (brief) notes(tot); else { if (groups.length > 1 || wide && (act.length || wait.length)) S.heading('Detalle por lote y bloque', 'Lotes finalizados'); table(S, {first: groups.length > 1 ? 'Finca / lote' : 'Lote / bloque', cols: resultCols(tot, ef.map(e => e.c)), rows: detail(fin, blocks, k, named, kids).map(r => paid && r.sub === ORIGIN ? {...r, sub: ''} : r), total: ef.length > 1 ? total : null}); notes(tot, softNote(ef)); }
    }
    if (act.length) { const cols = OPEN(act.some(u => u.harvested)), ea = entries(act, blocks, k); if (!fin.length) S.strip(openCells(open)); if (brief) { const l = byFarm(act); S.heading('En cosecha por finca', 'No entran en el resultado', Math.min(760, 150 + l.length * 58)); table(S, {first: 'Finca', cols, rows: l.map(f => ({name: f.name, sub: countText(f), c: comparative(f, k)})), total: {name: 'TOTAL EN COSECHA', c: open}}); notes(open); } else { if (fin.length || wait.length) S.heading(open.lots || !open.after ? 'Lotes en cosecha' : 'Caña posterior al cierre', 'No entran en el resultado', Math.min(760, 150 + detail(act, blocks, k, named, kids).length * 42)); table(S, {first: named ? 'Lote' : 'Finca / lote', cols, rows: detail(act, blocks, k, named, kids), total: ea.length > 1 ? {name: 'TOTAL EN COSECHA', c: open} : null}); if (ea.length === 1 && ea[0].c.prov) { S.y -= 8; table(S, {first: 'En proceso', cols: RESULT, rows: [{name: 'Resultado provisional', c: provisional(ea[0].c), level: 0}]}); } notes(open, softNote(ea)); } }
    if (wait.length) { S.heading(rest ? 'Por cosechar' : 'Lotes pendientes'); table(S, {first: named ? 'Lote' : 'Finca / lote', cols: WAIT, rows: detail(wait, blocks, k, named, kids), total: wait.length > 1 ? {name: 'TOTAL PENDIENTE', c: later} : null}); notes(later); }
    if (m.waiting) S.words(m.waiting);
    await end();
  });
  if (!scale) return draw('todo');
  // En una sola hoja, la imagen es esa hoja. Si no, se arman antes de dibujar el PDF: los dos juegos juntos no entran en la memoria de un teléfono.
  const probe = scale.trips <= 45 ? await draw('todo') : []; if (probe.length === 1) return probe; for (const c of probe.flatMap(p => [p, p.short])) if (c) c.width = 0;
  const shot = await draw('informe'), n = shot.length, picture = {n, ...await photo(shot), scales: null}; if (scale.trips <= 150) { picture.scales = []; const l = await draw('bascula'); for (const p of l) { picture.scales.push(await pictureOf(p.short || p)); for (const c of [p, p.short]) if (c) c.width = 0; } }
  const pages = await draw('todo'); for (const p of pages) if (p.short) { p.short.width = 0; p.short = null; } pages.picture = picture; return pages;
}
/** La imagen ya armada, entera y solo su primera hoja. Los lienzos se sueltan antes de dibujar el PDF: los dos juegos juntos no entran en la memoria de un teléfono. */
async function photo(list) { const whole = stack(list), first = list.length > 1 ? stack(list.slice(0, 1)) : whole, out = {whole: await pictureOf(whole), first: null}; out.first = first === whole ? out.whole : await pictureOf(first); for (const c of [whole, first, ...list.flatMap(p => [p, p.short])]) if (c) c.width = 0; return out; }
/** Ingresos que un teléfono puede dibujar hoja por hoja sin quedarse sin memoria. */
const MAX_TRIPS = 1000;
/** Detalle de báscula: una fila por ingreso físico, con sus boletos, en orden de llegada. No lleva ningún estimado. @param full con su resumen y los subtotales por lote */
function scaleSheets(S, w, full = true) {
  const X = v => num(v, w.decimals), many = w.farms.length > 1, lotted = w.lots.length > 1, h = w.haul, B = n => plural(n, 'boleto'), I = n => plural(n, 'ingreso'), brand = h.jaula.n === h.n ? plural(h.n, 'ingreso de jaula', 'ingresos de jaula') : I(h.n), side = x => `${I(x.trips)} · ${X(x.tons)} Ton`;
  S.heading('Ingresos de báscula', `${brand} / ${B(w.n)}`, 260);
  if (full) S.strip([{label: 'Ingresos de jaula', value: num(h.jaula.n, 0)}, {label: 'Boletos', value: num(w.n, 0), w: .8}, {label: 'Toneladas ingresadas', value: X(w.tons), w: 1.2}, {label: 'Promedio (Ton/jaula)', value: T(w.mean), w: 1.1}, ...(h.carreta.n ? [{label: 'Carretas · Ton', value: `${num(h.carreta.n, 0)} · ${X(h.carreta.tons)}`, w: 1.2}] : []), ...(h.otro.n ? [{label: 'Otros · Ton', value: `${num(h.otro.n, 0)} · ${X(h.otro.tons)}`, w: 1.2}] : []), {label: 'Primer ingreso', value: brief(w.first), w: 1.15}, {label: 'Último ingreso', value: brief(w.last), w: 1.15}]);
  if (lotted) { const row = (name, x, level) => ({name, level, c: x}); table(S, {dense: true, first: many ? 'Finca / lote' : 'Lote', cols: [{l: 'Ingresos', t: c => num(c.trips, 0)}, {l: 'Boletos', t: c => num(c.n, 0)}, {l: 'Toneladas ingresadas', bold: 1, t: c => X(c.tons)}, {l: 'Promedio (Ton/jaula)', t: c => T(c.mean)}, {l: 'Primer ingreso', ts: c => c.first}, {l: 'Último ingreso', ts: c => c.last}],
    rows: w.farms.flatMap(f => [...(many ? [{section: f.farm, side: side(f)}] : []), ...w.lots.filter(l => l.farm === f.farm).map(l => row('Lote ' + l.lot, l, 1))]), total: {name: 'TOTAL', c: w}}); }
  if (w.trips <= MAX_TRIPS) {
    const one = a => ({name: brief(a.ts), level: 1, c: a}), lotsAt = a => [...new Set(a.tickets.map(q => q.at.lot))].join(' + ');
    table(S, {dense: true, first: 'Fecha y hora', cols: [...(lotted ? [{l: 'Lote', left: 1, t: c => c.total ? '' : lotsAt(c)}] : []), {l: h.jaula.n === h.n ? 'Jaula' : 'Jaula o transporte', left: 1, t: c => c.total ? I(w.trips) : c.cage || '—'}, ...(w.list.some(q => q.truck) ? [{l: 'Equipo', left: 1, t: c => c.total ? '' : c.truck || '—'}] : []), {l: 'Boletos', left: 1, t: c => c.total ? B(w.n) : c.tickets.map(q => q.guide).join(' / ')}, {l: 'Toneladas', bold: 1, t: c => X(c.tons)}],
      rows: many ? w.farms.flatMap(f => [{section: f.farm, side: side(f)}, ...f.arrivals.map(one)]) : w.days.length > 1 && w.trips > 30 ? w.days.flatMap(d => [{section: date(d.day), side: side(d)}, ...d.arrivals.map(one)]) : w.arrivals.map(one), total: {name: 'TOTAL', c: {total: true, tons: w.tons}}});
  } else S.words(`Son ${I(w.trips)}: acá van el resumen y los subtotales. La lista completa está en el Excel de este informe.`, {size: 17, color: C.ink, weight: 600});
  if (!w.matches) S.words(`No coincide con el informe: el detalle suma ${X(w.tons)} Ton y el informe ${X(w.total)} Ton.`, {weight: 700, color: C.down});
  if (w.aside) S.words(`${X(w.aside)} Ton son de lotes que el informe deja fuera de sus totales.`);
  if (w.unknown) S.words(`${B(w.unknown)} sin jaula ni transporte registrado en báscula.`);
}
/** Lo que ya entró de un lote abierto, contra lo estimado para el área trabajada. Sin flechas: no es definitivo. */
const provisional = c => ({area: c.prov.area, tchEst: c.prov.tchEst, tchReal: c.prov.tchReal, dTch: c.prov.dTch, tEst: c.prov.tEst, tReal: c.tReal, dT: c.prov.dT, varTch: c.prov.varTch, first: c.first, last: c.last, rated: false, live: true});
/** Un lote en cosecha o pendiente: estado, área y recepción, y su tabla de TCH y toneladas en grande. Muestra lo recibido, sin resultado. */
function ficha(S, e, k, head = {}) {
  const c = e.c, x = extra(e), wait = c.state === 'pendiente', p0 = c.prov;
  // Con el área trabajada escrita hay un rendimiento provisional: lo hecho contra lo estimado para esa tierra, y aparte lo que falta.
  if (p0) { const row = provisional(c), left = none(c.area) ? null : Math.max(0, c.area - p0.area);
    S.trio(producerCells(row, head, 'Área trabajada')); table(S, {first: 'Lote', cols: RESULT, rows: [{name: e.name, sub: 'Resultado provisional', c: row, level: 0}, ...(left > 0.005 ? [{name: 'Por cosechar', c: {area: left, tchEst: c.tchEst, tEst: none(c.tchEst) ? null : left * c.tchEst, first: null, last: null}, level: 0}] : [])]}); return; }
  S.strip([{label: 'Estado', value: STATE[c.state], color: C.mid}, {label: 'Área del lote (ha)', value: T(c.area)}, ...(!none(c.worked) ? [{label: 'Área trabajada (ha)', value: T(c.worked)}] : []), wait ? {label: 'Semana programada', value: x.week || '—'} : {label: 'Primer ingreso', value: full(c.first), w: 1.25}, wait ? {label: 'Frente', value: x.front || '—'} : {label: 'Último ingreso', value: full(c.last), w: 1.25}], 104);
  const heads = ['', 'Estimado', 'Recibido', '% recibido'], cw = [250, ...heads.slice(1).map(() => (IW - 250) / 3)], rh = 74; let y = S.y; const p = pen(S.g), at = i => P + cw.slice(0, i + 1).reduce((a, b) => a + b, 0) - 18;
  p.box(P, y, IW, 48, C.petrol, 6); heads.forEach((h, i) => i && p.text(h, at(i), y + 31, {size: 18, color: '#fff', weight: 700, align: 'right'})); y += 48;
  [['Toneladas', T(c.tEst), wait ? '—' : T(c.tReal), SH(c.share)], ['TCH', T(c.tchEst), '', '']].forEach((r, n) => { if (n % 2) p.box(P, y, IW, rh, C.bg); const mid = y + rh / 2 + 10; p.text(r[0], P + 16, mid, {size: 24, color: C.petrol, weight: 700});
    r.slice(1).forEach((v, i) => p.text(v, at(i + 1), mid, {size: p.fit(v, cw[i + 1] - 26, 28, 12, i ? 700 : 400), weight: i ? 700 : 400, align: 'right'})); p.rule(P, y + rh - 1, IW, C.line); y += rh; });
  p.rule(P, y, IW, C.petrol, 2); S.y = y + 24;
}

/* ---------- Informe ejecutivo de zafra ---------- */
/** Producción acumulada contra la programación, semana por semana, hasta poco después del corte. */
function curveChart(S, c, made = '') {
  const upto = Math.max(4, (c.now ?? c.points[0].week) + 3), pts = c.points.filter(q => q.week <= upto), key = 'cumPlan', top = Math.max(...pts.map(q => Math.max(q[key] || 0, q.cumReal || 0)), 1), step = [1, 2, 2.5, 5, 10].map(n => n * 10 ** Math.floor(Math.log10(top / 3))).find(n => top / n <= 5) || top, max = Math.ceil(top / step) * step, h = 250, x0 = P + 78, x1 = W - P - 20, y0 = S.y + 14, y1 = y0 + h, X = i => x0 + (pts.length < 2 ? 0 : (x1 - x0) * i / (pts.length - 1)), Y = v => y1 - (y1 - y0) * v / max, g = S.g, p = pen(g);
  for (let v = 0; v <= max + 1e-6; v += step) { p.rule(x0, Y(v), x1 - x0, C.line); p.text(num(v, 0), x0 - 12, Y(v) + 5, {size: 14, color: C.faint, align: 'right'}); }
  pts.forEach((q, i) => p.text(q.info?.byDate ? short(q.info.to) : 'Sem. ' + q.week, X(i), y1 + 24, {size: 14, color: C.faint, align: i === 0 ? 'left' : i === pts.length - 1 ? 'right' : 'center'}));
  const line = (f, color, w) => { const l = pts.map((q, i) => [X(i), f(q)]).filter(q => !none(q[1])); g.beginPath(); l.forEach(([x, v], i) => i ? g.lineTo(x, Y(v)) : g.moveTo(x, Y(v))); g.strokeStyle = color; g.lineWidth = w; g.stroke(); for (const [x, v] of l) { g.beginPath(); g.arc(x, Y(v), w + 2, 0, 7); g.fillStyle = color; g.fill(); } return l.at(-1); };
  line(q => q[key], C.plan, 3); const end = line(q => q.cumReal, C.real, 4); if (end) p.text(num(end[1], 0) + ' Ton', end[0] + (end[0] > x1 - 120 ? -12 : 12), Y(end[1]) - 12, {size: 17, color: C.real, weight: 700, align: end[0] > x1 - 120 ? 'right' : 'left'});
  let x = x0; for (const [color, label] of [[C.plan, 'Programado acumulado (plan de cosecha)'], [C.real, made === 'cosechadas' ? 'Cosechado acumulado' : 'Recibido acumulado']]) { p.box(x, y1 + 42, 22, 6, color, 3); x += 32 + p.text(label, x + 32, y1 + 50, {size: 15, color: C.soft, weight: 600}) + 28; } S.y = y1 + 74;
}
/** Variación del TCH por finca: barras a la derecha si superó el estimado, a la izquierda si quedó debajo. */
function barChart(S, list) {
  const rows = list.filter(f => !none(f.c.varTch)).sort((a, b) => b.c.varTch - a.c.varTch), rh = 34, max = Math.max(...rows.map(f => Math.abs(f.c.varTch)), .05), nameW = 330, mid = P + nameW + (IW - nameW) / 2, half = (IW - nameW) / 2 - 90; if (S.y + rows.length * rh + 10 > S.bottom) S.next();
  const q = pen(S.g); rows.forEach((f, i) => { const y = S.y + i * rh, v = f.c.varTch, w = Math.max(2, Math.abs(v) / max * half), size = q.fit(f.name, nameW - 14, 16.5, 11, 600); q.text(f.name, P, y + 22, {size, weight: 600}); q.box(v >= 0 ? mid : mid - w, y + 7, w, 20, v >= 0 ? C.up : C.down, 3); q.text(PC(v), v >= 0 ? mid + w + 10 : mid - w - 10, y + 23, {size: 16, color: v >= 0 ? C.up : C.down, weight: 700, align: v >= 0 ? 'left' : 'right'}); });
  q.rule(mid - .5, S.y, 1.5, C.soft, rows.length * rh); S.y += rows.length * rh + 18;
}
/** @param curve la de compare.js · @param next próximos lotes programados (unidades pendientes con semana) */
export function seasonReport(R, m, {k = OFFICIAL, loose = 0, curve = null, blocks = []} = {}) {
  const Z = season(R, k, loose), fin = byFarm(delivered(R, 'final')).map(f => ({...f, c: comparative(f, k)})), act = byFarm(delivered(R, 'cosecha')).map(f => ({...f, c: comparative(f, k)})), rated = fin.filter(f => f.c.rated);
  const next = R.pending.units.filter(u => u.week?.week).sort((a, b) => a.week.week - b.week.week || String(a.producer).localeCompare(String(b.producer), 'es')).slice(0, 10);
  return portrait({...m, kicker: 'Informe ejecutivo de zafra', sub: [zafra(m), REF(k, m), m.scopeNote, Z.settled ? 'incluye ' + ORIGIN.toLowerCase().replace('montelimar', 'Montelimar') : ''].filter(Boolean).join(' · ')}, 60, async S => {
    S.heading('Avance general'); S.strip([{label: `${NAMES[k].plan} (Ton)`, value: T(Z.goal)}, {label: madeWord(Z) === 'cosechadas' ? 'Cosechado (Ton)' : 'Ingresado (Ton)', value: T(Z.got), color: C.real}, {label: 'Avance', value: SH(Z.share)}, {label: 'Saldo de la zafra (Ton)', value: T(Z.left)}, {label: 'Lotes pendientes (Ton)', value: T(Z.waiting.tEst)}]); S.y -= 10;
    S.strip([{label: 'Lotes finalizados', value: num(Z.lots.final, 0)}, {label: 'Lotes en cosecha', value: num(Z.lots.active, 0)}, ...(Z.lots.partial ? [{label: 'Lotes parciales', value: num(Z.lots.partial, 0)}] : []), {label: 'Lotes pendientes', value: num(Z.lots.pending, 0)}, {label: 'Área finalizada (ha)', value: T(Z.result.area ?? (Z.lots.final ? null : 0))}, {label: 'Área pendiente (ha)', value: T(Z.waiting.area)}, {label: 'Área estimada (ha)', value: T(Z.area)}]); if (Z.extra > 0.005) S.words(`${num(Z.extra, 2)} Ton ingresadas no cuentan en el avance: son de lotes sin ${NAMES[k].low} o faltan conciliar.`);
    if (curve && curve.points.some(q => !none(q.cumReal))) { S.heading('Producción acumulada y programación', '', 380); curveChart(S, curve, madeWord(Z)); }
    S.heading('Resultados productivos', 'Lotes finalizados');
    if (!rated.length) S.words('Todavía no hay lotes finalizados con área confirmada.', {size: 17}); else {
      S.strip(resultCells(Z.result)); table(S, {first: 'Finca', cols: resultCols(Z.result), rows: fin.map(f => ({name: f.name, sub: lotsIn(f), c: f.c})), total: fin.length > 1 ? {name: 'TOTAL FINALIZADO', c: Z.result} : null}); totalNotes(Z.result, k).forEach(n => S.words(n));
      if (rated.length > 1 && rated.length <= 24) { S.heading('Variación TCH (%) por finca', '', 60 + rated.length * 34); barChart(S, rated); } }
    S.heading('Seguimiento operativo', '', Math.min(760, 150 + act.length * 58)); if (!act.length) S.words('No hay lotes en cosecha.', {size: 17}); else table(S, {first: 'Fincas en cosecha', cols: OPEN(false), rows: act.map(f => ({name: f.name, sub: f.lots ? plural(f.lots, 'lote activo', 'lotes activos') : countText(f), c: f.c})), total: act.length > 1 ? {name: 'TOTAL EN COSECHA', c: Z.open} : null});
    const fits = Math.floor((S.bottom - S.y - 112) / 42), soon = fits >= 4 ? next.slice(0, fits) : next;   // es una lista recortada: mejor los que caben que una hoja con una fila
    if (soon.length) { S.heading('Próximos lotes programados', NAMES[k].plan, 100 + Math.min(4, soon.length) * 42); table(S, {first: 'Finca y lote', cols: WAIT, rows: soon.map(u => ({...extra(u), name: `${u.producer} · ${u.name}`, c: comparative(u, k), level: 0}))}); }
  });
}
