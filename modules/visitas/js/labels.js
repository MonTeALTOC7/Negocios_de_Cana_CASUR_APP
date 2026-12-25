/* Evidencias documentales propias de Visitas (canvas). Los originales nunca se modifican: aquí solo se generan copias.
   - Foto etiquetada: la fotografía queda ENTERA y sin cubrir; debajo (o al costado) va un pie con el productor primero, los
     datos que eligió la persona y, si hay suerte, un mapa vectorial offline con su polígono y el punto real de captura.
     Cinco estilos (label-data.js). No se imprimen huellas, identificadores ni avisos técnicos: están en «Detalles técnicos».
   - Ficha de seguimiento: documento vertical con Observación → Recomendación y solicitudes → Seguimiento,
     evidencias numeradas (sin recorte: cada foto completa dentro de su celda), antes/después y minimapa vectorial.
   Ningún texto se corta: los párrafos se ajustan en líneas y la altura del documento se calcula con su contenido.
   Los campos vacíos se omiten; la severidad solo aparece si el técnico la evaluó; las coordenadas solo si son verificables. */
import {iconPaths} from './icons.js';
import {illustratedMarkup} from './agro-icons.js';
import {civilParts} from './dates.js';
import {category, filledDetails, familyStyle, KIND, requestType, stateOf} from './catalog.js';
import {plannedFollowup, dueOf, requiredDateOf} from './rules.js';
import {agroCard, ageLabel} from './agro.js';
import {locationLabel} from './photos.js';
import {byLot, coordsOf, drawUnion, northArrow, projector, scaleBar} from './geo-draw.js';
import {drawAnnotations} from './annotations.js';
import {LABEL_TEMPLATES, isTemplate, labelValues, templateItems, stageName} from './label-data.js';
import {LABEL_VARIANTS, footerLayout, gpsCase, labelSpot, mapLots, unitOf, variantOf} from './label-model.js';
export {LABEL_VARIANTS};

const C = {petrol900: '#0F2A33', petrol800: '#143A46', petrol700: '#1B4D5C', petrol600: '#23647A', petrol500: '#2F7E97', petrol100: '#DCEBF0', petrol50: '#EEF5F7',
  ink: '#0B1720', soft: '#475569', line: '#D5DEE4', white: '#FFFFFF', gold: '#F4C542', sev: {Baja: '#2E7D5B', Media: '#B7791F', Alta: '#B42318'}};
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
// Hora civil de Managua (dates.js), sea cual sea la zona del dispositivo.
export const fdate = iso => { const d = civilParts(iso); return d ? `${String(d.day).padStart(2, '0')}-${MONTHS[d.month - 1]}-${d.year}` : ''; };
export const ftime = iso => { const d = civilParts(iso); return d ? `${String(d.hour).padStart(2, '0')}:${String(d.minute).padStart(2, '0')}` : ''; };
const coord = (v, pos, neg) => `${Math.abs(v).toFixed(5)}° ${v >= 0 ? pos : neg}`;
/** Coordenadas solo si son verificables (EXIF o lectura cercana y precisa); las aproximadas no se rotulan como exactas. */
export const coordsText = loc => loc && Number.isFinite(loc.lat) && loc.source !== 'none' && !loc.approximate ? `${coord(loc.lat, 'N', 'S')} · ${coord(loc.lon, 'E', 'O')}${Number.isFinite(loc.accuracy) ? ` · ±${loc.accuracy} m` : ''}` : '';
const FONT = '"Inter", "Segoe UI", system-ui, sans-serif';

let logoP = null;
function logo() {
  logoP ??= new Promise(resolve => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href; });
  return logoP;
}
async function fonts() { try { await Promise.all(['400', '600', '700', '800'].map(w => document.fonts.load(`${w} 24px Inter`))); } catch { /* fuente del sistema */ } }
async function bitmap(blob) { try { return await createImageBitmap(blob, {imageOrientation: 'from-image'}); } catch { return null; } }
const font = (w, px) => `${w} ${Math.round(px)}px ${FONT}`;
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
/** Ajusta el texto en líneas sin perder contenido (las palabras más largas que el ancho se parten). */
export function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (let w of para.split(/\s+/).filter(Boolean)) {
      while (ctx.measureText(w).width > maxW && w.length > 1) { let i = w.length - 1; while (i > 1 && ctx.measureText(w.slice(0, i)).width > maxW) i--; if (line) { out.push(line); line = ''; } out.push(w.slice(0, i)); w = w.slice(i); }
      const t = line ? line + ' ' + w : w; if (line && ctx.measureText(t).width > maxW) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}
/** Pinta en canvas un SVG del set propio (sintaxis restringida: path/circle/ellipse/rect con fill, stroke,
    stroke-width, stroke-dasharray y opacity). `currentColor` toma `color`. Sin imágenes externas: sirve offline y
    no contamina el canvas de las exportaciones. */
