/* Tablero de productores: qué está en cosecha, qué ya finalizó y con qué resultado; y el cierre de lotes. Todas las cifras salen de results.js. */
import {esc, num, pct, signed, date, plural} from '../../../core/harvest/format.js';
import {S} from './state.js';
import {NAME, totalNotes} from './compare.js';
import {byFarm, total, tone, unitResult, comparative} from './results.js';
import {clusters} from './metrics.js';

const T = v => v === null || v === undefined ? '—' : num(v), D = v => v === null || v === undefined ? '—' : signed(v), P = v => v === null || v === undefined ? '—' : signed(v * 100, 1) + ' %', day = v => v ? date(v.slice(0, 10)).slice(0, 6) : '';
const toned = (text, v) => `<i class="co-v" data-v="${tone(v)}">${text}</i>`, url = id => '#/lote/' + encodeURIComponent(id);
/** Diferencia: definitiva, en verde o rojo con flecha; a la fecha, en gris. */
const dif = (text, v, final) => `<i class="co-v${final ? ' co-v--arrow' : ''}" data-v="${final ? tone(v) : 'same'}">${text}</i>`;
/** Las ocho cifras del renglón comparativo, las mismas del informe y del Excel. Las de TCH solo llevan color y flecha si el TCH es definitivo (`finalTch`). */
export const COMPARE = live => [['Área (ha)', 'Área', c => T(c.area)], ['TCH estimado', 'TCH est.', c => T(c.tchEst)], [live ? 'TCH a la fecha' : 'TCH real', live ? 'TCH a la fecha' : 'TCH real', c => `<b>${T(c.tchReal)}</b>`], ['Diferencia TCH', 'Dif. TCH', c => dif(D(c.dTch), c.dTch, c.finalTch)],
  ['Toneladas estimadas', 't est.', c => T(c.tEst)], ['Toneladas reales', 't reales', c => `<b>${T(c.tReal)}</b>`], ['Diferencia toneladas', 'Dif. t', c => dif(D(c.dT), c.dT, c.final)], ['Variación % TCH', 'Var. % TCH', c => dif(P(c.varTch), c.varTch, c.finalTch)]];
const cells = (cols, c) => cols.map(([, l, f]) => `<span data-l="${l}">${f(c)}</span>`).join('');
/** Una sección del tablero: productores que se abren para ver sus lotes, y el total. La tabla es la del informe comparativo. */
function section(kind, group, title, id, one) {
  const units = group.units.filter(u => u.tons !== null || u.state === 'final'); if (!units.length) return ''; const farms = byFarm(units), live = kind === 'cosecha', cols = COMPARE(live), all = comparative({units}), open = f => one || farms.length === 1 || S.openFarms.has(kind + f.farm);
  const lot = u => `<div class="co-rt__r co-rt__r--lot"><span class="co-rt__n"><a href="${url(u.id)}">${esc(u.name)}</a><small>${u.first ? `${day(u.first)} al ${day(u.last)}` : ''}${u.suggested ? ' <em class="co-tag">Cierre sugerido</em>' : ''}${u.late ? ' <em class="co-tag">Entró caña después</em>' : ''}</small>${live ? `<button type="button" class="co-link" data-act="finalizar" data-ids="${esc(u.rows.map(r => r.id).join(','))}">Finalizar</button>` : ''}</span>${cells(cols, comparative(u))}</div>`;
  return `<section class="co-card" id="${id}"><div class="co-row co-row--between"><h2>${title}</h2><span class="co-muted co-small">${plural(units.reduce((n, u) => n + u.lots, 0), 'lote')} · ${plural(farms.length, 'productor', 'productores')}</span></div>
  <div class="co-rt"><div class="co-rt__r co-rt__h co-rt__h--group" aria-hidden="true"><span></span><span></span><span class="co-rt__gr">TCH</span><span class="co-rt__gr">Toneladas</span><span></span></div>
  <div class="co-rt__r co-rt__h" aria-hidden="true"><span>Productor y lote</span>${['Área (ha)', 'Estimado', live ? 'A la fecha' : 'Real', 'Diferencia', 'Estimadas', 'Reales', 'Diferencia', 'Variación % TCH'].map(c => `<span>${c}</span>`).join('')}</div>
  ${farms.map(f => `<details class="co-rt__g" data-farm="${esc(kind + f.farm)}"${open(f) ? ' open' : ''}><summary class="co-rt__r"><span class="co-rt__n"><b>${esc(f.name)}</b><small>${plural(f.lots, 'lote')}</small></span>${cells(cols, comparative(f))}</summary>${f.units.map(lot).join('')}</details>`).join('')}
  ${farms.length > 1 ? `<div class="co-rt__r co-rt__r--total"><span class="co-rt__n"><b>TOTAL</b></span>${cells(cols, all)}</div>` : ''}</div>${totalNotes(all).map(n => `<p class="co-small co-muted co-rt__note">${esc(n)}</p>`).join('')}</section>`;
}
export const board = (R, one = false) => section('cosecha', R.active, 'En cosecha', 'en-cosecha', one) + section('final', R.final, 'Finalizados', 'finalizadas', one);

