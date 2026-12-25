/* Vistas principales: Inicio, Registrar (evidencia rápida, hallazgo de campo, visita de campo, seguimiento), Hallazgo y
   Evidencia. Un hallazgo o una foto NO requieren una visita de campo: llevan su propio contexto (productor, suerte e
   instantánea agronómica) y se vinculan a una visita solo cuando el técnico registra dentro de ella. */
import {icon} from './icons.js';
import {agroIllustration} from './agro-icons.js';
import {$, $$, esc, fdate, fdt, toast, sheet, askBox, confirmBox, relTime, ftime, download, share, safeName, localInput, fromLocalInput, blobUrl} from './ui.js';
import * as store from './store.js';
import * as M from './model.js';
import * as SY from './sync.js';
import {maestro, searchFarms, searchLots} from './maestro.js';
import {gps, onGps, startGps, GPS_LABEL, featuresFor, latestFix} from './geo.js';
import {CATEGORIES, DEFAULT_FAVORITES, category, SEVERITY, STATES, OPEN, KIND, FAMILIES, progressOf, filledDetails, stateOf, stateOptions} from './catalog.js';
import * as R from './rules.js';
import {civilDate, civilToday, civilAddDays, civilParts} from './dates.js';
import {snapshotLotCodes, snapshotRecords} from './snapshot.js';
import {agroHtml, phenologyHtml, stageOptions, mountGallery, addPhotos, followupRow, followupCard, visitRow, findingRow, detailsFields, readDetails, familyBadge, famVars, progressHtml, photoKind, openViewer, stateChip, planHtml, bindPlan, chronologyHtml, goneTag, planTag, agroContextHtml, stateLabel, changesHtml} from './components.js';
import {agroCard, ageLabel, dataDateOf} from './agro.js';
import {replaceUrl, leaveTo, finishTo} from './nav.js';
import {once, stateGuard, openDraft, draftNote, bindDraftNote, resumeHash} from './drafts.js';
import {openLocation, saveWithCompare, gpsKept} from './views-edit.js';
import {openRemove} from './views-trash.js';
import {relatedHtml, bindRelated} from './views-links.js';
import {diffKeys} from './edits.js';
import {longText} from './texts.js';
import {hasOnlyCopy, AVAILABILITY} from './photo-file.js';
import {followupSheet, labelVariant, setLabelVariant, LABEL_CHOICES} from './labels.js';
import {labelToShare} from './label-source.js';
import {techPanel} from './photo-tech.js';
import {hasDrawings, describeAnnotations} from './annotations.js';
import {openDraw, overlayDrawings} from './views-draw.js';
import {openLabel} from './views-label.js';
import {openShare} from './views-share.js';
import {availabilityOf, beginCapture, photoExtension} from './photos.js';
import {bindCloud, cloudCard, loadCloud, originalsFirst} from './views-cloud.js';

export const view = {el: null, cleanup: []};
/** Monta una vista nueva (contenedor fresco: los manejadores de la vista anterior se descartan con ella). */
export function mount(html, cls = '') {
  view.cleanup.splice(0).forEach(fn => { try { fn(); } catch { /* ya liberado */ } });
  const main = $('#view'); main.className = 'vc-main ' + cls;
  const el = document.createElement('div'); el.className = 'vc-view'; el.style.display = 'contents'; el.innerHTML = html;
  main.replaceChildren(el); view.el = el; return el;
}
/** Vuelve a pintar la pantalla ACTUAL a través del enrutador (que serializa las navegaciones). Una acción que termina
    después de que el usuario navegó repinta la pantalla vigente, nunca la anterior encima de la nueva. Conserva el scroll. */
export const refresh = () => new Promise(done => window.dispatchEvent(new CustomEvent('casur-visitas:refresh', {detail: done})));
export const lotNum = key => key ? key.split('|')[1] : '';
/** Estado real de sincronización de los registros visibles (Guardado localmente / Pendiente / Sincronizado / Conflicto / Error). */
const watched = new WeakSet();
export async function paintSync(root) {
  for (const n of $$('[data-sync]', root)) {
    const [st, id] = n.dataset.sync.split(':'), s = await SY.statusOf(st, id).catch(() => 'local');
    n.dataset.state = s; n.innerHTML = `${icon(s === 'sincronizado' ? 'check' : s === 'conflicto' || s === 'error' ? 'alert' : 'sync')}${n.dataset.syncScope === 'registro' ? 'Datos del registro: ' : ''}${esc(SY.SYNC_LABEL[s])}${s === 'local' ? ' · sincronización no configurada' : ''}`;
  }
  // 1.6.3: el indicador se actualiza solo (eventos de sincronización y cambios locales) mientras la vista está en pantalla.
  if (!root || watched.has(root)) return;
  watched.add(root); let t = null;
  const later = () => { clearTimeout(t); t = setTimeout(() => { if (!root.isConnected) { offs.forEach(f => f()); return; } void paintSync(root); }, 250); };
  const offs = [SY.onSync(later), store.onLocalChange(later), store.onExternalChange(later)];
}
const plural = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;
export const errorCard = (title, e) => `<section class="vc-card vc-card--error" role="alert"><h2>${icon('alert')}${esc(title)}</h2><p class="vc-muted">${esc(e?.message || e)}</p>
  <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--sm" type="button" onclick="location.reload()">${icon('sync')}Reintentar</button><a class="vc-btn vc-btn--sm" href="#/datos">${icon('archive')}Datos y respaldos</a></div></section>`;

/* ---------- Selector de finca y suerte (manual) ---------- */
/** Elegir productor y suerte. Busca por nombre, código de hacienda o código completo de suerte («99321», «pansaco 21»).
    Con `allowDraft` ofrece continuar sin identificar (el registro queda como borrador por completar). */
export function chooseTarget({title = '¿Dónde registrás?', allowFarm = true, allowDraft = false} = {}) {
  return new Promise(async resolve => {
    let reader;
    try { ({reader} = await maestro()); } catch (e) { toast('El Maestro no está disponible todavía: ' + e.message, {kind: 'error'}); resolve(allowDraft ? {draft: true} : null); return; }
    let currentFarm = null, settled = false;
    const s = sheet(`<label class="vc-search">${icon('search')}<input class="vc-input" type="search" placeholder="Hacienda, código o código de suerte" data-q data-casur-query></label>
      <div class="vc-list" data-results></div><div data-lots></div>
      ${allowDraft ? `<button class="vc-btn vc-btn--block" type="button" data-draft>${icon('clock')}Continuar sin identificar (borrador)</button>` : ''}`, {title, onClose: () => { if (!settled) resolve(null); }});
    const results = $('[data-results]', s.body), lots = $('[data-lots]', s.body);
    const done = v => { settled = true; s.dismiss(); resolve(v); };
    const showFarm = code => {
      const farm = reader.farm(code), recs = reader.lotsOf(code).filter(r => r.state.presence !== 'absent');
      results.innerHTML = `<div class="vc-target"><span class="vc-avatar">${esc(initials(farm.name))}</span><div class="vc-target__body"><strong>${esc(farm.name)}</strong><span class="vc-muted">Código ${esc(farm.code)} · ${esc(farm.zone || '')} · ${recs.length} suertes</span></div></div>`;
      lots.innerHTML = `<p class="vc-label" style="margin:10px 0 6px">Suerte</p><div class="vc-opts">${allowFarm ? `<button class="vc-btn vc-btn--sm vc-btn--soft" type="button" data-lot="">Finca completa</button>` : ''}
        ${recs.map(r => `<button class="vc-btn vc-btn--sm" type="button" data-lot="${esc(r.key)}">${esc(r.identity.lot)}</button>`).join('')}</div>`;
    };
    lots.addEventListener('click', e => { const b = e.target.closest('[data-lot]'); if (b && currentFarm) done({farmCode: currentFarm, lotKey: b.dataset.lot || null}); });
    $('[data-q]', s.body).addEventListener('input', e => {
      lots.innerHTML = ''; const q = e.target.value;
      results.innerHTML = [...searchLots(reader, q, 6).map(r => `<button class="vc-item" type="button" data-farm="${esc(r.identity.farmCode)}" data-pre="${esc(r.key)}"><span class="vc-lotnum">${esc(r.identity.lot)}</span><span class="vc-item__body"><span class="vc-item__title">${esc(r.farm.name)} · Suerte ${esc(r.identity.lot)}</span><span class="vc-item__sub">Código de suerte ${esc(r.identity.lotCode)} · ${esc(r.farm.zone || '')}</span></span>${icon('chevron')}</button>`),
        ...searchFarms(reader, q).map(f => `<button class="vc-item" type="button" data-farm="${esc(f.code)}"><span class="vc-avatar">${esc(initials(f.name))}</span><span class="vc-item__body"><span class="vc-item__title">${esc(f.name)}</span><span class="vc-item__sub">Código ${esc(f.code)} · ${esc(f.zone || '')} · ${f.keys.length} suertes</span></span>${icon('chevron')}</button>`)].join('')
        || (q ? '<p class="vc-empty">Sin coincidencias en el Maestro</p>' : '');
    });
    results.addEventListener('click', e => { const b = e.target.closest('[data-farm]'); if (!b) return; currentFarm = b.dataset.farm; if (b.dataset.pre) done({farmCode: currentFarm, lotKey: b.dataset.pre}); else showFarm(currentFarm); });
    $('[data-draft]', s.body)?.addEventListener('click', () => done({draft: true}));
  });
}

