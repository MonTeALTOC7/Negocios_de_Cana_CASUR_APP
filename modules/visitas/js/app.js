/* Visitas de Campo Productores de Caña · Negocios de Caña · CASUR.
   Local-first: datos propios en IndexedDB «casur-visitas»; Maestro Central y GIS de solo lectura; sin nube. */
import {protectModuleActivity} from '../../../core/updates/activity-guard.js';
import {icon} from './icons.js';
import {$, $$, esc, toast, confirmBox, releaseUrls, sheet, dropOldToast} from './ui.js';
import {initNav, replaceUrl, beginView, stayOn, closeOverlays, beginRepaint, isRepaint, endRoute, releaseView, savedScroll, forgetViews, entry, isSkipping} from './nav.js';
import {flushDrafts, pruneDrafts, paintAlert, unsavedText, forgetForms, NOT_SAVED} from './drafts.js';
import * as store from './store.js';
import {maestro, refreshMaestro} from './maestro.js';
import {gps, onGps, startGps, stopGps, permissionState, GPS_LABEL} from './geo.js';
import * as M from './model.js';
import {initSync, onSync, summary as syncSummary, syncNow, isPreview, ENV_LABEL} from './sync.js';
import {refreshBackupIndex} from './photos.js';
import {view, viewHome, viewCapture, viewFinding, viewEvidenceItem} from './views-main.js';
import {viewMap} from './views-map.js';
import {viewVisits, viewNewVisit, viewVisit, viewFollowupNew, viewFollowup, viewReports, viewReport, viewData, datosShownSession, sessionKey} from './views-more.js';
import {viewProducers, viewProducer, viewLot, viewGestion, viewEvidence} from './views-dossier.js';
import {viewRequestNew, viewAttentionNew} from './views-requests.js';
import {viewFollowupEdit} from './views-edit.js';
import {initTexts} from './texts.js';
import {viewDeleted, viewTrash} from './views-trash.js';
import {viewStorage} from './views-storage.js';
import {initRecordActions} from './views-actions.js';
import {initTheme, themeHtml} from './theme.js';

export const VISITAS_VERSION = '1.22.0';
protectModuleActivity(window); initTheme();
const state = {routing: false, keepScroll: false};

/* ---------- Puente con la App Maestra y el SW: checkpoint antes de actualizar o salir ---------- */
window.CASUR_MODULE_BRIDGE = Object.freeze({
  protocolVersion: 1, moduleId: 'visitas',
  getActiveContext: () => ({route: location.hash}),
  async checkpoint() {
    if (document.body.getAttribute('aria-busy') === 'true' || gps._pending) return {ok: false, status: 'operation-active'};   // foto o GPS en curso
    if (staleIdentity) return strays.length ? {ok: false, status: 'draft-not-saved'} : {ok: true, status: 'stale'};   // lo escrito aún puede copiarse
    // Solo «ok» si TODO quedó en el teléfono: con algo sin guardar, ni se actualiza ni se cambia de módulo.
    const no = text => { toast(text + ' La app no se actualizó ni se cerró esta pantalla.', {kind: 'error', ms: 9000}); return {ok: false, status: 'draft-not-saved'}; };
    try {
      const {failed} = flushDrafts(); if (failed.length || store.unsavedDrafts().length) return no(NOT_SAVED);
      await view.flush?.(); return {ok: true, status: 'saved'};
    } catch { no('No se pudieron guardar los últimos cambios.'); return {ok: false, status: 'save-failed'}; }
  },
});

/* ---------- Navegación ----------
   Móvil: Inicio · Mapa · [Registrar] · Productores · Gestión; «Más» en la cabecera (Evidencias, Visitas de campo,
   Informes, Datos). Escritorio: barra lateral agrupada Trabajo / Consultas / Sistema. */
const NAV = [['inicio', 'home', 'Inicio'], ['mapa', 'map', 'Mapa'], ['registrar', 'plus', 'Registrar'], ['productores', 'users', 'Productores'], ['gestion', 'gestion', 'Gestión']];
const MORE = [['evidencias', 'evidence', 'Evidencias', 'Fotografías rápidas, de hallazgos, de visitas y de seguimiento'], ['visitas', 'calendar', 'Visitas de campo', 'Visitas registradas y en curso'],
  ['nueva', 'plus', 'Nueva visita de campo', 'Desde la oficina o retrospectiva'], ['informes', 'report', 'Informes', 'Gestión, técnico, pendientes, evidencias, Excel y GeoJSON'],
  ['datos', 'settings', 'Datos y respaldos', 'Configuración, almacenamiento, respaldos y sincronización'], ['papelera', 'trash', 'Papelera', 'Registros eliminados que se pueden recuperar']];
