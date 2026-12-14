// Auditoría de fragmentos GIS de Visitas (v1.4): verifica, sobre los archivos GIS REALES publicados
// (shared/geo/data), que la fusión por suerte de modules/visitas/js/geo.js (mergeLotFragments):
//   · no pierde fragmentos ni partes (cada polígono de origen aparece exactamente una vez en su suerte),
//   · no mezcla suertes (cada parte fusionada pertenece al mismo lotId y a la zona declarada en el manifiesto),
//   · no altera coordenadas ni áreas (área de la suerte fusionada = suma exacta de sus fragmentos),
//   · conserva los conteos del manifiesto (suertes, fragmentos por zona y totales) y la integridad SHA-256 de cada zona.
// Nota: el GeoJSON publicado trae una entidad por suerte (MultiPolygon); los «fragmentos» del manifiesto son sus partes
// poligonales. La entidad sin lotId del manifiesto (missingLotIdCount) es del SHP de origen y no se publica.
// Solo lectura. Uso: node tools/visitas-auditoria-fragmentos-gis.mjs [salida.json]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {mergeLotFragments} from '../modules/visitas/js/geo.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), dataDir = path.join(root, 'shared/geo/data');
const manifest = JSON.parse(fs.readFileSync(path.join(dataDir, 'manifest.json'), 'utf8'));
const R = 6371008.8, rad = d => d * Math.PI / 180;
/** Área (m²) de un anillo en proyección local equivalente (suficiente para comparar exactitud relativa). */
const ringArea = ring => { const k = Math.cos(rad(ring[0][1])); let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (rad(ring[j][0]) * k * R) * (rad(ring[i][1]) * R) - (rad(ring[i][0]) * k * R) * (rad(ring[j][1]) * R); return Math.abs(a) / 2; };
const polyArea = ([outer, ...holes]) => ringArea(outer) - holes.reduce((s, h) => s + ringArea(h), 0);
const partsOf = g => g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
const key = poly => crypto.createHash('sha1').update(JSON.stringify(poly)).digest('hex');

const findings = [], fail = m => findings.push(m);
const zones = [], source = new Map();   // lotId → {zones:Set, parts:[hash], area, fragments}
let features = 0, missingLotId = 0, emptyGeometry = 0;
for (const [zoneKey, z] of Object.entries(manifest.zones)) {
  const buf = fs.readFileSync(path.join(dataDir, z.file));
  if (z.sha256 && crypto.createHash('sha256').update(buf).digest('hex') !== z.sha256) fail(`SHA-256 de ${z.file} no coincide con el manifiesto`);
  const fc = JSON.parse(buf), items = [];
  for (const f of fc.features) {
    features++;
    const lotId = String(f.properties?.lotId || '').toUpperCase(), parts = partsOf(f.geometry);
    if (!lotId) { missingLotId++; continue; }
    if (!parts.length) { emptyGeometry++; continue; }
    items.push({lotId, feature: f, bbox: f.bbox});
    const s = source.get(lotId) || {zones: new Set(), parts: [], area: 0, fragments: 0};
    s.zones.add(zoneKey); s.fragments += parts.length; s.entities = (s.entities || 0) + 1; for (const p of parts) { s.parts.push(key(p)); s.area += polyArea(p); }
    source.set(lotId, s);
  }
  const zoneParts = items.reduce((a, i) => a + partsOf(i.feature.geometry).length, 0);
  if (z.fragmentCount !== undefined && zoneParts !== z.fragmentCount) fail(`${zoneKey}: ${zoneParts} partes vs ${z.fragmentCount} fragmentos en el manifiesto`);
  for (const i of items) if (i.feature.properties?.fragmentCount !== undefined && i.feature.properties.fragmentCount !== partsOf(i.feature.geometry).length) fail(`${i.lotId}: fragmentCount publicado ≠ partes`);
  zones.push([zoneKey, items]);
}
const merged = mergeLotFragments(zones);
let maxRelAreaDiff = 0, multiFragmentLots = 0, partsTotal = 0;
for (const lot of merged) {
  const id = lot.properties.lotId, s = source.get(id), parts = lot.geometry.coordinates;
  partsTotal += parts.length;
  if (!s) { fail(`${id}: suerte fusionada sin origen`); continue; }
  if (s.zones.size !== 1) fail(`${id}: fragmentos en varias zonas (${[...s.zones]})`);
  if (manifest.lotIndex?.[id] && manifest.lotIndex[id] !== lot.properties.zone) fail(`${id}: zona ${lot.properties.zone} ≠ manifiesto ${manifest.lotIndex[id]}`);
  if (lot.properties.fragmentCount !== s.fragments) fail(`${id}: ${lot.properties.fragmentCount} fragmentos fusionados vs ${s.fragments} de origen`);
  const got = parts.map(key);
  if (got.length !== s.parts.length || got.some((h, i) => h !== s.parts[i])) fail(`${id}: partes perdidas, duplicadas o alteradas`);
  const area = parts.reduce((a, p) => a + polyArea(p), 0), rel = Math.abs(area - s.area) / Math.max(s.area, 1e-9);
  maxRelAreaDiff = Math.max(maxRelAreaDiff, rel); if (rel > 1e-12) fail(`${id}: área ${area} ≠ ${s.area}`);
  const [x0, y0, x1, y1] = lot.bbox; if (!(lot.properties.anchor[0] >= x0 && lot.properties.anchor[0] <= x1 && lot.properties.anchor[1] >= y0 && lot.properties.anchor[1] <= y1)) fail(`${id}: ancla fuera de la caja`);
  if (s.fragments > 1) multiFragmentLots++;
}
if (merged.length !== source.size) fail(`${merged.length} suertes fusionadas vs ${source.size} lotId de origen`);
if (manifest.lotCount !== undefined && merged.length !== manifest.lotCount) fail(`${merged.length} suertes vs ${manifest.lotCount} del manifiesto`);
if (missingLotId) fail(`${missingLotId} entidades publicadas sin lotId`);
if (manifest.fragmentCount !== undefined && partsTotal !== manifest.fragmentCount) fail(`${partsTotal} partes fusionadas vs ${manifest.fragmentCount} fragmentos del manifiesto`);
const report = {dataVersion: manifest.dataVersion, source: manifest.source, sourceSha256: manifest.sourceSha256, zonas: zones.length, entidadesPublicadas: features,
  fragmentosConLotId: [...source.values()].reduce((a, s) => a + s.fragments, 0), manifiestoFragmentos: manifest.fragmentCount, sinLotIdPublicadas: missingLotId, sinLotIdEnOrigen: manifest.missingLotIdCount ?? null,
  suertesEnVariasEntidades: [...source.values()].filter(s => s.entities > 1).length, sinGeometria: emptyGeometry,
  suertes: merged.length, manifiestoSuertes: manifest.lotCount, suertesConVariosFragmentos: multiFragmentLots, partesPoligonales: partsTotal,
  maxDiferenciaRelativaArea: maxRelAreaDiff, hallazgos: findings, resultado: findings.length ? 'FALLA' : 'OK'};
console.log(JSON.stringify({...report, hallazgos: findings.slice(0, 20)}, null, 1));
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 1));
if (findings.length) process.exitCode = 1;
