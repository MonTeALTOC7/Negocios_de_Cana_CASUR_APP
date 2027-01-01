/* Seguimiento por lote y por bloque: estado, avance, área cosechada, TCH real, boletos, cargas y jaulas. Motor puro. */
import {resolveLot, decided, sumCurrent, sumReference, reference, unitedBy, scopeOf, currentDecisions, renamed, buildProgram, milling, OFFICIAL, REFERENCES, AMBITOS} from '../../../core/harvest/program.js';
import {canonicalFarm} from '../../../core/shared-data/maestro-central.js';
import {daysBetween, addDays, civil} from '../../../core/harvest/format.js';
import {foldTickets, activeLoads} from './tickets.js';
import {cutsOf, cutBook} from './cuts.js';
import {settledOf, orphansOf, settle} from './settlement.js';

export const LIMIT_DAYS = 2;
export const STATES = {cosecha: 'En cosecha', probable: 'Cierre sugerido', parcial: 'Cosecha parcial', final: 'Finalizado', revisar: 'Por revisar', sin: 'Pendiente', montelimar: 'Montelimar'};
const isNum = v => typeof v === 'number' && Number.isFinite(v), sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
export const isCage = code => /^JC/.test(code || '');
/** En qué llegó la caña, según su código de SIAGRI: «JC…» es una jaula; «CB…», una carreta de bueyes; otro código, otro transporte. */
export const transport = code => isCage(code) ? 'jaula' : /^CB/.test(code || '') ? 'carreta' : code ? 'otro' : null;
export const TRANSPORT = {jaula: 'Jaulas', carreta: 'Carretas', otro: 'Otros transportes'};
/** Los ingresos físicos de unos boletos: SIAGRI no trae un número de viaje, así que un ingreso es el mismo transporte con la misma hora de entrada. Una jaula
    que vuelve en otro viaje entra con otra hora y cuenta otra vez. Un boleto sin transporte o sin hora no se junta con ninguno. */
export function arrivals(tickets) {
  const at = new Map(); for (const t of tickets) { const k = t.cage && t.ts ? t.cage + '|' + t.ts : '#' + t.guide; if (!at.has(k)) at.set(k, {key: k, ts: t.ts, cage: t.cage || null, truck: t.truck || null, kind: transport(t.cage), tickets: [], tons: 0}); const a = at.get(k); a.tickets.push(t); a.tons += t.tons; if (!a.truck) a.truck = t.truck || null; }
  return [...at.values()].sort((a, b) => a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : String(a.tickets[0].guide).localeCompare(String(b.tickets[0].guide), 'es', {numeric: true}));
}
/** Ingresos y toneladas por tipo de transporte. `perCage`: toneladas en jaulas ÷ ingresos de jaula; las que además traen caña de otro lote (`partial`) no entran en el promedio, porque su peso no está completo. */
export function haul(tickets, partial = () => false) {
  const l = arrivals(tickets), of = k => { const x = l.filter(a => a.kind === k); return {n: x.length, tickets: sum(x, a => a.tickets.length), tons: sum(x, a => a.tons)}; }, whole = l.filter(a => a.kind === 'jaula' && !partial(a)), cage = of('jaula');
  return {list: l, n: l.length, jaula: cage, carreta: of('carreta'), otro: of('otro'), unknown: l.filter(a => !a.kind).length, perCage: whole.length ? sum(whole, a => a.tons) / whole.length : null, split: l.filter(a => a.tickets.length > 1).length, shared: l.filter(partial).length};
}

/** Boletos, cargas y jaulas. Una carga es la misma jaula con la misma hora de entrada; si falta alguno de los dos datos, no se calcula. */
export function trips(tickets) {
  const cages = new Set(), others = new Set(), loads = new Map(); let unknown = 0;
  for (const t of tickets) {
    if (isCage(t.cage)) cages.add(t.cage); else if (t.cage) others.add(t.cage);
    if (!t.cage || !t.ts) { unknown++; continue; } const k = t.cage + '|' + t.ts; if (!loads.has(k)) loads.set(k, []); loads.get(k).push(t);
  }
  const tons = sum(tickets, t => t.tons), n = tickets.length;
  return {tickets: n, tons: n ? tons : null, perTicket: n ? tons / n : null, cages: cages.size, others: others.size, reliable: n > 0 && !unknown, loads: unknown ? null : loads.size, perLoad: n && !unknown ? tons / loads.size : null, unknown, double: [...loads.values()].filter(l => l.length > 1).length, keys: loads};
}

