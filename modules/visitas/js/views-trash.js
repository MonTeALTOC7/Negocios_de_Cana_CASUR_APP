/* Eliminar, recuperar y papelera (UX05 F2.3). Las reglas están en trash.js y las escrituras en model.js: aquí se muestra
   qué se va a eliminar y qué tiene asociado, se elige y se confirma. Nada se elige ni se elimina solo. */
import {icon} from './icons.js';
import {$, $$, esc, fdate, fdt, toast, sheet} from './ui.js';
import * as store from './store.js';
import * as M from './model.js';
import * as E from './edits.js';
import * as R from './rules.js';
import * as T from './trash.js';
import * as D from './documents.js';
import {category, KIND} from './catalog.js';
import {civilDate} from './dates.js';
import {docContentVisible} from './protection.js';
import {mount, view, refresh, lotNum, errorCard} from './views-main.js';
import {hydrateGallery} from './components.js';
import {nameOf, countText} from './views-edit.js';
import {keepView, recallView, isRepaint, replaceUrl} from './nav.js';
import {once} from './drafts.js';
import {longText, isLong} from './texts.js';

const whenOf = (s, r) => s === 'visits' ? r.startedAt : s === 'findings' ? r.observedAt : s === 'photos' ? r.takenAt || r.addedAt : r.createdAt;
/** Hora y comienzo del texto: lo que distingue dos registros parecidos. */
const tell = (s, r) => { const t = s === 'visits' ? r.general?.notes : s === 'findings' ? r.observation : s === 'photos' ? r.caption : ''; return [fdt(whenOf(s, r)), t && `«${t.length > 70 ? t.slice(0, 70) + '…' : t}»`].filter(Boolean).join(' · '); };
const plural = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;
const ICON = {visits: () => 'calendar', findings: r => category(r.category).icon, followups: r => KIND[r.kind]?.icon || 'seguimiento', photos: () => 'camera'};
const place = (s, r) => { const p = r.producer || (r.producerCode ? {name: r.producerName} : null); return p ? E.placeOf(p, E.lotsOf(s, r)) : s === 'followups' && r.kind === 'atencion' ? 'General (sin finca)' : 'Sin identificar'; };
const KEEPS = 'Van a la papelera (Datos y respaldos) y se pueden recuperar cuando quieras. No se borra ninguna fotografía ni se libera espacio en el teléfono o en la nube.';
const itemsText = list => countText(list.map(x => ({store: x.store})));
/** «eliminada el … por … · motivo». */
const whoText = r => `${fdt(T.deletedAtOf(r))}${r.deletedBy ? ' · ' + r.deletedBy : ''}${r.deleteReason ? ' · ' + r.deleteReason : ''}`;
const load = async refs => { const data = await M.allData(), who = await M.whoAmI(); return {data, who, items: refs.map(x => ({store: x.store, id: x.id, rec: data[x.store].find(r => r.id === x.id)})).filter(x => x.rec)}; };
const seenOf = list => Object.fromEntries(list.map(x => [x.rec.id, x.rec.rev || 0])), refsOf = list => list.map(x => ({store: x.store, id: x.rec.id}));
const thumb = r => r.thumb || r.blob ? `<img alt="" data-src-photo="${esc(r.id)}">` : '<span class="vc-ph__missing">Sin miniatura</span>';