const DESK = [['Consultas', MORE.filter(m => ['evidencias', 'visitas', 'informes'].includes(m[0]))], ['Sistema', MORE.filter(m => m[0] === 'datos')]];
function renderNav() {
  $('#nav').innerHTML = `<p class="vc-nav__group">Trabajo</p>` + NAV.map(([id, ic, label]) => id === 'registrar'
    ? `<a class="vc-fab" href="#/registrar" data-r="registrar" aria-label="Registrar"><span class="vc-fab__circle">${icon(ic)}</span><span class="vc-fab__label">${label}</span></a>`
    : `<a href="#/${id}" data-r="${id}">${icon(ic)}${label}${id === 'gestion' ? '<span class="vc-badge" data-badge hidden></span>' : ''}</a>`).join('')
    + DESK.map(([g, items]) => `<p class="vc-nav__group">${g}</p>` + items.map(([id, ic, label]) => `<a class="vc-nav__desk" href="#/${id}" data-r="${id}">${icon(ic)}${label}</a>`).join('')).join('');
}
function more() {
  const s = sheet(`<div class="vc-list">${MORE.map(([r, ic, t, sub]) => `<a class="vc-item" href="#/${r}" data-close><span class="vc-item__ic">${icon(ic)}</span><span class="vc-item__body"><span class="vc-item__title">${t}</span><span class="vc-item__sub">${sub}</span></span>${icon('chevron')}</a>`).join('')}</div><p class="vc-label">Tema de la pantalla</p>${themeHtml()}`, {title: 'Más'});
  return s;
}
/** Insignia de Gestión: SOLO compromisos explícitos y seguimientos activados por el usuario que vencieron. */
async function updateBadge() {
  if (document.body.hasAttribute('data-locked')) { const b = $('[data-badge]'); if (b) b.hidden = true; return; }
  const [fu, fi, vi] = await Promise.all([store.all('followups'), store.all('findings'), store.all('visits')]);
  const n = [...fu, ...fi, ...vi].filter(r => !r.removedFromVisit && !r.deletedAt && M.isOverdue(r)).length, b = $('[data-badge]');
  if (b) { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; b.title = `${n} vencido${n === 1 ? '' : 's'}`; }
}

/* ---------- Volver ----------
   Las pantallas principales están en el menú; en las demás la cabecera ofrece «Volver», igual que el botón Atrás del
   teléfono: a la pantalla anterior y como estaba. Si la app se abrió ahí mismo, a la sección a la que pertenece. */
