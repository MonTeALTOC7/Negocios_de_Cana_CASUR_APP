/* Reúne lo que necesita una etiqueta a partir de la foto (UX05 F3.1): su visita, hallazgo o seguimiento y las
   recomendaciones vigentes. Solo lee. Con varias recomendaciones, la elegida vale para esa foto mientras la app esté
   abierta; sin elección, la etiqueta sale sin recomendación y se avisa: nunca se escoge una en silencio. */
import * as store from './store.js';
import {isLive} from './rules.js';
import {isTemplate, recommendationsFor} from './label-data.js';
import {labeledPhoto, labelVariant} from './labels.js';
import {toast} from './ui.js';

const chosen = new Map();
export const chooseRecommendation = (photoId, recId) => chosen.set(photoId, recId);
const live = async (s, id) => { const r = id ? await store.get(s, id) : null; return isLive(r) ? r : null; };
export async function labelSource(photo) {
  const followup = await live('followups', photo.followupId), finding = await live('findings', photo.findingId || followup?.findingId), visit = await live('visits', photo.visitId || finding?.visitId || followup?.visitId);
  const recs = recommendationsFor({photo, finding, visit, followup}, await store.all('followups')), pick = chosen.get(photo.id);
  const rec = recs.length === 1 && pick !== null ? recs[0] : recs.find(r => r.id === pick) || null;
  return {photo, visit, finding, followup, record: finding?.record || photo.record || null, recs, rec, needsChoice: recs.length > 1 && pick === undefined};
}
/** Etiqueta de una foto con la configuración de este teléfono. `extra`: lo que la pantalla ya sabe (geometrías, tamaño…). */
export async function labelFor(photo, extra = {}) {
  const s = await labelSource(photo), b = await labeledPhoto({...s, ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== null && v !== undefined))});
  if (s.needsChoice && isTemplate(extra.variant || labelVariant())) toast(`Esta foto tiene ${s.recs.length} recomendaciones. La etiqueta sale sin ninguna: elegí cuál lleva en «Etiquetar y compartir».`, {ms: 7000});
  return b;
}
