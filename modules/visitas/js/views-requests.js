/* Solicitudes del productor (varios conceptos) y atenciones por cualquier medio (1.5).
   - Reutiliza el almacén «followups» (kind 'solicitud' y 'atencion'): mismo flujo de sincronización, sin cambios en el servidor.
   - Una solicitud recibida NO es una obligación del técnico; la fecha requerida es del productor.
   - Asociar es explícito: independiente, a una visita existente, registrar también una visita, registrar una
     atención o vincular después. Nunca se convierte un registro en otro ni se duplica. */
import {icon} from './icons.js';
import {$, $$, esc, fdate, fdt, toast, localInput, fromLocalInput} from './ui.js';
import * as store from './store.js';
import * as M from './model.js';
import * as R from './rules.js';
import {maestro} from './maestro.js';
import {ACTIVE_REQUEST_TYPES, requestType, UNITS, PRIORITY, MEDIUMS, category} from './catalog.js';
import {SIAGRI_PRODUCTS, SIAGRI_LABORS, SIAGRI_SOURCE} from './catalog-siagri.js';
import {mount, chooseTarget, lotNum, confirmPlace, contextOf, placeQuery} from './views-main.js';
import {replaceUrl, finishTo, backFromView} from './nav.js';
import {once, openDraft, draftNote, bindDraftNote, cancelForm} from './drafts.js';
import {agroContextHtml, kindTag} from './components.js';
import {longText} from './texts.js';

/** UX02: icono por medio de atención (mismo orden que MEDIUMS). */
const MEDIUM_ICON = {Campo: 'pin', Oficina: 'office', 'Teléfono': 'phone', WhatsApp: 'chat', 'Reunión': 'users', Otro: 'more'};

const today = () => new Date().toISOString();
/** Productor y suertes del registro: los del hallazgo, la visita o la atención de origen; si no, el destino actual o elegido. */
async function originContext(params, {allowGeneral = false, title}) {
  const finding = params.get('hallazgo') ? await M.getLive('findings', params.get('hallazgo')) : null;
  const visit = params.get('visita') ? await M.getLive('visits', params.get('visita')) : finding?.visitId ? await store.get('visits', finding.visitId) : null;
  const attention = params.get('atencion') ? await M.getLive('followups', params.get('atencion')) : null;
  let producer = finding?.producer || visit?.producer || attention?.producer || null, lotKeys = finding?.lotKey ? [finding.lotKey] : visit?.lotKeys?.length === 1 ? [...visit.lotKeys] : attention?.lotKeys || (attention?.lotKey ? [attention.lotKey] : []);
  let explicit = null;   // destino elegido por el técnico (no heredado de un registro ni tomado del GPS)
  if (!producer && !(attention && allowGeneral) && params.get('general') !== '1') {
    const t = params.get('elegir') ? {} : await M.resolveTarget({context: contextOf(params)}).catch(() => ({}));
    const c = t.farmCode ? {farmCode: t.farmCode, lotKey: t.lotKey} : await chooseTarget({title, allowDraft: allowGeneral});
    if (!c) return null;
    if (!c.draft && t.source !== 'gps') explicit = {farmCode: c.farmCode, lotKey: c.lotKey};
    freezeTarget(params, c.draft ? null : c);
    if (!c.draft) { const ctx = await M.contextFor(c.farmCode, c.lotKey); producer = ctx.producer; lotKeys = ctx.lotKey ? [ctx.lotKey] : []; }
  }
  return {finding, visit, attention, producer, lotKeys, explicit};
}
/** El destino queda CONGELADO en la dirección del formulario: ni el GPS ni otra selección lo cambian después, y al
 *  recargar o continuar un borrador se retoma el mismo. `c` null = registro general, sin finca. */