export const initials = name => String(name || '?').replace(/\(.*?\)/g, '').split(/\s+/).filter(w => w.length > 2 || /^\d/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '·';
export const producerRow = (p, {last = null, open = 0, overdue = 0, sub = null} = {}) => `<a class="vc-item" href="#/productor/${esc(p.code)}"><span class="vc-avatar">${esc(initials(p.name))}</span>
  <span class="vc-item__body"><span class="vc-item__title">${esc(p.name)}</span><span class="vc-item__sub">${esc(sub ?? ['Cód. ' + p.code, p.zone, last ? 'Último registro ' + fdate(last) : 'Sin registros'].filter(Boolean).join(' · '))}</span></span>
  <span class="vc-item__side">${overdue ? `<span class="vc-chip vc-chip--err">${overdue} vencido${overdue > 1 ? 's' : ''}</span>` : open ? `<span class="vc-chip vc-chip--warn">${open} abierto${open > 1 ? 's' : ''}</span>` : ''}${icon('chevron')}</span></a>`;

/* ---------- Contexto de trabajo ----------
   Tres cosas distintas, siempre rotuladas: DÓNDE ESTÁS (GPS), DÓNDE SE REGISTRARÁ (destino) y la última suerte atendida. */
const place = x => `${x.farm?.name || x.record?.farm?.name || x.name || ''} · ${x.lotKey || x.record ? 'Suerte ' + (x.record?.identity.lot || lotNum(x.lotKey)) : 'Finca completa'}`;
const whyNoGps = () => ({denegado: 'Sin permiso de ubicación', fuera: 'Fuera de una suerte identificada', apagado: 'Ubicación apagada', buscando: 'Buscando señal GPS…', 'sin-senal': 'Sin señal GPS'})[gps.state] || 'Ubicación aproximada';
async function hereData(context = null) {
  const t = await M.resolveTarget({context}), [near, last] = await Promise.all([t.detected ? [] : M.nearbyLots(), M.lastAttended().catch(() => null)]);
  return {t, near, last};
}
function hereHtml(d, error = null) {
  if (error) return `<span class="vc-loc__ic">${icon('alert')}</span><div class="vc-loc__body"><strong>Maestro no disponible todavía</strong><span>${esc(error)} · podés registrar evidencias y completarlas después.</span></div>`;
  const {t, near, last} = d, acc = gps.fix ? `±${gps.fix.accuracy} m` : '', det = t.detected?.record, c = det ? agroCard(det, new Date().toISOString()) : null;
  const facts = c ? [c.variety, c.age !== null ? ageLabel(c.age) : '', c.type === 'planta' ? 'Planta' : c.cuts ? `Soca · ${c.cuts}.º corte` : '', c.irrigation, c.phenology?.stage ? `${c.phenology.stage} (probable)` : ''].filter(Boolean) : [];
  const now = det ? `<span class="vc-loc__ic is-gps">${icon('locate')}</span><div class="vc-loc__body" data-now="${esc(det.key)}"><small class="vc-loc__k">Estás en</small><strong>${esc(place({record: det, lotKey: det.key}))}</strong>
      <span>${esc([`GPS ${acc}`, `código ${det.identity.lotCode}`].join(' · '))}</span>${facts.length ? `<span class="vc-loc__facts">${facts.map(esc).join(' · ')}</span>` : ''}</div>
      <div class="vc-loc__acts"><a class="vc-btn vc-btn--sm" href="#/suerte/${encodeURIComponent(det.key)}">Ficha</a><a class="vc-btn vc-btn--sm" href="#/productor/${esc(det.identity.farmCode)}">Expediente</a></div>`
    : `<span class="vc-loc__ic">${icon('locate')}</span><div class="vc-loc__body" data-now=""><small class="vc-loc__k">Tu ubicación</small><strong>${esc(whyNoGps())}</strong><span>${esc(near.length ? `Lectura ${acc}: no alcanza para asegurar la suerte. Tocá la correcta:` : gps.fix && ['aproximada', 'fuera'].includes(gps.state) ? `GPS ${acc}` : 'El GPS ayuda, pero no es obligatorio.')}</span>
      ${near.length ? `<div class="vc-near">${near.map(n => `<button class="vc-btn vc-btn--sm" type="button" data-near="${esc(n.record.key)}">${esc(n.record.farm.name)} · ${esc(n.record.identity.lot)}</button>`).join('')}</div>` : ''}</div>
      ${['apagado', 'sin-senal'].includes(gps.state) ? `<div class="vc-loc__acts"><button class="vc-btn vc-btn--sm" type="button" data-gps-on>Activar GPS</button></div>` : ''}`;
  const until = t.pinnedAt ? ftime(new Date(Date.parse(t.pinnedAt) + M.PIN_MS).toISOString()) : '';
  const warn = t.discrepancy ? `<p class="vc-loc__warn">${icon('alert')}El GPS indica ${t.discrepancy === 'farm' ? `otra finca (${esc(place({record: det, lotKey: det.key}))})` : `la suerte ${esc(det.identity.lot)}`}. Se pedirá confirmar antes de guardar.</p>` : '';
  const dest = t.source === 'gps' ? `<div><small>Se registrará en</small><b>La suerte donde estás</b></div><button class="vc-btn vc-btn--sm" type="button" data-choose>Fijar otra</button>`
    : t.farmCode ? `<div><small>Se registrará en</small><b>${esc(place(t))}</b><span>${t.source === 'manual' ? `Elegida manualmente · hasta las ${esc(until)}` : 'Destino de este registro'}</span>${warn}</div>${t.source === 'manual' ? `<button class="vc-icon-btn" type="button" data-clear aria-label="Quitar el destino fijado y usar la ubicación">${icon('x')}</button>` : ''}`
    : `<div><small>Se registrará en</small><b>Sin finca seleccionada</b><span>Se preguntará al guardar.</span></div><button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-choose>Elegir finca</button>`;
  const hist = !t.farmCode && t.previous ? {...t.previous, k: 'Selección anterior'} : last && last.lotKey !== t.lotKey && last.lotKey !== det?.key ? {...last, k: 'Última suerte atendida'} : null;
  return `${now}<div class="vc-dest" data-dest="${t.source || ''}">${dest}</div>${hist ? `<div class="vc-dest vc-dest--last" data-last-lot><div><small>${hist.k}</small><span>${esc(place(hist))} · ${esc(relTime(hist.at))}</span></div><button class="vc-link" type="button" data-use-last="${esc(hist.farmCode)}|${esc(hist.lotKey || '')}">Usar</button></div>` : ''}`;
}
async function renderHere(box) {
  try { box.innerHTML = hereHtml(await hereData()); } catch (e) { box.innerHTML = hereHtml(null, e.message); }
}
/** Acciones de la tarjeta de ubicación que FIJAN un destino (siempre un toque explícito). Devuelve true si cambió. */
async function pinFrom(e) {
  const near = e.target.closest('[data-near]'), last = e.target.closest('[data-use-last]');
  if (near) { await M.setManualTarget(near.dataset.near.split('|')[0], near.dataset.near); return true; }
  if (last) { const [farm, ...rest] = last.dataset.useLast.split('|'); await M.setManualTarget(farm, rest.join('|') || null); return true; }
  if (e.target.closest('[data-clear]')) { await M.clearTarget(); return true; }
  if (e.target.closest('[data-choose],[data-change]')) { const c = await chooseTarget({title: 'Fijar dónde se registrará'}); if (!c?.farmCode) return false; await M.setManualTarget(c.farmCode, c.lotKey); return true; }
  return false;
}
function bindHere(el) {
  el.addEventListener('click', async e => {
    const box = $('[data-here]', el); if (!box || !box.contains(e.target)) return;
    if (e.target.closest('[data-gps-on]')) { startGps(); await store.setSetting('gpsAuto', true); }
    if (await pinFrom(e)) await renderHere(box);
  });
}
/* Destino explícito que contradice al GPS: confirmación ANTES de guardar. Se pregunta una vez por cada combinación de
   destino y lugar (no en cada registro de la misma jornada en la misma suerte); si el teléfono cambia de suerte, vuelve
   a preguntar. */
const placeOk = new Set();
/** `fixed`: el formulario ya está ligado a una hacienda (no puede mudarse solo a la del GPS).
    Devuelve el destino confirmado {farmCode, lotKey, …}, {unassigned: true} (solo con `allowNone`) o null si se canceló. */
export async function confirmPlace(t, {what = 'el registro', allowNone = false, fixed = false} = {}) {
  if (!t?.discrepancy) return t;
  const key = `${t.farmCode}|${t.lotKey}→${t.detected.lotKey}`; if (placeOk.has(key)) return t;
  const det = t.detected.record, r = await askBox(`<p><b>El teléfono está en otro lugar.</b></p><dl class="vc-ask__dl"><div><dt>Elegiste</dt><dd>${esc(place(t))}</dd></div><div><dt>Estás en</dt><dd>${esc(place({record: det, lotKey: det.key}))} <span class="vc-muted">GPS ±${gps.fix?.accuracy ?? '?'} m</span></dd></div></dl>`,
    [{id: 'elegido', label: 'Guardar en lo que elegí', sub: place(t)}, ...(fixed ? [{id: 'revisar', label: 'Volver al formulario', sub: 'Para corregir la hacienda o la suerte'}] : [{id: 'gps', label: 'Guardar donde estoy', sub: place({record: det, lotKey: det.key}), kind: 'primary'}]), ...(allowNone ? [{id: 'nada', label: 'Dejar sin identificar', sub: 'Se completa después'}] : [])], {title: `¿Dónde se guarda ${what}?`});
  if (r === 'elegido') { placeOk.add(key); return t; }
  if (r === 'gps') return {...t, farmCode: t.detected.farmCode, farm: det.farm, lotKey: det.key, record: det, source: 'gps', discrepancy: null};
  return r === 'nada' ? {unassigned: true} : null;
}
/** Destino explícito que trae la dirección (?finca=…&suerte=…): vale solo para ese formulario. */
export const contextOf = params => params.get('finca') ? {farmCode: params.get('finca'), lotKey: params.get('suerte') || null} : null;
export const placeQuery = (farmCode, lotKey = null) => `finca=${encodeURIComponent(farmCode)}${lotKey ? '&suerte=' + encodeURIComponent(lotKey) : ''}`;

/* ---------- Evidencia rápida: foto → identificar → comentar → etiquetar/compartir. Nunca crea una visita. ---------- */
/** `context`: destino explícito de la pantalla (suerte o mapa). El destino se CONGELA al tocar el botón: al volver de la
    cámara el GPS puede tardar o indicar otra suerte, y la foto es de donde se tomó. */
export function bindEvidence(el, {visit = null, context = null, join = null} = {}) {
  let capture = null, frozen = null, saving = false;
  const freeze = () => { frozen = {at: Date.now(), t: M.resolveTarget({context: typeof context === 'function' ? context() : context}).catch(() => null)}; };
  el.addEventListener('pointerdown', e => { if (e.target.closest('[data-capture]')) { capture = beginCapture(); freeze(); } });
  el.addEventListener('change', async e => {
    const input = e.target; if (!input.matches('[data-evidence],[data-evidence-gallery]') || !input.files?.length) return;
    const files = [...input.files], source = input.matches('[data-evidence-gallery]') ? 'gallery' : 'camera'; input.value = '';
    if (saving) return; saving = true;
    try {
      let ctx = null, old = 0;
      if (visit?.producer) ctx = {producer: visit.producer, lotKey: visit.lotKeys.length === 1 ? visit.lotKeys[0] : null, record: M.recordOf(visit, visit.lotKeys[0]), dataVersion: visit.masterSnapshot?.dataVersion ?? null};
      else if (join?.()?.context) ctx = join().context;   // otra foto de la misma captura: mismo lugar, sin volver a preguntar
      else {
        if (!frozen || Date.now() - frozen.at > 15 * 60000) freeze();
        let t = await frozen.t;
        // Una foto antigua de la galería no es del lugar donde está ahora el teléfono: no se le asigna por GPS.
        old = source === 'gallery' && t?.source === 'gps' ? files.filter(f => f.lastModified && Date.now() - f.lastModified > 30 * 60000).length : 0;
        if (old) t = null;
        else if (t?.farmCode) t = await confirmPlace(t, {what: 'la foto', allowNone: true}) || {unassigned: true};   // la foto nunca se pierde
        if (t?.farmCode) ctx = await M.contextFor(t.farmCode, t.lotKey).catch(() => null);
      }
      const added = await addPhotos(files, source, source === 'camera' ? capture || beginCapture() : null, {visitId: visit?.id || null, context: ctx || {producer: null, lotKey: null, record: null, dataVersion: null}, onChange: () => {}});
      capture = null; frozen = null;
      if (old) toast('Fotos anteriores de la galería: indicá a qué suerte pertenecen (no se usó tu ubicación actual)');
      if (!added.length) return;
      const more = join?.(), ids = [...(more?.ids || []), ...added.map(p => p.id)], to = `#/evidencia/${added[0].id}${ids.length > 1 ? '?grupo=' + ids.join(',') : ''}`;
      if (more) { await view.flush?.(); if (more.category) for (const p of added) await M.savePhotoInfo(p.id, {category: more.category}); finishTo(to); } else location.hash = to;
    } finally { saving = false; }
  });
}
const evidenceInput = (label = 'Evidencia rápida', cls = 'vc-quick__a', ill = false) => `<label class="${cls}" data-capture>${ill ? `<span class="vc-quick__ill">${agroIllustration('evidencia')}</span>` : icon('camera')}<span>${label}</span><input type="file" accept="image/*" capture="environment" data-evidence hidden></label>`;

/* ---------- Inicio ---------- */
const PERIODS = {hoy: ['Hoy', 0], semana: ['7 días', 6], mes: ['30 días', 29]};
const since = key => civilAddDays(civilToday(), -PERIODS[key][1]);   // fecha civil de Managua
export async function viewHome() {
  const [authorName, period] = await Promise.all([M.author().catch(() => ''), store.getSetting('homePeriod', 'semana').catch(() => 'semana')]);
  const hour = civilParts().hour, greet = hour < 12 ? 'Buenos días' : hour < 18 ? 'Buenas tardes' : 'Buenas noches';
  const el = mount(`
    <section class="vc-greet"><div><p class="vc-greet__hi">${greet}${authorName ? ', ' + esc(authorName.split(' ')[0]) : ''} · ${fdate(new Date().toISOString())}</p><h1>Mi gestión de campo</h1></div></section>
    <section class="vc-loc vc-loc--rich" data-here><span class="vc-muted vc-small">Buscando el contexto de trabajo…</span></section>
    <section class="vc-quick4" aria-label="Registrar">
      ${evidenceInput('Evidencia rápida', 'vc-quick__a vc-quick__a--primary vc-act--evidencia', true)}
      <a class="vc-quick__a vc-act--hallazgo" href="#/registrar?accion=hallazgo"><span class="vc-quick__ill">${agroIllustration('hallazgo')}</span><span>Hallazgo de campo</span></a>
      <a class="vc-quick__a vc-act--visita" href="#/nueva"><span class="vc-quick__ill">${agroIllustration('visita')}</span><span>Visita de campo</span></a>
      <a class="vc-quick__a vc-act--recomendacion" href="#/seguimiento/nuevo?tipo=recomendacion"><span class="vc-quick__ill">${agroIllustration('recomendacion')}</span><span>Recomendación</span></a>
      <a class="vc-quick__a vc-act--solicitud" href="#/solicitud/nueva"><span class="vc-quick__ill">${agroIllustration('solicitud')}</span><span>Solicitud</span></a>
      <a class="vc-quick__a vc-act--seguimiento" href="#/gestion?k=todos&f=abiertos"><span class="vc-quick__ill">${agroIllustration('seguimiento')}</span><span>Dar seguimiento</span></a></section>
    <div data-drafts></div>
    <form class="vc-homesearch" data-search role="search"><label class="vc-search">${icon('search')}<input class="vc-input" type="search" name="q" placeholder="${matchMedia('(min-width: 720px)').matches ? 'Buscar hacienda, productor o suerte (p. ej. 99321)' : 'Hacienda, productor o suerte'}" aria-label="Buscar hacienda, productor o suerte" data-casur-query></label><a class="vc-btn" href="#/mapa">${icon('map')}Mapa</a></form>
    <section class="vc-card vc-kpis2" data-kpis aria-busy="true"><p class="vc-muted">Leyendo los registros de este teléfono…</p></section>
    <div data-pending></div>
    <div class="vc-stack" data-rest></div>
    <nav class="vc-filters vc-homelinks" aria-label="Otras secciones"><a href="#/evidencias">${icon('evidence')}Evidencias</a><a href="#/visitas">${icon('calendar')}Visitas de campo</a><a href="#/informes">${icon('report')}Informes</a><a href="#/datos">${icon('settings')}Datos y respaldos</a></nav>`, 'vc-main--home');
  bindHere(el); bindEvidence(el);
  void renderHere($('[data-here]', el));
  view.cleanup.push(onGps(() => { const box = $('[data-here]', el); if (box && !$('.vc-sheet')) void renderHere(box); }));
  $('[data-search]', el).addEventListener('submit', e => { e.preventDefault(); const q = String(new FormData(e.target).get('q') || '').trim(); location.hash = '#/productores' + (q ? '?q=' + encodeURIComponent(q) : ''); });
  renderDrafts($('[data-drafts]', el));
  let data;
  try { data = await M.everything(); }
  catch (e) { $('[data-kpis]', el).outerHTML = errorCard('No se pudieron leer los registros de este teléfono', e); return; }
  const render = per => {
    const from = since(per), inP = iso => !!iso && civilDate(iso) >= from;
    const visits = data.visits.filter(v => inP(v.startedAt)), field = data.findings.filter(f => (!f.visitId || data.goneVisits.has(f.visitId)) && inP(f.observedAt)), photos = data.photos.filter(p => inP(p.takenAt || p.addedAt));
    const attended = M.attendedProducers({visits, findings: data.findings.filter(f => inP(f.observedAt)), photos});
    const K = R.indicators(data, {from});
    const empty = !data.visits.length && !data.findings.length && !data.photos.length && !data.followups.length;
    // UX01: número protagonista con icono y denominación; el color identifica la familia (visita, hallazgo, evidencia…).
    const stat = (v, l, href, kind = '', ic = 'gestion', fam = '') => `<a class="vc-stat ${kind}" href="${href}"${fam ? ` data-fam="${fam}"` : ''}><span class="vc-stat__ic">${icon(ic)}</span><b>${v}</b><span>${l}</span></a>`;
    const box = $('[data-kpis]', el); box.removeAttribute('aria-busy');
    box.innerHTML = `<div class="vc-card__head"><h2>${icon('gestion')}Gestión</h2><div class="vc-seg vc-seg--sm" role="group" aria-label="Período">${Object.entries(PERIODS).map(([k, [l]]) => `<button type="button" data-period="${k}" aria-pressed="${k === per}">${l}</button>`).join('')}</div></div>
      ${empty ? '<p class="vc-muted vc-small" style="margin-bottom:8px">Todavía no hay registros en este teléfono.</p>' : ''}
      <div class="vc-stats">${stat(visits.length, 'Visitas de campo', '#/visitas', '', 'calendar', 'visita')}${stat(field.length, 'Hallazgos de campo', '#/gestion?k=hallazgos&f=todos', '', 'malezas', 'hallazgo')}${stat(photos.length, 'Evidencias', '#/evidencias', '', 'camera', 'evidencia')}
        ${stat(attended.size, 'Productores atendidos', '#/productores?f=atendidos', '', 'users', 'productor')}${stat(K.attentionsOther + K.attentionsField, 'Atenciones al productor', '#/gestion?k=atencion&f=todos', '', 'atencion', 'productor')}${stat(K.recommendations, 'Recomendaciones emitidas', '#/gestion?k=recomendacion', '', 'report', 'hallazgo')}${stat(K.requestsReceived, 'Solicitudes recibidas', '#/gestion?k=solicitud', '', 'clipboard', 'solicitud')}${stat(K.realPending, 'Seguimientos y compromisos', '#/gestion?k=todos&f=agenda', K.realPending ? 'is-pend' : '', 'seguimiento', 'seguimiento')}${K.overdue ? stat(K.overdue, 'Vencidos', '#/gestion?k=todos&f=vencidos', 'is-err', 'alert') : ''}</div>`;
  };
  render(period);
  $('[data-kpis]', el).addEventListener('click', async e => { const b = e.target.closest('[data-period]'); if (b) { await store.setSetting('homePeriod', b.dataset.period); render(b.dataset.period); } });
  // Por completar: nada incompleto se oculta ni se borra.
  const unidentified = data.photos.filter(p => !M.producerOf(p) && !p.visitId && !p.findingId && !p.followupId), drafts = data.findings.filter(f => !M.producerOf(f));
  const pend = [
    ...data.incompleteVisits.map(v => `<a class="vc-item" href="#/visita/${esc(v.id)}"><span class="vc-item__ic">${icon('calendar')}</span><span class="vc-item__body"><span class="vc-item__title">Visita sin productor (versión anterior)</span><span class="vc-item__sub">Creada ${fdate(v.createdAt)} · completala o dejala como está</span></span>${icon('chevron')}</a>`),
    unidentified.length ? `<a class="vc-item" href="#/evidencias?f=sin-identificar"><span class="vc-item__ic">${icon('camera')}</span><span class="vc-item__body"><span class="vc-item__title">${plural(unidentified.length, 'evidencia sin identificar', 'evidencias sin identificar')}</span><span class="vc-item__sub">Indicá la hacienda y la suerte para etiquetarlas</span></span>${icon('chevron')}</a>` : '',
    ...drafts.map(f => `<a class="vc-item" href="#/hallazgo/${esc(f.id)}"><span class="vc-item__ic">${icon(category(f.category).icon)}</span><span class="vc-item__body"><span class="vc-item__title">${esc(category(f.category).label)} por identificar</span><span class="vc-item__sub">${fdt(f.observedAt)}</span></span>${icon('chevron')}</a>`),
  ].filter(Boolean);
  // UX01: lista compacta (dos columnas en pantallas anchas), sin ocultar ni recortar ningún registro.
  if (pend.length) $('[data-pending]', el).innerHTML = `<section class="vc-card vc-card--pending"><div class="vc-card__head"><h2>${icon('clock')}Por completar</h2><span class="vc-chip vc-chip--warn" data-pending-n>${pend.length}</span></div><div class="vc-list vc-list--compact">${pend.join('')}</div></section>`;
  // Agenda: SOLO compromisos explícitos y seguimientos que el usuario activó (vencidos y próximos 7 días).
  const agenda = R.agenda(data, {horizonDays: 7}).slice(0, 6);
  const open = data.visits.filter(v => v.status === 'abierta').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const recent = [...data.findings.filter(M.producerOf).map(f => [f.producer, f.observedAt]), ...data.visits.map(v => [v.producer, v.startedAt]), ...data.photos.filter(M.producerOf).map(p => [p.producer, p.takenAt || p.addedAt])]
    .sort((a, b) => String(b[1]).localeCompare(String(a[1])));
  const recentProducers = [...new Map(recent.map(([p, at]) => [p.code, {p, at}])).values()].slice(0, 4);
  $('[data-rest]', el).innerHTML = `
    ${agenda.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('flag')}Agenda: seguimientos y compromisos</h2><a href="#/gestion?k=todos&f=agenda">Ver todo</a></div><div class="vc-list">${agenda.map(a => a.type === 'seguimiento' ? followupRow(a.record) : a.type === 'hallazgo' ? findingRow(a.record) : visitRow(a.record)).join('')}</div></section>` : ''}
    ${open.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('calendar')}Visitas de campo en curso</h2></div><div class="vc-list">${open.map(v => visitRow(v, {findings: data.findings.filter(f => f.visitId === v.id).length, photos: data.photos.filter(p => p.visitId === v.id).length})).join('')}</div></section>` : ''}
    ${recentProducers.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('users')}Atendidos recientemente</h2><a href="#/productores">Catálogo</a></div><div class="vc-list">${recentProducers.map(({p, at}) => producerRow(p, {last: at, open: [...data.findings, ...data.followups].filter(f => (f.producer?.code || f.producerCode) === p.code && R.isRealPending(f)).length})).join('')}</div></section>` : ''}`;
}

/** Formularios empezados y no guardados: se continúan o se descartan, siempre de forma explícita. */
function renderDrafts(box) {
  const list = store.listDrafts();
  box.innerHTML = list.length ? `<section class="vc-card vc-card--pending" data-drafts-card><div class="vc-card__head"><h2>${icon('edit')}Borradores sin guardar</h2><span class="vc-chip vc-chip--warn">${list.length}</span></div><div class="vc-list">${list.map(d => `<div class="vc-item" data-draft-id="${esc(d.id)}"><span class="vc-item__body"><span class="vc-item__title">${esc(d.title || 'Formulario')}</span><span class="vc-item__sub">${d.unsaved ? '<b>Sin guardar en el teléfono</b> · se pierde si cerrás la app' : `Escrito ${esc(relTime(d.at))}`}</span></span><button class="vc-btn vc-btn--sm" type="button" data-drop>Descartar</button><a class="vc-btn vc-btn--sm vc-btn--primary" href="${esc(resumeHash(d))}">Continuar</a></div>`).join('')}</div></section>` : '';
  box.onclick = async e => {
    const b = e.target.closest('[data-drop]'); if (!b) return;
    if (await confirmBox('¿Descartar este borrador? Lo escrito no se podrá recuperar.', {ok: 'Descartar', danger: true})) { store.deleteDraft(b.closest('[data-draft-id]').dataset.draftId); renderDrafts(box); }
  };
}

/* ---------- Registrar ---------- */
/* Ilustración de cada operación (colección agronómica CASUR). */
const OP_ILL = {evidencia: 'evidencia', hallazgo: 'hallazgo', visita: 'visita', solicitud: 'solicitud', atencion: 'atencion', recomendacion: 'recomendacion', compromiso: 'compromiso', seguimiento: 'seguimiento'};
const OP_HREF = {hallazgo: '#/registrar?accion=hallazgo', visita: '#/nueva', solicitud: '#/solicitud/nueva', atencion: '#/atencion/nueva', recomendacion: '#/seguimiento/nuevo?tipo=recomendacion', compromiso: '#/seguimiento/nuevo?tipo=compromiso', seguimiento: '#/gestion?k=todos&f=agenda'};
const OPS = [['evidencia', 'camera', 'Evidencia rápida', 'Foto, comentario y etiqueta'], ['hallazgo', 'malezas', 'Hallazgo de campo', 'Sin abrir una visita'], ['visita', 'visita', 'Visita de campo', 'Finca o varias suertes'], ['solicitud', 'solicitud', 'Nueva solicitud', 'Insumos, labores o servicios'], ['atencion', 'atencion', 'Atención al productor', 'Campo, oficina, teléfono…'], ['recomendacion', 'recomendacion', 'Recomendación', 'Sin hallazgo ni visita previa'], ['compromiso', 'compromiso', 'Compromiso', 'Acuerdo con el productor'], ['seguimiento', 'seguimiento', 'Agenda', 'Seguimientos y compromisos']];
export async function viewCapture(params) {
  const editing = params.get('hallazgo'), context = contextOf(params);   // destino explícito de la pantalla de origen
  let finding = editing ? await M.getLive('findings', editing, 'El hallazgo no existe en este teléfono.') : null;
  let visit = finding?.visitId ? await store.get('visits', finding.visitId) : null;
  const intoVisit = !finding && params.get('visita') ? await M.getLive('visits', params.get('visita'), 'La visita no existe en este teléfono.') : null;   // registrar dentro de una visita de campo
  const favs = await store.getSetting('favorites', DEFAULT_FAVORITES), recents = await store.getSetting('recentCats', []);
  const el = mount(`<section class="vc-ctx" data-target></section>
    <section class="vc-card" data-cats-card ${finding ? 'hidden' : ''}></section><section data-form></section>`);
  let timer = null, saving = Promise.resolve(), recDraft = null, dirty = 0, copied = false, flushing = false, typed = '';   // dirty: cambios sin confirmar · copied: la ÚLTIMA versión tiene copia de emergencia
  let shown = null, chosen = context;   // `shown`: el destino que el técnico está viendo; con ese se guarda
  const rid = store.newId('hallazgo');   // un formulario = un hallazgo, aunque el toque se repita
  const renderTarget = async () => {
    const box = $('[data-target]', el);
    if (finding) {
      const p = M.producerOf(finding);
      box.innerHTML = `<span class="vc-loc__ic">${icon(p ? 'pin' : 'clock')}</span><div class="vc-loc__body"><strong>${p ? `${esc(p.name)} · ${finding.lotKey ? 'Suerte ' + esc(lotNum(finding.lotKey)) : 'Finca completa'}` : 'Hallazgo por identificar'}</strong>
        <span>${fdt(finding.observedAt)}${finding.gps?.source === 'device' ? ` · GPS ±${finding.gps.accuracy} m` : ''} · ${finding.visitId ? 'en una visita de campo' : 'hallazgo de campo'}</span></div>
        ${!finding.visitId ? `<button class="vc-btn vc-btn--sm ${p ? '' : 'vc-btn--primary'}" type="button" data-identify>${p ? 'Cambiar' : 'Identificar'}</button>` : ''}`;
      return;
    }
    if (intoVisit) {
      box.innerHTML = `<span class="vc-loc__ic">${icon('calendar')}</span><div class="vc-loc__body"><strong>${esc(intoVisit.producer?.name || 'Visita sin productor')}</strong><span>Visita de campo del ${fdt(intoVisit.startedAt)}${intoVisit.scope === 'finca' ? ' · Finca completa' : ' · Suertes ' + esc(intoVisit.lotKeys.map(lotNum).join(', '))}</span></div><a class="vc-btn vc-btn--sm" href="#/visita/${esc(intoVisit.id)}">Visita</a>`;
      return;
    }
    let cur; try { cur = shown = await M.resolveTarget({context: chosen}); } catch (e) { box.innerHTML = hereHtml(null, e.message); return; }
    box.innerHTML = cur.farmCode ? `<span class="vc-loc__ic ${cur.source === 'gps' ? 'is-gps' : ''}">${icon(cur.source === 'gps' ? 'locate' : 'pin')}</span>
        <div class="vc-loc__body"><strong>${esc(cur.farm?.name)} · ${cur.record ? 'Suerte ' + esc(cur.record.identity.lot) : 'Finca completa'}</strong><span>${cur.source === 'gps' ? `Detectada por GPS ±${gps.fix?.accuracy ?? '?'} m` : cur.source === 'manual' ? 'Elegida manualmente' : 'Destino de este registro'} · ${fdt(new Date().toISOString())}</span>
        ${cur.discrepancy ? `<p class="vc-loc__warn">${icon('info')}El GPS indica ${cur.discrepancy === 'farm' ? 'otra finca' : 'la suerte ' + esc(cur.detected.record.identity.lot)}. Se pedirá confirmar antes de guardar.</p>` : ''}</div>
        <button class="vc-btn vc-btn--sm" type="button" data-change>Cambiar</button>`
      : `<span class="vc-loc__ic">${icon('locate')}</span><div class="vc-loc__body"><strong>¿Dónde estás trabajando?</strong><span>${esc(whyNoGps())} · el GPS no es obligatorio</span></div><button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-change>Elegir finca</button>`;
  };
  /** «¿Qué vas a registrar?»: las cuatro operaciones y el hallazgo por familia (un toque). */
  const renderCats = (all = params.get('todas') === '1') => {
    const order = [...new Set([...recents, ...favs])].slice(0, 8);
    const fams = Object.entries(FAMILIES).map(([k, f]) => [k, f, (all ? f.ids : f.ids.filter(id => order.includes(id))).map(category)]).filter(([, , l]) => l.length);
    const onlyFinding = params.get('accion') === 'hallazgo' || intoVisit;
    $('[data-cats-card]', el).innerHTML = `${onlyFinding ? '' : `<div class="vc-card__head"><h1>¿Qué vas a registrar?</h1></div>
      <div class="vc-ops">${OPS.map(([k, ic, l, sub]) => k === 'evidencia' ? `<label class="vc-op" data-op="${k}" data-capture><span class="vc-op__ill">${agroIllustration(OP_ILL[k])}</span><span><b>${l}</b><small>${sub}</small></span><input type="file" accept="image/*" capture="environment" data-evidence hidden></label>`
        : `<a class="vc-op" data-op="${k}" href="${OP_HREF[k]}"><span class="vc-op__ill">${agroIllustration(OP_ILL[k])}</span><span><b>${l}</b><small>${sub}</small></span></a>`).join('')}</div>
      <label class="vc-link vc-galleryimport">${icon('image')}Importar fotos desde la galería<input type="file" accept="image/*" multiple data-evidence-gallery hidden></label>`}
      <div class="vc-card__head" style="margin-top:${onlyFinding ? 0 : 14}px"><div><h2>${icon('hallazgo')}${intoVisit ? 'Hallazgo en esta visita' : 'Hallazgo de campo'}</h2><p class="vc-muted vc-small">Elegí lo observado: queda guardado al instante${intoVisit ? '' : ', sin abrir una visita'}. Los detalles son opcionales.</p></div></div>
      <div class="vc-families">${fams.map(([k, f, list]) => `<div class="vc-family" data-n="${list.length}" style="--fam:${f.color};--fam-soft:${f.soft};--n:${list.length}"><p class="vc-family__t">${esc(f.label)}</p><div class="vc-family__chips">
        ${list.map(c => `<button class="vc-catchip" type="button" data-cat="${c.id}" aria-pressed="${finding?.category === c.id}"><span class="vc-catchip__ill">${agroIllustration(c.icon)}</span><span class="vc-catchip__l">${esc(c.label)}</span></button>`).join('')}</div></div>`).join('')}</div>
      ${all ? '' : `<button class="vc-link" type="button" data-more style="margin-top:6px">${icon('more')} Ver todo el catálogo (${CATEGORIES.length})</button>`}`;
  };
  await renderTarget(); renderCats(); if (finding) await renderForm();
  bindEvidence(el, {visit: intoVisit, context: () => chosen});
  view.cleanup.push(onGps(() => { if (!finding && !$('.vc-sheet')) void renderTarget(); }));

  async function renderForm() {
    const rec = finding.record || M.recordOf(visit, finding.lotKey);
    const fus = await M.liveBy('followups', 'findingId', finding.id);
    const cat = category(finding.category), sev = finding.severity?.source === 'tecnico' ? finding.severity.value : '';
    const prod = M.producerOf(finding);
    $('[data-form]', el).innerHTML = `<div class="vc-card vc-form vc-fform" data-autosave style="${famVars(finding.category)}">
      <div class="vc-card__head">${familyBadge(finding.category)}<span class="vc-chip vc-chip--ok" data-saved>${icon('check')}Guardado</span></div>
      ${prod ? agroContextHtml({producer: prod, records: rec ? [rec] : [], at: finding.observedAt, scope: finding.lotKey ? 'suertes' : 'finca', histNote: false}) : ''}
      ${retroNote(visit, rec, finding.observedAt)}
      ${rec ? `<div class="vc-chips">${phenologyHtml(rec, finding.observedAt, finding.phenology?.corrected)}</div>` : ''}
      <section class="vc-fsec" data-fsec="observacion"><h3 class="vc-fsec__t">${icon('edit')}Observación y evidencias</h3>
        <label class="vc-field"><span>Observación</span><textarea data-f="observation" rows="3" placeholder="Opcional · usá el micrófono del teclado para dictar">${esc(finding.observation)}</textarea></label>
        <div><p class="vc-label" style="margin-bottom:6px">Fotografías</p><div data-gal></div></div></section>
      <section class="vc-fsec" data-fsec="diagnostico"><h3 class="vc-fsec__t">${icon('info')}Diagnóstico <small>opcional</small></h3>
        <label class="vc-field"><span>Diagnóstico o hipótesis <span class="vc-muted">(lo escribe el técnico)</span></span><textarea data-f="diagnosis" rows="2" placeholder="Ej.: probable deficiencia de nitrógeno; confirmar con análisis">${esc(finding.diagnosis || '')}</textarea></label></section>
      <section class="vc-fsec vc-fsec--rec" data-fsec="recomendacion"><h3 class="vc-fsec__t">${icon('recomendacion')}Recomendación <small>opcional</small></h3>
        ${fus.filter(f => f.kind === 'recomendacion').map(followupCard).join('')}
        <div class="vc-toolbar vc-toolbar--area"><textarea class="vc-input" rows="2" data-rec aria-label="Nueva recomendación" placeholder="Ej.: control de malezas en la cabecera"></textarea><button class="vc-btn vc-btn--soft" type="button" data-add-rec>Agregar</button></div>
        <p class="vc-muted vc-small">Emitir una recomendación no la da por ejecutada: su ejecución y verificación se registran después, si corresponde.</p></section>
      <details class="vc-details" ${Object.keys(finding.details || {}).length || sev ? 'open' : ''}><summary>${icon('clipboard')}Detalles técnicos <span class="vc-muted vc-small">(opcionales)</span>${icon('chevron')}</summary>
        <div class="vc-details__body"><label class="vc-field"><span>Categoría del hallazgo</span><select data-fcat>${CATEGORIES.map(c => `<option value="${c.id}" ${c.id === finding.category ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>${detailsFields(finding.category, finding.details)}
          <fieldset class="vc-field" style="border:0;padding:0;margin:0"><legend class="vc-label">Severidad evaluada <span class="vc-muted">· sugerida para ${esc(cat.label.toLowerCase())}: ${esc(cat.suggested)}</span></legend>
            <div class="vc-opts">${SEVERITY.map(s => `<label class="vc-opt"><input type="radio" name="sev" value="${s}" ${sev === s ? 'checked' : ''} data-sev><span>${s}</span></label>`).join('')}<label class="vc-opt"><input type="radio" name="sev" value="" ${sev ? '' : 'checked'} data-sev><span>Sin evaluar</span></label></div></fieldset>
          ${rec && finding.phenology?.computed ? `<label class="vc-field"><span>Etapa observada (si difiere de la probable)</span><select data-stage><option value="">Igual a la probable: ${esc(finding.phenology.computed)}</option>${stageOptions(finding.phenology.corrected)}</select></label>` : ''}
          <div class="vc-grid2"><label class="vc-field"><span>Fecha y hora del hallazgo</span><input type="datetime-local" data-observed value="${esc(localInput(finding.observedAt))}"></label>
          <label class="vc-field"><span>Técnico responsable</span><input data-f="author" value="${esc(finding.author || '')}" autocomplete="name"></label></div>
        </div></details>
      <p class="vc-muted vc-small vc-gpsline">${finding.gps?.source === 'device' ? `${icon('locate')} Ubicación del teléfono al registrar · ±${finding.gps.accuracy} m` : 'Sin ubicación GPS: el registro es igual de válido.'}</p>
      <div class="vc-row-actions"><button class="vc-btn" type="button" data-another>Registrar otro</button><a class="vc-btn vc-btn--primary" href="#/hallazgo/${esc(finding.id)}">Listo</a></div></div>`;
    const form = $('[data-form]', el);
    await mountGallery($('[data-gal]', form), async () => M.liveBy('photos', 'findingId', finding.id),
      {visit, visitId: finding.visitId, findingId: finding.id, lotKey: finding.lotKey, finding, findingFor: () => finding, recordFor: () => rec});
    form.oninput = form.onchange = e => { if (e.target.matches('[data-rec],[data-big]')) return; if (e.type === 'change' && e.target.matches('[data-fcat]')) { void changeCategory(); return; } schedule(); };
    recDraft?.leave(); recDraft = openDraft({form: 'recomendacion-rapida', key: finding.id, store: 'followups', main: 'recomendacion', title: `Recomendación · ${cat.label}`, hash: '#/registrar?hallazgo=' + finding.id});
    recDraft.bind($('[data-rec]', form).closest('.vc-toolbar'));
  }
  function collect() {
    const form = $('[data-form]', el), next = {...finding};
    for (const k of ['observation', 'diagnosis', 'author']) { const i = $(`[data-f="${k}"]`, form); if (i) next[k] = i.value; }
    // Solo se leen los detalles a la vista: los de una categoría anterior se conservan (y vuelven si se la elige de nuevo).
    const shown = new Set((category(finding.category).details || []).map(d => d.id));
    next.details = {...Object.fromEntries(Object.entries(finding.details || {}).filter(([k]) => !shown.has(k))), ...readDetails(form)};
    const sev = $('[data-sev]:checked', form)?.value; next.severity = !sev ? (finding.severity?.source === 'tecnico' ? null : finding.severity ?? null) : finding.severity?.source === 'tecnico' && finding.severity.value === sev ? finding.severity : {value: sev, source: 'tecnico', at: new Date().toISOString()};
    const st = $('[data-stage]', form); if (st && next.phenology) next.phenology = {...next.phenology, corrected: st.value || null};
    const ob = $('[data-observed]', form); if (ob?.value) next.observedAt = fromLocalInput(ob.value, finding.observedAt);
    return next;
  }
  function schedule() {
    // Perder el foco repite el aviso del navegador sin que haya nada nuevo: no es otra edición.
    const now = JSON.stringify(pendingOf({...collect(), severity: $('[data-sev]:checked', el)?.value || null})); if (now === typed && dirty) return; typed = now;
    const s = $('[data-saved]', el); if (s) { s.className = 'vc-chip vc-chip--warn'; s.textContent = 'Guardando…'; }
    dirty++; copied = store.keepPending(finding.id, pendingOf(collect()));      // copia de emergencia inmediata (si el teléfono la acepta)
    clearTimeout(timer); timer = setTimeout(() => { saving = saving.then(save).catch(() => {}); }, 450);   // de a uno: nunca compiten por la misma revisión
  }
  /** Copia de emergencia: solo lo que edita este formulario, y cómo estaba al empezar (para no pisar otros cambios). */
  const pendingOf = next => ({...Object.fromEntries(M.EDITABLE.findings.map(k => [k, next[k] ?? null])), base: Object.fromEntries(M.EDITABLE.findings.map(k => [k, finding[k] ?? null]))});
  async function changeCategory() {
    const to = $('[data-fcat]', el).value; await view.flush?.(); if (to === finding.category) return;
    try { const r = await saveWithCompare('findings', finding, {...finding, category: to}); if (r) finding = r; toast(r ? 'Categoría cambiada a ' + category(to).label : 'La categoría no cambió'); } catch (e) { toast(e.message, {kind: 'error'}); }
    await renderForm();
  }
  /** Otro equipo cambió este hallazgo mientras se escribía y las dos versiones ya están unidas: el formulario se rehace con
      el resultado y lo que se siguió escribiendo entretanto se repone. */
  async function adopt(saved, sent) {
    const form = $('[data-form]', el), KEYS = ['observation', 'diagnosis', 'author'], now = Object.fromEntries(KEYS.map(k => [k, $(`[data-f="${k}"]`, form)?.value]));
    const at = document.activeElement?.dataset?.f, pos = at ? document.activeElement.selectionStart : null;
    finding = saved; await renderForm();
    for (const k of KEYS) { const i = $(`[data-f="${k}"]`, form); if (i && now[k] !== undefined && now[k] !== (sent[k] ?? '')) { i.value = now[k]; i.dispatchEvent(new Event('input', {bubbles: true})); } }
    if (at) { const i = $(`[data-f="${at}"]`, form); i?.focus({preventScroll: true}); try { i?.setSelectionRange(pos, pos); } catch { /* campo sin selección */ } }
  }
  async function save() {
    const next = collect(), n = dirty;
    try {
      const saved = await saveWithCompare('findings', finding, next, {silent: () => flushing});
      if (saved === undefined) { const s = $('[data-saved]', el); if (s) { s.className = 'vc-chip vc-chip--err'; s.textContent = 'Sin guardar'; } setTimeout(() => { if (dirty && !flushing && el.isConnected) toast('No se guardó. Lo que escribiste sigue en pantalla.', {kind: 'error'}); }, 150); return; }
      const foreign = saved && diffKeys(saved, next, M.EDITABLE.findings).length > 0;   // otro cambio quedó unido
      if (n === dirty) { dirty = 0; store.clearPending(finding.id); }   // lo escrito mientras se guardaba sigue pendiente
      if (foreign) { await adopt(saved, next); toast('Se unieron los cambios hechos en otro equipo'); } else if (saved) finding = saved;
      const s = $('[data-saved]', el); if (s) { s.className = 'vc-chip vc-chip--ok'; s.innerHTML = `${icon('check')}Guardado`; }
    } catch (e) {
      const s = $('[data-saved]', el); if (s) { s.className = 'vc-chip vc-chip--err'; s.textContent = 'Sin guardar'; }
      e.copied = copied;
      toast('No se pudo guardar: ' + e.message + (e.copied ? '. Queda una copia de emergencia.' : '. Tampoco hay espacio para una copia: no cierres la app.'), {kind: 'error', actions: [{label: 'Reintentar', run: () => { saving = saving.then(save).catch(() => {}); }}]});
      throw e;
    }
  }
  // Al salir de la pantalla (o al actualizar la app con una comparación abierta) no se pregunta: queda lo escrito y la otra versión pasa al historial.
  view.flush = async () => { if (!finding) return; clearTimeout(timer); flushing = true; try { $('[data-compare] .vc-row-actions [data-close]', document)?.click(); await saving; if (dirty || store.readPending(finding.id)) await save(); } finally { flushing = false; } };
  view.unsaved = () => !!finding && dirty > 0 && !copied;   // ni guardado ni copiado: solo en pantalla
  view.cleanup.push(() => { view.flush = null; view.unsaved = null; });

  async function create(catId) {
    let r;
    if (intoVisit) { try { r = await M.quickFinding(catId, {visitId: intoVisit.id, id: rid}); } catch (err) { toast(err.message, {kind: 'error'}); return; } }
    else {
      let t = shown || await M.resolveTarget({context: chosen}).catch(() => null);
      if (!t?.farmCode) {
        const ch = await chooseTarget({title: '¿Dónde lo observaste?', allowDraft: true}); if (!ch) return;
        if (!ch.draft) { chosen = ch; t = await M.resolveTarget({context: ch}); }   // vale para este hallazgo: no queda fijado
      }
      if (t?.farmCode) t = await confirmPlace(t, {what: 'el hallazgo', allowNone: true});
      if (!t) return;                                              // canceló: no se guardó nada
      try { r = t.farmCode ? await M.quickFinding(catId, {id: rid, target: t}) : {finding: await M.createFinding({id: rid, categoryId: catId, gpsFix: latestFix(30000), draft: true}), visit: null}; }
      catch (err) { toast(err.message, {kind: 'error'}); return; }
    }
    finding = r.finding; visit = r.visit;
    await store.setSetting('recentCats', [catId, ...recents.filter(x => x !== catId)].slice(0, 4));
    $('[data-cats-card]', el).hidden = true; await renderTarget(); await renderForm();
    replaceUrl('#/registrar?hallazgo=' + finding.id);
    toast(`${category(finding.category).label} registrado${finding.lotKey ? ' en suerte ' + lotNum(finding.lotKey) : ''}${finding.visitId ? '' : ' · hallazgo de campo'}`, {actions: [{label: 'Deshacer', run: async () => { await M.softDeleteFinding(finding.id); toast('Registro deshecho'); location.hash = '#/registrar'; }}]});
  }
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-change]')) { const c = await chooseTarget(); if (c?.farmCode) { chosen = {farmCode: c.farmCode, lotKey: c.lotKey}; await renderTarget(); } return; }
    if (e.target.closest('[data-identify]')) {
      const c = await chooseTarget({title: 'Identificar hacienda y suerte'}); if (!c?.farmCode) return;
      await view.flush?.(); finding = await M.setFindingContext(finding.id, c.farmCode, c.lotKey); toast('Hallazgo identificado'); await renderTarget(); await renderForm(); return;
    }
    if (e.target.closest('[data-more]')) { renderCats(true); return; }
    if (e.target.closest('[data-capture]')) return;
    const c = e.target.closest('[data-cat]'); if (c && !finding) { await once('hallazgo:' + rid, () => create(c.dataset.cat), c); return; }
    if (e.target.closest('[data-add-rec]')) {
      const input = $('[data-rec]', el), text = input.value.trim(); if (!text) { input.focus(); return; }
      if (!M.producerOf(finding)) { toast('Identificá la hacienda antes de agregar una recomendación'); return; }
      await once('rec:' + finding.id, async () => {
        await view.flush?.(); recDraft.flush(); await M.createFollowup({kind: 'recomendacion', finding, text, id: recDraft.rid('recomendacion')});
        recDraft.done(); toast('Recomendación agregada'); await renderForm();
      }, e.target.closest('[data-add-rec]')); return;
    }
    if (e.target.closest('[data-another]')) {
      await view.flush?.(); // Con destino elegido a mano, «otro» propone el mismo; con GPS, el siguiente toma la ubicación de ese momento.
      const same = !finding?.visitId && M.producerOf(finding) && shown?.source !== 'gps' ? '&' + placeQuery(finding.producer.code, finding.lotKey) : '';
      const keep = finding?.visitId ? '#/registrar?visita=' + finding.visitId : '#/registrar?accion=hallazgo' + same;
      location.hash = keep; if (location.hash === keep) void viewCapture(new URLSearchParams(keep.split('?')[1] || ''));
    }
  });
}