/** De qué zona es un boleto cuyo lote no se reconoce: la de su hacienda, si se conoce; «casur» si la hacienda reparte lotes entre las zonas 1, 2 y 3. Sirve para sumarlo donde corresponde, sin adivinar el lote. */
export function ticketScope(program, farm) {
  const f = canonicalFarm(farm); let mine = null; for (const l of program.lots.values()) { if (l.farm === f) { const z = scopeOf(l); if (mine && mine !== z) { if (![mine, z].every(x => x === 'casur' || AMBITOS.casur.zones.includes(x))) return null; mine = 'casur'; } else mine = z; } else if (!l.farm && !mine && scopeOf(l) === 'intercambio' && String(l.code || '').startsWith(f)) return 'intercambio'; } return mine;
}
/** Boletos sin lote, repartidos para un ámbito. `mine`: caña de sus zonas, o de zona desconocida en Todo CASUR, que falta conciliar. Lo externo y el intercambio nunca suman. */
export function looseOf(calc, key) {
  const un = [...calc.unmatched.values()].flat(), out = [...calc.external.values()].flat(), zones = AMBITOS[key]?.zones; return {mine: zones ? un.filter(t => zones.includes(t.scope) || (t.scope === 'casur' && ['casur', 'todo'].includes(key)) || (key === 'todo' && !t.scope)) : [], exchange: un.filter(t => t.scope === 'intercambio'), external: out};
}
/** Todo el estado calculado a partir de lo guardado. No modifica nada. */
/** `since`: cuenta solo las entregas desde ese día. El estado de cada lote se sigue decidiendo con todas. */
export function compute({sources = [], base = [], loads = [], decisions = [], maestro = [], aforo = {}, zafra, since = null}) {
  const program = buildProgram({sources, base, decisions, maestro, aforo, zafra}), map = program.decisions, tickets = foldTickets(loads, map, zafra), active = activeLoads(loads, map, zafra);
  const every = new Map(), pendingFarms = new Set(), byLot = new Map(), before = {tickets: 0, tons: 0, from: null}, unmatched = new Map(), external = new Map(), shared = new Map();
  for (const t of tickets.values()) {
    if (t.excluded) continue;
    const r = resolveLot(program, t.farm, t.lot), box = r.external ? external : r.known ? byLot : unmatched; t.lotId = r.id; const day = String(t.ts || '').slice(0, 10);
    if (box === byLot) { if (!every.has(r.id)) every.set(r.id, []); every.get(r.id).push(t); }
    t.scope = r.known && !r.external ? null : r.external ? 'externa' : ticketScope(program, t.farm); if (box === unmatched) pendingFarms.add(t.farm);
    if (program.start && day && day < program.start) { before.tickets++; before.tons += t.tons; if (!before.from || day < before.from) before.from = day; }
    if (since && day < since) continue;
    if (!box.has(r.id)) box.set(r.id, []); box.get(r.id).push(t);
    if (t.cage && t.ts) { const k = t.cage + '|' + t.ts; if (!shared.has(k)) shared.set(k, new Set()); shared.get(k).add(r.id); }
  }
  // Dos lotes divididos: si báscula identifica solo uno, el resultado es del conjunto. Dentro de un bloque mezclado manda el bloque.
  const jointOf = l => {
    const partner = l.splitFrom || l.splitTo[0] || null; if (!partner || !program.lots.has(partner) || decided(map, 'division', l.splitFrom || l.id)?.value === 'separados' || mixedOf(l.id)?.lots.includes(partner)) return null;
    const mine = !!every.get(l.id)?.length, theirs = !!every.get(partner)?.length; return mine && theirs ? null : {with: partner, parent: l.splitFrom || l.id, pending: mine || theirs, hasTickets: mine};
  };
  // Corte por lote: un reporte completo cubre todos los lotes; uno parcial, solo los que trae.
  const covers = new Map(active.filter(l => l.scope === 'parcial').map(l => [l.id, new Set((l.farms || []).map(k => { const [f, s] = k.split('|'); return resolveLot(program, f, s).id; }))]));
  const cutFor = lots => { let best = null; for (const l of active) { if (l.scope === 'parcial' && !lots.some(id => covers.get(l.id).has(id))) continue; if (!best || l.cut.date > best.date || (l.cut.date === best.date && best.incomplete && !l.cut.incomplete)) best = {...l.cut, load: l.id, scope: l.scope, loadedAt: l.loadedAt}; } return best; };
  // Lo que cosechó Montelimar: su resultado viene de la liquidación, no de la báscula. Un lote liquidado que su programa no trae también lo cosecha Montelimar.
  const settled = settledOf(sources, program, zafra), paid = id => settled.has(id) && !every.get(id)?.length; for (const id of settled.keys()) { const l = program.lots.get(id); l.montelimar = {...(l.montelimar || {area: l.app?.area ?? null, tons: l.app?.tons ?? null, day: null}), settled: true}; }
  const blocks = [...map.values()].filter(d => d.type === 'bloque' && typeof d.value?.name === 'string' && Array.isArray(d.value.lots)).map(d => ({id: d.target, ...d.value})).sort((a, b) => a.name.localeCompare(b.name));
  // Un lote liquidado no comparte cargas con nadie: el resto del bloque se mide sin él.
  const mixes = blocks.filter(b => b.mixed).flatMap(b => { const lots = b.lots.filter(id => !paid(id)); return lots.length === b.lots.length ? [b] : lots.length > 1 ? [{...b, lots}] : []; }), mixedOf = id => mixes.find(b => b.lots.includes(id)) || null;
  const farmsPending = pendingFarms;
  const ctx = {program, settled, map, byLot, every, shared, cutFor, mixedOf, jointOf, farmsPending, cuts: cutsOf(map)}, rows = new Map();
  for (const l of program.lots.values()) if (l.app || l.plan || l.montelimar || l.inDecember || every.has(l.id)) rows.set(l.id, statusOf(l, ctx));
  const complete = active.filter(l => l.scope !== 'parcial'), cut = (complete.length ? complete : active).reduce((b, l) => !b || l.cut.date > b.date || (l.cut.date === b.date && b.incomplete && !l.cut.incomplete) ? {...l.cut, load: l.id, loadedAt: l.loadedAt, fileName: l.fileName, scope: l.scope} : b, null);
  /** Rehace solo unos lotes con otras decisiones sobre las mismas cargas: para seguir la historia de los cierres sin recalcular todo en cada paso. */
  const again = (list, ids) => { const now = currentDecisions(list.map(d => renamed(d, program.canon)), zafra), c = {...ctx, program: {...program, decisions: now}, map: now, cuts: cutsOf(now)}; return ids.map(id => statusOf(program.lots.get(id), c)); };
  return {since, before, zafra, program, settled, orphans: orphansOf(sources, program, zafra), tickets, active, rows, again, unmatched, external, blocks, cut, lastLoadedAt: active.reduce((m, l) => l.loadedAt > m ? l.loadedAt : m, '') || null, shared};
}