export function freezeTarget(params, c) {
  const q = new URLSearchParams(params), keep = params.get('borrador'); for (const k of ['finca', 'suerte', 'elegir', 'general', 'borrador']) q.delete(k);
  replaceUrl(`${location.hash.split('?')[0]}?${[c ? placeQuery(c.farmCode, c.lotKey) : 'general=1', q.toString(), keep && 'borrador=' + encodeURIComponent(keep)].filter(Boolean).join('&')}`);
}
/** «Cambiar» en un formulario suelto: otra finca o suerte sin perder lo escrito. `again(params, lotKey)` lo vuelve a pintar. */
export const changeBtn = `<div class="vc-row-actions vc-row-actions--start vc-ctxchange"><button class="vc-btn vc-btn--sm" type="button" data-place-change>${icon('pin')}Cambiar finca o suerte</button></div>`;
export async function changePlace(params, draft, title, again) {
  const c = await chooseTarget({title}); if (!c?.farmCode) return;
  draft.mark(); draft.flush(); draft.leave(); const q = new URLSearchParams(params); q.set('borrador', draft.id); freezeTarget(q, c);
  await again(new URLSearchParams(location.hash.split('?')[1] || ''), c.lotKey || null);
}
const setLots = (el, lotKey) => { for (const i of $$('[data-lots] input', el)) i.checked = i.value === lotKey; };
/** Antes de guardar: un destino elegido que contradice al GPS se confirma. Devuelve false si el técnico quiere revisar. */
export async function placeConfirmed(explicit, what) {
  if (!explicit) return true;
  return !!await confirmPlace(await M.resolveTarget({context: explicit}).catch(() => null), {what, fixed: true});
}
export const lotsOf = async code => code ? (await maestro()).reader.lotsOf(code).filter(r => r.state.presence !== 'absent') : [];
const lotPicker = (recs, sel) => recs.length ? `<div class="vc-field"><span>Suertes <span class="vc-muted vc-small">(ninguna = finca completa; podés marcar varias)</span></span><div class="vc-opts vc-opts--wrap" data-lots>${recs.map(r => `<label class="vc-chipcheck"><input type="checkbox" value="${esc(r.key)}" ${sel.includes(r.key) ? 'checked' : ''}><span>${esc(r.identity.lot)}</span></label>`).join('')}</div></div>` : '';
const readLots = el => $$('[data-lots] input:checked', el).map(i => i.value);
const planBlock = () => `<label class="vc-check"><input type="checkbox" data-plan-on> <span>Programar seguimiento <span class="vc-muted vc-small">(opcional: solo así aparece en la agenda)</span></span></label>
  <div class="vc-grid2" data-plan-fields hidden><label class="vc-field"><span>Fecha de seguimiento</span><input type="date" data-plan-due></label><label class="vc-field"><span>Motivo</span><input data-plan-reason placeholder="Opcional"></label></div>`;
const readPlan = el => $('[data-plan-on]', el)?.checked ? {dueDate: $('[data-plan-due]', el).value, reason: $('[data-plan-reason]', el).value} : null;

