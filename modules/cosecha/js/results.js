/* Resultado de la cosecha: el modelo único que usan el tablero, las tablas, el Excel, el PDF y la imagen.
   Cuatro cosas distintas, que no se mezclan:
     estado operativo ....... pendiente, en cosecha o finalizado (lo decide una persona; la báscula solo sugiere)
     avance físico .......... hectáreas cosechadas ÷ hectáreas del plan (nunca se deduce de las toneladas)
     cumplimiento ........... toneladas reales ÷ toneladas de la referencia
     resultado productivo ... TCH real contra TCH de la referencia, y toneladas de más o de menos
   La unidad es el lote, o el grupo de lotes cuya caña no se puede separar (cargas mezcladas, división sin distinguir, un solo renglón del plan).
   Un TCH consolidado es siempre toneladas ÷ hectáreas del mismo conjunto: nunca un promedio de TCH ni de porcentajes. */
import {reference, scopeOf} from '../../../core/harvest/program.js';
import {clusters, blockStatus, farmOf, versus} from './metrics.js';

const sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), ratio = (a, b) => a !== null && b > 0 ? a / b : null, minus = (a, b) => a === null || b === null || a === undefined || b === undefined ? null : a - b;
/** Lo que una referencia esperaba del conjunto: área, toneladas y su TCH (toneladas ÷ área). */
function expected(rows, key) { const e = rows.map(r => reference[key](r.lot)).filter(Boolean); if (!e.length) return null; const area = sum(e, x => x.area), tons = sum(e, x => x.tons); return {area, tons, tch: ratio(tons, area)}; }
/** Real contra una referencia. `surplus`: toneladas de más (+) o de menos (−). */
const against = (ref, tons, tch) => ref && ref.tons > 0 ? {...ref, share: tons === null ? null : tons / ref.tons, surplus: tons === null ? null : tons - ref.tons, change: tons === null ? null : tons / ref.tons - 1, tchChange: tch ? minus(tch.value, ref.tch) : null} : ref ? {...ref, share: null, surplus: null, change: null, tchChange: null} : null;
const lotOf = r => r.lot.lot || r.lot.code || '', natural = (a, b) => String(a).localeCompare(String(b), 'es', {numeric: true});

