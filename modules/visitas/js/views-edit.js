/* Corregir registros existentes (UX05 F2.1): editor de recomendaciones, solicitudes, compromisos y atenciones; hoja
   «Corregir ubicación» para cualquier registro; comparación de dos versiones; correcciones de reservas y entregas.
   Las reglas están en edits.js y model.js; aquí solo se muestra qué va a cambiar y se confirma. */
import {icon} from './icons.js';
import {$, $$, esc, fdate, fdt, toast, sheet, askBox, confirmBox, localInput, fromLocalInput} from './ui.js';
import * as store from './store.js';
import * as M from './model.js';
import * as E from './edits.js';
import * as R from './rules.js';
import {maestro} from './maestro.js';
import {category, KIND, PRIORITY, MEDIUMS, UNITS, requestType} from './catalog.js';
import {SIAGRI_SOURCE} from './catalog-siagri.js';
import {mount, view, refresh, chooseTarget, lotNum} from './views-main.js';
import {itemRow, readItem, paintSource, datalists} from './views-requests.js';
import {kindTag, hydrateGallery, photoGps} from './components.js';
import {fieldText, fieldLabel} from './changes.js';
import {copyText} from './texts.js';
import {entry} from './nav.js';
import {once, openDraft, draftNote, bindDraftNote, cancelForm} from './drafts.js';

const plural = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;
const byLot = (a, b) => lotNum(a).localeCompare(lotNum(b), 'es', {numeric: true});

/* ---------- Dos versiones ---------- */
/** Muestra lo escrito y la otra versión, campo por campo. Devuelve {campo: 'mine'|'theirs'|'both'} o null (volver sin guardar).
 *  `fields`: claves editables; `groups`: grupos de edits.js (solo en conflictos con el servidor). */
export async function compareBox(storeName, {mine, theirs, fields, groups = [], title = 'Este registro cambió mientras lo editabas', intro = 'Otro equipo u otra ventana guardó cambios en lo mismo que vos. Elegí qué queda. Lo que no elijas se conserva en el historial.', mineLabel = 'Lo que escribiste', theirsLabel = 'La otra versión', cancel = 'Volver sin guardar'}) {
  const a = M.flat(storeName, mine), b = M.flat(storeName, theirs);
  // Vínculos: se dice con qué registro, y viene marcada la versión del cambio más reciente (no la de este teléfono porque sí).
  const linked = groups.includes('vinculos') ? await M.allData() : {}, linkAt = r => (r.linkHistory || []).at(-1)?.at || '';
  const links = r => Object.entries(E.LINKS[storeName]).filter(([k, s]) => s && r[k]).map(([k, s]) => { const x = (linked[s] || []).find(o => o.id === r[k]); return x ? nameOf(s, x) : fieldLabel(k); }).join('\n');
  const summary = (g, r) => g === 'vinculos' && links(r) ? links(r) : g === 'lugar' ? E.placeOf(r.producer || (r.producerCode ? {name: r.producerName} : null), E.lotsOf(storeName, r)) : g === 'reservas' ? (R.reservationsOf(r).map(x => `${x.number} · ${R.reservationState(x, r)} · ${plural((x.deliveries || []).filter(d => !d.removedAt).length, 'entrega')}`).join('\n') || 'Sin reservas')
    : g === 'eliminado' ? (R.isLive(r) ? 'Vigente' : 'Eliminado') : g === 'seguimiento' ? fieldText(storeName, 'followup', r.followup, r) : g === 'estado' ? String(r.status || r.state || '—') : E.GROUPS[g].keys.filter(k => r[k]).map(fieldLabel).join(', ') || 'Sin vínculos';
  const rows = [...fields.map(k => ({k, label: fieldLabel(k), m: fieldText(storeName, k, a[k], a), t: fieldText(storeName, k, b[k], b), text: typeof a[k] === 'string' && typeof b[k] === 'string' && !!a[k] && !!b[k] && ['text', 'observation', 'diagnosis', 'notes', 'agreements', 'participants', 'caption'].includes(k)})),
    ...groups.map(g => ({k: g, label: E.GROUPS[g].label, m: summary(g, a), t: summary(g, b), pick: g === 'vinculos' ? (linkAt(b) > linkAt(a) ? 'theirs' : 'mine') : g === 'eliminado' && R.isLive(a) !== R.isLive(b) ? (R.isLive(a) ? 'theirs' : 'mine') : null}))];   // viene marcado «Eliminado»: recuperarlo es una elección
  return new Promise(resolve => {
    const opt = (r, v, l, text) => `<label class="vc-cmp__opt"><input type="radio" name="cmp-${esc(r.k)}" value="${v}" ${v === (r.pick || (r.m === 'vacío' ? 'theirs' : 'mine')) ? 'checked' : ''}><span class="vc-cmp__card"><b>${esc(l)}</b><span class="vc-cmp__text" data-cmp-text>${esc(text)}</span>${text.length > 40 ? '<button class="vc-link" type="button" data-cmp-copy>Copiar</button>' : ''}</span></label>`;
    const s = sheet(`<p>${esc(intro)}</p>${rows.map(r => `<fieldset class="vc-cmp" data-cmp="${esc(r.k)}"><legend class="vc-label">${esc(r.label)}</legend><div class="vc-cmp__pair">${opt(r, 'mine', mineLabel, r.m)}${opt(r, 'theirs', theirsLabel, r.t)}</div>${r.text ? `<label class="vc-check"><input type="radio" name="cmp-${esc(r.k)}" value="both"><span>Conservar los dos textos, uno debajo del otro</span></label>` : ''}</fieldset>`).join('')}
      <div class="vc-row-actions"><button class="vc-btn" type="button" data-close>${esc(cancel)}</button><button class="vc-btn vc-btn--primary" type="button" data-cmp-ok>${icon('check')}Guardar así</button></div>`, {title, wide: true, onClose: () => resolve(null)});
    s.host.dataset.compare = '';
    s.body.addEventListener('click', e => {
      const c = e.target.closest('[data-cmp-copy]'); if (c) { e.preventDefault(); void copyText($('[data-cmp-text]', c.parentElement).textContent); return; }
      if (!e.target.closest('[data-cmp-ok]')) return;
      const out = Object.fromEntries(rows.map(r => [r.k, $(`input[name="cmp-${CSS.escape(r.k)}"]:checked`, s.body)?.value || 'mine'])); s.dismiss(); resolve(out);
    });
  });
}
/** Guarda una edición; si lo mismo cambió en otro lado, compara. `silent`: sin preguntar (al salir de la pantalla): queda lo
 *  escrito y la otra versión pasa al historial. Devuelve el registro, null (sin cambios) o undefined (volvió sin guardar). */
