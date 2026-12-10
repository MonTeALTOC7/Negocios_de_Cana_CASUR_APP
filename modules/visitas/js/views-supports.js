/* Reservas, entregas SIAGRI y soportes documentales de un registro (solicitud, atención, recomendación, compromiso).
   Registro MANUAL: no hay integración automática con SIAGRI. Solicitud, reserva, entrega y ejecución agronómica
   son datos distintos; el estado de cada reserva se calcula con sus entregas. */
import {$, $$, esc, fdate, fdt, toast, sheet, download, blobUrl} from './ui.js';
import {icon} from './icons.js';
import * as M from './model.js';
import * as R from './rules.js';
import * as D from './documents.js';
import * as store from './store.js';

const qty = (n, u) => `${Number(n).toLocaleString('es-NI', {maximumFractionDigits: 3})} ${u || ''}`.trim();
const resTone = s => s === 'Entregada' ? 'vc-tag--ok' : s === 'Anulada' ? '' : 'vc-tag--warn';

function reservationsHtml(f) {
  const list = R.reservationsOf(f), supply = R.requestSupply(f);
  return `<section class="vc-card" data-res-card><div class="vc-card__head"><h2>${icon('archive')}Reservas y entregas SIAGRI</h2><span class="vc-tag" data-res-sync title="Las reservas y entregas son datos de la solicitud: se sincronizan con ella. Sus documentos adjuntos, no.">Datos de la solicitud</span><button class="vc-btn vc-btn--sm" type="button" data-res-add>${icon('plus')}Reserva</button></div>
    <p class="vc-muted vc-small">Registro manual de los números de SIAGRI (sin integración automática). Una solicitud puede tener varias reservas y cada reserva varias entregas parciales. La entrega no implica que la labor se haya ejecutado.</p>
    ${supply.length && list.length ? `<table class="vc-table vc-table--compact" data-supply><thead><tr><th>Concepto</th><th>Solicitado</th><th>Reservado</th><th>Entregado</th></tr></thead><tbody>${supply.map(s => `<tr><td>${esc(s.name || '—')}</td><td>${s.requested ? esc(qty(s.requested, s.unit)) : '—'}</td><td>${esc(qty(s.reserved, s.unit))}</td><td>${esc(qty(s.delivered, s.unit))}</td></tr>`).join('')}</tbody></table>` : ''}
    ${list.length ? `<div class="vc-list" data-res-list>${list.map(r => { const st = R.reservationState(r), t = R.reservationTotals(r);
      return `<div class="vc-res" data-res="${esc(r.id)}"><div class="vc-res__head"><strong>Reserva ${esc(r.number)}</strong><span class="vc-tag ${resTone(st)}" data-res-state>${esc(st)}</span><span class="vc-muted vc-small">${fdate(r.date)}${r.by ? ' · ' + esc(r.by) : ''}</span></div>
        <ul class="vc-res__items">${t.map(x => `<li>${esc(x.name || x.code || 'Concepto')}: reservado ${esc(qty(x.reserved, x.unit))} · entregado ${esc(qty(x.delivered, x.unit))}${x.pending ? ` · <strong>pendiente ${esc(qty(x.pending, x.unit))}</strong>` : ''}</li>`).join('')}</ul>
        ${(r.deliveries || []).length ? `<ol class="vc-history">${r.deliveries.map(d => `<li><span>${fdate(d.date)}</span><strong>Entrega</strong><em>${esc(d.items.map(i => `${qty(i.quantity, i.unit)} ${i.name}`).join(', '))}${d.note ? ' · ' + esc(d.note) : ''}</em></li>`).join('')}</ol>` : ''}
        ${r.annulledAt ? `<p class="vc-muted vc-small">Anulada el ${fdate(r.annulledAt)}: ${esc(r.annulNote || '')}</p>` : `<div class="vc-row-actions vc-row-actions--start">${st !== 'Entregada' ? `<button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-del-add="${esc(r.id)}">${icon('check')}Registrar entrega</button>` : ''}<button class="vc-btn vc-btn--sm" type="button" data-res-annul="${esc(r.id)}">Anular</button></div>`}
      </div>`; }).join('')}</div>` : '<p class="vc-empty">Sin reservas registradas.</p>'}</section>`;
}