/** Resultado de una unidad: un lote o un grupo inseparable. `missing`: al grupo le falta algún lote en lo que se está viendo. */
export function unitResult(every, missing = false, hide = null) {
  const shown = hide ? every.filter(r => !hide(r)) : every, rows = every, named = shown.length ? shown : every;
  const b = blockStatus(rows), work = rows.filter(r => r.lot.plan || r.tons !== null || r.omitted), tons = b.tons, cutOff = rows.some(r => r.omitted), official = expected(rows, 'oficial'), dic = expected(rows, 'ajuste');
  const final = work.length > 0 && work.every(r => r.manual?.value === 'final'), state = final ? 'final' : tons !== null || rows.some(r => r.omitted || r.manual?.value === 'cosecha') ? 'cosecha' : 'pendiente';   // el filtro de entregas no cambia el estado
  const pendingJoin = missing || rows.some(r => r.mixed && !r.mixed.lots.every(id => rows.some(x => x.id === id))) || rows.some(r => r.joint?.pending && !rows.some(x => x.id === r.joint.with));
  // TCH real solo con área cosechada registrada en todos los lotes que trajeron la caña. Es definitivo con el lote finalizado y el área confirmada.
  const tch = pendingJoin ? null : b.tch, harvested = b.noArea || !b.harvested ? null : b.harvested, made = final && !cutOff ? tons ?? 0 : tons;
  const whole = k => rows.every(r => reference[k](r.lot) || ((k === 'oficial' || r.kept) && r.united.some(id => rows.some(x => x.id === id && reference[k](x.lot)))));
  const side = (ref, k) => { const a = against(ref, made, tch); return !a ? a : !whole(k) ? {...a, share: null, surplus: null, change: null, tchChange: null, apart: true} : final && cutOff ? {...a, surplus: null, change: null} : a; };
  const o = side(official, 'oficial'), d = side(dic, 'ajuste'), left = k => missing ? 0 : versus(rows, k).pending ?? 0;   // un lote cerrado sin entregas produjo cero: toda su estimación es déficit
  const closed = final ? rows.map(r => r.manual?.data?.date || r.closedOn).filter(Boolean).sort().at(-1) || null : null, first = rows.map(r => r.first).filter(Boolean).sort()[0] || null, last = rows.map(r => r.last).filter(Boolean).sort().at(-1) || null;
  return {id: named[0].id, rows, hidden: !shown.length, lots: named.length, name: (named[0].mixed && pendingJoin ? `Parte de ${named[0].mixed.name}` : named.length > 1 ? (named[0].mixed ? `Bloque ${named[0].mixed.name}` : 'Lotes ' + named.map(lotOf).sort(natural).join(' y ')) : 'Lote ' + lotOf(named[0])), farm: farmOf(named[0].lot), zone: scopeOf(named[0].lot), producer: named[0].lot.name || '—',
    state, suggested: !final && rows.some(r => r.state === 'probable'), late: rows.some(r => r.late?.length), tons, harvested, tch, official: o, dic: d,
    // Avance físico: superficie cosechada sobre la del plan. Un lote finalizado con menos área deja superficie sin cosechar; no cambia el plan.
    filtered: cutOff, physical: harvested !== null && official?.area > 0 && !o.apart ? harvested / official.area : null, uncut: final && harvested !== null && official ? Math.max(0, official.area - harvested) : null,
    // Lo que falta por cosechar es una estimación y solo existe mientras el lote no está finalizado. En uno finalizado la diferencia es excedente o déficit.
    pending: left('oficial'), pendingDic: left('ajuste'),
    provisional: !!tch && !tch.confirmed, unsettled: pendingJoin, why: pendingJoin ? 'Pendiente de conciliación' : tons === null ? '' : !harvested ? 'Falta el área cosechada' : tch && !tch.confirmed ? 'Provisional' : '', closed, first, last,
    front: rows.map(r => r.lot.front).find(Boolean) || '', cut: rows.map(r => r.lot.cutType).find(Boolean) || '', week: rows.map(r => r.lot.week).find(w => w?.week) || null};
}
/** Total de un conjunto de unidades, con las mismas definiciones. El TCH real usa solo las unidades que tienen su área; dice cuántas faltan. */
export function total(units) {
  const withRef = k => units.filter(u => u[k]), ref = k => { const l = withRef(k); return l.length ? {area: sum(l, u => u[k].area), tons: sum(l, u => u[k].tons), tch: ratio(sum(l, u => u[k].tons), sum(l, u => u[k].area))} : null; };
  const got = units.filter(u => u.tons !== null), tons = got.length ? sum(got, u => u.tons) : null, measured = got.filter(u => u.tch), area = sum(measured, u => u.harvested), cane = sum(measured, u => u.tons);
  const tch = measured.length && area > 0 ? {value: cane / area, confirmed: units.every(u => u.state === 'final') && measured.length === got.length && measured.every(u => u.tch.confirmed), partial: measured.length < got.length} : null;
  const official = ref('official'), dic = ref('dic'), planned = official?.area || 0, harvested = units.some(u => u.harvested !== null) ? sum(units, u => u.harvested) : null;
  // La variación de TCH compara la misma tierra: el TCH del plan de las unidades medidas, no el de todo el conjunto.
  const tchRef = k => { const l = measured.filter(u => u[k] && !u[k].apart); return l.length ? ratio(sum(l, u => u[k].tons), sum(l, u => u[k].area)) : null; };
  // Contra una referencia se compara solo la caña y la tierra de las unidades que la tienen: un lote fuera del plan no mejora el resultado de los demás.
  const side = (r, k) => { if (!r) return null; const l = withRef(k).filter(u => !u[k].apart), had = l.filter(u => u.tons !== null), cane = had.length ? sum(had, u => u.tons) : null, cutOff = l.some(u => u.filtered && u.state === 'final'), made = l.length && l.every(u => u.state === 'final') && !cutOff ? cane ?? 0 : cane, own = {...r, tons: sum(l, u => u[k].tons)};   // todo finalizado y sin entregas: produjo cero
    const m = measured.filter(u => u[k] && !u[k].apart), mine = m.length ? ratio(sum(m, u => u.tons), sum(m, u => u.harvested)) : null, a = against(own, made, null); return {...a, ...r, ...(cutOff ? {surplus: null, change: null} : {}), tchChange: mine === null ? null : minus(mine, tchRef(k)), tchSame: tchRef(k)}; };
  const loose = units.filter(u => (!u.official || u.official.apart) && u.tons !== null), cut = units.filter(u => u.official && !u.official.apart && u.harvested !== null);
  return {count: units.length, lots: sum(units, u => u.lots), tons, harvested, tch, noArea: got.length - measured.length, unsettled: units.filter(u => u.unsettled).length, official: side(official, 'official'), dic: side(dic, 'dic'),
    physical: cut.length && planned > 0 ? sum(cut, u => u.harvested) / planned : null, extra: loose.length ? {lots: sum(loose, u => u.lots), tons: sum(loose, u => u.tons)} : null, pending: sum(units, u => u.pending), pendingDic: sum(units, u => u.pendingDic), over: units.filter(u => u.official?.surplus > 0.005).length, under: units.filter(u => u.official?.surplus < -0.005).length,
    last: units.map(u => u.last).filter(Boolean).sort().at(-1) || null, closed: units.map(u => u.closed).filter(Boolean).sort().at(-1) || null};
}
/** Las unidades de un conjunto de lotes, por estado, con sus totales. `done` consolida finalizados y en cosecha; `plan` es el conjunto completo. */
/** `hide`: lotes que no se nombran ni se cuentan (en un reporte oficial, los que existen solo en el reestimado). */
export function results(rows, {hide = null} = {}) {
  const units = clusters(rows, 'oficial').map(u => unitResult(u.unit, u.missing, hide)).filter(u => !u.hidden && (u.official || (!hide && u.dic) || u.tons !== null)), by = s => units.filter(u => u.state === s);
  const final = by('final'), active = by('cosecha'), pending = by('pendiente');
  return {units, final: {units: final, ...total(final)}, active: {units: active, ...total(active)}, pending: {units: pending, ...total(pending)}, done: total([...final, ...active]), plan: total(units)};
}
/** Lo mismo por finca o productor, ordenado por nombre. Cada finca trae sus unidades y sus totales por estado. */
export function byFarm(units) {
  const farms = new Map(); for (const u of units) { if (!farms.has(u.farm)) farms.set(u.farm, []); farms.get(u.farm).push(u); }
  return [...farms].map(([farm, list]) => ({farm, name: list[0].producer, units: list.sort((a, b) => natural(lotOf(a.rows[0]), lotOf(b.rows[0]))), ...total(list)})).sort((a, b) => natural(a.name, b.name));
}
/** Por zona (productores, intercambio, Montelimar, CASUR): para el ámbito general. `label` da el nombre de cada zona. */
export function byZone(units, label = z => z) {
  const zones = new Map(); for (const u of units) { if (!zones.has(u.zone)) zones.set(u.zone, []); zones.get(u.zone).push(u); }
  return [...zones].map(([zone, list]) => ({zone, name: label(zone), units: list, ...total(list)})).sort((a, b) => natural(a.name, b.name));
}
/** Verde si superó la referencia, rojo si quedó debajo, gris si es igual o no se puede decir. */
export const tone = v => v === null || v === undefined || Math.abs(v) < 0.005 ? 'same' : v > 0 ? 'up' : 'down';

