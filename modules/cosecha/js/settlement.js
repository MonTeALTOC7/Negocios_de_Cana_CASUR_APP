/* Liquidación Montelimar: el resultado de los lotes de CASUR que cosecha y muele Montelimar. Motor puro.
   Esa caña no pasa por la báscula de CASUR: no se inventan boletos ni ingresos. Cada archivo se guarda entero como un registro de la clase «sources», con sus
   renglones en `liquidacion` y sin partes de programa: las versiones anteriores lo aceptan, lo sincronizan y no lo usan. Una liquidación posterior del mismo
   lote reemplaza a la anterior, que queda en el historial; deshacer la carga la devuelve. */
import {canonicalFarm, canonicalLot} from '../../../core/shared-data/maestro-central.js';
import {cleanCode, resolveLot, isUndone, scopeOf, AMBITOS} from '../../../core/harvest/program.js';
import {valid} from '../../../core/harvest/valid.js';
import {daysBetween, zafraOf} from '../../../core/harvest/format.js';

export const ORIGIN = 'Liquidación Montelimar';
/** Equivalencias confirmadas: Montelimar no usa letras en sus códigos. */
export const EQUIV = {758150: '75815A', 758230: '75823A', 758330: '75833A'};
/** Lo que se compara entre dos liquidaciones de un lote. */
export const FIELDS = {area: 'Área', tons: 'Toneladas', tch: 'TCH', day: 'Fecha de corte', age: 'Edad', method: 'Corte', condition: 'Condición', katm: 'KATM', core: 'CORE', week: 'Semana', variety: 'Variedad'};
const isNum = v => typeof v === 'number' && Number.isFinite(v), low = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Las columnas que la app no conoce también cuentan: un archivo que las agrega trae algo nuevo. */
const more = x => x.mas && Object.keys(x.mas).length ? Object.entries(x.mas).sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, v]) => `${k}: ${v}`).join(' · ') : null;
export const changes = (a, b) => [...Object.keys(FIELDS).filter(k => (a[k] ?? null) !== (b[k] ?? null)).map(k => ({field: k, label: FIELDS[k], from: a[k] ?? null, to: b[k] ?? null})), ...(more(a) !== more(b) ? [{field: 'mas', label: 'Otros datos', from: more(a), to: more(b)}] : [])];
/** El lote de CASUR de un código de Montelimar: finca (3 cifras) y lote (3 cifras), y la finca tiene que ser la de la columna CF. Si no concuerdan, o el código no
    se reconoce, no se adivina: espera que se indique el lote (decisión «alias»). Excel quita los ceros de un código guardado como número: se reponen. */
