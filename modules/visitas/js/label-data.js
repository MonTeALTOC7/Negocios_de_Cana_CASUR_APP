/* Datos de la etiqueta configurable y de lo que se comparte con el productor (UX05 F3.1). Puro: sin pantalla ni almacén.
   Doce datos que se encienden y apagan. Un dato vacío no deja rastro: ni texto ni título. Los textos se copian tal como
   están escritos: aquí no se resume, corrige ni une nada. */
import {civilParts} from './dates.js';
import {category, stateOf} from './catalog.js';
import {agroCard, ageLabel} from './agro.js';
import {labelIdentity} from './label-model.js';
import {hasDrawings} from './annotations.js';
import * as R from './rules.js';

export const LABEL_DATA = [
  {id: 'lugar', label: 'Productor, hacienda y suerte'}, {id: 'fecha', label: 'Fecha'}, {id: 'categoria', label: 'Categoría'},
  {id: 'observacion', label: 'Observación'}, {id: 'recomendacion', label: 'Recomendación'}, {id: 'dibujos', label: 'Dibujos'},
  {id: 'diagnostico', label: 'Diagnóstico'}, {id: 'variedad', label: 'Variedad y edad'}, {id: 'etapa', label: 'Etapa del cultivo'},
  {id: 'coordenadas', label: 'Coordenadas'}, {id: 'responsable', label: 'Responsable'}, {id: 'mapa', label: 'Mapa de la finca'}];
const PRODUCTOR = ['lugar', 'fecha', 'categoria', 'observacion', 'recomendacion', 'dibujos'];
export const LABEL_TEMPLATES = [
  {id: 'productor', label: 'Productor', hint: 'Lo que le sirve al productor: observación y recomendación', on: PRODUCTOR},
  {id: 'interna', label: 'Interna', hint: 'Todos los datos, para uso de la oficina', on: LABEL_DATA.map(d => d.id).filter(id => id !== 'etapa')}];
export const isTemplate = id => LABEL_TEMPLATES.some(t => t.id === id);
/** Datos encendidos de una plantilla con los cambios de la persona ({dato: true|false}). */
export const templateItems = (id, changes = {}) => { const base = new Set((LABEL_TEMPLATES.find(t => t.id === id) || LABEL_TEMPLATES[0]).on); return Object.fromEntries(LABEL_DATA.map(d => [d.id, typeof changes?.[d.id] === 'boolean' ? changes[d.id] : base.has(d.id)])); };

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], p2 = n => String(n).padStart(2, '0');
export const dateText = (iso, hour = false) => { const d = civilParts(iso); return d ? `${p2(d.day)}-${MONTHS[d.month - 1]}-${d.year}${hour && !/^\d{4}-\d{2}-\d{2}$/.test(iso) ? ` · ${p2(d.hour)}:${p2(d.minute)}` : ''}` : ''; };
const full = v => String(v ?? '').trim() ? String(v).replace(/\s+$/, '') : '';
/** Etapa del cultivo: solo el nombre. La observada en campo manda; la calculada nunca se presenta como observada. */
export const stageName = (finding, record, at) => String(finding?.phenology?.corrected || agroCard(record, at)?.phenology?.stage || '').replace(/\s+probable$/i, '');
export const cropText = (record, at) => { const c = record ? agroCard(record, at) : null; return [c?.variety ? `Variedad ${c.variety}` : '', c && c.age !== null && c.age !== undefined ? `Edad ${ageLabel(c.age)}` : ''].filter(Boolean).join(' · '); };

/** Recomendaciones vigentes que se pueden comunicar con una foto, un hallazgo, una visita o un seguimiento. Las eliminadas
 *  y las canceladas no se ofrecen. Si hay varias, quien llama pregunta: nunca se unen ni se elige una en silencio. */
export function recommendationsFor({photo = null, finding = null, visit = null, followup = null} = {}, followups = []) {
  const live = followups.filter(f => f.kind === 'recomendacion' && R.isLive(f) && full(f.text) && !['Cancelada', 'No ejecutada'].includes(stateOf('recomendacion', f.state)));
  const lot = photo?.lotKey || finding?.lotKey || null, own = new Set();
  const add = fn => live.filter(fn).forEach(f => own.add(f));
  if (followup?.kind === 'recomendacion') add(f => f.id === followup.id);
  else if (followup) add(f => f.attentionId === followup.id || f.relatedTo === followup.id || (followup.relatedTo && f.id === followup.relatedTo));
  if (finding && !own.size) add(f => f.findingId === finding.id);
  if (visit && !finding && !own.size) add(f => f.visitId === visit.id && !f.findingId && (!lot || !R.scopeOf(f).lotKeys.length || R.scopeOf(f).lotKeys.includes(lot)));
  return [...own].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/** Valores de la etiqueta. `items`: datos encendidos · `rec`: la recomendación elegida. Devuelve solo lo que tiene contenido. */
export function labelValues({photo, visit = null, finding = null, record = null, rec = null, author = '', items, hour = false, coords = ''}) {
  const producer = photo.producer || finding?.producer || visit?.producer || null, lotKey = photo.lotKey || finding?.lotKey || null, at = photo.takenAt || photo.addedAt;
  record = record || photo.record || finding?.record || null;
  const id = labelIdentity({producer, record, lotKey}), cat = finding?.category || photo.category || null, code = record?.identity?.farmCode || producer?.code || '', farm = record?.farm?.name || '', name = producer?.name || farm;
  const lot = record?.identity?.lot ?? (lotKey ? String(lotKey).split('|')[1] : null), both = farm && id.producer;   // la hacienda se nombra aparte solo si no se llama igual que el productor
  const all = {
    lugar: id.identified ? {title: name || `Hacienda ${code}`, sub: [both ? `${farm}${code ? ` (${code})` : ''}` : code ? `Hacienda ${code}` : '', lot ? `Suerte ${lot}` : 'Finca completa'].filter(Boolean).join(' · ')} : null,
    fecha: dateText(at, hour), categoria: cat ? category(cat).label : '',
    observacion: full(finding?.observation) || full(photo.caption), recomendacion: full(rec?.text), dibujos: hasDrawings(photo.annotations), diagnostico: full(finding?.diagnosis),
    variedad: cropText(record, at), etapa: stageName(finding, record, at), coordenadas: coords, responsable: full(photo.author || finding?.author?.name || finding?.author || visit?.author?.name || author), mapa: !!record?.identity?.lotCode,
  };
  return {on: Object.fromEntries(Object.entries(all).filter(([k, v]) => items[k] && v)), has: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, !!v])), category: cat};
}
