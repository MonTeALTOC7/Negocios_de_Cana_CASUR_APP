/* Comparativo de la zafra: plan oficial (meta), diciembre (reajuste agronómico) y real (báscula), siempre a la vez y sin sustituirse.
   La caña real es una sola: se mide contra cada referencia sin sumarse dos veces. Motor puro, el mismo para pantalla, mapa y reportes. */
import {reference, sumReference, norm, scopeOf} from '../../../core/harvest/program.js';
import {addDays, daysBetween} from '../../../core/harvest/format.js';
import {versus, clusters, areaProgress, measured, groupRows, farmOf} from './metrics.js';

/** Cómo se llama la referencia base en pantallas y reportes. Es «Plan oficial» solo si el plan de cosecha está incorporado o cargado; el estimado
    que publica Cronológico se nombra por su mes (octubre) y nunca como plan oficial. */
export const NAME = {plan: 'Plan oficial', short: 'Plan', low: 'plan', official: true};
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export function nameReference(program) {
  const s = program?.parts.plan?.source, month = MONTHS[Number(String(s?.aforoDate || '').slice(5, 7)) - 1] || 'Estimado';
  return Object.assign(NAME, s?.derived ? {plan: month, short: month.slice(0, 3) + '.', low: month.toLowerCase(), official: false} : {plan: 'Plan oficial', short: 'Plan', low: 'plan', official: true});
}
export const refs = () => [['oficial', NAME.plan], ['ajuste', 'Diciembre']];
/** Avance de un conjunto: toda la caña real recibida entre la referencia, también la de lotes que esa referencia dejó sin producción (No apta, Sin caña).
    Solo queda afuera lo que no se puede atribuir: parte de un bloque mezclado o de una división a la que le falta el otro lote. */
export function against(rows, key, {loose = 0} = {}) {
  const v = versus(rows, key); if (v.tons === null) return v;
  const off = clusters(rows, key).filter(u => u.missing).flatMap(u => u.unit), base = v.tons - sum(off, r => reference[key](r.lot)?.tons), real = sum(rows, r => r.tons) - sum(off, r => r.tons) + loose, got = loose > 0 || rows.some(r => r.tons !== null && !off.includes(r));
  return {...v, real, base, share: base > 0 ? real / base : null, diff: base > 0 && got ? real - base : null, pending: base > 0 ? v.pending ?? Math.max(0, base - real) : null};
}
/** Entregas de lotes que diciembre dejó sin producción, por motivo. Ya están dentro de Real: se muestran además por separado. */
export function unfit(rows) {
  const out = new Map(); for (const r of rows) if (r.lot.withheld && r.tons !== null) { const k = fateOf(r.lot), o = out.get(k) || {key: k, label: KINDS[k], lots: 0, tons: 0}; o.lots++; o.tons += r.tons; out.set(k, o); }
  return ['noapta', 'sincana', 'fuera'].map(k => out.get(k)).filter(Boolean);
}
const fateOf = l => { const n = norm(l.classification); return /no apta/.test(n) ? 'noapta' : /sin ca/.test(n) ? 'sincana' : 'fuera'; };
const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), some = rows => rows.some(r => r.tons !== null);
/** Lotes cerrados que se pueden medir por separado: solo con ellos se habla de cumplimiento. */
const closedRows = rows => rows.filter(r => r.manual?.value === 'final' && r.tons !== null);

