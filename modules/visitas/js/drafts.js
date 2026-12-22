/* Guardado seguro de formularios (UX05 F1): borradores e idempotencia.

   UN FORMULARIO = UN REGISTRO. Al abrirse, cada formulario recibe identificadores estables para lo que va a crear. Dos
   toques, un evento repetido o un reintento usan el MISMO identificador y el almacén no crea dos veces (model.js).
   `once` además ignora los toques que llegan mientras se guarda.

   BORRADORES. Todo formulario operativo guarda lo escrito en cada cambio. Vuelve completo si la app se cierra, se
   reinicia o se actualiza; se retoma o se descarta de forma explícita y se elimina solo cuando el registro ya existe.
   Si el teléfono NO lo deja guardar (sin espacio) nunca se dice que quedó guardado: sigue en la memoria de la ventana,
   se avisa en pantalla, se reintenta solo, se pregunta antes de salir y la app no se actualiza mientras siga así. */
import {$, esc, relTime, toast, askBox} from './ui.js';
import {icon} from './icons.js';
import * as store from './store.js';
import {entry, patchEntry, isReturn, isRepaint} from './nav.js';

/* ---------- Una sola ejecución a la vez ---------- */
const busy = new Set();
/** Ejecuta `fn` si no hay otra igual en curso. Bloquea el botón mientras dura; devuelve undefined si se ignoró. */
export async function once(key, fn, btn = null) {
  if (busy.has(key)) return undefined;
  busy.add(key); if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  try { return await fn(); }
  finally { busy.delete(key); if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); } }
}

/* ---------- Campos de un formulario ---------- */
const controls = root => [...root.querySelectorAll('input,select,textarea')].filter(c => c.type !== 'file' && c.type !== 'search' && !c.closest('[data-no-draft]'));
function keyed(root) {
  const seen = new Map();
  return controls(root).map(c => {
    const own = c.name || [...c.attributes].filter(a => a.name.startsWith('data-') && a.name !== 'data-casur-query').map(a => a.value ? `${a.name}=${a.value}` : a.name).join('&') || c.id || c.type;
    const base = c.type === 'radio' || (c.type === 'checkbox' && c.value !== 'on') ? `${own}:${c.value}` : own, n = seen.get(base) || 0; seen.set(base, n + 1);
    return [n ? `${base}#${n}` : base, c];
  });
}
export const readFields = root => Object.fromEntries(keyed(root).map(([k, c]) => [k, ['checkbox', 'radio'].includes(c.type) ? c.checked : c.value]));
/** Repone los valores y avisa a la pantalla (input/change) para que rehaga lo que depende de ellos. */
export function applyFields(root, fields = {}) {
  for (const [k, c] of keyed(root)) {
    if (!(k in fields)) continue;
    if (['checkbox', 'radio'].includes(c.type)) { if (c.checked === fields[k]) continue; c.checked = fields[k]; if (c.type === 'radio' && !c.checked) continue; }
    // Una cantidad guardada que hoy supera el tope (p. ej. lo pendiente de entregar cambió) no se repone.
    else if (c.type === 'number' && c.max !== '' && Number(fields[k]) > Number(c.max)) continue;
    else { if (c.value === fields[k]) continue; c.value = fields[k]; }
    c.dispatchEvent(new Event('input', {bubbles: true})); c.dispatchEvent(new Event('change', {bubbles: true}));
  }
}

/* ---------- Borradores ---------- */
const live = new Set();
/** Guarda ya los formularios abiertos (al cambiar de pantalla, ocultar la app o antes de actualizar) y reintenta los que
 *  no cupieron. {saved: borradores que SÍ quedaron en el teléfono, failed: formularios abiertos que no}. */