/* ---------- Conceptos de una solicitud ---------- */
const catalogFor = type => { const t = requestType(type); return t.group === 'insumo' ? SIAGRI_PRODUCTS.filter(p => !p.types.length || type === 'insumos' || p.types.includes(type)) : []; };
export function itemRow(i, type) {
  const t = requestType(type), group = t.group, types = ACTIVE_REQUEST_TYPES.some(r => r.id === type) ? ACTIVE_REQUEST_TYPES : [t, ...ACTIVE_REQUEST_TYPES];   // un tipo de versiones anteriores se conserva
  return `<div class="vc-concept" data-item="${i}"><div class="vc-concept__head"><span class="vc-concept__n">${i + 1}</span>
      <select class="vc-input vc-input--pill" data-i="type" aria-label="Tipo de concepto">${types.map(r => `<option value="${r.id}" ${r.id === type ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>
      <button class="vc-icon-btn" type="button" data-del-item aria-label="Quitar concepto">${icon('x')}</button></div>
    ${group === 'labor' ? `<label class="vc-field"><span>Labor</span><input data-i="name" list="vc-labors" placeholder="Labor del catálogo o descripción"></label>`
      : `<label class="vc-field"><span>${group === 'insumo' ? 'Producto' : 'Descripción'}</span><input data-i="name" ${group === 'insumo' ? `list="vc-prod-${esc(type)}"` : ''} placeholder="${group === 'insumo' ? 'Escribí y elegí del catálogo, o a mano' : 'Opcional'}"></label>`}
    <span class="vc-concept__src" data-src></span>
    <div class="vc-grid3">${group === 'insumo' || type === 'otras' ? `<label class="vc-field"><span>Cantidad</span><input type="number" inputmode="decimal" step="any" min="0" data-i="quantity"></label>
      <label class="vc-field"><span>Unidad</span><select class="vc-input" data-i="unit">${UNITS.map(u => `<option>${u}</option>`).join('')}</select></label>` : ''}
      <label class="vc-field"><span>Área (ha)</span><input type="number" inputmode="decimal" step="any" min="0" data-i="area"></label></div></div>`;
}
export const datalists = () => `<datalist id="vc-labors">${Object.entries(SIAGRI_LABORS).map(([c, n]) => `<option value="${esc(n)}" label="${esc(c)}"></option>`).join('')}</datalist>
  ${ACTIVE_REQUEST_TYPES.filter(t => t.group === 'insumo').map(t => `<datalist id="vc-prod-${t.id}">${catalogFor(t.id).map(p => `<option value="${esc(p.name)}" label="${esc(p.code)}"></option>`).join('')}</datalist>`).join('')}`;
export function readItem(row) {
  const v = k => $(`[data-i="${k}"]`, row)?.value ?? '';
  const type = v('type'), group = requestType(type).group, name = v('name').trim();
  const laborCode = group === 'labor' ? Object.entries(SIAGRI_LABORS).find(([, n]) => n.toLowerCase() === name.toLowerCase())?.[0] || null : null;
  const it = R.normalizeItem({type, name, quantity: v('quantity'), unit: v('unit'), area: v('area')}, group === 'insumo' ? SIAGRI_PRODUCTS : []);
  if (group === 'labor') { it.labor = laborCode; it.source = laborCode ? 'catalogo' : name ? 'manual' : null; it.name = laborCode ? SIAGRI_LABORS[laborCode] : name; }
  return it;
}
const readItems = el => $$('[data-item]', el).map(readItem).filter(i => i.name || i.quantity !== null || i.area !== null || i.type);
export function paintSource(row) {
  const type = $('[data-i="type"]', row).value, group = requestType(type).group, name = $('[data-i="name"]', row)?.value.trim() || '', box = $('[data-src]', row);
  if (!box) return;
  const hit = group === 'insumo' ? SIAGRI_PRODUCTS.find(p => p.name.toLowerCase() === name.toLowerCase()) : group === 'labor' ? Object.entries(SIAGRI_LABORS).find(([, n]) => n.toLowerCase() === name.toLowerCase()) : null;
  box.innerHTML = !name || group === 'servicio' ? '' : hit ? `<span class="vc-tag vc-tag--ok">${icon('check')}Catálogo oficial · ${esc(Array.isArray(hit) ? hit[0] : hit.code)}</span>` : `<span class="vc-tag vc-tag--warn">${icon('edit')}Ingreso manual</span>`;
}

/* ---------- Al guardar ----------
   Lo que se registra DENTRO de una visita, un hallazgo o una atención vuelve ahí; lo suelto abre su ficha. */
export const originOf = ({finding = null, visit = null, attention = null}) => finding ? '#/hallazgo/' + finding.id : attention ? '#/seguimiento/' + attention.id : visit ? '#/visita/' + visit.id : null;
export const savedToast = (text, id, ctx) => toast(text, originOf(ctx) ? {actions: [{label: 'Abrir', run: () => { location.hash = '#/seguimiento/' + id; }}]} : {});

/* ---------- Nueva solicitud ---------- */
export async function viewRequestNew(params, moved) {
  const ctx = await originContext(params, {title: 'Solicitud: productor y suerte'}); if (!ctx) { backFromView(); return; }
  const {finding, visit, attention, producer} = ctx, recs = await lotsOf(producer.code);
  const visits = (await M.everything()).visits.filter(v => v.producer?.code === producer.code).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 12);
  const preType = params.get('tipo') && requestType(params.get('tipo')).id === params.get('tipo') ? params.get('tipo') : 'fertilizantes';
  const fixed = finding || visit || attention;
  const sel = recs.filter(r => ctx.lotKeys.includes(r.key));
  const draft = openDraft({form: 'solicitud', store: 'followups', main: 'solicitud', title: `Solicitud · ${producer.name}`, params});
  const el = mount(`<section class="vc-card vc-form vc-reqform"><div class="vc-card__head"><div style="min-width:0">${kindTag('solicitud')}<h1>Nueva solicitud</h1></div></div>${draftNote(draft)}
    ${agroContextHtml({producer, records: sel, at: today(), scope: sel.length ? 'suertes' : 'finca'})}${fixed ? '' : changeBtn}
    <p class="vc-muted vc-small">Registrá lo que pide el productor. Recibir una solicitud no te obliga a darle seguimiento.${fixed ? ` Origen: ${finding ? 'hallazgo ' + esc(category(finding.category).label) : attention ? 'atención del ' + fdate(attention.attendedAt || attention.createdAt) : 'visita del ' + fdate(visit.startedAt)}.` : ''}</p>
    ${recs.length ? `<section class="vc-fsec"><h3 class="vc-fsec__t">${icon('layers')}Suertes</h3>${lotPicker(recs, ctx.lotKeys)}</section>` : ''}
    <section class="vc-fsec" data-fsec="conceptos"><h3 class="vc-fsec__t">${icon('solicitud')}Conceptos solicitados <span class="vc-count" data-items-n>1</span></h3>
      <p class="vc-muted vc-small">Cada concepto lleva su propia cantidad y unidad; no se suman unidades distintas.</p>
      <div class="vc-stack" data-items>${itemRow(0, preType)}</div>
      <button class="vc-btn vc-btn--soft vc-btn--block" type="button" data-add-item>${icon('plus')}Agregar otro concepto</button></section>
    <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('edit')}Detalle</h3>
      <label class="vc-field"><span>Detalle o justificación</span><textarea data-text rows="2" placeholder="Opcional si cargaste los conceptos"></textarea></label></section>
    <details class="vc-details"><summary>${icon('clipboard')}Más datos <span class="vc-muted vc-small">(opcionales)</span>${icon('chevron')}</summary><div class="vc-details__body"><div class="vc-grid2">
      <label class="vc-field"><span>Fecha requerida por el productor</span><input type="date" data-x="requiredDate"></label>
      <label class="vc-field"><span>Prioridad</span><select data-x="priority"><option value="">Sin definir</option>${PRIORITY.map(p => `<option>${p}</option>`).join('')}</select></label>
      <label class="vc-field"><span>Responsable de gestionarla</span><input data-x="responsible"></label></div><label class="vc-field"><span>Observaciones</span><textarea data-x="notes" rows="2"></textarea></label></div></details>
    ${fixed ? '' : `<fieldset class="vc-assoc"><legend class="vc-label">Asociación</legend>
      ${[['independiente', 'Independiente'], ['visita', 'Asociar a una visita existente'], ['nueva-visita', 'Registrar también una visita de campo'], ['atencion', 'Registrar una atención al productor'], ['despues', 'Vincular después']].map(([v, l], i) => `<label class="vc-radio"><input type="radio" name="assoc" value="${v}" ${i === 0 ? 'checked' : ''} ${v === 'visita' && !visits.length ? 'disabled' : ''}><span>${l}${v === 'visita' && !visits.length ? ' <span class="vc-muted vc-small">(sin visitas de este productor)</span>' : ''}</span></label>`).join('')}
      <div data-assoc-visit hidden><label class="vc-field"><span>Visita</span><select data-visit>${visits.map(v => `<option value="${esc(v.id)}">Visita del ${fdate(v.startedAt)}${v.status === 'abierta' ? ' · en curso' : ''}</option>`).join('')}</select></label></div>
      <div data-assoc-att hidden><label class="vc-field"><span>Medio de la atención</span><select data-medium>${MEDIUMS.map(m => `<option>${m}</option>`).join('')}</select></label></div></fieldset>`}
    ${planBlock()}
    ${datalists()}
    <p class="vc-muted vc-small">Catálogo de referencia: ${esc(SIAGRI_SOURCE.file)} (corte ${fdate(SIAGRI_SOURCE.cutoff)}). No hay integración automática con SIAGRI.</p>
    <div class="vc-row-actions"><button class="vc-btn" type="button" data-cancel>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-save>${icon('check')}Guardar solicitud</button></div></section>`);
  const items = $('[data-items]', el);
  el.addEventListener('change', e => {
    if (e.target.matches('[data-plan-on]')) $('[data-plan-fields]', el).hidden = !e.target.checked;
    if (e.target.name === 'assoc') { $('[data-assoc-visit]', el).hidden = e.target.value !== 'visita'; $('[data-assoc-att]', el).hidden = e.target.value !== 'atencion'; }
    if (e.target.matches('[data-i="type"]')) { const row = e.target.closest('[data-item]'), i = Number(row.dataset.item); const keep = $('[data-i="name"]', row)?.value || ''; row.outerHTML = itemRow(i, e.target.value); const nr = $(`[data-item="${i}"]`, items); const n = $('[data-i="name"]', nr); if (n) n.value = keep; paintSource(nr); }
  });
  el.addEventListener('input', e => { if (e.target.matches('[data-i="name"]')) paintSource(e.target.closest('[data-item]')); });
  const count = () => { $('[data-items-n]', el).textContent = $$('[data-item]', items).length; };
  draft.bind(el, {extra: () => ({types: $$('[data-i="type"]', items).map(x => x.value)}),
    restore: x => { if (x.types?.length) { items.innerHTML = x.types.map((t, i) => itemRow(i, t)).join(''); count(); } }});
  if (moved !== undefined) setLots(el, moved);
  bindDraftNote(el, draft, () => void viewRequestNew(params));
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-cancel]')) { void cancelForm(draft); return; }
    if (e.target.closest('[data-place-change]')) { await changePlace(params, draft, 'Solicitud: productor y suerte', viewRequestNew); return; }
    if (e.target.closest('[data-add-item]')) { const n = $$('[data-item]', items).length, last = $$('[data-i="type"]', items).at(-1)?.value || preType; items.insertAdjacentHTML('beforeend', itemRow(n, last)); count(); draft.mark(); $(`[data-item="${n}"] [data-i="name"]`, items)?.focus(); return; }
    if (e.target.closest('[data-del-item]')) { const rows = $$('[data-item]', items); if (rows.length > 1) { e.target.closest('[data-item]').remove(); $$('[data-item]', items).forEach((r, i) => { r.dataset.item = i; $('.vc-concept__n', r).textContent = i + 1; }); count(); draft.mark(); } return; }
    if (!e.target.closest('[data-save]')) return;
    await once('solicitud:' + draft.id, async () => { try {
      const list = readItems(el), text = $('[data-text]', el).value.trim();
      if (!list.some(i => i.name) && !text) { toast('Indicá al menos un concepto o el detalle de la solicitud'); return; }
      const extra = {items: list, category: list[0]?.type || preType}; for (const i of $$('[data-x]', el)) if (i.value !== '') extra[i.dataset.x] = i.value;
      const assoc = $('input[name="assoc"]:checked', el)?.value || (fixed ? 'origen' : 'independiente');
      if (!await placeConfirmed(ctx.explicit, 'la solicitud')) return;
      // Identificadores estables: repetir el guardado (doble toque, reintento tras un corte) no duplica ninguno.
      const vid = draft.rid('visita'), aid = draft.rid('atencion'), sid = draft.rid('solicitud'); draft.mark(); draft.flush();
      let linkVisit = visit;
      if (assoc === 'visita') linkVisit = await store.get('visits', $('[data-visit]', el).value);
      if (assoc === 'nueva-visita') linkVisit = await M.createVisit({id: vid, farmCode: producer.code, lotKeys: readLots(el)});
      const summary = text || R.itemsSummary(list, t => requestType(t).label);
      let att = attention;
      if (assoc === 'atencion') att = await M.createFollowup({id: aid, kind: 'atencion', context: {producer}, lotKeys: readLots(el), text: 'Solicitud: ' + summary, extra: {medium: $('[data-medium]', el).value, attendedAt: today()}});
      const f = await M.createFollowup({id: sid, kind: 'solicitud', visit: linkVisit, finding, context: {producer}, lotKeys: readLots(el), text: summary, extra: {...extra, association: assoc, attentionId: att?.id || null}, followup: readPlan(el)});
      draft.done();
      savedToast(assoc === 'nueva-visita' ? 'Solicitud y visita registradas' : assoc === 'atencion' ? 'Solicitud y atención registradas' : 'Solicitud registrada', f.id, ctx);
      finishTo(originOf(ctx) || '#/seguimiento/' + f.id);
    } catch (err) { toast(err.message, {kind: 'error'}); } }, e.target.closest('[data-save]'));
  });
}

/* ---------- Nueva atención al productor ---------- */
export async function viewAttentionNew(params, moved) {
  const ctx = await originContext(params, {allowGeneral: true, title: 'Atención: productor (o general)'}); if (!ctx) { backFromView(); return; }
  const {visit, finding, producer} = ctx, recs = await lotsOf(producer?.code);
  const visits = producer ? (await M.everything()).visits.filter(v => v.producer?.code === producer.code).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 12) : [];
  const sel = recs.filter(r => ctx.lotKeys.includes(r.key));
  const draft = openDraft({form: 'atencion', store: 'followups', main: 'atencion', title: `Atención · ${producer?.name || 'General'}`, params});
  const el = mount(`<section class="vc-card vc-form vc-attform"><div class="vc-card__head"><div style="min-width:0">${kindTag('atencion')}<h1>${producer ? esc(producer.name) : 'General (sin finca)'}</h1></div></div>${draftNote(draft)}
    ${producer ? agroContextHtml({producer, records: sel, at: today(), scope: sel.length ? 'suertes' : 'finca'}) : `<p class="vc-note">${icon('info')}<span>Atención general, sin finca: no se asocia a un productor ni a una suerte.</span></p>`}${visit || finding ? '' : changeBtn}
    <p class="vc-muted vc-small">Registrá una atención por cualquier medio. No cuenta como visita de campo.${producer ? '' : ' Sin productor, el registro queda en el teléfono y solo se sincroniza si el servidor autoriza registros generales a tu perfil.'}</p>
    <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('atencion')}Medio y fecha</h3>
      <div class="vc-field"><span>Medio</span><div class="vc-mediums" role="radiogroup" aria-label="Medio de la atención" data-mediums>${MEDIUMS.map((m, i) => `<button type="button" role="radio" data-medium="${m}" aria-pressed="${i === (visit ? 0 : 2) ? 'true' : 'false'}" aria-checked="${i === (visit ? 0 : 2) ? 'true' : 'false'}">${icon(MEDIUM_ICON[m] || 'more')}<span>${m}</span></button>`).join('')}</div></div>
      <label class="vc-field"><span>Fecha y hora</span><input type="datetime-local" data-when value="${localInput(visit?.startedAt || today())}"></label></section>
    <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('edit')}Asunto</h3>
      <label class="vc-field"><span>Tema o resumen</span><textarea data-text rows="3" placeholder="Lo único necesario"></textarea></label></section>
    <details class="vc-details"><summary>${icon('clipboard')}Más datos <span class="vc-muted vc-small">(opcionales)</span>${icon('chevron')}</summary><div class="vc-details__body">
      ${lotPicker(recs, ctx.lotKeys)}
      <label class="vc-field"><span>Acuerdos</span><textarea data-x="agreements" rows="2"></textarea></label>
      <label class="vc-field"><span>Participantes</span><input data-x="participants" placeholder="Opcional"></label></div></details>
    ${producer && !visit && !finding ? `<fieldset class="vc-assoc"><legend class="vc-label">Asociación</legend>
      ${[['independiente', 'Independiente'], ['visita', 'Asociar a una visita existente'], ['despues', 'Vincular después']].map(([v, l], i) => `<label class="vc-radio"><input type="radio" name="assoc" value="${v}" ${i === 0 ? 'checked' : ''} ${v === 'visita' && !visits.length ? 'disabled' : ''}><span>${l}</span></label>`).join('')}
      <div data-assoc-visit hidden><label class="vc-field"><span>Visita</span><select data-visit>${visits.map(v => `<option value="${esc(v.id)}">Visita del ${fdate(v.startedAt)}</option>`).join('')}</select></label></div></fieldset>` : ''}
    ${producer ? planBlock() : ''}
    <div class="vc-row-actions"><button class="vc-btn" type="button" data-cancel>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-save>${icon('check')}Guardar atención</button></div></section>`);
  const setMedium = m => $$('[data-medium]', el).forEach(b => { const on = b.dataset.medium === m; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-checked', String(on)); });
  const medium = () => $('[data-medium][aria-pressed="true"]', el)?.dataset.medium || 'Otro';
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-cancel]')) { void cancelForm(draft); return; }
    if (e.target.closest('[data-place-change]')) { await changePlace(params, draft, 'Atención: productor y suerte', viewAttentionNew); return; }
    const mb = e.target.closest('[data-medium]'); if (mb) { setMedium(mb.dataset.medium); draft.mark(); return; }
    if (!e.target.closest('[data-save]')) return;
    const text = $('[data-text]', el).value.trim(); if (!text) { toast('Escribí el tema o resumen'); $('[data-text]', el).focus(); return; }
    const when = $('[data-when]', el).value, extra = {medium: medium(), attendedAt: fromLocalInput(when) || today()};
    for (const i of $$('[data-x]', el)) if (i.value.trim()) extra[i.dataset.x] = i.value.trim();
    const assoc = $('input[name="assoc"]:checked', el)?.value || (visit || finding ? 'origen' : 'independiente');
    const linkVisit = assoc === 'visita' ? await store.get('visits', $('[data-visit]', el).value) : visit;
    await once('atencion:' + draft.id, async () => { try {
      // Una atención por teléfono u oficina no depende de dónde está el técnico; una «en campo» de hoy, sí.
      if (extra.medium === 'Campo' && Math.abs(Date.now() - Date.parse(extra.attendedAt)) < 12 * 3600000 && !await placeConfirmed(ctx.explicit, 'la atención')) return;
      const id = draft.rid('atencion'); draft.mark(); draft.flush();
      const f = await M.createFollowup({id, kind: 'atencion', visit: linkVisit, finding, context: {producer}, lotKeys: readLots(el), text, extra: {...extra, association: assoc}, followup: producer ? readPlan(el) : null});
      draft.done(); savedToast('Atención registrada', f.id, ctx); finishTo(originOf(ctx) || '#/seguimiento/' + f.id);
    } catch (err) { toast(err.message, {kind: 'error'}); } }, e.target.closest('[data-save]'));
  });
  el.addEventListener('change', e => {
    if (e.target.matches('[data-plan-on]')) $('[data-plan-fields]', el).hidden = !e.target.checked;
    if (e.target.name === 'assoc') $('[data-assoc-visit]', el).hidden = e.target.value !== 'visita';
  });
  draft.bind(el, {extra: () => ({medium: medium()}), restore: x => x.medium && setMedium(x.medium)});
  if (moved !== undefined) setLots(el, moved);
  bindDraftNote(el, draft, () => void viewAttentionNew(params));
}

/* ---------- Bloques de detalle (usados en la ficha del registro) ---------- */
export function requestDetailHtml(f) {
  const items = R.itemsOf(f);
  return items.length ? `<table class="vc-table vc-table--compact"><thead><tr><th>Concepto</th><th>Tipo</th><th>Cantidad</th><th>Área</th></tr></thead><tbody>${items.map(i => `<tr><td>${esc(i.name || '—')}${i.source === 'manual' ? ' <span class="vc-tag vc-tag--warn">manual</span>' : i.source === 'catalogo' ? ` <span class="vc-tag vc-tag--ok">${esc(i.code || i.labor || 'catálogo')}</span>` : ''}</td><td>${esc(requestType(i.type || f.category).label)}</td><td>${(m => m.quantity === null ? '—' : esc(`${m.quantity} ${m.unit || ''}`.trim()) + (m.byArea ? ' <span class="vc-muted vc-small">(por área)</span>' : ''))(R.measureOf(i))}</td><td>${i.area ? esc(i.area + ' ha') : '—'}</td></tr>`).join('')}</tbody></table>` : '';
}
export function attentionDetailHtml(f) {
  return `<dl class="vc-agro vc-agro--compact"><div><dt>Medio</dt><dd>${esc(f.medium || '—')}</dd></div><div><dt>Fecha</dt><dd>${fdt(f.attendedAt || f.createdAt)}</dd></div>${f.participants ? `<div><dt>Participantes</dt><dd>${esc(f.participants)}</dd></div>` : ''}</dl>
    ${f.agreements ? longText(f.agreements, {label: 'Acuerdos', lead: 'Acuerdos:'}) : ''}`;
}
