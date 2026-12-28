/* Capa de cosecha en las fichas y los informes del Maestro: TCH de diciembre, TCH oficial y cosecha prevista, con el antecedente en el
   detalle. Lee el plan y diciembre de la generación vigente del Maestro o, si este equipo los tiene cargados, de Cosecha. Sin
   diciembre ni un plan de cosecha no agrega nada. Nunca cambia los datos publicados ni las importaciones. El bloque de la ficha queda
   fuera de toda exportación; los informes piden diciembre por CASUR_DECEMBER y lo muestran aparte de octubre y del oficial. */
import {readExisting, CHANNEL} from '../../../core/harvest/db.js';
import {buildProgram, milling, sumCurrent, sumReference, reference, scopeOf, weekText, weekRange, weekName} from '../../../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../../../core/shared-data/maestro-central.js';
import {maestroSources} from '../../../core/harvest/maestro-source.js';
import {esc, num, date, moment} from '../../../core/harvest/format.js';

const host = document.getElementById('cronoContent'), t = v => num(v);
let program = null, applied = new Set(), published = '', stamp = 0, painting = false;
async function load() {
  const data = await readExisting().catch(() => null), parts = data?.sources?.length ? data : window.CRONO_DATA?.harvest ? {sources: [], decisions: data?.decisions || []} : null; program = null; stamp++;
  if (parts && window.CRONO_DATA?.meta?.dataVersion) {
    try { const view = buildMaestroView(window.CRONO_DATA), next = buildProgram({...parts, base: maestroSources(view), maestro: maestroReader(view).list(), aforo: {date: view.aforoDate}, zafra: view.estimateSeason || null}); if (Object.values(next.parts).some(p => !p.source.derived)) { program = next; published = view.aforoDate ? 'aforo ' + date(view.aforoDate) : 'dato publicado'; } }
    catch (e) { console.warn('[Maestro] No se pudo leer la capa de cosecha', e); }
  }
  // Lotes cuyo estimado publicado la app considera aplicado: la misma regla de los indicadores (una importación sin aforo autorizado dice N/D).
  applied = new Set(); const C = window.CASUR_CRONO_PARTICIPATION, every = program ? (window.CRONO_DATA.producers || []).flatMap(p => p.details || []) : [];
  if (every.length && C?.summary(every).estimateState === 'applied') for (const r of every) if (C.forecastForRow(r).usable) applied.add(String(r.codLote).toUpperCase());
  window.CASUR_ESTIMATE_PERIOD?.paint();
  paint();
  document.dispatchEvent(new CustomEvent('casur-estimate-view'));   // las vistas de estimados ya pueden mostrar el plan oficial
}
const cell = (label, value, note, key) => `<div data-k="${key}"><span>${label}</span><strong>${value}</strong><small>${note || '&nbsp;'}</small></div>`;
const DIC = 'Reestimado Dic.', NOT = 'No oficial', unofficial = `<em class="casur-cosecha__tag">${NOT}</em>`;
const tag = c => `<em class="casur-cosecha__tag"${c?.isDecember ? ' data-dic' : ''}>${!c ? 'Sin estimación' : c.isDecember ? DIC : esc(c.monthLabel[0].toUpperCase() + c.monthLabel.slice(1))}</em>`;
const row = (label, e, note = '') => e ? `<div><dt>${label}</dt><dd>${t(e.area)} ha · ${t(e.tch)} TCH${e.tons === null ? '' : ` · ${t(e.tons)} Ton`}${note ? `<small>${note}</small>` : ''}</dd></div>` : '';
// A la vista solo cifras; de dónde salen y qué usan los informes queda dentro del detalle.
const origin = () => { const s = program.parts.maestro?.source || program.parts.plan?.source; return `<p>${s?.base ? 'Datos del Maestro de Lotes' : `Dato privado de este equipo${s ? `: ${esc(s.fileName)}, cargado el ${moment(s.loadedAt)}` : ''}`}. Los informes del Maestro salen con ${official() ? 'el plan oficial' : esc((window.CASUR_ESTIMATE_PERIOD?.text() || 'la estimación publicada').replace(/^E/, 'la e'))}; el reestimado de diciembre, solo si se elige.</p>`; };
const foot = l => `<div class="casur-cosecha__foot"><button type="button" data-cosecha="${esc(l || '')}">Ver en Cosecha</button></div>`;
// El estimado publicado se nombra por su mes: solo el plan de cosecha incorporado o cargado es «oficial».
const planMonth = () => { const m = window.CASUR_ESTIMATE_PERIOD?.month?.() || 'octubre'; return m[0].toUpperCase() + m.slice(1); }, planLabel = x => `${x} ${official() ? 'oficial' : planMonth().toLowerCase()}`;
const tons = e => e ? `${t(e.tons)} Ton` : 'Sin dato';
// El aviso de Programación va dentro de la tarjeta de fecha publicada, que esta capa reemplaza en pantalla: se repite acá.
const alertText = l => { const a = (window.CRONO_DATA?.operational?.planAlerts || []).find(x => String(x.key).toUpperCase() === l.code); return a ? `<b>Revisar con Programación:</b> la fecha publicada${a.plan ? ` (${date(a.plan)})` : ''} queda a ${num(a.months)} meses de la referencia del ciclo, ${date(a.base)}.` : ''; };
// Los demás estimados que siguen a la vista son los publicados: se rotulan con su fecha para no confundirlos con los de Cosecha.
function label(on) { for (const n of host.querySelectorAll('.context-production dt,.ux09-farm-metrics dt')) if (/^(Ton\.|TCH) est/i.test(n.textContent)) { if (on) n.dataset.casurPublished = published; else delete n.dataset.casurPublished; } }
// El plan oficial conserva un solo renglón para dos lotes que antes eran uno: se dice, y no se reparte.
const joint = l => { const kids = l.plan ? l.splitTo.map(i => program.lots.get(i)).filter(x => !x.plan) : [], from = !l.plan && l.splitFrom ? program.lots.get(l.splitFrom) : null; return kids.length ? `${tons(l.plan)} · ${[l, ...kids].map(x => esc(x.lot)).join(' y ')}` : from?.plan ? `Junto con el ${esc(from.lot)}` : tons(l.plan); };
/** Lo que diciembre dijo de un lote al que no le puso producción. */
const ruled = l => /^no apta/i.test(l.classification || '') ? 'No apta' : milling(l.classification) ? 'Sin estimación' : esc(l.classification);
/** El área que corresponde al TCH que se muestra: la de diciembre, aunque sea cero; la del dato anterior; o la oficial. */
const areaCell = l => { const c = l.estimate; if (official() && l.plan) return ['Área', l.plan.area]; return l.withheld || (Number.isFinite(l.dic?.area) && (!c || c.isDecember)) ? ['Área reest. dic.', l.dic?.area] : Number.isFinite(c?.area) ? ['Área', c.area] : l.plan ? [planLabel('Área'), l.plan.area] : ['Área', l.maestroArea]; };
/** Fechas exactas del plan oficial para un lote: la suya, las de sus tramos si se programó en varias y una es la del plan, o la del lote del que se separó. */
const planDays = l => { const own = l.plan ? l : l.splitFrom ? program.lots.get(l.splitFrom) : null, parts = [...new Set((own?.tramos || []).map(x => x.week?.day).filter(Boolean))].sort(); return parts.length > 1 && (!own.plan?.day || parts.includes(own.plan.day)) ? parts : own?.plan?.day ? [own.plan.day] : []; };
/** «Cosecha prevista»: la fecha del plan. Con varios tramos se dicen todas; sin fecha oficial, «Sin programar» y la que publica Cronológico al lado. */
function harvestCell(l, crono) {
  const w = l.week, days = official() ? planDays(l) : [], away = !days.length && l.montelimar?.day, main = !official() ? weekText(w) : days.length > 2 ? `${days.length} fechas` : days.length ? days.map(date).join(' y ') : away ? date(away) : l.plan?.week?.week ? weekName(l.plan.week) : 'Sin programar';
  const extra = [official() && w?.week && days.length ? weekName(w) : official() ? '' : weekRange(w), l.cutType || '', official() && !days.length && !away && crono ? `Cronológico: ${crono}` : ''].filter(Boolean).join(' · ');
  return `<div data-k="week"><span>Cosecha prevista</span><strong>${esc(main)}</strong><small>${esc(extra) || '&nbsp;'}</small></div>`;
}
function lotHtml(l, {age = '', crono = ''} = {}) {
  const c = l.estimate, [areaName, area] = areaCell(l), tags = [l.aptitude === 'pendiente' ? 'Por confirmar para cosecha' : l.aptitude === 'excluida' ? 'Confirmado: no se cosecha' : '', l.aptitudeConflict ? `Revisar: ${ruled(l)}` : '', l.inferred.length ? 'Área por revisar' : '', l.splitFrom ? 'Lote nuevo' : '', scopeOf(l) === 'montelimar' ? 'Montelimar' : ''].filter(Boolean).map(x => `<em class="casur-cosecha__tag">${x}</em>`).join('');
  const more = [c && !c.isDecember ? l.classification ? `El reestimado de diciembre lo clasifica «${esc(l.classification)}», sin TCH: se muestra el último disponible.` : 'Sin reestimado de diciembre: se muestra el último disponible.' : '', l.splitFrom ? 'Proviene de la división de otro lote.' : '', c?.areaAfterSplit ? 'El área es la que quedó después de la división.' : '', l.splitTo.length ? `Antes tenía ${t(l.splitArea)} ha: en diciembre se separó el lote ${l.splitTo.map(i => esc(program.lots.get(i).lot)).join(', ')}. El historial queda en este lote y el mapa muestra el límite anterior.` : '', l.tramos.length > 1 ? `Programado en ${l.tramos.length} tramos: ${l.tramos.map(x => t(x.area) + (x.areaDerived ? ' *' : '')).join(' + ')} ha.` : '', l.inferred.length ? '* Área inferida con toneladas ÷ TCH: no es un dato oficial.' : ''].filter(Boolean).map(x => `<p>${x}</p>`).join('');
  return `<div class="casur-cosecha__head"><h3>Cosecha ${esc(program.zafra || '')}</h3>${tags}</div><div class="casur-cosecha__grid">${cell(areaName, `${t(area)} ha`, '', 'area')}${age ? cell('Edad actual', esc(age), '', 'age') : ''}${cell(official() ? 'TCH estimado' : planLabel('TCH'), l.plan ? t(l.plan.tch) : '—', joint(l), 'plan')}${cell(!c || c.isDecember || l.withheld ? `${DIC}<button type="button" class="casur-cosecha__i" data-cosecha-info aria-label="Qué es el ${DIC}" title="Evaluación de campo de diciembre. No es el estimado oficial.">i</button>` : monthly(c), t(l.withheld ? l.dic?.tch : c?.tch), l.withheld ? ruled(l) : tons(c), 'tch')}${harvestCell(l, crono)}</div>
  ${alertText(l) ? `<p>${alertText(l)}</p>` : ''}<div class="casur-cosecha__acts"><details><summary>Detalle</summary><dl>${official() && planDays(l).length > 1 ? `<div><dt>Fechas programadas</dt><dd>${l.tramos.filter(x => x.week?.day).map(x => `${date(x.week.day)}<small>${t(x.area)} ha${x.tons ? ` · ${t(x.tons)} Ton` : ''}</small>`).join('')}</dd></div>` : ''}${row(`${DIC}, no oficial`, l.withheld || ['valido', 'cero'].includes(l.dicState) ? l.dic : null, l.withheld ? ruled(l) : '')}${l.oct ? row('Octubre', l.oct, 'Antecedente') : row(esc(published[0].toUpperCase() + published.slice(1)), l.app, 'Antecedente')}${row(official() ? 'Plan oficial' : planMonth(), l.plan)}${l.front ? `<div><dt>Frente</dt><dd>${esc(l.front)}${l.condition ? ' · ' + esc(l.condition) : ''}</dd></div>` : ''}${l.montelimar ? `<div><dt>Montelimar</dt><dd>${t(l.montelimar.area)} ha · ${t(l.montelimar.tons)} Ton<small>${date(l.montelimar.day)}</small></dd></div>` : ''}</dl>${more}${origin()}</details><button type="button" data-cosecha="${esc(l.id)}">Ver en Cosecha <span aria-hidden="true">›</span></button></div>`;
}
const monthly = c => !c || c.isDecember ? `TCH ${DIC}` : `TCH ${esc(c.monthLabel[0].toLowerCase() + c.monthLabel.slice(1))}`;
function farmHtml(every) {
  const lots = every.filter(l => scopeOf(l) !== 'montelimar'), away = every.filter(l => !lots.includes(l)), days = every.filter(l => !l.week?.week && l.week?.day).map(l => l.week.day).sort(), span = days.length ? date(days[0]) + (days.at(-1) !== days[0] ? ` al ${date(days.at(-1))}` : '') : '';
  const s = sumCurrent(lots), dic = sumReference(lots, 'dic'), plan = sumReference(lots, 'oficial'), weeks = lots.map(l => l.week).filter(w => w?.week).sort((a, b) => a.week - b.week), list = every.slice().sort((a, b) => String(a.lot).localeCompare(String(b.lot), 'es', {numeric: true})), sum = v => v.lots ? `${t(v.tons)} Ton` : 'Sin dato';
  return `<div class="casur-cosecha__head"><h3>Cosecha ${esc(program.zafra || '')}</h3><em class="casur-cosecha__tag"${s.lots && s.december === s.lots ? ' data-dic' : ''}>${lots.length ? `${s.december} de ${s.lots} lotes con reestimado` : 'Montelimar'}</em></div><div class="casur-cosecha__grid">${cell(plan.lots ? planLabel('Área') : dic.lots ? 'Área reest. dic.' : 'Área', lots.length ? `${t(plan.lots ? plan.area : dic.lots ? dic.area : lots.reduce((n, l) => n + (areaCell(l)[1] || 0), 0))} ha` : '—', '', 'area')}${cell(planLabel('TCH'), plan.lots ? t(plan.tch) : '—', sum(plan), 'plan')}${cell(`TCH ${DIC}`, dic.lots ? t(dic.tch) : '—', `${sum(dic)}${dic.lots ? ` · ${NOT}` : ''}`, 'tch')}${cell('Cosecha prevista', !weeks.length ? span || 'Sin programar' : weeks[0].week === weeks.at(-1).week ? weekName(weeks[0]) : weeks[0].byDate ? `${date(weeks[0].from).slice(0, 6)} a ${date(weeks.at(-1).to).slice(0, 6)}` : `Semanas ${weeks[0].week} a ${weeks.at(-1).week}`, weeks.length && span ? `${away.length ? 'Montelimar' : 'Otros'}: ${span}` : '', 'week')}</div>
  ${away.length ? `<p><b>Montelimar, aparte:</b> ${away.length} ${away.length === 1 ? 'lote' : 'lotes'} · ${t(away.reduce((n, l) => n + (l.montelimar?.area || 0), 0))} ha · ${t(away.reduce((n, l) => n + (l.montelimar?.tons || 0), 0))} Ton</p>` : ''}
  <details open><summary>Lotes</summary><ul>${list.map(l => `<li><button type="button" data-lote="${esc(l.id)}"><b>Lote ${esc(l.lot || l.code)}</b><span>${t(areaCell(l)[1])} ha · ${official() && l.plan ? `${t(l.plan.tch)} TCH · ${t(l.plan.tons)} Ton` : l.withheld ? ruled(l) : `${t(l.estimate?.tch)} TCH · ${t(l.estimate?.tons)} Ton`}</span>${official() && l.plan && (l.withheld || l.estimate?.isDecember) ? `<span>${DIC}: ${l.withheld ? ruled(l) : `${t(l.estimate.tch)} TCH · ${t(l.estimate.tons)} Ton`}</span>` : ''}<span>${esc(weekText(l.week))}${l.aptitude === 'pendiente' ? ' · por confirmar' : ''}${l.splitFrom ? ' · lote nuevo' : ''}${scopeOf(l) === 'montelimar' ? ' · Montelimar' : ''}</span>${official() && l.plan ? '' : tag(l.estimate)}</button></li>`).join('')}</ul></details><details><summary>Detalle</summary>${origin()}</details>${foot('')}`;
}
/* Diciembre para los informes. Cada cifra sale del mismo registro: nunca el TCH de un mes con el área de otro. */
const known = l => l.plan || l.montelimar || l.inDecember, lotOf = code => program?.lots.get(program.byCode.get(String(code).toUpperCase())) || null, valid = l => ['valido', 'cero'].includes(l.dicState);
const plain = l => ruled(l).replace(/&amp;/g, '&'), add = (list, f) => { const ok = list.map(f).filter(Boolean), area = ok.reduce((n, e) => n + (e.area || 0), 0), tons = ok.reduce((n, e) => n + (e.tons || 0), 0); return {lots: ok.length, area, tons, tch: area > 0 ? tons / area : null}; };
// La estimación publicada es la de Cronológico (molienda con estimado utilizable: área por TCH). Las columnas de octubre del Excel no la reemplazan.
const published1 = l => l.app && applied.has(l.code) ? {area: l.app.area, tons: (l.app.area || 0) * l.app.tch} : null, dicOf = l => valid(l) ? reference.dic(l) : null;
const december = l => { if (!l?.inDecember) return null; const e = dicOf(l), split = l.splitTo.map(i => program.lots.get(i)).filter(x => x?.inDecember).map(x => ({lot: x.lot, ...(dicOf(x) || {area: x.dic?.area ?? null, tch: null, tons: null, status: plain(x)})})), more = {split, before: split.length ? l.splitArea ?? null : null};
  if (!e) return {area: l.dic?.area ?? null, tch: null, tons: null, status: plain(l), ...more};
  return {area: e.area, tch: e.tch, tons: e.area === null && !e.tons ? null : e.tons, ...(l.aptitudeConflict ? {conflict: plain(l)} : {}), ...more}; };
