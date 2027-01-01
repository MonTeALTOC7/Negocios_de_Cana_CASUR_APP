/* Mapa de cosecha: los polígonos y el visor son los del Maestro (shared/geo). Responde al ámbito, a los filtros y a la selección. */
import {esc, num, pct, plural} from '../../../core/harvest/format.js';
import {weekText} from '../../../core/harvest/program.js';
import {S} from './state.js';
import {$, seg, sheet} from './ui.js';
import {TONES, ringArea, check as checkSector, tangled, clean, readSector} from './sector.js';
import {filtered, scopeBarHtml, refBar, refOf, lotName, code, pill, filterText, filterCount, scopeTitle} from './views.js';
import {picker} from './views-board.js';
import {compare, unitsOf, choices, effective, NAMES} from './compare.js';
import {OFFICIAL} from '../../../core/harvest/program.js';
import {LAYERS, BY_REF, paint, legendText, inkOn, shade} from './map-layers.js';
const t = v => num(v);
let geo = null, leaflet = null, map = null, shown = null, features = new Map(), tone = null, picked = '';
const once = (tag, attrs) => new Promise((ok, no) => { const n = Object.assign(document.createElement(tag), attrs); n.onload = ok; n.onerror = () => no(Error('El mapa no está disponible sin conexión en este equipo. Abrí la app una vez con conexión.')); document.head.append(n); });
async function tools() {
  leaflet ??= Promise.all([window.L ? null : once('script', {src: new URL('../../../shared/vendor/leaflet/leaflet.js', import.meta.url).href}), once('link', {rel: 'stylesheet', href: new URL('../../../shared/vendor/leaflet/leaflet.css', import.meta.url).href}), once('link', {rel: 'stylesheet', href: new URL('../../../shared/geo/geo.css', import.meta.url).href})]).catch(e => { leaflet = null; throw e; });
  await leaflet; return geo ??= {...await import('../../../shared/geo/geo-data.js'), ...await import('../../../shared/geo/geo-map.js')};
}
/** Lotes del mapa: los del ámbito y los filtros; si hay lotes elegidos, solo esos. */
export function mapRows() { const all = filtered(), sel = S.selected.size ? all.filter(r => S.selected.has(r.id)) : []; return sel.length ? sel : all; }
const keyOf = r => String(r.lot.code || code(r.lot)).toUpperCase();
export function mapa() {
  const rows = mapRows(), only = S.selected.size && rows.length < filtered().length, n = filterCount();
  if (S.layer === 'variacion' && !choices(rows).includes('dic')) S.layer = 'avance';
  return `${scopeBarHtml()}<h1 class="co-sr">Mapa · ${esc(scopeTitle())}</h1>
  <section class="co-card co-mapcard">${seg('capa', LAYERS.filter(([k]) => k !== 'variacion' || choices(rows).includes('dic')), S.layer, 'Colorear por')}
  <div id="coMapRef"${BY_REF.has(S.layer) ? '' : ' hidden'}>${refBar(rows)}</div>
  <div id="coMap" class="co-map" data-state="cargando"><p class="co-muted" role="status">Cargando el mapa…</p></div>
  <div id="coLegend" class="co-maplegend" aria-label="Leyenda"></div>
  <p class="co-small co-muted" id="coMapNote">${only ? `Se muestran los ${plural(rows.length, 'lote elegido', 'lotes elegidos')}. ` : ''}${n ? `Filtros: ${esc(filterText())}. ` : ''}</p>
  <div class="co-row">${only ? '<button class="co-btn" data-act="soltar-mapa">Ver todos los lotes</button>' : ''}${n ? '<button class="co-btn" data-act="limpiar-mapa">Quitar filtros</button>' : ''}<a class="co-btn" href="#/lotes">Elegir lotes</a><button class="co-btn" data-act="programacion" data-ctx="mapa">Compartir programación</button></div></section>
  <section class="co-card" id="coMapLot" hidden></section>`;
}
const legend = () => { const box = $('#coLegend'); if (box && tone) box.innerHTML = tone.legend.map(e => `<span class="co-maplegend__i"><i style="background:${e.color}"></i>${esc(legendText(e))}</span>`).join('') || '<span class="co-muted">Sin lotes para mostrar.</span>'; };
function card(id) {
  const box = $('#coMapLot'), r = shown?.get(id); if (!box) return; picked = r ? id : '';
  if (!r) { box.hidden = true; return; }
  const l = r.lot, kin = (r.mixed ? r.mixed.lots : r.joint?.pending ? [r.id, r.joint.with] : [r.id]).map(i => S.calc.rows.get(i)).filter(Boolean), ref = effective(refOf([...shown.values()]), kin), c = compare(kin, {ref}), joint = kin.length > 1 ? unitsOf(kin)[0].name : '', v = (x, s) => x.tons === null ? '—' : `${t(x.tons)} Ton<small>${s}</small>`;
  box.hidden = false; box.innerHTML = `<div class="co-row co-row--between"><div><h2>${lotName(l)}</h2><p class="co-muted co-small">${esc(weekText(l.week))}${l.front ? ' · Frente ' + esc(l.front) : ''}${l.cutType ? ' · ' + esc(l.cutType) : ''}</p></div>${pill(r)}</div>${joint ? `<p><span class="co-tag">${esc(joint)}: resultado conjunto</span></p>` : ''}
  <dl class="co-strip"><div><dt>${NAMES[ref].plan}</dt><dd>${v(c.est, `${pct(c.est.share)} ${r.settled ? 'cosechado' : 'recibido'}`)}</dd></div>${ref === OFFICIAL ? '' : `<div><dt>${NAMES[OFFICIAL].plan}</dt><dd>${v(c.official, `${pct(c.official.share)} ${r.settled ? 'cosechado' : 'recibido'}`)}</dd></div>`}<div><dt>Real</dt><dd>${c.real.tons === null ? '—' : `${t(c.real.tons)} Ton`}</dd></div></dl>
  <div class="co-row"><a class="co-btn co-btn--main" href="#/lote/${encodeURIComponent(r.id)}">Ver el lote</a><label class="co-check">${picker(kin, joint || lotName(l))}<span>${kin.length > 1 ? 'Elegir el conjunto' : 'Elegir'}</span></label></div>`;
}
const style = f => { const r = shown.get(String(f.properties.lotId).toUpperCase()), c = r ? tone.colorOf(r) : '#B9C7CF'; return {color: shade(c), weight: 2, opacity: 1, fillColor: c, fillOpacity: .62}; };   // deja ver la imagen satelital debajo
/** Monta el mapa después de pintar la pantalla. */
export async function mount() {
  const box = $('#coMap'); if (!box) return unmount();
  const rows = mapRows(); shown = new Map(rows.map(r => [keyOf(r), r])); tone = paint(rows, S.layer, refOf(rows)); legend();
  try {
    const G = await tools(), list = await G.getLotGeometries([...shown.keys()]); if (!box.isConnected) return;
    features = new Map(list.map(f => [String(f.properties.lotId).toUpperCase(), f]));
    const missing = rows.filter(r => !features.has(keyOf(r))), note = $('#coMapNote');
    if (note && missing.length) note.insertAdjacentHTML('beforeend', `<details class="co-det"><summary>${plural(missing.length, 'lote')} sin polígono en el Maestro</summary><p>${missing.slice(0, 200).map(r => `<a href="#/lote/${encodeURIComponent(r.id)}">${lotName(r.lot)}</a>`).join(' · ')}</p></details>`);
    if (!list.length) { box.dataset.state = 'vacio'; box.innerHTML = '<p class="co-muted">No hay polígonos para estos lotes.</p>'; return; }
    box.innerHTML = ''; box.dataset.state = 'listo';
    // Escala gráfica: el visor compartido no la trae y no se modifica; se agrega solo a los mapas de esta página.
    if (window.L?.Map && !window.L.Map.coScale) { window.L.Map.coScale = true; window.L.Map.addInitHook(function () { window.L.control.scale({imperial: false, position: 'bottomleft'}).addTo(this); }); }
    map = G.createCasurMap(box, {outlineHalo: true, ariaLabel: 'Mapa de cosecha', featureStyle: style, selectedColor: '#FFCA28', showAnchor: false, onSelectLot: f => card(String(f.properties.lotId).toUpperCase()), lotTooltipLabel: f => { const r = shown.get(String(f.properties.lotId).toUpperCase()); return r ? `${r.lot.name || ''} · Lote ${r.lot.lot || code(r.lot)}` : ''; }, fitPadding: [18, 18], maxFitZoom: 17, layersCollapsed: true});
    map.setLots(list, features.has(picked) ? picked : ''); if (features.has(picked)) card(picked);
    box.dataset.lots = String(list.length);
  } catch (e) { box.dataset.state = 'error'; console.warn('[Cosecha] mapa', e); box.innerHTML = `<p class="co-muted" role="alert">${esc(/sin conexión/.test(e.message || '') ? e.message : 'No se pudo abrir el mapa.')}</p>`; }
}
export function unmount() { try { map?.destroy(); } catch { /* ya no estaba */ } map = null; }
/** Cambia la capa sin volver a cargar: mismos polígonos, otros colores. */
export function setLayer(layer) { S.layer = layer; const box = $('#coMapRef'); if (box) box.hidden = !BY_REF.has(layer); if (!shown) return; const rows = [...shown.values()]; tone = paint(rows, layer, refOf(rows)); legend(); if (map) map.setLots([...features.values()], picked); if (picked) card(picked); }
/** Para los reportes: polígonos y colores de lo que se está viendo. */
export async function shapes(rows, layer, key = OFFICIAL) { const G = await tools(), tn = paint(rows, layer, key), out = []; for (const r of rows) { const f = await G.getLotGeometry(keyOf(r)); if (f) out.push({row: r, feature: f, color: tn.colorOf(r), ink: inkOn(tn.colorOf(r))}); } return {tone: tn, shapes: out, missing: rows.length - out.length}; }

