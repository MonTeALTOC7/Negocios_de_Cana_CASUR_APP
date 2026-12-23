/* F4 · Pantallas de la subida selectiva: estado de cada foto, elección individual o en conjunto, aviso antes de usar una copia
   y exportación de originales. Nada se sube ni se comparte sin un toque de la persona. */
import {$, esc, toast, askBox, confirmBox, download} from './ui.js';
import {icon} from './icons.js';
import {once} from './drafts.js';
import * as store from './store.js';
import * as SY from './sync.js';
import {atRisk, backupStateOf, cloudStateOf, refreshBackupIndex, BACKUP_STATES} from './photos.js';
import {CLOUD_STATES, cloudKind, hasOnlyCopy, hasOriginal, isManaged, isStaleCopy, originalSize} from './photo-file.js';
import {KINDS, cancelCloud, chooseCloud, choiceProblem} from './cloud.js';
import {buildBackup, markExported} from './backup.js';

export const bytesText = n => n >= 1e9 ? `${(n / 1e9).toLocaleString('es-NI', {maximumFractionDigits: 2})} GB` : n >= 1e6 ? `${(n / 1e6).toLocaleString('es-NI', {maximumFractionDigits: 1})} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
const photosN = n => `${n} foto${n === 1 ? '' : 's'}`;
/** Marca de la miniatura en las listas (solo fotos con subida selectiva: las anteriores siguen como siempre). */
export const cloudTag = p => { if (!isManaged(p)) return ''; const st = cloudStateOf(p).state; return `<i class="${st === 'original' ? '' : 'is-warn'}" data-cloud-tag="${st}" title="${esc(CLOUD_STATES[st].label)}">${esc(CLOUD_STATES[st].tag || CLOUD_STATES[st].short)}</i>`; };
/** Estado de la nube en palabras, con el archivo anterior si se está cambiando por uno mejor. */
export function cloudText(p) {
  const s = cloudStateOf(p);
  return s.state === 'pendiente' ? `${CLOUD_STATES.pendiente.label}: ${KINDS[cloudKind(p)].toLowerCase()}${p.cloudSize ? ` (${bytesText(p.cloudSize)})` : ''}${s.issue ? ' · requiere atención' : ''}${s.was ? `. Mientras tanto, en la nube está la ${KINDS[s.was].toLowerCase()}` : ''}` : CLOUD_STATES[s.state].label;
}
/** Tarjeta «Copia en la nube» de una foto. */
export function cloudCard(p) {
  const s = cloudStateOf(p), managed = isManaged(p), can = k => managed && !choiceProblem(p, k, cloudSync(p)), size = originalSize(p) || 0, picks = ['mini', 'copia', 'original'].filter(can), zip = backupStateOf(p);
  return `<section class="vc-card" data-cloud data-cloud-state="${s.state}"><div class="vc-card__head"><h2>${icon('sync')}En la nube</h2><span class="vc-chip ${s.state === 'original' ? 'vc-chip--ok' : s.issue ? 'vc-chip--err' : 'vc-chip--warn'}" data-cloud-chip>${esc(CLOUD_STATES[s.state].short)}</span></div>
    <p data-cloud-text>${esc(cloudText(p))}.${s.state === 'solo-local' && hasOriginal(p) ? ' La foto y su ficha quedan aquí hasta que elijas qué subir. El resto del registro se sincroniza igual.' : ''}</p>
    ${atRisk(p) ? `<p class="vc-note vc-note--warn" data-risk>${icon('alert')}<span><strong>El original está solo en este teléfono.</strong> ${zip === 'exportada' ? 'Hay un ZIP descargado, pero falta comprobarlo.' : 'Si el teléfono se pierde o se daña, no se recupera.'}</span></p>` : `<p class="vc-muted vc-small">${esc(BACKUP_STATES[zip] || '')}.</p>`}
    ${picks.length ? `<div class="vc-ask" role="group" aria-label="Qué subir">${picks.map(k => `<button class="vc-btn vc-btn--block" type="button" data-cloud-pick="${k}"><span>${k === 'original' ? `Subir el original (${bytesText(size)})` : `Subir ${k === 'mini' ? 'solo una miniatura' : 'una copia optimizada'}`}<small>${k === 'mini' ? 'Hasta 60 KB. Sirve para reconocerla, no para ampliarla.' : k === 'copia' ? 'Hasta 2 MB. Buena calidad; el original sigue aquí.' : 'Bytes de la cámara. Es la que más espacio ocupa.'}</small></span></button>`).join('')}</div>` : ''}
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
async function apply(ids, kind) {
  if (ids.length > 1) toast(`Preparando ${photosN(ids.length)}…`, {ms: 60000});
  const r = await chooseCloud(ids, kind, {onProgress: (i, n) => { if (n > 1 && i > 1) toast(`Preparando ${i} de ${n}…`, {ms: 60000}); }});
  toast(`${r.done ? `${photosN(r.done)} por subir · ${bytesText(r.bytes)}` : 'No se eligió ninguna foto'}${r.skipped.length ? `. Sin cambios en ${r.skipped.length} (${skippedText(r.skipped)})` : ''}`, {kind: r.done ? 'info' : 'error', ms: r.skipped.length ? 9000 : 4000});
  if (r.done) void SY.syncNow();
  return r;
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
        const p = await store.get('photos', id); if (pick.dataset.cloudPick === 'original' && !await confirmOriginal([p])) return;
        await apply([id], pick.dataset.cloudPick); await paint(); await onChange();
      } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); }
    }, b);
  });
}
/** Elección en conjunto desde la selección múltiple. */
export async function openCloudBulk(refs, after) {
  await loadCloud(); const photos = (await Promise.all(refs.map(r => store.get('photos', r.id)))).filter(Boolean);
  const fit = k => photos.filter(p => !choiceProblem(p, k, cloudSync(p))), n = {mini: fit('mini'), copia: fit('copia'), original: fit('original')}, total = n.original.reduce((a, p) => a + (originalSize(p) || 0), 0);
  if (!n.mini.length && !n.copia.length && !n.original.length) { toast(`Ninguna de las elegidas necesita subirse (${skippedText(photos.map(p => ({reason: choiceProblem(p, 'original', cloudSync(p))})))})`, {ms: 8000}); return; }
  const opt = (id, label, sub) => n[id].length ? [{id, label, sub: `${photosN(n[id].length)} · ${sub}`}] : [];
  const kind = await askBox(`<p data-bulk-cloud>${photosN(photos.length)} elegida${photos.length === 1 ? '' : 's'}. Los originales de este teléfono no cambian.</p>`, [
    ...opt('mini', 'Solo miniaturas', `hasta ${bytesText(n.mini.length * 60000)} en total`), ...opt('copia', 'Copias optimizadas', `hasta 2 MB cada una, ${bytesText(n.copia.reduce((a, p) => a + Math.min(2e6, originalSize(p) || 0), 0))} como máximo`),
    ...opt('original', 'Originales', `${bytesText(total)} en total`), {id: 'no', label: 'Todavía no'}], {title: 'Qué subir a la nube'});
  if (!kind || kind === 'no' || (kind === 'original' && !await confirmOriginal(n.original))) return;
  await apply(n[kind].map(p => p.id), kind); await loadCloud(); await after?.();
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
