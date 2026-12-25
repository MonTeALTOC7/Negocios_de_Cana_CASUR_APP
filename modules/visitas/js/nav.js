/* Navegación de Visitas (UX05 F1): «Atrás» por capas y memoria de pantalla. Sin dependencias.

   ATRÁS POR CAPAS. Cada hoja, menú, confirmación o visor abierto ocupa una entrada del historial con la MISMA dirección.
   Atrás retrocede a la entrada anterior y eso cierra la capa superior sin cambiar de pantalla. Si la capa se cerró con
   la X, su entrada queda «muerta» y se salta sola al retroceder: nunca hay que pulsar Atrás dos veces, y no hay
   carreras entre cerrar una hoja y navegar justo después. Una capa nueva reutiliza la entrada muerta.
   Estado de cada entrada: {vi: orden, ov: nº de capas, skip: su base ya no existe, draft: borrador abierto}.

   MEMORIA DE PANTALLA. Cada consulta registra cómo describir su estado (búsqueda, filtros, selección, encuadre). Se
   guarda al salir, por entrada del historial (volver deja todo igual, con su desplazamiento) y por pantalla (entrar de
   nuevo desde el menú conserva filtros y búsqueda, desde arriba). Vive en sessionStorage: solo esta ventana. */
const KEY = 'casur-visitas-pantallas', MAX = 40;
let cur = {vi: 0, ov: 0}, dir = 0, active = null, mem = null, repainting = false, linked = null;
const stack = [];

/* ---------- Capas ---------- */
/** Registra una capa abierta. `close` la cierra (lo llama Atrás). Devuelve la función que la da de baja. */
export function pushOverlay(close, host = null) {
  prune(); const layer = {close, host}; stack.push(layer);
  if ((cur.ov || 0) < stack.length) { cur = {vi: cur.vi + 1, ov: stack.length, ...(cur.draft ? {draft: cur.draft} : {})}; history.pushState(cur, ''); }
  return () => { const i = stack.indexOf(layer); if (i >= 0) stack.splice(i, 1); };
}
/** Capas cuyo contenedor ya no está en la pantalla (retiradas por otra vía): no cuentan. */
function prune() { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].host && !stack[i].host.isConnected) stack.splice(i, 1); }
export const overlayCount = () => stack.length;
export function closeOverlays(keep = 0) { let n = 0; prune(); while (stack.length > keep) { const top = stack[stack.length - 1]; try { top.close(); } catch { /* aislada */ } const i = stack.indexOf(top); if (i >= 0) stack.splice(i, 1); n++; } return n; }

/* Mientras se salta una entrada muerta no se abre su pantalla: abrirla mostraba (y cerraba) su hoja de elegir finca, y ese
   cierre retrocedía una vez más, deshaciendo lo que la persona tocara enseguida. */
let skipping = 0;
export const isSkipping = () => !!skipping;
function skipBack() { clearTimeout(skipping); skipping = setTimeout(landed, 500); history.back(); }   // si no hay a dónde volver, se muestra esta misma
function landed() { clearTimeout(skipping); skipping = 0; setTimeout(() => { if (viewUrl !== null && location.hash !== viewUrl && !skipping) dispatchEvent(new HashChangeEvent('hashchange')); }, 60); }
/** La pantalla se cancela sola (p. ej. no se eligió finca): retrocede solo si sigue siendo la que está a la vista. */
export function backFromView() { if (viewUrl === null || location.hash === viewUrl) history.back(); }

let viewUrl = null;   // dirección de la pantalla que se está mostrando (o cargando)
export function beginView() { viewUrl = location.hash; }
/** Cambia la dirección de la entrada actual sin navegar (conserva el orden y evita volver a una base que ya no existe).
 *  Una pantalla que terminó de cargar DESPUÉS de que el usuario ya salió de ella no toca la dirección de la siguiente. */
export function replaceUrl(hash) {
  if (viewUrl !== null && location.hash !== viewUrl) return false;
  cur = {...cur, ov: 0, ...(cur.ov ? {skip: true} : {})};
  history.replaceState(cur, '', hash); viewUrl = location.hash; return true;
}
/** El usuario decidió quedarse: la pantalla `hash` sigue intacta y vuelve a ser la entrada actual. Si venía de Atrás, la
 *  entrada a la que iba sigue debajo y el próximo Atrás vuelve a llevar a ella. */
export function stayOn(hash, draft = null) {
  const {skip, draft: _, ...rest} = cur; cur = {...rest, ov: 0, ...(cur.ov && dir > 0 ? {skip: true} : {}), ...(draft ? {draft} : {})};
  history.replaceState(cur, '', hash); viewUrl = location.hash;
}
/** Datos ligados a la entrada actual (p. ej. el borrador abierto): sobreviven a una recarga. */
export function patchEntry(patch) { cur = {...cur, ...patch}; history.replaceState(cur, ''); }
export const entry = () => cur;
/** Dirección de la pantalla desde la que se llegó a esta (null si no la hay o no se conoce). */
export function originHash() {
  const e = load().entries; for (let i = cur.vi - 1; i >= 0; i--) { if (!e[i]?.hash) continue; if (e[i].hash !== location.hash) return e[i].hash; }
  return null;
}
/** Terminó un formulario: vuelve a la pantalla de origen si es `hash` (con su desplazamiento); si no, `hash` ocupa el
 *  lugar del formulario. Así Atrás nunca vuelve a un formulario ya guardado. */