export async function saveWithCompare(storeName, base, mine, {reason = '', silent = false} = {}) {
  const quiet = () => typeof silent === 'function' ? silent() : silent;   // se consulta al momento: se puede estar saliendo
  try { return await M.saveEdit(storeName, base, mine, {reason, choice: quiet() ? {} : null}); }
  catch (e) {
    if (e.code === 'DELETED') {   // se eliminó mientras se editaba: nunca reaparece sin que alguien lo decida
      if (quiet()) return M.saveEdit(storeName, base, mine, {reason, choice: {}, deleted: 'keep'});
      const c = e.current, pick = await askBox(`<p>Este registro se eliminó el ${fdt(c.deletedAt || c.updatedAt)}${c.deletedBy ? ' (' + esc(c.deletedBy) + ')' : ''} mientras lo editabas.${c.deleteReason ? ' Motivo: ' + esc(c.deleteReason) : ''}</p>`, [
        {id: 'recover', label: 'Recuperarlo con mis cambios', sub: 'Vuelve a las listas y a los informes', kind: 'primary'},
        {id: 'keep', label: 'Dejarlo en la papelera', sub: 'Lo que escribiste se guarda con él, por si se recupera'}], {title: 'El registro está en la papelera'});
      if (!pick) return undefined;
      const r = await M.saveEdit(storeName, base, mine, {reason, choice: {}, deleted: pick}); if (pick === 'keep') location.hash = '#/papelera'; return r;
    }
    if (e.code !== 'CONFLICT') throw e;
    if (quiet()) return M.saveEdit(storeName, base, mine, {reason, choice: {}});
    const choice = await compareBox(storeName, {mine, theirs: e.current, fields: e.conflicts}); if (!choice) return undefined;
    return M.saveEdit(storeName, base, mine, {reason, choice});
  }
}

