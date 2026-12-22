/* Textos largos (UX05 F2.1): leer completo, copiar y escribir en grande.

   - `longText` muestra un texto de la ficha: plegado si es largo, con «Ver completo» y «Copiar».
   - Todo cuadro de texto de un formulario recibe «Copiar» y «Ampliar». El editor ampliado escribe EN el mismo cuadro a
     cada tecla: el guardado automático y los borradores funcionan igual, y cerrar no pierde nada. */
import {$, esc, toast, sheet} from './ui.js';
import {icon} from './icons.js';

const LONG = 220;
export const isLong = t => String(t || '').length > LONG || String(t || '').split('\n').length > 5;
/** Texto de una ficha. `label`: qué es (título al ampliarlo). Los cortos se muestran completos, también con «Copiar». */
export function longText(text, {label = 'Texto', cls = 'vc-prose', lead = '', copy = true} = {}) {
  const t = String(text || ''); if (!t.trim()) return '';
  const long = isLong(t);
  return `<div class="vc-long${long ? ' is-long' : ''}" data-long="${esc(label)}"><p class="${cls}" data-long-text>${lead ? `<strong>${esc(lead)}</strong> ` : ''}<span data-long-raw>${esc(t)}</span></p>
    ${long || copy ? `<div class="vc-long__acts vc-no-print">${long ? `<button class="vc-link" type="button" data-long-open>Ver completo</button>` : ''}<button class="vc-link" type="button" data-long-copy aria-label="Copiar ${esc(label.toLowerCase())}">Copiar</button></div>` : ''}</div>`;
}
export async function copyText(text) {
  const t = String(text || ''); if (!t) { toast('No hay texto para copiar'); return false; }
  try { await navigator.clipboard.writeText(t); }
  catch {   // sin permiso del portapapeles (navegadores antiguos o página sin foco)
    const a = document.createElement('textarea'); a.value = t; a.dataset.noTools = ''; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;opacity:0;inset:0 auto auto 0'; document.body.append(a); a.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* no disponible */ } a.remove();
    if (!ok) { toast('El navegador no permitió copiar: mantené presionado el texto para seleccionarlo', {kind: 'error'}); return false; }
  }
  toast('Texto copiado'); return true;
}
const labelOf = area => (area.closest('.vc-field')?.querySelector(':scope > span')?.childNodes[0]?.textContent || area.getAttribute('aria-label') || 'Texto').trim();
/** Editor ampliado: escribe en el cuadro original a cada cambio. */
export function openBigEditor(area) {
  const s = sheet(`<div class="vc-big"><textarea class="vc-big__area" data-big data-no-tools data-no-draft aria-label="${esc(labelOf(area))}">${esc(area.value)}</textarea>
    <div class="vc-big__foot"><span class="vc-muted vc-small" data-big-n></span><button class="vc-btn" type="button" data-big-copy>${icon('clipboard')}Copiar</button><button class="vc-btn vc-btn--primary" type="button" data-close>${icon('check')}Listo</button></div></div>`,
    {title: labelOf(area), wide: true, onClose: () => { if (area.isConnected) { area.dispatchEvent(new Event('change', {bubbles: true})); area.focus({preventScroll: true}); } else if (big.value !== start) void copyText(big.value); }});
  const big = $('[data-big]', s.body), start = area.value, count = () => { const t = big.value.trim(); $('[data-big-n]', s.body).textContent = t ? `${t.split(/\s+/).length} palabras · ${big.value.length} caracteres` : 'Vacío'; };
  s.host.classList.add('vc-sheet--big'); count();
  big.addEventListener('input', () => { count(); if (area.isConnected) { area.value = big.value; area.dispatchEvent(new Event('input', {bubbles: true})); } });
  s.body.addEventListener('click', e => { if (e.target.closest('[data-big-copy]')) void copyText(big.value); });
  setTimeout(() => { big.focus({preventScroll: true}); big.setSelectionRange(big.value.length, big.value.length); }, 90);
  return s;
}
const done = new WeakSet();   // sin atributos: los borradores nombran cada campo por los suyos
/** Agrega «Copiar» y «Ampliar» a los cuadros de texto que todavía no los tienen. */
export function areaTools(root = document) {
  for (const a of root.querySelectorAll?.('textarea:not([data-no-tools])') || []) {
    if (done.has(a)) continue; done.add(a); const box = a.closest('.vc-field') || a.parentElement; if (!box) continue;
    const t = document.createElement('span'); t.className = 'vc-areatools'; t.dataset.noDraft = '';
    t.innerHTML = `<button type="button" data-area-copy aria-label="Copiar el texto" title="Copiar">${icon('clipboard')}</button><button type="button" data-area-big aria-label="Ampliar el cuadro de texto" title="Ampliar">${icon('expand')}</button>`;
    box.classList.add('has-tools'); a.insertAdjacentElement('afterend', t);
  }
}
/** Se conecta una vez al arrancar: atiende los botones y prepara los cuadros que las pantallas van creando. */
export function initTexts() {
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-long-open],[data-long-copy],[data-area-copy],[data-area-big]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.matches('[data-area-copy],[data-area-big]')) { const a = b.closest('.vc-areatools').previousElementSibling; if (b.matches('[data-area-big]')) openBigEditor(a); else void copyText(a.value); return; }
    const box = b.closest('[data-long]'), text = $('[data-long-raw]', box).textContent;
    if (b.matches('[data-long-copy]')) { void copyText(text); return; }
    const s = sheet(`<p class="vc-prose vc-long__full" data-long-full>${esc(text)}</p><div class="vc-row-actions"><button class="vc-btn" type="button" data-copy-full>${icon('clipboard')}Copiar</button><button class="vc-btn vc-btn--primary" type="button" data-close>Cerrar</button></div>`, {title: box.dataset.long, wide: true});
    s.body.addEventListener('click', ev => { if (ev.target.closest('[data-copy-full]')) void copyText(text); });
  }, true);
  areaTools(); new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches('textarea')) areaTools(n.parentElement || document); else if (n.querySelector('textarea')) areaTools(n); } }).observe(document.body, {childList: true, subtree: true});
}
