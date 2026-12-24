/* F7 · Almacenamiento: cuánto se usa de verdad, qué pesa más y qué está a salvo. Solo lectura: esta pantalla no borra nada,
   ni en el teléfono ni en la nube. Las únicas acciones son exportar originales, sincronizar y abrir registros. */
import {$, esc, fdate, fnum, toast} from './ui.js';
import {icon} from './icons.js';
import * as store from './store.js';
import * as SY from './sync.js';
import {once} from './drafts.js';
import {BACKUP_STATES, backupStateOf, cloudStateOf} from './photos.js';
import {CLOUD_STATES} from './photo-file.js';
import {f4Active} from './formats.js';
import {docContentVisible} from './protection.js';
import {mount, errorCard, lotNum} from './views-main.js';
import {bytesText as size, exportOriginals, loadCloud} from './views-cloud.js';
import * as D from './storage-data.js';

const plural = (n, one, many) => `${fnum(n, 0)} ${n === 1 ? one : many}`, photosN = n => plural(n, 'foto', 'fotos'), txt = n => n ? size(n) : '0';
const bar = (value, max, tone, label) => { const pct = max ? Math.min(100, 100 * value / max) : 0; return `<div class="vc-meter vc-meter--${tone}" role="img" aria-label="${esc(label)}"><i style="width:${pct > 0 ? Math.max(1, pct).toFixed(1) : 0}%"></i></div>`; };
const row = (k, dt, g, sub = '') => `<div data-st="${k}" data-n="${g.n}" data-bytes="${g.bytes}"><dt>${dt}</dt><dd>${txt(g.bytes)}<small>${photosN(g.n)}${sub ? ' · ' + sub : ''}</small></dd></div>`;
const ALERTS = {
  'nube-llena': () => 'La nube está llena: no acepta más fotos. Las nuevas siguen guardadas en el teléfono.', 'nube-alerta': () => 'La nube está cerca de su límite.', 'nube-aviso': () => 'La nube superó el primer aviso de capacidad.',
  'operaciones-tope': () => 'Se alcanzó el tope de operaciones del mes. Las fotos esperan hasta el día 1; los demás datos se siguen sincronizando.', 'operaciones-aviso': () => 'Se usó más del 80 % de las operaciones del mes.',
  'telefono-lleno': () => 'El espacio que el navegador da a la aplicación está casi agotado.', 'telefono-alerta': () => 'Se usó más del 80 % del espacio que el navegador da a la aplicación.',
  riesgo: a => `${a.n === 1 ? 'Un original existe' : `${a.n} originales existen`} solo en este teléfono (${size(a.bytes)}). Si se pierde o se daña, no se ${a.n === 1 ? 'recupera' : 'recuperan'}.`,
  'sin-persistencia': () => 'El navegador podría borrar los datos si al teléfono le falta espacio. Se corrige en Datos y respaldos.',
};
const alertHtml = a => `<div class="vc-note ${a.tone === 'info' ? '' : `vc-note--${a.tone}`}" data-alert="${a.id}">${icon(a.tone === 'info' ? 'info' : 'alert')}<span>${ALERTS[a.id](a)}</span></div>`;

