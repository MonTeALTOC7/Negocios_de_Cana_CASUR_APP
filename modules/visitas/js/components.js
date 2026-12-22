/* Componentes reutilizables de las vistas de Visitas. */
import {icon} from './icons.js';
import {esc, fdate, fdt, fha, fnum, blobUrl, lightbox, download, share, safeName, toast, sheet, confirmBox} from './ui.js';
import {agroCard, ageLabel, STAGES} from './agro.js';
import {category, KIND, filledDetails, familyStyle, PROGRESS, progressOf, stateOf, isFinal, PRIORITY} from './catalog.js';
import {plannedFollowup, isOverdue as overdueOf, chronology, requiredDateOf, scopeLabel, isLive} from './rules.js';
import {AVAILABILITY} from './photo-file.js';
import {BACKUP_STATES, backupStateOf, availabilityOf, beginCapture, createPhotoRecord, locationLabel, photoExtension} from './photos.js';
import {labeledPhoto, labelVariant, setLabelVariant, LABEL_VARIANTS} from './labels.js';
import * as store from './store.js';
import {snapshotRecordOf} from './snapshot.js';
import {author, everything, linkRecord} from './model.js';
import {once, openDraft} from './drafts.js';
import {changeList} from './changes.js';
import {isLong} from './texts.js';
const isOverdue = overdueOf;

