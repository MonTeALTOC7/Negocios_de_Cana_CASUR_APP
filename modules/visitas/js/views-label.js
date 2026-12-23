/* Etiquetar y compartir una foto (UX05 F3.1): vista previa inmediata, qué datos lleva, y compartir con un toque.
   La foto se prepara ANTES del toque: así el teléfono acepta compartirla. Nada sale del teléfono sin ese toque. */
import {$, esc, toast, sheet, share, download, safeName, fdate} from './ui.js';
import {icon} from './icons.js';
import {once} from './drafts.js';
import * as M from './model.js';
import {photoExtension} from './photos.js';
import {LABEL_DATA, isTemplate, templateItems, labelValues} from './label-data.js';
import {LABEL_CHOICES, SIZES, canSide, coordsText, labelConfig, labelVariant, labeledPhoto, photoBitmap, setLabelConfig, setLabelVariant} from './labels.js';
import {labelSource, chooseRecommendation} from './label-source.js';
import {openDraw} from './views-draw.js';
import {copyNote, originalsFirst} from './views-cloud.js';
import {hasOnlyCopy} from './photo-file.js';

const kb = n => n >= 1048576 ? `${(n / 1048576).toLocaleString('es-NI', {maximumFractionDigits: 1})} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
export const photoName = (photo, suffix) => `${safeName(M.producerOf(photo)?.name || photo.producer?.name || 'Evidencia')}_${fdate(photo.takenAt || photo.addedAt)}_${photo.id.slice(-6)}${suffix}`;

export async function openLabel(id, {after = null} = {}) {
  let photo; try { photo = await M.getLive('photos', id, 'La fotografía no existe en este teléfono.'); if (!photo.blob) throw Error('El original no está en este teléfono: descargalo antes de etiquetar o compartir.'); } catch (e) { toast(e.message, {kind: 'error'}); return; }
  const use = await originalsFirst([photo], {what: 'Etiquetar'}); if (!use) return; [photo] = use; const isCopy = hasOnlyCopy(photo);
  const bmp = await photoBitmap(photo.blob); if (!bmp) { toast('Formato de imagen no compatible para etiquetar', {kind: 'error'}); return; }
  let src = await labelSource(photo), size = SIZES.some(s => s.id === labelConfig().tam) ? labelConfig().tam : 'liviana', ready = null, url = null, turn = 0, timer = null, changed = false, alive = true;
  const s = sheet(`<div class="vc-lab" data-label-screen><div class="vc-lab__pic"><img alt="Vista previa de la foto etiquetada" data-label-preview><span class="vc-lab__busy" data-busy role="status">Preparando…</span></div><p class="vc-note vc-note--warn" data-lab-warn hidden></p>
    ${copyNote([photo])}<div data-lab-opts></div>
    <div class="vc-lab__bar"><button class="vc-btn" type="button" data-lab="download">${icon('download')}Descargar</button><button class="vc-btn vc-btn--primary" type="button" data-lab="share">${icon('share')}<span data-lab-share>Compartir</span></button></div></div>`,
    {title: 'Etiquetar y compartir', wide: true, onClose: () => { alive = false; clearTimeout(timer); turn++; bmp.close?.(); if (url) URL.revokeObjectURL(url); if (changed) after?.(); }});
  s.host.classList.add('vc-sheet--lab');
  const same = isCopy ? 'Mismos píxeles que la copia' : 'Mismos píxeles que la cámara', args = () => { const v = labelVariant(); return {...src, variant: v, author: ''}; };
  function paintOptions() {
    const v = labelVariant(), tpl = isTemplate(v), cfg = labelConfig(), items = tpl ? templateItems(v, cfg[v]) : {dibujos: cfg.dibujos !== false}, has = labelValues({...src, items, coords: coordsText(photo.location)}).has; has.recomendacion = src.recs.length > 0;
    const list = tpl ? LABEL_DATA : LABEL_DATA.filter(d => d.id === 'dibujos'), seg = (name, opts, cur) => `<div class="vc-seg vc-seg--wrap" role="group" aria-label="${name}">${opts.map(o => `<button type="button" data-${name === 'Etiqueta' ? 'variant' : name === 'Tamaño' ? 'size' : 'side'}="${o.id}" aria-pressed="${o.id === cur}" title="${esc(o.hint || '')}">${esc(o.label)}</button>`).join('')}</div>`;
    $('[data-lab-opts]', s.body).innerHTML = `${seg('Etiqueta', LABEL_CHOICES, v)}
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--soft" type="button" data-lab="draw">${icon('edit')}${has.dibujos ? 'Editar dibujos' : 'Dibujar sobre la foto'}</button></div>
      ${src.recs.length > 1 && (!tpl || items.recomendacion) && tpl ? `<fieldset class="vc-lab__recs" data-lab-recs><legend class="vc-label">Hay ${src.recs.length} recomendaciones: elegí cuál lleva</legend>${src.recs.map(r => `<label class="vc-check"><input type="radio" name="lab-rec" value="${esc(r.id)}" ${src.rec?.id === r.id ? 'checked' : ''}><span>${esc(r.text)} <small class="vc-muted">${fdate(r.createdAt)}</small></span></label>`).join('')}<label class="vc-check"><input type="radio" name="lab-rec" value="" ${!src.rec && !src.needsChoice ? 'checked' : ''}><span>Ninguna</span></label></fieldset>` : ''}
      <div class="vc-lab__data" role="group" aria-label="Datos de la etiqueta">${list.map(d => `<label class="vc-lab__item ${has[d.id] ? '' : 'is-empty'}"><input type="checkbox" data-item="${d.id}" ${items[d.id] && has[d.id] ? 'checked' : ''} ${has[d.id] ? '' : 'disabled'}><span>${esc(d.label)}${has[d.id] ? '' : ` <small>${d.id === 'coordenadas' ? 'sin lectura confiable' : d.id === 'dibujos' ? 'sin dibujos' : 'sin dato'}</small>`}</span></label>`).join('')}</div>
      ${tpl && canSide({w: bmp.width, h: bmp.height}) ? `<p class="vc-label">Texto</p>${seg('Posición', [{id: 'pie', label: 'Al pie'}, {id: 'lado', label: 'Al costado'}], cfg.lado ? 'lado' : 'pie')}` : ''}
      <p class="vc-label">Tamaño</p>${seg('Tamaño', SIZES, size)}
      <p class="vc-muted vc-small">${size === 'liviana' ? 'Liviana: hasta 2048 px, para chat.' : size === 'original' ? `${same} (${bmp.width} × ${bmp.height}), JPEG de calidad alta.` : `${same} (${bmp.width} × ${bmp.height}), sin compresión con pérdida. El archivo puede ser grande.`} La foto original se conserva intacta.</p>
      <button class="vc-link" type="button" data-lab="original">Compartir la ${isCopy ? 'copia' : 'foto original'}, sin etiqueta (${kb(photo.blob.size)})</button>`;
  }
  const shareText = () => { const b = $('[data-lab-share]', s.body); if (b) b.textContent = ready ? `Compartir · ${kb(ready.size)}` : size === 'liviana' ? 'Compartir' : 'Preparar la foto'; };
  const warn = t => { const w = $('[data-lab-warn]', s.body); if (!w) return; w.hidden = !t; w.textContent = t; };
  /** Vista previa enseguida; con «Liviana», además, deja lista la foto para compartir. */
  function render(ms = 0) {
    clearTimeout(timer); const mine = ++turn; ready = null; shareText(); $('[data-busy]', s.body).hidden = false;
    timer = setTimeout(async () => {
      try {
        const tpl = isTemplate(labelVariant()), b = await labeledPhoto({...args(), ...(tpl ? {bmp, maxSide: 1100} : {})}); if (mine !== turn || !alive) return;
        const next = URL.createObjectURL(b), img = $('[data-label-preview]', s.body); img.src = next; if (url) URL.revokeObjectURL(url); url = next;
        warn(src.needsChoice && tpl && templateItems(labelVariant(), labelConfig()[labelVariant()]).recomendacion ? 'Falta elegir la recomendación: esta etiqueta sale sin ella.' : b.layout?.tall ? `El texto ocupa más de la mitad del alto de la foto. Podés quitar datos${canSide({w: bmp.width, h: bmp.height}) ? ' o ponerlo al costado' : ''}.` : '');
        if (size === 'liviana') { const full = tpl ? await labeledPhoto({...args(), bmp}) : b; if (mine !== turn || !alive) return; ready = full; shareText(); }
      } catch (e) { if (mine === turn && alive) toast('No se pudo preparar la foto: ' + e.message, {kind: 'error'}); }
      finally { if (mine === turn && alive) $('[data-busy]', s.body).hidden = true; }
    }, ms);
  }
  async function prepare() {
    if (ready) return ready; const mine = turn; $('[data-busy]', s.body).hidden = false;
    try { const b = await labeledPhoto({...args(), size, ...(isTemplate(labelVariant()) ? {bmp} : {})}); if (mine !== turn || !alive) return null; ready = b; shareText(); return b; }
    catch (e) { if (e.code === 'MEMORY') { toast(e.message, {kind: 'error', actions: [{label: 'Usar Liviana', run: () => { if (!alive) return; size = 'liviana'; setLabelConfig({tam: size}); paintOptions(); render(); }}]}); return null; } throw e; }
    finally { if (alive) $('[data-busy]', s.body).hidden = true; }
  }
  const keepScroll = fn => { const y = s.body.scrollTop; fn(); s.body.scrollTop = y; };
  s.body.addEventListener('change', e => {
    const v = labelVariant(), it = e.target.closest('[data-item]');
    if (it) { isTemplate(v) ? setLabelConfig({[v]: {...labelConfig()[v], [it.dataset.item]: it.checked}}) : setLabelConfig({dibujos: it.checked}); if (it.dataset.item === 'recomendacion') keepScroll(paintOptions); render(60); return; }
    if (e.target.name === 'lab-rec') { const id = e.target.value || null; chooseRecommendation(photo.id, id); src = {...src, rec: src.recs.find(r => r.id === id) || null, needsChoice: false}; render(60); }
  });
  s.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-variant],[data-size],[data-side],[data-lab]'); if (!b) return;
    if (b.dataset.variant) { setLabelVariant(b.dataset.variant); changed = true; keepScroll(paintOptions); render(); return; }
    if (b.dataset.side) { setLabelConfig({lado: b.dataset.side === 'lado'}); keepScroll(paintOptions); render(); return; }
    if (b.dataset.size) { size = b.dataset.size; setLabelConfig({tam: size}); ready = null; keepScroll(paintOptions); render(); return; }
    const a = b.dataset.lab;
    if (a === 'draw') { const saved = await openDraw(photo.id); if (!saved || !alive) return; changed = true; photo = await M.getLive('photos', photo.id); src = await labelSource(photo); keepScroll(paintOptions); render(); return; }
    await once('etiqueta:' + photo.id, async () => {
      try {
        if (a === 'original') { await share([photo.blob], [photoName(photo, '.' + photoExtension(photo))]); return; }
        const had = !!ready, f = await prepare(); if (!f) return; const name = photoName(photo, '_etiquetada' + (f.type === 'image/png' ? '.png' : '.jpg'));
        if (a === 'download') { download(f, name); return; }
        if (!had && size !== 'liviana') { toast(`Foto lista (${kb(f.size)}). Tocá «Compartir».`); return; }   // preparar puede tardar: se comparte con un segundo toque
        await share([f], [name]);
      } catch (err) { toast('No se pudo preparar la foto: ' + err.message, {kind: 'error'}); }
    });
  });
  paintOptions(); render();
}
