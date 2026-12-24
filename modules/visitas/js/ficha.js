/* Ficha de atención en PDF (UX05 F3.3): carta, texto seleccionable, generada en el teléfono y sin conexión.
   Un solo cálculo de página produce una lista de trazos; con ella se dibuja la vista previa y se escribe el PDF: lo que se
   ve es lo que se comparte. Ningún texto se recorta: lo que no cabe sigue en la página siguiente. Las fotos van completas,
   con sus dibujos encima; el archivo original no se toca. No se guarda ni se envía a ningún servidor.
   jsPDF (con su licencia) y las fuentes están en vendor/ y se cargan solo al pedir una ficha. */
import {dateText} from './label-data.js';
import {drawAnnotations, hasDrawings} from './annotations.js';
import {blockTitle, lotsText, recText} from './ficha-data.js';
import {featuresFor} from './geo.js';

const PW = 612, PH = 792, M = 42, IW = PW - M * 2, BOTTOM = PH - 46;
const C = {ink: '#16262D', soft: '#5A6B72', petrol: '#1B4D5C', dark: '#0F2B34', line: '#D5DEE1', rec: '#E8F2EE', recBar: '#2F7D5B', lot: '#F2A93B', land: '#E9EDEE'};
const WEIGHT = {normal: 400, semi: 600, bold: 700}, FILES = {normal: 'Inter-Regular.ttf', semi: 'Inter-SemiBold.ttf', bold: 'Inter-Bold.ttf'};
const at = f => new URL('../vendor/' + f, import.meta.url).href;
let kit = null;
export async function load() {
  kit ??= (async () => {
    if (!window.jspdf) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = at('jspdf/jspdf.umd.min.js'); s.onload = ok; s.onerror = () => { s.remove(); no(Error('No se pudo cargar el generador de PDF. Abrí la aplicación una vez con conexión y volvé a intentar.')); }; document.head.append(s); });
    const fonts = {};
    for (const [w, f] of Object.entries(FILES)) { const r = await fetch(at('inter/' + f)); if (!r.ok) throw Error('No se pudieron cargar las fuentes de la ficha.'); const u = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); fonts[w] = btoa(s); }
    const img = new Image(); img.src = new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href; const logo = await img.decode().then(() => { const c = document.createElement('canvas'); c.width = 360; c.height = Math.round(360 * img.height / img.width); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c; }).catch(() => null);
    try { await Promise.all(Object.values(WEIGHT).map(w => document.fonts.load(`${w} 24px Inter`))); } catch { /* fuente del sistema */ }
    return {fonts, logo};
  })().catch(e => { kit = null; throw e; });
  return kit;
}
export function newPdf(fonts) {
  const pdf = new window.jspdf.jsPDF({unit: 'pt', format: 'letter', compress: true, putOnlyUsedFonts: true});
  for (const [w, b] of Object.entries(fonts)) { pdf.addFileToVFS(FILES[w], b); pdf.addFont(FILES[w], 'Inter', w); }
  pdf.setFont('Inter', 'normal'); return pdf;
}
/** Signos que la fuente del PDF no tiene (emojis, otros alfabetos): esa línea se dibuja como imagen. Nada se pierde. */
export function unsupported(pdf, s) { const map = pdf.getFont().metadata?.cmap?.unicode?.codeMap; return !!map && [...s].some(ch => !map[ch.codePointAt(0)] && !/\s/.test(ch)); }
export const probe = document.createElement('canvas').getContext('2d');
export const css = (w, px) => `${WEIGHT[w]} ${px}px Inter, system-ui, sans-serif`;

