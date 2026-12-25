/* Vistas: Visitas (lista, detalle, nueva), formulario y ficha de seguimiento, Informes, Datos y configuración. */
import {icon} from './icons.js';
import {$, $$, esc, fdate, fdt, fha, fmb, toast, sheet, askBox, confirmBox, download, share, safeName, localInput, fromLocalInput} from './ui.js';
import {civilDate, civilToday, civilAddDays} from './dates.js';
import * as store from './store.js';
import * as M from './model.js';
import {maestro, searchFarms} from './maestro.js';
import {gps, featuresFor, startGps, stopGps} from './geo.js';
import {CATEGORIES, DEFAULT_FAVORITES, category, STATES, OPEN, KIND, REQUEST_TYPES, requestType, UNITS, PRIORITY, stateOf, stateOptions, isFinal, CONDITIONS, conditionLabel} from './catalog.js';
import * as R from './rules.js';
import {snapshotLotCodes, snapshotRecords} from './snapshot.js';
import {viewRequestNew, viewAttentionNew, freezeTarget, placeConfirmed, changeBtn, changePlace, originOf, savedToast, requestDetailHtml, attentionDetailHtml} from './views-requests.js';
import {supportsHtml, bindSupports} from './views-supports.js';
import {agroHtml, galleryHtml, hydrateGallery, bindGallery, mountGallery, findingRow, followupRow, followupCard, visitRow, stateChip, planHtml, bindPlan, agroContextHtml, kindTag, stateLabel, changesHtml, photoTile, addPhotos} from './components.js';
import {agroCard, ageLabel} from './agro.js';
import {BACKUP_STATES, atRisk, backupStateOf, refreshBackupIndex, beginCapture} from './photos.js';
import {themeHtml} from './theme.js';
import {copyNote, exportOriginals, riskNote} from './views-cloud.js';
import {f4Active} from './formats.js';
import * as SY from './sync.js';
import {AVAILABILITY} from './photo-file.js';
import {buildBackup, markExported, verifyBackupFiles, restoreBackup, partLimitBytes, fileDate} from './backup.js';
import {coverageIndex, ownerKey, docContentVisible, declaredFingerprint, BACKUP_EVIDENCE_REFERENCE_DAYS} from './protection.js';
import {visitReportHtml, findingReportHtml, producerReportHtml, periodReportHtml, pendingReportHtml, evidenceReportHtml, evidencePhotoReportHtml, attentionReportHtml, requestReportHtml, excelExport, geojsonExport, renderReport, scopeLine} from './reports.js';
import {REPORT_PERIODS, periodDates, periodKind, periodScope, firstDay, validSeason} from './report-data.js';
import {prepareImages} from './report-images.js';
import {buildReportPdf} from './pdf-report.js';
import {normalizeOptions, evidenceCascade, EVIDENCE_LEVELS} from './report-engine.js';
import {labelFor} from './label-source.js';
import * as D from './documents.js';
import * as DM from './dossier-metrics.js';
import {replaceUrl, keepView, recallView, finishTo, leaveTo, backFromView} from './nav.js';
import {once, openDraft, draftNote, bindDraftNote, cancelForm, stateGuard} from './drafts.js';
import {openLocation, saveWithCompare, compareBox, nameOf} from './views-edit.js';
import {longText, isLong} from './texts.js';
import {serverDiff} from './edits.js';
import {relatedHtml, bindRelated, pickSheet, rowOf} from './views-links.js';
import {deletionClash} from './trash.js';
import {openShare, askCommunicated, communicationHtml} from './views-share.js';
import {recText} from './ficha-data.js';
import {openRemove, removeAction, bindSelection, keptSelection, selectButton, trashCount} from './views-trash.js';
import {mount, view, contextOf, chooseTarget, lotNum, retroNote, refresh, paintSync, showFollowupSheet} from './views-main.js';

