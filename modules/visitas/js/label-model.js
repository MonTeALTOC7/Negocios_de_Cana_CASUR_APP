/* Modelo puro de la foto etiquetada (sin DOM ni canvas): identidad, integridad GPS y geometría del pie.
   - Identidad: «Pansaco · Suerte 01» y «Cód. finca: 993» (nunca «Código de suerte 99301»).
   - GPS: solo un punto VERIFICABLE se dibuja como punto de captura. Un centroide o una ubicación aproximada
     jamás se presentan como punto de toma; el minimapa muestra entonces solo la suerte resaltada.
   - Pie: alto calculado con el contenido; el mapa ocupa el 36 % del ancho (27 % en fotos horizontales, que son más
     anchas) y su alto se ajusta al bloque de texto para no dejar bloques vacíos. */

/** Estilos anteriores a las plantillas: se conservan sus nombres (y la elección ya guardada en cada teléfono). */
export const LABEL_VARIANTS = [{id: 'compacta', label: 'Compacta'}, {id: 'tecnica', label: 'Técnica'}, {id: 'sinmapa', label: 'Sin mapa'}];
export const DEFAULT_VARIANT = 'compacta';
export const variantOf = v => LABEL_VARIANTS.some(x => x.id === v) ? v : DEFAULT_VARIANT;

const lotOf = (record, lotKey) => record?.identity?.lot ?? (lotKey ? String(lotKey).split('|')[1] : null);
/** Identidad documental de la evidencia. */
export function labelIdentity({producer = null, record = null, lotKey = null} = {}) {
  const farmName = record?.farm?.name || producer?.name || '', farmCode = record?.identity?.farmCode || producer?.code || '';
  const lot = lotOf(record, lotKey);
  if (!farmName && !farmCode) return {title: 'Evidencia sin productor identificado', code: '', producer: '', identified: false};
  const title = `${farmName || 'Finca ' + farmCode} · ${lot ? 'Suerte ' + lot : 'Finca completa'}`;
  const prod = producer?.name && farmName && norm(producer.name) !== norm(farmName) ? producer.name : '';
  return {title, code: farmCode ? `Cód. finca: ${farmCode}` : '', producer: prod, identified: true};
}
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/* ---------- Integridad GPS ---------- */
const rings = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
function inRing([x, y], ring) {
  let ok = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-12) + xi) ok = !ok;
  }
  return ok;
}
export const pointInGeometry = (g, pt) => rings(g).some(([outer, ...holes]) => inRing(pt, outer) && !holes.some(h => inRing(pt, h)));
const verifiable = loc => !!loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lon) && loc.source && loc.source !== 'none' && !loc.approximate && !loc.centroid;

/** Caso GPS de la foto frente a la suerte asociada:
    exacta (punto verificable dentro de la suerte) · fuera (verificable pero fuera de la suerte) ·
    sin-geometria (verificable, sin polígono para contrastar) · aproximada · ninguna.
    `point` solo existe cuando la ubicación es verificable: nunca un centroide ni una aproximación. */
export function gpsCase(loc, focusFeatures = []) {
  if (verifiable(loc)) {
    const pt = [loc.lon, loc.lat], geoms = focusFeatures.map(f => f?.geometry).filter(Boolean);
    const point = {lat: loc.lat, lon: loc.lon, accuracy: Number.isFinite(loc.accuracy) ? loc.accuracy : null};
    if (!geoms.length) return {kind: 'sin-geometria', point, verifiable: true};
    return {kind: geoms.some(g => pointInGeometry(g, pt)) ? 'exacta' : 'fuera', point, verifiable: true};
  }
  if (loc && loc.source && loc.source !== 'none' && Number.isFinite(loc.lat)) return {kind: 'aproximada', point: null, verifiable: false};
  return {kind: 'ninguna', point: null, verifiable: false};
}
export const GPS_NOTE = {
  exacta: '', 'sin-geometria': '',
  fuera: 'Punto GPS fuera de la suerte asociada',
  aproximada: 'Ubicación aproximada · no es el punto de toma',
  ninguna: 'Sin ubicación verificable',
};

/* ---------- Geometría del pie ---------- */
/** Ancho del mapa en px: legible en un teléfono sin quitarle el protagonismo a la foto. */
export const mapWidth = (W, H = W) => Math.round(W * (W > H * 1.05 ? 0.27 : 0.36));
/** Distribuye el pie: con mapa, su alto acompaña al texto (entre 0,72 y 1,2 veces su ancho) para que ni el texto ni el
    mapa dejen un bloque vacío grande. Devuelve medidas en px. */
export function footerLayout({W, H = W, textH, pad, gap, withMap}) {
  if (!withMap) return {footH: Math.round(textH + pad * 2), mapW: 0, mapH: 0, textW: W - pad * 2};
  const mapW = mapWidth(W, H), mapH = Math.round(Math.min(mapW * 1.2, Math.max(mapW * 0.72, textH)));
  return {footH: Math.round(Math.max(textH, mapH) + pad * 2), mapW, mapH, textW: W - pad * 2 - gap - mapW};
}
/** Escala tipográfica: el pie mantiene proporción similar en fotos verticales y horizontales. */
export const unitOf = (W, H) => Math.min(W, H * 1.05) / 1080;

/** Lotes a pintar en el minimapa: la suerte, las de la misma finca registradas en la visita y (UX03) el catálogo
    completo de la finca cuando se conoce (`farmLots`), para que el minimapa muestre la finca entera con la suerte resaltada. */
export function mapLots({record = null, visit = null, farmLots = []} = {}) {
  const code = record?.identity?.lotCode, farm = record?.identity?.farmCode;
  const snap = visit?.masterSnapshot;
  // Formato 2: el catálogo de suertes de la finca está en la cabecera (`lotCodes`).
  const fromVisit = snap?.format === 2 ? (!farm || snap.farm?.code === farm ? snap.lotCodes || [] : [])
    : (snap?.records || []).filter(r => !farm || r.identity?.farmCode === farm).map(r => r.identity?.lotCode);
  return [...new Set([code, ...fromVisit, ...farmLots].filter(Boolean).map(x => String(x).toUpperCase()))];
}


/** Punto interior de una suerte para escribir su número: el más céntrico dentro del polígono, lejos de `avoid` (el punto de
    captura) si se puede. Es solo el lugar de un rótulo: nunca se presenta como ubicación de nada. */
export function labelSpot(features, avoid = null, minDist = 0) {
  const pts = features.flatMap(f => rings(f.geometry).flatMap(p => p[0])); if (!pts.length) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, N = 14;
  let best = null, score = Infinity;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) { const p = [x0 + (x1 - x0) * i / N, y0 + (y1 - y0) * j / N], near = avoid && Math.hypot(p[0] - avoid[0], p[1] - avoid[1]) < minDist, s = Math.hypot((p[0] - cx) / (x1 - x0 || 1), (p[1] - cy) / (y1 - y0 || 1)) + (near ? 10 : 0); if (s < score && features.some(f => pointInGeometry(f.geometry, p))) { best = p; score = s; } }
  return best;
}