export function lotIdOf(program, row) {
  const cod = cleanCode(row.cod), cf = row.cf ? canonicalFarm(row.cf) : null, pure = /^\d{4,6}$/.test(cod), six = pure ? cod.padStart(6, '0') : '', own = pure && (cf ? canonicalFarm(six.slice(0, 3)) === cf : cod.length === 6), direct = program.byCode.get(EQUIV[cod] || cod), l = program.lots.get(direct);
  const farm = own ? canonicalFarm(six.slice(0, 3)) : cf || cod.slice(0, 3), rest = own ? six.slice(3) : cod.startsWith(farm) ? cod.slice(farm.length) : cod, raw = farm + '|' + canonicalLot(rest);
  if (EQUIV[cod] && l && (!cf || l.farm === cf)) return {id: direct, raw, known: true, equiv: true};
  // Sin la columna CF, un código corto puede leerse de dos maneras: si dan lotes distintos, no se elige.
  if (!cf && pure && !own) { const r = resolveLot(program, canonicalFarm(six.slice(0, 3)), Number(six.slice(3)) < 100 ? six.slice(4) : six.slice(3)); if (r.known && !r.external && !r.alias && r.id !== direct) return l ? {id: null, raw, known: false, equiv: false, vague: true} : {id: r.id, raw: r.raw, known: true, equiv: false}; }
  if (own) { const r = resolveLot(program, farm, Number(rest) < 100 ? rest.slice(1) : rest); if (r.known && !r.external) return {id: r.id, raw: r.raw, known: true, equiv: !!r.alias}; }
  if (!EQUIV[cod] && l && (!cf || l.farm === cf)) return {id: direct, raw, known: true, equiv: false};   // ya viene con el código de CASUR
  const r = resolveLot(program, farm, rest); return r.known && !r.external && r.alias ? {id: r.id, raw: r.raw, known: true, equiv: true} : {id: null, raw: own && Number(rest) < 100 ? farm + '|' + rest.slice(1) : r.raw, known: false, equiv: false};
}
/** Solo los lotes propios de las zonas 1, 2 y 3: la caña de intercambio entrante y la de Productores no se liquidan acá. */
export const eligible = l => AMBITOS.casur.zones.includes(scopeOf(l.montelimar ? {...l, montelimar: null} : l));
export const settlements = (sources, map, zafra) => sources.filter(s => s.liquidacion?.length && (!zafra || s.zafra === zafra) && !isUndone(map, s.id)).sort((a, b) => a.loadedAt < b.loadedAt ? -1 : a.loadedAt > b.loadedAt ? 1 : a.id < b.id ? -1 : 1);
/** La liquidación vigente de cada lote, con las anteriores en `history`. Un archivo que repite lo mismo no cambia nada. */
export function settledOf(sources, program, zafra) {
  const out = new Map();
  for (const s of settlements(sources, program.decisions, zafra)) for (const row of s.liquidacion) {
    const {id, known} = lotIdOf(program, row); if (!known || !eligible(program.lots.get(id))) continue; const old = out.get(id); if (old && !changes(old, row).length) continue;
    out.set(id, {...row, source: s.id, file: s.fileName, at: s.loadedAt, device: s.device || null, history: old ? [...old.history, old] : []});
  }
  return out;
}
const landOf = l => l.app?.area ?? l.maestroArea ?? null, code = v => low(v).replace(/[^a-z0-9]/g, '');
const pick = (v, list) => { const t = low(v), k = list.filter(([re]) => re.test(t)).map(x => x[1]); return k.length > 1 ? 'mixta' : k[0] || null; };
export const kindOf = s => ({condition: pick(s.condition, [[/verde|crud/, 'verde'], [/quem/, 'quemada']]), method: pick(s.method, [[/mecan/, 'mecanizada'], [/manual/, 'manual']])});
/** Renglones de cargas vigentes cuyo código ya no lleva a un lote: se quitó la equivalencia que alguien había indicado. */
export function orphansOf(sources, program, zafra) { const out = new Map(); for (const s of settlements(sources, program.decisions, zafra)) for (const row of s.liquidacion) { const x = lotIdOf(program, row); if (x.known && eligible(program.lots.get(x.id))) out.delete(row.cod); else out.set(row.cod, {row, raw: x.raw, file: s.fileName}); } return [...out.values()]; }
/** El lote con su resultado liquidado: finalizado, con el área y las toneladas de Montelimar. Si además tiene boletos en CASUR no se suman las dos cosas: se pide revisar. */
export function settle(r, s) {
  // Un cierre hecho después de las dos cosas es de quien ya lo revisó y vale; uno anterior no vio la liquidación.
  const own = r.manual && r.manual.at > s.at; if (r.tickets.length || r.omitted) return {...r, clashSettled: s, ...(own ? {} : {state: 'revisar', manual: null, closedOn: null, late: [], recheck: false, tch: r.tch && {...r.tch, confirmed: false}}), notes: ['Tiene ingresos en la báscula de CASUR y una liquidación de Montelimar: cuentan solo los ingresos hasta revisarlo.']};
  const day = r.lot.montelimar?.day || null, d = day ? daysBetween(day, s.day) : null, base = r.lot.current?.tons ?? null;
  return {...r, settled: s, tons: s.tons, harvested: s.area, working: s.area, area: {value: s.area, data: {final: true}}, tch: {value: s.tons / s.area, confirmed: true}, tchWhy: 'Confirmado', state: 'final', mixed: null, joint: null, cuts: null, late: [], recheck: false, notes: [],
    manual: {type: 'estado', value: 'final', at: s.at, device: s.device, settled: true, data: {date: s.day, ...kindOf(s)}}, closedOn: s.day, first: s.day, last: s.day, lastSeen: null, suggestion: {state: 'final', days: null, reason: ORIGIN + '.'},
    timing: d === null ? null : {days: d, kind: d < 0 ? 'Adelantado' : d > 0 ? 'Atrasado' : 'En fecha'}, diff: base === null ? null : s.tons - base, share: base > 0 ? s.tons / base : null};
}

