/* Dibujos sobre una foto (UX05 F3.1): flecha, círculo, trazo y texto corto. Reglas puras y trazado en canvas.

   - El archivo de la foto NO se toca: los dibujos son datos de la ficha (`annotations`) y se pintan encima al mostrarla.
   - Las posiciones son proporciones (0–1) de la imagen YA orientada: caen en el mismo punto en la pantalla, la etiqueta y
     el PDF, a cualquier tamaño y en fotos giradas.
   - Formato 1: {h, v, w, items: [{k, p, s, t, id}]}. `t`: flecha · circulo · trazo · texto; `p`: posiciones; `s`: texto;
     `k`: tamaño del texto (1 por omisión). El orden de las claves es el que devuelve el servidor: comparar dos versiones
     iguales nunca muestra una diferencia. */
export const TOOLS = [{id: 'flecha', label: 'Flecha'}, {id: 'circulo', label: 'Círculo'}, {id: 'trazo', label: 'Trazo'}, {id: 'texto', label: 'Texto'}];
export const LIMITS = {items: 30, points: 200, text: 40, bytes: 16384};
const NAME = {flecha: ['flecha', 'flechas'], circulo: ['círculo', 'círculos'], trazo: ['trazo', 'trazos'], texto: ['texto', 'textos']};
const r4 = v => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000, num = v => Number.isFinite(v);
const bytes = o => new TextEncoder().encode(JSON.stringify(o)).length;
const cut = s => [...String(s ?? '').replace(/\s+/g, ' ').trim()].slice(0, LIMITS.text).join('');

