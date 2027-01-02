/* Resultado de la cosecha: el modelo único que usan el tablero, las tablas, el Excel, el PDF y la imagen.
   Cuatro cosas distintas, que no se mezclan:
     estado operativo ....... pendiente, en cosecha o finalizado (lo decide una persona; la báscula solo sugiere)
     avance físico .......... hectáreas cosechadas ÷ hectáreas estimadas (nunca se deduce de las toneladas)
     cumplimiento ........... toneladas reales ÷ toneladas de la referencia
     resultado productivo ... TCH real contra TCH de la referencia, y toneladas de más o de menos
   Lo cosechado se mide contra lo estimado para esa misma tierra: hectáreas cosechadas × TCH estimado. El estimado completo de la zafra no cambia por eso: es la meta.
   Un lote con tramos cerrados aporta una unidad por tramo y otra por lo que queda (cuts.js): sus estimados suman siempre el del lote.
   La unidad es el lote, o el grupo de lotes cuya caña no se puede separar (cargas mezcladas, división sin distinguir, un solo renglón del plan).
   Se mide contra una referencia a la vez: octubre, que es la oficial, el optimista o el reestimado de diciembre. El plan de cosecha no mide producción.
   Un TCH consolidado es siempre toneladas ÷ hectáreas del mismo conjunto: nunca un promedio de TCH ni de porcentajes. */
import {reference, scopeOf, OFFICIAL, REFERENCES} from '../../../core/harvest/program.js';
import {clusters, blockStatus, farmOf, versus, expectedLot, trips} from './metrics.js';
import {slicer, cutName, cutText} from './cuts.js';
import {ORIGIN} from './settlement.js';
import {plural, num} from '../../../core/harvest/format.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), ratio = (a, b) => a !== null && b > 0 ? a / b : null, minus = (a, b) => a === null || b === null || a === undefined || b === undefined ? null : a - b;
/** Todo lo que se puede leer de una unidad. Una clave que no exista falla: nunca devuelve «sin estimación» en silencio. */
const KEYS = [...REFERENCES, 'plan'], known = k => { if (!KEYS.includes(k)) throw Error(`Referencia desconocida: ${k}`); return k; };
/** Lo que una referencia esperaba del conjunto: área, toneladas y su TCH (toneladas ÷ área). */
function expected(rows, key) { const e = rows.map(r => reference[key](r.lot)).filter(Boolean); if (!e.length) return null; const area = sum(e, x => x.area), tons = sum(e, x => x.tons); return {area, tons, tch: ratio(tons, area)}; }
/** Real contra una referencia. `surplus`: toneladas de más (+) o de menos (−). */
const against = (ref, tons, tch) => ref && ref.tons > 0 ? {...ref, share: tons === null ? null : tons / ref.tons, surplus: tons === null ? null : tons - ref.tons, change: tons === null ? null : tons / ref.tons - 1, tchChange: tch ? minus(tch.value, ref.tch) : null} : ref ? {...ref, share: null, surplus: null, change: null, tchChange: null} : null;
/** Lo estimado para la tierra que de verdad se cosechó. Con varios lotes, cada uno con su TCH; si uno no tiene estimado propio (dos lotes en un renglón), con el del conjunto. */
export function comparable(rows, key, e = expected(rows, key)) {
  const cut = rows.filter(r => r.harvested > 0); if (!e || !cut.length) return null; const own = cut.map(r => [r, reference[key](r.lot)]), area = sum(cut, r => r.harvested);
  const rate = x => x?.area > 0 ? x.tons / x.area : x?.tch > 0 ? x.tch : null;   // un tramo que ya no tiene tierra en ese estimado conserva su TCH
  const tons = own.every(([, x]) => rate(x) !== null) ? sum(own, ([r, x]) => rate(x) * r.harvested) : e.tch === null ? null : e.tch * area; return tons === null ? null : {area, tons, tch: ratio(tons, area)};
}
const lotOf = r => r.lot.lot || r.lot.code || '', natural = (a, b) => String(a).localeCompare(String(b), 'es', {numeric: true});

