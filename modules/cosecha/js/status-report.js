/* Reportes ejecutivos de cosecha, en páginas A4 de 1240 × 1754 px: estatus de productores, cosechas finalizadas, resultado por productor o finca
   y resultado de un lote. De las mismas páginas salen el PDF y la imagen. Todas las cifras vienen de results.js: las mismas de la pantalla.
   Un reporte es una lista de bloques (indicadores, título, tabla, mapa); el armado reparte las tablas en las páginas que hagan falta. */
import {num, pct, signed, date, dateTime, civil, plural} from '../../../core/harvest/format.js';
import {weekName} from '../../../core/harvest/program.js';
import {byFarm, byZone, total, tone} from './results.js';
import {NAME, DIC} from './compare.js';
import {drawMap} from './program-report.js';

const C = {ink: '#1E293B', soft: '#475569', faint: '#64748B', line: '#DCE4E9', petrol: '#143A46', band: '#EAF0F3', bg: '#F6F8FA', up: '#1F7A4D', down: '#B3372B', same: '#475569', warn: '#8A5A0B'};
const W = 1240, H = 1754, P = 56, IW = W - 2 * P, ROW = 38;
const T = v => v === null || v === undefined ? '—' : num(v, Math.abs(v) >= 1e5 ? 0 : 2), D = v => v === null || v === undefined ? '—' : signed(v, Math.abs(v) >= 1e5 ? 0 : 2), PC = v => v === null || v === undefined ? '—' : signed(v * 100, 1) + ' %', day = v => v ? date(v.slice(0, 10)) : '—';
const image = src => new Promise(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
/** Celda con color según el signo: verde arriba del oficial, rojo debajo. */
const V = (text, v) => ({t: text, tone: tone(v)}), tch = x => !x.tch ? (x.tons === null ? '—' : {t: x.unsettled ? 'por conciliar' : 'falta área', tone: 'warn', small: true}) : {t: T(x.tch.value) + (x.tch.partial ? ' parcial' : x.tch.confirmed ? '' : ' prov.'), tone: x.tch.confirmed && !x.tch.partial ? '' : 'warn'};
/** Lo que el total no puede decir en una fila: caña sin estimación y lotes sin área. */
const caveat = x => { const l = [x.extra ? `Real incluye ${T(x.extra.tons)} t de ${plural(x.extra.lots, 'lote')} sin estimación ${NAME.low}: no entran en el cumplimiento ni en las variaciones` : '', x.noArea ? `${plural(x.noArea, 'lote')} sin área cosechada: su TCH no entra en el total` : ''].filter(Boolean); return l.length ? {text: l.join('. ') + '.'} : null; };

/* ---------- Imagen satelital: los mismos mosaicos del mapa de la app. Si no hay conexión, el mapa sale sin fondo y lo dice. ---------- */
const TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const merc = (lon, lat, z) => { const n = 256 * 2 ** z, s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]; };
const rings = g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
export async function satelliteMap(g, shapes, x, y, w, h) {
  const pts = shapes.flatMap(s => rings(s.feature.geometry).flatMap(p => p[0])); if (!pts.length || !navigator.onLine) return false;
  const lon = pts.map(p => p[0]), lat = pts.map(p => p[1]), box = [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
  // Encuadre: el lote ocupa hasta el 80 % del espacio. Se pide el nivel de mosaicos igual o más fino y se reduce, para no perder nitidez.
  const [a18, b18] = merc(box[0], box[3], 18), [c18, d18] = merc(box[2], box[1], 18), fit = Math.min(w * .8 / Math.max(1, c18 - a18), h * .8 / Math.max(1, d18 - b18)), z = Math.max(10, Math.min(18, Math.ceil(18 + Math.log2(fit)))), k = Math.min(1.5, fit * 2 ** (18 - z)), T = 256 * k;
  const at = (lo, la) => merc(lo, la, z).map(v => v * k), [ax, ay] = at(box[0], box[3]), [bx, by] = at(box[2], box[1]), ox = (ax + bx) / 2 - w / 2, oy = (ay + by) / 2 - h / 2, jobs = [];
  for (let tx = Math.floor(ox / T); tx <= Math.floor((ox + w) / T); tx++) for (let ty = Math.floor(oy / T); ty <= Math.floor((oy + h) / T); ty++) jobs.push(Promise.race([image(TILES.replace('{z}', z).replace('{x}', tx).replace('{y}', ty)), new Promise(ok => setTimeout(() => ok(null), 7000))]).then(img => ({img, tx, ty})));
  const tiles = await Promise.all(jobs); if (tiles.some(t => !t.img)) return false;
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip();
  for (const t of tiles) g.drawImage(t.img, x + t.tx * T - ox, y + t.ty * T - oy, T + .5, T + .5);
  for (const s of shapes) { g.beginPath(); for (const poly of rings(s.feature.geometry)) for (const ring of poly) { ring.forEach(([lo, la], i) => { const [mx, my] = at(lo, la); i ? g.lineTo(x + mx - ox, y + my - oy) : g.moveTo(x + mx - ox, y + my - oy); }); g.closePath(); }
    g.fillStyle = s.color + '59'; g.fill('evenodd'); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#FFD54A'; g.stroke(); }
  g.font = '700 22px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const s of shapes) { const an = s.feature.properties?.anchor, ring = rings(s.feature.geometry)[0]?.[0] || [], c = Array.isArray(an) ? an : [ring.reduce((n, p) => n + p[0], 0) / ring.length, ring.reduce((n, p) => n + p[1], 0) / ring.length], [mx, my] = at(c[0], c[1]), label = String(s.row.lot.lot || ''); g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(label, x + mx - ox, y + my - oy); g.fillStyle = '#fff'; g.fillText(label, x + mx - ox, y + my - oy); }
  // Escala y atribución del proveedor.
  const mpp = 156543.03392 * Math.cos((box[1] + box[3]) / 2 * Math.PI / 180) / 2 ** z / k, m = [20, 50, 100, 200, 500, 1000, 2000, 5000].filter(v => v / mpp <= w * .3).pop() || 50, bw = m / mpp; g.textBaseline = 'alphabetic';
  g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(x + 14, y + h - 44, bw + 20, 32); g.fillStyle = C.ink; g.fillRect(x + 24, y + h - 22, bw, 4); g.font = '600 15px Inter, sans-serif'; g.textAlign = 'center'; g.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x + 24 + bw / 2, y + h - 27);
  g.font = '400 13px Inter, sans-serif'; g.textAlign = 'right'; const credit = 'Imagen: Esri, Maxar, Earthstar Geographics'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x + w - g.measureText(credit).width - 16, y + h - 24, g.measureText(credit).width + 16, 24); g.fillStyle = C.ink; g.fillText(credit, x + w - 8, y + h - 8);
  g.restore(); return true;
}

