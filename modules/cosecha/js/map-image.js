/* Mapas de los reportes y salida a imagen y PDF. Los polígonos son los del Maestro y la imagen satelital, la misma del mapa de la app. Si no se
   puede obtener la imagen, se dibuja el contorno y se dice: nunca se hace pasar una cosa por la otra. */
import {num} from '../../../core/harvest/format.js';
import {inkOn, shade} from './map-layers.js';
import {record, nativePdf} from './pdf.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
export const image = src => new Promise(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
export const logoOf = () => image(new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href);
export const fonts = () => Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 30px Inter`))).catch(() => {});
/** Lienzo de w × h unidades con `k` píxeles por unidad: el doble da una página A4 a 300 puntos por pulgada. */
export function canvas(w, h, k = 1) { const cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(h * k); const g = cv.getContext('2d'); g.scale(k, k); g.textBaseline = 'alphabetic'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); cv.k = k; record(cv, g); return [cv, g]; }
/** Recorta una página a la altura que ocupa. */
export function crop(cv, h) { const k = cv.k || 1, [out, g] = canvas(cv.width / k, h, k); g.drawImage(cv, 0, 0, cv.width / k, cv.height / k); out.photo = cv.photo; return [out, g]; }
/** Píxeles por unidad según lo largo del informe: máxima nitidez hasta seis páginas, sin agotar la memoria de un teléfono en los muy largos. */
export const density = rows => rows <= 170 ? 2 : rows <= 420 ? 1.5 : 1;

const rings = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
/* ---------- Imagen satelital ---------- */
const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const merc = (lon, lat, z) => { const n = 256 * 2 ** z, s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
/** Un mosaico se pide una sola vez por sesión: cambiar de reporte o de referencia no vuelve a descargarlo. */
const memory = new Map();
function tile(z, x, y) { const url = TILES.replace('{z}', z).replace('{x}', x).replace('{y}', y); if (!memory.has(url)) { if (memory.size > 400) memory.delete(memory.keys().next().value); memory.set(url, Promise.race([image(url), new Promise(ok => setTimeout(() => ok(null), 9000))]).then(i => { if (!i) memory.delete(url); return i; })); } return memory.get(url); }
/** Oeste, sur, este y norte. Con todos los lotes son miles de vértices: pasarlos como argumentos de Math.min desborda la pila. */
function bounds(pts) { let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const [x, y] of pts) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; } return [w, s, e, n]; }
export async function satelliteMap(g, shapes, x, y, w, h) {
  const pts = shapes.flatMap(s => rings(s.feature.geometry).flatMap(p => p[0])); if (!pts.length || !navigator.onLine) return false;
  const box = bounds(pts);
  // Encuadre: el lote ocupa hasta el 80 % del espacio. Se pide el nivel de mosaicos igual o más fino y se reduce, para no perder nitidez.
  const [a18, b18] = merc(box[0], box[3], 18), [c18, d18] = merc(box[2], box[1], 18), fit = Math.min(w * .84 / Math.max(1, c18 - a18), h * .86 / Math.max(1, d18 - b18)), dense = g.getTransform().a || 1, z = Math.max(10, Math.min(18, Math.ceil(18 + Math.log2(fit * dense)))), k = Math.min(1.5, fit * 2 ** (18 - z)), T = 256 * k;
  const at = (lo, la) => merc(lo, la, z).map(v => v * k), [ax, ay] = at(box[0], box[3]), [bx, by] = at(box[2], box[1]), ox = (ax + bx) / 2 - w / 2, oy = (ay + by) / 2 - h / 2, jobs = [];
  for (let tx = Math.floor(ox / T); tx <= Math.floor((ox + w) / T); tx++) for (let ty = Math.floor(oy / T); ty <= Math.floor((oy + h) / T); ty++) jobs.push(tile(z, tx, ty).then(img => ({img, tx, ty})));
  const tiles = await Promise.all(jobs); if (tiles.some(t => !t.img)) return false;
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip();
  for (const t of tiles) g.drawImage(t.img, x + t.tx * T - ox, y + t.ty * T - oy, T + .5, T + .5);
  // Con muchos cuadros chicos manda el color de cada lote: línea fina y relleno más firme.
  const fine = shapes.reduce((n, s) => n + rings(s.feature.geometry).length, 0) > 45;
  for (const s of shapes) { g.beginPath(); for (const poly of rings(s.feature.geometry)) for (const ring of poly) { ring.forEach(([lo, la], i) => { const [mx, my] = at(lo, la); i ? g.lineTo(x + mx - ox, y + my - oy) : g.moveTo(x + mx - ox, y + my - oy); }); g.closePath(); }
    g.fillStyle = s.color + (fine ? '99' : '66'); g.fill('evenodd'); g.lineWidth = fine ? 2 : 5; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); g.lineWidth = fine ? 1 : 2.5; g.strokeStyle = '#FFD54A'; g.stroke(); }
  const many = shapes.length > 60; g.font = `700 ${many ? 15 : fine ? 18 : 22}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (shapes.length <= 160) for (const s of shapes) { const an = s.feature.properties?.anchor, ring = rings(s.feature.geometry)[0]?.[0] || [], c = Array.isArray(an) ? an : [ring.reduce((n, p) => n + p[0], 0) / ring.length, ring.reduce((n, p) => n + p[1], 0) / ring.length], [mx, my] = at(c[0], c[1]), label = String(s.row.lot.lot || ''); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(label, x + mx - ox, y + my - oy); g.fillStyle = '#fff'; g.fillText(label, x + mx - ox, y + my - oy); }
  // Escala y atribución del proveedor.
  const mpp = 156543.03392 * Math.cos((box[1] + box[3]) / 2 * Math.PI / 180) / 2 ** z / k, m = [20, 50, 100, 200, 500, 1000, 2000, 5000].filter(v => v / mpp <= w * .3).pop() || 50, bw = m / mpp; g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(x + 14, y + h - 44, bw + 20, 32); g.fillStyle = '#1E293B'; g.fillRect(x + 24, y + h - 22, bw, 4); g.font = '600 15px Inter, sans-serif'; g.textAlign = 'center'; g.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x + 24 + bw / 2, y + h - 27);
  g.font = '400 13px Inter, sans-serif'; g.textAlign = 'right'; const credit = 'Powered by Esri · Esri, Maxar, Earthstar Geographics, GIS User Community'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x + w - g.measureText(credit).width - 16, y + h - 24, g.measureText(credit).width + 16, 24); g.fillStyle = '#1E293B'; g.fillText(credit, x + w - 8, y + h - 8);
  g.restore(); return true;
}