/* ---------- Visitas ---------- */
export async function viewVisits() {
  const {visits, incompleteVisits, findings, photos} = await M.everything();
  const el = mount(`<section class="vc-card"><div class="vc-card__head"><h2>${icon('calendar')}Visitas de campo</h2><span class="vc-row-actions" style="margin:0">${visits.length || incompleteVisits.length ? selectButton : ''}<a class="vc-btn vc-btn--sm vc-btn--primary" href="#/nueva">${icon('plus')}Nueva</a></span></div>
    <p class="vc-muted vc-small" style="margin-bottom:8px">Los hallazgos y evidencias de campo registrados sin visita están en Gestión y Evidencias.</p>
    <label class="vc-search">${icon('search')}<input class="vc-input" type="search" placeholder="Productor, código o fecha" data-q data-casur-query></label><div class="vc-list" data-list style="margin-top:6px"></div></section>
    ${incompleteVisits.length ? `<section class="vc-card vc-card--pending"><div class="vc-card__head"><h2>${icon('clock')}Visitas sin productor (versión anterior)</h2></div><p class="vc-muted vc-small">Las creó «Nueva visita» de la versión 1.0 antes de elegir productor. Se conservan: podés completarlas.</p>
      <div class="vc-list">${incompleteVisits.map(v => `<a class="vc-item" href="#/visita/${esc(v.id)}"><span class="vc-item__ic">${icon('calendar')}</span><span class="vc-item__body"><span class="vc-item__title">Sin productor</span><span class="vc-item__sub">Creada ${fdt(v.createdAt)}</span></span>${icon('chevron')}</a>`).join('')}</div></section>` : ''}`);
  let sel = null; const render = q => { const t = (q || '').toLowerCase();
    const list = visits.filter(v => !t || `${v.producer.name} ${v.producer.code} ${fdate(v.startedAt)}`.toLowerCase().includes(t)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    $('[data-list]', el).innerHTML = list.map(v => visitRow(v, {findings: findings.filter(f => f.visitId === v.id).length, photos: photos.filter(p => p.visitId === v.id).length})).join('') || '<p class="vc-empty">Sin visitas de campo en este teléfono.</p>'; sel?.paint(); };
  const box = $('[data-q]', el), kept = recallView('visitas'); if (kept?.q) box.value = kept.q;
  keepView('visitas', () => ({q: box.value, sel: sel?.state() || null}));
  sel = bindSelection(el, {list: () => el, records: () => [...visits, ...incompleteVisits].map(rec => ({store: 'visits', rec})), action: removeAction, kept: keptSelection(kept)});
  box.addEventListener('input', () => render(box.value)); render(box.value);
}
/** Condición de una observación: un toque la elige, otro la quita. Nunca es obligatoria. */
const conditionPicker = (value = '') => `<div class="vc-conds" role="group" aria-label="Condición general (opcional)">${CONDITIONS.map(([id, l]) => `<button type="button" class="vc-cond" data-cond="${id}" aria-pressed="${id === value}">${l}</button>`).join('')}</div>`;
const conditionTag = id => id ? `<span class="vc-condtag" data-v="${esc(id)}">${esc(conditionLabel(id))}</span>` : '';
function pickCondition(root, b) { const box = b.closest('.vc-conds'), on = b.getAttribute('aria-pressed') !== 'true'; for (const x of $$('[data-cond]', box)) x.setAttribute('aria-pressed', String(on && x === b)); return on ? b.dataset.cond : ''; }
export async function viewNewVisit(params) {
  const {reader} = await maestro(), t = await M.resolveTarget({context: contextOf(params)}).catch(() => ({}));
  let farmCode = t.farmCode || null, explicit = t.source !== 'gps', when = null, cond = '';   // el destino se fija al abrir: el GPS no lo cambia después
  // Desde un productor sin suerte: si la suerte fijada (o la del GPS) es de esa misma hacienda, llega marcada y a la vista.
  const same = farmCode && !t.lotKey ? await M.resolveTarget().catch(() => ({})) : null, pre = t.lotKey || (same?.farmCode === farmCode ? same.lotKey : null);
  let lots = new Set(pre ? [pre] : []), scope = lots.size ? 'suertes' : 'finca', showLots = !lots.size;   // con la suerte ya elegida, la lista completa queda plegada
  const open = (await M.openVisits()).filter(v => civilDate(v.startedAt) === civilToday());
  const followupOf = params.get('seguimiento');
  const draft = openDraft({form: 'visita', store: 'visits', main: 'visita', title: () => `Visita de campo${farmCode ? ' · ' + (reader.farm(farmCode)?.name || farmCode) : ''}`, params});
  const el = mount(`<section class="vc-card vc-form"><div class="vc-card__head"><h2>${icon('calendar')}${followupOf ? 'Visita de campo de seguimiento' : 'Nueva visita de campo'}</h2></div>${draftNote(draft)}<div data-body></div></section>`);
  const render = () => {
    const farm = farmCode ? reader.farm(farmCode) : null, recs = farm ? reader.lotsOf(farmCode).filter(r => r.state.presence !== 'absent') : [];
    $('[data-body]', el).innerHTML = farm ? `<div class="vc-target"><span class="vc-item__ic">${icon('folder')}</span><div class="vc-target__body"><strong>${esc(farm.name)}</strong><span class="vc-muted">Código ${esc(farm.code)} · ${esc(farm.zone || '')}</span></div><button class="vc-btn vc-btn--sm" type="button" data-change>Cambiar</button></div>
      ${(v => v && !followupOf ? `<p class="vc-note" data-open-visit>${icon('info')}<span>Ya hay una visita en curso de hoy en esta finca.</span><a class="vc-btn vc-btn--sm" href="#/visita/${esc(v.id)}">Continuarla</a></p>` : '')(open.find(v => v.producer?.code === farmCode))}
      <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('layers')}Alcance</h3>
        <div class="vc-seg" role="group" aria-label="Alcance"><button type="button" data-scope="suertes" aria-pressed="${scope === 'suertes'}">Suertes</button><button type="button" data-scope="finca" aria-pressed="${scope === 'finca'}">Finca completa</button></div>
        ${scope === 'suertes' && !showLots ? `<div class="vc-target"><div class="vc-target__body"><strong>${lots.size > 1 ? 'Suertes' : 'Suerte'} ${[...lots].map(lotNumOf).map(esc).join(', ')}</strong></div><button class="vc-btn vc-btn--sm" type="button" data-lots-show>Agregar o cambiar</button></div>`
          : scope === 'suertes' ? `<div class="vc-lotbar"><label class="vc-search vc-search--sm">${icon('search')}<input class="vc-input" type="search" placeholder="Buscar suerte, variedad o estado" data-lotq aria-label="Buscar suerte"></label>
          <div class="vc-lotbar__acts"><button class="vc-btn vc-btn--sm" type="button" data-lots-all>Marcar visibles</button><button class="vc-btn vc-btn--sm" type="button" data-lots-none>Limpiar</button></div></div>
          <p class="vc-muted vc-small vc-lotsum" data-lots-sum>${lotSummary(recs)}</p><div class="vc-lotpicks">${recs.map(lotPick).join('')}</div><p class="vc-empty" data-lots-empty hidden>Ninguna suerte coincide con la búsqueda.</p>`
          : `<p class="vc-muted vc-small">La visita abarca la <strong>finca completa</strong> (${recs.length} suertes): no se registran suertes individuales.</p>`}</section>
      <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('edit')}Observación general <small>opcional</small></h3>
        ${conditionPicker(cond)}
        <label class="vc-field"><span>¿Qué encontraste?</span><textarea data-notes rows="3" placeholder="Usá el micrófono del teclado para dictar. Podés completarla después."></textarea></label></section>
      <section class="vc-fsec"><h3 class="vc-fsec__t">${icon('calendar')}Fecha y hora</h3>
        <label class="vc-field"><span>Fecha y hora (podés registrar una visita anterior)</span><input type="datetime-local" data-when value="${when || localInput()}" max="${localInput()}"></label></section>
      <div class="vc-row-actions"><button class="vc-btn" type="button" data-cancel>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-create>${icon('check')}Guardar visita</button></div>`
      : `<button class="vc-btn vc-btn--primary vc-btn--block" type="button" data-change>${icon('search')}Elegir productor o finca</button><p class="vc-muted">No hace falta estar en la finca ni tener GPS.</p>`;
  };
  const now = new Date().toISOString(), cutOf = c => c.type === 'planta' ? 'Planta' : c.cuts ? `${c.cuts}.º corte` : c.type === 'soca' ? 'Soca' : '';
  // Cada suerte muestra sus datos del Maestro (solo lectura) para elegir sin salir del formulario.
  // UX03: estado productivo del Maestro vigente (si existe) para distinguir suertes en molienda, semilla o sin caña.
  const stateOfRec = r => r.state?.operationalState || '';
  const lotPick = r => { const c = agroCard(r, now) || {}; const d = [c.area != null ? fha(c.area) : '', c.variety, c.age != null ? ageLabel(c.age) : '', cutOf(c), c.irrigation].filter(Boolean), st = stateOfRec(r);
    const hay = [r.identity.lot, r.identity.lotCode, st, ...d].join(' ').toLowerCase();
    return `<label class="vc-lotpick" data-lotpick data-lotn="${esc(String(r.identity.lot).replace(/^0+(?=.)/, '').toLowerCase())}" data-hay="${esc(hay)}"><input type="checkbox" value="${esc(r.key)}" data-lot ${lots.has(r.key) ? 'checked' : ''}><span class="vc-lotpick__n">${esc(r.identity.lot)}</span><span class="vc-lotpick__d"><span>${[c.area != null ? fha(c.area) : '', c.variety].filter(Boolean).map(esc).join(' · ')}</span><span>${[c.age != null ? ageLabel(c.age) : '', cutOf(c), c.irrigation].filter(Boolean).map(esc).join(' · ')}</span></span>${st ? `<span class="vc-lotpick__st" data-st="${esc(st)}">${esc(st)}</span>` : ''}</label>`; };
  const lotNumOf = k => String(k).split('|')[1];
  const lotSummary = recs => lots.size ? `<strong data-lots-n>${lots.size}</strong> de ${recs.length} suertes elegidas: ${[...lots].map(lotNumOf).sort((a, b) => a.localeCompare(b, 'es', {numeric: true})).map(esc).join(', ')}` : `Marcá una o varias de las ${recs.length} suertes · <span data-lots-n>0</span> elegidas`;
  const refreshSum = () => { const farm = farmCode ? reader.farm(farmCode) : null, recs = farm ? reader.lotsOf(farmCode).filter(r => r.state.presence !== 'absent') : []; const box = $('[data-lots-sum]', el); if (box) box.innerHTML = lotSummary(recs); };
  render();
  draft.bind(el, {extra: () => ({farmCode, scope, lots: [...lots], when, cond}), restore: x => { cond = x.cond || ''; showLots = (x.lots || []).length !== 1; if (x.farmCode) farmCode = x.farmCode; scope = x.scope || scope; lots = new Set(x.lots || []); when = x.when || null; explicit = true; render(); }});
  bindDraftNote(el, draft, () => void viewNewVisit(params));
  const dirty = () => { explicit = true; draft.mark(); };
  const repaint = () => { const n = $('[data-notes]', el)?.value || ''; render(); const t = $('[data-notes]', el); if (t) t.value = n; };   // lo escrito no se pierde al cambiar el alcance
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-cancel]')) { void cancelForm(draft); return; }
    if (e.target.closest('[data-change]')) { const c = await chooseTarget({title: 'Productor y finca'}); if (c) { farmCode = c.farmCode; lots = new Set(c.lotKey ? [c.lotKey] : []); scope = lots.size ? 'suertes' : 'finca'; showLots = !lots.size; repaint(); dirty(); } }
    if (e.target.closest('[data-lots-show]')) { showLots = true; repaint(); return; }
    const cb = e.target.closest('[data-cond]'); if (cb) { cond = pickCondition(el, cb); draft.mark(); return; }
    const sc = e.target.closest('[data-scope]'); if (sc) { scope = sc.dataset.scope; showLots = showLots || !lots.size; repaint(); dirty(); }
    if (e.target.closest('[data-lots-all]')) { for (const i of $$('[data-lotpick]:not([hidden]) [data-lot]', el)) { i.checked = true; lots.add(i.value); } refreshSum(); dirty(); }
    if (e.target.closest('[data-lots-none]')) { for (const i of $$('[data-lot]', el)) i.checked = false; lots.clear(); refreshSum(); dirty(); }
    if (e.target.closest('[data-create]')) {
      if (scope === 'suertes' && !lots.size) { toast('Elegí al menos una suerte o «Finca completa»'); return; }
      await once('visita:' + draft.id, async () => { try {
        const startedAt = fromLocalInput($('[data-when]', el).value) || M.nowIso(), keys = scope === 'suertes' ? [...lots] : [];
        // Una visita de hoy en un lugar distinto al del teléfono se confirma; una visita anterior no depende del GPS.
        const now = explicit && Math.abs(Date.now() - Date.parse(startedAt)) < 12 * 3600000 ? await M.resolveTarget().catch(() => null) : null, det = now?.detected?.lotKey;
        if (det && !keys.includes(det) && !await placeConfirmed({farmCode, lotKey: keys[0] || null}, 'la visita')) return;
        const id = draft.rid('visita'); draft.mark(); draft.flush();
        const v = await M.createVisit({id, farmCode, lotKeys: keys, scope, startedAt, followupOf, notes: $('[data-notes]', el)?.value || '', condition: cond});
        draft.done(); toast('Visita guardada'); finishTo('#/visita/' + v.id);
      } catch (err) { toast(err.message, {kind: 'error'}); } }, e.target.closest('[data-create]'));
    }
  });
  el.addEventListener('change', e => { if (e.target.matches('[data-when]')) when = e.target.value; if (e.target.matches('[data-lot]')) { explicit = true; e.target.checked ? lots.add(e.target.value) : lots.delete(e.target.value); refreshSum(); } });
  el.addEventListener('input', e => { if (!e.target.matches('[data-lotq]')) return; const q = e.target.value.trim().toLowerCase(); let n = 0;
    for (const lab of $$('[data-lotpick]', el)) { const hit = !q || (/^\d+[a-z]?$/.test(q) ? lab.dataset.lotn.startsWith(q.replace(/^0+(?=.)/, '')) : lab.dataset.hay.includes(q));   /* número: por suerte; texto: variedad, estado, riego */ lab.hidden = !hit; n += hit; }
    const em = $('[data-lots-empty]', el); if (em) em.hidden = n > 0; });
}
export async function viewVisit(id) {
  const v = await M.getLive('visits', id, 'La visita no existe en este teléfono.');
  if (M.isIncompleteVisit(v)) return viewIncompleteVisit(v);
  const [findings, followups, photos] = await Promise.all(['findings', 'followups', 'photos'].map(n => M.liveBy(n, 'visitId', id)));
  const live = findings, fus = followups, closed = v.status === 'cerrada', obs = v.observationList || [];
  const recs = snapshotRecords(v.masterSnapshot), lots = v.scope === 'finca' ? [] : recs.filter(r => v.lotKeys.includes(r.key)), pickable = v.scope === 'finca' ? recs : lots;
  const recsOf = kinds => fus.filter(f => kinds.includes(f.kind)), recList = recsOf(['recomendacion']), others = recsOf(['solicitud', 'compromiso', 'atencion']);
  const nf = (k, l) => `<a class="vc-btn vc-btn--sm" href="#/seguimiento/nuevo?tipo=${k}&visita=${esc(v.id)}">${icon(KIND[k].icon)}${l || KIND[k].label}</a>`;
  const lotSelect = (attr, value = null) => pickable.length > 1 ? `<label class="vc-field"><span>Suerte</span><select ${attr}><option value="">${v.scope === 'finca' ? 'Finca completa' : 'Todas las de la visita'}</option>${pickable.map(r => `<option value="${esc(r.key)}" ${r.key === value ? 'selected' : ''}>Suerte ${esc(r.identity.lot)}</option>`).join('')}</select></label>` : '';
  const oneLot = pickable.length === 1 ? pickable[0].key : null;
  const obsPhotos = o => photos.filter(p => p.observationId === o.id);
  const obsRow = o => `<div class="vc-obs" data-obs="${esc(o.id)}"><p class="vc-obs__h"><b>${o.lotKey ? 'Suerte ' + esc(lotNum(o.lotKey)) : 'General'}</b>${conditionTag(o.condition)}</p>${longText(o.text, {label: 'Observación'})}${obsPhotos(o).length ? `<div class="vc-gallery">${obsPhotos(o).map(p => photoTile(p, {href: '#/evidencia/' + esc(p.id)})).join('')}</div>` : ''}<div class="vc-reccard__acts"><label class="vc-btn vc-btn--sm" data-capture>${icon('camera')}Foto<input type="file" accept="image/*" capture="environment" data-obs-photo hidden></label>${photos.length ? `<button class="vc-btn vc-btn--sm" type="button" data-obs-pick>${icon('link')}Elegir fotos</button>` : ''}<button class="vc-btn vc-btn--sm" type="button" data-obs-edit>${icon('edit')}Editar</button><button class="vc-btn vc-btn--sm" type="button" data-obs-del>${icon('trash')}Eliminar</button></div></div>`;
  const el = mount(`
    <section class="vc-card vc-vhead" data-vsec="general"><div class="vc-card__head"><div style="min-width:0"><p class="vc-eyebrow">${v.followupOf ? 'Visita de seguimiento' : 'Visita de campo'} · ${fdt(v.startedAt)}</p><h1>${esc(v.producer.name)}</h1></div><span class="vc-chip ${v.status === 'abierta' ? 'vc-chip--warn' : 'vc-chip--ok'}">${v.status === 'abierta' ? 'En curso' : 'Cerrada'}</span></div>
      ${agroContextHtml({producer: v.producer, records: lots, at: v.startedAt, scope: v.scope, histNote: false})}
      <div class="vc-chips" style="margin-top:8px">${v.scope === 'finca' ? '<span class="vc-chip">Finca completa</span>' : lots.map(r => `<span class="vc-chip">Suerte ${esc(r.identity.lot)}${v.lotSources?.[r.key] === 'gps' ? ' · GPS' : ''}</span>`).join('')}<button class="vc-chip vc-chip--ghost" type="button" data-move-open style="cursor:pointer">${icon('edit')}Suertes o finca</button></div>
      ${retroNote(v, lots[0] || recs[0], v.startedAt)}
      <p class="vc-muted vc-small" style="margin-top:8px">Datos del Maestro registrados: generación ${esc(v.masterSnapshot?.dataVersion || '—')} · ${fdate(v.masterSnapshot?.takenAt)}</p>
      ${changesHtml('visits', v)}</section>
    <nav class="vc-actbar vc-no-print" data-visit-actions aria-label="Acciones de la visita">
      <a class="vc-btn vc-btn--primary" href="#/registrar?visita=${esc(v.id)}" data-reg>${icon('plus')}Hallazgo</a>${nf('recomendacion')}${nf('solicitud')}${nf('compromiso')}${nf('atencion', 'Atención')}
      ${v.status === 'abierta' ? `<button class="vc-btn vc-btn--done" type="button" data-close>${icon('check')}Finalizar</button>` : `<button class="vc-btn" type="button" data-reopen>Reabrir</button>`}</nav>
    <section class="vc-card" data-vsec="observaciones"><div class="vc-card__head"><h2>${icon('edit')}Observaciones</h2><span data-obs-saved role="status"></span></div>
      <div class="vc-form" data-autosave data-visit-form>
        ${conditionPicker(v.condition || '')}
        <label class="vc-field"><span>Observación general (opcional)</span><textarea data-g="notes" rows="3" placeholder="Lo que encontraste, haya o no un problema">${esc(v.general?.notes || '')}</textarea></label>
        <details class="vc-details"><summary>${icon('calendar')}Fecha, hora y técnico${icon('chevron')}</summary><div class="vc-details__body"><div class="vc-grid2"><label class="vc-field"><span>Fecha y hora</span><input type="datetime-local" data-when value="${localInput(v.startedAt)}"></label>
        <label class="vc-field"><span>Técnico</span><input data-author value="${esc(v.author?.name || '')}"></label></div></div></details>
        ${closed ? `<label class="vc-field"><span>Motivo de la corrección <span class="vc-muted vc-small">(visita cerrada: el cambio queda trazado)</span></span><input data-reason placeholder="Opcional"></label>` : ''}
        <div class="vc-row-actions"><button class="vc-btn" type="button" data-obs-add>${icon('plus')}Otra observación</button><button class="vc-btn vc-btn--primary" type="button" data-save-general>${icon('check')}Guardar</button></div></div>
      ${obs.length ? `<div class="vc-stack" data-obs-list>${obs.map(obsRow).join('')}</div>` : ''}</section>
    <section class="vc-card" data-vsec="evidencias"><div class="vc-card__head"><h2>${icon('evidence')}Evidencias <span class="vc-count" data-count>${photos.length}</span></h2></div><p class="vc-muted vc-small" style="margin-bottom:8px">Las fotos tomadas aquí quedan vinculadas a la visita aunque no correspondan a un hallazgo.</p><div data-gal></div></section>
    <section class="vc-card" data-vsec="recomendaciones"><div class="vc-card__head"><h2>${icon('recomendacion')}Recomendaciones <span class="vc-count">${recList.length}</span></h2>${nf('recomendacion', 'Con más datos')}</div>
      ${recList.length ? `<div class="vc-stack">${recList.map(followupCard).join('')}</div>` : '<p class="vc-muted vc-small">No hace falta un hallazgo para recomendar.</p>'}
      <div class="vc-form vc-quickrec" data-quickrec><label class="vc-field"><span>Nueva recomendación</span><textarea rows="2" data-qr-text placeholder="Ej.: control de malezas en la cabecera"></textarea></label>${lotSelect('data-qr-lot')}<div class="vc-row-actions"><button class="vc-btn vc-btn--soft" type="button" data-qr-save>${icon('plus')}Agregar recomendación</button></div></div>
      <p class="vc-muted vc-small">Emitir una recomendación no significa que se haya ejecutado: cada una registra su propio estado de ejecución.</p></section>
    <section class="vc-card" data-vsec="hallazgos"><div class="vc-card__head"><h2>${icon('hallazgo')}Hallazgos <span class="vc-count">${live.length}</span></h2><a class="vc-btn vc-btn--sm" href="#/registrar?visita=${esc(v.id)}" data-reg>${icon('plus')}Registrar</a></div>
      ${live.length ? `<div class="vc-stack">${live.map(f => findingRow(f, {visit: v, photos, followups: fus})).join('')}</div>` : '<p class="vc-muted">Sin hallazgos. No son obligatorios: una visita puede tener solo observaciones, fotos o recomendaciones.</p>'}</section>
    <section class="vc-card" data-vsec="seguimientos"><div class="vc-card__head"><h2>${icon('seguimiento')}Solicitudes y seguimientos <span class="vc-count">${others.length}</span></h2></div>
      ${others.length ? `<div class="vc-stack">${others.map(followupCard).join('')}</div>` : '<p class="vc-muted">Sin solicitudes, compromisos ni atenciones.</p>'}
      <div class="vc-row-actions vc-row-actions--start">${nf('solicitud')}${nf('compromiso')}${nf('atencion', 'Atención')}</div></section>
    <section class="vc-card" data-vsec="relacionados">${relatedHtml('visits', v, {counts: {'findings:visitId': live.length, 'followups:visitId': fus.length, 'photos:visitId': photos.length}})}</section>
    <div class="vc-row-actions vc-no-print"><button class="vc-btn" type="button" data-communicate>${icon('share')}Comunicar al productor</button><a class="vc-btn" href="#/informe/visita/${esc(v.id)}">${icon('report')}Informe</a>${v.status === 'abierta' ? `<button class="vc-btn vc-btn--primary" type="button" data-close>${icon('check')}Finalizar visita</button>` : `<button class="vc-btn" type="button" data-reopen>Reabrir</button>`}<button class="vc-btn" type="button" data-delete>${icon('trash')}Eliminar visita</button></div>`);
  const draft = openDraft({form: 'visita-datos', key: v.id, title: `Observación de visita · ${v.producer.name}`, hash: '#/visita/' + v.id}), general = $('[data-visit-form]', el);
  if (draft.restored) general.insertAdjacentHTML('afterbegin', draftNote(draft));
  // La edición parte de la visita como estaba al empezar a escribir (también si se retoma el borrador más tarde).
  const past = draft.data?.extra?.base; let cond = v.condition || '';
  let from = past ? {...v, general: {...v.general, notes: past.notes}, startedAt: past.startedAt, author: {...v.author, name: past.technician}, condition: past.condition ?? v.condition} : v;
  draft.bind(general, {extra: () => ({base: {notes: from.general?.notes ?? '', startedAt: from.startedAt, technician: from.author?.name ?? '', condition: from.condition ?? ''}, cond}),
    restore: x => { if (x.cond === undefined) return; cond = x.cond; for (const b of $$('[data-cond]', general)) b.setAttribute('aria-pressed', String(b.dataset.cond === cond)); }}); bindDraftNote(general, draft, () => void refresh());
  /* Con la visita en curso, lo escrito se guarda solo al terminar cada campo, al finalizar y al salir. En una visita cerrada
     cada corrección se guarda con su botón, porque puede llevar un motivo. */
  let saving = Promise.resolve(), dismissed = false, wrote = false;
  const mine = () => ({...from, general: {...from.general, notes: $('[data-g="notes"]', el).value}, condition: cond, startedAt: fromLocalInput($('[data-when]', el).value, from.startedAt) || from.startedAt, author: {...from.author, name: $('[data-author]', el).value}});
  const typed = () => JSON.stringify([$('[data-g="notes"]', el).value, cond, $('[data-when]', el).value, $('[data-author]', el).value]);
  const chip = (cls, text) => { const c = $('[data-obs-saved]', el); if (c) { c.className = 'vc-chip vc-chip--' + cls; c.textContent = text; } };
  const save = async ({silent = false, reason = ''} = {}) => {
    const sent = mine(), key = typed(), r = await saveWithCompare('visits', from, sent, {reason, silent}); dismissed = r === undefined; if (dismissed) return undefined;
    if (r) { from = r; wrote = true; }
    if (typed() === key) draft.clean();   // lo que se siguió escribiendo entretanto queda pendiente
    return r;
  };
  const autosave = () => { if (closed) return; saving = saving.then(async () => {
    const was = from, sent = mine(), r = await save(); if (r === undefined) { chip('warn', 'Sin guardar'); return; } chip('ok', 'Guardado');
    if (r && (r.startedAt !== was.startedAt || r.author?.name !== was.author?.name || (r.general?.notes ?? '') !== sent.general.notes || (r.condition || '') !== sent.condition)) await refresh();
  }).catch(err => { chip('err', 'Sin guardar'); toast('No se pudo guardar: ' + err.message, {kind: 'error'}); }); };
  general.addEventListener('input', () => { dismissed = false; if (!closed) chip('warn', 'Escribiendo…'); });
  general.addEventListener('change', e => { if (e.target.matches('[data-g],[data-when],[data-author]')) autosave(); });
  if (!closed) { view.flush = async () => { await saving; if (draft.touched) await save({silent: true}); }; view.cleanup.push(() => { view.flush = null; }); }
  const qr = openDraft({form: 'recomendacion-visita', key: v.id, store: 'followups', main: 'recomendacion', title: `Recomendación · ${v.producer.name}`, hash: '#/visita/' + v.id}); qr.bind($('[data-quickrec]', el));
  hydrateGallery(el, photos); bindRelated(el, 'visits', v, async () => { draft.flush(); await refresh(); });
  await mountGallery($('[data-gal]', el), () => M.liveBy('photos', 'visitId', id), {visit: v, visitId: v.id, lotKey: lots.length === 1 ? lots[0].key : null,
    findingFor: p => live.find(f => f.id === p.findingId), recordFor: p => M.recordOf(v, p.lotKey), afterGallery: list => { $('[data-count]', el).textContent = list.length; }});
  /** Otra observación de la misma visita: de una suerte o general, con su propia condición. */
  const editObs = o => {
    const d = openDraft({form: 'observacion', key: `${v.id}:${o?.id || 'nueva'}`, title: 'Observación de visita sin guardar', hash: '#/visita/' + v.id}); let c = o?.condition || '';
    const s = sheet(`<div class="vc-form" data-obs-form>${lotSelect('data-obs-lot', o?.lotKey)}${conditionPicker(c)}<label class="vc-field"><span>Observación</span><textarea rows="4" data-obs-text data-autofocus>${esc(o?.text || '')}</textarea></label>
      <div class="vc-row-actions"><button class="vc-btn" type="button" data-close>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-obs-save>${icon('check')}Guardar</button></div></div>`, {title: o ? 'Editar observación' : 'Otra observación', onClose: () => d.leave()}), box = $('[data-obs-form]', s.body);
    d.bind(box, {extra: () => ({c}), restore: x => { c = x.c || ''; for (const b of $$('[data-cond]', box)) b.setAttribute('aria-pressed', String(b.dataset.cond === c)); }});
    box.addEventListener('click', async e => {
      const b = e.target.closest('[data-cond]'); if (b) { c = pickCondition(box, b); d.mark(); return; }
      const ok = e.target.closest('[data-obs-save]'); if (!ok) return; const text = $('[data-obs-text]', box).value.trim(); if (!text) { toast('Escribí la observación'); $('[data-obs-text]', box).focus(); return; }
      await once('obs:' + v.id, async () => { try { const oid = o?.id || d.rid('obs'); d.flush(); await view.flush?.(); await M.saveVisitObservation(v.id, {id: oid, text, condition: c, lotKey: $('[data-obs-lot]', box) ? $('[data-obs-lot]', box).value || null : o?.lotKey ?? oneLot}); d.done(); s.dismiss(); toast('Observación guardada'); await refresh(); } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); } }, ok);
    });
  };
  let shot = null; el.addEventListener('pointerdown', e => { if (e.target.closest('[data-obs] [data-capture]')) shot = beginCapture(); });
  el.addEventListener('change', async e => {
    if (!e.target.matches('[data-obs-photo]') || !e.target.files?.length) return; const files = [...e.target.files], o = obs.find(x => x.id === e.target.closest('[data-obs]').dataset.obs), lotKey = o.lotKey || oneLot; e.target.value = '';
    const added = await addPhotos(files, 'camera', shot || beginCapture(), {visitId: v.id, context: {producer: v.producer, lotKey, record: M.recordOf(v, lotKey), dataVersion: v.masterSnapshot?.dataVersion ?? null}, onChange: () => {}}); shot = null;
    for (const p of added) await M.savePhotoInfo(p.id, {observationId: o.id}); if (added.length) { toast('Foto agregada a la observación'); await view.flush?.(); await refresh(); }
  });
  /** Fotos de la visita que muestran esta observación: es una marca en cada foto, no una copia. */
  const pickObsPhotos = async o => {
    const list = photos.filter(p => p.observationId !== o.id), mine = obsPhotos(o); if (!list.length && !mine.length) return;
    const got = await pickSheet({title: 'Fotos de esta observación', multi: true, action: 'Agregar', rows: (list.length ? list : mine).map(p => rowOf('photos', p)), intro: list.length ? 'Fotos ya tomadas en esta visita.' : 'Todas las fotos de la visita ya están en esta observación.'}); if (!got || !list.length) return;
    for (const x of got) await M.savePhotoInfo(x.rec.id, {observationId: o.id}); toast(got.length === 1 ? 'Foto agregada' : `${got.length} fotos agregadas`); await view.flush?.(); await refresh();
  };
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-delete]')) { draft.flush(); await openRemove([{store: 'visits', id: v.id}], {after: async () => { draft.done(); leaveTo('#/visitas'); }}); return; }
    if (e.target.closest('[data-close]')) { await once('cerrar:' + v.id, async () => { try { await view.flush?.(); await M.closeVisit(v.id); toast('Visita finalizada'); await refresh(); } catch (err) { toast('No se finalizó: ' + err.message, {kind: 'error'}); } }); return; }
    if (e.target.closest('[data-communicate]')) { try { await view.flush?.(); } catch (err) { toast('Hay cambios sin guardar: ' + err.message, {kind: 'error'}); return; } await openShare({store: 'visits', id: v.id}, {after: refresh}); return; }
    if (e.target.closest('[data-reopen]')) { draft.flush(); await M.reopenVisit(v.id); await refresh(); return; }
    if (e.target.closest('[data-move-open]')) { draft.flush(); await openLocation('visits', v.id); return; }
    const cb = e.target.closest('[data-cond]'); if (cb && general.contains(cb)) { cond = pickCondition(general, cb); draft.mark(); autosave(); return; }
    if (e.target.closest('[data-obs-add]')) { editObs(null); return; }
    const row = e.target.closest('[data-obs]'), o = row && obs.find(x => x.id === row.dataset.obs);
    if (o && e.target.closest('[data-obs-pick]')) { await pickObsPhotos(o); return; }
    if (o && e.target.closest('[data-obs-edit]')) { editObs(o); return; }
    if (o && e.target.closest('[data-obs-del]')) { await once('obs:' + v.id, async () => { try { await view.flush?.(); await M.saveVisitObservation(v.id, {id: o.id, text: ''}); toast('Observación eliminada', {actions: [{label: 'Deshacer', run: async () => { await M.saveVisitObservation(v.id, o); await refresh(); }}]}); await refresh(); } catch (err) { toast(err.message, {kind: 'error'}); } }, e.target.closest('[data-obs-del]')); return; }
    if (e.target.closest('[data-qr-save]')) {
      const input = $('[data-qr-text]', el), text = input.value.trim(); if (!text) { toast('Escribí la recomendación'); input.focus(); return; }
      await once('qr:' + v.id, async () => { try { const rid = qr.rid('recomendacion'); qr.mark(); qr.flush(); await view.flush?.(); await M.createFollowup({id: rid, kind: 'recomendacion', visit: v, lotKey: $('[data-qr-lot]', el)?.value || oneLot, text}); qr.done(); toast('Recomendación agregada'); await refresh(); } catch (err) { toast(err.message, {kind: 'error'}); } }, e.target.closest('[data-qr-save]')); return;
    }
    if (e.target.closest('[data-save-general]')) {
      await once('visita-datos:' + v.id, async () => {
      try {
        await saving; if (dismissed) { dismissed = false; return; }
        const r = await save({reason: $('[data-reason]', el)?.value || ''}); if (r === undefined) { dismissed = false; return; }
        draft.done(); toast(!r && !wrote ? 'Sin cambios' : closed ? 'Corrección guardada y trazada' : 'Visita guardada'); await refresh(); }
      catch (err) { toast(err.message, {kind: 'error'}); } }, e.target.closest('[data-save-general]'));
    }
  });
}

/** Visita sin productor (borrador de VC01): se muestra lo que tiene y se ofrece completarla. Nunca se borra. */
async function viewIncompleteVisit(v) {
  const [photos, followups] = await Promise.all([M.liveBy('photos', 'visitId', v.id), M.liveBy('followups', 'visitId', v.id)]);
  const el = mount(`<section class="vc-card vc-card--pending"><div class="vc-card__head"><div><p class="vc-eyebrow">Visita sin productor · versión anterior</p><h1>Completar la visita</h1></div></div>
    <p>Esta visita se creó el ${fdt(v.createdAt)} con «Nueva visita» de la versión 1.0, que la guardaba antes de elegir el productor. No se borró nada.</p>
    <dl class="vc-agro" style="margin-top:10px"><div><dt>Fotografías</dt><dd>${photos.length}</dd></div><div><dt>Seguimientos</dt><dd>${followups.length}</dd></div><div><dt>Observación</dt><dd>${esc(v.general?.notes || v.observations || '—')}</dd></div></dl>
    <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--primary" type="button" data-complete>${icon('search')}Elegir productor y suerte</button><a class="vc-btn" href="#/inicio">Dejarla como está</a><button class="vc-btn" type="button" data-delete>${icon('trash')}Eliminar</button></div></section>`);
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-delete]')) { await openRemove([{store: 'visits', id: v.id}], {after: async () => { leaveTo('#/visitas'); }}); return; }
    if (!e.target.closest('[data-complete]')) return;
    const c = await chooseTarget({title: 'Productor de la visita'}); if (!c?.farmCode) return;
    await M.completeVisitProducer(v.id, c.farmCode, c.lotKey ? [c.lotKey] : []); toast('Visita completada'); await viewVisit(v.id);
  });
}