/** Lotes de un informe, con los que diciembre trae y el catálogo del Maestro todavía no: los separados de otro y, en una finca completa, los nuevos. */
const official = () => !!program?.parts.plan && !program.parts.plan.source.derived, zoneKey = z => String(z || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*\d+\s*-\s*/, '').trim(), farmCode = l => String(l.farm || l.farmKey || '');
// Un lote nuevo sin zona en el archivo toma la de su finca; si tampoco se conoce, entra solo en el informe de todas las zonas.
const zoneOf = l => zoneKey(l.zone || [...program.lots.values()].find(x => x.inMaestro && farmCode(x) === farmCode(l))?.zone);
const fresh = zone => [...(program?.lots.values() || [])].filter(l => !l.inMaestro && !l.splitFrom && (l.inDecember || (l.plan && official())) && (!zone || (scopeOf(l) !== 'intercambio' && zoneOf(l) === zoneKey(zone))));
const scopeLots = (codes, farms, zone) => { const own = codes.map(lotOf).filter(Boolean), ids = new Set(own.map(l => l.id)); return own.concat([...(program?.lots.values() || [])].filter(l => !ids.has(l.id) && l.splitFrom && ids.has(l.splitFrom)), fresh(zone).filter(l => !ids.has(l.id) && (farms === null || farms.map(String).includes(farmCode(l))))); };
window.CASUR_DECEMBER = Object.freeze({
  /** ¿El ámbito tiene diciembre? Un lote suyo evaluado, o uno nuevo con producción en sus fincas (null: todas) y su zona. Sin lista: ¿hay alguno en total? */
  covers: (codes, {farms = [], zone = ''} = {}) => !!program && (codes ? codes.some(c => lotOf(c)?.inDecember) || fresh(zone).some(l => dicOf(l) && (farms === null || farms.map(String).includes(farmCode(l)))) : [...program.lots.values()].some(l => l.inDecember)),
  /** Fincas con lotes que diciembre o el plan traen y el catálogo no, en una zona (vacía: todas). */
  newFarms: zone => [...new Map(fresh(zone).filter(dicOf).map(l => [farmCode(l), l.name || farmCode(l)]))].map(([code, name]) => ({code, name})),
  lot: code => december(lotOf(code)),
  official: code => { const l = lotOf(code); return l?.plan && official() ? {...l.plan} : null; },
  /** ¿Está el plan oficial? Entonces es la referencia de los informes. `label`: su fecha y la del reestimado, para el encabezado. */
  hasOfficial: (codes = null) => official() && (codes ? codes.some(c => !!lotOf(c)?.plan) : true),
  dates: () => ({official: program?.parts.plan?.source.planDate || null, december: program?.parts.maestro?.source.decemberDate || null}),
  /**
   * Referencias de la zafra, una por renglón y con su cantidad de lotes. `farms`: fincas que el informe muestra completas
   * (null: todas); `zone`: limita los lotes nuevos a una zona.
   * Para comparar diciembre con lo publicado se arma un solo conjunto: los lotes que tienen los dos datos, con un lote dividido y los que
   * se separaron de él como una unidad. «mismos» y «comparable» son ese conjunto visto por cada estimación; `compare` los devuelve siempre.
   */
  references(codes, {farms = [], zone = ''} = {}) {
    if (!program) return [];
    const list = scopeLots(codes, farms, zone), ids = new Set(list.map(l => l.id)), units = new Map(); for (const l of list) { const k = l.splitFrom && ids.has(l.splitFrom) ? l.splitFrom : l.id; if (!units.has(k)) units.set(k, []); units.get(k).push(l); }
    const both = [...units.values()].filter(u => u.some(dicOf) && u.some(published1)).flat(), alone = [...units.values()].filter(u => u.some(dicOf) && !u.some(published1)).flat().filter(dicOf);
    const oct = add(list, published1), D = add(list, dicOf), O = sumReference(list, 'oficial'), same = add(both, published1), dSame = add(both, dicOf), rows = [];
    if (oct.lots) rows.push({key: 'octubre', ...oct}); if (O.lots && official()) rows.unshift({key: 'oficial', ...O});
    if (D.lots) { rows.push({key: 'diciembre', ...D}); if (alone.length && same.lots) rows.push({key: 'comparable', ...dSame}); if (same.lots && (same.lots !== oct.lots || alone.length)) rows.push({key: 'mismos', ...same}); }
    // Diciembre con el plan oficial donde no hubo reajuste: la expectativa completa del ámbito.
    if (D.lots && official() && list.some(l => l.keepsPlan)) rows.push({key: 'consolidado', ...sumReference(list, 'ajuste')});
    const away = add(list.filter(l => l.montelimar), dicOf);
    return Object.assign(rows, {compare: same.lots ? {published: same, december: dSame} : null, alone: alone.length, withheld: list.filter(l => l.withheld).length, conflicts: list.filter(l => dicOf(l) && l.aptitudeConflict && l.aptitude !== 'incluida').length, montelimar: away.lots ? away : null, fresh: list.filter(l => !l.inMaestro && l.inDecember).map(l => l.lot || l.code), planOnly: official() ? list.filter(l => !l.inMaestro && !l.inDecember && l.plan).map(l => l.lot || l.code) : []});
  },
});
function paint() {
  if (painting || !host) return; painting = true; window.CASUR_ESTIMATE_PERIOD?.paint();
  try {
    const old = host.querySelector('.casur-cosecha'), kpis = host.querySelector('#cronoPrintPanel .kpis'), scope = host.dataset.geoScope, farm = String(document.getElementById('cronoProducerSelect')?.value || '');
    const lot = program && scope === 'lot' ? program.lots.get(program.byCode.get(String(host.dataset.geoLotId).toUpperCase())) : null, lots = program && scope === 'farm' ? [...program.lots.values()].filter(l => (l.farm || l.farmKey) === farm && (known(l) || l.current)) : [];
    // La edad y la fecha publicada se leen de las tarjetas del Maestro: no se calculan otra vez.
    const shown = re => { const k = kpis && [...kpis.querySelectorAll('.kpi')].find(n => re.test(n.querySelector('.label')?.textContent || '')); return k ? (k.querySelector('strong')?.textContent || '').trim() : ''; }, age = lot ? shown(/Edad actual/i) : '', crono = lot ? shown(/Fecha.*cosecha/i) : '';
    const html = !kpis ? '' : lot && known(lot) ? lotHtml(lot, {age, crono: /\d/.test(crono) ? crono : ''}) : lots.some(known) ? farmHtml(lots) : '', key = `${stamp}|${scope}|${lot?.id || farm}|${age}`;
    label(!!html); if (!html) { old?.remove(); return; }
    if (old?.dataset.key === key && old.nextElementSibling === kpis) return;
    old?.remove(); const box = document.createElement('section'); box.className = 'casur-cosecha no-print export-excluded'; box.dataset.exportExclude = 'true'; box.dataset.masterRuntimeOnly = 'true'; box.dataset.key = key; box.dataset.scope = scope;
    box.toggleAttribute('data-official', official()); if (lot) { box.toggleAttribute('data-estimate', lot.withheld || (official() && !!lot.plan) || Number.isFinite(lot.estimate?.tons)); box.toggleAttribute('data-week', !!lot.week || official()); box.toggleAttribute('data-age', !!age); }
    box.innerHTML = html; kpis.before(box);
  } finally { painting = false; }
}
host?.addEventListener('click', e => {
  if (e.target.closest('[data-cosecha-info]')) { const d = e.target.closest('.casur-cosecha').querySelector('details'); d.open = !d.open; return; }
  const b = e.target.closest('.casur-cosecha [data-lote],.casur-cosecha [data-cosecha]'); if (!b) return;
  const l = program?.lots.get(b.dataset.lote || '');
  if (l?.inMaestro) { window.CASUR_MAESTRO_UX?.activate('cronologico'); window.selectCronoSuerteSuggestion?.(l.farm, l.lot); return; }
  // Cosecha es una vista del Maestro: se abre acá mismo, en el lote o en la finca que se estaba viendo.
  const id = b.dataset.lote || b.dataset.cosecha, farm = String(document.getElementById('cronoProducerSelect')?.value || '');
  window.CASUR_COSECHA?.open(id ? '#/lote/' + encodeURIComponent(id) : farm ? '#/hoy?finca=' + encodeURIComponent(farm) : '#/hoy');
});
if (host) {
  new MutationObserver(paint).observe(host, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-geo-scope', 'data-geo-lot-id', 'data-ready']});
  document.addEventListener('casur-crono-effective-change', load); document.addEventListener('casur-master-overlay', load);
  try { new BroadcastChannel(CHANNEL).onmessage = load; } catch { /* sin aviso entre ventanas */ }
  if (window.CASUR_PRODUCTION_READY || window.CRONO_DATA?.meta) void load(); else window.addEventListener('load', load, {once: true});
}
