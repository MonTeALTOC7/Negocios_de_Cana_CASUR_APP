/* Motor común de informes de Visitas (sin DOM: genera HTML/SVG como texto, verificable en Node).
   - Seis tipos de documento con un mismo encabezado, pie, mapa, cronología y opciones de impresión.
   - Mapa de finca vectorial: contorno de la finca como unión de sus suertes, suertes visitadas resaltadas, norte,
     barra de escala, leyenda y puntos GPS numerados (solo ubicaciones verificables: nunca centroides ni
     aproximaciones). Funciona offline: no usa teselas.
   - Cronología flexible: los eventos que existan, en orden ascendente o descendente; sin etapas supuestas.
   - Impresión en color o en escala de grises; la legibilidad no depende del color (números, grosores, tramas). */
import {gpsCase} from './label-model.js';
import {eventNote} from './rules.js';
import {civilParts} from './dates.js';

export const REPORT_TYPES = [
  {id: 'visita', title: 'Informe de visita', scope: 'Una visita de campo con sus hallazgos, evidencias y registros'},
  {id: 'hallazgo', title: 'Informe de hallazgo', scope: 'Un hallazgo con su seguimiento y antes/después'},
  {id: 'productor', title: 'Expediente técnico del productor', scope: 'Historial de una finca: suertes, visitas, hallazgos y gestión'},
  {id: 'periodo', title: 'Gestión del período', scope: 'Indicadores y registros de un rango de fechas (opcional por técnico)'},
  {id: 'pendientes', title: 'Agenda de seguimiento', scope: 'Solo compromisos acordados y seguimientos activados'},
  {id: 'evidencias', title: 'Evidencias fotográficas', scope: 'Fotografías de un período por productor'},
];
/** Productos documentales INDIVIDUALES (se generan desde la ficha del registro, con el mismo motor y opciones). */
export const INDIVIDUAL_TYPES = [
  {id: 'evidencia', title: 'Evidencia de campo', from: 'Ficha de la evidencia'},
  {id: 'hallazgo', title: 'Reporte de hallazgo técnico', from: 'Ficha del hallazgo'},
  {id: 'visita', title: 'Informe de visita técnica', from: 'Ficha de la visita'},
  {id: 'atencion', title: 'Informe de atención al productor', from: 'Ficha de la atención'},
  {id: 'solicitud', title: 'Reporte de solicitud de insumos, labores o servicios', from: 'Ficha de la solicitud'},
  {id: 'ficha', title: 'Ficha de seguimiento', from: 'Hallazgo o registro vinculado a un hallazgo'},
];

/* ---------- Filtros en cascada del informe de evidencias (todos opcionales) ----------
   Orden: zona → productor → finca → suerte → tema. Las opciones de cada nivel salen de las fotos que pasan los
   niveles anteriores; un valor que deja de existir se descarta. En el Maestro la finca (hacienda) se identifica por
   el código del productor, así que productor y finca se acotan mutuamente. */
export const EVIDENCE_LEVELS = ['zona', 'productor', 'finca', 'suerte', 'tema'];
const NONE = '__none';
export function evidenceCascade(photos, filters = {}, {topicOf = () => ({id: NONE, label: 'Sin tema'})} = {}) {
  const code = p => String(p.producer?.code ?? p.producerCode ?? '') || NONE;
  const val = {zona: p => p.producer?.zone || NONE, productor: code, finca: code, suerte: p => p.lotKey || NONE, tema: p => topicOf(p).id};
  const label = {zona: (v, p) => v === NONE ? 'Sin zona' : v, productor: (v, p) => v === NONE ? 'Sin identificar' : p.producer?.name || p.producerName || v,
    finca: v => v === NONE ? 'Sin hacienda' : 'Hacienda ' + v, suerte: v => v === NONE ? 'Finca completa / sin suerte' : 'Suerte ' + String(v).split('|')[1], tema: (v, p) => topicOf(p).label};
  const f = {}, options = {};
  let pool = photos;
  for (const lvl of EVIDENCE_LEVELS) {
    const m = new Map(); for (const p of pool) { const v = val[lvl](p); if (!m.has(v)) m.set(v, label[lvl](v, p)); }
    options[lvl] = [...m].sort((a, b) => a[0] === NONE ? 1 : b[0] === NONE ? -1 : a[1].localeCompare(b[1], 'es', {numeric: true}));
    const want = filters[lvl] || ''; if (want && m.has(want)) { f[lvl] = want; pool = pool.filter(p => val[lvl](p) === want); }
  }
  const applied = EVIDENCE_LEVELS.filter(l => f[l]).map(l => options[l].find(o => o[0] === f[l])[1]);
  return {filters: f, options, photos: pool, applied};
}

