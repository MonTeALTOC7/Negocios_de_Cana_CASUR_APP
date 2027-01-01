/* Lotes de la zafra. Cada fuente se conserva aparte y ninguna completa a otra:
     octubre ..... aforo del 12-Oct-2026: el estimado OFICIAL de producción de la zafra
     optimista ... escenario optimista del mismo aforo, no oficial
     dic ......... reestimado de diciembre, no oficial: solo los lotes que trae (productores)
     plan ........ plan de cosecha: semanas, frentes y toneladas programadas. Es logística: no mide producción
   Motor puro, sin pantalla ni almacenamiento: lo comparten el Maestro y el módulo Cosecha.
   Ninguna fuente se sobrescribe: los archivos se guardan tal como llegaron y las decisiones van aparte. */
import {canonicalFarm, canonicalLot, identityKey} from '../shared-data/maestro-central.js';
import {addDays, date, toDays, daysBetween} from './format.js';

export const MONTH_LABEL = {oct: 'octubre', nov: 'noviembre', dic: 'diciembre'};
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);
export const cleanCode = v => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '');
export const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/* ---------- Decisiones: registro que solo crece ---------- */
export const newer = (a, b) => a.at === b.at ? a.id > b.id : a.at > b.at;
/** Decisiones que valen para una sola zafra: el lote se cosecha de nuevo en la siguiente. */
export const SEASONAL = new Set(['estado', 'area', 'aptitud', 'division', 'bloque', 'tramo']);
/** Decisiones en las que dos equipos no pueden pisarse: si deciden distinto sin haberse visto, ninguna vale hasta que una persona elige. */
export const STRICT = new Set(['estado', 'area', 'aptitud', 'division', 'tramo', 'boleto', 'alias', 'deshacer']);
const same = (a, b) => JSON.stringify(a.value ?? null) === JSON.stringify(b.value ?? null) && JSON.stringify(a.data ?? null) === JSON.stringify(b.data ?? null);
const prevOf = d => d.prev === null || d.prev === undefined ? [] : Array.isArray(d.prev) ? d.prev : [d.prev];
/**
 * Decisión vigente por tipo y destino. Cada decisión nueva dice a cuál reemplaza («prev»): así se sabe si quien decidió había visto
 * la otra. Si dos equipos decidieron distinto sin verse, la decisión queda en conflicto. En los tipos de STRICT un conflicto no tiene
 * efecto (valor nulo: vuelve la sugerencia de báscula, el área sin dato, la aptitud pendiente) hasta que se resuelve; nunca gana la que
 * llegó última. Las decisiones anteriores a este registro no traen «prev» y entre ellas sigue valiendo la más reciente.
 */
export function currentDecisions(decisions = [], zafra = null) {
  const groups = new Map(), map = new Map();
  for (const d of decisions) { if (zafra && d.zafra && d.zafra !== zafra && SEASONAL.has(d.type)) continue; const k = d.type + '|' + d.target; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); }
  for (const [k, list] of groups) {
    const last = list.reduce((a, b) => newer(b, a) ? b : a);
    if (list.length === 1 || !list.some(d => Object.hasOwn(d, 'prev'))) { map.set(k, last); continue; }
    const byId = new Map(list.map(d => [d.id, d])), legacy = list.filter(d => !Object.hasOwn(d, 'prev')), gone = new Set();
    const drop = id => { if (gone.has(id)) return; gone.add(id); const d = byId.get(id); if (!d) return; if (Object.hasOwn(d, 'prev')) prevOf(d).forEach(drop); else for (const x of legacy) if (newer(d, x)) drop(x.id); };
    for (const d of list) if (Object.hasOwn(d, 'prev')) prevOf(d).forEach(drop);
    for (const d of legacy) for (const x of legacy) if (newer(d, x)) gone.add(x.id);
    const heads = list.filter(d => !gone.has(d.id)).sort((a, b) => newer(a, b) ? -1 : 1), top = heads[0] || last;
    if (heads.length < 2 || heads.every(h => same(h, top))) { map.set(k, top); continue; }
    map.set(k, STRICT.has(top.type) ? {...top, value: null, data: null, conflict: heads} : {...top, conflict: heads});
  }
  return map;
}
/** Decisiones en conflicto, para mostrarlas y resolverlas. */
export const conflictsOf = map => [...map.values()].filter(d => d.conflict);
/** A cuál reemplaza una decisión nueva: la vigente de ese tipo y destino, o todas las que estaban en conflicto. */
export function supersedes(map, type, target) { const d = map.get(type + '|' + target); return !d ? null : d.conflict ? d.conflict.map(x => x.id) : d.id; }
/** Un lote guardado solo por su código («?|código») pasa a su identidad de hacienda y lote cuando el Maestro o diciembre lo traen. */
export function renamed(d, canon) {
  if (['estado', 'area', 'aptitud', 'division', 'tramo'].includes(d.type)) { const target = canon(d.target); return target === d.target ? d : {...d, target}; }
  if (d.type === 'alias' && d.value && d.value !== '@externo') { const value = canon(d.value); return value === d.value ? d : {...d, value}; }
  if (d.type === 'bloque' && Array.isArray(d.value?.lots)) return {...d, value: {...d.value, lots: [...new Set(d.value.lots.map(canon))]}};
  return d;
}
export const decided = (map, type, target) => { const d = map.get(type + '|' + target); return d && d.value !== null && d.value !== undefined ? d : null; };
/** Una carga o archivo deshecho se conserva, pero no se usa. */
export const isUndone = (map, id) => !!decided(map, 'deshacer', id);

