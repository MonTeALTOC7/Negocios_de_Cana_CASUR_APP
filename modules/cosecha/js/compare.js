/* Comparativo de la zafra: lo real (báscula) contra una referencia productiva a la vez. Octubre es la oficial; el optimista y el reestimado de diciembre
   se eligen. La caña real es una sola y no cambia al cambiar de referencia. Motor puro, el mismo para pantalla, mapa y reportes. */
import {reference, norm, scopeOf, offPlan, OFFICIAL, REFERENCES} from '../../../core/harvest/program.js';
import {addDays, date, daysBetween, num} from '../../../core/harvest/format.js';
import {versus, clusters, complete, areaProgress, measured, groupRows, farmOf} from './metrics.js';

/** Cómo se llama cada fuente en pantallas y reportes. Solo octubre es oficial; el plan programa la cosecha y no se presenta como estimado. */
export const NAMES = {
  octubre: {plan: 'Estimado oficial', short: 'Oficial', low: 'estimado oficial', pick: 'Oficial', tag: ''},
  optimista: {plan: 'Estimado optimista', short: 'Optimista', low: 'estimado optimista', pick: 'Optimista', tag: 'No oficial'},
  dic: {plan: 'Reestimado Dic.', short: 'Reest. Dic.', low: 'reestimado de diciembre', pick: 'Reestimado Dic.', tag: 'No oficial'},
  plan: {plan: 'Plan de cosecha', short: 'Plan', low: 'plan de cosecha', tag: ''}};
export const DIC = NAMES.dic;
/** Con qué se compara, en el encabezado de un informe: corto, con su mes y, si no es el oficial, dicho. `aforo`: fecha del aforo · `zafra`: '26/27'. */
export const refLabel = (k, {aforo = null, zafra = ''} = {}) => { const month = aforo ? ' ' + date(aforo).slice(3, 7) + aforo.slice(2, 4) : ''; return k === 'dic' ? `Reest. Dic-${String(zafra).slice(0, 2)}, no oficial` : k === 'optimista' ? `Est. optimista${month}, no oficial` : month ? `Est.${month}` : 'Est. oficial'; };
/** Las referencias que se pueden elegir para unos lotes. Diciembre solo donde todos los lotes con estimado son de productores: no se completa con otra zona. */
export const choices = rows => REFERENCES.filter(k => rows.some(r => reference[k](r.lot)) && (k !== 'dic' || rows.every(r => !r.lot.app || scopeOf(r.lot) === 'productores')));
/** La elegida, si vale para esos lotes; si no, la oficial. */
export const effective = (ref, rows) => ref !== OFFICIAL && choices(rows).includes(ref) ? ref : OFFICIAL;
/** Avisos de un total (results.js, `comparative`): los mismos en el tablero, el PDF, la imagen y el Excel. */
const shut = x => [x.lots ? `${x.lots} ${x.lots === 1 ? 'lote finalizado' : 'lotes finalizados'}` : '', x.cuts ? `${x.cuts} ${x.cuts === 1 ? 'tramo cerrado' : 'tramos cerrados'}` : ''].filter(Boolean).join(' y ');
export const totalNotes = (c, k = OFFICIAL) => [c.extra ? `Sin ${NAMES[k].low}: ${num(c.extra, 2)} Ton recibidas, que no entran en este comparativo.` : '', c.missing ? `Falta confirmar el área de ${shut(c.missing)} (${num(c.missing.tons, 2)} Ton): no ${c.missing.lots + (c.missing.cuts || 0) === 1 ? 'entra' : 'entran'} en el resultado.` : '', c.partly ? `Bloque incompleto (${num(c.partly.tons, 2)} Ton): faltan lotes que comparten su caña y no se le atribuye un resultado.` : '', c.windowed ? `${c.windowed.cuts && !c.windowed.lots ? 'Faltan entregas' : 'Con el filtro de entregas'}${c.windowed.cuts && !c.windowed.lots ? ` de ${shut(c.windowed)}: no ${c.windowed.cuts === 1 ? 'muestra' : 'muestran'} resultado.` : `, ${shut(c.windowed)} no ${c.windowed.lots + (c.windowed.cuts || 0) === 1 ? 'muestra' : 'muestran'} resultado.`}` : ''].filter(Boolean);
/** Avance de un conjunto contra una referencia: caña y estimado de los mismos lotes. La caña sin esa referencia queda en `out` —también la de un grupo que no se
    puede separar si a uno de sus lotes le falta—, y la de un bloque mezclado o una división a la que le falta un lote no se atribuye. */