export const DEFAULT_OPTIONS = {color: 'color', chrono: 'asc', photos: true, map: true, detail: 'detallado', audience: 'interno'};
export function normalizeOptions(o = {}) {
  return {color: o.color === 'gris' ? 'gris' : 'color', chrono: o.chrono === 'desc' ? 'desc' : 'asc', photos: o.photos !== false, map: o.map !== false, detail: o.detail === 'resumido' ? 'resumido' : 'detallado', audience: o.audience === 'compartir' ? 'compartir' : 'interno'};
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const pad2 = n => String(n).padStart(2, '0');
const fdate = iso => { const d = civilParts(iso); return d ? `${pad2(d.day)}-${MONTHS[d.month - 1]}-${d.year}` : ''; };
const ftime = iso => { if (!iso || String(iso).length === 10) return ''; const d = civilParts(iso); return d ? `${pad2(d.hour)}:${pad2(d.minute)}` : ''; };

/* ---------- Cronología ---------- */
/** Ordena eventos {at, label, text?, note?, by?} y descarta los que no tienen fecha (no se inventan). */
export function orderEvents(events, order = 'asc') {
  const list = events.filter(e => e && e.at).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return order === 'desc' ? list.reverse() : list;
}
export function chronologyTable(events, {order = 'asc', empty = ''} = {}) {
  const list = orderEvents(events, order);
  if (!list.length) return empty;
  return `<table class="vc-report__chrono"><thead><tr><th>Fecha</th><th>Evento</th><th>Detalle</th></tr></thead><tbody>${list.map(e => `<tr><td>${fdate(e.at)}${ftime(e.at) ? ' ' + ftime(e.at) : ''}</td><td>${esc(e.label)}</td><td>${esc([e.text, e.note, e.by].filter(Boolean).join(' · ') || '—')}</td></tr>`).join('')}</tbody></table>`;
}
const CREATED = {recomendacion: 'Recomendación emitida', solicitud: 'Solicitud recibida', compromiso: 'Compromiso acordado', atencion: 'Atención al productor'};
/** Cronología de una visita: inicio, hallazgos, registros y su gestión, evidencias y cierre. */
export function visitEvents({visit, findings = [], followups = [], photos = [], kindLabel = k => k, stateLabel = (k, s) => s}) {
  photos = photos.filter(p => !p.deletedAt); findings = findings.filter(f => !f.deletedAt);   // lo eliminado no se informa
  const ev = [{at: visit.startedAt, label: 'Inicio de la visita'}];
  for (const f of findings) ev.push({at: f.observedAt, label: 'Hallazgo registrado', text: f.categoryLabel || '', note: f.lotLabel || ''});
  for (const x of followups.filter(x => !x.removedFromVisit && !x.deletedAt)) {
    ev.push({at: x.attendedAt || x.createdAt, label: CREATED[x.kind] || kindLabel(x.kind), text: x.text || ''});
    for (const h of (x.history || []).slice(1)) ev.push({at: h.at, label: `${kindLabel(x.kind)}: ${h.event ? h.event.toLowerCase() : stateLabel(x.kind, h.state)}`, note: eventNote(h), by: h.by || ''});
    for (const h of x.followup?.history || []) ev.push({at: h.at, label: `Seguimiento ${h.action}`, note: [h.dueDate ? 'para el ' + fdate(h.dueDate) : '', h.reason || h.note || ''].filter(Boolean).join(' · ')});
  }
  if (photos.length) { const first = photos.reduce((a, p) => (p.takenAt || p.addedAt) < (a.takenAt || a.addedAt) ? p : a); ev.push({at: first.takenAt || first.addedAt, label: `${photos.length} evidencia${photos.length === 1 ? '' : 's'} fotográfica${photos.length === 1 ? '' : 's'}`}); }
  for (const r of visit.revisions || []) ev.push({at: r.at, label: r.kind === 'ubicacion' ? 'Ubicación corregida' : r.afterClose ? 'Edición posterior al cierre' : 'Edición', note: r.reason || '', by: r.by || ''});
  if (visit.closedAt) ev.push({at: visit.closedAt, label: 'Visita finalizada'});
  return ev;
}

/* ---------- Mapa de finca ---------- */
const partsOf = g => !g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
const ringArea = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
/** Puntos GPS numerados en orden cronológico; solo los verificables (exacta, fuera o sin geometría). */
export function numberedPoints(items) {
  return items.map(it => ({...it, gc: gpsCase(it.loc)})).filter(it => it.gc.point).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')))
    .map((it, i) => ({n: i + 1, lat: it.gc.point.lat, lon: it.gc.point.lon, accuracy: it.gc.point.accuracy, label: it.label || '', lot: it.lot || '', at: it.at || ''}));
}
/** Valor de escala «redondo» (1-2-5 × 10^n) que no supere `maxM`. */
export function niceScale(maxM) { const p = 10 ** Math.floor(Math.log10(Math.max(maxM, 1e-9))); return [5, 2, 1].map(f => f * p).find(v => v <= maxM) || p; }

/** SVG del mapa de finca. features: geometrías (fragmentadas) de las suertes de la finca. */
export function farmMapSvg(features, {highlight = new Set(), labels = new Map(), points = [], width = 720, height = 400, title = 'Mapa de la finca', pointNote = true} = {}) {
  if (!features?.length) return '';
  const W = width, H = height, pad = 30;
  const coords = features.flatMap(f => partsOf(f.geometry).map(p => p[0])).flat().concat(points.map(p => [p.lon, p.lat]));
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [a, b] of coords) { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, a); y1 = Math.max(y1, b); }
  const k = Math.cos((y0 + y1) / 2 * Math.PI / 180), s = Math.min((W - pad * 2) / Math.max((x1 - x0) * k, 1e-7), (H - pad * 2 - 18) / Math.max(y1 - y0, 1e-7));
  const P = ([a, b]) => [W / 2 + (a - (x0 + x1) / 2) * k * s, H / 2 - 6 - (b - (y0 + y1) / 2) * s];
  const f1 = n => n.toFixed(1), dOf = list => list.flatMap(f => partsOf(f.geometry)).map(poly => poly.map(r => 'M' + r.map(pt => P(pt).map(f1).join(',')).join('L') + 'Z').join('')).join('');
  const groups = new Map(); for (const f of features) { const id = String(f.properties?.lotId || '').toUpperCase(); if (!groups.has(id)) groups.set(id, []); groups.get(id).push(f); }
  const hl = new Set([...highlight].map(x => String(x).toUpperCase()));
  // Capa 1: contorno de la finca (trazo grueso detrás de todo: solo asoma el borde exterior de la unión).
  const contour = `<path class="m-contour" d="${dOf(features)}" fill="none" stroke="#0F2A33" stroke-width="5" stroke-linejoin="round"/>`;
  // Capa 2: cada suerte = borde + relleno opaco con trazo del mismo color (tapa rendijas y líneas internas de fragmentos).
  const lots = [...groups].map(([id, g]) => { const on = hl.has(id), fill = on ? '#B7D5DF' : '#EEF2F5', line = on ? '#1B4D5C' : '#A9B6C2', d = dOf(g);
    return `<g data-lot="${esc(id)}"><path d="${d}" fill="${fill}" stroke="${line}" stroke-width="${on ? 2.4 : 1.6}" stroke-linejoin="round"/><path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="1.2" stroke-linejoin="round"/></g>`; }).join('');
  const lbl = [...groups].filter(([id]) => labels.has(id)).map(([id, g]) => {
    const ring = g.flatMap(f => partsOf(f.geometry).map(p => p[0])).sort((a, b) => ringArea(b) - ringArea(a))[0];
    const c = ring.reduce((acc, pt) => { const [px, py] = P(pt); return [acc[0] + px / ring.length, acc[1] + py / ring.length]; }, [0, 0]);
    return `<text x="${f1(c[0])}" y="${f1(c[1])}" font-size="11" font-weight="800" fill="#0F2A33" stroke="#fff" stroke-width="3" paint-order="stroke" text-anchor="middle" dominant-baseline="middle">${esc(labels.get(id))}</text>`; }).join('');
  const pts = points.map(p => { const [a, b] = P([p.lon, p.lat]); return `<g class="m-point"><circle cx="${f1(a)}" cy="${f1(b)}" r="8.5" fill="#B42318" stroke="#fff" stroke-width="2"/><text x="${f1(a)}" y="${f1(b + 0.5)}" font-size="9.5" font-weight="800" fill="#fff" text-anchor="middle" dominant-baseline="middle">${p.n}</text></g>`; }).join('');
  // Norte y escala.
  const north = `<g class="m-north" transform="translate(${W - 24},14)"><path d="M0 0 L8 20 L0 15 L-8 20 Z" fill="#0F2A33"/><text x="0" y="32" font-size="11" font-weight="800" fill="#0F2A33" text-anchor="middle">N</text></g>`;
  const mPerPx = 111320 / s, m = niceScale(W * 0.22 * mPerPx), px = m / mPerPx;
  const scale = `<g class="m-scale" transform="translate(${pad},${H - 14})"><rect x="-6" y="-20" width="${f1(px + 12)}" height="26" fill="#fff" fill-opacity=".85" rx="3"/><path d="M0 -6 V0 H${f1(px)} V-6" fill="none" stroke="#0F2A33" stroke-width="2"/><path d="M0 0 H${f1(px / 2)}" stroke="#0F2A33" stroke-width="4"/><text x="${f1(px / 2)}" y="-9" font-size="10" font-weight="700" fill="#0F2A33" text-anchor="middle">${m >= 1000 ? m / 1000 + ' km' : m + ' m'}</text></g>`;
  return `<figure class="vc-report__map"><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(title)}" style="background:#F7F9FA;border:1px solid #CBD5E1;border-radius:6px">${contour}${lots}${lbl}${pts}${north}${scale}</svg>
    <figcaption class="vc-report__legend"><span><i class="lg-sw lg-sw--on"></i>Suerte visitada o con registros</span><span><i class="lg-sw"></i>Otras suertes de la finca</span><span><i class="lg-line"></i>Contorno de la finca</span>${points.length ? '<span><i class="lg-pt">1</i>Punto GPS verificable (numerado por hora)</span>' : pointNote ? '<span>Sin puntos GPS verificables</span>' : ''}</figcaption></figure>
    ${points.length ? `<table class="vc-report__points"><thead><tr><th>N.º</th><th>Registro</th><th>Suerte</th><th>Fecha</th><th>Coordenadas</th></tr></thead><tbody>${points.map(p => `<tr><td><strong>${p.n}</strong></td><td>${esc(p.label)}</td><td>${esc(p.lot || '—')}</td><td>${fdate(p.at)} ${ftime(p.at)}</td><td>${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}${Number.isFinite(p.accuracy) ? ` · ±${p.accuracy} m` : ''}</td></tr>`).join('')}</tbody></table>` : ''}`;
}

/** Envoltura de un documento con las opciones de impresión (clase de escala de grises). */
export const docClass = opts => `vc-report${normalizeOptions(opts).color === 'gris' ? ' vc-report--gris' : ''}`;
