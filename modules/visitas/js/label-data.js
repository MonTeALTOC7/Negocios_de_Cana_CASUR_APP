/* Datos de la etiqueta configurable y de lo que se comparte con el productor (UX05 F3.1, UX06). Puro: sin pantalla ni almacén.
   Datos que se encienden y apagan en cada estilo. Un dato vacío no deja rastro: ni texto ni título. Los textos se copian tal
   como están escritos: aquí no se resume, corrige ni une nada. En una etiqueta nunca va un dato informático (huellas,
   identificadores, origen de la lectura GPS, sincronización o respaldo): eso se consulta en «Detalles técnicos» de la foto. */
import {civilParts} from './dates.js';
import {category, stateOf, KIND} from './catalog.js';
import {agroCard, ageLabel} from './agro.js';
import {labelIdentity} from './label-model.js';
import {hasDrawings} from './annotations.js';
import * as R from './rules.js';

export const LABEL_DATA = [
  {id: 'lugar', label: 'Productor, hacienda y suerte'}, {id: 'fecha', label: 'Fecha'}, {id: 'hora', label: 'Hora'}, {id: 'categoria', label: 'Tipo de actividad'},
  {id: 'observacion', label: 'Observación'}, {id: 'recomendacion', label: 'Recomendación'}, {id: 'dibujos', label: 'Dibujos'},
  {id: 'diagnostico', label: 'Diagnóstico'}, {id: 'variedad', label: 'Variedad y edad'}, {id: 'etapa', label: 'Etapa del cultivo'}, {id: 'agro', label: 'Corte, área y riego'},
  {id: 'estado', label: 'Estado y seguimiento'}, {id: 'coordenadas', label: 'Coordenadas'}, {id: 'responsable', label: 'Responsable'}, {id: 'mapa', label: 'Mapa de ubicación'}];
const PRODUCTOR = ['lugar', 'fecha', 'categoria', 'observacion', 'recomendacion', 'dibujos'], TECNICA = ['lugar', 'fecha', 'hora', 'categoria', 'observacion', 'diagnostico', 'variedad', 'responsable', 'dibujos'];
/** Los cinco estilos. En todos se puede encender o apagar el mapa, salvo en «Sin mapa», que nunca lo lleva. */
export const LABEL_TEMPLATES = [
  {id: 'productor', label: 'Productor', hint: 'Lo que le sirve al productor: observación y recomendación', on: PRODUCTOR},
  {id: 'interna', label: 'Interna', hint: 'Seguimiento de la oficina: estado, responsable y mapa', on: LABEL_DATA.map(d => d.id).filter(id => !['etapa', 'agro'].includes(id))},
  {id: 'compacta', label: 'Compacta', hint: 'Lo esencial en el menor espacio', on: ['lugar', 'fecha', 'categoria', 'observacion', 'dibujos']},
  {id: 'tecnica', label: 'Técnica', hint: 'Fecha y hora, variedad, edad, observación y mapa', on: [...TECNICA, 'mapa']},
  {id: 'sinmapa', label: 'Sin mapa', hint: 'Los datos de la técnica, a todo el ancho', on: TECNICA, never: ['mapa']}];
export const isTemplate = id => LABEL_TEMPLATES.some(t => t.id === id);
/** Datos que un estilo puede llevar. */
export const templateData = id => LABEL_DATA.filter(d => !LABEL_TEMPLATES.find(t => t.id === id)?.never?.includes(d.id));
/** Datos encendidos de una plantilla con los cambios de la persona ({dato: true|false}). */
export const templateItems = (id, changes = {}) => { const t = LABEL_TEMPLATES.find(t => t.id === id) || LABEL_TEMPLATES[0], base = new Set(t.on); return Object.fromEntries(LABEL_DATA.map(d => [d.id, t.never?.includes(d.id) ? false : typeof changes?.[d.id] === 'boolean' ? changes[d.id] : base.has(d.id)])); };

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'], p2 = n => String(n).padStart(2, '0');
export const dateText = (iso, hour = false) => { const d = civilParts(iso); return d ? `${p2(d.day)}-${MONTHS[d.month - 1]}-${d.year}${hour && !/^\d{4}-\d{2}-\d{2}$/.test(iso) ? ` · ${p2(d.hour)}:${p2(d.minute)}` : ''}` : ''; };
const full = v => String(v ?? '').trim() ? String(v).replace(/\s+$/, '') : '';
/** Etapa del cultivo: solo el nombre. La observada en campo manda; la calculada nunca se presenta como observada. */
export const stageName = (finding, record, at) => String(finding?.phenology?.corrected || agroCard(record, at)?.phenology?.stage || '').replace(/\s+probable$/i, '');
export const cropText = (record, at) => { const c = record ? agroCard(record, at) : null; return [c?.variety ? `Variedad ${c.variety}` : '', c && c.age !== null && c.age !== undefined ? `Edad ${ageLabel(c.age)}` : ''].filter(Boolean).join(' · '); };

