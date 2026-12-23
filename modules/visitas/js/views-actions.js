/* Acciones de un registro desde cualquier pantalla (UX05 1.15.0). El mismo menú en listas, fichas, formularios y visor:
   editar, abrir, vincular, corregir ubicación, copiar y eliminar, sin tener que buscar primero la ficha. Las reglas no
   cambian: editar, mover, vincular y eliminar son las mismas operaciones de siempre. */
import {icon} from './icons.js';
import {$, esc, toast, sheet} from './ui.js';
import * as M from './model.js';
import * as E from './edits.js';
import * as L from './relations.js';
import * as R from './rules.js';
import {KIND, category, stateOf} from './catalog.js';
import {nameOf, openLocation} from './views-edit.js';
import {openRemove} from './views-trash.js';
import {relatedHtml, bindRelated} from './views-links.js';
import {once} from './drafts.js';
import {copyText} from './texts.js';
import {view, refresh} from './views-main.js';

export const RECORD_ROUTE = {visits: 'visita', findings: 'hallazgo', followups: 'seguimiento', photos: 'evidencia'};
const WHAT = {visits: () => 'visita', findings: () => 'hallazgo', followups: r => (KIND[r.kind]?.label || 'registro').toLowerCase(), photos: () => 'foto'};
const ICON = {visits: () => 'calendar', findings: r => category(r.category).icon, followups: r => KIND[r.kind]?.icon || 'seguimiento', photos: () => 'camera'};
export const editHref = (s, id) => s === 'followups' ? '#/editar/' + id : s === 'findings' ? '#/registrar?hallazgo=' + id : s === 'visits' ? '#/visita/' + id : '#/evidencia/' + id;
const EDIT_SUB = {visits: 'Observaciones, fecha y técnico', findings: 'Observación, diagnóstico, categoría y detalles', followups: 'Texto, prioridad, responsable y fechas', photos: 'Comentario y categoría'};
const placeOf = (s, r) => { const p = r.producer || (r.producerCode ? {name: r.producerName} : null); return p ? E.placeOf(p, E.lotsOf(s, r)) : s === 'followups' && r.kind === 'atencion' ? 'General (sin finca)' : 'Sin identificar'; };
const textOf = (s, r) => String((s === 'visits' ? r.general?.notes : s === 'findings' ? r.observation : s === 'photos' ? r.caption : r.text) || '');

/** Vínculos de un registro: a qué pertenece y qué tiene. El mismo bloque «Relacionados» de las fichas. */
export async function openLinks(storeName, id, after = refresh) {
  const s = sheet('<div data-links-box></div>', {title: 'Vínculos', wide: true}), box = $('[data-links-box]', s.body);
  const paint = async () => {
    const data = await M.allData(), r = data[storeName].find(x => x.id === id); if (!r || !R.isLive(r)) { s.close(); return; }
    const by = (st, f) => r[f] ? data[st].find(x => x.id === r[f]) || null : null, visit = by('visits', 'visitId'), finding = by('findings', 'findingId');
    const links = storeName === 'visits' ? null : storeName === 'findings' ? {visit} : storeName === 'photos' ? {visit, finding, followup: by('followups', 'followupId'), allowFinding: true, allowFollowup: true}
      : {visit, finding, attention: by('followups', 'attentionId'), allowFinding: r.kind !== 'atencion', allowAttention: r.kind !== 'atencion'};
    const counts = Object.fromEntries(L.groupsOf(storeName, r).map(g => [L.groupId(g), L.linkedIn(g, r, data).length]));
    box.innerHTML = `<p><b>${esc(nameOf(storeName, r))}</b><br><span class="vc-muted vc-small">${esc(placeOf(storeName, r))}</span></p>${M.producerOf(r) ? relatedHtml(storeName, r, {links, counts}) : '<p class="vc-note">Primero indicá la hacienda: solo se vinculan registros del mismo productor.</p>'}<div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-close>Listo</button></div>`;
  };
  bindRelated(box, storeName, {id}, async () => { await after(); if (s.host.isConnected) await paint(); });
  await paint();
}

