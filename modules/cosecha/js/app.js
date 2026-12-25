/* Cosecha · seguimiento de la zafra por lote. Datos privados de este equipo; el Maestro publicado es de solo lectura. */
import {protectModuleActivity} from '../../../core/updates/activity-guard.js';
import {CHANNEL, WINDOW} from '../../../core/harvest/db.js';
import {S, start, reload, decide, uid, db} from './state.js';
import {$, $$, ICON, toast, busy} from './ui.js';
import * as V from './views.js';
import * as D from './views-data.js';

export const COSECHA_VERSION = '1.0.0';
protectModuleActivity(window);
const NAV = [['hoy', 'Hoy'], ['lotes', 'Lotes'], ['programa', 'Programa'], ['cargar', 'Cargar'], ['datos', 'Equipos']], view = $('#view'), PARENT = {lote: 'lotes', bloque: 'lotes', conciliar: 'hoy'};
let visits = 0, paintedPackage = null, dirty = false;
const formOpen = () => !!document.querySelector('form[data-form=area],form[data-form=bloque],form[data-form=tramo]') && dirty;
window.CASUR_MODULE_BRIDGE = Object.freeze({protocolVersion: 1, moduleId: 'cosecha', getActiveContext: () => ({route: location.hash}),
  async checkpoint() {
    if (document.body.getAttribute('aria-busy') === 'true') return {ok: false, status: 'operation-active'};
    if (D.hasPending() || formOpen()) { toast('Hay algo revisado o escrito sin guardar. Guardalo o cancelalo antes de salir.', 7000); return {ok: false, status: 'form-pending'}; }
    return {ok: true, status: 'saved'};
  }});