/** Regla acordada: más de dos días de calendario sin ingresos hasta la fecha de corte confirmada. Nunca usa la fecha de hoy. */
export function suggest({tickets, cut, limits = []}) {
  if (!tickets.length) return {state: 'sin', days: null, reason: 'La báscula no registra ingresos de este lote.'};
  const last = tickets.reduce((m, t) => t.ts > m ? t.ts : m, '').slice(0, 10);
  if (!cut) return {state: 'revisar', days: null, last, reason: 'Falta confirmar la fecha de corte del reporte.'};
  const upTo = cut.incomplete ? addDays(cut.date, -1) : cut.date, days = Math.max(0, daysBetween(last, upTo)), partial = cut.incomplete ? ' El último día está incompleto y no se cuenta.' : '';
  if (days <= LIMIT_DAYS) return {state: 'cosecha', days, last, reason: days === 0 ? 'Con ingresos el último día del reporte.' : `${days} ${days === 1 ? 'día' : 'días'} sin ingresos hasta el corte; la regla pide más de ${LIMIT_DAYS}.${partial}`};
  if (limits.length) return {state: 'revisar', days, last, reason: `${days} días sin ingresos, pero no se sugiere cierre: ${limits.join(' ')}${partial}`};
  return {state: 'probable', days, last, reason: `${days} días sin ingresos hasta la fecha de corte.${partial}`};
}