/** Archivo vigente de cada parte: el último cargado que no se haya deshecho. Lo que se deduce de Cronológico vale mientras no haya un plan. */
export function activeParts(sources = [], map = new Map(), zafra = null) {
  const out = {};
  for (const s of [...sources].sort((a, b) => !a.derived !== !b.derived ? (a.derived ? -1 : 1) : a.loadedAt < b.loadedAt ? -1 : a.loadedAt > b.loadedAt ? 1 : a.id < b.id ? -1 : 1)) {
    if (isUndone(map, s.id) || (zafra && s.zafra !== zafra)) continue;
    for (const [part, rows] of Object.entries(s.parts || {})) out[part] = {rows, source: s};
  }
  return out;
}

/* ---------- Estimaciones ---------- */
export const milling = c => !c || /^molienda/.test(norm(c));
/** Diciembre es válido si trae un TCH numérico. El cero solo vale como cero real en un lote clasificado para molienda. */
export function estimateState(e, classification) {
  if (!e || !isNum(e.tch)) return 'falta';
  if (e.tch > 0) return 'valido';
  return milling(classification) ? 'cero' : 'sin-estimacion';
}
const usable = s => s === 'valido' || s === 'cero';
const withTons = e => ({area: isNum(e.area) ? e.area : null, tch: e.tch, tons: isNum(e.tons) ? e.tons : isNum(e.area) ? e.area * e.tch : null});

/* ---------- Semanas ---------- */
/** ¿La fecha del plan es solo el punto medio de su semana? Semana 1 = primeros siete días desde el inicio de zafra. */
export function weekInfo(week, day, start) {
  const w = isNum(week) && week > 0 ? week : null;
  if (w && start) {
    const from = addDays(start, (w - 1) * 7), to = addDays(from, 6), midpoint = !day || day === addDays(from, 3);
    return {week: w, from, to, midpoint, day: day || null};
  }
  return w || day ? {week: w, from: null, to: null, midpoint: false, day: day || null} : null;
}
/** Inicio de zafra deducido del plan, si el archivo no lo trae: todas las semanas deben dar el mismo. */
export function deduceStart(rows) {
  const starts = new Map();
  for (const r of rows || []) if (r.week && r.day) { const s = addDays(r.day, -(r.week - 1) * 7 - 3); starts.set(s, (starts.get(s) || 0) + 1); }
  return starts.size === 1 ? [...starts.keys()][0] : null;
}
/** Un plan que trae fechas y no números de semana (el de Cronológico): semanas de lunes a domingo, que se nombran por su lunes. El número
    interno solo ordena; nunca se muestra, para no confundirlo con el de la programación oficial. */
export const mondayOf = day => addDays(day, -((toDays(day) + 3) % 7 + 7) % 7);
export const weekByDate = (day, start) => { if (!day || !start) return null; const n = Math.floor(daysBetween(start, day) / 7) + 1, from = addDays(start, (n - 1) * 7); return {week: n, from, to: addDays(from, 6), midpoint: day === addDays(from, 3), day, byDate: true}; };
/** Nombre de una semana: «Semana 3» o «Semana del 21-Dic». */
export const weekName = w => !w?.week ? 'Sin semana' : w.byDate ? 'Semana del ' + date(w.from).slice(0, 6) : 'Semana ' + w.week;
export const weekShort = w => !w?.week ? '—' : w.byDate ? date(w.from).slice(0, 6) : String(w.week);
export const weekText = w => w?.byDate ? (w.midpoint ? weekName(w) : date(w.day)) : !w ? 'Sin semana programada' : w.week && (w.midpoint || !w.day) ? 'Semana ' + w.week : w.week ? `Semana ${w.week} · ${date(w.day)}` : date(w.day);
export const weekRange = w => w?.from ? `${date(w.from)} al ${date(w.to)}` : '';

