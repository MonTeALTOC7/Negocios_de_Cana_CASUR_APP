/* Ilustraciones de los tres indicadores del informe para el productor: campo, tractocamión con su jaula de caña y plantas de caña. Dibujo propio, en trazos:
   salen nítidas en la imagen y como vectores en el PDF. Cada una se dibuja en un recuadro de 84 de alto; el camión mide 136 de ancho. */
const DARK = '#143A46', MID = '#1F5564', SOFT = '#EAF2EC', LEAF = '#6FA92F', DEEP = '#4C8427', PALE = '#A9CC7C', STEM = '#C9D98A';
export const WIDE = {campo: 84, camion: 136, cana: 84};
const poly = (g, color, pts) => { g.fillStyle = color; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); }, dot = (g, color, x, y, r) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); }, bar = (g, color, x, y, w, h, r = 0) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const line = (g, color, w, ...pts) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.lineCap = 'butt'; };
/** Hoja arqueada: nace en (x, y), llega a (tx, ty) y se dobla por (cx, cy). */
const blade = (g, color, x, y, cx, cy, tx, ty, w) => { g.fillStyle = color; g.beginPath(); g.moveTo(x - w / 2, y); g.quadraticCurveTo(cx - w / 2, cy - w / 2, tx, ty); g.quadraticCurveTo(cx + w / 2, cy + w, x + w / 2, y); g.closePath(); g.fill(); };
const DRAW = {
  campo(g) {
    g.save(); g.beginPath(); g.roundRect(0, 0, 84, 84, 12); g.clip(); bar(g, SOFT, 0, 0, 84, 84); dot(g, '#F2B544', 62, 21, 8);
    g.fillStyle = '#CFE0D3'; g.beginPath(); g.moveTo(0, 40); g.quadraticCurveTo(20, 25, 42, 36); g.quadraticCurveTo(62, 27, 84, 38); g.lineTo(84, 50); g.lineTo(0, 50); g.closePath(); g.fill();
    // Surcos: se abren desde el horizonte.
    bar(g, LEAF, 0, 43, 84, 41); const far = [-30, 6, 18, 27, 35, 42, 49, 57, 66, 78, 114], near = [-190, -112, -66, -30, 4, 27, 57, 80, 114, 150, 196]; for (let i = 0; i < far.length - 1; i += 2) poly(g, DEEP, [[far[i], 43], [far[i + 1], 43], [near[i + 1], 84], [near[i], 84]]);
    line(g, PALE, 1.6, [0, 43], [84, 43]); g.restore();
  },
  camion(g) {
    // Caña que asoma sobre la jaula.
    for (const [x, y, tx, ty, c] of [[10, 34, 4, 17, LEAF], [17, 32, 14, 11, DEEP], [24, 32, 27, 13, LEAF], [32, 32, 30, 8, DEEP], [40, 32, 44, 12, LEAF], [48, 32, 47, 9, DEEP], [56, 32, 61, 12, LEAF], [64, 32, 63, 10, DEEP], [72, 33, 78, 15, LEAF], [80, 34, 86, 20, DEEP]]) blade(g, c, x, y, (x + tx) / 2 + 1, (y + ty) / 2, tx, ty, 5);
    bar(g, '#DCE8C3', 5, 26, 81, 32, 3); for (let i = 0; i < 6; i++) line(g, i % 2 ? '#8DB75A' : '#A9C96F', 3.2, [8, 30.5 + i * 4.8], [83, 29.5 + i * 4.8 + (i % 2 ? 1.6 : 0)]);
    // Jaula: marco y barrotes.
    g.strokeStyle = DARK; g.lineWidth = 3; g.beginPath(); g.roundRect(4.5, 25.5, 82, 33, 3); g.stroke(); for (let x = 18; x < 84; x += 13.6) line(g, DARK, 2, [x, 26], [x, 58]);
    bar(g, DARK, 3, 59, 92, 5, 2);
    // Cabina, a la derecha.
    g.fillStyle = MID; g.beginPath(); g.moveTo(94, 63); g.lineTo(94, 27); g.quadraticCurveTo(94, 23, 98, 23); g.lineTo(111, 23); g.quadraticCurveTo(114.5, 23, 116, 26.5); g.lineTo(121, 40); g.lineTo(129, 42.5); g.quadraticCurveTo(132, 43.5, 132, 47); g.lineTo(132, 63); g.closePath(); g.fill();
    poly(g, '#CFE3EA', [[102, 28.5], [111, 28.5], [115.5, 41], [102, 41]]); bar(g, DARK, 90, 14, 3, 40, 1.5); bar(g, LEAF, 97, 50, 32, 3, 1.5); bar(g, '#F2B544', 128.5, 53, 3.5, 4.5, 1); bar(g, DARK, 92, 62, 41, 4.5, 2);
    line(g, '#B9C7CF', 2, [2, 76.5], [134, 76.5]); for (const x of [18, 36, 74, 122, 101]) { dot(g, '#22313A', x, 67.5, 8.6); dot(g, '#DDE6EA', x, 67.5, 3.8); }
  },
  cana(g) {
    g.save(); g.beginPath(); g.roundRect(0, 0, 84, 84, 12); g.clip(); bar(g, SOFT, 0, 0, 84, 84);
    const stalk = (x, top, w, lean) => { const h = 80 - top; for (let i = 0; i < 5; i++) { const y0 = 80 - h * i / 5, y1 = 80 - h * (i + 1) / 5, a = x + lean * i / 5, b = x + lean * (i + 1) / 5; poly(g, i % 2 ? STEM : '#B7CC6C', [[a - w / 2, y0], [a + w / 2, y0], [b + w / 2, y1], [b - w / 2, y1]]); line(g, '#7E9A3C', 1.6, [b - w / 2 - .6, y1], [b + w / 2 + .6, y1]); } };
    stalk(24, 38, 7, -3); stalk(60, 36, 7, 3);
    for (const [x, y, cx, cy, tx, ty, w, c] of [[21, 40, 10, 22, 3, 38, 5.5, DEEP], [21, 40, 20, 20, 9, 13, 5.5, LEAF], [22, 40, 30, 24, 34, 30, 5, PALE], [63, 38, 74, 20, 82, 36, 5.5, DEEP], [63, 38, 64, 18, 76, 11, 5.5, LEAF], [62, 38, 54, 24, 51, 30, 5, PALE]]) blade(g, c, x, y, cx, cy, tx, ty, w);
    stalk(42, 30, 8.5, 0); for (const [cx, cy, tx, ty, w, c] of [[28, 10, 17, 29, 6.5, DEEP], [56, 10, 67, 29, 6.5, DEEP], [34, 8, 27, 5, 6, LEAF], [50, 8, 57, 5, 6, LEAF], [41, 14, 43, 3, 6, LEAF]]) blade(g, c, 42, 33, cx, cy, tx, ty, w);
    g.fillStyle = DARK; g.beginPath(); g.moveTo(0, 80); g.quadraticCurveTo(42, 73, 84, 80); g.lineTo(84, 84); g.lineTo(0, 84); g.closePath(); g.fill(); g.restore();
  }};
/** Dibuja una ilustración con su esquina superior izquierda en (x, y). */
export function icon(g, name, x, y) {
  // Los trazos se corren a mano: el lienzo de los informes no usa traslaciones.
  const at = new Proxy(g, {get(t, k) { const f = t[k]; if (typeof f !== 'function') return f; if (['moveTo', 'lineTo', 'arc', 'roundRect', 'quadraticCurveTo'].includes(k)) return (...a) => t[k](a[0] + x, a[1] + y, ...(k === 'quadraticCurveTo' ? [a[2] + x, a[3] + y] : a.slice(2))); return f.bind(t); }, set(t, k, v) { t[k] = v; return true; }}); DRAW[name](at);
}