/* ---------- Eliminar ---------- */
/** Confirma y elimina uno o varios registros. `after(eliminados)`: qué pintar al terminar. Devuelve true si se eliminó. */
export async function openRemove(refs, {after = refresh} = {}) {
  try { await view.flush?.(); } catch (e) { toast('Hay cambios sin guardar: ' + e.message, {kind: 'error'}); return false; }
  let {data, who, items} = await load(refs); if (!items.length) { toast('Ya no están en este teléfono'); return false; }
  const selected = new Set();   // asociados que TAMBIÉN se eliminan: ninguno, salvo que se marque
  return new Promise(resolve => {
    let finished = false; const finish = v => { if (!finished) { finished = true; resolve(v); } };
    const s = sheet('<div class="vc-form vc-del" data-del data-autofocus tabindex="-1"></div>', {title: items.length > 1 ? `Eliminar ${items.length} registros` : 'Eliminar', wide: true, onClose: () => finish(false)}), body = s.body, box = $('[data-del]', body);
    let ok = [], kids = [], why = '';
    const paint = () => {
      const no = items.map(i => ({...i, why: T.blockReason(i.store, i.rec, who, data)})); ok = no.filter(i => !i.why); const bad = no.filter(i => i.why);
      kids = T.relatedTo(ok, data).map(k => ({...k, key: E.keyOf(k.store, k.rec), why: T.blockReason(k.store, k.rec, who, data)})); for (const k of [...selected]) if (!kids.some(x => x.key === k && !x.why)) selected.delete(k);
      const n = ok.length + selected.size, unknown = ok.filter(i => !T.permission(i.store, i.rec, who, data).known).length, docs = ok.filter(i => i.docs).length;
      const own = i => T.relatedTo([i], data), row = (i, sub) => `<li class="vc-del__row"><span class="vc-item__ic">${i.store === 'photos' && (i.rec.thumb || i.rec.blob) ? thumb(i.rec) : icon(ICON[i.store](i.rec))}</span><span><b>${esc(nameOf(i.store, i.rec))}</b><small>${esc([place(i.store, i.rec), T.authorOf(i.store, i.rec, data)].filter(Boolean).join(' · '))}</small><small>${esc(tell(i.store, i.rec))}</small><small class="${i.why ? 'vc-warn-text' : ''}" data-del-has>${esc(sub)}</small></span></li>`;
      const others = kids.filter(k => k.store !== 'photos'), photos = kids.filter(k => k.store === 'photos'), focus = document.activeElement?.getAttribute?.('data-del-kid');
      box.innerHTML = `${bad.length ? `<section class="vc-fsec" data-del-blocked><h3 class="vc-fsec__t">${icon('alert')}${bad.length === items.length ? 'No se puede eliminar' : `${plural(bad.length, 'registro')} que no se elimina${bad.length > 1 ? 'n' : ''}`}</h3><ul class="vc-del__list">${bad.map(i => row(i, i.why)).join('')}</ul></section>` : ''}
        ${ok.length ? `<section class="vc-fsec"><h3 class="vc-fsec__t">${icon('trash')}Se elimina${ok.length > 1 ? 'n' : ''} <span class="vc-count">${ok.length}</span></h3><ul class="vc-del__list" data-del-list>${ok.map(i => { const h = own(i); return row(i, [h.length ? 'Tiene ' + countText(h) : i.store === 'photos' ? '' : 'Sin registros asociados', i.docs ? plural(i.docs, 'documento adjunto', 'documentos adjuntos') : ''].filter(Boolean).join(' · ')); }).join('')}</ul></section>
        ${kids.length ? `<section class="vc-fsec" data-del-kids><h3 class="vc-fsec__t">${icon('seguimiento')}Asociados que se conservan <span class="vc-count">${kids.length - selected.size} de ${kids.length}</span></h3>
          <p class="vc-muted vc-small">No se eliminan: siguen en sus listas e informes, con su vínculo. Marcá solo los que también quieras eliminar.</p>
          ${others.map(k => `<label class="vc-move__kid"><input type="checkbox" data-del-kid="${esc(k.key)}" ${selected.has(k.key) ? 'checked' : ''} ${k.why ? 'disabled' : ''}><span><b>${esc(nameOf(k.store, k.rec))}</b><small>${esc(k.why || place(k.store, k.rec))}</small></span></label>`).join('')}
          ${photos.length ? `<div class="vc-move__photos">${photos.map(k => `<label class="vc-move__photo"><input type="checkbox" data-del-kid="${esc(k.key)}" ${selected.has(k.key) ? 'checked' : ''} ${k.why ? 'disabled' : ''} aria-label="${esc(nameOf(k.store, k.rec))}">${thumb(k.rec)}</label>`).join('')}</div>` : ''}</section>` : ''}
        <label class="vc-field"><span>Motivo <span class="vc-muted vc-small">(opcional)</span></span><textarea rows="2" data-del-why placeholder="Ej.: registro repetido">${esc(why)}</textarea></label>
        ${unknown ? `<p class="vc-note vc-note--warn" data-del-unknown>${icon('info')}<span>${unknown === ok.length && unknown === 1 ? 'No consta quién lo registró' : `En ${plural(unknown, 'registro')} no consta quién lo registró`}. Quedará anotado quién lo elimina.</span></p>` : ''}
        <p class="vc-note" data-del-note>${icon('info')}<span>${KEEPS}</span></p>` : ''}
        <div class="vc-row-actions"><button class="vc-btn" type="button" data-close>${ok.length ? 'Cancelar' : 'Cerrar'}</button>${ok.length ? `<button class="vc-btn vc-btn--danger" type="button" data-del-ok>${icon('trash')}Eliminar ${n > 1 ? n + ' registros' : ''}</button>` : ''}</div>`;
      hydrateGallery(box, [...ok, ...bad, ...kids].filter(x => x.store === 'photos').map(x => x.rec)); if (focus) $(`[data-del-kid="${CSS.escape(focus)}"]`, box)?.focus({preventScroll: true});
    };
    const withDocs = async () => { for (const i of items) if (i.store === 'followups') i.docs = (await D.documentsOf('followups', i.id).catch(() => [])).length; };
    paint(); void withDocs().then(() => { if (items.some(i => i.docs)) paint(); });
    body.addEventListener('input', e => { if (e.target.matches('[data-del-why]')) why = e.target.value; });
    body.addEventListener('change', e => { const k = e.target.dataset?.delKid; if (!k) return; e.target.checked ? selected.add(k) : selected.delete(k); paint(); });
    body.addEventListener('click', async e => {
      const b = e.target.closest('[data-del-ok]'); if (!b) return;
      await once('eliminar', async () => {
        const all = [...ok, ...kids.filter(k => selected.has(k.key))];
        try {
          const done = await M.removeRecords(refsOf(all), {reason: why, seen: seenOf(all)});
          s.dismiss(); finish(true); await after(done.items);
          toast(done.items.length === 1 ? `${nameOf(all[0].store, all[0].rec).slice(0, 60)}: en la papelera` : `${done.items.length} registros en la papelera`, {ms: 10000, actions: [{label: 'Deshacer', run: () => void undo(done.items)}]});
        } catch (err) {
          toast(err.message, {kind: 'error', ms: 7000});
          ({data, who, items} = await load(refs)); if (!items.length || items.every(i => !R.isLive(i.rec))) { s.dismiss(); finish(false); await refresh(); return; } await withDocs(); paint();
        }
      }, b);
    });
  });
}
async function undo(items) {
  try { const r = await M.recoverRecords(items); toast(r.items.length ? (r.items.length === 1 ? 'Registro recuperado' : `${r.items.length} registros recuperados`) : 'Ya estaba recuperado'); await refresh(); }
  catch (err) { toast(err.message, {kind: 'error', ms: 7000}); }
}

