/* Iconografía agronómica CASUR (UX03). Colección SVG propia, local y sin dependencias.
   Dos variantes por concepto, con la misma silueta reconocible:
   - Ilustrada (viewBox 64): semirrealista, colores controlados. Tarjetas, categorías y acciones principales.
   - Compacta (viewBox 24): trazo `currentColor` con masas tonales. Listas, mapas, etiquetas fotográficas e informes.
   Sintaxis restringida a path/circle/ellipse/rect con fill, stroke, stroke-width, stroke-dasharray y opacity, para que
   labels.js pueda dibujarlos también en canvas (exportaciones) sin cargar imágenes externas. */

/* Paleta controlada. */
const K = {
  leaf: '#4C9A3F', leafL: '#7DBA57', leafD: '#2E6A2B', shoot: '#9BD16A',
  stalk: '#C8B45A', stalkD: '#9A8838', stalkL: '#DCCB7A', dry: '#B89A52', dryD: '#8C7136',
  soil: '#8A5A36', soilL: '#B07D50', soilD: '#5E3B22', dust: '#D2AE76', crack: '#8C6A3C',
  water: '#2F7FC1', waterL: '#8CC4EA', waterD: '#1F5E93',
  petrol: '#1B4D5C', petrolL: '#2F7E97', petrolS: '#DCEBF0', gold: '#E3A92B', goldD: '#B7811A',
  tire: '#2A2F33', tireL: '#4A5258', glass: '#BFE2EC', paper: '#FBF8F1', paperL: '#E6E0D2', line: '#9AA7B0',
  pest: '#E9D6A6', pestD: '#8A5A2B', pestH: '#4A2C16', lesion: '#8E3B2A', halo: '#E6C35A',
  skin: '#C98E64', skinD: '#A8704A', shirt: '#2F7E97', shirt2: '#E9DFC6', hat: '#D8B46A', hatD: '#A98535', ok: '#2E8B57', warn: '#B42318', sun: '#F2B630',
};
const r1 = n => Math.round(n * 10) / 10;
const rect = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(rx)}" fill="${fill}"${extra}/>`;
const circ = (cx, cy, r, fill, extra = '') => `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r)}" fill="${fill}"${extra}/>`;
const ell = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="${fill}"${extra}/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}"${extra}/>`;
const line = (d, stroke, w = 1.6, extra = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
/** Hoja de caña: lanceolada y curva, de (x0,y0) a la punta (x1,y1). */
function leaf(x0, y0, x1, y1, bend = 4, width = 2.2, fill = K.leaf) {
  x1 = Math.min(61.5, Math.max(2.5, x1)); y1 = Math.min(61.5, Math.max(2.5, y1));   // la hoja nunca sale del marco
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const c1 = [mx + nx * (bend + width), my + ny * (bend + width)], c2 = [mx + nx * (bend - width), my + ny * (bend - width)];
  return path(`M${r1(x0)} ${r1(y0)}Q${r1(c1[0])} ${r1(c1[1])} ${r1(x1)} ${r1(y1)}Q${r1(c2[0])} ${r1(c2[1])} ${r1(x0)} ${r1(y0)}Z`, fill);
}
/** Tallo de caña con entrenudos. */
function stalk(x, top, bottom, w = 4.4, fill = K.stalk, node = K.stalkD) {
  let s = rect(x - w / 2, top, w, bottom - top, fill, w / 2) + rect(x - w / 2 + w * 0.62, top + 1, w * 0.24, bottom - top - 2, 'rgba(255,255,255,0.28)', w * 0.12);
  for (let y = bottom - 6.5; y > top + 3; y -= 6.5) s += rect(x - w / 2 - 0.3, y, w + 0.6, 1.3, node, 0.6);
  return s;
}
/** Planta de caña completa (macolla de 1–3 tallos con follaje). */
function cane(x, top, bottom, {n = 3, w = 4, gap = 4.2, fill = K.stalk, foliage = K.leaf, light = K.leafL, droop = 0} = {}) {
  let s = '';
  const xs = n === 1 ? [x] : n === 2 ? [x - gap / 2, x + gap / 2] : [x - gap, x, x + gap];
  xs.forEach((cx, i) => { const t = top + (i === Math.floor(n / 2) ? 0 : 4); s += stalk(cx, t, bottom, w, fill); });
  const tipY = top - 2;
  s += leaf(x, tipY + 6, x - 13, tipY + 4 + droop, 3, 2.3, foliage) + leaf(x, tipY + 6, x + 13, tipY + 3 + droop, -3, 2.3, light);
  s += leaf(x, tipY + 8, x - 9, tipY - 6 + droop * 0.4, -2, 1.9, light) + leaf(x, tipY + 8, x + 8, tipY - 7 + droop * 0.4, 2, 1.9, foliage);
  s += leaf(x, tipY + 9, x + 1, tipY - 8, 0.6, 1.6, K.leafD);
  return s;
}
const ground = (y = 52, fill = K.soil, top = K.soilL) => path(`M4 ${y + 1}Q18 ${y - 2} 32 ${y}T60 ${y}V58a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3Z`, fill) + path(`M4 ${y + 1}Q18 ${y - 2} 32 ${y}T60 ${y}V${y + 2.4}Q46 ${y + 0.6} 32 ${y + 2.4}T4 ${y + 3}Z`, top);
/** Rueda. */
const wheel = (cx, cy, r) => circ(cx, cy, r, K.tire) + circ(cx, cy, r * 0.55, K.tireL) + circ(cx, cy, r * 0.22, K.gold);
const drop = (cx, cy, s, fill) => path(`M${r1(cx)} ${r1(cy - s)}C${r1(cx + s * 0.9)} ${r1(cy)} ${r1(cx + s * 0.75)} ${r1(cy + s * 0.9)} ${r1(cx)} ${r1(cy + s * 0.9)}C${r1(cx - s * 0.75)} ${r1(cy + s * 0.9)} ${r1(cx - s * 0.9)} ${r1(cy)} ${r1(cx)} ${r1(cy - s)}Z`, fill);
const person = (x, y, shirt, {hat = null, cap = null} = {}) => {
  let s = path(`M${x - 11} ${y + 22}Q${x - 11} ${y + 9} ${x} ${y + 9}Q${x + 11} ${y + 9} ${x + 11} ${y + 22}Z`, shirt);
  s += rect(x - 2.6, y + 5, 5.2, 5, K.skinD, 1.5) + circ(x, y, 6.6, K.skin);
  if (hat) s += ell(x, y - 4, 11, 2.6, hat) + path(`M${x - 6} ${y - 4}Q${x - 6} ${y - 12} ${x} ${y - 12}Q${x + 6} ${y - 12} ${x + 6} ${y - 4}Z`, hat) + rect(x - 6, y - 6.2, 12, 1.6, K.hatD);
  if (cap) s += path(`M${x - 6.6} ${y - 1.6}Q${x - 6.6} ${y - 8.6} ${x} ${y - 8.6}Q${x + 6.6} ${y - 8.6} ${x + 6.6} ${y - 1.6}Z`, cap) + path(`M${x + 2} ${y - 2.6}h9.5a1.4 1.4 0 0 1 0 2.8H${x + 2}Z`, cap);
  return s;
};

/* ---------- Variante ilustrada (64×64) ---------- */
const ILL = {
  desarrollo: () => ground(53) + rect(8, 10, 4.2, 44, K.petrolS, 1.4) + [16, 24, 32, 40].map(y => rect(8, y, 2.6, 1.1, K.petrol)).join('') + rect(8, 46, 2.6, 1.1, K.petrol)
    + line('M10.1 13V7M7 9.6l3.1-3.2 3.1 3.2', K.petrol, 1.8)
    + cane(26, 18, 54, {n: 1, w: 4.6}) + cane(40, 10, 54, {n: 2, w: 4.6, gap: 5}) + cane(52, 22, 54, {n: 1, w: 4}),
  malezas: () => ground(53) + cane(16, 12, 54, {n: 2, w: 4.2, gap: 5})
    + leaf(34, 53, 27, 40, 1, 1.1, K.leafD) + leaf(34, 53, 30, 37, -1, 1, K.leafL)
    + line('M44 53 43 30M44 53 38 33M44 53 49 32', '#5E8F2E', 1.4)
    + leaf(44, 53, 36, 44, 1.2, 1.1, '#6EA33A') + leaf(44, 53, 53, 43, -1.2, 1.1, '#6EA33A') + leaf(44, 53, 47, 40, -0.8, 1, '#83B548')
    + line('M43 30 37 25M43 30 41 22M43 30 46 22M43 30 50 25M43 30 49 30', '#7A5A2A', 1.2)
    + [[37, 25], [41, 22], [46, 22], [50, 25], [49, 30]].map(([x, y]) => ell(x, y, 1.9, 1.2, K.pestD)).join('')
    + ell(54, 51.5, 3.6, 2.1, '#5C9E3C') + ell(57, 48.4, 2.6, 1.8, K.leafL) + line('M54 53v-2', '#3F7A2A', 1),
  fertilizacion: () => ground(51)
    + path('M8 9.5 30 5.2a2 2 0 0 1 2.3 1.6l4.4 21.6a2 2 0 0 1-1.6 2.4l-21.8 4.4a2 2 0 0 1-2.4-1.6L6.4 12a2 2 0 0 1 1.6-2.5Z', '#E8DDC2')
    + path('M9.6 16.6 32 12.1l1.4 7-22.3 4.5Z', K.petrol) + path('M8 9.5 30 5.2a2 2 0 0 1 2.3 1.6l.3 1.4-24.6 5-.3-1.4A2 2 0 0 1 8 9.5Z', '#D4C7A6')
    + circ(17, 18.4, 1.5, K.gold) + circ(21.4, 17.5, 1.5, K.paper) + circ(25.8, 16.6, 1.5, K.gold)
    + path('M35.4 29.6 40 33l-2.4 1.8-3.8-3.4Z', '#D4C7A6')
    + [[39.5, 36.5], [41.5, 39.6], [38.6, 41.6], [42.4, 43.2], [40.2, 45.2], [43.8, 46.4], [38.8, 47.4], [41.8, 49]].map(([x, y]) => circ(x, y, 1.15, K.paper, ` stroke="${K.line}" stroke-width="0.5"`)).join('')
    + [[34, 51.2], [38, 51.8], [42, 51], [46, 51.8], [50, 51.2]].map(([x, y]) => circ(x, y, 1, K.paper, ` stroke="${K.line}" stroke-width="0.5"`)).join('')
    + cane(54, 34, 52, {n: 1, w: 3.2}) + cane(16, 42, 52, {n: 1, w: 2.6}),
  despoblacion: () => ground(52)
    + cane(10, 24, 53, {n: 2, w: 3.4, gap: 4}) + cane(23, 20, 53, {n: 2, w: 3.4, gap: 4}) + cane(54, 22, 53, {n: 2, w: 3.4, gap: 4})
    + ell(38.5, 52.8, 7.2, 2.6, K.soilD) + path('M31 46.5h15v6.6H31Z', 'none', ` stroke="${K.warn}" stroke-width="1.4" stroke-dasharray="2.2 1.8"`)
    + line('M35.6 40.6 41.4 46.4M41.4 40.6 35.6 46.4', K.warn, 1.8),
  resiembra: () => ground(52) + cane(11, 16, 53, {n: 2, w: 3.6, gap: 4.2}) + cane(53, 16, 53, {n: 2, w: 3.6, gap: 4.2})
    + ell(32, 45, 10, 9, '#E5F4D2') + rect(30.9, 40, 2.2, 13, K.shoot, 1.1)
    + leaf(32, 42, 24.5, 34, 2, 1.8, K.shoot) + leaf(32, 41, 39.6, 33, -2, 1.8, '#8CC957') + leaf(32, 41, 32.6, 31.5, 0.4, 1.4, '#B6E08A')
    + rect(27, 55.2, 10, 2.6, K.stalk, 1.3) + rect(31.4, 55, 1.2, 3, K.stalkD) + line('M32 54.8v-2', K.shoot, 1.2),
  siembra: () => path('M4 28h56v27a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3Z', K.soil) + path('M4 28h14l6 12h16l6-12h14v3H48l-6 12H22l-6-12H4Z', K.soilL)
    + path('M18 28 24 40h16l6-12Z', K.soilD)
    + rect(14, 34, 36, 4.6, K.stalk, 2.3) + rect(24.2, 33.6, 1.4, 5.4, K.stalkD) + rect(38.6, 33.6, 1.4, 5.4, K.stalkD) + rect(14.5, 35, 35, 1.1, 'rgba(255,255,255,0.35)', 0.5)
    + ell(25, 32.8, 1.3, 1.6, K.shoot) + ell(39.3, 32.8, 1.3, 1.6, K.shoot)
    + leaf(25, 33, 21, 22, 1.4, 1.4, K.shoot) + leaf(25, 33, 29, 21, -1.4, 1.3, '#8CC957') + leaf(39.3, 33, 43.5, 23, -1.3, 1.2, K.shoot)
    + rect(16, 44, 34, 3.6, K.stalkL, 1.8) + rect(30, 43.6, 1.2, 4.4, K.stalkD) + line('M8 22l4-4M52 22l4-4', K.dust, 1.4) + circ(12, 17, 1.2, K.dust) + circ(56, 17, 1.2, K.dust),
  renovacion: () => ground(52)
    + stalk(10, 18, 53, 3.6, K.dry, K.dryD) + stalk(15, 22, 53, 3.6, K.dry, K.dryD)
    + leaf(12, 20, 2, 30, -1, 1.9, K.dry) + leaf(12, 21, 22, 31, 1, 1.9, K.dryD) + leaf(13, 24, 4, 38, -1, 1.6, '#C9AE6A')
    + line('M27 30c5-6 11-6 15 0', K.petrol, 2.4) + path('M43.6 27.2 44 33.6 38 31.6Z', K.petrol)
    + cane(50, 34, 53, {n: 2, w: 3, gap: 4, foliage: K.shoot, light: '#B3E084'}) + cane(37, 40, 53, {n: 1, w: 2.6, foliage: K.shoot, light: '#B3E084'}),
  semilleros: () => path('M4 30 18 22h28l14 8v26a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z', '#A87A4C')
    + [0, 1, 2, 3, 4, 5, 6].map(i => cane(9 + i * 7.6, 22 - (i % 2), 44, {n: 1, w: 2.6})).join('')
    + rect(4, 44, 56, 14, K.soil, 0) + path('M4 44h56v2.2H4Z', K.soilL)
    + rect(41, 36, 2.4, 21, '#7A5432', 0.6) + rect(33, 32, 18.4, 11, K.paper, 1.6, ` stroke="${K.goldD}" stroke-width="1"`)
    + rect(36, 39, 12, 2.2, K.stalk, 1.1) + rect(41.4, 38.8, 1, 2.6, K.stalkD) + leaf(42, 39, 39, 34, 0.8, 1, K.leaf) + leaf(42, 39, 45, 34.4, -0.8, 1, K.leafL),
  plagas: () => stalk(22, 4, 60, 10, K.stalk, K.stalkD)
    + ell(22.6, 31, 3, 3.6, K.soilD) + ell(22.6, 31, 1.8, 2.3, '#2A1A0E') + circ(18.4, 37, 0.8, K.dust) + circ(20.2, 38.8, 0.7, K.dust) + circ(17.6, 40, 0.6, K.dust)
    + [[29, 30, 3.4], [34.6, 32.6, 3.6], [40.4, 34, 3.7], [46.2, 33.2, 3.5], [51.2, 30.4, 3.3]].map(([x, y, r]) => circ(x, y, r, K.pest)).join('')
    + [[29, 30], [34.6, 32.6], [40.4, 34], [46.2, 33.2]].map(([x, y]) => circ(x, y - 1.6, 0.85, K.pestD)).join('')
    + circ(55.2, 27.4, 3.1, K.pestH) + circ(56.4, 26.6, 0.7, '#FFFFFF') + line('M56 24.6l2.2-3.4M54.2 24.2l.2-3.6', K.pestH, 0.9)
    + [[31, 33.6], [37, 36.2], [43, 37], [48.6, 36]].map(([x, y]) => line(`M${x} ${y}l-.6 2.2`, K.pestD, 0.9)).join(''),
  enfermedades: () => path('M6 58C14 38 32 16 58 6c-6 26-26 44-52 52Z', K.leaf) + path('M6 58C22 44 40 24 58 6', 'none', ` stroke="${K.leafL}" stroke-width="1.4"`)
    + [[22, 42, 4.4, 2.2], [32, 31, 4.8, 2.4], [40, 23, 3.8, 2], [27, 46, 3, 1.6], [44, 30, 3.2, 1.7], [16, 51, 3, 1.5]].map(([x, y, a, b]) => ell(x, y, a + 1.6, b + 1.4, K.halo) + ell(x, y, a, b, K.lesion) + ell(x - a * 0.2, y, a * 0.45, b * 0.45, '#5B2116')).join('')
    + circ(46, 44, 9, 'rgba(255,255,255,0.35)', ` stroke="${K.petrol}" stroke-width="2.6"`) + line('M52.6 50.6 59 57', K.petrol, 3.4),
  riego: () => path('M4 30h56v26a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z', K.soil)
    + [[4, 13.6, 18.8, 26.2], [26.2, 30.2, 33.8, 37.8], [45.2, 50.4, 60, 60]].map(([a, b, c, d]) => path(`M${a} 58L${b} 30H${c}L${d} 58Z`, K.soilL)).join('')
    + [[13.6, 18.8, 26.2, 30.2], [37.8, 33.8, 45.2, 50.4]].map(([a, b, c, d]) => path(`M${b} 30L${a} 58h${r1(d - a)}L${c} 30Z`, K.water)).join('')
    + line('M17 33.6 14.6 46M40.6 33.6 43 46', K.waterL, 1.2) + line('M24 31.6l-2.8 18M44.8 31.6l3 18', 'rgba(255,255,255,0.0)', 0.1)
    + [11, 32, 53].map(x => cane(x, 14, 31, {n: 1, w: 2.4})).join('')
    + rect(4, 55, 56, 5, K.petrol, 2) + drop(21, 51.4, 2.6, K.waterL) + drop(44.4, 51.4, 2.6, K.waterL) + rect(20.2, 54, 1.6, 2.2, K.petrolL) + rect(43.6, 54, 1.6, 2.2, K.petrolL),
  estres: () => path('M4 46h56v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z', K.dust)
    + line('M8 50l5 3 2 4M20 48l3 4-3 4M34 49l-3 3 3 3 2 2M46 48l4 4-2 5M54 50l3 3', K.crack, 1.2)
    + stalk(24, 22, 47, 3.8, K.dry, K.dryD) + stalk(30, 26, 47, 3.6, K.dry, K.dryD)
    + leaf(26, 24, 14, 38, -3, 1.9, '#C2A55E') + leaf(26, 24, 38, 40, 3, 1.9, '#A88E48') + leaf(27, 28, 18, 44, -2, 1.6, K.dry) + leaf(27, 26, 36, 22, -1, 1.5, '#9DB25A')
    + circ(50, 14, 6.5, K.sun) + line('M50 3.6v2.6M50 21.8v2.6M39.6 14h2.6M57.8 14h2.6M42.6 6.6l1.8 1.8M55.6 19.6l1.8 1.8M57.4 6.6l-1.8 1.8M44.4 19.6l-1.8 1.8', K.sun, 1.6)
    + drop(50, 35, 6, K.waterL) + line('M44 42 56 29', K.warn, 2.6),
  drenaje: () => path('M4 24h18l7 22h6l7-22h18v32a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z', K.soil)
    + path('M4 24h18l1 3H4ZM42 24h18v3H41Z', K.leaf) + path('M22 24 29 46h6l7-22h-3l-6 18h-4l-6-18Z', K.soilL)
    + path('M25.6 35h12.8L35 46h-6Z', K.water) + line('M27.4 38.6c1.4-1 2.8-1 4.2 0s2.8 1 4.2 0', K.waterL, 1.1) + line('M28.6 42.4c1-.7 2-.7 3 0s2 .7 3 0', K.waterL, 1)
    + cane(10, 10, 25, {n: 1, w: 2.4}) + cane(54, 10, 25, {n: 1, w: 2.4})
    + line('M44 50h10M50.6 46.6 54 50l-3.4 3.4', K.waterD, 2) + rect(4, 56, 56, 2, K.soilD),
  labores: () => ground(53)
    + path('M14 30h18l3 12H12Z', K.petrol) + rect(30, 18, 13, 16, K.glass, 2) + path('M29 17h16v3H29Z', K.petrol) + rect(30, 34, 15, 10, K.petrol, 1.4)
    + rect(17, 24, 2, 7, K.tire, 0.8) + rect(12, 38, 34, 5, K.goldD, 1.2)
    + wheel(37, 45, 9.2) + wheel(16, 48.2, 5.6)
    + rect(46, 41, 6, 2.2, K.tire, 0.8) + rect(51, 38, 11, 4, K.petrolL, 1)
    + [53, 57.4, 61].map(x => ell(x, 46.6, 1.6, 4.4, K.line, ` stroke="${K.tire}" stroke-width="0.8"`)).join('') + line('M52 42.6v1.6M56.4 42.6v1.6M60 42.6v1.6', K.tire, 1),
  cosecha: () => ground(54)
    + cane(6, 20, 55, {n: 1, w: 2.6})
    + path('M4 52 13 44l3 8Z', K.goldD) + line('M7 50.6l4-3.6M9.6 51.6l3-2.8', K.tire, 0.9)
    + path('M13 48 17 32h31v16Z', K.gold) + path('M17 32h31v3H16.3Z', K.goldD)
    + path('M18 32 21 15h14v17Z', K.glass) + path('M19 13h18v3H18.5Z', K.goldD) + rect(23, 18, 9, 1.2, 'rgba(255,255,255,0.6)', 0.6)
    + rect(36, 24, 11, 8, K.goldD, 1.4) + circ(41.5, 28, 2.4, K.gold)
    + path('M45 44 56 14l4 1.4-10.6 30Z', K.goldD) + path('M53 9h10v6h-3l-1.4 3h-3.4l-.8-3H53Z', K.goldD)
    + [[58.2, 21], [60.4, 25], [57.6, 27.6]].map(([x, y]) => rect(x, y, 3.2, 1.5, K.stalk, 0.7)).join('')
    + rect(13, 47, 36, 8.6, K.tire, 4.3) + [17.4, 24.6, 31.8, 39, 45].map(x => circ(x, 51.3, 2.5, K.tireL)).join(''),
  madurantes: () => [10, 19, 28, 37, 46, 55].map(x => cane(x, 50, 60, {n: 1, w: 2})).join('')
    + rect(6, 9, 52, 2, K.tire, 1) + rect(30.8, 10.6, 2.4, 5, K.tire)
    + path('M18 20a10 8 0 0 1 10-6h8a10 9 0 0 1 9 9v2a3 3 0 0 1-3 3H22a6 6 0 0 1-4-8Z', K.petrol) + path('M36 15h2a7 7 0 0 1 6.6 8H36Z', K.glass)
    + path('M18 21 4 18v3l13 3Z', K.petrol) + rect(2, 15.4, 3, 7, K.gold, 1)
    + line('M26 28v4M38 28v4M20 32.4h24', K.tire, 1.6) + rect(12, 34, 40, 1.8, K.goldD, 0.9)
    + [14, 22, 30, 38, 46, 50].flatMap(x => [[x, 39], [x - 2, 43.4], [x + 1.6, 46.6]]).map(([x, y]) => circ(x, y, 0.95, K.waterL)).join(''),
  caminos: () => path('M4 26h56v30a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z', K.leafD)
    + path('M27.6 26h8.8L52 58H12Z', K.dust) + path('M31 26h2l3 32h-8Z', '#C69E62') + line('M32 30v3M32 37v4M32 45v5', K.paper, 1.4)
    + [[8, 18], [15, 20], [21, 22], [42, 22], [48, 20], [55, 18]].map(([x, t]) => cane(x, t, 40, {n: 1, w: 2.4})).join('')
    + [[6, 34], [13, 36], [50, 36], [57, 34]].map(([x, t]) => cane(x, t, 58, {n: 1, w: 2.6})).join(''),
  atencion: () => person(19, 26, K.shirt, {cap: K.petrol}) + person(46, 28, K.shirt2, {hat: K.hat})
    + rect(9, 46, 9, 12, K.paper, 1.2, ` stroke="${K.line}" stroke-width="0.8"`) + rect(11, 49, 5, 1, K.line) + rect(11, 52, 5, 1, K.line)
    + path('M24 4h17a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-9l-4.4 4.4V18H24a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4Z', K.petrolS, ` stroke="${K.petrol}" stroke-width="1.2"`)
    + circ(27, 11, 1.4, K.petrol) + circ(32.5, 11, 1.4, K.petrol) + circ(38, 11, 1.4, K.petrol),
  seguimiento: () => rect(10, 8, 38, 50, '#9C6B3E', 4) + rect(14, 13, 30, 41, K.paper, 2) + rect(20, 5, 18, 7, K.line, 2) + rect(23, 7, 12, 3, K.paperL, 1.2)
    + [[20, 'ok'], [29, 'ok'], [38, '']].map(([y, ok]) => rect(17.5, y, 5.4, 5.4, ok ? '#E3F1E8' : K.paper, 1, ` stroke="${ok ? K.ok : K.line}" stroke-width="1.1"`) + (ok ? line(`M18.6 ${y + 2.8}l1.6 1.6 2.6-3.2`, K.ok, 1.3) : '') + rect(25.5, y + 1.6, 14, 1.4, K.line, 0.7) + rect(25.5, y + 4, 9, 1.2, K.paperL, 0.6)).join('')
    + circ(46, 46, 10, K.ok) + line('M41 46.2l3.4 3.4 6.6-7.2', '#FFFFFF', 2.6),
  otros: () => path('M10 20 30 8h20a4 4 0 0 1 4 4v20L34 52a4 4 0 0 1-5.6 0L10 33.6a4 4 0 0 1 0-5.6Z', K.petrolS, ` stroke="${K.petrol}" stroke-width="1.6"`)
    + circ(45, 17, 3, K.paper, ` stroke="${K.petrol}" stroke-width="1.6"`) + circ(24, 32, 2.2, K.petrol) + circ(31, 28, 2.2, K.petrolL) + circ(38, 32, 2.2, K.petrol)
    + leaf(30, 44, 22, 56, 2, 1.8, K.leaf) + leaf(30, 44, 40, 54, -2, 1.8, K.leafL),
  /* Trámites */
  solicitud: () => rect(8, 6, 34, 46, K.paper, 3, ` stroke="${K.line}" stroke-width="1.2"`) + rect(13, 13, 22, 2, K.petrol, 1) + [20, 25, 30].map(y => rect(13, y, 20, 1.4, K.line, 0.7)).join('')
    + rect(13, 36, 10, 6, K.petrolS, 1) + path('M34 28 54 24a2 2 0 0 1 2.3 1.6l3.4 19.6a2 2 0 0 1-1.7 2.3L38 51a2 2 0 0 1-2.3-1.7l-3.3-19A2 2 0 0 1 34 28Z', '#E8DDC2')
    + path('M35.6 34.6 56.6 31l1 5.8-21 3.6Z', K.petrol) + circ(46.4, 44, 2, K.gold) + rect(42, 54, 20, 6, K.gold, 3) + path('M50.6 55.4h2.8v3.2h-2.8z', K.paper),
  recomendacion: () => path('M10 6h40a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H28l-9 9v-9h-9a5 5 0 0 1-5-5V11a5 5 0 0 1 5-5Z', K.petrolS, ` stroke="${K.petrol}" stroke-width="1.6"`)
    + leaf(16, 34, 36, 12, 3, 4, K.leaf) + line('M17 33c5-6 11-12 18-20', K.leafD, 1.2)
    + circ(44, 28, 7.6, K.ok) + line('M40.2 28.2l2.6 2.6 5-5.4', '#FFFFFF', 2.2) + person(50, 50, K.shirt, {cap: K.petrol}),
  compromiso: () => path('M2 30h14l6 4v10l-6 4H2Z', K.shirt) + path('M62 30H48l-6 4v10l6 4h14Z', K.shirt2)
    + path('M16 34c4-3 8-4 12-3l8 2c4 1 6 2 7 4s1 4-1 5l-6 3c-3 1.4-6 1.6-9 .6l-6-2c-2-.6-4-1.6-5-2.6Z', K.skin)
    + line('M26 36.4c3 .6 6 .6 9 0M25.4 40.2c3 .8 6.4.8 9.6-.2M27 43.6c2.4.6 5 .6 7.4 0', K.skinD, 1.1)
    + path('M40 33c2-1 4-1 6 0l2 2-4 1Z', K.skinD)
    + rect(40, 50, 20, 11, K.paper, 2, ` stroke="${K.line}" stroke-width="1"`) + rect(43, 53.4, 12, 1.4, K.line, 0.7) + line('M43 57.6c2-2 4 1 6-1s3 0 5-.6', K.petrol, 1.1)
    + circ(14, 14, 7, K.ok) + line('M10.6 14.2l2.4 2.4 4.4-4.8', '#FFFFFF', 2),
  reserva: () => rect(4, 50, 56, 4, '#7A5432', 1) + rect(6, 54, 3, 6, '#7A5432') + rect(55, 54, 3, 6, '#7A5432')
    + [[8, 34], [22, 34], [36, 34], [15, 20]].map(([x, y]) => path(`M${x} ${y + 2}a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2l1 12a2 2 0 0 1-2 2H${x + 1}a2 2 0 0 1-2-2Z`, '#E8DDC2') + rect(x + 1, y + 7, 15, 3, K.petrol)).join('')
    + path('M44 10h14v26l-7-5-7 5Z', K.gold) + circ(51, 18, 3, K.paper),
  entrega: () => ground(54, '#9C9184', '#B9B0A4') + rect(4, 22, 34, 20, K.petrolS, 2, ` stroke="${K.petrol}" stroke-width="1.4"`)
    + [[7, 30], [17, 30], [27, 30], [12, 23]].map(([x, y]) => rect(x, y, 9, 9, '#E8DDC2', 2) + rect(x, y + 3, 9, 2, K.petrol)).join('')
    + path('M38 28h12l8 9v10H38Z', K.petrol) + path('M41 31h8l5 6H41Z', K.glass) + rect(4, 42, 54, 5, K.petrol, 1.4)
    + wheel(14, 48, 5.4) + wheel(48, 48, 5.4) + line('M8 15h16M18 10l6 5-6 5', K.ok, 2.4),
  /* Hallazgo de campo (genérico): punto observado en el cañaveral. */
  hallazgo: () => ground(54) + cane(12, 18, 55, {n: 2, w: 3.4, gap: 4.4}) + cane(52, 20, 55, {n: 2, w: 3.4, gap: 4.4})
    + ell(32, 54, 8, 2.2, 'rgba(0,0,0,0.18)') + path('M32 54s-13-12.4-13-23a13 13 0 0 1 26 0c0 10.6-13 23-13 23Z', K.gold) + circ(32, 31, 8.4, K.paper)
    + rect(30.6, 25, 2.8, 8, K.petrol, 1.4) + circ(32, 36.2, 1.7, K.petrol),
  /* Visita de campo: técnico recorriendo el cañaveral con su ficha y la fecha agendada. */
  visita: () => ground(54) + cane(46, 16, 55, {n: 2, w: 3.4, gap: 4.4}) + cane(58, 24, 55, {n: 1, w: 3})
    + person(22, 30, K.shirt, {cap: K.petrol}) + rect(10, 52, 24, 4, K.shirt, 1)
    + rect(27, 37, 10, 13, '#9C6B3E', 1.4) + rect(28.4, 39, 7.2, 9.6, K.paper, 0.8) + line('M29.6 42h4.8M29.6 44.6h4.8M29.6 47h3', K.line, 0.9)
    + rect(4, 4, 20, 18, K.paper, 2.4, ` stroke="${K.petrol}" stroke-width="1.4"`) + rect(4, 4, 20, 5.4, K.petrol, 2.4) + rect(4, 7, 20, 2.4, K.petrol)
    + line('M9 2.6v3.6M19 2.6v3.6', K.petrol, 1.6) + circ(10, 13.6, 1.3, K.line) + circ(14, 13.6, 1.3, K.line) + circ(18, 13.6, 1.3, K.gold) + circ(10, 17.6, 1.3, K.line) + circ(14, 17.6, 1.3, K.line),
  /* Evidencia de campo (cámara en campo) */
  evidencia: () => ground(54) + cane(52, 20, 55, {n: 1, w: 3}) + rect(6, 18, 38, 28, K.petrol, 5) + path('M16 18l3-5h12l3 5Z', K.petrol)
    + circ(25, 32, 10, K.tire) + circ(25, 32, 7, '#4E8A9C') + circ(22.6, 29.4, 2.2, 'rgba(255,255,255,0.7)') + rect(36, 22, 5, 3, K.gold, 1),
};

/* ---------- Variante compacta (24×24, trazo currentColor) ---------- */
const T = 'fill="currentColor" stroke="none" opacity="0.28"', F = 'fill="currentColor" stroke="none"';
const CMP = {
  desarrollo: `<path d="M9 21V6"/><path d="M7.4 10h3.2M7.4 14h3.2M7.4 18h3.2"/><path d="M9 6c-1.6-.4-3.4-1.8-4-4 2.4.2 3.8 1.6 4 4z" ${T}/><path d="M9 6c-1.6-.4-3.4-1.8-4-4 2.4.2 3.8 1.6 4 4zM9 7c1.4-1.4 3.4-2 5.4-1.6-1 1.6-3 2.2-5.4 1.6z"/><path d="M18 21V8M15.4 10.6 18 8l2.6 2.6"/><path d="M3 21h18"/>`,
  malezas: `<path d="M3 21h18"/><path d="M6 21V8M4.6 11.5h2.8M4.6 15.5h2.8"/><path d="M6 8c-1.6-1-2.4-2.6-2.4-4.6C5 4.2 6 5.8 6 8z"/><path d="M15.5 21l-.4-9M15.5 21l-3.2-7.6M15.5 21l3-7.8"/><path d="M15.1 12l-3-3.2M15.1 12l-.4-4.4M15.1 12l2.6-3.6M15.1 12l3.8-1.4"/><ellipse cx="12" cy="8.6" rx="1.3" ry=".9" ${F}/><ellipse cx="14.7" cy="7.4" rx="1.3" ry=".9" ${F}/><ellipse cx="17.8" cy="8.2" rx="1.3" ry=".9" ${F}/><ellipse cx="19.2" cy="10.6" rx="1.3" ry=".9" ${F}/>`,
  fertilizacion: `<path d="M4.2 4.6 12.8 3a1 1 0 0 1 1.2.8l1.7 8.6a1 1 0 0 1-.8 1.2L6.3 15.2a1 1 0 0 1-1.2-.8L3.4 5.8a1 1 0 0 1 .8-1.2z" ${T}/><path d="M4.2 4.6 12.8 3a1 1 0 0 1 1.2.8l1.7 8.6a1 1 0 0 1-.8 1.2L6.3 15.2a1 1 0 0 1-1.2-.8L3.4 5.8a1 1 0 0 1 .8-1.2z"/><path d="M4.4 8.6 14.2 6.8"/><circle cx="17.4" cy="15" r="1" ${F}/><circle cx="19" cy="17.6" r="1" ${F}/><circle cx="16.6" cy="18.8" r="1" ${F}/><circle cx="20.4" cy="20.4" r=".9" ${F}/><path d="M3 21h11"/>`,
  despoblacion: `<path d="M2.5 21h19"/><path d="M4 21v-9M6.4 21v-7M18 21v-8M20.4 21v-10"/><path d="M4 12c-1-1-1.4-2.4-1.2-3.6M20.4 11c1-1 1.4-2.4 1.2-3.6"/><rect x="9" y="14" width="6" height="7" rx="1" stroke-dasharray="1.6 1.4"/><path d="M10.6 15.6l2.8 2.8M13.4 15.6l-2.8 2.8"/>`,
  resiembra: `<path d="M2.5 21h19"/><path d="M4 21V8M6.4 21v-9M17.6 21v-9M20 21V8"/><path d="M12 21v-6"/><path d="M12 16c-2.4 0-3.8-1.4-4.2-3.6 2.4 0 3.8 1.4 4.2 3.6z" ${T}/><path d="M12 16c-2.4 0-3.8-1.4-4.2-3.6 2.4 0 3.8 1.4 4.2 3.6zM12 15.4c.3-2.4 1.8-3.6 4-3.6-.3 2.2-1.8 3.4-4 3.6z"/>`,
  siembra: `<path d="M2.5 10h4l3 6h5l3-6h4"/><path d="M2.5 21h19"/><rect x="5.4" y="12.6" width="13.2" height="2.6" rx="1.3" ${T}/><rect x="5.4" y="12.6" width="13.2" height="2.6" rx="1.3"/><path d="M9.6 12.6v2.6M14.4 12.6v2.6"/><path d="M9.6 12.4c-.2-2 .6-3.6 2-4.6M14.4 12.4c.4-1.6 1.4-2.6 2.8-3"/>`,
  renovacion: `<path d="M2.5 21h19"/><path d="M5 21V9M7.6 21v-8"/><path d="M5 9c-1.4.4-2.4 1.6-2.6 3.2M6 10c1.6.2 2.8 1.2 3.2 2.8" stroke-dasharray="1.4 1.2"/><path d="M10.4 9.6c1.6-1.6 3.6-1.6 5 0M15.6 7.4v2.4h-2.4"/><path d="M18 21v-6"/><path d="M18 16c-1.8 0-3-1.2-3.2-2.8 1.8 0 3 1.2 3.2 2.8zM18 15.4c.2-1.8 1.4-2.8 3-2.8-.2 1.6-1.4 2.6-3 2.8z" ${T}/><path d="M18 16c-1.8 0-3-1.2-3.2-2.8 1.8 0 3 1.2 3.2 2.8zM18 15.4c.2-1.8 1.4-2.8 3-2.8-.2 1.6-1.4 2.6-3 2.8z"/>`,
  semilleros: `<path d="M2.5 13 7 9h10l4.5 4v8h-19z" ${T}/><path d="M2.5 13 7 9h10l4.5 4v8h-19z"/><path d="M6 13v-3M9 12.4V8.6M12 12.4V8.2M15 12.4V8.6M18 13v-3"/><path d="M15.6 21v-6"/><rect x="12" y="13.6" width="7.4" height="4.4" rx=".8" fill="#FFFFFF"/><path d="M14 16h3.4"/>`,
  plagas: `<rect x="3" y="2.5" width="5" height="19" rx="2.5" ${T}/><rect x="3" y="2.5" width="5" height="19" rx="2.5"/><path d="M3 8h5M3 14h5"/><ellipse cx="5.6" cy="11" rx="1" ry="1.3" ${F}/><circle cx="10.4" cy="11.6" r="1.8"/><circle cx="13.8" cy="12.6" r="1.9"/><circle cx="17.2" cy="12.2" r="1.8"/><circle cx="20.2" cy="10.4" r="1.7" ${F}/><path d="M20.6 8.6l.8-1.8M19.4 8.6l-.2-1.8"/>`,
  enfermedades: `<path d="M3 21C6 13 12 6 21 3c-2 9-9 15-18 18z" ${T}/><path d="M3 21C6 13 12 6 21 3c-2 9-9 15-18 18z"/><circle cx="9" cy="14.6" r="1.6" ${F}/><circle cx="13" cy="10.6" r="1.9" ${F}/><circle cx="16.4" cy="7.6" r="1.2" ${F}/><circle cx="13" cy="10.6" r="3.2" stroke-dasharray="1.2 1.2"/>`,
  riego: `<path d="M2.5 9h19"/><path d="M5.5 9 3 21M10 9l-1 12M14 9l1 12M18.5 9l2.5 12"/><path d="M5.5 9 3 21h6l1-12z" ${T}/><path d="M14 9l1 12h6L18.5 9z" ${T}/><path d="M12 2.6c1 1.4 1.6 2.4 1.6 3.2a1.6 1.6 0 0 1-3.2 0c0-.8.6-1.8 1.6-3.2z" ${F}/>`,
  estres: `<path d="M2.5 21h19"/><path d="M5 21l1.4-1.8M10 21l-1-1.6 1.4-1M15.6 21l1-1.6M19.4 21l-1.4-1.4"/><path d="M8 18V9"/><path d="M8 9c-2 .4-3.6 2-4 4.4M8 10c2 .4 3.4 2 3.6 4.6"/><circle cx="17.4" cy="6.4" r="2.6" ${T}/><circle cx="17.4" cy="6.4" r="2.6"/><path d="M17.4 1.8v.8M22 6.4h-.8M20.6 3.2l-.6.6M14.2 3.2l.6.6"/><path d="M15.2 12.6 20 16.4M20 12.6l-4.8 3.8"/>`,
  drenaje: `<path d="M2 7h4l3 10h6l3-10h4"/><path d="M8 13h8l-1 4H9z" ${T}/><path d="M8.6 14.6c1-.7 2-.7 3 0s2 .7 3 0"/><path d="M4 21h13M14.6 18.8 17 21l-2.4 2.2"/>`,
  labores: `<path d="M3 16v-5h6l1.4 4H17v1.6"/><path d="M5.2 11V6.4h3.4L10 11"/><circle cx="7" cy="17" r="3.2" ${T}/><circle cx="7" cy="17" r="3.2"/><circle cx="15" cy="18.2" r="2"/><path d="M17 16.6h2.4M19.4 15v5M21.4 15v5"/>`,
  cosecha: `<path d="M3 16.4 5 11h5.6V7.6h5.2l.6 3.4H18v5.4z" ${T}/><path d="M3 16.4 5 11h5.6V7.6h5.2l.6 3.4H18v5.4z"/><path d="M18 11.6l3-6.4 1.4.8-2.8 6.2"/><rect x="4" y="16.4" width="14" height="4" rx="2"/><circle cx="7" cy="18.4" r=".8" ${F}/><circle cx="11" cy="18.4" r=".8" ${F}/><circle cx="15" cy="18.4" r=".8" ${F}/><path d="M2 21V14M2 14c-.6-.8-.8-1.8-.6-2.8"/>`,
  madurantes: `<path d="M3 4h18M12 4v2.4"/><path d="M7.6 9.6A3.6 3.2 0 0 1 11.2 7h3.2a3.6 3.6 0 0 1 3.6 3.6v.8a1.2 1.2 0 0 1-1.2 1.2H9a2.4 2.4 0 0 1-1.4-3z" ${T}/><path d="M7.6 9.6A3.6 3.2 0 0 1 11.2 7h3.2a3.6 3.6 0 0 1 3.6 3.6v.8a1.2 1.2 0 0 1-1.2 1.2H9a2.4 2.4 0 0 1-1.4-3z"/><path d="M7.6 9.8 2.6 8.6"/><path d="M5.4 14h13.2"/><circle cx="7" cy="17" r=".8" ${F}/><circle cx="11" cy="18.6" r=".8" ${F}/><circle cx="15" cy="17" r=".8" ${F}/><circle cx="9" cy="21" r=".8" ${F}/><circle cx="13.4" cy="21.2" r=".8" ${F}/><circle cx="17.4" cy="20.4" r=".8" ${F}/>`,
  caminos: `<path d="M10.4 9h3.2l5 12H5.4z" ${T}/><path d="M10.4 9 5.4 21M13.6 9l5 12"/><path d="M12 11v1.4M12 15v1.8M12 19.4v1.6"/><path d="M2.5 9h19"/><path d="M3.4 9V4.6M5.8 9V3.6M18.2 9V3.6M20.6 9V4.6"/>`,
  atencion: `<circle cx="7.4" cy="9" r="2.6"/><path d="M2.6 19.6c.4-3.2 2.2-5 4.8-5s4.4 1.8 4.8 5"/><path d="M6 6.6a3 3 0 0 1 4.6-.2"/><circle cx="16.6" cy="10.6" r="2.4"/><path d="M12.6 19.6c.4-2.6 1.8-4 4-4s3.6 1.4 4 4"/><path d="M13.4 8.2h6.4"/><path d="M12 2.6h7a1.4 1.4 0 0 1 1.4 1.4v1.2A1.4 1.4 0 0 1 19 6.6h-3.2L14 8V6.6h-2A1.4 1.4 0 0 1 10.6 5.2V4A1.4 1.4 0 0 1 12 2.6z" ${T}/>`,
  seguimiento: `<rect x="4.6" y="4" width="12.4" height="16.6" rx="1.6"/><path d="M8.4 4V2.6h4.8V4"/><path d="M7.6 9.4l1.2 1.2 2-2.2M12.4 9.6h2.4M7.6 14h7.2M7.6 17h4.4"/><circle cx="18" cy="17.6" r="3.6" ${F}/><path d="M16.4 17.6l1.2 1.2 2-2.2" stroke="#FFFFFF"/>`,
  otros: `<path d="M3.6 11.4 10.4 4.6a1.4 1.4 0 0 1 1-.4h7.2a1.4 1.4 0 0 1 1.4 1.4v7.2a1.4 1.4 0 0 1-.4 1l-6.8 6.8a1.4 1.4 0 0 1-2 0l-7.2-7.2a1.4 1.4 0 0 1 0-2z" ${T}/><path d="M3.6 11.4 10.4 4.6a1.4 1.4 0 0 1 1-.4h7.2a1.4 1.4 0 0 1 1.4 1.4v7.2a1.4 1.4 0 0 1-.4 1l-6.8 6.8a1.4 1.4 0 0 1-2 0l-7.2-7.2a1.4 1.4 0 0 1 0-2z"/><circle cx="16" cy="8" r="1.4"/><circle cx="9" cy="12.6" r=".9" ${F}/><circle cx="12" cy="12.6" r=".9" ${F}/><circle cx="15" cy="12.6" r=".9" ${F}/>`,
  solicitud: `<rect x="3.6" y="2.6" width="11.4" height="17" rx="1.4"/><path d="M6.4 6.4h5.8M6.4 9.4h5M6.4 12.4h3.4"/><path d="M12.8 12.6 19.4 11.4a.8.8 0 0 1 .9.6l1.2 6.6a.8.8 0 0 1-.6.9l-6.6 1.2a.8.8 0 0 1-.9-.6l-1.2-6.6a.8.8 0 0 1 .6-.9z" ${T}/><path d="M12.8 12.6 19.4 11.4a.8.8 0 0 1 .9.6l1.2 6.6a.8.8 0 0 1-.6.9l-6.6 1.2a.8.8 0 0 1-.9-.6l-1.2-6.6a.8.8 0 0 1 .6-.9zM13.2 15.2l7.4-1.3"/>`,
  recomendacion: `<path d="M4 3.4h16a1.6 1.6 0 0 1 1.6 1.6v9.8a1.6 1.6 0 0 1-1.6 1.6h-8.4L7.4 20.4v-4H4a1.6 1.6 0 0 1-1.6-1.6V5A1.6 1.6 0 0 1 4 3.4z"/><path d="M6 13.6c.4-4 3-6.6 7-7.4-.4 4-3 6.6-7 7.4z" ${T}/><path d="M6 13.6c.4-4 3-6.6 7-7.4-.4 4-3 6.6-7 7.4zM6.6 13l4-4"/><path d="m14.4 10.4 1.6 1.6 3.2-3.4"/>`,
  compromiso: `<path d="M2 12.4 6.6 8l3.4 1.6"/><path d="M22 12 17.4 7.6l-4.2 1.6-3.4 2.6"/><path d="M6.6 14.6l3.4-3c1.4-1.2 3-1.6 4.6-1.2l3.4 1.4c.8.4.6 1.6-.4 1.6h-3l2.2 1.6c.8.6 0 1.8-.8 1.4l-1.6-.8.8 1.2c.6.8-.4 1.8-1.2 1.2l-1.2-1.2.4 1c.2.8-.8 1.2-1.2.6L7 15.4" ${T}/><path d="M6.6 14.6l3.4-3c1.4-1.2 3-1.6 4.6-1.2l3.4 1.4c.8.4.6 1.6-.4 1.6h-3l2.2 1.6c.8.6 0 1.8-.8 1.4l-1.6-.8.8 1.2c.6.8-.4 1.8-1.2 1.2l-1.2-1.2.4 1c.2.8-.8 1.2-1.2.6L7 15.4"/>`,
  reserva: `<path d="M2.5 19.4h19M4 19.4V22M20 19.4V22"/><rect x="3.4" y="12.6" width="6" height="6.8" rx="1" ${T}/><rect x="3.4" y="12.6" width="6" height="6.8" rx="1"/><rect x="10.2" y="12.6" width="6" height="6.8" rx="1"/><rect x="6.8" y="6" width="6" height="6.6" rx="1"/><path d="M16.4 2.6h4.6v8.8l-2.3-1.6-2.3 1.6z" ${F}/>`,
  entrega: `<rect x="2.4" y="7" width="11.6" height="9" rx="1" ${T}/><rect x="2.4" y="7" width="11.6" height="9" rx="1"/><path d="M14 10h4l3.4 3.6V16H14z"/><circle cx="6.4" cy="17.6" r="1.9"/><circle cx="17.6" cy="17.6" r="1.9"/><path d="M5 11.4h6M8.6 9l2.4 2.4-2.4 2.4"/>`,
  hallazgo: `<path d="M12 21s-6.4-6-6.4-11.2a6.4 6.4 0 0 1 12.8 0C18.4 15 12 21 12 21z" ${T}/><path d="M12 21s-6.4-6-6.4-11.2a6.4 6.4 0 0 1 12.8 0C18.4 15 12 21 12 21z"/><path d="M12 6.6v4.2"/><circle cx="12" cy="13.4" r=".9" ${F}/><path d="M2.5 21h4M17.5 21h4"/>`,
  visita: `<rect x="2.6" y="3.6" width="9" height="8" rx="1.2" ${T}/><rect x="2.6" y="3.6" width="9" height="8" rx="1.2"/><path d="M2.6 6.4h9M5.2 2.4v2.4M9 2.4v2.4"/><circle cx="15" cy="6.6" r="2.2"/><path d="M11 20.6c.4-3.6 1.8-5.6 4-5.6s3.6 2 4 5.6"/><rect x="16.6" y="12.6" width="4" height="5.4" rx=".6" ${F}/><path d="M2.5 21h19M5 21v-6M7.4 21v-4"/>`,
  evidencia: `<path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6" ${T}/><circle cx="12" cy="13" r="3.6"/><path d="M12 11.4c-.8-.8-1-1.8-.6-2.8 1 .4 1.4 1.4.6 2.8z" ${F}/>`,
};

/** Nombres con iconografía agronómica propia. */
export const AGRO_ICON_NAMES = Object.keys(CMP);
const ILL_CACHE = new Map();
export const illustratedMarkup = name => { if (!ILL[name]) return null; if (!ILL_CACHE.has(name)) ILL_CACHE.set(name, ILL[name]()); return ILL_CACHE.get(name); };
export const compactMarkup = name => CMP[name] || null;
/** SVG ilustrado (64×64) listo para insertar. */
export function agroIllustration(name, {cls = '', title = ''} = {}) {
  const body = illustratedMarkup(name) || illustratedMarkup('otros');
  return `<svg class="vc-agroill ${cls}" viewBox="0 0 64 64" ${title ? `role="img" aria-label="${title.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"'} focusable="false">${body}</svg>`;
}