/** Foto con sus dibujos, reducida para el documento. El original del teléfono no se modifica. */
export async function picture(photo, side) {
  let b; try { b = await createImageBitmap(photo.blob, {imageOrientation: 'from-image'}); } catch { return null; }
  const k = Math.min(1, side / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close?.();
  if (hasDrawings(photo.annotations)) drawAnnotations(g, photo.annotations, {x: 0, y: 0, w: c.width, h: c.height});
  return c;
}
/** Finca completa, sin deformar: lo incluido en color y el resto en gris. Solo números de suerte, sin encimarlos. */
async function farmMap(codes, own) {
  const feats = codes.length ? await Promise.race([featuresFor(codes.map(c => c.code)).catch(() => []), new Promise(r => setTimeout(() => r([]), 5000))]) : []; if (!feats.length) return null;
  const polys = feats.map(f => ({code: String(f.properties?.lotId || '').toUpperCase(), rings: (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(p => p[0])})), all = polys.flatMap(p => p.rings.flat());
  const lon = all.map(p => p[0]), lat = all.map(p => p[1]), min = Math.min, max = Math.max, x0 = lon.reduce((a, b) => min(a, b)), x1 = lon.reduce((a, b) => max(a, b)), y0 = lat.reduce((a, b) => min(a, b)), y1 = lat.reduce((a, b) => max(a, b)), kx = Math.cos((y0 + y1) / 2 * Math.PI / 180);
  const w = (x1 - x0) * kx || 1e-6, h = y1 - y0 || 1e-6, s = Math.min(IW / w, 220 / h), name = new Map(codes.map(c => [String(c.code).toUpperCase(), c.lot]));
  return {w: w * s, h: h * s, polys: polys.map(p => ({lot: name.get(p.code) || '', on: own.has(name.get(p.code)), rings: p.rings.map(r => r.map(([x, y]) => [(x - x0) * kx * s, (y1 - y) * s]))}))};
}

/**
 * Prepara la ficha. `c`: contenido de applyOptions · `map`: [{code, lot}] de la finca, o vacío · `sign`: líneas de firma.
 * Devuelve {pages, blob, lost, noMap}: páginas para la vista previa, el PDF, fotos que no se pudieron leer y si faltó el mapa.
 */
export async function buildFicha(c, {sign = [], map = [], now = new Date().toISOString(), wide = 1600} = {}) {
  const {fonts, logo} = await load(), pdf = newPdf(fonts); let pages = [], ops, y;
  const width = (s, z, w) => { pdf.setFont('Inter', w); if (unsupported(pdf, s)) { probe.font = css(w, z); return probe.measureText(s).width; } pdf.setFontSize(z); return pdf.getTextWidth(s); };
  const wrap = (text, z, w, max) => String(text).split('\n').flatMap(par => {
    const out = []; let line = '';
    for (const word of par.split(/(?<=\s)(?=\S)/)) {
      if (!line || width((line + word).trimEnd(), z, w) <= max) line += word; else { out.push(line.trimEnd()); line = word; }
      while (width(line.trimEnd(), z, w) > max) { let part = ''; for (const ch of line) { if (part && width(part + ch, z, w) > max) break; part += ch; } out.push(part); line = line.slice(part.length); }
    }
    out.push(line.trimEnd()); return out;
  });
  const put = o => ops.push(o), text = (s, x, yy, z, w = 'normal', color = C.ink, align = 'left') => { if (s) put({t: 'text', s, x: align === 'right' ? x - width(s, z, w) : x, y: yy, z, w, color}); };
  const head = [c.producer?.name || c.farm || '', lotsText(c.lots)].filter(Boolean).join(' · ');
  const page = () => { ops = []; pages.push(ops); y = M; if (pages.length > 1) { text(wrap(head, 9, 'semi', IW)[0], M, y + 4, 9, 'semi', C.soft); put({t: 'line', x: M, y: y + 12, x2: PW - M, color: C.line}); y += 30; } };
  const ensure = h => { if (y + h > BOTTOM && y > M + 40) page(); };
  /** Párrafo que puede seguir en otra página. `box`: fondo continuo detrás de cada línea. */
  const para = (value, {z = 10.5, lh = 15, w = 'normal', color = C.ink, x = M, max = IW, box = null} = {}) => { for (const l of wrap(value, z, w, max)) { ensure(lh); if (box) box(lh); text(l, x, y + lh - (lh - z) / 2 - z * 0.16, z, w, color); y += lh; } };
  const title = (value, keep) => { ensure(18 + keep); text(value.toUpperCase(), M, y + 10, 8.5, 'bold', C.petrol); y += 17; };

  const many = c.blocks.reduce((n, b) => n + b.photos.length, 0) > 8, pics = new Map();
  for (const b of c.blocks) pics.set(b.id, (await Promise.all(b.photos.map(p => picture(p, many ? 900 : b.photos.length > 1 ? Math.min(wide, 1200) : wide)))).map((cv, k) => ({cv, p: b.photos[k]})).filter(x => x.cv));
  const lost = c.blocks.reduce((n, b) => n + b.photos.length - pics.get(b.id).length, 0), plan = map.length ? await farmMap(map, new Set(c.lots)) : null;
  /** Compone todas las páginas. `k`: tamaño de las fotos (1 = el normal). */
  const compose = k => { pages = []; y = 0;
  page();
  if (logo) put({t: 'img', c: logo, x: M, y: y - 4, w: 30 * logo.width / logo.height, h: 30, png: true});
  text('Negocios de Caña · CASUR', PW - M, y + 8, 9.5, 'semi', C.petrol, 'right'); text('Consulta: ' + dateText(now, true), PW - M, y + 21, 8.5, 'normal', C.soft, 'right'); y += 48;
  text('Ficha de atención', M, y + 4, 11, 'semi', C.petrol); y += 14;
  para(c.producer?.name || c.farm || 'Productor', {z: 21, lh: 26, w: 'bold', color: C.dark});
  const same = !c.farm || c.farm === c.producer?.name, code = c.producer?.code;
  para([same ? (code ? `Hacienda ${code}` : '') : `${c.farm}${code ? ` (${code})` : ''}`, lotsText(c.lots), dateText(c.at)].filter(Boolean).join(' · '), {z: 11, lh: 17, color: C.soft});
  y += 6; put({t: 'line', x: M, y, x2: PW - M, color: C.petrol, h: 1.4}); y += 16;

  for (const [i, b] of c.blocks.entries()) {
    if (i) { y += 8; ensure(90); put({t: 'line', x: M, y, x2: PW - M, color: C.line}); y += 16; }
    const name = blockTitle(c, b); if (name) { ensure(60); para(name, {z: 13, lh: 18, w: 'bold', color: C.dark}); y += 6; }
    const list = pics.get(b.id), cols = list.length > 1 ? 2 : 1, cw = (IW - (cols - 1) * 12) / cols, maxH = k * (list.length === 1 ? 330 : list.length === 2 ? 220 : 165);
    for (let j = 0; j < list.length; j += cols) {
      const row = list.slice(j, j + cols).map(({cv, p}) => { const s = Math.min(cw / cv.width, maxH / cv.height); return {cv, w: cv.width * s, h: cv.height * s, cap: String(p.caption || '').trim() ? wrap(String(p.caption).trimEnd(), 9, 'normal', cw) : []}; });
      const rh = Math.max(...row.map(r => r.h)), lines = Math.max(...row.map(r => r.cap.length)); ensure(rh + 12 + Math.min(lines, 3) * 12.5);
      row.forEach((r, n) => put({t: 'img', c: r.cv, x: M + n * (cw + 12), y, w: r.w, h: r.h})); y += rh + 4;
      for (let l = 0; l < lines; l++) { ensure(12.5); row.forEach((r, n) => text(r.cap[l] || '', M + n * (cw + 12), y + 9.5, 9, 'normal', C.soft)); y += 12.5; } y += 8;
    }
    for (const t of b.texts) { if (t.label) title(t.label, 30); para(t.text); y += 9; }
    for (const r of b.recs) {
      ensure(64); const box = h => { put({t: 'rect', x: M, y, w: IW, h: h + 0.4, color: C.rec}); put({t: 'rect', x: M, y, w: 4, h: h + 0.4, color: C.recBar}); };
      box(26); text('RECOMENDACIÓN', M + 16, y + 18, 9, 'bold', C.recBar); y += 26;
      para(recText(r), {z: 12, lh: 17, w: 'semi', color: C.dark, x: M + 16, max: IW - 32, box}); box(10); y += 20;
    }
    if (b.crop) { title('Cultivo', 16); para(b.crop); y += 9; }
    if (b.next) { ensure(22); text('Próxima revisión: ' + dateText(b.next), M, y + 12, 11.5, 'bold', C.petrol); y += 24; }
  }
  if (plan) {
    title('Ubicación en la finca', plan.h + 6); const taken = [];
    for (const p of [...plan.polys].sort((a, b) => a.on - b.on)) for (const r of p.rings) put({t: 'poly', pts: r.map(([a, b]) => [M + a, y + b]), fill: p.on ? C.lot : C.land, color: p.on ? C.petrol : '#B4C0C4', lw: p.on ? 1 : 0.5});
    for (const p of [...plan.polys].sort((a, b) => b.on - a.on)) { const r = p.rings[0], xs = r.map(q => q[0]), ys = r.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, w = width(p.lot, 7.5, 'semi') + 3; if (!p.lot || taken.some(([a, b, v]) => Math.abs(a - cx) < (v + w) / 2 && Math.abs(b - cy) < 9)) continue; taken.push([cx, cy, w]); text(p.lot, M + cx - w / 2, y + cy + 2.6, 7.5, 'semi', p.on ? C.dark : '#7C8A90'); }
    y += plan.h + 14;
  }
  if (sign.length) { ensure(20 + sign.length * 14); y += 6; sign.forEach((s, i) => para(s, {z: i ? 9.5 : 11, lh: 14, w: i ? 'normal' : 'semi', color: i ? C.soft : C.dark})); }
  return pages; };
  // Una última página casi vacía se evita achicando un poco las fotos: nunca los textos.
  let best = compose(1); if (best.length > 1) for (const k of [0.82, 0.66]) { const t = compose(k); if (t.length < best.length) { best = t; break; } } pages = best;
  pages.forEach((p, i) => { ops = p; put({t: 'line', x: M, y: PH - 34, x2: PW - M, color: C.line}); text('Negocios de Caña · CASUR', M, PH - 21, 8.5, 'normal', C.soft); text(`Página ${i + 1} de ${pages.length}`, PW - M, PH - 21, 8.5, 'normal', C.soft, 'right'); });
  return {pages, blob: write(pdf, pages, {title: 'Ficha de atención', subject: [c.producer?.name, lotsText(c.lots)].filter(Boolean).join(' · ')}), lost, noMap: map.length > 0 && !plan};
}

/** Escribe las páginas. Lo usan la ficha y los informes (pdf-report.js), que agregan trazos de mapa y fotos ya comprimidas. */
export function write(pdf, pages, {title, subject = ''}) {
  pdf.setProperties({title, subject, author: 'Negocios de Caña · CASUR', creator: 'Negocios de Caña · CASUR'});
  pages.forEach((ops, i) => {
    if (i) pdf.addPage('letter');
    for (const o of ops) {
      if (o.t === 'rect') { pdf.setFillColor(o.color); pdf.rect(o.x, o.y, o.w, o.h, 'F'); }
      else if (o.t === 'line') { pdf.setDrawColor(o.color); pdf.setLineWidth(o.h || 0.6); pdf.line(o.x, o.y, o.x2, o.y); }
      else if (o.t === 'img') pdf.addImage(o.c.toDataURL(o.png ? 'image/png' : 'image/jpeg', 0.88), o.png ? 'PNG' : 'JPEG', o.x, o.y, o.w, o.h, undefined, 'FAST');
      else if (o.t === 'jpg') pdf.addImage(o.data, 'JPEG', o.x, o.y, o.w, o.h, o.key, 'FAST');
      else if (o.t === 'path') {   // mapa: varios contornos en un solo trazo, relleno, borde o ambos
        if (o.fill) pdf.setFillColor(o.fill); if (o.color) { pdf.setDrawColor(o.color); pdf.setLineWidth(o.lw); pdf.setLineJoin('round'); }
        for (const ring of o.rings) { ring.pts.forEach(([x, y], k) => k ? pdf.lineTo(x, y) : pdf.moveTo(x, y)); if (ring.close) pdf.close(); }
        if (o.fill && o.color) pdf.fillStroke(); else if (o.fill) pdf.fill(); else pdf.stroke();
      }
      else if (o.t === 'circle') { pdf.setFillColor(o.fill); pdf.setDrawColor(o.color); pdf.setLineWidth(o.lw); pdf.circle(o.x, o.y, o.r, 'FD'); }
      else if (o.t === 'halo') { pdf.setFont('Inter', o.w); pdf.setFontSize(o.z); pdf.setDrawColor('#FFFFFF'); pdf.setLineWidth(o.lw); pdf.setLineJoin('round'); pdf.text(o.s, o.x, o.y, {renderingMode: 'stroke'}); pdf.setTextColor(o.color); pdf.text(o.s, o.x, o.y, {renderingMode: 'fill'}); }
      else if (o.t === 'poly') { pdf.setFillColor(o.fill); pdf.setDrawColor(o.color); pdf.setLineWidth(o.lw); const [f, ...r] = o.pts; pdf.lines(r.map((p, k) => { const q = k ? r[k - 1] : f; return [p[0] - q[0], p[1] - q[1]]; }), f[0], f[1], [1, 1], 'FD', true); }
      else {
        pdf.setFont('Inter', o.w);
        if (unsupported(pdf, o.s)) { probe.font = css(o.w, o.z); const w = Math.ceil(probe.measureText(o.s).width) + 2, k = 4, cv = document.createElement('canvas'); cv.width = w * k; cv.height = Math.ceil(o.z * 1.5 * k); const g = cv.getContext('2d'); g.scale(k, k); g.font = css(o.w, o.z); g.fillStyle = o.color; g.fillText(o.s, 0, o.z * 1.08); pdf.addImage(cv.toDataURL('image/png'), 'PNG', o.x, o.y - o.z * 1.08, w, cv.height / k, undefined, 'FAST'); }
        else { pdf.setFontSize(o.z); pdf.setTextColor(o.color); pdf.text(o.s, o.x, o.y); }
      }
    }
  });
  return pdf.output('blob');
}
/** Dibuja una página en un lienzo (vista previa). */
export function paintPage(canvas, ops, k = 1.6) {
  canvas.width = PW * k; canvas.height = PH * k; const g = canvas.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, PW, PH);
  for (const o of ops) {
    if (o.t === 'rect') { g.fillStyle = o.color; g.fillRect(o.x, o.y, o.w, o.h); }
    else if (o.t === 'line') { g.strokeStyle = o.color; g.lineWidth = o.h || 0.6; g.beginPath(); g.moveTo(o.x, o.y); g.lineTo(o.x2, o.y); g.stroke(); }
    else if (o.t === 'img') g.drawImage(o.c, o.x, o.y, o.w, o.h);
    else if (o.t === 'poly') { g.beginPath(); o.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fillStyle = o.fill; g.fill(); g.strokeStyle = o.color; g.lineWidth = o.lw; g.stroke(); }
    else { g.fillStyle = o.color; g.font = css(o.w, o.z); g.fillText(o.s, o.x, o.y); }
  }
}