/** Aviso de registro retrospectivo: la fecha es anterior a los datos del Maestro con que se registró. */
export function retroNote(visit, record, at) {
  const dd = dataDateOf(record) || visit?.masterSnapshot?.aforoDate || null;
  if (!dd || !at || civilDate(at) >= dd) return '';
  return `<p class="vc-note vc-note--retro">${icon('clock')}<span><strong>Registro retrospectivo</strong> (${fdate(at)}). Los datos del Maestro son del ${fdate(dd)}: estado, corte y estimados actuales no se atribuyen a esa fecha y la etapa fenológica solo se calcula si hay historial suficiente.</span></p>`;
}

/* ---------- Hallazgo ---------- */
export async function viewFinding(id) {
  const f = await M.getLive('findings', id, 'El hallazgo no existe en este teléfono.');
  const visit = f.visitId ? await store.get('visits', f.visitId) : null, rec = f.record || M.recordOf(visit, f.lotKey), cat = category(f.category), p = M.producerOf(f);
  const fus = await M.liveBy('followups', 'findingId', f.id);
  const details = filledDetails(f.category, f.details), allPh = await M.liveBy('photos', 'findingId', f.id);
  const el = mount(`
    <section class="vc-card vc-fhead" style="${famVars(f.category)}"><div class="vc-card__head">${familyBadge(f.category)}<span class="vc-chips">${stateChip('hallazgo', f.status, f)}${planTag(f)}</span></div>
      <h1>${p ? `${esc(p.name)} · ${f.lotKey ? 'Suerte ' + esc(lotNum(f.lotKey)) : 'Finca completa'}` : 'Hallazgo por identificar'}</h1>
      <p class="vc-muted">${fdt(f.observedAt)} · ${f.gps?.source === 'device' ? `ubicación del teléfono ±${f.gps.accuracy} m` : 'sin ubicación GPS'}${f.severity?.source === 'tecnico' ? ` · Severidad evaluada ${esc(f.severity.value)}` : ''}${f.author ? ' · ' + esc(f.author) : ''}</p>
      <p class="vc-origin-line">${f.visitId ? `${icon('calendar')}<span>Registrado en la <a class="vc-link" href="#/visita/${esc(f.visitId)}">visita de campo del ${fdate(visit?.startedAt)}</a>${goneTag(visit)}</span>` : `${icon('hallazgo')}<span>Hallazgo de campo independiente (sin visita de campo)</span>`}
        ${!f.visitId ? `<button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-identify ${p ? 'hidden' : ''}>Identificar hacienda y suerte</button>` : ''}</p>
      ${relatedHtml('findings', f, {links: {visit}, counts: {'followups:findingId': fus.length, 'photos:findingId': allPh.length}})}
      ${retroNote(visit, rec, f.observedAt)}
      ${p ? agroContextHtml({producer: p, records: rec ? [rec] : [], at: f.observedAt, scope: f.lotKey ? 'suertes' : 'finca', histNote: false}) : ''}
      ${rec ? `<div class="vc-chips" style="margin:10px 0 0">${phenologyHtml(rec, f.observedAt, f.phenology?.corrected)}</div>` : ''}
      ${gpsKept('findings', f)}
      <div class="vc-row-actions vc-row-actions--start"><a class="vc-btn" href="#/registrar?hallazgo=${esc(f.id)}">${icon('edit')}Ampliar o editar</a>${p ? `<button class="vc-btn" type="button" data-move-open>${icon('pin')}Corregir ubicación</button>` : ''}${p ? `<button class="vc-btn vc-btn--primary" type="button" data-communicate>${icon('share')}Comunicar al productor</button>` : ''}<button class="vc-btn" type="button" data-card-img>${icon('report')}Ficha de seguimiento</button><a class="vc-btn" href="#/informe/hallazgo/${esc(f.id)}">${icon('print')}Informe</a><button class="vc-btn" type="button" data-delete>${icon('trash')}Eliminar</button></div></section>
    <section class="vc-card"><div class="vc-card__head"><h2><span class="vc-secnum">1</span>Lo observado</h2></div>
      ${f.observation ? longText(f.observation, {label: 'Observación'}) : '<p class="vc-muted">Sin observación escrita.</p>'}
      ${f.diagnosis ? longText(f.diagnosis, {label: 'Diagnóstico', cls: 'vc-prose vc-diag', lead: 'Diagnóstico o hipótesis:'}) : ''}
      ${details.length ? `<dl class="vc-agro" style="margin-top:12px">${details.map(d => `<div><dt>${esc(d.label)}</dt><dd>${esc(d.value)}</dd></div>`).join('')}</dl>` : ''}
      <div style="margin-top:12px"><div class="vc-card__head" style="margin-bottom:6px"><p class="vc-label">Evidencias</p><span class="vc-muted vc-small" data-count></span></div><div data-gal></div></div></section>
    <section class="vc-card"><div class="vc-card__head"><h2><span class="vc-secnum">2</span>Recomendaciones, solicitudes y compromisos</h2></div>
      <p class="vc-muted vc-small" style="margin-bottom:6px">Cada registro tiene su propio estado: una recomendación emitida no significa que se haya ejecutado.</p>
      ${fus.length ? `<div class="vc-stack">${fus.map(followupCard).join('')}</div>` : '<p class="vc-muted">Sin recomendaciones. Registrar una es opcional.</p>'}
      ${p ? `<div class="vc-row-actions vc-row-actions--start"><a class="vc-btn vc-btn--soft" href="#/seguimiento/nuevo?tipo=recomendacion&hallazgo=${esc(f.id)}">${icon('plus')}Recomendación</a><a class="vc-btn" href="#/seguimiento/nuevo?tipo=solicitud&hallazgo=${esc(f.id)}">${icon('clipboard')}Solicitud</a><a class="vc-btn" href="#/seguimiento/nuevo?tipo=compromiso&hallazgo=${esc(f.id)}">${icon('flag')}Compromiso</a></div>` : '<p class="vc-muted vc-small">Identificá la hacienda para registrar recomendaciones.</p>'}</section>
    <section class="vc-card"><div class="vc-card__head"><h2><span class="vc-secnum">3</span>Estado del hallazgo y cronología</h2><span class="vc-muted vc-small">Seguimiento y verificación son opcionales</span></div>
      <div class="vc-grid2"><label class="vc-field"><span>Estado del hallazgo</span><select data-state>${stateOptions('hallazgo', f.status).map(s => `<option ${s === stateOf('hallazgo', f.status) ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label class="vc-field"><span>Nota</span><textarea data-note rows="1" placeholder="Opcional"></textarea></label></div>
      <div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-apply>Registrar estado</button></div>
      ${p ? planHtml(f) : ''}
      <p class="vc-label" style="margin-top:12px">Cronología</p>${chronologyHtml(f, {followups: fus, photos: allPh})}${changesHtml('findings', f)}</section>
    <p class="vc-syncline" data-sync="findings:${esc(f.id)}"></p>
    ${p ? `<p class="vc-muted vc-small"><a class="vc-link" href="#/productor/${esc(p.code)}">Expediente de ${esc(p.name)}</a>${f.lotKey ? ` · <a class="vc-link" href="#/suerte/${encodeURIComponent(f.lotKey)}">Ficha de la suerte</a>` : ''}</p>` : ''}`);
  let photos = [];
  void paintSync(el);
  bindPlan(el, {schedule: plan => M.scheduleFollowup('findings', f.id, plan), complete: d => M.completeScheduledFollowup('findings', f.id, d), cancel: d => M.cancelScheduledFollowup('findings', f.id, d), after: refresh,
    draft: {key: f.id, title: `Seguimiento · ${cat.label}`, hash: '#/hallazgo/' + f.id}});
  bindRelated(el, 'findings', f, refresh);
  const draft = openDraft({form: 'nota-hallazgo', key: f.id, title: `Nota · ${cat.label}${p ? ' · ' + p.name : ''}`, hash: '#/hallazgo/' + f.id});
  draft.bind($('[data-note]', el).closest('.vc-grid2'), stateGuard(draft, f.status));
  await mountGallery($('[data-gal]', el), async () => M.liveBy('photos', 'findingId', f.id),
    {visit, visitId: f.visitId, findingId: f.id, lotKey: f.lotKey, finding: f, findingFor: () => f, recordFor: () => rec, afterGallery: list => { photos = list; $('[data-count]', el).textContent = list.length; }});
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-move-open]')) { await openLocation('findings', f.id); return; }
    if (e.target.closest('[data-identify]')) { const c = await chooseTarget({title: 'Identificar hacienda y suerte'}); if (c?.farmCode) { await M.setFindingContext(f.id, c.farmCode, c.lotKey); toast('Hallazgo identificado'); await refresh(); } }
    if (e.target.closest('[data-apply]')) { const st = $('select[data-state]', el).value, note = $('[data-note]', el).value.trim(); if (st === stateOf('hallazgo', f.status) && !note) { toast('Sin cambios'); return; } await once('estado:' + f.id, async () => { await M.setFindingState(f.id, st, note); draft.done(); toast('Estado registrado'); await refresh(); }, e.target.closest('[data-apply]')); }
    if (e.target.closest('[data-delete]')) { draft.flush(); await openRemove([{store: 'findings', id: f.id}], {after: async () => { draft.done(); leaveTo(f.visitId && R.isLive(visit) ? '#/visita/' + f.visitId : '#/gestion?k=hallazgos'); }}); return; }
    if (e.target.closest('[data-communicate]')) { draft.flush(); await openShare({store: 'findings', id: f.id}, {after: refresh}); return; }
    if (e.target.closest('[data-card-img]')) { const btn = e.target.closest('[data-card-img]'); btn.disabled = true; try { await showFollowupSheet(f.id); } finally { btn.disabled = false; } }
  });
}

/** Ficha de seguimiento (imagen) de un hallazgo: se abre desde el hallazgo y desde los registros vinculados a él. */
export async function showFollowupSheet(findingId) {
  try {
    const f = await M.getLive('findings', findingId, 'El hallazgo no existe en este teléfono.');
    const visit = f.visitId ? await store.get('visits', f.visitId) : null, rec = f.record || M.recordOf(visit, f.lotKey), cat = category(f.category), p = M.producerOf(f);
    const fus = await M.liveBy('followups', 'findingId', f.id), photos = await M.liveBy('photos', 'findingId', f.id);
    const lots = visit?.masterSnapshot ? snapshotLotCodes(visit.masterSnapshot) : rec ? [rec.identity.lotCode] : [];
    const feats = lots.length ? await featuresFor(lots).catch(() => []) : [];
    const ids = new Set(fus.map(x => x.id)), all = await store.all('photos');
    const own = photos.filter(x => x.blob), later = all.filter(x => ids.has(x.followupId) && x.blob && M.isLive(x)), use = await originalsFirst([...own, ...later], {what: 'Usar'}); if (!use) return;
    const pick = list => list.map(x => use.find(u => u.id === x.id)).filter(Boolean);
    const blob = await followupSheet({finding: f, visit, record: rec, photos: pick(own), followPhotos: pick(later), followups: fus, features: feats});
    const url = URL.createObjectURL(blob), name = `Ficha_seguimiento_${safeName(cat.label)}_${safeName(p?.name || 'sin_identificar')}_${fdate(f.observedAt)}.png`;
    const s = sheet(`<img src="${url}" alt="Ficha de seguimiento" style="width:100%;border-radius:12px;border:1px solid var(--line)"><div class="vc-row-actions"><button class="vc-btn" type="button" data-dl>${icon('download')}Descargar</button><button class="vc-btn vc-btn--primary" type="button" data-sh>${icon('share')}Compartir</button></div>`, {title: 'Ficha de seguimiento', wide: true, onClose: () => URL.revokeObjectURL(url)});
    s.body.addEventListener('click', ev => { if (ev.target.closest('[data-dl]')) download(blob, name); if (ev.target.closest('[data-sh]')) void share([blob], [name], `${cat.label} · ${p?.name || ''}`); });
  } catch (err) { toast('No se pudo generar la ficha: ' + err.message, {kind: 'error'}); }
}

/* ---------- Evidencia (una foto) ----------
   F3.2: lo que se usa en el campo está a la vista (suerte, texto, categoría, dibujo, guardar y compartir); el resto de las
   funciones, en «Más». La foto ya está guardada desde que se tomó: aquí nada puede perderla. */
const moreOpen = new Set();   // «Más» sigue abierto al repintar la misma foto
export async function viewEvidenceItem(id, params = new URLSearchParams()) {
  let photo = await M.getLive('photos', id, 'La fotografía no existe en este teléfono.');
  await loadCloud(); const avail = photo.blob ? null : await SY.availabilityOf(photo), av = AVAILABILITY[avail];
  const asked = (params.get('grupo') || '').split(',').filter(Boolean), group = (await Promise.all(asked.map(g => store.get('photos', g)))).filter(R.isLive).map(g => g.id);   // sin las que se eliminaron
  const finding = photo.findingId ? await store.get('findings', photo.findingId) : null, visit = photo.visitId ? await store.get('visits', photo.visitId) : null;
  const followup = photo.followupId ? await store.get('followups', photo.followupId) : null;
  const linked = !!(finding || visit || followup), p = M.producerOf(photo) || M.producerOf(finding) || visit?.producer || null, visitObs = visit?.observationList || [];
  const subjects = M.subjectsOf(await M.liveAll('photos'), p?.code || null).slice(0, 20);
  const src = photo.blob || photo.thumb ? blobUrl(photo.blob || photo.thumb) : null, cat = photo.category ? category(photo.category) : finding ? category(finding.category) : null;
  const kind = linked ? 'Evidencia · ' + photoKind(photo) : 'Evidencia rápida';
  const lotText = photo.lotKey ? `Suerte ${esc(lotNum(photo.lotKey))}` : 'Finca completa';
  const el = mount(`
    <section class="vc-card vc-evid"><div class="vc-card__head"><div style="min-width:0"><p class="vc-eyebrow">${esc(kind)}</p>
        <h1>${p ? `${esc(p.name)} · ${lotText}` : 'Evidencia sin identificar'}</h1></div><span class="vc-chip" data-photo-place>${esc(AVAILABILITY[availabilityOf(photo)].short || 'Original aquí')}</span></div>
      ${group.length > 1 ? `<div class="vc-evid__strip" role="group" aria-label="Fotos de esta captura">${group.map((g, i) => `<button type="button" class="vc-ph ${g === id ? 'is-current' : ''}" data-peer="${esc(g)}" ${g === id ? 'aria-current="true"' : ''} aria-label="Foto ${i + 1} de ${group.length}"><img alt="" data-src-photo="${esc(g)}"></button>`).join('')}</div>` : ''}
      <button class="vc-evid__img" type="button" data-open aria-label="Ver la fotografía original">${src ? `<img src="${src}" alt="Fotografía original${hasDrawings(photo.annotations) ? ' con dibujos encima' : ''}" data-evid-img>` : '<span class="vc-ph__missing">Original no disponible en este teléfono</span>'}</button>
      ${av ? `<p class="vc-note ${avail === 'por-descargar' || avail === 'solo-origen' ? '' : 'vc-note--warn'}" data-avail="${avail}">${icon(av.retry ? 'alert' : 'info')}<span>${esc(av.label)}.${photo.thumb ? ' Se muestra la miniatura.' : ''}</span>${av.retry ? '<button class="vc-btn vc-btn--sm" type="button" data-retry-photo>Reintentar</button>' : ''}</p>` : ''}
      ${linked ? `<p class="vc-origin-line">${icon('info')}<span>Vinculada a ${finding ? `<a class="vc-link" href="#/hallazgo/${esc(finding.id)}">${esc(category(finding.category).label)}</a>` : followup ? `<a class="vc-link" href="#/seguimiento/${esc(followup.id)}">${esc(KIND[followup.kind].label)}</a>` : `<a class="vc-link" href="#/visita/${esc(visit.id)}">la visita del ${fdate(visit.startedAt)}</a>`}${goneTag(finding || followup || visit)}</span></p>` : ''}
    </section>
    <section class="vc-card vc-form vc-evid__form" data-autosave>
      <div class="vc-target"><span class="vc-item__ic">${icon(p ? 'pin' : 'clock')}</span><div class="vc-target__body"><strong>${p ? esc(p.name) : '¿En qué suerte fue?'}</strong><span class="vc-muted">${p ? lotText : linked ? 'Se toma del registro vinculado' : 'Podés indicarla ahora o después'}</span></div>${p ? '<button class="vc-btn vc-btn--sm" type="button" data-move-open>Cambiar</button>' : linked ? '' : '<button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-identify>Elegir</button>'}</div>${p ? gpsKept('photos', photo) : ''}
      <label class="vc-field"><span>¿Qué se ve? (opcional)</span><textarea rows="2" data-caption placeholder="Sale completo en la foto etiquetada">${esc(photo.caption || '')}</textarea></label>
      <div class="vc-evid__row"><label class="vc-field"><span>Categoría (opcional)</span><select data-category><option value="">${finding ? 'La del hallazgo: ' + esc(category(finding.category).label) : 'Sin categoría'}</option>${CATEGORIES.map(c => `<option value="${c.id}" ${photo.category === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
        <button class="vc-btn vc-btn--soft" type="button" data-draw>${icon('edit')}${hasDrawings(photo.annotations) ? 'Editar dibujos' : 'Dibujar'}</button></div>
      ${hasDrawings(photo.annotations) ? `<p class="vc-muted vc-small" data-drawings>${esc(describeAnnotations(photo.annotations))}</p>` : ''}
      <details class="vc-details vc-evid__subj" data-subject-box ${photo.subject || photo.observationId ? 'open' : ''}><summary>${icon('folder')}Asunto${visitObs.length ? ' y observación' : ''}<span class="vc-muted vc-small">${photo.subject ? esc(photo.subject) : 'Agrupar con otras fotos'}</span>${icon('chevron')}</summary><div class="vc-details__body">
        <label class="vc-field"><span>Asunto</span><input data-subject maxlength="80" list="vc-asuntos" autocomplete="off" placeholder="Ej.: compuerta del canal 3" value="${esc(photo.subject || '')}"><small class="vc-muted">Las fotos con el mismo asunto se ven juntas. No hace falta crear un hallazgo.</small></label><datalist id="vc-asuntos">${subjects.map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        ${visitObs.length ? `<label class="vc-field"><span>Observación de la visita</span><select data-observation><option value="">Ninguna en particular</option>${visitObs.map(o => `<option value="${esc(o.id)}" ${o.id === photo.observationId ? 'selected' : ''}>${esc(`${o.lotKey ? 'Suerte ' + lotNum(o.lotKey) + ': ' : ''}${o.text.length > 60 ? o.text.slice(0, 60) + '…' : o.text}`)}</option>`).join('')}</select></label>` : ''}</div></details>
      ${group.length > 1 ? `<p class="vc-muted vc-small" data-group-note>La suerte, la categoría y el asunto valen para las ${group.length} fotos de esta captura. El texto y los dibujos son de cada una.</p>` : ''}
      <div class="vc-evid__go"><button class="vc-btn" type="button" data-evid-save>${icon('check')}Guardar</button><button class="vc-btn vc-btn--primary" type="button" data-preview-label>${icon('share')}Guardar y compartir</button></div>
      <p class="vc-muted vc-small" data-saved>Guardada en este teléfono.</p><p class="vc-syncline" data-sync="photos:${esc(photo.id)}"></p>
      ${!finding && !followup ? `<div class="vc-row-actions vc-row-actions--start">${evidenceInput('Otra foto', 'vc-btn')}</div>` : ''}</section>
    ${cloudCard(photo)}
    <details class="vc-card vc-details vc-evid__more" data-evid-more ${moreOpen.has(id) ? 'open' : ''}><summary>${icon('more')}Más<span class="vc-muted vc-small">Vincular, hallazgo, descargar, historial, eliminar</span>${icon('chevron')}</summary><div class="vc-details__body vc-form">
      <p class="vc-muted vc-small">Tomada el ${fdt(photo.takenAt || photo.addedAt)}</p>
      ${!finding && !followup ? `<button class="vc-btn vc-btn--soft" type="button" data-to-finding>${icon('hallazgo')}Crear hallazgo con esta foto</button>` : ''}
      ${relatedHtml('photos', photo, {links: {visit, finding, followup, allowFinding: true, allowFollowup: true}})}
      <p class="vc-muted vc-small">Una foto puede estar a la vez en una visita, un hallazgo y un seguimiento. No se copia: es el mismo archivo.</p>
      <p class="vc-label">Etiqueta para descargar</p>
      <div class="vc-seg vc-seg--wrap" role="group" aria-label="Variante de etiqueta" data-variants>${LABEL_CHOICES.map(v => `<button type="button" data-variant="${v.id}" aria-pressed="${labelVariant() === v.id}" title="${esc(v.hint)}">${esc(v.label)}</button>`).join('')}</div>
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn" type="button" data-dl-label>${icon('download')}Descargar etiquetada</button><button class="vc-btn" type="button" data-dl-orig>${icon('image')}Descargar ${hasOnlyCopy(photo) ? 'la copia' : 'original'}</button><a class="vc-btn" href="#/informe/evidencia/${esc(photo.id)}" data-report-link="evidencia">${icon('report')}Informe</a></div>
      ${techPanel(photo)}${changesHtml('photos', photo)}
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn" type="button" data-delete>${icon('trash')}Eliminar foto</button></div></div></details>`);
  $('[data-evid-more]', el).addEventListener('toggle', e => { if (e.target.matches('[data-evid-more]')) moreOpen[e.target.open ? 'add' : 'delete'](id); });
  const peers = group.filter(g => g !== id), mates = async test => (await Promise.all(peers.map(g => store.get('photos', g)))).filter(x => R.isLive(x) && test(x)), spot = x => `${M.producerOf(x)?.code || ''}|${x.lotKey || ''}`;
  if (group.length > 1) for (const img of $$('[data-src-photo]', el)) { const g = await store.get('photos', img.dataset.srcPhoto); const b = g?.thumb || g?.blob; if (b) img.src = blobUrl(b); }
  bindEvidence(el, {join: () => ({ids: group.length ? group : [id], category: $('[data-category]', el)?.value || null, context: p ? {producer: p, lotKey: photo.lotKey, record: photo.record || null, dataVersion: photo.dataVersion || null} : null})}); void paintSync(el);
  bindCloud(el, id); bindRelated(el, 'photos', photo, async () => { await view.flush?.(); await refresh(); });
  if ($('[data-evid-img]', el)) overlayDrawings($('[data-evid-img]', el), photo.annotations);
  const draw = async () => { await view.flush?.(); if (await openDraw(id)) await refresh(); };
  if (params.get('dibujar')) { replaceUrl('#/evidencia/' + id + (group.length ? '?grupo=' + group.join(',') : '')); setTimeout(() => void draw(), 0); }
  const name = suffix => `${safeName(p?.name || 'Evidencia')}_${fdate(photo.takenAt || photo.addedAt)}_${photo.id.slice(-6)}${suffix}`;
  let timer = null, cat0 = photo.category || null, subj0 = photo.subject || null, obs0 = photo.observationId || null; const fromPhoto = 'hallazgo-foto-' + id.replace(/^foto-/, '');   // siempre el mismo hallazgo para la misma foto
  const saveCaption = async () => {
    const sel = $('[data-category]', el);   // «Sin categoría» también se guarda: la elección del técnico manda
    const subj = $('[data-subject]', el)?.value.trim() || null, obsSel = $('[data-observation]', el), obs = obsSel ? obsSel.value || null : obs0, was = subj0;   // asunto y observación: solo si se tocaron aquí; lo que llegó de otro teléfono no se pisa
    photo = await M.savePhotoInfo(id, {caption: $('[data-caption]', el)?.value, category: sel ? sel.value || null : undefined, subject: subj === subj0 ? undefined : subj, observationId: obs === obs0 ? undefined : obs}) || photo;
    subj0 = subj; obs0 = obs;
    if (peers.length && subj !== was) { for (const m of await mates(x => (x.subject || null) === was)) await M.savePhotoInfo(m.id, {subject: subj}); }   // igual que la categoría: es de toda la captura
    if (sel && peers.length && (sel.value || null) !== cat0) {   // la categoría es de toda la captura; una que ya se cambió por separado se respeta
      for (const m of await mates(x => !x.findingId && (x.category || null) === cat0)) await M.savePhotoInfo(m.id, {category: sel.value || null}); cat0 = sel.value || null;
    }
    const s = $('[data-saved]', el); if (s) s.textContent = 'Guardado en este teléfono.';
    draft.clean();
  };
  el.addEventListener('input', e => { if (e.target.matches('[data-caption],[data-subject]')) { $('[data-saved]', el).textContent = 'Guardando…'; clearTimeout(timer); timer = setTimeout(() => void saveCaption(), 500); } });
  el.addEventListener('change', e => { if (e.target.matches('[data-category],[data-subject],[data-observation]')) void saveCaption(); });
  const draft = openDraft({form: 'comentario-foto', key: id, title: 'Comentario de una foto', hash: '#/evidencia/' + id});
  draft.bind($('[data-caption]', el).closest('[data-autosave]'));
  view.flush = async () => { if (timer) { clearTimeout(timer); timer = null; await saveCaption(); } };
  view.cleanup.push(() => { view.flush = null; });
  el.addEventListener('click', async e => {
    const peer = e.target.closest('[data-peer]'); if (peer) { if (peer.dataset.peer !== id) { await view.flush?.(); finishTo(`#/evidencia/${peer.dataset.peer}?grupo=${group.join(',')}`); } return; }
    if (e.target.closest('[data-evid-save]')) { await saveCaption(); toast(group.length > 1 ? `${group.length} fotos guardadas en este teléfono` : 'Evidencia guardada en este teléfono'); leaveTo('#/evidencias'); return; }
    if (e.target.closest('[data-move-open]')) {
      const was = spot(photo); await openLocation('photos', id, async () => {
        const now = await store.get('photos', id), others = spot(now) === was ? [] : await mates(x => spot(x) === was); await refresh();
        if (others.length) toast(`¿Cambiar también ${others.length === 1 ? 'la otra foto' : `las otras ${others.length} fotos`} de esta captura?`, {ms: 12000, actions: [{label: 'Cambiar', run: async () => { try { for (const o of others) await M.correctLocation('photos', o.id, {farmCode: M.producerOf(now).code, lotKeys: now.lotKey ? [now.lotKey] : []}, {reason: 'Misma captura'}); toast('Ubicación corregida en toda la captura'); await refresh(); } catch (err) { toast(err.message, {kind: 'error'}); } }}]});
      }); return;
    }
    if (e.target.closest('[data-delete]')) { await openRemove([{store: 'photos', id}], {after: async () => { const live = [[finding, 'hallazgo'], [followup, 'seguimiento'], [visit, 'visita']].find(([r]) => R.isLive(r)); leaveTo(live ? `#/${live[1]}/${live[0].id}` : '#/evidencias'); }}); return; }
    if (e.target.closest('[data-open]') && photo.blob) openViewer([photo], 0, {visit, findingFor: () => finding, author: finding?.author});
    const rt = e.target.closest('[data-retry-photo]');
    if (rt) { await once('foto:' + id, async () => { const x = await SY.retryDownloads([id]); toast((await store.get('photos', id))?.blob ? 'Fotografía descargada' : x.status === 'offline' ? 'Sin conexión: probá de nuevo cuando haya señal' : AVAILABILITY[await SY.availabilityOf(photo)]?.label || 'No se pudo descargar'); }, rt); await refresh(); return; }
    if (e.target.closest('[data-identify]')) {
      const c = await chooseTarget({title: 'Hacienda y suerte de la foto'}); if (!c?.farmCode) return;
      await view.flush?.(); const ctx = await M.contextFor(c.farmCode, c.lotKey);
      const all = [id, ...(await mates(x => !M.producerOf(x) && !x.findingId && !x.followupId && !x.visitId)).map(x => x.id)];   // las demás de la captura que tampoco la tienen
      for (const x of all) await M.alter('photos', x, cur => ({...cur, ...ctx, producerCode: ctx.producer.code, draft: false, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1}));
      toast(all.length > 1 ? `${all.length} fotos identificadas` : 'Evidencia identificada'); await refresh(); return;
    }
    const vb = e.target.closest('[data-variant]');
    if (vb) { setLabelVariant(vb.dataset.variant); for (const b of $$('[data-variant]', el)) b.setAttribute('aria-pressed', String(b === vb)); return; }
    if (e.target.closest('[data-draw]')) { await draw(); return; }
    if (e.target.closest('[data-preview-label]')) { await view.flush?.(); await openLabel(id, {after: refresh}); return; }
    const act = e.target.closest('[data-dl-label],[data-dl-orig]');
    if (act) {
      if (!photo.blob) { toast('El original no está en este teléfono'); return; }
      act.disabled = true;
      try {
        await view.flush?.(); const use = await originalsFirst([photo], {what: 'Descargar'}); if (!use) return; [photo] = use;
        if (act.matches('[data-dl-orig]')) download(photo.blob, name('.' + photoExtension(photo)));
        else {
          if (!p) toast('La foto se etiqueta como «sin productor identificado»: podés identificarla antes.');
          download(await labelToShare(await M.getLive('photos', id)), name('_etiquetada.jpg'));
        }
      } catch (err) { toast('No se pudo preparar la foto: ' + err.message, {kind: 'error'}); } finally { act.disabled = false; }
    }
    if (e.target.closest('[data-to-finding]')) {
      const catId = $('[data-category]', el)?.value;
      if (!catId) { toast('Elegí la categoría para convertirla en hallazgo'); $('[data-category]', el)?.focus(); return; }
      const f = await once('foto-hallazgo:' + id, async () => {
        await view.flush?.();
        const cur = await store.get('photos', id); if (cur?.findingId) return {id: cur.findingId};   // ya convertida: se abre el mismo hallazgo
        const ctx = p ? {producer: p, lotKey: photo.lotKey, record: photo.record, dataVersion: photo.dataVersion} : null;
        const exact = String(photo.location?.source || '').startsWith('device') && !photo.location.approximate;   // la ubicación de cámara (EXIF) queda en la foto
        const old = await store.get('findings', fromPhoto);   // si el hallazgo anterior de esta foto está en la papelera, se crea uno nuevo
        const made = await M.createFinding({id: old && !R.isLive(old) ? store.newId('hallazgo') : fromPhoto, context: ctx, categoryId: catId, observation: photo.caption || '', observedAt: photo.takenAt || photo.addedAt, draft: !p,
          gpsFix: exact ? {lat: photo.location.lat, lon: photo.location.lon, accuracy: photo.location.accuracy, at: photo.location.at || photo.takenAt} : null});
        await M.alter('photos', id, x => x.findingId === made.id ? null : {...x, findingId: made.id, updatedAt: new Date().toISOString(), rev: (x.rev || 0) + 1});
        return made;
      }, e.target.closest('[data-to-finding]'));
      if (!f) return;
      toast('Hallazgo de campo creado con esta foto'); location.hash = '#/registrar?hallazgo=' + f.id;
    }
  });
}
