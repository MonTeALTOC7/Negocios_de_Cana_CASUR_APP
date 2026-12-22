/* Reservas, entregas SIAGRI y soportes documentales de un registro (solicitud, atención, recomendación, compromiso).
   Registro MANUAL: no hay integración automática con SIAGRI. Solicitud, reserva, entrega y ejecución agronómica
   son datos distintos; el estado de cada reserva se calcula con sus entregas. */
import {$, $$, esc, fdate, fdt, toast, sheet, download, blobUrl} from './ui.js';
import {icon} from './icons.js';
import {civilToday} from './dates.js';
import * as M from './model.js';
import * as R from './rules.js';
import * as D from './documents.js';
import * as store from './store.js';
import {once, openDraft, draftNote, bindDraftNote} from './drafts.js';
import {coverageIndex, ownerKey, declaredFingerprint} from './protection.js';

const qty = (n, u) => n === null || n === undefined || n === '' ? '—' : `${Number(n).toLocaleString('es-NI', {maximumFractionDigits: 3})} ${u || ''}`.trim();
const resTone = s => s === 'Entregada' ? 'vc-tag--ok' : s === 'Anulada' ? '' : 'vc-tag--warn';
/** Resumen de cantidades de la solicitud por concepto y unidad (1.6.3): lo solicitado, reservado y entregado, y los tres
 *  saldos diferenciados. Se muestra siempre (también mientras se registra una entrega). */
export function supplyHtml(f, {focus = null} = {}) {
  const supply = R.requestSupply(f); if (!supply.length) return '';
  const cell = (label, v, unit, cls = '') => `<div class="vc-qty__cell ${cls}"><dt>${label}</dt><dd>${esc(qty(v, unit))}</dd></div>`;
  return `<div class="vc-qty" data-supply>${supply.map(x => `<div class="vc-qty__row${focus && focus.has(x.key) ? ' is-focus' : ''}" data-supply-row="${esc(x.key)}">
    <p class="vc-qty__name">${esc(x.name || 'Concepto')}${x.unit ? ` <span class="vc-muted vc-small">(${esc(x.unit)})</span>` : ''}</p>
    <dl class="vc-qty__grid">${cell('Solicitado', x.requested, x.unit)}${cell('Reservado', x.reserved, x.unit)}${cell('Entregado', x.delivered, x.unit)}</dl>
    <dl class="vc-qty__grid vc-qty__grid--bal">${cell('Por reservar', x.toReserve, x.unit, x.toReserve ? 'is-warn' : '')}${cell('Por entregar de reservas', x.toDeliver, x.unit, x.toDeliver ? 'is-warn' : '')}${cell('Saldo de la solicitud', x.balance, x.unit, x.balance ? 'is-strong' : 'is-ok')}</dl>
  </div>`).join('')}</div>`;
}

