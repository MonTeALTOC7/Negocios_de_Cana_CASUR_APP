/* Guardado seguro de formularios (UX05 F1): borradores e idempotencia.

   UN FORMULARIO = UN REGISTRO. Al abrirse, cada formulario recibe identificadores estables para lo que va a crear. Dos
   toques, un evento repetido o un reintento usan el MISMO identificador y el almacén no crea dos veces (model.js).
   `once` además ignora los toques que llegan mientras se guarda.

   BORRADORES. Todo formulario operativo guarda lo escrito en cada cambio. Vuelve completo si la app se cierra, se
   reinicia o se actualiza; se retoma o se descarta de forma explícita y se elimina solo cuando el registro ya existe. */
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
/** Guarda ya los formularios abiertos (al cambiar de pantalla, ocultar la app o antes de actualizar).
 *  Devuelve los que quedaron con algo escrito sin guardar. */
export function flushDrafts() {
  const kept = [];
  for (const d of [...live]) { if (d.root && !d.root.isConnected) { live.delete(d); continue; } d.flush(); if (d.touched) kept.push(d); }
  return kept;
}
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
  const d = {
    id, form, restored: !!saved, data: saved?.data || null, at: saved?.at || null,
    /** Identificador estable del registro que creará este formulario. */
    rid: prefix => (ids[prefix] ??= store.newId(prefix)),
    get root() { return root; }, get touched() { return touched; },
    flush() {
      clearTimeout(timer); timer = null; if (closed || !touched || !root) return;
      const ok = store.putDraft({id, v: 1, form, store: target, main: main ? ids[main] || null : null, title: typeof title === 'function' ? title() : title, hash: own, at: new Date().toISOString(), ids, data: {fields: readFields(root), extra: extra()}});
      if (!ok && !warned) { warned = true; toast('El teléfono no permite guardar el borrador (sin espacio). Guardá el registro antes de salir.', {kind: 'error'}); }
    },
    /** Conecta el formulario. `extra()` describe lo que no son campos; `restore(data)` lo rehace antes de los campos. */
    bind(el, {extra: more = null, restore = null} = {}) {
      root = el; if (more) extra = more; live.add(d);
      if (saved?.data) { try { restore?.(saved.data.extra || {}); applyFields(el, saved.data.fields); } catch (e) { console.warn('[Visitas] Borrador incompleto', e); } }
      const mark = () => { touched = true; el.setAttribute('data-form-active', '');   // mientras se escribe, ningún cambio externo rehace la pantalla
        if (!key && entry().draft !== id && here() === own) patchEntry({draft: id});   // recargar o volver retoma este borrador
        clearTimeout(timer); timer = setTimeout(() => d.flush(), 200); };
      el.addEventListener('input', mark); el.addEventListener('change', mark); d.mark = mark;
      return d;
    },
    mark: () => {},
    /** El registro ya existe: el borrador deja de hacer falta. */
    done() { closed = true; clearTimeout(timer); live.delete(d); store.deleteDraft(id); if (entry().draft === id) patchEntry({draft: undefined}); },
    /** Lo escrito ya quedó guardado, pero el formulario sigue abierto. */
    clean() { clearTimeout(timer); timer = null; touched = false; root?.removeAttribute('data-form-active'); store.deleteDraft(id); },
    discard() { d.done(); },
    /** Sale del formulario sin guardar: el borrador queda. */
    leave() { d.flush(); live.delete(d); },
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
    if (!r) return; if (r === 'descartar') d.discard();
  }
  history.back();
}
/** Aviso dentro del formulario: borrador recuperado (con «Descartar») u otros borradores del mismo tipo sin terminar. */
export function draftNote(d, {form = d.form} = {}) {
  if (d.restored) return `<div class="vc-note vc-draft" data-draft-note>${icon('edit')}<span>Borrador recuperado · guardado ${esc(relTime(d.at))}</span><button class="vc-btn vc-btn--sm" type="button" data-draft-discard>Descartar</button></div>`;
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