/* ---------- Recuperar ---------- */
/** Recupera uno o varios. Si siguen vinculados a otros eliminados, o se eliminaron con otros, lo pregunta. */
export async function openRecover(refs, {after = refresh} = {}) {
  const {data, items} = await load(refs), list = items.filter(i => !R.isLive(i.rec)); if (!list.length) { toast('Ya estaba recuperado'); await after(); return false; }
  const {parents, batch} = T.trashMates(list, data), extra = [...parents, ...batch].map(x => ({...x, key: E.keyOf(x.store, x.rec)}));
  const run = async (all, seen) => { const r = await M.recoverRecords(refsOf(all), {seen}); await after(r.items); toast(r.items.length === 1 ? 'Registro recuperado' : `${r.items.length} registros recuperados`); return true; };
  if (!extra.length) { try { return await run(list, null); } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); return false; } }
  return new Promise(resolve => {
    const chosen = new Set(), row = x => `<label class="vc-move__kid"><input type="checkbox" data-rec-kid="${esc(x.key)}"><span><b>${esc(nameOf(x.store, x.rec))}</b><small>${esc(place(x.store, x.rec))}</small></span></label>`;
    const some = (l, title, note) => l.length ? `<section class="vc-fsec"><h3 class="vc-fsec__t">${icon('seguimiento')}${title}</h3><p class="vc-muted vc-small">${note}</p>${l.length > 1 ? '<div class="vc-move__acts"><button class="vc-link" type="button" data-rec-all>Marcar todos</button></div>' : ''}${l.map(x => row(extra.find(y => y.rec === x.rec))).join('')}</section>` : '';
    const s = sheet(`<div class="vc-form" data-recover><p>${list.length === 1 ? `Se recupera <b>${esc(nameOf(list[0].store, list[0].rec))}</b>` : `Se recuperan <b>${list.length} registros</b>`}, tal como ${list.length === 1 ? 'estaba' : 'estaban'}.</p>
      ${some(parents, 'También está en la papelera', 'Está vinculado a esto. Marcalo si también querés recuperarlo; si no, el vínculo se conserva y avisa que está en la papelera.')}${some(batch, 'Se eliminaron en la misma operación', 'Marcá los que también quieras recuperar.')}
      <div class="vc-row-actions"><button class="vc-btn" type="button" data-close>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-rec-ok>${icon('undo')}Recuperar</button></div></div>`, {title: 'Recuperar', wide: true, onClose: () => resolve(false)});
    s.body.addEventListener('change', e => { const k = e.target.dataset?.recKid; if (k) e.target.checked ? chosen.add(k) : chosen.delete(k); });
    s.body.addEventListener('click', async e => {
      const a = e.target.closest('[data-rec-all]'); if (a) { for (const i of $$('[data-rec-kid]', a.closest('section'))) { i.checked = true; chosen.add(i.dataset.recKid); } return; }
      const b = e.target.closest('[data-rec-ok]'); if (!b) return;
      await once('recuperar', async () => { const all = [...list, ...extra.filter(x => chosen.has(x.key))]; try { s.dismiss(); resolve(await run(all, seenOf(all))); } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); resolve(false); await refresh(); } }, b);
    });
  });
}

