/* «Ordenar» varias fotos a la vez (UX06): asunto, categoría, finca o suerte y vínculo. Una foto es un solo archivo: aquí solo
   cambia lo que su ficha dice. Lo que no se toca queda como estaba en cada una. */
import {icon} from './icons.js';
import {$, esc, sheet, toast} from './ui.js';
import * as M from './model.js';
import {CATEGORIES} from './catalog.js';
import {chooseTarget} from './views-main.js';
import {linkPhotos} from './views-links.js';
import {once} from './drafts.js';

const photosN = n => `${n} foto${n === 1 ? '' : 's'}`;
export async function openTidy(ids, after) {
  const all = await M.liveAll('photos'), list = ids.map(id => all.find(p => p.id === id)).filter(Boolean); if (!list.length) return;
  const codes = new Set(list.map(p => M.producerOf(p)?.code || '')), code = codes.size === 1 ? [...codes][0] : null, same = k => new Set(list.map(p => p[k] || '')).size === 1 ? list[0][k] || '' : null;
  const subj = same('subject'), cat = same('category');
  const s = sheet(`<div class="vc-form" data-tidy-form><p class="vc-muted vc-small">Cambia solo lo que toques. Cada foto conserva su descripción, sus dibujos y su archivo.</p>
    <label class="vc-field"><span>Asunto</span><input data-tidy-subject maxlength="80" list="vc-asuntos-lote" autocomplete="off" value="${esc(subj || '')}" placeholder="${subj === null ? 'Tienen asuntos distintos' : 'Ej.: compuerta del canal 3'}"></label><datalist id="vc-asuntos-lote">${M.subjectsOf(all, code).slice(0, 20).map(x => `<option value="${esc(x)}">`).join('')}</datalist>
    <label class="vc-field"><span>Categoría</span><select data-tidy-cat>${cat === null ? '<option value="=" selected>Tienen categorías distintas: no cambiar</option>' : ''}<option value="" ${cat === '' ? 'selected' : ''}>Sin categoría</option>${CATEGORIES.map(c => `<option value="${c.id}" ${cat === c.id ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
    <div class="vc-row-actions"><button class="vc-btn vc-btn--primary" type="button" data-tidy-save>${icon('check')}Guardar en ${photosN(list.length)}</button></div>
    <p class="vc-label">Finca, suerte y vínculos</p><div class="vc-ask"><button class="vc-btn" type="button" data-tidy-place>${icon('pin')}<span>Cambiar finca o suerte</span></button>
      ${code ? `<button class="vc-btn" type="button" data-tidy-link="visitId">${icon('calendar')}<span>Vincular a una visita</span></button><button class="vc-btn" type="button" data-tidy-link="findingId">${icon('alert')}<span>Vincular a un hallazgo</span></button><button class="vc-btn" type="button" data-tidy-link="followupId">${icon('seguimiento')}<span>Vincular a una recomendación, compromiso o seguimiento</span></button>` : '<p class="vc-muted vc-small">Para vincularlas, las fotos deben ser de un mismo productor.</p>'}</div></div>`, {title: `Ordenar ${photosN(list.length)}`});
  let touchedSubject = false; const box = $('[data-tidy-form]', s.body); box.addEventListener('input', e => { if (e.target.matches('[data-tidy-subject]')) touchedSubject = true; });
  box.addEventListener('click', e => {
    const save = e.target.closest('[data-tidy-save]'), place = e.target.closest('[data-tidy-place]'), link = e.target.closest('[data-tidy-link]'); if (!save && !place && !link) return;
    void once('ordenar', async () => {
      try {
        const subject = touchedSubject ? $('[data-tidy-subject]', box).value.trim() || null : undefined, c = $('[data-tidy-cat]', box).value, category = c === '=' || c === (cat ?? '=') ? undefined : c || null;
        const info = subject !== undefined || category !== undefined;   // lo escrito se guarda también si se sigue con el lugar o el vínculo
        let n = 0; if (info) for (const p of list) if (await M.savePhotoInfo(p.id, {subject, category})) n++;
        if (save) { s.dismiss(); toast(n ? `${photosN(n)} actualizada${n === 1 ? '' : 's'}` : 'Sin cambios'); await after?.(); return; }
        if (link) { s.dismiss(); let done = false; await linkPhotos(list.map(p => p.id), link.dataset.tidyLink, async () => { done = true; await after?.(); }); if (!done && n) await after?.(); return; }
        const t = await chooseTarget({title: `Finca y suerte de ${photosN(list.length)}`}); if (!t?.farmCode) return; s.dismiss();
        const ctx = await M.contextFor(t.farmCode, t.lotKey); let moved = 0; const failed = [];
        for (const p of list) {
          try {
            if (!M.producerOf(p) && !p.visitId && !p.findingId && !p.followupId) await M.alter('photos', p.id, cur => ({...cur, ...ctx, producerCode: ctx.producer.code, draft: false, updatedAt: new Date().toISOString(), rev: (cur.rev || 0) + 1}));
            else await M.correctLocation('photos', p.id, {farmCode: t.farmCode, lotKeys: t.lotKey ? [t.lotKey] : []}, {reason: 'Reclasificación de varias fotos'});
            moved++;
          } catch (err) { failed.push(err.message); }
        }
        toast(`${photosN(moved)} en ${ctx.producer.name}${t.lotKey ? ' · Suerte ' + t.lotKey.split('|')[1] : ' · Finca completa'}${failed.length ? `. ${photosN(failed.length)} sin cambiar: ${failed[0]}` : ''}`, {kind: failed.length ? 'error' : 'info', ms: failed.length ? 9000 : 4000}); await after?.();
      } catch (err) { toast(err.message, {kind: 'error', ms: 7000}); }
    }, save || place || link);
  });
}