const ROOTS = new Set(['inicio', 'mapa', 'registrar', 'productores', 'gestion', 'evidencias', 'visitas', 'informes', 'datos']);
const PARENT = {visita: 'visitas', nueva: 'visitas', hallazgo: 'gestion?k=hallazgos', seguimiento: 'gestion?k=todos', editar: 'gestion?k=todos', informe: 'informes', productor: 'productores', suerte: 'productores', evidencia: 'evidencias', solicitud: 'gestion?k=solicitud', atencion: 'gestion?k=atencion', papelera: 'datos', almacenamiento: 'datos', registrar: 'inicio'};
function paintBack(name, params) { const b = $('#backBtn'); if (!b) return; const root = ROOTS.has(name) && !(name === 'registrar' && [...params.keys()].length); b.hidden = root; b.dataset.to = '#/' + (PARENT[name] || 'inicio'); document.body.classList.toggle('vc-has-back', !root); }
document.addEventListener('click', e => { const b = e.target.closest?.('#backBtn'); if (!b) return; if (entry().vi > 0) history.back(); else location.hash = b.dataset.to; });   // un formulario empezado queda como borrador, igual que con Atrás
/* ---------- Rutas ---------- */
const go = hash => { replaceUrl(hash); state.again = true; };
const ROUTES = {
  inicio: () => viewHome(), mapa: (_, p) => viewMap(p), registrar: (_, p) => viewCapture(p), hallazgo: id => viewFinding(id), evidencia: (id, p) => viewEvidenceItem(id, p),
  productores: (_, p) => viewProducers(p), gestion: (_, p) => viewGestion(p), evidencias: (_, p) => viewEvidence(p), suerte: id => viewLot(decodeURIComponent(id)),
  bitacora: () => go('#/gestion?k=hallazgos'),   // rutas anteriores (enlaces guardados) se redirigen sin perder nada
  visitas: () => viewVisits(), nueva: (_, p) => viewNewVisit(p), visita: id => viewVisit(id),
  solicitud: (id, p) => id === 'nueva' ? viewRequestNew(p) : go('#/seguimiento/' + id), atencion: (id, p) => id === 'nueva' ? viewAttentionNew(p) : go('#/seguimiento/' + id),
  seguimiento: (id, p) => id === 'nuevo' ? viewFollowupNew(p) : id ? viewFollowup(id) : go('#/gestion?k=' + (p.get('k') || 'recomendacion')),
  editar: id => viewFollowupEdit(id), papelera: (_, p) => viewTrash(p), almacenamiento: () => viewStorage(),
  productor: (id, p) => viewProducer(id, p), informes: () => viewReports(), informe: (id, p, rest) => viewReport(id, rest, p), datos: () => viewData(),
};
async function route() {
  if (state.routing) { state.again = true; return; }   // navegación durante otra: se atiende al terminar (nunca se descarta)
  state.routing = true;
  try {
    // Nada se descarta en silencio: si el guardado pendiente falla, se avisa y la copia de emergencia se conserva.
    if (!staleIdentity && !await store.verifyIdentity().catch(() => true)) staleIdentity = true;
    if (staleTab()) return;
    const here = list => list.filter(d => d.root?.closest('#view')), {saved, failed} = flushDrafts(), moved = state.shown !== location.hash && !isRepaint();
    const stay = draft => { if (state.locking) return false; state.again = false; stayOn(state.shown || '#/inicio', draft); return true; };   // la vista y el formulario siguen intactos
    if (moved && !state.locking && here(failed).length) {
      if (!await confirmBox(NOT_SAVED + ' Si salís, lo escrito sigue disponible en Inicio solo mientras no cierres la app. ¿Salir de todos modos?', {ok: 'Salir', cancel: 'Quedarme'}) && stay(here(failed)[0].id)) return;
    }
    try { await view.flush?.(); } catch (e) {
      const leave = await confirmBox(`No se pudieron guardar los últimos cambios. ${!(e.copied ?? !store.unsavedDrafts().length) ? 'El teléfono tampoco permitió guardar una copia: si salís, se pierden.' : 'Quedó una copia de emergencia en este teléfono.'} ¿Salir de todos modos?`, {ok: 'Salir', cancel: 'Quedarme'});
      if (!leave && stay(null)) return;
    }
    if (moved && here(saved).some(d => store.getDraft(d.id))) toast('Lo escrito quedó como borrador en Inicio');   // lo que la pantalla guardó al salir no es un borrador
    releaseUrls(); releaseView(); beginView(); state.shown = location.hash;
    const [path, query = ''] = (location.hash.replace(/^#\/?/, '') || 'inicio').split('?'), [name, id, rest] = path.split('/'), params = new URLSearchParams(query);
    const active = {visita: 'visitas', nueva: 'visitas', hallazgo: 'gestion', seguimiento: 'gestion', editar: 'gestion', bitacora: 'gestion', informe: 'informes', productor: 'productores', suerte: 'productores', evidencia: 'evidencias', papelera: 'datos', almacenamiento: 'datos'}[name] || name;
    $$('#nav [data-r]').forEach(a => { if (a.dataset.r === active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    paintBack(name, params); if (['nueva', 'editar', 'solicitud', 'atencion'].includes(name) || id === 'nuevo') dropOldToast();
    // Acceso local bloqueado (sesión cerrada con datos en el equipo): solo la pantalla Datos, sin registros a la vista.
    const locked = !!(await store.getSetting('localLock', null).catch(() => null));
    document.body.toggleAttribute('data-locked', locked); state.locking = false; if (locked) forgetViews();
    if (locked && name !== 'datos') { go('#/datos'); return; }
    await refreshBackupIndex();   // estado de respaldo de las fotos: derivado de la evidencia local
    // Un registro que está en la papelera se abre en su ficha de recuperación (también desde enlaces y borradores).
    try { await Promise.resolve().then(() => (ROUTES[name] || ROUTES.inicio)(id, params, rest)).catch(e => { if (e.code === 'DELETED' && e.store && e.id) return viewDeleted(e.store, e.id); throw e; }); }
    catch (e) {
      // Diagnóstico comprensible y verificable: nunca se borran datos para «arreglar» una pantalla.
      console.error('[Visitas] Error al abrir #/' + path, e);
      const diag = [`Visitas ${VISITAS_VERSION} · #/${path}`, `${e.name || 'Error'}: ${e.message}`, String(e.stack || '').split('\n').slice(0, 6).join('\n')].join('\n');
      const el = $('#view'); el.className = 'vc-main';
      el.innerHTML = `<section class="vc-card vc-card--error" role="alert"><h2>${icon('alert')}No se pudo abrir esta pantalla</h2><p class="vc-muted" style="margin:6px 0 10px">${esc(e.message)}</p>
        <p class="vc-small">Tus registros no se modificaron. Podés volver al inicio, reintentar o copiar el diagnóstico para soporte.</p>
        <details class="vc-details" style="margin-top:10px"><summary>${icon('info')}Diagnóstico técnico${icon('chevron')}</summary><pre class="vc-diag-pre" data-diag>${esc(diag)}</pre></details>
        <div class="vc-row-actions vc-row-actions--start"><a class="vc-btn" href="#/inicio">Volver al inicio</a><button class="vc-btn" type="button" onclick="location.reload()">Reintentar</button><button class="vc-btn" type="button" data-copy-diag>Copiar diagnóstico</button></div></section>`;
      $('[data-copy-diag]', el)?.addEventListener('click', () => navigator.clipboard?.writeText(diag).then(() => toast('Diagnóstico copiado'), () => toast('No se pudo copiar')));
    }
    // Volver a una pantalla la deja donde estaba; una navegación nueva empieza arriba.
    if (state.keepScroll) state.keepScroll = false; else window.scrollTo(0, savedScroll());
    void updateBadge();
  } finally { state.routing = false; endRoute(); if (state.again) { state.again = false; void route(); } }
}
window.addEventListener('hashchange', () => { if (isSkipping()) return; state.keepScroll = false; void route(); });
// Repintado tras una acción (views-main.js `refresh`): pasa por la misma cola, así nunca pisa una navegación posterior.
window.addEventListener('casur-visitas:refresh', e => { state.keepScroll = true; beginRepaint(); route().finally(() => e.detail?.()); });

/* ---------- Estado GPS en la cabecera ---------- */
async function gpsChip() {
  const chip = $('#gpsChip'); if (!chip) return;
  chip.dataset.s = gps.state;
  let text = GPS_LABEL[gps.state];
  if (gps.state === 'confiable' && gps.detected) { const {byLotCode} = await maestro().catch(() => ({byLotCode: new Map()})); const r = byLotCode.get(gps.detected.lotId); if (r) text = `${r.farm.name} · ${r.identity.lot}`; }
  else if (gps.fix && ['aproximada', 'fuera'].includes(gps.state)) text += ` · ±${gps.fix.accuracy} m`;
  chip.innerHTML = `<span class="dot"></span><span>${esc(text)}</span>`;
  chip.title = gps.error || text;
}
/* ---------- Indicador de sincronización (cabecera) ----------
   Compacto: registros y fotos que el servidor todavía no confirmó. Tocar = sincronizar ahora; si la sesión venció o hay
   conflictos, lleva a Datos. Oculto mientras no haya una sesión (modo «Guardado localmente»). */
let chipTimer = null, chipEvent = null;
function syncChip(ev) { if (ev) chipEvent = ev; clearTimeout(chipTimer); chipTimer = setTimeout(paintSyncChip, 250); }
async function paintSyncChip() {
  const chip = $('#syncChip'), badge = $('#envBadge'); if (!chip) return;
  const s = await syncSummary().catch(() => null); if (!s) return;
  const env = s.environment && s.environment !== 'produccion' ? s.environment : null;
  badge.hidden = !env && !isPreview(); badge.textContent = isPreview() ? 'VISTA PREVIA · datos de prueba, no es producción' : env ? `Entorno de ${(ENV_LABEL[env] || env).toUpperCase()} · registros de prueba, no operativos` : '';
  if (!s.configured) { chip.hidden = true; return; }
  const ev = chipEvent || {}, running = s.running || ev.status === 'running', n = s.pendingRecords + s.pendingPhotos, back = s.reactivated.length, decide = s.conflicts.length + back;
  const st = s.sessionExpired ? 'auth' : decide ? 'conflicto' : running ? 'running' : s.errors ? 'error' : n ? 'pendiente' : 'ok';
  const counts = `<span class="n">${s.pendingRecords}</span><span class="n">${icon('camera')}${s.pendingPhotos}</span>`;
  const body = {auth: `${icon('alert')}<span>Sesión</span>`, conflicto: `${icon('alert')}<span class="n">${decide}</span>`,
    running: `${icon('sync')}${ev.phase === 'originales' && ev.total ? `<span class="n">${ev.done}/${ev.total}</span>` : n ? counts : ''}`, error: `${icon('alert')}${counts}`, pendiente: `${icon('sync')}${counts}`, ok: `${icon('check')}`}[st];
  const offline = s.online ? '' : ' Sin conexión: se enviará al recuperarla.';
  const label = {auth: 'La sesión venció: tocá para volver a iniciar sesión. Los registros siguen en el teléfono.', conflicto: `${[s.conflicts.length ? `${s.conflicts.length} conflicto${s.conflicts.length === 1 ? '' : 's'}` : '', back ? `${back} registro${back === 1 ? '' : 's'} que volvi${back === 1 ? 'ó' : 'eron'} de la papelera` : ''].filter(Boolean).join(' y ')}: tocá para resolver.`,
    running: ev.phase === 'originales' ? `Descargando originales ${ev.done} de ${ev.total}` : 'Sincronizando…', error: `${s.pendingRecords} registros y ${s.pendingPhotos} fotos pendientes; ${s.errors} con error.`,
    pendiente: `${s.pendingRecords} registro${s.pendingRecords === 1 ? '' : 's'} y ${s.pendingPhotos} foto${s.pendingPhotos === 1 ? '' : 's'} pendientes de sincronizar. Tocá para sincronizar ahora.`,
    ok: `Sincronizado${s.lastSyncAt ? ' · ' + new Date(s.lastSyncAt).toLocaleString('es-NI', {dateStyle: 'short', timeStyle: 'short'}) : ''}${s.missingOriginals ? ` · ${s.missingOriginals} originales por descargar` : ''}`}[st] + offline;
  chip.hidden = false; chip.dataset.s = st; chip.innerHTML = body; chip.title = label; chip.setAttribute('aria-label', label);
}
async function onSyncChipClick() {
  const s = await syncSummary().catch(() => null);
  if (!s || s.sessionExpired || s.conflicts.length || s.reactivated.length) { location.hash = '#/datos'; return; }
  const r = await syncNow();
  toast(r.status === 'done' ? `Sincronizado: ${r.report.pushed} enviados · ${r.report.pulled} recibidos${r.report.downloaded ? ` · ${r.report.downloaded} originales` : ''}${r.report.errors ? ` · ${r.report.errors} con error` : ''}`
    : r.status === 'offline' ? 'Sin conexión: los registros quedan en el teléfono y se enviarán al recuperarla' : r.error || 'No se pudo sincronizar', {kind: r.status === 'error' || r.status === 'auth' ? 'error' : 'info'});
}

/* El GPS solo corre con la app visible (batería). Si el permiso ya fue concedido, arranca solo. */
async function autoGps() {
  if (!(await store.getSetting('gpsAuto', true))) return;
  if (await permissionState() === 'granted') startGps();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { flushDrafts(); void view.flush?.().catch(() => {}); if (gps.watchId !== null) { stopGps(true); gps._resume = true; } }
  else { void recheck(); if (gps._resume) { gps._resume = false; startGps(); } void refreshMaestro().then(changed => changed && toast('Maestro actualizado: las visitas nuevas usarán la generación vigente')); }
});
window.addEventListener('pagehide', () => { flushDrafts(); void view.flush?.().catch(() => {}); });
window.addEventListener('beforeunload', e => { flushDrafts(); if (strays.length || store.listPending().length || store.unsavedDrafts().length || view.unsaved?.()) { e.preventDefault(); e.returnValue = ''; } });

/* Otra pestaña cambió la identidad del equipo (inicio de sesión de otro usuario o retirada de datos): esta pestaña
   quedó ligada a la identidad anterior y sus escrituras se rechazan (STALE_TAB). Se avisa y se pide recargar; no se
   recarga sola para no interrumpir sin aviso. */
let staleIdentity = false, strays = [];
function staleTab() {
  if (!staleIdentity) return false;
  if ($('[data-stale-tab]')) return true;
  // Lo que esta ventana ya no puede guardar: si antes NO había dueño, quien escribió es quien puede copiarlo; si era de
  // otra persona, no se muestra, no se copia y no se guarda con la identidad nueva.
  const texts = unsavedText(), lost = texts.length > 0 || !!view.unsaved?.(); strays = store.boundIdentity() === null ? texts : [];
  forgetForms(); closeOverlays(); forgetViews(); view.flush = null; view.unsaved = null; paintAlert();
  document.body.toggleAttribute('data-locked', true);
  const el = $('#view'); el.className = 'vc-main';
  el.innerHTML = `<section class="vc-card vc-card--error" role="alert" data-stale-tab><h2>${icon('alert')}Esta ventana quedó desactualizada</h2>
    <p class="vc-muted" style="margin:6px 0 10px">En otra ventana se inició sesión con otra identidad o se retiraron los datos de este equipo. Esta ventana ya no puede guardar cambios.</p>
    ${lost ? `<p class="vc-note vc-note--warn" data-stray>${icon('alert')}<span>${strays.length ? 'Había un formulario a medio escribir que no se guardó. Copialo antes de recargar.' : 'Había un formulario de la sesión anterior sin guardar. Por seguridad no se guarda con la identidad nueva.'}</span></p>` : ''}
    <div class="vc-row-actions vc-row-actions--start">${strays.length ? '<button class="vc-btn" type="button" data-copy-stray>Copiar lo escrito</button>' : ''}<button class="vc-btn vc-btn--primary" type="button" onclick="location.reload()">Recargar</button></div></section>`;
  $('[data-copy-stray]', el)?.addEventListener('click', () => navigator.clipboard?.writeText(strays.join('\n\n')).then(() => { strays = []; toast('Texto copiado: ya podés recargar'); }, () => toast('No se pudo copiar', {kind: 'error'})));
  return true;
}
/** Comprobación contra la base: al volver a la app (una ventana congelada no recibe avisos) y si un borrador se rechazó. */
async function recheck() {
  if (staleIdentity) return;
  if (!await store.verifyIdentity().catch(() => true)) { staleIdentity = true; staleTab(); return; }
  flushDrafts();   // la identidad es la correcta: lo rechazado por una marca vieja se guarda ahora
  if (!!await store.getSetting('localLock', null).catch(() => null) !== document.body.hasAttribute('data-locked')) lockScreen();
}
document.addEventListener('visitas-identidad', () => void recheck());
/** La sesión se cerró (o se reabrió) en otra ventana: lo escrito se guarda con su dueño y se cierra todo lo que esté a la vista. */
function lockScreen() { state.locking = true; flushDrafts(); closeOverlays(); void route(); }
store.onExternalChange(msg => { if (msg?.type === 'identity' && (msg.ownerKey ?? null) !== store.boundIdentity()) { staleIdentity = true; staleTab(); } });
window.addEventListener('unhandledrejection', e => { if (e.reason?.code === 'STALE_TAB') { staleIdentity = true; staleTab(); } });
/* Otra pestaña cambió un registro: se actualiza la vista si no hay edición en curso aquí.
   1.6.5: en Datos, los cambios ORDINARIOS (registros, fotos, cola, estado de sincronización y el avance del ciclo, que
   también reescribe la configuración «sync» con el cursor o el token renovado) los absorbe liveSync, que repinta
   indicadores, avisos, botones y conteos sin reconstruir la pantalla: así no se pierde lo que se está escribiendo (valor,
   foco y cursor). Un cambio REAL de sesión (servidor, usuario, entorno, época, sesión vencida o cerrada), identidad,
   bloqueo, retirada, documentos, respaldos y cualquier otro mensaje siguen reconstruyendo como antes. Las demás
   pantallas no cambian. */
const DATOS_LIVE_STORES = new Set(['visits', 'findings', 'followups', 'photos', 'outbox', 'syncState']), DATOS_LIVE_SETTINGS = new Set(['lastSyncAt', 'lastSyncError', 'docReplay']);
const currentScreen = () => (location.hash.replace(/^#\/?/, '') || 'inicio').split('?')[0].split('/')[0];
async function datosAbsorbs(msg) {
  if (currentScreen() !== 'datos' || document.body.hasAttribute('data-locked') || msg?.type !== 'changed' || !Array.isArray(msg.items) || !msg.items.length) return false;
  let session = false;
  for (const i of msg.items) {
    if (DATOS_LIVE_STORES.has(i?.store) || (i?.store === 'settings' && DATOS_LIVE_SETTINGS.has(i.id))) continue;
    if (i?.store === 'settings' && i.id === 'sync') { session = true; continue; }
    return false;
  }
  // 1.6.6: la sesión mostrada la registra viewData en cada pintado (también en las llamadas directas, p. ej. tras iniciar
  // sesión); en 1.6.5 solo se registraba en route() y quedaba vieja, y la siguiente renovación ordinaria reconstruía Datos.
  return !session || (datosShownSession() !== null && sessionKey(await store.getSetting('sync', null)) === datosShownSession());
}
store.onExternalChange(msg => { if (msg?.type === 'locked') { lockScreen(); return; } datosAbsorbs(msg).catch(() => false).then(absorbed => { if (!absorbed && !document.activeElement?.closest?.('[data-autosave]') && !(msg?.type === 'changed' && $('[data-form-active]')) && !$('.vc-sheet') && !$('.vc-lightbox')) { state.keepScroll = true; beginRepaint(); void route(); } }); });

/* ---------- Arranque ---------- */
async function boot() {
  renderNav(); initNav(); initRecordActions();
  $('#moreBtn')?.addEventListener('click', more);
  $('#gpsChip').addEventListener('click', () => { if (gps.state === 'apagado' || gps.state === 'sin-senal') startGps(); else location.hash = '#/mapa'; });
  document.addEventListener('visitas-offline', e => { const o = $('#vcOffline'); if (o) { o.hidden = false; o.textContent = e.detail.text; o.dataset.result = e.detail.result; } });
  onGps(() => void gpsChip());
  $('#syncChip')?.addEventListener('click', () => void onSyncChipClick());
  onSync(ev => syncChip(ev)); store.onExternalChange(() => syncChip()); addEventListener('online', () => syncChip()); addEventListener('offline', () => syncChip());
  await store.openStore();
  await M.loadTarget();
  // Copias de emergencia de formularios no guardados (p. ej. fallo de almacenamiento): se ofrecen al volver.
  await pruneDrafts().catch(() => {});
  const pending = store.listPending();
  if (pending.length && !await store.getSetting('localLock', null)) toast(`Hay ${pending.length} cambio${pending.length > 1 ? 's' : ''} sin guardar de la sesión anterior`, {actions: [{label: 'Recuperar', run: () => recoverPending(pending)}]});
  try { const {reader, resolution} = await maestro(); $('#vcMaster').textContent = `Maestro ${reader.version().dataVersion}${resolution.effective === 'local' ? ' · local' : ''}`; }
  catch { $('#vcMaster').textContent = 'Maestro no disponible sin conexión todavía'; }
  void autoGps();
  initTexts(); initSync({version: VISITAS_VERSION}); syncChip();
  await route();
  window.CASUR_VISITAS_READY = true; document.dispatchEvent(new Event('casur-visitas-ready'));
}
async function recoverPending(ids) {
  let ok = 0;
  for (const id of ids) {
    const p = store.readPending(id); if (!p?.data) { store.clearPending(id); continue; }
    // Solo se recupera lo que ese formulario editaba: la suerte, el estado o los vínculos cambiados después se respetan.
    try {
      const cur = await store.get('findings', id); if (!cur) { store.clearPending(id); continue; }
      const {base, ...typed} = p.data, mine = {...cur, ...Object.fromEntries(M.EDITABLE.findings.filter(k => k in typed).map(k => [k, typed[k]]))};
      await M.saveEdit('findings', base ? {...cur, ...base} : cur, mine, {choice: {}, deleted: 'keep'}); store.clearPending(id); if (M.isLive(cur)) ok++;
    }
    catch (e) { toast('No se pudo recuperar: ' + e.message, {kind: 'error'}); }
  }
  if (ok) { toast(`${ok} cambio${ok > 1 ? 's' : ''} recuperado${ok > 1 ? 's' : ''}`); await route(); }
}
$('#vcVersion').textContent = 'v' + VISITAS_VERSION;
void boot();