/** Resultado de una unidad: un lote o un grupo inseparable. `missing`: al grupo le falta algún lote en lo que se está viendo. */
export function unitResult(every, missing = false, hide = null) {
  const shown = hide ? every.filter(r => !hide(r)) : every, rows = every, named = shown.length ? shown : every;
  const b = blockStatus(rows), work = rows.filter(r => expectedLot(r) || r.tons !== null || r.omitted), tons = b.tons, cutOff = rows.some(r => r.omitted);
  const final = work.length > 0 && work.every(r => r.manual?.value === 'final'), state = final ? 'final' : tons !== null || rows.some(r => r.omitted || r.manual?.value === 'cosecha') ? 'cosecha' : 'pendiente';   // el filtro de entregas no cambia el estado
  const pendingJoin = missing || rows.some(r => r.mixed && !r.mixed.lots.every(id => rows.some(x => x.id === id))) || rows.some(r => r.joint?.pending && !rows.some(x => x.id === r.joint.with));
  // TCH real solo con área cosechada registrada en todos los lotes que trajeron la caña. Es definitivo con el lote finalizado y el área confirmada.
  const tch = pendingJoin ? null : b.tch, harvested = b.noArea || !b.harvested ? null : b.harvested, made = final && !cutOff ? tons ?? 0 : tons;
  const whole = k => rows.every(r => reference[k](r.lot) || r.unitedBy[k].some(id => rows.some(x => x.id === id && reference[k](x.lot))));
  // Un resultado se lee contra lo comparable; lo que está abierto, contra todo su estimado.
  const measured = final && harvested !== null && tons !== null, side = (ref, k) => { const fair = measured ? comparable(rows, k, ref) : null, a0 = against(fair || ref, made, tch), a = a0 && ref ? {...a0, ...ref, fair: fair || ref} : a0; return !a ? a : !whole(k) ? {...a, share: null, surplus: null, change: null, tchChange: null, apart: true} : final && cutOff ? {...a, surplus: null, change: null} : a; };
  const refs = Object.fromEntries(KEYS.map(k => [k, side(expected(rows, k), k)])), o = refs.octubre, left = k => missing ? 0 : versus(rows, k).pending ?? 0;   // un lote cerrado sin entregas produjo cero: toda su estimación es déficit
  const closed = final ? rows.map(r => r.manual?.data?.date || r.closedOn).filter(Boolean).sort().at(-1) || null : null, first = rows.map(r => r.first).filter(Boolean).sort()[0] || null, last = rows.map(r => r.last).filter(Boolean).sort().at(-1) || null;
  const settled = rows.every(r => r.settled);
  return {id: named[0].id, rows, named, settled, hidden: !shown.length, lots: named.length, name: (named[0].mixed && pendingJoin ? `Parte de ${named[0].mixed.name}` : named.length > 1 ? (named[0].mixed ? `Bloque ${named[0].mixed.name}` : 'Lotes ' + named.map(lotOf).sort(natural).join(' y ')) : 'Lote ' + lotOf(named[0])), farm: farmOf(named[0].lot), zone: scopeOf(named[0].lot), producer: named[0].lot.name || '—',
    state, suggested: !final && rows.some(r => r.state === 'probable'), late: rows.some(r => r.late?.length), tons, harvested, tch, ...refs,
    // Avance físico: superficie cosechada sobre la estimada. Un lote finalizado con menos área deja superficie sin cosechar; no cambia el estimado.
    filtered: cutOff, physical: harvested !== null && o?.area > 0 && !o.apart ? harvested / o.area : null, uncut: final && harvested !== null && o ? Math.max(0, o.area - harvested) : null,
    // Lo que falta por cosechar es una estimación y solo existe mientras el lote no está finalizado. En uno finalizado la diferencia es excedente o déficit.
    pending: left(OFFICIAL),
    provisional: !!tch && !tch.confirmed, unsettled: pendingJoin, why: pendingJoin ? 'Pendiente de conciliación' : tons === null ? '' : !harvested ? 'Falta el área cosechada' : tch && !tch.confirmed ? 'Provisional' : '', closed, first, last,
    front: rows.map(r => r.lot.front).find(Boolean) || '', cut: rows.map(r => r.lot.cutType).find(Boolean) || '', week: rows.map(r => r.lot.week).find(w => w?.week) || null};
}
/** Total de un conjunto de unidades, con las mismas definiciones. El TCH real usa solo las unidades que tienen su área; dice cuántas faltan. */
const fairOf = (u, k) => u.state === 'final' && u[k].fair || u[k];
export function total(units) {
  const withRef = k => units.filter(u => u[k]), ref = k => { const l = withRef(k); return l.length ? {area: sum(l, u => u[k].area), tons: sum(l, u => u[k].tons), tch: ratio(sum(l, u => u[k].tons), sum(l, u => u[k].area))} : null; };
  const got = units.filter(u => u.tons !== null), tons = got.length ? sum(got, u => u.tons) : null, measured = got.filter(u => u.tch), area = sum(measured, u => u.harvested), cane = sum(measured, u => u.tons);
  const tch = measured.length && area > 0 ? {value: cane / area, confirmed: units.every(u => u.state === 'final') && measured.length === got.length && measured.every(u => u.tch.confirmed), partial: measured.length < got.length} : null;
  const official = ref(OFFICIAL), planned = official?.area || 0, harvested = units.some(u => u.harvested !== null) ? sum(units, u => u.harvested) : null;
  // La variación de TCH compara la misma tierra: el TCH estimado de las unidades medidas, no el de todo el conjunto.
  const tchRef = k => { const l = measured.filter(u => u[k] && !u[k].apart); return l.length ? ratio(sum(l, u => fairOf(u, k).tons), sum(l, u => fairOf(u, k).area)) : null; };
  // Contra una referencia se compara solo la caña y la tierra de las unidades que la tienen: un lote sin estimado no mejora el resultado de los demás.
  const side = (r, k) => { if (!r) return null; const l = withRef(k).filter(u => !u[k].apart), had = l.filter(u => u.tons !== null), cane = had.length ? sum(had, u => u.tons) : null, cutOff = l.some(u => u.filtered && u.state === 'final'), made = l.length && l.every(u => u.state === 'final') && !cutOff ? cane ?? 0 : cane, own = {...r, tons: sum(l, u => u[k].tons)};   // todo finalizado y sin entregas: produjo cero
    const fair = sum(l, u => fairOf(u, k).tons), m = measured.filter(u => u[k] && !u[k].apart), mine = m.length ? ratio(sum(m, u => u.tons), sum(m, u => u.harvested)) : null, a = against({...own, tons: fair}, made, null); return {...a, ...r, fair, ...(cutOff ? {surplus: null, change: null} : {}), tchChange: mine === null ? null : minus(mine, tchRef(k)), tchSame: tchRef(k)}; };
  const loose = units.filter(u => (!u[OFFICIAL] || u[OFFICIAL].apart) && u.tons !== null), cut = units.filter(u => u[OFFICIAL] && !u[OFFICIAL].apart && u.harvested !== null);
  return {count: units.length, lots: sum(units, u => u.lots), cuts: units.filter(u => u.tramo && u.lotOpen).length, partial: units.filter(u => u.partial).length, after: units.filter(u => u.after).length, tons, settled: sum(units, u => sum(u.rows, r => r.settled?.tons)), harvested, tch, noArea: got.length - measured.length, unsettled: units.filter(u => u.unsettled).length, ...Object.fromEntries(KEYS.map(k => [k, side(ref(k), k)])),
    physical: cut.length && planned > 0 ? sum(cut, u => u.harvested) / planned : null, extra: loose.length ? {lots: sum(loose, u => u.lots), tons: sum(loose, u => u.tons)} : null, pending: sum(units, u => u.pending), over: units.filter(u => u[OFFICIAL]?.surplus > 0.005).length, under: units.filter(u => u[OFFICIAL]?.surplus < -0.005).length,
    last: units.map(u => u.last).filter(Boolean).sort().at(-1) || null, closed: units.map(u => u.closed).filter(Boolean).sort().at(-1) || null};
}
/** Un lote con tramos: un resultado por cada tramo cerrado y, si no se terminó, lo que queda. El lote se cuenta una sola vez: en lo que queda o, ya terminado, en su último tramo. */
function pieces(r) {
  const C = r.cuts, take = slicer(r.lot), done = r.manual?.value === 'final', out = [], n = C.corte.length;
  const piece = (o, lot, tickets) => unitResult([{...r, ...o, lot, tickets, trips: trips(tickets), tons: tickets.length ? sum(tickets, t => t.tons) : null, first: tickets[0]?.ts || null, last: tickets.at(-1)?.ts || null, cuts: null, united: [], unitedBy: Object.fromEntries(KEYS.map(k => [k, []]))}]);
  // Un tramo cerrado sin área definitiva está cerrado: le falta confirmar su resultado, como a cualquier lote.
  C.corte.forEach((c, i) => { const u = piece({harvested: c.area, omitted: c.omitted + (c.tickets.length ? 0 : c.lost), late: [], area: {value: c.area, data: {final: c.final}}, manual: {value: 'final', at: c.at, data: {date: c.closed}}, state: 'final', closedOn: c.closed}, take(c.area, done && i === n - 1), c.tickets); out.push({...u, key: c.id, tramo: c, lotOpen: !done, lots: done && i === n - 1 ? 1 : 0, name: `${u.name} · ${cutName(c)}`}); });
  if (done && !C.loose.length) return out;
  // Boletos que entraron después de terminar el lote: se muestran abiertos, sin tocar los resultados cerrados ni contar el lote otra vez.
  const rest = piece({harvested: r.working, omitted: C.loose.length - C.looseShown.length, manual: r.manual?.value === 'cosecha' && (C.loose.length || !n) ? r.manual : null, area: r.working ? {value: r.working, data: {final: false}} : null}, take(0, true), C.looseShown);
  out.push({...rest, key: r.id + '#resto', lots: done ? 0 : 1, after: done, partial: !done && n > 0 && rest.state === 'pendiente', cutsBefore: n, excluded: C.excluded}); return out;
}
/** «3 lotes y 1 tramo»: un tramo se nombra aparte mientras su lote no se termine. */
export const countText = x => [x.lots || !(x.cuts || x.after) ? plural(x.lots, 'lote') : '', x.cuts ? plural(x.cuts, 'tramo') : '', x.after ? `${num(x.after, 0)} con caña posterior al cierre` : ''].filter(Boolean).join(' y ');
/** «8 lotes y 1 resto»: lo que queda de un lote con un tramo cerrado también está por cosechar, pero no es otro lote. */
export const waitText = x => { const n = x.lots - (x.partial || 0); return [n || !x.partial ? plural(n, 'lote') : '', x.partial ? plural(x.partial, 'resto') : ''].filter(Boolean).join(' y '); };
/** Las unidades de un conjunto de lotes, por estado, con sus totales. `done` consolida finalizados y en cosecha; `all` es el conjunto completo.
    Los grupos son los mismos con cualquier referencia: cambiarla no cambia qué lotes van juntos. `hide`: lotes que no se nombran ni se cuentan (los que existen solo en el reestimado). */