/* ---------- Corregir la ubicación ---------- */
const TYPE = {visits: ['visita de campo', 'visitas de campo'], findings: ['hallazgo', 'hallazgos'], followups: ['seguimiento', 'seguimientos'], photos: ['foto', 'fotos']};
export const nameOf = (s, r) => s === 'visits' ? `Visita del ${fdate(r.startedAt)}` : s === 'findings' ? `${category(r.category).label} · ${fdate(r.observedAt)}` : s === 'photos' ? `Foto del ${fdate(r.takenAt || r.addedAt)}` : `${KIND[r.kind]?.label || 'Registro'} · ${String(r.text || '').slice(0, 80)}`;
const lots = keys => !keys.length ? 'Finca completa' : (keys.length > 1 ? 'Suertes ' : 'Suerte ') + [...keys].sort(byLot).map(lotNum).join(', ');
const low = t => t.charAt(0).toLowerCase() + t.slice(1);   // solo la inicial: la suerte «02A» conserva su letra
export const countText = list => Object.entries(TYPE).map(([s, [one, many]]) => { const n = list.filter(c => c.store === s).length; return n ? plural(n, one, many) : ''; }).filter(Boolean).join(', ');
/** Abre «Corregir ubicación» de un registro. `after`: qué pintar al terminar. */
export async function openLocation(storeName, id, after = refresh) {
  await view.flush?.();
  let reader; try { ({reader} = await maestro()); } catch (e) { toast('El Maestro no está disponible todavía: ' + e.message, {kind: 'error'}); return; }
  let data = await M.allData(), rec = data[storeName].find(r => r.id === id); if (!rec) return;
  const multi = storeName === 'visits' || storeName === 'followups', code0 = E.codeOf(rec), was = E.lotsOf(storeName, rec);
  let farmCode = code0, keys = new Set(was), map = {}, kids = E.dependents(storeName, rec, data), selected = new Set(kids.map(k => E.keyOf(k.store, k.rec))), extend = true, plan = null;
  if (!farmCode) { const c = await chooseTarget({title: 'Finca y suerte correctas'}); if (!c?.farmCode) return; farmCode = c.farmCode; keys = new Set(c.lotKey ? [c.lotKey] : []); }
  const s = sheet(`<div class="vc-form vc-move" data-move>
    <div class="vc-target"><span class="vc-item__ic">${icon('pin')}</span><div class="vc-target__body"><span class="vc-muted vc-small">Registrado en</span><strong>${esc(E.placeOf(rec.producer || (rec.producerCode ? {name: rec.producerName} : null), was))}</strong></div></div>
    <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('folder')}Finca correcta</h3><div class="vc-target" data-move-farm></div></section>
    <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('layers')}${multi ? 'Suertes correctas' : 'Suerte correcta'}</h3><p class="vc-muted vc-small">${multi ? 'Marcá una o varias. Ninguna = finca completa.' : 'Elegí una. Ninguna = finca completa.'}</p>
      <label class="vc-search vc-search--sm" data-move-qbox>${icon('search')}<input class="vc-input" type="search" data-move-q placeholder="Buscar suerte" aria-label="Buscar suerte"></label><div class="vc-opts vc-opts--wrap vc-move__lots" data-move-lots></div></section>
    <div data-move-dyn></div>
    <label class="vc-field"><span data-move-why></span><textarea rows="2" data-move-reason></textarea></label>
    <div class="vc-note vc-move__sum" data-move-sum role="status"></div>
    <div class="vc-row-actions"><button class="vc-btn" type="button" data-close>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-move-save>${icon('check')}Guardar corrección</button></div></div>`, {title: 'Corregir ubicación', wide: true});
  const body = s.body, dest = () => ({farmCode, lotKeys: [...keys]}), key = c => E.keyOf(c.store, c.rec), farmName = c => reader.farm(c)?.name || c;
  const paintFarm = () => {
    const farm = reader.farm(farmCode), all = reader.lotsOf(farmCode).filter(r => r.state.presence !== 'absent' || keys.has(r.key));
    $('[data-move-farm]', body).innerHTML = `<div class="vc-target__body"><strong>${esc(farm?.name || farmCode)}</strong><span class="vc-muted">Código ${esc(farmCode)}${farm?.zone ? ' · ' + esc(farm.zone) : ''}</span></div><button class="vc-btn vc-btn--sm" type="button" data-move-change>Cambiar finca</button>`;
    $('[data-move-lots]', body).innerHTML = [...new Set([...all.map(r => r.key), ...(farmCode === code0 ? was : [])])].map(k => `<label class="vc-chipcheck" data-lotn="${esc(lotNum(k).toLowerCase())}"><input type="checkbox" value="${esc(k)}" data-move-lot ${keys.has(k) ? 'checked' : ''}><span>${esc(lotNum(k))}</span></label>`).join('');
    $('[data-move-qbox]', body).hidden = all.length < 15; $('[data-move-q]', body).value = '';
  };
  const paint = () => {
    const opts = {selected, map}, farmChange = farmCode !== code0; plan = E.planMove(storeName, rec, dest(), data, opts);
    const full = E.planMove(storeName, rec, dest(), data, {selected: new Set(kids.map(key)), map}), rows = E.planMove(storeName, rec, dest(), data, {selected}).asks;
    const list = farmChange ? kids : kids.filter(k => full.changes.some(c => key(c) === key(k)) || full.asks.some(a => E.lotsOf(k.store, k.rec).includes(a)));
    const of = k => plan.changes.find(c => key(c) === key(k)), sub = k => { const on = selected.has(key(k)), c = of(k), old = E.lotsOf(k.store, k.rec);
      return !on ? (farmChange ? `No se mueve: se desvincula y queda en ${farmName(code0)}` : `Queda en ${low(lots(old))}`) : c?.leaves ? `Sale de la visita; queda en ${low(lots(old))}` : old.some(o => plan.asks.includes(o)) ? 'Falta indicar su suerte' : c ? `${lots(old)} → ${farmChange ? farmName(farmCode) + ' · ' : ''}${low(lots(c.to))}` : `${lots(old)} (no cambia)`; };
    const visit = storeName !== 'visits' && rec.visitId ? data.visits.find(v => v.id === rec.visitId) : null, ext = E.visitToExtend(storeName, rec, dest(), visit);
    const photos = list.filter(k => k.store === 'photos'), others = list.filter(k => k.store !== 'photos');
    const allLots = reader.lotsOf(farmCode).filter(r => r.state.presence !== 'absent').map(r => r.key).filter(k => !keys.has(k));
    const o = (v, l, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`;
    const focus = document.activeElement?.closest?.('[data-move-dyn]') && document.activeElement.getAttribute('data-kid');
    $('[data-move-dyn]', body).innerHTML = `${rows.length ? `<section class="vc-fsec" data-move-maps><h3 class="vc-fsec__t">${icon('alert')}Hay registros en ${rows.length > 1 ? 'suertes' : 'una suerte'} que ya no ${rows.length > 1 ? 'corresponden' : 'corresponde'}</h3>
        ${rows.map(k => { const n = kids.filter(x => selected.has(key(x)) && E.lotsOf(x.store, x.rec).includes(k)); return `<label class="vc-field"><span>Suerte ${esc(lotNum(k))}: ${esc(countText(n))}</span><select data-map="${esc(k)}">${o('?', 'Elegí qué hacer…', k in map ? map[k] : '?')}${[...keys].sort(byLot).map(x => o(x, 'Pasan a la suerte ' + lotNum(x), map[k])).join('')}${o('', 'Pasan a finca completa', map[k])}${!farmChange && storeName === 'visits' ? o(E.UNLINK, 'Salen de la visita y conservan su suerte', map[k]) : ''}${farmChange || storeName !== 'visits' ? allLots.map(x => o(x, 'Pasan a la suerte ' + lotNum(x), map[k])).join('') : ''}</select></label>`; }).join('')}</section>` : ''}
      ${list.length ? `<section class="vc-fsec" data-move-kids><h3 class="vc-fsec__t">${icon('seguimiento')}Registros asociados <span class="vc-count">${list.filter(k => selected.has(key(k))).length} de ${list.length}</span></h3><p class="vc-muted vc-small">Vienen marcados porque casi siempre van juntos. Desmarcá los que estén bien donde están.</p>
        <div class="vc-move__acts"><button class="vc-link" type="button" data-kids="1">Marcar todos</button><button class="vc-link" type="button" data-kids="0">Desmarcar todos</button></div>
        ${others.map(k => `<label class="vc-move__kid"><input type="checkbox" data-kid="${esc(key(k))}" ${selected.has(key(k)) ? 'checked' : ''}><span><b>${esc(nameOf(k.store, k.rec))}</b><small>${esc(sub(k))}</small></span></label>`).join('')}
        ${photos.length ? `<div class="vc-move__photos">${photos.map(k => `<label class="vc-move__photo"><input type="checkbox" data-kid="${esc(key(k))}" ${selected.has(key(k)) ? 'checked' : ''} aria-label="${esc(nameOf(k.store, k.rec))}">${k.rec.thumb || k.rec.blob ? `<img alt="" data-src-photo="${esc(k.rec.id)}">` : `<span class="vc-ph__missing">Sin miniatura</span>`}<small>${esc(sub(k))}</small></label>`).join('')}</div>` : ''}</section>` : ''}
      ${ext.length ? `<label class="vc-check"><input type="checkbox" data-move-extend ${extend ? 'checked' : ''}> <span>Agregar ${ext.length > 1 ? 'las suertes' : 'la suerte'} ${esc(ext.map(lotNum).join(', '))} a la visita del ${fdate(visit.startedAt)}</span></label>` : ''}`;
    hydrateGallery(body, photos.map(k => k.rec)); if (focus) $(`[data-kid="${CSS.escape(focus)}"]`, body)?.focus({preventScroll: true});
    const needs = farmChange && !!code0; $('[data-move-why]', body).innerHTML = needs ? 'Motivo del cambio de finca <span class="vc-muted vc-small">(obligatorio)</span>' : 'Motivo <span class="vc-muted vc-small">(opcional)</span>';
    const main = farmChange || JSON.stringify([...keys].sort()) !== JSON.stringify([...was].sort()), moving = plan.changes.filter(c => !c.stays), cuts = plan.changes.filter(c => c.unlink?.length), gpsNote = storeName === 'visits' ? 'El GPS original y las fotos' : storeName === 'photos' ? 'El GPS original y el archivo de la foto' : 'El GPS original y las fotos';
    const sum = $('[data-move-sum]', body); sum.classList.toggle('vc-note--warn', needs); $('[data-move-save]', body).disabled = !main || plan.asks.length > 0;
    sum.innerHTML = `${icon(needs ? 'alert' : 'info')}<span>${!main ? 'Elegí la finca o la suerte correcta para ver el cambio.' : `<b>${esc(E.placeOf({name: farmName(code0 || farmCode)}, was))}</b> → <b>${esc(E.placeOf({name: farmName(farmCode)}, [...keys]))}</b><br>${plan.asks.length ? 'Falta indicar a qué suerte pasan algunos registros.' : `Cambia ${esc(countText(moving))}.`}${cuts.length ? `<br>Se quitan ${plural(plan.unlinks, 'vínculo')}: ${esc(cuts.slice(0, 4).map(c => nameOf(c.store, c.rec)).join('; '))}${cuts.length > 4 ? '…' : ''}. No puede haber vínculos entre productores distintos.` : ''}<br>${gpsNote} no se modifican. El valor anterior queda en el historial.`}</span>`;
  };
  paintFarm(); paint();
  const setAll = on => { selected = new Set(on ? kids.map(key) : []); paint(); };
  body.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-move-lot]')) { if (!multi) for (const i of $$('[data-move-lot]', body)) if (i !== t) i.checked = false; keys = new Set($$('[data-move-lot]:checked', body).map(i => i.value)); map = {}; paint(); }
    if (t.matches('[data-map]')) { if (t.value === '?') delete map[t.dataset.map]; else map[t.dataset.map] = t.value; paint(); }
    if (t.matches('[data-move-extend]')) extend = t.checked;
    if (t.matches('[data-kid]')) {   // desmarcar un registro desmarca lo que depende de él
      const flip = k => { t.checked ? selected.add(k) : selected.delete(k); for (const c of kids) if (c.parent === k && selected.has(key(c)) !== t.checked) flip(key(c)); }; flip(t.dataset.kid); paint();
    }
  });
  body.addEventListener('input', e => { if (!e.target.matches('[data-move-q]')) return; const q = e.target.value.trim().toLowerCase().replace(/^0+(?=.)/, ''); for (const l of $$('[data-lotn]', body)) l.hidden = !!q && !l.dataset.lotn.replace(/^0+(?=.)/, '').startsWith(q); });
  body.addEventListener('click', async e => {
    const all = e.target.closest('[data-kids]'); if (all) { setAll(all.dataset.kids === '1'); return; }
    if (e.target.closest('[data-move-change]')) { const c = await chooseTarget({title: 'Finca y suerte correctas'}); if (!c?.farmCode) return; farmCode = c.farmCode; keys = new Set(c.lotKey ? [c.lotKey] : []); map = {}; paintFarm(); paint(); return; }
    const btn = e.target.closest('[data-move-save]'); if (!btn) return;
    const why = $('[data-move-reason]', body).value.trim(), farmChange = farmCode !== code0 && !!code0;
    if (farmChange && !why) { toast('Escribí el motivo del cambio de finca'); $('[data-move-reason]', body).focus(); return; }
    await once('ubicacion:' + id, async () => {
      const n = plan.changes.filter(c => !c.stays);
      if (farmChange && !await confirmBox(`¿Pasar ${countText(n)} de ${farmName(code0)} a ${farmName(farmCode)}? Cambian los informes de los dos productores.`, {ok: 'Cambiar de finca'})) return;
      const seen = Object.fromEntries([rec, ...plan.changes.map(c => c.rec)].map(r => [r.id, r.rev || 0]));
      try {
        const r = await M.correctLocation(storeName, id, dest(), {selected, map, reason: why, extendVisit: extend, seen});
        s.close(); toast(r.records ? `Ubicación corregida · ${plural(r.records, 'registro')}` : 'Sin cambios'); await after(r);
      } catch (err) {
        toast(err.message, {kind: 'error', ms: 7000});
        if (err.code === 'CONFLICT') { data = await M.allData(); rec = data[storeName].find(r => r.id === id); if (!rec || !R.isLive(rec) || E.codeOf(rec) !== code0) { s.close(); await after(); return; } kids = E.dependents(storeName, rec, data); selected = new Set(kids.map(key).filter(k => selected.has(k) || !kids.length)); paint(); }
      }
    }, btn);
  });
}
/** Línea con la lectura original del teléfono, junto a la ubicación corregida. */
export const gpsKept = (storeName, r) => { const g = storeName === 'photos' ? (photoGps(r) === 'none' ? null : r.location) : r.gps?.source === 'device' ? r.gps : null; return g && (r.revisions || []).some(x => x.kind === 'ubicacion') ? `<p class="vc-muted vc-small" data-gps-kept>${icon('locate')} Lectura original del GPS, sin modificar: ${Number(g.lat).toFixed(5)}, ${Number(g.lon).toFixed(5)}${g.accuracy ? ` ±${Math.round(g.accuracy)} m` : ''}</p>` : ''; };

/* ---------- Editor de recomendación, solicitud, compromiso y atención ---------- */
export async function viewFollowupEdit(id) {
  const saved = await M.getLive('followups', id, 'Registro no encontrado.');
  const kind = saved.kind, title = `Edición · ${KIND[kind].label}${saved.producerName ? ' · ' + saved.producerName : ''}`;
  const draft = openDraft({form: 'editar-registro', key: id, title, hash: '#/editar/' + id});
  // La base es el registro como estaba al EMPEZAR a editar (también si se retoma un borrador días después).
  const base = draft.data?.extra?.base ? {...saved, ...draft.data.extra.base} : saved, val = k => base[k] ?? '';
  const orig = kind === 'solicitud' ? R.itemsOf(base) : [];
  const text = {recomendacion: 'Recomendación', solicitud: 'Detalle de la solicitud', compromiso: 'Compromiso', atencion: 'Tema o resumen'}[kind];
  const el = mount(`<section class="vc-card vc-form vc-editform" data-kind="${esc(kind)}"><div class="vc-card__head"><div style="min-width:0">${kindTag(kind)}<h1>Editar ${esc(KIND[kind].label.toLowerCase())}</h1></div></div>${draftNote(draft)}
    <div class="vc-target"><span class="vc-item__ic">${icon('pin')}</span><div class="vc-target__body"><strong>${esc(saved.producerName || saved.producer?.name || 'General (sin finca)')}</strong><span class="vc-muted">${esc(saved.producerCode ? lots(E.lotsOf('followups', saved)) : 'Sin productor')}</span></div><button class="vc-btn vc-btn--sm" type="button" data-move-open>Corregir</button></div>
    ${kind === 'atencion' ? `<div class="vc-grid2"><label class="vc-field"><span>Medio</span><select data-e="medium">${[...new Set([...(base.medium ? [base.medium] : []), ...MEDIUMS])].map(m => `<option ${m === base.medium ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></label><label class="vc-field"><span>Fecha y hora</span><input type="datetime-local" data-e="attendedAt" value="${localInput(base.attendedAt || base.createdAt)}"></label></div>` : ''}
    ${kind === 'solicitud' ? `<section class="vc-fsec" data-fsec="conceptos"><h3 class="vc-fsec__t">${icon('solicitud')}Conceptos solicitados <span class="vc-count" data-items-n></span></h3><div class="vc-stack" data-items></div><button class="vc-btn vc-btn--soft vc-btn--block" type="button" data-add-item>${icon('plus')}Agregar otro concepto</button></section>` : ''}
    <label class="vc-field"><span>${text}</span><textarea data-e="text" rows="5">${esc(val('text'))}</textarea></label>
    ${kind === 'atencion' ? `<label class="vc-field"><span>Acuerdos</span><textarea data-e="agreements" rows="3">${esc(val('agreements'))}</textarea></label><label class="vc-field"><span>Participantes</span><input data-e="participants" value="${esc(val('participants'))}"></label>` : ''}
    <div class="vc-grid2">${['recomendacion', 'solicitud'].includes(kind) ? `<label class="vc-field"><span>Prioridad</span><select data-e="priority"><option value="">Sin definir</option>${PRIORITY.map(p => `<option ${p === base.priority ? 'selected' : ''}>${p}</option>`).join('')}</select></label>` : ''}
      ${kind === 'atencion' ? '' : `<label class="vc-field"><span>Responsable</span><input data-e="responsible" value="${esc(val('responsible'))}"></label>`}
      ${kind === 'solicitud' ? `<label class="vc-field"><span>Fecha requerida por el productor</span><input type="date" data-e="requiredDate" value="${esc(val('requiredDate'))}"></label>` : ''}
      ${kind === 'compromiso' || (kind === 'recomendacion' && base.dueDate) ? `<label class="vc-field"><span>${kind === 'compromiso' ? 'Fecha del compromiso' : 'Fecha indicada'}</span><input type="date" data-e="dueDate" value="${esc(val('dueDate'))}"></label>` : ''}</div>
    <label class="vc-field"><span>Observaciones</span><textarea data-e="notes" rows="3">${esc(val('notes'))}</textarea></label>
    <label class="vc-field"><span>Motivo de la corrección <span class="vc-muted vc-small">(opcional; queda en el historial)</span></span><textarea data-reason rows="2"></textarea></label>
    <p class="vc-muted vc-small">El estado, los vínculos y los documentos se cambian en la ficha. No cambian el autor, la fecha de registro ni el historial.</p>
    ${kind === 'solicitud' ? `${datalists()}<p class="vc-muted vc-small">Catálogo de referencia: ${esc(SIAGRI_SOURCE.file)}.</p>` : ''}
    <div class="vc-row-actions"><button class="vc-btn" type="button" data-cancel>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-save>${icon('check')}Guardar cambios</button></div></section>`);
  const box = $('[data-items]', el), first = [];
  const fill = (row, it) => { for (const k of ['name', 'quantity', 'unit', 'area']) { const c = $(`[data-i="${k}"]`, row); if (!c) continue; const v = it[k] ?? ''; if (k === 'unit' && v && !UNITS.includes(v)) c.insertAdjacentHTML('afterbegin', `<option>${esc(v)}</option>`); if (v !== '' || k !== 'unit') c.value = v; } paintSource(row); };
  const renumber = () => { $$('[data-item]', box).forEach((r, i) => { r.dataset.item = i; $('.vc-concept__n', r).textContent = i + 1; }); $('[data-items-n]', el).textContent = $$('[data-item]', box).length; };
  const addRow = (it, from = null) => { box.insertAdjacentHTML('beforeend', itemRow($$('[data-item]', box).length, it.type || base.category || 'otras')); const row = box.lastElementChild; if (from !== null) row.dataset.orig = from; fill(row, it); return row; };
  if (box) { orig.forEach((it, i) => { first[i] = readItem(addRow(it, i)); }); renumber(); }
  draft.bind(el, {extra: () => ({base: Object.fromEntries([...M.EDITABLE.followups, 'rev'].map(k => [k, base[k] ?? null])), rows: box ? $$('[data-item]', box).map(r => ({type: $('[data-i="type"]', r).value, orig: r.dataset.orig ?? null})) : null}),
    restore: x => { if (box && x.rows) { box.innerHTML = ''; for (const r of x.rows) addRow({type: r.type, ...(r.orig !== null && orig[r.orig]?.type === r.type ? orig[r.orig] : {})}, r.orig); renumber(); } }});
  bindDraftNote(el, draft, () => void viewFollowupEdit(id));
  el.addEventListener('input', e => { if (e.target.matches('[data-i="name"]')) paintSource(e.target.closest('[data-item]')); });
  el.addEventListener('change', e => { if (!e.target.matches('[data-i="type"]')) return; const row = e.target.closest('[data-item]'), keep = {name: $('[data-i="name"]', row)?.value || '', quantity: $('[data-i="quantity"]', row)?.value, unit: $('[data-i="unit"]', row)?.value, area: $('[data-i="area"]', row)?.value}, from = row.dataset.orig, i = +row.dataset.item; row.outerHTML = itemRow(i, e.target.value); const nr = $(`[data-item="${i}"]`, box); if (from !== undefined) nr.dataset.orig = from; fill(nr, keep); });
  const collect = () => {
    const out = {...base};
    for (const c of $$('[data-e]', el)) { const k = c.dataset.e, v = k === 'attendedAt' ? fromLocalInput(c.value, base.attendedAt || base.createdAt) : c.value; if (k === 'attendedAt' ? v && v !== (base.attendedAt || base.createdAt) : v !== String(base[k] ?? '')) out[k] = k === 'priority' ? v || null : v; }
    if (box) {
      // Un concepto que no se tocó se guarda tal cual estaba; lo que el formulario no muestra (notas, cantidad de una labor) se conserva.
      const rows = $$('[data-item]', box).map(r => { const now = readItem(r), i = r.dataset.orig; if (i === undefined) return now; const o = orig[i]; if (JSON.stringify(now) === JSON.stringify(first[i])) return o; const hidden = !$('[data-i="quantity"]', r) && o.type === now.type ? {quantity: o.quantity ?? null, unit: o.unit || ''} : {}; const {legacy, ...rest} = o; return {...rest, ...now, ...hidden, notes: o.notes || now.notes || ''}; }).filter(i => i.name || i.quantity !== null && i.quantity !== undefined || i.area || i.notes);
      const intact = rows.length === orig.length && rows.every((r, i) => r === orig[i]);
      if (!intact) {
        out.items = rows.map(({legacy, ...r}) => r); out.category = rows[0]?.type || base.category;
        if (orig.some(o => o.legacy)) Object.assign(out, {product: '', quantity: null, unit: '', area: null});   // la forma anterior de un solo concepto pasa a la lista
        const sum = l => R.itemsSummary(l, t => requestType(t).label); if (out.text === base.text && base.text === sum(orig)) out.text = sum(rows);   // resumen automático
      }
    }
    return out;
  };
  const leave = () => { if (entry().vi > 0) history.back(); else location.hash = '#/seguimiento/' + id; };
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-cancel]')) { if (draft.touched || entry().vi > 0) void cancelForm(draft); else leave(); return; }
    if (e.target.closest('[data-move-open]')) { draft.flush(); await openLocation('followups', id, async () => { draft.leave(); await refresh(); }); return; }
    if (e.target.closest('[data-add-item]')) { const last = $$('[data-i="type"]', box).at(-1)?.value || base.category || 'fertilizantes'; const row = addRow({type: last}); renumber(); draft.mark(); $('[data-i="name"]', row)?.focus(); return; }
    if (e.target.closest('[data-del-item]')) { if ($$('[data-item]', box).length > 1) { e.target.closest('[data-item]').remove(); renumber(); draft.mark(); } else toast('Una solicitud lleva al menos un concepto'); return; }
    const btn = e.target.closest('[data-save]'); if (!btn) return;
    await once('editar:' + id, async () => { try {
      const mine = collect(); if (!String(mine.text || '').trim()) { toast('El texto no puede quedar vacío'); $('[data-e="text"]', el).focus(); return; }
      if (box) { const lost = E.orphanReserved(await store.get('followups', id), mine.items || R.itemsOf(mine)); if (lost.length) { toast(`«${lost.join('», «')}» tiene una reserva vigente: corregí o anulá la reserva antes de quitar el concepto o cambiarle el nombre o la unidad.`, {kind: 'error', ms: 9000}); return; } }
      draft.flush(); const r = await saveWithCompare('followups', base, mine, {reason: $('[data-reason]', el).value}); if (r === undefined) return;
      draft.done(); toast(r ? 'Cambios guardados' : 'Sin cambios'); leave();
    } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); } }, btn);
  });
}
