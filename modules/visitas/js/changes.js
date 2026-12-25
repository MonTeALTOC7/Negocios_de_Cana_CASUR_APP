/* Historial de cambios en lenguaje claro (UX05 F2.1): qué cambió, antes, después, quién y por qué. Puro: lo usan las
   fichas, los informes y la comparación de dos versiones. */
import {fdate, fdt} from './ui.js';
import {category, requestType, filledDetails, stateOf, conditionLabel} from './catalog.js';
import * as R from './rules.js';
import {describeAnnotations} from './annotations.js';

const LABEL = {text: 'Texto', observation: 'Observación', diagnosis: 'Diagnóstico', details: 'Detalles técnicos', severity: 'Severidad', category: 'Categoría', observedAt: 'Fecha y hora', phenology: 'Etapa del cultivo',
  producer: 'Productor o finca', lotKey: 'Suerte', lotKeys: 'Suertes', scope: 'Alcance', items: 'Conceptos', product: 'Producto', quantity: 'Cantidad', unit: 'Unidad', area: 'Área', priority: 'Prioridad', responsible: 'Responsable',
  dueDate: 'Fecha', requiredDate: 'Fecha requerida', notes: 'Observaciones', medium: 'Medio', attendedAt: 'Fecha de atención', agreements: 'Acuerdos', participants: 'Participantes', startedAt: 'Fecha y hora', general: 'Observación general',
  author: 'Técnico', status: 'Estado', followup: 'Seguimiento programado', caption: 'Comentario', subject: 'Asunto', observationId: 'Observación de la visita', annotations: 'Dibujos', technician: 'Técnico', condition: 'Condición general', observationList: 'Otras observaciones', number: 'Número', date: 'Fecha', note: 'Nota',
  visitId: 'Vínculo con la visita', findingId: 'Vínculo con el hallazgo', followupId: 'Vínculo con el seguimiento', attentionId: 'Vínculo con la atención', followupOf: 'Visita de seguimiento de', relatedTo: 'Relacionado con', deletedAt: 'Registro'};
