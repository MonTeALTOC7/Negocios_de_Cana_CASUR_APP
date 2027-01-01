/* Vista previa de un reporte: se ve antes de enviarlo, y de ahí se comparte o se descarga como imagen o PDF. */
import {save, toast} from './ui.js';
import {stack, pdfOf, pictureOf} from './map-image.js';
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
/** Hojas de báscula que todavía se comparten como imágenes; con más, el PDF. */
const SCALE_SHOTS = 4;
/**
 * @param title encabezado · @param name nombre de archivo sin extensión · @param build (opción) => canvases
 * @param dual [[valor, etiqueta]] para elegir el estimado con el que se compara · @param initial el que sale primero · el valor llega a build como segundo dato
 * @param options [[valor, etiqueta]] para rehacer el reporte (por semana, por finca); vacío si no aplica
 * @param farms [[clave, nombre]] fincas que se pueden dejar afuera solo de este informe · @param map dónde va el mapa: null si no aplica, o 'tabla', 'anexo' o 'no' · @param icons ofrecer las ilustraciones de los indicadores · @param remember guarda lo elegido para la próxima vez · @param kids lo mismo para el detalle de los bloques · @param annex ofrecer el detalle de báscula · @param lots ofrecer el detalle por lote y bloque de un informe general, que sin él queda en sus consolidados; «Detalle de bloques» depende de él
 * @param excel (opción, referencia, afuera) => guarda el Excel de lo mismo que se ve
 */