/* ---------- Tramos ---------- */
/** ¿El renglón se contradice? Área × TCH tiene que dar sus toneladas; se tolera el redondeo del archivo (área a 2 decimales y TCH entero). */
export const contradicts = e => !!e && e.area > 0 && e.tch > 0 && isNum(e.tons) && Math.abs(e.area * e.tch - e.tons) > 1 + e.area * 0.5 + e.tch * 0.005;
/** Identidad de un tramo dentro de su lote: semana y toneladas del archivo, nunca la escala con que se muestran las semanas. Si un archivo nuevo las cambia, el área se vuelve a revisar. */
const nameTramos = l => { const seen = new Map(); for (const t of l.tramos) { const k = `${t.fileWeek ?? ''}-${(t.tons || 0).toFixed(2)}`, n = seen.get(k) || 0; seen.set(k, n + 1); t.id = `${l.id}#${k}${n ? '-' + (n + 1) : ''}`; } };

/* ---------- Lotes ---------- */
/**
 * @param sources archivos cargados en este equipo; @param decisions decisiones;
 * @param maestro registros del Maestro Central ({key, identity, farm, attributes, estimate}); @param aforo {date, season}
 */
export function buildProgram({sources = [], base = [], decisions = [], maestro = [], aforo = {}, zafra = null} = {}) {
  const parts = activeParts([...base, ...sources], currentDecisions(decisions), zafra), lots = new Map(), byCode = new Map();
  const index = (code, id) => { const c = cleanCode(code); if (c && !byCode.has(c)) byCode.set(c, id); };
  const lotOf = (id, seed) => {
    if (!lots.has(id)) lots.set(id, {id, farm: null, lot: null, code: null, name: null, zone: null, variety: null, irrigation: null, inMaestro: false, maestroArea: null,
      app: null, optimistic: null, oct: null, dic: null, estimates: {}, classification: null, plan: null, tramos: [], montelimar: null, front: null, week: null, cutType: null, condition: null, splitFrom: null, splitTo: []});
    const l = lots.get(id); for (const [k, v] of Object.entries(seed)) if (l[k] === null || l[k] === undefined) l[k] = v; return l;
  };
  for (const r of maestro) {
    const l = lotOf(r.key, {farm: r.identity.farmCode, lot: r.identity.lot, code: cleanCode(r.identity.lotCode), name: r.farm.name, zone: r.farm.zone, variety: r.attributes?.variety, irrigation: r.attributes?.irrigationType});
    l.inMaestro = true; l.maestroArea = isNum(r.attributes?.area) ? r.attributes.area : null; index(r.identity.lotCode, r.key);
    const season = r.estimate?.season ?? aforo.season;   // un aforo de otra zafra no estima esta
    // La misma cuenta de Cronológico: área de molienda por TCH. El optimista no trae área propia: es otro TCH para la misma tierra.
    if (r.estimate?.status === 'usable' && isNum(r.estimate.tch) && (!zafra || !season || season === zafra)) {
      const area = isNum(r.areas?.milling) ? r.areas.milling : l.maestroArea, of = (tch, tons) => ({area, tch, tons: isNum(area) ? area * tch : isNum(tons) ? tons : null}), up = r.layers?.forecastOptimistic;
      l.app = of(r.estimate.tch, r.estimate.tons); if (isNum(up?.tch) && (!zafra || !up.season || up.season === zafra)) l.optimistic = of(up.tch, up.tons);
    }
  }
  for (const r of parts.maestro?.rows || []) {
    const id = identityKey(canonicalFarm(r.farm), canonicalLot(r.lot)), l = lotOf(id, {farm: canonicalFarm(r.farm), lot: canonicalLot(r.lot), code: cleanCode(r.code), name: r.name, zone: r.zone, variety: r.variety});
    index(r.code, id); l.estimates = r.estimates || {}; l.classification = r.classification || null; l.inDecember = true;
    l.dic = l.estimates.dic || null; l.oct = l.estimates.oct || null; l.front = r.front || null; l.cutType = r.cutType || null; l.condition = r.condition || null; l.fileWeek = {week: r.week, day: r.day};
  }
  const idOf = code => { const c = cleanCode(code); if (!byCode.has(c)) byCode.set(c, '?|' + c); return byCode.get(c); };
  // Sin números de semana en el plan, las semanas salen de sus fechas; las de los demás archivos se llevan a la misma escala.
  const byDate = !!parts.plan?.source.derived, season = parts.logistica?.source.start || parts.maestro?.source.start || deduceStart([...(parts.logistica?.rows || []), ...(parts.maestro?.rows || [])]) || null, dayOf = r => r.day || (isNum(r.week) && r.week > 0 && season ? addDays(season, (r.week - 1) * 7 + 3) : null);
  const days = byDate ? Object.values(parts).flatMap(p => p.rows.map(dayOf)).filter(Boolean).sort() : [];
  const start = byDate ? (days.length ? mondayOf(days[0]) : null) : parts.logistica?.source.start || parts.plan?.source.start || deduceStart(parts.plan?.rows) || null, weekOf = (week, day) => byDate ? weekByDate(dayOf({week, day}), start) : weekInfo(week, day, start);
  for (const r of parts.plan?.rows || []) {
    const id = idOf(r.code), l = lotOf(id, {code: cleanCode(r.code), name: r.name, zone: r.zone, variety: r.variety});
    if (l.plan) { l.plan.repeated = (l.plan.repeated || 1) + 1; l.plan.area += r.area || 0; l.plan.tons += r.tons || 0; if (l.plan.area > 0) l.plan.tch = l.plan.tons / l.plan.area; continue; }
    l.plan = {category: r.category || 'CASUR', area: isNum(r.area) ? r.area : null, tch: isNum(r.tch) ? r.tch : null, tons: isNum(r.tons) ? r.tons : null, day: r.day || null, week: weekOf(r.week, r.day), front: r.front, sequence: r.sequence, cutType: r.cutType, condition: r.condition, age: r.age, ...(r.noEstimate ? {noEstimate: true} : {})};
    // Lo deducido de Cronológico es el respaldo: la semana, el corte y el frente de un archivo cargado prevalecen.
    if (byDate) l.cutType ||= r.cutType; else { l.week = l.plan.week; l.front = r.front || l.front; l.cutType = r.cutType || l.cutType; l.condition = r.condition || l.condition; }
  }
  for (const r of parts.logistica?.rows || []) {
    const id = idOf(r.code), l = lotOf(id, {code: cleanCode(r.code), name: r.name, zone: r.zone, variety: r.variety});
    l.tramos.push({area: r.area, tch: r.tch, tons: r.tons, week: weekOf(r.week, r.day), fileWeek: isNum(r.week) && r.week > 0 ? r.week : null, front: r.front, sequence: r.sequence, classification: r.classification});
    if (!l.week) { l.week = weekOf(r.week, r.day); l.front ||= r.front; } else if (byDate) l.front ||= r.front;
  }
  for (const r of parts.montelimar?.rows || []) {
    const l = lotOf(idOf(r.code), {code: cleanCode(r.code), name: r.name, zone: r.zone});
    l.montelimar = {area: r.area, tons: r.tons, day: r.day}; if (!l.week) l.week = l.plan ? weekOf(null, r.day) : weekInfo(null, r.day, start);
  }
  if (byDate) for (const l of lots.values()) if (!l.week && l.plan) l.week = weekOf(l.fileWeek?.week, l.fileWeek?.day) || l.plan.week;
  // Tramos: el archivo del plan conserva uno solo; los demás existen únicamente en la programación logística.
  for (const l of lots.values()) {
    if (l.plan && !l.plan.repeated && contradicts(l.plan)) l.plan.conflict = true;
    // Un solo tramo con el renglón del plan contradictorio: se revisa igual que los demás.
    if (l.tramos.length < 2) l.tramos = l.plan?.conflict ? [{area: l.plan.area, tch: l.plan.tch, tons: l.plan.tons, week: l.plan.week, fileWeek: l.plan.week?.week ?? null, front: l.plan.front, sequence: l.plan.sequence, classification: null}] : [];
    let used = false;
    for (const t of l.tramos) {
      t.inPlan = !used && !!l.plan && Math.abs((t.tons || 0) - (l.plan.tons || 0)) < 0.6; used ||= t.inPlan;
      // La hoja repite la misma área en los dos tramos. Si no concuerda con sus toneladas, el área se infiere (t ÷ TCH) y queda por revisar.
      t.areaInFile = t.area; if (t.tch > 0 && isNum(t.tons) && (!isNum(t.area) || Math.abs(t.area * t.tch - t.tons) > 1)) { t.area = t.tons / t.tch; t.areaDerived = true; t.areaInferred = t.area; }
    }
    nameTramos(l);
  }
  const canon = id => { if (lots.has(id)) return id; if (String(id).includes('#')) { const [lot, ...key] = String(id).split('#'); return [canon(lot), ...key].join('#'); } const [f, s = ''] = String(id).split('|'), known = f === '?' ? byCode.get(s) : '?|' + f + s; return known && lots.has(known) ? known : id; };
  const map = currentDecisions(decisions.map(d => renamed(d, canon)), zafra);
  // Un lote que solo está en el plan no trae código de finca. Si su nombre y su código corresponden a una única finca conocida, se agrupa con ella.
  const farms = new Map(); for (const l of lots.values()) if (l.farm && l.name) { const k = norm(l.name); if (!farms.has(k)) farms.set(k, new Set()); farms.get(k).add(l.farm); }
  for (const l of lots.values()) if (!l.farm && l.name && l.code) { const f = farms.get(norm(l.name)); if (f?.size === 1 && l.code.startsWith([...f][0])) l.farmKey = [...f][0]; }
  detectSplits(lots);
  for (const l of lots.values()) finishLot(l, map, parts, aforo, byDate ? weekOf : null);
  // Un lote separado de otro no se compara solo si diciembre no resolvió el original: el aforo de los dos es un único renglón.
  for (const l of lots.values()) { const p = !l.app && l.splitFrom ? lots.get(l.splitFrom) : null; l.unpaired = !!p?.app && !usable(p.dicState) && !p.withheld; }
  return {zafra, aforo, lots, byCode, parts, start, byDate, decisions: map, totals: totals([...lots.values()], byDate), idOf, canon};
}

