/* F4 · Pantallas de la subida selectiva: estado de cada foto, elección individual o en conjunto, aviso antes de usar una copia
   y exportación de originales. Nada se sube ni se comparte sin un toque de la persona. */
import {$, $$, esc, toast, askBox, confirmBox, download, sheet} from './ui.js';
import {icon} from './icons.js';
import {once} from './drafts.js';
import * as store from './store.js';
import * as SY from './sync.js';
import {atRisk, backupStateOf, cloudStateOf, refreshBackupIndex, BACKUP_STATES} from './photos.js';
import {CLOUD_STATES, SHOWN_STATES, cloudKind, hasOnlyCopy, hasOriginal, isManaged, isStaleCopy, originalSize, shownState} from './photo-file.js';
import {KINDS, cancelCloud, chooseCloud, choiceProblem, prepareCloud} from './cloud.js';
import {buildBackup, markExported} from './backup.js';

export const bytesText = n => n >= 1e9 ? `${(n / 1e9).toLocaleString('es-NI', {maximumFractionDigits: 2})} GB` : n >= 1e6 ? `${(n / 1e6).toLocaleString('es-NI', {maximumFractionDigits: 1})} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
const photosN = n => `${n} foto${n === 1 ? '' : 's'}`;
/** Marca de la miniatura en las listas (solo fotos con subida selectiva: las anteriores siguen como siempre). */
export const cloudTag = p => { if (!isManaged(p)) return ''; const c = cloudStateOf(p), st = c.state, v = SHOWN_STATES[shownState(c, SY.isSyncing())]; return `<i class="${st === 'original' && !c.issue ? '' : 'is-warn'}" data-cloud-tag="${st}" title="${esc(v.label)}">${esc(v.tag || v.short)}</i>`; };
/** Estado de la nube en palabras, con el archivo anterior si se está cambiando por uno mejor. */
export function cloudText(p) {
  const s = cloudStateOf(p);
  return s.state === 'pendiente' ? `${SY.isSyncing() && !s.issue ? 'Sincronizando' : CLOUD_STATES.pendiente.label}: ${KINDS[cloudKind(p)].toLowerCase()}${p.cloudSize ? ` (${bytesText(p.cloudSize)})` : ''}${s.issue ? ' · requiere atención' : ''}${s.was ? `. Mientras tanto, en la nube está la ${KINDS[s.was].toLowerCase()}` : ''}` : `${CLOUD_STATES[s.state].label}${s.state === 'copia' && p.cloudSize ? ` (${bytesText(p.cloudSize)}${savedText(originalSize(p), p.cloudSize)})` : ''}${s.issue ? '. El último cambio no se pudo enviar' : ''}`;
}
const savedText = (from, to) => from > to ? `, ${Math.round((1 - to / from) * 100)} % menos que el original` : '';
const PICK = {
  copia: ['Preparar copia optimizada', 'La habitual: entre 200 y 500 KB. Se ve el resultado antes de subir.'], detalle: ['Copia de más detalle', 'Hasta 2 MB, para ampliar hojas, plagas o daños pequeños.'],
  mini: ['Solo una miniatura', 'Hasta 60 KB. Sirve para reconocerla, no para ampliarla.'], original: ['Subir el original', 'Excepción: los bytes de la cámara. Es lo que más espacio ocupa.']};
/** Tarjeta «En la nube» de una foto: qué hay, qué falta y qué se puede subir. */
export function cloudCard(p) {
  const s = cloudStateOf(p), shown = shownState(s, SY.isSyncing()), managed = isManaged(p), can = k => managed && !choiceProblem(p, k, cloudSync(p)), size = originalSize(p) || 0, picks = ['copia', 'detalle', 'mini', 'original'].filter(can), zip = backupStateOf(p);
  const btn = (k, main) => `<button class="vc-btn vc-btn--block ${main ? 'vc-btn--primary' : ''}" type="button" data-cloud-pick="${k}"><span>${PICK[k][0]}${k === 'original' ? ` (${bytesText(size)})` : ''}<small>${PICK[k][1]}</small></span></button>`, [first, ...rest] = s.state === 'solo-local' ? picks : ['', ...picks];
  return `<section class="vc-card" data-cloud data-cloud-state="${s.state}" data-cloud-shown="${shown}"><div class="vc-card__head"><h2>${icon('sync')}En la nube</h2><span class="vc-chip ${shown === 'error' ? 'vc-chip--err' : s.state === 'original' || s.state === 'copia' ? 'vc-chip--ok' : s.state === 'pendiente' ? 'vc-chip--warn' : 'vc-chip--ghost'}" data-cloud-chip>${esc(SHOWN_STATES[shown].short)}</span></div>
    <p data-cloud-text>${esc(cloudText(p))}.${s.state === 'solo-local' && hasOriginal(p) ? ' La foto y su ficha quedan aquí hasta que elijas qué subir. El resto del registro se sincroniza igual.' : ''}</p>
    ${first ? `<div class="vc-ask" role="group" aria-label="Qué subir">${btn(first, first === 'copia')}</div>` : ''}
    ${rest.length ? `<details class="vc-details vc-cloud__more" data-cloud-more><summary>${first ? 'Otras opciones' : 'Subir una versión mejor'}${icon('chevron')}</summary><div class="vc-details__body"><div class="vc-ask" role="group" aria-label="Otras opciones de subida">${rest.map(k => btn(k)).join('')}</div></div></details>` : ''}
    ${atRisk(p) ? `<p class="vc-note vc-note--warn" data-risk>${icon('alert')}<span><strong>El original está solo en este teléfono.</strong> ${zip === 'exportada' ? 'Hay un ZIP descargado, pero falta comprobarlo.' : 'Si el teléfono se pierde o se daña, no se recupera.'}</span></p>` : `<p class="vc-muted vc-small">${esc(BACKUP_STATES[zip] || '')}.</p>`}
    <div class="vc-row-actions vc-row-actions--start">${managed && s.state === 'pendiente' && hasOriginal(p) ? '<button class="vc-btn vc-btn--sm" type="button" data-cloud-cancel>Cancelar la subida</button>' : ''}${hasOriginal(p) ? `<button class="vc-btn vc-btn--sm" type="button" data-export-one>${icon('archive')}Exportar el original en ZIP</button>` : ''}</div></section>`;
}
let syncs = new Map();
const cloudSync = p => syncs.get('photos:' + p.id) || null;
export async function loadCloud() { syncs = new Map((await store.all('syncState')).map(s => [s.key, s])); await refreshBackupIndex(); }

const skippedText = list => { const by = new Map(); for (const x of list) by.set(x.reason, (by.get(x.reason) || 0) + 1); return [...by].map(([r, n]) => `${n}: ${r}`).join(' · '); };
/** Consumo en el servidor antes de subir originales. */
async function confirmOriginal(photos) {
  const total = photos.reduce((n, p) => n + (originalSize(p) || 0), 0), q = (await SY.summary()).quota?.bytes, left = q?.block ? q.block - q.used : null;
  return confirmBox(`Se ${photos.length === 1 ? 'subirá el original' : `subirán ${photos.length} originales`}: ${bytesText(total)} del espacio de fotografías y de tus datos móviles.${left !== null ? ` Quedan ${bytesText(Math.max(0, left))} disponibles en el servidor.` : ''}${left !== null && total > left ? ' No alcanza para todos: los que no entren quedarán en el teléfono.' : ''} ¿Subir?`, {ok: `Subir ${bytesText(total)}`});
}
async function apply(ids, kind, files = null) {
  if (ids.length > 1 && !files) toast(`Preparando ${photosN(ids.length)}…`, {ms: 60000});
  const r = await chooseCloud(ids, kind, {files, onProgress: (i, n) => { if (n > 1 && i > 1 && !files) toast(`Preparando ${i} de ${n}…`, {ms: 60000}); }});
  toast(`${r.done ? `${photosN(r.done)} por subir · ${bytesText(r.bytes)}` : 'No se eligió ninguna foto'}${r.skipped.length ? `. Sin cambios en ${r.skipped.length} (${skippedText(r.skipped)})` : ''}`, {kind: r.done ? 'info' : 'error', ms: r.skipped.length ? 9000 : 4000});
  if (r.done) void SY.syncNow();
  return r;
}
/** Revisión antes de subir: el archivo ya está preparado y se ve su peso real. Solo «Subir» lo manda, y sube exactamente ese archivo.
 *  Resuelve true si se eligió subir. */
export function reviewCloud(photos, kind) {
  return new Promise(resolve => {
    const one = photos.length === 1 ? photos[0] : null, kinds = ['copia', 'detalle', 'mini'].filter(k => photos.some(p => !choiceProblem(p, k, cloudSync(p)))), made = new Map(), urls = [];
    let alive = true, view = 'copia', answer = false; if (!kinds.includes(kind)) kind = kinds[0];
    const s = sheet(`<div class="vc-cloudrev" data-cloud-review>${one ? `<div class="vc-cloudrev__pic" data-rev-pic><img alt="" data-rev-img><span class="vc-lab__busy" role="status" data-rev-busy>Preparando…</span></div>
        <div class="vc-seg" role="group" aria-label="Comparar"><button type="button" data-rev-view="copia" aria-pressed="true">Para la nube</button><button type="button" data-rev-view="original" aria-pressed="false">Original</button></div><p class="vc-muted vc-small">Tocá la foto para ampliarla y comparar el detalle.</p>` : `<p data-bulk-review>${photosN(photos.length)} elegidas. Los originales de este teléfono no cambian.</p>`}
      ${kinds.length > 1 ? `<div class="vc-seg vc-seg--wrap" role="group" aria-label="Tipo de copia">${kinds.map(k => `<button type="button" data-rev-kind="${k}" aria-pressed="${k === kind}">${{copia: 'Habitual', detalle: 'Más detalle', mini: 'Miniatura'}[k]}</button>`).join('')}</div>` : ''}
      <dl class="vc-cloudrev__sum" data-rev-sum aria-live="polite"></dl><p class="vc-note vc-note--warn" data-rev-skip hidden></p>
      <div class="vc-lab__bar"><button class="vc-btn" type="button" data-close>Todavía no</button><button class="vc-btn vc-btn--primary" type="button" data-cloud-ok disabled>Preparando…</button></div></div>`,
      {title: one ? 'Revisar antes de subir' : 'Subir copias optimizadas', onClose: () => { alive = false; urls.forEach(u => URL.revokeObjectURL(u)); resolve(answer); }});
    s.host.classList.add('vc-sheet--lab');
    const src = blob => { if (!blob) return ''; const u = URL.createObjectURL(blob); urls.push(u); return u; }, orig = one ? src(one.blob) : '';
    const paint = () => {
      const r = made.get(kind), ok = $('[data-cloud-ok]', s.body), n = r?.files.size || 0; for (const b of $$('[data-rev-kind]', s.body)) b.setAttribute('aria-pressed', String(b.dataset.revKind === kind)); for (const b of $$('[data-rev-view]', s.body)) b.setAttribute('aria-pressed', String(b.dataset.revView === view));
      ok.disabled = !n; ok.textContent = !r ? 'Preparando…' : n ? `Subir ${one ? '' : photosN(n) + ' · '}${bytesText(r.after)}` : 'No hay nada para subir';
      const row = (k, v, id) => `<div><dt>${k}</dt><dd data-rev-${id}>${v}</dd></div>`, f = one && r ? r.files.get(one.id) : null;
      $('[data-rev-sum]', s.body).innerHTML = row(one ? 'Original' : 'Originales', bytesText(r ? r.before || photos.reduce((a, p) => a + p.blob.size, 0) : photos.reduce((a, p) => a + p.blob.size, 0)), 'before') + row('Para la nube', !r ? '…' : n ? `${bytesText(r.after)}${f?.w ? `<small>${f.w} × ${f.h} px</small>` : ''}` : '—', 'after') + row('Ahorro', !r ? '…' : n ? `${Math.max(0, Math.round((1 - r.after / r.before) * 100))} %` : '—', 'saved');
      const sk = $('[data-rev-skip]', s.body); sk.hidden = !r?.skipped.length; sk.textContent = r?.skipped.length ? (one ? r.skipped[0].reason : `Quedan afuera ${r.skipped.length} (${skippedText(r.skipped)})`) + '.' : '';
      if (one) { const url = view === 'original' ? orig : f ? (r.url ||= src(f)) : ''; const img = $('[data-rev-img]', s.body); if (url && img.src !== url) img.src = url; $('[data-rev-busy]', s.body).hidden = !!r; }
    };
    const load = async () => {
      paint(); if (made.has(kind)) return; const k = kind;
      const r = await prepareCloud(photos.map(p => p.id), k, {stop: () => !alive || kind !== k, onProgress: (i, n) => { if (alive && n > 1 && kind === k) $('[data-cloud-ok]', s.body).textContent = `Preparando ${i} de ${n}…`; }});
      if (!alive || (r.files.size + r.skipped.length < photos.length)) return; made.set(k, r); if (kind === k) paint();
    };
    const go = () => void load().catch(e => { toast(e.message, {kind: 'error', ms: 7000}); });
    s.body.addEventListener('click', async e => {
      const pic = e.target.closest('[data-rev-pic]'); if (pic) { const im = $('img', pic), b = im.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height; if (pic.classList.toggle('is-zoom')) { pic.scrollLeft = im.offsetWidth * x - pic.clientWidth / 2; pic.scrollTop = im.offsetHeight * y - pic.clientHeight / 2; } return; }
      const v = e.target.closest('[data-rev-view]'), k = e.target.closest('[data-rev-kind]'), ok = e.target.closest('[data-cloud-ok]');
      if (v) { view = v.dataset.revView; paint(); } else if (k && k.dataset.revKind !== kind) { kind = k.dataset.revKind; go(); }
      else if (ok && made.get(kind)?.files.size) { ok.disabled = true; const r = made.get(kind); answer = true; try { await apply([...r.files.keys()], kind, r.files); } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); } s.close(); }
    });
    go();
  });
}
/** Acciones de la tarjeta y su repintado cuando la sincronización avanza. */
export function bindCloud(el, id, {onChange = async () => {}} = {}) {
  let timer = null;
  const paint = async () => { const box = $('[data-cloud]', el), p = await store.get('photos', id); if (!box?.isConnected || !p) return; await loadCloud(); const html = cloudCard(p); if (box.isConnected && box.dataset.html !== html) { const t = document.createElement('template'); t.innerHTML = html; const next = t.content.firstElementChild; next.dataset.html = html; box.replaceWith(next); } };
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (!el.isConnected) { offs.forEach(f => f()); return; } void paint(); }, 250); };
  const offs = [SY.onSync(later), store.onLocalChange(later), store.onExternalChange(later)];
  el.addEventListener('click', async e => {
    const pick = e.target.closest('[data-cloud-pick]'), cancel = e.target.closest('[data-cloud-cancel]'), exp = e.target.closest('[data-export-one]'), b = pick || cancel || exp; if (!b) return;
    await once('nube:' + id, async () => {
      try {
        if (exp) { await exportOriginals([id]); await paint(); return; }
        if (cancel) { await cancelCloud(id); toast('Subida cancelada: la foto sigue en este teléfono'); await paint(); await onChange(); return; }
        const p = await store.get('photos', id), kind = pick.dataset.cloudPick;
        if (kind === 'original') { if (!await confirmOriginal([p])) return; await apply([id], kind); } else if (!await reviewCloud([p], kind)) return;
        await paint(); await onChange();
      } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); }
    }, b);
  });
}
/** Elección en conjunto desde la selección múltiple. */
export async function openCloudBulk(refs, after) {
  await loadCloud(); const photos = (await Promise.all(refs.map(r => store.get('photos', r.id)))).filter(Boolean);
  const fit = k => photos.filter(p => !choiceProblem(p, k, cloudSync(p))), n = {mini: fit('mini'), copia: fit('copia'), detalle: fit('detalle'), original: fit('original')}, total = n.original.reduce((a, p) => a + (originalSize(p) || 0), 0);
  if (!Object.values(n).some(l => l.length)) { toast(`Ninguna de las elegidas necesita subirse (${skippedText(photos.map(p => ({reason: choiceProblem(p, 'original', cloudSync(p))})))})`, {ms: 8000}); return; }
  const opt = (id, label, sub, kind) => n[id].length ? [{id, label, sub: `${photosN(n[id].length)} · ${sub}`, kind}] : [];
  const kind = await askBox(`<p data-bulk-cloud>${photosN(photos.length)} elegida${photos.length === 1 ? '' : 's'}: ${bytesText(photos.reduce((a, p) => a + (originalSize(p) || 0), 0))} en originales, que no cambian.</p>`, [
    ...opt('copia', 'Copias optimizadas', 'habitual, de 200 a 500 KB cada una', 'primary'), ...opt('detalle', 'Copias de más detalle', 'hasta 2 MB cada una'), ...opt('mini', 'Solo miniaturas', 'hasta 60 KB cada una'),
    ...opt('original', 'Originales', `excepción: ${bytesText(total)} en total`), {id: 'no', label: 'Todavía no'}], {title: 'Qué subir a la nube'});
  if (!kind || kind === 'no') return;
  if (kind === 'original') { if (!await confirmOriginal(n.original)) return; await apply(n.original.map(p => p.id), kind); } else if (!await reviewCloud(n[kind], kind)) return;
  await loadCloud(); await after?.();
}
/** Alerta de originales que existen solo en este teléfono. */
export function riskNote(list, {action = false} = {}) {
  if (!list.length) return '';
  const size = list.reduce((n, p) => n + p.blob.size, 0), going = list.filter(p => cloudStateOf(p).state === 'pendiente' && cloudKind(p) === 'original').length, zip = list.filter(p => backupStateOf(p) === 'exportada').length;
  return `<div class="vc-note vc-note--warn" style="display:block;margin-bottom:10px" data-risk-note><p><strong>${list.length === 1 ? 'Un original existe' : `${list.length} originales existen`} solo en este teléfono</strong> (${bytesText(size)}).${going ? ` ${going} ${going === 1 ? 'espera' : 'esperan'} subirse.` : ''}${zip ? ` ${zip} ${zip === 1 ? 'está' : 'están'} en un ZIP sin comprobar.` : ''} Exportalos y comprobá el ZIP para no perderlos.</p>
    <div class="vc-row-actions vc-row-actions--start">${action ? `<button class="vc-btn vc-btn--sm vc-btn--primary" type="button" data-export-risk>${icon('archive')}Exportar ${list.length === 1 ? 'el original' : 'los originales'}</button>` : ''}<a class="vc-btn vc-btn--sm" href="#/${action ? 'evidencias?respaldo=riesgo' : 'datos'}">${action ? 'Ver cuáles' : 'Exportar en Datos'}</a></div></div>`;
}
/** ZIP comprobable con los originales elegidos (y las fichas). El original de cada foto va byte por byte. */
export async function exportOriginals(ids) {
  const list = (await Promise.all(ids.map(id => store.get('photos', id)))).filter(hasOriginal); if (!list.length) { toast('Los originales de esas fotos no están en este teléfono', {kind: 'error'}); return false; }
  const b = await buildBackup({photoIds: list.map(p => p.id), scope: 'fotos'}); for (const p of b.parts) download(p.blob, p.name); await markExported(b); await loadCloud();
  toast(`${photosN(list.length)} en ${b.parts.length} archivo${b.parts.length === 1 ? '' : 's'}${list.length < ids.length ? ` · ${ids.length - list.length} sin original aquí` : ''}. Guardalo fuera del teléfono y comprobalo en Datos.`, {ms: 8000}); return true;
}
/* ---------- Antes de etiquetar, compartir o descargar para un productor ---------- */
/** Fotos listas para usar, con el original siempre que se pueda. Si alguna es solo una copia se pregunta antes.
 *  Devuelve la lista a usar (quizá sin las copias) o null si se canceló. */
export async function originalsFirst(photos, {what = 'usar'} = {}) {
  const stale = photos.filter(p => isStaleCopy(p) && cloudKind(p) === 'original');
  if (stale.length && navigator.onLine !== false) { toast('Buscando el original en la nube…'); await SY.retryDownloads(stale.map(p => p.id)).catch(() => {}); photos = await Promise.all(photos.map(async p => stale.includes(p) ? await store.get('photos', p.id) || p : p)); }
  const copies = photos.filter(hasOnlyCopy); if (!copies.length) return photos;
  const rest = photos.length - copies.length, one = photos.length === 1;
  const a = await askBox(`<p data-copy-warning><strong>${one ? 'Esta foto no es el original: es una copia de menor calidad.' : `${copies.length} de ${photos.length} fotos no son el original: son copias de menor calidad.`}</strong></p><p>El original está en el teléfono que tomó la foto. Para el productor conviene usarlo desde allá.</p>`,
    [{id: 'usar', label: `${what === 'usar' ? 'Usar' : what} la copia igualmente`}, ...(rest ? [{id: 'sin', label: `Seguir solo con ${rest === 1 ? 'la que es original' : `las ${rest} que son originales`}`, kind: 'primary'}] : []), {id: 'no', label: 'Cancelar'}], {title: 'Falta el original'});
  return a === 'usar' ? photos : a === 'sin' ? photos.filter(p => !hasOnlyCopy(p)) : null;
}
export const copyNote = photos => { const n = photos.filter(hasOnlyCopy).length; return n ? `<p class="vc-note vc-note--warn vc-no-print" data-copy-note>${icon('alert')}<span>${photos.length === 1 ? 'Estás usando una copia, no el original.' : `${photosN(n)} ${n === 1 ? 'es una copia' : 'son copias'}, no el original.`}</span></p>` : ''; };