/* ---------- Ficha agronómica compacta ---------- */
export function agroHtml(record, at, {compact = false} = {}) {
  const c = agroCard(record, at); if (!c) return '';
  const cell = (label, value) => value === null || value === undefined || value === '' ? '' : `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
  const cells = [
    cell('Área', c.area !== null ? fha(c.area) : null), cell('Variedad', c.variety), cell('Edad', c.age !== null ? ageLabel(c.age) : null),
    cell('Riego', c.irrigation), cell('Textura', c.texture), cell(c.type === 'planta' ? 'Ciclo' : 'Corte', c.type === 'planta' ? 'Planta' : c.cuts ? `Soca · ${c.cuts}.º corte` : c.type === 'soca' ? 'Soca' : null),
    cell(`TCH ${c.prevSeason || 'anterior'}`, c.tchPrev ? fnum(c.tchPrev, 1) : null), cell(`TCH est. ${c.estSeason || ''}`.trim(), c.tchEst !== null ? fnum(c.tchEst, 1) : 'Sin estimado'),
    cell('Estado', c.state), ...(compact ? [] : [cell('Siembra', c.planting ? fdate(c.planting) : null), cell('Último corte', c.lastCut ? fdate(c.lastCut) : null),
      cell('Cosecha programada', c.harvest ? fdate(c.harvest) : null), cell('Destino', c.destination)]),
  ].filter(Boolean);
  return `<dl class="vc-agro">${cells.join('')}</dl>${c.historical ? `<p class="vc-muted vc-small" style="margin-top:6px">Visita anterior a los datos del Maestro (${esc(fdate(c.dataDate))}): se muestran solo atributos estables; estado, corte y estimados no se atribuyen a esa fecha.</p>` : ''}`;
}
/** UX02 · Contexto agronómico compacto y reutilizable: productor y hacienda, código, suerte(s) y, de cada suerte, área,
 *  variedad, edad, corte y riego. Solo lo disponible; los datos y cálculos son los del Maestro (agroCard), sin alterarlos.
 *  Si el registro es anterior a los datos del Maestro, se indica «histórico» y solo se muestran atributos estables. */
export function agroContextHtml({producer = null, records = [], at = null, scope = null, note = '', histNote = true} = {}) {
  const cards = records.filter(Boolean).map(r => [r, agroCard(r, at)]).filter(([, c]) => c);
  const c0 = cards[0]?.[1] || null, code = producer?.code || c0?.code || '', farm = c0?.farm && c0.farm !== producer?.name ? c0.farm : '';
  const cut = c => c.type === 'planta' ? 'Planta' : c.cuts ? `${c.cuts}.º corte` : c.type === 'soca' ? 'Soca' : null;
  const facts = c => [['Área', c.area !== null && c.area !== undefined ? fha(c.area) : null], ['Variedad', c.variety], ['Edad', c.age !== null && c.age !== undefined ? ageLabel(c.age) : null], ['Corte', cut(c)], ['Riego', c.irrigation]].filter(([, v]) => v !== null && v !== undefined && v !== '');
  const hist = cards.some(([, c]) => c.historical), dd = cards.map(([, c]) => c.dataDate).filter(Boolean).sort().at(-1);
  const lotsLabel = scope === 'finca' || (!cards.length && scope !== 'general') ? 'Finca completa' : cards.length ? `${cards.length > 1 ? 'Suertes' : 'Suerte'} ${cards.map(([, c]) => c.lot).join(', ')}` : '';
  const sub = [code ? 'Cód. ' + code : '', farm, c0?.zone, lotsLabel].filter(Boolean).join(' · ');
  const body = cards.length === 1 ? `<dl class="vc-agroctx__facts">${facts(c0).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
    : cards.length > 1 ? `<ul class="vc-agroctx__lots">${cards.map(([, c]) => `<li><span class="vc-lotnum">${esc(c.lot)}</span><span>${facts(c).map(([k, v]) => `<span title="${k}">${esc(v)}</span>`).join('')}</span></li>`).join('')}</ul>` : '';
  const tag = !cards.length ? '' : hist ? `<span class="vc-tag vc-tag--warn" data-agro-when="historico" title="Registro anterior a los datos del Maestro">${icon('clock')}Histórico · Maestro al ${fdate(dd)}</span>`
    : `<span class="vc-tag" data-agro-when="vigente" title="Datos del Maestro vigentes">${icon('check')}Maestro${dd ? ' al ' + fdate(dd) : ' vigente'}</span>`;
  return `<section class="vc-agroctx" data-agro-ctx><div class="vc-agroctx__head"><span class="vc-agroctx__ic">${icon(producer ? 'pin' : 'users')}</span>
    <div class="vc-agroctx__id"><strong>${esc(producer?.name || 'General (sin finca)')}</strong>${sub ? `<span>${esc(sub)}</span>` : ''}</div>${tag}</div>${body}
    ${hist && histNote ? '<p class="vc-agroctx__note">Registro anterior a los datos del Maestro: estado, corte y estimados actuales no se atribuyen a esa fecha.</p>' : ''}${note ? `<p class="vc-agroctx__note">${note}</p>` : ''}</section>`;
}
/** UX02 · Marca de tipo de registro (observación ≠ recomendación ≠ solicitud ≠ compromiso ≠ atención), color propio. */
export const kindTag = kind => { const k = KIND[kind]; return k ? `<span class="vc-kindtag" data-kind="${esc(kind)}">${icon(k.icon)}${esc(k.label)}</span>` : ''; };
/** UX02 · Etiqueta del estado según el tipo: una recomendación EMITIDA no es una recomendación EJECUTADA. */
export const stateLabel = kind => kind === 'recomendacion' ? 'Estado de ejecución' : kind === 'solicitud' ? 'Estado de la solicitud' : kind === 'compromiso' ? 'Estado del compromiso' : kind === 'hallazgo' ? 'Estado del hallazgo' : 'Estado';
export function phenologyHtml(record, at, corrected = null) {
  const c = agroCard(record, at), ph = c?.phenology;
  if (!ph) return '';
  if (!ph.stage) return `<span class="vc-chip vc-chip--ghost">${icon('info')}Etapa no determinable · ${esc(ph.reason)}</span>`;
  return `<span class="vc-chip">${icon('desarrollo')}<span class="vc-phen">${esc(corrected || ph.stage)} <small>${corrected ? 'corregida en campo' : 'probable por edad'}</small></span></span>`;
}
export const stageOptions = (current) => STAGES.map(s => `<option ${s === current ? 'selected' : ''}>${s}</option>`).join('');

/* ---------- Galería ---------- */
/** UX03 · Etapa de la evidencia: inicial (hallazgo, visita o rápida), seguimiento o verificación. */
export const photoStage = p => p.followupId ? (p.role === 'verificacion' ? 'verificacion' : 'seguimiento') : 'inicial';
const STAGE_LABEL = {inicial: 'Inicial', seguimiento: 'Seguimiento', verificacion: 'Verificación'};
/** UX03 · Estado de ubicación: GPS verificable, aproximado o sin GPS (nunca se presenta un centroide como GPS). */
export const photoGps = p => { const g = p.location; return !g || g.source === 'none' || !Number.isFinite(g.lat) ? 'none' : g.approximate ? 'aprox' : 'gps'; };
/** Fecha corta para miniaturas: sin año cuando es el año en curso. */
const shortDate = iso => { const d = fdate(iso); return d && d.endsWith('-' + new Date().getFullYear()) ? d.slice(0, -5) : d; };
/** UX03 · Miniatura identificable: etapa, suerte y fecha, estado GPS, respaldo y disponibilidad del original. */
export function photoTile(p, {i = 0, href = null} = {}) {
  const st = photoStage(p), gp = photoGps(p), lot = p.lotKey ? 'S. ' + String(p.lotKey).split('|')[1] : p.producer ? 'Finca' : 'Sin identificar';
  const when = p.takenAt || p.addedAt, img = p.thumb || p.blob ? `<img alt="" loading="lazy" data-src-photo="${esc(p.id)}">` : `<span class="vc-ph__missing">${esc(AVAILABILITY[availabilityOf(p)].label)}</span>`;
  const orig = !p.blob && p.thumb ? `<i class="is-warn" title="${esc(AVAILABILITY[availabilityOf(p)].label)}">Solo miniatura</i>` : '';
  const body = `${img}<span class="vc-ph__stage" data-stage="${st}">${STAGE_LABEL[st]}</span>
    <span class="vc-ph__id"><b>${esc(lot)}</b> · ${esc(shortDate(when))}</span>
    <span class="vc-ph__tag">${gp === 'gps' ? '<i>GPS</i>' : gp === 'aprox' ? '<i class="is-warn">GPS aprox.</i>' : ''}${backupStateOf(p) === 'confirmada' ? '<i>Respaldada</i>' : ''}${orig}</span>`;
  const label = `${STAGE_LABEL[st]} · ${lot} · ${fdate(when)}`;
  return href ? `<a class="vc-ph" href="${href}" aria-label="Evidencia ${esc(label)}">${body}</a>` : `<button class="vc-ph" type="button" data-photo="${esc(p.id)}" data-i="${i}" aria-label="Ver foto ${i + 1}: ${esc(label)}">${body}</button>`;
}
export function galleryHtml(photos, {add = null} = {}) {
  const tiles = photos.map((p, i) => photoTile(p, {i})).join('');
  const adders = add ? `<label class="vc-ph-add" data-capture>${icon('camera')}Tomar foto<input type="file" accept="image/*" capture="environment" data-camera></label>
    <label class="vc-ph-add">${icon('image')}Galería<input type="file" accept="image/*" multiple data-gallery></label>` : '';
  return `<div class="vc-gallery">${tiles}${adders}</div>`;
}
export function hydrateGallery(root, photos) {
  for (const img of root.querySelectorAll('[data-src-photo]')) { const p = photos.find(x => x.id === img.dataset.srcPhoto); const b = p?.thumb || p?.blob; if (b) img.src = blobUrl(b); }
}
/** Conecta la galería: visor, etiquetado, compartir y descarga; y la captura con GPS asociado. */
export function bindGallery(root, getPhotos, ctx) {
  root.addEventListener('click', e => {
    const tile = e.target.closest('[data-photo]'); if (!tile) return;
    const photos = getPhotos();
    openViewer(photos, +tile.dataset.i, ctx);
  });
  // La lectura GPS empieza ANTES de que se abra la cámara del sistema.
  root.addEventListener('pointerdown', e => { if (e.target.closest('[data-capture]')) ctx._capture = beginCapture(); });
  root.addEventListener('change', async e => {
    const input = e.target; if (!input.matches('[data-camera],[data-gallery]') || !input.files?.length) return;
    const source = input.matches('[data-camera]') ? 'camera' : 'gallery', capture = source === 'camera' ? (ctx._capture || beginCapture()) : null;
    ctx._capture = null; const files = [...input.files]; input.value = '';
    await addPhotos(files, source, capture, ctx);
  });
}
/** Galería autónoma: al agregar fotos solo se vuelve a dibujar la galería (los formularios en edición no se tocan). */
export async function mountGallery(container, loader, ctx, {add = true} = {}) {
  let photos = [];
  const render = async () => { photos = await loader(); container.innerHTML = galleryHtml(photos, {add}); hydrateGallery(container, photos); ctx.afterGallery?.(photos); };
  ctx.onChange = render;
  bindGallery(container, () => photos, ctx);
  await render();
  return render;
}
/** Contexto de una foto nueva: el indicado, el del hallazgo, el de la visita o ninguno (evidencia por identificar). */
function photoContext(ctx) {
  if (ctx.context) return ctx.context;
  const f = ctx.finding || ctx.findingFor?.() || null, lotKey = ctx.lotKey ?? f?.lotKey ?? null;
  if (f?.producer) return {producer: f.producer, lotKey: f.lotKey, record: f.record || null, dataVersion: f.dataVersion || null};
  if (ctx.visit?.producer) return {producer: ctx.visit.producer, lotKey, record: snapshotRecordOf(ctx.visit.masterSnapshot, lotKey), dataVersion: ctx.visit.masterSnapshot?.dataVersion || null};
  return {producer: ctx.producer || null, lotKey, record: null, dataVersion: null};
}
export async function addPhotos(files, source, capture, ctx) {
  const added = [];
  ctx.busy = true; document.body.setAttribute('aria-busy', 'true');
  try {
    const by = await author().catch(() => '');
    for (const file of files) {
      const c = photoContext(ctx);
      const {record, refine} = await createPhotoRecord(file, {visitId: ctx.visitId || null, findingId: ctx.findingId || null, followupId: ctx.followupId || null, lotKey: c.lotKey, producer: c.producer, record: c.record, dataVersion: c.dataVersion, caption: ctx.caption || '', source, role: ctx.role || 'inicial', capture, author: by});
      await store.put('photos', record); added.push(record);
      refine?.then(loc => loc && store.update('photos', record.id, cur => cur && isLive(cur) && (!cur.location || cur.location.source === 'none' || cur.location.source.startsWith('device')) ? {...cur, location: loc} : null)).then(() => ctx.onChange?.()).catch(() => {});
    }
  } catch (e) { toast('No se pudo guardar la foto: ' + e.message, {kind: 'error'}); }
  finally { ctx.busy = false; document.body.removeAttribute('aria-busy'); }
  if (added.length) { toast(`${added.length} foto${added.length > 1 ? 's' : ''} guardada${added.length > 1 ? 's' : ''} en el teléfono`); await ctx.onChange?.(); }
  return added;
}
export function openViewer(photos, start, ctx) {
  const names = (p, mode) => `${safeName((p.producer || ctx.visit?.producer)?.name || 'Evidencia')}_${fdate(p.takenAt || p.addedAt)}_${p.id.slice(-6)}${mode === 'etiquetada' ? '_etiquetada.jpg' : '.' + photoExtension(p)}`;
  const label = async p => labeledPhoto({photo: p, visit: ctx.visit || null, finding: ctx.findingFor?.(p) || null, record: ctx.recordFor?.(p) || null, author: ctx.author || ''});
  lightbox(photos, start, {
    onLabel: label,
    onDownload: async (p, mode) => { if (!p.blob) return; download(mode === 'etiquetada' ? await label(p) : p.blob, names(p, mode)); },
    onShare: async (p, mode) => { if (!p.blob) return; await share([mode === 'etiquetada' ? await label(p) : p.blob], [names(p, mode)]); },
    describe: p => [[(p.producer || ctx.visit?.producer)?.name, p.lotKey ? 'Suerte ' + String(p.lotKey).split('|')[1] : ''].filter(Boolean).join(' · '), 'Evidencia ' + STAGE_LABEL[photoStage(p)].toLowerCase(),
      fdt(p.takenAt || p.addedAt), locationLabel(p.location), BACKUP_STATES[backupStateOf(p)], !p.blob ? AVAILABILITY[availabilityOf(p)].label : '', p.caption].filter(Boolean).map(esc).join(' · '),
    variants: {list: LABEL_VARIANTS, get: labelVariant, set: setLabelVariant},
  });
}

/* ---------- Identidad: familia del hallazgo y avance de la gestión ---------- */
export const famVars = id => { const f = familyStyle(id); return `--fam:${f.color};--fam-soft:${f.soft}`; };
export const familyBadge = (id, {label = true} = {}) => `<span class="vc-fam" style="${famVars(id)}">${icon(category(id).icon)}${label ? `<span>${esc(category(id).label)}</span>` : ''}</span>`;
/** Avance del trámite técnico: Observado → Recomendado → En ejecución → Verificado (no mide impacto agronómico). */
export function progressHtml(step, {compact = false} = {}) {
  return `<ol class="vc-progress ${compact ? 'vc-progress--compact' : ''}" aria-label="Avance: ${esc(PROGRESS[step])}">${PROGRESS.map((l, i) => `<li class="${i < step ? 'is-done' : i === step ? 'is-now' : ''}"${i === step ? ' aria-current="step"' : ''}><span>${esc(l)}</span></li>`).join('')}</ol>`;
}
/* ---------- Estados (independientes) y seguimiento opcional ---------- */
/** Chip de estado: tono neutro salvo vencimiento REAL (compromiso o seguimiento activado). Un estado inicial no es alarma. */
export function stateChip(kind, raw, record = null) {
  const st = stateOf(kind, raw), late = record && isOverdue(record);
  const tone = late ? 'vc-chip--err' : isFinal(kind, raw) ? 'vc-chip--ok' : kind === 'compromiso' ? 'vc-chip--warn' : 'vc-chip--ghost';
  return `<span class="vc-chip ${tone}">${late ? 'Vencido' : esc(st)}</span>`;
}
/** Etiqueta discreta del seguimiento programado (solo si el usuario lo activó). */
export function planTag(r) {
  const p = plannedFollowup(r);
  if (!p) return r?.followup?.doneAt ? `<span class="vc-plan vc-plan--done">${icon('check')}Seguimiento realizado ${fdate(r.followup.doneAt)}</span>` : '';
  return `<span class="vc-plan ${isOverdue(r) ? 'vc-plan--late' : ''}">${icon('calendar')}Seguimiento ${p.dueDate ? fdate(p.dueDate) : 'sin fecha'}${p.legacy ? ' · anterior' : ''}</span>`;
}
/** Panel de seguimiento OPCIONAL. Sin activar no genera pendientes. `data-plan-*` lo maneja bindPlan. */
export function planHtml(r) {
  const p = plannedFollowup(r), done = r?.followup && !r.followup.active ? r.followup : null;
  const hist = (r?.followup?.history || []).map(h => `<li><span>${fdt(h.at)}</span><strong>${esc(h.action)}</strong>${[h.dueDate ? fdate(h.dueDate) : '', h.reason || h.note, h.by].filter(Boolean).length ? `<em>${esc([h.dueDate ? fdate(h.dueDate) : '', h.reason || h.note, h.by].filter(Boolean).join(' · '))}</em>` : ''}</li>`).join('');
  return `<details class="vc-details vc-planbox" ${p ? 'open' : ''}><summary>${icon('calendar')}Seguimiento <span class="vc-muted vc-small">${p ? (p.dueDate ? 'programado para el ' + fdate(p.dueDate) : 'programado') : 'opcional · no activado'}</span>${icon('chevron')}</summary><div class="vc-details__body">
    <p class="vc-muted vc-small">${p ? 'Este registro aparece en la agenda hasta marcarlo como realizado o retirarlo.' : 'Emitir o registrar no obliga a dar seguimiento. Activalo solo si querés que aparezca en tu agenda.'}${done?.doneAt ? ` Último seguimiento realizado el ${fdate(done.doneAt)}.` : ''}</p>
    <div class="vc-grid2"><label class="vc-field"><span>Fecha de seguimiento</span><input type="date" data-plan-due value="${esc(p?.dueDate || '')}"></label>
      <label class="vc-field"><span>Motivo</span><input data-plan-reason value="${esc(p?.legacy ? '' : p?.reason || '')}" placeholder="Opcional"></label>
      <label class="vc-field"><span>Responsable</span><input data-plan-resp value="${esc(p?.responsible || '')}" placeholder="Opcional"></label>
      <label class="vc-field"><span>Prioridad</span><select data-plan-prio><option value="">Sin definir</option>${PRIORITY.map(x => `<option ${x === p?.priority ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    ${p ? `<label class="vc-field"><span>Nota (al marcar realizado o retirar)</span><input data-plan-note placeholder="Opcional"></label>` : ''}
    <div class="vc-row-actions vc-row-actions--start">${p ? `<button class="vc-btn vc-btn--primary" type="button" data-plan="done">${icon('check')}Seguimiento realizado</button><button class="vc-btn" type="button" data-plan="save">${icon('calendar')}Reprogramar</button><button class="vc-btn" type="button" data-plan="cancel">Retirar seguimiento</button>`
      : `<button class="vc-btn" type="button" data-plan="save">${icon('calendar')}Programar seguimiento</button>`}</div>
    ${hist ? `<ol class="vc-history">${hist}</ol>` : ''}</div></details>`;
}
/** Conecta planHtml. `api` = {schedule(plan), complete(data), cancel(data), after()} */
export function bindPlan(root, api) {
  const box = root.querySelector('.vc-planbox'), draft = api.draft && box ? openDraft({form: 'plan', ...api.draft}) : null;
  if (draft) { if (draft.restored) box.open = true; draft.bind(box); }
  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-plan]'); if (!b) return;
    const v = sel => root.querySelector(sel)?.value?.trim() || '';
    await once('plan:' + (api.draft?.key || ''), async () => { try {
      if (b.dataset.plan === 'save') await api.schedule({dueDate: v('[data-plan-due]'), reason: v('[data-plan-reason]'), responsible: v('[data-plan-resp]'), priority: v('[data-plan-prio]') || null});
      else if (b.dataset.plan === 'done') await api.complete({note: v('[data-plan-note]')});
      else await api.cancel({note: v('[data-plan-note]')});
      toast(b.dataset.plan === 'save' ? 'Seguimiento programado' : b.dataset.plan === 'done' ? 'Seguimiento realizado' : 'Seguimiento retirado');
      draft?.done(); await api.after?.();
    } catch (err) { toast(err.message, {kind: 'error'}); } }, b);
  });
}
/** Cronología real del hallazgo (sustituye la barra de etapas obligatoria). */
export function chronologyHtml(finding, ctx = {}) {
  const ev = chronology(finding, ctx);
  return `<ol class="vc-history vc-chrono">${ev.map(e => `<li data-type="${esc(e.type)}"><span>${fdt(e.at)}</span><strong>${esc(e.label)}</strong>${e.text || e.note || e.by ? `<em>${esc([e.text, e.note, e.by].filter(Boolean).join(' · '))}</em>` : ''}</li>`).join('')}</ol>`;
}
/** Historial de cambios en lenguaje claro: antes, después, quién y por qué. */
export function changesHtml(storeName, rec) {
  const list = changeList(storeName, rec); if (!list.length) return '';
  const val = t => isLong(t) ? `<span class="vc-chg__long" tabindex="0">${esc(t)}</span>` : `<span>${esc(t)}</span>`;
  const head = c => c.kind === 'eliminado' ? 'Eliminado' : c.kind === 'recuperado' ? 'Recuperado' : c.kind === 'ubicacion' ? 'Ubicación corregida' : c.kind === 'edicion-simultanea' ? 'Edición simultánea' : c.afterClose ? 'Corrección después del cierre' : 'Edición';
  return `<details class="vc-details" data-changes><summary>${icon('clock')}Historial de cambios (${list.length})${icon('chevron')}</summary><div class="vc-details__body"><ol class="vc-changes">${list.map(c => `<li><p><b>${head(c)}</b> <span class="vc-muted vc-small">${fdt(c.at)}${c.by ? ' · ' + esc(c.by) : ''}</span></p>
    ${c.items.map(i => i.after === null ? `<p class="vc-chg"><span class="vc-chg__k">${esc(i.label)}</span><span>Versión que no quedó: ${val(i.before)}</span></p>` : `<p class="vc-chg"><span class="vc-chg__k">${esc(i.label)}</span><span><span class="vc-chg__a">Antes</span> ${val(i.before)}</span><span><span class="vc-chg__a">Después</span> ${val(i.after)}</span></p>`).join('')}
    ${c.reason ? `<p class="vc-small"><span class="vc-chg__a">Motivo</span> ${esc(c.reason)}</p>` : ''}</li>`).join('')}</ol></div></details>`;
}
/** El registro vinculado está en la papelera: el vínculo se conserva y su enlace permite recuperarlo. */
export const goneTag = r => r && !isLive(r) ? ` <span class="vc-tag vc-tag--warn" data-gone>${icon('trash')}En la papelera</span>` : '';
/** Bloque de vínculos (visita, hallazgo) con acciones explícitas de vincular / desvincular. */
export function linksHtml({visit = null, finding = null, attention = null, allowVisit = true, allowFinding = false, allowAttention = false} = {}) {
  const row = (label, cur, href, field, rec) => `<div class="vc-linkrow"><span class="vc-muted vc-small">${label}</span>${cur ? `<a class="vc-link" href="${href}">${esc(cur)}</a>${goneTag(rec)}` : '<span class="vc-muted">Sin vincular</span>'}
    <button class="vc-btn vc-btn--sm" type="button" data-link="${field}">${cur ? 'Cambiar' : 'Vincular'}</button>${cur ? `<button class="vc-btn vc-btn--sm" type="button" data-unlink="${field}">Desvincular</button>` : ''}</div>`;
  return `<div class="vc-links">${allowVisit ? row('Visita', visit ? 'Visita del ' + fdate(visit.startedAt) : '', visit ? '#/visita/' + visit.id : '', 'visitId', visit) : ''}
    ${allowFinding ? row('Hallazgo', finding ? category(finding.category).label + ' · ' + fdate(finding.observedAt) : '', finding ? '#/hallazgo/' + finding.id : '', 'findingId', finding) : ''}
    ${allowAttention ? row('Atención', attention ? `${attention.medium || 'Atención'} · ${fdate(attention.attendedAt || attention.createdAt)}` : '', attention ? '#/seguimiento/' + attention.id : '', 'attentionId', attention) : ''}</div>`;
}
/** Acciones de vincular / desvincular (registro existente, sin duplicar). Elige entre registros del mismo productor. */
export function bindLinks(el, storeName, rec, after) {
  el.addEventListener('click', async e => {
    const lb = e.target.closest('[data-link]'), ub = e.target.closest('[data-unlink]'); if (!lb && !ub) return;
    const field = (lb || ub).dataset.link || (lb || ub).dataset.unlink;
    try {
      if (ub) { if (!await confirmBox('¿Quitar este vínculo? El registro se conserva con su contexto.')) return; await linkRecord(storeName, rec.id, field, null); toast('Vínculo retirado'); return after(); }
      const code = rec.producer?.code || rec.producerCode || null, data = await everything();
      const list = field === 'visitId' ? data.visits.filter(v => !code || v.producer?.code === code).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 40).map(v => ({id: v.id, label: `${v.producer.name} · visita del ${fdate(v.startedAt)}`, sub: v.status === 'abierta' ? 'En curso' : 'Cerrada'}))
        : field === 'findingId' ? data.findings.filter(x => x.id !== rec.id && (!code || x.producer?.code === code)).sort((a, b) => b.observedAt.localeCompare(a.observedAt)).slice(0, 40).map(x => ({id: x.id, label: `${category(x.category).label} · ${fdate(x.observedAt)}`, sub: x.producer?.name || 'Sin identificar'}))
        : field === 'attentionId' ? data.followups.filter(x => x.kind === 'atencion' && x.id !== rec.id && (!code || x.producerCode === code)).slice(0, 40).map(x => ({id: x.id, label: `${x.medium || 'Atención'} · ${fdate(x.attendedAt || x.createdAt)}`, sub: x.text || ''}))
        : data.followups.filter(x => x.id !== rec.id && (!code || x.producerCode === code)).slice(0, 40).map(x => ({id: x.id, label: `${KIND[x.kind]?.label || 'Registro'} · ${x.text || ''}`, sub: fdate(x.createdAt)}));
      if (!list.length) { toast('No hay registros del mismo productor para vincular.'); return; }
      const s = sheet(`<div class="vc-list">${list.map(o => `<button class="vc-item" type="button" data-pick="${esc(o.id)}"><span class="vc-item__body"><span class="vc-item__title">${esc(o.label)}</span><span class="vc-item__sub">${esc(o.sub)}</span></span></button>`).join('')}</div>`, {title: field === 'visitId' ? 'Vincular a una visita' : field === 'findingId' ? 'Vincular a un hallazgo' : field === 'attentionId' ? 'Vincular a una atención' : 'Vincular a un seguimiento'});
      s.body.addEventListener('click', async ev => {
        const b = ev.target.closest('[data-pick]'); if (!b) return;
        try { await linkRecord(storeName, rec.id, field, b.dataset.pick); s.close(); toast('Vinculado'); await after(); } catch (err) { toast(err.message, {kind: 'error'}); }
      });
    } catch (err) { toast(err.message, {kind: 'error'}); }
  });
}

export {requiredDateOf, scopeLabel};
/** Clase de una evidencia según a qué está vinculada (no según cómo se tomó). */
export const photoKind = p => p.followupId ? (p.role === 'verificacion' ? 'Verificación' : 'Seguimiento') : p.findingId ? 'Hallazgo' : p.visitId ? 'Visita' : 'Evidencia rápida';
/** Comparación antes / después con fecha de cada imagen. */
export function compareHtml(before, after, {title = ''} = {}) {
  const fig = (p, l) => `<figure><button class="vc-ph" type="button" data-photo="${esc(p.id)}" data-i="${l === 'Antes' ? 0 : 1}" aria-label="${l}"><img alt="" data-src-photo="${esc(p.id)}"></button><figcaption><strong>${l}</strong> · ${fdate(p.takenAt || p.addedAt)}</figcaption></figure>`;
  return `<div class="vc-compare">${title ? `<p class="vc-compare__title">${title}</p>` : ''}<div class="vc-compare__pair">${fig(before, 'Antes')}${fig(after, 'Después')}</div></div>`;
}

/* ---------- Filas ---------- */
export function findingRow(f, {visit, photos = [], followups = null, gone = null} = {}) {
  const cat = category(f.category), lot = f.lotKey ? `Suerte ${f.lotKey.split('|')[1]}` : 'Finca completa';
  const thumbs = photos.filter(p => p.findingId === f.id && (p.thumb || p.blob)).slice(0, 3);
  const sev = f.severity?.source === 'tecnico' ? f.severity.value : '';
  return `<a class="vc-finding" href="#/hallazgo/${esc(f.id)}" style="${famVars(f.category)}">
    <div class="vc-finding__top"><span class="vc-fam-ic">${icon(cat.icon)}</span>
      <span class="vc-item__body"><span class="vc-item__title">${esc(cat.label)}${sev ? ` <span class="vc-sevtag" data-v="${esc(sev)}">${esc(sev)}</span>` : ''}</span><span class="vc-item__sub">${esc([(f.producer || visit?.producer)?.name || 'Por identificar', lot, fdate(f.observedAt)].filter(Boolean).join(' · '))}</span>
        <span class="vc-origin">${f.visitId && !gone?.has(f.visitId) ? 'Visita formal' : 'Hallazgo de campo'}</span></span>
      <span class="vc-item__side">${stateChip('hallazgo', f.status, f)}${planTag(f)}</span></div>
    ${f.observation ? `<p class="vc-finding__obs">${esc(f.observation)}</p>` : ''}
    ${thumbs.length ? `<span class="vc-thumbs">${thumbs.map(p => `<img alt="" data-src-photo="${esc(p.id)}">`).join('')}</span>` : ''}</a>`;
}
export function followupRow(f) {
  const k = KIND[f.kind] || KIND.recomendacion;
  return `<a class="vc-item" href="#/seguimiento/${esc(f.id)}"><span class="vc-item__ic">${icon(k.icon)}</span>
    <span class="vc-item__body">${kindTag(f.kind)}<span class="vc-item__title vc-item__title--wrap">${esc(f.text || k.label)}</span>
      <span class="vc-item__sub">${esc([KIND[f.kind] ? '' : k.label, f.producerName || f.producer?.name || (f.kind === 'atencion' ? 'General' : ''), f.lotKey || f.lotKeys ? scopeLabel(f) : '', f.medium, f.responsible].filter(Boolean).join(' · '))}</span></span>
    <span class="vc-item__side">${f.kind === 'atencion' ? '' : stateChip(f.kind, f.state, f)}${planTag(f) || (f.kind === 'compromiso' && f.dueDate ? fdate(f.dueDate) : requiredDateOf(f) ? '<span class="vc-muted vc-small">Requerida ' + fdate(requiredDateOf(f)) + '</span>' : '')}</span></a>`;
}
export function visitRow(v, counts = {}) {
  const lots = v.scope === 'finca' ? 'Finca completa' : (v.lotKeys || []).map(k => k.split('|')[1]).join(', ');
  return `<a class="vc-item" href="#/visita/${esc(v.id)}"><span class="vc-item__ic">${icon(v.status === 'abierta' ? 'clock' : 'check')}</span>
    <span class="vc-item__body"><span class="vc-item__title">${esc(v.producer?.name || 'Visita')}</span><span class="vc-item__sub">${esc([lots ? 'Suertes ' + lots : '', counts.findings ? `${counts.findings} hallazgo${counts.findings > 1 ? 's' : ''}` : '', counts.photos ? `${counts.photos} foto${counts.photos > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'Sin registros aún')}</span></span>
    <span class="vc-item__side">${fdate(v.startedAt)}${v.status === 'abierta' ? '<span class="vc-chip vc-chip--warn">En curso</span>' : ''}</span></a>`;
}

/* ---------- Detalles técnicos (todos opcionales) ---------- */
export function detailsFields(catId, values = {}) {
  const cat = category(catId);
  if (!cat.details?.length) return '<p class="vc-muted">Esta categoría no tiene detalles técnicos: basta con la observación.</p>';
  return cat.details.map(f => {
    const v = values[f.id], name = `d-${f.id}`;
    if (f.type === 'choice') return `<fieldset class="vc-field" style="border:0;padding:0;margin:0"><legend class="vc-label">${esc(f.label)}</legend><div class="vc-opts">${f.options.map(o => `<label class="vc-opt"><input type="radio" name="${name}" value="${esc(o)}" data-detail="${f.id}" ${v === o ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`;
    if (f.type === 'multi') return `<fieldset class="vc-field" style="border:0;padding:0;margin:0"><legend class="vc-label">${esc(f.label)}</legend><div class="vc-opts">${f.options.map(o => `<label class="vc-opt"><input type="checkbox" value="${esc(o)}" data-detail-multi="${f.id}" ${(v || []).includes(o) ? 'checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`;
    if (f.type === 'number') return `<label class="vc-field"><span>${esc(f.label)}</span><span class="vc-unit"><input type="number" inputmode="decimal" step="any" ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''} value="${esc(v ?? '')}" data-detail="${f.id}"><em>${esc(f.unit || '')}</em></span></label>`;
    return `<label class="vc-field"><span>${esc(f.label)}</span><input type="${f.type === 'date' ? 'date' : 'text'}" value="${esc(v ?? '')}" placeholder="${esc(f.hint || '')}" data-detail="${f.id}"></label>`;
  }).join('');
}
/** Lee los detalles del formulario; los vacíos no se guardan (no evaluado ≠ cero). */
export function readDetails(root) {
  const out = {};
  for (const i of root.querySelectorAll('[data-detail]')) { if ((i.type === 'radio' && !i.checked) || i.value === '') continue; out[i.dataset.detail] = i.type === 'number' ? Number(i.value) : i.value; }
  for (const i of root.querySelectorAll('[data-detail-multi]:checked')) (out[i.dataset.detailMulti] ??= []).push(i.value);
  return out;
}
export {filledDetails, author};
