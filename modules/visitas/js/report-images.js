/* Fotos de los informes (UX05 F5): copias livianas con sus dibujos, de a una, para que un informe con muchas fotos no
   cargue todos los originales en memoria. El original del teléfono no se modifica ni se vuelve a guardar. */
import {picture} from './ficha.js';
import {blobUrl} from './ui.js';
const SIDE = 1100, cache = new WeakMap();   // por registro: al cambiar de pantalla se libera solo
async function light(photo) {
  if (!cache.has(photo)) cache.set(photo, (async () => { const c = await picture(photo, SIDE); if (!c) return null; const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.84)); c.width = c.height = 0; return b; })());
  return cache.get(photo);
}
/** Reemplaza las miniaturas de `root`. `alive()` corta el trabajo si el informe cambió. Devuelve cuántas no se pudieron leer. */
export async function prepareImages(root, photos, {alive = () => true, onStep = null} = {}) {
  const byId = new Map(photos.map(p => [p.id, p])), list = [...root.querySelectorAll('img[data-photo]')].filter(i => byId.get(i.dataset.photo)?.blob); let lost = 0, n = 0;
  for (const img of list) {
    if (!alive()) return lost;
    const b = await light(byId.get(img.dataset.photo)); if (!alive()) return lost;
    if (b) { img.src = blobUrl(b); await img.decode().catch(() => {}); } else lost++;
    onStep?.(++n, list.length);
  }
  return lost;
}