/* ---------- Contorno, cuando no hay imagen ---------- */
/** Dibuja los polígonos dentro de un recuadro, a escala y sin deformar. Devuelve cuántos metros mide un píxel. */
function drawMap(g, shapes, x, y, w, h, {label = s => s.row.lot.lot || '', font = 'Inter, sans-serif'} = {}) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const s of shapes) for (const poly of rings(s.feature.geometry)) for (const [lon, lat] of poly[0]) { if (lon < a) a = lon; if (lon > c) c = lon; if (lat < b) b = lat; if (lat > d) d = lat; }
  if (!Number.isFinite(a)) return null;
  const k = Math.cos((b + d) / 2 * Math.PI / 180), pad = 22, dx = Math.max((c - a) * k, 1e-6), dy = Math.max(d - b, 1e-6), scale = Math.min((w - 2 * pad) / dx, (h - 2 * pad) / dy), ox = x + (w - dx * scale) / 2, oy = y + (h - dy * scale) / 2;
  const px = lon => ox + (lon - a) * k * scale, py = lat => oy + (d - lat) * scale;
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 14); g.clip(); g.fillStyle = '#F1F4EE'; g.fillRect(x, y, w, h);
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
/** Alto natural de un mapa para un ancho, según la forma de sus lotes. */
export function mapHeight(shapes, w, low = 380, high = 660) {
  const pts = shapes.flatMap(s => rings(s.feature.geometry).flatMap(p => p[0])); if (!pts.length) return low;
  const [w0, s0, w1, s1] = bounds(pts), mid = (s0 + s1) / 2 * Math.PI / 180;
  return Math.round(Math.max(low, Math.min(high, w * (s1 - s0) / Math.max(1e-6, (w1 - w0) * Math.cos(mid)))));
}
/** Mapa de un reporte con su marco, su escala y su fuente. Devuelve si lleva imagen satelital. */
export async function mapBox(cv, g, shapes, x, y, w, h) {
  g.hold = true; const sat = await satelliteMap(g, shapes, x, y, w, h).catch(() => false); g.hold = false;   // en el PDF, la imagen satelital con sus lotes, su escala y su atribución es una sola imagen
  if (sat) { cv.photo = true; g.snap(x, y, w, h); } else {
    const mpp = drawMap(g, shapes, x, y, w, h), note = 'Sin imagen satelital: se muestra el contorno de los lotes.'; g.font = '400 15px Inter, sans-serif'; const nw = g.measureText(note).width;
    g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(x + 12, y + h - 36, nw + 18, 26); g.fillStyle = '#475569'; g.textAlign = 'left'; g.fillText(note, x + 21, y + h - 18);
    if (mpp) { const meters = niceBar(mpp * 220), bw = meters / mpp, bx = x + w - 24 - bw, by = y + h - 22; g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(bx - 12, by - 28, bw + 24, 40); g.fillStyle = '#1E293B'; g.fillRect(bx, by, bw, 4); g.fillRect(bx, by - 6, 2, 10); g.fillRect(bx + bw - 2, by - 6, 2, 10); g.font = '600 16px Inter, sans-serif'; g.textAlign = 'center'; g.fillText(meters >= 1000 ? `${num(meters / 1000, 0)} km` : `${meters} m`, bx + bw / 2, by - 9); }
  }
  g.strokeStyle = '#D5DEE4'; g.lineWidth = 2; g.beginPath(); g.roundRect(x, y, w, h, 12); g.stroke(); return sat;
}

