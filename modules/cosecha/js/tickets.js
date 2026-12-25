/* Boletos de báscula: comparación de un archivo con lo ya cargado y boletos vigentes a partir de todas las cargas.
   Identidad: zafra + número de guía. Cada carga guarda solo lo nuevo y lo que cambió; repetir un archivo no agrega nada. */
import {isUndone} from '../../../core/harvest/program.js';
import {zafraOf, daysBetween} from '../../../core/harvest/format.js';

export const FIELDS = {ts: 'Entrada', farm: 'Hacienda', lot: 'Lote', tons: 'Toneladas', cage: 'Jaula', truck: 'Equipo', cut: 'Fecha de corte', cutType: 'Tipo de corte', contractor: 'Contratista', area: 'Área del reporte', name: 'Nombre'};
/** Compara dos versiones de un boleto campo por campo. */
export const changes = (a, b) => Object.keys(FIELDS).filter(f => (a[f] ?? null) !== (b[f] ?? null)).map(f => ({field: f, label: FIELDS[f], from: a[f] ?? null, to: b[f] ?? null}));
const byLoad = (a, b) => a.cut.date !== b.cut.date ? (a.cut.date < b.cut.date ? -1 : 1) : a.loadedAt !== b.loadedAt ? (a.loadedAt < b.loadedAt ? -1 : 1) : a.id < b.id ? -1 : 1;
export const activeLoads = (loads, map, zafra) => loads.filter(l => (!zafra || l.zafra === zafra) && !isUndone(map, l.id)).sort(byLoad);

/** Boletos vigentes: manda la versión del reporte con la fecha de corte más reciente. El resultado no depende del orden de unión. */
export function foldTickets(loads, map, zafra) {
  const out = new Map();
  for (const load of activeLoads(loads, map, zafra)) for (const t of load.tickets) {
    const old = out.get(t.guide), entry = {...t, load: load.id};
    if (!old) out.set(t.guide, {...entry, history: [], firstLoad: load.id});
    else if (changes(old, t).length) out.set(t.guide, {...entry, firstLoad: old.firstLoad, history: [...old.history, {load: old.load, ...pick(old)}]});
  }
  for (const t of out.values()) t.excluded = !!(map.get('boleto|' + t.guide)?.value === 'excluir');
  return out;
}
const pick = t => Object.fromEntries(['guide', ...Object.keys(FIELDS)].map(f => [f, t[f] ?? null]));

/** Revisión previa de un archivo. No guarda nada. */
export function reviewFile(rows, {current = new Map(), zafra, resolve, cutDate = null}) {
  const out = {nuevos: [], repetidos: [], modificados: [], dudosos: [], invalidos: [], sinConciliar: [], externos: [], repetidosEnArchivo: 0, ausentes: [], tons: 0, first: null, last: null};
  const groups = new Map(), bad = (t, why) => out.invalidos.push({ticket: t, why});
  for (const t of rows) {
    const why = !t.guide ? 'Sin número de guía' : !t.ts ? 'Sin fecha de entrada válida' : !t.farm || !t.lot ? 'Sin hacienda o lote' : t.tons === null ? 'Toneladas sin dato' : t.tons <= 0 ? `Toneladas en ${t.tons === 0 ? 'cero' : 'negativo'}` : zafraOf(t.ts) !== zafra ? `Fuera de la zafra ${zafra}` : null;
    if (why) { bad(t, why); continue; }
    if (!groups.has(t.guide)) groups.set(t.guide, []); groups.get(t.guide).push(t);
  }
  const seen = new Set();
  for (const [guide, list] of groups) {
    seen.add(guide); const t = list[0];
    if (list.some(x => changes(t, x).length)) { list.forEach(x => bad(x, `La guía ${guide} aparece ${list.length} veces en el archivo con datos distintos`)); continue; }
    out.repetidosEnArchivo += list.length - 1;
    out.tons += t.tons; if (!out.first || t.ts < out.first) out.first = t.ts; if (!out.last || t.ts > out.last) out.last = t.ts;
    const old = current.get(guide), diff = old ? changes(old, t) : null;
    if (!old) out.nuevos.push(t); else if (!diff.length) out.repetidos.push(t);
    else if (diff.some(d => d.field === 'ts') && diff.some(d => d.field === 'cage')) out.dudosos.push({ticket: t, old, diff}); else out.modificados.push({ticket: t, old, diff});
    const r = resolve(t.farm, t.lot); if (r.external) out.externos.push(t); else if (!r.known) out.sinConciliar.push(t);
  }
  // Ausentes: ya estaban y caen dentro del período del archivo, pero no vienen. No se borran ni se anulan.
  if (out.first) for (const t of current.values()) if (!seen.has(t.guide) && t.ts >= out.first && t.ts <= out.last) out.ausentes.push(t);
  out.valid = out.nuevos.length + out.repetidos.length + out.modificados.length + out.dudosos.length; out.lastDay = out.last?.slice(0, 10) || null;
  const before = [...current.values()].filter(t => out.last && t.ts <= out.last).length;
  out.suggestedScope = !before || out.repetidos.length + out.modificados.length + out.dudosos.length >= before * 0.95 ? 'completo' : 'parcial';
  if (cutDate && out.lastDay && cutDate < out.lastDay) out.cutBeforeLast = daysBetween(cutDate, out.lastDay);
  return out;
}
/** Contraste con la tabla dinámica del mismo archivo, boleto por boleto. */
export function contrastPivot(rows, pivot) {
  if (!pivot) return null;
  const sum = new Map(); for (const t of rows) if (t.guide && t.tons !== null) sum.set(t.guide, (sum.get(t.guide) || 0) + t.tons);
  const total = m => [...m.values()].reduce((a, b) => a + b, 0), different = [...sum].filter(([g, n]) => pivot.has(g) && Math.abs(pivot.get(g) - n) > 0.0005).map(([g]) => g);
  const onlyReport = [...sum.keys()].filter(g => !pivot.has(g)), onlyPivot = [...pivot.keys()].filter(g => !sum.has(g));
  return {tickets: pivot.size, tons: total(pivot), reportTons: total(sum), different, onlyReport, onlyPivot, ok: !different.length && !onlyReport.length && !onlyPivot.length};
}
/** Registro de carga: lo nuevo y lo modificado, más la constancia de lo que se vio. */
export function makeLoad({id, review, zafra, fileName, sha256, loadedAt, device, cut, scope, includeDoubtful = false}) {
  const doubtful = includeDoubtful ? review.dudosos : [];
  return {id, zafra, fileName, sha256, loadedAt, device, cut, scope, first: review.first, last: review.last, farms: scope === 'parcial' ? [...new Set([...review.nuevos, ...review.repetidos, ...review.modificados.map(m => m.ticket), ...doubtful.map(m => m.ticket)].map(t => t.farm + '|' + t.lot))] : null,
    counts: {nuevos: review.nuevos.length, repetidos: review.repetidos.length + review.repetidosEnArchivo, modificados: review.modificados.length + doubtful.length, invalidos: review.invalidos.length, sinConciliar: review.sinConciliar.length, dudosos: review.dudosos.length - doubtful.length, ausentes: review.ausentes.length},
    absent: review.ausentes.map(t => t.guide), tons: review.tons, tickets: [...review.nuevos, ...review.modificados.map(m => m.ticket), ...doubtful.map(m => m.ticket)].map(pick)};
}
