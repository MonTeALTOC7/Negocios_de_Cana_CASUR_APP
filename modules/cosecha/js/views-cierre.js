/* Cierre de cosecha: toda el área, una parte (tramo) o el lote entero con su superficie definitiva; y la revisión de cierres ya registrados que pudieron ser
   parciales. Antes de guardar se ve la conciliación: área, toneladas, estimado de esa misma tierra y resultado. Nada se guarda hasta confirmar. */
import {esc, num, signed, date, arrivalText, plural} from '../../../core/harvest/format.js';
import {S, decision} from './state.js';
import {clusters, areaOf, haul} from './metrics.js';
import {REASONS, CONDITIONS, METHODS, cutKind, cutData, cutKey, outKey, cutText} from './cuts.js';

const none = v => v === null || v === undefined, T = v => none(v) ? '—' : num(v), sum = (l, f) => l.reduce((n, x) => n + (f(x) || 0), 0), near = (a, b) => Math.abs(a - b) < 0.005;
/** Cuánta tierra puede faltar sin preguntar: menos que esto es una diferencia de medición. */
const SMALL = 0.02;
/** Lotes que se cierran juntos: los elegidos y los que no se pueden separar de ellos. */
export function closing(ids) {
  const all = [...S.calc.rows.values()].filter(r => !r.settled), want = new Set(ids), units = clusters(all).filter(u => u.unit.some(r => want.has(r.id)));
  // Un lote ya finalizado se vuelve a cerrar solo cuando se pide él mismo («Corregir cierre»): en una selección o un bloque conserva su cierre.
  const one = ids.length === 1 && !S.calc.rows.get(ids[0])?.settled ? S.calc.rows.get(ids[0]) : null; return one?.manual?.value === 'final' ? [one] : units.flatMap(u => u.unit).filter(r => r.manual?.value !== 'final');
}
/** El lote necesita su área para cerrarse: trajo caña, o comparte la caña de su bloque o de su división. */
export const needsArea = r => { const had = id => { const x = S.calc.rows.get(id); return !!x && x.tons !== null; }; return r.tons !== null || (r.mixed ? r.mixed.lots.some(had) : !!r.joint?.pending && had(r.joint.with)); };
/** Lo que falta cerrar de un lote: sus boletos sin tramo y la tierra que queda. `split`: se puede cerrar por partes. Un cierre entero se corrige sobre todo el lote, también lo que se
    había dicho que no se cosecha. */