/** Correcciones de una reserva o entrega: qué decía antes y por qué se cambió. */
const fixes = r => (r.revisions || []).map(v => { const p = v.previous || {}; if (v.kind === 'anulacion-deshecha') return `<span class="vc-muted vc-small vc-res__fix">Estuvo anulada del ${fdate(p.annulledAt)} al ${fdate(v.at)}: ${esc(p.annulNote || '')}${v.by ? ' · la repuso ' + esc(v.by) : ''}</span>`; return `<span class="vc-muted vc-small vc-res__fix">Corregida el ${fdate(v.at)}: ${esc(v.reason || '')} (antes: ${esc(['number' in p ? 'n.º ' + p.number : '', 'date' in p ? fdate(p.date) : '', 'items' in p ? (p.items || []).map(i => `${qty(i.quantity, i.unit)} ${i.name}`).join(', ') : '', 'note' in p ? 'nota «' + (p.note || 'vacía') + '»' : ''].filter(Boolean).join(' · '))})</span>`; }).join('');
function reservationsHtml(f) {
  const list = R.reservationsOf(f), open = list.filter(r => !r.annulledAt && R.reservationState(r, f) !== 'Entregada').length;
  return `<section class="vc-card" data-res-card><div class="vc-card__head"><h2>${icon('reserva')}Reservas y entregas</h2><span class="vc-tag vc-hide-sm" data-res-sync title="Las reservas y entregas SIAGRI son datos de la solicitud: se sincronizan con ella. Sus documentos adjuntos, no.">Datos de la solicitud</span><button class="vc-btn vc-btn--sm" type="button" data-res-add>${icon('plus')}Reserva</button></div>
    ${supplyHtml(f)}
    ${list.length ? `<p class="vc-muted vc-small vc-res__count">${list.length} reserva${list.length === 1 ? '' : 's'}${open ? ` · ${open} con entregas pendientes` : ''}</p><div class="vc-list" data-res-list>${list.map(r => { const st = R.reservationState(r, f), t = R.reservationTotals(r, f), pend = t.filter(x => x.pending > 0), dels = (r.deliveries || []).filter(d => !d.removedAt), voided = (r.deliveries || []).filter(d => d.annulledAt), line = d => esc(d.items.map(i => `${qty(i.quantity, i.unit || t.find(x => x.name === i.name)?.unit)} · ${i.name}`).join(', '));
      return `<details class="vc-res" data-res="${esc(r.id)}" ${st !== 'Entregada' && !r.annulledAt ? 'open' : ''}><summary class="vc-res__head"><span class="vc-res__ic">${icon('reserva')}</span><strong>Reserva ${esc(r.number)}</strong><span class="vc-tag ${resTone(st)}" data-res-state>${esc(st)}</span><span class="vc-muted vc-small">${fdate(r.date)}${dels.length ? ` · ${dels.length} entrega${dels.length === 1 ? '' : 's'}` : ''}${!r.annulledAt && pend.length ? ` · pendiente ${esc(pend.map(x => qty(x.pending, x.unit)).join(', '))}` : ''}</span></summary>
        <ul class="vc-res__items">${t.map(x => `<li>${esc(x.name || x.code || 'Concepto')}: reservado <strong>${esc(qty(x.reserved, x.unit))}</strong> · entregado <strong>${esc(qty(x.delivered, x.unit))}</strong>${r.annulledAt ? '' : ` · ${x.pending ? `<strong class="vc-warn-text">pendiente ${esc(qty(x.pending, x.unit))}</strong>` : 'sin pendiente'}`}</li>`).join('')}</ul>
        ${dels.length ? `<ol class="vc-history">${dels.map(d => `<li><span>${fdate(d.date)}</span><strong>${icon('entrega')}Entrega</strong><em>${line(d)}${d.note ? ' · ' + esc(d.note) : ''}${d.by ? ' · ' + esc(d.by) : ''}</em>${fixes(d)}${r.annulledAt ? '' : `<span class="vc-res__acts"><button class="vc-link" type="button" data-dlv-edit="${esc(d.id)}" data-of="${esc(r.id)}">Corregir</button><button class="vc-link" type="button" data-dlv-annul="${esc(d.id)}" data-of="${esc(r.id)}">Anular</button></span>`}</li>`).join('')}</ol>` : ''}
        ${voided.length ? `<ul class="vc-res__void" data-voided>${voided.map(d => `<li><s>${fdate(d.date)} · ${line(d)}</s><span>Entrega anulada el ${fdate(d.annulledAt)}: ${esc(d.annulNote || '')}${d.annulledBy ? ' · ' + esc(d.annulledBy) : ''}</span>${r.annulledAt ? '' : `<button class="vc-link" type="button" data-dlv-back="${esc(d.id)}" data-of="${esc(r.id)}">Deshacer la anulación</button>`}</li>`).join('')}</ul>` : ''}
        ${fixes(r)}
        ${r.by ? `<p class="vc-muted vc-small">Registrada por ${esc(r.by)}${r.note ? ' · ' + esc(r.note) : ''}</p>` : r.note ? `<p class="vc-muted vc-small">${esc(r.note)}</p>` : ''}
        ${r.annulledAt ? `<p class="vc-muted vc-small">Anulada el ${fdate(r.annulledAt)}: ${esc(r.annulNote || '')}</p><button class="vc-link" type="button" data-res-back="${esc(r.id)}">Deshacer la anulación</button>` : `<div class="vc-row-actions vc-row-actions--start">${st !== 'Entregada' ? `<button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-del-add="${esc(r.id)}">${icon('entrega')}Registrar entrega</button>` : ''}<button class="vc-btn vc-btn--sm" type="button" data-res-edit="${esc(r.id)}">${icon('edit')}Corregir</button><button class="vc-btn vc-btn--sm" type="button" data-res-annul="${esc(r.id)}">Anular</button></div>`}
      </details>`; }).join('')}</div>` : '<p class="vc-empty">Sin reservas registradas.</p>'}
    <details class="vc-res__help"><summary class="vc-muted vc-small">Cómo se registran</summary><p class="vc-muted vc-small">Registro manual de los números de SIAGRI (sin integración automática). Una solicitud puede tener varias reservas y cada reserva varias entregas parciales. La entrega no implica que la labor se haya ejecutado. Las labores medidas por superficie se registran en hectáreas.</p></details></section>`;
}