export function flushDrafts() {
  const saved = [], failed = [];
  for (const d of [...live]) { if (d.root && !d.root.isConnected) { live.delete(d); continue; } const ok = d.flush(); if (d.touched) (ok ? saved : failed).push(d); }
  store.retryDrafts(); paintAlert();
  return {saved, failed};
}
export const NOT_SAVED = 'Lo escrito NO quedó guardado: el teléfono no tiene espacio.';
/** Aviso fijo mientras haya algo escrito que el teléfono no guardó. */
export function paintAlert() {
  const n = store.unsavedDrafts().length; let el = $('[data-draft-alert]');
  if (!n) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.className = 'vc-note vc-note--err vc-draft vc-draft--alert'; el.setAttribute('role', 'alert'); el.dataset.draftAlert = '';
    el.addEventListener('click', e => { if (!e.target.closest('button')) return; flushDrafts(); toast(store.unsavedDrafts().length ? 'Todavía no hay espacio: no se guardó' : 'Borrador guardado en el teléfono', {kind: store.unsavedDrafts().length ? 'error' : 'info'}); });
    $('#view')?.before(el);
  }
  const text = `${NOT_SAVED} No cierres la app: guardá el registro, o liberá espacio y reintentá.${n > 1 ? ` (${n} formularios)` : ''}`;
  if (el.dataset.msg !== text) { el.dataset.msg = text; el.innerHTML = `${icon('alert')}<span>${esc(text)}</span><button class="vc-btn vc-btn--sm" type="button">Reintentar</button>`; }
}
/** Texto de los formularios abiertos que esta ventana ya no puede guardar (cambió la identidad): para poder copiarlo. */
export const unsavedText = () => [...live].filter(d => d.pending && d.root).map(d => [d.title, ...[...d.root.querySelectorAll('textarea,input:not([type]),input[type="text"]')].filter(c => c.type !== 'search' && c.value.trim()).map(c => c.value.trim())].filter(Boolean).join('\n'));
export const forgetForms = () => { for (const d of live) d.forget(); live.clear(); };
/**
 * Abre el borrador de un formulario.
 *  form: tipo · store y main: almacén y prefijo del registro que crea · title: texto para la lista · key: identificador fijo (hojas sobre
 *  un registro: se retoma solo) · hash: dónde se retoma · params: parámetros de la ruta (acepta ?borrador=ID).
 */
export function openDraft({form, store: target = null, main = null, title = '', key = null, hash = null, params = null}) {
  const asked = key ? `${form}:${key}` : params?.get?.('borrador') || (isReturn() || isRepaint() ? entry().draft : null) || null;
  let saved = asked ? store.getDraft(asked) : null; if (saved && saved.form !== form) saved = null;
  const id = saved?.id || (key ? `${form}:${key}` : store.newId('borrador')), ids = {...(saved?.ids || {})};
  const here = () => location.hash.replace(/[?&]borrador=[^&]*/, ''), own = hash || here();   // dirección de ESTE formulario, no la de adonde se navegue
  let root = null, extra = () => ({}), timer = null, touched = !!saved, closed = false, warned = false;
  let dirty = !!saved?.unsaved;   // escrito y todavía sin confirmar en el teléfono; lo recuperado no se reescribe hasta que cambie
  const d = {
    id, form, restored: !!saved, unsaved: !!saved?.unsaved, data: saved?.data || null, at: saved?.at || null,
    /** Identificador estable del registro que creará este formulario. */
    rid: prefix => { if (!ids[prefix]) { ids[prefix] = store.newId(prefix); if (touched) dirty = true; } return ids[prefix]; },
    get root() { return root; }, get touched() { return touched; }, get pending() { return dirty && !closed; }, get title() { return typeof title === 'function' ? title() : title; },
    /** Guarda lo escrito. true: no hay nada sin guardar. false: NO quedó en el teléfono. */
    flush() {
      clearTimeout(timer); timer = null; if (closed || !touched || !root) return true;
      if (!dirty && store.getDraft(id)) return true;
      const r = store.putDraft({id, v: 1, form, store: target, main: main ? ids[main] || null : null, title: d.title, hash: own, at: new Date().toISOString(), ids, data: {fields: readFields(root), extra: extra()}});
      dirty = !r.ok; paintAlert(); if (r.ok) { warned = false; return true; }
      if (r.reason === 'identidad') { document.dispatchEvent(new Event('visitas-identidad')); return false; }
      if (!warned) { warned = true; toast(NOT_SAVED + ' Guardá el registro antes de salir.', {kind: 'error'}); }
      return false;
    },
    /** Conecta el formulario. `extra()` describe lo que no son campos; `restore(data)` lo rehace antes de los campos. */
    bind(el, {extra: more = null, restore = null} = {}) {
      root = el; if (more) extra = more; live.add(d);
      if (saved?.data) { try { restore?.(saved.data.extra || {}); applyFields(el, saved.data.fields); } catch (e) { console.warn('[Visitas] Borrador incompleto', e); } }
      const mark = () => { if (closed) return; touched = dirty = true; el.setAttribute('data-form-active', '');   // mientras se escribe, ningún cambio externo rehace la pantalla
        if (!key && entry().draft !== id && here() === own) patchEntry({draft: id});   // recargar o volver retoma este borrador
        clearTimeout(timer); timer = setTimeout(() => d.flush(), 200); };
      el.addEventListener('input', mark); el.addEventListener('change', mark); d.mark = mark;
      return d;
    },
    mark: () => {},
    /** El registro ya existe: el borrador deja de hacer falta. */
    done() { closed = true; clearTimeout(timer); live.delete(d); store.deleteDraft(id); paintAlert(); if (entry().draft === id) patchEntry({draft: undefined}); },
    /** Lo escrito ya quedó guardado, pero el formulario sigue abierto. */
    clean() { clearTimeout(timer); timer = null; touched = dirty = false; root?.removeAttribute('data-form-active'); store.deleteDraft(id); paintAlert(); },
    discard() { d.done(); },
    /** Sale del formulario sin guardar: el borrador queda (si no cupo, en la memoria de la ventana, y se avisa). */
    leave() { warned = false; const ok = d.flush(); live.delete(d); return ok; },
    /** La ventana ya no puede guardar (cambió la identidad): se deja de intentar. */
    forget() { closed = true; clearTimeout(timer); },
  };
  return d;
}
/** Formularios que incluyen el ESTADO de un registro: si el registro cambió desde que se escribió el borrador, se repone
 *  la nota pero no el estado viejo (no se deshace en silencio lo registrado después). */