/** Simplifica un trazo (Ramer–Douglas–Peucker) hasta que quepa en `max` puntos. `pts`: [x0,y0,x1,y1…]; `ratio`: ancho/alto. */
export function simplify(pts, ratio = 1, max = LIMITS.points) {
  const P = []; for (let i = 0; i + 1 < pts.length; i += 2) if (num(pts[i]) && num(pts[i + 1])) P.push([pts[i], pts[i + 1]]);
  const run = eps => {
    const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const stack = [[0, P.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(); let far = 0, at = -1;
      for (let i = a + 1; i < b; i++) { const d = toSegment([P[i][0] * ratio, P[i][1]], [P[a][0] * ratio, P[a][1]], [P[b][0] * ratio, P[b][1]]); if (d > far) { far = d; at = i; } }
      if (at > 0 && far > eps) { keep[at] = 1; stack.push([a, at], [at, b]); }
    }
    return P.filter((_, i) => keep[i]);
  };
  if (P.length < 3) return P.flat().map(r4);
  let eps = 0.0015, out = run(eps); while (out.length > max) { eps *= 1.6; out = run(eps); }
  return out.flat().map(r4);
}
function toSegment([x, y], [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay, t = dx || dy ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0; return Math.hypot(x - ax - dx * t, y - ay - dy * t); }

/** Figura válida, en formato 1, o null si no se entiende (una versión futura no rompe esta pantalla). */
function cleanItem(it, i, ratio) {
  const p = Array.isArray(it?.p) ? it.p.map(Number) : []; if (!p.every(num) || !NAME[it?.t]) return null;
  const id = String(it.id || 'a' + (i + 1)).slice(0, 12), t = it.t;
  if (t === 'texto') { const s = cut(it.s), k = num(it.k) ? Math.round(Math.min(3, Math.max(0.5, it.k)) * 100) / 100 : 1; return s && p.length >= 2 ? {...(k !== 1 ? {k} : {}), p: p.slice(0, 2).map(r4), s, t, id} : null; }
  if (t === 'trazo') { const q = p.length > LIMITS.points * 2 ? simplify(p, ratio) : p.slice(0, p.length - p.length % 2).map(r4); return q.length >= 4 ? {p: q, t, id} : null; }
  if (p.length < 4) return null;
  return {p: p.slice(0, 4).map(r4), t, id};
}
/** Dibujos válidos y dentro de los límites, o null si no queda ninguno. */
export function cleanAnnotations(a, size = null) {
  const w = Math.round(Number(size?.w ?? a?.w)) || 0, h = Math.round(Number(size?.h ?? a?.h)) || 0, ratio = w && h ? w / h : 1;
  const items = (Array.isArray(a?.items) ? a.items : []).slice(0, LIMITS.items).map((it, i) => cleanItem(it, i, ratio)).filter(Boolean);
  if (!items.length) return null;
  const out = {h, v: 1, w, items};
  // 16 KB como máximo: antes de quitar una figura se simplifican los trazos más largos.
  for (let max = LIMITS.points; bytes(out) > LIMITS.bytes && max > 12; max = Math.round(max * 0.75)) out.items = out.items.map(it => it.t === 'trazo' ? {...it, p: simplify(it.p, ratio, max)} : it);
  return out;
}
export const hasDrawings = a => Array.isArray(a?.items) && a.items.length > 0;
export const nextId = items => { let n = 1; const used = new Set(items.map(i => i.id)); while (used.has('a' + n)) n++; return 'a' + n; };
/** Descripción legible para el historial y para comparar dos versiones. */
export function describeAnnotations(a) {
  if (a?.resumen) return a.resumen;
  if (!hasDrawings(a)) return 'sin dibujos';
  return Object.keys(NAME).map(t => { const l = a.items.filter(i => i.t === t); if (!l.length) return ''; return `${l.length} ${NAME[t][l.length === 1 ? 0 : 1]}${t === 'texto' ? ': ' + l.map(i => `«${i.s}»`).join(', ') : ''}`; }).filter(Boolean).join(' · ');
}
/** El historial de un registro tiene tope de tamaño: los dibujos ANTERIORES más viejos pasan a su descripción (con sus
 *  textos). El dibujo vigente y los textos escritos no se tocan nunca. `fits(rec)`: ¿cabe en el servidor? */
export function compactHistory(rec, fits) {
  let out = rec;
  for (let i = 0; i < (out.revisions || []).length && !fits(out); i++) {
    const r = out.revisions[i]; if (!hasDrawings(r.previous?.annotations)) continue;
    out = {...out, revisions: out.revisions.map((x, j) => j === i ? {...x, previous: {...x.previous, annotations: {resumen: describeAnnotations(x.previous.annotations)}}} : x)};
  }
  return out;
}

/* ---------- Geometría de una figura (en píxeles de una imagen W×H) ---------- */
const FONT = '"Inter", "Segoe UI", system-ui, sans-serif';
export const STYLE = {line: '#F4C542', edge: '#0F2A33', pill: 'rgba(15,42,51,0.92)', text: '#FFFFFF'};
export const strokeOf = (W, H) => Math.max(1.5, Math.max(W, H) * 0.0065);
const textPx = (it, W, H) => Math.max(W, H) * 0.027 * (it.k || 1);
/** Recuadro de un texto: siempre entero dentro de la foto. */
export function textBox(ctx, it, W, H) {
  const px = textPx(it, W, H); ctx.save(); ctx.font = `700 ${px}px ${FONT}`; const tw = ctx.measureText(it.s).width; ctx.restore();
  const fit = Math.min(1, W * 0.96 / (tw + px * 1.1)), f = px * fit, w = tw * fit + f * 1.1, h = f * 1.7;
  return {x: Math.min(Math.max(0, it.p[0] * W), Math.max(0, W - w)), y: Math.min(Math.max(0, it.p[1] * H), Math.max(0, H - h)), w, h, px: f};
}
const pts = (it, W, H) => { const o = []; for (let i = 0; i + 1 < it.p.length; i += 2) o.push([it.p[i] * W, it.p[i + 1] * H]); return o; };
/** Dónde tocar para cambiar el tamaño: extremos de la flecha y del círculo, esquina del texto y del trazo. */
export function handlesOf(ctx, it, W, H) {
  if (it.t === 'texto') { const b = textBox(ctx, it, W, H); return [[b.x + b.w, b.y + b.h]]; }
  const P = pts(it, W, H); if (it.t !== 'trazo') return P;
  return [[Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))]];
}
/** ¿El punto toca la figura? `tol`: tolerancia en píxeles de la imagen. */
export function hits(ctx, it, x, y, W, H, tol) {
  if (it.t === 'texto') { const b = textBox(ctx, it, W, H); return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol; }
  const P = pts(it, W, H);
  if (it.t === 'circulo') {
    const [[ax, ay], [bx, by]] = P, cx = (ax + bx) / 2, cy = (ay + by) / 2, rx = Math.max(1, Math.abs(bx - ax) / 2), ry = Math.max(1, Math.abs(by - ay) / 2), d = Math.hypot((x - cx) / rx, (y - cy) / ry);
    return Math.abs(d - 1) * Math.min(rx, ry) <= tol;
  }
  for (let i = 1; i < P.length; i++) if (toSegment([x, y], P[i - 1], P[i]) <= tol) return true;
  return false;
}
/** Mueve una figura sin sacarla de la foto. dx, dy en proporciones. */
export function moveItem(it, dx, dy) {
  const xs = it.p.filter((_, i) => i % 2 === 0), ys = it.p.filter((_, i) => i % 2), mx = Math.min(1 - Math.max(...xs), Math.max(-Math.min(...xs), dx)), my = Math.min(1 - Math.max(...ys), Math.max(-Math.min(...ys), dy));
  return {...it, p: it.p.map((v, i) => r4(v + (i % 2 ? my : mx)))};
}
/** Cambia el tamaño llevando la manija `n` al punto (x, y), en proporciones. */
export function resizeItem(ctx, it, n, x, y, W, H) {
  if (it.t === 'texto') { const b = textBox(ctx, it, W, H), k = Math.min(3, Math.max(0.5, (it.k || 1) * Math.max(0.05, (x * W - b.x) / b.w))); return {...it, k: Math.round(k * 100) / 100}; }
  if (it.t !== 'trazo') return {...it, p: it.p.map((v, i) => i === n * 2 ? r4(x) : i === n * 2 + 1 ? r4(y) : v)};
  const xs = it.p.filter((_, i) => i % 2 === 0), ys = it.p.filter((_, i) => i % 2), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const s = Math.min((1 - x0) / (w || 1), (1 - y0) / (h || 1), Math.max(0.1, ((x - x0) * w + (y - y0) * h) / (w * w + h * h || 1)));
  return {...it, p: it.p.map((v, i) => r4(i % 2 ? y0 + (v - y0) * s : x0 + (v - x0) * s))};
}