/** Varias páginas en una sola imagen, una debajo de otra. */
export function stack(list) { const pages = list.map(p => p.short || p); if (pages.length === 1) return pages[0]; const cv = document.createElement('canvas'); const w = pages[0].width, h = sum(pages, p => p.height), k = Math.min(1, 15e3 / h, Math.sqrt(16e6 / (w * h)));   // lo que un teléfono puede abrir
  cv.width = Math.round(w * k); cv.height = Math.round(h * k); const g = cv.getContext('2d'); g.scale(k, k); let y = 0; for (const p of pages) { g.drawImage(p, 0, y); y += p.height; } cv.photo = pages.some(p => p.photo); return cv; }
/** La imagen para compartir: PNG para tablas; JPEG de alta calidad si lleva imagen satelital, que en PNG pesaría varias veces más. */
export async function pictureOf(cv) { return cv.photo ? {blob: await blobOf(cv, 'image/jpeg', 0.92), ext: 'jpg', type: 'image/jpeg'} : {blob: await blobOf(cv, 'image/png'), ext: 'png', type: 'image/png'}; }

/* ---------- PDF ---------- */
/** Con texto y vectores (pdf.js). Si no se puede, cada página es su imagen, al tamaño exacto: nadie se queda sin su PDF. */
export const pdfOf = (pages, options) => nativePdf(pages, options).catch(e => { console.warn('[Cosecha] PDF en imagen:', e.message); return picturePdf(pages, options); });
const blobOf = (cv, type, q) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error('No se pudo generar la página.')), type, q));
export async function picturePdf(pages, {title = 'Cosecha CASUR', widthPt = 595.28} = {}) {
  const enc = new TextEncoder(), parts = [], offsets = []; let size = 0;
  const push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; parts.push(u); size += u.length; }, obj = (n, body) => { offsets[n] = size; push(`${n} 0 obj\n`); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
  const safe = String(title).normalize('NFD').replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, ' ');
  push('%PDF-1.4\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${kids}] >>`);
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i], jpg = new Uint8Array(await (await blobOf(p, 'image/jpeg', 0.94)).arrayBuffer()), wp = widthPt, h = wp * p.height / p.width, n = 3 + i * 3, content = `q ${wp.toFixed(2)} 0 0 ${h.toFixed(2)} 0 0 cm /Im0 Do Q`;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wp.toFixed(2)} ${h.toFixed(2)}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(n + 2, [`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream']);
  }
  const info = 3 + pages.length * 3; obj(info, `<< /Title (${safe}) /Producer (App Maestra CASUR) >>`);
  const xref = size; push(`xref\n0 ${info + 1}\n0000000000 65535 f \n`); for (let n = 1; n <= info; n++) push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, {type: 'application/pdf'});
}