const ROUTES = {hoy: () => V.home(), lotes: (_, p) => V.lots(p), lote: id => V.lot(id), bloque: id => V.block(id), programa: () => V.programa(), cargar: () => D.cargar(), conciliar: () => D.conciliar(), datos: () => D.datos()};
let turn = 0;
async function paint(keep = false) {
  const mine = ++turn, [path, q = ''] = (location.hash.replace(/^#\/?/, '') || 'hoy').split('?'), [name, id] = path.split('/'), route = ROUTES[name] ? name : 'hoy', y = window.scrollY; let html;
  try { html = await ROUTES[route](id ? decodeURIComponent(id) : null, new URLSearchParams(q)); }
  catch (e) { console.error('[Cosecha]', e); html = `<section class="co-card co-card--err" role="alert"><h2>No se pudo abrir esta pantalla</h2><p>Tus datos no se modificaron. ${String(e.message).replace(/[<&]/g, '')}</p><div><a class="co-btn" href="#/hoy">Ir a Hoy</a></div></section>`; }
  if (mine !== turn) return;
  if (route === 'lotes' && q) history.replaceState(null, '', '#/lotes');   // el filtro de «Hoy» se aplica una vez; después mandan los que elija la persona
  // Guardar una decisión repinta la pantalla: lo que se estaba escribiendo en otro formulario se conserva.
  const typed = keep && formOpen() ? $$('form[data-form=area],form[data-form=bloque],form[data-form=tramo]').map(f => [f.dataset.form, f.dataset.id, [...f.elements].filter(n => n.name).map(n => [n.name, n.type === 'checkbox' ? n.checked : n.value])]) : [];
  view.innerHTML = html; dirty = false;
  for (const [kind, key, values] of typed) { const f = $$(`form[data-form=${kind}]`).find(n => n.dataset.id === key); if (f) { dirty = true; for (const [n, v] of values) if (typeof v === 'boolean') f.elements[n].checked = v; else f.elements[n].value = v; } }
  $('#season').textContent = 'Cosecha ' + S.zafra; $('#cutChip').textContent = V.header(); $('#back').hidden = !PARENT[route];
  for (const a of $$('#nav a')) if (a.dataset.r === (PARENT[route] || route)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  window.scrollTo(0, keep ? y : 0); document.documentElement.dataset.ready = route;
}
$('#nav').innerHTML = NAV.map(([id, label]) => `<a href="#/${id}" data-r="${id}">${ICON[id]}${label}</a>`).join('');
$('#back').addEventListener('click', () => { const r = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]; if (visits > 0) history.back(); else location.hash = '#/' + (PARENT[r] || 'hoy'); });
window.addEventListener('hashchange', () => { visits++; if (!/^#\/(cargar|datos)/.test(location.hash) && D.hasPending()) { D.dropPending(); toast('El archivo revisado no se guardó.'); } void paint(); });

/** Área de un tramo: la decisión guarda también lo que decía el archivo y lo que se infirió, para poder rastrearla. */
const tramo = (id, value, how, why = '') => { const q = S.calc.program.lots.get(id.split('#')[0])?.tramos.find(x => x.id === id); return decide('tramo', id, value, value === null || !q ? null : {how, file: q.areaInFile ?? null, inferred: q.areaInferred, tch: q.tch, tons: q.tons, why: why || null}); };
const results = limit => { $('#results').innerHTML = V.results(limit); };
const ACTIONS = {
  async estado(b) { const r = S.calc.rows.get(b.dataset.id), v = b.dataset.value || null; await decide('estado', b.dataset.id, v, v ? {last: r?.lastSeen || null, cut: r?.cut?.date || null} : null); toast(v === 'final' ? 'Lote finalizado.' : v ? 'Lote en cosecha.' : 'Vuelve a la sugerencia de báscula.'); },
  async aptitud(b) { await decide('aptitud', b.dataset.id, b.dataset.value || null); toast('Decisión guardada.'); },
  async tramo(b) { await tramo(b.dataset.id, b.dataset.value === '' ? null : Number(b.dataset.value), 'confirmada'); toast(b.dataset.value === '' ? 'El área vuelve a quedar por revisar.' : 'Área del tramo confirmada.'); },
  async separar(b) { const v = b.dataset.value === '' ? null : 'separados'; await decide('division', b.dataset.id, v); toast(v ? 'Los dos lotes se muestran por separado.' : 'Los dos lotes se muestran en conjunto.'); },
  async 'quitar-area'(b) { dirty = false; await decide('area', b.dataset.id, null); toast('Área quitada.'); },
  async reusar(b) { await decide('deshacer', b.dataset.id, null); toast('La carga vuelve a usarse.'); },
  async omitir() { D.next(); },
  async deshacer(b) { if (!confirm('¿Deshacer esta carga? Queda en el historial y podés volver a cargar el archivo.')) return false; await decide('deshacer', b.dataset.id, true); toast('Carga deshecha.'); },
  async externo(b) { await decide('alias', b.dataset.id, '@externo'); toast('Marcado como externo.'); },
  async 'quitar-alias'(b) { await decide('alias', b.dataset.id, null); toast('Conciliación deshecha.'); },
  async 'borrar-bloque'(b) { if (!confirm('¿Quitar este bloque? Los lotes y sus boletos no cambian.')) return false; await decide('bloque', b.dataset.id, null); location.hash = '#/bloque'; },
  async cancelar() { D.dropPending(); }, async limpiar() { S.filters = {}; history.replaceState(null, '', '#/lotes'); },
  mas(b) { results(Number(b.dataset.limit)); return false; },
  soltar() { S.selected.clear(); $$('[data-select]').forEach(c => { c.checked = false; }); $('[data-selbar]').innerHTML = ''; return false; },
  async enviar() { await send('enviar'); return false; }, async respaldar() { await send('respaldar'); },
};
// El navegador solo deja compartir justo después del toque: el paquete se prepara antes, al abrir la pantalla.
const ready = async () => { const n = S.data.sources.length + S.data.loads.length + S.data.decisions.length; if (paintedPackage?.count !== n) paintedPackage = await D.makePackage(); return paintedPackage; };
async function send(how) { const p = paintedPackage?.count === S.data.sources.length + S.data.loads.length + S.data.decisions.length ? paintedPackage : await ready(); if (await D.deliver(p, how)) { paintedPackage = null; void paint(true).then(prime); } }
const prime = () => { if (/^#\/datos/.test(location.hash)) void ready().catch(() => {}); };
window.addEventListener('hashchange', prime);
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; e.preventDefault();
  try { if (await ACTIONS[b.dataset.act](b) !== false) await paint(!['cancelar', 'omitir'].includes(b.dataset.act)); } catch (err) { console.error('[Cosecha]', err); toast('No se pudo guardar en este equipo. ' + (err.message || ''), 9000); }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); const v = Object.fromEntries(new FormData(f)), kind = f.dataset.form;
  try {
    if (kind === 'area') { const ha = Number(String(v.ha).replace(',', '.')); if (!String(v.ha).trim() && S.calc.rows.get(f.dataset.id)?.area) { dirty = false; await decide('area', f.dataset.id, null); toast('Área quitada.'); return void await paint(true); } if (!(ha > 0)) { toast('Escribí el área cosechada en hectáreas.'); return; } await decide('area', f.dataset.id, ha, {final: !!v.final}); dirty = false; toast('Área guardada.'); return void await paint(true); }
    if (kind === 'tramo') { const ha = Number(String(v.ha).replace(',', '.')); if (!(ha > 0)) { toast('Escribí el área del tramo en hectáreas.'); return; } await tramo(f.dataset.id, ha, 'corregida', v.why.trim()); dirty = false; toast('Área del tramo guardada.'); return void await paint(true); }
    if (kind === 'bloque') { if (!v.name.trim()) { toast('Escribí un nombre para el bloque.'); f.elements.name.focus(); return; } const id = f.dataset.id || uid(), old = S.calc.blocks.find(b => b.id === id); await decide('bloque', id, {name: v.name.trim(), lots: old ? old.lots : [...S.selected], mixed: !!v.mixed}); dirty = false; S.selected.clear(); toast('Bloque guardado.'); if (location.hash === '#/bloque/' + id) await paint(true); else location.hash = '#/bloque/' + id; return; }
    if (kind === 'alias') { if (!v.to) return; await decide('alias', f.dataset.id, v.to); toast('Código conciliado.'); return void await paint(true); }
    busy(true); let done; try { done = await D.commit(f); } finally { busy(false); }
    if (done) { if (D.hasPending()) await paint(); else if (location.hash === '#/hoy') await paint(); else location.hash = '#/hoy'; }
  } catch (err) { console.error('[Cosecha]', err); toast('No se pudo guardar en este equipo; no se cambió nada. ' + (err.message || ''), 9000); }
});
const filter = e => { const n = e.target; if (n.closest('form[data-form=area],form[data-form=bloque],form[data-form=tramo]')) dirty = true; if (!n.matches('[data-filter]')) return; S.filters = {...S.filters, [n.name]: n.value}; results(); };
let wait = 0; document.addEventListener('input', e => { if (e.target.type === 'search') { clearTimeout(wait); wait = setTimeout(() => filter(e), 160); } else filter(e); });
document.addEventListener('change', async e => {
  const n = e.target;
  if (n.matches('[data-files]') && n.files.length) { await D.openFiles([...n.files]); await paint(); }
  else if (n.closest('form[data-form=bascula]') && n.name !== 'confirmed') D.updateReview(n.form);
  else if (n.matches('[data-select]')) { S.selected[n.checked ? 'add' : 'delete'](n.dataset.select); $$(`[data-select="${CSS.escape(n.dataset.select)}"]`).forEach(c => { c.checked = n.checked; }); $('[data-selbar]').innerHTML = V.selbar(); }
  else if (n.matches('[data-act-change=zafra]')) { S.zafra = n.value; await db.setMeta('zafra', n.value); await reload(); await paint(); }
});
for (const type of ['dragover', 'dragleave', 'drop']) document.addEventListener(type, async e => { const d = e.target.closest?.('[data-drop]'); if (!d) return; e.preventDefault(); d.classList.toggle('is-over', type === 'dragover'); if (type === 'drop' && e.dataTransfer.files.length) { await D.openFiles([...e.dataTransfer.files]); await paint(); } });
try { new BroadcastChannel(CHANNEL).onmessage = async ({data}) => { if (data === WINDOW) return; await reload(); if (!D.hasPending() && !formOpen()) await paint(true); }; } catch { /* navegador sin aviso entre ventanas */ }

try {
  await start();
  const open = localStorage.getItem('casur-cosecha-abrir'); if (open) { localStorage.removeItem('casur-cosecha-abrir'); history.replaceState(null, '', '#/lote/' + encodeURIComponent(open)); }
  await paint(); prime();
} catch (e) { console.error('[Cosecha]', e); view.innerHTML = '<section class="co-card co-card--err" role="alert"><h2>No se pudo abrir Cosecha</h2><p>El navegador no permitió leer los datos guardados. No se borró nada. Cerrá otras ventanas de la app y volvé a intentar.</p><div><button class="co-btn" onclick="location.reload()">Reintentar</button></div></section>'; }