/* ---------- Trazado ---------- */
function path(ctx, it, W, H, lw) {
  const P = pts(it, W, H); ctx.beginPath();
  if (it.t === 'circulo') { const [[ax, ay], [bx, by]] = P; ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.max(1, Math.abs(bx - ax) / 2), Math.max(1, Math.abs(by - ay) / 2), 0, 0, Math.PI * 2); return; }
  if (it.t === 'flecha') {
    const [[ax, ay], [bx, by]] = P, a = Math.atan2(by - ay, bx - ax), L = Math.min(lw * 6.5, Math.max(lw * 3, Math.hypot(bx - ax, by - ay) * 0.45));
    ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.moveTo(bx - L * Math.cos(a - 0.5), by - L * Math.sin(a - 0.5)); ctx.lineTo(bx, by); ctx.lineTo(bx - L * Math.cos(a + 0.5), by - L * Math.sin(a + 0.5)); return;
  }
  ctx.moveTo(...P[0]); for (let i = 1; i < P.length - 1; i++) ctx.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2); ctx.lineTo(...P.at(-1));
}
/** Pinta los dibujos sobre una imagen que ocupa (x, y, w, h). Un solo estilo: amarillo CASUR con borde oscuro. */
export function drawAnnotations(ctx, annotations, {x = 0, y = 0, w, h}) {
  if (!hasDrawings(annotations)) return;
  const lw = strokeOf(w, h); ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([]);
  for (const it of annotations.items) {
    if (it.t === 'texto') {
      const b = textBox(ctx, it, w, h); ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(b.x, b.y, b.w, b.h, b.h * 0.3); else ctx.rect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = STYLE.pill; ctx.fill(); ctx.font = `700 ${b.px}px ${FONT}`; ctx.fillStyle = STYLE.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(it.s, b.x + b.px * 0.55, b.y + b.h * 0.53); ctx.textBaseline = 'alphabetic'; continue;
    }
    if (!NAME[it.t]) continue;
    path(ctx, it, w, h, lw); ctx.strokeStyle = STYLE.edge; ctx.lineWidth = lw * 2; ctx.stroke();
    path(ctx, it, w, h, lw); ctx.strokeStyle = STYLE.line; ctx.lineWidth = lw; ctx.stroke();
  }
  ctx.restore();
}