/** Lo que diciembre cambió en un lote. Sin reajuste, o si el otro lote de la división ya lo cubre, no hay variación. */
export function lotChange(l) {
  const plan = reference.oficial(l), dic = reference.ajuste(l); if (l.covered || l.unpaired) return null;
  return dic ? {plan, dic} : l.withheld && plan ? {plan, dic: null} : null;
}
/** @param rows lotes del ámbito · @param loose toneladas de boletos sin lote (solo en el consolidado) · @param block bloque completo (blockStatus): su TCH vale para todos */
export function compare(rows, {loose = 0, block = null} = {}) {
  const plan = against(rows, 'oficial', {loose}), dic = against(rows, 'ajuste', {loose}), area = areaProgress(rows), m = measured(rows), closed = closedRows(rows);
  const tons = some(rows) || loose ? sum(rows, r => r.tons) + loose : null;
  const moved = rows.map(r => lotChange(r.lot)).filter(Boolean), was = f => sum(moved, x => x.plan?.[f]), now = f => sum(moved, x => x.dic?.[f]), still = moved.length ? rows.filter(r => reference.oficial(r.lot) && !lotChange(r.lot)) : [];
  // La variación se cuenta en los lotes que diciembre resolvió: las filas de cualquier desglose suman el total.
  const change = plan.tons === null || !moved.length ? null : {area: now('area') - was('area'), tons: now('tons') - was('tons'), share: was('tons') > 0 ? (now('tons') - was('tons')) / was('tons') : null};
  const done = key => { const v = against(closed, key); return v.share === null ? null : {share: v.share, diff: v.diff}; };
  return {unfit: unfit(rows), lots: rows.filter(r => reference.oficial(r.lot) || reference.ajuste(r.lot)).length, plan, dic, real: {tons, area: block ? block.harvested : area.harvested, tch: block ? block.tch : m.tch}, change, still: {lots: still.length, tons: sum(still, r => reference.oficial(r.lot).tons)}, closed: {lots: closed.length, plan: done('oficial'), dic: done('ajuste')},
    kept: rows.filter(r => r.lot.keepsPlan).length, adjusted: sumReference(rows.map(r => r.lot), 'dic').lots};
}
/** Desglose por una dimensión. Las filas suman el total del ámbito: cada lote entra una sola vez. */
export function compareBy(rows, by) {
  return [...groupRows(rows, by === 'productor' ? 'finca' : by)].map(([key, list]) => ({key, rows: list, week: list.find(r => r.lot.week?.week)?.lot.week || null, ...compare(list)})).filter(g => g.lots || g.real.tons !== null);
}
/** Curva de la zafra: toneladas programadas por semana según cada referencia, y las recibidas por su fecha de ingreso. */
export function curve(rows, {start = null, cut = null, loose = []} = {}) {
  const at = new Map(), get = w => { if (!at.has(w)) at.set(w, {week: w, plan: 0, dic: 0, real: 0, program: 0}); return at.get(w); }; let info = new Map();
  for (const [w, list] of groupRows(rows, 'semana')) if (w) for (const r of list) { if (r.lot.week?.week === w) info.set(w, r.lot.week); const o = get(w); o.plan += reference.oficial(r.lot)?.tons || 0; o.dic += reference.ajuste(r.lot)?.tons || 0; o.program += r.tons || 0; }
  if (!at.size) return null;
  const weeks = [...at.keys()].sort((a, b) => a - b), first = weeks[0], last = weeks.at(-1), begin = start || [...info.values()].map(w => w.from && addDays(w.from, -(w.week - 1) * 7)).find(Boolean) || null;
  const weekOf = day => begin ? Math.min(last, Math.max(first, Math.floor(daysBetween(begin, day) / 7) + 1)) : null;
  if (begin) for (const q of [...rows.flatMap(r => r.tickets), ...loose]) get(weekOf(q.ts.slice(0, 10))).real += q.tons;
  const now = begin && cut ? weekOf(cut) : null, dicAny = rows.some(r => reference.ajuste(r.lot)), points = []; let p = 0, d = 0, x = 0;
  for (let w = first; w <= last; w++) { const o = at.get(w) || {plan: 0, dic: 0, real: 0, program: 0}; p += o.plan; d += o.dic; x += o.real; const from = begin ? addDays(begin, (w - 1) * 7) : null, sample = [...info.values()][0]; points.push({...o, week: w, info: info.get(w) || {week: w, from, to: from && addDays(from, 6), byDate: sample?.byDate}, cumPlan: p, cumDic: dicAny ? d : null, cumReal: now !== null && w <= now && x > 0 ? x : null}); }
  return {points, now, hasDic: dicAny, max: Math.max(p, d, x)};
}
/** Cómo quedó cada lote al conciliar el plan oficial con diciembre. */
export const KINDS = {igual: 'Sin cambio', ajuste: 'Ajustado', area: 'Área menor', noapta: 'No apta', sincana: 'Sin caña', fuera: 'Fuera de molienda', division: 'Dividido', nuevo: 'Nuevo', plan: 'Conserva plan', sin: 'Sin reajuste'};
export function conciliation(program) {
  const out = [];
  for (const l of program.lots.values()) {
    if (!l.plan && !l.inDecember) continue;
    const o = reference.oficial(l), d = reference.ajuste(l), own = reference.dic(l), x = lotChange(l), kin = l.splitTo.length || l.splitFrom, near = (a, b) => Math.abs((a || 0) - (b || 0)) < 0.005;
    const kind = kin ? 'division' : l.keepsPlan ? 'plan' : !l.inDecember ? 'sin' : l.withheld ? fateOf(l) : !own ? 'sin' : !o ? 'nuevo' : d.area < o.area - 0.005 ? 'area' : near(d.tons, o.tons) && near(d.area, o.area) ? 'igual' : 'ajuste';
    out.push({lot: l, kind, plan: o, dic: d || (l.withheld ? {area: l.dic?.area ?? null, tch: null, tons: null} : null), change: x ? (x.dic?.tons || 0) - (x.plan?.tons || 0) : null, tramos: l.tramos.length, scope: scopeOf(l), producer: l.name || farmOf(l)});
  }
  const order = (a, b) => String(a.producer).localeCompare(String(b.producer), 'es') || String(a.lot.lot || a.lot.code).localeCompare(String(b.lot.lot || b.lot.code), 'es', {numeric: true});
  return out.sort(order);
}
/** Renglones de un desglose por lote: lo que no se puede separar va junto, como su bloque o como los dos lotes de la división. `part`: faltan lotes del bloque. */
export function unitsOf(rows, idle = () => false) {
  const units = new Map(); for (const r of rows) { const k = r.mixed ? 'b' + r.mixed.id : r.joint?.pending ? 'j' + r.joint.parent : r.id; if (!units.has(k)) units.set(k, []); units.get(k).push(r); }
  return [...units.values()].map(list => { const mix = list[0].mixed, part = !!mix && !mix.lots.every(id => rows.some(r => r.id === id) || idle(id)), names = list.map(r => r.lot.lot || r.lot.code).sort(); return {rows: list, part, name: mix ? `${part ? 'Parte de' : 'Bloque'} ${mix.name}` : (names.length > 1 ? 'Lotes ' : 'Lote ') + names.join(' y ')}; });
}
/** Desglose por lote con las tres referencias; las toneladas de un bloque incompleto no se atribuyen a sus lotes. */
export const compareUnits = (rows, idle) => unitsOf(rows, idle).map(u => { const c = compare(u.rows); return {...c, ...u, key: u.rows[0].id, real: u.part ? {...c.real, tons: null} : c.real}; });