const statusOf = (l, ctx) => { const r = lotStatus(l, ctx), s = ctx.settled.get(l.id); return s ? settle(r, s) : r; };
function lotStatus(l, {program, map, byLot, every, shared, cutFor, mixedOf, jointOf, farmsPending, cuts}) {
  const byTime = (a, b) => a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0, tickets = (byLot.get(l.id) || []).slice().sort(byTime), whole0 = (every.get(l.id) || []).slice().sort(byTime), omitted = whole0.length - tickets.length, t = trips(tickets), limits = [], notes = [];
  const mixed = mixedOf(l.id), pool = mixed ? mixed.lots.flatMap(id => every.get(id) || []).sort(byTime) : whole0;   // con cargas mezcladas no se sabe de qué lote es cada boleto: cuentan todos los del bloque
  // Todo lo que decide el estado se mira en el grupo: el lote solo o, si las cargas se mezclan, el bloque completo.
  const group = mixed ? [...new Set([l.id, ...mixed.lots])] : [l.id], cut = cutFor(group), mine = whole0.length, joint = jointOf(l), members = group.map(id => program.lots.get(id)).filter(Boolean);
  // Tramos ya cerrados: el estado se decide con los boletos que todavía no son de ninguno. Con cargas mezcladas o una división sin distinguir no se pueden separar.
  const joined = Object.fromEntries([...REFERENCES, 'plan'].map(k => [k, unitedBy(l, k, program.lots)])), united = [...new Set([...joined.octubre, ...joined.plan])];   // el aforo y el plan tienen un solo renglón para los dos lotes que antes eran uno
  const mineCuts = cuts.get(l.id) || [], book = mineCuts.length && !mixed && !joint?.pending && !united.length ? cutBook(mineCuts, whole0, areaOf(l), tickets) : null;
  if (mineCuts.some(c => c.kind === 'corte') && !book) notes.push('Este lote comparte su caña con otro: sus tramos no se usan y el resultado es del conjunto.');
  if (members.some(m => jointOf(m)?.pending)) limits.push('la báscula identifica solo uno de los dos lotes divididos.');
  if (members.some(m => farmsPending.has(m.farm)) || pool.some(x => farmsPending.has(x.farm))) limits.push('hay boletos de esta hacienda sin conciliar.');
  if (!l.plan && !l.inMaestro && !l.inDecember) limits.push('el lote no está en el Maestro ni en el plan.');
  const live = book ? book.loose : pool, suggestion = suggest({tickets: live, cut, limits}), choice = decided(map, 'estado', l.id), manual = choice && ['final', 'cosecha'].includes(choice.value) ? choice : null;
  if (mixed && pool.length) suggestion.reason = `Según las cargas del bloque «${mixed.name}»: ${suggestion.reason[0].toLowerCase()}${suggestion.reason.slice(1)}`;
  let state = book?.corte.length && manual?.value !== 'final' && !live.length ? 'parcial' : manual ? manual.value : l.montelimar && !pool.length ? 'montelimar' : suggestion.state;
  if (joint?.pending && !mine) { Object.assign(suggestion, {state: 'revisar', reason: `La báscula solo registra el lote ${program.lots.get(joint.with).lot}: el resultado de los dos es conjunto.`}); if (!manual) state = 'revisar'; }
  // Un ingreso posterior al cierre no cambia la decisión: se avisa.
  const closedOn = manual?.value === 'final' ? manual.data?.date || civil(manual.at) : null, closedAt = manual?.value === 'final' ? civil(manual.at) : null, known = manual?.data && 'last' in manual.data ? manual.data.last || '' : null;
  // Un boleto que SIAGRI corrige después no es una entrega nueva: vale la hora con que se conoció.
  const late = manual?.value === 'final' ? book?.corte.length ? book.loose : pool.filter(x => { const seen = x.history?.[0]?.ts || x.ts, now = known !== null ? seen > known : seen.slice(0, 10) > closedAt; return now; }) : [];
  // «Sigue en cosecha» vale para el corte en que se decidió: si con un reporte posterior sigue sin ingresos, se vuelve a preguntar.
  const recheck = manual?.value === 'cosecha' && suggestion.state === 'probable' && !!cut && cut.date > (manual.data?.cut || '');
  // Con tramos, el área escrita en el lote es la del que está abierto: la que se escribió antes del último cierre ya no cuenta.
  const areaD0 = decided(map, 'area', l.id), areaD = book?.corte.length && areaD0 && areaD0.at <= book.corte.reduce((m, c) => c.since > m ? c.since : m, '') ? null : areaD0, working = areaD && isNum(areaD.value) && areaD.value > 0 ? areaD.value : null, harvested = book?.corte.length ? (book.closed + (manual?.value === 'final' ? 0 : working || 0)) || null : working;
  // Un cierre entero con su área confirmada y, a la vez, tramos: dos equipos cerraron distinto sin verse. Valen los tramos, y se pide elegir.
  if (book) book.clash = book.corte.length > 0 && manual?.value === 'final' && isNum(areaD0?.value) && !!areaD0.data?.final && !areaD0.data.resto ? areaD0.value : null;
  const tons = t.tons, final = manual?.value === 'final';
  const tch = tons === null || mixed || joint?.pending || omitted ? null : harvested && !(book?.corte.length && book.loose.length && (final || !working)) ? {value: tons / harvested, confirmed: final && (book?.corte.length ? book.corte.every(c => c.final) : !!areaD.data?.final)} : null;
  const tchWhy = mixed ? `Cargas mezcladas: se calcula en el bloque «${mixed.name}»` : tons === null ? 'Sin ingresos' : omitted ? 'Hay entregas fuera del filtro de fechas' : joint?.pending ? 'Pendiente de conciliar la división' : !harvested || !tch ? 'Falta el área cosechada' : tch.confirmed ? 'Confirmado' : !final ? 'Provisional: el lote no está finalizado' : 'Provisional: el área no está confirmada';
  const w = l.week, first = tickets[0]?.ts || null; let timing = null;
  if (first && w) { const d = first.slice(0, 10), ref = w.from ? (d < w.from ? daysBetween(w.from, d) : d > w.to ? daysBetween(w.to, d) : 0) : daysBetween(w.day, d); timing = {days: ref, kind: ref < 0 ? 'Adelantado' : ref > 0 ? 'Atrasado' : 'En fecha'}; }
  const others = [...t.keys.keys()].map(k => shared.get(k)).filter(s => s?.size > 1), sharedLoads = others.length, sharedWith = new Set(others.flatMap(s => [...s])); delete t.keys;
  if (sharedLoads) { t.reliable = false; t.perLoad = null; t.sharedLoads = sharedLoads; }
  if (l.montelimar && !mine) notes.push('Lo cosecha Montelimar: no se espera en la báscula de CASUR.'); if (l.montelimar && mine) notes.push('Está programado con Montelimar y tiene ingresos en CASUR: revisar.');
  const whole = !mixed && !joint?.pending, base = whole ? l.current?.tons ?? null : null;   // sin comparación por lote si las toneladas son de varios
  return {id: l.id, lot: l, tickets, omitted, lastSeen: pool.at(-1)?.ts || null, sharedWith, trips: t, tons, cut, suggestion, state, manual, closedOn, late, recheck, joint, mixed, harvested, working, cuts: book, area: book?.corte.length && final ? {value: harvested, data: {final: book.corte.every(c => c.final)}} : areaD, tch, tchWhy, timing, first, last: tickets.at(-1)?.ts || null, notes,
    diff: tons !== null && base !== null ? tons - base : null, share: tons !== null && base > 0 ? tons / base : null, unitedBy: joined, united};
}