function paintSvg(ctx, svg, {x, y, size, box, color, width, fill: defFill, stroke: defStroke}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(size / box, size / box); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const col = v => v === 'currentColor' ? color : v;
  for (const m of svg.matchAll(/<(path|circle|rect|ellipse)\s([^>]*)\/>/g)) {
    const a = Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(x => [x[1], x[2]])), p = new Path2D();
    if (m[1] === 'path') p.addPath(new Path2D(a.d));
    else if (m[1] === 'circle') p.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2);
    else if (m[1] === 'ellipse') p.ellipse(+a.cx, +a.cy, +a.rx, +a.ry, 0, 0, Math.PI * 2);
    else { if (p.roundRect) p.roundRect(+a.x, +a.y, +a.width, +a.height, +(a.rx || 0)); else p.rect(+a.x, +a.y, +a.width, +a.height); }
    const fill = col(a.fill ?? defFill), stroke = col(a.stroke ?? defStroke);
    ctx.globalAlpha = a.opacity !== undefined ? +a.opacity : 1;
    if (fill && fill !== 'none') { ctx.fillStyle = fill; ctx.fill(p); }
    if (stroke && stroke !== 'none') {
      ctx.strokeStyle = stroke; ctx.lineWidth = a['stroke-width'] !== undefined ? +a['stroke-width'] : width;
      ctx.setLineDash(a['stroke-dasharray'] ? a['stroke-dasharray'].split(/[\s,]+/).map(Number) : []); ctx.stroke(p);
    }
  }
  ctx.restore();
}
/** Dibuja un icono compacto del set propio (24×24, trazo `color`) escalado a `size` px. */
export function drawIcon(ctx, name, x, y, size, color, width = 1.9) {
  paintSvg(ctx, iconPaths[name] || iconPaths.otros, {x, y, size, box: 24, color, width, fill: 'none', stroke: 'currentColor'});
}
/** Dibuja la variante ilustrada (64×64, colores propios) de un concepto agronómico; si no existe, la compacta. */
export function drawIllustration(ctx, name, x, y, size, color = '#1B4D5C') {
  const svg = illustratedMarkup(name);
  if (!svg) return drawIcon(ctx, name, x, y, size, color);
  paintSvg(ctx, svg, {x, y, size, box: 64, color, width: 1.6, fill: 'none', stroke: 'none'});
}
const toBlob = (canvas, type = 'image/jpeg', q = 0.92) => new Promise(r => canvas.toBlob(r, type, q));

/* ---------- Foto etiquetada ---------- */
/** Texto de ubicación para documentos: exacta y verificable, aproximada (rotulada) o ausente. */
export function placeText(loc) {
  const exact = coordsText(loc); if (exact) return {text: exact + (loc.source === 'exif' ? ' · GPS de la cámara' : ' · GPS del teléfono'), ok: true};
  if (loc && loc.source !== 'none' && Number.isFinite(loc.lat)) return {text: locationLabel(loc), ok: false};
  return {text: 'Sin ubicación verificable', ok: false};
}
/* Preferencias de la etiqueta: son de ESTE teléfono y no se sincronizan. Quien ya había elegido una variante la conserva;
   quien nunca eligió empieza por «Productor» (F3.1), que no lleva datos internos. */