function cloudHtml(r, sum, fc) {
  const b = sum.quota?.bytes, ops = sum.quota?.ops, mine = r.cloud;
  if (!sum.configured) return `<p class="vc-muted" data-cloud-none>Sin sesión: las fotografías no se envían a ningún servidor.</p>`;
  const kinds = `<dl class="vc-agro" data-cloud-kinds>${row('nube-original', 'Originales', mine.original)}${row('nube-copia', 'Copias optimizadas', mine.copia)}${row('nube-mini', 'Miniaturas', mine.mini)}${row('nube-papelera', 'De ellas, en la papelera', mine.papelera)}</dl>`;
  if (!b) return `<p class="vc-note" data-cloud-offline>${icon('info')}<span>El total del servidor aparece al sincronizar. Abajo, lo que este teléfono sabe de sus fotos.</span></p>${kinds}`;
  const tone = b.level === 'bloqueo' ? 'err' : b.level === 'ok' ? 'ok' : 'warn', pct = fnum(100 * b.used / b.block, 1);
  return `<p class="vc-usage" data-cloud-used="${b.used}"><strong>${size(b.used)}</strong> de ${size(b.block)} · ${pct} %</p>${bar(b.used, b.block, tone, `${pct} por ciento usado`)}
    <p class="vc-muted vc-small">Avisa a los ${size(b.warn)} y a los ${size(b.alert)}. A los ${size(b.block)} deja de aceptar fotos, antes del límite gratuito: no se cobra nada.</p>
    ${fc.photos === null ? '' : `<p data-forecast>Quedan ${size(fc.left)}: unas ${fnum(fc.photos, 0)} fotos de ${size(fc.avg)}.${fc.date ? ` Al ritmo de las últimas semanas (${size(fc.perDay)} por día), se llenaría hacia el ${fdate(fc.date)}.` : ''}</p>`}
    <h3>Tus fotos en la nube</h3>${kinds}
    ${b.stored - mine.bytes > 1e6 ? `<p class="vc-muted vc-small" data-cloud-rest>${size(b.stored - mine.bytes)} más son de otras personas o de fotos que este teléfono todavía no recibió.</p>` : ''}
    ${b.reserved ? `<p class="vc-muted vc-small" data-reserved>${size(b.reserved)} apartados para cargas en curso.</p>` : ''}${ops?.A && ops?.B ? `<p class="vc-muted vc-small" data-ops>Operaciones del mes: ${fnum(ops.A.used, 0)} de ${fnum(ops.A.cap, 0)} subidas · ${fnum(ops.B.used, 0)} de ${fnum(ops.B.cap, 0)} lecturas.</p>` : ''}`;
}
const fileHtml = f => { const p = f.photo, where = [f.trashed ? 'En la papelera' : '', f.local !== null ? 'En este teléfono' : '', CLOUD_STATES[f.state].short, f.zip === 'confirmada' ? BACKUP_STATES.confirmada : ''].filter(Boolean).join(' · ');
  return `<a class="vc-item" href="#/${f.trashed ? 'papelera?t=photos' : 'evidencia/' + encodeURIComponent(f.id)}" data-file="${esc(f.id)}" data-bytes="${f.bytes}"><span class="vc-item__ic">${icon('camera')}</span><span class="vc-item__body"><span class="vc-item__title">${txt(f.bytes)} · ${esc(p.producer?.name || p.producerName || 'Sin finca')}${p.lotKey ? ` · Suerte ${esc(lotNum(p.lotKey))}` : ''}</span><span class="vc-item__sub">${fdate(p.takenAt || p.addedAt)} · ${esc(where)}</span></span>${icon('chevron')}</a>`; };
function optionsHtml(o, r) {
  const item = (id, title, g, text) => `<li data-option="${id}" data-bytes="${g?.bytes ?? 0}"><p><strong>${title}</strong>${g ? ` <span class="vc-chip ${g.n ? 'vc-chip--ok' : ''}">${g.n ? size(g.bytes) : 'Nada por ahora'}</span>` : ''}</p><p class="vc-muted vc-small">${text}</p></li>`;
  return `<ol class="vc-options">
    ${item('nuevas', 'Que las fotos nuevas pesen menos', null, f4Active() ? 'Ya está activo: de cada foto nueva elegís si subís miniatura, copia u original.' : 'Con la subida selectiva, de cada foto nueva se elige subir una copia de hasta 2 MB. No libera lo ya usado, pero frena el crecimiento. Se activa cuando todos los equipos estén actualizados.')}
    ${item('telefono', 'Quitar de este teléfono originales que ya están en la nube', o.telefono, `${photosN(o.telefono.n)} con el original idéntico en la nube. Se podrían volver a descargar, con conexión.`)}
    ${item('papelera', 'Quitar de la nube las fotos de la papelera', o.papelera, `${photosN(o.papelera.n)}; ${o.papelera.ready} con respaldo ZIP comprobado. Después ya no se podrían recuperar desde la nube.`)}
    ${item('copias', 'Cambiar originales de la nube por copias de 2 MB', o.copias, `${photosN(o.copias.n)}; ${o.copias.ready} con respaldo ZIP comprobado. Es la que más libera y la más delicada: el original quedaría solo en el respaldo.`)}</ol>
    <p class="vc-muted vc-small">Las cifras son lo que se podría liberar. Quitar archivos todavía no está disponible.${r.originals.riesgo.n ? ' Antes de cualquiera de ellas, exportá los originales que están solo aquí.' : ''}</p>`;
}