/** División de un lote: «09» + «09A» en diciembre suman el área que octubre tenía en «09» solo. No se inventa: la suma debe cerrar. */
export function detectSplits(lots) {
  for (const l of lots.values()) {
    const m = /^(\d+)([A-Z])$/.exec(l.lot || ''); if (!m || !l.inDecember || l.inMaestro || !isNum(l.dic?.area)) continue;
    const parent = lots.get(`${l.farm}|${m[1]}`); if (!parent?.inDecember || !isNum(parent.dic?.area)) continue;
    const before = parent.oct?.area ?? parent.maestroArea;
    if (isNum(before) && !(l.oct?.area > 0) && Math.abs(before - parent.dic.area - l.dic.area) <= 0.05) { l.splitFrom = parent.id; parent.splitTo.push(l.id); parent.splitArea = before; l.splitArea = before; }
  }
}

function finishLot(l, map, parts, aforo, weekOf) {
  const src = parts.maestro?.source; l.dicState = estimateState(l.dic, l.classification);
  const options = ['dic', 'nov', 'oct'].map(m => ({month: m, e: l.estimates[m], state: estimateState(l.estimates[m], l.classification)}))
    .filter(o => !l.splitFrom || o.month === 'dic' || o.e?.area > 0);   // antes de dividirse, el lote nuevo no existía: su 0 de octubre no es una estimación
  const hit = options.find(o => usable(o.state));
  // Vigente: diciembre si es válido; si no, el último dato disponible con su mes y su fuente, sin llamarlo diciembre.
  l.current = hit ? {...withTons(hit.e), month: hit.month, monthLabel: MONTH_LABEL[hit.month], isDecember: hit.month === 'dic', zero: hit.state === 'cero', source: src?.fileName || null, sourceAt: src?.loadedAt || null}
    : l.app ? {...withTons({...l.app, area: l.app.area}), month: 'aforo', monthLabel: aforo.date ? 'aforo del ' + date(aforo.date) : 'último aforo', isDecember: false, zero: l.app.tch === 0, source: 'Maestro publicado', sourceAt: aforo.date || null}
      : null;
  // Lote dividido sin TCH de diciembre: el TCH anterior vale solo para el área que le quedó; la otra parte ya cuenta en el lote nuevo.
  if (l.current && !l.current.isDecember && l.splitTo.length && isNum(l.dic?.area)) l.current = {...l.current, area: l.dic.area, tons: l.dic.area * l.current.tch, areaAfterSplit: true};
  // Diciembre lo evaluó y lo dejó sin producción (no apto, sin caña, área cero): es una decisión de campo, no un dato que falta.
  // «current» conserva el último dato como antecedente; «estimate» es lo que se puede mostrar como vigente.
  const unfit = !!l.classification && !milling(l.classification);
  l.withheld = !!l.inDecember && !usable(l.dicState) && (unfit || (isNum(l.dic?.area) && l.dic.area <= 0)); l.estimate = l.withheld ? null : l.current;
  if (!l.week && l.splitFrom === null && (l.fileWeek?.week || l.fileWeek?.day)) l.week = weekOf ? weekOf(l.fileWeek.week, l.fileWeek.day) : weekInfo(l.fileWeek.week, l.fileWeek.day, parts.logistica?.source.start || null);
  l.category = l.plan ? l.plan.category : l.montelimar ? 'Montelimar' : 'Sin programar';
  // La decisión sobre un tramo reemplaza solo el área calculada: el archivo, sus toneladas y el valor inferido se conservan.
  for (const t of l.tramos) { const d = decided(map, 'tramo', t.id); t.areaDecision = d; if (d && t.areaDerived) { t.area = d.value; t.areaDerived = false; } }
  l.inferred = l.tramos.filter(t => t.areaDerived); l.reviewed = l.tramos.filter(t => t.areaInferred && t.areaDecision); l.dicConflict = contradicts(l.dic);
  l.tramoArea = l.tramos.length ? sum(l.tramos, t => t.area) : null; l.matchesMaestro = l.tramoArea !== null && isNum(l.maestroArea) ? Math.abs(l.tramoArea - l.maestroArea) <= 0.02 : null;
  l.extra = l.plan && l.tramos.length ? {area: sum(l.tramos, t => t.area) - (l.plan.area || 0), tons: sum(l.tramos, t => t.tons) - (l.plan.tons || 0), tramos: weekOf ? l.tramos.length - 1 : l.tramos.filter(t => !t.inPlan).length, conflict: l.plan.conflict ? (l.tramos.find(t => t.inPlan)?.area ?? l.plan.area) - l.plan.area : 0} : null;
  // Aptitud: un lote planificado que diciembre no clasifica para molienda queda a la espera de la decisión.
  const doubt = !!(l.plan || l.app) && (unfit || l.withheld), d = decided(map, 'aptitud', l.id);
  l.aptitude = !doubt && !d ? 'apta' : d?.value === 'incluir' ? 'incluida' : d?.value === 'excluir' ? 'excluida' : doubt ? 'pendiente' : 'apta';
  l.aptitudeReason = !doubt ? null : unfit ? l.classification : 'Área cero';
  l.aptitudeConflict = unfit && (l.dic?.tch > 0 || l.dic?.tons > 0);   // no apto con producción: se avisa y el dato queda como vino
  l.aptitudeDecision = d;
  l.target = target(l);
}
/** Proyección técnica del plan (no es el estimado oficial): diciembre si es válido; si no, conserva las toneladas del plan. Null si no participa o está pendiente. */
function target(l) {
  if (!l.plan || l.aptitude === 'pendiente' || l.aptitude === 'excluida') return null;
  if (usable(l.dicState)) { const e = withTons(l.dic); return {area: e.area ?? l.plan.area, tch: e.tch, tons: e.tons, basis: 'dic'}; }
  const area = (l.plan.area || 0) + (l.extra?.area || 0), tons = (l.plan.tons || 0) + (l.extra?.tons || 0);
  return {area, tch: l.extra && area > 0 ? tons / area : l.plan.tch, tons, basis: 'plan'};
}