/** ¿El archivo lo da por terminado? «No terminado» o «Terminado parcial», no. */
const ended = v => /\b(terminad|finalizad|cerrad|liquidad)[oa]s?\b/.test(low(v)) && !/\b(no|sin|por|aun|parcial\w*|pendientes?|proceso)\b/.test(low(v));
/** Revisión previa de un archivo. No guarda nada. @param current liquidaciones vigentes · @param rowOf lote → su fila de Cosecha · @param alias equivalencias indicadas recién en la pantalla */
export function reviewSettlement(rows, {program, current = new Map(), rowOf = () => null, zafra, alias = {}, unmatched = new Map()}) {
  const out = {total: rows.length, nuevos: [], iguales: [], cambios: [], sinLote: [], fuera: [], avisos: [], alias: []}, by = new Map(), bad = (row, why) => out.fuera.push({row, why});
  for (const row of rows) {
    const why = !/^\d{4,}[A-Z]*$/.test(cleanCode(row.cod)) ? row.cod ? 'Código no reconocido' : 'Sin código' : row.status !== null && row.status !== undefined && !ended(row.status) ? row.status ? `Estado «${row.status}»: todavía no terminado` : 'Sin estado: no dice si está terminado' : !(row.area > 0) ? 'Sin área cosechada' : !isNum(row.tons) || row.tons < 0 ? 'Sin toneladas' : !row.day ? 'Sin fecha de corte' : zafraOf(row.day) !== zafra ? `Fuera de la zafra ${zafra}` : ''; if (why) { bad(row, why); continue; }
    const x = lotIdOf(program, row), id = x.known ? x.id : alias[x.raw] || null, l = id && program.lots.get(id); if (!l && (x.vague || program.lots.has(x.raw))) { bad(row, 'Código ambiguo: falta la columna CF'); continue; } if (!l) { out.sinLote.push({row, raw: x.raw}); continue; } if (!x.known) out.alias.push({row, raw: x.raw, id});
    if (!eligible(l)) { bad(row, scopeOf(l) === 'intercambio' ? 'Es caña de intercambio que recibe CASUR' : 'No es un lote de las zonas 1, 2 y 3'); continue; }
    const land = landOf(l); if (land > 0 && row.area > land * 3 + 1) { bad(row, `Área de ${row.area} ha en un lote de ${land} ha`); continue; } const {line, ...plain} = row; if (!valid('sources', makeSettlement({id: 'x', zafra, fileName: '', sha256: '', loadedAt: '2026-01-01T00:00:00.000Z', device: null, rows: [plain]}))) { bad(row, 'Datos fuera de lo posible'); continue; }   // lo que otro equipo no podría leer no se guarda
    if (!by.has(id)) by.set(id, []); by.get(id).push({row, id, lot: l, raw: x.raw, land, equiv: x.equiv || !x.known});
  }
  const keep = []; for (const [id, list] of by) {
    const bare = q => ({...q.row, mas: null}); if (list.some(x => changes(bare(list[0]), bare(x)).length)) { list.forEach(x => bad(x.row, `${x.lot.code}: aparece ${list.length} veces con datos distintos`)); continue; }
    const x = list[0], old = current.get(id), r = rowOf(id), l = x.lot; keep.push(x.row);
    if (!old) out.nuevos.push(x); else { const diff = changes(old, x.row); if (diff.length) out.cambios.push({...x, old, diff}); else out.iguales.push(x); }
    if (x.equiv) out.avisos.push({...x, kind: 'codigo'}); if (x.land > 0 && Math.abs(x.land - x.row.area) > 0.005) out.avisos.push({...x, kind: 'area'});
    if (code(x.row.variety) && code(l.variety) && code(x.row.variety) !== code(l.variety)) out.avisos.push({...x, kind: 'variedad'});
    if (isNum(x.row.tch) && Math.abs(x.row.tch - x.row.tons / x.row.area) > 0.02) out.avisos.push({...x, kind: 'tch'}); if (r?.tickets.length || (alias[x.raw] && unmatched.has(x.raw))) out.avisos.push({...x, kind: 'bascula'});
    if (program.parts.montelimar && !l.montelimar) out.avisos.push({...x, kind: 'programa'});
  }
  out.rows = keep; out.known = keep.length; return out;
}
/** El registro de una carga: todos los renglones aceptados, tal como vinieron. */
export const makeSettlement = ({id, zafra, fileName, sha256, loadedAt, device, rows}) => ({id, zafra, fileName, sha256, loadedAt, device, start: null, parts: {}, liquidacion: rows});