/* ---------- Armado de páginas ---------- */
/** @param m {kicker, title, zafra, cut, at, note} · @param blocks [{kpis}|{heading}|{table}|{text}|{map}] */
export async function pagesOf(m, blocks) {
  await Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 30px Inter`))).catch(() => {});
  const logo = await image(new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href), pages = [], bottom = H - 84; let g, y;
  const text = (s, x, yy, size = 20, color = C.ink, weight = 400, align = 'left', w = 0) => { g.font = `${weight} ${size}px Inter, sans-serif`; g.fillStyle = color; g.textAlign = align; let v = String(s ?? ''); if (w && g.measureText(v).width > w) { while (v.length > 1 && g.measureText(v + '…').width > w) v = v.slice(0, -1); v += '…'; } g.fillText(v, x, yy); return g.measureText(v).width; };
  const box = (x, yy, w, h, color, r = 10) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, yy, w, h, r); g.fill(); };
  const start = first => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; g = cv.getContext('2d'); g.textBaseline = 'alphabetic'; pages.push(cv); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const band = first ? 148 : 76; g.fillStyle = C.petrol; g.fillRect(0, 0, W, band);
    if (first) { if (logo) { box(P, 34, 176, 80, '#fff'); g.drawImage(logo, P + 12, 43, 152, 152 * logo.height / logo.width); } const X = P + (logo ? 200 : 0);
      text(m.kicker.toUpperCase(), X, 58, 19, '#BFD9E2', 700); let big = 38; while (big > 24 && (g.font = `700 ${big}px Inter, sans-serif`, g.measureText(m.title).width > 600)) big -= 2; text(m.title, X, 100, big, '#fff', 700, 'left', 600); text(`Zafra 20${m.zafra.replace('/', '-20')}`, X, 128, 19, '#DCEAEF');
      text('Negocios de Caña · CASUR', W - P, 58, 19, '#fff', 600, 'right'); text(m.cut ? `Báscula al ${date(m.cut.date)}${m.cut.incomplete ? ' · parcial' : ''}` : 'Sin báscula', W - P, 100, 23, '#fff', 700, 'right'); text(`Emitido el ${date(civil(m.at))}`, W - P, 128, 17, '#BFD9E2', 400, 'right'); }
    else { text(`${m.kicker} · ${m.title}`, P, 48, 22, '#fff', 700, 'left', 800); text(m.cut ? `Báscula al ${date(m.cut.date)}` : '', W - P, 48, 18, '#DCEAEF', 600, 'right'); }
    y = band + 26;
  };
  const room = h => { if (y + h > bottom) start(false); };
  const draw = {
    note(b) { g.font = '600 18px Inter, sans-serif'; const lines = ['']; for (const part of String(b.note).split(' · ')) { const cur = lines.at(-1), t = cur ? cur + ' · ' + part : part; if (cur && g.measureText(t).width > IW - 28) lines.push(part); else lines[lines.length - 1] = t; }   // la nota entera, en las líneas que haga falta
      const h = 14 + 26 * lines.length; box(P, y, IW, h, '#FBF1DC', 8); lines.forEach((s, i) => text(s, P + 14, y + 27 + 26 * i, 18, '#7A4E06', 600, 'left', IW - 28)); y += h + 14; },
    heading(b) { room(44 + ROW * 3); text(b.heading, P, y + 22, 23, C.petrol, 700); if (b.side) text(b.side, W - P, y + 22, 17, C.faint, 400, 'right'); y += 38; },
    text(b) { room(30); text(b.text, P, y + 16, 17, C.faint, 400, 'left', IW); y += 30; },
    kpis(b) { const n = b.kpis.length, cw = (IW - (n - 1) * 12) / n, h = b.small ? 78 : 104; room(h + 14);
      b.kpis.forEach((k, i) => { const x = P + i * (cw + 12); box(x, y, cw, h, C.bg); box(x, y, 5, h, k.tone ? C[k.tone] : k.accent || '#8FA3AE', 3); text(k.label, x + 18, y + 28, 16, C.soft, 600, 'left', cw - 26); if (k.tag) text(k.tag, x + cw - 10, y + 28, 13, C.warn, 700, 'right');
        let s = b.small ? 25 : 32; const v = String(k.value); while (s > 16 && (g.font = `700 ${s}px Inter, sans-serif`, g.measureText(v).width > cw - (k.unit ? 62 : 28))) s--; const tw = text(v, x + 18, y + (b.small ? 60 : 68), s, k.tone ? C[k.tone] : C.ink, 700); if (k.unit && v !== '—') text(k.unit, x + 24 + tw, y + (b.small ? 60 : 68), 16, C.soft, 600); if (k.sub && !b.small) text(k.sub, x + 18, y + 92, 14.5, C.faint, 400, 'left', cw - 26); }); y += h + 14; },
    table(b) { const cols = b.table.cols, sum = cols.reduce((n, c) => n + c.w, 0), xs = []; let x = P; for (const c of cols) { const w = c.w / sum * IW; xs.push([x, w]); x += w; }
      const head = () => { if (cols.every(c => !c.label)) return; box(P, y, IW, 40, C.petrol, 7); cols.forEach((c, i) => text(c.label, c.right ? xs[i][0] + xs[i][1] - 10 : xs[i][0] + 10, y + 26, 15.5, '#fff', 700, c.right ? 'right' : 'left', xs[i][1] - 12)); y += 44; };
      const line = (r, i, opt = {}) => { if (opt.band) box(P, y, IW, ROW, C.band, 6); else if (i % 2) { g.fillStyle = C.bg; g.fillRect(P, y, IW, ROW); }
        r.forEach((v, k) => { const o = v && typeof v === 'object' ? v : {t: v}, c = cols[k]; text(o.t ?? '', c.right ? xs[k][0] + xs[k][1] - 10 : xs[k][0] + 10 + (opt.indent && !k ? 16 : 0), y + 25, o.small ? 14 : 17, o.tone ? C[o.tone] : C.ink, opt.bold || o.bold || (!k && !opt.indent) ? 700 : o.tone && o.tone !== 'warn' ? 600 : 400, c.right ? 'right' : 'left', xs[k][1] - 14); }); y += ROW; };
      room(44 + ROW * 2); head(); let i = 0;
      for (const r of b.table.rows) { if (y + ROW > bottom) { start(false); head(); } if (r.section) { g.fillStyle = C.band; g.fillRect(P, y, IW, ROW - 4); text(r.section, P + 10, y + 23, 16.5, C.petrol, 700, 'left', IW * .6); if (r.side) text(r.side, W - P - 10, y + 23, 15, C.soft, 600, 'right'); y += ROW - 2; i = 0; continue; } line(r.cells || r, i++, {indent: r.indent, bold: r.bold, band: r.band}); }
      if (b.table.foot) { if (y + ROW + 6 > bottom) { start(false); head(); } y += 4; line(b.table.foot, 0, {bold: true, band: true}); }
      y += 22; },
    async map(b) { const h = b.map.h; room(h + 60); if (b.map.title) { text(b.map.title, P, y + 20, 21, C.petrol, 700); y += 34; }
      const sat = await satelliteMap(g, b.map.shapes, P, y, IW, h).catch(() => false); if (!sat) { drawMap(g, b.map.shapes, P, y, IW, h); text('Sin imagen satelital: se muestra el contorno del lote.', P + 14, y + h - 14, 15, C.faint); }
      g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.roundRect(P, y, IW, h, 12); g.stroke(); y += h + 20; },
  };
  start(true); if (m.note) await draw.note({note: m.note});
  for (const b of blocks.filter(Boolean)) await draw[Object.keys(b).find(k => draw[k])](b);
  pages.forEach((p, i) => { g = p.getContext('2d'); g.fillStyle = C.line; g.fillRect(P, H - 62, IW, 2); text('Negocios de Caña · CASUR', P, H - 30, 17, C.soft, 600); if (m.foot) text(m.foot, W / 2, H - 30, 15, C.faint, 400, 'center'); if (pages.length > 1) text(`Página ${i + 1} de ${pages.length}`, W - P, H - 30, 17, C.soft, 600, 'right'); });
  return pages;
}

/* ---------- Contenido de cada reporte ---------- */
const R_ = (label, w = 1) => ({label, w, right: true}), L_ = (label, w) => ({label, w});
const COLS = {
  cosecha: first => [L_(first, 3), R_('Lotes', .7), R_('Área prog.'), R_('Área cort.'), R_('TCH of.'), R_('TCH prov.', 1.15), R_(`${NAME.plan} t`, 1.25), R_('Real t', 1.25), R_('Cumpl.')],
  final: (first, w = 2.8) => [L_(first, w), R_('Lotes', .65), R_('Área cos.'), R_('TCH of.', .9), R_('TCH real', 1.1), R_('Var. TCH'), R_(`${NAME.plan} t`, 1.2), R_('Real t', 1.2), R_('Var. t', 1.15), R_('Var. %', .95)]};
const cosecha = (name, x) => [name, num(x.lots, 0), T(x.official?.area), T(x.harvested), T(x.official?.tch), tch(x), T(x.official?.tons), {t: T(x.tons), bold: true}, x.official?.share === null || !x.official ? '—' : pct(x.official.share)];
const final = (name, x) => [name, num(x.lots, 0), T(x.harvested), T(x.official?.tchSame ?? x.official?.tch), tch(x), V(D(x.official?.tchChange), x.official?.tchChange), T(x.official?.tons), {t: T(x.tons), bold: true}, V(D(x.official?.surplus), x.official?.surplus), V(PC(x.official?.change), x.official?.change)];
const kpi = (label, value, unit = '', more = {}) => ({label, value, unit, ...more});
/** Bloque interno: el reestimado de diciembre, siempre aparte y marcado como no oficial. */
const internal = (R, on) => !on || !R.plan.dic ? [] : [{heading: `Comparativo interno · ${DIC.plan}`, side: DIC.tag}, {table: {cols: [L_('Grupo', 2.4), R_('Lotes', .8), R_(`${DIC.short} t`, 1.3), R_('Real t', 1.3), R_('Cumpl.'), R_('Var. t', 1.2), R_('Por cosechar t', 1.4)],
  rows: [['En cosecha', R.active], ['Finalizados', R.final], ['Pendientes', R.pending]].filter(x => x[1].count && x[1].dic).map(([n, x]) => [n, num(x.lots, 0), T(x.dic.tons), T(x.tons), x.dic.share === null ? '—' : pct(x.dic.share), n === 'Finalizados' ? V(D(x.dic.surplus), x.dic.surplus) : '—', T(x.pendingDic)]), foot: ['Total', num(R.plan.lots, 0), T(R.plan.dic.tons), T(R.plan.tons), R.plan.dic.share === null ? '—' : pct(R.plan.dic.share), '', T(R.plan.pendingDic)]}}];
const general = R => { const p = R.plan, o = p.official; return [{kpis: [kpi(`${NAME.plan}`, T(o?.tons), 't'), kpi('Real', T(p.tons ?? 0), 't', {accent: '#1B6F8A'}), kpi('Cumplimiento', o?.share === null || !o ? '—' : pct(o.share), '', {accent: '#1B6F8A'}), kpi('Por cosechar', T(p.pending), 't', {sub: 'Estimado de lotes sin finalizar'})]},
  {small: true, kpis: [kpi('Área programada', T(o?.area), 'ha'), kpi('Área cosechada', T(p.harvested), 'ha'), kpi('En cosecha', num(R.active.lots, 0), R.active.lots === 1 ? 'lote' : 'lotes'), kpi('Finalizados', num(R.final.lots, 0), R.final.lots === 1 ? 'lote' : 'lotes'), kpi('Pendientes', num(R.pending.lots, 0), R.pending.lots === 1 ? 'lote' : 'lotes')]}]; };
const outcome = x => { const o = x.official; return [{kpis: [kpi(`${NAME.plan} de los finalizados`, T(o?.tons), 't'), kpi('Real', T(x.tons), 't', {accent: '#1B6F8A'}), kpi(o?.surplus < 0 ? 'Déficit' : 'Excedente', D(o?.surplus), 't', {tone: tone(o?.surplus)}), kpi('Variación', PC(o?.change), '', {tone: tone(o?.change)})]},
  {small: true, kpis: [kpi('Área cosechada', T(x.harvested), 'ha'), kpi('TCH oficial', T(o?.tchSame ?? o?.tch)), kpi('TCH real', x.tch ? T(x.tch.value) + (x.tch.confirmed ? '' : ' prov.') : '—'), kpi('Var. TCH', D(o?.tchChange), '', {tone: tone(o?.tchChange)}), kpi('Lotes', num(x.lots, 0))]}]; };
const farmRows = (kind, group, line, by = byFarm) => { const farms = by(group.units); return {rows: farms.map(f => line(f.name, f)), foot: farms.length > 1 ? line(kind === 'final' ? 'Resultado de los finalizados' : 'Total en cosecha', group) : null}; };

/** 1 · Estatus ejecutivo: resumen, productores en cosecha y productores con cosechas finalizadas. */
export function statusReport(R, m, {withDic = false, zones = null} = {}) {
  const by = zones ? u => byZone(u, zones) : byFarm, who = zones ? 'Zona' : 'Productor', all = zones ? byZone(R.units, zones) : [];
  return pagesOf({...m, kicker: 'Estatus de cosecha'}, [...general(R), caveat({extra: R.plan.extra, noArea: R.active.noArea}),
  R.active.count ? {heading: zones ? 'En cosecha, por zona' : 'Productores en cosecha', side: `${plural(R.active.lots, 'lote')} · cumplimiento a la fecha`} : null, R.active.count ? {table: {cols: COLS.cosecha(who), ...farmRows('cosecha', R.active, cosecha, by)}} : null,
  R.final.count ? {heading: zones ? 'Cosechas finalizadas, por zona' : 'Productores con cosechas finalizadas', side: `${plural(R.final.lots, 'lote')} · contra su propia estimación`} : null, R.final.count ? {table: {cols: COLS.final(who), ...farmRows('final', R.final, final, by)}} : null,
  all.length > 1 ? {heading: 'Plan completo, por zona'} : null, all.length > 1 ? {table: {cols: [L_('Zona', 2.6), R_('Lotes', .8), R_('Área prog.', 1.1), R_(`${NAME.plan} t`, 1.3), R_('Real t', 1.3), R_('Cumpl.'), R_('Por cosechar t', 1.4)], rows: all.map(z => [z.name, num(z.lots, 0), T(z.official?.area), T(z.official?.tons), {t: T(z.tons), bold: true}, z.official?.share === null || !z.official ? '—' : pct(z.official.share), T(z.pending)]), foot: ['Total', num(R.plan.lots, 0), T(R.plan.official?.area), T(R.plan.official?.tons), T(R.plan.tons), R.plan.official?.share === null || !R.plan.official ? '—' : pct(R.plan.official.share), T(R.plan.pending)]}} : null,
  !R.active.count && !R.final.count ? {text: 'Todavía no hay lotes en cosecha ni finalizados.'} : null, ...internal(R, withDic)]);
}
/** 2 · Resultado de cosechas finalizadas, con el orden que se elija: por toneladas o por TCH. */
export function finalReport(R, m, {order = 'tons', withDic = false} = {}) {
  const x = R.final, key = u => order === 'tch' ? u.official?.tchChange ?? Infinity : u.official?.surplus ?? Infinity, farms = byFarm(x.units).sort((a, b) => key(a) - key(b)), lots = x.units.slice().sort((a, b) => key(a) - key(b));
  return pagesOf({...m, kicker: 'Cosechas finalizadas'}, !x.count ? [{text: 'Todavía no hay cosechas finalizadas.'}] : [...outcome(x), {small: true, kpis: [kpi('Superaron su estimación', num(x.over, 0), x.over === 1 ? 'lote' : 'lotes', {tone: 'up'}), kpi('No la alcanzaron', num(x.under, 0), x.under === 1 ? 'lote' : 'lotes', {tone: 'down'}), kpi('Productores', num(farms.length, 0))]},
    {heading: 'Por productor', side: order === 'tch' ? 'De menor a mayor variación de TCH' : 'De mayor déficit a mayor excedente'}, {table: {cols: COLS.final('Productor'), rows: farms.map(f => final(f.name, f)), foot: final('Total', x)}},
    caveat({extra: x.extra}), {heading: 'Por lote'}, {table: {cols: COLS.final('Productor y lote', 4.6).filter((_, i) => i !== 1), rows: lots.map(u => final(`${u.producer} · ${u.name}`, u).filter((_, i) => i !== 1))}}, x.noArea ? {text: `${plural(x.noArea, 'lote')} sin área cosechada registrada: su TCH no entra en el total.`} : null,
    ...(withDic && x.dic ? [{heading: `Contra el ${DIC.plan}`, side: DIC.tag}, {small: true, kpis: [kpi(`${DIC.short} de los finalizados`, T(x.dic.tons), 't'), kpi('Real', T(x.tons), 't'), kpi('Variación', D(x.dic.surplus), 't', {tone: tone(x.dic.surplus)}), kpi('Variación', PC(x.dic.change), '', {tone: tone(x.dic.change)})]}] : [])]);
}
const STATE = {final: 'Finalizado', cosecha: 'En cosecha', pendiente: 'Pendiente'}, ORDER = {final: 0, cosecha: 1, pendiente: 2};
/** 3 · Resultado por productor, finca o selección: consolidado y tabla por lote. `which`: todos, final o cosecha. */
export function farmReport(R, m, {which = 'todos', withDic = false} = {}) {
  const units = which === 'todos' ? R.units : R[which === 'final' ? 'final' : 'active'].units, all = total(units), farms = byFarm(units), o = all.official, done = which === 'final';
  const cols = [L_('Lote', 1.7), L_('Estado', 1.35), R_('Área prog.'), R_('Área cos.'), R_('TCH of.', .9), R_('TCH real', 1.15), R_(`${NAME.plan} t`, 1.2), R_('Real t', 1.2), R_('Var. t', 1.15), R_('Cumpl.', .95), ...(withDic ? [R_(`${DIC.short} t`, 1.25)] : [])];
  const closedAll = units.length > 0 && units.every(u => u.state === 'final'), line = (name, u, st) => [name, st, T(u.official?.area), T(u.harvested), T(u.official?.tch), tch(u), T(u.official?.tons), {t: T(u.tons), bold: true}, u.state === 'final' || st === '' && closedAll ? V(D(u.official?.surplus), u.official?.surplus) : '—', u.official?.share === null || !u.official ? '—' : pct(u.official.share), ...(withDic ? [T(u.dic?.tons)] : [])];
  const rows = farms.flatMap(f => [...(farms.length > 1 ? [{section: f.name, side: `${plural(f.lots, 'lote')} · ${T(f.tons)} t`}] : []), ...f.units.slice().sort((a, b) => ORDER[a.state] - ORDER[b.state]).map(u => line(u.name, u, STATE[u.state] + (u.suggested ? ' · cierre sugerido' : '')))]);
  return pagesOf({...m, kicker: 'Resultado por productor'}, !units.length ? [{text: 'No hay lotes para mostrar con esa selección.'}] : [...(done ? outcome(all) : [{kpis: [kpi(NAME.plan, T(o?.tons), 't'), kpi('Real', T(all.tons ?? 0), 't', {accent: '#1B6F8A'}), kpi('Cumplimiento', o?.share === null || !o ? '—' : pct(o.share)), kpi('Por cosechar', T(all.pending), 't')]},
    {small: true, kpis: [kpi('Área programada', T(o?.area), 'ha'), kpi('Área cosechada', T(all.harvested), 'ha'), kpi('TCH oficial', T(o?.tch)), kpi('TCH real', all.tch ? T(all.tch.value) + (all.tch.confirmed ? '' : ' prov.') : '—'), kpi('Lotes', num(all.lots, 0))]}]),
    caveat(all), {heading: 'Detalle por lote', side: which === 'final' ? 'Solo finalizados' : which === 'cosecha' ? 'Solo en cosecha' : ''}, {table: {cols, rows, foot: line('Total', all, '')}}, withDic ? {text: `${DIC.plan}: ${DIC.tag.toLowerCase()}.`} : null]);
}
/** 4 · Resultado de un lote (o de un grupo que no se puede separar), en una sola página y con su mapa. */
export function lotReport(u, m, {shapes = [], withDic = false} = {}) {
  if (!u) return pagesOf({...m, kicker: 'Resultado de lote'}, [{text: 'Este lote no tiene estimación oficial ni entregas: todavía no hay resultado que informar.'}]);
  const o = u.official, done = u.state === 'final', two = (a, b) => ({cols: [L_('', 2.2), R_(a, 1.4), L_('', 2.2), R_(b, 1.4)]}), F = (k, v) => [k, typeof v === 'object' ? v : {t: v, bold: true}];
  const rows = [[...F('Área oficial', `${T(o?.area)} ha`), ...F('Toneladas oficiales', `${T(o?.tons)} t`)], [...F('Área cosechada', u.harvested === null ? '—' : `${T(u.harvested)} ha`), ...F('Toneladas reales', `${T(u.tons)} t`)],
    [...F('TCH oficial', T(o?.tch)), ...F(done ? (o?.surplus < 0 ? 'Déficit' : 'Excedente') : 'Variación a la fecha', done ? {...V(`${D(o?.surplus)} t`, o?.surplus), bold: true} : `${D(o?.surplus)} t`)], [...F(u.tch?.confirmed ? 'TCH real' : 'TCH real provisional', u.tch ? T(u.tch.value) : u.why || '—'), ...F('Variación', done ? {...V(PC(o?.change), o?.change), bold: true} : PC(o?.change))],
    [...F('Variación de TCH', {...V(D(o?.tchChange), o?.tchChange), bold: true}), ...F('Superficie sin cosechar', u.uncut === null ? '—' : `${T(u.uncut)} ha`)], [...F('Primer ingreso de caña', dateTime(u.first)), ...F('Fecha de finalización', day(u.closed))], [...F('Último ingreso', dateTime(u.last)), ...F('Semana programada', u.week ? weekName(u.week) : '—')],
    ...(withDic && u.dic ? [[...F(`${DIC.plan} · ${DIC.tag.toLowerCase()}`, `${T(u.dic.tons)} t`), ...F(`Cumplimiento del ${DIC.short.toLowerCase()}`, u.dic.share === null ? '—' : pct(u.dic.share))]] : [])];
  return pagesOf({...m, kicker: 'Resultado de lote'}, [{kpis: [kpi('Estado', STATE[u.state], '', {accent: done ? C.up : '#1B6F8A'}), kpi('Avance físico', u.physical === null ? '—' : pct(u.physical), '', {sub: 'Área cosechada ÷ área oficial'}), kpi('Cumplimiento', o?.share === null || !o ? '—' : pct(o.share), '', {sub: 'Toneladas reales ÷ oficiales'}), kpi('TCH real', u.tch ? T(u.tch.value) : '—', '', {tag: u.tch && !u.tch.confirmed ? 'Provisional' : '', sub: `Oficial ${T(o?.tch)}`})]},
    {table: {...two('', ''), rows}}, shapes.length ? {map: {title: 'Ubicación', shapes, h: withDic && u.dic ? 880 : 920}} : {text: 'El lote no tiene polígono en el Maestro.'}]);
}