export function finishTo(hash) {
  if (cur.vi > 0 && originHash() === hash) { history.back(); return; }
  if (location.hash === hash || !replaceUrl(hash)) { location.hash = hash; return; }
  dir = 1; dispatchEvent(new HashChangeEvent('hashchange'));
}
/** Se eliminó el registro de esta pantalla: se vuelve a donde se estaba; si no se sabe, a `hash`. */
export function leaveTo(hash) { const from = originHash(); if (cur.vi > 0 && from && !/^#\/(editar|nueva|solicitud\/nueva|atencion\/nueva|seguimiento\/nuevo)/.test(from)) history.back(); else finishTo(hash); }
/** ¿La pantalla se muestra por volver (Atrás/Adelante) o por recargar, y no por una navegación nueva? */
export const isReturn = () => dir <= 0;
/** ¿Se está repintando la misma pantalla? */
export const isRepaint = () => repainting;

function arrive(state) {
  if (skipping) landed();
  if (state?.vi === undefined) {            // navegación nueva (enlace o cambio de dirección)
    captureView(); forget(cur.vi + 1);
    cur = {vi: cur.vi + 1, ov: 0}; dir = 1; history.replaceState(cur, ''); closeOverlays(); return;
  }
  if (state.vi === cur.vi) return;
  const prev = cur, back = state.vi < prev.vi;
  if (!prev.ov) captureView(); else if (back && !(state.ov || 0) && !stack.length) captureView();
  cur = {...state}; dir = back ? -1 : 0;     // Adelante también es volver a una pantalla ya abierta
  if (back && (prev.ov || prev.skip)) {
    const closed = prev.ov ? closeOverlays(state.ov || 0) : 0;
    if (!closed) skipBack();                // entrada muerta: se salta
    return;
  }
  closeOverlays(state.ov || 0);
}
export function initNav() {
  try { history.scrollRestoration = 'manual'; } catch { /* navegador antiguo */ }
  if (history.state?.vi !== undefined) cur = {...history.state}; else history.replaceState(cur, '');
  addEventListener('popstate', e => arrive(e.state));
  addEventListener('hashchange', () => { if (history.state?.vi === undefined) arrive(null); }, true);
  addEventListener('pagehide', captureView);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') captureView(); });
}

/* ---------- Memoria de pantalla ---------- */
function load() {
  if (mem) return mem;
  try { mem = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { mem = null; }
  return (mem ??= {entries: {}, keys: {}});
}
function store() {
  const ids = Object.keys(load().entries).map(Number).sort((a, b) => a - b);
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX))) delete mem.entries[id];
  try { sessionStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* sin cupo: queda en memoria */ }
}
function forget(from) { for (const id of Object.keys(load().entries)) if (Number(id) >= from) delete mem.entries[id]; }
/** La pantalla actual describe su estado con `get()`; se guarda al salir de ella. */
export function keepView(key, get) { active = {key, get, link: linked === key ? JSON.stringify(get()) : null}; linked = null; }
/** Al repintar, la pantalla anterior sigue a la vista hasta que la nueva está lista: lo que se toque entretanto no se pierde. */
let before = null;
export function releaseView() { before = repainting ? active : null; active = null; }
export function captureView() {
  const m = load(), slot = m.entries[cur.vi] = {y: Math.round(window.scrollY), key: active?.key || null, hash: viewUrl ?? location.hash};
  if (active) { try { slot.data = active.get(); if (active.link !== JSON.stringify(slot.data)) m.keys[active.key] = slot.data; } catch { /* pantalla ya desmontada */ } }
  store();
}
/** Estado guardado de una pantalla. Al volver, el de esa entrada; al entrar de nuevo, el último (salvo que la dirección
 *  traiga filtros propios: mandan los del enlace, y no pasan a ser los recordados mientras el usuario no los cambie). */
export function recallView(key, {explicit = false} = {}) {
  const m = load(), e = m.entries[cur.vi]; linked = explicit ? key : null;
  if (repainting && before?.key === key) { try { return before.get(); } catch { /* se usa lo guardado al empezar */ } }
  if ((isReturn() || repainting) && e?.key === key && e.data) return e.data;
  return explicit ? null : m.keys[key] || null;
}
/** Repintar la MISMA pantalla (cambio de datos): se retoma tal como estaba, también si su dirección trae filtros. */
export function beginRepaint() { captureView(); repainting = true; }
export function endRoute() { repainting = false; before = null; }
/** Desplazamiento a restaurar en la pantalla actual (0 en una navegación nueva). */
export const savedScroll = () => isReturn() ? load().entries[cur.vi]?.y || 0 : 0;
export function forgetViews() { mem = {entries: {}, keys: {}}; active = null; try { sessionStorage.removeItem(KEY); } catch { /* sin almacenamiento */ } }