/* ---------- Renglón comparativo: el de las tablas, el PDF, la imagen y el Excel ---------- */
const refOf = (x, k) => x[k] && !x[k].apart ? x[k] : null;
/** Un lote o un grupo inseparable. Una sola área: la cosechada si se registró; si no, la del lote, que es la del plan oficial (la de la referencia
    elegida solo si el lote no está en el plan): así la cifra real no cambia con el estimado contra el que se compara.
    `kind`: 'final' resultado definitivo · 'prov' con área cortada, sin cerrar · 'fecha' toneladas a la fecha sobre el área del lote. */
function unitRow(u, k) {
  const est = refOf(u, k), own = refOf(u, 'official')?.area || est?.area || null, done = u.state === 'final', real = done && u.tons === null && !u.filtered ? 0 : u.tons;
  let area = null, tchReal = null, kind = done ? 'final' : 'fecha';
  if (u.tch) { area = u.harvested; tchReal = u.tch.value; if (!done) kind = 'prov'; }
  // Sin TCH medido: en cosecha, sobre el área del lote; finalizado sin entregas, sobre la cosechada si se registró.
  else if (!u.unsettled && est && own > 0 && real !== null && !u.filtered && (!done || u.tons === null)) { area = (done ? u.harvested : null) ?? own; tchReal = real / area; }
  const tchEst = est?.tch ?? null, dTch = minus(tchReal, tchEst), dT = !est || real === null || (done && u.filtered) ? null : real - est.tons;
  return {area: area ?? own ?? u.harvested ?? null, tchEst, tchReal, dTch, tEst: est?.tons ?? null, tReal: real, dT, varTch: tchReal !== null && tchEst > 0 ? tchReal / tchEst - 1 : null, kind, final: done, finalTch: done, state: u.state, estArea: est?.area ?? null, rated: tchReal !== null && !!est};
}
/** Renglón de un lote, o de un conjunto (finca, zona, total): los TCH del conjunto son toneladas ÷ hectáreas de los mismos lotes, nunca promedios.
    Área y toneladas son de los lotes con estimación; la caña de los demás va en `extra`. Si ninguno tiene estimación, son las de todos.
    `partial`: a algún lote con estimación le falta el área, y el TCH es solo de los demás. `finalTch`: el TCH del renglón es un resultado definitivo. */