export function results(rows, {hide = null} = {}) {
  const cut = rows.filter(r => r.cuts && (r.cuts.corte.length || (r.cuts.excluded > 0 && r.manual?.value !== 'final'))), whole = cut.length ? rows.filter(r => !cut.includes(r)) : rows;
  const units = [...clusters(whole).map(u => unitResult(u.unit, u.missing, hide)), ...cut.flatMap(pieces)].filter(u => !u.hidden && (u.octubre || u.plan || (!hide && u.dic) || u.tons !== null || u.cutsBefore > 0)), by = s => units.filter(u => u.state === s);
  const final = by('final'), active = by('cosecha'), pending = by('pendiente');
  return {units, final: {units: final, ...total(final)}, active: {units: active, ...total(active)}, pending: {units: pending, ...total(pending)}, done: total([...final, ...active]), all: total(units)};
}
/** Lo mismo por finca o productor, ordenado por nombre. Cada finca trae sus unidades y sus totales por estado. */
export function byFarm(units) {
  const farms = new Map(); for (const u of units) { if (!farms.has(u.farm)) farms.set(u.farm, []); farms.get(u.farm).push(u); }
  return [...farms].map(([farm, list]) => ({farm, name: list[0].producer, units: list.sort((a, b) => natural(lotOf(a.rows[0]), lotOf(b.rows[0]))), ...total(list)})).sort((a, b) => natural(a.name, b.name));
}
/** Por zona: para los ámbitos que reúnen varias. `label` da el nombre de cada zona. */
export function byZone(units, label = z => z) {
  const zones = new Map(); for (const u of units) { if (!zones.has(u.zone)) zones.set(u.zone, []); zones.get(u.zone).push(u); }
  return [...zones].map(([zone, list]) => ({zone, name: label(zone), units: list, ...total(list)})).sort((a, b) => natural(a.name, b.name));
}
/** Verde si superó la referencia, rojo si quedó debajo, gris si es igual o no se puede decir. */
export const tone = v => v === null || v === undefined || Math.abs(v) < 0.005 ? 'same' : v > 0 ? 'up' : 'down';

