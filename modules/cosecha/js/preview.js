/* Vista previa de un reporte: se ve antes de enviarlo, y de ahí se comparte o se descarga como imagen o PDF. */
import {save, toast} from './ui.js';
import {stack, pdfOf} from './program-report.js';
const png = cv => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error('No se pudo generar la imagen.')), 'image/png'));
/**
 * @param title encabezado · @param name nombre de archivo sin extensión · @param build (opción) => canvases
 * @param dual [[valor, etiqueta]] para elegir la referencia; la primera es la que sale por defecto · el valor llega a build como segundo dato
 * @param options [[valor, etiqueta]] para rehacer el reporte (por semana, por finca); vacío si no aplica
 */
export async function preview({title, name, build, options = [], option = options[0]?.[0], dual = null}) {
  document.querySelector('dialog.co-preview')?.remove();
  const d = document.createElement('dialog'); d.className = 'co-preview'; d.setAttribute('aria-label', title);
  d.innerHTML = `<header><b></b><button type="button" class="co-btn" data-p="cerrar">Cerrar</button></header><div class="co-preview__pages" tabindex="0"></div>
  <footer>${dual ? `<div class="co-seg" role="group" aria-label="Referencia del reporte">${dual.map(([v, x]) => `<button type="button" data-p="referencia" data-value="${v}">${x}</button>`).join('')}</div>` : ''}${options.length > 1 ? `<div class="co-seg" role="group" aria-label="Orden del reporte">${options.map(([v, x]) => `<button type="button" data-p="orden" data-value="${v}">${x}</button>`).join('')}</div>` : ''}<label class="co-check" data-p-detail hidden><input type="checkbox"><span>Imagen con el detalle</span></label><span class="co-row"><button type="button" class="co-btn co-btn--main" data-p="compartir">Compartir</button><button type="button" class="co-btn" data-p="png">Imagen</button><button type="button" class="co-btn" data-p="pdf">PDF</button></span></footer>`;
  d.querySelector('b').textContent = title; document.body.append(d);
  let ref = dual?.[0][0] ?? '', drawn = ref, turn = 0, pages = [], urls = [], working = false;
  const called = () => typeof name === 'function' ? name(drawn) : name, box = d.querySelector('.co-preview__pages'), clean = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; };
  // Mientras se rehace no hay nada que exportar, y si se eligió otra cosa entretanto el dibujo anterior se descarta: el archivo siempre es lo que se ve.
  async function draw() {
    const mine = ++turn, want = ref; pages = []; for (const b of d.querySelectorAll('[data-p=compartir],[data-p=png],[data-p=pdf]')) b.disabled = true;
    box.innerHTML = '<p class="co-muted" role="status">Preparando el reporte…</p>'; d.dataset.state = 'preparando';
    for (const b of d.querySelectorAll('[data-p=orden]')) b.setAttribute('aria-pressed', String(b.dataset.value === option)); for (const b of d.querySelectorAll('[data-p=referencia]')) b.setAttribute('aria-pressed', String(b.dataset.value === want));
    try {
      const made = await build(option, want), shots = []; for (const p of made) { if (mine !== turn) return; shots.push(await png(p)); } if (mine !== turn) return;
      clean(); box.innerHTML = ''; for (const [i, p] of made.entries()) { const u = URL.createObjectURL(shots[i]); urls.push(u); const img = new Image(); img.src = u; img.alt = `${title}, página ${i + 1} de ${made.length}`; img.width = p.width; img.height = p.height; box.append(img); }
      pages = made; drawn = want; for (const b of d.querySelectorAll('[data-p]')) b.disabled = false; d.querySelector('[data-p-detail]').hidden = pages.length < 2; d.dataset.state = 'listo'; d.dataset.pages = String(pages.length); }
    catch (e) { if (mine !== turn) return; console.error('[Cosecha]', e); box.innerHTML = '<p class="co-muted" role="alert">No se pudo preparar el reporte.</p>'; d.dataset.state = 'error'; }
  }
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b || working) return; const how = b.dataset.p;
    if (how === 'cerrar') return d.close();
    if (how === 'orden') { option = b.dataset.value; return void await draw(); }
    if (how === 'referencia') { ref = b.dataset.value; return void await draw(); }
    if (!pages.length) return; working = true;
    try {
      if (how === 'pdf') { save(called() + '.pdf', await pdfOf(pages, {title})); toast('PDF guardado.'); return; }
      const whole = pages.length === 1 || d.querySelector('[data-p-detail] input').checked, blob = await png(whole ? stack(pages) : pages[0]), file = new File([blob], called() + '.png', {type: 'image/png'});
      if (how === 'compartir' && navigator.canShare?.({files: [file]})) try { await navigator.share({files: [file], title}); return; } catch (err) { if (err.name === 'AbortError') return; }
      save(called() + '.png', blob); toast('Imagen guardada.');
    } catch (err) { console.error('[Cosecha]', err); toast('No se pudo generar el archivo.'); } finally { working = false; }
  });
  d.addEventListener('close', () => { clean(); d.remove(); });
  d.showModal(); await draw(); return d;
}
