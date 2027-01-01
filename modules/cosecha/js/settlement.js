/* Liquidación Montelimar: el resultado de los lotes de CASUR que cosecha y muele Montelimar. Motor puro.
   Esa caña no pasa por la báscula de CASUR: no se inventan boletos ni ingresos. Cada archivo se guarda entero como un registro de la clase «sources», con sus
   renglones en `liquidacion` y sin partes de programa: las versiones anteriores lo aceptan, lo sincronizan y no lo usan. Una liquidación posterior del mismo
   lote reemplaza a la anterior, que queda en el historial; deshacer la carga la devuelve. */
import {canonicalLot} from '../../../core/shared-data/maestro-central.js';
import {cleanCode, resolveLot, isUndone, scopeOf, AMBITOS} from '../../../core/harvest/program.js';
import {daysBetween, zafraOf} from '../../../core/harvest/format.js';

export const ORIGIN = 'Liquidación Montelimar';
/** Equivalencias confirmadas: Montelimar no usa letras en sus códigos. */
export const EQUIV = {758150: '75815A', 758230: '75823A', 758330: '75833A'};
/** Lo que se compara entre dos liquidaciones de un lote. */
export const FIELDS = {area: 'Área', tons: 'Toneladas', tch: 'TCH', day: 'Fecha de corte', age: 'Edad', method: 'Corte', condition: 'Condición', katm: 'KATM', core: 'CORE', week: 'Semana', variety: 'Variedad'};
const isNum = v => typeof v === 'number' && Number.isFinite(v), low = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const changes = (a, b) => Object.keys(FIELDS).filter(k => (a[k] ?? null) !== (b[k] ?? null)).map(k => ({field: k, label: FIELDS[k], from: a[k] ?? null, to: b[k] ?? null}));
/** El lote de CASUR de un código de Montelimar: finca (3 cifras) y lote (3 cifras). Uno que no se reconoce no se adivina: espera que se indique (decisión «alias»). */
export function lotIdOf(program, row) {
  const cod = cleanCode(row.cod), known = EQUIV[cod] || (program.byCode.has(cod) && cod), farm = String(row.cf || '').replace(/\D/g, '') || cod.slice(0, 3), rest = cod.startsWith(farm) ? cod.slice(farm.length) : cod;
  if (known) { const id = program.byCode.get(known); return {id: id || null, raw: farm + '|' + canonicalLot(rest), known: program.lots.has(id), equiv: !!EQUIV[cod]}; }
  const n = Number(rest), r = resolveLot(program, farm, /^\d{3}$/.test(rest) && n < 100 ? String(n).padStart(2, '0') : rest); return {id: r.known && !r.external ? r.id : null, raw: r.raw, known: r.known && !r.external, equiv: !!r.alias};
}
/** Solo los lotes propios de las zonas 1, 2 y 3: la caña de intercambio entrante y la de Productores no se liquidan acá. */
export const eligible = l => scopeOf(l) !== 'intercambio' && (AMBITOS.casur.zones.includes(scopeOf(l)) || scopeOf(l) === 'montelimar');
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
const code = v => low(v).replace(/[^a-z0-9]/g, '');
const pick = (v, list) => { const t = low(v), k = list.filter(([re]) => re.test(t)).map(x => x[1]); return k.length > 1 ? 'mixta' : k[0] || null; };
export const kindOf = s => ({condition: pick(s.condition, [[/verde|crud/, 'verde'], [/quem/, 'quemada']]), method: pick(s.method, [[/mecan/, 'mecanizada'], [/manual/, 'manual']])});
/** El lote con su resultado liquidado: finalizado, con el área y las toneladas de Montelimar. Si además tiene boletos en CASUR no se suman las dos cosas: se pide revisar. */
export function settle(r, s) {
  if (r.tickets.length || r.omitted) return {...r, clashSettled: s, state: r.manual ? r.state : 'revisar', notes: ['Tiene ingresos en la báscula de CASUR y una liquidación de Montelimar: cuentan solo los ingresos hasta revisarlo.']};
  const day = r.lot.montelimar?.day || null, d = day ? daysBetween(day, s.day) : null, base = r.lot.current?.tons ?? null;
  return {...r, settled: s, tons: s.tons, harvested: s.area, working: s.area, area: {value: s.area, data: {final: true}}, tch: {value: s.tons / s.area, confirmed: true}, tchWhy: 'Confirmado', state: 'final', mixed: null, joint: null, cuts: null, late: [], recheck: false, notes: [],
    manual: {type: 'estado', value: 'final', at: s.at, device: s.device, settled: true, data: {date: s.day, ...kindOf(s)}}, closedOn: s.day, first: s.day, last: s.day, lastSeen: null, suggestion: {state: 'final', days: null, reason: ORIGIN + '.'},
    timing: d === null ? null : {days: d, kind: d < 0 ? 'Adelantado' : d > 0 ? 'Atrasado' : 'En fecha'}, diff: base === null ? null : s.tons - base, share: base > 0 ? s.tons / base : null};
}

