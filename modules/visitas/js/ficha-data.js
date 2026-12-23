/* Contenido de la ficha de atención y del mensaje al productor (UX05 F3.3). Puro: sin pantalla ni almacén.
   Reúne lo que ya está registrado; no resume, corrige ni completa nada. Un dato vacío no deja título ni espacio. Los
   documentos internos (historial, referencias, autoría, lecturas del GPS) no entran aquí. */
import {category} from './catalog.js';
import * as R from './rules.js';
import {cropText, dateText, recommendationsFor, stageName} from './label-data.js';

const full = v => String(v ?? '').trim() ? String(v).replace(/\s+$/, '') : '';
const num = v => { const n = Number(v); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n.toLocaleString('es-NI', {maximumFractionDigits: 3}) : full(v); };
const lotOf = key => key ? String(key).split('|')[1] : '';
/** Producto y cantidades de una recomendación, si se registraron aparte del texto. */
export const recDetail = rec => [full(rec?.product), full(rec?.quantity) ? `${num(rec.quantity)} ${rec.unit || ''}`.trim() : '', full(rec?.area) ? `${num(rec.area)} ha` : ''].filter(Boolean).join(' · ');
/** La recomendación completa, como la recibe el productor. Es también la «versión» que guarda la constancia. */
export const recText = rec => [full(rec?.text), recDetail(rec)].filter(Boolean).join('\n');
export const lastCommunication = rec => (rec?.communications || []).at(-1) || null;
/** ¿Se editó después de comunicarla? El productor tiene la versión anterior. */
export const changedSince = rec => { const c = lastCommunication(rec); return !!c && c.text !== recText(rec); };
/** Constancia en el orden en que la devuelve el servidor (evita diferencias que no existen). */
export const communication = ({at, by = '', id, rev, text, via}) => ({at, by, id, rev, via, text});

export const MAX_PHOTOS = 4;
const when = p => p.takenAt || p.addedAt || '', byWhen = (a, b) => String(when(a)).localeCompare(String(when(b)));
const nextOf = list => list.map(r => R.plannedFollowup(r)?.dueDate || '').filter(Boolean).sort()[0] || '';
/**
 * target: {finding} · {followup} (atención o recomendación) · {visit}. `data`: {findings, followups, photos} · `recordOf(lotKey)`: datos del cultivo.
 * Devuelve {producer, farm, lots, at, blocks: [{id, lot, title, at, texts, recs, photos, next, record, finding}], recs}. Cada recomendación es un
 * bloque propio: nunca se unen. Las canceladas y las eliminadas no se incluyen.
 */