/* ---------- Seguimiento (formulario y ficha; las listas viven en Gestión) ---------- */
/** Formulario de recomendación / solicitud / compromiso: solo el texto es necesario; lo demás es opcional. */
export async function viewFollowupNew(params, moved) {
  const kind = params.get('tipo') || 'recomendacion', findingId = params.get('hallazgo');
  // Solicitudes y atenciones tienen formulario propio (varios conceptos, medio, asociación).
  if (kind === 'solicitud' || kind === 'atencion') { const q = new URLSearchParams(params); q.delete('tipo'); replaceUrl(`#/${kind}/nueva${q.toString() ? '?' + q : ''}`); return kind === 'solicitud' ? viewRequestNew(q) : viewAttentionNew(q); }
  const finding = findingId ? await M.getLive('findings', findingId) : null;
  // Contexto: el del hallazgo, el de la visita indicada o el destino actual. Nunca se crea una visita para registrar seguimiento.
  const visit = finding?.visitId ? await store.get('visits', finding.visitId) : !finding && params.get('visita') ? await M.getLive('visits', params.get('visita')) : null;
  const attention = params.get('atencion') ? await M.getLive('followups', params.get('atencion')) : null;
  let producer = finding?.producer || visit?.producer || attention?.producer || null, lotPre = finding?.lotKey || (visit?.lotKeys?.length === 1 ? visit.lotKeys[0] : null);
  let explicit = null;
  if (!producer) {
    const t = await M.resolveTarget({context: contextOf(params)}).catch(() => ({}));
    let c = t.farmCode ? {farmCode: t.farmCode, lotKey: t.lotKey} : await chooseTarget({title: `${KIND[kind].label}: productor y suerte`});
    if (!c?.farmCode) { backFromView(); return; }
    if (t.source !== 'gps') explicit = {farmCode: c.farmCode, lotKey: c.lotKey};
    freezeTarget(params, c);
    const ctx = await M.contextFor(c.farmCode, c.lotKey); producer = ctx.producer; lotPre = ctx.lotKey;
  }
  const {reader} = await maestro();
  const recs = visit?.masterSnapshot ? (visit.scope === 'finca' ? snapshotRecords(visit.masterSnapshot) : snapshotRecords(visit.masterSnapshot).filter(r => visit.lotKeys.includes(r.key))) : reader.lotsOf(producer.code).filter(r => r.state.presence !== 'absent');
  const preRec = recs.find(r => r.key === lotPre) || null;
  const draft = openDraft({form: kind, store: 'followups', main: kind, title: `${KIND[kind].label} · ${producer.name}`, params});
  const el = mount(`<section class="vc-card vc-form vc-fuform" data-kind="${esc(kind)}"><div class="vc-card__head"><div style="min-width:0">${kindTag(kind)}<h1>${kind === 'compromiso' ? 'Nuevo' : 'Nueva'} ${KIND[kind].label.toLowerCase()}</h1></div></div>${draftNote(draft)}
    ${agroContextHtml({producer, records: preRec ? [preRec] : [], at: new Date().toISOString(), scope: preRec ? 'suertes' : 'finca'})}
    ${finding || visit || attention ? `<p class="vc-origin-line">${icon(finding ? category(finding.category).icon : visit ? 'calendar' : 'info')}<span>${finding ? `Origen: hallazgo ${esc(category(finding.category).label)} del ${fdate(finding.observedAt)}` : visit ? `Origen: visita de campo del ${fdate(visit.startedAt)}` : `Origen: atención del ${fdate(attention.attendedAt || attention.createdAt)}`}</span></p>` : changeBtn}
    ${kind === 'solicitud' ? `<label class="vc-field"><span>Tipo de solicitud</span><select data-cat>${REQUEST_TYPES.map(r => `<option value="${r.id}">${esc(r.label)}</option>`).join('')}</select></label>` : ''}
    <label class="vc-field"><span>${kind === 'recomendacion' ? 'Recomendación' : kind === 'solicitud' ? 'Detalle de la solicitud' : 'Compromiso'}</span><textarea data-text rows="3" placeholder="Lo único necesario"></textarea></label>
    <label class="vc-field"><span>Suerte</span><select data-lot><option value="">Finca completa</option>${recs.map(r => `<option value="${esc(r.key)}" ${r.key === lotPre ? 'selected' : ''}>Suerte ${esc(r.identity.lot)}${r.attributes?.irrigationType ? ' · ' + esc(r.attributes.irrigationType) : ''}</option>`).join('')}</select></label>
    <details class="vc-details"><summary>${icon('clipboard')}Más datos <span class="vc-muted vc-small">(opcionales)</span>${icon('chevron')}</summary><div class="vc-details__body">
      ${kind === 'solicitud' ? `<div class="vc-grid2"><label class="vc-field"><span>Producto o servicio</span><input data-x="product"></label><label class="vc-field"><span>Cantidad</span><span class="vc-unit"><input type="number" inputmode="decimal" step="any" data-x="quantity"><select class="vc-input" data-x="unit" style="width:auto">${UNITS.map(u => `<option>${u}</option>`).join('')}</select></span></label>
        <label class="vc-field"><span>Área involucrada (ha)</span><input type="number" inputmode="decimal" step="any" data-x="area"></label><label class="vc-field"><span>Justificación</span><input data-x="justification"></label></div>` : ''}
      <div class="vc-grid2">
        ${kind !== 'compromiso' ? `<label class="vc-field"><span>Prioridad</span><select data-x="priority"><option value="">Sin definir</option>${PRIORITY.map(p => `<option>${p}</option>`).join('')}</select></label>` : ''}
        <label class="vc-field"><span>Responsable</span><input data-x="responsible"></label>${kind === 'solicitud' ? `<label class="vc-field"><span>Fecha requerida por el productor</span><input type="date" data-x="requiredDate"></label>` : kind === 'compromiso' ? `<label class="vc-field"><span>Fecha del compromiso</span><input type="date" data-x="dueDate"></label>` : ''}</div>
      <label class="vc-field"><span>Observaciones</span><textarea data-x="notes" rows="2"></textarea></label></div></details>
    ${kind === 'compromiso' ? `<p class="vc-note">${icon('info')}<span>Un compromiso es un acuerdo explícito: aparece en la agenda hasta cumplirse, incumplirse o cancelarse.</span></p>`
      : `<label class="vc-check"><input type="checkbox" data-plan-on> <span>Programar seguimiento <span class="vc-muted vc-small">(opcional: solo así aparece en la agenda)</span></span></label>
      <div class="vc-grid2" data-plan-fields hidden><label class="vc-field"><span>Fecha de seguimiento</span><input type="date" data-plan-due></label><label class="vc-field"><span>Motivo</span><input data-plan-reason placeholder="Opcional"></label></div>`}
    <div class="vc-row-actions"><button class="vc-btn" type="button" data-cancel>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-save>${icon('check')}Guardar</button></div></section>`);
  el.addEventListener('change', e => { if (e.target.matches('[data-plan-on]')) $('[data-plan-fields]', el).hidden = !e.target.checked; });
  draft.bind(el); if (moved !== undefined) $('[data-lot]', el).value = moved || ''; bindDraftNote(el, draft, () => void viewFollowupNew(params));
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-cancel]')) { void cancelForm(draft); return; }
    if (e.target.closest('[data-place-change]')) { await changePlace(params, draft, `${KIND[kind].label}: productor y suerte`, viewFollowupNew); return; }
    if (!e.target.closest('[data-save]')) return;
    const text = $('[data-text]', el).value.trim(); if (!text) { toast('Escribí el detalle'); $('[data-text]', el).focus(); return; }
    const extra = {}; for (const i of $$('[data-x]', el)) if (i.value !== '') extra[i.dataset.x] = i.type === 'number' ? Number(i.value) : i.value;
    if (!extra.quantity) delete extra.unit;
    if (kind === 'solicitud') extra.category = $('[data-cat]', el).value;
    // Emitir una recomendación NO cambia el estado del hallazgo ni crea pendientes (seguimiento opcional, 1.5).
    const planOn = $('[data-plan-on]', el)?.checked, followup = planOn ? {dueDate: $('[data-plan-due]', el).value, reason: $('[data-plan-reason]', el).value} : null;
    if (attention) extra.attentionId = attention.id;
    await once(kind + ':' + draft.id, async () => { try {
    if (explicit && !await placeConfirmed({farmCode: producer.code, lotKey: $('[data-lot]', el).value || null}, 'el registro')) return;
    const id = draft.rid(kind); draft.mark(); draft.flush();
    const f = await M.createFollowup({id, kind, visit, finding, context: {producer, lotKey: lotPre}, lotKey: $('[data-lot]', el).value || null, text, extra, followup});
    const ctx = {finding, visit, attention}; draft.done(); savedToast(`${KIND[kind].label} ${kind === 'compromiso' ? 'guardado' : 'guardada'}`, f.id, ctx); finishTo(originOf(ctx) || '#/seguimiento/' + f.id);
    } catch (err) { toast(err.message, {kind: 'error'}); } }, e.target.closest('[data-save]'));
  });
}
export async function viewFollowup(id) {
  const f = await M.getLive('followups', id, 'Registro no encontrado.');
  const visit = f.visitId ? await store.get('visits', f.visitId) : null;
  const allPhotos = (await store.all('photos')).filter(M.isLive), evidence = allPhotos.filter(p => p.followupId === f.id);
  const finding = f.findingId ? await store.get('findings', f.findingId) : null, before = finding ? allPhotos.filter(p => p.findingId === finding.id) : [];
  const attention = f.attentionId ? await store.get('followups', f.attentionId) : null, fromAttention = f.kind === 'atencion' ? (await store.all('followups')).filter(x => x.attentionId === f.id && M.isLive(x)) : [];
  const ctx = {producer: f.producer || (f.producerCode ? {code: f.producerCode, name: f.producerName} : null), lotKey: f.lotKey, record: finding?.record || M.recordOf(visit, f.lotKey), dataVersion: finding?.dataVersion || null};
  const attended = f.kind === 'solicitud' && ['Atendida', 'Atendida parcialmente'].includes(stateOf('solicitud', f.state));
  // UX02: fechas en un bloque propio (registro, compromiso, requerida, seguimiento programado); el estado, a la vista.
  const plan = R.plannedFollowup(f), late = R.isOverdue(f), dates = [['Registrada', fdate(f.createdAt)], f.kind === 'atencion' ? ['Fecha de atención', fdt(f.attendedAt || f.createdAt)] : null,
    f.kind === 'compromiso' && f.dueDate ? ['Fecha del compromiso', fdate(f.dueDate), late] : null, R.requiredDateOf(f) ? ['Requerida por el productor', fdate(R.requiredDateOf(f))] : null,
    plan ? ['Seguimiento programado', plan.dueDate ? fdate(plan.dueDate) : 'Sin fecha', late && f.kind !== 'compromiso'] : null, f.updatedAt && f.updatedAt !== f.createdAt ? ['Última actualización', fdate(f.updatedAt)] : null].filter(Boolean);
  const el = mount(`<section class="vc-card vc-fuhead" data-kind="${esc(f.kind)}"><div class="vc-card__head"><div style="min-width:0">${kindTag(f.kind)}<p class="vc-muted vc-small">${f.category ? esc(requestType(f.category).label) + ' · ' : ''}${visit ? 'Visita de campo' : 'Sin visita de campo'}</p>${isLong(f.text) ? `<h1 class="vc-fuhead__long">${esc(KIND[f.kind].label)}</h1>` : `<h1>${esc(f.text)}</h1>`}</div>${f.kind === 'atencion' ? '' : `<div class="vc-fuhead__state"><span class="vc-small vc-muted">${esc(stateLabel(f.kind))}</span>${stateChip(f.kind, f.state, f)}</div>`}</div>
      ${isLong(f.text) ? longText(f.text, {label: KIND[f.kind].label}) : ''}
      <div class="vc-row-actions vc-row-actions--start" data-edit-actions><a class="vc-btn" href="#/editar/${esc(f.id)}" data-edit-open>${icon('edit')}Editar</a><button class="vc-btn" type="button" data-move-open>${icon('pin')}Corregir ubicación</button><button class="vc-btn" type="button" data-delete>${icon('trash')}Eliminar</button></div>
      <dl class="vc-fudates" data-fu-dates>${dates.map(([k, v, warn]) => `<div class="${warn ? 'is-late' : ''}"><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${f.kind === 'recomendacion' ? `<p class="vc-note">${icon('info')}<span>Emitida no significa que se haya implementado: la ejecución se registra abajo, en «${stateLabel('recomendacion')}».</span></p>` : ''}
      ${f.kind === 'recomendacion' ? communicationHtml(f) : ''}
      ${['recomendacion', 'atencion'].includes(f.kind) && (f.producer?.code || f.producerCode) ? `<div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--primary" type="button" data-communicate>${icon('share')}Comunicar al productor</button>${f.kind === 'recomendacion' ? `<button class="vc-btn" type="button" data-told>${icon('check')}Ya se lo comuniqué</button>` : ''}</div>` : ''}
      <p class="vc-fuhead__who">${esc(f.producerName || f.producer?.name || 'General (sin finca)')}${f.lotKey || f.lotKeys ? ' · ' + esc(R.scopeLabel(f, lotNum)) : ''}${finding ? ` · <a class="vc-link" href="#/hallazgo/${esc(finding.id)}">${esc(category(finding.category).label)}</a>` : ''}</p>
      <p class="vc-muted">${[f.product, f.quantity ? `${f.quantity} ${f.unit || ''}` : '', f.area ? `${f.area} ha` : '', f.priority ? 'Prioridad ' + f.priority : '', f.responsible ? 'Responsable: ' + f.responsible : ''].filter(Boolean).map(esc).join(' · ')}</p>
      ${f.notes ? longText(f.notes, {label: 'Observaciones', lead: 'Observaciones:'}) : ''}
      ${attended ? `<p class="vc-note">${icon('info')}<span>Solicitud atendida: el insumo o servicio se entregó (total o parcialmente). La ejecución agronómica y su verificación son opcionales y se registran en la recomendación o en el hallazgo.</span></p>` : ''}
      ${f.kind === 'solicitud' ? requestDetailHtml(f) : f.kind === 'atencion' ? attentionDetailHtml(f) : ''}
      ${relatedHtml('followups', f, {links: {visit, finding, attention, allowFinding: f.kind !== 'atencion', allowAttention: f.kind !== 'atencion'}, counts: {'followups:attentionId': fromAttention.length, 'photos:followupId': evidence.length}})}
      ${f.kind === 'atencion' ? `${fromAttention.length ? `<p class="vc-label" style="margin-top:10px">Registros de esta atención</p><div class="vc-list">${fromAttention.map(followupRow).join('')}</div>` : ''}
        ${f.producer?.code ? `<div class="vc-row-actions vc-row-actions--start"><a class="vc-btn vc-btn--sm" href="#/solicitud/nueva?atencion=${esc(f.id)}">${icon('clipboard')}Registrar solicitud</a><a class="vc-btn vc-btn--sm" href="#/seguimiento/nuevo?tipo=compromiso&atencion=${esc(f.id)}">${icon('flag')}Compromiso</a></div>` : ''}` : ''}
      ${f.kind === 'compromiso' ? '' : planHtml(f)}
      ${f.kind === 'atencion' || f.kind === 'solicitud' || finding ? `<div class="vc-row-actions vc-row-actions--start" data-doc-actions>${f.kind === 'atencion' || f.kind === 'solicitud' ? `<a class="vc-btn" href="#/informe/${f.kind}/${esc(f.id)}" data-report-link="${f.kind}">${icon('report')}Informe de ${f.kind === 'atencion' ? 'atención' : 'solicitud'}</a>` : ''}${finding ? `<button class="vc-btn" type="button" data-fsheet>${icon('report')}Ficha de seguimiento</button>` : ''}</div>` : ''}
      <p class="vc-syncline" data-sync="followups:${esc(f.id)}" data-sync-scope="registro"></p></section>
    ${await supportsHtml(f)}
    ${before.length ? `<section class="vc-card"><div class="vc-card__head"><h2>${icon('image')}Evidencia inicial (antes)</h2><span class="vc-muted vc-small">Comparala con la evidencia del seguimiento</span></div><div data-before>${galleryHtml(before)}</div></section>` : ''}
    <section class="vc-card vc-form"><div class="vc-card__head"><h2>${icon('flag')}Registrar seguimiento</h2></div>
      <div class="vc-grid2"><label class="vc-field" ${f.kind === 'atencion' ? 'hidden' : ''}><span>${esc(stateLabel(f.kind))}</span><select data-state>${stateOptions(f.kind, f.state).map(s => `<option ${s === stateOf(f.kind, f.state) ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label class="vc-field"><span>Nota (gestión, respuesta, verificación)</span><textarea data-note rows="1"></textarea></label></div>
      <div class="vc-grid2"><label class="vc-field"><span>Las fotos nuevas son evidencia de</span><select data-role><option value="seguimiento">Seguimiento o ejecución</option><option value="verificacion">Verificación (después)</option></select></label></div>
      <p class="vc-label">Evidencia de este seguimiento</p><div data-gal></div>
      <div class="vc-row-actions"><a class="vc-btn" href="#/nueva?finca=${esc(f.producerCode)}&seguimiento=${esc(f.id)}">${icon('calendar')}Visita de campo de seguimiento</a><button class="vc-btn vc-btn--primary" type="button" data-apply>${icon('check')}Registrar</button></div>
      ${(() => { // 1.6.3: el historial muestra lo más reciente; lo anterior queda plegado (nada se oculta: se abre con un toque).
        const li = h => `<li><span>${fdt(h.at)}</span><strong>${esc(h.event || stateOf(f.kind, h.state))}</strong>${h.note || h.by ? `<em>${esc([R.eventNote(h), h.by].filter(Boolean).join(' · '))}</em>` : ''}</li>`, hs = [...f.history].reverse();
        return `<p class="vc-label" style="margin-top:10px">Historial (${hs.length})</p><ol class="vc-history" data-history>${hs.slice(0, 3).map(li).join('')}</ol>${hs.length > 3 ? `<details class="vc-details" data-history-more><summary>${icon('clock')}Ver ${hs.length - 3} anteriores${icon('chevron')}</summary><div class="vc-details__body"><ol class="vc-history">${hs.slice(3).map(li).join('')}</ol></div></details>` : ''}`; })()}${changesHtml('followups', f)}</section>`);
  void paintSync(el);   // estado de sincronización de los DATOS del registro (los documentos tienen su propio indicador)
  hydrateGallery(el, [...before, ...evidence]);
  { const n = $('[data-before]', el); if (n) bindGallery(n, () => before, {visit, findingFor: () => finding}); }
  const gctx = {visit, visitId: f.visitId || null, followupId: f.id, lotKey: f.lotKey, context: ctx, role: 'seguimiento', findingFor: () => finding};
  await mountGallery($('[data-gal]', el), async () => (await store.all('photos')).filter(p => p.followupId === f.id && M.isLive(p)), gctx);
  el.addEventListener('change', e => { if (e.target.matches('[data-role]')) gctx.role = e.target.value; });
  bindPlan(el, {schedule: plan => M.scheduleFollowup('followups', f.id, plan), complete: d => M.completeScheduledFollowup('followups', f.id, d), cancel: d => M.cancelScheduledFollowup('followups', f.id, d), after: refresh,
    draft: {key: f.id, title: `Seguimiento · ${KIND[f.kind].label}`, hash: '#/seguimiento/' + f.id}});
  const draft = openDraft({form: 'nota-registro', key: f.id, title: `Nota · ${KIND[f.kind].label}${f.producerName ? ' · ' + f.producerName : ''}`, hash: '#/seguimiento/' + f.id});
  draft.bind($('[data-note]', el).closest('.vc-grid2'), stateGuard(draft, f.state));
  bindRelated(el, 'followups', f, refresh);
  bindSupports(el, f, refresh);
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-move-open]')) { draft.flush(); await openLocation('followups', f.id); return; }
    if (e.target.closest('[data-delete]')) { draft.flush(); await openRemove([{store: 'followups', id: f.id}], {after: async () => { draft.done(); leaveTo(R.isLive(finding) ? '#/hallazgo/' + finding.id : R.isLive(visit) ? '#/visita/' + visit.id : '#/gestion?k=' + f.kind); }}); return; }
    if (e.target.closest('[data-communicate]')) { draft.flush(); await openShare({store: 'followups', id: f.id}, {after: refresh}); return; }
    if (e.target.closest('[data-told]')) { draft.flush(); await askCommunicated([{id: f.id, text: recText(f)}], {after: refresh}); return; }
    const fs = e.target.closest('[data-fsheet]'); if (fs) { fs.disabled = true; try { await showFollowupSheet(finding.id); } finally { fs.disabled = false; } return; }
    if (!e.target.closest('[data-apply]')) return;
    const st = $('select[data-state]', el).value, note = $('[data-note]', el).value.trim();
    if (st === stateOf(f.kind, f.state) && !note) { toast('Sin cambios'); return; }
    await once('estado:' + f.id, async () => { await M.setFollowupState(f.id, st, note); draft.done(); toast('Estado registrado'); await refresh(); }, e.target.closest('[data-apply]'));
  });
}

