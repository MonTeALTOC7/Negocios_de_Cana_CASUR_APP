/* Pantalla «Auditoría de báscula» (Cosecha → Datos). Las cifras vienen de audit.js. */
import {esc, num, signed, date, plural} from '../../../core/harvest/format.js';
import {auditRows, auditFilter, auditTotal, auditGroups, otherText, natural, KINDS, GROUPS} from './audit.js';
import {S} from './state.js';
import {grid, kpi, seg, ICON} from './ui.js';

const LIMIT = 100, uniq = list => [...new Map(list).entries()].sort((a, b) => natural(a[1], b[1]));
const all = () => auditRows(S.calc, S.data.loads), state = () => S.audit ||= {}, tint = v => `<i class="co-v" data-v="${v > 0 ? 'up' : v < 0 ? 'down' : 'same'}">${signed(v)}</i>`;
export const auditView = () => { const f = state(), rows = auditFilter(all(), f); return {f, rows, by: f.por || 'productor'}; };
export function auditResults() {
  const {rows, by} = auditView(), sum = auditTotal(rows), foot = [num(sum.n, 0), tint(sum.up), tint(sum.down), tint(sum.net)];
  if (!rows.length) return '<section class="co-card"><p class="co-muted">Ninguna modificación con estos filtros.</p></section>';
  const lead = {productor: g => [esc(g.producer)], finca: g => [`${esc(g.farm)}<br><small>${esc(g.producer)}</small>`], lote: g => [`${esc(g.farm)}-${esc(g.lot)}<br><small>${esc(g.producer)}</small>`]}[by];
  return `<div class="co-kpis">${kpi('Ajuste neto Ton', signed(sum.net), '', true)}${kpi('Positivos Ton', signed(sum.up))}${kpi('Negativos Ton', signed(sum.down))}${kpi('Modificaciones', num(sum.n, 0), plural(sum.guides, 'guía'))}</div>
  <section class="co-card">${seg('auditar', GROUPS, by, 'Agrupar por')}${grid([GROUPS.find(g => g[0] === by)[1], '#Cambios', '#Positivos', '#Negativos', '#Neto Ton'], auditGroups(rows, by).map(g => [...lead(g), num(g.n, 0), tint(g.up), tint(g.down), tint(g.net)]), {caption: 'Ajustes por grupo', foot: ['Total', ...foot]})}</section>
  <section class="co-card"><h2>Detalle por guía</h2>${grid(['Guía', 'Finca y lote', '#Anterior Ton', '#Nuevo Ton', '#Diferencia Ton', 'Fecha', 'Otros cambios'], rows.slice(0, LIMIT).map(r => [esc(r.guide), `${esc(r.producer)} · ${esc(r.farm)}-${esc(r.lot)}`, num(r.from), num(r.to), tint(r.delta), date(r.date), esc(otherText(r)) || '—']), {caption: 'Detalle por guía', stack: true})}${rows.length > LIMIT ? `<p class="co-small co-muted">Se muestran ${LIMIT} de ${num(rows.length, 0)}. El Excel las trae todas.</p>` : ''}</section>`;
}
export function auditoria() {
  const rows = all(), f = state(), sel = (name, label, options, none) => `<label class="co-field">${label}<select name="${name}" data-audit data-casur-query><option value="">${none}</option>${options.map(([v, x]) => `<option value="${esc(v)}"${v === f[name] ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`, day = (name, label) => `<label class="co-field">${label}<input type="date" name="${name}" data-audit data-casur-query value="${esc(f[name] || '')}"></label>`;
  if (!rows.length) return '<section class="co-card"><h1>Auditoría de báscula</h1><p class="co-muted">SIAGRI no modificó ningún boleto entre los reportes cargados.</p></section>';
  return `<section class="co-card"><div class="co-row co-row--between"><h1>Auditoría de báscula</h1><button class="co-btn" data-act="auditoria-excel">${ICON.excel}Excel</button></div><p class="co-small co-muted">Boletos que SIAGRI modificó entre reportes. La fecha es el corte del reporte que trajo el cambio. Cosecha calcula con el último valor.</p>
  <input class="co-search" type="search" name="q" data-audit data-casur-query aria-label="Buscar guía" placeholder="Guía, productor, finca o lote" value="${esc(f.q || '')}"><div class="co-fields">${sel('productor', 'Productor', uniq(rows.map(r => [r.producer, r.producer])), 'Todos')}${sel('finca', 'Finca', uniq(rows.map(r => [r.farm, `${r.farm} · ${r.producer}`])), 'Todas')}${sel('lote', 'Lote', uniq(rows.map(r => [r.lotId, `${r.farm}-${r.lot} · ${r.producer}`])), 'Todos')}${sel('tipo', 'Tipo', KINDS, 'Todos')}${day('desde', 'Desde')}${day('hasta', 'Hasta')}</div></section><div id="auditoria" class="co-stack">${auditResults()}</div>`;
}
