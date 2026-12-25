/* Mapa agrícola de Visitas: universo de productores y de CASUR sin requerir visitas, GPS ni selección previa.
   - Geometría oficial (shared/geo, 4 zonas) unida por suerte: se dibujan todos los fragmentos.
   - Datos agronómicos del Maestro Central (solo lectura), conciliados por el código oficial de suerte.
   - Alcance inicial «Productores» = suertes con tenencia Compra Venta (clasificación de negocio de cada suerte, no la
     zona geográfica); «Todo CASUR» muestra las cuatro zonas, incluidas las geometrías sin registro en el Maestro.
   - Etiquetas propias en dos líneas (HACIENDA / S. 21) con control de colisiones y tamaño según el zoom.
   - UX03: límite exterior de la hacienda enfocada (bordes no compartidos entre sus suertes), realce de la suerte
     elegida con borde oscuro + amarillo, capa opcional de hallazgos y fotos con coordenadas reales (agrupadas cuando se
     amontonan) que distingue GPS verificable de GPS aproximado; los registros sin coordenadas NO se dibujan (nunca se usa
     el centroide como si fuera GPS): se cuentan en la ficha de la suerte. Todo en capas propias de esta vista. */
import {icon} from './icons.js';
import {$, $$, esc, fdate, toast} from './ui.js';
import * as store from './store.js';
import * as M from './model.js';
import {maestro, searchFarms, searchLots} from './maestro.js';
import {gps, onGps, startGps, allLotFeatures, gisVersion} from './geo.js';
import {isFinal, category} from './catalog.js';
import {agroHtml, phenologyHtml} from './components.js';
import {mount, view, bindEvidence, placeQuery} from './views-main.js';
import {keepView, recallView, pushOverlay} from './nav.js';
import {createCasurMap} from '../../../shared/geo/geo-map.js';