/* ---------- Informes ---------- */
/** Productores con registros en este teléfono, del más reciente al más antiguo (acceso rápido al expediente). */
function expRecent(data) {
  const m = new Map();
  for (const r of [...data.visits.map(v => ({p: v.producer, at: v.startedAt})), ...data.findings.map(f => ({p: f.producer, at: f.observedAt})), ...data.followups.map(f => ({p: f.producer || (f.producerCode ? {code: f.producerCode, name: f.producerName} : null), at: f.createdAt}))]) {
    if (!r.p?.code) continue; const cur = m.get(r.p.code); if (!cur || cur.at < r.at) m.set(r.p.code, {code: r.p.code, name: r.p.name, zone: r.p.zone, at: r.at});
  }
  return [...m.values()].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6);
}
const expRow = f => `<a class="vc-item" href="#/informe/productor/${esc(f.code)}" data-exp="${esc(f.code)}"><span class="vc-item__ic">${icon('report')}</span><span class="vc-item__body"><span class="vc-item__title">${esc(f.name || 'Hacienda ' + f.code)}</span><span class="vc-item__sub">Cód. ${esc(f.code)}${f.zone ? ' · ' + esc(f.zone) : ''}</span></span>${icon('chevron')}</a>`;

/* ---------- Períodos, alcance y archivos de los informes (UX05 F5) ---------- */
const SEASON = 'reportSeason';
const periodBar = (from, to, o) => { const cur = periodKind(from, to, o); return `<div class="vc-seg vc-seg--wrap" role="group" aria-label="Período">${REPORT_PERIODS.map(([k, l]) => `<button type="button" data-rp="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>${cur === 'zafra' ? '<button class="vc-link" type="button" data-rp-season>Cambiar las fechas de la zafra</button>' : ''}`; };
/** Fechas de la zafra: las define la persona una vez en este equipo; la aplicación no supone ninguna. */
function askSeason(cur) {
  return new Promise(done => {
    let out = null; const s = sheet(`<form data-season-form><p class="vc-muted">Indicá cuándo empieza y termina la zafra. Se guarda en este equipo y podés cambiarla después.</p><div class="vc-grid2"><label class="vc-field"><span>Desde</span><input type="date" class="vc-input" name="from" required value="${esc(cur?.from || '')}"></label><label class="vc-field"><span>Hasta</span><input type="date" class="vc-input" name="to" required value="${esc(cur?.to || '')}"></label></div><p class="vc-note vc-note--warn" data-season-error hidden></p><div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="submit">Guardar</button></div></form>`, {title: 'Zafra actual', onClose: () => done(out)});
    $('form', s.body).addEventListener('submit', async e => { e.preventDefault(); const f = e.target, v = {from: f.elements.from.value, to: f.elements.to.value}; if (!validSeason(v)) { const p = $('[data-season-error]', s.body); p.hidden = false; p.textContent = 'La fecha final debe ser igual o posterior a la inicial.'; return; } await store.setSetting(SEASON, v); out = v; s.close(); });
  });
}
/** Aplica un toque en los botones de período. Devuelve las fechas nuevas o null si no cambia nada. */
async function pickPeriod(e, o) {
  const b = e.target.closest('[data-rp]'), edit = e.target.closest('[data-rp-season]'); if (!b && !edit) return undefined;
  const kind = edit ? 'zafra' : b.dataset.rp; if (kind === 'zafra' && (edit || !validSeason(o.season))) { const v = await askSeason(o.season); if (!v) return null; o.season = v; }
  return periodDates(kind, o);
}
async function deviceStatus() {
  const s = await SY.summary(); if (!s.configured) return {pending: 0, last: null, stale: false};
  return {pending: s.pendingRecords + s.pendingPhotos + s.conflicts.length, last: s.lastSyncAt, stale: !s.lastSyncAt || Date.now() - new Date(s.lastSyncAt) > 864e5};
}
const statusNote = s => !s.pending && !s.stale ? '' : `<div class="vc-note vc-note--warn vc-no-print" data-report-status><span><strong>${s.pending ? `Hay ${s.pending} ${s.pending === 1 ? 'registro' : 'registros'} de este equipo sin enviar.` : 'Este equipo lleva más de un día sin sincronizar.'}</strong> El informe cubre lo que tiene este equipo${s.last ? ` (sincronizado el ${fdt(s.last)})` : ''}. <a href="#/datos">Sincronizar</a></span></div>`;
/** Prepara un archivo y lo ofrece: compartir necesita un toque nuevo, por eso primero se genera. */
function openFile({title, name, make}) {
  let alive = true, file = null;
  const s = sheet(`<div data-file-sheet><p data-file-state role="status">Preparando…</p><div class="vc-lab__bar"><button class="vc-btn" type="button" data-fs="download" disabled>${icon('download')}Descargar</button><button class="vc-btn vc-btn--primary" type="button" data-fs="share" disabled>${icon('share')}Compartir</button></div></div>`, {title, onClose: () => { alive = false; }});
  const say = t => { const p = $('[data-file-state]', s.body); if (alive && p) p.textContent = t; };
  s.body.addEventListener('click', e => { const a = e.target.closest('[data-fs]')?.dataset.fs; if (!file) return; if (a === 'download') download(file.blob, name); if (a === 'share') void share([file.blob], [name]); });
  void (async () => { try { const f = await make(say, () => alive); if (!alive || !f) return; file = f; say([name, f.note, f.blob.size > 1048576 ? fmb(f.blob.size) : `${Math.max(1, Math.round(f.blob.size / 1024))} KB`].filter(Boolean).join(' · ')); $$('[data-fs]', s.body).forEach(b => { b.disabled = false; }); $('[data-file-sheet]', s.body).dataset.ready = '1'; } catch (err) { say('No se pudo preparar el archivo: ' + (err?.message || err)); } })();
}

export async function viewReports() {
  const data = await M.everything(), today = civilToday(), weekAgo = civilAddDays(today, -6);
  const status = await deviceStatus(), po = {today, season: await store.getSetting(SEASON, null), first: firstDay(data)};
  const recent = (list, at, n = 5) => [...list].sort((a, b) => String(at(b)).localeCompare(String(at(a)))).slice(0, n);
  const link = (href, ic, title, sub, attr = '') => `<a class="vc-item" href="${href}" ${attr}><span class="vc-item__ic">${icon(ic)}</span><span class="vc-item__body"><span class="vc-item__title">${esc(title)}</span><span class="vc-item__sub">${esc(sub)}</span></span>${icon('chevron')}</a>`;
  const sols = recent(data.followups.filter(f => f.kind === 'solicitud' && !f.removedFromVisit), f => f.createdAt), atts = recent(data.followups.filter(f => f.kind === 'atencion' && !f.removedFromVisit), f => f.attendedAt || f.createdAt);
  const el = mount(`<section class="vc-card vc-pagehead"><div class="vc-card__head"><div><h1>Centro de informes</h1><p class="vc-muted">Cada informe se ve en pantalla y sale igual en PDF y en Excel.</p></div></div>
      <div data-periods></div><div class="vc-grid2"><label class="vc-field"><span>Desde</span><input type="date" data-from value="${weekAgo}"></label><label class="vc-field"><span>Hasta</span><input type="date" data-to value="${today}"></label></div>
      <p class="vc-muted vc-small">El período aplica a la gestión del período, a la gestión por técnico y a las evidencias fotográficas.</p>${statusNote(status)}</section>
    <div class="vc-reportgroups">
    <section class="vc-card vc-repgroup" data-rep-group="tecnicos" data-exp-card><div class="vc-card__head"><h2>${icon('clipboard')}Informes técnicos</h2></div><p class="vc-muted vc-small">Expediente técnico del productor, informe de visita de campo e informe de hallazgo.</p>
      <p class="vc-label">Expediente técnico del productor</p>
      <label class="vc-search">${icon('search')}<input class="vc-input" type="search" placeholder="Productor, finca o código de suerte" data-exp-q></label>
      <div class="vc-list" data-exp-list style="margin-top:8px">${expRecent(data).map(expRow).join('') || '<p class="vc-empty">Escribí un nombre, un código de hacienda o de suerte.</p>'}</div>
      <p class="vc-label" style="margin-top:10px">Visitas de campo recientes</p><div class="vc-list">${recent(data.visits, v => v.startedAt, 4).map(v => link(`#/informe/visita/${esc(v.id)}`, 'calendar', v.producer.name, 'Informe de visita · ' + fdate(v.startedAt))).join('') || '<p class="vc-empty">Sin visitas de campo.</p>'}</div>
      <p class="vc-label" style="margin-top:10px">Hallazgos de campo recientes</p><div class="vc-list">${recent(data.findings.filter(f => !f.visitId || data.goneVisits.has(f.visitId)), f => f.observedAt, 4).map(f => link(`#/informe/hallazgo/${esc(f.id)}`, category(f.category).icon, `${category(f.category).label} · ${f.producer?.name || 'Por identificar'}`, 'Informe de hallazgo · ' + fdate(f.observedAt))).join('') || '<p class="vc-empty">Sin hallazgos de campo.</p>'}</div></section>
    <section class="vc-card vc-repgroup" data-rep-group="gerenciales"><div class="vc-card__head"><h2>${icon('gestion')}Informes gerenciales</h2></div><p class="vc-muted vc-small">Actividad del período y pendientes al día de consulta, con filtros por zona, productor, suerte, sistema, categoría, tipo, estado y responsable.</p>
      <div class="vc-replinks"><button class="vc-btn vc-btn--primary" type="button" data-rep="periodo">${icon('report')}Gestión del período</button><button class="vc-btn" type="button" data-rep="tecnico">${icon('users')}Gestión por técnico</button></div></section>
    <section class="vc-card vc-repgroup" data-rep-group="gestion"><div class="vc-card__head"><h2>${icon('flag')}Gestión y solicitudes</h2></div><p class="vc-muted vc-small">Agenda de compromisos y seguimientos activados; informes de atención y de solicitud (reservas y entregas parciales).</p>
      <div class="vc-replinks"><a class="vc-btn" href="#/informe/pendientes/todo" data-rep="pendientes">${icon('flag')}Agenda de seguimiento</a></div>
      <p class="vc-label" style="margin-top:10px">Solicitudes recientes</p><div class="vc-list">${sols.map(f => link(`#/informe/solicitud/${esc(f.id)}`, 'clipboard', f.text || 'Solicitud', `${f.producerName || 'General'} · ${stateOf('solicitud', f.state)} · ${fdate(f.createdAt)}`)).join('') || '<p class="vc-empty">Sin solicitudes.</p>'}</div>
      <p class="vc-label" style="margin-top:10px">Atenciones recientes</p><div class="vc-list">${atts.map(f => link(`#/informe/atencion/${esc(f.id)}`, 'atencion', f.text || 'Atención', `${f.producerName || 'General (sin finca)'} · ${f.medium || 'Medio no indicado'} · ${fdate(f.attendedAt || f.createdAt)}`)).join('') || '<p class="vc-empty">Sin atenciones.</p>'}</div></section>
    <section class="vc-card vc-repgroup" data-rep-group="evidencias"><div class="vc-card__head"><h2>${icon('evidence')}Evidencias y exportaciones</h2></div><p class="vc-muted vc-small">Evidencias fotográficas del período con filtros en cascada; exportación de todos los registros.</p>
      <div class="vc-replinks"><button class="vc-btn" type="button" data-rep="evidencias">${icon('evidence')}Evidencias fotográficas</button></div>
      <p class="vc-label" style="margin-top:10px">Exportar todos los registros</p>
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn" type="button" data-xlsx>${icon('download')}Excel</button><button class="vc-btn" type="button" data-geo>${icon('pin')}GeoJSON</button><a class="vc-btn" href="#/datos">${icon('archive')}Respaldo ZIP</a></div>
      <p class="vc-muted vc-small">Excel y GeoJSON incluyen todos los registros de este teléfono (no aplican filtros).</p></section>
    </div>
    <p class="vc-muted vc-small">Los productos individuales se generan desde la ficha de cada registro: informe de visita, hallazgo, evidencia de campo, atención, solicitud y ficha de seguimiento.</p>`, 'vc-main--wide');
  const expList = $('[data-exp-list]', el), recentExp = expRecent(data);
  const expQ = $('[data-exp-q]', el), from = $('[data-from]', el), to = $('[data-to]', el);
  const paintPeriod = () => { $('[data-periods]', el).innerHTML = periodBar(from.value, to.value, po); };
  const paintExp = async () => {
    const q = expQ.value.trim();
    if (!q) { expList.innerHTML = recentExp.map(expRow).join('') || '<p class="vc-empty">Escribí un nombre, un código de hacienda o de suerte.</p>'; return; }
    const {reader} = await maestro(), found = searchFarms(reader, q, 12).map(f => ({code: f.code, name: f.name, zone: f.zone}));
    if (expQ.value.trim() !== q) return;   // llegó otra búsqueda
    expList.innerHTML = found.map(expRow).join('') || '<p class="vc-empty">Sin coincidencias en el Maestro.</p>';
  };
  const kept = recallView('informes'); keepView('informes', () => ({q: expQ.value, from: from.value, to: to.value, day: today}));
  if (kept) { expQ.value = kept.q || ''; if (kept.day === today) { from.value = kept.from; to.value = kept.to; } if (expQ.value) await paintExp(); }
  paintPeriod(); from.addEventListener('change', paintPeriod); to.addEventListener('change', paintPeriod);
  expQ.addEventListener('input', () => void paintExp());
  el.addEventListener('click', async e => {
    const pd = await pickPeriod(e, po); if (pd !== undefined) { if (pd) { from.value = pd.from; to.value = pd.to; } else if (e.target.closest('[data-rp="rango"]')) from.focus(); paintPeriod(); return; }
    const r = e.target.closest('[data-rep]'); if (r) { e.preventDefault(); location.hash = `#/informe/${r.dataset.rep}/${$('[data-from]', el).value}_${$('[data-to]', el).value}`; }
    if (e.target.closest('[data-xlsx]')) download(await excelExport({...data, status}), `Visitas_CASUR_${fileDate()}.xlsx`);
    if (e.target.closest('[data-geo]')) download(geojsonExport(data), `Visitas_CASUR_ubicaciones_${fileDate()}.geojson`);
  });
}
const REPORT_OPTS_KEY = 'casur-visitas-report-options';
const reportOptions = () => { try { return normalizeOptions(JSON.parse(localStorage.getItem(REPORT_OPTS_KEY) || '{}')); } catch { return normalizeOptions(); } };
export async function viewReport(kind, arg, params = new URLSearchParams()) {
  const [data, status, season] = await Promise.all([M.everything(), deviceStatus(), store.getSetting(SEASON, null)]), po = {today: civilToday(), season, first: firstDay(data)}; let build = null, input = null, title = '', extraBar = null, recompute = null, setPeriod = null;
  /** Lo que va al Excel: la misma selección de la pantalla. */
  let book = () => ({sel: input, opts: {}});
  const todayIso = civilToday(), weekAgo = civilAddDays(todayIso, -6), isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const range = () => { const [from, to] = String(arg || '').split('_'); return {from, to, inRange: d => civilDate(d || '') >= from && civilDate(d || '') <= to}; };
  if (kind === 'visita') {
    const visit = data.visits.find(v => v.id === arg); if (!visit) throw Error('Visita no encontrada');
    const features = await featuresFor(snapshotLotCodes(visit.masterSnapshot)).catch(() => []);
    // Integridad histórica: el Maestro vigente se muestra APARTE de la instantánea de la visita (nunca la reemplaza).
    const cur = await maestro().then(({reader}) => ({reader, map: new Map(snapshotRecords(visit.masterSnapshot).map(r => [r.key, reader.byKey(r.key)]).filter(([, r]) => r))})).catch(() => null);
    build = visitReportHtml; input = {visit, findings: data.findings.filter(f => f.visitId === arg), followups: data.followups.filter(f => f.visitId === arg), photos: data.photos.filter(p => p.visitId === arg || data.findings.some(f => f.visitId === arg && f.id === p.findingId)), features, current: cur?.map || null, currentVersion: cur?.reader.version().dataVersion || ''};
    title = `Visita_${safeName(visit.producer.name)}_${fdate(visit.startedAt)}`;
  } else if (kind === 'hallazgo') {
    const finding = data.findings.find(f => f.id === arg); if (!finding) throw Error('Hallazgo no encontrado');
    const visit = finding.visitId ? data.visits.find(v => v.id === finding.visitId) : null, fus = data.followups.filter(f => f.findingId === arg), ids = new Set(fus.map(f => f.id));
    const rec = finding.record || M.recordOf(visit, finding.lotKey);
    const lots = visit?.masterSnapshot ? snapshotLotCodes(visit.masterSnapshot) : rec ? [rec.identity.lotCode] : [];
    const features = lots.length ? await featuresFor(lots).catch(() => []) : [];
    build = findingReportHtml; input = {finding, visit, followups: fus, photos: data.photos.filter(p => p.findingId === arg), followPhotos: data.photos.filter(p => ids.has(p.followupId)), features};
    book = () => ({sel: {visits: visit ? [visit] : [], findings: [finding], followups: fus, photos: [...input.photos, ...input.followPhotos]}, opts: {}});
    title = `Hallazgo_${safeName(category(finding.category).label)}_${safeName(finding.producer?.name || 'sin_identificar')}_${fdate(finding.observedAt)}`;
  } else if (kind === 'productor') {
    const {reader} = await maestro(), farm = reader.farm(arg); if (!farm) throw Error('Productor no encontrado en el Maestro');
    const own = x => (x.producer?.code ?? x.producerCode) === farm.code, records = reader.lotsOf(farm.code).filter(r => r.state.presence !== 'absent');
    const features = await featuresFor(records.map(r => r.identity.lotCode)).catch(() => []);
    // Período del expediente (mismo criterio y mismos indicadores que la pantalla): ?p=7d|30d|todo|rango&desde&hasta.
    const ep = {kind: params.get('p') || 'todo', from: params.get('desde') || '', to: params.get('hasta') || ''};
    const base = {farm: {...farm, zone: [...new Set(records.map(r => r.farm.zone).filter(Boolean))].join(', ') || farm.zone}, records, version: {...reader.version(), generatedAt: reader.view?.generatedAt || null}, visits: data.visits.filter(v => v.producer.code === farm.code), findings: data.findings.filter(own), followups: data.followups.filter(own), photos: data.photos.filter(own), features, status};
    recompute = () => { input = {...base, period: DM.periodRange(ep.kind, {from: ep.from, to: ep.to})}; const q = new URLSearchParams({p: input.period.kind}); if (input.period.kind === 'rango') { q.set('desde', input.period.from); q.set('hasta', input.period.to); } replaceUrl(`#/informe/productor/${farm.code}?${q}`); };
    extraBar = () => `<div class="vc-report-filters vc-no-print" data-exp-period><div class="vc-seg vc-seg--wrap" role="group" aria-label="Período">${Object.entries(DM.PERIODS).map(([k, l]) => `<button type="button" data-ep="${k}" aria-pressed="${input.period.kind === k}">${esc(l)}</button>`).join('')}</div>
      ${input.period.kind === 'rango' ? `<label class="vc-field vc-field--inline"><span>Desde</span><input type="date" class="vc-input vc-input--pill" data-epd="from" value="${input.period.from}"></label><label class="vc-field vc-field--inline"><span>Hasta</span><input type="date" class="vc-input vc-input--pill" data-epd="to" value="${input.period.to}"></label>` : ''}</div>`;
    extraBar.change = e => { const k = e.target.dataset.epd; if (!k || !isDate(e.target.value)) return false; ep[k] = e.target.value; ep.kind = 'rango'; return true; };
    extraBar.click = e => { const b = e.target.closest('[data-ep]'); if (!b) return false; ep.kind = b.dataset.ep; if (ep.kind === 'rango' && !(isDate(ep.from) && isDate(ep.to))) { ep.from = civilAddDays(todayIso, -29); ep.to = todayIso; } return true; };
    recompute(); build = producerReportHtml;
    title = `Expediente_${safeName(farm.name)}_${fileDate()}`;
    book = () => ({sel: periodScope(input, input.period), opts: {all: input, period: input.period, management: true, complete: true}});
  } else if (kind === 'pendientes') {
    // Modo y período en la ruta: pendientes/MODO_DESDE_HASTA (la ruta anterior «pendientes/todo» sigue funcionando).
    const parts = String(arg || '').split('_'), ag = {mode: R.AGENDA_MODES[parts[0]] ? parts.shift() : 'todos'};
    ag.from = isDate(parts[0]) ? parts[0] : weekAgo; ag.to = isDate(parts[1]) ? parts[1] : todayIso;
    recompute = () => { input = {...data, ...ag, status}; replaceUrl(`#/informe/pendientes/${ag.mode}_${ag.from}_${ag.to}`); };
    extraBar = () => `<div class="vc-report-filters vc-no-print" data-agenda-bar><div class="vc-seg vc-seg--wrap" role="group" aria-label="Pendientes">${Object.entries(R.AGENDA_MODES).map(([k, l]) => `<button type="button" data-ag-mode="${k}" aria-pressed="${ag.mode === k}">${esc(l)}</button>`).join('')}</div>
      ${ag.mode === 'periodo' ? `<label class="vc-field vc-field--inline"><span>Desde</span><input type="date" class="vc-input vc-input--pill" data-ag="from" value="${ag.from}"></label><label class="vc-field vc-field--inline"><span>Hasta</span><input type="date" class="vc-input vc-input--pill" data-ag="to" value="${ag.to}"></label>` : ''}</div>`;
    extraBar.change = e => { const k = e.target.dataset.ag; if (!k || !isDate(e.target.value)) return false; ag[k] = e.target.value; return true; };
    extraBar.click = e => { const b = e.target.closest('[data-ag-mode]'); if (!b) return false; ag.mode = b.dataset.agMode; return true; };
    book = () => { const {main, priorOverdue} = R.agendaSelect(R.agenda(input), {mode: ag.mode, from: ag.from, to: ag.to}), ids = new Set([...main, ...priorOverdue].map(a => a.record.id)), of = l => l.filter(r => ids.has(r.id)); return {sel: {visits: of(data.visits), findings: of(data.findings), followups: of(data.followups), photos: []}, opts: {}}; };
    recompute(); build = pendingReportHtml; title = `Agenda_seguimiento_${fileDate()}`;
  } else if (kind === 'evidencias') {
    // Filtros en cascada opcionales: período → zona → productor → finca → suerte → tema (en la ruta, para recargar igual).
    const r0 = range(), ef = {from: isDate(r0.from) ? r0.from : weekAgo, to: isDate(r0.to) ? r0.to : todayIso};
    for (const l of EVIDENCE_LEVELS) ef[l] = params.get(l) || '';
    const F = new Map(data.findings.map(f => [f.id, f])), U = new Map(data.followups.map(f => [f.id, f]));
    const topicOf = p => { const fu = p.followupId ? U.get(p.followupId) : null, fi = F.get(p.findingId || fu?.findingId), c = p.category || fi?.category;
      return c ? {id: 'cat:' + c, label: category(c).label} : fu ? {id: 'kind:' + fu.kind, label: KIND[fu.kind].label} : {id: '__none', label: 'Sin tema'}; };
    let cas = null;
    recompute = () => {
      const base = data.photos.filter(p => { const d = civilDate(p.takenAt || p.addedAt || ''); return d >= ef.from && d <= ef.to; });
      cas = evidenceCascade(base, ef, {topicOf}); for (const l of EVIDENCE_LEVELS) ef[l] = cas.filters[l] || '';
      input = {from: ef.from, to: ef.to, photos: cas.photos, applied: cas.applied, status};
      const q = new URLSearchParams(EVIDENCE_LEVELS.filter(l => ef[l]).map(l => [l, ef[l]])).toString();
      replaceUrl(`#/informe/evidencias/${ef.from}_${ef.to}${q ? '?' + q : ''}`);
    };
    const ALL = {zona: 'Todas las zonas', productor: 'Todos los productores', finca: 'Todas las fincas', suerte: 'Todas las suertes', tema: 'Todos los temas'};
    extraBar = () => `<div class="vc-report-filters vc-no-print" data-evfilters>${periodBar(ef.from, ef.to, po)}<label class="vc-field vc-field--inline"><span>Desde</span><input type="date" class="vc-input vc-input--pill" data-ef="from" data-report-from value="${ef.from}"></label><label class="vc-field vc-field--inline"><span>Hasta</span><input type="date" class="vc-input vc-input--pill" data-ef="to" value="${ef.to}"></label>
      ${EVIDENCE_LEVELS.map(l => `<select class="vc-input vc-input--pill" data-ef="${l}" aria-label="${ALL[l]}"><option value="">${ALL[l]}</option>${cas.options[l].map(([v, t]) => `<option value="${esc(v)}" ${ef[l] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`).join('')}
      ${EVIDENCE_LEVELS.some(l => ef[l]) ? '<button class="vc-btn vc-btn--sm" type="button" data-ef-clear>Quitar filtros</button>' : ''}<span class="vc-muted vc-small" data-ef-count>${cas.photos.length} fotografías</span></div>`;
    extraBar.change = e => { const k = e.target.dataset.ef; if (!k) return false; if ((k === 'from' || k === 'to') && !isDate(e.target.value)) return false; ef[k] = e.target.value; return true; };
    extraBar.click = e => { if (!e.target.closest('[data-ef-clear]')) return false; for (const l of EVIDENCE_LEVELS) ef[l] = ''; return true; };
    setPeriod = d => { ef.from = d.from; ef.to = d.to; }; book = () => ({sel: {photos: input.photos}, opts: {lines: [`Del ${fdate(ef.from)} al ${fdate(ef.to)}`, cas.applied.length ? 'Filtros: ' + cas.applied.join(' · ') : '', scopeLine(status)]}});
    recompute(); build = evidenceReportHtml; title = `Evidencias_${fdate(ef.from)}_${fdate(ef.to)}`;
  } else if (kind === 'evidencia') {
    const photo = data.photos.find(p => p.id === arg); if (!photo) throw Error('Evidencia no encontrada');
    const followup = photo.followupId ? data.followups.find(x => x.id === photo.followupId) || null : null;
    const finding = data.findings.find(f => f.id === (photo.findingId || followup?.findingId)) || null, visit = data.visits.find(v => v.id === (photo.visitId || finding?.visitId || followup?.visitId)) || null;
    let labeled = null; if (photo.blob) { try { labeled = await labelFor(photo, {visit, finding}); } catch { /* sin etiqueta: se usa el original */ } }
    build = evidencePhotoReportHtml; input = {photo, labeled, finding, visit, followup}; book = () => ({sel: {photos: [photo]}, opts: {}}); title = `Evidencia_${safeName(photo.producer?.name || 'sin_identificar')}_${fdate(photo.takenAt || photo.addedAt)}`;
  } else if (kind === 'atencion' || kind === 'solicitud') {
    const f = data.followups.find(x => x.id === arg && x.kind === kind); if (!f) throw Error('Registro no encontrado');
    const visit = f.visitId ? data.visits.find(v => v.id === f.visitId) || null : null, finding = f.findingId ? data.findings.find(x => x.id === f.findingId) || null : null;
    const photos = data.photos.filter(p => p.followupId === f.id), resById = new Map(R.reservationsOf(f).map(r => [r.id, r]));
    const documents = (await D.documentsOf('followups', f.id)).map(d => ({...d, reservationLabel: d.reservationId && resById.get(d.reservationId) ? 'Reserva ' + resById.get(d.reservationId).number : ''}));
    book = () => ({sel: {followups: [f, ...(input.derived || [])], photos}, opts: {}});
    if (kind === 'atencion') { build = attentionReportHtml; input = {attention: f, derived: data.followups.filter(x => x.attentionId === f.id && !x.removedFromVisit), visit, finding, photos, documents}; title = `Atencion_${safeName(f.producerName || 'general')}_${fdate(f.attendedAt || f.createdAt)}`; }
    else { build = requestReportHtml; input = {request: f, attention: f.attentionId ? data.followups.find(x => x.id === f.attentionId) || null : null, visit, finding, photos, documents}; title = `Solicitud_${safeName(f.producerName || 'general')}_${fdate(f.createdAt)}`; }
  } else {
    // Gestión del período (UX04): filtros de alcance en la ruta (?zona=&productor=&suerte=&sistema=&categoria=&tipo=&estado=&responsable=).
    const r0 = range(), pr = {from: isDate(r0.from) ? r0.from : weekAgo, to: isDate(r0.to) ? r0.to : todayIso}, PF = ['zona', 'productor', 'suerte', 'sistema', 'categoria', 'tipo', 'estado', 'responsable'], pf = Object.fromEntries(PF.map(k => [k, params.get(k) || '']));
    const {reader} = await maestro(), sysCache = new Map();
    const lotsCache = c => { if (!sysCache.has(c)) sysCache.set(c, reader.lotsOf(c)); return sysCache.get(c); };
    const codeOf = r => r.producer?.code ?? r.producerCode ?? null;
    // Sistema del registro con TODAS sus suertes (independiente del orden), priorizando su dato histórico; la procedencia
    // (dato registrado o Maestro vigente) se cuenta y se declara en el informe.
    const sysOf = new Map(), systemDetail = r => { if (!sysOf.has(r.id ?? r)) sysOf.set(r.id ?? r, DM.recordSystem(r, {currentOf: k => reader.byKey(k), farmLotsOf: lotsCache})); return sysOf.get(r.id ?? r); };
    const systemOf = r => systemDetail(r).system;
    const sysNote = sc => { const recs = [...sc.visits, ...sc.findings, ...sc.followups, ...sc.photos], n = k => recs.filter(r => systemDetail(r).source === k).length;
      const parts = [n('historico') && `${n('historico')} con el dato registrado`, n('vigente') && `${n('vigente')} con el Maestro vigente (sin dato histórico)`, n('mixta') && `${n('mixta')} con ambos`].filter(Boolean);
      return `Sistema ${DM.SYSTEM_LABEL[pf.sistema]}${parts.length ? ' (' + parts.join(', ') + ')' : ''}`; };
    const zoneOf = r => r.producer?.zone || (codeOf(r) ? reader.farm(codeOf(r))?.zone || reader.lotsOf(codeOf(r))[0]?.farm?.zone : null) || null;
    const producersAll = [...new Map([...data.visits, ...data.findings, ...data.followups, ...data.photos].map(r => [codeOf(r), r]).filter(([c]) => c)).keys()].map(c => [c, reader.farm(c)?.name || 'Hacienda ' + c]).sort((a, b) => a[1].localeCompare(b[1]));
    const findingsByVisit = new Map(); for (const f of data.findings) if (R.isLive(f) && f.visitId) findingsByVisit.set(f.visitId, (findingsByVisit.get(f.visitId) || 0) + 1);
    let opts = {};
    recompute = () => {
      const scoped = DM.scopeFilter(data, pf, {systemOf, zoneOf});
      const applied = [pf.zona && 'Zona ' + pf.zona, pf.productor && (reader.farm(pf.productor)?.name || pf.productor), pf.suerte && 'Suerte ' + lotNum(pf.suerte), pf.sistema && sysNote(scoped), pf.categoria && category(pf.categoria).label, pf.tipo && DM.SCOPE_TYPES[pf.tipo], pf.estado && DM.SCOPE_STATES[pf.estado] + ' (al día de consulta; sin evidencias)', pf.responsable && 'Responsable: ' + pf.responsable].filter(Boolean);
      input = {from: pr.from, to: pr.to, all: scoped, applied, byTechnician: kind === 'tecnico', status, findingsByVisit, ...periodScope(scoped, pr)};
      const lotsOpts = pf.productor ? reader.lotsOf(pf.productor).filter(r => r.state.presence !== 'absent').map(r => [r.key, 'Suerte ' + r.identity.lot]) : [];
      opts = {zona: [...new Set([...data.visits, ...data.findings, ...data.followups].map(zoneOf).filter(Boolean))].sort().map(z => [z, z]), productor: producersAll, suerte: lotsOpts,
        sistema: ['riego', 'secano', 'mixto', 'no identificado'].map(k => [k, DM.SYSTEM_LABEL[k]]), categoria: [...new Set(data.findings.map(f => f.category))].map(c => [c, category(c).label]).sort((a, b) => a[1].localeCompare(b[1])),
        tipo: Object.entries(DM.SCOPE_TYPES), estado: Object.entries(DM.SCOPE_STATES), responsable: [...new Set([...data.visits, ...data.findings, ...data.followups, ...data.photos].flatMap(DM.peopleOf))].sort((a, b) => a.localeCompare(b, 'es')).map(n => [n, n])};
      const q = new URLSearchParams(PF.filter(k => pf[k]).map(k => [k, pf[k]])).toString();
      replaceUrl(`#/informe/${kind === 'tecnico' ? 'tecnico' : 'periodo'}/${pr.from}_${pr.to}${q ? '?' + q : ''}`);
    };
    const ALL = {zona: 'Todas las zonas', productor: 'Todos los productores', suerte: 'Todas las suertes', sistema: 'Riego y secano', categoria: 'Todas las categorías', tipo: 'Todos los tipos', estado: 'Todo estado', responsable: 'Todos los responsables'};
    extraBar = () => `<div class="vc-report-filters vc-no-print" data-pfilters>${periodBar(pr.from, pr.to, po)}<label class="vc-field vc-field--inline"><span>Desde</span><input type="date" class="vc-input vc-input--pill" data-pfd="from" data-report-from value="${pr.from}"></label><label class="vc-field vc-field--inline"><span>Hasta</span><input type="date" class="vc-input vc-input--pill" data-pfd="to" value="${pr.to}"></label>
      ${PF.map(k => `<select class="vc-input vc-input--pill" data-pf="${k}" aria-label="${ALL[k]}" ${k === 'suerte' && !pf.productor ? 'disabled title="Elegí un productor"' : ''}><option value="">${ALL[k]}</option>${opts[k].map(([v, t]) => `<option value="${esc(v)}" ${pf[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`).join('')}
      ${PF.some(k => pf[k]) ? '<button class="vc-btn vc-btn--sm" type="button" data-pf-clear>Quitar filtros</button>' : ''}</div>`;
    extraBar.change = e => { const d = e.target.dataset.pfd; if (d) { if (!isDate(e.target.value)) return false; pr[d] = e.target.value; return true; } const k = e.target.dataset.pf; if (!k) return false; pf[k] = e.target.value; if (k === 'productor') pf.suerte = ''; return true; };
    extraBar.click = e => { if (!e.target.closest('[data-pf-clear]')) return false; for (const k of PF) pf[k] = ''; return true; };
    setPeriod = d => { pr.from = d.from; pr.to = d.to; };
    book = () => ({sel: input, opts: {all: input.all, period: pr, findingsByVisit, management: true, complete: true, lines: [`Del ${fdate(pr.from)} al ${fdate(pr.to)}`, input.applied.length ? 'Filtros: ' + input.applied.join(' · ') : '', scopeLine(status)]}});
    recompute(); build = periodReportHtml;
    title = `${kind === 'tecnico' ? 'Gestion_por_tecnico' : 'Gestion'}_${fdate(pr.from)}_${fdate(pr.to)}`;
  }
  const seg = (name, items, cur) => `<div class="vc-seg" role="group" aria-label="${esc(name)}">${items.map(([v, l]) => `<button type="button" data-opt="${esc(name)}" data-val="${v}" aria-pressed="${String(cur) === String(v)}">${esc(l)}</button>`).join('')}</div>`;
  const toolbar = o => `<div class="vc-report-opts vc-no-print" data-opts>${seg('color', [['color', 'Color'], ['gris', 'Escala de grises']], o.color)}${seg('chrono', [['asc', 'Cronología ↑'], ['desc', 'Cronología ↓']], o.chrono)}${seg('photos', [['true', 'Con fotos'], ['false', 'Sin fotos']], o.photos)}${seg('map', [['true', 'Con mapa'], ['false', 'Sin mapa']], o.map)}${kind === 'productor' ? seg('detail', [['detallado', 'Detallado'], ['resumido', 'Resumido']], o.detail) : ['periodo', 'tecnico'].includes(kind) ? seg('detail', [['detallado', 'Detallado'], ['resumido', 'Consolidado']], o.detail) : ''}${['visita', 'hallazgo', 'productor', 'evidencia', 'atencion', 'solicitud'].includes(kind) ? seg('audience', [['interno', 'Interno'], ['compartir', 'Para compartir']], o.audience) : ''}</div>`;
  const el = mount(`<div class="vc-row-actions vc-no-print" style="margin:0"><button class="vc-btn" type="button" onclick="history.back()">${icon('back')}Volver</button><button class="vc-btn vc-btn--primary" type="button" data-pdf>${icon('share')}PDF</button><button class="vc-btn" type="button" data-report-xlsx>${icon('download')}Excel</button><button class="vc-btn" type="button" data-print>${icon('print')}Imprimir</button></div>${statusNote(status)}${copyNote([...(input.photos || []), ...(input.followPhotos || []), ...(input.photo ? [input.photo] : [])])}<div data-toolbar></div><div class="vc-report-wrap" data-report></div>`);
  let turn = 0, images = Promise.resolve(0);
  const paint = () => {
    const o = reportOptions(), mine = ++turn, host = $('[data-report]', el); $('[data-toolbar]', el).innerHTML = toolbar(o) + (extraBar ? extraBar() : ''); host.innerHTML = renderReport(build, {goneVisits: data.goneVisits, ...input}, o);
    images = prepareImages(host, [...(input.photos || []), ...(input.followPhotos || [])], {alive: () => mine === turn && host.isConnected}).catch(() => 0);
  };
  /** Nombre del archivo con el período vigente (los filtros pueden haber cambiado desde que se abrió). */
  const fileName = () => setPeriod ? title.replace(/_\d{2}-[A-Z][a-z]{2}-\d{4}_\d{2}-[A-Z][a-z]{2}-\d{4}$/, `_${fdate(input.from)}_${fdate(input.to)}`) : title;
  if (extraBar) el.addEventListener('change', e => { if (extraBar.change(e)) { recompute(); paint(); } });
  paint();
  document.title = title;
  view.cleanup.push(() => { document.title = 'Visitas de Campo'; });
  el.addEventListener('click', e => {
    if (e.target.closest('[data-print]')) { document.title = fileName(); void images.then(() => window.print()); return; }
    if (e.target.closest('[data-pdf]')) { openFile({title: 'Informe en PDF', name: fileName() + '.pdf', make: async (say, alive) => { const lost = await images; if (!alive()) return null; const f = await buildReportPdf($('[data-report] > article', el), {onStep: (n, t) => say(`Preparando fotografías: ${n} de ${t}…`)}); return {blob: f.blob, note: [`${f.pages} ${f.pages === 1 ? 'página' : 'páginas'}`, lost + f.lost ? `${lost + f.lost} ${lost + f.lost === 1 ? 'fotografía no se pudo leer' : 'fotografías no se pudieron leer'}` : ''].filter(Boolean).join(' · ')}; }}); return; }
    if (e.target.closest('[data-report-xlsx]')) { openFile({title: 'Informe en Excel', name: fileName() + '.xlsx', make: async () => { const {sel, opts} = book(), head = $$('[data-report] .vc-report__head > div:first-child :is(h1, p)', el).map(x => x.textContent.trim()); return {blob: await excelExport({goneVisits: data.goneVisits, ...sel}, {title: head[0], lines: head.slice(1), management: false, complete: false, ...opts}), note: ''}; }}); return; }
    if (setPeriod && e.target.closest('[data-rp], [data-rp-season]')) { void pickPeriod(e, po).then(d => { if (d) { setPeriod(d); recompute(); paint(); } else if (e.target.closest('[data-rp="rango"]')) $('[data-report-from]', el)?.focus(); }); return; }
    if (extraBar?.click(e)) { recompute(); paint(); return; }
    const b = e.target.closest('[data-opt]');
    if (b) { const o = reportOptions(), v = b.dataset.val; o[b.dataset.opt] = v === 'true' ? true : v === 'false' ? false : v; try { localStorage.setItem(REPORT_OPTS_KEY, JSON.stringify(o)); } catch { /* sin almacenamiento */ } paint(); }
  });
}

/* ---------- Datos, respaldos y configuración ---------- */
/* ---------- Sincronización en vivo (1.6.3) ----------
   Los contadores de la pantalla Datos se actualizan solos con los eventos de sincronización y los cambios locales
   (también los de otra pestaña). Solo se lee IndexedDB y la cola; no se hace ninguna petición al servidor. */
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : w.endsWith('r') ? 'es' : 's'}`;
const STATE_TONE = {local: '', pendiente: 'vc-chip--warn', sincronizando: 'vc-chip--run', sincronizado: 'vc-chip--ok', atencion: 'vc-chip--err'};
function syncHead(sum) {
  if (!sum.configured) return ['', 'No configurada · Guardado localmente', 'local'];
  if (sum.sessionEnded) return ['', 'Sesión cerrada', 'local'];
  const st = sum.state, nPend = sum.pendingRecords + sum.pendingPhotos;
  const detail = st === 'atencion' ? (sum.sessionExpired ? 'sesión vencida' : [sum.conflicts.length ? plural(sum.conflicts.length, 'conflicto') : '', sum.errors ? plural(sum.errors, 'error') : '', sum.reactivated.length ? plural(sum.reactivated.length, 'reactivado') : ''].filter(Boolean).join(' · '))
    : st === 'pendiente' ? `${nPend} pendiente${nPend === 1 ? '' : 's'}` : '';
  return [STATE_TONE[st], `${SY.OVERALL_LABEL[st]}${detail ? ' · ' + detail : ''}`, st];
}
/** Avisos de cuota de originales y de operaciones del almacenamiento (los devuelve el servidor en el ciclo). */
function quotaNotes(sum) {
  const gb = n => (n / 1e9).toLocaleString('es', {maximumFractionDigits: 2}), qt = sum.quota, qb = qt?.bytes, qo = qt?.ops;
  const quotaNote = !qb?.level ? '' : qb.level === 'bloqueo' ? `<p class="vc-note vc-note--err">${icon('alert')}<span>Almacenamiento de originales <strong>lleno</strong> (${gb(qb.used)} de ${gb(qb.block)} GB): no se aceptan más fotos en el servidor. Las fotos pendientes siguen guardadas en el teléfono; avisá a la administración.</span></p>`
    : qb.level === 'alerta' ? `<p class="vc-note vc-note--warn">${icon('alert')}<span>Almacenamiento de originales al <strong>${Math.round(qb.percentOfBlock)} %</strong> del límite (${gb(qb.used)} de ${gb(qb.block)} GB). Avisá a la administración antes de que se bloquee.</span></p>`
    : qb.level === 'aviso' ? `<p class="vc-note">${icon('info')}<span>Almacenamiento de originales en <strong>${gb(qb.used)} GB</strong> (aviso desde ${gb(qb.warn)} GB; límite ${gb(qb.block)} GB).</span></p>` : '';
  const opsNote = !qo?.A || !qo?.B ? '' : ['A', 'B'].some(c => qo[c].level === 'bloqueo') ? `<p class="vc-note vc-note--warn">${icon('alert')}<span>Se alcanzó el tope mensual de operaciones del almacenamiento (${qo.A.level === 'bloqueo' ? 'subidas' : 'lecturas'}); se renueva el primer día del mes. Los datos siguen sincronizándose.</span></p>`
    : ['A', 'B'].some(c => qo[c].level === 'aviso') ? `<p class="vc-note">${icon('info')}<span>El uso mensual de operaciones del almacenamiento supera el 80 % del tope.</span></p>` : '';
  return quotaNote + opsNote;
}
/* 1.6.5: piezas de Datos que dependen de los registros y fotos del equipo; liveSync las repinta sin reconstruir la pantalla. */
const storageLine = (visits, photos, storage) => `${visits.length} visitas · ${photos.length} fotos · ${fmb(storage.usage)} usados${storage.quota ? ` de ${fmb(storage.quota)}` : ''}`;
const backupCountsHtml = photos => Object.entries(BACKUP_STATES).map(([k, l]) => `<div><dt>${esc(l)}</dt><dd>${photos.filter(p => backupStateOf(p) === k).length}</dd></div>`).join('');
const pendingOf = photos => photos.filter(p => p.blob && backupStateOf(p) !== 'confirmada').reduce((s, p) => s + p.size, 0);
const setHtml = (node, html) => { if (node && node.innerHTML !== html) node.innerHTML = html; };
/** Aviso de retirada (1.6.4): se pinta al abrir Datos y se repinta en vivo con los indicadores. Solo lectura local. */
function removalNoticeHtml(removal, avail) {
  const blockedNote = `<p class="vc-note vc-note--warn" data-removal="blocked">${icon('alert')}<span>${esc(removalText(removal))}</span></p>`;
  return !removal.ok ? blockedNote : !avail.ok ? `<p class="vc-note" data-removal="unavailable">${icon('info')}<span>${esc(avail.reason)}</span></p>`
    : `<p class="vc-note" data-removal="ok">${icon('check')}<span>Registros y fotos confirmados por el servidor${removal.completable.length ? ` (${removal.completable.length} original${removal.completable.length === 1 ? '' : 'es'} se confirmará${removal.completable.length === 1 ? '' : 'n'} al preparar)` : ''}.${removal.toVerify.length ? ` ${removal.toVerify.length} documento${removal.toVerify.length === 1 ? '' : 's'} se comprobará${removal.toVerify.length === 1 ? '' : 'n'} contra los respaldos ZIP que elijas en el paso de retirada.` : ''}</span></p>`;
}
/** Fotos cuyo archivo no llegó a este teléfono, por motivo. Las que se reintentan solas ya están en «por descargar». */
function unavailableHtml(sum) {
  const list = Object.entries(sum.unavailable || {}).filter(([, n]) => n); if (!list.length) return '';
  return `<div class="vc-note" style="display:block" data-unavailable><p><strong>Fotos sin archivo en este teléfono</strong> (la ficha y la miniatura se conservan)</p><ul class="vc-unavail">${list.map(([k, n]) => `<li data-avail="${k}"><b>${n}</b> · ${esc(AVAILABILITY[k]?.label || k)}</li>`).join('')}</ul>${sum.retryable ? `<button class="vc-btn vc-btn--sm" type="button" data-retry-all>${icon('sync')}Reintentar ahora</button>` : ''}</div>`;
}
function syncLiveHtml(sum) {
  const cell = (k, label, n, tone = '') => `<div class="${n && tone ? 'is-' + tone : ''}"><dt>${label}</dt><dd data-sync-n="${k}">${n}</dd></div>`;
  return `<dl class="vc-agro vc-syncgrid">${cell('records', 'Registros pendientes', sum.pendingRecords, 'warn')}${cell('photos', 'Fotos pendientes', sum.pendingPhotos, 'warn')}${cell('errors', 'Con error', sum.errors, 'err')}${cell('conflicts', 'Conflictos', sum.conflicts.length, 'err')}
      ${sum.heldPhotos ? cell('held', 'Fotos solo en este teléfono', sum.heldPhotos) : ''}${cell('missing', 'Originales por descargar', sum.missingOriginals, 'warn')}${cell('synced', 'Sincronizados', sum.synced)}</dl>
    ${unavailableHtml(sum)}
    <p class="vc-muted vc-small" data-sync-last>Última sincronización: ${sum.lastSyncAt ? fdt(sum.lastSyncAt) : 'todavía no'}${sum.running ? ' · <strong>sincronizando ahora…</strong>' : ''}${sum.online ? '' : ' · sin conexión'} · automática al guardar, al recuperar la conexión y cada minuto.</p>
    ${quotaNotes(sum)}
    ${sum.lastError ? `<p class="vc-note vc-note--warn">${icon('alert')}<span>Último intento (${fdt(sum.lastError.at)}): ${esc(SY.reasonText(sum.lastError.message))}. Se reintenta solo al recuperar la conexión.</span></p>` : ''}
    ${sum.errorDetails.length ? `<div class="vc-syncerr" data-sync-errors><p class="vc-label">Registros que requieren atención (${sum.errorDetails.length})</p>${sum.errorDetails.slice(0, 20).map(x => `<div class="vc-note vc-note--warn vc-syncerr__item" data-sync-error="${esc(x.key)}">${icon('alert')}<span><strong>${esc(x.type)}</strong>${x.farm ? ` · ${esc(x.farm)}` : ''}${x.lots ? ` · Suerte ${esc(x.lots)}` : ''}${x.date ? ` · ${fdt(x.date)}` : ''}<br>${esc(x.reason)}${x.attempts > 1 ? ` <span class="vc-muted vc-small">(${x.attempts} intentos)</span>` : ''} <span class="vc-muted vc-small">· ref. ${esc(x.shortId)}</span></span></div>`).join('')}${sum.errorDetails.length > 20 ? `<p class="vc-muted vc-small">… y ${sum.errorDetails.length - 20} más.</p>` : ''}</div>` : ''}
    ${sum.reactivated.length ? `<div class="vc-note vc-note--warn" style="display:block" data-reactivated-note><p><strong>${plural(sum.reactivated.length, 'registro')} que estaba${sum.reactivated.length === 1 ? '' : 'n'} en la papelera volvi${sum.reactivated.length === 1 ? 'ó' : 'eron'} a estar activo${sum.reactivated.length === 1 ? '' : 's'}.</strong> Otro equipo lo${sum.reactivated.length === 1 ? '' : 's'} envió sin saber que se había${sum.reactivated.length === 1 ? '' : 'n'} eliminado. No se perdió nada.</p><ul class="vc-unavail">${sum.reactivated.slice(0, 20).map(x => `<li>${esc(nameOf(x.store, x.rec))} · eliminado el ${fdt(x.deletedAt)}</li>`).join('')}</ul><div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-reactivated="trash">Devolver a la papelera</button><button class="vc-btn vc-btn--sm" type="button" data-reactivated="keep">Dejar activos</button></div></div>` : ''}
    ${sum.conflicts.map(c => `<div class="vc-note vc-note--err" style="display:block"><p><strong>Conflicto</strong> · ${esc({visits: 'Visita', findings: 'Hallazgo', followups: 'Seguimiento', photos: 'Foto'}[c.store])} ${esc(c.id.slice(-8))}: ${c.clash ? '<strong>un equipo lo eliminó y otro lo cambió</strong>. Decidí si queda eliminado o se recupera.' : 'otra versión en el servidor.'}</p>
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-resolve="${esc(c.key)}" data-choice="merge">Comparar y elegir</button><button class="vc-btn vc-btn--sm" type="button" data-resolve="${esc(c.key)}" data-choice="mine">Conservar la del teléfono</button><button class="vc-btn vc-btn--sm" type="button" data-resolve="${esc(c.key)}" data-choice="server">Usar la del servidor</button></div></div>`).join('')}`;
}
/** Resuelve un conflicto con el servidor. Con las dos versiones a la vista se elige campo por campo; con los botones rápidos
 *  queda una completa. En los tres casos lo que no queda pasa al historial del registro: ningún texto se pierde. */
async function resolveWithHistory(key, choice) {
  const o = await store.get('outbox', key), local = o && await store.get(o.store, o.id); if (!o || !local) return true;
  if (!o.remote) { await SY.resolveConflict(key, choice === 'merge' ? 'mine' : choice); return true; }
  const d = serverDiff(M.flat(o.store, local), M.flat(o.store, o.remote), M.EDITABLE[o.store]);
  if (!d.fields.length && !d.groups.length) { await SY.resolveConflict(key, 'server'); return true; }   // iguales salvo el historial: se toma la confirmada
  if (!R.isLive(local) && !R.isLive(o.remote)) { d.groups = d.groups.filter(g => g !== 'eliminado'); if (!d.fields.length && !d.groups.length) { await SY.resolveConflict(key, 'server'); return true; } }   // los dos lo eliminaron
  let picks;
  if (deletionClash(local, o.remote)) {
    // Un equipo lo eliminó y el otro lo cambió: se pregunta, con cualquiera de los tres botones. Nada reaparece ni desaparece solo.
    const mineLive = R.isLive(local), gone = mineLive ? o.remote : local, edited = mineLive ? 'mine' : 'theirs';
    const ans = await askBox(`<p>${mineLive ? 'Otro equipo eliminó este registro y en este teléfono se modificó.' : 'En este teléfono se eliminó este registro y otro equipo lo modificó.'}</p><p class="vc-muted vc-small">Eliminado: ${esc([fdt(gone.deletedAt || gone.updatedAt), gone.deletedBy, gone.deleteReason].filter(Boolean).join(' · '))}</p>`, [
      {id: 'keep', label: 'Mantenerlo eliminado', sub: 'Los cambios se guardan con él en la papelera', kind: 'primary'}, {id: 'recover', label: 'Recuperarlo con los cambios', sub: 'Vuelve a las listas y a los informes de todos los equipos'}, {id: 'compare', label: 'Ver las dos versiones', sub: 'Elegir dato por dato'}], {title: 'Eliminado en un equipo, modificado en otro'});
    if (!ans) return false;
    choice = 'merge';   // «Ver las dos versiones» las muestra siempre, aunque se haya entrado por un botón rápido
    if (ans !== 'compare') { picks = Object.fromEntries([...d.fields, ...d.groups].map(k => [k, edited])); picks.eliminado = ans === 'recover' ? edited : edited === 'mine' ? 'theirs' : 'mine'; await SY.resolveConflict(key, 'merge', picks); return true; }
  }
  if (choice === 'merge') { picks = await compareBox(o.store, {mine: local, theirs: o.remote, ...d, title: 'Comparar las dos versiones', intro: 'Este registro se cambió en dos equipos. Elegí qué queda en cada dato. Lo que no elijas se conserva en el historial.', mineLabel: 'En este teléfono', theirsLabel: 'En el servidor', cancel: 'Decidir después'}); if (!picks) return false; }
  else picks = Object.fromEntries([...d.fields, ...d.groups].map(k => [k, choice === 'server' ? 'theirs' : 'mine']));
  await SY.resolveConflict(key, 'merge', picks); return true;
}
/** Suscribe la tarjeta de sincronización a los eventos; se desuscribe sola cuando la vista deja de estar en pantalla. */
function liveSync(el) {
  let t = null, offs = [];
  const stop = () => { clearTimeout(t); offs.forEach(f => f()); offs = []; };
  const paint = async () => {
    const box = $('[data-sync-live]', el), chip = $('[data-sync-state]', el); if (!el.isConnected || !box) { stop(); return; }
    const sum = await SY.summary().catch(() => null); if (!sum || !el.isConnected) return;
    box.innerHTML = syncLiveHtml(sum);
    if (chip) { const h = syncHead(sum); chip.className = `vc-chip ${h[0]}`; chip.textContent = h[1]; chip.dataset.state = h[2]; }
    // 1.6.4: el aviso de retirada y el botón siguen el estado vigente (IndexedDB y configuración local, sin red). Solo se
    // reemplaza ese aviso, y solo si cambió: los formularios de la pantalla no se repintan. La retirada vuelve a comprobarse
    // completa al pulsar el botón y dentro de la transacción que borra.
    const notice = $('[data-removal-live]', el), btn = $('[data-sync-remove]', el);
    if (notice || btn) {
      const [removal, avail] = await Promise.all([SY.removalCheck(), SY.removalAvailability()]).catch(() => [null, null]);
      if (!removal || !avail || !el.isConnected) return;
      const html = removalNoticeHtml(removal, avail);
      if (notice && notice.dataset.html !== html) { notice.innerHTML = html; notice.dataset.html = html; }
      if (btn) { btn.hidden = !avail.ok; if (removal.ok) btn.removeAttribute('aria-disabled'); else btn.setAttribute('aria-disabled', 'true'); }
    }
    const line = $('[data-storage-line]', el), bc = $('[data-backup-counts]', el), pb = $('[data-backup-pending]', el);
    if (line || bc || pb) {
      const [visits, photos, storage] = await Promise.all([store.all('visits'), store.all('photos'), store.storageState()]).catch(() => [null, null, null]);
      if (!photos || !el.isConnected) return;
      await refreshBackupIndex();
      if (line) setHtml(line, storageLine(visits, photos, storage));
      setHtml(bc, backupCountsHtml(photos)); setHtml(pb, fmb(pendingOf(photos)));
    }
  };
  const later = () => { clearTimeout(t); t = setTimeout(paint, 200); };
  offs = [SY.onSync(later), store.onLocalChange(later), store.onExternalChange(later)];
  const on = () => later(); addEventListener('online', on); addEventListener('offline', on); offs.push(() => { removeEventListener('online', on); removeEventListener('offline', on); });
  return stop;
}
/* ---------- 1.6.6: borrador del formulario Configuración de Datos ----------
   Vive en la memoria de ESTA pestaña, separado del DOM: si Datos se vuelve a pintar (actualización ordinaria, llamada
   directa a viewData, navegación), los cambios sin guardar se reponen, con el foco y el cursor del nombre si los tenía.
   Solo «Nombre del técnico», la firma, categorías favoritas y ubicación automática: nunca servidor, usuario, contraseña ni
   tokens. Nunca se guarda como configuración: eso lo hace solo el botón Guardar. Se descarta al guardar, con el acceso
   local bloqueado, con la sesión cerrada y si cambia la identidad del equipo o la sesión (época). */
let cfgDraft = null, shownSession = null;
/** Sesión que muestra la pantalla Datos pintada por última vez (la usa app.js para distinguir un cambio real de sesión). */
export const datosShownSession = () => shownSession;
export const sessionKey = c => JSON.stringify([c?.endpoint ?? null, c?.user ?? null, c?.environment ?? null, c?.epoch ?? null, !!c?.sessionExpired, !!c?.sessionEnded]);
const draftScope = cfg => JSON.stringify([store.boundIdentity() ?? null, cfg?.sessionEnded ? 'cerrada' : cfg?.epoch ?? null]);
const readCfg = el => ({author: $('[data-author]', el).value, favorites: $$('[data-fav]', el).filter(i => i.checked).map(i => i.value), gpsAuto: $('[data-gpsauto]', el).checked, sign: $('[data-sign]', el).checked, role: $('[data-sign-role]', el).value, phone: $('[data-sign-phone]', el).value});
const sameCfg = (a, b) => a.author === b.author && a.gpsAuto === b.gpsAuto && ['sign', 'role', 'phone'].every(k => (a[k] || '') === (b[k] || '')) && a.favorites.join() === b.favorites.join();
/** Antes de reemplazar la pantalla: foco y cursor del nombre, tal como están en el DOM que se va a descartar. */
function keepCaret() {
  const prev = $('[data-author]');
  if (cfgDraft && prev && document.activeElement === prev) cfgDraft.caret = [prev.selectionStart, prev.selectionEnd];
}
function bindCfgDraft(el, saved, scope) {
  const input = $('[data-author]', el), dirty = $('[data-cfg-dirty]', el);
  if (cfgDraft && cfgDraft.scope !== scope) cfgDraft = null;   // otra identidad o sesión: el borrador no se traslada
  if (cfgDraft) {
    const v = cfgDraft.values;
    input.value = v.author; $$('[data-fav]', el).forEach(i => { i.checked = v.favorites.includes(i.value); }); $('[data-gpsauto]', el).checked = v.gpsAuto; $('[data-sign]', el).checked = !!v.sign; $('[data-sign-role]', el).value = v.role || ''; $('[data-sign-phone]', el).value = v.phone || '';
    if (cfgDraft.caret) { input.focus({preventScroll: true}); try { input.setSelectionRange(...cfgDraft.caret); } catch { /* sin selección */ } }
  }
  const mark = () => { if (dirty) dirty.hidden = !cfgDraft; };
  const capture = () => {
    const values = readCfg(el);
    cfgDraft = sameCfg(values, saved) ? null : {scope, values, caret: document.activeElement === input ? [input.selectionStart, input.selectionEnd] : cfgDraft?.caret ?? null};
    mark();
  };
  $('[data-cfg-form]', el).addEventListener('input', capture); $('[data-cfg-form]', el).addEventListener('change', capture);
  // Salir del campo por decisión del usuario (sigue en pantalla) olvida el foco; una reconstrucción no. Chromium emite
  // «blur» ANTES de quitar el nodo, por eso se comprueba después: si el campo ya no está en el documento, fue reemplazado.
  input.addEventListener('blur', () => setTimeout(() => { if (cfgDraft && input.isConnected && document.activeElement !== input) cfgDraft.caret = null; }, 0));
  mark();
  return {saved: () => { Object.assign(saved, readCfg(el)); cfgDraft = null; mark(); }};
}
export async function viewData() {
  const [photos, backups, storage, visits, authorName, favs, gpsAuto, syncCfg, signature] = await Promise.all([store.all('photos'), store.all('backups'), store.storageState(), store.all('visits'), store.getSetting('author', ''), store.getSetting('favorites', DEFAULT_FAVORITES), store.getSetting('gpsAuto', true), store.getSetting('sync', null), store.getSetting('signature', null)]), sign = signature || {};
  await refreshBackupIndex();
  const [sum, endpoint, lock, removal, avail, documents, deviceId, owner] = await Promise.all([SY.summary(), SY.lastEndpoint(), SY.lockState(), SY.removalCheck(), SY.removalAvailability(), store.all('documents'), store.getSetting('deviceId', null), store.getSetting('deviceOwner', null)]);
  const key = ownerKey(owner), visibleDocs = lock.locked ? [] : documents.filter(d => !d.removedAt && docContentVisible(d, key));
  const fingerprints = new Map(await Promise.all(visibleDocs.map(async d => [d.id, await declaredFingerprint(d)])));
  const docCtx = {deviceId, coverage: coverageIndex(backups, key), fingerprints}, dsum = D.docsSummary(visibleDocs, docCtx);
  const quarantine = lock.locked ? [] : await D.quarantineDocuments(), isolated = lock.locked ? 0 : documents.filter(d => !docContentVisible(d, key) && !quarantine.some(q => q.id === d.id)).length;
  const ROLE = {admin: 'Administración', supervisor: 'Supervisión', tecnico: 'Técnico'}, SCOPE = {productor: 'Productor', finca: 'Finca', zona: 'Zona'};
  const loginForm = (open, note) => `<details class="vc-details" ${open ? 'open' : ''}><summary>${icon('settings')}${sum.configured ? 'Volver a iniciar sesión' : 'Conectar con un servidor autorizado'}${icon('chevron')}</summary><div class="vc-details__body">
          ${note || ''}
          <label class="vc-field"><span>Servidor (HTTPS)</span><input data-sync-endpoint inputmode="url" placeholder="https://…" value="${esc(sum.endpoint || endpoint || '')}"></label>
          <div class="vc-grid2"><label class="vc-field"><span>Usuario (correo)</span><input data-sync-user autocomplete="username" inputmode="email"></label><label class="vc-field"><span>Contraseña</span><input type="password" data-sync-pass autocomplete="current-password"></label></div>
          <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--primary" type="button" data-sync-login>Iniciar sesión</button></div>
          <p class="vc-muted vc-small">Cada técnico entra con su propio usuario. La contraseña no se guarda; solo los tokens de la sesión, en este dispositivo. Los permisos (productor, finca o zona) los aplica el servidor.</p></div></details>`;
  const head = lock.locked ? ['vc-chip--warn', 'Acceso local bloqueado'] : syncHead(sum);
  shownSession = sessionKey(syncCfg);
  if (lock.locked) { cfgDraft = null; return viewLocked({lock, head, loginForm, backups}); }   // bloqueo: el borrador se descarta
  keepCaret(); const inTrash = await trashCount();
  const el = mount(`<section class="vc-card vc-form" data-sync-card><div class="vc-card__head"><h2>${icon('sync')}Sincronización</h2><span class="vc-chip ${head[0]}" data-sync-state data-state="${esc(head[2] || '')}">${head[1]}</span></div>
      ${sum.configured ? `<p>Sesión de <strong>${esc(sum.user?.name || '')}</strong>${sum.user?.role ? ` · ${esc(ROLE[sum.user.role] || sum.user.role)}` : ''} en ${esc(sum.endpoint)}${sum.environment ? ` · entorno <strong data-sync-env>${esc(SY.ENV_LABEL[sum.environment] || sum.environment)}</strong>` : ''}.</p>
        ${sum.environment && sum.environment !== 'produccion' ? `<p class="vc-note vc-note--warn">${icon('info')}<span>Entorno de <strong>${esc(SY.ENV_LABEL[sum.environment] || sum.environment)}</strong>: los registros enviados quedan marcados como de prueba y el servidor no los mezcla con los operativos.</span></p>` : ''}
        ${sum.user?.assignments?.length ? `<p class="vc-muted vc-small">Asignaciones: ${sum.user.assignments.map(a => `${esc(SCOPE[a.scope] || a.scope)} ${esc(a.value)}`).join(' · ')}</p>` : ''}
        ${sum.sessionExpired ? `<p class="vc-note vc-note--warn">${icon('alert')}<span>La sesión venció. Los registros siguen guardados en el teléfono y se enviarán al volver a iniciar sesión con el mismo usuario.</span></p>${loginForm(true)}` : ''}
        <div data-sync-live aria-live="polite">${syncLiveHtml(sum)}</div>
        <div class="vc-row-actions vc-row-actions--start">${sum.sessionExpired || sum.sessionEnded ? '' : `<button class="vc-btn vc-btn--primary" type="button" data-sync-now>${icon('sync')}Sincronizar ahora</button>`}${sum.sessionEnded ? '' : `<button class="vc-btn" type="button" data-sync-end>Cerrar sesión</button>`}<button class="vc-btn" type="button" data-sync-remove ${removal.ok ? '' : 'aria-disabled="true"'} ${avail.ok ? '' : 'hidden'}>Retirar datos del equipo</button></div>
        <div data-removal-live>${removalNoticeHtml(removal, avail)}</div>
        <p class="vc-muted vc-small" data-session-help><strong>Cerrar sesión</strong> revoca el acceso y siempre se puede, aunque haya pendientes: los datos quedan en este equipo, bloqueados para cualquier otro usuario hasta que vuelvas a entrar. <strong>Retirar datos del equipo</strong> exige sesión activa, conexión, volver a verificar tu identidad y elegir en ese paso los respaldos ZIP: borra solo si cada registro, foto y documento puede recuperarse tal como está ahora. Los documentos en cuarentena y los archivos de la carpeta local nunca se borran.</p>`
      : `<p class="vc-note">${icon('info')}<span><strong>Guardado localmente.</strong> Los registros y fotos están en este teléfono (respaldo ZIP disponible abajo). La sincronización entre dispositivos requiere el servidor de Visitas autorizado por CASUR; hasta conectarse, no se envía nada a ningún servidor.</span></p>
        ${SY.isPreview() ? `<p class="vc-note vc-note--warn" data-preview-note>${icon('alert')}<span><strong>Vista previa.</strong> El acceso al servidor está desactivado aquí: no escribás tu contraseña. Todo lo que registrés queda solo en este navegador.</span></p>` : loginForm(false)}`}</section>
    <section class="vc-card" data-theme-card><div class="vc-card__head"><h2>${icon('settings')}Pantalla</h2></div>${themeHtml()}<p class="vc-muted vc-small">Claro es el más legible al sol. Vale solo para este equipo; los informes y las etiquetas no cambian.</p></section>
    <section class="vc-card vc-form" data-cfg-form><div class="vc-card__head"><h2>${icon('settings')}Configuración</h2><span class="vc-chip vc-chip--warn" data-cfg-dirty hidden>Cambios sin guardar</span></div>
      <label class="vc-field"><span>Nombre del técnico</span><input data-author value="${esc(authorName)}" autocomplete="name"></label>
      <label class="vc-opt" style="align-self:start"><input type="checkbox" data-gpsauto ${gpsAuto ? 'checked' : ''}><span>Ubicación automática al abrir</span></label>
      <details class="vc-details" data-sign-box ${sign.on ? 'open' : ''}><summary>${icon('edit')}Firma en fichas y mensajes al productor${icon('chevron')}</summary><div class="vc-details__body vc-form">
        <label class="vc-opt" style="align-self:start"><input type="checkbox" data-sign ${sign.on ? 'checked' : ''}><span>Firmar con mi nombre</span></label>
        <div class="vc-grid2"><label class="vc-field"><span>Cargo (opcional)</span><input data-sign-role value="${esc(sign.role || '')}" autocomplete="organization-title"></label><label class="vc-field"><span>Teléfono (opcional)</span><input type="tel" data-sign-phone value="${esc(sign.phone || '')}" autocomplete="off"></label></div><p class="vc-muted vc-small">Si agregás un teléfono, el productor lo verá.</p></div></details>
      <div><p class="vc-label" style="margin-bottom:6px">Categorías favoritas (registro rápido)</p><div class="vc-opts">${CATEGORIES.map(c => `<label class="vc-opt"><input type="checkbox" value="${c.id}" data-fav ${favs.includes(c.id) ? 'checked' : ''}><span>${esc(c.label)}</span></label>`).join('')}</div></div>
      <div class="vc-row-actions"><button class="vc-btn vc-btn--soft" type="button" data-save-cfg>Guardar</button></div></section>
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('archive')}Almacenamiento</h2></div>
      <p data-storage-line>${storageLine(visits, photos, storage)}</p>
      ${storage.ratio !== null && storage.ratio > 0.8 ? `<p class="vc-note vc-note--warn">${icon('alert')}<span>Espacio casi lleno: exportá un respaldo y confirmalo.</span></p>` : ''}
      <p class="vc-muted">${storage.persisted ? 'Almacenamiento persistente concedido: el navegador no borrará estos datos por falta de espacio.' : 'Sin almacenamiento persistente: exportá respaldos con frecuencia.'}</p>
      ${storage.persisted ? '' : `<div class="vc-row-actions vc-row-actions--start"><button class="vc-btn" type="button" data-persist>Solicitar almacenamiento persistente</button></div>`}
      <div class="vc-row-actions vc-row-actions--start"><a class="vc-btn" href="#/almacenamiento" data-storage-open>${icon('archive')}Ver consumo y archivos pesados</a></div>
      <dl class="vc-agro" style="margin-top:10px" data-backup-counts>${backupCountsHtml(photos)}</dl>
      <p class="vc-muted vc-small" style="margin-top:8px">Las fotos nunca se borran automáticamente, aunque tengan respaldo confirmado. ${sum.configured ? f4Active() ? 'Con la sesión activa, de cada foto nueva se sube solo lo que elijas (miniatura, copia u original); las anteriores se envían como siempre. Los originales solo se retiran del teléfono al cerrar sesión, ya confirmados.' : 'Con la sesión activa, los originales se envían al almacenamiento privado del servidor de Visitas; solo se retiran del teléfono al cerrar sesión, ya confirmados.' : 'Sin sesión no se envían a ningún servidor.'}</p></section>
    <section class="vc-card" data-docs-data><div class="vc-card__head"><h2>${icon('folder')}Documentos en este equipo</h2><span class="vc-muted vc-small">${visibleDocs.length}</span></div>
      <dl class="vc-agro"><div><dt>Copia verificada</dt><dd data-docn="local">${dsum.local}</dd></div><div><dt>Sin verificar</dt><dd data-docn="unverified">${dsum.unverified}</dd></div><div><dt>No encontrados o dañados</dt><dd data-docn="missing">${dsum.missing}</dd></div>
        <div><dt>Solo ficha o miniatura</dt><dd data-docn="ficha">${dsum.fichaOnly}</dd></div><div><dt>Respaldo comprobado</dt><dd data-docn="zip">${dsum.inBackup}</dd></div><div><dt>En cuarentena</dt><dd data-docn="review">${quarantine.length}</dd></div></dl>
      <p class="vc-muted vc-small">${esc(D.DOC_SYNC_LABELS['no-habilitada'])}: los documentos solo existen en este equipo, en la carpeta local y en los respaldos ZIP que comprobaste.</p>
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn" type="button" data-docs-verify>${icon('check')}Comprobar copias</button>${D.folderSupported() ? `<button class="vc-btn" type="button" data-docs-relink>${icon('folder')}Revincular desde la carpeta</button>` : ''}</div>
      ${quarantine.length || isolated ? `<p class="vc-label" style="margin-top:10px" data-quarantine>Documentos en cuarentena</p><p class="vc-muted vc-small">Documentos anteriores a 1.6, creados sin sesión o restaurados de respaldos sin dueño. No se muestran, no se envían y no se retiran. Se recuperan solo con evidencia: el registro al que pertenecen está confirmado por el servidor para tu usuario.</p>
        ${quarantine.filter(q => q.recoverable).length > 1 && sum.configured && !sum.sessionEnded ? `<div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--primary vc-btn--sm" type="button" data-doc-recover-all>Recuperar todos (${quarantine.filter(q => q.recoverable).length})</button></div>` : ''}
        <div class="vc-list" data-review-list>${quarantine.map(q => `<div class="vc-item" data-review="${esc(q.id)}"><span class="vc-item__ic">${icon('folder')}</span><span class="vc-item__body"><span class="vc-item__title">${esc(D.docType(q.docType).label)} · ${fdt(q.createdAt)}</span><span class="vc-item__sub">${q.recoverable ? 'Procedencia verificable' : esc(q.reason || '')}</span></span>${q.recoverable && sum.configured && !sum.sessionEnded ? `<button class="vc-btn vc-btn--sm" type="button" data-doc-recover="${esc(q.id)}">Recuperar</button>` : ''}</div>`).join('')}</div>
        ${isolated ? `<p class="vc-muted vc-small" data-isolated>${isolated} documento${isolated === 1 ? '' : 's'} de otra identidad aislado${isolated === 1 ? '' : 's'} en este equipo (no se muestran).</p>` : ''}` : ''}
      <div data-docs-report role="status"></div></section>
    <section class="vc-card" data-trash-card><div class="vc-card__head"><h2>${icon('trash')}Papelera</h2><span class="vc-muted vc-small" data-trash-n>${inTrash}</span></div>
      <p>Visitas, hallazgos, recomendaciones, solicitudes, compromisos, atenciones, fotos y documentos eliminados. Se pueden recuperar en cualquier momento.</p>
      <p class="vc-muted vc-small">No libera espacio: las fotografías originales y sus copias en la nube se conservan. Liberar almacenamiento en la nube es otra función, que todavía no existe.</p>
      <div class="vc-row-actions vc-row-actions--start"><a class="vc-btn" href="#/papelera">${icon('trash')}Abrir la papelera</a></div></section>
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('download')}Respaldo</h2></div>
      <p>Pendiente: <span data-backup-pending>${fmb(pendingOf(photos))}</span> · partes de hasta ${fmb(partLimitBytes())} según la memoria de este teléfono. Incluye fotos, fichas y copias de documentos.</p>
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--primary" type="button" data-backup="pending">${icon('download')}Exportar pendientes</button><button class="vc-btn" type="button" data-backup="all">Exportar todo</button></div>
      <p class="vc-muted vc-small" style="margin-top:6px">Guardá los archivos en la computadora o en OneDrive empresarial y después <strong>comprobalos</strong>: elegí de nuevo los archivos guardados para verificar cada ficha y copia (SHA-256). Un respaldo generado no protege nada hasta comprobarlo.</p>
      ${riskNote(photos.filter(p => !p.deletedAt && atRisk(p)), {action: true})}
      ${backupList(backups)}
      <div class="vc-row-actions vc-row-actions--start" style="margin-top:8px"><label class="vc-btn vc-btn--sm">${icon('check')}Comprobar un respaldo guardado<input type="file" accept=".zip,application/zip" multiple data-verify hidden></label></div><div data-verify-report role="status"></div></section>
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('sync')}Restaurar</h2></div><p class="vc-muted">Elegí una o varias partes, de uno o varios respaldos, en cualquier orden. Cada parte se valida antes de escribir nada (dueño, integridad de los datos, SHA-256 y tipo de cada archivo); no se duplica nada, se conserva lo más reciente y nunca se pisa un archivo local distinto.</p>
      <div class="vc-row-actions vc-row-actions--start"><label class="vc-btn">${icon('folder')}Elegir archivos<input type="file" accept=".zip,application/zip" multiple data-restore hidden></label></div><div data-report role="status"></div></section>`);
  liveSync(el);
  const draft = bindCfgDraft(el, {author: authorName, favorites: [...favs], gpsAuto, sign: !!sign.on, role: sign.role || '', phone: sign.phone || ''}, draftScope(syncCfg));
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-sync-login]')) {
      const b = e.target.closest('[data-sync-login]'); b.disabled = true;
      try {
        const {user, adopted, review} = await SY.login($('[data-sync-endpoint]', el).value.trim(), $('[data-sync-user]', el).value.trim(), $('[data-sync-pass]', el).value);
        toast(`Sesión iniciada: ${user.name}${adopted ? ` · ${adopted} registro${adopted === 1 ? '' : 's'} del teléfono se enviarán a su nombre` : ''}${review ? ` · ${review} documento${review === 1 ? '' : 's'} en cuarentena` : ''}`); await SY.syncNow(); await viewData();
      } catch (err) { toast(err.message, {kind: 'error'}); b.disabled = false; }
      return;
    }
    const ra = e.target.closest('[data-retry-all]');
    if (ra) { await once('fotos', async () => { const r = await SY.retryDownloads(), s = await SY.summary(), left = Object.values(s.unavailable).reduce((a, n) => a + n, 0); toast(r.status === 'offline' ? 'Sin conexión: probá de nuevo cuando haya señal' : left ? `Quedan ${left} sin archivo en la nube o sin permiso` : 'Fotografías descargadas'); }, ra); return; }
    if (e.target.closest('[data-sync-now]')) { const r = await SY.syncNow(); toast(r.status === 'done' ? `Sincronizado: ${r.report.pushed} enviados · ${r.report.pulled} recibidos${r.report.downloaded ? ` · ${r.report.downloaded} originales` : ''}${r.report.conflicts ? ` · ${r.report.conflicts} conflictos` : ''}` : r.error || 'Sin conexión: se reintentará', {kind: r.status === 'error' || r.status === 'auth' ? 'error' : 'info'}); await viewData(); return; }
    if (await sessionActions(e, el)) return;
    const rs = e.target.closest('[data-resolve]'); if (rs) { try { if (!await resolveWithHistory(rs.dataset.resolve, rs.dataset.choice)) return; } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); return; } await SY.syncNow(); await viewData(); return; }
    const ra1 = e.target.closest('[data-reactivated]');
    if (ra1) { await once('reactivados', async () => {
      const list = await SY.reactivated(); if (!list.length) return;
      if (ra1.dataset.reactivated === 'keep') { await SY.dismissReactivated(list.map(x => x.key)); toast('Quedan activos'); return; }
      let n = 0, why = ''; for (const x of list) try { await M.removeRecords([{store: x.store, id: x.id}], {reason: x.reason || 'Ya estaba eliminado'}); await SY.dismissReactivated([x.key]); n++; } catch (err) { why = err.message; }
      toast(`${n} de ${list.length} en la papelera${why ? '. ' + why : ''}`, {kind: why ? 'error' : 'info', ms: 6000}); void SY.syncNow();
    }, ra1); await viewData(); return; }
    if (e.target.closest('[data-docs-verify]')) { const r = await D.verifyDocuments(); toast(r.corrupt.length ? `${r.corrupt.length} copia${r.corrupt.length === 1 ? '' : 's'} dañada${r.corrupt.length === 1 ? '' : 's'}; ${r.ok} verificada${r.ok === 1 ? '' : 's'}` : `${r.ok} copia${r.ok === 1 ? '' : 's'} verificada${r.ok === 1 ? '' : 's'}`, {kind: r.corrupt.length ? 'error' : 'info'}); await viewData(); return; }
    if (e.target.closest('[data-docs-relink]')) {
      try { const r = await D.relinkFromFolder(); await viewData(); $('[data-docs-report]')?.insertAdjacentHTML('beforeend', `<p class="vc-note" style="margin-top:8px">${icon('folder')}<span>Carpeta revisada: ${r.scanned} archivo${r.scanned === 1 ? '' : 's'} · ${r.matched.length} original${r.matched.length === 1 ? '' : 'es'} comprobado${r.matched.length === 1 ? '' : 's'} por SHA-256${r.unmatched.length ? ` · ${r.unmatched.length} sin documento asociado (no se adoptan: ${esc(r.unmatched.slice(0, 5).map(u => u.name).join(', '))}${r.unmatched.length > 5 ? '…' : ''})` : ''}.</span></p>`); }
      catch (err) { if (err.name !== 'AbortError') toast(err.message, {kind: 'error'}); }
      return;
    }
    if (e.target.closest('[data-doc-recover-all]')) { e.target.closest('[data-doc-recover-all]').disabled = true;
      try { const r = await D.recoverAll(); toast(`${r.recovered} documento${r.recovered === 1 ? '' : 's'} recuperado${r.recovered === 1 ? '' : 's'}${r.kept.length ? ` · ${r.kept.length} se conserva${r.kept.length === 1 ? '' : 'n'} en cuarentena (sin evidencia; no se borra${r.kept.length === 1 ? '' : 'n'})` : ''}`); await viewData(); }
      catch (err) { toast(err.message, {kind: 'error'}); await viewData(); }
      return; }
    const rec = e.target.closest('[data-doc-recover]'); if (rec) { try { await D.recoverDocument(rec.dataset.docRecover); toast('Documento recuperado (queda registrada la evidencia)'); await viewData(); } catch (err) { toast(err.message, {kind: 'error'}); } return; }
    const xr = e.target.closest('[data-export-risk]'); if (xr) { await once('exportar', async () => { try { if (await exportOriginals((await store.all('photos')).filter(p => !p.deletedAt && atRisk(p)).map(p => p.id))) await viewData(); } catch (err) { toast('No se pudo exportar: ' + err.message, {kind: 'error'}); } }, xr); return; }
    const t = e.target.closest('[data-save-cfg],[data-persist],[data-backup]'); if (!t) return;
    if (t.matches('[data-save-cfg]')) {
      const name = $('[data-author]', el).value, auto = $('[data-gpsauto]', el).checked, favs = $$('[data-fav]:checked', el).map(i => i.value).slice(0, 8), c = readCfg(el);   // se lee todo antes de guardar
      await M.setAuthor(name, {gpsAuto: auto, favorites: favs, signature: {on: c.sign, role: c.role.trim(), phone: c.phone.trim()}}); draft.saved(); auto ? startGps() : stopGps(); toast('Configuración guardada');
    }
    if (t.matches('[data-persist]')) { const ok = await store.requestPersistence(); toast(ok ? 'Almacenamiento persistente concedido' : 'El navegador no lo concedió; seguí exportando respaldos'); await viewData(); }
    if (t.matches('[data-backup]')) {
      t.disabled = true;
      try { const b = await buildBackup({scope: t.dataset.backup}); for (const p of b.parts) download(p.blob, p.name); await markExported(b); toast(`Respaldo generado en ${b.parts.length} archivo${b.parts.length > 1 ? 's' : ''}. Guardalo fuera del teléfono y comprobalo eligiéndolo de nuevo.`); await viewData(); }
      catch (err) { toast('No se pudo preparar el respaldo: ' + err.message, {kind: 'error'}); t.disabled = false; }
    }
  });
  el.addEventListener('change', async e => {
    if (e.target.matches('[data-verify]') && e.target.files.length) { await runVerify([...e.target.files], el); e.target.value = ''; return; }
    if (!e.target.matches('[data-restore]') || !e.target.files.length) return;
    let r; try { r = await restoreBackup([...e.target.files]); } catch (err) { toast(err.message, {kind: 'error'}); e.target.value = ''; return; }
    e.target.value = '';
    const dr = r.documents;
    $('[data-report]', el).innerHTML = `<div class="vc-note" style="margin-top:10px;display:block" data-restore-report><p><strong>Restauración terminada</strong> · ${r.parts} parte${r.parts === 1 ? '' : 's'} aceptada${r.parts === 1 ? '' : 's'}${r.rejected.length ? ` · <strong>${r.rejected.length} rechazada${r.rejected.length === 1 ? '' : 's'} (no se escribió nada de ella${r.rejected.length === 1 ? '' : 's'})</strong>` : ''}</p>
      <p>Visitas: ${r.visits.added} nuevas · ${r.visits.updated} actualizadas · ${r.visits.keptLocal} se conservaron las del teléfono.</p>
      <p>Hallazgos: ${r.findings.added} nuevos · ${r.findings.updated} actualizados. Seguimientos: ${r.followups.added} nuevos · ${r.followups.updated} actualizados.</p>
      <p>Fotos: ${r.photos.restored} restauradas · ${r.photos.alreadyPresent} ya estaban${r.photos.corrupt.length ? ` · <strong>${r.photos.corrupt.length} dañadas (no se guardaron)</strong>` : ''}${r.photos.conflicts.length ? ` · <strong>${r.photos.conflicts.length} con contenido distinto al del teléfono (se conservó la del teléfono)</strong>` : ''}${r.photos.missing.length ? ` · ${r.photos.missing.length} faltantes` : ''}${r.photos.stillUnavailable ? ` · ${r.photos.stillUnavailable} siguen sin original` : ''}.</p>
      <p data-restore-docs>Documentos: ${dr.added} nuevos · ${dr.repaired} copias reparadas · ${dr.updated} fichas actualizadas${dr.review ? ` · ${dr.review} en cuarentena (sin dueño verificable)` : ''}${dr.conflicts.length ? ` · <strong>${dr.conflicts.length} con copia distinta (se conservó la local)</strong>` : ''}${dr.damaged.length ? ` · <strong>${dr.damaged.length} archivos dañados o de tipo distinto (no se guardaron)</strong>` : ''}${dr.fichaOnly.length ? ` · <strong>${dr.fichaOnly.length} solo con ficha (falta su copia: elegí la parte que la contiene)</strong>` : ''}.</p>
      ${r.rejected.map(x => `<p data-rejected><strong>${esc(x.file)}</strong>: rechazado — ${esc(x.reason)}.</p>`).join('')}
      ${r.incomplete.map(i => `<p><strong>Respaldo del ${fdt(i.createdAt)} incompleto:</strong> falta${i.missing.length > 1 ? 'n' : ''} la${i.missing.length > 1 ? 's' : ''} parte${i.missing.length > 1 ? 's' : ''} ${i.missing.join(', ')} de ${i.total}.</p>`).join('')}
      ${r.incompleteItems.length ? `<details class="vc-details"><summary>${icon('info')}Elementos incompletos (${r.incompleteItems.length})${icon('chevron')}</summary><div class="vc-details__body vc-small">${r.incompleteItems.map(i => `${esc(i.kind)} ${esc(i.id.slice(-8))}: ${esc(i.reason)} (${esc(i.file)})`).join('<br>')}</div></details>` : ''}</div>`;
  });
}