/* ---------- Renglón comparativo: el de las tablas, el PDF, la imagen y el Excel ----------
   Resultado definitivo (TCH real, diferencias y variación) solo con el lote finalizado y su área confirmada. Lo demás es seguimiento: estimado,
   recibido y porcentaje recibido. Los dos no se suman en un mismo renglón. */
const refOf = (x, k) => x[k] && !x[k].apart ? x[k] : null, rate = (a, b) => a !== null && b > 0 ? a / b - 1 : null;
/** Lo que todavía se espera cosechar de una unidad abierta: su estimado sin la superficie excluida. */
export const liveOf = (u, k) => { const e = refOf(u, k); if (!(e && u.excluded > 0 && e.area > 0)) return e; const left = e.area - u.excluded, area = left < 0.005 ? 0 : left; return {...e, area, tons: e.tons * area / e.area}; };
const NONE = {tchReal: null, dTch: null, dT: null, varTch: null, share: null, worked: null};
/** Un lote o un grupo inseparable. `rated`: tiene resultado definitivo. */
function unitRow(u, k) {
  const est = refOf(u, k), own = est?.area ?? u[OFFICIAL]?.area ?? u.plan?.area ?? null, done = u.state === 'final', idle = done && u.tons === null && !u.filtered && !u.unsettled, real = idle ? 0 : u.tons;
  const base = {...NONE, area: own, tchEst: est?.tch ?? null, tEst: est?.tons ?? null, tReal: real, final: done, state: u.state, estArea: est?.area ?? null, lots: u.lots, first: u.first, last: u.last, origin: u.settled ? 'liquidado' : u.rows.some(r => r.settled) ? 'mixto' : '', rated: false};
  if (!done) { const live = liveOf(u, k), ok = real !== null && !u.filtered && !u.unsettled, h = ok && u.harvested > 0 ? u.harvested : null, fair = h ? comparable(u.rows, k, est) : null;
    // Con el área trabajada escrita, el rendimiento de lo que ya entró: provisional, no es un resultado ni suma en los totales.
    const prov = h ? {area: h, tchReal: real / h, tchEst: fair?.tch ?? null, tEst: fair?.tons ?? null, dT: fair ? real - fair.tons : null, dTch: fair ? real / h - fair.tch : null, share: fair ? ratio(real, fair.tons) : null, varTch: fair ? rate(real / h, fair.tch) : null} : null;
    return {...base, area: live?.area ?? own, tEst: live?.tons ?? null, estArea: live?.area ?? null, worked: u.harvested, prov, share: live && ok ? ratio(real, live.tons) : null}; }
  // Sin resultado: falta un lote del bloque, el filtro de entregas dejó boletos afuera o no se confirmó el área.
  const area = idle ? u.harvested ?? own : u.tch?.confirmed ? u.harvested : null; if (!(area > 0)) return {...base, area: u.harvested, why: u.unsettled ? 'bloque' : u.filtered ? 'filtro' : 'area'};
  const tchReal = real / area; if (!est) return {...base, area, tchReal};
  const fair = idle ? est : est.fair || est; return {...base, area, tchReal, tchEst: fair.tch, tEst: fair.tons, estArea: fair.area, tFull: est.tons, areaFull: est.area, dTch: tchReal - fair.tch, dT: real - fair.tons, varTch: rate(tchReal, fair.tch), rated: true};
}
/** Renglón de un lote, o de un conjunto (bloque, finca, zona, total): los TCH del conjunto son toneladas ÷ hectáreas de los mismos lotes, nunca promedios.
    Con todo finalizado, el resultado es de los lotes con área confirmada y estimación; lo que queda afuera se dice en `extra` (caña sin estimación)
    y `missing` (finalizados sin área confirmada). Con algún lote abierto es un seguimiento, sin resultado. */