/** Al lote le falta área para decir su TCH: nadie la escribió, o tiene caña que todavía no es de ningún tramo ni tiene su área. */
const bare = r => !r.harvested || !!(r.cuts?.corte.length && r.cuts.loose.length && !r.tch);
/** Tramos que alguien tiene que mirar: repetidos entre equipos, con boletos compartidos, con más tierra que el lote o junto a un cierre entero. */
export const cutIssue = r => !!r.cuts && (r.cuts.twice.length > 0 || r.cuts.items.some(c => c.lost > 0) || r.cuts.over > 0.005 || r.cuts.clash !== null && r.cuts.clash !== undefined);
/** Bloque de uno o varios lotes: totales sobre totales. Nunca se promedian los TCH ni se reparten toneladas. */
export function blockStatus(rows) {
  const tickets = rows.flatMap(r => r.tickets), t = trips(tickets), ids = new Set(rows.map(r => r.id)); delete t.keys;
  if (rows.some(r => [...r.sharedWith].some(id => !ids.has(id)))) { t.reliable = false; t.perLoad = null; }   // a esa carga le falta la caña de un lote de afuera
  const withTons = rows.filter(r => r.tons !== null);
  // Lotes que tienen caña en estas toneladas, aunque la báscula las registre bajo otro lote del bloque mezclado o de la división.
  const need = rows.filter(r => r.tons !== null || (r.mixed && withTons.some(x => x.mixed?.id === r.mixed.id)) || (r.joint?.pending && withTons.some(x => x.id === r.joint.with))), pendingJoint = rows.filter(r => r.joint?.pending && !rows.some(x => x.id === r.joint.with)), noArea = need.filter(bare), area = sum(need.length ? need : rows, r => r.harvested);   // el TCH divide entre los lotes que trajeron esa caña
  const tons = withTons.length ? sum(withTons, r => r.tons) : null, current = sumCurrent(rows.map(r => r.lot)), planned = rows.filter(r => r.lot.plan), planTons = planned.length ? sum(planned, r => r.lot.plan.tons) : null;
  const confirmed = !noArea.length && need.length > 0 && need.every(r => r.manual?.value === 'final' && r.area?.data?.final);
  const tch = tons === null || noArea.length || !(area > 0) || pendingJoint.length || rows.some(r => r.omitted) ? null : {value: tons / area, confirmed};
  // El avance compara conjuntos iguales: la caña de lotes sin estimación (o sin plan) se informa aparte, no en el porcentaje.
  // Un grupo que no se puede separar (cargas mezcladas o división sin distinguir) entra solo si todos sus lotes tienen estimación.
  const mates = r => rows.filter(x => x.id === r.id || (r.mixed && x.mixed?.id === r.mixed.id) || (r.joint?.pending && x.id === r.joint.with)), known = r => mates(r).every(x => isNum(x.lot.current?.tons));
  const est = withTons.filter(known), out = withTons.filter(r => !known(r)), estTons = sum(est, r => r.tons);
  // Lo que no se espera en la báscula de CASUR y no trajo caña tampoco divide: se informa aparte.
  const away = rows.filter(r => !need.includes(r) && isNum(r.lot.current?.tons) && ((r.lot.montelimar && !r.lot.plan) || ['excluida', 'pendiente'].includes(r.lot.aptitude) || (r.lot.aptitude !== 'incluida' && !!r.lot.classification && !milling(r.lot.classification)))), base = sumCurrent(rows.filter(r => !away.includes(r) && (!need.includes(r) || known(r))).map(r => r.lot)).tons;
  const mixedOut = rows.filter(r => r.mixed && !r.mixed.lots.every(id => rows.some(x => x.id === id)));
  const whole = !mixedOut.length && !pendingJoint.length;
  return {lots: rows.length, trips: t, tons, current, planTons, planArea: planned.length ? sum(planned, r => r.lot.plan.area) : null, harvested: area || null, noArea: noArea.length, tch: mixedOut.length ? null : tch,
    tchWhy: tons === null ? 'Sin ingresos' : mixedOut.length ? 'Faltan lotes de un bloque con cargas mezcladas' : pendingJoint.length ? 'Hay una división pendiente de conciliar' : noArea.length ? `Falta el área cosechada de ${noArea.length} ${noArea.length === 1 ? 'lote' : 'lotes'}` : confirmed ? 'Confirmado' : 'Provisional',
    diff: est.length && base !== null && whole ? estTons - base : null, share: tons !== null && base > 0 && whole && (est.length || !out.length) ? estTons / base : null, noEstimate: {lots: out.length, tons: sum(out, r => r.tons), estimated: sum(need.filter(r => !known(r) && isNum(r.lot.current?.tons)), r => r.lot.current.tons)}, away: {lots: away.length, tons: sum(away, r => r.lot.current.tons)}, partial: mixedOut.length ? 'Faltan lotes de un bloque con cargas mezcladas' : pendingJoint.length ? 'Falta el otro lote de una división pendiente de conciliar' : '',
    first: tickets.reduce((m, x) => !m || x.ts < m ? x.ts : m, null), last: tickets.reduce((m, x) => !m || x.ts > m ? x.ts : m, null), states: rows.reduce((o, r) => { o[r.state] = (o[r.state] || 0) + 1; return o; }, {})};
}
/** ¿El lote se espera cosechar? Tiene estimado oficial o está en el plan. */
export const expectedLot = r => !!(r.lot.app || r.lot.plan);
/** Lotes que no se pueden medir por separado contra una referencia: cargas mezcladas, división sin distinguir o un solo renglón para dos lotes. Sin `key`, contra cualquiera. `missing`: falta alguno. */
export function clusters(rows, key) {
  const have = new Map(rows.map(r => [r.id, r])), seen = new Set(), units = [];
  const links = r => [...(r.mixed?.lots || []), ...(r.joint?.pending ? [r.joint.with] : []), ...(key ? r.unitedBy[key] : r.united)];
  for (const r of rows) {
    if (seen.has(r.id)) continue; const unit = [], queue = [r.id]; let missing = false; seen.add(r.id);
    while (queue.length) { const x = have.get(queue.pop()); if (!x) { missing = true; continue; } unit.push(x); for (const id of links(x)) if (!seen.has(id)) { seen.add(id); queue.push(id); } else if (!have.has(id)) missing = true; }
    units.push({unit, missing});
  }
  return units;
}
/**
 * Báscula contra una sola referencia (octubre, optimista, dic o el plan). Los totales de la referencia son los del archivo, sin quitar ningún lote.
 * El cumplimiento compara conjuntos iguales: los lotes que no se pueden separar (cargas mezcladas, división sin distinguir, o dos lotes
 * con un solo renglón) entran juntos o no entran, y la caña sin referencia se informa aparte.
 */