export function against(rows, key) {
  const v = versus(rows, key); if (v.tons === null) return {...v, out: sum(rows, r => r.tons)}; let real = 0, base = v.tons, out = 0, got = false;
  for (const {unit, missing} of clusters(rows, key)) { const tons = sum(unit, r => r.tons); if (missing || !complete(unit, key)) { base -= sum(unit, r => reference[key](r.lot)?.tons); if (!missing) out += tons; continue; } real += tons; got ||= some(unit); }
  return {...v, real, base, out, share: base > 0 ? real / base : null, diff: base > 0 && got ? real - base : null, pending: base > 0 ? v.pending ?? Math.max(0, base - real) : null};
}
/** Entregas de lotes que diciembre dejó sin producción, por motivo. Ya están dentro de Real: se muestran además por separado. */
export function unfit(rows) {
  const out = new Map(); for (const r of rows) if (r.lot.withheld && r.tons !== null) { const k = fateOf(r.lot), o = out.get(k) || {key: k, label: KINDS[k], lots: 0, tons: 0}; o.lots++; o.tons += r.tons; out.set(k, o); }
  return ['noapta', 'sincana', 'fuera'].map(k => out.get(k)).filter(Boolean);
}
const fateOf = l => { const n = norm(l.classification); return /no apta/.test(n) ? 'noapta' : /sin ca/.test(n) ? 'sincana' : 'fuera'; };
const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), some = rows => rows.some(r => r.tons !== null);
/** Lotes cerrados que se pueden medir por separado: solo con ellos se habla de cumplimiento. */
const closedRows = rows => { const done = rows.filter(r => r.manual?.value === 'final'); return done.some(r => r.omitted) ? [] : done.filter(r => r.tons !== null); };   // con entregas fuera del filtro no se puede medir un cierre

/** Lo que diciembre cambió en un lote contra el aforo de octubre. Si diciembre no lo resolvió, no hay variación. */
export function lotChange(l) {
  const was = reference.octubre(l), dic = reference.dic(l); if (l.unpaired) return null;
  return dic ? {was, now: dic} : l.withheld && was ? {was, now: null} : null;
}
/** Lo que la referencia elegida cambia contra la oficial, en los mismos lotes. */
const moveOf = (l, ref) => ref === 'dic' ? lotChange(l) : reference[ref](l) && reference.octubre(l) ? {was: reference.octubre(l), now: reference[ref](l)} : null;
/** @param ref referencia elegida · @param loose toneladas de boletos sin lote (solo en Todo CASUR) · @param block bloque completo (blockStatus): su TCH vale para todos */
export function compare(rows, {ref = OFFICIAL, loose = 0, block = null} = {}) {
  const est = against(rows, ref), official = ref === OFFICIAL ? est : against(rows, OFFICIAL), area = areaProgress(rows, ref), m = measured(rows), closed = closedRows(rows);
  const tons = some(rows) || loose ? sum(rows, r => r.tons) + loose : null, moved = ref === OFFICIAL ? [] : rows.map(r => moveOf(r.lot, ref)).filter(Boolean), was = f => sum(moved, x => x.was?.[f]), now = f => sum(moved, x => x.now?.[f]);
  // La variación se cuenta en los lotes que tienen las dos cifras: las filas de cualquier desglose suman el total.
  const change = !moved.length ? null : {area: now('area') - was('area'), tons: now('tons') - was('tons'), share: was('tons') > 0 ? (now('tons') - was('tons')) / was('tons') : null}, done = key => { const v = against(closed, key); return v.share === null ? null : {share: v.share, diff: v.diff}; };
  return {ref, lots: rows.filter(r => r.lot.app || r.lot.plan || reference[ref](r.lot)).length, est, official, change, unfit: ref === 'dic' ? unfit(rows) : [], real: {tons, area: block ? block.harvested : area.harvested, tch: block ? block.tch : m.tch}, closed: {lots: closed.length, est: done(ref)}};
}
/** Lote que existe solo en el reestimado (por ejemplo, el nuevo de una división): sin estimado oficial, plan ni caña, no se nombra al comparar con la oficial. */
export const onlyDecember = r => !r.lot.app && !r.lot.plan && !r.lot.montelimar && r.tons === null;
/** Desglose por una dimensión. Las filas suman el total del ámbito: cada lote entra una sola vez. */
export function compareBy(rows, by, {ref = OFFICIAL} = {}) {
  return [...groupRows(rows, by === 'productor' ? 'finca' : by)].map(([key, list]) => ({key, rows: list, week: list.find(r => r.lot.week?.week)?.lot.week || null, ...compare(list, {ref})})).filter(g => g.lots || g.real.tons !== null);
}
/** Curva de la zafra: toneladas programadas por semana en el plan de cosecha, y las recibidas por su fecha de ingreso. Es programación: no depende de la
    referencia elegida, que se dibuja aparte como meta. `unscheduled`: lo estimado que el plan no programa. */