export function openPart(r) {
  const C = r.cuts?.corte.length ? r.cuts : null, plan = areaOf(r.lot), done = !C && r.manual?.value === 'final', tickets = C ? C.loose : r.tickets, split = !r.mixed && !r.joint?.pending && !r.united.length;
  return {plan, prev: C?.closed || 0, excluded: r.cuts?.excluded || 0, rest: C ? C.rest : plan === null ? null : done ? plan : Math.max(0, plan - (r.cuts?.excluded || 0)), tickets, tons: tickets.length ? sum(tickets, q => q.tons) : null, split, tch: r.lot.app?.tch ?? null, n: r.cuts?.corte.length || 0};
}
/** Con qué se armó una hoja: si llega otra cosa de otro equipo mientras está abierta, no se guarda lo que nadie vio. */
const signOf = r => JSON.stringify([r.manual?.id || '', r.area?.id || '', (r.cuts?.items || []).map(c => c.id + c.at), r.tickets.length, r.tons]), sign = r => ` data-sig="${esc(signOf(r))}"`, moved = (n, r) => n.dataset.sig !== signOf(r);
export const MOVED = 'Llegaron datos nuevos de este lote. Revisá el cierre otra vez.';
/** Lo que no se cosecha queda en una sola cifra; `ha` 0 la quita. */
function outside(r, ha, note = '') { const key = outKey(r.id), now = (r.cuts?.items || []).filter(c => c.kind === 'exclusion'), out = now.filter(c => c.id !== key).map(c => decision('tramo', c.id, null)), own = now.find(c => c.id === key); return ha > 0.005 ? own && near(own.area, ha) && !out.length ? [] : [...out, decision('tramo', key, ha, cutData({kind: 'exclusion', note: note || own?.note || ''}))] : [...out, ...(own ? [decision('tramo', key, null)] : [])]; }
const keysOf = r => (r.cuts?.items || []).map(c => c.id), dayOf = l => l.at(-1)?.ts.slice(0, 10) || null;
/** Los boletos sueltos pasan al último tramo: así se acepta lo que entró después de terminar, cuando ya no queda tierra por cerrar. */
export function absorb(r) { const c = r.cuts?.corte.at(-1), l = r.cuts?.loose || []; return c && l.length ? [decision('tramo', c.id, c.area, cutData({...c, guides: [...c.guides, ...l.map(q => q.guide)]}))] : []; }
const options = (list, value, blank = '') => (blank ? `<option value="">${blank}</option>` : '') + Object.entries(list).map(([k, x]) => `<option value="${k}"${k === value ? ' selected' : ''}>${x}</option>`).join('');
/** Motivo, condición y modalidad: vienen de los boletos de SIAGRI y se pueden corregir. `open`: a la vista. */
export function why(id, tickets, o = {}, open = false) {
  const k = cutKind(tickets), v = {reason: 'normal', ...k, ...Object.fromEntries(Object.entries(o).filter(([, x]) => x))}, n = s => `name="${s}|${esc(id)}"`;
  return `<details class="co-det co-why"${open ? ' open' : ''}><summary>Motivo y corte</summary><div class="co-why__g"><label class="co-field">Motivo<select ${n('reason')}>${options(REASONS, v.reason)}</select></label><label class="co-field">Condición<select ${n('condition')}>${options(CONDITIONS, v.condition, 'Sin dato')}</select></label><label class="co-field">Corte<select ${n('method')}>${options(METHODS, v.method, 'Sin dato')}</select></label><label class="co-field co-why__n">Observación<input ${n('note')} maxlength="280" value="${esc(o.note || '')}" placeholder="Opcional"></label></div></details>`;
}
const summaryOf = (r, x) => { const h = haul(x.tickets); return {plan: x.plan, prev: x.prev, rest: x.rest, tons: x.split ? x.tons : null, tch: x.split ? x.tch : null, tickets: x.tickets.length, loads: h.n, split: x.split && x.tickets.length > 0}; };
export function finalizeSheet(ids) {
  const rows = closing(ids); if (!rows.length) return null;
  const last = rows.map(r => r.last).filter(Boolean).sort().at(-1)?.slice(0, 10) || S.calc.cut?.date || '', first0 = rows.map(r => r.first).filter(Boolean).sort()[0]?.slice(0, 10) || '';
  // «Corregir cierre» trae la fecha ya guardada y la deja conservar, aunque quede fuera de los límites de hoy.
  const kept = rows.length === 1 && rows[0].manual?.value === 'final' ? rows[0].closedOn || '' : '', value = kept || last;
  const item = r => { const l = r.lot, x = openPart(r), plan = x.rest; if (x.n && (!x.tickets.length || !(x.rest > 0.005))) return `<fieldset class="co-fin" data-fin="${esc(r.id)}" data-need="" data-plan="" data-x="${esc(JSON.stringify(summaryOf(r, {...x, split: false})))}"${sign(r)}><legend><b>${esc(l.name || '')} · Lote ${esc(l.lot || l.code)}</b><span>${plural(x.n, 'tramo cerrado', 'tramos cerrados')}</span></legend><p class="co-small">${x.tickets.length ? `No queda superficie por cerrar: ${plural(x.tickets.length, 'boleto')} (${T(x.tons)} Ton) ${x.tickets.length === 1 ? 'se suma' : 'se suman'} al último tramo.` : 'No quedan boletos sin cerrar.'}${x.rest > 0.005 && r.manual?.value !== 'final' ? ` Las ${T(x.rest)} ha que faltan se registran como no cosechadas.` : ''}</p><input type="hidden" class="co-fin__ha"><div class="co-fin__kind" hidden></div><output></output></fieldset>`;
    const // «toda el área» es la que queda por cerrar, sobre la del estimado oficial
     has = r.cuts?.corte.length ? r.working : r.harvested, full = !has || (plan !== null && near(has, plan)), done = r.manual?.value === 'final',
     mates = (r.united || []).map(id => rows.find(x => x.id === id)).filter(Boolean), part = rows.find(x => (x.united || []).includes(r.id)), shared = mates.length > 0 || !!part, id = esc(r.id);   // un estimado repartido en dos lotes: cada uno escribe su área
    const fullOn = full && plan !== null && !shared, was = done && !x.n ? x.excluded > 0.005 ? 'excluida' : 'corregida' : '', rest = x.n || x.excluded ? 'Lo que queda' : 'Toda el área', kind = (v, title, small, on) => `<label class="co-check"><input type="radio" name="k|${id}" value="${v}"${on ? ' checked' : ''}><span>${title}<small>${small}</small></span></label>`;
    return `<fieldset class="co-fin" data-fin="${id}" data-need="${needsArea(r) && x.split ? 1 : ''}" data-plan="${plan ?? ''}" data-x="${esc(JSON.stringify(summaryOf(r, x)))}"${sign(r)}><legend><b>${esc(l.name || '')} · Lote ${esc(l.lot || l.code)}</b><span>${r.mixed ? 'Cargas mezcladas' : r.joint?.pending ? 'Resultado conjunto' : shared ? `Un solo estimado con el lote ${esc((mates[0] || part).lot.lot || '')}` : x.tons === null ? 'Sin entregas' : `${T(x.tons)} Ton`}</span></legend>
    <div class="co-fin__opt"><label class="co-check"><input type="radio" name="m|${id}" value="full"${fullOn ? ' checked' : ''}${plan === null ? ' disabled' : ''}><span>${rest}${plan === null ? '' : ` · ${T(plan)} ha`}</span></label><label class="co-check"><input type="radio" name="m|${id}" value="other"${fullOn ? '' : ' checked'}><span>Otra área</span></label><input class="co-fin__ha" name="ha|${id}" type="number" inputmode="decimal" step="any" min="0.01" max="2000" value="${full ? '' : has ?? ''}" placeholder="ha" aria-label="Área cosechada en hectáreas"></div>
    <div class="co-fin__kind" role="radiogroup" aria-label="Qué pasa con el resto" hidden>${x.split && x.tickets.length ? kind('parte', 'Se cosechó una parte', 'el resto sigue por cosechar', false) : ''}${kind('corregida', 'El lote terminó', 'esta es su superficie definitiva', was === 'corregida')}${kind('excluida', 'El resto no se cosecha', 'queda registrado como no cosechable', was === 'excluida')}</div><output></output>${x.split && x.tickets.length ? why(r.id, x.tickets, {...(r.area?.data || {}), ...(r.manual?.data || {})}) : ''}</fieldset>`; };
  const want = new Set(ids), added = rows.filter(r => !want.has(r.id)), kept0 = ids.map(i => S.calc.rows.get(i)).filter(r => r?.manual?.value === 'final' && !rows.includes(r)), idle = rows.filter(r => !needsArea(r)), code = l => l.map(r => esc(r.lot.lot || r.lot.code)).join(', ');
  const heads = [added.length ? `Se ${added.length === 1 ? 'agrega el lote' : 'agregan los lotes'} ${code(added)}: ${added.length === 1 ? 'comparte' : 'comparten'} la caña con lo elegido y se ${added.length === 1 ? 'cierra' : 'cierran'} en conjunto.` : '', kept0.length ? `${kept0.length === 1 ? 'El lote' : 'Los lotes'} ${code(kept0)} ya ${kept0.length === 1 ? 'está finalizado y no cambia' : 'están finalizados y no cambian'}.` : ''].filter(Boolean), ask = rows.length > 1 && idle.length > 0;
  return {title: rows.length === 1 ? 'Finalizar cosecha' : `Finalizar ${rows.length} lotes`, html: `<form data-form="finalizar" class="co-list">${heads.map(x => `<p class="co-small">${x}</p>`).join('')}${rows.map(item).join('')}${ask ? `<label class="co-check"><input type="checkbox" name="idle" required><span>Confirmo cerrar sin entregas ${idle.length === 1 ? 'el lote' : 'los lotes'} ${code(idle)}</span></label>` : ''}
  <input type="hidden" name="date" value="${esc(value)}"><p class="co-small co-muted">${first0 ? `Ingresos de caña: ${arrivalText(rows.map(r => r.first).filter(Boolean).sort()[0])} al ${arrivalText(rows.map(r => r.last).filter(Boolean).sort().at(-1))}.` : 'Sin ingresos de báscula.'}</p><p class="co-small co-fin__err" data-err role="alert"></p>
  <div class="co-row"><button class="co-btn co-btn--main" data-confirm>${rows.length === 1 ? 'Finalizar cosecha' : `Finalizar ${rows.length} lotes`}</button><button type="button" class="co-btn" data-close>Cancelar</button></div></form>`};
}
const pick = (box, name) => box.querySelector(`input[name^="${name}|"]:checked`)?.value || '';
/** Lo que resultaría con lo elegido: se actualiza mientras se escribe, sin guardar nada. */
export function finalizePreview(box) {
  const x = JSON.parse(box.dataset.x), mode = pick(box, 'm'), inp = box.querySelector('.co-fin__ha'), kinds = box.querySelector('.co-fin__kind'), out = box.querySelector('output'), ha = mode === 'full' ? Number(box.dataset.plan) : Number(String(inp.value).replace(',', '.'));
  inp.hidden = inp.disabled = mode !== 'other';   // oculto no se valida ni bloquea el envío
  const short = mode === 'other' && ha > 0 && x.rest !== null && x.rest - ha > 0.005; kinds.hidden = !short || !box.dataset.need; const kind = kinds.hidden ? '' : pick(box, 'k'), part = kind === 'parte'; if (part) box.querySelector('.co-why')?.setAttribute('open', '');
  const go = box.closest('form')?.querySelector('[data-confirm]'); if (go && box.parentElement.querySelectorAll('[data-fin]').length === 1) go.textContent = part ? 'Cerrar tramo' : 'Finalizar cosecha';
  if (!(ha > 0) || x.tons === null) { out.innerHTML = x.tons === null ? '' : '<p class="co-small">Escribí el área cosechada.</p>'; return; }
  const tch = x.tons / ha, est = x.tch === null ? null : x.tch * ha, dT = est === null ? null : x.tons - est, dTch = x.tch === null ? null : tch - x.tch, tone = v => none(v) || Math.abs(v) < .005 ? 'same' : v > 0 ? 'up' : 'down', left = x.rest === null ? null : x.rest - ha, cell = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, dif = (v, u) => none(v) ? '—' : `<i class="co-v co-v--arrow" data-v="${tone(v)}">${signed(v)}</i>${u}`;
  out.innerHTML = `<dl class="co-fin__sum">${cell('Área del lote', `${T(x.plan)} ha`)}${x.prev ? cell('Ya cosechada', `${T(x.prev)} ha`) : ''}${cell('Se cierra', `<b>${T(ha)} ha</b>`)}${left !== null && left > 0.005 ? cell(part ? 'Sigue pendiente' : kind === 'excluida' ? 'No se cosecha' : 'Resto', `${T(left)} ha`) : ''}${cell('Toneladas', `${T(x.tons)}`)}${cell('Boletos · ingresos', `${num(x.tickets, 0)} · ${num(x.loads, 0)}`)}${est === null ? '' : cell('Estimado de esa área', `${T(est)} Ton`)}${cell('TCH', `<b>${T(tch)}</b>${x.tch === null ? '' : ` contra ${T(x.tch)}`}`)}${est === null ? '' : cell('Diferencia', `${dif(dTch, ' TCH')} · ${dif(dT, ' Ton')}`)}</dl>${left !== null && left < -0.005 ? `<p class="co-small co-fin__warn">Son ${T(-left)} ha más que las que quedan. Sirve solo si la medición corrige el área del lote.</p>` : ''}`;
}
/** Lee la hoja de cierre y dice qué decisiones se guardan, o qué falta. @returns {error, focus} o {records, parts, done} */
export function readClosing(form) {
  const v = Object.fromEntries(new FormData(form)), out = [], say = {parts: 0, done: 0}, at = v.date || null;
  for (const box of form.querySelectorAll('[data-fin]')) {
    const id = box.dataset.fin, r = S.calc.rows.get(id); if (!r) continue; if (moved(box, r)) return {error: MOVED, moved: true}; const x = openPart(r), old = r.manual?.value === 'final' ? r.manual.data || {} : {}, close = (extra = {}) => decision('estado', id, 'final', {...extra, last: r.lastSeen || null, cut: r.cut?.date || null, date: at});
    // Un lote por tramos sin boletos sueltos, o sin tierra para ellos: se termina con lo que ya está cerrado.
    if (x.n && (!x.tickets.length || !(x.rest > 0.005))) { if (x.tickets.length) out.push(...absorb(r)); else if (x.rest > 0.005 && r.manual?.value !== 'final') out.push(...outside(r, x.excluded + x.rest)); out.push(...(r.area ? [decision('area', id, null)] : []), close(old)); say.done++; continue; }
    const full = v['m|' + id] === 'full', ha = full ? Number(box.dataset.plan) : Number(String(v['ha|' + id] || '').replace(',', '.')), need = needsArea(r), g = k => v[`${k}|${id}`] || null, info = {reason: g('reason') || 'normal', condition: g('condition'), method: g('method'), note: g('note') || ''};
    if (need && !(ha > 0)) return {error: 'Escribí el área cosechada de cada lote con entregas.', focus: `ha|${id}`};
    const left = x.rest === null ? 0 : x.rest - ha, asks = need && x.split && !full && left > 0.005, kind = asks ? v['k|' + id] || (left <= x.plan * SMALL ? 'corregida' : '') : '';
    if (asks && !kind) return {error: `Elegí qué pasa con las ${T(left)} ha que no se cierran.`, focus: `k|${id}`};
    if (need && x.split && x.rest !== null && (x.n || kind === 'parte') && ha - x.rest > Math.max(0.005, x.plan * .25)) return {error: `El lote tiene ${T(x.rest)} ha por cerrar: revisá el área.`, focus: `ha|${id}`};
    const kept = x.n || r.manual?.value !== 'final' ? x.excluded : 0;   // lo que ya se había dicho que no se cosecha; al corregir un cierre entero se vuelve a decir
    const clear = r.area && (r.cuts?.corte.length || kind === 'parte') ? [decision('area', id, null)] : [], guides = x.tickets.map(q => q.guide), piece = () => decision('tramo', cutKey(id, guides, keysOf(r)), ha, cutData({...info, guides, opened: x.tickets[0]?.ts || null, closed: dayOf(x.tickets) || at}));
    if (kind === 'parte') { out.push(piece(), ...clear, ...outside(r, kept), ...(r.manual?.value === 'final' ? [decision('estado', id, 'cosecha', {last: r.lastSeen || null, cut: r.cut?.date || null})] : [])); say.parts++; continue; }
    if (x.split) out.push(...outside(r, kind === 'excluida' ? kept + left : kept, kind === 'excluida' ? info.note : ''));
    if (x.n) { if (x.tickets.length) out.push(piece()); out.push(...clear); }   // el lote ya tenía tramos: lo último que se corta es uno más
    else if (need && !(r.harvested && near(r.harvested, ha) && r.area?.data?.final)) out.push(decision('area', id, ha, {final: true}));   // el área queda confirmada con el cierre; un lote sin entregas se cierra sin área
    const plain = info.reason === 'normal' && !info.note ? {} : Object.fromEntries(Object.entries(info).filter(([, y]) => y));
    out.push(close({...(need ? plain : {}), ...(kind ? {superficie: kind} : {})})); say.done++;
  }
  return {records: out, ...say};
}