export const TENURE = {CA: 'Arriendo', CV: 'Compra Venta', PR: 'Propio', Arriendo: 'Arriendo', 'Compra Venta': 'Compra Venta', Propio: 'Propio'};
export const tenureOf = r => r ? TENURE[r.farm?.tenure] || r.farm?.tenure || 'Sin dato' : 'Sin Maestro';
const CONDITION = s => s === 'Molienda' ? 'Molienda' : s === 'Semilla' ? 'Semilla' : s === 'Sin Caña' ? 'Sin caña' : s ? 'Otras' : 'Sin Maestro';
const COLORS = {
  clasificacion: {'Compra Venta': '#1F8A70', Arriendo: '#B7791F', Propio: '#3A5BA0', 'Sin dato': '#64748B', 'Sin Maestro': '#B42318'},
  condicion: {Molienda: '#2E7D32', Semilla: '#7B57B0', 'Sin caña': '#94A3B8', Otras: '#C2410C', 'Sin Maestro': '#B42318'},
};
const PALETTE = ['#1F8A70', '#3A5BA0', '#B7791F', '#7B57B0', '#C2410C', '#0E7490', '#9D174D', '#4D7C0F', '#A16207', '#334155'];
const farmColor = code => PALETTE[[...String(code)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
const ZONES = ['1-Sur', '2-Centro', '3-Norte', '5-Productores'];

export async function viewMap(params) {
  const el = mount(`<div class="vc-mapwrap"><div class="vc-map" id="vcMap"></div>
    <div class="vc-map-top">
      <div class="vc-map-search"><label class="vc-search">${icon('search')}<input class="vc-input" type="search" placeholder="Hacienda, código o suerte (99321, pansaco 21)" data-q data-casur-query></label><div class="vc-map-results" data-results hidden></div></div>
      <div class="vc-map-bar"><div class="vc-seg vc-seg--map" role="group" aria-label="Alcance"><button type="button" data-scope="productores">Productores</button><button type="button" data-scope="todo">Todo CASUR</button></div>
        <button class="vc-map-chip" type="button" data-filters>${icon('layers')}Filtros<span data-fcount></span></button></div>
    </div>
    <div class="vc-map-fabs"><button class="vc-map-fab" type="button" data-locate aria-label="Mi ubicación">${icon('locate')}</button><button class="vc-map-fab" type="button" data-fit aria-label="Encuadrar">${icon('fit')}</button></div>
    <div class="vc-map-status" data-status role="status">Cargando la geometría de las cuatro zonas…</div>
    <div class="vc-map-legend" data-legend></div>
    <div class="vc-map-card" data-card hidden></div></div>`, 'vc-main--map');
  const st = {scope: params.get('alcance') || await store.getSetting('mapScope', 'productores'), colorBy: await store.getSetting('mapColor', 'clasificacion'),
    zones: new Set(), tenures: new Set(), conditions: new Set(), farmCode: params.get('finca') || null, selected: null, evidence: await store.getSetting('mapEvidence', true)};
  // Volver al mapa conserva alcance, filtros, hacienda, suerte elegida y encuadre; un enlace a una finca o suerte manda.
  const kept = recallView('mapa', {explicit: ['finca', 'suerte', 'alcance'].some(k => params.has(k))});
  if (kept) Object.assign(st, {scope: kept.scope, farmCode: kept.farmCode, selected: kept.selected, zones: new Set(kept.zones), tenures: new Set(kept.tenures), conditions: new Set(kept.conditions)});
  let reader, byLotCode, lots, mapApi = null, mapObj = null, gpsLayer = null, findLayer = null, edgeLayer = null, labelBox = null, headBox = null, version = '';
  try { ({reader, byLotCode} = await maestro()); } catch (e) { $('[data-status]', el).textContent = 'El Maestro no está disponible todavía: ' + e.message; return; }
  try { lots = await allLotFeatures(); version = await gisVersion(); }
  catch (e) { $('[data-status]', el).innerHTML = `${icon('alert')} La geometría GIS no está disponible sin conexión todavía (${esc(e.message)}). Abrí la App Maestra con conexión una vez para prepararla.`; return; }
  keepView('mapa', () => { if (!mapObj) return kept; const c = mapObj.getCenter(); return {scope: st.scope, farmCode: st.farmCode, selected: st.selected, zones: [...st.zones], tenures: [...st.tenures], conditions: [...st.conditions], lat: c.lat, lon: c.lng, zoom: mapObj.getZoom()}; });
  const recOf = f => byLotCode.get(f.properties.lotId) || null;
  const t = await M.resolveTarget().catch(() => ({}));
  if (!kept && !st.farmCode && t.farmCode) st.farmCode = t.farmCode;
  const preKey = kept ? null : params.get('suerte') || (st.farmCode === t.farmCode ? t.lotKey : null);
  if (preKey) { const r = reader.byKey(preKey); if (r) st.selected = String(r.identity.lotCode).toUpperCase(); }
  const all = await M.everything().catch(() => ({findings: [], photos: [], visits: []}));
  const livePhotos = (all.photos || []).filter(ph => !ph.deletedAt);

  const inScope = f => {
    const r = recOf(f);
    if (st.scope === 'productores' && tenureOf(r) !== 'Compra Venta' && !(r && r.identity.farmCode === st.farmCode)) return false;
    if (st.zones.size && !st.zones.has(f.properties.zone)) return false;
    if (st.tenures.size && !st.tenures.has(tenureOf(r))) return false;
    if (st.conditions.size && !st.conditions.has(CONDITION(r?.state?.operationalState))) return false;
    return true;
  };
  const colorOf = f => { const r = recOf(f); return !r ? COLORS.clasificacion['Sin Maestro'] : st.colorBy === 'hacienda' ? farmColor(r.identity.farmCode) : st.colorBy === 'condicion' ? COLORS.condicion[CONDITION(r.state.operationalState)] : COLORS.clasificacion[tenureOf(r)] || '#64748B'; };
  const styleOf = f => {
    const r = recOf(f), id = f.properties.lotId, c = colorOf(f), mine = r && r.identity.farmCode === st.farmCode;
    if (id === st.selected) return {color: '#FFD84D', weight: 3, opacity: 1, fillColor: '#FFD84D', fillOpacity: .5, dashArray: null};
    if (!r) return {color: c, weight: 1.6, opacity: .95, dashArray: '4 3', fillColor: '#94A3B8', fillOpacity: .12};
    return {color: mine ? '#F8FAFC' : c, weight: mine ? 1.1 : 1.2, opacity: mine ? .7 : .95, fillColor: c, fillOpacity: mine ? .5 : .28, dashArray: null};
  };
  const L = globalThis.L;
  const leaflet = new Proxy(L, {get(tg, p) { if (p === 'map') return (...a) => (mapObj = tg.map(...a)); const x = Reflect.get(tg, p, tg); return typeof x === 'function' ? x.bind(tg) : x; }});
  mapApi = createCasurMap($('#vcMap', el), {leaflet, ariaLabel: 'Mapa agrícola de productores', autoFit: false, layersCollapsed: true, layersPosition: 'bottomleft', showAnchor: false,
    preferCanvas: true, cartographicLabels: false, initialBase: await store.getSetting('mapBase', 'hybrid'), featureStyle: styleOf, interactiveSelection: true,
    lotTooltipLabel: f => { const r = recOf(f); return r ? `${r.farm.name} · S. ${r.identity.lot} (${r.identity.lotCode})` : `Polígono ${f.properties.lotId} · sin registro en el Maestro`; },
    onSelectLot: f => void openLot(f.properties.lotId), onBaseChange: b => void store.setSetting('mapBase', b.key)});
  view.cleanup.push(() => { try { mapApi?.destroy(); } catch { /* ya destruido */ } });
  const b0 = lots.reduce((b, f) => [Math.min(b[0], f.bbox[0]), Math.min(b[1], f.bbox[1]), Math.max(b[2], f.bbox[2]), Math.max(b[3], f.bbox[3])], [180, 90, -180, -90]);
  mapObj.fitBounds([[b0[1], b0[0]], [b0[3], b0[2]]]);
  // Panes propios (encima de las suertes, sin capturar toques): límite de hacienda y realce de la selección; y otro para
  // los marcadores de evidencias, por encima de las etiquetas de suerte.
  for (const [name, z, pe] of [['vcEdges', 450, 'none'], ['vcEvid', 640, 'auto']]) { const pane = mapObj.createPane(name); pane.style.zIndex = z; pane.style.pointerEvents = pe; }
  const edgeRenderer = L.canvas({pane: 'vcEdges', padding: 0.3});
  labelBox = document.createElement('div'); labelBox.className = 'vc-maplabels'; mapObj.getContainer().append(labelBox);
  headBox = document.createElement('div'); headBox.className = 'vc-maphead'; headBox.hidden = true; headBox.setAttribute('data-map-head', ''); mapObj.getContainer().append(headBox);
  let visible = [], booting = true;   // durante el arranque los encuadres no se animan (una animación pendiente pisaría el último)
  const byId = new Map(lots.map(f => [f.properties.lotId, f]));

  function draw({fit = false} = {}) {
    visible = lots.filter(inScope);
    mapApi.setLots(visible, st.selected || '');
    const n = visible.length, noRec = visible.filter(f => !recOf(f)).length, farms = new Set(visible.map(f => recOf(f)?.identity.farmCode).filter(Boolean)).size;
    $('[data-status]', el).innerHTML = `${n.toLocaleString('es-NI')} suertes · ${farms} haciendas${noRec ? ` · ${noRec} sin registro en el Maestro` : ''} · GIS ${esc(version)}`;
    $$('[data-scope]', el).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scope === st.scope)));
    const fc = st.zones.size + st.tenures.size + st.conditions.size; $('[data-fcount]', el).textContent = fc ? ` · ${fc}` : '';
    drawEdges(); legend(); drawFindings(); drawGps();
    if (fit) fitVisible(); else labels();
  }
  function fitTo(features, opts = {}) {
    if (!features.length) return;
    const b = features.reduce((a, f) => [Math.min(a[0], f.bbox[0]), Math.min(a[1], f.bbox[1]), Math.max(a[2], f.bbox[2]), Math.max(a[3], f.bbox[3])], [180, 90, -180, -90]);
    mapObj.fitBounds([[b[1], b[0]], [b[3], b[2]]], {...cardPadding(), maxZoom: 17, ...(booting ? {animate: false} : {}), ...opts});
  }
  // La ficha de la suerte ocupa la derecha (PC) o la parte baja (móvil): el encuadre la descuenta para que la suerte
  // elegida y el límite de su hacienda queden a la vista.
  function cardPadding() {
    const card = $('[data-card]', el), sz = mapObj.getSize();
    if (!card || card.hidden) return {padding: [36, 36]};
    const r = card.getBoundingClientRect(), m = mapObj.getContainer().getBoundingClientRect();
    if (r.width < m.width * 0.7) return {paddingTopLeft: [36, 70], paddingBottomRight: [Math.min(r.width + 28, sz.x * 0.6), 36]};
    return {paddingTopLeft: [24, 120], paddingBottomRight: [24, Math.min(r.height + 20, sz.y * 0.62)]};
  }
  const farmFeatures = code => lots.filter(f => recOf(f)?.identity.farmCode === code);   // todas las suertes de la finca, en cualquier zona
  function fitVisible() { if (st.farmCode && farmFeatures(st.farmCode).length) fitTo(farmFeatures(st.farmCode)); else fitTo(visible); }
  function legend() {
    const entries = st.colorBy === 'hacienda' ? [] : Object.entries(COLORS[st.colorBy]).filter(([k]) => visible.some(f => (st.colorBy === 'condicion' ? (recOf(f) ? CONDITION(recOf(f).state.operationalState) : 'Sin Maestro') : tenureOf(recOf(f))) === k));
    const colors = st.colorBy === 'hacienda' ? '<span>Color por hacienda</span>' : entries.map(([k, c]) => `<span><i style="background:${c};${k === 'Sin Maestro' ? 'border:1.5px dashed #fff' : ''}"></i>${esc(k)}</span>`).join('');
    const marks = [st.farmCode && farmFeatures(st.farmCode).length ? '<span><i class="vc-lg-edge"></i>Límite de hacienda</span>' : '',
      st.selected ? '<span><i class="vc-lg-sel"></i>Suerte elegida</span>' : '',
      st.evidence && evid.exact ? '<span><i class="vc-lg-gps"></i>GPS</span>' : '', st.evidence && evid.approx ? '<span><i class="vc-lg-aprox"></i>GPS aproximado</span>' : '',
      gps.fix ? '<span><i class="vc-lg-me"></i>Tu ubicación</span>' : ''].join('');
    $('[data-legend]', el).innerHTML = `<div class="vc-map-legend__row">${colors}</div>${marks ? `<div class="vc-map-legend__row">${marks}</div>` : ''}`;
  }
  /* Límite exterior de la hacienda enfocada: contorno de la UNIÓN de sus suertes, dibujado en un canvas propio. Se traza
     un borde ancho sobre todos sus polígonos y luego se borra el interior (destination-out): solo queda la mitad exterior,
     sin depender de que las suertes vecinas compartan vértices. Solo dibujo; no altera la geometría oficial. */
  const FarmOutline = L.Layer.extend({
    initialize(features) { this._features = features; },
    onAdd(map) { this._c = L.DomUtil.create('canvas', 'vc-farmedge'); map.getPane('vcEdges').appendChild(this._c); map.on('moveend zoomend resize viewreset', this._draw, this); map.on('zoomstart', this._hide, this); this._draw(); },
    onRemove(map) { this._c.remove(); map.off('moveend zoomend resize viewreset', this._draw, this); map.off('zoomstart', this._hide, this); },
    _hide() { this._c.style.visibility = 'hidden'; },
    _draw() {
      const map = this._map, c = this._c, size = map.getSize(), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
      c.width = size.x * dpr; c.height = size.y * dpr; c.style.width = size.x + 'px'; c.style.height = size.y + 'px'; c.style.visibility = 'visible';
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineJoin = 'round'; g.beginPath();
      for (const f of this._features) for (const poly of f.geometry.coordinates) for (const ring of poly) ring.forEach(([x, y], i) => { const p = map.latLngToContainerPoint([y, x]); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); });
      g.strokeStyle = 'rgba(11,31,38,.85)'; g.lineWidth = 10; g.stroke(); g.strokeStyle = '#FFFFFF'; g.lineWidth = 5.5; g.stroke();
      g.globalCompositeOperation = 'destination-out'; g.fill('nonzero'); g.globalCompositeOperation = 'source-over';
    },
  });
  function drawEdges() {
    edgeLayer?.remove(); edgeLayer = L.layerGroup().addTo(mapObj);
    if (st.farmCode && farmFeatures(st.farmCode).length) {
      new FarmOutline(farmFeatures(st.farmCode)).addTo(edgeLayer);
    }
    const f = st.selected && byId.get(st.selected);
    if (f) {
      const rings = f.geometry.coordinates.flatMap(poly => poly.map(ring => ring.map(([x, y]) => [y, x])));
      L.polyline(rings, {renderer: edgeRenderer, color: '#0B1F26', weight: 7, opacity: .7, interactive: false}).addTo(edgeLayer);
      L.polyline(rings, {renderer: edgeRenderer, color: '#FFD84D', weight: 3.2, opacity: 1, interactive: false}).addTo(edgeLayer);
    }
  }
  /* Etiquetas: lejos, el nombre de cada hacienda; cerca, las suertes. 1.6.3: si las suertes visibles son de UNA sola
     hacienda (o de la hacienda buscada), el polígono lleva solo «S. NN» y el nombre va una vez en el encabezado del mapa;
     con varias haciendas a la vista se mantiene HACIENDA / S. NN. La densidad depende del zoom (más separación lejos). */
  function labels() {
    if (!labelBox) return;
    const z = mapObj.getZoom(), size = mapObj.getSize(), bounds = mapObj.getBounds().pad(0.05);
    const lotMode = z >= 15, fs = z >= 17 ? 12 : z >= 16 ? 11 : 10.5, items = [];
    const shortName = n => { const s = String(n || '').toUpperCase(); return s.length > 24 ? s.slice(0, 23) + '…' : s; };
    let header = null;
    if (lotMode) {
      const inView = [];
      for (const f of visible) { const [lon, lat] = f.properties.anchor; if (bounds.contains([lat, lon])) inView.push({f, r: recOf(f), lat, lon}); }
      const farmsInView = new Set(inView.filter(x => x.r).map(x => x.r.identity.farmCode));
      const single = farmsInView.size === 1 ? [...farmsInView][0] : null;
      const shortFarm = code => code && (code === single || code === st.farmCode);
      const focus = single || (st.farmCode && farmsInView.has(st.farmCode) ? st.farmCode : null);
      if (focus) { const r0 = inView.find(x => x.r?.identity.farmCode === focus)?.r; if (r0) header = {name: r0.farm.name, code: focus, others: farmsInView.size - 1}; }
      for (const {f, r, lat, lon} of inView) {
        const p = mapObj.latLngToContainerPoint([lat, lon]);
        const lines = !r ? [`${f.properties.lotId}`, 'Sin Maestro'] : shortFarm(r.identity.farmCode) ? [`S. ${r.identity.lot}`] : [shortName(r.farm.name), `S. ${r.identity.lot}`];
        items.push({p, lines, short: !!r && shortFarm(r.identity.farmCode), prio: (f.properties.lotId === st.selected ? 3 : r?.identity.farmCode === st.farmCode ? 2 : 0) + (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]) * 1e4, sel: f.properties.lotId === st.selected, warn: !r});
      }
    } else if (z >= 10) {
      const farms = new Map();
      for (const f of visible) { const r = recOf(f); if (!r) continue; const a = (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]), cur = farms.get(r.identity.farmCode); if (!cur || a > cur.a) farms.set(r.identity.farmCode, {a, f, r}); }
      for (const {f, r} of farms.values()) {
        const [lon, lat] = f.properties.anchor; if (!bounds.contains([lat, lon])) continue;
        const total = farmFeatures(r.identity.farmCode).reduce((s, x) => s + (x.bbox[2] - x.bbox[0]) * (x.bbox[3] - x.bbox[1]), 0);
        items.push({p: mapObj.latLngToContainerPoint([lat, lon]), lines: [shortName(r.farm.name)], prio: (r.identity.farmCode === st.farmCode ? 1e3 : 0) + total * 1e4});
      }
    }
    if (headBox) { headBox.hidden = !header; headBox.innerHTML = header ? `<strong>${esc(header.name)}</strong> · Cód. finca ${esc(header.code)}${header.others > 0 ? ` <span>+${header.others} vecina${header.others === 1 ? '' : 's'}</span>` : ''}` : ''; }
    items.sort((a, b) => b.prio - a.prio);
    const gap = lotMode ? (z >= 17 ? 3 : z >= 16 ? 8 : 16) : 3;   // densidad según el zoom: lejos, menos etiquetas y más aire
    const boxes = [], out = [], fits = (b) => b.x >= 4 && b.y >= 4 && b.x + b.w <= size.x - 4 && b.y + b.h <= size.y - 4 && !boxes.some(o => b.x < o.x + o.w + gap && b.x + b.w + gap > o.x && b.y < o.y + o.h + gap - 1 && b.y + b.h + gap - 1 > o.y);
    for (const it of items) {
      if (out.length >= 260) break;
      const w = Math.max(...it.lines.map(l => l.length)) * fs * 0.62 + 10, h = it.lines.length * (fs + 2) + 6, b = {x: it.p.x - w / 2, y: it.p.y - h / 2, w, h};
      if (!fits(b)) continue; boxes.push(b);
      out.push(`<div class="vc-maplabel ${it.sel ? 'is-sel' : ''} ${it.warn ? 'is-warn' : ''} ${it.short ? 'is-short' : ''}" style="left:${b.x.toFixed(0)}px;top:${b.y.toFixed(0)}px;font-size:${fs}px">${it.lines.map((l, i) => `<span${i || it.short ? ' class="vc-maplabel__lot"' : ''}>${esc(l)}</span>`).join('')}</div>`);
    }
    labelBox.innerHTML = out.join(''); labelBox.style.visibility = 'visible';
  }
  mapObj.on('moveend zoomend resize', labels);
  mapObj.on('zoomend', () => drawFindings());
  mapObj.on('movestart zoomstart', () => { if (labelBox) labelBox.style.visibility = 'hidden'; });
  function drawGps() {
    gpsLayer?.remove(); gpsLayer = null; if (!gps.fix) return; const ll = [gps.fix.lat, gps.fix.lon];
    gpsLayer = L.layerGroup([L.circle(ll, {radius: gps.fix.accuracy, color: '#1A73E8', weight: 1, fillOpacity: .1, interactive: false}),
      L.marker(ll, {icon: L.divIcon({className: '', html: '<div class="vc-gps-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9]}), interactive: false, keyboard: false})]).addTo(mapObj);
  }
  /* Evidencias georreferenciadas: solo coordenadas reales (hallazgo con GPS del dispositivo; foto con EXIF o lectura del
     dispositivo). «Aproximado» = lectura imprecisa o con desplazamiento (se dibuja con anillo hueco). Sin coordenadas: no
     se dibuja. Cuando se amontonan (≤ 44 px) se agrupan en un círculo con el número; tocarlo acerca el mapa. */
  const evidPoints = (() => {
    const pts = [];
    for (const f of all.findings) if (f.gps?.source === 'device' && Number.isFinite(f.gps.lat) && Number.isFinite(f.gps.lon))
      pts.push({lat: f.gps.lat, lon: f.gps.lon, kind: 'hallazgo', approx: !(f.gps.accuracy <= 30), done: isFinal('hallazgo', f.status), href: '#/hallazgo/' + f.id,
        tip: `${category(f.category).label} · ${f.producer?.name || 'Por identificar'} · ${fdate(f.observedAt)}`});
    for (const ph of livePhotos) { const g = ph.location; if (!g || g.source === 'none' || !Number.isFinite(g.lat) || !Number.isFinite(g.lon)) continue;
      pts.push({lat: g.lat, lon: g.lon, kind: 'foto', approx: !!g.approximate || !(g.accuracy == null || g.accuracy <= 30), href: '#/evidencia/' + ph.id,
        tip: `Foto · ${ph.producer?.name || 'Evidencia por identificar'} · ${fdate(ph.takenAt || ph.addedAt)}`}); }
    return pts;
  })();
  const evid = {exact: evidPoints.filter(x => !x.approx).length, approx: evidPoints.filter(x => x.approx).length};
  function drawFindings() {
    findLayer?.remove(); findLayer = null;
    if (!st.evidence || !evidPoints.length) return;
    const z = mapObj.getZoom(), cell = 44, groups = new Map();
    for (const pt of evidPoints) { const p = mapObj.project([pt.lat, pt.lon], z), key = `${Math.floor(p.x / cell)}:${Math.floor(p.y / cell)}`; (groups.get(key) || groups.set(key, []).get(key)).push(pt); }
    const marks = [];
    for (const g of groups.values()) {
      if (g.length === 1 || z >= 19) for (const pt of g) {
        const cls = `vc-evpin vc-evpin--${pt.kind}${pt.approx ? ' is-aprox' : ''}${pt.done ? ' is-done' : ''}`;
        marks.push(L.marker([pt.lat, pt.lon], {pane: 'vcEvid', keyboard: false, icon: L.divIcon({className: '', html: `<span class="${cls}">${icon(pt.kind === 'foto' ? 'camera' : 'hallazgo')}</span>`, iconSize: [26, 26], iconAnchor: [13, 13]})})
          .bindTooltip(`${esc(pt.tip)}${pt.approx ? ' · GPS aproximado' : ' · GPS'}`).on('click', () => { location.hash = pt.href; }));
      }
      else {
        const lat = g.reduce((a, x) => a + x.lat, 0) / g.length, lon = g.reduce((a, x) => a + x.lon, 0) / g.length, ap = g.filter(x => x.approx).length;
        marks.push(L.marker([lat, lon], {pane: 'vcEvid', keyboard: false, icon: L.divIcon({className: '', html: `<span class="vc-evclu${ap === g.length ? ' is-aprox' : ''}">${g.length}</span>`, iconSize: [34, 34], iconAnchor: [17, 17]})})
          .bindTooltip(`${g.length} evidencias${ap ? ` (${ap} con GPS aproximado)` : ''} · tocá para acercar`)
          .on('click', () => mapObj.fitBounds(g.map(x => [x.lat, x.lon]), {padding: [60, 60], maxZoom: 19})));
      }
    }
    findLayer = L.layerGroup(marks).addTo(mapObj);
  }
  function restyle() { mapObj.eachLayer(l => { if (l.feature?.properties?.lotId && l.setStyle) l.setStyle(styleOf(l.feature)); }); drawEdges(); legend(); labels(); }
  async function openLot(lotId, {fit = true} = {}) {
    st.selected = lotId; const f = byId.get(lotId), r = f ? recOf(f) : null, card = $('[data-card]', el);
    if (r && r.identity.farmCode !== st.farmCode) st.farmCode = r.identity.farmCode;
    restyle(); card.hidden = false;
    if (!r) { card.innerHTML = `<div class="vc-card__head"><div><p class="vc-eyebrow">Polígono ${esc(lotId)}</p><h2>Sin registro en el Maestro vigente</h2></div><button class="vc-icon-btn" type="button" data-close-card aria-label="Cerrar">${icon('x')}</button></div>
      <p class="vc-muted">Esta geometría (GIS ${esc(version)}) no tiene suerte en la generación ${esc(reader.version().dataVersion)}. Puede ser una partición nueva o una suerte dada de baja: se informa en la conciliación Maestro–GIS y no se le asignan datos.</p>`; return; }
    const n = all.findings.filter(x => x.lotKey === r.key && !isFinal('hallazgo', x.status)).length, now = new Date().toISOString();
    const phs = livePhotos.filter(x => x.lotKey === r.key), phGps = phs.filter(x => x.location && x.location.source !== 'none' && Number.isFinite(x.location.lat)).length;
    const fds = all.findings.filter(x => x.lotKey === r.key), fdGps = fds.filter(x => x.gps?.source === 'device').length;
    const lastVisit = (all.visits || []).filter(v => (v.lotKeys || []).includes(r.key)).map(v => v.startedAt).sort().pop();
    const wide = mapObj.getContainer().clientWidth >= 1024;
    const ev = `<p class="vc-mapcard__ev">${icon('camera')}<span>${phs.length ? `${phs.length} foto${phs.length > 1 ? 's' : ''} (${phGps} con GPS)` : 'Sin fotos'} · ${fds.length ? `${fds.length} hallazgo${fds.length > 1 ? 's' : ''} (${fdGps} con GPS)` : 'sin hallazgos'}${lastVisit ? ` · última visita ${esc(fdate(lastVisit))}` : ''}</span></p>`;
    card.innerHTML = `<div class="vc-card__head"><div style="min-width:0"><p class="vc-eyebrow">${esc(r.farm.name)} · hacienda ${esc(r.identity.farmCode)}</p><h2>Suerte ${esc(r.identity.lot)} <span class="vc-muted vc-small">código ${esc(r.identity.lotCode)}</span></h2></div><button class="vc-icon-btn" type="button" data-close-card aria-label="Cerrar">${icon('x')}</button></div>
      <div class="vc-chips" style="margin-bottom:8px"><span class="vc-chip">${esc(tenureOf(r))}</span><span class="vc-chip">${esc(r.farm.zone || '')}</span>${phenologyHtml(r, now)}${n ? `<span class="vc-chip vc-chip--warn">${n} hallazgo${n > 1 ? 's' : ''} sin cierre</span>` : ''}</div>
      ${ev}
      <div class="vc-map-actions"><a class="vc-btn vc-btn--primary" href="#/registrar?accion=hallazgo&${placeQuery(r.identity.farmCode, r.key)}" data-reg="hallazgo">${icon('hallazgo')}Hallazgo</a><label class="vc-btn" data-capture data-reg-ev>${icon('camera')}Evidencia<input type="file" accept="image/*" capture="environment" data-evidence hidden></label>
        <a class="vc-btn" href="#/nueva?finca=${esc(r.identity.farmCode)}&suerte=${encodeURIComponent(r.key)}">${icon('calendar')}Visita</a><a class="vc-btn" href="#/suerte/${encodeURIComponent(r.key)}">${icon('clipboard')}Ficha</a><a class="vc-btn" href="#/productor/${esc(r.identity.farmCode)}">${icon('folder')}Expediente</a></div>
      <details class="vc-mapcard__agro" ${wide ? 'open' : ''}><summary>Datos agronómicos · Maestro vigente${reader.version().aforoDate ? ` · aforo ${esc(fdate(reader.version().aforoDate))}` : ''}${icon('chevron')}</summary>${agroHtml(r, now, {compact: true})}</details>`;
    if (fit && (!mapObj.getBounds().pad(-0.1).contains(L.latLngBounds(f.bbox ? [[f.bbox[1], f.bbox[0]], [f.bbox[3], f.bbox[2]]] : [])) || !wide)) fitTo([f], {animate: false});
  }
  // Búsqueda: haciendas y suertes (nombre, código de hacienda, código completo de suerte, «nombre + suerte»).
  $('[data-q]', el).addEventListener('input', e => {
    const q = e.target.value, box = $('[data-results]', el), ls = searchLots(reader, q, 5), fs = searchFarms(reader, q, 8);
    box.hidden = !(ls.length || fs.length);
    box.innerHTML = [...ls.map(r => `<button type="button" data-goto-lot="${esc(String(r.identity.lotCode).toUpperCase())}"><strong>${esc(r.farm.name)} · S. ${esc(r.identity.lot)}</strong><small>Suerte ${esc(r.identity.lotCode)} · ${esc(tenureOf(r))} · ${esc(r.farm.zone || '')}</small></button>`),
      ...fs.map(f => `<button type="button" data-goto-farm="${esc(f.code)}"><strong>${esc(f.name)}</strong><small>Hacienda ${esc(f.code)} · ${f.keys.length} suertes · ${esc([...new Set(reader.lotsOf(f.code).map(tenureOf))].join(', '))}</small></button>`)].join('');
  });
  el.addEventListener('click', async e => {
    const sc = e.target.closest('[data-scope]'); if (sc) { st.scope = sc.dataset.scope; await store.setSetting('mapScope', st.scope); draw({fit: !st.farmCode}); }
    if (e.target.closest('[data-close-card]')) { $('[data-card]', el).hidden = true; st.selected = null; restyle(); }
    const gf = e.target.closest('[data-goto-farm]');
    if (gf) { $('[data-results]', el).hidden = true; st.farmCode = gf.dataset.gotoFarm; st.selected = null; $('[data-card]', el).hidden = true; if (!lots.some(f => inScope(f) && recOf(f)?.identity.farmCode === st.farmCode)) { st.scope = 'todo'; } draw(); fitTo(farmFeatures(st.farmCode)); }
    const gl = e.target.closest('[data-goto-lot]');
    if (gl) { $('[data-results]', el).hidden = true; const f = byId.get(gl.dataset.gotoLot); if (!f) { toast('Esa suerte no tiene geometría en el GIS publicado'); return; } st.farmCode = recOf(f)?.identity.farmCode || null; if (!inScope(f)) st.scope = 'todo'; st.selected = f.properties.lotId; draw(); fitTo([f]); await openLot(f.properties.lotId); }
    if (e.target.closest('[data-locate]')) { startGps(); if (gps.fix) mapObj.setView([gps.fix.lat, gps.fix.lon], Math.max(mapObj.getZoom(), 16)); else toast(gps.state === 'denegado' ? 'Ubicación sin permiso: el mapa funciona igual sin GPS' : 'Buscando tu ubicación…'); }
    if (e.target.closest('[data-fit]')) fitVisible();
    if (e.target.closest('[data-filters]')) filtersSheet();
  });
  function filtersSheet() {
    const opt = (set, val, label = val) => `<label class="vc-opt"><input type="checkbox" value="${esc(val)}" ${set.has(val) ? 'checked' : ''}><span>${esc(label)}</span></label>`;
    const host = document.createElement('div'); host.className = 'vc-sheet';
    host.innerHTML = `<div class="vc-sheet__scrim" data-x></div><section class="vc-sheet__panel" role="dialog" aria-modal="true" aria-label="Filtros del mapa"><header class="vc-sheet__head"><span class="vc-sheet__grip"></span><h2>Filtros y color</h2><button class="vc-icon-btn" type="button" data-x aria-label="Cerrar">${icon('x')}</button></header>
      <div class="vc-sheet__body"><p class="vc-label">Colorear por</p><div class="vc-seg" role="group">${[['clasificacion', 'Clasificación'], ['condicion', 'Condición'], ['hacienda', 'Hacienda']].map(([k, l]) => `<button type="button" data-color="${k}" aria-pressed="${st.colorBy === k}">${l}</button>`).join('')}</div>
        <p class="vc-label">Capas</p><div class="vc-opts"><label class="vc-opt"><input type="checkbox" data-evidence-layer ${st.evidence ? 'checked' : ''}><span>Hallazgos y fotos con GPS (${evidPoints.length})</span></label></div>
        <p class="vc-muted vc-small">Solo se ubican los registros con coordenadas reales; los que no tienen GPS se cuentan en la ficha de su suerte.</p>
        <p class="vc-label">Zona</p><div class="vc-opts" data-set="zones">${ZONES.map(z => opt(st.zones, z)).join('')}</div>
        <p class="vc-label">Clasificación de negocio (tenencia de la suerte)</p><div class="vc-opts" data-set="tenures">${['Compra Venta', 'Arriendo', 'Propio', 'Sin Maestro'].map(z => opt(st.tenures, z)).join('')}</div>
        <p class="vc-label">Condición productiva</p><div class="vc-opts" data-set="conditions">${['Molienda', 'Semilla', 'Sin caña', 'Otras', 'Sin Maestro'].map(z => opt(st.conditions, z)).join('')}</div>
        <p class="vc-muted vc-small">«Otras»: baja rentabilidad, baja definitiva, investigación o ausente de la fuente. Las geometrías «Sin Maestro» no tienen suerte en la generación vigente.</p>
        <div class="vc-row-actions"><button class="vc-btn" type="button" data-clear-f>Quitar filtros</button><button class="vc-btn vc-btn--primary" type="button" data-x>Listo</button></div></div></section>`;
    let open = true; const release = pushOverlay(() => close(), host);
    const close = () => { if (!open) return; open = false; release(); host.remove(); document.body.classList.remove('vc-locked'); };
    document.body.append(host); document.body.classList.add('vc-locked');
    host.addEventListener('change', e => { if (e.target.matches('[data-evidence-layer]')) { st.evidence = e.target.checked; void store.setSetting('mapEvidence', st.evidence); drawFindings(); legend(); return; } const set = e.target.closest('[data-set]'); if (!set) return; const s = st[set.dataset.set]; e.target.checked ? s.add(e.target.value) : s.delete(e.target.value); draw(); });
    host.addEventListener('click', async e => {
      const c = e.target.closest('[data-color]'); if (c) { st.colorBy = c.dataset.color; await store.setSetting('mapColor', st.colorBy); $$('[data-color]', host).forEach(b => b.setAttribute('aria-pressed', String(b === c))); draw(); }
      if (e.target.closest('[data-clear-f]')) { st.zones.clear(); st.tenures.clear(); st.conditions.clear(); $$('input[type=checkbox]', host).forEach(i => { i.checked = false; }); draw(); }
      if (e.target.closest('[data-x]')) close();
    });
  }
  // Evidencia desde la ficha: su destino es la suerte elegida en el mapa (se congela al tocar, antes de la cámara).
  bindEvidence(el, {context: () => { const r = st.selected && byLotCode.get(st.selected); return r ? {farmCode: r.identity.farmCode, lotKey: r.key} : null; }});
  view.cleanup.push(onGps(() => drawGps()));
  draw({fit: !kept});
  if (kept) {
    mapObj.setView([kept.lat, kept.lon], kept.zoom, {animate: false});
    if (st.selected && byId.has(st.selected)) await openLot(st.selected, {fit: false});
  } else if (st.selected && byId.has(st.selected)) { fitTo([byId.get(st.selected)]); await openLot(st.selected); }
  booting = false;
  window.CASUR_VISITAS_MAP = {visible: () => visible.length, labels: () => labelBox?.children.length || 0, labelTexts: () => [...(labelBox?.children || [])].map(n => n.textContent), evidence: () => ({...evid, drawn: findLayer ? findLayer.getLayers().length : 0, clusters: document.querySelectorAll('.vc-evclu').length}), farmEdge: () => !!document.querySelector('.vc-farmedge'), head: () => headBox && !headBox.hidden ? headBox.textContent : null, scope: () => st.scope};   // diagnóstico de QA (solo lectura)
}