const removalText = v => SY.removalText(v);
/** Lista de respaldos: generado ≠ comprobado. La comprobación es evidencia HISTÓRICA (referencia de 30 días); para
 *  retirar datos hay que volver a elegir y comprobar los ZIP dentro de ese flujo. */
function backupList(backups) {
  const days = at => Math.floor((Date.now() - Date.parse(at)) / 86400000);
  return `<div class="vc-list" style="margin-top:8px" data-backup-list>${backups.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(b => {
    const docs = new Set(b.parts.flatMap(p => (p.docs || []).map(d => d.id))).size, v = b.verified;
    const state = !v ? `<span class="vc-chip" data-backup-state="generado">Generado, sin comprobar</span>`
      : !v.snapshotId ? `<span class="vc-chip" data-backup-state="anterior">Comprobación anterior a 1.6.1 (no vale como evidencia)</span>`
      : v.missingParts?.length ? `<span class="vc-chip vc-chip--warn" data-backup-state="parcial">Comprobado en parte (faltan ${v.missingParts.join(', ')})</span>`
      : `<span class="vc-chip ${days(v.at) > BACKUP_EVIDENCE_REFERENCE_DAYS ? 'vc-chip--warn' : 'vc-chip--ok'}" data-backup-state="comprobado">Comprobado ${fdt(v.at)}${days(v.at) > BACKUP_EVIDENCE_REFERENCE_DAYS ? ` (hace ${days(v.at)} días)` : ''}</span>`;
    const nParts = b.parts.length || v?.totalParts || v?.parts?.length || 0;
    return `<div class="vc-item" data-backup-item="${esc(b.id)}"><span class="vc-item__ic">${icon('archive')}</span><span class="vc-item__body"><span class="vc-item__title">${fdt(b.createdAt)}${b.external ? ' · comprobado desde archivo' : ''}</span><span class="vc-item__sub">${nParts} parte${nParts === 1 ? '' : 's'} · ${b.parts.reduce((s, p) => s + p.photoIds.length, 0)} fotos · ${docs} documentos${b.parts.length ? ' · ' + fmb(b.parts.reduce((s, p) => s + p.bytes, 0)) : ''}${v ? ` · comprobados: ${v.docs.length} documentos, ${v.photos.length} fotos` : ''}</span><span style="margin-top:4px">${state}</span></span></div>`; }).join('')}</div>`;
}
async function runVerify(files, el) {
  let r; try { r = await verifyBackupFiles(files); } catch (err) { toast(err.message, {kind: 'error'}); return; }
  await viewData();
  const box = $('[data-verify-report]'); if (!box) return;
  box.innerHTML = `<div class="vc-note" style="margin-top:8px;display:block" data-verify-result>${r.verified.map(v => `<p><strong>Respaldo del ${fdt(v.createdAt)}</strong>: ${v.documents} fichas · ${v.copies} copias y ${v.thumbs} miniaturas verificadas · ${v.photos} fotos verificadas${v.missingParts.length ? ` · <strong>faltan las partes ${v.missingParts.join(', ')}</strong>` : ''}.</p>`).join('')}
    ${(r.legacy || []).map(x => `<p data-verify-legacy><strong>${esc(x.file)}</strong>: ${esc(x.reason)}.</p>`).join('')}
    ${r.rejected.map(x => `<p><strong>${esc(x.file)}</strong>: rechazado — ${esc(x.reason)}.</p>`).join('')}${r.damaged.length ? `<p><strong>${r.damaged.length} archivo${r.damaged.length === 1 ? '' : 's'} dañado${r.damaged.length === 1 ? '' : 's'} o de tipo distinto</strong>: no cuentan como respaldados.</p>` : ''}
    <p class="vc-muted vc-small">Comprobar no retira nada. Para retirar datos del equipo se vuelven a elegir los respaldos dentro de ese paso.</p></div>`;
}
/** Flujo de retirada (F0-R1): reautenticación + ZIP elegidos en el flujo → autorización de 5 minutos → consentimiento
 *  expreso → retirada. Nunca se inicia desde «Comprobar». */