export function comparative(x, k = OFFICIAL) {
  known(k); if (!x.units) return unitRow(x, k);
  // Con algún lote abierto el conjunto se lee contra todo su estimado: lo finalizado vuelve al suyo completo.
  const each = x.units.map(u => unitRow(u, k)), all = each.length > 0 && each.every(r => r.final), rows = all ? each : each.map(r => r.final && r.rated ? {...r, tEst: r.tFull, estArea: r.areaFull} : r), good = rows.filter(r => r.rated), had = rows.filter(r => r.tEst !== null), loose = rows.filter(r => r.tEst === null && r.tReal !== null), short = all ? had.filter(r => !r.rated) : [];
  const lack = why => { const l = short.filter(r => r.why === why); const part = l.filter(r => !r.lots).length; return l.length ? {lots: sum(l, r => r.lots), ...(part ? {cuts: part} : {}), tons: sum(l, r => r.tReal)} : null; };
  const own = all && good.length ? good : had.length ? had : rows, some = (l, f) => l.some(r => f(r) !== null && f(r) !== undefined) ? sum(l, f) : null, est = own.filter(r => r.tEst !== null), tEst = some(est, r => r.tEst), estArea = sum(est, r => r.estArea), tReal = some(own, r => r.tReal), area = some(own, r => all ? r.area : r.estArea ?? r.area), tchEst = ratio(tEst, estArea);
  const from = new Set(x.units.filter(u => u.tons !== null).map(u => u.settled)), base = {...NONE, area, tchEst, tEst, tReal, estArea, origin: !from.has(true) ? '' : from.has(false) ? 'mixto' : 'liquidado', tFull: all && good.length ? sum(good, r => r.tFull) : null, final: all, cuts: x.units.filter(u => u.tramo && u.lotOpen).length, after: x.units.filter(u => u.after).length, state: all ? 'final' : rows.some(r => r.final) ? 'mixto' : rows.some(r => r.state === 'cosecha') ? 'cosecha' : 'pendiente', lots: sum(x.units, u => u.lots), first: rows.map(r => r.first).filter(Boolean).sort()[0] || null, last: rows.map(r => r.last).filter(Boolean).sort().at(-1) || null, rated: all && good.length > 0,
    extra: had.length && loose.length ? sum(loose, r => r.tReal) : null, missing: lack('area'), partly: lack('bloque'), windowed: lack('filtro')};
  if (!all) return {...base, worked: some(own, r => r.final ? r.area : r.worked), share: tEst !== null && tReal !== null && !own.some(r => !r.final && r.tReal !== null && r.share === null && r.tEst !== 0) ? ratio(tReal, tEst) : null};   // con un lote filtrado o un bloque a medias, tampoco el total tiene porcentaje
  if (!good.length) return base;
  const tchReal = tReal / area; return {...base, tchReal, dTch: tchReal - tchEst, dT: tReal - tEst, varTch: rate(tchReal, tchEst)};
}
/** Las unidades con entregas de un estado: 'cosecha', 'final' o 'todos' (los dos). Sin filas vacías. */
export const delivered = (R, which = 'todos') => (which === 'final' ? R.final.units : which === 'cosecha' ? R.active.units : [...R.final.units, ...R.active.units]).filter(u => u.tons !== null || u.state === 'final' || u.state === 'cosecha');

