/* Boletos de báscula: comparación de un archivo con lo ya cargado y boletos vigentes a partir de todas las cargas.
   Identidad: zafra + número de guía. Cada carga guarda completo lo nuevo y lo que cambió; de lo repetido guarda la lista de guías y en qué
   carga está su contenido. Así cada reporte se sostiene solo, aunque después se deshaga la carga que trajo primero esos boletos. */
import {isUndone} from '../../../core/harvest/program.js';
import {zafraOf, daysBetween} from '../../../core/harvest/format.js';

export const FIELDS = {ts: 'Entrada', farm: 'Hacienda', lot: 'Lote', tons: 'Toneladas', cage: 'Jaula', truck: 'Equipo', cut: 'Fecha de corte', cutType: 'Tipo de corte', contractor: 'Contratista', area: 'Área del reporte', name: 'Nombre'};
/** Compara dos versiones de un boleto campo por campo. */
export const changes = (a, b) => Object.keys(FIELDS).filter(f => (a[f] ?? null) !== (b[f] ?? null)).map(f => ({field: f, label: FIELDS[f], from: a[f] ?? null, to: b[f] ?? null}));
// A igual fecha de corte, el reporte de un día incompleto va antes que el del día terminado.
const byLoad = (a, b) => a.cut.date !== b.cut.date ? (a.cut.date < b.cut.date ? -1 : 1) : !!a.cut.incomplete !== !!b.cut.incomplete ? (a.cut.incomplete ? -1 : 1) : a.loadedAt !== b.loadedAt ? (a.loadedAt < b.loadedAt ? -1 : 1) : a.id < b.id ? -1 : 1;
export const activeLoads = (loads, map, zafra) => loads.filter(l => (!zafra || l.zafra === zafra) && !isUndone(map, l.id)).sort(byLoad);

/** Lista compacta de guías: números seguidos como «inicio+cantidad»; el resto, uno por uno. */
export function packGuides(list) {
  const plain = g => /^[1-9]\d{0,14}$/.test(g), out = list.filter(g => !plain(g)).map(g => '=' + encodeURIComponent(g)), n = list.filter(plain).map(Number).sort((a, b) => a - b);
  for (let i = 0; i < n.length;) { let k = 1; while (n[i + k] === n[i] + k) k++; out.push(k > 1 ? `${n[i]}+${k - 1}` : String(n[i])); i += k; }
  return out.join(' ');
}
export const unpackGuides = text => (text ? text.split(' ') : []).flatMap(p => { if (p[0] === '=') return [decodeURIComponent(p.slice(1))]; const [a, k = 0] = p.split('+').map(Number); return Array.from({length: k + 1}, (_, i) => String(a + i)); });

/** Boletos vigentes: manda la versión del reporte con la fecha de corte más reciente. El resultado no depende del orden de unión. */
export function foldTickets(loads, map, zafra) {
  const out = new Map(), active = activeLoads(loads, map, zafra), live = new Set(active.map(l => l.id)), all = new Map(loads.map(l => [l.id, l])), versions = new Map(), needed = new Map();
  for (const l of loads) if (!zafra || l.zafra === zafra) for (const t of l.tickets) versions.set(t.guide, (versions.get(t.guide) || 0) + 1);
  // Lo repetido solo cambia el resultado si su carga de origen se deshizo o si el boleto tiene más de una versión.
  const source = id => { if (!needed.has(id)) { const l = all.get(id); needed.set(id, l && (!live.has(id) || l.tickets.some(t => versions.get(t.guide) > 1)) ? new Map(l.tickets.filter(t => !live.has(id) || versions.get(t.guide) > 1).map(t => [t.guide, t])) : null); } return needed.get(id); };
  // `load`: la carga que guarda el contenido · `by`: el reporte que lo trajo como vigente.
  const put = (t, load, by) => {
    const old = out.get(t.guide), entry = {...t, load, by};
    if (!old) out.set(t.guide, {...entry, history: []});
    else if (changes(old, t).length) out.set(t.guide, {...entry, history: [...old.history, {load: old.load, by: old.by, ...pick(old)}]});
  };
  for (const load of active) {
    for (const [id, guides] of Object.entries(load.seen || {})) { const from = source(id); if (from) for (const g of unpackGuides(guides)) if (from.has(g)) put(from.get(g), id, load.id); }
    for (const t of load.tickets) put(t, load.id, load.id);
  }
  for (const t of out.values()) t.excluded = !!(map.get('boleto|' + t.guide)?.value === 'excluir');
  return out;
}
const pick = t => Object.fromEntries(['guide', ...Object.keys(FIELDS)].map(f => [f, t[f] ?? null]));

/** Revisión previa de un archivo. No guarda nada. */
export function reviewFile(rows, {current = new Map(), zafra, resolve, cutDate = null}) {
  const out = {nuevos: [], repetidos: [], modificados: [], dudosos: [], invalidos: [], sinConciliar: [], externos: [], repetidosEnArchivo: 0, ausentes: [], origin: new Map(), tons: 0, first: null, last: null};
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
    if (!old) out.nuevos.push(t); else if (!diff.length) { out.repetidos.push(t); out.origin.set(guide, old.load); }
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
/** ¿Esta carga trae el boleto? Completo o anotado como repetido. */
export const holds = load => { const set = new Set(load.tickets.map(t => t.guide)); for (const g of Object.values(load.seen || {})) for (const x of unpackGuides(g)) set.add(x); return set; };
/** Registro de carga: lo nuevo y lo modificado, más la constancia de lo que se vio repetido. `keep`: guías dudosas que este mismo archivo ya aportaba. */
export function makeLoad({id, review, zafra, fileName, sha256, loadedAt, device, cut, scope, includeDoubtful = false, keep = null}) {
  const doubtful = review.dudosos.filter(m => includeDoubtful || keep?.has(m.ticket.guide)), seen = {}, note = (id, guide) => { if (id) (seen[id] ||= []).push(guide); };
  for (const t of review.repetidos) note(review.origin.get(t.guide), t.guide);
  return {id, zafra, fileName, sha256, loadedAt, device, cut, scope, first: review.first, last: review.last, farms: scope === 'parcial' ? [...new Set([...review.nuevos, ...review.repetidos, ...review.modificados.map(m => m.ticket), ...doubtful.map(m => m.ticket)].map(t => t.farm + '|' + t.lot))] : null,
    counts: {nuevos: review.nuevos.length, repetidos: review.repetidos.length + review.repetidosEnArchivo, modificados: review.modificados.length + doubtful.length, invalidos: review.invalidos.length, sinConciliar: review.sinConciliar.length, dudosos: review.dudosos.length - doubtful.length, ausentes: review.ausentes.length},
    seen: Object.fromEntries(Object.entries(seen).map(([k, g]) => [k, packGuides(g)])), absent: review.ausentes.map(t => t.guide), tons: review.tons, tickets: [...review.nuevos, ...review.modificados.map(m => m.ticket), ...doubtful.map(m => m.ticket)].map(pick)};
}
