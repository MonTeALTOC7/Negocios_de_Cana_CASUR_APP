/* Capa de cosecha en las fichas y los informes del Maestro. Dos preguntas que no se mezclan:
   - cuánto produce un lote: la referencia elegida (octubre, que es la oficial; optimista o Reestimado Dic., no oficiales);
   - cuándo y cómo se cosecha: siempre el plan de cosecha (fecha, semana, frente, corte y tramos).
   Lee la generación vigente del Maestro o, si este equipo los tiene cargados, los archivos de Cosecha. Nunca cambia los datos publicados
   ni las importaciones. El bloque de la ficha queda fuera de toda exportación; los informes piden sus cifras por CASUR_DECEMBER. */
import {readExisting, CHANNEL} from '../../../core/harvest/db.js';
import {buildProgram, milling, sumReference, reference, scopeOf, unitedBy, inAmbito, outOfPlan, weekText, weekRange, weekName} from '../../../core/harvest/program.js';
import {buildMaestroView, maestroReader} from '../../../core/shared-data/maestro-central.js';
import {maestroSources} from '../../../core/harvest/maestro-source.js';
import {esc, num, date, moment} from '../../../core/harvest/format.js';

const host = document.getElementById('cronoContent'), t = v => num(v);
let base = null, program = null, applied = new Set(), stamp = 0, painting = false;
async function load() {
  const data = await readExisting().catch(() => null), parts = data?.sources?.length ? data : {sources: [], decisions: data?.decisions || []}; base = program = null; stamp++;
  if (window.CRONO_DATA?.meta?.dataVersion) {
    // «base» sirve a los informes con o sin plan incorporado; el cuadro de la ficha aparece solo cuando hay plan o diciembre de verdad.
    try { const view = buildMaestroView(window.CRONO_DATA); base = buildProgram({...parts, base: maestroSources(view), maestro: maestroReader(view).list(), aforo: {date: view.aforoDate}, zafra: view.estimateSeason || null}); if (Object.values(base.parts).some(p => !p.source.derived)) program = base; }
    catch (e) { console.warn('[Maestro] No se pudo leer la capa de cosecha', e); }
  }
  // Lotes cuyo estimado publicado la app considera aplicado: la misma regla de los indicadores (una importación sin aforo autorizado dice N/D).
  applied = new Set(); const C = window.CASUR_CRONO_PARTICIPATION, every = base ? (window.CRONO_DATA.producers || []).flatMap(p => p.details || []) : [];
  if (every.length && C?.summary(every).estimateState === 'applied') for (const r of every) if (C.forecastForRow(r).usable) applied.add(String(r.codLote).toUpperCase());
  window.CASUR_ESTIMATE_PERIOD?.paint();
  paint();
  document.dispatchEvent(new CustomEvent('casur-estimate-view'));   // las vistas de estimados ya pueden usar el reestimado y las fechas del plan
}
const cell = (label, value, note, key) => `<div data-k="${key}"><span>${label}</span><strong>${value}</strong>${note ? `<small>${note}</small>` : ''}</div>`;
const DIC = 'Reestimado Dic.', NOT = 'No oficial', WORD = {octubre: 'oficial', optimista: 'optimista', diciembre: DIC};
// Lo que dice cada fuente, en columnas: se comparan de arriba a abajo. El plan va último y separado: programa, no estima.
const row = (label, e, note = '', cls = '') => e || note ? `<div role="row"${cls ? ` class="${cls}"` : ''}><b role="rowheader">${label}${note ? `<small>${note}</small>` : ''}</b>${[e?.area, e?.tch, e?.tons].map(v => `<span role="cell">${Number.isFinite(v) ? t(v) : '—'}</span>`).join('')}</div>` : '';   // no es una <table>: el motor de Cronológico completa todas las del panel del informe
/** ¿Hay un plan de cosecha incorporado o cargado? Decide fechas, semanas, frentes y tramos; nunca una cifra de producción. */
const hasPlan = () => !!base?.parts.plan && !base.parts.plan.source.derived;
// Solo se avisa lo que cambia la lectura: que el equipo está usando datos propios y no los publicados.
const origin = () => { const s = program.parts.maestro?.source || program.parts.plan?.source; return !s || s.base ? '' : `<p>Dato cargado en este equipo el ${moment(s.loadedAt)}: no es el publicado.</p>`; };
const foot = l => `<div class="casur-cosecha__foot"><button type="button" data-cosecha="${esc(l || '')}">Ver en Cosecha</button></div>`;
// El aviso de Programación va dentro de la tarjeta de fecha publicada, que esta capa reemplaza en pantalla: se repite acá.
const alertText = l => { const a = (window.CRONO_DATA?.operational?.planAlerts || []).find(x => String(x.key).toUpperCase() === l.code); return a ? `<b>Revisar con Programación:</b> la fecha publicada${a.plan ? ` (${date(a.plan)})` : ''} queda a ${num(a.months)} meses de la referencia del ciclo, ${date(a.base)}.` : ''; };
/** Lo que diciembre dijo de un lote al que no le puso producción. */
const ruled = l => /^no apta/i.test(l.classification || '') ? 'No apta' : milling(l.classification) ? 'Sin estimación' : esc(l.classification);
/** La cifra de un lote en cada referencia: la misma cuenta de Cronológico y de Cosecha. Si la referencia no lo trae, queda sin dato: no se completa con otra. */
const counted = (l, e) => e && applied.has(l.code) ? {...e, tons: (e.area || 0) * e.tch} : null;
const FIG = {octubre: l => counted(l, reference.octubre(l)), optimista: l => counted(l, reference.optimista(l)), diciembre: l => valid(l) ? reference.dic(l) : null};
/** Dos lotes que esa referencia cuenta juntos porque antes eran uno: se dice, y no se reparte. */
const joint = (l, ref) => { const ids = unitedBy(l, ref === 'diciembre' ? 'dic' : ref, program.lots).map(i => esc(program.lots.get(i).lot)); return !ids.length ? '' : FIG[ref](l) ? `Incluye el lote ${ids.join(' y ')}` : `Junto con el lote ${ids[0]}`; };
/** Por qué un lote no tiene cifra en la referencia a la vista. */
const missing = (l, ref) => joint(l, ref) || (ref === 'diciembre' ? l.withheld ? ruled(l) : 'Sin reestimado' : /semilla/i.test(l.classification || '') || window.CASUR_OPERATIONAL_IMPORT?.participation(rowOf(l) || {}).status === 'seed' ? 'Semilla' : ref === 'octubre' ? 'Sin estimado oficial' : 'Sin optimista');
const rowOf = l => (window.CRONO_DATA?.producers || []).find(p => String(p.code) === String(l.farm))?.details?.find(r => String(r.codLote).toUpperCase() === l.code) || null;
/** Referencia elegida en el selector; la ficha la sigue. */
const chosen = () => window.CASUR_ESTIMATE_PERIOD?.view?.('cronologico') || 'octubre';
/** Fechas exactas del plan de cosecha para un lote: la suya, las de sus tramos si se programó en varias y una es la del plan, o la del lote del que se separó. */
const planDays = l => { const own = l.plan ? l : l.splitFrom ? program.lots.get(l.splitFrom) : null, parts = [...new Set((own?.tramos || []).map(x => x.week?.day).filter(Boolean))].sort(); return parts.length > 1 && (!own.plan?.day || parts.includes(own.plan.day)) ? parts : own?.plan?.day ? [own.plan.day] : []; };
/** «Cosecha prevista»: la fecha del plan. Con varios tramos se dicen todas; sin fecha en el plan, «Sin programar» y la otra que trae el Maestro al lado. */
function harvestCell(l, crono) {
  const w = l.week, days = hasPlan() ? planDays(l) : [], away = !days.length && l.montelimar?.day, main = !hasPlan() ? weekText(w) : days.length > 2 ? `${days.length} fechas` : days.length ? days.map(date).join(' y ') : away ? date(away) : l.plan?.week?.week ? weekName(l.plan.week) : 'Sin programar';
  const extra = [hasPlan() && w?.week && days.length ? weekName(w) : hasPlan() ? '' : weekRange(w), l.cutType || '', hasPlan() && !days.length && !away && crono ? `Otra fecha en el Maestro: ${crono}` : ''].filter(Boolean).join(' · ');
  return `<div data-k="week"><span>Cosecha prevista</span><strong>${esc(main)}</strong>${extra ? `<small>${esc(extra)}</small>` : ''}</div>`;
}
function lotHtml(l, {age = '', crono = ''} = {}) {
  const ref = chosen(), e = FIG[ref](l), off = ref !== 'octubre', together = joint(l, ref), tag = x => `<em class="casur-cosecha__tag">${x}</em>`;
  const tags = [l.aptitude === 'pendiente' ? 'Por confirmar para cosecha' : l.aptitude === 'excluida' ? 'Confirmado: no se cosecha' : '', l.aptitudeConflict ? `Revisar: ${ruled(l)}` : '', l.inferred.length ? 'Área por revisar' : '', l.splitFrom ? 'Lote nuevo' : '', l.montelimar && !l.plan ? 'Montelimar' : outOfPlan(l, program) ? 'Fuera del plan de cosecha' : ''].filter(Boolean).map(tag).join('');
  const more = [l.splitFrom ? 'Proviene de la división de otro lote.' : '', l.splitTo.length ? `Antes tenía ${t(l.splitArea)} ha: en diciembre se separó el lote ${l.splitTo.map(i => esc(program.lots.get(i).lot)).join(', ')}. El historial queda en este lote y el mapa muestra el límite anterior.` : '', l.tramos.length > 1 ? `Programado en ${l.tramos.length} tramos: ${l.tramos.map(x => t(x.area) + (x.areaDerived ? ' *' : '')).join(' + ')} ha.` : '', l.inferred.length ? '* Área calculada (toneladas ÷ TCH), por revisar.' : ''].filter(Boolean).map(x => `<p>${x}</p>`).join('');
  const dic = l.withheld ? row(DIC, {area: l.dic?.area}, `No oficial · ${ruled(l)}`) : FIG.diciembre(l) ? row(DIC, FIG.diciembre(l), 'No oficial') : '', plan = hasPlan() ? l.plan : null, facts = plan ? [l.front ? `Frente ${esc(String(l.front).replace(/^F(?=\d)/i, ''))}` : '', plan.condition ? esc(plan.condition) : ''].filter(Boolean).join(' · ') : '', up = FIG.optimista(l);
  return `<div class="casur-cosecha__head"><h3>Cosecha ${esc(program.zafra || '')}</h3>${tags}</div><div class="casur-cosecha__grid">${cell(`TCH ${WORD[ref]}`, e ? t(e.tch) : '—', e ? off ? NOT : 'Estimado de la zafra' : missing(l, ref), 'tch')}${cell('Toneladas', e ? t(e.tons) : '—', e ? together : '', 'tons')}${cell(ref === 'diciembre' && e ? 'Área reestimada' : 'Área', `${t(e?.area ?? (ref === 'diciembre' ? l.dic?.area : null) ?? l.maestroArea ?? l.dic?.area)} ha`, '', 'area')}${age ? cell('Edad actual', esc(age), '', 'age') : ''}${harvestCell(l, crono)}</div>
  ${alertText(l) ? `<p>${alertText(l)}</p>` : ''}<div class="casur-cosecha__acts"><details><summary>Detalle</summary><div class="casur-cosecha__refs" role="table" aria-label="Estimados y programación del lote"><div role="row" class="h"><b role="columnheader">Fuente</b><span role="columnheader">Área (ha)</span><span role="columnheader">TCH</span><span role="columnheader">Ton</span></div>${row('Oficial', FIG.octubre(l), joint(l, 'octubre') || (base.aforo?.date ? date(base.aforo.date) : ''))}${up ? row('Optimista', up, 'No oficial') : ''}${dic}${row('Programado', plan, plan ? ['Plan de cosecha', facts].filter(Boolean).join(' · ') : '', 'p')}</div><dl>${hasPlan() && planDays(l).length > 1 ? `<div><dt>Fechas programadas</dt><dd>${l.tramos.filter(x => x.week?.day).map(x => `${date(x.week.day)}<small>${t(x.area)} ha${x.tons ? ` · ${t(x.tons)} Ton` : ''}</small>`).join('')}</dd></div>` : ''}${l.montelimar ? `<div><dt>Montelimar</dt><dd>${t(l.montelimar.area)} ha · ${t(l.montelimar.tons)} Ton<small>${date(l.montelimar.day)}</small></dd></div>` : ''}</dl>${more}${origin()}</details><button type="button" data-cosecha="${esc(l.id)}">Ver en Cosecha <span aria-hidden="true">›</span></button></div>`;
}
const weekShortText = w => w?.week && !w.byDate ? `Sem. ${w.week}` : weekText(w).replace('Sin semana programada', 'Sin programar');
function farmHtml(every) {
  const ref = chosen(), f = FIG[ref], lots = every.filter(l => scopeOf(l) !== 'montelimar'), away = every.filter(l => !lots.includes(l)), days = every.filter(l => !l.week?.week && l.week?.day).map(l => l.week.day).sort(), span = days.length ? date(days[0]) + (days.at(-1) !== days[0] ? ` al ${date(days.at(-1))}` : '') : '';
  const s = add(lots, f), weeks = lots.map(l => l.week).filter(w => w?.week).sort((a, b) => a.week - b.week), list = every.slice().sort((a, b) => String(a.lot).localeCompare(String(b.lot), 'es', {numeric: true})), off = ref !== 'octubre', loose = hasPlan() ? lots.filter(l => outOfPlan(l, program)) : [];
  return `<div class="casur-cosecha__head"><h3>Cosecha ${esc(program.zafra || '')}</h3><em class="casur-cosecha__tag"${off ? '' : ' data-ok'}>${lots.length ? `${s.lots} ${s.lots === 1 ? 'lote' : 'lotes'} con ${ref === 'diciembre' ? 'reestimado' : 'estimado'}` : 'Montelimar'}</em></div><div class="casur-cosecha__grid">${cell(`TCH ${WORD[ref]}`, s.lots ? t(s.tch) : '—', s.lots ? off ? NOT : 'Estimado de la zafra' : 'Sin dato', 'tch')}${cell('Toneladas', s.lots ? t(s.tons) : '—', '', 'tons')}${cell(ref === 'diciembre' ? 'Área reestimada' : 'Área con estimado', s.lots ? `${t(s.area)} ha` : '—', '', 'area')}${cell('Cosecha prevista', !weeks.length ? span || 'Sin programar' : weeks[0].week === weeks.at(-1).week ? weekName(weeks[0]) : weeks[0].byDate ? `${date(weeks[0].from).slice(0, 6)} a ${date(weeks.at(-1).to).slice(0, 6)}` : `Semanas ${weeks[0].week} a ${weeks.at(-1).week}`, weeks.length && span ? `${away.length ? 'Montelimar' : 'Otros'}: ${span}` : loose.length && loose.length < lots.length ? `${loose.length} sin programar` : '', 'week')}</div>
  ${away.length ? `<p><b>Montelimar, aparte:</b> ${away.length} ${away.length === 1 ? 'lote' : 'lotes'} · ${t(away.reduce((n, l) => n + (l.montelimar?.area || 0), 0))} ha · ${t(away.reduce((n, l) => n + (l.montelimar?.tons || 0), 0))} Ton</p>` : ''}
  <details open><summary>Lotes</summary><ul>${list.map(l => { const e = f(l), flag = [l.aptitude === 'pendiente' ? 'por confirmar' : l.aptitude === 'excluida' ? 'no se cosecha' : '', l.splitFrom ? 'lote nuevo' : '', l.montelimar && !l.plan ? 'Montelimar' : ''].filter(Boolean); return `<li><button type="button" data-lote="${esc(l.id)}"><span class="l"><b>Lote ${esc(l.lot || l.code)}</b> · ${t(e?.area ?? (ref === 'diciembre' ? l.dic?.area : null) ?? l.maestroArea ?? l.dic?.area)} ha</span><strong>${e ? `${t(e.tch)} TCH` : esc(missing(l, ref))}</strong><small>${esc([weekShortText(l.week), ...flag].join(' · '))}</small>${e ? `<small class="r">${t(e.tons)} Ton</small>` : ''}</button></li>`; }).join('')}</ul></details>${origin()}${foot('')}`;
}
/* Cifras para los informes. Cada una sale del mismo registro: nunca el TCH de un mes con el área de otro. */
const known = l => l.plan || l.montelimar || l.inDecember || (hasPlan() && l.app), lotOf = code => base?.lots.get(base.byCode.get(String(code).toUpperCase())) || null, valid = l => ['valido', 'cero'].includes(l.dicState);
const plain = l => ruled(l).replace(/&amp;/g, '&'), add = (list, f) => { const ok = list.map(f).filter(Boolean), area = ok.reduce((n, e) => n + (e.area || 0), 0), tons = ok.reduce((n, e) => n + (e.tons || 0), 0); return {lots: ok.length, area, tons, tch: ok.length === 1 ? ok[0].tch : area > 0 ? tons / area : null}; };
// La estimación oficial es la de Cronológico (molienda con estimado utilizable: área por TCH). Las columnas de octubre del Excel no la reemplazan.
const {octubre: published1, optimista: optimisticOf, diciembre: dicOf} = FIG;
const december = l => { if (!l?.inDecember) return null; const e = dicOf(l), split = l.splitTo.map(i => base.lots.get(i)).filter(x => x?.inDecember).map(x => ({lot: x.lot, ...(dicOf(x) || {area: x.dic?.area ?? null, tch: null, tons: null, status: plain(x)})})), more = {split, before: split.length ? l.splitArea ?? null : null};
  if (!e) return {area: l.dic?.area ?? null, tch: null, tons: null, status: plain(l), ...more};
  return {area: e.area, tch: e.tch, tons: e.area === null && !e.tons ? null : e.tons, ...(l.aptitudeConflict ? {conflict: plain(l)} : {}), ...more}; };
