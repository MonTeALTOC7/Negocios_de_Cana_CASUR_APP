/* Utilidades de interfaz de Visitas: escape, fechas dd-MMM-aaaa, avisos con acción (Deshacer), panel inferior,
   visor de fotos y descargas/compartir. Sin dependencias externas. */
import {icon} from './icons.js';
import {civilParts, civilInput, fromCivilInput} from './dates.js';
import {pushOverlay} from './nav.js';

export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
// Fechas y horas mostradas en la hora civil de Managua (dates.js), no en la zona del dispositivo.
const parse = v => civilParts(v);
export const fdate = v => { const d = parse(v); return d ? `${String(d.day).padStart(2, '0')}-${MONTHS[d.month - 1]}-${d.year}` : '—'; };
export const ftime = v => { const d = /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? null : parse(v); return d ? `${String(d.hour).padStart(2, '0')}:${String(d.minute).padStart(2, '0')}` : ''; };
export const fdt = v => !parse(v) ? '—' : ftime(v) ? `${fdate(v)} · ${ftime(v)}` : fdate(v);
export const fnum = (v, d = 2) => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('es-NI', {maximumFractionDigits: d});
export const fha = v => v === null || v === undefined ? '—' : `${fnum(v)} ha`;
export const fmb = b => b === null || b === undefined ? '—' : `${fnum(b / 1048576, 1)} MB`;
/** Valor de <input type="datetime-local"> en hora de Managua; `fromLocalInput` lo convierte de vuelta a ISO UTC. */
export const localInput = iso => civilInput(iso || new Date());
export const fromLocalInput = (value, previous = null) => !value ? null : previous && civilInput(previous) === value ? previous : fromCivilInput(value);
export const relTime = iso => { const s = Math.round((Date.now() - new Date(iso)) / 1000); return s < 60 ? 'hace instantes' : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : fdate(iso); };

/* ---------- Avisos ---------- */
let toastAt = 0; let toastTimer = null;
export function toast(text, {kind = 'info', actions = [], ms = 4200} = {}) {
  const t = $('#toast'); clearTimeout(toastTimer);
  t.dataset.kind = kind; t.innerHTML = `<span class="vc-toast__text">${esc(text)}</span>${actions.map((a, i) => `<button type="button" data-i="${i}">${esc(a.label)}</button>`).join('')}`;
  t.hidden = false; toastAt = Date.now();
  t.onclick = e => { const b = e.target.closest('button'); if (!b) return; t.hidden = true; clearTimeout(toastTimer); actions[+b.dataset.i].run(); };
  toastTimer = setTimeout(() => { t.hidden = true; }, actions.length ? Math.max(ms, 8000) : ms);
}

/** Al abrir otro formulario, un aviso ANTERIOR se retira: no debe tapar su botón Guardar. El recién mostrado se queda. */
export const dropOldToast = () => { const t = $('#toast'); if (t && !t.hidden && Date.now() - toastAt > 800) { t.hidden = true; clearTimeout(toastTimer); } };

/* ---------- Panel inferior (móvil) / diálogo (escritorio) ---------- */
/** Atrás (del teléfono o del navegador) cierra primero la hoja superior: cada una es una capa de nav.js. `close` es
    idempotente. `dismiss()` la quita sin llamar a `onClose` (la respuesta ya se dio). */
export function sheet(html, {title = '', onClose = null, wide = false} = {}) {
  const host = document.createElement('div'); host.className = 'vc-sheet' + (wide ? ' vc-sheet--wide' : '');
  host.innerHTML = `<div class="vc-sheet__scrim" data-close></div><section class="vc-sheet__panel" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="vc-sheet__head"><span class="vc-sheet__grip" aria-hidden="true"></span><h2>${esc(title)}</h2><button class="vc-icon-btn" type="button" data-close aria-label="Cerrar">${icon('x')}</button></header>
    <div class="vc-sheet__body">${html}</div></section>`;
  document.body.append(host); document.body.classList.add('vc-locked');
  let open = true; const release = pushOverlay(() => close(), host);
  const dismiss = () => { if (!open) return false; open = false; release(); host.remove(); if (!$('.vc-sheet')) document.body.classList.remove('vc-locked'); return true; };
  const close = () => { if (dismiss()) onClose?.(); };
  host.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  host.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  // Si la persona ya tocó un campo de la hoja, no se le quita: en un teléfono lento lo escrito caería en otro campo.
  setTimeout(() => host.contains(document.activeElement) || (host.querySelector('[data-autofocus]') || host.querySelector('input,select,textarea,button:not([data-close])'))?.focus?.({preventScroll: true}), 60);
  return {host, body: host.querySelector('.vc-sheet__body'), close, dismiss};
}
export function confirmBox(text, {ok = 'Aceptar', cancel = 'Cancelar', danger = false} = {}) {
  return new Promise(resolve => {
    const s = sheet(`<p>${esc(text)}</p><div class="vc-row-actions"><button class="vc-btn" type="button" data-r="0">${esc(cancel)}</button><button class="vc-btn ${danger ? 'vc-btn--danger' : 'vc-btn--primary'}" type="button" data-r="1">${esc(ok)}</button></div>`,
      {title: 'Confirmar', onClose: () => resolve(false)});
    s.body.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (!b) return; s.dismiss(); resolve(b.dataset.r === '1'); });
  });
}