/* ---------- Finalizar cosecha: uno, varios o un bloque ---------- */
/** Lotes que se cierran juntos: los elegidos y los que no se pueden separar de ellos. */
export function closing(ids) {
  const all = [...S.calc.rows.values()], want = new Set(ids), units = clusters(all, 'oficial').filter(u => u.unit.some(r => want.has(r.id)));
  // Un lote ya finalizado se vuelve a cerrar solo cuando se pide él mismo («Corregir cierre»): en una selección o un bloque conserva su fecha.
  const one = ids.length === 1 ? S.calc.rows.get(ids[0]) : null; return one?.manual?.value === 'final' ? [one] : units.flatMap(u => u.unit).filter(r => r.manual?.value !== 'final');
}
/** El lote necesita su área para cerrarse: trajo caña, o comparte la caña de su bloque o de su división. */
export const needsArea = r => { const had = id => { const x = S.calc.rows.get(id); return !!x && x.tons !== null; }; return r.tons !== null || (r.mixed ? r.mixed.lots.some(had) : !!r.joint?.pending && had(r.joint.with)); };
export function finalizeSheet(ids) {
  const rows = closing(ids); if (!rows.length) return null;
  const last = rows.map(r => r.last).filter(Boolean).sort().at(-1)?.slice(0, 10) || S.calc.cut?.date || '', cut = S.calc.cut?.date || '', first0 = rows.map(r => r.first).filter(Boolean).sort()[0]?.slice(0, 10) || '';
  // «Corregir cierre» trae la fecha ya guardada y la deja conservar, aunque quede fuera de los límites de hoy.
  const kept = rows.length === 1 && rows[0].manual?.value === 'final' ? rows[0].closedOn || '' : '', value = kept || last, top = [cut, last, kept].filter(Boolean).sort().at(-1) || '', first = kept && first0 && kept < first0 ? kept : first0;
  const item = r => { const l = r.lot, plan = l.plan?.area ?? null,   // «completa» es el área del plan oficial; un lote sin renglón propio escribe la suya
     has = r.harvested, full = !has || (plan !== null && Math.abs(has - plan) < 0.005), off = l.plan && !l.plan.noEstimate ? l.plan : null, mates = (r.united || []).map(id => rows.find(x => x.id === id)).filter(Boolean), part = rows.find(x => (x.united || []).includes(r.id)), split = mates.length > 0 || !!part, alone = !r.mixed && !r.joint?.pending && !split;   // un renglón del plan repartido en dos lotes: cada uno escribe su área
    const fullOn = full && plan !== null && !split;
    return `<fieldset class="co-fin" data-fin="${esc(r.id)}" data-need="${needsArea(r) ? 1 : ''}" data-tons="${alone && r.tons !== null ? r.tons : ''}" data-plan="${plan ?? ''}" data-tch="${off?.tch ?? ''}" data-off="${off?.tons ?? ''}"><legend><b>${esc(l.name || '')} · Lote ${esc(l.lot || l.code)}</b><span>${r.mixed ? 'Cargas mezcladas' : r.joint?.pending ? 'Resultado conjunto' : split ? `Un solo renglón del plan con el lote ${esc((mates[0] || part).lot.lot || '')}` : r.tons === null ? 'Sin entregas' : `${T(r.tons)} t`}</span></legend>
    <div class="co-fin__opt"><label class="co-check"><input type="radio" name="m|${esc(r.id)}" value="full"${fullOn ? ' checked' : ''}${plan === null ? ' disabled' : ''}><span>Cosecha completa${plan === null ? '' : ` · ${T(plan)} ha`}</span></label><label class="co-check"><input type="radio" name="m|${esc(r.id)}" value="other"${fullOn ? '' : ' checked'}><span>Área diferente</span></label><input class="co-fin__ha" name="ha|${esc(r.id)}" type="number" inputmode="decimal" step="any" min="0.01" max="2000" value="${full ? '' : has ?? ''}" placeholder="ha" aria-label="Área cosechada en hectáreas"></div><output class="co-small"></output></fieldset>`; };
  return {title: rows.length === 1 ? 'Finalizar cosecha' : `Finalizar ${rows.length} lotes`, html: `<form data-form="finalizar" class="co-list">${rows.map(item).join('')}
  <input type="hidden" name="date" value="${esc(value)}"><p class="co-small co-muted">${first0 ? `Recepción de caña: ${date(first0)} al ${date(last)}. El último ingreso de báscula queda como término de la recepción.` : 'Sin ingresos de báscula.'}</p><p class="co-small co-fin__err" data-err role="alert"></p>
  <div class="co-row"><button class="co-btn co-btn--main" data-confirm>${rows.length === 1 ? 'Finalizar cosecha' : `Finalizar ${rows.length} lotes`}</button><button type="button" class="co-btn" data-close>Cancelar</button></div></form>`};
}
/** Lo que resultaría con el área escrita: se muestra mientras se elige, sin guardar nada. */
export function finalizePreview(box) {
  const d = box.dataset, mode = box.querySelector('input[type=radio]:checked')?.value, ha = mode === 'full' ? Number(d.plan) : Number(String(box.querySelector('.co-fin__ha').value).replace(',', '.')), tons = d.tons === '' ? null : Number(d.tons), out = box.querySelector('output');
  const inp = box.querySelector('.co-fin__ha'); inp.hidden = inp.disabled = mode !== 'other';   // oculto no se valida ni bloquea el envío
  if (!(ha > 0) || tons === null) { out.textContent = tons === null ? '' : 'Escribí el área cosechada.'; return; }
  const tch = tons / ha, oTch = d.tch === '' ? null : Number(d.tch), oT = d.off === '' ? null : Number(d.off), plan = d.plan === '' ? null : Number(d.plan);
  out.innerHTML = `TCH ${T(tch)}${oTch === null ? '' : ` · ${toned(D(tch - oTch), tch - oTch)} contra ${T(oTch)}`}${oT === null ? '' : ` · ${toned(D(tons - oT) + ' t', tons - oT)}`}`;
}
export {total, unitResult};