export async function preview({title, name, build, options = [], option = options[0]?.[0], dual = null, refsLabel = 'Estimado del reporte', initial = '', farms = [], map = null, kids = null, annex = null, lots = null, icons = null, excel = null, remember = () => {}}) {
  document.querySelector('dialog.co-preview')?.remove();
  const d = document.createElement('dialog'); d.className = 'co-preview'; d.setAttribute('aria-label', title);
  d.innerHTML = `<header><b></b><button type="button" class="co-btn" data-p="cerrar">Cerrar</button></header><div class="co-preview__pages" tabindex="0"></div>
  <footer><div class="co-preview__opts" data-p-opts>${dual ? `<div class="co-seg" role="group" aria-label="${refsLabel}" data-p-refs>${dual.map(([v, x]) => `<button type="button" data-p="referencia" data-value="${v}">${x}</button>`).join('')}</div>` : ''}${options.length > 1 ? `<div class="co-seg" role="group" aria-label="Orden del reporte">${options.map(([v, x]) => `<button type="button" data-p="orden" data-value="${v}">${x}</button>`).join('')}</div>` : ''}${farms.length > 1 ? `<details class="co-pick"><summary class="co-btn">Fincas <b data-p-count>${farms.length}</b></summary><div class="co-pick__box">${farms.map(([k, x]) => `<label class="co-check"><input type="checkbox" data-p-farm="${esc(k)}" checked><span>${esc(x)}</span></label>`).join('')}</div></details>` : ''}${map === null ? '' : `<label class="co-field co-preview__map">Mapa<select data-p-map>${(map === 'si' ? [['si', 'Con mapa'], ['no', 'Sin mapa']] : [['tabla', 'Después de la tabla'], ['anexo', 'Al final'], ['no', 'Sin mapa']]).map(([v, x]) => `<option value="${v}"${v === map ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`}${lots === null ? '' : `<label class="co-check" data-p-lotsbox><input type="checkbox" data-p-lots${lots ? ' checked' : ''}><span>Incluir detalle por lote y bloque</span></label>`}${kids === null ? '' : `<label class="co-check" data-p-kidsbox><input type="checkbox" data-p-kids${kids ? ' checked' : ''}><span>Detalle de bloques</span></label>`}${annex === null ? '' : `<label class="co-check" data-p-annexbox><input type="checkbox" data-p-annex${annex ? ' checked' : ''}><span>Incluir detalle de báscula</span></label>`}${icons === null ? '' : `<label class="co-check" data-p-iconsbox><input type="checkbox" data-p-icons${icons ? ' checked' : ''}><span>Ilustraciones</span></label>`}<label class="co-check" data-p-detail hidden><input type="checkbox" checked><span>Todas las páginas</span></label></div><span class="co-row co-preview__do"><button type="button" class="co-btn co-preview__more" data-p="opciones" aria-expanded="false">Opciones</button><button type="button" class="co-btn co-btn--main" data-p="compartir">Compartir</button><button type="button" class="co-btn" data-p="png">Imagen</button><button type="button" class="co-btn" data-p="pdf">PDF</button>${excel ? '<button type="button" class="co-btn" data-p="excel">Excel</button>' : ''}</span></footer>`;
  d.querySelector('b').textContent = title; document.body.append(d);
  let ref = initial || (dual?.[0][0] ?? ''), drawn = ref, turn = 0, off = new Set(), withMap = map || 'no', withIcons = !!icons, withKids = !!kids, withAnnex = !!annex, withLots = lots ?? true, pages = [], urls = [], working = false;
  const called = () => typeof name === 'function' ? name(drawn) : name, box = d.querySelector('.co-preview__pages'), clean = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; }, drop = list => { for (const p of list) for (const c of [p, p.short]) if (c) c.width = 0; }, free = () => drop(pages), mainOf = () => pages, sizeOf = () => pages.picture?.n ?? mainOf().length;   // `picture`: la imagen ya armada, cuando el PDF ordena sus hojas de otra manera   // los lienzos al doble pesan: se sueltan en cuanto no se usan
  // Mientras se rehace no hay nada que exportar, y si se eligió otra cosa entretanto el dibujo anterior se descarta: el archivo siempre es lo que se ve.
  async function draw() {
    const mine = ++turn, want = ref; if (!working) free(); pages = []; for (const b of d.querySelectorAll('[data-p=compartir],[data-p=png],[data-p=pdf],[data-p=excel]')) b.disabled = true;
    box.innerHTML = '<p class="co-muted" role="status">Preparando el reporte…</p>'; d.dataset.state = 'preparando';
    for (const b of d.querySelectorAll('[data-p=orden]')) b.setAttribute('aria-pressed', String(b.dataset.value === option)); for (const b of d.querySelectorAll('[data-p=referencia]')) b.setAttribute('aria-pressed', String(b.dataset.value === want));
    for (const x of d.querySelectorAll('[data-p-kidsbox],[data-p-annexbox],[data-p-iconsbox]')) x.hidden = ['programacion', 'zafra'].includes(option); for (const x of d.querySelectorAll('.co-preview__map')) x.hidden = option === 'zafra'; for (const x of d.querySelectorAll('[data-p-lotsbox]')) x.hidden = ['programacion', 'zafra'].includes(option); for (const x of d.querySelectorAll('[data-p-kidsbox]')) x.hidden ||= !withLots; for (const x of d.querySelectorAll('[data-p-refs]')) x.hidden = option === 'programacion';   // la programación es la del plan
    try {
      const made = await build(option, want, {off, map: option === 'programacion' ? withMap !== 'no' : withMap, icons: withIcons, kids: withKids && withLots, annex: withAnnex, full: withLots}), shots = []; for (const p of made) { if (mine !== turn) return drop(made); shots.push((await pictureOf(p)).blob); } if (mine !== turn) return drop(made);
      clean(); box.innerHTML = ''; for (const [i, p] of made.entries()) { const u = URL.createObjectURL(shots[i]); urls.push(u); const img = new Image(); img.src = u; img.alt = `${title}, página ${i + 1} de ${made.length}`; img.width = p.width / (p.k || 1); img.height = p.height / (p.k || 1); box.append(img); }
      pages = made; drawn = want; for (const b of d.querySelectorAll('[data-p]')) b.disabled = false; d.querySelector('[data-p=opciones]').hidden = ![...d.querySelector('[data-p-opts]').children].some(x => !x.hidden); d.querySelector('[data-p-detail]').hidden = sizeOf() < 2; d.dataset.state = 'listo'; d.dataset.pages = String(pages.length); }
    catch (e) { if (mine !== turn) return; console.error('[Cosecha]', e); box.innerHTML = '<p class="co-muted" role="alert">No se pudo preparar el reporte.</p>'; d.dataset.state = 'error'; }
  }
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-p]'); if (!b) return; const how = b.dataset.p;
    if (how === 'cerrar') return d.close();
    // En teléfono las opciones se abren aparte: así el documento ocupa la pantalla.
    if (how === 'opciones') { const on = d.toggleAttribute('data-options'); b.setAttribute('aria-expanded', String(on)); return; } if (working) return;
    if (how === 'orden') { option = b.dataset.value; return void await draw(); }
    if (how === 'referencia') { ref = b.dataset.value; return void await draw(); }
    if (!pages.length) return; working = true; const main = mainOf(), pic = pages.picture, scale = pic?.scales || [], over = !!pic && (!pic.scales || scale.length > SCALE_SHOTS), long = sizeOf() > 8 || over;
    // Muchas páginas en una sola imagen no se leen en un teléfono: se comparte el PDF.
    if (how === 'compartir' && long) { try { const file = new File([await pdfOf(pages, {title})], called() + '.pdf', {type: 'application/pdf'}); if (navigator.canShare?.({files: [file]})) try { await navigator.share({files: [file], title}); return; } catch (err) { if (err.name === 'AbortError') return; } save(called() + '.pdf', file); toast('PDF guardado.'); } catch (err) { console.error('[Cosecha]', err); toast('No se pudo generar el archivo.'); } finally { working = false; } return; }
    if (how === 'excel') { try { await excel(option, drawn, off, withKids, withAnnex); } catch (err) { console.error('[Cosecha]', err); toast('No se pudo generar el archivo.'); } finally { working = false; } return; }
    try {
      if (how === 'pdf') { save(called() + '.pdf', await pdfOf(pages, {title})); toast('PDF guardado.'); return; }
      // El informe principal es siempre su propia imagen; el detalle de báscula, si es corto, una por hoja.
      const whole = sizeOf() === 1 || d.querySelector('[data-p-detail] input').checked, done = pages.picture?.[whole ? 'whole' : 'first'], sheets = [done || (whole ? stack(main) : stack(main.slice(0, 1))), ...(long ? [] : scale)], files = [];
      for (const [i, cv] of sheets.entries()) { const {blob, ext, type} = cv.blob ? cv : await pictureOf(cv); files.push(new File([blob], `${called()}${i ? `_bascula_${i}` : ''}.${ext}`, {type})); }
      if (how === 'compartir' && navigator.canShare?.({files})) try { await navigator.share({files, title}); return; } catch (err) { if (err.name === 'AbortError') return; }
      for (const [i, f] of files.entries()) { if (i) await new Promise(r => setTimeout(r, 300)); save(f.name, f); } toast(over ? 'Imagen del informe guardada. El detalle de báscula es largo: descargalo en PDF.' : files.length > 1 ? `${files.length} imágenes guardadas.` : 'Imagen guardada.');
    } catch (err) { console.error('[Cosecha]', err); toast('No se pudo generar el archivo.'); } finally { working = false; }
  });
  let wait = 0; d.addEventListener('change', e => {
    const f = e.target.dataset.pFarm; if (e.target.matches('[data-p-map]')) { withMap = e.target.value; remember({map: withMap}); return void draw(); } if (e.target.matches('[data-p-icons]')) { withIcons = e.target.checked; remember({icons: withIcons}); return void draw(); } if (e.target.matches('[data-p-kids]')) { withKids = e.target.checked; return void draw(); } if (e.target.matches('[data-p-annex]')) { withAnnex = e.target.checked; remember({annex: withAnnex}); return void draw(); } if (e.target.matches('[data-p-lots]')) { withLots = e.target.checked; return void draw(); } if (f === undefined) return;
    off[e.target.checked ? 'delete' : 'add'](f); if (off.size === farms.length) { off.delete(f); e.target.checked = true; toast('El informe necesita al menos una finca.'); return; }
    d.querySelector('[data-p-count]').textContent = off.size ? `${farms.length - off.size} de ${farms.length}` : String(farms.length); clearTimeout(wait); wait = setTimeout(() => void draw(), 350); });
  d.addEventListener('close', () => { turn++; clean(); if (!working) free(); d.remove(); });
  d.showModal(); await draw(); return d;
}
