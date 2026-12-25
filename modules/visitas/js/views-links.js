/* Bloque «Relacionados» y selector de registros existentes (UX05 F2.2). Las reglas están en relations.js. */
import {icon} from './icons.js';
import {$, esc, fdt, toast, sheet, askBox, confirmBox} from './ui.js';
import * as M from './model.js';
import * as E from './edits.js';
import * as L from './relations.js';
import {category, KIND, stateOf} from './catalog.js';
import {linksHtml, hydrateGallery} from './components.js';
import {nameOf, openLocation} from './views-edit.js';
import {once} from './drafts.js';

const ICON = {visits: () => 'calendar', findings: r => category(r.category).icon, followups: r => KIND[r.kind]?.icon || 'seguimiento', photos: () => 'camera'};
const PAGE = 40, num = k => k.split('|')[1], lots = list => `${list.length > 1 ? 'las suertes' : 'la suerte'} ${list.map(num).join(', ')}`;
const textOf = (s, r) => s === 'visits' ? r.general?.notes : s === 'findings' ? r.observation : s === 'photos' ? r.caption : r.text;
/** Fila de un registro para elegir: qué es, dónde, cuándo, cómo empieza su texto y a qué pertenece ahora. */
export function rowOf(s, r, {field = null, targetId = null, data = {}} = {}) {
  const p = r.producer || (r.producerCode ? {name: r.producerName} : null), t = s === 'followups' ? '' : textOf(s, r) || '', cur = field && r[field] && r[field] !== targetId ? (data[L.PARENT_STORE[field]] || []).find(x => x.id === r[field]) : null;
  const sub = [p ? E.placeOf(p, E.lotsOf(s, r)) : 'Sin identificar', fdt(L.dateOf(s, r)), s === 'visits' ? (r.status === 'abierta' ? 'En curso' : 'Cerrada') : s === 'followups' ? stateOf(r.kind, r.state) : ''].filter(Boolean).join(' · ');
  return {key: `${s}:${r.id}`, store: s, rec: r, title: nameOf(s, r), sub, text: t.length > 90 ? t.slice(0, 90) + '…' : t, moves: !!cur, note: cur ? `Ahora en: ${nameOf(L.PARENT_STORE[field], cur)}` : '', hay: [nameOf(s, r), sub, textOf(s, r), r.author?.name || r.author].join(' ')};
}
/**
 * Elegir registros existentes, con búsqueda sobre TODOS (no solo los que caben en pantalla). Uno o varios.
 * Devuelve las filas elegidas, o null si se cierra.
 */
