/* Comunicar al productor (UX05 F3.3): ficha en PDF, fotos etiquetadas y mensaje, listos ANTES del toque de compartir.
   La aplicación prepara; la persona elige a quién y envía. Compartir no prueba que el mensaje llegó: la constancia solo
   se guarda si la persona responde que sí. Preparar no usa la red ni crea registros. */
import {$, $$, esc, toast, sheet, askBox, download, fdate, fdt} from './ui.js';
import {icon} from './icons.js';
import {once} from './drafts.js';
import * as store from './store.js';
import * as M from './model.js';
import * as R from './rules.js';
import {maestro} from './maestro.js';
import {copyText} from './texts.js';
import {labelFor} from './label-source.js';
import {photoName} from './views-label.js';
import {MAX_PHOTOS, applyOptions, blockTitle, changedSince, fichaContent, fichaName, lastCommunication, messageText, recText, signatureLines} from './ficha-data.js';
import {buildFicha, paintPage} from './ficha.js';
import {copyNote, originalsFirst} from './views-cloud.js';

const kb = n => n >= 1048576 ? `${(n / 1048576).toLocaleString('es-NI', {maximumFractionDigits: 1})} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
export const VIAS = ['WhatsApp', 'En persona', 'Llamada', 'Otro medio'];
const MODES = [['ficha', 'Ficha PDF'], ['fotos', 'Fotos'], ['ambas', 'Ficha y fotos'], ['texto', 'Solo mensaje']];

/** Constancia de una recomendación: la última comunicación y si se editó después. */
export function communicationHtml(f) {
  const c = lastCommunication(f), n = (f.communications || []).length;
  return `<div class="vc-note ${c && changedSince(f) ? 'vc-note--warn' : ''}" data-communication>${icon(c ? 'check' : 'info')}<span>${c ? `<b>Comunicada al productor</b> el ${fdt(c.at)} · ${esc(c.via)}${c.by ? ' · ' + esc(c.by) : ''}${n > 1 ? ` · ${n} veces` : ''}${changedSince(f) ? '<br><b data-comm-changed>Cambió después de comunicarla:</b> el productor tiene la versión anterior.' : ''}` : 'Sin constancia de haberla comunicado al productor.'}</span></div>`;
}
/** Pregunta y guarda la constancia. `recs`: [{id, text}] tal como se comunicaron. Devuelve true si se guardó. */
export async function askCommunicated(recs, {after = null, edited = false} = {}) {
  if (!recs.length) return false;
  const via = await askBox(`<p>${recs.length > 1 ? `Vale para las ${recs.length} recomendaciones que incluiste.` : 'Queda la fecha y qué versión recibió.'} La aplicación no puede saber si el mensaje llegó.</p>${edited ? '<p data-ask-edited>Cambiaste el mensaje: la constancia guarda la recomendación registrada, no el mensaje editado.</p>' : ''}`, [...VIAS.map(v => ({id: v, label: v === 'En persona' || v === 'Llamada' ? `Sí, ${v === 'Llamada' ? 'por llamada' : 'en persona'}` : v === 'WhatsApp' ? 'Sí, por WhatsApp' : 'Sí, por otro medio'})), {id: 'no', label: 'Todavía no'}], {title: '¿Se lo comunicaste al productor?'});
  if (!via || via === 'no') return false;
  try { await M.recordCommunication(recs, via); } catch (e) { toast('No se pudo guardar la constancia: ' + e.message, {kind: 'error'}); return false; }
  toast(recs.length > 1 ? `Constancia guardada en ${recs.length} recomendaciones` : 'Constancia guardada'); await after?.(); return true;
}

/** target: {store: 'findings'|'followups'|'visits', id}. */
export async function openShare(target, {after = null} = {}) {
  let base, data, reader = null, sign, author;
  try {
    base = await M.getLive(target.store, target.id); [data, author, sign] = await Promise.all([M.allData(), M.author(), store.getSetting('signature', null)]); ({reader} = await maestro().catch(() => ({reader: null})));
    if (!M.producerOf(base) && !base.producerCode) throw Error('Indicá primero la hacienda y la suerte: la ficha lleva el nombre del productor.');
  } catch (e) { toast(e.message, {kind: 'error'}); return; }
  const visit = target.store === 'visits' ? base : base.visitId ? data.visits.find(v => v.id === base.visitId) || null : null;
  const recordOf = key => key ? (visit && M.recordOf(visit, key)) || reader?.byKey(key) || null : null;
  const content = fichaContent({[{findings: 'finding', followups: 'followup', visits: 'visit'}[target.store]]: base}, data, {recordOf});
  const use = await originalsFirst(content.blocks.flatMap(b => b.photos), {what: 'Enviar'}); if (!use) return;
  const byId = new Map(use.map(p => [p.id, p])); for (const b of content.blocks) b.photos = b.photos.filter(p => byId.has(p.id)).map(p => byId.get(p.id));
  const photos = content.blocks.flatMap(b => b.photos), opts = {diagnostico: true, cultivo: false, mapa: false, noPhotos: new Set(content.blocks.flatMap(b => b.photos.slice(MAX_PHOTOS).map(p => p.id))), noRecs: new Set()};
  let mode = 'ficha', ready = null, turn = 0, timer = null, alive = true, edited = false, urls = [];
  const lines = signatureLines(sign, author), has = {diagnostico: content.blocks.some(b => b.texts.some(t => t.id === 'diagnostico' && t.text)), cultivo: content.blocks.some(b => b.record), mapa: !!reader && !!content.producer?.code};
  if (!applyOptions(content, opts).blocks.length) { toast('Todavía no hay nada para comunicar: agregá una observación, una recomendación o una foto.', {kind: 'error'}); return; }
  for (const p of photos) urls.push([p.id, URL.createObjectURL(p.thumb || p.blob)]);
  const s = sheet(`<div class="vc-share" data-share-screen>
      <div class="vc-seg vc-seg--wrap" role="group" aria-label="Qué se comparte">${MODES.filter(([id]) => photos.length || !['fotos', 'ambas'].includes(id)).map(([id, l]) => `<button type="button" data-mode="${id}" aria-pressed="${id === mode}">${l}</button>`).join('')}</div>
      ${copyNote(photos)}<div class="vc-share__pages" data-pages aria-label="Vista previa de la ficha"></div><p class="vc-note vc-note--warn" data-share-warn hidden></p>
      ${content.recs.length > 1 ? `<fieldset class="vc-lab__recs"><legend class="vc-label">Recomendaciones que lleva</legend>${content.recs.map(r => `<label class="vc-check"><input type="checkbox" data-rec-on="${esc(r.id)}" checked><span>${esc(r.text)}</span></label>`).join('')}</fieldset>` : ''}
      ${photos.length ? `<p class="vc-label">Fotos${content.blocks.length > 1 ? ` (hasta ${MAX_PHOTOS} por registro)` : ` (hasta ${MAX_PHOTOS})`}</p><div class="vc-share__photos">${photos.map((p, i) => `<label><input type="checkbox" data-photo-on="${esc(p.id)}" ${opts.noPhotos.has(p.id) ? '' : 'checked'} aria-label="Foto ${i + 1}"><img alt="" src="${urls[i][1]}"></label>`).join('')}</div>` : ''}
      <div class="vc-lab__data" role="group" aria-label="Datos de la ficha">${[['diagnostico', 'Diagnóstico'], ['cultivo', 'Datos del cultivo'], ['mapa', 'Mapa de la finca']].filter(([k]) => has[k]).map(([k, l]) => `<label class="vc-lab__item"><input type="checkbox" data-opt="${k}" ${opts[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <label class="vc-field"><span>Mensaje</span><textarea rows="7" data-message data-no-draft></textarea></label>
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn" type="button" data-sh="copy">${icon('clipboard')}Copiar mensaje</button><button class="vc-link" type="button" data-sh="reset" hidden>Volver al texto registrado</button></div>
      <p class="vc-muted vc-small">Cambiar el mensaje no cambia lo registrado. Algunas aplicaciones no reciben el texto junto con un archivo: por eso podés copiarlo.</p>
      ${content.recs.length ? `<button class="vc-link" type="button" data-sh="told">Ya se lo comuniqué: guardar constancia</button>` : ''}
      <div class="vc-lab__bar"><button class="vc-btn" type="button" data-sh="download">${icon('download')}Descargar</button><button class="vc-btn vc-btn--primary" type="button" data-sh="share">${icon('share')}<span data-share-label>Preparando…</span></button></div></div>`,
    {title: 'Comunicar al productor', wide: true, onClose: () => { alive = false; turn++; clearTimeout(timer); urls.forEach(([, u]) => URL.revokeObjectURL(u)); }});
  s.host.classList.add('vc-sheet--lab');
  const now = () => applyOptions(content, opts), msg = $('[data-message]', s.body), told = c => c.recs.map(r => ({id: r.id, text: recText(r)})), warn = t => { const w = $('[data-share-warn]', s.body); w.hidden = !t; w.textContent = t || ''; };
  const paintLabel = () => { const l = $('[data-share-label]', s.body), total = ready?.files.reduce((n, f) => n + f.size, 0); if (l) l.textContent = !ready ? 'Preparando…' : mode === 'texto' ? 'Compartir mensaje' : `Compartir · ${kb(total)}`; $$('[data-sh="share"],[data-sh="download"]', s.body).forEach(b => { b.disabled = !ready || (b.dataset.sh === 'download' && !ready.files.length); }); $('[data-share-screen]', s.body).dataset.ready = ready ? mode : ''; };
  function prepare(ms = 0) {
    clearTimeout(timer); const mine = ++turn, c = now(); ready = null; paintLabel(); if (!edited) msg.value = messageText(c, {sign: lines});
    timer = setTimeout(async () => {
      try {
        const files = [], notes = [], box = $('[data-pages]', s.body), wantFicha = ['ficha', 'ambas'].includes(mode), wantPics = ['fotos', 'ambas'].includes(mode); warn('');
        if (wantFicha && !c.blocks.length) { warn('Elegí al menos un texto, una recomendación o una foto.'); box.innerHTML = ''; return; }
        box.hidden = !wantFicha;
        if (wantFicha) {
          const map = opts.mapa && reader ? reader.lotsOf(content.producer.code).filter(r => r.state?.presence !== 'absent').map(r => ({code: r.identity.lotCode, lot: r.identity.lot})) : [];
          const f = await buildFicha(c, {sign: lines, map}); if (mine !== turn || !alive) return;
          box.replaceChildren(...f.pages.map((p, i) => { const cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `Página ${i + 1} de ${f.pages.length}`); paintPage(cv, p); return cv; }));
          if (f.lost) notes.push(f.lost > 1 ? `${f.lost} fotos no se pudieron leer y no están en la ficha.` : 'Una foto no se pudo leer y no está en la ficha.');
          if (opts.mapa && (f.noMap || !map.length)) notes.push('El mapa de esta finca no está disponible: la ficha sale sin él.');
          files.push(new File([f.blob], fichaName(content), {type: 'application/pdf'}));
        }
        if (wantPics) for (const b of c.blocks) for (const p of b.photos) {
          const img = await labelFor(p, {variant: 'productor', size: 'liviana', rec: b.recs.length === 1 ? b.recs[0] : null, needsChoice: false}); if (mine !== turn || !alive) return;
          files.push(new File([img], photoName(p, '_etiquetada.jpg'), {type: img.type}));
        }
        if (mine !== turn || !alive) return;
        if (wantPics && !files.length) { warn('No hay fotos elegidas.'); return; }
        ready = {files, told: told(c)}; paintLabel();
        if (mode !== 'texto' && !navigator.canShare?.({files})) notes.unshift('Este teléfono no permite compartir estos archivos desde la aplicación. Descargalos, copiá el mensaje y adjuntalos vos.');
        if (wantPics && c.blocks.some(b => b.recs.length > 1 && b.photos.length)) notes.push('Hay varias recomendaciones: las fotos salen sin ninguna. Todas van en el mensaje' + (wantFicha ? ' y en la ficha.' : '.'));
        warn(notes.join(' '));
      } catch (e) { if (mine === turn && alive) { warn('No se pudo preparar: ' + e.message + ' Podés copiar el mensaje.'); } }
    }, ms);
  }
  s.body.addEventListener('input', e => { if (e.target === msg) { edited = true; $('[data-sh="reset"]', s.body).hidden = false; } });
  s.body.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.opt) opts[t.dataset.opt] = t.checked;
    else if (t.dataset.recOn) opts.noRecs[t.checked ? 'delete' : 'add'](t.dataset.recOn);
    else if (t.dataset.photoOn) {
      const block = content.blocks.find(b => b.photos.some(p => p.id === t.dataset.photoOn));
      if (t.checked && block.photos.filter(p => !opts.noPhotos.has(p.id)).length >= MAX_PHOTOS) { t.checked = false; toast(`Caben hasta ${MAX_PHOTOS} fotos: quitá una para agregar otra.`); return; }
      opts.noPhotos[t.checked ? 'delete' : 'add'](t.dataset.photoOn);
    } else return;
    prepare(120);
  });
  s.body.addEventListener('click', async e => {
    const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; $$('[data-mode]', s.body).forEach(b => b.setAttribute('aria-pressed', String(b === m))); prepare(); return; }
    const b = e.target.closest('[data-sh]'); if (!b) return; const a = b.dataset.sh;
    if (a === 'copy') { await copyText(msg.value); return; }
    if (a === 'reset') { edited = false; b.hidden = true; msg.value = messageText(now(), {sign: lines}); return; }
    if (a === 'told') { await askCommunicated(told(now()), {after, edited}); return; }
    if (!ready) return; const {files, told: recs} = ready;
    if (a === 'download') { files.forEach(f => download(f, f.name)); toast(files.length > 1 ? `${files.length} archivos descargados` : 'Ficha descargada'); return; }
    await once('compartir:' + target.id, async () => {
      const payload = {...(files.length ? {files} : {}), ...(msg.value.trim() ? {text: msg.value} : {})};
      if (!navigator.share || (files.length && !navigator.canShare?.({files}))) { if (files.length) files.forEach(f => download(f, f.name)); await copyText(msg.value); toast(`Este teléfono no permite compartir desde la aplicación: ${files.length ? 'los archivos se descargaron y ' : ''}el mensaje quedó copiado.`, {ms: 8000}); return; }
      try { await navigator.share(payload); } catch (err) { if (err.name !== 'AbortError') toast('No se pudo abrir el menú de compartir. Usá «Descargar» y «Copiar mensaje».', {kind: 'error', ms: 7000}); return; }
      await askCommunicated(recs, {after, edited});
    });
  });
  paintLabel(); prepare();
}