/* ---------- Cierres ya registrados que pudieron ser parciales ---------- */
/** Un lote cerrado entero con bastante menos tierra que la suya y sin que nadie haya dicho por qué. */
export const doubtful = r => { const plan = areaOf(r.lot); return r.manual?.value === 'final' && !r.settled && !r.mixed && !r.joint?.pending && !r.united.length && !r.cuts?.corte.length && r.harvested > 0 && plan > 0 && plan - r.harvested - (r.cuts?.excluded || 0) > Math.max(0.005, plan * SMALL) && !r.manual.data?.superficie; };
export function convertSheet(id) {
  const r = S.calc.rows.get(id); if (!r || r.settled || r.manual?.value !== 'final' || !(r.harvested > 0)) return null; const plan = areaOf(r.lot), left = plan - r.harvested, tch = r.lot.app?.tch ?? null, late = new Set(r.late.map(q => q.guide)), tickets = r.tickets.filter(q => !late.has(q.guide)), cell = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, opt = (v, a, b) => `<label class="co-check"><input type="radio" name="kind" value="${v}" required><span>${a}<small>${b}</small></span></label>`;
  return {title: 'Revisar cierre', html: `<form data-form="convertir" data-id="${esc(id)}"${sign(r)} class="co-list"><p><b>${esc(r.lot.name || '')} · Lote ${esc(r.lot.lot || '')}</b><br><span class="co-small co-muted">Cerrado el ${date(r.closedOn)} con ${T(r.harvested)} de ${T(plan)} ha.</span></p><dl class="co-fin__sum">${cell('Cosechada', `<b>${T(r.harvested)} ha</b>`)}${cell('Resto', `${T(left)} ha`)}${cell('Toneladas', T(r.tons))}${tch === null ? '' : cell('Estimado de lo cosechado', `${T(tch * r.harvested)} Ton`)}${tch === null ? '' : cell('Estimado del resto', `${T(tch * left)} Ton`)}</dl>
  <div class="co-fin__kind" role="radiogroup" aria-label="Qué pasó con el resto">${opt('parte', 'Se cosechó una parte', 'el resto sigue por cosechar')}${opt('corregida', 'El lote terminó', 'esa es su superficie definitiva')}${opt('excluida', 'El resto no se cosecha', 'queda registrado como no cosechable')}</div>${why(id, tickets, r.manual.data || {}, true)}
  <p class="co-small co-muted">El cierre original queda en el historial. No se vuelve a cargar la báscula.</p><div class="co-row"><button class="co-btn co-btn--main">Guardar</button><button type="button" class="co-btn" data-close>Cancelar</button></div></form>`};
}
/** Pasa un cierre entero a tramo, o deja dicho que está bien. Solo agrega registros: el cierre anterior se conserva. */
export function readConvert(form) {
  const id = form.dataset.id, r = S.calc.rows.get(id), v = Object.fromEntries(new FormData(form)), g = k => v[`${k}|${id}`] || null, info = {reason: g('reason') || 'normal', condition: g('condition'), method: g('method'), note: g('note') || ''}; if (!r || !v.kind) return {error: 'Elegí qué pasó con el resto del lote.'}; if (moved(form, r)) return {error: MOVED, moved: true};
  const late = new Set(r.late.map(q => q.guide)), tickets = r.tickets.filter(q => !late.has(q.guide)), old = r.manual;
  if (v.kind === 'parte') return {records: [decision('tramo', cutKey(id, tickets.map(q => q.guide), keysOf(r)), r.harvested, cutData({...info, guides: tickets.map(q => q.guide), opened: tickets[0]?.ts || null, closed: r.closedOn, from: old.id})), ...outside(r, 0), decision('area', id, null), decision('estado', id, 'cosecha', {last: r.lastSeen || null, cut: r.cut?.date || null})], text: 'El cierre pasó a tramo: el resto del lote sigue pendiente.'};
  const {reason: _1, condition: _2, method: _3, note: _4, ...base} = old.data || {};   // lo que se borra en la hoja se borra
  return {records: [...outside(r, v.kind === 'excluida' ? areaOf(r.lot) - r.harvested : 0, info.note), decision('estado', id, 'final', {...base, date: r.closedOn, reason: info.reason, ...(info.condition ? {condition: info.condition} : {}), ...(info.method ? {method: info.method} : {}), ...(info.note ? {note: info.note} : {}), superficie: v.kind})], text: 'Cierre revisado.'};
}
export {cutText};
/* ---------- Corregir un tramo ya cerrado ---------- */
const cutOf = id => { const r = S.calc.rows.get(String(id).split('#')[0]), c = r?.cuts?.items.find(x => x.id === id); return c ? {r, c} : null; };
export function cutSheet(id) {
  const x = cutOf(id); if (!x) return null; const {r, c} = x, own = new Set(c.tickets.map(q => q.guide)), list = r.tickets.filter(q => own.has(q.guide) || r.cuts.loose.some(y => y.guide === q.guide));
  return {title: `Corregir tramo ${c.no}`, html: `<form data-form="corte" data-id="${esc(id)}"${sign(r)} class="co-list"><p><b>${esc(r.lot.name || '')} · Lote ${esc(r.lot.lot || '')}</b></p><div class="co-why__g"><label class="co-field">Área cosechada (ha)<input name="ha" type="number" inputmode="decimal" step="any" min="0.01" max="2000" value="${c.area}" required></label><label class="co-field">Fecha de cierre<input name="date" type="date" value="${esc(c.closed || '')}"></label></div>
  <label class="co-check"><input type="checkbox" name="final"${c.final ? ' checked' : ''}><span>Área medida y definitiva</span></label>${why(c.id, c.tickets, c, true)}
  <details class="co-det"><summary>Boletos del tramo</summary><div class="co-pickt">${list.map(q => `<label class="co-check"><input type="checkbox" name="g" value="${esc(q.guide)}"${own.has(q.guide) ? ' checked' : ''}><span>${esc(q.guide)}<small>${arrivalText(q.ts)} · ${esc(q.cage || 'sin transporte')} · ${T(q.tons)} Ton</small></span></label>`).join('')}</div></details><p class="co-small co-fin__err" data-err role="alert"></p>
  <div class="co-row"><button class="co-btn co-btn--main">Guardar</button><button type="button" class="co-btn" data-close>Cancelar</button></div></form>`};
}
export function readCut(form) {
  const x = cutOf(form.dataset.id), v = Object.fromEntries(new FormData(form)), g = k => v[`${k}|${form.dataset.id}`] || null, ha = Number(String(v.ha || '').replace(',', '.')), guides = [...form.querySelectorAll('input[name=g]:checked')].map(n => n.value); if (!x) return {error: 'Ese tramo ya no está vigente.'}; const {r, c} = x; if (moved(form, r)) return {error: MOVED, moved: true}; const others = r.cuts.closed + r.cuts.excluded - c.area, plan = areaOf(r.lot);
  if (!(ha > 0)) return {error: 'Escribí el área cosechada en hectáreas.'}; if (!guides.length) return {error: 'El tramo necesita al menos un boleto.'};
  if (plan > 0 && others + ha - plan > Math.max(0.005, plan * .25)) return {error: `Quedan ${T(Math.max(0, plan - others))} ha del lote para este tramo.`};
  const used = r.tickets.filter(q => guides.includes(q.guide)); return {records: [decision('tramo', c.id, ha, cutData({final: !!v.final, reason: g('reason') || 'normal', condition: g('condition'), method: g('method'), note: g('note') || '', guides, opened: used[0]?.ts || c.opened, closed: v.date || c.closed, geo: c.geo, from: c.from, since: c.since}))]};
}