export function comparative(x, k = 'official') {
  if (!x.units) return unitRow(x, k);
  const rows = x.units.map(u => unitRow(u, k)), had = rows.filter(r => r.tEst !== null), rated = rows.filter(r => r.rated), area = sum(rated, r => r.area), all = rows.length > 0 && rows.every(r => r.final);
  const tchReal = rated.length && area > 0 ? sum(rated, r => r.tReal) / area : null, tchEst = rated.length ? ratio(sum(rated, r => r.tEst), sum(rated, r => r.estArea)) : null, got = had.filter(r => r.tReal !== null);
  const loose = rows.filter(r => r.tEst === null && r.tReal !== null), tEst = had.length ? sum(had, r => r.tEst) : null, tReal = got.length ? sum(got, r => r.tReal) : !had.length && loose.length ? sum(loose, r => r.tReal) : all && had.length ? 0 : null, partial = rated.length < got.length;
  return {area: sum(had.length ? had : rows, r => r.area) || null, tchEst, tchReal, dTch: minus(tchReal, tchEst), tEst, tReal, dT: tEst === null || tReal === null || had.some(r => r.final && r.dT === null) ? null : tReal - tEst, varTch: tchReal !== null && tchEst > 0 ? tchReal / tchEst - 1 : null,
    kind: all ? 'final' : rated.some(r => r.kind === 'fecha') ? 'fecha' : 'prov', final: all, finalTch: all && !partial, partial, extra: had.length && loose.length ? sum(loose, r => r.tReal) : null, lots: sum(x.units, u => u.lots)};
}
/** Las unidades con entregas de un estado: 'cosecha', 'final' o 'todos' (los dos). Sin filas vacías. */
export const delivered = (R, which = 'todos') => (which === 'final' ? R.final.units : which === 'cosecha' ? R.active.units : [...R.active.units, ...R.final.units]).filter(u => u.tons !== null || u.state === 'final');
