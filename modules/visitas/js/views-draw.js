/* Dibujar sobre una foto (UX05 F3.1). Pantalla completa, pensada para el dedo. Trabaja sobre una copia en pantalla: el
   archivo original no se abre para escribir. Lo dibujado se guarda como datos de la ficha y queda en borrador en cada
   trazo: una llamada, Atrás o cerrar la app no lo pierden. */
import {$, esc, toast, sheet, askBox} from './ui.js';
import {icon} from './icons.js';
import {pushOverlay} from './nav.js';
import {openDraft, once} from './drafts.js';
import {photoBitmap} from './labels.js';
import * as M from './model.js';
import * as A from './annotations.js';

const ICON = {flecha: '<path d="M5 19 19 5M10 5h9v9"/>', circulo: '<ellipse cx="12" cy="12" rx="8.5" ry="7"/>', trazo: '<path d="M4 16c3-9 6-9 7-3s4 5 9-5"/>', texto: '<path d="M5 6h14M12 6v13M9 19h6"/>'};
const svg = p => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const HINT = {flecha: 'Arrastrá hacia lo que querés señalar', circulo: 'Arrastrá para rodear la zona', trazo: 'Dibujá con el dedo', texto: 'Tocá donde va el texto'};
let openNow = false;

/** Abre el editor. Resuelve el registro guardado, null si no hubo cambios o si se salió sin guardar. */
export async function openDraw(id) {
  if (openNow) return null; openNow = true;
  let base, bmp; try { base = await M.getLive('photos', id, 'La fotografía no existe en este teléfono.'); if (!base.blob) throw Error('El original no está en este teléfono: descargalo para dibujar.'); bmp = await photoBitmap(base.blob); if (!bmp) throw Error('Este formato de imagen no se puede mostrar para dibujar.'); }
  catch (e) { openNow = false; toast(e.message, {kind: 'error'}); return null; }
  const real = {w: bmp.width, h: bmp.height}, k = Math.min(1, 1800 / Math.max(real.w, real.h)), W = Math.round(real.w * k), H = Math.round(real.h * k);
  const pic = document.createElement('canvas'); pic.width = W; pic.height = H; pic.getContext('2d').drawImage(bmp, 0, 0, W, H); bmp.close?.();
  return new Promise(resolve => {
    let items = [...(base.annotations?.items || [])], from = base.annotations ?? null, tool = 'flecha', sel = null, undo = [], redo = [], view = {z: 1, x: 0, y: 0}, s = 1, live = null, open = true;
    const host = document.createElement('div'); host.className = 'vc-draw'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); host.setAttribute('aria-label', 'Dibujar sobre la foto');
    host.innerHTML = `<header class="vc-draw__bar"><button class="vc-btn vc-btn--sm vc-draw__btn" type="button" data-d="cancel">Cancelar</button>
        <span class="vc-draw__hist"><button class="vc-icon-btn vc-icon-btn--dark" type="button" data-d="undo" aria-label="Deshacer">${icon('undo')}</button><button class="vc-icon-btn vc-icon-btn--dark vc-draw__redo" type="button" data-d="redo" aria-label="Rehacer">${icon('undo')}</button></span>
        <button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-d="save">${icon('check')}Listo</button></header>
      <div class="vc-draw__stage" data-stage><canvas data-draw-canvas aria-label="Fotografía para dibujar"></canvas></div>
      <footer class="vc-draw__foot"><div class="vc-draw__sel"><span data-draw-hint role="status"></span><span class="vc-draw__acts" data-draw-acts></span></div>
        <div class="vc-draw__tools" role="group" aria-label="Herramienta">${A.TOOLS.map(t => `<button type="button" data-tool="${t.id}">${svg(ICON[t.id])}<span>${t.label}</span></button>`).join('')}</div></footer>`;
    document.body.append(host); document.body.classList.add('vc-locked');
    const canvas = $('[data-draw-canvas]', host), stage = $('[data-stage]', host), ctx = canvas.getContext('2d');
    const now = () => A.cleanAnnotations({items}, real), dirty = () => JSON.stringify(now()) !== JSON.stringify(A.cleanAnnotations(from));
    const draft = openDraft({form: 'dibujo', key: id, title: 'Dibujo en una foto', hash: `#/evidencia/${id}?dibujar=1`});
    draft.bind(host, {extra: () => ({annotations: now(), from}), restore: x => { items = [...(x.annotations?.items || [])]; from = x.from ?? null; }});
    if (draft.restored && dirty()) toast('Se recuperó el dibujo que no habías guardado');

    /* Pantalla ↔ imagen: `view.z` es el acercamiento; la foto nunca se pierde de vista. */
    const size = () => ({w: stage.clientWidth, h: stage.clientHeight});
    function clampView() { const {w, h} = size(); s = Math.min(w / W, h / H) * view.z; const iw = W * s, ih = H * s; view.x = iw <= w ? (w - iw) / 2 : Math.min(0, Math.max(w - iw, view.x)); view.y = ih <= h ? (h - ih) / 2 : Math.min(0, Math.max(h - ih, view.y)); }
    function paint() {
      if (!open) return; const {w, h} = size(), d = Math.min(3, devicePixelRatio || 1); if (!w || !h) return;
      if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
      clampView(); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h); ctx.translate(view.x, view.y); ctx.scale(s, s); ctx.drawImage(pic, 0, 0);
      A.drawAnnotations(ctx, {items: live ? [...items, live] : items}, {w: W, h: H});
      const it = items.find(i => i.id === sel); if (it) for (const [x, y] of A.handlesOf(ctx, it, W, H)) { ctx.beginPath(); ctx.arc(x, y, 10 / s, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3 / s; ctx.strokeStyle = '#23647A'; ctx.stroke(); }
    }
    let raf = 0; const repaint = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
    function ui() {
      const it = items.find(i => i.id === sel), name = t => A.TOOLS.find(x => x.id === t).label;
      for (const b of host.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
      $('[data-d="undo"]', host).disabled = !undo.length; $('[data-d="redo"]', host).disabled = !redo.length;
      $('[data-draw-hint]', host).textContent = it ? `${name(it.t)} seleccionad${it.t === 'flecha' ? 'a' : 'o'}: arrastrá para mover` : HINT[tool];
      const acts = (it ? (it.t === 'texto' ? '<button class="vc-btn vc-btn--sm vc-draw__btn" type="button" data-d="edit">Cambiar</button>' : '') + `<button class="vc-btn vc-btn--sm vc-draw__btn" type="button" data-d="remove">${icon('trash')}Quitar</button>` : items.length ? '<button class="vc-btn vc-btn--sm vc-draw__btn" type="button" data-d="clear">Quitar todos</button>' : '');
      const box = $('[data-draw-acts]', host); if (box.innerHTML !== acts) box.innerHTML = acts; repaint();
    }
    const commit = next => { undo.push(items); if (undo.length > 60) undo.shift(); redo = []; items = next; draft.mark(); ui(); };
    const room = () => { if (items.length < A.LIMITS.items) return true; toast(`Hasta ${A.LIMITS.items} dibujos por foto. Quitá alguno para agregar otro.`); return false; };
    async function askText(value = '') {
      return new Promise(res => { let out = null; const sh = sheet(`<label class="vc-field"><span>Texto sobre la foto (hasta ${A.LIMITS.text} letras)</span><input class="vc-input" type="text" maxlength="${A.LIMITS.text}" data-draw-text data-autofocus enterkeyhint="done" value="${esc(value)}"></label><div class="vc-row-actions"><button class="vc-btn" type="button" data-close>Cancelar</button><button class="vc-btn vc-btn--primary" type="button" data-ok>${icon('check')}Poner texto</button></div>`, {title: 'Texto', onClose: () => res(out)});
        const ok = () => { out = $('[data-draw-text]', sh.body).value.trim(); sh.close(); }; $('[data-ok]', sh.body).onclick = ok; $('[data-draw-text]', sh.body).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }); });
    }

    /* Un dedo dibuja, mueve o cambia el tamaño; dos dedos acercan y desplazan. */
    const ptrs = new Map(); let act = null, pinch = null;
    const at = e => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return {sx: x, sy: y, x: (x - view.x) / s, y: (y - view.y) / s}; };
    const pair = () => { const [a, b] = [...ptrs.values()]; return {d: Math.hypot(a.sx - b.sx, a.sy - b.sy) || 1, cx: (a.sx + b.sx) / 2, cy: (a.sy + b.sy) / 2}; };
    canvas.addEventListener('pointerdown', e => {
      if (e.button > 0) return; e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch { /* puntero ya suelto */ } const p = at(e); ptrs.set(e.pointerId, p);
      if (ptrs.size === 2) { if (act?.before) items = act.before; act = null; live = null; pinch = {...pair(), z: view.z, x: view.x, y: view.y}; repaint(); return; }
      if (ptrs.size > 2) return;
      const tol = 22 / s, cur = items.find(i => i.id === sel), n = cur ? A.handlesOf(ctx, cur, W, H).findIndex(([x, y]) => Math.hypot(x - p.x, y - p.y) <= tol * 1.1) : -1;
      if (n >= 0) { act = {kind: 'resize', id: cur.id, n, before: items, p}; return; }
      const hit = cur && A.hits(ctx, cur, p.x, p.y, W, H, tol) ? cur : [...items].reverse().find(i => A.hits(ctx, i, p.x, p.y, W, H, tol * 0.8));
      act = hit ? {kind: 'move', id: hit.id, before: items, p, last: p} : {kind: 'new', p, pts: [p.x / W, p.y / H], had: sel}; if (hit) { sel = hit.id; ui(); }
    });
    canvas.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return; const p = at(e); ptrs.set(e.pointerId, p);
      if (pinch && ptrs.size >= 2) { const q = pair(), z = Math.min(6, Math.max(1, pinch.z * q.d / pinch.d)), f = z / pinch.z; view = {z, x: q.cx - (pinch.cx - pinch.x) * f, y: q.cy - (pinch.cy - pinch.y) * f}; repaint(); return; }
      if (!act) return; const far = Math.hypot(p.sx - act.p.sx, p.sy - act.p.sy) > 6, x = Math.min(1, Math.max(0, p.x / W)), y = Math.min(1, Math.max(0, p.y / H)); if (far) act.moved = true;
      if (!act.moved) return;
      if (act.kind === 'move') items = act.before.map(i => i.id === act.id ? A.moveItem(i, (p.x - act.p.x) / W, (p.y - act.p.y) / H) : i);
      else if (act.kind === 'resize') items = act.before.map(i => i.id === act.id ? A.resizeItem(ctx, i, act.n, x, y, W, H) : i);
      else if (tool !== 'texto') { if (tool === 'trazo') { act.pts.push(x, y); live = {id: '·', t: 'trazo', p: act.pts}; } else live = {id: '·', t: tool, p: [act.pts[0], act.pts[1], x, y]}; }
      repaint();
    });
    const up = async e => {
      if (!ptrs.delete(e.pointerId)) return; if (pinch) { if (ptrs.size < 2) pinch = null; if (!ptrs.size) act = null; return; }
      const a = act, fig = live; act = null; live = null; if (!a) return;
      if (e.type === 'pointercancel') { if (a.before) items = a.before; ui(); return; }
      if (a.kind !== 'new') { if (a.moved) { const next = items; items = a.before; commit(next); } else ui(); return; }
      if (tool === 'texto') {
        if (a.moved) { ui(); return; } if (a.had) { sel = null; ui(); return; } if (!room()) return;
        const x = Math.min(1, Math.max(0, a.p.x / W)), y = Math.min(1, Math.max(0, a.p.y / H)), t = await askText(); if (!t || !open) return;
        const it = {id: A.nextId(items), t: 'texto', p: [x, y], s: t}; sel = it.id; commit([...items, it]); return;
      }
      if (!fig) { sel = null; ui(); return; }   // un toque en vacío suelta la selección
      if (!room()) { ui(); return; }
      const it = A.cleanAnnotations({items: [{...fig, id: A.nextId(items), p: fig.t === 'trazo' ? A.simplify(fig.p, W / H) : fig.p}]}, real)?.items[0]; if (it) { sel = it.id; commit([...items, it]); } else ui();
    };
    canvas.addEventListener('pointerup', e => void up(e)); canvas.addEventListener('pointercancel', e => void up(e));
    canvas.addEventListener('wheel', e => { e.preventDefault(); const p = at(e), z = Math.min(6, Math.max(1, view.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))), f = z / view.z; view = {z, x: p.sx - (p.sx - view.x) * f, y: p.sy - (p.sy - view.y) * f}; repaint(); }, {passive: false});

    const release = pushOverlay(() => leave(), host), ro = new ResizeObserver(repaint); ro.observe(stage);
    const close = value => { if (!open) return; open = false; openNow = false; ro.disconnect(); release(); host.remove(); document.removeEventListener('keydown', keys); pic.width = pic.height = 0; if (!$('.vc-sheet') && !$('.vc-lightbox')) document.body.classList.remove('vc-locked'); resolve(value); };
    /** Atrás o cerrar por fuera: lo dibujado queda en borrador y se retoma con un toque. */
    const leave = () => { if (!open) return; if (dirty()) { const ok = draft.leave(); close(null); if (ok) toast('El dibujo quedó en borrador', {actions: [{label: 'Retomar', run: () => { void openDraw(id).then(async r => { if (r) (await import('./views-main.js')).refresh(); }); }}]}); } else { draft.done(); close(null); } };
    async function save() {
      const next = now(); if (!dirty()) { draft.done(); close(null); return; }
      try {
        const {saveWithCompare} = await import('./views-edit.js'), saved = await saveWithCompare('photos', {...base, annotations: from}, {...base, annotations: next});
        if (saved === undefined) return;   // volvió de comparar sin guardar: sigue en el editor
        draft.done(); close(saved || null); toast(next ? 'Dibujo guardado. La foto original no cambió.' : 'Dibujos quitados. La foto original no cambió.');
      } catch (e) { toast('No se pudo guardar el dibujo: ' + e.message, {kind: 'error'}); }
    }
    const step = (a, b) => { if (!a.length) return; b.push(items); items = a.pop(); if (!items.some(i => i.id === sel)) sel = null; draft.mark(); ui(); };
    const remove = () => { if (!sel) return; const next = items.filter(i => i.id !== sel); sel = null; commit(next); };
    host.addEventListener('click', async e => {
      const t = e.target.closest('[data-tool]'); if (t) { tool = t.dataset.tool; sel = null; ui(); return; }
      const b = e.target.closest('[data-d]'); if (!b) return; const d = b.dataset.d;
      if (d === 'undo') step(undo, redo); else if (d === 'redo') step(redo, undo); else if (d === 'remove') remove();
      else if (d === 'clear') { sel = null; commit([]); toast('Dibujos quitados de la pantalla. Tocá «Listo» para guardar.', {actions: [{label: 'Deshacer', run: () => step(undo, redo)}]}); }
      else if (d === 'edit') { const it = items.find(i => i.id === sel), v = it && await askText(it.s); if (v && v !== it.s && open) commit(items.map(i => i.id === it.id ? {...i, s: v} : i)); }
      else if (d === 'save') await once('dibujo:' + id, save, b);
      else if (d === 'cancel') {
        if (dirty()) { const r = await askBox('<p>El dibujo tiene cambios sin guardar.</p>', [{id: 'save', label: 'Guardar el dibujo', kind: 'primary'}, {id: 'drop', label: 'Descartar los cambios', kind: 'danger'}], {title: 'Salir sin guardar'}); if (!r || !open) return; if (r === 'save') { await once('dibujo:' + id, save); return; } }
        draft.done(); close(null);
      }
    });
    const keys = e => { if ($('.vc-sheet')) return; if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } else if (e.key === 'Escape') leave(); };
    document.addEventListener('keydown', keys);
    void document.fonts?.load?.('700 24px Inter').then(repaint, () => {}); ui();
  });
}
/** Capa de dibujos sobre una foto en pantalla: no toca la imagen y cae en el mismo punto que en la etiqueta. */
export function overlayDrawings(img, annotations) {
  if (!A.hasDrawings(annotations)) return; const c = document.createElement('canvas'); c.className = 'vc-drawlayer'; c.setAttribute('aria-hidden', 'true'); c.dataset.drawLayer = '';
  const paint = () => { const w = img.clientWidth, h = img.clientHeight, nw = img.naturalWidth, nh = img.naturalHeight; if (!w || !nw || !c.isConnected) return; const k = Math.min(w / nw, h / nh), d = Math.min(3, devicePixelRatio || 1), iw = nw * k, ih = nh * k; c.width = Math.round(iw * d); c.height = Math.round(ih * d); Object.assign(c.style, {width: iw + 'px', height: ih + 'px', left: img.offsetLeft + (w - iw) / 2 + 'px', top: img.offsetTop + (h - ih) / 2 + 'px'}); A.drawAnnotations(c.getContext('2d'), annotations, {w: c.width, h: c.height}); };
  img.after(c); if (img.complete) paint(); img.addEventListener('load', paint); new ResizeObserver(paint).observe(img);
}