export function pickSheet({title, rows, multi = false, action = 'Agregar', danger = false, intro = ''}) {
  return new Promise(resolve => {
    const chosen = new Map(); let q = '', shown = PAGE, finished = false; const done = v => { if (!finished) { finished = true; resolve(v); } };
    const s = sheet(`<div class="vc-form vc-pick" data-picker>${intro ? `<p class="vc-muted vc-small">${intro}</p>` : ''}<label class="vc-search">${icon('search')}<input class="vc-input" type="search" data-pick-q placeholder="Tipo, texto, suerte, fecha…" aria-label="Buscar registros"></label>
      <p class="vc-muted vc-small" role="status" tabindex="-1" data-autofocus data-pick-n></p><div class="vc-pick__list" data-pick-list></div>${multi ? `<div class="vc-pick__foot"><p class="vc-small" data-pick-sum></p><div class="vc-row-actions"><button class="vc-btn" type="button" data-close>Cancelar</button><button class="vc-btn ${danger ? 'vc-btn--danger' : 'vc-btn--primary'}" type="button" data-pick-ok disabled></button></div></div>` : ''}</div>`, {title, wide: true, onClose: () => done(null)});
    const pic = x => `<span class="vc-item__ic">${x.store === 'photos' && (x.rec.thumb || x.rec.blob) ? `<img alt="" data-src-photo="${esc(x.rec.id)}">` : icon(ICON[x.store](x.rec))}</span>`;
    const body = x => `<span class="vc-item__body"><span class="vc-item__title vc-item__title--wrap">${esc(x.title)}</span><span class="vc-item__sub vc-item__sub--wrap">${esc(x.sub)}</span>${x.text ? `<span class="vc-item__sub vc-item__sub--wrap">«${esc(x.text)}»</span>` : ''}${x.note ? `<span class="vc-item__sub vc-item__sub--wrap vc-warn-text">${esc(x.note)}</span>` : ''}</span>`;
    const foot = () => { if (!multi) return; const n = chosen.size, mv = [...chosen.values()].filter(x => x.moves).length, b = $('[data-pick-ok]', s.body); b.disabled = !n; b.textContent = n ? `${action} ${n}` : action; $('[data-pick-sum]', s.body).textContent = n ? `${n} ${n === 1 ? 'elegido' : 'elegidos'}${mv ? ` · ${mv} ${mv === 1 ? 'deja' : 'dejan'} el vínculo que ${mv === 1 ? 'tiene' : 'tienen'} ahora` : ''}` : 'Marcá uno o varios.'; };
    const paint = () => {
      const hit = rows.filter(x => L.matches(x.hay, q)), page = hit.slice(0, shown);
      $('[data-pick-n]', s.body).textContent = hit.length === rows.length ? `${rows.length} ${rows.length === 1 ? 'registro' : 'registros'}` : `${hit.length} de ${rows.length} registros`;
      $('[data-pick-list]', s.body).innerHTML = (page.map(x => multi ? `<label class="vc-item vc-pick__row"><input type="checkbox" data-pick-check="${esc(x.key)}" ${chosen.has(x.key) ? 'checked' : ''}>${pic(x)}${body(x)}</label>` : `<button class="vc-item" type="button" data-pick="${esc(x.rec.id)}">${pic(x)}${body(x)}</button>`).join('')
        || '<p class="vc-empty">Ningún registro coincide con la búsqueda.</p>') + (hit.length > page.length ? `<button class="vc-btn vc-btn--block" type="button" data-pick-more>Mostrar más (faltan ${hit.length - page.length})</button>` : '');
      hydrateGallery(s.body, page.filter(x => x.store === 'photos').map(x => x.rec)); foot();
    };
    s.body.addEventListener('input', e => { if (e.target.matches('[data-pick-q]')) { q = e.target.value; shown = PAGE; paint(); } });
    s.body.addEventListener('change', e => { const k = e.target.dataset?.pickCheck; if (!k) return; e.target.checked ? chosen.set(k, rows.find(x => x.key === k)) : chosen.delete(k); foot(); });
    s.body.addEventListener('click', e => {
      if (e.target.closest('[data-pick-more]')) { shown += PAGE; paint(); return; }
      const b = e.target.closest('[data-pick]'); if (b) { s.dismiss(); done([rows.find(x => x.rec.id === b.dataset.pick)]); return; }
      if (e.target.closest('[data-pick-ok]') && chosen.size) { s.dismiss(); done([...chosen.values()]); }
    });
    paint();
  });
}
/** Suertes que no coinciden: se pregunta siempre. Devuelve 'link', 'extend', o null (no vincular). */
async function askLots(items, targetStore, target) {
  const off = items.map(i => ({...i, gap: L.lotGap(i.store, i.rec, targetStore, target)})).filter(i => i.gap.length); if (!off.length) return 'link';
  const all = [...new Set(off.flatMap(i => i.gap))].sort(), one = off.length === 1, theirs = E.lotsOf(targetStore, target);
  const pick = await askBox(`<p>${one ? `«${esc(nameOf(off[0].store, off[0].rec))}» está en ${lots(off[0].gap)}` : `${off.length} registros están en otras suertes (${all.map(num).join(', ')})`} y «${esc(nameOf(targetStore, target))}» es de ${lots(theirs)}.</p>`, [
    ...(targetStore === 'visits' ? [{id: 'extend', label: `Agregar ${lots(all)} a la visita y vincular`, sub: 'La visita queda con todas sus suertes', kind: 'primary'}] : []),
    {id: 'link', label: 'Vincular igual', sub: 'Cada registro conserva su suerte'}, ...(items.length === 1 ? [{id: 'fix', label: 'Corregir la suerte del registro', sub: 'Abre la corrección; después lo podés vincular'}] : [])], {title: 'Las suertes no coinciden'});
  if (pick === 'fix') { await openLocation(off[0].store, off[0].rec.id); return null; }
  return pick;
}
const undoToast = (text, field, items, after, kept = '') => toast(text, {ms: 9000, actions: [{label: 'Deshacer', run: async () => { try { await M.relink(field, items); toast('Vínculos como estaban' + kept); } catch (err) { toast(err.message, {kind: 'error'}); } await after(); }}]});
async function attach(items, field, targetStore, target, after) {
  const how = await askLots(items, targetStore, target); if (!how) return;
  const r = await M.linkMany(items.map(i => ({store: i.store, id: i.rec.id})), field, target.id, {extend: how === 'extend'}); await after();
  if (!r.items.length) { toast('Ya estaba vinculado'); return; }
  undoToast((r.items.length === 1 ? 'Vinculado' : `${r.items.length} registros vinculados`) + (r.extended.length ? ` · la visita suma ${lots(r.extended)}` : ''), field, r.items, after, r.extended.length ? ` · la visita conserva ${lots(r.extended)}` : '');
}