export function curve(rows, {start = null, cut = null, loose = []} = {}) {
  const at = new Map(), get = w => { if (!at.has(w)) at.set(w, {week: w, plan: 0, real: 0, program: 0}); return at.get(w); }, info = new Map();
  for (const [w, list] of groupRows(rows, 'semana')) if (w) for (const r of list) { if (r.lot.week?.week === w) info.set(w, r.lot.week); const o = get(w); o.plan += reference.plan(r.lot)?.tons || 0; o.program += r.tons || 0; }
  if (!at.size) return null;
  const weeks = [...at.keys()].sort((a, b) => a - b), first = weeks[0], last = weeks.at(-1), begin = start || [...info.values()].map(w => w.from && addDays(w.from, -(w.week - 1) * 7)).find(Boolean) || null;
  const weekOf = day => begin ? Math.min(last, Math.max(first, Math.floor(daysBetween(begin, day) / 7) + 1)) : null;
  if (begin) for (const q of [...rows.flatMap(r => r.settled ? [{ts: r.settled.day, tons: r.settled.tons}] : r.tickets), ...loose]) get(weekOf(q.ts.slice(0, 10))).real += q.tons;
  const paid = rows.reduce((m, r) => r.settled && r.settled.day > m ? r.settled.day : m, ''), until = paid > (cut || '') ? paid : cut, now = begin && until ? weekOf(until) : null, points = []; let p = 0, x = 0;
  for (let w = first; w <= last; w++) { const o = at.get(w) || {plan: 0, real: 0, program: 0}; p += o.plan; x += o.real; const from = begin ? addDays(begin, (w - 1) * 7) : null, sample = [...info.values()][0]; points.push({...o, week: w, info: info.get(w) || {week: w, from, to: from && addDays(from, 6), byDate: sample?.byDate}, cumPlan: p, cumReal: now !== null && w <= now && x > 0 ? x : null}); }
  return {points, now, max: Math.max(p, x)};
}
/** Cómo quedó cada lote al conciliar sus fuentes: el aforo de octubre, diciembre y el plan de cosecha. */
export const KINDS = {igual: 'Sin cambio', ajuste: 'Ajustado', area: 'Área menor', noapta: 'No apta', sincana: 'Sin caña', fuera: 'Fuera de molienda', division: 'Dividido', nuevo: 'Nuevo', sin: 'Sin reestimado', sinplan: 'Fuera del plan', montelimar: 'Programa Montelimar', sinoct: 'Sin estimado oficial'};
export function conciliation(program) {
  const out = [];
  for (const l of program.lots.values()) {
    if (!l.app && !l.plan && !l.inDecember) continue;
    const o = reference.octubre(l), d = reference.dic(l), x = lotChange(l), kin = l.splitTo.length || l.splitFrom, near = (a, b) => Math.abs((a || 0) - (b || 0)) < 0.005;
    const kind = kin ? 'division' : l.plan && !o && !d ? 'sinoct' : offPlan(l, program) && !l.inDecember ? 'sinplan' : !l.plan && l.montelimar && !l.inDecember ? 'montelimar' : !l.inDecember ? 'sin' : l.withheld ? fateOf(l) : !d ? 'sin' : !o ? 'nuevo' : d.area < o.area - 0.005 ? 'area' : near(d.tons, o.tons) && near(d.area, o.area) ? 'igual' : 'ajuste';
    out.push({lot: l, kind, octubre: o, optimista: reference.optimista(l), plan: l.plan ? {area: l.plan.area, tch: l.plan.tch, tons: l.plan.tons} : null, dic: d || (l.withheld ? {area: l.dic?.area ?? null, tch: null, tons: null} : null), change: x ? (x.now?.tons || 0) - (x.was?.tons || 0) : null, tramos: l.tramos.length, scope: scopeOf(l), producer: l.name || farmOf(l)});
  }
  const order = (a, b) => String(a.producer).localeCompare(String(b.producer), 'es') || String(a.lot.lot || a.lot.code).localeCompare(String(b.lot.lot || b.lot.code), 'es', {numeric: true});
  return out.sort(order);
}
/** Renglones de un desglose por lote: lo que no se puede separar va junto, como su bloque o como los dos lotes de la división. `part`: faltan lotes del bloque. */
export function unitsOf(rows, idle = () => false, hide = () => false) {
  const units = new Map(); for (const r of rows) { const k = r.mixed ? 'b' + r.mixed.id : r.joint?.pending ? 'j' + r.joint.parent : r.id; if (!units.has(k)) units.set(k, []); units.get(k).push(r); }
  return [...units.values()].map(list => { const mix = list[0].mixed, part = !!mix && !mix.lots.every(id => rows.some(r => r.id === id) || idle(id)), seen = list.filter(r => !hide(r)), names = (seen.length ? seen : list).map(r => r.lot.lot || r.lot.code).sort(); return {rows: list, hidden: !seen.length, part, name: mix ? `${part ? 'Parte de' : 'Bloque'} ${mix.name}` : (names.length > 1 ? 'Lotes ' : 'Lote ') + names.join(' y ')}; });
}
/** Desglose por lote; las toneladas de un bloque incompleto no se atribuyen a sus lotes. */
export const compareUnits = (rows, idle, hide, {ref = OFFICIAL} = {}) => unitsOf(rows, idle, hide).filter(u => !u.hidden).map(u => { const c = compare(u.rows, {ref}); return {...c, ...u, key: u.rows[0].id, real: u.part ? {...c.real, tons: null} : c.real}; });
