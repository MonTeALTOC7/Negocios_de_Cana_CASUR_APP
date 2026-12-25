/* Tema de la pantalla: claro (inicial, el más legible al sol), oscuro o el del teléfono. Es una preferencia de este
   equipo: no se sincroniza. index.html la aplica antes de pintar; aquí se cambia y se sigue al teléfono en «Automático». */
const KEY = 'casur-visitas-tema', dark = matchMedia('(prefers-color-scheme: dark)');
export const THEMES = [['claro', 'Claro'], ['oscuro', 'Oscuro'], ['auto', 'Automático']];
export const theme = () => { try { const t = localStorage.getItem(KEY); return THEMES.some(x => x[0] === t) ? t : 'claro'; } catch { return 'claro'; } };
const paint = () => { const t = theme(); document.documentElement.dataset.tema = t === 'oscuro' || (t === 'auto' && dark.matches) ? 'oscuro' : 'claro'; };
export const themeHtml = () => `<div class="vc-seg vc-seg--wrap" role="group" aria-label="Tema de la pantalla" data-theme-pick>${THEMES.map(([id, label]) => `<button type="button" data-theme="${id}" aria-pressed="${theme() === id}">${label}</button>`).join('')}</div>`;
export function initTheme() {
  paint(); dark.addEventListener('change', paint);
  document.addEventListener('click', e => { const b = e.target.closest('[data-theme]'); if (!b) return; try { localStorage.setItem(KEY, b.dataset.theme); } catch { /* sin almacenamiento: vale hasta cerrar */ } paint(); for (const x of document.querySelectorAll('[data-theme]')) x.setAttribute('aria-pressed', String(x.dataset.theme === b.dataset.theme)); });
}
