/* Sector dibujado de un tramo: medir, revisar que no se salga del lote ni pise a otro, y leer uno de un archivo. Motor puro.
   Es una referencia para el mapa: la superficie del tramo es la que se escribió, no la que mide el dibujo. */
const R = 6371008.8, rad = Math.PI / 180;
/** Hectáreas de un anillo [[lon, lat]…]. */
export function ringArea(ring) { let s = 0; for (let i = 0; i < ring.length; i++) { const [a, b] = ring[i], [c, d] = ring[(i + 1) % ring.length]; s += (c - a) * rad * (2 + Math.sin(b * rad) + Math.sin(d * rad)); } return Math.abs(s * R * R / 2) / 1e4; }
const inRing = (p, ring) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if (b > p[1] !== d > p[1] && p[0] < (c - a) * (p[1] - b) / (d - b) + a) on = !on; } return on; };
const polygons = g => g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
const within = (p, g) => polygons(g).some(poly => inRing(p, poly[0]) && !poly.slice(1).some(h => inRing(p, h)));
/** Qué parte de un sector queda fuera del lote y qué parte pisa a otros sectores: 0 a 1. Se mide sobre una malla de puntos. */
export function check(ring, lot, others = []) {
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]), [a, b, c, d] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], n = 48; let all = 0, out = 0, over = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const p = [a + (c - a) * (i + .5) / n, b + (d - b) * (j + .5) / n]; if (!inRing(p, ring)) continue; all++; if (lot && !within(p, lot)) out++; if (others.some(o => inRing(p, o))) over++; }
  return all ? {out: out / all, over: over / all} : {out: 0, over: 0};
}
const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
/** ¿Se cruzan sus propios lados? Un sector así no encierra una superficie clara. */
export function tangled(ring) { const n = ring.length; for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const a = ring[i], b = ring[i + 1], c = ring[j], d = ring[(j + 1) % n]; if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true; } return false; }
const MOST = 80, ok = p => Array.isArray(p) && p.length >= 2 && p.every((v, i) => i > 1 || Number.isFinite(v)) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
/** Cierra, limpia y aligera un anillo: sin el punto repetido del final y con no más de ochenta vértices. */
export function clean(ring) { let l = (ring || []).filter(ok).map(p => [p[0], p[1]]); if (l.length > 1 && l[0][0] === l.at(-1)[0] && l[0][1] === l.at(-1)[1]) l = l.slice(0, -1); if (l.length > MOST) { const s = l.length / MOST; l = Array.from({length: MOST}, (_, i) => l[Math.floor(i * s)]); } return l.length >= 3 ? l : null; }
/** El primer polígono de un archivo GeoJSON o KML. Nulo si no trae ninguno que se entienda. */
export function readSector(text) {
  if (/<kml|<coordinates/i.test(text)) { const poly = /<Polygon[\s>][\s\S]*?<\/Polygon>/i.exec(text)?.[0], from = poly ? /<outerBoundaryIs>[\s\S]*?<\/outerBoundaryIs>/i.exec(poly)?.[0] || poly : /<(Point|LineString)[\s>]/i.test(text) ? '' : text, m = /<coordinates>([\s\S]*?)<\/coordinates>/i.exec(from); return m ? clean(m[1].trim().split(/\s+/).map(p => p.split(',').slice(0, 2).map(Number))) : null; }
  try { const find = x => !x || typeof x !== 'object' ? null : x.type === 'Polygon' ? x.coordinates?.[0] : x.type === 'MultiPolygon' ? x.coordinates?.[0]?.[0] : x.type === 'Feature' ? find(x.geometry) : x.type === 'FeatureCollection' ? (x.features || []).map(find).find(Boolean) : null; return clean(find(JSON.parse(text))); } catch { return null; }
}
export const TONES = {incendio: ['#E8741E', 'Incendio'], corte: ['#2E9E63', 'Cosechado'], resto: ['#B9C7CF', 'Pendiente']};
/** Las formas de un lote con sus sectores: el lote debajo, los tramos dibujados encima. @param shape {row, feature} del lote · @param only un solo tramo */
export function layers(shape, only = '') {
  const cuts = (shape.row.cuts?.corte || []).filter(c => c.geo && (!only || c.id === only)); if (!cuts.length) return null; const over = shape.row.manual?.value === 'final', of = c => c.reason === 'incendio' ? 'incendio' : 'corte', kinds = [...new Set([...cuts.map(of), ...(over ? [] : ['resto'])])];
  return {shapes: [{...shape, color: TONES[over ? 'corte' : 'resto'][0]}, ...cuts.map(c => ({row: {lot: {lot: ''}}, feature: {type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [[...c.geo, c.geo[0]]]}}, color: TONES[of(c)][0], sector: true}))], legend: kinds.map(k => TONES[k])};
}