/* ---------- Ficha de un registro que está en la papelera ---------- */
const ROUTE = {visits: 'visita', findings: 'hallazgo', followups: 'seguimiento', photos: 'evidencia'};
export async function viewDeleted(storeName, id) {
  const {data, items: [i]} = await load([{store: storeName, id}]); if (!i) throw Error('El registro no existe en este teléfono.');
  const r = i.rec, text = storeName === 'visits' ? r.general?.notes : storeName === 'findings' ? r.observation : storeName === 'photos' ? r.caption : r.text, kids = T.relatedTo([i], data), when = whenOf(storeName, r);
  const el = mount(`<section class="vc-card vc-card--pending" data-deleted="${esc(storeName)}"><div class="vc-card__head"><div style="min-width:0"><p class="vc-eyebrow">En la papelera</p><h1>${esc(storeName === 'followups' ? KIND[r.kind]?.label || 'Registro' : nameOf(storeName, r))}</h1></div><span class="vc-item__ic">${icon(ICON[storeName](r))}</span></div>
      <p>Este registro se eliminó. Sus datos, su historial y sus archivos siguen guardados.</p>
      <dl class="vc-agro" style="margin-top:10px"><div><dt>Lugar</dt><dd>${esc(place(storeName, r))}</dd></div><div><dt>Fecha del registro</dt><dd>${fdt(when)}</dd></div><div><dt>Eliminado</dt><dd>${fdt(T.deletedAtOf(r))}</dd></div><div><dt>Por</dt><dd>${esc(r.deletedBy || 'No consta')}</dd></div>${r.deleteReason ? `<div><dt>Motivo</dt><dd>${esc(r.deleteReason)}</dd></div>` : ''}</dl>
      ${storeName === 'photos' ? `<div class="vc-del__photo">${thumb(r)}</div>` : ''}${text ? isLong(text) ? longText(text, {label: 'Texto'}) : `<p style="margin-top:10px">${esc(text)}</p>` : ''}
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--primary" type="button" data-recover-one>${icon('undo')}Recuperar</button><a class="vc-btn" href="#/papelera">${icon('trash')}Papelera</a></div></section>
    ${kids.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('seguimiento')}Asociados que siguen vigentes <span class="vc-count">${kids.length}</span></h2></div><div class="vc-list">${kids.slice(0, 60).map(k => `<a class="vc-item" href="#/${ROUTE[k.store]}/${esc(k.rec.id)}"><span class="vc-item__ic">${icon(ICON[k.store](k.rec))}</span><span class="vc-item__body"><span class="vc-item__title">${esc(nameOf(k.store, k.rec))}</span><span class="vc-item__sub">${esc(place(k.store, k.rec))}</span></span>${icon('chevron')}</a>`).join('')}</div>${kids.length > 60 ? `<p class="vc-muted vc-small">… y ${kids.length - 60} más.</p>` : ''}</section>` : ''}`);
  if (storeName === 'photos') hydrateGallery(el, [r]);
  el.addEventListener('click', async e => { const b = e.target.closest('[data-recover-one]'); if (b) await once('recuperar-ficha', () => openRecover([{store: storeName, id}]), b); });
}

/* ---------- Selección múltiple ----------
   Funciona sobre las listas existentes: en modo selección, tocar una fila la marca en lugar de abrirla. La clave sale de su
   enlace. Lo elegido se conserva al cambiar filtros (y se dice cuántos no están a la vista). */
const STORE_OF = Object.fromEntries(Object.entries(ROUTE).map(([s, r]) => [r, s]));
const refOf = a => { const m = (a.getAttribute('href') || a.dataset.href || '').match(/^#\/(visita|hallazgo|seguimiento|evidencia)\/([^/?]+)/); return m ? {store: STORE_OF[m[1]], id: m[2], key: `${STORE_OF[m[1]]}:${m[2]}`} : null; };
export const selectButton = '<button class="vc-btn vc-btn--sm" type="button" data-sel-start aria-pressed="false">Seleccionar</button>';
/**
 * `el`: la vista · `list()`: el contenedor de filas · `records()`: [{store, rec}] de la pantalla, para señalar parecidos ·
 * `action`: {label, icon, danger, run(refs)} · `start`/`keep`: selección que se retoma al repintar.
 */
export function bindSelection(el, {list, records = () => [], action, extra = [], kept = null, similar = true}) {
  const chosen = new Map(kept?.chosen || []); let on = !!kept?.on, only = !!kept?.only, alike = new Set();
  const bar = document.createElement('div'); bar.className = 'vc-selbar'; bar.hidden = true; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Selección'); el.append(bar);
  // El espacio al pie de la lista sale del alto real de la barra: así la última fila nunca queda tapada, tenga los botones que tenga.
  const fit = () => { if (bar.isConnected && !bar.hidden) document.body.style.setProperty('--selbar-h', bar.offsetHeight + 'px'); };
  new ResizeObserver(fit).observe(bar);
  const rows = () => $$('a[href]', list()).map(a => ({a, ref: refOf(a)})).filter(x => x.ref), shown = () => rows().filter(x => !x.a.hidden && !x.a.closest('[hidden]'));
  const paint = () => {
    el.classList.toggle('is-selecting', on); document.body.classList.toggle('vc-has-selbar', on); const btn = $('[data-sel-start]', el); if (btn) { btn.setAttribute('aria-pressed', String(on)); btn.textContent = on ? 'Listo' : 'Seleccionar'; }
    if (on) alike = similar ? T.similarKeys(records()) : new Set(); if (only && !alike.size) only = false;
    for (const {a, ref} of rows()) {
      const sel = on && chosen.has(ref.key); a.classList.toggle('is-chosen', sel); a.classList.toggle('is-alike', on && alike.has(ref.key)); a.hidden = on && only && !alike.has(ref.key);
      if (on) { a.setAttribute('role', 'checkbox'); a.setAttribute('aria-checked', String(sel)); } else { a.removeAttribute('role'); a.removeAttribute('aria-checked'); }
    }
    bar.hidden = !on; if (!on) return;
    const vis = shown(), hidden = [...chosen.keys()].filter(k => !vis.some(x => x.ref.key === k)).length, all = vis.length > 0 && vis.every(x => chosen.has(x.ref.key)), nv = new Set(vis.map(x => x.ref.key)).size;   // una foto puede salir en dos bloques
    bar.innerHTML = `<p role="status"><b data-sel-n>${chosen.size}</b> ${chosen.size === 1 ? 'elegido' : 'elegidos'}${hidden ? ` <span data-sel-hidden>· ${hidden} no ${hidden === 1 ? 'está' : 'están'} a la vista</span>` : ''}</p>
      <div class="vc-selbar__links"><button class="vc-link" type="button" data-sel-all>${all ? 'Quitar todos' : `Elegir ${nv === 1 ? 'el visible' : `los ${nv} visibles`}`}</button>${alike.size ? `<button class="vc-link" type="button" data-sel-alike aria-pressed="${only}">${only ? 'Ver todos' : `Ver parecidos (${alike.size})`}</button>` : ''}</div>
      <div class="vc-selbar__acts"><button class="vc-btn vc-btn--sm" type="button" data-sel-end>Cancelar</button>${extra.map((x, i) => `<button class="vc-btn vc-btn--sm" type="button" data-sel-extra="${i}" ${chosen.size ? '' : 'disabled'}>${icon(x.icon)}${esc(x.label)}</button>`).join('')}<button class="vc-btn vc-btn--sm ${action.danger ? 'vc-btn--danger' : 'vc-btn--primary'}" type="button" data-sel-run ${chosen.size ? '' : 'disabled'}>${icon(action.icon)}${esc(action.label)}</button></div>${only ? '<p class="vc-small vc-muted">Mismo tipo, finca, suerte y texto con minutos de diferencia, o la misma foto. Revisá cuál conservar: la app no elige por vos.</p>' : ''}`;
    fit();   // al mostrarla, sin esperar el aviso del navegador
  };
  const stop = () => { on = only = false; chosen.clear(); paint(); };
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-sel-start]')) { if (on) stop(); else { on = true; paint(); } return; }
    if (!on) return;
    if (e.target.closest('[data-sel-end]')) { stop(); return; }
    if (e.target.closest('[data-sel-alike]')) { only = !only; paint(); return; }
    if (e.target.closest('[data-sel-all]')) { const vis = shown(), all = vis.every(x => chosen.has(x.ref.key)); for (const {ref} of vis) all ? chosen.delete(ref.key) : chosen.set(ref.key, {store: ref.store, id: ref.id}); paint(); return; }
    const x = e.target.closest('[data-sel-extra]'); if (x) { if (chosen.size) await once('seleccion', () => extra[+x.dataset.selExtra].run([...chosen.values()], async () => { stop(); await refresh(); }), x); return; }
    const b = e.target.closest('[data-sel-run]'); if (b) { if (chosen.size) await once('seleccion', async () => { await action.run([...chosen.values()], async () => { stop(); await refresh(); }); }, b); return; }
  });
  // En modo selección la lista no navega: la fila se marca (captura: antes que los demás manejadores de la pantalla).
  el.addEventListener('click', e => {
    if (!on || !list()?.contains(e.target)) return; const a = e.target.closest('a[href]'), ref = a && refOf(a); if (!a && !e.target.closest('button')) return;
    e.preventDefault(); e.stopPropagation(); if (!ref) return; chosen.has(ref.key) ? chosen.delete(ref.key) : chosen.set(ref.key, {store: ref.store, id: ref.id}); paint();
  }, true);
  el.addEventListener('keydown', e => { if (on && e.key === ' ' && e.target.matches?.('a[role="checkbox"]')) { e.preventDefault(); e.target.click(); } });
  view.cleanup.push(() => document.body.classList.remove('vc-has-selbar'));
  paint();
  return {paint, state: () => on ? {on, only, chosen: [...chosen]} : null};
}
/** Selección guardada al repintar la misma pantalla (llegó una sincronización): se retoma. En una entrada nueva, no. */
export const keptSelection = kept => isRepaint() && kept?.sel ? kept.sel : null;
export const removeAction = {label: 'Eliminar', icon: 'trash', danger: true, run: (refs, after) => openRemove(refs, {after})};

/* ---------- Papelera ---------- */
const TYPES = [['', 'Todo'], ['visits', 'Visitas'], ['findings', 'Hallazgos'], ['recomendacion', 'Recomendaciones'], ['solicitud', 'Solicitudes'], ['compromiso', 'Compromisos'], ['atencion', 'Atenciones'], ['photos', 'Fotos'], ['documents', 'Documentos']];
const typeOf = x => x.store === 'followups' ? x.rec.kind : x.store;
/** Documentos retirados que este usuario puede ver. */
async function removedDocs() { const key = await D.identityKey(); return (await store.all('documents')).filter(d => d.removedAt && docContentVisible(d, key)); }
export async function trashCount() { const d = await M.deletedRecords(); return Object.values(d).reduce((n, l) => n + l.length, 0) + (await removedDocs().catch(() => [])).length; }
export async function viewTrash(params) {
  let del, docs, all; try { [del, docs, all] = await Promise.all([M.deletedRecords(), removedDocs(), M.allData()]); } catch (e) { mount(errorCard('No se pudo leer la papelera', e)); return; }
  const items = [...['visits', 'findings', 'followups', 'photos'].flatMap(s => del[s].map(rec => ({store: s, rec, at: T.deletedAtOf(rec) || ''}))), ...docs.map(rec => ({store: 'documents', rec, at: rec.removedAt}))].sort((a, b) => b.at.localeCompare(a.at));
  let t = params.get('t') || '', farm = '', since = '', q = ''; const kept = recallView('papelera', {explicit: params.has('t')}); if (kept) ({t, farm, since, q} = {t, farm, since, q, ...kept});
  let sel = null; keepView('papelera', () => ({t, farm, since, q, sel: sel?.state() || null}));
  const farms = [...new Map(items.map(x => [E.codeOf(x.rec) || '', x.rec.producer?.name || x.rec.producerName || 'Sin finca'])).entries()].sort((a, b) => a[1].localeCompare(b[1])); if (farm && !farms.some(([c]) => (c || '-') === farm)) farm = '';
  const n = k => items.filter(x => !k || typeOf(x) === k).length;
  const el = mount(`<section class="vc-card vc-pagehead"><div class="vc-card__head"><div><h1>Papelera</h1><p class="vc-muted">Lo que eliminaste sigue guardado y se puede recuperar</p></div>${items.length ? selectButton : ''}</div>
      <p class="vc-note" data-trash-note>${icon('info')}<span>La papelera <strong>no libera espacio</strong>: las fotografías originales y sus copias en la nube se conservan. Nada se borra solo ni vence.</span></p>
      ${items.length ? `<nav class="vc-tabs" role="tablist" style="margin-top:10px">${TYPES.filter(([k]) => !k || n(k) || k === t).map(([k, l]) => `<button type="button" role="tab" data-tt="${k}" aria-selected="${k === t}">${l}<span class="vc-tabs__n">${n(k)}</span></button>`).join('')}</nav>
      <div class="vc-toolbar vc-toolbar--wrap" style="margin-top:10px"><label class="vc-search">${icon('search')}<input class="vc-input" type="search" data-tq placeholder="Texto, productor o motivo"></label>
        <select class="vc-input vc-input--pill" data-tf aria-label="Finca"><option value="*">Todas las fincas</option>${farms.map(([c, l]) => `<option value="${esc(c)}">${esc(l)}</option>`).join('')}</select>
        <label class="vc-field vc-field--inline"><span>Eliminados desde</span><input type="date" class="vc-input vc-input--pill" data-ts></label></div>` : ''}</section>
    <section class="vc-card"><div class="vc-list" data-trash></div></section>`);
  const render = () => {
    const show = items.filter(x => (!t || typeOf(x) === t) && (!farm || (E.codeOf(x.rec) || '') === (farm === '-' ? '' : farm)) && (!since || civilDate(x.at) >= since)
      && (!q || [x.store === 'documents' ? x.rec.title : nameOf(x.store, x.rec), x.rec.text, x.rec.observation, x.rec.caption, x.rec.producer?.name, x.rec.producerName, x.rec.deleteReason, x.rec.deletedBy].join(' ').toLowerCase().includes(q.toLowerCase())));
    $('[data-trash]', el).innerHTML = show.map(x => x.store === 'documents' ? `<div class="vc-item" data-trash-doc="${esc(x.rec.id)}"><span class="vc-item__ic">${icon('folder')}</span><span class="vc-item__body"><span class="vc-item__title">${esc(x.rec.title || 'Documento')}</span><span class="vc-item__sub">${esc(D.docType(x.rec.docType).label)} · ${esc(x.rec.producer?.name || '')}</span><span class="vc-item__sub">Retirado el ${fdt(x.at)}${x.rec.removedBy ? ' · ' + esc(x.rec.removedBy) : ''}</span></span><button class="vc-btn vc-btn--sm" type="button" data-doc-back="${esc(x.rec.id)}">Recuperar</button></div>`
      : `<a class="vc-item" href="#/${ROUTE[x.store]}/${esc(x.rec.id)}"><span class="vc-item__ic">${x.store === 'photos' && (x.rec.thumb || x.rec.blob) ? thumb(x.rec) : icon(ICON[x.store](x.rec))}</span><span class="vc-item__body"><span class="vc-item__title vc-item__title--wrap">${esc(nameOf(x.store, x.rec))}</span><span class="vc-item__sub">${esc(place(x.store, x.rec))}</span><span class="vc-item__sub vc-item__sub--wrap" data-trash-who>Eliminado el ${esc(whoText(x.rec))}</span></span>${icon('chevron')}</a>`).join('')
      || `<p class="vc-empty">${items.length ? 'Nada con estos filtros.' : 'La papelera está vacía.'}</p>`;
    hydrateGallery($('[data-trash]', el), show.filter(x => x.store === 'photos').map(x => x.rec)); sel?.paint(); replaceUrl('#/papelera' + (t ? '?t=' + t : ''));
  };
  if (items.length) { $('[data-tq]', el).value = q; $('[data-ts]', el).value = since; $('[data-tf]', el).value = farm === '-' ? '' : farm || '*'; }
  sel = bindSelection(el, {list: () => $('[data-trash]', el), similar: false, kept: keptSelection(kept), action: {label: 'Recuperar', icon: 'undo', run: (refs, after) => openRecover(refs, {after})}}); render();
  el.addEventListener('input', e => { if (e.target.matches('[data-tq]')) { q = e.target.value; render(); } });
  el.addEventListener('change', e => { if (e.target.matches('[data-tf]')) { farm = e.target.value === '*' ? '' : e.target.value || '-'; render(); } if (e.target.matches('[data-ts]')) { since = e.target.value; render(); } });
  el.addEventListener('click', async e => {
    const tb = e.target.closest('[data-tt]'); if (tb) { t = tb.dataset.tt; $$('[data-tt]', el).forEach(x => x.setAttribute('aria-selected', String(x === tb))); render(); }
    const d = e.target.closest('[data-doc-back]'); if (d) await once('doc:' + d.dataset.docBack, async () => { await D.restoreDocument(d.dataset.docBack); toast('Documento recuperado'); await refresh(); }, d);
  });
}