/** Contexto de verificación de los indicadores: equipo y cobertura de respaldos de esta identidad. */
async function docCtx(docs = []) {
  const [backups, deviceId, owner] = await Promise.all([store.all('backups'), store.getSetting('deviceId', null), store.getSetting('deviceOwner', null)]);
  const key = ownerKey(owner), fingerprints = new Map(await Promise.all(docs.map(async d => [d.id, await declaredFingerprint(d)])));
  return {deviceId, coverage: coverageIndex(backups, key), key, fingerprints};
}
const TAG_TONE = {'copia-verificada': 'vc-tag--ok', 'original-comprobado': 'vc-tag--ok', comprobado: 'vc-tag--ok', 'copia-danada': 'vc-tag--warn', 'original-no-encontrado': 'vc-tag--warn',
  'original-distinto': 'vc-tag--warn', revision: 'vc-tag--warn', 'sin-dueno': 'vc-tag--warn', 'copia-sin-verificar': '', 'original-sin-comprobar': '', 'solo-ficha': 'vc-tag--warn', 'solo-miniatura': 'vc-tag--warn'};
const chip = (k, ic, text, cls = 'ghost') => `<span class="vc-chip vc-chip--${cls}" data-doc-chip="${k}">${icon(ic)}${esc(text)}</span>`;
const of = (n, total) => n < total ? ` (${n} de ${total})` : '';