/** Revisión previa de un archivo. No guarda nada. @param current liquidaciones vigentes · @param rowOf lote → su fila de Cosecha · @param alias equivalencias indicadas recién en la pantalla */
export function reviewSettlement(rows, {program, current = new Map(), rowOf = () => null, zafra, alias = {}}) {
  const out = {total: rows.length, nuevos: [], iguales: [], cambios: [], sinLote: [], fuera: [], avisos: []}, by = new Map(), bad = (row, why) => out.fuera.push({row, why});
  for (const row of rows) {
    const why = row.status && !/terminad|finaliz|cerrad/.test(low(row.status)) ? `Estado «${row.status}»: todavía no terminado` : !(row.area > 0) ? 'Sin área cosechada' : !isNum(row.tons) || row.tons < 0 ? 'Sin toneladas' : !row.day ? 'Sin fecha de corte' : zafraOf(row.day) !== zafra ? `Fuera de la zafra ${zafra}` : ''; if (why) { bad(row, why); continue; }
    const x = lotIdOf(program, row), id = x.known ? x.id : alias[x.raw] || null, l = id && program.lots.get(id); if (!l) { out.sinLote.push({row, raw: x.raw}); continue; }
    if (!eligible(l)) { bad(row, scopeOf(l) === 'intercambio' ? 'Es caña de intercambio que recibe CASUR' : 'No es un lote de las zonas 1, 2 y 3'); continue; }
    if (!by.has(id)) by.set(id, []); by.get(id).push({row, id, lot: l, equiv: x.equiv || !x.known});
  }
  const keep = []; for (const [id, list] of by) {
    if (list.some(x => changes(list[0].row, x.row).length)) { list.forEach(x => bad(x.row, `${x.lot.code}: aparece ${list.length} veces con datos distintos`)); continue; }
    const x = list[0], old = current.get(id), r = rowOf(id), l = x.lot; keep.push(x.row);
    if (!old) out.nuevos.push(x); else { const diff = changes(old, x.row); if (diff.length) out.cambios.push({...x, old, diff}); else out.iguales.push(x); }
    if (x.equiv) out.avisos.push({...x, kind: 'codigo'}); if (l.app?.area > 0 && Math.abs(l.app.area - x.row.area) > 0.005) out.avisos.push({...x, kind: 'area'});
    if (code(x.row.variety) && code(l.variety) && code(x.row.variety) !== code(l.variety)) out.avisos.push({...x, kind: 'variedad'});
    if (isNum(x.row.tch) && Math.abs(x.row.tch - x.row.tons / x.row.area) > 0.02) out.avisos.push({...x, kind: 'tch'}); if (r?.tickets.length) out.avisos.push({...x, kind: 'bascula'});
    if (program.parts.montelimar && !l.montelimar) out.avisos.push({...x, kind: 'programa'});
  }
  out.rows = keep; out.known = keep.length; return out;
}
/** El registro de una carga: todos los renglones aceptados, tal como vinieron. */
export const makeSettlement = ({id, zafra, fileName, sha256, loadedAt, device, rows}) => ({id, zafra, fileName, sha256, loadedAt, device, start: null, parts: {}, liquidacion: rows});