export const fieldLabel = k => LABEL[k] || 'Dato';
const HIDDEN = new Set(['record', 'dataVersion', 'lotSources']);   // acompañan a la suerte: no son un cambio aparte
const lot = k => String(k).split('|')[1] || String(k), empty = v => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const qty = i => [i.name || 'Concepto', i.quantity !== null && i.quantity !== undefined ? `${i.quantity} ${i.unit || ''}`.trim() : '', i.area ? `${i.area} ha` : ''].filter(Boolean).join(' ');
/** Valor de un campo, legible. `rec` da el tipo de registro. */
export function fieldText(storeName, k, v, rec = {}) {
  if (k === 'annotations') return describeAnnotations(v);
  if (k === 'deletedAt') return empty(v) ? 'Vigente' : 'En la papelera';
  if (k === 'lotKey') return empty(v) ? 'Finca completa' : 'Suerte ' + lot(v);
  if (k === 'lotKeys') return empty(v) ? 'Finca completa' : v.map(lot).join(', ');
  if (k === 'general') return v?.notes || 'vacío';
  if (k === 'author' || k === 'technician') return (typeof v === 'string' ? v : v?.name) || 'vacío';
  if (empty(v)) return ['observationId', 'visitId', 'findingId', 'followupId', 'attentionId', 'followupOf', 'relatedTo'].includes(k) ? 'sin vincular' : 'vacío';
  if (['observationId', 'visitId', 'findingId', 'followupId', 'attentionId', 'followupOf', 'relatedTo'].includes(k)) return 'vinculado';
  if (k === 'producer') return `${v.name || ''} (${v.code})`;
  if (k === 'severity') return v.value || 'vacío';
  if (k === 'category') return storeName === 'followups' ? requestType(v).label : category(v).label;
  if (k === 'details') return filledDetails(rec.category, v).map(d => `${d.label}: ${d.value}`).join(' · ') || 'vacío';
  if (k === 'condition') return conditionLabel(v) || String(v);
  if (k === 'observationList') return v.map(o => `${o.lotKey ? 'Suerte ' + lot(o.lotKey) : 'General'}${o.condition ? ` (${conditionLabel(o.condition).toLowerCase()})` : ''}: ${o.text}`).join('\n');
  if (k === 'items') return v.map(qty).join('; ');
  if (k === 'phenology') return v.corrected ? `${v.corrected} (observada)` : `${v.computed || '—'} (probable)`;
  if (k === 'scope') return typeof v === 'object' ? R.SCOPES[v.type] || 'Suertes' : v === 'finca' ? 'Finca completa' : 'Suertes';
  if (k === 'followup') return v.active ? `programado${v.dueDate ? ' para el ' + fdate(v.dueDate) : ''}` : 'sin seguimiento activo';
  if (k === 'status') return storeName === 'visits' ? (v === 'cerrada' ? 'Cerrada' : 'En curso') : stateOf('hallazgo', v);
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return fdt(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return fdate(v);
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
/** Cambios de un registro, del más reciente al más antiguo. El «después» de cada uno es el «antes» del siguiente. */
export function changeList(storeName, rec) {
  const revs = rec?.revisions || [];
  const out = revs.map((r, i) => {
    const later = k => { for (const n of revs.slice(i + 1)) if (n.kind !== 'edicion-simultanea' && n.previous && k in n.previous) return n.previous[k]; return rec[k]; };
    const kept = r.kind === 'edicion-simultanea', keys = (r.changed || []).filter(k => !HIDDEN.has(k)), prev = r.previous || {};
    // «Suerte» ya dice lo mismo que «Suertes» y «Alcance» cuando es una sola.
    const both = keys.filter(k => !(k === 'scope' && (keys.includes('lotKeys') || keys.includes('lotKey'))) && !(k === 'lotKey' && keys.includes('lotKeys')));
    const lots = (key, src) => key === 'lotKeys' && storeName === 'followups' && empty(src) ? null : src;
    const items = both.map(k => {
      let a = prev[k], b = later(k);
      if (k === 'lotKeys') { a = lots(k, a) ?? (prev.lotKey ? [prev.lotKey] : []); b = lots(k, b) ?? (later('lotKey') ? [later('lotKey')] : []); }
      return {key: k, label: fieldLabel(k), before: fieldText(storeName, k, a, {...rec, category: prev.category || rec.category}), after: kept ? null : fieldText(storeName, k, b, rec)};
    }).filter(x => kept || x.before !== x.after || both.length === 1);
    return {at: r.at, by: r.by || '', reason: r.reason || '', kind: r.kind || null, afterClose: !!r.afterClose, items};
  });
  return out.reverse();
}
/** Aviso para informes: la ubicación del registro se corrigió después de registrarlo (dónde estaba y por qué). */
export function correctionNote(storeName, rec) {
  const moves = (rec?.revisions || []).filter(r => r.kind === 'ubicacion' && r.previous && ('producer' in r.previous || 'lotKey' in r.previous || 'lotKeys' in r.previous)); if (!moves.length) return '';
  const first = moves[0], last = moves.at(-1), p = moves.find(m => 'producer' in m.previous)?.previous.producer || rec.producer, keys = first.previous.lotKeys?.length ? first.previous.lotKeys : first.previous.lotKey ? [first.previous.lotKey] : 'lotKey' in first.previous || 'lotKeys' in first.previous ? [] : R.scopeOf(rec).lotKeys;
  return `Ubicación corregida el ${fdate(last.at)}. Registro original: ${p?.name || 'sin identificar'} · ${keys.length ? (keys.length > 1 ? 'suertes ' : 'suerte ') + keys.map(lot).join(', ') : 'finca completa'}.${last.reason ? ' Motivo: ' + last.reason : ''}`;
}