/** Diferencia entre el plan de cosecha y su proyección técnica, paso a paso: cada renglón es verificable y la suma cierra.
    «lots» son los lotes que toca el renglón; «dLots» y «dTramos», cuántos lotes y tramos suma o resta. Un tramo más no es un lote más. */
export function totals(list, byDate = false) {
  const plan = list.filter(l => l.plan), group = (key, label, items, area, tons, dLots = 0, dTramos = 0) => ({key, label, lots: items.length, dLots, dTramos, area, tons, ids: items.map(l => l.id)});
  const A = l => l.plan.area || 0, T = l => l.plan.tons || 0, pend = plan.filter(l => l.aptitude === 'pendiente'), out = plan.filter(l => l.aptitude === 'excluida'), apt = plan.filter(l => l.target);
  const rowsOf = l => l.plan.repeated || 1, tr = apt.filter(l => l.extra?.tramos), bad = apt.filter(l => l.extra?.conflict), adj = apt.filter(l => l.target.basis === 'dic');
  // Si el lote original conserva las toneladas del plan, esas ya cubren toda el área anterior: el lote nuevo no se suma otra vez.
  const parents = new Map(plan.map(l => [l.id, l])), fresh = list.filter(l => l.splitFrom && !l.plan && parents.has(l.splitFrom) && parents.get(l.splitFrom).target?.basis !== 'plan'), split = fresh.filter(l => usable(l.dicState) && l.aptitude !== 'excluida' && (!l.aptitudeConflict || l.aptitude === 'incluida'));
  const xc = l => l.extra?.conflict || 0, xa = l => l.extra?.area || 0, xt = l => l.extra?.tons || 0;
  const steps = [
    group('plan', 'Plan de cosecha', plan, sum(plan, A), sum(plan, T), plan.length, sum(plan, rowsOf)),
    group('pendiente', 'Por confirmar para cosecha', pend, -sum(pend, A), -sum(pend, T), -pend.length, -sum(pend, rowsOf)),
    group('excluida', 'Confirmados fuera de cosecha', out, -sum(out, A), -sum(out, T), -out.length, -sum(out, rowsOf)),
    group('tramos', byDate ? 'Diferencia entre la logística cargada y el Maestro' : 'Tramos que el archivo del plan no incluye', tr, sum(tr, l => xa(l) - xc(l)), sum(tr, xt), 0, sum(tr, l => l.extra.tramos)),
    group('contradiccion', 'Área del plan que no concuerda con sus toneladas', bad, sum(bad, xc), 0),
    group('dic', 'Ajuste por el reestimado de diciembre', adj, sum(adj, l => l.target.area - A(l) - xa(l)), sum(adj, l => l.target.tons - T(l) - xt(l))),
    group('division', 'Lotes nuevos por división', split, sum(split, l => l.dic.area), sum(split, l => withTons(l.dic).tons), split.length, split.length),
  ];
  for (const l of split) l.inTarget = true;
  const total = {area: sum(steps, s => s.area), tons: sum(steps, s => s.tons)}, inTarget = [...apt, ...split];
  // El área inferida entra en la meta solo si el lote no tiene diciembre; se informa aparte, nunca como dato confirmado.
  const inferred = plan.filter(l => l.inferred.length), counted = inferred.filter(l => l.target?.basis === 'plan'), inf = list => ({lots: list.length, tramos: sum(list, l => l.inferred.length), area: sum(list, l => sum(l.inferred, t => t.area))});
  return {steps, plan: {lots: plan.length, area: steps[0].area, tons: steps[0].tons}, target: {lots: inTarget.length, tramos: sum(steps, s => s.dTramos), ...total, inferred: inf(counted), withDecember: inTarget.filter(l => usable(l.dicState)).length},
    review: {...inf(inferred), ids: list.filter(l => l.inferred.length || (l.plan && l.dicConflict)).map(l => l.id)}, reviewed: list.filter(l => l.reviewed.length).map(l => l.id),
    pending: {lots: pend.length, area: sum(pend, A), tons: sum(pend, T), ids: pend.map(l => l.id)}, montelimar: (m => ({lots: m.length, area: sum(m, l => l.montelimar.area), tons: sum(m, l => l.montelimar.tons)}))(list.filter(l => l.montelimar)),
    splitPending: fresh.filter(l => !usable(l.dicState)).map(l => l.id),
    unscheduled: list.filter(l => !l.plan && !l.montelimar && !parents.has(l.splitFrom) && l.inDecember && l.dicState === 'valido' && (!l.aptitudeConflict || l.aptitude === 'incluida')).map(l => l.id), conflicts: list.filter(l => l.aptitudeConflict).map(l => l.id)};
}
/** ¿Diciembre redujo el área oficial? En un lote dividido se compara con la suma de sus partes. */
export const reducedArea = (l, lots) => !!l.app && isNum(l.dic?.area) && l.dic.area + sum(l.splitTo.map(i => lots.get(i)).filter(x => !x.app), x => x.dic?.area) < l.app.area - 0.005;
/** El estimado oficial de producción y las tres referencias que se pueden elegir. El plan no es una de ellas: programa la cosecha. */
export const OFFICIAL = 'octubre', REFERENCES = ['octubre', 'optimista', 'dic'];
/** Lo que cada fuente dice de un lote: {area, tch, tons}, o null si no lo trae. Un dato que falta queda sin dato: nunca se toma de otra fuente. */
export const reference = {
  octubre: l => l.app || null,
  optimista: l => l.optimistic || null,
  dic: l => usable(l.dicState) ? withTons(l.dic) : null,
  plan: l => l.plan && !l.plan.noEstimate ? {area: l.plan.area, tch: l.plan.tch, tons: l.plan.tons} : null,
};
/** Los lotes que una fuente cuenta en un solo renglón con este: antes de dividirse eran uno. Diciembre ya los trae separados. */
export function unitedBy(l, key, lots) {
  if (key === 'dic') return []; const has = x => !!x && !!reference[key](x);
  return has(l) ? l.splitTo.filter(id => !has(lots.get(id))) : l.splitFrom && has(lots.get(l.splitFrom)) ? [l.splitFrom] : [];
}
/** Zona de un lote (sur, centro, norte, productores) o «intercambio», que no pertenece a ninguna. Quién lo cosecha no cambia su zona. */
export function scopeOf(l) {
  if (l.plan && /intercambio/.test(norm(l.plan.category))) return 'intercambio';
  if (!l.plan && !l.app && l.montelimar && !l.montelimar.settled) return 'montelimar';   // ya liquidado, es un lote de su zona sin estimado
  const z = norm(l.zone).replace(/^\d+\s*-\s*/, ''); return z || 'otros';
}
/** Ámbitos de gestión: los mismos en Maestro y Cosecha. La caña de intercambio queda fuera de los tres y se muestra aparte. */
export const AMBITOS = {productores: {name: 'Productores', hint: 'Zona 5', zones: ['productores']}, casur: {name: 'CASUR', hint: 'Zonas 1, 2 y 3', zones: ['sur', 'centro', 'norte']}, todo: {name: 'Todo CASUR', hint: 'Zonas 1, 2, 3 y 5', zones: ['sur', 'centro', 'norte', 'productores']}};
export const inAmbito = (l, key) => AMBITOS[key].zones.includes(scopeOf(l));
/** Tiene estimado oficial y el plan de cosecha no lo programa. Solo se puede decir cuando hay un plan incorporado o cargado. */
export const outOfPlan = (l, program) => !!l.app && !l.plan && !!program?.parts.plan && !program.parts.plan.source.derived;
/** Nadie lo programa: ni el plan de cosecha ni Montelimar. */
export const offPlan = (l, program) => outOfPlan(l, program) && !l.montelimar;
/** Totales de una referencia sobre una lista de lotes: el TCH es toneladas entre área, nunca un promedio de TCH. */
export function sumReference(list, key) {
  const ok = list.map(l => [l, reference[key](l)]).filter(x => x[1]), area = sum(ok, x => x[1].area), tons = sum(ok, x => x[1].tons);
  return {lots: ok.length, area, tons: ok.length ? tons : null, tch: ok.length === 1 ? ok[0][1].tch : area > 0 ? tons / area : null, conflict: key === 'plan' ? ok.filter(x => x[0].plan.conflict).length : 0};
}
/** Suma de estimaciones vigentes; TCH ponderado por área y cobertura por mes. */
export function sumCurrent(list) {
  const ok = list.filter(l => l.current && isNum(l.current.tons)), area = sum(ok, l => l.current.area), tons = sum(ok, l => l.current.tons);
  return {lots: list.length, covered: ok.length, december: ok.filter(l => l.current.isDecember).length, area, tons: ok.length ? tons : null, tch: area > 0 ? tons / area : null};
}
/** Lote de un ingreso de báscula (hacienda y lote por separado). Sin coincidencia exacta no se adivina. */
export function resolveLot(program, farm, lot) {
  const f = canonicalFarm(farm), s = canonicalLot(lot), id = identityKey(f, s), raw = id;
  const alias = decided(program.decisions, 'alias', raw);
  if (alias) return alias.value === '@externo' ? {id: raw, raw, known: false, external: true} : {id: alias.value, raw, known: program.lots.has(alias.value), alias: true};
  if (program.lots.has(id)) return {id, raw, known: true};
  const byCode = '?|' + f + s;
  return program.lots.has(byCode) ? {id: byCode, raw, known: true} : {id: raw, raw, known: false};
}
