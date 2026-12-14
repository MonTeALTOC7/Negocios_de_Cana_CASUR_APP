/* Dibujo vectorial de geometrías GIS en canvas (sin teselas: funciona offline). Compartido por etiquetas e informes.
   Las suertes del GIS vienen fragmentadas en partes que no comparten vértices; para mostrar el CONTORNO de una
   suerte (o de una finca como unión de sus suertes) se rasteriza la unión en una máscara, se cierran las rendijas
   de menos de un trazo y se dibuja solo el anillo exterior. Las geometrías oficiales no se modifican. */
const ringsOf = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];

/** Proyección equirectangular local ajustada a una caja [x, y, w, h] con margen; `fit` = coordenadas a encuadrar. */
export function projector(fit, {x, y, w, h, pad = 10, zoom = 1}) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [a, b] of fit) { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, a); y1 = Math.max(y1, b); }
  if (!Number.isFinite(x0)) return null;
  const k = Math.cos((y0 + y1) / 2 * Math.PI / 180);
  const s = Math.min((w - pad * 2) / Math.max((x1 - x0) * k, 1e-7), (h - pad * 2) / Math.max(y1 - y0, 1e-7)) * zoom;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const P = ([a, b]) => [x + w / 2 + (a - cx) * k * s, y + h / 2 - (b - cy) * s];
  P.metersPerPx = 1 / (s / 111320);   // grados de latitud → metros (aprox. local)
  return P;
}
export const coordsOf = features => features.flatMap(f => ringsOf(f.geometry).map(p => p[0])).flat();

function tracePath(ctx, features, P, ox = 0, oy = 0) {
  ctx.beginPath();
  for (const f of features) for (const poly of ringsOf(f.geometry)) for (const ring of poly) {
    ring.forEach((pt, i) => { const [px, py] = P(pt); i ? ctx.lineTo(px - ox, py - oy) : ctx.moveTo(px - ox, py - oy); }); ctx.closePath();
  }
}
const canvasOf = (w, h) => { const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), {width: w, height: h}); return c; };

/** Pinta la unión de `features` dentro de la caja: relleno + contorno exterior de grosor `line`.
    `gap` cierra rendijas entre fragmentos (px). `dash` dibuja el contorno discontinuo (p. ej. finca en informes). */
export function drawUnion(ctx, features, P, box, {fill = 'rgba(47,126,151,0.4)', stroke = '#143A46', line = 2.5, gap = 1.6} = {}) {
  if (!features.length) return;
  const W = Math.ceil(box.w) + 2, H = Math.ceil(box.h) + 2, ox = box.x - 1, oy = box.y - 1;
  const mask = canvasOf(W, H), m = mask.getContext('2d');
  m.fillStyle = '#000'; m.strokeStyle = '#000'; m.lineWidth = gap; m.lineJoin = 'round';
  tracePath(m, features, P, ox, oy); m.fill('nonzero'); m.stroke();
  const ring = canvasOf(W, H), r = ring.getContext('2d'), steps = Math.max(8, Math.ceil(line * 6));
  for (let i = 0; i < steps; i++) { const a = i / steps * Math.PI * 2; r.drawImage(mask, Math.cos(a) * line, Math.sin(a) * line); }
  r.globalCompositeOperation = 'source-in'; r.fillStyle = stroke; r.fillRect(0, 0, W, H);
  r.globalCompositeOperation = 'destination-out'; r.drawImage(mask, 0, 0);
  const body = canvasOf(W, H), b = body.getContext('2d'); b.drawImage(mask, 0, 0); b.globalCompositeOperation = 'source-in'; b.fillStyle = fill; b.fillRect(0, 0, W, H);
  ctx.drawImage(body, ox, oy); ctx.drawImage(ring, ox, oy);
}
/** Agrupa geometrías por suerte (lotId en mayúsculas). */
export function byLot(features) {
  const m = new Map(); for (const f of features) { const id = String(f.properties?.lotId || '').toUpperCase(); if (!m.has(id)) m.set(id, []); m.get(id).push(f); }
  return m;
}
/** Flecha de norte compacta. */
export function northArrow(ctx, x, y, size, color = '#0F2A33') {
  ctx.save(); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + size * 0.43, y + size); ctx.lineTo(x, y + size * 0.72); ctx.lineTo(x - size * 0.43, y + size); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.font = `700 ${Math.round(size * 0.8)}px "Inter", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('N', x, y + size * 1.1); ctx.restore();
}
/** Barra de escala con un valor «redondo» (1-2-5 × 10^n m) que quepa en `maxPx`. */
export function scaleBar(ctx, x, y, maxPx, metersPerPx, {color = '#0F2A33', size = 11, bg = null} = {}) {
  const maxM = maxPx * metersPerPx, pow = 10 ** Math.floor(Math.log10(maxM)), m = [5, 2, 1].map(f => f * pow).find(v => v <= maxM) || pow, px = m / metersPerPx;
  ctx.save();
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(x - 4, y - size - 6, px + 8, size + 14); }
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, size / 6); ctx.beginPath(); ctx.moveTo(x, y - size * 0.4); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - size * 0.4); ctx.stroke();
  ctx.fillStyle = color; ctx.font = `600 ${size}px "Inter", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x + px / 2, y - size * 0.5);
  ctx.restore(); return px;
}