const pl = (n, one, many) => `${n} ${n === 1 ? one : many}`;
async function removalFlow(el) {
  const avail = await SY.removalAvailability();
  if (!avail.ok) { toast(avail.reason, {kind: 'error'}); return; }
  const s = sheet(`<div data-removal-flow><p>Retirar los datos borra de este equipo los registros, fotos y documentos de este usuario. Solo procede si cada elemento puede recuperarse <strong>tal como está ahora</strong>: confirmado por el servidor o en los respaldos ZIP que elijas aquí.</p>
    <label class="vc-field"><span>Respaldos ZIP (todas las partes que contienen tus documentos)</span><input type="file" accept=".zip,application/zip" multiple data-removal-files></label>
    <div class="vc-grid2"><label class="vc-field"><span>Usuario (correo)</span><input data-removal-user autocomplete="username" inputmode="email"></label><label class="vc-field"><span>Contraseña</span><input type="password" data-removal-pass autocomplete="current-password"></label></div>
    <p class="vc-muted vc-small">Se vuelve a verificar tu identidad. Los archivos de la carpeta local nunca se borran.</p>
    <div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-removal-prepare>Preparar retirada</button></div><div data-removal-result role="status"></div></div>`, {title: 'Retirar datos del equipo', onClose: () => { void SY.clearRemoval(); }});
  s.body.addEventListener('click', async ev => {
    const prep = ev.target.closest('[data-removal-prepare]');
    if (prep) {
      prep.disabled = true; const out = $('[data-removal-result]', s.body);
      try {
        await D.ensureFolderAccess().catch(() => null);   // permiso de lectura de la carpeta (con el gesto del usuario)
        out.innerHTML = `<p class="vc-muted vc-small">Comprobando…</p>`;
        const r = await SY.prepareRemoval({files: [...$('[data-removal-files]', s.body).files], username: $('[data-removal-user]', s.body).value.trim(), password: $('[data-removal-pass]', s.body).value});
        $('[data-removal-pass]', s.body).value = '';
        if (!r.ok) {
          out.innerHTML = `<div class="vc-note vc-note--warn" style="display:block" data-removal-blocked><p>${esc(r.message)}</p>${r.verdict.blockers.slice(0, 8).map(b => `<p class="vc-small">${esc(b.store)} ${esc(String(b.id).slice(-8))}: ${esc(b.reason)}</p>`).join('')}${r.completion?.requeued ? `<p class="vc-small">${r.completion.requeued} original${r.completion.requeued === 1 ? '' : 'es'} vuelve${r.completion.requeued === 1 ? '' : 'n'} a enviarse: sincronizá y prepará de nuevo.</p>` : ''}</div>`;
          prep.disabled = false; return;
        }
        const m = r.summary;
        out.innerHTML = `<div class="vc-note" style="display:block" data-removal-ready><p><strong>Todo puede recuperarse.</strong> Se retirarán ${pl(m.visits, 'visita', 'visitas')}, ${pl(m.findings, 'hallazgo', 'hallazgos')}, ${pl(m.followups, 'seguimiento', 'seguimientos')}, ${pl(m.photos, 'foto', 'fotos')} y ${pl(m.documents, 'documento', 'documentos')}.${m.preserved ? ` Se conservan ${m.preserved} documento${m.preserved === 1 ? '' : 's'} en cuarentena o de otra identidad.` : ''}</p>
          <p class="vc-small">Autorización válida hasta ${fdt(r.expiresAt)} (5 minutos, un solo uso). Cualquier cambio en los datos la anula.</p>
          <label class="vc-opt"><input type="checkbox" data-removal-consent><span>Entiendo que estos datos se borran de este equipo y que se recuperan desde el servidor y los respaldos elegidos.</span></label>
          <div class="vc-row-actions"><button class="vc-btn vc-btn--danger" type="button" data-removal-go="${esc(r.authId)}">Retirar ahora</button></div></div>`;
      } catch (err) { out.innerHTML = `<p class="vc-note vc-note--err" data-removal-error>${icon('alert')}<span>${esc(err.message)}</span></p>`; prep.disabled = false; }
      return;
    }
    const go = ev.target.closest('[data-removal-go]');
    if (go) {
      go.disabled = true;
      try { await SY.removeLocalData({authId: go.dataset.removalGo, consent: !!$('[data-removal-consent]', s.body)?.checked}); s.host.remove(); document.body.classList.remove('vc-locked'); toast('Datos retirados de este equipo'); await viewData(); }
      catch (err) { toast(err.message, {kind: 'error'}); go.disabled = err.code === 'CONSENT' ? false : true; if (err.code !== 'CONSENT') $('[data-removal-result]', s.body).insertAdjacentHTML('beforeend', `<p class="vc-small" data-removal-error>${esc(err.message)} Prepará la retirada de nuevo.</p>`); }
    }
  });
}
/** Cerrar sesión (siempre, también sin conexión) y retirar datos (flujo con autorización). Devuelve true si atendió el clic. */
async function sessionActions(e, el) {
  if (e.target.closest('[data-sync-end]')) {
    if (!(await confirmBox('Cerrar sesión revoca el acceso de este usuario. Los datos quedan en este equipo, bloqueados para cualquier otro usuario hasta que vuelvas a entrar. Nada se borra. ¿Continuar?', {ok: 'Cerrar sesión', cancel: 'Cancelar'}))) return true;
    const r = await SY.endSession(); toast(r.locked ? 'Sesión cerrada. Los datos quedan en este equipo con acceso local bloqueado.' : 'Sesión cerrada'); await viewData(); return true;
  }
  if (e.target.closest('[data-sync-remove]')) {
    const pre = await SY.removalCheck();
    if (!pre.ok) { toast(removalText(pre), {kind: 'error', actions: [{label: 'Exportar respaldo', run: () => $('[data-backup="pending"]', el)?.click()}]}); return true; }
    await removalFlow(el); return true;
  }
  return false;
}
/** Acceso local bloqueado: sin registros, fotos ni documentos a la vista. Solo volver a entrar (mismo usuario) o
 *  comprobar un respaldo. Retirar datos exige antes una sesión activa del dueño (no se ofrece aquí). */