/** ¿Todo el grupo tiene esa referencia? A un grupo inseparable no le puede faltar ninguna; un renglón único cubre a los dos lotes divididos. */
export const complete = (unit, key) => unit.some(r => reference[key](r.lot)) && unit.every(r => reference[key](r.lot) || r.unitedBy[key].some(id => unit.some(x => x.id === id && reference[key](x.lot))));
export function versus(rows, key) {
  const ref = r => reference[key](r.lot), units = clusters(rows, key);
  const total = sumReference(rows.map(r => r.lot), key), out = {real: 0, base: 0, pending: 0, compared: 0}, outside = {lots: 0, tons: 0}, apart = {lots: 0, tons: 0}; let any = false;
  for (const {unit, missing} of units) {
    const real = sum(unit, r => r.tons), got = unit.some(r => r.tons !== null), covered = unit.map(ref).filter(Boolean), base = sum(covered, e => e.tons);
    if (missing || !complete(unit, key)) { const box = missing ? apart : outside; if (got || (missing && covered.length)) { box.lots += got ? unit.filter(r => r.tons !== null).length : unit.length; box.tons += real; } continue; }
    any ||= got; out.real += real; out.base += base; out.compared += unit.length;
    const pool = unit.filter(r => expectedLot(r) || r.tons !== null || r.omitted); if (!(pool.length && pool.every(r => r.manual?.value === 'final'))) out.pending += unit.length === 1 && unit[0].cuts?.corte.length && covered[0]?.area > 0 ? Math.max(0, covered[0].tons * unit[0].cuts.rest / covered[0].area - sum(unit[0].cuts.looseShown, t => t.tons)) : Math.max(0, base - real);   // lo cerrado por tramos ya no está por cosechar
  }
  const ok = out.compared > 0 && total.tons !== null;
  return {...total, real: out.real, base: out.base, share: ok && out.base > 0 ? out.real / out.base : null, diff: ok && any ? out.real - out.base : null, pending: ok ? out.pending : null, outside, apart};
}
export const farmOf = l => l.farm || l.farmKey || l.name || '';
/** Área de un lote: la del aforo oficial; si no lo tiene, la del plan, la de diciembre o la última conocida. */
export const areaOf = l => l.app?.area ?? l.plan?.area ?? l.dic?.area ?? l.current?.area ?? null;
/** Hectáreas de una lista sin contar dos veces la tierra: el renglón del lote dividido ya cubre al lote nuevo. */
export const landArea = rows => { const ids = new Set(rows.map(r => r.id)); return sum(rows.filter(r => expectedLot(r) || !r.united.some(id => ids.has(id))), r => areaOf(r.lot)); };
/** Agrupa filas para el desglose. Un lote nuevo por división sin programa propio acompaña al lote del que salió. */
export function groupRows(rows, by) {
  const all = new Map(rows.map(r => [r.id, r.lot])), of = {zona: l => scopeOf(l), finca: l => farmOf(l) || null, frente: l => l.front || null, semana: l => l.week?.week ?? null, corte: l => l.cutType || null, condicion: l => l.condition || null}[by], out = new Map();
  for (const r of rows) { const home = r.lot.splitFrom && !r.lot.plan && all.get(r.lot.splitFrom) || r.lot, k = of(home) ?? ''; if (!out.has(k)) out.set(k, []); out.get(k).push(r); }
  return out;
}
/** Área cosechada registrada contra el área de una referencia. Es un avance distinto del de toneladas y solo cuenta áreas medidas o indicadas. */
export function areaProgress(rows, key = OFFICIAL) {
  const done = rows.filter(r => r.harvested), has = r => !!reference[key](r.lot), area = sum(rows, r => reference[key](r.lot)?.area), harvested = sum(done, r => r.harvested), inside = sum(done.filter(r => has(r) || r.unitedBy[key].some(id => rows.some(x => x.id === id && has(x)))), r => r.harvested);   // el porcentaje solo cuenta tierra con estimado
  return {harvested: done.length ? harvested : null, lots: done.length, missing: rows.filter(r => r.tons !== null && !r.harvested).length, goal: area || null, share: done.length && area > 0 ? inside / area : null};
}
/** Ingresos por día. */
export function byDay(tickets) {
  const out = new Map(); for (const t of tickets) { const d = t.ts.slice(0, 10), o = out.get(d) || {day: d, tickets: 0, tons: 0, lots: new Set()}; o.tickets++; o.tons += t.tons; o.lots.add(t.lotId); out.set(d, o); }
  return [...out.values()].map(o => ({...o, lots: o.lots.size})).sort((a, b) => a.day < b.day ? -1 : 1);
}
export {currentDecisions};
/** TCH de los lotes con área cosechada y caña propia: toneladas entre hectáreas de esos mismos lotes. */
export function measured(rows) {
  const set = rows.filter(r => !bare(r) && !r.omitted && (r.mixed ? r.mixed.lots.every(id => rows.some(x => x.id === id && x.harvested)) && rows.some(x => x.mixed?.id === r.mixed.id && x.tons !== null) : r.tons !== null && !r.joint?.pending)), b = blockStatus(set), inside = new Set(set);
  // Es final solo si no queda ningún otro lote por cosechar, medir o cerrar en lo que se está viendo.
  if (b.tch?.confirmed && rows.some(r => !inside.has(r) && (expectedLot(r) || r.tons !== null))) return {...b, tch: {...b.tch, confirmed: false}, tchWhy: 'Provisional'}; return b;
}
