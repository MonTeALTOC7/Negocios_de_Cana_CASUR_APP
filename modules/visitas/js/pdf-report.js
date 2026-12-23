/* Informe en PDF (UX05 F5): carta, texto seleccionable, mapa vectorial, generado en el teléfono y sin conexión.
   Se arma recorriendo el MISMO informe que está en pantalla: no hay otra consulta ni otro cálculo, así que los datos no
   pueden diferir. Encabezado y pie según docs/ESTANDAR_EDITORIAL_INFORMES.md. Usa el generador de la ficha (ficha.js). */
import {load, newPdf, unsupported, probe, css, write} from './ficha.js';

const PW = 612, PH = 792, M = 38, IW = PW - M * 2, BOTTOM = PH - 44;
const C = {ink: '#16262D', soft: '#5A6B72', petrol: '#1B4D5C', dark: '#0F2B34', line: '#D5DEE1', head: '#EDF3F5', bar: '#7FA9B5', rec: '#CBD5E1'};
const gray = c => { const n = parseInt(c.slice(1), 16), v = Math.round(0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)).toString(16).padStart(2, '0'); return '#' + v + v + v; };
const hex = c => /^#[0-9a-f]{3}$/i.test(c) ? '#' + [...c.slice(1)].map(x => x + x).join('') : c;
const NUM = /^(—|[-+]?[\d.,\s]+( ?(ha|meses|días|%|kg|m))?)$/;
const grayscale = (g, c) => { const d = g.getImageData(0, 0, c.width, c.height), p = d.data; for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; g.putImageData(d, 0, 0); };
const pause = () => new Promise(r => setTimeout(r));

/** Fotos del informe como JPEG, de a una. */
async function photosOf(article, dark, onStep) {
  const out = new Map(), list = [...article.querySelectorAll('.vc-report__photos img, .vc-report__evidence img')]; let n = 0;
  for (const img of list) {
    if (!img.complete || !img.naturalWidth) await img.decode().catch(() => {});
    if (img.naturalWidth) {
      const side = img.closest('.vc-report__evidence') ? 1800 : 1100, k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      if (dark) grayscale(g, c);
      const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.86)); out.set(img, {data: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height, key: 'f' + n}); c.width = c.height = 0;
    }
    onStep?.(++n, list.length); await pause();
  }
  return {pics: out, lost: list.length - out.size};
}

/** Texto de un elemento en tramos {s, w, nl}: respeta negritas y saltos de línea. */
function runsOf(el, w = 'normal') {
  const out = [], walk = (n, w) => {
    if (n.nodeType === 3) { const s = n.data.replace(/\s+/g, ' '); if (s) out.push({s, w}); return; }
    if (n.nodeType !== 1 || n.classList.contains('vc-no-print')) return; if (n.tagName === 'BR') { out.push({nl: true}); return; }
    const b = /^(STRONG|B|TH|DD)$/.test(n.tagName) ? 'bold' : w; n.childNodes.forEach(c => walk(c, b));
  };
  el.childNodes.forEach(c => walk(c, w)); return out;
}
const textOf = el => el.textContent.replace(/\s+/g, ' ').trim();

/**
 * `article`: el informe en pantalla (article.vc-report). Devuelve {blob, pages, lost}.
 * `onStep(hechas, total)`: avance de las fotos.
 */