function viewLocked({lock, head, loginForm, backups}) {
  // El aviso de otra ventana y el regreso a esta pueden pintarla dos veces seguidas: lo que ya se escribió para entrar sigue ahí.
  const LOGIN = ['[data-sync-endpoint]', '[data-sync-user]', '[data-sync-pass]'], was = $('#view section[data-locked]'), typed = was ? LOGIN.map(q => $(q, was)?.value) : [], at = was ? LOGIN.findIndex(q => $(q, was) === document.activeElement) : -1;
  const el = mount(`<section class="vc-card vc-form" data-sync-card data-locked><div class="vc-card__head"><h2>${icon('alert')}Acceso local bloqueado</h2><span class="vc-chip ${head[0]}" data-sync-state>${head[1]}</span></div>
      <p>Este equipo conserva datos de <strong>${esc(lock.name || 'otro usuario')}</strong>${lock.environment ? ` (${esc(SY.ENV_LABEL[lock.environment] || lock.environment)})` : ''}. Para verlos, esa persona debe volver a iniciar sesión. Otro usuario no puede entrar hasta que se retiren.</p>
      ${loginForm(true, '')}
      <p class="vc-muted vc-small" data-locked-removal>Para retirar los datos de este equipo, su dueño debe iniciar sesión (con conexión) y usar «Retirar datos del equipo».</p></section>
    <section class="vc-card"><div class="vc-card__head"><h2>${icon('download')}Respaldos</h2></div>${backupList(backups)}
      <div class="vc-row-actions vc-row-actions--start" style="margin-top:8px"><label class="vc-btn vc-btn--sm">${icon('check')}Comprobar un respaldo guardado<input type="file" accept=".zip,application/zip" multiple data-verify hidden></label></div><div data-verify-report role="status"></div></section>`);
  LOGIN.forEach((q, i) => { const f = $(q, el); if (f && typed[i]) f.value = typed[i]; }); if (at >= 0) $(LOGIN[at], el)?.focus();
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-sync-login]')) {
      const b = e.target.closest('[data-sync-login]'); b.disabled = true;
      try { const {user} = await SY.login($('[data-sync-endpoint]', el).value.trim(), $('[data-sync-user]', el).value.trim(), $('[data-sync-pass]', el).value); toast(`Sesión iniciada: ${user.name}`); await viewData(); }
      catch (err) { toast(err.message, {kind: 'error'}); b.disabled = false; }
      return;
    }
    await sessionActions(e, el);
  });
  el.addEventListener('change', async e => { if (e.target.matches('[data-verify]') && e.target.files.length) { await runVerify([...e.target.files], el); e.target.value = ''; } });
}
