/* Capa privada de cosecha en las fichas del Maestro: estimación vigente, antecedente, plan original y semana programada.
   Solo lee lo que se cargó en el módulo Cosecha de este equipo. Sin esa carga no agrega nada, y nunca cambia los datos
   publicados, las importaciones ni los informes: el bloque queda fuera de toda exportación. */
import {readExisting, CHANNEL} from '../../../core/harvest/db.js';
import {buildProgram, sumCurrent, weekText, weekRange} from '../../../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../../../core/shared-data/maestro-central.js';
import {esc, num, date, moment} from '../../../core/harvest/format.js';

const host = document.getElementById('cronoContent'), t = v => num(v);
let program = null, published = '', stamp = 0, painting = false;
async function load() {
  const data = await readExisting().catch(() => null), parts = data?.sources?.length ? data : null; program = null; stamp++;
  if (parts && window.CRONO_DATA?.meta?.dataVersion) {
    try { const view = buildMaestroView(window.CRONO_DATA), next = buildProgram({...parts, maestro: maestroReader(view).list(), aforo: {date: view.aforoDate}, zafra: view.estimateSeason || null}); if (Object.keys(next.parts).length) { program = next; published = view.aforoDate ? 'aforo ' + date(view.aforoDate) : 'dato publicado'; } }
    catch (e) { console.warn('[Maestro] No se pudo leer la capa de cosecha', e); }
  }
  window.CASUR_ESTIMATE_PERIOD?.setDecember(!!program && [...program.lots.values()].some(l => l.dicState === 'valido'));
  paint();
}
const cell = (label, value, note, key) => `<div data-k="${key}"><span>${label}</span><strong>${value}</strong><small>${note || '&nbsp;'}</small></div>`;
const tag = c => `<em class="casur-cosecha__tag"${c?.isDecember ? ' data-dic' : ''}>${!c ? 'Sin estimación' : c.isDecember ? 'Diciembre' : esc(c.monthLabel[0].toUpperCase() + c.monthLabel.slice(1))}</em>`;
const row = (label, e, note = '') => e ? `<div><dt>${label}</dt><dd>${t(e.area)} ha · ${t(e.tch)} TCH · ${t(e.tons)} t${note ? `<small>${note}</small>` : ''}</dd></div>` : '';
const foot = l => { const s = program.parts.maestro?.source || program.parts.plan?.source; return `<div class="casur-cosecha__foot"><small>Dato privado de este equipo${s ? ` · ${esc(s.fileName)}, cargado el ${moment(s.loadedAt)}` : ''}. Los PDF e imágenes del Maestro todavía no usan este dato: indican ${esc((window.CASUR_ESTIMATE_PERIOD?.text() || 'la estimación publicada').replace(/^E/, 'e'))}.</small><button type="button" data-cosecha="${esc(l || '')}">Ver en Cosecha</button></div>`; };
// El aviso de Programación va dentro de la tarjeta de fecha publicada, que esta capa reemplaza en pantalla: se repite acá.
const alertText = l => { const a = (window.CRONO_DATA?.operational?.planAlerts || []).find(x => String(x.key).toUpperCase() === l.code); return a ? `<b>Revisar con Programación:</b> la fecha publicada${a.plan ? ` (${date(a.plan)})` : ''} queda a ${num(a.months)} meses de la referencia del ciclo, ${date(a.base)}.` : ''; };
// Los demás estimados que siguen a la vista son los publicados: se rotulan con su fecha para no confundirlos con la estimación vigente.
function label(on) { for (const n of host.querySelectorAll('.context-production dt,.ux09-farm-metrics dt')) if (/^(Ton\.|TCH) est/i.test(n.textContent)) { if (on) n.dataset.casurPublished = published; else delete n.dataset.casurPublished; } }
function lotHtml(l) {
  const c = l.current, w = l.week, status = l.aptitude === 'pendiente' ? `Planificado, aptitud pendiente de confirmar: diciembre lo clasifica «${esc(l.aptitudeReason)}».` : l.aptitude === 'excluida' ? 'Confirmado no apto: fuera de la meta revisada.' : '';
  const old = c && !c.isDecember ? `${l.classification ? `En diciembre quedó clasificado «${esc(l.classification)}», sin TCH.` : 'No hay dato de diciembre para este lote.'} Se muestra el último disponible.` : '';
  return `<div class="casur-cosecha__head"><h3>Estimación vigente</h3>${tag(c)}</div><div class="casur-cosecha__grid">${cell('Área', `${t(c?.area ?? l.plan?.area)} ha`, '', 'area')}${cell('TCH', t(c?.tch), c?.zero ? 'Cero en el archivo' : c ? (c.isDecember ? 'Diciembre' : esc(c.monthLabel)) : 'Sin dato', 'tch')}${cell('Toneladas', `${t(c?.tons)} t`, '', 'tons')}${cell('Programado', esc(weekText(w)), weekRange(w), 'week')}</div>
  ${[status, old, l.splitFrom ? 'Proviene de la división de otro lote.' : '', c?.areaAfterSplit ? 'El área es la que quedó después de la división.' : '', l.splitTo.length ? `Antes tenía ${t(l.splitArea)} ha: en diciembre se separó el lote ${l.splitTo.map(i => esc(program.lots.get(i).lot)).join(', ')}. El historial queda en este lote y el mapa muestra el límite anterior.` : '', alertText(l), l.tramos.length > 1 ? `Programado en ${l.tramos.length} tramos: ${l.tramos.map(x => t(x.area) + (x.areaDerived ? ' *' : '')).join(' + ')} ha.` : '', l.inferred.length ? '<b>Área por revisar.</b> * Inferida con toneladas ÷ TCH porque el archivo no concuerda; no es un dato oficial. Se confirma o corrige en Cosecha.' : ''].filter(Boolean).map(x => `<p>${x}</p>`).join('')}
  <details><summary>Octubre y plan original</summary><dl>${row('Octubre', l.oct || l.app, 'Antecedente')}${row('Plan original', l.plan, 'Se conserva sin cambios')}${l.montelimar ? `<div><dt>Montelimar</dt><dd>${t(l.montelimar.area)} ha · ${t(l.montelimar.tons)} t<small>${date(l.montelimar.day)}</small></dd></div>` : ''}</dl></details>${foot(l.id)}`;
}
function farmHtml(lots) {
  const s = sumCurrent(lots), plan = lots.filter(l => l.plan), list = lots.slice().sort((a, b) => String(a.lot).localeCompare(String(b.lot), 'es', {numeric: true}));
  return `<div class="casur-cosecha__head"><h3>Estimación vigente de la finca</h3><em class="casur-cosecha__tag"${s.december === s.lots ? ' data-dic' : ''}>${s.december} de ${s.lots} lotes con diciembre</em></div><div class="casur-cosecha__grid">${cell('Área', `${t(s.area)} ha`, `${s.covered} lotes con estimación`, 'area')}${cell('TCH ponderado', t(s.tch), '', 'tch')}${cell('Toneladas', `${t(s.tons)} t`, '', 'tons')}${cell('Plan original', plan.length ? `${t(plan.reduce((n, l) => n + (l.plan.tons || 0), 0))} t` : '—', plan.length ? `${plan.length} lotes` : 'Sin programar', 'week')}</div>
  <details open><summary>Lotes</summary><ul>${list.map(l => `<li><button type="button" data-lote="${esc(l.id)}"><b>Lote ${esc(l.lot)}</b><span>${t(l.current?.area ?? l.plan?.area)} ha · ${t(l.current?.tch)} TCH · ${t(l.current?.tons)} t</span><span>${esc(weekText(l.week))}${l.aptitude === 'pendiente' ? ' · aptitud pendiente' : ''}${l.splitFrom ? ' · lote nuevo' : ''}</span>${tag(l.current)}</button></li>`).join('')}</ul></details>${foot('')}`;
}
function paint() {
  if (painting || !host) return; painting = true;
  try {
    const old = host.querySelector('.casur-cosecha'), kpis = host.querySelector('#cronoPrintPanel .kpis'), scope = host.dataset.geoScope, farm = String(document.getElementById('cronoProducerSelect')?.value || '');
    const lot = program && scope === 'lot' ? program.lots.get(program.byCode.get(String(host.dataset.geoLotId).toUpperCase())) : null, known = l => l.plan || l.montelimar || l.inDecember, lots = program && scope === 'farm' ? [...program.lots.values()].filter(l => l.farm === farm && (known(l) || l.current)) : [];
    const html = !kpis ? '' : lot && known(lot) ? lotHtml(lot) : lots.some(known) ? farmHtml(lots) : '', key = `${stamp}|${scope}|${lot?.id || farm}`;
    label(!!html); if (!html) { old?.remove(); return; }
    if (old?.dataset.key === key && old.nextElementSibling === kpis) return;
    old?.remove(); const box = document.createElement('section'); box.className = 'casur-cosecha no-print export-excluded'; box.dataset.exportExclude = 'true'; box.dataset.masterRuntimeOnly = 'true'; box.dataset.key = key; box.dataset.scope = scope;
    if (lot) { box.toggleAttribute('data-estimate', !!lot.current); box.toggleAttribute('data-week', !!lot.week); }
    box.innerHTML = html; kpis.before(box);
  } finally { painting = false; }
}
host?.addEventListener('click', e => {
  const b = e.target.closest('.casur-cosecha [data-lote],.casur-cosecha [data-cosecha]'); if (!b) return;
  const l = program?.lots.get(b.dataset.lote || '');
  if (l?.inMaestro) { window.CASUR_MAESTRO_UX?.activate('cronologico'); window.selectCronoSuerteSuggestion?.(l.farm, l.lot); return; }
  const id = b.dataset.lote || b.dataset.cosecha; if (id) try { localStorage.setItem('casur-cosecha-abrir', id); } catch { /* abre en Hoy */ }
  if (window.parent !== window) window.parent.location.hash = '#/modulo/cosecha'; else location.href = '../cosecha/index.html';
});
if (host) {
  new MutationObserver(paint).observe(host, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-geo-scope', 'data-geo-lot-id', 'data-ready']});
  document.addEventListener('casur-crono-effective-change', load); document.addEventListener('casur-master-overlay', load);
  try { new BroadcastChannel(CHANNEL).onmessage = load; } catch { /* sin aviso entre ventanas */ }
  if (window.CASUR_PRODUCTION_READY || window.CRONO_DATA?.meta) void load(); else window.addEventListener('load', load, {once: true});
}
