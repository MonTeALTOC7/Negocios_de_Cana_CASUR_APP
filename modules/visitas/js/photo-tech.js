/* Detalles técnicos de una evidencia: la información de auditoría que no se imprime en las etiquetas. Solo lectura. */
import {icon} from './icons.js';
import {esc, fdt} from './ui.js';
import * as store from './store.js';
import {AVAILABILITY, CLOUD_STATES, cloudKind, originalSha, originalSize, remoteSha} from './photo-file.js';
import {BACKUP_STATES, availabilityOf, backupStateOf, cloudStateOf, locationLabel} from './photos.js';
import {GPS_NOTE, gpsCase} from './label-model.js';
import {coordsText, labelFeatures} from './labels.js';

const GPS_TEXT = {exacta: 'La posición cae dentro de la suerte asociada', fuera: GPS_NOTE.fuera, aproximada: GPS_NOTE.aproximada, ninguna: GPS_NOTE.ninguna, 'sin-geometria': 'La suerte no tiene polígono en el mapa: no se puede comparar'};
const kb = n => n >= 1e6 ? `${(n / 1e6).toLocaleString('es-NI', {maximumFractionDigits: 2})} MB` : `${Math.max(1, Math.round(n / 1000))} KB`, STAGE = {inicial: 'Inicial', seguimiento: 'Seguimiento', verificacion: 'Verificación'};
const KIND_TEXT = {mini: 'Miniatura', copia: 'Copia optimizada', original: 'Original'};
/** [dato, valor, ¿es un código?]. Lo que no existe no aparece. */
export function techRows(p) {
  const st = cloudStateOf(p), sent = remoteSha(p), kind = cloudKind(p);
  return [['Archivo original', [p.originalName, originalSize(p) ? kb(originalSize(p)) : '', p.w && p.h ? `${p.w} × ${p.h}` : '', p.type].filter(Boolean).join(' · ')], ['SHA-256 del original', originalSha(p), 1],
    ['En la nube', [CLOUD_STATES[st.state].label, sent && p.cloudSize ? kb(p.cloudSize) : '', {error: 'con error al sincronizar', conflicto: 'con un cambio por resolver'}[st.issue] || ''].filter(Boolean).join(' · ')], ...(sent && sent !== originalSha(p) ? [['SHA-256 del archivo de la nube · ' + KIND_TEXT[kind], sent, 1]] : []),
    ['En este teléfono', AVAILABILITY[availabilityOf(p)].label], ['Respaldo ZIP', BACKUP_STATES[backupStateOf(p)]], ['Origen de la ubicación', locationLabel(p.location)], ['Coordenadas', coordsText(p.location)],
    ['Captura', [p.takenAt ? fdt(p.takenAt) : '', p.source === 'camera' ? 'cámara' : p.source === 'gallery' ? 'galería' : ''].filter(Boolean).join(' · ')], ['Agregada', p.addedAt ? fdt(p.addedAt) : ''], ['Etapa', STAGE[p.role] || p.role],
    ['Código de suerte', p.record?.identity?.lotCode, 1], ['Versión del Maestro', p.dataVersion, 1], ['Identificador de la evidencia', p.id, 1], ['Revisión', p.rev]].filter(r => r[1]);
}
const list = rows => rows.map(([k, v, code]) => `<div><dt>${esc(k)}</dt><dd${code ? ' class="is-code"' : ''}>${esc(v)}</dd></div>`).join('');
export const techPanel = p => `<details class="vc-details vc-tech" data-tech="${esc(p.id)}"><summary>${icon('info')}Detalles técnicos de la evidencia${icon('chevron')}</summary><div class="vc-details__body"><p class="vc-muted vc-small">Para auditoría. No se imprime en las etiquetas.</p><dl>${list(techRows(p))}</dl></div></details>`;
/* Al abrirlo se compara la posición con el polígono real de la suerte. */
document.addEventListener('toggle', async e => {
  const d = e.target; if (!d.matches?.('[data-tech][open]') || d.dataset.done) return; d.dataset.done = '1';
  const p = await store.get('photos', d.dataset.tech), code = p?.record?.identity?.lotCode; if (!p) return;
  const gc = gpsCase(p.location, code ? await labelFeatures([{code, lot: p.record.identity.lot}]).catch(() => []) : []);
  d.querySelector('dl').insertAdjacentHTML('beforeend', list([['Relación con la suerte', code || gc.kind === 'ninguna' ? GPS_TEXT[gc.kind] : 'La foto no está asociada a una suerte']]));
}, true);
