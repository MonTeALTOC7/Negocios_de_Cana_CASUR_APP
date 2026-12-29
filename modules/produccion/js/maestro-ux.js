/* Denominación visible «Lote» (Maestro de Lotes). El documento y los motores originales siguen diciendo «Suerte» y no se modifican:
   esta capa cambia solo el texto que se muestra (nodos de texto y rótulos accesibles). No toca identificadores, valores de campos,
   claves, datos ni nada que se guarde o se lea de un archivo. Los informes usan la misma función al leer el panel. */
window.CASUR_LOT_WORDS = (() => {
  const L = 'A-Za-zÁÉÍÓÚÑáéíóúñ', B = `(?<![${L}0-9_])`, E = `(?![${L}0-9_])`;
  const before = {'de la': 'del', 'a la': 'al', 'todas las': 'todos los', 'una o varias': 'uno o varios', la: 'el', las: 'los', una: 'un', esta: 'este', estas: 'estos', esa: 'ese', otra: 'otro', otras: 'otros',
    nueva: 'nuevo', nuevas: 'nuevos', misma: 'mismo', mismas: 'mismos', varias: 'varios', algunas: 'algunos', ninguna: 'ningún', todas: 'todos', muchas: 'muchos'};
  const cased = (from, to) => from[0] !== from[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to, male = a => a.replace(/a(s?)$/, 'o$1');
  const PRE = new RegExp(`${B}(${Object.keys(before).join('|')}) (?=suertes?${E})`, 'gi');
  // Uno o más adjetivos seguidos («suerte histórica válida», «suertes activas evaluadas»): se masculinizan todos, no solo el primero.
  const ADJ = 'seleccionadas?|activas?|históricas?|específicas?|cronológicas?|marcadas?|encontradas?|evaluadas?|clasificadas?|modificadas?|analíticas?|identificadas?|válidas?|nuevas|eliminadas?|inválidas?|críticas?|cosechadas?|incluidas?|agregadas?';
  const POST = new RegExp(`${B}(suertes?)((?: (?:${ADJ})${E})+)( como no aptas?| destacadas)?`, 'gi');
  const WORD = new RegExp(`${B}(suerte)(s?)${E}`, 'gi');
  return text => { if (typeof text !== 'string' || !/suerte/i.test(text)) return text;
    return text.replace(/(?<![A-Za-z_.])CodSuerte(?![A-Za-z_(])/g, 'CodLote')
      .replace(new RegExp(`${B}(suerte) (fue agregada|no encontrada)${E}`, 'gi'), (m, w, tail) => w + ' ' + male(tail)).replace(/(cualquier suerte sin perder l)as( demás)/i, '$1os$2')
      .replace(PRE, (m, a) => cased(a, before[a.toLowerCase()]) + ' ')
      .replace(POST, (m, w, adjs, tail = '') => w + adjs.replace(/a(s?)(?= |$)/gi, (x, p) => (x[0] === 'A' ? 'O' : 'o') + p) + tail.replace(/a(s?)$/i, (x, p) => (x[0] === 'A' ? 'O' : 'o') + p))
      .replace(WORD, (m, w, s) => (w === 'SUERTE' ? 'LOTE' : w[0] === 'S' ? 'Lote' : 'lote') + (s && w === 'SUERTE' ? 'S' : s));
  };
})();
/* Textos de pantalla que el documento y los motores originales escriben con jerga de sistemas (fuentes, columnas, coordenadas, notas de
   desarrollo) y que no se pueden cambiar en su archivo. Va aparte de CASUR_LOT_WORDS porque los informes no usan esta lista. Se compara el
   nodo entero, ya con «lote»: una frase parecida no se toca. Null: el renglón no le dice nada a quien consulta y se oculta con su recuadro.
   Lo que falta, lo parcial y lo que está por revisar nunca se oculta: solo se dice más claro. */
window.CASUR_SCREEN_WORDS = (() => {
  const EXACT = new Map(Object.entries({
    'Lectura ejecutiva automática': 'Resumen de la última zafra', 'Fuente Rto: KATM': null, 'Ficha por CodLote activa': null,
    'Casos que pueden usarse como benchmark interno.': 'Fincas de referencia.', 'Productores/haciendas con semáforo rojo.': 'Fincas con prioridad alta.',
    'Última zafra, comparación histórica y principales brechas. Base principal: CASUR sin maquila.': 'Última zafra contra el histórico. Sin maquila.', 'Serie histórica ponderada, excluyendo maquila.': 'Sin maquila.',
    'Lectura rápida para comité: dónde intervenir, dónde recuperar toneladas y cuáles son los benchmarks positivos.': 'Dónde intervenir y dónde recuperar toneladas.', 'Última zafra. Barras ordenadas por desempeño, excluyendo maquila.': 'Última zafra, sin maquila.',
    'Lectura cruzada de productividad agrícola y rendimiento/calidad. El tamaño del punto representa área y el color representa prioridad.': 'Cada punto es una finca; el tamaño es el área y el color, la prioridad.',
    'Lectura por riego, grupo de tenencia y etapa de corte. Para profundizar, buscá un productor/hacienda o CodLote.': 'Por riego, tenencia y etapa de corte. Buscá una finca para ver su detalle.',
    'Vista ejecutiva antes de seleccionar una zona: consolida área, TCH ponderado y KATM por zona de producción y zafra. Sirve para detectar dónde cae o mejora la productividad.': null,
    'Resumen Histórico de Zafras CASUR': 'Zafras por zona', 'Histórico de Producción SIAGRI.': null, 'Deslizá horizontalmente para ver más zafras →': 'Deslizá para ver más zafras →', 'ponderado por área': null, 'ponderado por toneladas': null,
    'Lectura sugerida:': null, 'Km pond. vigente': 'Distancia (km)', 'Km actual': 'Distancia (km)', 'Km vigente': 'Distancia (km)', 'Referencia actual ponderada por área vigente; no corresponde a la zafra': 'Distancia actual, no la de esa zafra',
    'Área vigente · Cronológico SIAGRI': 'Distancia actual', 'Referencia vigente SIAGRI': 'Distancia actual', 'Fuente: Cronológico SIAGRI vigente': 'Distancia actual',
    'Geometrías oficiales CASUR · EPSG:4326 · vista por finca, encuadres independientes.': null, 'Cobertura por finca · detalle técnico': 'Lotes en el mapa',
    'Referencia geográfica CASUR': 'Mapa', 'Referencia agrícola CASUR': 'Negocios de Caña · CASUR', 'Cobertura espacial completa': 'Todos los lotes tienen polígono', 'Cargando geometría publicada…': 'Cargando el mapa…', 'Cronológico vigente': 'Datos actuales', 'CodLote': 'Código', 'Según fecha vigente': 'Al día de hoy', 'Est. 26/27': 'TCH oficial 26/27',
    'El polígono pertenece a la referencia histórica, pero este lote no figura en el Cronológico vigente.': 'Este lote ya no está en el Maestro: se muestra su límite anterior.', 'Este lote no figura en el Cronológico vigente y no tiene polígono en la referencia geográfica actual.': 'Este lote ya no está en el Maestro ni tiene polígono en el mapa.',
    'Generación local aprobada': 'Este equipo usa datos cargados acá, no los publicados', 'Usar datos oficiales': 'Usar los publicados', 'Usar generación local guardada': 'Seguir con los de este equipo',
  }));
  const RULES = [[/^Est\. (\d\d\/\d\d)$/, 'TCH oficial $1'], [/^Sin mapa base: polígonos.*$/, 'Sin imagen de fondo: se ven los límites de los lotes.'], [/^Cobertura cartográfica completa del inventario cargado\.$/, 'Todos los lotes tienen polígono.'], [/^(\d+) lotes del inventario cargado sin geometría\.$/, '$1 lotes sin polígono.'], [/ · Contexto cartográfico; no incluido en los indicadores\.?/, ' · Lote no seleccionado'], [/ · Contexto cartográfico$/, ' · Lote no seleccionado'],
    [/ · Históricas? fuera del inventario cargado \(conservad[ao]s en el análisis\): /, ' · De zafras anteriores, ya no están en el Maestro: '], [/^Cronológico SIAGRI · referencia cargada.*$/, null], [/ · Código hacienda: (\S+) · CodLote: \S+$/, ' · Finca $1'], [/ · Fuente: Cronológico SIAGRI vigente$/, ' · Distancia actual'], [/ · CodLote:? (?=\S)/, ' · código '],
    [/^Análisis cronológico y referencia geográfica · (\d+) de (\d+) lotes actuales con polígono$/, '$1 de $2 lotes con polígono'], [/^Resumen consolidado de los lotes marcados, conservando la búsqueda, los filtros y las sugerencias del Cronológico\. Cosecha propuesta: .*$/, 'Resumen de los lotes elegidos.'],
    [/^Generación local conservada\..*$/, 'Hay datos publicados más nuevos que los de este equipo.'], [/ · Decisión operativa CASUR$/, '']];
  const HINT = /SIAGRI|EPSG|benchmark|semáforo|geometr|cartogr|geográfica|agrícola CASUR|espacial|excluyendo|sin maquila|ejecutiva|Fuente Rto|CodLote|Km |ponderad|vigente|inventario cargado|Est\. \d|horizontalmente|Lectura|Históricos? de|Histórico de Zafras|cartográfico|detalle técnico|Generación local|datos oficiales|generación local|Resumen consolidado|Decisión operativa|Sin mapa base/;
  return text => { if (typeof text !== 'string' || !HINT.test(text)) return text; const t = text.trim(); if (EXACT.has(t)) return EXACT.get(t); for (const [re, to] of RULES) if (re.test(t)) return to === null ? null : t.replace(re, to); return text; };
})();
(() => {
  const words = window.CASUR_LOT_WORDS, screen = window.CASUR_SCREEN_WORDS, ATTRS = ['placeholder', 'aria-label', 'title', 'alt'], skip = n => !n || /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName) || n.isContentEditable;
  const attr = (n, a) => { const v = n.getAttribute(a); if (v) { const t = screen(words(v)) ?? words(v); if (t !== v) n.setAttribute(a, t); } };
  const textOf = n => { const v = n.nodeValue; if (v && v.length < 4000 && !skip(n.parentElement)) { const w = words(v), t = screen(w); if (t === null) hide(n.parentElement); else if (t !== v) n.nodeValue = t; } };
  // El renglón se oculta entero; los datos del documento siguen ahí. Una nota partida en «Fuente:» y su texto es un solo renglón.
  const hide = p => { const box = p?.closest('.zone-hist-card:has(> .zone-hist-note)') || (p?.tagName === 'B' ? p.parentElement : p); if (box && !box.hidden) box.hidden = true; };
  // Las sugerencias de un buscador (datalist) son texto a la vista aunque vivan en el atributo value de cada opción. Solo se cambia el
  // rótulo: el código del lote, que va antes del primer « · », queda igual y es lo único que el motor lee al elegir.
  const fix = n => { if (n.nodeType === 3) return textOf(n); if (n.nodeType !== 1 || skip(n)) return;
    if (n.tagName === 'OPTION' && n.parentElement?.tagName === 'DATALIST') attr(n, 'value'); n.querySelectorAll('datalist > option[value]').forEach(x => attr(x, 'value'));
    ATTRS.forEach(a => { if (n.hasAttribute(a)) attr(n, a); }); n.querySelectorAll('[placeholder],[aria-label],[title],[alt]').forEach(x => ATTRS.forEach(a => { if (x.hasAttribute(a)) attr(x, a); }));
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) textOf(t); };
  // Los buscadores muestran el rótulo de lo elegido («… · Suerte 01»): es texto a la vista, puesto por el motor en el valor del campo.
  const finder = id => { const n = document.getElementById(id), d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); if (!n || !d?.set) return;
    Object.defineProperty(n, 'value', {configurable: true, enumerable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, words(v)); }}); if (/suerte/i.test(n.value)) n.value = n.value; };
  const start = () => { fix(document.body); ['cronoQ', 'q', 'casurHistorySearch'].forEach(finder); if (/suerte/i.test(document.title)) document.title = 'Maestro de Lotes · CASUR';
    new MutationObserver(list => { for (const m of list) { if (m.type === 'characterData') textOf(m.target); else if (m.type === 'attributes') attr(m.target, m.attributeName); else m.addedNodes.forEach(fix); } })
      .observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS}); };
  // Los avisos del navegador (alert) también son texto visible.
  const say = window.alert; window.alert = m => say.call(window, words(m));
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, {once: true});
})();
/* Ámbitos de gestión: los mismos de Cosecha (core/harvest/program.js, AMBITOS; una prueba comprueba que coinciden). La clave vacía es
   Todo CASUR, «CASUR» son las zonas 1, 2 y 3, y cualquier otra es una zona suelta. La caña de intercambio no está en ninguno. */
/* Zafra anterior ejecutada (Histórico, sin maquila) de unos lotes del catálogo: toneladas ÷ área de los que tienen dato. Es una sola cuenta para la
   ficha de finca, Estimados, la selección múltiple y sus informes. El TCH del Maestro trae 0 donde no hay dato y no se promedia: un faltante no es cero. */
window.CASUR_PREVIOUS = (() => {
  let cache=null;
  function index(){const lots=window.APP_DATA?.lotCompact||[];if(cache?.src!==lots){const latest=Math.max(0,...lots.flatMap(l=>(l[11]||[]).map(x=>x[0])));cache={src:lots,latest,map:new Map(lots.map(l=>[String(l[0]),l]))};}return cache;}
  function figures(rows){const {map,latest}=index(),seen=new Set();let area=0,ton=0,lots=0;
    (rows||[]).forEach(r=>{const k=String(r.codLote);if(seen.has(k))return;seen.add(k);const l=map.get(k);if(!l||/MAQUILA/i.test(l[2]||''))return;const x=(l[11]||[]).find(q=>q[0]===latest);if(x&&x[1]>0){area+=x[1];ton+=x[2];lots++;}});
    return {area,ton,lots,tch:area?ton/area:null,season:latest};}
  // De una finca o una selección se miden los lotes activos, los mismos de Estimados. Si ninguno está activo, los que se están viendo.
  const scope=rows=>{const active=(rows||[]).filter(r=>window.CASUR_OPERATIONAL_IMPORT.participation(r).activeArea>0);return active.length?active:rows||[];};
  // El TCH de un lote: el del Maestro; si ahí viene en 0, el del Histórico; si tampoco lo tiene, no hay dato.
  const lot=r=>Number(r?.tch)>0?Number(r.tch):figures([r]).tch;
  return Object.freeze({index,figures,of:rows=>figures(scope(rows)),lot,status:v=>v==null?'Sin dato':v<45?'Crítico':v<70?'Medio':'Alto',tone:v=>v==null?'warn':v<45?'bad':v<70?'warn':'good'});
})();
window.CASUR_AMBITO = (() => {
  const zoneOf = z => String(z || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*\d+\s*-\s*/, '').replace(/^zona\s+/, '').trim();
  const GROUPS = {productores: {name: 'Productores', hint: 'Zona 5', zones: ['productores']}, casur: {name: 'CASUR', hint: 'Zonas 1, 2 y 3', zones: ['sur', 'centro', 'norte']}, todo: {name: 'Todo CASUR', hint: 'Zonas 1, 2, 3 y 5', zones: ['sur', 'centro', 'norte', 'productores']}};
  const of = z => GROUPS.productores.zones.includes(zoneOf(z)) ? 'productores' : GROUPS.casur.zones.includes(zoneOf(z)) ? 'casur' : null;
  return Object.freeze({GROUPS, of, zoneOf,
    has: (zona, key) => !key || (key === 'CASUR' ? of(zona) === 'casur' : zona === key),
    name: key => !key ? GROUPS.todo.name : key === 'CASUR' ? GROUPS.casur.name : key,
    title: key => !key ? GROUPS.todo.name : key === 'CASUR' ? 'CASUR · zonas 1, 2 y 3' : 'Zona ' + key});
})();
/* Fase 1: presentation adapter. Engines, report DOM and selections remain owned
   by the existing module. No dataset or storage writes belong here. */