/** Vincula varias fotos del mismo productor a un registro existente. */
export async function linkPhotos(ids, field, after) {
  const data = await M.allData(), recs = ids.map(id => data.photos.find(p => p.id === id)).filter(Boolean), s = L.PARENT_STORE[field];
  const list = L.parentsFor(field, recs[0], data).filter(t => recs.every(r => L.parentsFor(field, r, data).includes(t) || r[field] === t.id)); if (!list.length) { toast('No hay un registro de ese tipo que sirva para todas las fotos elegidas (deben ser del mismo productor).', {ms: 6000}); return; }
  const got = await pickSheet({title: TITLES[field], rows: list.map(t => rowOf(s, t))}); if (got) await attach(recs.map(rec => ({store: 'photos', rec})), field, s, got[0].rec, after);
}

/* ---------- Bloque «Relacionados» ---------- */
/** Igual en todas las fichas: a qué pertenece (ver, cambiar, quitar) y qué tiene (ver, agregar, quitar). `links`: lo que
 *  recibe linksHtml · `counts`: {«almacén:campo»: cantidad}. */
export function relatedHtml(storeName, rec, {links = null, counts = {}} = {}) {
  const rows = L.groupsOf(storeName, rec).map(g => { const k = L.groupId(g), n = counts[k] || 0;
    return `<div class="vc-linkrow" data-rel="${k}"><span class="vc-muted vc-small">${g.title}</span><b data-rel-n>${n}</b><button class="vc-btn vc-btn--sm" type="button" data-rel-add="${k}">${icon('plus')}Agregar existente</button>${n ? `<button class="vc-btn vc-btn--sm" type="button" data-rel-cut="${k}">Quitar vínculo</button>` : ''}</div>`; }).join('');
  return `<div class="vc-rel" data-related><p class="vc-label">Relacionados</p>${links ? linksHtml(links) : ''}${rows ? `<div class="vc-links">${rows}</div>` : ''}</div>`;
}
const TITLES = {visitId: 'Vincular a una visita', findingId: 'Vincular a un hallazgo', attentionId: 'Vincular a una atención', followupId: 'Vincular a un seguimiento'};
/** Acciones del bloque. El registro se vuelve a leer al tocar: la pantalla puede llevar rato abierta. */
export function bindRelated(el, storeName, rec, after) {
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-link],[data-unlink],[data-rel-add],[data-rel-cut]'); if (!b) return; const d = b.dataset;
    await once('vinculos:' + rec.id, async () => {
      try {
        const data = await M.allData(), cur = data[storeName].find(r => r.id === rec.id); if (!cur) return;
        if (d.unlink) { if (!await confirmBox('¿Quitar este vínculo? El registro se conserva con su contexto.')) return; const r = await M.linkMany([{store: storeName, id: rec.id}], d.unlink, null); await after(); if (r.items.length) undoToast('Vínculo retirado', d.unlink, r.items, after); return; }
        if (d.link) {
          const s = L.PARENT_STORE[d.link], list = L.parentsFor(d.link, cur, data); if (!list.length) { toast('No hay registros del mismo productor para vincular.'); return; }
          const got = await pickSheet({title: TITLES[d.link], rows: list.map(t => rowOf(s, t))}); if (got) await attach([{store: storeName, rec: cur}], d.link, s, got[0].rec, after); return;
        }
        const g = L.groupsOf(storeName, cur).find(g => L.groupId(g) === (d.relAdd || d.relCut)); if (!g) return;
        if (d.relAdd) {
          const list = L.candidatesFor(g, storeName, cur, data); if (!list.length) { toast(`No hay ${g.title.toLowerCase()} del mismo productor para agregar.`); return; }
          const got = await pickSheet({title: 'Agregar · ' + g.title, multi: true, action: 'Agregar', rows: list.map(r => rowOf(g.store, r, {field: g.field, targetId: rec.id, data})), intro: 'Registros ya guardados de este productor. No se copian: solo cambia a qué pertenecen.'}); if (got) await attach(got, g.field, storeName, cur, after); return;
        }
        const got = await pickSheet({title: 'Quitar vínculo · ' + g.title, multi: true, action: 'Quitar', rows: L.linkedIn(g, cur, data).map(r => rowOf(g.store, r)), intro: 'Los registros no se eliminan: dejan de pertenecer a esta ficha.'}); if (!got) return;
        const r = await M.linkMany(got.map(i => ({store: i.store, id: i.rec.id})), g.field, null); await after(); undoToast(r.items.length === 1 ? 'Vínculo retirado' : `${r.items.length} vínculos retirados`, g.field, r.items, after);
      } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); }
    }, b);
  });
}