/* ---------- Bloques: el total primero y después sus lotes, sin sumar dos veces ---------- */
/** Los códigos de los lotes en orden: el nombre natural de un bloque («04+12»). */
export const codesOf = rows => rows.map(lotOf).sort(natural).join('+');
/** Un nombre que solo repite los códigos se escribe siempre igual; uno propio se respeta y se acompaña con los lotes. */
export function blockLabel(name, rows) { const codes = codesOf(rows), own = String(name || '').replace(/^bloque\s+/i, '').split(/[\s,+y]+/i).filter(Boolean).sort(natural).join('+') !== codes && !!name; return {name: own && /^bloque\b/i.test(name) ? name : 'Bloque ' + (own ? name : codes), sub: own ? 'Lotes ' + codes : '', codes}; }
/** Los lotes de una unidad que reúne varios. Las toneladas son las que SIAGRI registró en cada uno; con cargas mezcladas no dan un rendimiento por lote. */
/** Con cargas mezcladas, lo que darían las toneladas registradas en un lote sobre su área. Es una consulta, no un resultado: va aparte (`ref`), sin color. */
const registered = (r, e, done) => { if (r.tons === null) return null; const area = done && r.area?.data?.final ? r.harvested : null, tchReal = area > 0 ? r.tons / area : null; return !done ? {share: e?.tons > 0 ? r.tons / e.tons : null} : tchReal === null ? null : {tchReal, dTch: minus(tchReal, e?.tch ?? null), dT: e ? minus(r.tons, e.area > 0 ? e.tons * area / e.area : e.tons) : null, varTch: e ? rate(tchReal, e.tch) : null}; };
/** El renglón tal como se muestra: si es un registro de un bloque mezclado, con sus cifras de consulta y `soft` para no presentarlas como resultado. */
export const shown = c => c.ref ? {...c, ...c.ref, soft: true} : c;
export const SOFT = '‡ Cargas mezcladas: el rendimiento válido es el del bloque.';
export const members = (u, k = OFFICIAL) => u.named.length < 2 ? [] : u.named.slice().sort((a, b) => natural(lotOf(a), lotOf(b))).map(r => { const e = reference[known(k)](r.lot); return {id: r.id, name: 'Lote ' + lotOf(r), rows: [r], tickets: r.tickets.length, c: {...NONE, ref: u.rows.some(x => x.mixed) && !u.unsettled && !u.filtered ? registered(r, e, u.state === 'final') : null, area: (u.state === 'final' ? r.harvested : null) ?? e?.area ?? null, tchEst: e?.tch ?? null, tEst: e && u.state === 'final' && r.harvested > 0 && e.area > 0 ? e.tons * r.harvested / e.area : e?.tons ?? null, tReal: r.tons, final: false, part: true, state: r.manual?.value === 'final' ? 'final' : r.tons !== null ? 'cosecha' : 'pendiente', worked: r.harvested, first: r.first, last: r.last}}; });
/** Renglones de una lista de unidades: cada bloque guardado que está completo en la lista va como un solo renglón con sus lotes debajo. */
export function entries(units, blocks = [], k = OFFICIAL) {
  const of = new Map(), used = new Set(), out = []; for (const u of units) for (const r of u.rows) of.set(r.id, [...(of.get(r.id) || []), u]);   // un lote con tramos tiene varias unidades
  const saved = blocks.filter(b => !b.mixed && b.lots.length > 1 && b.lots.every(id => of.has(id))), kid = x => ({id: x.id, name: x.cutsBefore ? `${x.name} · ${x.after ? 'Después del cierre' : 'Resto'}` : x.name, sub: x.tramo ? cutText(x.tramo) : x.settled ? ORIGIN : '', rows: x.rows, tramo: x.tramo, tickets: sum(x.rows, r => r.tickets.length), c: comparative(x, k)});
  for (const u of units) {
    if (used.has(u)) continue; const b = saved.find(x => x.lots.some(id => of.get(id).includes(u)) && x.lots.every(id => !of.get(id).some(y => used.has(y)))), list = b ? [...new Set(b.lots.flatMap(id => of.get(id)))] : [u]; list.forEach(x => used.add(x));
    if (b && list.length > 1) { const rows = list.flatMap(x => x.rows); out.push({id: b.id, block: b.id, ...blockLabel(b.name, [...new Map(list.flatMap(x => x.named).map(r => [r.id, r])).values()]), units: list, rows, tickets: sum(rows, r => r.tickets.length), c: comparative({units: list}, k), kids: list.slice().sort((x, y) => natural(lotOf(x.rows[0]), lotOf(y.rows[0]))).map(kid)}); continue; }
    // Los tramos de un lote que están en esta lista van juntos, con su total.
    const same = u.rows.length === 1 && (u.tramo || u.cutsBefore) ? of.get(u.rows[0].id).filter(x => !used.has(x) || x === u) : [u];
    if (same.length > 1) { same.forEach(x => used.add(x)); const name = 'Lote ' + lotOf(u.rows[0]), rows = same.flatMap(x => x.rows); out.push({id: u.id, block: null, name, sub: '', codes: codesOf([u.rows[0]]), units: same, rows, tickets: sum(rows, r => r.tickets.length), c: comparative({units: same}, k), kids: same.map(x => ({...kid(x), name: x.tramo ? cutName(x.tramo) : x.after ? 'Después del cierre' : 'Resto del lote', sub: x.tramo ? cutText(x.tramo) : ''}))}); continue; }
    const mix = u.rows[0].mixed, kids = members(u, k); out.push({id: u.id, block: mix && kids.length ? mix.id : null, ...(mix && kids.length && !u.unsettled ? blockLabel(mix.name, u.named) : {name: u.name, sub: u.tramo ? cutText(u.tramo) : u.after ? 'Entró después del cierre' : u.cutsBefore ? 'Resto del lote' : u.settled ? ORIGIN : '', codes: codesOf(u.named)}), tramo: u.tramo, mixed: !!mix, units: [u], rows: u.rows, tickets: sum(u.rows, r => r.tickets.length), c: comparative(u, k), kids});
  }
  return out;
}
/** Orden de una lista de renglones o fincas por su resultado. Lo que no tiene el dato va al final. */
export const SORTS = {finca: ['Finca', null], tch: ['TCH real', c => c.tchReal], variacion: ['Var. TCH (%)', c => c.varTch], toneladas: ['Δ Ton', c => c.dT], ultimo: ['Último ingreso', c => c.last]};
export function sorted(list, by) { const f = SORTS[by]?.[1]; return !f ? list : list.slice().sort((a, b) => { const x = f(a.c), y = f(b.c), no = v => v === null || v === undefined; return no(x) ? (no(y) ? 0 : 1) : no(y) ? -1 : x > y ? -1 : x < y ? 1 : 0; }); }
/** Cómo se llama la caña de un conjunto: «ingresadas» si toda pasó por la báscula de CASUR; «cosechadas» si además, o solo, la liquidó Montelimar. */
export const madeWord = x => x.settled > 0 || x.origin ? 'cosechadas' : 'ingresadas';
/** Las fechas de una tabla: de ingreso a la báscula, de corte, o las dos. */
export const dateWord = (label, origin) => !/ingreso/.test(label) ? label : origin === 'liquidado' ? label.replace('ingreso', 'corte') : origin === 'mixto' ? label + ' o corte' : label;
/** Cómo va la zafra: lo estimado, lo recibido y lo que falta cortar. Lo pendiente es lo estimado de los lotes sin empezar; no es lo estimado menos lo recibido.
    `got` es toda la caña recibida; el porcentaje y el saldo usan solo la de lotes con estimado (`counted`): lo demás se dice en `extra` y no infla el avance.
    Un grupo que no se puede separar y al que le falta un estimado tampoco se mide: ni su caña ni su estimado entran en el porcentaje. */
export function season(R, k = OFFICIAL, loose = 0) {
  const all = R.all[known(k)], goal = all?.tons ?? null, got = (R.all.tons ?? 0) + loose, wait = comparative(R.pending, k), had = R.units.filter(u => u.tons !== null), counted = sum(had.filter(u => u[k] && !u[k].apart), u => u.tons), base = goal === null ? null : goal - sum(R.units.filter(u => u[k]?.apart), u => u[k].tons);
  return {key: k, settled: R.all.settled, goal, base, area: all?.area ?? null, tch: all?.tch ?? null, got, counted, extra: got - counted, share: ratio(base === null ? null : counted, base), left: goal === null ? null : goal - counted, result: comparative(R.final, k), open: comparative(R.active, k), waiting: wait, lots: {final: R.final.lots, active: R.active.lots, pending: R.pending.lots - R.pending.partial, partial: R.pending.partial, cuts: R.final.cuts}};
}