(function () {
  'use strict';
  const views = [
    ['resumen', 'Resumen', 'homeSection'],
    ['cronologico', 'Cronológico', 'cronoSection'],
    ['historico', 'Histórico', 'fichaSection'],
    ['zonas', 'Zonas', 'zoneMainSection'],
    ['analisis', 'Análisis', 'executiveAnalysisSection'],
    // Cosecha es una vista más del Maestro: su panel vive en cosecha-panel.js y no toca los motores ni los informes.
    ['cosecha', 'Cosecha', 'cosechaSection'],
  ];
  const byId = id => document.getElementById(id);
  let active = 'resumen', cronoVisited = false, lastSummaryZone = null;
  const positions = new Map();
  const fmt = (value, digits = 2) => value == null || !Number.isFinite(Number(value))
    ? 'N/D' : Number(value).toLocaleString('es-NI', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const text = (id, value) => { const el = byId(id); if (el) el.textContent = value; };
  const icon = name => '<svg class="maestro-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({rail:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m7-12-4 4 4 4"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',water:'<path d="M12 3C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/><path d="M8 15c0 2 1 3 3 3"/>',pdf:'<path d="M14 2H5v20h14V7l-5-5Zm0 0v6h5M8 13h8M8 17h6"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="2"/><path d="m3 18 6-6 4 4 3-3 5 5"/>',leaf:'<path d="M5 19C2 8 9 3 21 3c0 12-5 19-16 16Zm0 0L17 7M8 14v-5m4 5h5"/>',truck:'<path d="M3 5h12v12H3zM15 10h4l3 4v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',chart:'<path d="M4 20V12h4v8m3 0V8h4v12m3 0V3h3v17M3 8l6-5 5 2 7-4"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',home:'<path d="m3 11 9-8 9 8M5 9v12h5v-7h4v7h5V9"/>',map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/>',table:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 9v12M3 15h18"/>'}[name]||'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>')+'</svg>';
  const allowed = view => {
    const cfg = window.CASUR_EXPORT_MODULES;
    const key = {cronologico:'crono', historico:'historico', zonas:'zones', analisis:'executive'}[view];
    if (view === 'cosecha') return !cfg;   // el HTML exportado no lleva Cosecha
    return !cfg || !key || !!cfg[key];
  };

  function refreshSummary() {
    const data = window.CRONO_DATA, engine = window.CASUR_CRONO_PARTICIPATION;
    if (!data?.producers || !engine) return;
    const rows = data.producers.flatMap(p => p.details || []), period = window.CASUR_ESTIMATE_PERIOD;
    const ref = viewRef('resumen'), summary = refSummary(rows, ref, EVERY), season = summary.estimateSeason || 'N/D';
    text('maestroActiveArea', fmt(data.global?.area) + ' ha');
    text('maestroActiveLots', fmt(summary.activeLots, 0) + ' lotes activos');
    text('maestroEstimateTons', fmt(summary.estimateTons) + ' t');
    text('maestroEstimateScope', 'Todo CASUR · ' + fmt(summary.estimateLots, 0) + ' lotes · ' + fmt(summary.estimateArea) + ' ha');
    text('maestroEstimateTch', fmt(summary.estimateTch));
    text('maestroEstimateSource', period?.caption?.(ref) || '');
    text('maestroPreviousTch',fmt(data.global?.tch));
    text('maestroMillingArea',fmt(summary.millingArea)+' ha');
    text('maestroSeedArea',fmt(summary.seedArea)+' ha');
    text('maestroPending',summary.pendingMillingArea>0 ? fmt(summary.pendingMillingArea)+' ha de molienda '+REF_NONE[ref] : '');
    text('maestroTonsLabel','Toneladas estimadas Z'+season);
    text('maestroTchLabel','TCH estimado Z'+season);
    const composition=byId('maestroComposition');if(composition)composition.style.setProperty('--milling-share',((summary.millingArea/(summary.millingArea+summary.seedArea)||0)*100)+'%');
    text('maestroCoverage', fmt(summary.coberturaEstimadoAreaPct) + ' % del área de molienda con estimado');
    text('maestroCatalog', fmt(summary.catalogLots ?? rows.length, 0));
    text('maestroMilling', fmt(summary.millingLots, 0));
    text('maestroSeed', fmt(summary.seedLots, 0));
    text('maestroSummarySeason', 'Zafra ' + (data.meta?.estimateSeason || summary.estimateSeason || 'vigente'));
    const host = byId('maestroSummary');
    const help = {octubre: 'Toneladas estimadas en octubre para los lotes de molienda.', optimista: 'Escenario optimista de octubre. No oficial.', diciembre: 'Solo lotes de productores reestimados. No oficial.'}[ref];
    const tip = document.querySelector('#maestro-help-0 p'); if (tip) tip.textContent = help;
    if (host) { host.dataset.generation = data.meta?.dataVersion || ''; host.dataset.reference = ref; host.setAttribute('aria-busy', 'false'); }
    refreshAmbitos(rows, ref);
    refreshDashboard(rows,engine);
  }
  /** Productores, CASUR (con sus zonas) y Todo CASUR, en la referencia a la vista. El TCH de cada renglón es toneladas ÷ área, nunca un promedio. */
  function refreshAmbitos(rows, ref) {
    const host = byId('maestroAmbitos'); if (!host) return;
    const A = window.CASUR_AMBITO, zones = [...new Set(rows.map(r => r.zona).filter(z => A.of(z)))].sort((a, b) => Number(zoneNumber(a)) - Number(zoneNumber(b)));
    const lines = [['productores', '5-Productores', A.GROUPS.productores.name, A.GROUPS.productores.hint, r => A.of(r.zona) === 'productores'], ['casur', 'CASUR', A.GROUPS.casur.name, A.GROUPS.casur.hint, r => A.of(r.zona) === 'casur'],
      ...zones.filter(z => A.of(z) === 'casur').map(z => ['zona', z, z, '', r => r.zona === z]), ['todo', '', A.GROUPS.todo.name, A.GROUPS.todo.hint, () => true]];
    const table = el('table', 'ux-ambitos-table'), head = el('tr'), thead = el('thead'), body = el('tbody');
    ['Ámbito', 'Lotes', 'Área (ha)', 'TCH', 'Toneladas'].forEach((x, i) => { const th = el('th', i === 1 || i === 2 ? 'ux-wide' : '', x); th.scope = 'col'; head.append(th); }); thead.append(head);
    lines.forEach(([kind, key, name, hint, own]) => {
      const s = refSummary(rows.filter(own), ref, {farms: null, zone: key}), tr = el('tr', 'ux-ambito-' + kind), th = el('th'), open = button(name, () => { activate('zonas'); document.querySelector('#zoneMainSection .ux09-section-tabs button[data-target="cronoZoneSection"]')?.click(); const z = byId('cronoZoneSelect'); if (z) { z.value = key; window.selectCronoZone?.(key); } });
      th.scope = 'row'; tr.dataset.ambito = kind === 'zona' ? key : kind; open.className = 'ux-ambito-open'; open.setAttribute('aria-label', 'Abrir ' + name + ' en Zonas'); if (hint) open.append(el('small', '', hint));
      th.append(open, el('small', 'ux-sub', s.estimateLots ? fmt(s.estimateLots, 0) + ' lotes · ' + fmt(s.estimateArea) + ' ha' : REF_NONE[ref]));
      tr.append(th, el('td', 'ux-wide', fmt(s.estimateLots, 0)), el('td', 'ux-wide', s.estimateLots ? fmt(s.estimateArea) : dash), el('td', '', s.estimateTch == null ? dash : fmt(s.estimateTch)), el('td', 'ux-main', s.estimateLots ? fmt(s.estimateTons) : dash)); body.append(tr);
    });
    table.append(thead, body);
    const title = el('div', 'ux-ambitos-head'); title.append(el('h3', '', 'Estimado por ámbito'), el('p', '', window.CASUR_ESTIMATE_PERIOD?.caption?.(ref) || ''));
    host.replaceChildren(title, table, ...apartNotes());
  }
  /** Lo que el total no dice solo: la caña de intercambio, que está programada y no suma, y los lotes con estimado que el plan no programa. */
  function apartNotes(codes = null, withExchange = true) {
    const D = window.CASUR_DECEMBER, e = withExchange ? D?.exchange?.() : null, u = D?.unplanned?.(codes), lots = n => fmt(n, 0) + (n === 1 ? ' lote' : ' lotes'), out = [];
    const line = (cls, name, value) => { const p = el('p', 'ux-apart ' + cls); p.append(el('b', '', name), document.createTextNode(' ' + value)); return p; };
    if (e) out.push(line('ux-apart-exchange', 'Caña de intercambio, aparte:', lots(e.lots) + ' · ' + fmt(e.area) + ' ha · programadas ' + fmt(e.tons) + ' t; sin estimado oficial, no suma.'));
    if (u) out.push(line('ux-apart-unplanned', 'Sin programar:', lots(u.lots) + ' · ' + fmt(u.area) + ' ha · ' + fmt(u.tons) + ' t del oficial que el plan de cosecha no incluye.'));
    return out;
  }

  function refreshDashboard(rows){
    const host=byId('maestroDashboardContent');if(!host)return;
    const generation=window.CRONO_DATA.meta.dataVersion;
    if(host.dataset.contextGeneration===generation&&host.firstElementChild)return;
    host.dataset.contextGeneration=generation;
    const zones=engine().agronomicGroups(rows,'zona').slice().sort((a,b)=>b.area-a.area),total=zones.reduce((n,g)=>n+g.area,0),rawOfficial=window.CRONO_DATA.global?.area,official=rawOfficial==null?null:Number(rawOfficial),panel=presentation(el('section','ux09-zone-chart'));
    panel.append(el('h3','','Área activa por zona'),el('p','','Parte del área activa, con semilla'));
    if(Number.isFinite(official)&&Math.abs(total-official)>0.05)panel.append(el('p','context-hint','El área de las zonas no suma el total; los porcentajes usan el total.'));
    zones.forEach(z=>{const pct=Number.isFinite(official)&&official>0?z.area/official*100:null,b=button('',()=>{lastSummaryZone=z.key;explorerStates.set('general',{objective:'area',dimension:'zona',secondary:'zona',scope:[{field:'zona',key:z.key}],mode:'general'});activate('cronologico');window.renderCronoHome();});b.className='ux09-zone-row';b.dataset.zone=z.key;b.setAttribute('aria-label','Explorar zona '+z.key+', '+fmt(z.area)+' hectáreas, '+fmt(pct)+' por ciento del área activa');const heading=el('span','ux09-zone-heading');const values=el('span','ux09-zone-values');values.append(el('span','',fmt(z.area)+' ha'),el('b','',fmt(pct)+' %'));heading.append(el('strong','',z.key),values);const track=el('span','ux09-zone-track'),fill=el('span');fill.style.width=Math.max(0,Math.min(100,pct??0))+'%';track.append(fill);b.append(heading,track);panel.append(b);});
    if(!zones.length)panel.append(el('p','','No hay zonas con área activa disponible.'));host.replaceChildren(panel);
  }

  // View models come exclusively from the operational participation aggregator.
  // No cached dataset, arithmetic TCH mean or alternate selection store.
  const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!=null)n.textContent=value;return n;};
  const presentation=n=>{n.classList.add('no-print','export-excluded');n.dataset.exportExclude='true';return n;};
  const engine=()=>window.CASUR_CRONO_PARTICIPATION;
  // Scope filters use the original source categories (e.g. tipoRiego as in the aforo); same active-area rule as the groups.
  const groupRows=(rows,field,key)=>rows.filter(r=>agroGroups([r],field).length&&categoryOf(r,field)===key);
  // UX13: fixed agronomic sequence for crop stage; categories still come from cropStage().
  const stageSequence=['Plantilla','2.º corte','Cortes 3–4','Cortes 5–6','Cortes 7+'];
  const stageRank=key=>{const i=stageSequence.indexOf(key);if(i>=0)return i;if(/^(sin clasificar|sin dato|n\/d)$/i.test(key))return 1e6;const n=Number(String(key).match(/\d+/)?.[0]);return Number.isFinite(n)?stageSequence.length+n:1e5;};
  const stageOrder=(a,b)=>stageRank(a.key)-stageRank(b.key)||String(a.key).localeCompare(String(b.key),'es');
  // Rows per category in one pass, with the same key and active-area rule as agronomicGroups.
  const activeAreaOf=r=>r.sourcePresence?window.CASUR_OPERATIONAL_IMPORT.participation(r).activeArea:Number(r.area);
  const AMBITO_NAME={productores:'Productores',casur:'CASUR (zonas 1, 2 y 3)'};
  const categoryOf=(r,field)=>field==='stage'?engine().cropStage(r):field==='ambito'?AMBITO_NAME[window.CASUR_AMBITO.of(r.zona)]||'Sin zona':String(r[field]??'').trim()||'Sin clasificar';
  // «ambito» no es una columna de los datos: se deduce de la zona, y el motor agrupa igual que con cualquier otra.
  const agroGroups=(rows,field)=>engine().agronomicGroups(field==='ambito'?rows.map(r=>({...r,ambito:categoryOf(r,'ambito')})):rows,field);
  /* Referencia del estimado a la vista (CASUR_ESTIMATE_PERIOD.view). Octubre es la oficial y es el motor de participación, sin cambios.
     El optimista es otro TCH para esa misma área. El reestimado de diciembre trae su propia área y solo existe para productores: sale de
     CASUR_DECEMBER.references, la misma cuenta de los informes, y nunca se completa con otra fuente. El plan de cosecha no entra acá. */
  const viewRef=kind=>window.CASUR_ESTIMATE_PERIOD?.view?.(kind)||'octubre';
  const REF_AREA={octubre:'Área con estimado',optimista:'Área con estimado',diciembre:'Área reestimada'},REF_NONE={octubre:'sin estimado',optimista:'sin optimista',diciembre:'sin reestimado'};
  const partOf=r=>window.CASUR_OPERATIONAL_IMPORT.participation(r);
  function refLot(r,ref){
    if(ref==='diciembre'){const d=window.CASUR_DECEMBER?.lot(String(r.codLote));return d&&!d.status&&d.tch!=null?d:null;}
    const p=partOf(r);if(!p.usable)return null;if(ref==='octubre')return {area:p.millingArea,tch:p.estimateTch,tons:p.estimatedTons};
    const tch=r.forecastOptimistic?.tch;return Number.isFinite(tch)?{area:p.millingArea,tch,tons:p.millingArea*tch}:null;
  }
  const EVERY={farms:null,zone:''},OWN={farms:[],zone:''};
  function refSummary(rows,ref,scope=OWN){
    const base=engine().summary(rows);if(ref==='octubre'||(ref==='diciembre'&&!window.CASUR_DECEMBER))return base;
    const milling=rows.filter(r=>partOf(r).milling),covered=milling.filter(r=>refLot(r,ref)),coveredArea=covered.reduce((n,r)=>n+partOf(r).millingArea,0);
    const rest={pendingMillingLots:milling.length-covered.length,pendingMillingArea:Math.max(0,(base.millingArea||0)-coveredArea),coberturaEstimadoAreaPct:base.millingArea?coveredArea/base.millingArea*100:null};
    if(ref==='optimista'){const on=base.estimateState==='applied',tons=covered.reduce((n,r)=>n+refLot(r,ref).tons,0),ok=on&&covered.length;return {...base,...rest,estimateTch:ok&&coveredArea?tons/coveredArea:null,estimateTons:ok?tons:null,estimateArea:ok?coveredArea:0,estimateLots:ok?covered.length:0};}
    const x=window.CASUR_DECEMBER.references(rows.map(r=>String(r.codLote)),scope).find(r=>r.key===ref);
    return {...base,...rest,estimateState:'applied',estimateTch:x?.tch??null,estimateTons:x?x.tons:null,estimateArea:x?.area||0,estimateLots:x?.lots||0};
  }
  // Executed Z25/26 of the SAME suertes (Histórico lotCompact by código de lote, Maquila excluded): the comparison
  // population of Estimados. It can differ slightly from Zonas, which follows the Histórico zone of each lot.
  const lotIndex=()=>window.CASUR_PREVIOUS.index(),execFigures=rows=>window.CASUR_PREVIOUS.figures(rows);
  // Plan mensual de cosecha. La fecha, el tipo de corte y la edad son SIEMPRE las del plan de cosecha; las toneladas, las de la referencia a
  // la vista. La fecha que trae el aforo solo se usa si no hay ningún plan incorporado: difiere del plan en casi todos los lotes.
  const MONTHS=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  function harvestPlanTable(rows,ref='octubre',scope=OWN){
    const D=window.CASUR_DECEMBER,planned0=!!D?.hasPlan?.();
    const schedule=r=>{if(!planned0)return {iso:r.plan?.date?.iso,cut:r.plan?.cut||'',age:r.plan?.calculatedAge};const p=D.plan(String(r.codLote));return {iso:p?.day,cut:p?.cutType||'',age:p?.age};};
    const usable=rows.map(r=>{const e=refLot(r,ref);return e?{r,f:{area:e.area||0,tons:e.tons||0,...schedule(r)}}:null;}).filter(Boolean),planned=usable.filter(x=>x.f.iso),loose=usable.filter(x=>!x.f.iso),map=new Map();
    planned.forEach(x=>{const k=x.f.iso.slice(0,7);if(!map.has(k))map.set(k,[]);map.get(k).push(x);});
    const fig=list=>{const area=list.reduce((n,x)=>n+x.f.area,0),tons=list.reduce((n,x)=>n+x.f.tons,0),aged=list.filter(x=>Number.isFinite(x.f.age)),aa=aged.reduce((n,x)=>n+x.f.area,0);
      return {lots:list.length,area,tons,mech:list.filter(x=>/MEC/i.test(x.f.cut)).length,man:list.filter(x=>/MANUAL/i.test(x.f.cut)).length,age:aa?aged.reduce((n,x)=>n+x.f.age*x.f.area,0)/aa:null};};
    // Lotes del reestimado que el catálogo no tiene (los recién separados): no traen fecha en el plan y van en su renglón, para que el TOTAL cierre.
    const outside=(()=>{if(ref!=='diciembre')return null;const s=refSummary(rows,ref,scope),x=fig(usable),lots=s.estimateLots-x.lots;return lots>0?{lots,area:s.estimateArea-x.area,tons:s.estimateTons-x.tons,mech:0,man:0,age:null}:null;})();
    const all=(x=>outside?{...x,lots:x.lots+outside.lots,area:x.area+outside.area,tons:x.tons+outside.tons}:x)(fig(usable)),label=k=>MONTHS[Number(k.slice(5,7))-1]+'-'+k.slice(0,4),share=t=>all.tons>0?fmt(t/all.tons*100,1)+' %':dash;
    const wrap=el('div','ux15-plan'),table=el('table','ux05-table ux13-table ux15-plan-table'),thead=el('thead'),hr=el('tr');
    ['Mes','Lotes','Área (ha)','Toneladas','% t','Mec. / Man.','Edad (meses)'].forEach((x,i)=>{const th=el('th','',x);th.scope='col';if(i>0)th.className='ux05-num'+([2,4,5,6].includes(i)?' ux05-desktop':'');hr.append(th);});thead.append(hr);table.append(thead);
    const tbody=el('tbody');table.append(tbody);
    const line=(title,f,onOpen,tag='td')=>{const tr=el('tr','ux05-row'),key=el(tag==='th'?'th':'td','ux05-key');key.append(el('span','',title),el('small','ux05-mobile-metrics',[fmt(f.area)+' ha',f.mech||f.man?'Mec. '+fmt(f.mech,0)+' / Man. '+fmt(f.man,0):null].filter(Boolean).join(' · ')));
      if(onOpen){tr.tabIndex=0;tr.setAttribute('role','button');tr.setAttribute('aria-label',title+'. Ver lotes');tr.onclick=onOpen;tr.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpen();}};}
      tr.append(key,el('td','ux05-num',fmt(f.lots,0)),el('td','ux05-num ux05-desktop',fmt(f.area)),el('td','ux05-num ux05-value',fmt(f.tons,0)),el('td','ux05-num ux05-desktop',share(f.tons)),el('td','ux05-num ux05-desktop',f.mech||f.man?fmt(f.mech,0)+' / '+fmt(f.man,0):dash),el('td','ux05-num ux05-desktop',Number.isFinite(f.age)?fmt(f.age,1):dash));return tr;};
    const open=(title,list)=>()=>openDrawer('Plan de cosecha · '+title,directory(list.map(x=>x.r),true));
    [...map.keys()].sort().forEach(k=>{const list=map.get(k),tr=line(label(k),fig(list),open(label(k),list));tr.dataset.month=k;tbody.append(tr);});
    if(!usable.length&&!outside){wrap.append(el('p','ux05-empty','Sin lotes con estimado en este ámbito.'));return wrap;}
    if(loose.length){const tr=line('Sin programar',fig(loose),open('Sin programar',loose));tr.dataset.month='';tr.classList.add('ux-unplanned');tbody.append(tr);}
    if(outside){const tr=line('Lotes que no están en el Maestro',outside,null);tr.dataset.month='fuera';tr.classList.add('ux-unplanned','casur-ref-outside');tbody.append(tr);}
    const foot=el('tfoot'),total=line('TOTAL',all,null);total.className='ux06-area-total';foot.append(total);table.append(foot);wrap.append(table);
    const p=el('p','pilot-hint','Tocá un mes para ver sus lotes. Las toneladas son las del estimado elegido, no las programadas.'+(ref==='octubre'?'':' No oficial.'));wrap.append(p);
    return wrap;
  }
  function rowsByCategory(rows,field){const map=new Map();rows.forEach(r=>{if(!(activeAreaOf(r)>0))return;const key=categoryOf(r,field);if(!map.has(key))map.set(key,[]);map.get(key).push(r);});return map;}
  const dash='—';
  const explorerStates=new Map();
  const dimensions=[['zona','Zona'],['ambito','Ámbito'],['tipoRiego','Tipo de riego'],['textura','Tipo de suelo'],['tenencia','Tenencia'],['stage','# de cortes (rangos)'],['variedad','Variedad'],['destino','Destino']];
  const button=(label,fn)=>{const b=el('button','',label);b.type='button';b.onclick=fn;return b;};
  function openDrawer(title,content,onClose){
    const focus=document.activeElement,dialog=presentation(el('dialog','context-drawer'));dialog.setAttribute('aria-label',title);
    const head=el('header','context-drawer-head');head.append(el('h2','',title),button('Cerrar',()=>dialog.close()));dialog.append(head,content);
    dialog.addEventListener('close',()=>{onClose?.();dialog.remove();if(focus?.isConnected)focus.focus();},{once:true});document.body.append(dialog);dialog.showModal();return dialog;
  }
  function chooseControl(label,options,value,onChange){const wrap=el('label','context-control',label),select=el('select');select.setAttribute('aria-label',label);options.forEach(([key,name])=>{const option=el('option','',name);option.value=key;select.append(option);});select.value=value;select.onchange=()=>onChange(select.value);wrap.append(select);return wrap;}
  let ux09ReturnContext=null,explorerScope=null,explorerObjective='area';
  // Lo que el selector de referencia necesita saber de Cronológico General: si se ven estimados y si el ámbito abierto es de productores.
  window.CASUR_EXPLORER_VIEW=Object.freeze({scope:()=>explorerScope||undefined,estimates:()=>explorerObjective==='estimate'});
  function directory(rows,farm=false,state=null,onLot=null){
    const wrap=el('div','context-directory'),input=el('input');input.type='search';input.placeholder=farm?'Buscar lote…':'Buscar finca o zona…';input.setAttribute('aria-label',input.placeholder);input.value=state?.directoryQuery||'';const list=el('div','context-results');let limit=8;
    const render=()=>{list.replaceChildren();const q=input.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const items=farm?rows:window.CRONO_DATA.producers.filter(p=>p.details.some(r=>rows.includes(r)));const matches=items.filter(r=>[r.codLote,r.name,r.code,r.zone,r.variedad].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(q));
      matches.slice(0,limit).forEach(r=>{const b=button(farm?'Lote '+r.codLote:r.name+' · '+r.code,()=>{wrap.closest('dialog')?.close();if(farm){onLot?.();window.selectCronoSuerteSuggestion(String(r.code),String(r.suerte));}else window.renderCronoProducer(String(r.code));});b.append(el('small','',farm?(r.variedad||'Sin variedad'):r.zone));list.append(b);});list.append(el('small','',Math.min(limit,matches.length)+' de '+matches.length+' resultados'));if(matches.length>limit)list.append(button('Mostrar más',()=>{limit+=8;render();}));};input.oninput=()=>{if(state)state.directoryQuery=input.value;limit=8;render();};if(farm){const summary=engine().summary(rows);wrap.append(el('p','context-hint',fmt(rows.length,0)+' en catálogo · '+fmt(summary.activeLots,0)+' activas'));}wrap.append(input,list);render();return wrap;
  }
  // Group only the rows that actually belong to the active scope; a producer can
  // appear in several categories without making counts additive across them.
  function scopedFarms(rows,sum=list=>engine().summary(list)) {
    const byCode=new Map();
    rows.forEach(r=>{const code=String(r.code??'');if(!code||!engine().agronomicGroups([r],'zona').length)return;if(!byCode.has(code))byCode.set(code,[]);byCode.get(code).push(r);});
    return window.CRONO_DATA.producers.filter(p=>byCode.has(String(p.code))).map(p=>{const subset=byCode.get(String(p.code));return {producer:p,rows:subset,summary:sum(subset,String(p.code)),area:engine().agronomicGroups(subset,'zona').reduce((n,g)=>n+g.area,0)};}).sort((a,b)=>a.producer.name.localeCompare(b.producer.name,'es'));
  }
  function scopedFarmDirectory(rows,estimate,state){
    const all=scopedFarms(rows),wrap=el('section','ux04-farm-directory'),search=el('input');search.type='search';search.placeholder='Buscar finca o código…';search.setAttribute('aria-label','Buscar finca en el ámbito');search.value=state.farmQuery||'';
    const list=el('div','ux04-farm-list');let limit=4;
    const update=()=>{const query=search.value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),matches=all.filter(x=>(x.producer.name+' '+x.producer.code).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(query));list.replaceChildren();matches.slice(0,limit).forEach(x=>{const item=el('article','ux04-farm-row'),name=el('strong','',x.producer.name+' · '+x.producer.code),meta=el('span','',estimate?fmt(x.summary.estimateArea)+' ha válidas · '+fmt(x.summary.estimateTons)+' t · '+fmt(x.summary.estimateTch)+' TCH · '+fmt(x.summary.coberturaEstimadoAreaPct)+' % cobertura':fmt(x.area)+' ha en este ámbito');item.append(name,meta,button('Ver ficha',()=>window.renderCronoProducer(String(x.producer.code))));list.append(item);});list.append(el('small','',Math.min(limit,matches.length)+' de '+matches.length+' fincas'));if(matches.length>limit)list.append(button('Mostrar más',()=>{limit+=4;update();}));};search.oninput=()=>{state.farmQuery=search.value;limit=4;update();};wrap.append(el('h3','',all.length+' fincas en este ámbito'),search,list);update();return wrap;
  }
  // UX13: a single renderer for Cronológico General and finca. Only the scope,
  // the available variables and the drill target differ; groups, sums and TCH
  // come exclusively from the participation engine.
  let helpSequence=0;
  function estimateHelp(summary,ref='octubre'){
    const id='ux13-help-'+(++helpSequence),trigger=el('button','ux13-help-trigger','Cómo se calcula'),pop=presentation(el('div','maestro-help ux13-help'));
    trigger.type='button';trigger.setAttribute('popovertarget',id);pop.id=id;pop.setAttribute('popover','');
    pop.append(el('b','','Estimado Z'+(summary.estimateSeason||'N/D')),el('p','','TCH = toneladas ÷ '+REF_AREA[ref].toLowerCase()+'. La semilla se informa aparte.'));
    if(summary.pendingMillingLots>0)pop.append(el('p','',fmt(summary.pendingMillingArea)+' ha de molienda ('+fmt(summary.pendingMillingLots,0)+(summary.pendingMillingLots===1?' lote':' lotes')+') '+REF_NONE[ref]+': no entran.'));
    const close=button('Cerrar',()=>{});close.onclick=null;close.setAttribute('popovertarget',id);close.setAttribute('popovertargetaction','hide');pop.append(close);
    const wrap=el('span','ux13-help-wrap');wrap.append(trigger,pop);return wrap;
  }
  function contextualExplorer(rows,id,{farm=false,mapPanel=null,table=null}={}){
    const general=!farm,season=()=>window.CRONO_DATA?.meta?.estimateSeason||'';
    const state=explorerStates.get(id)||{objective:'area',dimension:'zona',secondary:'zona',scope:[]};explorerStates.set(id,state);
    const board=presentation(el('section','context-explorer ux13-explorer'));board.dataset.context=id;const toolbar=el('div','context-toolbar'),tabUI=el('div','ux04-navigation'),crumbs=el('nav','context-crumbs'),content=el('div','context-content');crumbs.setAttribute('aria-label','Ámbito analítico');
    const objectives=[['area','Distribución'],['estimate','Estimados Z'+season()],['directory',farm?'Lotes':'Consultar fincas'],...(mapPanel?[['map','Mapa GIS']]:[])];
    const objective=chooseControl('Consultar',objectives,state.objective,v=>{state.objective=v;render();});toolbar.append(objective);toolbar.hidden=true;
    // UX13-C (C7): data availability, not diversity. A farm variable with one real category (100 %)
    // stays available; one without any classified value is listed disabled («sin dato»), never as 0.
    const farmDimensions=dimensions.filter(([key])=>['tipoRiego','textura','stage','variedad','destino'].includes(key)).map(([key,name])=>{const n=engine().agronomicGroups(rows,key).filter(g=>g.area>0&&!/^(sin clasificar|sin dato|n\/d)$/i.test(g.key)).length;return n?[key,name]:[key,name+' · sin dato',true];});
    const dims=farm?farmDimensions:dimensions;
    const usable=dims.filter(d=>!d[2]);
    if(usable.length&&!usable.some(([key])=>key===state.dimension))state.dimension=usable[0][0];
    board.append(toolbar,tabUI,crumbs,content);
    const scopedRows=()=>state.scope.reduce((subset,filter)=>groupRows(subset,filter.field,filter.key),rows);
    const resetView=()=>{state.scope=[];state.category=null;state.detailField=null;state.detailValue=null;state.mode='general';state.expanded=false;};
    const drillToLots=key=>{state.returnObjective=state.objective;state.scope.push({field:state.dimension,key});state.objective='directory';state.directoryQuery='';render();board.scrollIntoView({block:'start',behavior:'instant'});};
    // El reestimado de diciembre solo existe para productores: se puede elegir cuando lo que se mira (el ámbito o la categoría abierta) es de ellos.
    const growZone=rows.find(r=>window.CASUR_AMBITO.of(r.zona)==='productores')?.zona||'',isGrowers=x=>x.field==='zona'?window.CASUR_AMBITO.of(x.key)==='productores':x.field==='ambito'&&x.key===AMBITO_NAME.productores;
    const growersIn=()=>state.objective==='estimate'&&growZone&&[...state.scope,...((state.mode||'general')!=='general'&&state.category&&state.category!=='__all__'?[{field:state.dimension,key:state.category}]:[])].some(isGrowers)?{codes:rows.filter(r=>r.zona===growZone).map(r=>String(r.codLote)),farms:null,zone:growZone}:null;
    const render=()=>{
      if(general){explorerObjective=state.objective;explorerScope=growersIn();}
      const scoped=scopedRows();board.dataset.objective=state.objective;board.dataset.state=JSON.stringify(state);content.replaceChildren();crumbs.replaceChildren();tabUI.replaceChildren();
      const primary=el('div','ux04-tabs ux05-primary');primary.setAttribute('role','group');primary.setAttribute('aria-label',farm?'Vista de la finca':'Vista Cronológico');
      objectives.filter(([key])=>key!=='map').forEach(([key,label])=>{
        const b=button(label,()=>{if(general&&state.objective!==key)state.dimension='zona';state.objective=key;resetView();render();});
        b.dataset.objective=key;b.setAttribute('aria-pressed',String(state.objective===key));primary.append(b);
      });
      tabUI.append(primary);
      if(['area','estimate'].includes(state.objective)&&usable.length){
        const wrap=el('div','ux05-dimensions'),label=el('label','ux05-select-label',farm?'Agrupar por':state.objective==='estimate'?'Analizar TCH por':'Distribuir área por'),select=el('select','ux05-dimension-select');
        select.setAttribute('aria-label',farm?'Agrupar por':'Variable agronómica');dims.forEach(([key,name,off])=>{const o=el('option','',name);o.value=key;o.disabled=!!off;select.append(o);});select.value=state.dimension;
        const choose=key=>{state.dimension=key;resetView();render();};select.onchange=()=>choose(select.value);label.append(select);wrap.append(label);
        const chips=el('div','ux04-tabs ux04-dimensions ux05-chips');chips.setAttribute('role','group');chips.setAttribute('aria-label','Agrupar por');dims.forEach(([key,name,off])=>{const b=button(name,()=>choose(key));b.disabled=!!off;b.setAttribute('aria-pressed',String(key===state.dimension));chips.append(b);});wrap.append(chips);tabUI.append(wrap);
        if(general){
          const modes=el('div','ux05-modes');modes.setAttribute('role','group');modes.setAttribute('aria-label','Detalle de análisis');
          [['general',state.objective==='estimate'?'TCH por grupo':'Área por grupo'],['zones',state.dimension==='zona'?'Área por variedad':(state.objective==='estimate'?'TCH por zona':'Área por zona')],['farms',state.objective==='estimate'?'Ranking fincas':'Top fincas'],...(state.objective==='estimate'?[['plan','Plan de cosecha']]:[])].filter(([key])=>!(key==='zones'&&state.dimension==='zona'&&state.objective==='estimate')).forEach(([key,name])=>{
            const b=button(name,()=>{state.mode=key;state.expanded=false;state.detailField=null;state.detailValue=null;render();});b.setAttribute('aria-pressed',String((state.mode||'general')===key));modes.append(b);
          });
          tabUI.append(modes);
        }
      }
      crumbs.hidden=!state.scope.length;
      crumbs.append(button(farm?'Toda la finca':'Todo CASUR',()=>{if(farm&&state.objective==='directory')state.objective=state.returnObjective||'area';state.scope=[];render();}));
      state.scope.forEach((filter,index)=>crumbs.append(button((dimensions.find(d=>d[0]===filter.field)?.[1]||filter.field)+': '+filter.key,()=>{state.scope=state.scope.slice(0,index+1);if(general)state.dimension=filter.field==='zona'?'variedad':'zona';render();})));
      if(state.scope.length){crumbs.append(button('Volver',()=>{const previous=state.scope.pop();state.dimension=previous.field;if(farm)state.objective=state.returnObjective||'area';render();}));if(general)crumbs.append(button('Limpiar ámbito',()=>{state.scope=[];render();}));}
      const done=()=>{board.onObjective?.(state.objective);if(general){explorerScope=growersIn();window.CASUR_ESTIMATE_PERIOD?.paint?.();}};
      if(mapPanel){mapPanel.classList.toggle('maestro-panel-inactive',state.objective!=='map');if(state.objective==='map'){requestAnimationFrame(()=>{window.dispatchEvent(new Event('resize'));mapPanel.dispatchEvent(new Event('casur:map-visible'));});done();return;}}
      if(state.objective==='directory'){if(general)content.append(scopedFarmDirectory(scoped,false,state));else{content.append(directory(scoped,true,state));if(table)content.append(button('Ver todos los datos',()=>showOriginalTable(table)));}done();return;}
      if(farm&&!usable.length){content.append(el('p','context-hint','Esta finca no tiene variables agronómicas clasificadas.'));done();return;}
      // UX 06 + UX13: same official grouping engine; mobile-first presentation only.
      const field=state.dimension,estimate=state.objective==='estimate',mode=general?state.mode||'general':'general';
      // Estimados sigue la referencia elegida (la oficial por defecto); Distribución es siempre el área activa del catálogo.
      const ref=estimate?viewRef('cronologico'):'octubre',alt=ref!=='octubre',own=ref==='diciembre',zoneOnly=!farm&&state.scope.length===1&&state.scope[0].field==='zona'?state.scope[0].key:null;
      // El reestimado tiene su propia población: los lotes evaluados, tengan o no área activa, y los que el catálogo todavía no tiene. Es la
      // base de la pestaña Zonas, así que una finca o un filtro dan lo mismo en las dos. El optimista son los mismos lotes que el oficial.
      const sub=(list,f,k)=>own?list.filter(r=>categoryOf(r,f)===k):groupRows(list,f,k),pool=own?state.scope.reduce((list,x)=>sub(list,x.field,x.key),farm?rows:rows.filter(r=>r.zona===growZone)):scoped;
      const scopeOpts=farm?(state.scope.length?OWN:{farms:[String(rows[0]?.code??'')],zone:''}):own?(state.scope.some(x=>!isGrowers(x))?OWN:{farms:null,zone:growZone}):!state.scope.length?EVERY:zoneOnly?{farms:null,zone:zoneOnly}:OWN;
      const sumOf=(list,opts=OWN)=>refSummary(list,ref,opts),groupOpts=(key,value,opts)=>opts.farms===null&&isGrowers({field:key,key:value})&&opts.zone===growZone?opts:key==='zona'&&opts.farms===null&&!opts.zone?{farms:null,zone:value}:OWN;
      const published=engine().summary(scoped),summary=alt?refSummary(pool,ref,scopeOpts):published,applied=summary.estimateState==='applied';
      board.dataset.groups=JSON.stringify(agroGroups(scoped,state.dimension));board.dataset.summary=JSON.stringify(published);board.dataset.reference=ref;
      const areaName=REF_AREA[ref],areaWord=own?'reestimadas':'con estimado';
      const label=dimensions.find(d=>d[0]===field)?.[1]||field;
      const byTch=(a,b)=>{const av=Number.isFinite(a.estimateTch)?a.estimateTch:-Infinity,bv=Number.isFinite(b.estimateTch)?b.estimateTch:-Infinity;return bv-av||b.area-a.area;};
      const everyOf=(items,key,value)=>items.filter(r=>categoryOf(r,key)===value);
      const enrich=(gs,items,key,opts)=>{if(!alt)return gs;return gs.map(g=>{const x=refSummary(everyOf(items,key,g.key),ref,groupOpts(key,g.key,opts));return {...g,estimateLots:x.estimateLots,estimateTch:x.estimateTch,estimateTons:x.estimateTons,estimateArea:x.estimateArea};});};
      const groupsFor=(items,key,opts=OWN)=>enrich(agroGroups(items,key),items,key,opts).slice().sort(key==='stage'?stageOrder:estimate?byTch:(a,b)=>b.area-a.area||String(a.key).localeCompare(String(b.key),'es'));
      const groupsAll=groupsFor(pool,field,scopeOpts),compact=el('section','pilot-explorer ux05-explorer');
      // «Mismos lotes»: con el reestimado, el estimado y el ejecutado que se restan son los de los lotes evaluados del catálogo; el del ámbito
      // puede sumar además lotes que el catálogo no tiene. Con el oficial y el optimista, los lotes activos del ámbito.
      const sameOf=list=>{const rs=(list||[]).filter(r=>own?refLot(r,ref):activeAreaOf(r)>0),ex=execFigures(rs);if(!own)return {ex,tch:null,tons:null};
        const m=rs.reduce((t,r)=>{const x=refLot(r,ref);return {area:t.area+(x.area||0),tons:t.tons+(x.tons||0)};},{area:0,tons:0});return {ex,tch:m.area>0?m.tons/m.area:null,tons:rs.length?m.tons:null};};
      if(estimate&&mode==='general'){
        const overview=presentation(el('section','ux09-forecast-overview')),top=el('div','ux13-overview-head');top.append(el('h3','',(own?'Reestimado Dic. · No oficial':ref==='optimista'?'Escenario optimista · No oficial':'Estimación oficial')+' · Z'+(summary.estimateSeason||'N/D')),estimateHelp(summary,ref));overview.append(top);
        const stats=el('dl','ux09-forecast-stats ux-estimate-stats');[['Toneladas estimadas',fmt(summary.estimateTons)+' t'],['TCH estimado',fmt(summary.estimateTch)+' t/ha'],[areaName,fmt(summary.estimateArea)+' ha'],[own?'Lotes reestimados':'Lotes con estimado',fmt(summary.estimateLots,0)]].forEach(([k,v])=>{const item=el('div');item.append(el('dt','',k),el('dd','',v));stats.append(item);});
        // Con una alternativa a la vista se dice cuánto se aparta del oficial en ese mismo ámbito (con diciembre, en los lotes que tienen los dos).
        if(alt&&summary.estimateLots){const off=own?window.CASUR_DECEMBER?.references(pool.map(r=>String(r.codLote)),scopeOpts).compare:{published:{tons:published.estimateTons},december:{tons:summary.estimateTons}};if(off&&off.published.tons!=null){const d=off.december.tons-off.published.tons,item=el('div','ux-vs-official'),dd=el('dd','',(d>=0?'+':'')+fmt(d)+' t');dd.dataset.sign=d>=0?'up':'down';item.append(el('dt','',own?'Diferencia con el oficial · mismos lotes':'Diferencia con el oficial'),dd);stats.append(item);}}
        overview.append(stats);
        // UX15-R: comparación con la zafra ejecutada (observado contra proyectado). Cada fila se lee de izquierda a derecha: estimado, real y su resta.
        const mine=sameOf(pool),myTch=own?mine.tch:summary.estimateTch,myTons=own?mine.tons:summary.estimateTons;
        const ex=mine.ex,exS=seasonLabel(ex.season),dTch=Number.isFinite(myTch)&&Number.isFinite(ex.tch)?myTch-ex.tch:null,dTon=Number.isFinite(myTons)&&ex.lots?myTons-ex.ton:null,sg=(v,d=2)=>v==null?dash:(v>=0?'+':'')+fmt(v,d);
        const cmpWrap=el('div','ux15-compare'),matrix=el('table','ux-matrix ux15-compare-stats'),mh=el('tr'),mb=el('tbody'),mt=el('thead');matrix.setAttribute('aria-label','Comparación con '+exS+' ejecutado');
        ['','Estimado','Real '+exS.slice(1),'Diferencia'].forEach((x,i)=>{const th=el(i?'th':'td','',x);if(i)th.scope='col';mh.append(th);});mt.append(mh);
        [['TCH',fmt(myTch),fmt(ex.tch),sg(dTch),dTch],['Toneladas',myTons==null?dash:fmt(myTons,0),ex.lots?fmt(ex.ton,0):dash,sg(dTon,0),dTon]].forEach(([k,a,b,c,d])=>{const tr=el('tr'),th=el('th','',k),last=el('td','',c);th.scope='row';if(d!=null)last.dataset.sign=d>=0?'up':'down';tr.append(th,el('td','',a),el('td','',b),last);mb.append(tr);});matrix.append(mt,mb);
        cmpWrap.append(el('h4','',own?'Contra '+exS.slice(1)+', en los mismos lotes':'Contra la zafra '+exS.slice(1)),matrix,el('p','ux15-compare-note',ex.lots?'Real '+exS.slice(1)+': '+fmt(ex.lots,0)+(ex.lots===1?' lote':' lotes')+', '+fmt(ex.area)+' ha cosechadas.':'Sin cosecha '+exS.slice(1)+' en este ámbito.'));overview.append(cmpWrap);
        const notes=[];// UX13 P2: with Destino the table already reports Semilla as «No aplica».
        if(summary.seedLots>0&&field!=='destino')notes.push('Semilla: '+fmt(summary.seedArea)+' ha · '+fmt(summary.seedLots,0)+(summary.seedLots===1?' lote':' lotes')+', sin estimado de molienda');if(applied&&summary.pendingMillingLots>0&&!own)notes.push('Molienda '+REF_NONE[ref]+': '+fmt(summary.pendingMillingArea)+' ha · '+fmt(summary.pendingMillingLots,0)+(summary.pendingMillingLots===1?' lote':' lotes'));
        if(alt&&!summary.estimateLots)overview.append(el('p','casur-ref-note',own?'Sin reestimado de diciembre para este ámbito.':'Sin escenario optimista para este ámbito.'));
        if(notes.length){const list=el('ul','ux13-overview-notes');notes.forEach(n=>list.append(el('li','',n)));overview.append(list);}
        if(!own)overview.append(...apartNotes(farm||state.scope.length?pool.map(r=>String(r.codLote)):null,!farm&&!state.scope.length));
        content.append(overview);
      }
      const head=el('div','ux05-heading');
      const heading=estimate
        ? mode==='plan'?'Plan mensual de cosecha':mode==='general'?'TCH estimado por '+label:mode==='zones'?(field==='zona'?'TCH por variedad en zona':'TCH por zona · '+label):'Fincas · producción estimada'
        : mode==='general'?'Área activa por '+label:mode==='zones'?(field==='zona'?'Composición de la zona':'Área por zona · '+label):'10 fincas con mayor área';
      const hint=estimate
        ? mode==='plan'?'Fecha y tipo de corte del plan · toneladas '+(own?'del Reestimado Dic., no oficial':ref==='optimista'?'del optimista, no oficial':'de la estimación oficial'):mode==='farms'?'Orden: '+({tons:'toneladas estimadas',tch:'TCH estimado',area:areaName.toLowerCase(),exe:'TCH ejecutado',delta:'Δ TCH'}[state.rankBy||'tons']||'toneladas estimadas')+' ↓ · solo molienda':field==='stage'&&mode==='general'?'Orden agronómico por número de cortes':'Orden: TCH estimado ↓'
        : field==='stage'&&mode==='general'?'Orden agronómico · hectáreas y % del área activa':'Hectáreas y porcentaje del área activa del ámbito';
      head.append(el('h3','',heading),el('p','pilot-hint',hint));compact.append(head);
      if(mode==='zones'&&field==='zona'&&!state.category&&groupsAll.length)state.category=groupsAll[0].key;
      if(mode!=='general'){
        const bar=el('div','ux05-filters'),lab=el('label','ux05-filter',field==='zona'&&mode==='zones'?'Seleccionar zona':'Filtrar '+label),sel=el('select','ux05-category');
        sel.setAttribute('aria-label','Filtrar '+label);const all=el('option','','Todas las categorías');all.value='';sel.append(all);
        groupsAll.forEach(g=>{const o=el('option','',g.key);o.value=g.key;sel.append(o);});
        sel.value=state.category==='__all__'?'':state.category||'';sel.onchange=()=>{state.category=sel.value||'__all__';state.detailField=null;state.detailValue=null;state.expanded=false;render();};
        lab.append(sel);bar.append(lab);
        if(state.detailValue){const clear=button('✕ '+state.detailValue,()=>{state.detailField=null;state.detailValue=null;render();});clear.className='ux05-clear';bar.append(clear);}
        compact.append(bar);
      }
      let items=pool;
      if(mode!=='general'&&state.category&&state.category!=='__all__')items=sub(items,field,state.category);
      if(mode==='farms'&&state.detailField&&state.detailValue)items=sub(items,state.detailField,state.detailValue);
      // Zona → Finca → Suerte: visible trail while the ranking is inside one category (e.g. a zone).
      if(estimate&&mode==='farms'&&state.category&&state.category!=='__all__'){const nav=el('nav','ux15-trail');nav.setAttribute('aria-label','Ruta del análisis');nav.append(button(label==='Zona'?'Zonas':label,()=>{state.mode='general';state.category=null;state.detailField=null;state.detailValue=null;render();}),el('span','','›'),el('b','',state.category),el('span','','›'),el('span','','Fincas'+(state.detailValue?' · '+state.detailValue:'')));compact.append(nav);}
      const itemsOpts=items===pool?scopeOpts:(!farm&&!state.scope.length&&field==='zona'&&state.category&&state.category!=='__all__'&&!(mode==='farms'&&state.detailValue)?{farms:null,zone:state.category}:OWN);
      if(estimate&&mode==='plan'){compact.append(harvestPlanTable(items,ref,itemsOpts));content.append(compact);done();return;}
      const activeAreaInScope=agroGroups(items,'zona').reduce((sum,group)=>sum+group.area,0);
      const pct=n=>activeAreaInScope>0?fmt(n/activeAreaInScope*100)+' %':'N/D';
      const tableNode=el('table','ux05-table ux13-table '+(estimate?'ux05-estimate':'ux05-area')),thead=el('thead'),hdr=el('tr');
      const exSeason=seasonLabel(lotIndex().latest).slice(1),totalTons=estimate?sumOf(items,itemsOpts).estimateTons:null;
      (estimate?['Grupo',own?'Área reest. (ha)':'Área est. (ha)','Ton. est. (t)','% t','TCH est.','TCH '+exSeason,'Δ TCH']:['Categoría','Área (ha)','% del área']).forEach((x,i)=>{const th=el('th','',x);th.scope='col';if(i>0)th.className='ux05-num'+(estimate&&[1,2,3,5].includes(i)?' ux05-desktop':'');hdr.append(th);});
      thead.append(hdr);tableNode.append(thead);const tbody=el('tbody');tableNode.append(tbody);
      let displayedArea=0;
      // status: 'na' = no participa en molienda (semilla); 'pending' = molienda sin estimado utilizable.
      const suertes=n=>fmt(n,0)+(n===1?' lote':' lotes');
      const tonShare=t=>Number.isFinite(t)&&totalTons>0?fmt(t/totalTons*100,1)+' %':null;
      // El ejecutado de cada renglón es el de sus «mismos lotes», y el Δ sale del estimado de esos lotes. Si ese estimado no es el del
      // renglón (que puede sumar lotes fuera del catálogo), se muestra debajo: el Δ siempre es la resta de dos cifras a la vista.
      const cmpOf=(list,tch)=>{const x=sameOf(list),base=own?x.tch:tch;return {exec:x.ex.tch,base:own&&Number.isFinite(base)&&Number.isFinite(tch)&&Number.isFinite(x.ex.tch)&&fmt(base)!==fmt(tch)?base:null,delta:Number.isFinite(base)&&Number.isFinite(x.ex.tch)?base-x.ex.tch:null};};
      const sameNote=(td,base)=>{if(base!=null){const n=el('small','ux13-note casur-same-lots',fmt(base)+' mismos lotes');n.title='Solo los lotes que también se cosecharon en '+exSeason;td.append(n);}return td;};
      const row=({title,area,tons,tch,share,onOpen,tooltip,note,status,lots,activeArea,reasons,cmp})=>{const exec=cmp?.exec;
        if(!estimate&&Number.isFinite(area))displayedArea+=area;
        const tr=el('tr','ux05-row');tr.tabIndex=0;tr.setAttribute('role','button');tr.setAttribute('aria-label',[title,tooltip,note,farm?'Ver lotes':'Abrir detalle'].filter(Boolean).join('. '));if(status)tr.dataset.status=status;
        tr.onclick=onOpen;tr.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpen();}};
        const key=el('td','ux05-key');key.append(el('span','',title));
        if(note)key.append(el('small','ux13-note',note));
        else if(!estimate&&lots!=null)key.append(el('small','ux13-note',suertes(lots)));
        if(estimate){
          const na=status==='na'?'No aplica':status==='pending'?(own?'Sin reest.':'Pendiente'):null;
          // UX13-C (C8): each figure appears once. Area/t are columns on PC; on the phone a single line.
          // When the estimated area differs from the active area both are shown, never hidden.
          if(!na){
            const partial=activeArea!=null&&Math.abs(activeArea-(area||0))>=0.005;
            if(lots!=null)key.append(el('small','ux13-note ux13-desktop-note',suertes(lots)+(partial?' · '+fmt(activeArea)+' ha activas':'')));
            key.append(el('small','ux05-mobile-metrics',fmt(tons,0)+' t · '+fmt(area)+' ha'));
          }
          if(reasons?.length)key.append(el('small','ux13-note',reasons.join(' · ')));
          const cell=(cls,value)=>{const td=el('td',cls,value);if(na)td.classList.add('ux13-muted');return td;};
          const d=!na&&Number.isFinite(tch)?cmp?.delta??null:null,dc=cell('ux05-num ux15-delta',d==null?dash:(d>=0?'+':'')+fmt(d));if(d!=null)dc.dataset.sign=d>=0?'up':'down';
          tr.append(key,cell('ux05-num ux05-desktop',na?dash:fmt(area)),cell('ux05-num ux05-desktop',na?dash:fmt(tons)),cell('ux05-num ux05-desktop',na?dash:tonShare(tons)||dash),sameNote(cell('ux05-num ux05-value',na||(Number.isFinite(tch)?fmt(tch):dash)),na?null:cmp?.base),cell('ux05-num ux05-desktop',Number.isFinite(exec)?fmt(exec):dash),dc);
          if(na)tr.lastChild.title=status==='na'?'La semilla no lleva estimado de molienda':'Molienda '+REF_NONE[ref];
        }else tr.append(key,el('td','ux05-num ux05-value',fmt(area)),el('td','ux05-num ux07-share-col',share));
        tbody.append(tr);
      };
      let resultCount=0;
      if(mode==='farms'){
        if(estimate){const ctl=el('div','ux15-rank-controls');ctl.append(chooseControl('Ordenar fincas por',[['tons','Toneladas estimadas'],['tch','TCH estimado'],['area',areaName],['exe','TCH '+exSeason+' ejecutado'],['delta','Δ TCH (est. − ejec.)']],state.rankBy||'tons',v=>{state.rankBy=v;render();}),chooseControl('Mostrar',[['10','10 fincas'],['20','20 fincas'],['all','Todas']],state.rankTop||'10',v=>{state.rankTop=v;render();}));compact.append(ctl);}
        const rankValue=x=>state.rankBy==='tch'?x.summary.estimateTch:state.rankBy==='area'?x.summary.estimateArea:state.rankBy==='exe'?x.cmp.exec:state.rankBy==='delta'?x.cmp.delta:x.summary.estimateTons;
        const top=estimate&&state.rankTop==='all'?Infinity:estimate&&state.rankTop==='20'?20:10;
        // Con el reestimado entran todas las fincas del ámbito con sus lotes del catálogo, tengan o no área activa: la misma base de Zonas.
        const farmRows=code=>items.filter(r=>String(r.code)===code),farmSum=code=>refSummary(farmRows(code),ref,itemsOpts.farms===null?{farms:[code],zone:itemsOpts.zone}:OWN);
        const farmList=estimate&&own?window.CRONO_DATA.producers.filter(p=>items.some(r=>String(r.code)===String(p.code))).map(p=>{const code=String(p.code),all=farmRows(code);return {producer:p,rows:all,summary:farmSum(code),area:agroGroups(all,'zona').reduce((n,g)=>n+g.area,0)};}):scopedFarms(items).map(x=>estimate&&alt?{...x,summary:refSummary(x.rows,ref)}:x);
        const farms=farmList.filter(x=>!estimate||Number.isFinite(x.summary.estimateTch)).map(x=>estimate?{...x,cmp:cmpOf(own?farmRows(String(x.producer.code)):x.rows,x.summary.estimateTch)}:x)
          .sort((a,b)=>estimate?(rankValue(b)??-Infinity)-(rankValue(a)??-Infinity)||b.summary.estimateArea-a.summary.estimateArea:b.area-a.area||a.producer.name.localeCompare(b.producer.name,'es')).slice(0,top);
        resultCount=farms.length;
        farms.forEach(x=>row({title:x.producer.name+' · '+x.producer.code,area:estimate?x.summary.estimateArea:x.area,tons:x.summary.estimateTons,tch:x.summary.estimateTch,share:pct(x.area),cmp:x.cmp,
          onOpen:()=>{if(!estimate){window.renderCronoProducer(String(x.producer.code));return;}const detail=el('section','ux09-scoped-lots');detail.append(el('p','','Ámbito: '+label+(state.category&&state.category!=='__all__'?' · '+state.category:'')+(state.detailValue?' · '+state.detailValue:'')+' · '+x.producer.name+' · '+fmt(x.summary.estimateArea)+' ha '+areaWord+' · '+fmt(x.summary.estimateTons)+' t · '+fmt(x.summary.estimateTch)+' TCH estimado'),button('Abrir ficha de finca',()=>{ux09ReturnContext={state:structuredClone(state),scroll:window.scrollY,producer:String(x.producer.code)};detail.closest('dialog')?.close();window.renderCronoProducer(String(x.producer.code));}),directory(x.rows,true,(()=>{state.lotQueries??={};const key=JSON.stringify([state.dimension,state.category,state.detailField,state.detailValue,x.producer.code]);return state.lotQueries[key]??=( {} );})(),()=>{ux09ReturnContext={state:structuredClone(state),scroll:window.scrollY};}));openDrawer('Lotes del ámbito · '+x.producer.name,detail);},tooltip:'Finca, '+fmt(x.area)+' ha'}));
      }else{
        const key=mode==='zones'?(field==='zona'&&!estimate?'variedad':'zona'):field;
        const gr=groupsFor(items,key,itemsOpts),display=!estimate||state.expanded?gr:gr.slice(0,6);resultCount=gr.length;
        const members=estimate?rowsByCategory(items,key):null;
        display.forEach(g=>{
          let note=null,status=null,reasons=[];
          if(estimate){
            // Destination and composition per category from the same engine: active area,
            // seed (not applicable) and milling still pending of a usable estimate.
            const s=sumOf(own?everyOf(items,key,g.key):members.get(g.key)||[],groupOpts(key,g.key,itemsOpts)),seedOnly=s.millingLots===0&&s.seedLots>0;
            if(seedOnly)status='na';else if(applied&&s.millingLots>0&&s.estimateLots===0)status='pending';
            if(seedOnly)note=fmt(g.area)+' ha activas · '+suertes(g.lots)+(/semilla/i.test(g.key)?'':' · semilla');
            else{if(s.seedLots>0)reasons.push('semilla aparte: '+fmt(s.seedArea)+' ha');if(applied&&s.pendingMillingLots>0&&status!=='pending'&&!own)reasons.push(fmt(s.pendingMillingArea)+' ha '+REF_NONE[ref]);if(status==='pending')note=fmt(g.area)+' ha activas · '+suertes(g.lots);}
          }
          row({title:g.key,area:estimate?g.estimateArea:g.area,tons:g.estimateTons,tch:g.estimateTch,share:pct(g.area),lots:g.lots,cmp:estimate?cmpOf(own?everyOf(items,key,g.key):members.get(g.key),g.estimateTch):null,note,status,reasons,activeArea:estimate?g.area:null,tooltip:'Área activa '+fmt(g.area)+' ha',onOpen:()=>{
            if(farm){drillToLots(g.key);return;}
            if(mode==='general'){state.category=g.key;state.mode=estimate&&field==='zona'?'farms':'zones';state.detailField=null;state.detailValue=null;}
            else{state.detailField=key;state.detailValue=g.key;state.mode='farms';}
            state.expanded=false;render();
          }});
        });
        // Lotes del reestimado que el catálogo no tiene: van en un renglón propio para que el TOTAL cierre.
        if(estimate&&own&&mode==='general'){const lots=summary.estimateLots-gr.reduce((n,g)=>n+(g.estimateLots||0),0);
          if(lots>0){const area=summary.estimateArea-gr.reduce((n,g)=>n+(g.estimateArea||0),0),tons=summary.estimateTons-gr.reduce((n,g)=>n+(g.estimateTons||0),0),tr=el('tr','ux05-row casur-ref-outside'),key=el('td','ux05-key');
            key.append(el('span','','Lotes que no están en el Maestro'),el('small','ux13-note ux13-desktop-note',suertes(lots)+' reestimados'),el('small','ux05-mobile-metrics',[fmt(area)+' ha',suertes(lots),fmt(tons)+' t',tonShare(tons)].filter(Boolean).join(' · ')));
            tr.append(key,el('td','ux05-num ux05-desktop',fmt(area)),el('td','ux05-num ux05-desktop',fmt(tons)),el('td','ux05-num ux05-desktop',tonShare(tons)||dash),el('td','ux05-num ux05-value',area>0?fmt(tons/area):dash),el('td','ux05-num ux05-desktop',dash),el('td','ux05-num ux15-delta',dash));tbody.append(tr);resultCount||=1;}}
      }
      if(!estimate){const foot=el('tfoot'),tr=el('tr','ux06-area-total'),name=el('th','','TOTAL');name.scope='row';tr.append(name,el('td','ux05-num',fmt(displayedArea)),el('td','ux05-num',pct(displayedArea)));foot.append(tr);tableNode.append(foot);if(!resultCount)compact.append(el('p','ux05-empty','Sin área activa para este ámbito; participación N/D.'));compact.append(tableNode);}
      else if(!resultCount)compact.append(el('p','ux05-empty','Sin resultados válidos para este ámbito.'));
      else{
        // TOTAL from the engine summary of the whole scope, never from summed TCH.
        if(mode==='general'){const foot=el('tfoot'),tr=el('tr','ux06-area-total'),name=el('th','',farm||state.scope.length||own?'TOTAL':'Todo CASUR');name.scope='row';const tc=cmpOf(items,summary.estimateTch),total=sameNote(el('td','ux05-num ux05-value',fmt(summary.estimateTch)),tc.base),ex=tc.exec,d=tc.delta,dc=el('td','ux05-num ux15-delta',d==null?dash:(d>=0?'+':'')+fmt(d));if(d!=null)dc.dataset.sign=d>=0?'up':'down';name.append(el('small','ux05-mobile-metrics',fmt(summary.estimateTons,0)+' t · '+fmt(summary.estimateArea)+' ha'));tr.append(name,el('td','ux05-num ux05-desktop',fmt(summary.estimateArea)),el('td','ux05-num ux05-desktop',fmt(summary.estimateTons)),el('td','ux05-num ux05-desktop',totalTons>0?'100.0 %':dash),total,el('td','ux05-num ux05-desktop',Number.isFinite(ex)?fmt(ex):dash),dc);foot.append(tr);tableNode.append(foot);}
        compact.append(tableNode);
      }
      if(!estimate&&mode==='farms'&&resultCount)compact.append(el('p','pilot-hint','TOTAL de fincas mostradas; participación sobre el área activa del ámbito.'));
      if(estimate&&mode!=='farms'&&resultCount>6){const more=button(state.expanded?'Ver menos':'Ver todas ('+resultCount+')',()=>{state.expanded=!state.expanded;render();});more.className='ux05-more';compact.append(more);}
      if(estimate&&mode!=='farms'){
        const k=mode==='zones'?(field==='zona'&&!estimate?'variedad':'zona'):field,valid=groupsFor(items,k,itemsOpts).filter(g=>Number.isFinite(g.estimateTch)).sort(byTch);
        if(valid.length>1){const high=valid[0],low=valid[valid.length-1];const info=button('Mayor y menor TCH',()=>openDrawer('Lectura TCH · '+label,
          el('p','pilot-hint','Mayor: '+high.key+' · '+fmt(high.estimateTch)+' TCH ('+fmt(high.estimateArea)+' ha '+areaWord+'). Menor: '+low.key+' · '+fmt(low.estimateTch)+' TCH ('+fmt(low.estimateArea)+' ha '+areaWord+'). Brecha: '+fmt(high.estimateTch-low.estimateTch)+' t/ha.')));
          info.className='ux05-insight';compact.append(info);
        }
      }
      content.append(compact);done();
    };
    board.setObjective=key=>{state.objective=key;if(farm){state.scope=[];if(key==='directory')state.directoryQuery='';}state.category=null;state.detailField=null;state.detailValue=null;state.expanded=false;objective.querySelector('select').value=key;render();};board.refresh=render;render();return board;
  }
  function showOriginalTable(table){
    const marker=document.createComment('original report table');table.before(marker);const wasHidden=table.classList.contains('premium-original-analysis');table.classList.remove('premium-original-analysis');const content=el('div','context-technical');content.append(el('p','','Deslizá para ver todas las columnas. TCH est. y Ton. est. son del estimado oficial de octubre.'),table);openDrawer('Todos los datos',content,()=>{marker.replaceWith(table);if(wasHidden)table.classList.add('premium-original-analysis');});
  }
  function showGroupLots(rows,title){openDrawer('Lotes · '+title,directory(rows,true));}

  function updateTrail() {
    const content = byId('cronoContent'), code = byId('cronoProducerSelect')?.value;
    const producer = window.CRONO_DATA?.producers?.find(p => String(p.code) === String(code));
    const lot = content?.dataset.geoLotId;const zone=byId('maestroZone');if(zone){zone.hidden=!producer||!['farm','lot'].includes(content?.dataset.geoScope);zone.textContent=producer?.zone||'Zona';zone.onclick=()=>{explorerStates.set('general',{objective:'area',dimension:'variedad',secondary:'tipoRiego',scope:[{field:'zona',key:producer.zone}]});window.renderCronoHome();};}
    text('maestroCronoLocation', content?.dataset.geoScope === 'lot' && lot
      ? 'Lote ' + lot
      : content?.dataset.geoScope === 'farm' && producer ? producer.name
      : content?.querySelector('.crono-multi-result-table') ? 'Selección múltiple' : 'Cronológico');
    const back = byId('maestroBackFarm');
    if (back) { back.hidden = content?.dataset.geoScope !== 'lot' || !producer; back.textContent = producer?.name || 'Finca'; }
  }

  function activate(view, options = {}) {
    if (!views.some(v => v[0] === view) || !allowed(view)) return false;
    if (options.remember !== false && active !== view) positions.set(active, window.scrollY);
    const firstCrono = view === 'cronologico' && !cronoVisited;
    if(view!=='cronologico')ux09ReturnContext=null;
    const previous = active;
    active = view;
    document.body.dataset.maestroView = view;
    text('maestroViewName', views.find(v => v[0] === view)[1]);
    document.querySelectorAll('[data-maestro-tab]').forEach(button => {
      const on = button.dataset.maestroTab === view;
      button.setAttribute('aria-selected', String(on)); button.tabIndex = on ? 0 : -1;
    });
    // Keep every report and its details state in place. CSS only hides siblings.
    const id = views.find(v => v[0] === view)[2], panel = byId(id);
    if (panel?.tagName === 'DETAILS' && !panel.open) panel.open = true;
    if (view === 'cronologico') {
      cronoVisited = true;
      if (firstCrono && !options.restoring) window.renderCronoHome?.();
      else window.initCronoPanel?.();
      updateTrail();
    }
    if (view === 'resumen') {refreshSummary();if(lastSummaryZone){const zone=lastSummaryZone;lastSummaryZone=null;requestAnimationFrame(()=>[...document.querySelectorAll('.ux09-zone-row')].find(n=>n.dataset.zone===zone)?.focus({preventScroll:true}));}}
    if (options.scroll !== false) window.scrollTo({ top: positions.get(view) || 0, behavior: 'instant' });
    // Leaflet must measure the now-visible container; the geo engine owns maps.
    window.dispatchEvent(new Event('resize'));
    document.dispatchEvent(new CustomEvent('casur-maestro-view', {detail: {view, previous}}));
    return true;
  }

  function restore(saved, sections = []) {
    const inferred = [...views].reverse().find(v => sections.includes(v[2]))?.[0] || 'resumen';
    const view = views.some(v => v[0] === saved) ? saved : inferred;
    if (view === 'cronologico') cronoVisited = true;
    activate(view, { restoring: true, scroll: false, remember: false });
  }

  function openEstimatesShortcut(){
    explorerStates.set('general',{objective:'estimate',dimension:'zona',secondary:'zona',scope:[],mode:'general'});
    activate('cronologico');window.renderCronoHome?.();requestAnimationFrame(()=>document.querySelector('#cronoContent .context-explorer[data-context="general"]')?.scrollIntoView({block:'start',behavior:'instant'}));
  }
  function installSearch(inputId, boxId) {
    const input = byId(inputId), box = byId(boxId); if (!input || !box) return;
    input.setAttribute('aria-label', inputId === 'cronoQ' ? 'Buscar finca, productor o lote en Cronológico' : 'Buscar finca, productor o lote en Histórico');
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-haspopup', 'listbox');
    input.setAttribute('aria-controls', boxId); input.setAttribute('aria-expanded', 'false');
    box.setAttribute('role', 'listbox');
    let cursor = -1;
    const buttons = () => [...box.querySelectorAll('button')].filter(b => !b.disabled && !b.hidden);
    const reset = () => {
      cursor = -1; input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-expanded', String(box.style.display === 'block' && buttons().length > 0));
      buttons().forEach((b, i) => { b.id = boxId + '-item-' + i; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', 'false'); b.classList.remove('maestro-suggestion-active'); });
    };
    new MutationObserver(reset).observe(box, { childList: true, attributes: true, attributeFilter: ['style'] });
    input.addEventListener('keydown', event => {
      const items = buttons(), open = box.style.display === 'block' && items.length;
      if (!open || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) return;
      if (event.key === 'Enter' && cursor < 0) return; // Existing exact-search contract.
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.key === 'Escape') { box.style.display = 'none'; reset(); return; }
      if (event.key === 'Enter') { items[cursor]?.click(); return; }
      cursor = (cursor + (event.key === 'ArrowDown' ? 1 : cursor < 0 ? 0 : -1) + items.length) % items.length;
      items.forEach((b, i) => { b.classList.toggle('maestro-suggestion-active', i === cursor); b.setAttribute('aria-selected', String(i === cursor)); });
      input.setAttribute('aria-activedescendant', items[cursor].id);
      items[cursor].scrollIntoView({ block: 'nearest' });
    }, true);
  }

  // Presentation reads the original rendered cells; agronomic models and report
  // generators remain authoritative. Original nodes and their handlers survive.
  function installReportMenus(host){
    host.querySelectorAll('[data-premium-ficha] .kpis .kpi').forEach(n=>n.classList.toggle('context-secondary-kpi',/Variedad|Edad|TCH.*Ant|Fecha.*cosecha/i.test(n.querySelector('.label')?.textContent||'')));
    host.querySelectorAll('#cronoPrintPanel [data-casur-geo-action]').forEach(n=>n.classList.add('premium-original-analysis'));

    host.querySelectorAll('[data-casur-export-kind]').forEach(actions=>{
      if(actions.dataset.contextReport||!actions.querySelector('.pdf,.image'))return;actions.dataset.contextReport='true';
      const menu=el('div','context-report-menu');menu.id='report-menu-'+Math.random().toString(36).slice(2);menu.setAttribute('popover','auto');
      [...actions.children].filter(n=>n.matches('button,a')&&!n.matches('[data-casur-geo-action]')).forEach(n=>menu.append(n));
      const open=button('Exportar',()=>{});open.className='context-report-trigger';open.onclick=null;open.setAttribute('popovertarget',menu.id);open.setAttribute('aria-label','Exportar · PDF o imagen PNG');open.title='Exportar · PDF o imagen PNG';open.insertAdjacentHTML('afterbegin',icon('pdf'));actions.append(open,menu);
      actions.querySelectorAll('[data-casur-geo-action]').forEach(n=>n.classList.add('premium-original-analysis'));
      menu.addEventListener('click',e=>{if(e.target.closest('button'))queueMicrotask(()=>{if(menu.matches(':popover-open'))menu.hidePopover();});},true);
    });
  }
  // UX13-B: lot history chart. Same engine model (buildHistoricalChartModel / groupHistoricalBySeason);
  // one detail panel under the chart instead of a floating tooltip plus a duplicated status block.
  function historicalProjection(lotId){
    const h=window.CASUR_HISTORICAL_ENGINE,rows=h.normalizeHistoricalRows([window.lotByCode(lotId)]),seasons=h.resolvePeriod(rows.map(r=>r.zafra),'all');
    const root=presentation(el('section','context-history ux13-lot-history'));let metric='tch',period='last5',selectedSeason=null;
    const controls=el('div','context-history-controls'),chart=el('div','context-history-chart');
    const label=z=>String(z).padStart(4,'0').replace(/(..)(..)/,'$1/$2');
    // Missing stays missing: «—» on screen and «sin dato» for assistive tech; zero is shown as 0.00.
    const value=(v,digits=2)=>v==null||!Number.isFinite(Number(v))?dash:fmt(v,digits);
    const spoken=(v,unit='')=>v==null||!Number.isFinite(Number(v))?'sin dato':fmt(v)+unit;
    const metrics=el('div','ux13-metric');metrics.setAttribute('role','group');metrics.setAttribute('aria-label','Métrica del gráfico');
    ['tch','katm'].forEach(key=>{const b=button(key.toUpperCase(),()=>{metric=key;render();});b.dataset.metric=key;metrics.append(b);});
    const table=button('Tabla histórica',()=>{
      const wrap=el('div','context-technical'),tableNode=el('table'),head=el('tr');['Zafra','TCH','KATM','Área ha','Toneladas','Edad'].forEach(t=>head.append(el('th','',t)));const thead=el('thead');thead.append(head);tableNode.append(thead);const body=el('tbody');h.groupHistoricalBySeason(rows).forEach(r=>{const tr=el('tr');[String(r.zafra).replace(/(..)(..)/,'$1/$2'),fmt(r.tch),fmt(r.katm),fmt(r.area),fmt(r.ton),fmt(r.edad)].forEach(v=>tr.append(el('td','',v)));body.append(tr);});tableNode.append(body);wrap.append(tableNode);openDrawer('Histórico completo · TCH/KATM',wrap);
    });table.className='ux13-table-action';table.insertAdjacentHTML('afterbegin',icon('table'));
    controls.append(metrics,chooseControl('Período',[['last3','Últimas 3'],['last5','Últimas 5'],['all','Todas']],period,v=>{period=v;render();}),table);
    const render=()=>{
      const model=h.buildHistoricalChartModel(rows,h.resolvePeriod(seasons,period),metric);root.dataset.model=JSON.stringify(model);const points=model.points.filter(p=>p.selected);chart.replaceChildren();
      metrics.querySelectorAll('[data-metric]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.metric===metric)));
      chart.append(el('h3','',metric==='tch'?'Rendimiento histórico · TCH':'Azúcar por tonelada de caña · KATM'));
      if(!model.points.length){chart.append(el('p','','Sin registros históricos para este lote.'));return;}
      if(!points.some(p=>p.zafra===selectedSeason))selectedSeason=([...points].reverse().find(p=>p.value!==null)||points[points.length-1])?.zafra??null;
      const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');const chartWidth=points.length>5?points.length*64+48:360;svg.setAttribute('viewBox','0 0 '+chartWidth+' 240');if(points.length>5)svg.style.minWidth=chartWidth+'px';svg.setAttribute('role','group');svg.setAttribute('aria-label','Histórico '+metric.toUpperCase()+' del lote '+lotId+'. Elegí una zafra para ver su detalle.');
      const node=(tag,attrs,text,parent=svg)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!=null)n.textContent=text;parent.append(n);return n;};
      const x=i=>34+i*(chartWidth-68)/Math.max(1,points.length-1),y=v=>190-(v-model.min)/(model.max-model.min||1)*140,color=metric==='katm'?'#2388b9':'#087d56';
      if(model.min!==null){[model.min,(model.min+model.max)/2,model.max].forEach(v=>{node('line',{x1:35,x2:chartWidth-20,y1:y(v),y2:y(v),stroke:'#dce8e6'});node('text',{x:0,y:y(v)+4,'font-size':12,fill:'#456975'},fmt(v,0));});}
      let previous=null;
      points.forEach((point,i)=>{if(point.value===null){previous=null;return;}if(previous&&point.zafra-previous.point.zafra===101)node('line',{x1:x(previous.i),y1:y(previous.point.value),x2:x(i),y2:y(point.value),stroke:color,'stroke-width':3});previous={point,i};});
      const groups=[];
      points.forEach((point,i)=>{
        const g=node('g',{class:'ux13-point',tabindex:0,role:'button','data-season':point.zafra,'aria-label':'Zafra '+label(point.zafra)+': '+metric.toUpperCase()+' '+spoken(point.value)});
        node('text',{x:x(i),y:220,'text-anchor':'middle','font-size':13,fill:'#244b56'},label(point.zafra),g);
        if(point.value===null)node('text',{x:x(i),y:200,'text-anchor':'middle','font-size':14,fill:'#5c7470'},dash,g);
        else{node('circle',{class:'ux13-ring',cx:x(i),cy:y(point.value),r:11,fill:'none',stroke:color,'stroke-width':2},null,g);node('circle',{cx:x(i),cy:y(point.value),r:6,fill:color,stroke:'white','stroke-width':2},null,g);node('text',{x:x(i),y:y(point.value)-16,'text-anchor':'middle','font-size':13,fill:'#173b46'},fmt(point.value),g);}
        node('rect',{x:x(i)-30,y:10,width:60,height:220,fill:'transparent'},null,g);
        const choose=focus=>{selectedSeason=point.zafra;paint();if(focus)g.focus();};
        g.addEventListener('click',()=>choose(false));
        g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(false);}else if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?groups.length-1:Math.max(0,Math.min(groups.length-1,i+(e.key==='ArrowRight'?1:-1)));groups[j].dispatchEvent(new Event('click'));groups[j].focus();}});
        groups.push(g);
      });
      const plot=el('div','context-history-plot');plot.append(svg);chart.append(plot);
      const detail=el('section','ux13-season-detail');detail.setAttribute('aria-live','polite');chart.append(detail);
      const missing=points.filter(p=>p.value===null);
      if(missing.length)chart.append(el('p','ux13-history-note','Sin '+metric.toUpperCase()+' en '+missing.map(p=>label(p.zafra)).join(', ')+'; la línea no se interpola.'));
      const paint=()=>{
        groups.forEach(g=>{const on=Number(g.dataset.season)===selectedSeason;g.classList.toggle('is-selected',on);g.setAttribute('aria-pressed',String(on));});
        const p=points.find(p=>p.zafra===selectedSeason);detail.replaceChildren();if(!p)return;
        detail.append(el('h4','','Zafra '+label(p.zafra)));const dl=el('dl','ux13-season-facts');
        [['area','Área (ha)',p.area],['tch','TCH',p.tch],['katm','KATM',p.katm],['ton','Toneladas (t)',p.ton],['edad','Edad (meses)',p.edad]].forEach(([key,name,v])=>{const item=el('div');item.dataset.fact=key;if(key===metric)item.classList.add('is-metric');const dd=el('dd','',value(v));if(dd.textContent===dash)dd.setAttribute('aria-label','sin dato');item.append(el('dt','',name),dd);dl.append(item);});
        detail.append(dl);
        const g=groups.find(g=>g.classList.contains('is-selected'));if(g&&plot.scrollWidth>plot.clientWidth){const r=g.getBoundingClientRect(),box=plot.getBoundingClientRect();if(r.left<box.left||r.right>box.right)plot.scrollLeft+=r.left-box.left-(box.width-r.width)/2;}
      };
      paint();
    };
    root.append(controls,chart);render();return root;
  }
  function installPremiumFicha(){
    const host=byId('cronoContent');let map=null,report=null;
    const refresh=()=>{
      const root=host.querySelector('#cronoPrintPanel'),layout=root?.querySelector('.single-suerte-layout');
      if(report!==root){map?.destroy();map=null;report=root;}
      if(!layout||root.dataset.premiumFicha)return;root.dataset.premiumFicha='true';
      const table=root.querySelector('.table-wrap'),originalChart=layout.querySelector('.crono-trend-card');if(!table)return;
      originalChart?.classList.add('premium-original-analysis');table.classList.add('premium-original-analysis');
      const labels=[...table.querySelectorAll('thead th')].map(n=>n.textContent.trim()),cells=[...table.querySelectorAll('tbody tr:first-child td')].map(n=>n.textContent.trim());
      const fields=labels.map((label,i)=>({label,value:cells[i]||'N/D'}));const chips=presentation(el('div','maestro-lot-attributes'));
      fields.filter(f=>/^(Zona|Tipo de riego|Variedad|Tenencia)$/.test(f.label)).forEach(f=>chips.append(el('span','',f.label+': '+f.value)));root.querySelector('.ficha-band > div')?.append(chips);const farm=window.CRONO_DATA.producers.find(p=>String(p.code)===String(byId('cronoProducerSelect').value));
      const lot=farm?.details.find(r=>String(r.codLote)===host.dataset.geoLotId);
      const heading=root.querySelector('.ficha-band h2');
      heading.textContent='Lote '+(lot?.suerte??host.dataset.geoLotId);
      heading.after(el('span','ux-lot-id',[farm?.name,'Código '+host.dataset.geoLotId].filter(Boolean).join(' · ')));
      root.querySelector('.ficha-band small')?.classList.add('premium-original-analysis');
      root.classList.add('premium-ficha-restored');
      const tabs=presentation(el('div','context-lot-tabs'));tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Consulta de lote');
      const history=historicalProjection(host.dataset.geoLotId),main=presentation(el('section','maestro-ficha-board premium-ficha-board'));history.classList.add('premium-ficha-history');
      const mapPanel=presentation(el('section','maestro-lot-map')),canvas=el('div','maestro-inline-map');canvas.id='maestroInlineMap';mapPanel.append(el('h3','','Ubicación del lote'),canvas,button('Ampliar mapa',()=>root.querySelector('[data-casur-geo-action]')?.click()));
      // Rótulos de la ficha: el estimado de la tabla original es el oficial, y la situación del lote se dice sin palabras del importador.
      const factName=label=>label.replace(/^Ton\. est\. /,'Toneladas oficiales ').replace(/^Estado maestro$/,'Situación'),factValue=(label,value)=>label!=='Estado maestro'?value:value.replace(/^Molienda · Estimado utilizable/,'Molienda').replace(/^Semilla · Fuera del universo de molienda/,'Semilla').replace(/^(.*?) · No participa(?: en molienda)?/,'$1: no entra a molienda').replace(/^Ausente del inventario actual · Solo referencia/,'No está en el inventario actual').replace(/Pendiente de estimado · Requiere revisión/,'Falta el estimado: revisar').replace(/Estimado cero · Requiere revisión/,'Estimado en cero: revisar').replace(/Estimado inválido · Requiere revisión/,'Estimado inválido: revisar').replace(/ · Clasificación\/destino por validar/,' · Clasificación por validar').replace(/ · Decisión operativa CASUR/,'');
      const technical=presentation(el('section','context-lot-technical')),dl=el('dl','context-technical-facts');
      fields.filter(f=>!/^(Suerte|Lote|Área|TCH|Zona|Tipo de riego|Variedad|Tenencia|Ton\.|Estado|Observaci)/i.test(f.label)).forEach(f=>{const pair=el('div');pair.append(el('dt','',factName(f.label)),el('dd','',factValue(f.label,f.value)));dl.append(pair);});technical.append(el('h3','','Información del lote'),dl,button('Ver todos los datos',()=>showOriginalTable(table)));
      const production=presentation(el('section','context-production'));production.append(button('Consultar histórico TCH/KATM',()=>show('history')));
      const panels={production,history,map:mapPanel,technical};technical.classList.add('premium-ficha-info');technical.append(production);
      const show=key=>{root.dataset.fichaPanel=key;Object.entries(panels).forEach(([k,p])=>{p.classList.remove('maestro-panel-inactive');});tabs.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.panel===key));b.tabIndex=b.dataset.panel===key?0:-1;});if(key==='map')requestAnimationFrame(()=>{window.dispatchEvent(new Event('resize'));map?.fitToData();});};
      [['history','Gráfico TCH/KATM'],['map','Ubicación'],['technical','Información']].forEach(([key,label])=>{const b=button(label,()=>show(key));b.dataset.panel=key;b.id='context-lot-tab-'+key;b.setAttribute('role','tab');b.setAttribute('aria-controls','context-lot-'+key);panels[key].id='context-lot-'+key;panels[key].setAttribute('role','tabpanel');panels[key].setAttribute('aria-labelledby',b.id);tabs.append(b);});
      tabs.addEventListener('keydown',e=>{const buttons=[...tabs.children],i=buttons.indexOf(document.activeElement);if(i<0||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const next=buttons[(i+(e.key==='ArrowRight'?1:2))%3];next.focus();next.click();});
      main.append(technical,history,mapPanel);layout.append(tabs,main);show('history');
      // Planning content uses exclusive facts, without repeating banner or KPI values.
      production.replaceChildren(el('dl','context-technical-facts'));fields.filter(f=>/Ton\.|Estado|Observaci/i.test(f.label)).forEach(f=>{const pair=el('div');pair.append(el('dt','',factName(f.label)),el('dd','',factValue(f.label,f.value)));production.firstChild.append(pair);});
      let factSignature='';const updateFacts=()=>{
        const headers=[...table.querySelectorAll('thead th')].map(n=>n.textContent.trim()),values=[...table.querySelectorAll('tbody tr:first-child td')].map(n=>n.textContent.trim()),signature=JSON.stringify([headers,values]);if(signature===factSignature)return;factSignature=signature;
        const facts=headers.map((label,i)=>({label,value:values[i]||'N/D'}));chips.replaceChildren();facts.filter(f=>/^(Zona|Tipo de riego|Variedad|Tenencia)$/.test(f.label)).forEach(f=>chips.append(el('span','',f.label+': '+f.value)));
        dl.replaceChildren();facts.filter(f=>!/^(Suerte|Lote|Área|TCH|Zona|Tipo de riego|Variedad|Tenencia|Ton\.|Estado|Observaci)/i.test(f.label)).forEach(f=>{const pair=el('div');pair.append(el('dt','',factName(f.label)),el('dd','',factValue(f.label,f.value)));dl.append(pair);});
        const planning=el('dl','context-technical-facts');facts.filter(f=>/Ton\.|Estado|Observaci/i.test(f.label)).forEach(f=>{const pair=el('div');pair.append(el('dt','',factName(f.label)),el('dd','',factValue(f.label,f.value)));planning.append(pair);});production.replaceChildren(planning);
      };new MutationObserver(updateFacts).observe(table,{childList:true,subtree:true,characterData:true});updateFacts();
      (async()=>{try{const feature=await window.CASUR_GEO_DATA.getLotGeometry(host.dataset.geoLotId);if(!canvas.isConnected)return;if(!feature){canvas.textContent='Este lote no tiene polígono en el mapa.';return;}map=window.createCasurMap(canvas,{ariaLabel:'Lote '+host.dataset.geoLotId});map.setLot(feature);}catch(e){console.warn('[Maestro] mapa del lote',e);if(canvas.isConnected)canvas.textContent='No se pudo abrir el mapa. Probá de nuevo con conexión.';}})();
    };new MutationObserver(refresh).observe(host,{childList:true,subtree:true});refresh();
  }

  function installGeneralPanels() {
    const host=byId('cronoContent');const refresh=()=>{
      const area=host.querySelector('.crono-area-analysis'),yields=host.querySelector('.crono-yield-analysis');if(!area||!yields||host.querySelector('[data-context="general"]'))return;
      area.classList.add('premium-original-analysis');yields.classList.add('premium-original-analysis');
      const explorer=contextualExplorer(window.CRONO_DATA.producers.flatMap(p=>p.details),'general');area.before(explorer);
    };new MutationObserver(refresh).observe(host,{childList:true,subtree:true});refresh();
  }

  // UX13 P1: the original inline onblur of #cronoQ/#q schedules an anonymous hide 180 ms later. After
  // picking a suggestion (which blurs the input) a stale timer closed the list the user had just reopened
  // by typing. Same delay (so clicks on suggestions still land), but each blur gets an identity that
  // focus/typing cancels, and it never hides while focus is back on the input or inside the list.
  function guardSuggestionBlur(input,box,hideName){
    if(!input||!box||input.dataset.ux13BlurGuard)return;input.dataset.ux13BlurGuard='true';
    let blurToken=0;const cancelBlur=()=>{blurToken++;};
    const scheduleHide=()=>{const token=++blurToken;setTimeout(()=>{if(token!==blurToken)return;const active=document.activeElement;if(active===input||box.contains(active))return;window[hideName]?.();},180);};
    input.onblur=scheduleHide;box.addEventListener('focusout',scheduleHide);box.addEventListener('focusin',cancelBlur);
    input.addEventListener('focus',cancelBlur,true);input.addEventListener('input',cancelBlur,true);
  }
  // UX13-B: presentation adapter for the Histórico ficha (farm and lot share the original renderer).
  // Original nodes, handlers, HISTORICAL_PERIOD_STATE and exporters stay authoritative: controls added
  // here are export-excluded and only call the original actions; report nodes are never moved.
  let historicoCompareOpen=null,historicoMoreOpen=false;
  function installHistoricoUx13(){
    const host=byId('fichaContent'),selector=byId('producerSelect');if(!host)return;
    guardSuggestionBlur(byId('q'),byId('searchSuggestions'),'hideSearchSuggestions');
    if(selector){selector.classList.add('ux13-internal-select');selector.tabIndex=-1;selector.setAttribute('aria-hidden','true');}
    const kpiKind=text=>/^Área/i.test(text)?'area':/^TCH ponderado/i.test(text)?'tch':/^KATM/i.test(text)?'katm':/^Edad/i.test(text)?'edad':'secondary';
    // Formula captions move to «¿Cómo se calculan?»; captions that qualify validity or scope stay visible.
    const ornamental=/^(Toneladas ÷ área|Ponderado por toneladas|Ponderada por área válida|Suma de l[ao]s (?:suertes|lotes)|lotId únicos|Cosechada en la zafra)$/i;
    // UX13-C: one discrete «i» only where the figure needs precision (no visible documentation links).
    const info=(label,lines)=>{const id='ux13-info-'+Math.random().toString(36).slice(2),wrap=presentation(el('span','ux13-info-wrap')),trigger=el('button','ux13-info'),pop=presentation(el('div','maestro-help ux13-help'));trigger.type='button';trigger.append(el('span','','i'));trigger.setAttribute('popovertarget',id);trigger.setAttribute('aria-label',label);pop.id=id;pop.setAttribute('popover','');pop.append(...lines.map(t=>el('p','',t)));const close=el('button','','Cerrar');close.type='button';close.setAttribute('popovertarget',id);close.setAttribute('popovertargetaction','hide');pop.append(close);wrap.append(trigger,pop);return wrap;};
    // Screen labels are a presentation layer: the original label/value/caption stay in the DOM for exports.
    const relabel=(k,label,value)=>{k.dataset.ux13Relabel='true';const name=presentation(el('span','ux13-kpi-label',label));k.prepend(name);if(value!=null)(k.querySelector('strong')||name).after(presentation(el('strong','ux13-kpi-value',value)));return name;};
    const refresh=()=>{
      // Institutional date format (DD-MMM-AAAA) for the report timestamp built by the original renderer
      // («Consulta: 23/11/2026, 10:42 a. m.»); it is also what PDF/PNG print.
      host.querySelectorAll('.print-meta span').forEach(n=>{const m=n.textContent.match(/^Consulta: (\d{2})\/(\d{2})\/(\d{4}),?\s*(.*)$/);if(m)n.textContent='Consulta: '+window.CASUR_CRONO_PARTICIPATION.formatDate(`${m[3]}-${m[2]}-${m[1]}`)+(m[4]?' · '+m[4]:'');});
      const panel=host.querySelector('#printPanel');if(!panel)return;
      // Hero: one «Exportar» (original PDF/PNG buttons inside) and a compact GIS map action.
      installReportMenus(host);
      // H1: the band keeps only «Exportar». GIS is reached from a compact card after the TCH chart,
      // which activates the original map button (same handler, lazy loading and layer).
      const map=panel.querySelector('.ficha-band [data-casur-geo-action]'),chartBlock=panel.querySelector('.historical-chart-card')?.parentElement;
      if(map&&chartBlock&&!panel.querySelector('.ux13-map-card')){
        const card=presentation(button('',()=>map.click()));card.className='ux13-map-card no-print export-excluded';card.setAttribute('aria-label',map.getAttribute('aria-label')||'Abrir mapa');
        const glyph=el('span','ux13-map-icon');glyph.innerHTML=icon('map');const copy=el('span','ux13-map-copy');copy.append(el('b','','Mapa'),el('small','',map.querySelector('.copy small')?.textContent.trim()||''));card.append(glyph,copy,el('span','ux13-map-arrow','→'));
        (panel.querySelector('#historicalDrilldownMount')||chartBlock).after(card);
      }
      panel.querySelectorAll('.historical-drilldown-kpi small').forEach(n=>n.classList.toggle('ux13-ornamental',ornamental.test(n.textContent.trim())));
      const card=panel.querySelector('.historical-period-card');
      if(card&&!card.querySelector('.ux13-period')){
        const presets=[...card.querySelectorAll('.historical-period-preset')],summary=card.querySelector('.historical-period-summary');
        const row=presentation(el('div','ux13-period')),field=el('label','ux13-period-field','Período'),select=el('select');select.setAttribute('aria-label','Período histórico');
        presets.forEach((b,i)=>{const o=el('option','',b.textContent.trim());o.value=String(i);if(b.getAttribute('aria-pressed')==='true')o.selected=true;select.append(o);});
        select.onchange=()=>presets[Number(select.value)]?.click();field.append(select);
        const rawRange=summary?.querySelector('strong')?.textContent.trim()||'',seasonsIn=rawRange.match(/\d{2}\/\d{2}/g)||[],consecutive=seasonsIn.length>2&&seasonsIn.every((z,i)=>!i||Number(z.slice(0,2))===Number(seasonsIn[i-1].slice(0,2))+1),range=consecutive?seasonsIn[0]+'–'+seasonsIn[seasonsIn.length-1]:rawRange,scope=(summary?.querySelector('small')?.innerHTML.split(/<br\s*\/?>/i)[0]||'').replace(/<[^>]+>/g,'').trim();
        const meta=el('div','ux13-period-meta');meta.append(el('strong','ux13-period-range',range),el('small','',scope));row.append(field,meta);card.prepend(row);
      }
      const kpis=panel.querySelector('.historical-agronomic-kpis');
      if(kpis&&!kpis.querySelector('.ux13-more')){
        kpis.classList.add('ux13-kpis');
        kpis.querySelectorAll(':scope > .kpi').forEach(k=>{const label=k.querySelector('.label')?.textContent.trim()||'',kind=kpiKind(label);k.dataset.ux13Kpi=kind;const caption=k.querySelector('em');if(caption)caption.classList.toggle('ux13-ornamental',ornamental.test(caption.textContent.trim()));
          // H2: the area KPI is an area per season (ha/zafra), never the period total.
          if(kind==='area'){const raw=k.querySelector('strong')?.textContent.trim()||'',value=raw.replace(/\s*ha\/zafra$/i,' ha'),note=caption?.textContent.trim()||'',several=/acumulado/i.test(note);relabel(k,'Área por zafra',value).append(info('Detalle de área por zafra',[several?'Promedio del área cosechada en cada zafra del período.':'Área cosechada en la zafra seleccionada.',...(several?[note]:[])]));}
          if(kind==='edad')relabel(k,'Edad');});
        // H5: secondary indicators collapse like «Comparar TCH» (closed by default; choice kept across periods).
        const more=presentation(el('details','ux13-more')),n=kpis.querySelectorAll(':scope > [data-ux13-kpi=secondary]').length;
        more.append(el('summary','','Otros indicadores'));more.querySelector('summary').append(el('small','',String(n)));
        more.open=historicoMoreOpen;more.addEventListener('toggle',()=>{historicoMoreOpen=more.open;});more.querySelector('summary').addEventListener('click',()=>{historicoMoreOpen=!more.open;});
        kpis.append(more);
      }
      const title=panel.querySelector('.historical-comparison-title'),grid=panel.querySelector('.delta-grid');
      if(title&&grid&&!panel.querySelector('.ux13-compare')){
        const details=presentation(el('details','ux13-compare')),n=grid.querySelectorAll('.delta').length;
        details.append(el('summary','','Comparar TCH'));details.querySelector('summary').append(el('small','',n+' comparadores · mismas zafras del período'));
        details.open=historicoCompareOpen??innerWidth>=768;details.addEventListener('toggle',()=>{historicoCompareOpen=details.open;});
        // «toggle» is async: record the choice on activation too, so an immediate period change keeps it.
        details.querySelector('summary').addEventListener('click',()=>{historicoCompareOpen=!details.open;});
        title.before(details);
      }
    };
    new MutationObserver(refresh).observe(host,{childList:true,subtree:true});refresh();
  }

  // UX13-C (Z9): Zona KPI presentation. Figures come from the original zone renderer, which reads the same
  // effective window.CRONO_DATA as Cronológico General. Only first-level noise is hidden on screen.
  function installZonaUx13(){
    const host=byId('cronoZoneContent'),select=byId('cronoZoneSelect');if(!host)return;
    const ornamental=/^(Referencia · área activa|Área estimada × TCH|Ponderado por área|Cronológico)$/i;
    // Coverage is hidden only when complete (N/N molienda · 100 % área); partial coverage stays visible.
    const complete=t=>{const m=t.match(/^([\d,]+)\/([\d,]+) molienda · ([\d.,]+)% área$/);return !!m&&m[1]===m[2]&&Number(m[3].replace(/,/g,''))===100;};
    const refresh=()=>{
      const kpis=host.querySelector('.kpis');
      if(kpis&&!kpis.dataset.ux13){kpis.dataset.ux13='true';kpis.classList.add('ux13-zone-kpis');
        kpis.querySelectorAll(':scope > .kpi').forEach(k=>{const label=k.querySelector('.label')?.textContent.trim()||'',em=k.querySelector('em'),note=em?.textContent.trim()||'';
          if(/^(Suertes activas|Suertes|Lotes activos|Lotes|Haciendas)$/i.test(label))k.dataset.ux13Secondary='true';
          if(em&&(ornamental.test(note)||complete(note)||note===select?.value))em.classList.add('ux13-ornamental');
          if(/^TCH estimado/i.test(label)&&em&&!complete(note))k.dataset.ux13Coverage='partial';});}
      host.querySelectorAll('.crono-box > small').forEach(n=>{if(/^(Participación sobre .+\.|El porcentaje indica la participación en el área total CASUR\.)$/.test(n.textContent.trim()))n.classList.add('ux13-ornamental');});
    };
    new MutationObserver(refresh).observe(host,{childList:true,subtree:true});refresh();
    // Pre-existing gap: an open zone view was not repainted when the effective generation changed.
    document.addEventListener('casur-crono-effective-change',()=>{if(host.childElementCount)queueMicrotask(()=>window.selectCronoZone?.(select?.value||''));});
  }

  // UX14 (#66): Análisis por Zona. Presentation over the official engines only:
  // Z26/27 figures come from CASUR_CRONO_PARTICIPATION.summary() applied to each system subset,
  // Z25/26 from APP_DATA.lotCompact (tons / harvested area, Maquila excluded). No data writes.
  // Tipo de riego: the original source category (Gravedad, Goteo, Aspersion, Mini-Aspersion, Pivote, Ventana, Secano…),
  // never regrouped into artificial systems. Empty values are reported as «Sin dato».
  const riegoOf=v=>String(v??'').trim()||'Sin dato';
  const RIEGO_COLORS={Gravedad:'#1F4E5C',Goteo:'#3491b7',Aspersion:'#5B8E7D','Mini-Aspersion':'#8FB8A8',Pivote:'#7C6A9E',Ventana:'#86A0AA',Secano:'#D4B35F'};
  const riegoColor=k=>k==='Total'?'#576579':RIEGO_COLORS[k]||'#C9CED4';
  const byValueDesc=values=>Object.keys(values).filter(k=>values[k]>0).sort((a,b)=>values[b]-values[a]||a.localeCompare(b,'es'));
  // Colour swatch that survives the zone exporter (it keeps inline styles only on .ux14-stack / .ux14-bar spans).
  const swatch=(c,w=10)=>{const s=el('span','ux14-stack ux14-swatch-stack'),i=el('span');i.style.width=w+'px';i.style.background=c;s.append(i);return s;};
  const zoneNumber=z=>String(z||'').match(/^\s*(\d+)/)?.[1]||null;
  const zoneScope=window.CASUR_ZONE_SCOPE={zone:'',system:'Total'};
  function zoneData(){
    const rows=(window.CRONO_DATA?.producers||[]).flatMap(p=>p.details||[]),lots=window.APP_DATA?.lotCompact||[];
    const latest=Math.max(0,...lots.flatMap(l=>(l[11]||[]).map(s=>s[0])));
    const histZones=[...new Set(lots.map(l=>l[2]).filter(z=>z&&!/MAQUILA/i.test(z)))];
    return {rows,lots,latest,histZones};
  }
  function cronoSubset(data,zone,system,farm){return data.rows.filter(r=>window.CASUR_AMBITO.has(r.zona,zone)&&(!farm||String(r.code)===String(farm))&&(system==='Total'||riegoOf(r.tipoRiego)===system));}
  function histFigures(data,zone,system,farm){
    const num=zoneNumber(zone),group=zone==='CASUR';let area=0,tons=0,lots=0;
    data.lots.forEach(l=>{if(/MAQUILA/i.test(l[2]||''))return;if(group?window.CASUR_AMBITO.of(l[2])!=='casur':zone&&zoneNumber(l[2])!==num)return;if(farm&&String(l[8])!==String(farm))return;if(system!=='Total'&&riegoOf(l[4])!==system)return;
      const s=(l[11]||[]).find(x=>x[0]===data.latest);if(s&&s[1]>0){area+=s[1];tons+=s[2];lots++;}});
    return {area,tons,lots,tch:area?tons/area:null};
  }
  function cronoFigures(rows,ref='octubre',scope=OWN){
    if(!rows.length)return {inventoryArea:0,activeLots:0,millingArea:0,estimateArea:0,estimateTons:null,estimateTch:null,lots:0};
    // Área activa uses the official participation rule (same as «Área activa por zona»), not inventoryArea,
    // which still counts the source area of non-participating rows such as Investigación.
    const s=ref==='octubre'?engine().summary(rows):refSummary(rows,ref,scope),active=rows.filter(r=>activeAreaOf(r)>0);
    return {...s,inventoryArea:active.reduce((n,r)=>n+activeAreaOf(r),0),activeLots:active.length,lots:rows.length};
  }
  const seasonLabel=z=>z?'Z'+String(z).padStart(4,'0').replace(/(..)(..)/,'$1/$2'):'Z—';
  let ux14Tip=0;
  function infoTip(text){const id='ux14-tip-'+(++ux14Tip),b=el('button','ux14-info','i'),pop=presentation(el('div','maestro-help ux14-tip'));b.type='button';b.setAttribute('aria-label','Información');b.setAttribute('popovertarget',id);pop.id=id;pop.setAttribute('popover','');pop.append(el('p','',text));const w=el('span','ux14-info-wrap');w.append(b,pop);return w;}
  // Shared UX14 presentation pieces (Cronológico and Histórico de Zona).
  const ux14Break=n=>{n.dataset.pdfBreak='';return n;};
  const ux14Kpi=(label,value,unit,note,tip,cls='')=>{const k=el('div','ux14-kpi '+cls),l=el('span','ux14-kpi-label',label);if(tip)l.append(infoTip(tip));const v=el('strong','',value);v.append(el('small','',unit));k.append(l,v);if(note)k.append(el('em','',note));return k;};
  const ux14Composition=(title,values,unit,digits)=>{const keys=byValueDesc(values),total=keys.reduce((n,s)=>n+values[s],0),f=ux14Break(el('figure','ux14-card ux14-composition')),cap=el('figcaption','',title);cap.append(el('small','',fmt(total,digits)+' '+unit));f.append(cap);
    const stack=el('div','ux14-stack');keys.forEach(s=>{const p=el('span');p.dataset.riego=s;p.style.flex=String(values[s]);p.style.background=riegoColor(s);stack.append(p);});f.append(stack);
    const list=el('ul','');keys.forEach(s=>{const li=el('li','');li.dataset.riego=s;li.append(swatch(riegoColor(s)),el('span','',s),el('b','',fmt(values[s],digits)),el('small','',fmt(total?values[s]/total*100:0,1)+' %'));list.append(li);});f.append(list);return f;};
  // UX15-R: direct comparison of executed (Histórico) vs estimated (official AD/AE) TCH. Colours travel as inline
  // styles on .ux14-bar spans, the only inline styles the zone exporter keeps.
  const UX_EXE='#576579',UX_EST='#3491b7',UX_HIST='#86A0AA';
  // series: [[key,label,colour],[key,label,colour]]; the Δ shown on the second bar is (second − first).
  const ux14Compare=(title,scope,cats,series)=>{const f=ux14Break(el('figure','ux14-card ux14-bars ux14-compare')),cap=el('figcaption','',title);if(scope)cap.append(el('small','ux14-scope',scope));f.append(cap);
    const leg=el('div','ux14-legend');series.forEach(([,l,c])=>{const k=el('div','ux14-bar ux14-key'),sw=el('span');sw.style.width='14px';sw.style.background=c;k.append(sw,el('em','',l));leg.append(k);});f.append(leg);
    const max=Math.max(100,...cats.flatMap(([,v])=>series.map(x=>v[x[0]])).filter(Number.isFinite));
    cats.forEach(([name,v])=>{const g=el('div','ux14-group');g.dataset.group=name;g.append(el('b','',name));
      series.forEach(([k,l,c],i)=>{const x=v[k],first=v[series[0][0]],row=el('div','ux14-bar'),fill=el('span');fill.dataset.series=k;fill.style.background=c;fill.style.width=(x>0?Math.min(100,x/max*100):0)+'%';
        const d=i>0&&Number.isFinite(first)&&Number.isFinite(x)?x-first:null;row.append(fill,el('em','',(x==null?dash:fmt(x))+(d==null?'':' · Δ '+(d>=0?'+':'')+fmt(d))));row.setAttribute('aria-label',name+' · '+l+': '+(x==null?'sin dato':fmt(x)));g.append(row);});f.append(g);});return f;};
  /* Tabla de comparación que se lee igual en teléfono y en computadora: las columnas que se comparan (estimado, real y su diferencia) quedan
     siempre alineadas con su encabezado; las demás pasan, en teléfono, a un renglón gris debajo del nombre. */
  const asMatrix=(table,wide,subOf)=>{table.classList.add('ux-matrix');const mark=tr=>{[...tr.children].forEach((c,i)=>c.classList.toggle('ux-wide',wide.includes(i)));};
    [...table.querySelectorAll('thead tr')].forEach(mark);[...table.querySelectorAll('tbody tr,tfoot tr')].forEach(tr=>{mark(tr);if(tr.classList.contains('ux14-hist-only'))return;const name=tr.children[wide.includes(0)?1:0];if(!name.querySelector('.ux-sub'))name.append(el('small','ux-sub',subOf([...tr.children].map(c=>c.textContent.trim()))));});return table;};
  // Contextual return: after opening a farm from Zonas, a chip at the top of the target view returns to the
  // same zone and tab (state lives in the zone selects and CASUR_ZONE_SCOPE).
  function ux14Return(sectionId,label,tab){
    document.querySelectorAll('.ux14-return').forEach(n=>n.remove());const target=byId(sectionId);if(!target)return;
    const chip=presentation(button('← Volver a '+label,()=>{chip.remove();activate('zonas');document.querySelector('#zoneMainSection .ux09-section-tabs button[data-target="'+tab+'"]')?.click();}));chip.className='ux14-return';target.prepend(chip);
  }
  // Same formula as the Cronológico zone «Edad pond.» indicator (index.html, cronological IIFE):
  // base = later of last cut and sowing (fallback fBase), renewal without sowing = 0, weighted by r.area.
  function ux14Age(rows){
    const iso=v=>{if(!v)return null;const d=new Date(String(v)+'T00:00:00');return Number.isNaN(d.getTime())?null:d;};
    const now0=new Date(),now=new Date(now0.getFullYear(),now0.getMonth(),now0.getDate());let n=0,d=0;
    (rows||[]).forEach(r=>{const a=Number(r.area)||0,c=iso(r.fUltCte),s=iso(r.fSiembra),f=iso(r.fBase),base=c&&s?(s>c?s:c):(s||c||f);
      const m=r.renovacion&&!r.fSiembra?0:base?Math.max(0,(now-base)/86400000/30.4375):null;if(a>0&&m!==null){n+=a*m;d+=a;}});
    return d?n/d:null;
  }
  // UX14-C: report header (print-only) with the institutional logo as data URI (foreignObject renders
  // only inline images), zone and dates read from the official metadata.
  let ux14Logo='';const ux14LogoReady=fetch('assets/negocios-de-cana.webp').then(r=>r.ok?r.blob():null).then(b=>b?new Promise(ok=>{const fr=new FileReader();fr.onload=()=>ok(fr.result);fr.onerror=()=>ok('');fr.readAsDataURL(new Blob([b],{type:'image/webp'}));}):'').then(u=>{ux14Logo=u||'';return ux14Logo;}).catch(()=>'');
  function ux14ReportHeader(title,subjectText,lines){
    const h=el('div','print-header ux14-report-header');if(ux14Logo){const img=el('img');img.src=ux14Logo;img.alt='Negocios de Caña CASUR';h.append(img);}
    const body=el('div',''),meta=el('div','print-meta');meta.append(el('strong','',subjectText));lines.filter(Boolean).forEach(t=>meta.append(el('span','',t)));
    const now=new Date(),fmtDate=window.CASUR_CRONO_PARTICIPATION?.formatDate;meta.append(el('span','','Consulta: '+(fmtDate?fmtDate(now.toLocaleDateString('sv-SE')):now.toLocaleDateString('sv-SE'))+' · '+now.toLocaleTimeString('es-NI',{hour:'2-digit',minute:'2-digit'})));
    body.append(el('h2','',title),meta);h.append(body);return h;
  }
  function ux14ExportSlot(kind,root){
    const slot=presentation(el('div','ux14-export'));slot.dataset.ux14ExportSlot=kind;
    // The export engine (index.html, UX14-C) injects its PDF/PNG group here; the context menu wraps it.
    new MutationObserver(()=>{if(slot.querySelector('[data-casur-export-kind]'))installReportMenus(root);}).observe(slot,{childList:true});return slot;
  }
  function ux14Strip(items){const s=ux14Break(el('div','ux14-strip'));items.filter(Boolean).forEach(([label,value,tip])=>{const i=el('span','ux14-strip-item');i.append(el('span','',label),el('b','',value));if(tip)i.append(infoTip(tip));s.append(i);});return s;}
  function ux14Lines(title,seasons,series,unit,note){
    const f=ux14Break(el('figure','ux14-card ux14-lines')),cap=el('figcaption','',title);if(note)cap.append(infoTip(note));f.append(cap);
    const vals=series.flatMap(s=>s.values).filter(v=>Number.isFinite(v));if(!vals.length){f.append(el('p','ux14-meta','Sin datos para el ámbito seleccionado.'));return f;}
    const lo0=Math.min(...vals),hi0=Math.max(...vals),pad=(hi0-lo0)*0.12||Math.abs(hi0)*0.1||1,lo=Math.max(0,lo0-pad),hi=hi0+pad;
    // En teléfono el dibujo se arma a su ancho real: reducir uno de escritorio dejaba los ejes ilegibles.
    const W=innerWidth<700?Math.max(260,innerWidth-64):640,H=W<640?200:220,l=W<640?34:48,r=18,t=12,b=28,every=Math.ceil(seasons.length*40/(W-l-r)),X=i=>l+(seasons.length>1?i*(W-l-r)/(seasons.length-1):(W-l-r)/2),Y=v=>t+(hi-v)*(H-t-b)/(hi-lo||1);
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 ${W} ${H}`);svg.setAttribute('role','img');svg.setAttribute('aria-label',title);
    const add=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!=null)n.textContent=text;svg.append(n);return n;};
    for(let k=0;k<=4;k++){const v=lo+(hi-lo)*k/4;add('line',{x1:l,x2:W-r,y1:Y(v),y2:Y(v),class:'ux14-grid-line'});add('text',{x:l-6,y:Y(v)+4,'text-anchor':'end',class:'ux14-axis'},fmt(v,unit==='ha'||unit==='t'?0:0));}
    seasons.forEach((z,i)=>(seasons.length-1-i)%every===0&&add('text',{x:X(i),y:H-8,'text-anchor':'middle',class:'ux14-axis'},String(z).padStart(4,'0').replace(/(..)(..)/,'$1/$2')));
    series.forEach(sr=>{const pts=sr.values.map((v,i)=>Number.isFinite(v)?`${X(i).toFixed(1)},${Y(v).toFixed(1)}`:null);let d='';pts.forEach((p,i)=>{if(p)d+=(d&&pts[i-1]?' L':' M')+p;});
      add('path',{d:d.trim(),class:'ux14-line','data-series':sr.name,stroke:riegoColor(sr.name)});sr.values.forEach((v,i)=>{if(Number.isFinite(v)){const c=add('circle',{cx:X(i),cy:Y(v),r:3,class:'ux14-dot','data-series':sr.name,fill:riegoColor(sr.name)});const tt=document.createElementNS(ns,'title');tt.textContent=sr.name+' · '+seasonLabel(seasons[i])+': '+fmt(v)+' '+unit;c.append(tt);}});});
    const leg=el('div','ux14-legend');series.forEach(sr=>{const sw=swatch(riegoColor(sr.name),sr.name==='Total'?7:18);if(sr.name==='Total'){const dash2=el('span');dash2.style.width='7px';dash2.style.background=riegoColor('Total');sw.append(dash2);}sw.classList.add('ux14-line-swatch');sw.dataset.series=sr.name;const last=[...sr.values].reverse().find(v=>Number.isFinite(v));leg.append(sw,el('span','',sr.name+(last!=null?' '+fmt(last):'')));});
    const wrap=el('div','ux14-svg');wrap.append(svg);f.append(leg,wrap);return f;
  }
  const ux14Exports={};
  // Cambió la referencia del estimado (o llegaron el plan y el reestimado): se vuelven a dibujar las vistas que la usan. No toca datos ni selección.
  document.addEventListener('casur-estimate-view',()=>{refreshSummary();document.querySelectorAll('.context-explorer').forEach(b=>b.refresh?.());ux14Exports.zona?.schedule();});
  /* Las zonas del selector son las del documento original. Acá se agregan los ámbitos: la opción vacía es Todo CASUR y «CASUR», las zonas 1,
     2 y 3. Para dibujar CASUR se le pasan al mismo visor original solo los lotes de esas zonas; los datos no cambian. */
  function installAmbitos(){
    const pick=byId('cronoZoneSelect'),draw=window.selectCronoZone;
    if(pick&&draw){
      let last='';const label=()=>{const first=pick.options[0];if(!first||pick.options.length<2)return;if(first.textContent!=='Todo CASUR · zonas 1, 2, 3 y 5')first.textContent='Todo CASUR · zonas 1, 2, 3 y 5';
        let o=[...pick.options].find(x=>x.value==='CASUR');if(!o){o=el('option');o.value='CASUR';}if(o.textContent!=='CASUR · zonas 1, 2 y 3')o.textContent='CASUR · zonas 1, 2 y 3';if(pick.options[1]!==o)first.after(o);if(last&&pick.value!==last&&[...pick.options].some(x=>x.value===last))pick.value=last;};
      window.selectCronoZone=zone=>{last=zone||'';if(zone==='CASUR'){const keep=window.__CRONO_ZONE_ROWS;
          window.__CRONO_ZONE_ROWS=(window.CRONO_DATA?.producers||[]).flatMap(p=>(p.details||[]).filter(r=>window.CASUR_AMBITO.of(r.zona||p.zone)==='casur').map(r=>({...r,zona:'CASUR',producerCode:String(p.code||r.code||''),producerName:p.name||r.name||'',producerZone:'CASUR',producerTenencia:p.tenencia||r.tenencia||'',producerDestino:p.destino||r.destino||''})));
          try{draw('CASUR');}finally{window.__CRONO_ZONE_ROWS=keep||null;}}else draw(zone);label();pick.value=last;};
      window.renderSelectedCronoZone=()=>window.selectCronoZone(pick.value);new MutationObserver(label).observe(pick,{childList:true});label();
    }
    const old=byId('zoneSelect'),show=window.selectZone;
    if(old&&show){const label=()=>{if(old.options.length<2||[...old.options].some(x=>x.value==='CASUR'))return;if(old.options[0])old.options[0].textContent='Todas las zonas';const o=el('option','','CASUR · zonas 1, 2 y 3');o.value='CASUR';old.options[0].after(o);};
      // El visor original del Histórico no conoce el ámbito: muestra el resumen de todas las zonas, que queda oculto mientras se ve CASUR.
      window.selectZone=zone=>{show(zone==='CASUR'?'':zone);byId('zoneAnalysisSection')?.classList.toggle('ux-ambito-view',zone==='CASUR');if(zone==='CASUR')old.value='CASUR';};const back=window.resetZoneHistoricoSummary;if(back)window.resetZoneHistoricoSummary=()=>{back();byId('zoneAnalysisSection')?.classList.remove('ux-ambito-view');};
      new MutationObserver(label).observe(old,{childList:true});label();}
  }
  function installZonaUx14(){
    installAmbitos();
    const section=byId('cronoZoneSection'),host=byId('cronoZoneContent'),select=byId('cronoZoneSelect');if(!section||!host||!select)return;
    const root=el('section','ux14-zone');root.dataset.ux14='true';host.before(root);let farmSort='area';
    // UX14-B: the UX13 zone KPI row and the «Haciendas con mayor área» table are superseded (their unique facts
    // moved to the strip and the farm table); the agronomic composition grids below stay visible.
    const detailTitle=el('h4','ux14-detail-title','Composición agronómica de la zona');host.before(detailTitle);section.classList.add('ux14-on');
    const meta=()=>window.CRONO_DATA?.meta||{},date=iso=>window.CASUR_CRONO_PARTICIPATION?.formatDate?.(iso)||iso||'N/D';
    const openZone=z=>{select.value=z;window.selectCronoZone?.(z);};
    const openFarm=code=>{const z=select.value;activate('cronologico');window.renderCronoProducer?.(String(code));ux14Return('cronoSection',z?window.CASUR_AMBITO.name(z):'Zonas','cronoZoneSection');};
    // Estimados keeps the zone as a real scope, so its figures equal the zone panel.
    const openEstimates=z=>{const scope=!z?[]:z==='CASUR'?[{field:'ambito',key:AMBITO_NAME.casur}]:[{field:'zona',key:z}];
      explorerStates.set('general',{objective:'estimate',dimension:z&&z!=='CASUR'?'variedad':'zona',secondary:'zona',scope,mode:'general'});activate('cronologico');window.renderCronoHome?.();};
    const openHistory=z=>{const tab=[...document.querySelectorAll('#zoneMainSection .ux09-section-tabs button')].find(b=>b.dataset.target==='zoneAnalysisSection');tab?.click();const hs=byId('zoneSelect');const opt=z==='CASUR'?{value:z}:z?[...(hs?.options||[])].find(o=>o.value&&zoneNumber(o.value)===zoneNumber(z)):null;if(hs){hs.value=opt?opt.value:'';window.selectZone?.(hs.value);}byId('zoneAnalysisSection')?.scrollIntoView({block:'start',behavior:'instant'});};
    const openAnalysis=()=>{activate('analisis');};
    const render=()=>{
      const data=zoneData();if(!data.rows.length){root.replaceChildren();return;}
      const zone=select.value||'',m=meta(),est=seasonLabel(String(m.estimateSeason||'').replace('/','')),exe=seasonLabel(data.latest);
      // En pantalla, la referencia elegida (la oficial por defecto). El informe lee este panel siempre con la oficial y agrega él mismo las alternativas que se marquen.
      const ref=root.dataset.ux14Export==='all'?'octubre':viewRef('zona'),own=ref==='diciembre',alt=ref!=='octubre',A=window.CASUR_AMBITO,note=window.CASUR_ESTIMATE_PERIOD?.caption?.(ref)||'';root.dataset.reference=ref;
      const sys='Total',rows=cronoSubset(data,zone,sys),c=cronoFigures(rows,ref,{farms:null,zone}),h=histFigures(data,zone,sys);
      const types=byValueDesc(Object.fromEntries([...new Set(rows.map(r=>riegoOf(r.tipoRiego)))].map(t=>[t,cronoFigures(cronoSubset(data,zone,t)).inventoryArea])));
      zoneScope.zone=zone;root.dataset.zone=zone;root.replaceChildren();
      detailTitle.textContent=zone?'Composición agronómica · '+A.name(zone):'Indicadores por zona';
      // Legacy boxes whose facts are now in the zone table, the executed-vs-estimated chart or the tipo de riego composition.
      host.querySelectorAll('.crono-box > h3').forEach(h3=>h3.parentElement.classList.toggle('ux14-superseded',/^(TCH estimado .* por zona|Área por riego)$/.test(h3.textContent.trim())));
      root.append(ux14ReportHeader('Análisis por Zona · Cronológico',A.title(zone),[window.CASUR_ESTIMATE_PERIOD?.text?.()||'']));
      const head=el('div','ux14-head'),title=el('div','ux14-title');title.append(el('h3','',A.title(zone)));
      if(zone){const all=presentation(button('← Todo CASUR',()=>openZone('')));all.className='ux14-all';title.append(all);}
      head.append(title,ux14ExportSlot('zona',root));root.append(head);
      const kpis=ux14Break(el('div','ux14-kpis'));
      kpis.append(ux14Kpi('Ton. estimadas '+est,fmt(c.estimateTons,0),'t',c.estimateLots?fmt(c.estimateLots,0)+' lotes · '+fmt(c.estimateArea)+' ha':REF_NONE[ref],'','ux14-est ux14-main'),
        ux14Kpi('TCH estimado '+est,fmt(c.estimateTch),'t/ha',c.estimateLots?note:REF_NONE[ref],window.CASUR_ESTIMATE_PERIOD?.origin?.(ref)||'','ux14-est'),
        ux14Kpi('TCH '+exe,fmt(h.tch),'t/ha','ejecutado','Toneladas ÷ área cosechada en '+exe.slice(1)+', sin maquila. Puede diferir levemente de la pestaña Histórico.','ux14-hist'),
        ux14Kpi('Área activa',fmt(c.inventoryArea),'ha',fmt(c.activeLots,0)+' lotes activos',''));
      root.append(kpis);
      const active=rows.filter(r=>activeAreaOf(r)>0),low=rows.reduce((n,r)=>{const e=refLot(r,ref);return n+(e&&e.tch<45?e.area||0:0);},0);
      root.append(ux14Strip([['Área de molienda',fmt(c.millingArea)+' ha','No incluye semilla.'],['Haciendas activas',fmt(new Set(active.map(r=>String(r.code))).size,0)],['Edad actual',fmt(ux14Age(active.map(r=>({...r,area:activeAreaOf(r)}))))+' meses','Promedio según el área. Cuenta desde el último corte o la siembra.'],['TCH est. < 45',fmt(low)+' ha','Área con TCH estimado menor a 45.']]));
      const byS=f=>Object.fromEntries(types.map(s=>[s,f(cronoFigures(cronoSubset(data,zone,s),ref))])),tonsBy=byS(f=>f.estimateTons||0),outside=own?(c.estimateTons||0)-Object.values(tonsBy).reduce((n,v)=>n+v,0):0;if(outside>0.5)tonsBy['No está en el Maestro']=outside;
      const compRow=el('div','ux14-grid ux14-grid3');compRow.append(ux14Composition('Área activa por tipo de riego',byS(f=>f.inventoryArea),'ha',2),ux14Composition('Ton. estimadas '+est+' por tipo de riego',tonsBy,'t',0));root.append(compRow);
      const pairS=[['exe',exe+' ejecutado',UX_EXE],['est',est+' estimado',UX_EST]];
      const signCell=(td,d)=>{if(d!=null)td.dataset.sign=d>=0?'up':'down';return td;},dtxt=d=>d==null?dash:(d>=0?'+':'')+fmt(d);
      if(!zone){
        const zones=[...new Set(data.rows.map(r=>r.zona).filter(Boolean))].sort((a,b)=>Number(zoneNumber(a))-Number(zoneNumber(b)));
        const figs=zones.map(z=>{const zc=cronoFigures(cronoSubset(data,z,sys),ref,{farms:null,zone:z}),zh=histFigures(data,z,sys);return {z,zc,zh,d:zh.tch!=null&&zc.estimateTch!=null?zc.estimateTch-zh.tch:null};});
        compRow.append(ux14Compare('TCH '+exe.slice(1)+' vs estimado '+est.slice(1),'por zona',figs.map(x=>[x.z,{exe:x.zh.tch,est:x.zc.estimateTch}]),pairS));
        const list=ux14Break(el('section','ux14-card ux14-farms ux14-zone-list'));list.append(el('h4','','Zonas'));
        const headers=['Zona','Lotes','Área est. ha','Ton. est. t','TCH est. '+est.slice(1),'TCH '+exe.slice(1),'Δ TCH'];
        const t=el('table',''),th=el('thead'),hr=el('tr');headers.forEach(x=>hr.append(el('th','',x)));th.append(hr);t.append(th);const tb=el('tbody'),foot=el('tfoot');t.append(tb,foot);
        const line=(to,cls,label,x,go)=>{const tr=el('tr',cls),name=el('td'),link=go?presentation(button(label,go)):el('b','',label);if(go)link.className='ux14-farm-link';name.append(link,el('span','ux14-print-name',label));const none=!x.zc.estimateLots;
          tr.append(name,...[none?dash:fmt(x.zc.estimateLots,0),none?dash:fmt(x.zc.estimateArea),none?dash:fmt(x.zc.estimateTons,0),none?dash:fmt(x.zc.estimateTch),x.zh.tch==null?dash:fmt(x.zh.tch)].map(v=>el('td','',v)),signCell(el('td','',dtxt(x.d)),x.d));to.append(tr);return tr;};
        const group=key=>{const zc=cronoFigures(cronoSubset(data,key,sys),ref,{farms:null,zone:key}),zh=histFigures(data,key,sys);return {zc,zh,d:zh.tch!=null&&zc.estimateTch!=null?zc.estimateTch-zh.tch:null};};
        // CASUR (1, 2 y 3) y Todo CASUR salen de la misma cuenta que las zonas: toneladas ÷ área de todos sus lotes, nunca de sumar TCH.
        const inCasur=x=>A.of(x.z)==='casur',addZone=x=>{line(tb,'',x.z,x,()=>openZone(x.z)).dataset.zone=x.z;};
        figs.filter(inCasur).forEach(addZone);if(figs.some(inCasur))line(tb,'ux14-ambito','CASUR (zonas 1, 2 y 3)',group('CASUR'),()=>openZone('CASUR')).dataset.ambito='casur';
        figs.filter(x=>!inCasur(x)).forEach(addZone);line(foot,'ux14-zone-total','Todo CASUR',{zc:c,zh:h,d:h.tch!=null&&c.estimateTch!=null?c.estimateTch-h.tch:null}).dataset.ambito='todo';
        // Zonas que ya no tienen caña: no llevan estimado, así que no son un renglón de esta tabla. Se entra a su historia desde acá.
        const gone=data.histZones.filter(hz=>!zones.some(z=>zoneNumber(z)===zoneNumber(hz))),past=gone.length?presentation(el('p','ux-past-zones','Solo en el Histórico: ')):null;gone.forEach(hz=>{const b=button(hz,()=>openHistory(hz));b.className='ux14-farm-link';b.dataset.zone=hz;past.append(b);});
        asMatrix(t,[1,2,3],v=>v[3]+' t · '+v[2]+' ha · '+v[1]+' lotes');const w=el('div','ux14-table');w.append(t);list.append(w);if(root.dataset.ux14Export!=='all'){const apart=presentation(el('div','ux-apart-list'));apart.append(...apartNotes());if(past)apart.append(past);list.append(apart);}root.append(list);
      }else{
        compRow.append(ux14Compare('TCH '+exe.slice(1)+' vs estimado '+est.slice(1),'por tipo de riego',['Total',...types].map(s=>[s,{exe:histFigures(data,zone,s).tch,est:(s==='Total'?c:cronoFigures(cronoSubset(data,zone,s),ref)).estimateTch}]),pairS));
        const farms=[...new Map(rows.map(r=>[String(r.code),r])).keys()].map(code=>{const fr=rows.filter(r=>String(r.code)===code),f=cronoFigures(fr,ref,{farms:[code],zone}),p=window.CRONO_DATA.producers.find(x=>String(x.code)===code),act=fr.filter(r=>activeAreaOf(r)>0),aa=act.reduce((n,r)=>n+activeAreaOf(r),0),dist=aa?act.reduce((n,r)=>n+(Number(r.distancia)||0)*activeAreaOf(r),0)/aa:null,hh=histFigures(data,zone,sys,code);return {code,name:p?.name||code,f,dist,h:hh,d:hh.tch!=null&&f.estimateTch!=null?f.estimateTch-hh.tch:null};});
        const keyOf={area:x=>x.f.inventoryArea,tons:x=>x.f.estimateTons??-1e9,est:x=>x.f.estimateTch??-1e9,exe:x=>x.h.tch??-1e9,delta:x=>x.d??-1e9}[farmSort]||(x=>x.f.inventoryArea);farms.sort((a,b)=>keyOf(b)-keyOf(a)||b.f.inventoryArea-a.f.inventoryArea);
        const card=el('section','ux14-card ux14-farms'),cap=el('h4','','Haciendas de '+A.name(zone));card.append(cap);
        // Report: a long table starts on its own page so it keeps its header (rows never split).
        if(root.dataset.ux14Export==='all'&&farms.length>8)card.dataset.pdfNewPage='';
        const sort=presentation(el('label','ux14-sort','Ordenar por '));const ss=el('select');[['area','Área activa'],['tons','Ton. estimadas'],['est','TCH estimado '+est.slice(1)],['exe','TCH '+exe.slice(1)],['delta','Δ TCH (est. − ejec.)']].forEach(([k,l])=>{const o=el('option','',l);o.value=k;ss.append(o);});ss.value=farmSort;ss.onchange=()=>{farmSort=ss.value;render();};sort.append(ss);card.append(sort);
        const headers=['Hacienda','Área activa ha','Lotes','Dist. pond. km','Ton. est. t','TCH est. '+est.slice(1),'TCH '+exe.slice(1),'Δ TCH'];
        const table=el('table',''),thead=el('thead'),tr=el('tr');headers.forEach(t=>tr.append(el('th','',t)));thead.append(tr);table.append(thead);const tbody=el('tbody');table.append(tbody);
        // Export hook: data-ux14-export="all" draws every row (full report table).
        let limit=root.dataset.ux14Export==='all'?farms.length:10;const fill=()=>{tbody.replaceChildren();farms.slice(0,limit).forEach(x=>{const row=el('tr'),name=el('td'),link=presentation(button(x.code+' · '+x.name,()=>openFarm(x.code)));link.className='ux14-farm-link';name.append(link,el('span','ux14-print-name',x.code+' · '+x.name));row.append(name,...[fmt(x.f.inventoryArea),fmt(x.f.activeLots,0),x.dist==null?dash:fmt(x.dist),x.f.estimateTons==null?dash:fmt(x.f.estimateTons,0),x.f.estimateTch==null?dash:fmt(x.f.estimateTch),x.h.tch==null?dash:fmt(x.h.tch)].map(v=>el('td','',v)),signCell(el('td','',dtxt(x.d)),x.d));tbody.append(row);});asMatrix(table,[1,2,3,4],v=>v[4]+' t · '+v[1]+' ha · '+v[2]+(v[2]==='1'?' lote':' lotes'));more.hidden=farms.length<=limit;};
        const more=presentation(button('Mostrar todas ('+farms.length+')',()=>{limit=farms.length;fill();}));more.className='ux14-more';
        const wrap=el('div','ux14-table');wrap.append(table);card.append(wrap,more);fill();if(!own&&root.dataset.ux14Export!=='all'){const apart=presentation(el('div','ux-apart-list'));apart.append(...apartNotes(rows.map(r=>String(r.codLote)),false));card.append(apart);}root.append(card);
      }
      const links=presentation(el('div','ux14-links'));links.append(button(zone?'Estimados '+est+' de la zona':'Estimados '+est,()=>openEstimates(zone)),button(zone?'Histórico de la zona':'Histórico por zona',()=>openHistory(zone)),button('Análisis',openAnalysis));root.append(links);
      document.dispatchEvent(new CustomEvent('casur-scope-change',{detail:{...zoneScope}}));
    };
    let pending=0;const schedule=()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(render);};
    new MutationObserver(schedule).observe(host,{childList:true});select.addEventListener('change',schedule);
    document.addEventListener('casur-crono-effective-change',schedule);section.addEventListener('toggle',()=>{if(section.open)schedule();});
    ux14Exports.zona={root,render,schedule};
    window.CASUR_ZONE_UX14=Object.freeze({exportNode:kind=>{const x=ux14Exports[kind];if(!x)return null;x.root.dataset.ux14Export='all';x.render();return x.root;},exportDone:kind=>{const x=ux14Exports[kind];if(!x)return;delete x.root.dataset.ux14Export;x.schedule();},logoReady:()=>ux14LogoReady,riegoOf,render:schedule,figures:(zone='',system='Total')=>{const d=zoneData(),rows=cronoSubset(d,zone,system);return {crono:cronoFigures(rows),hist:histFigures(d,zone,system),age:ux14Age(rows.filter(r=>activeAreaOf(r)>0).map(r=>({...r,area:activeAreaOf(r)})))};},histFigures:(zone='',system='Total')=>histZoneFigures(zone,system)});
    ux14LogoReady.then(()=>schedule());
    schedule();
  }
  // UX14-B: Histórico de Zona. Total figures come from the official zone engine (zoneAnalysis: farm → zone
  // assignment, latest zafra per farm). Tipo de riego splits the same official lots (entity.details of the
  // latest zafra) by the lot's CURRENT irrigation system; trends follow those lots in lotCompact.
  function histZones(){return [...new Set((window.mainEntities?.()||[]).filter(e=>!e.isMaquila).map(e=>e.zona).filter(Boolean))].sort((a,b)=>Number(zoneNumber(a))-Number(zoneNumber(b)));}
  function histZoneFigures(zone,system){
    const group=zone==='CASUR',analyses=(group?histZones().filter(z=>window.CASUR_AMBITO.of(z)==='casur'):zone?[zone]:histZones()).map(z=>window.zoneAnalysis?.(z)).filter(Boolean);
    const ents=analyses.flatMap(a=>a.latestEnts||[]),allEnts=analyses.flatMap(a=>a.ents||[]);
    const details=ents.flatMap(e=>(e.details||[]).map(d=>({...d,farm:String(e.code),farmName:e.name})));
    const inSys=r=>system==='Total'||riegoOf(r.riego)===system,sel=details.filter(inSys);
    const sum=(list,k)=>list.reduce((n,d)=>n+(Number(d[k])||0),0);
    const fig=list=>{const area=sum(list,'area'),ton=sum(list,'ton');return {area,ton,tch:area?ton/area:null,katm:ton?list.reduce((n,d)=>n+(Number(d.rto)||0)*(Number(d.ton)||0),0)/ton:null,edad:area?list.reduce((n,d)=>n+(Number(d.edad)||0)*(Number(d.area)||0),0)/area:null,lots:list.length};};
    const trendMap=new Map();analyses.forEach(a=>(a.trend||[]).forEach(t=>{const x=trendMap.get(t.zafra)||{area:0,ton:0,rto:0,edad:0,suertes:0};x.area+=t.area;x.ton+=t.ton;x.rto+=(t.rto||0)*t.ton;x.edad+=(t.edad||0)*t.area;x.suertes+=t.suertes||0;trendMap.set(t.zafra,x);}));
    const seasons=[...trendMap.keys()].sort((a,b)=>a-b);
    const codes=new Set(allEnts.flatMap(e=>(e.details||[]).map(d=>String(d.codLote||d.hhhsss))));
    const lots=(window.APP_DATA?.lotCompact||[]).filter(l=>codes.has(String(l[0])));
    const lotSeason=(z,s)=>{let area=0,ton=0,rto=0;lots.forEach(l=>{if(s!=='Total'&&riegoOf(l[4])!==s)return;const x=(l[11]||[]).find(q=>q[0]===z);if(x&&x[1]>0){area+=x[1];ton+=x[2];rto+=(x[4]||0)*x[2];}});return {area,ton,rto};};
    const official=seasons.map(z=>{const x=trendMap.get(z);return {zafra:z,area:x.area,ton:x.ton,tch:x.area?x.ton/x.area:null,katm:x.ton?x.rto/x.ton:null,edad:x.area?x.edad/x.area:null,lots:x.suertes};});
    const byRiego=s=>seasons.map(z=>{const x=lotSeason(z,s);return {zafra:z,area:x.area,ton:x.ton,tch:x.area?x.ton/x.area:null,katm:x.ton?x.rto/x.ton:null};});
    const histOf=list=>{const a=list.reduce((n,x)=>n+x.area,0),t=list.reduce((n,x)=>n+x.ton,0);return a?t/a:null;};
    const series=system==='Total'?official:byRiego(system),last3=series.slice(-3);
    const coverage=seasons.map((z,i)=>official[i].area?lotSeason(z,'Total').area/official[i].area:null);
    const one=zone&&!group?analyses[0]:null;
    // Official latest-zafra edad (area-weighted over the official zone figures); per-system edad uses the lots.
    const offLatest=analyses.reduce((o,a)=>{const l=a.latest||{};if(l.area>0){o.area+=l.area;o.edad+=(l.edad||0)*l.area;}return o;},{area:0,edad:0});
    const latest=fig(sel);if(system==='Total'&&offLatest.area)latest.edad=offLatest.edad/offLatest.area;
    const types=[...new Set(details.map(d=>riegoOf(d.riego)))];
    const latestByRiego=Object.fromEntries(types.map(s=>[s,fig(details.filter(d=>riegoOf(d.riego)===s))]));
    return {analyses,ents,allEnts,details,latest,latestByRiego,riegoTypes:byValueDesc(Object.fromEntries(types.map(t=>[t,latestByRiego[t].area]))),seasons,official,byRiego,
      hist:system==='Total'&&one?one.hist.tch:histOf(series),last3:system==='Total'&&one?one.last3.tch:histOf(last3),last3Seasons:last3.map(x=>x.zafra),potential:system==='Total'&&one?one.potential:null,coverage,lots};
  }
  // Farm-level figures shared by the Histórico de Zona ranking and UX15 (same official lots, current irrigation).
  function histFarms(F,sys){
    const farmCodes=[...new Set(F.allEnts.map(e=>String(e.code)))];
    const farms=farmCodes.map(code=>{const e=F.allEnts.find(x=>String(x.code)===code),det=(e.details||[]).filter(d=>sys==='Total'||riegoOf(d.riego)===sys),latestE=F.ents.includes(e);
      const area=latestE?det.reduce((n,d)=>n+d.area,0):0,ton=latestE?det.reduce((n,d)=>n+d.ton,0):0,codes=new Set(det.map(d=>String(d.codLote||d.hhhsss)));
      let ha=0,ht=0;if(sys==='Total'){ha=e.hist?.area||0;ht=e.hist?.ton||0;}else F.lots.forEach(l=>{if(!codes.has(String(l[0])))return;(l[11]||[]).forEach(x=>{if(x[1]>0){ha+=x[1];ht+=x[2];}});});
      return {code,name:e.name,zona:e.zona,area:latestE?area:null,ton:latestE?ton:null,tch:area?ton/area:null,katm:ton?det.reduce((n,d)=>n+(d.rto||0)*d.ton,0)/ton:null,hist:ha?ht/ha:null,lots:det.length};}).filter(x=>x.lots||x.hist!=null);
    farms.forEach(x=>{x.delta=x.tch!=null&&x.hist!=null?x.tch-x.hist:null;});return farms;
  }
  function installZonaHistUx14(){
    const section=byId('zoneAnalysisSection'),host=byId('zoneContent'),select=byId('zoneSelect');if(!section||!host||!select||!window.zoneAnalysis)return;
    const root=el('section','ux14-zone ux14-hist-zone');root.dataset.ux14Hist='true';host.before(root);section.classList.add('ux14h-on');
    const title2=el('h4','ux14-detail-title','Diagnóstico histórico de la zona');host.before(title2);
    let metric='tch',rankBy='tch',limit=10;
    const openZone=z=>{select.value=z;window.selectZone?.(z);if(!z)window.resetZoneHistoricoSummary?.();schedule();};
    const openFarm=code=>{const z=select.value;activate('historico');window.renderEntity?.(String(code));ux14Return('fichaSection',z?window.CASUR_AMBITO.name(z):'Zonas','zoneAnalysisSection');};
    const cronoZone=z=>z==='CASUR'?z:[...(byId('cronoZoneSelect')?.options||[])].find(o=>o.value&&zoneNumber(o.value)===zoneNumber(z))?.value||'';
    const openCrono=z=>{document.querySelector('#zoneMainSection .ux09-section-tabs button[data-target="cronoZoneSection"]')?.click();const cz=cronoZone(z),cs=byId('cronoZoneSelect');if(cs){cs.value=cz;window.selectCronoZone?.(cz);}};
    const render=()=>{
      const zone=select.value||'',zones=histZones();
      // Historical-only zones have no lot breakdown in the official engine: only the Total is exact there.
      const sys='Total',presentTotal=histZoneFigures(zone,'Total'),noLatest=!(presentTotal.latest.area>0),types=presentTotal.riegoTypes;
      const F=presentTotal,last=F.seasons[F.seasons.length-1],exe=seasonLabel(last),L=noLatest?{...F.official[F.official.length-1]}:F.latest;
      root.dataset.zone=zone;root.replaceChildren();
      const zoneName=zone==='CASUR'?'CASUR · zonas 1, 2 y 3':zone;
      root.append(ux14ReportHeader('Análisis por Zona · Histórico',zoneName||'Todas las zonas',['Zafras '+seasonLabel(F.seasons[0]).slice(1)+'–'+exe.slice(1)+' · Maquila excluida']));
      const head=el('div','ux14-head'),title=el('div','ux14-title');title.append(el('h3','',zone?'Histórico · '+zoneName:'Histórico · Todas las zonas'),el('p','ux14-meta','Zafras '+seasonLabel(F.seasons[0]).slice(1)+'–'+exe.slice(1)+' · Maquila excluida'));
      if(zone){const all=presentation(button('← Todas las zonas',()=>openZone('')));all.className='ux14-all';title.append(all);}
      head.append(title,ux14ExportSlot('zona-historico',root));root.append(head);
      if(noLatest)root.append(el('p','ux14-note','Zona sin caña en la última zafra: último registro '+exe.slice(1)+'. No hay detalle por tipo de riego.'));
      const kpis=ux14Break(el('div','ux14-kpis'));
      kpis.append(ux14Kpi('TCH '+exe,fmt(L.tch),'t/ha','ejecutado','','ux14-hist'),
        ux14Kpi('Área cosechada '+exe,fmt(L.area),'ha',fmt(L.lots,0)+' lotes','','ux14-hist'),
        ux14Kpi('Toneladas '+exe,fmt(L.ton,0),'t','producción propia','','ux14-hist'),
        ux14Kpi('KATM '+exe,fmt(L.katm),'kg/t','','Kilos de azúcar por tonelada de caña.','ux14-hist'));
      root.append(kpis);
      root.append(ux14Strip([['TCH histórico',fmt(F.hist),'Toneladas ÷ área de todas las zafras.'],['TCH últimas 3',fmt(F.last3),F.last3Seasons.map(z=>seasonLabel(z).slice(1)).join(' · ')],['Edad a cosecha '+exe,fmt(L.edad)+' meses','Edad de los lotes al cosecharse, no la actual.'],F.potential!=null?['Potencial',fmt(F.potential,0)+' t','Toneladas adicionales si las fincas por debajo llegaran al promedio de su zona. Es una estimación.']:null]));
      const compRow=el('div','ux14-grid'+(zone&&!noLatest?' ux14-grid3':''));if(!noLatest)compRow.append(ux14Composition('Área cosechada '+exe+' por tipo de riego',Object.fromEntries(types.map(s=>[s,presentTotal.latestByRiego[s].area])),'ha',2),ux14Composition('Toneladas '+exe+' por tipo de riego',Object.fromEntries(types.map(s=>[s,presentTotal.latestByRiego[s].ton])),'t',0));root.append(compRow);
      const metrics=[['tch','TCH','t/ha'],['area','Área cosechada','ha'],['ton','Toneladas','t'],['katm','KATM','kg/t']],mt=metrics.find(x=>x[0]===metric);
      const trendCard=el('div','ux14-trend'),mseg=presentation(el('div','ux14-seg ux14-metric'));mseg.setAttribute('role','group');mseg.setAttribute('aria-label','Métrica de la tendencia');
      metrics.forEach(([k,l])=>{const b=button(l,()=>{metric=k;render();});b.setAttribute('aria-pressed',String(metric===k));mseg.append(b);});
      // Total plus the original irrigation types with at least 5 % of the latest harvested area (legibility).
      const seriesNames=noLatest?['Total']:['Total',...types.filter(t=>presentTotal.latestByRiego[t].area>=0.05*presentTotal.latest.area)];
      const pick=list=>list.map(x=>x[metric==='ton'?'ton':metric]);
      const series=seriesNames.map(n=>({name:n,values:pick(n==='Total'?presentTotal.official:presentTotal.byRiego(n))}));
      const covs=presentTotal.coverage.filter(Number.isFinite),minCov=covs.length?Math.min(...covs):0;
      trendCard.append(mseg,ux14Lines('Tendencia por zafra · '+mt[1]+(zone?' · '+window.CASUR_AMBITO.name(zone):' · Todas las zonas'),F.seasons,series,mt[2],'Por tipo de riego: según el riego actual de cada lote; cubre al menos '+fmt(minCov*100,0)+' % del área en zafras anteriores.'));root.append(trendCard);
      if(!zone){
        const list=ux14Break(el('section','ux14-card ux14-farms ux14-zone-list'));list.append(el('h4','','Zonas'));
        const headers=['Zona','Área '+exe.slice(1)+' ha','TCH '+exe.slice(1),'KATM','TCH histórico','Δ vs hist.'],short=['','Área ha','TCH','KATM','Histórico','Δ hist.'];
        const t=el('table',''),th=el('thead'),hr=el('tr');headers.forEach(x=>hr.append(el('th','',x)));th.append(hr);t.append(th);const tb=el('tbody');t.append(tb);
        const cell=(i,v)=>{const td=el('td','',v);td.dataset.label=short[i];return td;};
        zones.forEach(z=>{const f=histZoneFigures(z,sys),has=f.latest.area>0,d=has&&f.hist!=null?f.latest.tch-f.hist:null,tr=el('tr'),name=el('td'),link=presentation(button(z,()=>openZone(z)));link.className='ux14-farm-link';name.append(link,el('span','ux14-print-name',z));tr.dataset.zone=z;
          const dd=cell(5,d==null?dash:(d>=0?'+':'')+fmt(d));if(d!=null)dd.dataset.sign=d>=0?'up':'down';
          tr.append(name,cell(1,has?fmt(f.latest.area):'sin '+exe.slice(1)),cell(2,has?fmt(f.latest.tch):dash),cell(3,has?fmt(f.latest.katm):dash),cell(4,fmt(f.hist)),dd);tb.append(tr);});
        asMatrix(t,[1,3],v=>/^sin/.test(v[1])?v[1]:v[1]+' ha · KATM '+v[3]);const w=el('div','ux14-table');w.append(t);list.append(w);
        root.append(list);
      }else{
        if(!noLatest)compRow.append(ux14Compare('TCH '+exe.slice(1)+' vs histórico','por tipo de riego',['Total',...types].map(t=>{const f=t==='Total'?presentTotal:histZoneFigures(zone,t);return [t,{hist:f.hist,last:t==='Total'?presentTotal.latest.tch:presentTotal.latestByRiego[t].tch}];}),[['hist','TCH histórico',UX_HIST],['last','TCH '+exe.slice(1),UX_EXE]]));
        const farms=histFarms(F,sys);
        const order=noLatest?'hist':rankBy,keyOf={tch:x=>x.tch??-1e9,ton:x=>x.ton??-1e9,delta:x=>x.delta??-1e9,hist:x=>x.hist??-1e9}[order];farms.sort((a,b)=>keyOf(b)-keyOf(a));
        const card=el('section','ux14-card ux14-farms ux14-ranking'),cap=el('h4','','Ranking de fincas · '+window.CASUR_AMBITO.name(zone));card.append(cap);
        if(root.dataset.ux14Export==='all'&&farms.length>8)card.dataset.pdfNewPage='';
        const sort=presentation(el('label','ux14-sort','Ordenar por '));const ss=el('select');[['tch','TCH '+exe.slice(1)],['ton','Toneladas'],['delta','Δ vs histórico'],['hist','TCH histórico']].forEach(([k,l])=>{const o=el('option','',l);o.value=k;ss.append(o);});ss.value=order;ss.disabled=noLatest;ss.onchange=()=>{rankBy=ss.value;render();};sort.append(ss);card.append(sort);
        const headers=['#','Finca','Área '+exe.slice(1)+' ha','TCH '+exe.slice(1),'KATM','TCH histórico','Δ vs hist.'],short=['','','Área ha','TCH','KATM','Histórico','Δ hist.'];
        const table=el('table',''),thead=el('thead'),tr=el('tr');headers.forEach(t=>tr.append(el('th','',t)));thead.append(tr);table.append(thead);const tbody=el('tbody');table.append(tbody);
        const fill=()=>{tbody.replaceChildren();farms.slice(0,root.dataset.ux14Export==='all'?farms.length:limit).forEach((x,i)=>{const row=el('tr'),name=el('td'),link=presentation(button(x.code+' · '+x.name,()=>openFarm(x.code)));link.className='ux14-farm-link';name.append(link,el('span','ux14-print-name',x.code+' · '+x.name));const cell=(k,v)=>{const td=el('td','',v);td.dataset.label=short[k];return td;};
          const d=el('td','',x.delta==null?dash:(x.delta>=0?'+':'')+fmt(x.delta));d.dataset.label=short[6];if(x.delta!=null)d.dataset.sign=x.delta>=0?'up':'down';
          row.append(cell(0,String(i+1)),name,cell(2,fmt(x.area)),cell(3,fmt(x.tch)),cell(4,fmt(x.katm)),cell(5,fmt(x.hist)),d);tbody.append(row);});asMatrix(table,[0,2,4],v=>v[2]+' ha · KATM '+v[4]);more.hidden=farms.length<=limit;};
        const more=presentation(button('Mostrar todas ('+farms.length+')',()=>{limit=farms.length;fill();}));more.className='ux14-more';
        const wrap=el('div','ux14-table');wrap.append(table);card.append(wrap,more);fill();root.append(card);
      }
      const links=presentation(el('div','ux14-links'));const cz=zone?cronoZone(zone):'';
      if(!zone||cz)links.append(button(zone?'Cronológico de la zona':'Cronológico por zona',()=>openCrono(zone)));links.append(button('Análisis',()=>activate('analisis')));root.append(links);
      zoneScope.histZone=zone;
    };
    let pending=0;const schedule=()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(render);};
    new MutationObserver(schedule).observe(host,{childList:true});select.addEventListener('change',()=>{limit=10;schedule();});
    section.addEventListener('toggle',()=>{if(section.open)schedule();});
    ux14Exports['zona-historico']={root,render,schedule};
    ux14LogoReady.then(()=>schedule());
    schedule();
  }

  // UX15 (#66, segunda etapa): Análisis en seis familias. Presentation over the existing executive panels and engines;
  // no panel is rebuilt. Resumen/Desempeño gain tipo-de-riego views from the official zone engine (same
  // functions as UX14), contextual navigation keeps zone and system. Estimados Z26/27 appears only as a short reference
  // (its full analysis belongs to UX16).
  const UX15_FAMILIES=[['resumen','Resumen',['summaryAcc']],['desempeno','Desempeño',['trendAcc','bestAcc','fallingAcc','matrixAcc']],['decisiones','Decisiones',['committeeAcc','priorityAcc','potentialAcc','renewalAcc']],['composicion','Composición',['chartsAcc','zoneAcc']],['tecnica','Técnica',['techAcc']],['maquila','Maquila',['maquilaAcc']]];
  function installAnalisisUx15(){
    const section=byId('executiveAnalysisSection');if(!section)return;
    let family='resumen',metric='tch',building=false;
    const familyOf=id=>UX15_FAMILIES.find(f=>f[2].includes(id))?.[0];
    const back=(sectionId,label)=>{document.querySelectorAll('.ux14-return').forEach(n=>n.remove());const t=byId(sectionId);if(!t)return;const chip=presentation(button('← Volver a Análisis · '+label,()=>{chip.remove();activate('analisis');choose(family,false);}));chip.className='ux14-return';t.prepend(chip);};
    const openHistZone=z=>{const label=UX15_FAMILIES.find(f=>f[0]===family)[1];activate('zonas');document.querySelector('#zoneMainSection .ux09-section-tabs button[data-target="zoneAnalysisSection"]')?.click();const hs=byId('zoneSelect');if(hs){hs.value=z;window.selectZone?.(z);}back('zoneMainSection',label);};
    const openCronoZones=()=>{activate('zonas');document.querySelector('#zoneMainSection .ux09-section-tabs button[data-target="cronoZoneSection"]')?.click();back('zoneMainSection','Composición');};
    const openFarm=code=>{const label=UX15_FAMILIES.find(f=>f[0]===family)[1];activate('historico');window.renderEntity?.(String(code));back('fichaSection',label);};
    const openEstimates=()=>openEstimatesShortcut();
    const famBar=presentation(el('nav','ux15-families'));famBar.setAttribute('aria-label','Familias de Análisis');
    const famSelect=el('select','ux15-family-select');famSelect.setAttribute('aria-label','Sección de Análisis');UX15_FAMILIES.forEach(([k,l])=>{const o=el('option','',l);o.value=k;famSelect.append(o);});famSelect.onchange=()=>choose(famSelect.value);
    const famTabs=el('div','ux15-family-tabs');famTabs.setAttribute('role','tablist');UX15_FAMILIES.forEach(([k,l])=>{const b=button(l,()=>choose(k));b.dataset.family=k;b.setAttribute('role','tab');famTabs.append(b);});
    famBar.append(famSelect,famTabs);
    function choose(k,show=true){
      family=k;section.dataset.ux15Family=k;famSelect.value=k;famTabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.family===k)));
      const ids=UX15_FAMILIES.find(f=>f[0]===k)[2],nav=section.querySelector('.ux09-section-tabs');if(!nav)return;
      nav.querySelectorAll('button').forEach(b=>b.hidden=!ids.includes(b.dataset.target));nav.hidden=ids.length<2;
      if(show){const current=[...nav.querySelectorAll('button')].find(b=>b.getAttribute('aria-pressed')==='true');if(!current||!ids.includes(current.dataset.target))nav.querySelector(`button[data-target="${ids[0]}"]`)?.click();}
    }
    const body=id=>{const p=byId(id);return p?.querySelector(':scope > .accordion-body')||p;};
    const mount=(id,cls)=>{const host=body(id);if(!host)return null;let n=host.querySelector(':scope > .'+cls);if(!n){n=el('section','ux15-panel '+cls);host.prepend(n);}return n;};
    const legacyKpi=re=>{const k=[...document.querySelectorAll('#summaryAcc .kpi')].find(x=>re.test(x.querySelector('.label,span')?.textContent||''));return k?.querySelector('strong')?.textContent?.trim()||null;};
    function render(){
      if(building)return;building=true;try{
      const nav=section.querySelector('.ux09-section-tabs');if(!nav||!byId('summaryAcc'))return;
      if(!section.contains(famBar))nav.before(famBar);section.classList.add('ux15-on');choose(family,false);
      if(typeof window.zoneAnalysis!=='function')return;
      const T=histZoneFigures('','Total'),types=T.riegoTypes;
      const sys='Total',F=T,L=F.latest,last=F.seasons[F.seasons.length-1],exe=seasonLabel(last),zones=histZones();
      // ---- Resumen ----
      const R=mount('summaryAcc','ux15-resumen');if(R){R.replaceChildren();
        R.append(el('p','ux14-note','Histórico '+exe+' ejecutado · producción propia, Maquila excluida.'));
        const k=ux14Break(el('div','ux14-kpis'));k.append(ux14Kpi('TCH '+exe,fmt(L.tch),'t/ha','ejecutado','','ux14-hist'),ux14Kpi('Área cosechada '+exe,fmt(L.area),'ha',fmt(L.lots,0)+' lotes','','ux14-hist'),ux14Kpi('Toneladas '+exe,fmt(L.ton,0),'t','','','ux14-hist'),ux14Kpi('KATM '+exe,fmt(L.katm),'kg/t','','Kilos de azúcar por tonelada de caña.','ux14-hist'));R.append(k);
        const delta=L.tch!=null&&F.hist!=null?L.tch-F.hist:null,pot=legacyKpi(/potencial/i);
        R.append(ux14Strip([['TCH histórico',fmt(F.hist),'Toneladas ÷ área de todas las zafras '+seasonLabel(F.seasons[0]).slice(1)+'–'+exe.slice(1)+'.'],['TCH últimas 3',fmt(F.last3),F.last3Seasons.map(z=>seasonLabel(z).slice(1)).join(' · ')],['Δ vs histórico',(delta!=null&&delta>=0?'+':'')+fmt(delta)+' t/ha','TCH '+exe.slice(1)+' menos TCH histórico.'],['Edad a cosecha '+exe,fmt(L.edad)+' meses'],pot?['Potencial vs zona',pot,'Toneladas adicionales si las fincas por debajo llegaran al promedio de su zona. Es una estimación.']:null]));
        const comp=el('div','ux14-grid');comp.append(ux14Composition('Área cosechada '+exe+' por tipo de riego',Object.fromEntries(types.map(s=>[s,T.latestByRiego[s].area])),'ha',2),ux14Composition('Toneladas '+exe+' por tipo de riego',Object.fromEntries(types.map(s=>[s,T.latestByRiego[s].ton])),'t',0));R.append(comp);
        const metrics=[['tch','TCH','t/ha'],['area','Área cosechada','ha'],['ton','Toneladas','t'],['katm','KATM','kg/t']],mt=metrics.find(x=>x[0]===metric),mseg=presentation(el('div','ux14-seg ux14-metric'));mseg.setAttribute('aria-label','Métrica de la tendencia');
        metrics.forEach(([key,l])=>{const b=button(l,()=>{metric=key;render();});b.setAttribute('aria-pressed',String(metric===key));mseg.append(b);});
        const names=['Total',...types.filter(t=>T.latestByRiego[t].area>=0.05*T.latest.area)],covs=T.coverage.filter(Number.isFinite);
        const tr=el('div','ux14-trend');tr.append(mseg,ux14Lines('Tendencia por zafra · '+mt[1]+' · Todo CASUR',T.seasons,names.map(n=>({name:n,values:(n==='Total'?T.official:T.byRiego(n)).map(x=>x[metric])})),mt[2],'Por tipo de riego: según el riego actual de cada lote; cubre al menos '+fmt((covs.length?Math.min(...covs):0)*100,0)+' % del área en zafras anteriores.'));R.append(tr);
        const c=cronoFigures(cronoSubset(zoneData(),'',sys)),m=window.CRONO_DATA?.meta||{},fd=window.CASUR_CRONO_PARTICIPATION?.formatDate||(x=>x);
        const ref=ux14Break(el('div','ux15-estimate-ref'));ref.append(el('span','','Estimación oficial '+seasonLabel(String(m.estimateSeason||'').replace('/',''))+' · '+fd(m.tchEst2627EffectiveDate)+' · Todo CASUR'),el('b','','TCH '+fmt(c.estimateTch)+' · '+fmt(c.estimateTons,0)+' t'),presentation(button('Ver Estimados',()=>openEstimates())));R.querySelector('.ux14-kpis').after(ref);
      }
      // ---- Desempeño: comparabilidad por zona ----
      const D=mount('trendAcc','ux15-comparabilidad');if(D){D.replaceChildren();const card=ux14Break(el('section','ux14-card ux14-farms ux15-zones'));card.append(el('h4','','Comparabilidad por zona · '+exe+' frente a su histórico'));
        const t=el('table',''),th=el('thead'),hr=el('tr');['Zona','Área '+exe.slice(1)+' ha','TCH '+exe.slice(1),'TCH histórico','TCH últimas 3','Δ vs hist.'].forEach(x=>hr.append(el('th','',x)));th.append(hr);t.append(th);const tb=el('tbody');t.append(tb);
        const short=['','Área ha','TCH','Histórico','Últimas 3','Δ hist.'];
        zones.forEach(z=>{const f=histZoneFigures(z,sys),noL=!(f.latest.area>0),d=!noL&&f.hist!=null?f.latest.tch-f.hist:null,row=el('tr'),name=el('td'),link=presentation(button(z,()=>openHistZone(z)));link.className='ux14-farm-link';name.append(link,el('span','ux14-print-name',z));
          const cell=(i,v)=>{const td=el('td','',v);td.dataset.label=short[i];return td;},dd=cell(5,d==null?dash:(d>=0?'+':'')+fmt(d));if(d!=null)dd.dataset.sign=d>=0?'up':'down';
          row.dataset.zone=z;row.append(name,cell(1,noL?'sin '+exe.slice(1):fmt(f.latest.area)),cell(2,fmt(noL?null:f.latest.tch)),cell(3,fmt(f.hist)),cell(4,fmt(noL?null:f.last3)),dd);tb.append(row);});
        asMatrix(t,[1,4],v=>/^sin/.test(v[1])?v[1]:v[1]+' ha · últimas 3: '+v[4]);const w=el('div','ux14-table');w.append(t);card.append(w,el('p','ux14-note','Tocá una zona para abrir su Histórico. Las zonas sin '+exe+' son solo históricas.'));D.append(card);}
      // ---- Composición y Maquila ----
      const C=mount('chartsAcc','ux15-composicion');if(C){C.replaceChildren();const card=el('div','ux15-link-card');card.append(el('span','','Área, estimado y real '+exe.slice(1)+' por zona y tipo de riego.'),presentation(button('Abrir Análisis por Zona',openCronoZones)));C.append(card);}
      const M=mount('maquilaAcc','ux15-maquila');if(M){M.replaceChildren();M.append(el('p','ux14-note','No suma en los totales de producción propia.'));}
      }finally{building=false;}
    }
    let pending=0;const schedule=()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(render);};
    new MutationObserver(m=>{if(m.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&!n.closest?.('.ux15-panel,.ux15-families')&&!n.classList?.contains('ux15-panel')&&!n.classList?.contains('ux15-families'))))schedule();}).observe(section,{childList:true,subtree:true});
    section.addEventListener('toggle',()=>{if(section.open)schedule();});
    window.CASUR_ANALISIS_UX15=Object.freeze({families:UX15_FAMILIES.map(f=>({key:f[0],label:f[1],panels:[...f[2]]})),choose:k=>choose(k),family:()=>family,render:schedule});
    schedule();
  }

  /* Selección múltiple: el resumen original suma siempre la estimación oficial. Con otra referencia elegida se muestran las cifras de esa
     referencia para los mismos lotes; al volver a la oficial, las originales. El informe no lee esta pantalla. */
  function paintMultiEstimate(){
    const host=byId('cronoContent'),kpis=host?.querySelector('.crono-multi-kpis');if(!kpis)return;const ref=viewRef('cronologico');if((kpis.dataset.reference||'octubre')===ref)return;kpis.dataset.reference=ref;
    const rows=window.CASUR_CRONO_SELECTION.capture().keys.map(k=>{const [code,lot]=k.split('::');return window.CRONO_DATA.producers.find(p=>String(p.code)===code)?.details.find(r=>String(r.suerte)===lot);}).filter(Boolean),s=refSummary(rows,ref),own=new Map(rows.map(r=>[String(r.codLote),refLot(r,ref)]));
    const put=(n,value)=>{if(!n)return;n.dataset.official??=n.textContent;n.textContent=ref==='octubre'?n.dataset.official:value;},note=window.CASUR_ESTIMATE_PERIOD.caption(ref);
    put(kpis.querySelector('.estimate strong'),fmt(s.estimateTch));put(kpis.querySelector('.estimate em'),note);put(kpis.querySelector('.tons strong'),s.estimateLots?fmt(s.estimateTons)+' t':'N/D');const fresh=ref==='diciembre'?window.CASUR_DECEMBER?.references(rows.map(r=>String(r.codLote)),OWN).fresh||[]:[];
    put(kpis.querySelector('.tons em'),fmt(s.estimateLots,0)+(s.estimateLots===1?' lote':' lotes')+' · '+fmt(s.estimateArea)+' ha'+(fresh.length?' · incluye '+(fresh.length===1?'el lote nuevo ':'los lotes nuevos ')+fresh.join(', '):''));
    host.querySelectorAll('.crono-multi-result-table tbody tr').forEach(tr=>{const e=own.get(tr.children[1]?.textContent.trim());put(tr.children[6],e?fmt(e.tch):dash);put(tr.children[7],e?fmt(e.tons)+' t':dash);});
  }
  document.addEventListener('casur-estimate-view',paintMultiEstimate);
  /* Un faltante no es cero. El motor original escribe 0.00 donde el Maestro no trae el estimado (semilla, sin caña, baja rentabilidad) o el TCH de la zafra
     anterior, y lo promedia. Acá se corrige lo que se ve, con la misma cuenta de Estimados; los datos y el motor no cambian. */
  let lotsByCode=null;
  function repairMissing(host){
    const producers=window.CRONO_DATA?.producers||[];if(lotsByCode?.src!==producers)lotsByCode={src:producers,map:new Map(producers.flatMap(p=>p.details).map(r=>[String(r.codLote),r]))};
    const P=window.CASUR_PREVIOUS,put=(n,v)=>{if(n&&n.textContent!==v)n.textContent=v;},zero=n=>/^0(\.0+)?(\s*t)?$/.test(n?.textContent.trim()||'');
    const previous=(cell,state,r)=>{if(!cell||Number(r.tch)>0)return;const v=P.lot(r),n=cell.querySelector('.tch-val')||cell,s=state&&(state.querySelector('.detail-status,.pill,span')||state);put(n,v==null?dash:fmt(v));if(n!==cell)n.className='tch-val '+P.tone(v);
      if(s&&s.textContent.trim()!==P.status(v)){s.textContent=P.status(v);['good','warn','bad','neu'].forEach(t=>s.classList.remove(t));s.classList.add(P.tone(v));}};
    host.querySelectorAll('table').forEach(table=>{const heads=[...table.querySelectorAll('thead th')].map(h=>h.textContent.trim()),est=heads.findIndex(h=>/^TCH est\./.test(h));if(est<0)return;
      const ton=heads.findIndex(h=>/^Ton\. est\./.test(h)),tch=heads.findIndex(h=>/^TCH( real 25\/26| anterior.*)?$/.test(h)),state=heads.findIndex(h=>/^Estado( TCH 25\/26)?$/.test(h));
      table.querySelectorAll('tbody tr').forEach(tr=>{const r=lotsByCode.map.get(tr.querySelector('b')?.textContent.trim());if(!r)return;
        if(!partOf(r).usable)[est,ton].forEach(i=>{const c=tr.children[i];if(zero(c)){put(c,dash);c.classList.add('casur-no-estimate');c.classList.remove('casur-estimate-cell');}});
        previous(tr.children[tch],tr.children[state],r);});});
    const kpi=re=>[...host.querySelectorAll('.kpis .kpi,.crono-multi-kpis .kpi')].filter(k=>re.test(k.querySelector('.label')?.textContent.trim()||'')).map(k=>k.querySelector('strong')),scope=host.dataset.geoScope;
    if(host.querySelector('.crono-multi-kpis')){const rows=window.CASUR_CRONO_SELECTION.capture().keys.map(k=>{const [code,lot]=k.split('::');return producers.find(p=>String(p.code)===code)?.details.find(r=>String(r.suerte)===lot);}).filter(Boolean),v=P.of(rows).tch;kpi(/^TCH real 25\/26/).forEach(n=>put(n,fmt(v)));}
    else if(scope==='farm'){const rows=producers.find(p=>String(p.code)===byId('cronoProducerSelect')?.value)?.details;if(rows)kpi(/^TCH Z Ant/i).forEach(n=>put(n,(v=>v==null?dash:fmt(v))(P.of(rows).tch)));}
    else if(scope==='lot'){const r=lotsByCode.map.get(String(host.dataset.geoLotId));if(r){if(!(Number(r.tch)>0))kpi(/^TCH Z Ant/i).forEach(n=>{const v=P.lot(r),t=n.querySelector('.tch-val')||n;put(t,v==null?dash:fmt(v));if(t!==n)t.className='tch-val '+P.tone(v);});if(!partOf(r).usable)kpi(/^TCH Estim/i).forEach(n=>{if(zero(n))put(n,dash);});}}
  }
  function installIteration03() {
    if(!byId('cronoMultiCount')){setTimeout(installIteration03,100);return;}
    const host=byId('cronoContent'),input=byId('cronoQ'),box=byId('cronoSuggestions');
    const season=()=>window.CRONO_DATA?.meta?.estimateSeason||'N/D';
    const search=byId('cronoQ').closest('.searchbox'),options=presentation(el('details','context-search-options'));options.append(el('summary','','Selección múltiple'));
    // UX13: #cronoQ is the single visible finder. The farm SELECT stays in the DOM as the
    // internal state control (renderers and multi-selection read it) but is not shown twice.
    const selector=byId('cronoProducerSelect'),actions=byId('cronoMultiToggle')?.closest('.crono-actions');if(selector){selector.classList.add('ux13-internal-select');selector.tabIndex=-1;selector.setAttribute('aria-hidden','true');options.append(selector);}if(actions)options.append(actions);search.after(options);input.placeholder='Buscar finca o lote…';

    const tray=document.createElement('div');tray.id='maestroSelectionTray';tray.className='no-print export-excluded';tray.dataset.exportExclude='true';byId('cronoMultiBar')?.after(tray);
    const selection=()=>window.CASUR_CRONO_SELECTION.capture();
    const updateTray=()=>{tray.replaceChildren();const state=selection();tray.hidden=!state.mode&&!state.keys.length;const title=document.createElement('b');title.textContent=state.keys.length+' lotes seleccionados';tray.append(title);state.keys.forEach(key=>{const [code,lot]=key.split('::');const p=window.CRONO_DATA.producers.find(p=>String(p.code)===code),r=p?.details.find(r=>String(r.suerte)===lot);const b=document.createElement('button');b.type='button';b.textContent=(r?.codLote||key)+' ×';b.setAttribute('aria-label','Quitar '+(r?.codLote||key));b.onclick=()=>{window.toggleCronoSuerteSelection(key,false);updateTray();};tray.append(b);});for(const[label,fn]of[['Limpiar selección',()=>window.clearCronoMultiSelection()],['Aplicar selección',()=>window.renderCronoMultiSummary()]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{fn();updateTray();};tray.append(b);}};
    new MutationObserver(updateTray).observe(byId('cronoMultiCount'),{childList:true});updateTray();
    const clearSearch=presentation(button('🧹',()=>{input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));input.focus({preventScroll:true});}));clearSearch.setAttribute('aria-label','Limpiar búsqueda');clearSearch.title='Limpiar búsqueda';clearSearch.classList.add('ux04-clear-search');search.append(clearSearch);
    guardSuggestionBlur(input,box,'hideCronoSuggestions');
    input.addEventListener('focus',()=>{if(!selection().mode&&input.value){input.select();window.showCronoSuggestions();}});
    const reopen=()=>{input.value='';input.focus({preventScroll:true});box.replaceChildren(el('div','ux04-search-prompt','Escribí un código o nombre para agregar otro lote.'));box.style.display='block';updateTray();};
    let priorKeys='';box.addEventListener('pointerdown',e=>{if(selection().mode){priorKeys=JSON.stringify(selection().keys);e.preventDefault();}});
    box.addEventListener('click',()=>{if(selection().mode)queueMicrotask(()=>{if(JSON.stringify(selection().keys)!==priorKeys)reopen();});});
    input.addEventListener('keydown',e=>{if(e.key!=='Enter'||!selection().mode)return;e.preventDefault();e.stopImmediatePropagation();const raw=input.value.trim();const rows=window.CRONO_DATA.producers.flatMap(p=>p.details);const row=rows.find(r=>String(r.codLote)===raw);if(row){window.toggleCronoSuerteSelection(String(row.code)+'::'+String(row.suerte),true);reopen();}else{window.showCronoSuggestions();}},true);
    const sumStrip=rows=>{const s=window.CASUR_CRONO_PARTICIPATION.summary(rows);const n=document.createElement('div');n.className='maestro-scope-strip no-print export-excluded';n.dataset.exportExclude='true';n.textContent='Molienda '+fmt(s.millingArea)+' ha · '+fmt(s.millingLots,0)+' lotes   |   Semilla '+fmt(s.seedArea)+' ha · '+fmt(s.seedLots,0)+' lotes   |   Cobertura '+fmt(s.coberturaEstimadoAreaPct)+' %   |   Catálogo '+fmt(s.catalogLots,0);return n;};
    let farmMap=null,mapRoot=null;
    const refresh=()=>{
      if(mapRoot&&!mapRoot.isConnected){farmMap?.destroy();farmMap=null;mapRoot=null;}
      repairMissing(host);
      const general=host.querySelector('.crono-general-kpis');
      if(general&&!host.querySelector('.maestro-general-hero')){
        const hero=document.createElement('div');hero.className='maestro-general-hero no-print export-excluded';hero.dataset.exportExclude='true';const h=document.createElement('h2');h.textContent='Cronológico General';const p=document.createElement('p');p.textContent='Área y estimados · Zafra '+season();hero.append(h,p);general.before(hero);

      }
      const root=host.querySelector('#cronoPrintPanel');
      if(root&&host.dataset.geoScope==='farm'&&!root.dataset.premiumFarm){
        root.dataset.premiumFarm='true';const producer=window.CRONO_DATA.producers.find(p=>String(p.code)===byId('cronoProducerSelect').value);if(!producer)return;
        const band=root.querySelector('.ficha-band');band.querySelector('h2').textContent=producer.name;
        const charts=root.querySelector('.crono-summary-grid'),table=root.querySelector('.table-wrap');charts?.classList.add('premium-original-analysis');table?.classList.add('premium-original-analysis');
        const mapPanel=presentation(el('section','maestro-farm-map maestro-panel-inactive'));mapPanel.innerHTML='<div id="maestroFarmMap"></div><small></small>';mapRoot=mapPanel;
        const scopeSummary=window.CASUR_CRONO_PARTICIPATION.summary(producer.details),overview=presentation(el('section','ux09-farm-overview'));
        const original=root.querySelector('.kpis'),sourceKpi=pattern=>[...original.querySelectorAll('.kpi')].find(k=>pattern.test(k.querySelector('.label')?.textContent||'')),readKpi=pattern=>sourceKpi(pattern)?.querySelector('strong')?.textContent.trim()||'N/D';
        const knownArea=producer.details.some(r=>r.sourcePresence==='present'&&[r.inventoryArea,r.area].every(v=>v===null||v===undefined||String(v).trim()===''||!Number.isFinite(Number(v))))?null:producer.details.reduce((sum,r)=>sum+window.CASUR_OPERATIONAL_IMPORT.participation(r).activeArea,0);
        const metrics=el('dl','ux09-farm-metrics');[['Área activa',fmt(knownArea)+' ha'],['TCH oficial Z'+(scopeSummary.estimateSeason||'N/D'),fmt(scopeSummary.estimateTch)+' t/ha'],['TCH zafra pasada Z25/26',(v=>v==null?dash:fmt(v)+' t/ha')(window.CASUR_PREVIOUS.of(producer.details).tch)],['Edad ponderada',readKpi(/Edad ponderada/i)]].forEach(([label,value])=>{const item=el('div',/^TCH oficial/.test(label)?'ux-est-dup':'');item.append(el('dt','',label),el('dd','',value));metrics.append(item);});overview.append(el('h3','','Datos de la finca'),metrics);
        // UX13: concise farm composition instead of «Detalle complementario» paragraphs.
        const composition=el('section','ux13-composition');composition.setAttribute('aria-label','Composición de la finca');composition.append(el('h4','','Composición de la finca'));
        const compositionTotal=(scopeSummary.millingArea||0)+(scopeSummary.seedArea||0),shareOf=a=>compositionTotal>0?fmt(a/compositionTotal*100,1)+' %':'N/D',track=el('div','ux13-composition-bar'),legend=el('ul','ux13-composition-legend');track.setAttribute('aria-hidden','true');
        [['milling','Molienda',scopeSummary.millingArea,scopeSummary.millingLots],['seed','Semilla',scopeSummary.seedArea,scopeSummary.seedLots]].forEach(([kind,name,area,lots])=>{if(!(lots>0))return;const seg=el('i','ux13-seg-'+kind);seg.style.width=(compositionTotal>0?area/compositionTotal*100:0)+'%';track.append(seg);const item=el('li','ux13-'+kind);item.append(el('b','',name),el('span','',fmt(area)+' ha · '+fmt(lots,0)+(lots===1?' lote':' lotes')),el('small','',shareOf(area)));legend.append(item);});
        if(compositionTotal>0)composition.append(track);composition.append(legend);
        const extra=[];if(scopeSummary.estimateState==='applied'&&scopeSummary.pendingMillingLots>0)extra.push('Molienda sin estimado: '+fmt(scopeSummary.pendingMillingArea)+' ha · '+fmt(scopeSummary.pendingMillingLots,0)+' lotes');if(scopeSummary.inactiveLots>0)extra.push(fmt(scopeSummary.inactiveLots,0)+' lotes del catálogo sin área activa');const distance=sourceKpi(/Distancia/i);if(distance)extra.push('Distancia ponderada: '+readKpi(/Distancia/i));
        overview.append(composition);
        // UX13 P2: farm facts that are not Molienda/Semilla composition live in a secondary disclosure.
        if(extra.length){const more=el('details','ux13-farm-more'),list=el('ul','ux13-farm-more-list');more.append(el('summary','','Otros datos de finca'));extra.forEach(t=>list.append(el('li','',t)));more.append(list);overview.append(more);}original.classList.add('ux09-farm-original');original.after(overview);
        const explorer=contextualExplorer(producer.details,'farm-'+producer.code,{farm:true,mapPanel,table});explorer.append(mapPanel);overview.after(explorer);
        // Secondary actions live in the farm band: compact Mapa / Histórico next to the single «Exportar».
        const bandActions=presentation(el('div','ux13-band-actions')),mapAction=button('Mapa',()=>{const showing=explorer.dataset.objective==='map';explorer.setObjective(showing?(mapAction.dataset.previous||'area'):'map');if(!showing)mapPanel.scrollIntoView({block:'start',behavior:'instant'});});
        mapAction.dataset.previous='area';mapAction.className='ux13-band-action';mapAction.insertAdjacentHTML('afterbegin',icon('map'));mapAction.setAttribute('aria-label','Mapa de la finca '+producer.name);mapAction.title='Mapa de la finca';
        const historyAction=button('Histórico',()=>{activate('historico');window.renderEntity?.(String(producer.code));});historyAction.className='ux13-band-action';historyAction.insertAdjacentHTML('afterbegin',icon('clock'));historyAction.setAttribute('aria-label','Histórico de '+producer.name);historyAction.title='Histórico de la finca';
        explorer.onObjective=key=>{mapAction.setAttribute('aria-pressed',String(key==='map'));if(key!=='map')mapAction.dataset.previous=key;};explorer.onObjective(explorer.dataset.objective);
        bandActions.append(mapAction,historyAction);(band.querySelector('.ficha-actions')||band).prepend(bandActions);
        let farmMapFitted=false;const fitVisibleFarmMap=()=>{if(farmMapFitted||!farmMap||mapPanel.classList.contains('maestro-panel-inactive'))return;farmMapFitted=farmMap.fitToData();};mapPanel.addEventListener('casur:map-visible',fitVisibleFarmMap);(async()=>{try{const features=await window.CASUR_GEO_DATA.getLotGeometries(producer.details.map(r=>r.codLote));if(!mapPanel.isConnected)return;if(!features.length){mapPanel.querySelector('small').textContent='Esta finca no tiene polígonos en el mapa.';return;}farmMap=window.createCasurMap(mapPanel.querySelector('div'),{ariaLabel:'Mapa de '+producer.name,autoFit:false});farmMap.setLots(features);requestAnimationFrame(fitVisibleFarmMap);}catch(e){console.warn('[Maestro] mapa de la finca',e);if(mapPanel.isConnected)mapPanel.querySelector('small').textContent='No se pudo abrir el mapa. Probá de nuevo con conexión.';}})();
      }
      installReportMenus(host);
      // Plan Z26/27 (#67): the harvest-plan KPI names its season, on screen and in exports.
      const planLabel='Fecha para cosecha '+season();
      host.querySelectorAll('.casur-proposal-kpi > .label').forEach(n=>{if(/^Fecha para cosecha$/.test(n.textContent.trim()))n.textContent=planLabel;});
      paintMultiEstimate();
      // Selección múltiple: la fecha de cada lote es la del plan de cosecha, no la que traía el aforo.
      const planned=window.CASUR_DECEMBER;if(planned?.hasPlan?.())host.querySelectorAll('.crono-multi-result-table tbody tr').forEach(tr=>{const code=tr.children[1]?.textContent.trim(),small=tr.children[3]?.querySelector('small');if(!small)return;const p=planned.plan(code),text=p?.day?'Programado: '+window.CASUR_CRONO_PARTICIPATION.formatDate(p.day)+(p.cutType?' · '+p.cutType:''):'Sin programar';if(small.textContent!==text)small.textContent=text;});
      if(root&&host.dataset.geoScope==='lot'){
        const record=window.CRONO_DATA?.producers?.flatMap(p=>p.details).find(r=>String(r.codLote)===String(host.dataset.geoLotId));
        const facts=root.querySelector('.premium-ficha-info .context-technical-facts');
        // Sowing (N) and last cut (O) are crop-cycle dates, distinct from the scheduled harvest date (BE).
        if(record&&facts&&!facts.querySelector('.ux13-cycle-date'))[['F. siembra',record.fSiembra],['F. último corte',record.fUltCte]].forEach(([name,iso])=>{const pair=presentation(el('div','ux13-cycle-date'));pair.append(el('dt','',name),el('dd','',iso?window.CASUR_CRONO_PARTICIPATION.formatDate(iso):dash));facts.prepend(pair);});
        const alert=(window.CRONO_DATA?.operational?.planAlerts||[]).find(a=>String(a.key)===String(host.dataset.geoLotId)),kpi=root.querySelector('.casur-proposal-kpi');
        if(alert&&kpi&&!kpi.querySelector('.ux13-plan-alert')){const note=presentation(el('small','ux13-plan-alert','Revisar con Programación: '+fmt(alert.months)+' meses desde '+window.CASUR_CRONO_PARTICIPATION.formatDate(alert.base)));note.setAttribute('role','note');kpi.append(note);}
        root.querySelectorAll('.single-suerte-kpis .kpi').forEach(k=>{const label=k.querySelector('.label')?.textContent||'';let key=/TCH\s*Estim/i.test(label)?'estimate':/Fecha.*cosecha/i.test(label)?'proposal':/Área activa/i.test(label)?'area':/Edad actual/i.test(label)?'age':/TCH.*Ant/i.test(label)?'previous':/Variedad/i.test(label)?'variety':'';if(key)k.dataset.ux09Kpi=key;});
        const previous=root.querySelector('[data-ux09-kpi="previous"]'),technical=root.querySelector('.premium-ficha-info');if(previous&&technical&&!technical.querySelector('.ux09-previous')){const entry=presentation(el('p','ux09-previous'));entry.append(el('span','',previous.querySelector('.label')?.textContent.trim()||'TCH anterior'),el('strong','',previous.querySelector('strong')?.textContent.trim()||'N/D'));technical.append(entry);}
      }
      host.querySelectorAll('.crono-general-kpis .kpi,.kpis .kpi,.ficha-actions .ico').forEach((n,i)=>{if(n.dataset.premiumIcon)return;n.dataset.premiumIcon='1';if(n.classList.contains('ico'))n.innerHTML=icon(n.closest('.pdf')?'pdf':n.closest('.image')?'image':n.closest('[data-casur-geo-action]')?'map':'table');else {const label=n.querySelector('.label');if(label)label.insertAdjacentHTML('afterbegin',icon(/TON\./i.test(label.textContent)?'truck':/TCH/.test(label.textContent)?'chart':/\bEDAD\b|FECHA/i.test(label.textContent)?'clock':/DISTANCIA/i.test(label.textContent)?'map':'leaf'));}});
      host.querySelectorAll('.maestro-ficha-tabs button').forEach(b=>{if(!b.querySelector('svg'))b.insertAdjacentHTML('afterbegin',icon(/Mapa/.test(b.textContent)?'map':/Estimados/.test(b.textContent)?'chart':/finca|Suertes|Lotes|tabla/i.test(b.textContent)?'table':/gráfico/i.test(b.textContent)?'chart':'leaf'));});
      const label=byId('maestro-general-tab-tch');if(label&&label.textContent!=='Estimados Z'+season())label.textContent='Estimados Z'+season();

      host.querySelectorAll('.hrow').forEach(row=>{if(row.dataset.premiumTooltip)return;row.dataset.premiumTooltip='1';row.tabIndex=0;row.title=row.getAttribute('aria-label')||row.textContent.trim();});
    };
    new MutationObserver(refresh).observe(host,{childList:true,subtree:true});refresh();
    const summaryTab=byId('maestro-summary-tab-tch');if(summaryTab)summaryTab.textContent='Estimados Z'+season();

  }

  // Present operational state without exposing internal generation identifiers.
  function presentOperationalStatus() {
    const strip = document.querySelector('.casur-release-strip');
    if (!strip) return;
    // Source decisions must remain reachable from every Maestro view.
    if (strip.previousElementSibling?.tagName !== 'HEADER') document.querySelector('header')?.after(strip);
    const kind = document.getElementById('casurReleaseKind');
    const local = /^(Generación local aprobada|Este equipo usa datos cargados acá)/.test(kind?.textContent || '');
    if (strip.dataset.local !== String(local)) strip.dataset.local = String(local);
    const status = document.getElementById('casurDataStatus');
    if (!status) return;
    const current = status.textContent;
    let readable = current;
    if (/^Generación local conservada\. Oficial disponible:/.test(current)) readable = 'Hay datos publicados más nuevos que los de este equipo.';
    if (/^Datos oficiales CASUR actualizados ·/.test(current)) readable = 'Datos publicados actualizados.';
    if (readable !== current) status.textContent = readable;
  }

  function init() {
    new MutationObserver(presentOperationalStatus).observe(document.body, {childList:true, subtree:true, characterData:true});
    presentOperationalStatus();
    const home = byId('homeSection'), header = document.querySelector('header');
    if (!home || !header || byId('maestroTabs')) return;
    if (!byId('cosechaSection')) { const panel = document.createElement('section'); panel.id = 'cosechaSection'; panel.className = 'no-print export-excluded'; panel.dataset.exportExclude = 'true'; panel.dataset.masterRuntimeOnly = 'true'; document.querySelector('main')?.append(panel); }
    const nav = document.createElement('div'); nav.id = 'maestroTabs'; nav.className = 'maestro-tabs no-print export-excluded';
    nav.dataset.exportExclude = 'true'; nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Vistas del Maestro de Lotes');
    views.forEach(([view, label, id]) => {
      const button = document.createElement('button'); button.type = 'button'; button.id = 'maestro-tab-' + view;
      button.dataset.maestroTab = view; button.setAttribute('role', 'tab'); button.setAttribute('aria-controls', id);
      button.textContent = label; button.setAttribute('aria-label',label); button.hidden = !allowed(view); button.addEventListener('click', () => activate(view));
      nav.append(button);
      const panel = byId(id); if (panel) { panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', button.id); }
    });
    nav.addEventListener('keydown', event => {
      const tabs = [...nav.querySelectorAll('button')].filter(b => !b.hidden);
      const i = tabs.indexOf(document.activeElement); if (i < 0) return;
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
        : ['ArrowRight','ArrowDown'].includes(event.key) ? (i + 1) % tabs.length : ['ArrowLeft','ArrowUp'].includes(event.key) ? (i + tabs.length - 1) % tabs.length : -1;
      if (index < 0) return; event.preventDefault(); tabs[index].focus(); tabs[index].click();
    });
    // Paleta institucional predeterminada. El selector de apariencia se retira
    // para liberar espacio; no cambia datos, motor, informes ni navegación.
    document.body.dataset.maestroTheme = 'claro';
    const sidebar = document.createElement('aside'); sidebar.id = 'maestroSidebar'; sidebar.className = 'no-print export-excluded';
    sidebar.innerHTML = '<div class="maestro-sidebar-brand"><img src="../../shared/assets/brand/casur-logo.png" alt="CASUR"></div><div class="maestro-sidebar-foot"><b>CASUR</b><span>Negocios de Caña</span><small>Producción eficiente y sostenible</small></div>';
    sidebar.querySelector('.maestro-sidebar-brand').after(nav); document.body.append(sidebar);
    const tools=document.createElement('div');tools.className='maestro-sidebar-tools';const launcher=byId('masterAdminLauncher');if(launcher){sidebar.querySelector('.maestro-sidebar-foot').before(tools);tools.append(launcher);}
    nav.setAttribute('aria-orientation','vertical');
    const menu = document.createElement('button'); menu.type='button'; menu.id='maestroMenu'; menu.innerHTML=icon('menu'); menu.setAttribute('aria-label','Abrir navegación'); menu.setAttribute('aria-controls','maestroSidebar'); menu.setAttribute('aria-expanded','false');
    header.querySelector('.head')?.prepend(menu);
    const shade=document.createElement('button'); shade.id='maestroShade'; shade.type='button'; shade.setAttribute('aria-label','Cerrar navegación'); shade.hidden=true; document.body.append(shade);
    const compact=matchMedia('(max-width:800px)');
    const rail=document.createElement('button');rail.type='button';rail.id='maestroRailToggle';rail.innerHTML=icon('rail');rail.setAttribute('aria-controls','maestroSidebar');sidebar.querySelector('.maestro-sidebar-brand').after(rail);
    const setRail=collapsed=>{document.body.classList.toggle('maestro-rail',collapsed);rail.setAttribute('aria-expanded',String(!collapsed));rail.title=collapsed?'Expandir panel':'Contraer panel';rail.setAttribute('aria-label',rail.title);};
    try{setRail(sessionStorage.getItem('casur.maestro.rail')==='1');}catch{}
    rail.onclick=()=>{const collapsed=!document.body.classList.contains('maestro-rail');setRail(collapsed);try{sessionStorage.setItem('casur.maestro.rail',collapsed?'1':'0');}catch{}window.dispatchEvent(new Event('resize'));};
    nav.querySelectorAll('button').forEach(b=>{b.title=b.textContent;const label=document.createElement('span');label.textContent=b.textContent;b.replaceChildren(label);});
    const closeMenu=()=>{document.body.classList.remove('maestro-menu-open');menu.setAttribute('aria-expanded','false');shade.hidden=true;sidebar.inert=compact.matches;};
    compact.addEventListener('change',closeMenu);closeMenu();
    menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';document.body.classList.toggle('maestro-menu-open',open);menu.setAttribute('aria-expanded',String(open));shade.hidden=!open;sidebar.inert=!open&&compact.matches;if(open)nav.querySelector('[aria-selected=true]')?.focus();});
    shade.addEventListener('click',()=>{closeMenu();menu.focus();});
    nav.addEventListener('click',closeMenu);
    document.addEventListener('keydown',e=>{if(menu.getAttribute('aria-expanded')!=='true')return;if(e.key==='Escape'){closeMenu();menu.focus();}else if(e.key==='Tab'){e.preventDefault();nav.querySelector('[aria-selected=true]')?.focus();}});
    const moduleTitle = header.querySelector('.brand-title h1'); if (moduleTitle) moduleTitle.textContent = 'Maestro de Lotes';
    // En teléfono el encabezado dice en qué vista se está; en computadora ya lo marca el menú lateral.
    const viewName = document.createElement('b'); viewName.id = 'maestroViewName'; viewName.setAttribute('aria-live', 'polite'); header.querySelector('.head')?.append(viewName);
    const secondary=document.createElement('img');secondary.src='assets/negocios-de-cana.webp';secondary.alt='Negocios de Caña CASUR';secondary.width=512;secondary.height=512;secondary.className='maestro-secondary-logo';header.querySelector('.brand')?.prepend(secondary);
    nav.querySelectorAll('button').forEach((button,i)=>button.insertAdjacentHTML('afterbegin',icon(['home','table','clock','map','chart','truck'][i])));
    const title = home.querySelector('h2'); if (title) title.textContent = 'Resumen de producción';
    const subtitle = home.querySelector('.hero-copy p'); if (subtitle) { subtitle.id = 'maestroSummarySeason'; subtitle.textContent = 'Zafra vigente'; }
    const summary = document.createElement('section'); summary.id = 'maestroSummary'; summary.setAttribute('aria-label', 'Indicadores de la zafra'); summary.setAttribute('aria-busy', 'true');
    summary.innerHTML = '<div class="maestro-kpis"></div><div class="ux-resumen-row"><section id="maestroAmbitos"></section><div class="ux-resumen-side"><div id="maestroDashboardContent"></div><details class="maestro-population"></details></div></div>';
    summary.querySelector('.maestro-population').open = innerWidth >= 1100;   // en escritorio hay lugar para verla sin tocar nada
    home.querySelector('#moduleAccess')?.before(summary);
    const hero=document.createElement('div');hero.className='maestro-summary-hero';
    const copy=home.querySelector('.hero-copy');if(copy){copy.before(hero);hero.append(copy);}
    // La cifra principal son las toneladas estimadas; el área y la zafra anterior la acompañan.
    summary.querySelector('.maestro-kpis').innerHTML=[
      ['truck','Toneladas estimadas','maestroEstimateTons','maestroEstimateScope','Toneladas estimadas en octubre para los lotes de molienda.'],
      ['chart','TCH estimado','maestroEstimateTch','maestroEstimateSource','Toneladas ÷ área de molienda con estimado. La semilla no entra.'],
      ['leaf','Área activa total','maestroActiveArea','maestroActiveLots','Molienda y semilla. No incluye lotes sin caña.'],
      ['clock','TCH anterior Z25/26','maestroPreviousTch','','Toneladas por hectárea cosechadas en la zafra 25/26.']
    ].map(([symbol,label,id,smallId,help],i)=>`<article class="maestro-kpi ${i===0?'maestro-kpi-primary':''}"><div class="maestro-kpi-icon">${icon(symbol)}</div><div class="maestro-kpi-copy"><span ${i===0?'id="maestroTonsLabel"':i===1?'id="maestroTchLabel"':''}>${label}</span> <button type="button" class="maestro-info" popovertarget="maestro-help-${i}" aria-label="Definición de ${label}">${icon('info')}</button><strong id="${id}">—</strong>${smallId?`<small id="${smallId}"></small>`:''}</div><div id="maestro-help-${i}" popover class="maestro-help"><b>${label}</b><p>${help}</p><button type="button" popovertarget="maestro-help-${i}" popovertargetaction="hide">Cerrar</button></div></article>`).join('');
    summary.querySelector('.maestro-population').innerHTML='<summary>Molienda, semilla y cobertura</summary><div class="maestro-population-detail"><span>Molienda <b id="maestroMillingArea"></b> · <b id="maestroMilling"></b> lotes</span><span>Semilla <b id="maestroSeedArea"></b> · <b id="maestroSeed"></b> lotes</span><span>Catálogo <b id="maestroCatalog"></b></span><span id="maestroCoverage"></span><span id="maestroPending"></span><div id="maestroComposition" aria-label="Composición del área activa: molienda y semilla"></div></div>';
    const dashboard=document.createElement('section');dashboard.id='maestroDashboard';dashboard.dataset.panel='area';dashboard.innerHTML='<nav class="ux09-hub-actions" aria-label="Accesos de consulta"></nav>';
    summary.after(dashboard);
    const hub=dashboard.querySelector('.ux09-hub-actions');
    const hubCard=(title,description,iconName,action)=>{const card=button('',action),glyph=el('span','ux09-hub-icon'),copy=el('span','ux09-hub-copy');glyph.innerHTML=icon(iconName);copy.append(el('strong','',title),el('small','',description));card.append(glyph,copy,el('span','ux09-hub-arrow','›'));return card;};
    hub.append(hubCard('Cronológico','Fincas y lotes','table',()=>{explorerStates.set('general',{objective:'area',dimension:'zona',secondary:'zona',scope:[]});activate('cronologico');window.renderCronoHome();}),hubCard('Histórico','Zafras, TCH y KATM','clock',()=>activate('historico')),
      // Third access: opens the existing Estimados objective of the Cronológico General (no new view or engine).
      hubCard('Estimados Z'+(window.CRONO_DATA?.meta?.estimateSeason||'26/27'),'TCH, plan de cosecha y ranking','leaf',()=>openEstimatesShortcut()));
    hub.lastElementChild.dataset.hub='estimados';
    hub.append(hubCard('Cosecha','Programa, avance y mapa','truck',()=>activate('cosecha')));hub.lastElementChild.dataset.hub='cosecha';
    const analysis = document.createElement('button'); analysis.type = 'button'; analysis.className = 'hero-module-card module-analysis';
    analysis.innerHTML = '<span class="hero-module-icon">4</span><span class="hero-module-copy"><span class="hero-module-kicker">Lectura gerencial</span><strong>Análisis</strong><small>Tendencias, variedades, TCH × KATM, prioridades y maquila.</small></span>';
    analysis.hidden = !allowed('analisis'); analysis.addEventListener('click', () => activate('analisis')); byId('moduleAccess')?.append(analysis);
    const trail = document.createElement('div'); trail.className = 'maestro-crono-trail no-print export-excluded'; trail.dataset.exportExclude = 'true';
    trail.innerHTML = '<div><button type="button" id="maestroGeneral">Todo CASUR</button><button type="button" id="maestroZone" hidden>Zona</button><span aria-hidden="true"> / </span><b id="maestroCronoLocation">Todo CASUR</b></div><button type="button" id="maestroBackFarm" hidden>Volver a la finca</button>';
    byId('cronoSection')?.querySelector('.accordion-body')?.prepend(trail);
    byId('maestroGeneral').addEventListener('click', () => { ux09ReturnContext=null;window.renderCronoHome?.(); updateTrail(); });
    byId('maestroCronoLocation').before(byId('maestroBackFarm'));
    const contextualBack=presentation(button('Volver al análisis',()=>{if(!ux09ReturnContext)return;const saved=ux09ReturnContext;ux09ReturnContext=null;explorerStates.set('general',saved.state);window.renderCronoHome();requestAnimationFrame(()=>window.scrollTo({top:saved.scroll,behavior:'instant'}));}));contextualBack.id='ux09ReturnAnalysis';contextualBack.hidden=true;byId('maestroCronoLocation').before(contextualBack);
    new MutationObserver(()=>{contextualBack.hidden=!(ux09ReturnContext&&['lot','farm'].includes(byId('cronoContent').dataset.geoScope));}).observe(byId('cronoContent'),{childList:true,subtree:true,attributes:true,attributeFilter:['data-geo-scope']});

    byId('maestroBackFarm').addEventListener('click', () => { const code = byId('cronoProducerSelect')?.value; if (code) window.renderCronoProducer?.(code); });

    // Original entry points remain available to shell/deep links and old buttons.
    const originalNav = window.nav;
    window.nav = function (id, ...args) {
      const view = views.find(v => v[2] === id)?.[0];
      if (view) return activate(view);
      return originalNav?.call(this, id, ...args);
    };
    window.openCronoPanel = () => activate('cronologico');
    window.goHistoricoModule = () => activate('historico');
    window.goZoneModule = () => activate('zonas');
    // Programmatic drill-through (including TCH) reveals its original panel.
    for (const [fn, view] of [['renderEntity', 'historico'], ['selectCronoProducer', 'cronologico'], ['selectCronoSuerteSuggestion', 'cronologico'], ['viewCronoSuerte', 'cronologico']]) {
      const original = window[fn]; if (typeof original !== 'function') continue;
      window[fn] = function (...args) { activate(view, {restoring:true, scroll:false}); return original.apply(this, args); };
    }
    // Preserve technical authorization: the original launcher/guard still runs.
    byId('masterUpdateSection')?.addEventListener('toggle', event => {
      document.body.classList.toggle('maestro-admin-open', event.target.open && !event.target.classList.contains('is-locked'));
    });
    // Shortcuts reference existing nodes; no report reparenting or chart rebuilding.
    for (const id of ['cronoContent', 'fichaContent']) {
      const host = byId(id); if (!host) continue;
      const links = document.createElement('nav');
      links.className = 'maestro-report-links no-print export-excluded';
      links.dataset.exportExclude = 'true'; links.setAttribute('aria-label', 'Accesos a la ficha');
      host.before(links);
      const search = host.parentElement.querySelector('.searchbox');
      const query = document.createElement('div'); query.className='maestro-query no-print export-excluded'; query.dataset.exportExclude='true';
      search.before(query); query.append(search);
      let rendered = null;
      const compactQuery = () => {
        const report=host.firstElementChild;
        if(report===rendered) return; rendered=report;
        if(host.querySelector('#cronoPrintPanel, #printPanel, .hist-multi-summary-root')) {
          query.setAttribute('aria-label','Cambiar consulta de finca o lote');
        }
      };
      new MutationObserver(compactQuery).observe(host,{childList:true});
      const refreshLinks = () => {
        links.replaceChildren();
        if (id === 'cronoContent') { links.hidden=true; updateTrail(); return; }
        for (const [label, selector] of [['Indicadores', '.kpis, .crono-multi-kpis'], ['Gráficos', '.crono-trend-card, .chart-wrap, .crono-summary-grid'], ['Detalle', '.table-wrap'], ['Mapa y exportación', '[data-casur-export-kind]']]) {
          const target = host.querySelector(selector); if (!target) continue;
          const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
          button.addEventListener('click', () => { target.scrollIntoView({block:'start',behavior:'instant'}); target.setAttribute('tabindex','-1'); target.focus({preventScroll:true}); });
          links.append(button);
        }
        links.hidden = !links.childElementCount;
        updateTrail();
      };
      new MutationObserver(refreshLinks).observe(host, {childList:true,subtree:true});
      refreshLinks();
    }
    // Present existing sections as a single active view, preserving their DOM and engines.
    const tabSections=(sectionId,ids,labels)=>{const section=byId(sectionId);if(!section)return;const panels=ids.map(id=>byId(id)).filter(p=>p&&section.contains(p));if(!panels.length||section.querySelector('.ux09-section-tabs'))return;const nav=presentation(el('nav','ux09-section-tabs'));nav.setAttribute('aria-label',sectionId==='zoneMainSection'?'Vistas de zonas':'Vistas de análisis');
      const show=id=>{panels.forEach(p=>{const on=p.id===id;p.classList.toggle('ux09-view-inactive',!on);p.open=on;});nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.target===id)));window.dispatchEvent(new Event('resize'));};
      panels.forEach(p=>{p.classList.add('ux09-tabbed-panel');const b=button(labels[p.id]||p.querySelector('summary')?.textContent.trim().split('\n')[0]||p.id,()=>show(p.id));b.dataset.target=p.id;nav.append(b);});const hint=presentation(el('p','ux09-tabs-hint','Deslizá para ver más secciones →'));panels[0].before(nav,hint);show(panels[0].id);};
    tabSections('zoneMainSection',['cronoZoneSection','zoneAnalysisSection'],{cronoZoneSection:'Cronológico',zoneAnalysisSection:'Histórico'});
    tabSections('executiveAnalysisSection',['summaryAcc','trendAcc','committeeAcc','priorityAcc','potentialAcc','renewalAcc','chartsAcc','matrixAcc','zoneAcc','bestAcc','fallingAcc','techAcc','maquilaAcc'],{summaryAcc:'Resumen',trendAcc:'Tendencia TCH',committeeAcc:'Decisiones',priorityAcc:'Prioridades',potentialAcc:'Oportunidades',renewalAcc:'Renovación',chartsAcc:'Variedades',matrixAcc:'TCH × KATM',zoneAcc:'Zonas',bestAcc:'Mejores desempeños',fallingAcc:'Caídas',techAcc:'Vista técnica',maquilaAcc:'Maquila'});
    new MutationObserver(()=>{tabSections('executiveAnalysisSection',['summaryAcc','trendAcc','committeeAcc','priorityAcc','potentialAcc','renewalAcc','chartsAcc','matrixAcc','zoneAcc','bestAcc','fallingAcc','techAcc','maquilaAcc'],{summaryAcc:'Resumen',trendAcc:'Tendencia TCH',committeeAcc:'Decisiones',priorityAcc:'Prioridades',potentialAcc:'Oportunidades',renewalAcc:'Renovación',chartsAcc:'Variedades',matrixAcc:'TCH × KATM',zoneAcc:'Zonas',bestAcc:'Mejores desempeños',fallingAcc:'Caídas',techAcc:'Vista técnica',maquilaAcc:'Maquila'});}).observe(byId('executiveAnalysisSection'),{childList:true,subtree:true});
    installSearch('cronoQ', 'cronoSuggestions'); installSearch('q', 'searchSuggestions');
    installPremiumFicha();
    installGeneralPanels();
    installIteration03();
    installHistoricoUx13();
    installZonaUx13();
    installZonaUx14();
    installZonaHistUx14();
    installAnalisisUx15();
    document.body.classList.add('casur-maestro-premium');
    document.dispatchEvent(new Event('casur-premium-ready'));
    // The shell already owns mobile bottom navigation; keep only module tabs.
    document.body.classList.toggle('maestro-embedded', window.self !== window.top);
    activate('resumen', {scroll:false});
    const refresh = () => { refreshSummary(); updateTrail(); };
    document.addEventListener('casur-production-ready', refresh);
    document.addEventListener('casur-crono-effective-change', refresh);
    document.addEventListener('casur-master-overlay', () => queueMicrotask(refresh));
    window.addEventListener('load', refresh, {once:true});
    window.CASUR_MAESTRO_UX = Object.freeze({ activate, capture: () => active, restore, refresh: refreshSummary });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true}); else init();
})();
/* Capa privada de cosecha (diciembre, plan y semana). Se carga desde acá para no tocar el documento original; sin datos cargados no agrega nada. */
(() => {
  const at = path => new URL(path, document.currentScript.src).href, css = document.createElement('link'), layer = document.createElement('script');
  css.rel = 'stylesheet'; css.href = at('../css/harvest-layer.css'); layer.type = 'module'; layer.src = at('harvest-layer.js');
  const panel = document.createElement('script'); panel.src = at('cosecha-panel.js'); panel.dataset.masterRuntimeOnly = 'true';
  css.dataset.masterRuntimeOnly = layer.dataset.masterRuntimeOnly = 'true'; document.head.append(css, layer, panel);   // no viajan en el HTML que exporta el Módulo técnico
})();
/* Estimado que se muestra y que llevan los informes (docs/ESTANDAR_EDITORIAL_INFORMES.md § 2). El oficial es el de octubre, con la fecha
   efectiva de los datos cargados; optimista y Reestimado Dic. son alternativas no oficiales. El plan de cosecha no es una de ellas: solo
   pone fechas. Va acá porque index.html no se modifica. */
window.CASUR_ESTIMATE_PERIOD = (() => {
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const parts = () => { const m = window.CRONO_DATA?.meta || {}, d = /^\d{4}-(\d{2})-\d{2}/.exec(m.tchEst2627EffectiveDate || ''); return {season: m.estimateSeason || '26/27', month: d ? MONTHS[d[1] - 1] : null, date: d ? window.CASUR_CRONO_PARTICIPATION?.formatDate(d[0]) || d[0] : null}; };
  const text = () => { const p = parts(); return `Estimación Z${p.season}: ${p.month ? `${p.month} · ${p.date}` : 'fecha no registrada'}`; };
  const D = () => window.CASUR_DECEMBER, day = v => window.CASUR_CRONO_PARTICIPATION?.formatDate(v) || v;
  /** Mes de la estimación publicada: «octubre», o «publicado» si los datos no traen fecha. */
  const month = () => parts().month || 'publicado';
  /** Encabezado de un informe: siempre la oficial, y qué alternativas van aparte. `extra`: lista de 'optimista' y 'diciembre'. */
  const report = (extra = []) => text() + (extra.includes('optimista') ? ' · optimista aparte' : '') + (extra.includes('diciembre') ? ' · diciembre aparte' : '');

  /* ---------- Ámbito a la vista ---------- */
  const rowsOf = f => (window.CRONO_DATA?.producers || []).flatMap(p => (p.details || []).filter(r => f(p, r))).map(r => String(r.codLote));
  const cronoScope = () => { const c = document.getElementById('cronoContent'), picked = c?.querySelector('.crono-multi-header') && !c.querySelector('#cronoPrintPanel') ? new Set(window.CASUR_CRONO_SELECTION?.capture().keys || []) : null; if (picked) return {kind: 'multi', codes: rowsOf((p, r) => picked.has(p.code + '::' + r.suerte)), farms: (window.CRONO_DATA?.producers || []).filter(p => p.details?.length && p.details.every(r => picked.has(p.code + '::' + r.suerte))).map(p => String(p.code))};
    const farm = String(document.getElementById('cronoProducerSelect')?.value || ''), s = c?.dataset.geoScope; return s === 'lot' && c.dataset.geoLotId ? {kind: 'lot', codes: [c.dataset.geoLotId]} : s === 'farm' && farm ? {kind: 'farm', codes: rowsOf(p => String(p.code) === farm), farms: [farm]} : undefined; };
  const zoneScope = () => { const z = document.getElementById('cronoZoneSelect')?.value || ''; return {kind: 'zone', codes: rowsOf((p, r) => window.CASUR_AMBITO.has(r.zona || p.zone, z)), farms: null, zone: z}; };
  /** Lo que se está viendo en cada pantalla. En Cronológico General, el ámbito que abrió la persona en Estimados. */
  const scopeOf = kind => /^zona/.test(kind) ? zoneScope() : /^cronologico/.test(kind) ? cronoScope() || window.CASUR_EXPLORER_VIEW?.scope() : undefined;

  /* ---------- Referencia a la vista ----------
     Se comparte con Cosecha en la misma pestaña (sessionStorage). Al abrir la app es siempre la oficial; no cambia los datos ni los informes. */
  const KEY = 'casur-referencia', TO = {diciembre: 'dic'}, FROM = {dic: 'diciembre'}, KEYS = ['octubre', 'optimista', 'diciembre'], NAMES = {octubre: 'Oficial', optimista: 'Optimista', diciembre: 'Reestimado Dic.'};
  let kept = 'octubre'; const wanted = () => { try { const v = sessionStorage.getItem(KEY); if (v === null) return kept = 'octubre'; kept = FROM[v] || v; } catch { /* sin almacenamiento: vale lo elegido en esta página */ } return KEYS.includes(kept) ? kept : 'octubre'; };
  const covers = scope => !!scope && !!D()?.covers(scope.codes, scope), hasOptimistic = () => (window.CRONO_DATA?.producers || []).some(p => (p.details || []).some(r => Number.isFinite(r.forecastOptimistic?.tch)));
  /** Las tres opciones con el motivo de la que no se puede elegir. Diciembre solo cubre productores. */
  const choices = kind => [{key: 'octubre'}, ...(hasOptimistic() ? [{key: 'optimista'}] : []), ...(D()?.covers() ? [{key: 'diciembre', off: covers(scopeOf(kind)) ? '' : 'Solo Productores'}] : [])];
  const options = kind => choices(kind).filter(o => !o.off).map(o => o.key);
  /** Si el ámbito no admite la elegida se muestra la oficial, sin perder la elección. */
  const view = (kind = '') => { const w = wanted(); return w === 'octubre' || options(kind).includes(w) ? w : 'octubre'; };
  const changed = ref => { paint(); document.dispatchEvent(new CustomEvent('casur-estimate-view', {detail: {reference: ref}})); };
  const setView = ref => { kept = KEYS.includes(ref) ? ref : 'octubre'; try { sessionStorage.setItem(KEY, TO[kept] || kept); } catch { /* queda en memoria */ } changed(kept); };
  // La eligió Cosecha, que vive en la misma pestaña.
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) changed(wanted()); });
  /** Rótulo corto de una referencia y su fecha, para acompañar una cifra. */
  const dated = ref => ref === 'diciembre' ? D()?.dates?.().december ? day(D().dates().december) : '' : parts().date || '', caption = ref => ref === 'octubre' ? ['Oficial', dated(ref)].filter(Boolean).join(' · ') : NAMES[ref] + ' · No oficial';
  /** Procedencia de la referencia a la vista: va una sola vez, detrás del icono de información. */
  const origin = ref => { const at = dated(ref); return ref === 'diciembre' ? `Reestimado de diciembre${at ? ' · ' + at : ''}. No oficial: solo lotes de productores evaluados; el resto no se completa.` : ref === 'optimista' ? `Escenario optimista de ${month()}. No oficial.` : `Estimación oficial de la zafra ${parts().season}${at ? `: aforo del ${at}` : ''}. TCH = toneladas ÷ área de molienda con estimado; la semilla no entra.`; };

  /* ---------- Informes ----------
     Salen siempre con la oficial. Las alternativas entran solo si se marcan, y valen para lo que se está viendo: al cambiar de lote, finca o zona vuelven a quedar afuera. */
  const uses = kind => ['cronologico', 'cronologico-multiple', 'zona'].includes(kind), EXTRA = ['optimista', 'diciembre'];
  let chosen = {}; const base = kind => kind.replace(/-.*/, ''), keyOf = s => s?.codes ? `${s.zone || ''}|${s.codes.join()}` : '', admits = (s, ref) => ref === 'diciembre' ? covers(s) : !!s && hasOptimistic();
  const forget = kind => { const now = keyOf(scopeOf(kind)); for (const ref of EXTRA) if (chosen[kind + ref] !== undefined && chosen[kind + ref] !== now) delete chosen[kind + ref]; };
  const includes = (kind, ref = 'diciembre') => { const s = scopeOf(kind); return chosen[base(kind) + ref] === keyOf(s) && admits(s, ref); }, include = (kind, on, ref = 'diciembre') => { if (on) chosen[base(kind) + ref] = keyOf(scopeOf(kind)); else delete chosen[base(kind) + ref]; paint(); };

  /* ---------- Selector ---------- */
  let tips = 0;
  function strip(at, side, kind, {exports = false, hidden = false} = {}) {
    if (!at) return; let n = side === 'beforebegin' ? at.previousElementSibling : at.nextElementSibling;
    if (!n?.hasAttribute('data-estimate-period')) { n = document.createElement('div'); n.className = 'casur-estimate-period no-print export-excluded'; n.setAttribute('data-estimate-period', ''); at.insertAdjacentElement(side, n); }
    if (n.hidden !== hidden) n.hidden = hidden; if (hidden) return;
    const s = scopeOf(kind), list = choices(kind), ref = view(kind), boxes = exports && s ? EXTRA.filter(k => admits(s, k)) : [], key = JSON.stringify([ref, list, boxes.map(k => [k, includes(kind, k)]), origin(ref)]);
    if (n.dataset.key === key) return; n.dataset.key = key; n.dataset.reference = ref;
    const id = 'casur-ref-tip-' + (++tips), el = (tag, cls, value) => { const x = document.createElement(tag); if (cls) x.className = cls; if (value) x.textContent = value; return x; };
    const row = el('div', 'casur-ref-row'), seg = el('span', 'casur-ref-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Estimado que se muestra'); seg.style.setProperty('--n', list.length);
    for (const o of list) { const b = el('button', '', NAMES[o.key]); b.type = 'button'; b.dataset.ref = o.key; b.setAttribute('aria-pressed', String(o.key === ref)); if (o.key !== 'octubre') b.append(' ', el('em', '', o.off || 'No oficial')); if (o.off) { b.disabled = true; b.title = 'Diciembre se reestimó solo para productores (zona 5).'; } b.onclick = () => setView(o.key); seg.append(b); }
    const wrap = el('span', 'ux14-info-wrap'), info = el('button', 'ux14-info', 'i'), tip = el('div', 'maestro-help ux14-tip'); info.type = 'button'; info.setAttribute('aria-label', 'De dónde sale el estimado'); info.setAttribute('popovertarget', id); tip.id = id; tip.setAttribute('popover', ''); tip.append(el('p', '', origin(ref) + (exports ? ' Los informes salen con la estimación oficial.' : ''))); wrap.append(info, tip);
    row.append(el('span', 'casur-ref-name', 'Estimado'), seg, wrap); n.replaceChildren(row);
    if (boxes.length) { const more = el('div', 'casur-ref-report'); more.append(el('span', '', 'En el informe')); for (const k of boxes) { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.dataset.extra = k; c.checked = includes(kind, k); c.setAttribute('aria-label', `Incluir ${NAMES[k]} en el informe`); c.onchange = () => include(kind, c.checked, k); l.append(c, el('span', '', NAMES[k])); more.append(l); } n.append(more); }
  }
  // Mientras el Maestro termina de cargar puede faltar el formato de fechas: no se deja un renglón vacío, se intenta de nuevo.
  let waiting = 0; const ready = () => { try { parts(); return !!window.CRONO_DATA?.producers; } catch { return false; } };
  const paint = () => { if (!ready()) { clearTimeout(waiting); waiting = setTimeout(paint, 120); return; } forget('cronologico'); forget('zona'); strip(document.querySelector('#maestroSummary .maestro-kpis'), 'beforebegin', 'resumen');
    const s = cronoScope(); strip(document.getElementById('cronoContent'), 'beforebegin', 'cronologico', {exports: !!s, hidden: !s && !window.CASUR_EXPLORER_VIEW?.estimates()}); strip(document.querySelector('#cronoZoneSection .zone-searchbox'), 'afterend', 'zona', {exports: true}); };
  // A una zona se entra por el selector, la tabla, el Histórico o al recuperar la vista: el rótulo sigue al contenido.
  window.addEventListener('load', () => { const z = document.getElementById('cronoZoneContent'); if (z) new MutationObserver(() => paint()).observe(z, {childList: true}); });
  for (const e of ['casur-production-ready', 'casur-crono-effective-change', 'casur-master-overlay']) document.addEventListener(e, () => setTimeout(paint, 0));
  window.addEventListener('load', paint);
  return Object.freeze({text, report, month, uses, paint, includes, include, view, setView, options, choices, name: ref => NAMES[ref], caption, origin});
})();