/** Lotes de un informe, con los que diciembre trae y el catálogo del Maestro todavía no: los separados de otro y, en una finca completa, los nuevos.
    «zone»: vacía es Todo CASUR, «CASUR» son las zonas 1, 2 y 3, o una zona sola. La caña de intercambio no es de ninguna. */
const zoneKey = z => String(z || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*\d+\s*-\s*/, '').trim(), farmCode = l => String(l.farm || l.farmKey || '');
// Un lote nuevo sin zona en el archivo toma la de su finca; si tampoco se conoce, entra solo en el informe de Todo CASUR.
const zoneOf = l => scopeOf(l) === 'intercambio' ? 'intercambio' : zoneKey(l.zone || [...base.lots.values()].find(x => x.inMaestro && farmCode(x) === farmCode(l))?.zone);
const inZone = (l, zone) => { const z = zoneOf(l); return z !== 'intercambio' && (!zone || (zone === 'CASUR' ? inAmbito({zone: z}, 'casur') : z === zoneKey(zone))); };
const fresh = zone => [...(base?.lots.values() || [])].filter(l => !l.inMaestro && !l.splitFrom && l.inDecember && inZone(l, zone));
const scopeLots = (codes, farms, zone) => { const own = codes.map(lotOf).filter(Boolean), ids = new Set(own.map(l => l.id)); return own.concat([...(base?.lots.values() || [])].filter(l => !ids.has(l.id) && l.splitFrom && ids.has(l.splitFrom)), fresh(zone).filter(l => !ids.has(l.id) && (farms === null || farms.map(String).includes(farmCode(l))))); };
/** Diciembre evaluó solo a los productores (zona 5): en un ámbito con otras zonas no es una referencia. */
const growers = list => list.length > 0 && list.every(l => zoneOf(l) === 'productores');
window.CASUR_DECEMBER = Object.freeze({
  /** ¿Se puede mostrar diciembre para este ámbito? Todo de productores, y con un lote evaluado o uno nuevo con producción. Sin lista: ¿hay alguno en total? */
  covers: (codes, {farms = [], zone = ''} = {}) => { if (!base) return false; if (!codes) return [...base.lots.values()].some(l => l.inDecember); const list = scopeLots(codes, farms, zone), own = new Set(codes.map(c => lotOf(c)?.id)); return growers(list) && list.some(l => own.has(l.id) ? l.inDecember : dicOf(l)); },
  /** Fincas con lotes que diciembre trae y el catálogo no, en una zona (vacía: todas). */
  newFarms: zone => [...new Map(fresh(zone).filter(dicOf).map(l => [farmCode(l), l.name || farmCode(l)]))].map(([code, name]) => ({code, name})),
  lot: code => december(lotOf(code)),
  /** Programación de un lote (fecha, semana, frente, corte, condición, edad y toneladas programadas) y si hay un plan que la respalde. */
  plan: code => { const l = lotOf(code); return l?.plan && hasPlan() ? {...l.plan, front: l.front, cutType: l.plan.cutType || l.cutType} : null; },
  hasPlan: (codes = null) => hasPlan() && (codes ? codes.some(c => !!lotOf(c)?.plan) : true),
  dates: () => ({october: base?.aforo?.date || null, plan: hasPlan() ? base.parts.plan.source.planDate || null : null, december: base?.parts.maestro?.source.decemberDate || null}),
  /** Caña de intercambio: solo está programada. Va siempre aparte: no tiene zona ni estimado oficial y no suma en ningún total. */
  exchange: () => { const e = hasPlan() ? sumReference([...base.lots.values()].filter(l => scopeOf(l) === 'intercambio'), 'plan') : null; return e?.lots ? e : null; },
  /** Lotes con estimado oficial que el plan de cosecha no programa, en un ámbito (null: todos). Suman en el oficial. */
  unplanned: (codes = null) => { const e = add((codes ? codes.map(lotOf).filter(Boolean) : [...(base?.lots.values() || [])]).filter(l => outOfPlan(l, base)), published1); return e.lots ? e : null; },
  /**
   * Referencias productivas de la zafra, una por renglón y con su cantidad de lotes: la oficial (octubre) primero. `farms`: fincas que el
   * informe muestra completas (null: todas); `zone`: limita los lotes nuevos a una zona. El plan no es una de ellas: programa la cosecha.
   * Diciembre va solo si todo el ámbito es de productores, y nunca se completa con otra fuente. Para compararlo con octubre se arma un solo
   * conjunto: los lotes que tienen los dos datos, con un lote dividido y los que se separaron de él como una unidad. «mismos» y
   * «comparable» son ese conjunto visto por cada estimación; `compare` los devuelve siempre.
   */
  references(codes, {farms = [], zone = ''} = {}) {
    if (!base) return [];
    const list = scopeLots(codes, farms, zone), ids = new Set(list.map(l => l.id)), units = new Map(); for (const l of list) { const k = l.splitFrom && ids.has(l.splitFrom) ? l.splitFrom : l.id; if (!units.has(k)) units.set(k, []); units.get(k).push(l); }
    const dic = growers(list) ? dicOf : () => null, both = [...units.values()].filter(u => u.some(dic) && u.some(published1)).flat(), alone = [...units.values()].filter(u => u.some(dic) && !u.some(published1)).flat().filter(dic);
    const oct = add(list, published1), up = add(list, optimisticOf), D = add(list, dic), same = add(both, published1), dSame = add(both, dic), rows = [];
    if (oct.lots) rows.push({key: 'octubre', ...oct}); if (up.lots) rows.push({key: 'optimista', ...up});
    if (D.lots) { rows.push({key: 'diciembre', ...D}); if (alone.length && same.lots) rows.push({key: 'comparable', ...dSame}); if (same.lots && (same.lots !== oct.lots || alone.length)) rows.push({key: 'mismos', ...same}); }
    const away = add(list.filter(l => l.montelimar), dic), loose = list.filter(l => hasPlan() && l.plan && !published1(l));
    return Object.assign(rows, {compare: same.lots ? {published: same, december: dSame} : null, alone: alone.length, withheld: growers(list) ? list.filter(l => l.withheld).length : 0, conflicts: list.filter(l => dic(l) && l.aptitudeConflict && l.aptitude !== 'incluida').length, montelimar: away.lots ? away : null, fresh: growers(list) ? list.filter(l => !l.inMaestro && l.inDecember).map(l => l.lot || l.code) : [], planOnly: loose.map(l => l.code || l.lot)});
  },
});
function paint() {
  if (painting || !host) return; painting = true; window.CASUR_ESTIMATE_PERIOD?.paint();
  try {
    const old = host.querySelector('.casur-cosecha'), kpis = host.querySelector('#cronoPrintPanel .kpis'), scope = host.dataset.geoScope, farm = String(document.getElementById('cronoProducerSelect')?.value || '');
    const lot = program && scope === 'lot' ? program.lots.get(program.byCode.get(String(host.dataset.geoLotId).toUpperCase())) : null, lots = program && scope === 'farm' ? [...program.lots.values()].filter(l => (l.farm || l.farmKey) === farm && (known(l) || l.current)) : [];
    // La edad y la fecha publicada se leen de las tarjetas del Maestro: no se calculan otra vez.
    const shown = re => { const k = kpis && [...kpis.querySelectorAll('.kpi')].find(n => re.test(n.querySelector('.label')?.textContent || '')); return k ? (k.querySelector('strong')?.textContent || '').trim() : ''; }, age = lot ? shown(/Edad actual/i) : '', crono = lot ? shown(/Fecha.*cosecha/i) : '';
    const html = !kpis ? '' : lot && known(lot) ? lotHtml(lot, {age, crono: /\d/.test(crono) ? crono : ''}) : lots.some(known) ? farmHtml(lots) : '', ref = chosen(), key = `${stamp}|${scope}|${lot?.id || farm}|${age}|${ref}`;
    if (!html) { old?.remove(); return; }
    if (old?.dataset.key === key && old.nextElementSibling === kpis) return;
    const open = old && old.dataset.scope === scope && [...old.querySelectorAll('details')].map(d => d.open);
    old?.remove(); const box = document.createElement('section'); box.className = 'casur-cosecha no-print export-excluded'; box.dataset.exportExclude = 'true'; box.dataset.masterRuntimeOnly = 'true'; box.dataset.key = key; box.dataset.scope = scope; box.dataset.reference = ref;
    if (lot) { box.toggleAttribute('data-estimate', true); box.toggleAttribute('data-week', !!lot.week || hasPlan()); box.toggleAttribute('data-age', !!age); }
    box.innerHTML = html; if (open) box.querySelectorAll('details').forEach((d, i) => { if (i in open) d.open = open[i]; }); kpis.before(box);
  } finally { painting = false; }
}
host?.addEventListener('click', e => {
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
  document.addEventListener('casur-estimate-view', paint);   // otra referencia: la ficha la sigue
  try { new BroadcastChannel(CHANNEL).onmessage = load; } catch { /* sin aviso entre ventanas */ }
  if (window.CASUR_PRODUCTION_READY || window.CRONO_DATA?.meta) void load(); else window.addEventListener('load', load, {once: true});
}
