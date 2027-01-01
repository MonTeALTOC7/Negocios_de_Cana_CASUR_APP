/* Tramos de cosecha: las intervenciones de un mismo lote en la zafra (un incendio, un corte manual, el resto a máquina). Motor puro.
   Cada tramo es una decisión inmutable del tipo «tramo» con destino «lote#c-…», su área como valor y lo demás en `data`. Las versiones anteriores
   de la app aceptan ese registro y lo ignoran: siguen sincronizando y muestran el lote en cosecha. Corregir un tramo agrega otra decisión.
   Los boletos de un tramo se guardan por su guía: un ingreso posterior no cambia un resultado ya cerrado. */
import {packGuides, unpackGuides} from './tickets.js';

const MARK = '#c-', CHUNK = 380, sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0);
export const REASONS = {normal: 'Programación normal', incendio: 'Incendio', contingencia: 'Contingencia', otro: 'Otro motivo'};
export const CONDITIONS = {verde: 'Verde', quemada: 'Quemada', mixta: 'Verde y quemada'};
export const METHODS = {manual: 'Manual', mecanizada: 'Mecanizada', mixta: 'Manual y mecanizada'};
export const cutTarget = (lot, key) => lot + MARK + key;
/** La clave de un tramo sale de su primer boleto: si dos equipos cierran la misma parte sin verse, los dos registros son el mismo o quedan en conflicto, como
    cualquier otra decisión; nunca cuentan dos veces. @param used claves que ya tienen un tramo vigente */
export function cutKey(lot, guides, used = []) { const base = cutTarget(lot, 't' + guides.slice().sort()[0]); let id = base; for (let n = 2; used.includes(id); n++) id = `${base}-${n}`; return id; }
/** Lo que no se cosecha de un lote es una sola cifra. */
export const outKey = lot => cutTarget(lot, 'fuera');
export const isCut = d => d.type === 'tramo' && String(d.target).includes(MARK);