export async function buildReportPdf(article, {onStep = null} = {}) {
  const {fonts, logo} = await load(), pdf = newPdf(fonts), dark = article.classList.contains('vc-report--gris'), K = c => dark ? gray(hex(c)) : hex(c);
  const {pics, lost} = await photosOf(article, dark, onStep), widths = new Map();
  const width = (s, z, w) => { const k = w + s; let v = widths.get(k); if (v === undefined) { pdf.setFont('Inter', w); if (unsupported(pdf, s)) { probe.font = css(w, 100); v = probe.measureText(s).width; } else { pdf.setFontSize(100); v = pdf.getTextWidth(s); } widths.set(k, v); } return v * z / 100; };
  const mark = !logo || !dark ? logo : (() => { const c = document.createElement('canvas'); c.width = logo.width; c.height = logo.height; const g = c.getContext('2d'); g.drawImage(logo, 0, 0); grayscale(g, c); return c; })();
  let pages, ops, y, bars, dens;
  const put = o => { for (const k of ['color', 'fill']) if (o[k]) o[k] = K(o[k]); ops.push(o); };
  const text = (s, x, yy, z, w = 'normal', color = C.ink, align = 'left') => { if (s) put({t: 'text', s, x: align === 'right' ? x - width(s, z, w) : x, y: yy, z, w, color}); };
  /** Reparte tramos en líneas de ancho `max`; una palabra más larga que la línea se corta. */
  const wrap = (runs, z, max) => {
    const lines = [[]]; let used = 0; const cut = () => { lines.push([]); used = 0; };
    const add = (s, w) => { const l = lines[lines.length - 1], last = l[l.length - 1]; if (last && last.w === w) last.s += s; else l.push({s, w}); used += width(s, z, w); };
    for (const r of runs) {
      if (r.nl) { cut(); continue; }
      for (const word of r.s.match(/\s+|\S+/g) || []) {
        if (/^\s/.test(word)) { if (used) add(' ', r.w); continue; }
        const n = width(word, z, r.w); if (used && used + n > max + 0.01) cut();
        if (n <= max + 0.01) add(word, r.w); else for (const ch of word) { if (used && used + width(ch, z, r.w) > max) cut(); add(ch, r.w); }
      }
    }
    return lines.map(l => { const k = l.length - 1; if (k >= 0) l[k] = {...l[k], s: l[k].s.trimEnd()}; return l; });
  };
  const lineAt = (l, x, yy, z, color, align = 'left', max = 0) => { let at = align === 'right' ? x + max - l.reduce((n, r) => n + width(r.s, z, r.w), 0) : x; for (const r of l) { text(r.s, at, yy, z, r.w, color); at += width(r.s, z, r.w); } };

  const headEl = article.querySelector('.vc-report__head'), h1 = textOf(headEl.querySelector('h1')), left = [...headEl.children[0].querySelectorAll('p')].map(textOf).filter(Boolean), right = [...headEl.children[1].children].map(textOf);
  const flushBars = () => { for (const b of bars) if (y - b.y > 1) put({t: 'rect', x: b.x, y: b.y, w: b.w, h: y - b.y, color: b.color}); };
  const page = () => {
    if (ops) flushBars(); ops = []; pages.push(ops); y = M;
    if (pages.length > 1) { const l = wrap([{s: [h1, left[0]].filter(Boolean).join(' · '), w: 'semi'}], 8.5, IW)[0]; lineAt(l, M, y + 3, 8.5, C.soft); put({t: 'line', x: M, y: y + 10, x2: PW - M, color: C.line}); y += 22; }
    bars.forEach(b => { b.y = y; });
  };
  const top = () => pages.length > 1 ? M + 22 : M, ensure = h => { if (y + h > BOTTOM && y > top() + 1) page(); };
  const para = (runs, {x, w}, {z = 9, lh = 12.6, color = C.ink, after = 4} = {}) => { lh *= dens; for (const l of wrap(runs, z, w)) { ensure(lh); lineAt(l, x, y + lh * 0.76, z, color); y += lh; } y += after; };
  const inBar = (x, w, color, fn) => { const b = {x, y, w, color}; bars.push(b); fn(); flushOne(b); bars.pop(); }, flushOne = b => { if (y - b.y > 1) put({t: 'rect', x: b.x, y: b.y, w: b.w, h: y - b.y, color: b.color}); };

  function cover() {
    if (logo) put({t: 'img', c: mark, x: M, y, w: 32 * logo.width / logo.height, h: 32, png: true});
    const lx = M + (logo ? 32 * logo.width / logo.height + 12 : 0), rw = Math.max(...right.map((s, i) => width(s, i ? 8 : 9, i ? 'normal' : 'semi'))), lw = PW - M - rw - 14 - lx, y0 = y;
    right.forEach((s, i) => text(s, PW - M, y + 8 + i * 12, i ? 8 : 9, i ? 'normal' : 'semi', i ? C.soft : C.petrol, 'right'));
    for (const l of wrap([{s: h1, w: 'bold'}], 15, lw)) { lineAt(l, lx, y + 12, 15, C.dark); y += 18; }
    left.forEach((s, i) => { for (const l of wrap([{s, w: i ? 'normal' : 'semi'}], 8.8, lw)) { lineAt(l, lx, y + 8, 8.8, i ? C.soft : C.ink); y += 11.8; } });
    y = Math.max(y, y0 + 34) + 6; put({t: 'line', x: M, y, x2: PW - M, color: C.petrol, h: 1.3}); y += 10;
  }
  function kpis(el, {x, w}) {
    const cells = [...el.children].map(d => ({l: textOf(d.querySelector('dt')), v: textOf(d.querySelector('dd'))})), cols = cells.length <= 4 ? Math.max(cells.length, 3) : cells.length <= 8 && cells.length !== 5 ? 4 : 5, cw = (w - (cols - 1) * 6) / cols;
    for (let i = 0; i < cells.length; i += cols) {
      const row = cells.slice(i, i + cols).map(c => ({...c, t: wrap([{s: c.l, w: 'normal'}], 7.4, cw - 14)})), h = Math.max(...row.map(c => c.t.length)) * 9 + 26; ensure(h + 6);
      row.forEach((c, k) => { const cx = x + k * (cw + 6); put({t: 'rect', x: cx, y, w: cw, h, color: C.head}); put({t: 'rect', x: cx, y, w: 2, h, color: C.petrol}); c.t.forEach((l, n) => lineAt(l, cx + 9, y + 11 + n * 9, 7.4, C.soft)); text(c.v, cx + 9, y + h - 7, 13, 'bold', C.dark); }); y += h + 6;
    }
    y += 2;
  }
  function pairs(el, {x, w}) {
    const cells = [...el.children].map(d => ({l: textOf(d.querySelector('dt')), v: runsOf(d.querySelector('dd'), 'semi')})), cols = 3, cw = (w - 24) / cols;
    for (let i = 0; i < cells.length; i += cols) { const row = cells.slice(i, i + cols).map(c => ({...c, t: wrap(c.v, 9.2, cw)})), h = 11 + Math.max(...row.map(c => c.t.length)) * 12 + 5; ensure(Math.min(h, 200)); row.forEach((c, k) => { const cx = x + k * (cw + 12); text(c.l, cx, y + 8, 7.4, 'normal', C.soft); c.t.forEach((l, n) => lineAt(l, cx, y + 20 + n * 12, 9.2, C.ink)); }); y += h; }
    y += 4;
  }
  function table(el, {x, w}) {
    const cellsOf = tr => [...tr.children].map(td => ({runs: runsOf(td, td.tagName === 'TH' ? 'semi' : 'normal'), s: textOf(td), nw: td.classList.contains('vc-nw') || (td.tagName === 'TD' && NUM.test(textOf(td)))})), head = [...el.querySelectorAll('thead tr')].map(cellsOf)[0], rows = [...el.querySelectorAll('tbody tr')].map(cellsOf); if (!rows.length) return;
    const n = Math.max(head?.length || 0, ...rows.map(r => r.length)), all = head ? [head, ...rows] : rows, pad = 4;
    const right = Array.from({length: n}, (_, i) => rows.every(r => NUM.test(r[i]?.s || '—')) && rows.some(r => /\d/.test(r[i]?.s || '')) && !rows.some(r => /^0\d|, /.test(r[i]?.s || '')));   // los números de suerte no son cifras
    const gap = i => right[i] && i < n - 1 && !right[i + 1] ? 8 : 0;
    let z = 8.2, col;
    for (const size of [8.2, 7.6, 7, 6.4]) {
      z = size; const min = Array(n).fill(0), max = Array(n).fill(0);
      for (const r of all) r.forEach((c, i) => { let line = 0; for (const t of c.runs) { if (t.nl) { max[i] = Math.max(max[i], line); line = 0; continue; } line += width(t.s, z, t.w); for (const word of t.s.split(/\s+/)) min[i] = Math.max(min[i], Math.min(width(word, z, t.w), 110)); } max[i] = Math.max(max[i], line); if (c.nw) min[i] = Math.max(min[i], line); });
      for (let i = 0; i < n; i++) { min[i] += gap(i); max[i] += gap(i); }
      const avail = w - n * pad * 2, smin = min.reduce((a, b) => a + b, 0), smax = max.reduce((a, b) => a + b, 0);
      if (smax <= avail) { const extra = (avail - smax) / n; col = max.map(v => v + extra); break; }
      if (smin <= avail) { const k = (avail - smin) / Math.max(1, smax - smin); col = min.map((v, i) => v + (max[i] - v) * k); break; }
      col = min.map(v => v * avail / smin);
    }
    const lh = z * 1.36 * dens, vp = 3.2 * dens, X = []; col.reduce((a, v, i) => { X[i] = a + pad; return a + v + pad * 2; }, x);
    const lay = r => r.map((c, i) => wrap(c.runs, z, col[i] - gap(i) + 0.5)), high = r => Math.max(1, ...r.map(c => c.length)) * lh + vp * 2, H = head && lay(head);
    const drawHead = () => { if (!H) return; const h = high(H); put({t: 'rect', x, y, w, h, color: C.head}); H.forEach((c, i) => c.forEach((l, k) => lineAt(l, X[i], y + vp + lh * (k + 0.78), z, C.petrol, right[i] ? 'right' : 'left', col[i] - gap(i)))); y += h; };
    ensure((H ? high(H) : 0) + Math.min(high(lay(rows[0])), 200)); drawHead();
    for (const r of rows) {
      const L = lay(r); let from = 0; const total = Math.max(1, ...L.map(c => c.length));
      if (y + high(L) > BOTTOM && high(L) < BOTTOM - top() - 60) { page(); drawHead(); }
      while (from < total) {   // una fila más alta que la página sigue en la siguiente: no se recorta
        let fit = Math.floor((BOTTOM - y - vp * 2) / lh); if (fit < 1) { page(); drawHead(); fit = Math.floor((BOTTOM - y - vp * 2) / lh); }
        const to = Math.min(total, from + fit); L.forEach((c, i) => c.slice(from, to).forEach((l, k) => lineAt(l, X[i], y + vp + lh * (k + 0.78), z, C.ink, right[i] ? 'right' : 'left', col[i] - gap(i)))); y += (to - from) * lh + vp * 2; from = to;
      }
      put({t: 'line', x, y, x2: x + w, color: C.line, h: 0.5});
    }
    y += 8;
  }
  function photos(el, {x, w}) {
    const figs = [...el.querySelectorAll('figure')], cols = x > M ? 2 : figs.length < 3 ? 2 : 3, cw = (w - (cols - 1) * 10) / cols, maxH = cols === 2 ? 170 : 128;
    for (let i = 0; i < figs.length; i += cols) {
      const row = figs.slice(i, i + cols).map(f => { const p = pics.get(f.querySelector('img')), k = p ? Math.min(cw / p.w, maxH / p.h) : 0; return {p, w: p ? p.w * k : 0, h: p ? p.h * k : 0, cap: wrap(p ? runsOf(f.querySelector('figcaption')) : [...runsOf(f.querySelector('figcaption')), {s: ' · Imagen no disponible', w: 'normal'}], 7.6, cw)}; });
      const h = Math.max(...row.map(r => r.h)), n = Math.max(...row.map(r => r.cap.length)); ensure(h + 6 + Math.min(n, 6) * 9.8);
      row.forEach((r, k) => { if (r.p) put({t: 'jpg', data: r.p.data, key: r.p.key, x: x + k * (cw + 10), y, w: r.w, h: r.h}); }); y += h + 3;
      for (let l = 0; l < n; l++) { ensure(9.8); row.forEach((r, k) => { if (r.cap[l]) lineAt(r.cap[l], x + k * (cw + 10), y + 7.6, 7.6, C.soft); }); y += 9.8; } y += 7;
    }
  }
  function map(el, {x, w}) {
    const svg = el.querySelector('svg'); if (!svg) return; const [, , vw, vh] = svg.getAttribute('viewBox').split(/\s+/).map(Number), k = Math.min(w / vw, 285 / vh), ox = x + (w - vw * k) / 2; ensure(vh * k + 24); const oy = y;
    put({t: 'rect', x: ox, y: oy, w: vw * k, h: vh * k, color: '#F7F9FA'});
    const num = (e, a) => Number(e.getAttribute(a) || 0), draw = (e, tx, ty) => {
      const m = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(e.getAttribute('transform') || ''); if (m) { tx += Number(m[1]); ty += Number(m[2]); } const X = a => ox + (a + tx) * k, Y = b => oy + (b + ty) * k, val = a => { const v = e.getAttribute(a); return v && v !== 'none' ? v : null; };
      if (e.tagName === 'g') return [...e.children].forEach(c => draw(c, tx, ty));
      if (e.tagName === 'path') { const rings = []; let cx = 0, cy = 0; for (const [, c, a] of (e.getAttribute('d') || '').matchAll(/([MLHVZ])([^MLHVZ]*)/gi)) { const v = (a.match(/-?[\d.]+/g) || []).map(Number); if (/z/i.test(c)) { if (rings.length) rings[rings.length - 1].close = true; continue; } if (c === 'H') { cx = v[0]; } else if (c === 'V') { cy = v[0]; } else { cx = v[0]; cy = v[1]; } if (c === 'M') rings.push({pts: [], close: false}); rings[rings.length - 1].pts.push([X(cx), Y(cy)]); } if (rings.length) put({t: 'path', rings, fill: val('fill'), color: val('stroke'), lw: num(e, 'stroke-width') * k}); }
      if (e.tagName === 'circle') put({t: 'circle', x: X(num(e, 'cx')), y: Y(num(e, 'cy')), r: num(e, 'r') * k, fill: val('fill'), color: val('stroke') || '#ffffff', lw: num(e, 'stroke-width') * k});
      if (e.tagName === 'text') { const z = num(e, 'font-size') * k, s = e.textContent, at = X(num(e, 'x')) - width(s, z, 'bold') / 2, yy = Y(num(e, 'y')) + (e.getAttribute('dominant-baseline') ? z * 0.36 : 0); if (val('stroke')) put({t: 'halo', s, x: at, y: yy, z, w: 'bold', color: val('fill'), lw: num(e, 'stroke-width') * k * 0.9}); else text(s, at, yy, z, 'bold', val('fill')); }
    };
    [...svg.children].forEach(c => draw(c, 0, 0)); y += vh * k + 6;
    let lx = x; for (const s of el.querySelectorAll('.vc-report__legend > span')) { const label = textOf(s).replace(/^1(?=\D)/, ''), mark = s.querySelector('i'), n = (mark ? 16 : 4) + width(label, 7.4, 'normal'); if (lx + n > x + w) { lx = x; y += 11; } const c = mark?.className || ''; if (!mark) { text(label, lx, y + 7, 7.4, 'normal', C.soft); lx += n + 10; continue; } if (/lg-pt/.test(c)) put({t: 'circle', x: lx + 4, y: y + 4, r: 3.4, fill: '#B42318', color: '#ffffff', lw: 0.6}); else if (/lg-line/.test(c)) put({t: 'line', x: lx, y: y + 4, x2: lx + 9, color: '#0F2A33', h: 1.8}); else put({t: 'path', rings: [{pts: [[lx, y], [lx + 8, y], [lx + 8, y + 8], [lx, y + 8]], close: true}], fill: /--on/.test(c) ? '#B7D5DF' : '#EEF2F5', color: /--on/.test(c) ? '#1B4D5C' : '#A9B6C2', lw: 0.7}); text(label, lx + 12, y + 7, 7.4, 'normal', C.soft); lx += n + 10; }
    y += 16;
  }
  function block(el, box) {
    const c = el.classList; if (c.contains('vc-no-print') || el.hidden || el.tagName === 'HEADER' || el.tagName === 'FOOTER') return;
    if (/^H[23]$/.test(el.tagName)) { y += 5 * dens; ensure(64); const l = wrap([{s: textOf(el).toUpperCase(), w: 'bold'}], 8.8, box.w); for (const x of l) { lineAt(x, box.x, y + 9, 8.8, C.petrol); y += 12; } y += 4; return; }
    if (c.contains('vc-report__kpis')) return kpis(el, box); if (c.contains('vc-report__kv')) return pairs(el, box);
    if (el.tagName === 'TABLE') return table(el, box); if (c.contains('vc-report__photos')) return photos(el, box);
    if (c.contains('vc-report__map')) return map(el, box);
    if (c.contains('vc-report__evidence')) { const p = pics.get(el.querySelector('img')); if (!p) return para([{s: 'La imagen no se pudo leer.', w: 'normal'}], box); const k = Math.min(box.w / p.w, 430 / p.h); ensure(p.h * k + 8); put({t: 'jpg', data: p.data, key: p.key, x: box.x + (box.w - p.w * k) / 2, y, w: p.w * k, h: p.h * k}); y += p.h * k + 10; return; }
    if (c.contains('vc-report__finding')) { ensure(60); inBar(box.x, 2, C.bar, () => { [...el.children].forEach(e => block(e, {x: box.x + 10, w: box.w - 10})); y -= 2; }); y += 9; return; }
    if (el.tagName === 'P') { if (!textOf(el)) return; if (c.contains('vc-report__rec')) { ensure(14); inBar(box.x, 1.5, C.rec, () => para(runsOf(el), {x: box.x + 8, w: box.w - 8}, {after: 1})); y += 4; return; } return para(runsOf(el), box, c.contains('vc-report__note') ? {z: 8, lh: 11, color: C.soft} : {}); }
    if (el.children.length) [...el.children].forEach(e => block(e, box)); else if (textOf(el)) para(runsOf(el), box);
  }
  const compose = d => { dens = d; pages = []; ops = null; bars = []; page(); cover(); [...article.children].forEach(e => block(e, {x: M, w: IW})); return {pages, end: y}; };
  // Una última página casi vacía se evita apretando un poco los renglones: nunca se quita contenido ni se achica la letra.
  let best = compose(1); if (best.pages.length > 1 && best.end < PH * 0.3) for (const d of [0.95, 0.9, 0.86]) { await pause(); const t = compose(d); if (t.pages.length < best.pages.length) { best = t; break; } }
  pages = best.pages; pages.forEach((p, i) => { ops = p; put({t: 'line', x: M, y: PH - 32, x2: PW - M, color: C.line}); text('Negocios de Caña · CASUR', M, PH - 20, 8, 'normal', C.soft); text(`Página ${i + 1} de ${pages.length}`, PW - M, PH - 20, 8, 'normal', C.soft, 'right'); });
  await pause(); return {blob: write(pdf, pages, {title: h1, subject: left[0] || ''}), pages: pages.length, lost};
}
