/* Etiquetar y compartir una foto (UX05 F3.1): vista previa inmediata, qué datos lleva, y compartir con un toque.
   La foto se prepara ANTES del toque: así el teléfono acepta compartirla. Nada sale del teléfono sin ese toque. */
import {$, esc, toast, sheet, share, download, safeName, fdate} from './ui.js';
import {icon} from './icons.js';
import {once} from './drafts.js';
import * as M from './model.js';
import {photoExtension} from './photos.js';
import {LABEL_TEMPLATES, templateData, labelValues} from './label-data.js';
import {LABEL_CHOICES, SIZES, canSide, coordsText, itemsFor, labelConfig, labelSize, labelVariant, labeledPhoto, photoBitmap, setLabelConfig, setLabelVariant} from './labels.js';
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
  let src = await labelSource(photo), size = labelSize(), ready = null, url = null, turn = 0, timer = null, changed = false, alive = true;
  const s = sheet(`<div class="vc-lab" data-label-screen><div class="vc-lab__pic"><img alt="Vista previa de la foto etiquetada" data-label-preview><span class="vc-lab__busy" data-busy role="status">Preparando…</span></div><p class="vc-note vc-note--warn" data-lab-warn hidden></p>
    ${copyNote([photo])}<div data-lab-opts></div>
    <div class="vc-lab__bar"><button class="vc-btn" type="button" data-lab="download">${icon('download')}Descargar</button><button class="vc-btn vc-btn--primary" type="button" data-lab="share">${icon('share')}<span data-lab-share>Compartir</span></button></div></div>`,
    {title: 'Etiquetar y compartir', wide: true, onClose: () => { alive = false; clearTimeout(timer); turn++; bmp.close?.(); if (url) URL.revokeObjectURL(url); if (changed) after?.(); }});
  s.host.classList.add('vc-sheet--lab');
  const same = isCopy ? 'Mismos píxeles que la copia' : 'Mismos píxeles que la cámara', args = () => { const v = labelVariant(); return {...src, variant: v, author: ''}; };
  function paintOptions() {
    const v = labelVariant(), cfg = labelConfig(), items = itemsFor(v), has = labelValues({...src, items, coords: coordsText(photo.location)}).has; has.recomendacion = src.recs.length > 0;
    const offered = templateData(v), list = offered.filter(d => d.id !== 'mapa'), seg = (name, opts, cur) => `<div class="vc-seg vc-seg--wrap" role="group" aria-label="${name}">${opts.map(o => `<button type="button" data-${name === 'Etiqueta' ? 'variant' : name === 'Tamaño' ? 'size' : 'side'}="${o.id}" aria-pressed="${o.id === cur}" title="${esc(o.hint || '')}">${esc(o.label)}</button>`).join('')}</div>`;
    const box = d => `<label class="vc-lab__item ${has[d.id] ? '' : 'is-empty'}"><input type="checkbox" data-item="${d.id}" ${items[d.id] && has[d.id] ? 'checked' : ''} ${has[d.id] ? '' : 'disabled'}><span>${esc(d.label)}${has[d.id] ? '' : ` <small>${{coordenadas: 'sin lectura confiable', dibujos: 'sin dibujos', mapa: 'la foto no tiene suerte'}[d.id] || 'sin dato'}</small>`}</span></label>`;
    $('[data-lab-opts]', s.body).innerHTML = `<p class="vc-label">Estilo</p>${seg('Etiqueta', LABEL_CHOICES, v)}<p class="vc-muted vc-small">${esc(LABEL_TEMPLATES.find(t => t.id === v).hint)}.</p>
      <div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--soft" type="button" data-lab="draw">${icon('edit')}${has.dibujos ? 'Editar dibujos' : 'Dibujar sobre la foto'}</button>${offered.some(d => d.id === 'mapa') ? box({id: 'mapa', label: 'Mapa de ubicación'}) : ''}</div>
      ${src.recs.length > 1 && items.recomendacion ? `<fieldset class="vc-lab__recs" data-lab-recs><legend class="vc-label">Hay ${src.recs.length} recomendaciones: elegí cuál lleva</legend>${src.recs.map(r => `<label class="vc-check"><input type="radio" name="lab-rec" value="${esc(r.id)}" ${src.rec?.id === r.id ? 'checked' : ''}><span>${esc(r.text)} <small class="vc-muted">${fdate(r.createdAt)}</small></span></label>`).join('')}<label class="vc-check"><input type="radio" name="lab-rec" value="" ${!src.rec && !src.needsChoice ? 'checked' : ''}><span>Ninguna</span></label></fieldset>` : ''}
      <p class="vc-label">Datos visibles</p><div class="vc-lab__data" role="group" aria-label="Datos de la etiqueta">${list.map(box).join('')}</div>
      ${canSide({w: bmp.width, h: bmp.height}) ? `<p class="vc-label">Texto</p>${seg('Posición', [{id: 'pie', label: 'Al pie'}, {id: 'lado', label: 'Al costado'}], cfg.lado ? 'lado' : 'pie')}` : ''}
      <p class="vc-label">Tamaño</p>${seg('Tamaño', SIZES, size)}
      <p class="vc-muted vc-small">${size === 'liviana' ? 'Liviana: hasta 2048 px, para conexiones lentas.' : size === 'original' ? `${same} (${bmp.width} × ${bmp.height}), JPEG de calidad alta. El límite de la nube no se aplica.` : `${same} (${bmp.width} × ${bmp.height}), sin compresión con pérdida. El archivo puede ser grande.`} La foto original se conserva intacta.</p>
      <button class="vc-link" type="button" data-lab="original">Compartir la ${isCopy ? 'copia' : 'foto original'}, sin etiqueta (${kb(photo.blob.size)})</button>`;
  }
  const shareText = () => { const b = $('[data-lab-share]', s.body); if (b) b.textContent = ready ? `Compartir · ${kb(ready.size)}` : size === 'png' ? 'Preparar la foto' : 'Compartir'; };
  const warn = t => { const w = $('[data-lab-warn]', s.body); if (!w) return; w.hidden = !t; w.textContent = t; };
  const noMemory = e => toast(e.message, {kind: 'error', actions: [{label: 'Usar Liviana', run: () => { if (!alive) return; size = 'liviana'; setLabelConfig({tam: size}); paintOptions(); render(); }}]});
  /** Vista previa enseguida; después, salvo «Sin pérdida» (muy pesada), queda lista la foto para compartirla con un solo toque. */
  function render(ms = 0) {
    clearTimeout(timer); const mine = ++turn; ready = null; shareText(); $('[data-busy]', s.body).hidden = false;
    timer = setTimeout(async () => {
      try {
        const b = await labeledPhoto({...args(), bmp, maxSide: 1100}); if (mine !== turn || !alive) return;
        const next = URL.createObjectURL(b), img = $('[data-label-preview]', s.body); img.src = next; if (url) URL.revokeObjectURL(url); url = next;
        warn(src.needsChoice && itemsFor(labelVariant()).recomendacion ? 'Falta elegir la recomendación: esta etiqueta sale sin ella.' : b.layout?.tall ? `El texto ocupa más de la mitad del alto de la foto. Podés quitar datos${canSide({w: bmp.width, h: bmp.height}) ? ' o ponerlo al costado' : ''}.` : '');
        if (size !== 'png') { const full = await labeledPhoto({...args(), size, bmp}); if (mine !== turn || !alive) return; ready = full; shareText(); }
      } catch (e) { if (mine !== turn || !alive) return; if (e.code === 'MEMORY') noMemory(e); else toast('No se pudo preparar la foto: ' + e.message, {kind: 'error'}); }
      finally { if (mine === turn && alive) $('[data-busy]', s.body).hidden = true; }
    }, ms);
  }
  async function prepare() {
    if (ready) return ready; const mine = turn; $('[data-busy]', s.body).hidden = false;
    try { const b = await labeledPhoto({...args(), size, bmp}); if (mine !== turn || !alive) return null; ready = b; shareText(); return b; }
    catch (e) { if (e.code === 'MEMORY') { noMemory(e); return null; } throw e; }
    finally { if (alive) $('[data-busy]', s.body).hidden = true; }
  }
  const keepScroll = fn => { const y = s.body.scrollTop; fn(); s.body.scrollTop = y; };
  s.body.addEventListener('change', e => {
    const v = labelVariant(), it = e.target.closest('[data-item]');
    if (it) { setLabelConfig({[v]: {...labelConfig()[v], [it.dataset.item]: it.checked}}); if (it.dataset.item === 'recomendacion') keepScroll(paintOptions); render(60); return; }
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
        if (!had && size === 'png') { toast(`Foto lista (${kb(f.size)}). Tocá «Compartir».`); return; }   // preparar puede tardar: se comparte con un segundo toque
        await share([f], [name]);
      } catch (err) { toast('No se pudo preparar la foto: ' + err.message, {kind: 'error'}); }
    });
  });
  paintOptions(); render();
}