export const stateGuard = (d, state) => ({extra: () => ({base: state}), restore: x => { if (x.base !== state && d.data?.fields) for (const k of Object.keys(d.data.fields)) if (k.startsWith('data-state')) delete d.data.fields[k]; }});
/** «Cancelar»: con algo escrito, se elige entre conservar el borrador y descartarlo; cerrar la pregunta = seguir. */
export async function cancelForm(d) {
  if (d.touched) {
    const r = await askBox('<p>Hay datos escritos sin guardar.</p>', [{id: 'conservar', label: 'Conservar como borrador', sub: 'Lo continuás desde Inicio', kind: 'primary'}, {id: 'descartar', label: 'Descartar', kind: 'danger'}], {title: 'Salir del formulario'});
    if (!r) return;
    if (r === 'descartar') d.discard();
    else if (!d.flush()) { toast(NOT_SAVED + ' Seguís en el formulario.', {kind: 'error'}); return; }   // no se promete lo que no se guardó
  }
  history.back();
}
/** Aviso dentro del formulario: borrador recuperado (con «Descartar») u otros borradores del mismo tipo sin terminar. */
export function draftNote(d, {form = d.form} = {}) {
  if (d.restored) return `<div class="vc-note vc-draft" data-draft-note>${icon('edit')}<span>${d.unsaved ? 'Recuperado de esta ventana · <b>sin guardar en el teléfono</b>' : `Borrador recuperado · guardado ${esc(relTime(d.at))}`}</span><button class="vc-btn vc-btn--sm" type="button" data-draft-discard>Descartar</button></div>`;
  const other = store.listDrafts().filter(x => x.form === form && x.id !== d.id && !x.id.startsWith(form + ':'))[0];
  return other ? `<div class="vc-note vc-draft" data-draft-note>${icon('edit')}<span>Tenés un borrador sin terminar${other.title ? `: ${esc(other.title)}` : ''} · ${esc(relTime(other.at))}</span><a class="vc-btn vc-btn--sm" href="${esc(resumeHash(other))}">Continuar</a></div>` : '';
}
export const resumeHash = d => `${d.hash}${d.id.startsWith(d.form + ':') ? '' : `${d.hash.includes('?') ? '&' : '?'}borrador=${encodeURIComponent(d.id)}`}`;
/** Conecta «Descartar» del aviso: vacía el formulario de forma explícita. `reset` lo vuelve a abrir en blanco. */
export function bindDraftNote(root, d, reset) {
  $('[data-draft-discard]', root)?.addEventListener('click', () => { d.discard(); toast('Borrador descartado'); reset(); });
}
/** Al arrancar: quita los borradores cuyo registro ya se guardó (interrupción entre guardar y limpiar). */
export async function pruneDrafts() {
  for (const d of store.listDrafts()) {
    if (d.store && d.main && await store.get(d.store, d.main).catch(() => null)) store.deleteDraft(d.id);
  }
  return store.listDrafts();
}
