/* Informe comparativo de la zafra, para productores y gerencia: plan oficial, diciembre y real en la misma página. Usa las cuentas de la pantalla.
   Se dibuja una vez por página y de ahí salen la imagen y el PDF. Sin nombres de archivo ni explicaciones: solo resultados. */
import {num, pct, signed, date, civil} from '../../../core/harvest/format.js';
import {weekShort} from '../../../core/harvest/program.js';
import {drawMap} from './program-report.js';
import {scale, compact} from './charts.js';
import {NAME, DIC} from './compare.js';

export const C = {ink: '#1E293B', soft: '#475569', faint: '#64748B', line: '#DCE4E9', petrol: '#143A46', band: '#EEF3F6', bg: '#F6F8FA', plan: '#8FA3AE', dic: '#D9912B', real: '#1B6F8A', wash: '#E6F0F3'};
const T = v => v === null || v === undefined || !Number.isFinite(v) ? '—' : num(v, Math.abs(v) >= 1e5 ? 0 : 2), D = v => v === null || v === undefined ? '—' : signed(v, Math.abs(v) >= 1e5 ? 0 : 2);
const image = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

/**
 * @param m {title, zafra, at, cut, c (compare), curve, groups: [{name, ...compare}], groupName, loose, map: {shapes, legend, label} | null}
 */