/* ---------- Registro ---------- */
/** Un texto largo no entra en un solo dato del registro: va en partes con el mismo prefijo. */
const split = (prefix, text) => { const out = {}; for (let i = 0; i * CHUNK < text.length; i++) out[prefix + i] = text.slice(i * CHUNK, (i + 1) * CHUNK); return out; };
const join = (data, prefix) => { let out = ''; for (let i = 0; typeof data?.[prefix + i] === 'string'; i++) out += data[prefix + i]; return out; };
/** Los datos de un tramo listos para guardar. @param geo anillo [[lon, lat]…] del sector, si se dibujó · @param since cuándo se cerró por primera vez, al corregirlo */
export function cutData({kind = 'corte', final = true, reason = 'normal', condition = null, method = null, guides = [], opened = null, closed = null, note = '', geo = null, from = null, since = null}) {
  return {c: 1, kind, final: !!final, ...(kind === 'corte' ? {reason, condition, method, opened, closed} : {}), ...(note ? {note: String(note).slice(0, 300)} : {}), ...(from ? {from} : {}), ...(since ? {since} : {}), ...split('b', packGuides(guides)), ...(geo ? split('g', geo.map(p => p.map(v => v.toFixed(6)).join(' ')).join(',')) : {})};
}
/** Los tramos vigentes de cada lote, en el orden en que se cortaron. */
export function cutsOf(map) {
  const out = new Map();
  for (const d of map.values()) {
    if (!isCut(d) || typeof d.value !== 'number' || !d.data) continue; const lot = d.target.split('#')[0], x = d.data, geo = join(x, 'g');
    if (!out.has(lot)) out.set(lot, []);
    out.get(lot).push({id: d.target, lot, area: d.value, kind: x.kind === 'exclusion' ? 'exclusion' : 'corte', final: x.final !== false, reason: REASONS[x.reason] ? x.reason : 'normal', condition: CONDITIONS[x.condition] ? x.condition : null, method: METHODS[x.method] ? x.method : null, opened: x.opened || null, closed: x.closed || null, note: x.note || '', from: x.from || null,
      guides: unpackGuides(join(x, 'b')), geo: geo ? geo.split(',').map(p => p.split(' ').map(Number)) : null, at: d.at, since: x.since || d.at, device: d.device || null});
  }
  for (const l of out.values()) l.sort((a, b) => (a.opened || a.closed || a.at) < (b.opened || b.closed || b.at) ? -1 : 1);
  return out;
}
/** Condición y modalidad según el tipo de corte de los boletos de SIAGRI («Manual Quemado», «Mecanico Crudo»…). Null si no lo dicen. */
export function cutKind(tickets) {
  const types = [...new Set(tickets.map(t => String(t.cutType || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()).filter(Boolean))], has = re => types.some(t => re.test(t)), one = (a, b, x, y) => a && b ? 'mixta' : a ? x : b ? y : null;
  return {condition: one(has(/crud|verde/), has(/quem/), 'verde', 'quemada'), method: one(has(/manual/), has(/mecan/), 'manual', 'mecanizada')};
}

/* ---------- Un lote con sus tramos ---------- */
/**
 * @param list tramos del lote · @param tickets todos sus boletos vigentes · @param area superficie del lote (la del estimado) · @param shown boletos que deja ver el filtro de entregas
 * Un boleto es de un solo tramo: del primero que lo tiene. `loose`: los que ningún tramo tiene. `dup`: un tramo cuyos boletos son todos de otro; es el mismo cierre
 * hecho dos veces, así que no aporta superficie ni resultado hasta que alguien lo resuelva.
 */
export function cutBook(list, tickets, area, shown = tickets) {
  const taken = new Map(), visible = new Set(shown.map(t => t.guide)), twice = [];
  for (const c of list) for (const g of c.guides) if (taken.has(g)) twice.push(g); else taken.set(g, c.id);
  const items = list.map((c, i) => { const mine = tickets.filter(t => taken.get(t.guide) === c.id), seen = mine.filter(t => visible.has(t.guide)); return {...c, tickets: seen, omitted: mine.length - seen.length, tons: seen.length ? sum(seen, t => t.tons) : null, first: mine[0]?.ts || null, last: mine.at(-1)?.ts || null, lost: c.guides.length - mine.length - c.guides.filter(g => taken.get(g) !== c.id).length}; });
  let n = 0; for (const c of items) { c.dup = c.kind === 'corte' && c.guides.length > 0 && c.guides.every(g => taken.get(g) !== c.id); if (c.kind === 'corte' && !c.dup) c.no = ++n; }
  const corte = items.filter(c => c.kind === 'corte' && !c.dup), flat = v => v < 0.005 ? 0 : v, closed = sum(corte, c => c.area), excluded = sum(items.filter(c => c.kind === 'exclusion'), c => c.area), loose = tickets.filter(t => !taken.has(t.guide));
  return {items, corte, closed, excluded, area, rest: area === null ? null : flat(area - closed - excluded), over: area === null ? 0 : flat(closed + excluded - area), loose, looseShown: loose.filter(t => visible.has(t.guide)), twice};
}
/** Reparte cada estimado del lote entre sus tramos y lo que queda: la suma es siempre el estimado completo. `all`: el último se lleva todo lo que falta. */
const REFS = ['app', 'optimistic', 'dic', 'plan', 'current'];
export function slicer(lot) {
  const left = Object.fromEntries(REFS.map(k => [k, lot[k]?.area ?? null]));
  return (area, all = false) => { const out = {...lot}; for (const k of REFS) { const e = lot[k]; if (!e || !(e.area > 0)) { if (!all) out[k] = null; continue; } const a = all || left[k] - area < 0.005 ? left[k] : area; left[k] -= a; out[k] = {...e, area: a, tons: typeof e.tons === 'number' ? e.tons * a / e.area : e.tons}; } return out; };
}
export const cutName = c => `Tramo ${c.no}`;
/** «Incendio · quemada · manual», para una línea. */
export const cutText = c => [c.reason === 'normal' ? '' : REASONS[c.reason], CONDITIONS[c.condition], METHODS[c.method]].filter(Boolean).join(' · ');
