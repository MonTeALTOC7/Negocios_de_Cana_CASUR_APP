import {esc} from '../../../core/harvest/format.js';
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
export const ICON = {hoy: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'), lotes: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'), programa: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>'), cargar: svg('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 17v3h16v-3"/>'), datos: svg('<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>')};
let timer = 0;
export function toast(text, ms = 4500) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, ms); }
export const kpi = (label, value, note = '', main = false) => `<div class="co-kpi${main ? ' co-kpi--main' : ''}"><span>${esc(label)}</span><strong>${value}</strong>${note ? `<small>${note}</small>` : ''}</div>`;
export const facts = rows => `<dl class="co-facts">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
/** Tabla; una columna que empieza con «#» es numérica. */
export const grid = (heads, rows, {foot = null, caption = '', stack = false} = {}) => { const cls = heads.map(h => h.startsWith('#') ? ' class="n"' : ''), tr = (r, c = '') => `<tr${c}>${r.map((v, i) => `<td${cls[i]}${stack ? ` data-l="${esc(heads[i].replace('#', ''))}"` : ''}>${v}</td>`).join('')}</tr>`; return `<div class="co-table${stack ? ' co-table--stack' : ''}" tabindex="0" role="region" aria-label="${esc(caption)}"><table><thead><tr>${heads.map((h, i) => `<th scope="col"${cls[i]}>${esc(h.replace(/^#/, ''))}</th>`).join('')}</tr></thead><tbody>${rows.map(r => tr(r)).join('')}</tbody>${foot ? `<tfoot>${tr(foot)}</tfoot>` : ''}</table></div>`; };
export const bar = share => share === null ? '' : `<div class="co-bar" aria-hidden="true"><i style="width:${Math.min(100, Math.max(0, share * 100)).toFixed(1)}%"></i></div>`;
export const busy = on => { document.body.setAttribute('aria-busy', String(on)); };
export function download(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type: 'text/plain'})); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