export function fichaContent({finding = null, followup = null, visit = null}, data, {recordOf = () => null} = {}) {
  const photosOf = fn => data.photos.filter(p => R.isLive(p) && p.blob && fn(p)).sort(byWhen), blocks = [];
  const findingBlock = (f, recs) => ({id: f.id, lot: lotOf(f.lotKey), title: category(f.category).label, at: f.observedAt, finding: f, record: f.record || recordOf(f.lotKey),
    texts: [{id: 'observacion', label: 'Observación', text: full(f.observation)}, {id: 'diagnostico', label: 'Diagnóstico', text: full(f.diagnosis)}], recs,
    photos: photosOf(p => p.findingId === f.id || (p.followupId && recs.some(r => r.id === p.followupId))), next: nextOf([f, ...recs])});
  if (finding) blocks.push(findingBlock(finding, recommendationsFor({finding}, data.followups)));
  else if (followup?.kind === 'atencion') {
    const recs = recommendationsFor({followup}, data.followups);
    blocks.push({id: followup.id, lot: lotOf(followup.lotKey), title: '', at: followup.attendedAt || followup.createdAt, record: recordOf(followup.lotKey), recs, photos: photosOf(p => p.followupId === followup.id || recs.some(r => r.id === p.followupId)), next: nextOf([followup, ...recs]),
      texts: [{id: 'observacion', label: 'Atención', text: full(followup.text)}, {id: 'acuerdos', label: 'Acuerdos', text: full(followup.agreements)}]});
  } else if (followup) {
    const f = followup.findingId ? data.findings.find(x => x.id === followup.findingId && R.isLive(x)) : null, recs = recommendationsFor({followup}, data.followups);
    blocks.push(f ? findingBlock(f, recs) : {id: followup.id, lot: lotOf(followup.lotKey), title: '', at: followup.createdAt, record: recordOf(followup.lotKey), texts: [], recs, photos: photosOf(p => p.followupId === followup.id), next: nextOf([followup])});
  } else if (visit) {
    const fs = data.findings.filter(f => R.isLive(f) && f.visitId === visit.id), vrecs = recommendationsFor({visit}, data.followups), loose = photosOf(p => p.visitId === visit.id && !p.findingId && !p.followupId), obs = visit.observationList || [];
    const lots = [...new Set(['', ...(visit.scope === 'finca' ? [] : visit.lotKeys || []), ...obs.map(o => o.lotKey || ''), ...vrecs.map(r => r.lotKey || ''), ...loose.map(p => p.lotKey || ''), ...fs.map(f => f.lotKey || '')])].sort();
    for (const k of lots) {
      const recs = vrecs.filter(r => (r.lotKey || '') === k), o = obs.filter(x => (x.lotKey || '') === k && full(x.text)), notes = k ? '' : full(visit.general?.notes);
      const photos = loose.filter(p => (p.lotKey || '') === k || recs.some(r => r.id === p.followupId));
      if (recs.length || o.length || notes || photos.length) blocks.push({id: visit.id + '|' + k, lot: lotOf(k), title: '', at: visit.startedAt, record: k ? recordOf(k) : null, recs, photos, next: nextOf(k ? recs : [visit, ...recs]),
        texts: [...(notes ? [notes] : []), ...o.map(x => full(x.text))].map((text, i) => ({id: 'observacion', label: i ? '' : 'Observación', text}))});
      for (const f of fs.filter(x => (x.lotKey || '') === k).sort((a, b) => String(a.observedAt).localeCompare(String(b.observedAt)))) blocks.push(findingBlock(f, recommendationsFor({finding: f}, data.followups)));
    }
  }
  const base = finding || visit || followup || {}, first = blocks.map(b => b.record).find(Boolean) || null;
  const producer = base.producer || (base.producerCode ? {code: base.producerCode, name: base.producerName} : null) || blocks.map(b => b.finding?.producer).find(Boolean) || null;
  const own = visit ? (visit.scope === 'finca' ? [] : visit.lotKeys || []) : followup && !blocks[0]?.finding ? R.scopeOf(followup).lotKeys : [];
  const lots = [...new Set([...own.map(lotOf), ...blocks.map(b => b.lot)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', {numeric: true}));
  return {producer, farm: first?.farm?.name || producer?.name || '', lots, at: base.startedAt || base.observedAt || blocks[0]?.at || base.createdAt, blocks, recs: blocks.flatMap(b => b.recs)};
}
/** Aplica lo elegido en la pantalla. opts: {diagnostico, cultivo, mapa, noPhotos: Set, noRecs: Set}. Sin elegir, las primeras cuatro fotos de cada bloque. */
export function applyOptions(c, {diagnostico = true, cultivo = false, noPhotos = new Set(), noRecs = new Set()} = {}) {
  const blocks = c.blocks.map(b => {
    const recs = b.recs.filter(r => !noRecs.has(r.id)), etapa = cultivo ? stageName(b.finding, b.record, b.at) : '';
    return {...b, recs, photos: b.photos.filter(p => !noPhotos.has(p.id)).slice(0, MAX_PHOTOS), texts: b.texts.filter(t => t.text && (t.id !== 'diagnostico' || diagnostico)), crop: cultivo && b.record ? [cropText(b.record, b.at), etapa ? `Etapa ${etapa}` : ''].filter(Boolean).join(' · ') : ''};
  }).filter(b => b.texts.length || b.recs.length || b.photos.length || b.next);
  return {...c, blocks, recs: blocks.flatMap(b => b.recs)};
}
export const lotsText = lots => lots.length ? `${lots.length > 1 ? 'Suertes' : 'Suerte'} ${lots.join(', ')}` : 'Finca completa';
export const blockTitle = (c, b) => c.blocks.length > 1 ? [b.lot ? `Suerte ${b.lot}` : c.lots.length ? 'General' : 'Finca completa', b.title].filter(Boolean).join(' · ') : b.title;
/** Firma opcional (Configuración). El teléfono solo aparece si la persona lo agregó. */
export const signatureLines = (sign, name) => sign?.on && full(name) ? [full(name), full(sign.role), full(sign.phone)].filter(Boolean) : [];
/** Mensaje con las palabras exactas de lo registrado. `c`: contenido ya filtrado por applyOptions. */
export function messageText(c, {sign = []} = {}) {
  const parts = [[[c.producer?.name || c.farm, lotsText(c.lots)].filter(Boolean).join(' · '), dateText(c.at)].filter(Boolean).join('\n')];
  for (const b of c.blocks) {
    const t = blockTitle(c, b), out = [];
    for (const x of b.texts) out.push((x.label ? x.label + ':\n' : '') + x.text);
    for (const r of b.recs) out.push('Recomendación:\n' + recText(r));
    if (b.next) out.push('Próxima revisión: ' + dateText(b.next));
    if (out.length) parts.push([t, ...out].filter(Boolean).join('\n\n'));
  }
  parts.push([...sign, 'Negocios de Caña · CASUR'].join('\n'));
  return parts.join('\n\n');
}
const plain = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
export const fichaName = c => ['Ficha_Atencion', plain(c.farm || c.producer?.name).slice(0, 40), c.lots.length ? `${c.lots.length > 1 ? 'Suertes' : 'Suerte'}_${c.lots.slice(0, 4).map(plain).join('_')}${c.lots.length > 4 ? '_y_mas' : ''}` : '', dateText(c.at)].filter(Boolean).join('_') + '.pdf';