async function documentsHtml(f) {
  const docs = await D.documentsOf('followups', f.id), folder = await D.folderHandle().catch(() => null);
  const sum = D.docsSummary(docs), syncCls = sum.sync === 'sincronizado' ? 'ok' : sum.sync === 'error' ? 'err' : 'warn';
  return `<section class="vc-card" data-docs-card><div class="vc-card__head"><h2>${icon('folder')}Soportes documentales</h2><span class="vc-muted vc-small">${docs.length} documento${docs.length === 1 ? '' : 's'}</span></div>
    <div class="vc-chips vc-docstate" data-doc-state aria-label="Almacenamiento de los documentos">${sum.local ? `<span class="vc-chip vc-chip--ghost" data-doc-chip="local">${icon('check')}Disponible en este equipo${sum.local < sum.count ? ` (${sum.local} de ${sum.count})` : ''}</span>` : ''}<span class="vc-chip vc-chip--${syncCls}" data-doc-chip="sync" data-doc-sync="${sum.sync}">${icon('sync')}${esc(sum.sync === 'mixto' ? 'Sincronización documental parcial' : D.DOC_SYNC_LABELS[sum.sync])}</span>${sum.inBackup ? `<span class="vc-chip vc-chip--ghost" data-doc-chip="zip">${icon('archive')}En respaldo ZIP${sum.inBackup < sum.count ? ` (${sum.inBackup} de ${sum.count})` : ''}</span>` : ''}${sum.inFolder ? `<span class="vc-chip vc-chip--ghost" data-doc-chip="folder">${icon('folder')}Original en carpeta local${sum.inFolder < sum.count ? ` (${sum.inFolder})` : ''}</span>` : ''}</div>
    ${docs.length ? `<div class="vc-list" data-doc-list>${docs.map(d => `<div class="vc-item vc-doc" data-doc="${esc(d.id)}"><span class="vc-item__ic">${d.thumb ? `<img alt="" src="${blobUrl(d.thumb)}">` : icon(d.copyType === 'application/pdf' || /pdf/.test(d.originalType) ? 'report' : 'image')}</span>
      <span class="vc-item__body"><span class="vc-item__title">${esc(d.title)}</span><span class="vc-item__sub">${esc(D.docType(d.docType).label)} · ${fdt(d.createdAt)} · ${esc(D.DOC_MODES[d.mode] || d.mode)}${d.copySize ? ' · copia ' + Math.round(d.copySize / 1024) + ' KB' : ''} · original ${Math.round(d.originalSize / 1024)} KB${d.folderPath ? ' · ' + esc(d.folderPath) : ''}${d.warnings?.length ? ' · ' + esc(d.warnings.join(' ')) : ''}</span>${docTags(d)}</span>
      <button class="vc-btn vc-btn--sm" type="button" data-doc-open="${esc(d.id)}">Abrir</button><button class="vc-icon-btn" type="button" data-doc-del="${esc(d.id)}" aria-label="Retirar documento">${icon('trash')}</button></div>`).join('')}</div>` : '<p class="vc-empty">Sin documentos adjuntos.</p>'}
    <div class="vc-form vc-docform">
      <div class="vc-grid2"><label class="vc-field"><span>Tipo de documento</span><select data-doc-type>${D.DOC_TYPES.map(t => `<option value="${t.id}" ${f.kind === 'solicitud' && t.id === 'reserva' ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
        <label class="vc-field"><span>Vincular a</span><select data-doc-res><option value="">El registro completo</option>${R.reservationsOf(f).map(r => `<option value="${esc(r.id)}">Reserva ${esc(r.number)}</option>`).join('')}</select></label></div>
      <label class="vc-field"><span>Título (opcional)</span><input data-doc-title placeholder="Ej.: Reserva 45120 firmada por bodega"></label>
      <div class="vc-seg vc-seg--wrap" role="group" aria-label="Dónde guardar" data-doc-modes>${Object.entries(D.DOC_MODES).map(([k, l]) => `<button type="button" data-doc-mode="${k}" aria-pressed="${k === 'app'}" ${k !== 'app' && !D.folderSupported() ? 'disabled title="Este navegador no permite carpetas locales"' : ''}>${esc(l)}</button>`).join('')}</div>
      <p class="vc-muted vc-small" data-folder-line>${D.folderSupported() ? (folder ? `Carpeta local: <strong>${esc(folder.name)}</strong> <button class="vc-link" type="button" data-folder-pick>cambiar</button>` : `Sin carpeta local. <button class="vc-link" type="button" data-folder-pick>Elegir carpeta</button>`) : 'Este navegador no permite elegir una carpeta local: se guarda una copia optimizada (150–500 KB por página) en la app.'}</p>
      <label class="vc-btn vc-btn--primary vc-file-btn">${icon('plus')}Adjuntar documento<input type="file" accept="${D.ACCEPT}" data-doc-file hidden></label>
    </div></section>`;
}

/** Indicadores por documento: en este equipo, respaldo ZIP (solo con copia en la app), carpeta y sincronización documental. */
function docTags(d) {
  const s = D.docStatus(d);
  return `<span class="vc-chips vc-doc__tags" data-doc-tags><span class="vc-tag" data-tag="local">En este equipo</span>${s.inBackup ? '<span class="vc-tag" data-tag="zip">ZIP</span>' : '<span class="vc-tag" data-tag="zip-meta" title="El respaldo ZIP guarda la ficha; el original queda en la carpeta">ZIP: solo ficha</span>'}${s.inFolder ? '<span class="vc-tag" data-tag="folder">Carpeta</span>' : ''}<span class="vc-tag vc-tag--reg" data-tag="sync" title="${esc(s.syncLabel)}">${s.sync === 'no-habilitada' ? 'Sin sincronización documental' : esc(s.syncLabel)}</span></span>`;
}

/** HTML de las secciones (asíncrono por los documentos). */
export async function supportsHtml(f) {
  return `${f.kind === 'solicitud' ? reservationsHtml(f) : ''}${await documentsHtml(f)}`;
}

function reservationForm(f) {
  const items = R.itemsOf(f);
  return `<div class="vc-form"><div class="vc-grid2"><label class="vc-field"><span>Número de reserva SIAGRI</span><input data-r-number inputmode="numeric" required></label><label class="vc-field"><span>Fecha</span><input type="date" data-r-date value="${new Date().toISOString().slice(0, 10)}"></label></div>
    <p class="vc-label">Cantidades reservadas</p>
    ${items.length ? items.map((i, n) => `<label class="vc-field vc-field--inline"><span>${esc(i.name || 'Concepto ' + (n + 1))}${i.quantity ? ` <span class="vc-muted vc-small">(solicitado ${esc(qty(i.quantity, i.unit))})</span>` : ''}</span><input type="number" min="0" step="any" data-r-q="${n}" value="${i.quantity ?? ''}"><span class="vc-muted">${esc(i.unit || '')}</span></label>`).join('')
      : `<div class="vc-grid2"><label class="vc-field"><span>Concepto</span><input data-r-name></label><label class="vc-field"><span>Cantidad</span><input type="number" min="0" step="any" data-r-q="0"></label></div><label class="vc-field"><span>Unidad</span><input data-r-unit></label>`}
    <label class="vc-field"><span>Nota (opcional)</span><input data-r-note></label>
    <div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-r-save>${icon('check')}Guardar reserva</button></div></div>`;
}
function deliveryForm(res) {
  const t = R.reservationTotals(res).filter(x => x.pending > 0);
  return `<div class="vc-form"><label class="vc-field"><span>Fecha de entrega</span><input type="date" data-d-date value="${new Date().toISOString().slice(0, 10)}"></label>
    <p class="vc-label">Cantidades entregadas (pueden ser parciales)</p>
    ${t.map((x, n) => `<label class="vc-field vc-field--inline"><span>${esc(x.name || x.code)} <span class="vc-muted vc-small">(pendiente ${esc(qty(x.pending, x.unit))})</span></span><input type="number" min="0" step="any" max="${x.pending}" data-d-q="${n}" value="${x.pending}"><span class="vc-muted">${esc(x.unit)}</span></label>`).join('')}
    <label class="vc-field"><span>Nota (opcional)</span><input data-d-note placeholder="Ej.: retirado por el productor en bodega"></label>
    <div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-d-save>${icon('check')}Guardar entrega</button></div></div>`;
}

/** Comportamiento de las secciones. `after` vuelve a pintar la vista. */
export function bindSupports(el, f, after) {
  let mode = 'app';
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-res-add]')) {
      const s = sheet(reservationForm(f), {title: 'Nueva reserva SIAGRI'});
      s.body.addEventListener('click', async ev => {
        if (!ev.target.closest('[data-r-save]')) return;
        const items = R.itemsOf(f), q = $$('[data-r-q]', s.body).map(i => i.value);
        const list = items.length ? items.map((i, n) => ({code: i.code, name: i.name, unit: i.unit, quantity: q[n]})) : [{name: $('[data-r-name]', s.body).value.trim(), unit: $('[data-r-unit]', s.body).value.trim(), quantity: q[0]}];
        try { await M.addReservation(f.id, {number: $('[data-r-number]', s.body).value, date: $('[data-r-date]', s.body).value, items: list, note: $('[data-r-note]', s.body).value}); s.close(); toast('Reserva registrada'); await after(); }
        catch (err) { toast(err.message, {kind: 'error'}); }
      });
    }
    const da = e.target.closest('[data-del-add]');
    if (da) {
      const res = R.reservationsOf(f).find(r => r.id === da.dataset.delAdd), t = R.reservationTotals(res).filter(x => x.pending > 0);
      const s = sheet(deliveryForm(res), {title: `Entrega · reserva ${res.number}`});
      s.body.addEventListener('click', async ev => {
        if (!ev.target.closest('[data-d-save]')) return;
        const q = $$('[data-d-q]', s.body).map(i => i.value), items = t.map((x, n) => ({code: x.code, name: x.name, unit: x.unit, quantity: q[n]}));
        try { await M.addDelivery(f.id, res.id, {date: $('[data-d-date]', s.body).value, items, note: $('[data-d-note]', s.body).value}); s.close(); toast('Entrega registrada'); await after(); }
        catch (err) { toast(err.message, {kind: 'error'}); }
      });
    }
    const an = e.target.closest('[data-res-annul]');
    if (an) {
      const why = prompt('Motivo de la anulación de la reserva:'); if (!why) return;
      try { await M.annulReservation(f.id, an.dataset.resAnnul, why); toast('Reserva anulada (queda en el historial)'); await after(); } catch (err) { toast(err.message, {kind: 'error'}); }
    }
    const md = e.target.closest('[data-doc-mode]');
    if (md && !md.disabled) { mode = md.dataset.docMode; for (const b of $$('[data-doc-mode]', el)) b.setAttribute('aria-pressed', String(b === md)); }
    if (e.target.closest('[data-folder-pick]')) { try { await D.chooseFolder(); toast('Carpeta local configurada'); await after(); } catch (err) { if (err.name !== 'AbortError') toast(err.message, {kind: 'error'}); } }
    const op = e.target.closest('[data-doc-open]');
    if (op) {
      try {
        const d = await store.get('documents', op.dataset.docOpen), file = await D.documentFile(d), url = URL.createObjectURL(file);
        if (/^image\//.test(file.type)) sheet(`<img src="${url}" alt="${esc(d.title)}" data-doc-preview style="width:100%;border-radius:10px;border:1px solid var(--line)"><div class="vc-row-actions"><button class="vc-btn" type="button" data-dl>${icon('download')}Descargar</button></div>`, {title: d.title, wide: true, onClose: () => URL.revokeObjectURL(url)}).body.addEventListener('click', ev => { if (ev.target.closest('[data-dl]')) download(file, d.originalName); });
        else { download(file, d.originalName); setTimeout(() => URL.revokeObjectURL(url), 60000); }
      } catch (err) { toast(err.message, {kind: 'error'}); }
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