async function documentsHtml(f) {
  const docs = await D.documentsOf('followups', f.id), folder = await D.folderHandle().catch(() => null), legacy = folder ? null : await D.legacyFolder().catch(() => null), ctx = await docCtx(docs);
  const sum = D.docsSummary(docs, ctx), syncCls = sum.sync === 'sincronizado' ? 'ok' : sum.sync === 'error' ? 'err' : 'warn';
  // Solo lo verificado: copia con su SHA, original comprobado en ESTE equipo, respaldo releído. Nada se presume.
  const syncChip = `<span class="vc-chip vc-chip--${syncCls}" data-doc-chip="sync" data-doc-sync="${sum.sync}">${icon('sync')}${esc(sum.sync === 'mixto' ? 'Sincronización documental parcial' : D.DOC_SYNC_LABELS[sum.sync])}</span>`;
  const chips = [sum.local ? chip('local', 'check', `Verificado en este equipo${of(sum.local, sum.count)}`, 'ok') : '',
    sum.unverified ? chip('unverified', 'info', `Sin verificar${of(sum.unverified, sum.count)}`) : '',
    sum.missing ? chip('missing', 'alert', `No encontrado o dañado (${sum.missing})`, 'warn') : '',
    sum.fichaOnly ? chip('ficha', 'info', `Solo ficha o miniatura (${sum.fichaOnly})`, 'warn') : '',
    sum.inBackup ? chip('zip', 'archive', `Respaldo comprobado${of(sum.inBackup, sum.count)}`, 'ok') : sum.backupGenerated ? chip('zip-generated', 'archive', `Respaldo generado, sin comprobar${of(sum.backupGenerated, sum.count)}`) : '',
    sum.inFolder ? chip('folder', 'folder', `Original comprobado en carpeta${of(sum.inFolder, sum.count)}`, 'ok') : '',
    sum.review ? chip('review', 'alert', `Sin dueño confirmado (${sum.review})`, 'warn') : '',
    syncChip].join('');
  return `<section class="vc-card" data-docs-card><div class="vc-card__head"><h2>${icon('folder')}Soportes documentales</h2><span class="vc-muted vc-small">${docs.length} documento${docs.length === 1 ? '' : 's'}</span></div>
    <div class="vc-chips vc-docstate" data-doc-state aria-label="Almacenamiento de los documentos">${docs.length ? chips : syncChip}</div>
    ${docs.length ? `<div class="vc-list" data-doc-list>${docs.map(d => { const s = D.docStatus(d, ctx), canOpen = s.copy !== 'ninguna' && s.copy !== 'danada' || (!!d.folderPath && !!folder);
      return `<div class="vc-item vc-doc" data-doc="${esc(d.id)}" data-doc-copy="${s.copy}" data-doc-original="${s.original}" data-doc-backup="${s.backup}"><span class="vc-item__ic">${d.thumb ? `<img alt="" src="${blobUrl(d.thumb)}">` : icon(d.copyType === 'application/pdf' || /pdf/.test(d.originalType) ? 'report' : 'image')}</span>
      <span class="vc-item__body"><span class="vc-item__title">${esc(d.title)}</span><span class="vc-item__sub">${esc(D.docType(d.docType).label)} · ${fdt(d.createdAt)} · ${esc(D.DOC_MODES[d.mode] || d.mode)}${d.copySize ? ` · copia ${Math.round(d.copySize / 1024)} KB${d.copyType && d.originalType && d.copyType !== d.originalType ? ` (${esc(d.copyType.split('/')[1].toUpperCase())})` : ''}` : ''} · original ${esc(d.originalName || '')} ${Math.round((d.originalSize || 0) / 1024)} KB${d.warnings?.length ? ' · ' + esc(d.warnings.join(' ')) : ''}</span>${docTags(d, s)}</span>
      ${canOpen ? `<button class="vc-btn vc-btn--sm" type="button" data-doc-open="${esc(d.id)}">Abrir</button>` : ''}<button class="vc-icon-btn" type="button" data-doc-del="${esc(d.id)}" aria-label="Retirar documento">${icon('trash')}</button></div>`; }).join('')}</div>` : '<p class="vc-empty">Sin documentos adjuntos.</p>'}
    <details class="vc-docform-wrap" data-docform><summary class="vc-btn vc-btn--soft">${icon('plus')}Adjuntar documento</summary><div class="vc-form vc-docform">
      <div class="vc-grid2"><label class="vc-field"><span>Tipo de documento</span><select data-doc-type>${D.DOC_TYPES.map(t => `<option value="${t.id}" ${f.kind === 'solicitud' && t.id === 'reserva' ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
        <label class="vc-field"><span>Vincular a</span><select data-doc-res><option value="">El registro completo</option>${R.reservationsOf(f).map(r => `<option value="${esc(r.id)}">Reserva ${esc(r.number)}</option>`).join('')}</select></label></div>
      <label class="vc-field"><span>Título (opcional)</span><input data-doc-title placeholder="Ej.: Reserva 45120 firmada por bodega"></label>
      <div class="vc-seg vc-seg--wrap" role="group" aria-label="Dónde guardar" data-doc-modes>${Object.entries(D.DOC_MODES).map(([k, l]) => `<button type="button" data-doc-mode="${k}" aria-pressed="${k === 'app'}" ${k !== 'app' && !D.folderSupported() ? 'disabled title="Este navegador no permite carpetas locales"' : ''}>${esc(l)}</button>`).join('')}</div>
      <p class="vc-muted vc-small" data-folder-line>${D.folderSupported() ? (folder ? `Carpeta local de este usuario: <strong>${esc(folder.name)}</strong> <button class="vc-link" type="button" data-folder-pick>cambiar</button>`
        : `Sin carpeta local para este usuario. <button class="vc-link" type="button" data-folder-pick>Elegir carpeta</button>${legacy ? ` · <button class="vc-link" type="button" data-folder-legacy>Usar la carpeta elegida antes («${esc(legacy.name)}»)</button>` : ''}`)
        : 'Este navegador no permite elegir una carpeta local: se guarda una copia optimizada (150–500 KB por página) en la app.'}</p>
      <label class="vc-btn vc-btn--primary vc-file-btn">${icon('plus')}Elegir archivo<input type="file" accept="${D.ACCEPT}" data-doc-file hidden></label>
    </div></details></section>`;
}

/** Indicadores por documento: solo estados verificados (copia, original en carpeta, respaldo, procedencia, sincronización). */
function docTags(d, s = D.docStatus(d)) {
  return `<span class="vc-chips vc-doc__tags" data-doc-tags>${s.tags.map(t => `<span class="vc-tag ${TAG_TONE[t] ?? ''}" data-tag="${t}">${esc(D.DOC_LABELS[t])}</span>`).join('')}<span class="vc-tag vc-tag--reg" data-tag="sync" title="${esc(s.syncLabel)}">${esc(s.syncLabel)}</span></span>`;
}

/** HTML de las secciones (asíncrono por los documentos). */
export async function supportsHtml(f) {
  return `${f.kind === 'solicitud' ? reservationsHtml(f) : ''}${await documentsHtml(f)}`;
}

function reservationForm(f) {
  const items = R.itemsOf(f);
  return `${supplyHtml(f)}<div class="vc-form"><div class="vc-grid2"><label class="vc-field"><span>Número de reserva SIAGRI</span><input data-r-number inputmode="numeric" required></label><label class="vc-field"><span>Fecha</span><input type="date" data-r-date value="${civilToday()}"></label></div>
    <p class="vc-label">Cantidades reservadas</p>
    ${items.length ? items.map((i, n) => { const m = R.measureOf(i); return `<label class="vc-field vc-field--inline"><span>${esc(i.name || 'Concepto ' + (n + 1))}${m.quantity !== null ? ` <span class="vc-muted vc-small">(solicitado ${esc(qty(m.quantity, m.unit))})</span>` : ''}</span><input type="number" min="0" step="any" data-r-q="${n}" value="${m.quantity ?? ''}"><span class="vc-muted" data-r-unit-label>${esc(m.unit || '')}</span></label>`; }).join('')
      : `<div class="vc-grid2"><label class="vc-field"><span>Concepto</span><input data-r-name></label><label class="vc-field"><span>Cantidad</span><input type="number" min="0" step="any" data-r-q="0"></label></div><label class="vc-field"><span>Unidad</span><input data-r-unit></label>`}
    <label class="vc-field"><span>Nota (opcional)</span><input data-r-note></label>
    <div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-r-save>${icon('check')}Guardar reserva</button></div></div>`;
}
const reasonField = '<label class="vc-field"><span>Motivo de la corrección <span class="vc-muted vc-small">(obligatorio)</span></span><textarea rows="2" data-why></textarea></label>';
/** Corregir una reserva: sus conceptos y los solicitados que no tenía. Lo ya entregado es el mínimo. */
const fixLines = (res, f) => { const t = R.reservationTotals(res, f), own = t.map(x => ({code: x.code, name: x.name, unit: x.unit, value: x.reserved, min: x.delivered})), has = new Set(t.map(x => x.key));
  return [...own, ...R.requestSupply(f).filter(x => x.requested !== null && !has.has(x.key)).map(x => ({code: x.key.startsWith('c:') ? x.key.slice(2, x.key.lastIndexOf('|')) : null, name: x.name, unit: x.unit, value: '', min: 0}))]; };
const qtyInput = (x, n, hint, attrs = '') => `<label class="vc-field vc-field--inline"><span>${esc(x.name || x.code || 'Concepto')}${hint ? ` <span class="vc-muted vc-small">(${esc(hint)})</span>` : ''}</span><input type="number" min="0" step="any" data-fix-q="${n}" value="${x.value}" ${attrs}><span class="vc-muted">${esc(x.unit || '')}</span></label>`;
const fixForm = (head, lines, note, label) => `<div class="vc-form">${head}<p class="vc-label">${label}</p>${lines}<label class="vc-field"><span>Nota (opcional)</span><textarea rows="1" data-fix-note>${esc(note || '')}</textarea></label>${reasonField}
    <div class="vc-row-actions"><button class="vc-btn" type="button" data-close>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-fix-save>${icon('check')}Guardar corrección</button></div></div>`;
/** Pide el motivo de una anulación. Devuelve el texto o null. */
function askReason(title, text, ok) {
  return new Promise(resolve => {
    const s = sheet(`<div class="vc-form"><p>${esc(text)}</p><label class="vc-field"><span>Motivo <span class="vc-muted vc-small">(obligatorio)</span></span><textarea rows="2" data-why></textarea></label><div class="vc-row-actions"><button class="vc-btn" type="button" data-close>Cancelar</button><button class="vc-btn vc-btn--danger" type="button" data-why-ok>${esc(ok)}</button></div></div>`, {title, onClose: () => resolve(null)});
    s.body.addEventListener('click', e => { if (!e.target.closest('[data-why-ok]')) return; const t = $('[data-why]', s.body).value.trim(); if (!t) { toast('Escribí el motivo'); $('[data-why]', s.body).focus(); return; } s.dismiss(); resolve(t); });
  });
}
function deliveryForm(res, f) {
  const t = R.reservationTotals(res, f).filter(x => x.pending > 0);
  // El resumen de cantidades queda visible (fijo arriba) mientras se registra la entrega.
  return `<div class="vc-sticky-sum" data-delivery-summary><p class="vc-label">Reserva ${esc(res.number)} · ${esc(R.reservationState(res, f))}</p>${supplyHtml(f, {focus: new Set(t.map(x => x.key))})}</div><div class="vc-form"><label class="vc-field"><span>Fecha de entrega</span><input type="date" data-d-date value="${civilToday()}"></label>
    <p class="vc-label">Cantidades entregadas (pueden ser parciales)</p>
    ${t.map((x, n) => `<label class="vc-field vc-field--inline"><span>${esc(x.name || x.code)} <span class="vc-muted vc-small">(pendiente ${esc(qty(x.pending, x.unit))})</span></span><input type="number" min="0" step="any" max="${x.pending}" data-d-q="${n}" value="${x.pending}"><span class="vc-muted">${esc(x.unit)}</span></label>`).join('')}
    <label class="vc-field"><span>Nota (opcional)</span><input data-d-note placeholder="Ej.: retirado por el productor en bodega"></label>
    <div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-d-save>${icon('check')}Guardar entrega</button></div></div>`;
}

/** Hoja con borrador: si se recuperó, se avisa; «Descartar» la cierra y lo elimina. */
function withDraft(s, draft) {
  if (draft.restored) s.body.insertAdjacentHTML('afterbegin', draftNote(draft));
  draft.bind(s.body); bindDraftNote(s.body, draft, () => s.close());
}
/** Comportamiento de las secciones. `after` vuelve a pintar la vista. */
export function bindSupports(el, f, after) {
  let mode = 'app';
  const fixSheet = ({form, key, title, id, html, save}) => {
    const draft = openDraft({form, key, title: title + ' sin guardar', hash: '#/seguimiento/' + id}), s = sheet(html, {title, onClose: () => draft.leave()}); withDraft(s, draft);
    s.body.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-fix-save]'); if (!b) return; const g = q => $(q, s.body).value, why = g('[data-why]').trim();
      if (!why) { toast('Escribí el motivo de la corrección'); $('[data-why]', s.body).focus(); return; }
      await once(form + ':' + key, async () => { try { const r = await save(g, why); draft.done(); s.close(); toast(r ? 'Corrección guardada' : 'Sin cambios'); await after(); } catch (err) { toast(err.message, {kind: 'error', ms: 6000}); } }, b);
    });
  };
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-res-add]')) {
      const draft = openDraft({form: 'reserva', key: f.id, title: 'Reserva SIAGRI sin guardar', hash: '#/seguimiento/' + f.id});
      const s = sheet(reservationForm(f), {title: 'Nueva reserva SIAGRI', onClose: () => draft.leave()}); withDraft(s, draft);
      s.body.addEventListener('click', async ev => {
        if (!ev.target.closest('[data-r-save]')) return;
        const items = R.itemsOf(f), q = $$('[data-r-q]', s.body).map(i => i.value);
        const list = items.length ? items.map((i, n) => ({code: i.code, name: i.name, unit: R.measureOf(i).unit, quantity: q[n]})) : [{name: $('[data-r-name]', s.body).value.trim(), unit: $('[data-r-unit]', s.body).value.trim(), quantity: q[0]}];
        await once('reserva:' + f.id, async () => { try { const id = draft.rid('reserva'); draft.mark(); draft.flush(); await M.addReservation(f.id, {id, number: $('[data-r-number]', s.body).value, date: $('[data-r-date]', s.body).value, items: list, note: $('[data-r-note]', s.body).value}); draft.done(); s.close(); toast('Reserva registrada'); await after(); }
        catch (err) { toast(err.message, {kind: 'error'}); } }, ev.target.closest('[data-r-save]'));
      });
    }
    const da = e.target.closest('[data-del-add]');
    if (da) {
      const res = R.reservationsOf(f).find(r => r.id === da.dataset.delAdd), t = R.reservationTotals(res, f).filter(x => x.pending > 0);
      const draft = openDraft({form: 'entrega', key: res.id, title: `Entrega de la reserva ${res.number} sin guardar`, hash: '#/seguimiento/' + f.id});
      const s = sheet(deliveryForm(res, f), {title: `Entrega · reserva ${res.number}`, onClose: () => draft.leave()}); withDraft(s, draft);
      s.body.addEventListener('click', async ev => {
        if (!ev.target.closest('[data-d-save]')) return;
        const q = $$('[data-d-q]', s.body).map(i => i.value), items = t.map((x, n) => ({code: x.code, name: x.name, unit: x.unit, quantity: q[n]}));
        await once('entrega:' + res.id, async () => { try { const id = draft.rid('entrega'); draft.mark(); draft.flush(); await M.addDelivery(f.id, res.id, {id, date: $('[data-d-date]', s.body).value, items, note: $('[data-d-note]', s.body).value}); draft.done(); s.close(); toast('Entrega registrada'); await after(); }
        catch (err) { toast(err.message, {kind: 'error'}); } }, ev.target.closest('[data-d-save]'));
      });
    }
    const an = e.target.closest('[data-res-annul]');
    if (an) {
      const res = R.reservationsOf(f).find(r => r.id === an.dataset.resAnnul), n = (res?.deliveries || []).filter(d => !d.removedAt).length;
      const why = await askReason('Anular la reserva ' + (res?.number || ''), n ? `Tiene ${n} entrega${n === 1 ? '' : 's'} registrada${n === 1 ? '' : 's'}, que también deja${n === 1 ? '' : 'n'} de contar. La reserva queda a la vista como anulada.` : 'Deja de contar en la solicitud y queda a la vista como anulada.', 'Anular reserva'); if (!why) return;
      await once('anular:' + an.dataset.resAnnul, async () => { try { await M.annulReservation(f.id, an.dataset.resAnnul, why); toast('Reserva anulada (queda en el historial)'); await after(); } catch (err) { toast(err.message, {kind: 'error'}); } }, an);
    }
    const bk = e.target.closest('[data-res-back],[data-dlv-back]');
    if (bk) { const res = bk.dataset.resBack; await once('reponer:' + (res || bk.dataset.dlvBack), async () => { try { if (res) await M.restoreReservation(f.id, res); else await M.restoreDelivery(f.id, bk.dataset.of, bk.dataset.dlvBack); toast(res ? 'La reserva vuelve a contar' : 'La entrega vuelve a contar'); await after(); } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); } }, bk); return; }
    const re = e.target.closest('[data-res-edit]');
    if (re) {
      const res = R.reservationsOf(f).find(r => r.id === re.dataset.resEdit), lines = fixLines(res, f);
      fixSheet({form: 'corregir-reserva', key: res.id, title: `Corregir reserva ${res.number}`, id: f.id,
        html: fixForm(`<div class="vc-grid2"><label class="vc-field"><span>Número de reserva SIAGRI</span><input data-fix-number inputmode="numeric" value="${esc(res.number)}"></label><label class="vc-field"><span>Fecha</span><input type="date" data-fix-date value="${esc(res.date)}"></label></div>`, lines.map((x, n) => qtyInput(x, n, x.min ? `ya entregado ${qty(x.min, x.unit)}` : '')).join(''), res.note, 'Cantidades reservadas'),
        save: (g, why) => M.editReservation(f.id, res.id, {number: g('[data-fix-number]'), date: g('[data-fix-date]'), items: lines.map((x, n) => ({code: x.code, name: x.name, unit: x.unit, quantity: g(`[data-fix-q="${n}"]`)})), note: g('[data-fix-note]')}, why)});
    }
    const de = e.target.closest('[data-dlv-edit]'), dn = e.target.closest('[data-dlv-annul]');
    if (de || dn) {
      const b = de || dn, res = R.reservationsOf(f).find(r => r.id === b.dataset.of), del = res.deliveries.find(d => d.id === (b.dataset.dlvEdit || b.dataset.dlvAnnul));
      if (dn) {
        const why = await askReason('Anular entrega', `Entrega del ${fdate(del.date)} de la reserva ${res.number}. Deja de contar y lo entregado vuelve a quedar pendiente.`, 'Anular entrega'); if (!why) return;
        await once('anular:' + del.id, async () => { try { await M.annulDelivery(f.id, res.id, del.id, why); toast('Entrega anulada (queda en el historial)'); await after(); } catch (err) { toast(err.message, {kind: 'error'}); } }, dn); return;
      }
      const rest = R.reservationTotals({...res, deliveries: res.deliveries.filter(d => d.id !== del.id)}, f), mine = new Map(R.reservationTotals({...res, deliveries: [del]}, f).map(x => [x.key, x.delivered]));
      const lines = rest.filter(x => x.pending > 0 || mine.get(x.key)).map(x => ({code: x.code, name: x.name, unit: x.unit, value: mine.get(x.key) || '', max: x.pending}));
      fixSheet({form: 'corregir-entrega', key: del.id, title: `Corregir entrega · reserva ${res.number}`, id: f.id,
        html: fixForm(`<label class="vc-field"><span>Fecha de entrega</span><input type="date" data-fix-date value="${esc(del.date)}"></label>`, lines.map((x, n) => qtyInput(x, n, `hasta ${qty(x.max, x.unit)}`, `max="${x.max}"`)).join(''), del.note, 'Cantidades entregadas'),
        save: (g, why) => M.editDelivery(f.id, res.id, del.id, {date: g('[data-fix-date]'), items: lines.map((x, n) => ({code: x.code, name: x.name, unit: x.unit, quantity: g(`[data-fix-q="${n}"]`)})), note: g('[data-fix-note]')}, why)});
    }
    const md = e.target.closest('[data-doc-mode]');
    if (md && !md.disabled) { mode = md.dataset.docMode; for (const b of $$('[data-doc-mode]', el)) b.setAttribute('aria-pressed', String(b === md)); }
    if (e.target.closest('[data-folder-pick]')) { try { await D.chooseFolder(); toast('Carpeta local configurada para este usuario'); await after(); } catch (err) { if (err.name !== 'AbortError') toast(err.message, {kind: 'error'}); } }
    if (e.target.closest('[data-folder-legacy]')) { try { await D.adoptLegacyFolder(); toast('Carpeta anterior vinculada a este usuario. Los originales se comprueban por SHA-256 al abrirlos.'); await after(); } catch (err) { toast(err.message, {kind: 'error'}); } }
    const op = e.target.closest('[data-doc-open]');
    if (op) {
      try {
        // Siempre verificado: SHA de la copia, o existencia y SHA del original en la carpeta de este equipo.
        const d = await store.get('documents', op.dataset.docOpen), {file, name, source} = await D.openDocument(d), url = URL.createObjectURL(file);
        const note = source === 'copia' && d.copyType !== d.originalType ? `<p class="vc-muted vc-small">Copia optimizada (${esc((d.copyType || '').split('/')[1] || '')}) de «${esc(d.originalName)}». Se descarga como «${esc(name)}».</p>` : '';
        if (/^image\//.test(file.type)) sheet(`<img src="${url}" alt="${esc(d.title)}" data-doc-preview style="width:100%;border-radius:10px;border:1px solid var(--line)">${note}<div class="vc-row-actions"><button class="vc-btn" type="button" data-dl>${icon('download')}Descargar</button></div>`, {title: d.title, wide: true, onClose: () => URL.revokeObjectURL(url)}).body.addEventListener('click', ev => { if (ev.target.closest('[data-dl]')) download(file, name); });
        else { download(file, name); setTimeout(() => URL.revokeObjectURL(url), 60000); }
        await after();
      } catch (err) { toast(err.message, {kind: 'error'}); await after(); }
    }
    const dd = e.target.closest('[data-doc-del]');
    if (dd) { const id = dd.dataset.docDel; await D.removeDocument(id, await store.getSetting('author', '')); toast('Documento retirado', {actions: [{label: 'Deshacer', run: async () => { await D.restoreDocument(id); await after(); }}]}); await after(); }
  });
  el.addEventListener('change', async e => {
    if (!e.target.matches('[data-doc-file]')) return;
    const file = e.target.files?.[0]; if (!file) return;
    document.body.setAttribute('aria-busy', 'true');
    try {
      const resId = $('[data-doc-res]', el)?.value || null;
      const doc = await D.addDocument(file, {recordStore: 'followups', recordId: f.id, reservationId: resId, docTypeId: $('[data-doc-type]', el).value, title: $('[data-doc-title]', el).value, mode,
        producer: f.producer || (f.producerCode ? {code: f.producerCode, name: f.producerName} : null), author: await store.getSetting('author', '')});
      toast(`Documento guardado${doc.copySize ? ` · copia de ${Math.round(doc.copySize / 1024)} KB` : ''}${doc.folderPath ? ' · original en la carpeta local' : ''}`); await after();
    } catch (err) { toast(err.message, {kind: 'error'}); } finally { document.body.removeAttribute('aria-busy'); e.target.value = ''; }
  });
}