/** Pregunta con varias respuestas. options: [{id, label, sub, kind}]. Resuelve el id elegido, o null al cerrar o volver. */
export function askBox(html, options, {title = 'Confirmar'} = {}) {
  return new Promise(resolve => {
    const s = sheet(`${html}<div class="vc-ask">${options.map(o => `<button class="vc-btn vc-btn--block ${o.kind ? 'vc-btn--' + o.kind : ''}" type="button" data-ask="${esc(o.id)}"><span>${esc(o.label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></button>`).join('')}</div>`, {title, onClose: () => resolve(null)});
    s.body.addEventListener('click', e => { const b = e.target.closest('[data-ask]'); if (!b) return; s.dismiss(); resolve(b.dataset.ask); });
  });
}

/* ---------- URLs de blobs con limpieza ---------- */
const urls = new Set();
export function blobUrl(blob) { const u = URL.createObjectURL(blob); urls.add(u); return u; }
export function releaseUrls() { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); }

/* ---------- Visor de fotos ---------- */
export function lightbox(items, start = 0, {onLabel = null, onShare = null, onDownload = null, describe = () => '', variants = null, menu = null} = {}) {
  let i = start, mode = 'original', labelUrl = null;
  const host = document.createElement('div'); host.className = 'vc-lightbox'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true');
  document.body.append(host); document.body.classList.add('vc-locked');
  const own = [];
  async function render() {
    const it = items[i]; let src = it.blob ? blobUrl(it.blob) : '';
    if (mode === 'etiquetada' && onLabel) { try { labelUrl && URL.revokeObjectURL(labelUrl); const b = await onLabel(it); labelUrl = URL.createObjectURL(b); own.push(labelUrl); src = labelUrl; } catch (e) { mode = 'original'; toast(e.message, {kind: 'error'}); } }
    host.innerHTML = `<div class="vc-lightbox__bar"><button class="vc-icon-btn vc-icon-btn--dark" type="button" data-a="close" aria-label="Cerrar">${icon('x')}</button>
      <span class="vc-lightbox__count">${i + 1} / ${items.length}</span>
      <div class="vc-seg vc-seg--dark" role="group" aria-label="Versión">${['original', 'etiquetada'].map(m => `<button type="button" data-mode="${m}" aria-pressed="${mode === m}">${m === 'original' ? 'Original' : 'Etiquetada'}</button>`).join('')}</div>
      <button class="vc-icon-btn vc-icon-btn--dark" type="button" data-a="download" aria-label="Descargar">${icon('download')}</button>
      <button class="vc-icon-btn vc-icon-btn--dark" type="button" data-a="share" aria-label="Compartir">${icon('share')}</button>
      ${menu ? `<button class="vc-icon-btn vc-icon-btn--dark" type="button" data-a="menu" data-rec-menu="${esc(menu(it))}" aria-label="Opciones de la foto">${icon('more')}</button>` : ''}</div>
      ${mode === 'etiquetada' && variants ? `<div class="vc-lightbox__variants"><div class="vc-seg vc-seg--dark" role="group" aria-label="Variante de etiqueta">${variants.list.map(v => `<button type="button" data-variant="${v.id}" aria-pressed="${variants.get() === v.id}" title="${v.hint}">${v.label}</button>`).join('')}</div></div>` : ''}
      <div class="vc-lightbox__stage">${src ? `<img src="${src}" alt="Fotografía ${i + 1}">` : '<p>Original no disponible en este dispositivo</p>'}
        ${items.length > 1 ? `<button class="vc-lightbox__nav vc-lightbox__nav--prev" type="button" data-a="prev" aria-label="Anterior">${icon('back')}</button><button class="vc-lightbox__nav vc-lightbox__nav--next" type="button" data-a="next" aria-label="Siguiente">${icon('chevron')}</button>` : ''}</div>
      <div class="vc-lightbox__info">${describe(it)}</div>`;
  }
  let open = true; const release = pushOverlay(() => close(), host);
  const close = () => { if (!open) return; open = false; release(); own.forEach(u => URL.revokeObjectURL(u)); host.remove(); if (!$('.vc-sheet')) document.body.classList.remove('vc-locked'); document.removeEventListener('keydown', key); };
  const go = d => { i = (i + d + items.length) % items.length; void render(); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  document.addEventListener('keydown', key);
  host.addEventListener('click', async e => {
    const b = e.target.closest('[data-a],[data-mode],[data-variant]'); if (!b) return;
    if (b.dataset.mode) { mode = b.dataset.mode; await render(); return; }
    if (b.dataset.variant) { variants?.set(b.dataset.variant); await render(); return; }
    const a = b.dataset.a;
    if (a === 'close' || a === 'menu') close(); else if (a === 'prev') go(-1); else if (a === 'next') go(1);
    else if (a === 'download') onDownload?.(items[i], mode); else if (a === 'share') onShare?.(items[i], mode);
  });
  let x0 = null; host.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, {passive: true});
  host.addEventListener('touchend', e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); x0 = null; });
  void render();
  return {close};
}

/* ---------- Descargar / compartir ---------- */
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/** Compartir nativo (WhatsApp, correo…) cuando el navegador lo permite; si no, descarga y lo dice: nunca en silencio. */
export async function share(blobs, names, text = '') {
  const files = blobs.map((b, i) => new File([b], names[i], {type: b.type || 'application/octet-stream'}));
  if (navigator.canShare?.({files})) { try { await navigator.share({files, text}); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; } }
  blobs.forEach((b, i) => download(b, names[i]));
  toast(`Este equipo no permite compartir desde la app: ${blobs.length > 1 ? 'los archivos se descargaron' : 'el archivo se descargó'}. Adjuntalo desde la aplicación que uses.`, {ms: 7000});
  return 'downloaded';
}
export const safeName = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