/** Menú de un registro. `after`: qué pintar cuando cambia (por defecto, la misma pantalla). `leaving`: antes de navegar. */
export async function openRecordMenu(storeName, id, {after = refresh, leaving = null} = {}) {
  let r; try { r = await M.getLive(storeName, id); } catch { location.hash = `#/${RECORD_ROUTE[storeName]}/${id}`; return; }   // en la papelera: su ficha permite recuperarlo
  const what = WHAT[storeName](r), text = textOf(storeName, r), known = !!M.producerOf(r), here = location.hash.replace(/\?.*/, '') === `#/${RECORD_ROUTE[storeName]}/${id}`;
  const item = (a, ic, label, sub, cls = '') => `<button class="vc-item ${cls}" type="button" data-menu="${a}"><span class="vc-item__ic">${icon(ic)}</span><span class="vc-item__body"><span class="vc-item__title">${label}</span>${sub ? `<span class="vc-item__sub vc-item__sub--wrap">${sub}</span>` : ''}</span></button>`;
  const s = sheet(`<div class="vc-recmenu" data-menu-of="${esc(storeName)}:${esc(id)}"><div class="vc-recmenu__head"><span class="vc-item__ic">${icon(ICON[storeName](r))}</span><span><b>${esc(nameOf(storeName, r))}</b><small>${esc([placeOf(storeName, r), storeName === 'followups' && r.kind !== 'atencion' ? stateOf(r.kind, r.state) : ''].filter(Boolean).join(' · '))}</small></span></div>
    <div class="vc-list">${item('edit', 'edit', `Editar ${what}`, EDIT_SUB[storeName])}${here ? '' : item('open', 'info', 'Abrir la ficha', storeName === 'followups' ? 'Estado, fotos, documentos e historial' : 'Detalle, fotos e historial')}
      ${storeName === 'photos' && r.blob ? item('label', 'share', 'Etiquetar y compartir', 'Elegir los datos, dibujar y enviar') + item('draw', 'edit', 'Dibujar sobre la foto', 'Flecha, círculo, trazo o texto. El original no cambia') : ''}
      ${item('links', 'seguimiento', 'Vincular', 'Con una visita, un hallazgo u otros registros del productor')}${known ? item('move', 'pin', storeName === 'visits' ? 'Cambiar suertes o finca' : 'Corregir ubicación', 'Finca y suerte. No cambia la lectura del GPS') : ''}
      ${text ? item('copy', 'clipboard', 'Copiar el texto', '') : ''}${item('remove', 'trash', `Eliminar ${what}`, 'Va a la papelera: se puede recuperar', 'vc-item--danger')}</div></div>`, {title: 'Opciones'});
  s.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-menu]'); if (!b) return; const a = b.dataset.menu;
    await once('menu:' + id, async () => {
      if (a === 'copy') { await copyText(text); return; }
      s.close();
      if (a === 'edit' || a === 'open') { leaving?.(); location.hash = a === 'edit' ? editHref(storeName, id) : `#/${RECORD_ROUTE[storeName]}/${id}`; return; }
      try { await view.flush?.(); } catch (err) { toast('Hay cambios sin guardar: ' + err.message, {kind: 'error'}); return; }
      if (a === 'label') await (await import('./views-label.js')).openLabel(id, {after});
      else if (a === 'draw') { if (await (await import('./views-draw.js')).openDraw(id)) await after(); }
      else if (a === 'links') await openLinks(storeName, id, after);
      else if (a === 'move') await openLocation(storeName, id, after);
      else if (a === 'remove') { leaving?.(); await openRemove([{store: storeName, id}], {after}); }
    }, b);
  });
}

/** Un solo manejador para toda la app: cualquier control con `data-rec-menu` o `data-rec-del` = «almacén:id». */
export function initRecordActions() {
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-rec-menu],[data-rec-del]'); if (!b || e.defaultPrevented) return;
    e.preventDefault(); const [storeName, id] = (b.dataset.recMenu || b.dataset.recDel).split(':');
    void once('accion:' + id, () => b.dataset.recMenu ? openRecordMenu(storeName, id) : openRemove([{store: storeName, id}]), b);
  });
}