export async function executivePages(m) {
  await Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 30px Inter`))).catch(() => {});
  const logo = await image(new URL('../../../shared/assets/brand/casur-logo.png', import.meta.url).href), W = 1240, H = 1754, P = 64, IW = W - 2 * P, bottom = H - 92, pages = [], has = m.dual ?? m.c.dic.tons !== null; let g, y;
  const text = (s, x, yy, size = 22, color = C.ink, weight = 400, align = 'left', w = 0) => { g.font = `${weight} ${size}px Inter, sans-serif`; g.fillStyle = color; g.textAlign = align; let v = String(s ?? ''); if (w && g.measureText(v).width > w) { while (v.length > 1 && g.measureText(v + '…').width > w) v = v.slice(0, -1); v += '…'; } g.fillText(v, x, yy); return g.measureText(v).width; };
  const fit = (s, x, yy, size, color, weight, align, w) => { while (size > 14 && (g.font = `${weight} ${size}px Inter, sans-serif`, g.measureText(s).width > w)) size--; return text(s, x, yy, size, color, weight, align); };
  const box = (x, yy, w, h, color, r = 14) => { if (w <= 0) return; g.fillStyle = color; g.beginPath(); g.roundRect(x, yy, w, h, r); g.fill(); };
  const start = first => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; g = cv.getContext('2d'); g.textBaseline = 'alphabetic'; pages.push(cv); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); const band = first ? 176 : 92;
    const grad = g.createLinearGradient(0, 0, W, band); grad.addColorStop(0, '#0F2A33'); grad.addColorStop(1, '#1B4D5C'); g.fillStyle = grad; g.fillRect(0, 0, W, band);
    if (first) { if (logo) { box(P, 46, 200, 86, '#fff'); g.drawImage(logo, P + 12, 55, 176, 176 * logo.height / logo.width); } const X = P + (logo ? 226 : 0); text('AVANCE DE ZAFRA', X, 70, 23, '#BFD9E2', 700); fit(m.title, X, 118, 44, '#fff', 700, 'left', 560); text(`Zafra 20${m.zafra.replace('/', '-20')}`, X, 152, 23, '#DCEAEF');
      text('Negocios de Caña · CASUR', W - P, 70, 23, '#fff', 600, 'right'); text(m.cut ? `Al ${date(m.cut.date)}${m.cut.incomplete ? ' · parcial' : ''}` : 'Sin báscula', W - P, 118, 27, '#fff', 700, 'right'); text(`Emitido el ${date(civil(m.at))}`, W - P, 152, 20, '#BFD9E2', 400, 'right'); }
    else { text(m.title, P, 58, 28, '#fff', 700, 'left', 760); text(m.cut ? `Al ${date(m.cut.date)}${m.cut.incomplete ? ' · parcial' : ''}` : '', W - P, 58, 22, '#DCEAEF', 600, 'right'); }
    y = band + 30;
  };
  const title = s => { text(s, P, y + 22, 25, C.petrol, 700); y += 40; };
  const legend = (x, yy) => { for (const [k, s] of [['plan', NAME.plan], ...(has ? [['dic', DIC.plan]] : []), ['real', 'Real']]) { box(x, yy - 14, 17, 17, C[k], 4); x += 25 + text(s, x + 25, yy, 19, C.soft, 600) + 26; } };
  const ring = (cx, cy, r, share, color, w) => { g.lineWidth = w; g.lineCap = 'round'; g.strokeStyle = '#E3EAEE'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); const v = Math.min(1, share || 0); if (v > 0) { g.strokeStyle = color; g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + v * 2 * Math.PI); g.stroke(); } };
  start(true);
  /* Alcance: una selección o un resultado conjunto se dicen antes de las cifras */
  if (m.note || m.inRange !== null && m.inRange !== undefined) { const lines = [m.note, m.inRange === null || m.inRange === undefined ? '' : `Real en esas fechas: ${T(m.inRange)} t. Lo demás es de toda la zafra.`].filter(Boolean), h = 22 + lines.length * 28; box(P, y, IW, h, '#FBF1DC', 10); lines.forEach((s, i) => text(s, P + 18, y + 33 + i * 28, 20, '#7A4E06', 600, 'left', IW - 36)); y += h + 18; }
  /* Indicadores */
  const c = m.c, cards = [['plan', NAME.plan, c.plan.tons, c.plan.tons === null ? null : c.plan.area, c.plan.tch], ...(has ? [['dic', DIC.plan, c.dic.tons, c.dic.tons === null ? null : c.dic.area, c.dic.tch]] : []), ['real', m.inRange === null || m.inRange === undefined ? 'Real' : 'Real, toda la zafra', c.real.tons ?? 0, c.real.area, c.real.tch?.value]], cw = (IW - (cards.length - 1) * 16) / cards.length;
  cards.forEach(([k, name, tons, area, tch], i) => { const x = P + i * (cw + 16); box(x, y, cw, 172, C.bg); box(x, y, cw, 7, C[k], 4); text(name, x + 20, y + 44, 22, C.soft, 600); if (k === 'dic') { g.font = '700 16px Inter, sans-serif'; const tw = g.measureText(DIC.tag).width; box(x + cw - tw - 36, y + 24, tw + 20, 28, '#FBF1DC', 14); text(DIC.tag, x + cw - 26, y + 44, 16, '#8A5A0B', 700, 'right'); } const n = fit(T(tons), x + 20, y + 92, 42, C.ink, 700, 'left', cw - 66); text('t', x + 28 + n, y + 92, 23, C.soft, 600); g.fillStyle = C.line; g.fillRect(x + 20, y + 112, cw - 40, 1.5); text('Área', x + 20, y + 142, 18, C.faint); text(area === null || area === undefined ? '—' : `${T(area)} ha`, x + 66, y + 142, 19, C.ink, 600); text('TCH', x + cw / 2 + 22, y + 142, 18, C.faint); text(tch === undefined || tch === null ? '—' : num(tch) + (k === 'real' && !c.real.tch.confirmed ? ' prov.' : ''), x + cw / 2 + 66, y + 142, 19, C.ink, 600); }); y += 198;
  /* Avance y pendiente */
  const RH = 214 + c.unfit.length * 40; box(P, y, IW, RH, '#fff'); g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.roundRect(P, y, IW, RH, 14); g.stroke();
  const cx = P + 128, cy = y + 107; ring(cx, cy, 82, c.plan.share, C.plan, 15); if (has) ring(cx, cy, 60, c.dic.share, C.dic, 15); text('Avance', cx, cy - 16, 17, C.soft, 600, 'center'); text(pct(c.plan.share), cx, cy + 12, 26, C.ink, 700, 'center'); if (has) text(pct(c.dic.share), cx, cy + 37, 21, '#9A5F0B', 700, 'center');
  const colX = [P + 530, P + 730, P + 905, P + IW - 22], rows = [['plan', NAME.plan, c.plan, c.closed.plan], ...(has ? [['dic', DIC.plan, c.dic, c.closed.dic]] : [])]; ['Avance', 'Pendiente t', c.closed.lots ? `Finalizados (${c.closed.lots})` : '', has ? 'Variación t' : ''].forEach((h, i) => text(h, colX[i], y + 46, 18, C.faint, 600, 'right'));
  rows.forEach(([k, name, v, done], i) => { const yy = y + 100 + i * 66; if (i) { g.fillStyle = C.line; g.fillRect(P + 250, yy - 42, IW - 272, 1.5); } box(P + 250, yy - 16, 18, 18, C[k], 4); text(name, P + 278, yy, 22, C.ink, 600); text(pct(v.share), colX[0], yy, 23, C.ink, 700, 'right'); text(T(v.pending), colX[1], yy, 23, C.ink, 700, 'right'); if (c.closed.lots) text(done ? pct(done.share) : '—', colX[2], yy, 21, C.ink, 600, 'right'); if (k === 'dic' && c.change) { text(D(c.change.tons), colX[3], yy, 23, C.ink, 700, 'right'); if (c.change.share !== null) text(signed(c.change.share * 100, 1) + ' %', colX[3], yy + 24, 18, C.soft, 600, 'right'); } });
  c.unfit.forEach((x, i) => { const yy = y + 224 + i * 40; if (!i) { g.fillStyle = C.line; g.fillRect(P + 250, yy - 30, IW - 272, 1.5); } box(P + 250, yy - 16, 18, 18, C.real, 4); text(`Real en lotes ${x.label}`, P + 278, yy, 21, C.ink, 600); text(`${num(x.lots, 0)} ${x.lots === 1 ? 'lote' : 'lotes'}`, colX[2], yy, 20, C.soft, 600, 'right'); text(`${T(x.tons)} t`, colX[3], yy, 23, C.ink, 700, 'right'); }); y += RH + 28;
  /* Gráficos */
  const axes = (h, sc, pts, label) => { const X = P + 74, w = IW - 74, top = y; sc.ticks.forEach(v => { const yy = top + h - v / sc.top * h; g.fillStyle = v ? C.line : '#B9C7CF'; g.fillRect(X, yy, w, 1.5); text(compact(v), X - 12, yy + 6, 17, C.faint, 400, 'right'); }); const ev = pts.length > 20 ? 3 : pts.length > 12 && pts[0].info.byDate ? 2 : 1; pts.forEach((p, i) => { if (i % ev === 0) text(label(p), X + (i + .5) / pts.length * w, top + h + 27, 17, C.faint, 400, 'center'); }); return {X: i => X + (i + .5) / pts.length * w, Y: v => top + h - v / sc.top * h, w: w / pts.length}; };
  const lab = p => p.info.byDate ? weekShort(p.info).replace('-', ' ') : 'S' + p.week;
  if (m.curve?.points.length > 1) {
    const pts = m.curve.points, free = bottom - y - 210, h = Math.round(free * .53), h2 = free - h; title('Acumulado de la zafra'); legend(P + IW - (has ? 440 : 240), y - 18); y += 6;
    const a = axes(h, scale(m.curve.max), pts, lab), line = (key, color, lw) => { g.strokeStyle = color; g.lineWidth = lw; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); let on = false, end = null; pts.forEach((p, i) => { const v = p[key]; if (v === null) return; on ? g.lineTo(a.X(i), a.Y(v)) : g.moveTo(a.X(i), a.Y(v)); on = true; end = [a.X(i), a.Y(v)]; }); g.stroke(); if (end) { g.fillStyle = '#fff'; g.beginPath(); g.arc(...end, 9, 0, 7); g.fill(); g.fillStyle = color; g.beginPath(); g.arc(...end, 6.5, 0, 7); g.fill(); } };
    line('cumPlan', C.plan, 4); if (has) line('cumDic', C.dic, 4); line('cumReal', C.real, 5.5); y += h + 54;
    title('Por semana programada'); y += 6; const b = axes(h2, scale(Math.max(...pts.map(p => Math.max(p.plan, p.dic, p.program)))), pts, lab), keys = has ? [['plan', 'plan'], ['dic', 'dic'], ['program', 'real']] : [['plan', 'plan'], ['program', 'real']], bw = Math.min(22, (b.w - 8) / keys.length - 2), base = y + h2;
    pts.forEach((p, i) => keys.forEach(([key, k], j) => { const v = p[key]; if (!(v > 0)) return; const hh = Math.max(2, base - b.Y(v)), x = b.X(i) + (j - keys.length / 2) * (bw + 2); g.fillStyle = C[k]; g.beginPath(); g.roundRect(x, base - hh, bw, hh, [Math.min(5, hh), Math.min(5, hh), 0, 0]); g.fill(); })); y += h2 + 58;
  }
  /* Mapa */
  if (m.map?.shapes.length) {
    if (y + 420 + 110 > bottom) start(false); const table = m.groups.length ? 50 + 46 + 42 * (m.groups.length + (m.loose ? 1 : 0) + (m.sub ? 1 : 0)) + 60 : 0, room = bottom - y - 40 - 80, h = Math.round(Math.max(420, Math.min(900, room - table >= 420 ? room - table : 700, room))); title(m.map.title); drawMap(g, m.map.shapes, P, y, IW, h, m.map.shapes.length > 120 ? {label: () => ''} : {}); g.strokeStyle = C.line; g.lineWidth = 2; g.beginPath(); g.roundRect(P, y, IW, h, 14); g.stroke(); y += h + 32; let lx = P;
    for (const e of m.map.legend) { g.font = '600 19px Inter, sans-serif'; const s = `${e.label} · ${e.lots}`, w = g.measureText(s).width + 62; if (lx + w > W - P) { lx = P; y += 32; } box(lx, y - 16, 24, 20, e.color, 5); text(s, lx + 32, y, 19, C.ink, 600); lx += w; } y += 38;
  }
  /* Tabla */
  const cols = has ? [[`${NAME.plan} t`, 470], [`${DIC.short} t`, 620], ['Real t', 742], [`Av. ${NAME.low}`, 856], ['Av. reest.', 958], [`Pend. ${NAME.low}`, IW - 14]] : [[`${NAME.plan} t`, 560], ['Real t', 740], ['Avance', 880], ['Pendiente t', IW - 14]], ROW = 42;
  const head = () => { box(P, y, IW, 46, C.petrol, 9); text(m.groupName, P + 16, y + 31, 19, '#fff', 700); cols.forEach(([h, x]) => text(h, P + x, y + 31, 19, '#fff', 700, 'right')); y += 50; };
  const vals = v => has ? [T(v.plan.tons), v.note || T(v.dic.tons), v.part ? 'En el bloque' : T(v.real.tons), pct(v.plan.share), pct(v.dic.share), T(v.plan.pending)] : [T(v.plan.tons), v.part ? 'En el bloque' : T(v.real.tons), pct(v.plan.share), T(v.plan.pending)];
  if (m.groups.length) {
    if (y + 46 + ROW * 4 > bottom) start(false); title(m.groupTitle); head();
    m.groups.forEach((q, i) => { if (y + ROW > bottom) { start(false); head(); } if (i % 2) box(P, y, IW, ROW, C.bg, 0); text(q.name, P + 16, y + 28, 20, C.ink, 600, 'left', 330); vals(q).forEach((v, k) => text(v, P + cols[k][1], y + 28, 20, C.ink, (has ? k === 2 : k === 1) ? 700 : 400, 'right')); y += ROW; });
    if (m.sub) { if (y + ROW > bottom) { start(false); head(); } box(P, y, IW, ROW, C.wash, 0); text(m.sub.name, P + 16, y + 28, 20, C.ink, 700, 'left', 330); vals(m.sub).forEach((v, k) => text(v, P + cols[k][1], y + 28, 20, C.ink, 700, 'right')); y += ROW; }
    if (m.loose) { if (y + ROW > bottom) { start(false); head(); } text('Sin conciliar o externa', P + 16, y + 28, 20, C.ink, 600); text(T(m.loose), P + cols[has ? 2 : 1][1], y + 28, 20, C.ink, 700, 'right'); y += ROW; }
    if (y + 52 > bottom) { start(false); head(); } box(P, y + 4, IW, 48, C.band, 9); text('Total', P + 16, y + 36, 21, C.ink, 700); vals(c).forEach((v, k) => text(v, P + cols[k][1], y + 36, 21, C.ink, 700, 'right')); y += 60;
  }
  pages.forEach((p, i) => { g = p.getContext('2d'); g.fillStyle = C.line; g.fillRect(P, H - 66, IW, 2); text('Negocios de Caña · CASUR', P, H - 32, 19, C.soft, 600); if (pages.length > 1) text(`Página ${i + 1} de ${pages.length}`, W - P, H - 32, 19, C.soft, 600, 'right'); });
  return pages;
}