export async function viewStorage() {
  let shown = 10, last = null, shownHtml = null;
  const read = async () => { const [photos, docs, states, estimate, sum, owner] = await Promise.all([store.all('photos'), store.all('documents'), store.all('syncState'), store.storageState(), SY.summary(), SY.currentOwnerKey(), loadCloud()]);
    const own = docs.filter(d => docContentVisible(d, owner)), r = D.storageReport({photos, stateOf: cloudStateOf, backupOf: backupStateOf, docs: own, copies: states.filter(s => String(s.key).startsWith('copia:')), estimate});
    return {photos, estimate, sum, r}; };
  const html = ({photos, estimate, sum, r}) => {
    const fc = D.forecast(photos, sum.quota?.bytes, {stateOf: cloudStateOf}), alerts = D.storageAlerts(r, sum.quota, {persisted: estimate.persisted}), farms = D.byFarm(r.files), ph = r.phone, o = r.originals;
    return `${alerts.length ? `<section class="vc-card" data-alerts><div class="vc-card__head"><h2>${icon('alert')}Alertas</h2></div><div class="vc-stack">${alerts.map(alertHtml).join('')}</div>${o.riesgo.n ? `<div class="vc-row-actions vc-row-actions--start"><button class="vc-btn vc-btn--primary" type="button" data-export-risk>${icon('archive')}Exportar ${o.riesgo.n === 1 ? 'el original' : 'los originales'}</button></div>` : ''}</section>` : ''}
    <section class="vc-card" data-panel="nube"><div class="vc-card__head"><h2>${icon('sync')}En la nube</h2>${sum.configured && !sum.sessionExpired && !sum.sessionEnded ? `<button class="vc-btn vc-btn--sm" type="button" data-storage-sync>${icon('sync')}Actualizar</button>` : ''}</div>${cloudHtml(r, sum, fc)}</section>
    <section class="vc-card" data-panel="telefono"><div class="vc-card__head"><h2>${icon('archive')}En este teléfono</h2></div>
      ${ph.usage === null ? '' : `<p class="vc-usage" data-phone-used="${ph.usage}"><strong>${size(ph.usage)}</strong>${ph.quota ? ` de ${size(ph.quota)} que permite el navegador` : ''}</p>${ph.quota ? bar(ph.usage, ph.quota, ph.ratio > .9 ? 'err' : ph.ratio > .8 ? 'warn' : 'ok', `${fnum(100 * ph.ratio, 1)} por ciento usado`) : ''}`}
      <dl class="vc-agro">${row('originales', 'Originales', ph.originales)}${row('copias', 'Copias descargadas', ph.copias)}${row('miniaturas', 'Miniaturas', ph.miniaturas)}${ph.envio.n ? row('envio', 'Copias por subir', ph.envio) : ''}<div data-st="documentos" data-bytes="${ph.documentos.bytes}"><dt>Documentos</dt><dd>${txt(ph.documentos.bytes)}<small>${plural(ph.documentos.n, 'archivo', 'archivos')}</small></dd></div>${ph.other === null ? '' : `<div data-st="resto"><dt>Mapas, fichas y aplicación</dt><dd>${txt(ph.other)}<small>aproximado</small></dd></div>`}${row('papelera', 'Fotos en la papelera', ph.papelera, 'ya contadas arriba')}</dl></section>
    <section class="vc-card" data-panel="originales"><div class="vc-card__head"><h2>${icon('check')}Originales respaldados</h2></div>
      <dl class="vc-agro">${row('o-nube', 'En la nube', o.nube)}${row('o-zip', 'En un ZIP comprobado, no en la nube', o.zip)}${row('o-riesgo', 'Solo en este teléfono', o.riesgo, o.pendiente.n ? `${o.pendiente.n} por subir` : '')}${row('o-fuera', 'En otro teléfono', o.fuera)}</dl>
      <p class="vc-muted vc-small">Sin contar la papelera. Cada original aparece una sola vez.</p></section>
    <section class="vc-card" data-panel="pesados"><div class="vc-card__head"><h2>${icon('camera')}Archivos más pesados</h2><span class="vc-muted vc-small">${photosN(r.files.length)}</span></div>
      ${r.files.length ? `<div class="vc-list" data-files>${r.files.slice(0, shown).map(fileHtml).join('')}</div>${r.files.length > shown ? `<button class="vc-btn vc-btn--block" type="button" data-more-files>Ver ${Math.min(20, r.files.length - shown)} más</button>` : ''}
      ${farms.length > 1 ? `<details class="vc-details" data-farms><summary>Por finca${icon('chevron')}</summary><div class="vc-details__body"><dl class="vc-agro">${farms.map(g => row('finca', esc(g.name), g)).join('')}</dl></div></details>` : ''}` : '<p class="vc-muted">Todavía no hay fotografías.</p>'}</section>
    <section class="vc-card" data-panel="papelera"><div class="vc-card__head"><h2>${icon('trash')}Papelera</h2></div><p>Las fotos eliminadas siguen ocupando ${txt(ph.papelera.bytes)} en este teléfono y ${txt(r.cloud.papelera.bytes)} en la nube, para poder recuperarlas. Nada vence ni se borra solo.</p><div class="vc-row-actions vc-row-actions--start"><a class="vc-btn" href="#/papelera?t=photos">${icon('trash')}Ver las fotos de la papelera</a></div></section>
    <section class="vc-card" data-panel="opciones"><div class="vc-card__head"><h2>${icon('info')}Formas de liberar espacio</h2></div>${optionsHtml(D.freeingOptions(r), r)}</section>`;
  };
  let first; try { first = await read(); } catch (e) { mount(errorCard('No se pudo medir el almacenamiento', e)); return; }
  const el = mount(`<section class="vc-card vc-pagehead"><div class="vc-card__head"><div><h1>Almacenamiento</h1><p class="vc-muted">Desde aquí no se borra nada</p></div></div></section><div class="vc-stack" data-storage></div>`);
  const box = $('[data-storage]', el), paint = data => { last = data; const open = $('[data-farms]', box)?.open, h = html(data); if (h === shownHtml) return; shownHtml = h; box.innerHTML = h; if (open && $('[data-farms]', box)) $('[data-farms]', box).open = true; };
  paint(first);
  let timer = null; const later = () => { clearTimeout(timer); timer = setTimeout(async () => { if (!el.isConnected) { offs.forEach(f => f()); return; } try { const d = await read(); if (el.isConnected) paint(d); } catch { /* la próxima lectura lo intenta de nuevo */ } }, 400); };
  const offs = [SY.onSync(later), store.onLocalChange(later), store.onExternalChange(later)];
  el.addEventListener('click', async e => {
    if (e.target.closest('[data-more-files]')) { shown += 20; paint(last); return; }
    const s = e.target.closest('[data-storage-sync]'), x = e.target.closest('[data-export-risk]'); if (!s && !x) return;
    await once('almacenamiento', async () => {
      try {
        if (s) { const r = await SY.syncNow(); if (r.status !== 'done') toast(r.error || 'Sin conexión: se muestra lo último conocido', {kind: 'error'}); }
        else await exportOriginals(last.r.files.filter(f => !f.trashed && f.local !== null && f.state !== 'original' && f.zip !== 'confirmada').map(f => f.id));
      } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); }
      paint(await read());
    }, s || x);
  });
}