const num = v => Number(v).toLocaleString('es-NI', {maximumFractionDigits: 2});
export const agroText = (record, at) => { const c = record ? agroCard(record, at) : null; return !c ? '' : [c.type === 'planta' ? 'Planta' : c.cuts ? `${c.cuts}.º corte` : '', Number.isFinite(c.area) ? `${num(c.area)} ha` : '', c.irrigation ? `Riego: ${c.irrigation}` : ''].filter(Boolean).join(' · '); };
/** Estado operativo del registro de la foto y su próxima fecha. No habla de copias ni de sincronización. */
export function stateText({finding = null, followup = null} = {}) {
  const r = followup || finding; if (!r) return '';
  const state = followup ? stateOf(followup.kind, followup.state) : stateOf('hallazgo', finding.status), due = R.dueOf(r);
  return [state, due ? `Seguimiento ${dateText(due)}` : ''].filter(Boolean).join(' · ');
}
/** Tipo de actividad: la categoría de lo observado o, sin ella, el registro al que pertenece la foto. */
export const activityText = ({photo, finding = null, followup = null, visit = null}) => finding?.category ? category(finding.category).label : photo.category ? category(photo.category).label : followup ? KIND[followup.kind]?.label || '' : visit ? 'Visita de campo' : '';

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

/** Valores de la etiqueta. `items`: datos encendidos · `rec`: la recomendación elegida. Devuelve solo lo que tiene contenido.
 *  Una actividad sin suerte (reunión, atención en oficina…) no lleva suerte, variedad, edad ni mapa: no hay de dónde sacarlos. */
export function labelValues({photo, visit = null, finding = null, followup = null, record = null, rec = null, author = '', items, coords = ''}) {
  const producer = photo.producer || finding?.producer || followup?.producer || visit?.producer || null, lotKey = photo.lotKey || finding?.lotKey || null, at = photo.takenAt || photo.addedAt;
  record = record || photo.record || finding?.record || null;
  const id = labelIdentity({producer, record, lotKey}), cat = finding?.category || photo.category || null, code = record?.identity?.farmCode || producer?.code || '', farm = record?.farm?.name || '', name = producer?.name || farm;
  const lot = record?.identity?.lot ?? (lotKey ? String(lotKey).split('|')[1] : null), both = farm && id.producer;   // la hacienda se nombra aparte solo si no se llama igual que el productor
  const where = lot ? `Suerte ${lot}` : followup?.kind === 'atencion' ? '' : 'Finca completa', when = dateText(at, true).split(' · ');
  const all = {
    lugar: id.identified ? {title: name || `Hacienda ${code}`, sub: [both ? `${farm}${code ? ` (${code})` : ''}` : code ? `Hacienda ${code}` : '', where].filter(Boolean).join(' · ')} : null,
    fecha: when[0], hora: when[1] || '', categoria: activityText({photo, finding, followup, visit}),
    observacion: full(finding?.observation) || full(photo.caption) || full(photo.subject), recomendacion: full(rec?.text), dibujos: hasDrawings(photo.annotations), diagnostico: full(finding?.diagnosis),
    variedad: cropText(record, at), etapa: stageName(finding, record, at), agro: agroText(record, at), estado: stateText({finding, followup}), coordenadas: coords,
    responsable: full(photo.author || finding?.author?.name || finding?.author || visit?.author?.name || author), mapa: !!record?.identity?.lotCode,
  };
  return {on: Object.fromEntries(Object.entries(all).filter(([k, v]) => items[k] && v)), has: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, !!v])), category: cat};
}