/* ---------- Sector de un tramo ---------- */
/** Dibuja o corrige el sector de un tramo sobre su lote. Es opcional y no cambia la superficie registrada. @param save recibe el anillo, o null para quitarlo */
export async function sectorSheet(r, c, save) {
  sheet(`Sector del tramo ${c.no}`, `<p><b>${lotName(r.lot)}</b><br><span class="co-small co-muted">Superficie registrada: ${t(c.area)} ha. El dibujo es una referencia para el mapa.</span></p><div class="co-sector" data-sector><p class="co-muted">Cargando el mapa…</p></div><p class="co-small" data-sector-say role="status">Tocá el mapa para marcar las esquinas del sector.</p>
  <div class="co-row"><button type="button" class="co-btn co-btn--main" data-s="guardar" disabled>Guardar sector</button><button type="button" class="co-btn" data-s="atras">Deshacer punto</button><button type="button" class="co-btn" data-s="limpiar">Borrar</button><label class="co-btn">Importar<input type="file" accept=".geojson,.json,.kml" data-s-file hidden></label></div>`);
  const d = document.querySelector('dialog.co-sheet'), box = d.querySelector('[data-sector]'), say = d.querySelector('[data-sector-say]'); let ring = c.geo ? c.geo.map(p => p.slice()) : [], L, m, layer, pins = [], base = null;
  try { const G = await tools(); L = window.L; base = await G.getLotGeometry(keyOf(r)); if (!d.open) return; } catch { box.innerHTML = '<p class="co-muted">El mapa no está disponible sin conexión en este equipo.</p>'; return; }
  box.innerHTML = ''; m = L.map(box, {zoomControl: true, attributionControl: true}); L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, attribution: 'Powered by Esri'}).addTo(m); L.control.scale({imperial: false}).addTo(m);
  if (base) { const g = L.geoJSON(base, {style: {color: '#FFD54A', weight: 3, fillOpacity: .08}, interactive: false}).addTo(m); m.fitBounds(g.getBounds(), {padding: [18, 18]}); } else m.setView(ring[0] ? [ring[0][1], ring[0][0]] : [11.9, -86], 15);
  const others = r.cuts.corte.filter(x => x.id !== c.id && x.geo); for (const x of others) L.polygon(x.geo.map(p => [p[1], p[0]]), {color: x.reason === 'incendio' ? TONES.incendio[0] : TONES.corte[0], weight: 2, fillOpacity: .3, interactive: false}).addTo(m);
  const draw = () => {
    layer?.remove(); pins.forEach(p => p.remove()); pins = []; const tint = c.reason === 'incendio' ? TONES.incendio[0] : TONES.corte[0]; layer = L.polygon(ring.map(p => [p[1], p[0]]), {color: tint, weight: 3, fillColor: tint, fillOpacity: .45, interactive: false}).addTo(m);
    ring.forEach((p, i) => { const k = L.marker([p[1], p[0]], {draggable: true, icon: L.divIcon({className: 'co-pin', iconSize: [22, 22]})}).addTo(m); k.on('drag', () => { const q = k.getLatLng(); ring[i] = [q.lng, q.lat]; layer.setLatLngs(ring.map(z => [z[1], z[0]])); }); k.on('dragend', draw); pins.push(k); });
    const full = ring.length >= 3, bad = full && tangled(ring), x = full && !bad ? checkSector(ring, base?.geometry, others.map(o => o.geo)) : null; d.querySelector('[data-s=guardar]').disabled = ring.length > 0 && (!full || bad) || (!ring.length && !c.geo);
    say.innerHTML = !ring.length ? 'Tocá el mapa para marcar las esquinas del sector.' : !full ? 'Marcá al menos tres esquinas.' : bad ? '<b class="co-fin__warn">Los lados se cruzan: mové o borrá una esquina.</b>' : [`El dibujo mide ${t(ringArea(ring))} ha`, x.out > .03 ? `<b class="co-fin__warn">${pct(x.out)} queda fuera del lote</b>` : '', x.over > .03 ? `<b class="co-fin__warn">${pct(x.over)} se superpone con otro tramo</b>` : ''].filter(Boolean).join(' · ');
  };
  m.on('click', e => { if (ring.length >= 80) return; ring.push([e.latlng.lng, e.latlng.lat]); draw(); }); draw(); d.addEventListener('close', () => m.remove());
  d.querySelector('[data-s-file]').addEventListener('change', async e => { const f = e.target.files[0], x = f ? readSector(await f.text()) : null; e.target.value = ''; if (!x) return void (say.innerHTML = '<b class="co-fin__warn">Ese archivo no trae un polígono que se pueda leer.</b>'); ring = x; draw(); m.fitBounds(layer.getBounds(), {padding: [24, 24]}); });
  d.addEventListener('click', e => { const how = e.target.closest('[data-s]')?.dataset.s; if (how === 'atras') { ring.pop(); draw(); } else if (how === 'limpiar') { ring = []; draw(); } else if (how === 'guardar') { d.close(); void save(ring.length ? clean(ring) : null); } });
}
