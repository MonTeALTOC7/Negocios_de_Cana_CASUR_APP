/* Auditoría de báscula: los cambios que SIAGRI hizo a boletos ya cargados. No guarda nada propio: sale del historial que cada boleto arma con
   todas las cargas vigentes (tickets.js), las mismas que viajan en los respaldos. Los cálculos de Cosecha usan siempre la última versión. */
import {num, dateTime} from '../../../core/harvest/format.js';
import {resolveLot} from '../../../core/harvest/program.js';
import {changes} from './tickets.js';

const round = v => Math.round(v * 1e6) / 1e6;
export const natural = (a, b) => String(a).localeCompare(String(b), 'es', {numeric: true});
export const KINDS = [['mas', 'Ajustes positivos'], ['menos', 'Ajustes negativos'], ['otros', 'Sin cambio de toneladas']];
export const GROUPS = [['productor', 'Productor'], ['finca', 'Finca'], ['lote', 'Lote']];
/** Una fila por cada cambio de cada guía, del más reciente al más antiguo. Un cambio de lote o de fecha también consta, con diferencia cero. */
export function auditRows({tickets, program}, loads) {
  const by = new Map(loads.map(l => [l.id, l])), out = [];
  for (const t of tickets.values()) {
    if (!t.history.length) continue;
    const at = resolveLot(program, t.farm, t.lot), l = program.lots.get(at.id), who = {producer: l?.name || t.name || 'Sin nombre', farm: String(l?.farm || t.farm), lot: String(l?.lot || t.lot), lotId: at.id}, all = [...t.history, t];
    for (let i = 1; i < all.length; i++) { const load = by.get(all[i].by), diff = changes(all[i - 1], all[i]);
      out.push({guide: t.guide, ts: t.ts, ...who, from: all[i - 1].tons, to: all[i].tons, delta: round(all[i].tons - all[i - 1].tons), other: diff.filter(d => d.field !== 'tons'), date: load.cut.date, loadedAt: load.loadedAt, file: load.fileName, excluded: t.excluded}); }
  }
  return out.sort((a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.loadedAt !== b.loadedAt ? (a.loadedAt < b.loadedAt ? 1 : -1) : natural(a.guide, b.guide));
}
export const kindOf = r => r.delta > 0 ? 'mas' : r.delta < 0 ? 'menos' : 'otros';
const plain = v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const auditFilter = (rows, f) => rows.filter(r => (!f.productor || r.producer === f.productor) && (!f.finca || r.farm === f.finca) && (!f.lote || r.lotId === f.lote) && (!f.tipo || kindOf(r) === f.tipo) && (!f.desde || r.date >= f.desde) && (!f.hasta || r.date <= f.hasta) && (!f.q || plain(`${r.guide} ${r.producer} ${r.farm} ${r.lot}`).includes(plain(f.q.trim()))));
export function auditTotal(rows) { let up = 0, down = 0; for (const r of rows) r.delta > 0 ? up += r.delta : down += r.delta; return {n: rows.length, guides: new Set(rows.map(r => r.guide)).size, up: round(up), down: round(down), net: round(up + down)}; }
export function auditGroups(rows, by) {
  const key = {productor: r => r.producer, finca: r => r.farm, lote: r => r.lotId}[by], out = new Map();
  for (const r of rows) { const k = key(r); if (!out.has(k)) out.set(k, []); out.get(k).push(r); }
  return [...out.values()].map(list => ({producer: list[0].producer, farm: by === 'productor' ? '' : list[0].farm, lot: by === 'lote' ? list[0].lot : '', ...auditTotal(list)})).sort((a, b) => natural(a.producer, b.producer) || natural(a.farm, b.farm) || natural(a.lot, b.lot));
}
const show = (d, v) => v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? num(v) : /^\d{4}-/.test(v) ? dateTime(v) : v;
export const otherText = r => [...r.other.map(d => `${d.label}: ${show(d, d.from)} → ${show(d, d.to)}`), ...(r.excluded ? ['Boleto excluido de los cálculos'] : [])].join('; ');