const VARIANT_KEY = 'casur-visitas-label-variant', CONFIG_KEY = 'casur-visitas-label-config', known = v => isTemplate(v) ? v : variantOf(v);
export const LABEL_CHOICES = LABEL_TEMPLATES;
let memVariant = null, memConfig = null;   // sin almacenamiento, valen mientras la ventana esté abierta
export function labelVariant() { try { const v = localStorage.getItem(VARIANT_KEY) ?? memVariant; return v ? known(v) : 'productor'; } catch { return memVariant || 'productor'; } }
export function setLabelVariant(v) { memVariant = known(v); try { localStorage.setItem(VARIANT_KEY, memVariant); } catch { /* sin almacenamiento */ } }
/** {[estilo]: {dato: true|false}, lado, tam: 'liviana'|'original'|'png', dibujos: false si se habían ocultado en los tres estilos anteriores a 1.22.0}. */
export function labelConfig() { try { const c = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null') ?? memConfig; return c && typeof c === 'object' ? c : {}; } catch { return memConfig || {}; } }
export function setLabelConfig(patch) { memConfig = {...labelConfig(), ...patch}; try { localStorage.setItem(CONFIG_KEY, JSON.stringify(memConfig)); } catch { /* sin almacenamiento */ } return memConfig; }
/** Datos encendidos de un estilo en este teléfono. */
export const itemsFor = v => { const c = labelConfig(); return templateItems(v, {...(c.dibujos === false && variantOf(v) === v ? {dibujos: false} : {}), ...c[v]}); };
export const SIZES = [{id: 'original', label: 'Resolución completa', hint: 'Los mismos píxeles de la foto, JPEG de calidad alta'}, {id: 'liviana', label: 'Liviana', hint: 'Hasta 2048 px, para conexiones lentas'}, {id: 'png', label: 'Sin pérdida', hint: 'PNG, archivo grande'}];
/** Tamaño con el que se comparte: resolución completa salvo que la persona haya elegido otro. El límite de peso de la nube no se aplica aquí. */
export const labelSize = () => { const t = labelConfig().tam; return SIZES.some(s => s.id === t) ? t : 'original'; };
const memoryError = () => Object.assign(Error('El teléfono no tiene memoria para generar esta foto en resolución original. Elegí «Liviana» o compartí el archivo original.'), {code: 'MEMORY'});
async function output(canvas, size, layout) {
  const blob = await toBlob(canvas, size === 'png' ? 'image/png' : 'image/jpeg', size === 'original' ? 0.95 : 0.9).catch(() => null); canvas.width = canvas.height = 0;
  if (!blob) throw size === 'liviana' ? Error('El teléfono no tiene memoria suficiente para generar la foto.') : memoryError();
  try { Object.defineProperty(blob, 'layout', {value: layout}); } catch { /* opcional */ }
  return blob;
}
/** Geometrías para el minimapa, sin bloquear: si el GIS no responde a tiempo (o no está en caché offline)
    la etiqueta se genera sin mapa en lugar de mostrar un recuadro vacío. */
export async function labelFeatures(lots, ms = 2500) {
  if (!lots.length) return [];
  try {
    const {featuresFor} = await import('./geo.js');
    return await Promise.race([featuresFor(lots).catch(() => []), new Promise(r => setTimeout(() => r([]), ms))]);
  } catch { return []; }
}
/** Códigos de todas las suertes de la finca según el Maestro vigente (solo lectura, sin bloquear la etiqueta). */
async function farmLotCodes(farmCode, ms = 1500) {
  if (!farmCode) return [];
  try {
    const {maestro} = await import('./maestro.js');
    const m = await Promise.race([maestro(), new Promise(r => setTimeout(() => r(null), ms))]);
    return m?.reader ? m.reader.lotsOf(String(farmCode)).map(r => r.identity?.lotCode).filter(Boolean) : [];
  } catch { return []; }
}
const LT = {bg: '#0F2A33', bg2: '#143A46', text: '#FFFFFF', soft: '#C9DCE3', mute: '#93AFB9', ok: '#9FE0C2', warn: '#F4C542'};

/* La foto va completa y sin texto encima: solo la cubren los dibujos. Horizontal: texto al pie; vertical: al pie o al costado.
   La altura sale del contenido: ningún texto se corta. */
export const canSide = photo => (photo?.h || 0) > (photo?.w || 0) * 1.05;
export const photoBitmap = blob => bitmap(blob);
/** Foto etiquetada en uno de los cinco estilos. `size`: liviana (2048 px) · original (mismos píxeles que la cámara) · png (sin
 *  pérdida). El original no se toca: se lee y se dibuja en otro archivo. */
export async function labeledPhoto({photo, visit = null, finding = null, followup = null, record = null, rec = null, author = '', variant = labelVariant(), items = null, side = null, features = null, size = 'liviana', maxSide = 2048, bmp = null}) {
  await fonts(); variant = known(variant);
  items = items || itemsFor(variant); side = side ?? labelConfig().lado === true;
  const b = bmp || await bitmap(photo.blob); if (!b) throw Error('Formato de imagen no compatible para etiquetar');
  const scale = size === 'liviana' ? Math.min(maxSide / Math.max(b.width, b.height), Math.max(1, Math.min(maxSide, 1080) / b.width)) : 1, compact = variant === 'compacta', headed = ['interna', 'tecnica', 'sinmapa'].includes(variant);
  const W = Math.round(b.width * scale), H = Math.round(b.height * scale), u = unitOf(W, H) * (H > W ? 1.25 : 1.1), P = (compact ? 22 : 28) * u, gap = 24 * u; side = side && canSide({w: W, h: H});
  record = record || photo.record || finding?.record || null;
  const V = labelValues({photo, visit, finding, followup, record, rec, author, items, coords: items.coordenadas ? coordsText(photo.location) : ''}), on = V.on;
  const focusId = record?.identity?.lotCode ? String(record.identity.lotCode).toUpperCase() : null, idOf = f => String(f.properties?.lotId || '').toUpperCase();
  const feats = on.mapa ? features ?? await labelFeatures(mapLots({record, visit, farmLots: await farmLotCodes(record?.identity?.farmCode)})) : [], focus = feats.filter(f => idOf(f) === focusId);
  const gc = gpsCase(photo.location, focus), withMap = focus.length > 0, farmCode = String(record?.identity?.farmCode || '').toUpperCase();   // sin la suerte dibujada no hay mapa vacío
  const fam = V.category ? familyStyle(V.category) : {color: C.petrol500, soft: C.petrol50}, colW = side ? Math.round(W * 0.66) : W, textW = side ? colW - P * 2 : footerLayout({W, H, textH: 0, pad: P, gap, withMap}).textW;
  const F = {title: compact ? [800, 32 * u, 38 * u] : [800, 42 * u, 49 * u], sub: [600, 25 * u, 33 * u], meta: [600, 21 * u, 29 * u], head: [800, 17 * u, 26 * u], body: [400, 25 * u, 34 * u], strong: [600, 26 * u, 35 * u], small: [500, 20 * u, 28 * u]};
  const m = document.createElement('canvas').getContext('2d'), blocks = [], put = (k, text, o = {}) => { if (!text) return; m.font = font(F[k][0], F[k][1]); const inset = (o.box ? 40 : 0) * u + (o.icon ? 34 * u : 0), lines = wrap(m, text, textW - inset); if (lines.length) blocks.push({k, lines, ...o}); };
  const act = {color: LT.soft, icon: V.category ? category(V.category).icon : 'calendar'}, date = [on.fecha, on.hora].filter(Boolean).join(' · ');
  if (on.lugar) { put('title', on.lugar.title, {color: LT.text, gap: 3}); put('sub', on.lugar.sub, {color: LT.soft, gap: compact ? 3 : 10}); }
  put('meta', [on.categoria, date].filter(Boolean).join('  ·  '), {...act, gap: compact ? 6 : 14});
  put('small', [on.variedad, on.etapa ? `Etapa ${on.etapa}` : '', on.agro].filter(Boolean).join('  ·  '), {color: LT.soft, gap: 14});
  const section = (title, text, body, o = {}) => { if (!text) return; if (title) put('head', title, {color: o.accent || LT.mute, gap: 1, ...(o.box ? {box: 'top'} : {})}); put(body, text, {color: LT.text, gap: 16, ...(o.box ? {box: 'body'} : {})}); };
  section(headed ? 'OBSERVACIÓN' : '', on.observacion, 'body'); section('DIAGNÓSTICO', on.diagnostico, 'body'); section('RECOMENDACIÓN', on.recomendacion, 'strong', {accent: LT.warn, box: true});
  put('small', [on.estado ? `Estado: ${on.estado}` : '', on.responsable ? `Responsable: ${on.responsable}` : ''].filter(Boolean).join('  ·  '), {color: LT.soft, gap: 6}); put('small', on.coordenadas, {color: LT.mute, gap: 6});
  const boxPad = 16 * u, heightOf = bl => bl.lines.length * F[bl.k][2] + bl.gap * u + (bl.box ? boxPad : 0), brand = 26 * u;
  const textH = blocks.reduce((s, bl) => s + heightOf(bl), 0) + (blocks.length || withMap ? brand : 0), accent = 7 * u;
  const sideMap = side && withMap ? {w: Math.round(textW), h: Math.round(textW * 0.8)} : null, L = side ? null : footerLayout({W, H, textH, pad: P, gap, withMap}), footH = side || !(blocks.length || withMap) ? 0 : L.footH + accent;
  const canvas = document.createElement('canvas'); canvas.width = W + (side ? colW : 0); canvas.height = side ? Math.max(H, Math.ceil(textH + P * 2 + (sideMap ? sideMap.h + gap : 0))) : Math.round(H + footH);
  const ctx = canvas.getContext('2d'); if (!ctx) throw memoryError();
  ctx.fillStyle = LT.bg; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(b, 0, 0, W, H); if (!bmp) b.close?.();
  if (on.dibujos) drawAnnotations(ctx, photo.annotations, {w: W, h: H});
  ctx.fillStyle = fam.color; if (side) ctx.fillRect(W, 0, accent, canvas.height); else if (footH) ctx.fillRect(0, H, W, accent);
  const x0 = side ? W + P : P; let y = side ? P : H + accent + P;
  for (let i = 0; i < blocks.length; i++) {
    const bl = blocks[i], [w, px, lh] = F[bl.k];
    if (bl.box === 'top') { const h = heightOf(bl) + heightOf(blocks[i + 1]) - blocks[i + 1].gap * u; ctx.fillStyle = LT.bg2; rr(ctx, x0, y, textW, h, 10 * u); ctx.fill(); ctx.fillStyle = LT.warn; rr(ctx, x0, y, 7 * u, h, 3 * u); ctx.fill(); y += boxPad; }
    let x = x0 + (bl.box ? 24 * u : 0); if (bl.icon) { drawIcon(ctx, bl.icon, x, y + (lh - 25 * u) / 2, 25 * u, fam.color === C.petrol500 ? LT.soft : fam.soft, 2.1); x += 34 * u; }
    ctx.font = font(w, px); ctx.fillStyle = bl.color; for (const l of bl.lines) { ctx.fillText(l, x, y + lh * 0.78); y += lh; }
    y += bl.gap * u + (bl.box === 'body' ? boxPad : 0);
  }
  const map = sideMap ? {x: x0, y, ...sideMap} : withMap ? {x: W - P - L.mapW, y: H + accent + P, w: L.mapW, h: L.mapH} : null, drawn = map ? drawLabelMap(ctx, map, {features: feats, focusId, farmCode, gc, u}) : null;
  if (blocks.length || withMap) { ctx.font = font(700, 16 * u); ctx.fillStyle = LT.mute; ctx.textAlign = 'right'; ctx.fillText('CASUR · Negocios de Caña', x0 + textW, canvas.height - 12 * u); ctx.textAlign = 'left'; }
  return output(canvas, size, {W, H, footH, textH: Math.round(textH), mapW: map?.w || 0, mapH: map?.h || 0, variant, side, withMap, gps: gc.kind, map: drawn, tall: footH > H / 2, items: Object.keys(on), lines: blocks.map(bl => bl.lines), drawings: !!on.dibujos});
}

/** Mapa vectorial de la etiqueta (sin teselas: funciona sin conexión). Encuadra la SUERTE y el punto de captura; las vecinas dan
    contexto con su número. El punto solo se dibuja si es verificable y siempre en su posición verdadera, caiga donde caiga. */
function drawLabelMap(ctx, {x, y, w, h}, {features, focusId, farmCode, gc, u}) {
  const r = 12 * u, groups = byLot(features), focus = groups.get(focusId) || [], own = coordsOf(focus), pt = gc.point ? [gc.point.lon, gc.point.lat] : null, out = {punto: null, escala: 0};
  const lotName = id => farmCode && id.startsWith(farmCode) ? id.slice(farmCode.length) : id;
  const text = (t, [tx, ty], px, color) => { ctx.font = font(800, px); ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = px * 0.28; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.strokeText(t, tx, ty + px * 0.35); ctx.fillStyle = color; ctx.fillText(t, tx, ty + px * 0.35); ctx.textAlign = 'left'; };
  ctx.save(); ctx.fillStyle = '#DCE7E0'; rr(ctx, x, y, w, h, r); ctx.fill(); ctx.clip();
  const P = projector(pt ? [...own, pt] : own, {x, y, w, h, pad: 30 * u, zoom: 0.86});
  if (P) {
    for (const [id, group] of groups) {
      if (id === focusId) continue;
      const q = coordsOf(group).map(P), qx = q.map(p => p[0]), qy = q.map(p => p[1]), b = [Math.min(...qx), Math.min(...qy), Math.max(...qx), Math.max(...qy)];
      if (b[0] > x + w || b[2] < x || b[1] > y + h || b[3] < y) continue;   // fuera del encuadre: no se dibuja
      drawUnion(ctx, group, P, {x, y, w, h}, {fill: '#C2D2C6', stroke: '#7F9688', line: 1.2 * u, gap: 1.2 * u});
      const spot = labelSpot(group), c = spot && P(spot), clash = c && pt && Math.hypot(c[0] - P(pt)[0], c[1] - P(pt)[1]) < 28 * u; if (c && !clash && b[2] - b[0] > 46 * u && b[3] - b[1] > 30 * u && c[0] > x + 20 * u && c[0] < x + w - 20 * u && c[1] > y + 16 * u && !(c[0] > x + w - 40 * u && c[1] < y + 52 * u) && c[1] < y + h - 34 * u) text(lotName(id), c, 15 * u, '#4A5D52');
    }
    drawUnion(ctx, focus, P, {x, y, w, h}, {fill: '#F4C542', stroke: C.petrol900, line: 3.4 * u, gap: 3 * u});
    const pts = own.map(P), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), sz = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (sz < 26 * u) { ctx.beginPath(); ctx.arc((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, sz / 2 + 10 * u, 0, Math.PI * 2); ctx.strokeStyle = C.petrol900; ctx.lineWidth = 2.2 * u; ctx.stroke(); }   // muy lejos del punto: un aro la señala
    else { const spot = labelSpot(focus, pt, 50 * u * P.metersPerPx / 111320); if (spot) text(lotName(focusId), P(spot), 24 * u, C.petrol900); }
    if (pt) { const [px, py] = P(pt); out.punto = [(px - x) / w, (py - y) / h]; for (const [d, c] of [[13, C.petrol900], [11, '#fff'], [7.5, '#C4281B']]) { ctx.beginPath(); ctx.arc(px, py, d * u, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill(); } }
    out.escala = Math.round(scaleBar(ctx, x + 14 * u, y + h - 12 * u, w * 0.34, P.metersPerPx, {color: C.petrol900, size: 15 * u, bg: 'rgba(220,231,224,0.88)'}) * P.metersPerPx); out.metrosPorPx = P.metersPerPx;
  }
  northArrow(ctx, x + w - 19 * u, y + 11 * u, 19 * u, C.petrol900);
  ctx.restore();
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5 * u; rr(ctx, x, y, w, h, r); ctx.stroke(); ctx.restore();
  return out;
}

/* ---------- Minimapa vectorial ---------- */
function drawMiniMap(ctx, x, y, w, h, {features = [], focusId = null, point = null}) {
  ctx.save(); ctx.fillStyle = '#F4F7F9'; rr(ctx, x, y, w, h, 14); ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke(); ctx.clip();
  const groups = byLot(features), focus = groups.get(String(focusId || '').toUpperCase()) || [];
  const fit = coordsOf(focus.length ? focus : features); if (point) fit.push([point.lon, point.lat]);
  const P = projector(fit, {x, y, w, h, pad: 22, zoom: focus.length ? 0.72 : 1});
  if (P) {
    for (const [id, g] of groups) if (g !== focus) drawUnion(ctx, g, P, {x, y, w, h}, {fill: 'rgba(148,163,184,0.18)', stroke: '#94A3B8', line: 1.2, gap: 1.4});
    if (focus.length) drawUnion(ctx, focus, P, {x, y, w, h}, {fill: 'rgba(47,126,151,0.35)', stroke: C.petrol800, line: 3, gap: 1.6});
    if (point) { const [px, py] = P([point.lon, point.lat]); ctx.beginPath(); ctx.arc(px, py, 12.5, 0, Math.PI * 2); ctx.fillStyle = C.petrol900; ctx.fill(); ctx.beginPath(); ctx.arc(px, py, 10, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.beginPath(); ctx.arc(px, py, 7.5, 0, Math.PI * 2); ctx.fillStyle = '#B42318'; ctx.fill(); }
    northArrow(ctx, x + w - 18, y + 12, 18, C.petrol900);
  }
  ctx.restore();
}

/* ---------- Ficha de seguimiento ---------- */
/** Dibuja la foto COMPLETA dentro de la celda (sin recorte), centrada sobre fondo neutro. */
function containImage(ctx, b, x, y, w, h) {
  ctx.save(); ctx.fillStyle = '#EEF2F4'; rr(ctx, x, y, w, h, 12); ctx.fill(); ctx.clip();
  const s = Math.min(w / b.width, h / b.height), dw = b.width * s, dh = b.height * s; ctx.drawImage(b, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore();
}
export async function followupSheet({finding, visit = null, record = null, photos = [], followPhotos = [], followups = [], features = [], author = ''}) {
  await fonts();
  const producer = finding.producer || visit?.producer || {code: '', name: 'Sin productor identificado'};
  record = record || finding.record || null; author = author || finding.author || visit?.author?.name || '';
  const W = 1240, P = 72, IW = W - P * 2, cat = category(finding.category), fam = familyStyle(finding.category), card = record ? agroCard(record, finding.observedAt) : null;
  const details = filledDetails(finding.category, finding.details), plan = plannedFollowup(finding);
  photos = photos.filter(p => !p.deletedAt); followPhotos = followPhotos.filter(p => !p.deletedAt);   // lo eliminado no se imprime
  const recs = followups.filter(f => !f.removedFromVisit && !f.deletedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const evid = [...photos].sort((a, b) => (a.takenAt || a.addedAt).localeCompare(b.takenAt || b.addedAt));
  const bms = await Promise.all(evid.map(p => bitmap(p.blob)));
  const after = [...followPhotos].sort((a, b) => (b.takenAt || b.addedAt).localeCompare(a.takenAt || a.addedAt))[0] || null, afterBm = after ? await bitmap(after.blob) : null;
  const history = [...(finding.history || []).map(h => ({...h, what: 'Hallazgo', kind: 'hallazgo'})), ...recs.flatMap(r => (r.history || []).map(h => ({...h, what: KIND[r.kind].label, kind: r.kind})))].sort((a, b) => a.at.localeCompare(b.at));
  const m = document.createElement('canvas').getContext('2d'), L = (f, t, w = IW) => { m.font = f; return wrap(m, t, w); };
  // Bloques medidos (altura exacta antes de dibujar: nada se corta).
  const F = {title: font(800, 46), body: font(400, 30), meta: font(500, 25), small: font(500, 23), sec: font(800, 28), label: font(600, 22), val: font(700, 26)};
  const nameL = L(F.title, producer.name || ''), subL = L(F.meta, [producer.code ? `Hacienda ${producer.code}` : '', producer.zone, record ? `Suerte ${record.identity.lot} · código ${record.identity.lotCode}` : finding.lotKey ? `Suerte ${finding.lotKey.split('|')[1]}` : 'Finca completa',
    finding.visitId ? 'Registrado en una visita de campo' : 'Hallazgo de campo', author ? `Registró: ${author}` : ''].filter(Boolean).join(' · '));
  const agro = card ? [card.variety ? `Variedad ${card.variety}` : '', card.age !== null ? `Edad ${ageLabel(card.age)}` : '', card.area ? `${card.area.toLocaleString('es-NI', {maximumFractionDigits: 2})} ha` : '', card.irrigation ? `Riego ${card.irrigation}` : '',
    stageName(finding, record, finding.observedAt)].filter(Boolean).join(' · ') : '';
  const agroL = agro ? L(F.meta, agro) : [], obsL = finding.observation ? L(F.body, finding.observation) : [], diagL = finding.diagnosis ? L(F.body, 'Diagnóstico o hipótesis: ' + finding.diagnosis) : [];
  const detL = details.map(d => ({label: d.label, lines: L(F.val, d.value, IW / 2 - 24)}));
  const detRows = []; for (let i = 0; i < detL.length; i += 2) detRows.push(Math.max(...detL.slice(i, i + 2).map(d => d.lines.length)));
  const recB = recs.map(r => ({r, head: [KIND[r.kind].label, r.category ? requestType(r.category).label : ''].filter(Boolean).join(' · '), lines: L(F.body, r.text || '—', IW - 40),
    meta: L(F.small, [r.lotKey ? 'Suerte ' + r.lotKey.split('|')[1] : '', r.responsible ? 'Responsable: ' + r.responsible : '', dueOf(r) ? 'Seguimiento: ' + fdate(dueOf(r)) : '', requiredDateOf(r) ? 'Requerida: ' + fdate(requiredDateOf(r)) : '', r.quantity ? `${r.quantity} ${r.unit || ''}` : '', r.kind === 'atencion' ? '' : 'Estado: ' + stateOf(r.kind, r.state)].filter(Boolean).join(' · '), IW - 40)}));
  const histB = history.map(h => ({h, lines: L(F.meta, `${h.what} · ${stateOf(h.kind, h.state)}${h.note ? ' — ' + h.note : ''}${h.by ? ' · ' + h.by : ''}`, IW - 250)}));
  const cols = bms.filter(Boolean).length > 1 ? 2 : 1, cellW = cols === 1 ? IW : (IW - 24) / 2, cellH = cols === 1 ? 640 : 420;
  const capOf = (p, i) => { const pl = placeText(p.location); return `${i + 1} · ${fdate(p.takenAt || p.addedAt)} ${ftime(p.takenAt || p.addedAt)} · ${pl.text}${p.caption ? ' · ' + p.caption : ''}`; };
  const evCells = evid.map((p, i) => ({p, b: bms[i], cap: L(F.small, capOf(p, i), cellW)}));
  const evRows = []; for (let i = 0; i < evCells.length; i += cols) evRows.push(cellH + 14 + Math.max(...evCells.slice(i, i + cols).map(c => c.cap.length)) * 30 + 26);
  const pair = evCells.find(c => c.b) && afterBm ? {before: evCells.find(c => c.b), after} : null, pairH = pair ? 70 + 420 + 50 : 0;
  const mapH = features.length ? 380 : 0;
  const secH = 110;
  let H = 250 + nameL.length * 56 + subL.length * 34 + 40 + 110 /* progreso */
    + secH + 70 + (agroL.length ? agroL.length * 34 + 16 : 0) + (obsL.length ? obsL.length * 42 + 20 : 46) + (diagL.length ? diagL.length * 42 + 20 : 0) + (detRows.length ? 20 + detRows.reduce((s, n) => s + 34 + n * 34 + 18, 0) : 0) + (finding.severity?.source === 'tecnico' ? 66 : 0)
    + (evRows.length ? 30 + evRows.reduce((s, h) => s + h, 0) : 0)
    + secH + (recB.length ? recB.reduce((s, b) => s + 40 + b.lines.length * 42 + b.meta.length * 30 + 28, 0) : 46)
    + secH + (histB.length ? histB.reduce((s, b) => s + b.lines.length * 34 + 16, 0) : 46) + pairH + (mapH ? mapH + 40 : 0) + 150;
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = Math.ceil(H); const ctx = canvas.getContext('2d');
  ctx.fillStyle = C.white; ctx.fillRect(0, 0, W, H); ctx.fillStyle = fam.color; ctx.fillRect(0, 0, 14, H);
  // Encabezado documental: logo, título y referencia.
  const lg = await logo(); if (lg) { const lh = 70, lw = lh * lg.width / lg.height; ctx.drawImage(lg, P, 52, lw, lh); }
  ctx.textAlign = 'right'; ctx.fillStyle = C.petrol900; ctx.font = font(800, 32); ctx.fillText('Ficha de seguimiento', W - P, 82);
  ctx.fillStyle = C.soft; ctx.font = F.small; ctx.fillText(`Negocios de Caña · CASUR · Ref. ${finding.id.slice(-8)} · Emitida ${fdate(new Date().toISOString())}`, W - P, 118); ctx.textAlign = 'left';
  ctx.fillStyle = C.line; ctx.fillRect(P, 158, IW, 2);
  let y = 200; ctx.fillStyle = C.ink; ctx.font = F.title; for (const l of nameL) { ctx.fillText(l, P, y + 30); y += 56; }
  ctx.fillStyle = C.soft; ctx.font = F.meta; for (const l of subL) { ctx.fillText(l, P, y + 20); y += 34; }
  // Estado real (sin etapas supuestas): estado del hallazgo y, solo si se activó, el seguimiento programado.
  y += 40; { const chip = (t, x, bg, fg) => { ctx.font = font(700, 23); const w = ctx.measureText(t).width + 36; ctx.fillStyle = bg; rr(ctx, x, y, w, 46, 23); ctx.fill(); ctx.fillStyle = fg; ctx.fillText(t, x + 18, y + 31); return x + w + 14; };
    let x = chip('Estado: ' + stateOf('hallazgo', finding.status), P, fam.soft, fam.color);
    chip(plan ? `Seguimiento programado${plan.dueDate ? ' · ' + fdate(plan.dueDate) : ''}` : finding.followup?.doneAt ? `Seguimiento realizado · ${fdate(finding.followup.doneAt)}` : 'Sin seguimiento programado', x, '#EEF2F4', C.soft); }
  y += 110;
  const section = (n, t) => { ctx.fillStyle = fam.color; rr(ctx, P, y + 34, 44, 44, 12); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = font(800, 24); ctx.textAlign = 'center'; ctx.fillText(String(n), P + 22, y + 65); ctx.textAlign = 'left';
    ctx.fillStyle = C.petrol900; ctx.font = F.sec; ctx.fillText(t, P + 62, y + 66); y += secH; };
  // 1 · Observación
  section(1, 'Observación');
  ctx.font = font(700, 26); const pw = 60 + ctx.measureText(cat.label).width + 24; ctx.fillStyle = fam.soft; rr(ctx, P, y, pw, 52, 26); ctx.fill(); drawIcon(ctx, cat.icon, P + 14, y + 10, 32, fam.color, 2.2);
  ctx.fillStyle = fam.color; ctx.fillText(cat.label, P + 58, y + 35);
  ctx.fillStyle = C.soft; ctx.font = F.meta; ctx.fillText(`${fdate(finding.observedAt)} ${ftime(finding.observedAt)}`, P + pw + 20, y + 35); y += 70;
  if (agroL.length) { ctx.fillStyle = C.petrol700; ctx.font = F.meta; for (const l of agroL) { ctx.fillText(l, P, y + 22); y += 34; } y += 16; }
  ctx.fillStyle = obsL.length ? C.ink : C.soft; ctx.font = F.body; if (obsL.length) { for (const l of obsL) { ctx.fillText(l, P, y + 30); y += 42; } y += 20; } else { ctx.fillText('Sin observación escrita.', P, y + 30); y += 46; }
  if (diagL.length) { ctx.fillStyle = C.petrol800; ctx.font = F.body; for (const l of diagL) { ctx.fillText(l, P, y + 30); y += 42; } y += 20; }
  if (detRows.length) { y += 20; detRows.forEach((n, r) => { [0, 1].forEach(c => { const d = detL[r * 2 + c]; if (!d) return; const x = P + c * (IW / 2); ctx.fillStyle = C.soft; ctx.font = F.label; ctx.fillText(d.label, x, y + 22);
      ctx.fillStyle = C.ink; ctx.font = F.val; d.lines.forEach((l, i) => ctx.fillText(l, x, y + 56 + i * 34)); }); y += 34 + n * 34 + 18; }); }
  if (finding.severity?.source === 'tecnico') { const s = finding.severity.value; ctx.font = font(700, 24); const w = ctx.measureText(`Severidad evaluada: ${s}`).width + 36; ctx.fillStyle = C.sev[s] || C.soft; rr(ctx, P, y + 10, w, 44, 22); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(`Severidad evaluada: ${s}`, P + 18, y + 40); y += 66; }
  if (evRows.length) {
    y += 30; for (let i = 0, r = 0; i < evCells.length; i += cols, r++) {
      evCells.slice(i, i + cols).forEach((c, j) => { const x = P + j * (cellW + 24); if (c.b) containImage(ctx, c.b, x, y, cellW, cellH); else { ctx.fillStyle = '#EEF2F4'; rr(ctx, x, y, cellW, cellH, 12); ctx.fill(); ctx.fillStyle = C.soft; ctx.font = F.small; ctx.fillText('Original no disponible en este teléfono', x + 20, y + cellH / 2); }
        ctx.fillStyle = C.soft; ctx.font = F.small; c.cap.forEach((l, k) => ctx.fillText(l, x, y + cellH + 36 + k * 30)); });
      y += evRows[r];
    }
  }
  // 2 · Recomendación y solicitudes
  section(2, 'Recomendación y solicitudes');
  if (!recB.length) { ctx.fillStyle = C.soft; ctx.font = F.body; ctx.fillText('Sin recomendaciones ni solicitudes registradas.', P, y + 30); y += 46; }
  for (const b of recB) { ctx.fillStyle = fam.color; ctx.font = font(800, 22); ctx.fillText(b.head.toUpperCase(), P + 40, y + 26); ctx.beginPath(); ctx.arc(P + 12, y + 18, 8, 0, Math.PI * 2); ctx.fill(); y += 40;
    ctx.fillStyle = C.ink; ctx.font = F.body; for (const l of b.lines) { ctx.fillText(l, P + 40, y + 30); y += 42; }
    ctx.fillStyle = C.soft; ctx.font = F.small; for (const l of b.meta) { ctx.fillText(l, P + 40, y + 22); y += 30; } y += 28; }
  // 3 · Seguimiento
  section(3, 'Seguimiento');
  if (!histB.length) { ctx.fillStyle = C.soft; ctx.font = F.body; ctx.fillText('Sin cambios de estado registrados.', P, y + 30); y += 46; }
  for (const b of histB) { ctx.fillStyle = C.soft; ctx.font = F.small; ctx.fillText(`${fdate(b.h.at)} ${ftime(b.h.at)}`, P, y + 24); ctx.fillStyle = C.ink; ctx.font = F.meta; b.lines.forEach((l, i) => ctx.fillText(l, P + 250, y + 24 + i * 34)); y += b.lines.length * 34 + 16; }
  if (pair) {
    y += 30; ctx.fillStyle = C.petrol800; ctx.font = font(700, 24); ctx.fillText('Antes y después', P, y + 20); y += 40; const w = (IW - 24) / 2;
    containImage(ctx, pair.before.b, P, y, w, 420); containImage(ctx, afterBm, P + w + 24, y, w, 420);
    ctx.fillStyle = C.soft; ctx.font = F.small; ctx.fillText(`Antes · ${fdate(pair.before.p.takenAt || pair.before.p.addedAt)}`, P, y + 456); ctx.fillText(`Después · ${fdate(after.takenAt || after.addedAt)}`, P + w + 24, y + 456); y += 420 + 50 - 40 + 40;
  }
  if (mapH) { y += 40; const loc = gpsCase(finding.gps).point; /* solo un punto verificable */ drawMiniMap(ctx, P, y, IW, mapH, {features, focusId: record?.identity.lotCode, point: loc}); y += mapH; }
  bms.forEach(b => b?.close?.()); afterBm?.close?.();
  // Pie
  ctx.fillStyle = C.line; ctx.fillRect(P, H - 96, IW, 2); ctx.fillStyle = C.soft; ctx.font = F.small;
  const loc = finding.gps && finding.gps.source !== 'none' ? coordsText(finding.gps) : '';
  ctx.fillText([loc ? 'Ubicación del hallazgo: ' + loc : 'Hallazgo sin ubicación verificable', `${evid.length} evidencia${evid.length === 1 ? '' : 's'}`].join(' · '), P, H - 50);
  ctx.textAlign = 'right'; ctx.fillStyle = C.petrol800; ctx.font = font(700, 22); ctx.fillText('Visitas de Campo · CASUR', W - P, H - 50); ctx.textAlign = 'left';
  return toBlob(canvas, 'image/png');
}
/** Compatibilidad: el nombre anterior genera ahora la ficha de seguimiento. */
export const findingCard = followupSheet;
export {locationLabel};
