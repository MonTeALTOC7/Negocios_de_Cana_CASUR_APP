import {esc, num} from '../../../core/harvest/format.js';
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
export const ICON = {hoy: svg('<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>'), lotes: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'), programa: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'), cargar: svg('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 17v3h16v-3"/>'), datos: svg('<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>'),
  compartir: svg('<path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v8h14v-8"/>'), excel: svg('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>'), filtro: svg('<path d="M4 6h16M7 12h10M10 18h4"/>'), ir: svg('<path d="M9 5l7 7-7 7"/>'), mapa: svg('<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>'), pdf: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>'), antes: svg('<path d="M15 5l-7 7 7 7"/>')};
let timer = 0;
export function toast(text, ms = 4500) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, ms); }
export const kpi = (label, value, note = '', main = false) => `<div class="co-kpi${main ? ' co-kpi--main' : ''}"><span>${esc(label)}</span><strong>${value}</strong>${note ? `<small>${note}</small>` : ''}</div>`;
/** Botón de información: abre la trazabilidad en una ventana, sin ocupar la pantalla. */
export const info = (key, label = 'Detalles') => `<button type="button" class="co-info" data-act="info" data-key="${esc(key)}" aria-label="${esc(label)}" title="${esc(label)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.1"/></svg></button>`;
/** Una hoja sobre la pantalla. El fondo la cierra solo si el toque empezó en él: arrastrar desde adentro y soltar afuera no pierde lo escrito. */
export function sheet(title, html) {
  document.querySelector('dialog.co-sheet')?.remove(); const d = document.createElement('dialog'); d.className = 'co-sheet'; d.setAttribute('aria-label', title);
  d.innerHTML = `<header><h2>${esc(title)}</h2><button type="button" class="co-btn" data-close>Cerrar</button></header><div class="co-sheet__body">${html}</div>`; let from = null; d.addEventListener('pointerdown', e => { from = e.target; }); d.addEventListener('click', e => { if ((e.target === d && from === d) || e.target.closest('[data-close],a')) d.close(); }); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
}
export const facts = rows => `<dl class="co-facts">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
/** Franja de datos cortos en una sola línea. */
export const strip = items => `<dl class="co-strip">${items.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
/** Tabla; una columna que empieza con «#» es numérica y con «+» solo se ve en computadora. */
export const grid = (heads, rows, {foot = null, caption = '', stack = false, tight = false} = {}) => { const cls = heads.map(h => { const c = [/^\+?#/.test(h) && 'n', /^\+/.test(h) && 'wide'].filter(Boolean).join(' '); return c ? ` class="${c}"` : ''; }), name = h => esc(h.replace(/^\+?#?/, '')), tr = r => `<tr>${r.map((v, i) => `<td${cls[i]}${stack ? ` data-l="${name(heads[i])}"` : ''}>${v}</td>`).join('')}</tr>`; return `<div class="co-table${stack ? ' co-table--stack' : ''}${tight ? ' co-table--tight' : ''}" tabindex="0" role="region" aria-label="${esc(caption)}"><table><thead><tr>${heads.map((h, i) => `<th scope="col"${cls[i]}>${name(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(tr).join('')}</tbody>${foot ? `<tfoot>${tr(foot)}</tfoot>` : ''}</table></div>`; };
const width = share => Math.min(100, Math.max(0, share * 100)).toFixed(1);
export const bar = (share, kind = '') => share === null || share === undefined ? '' : `<div class="co-bar${kind ? ' co-bar--' + kind : ''}" aria-hidden="true"><i style="width:${width(share)}%"></i></div>`;
/** Botones excluyentes. */
export const seg = (name, options, value, label) => `<div class="co-seg" role="group" aria-label="${esc(label)}">${options.map(([v, x]) => `<button type="button" data-act="${name}" data-value="${esc(v)}" aria-pressed="${v === value}">${esc(x)}</button>`).join('')}</div>`;
/** Barras: lo recibido sobre su referencia. Cada barra dice sus cifras al pasar, tocar o enfocar; la lectura queda en la línea de arriba. */
export function columns(items, {legend = [], caption = '', act = '', current = null, every = 1} = {}) {
  if (!items.length) return '<p class="co-muted">Sin ingresos cargados.</p>';
  const max = Math.max(...items.map(i => Math.max(i.real || 0, i.ref || 0)), 1), at = Math.max(0, current === null ? items.length - 1 : items.findIndex(i => i.key === current)), h = v => ((v || 0) / max * 100).toFixed(2);
  return `<div class="co-chart"><div class="co-chart__head"><output aria-live="polite">${items[at].tip}</output>${legend.length ? `<span class="co-legend">${legend.map(([k, x]) => `<i data-k="${k}"></i>${esc(x)}`).join('')}</span>` : ''}</div>
  <div class="co-cols" role="group" aria-label="${esc(caption)}"><span class="co-cols__max">${num(max, 0)} Ton</span>${items.map((i, n) => `<button type="button" data-tip="${esc(i.tip)}"${act ? ` data-act="${act}" data-value="${esc(i.key)}"` : ''} aria-label="${esc(String(i.tip).replace(/<[^>]+>/g, ''))}"${n === at ? ' data-on' : ''}><span class="co-col">${i.ref === undefined ? '' : `<i data-k="ref" style="height:${h(i.ref)}%"></i>`}<i data-k="real" style="height:${h(i.real)}%"></i></span><small${(items.length - 1 - n) % every ? ' data-minor' : ''}>${esc(i.label)}</small></button>`).join('')}</div></div>`;
}
export const busy = on => { document.body.setAttribute('aria-busy', String(on)); };
export function save(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
export const download = (name, text) => save(name, new Blob([text], {type: 'text/plain'}));
/* Tema: claro (el más legible al sol), oscuro o el del equipo. Es una preferencia de este equipo y no viaja en los paquetes. */
const KEY = 'casur-cosecha-tema', dark = matchMedia('(prefers-color-scheme: dark)');
export const THEMES = [['claro', 'Claro'], ['oscuro', 'Oscuro'], ['auto', 'Automático']];
export const theme = () => { try { const t = localStorage.getItem(KEY); return THEMES.some(x => x[0] === t) ? t : 'claro'; } catch { return 'claro'; } };
export function setTheme(t) { if (t) try { localStorage.setItem(KEY, t); } catch { /* sin almacenamiento: vale hasta cerrar */ } const v = t || theme(); document.documentElement.dataset.tema = v === 'oscuro' || (v === 'auto' && dark.matches) ? 'oscuro' : 'claro'; }
dark.addEventListener('change', () => setTheme());
