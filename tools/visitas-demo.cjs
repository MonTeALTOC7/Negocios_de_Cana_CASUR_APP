// Visitas con datos FICTICIOS para capturas y pruebas de pantalla. Nada sale del equipo: servidor local y perfil de navegador descartable.
// Los nombres de productores y fincas del Maestro se reemplazan al servir (nunca se muestra uno real); las fotos se dibujan en el navegador.
const http = require('http'), fs = require('fs'), path = require('path');
const P = '/Negocios_de_Cana_CASUR_APP/', types = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json'};
const FARMS = {993: 'Agrícola Ñandú (ejemplo)', 992: 'Hermanos Pérez Muñoz (ejemplo)', 991: 'El Porvenir (ejemplo)'};
const RENAME = `const demoFarm = c => (${JSON.stringify(FARMS)})[c] || 'Productor de ejemplo ' + c;\n`;
/** Reemplaza el nombre de cada finca al armar el Maestro. Falla si el código cambió: jamás se sigue con nombres reales. */
function anonymous(src) {
  const parts = [['farm: {code: farmCode, name: d.name ?? p.name ?? null,', 'farm: {code: farmCode, name: demoFarm(farmCode),']]; let out = src;
  for (const [a, b] of parts) { if (!out.includes(a)) throw Error('maestro-central.js cambió: revisar el reemplazo de nombres de tools/visitas-demo.cjs'); out = out.replace(a, b); }
  return RENAME + out;
}
const now = () => new Date().toISOString();
const ACTIVE = () => `export const F4_ACTIVATION = Object.freeze(${JSON.stringify({active: true, activatedAt: now(), inventoryAt: now(), devicesInUse: 1, devices: [{id: 'demo', version: '1.19.0', format: 2}]})});`;
/** Servidor local. `opts.root` se puede cambiar en marcha (otra versión en la misma dirección). `f4`: simula la activación solo en la respuesta (el archivo del repositorio no cambia). */
async function serve(root, opts = {}) {
  const s = http.createServer((req, res) => { let f = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (!f.startsWith(P)) return void res.writeHead(404).end(); f = f.slice(P.length) || 'index.html'; if (f.endsWith('/')) f += 'index.html';
    const top = opts.root || root, full = path.join(top, f); if (!full.startsWith(top) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) return void res.writeHead(404).end();
    let body = fs.readFileSync(full); if (f === 'core/shared-data/maestro-central.js') body = anonymous(body.toString()); if (opts.f4 && f.endsWith('js/f4-activation.js')) body = ACTIVE();
    res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store'}); res.end(body); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); return {url: `http://127.0.0.1:${s.address().port}${P}modules/visitas/`, close: () => s.close(), opts};
}
const ready = p => p.waitForFunction(() => window.CASUR_VISITAS_READY === true, null, {timeout: 90000});
const run = (p, body, arg) => p.evaluate(async ([src, arg]) => { const imp = f => import(new URL('js/' + f, location.href).href); return (0, eval)('(' + src + ')')(imp, arg); }, [body.toString(), arg]);

/** Siembra (se ejecuta en la página): dos visitas, hallazgos, seguimientos, atenciones y fotos de los tres formatos. Devuelve los identificadores. */
async function seedBody(imp, {farm, key, key2, scale}) {
  const M = await imp('model.js'), s = await imp('store.js'), PH = await imp('photos.js'), G = await imp('geo.js'), LM = await imp('label-model.js');
  await s.setSetting('author', 'Técnico de ejemplo');
  const DAY = 86400000, at = d => new Date(Date.now() - d * DAY).toISOString(), day = d => at(d).slice(0, 10);
  const ctx = await M.contextFor(farm, key), code = ctx.record.identity.lotCode, feats = await G.featuresFor([code]);
  const own = feats.filter(f => String(f.properties.lotId).toUpperCase() === String(code).toUpperCase()), pts = own.flatMap(f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map(p => p[0])).flat();
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], mid = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]; let inside = null, best = 1 / 0;
  for (let a = 1; a < 40; a++) for (let b = 1; b < 40; b++) { const q = [box[0] + (box[2] - box[0]) * a / 40, box[1] + (box[3] - box[1]) * b / 40], d = Math.hypot(q[0] - mid[0], q[1] - mid[1]); if (d < best && own.some(f => LM.pointInGeometry(f.geometry, q))) { inside = q; best = d; } }
  const LOC = {dentro: {lat: inside[1], lon: inside[0], accuracy: 6, source: 'exif'}, fuera: {lat: box[3] + 0.0022, lon: inside[0] + 0.0012, accuracy: 7, source: 'device'}, ninguna: {source: 'none'}};
  /** Cañaveral dibujado: cielo, surcos y hojas. Sin personas ni lugares. */
  async function cane(w, h, seed, scene = 'campo') {
    let r = seed * 7919; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), u = Math.min(w, h) / 100;
    if (scene === 'reunion') { x.fillStyle = '#D9CDB8'; x.fillRect(0, 0, w, h); x.fillStyle = '#B89F7A'; x.fillRect(0, h * .62, w, h * .38); x.fillStyle = '#7A5C3B'; x.fillRect(w * .12, h * .52, w * .76, h * .09); for (let i = 0; i < 5; i++) { x.fillStyle = ['#F4F1EA', '#E8E2D4', '#FFFFFF'][i % 3]; x.fillRect(w * (.18 + i * .14), h * .49, w * .09, h * .035); } x.fillStyle = '#8FB6C4'; x.fillRect(w * .2, h * .1, w * .26, h * .24); x.fillRect(w * .54, h * .1, w * .26, h * .24); }
    else { const g = x.createLinearGradient(0, 0, 0, h * .4); g.addColorStop(0, '#7FB2D9'); g.addColorStop(1, '#DDEBF3'); x.fillStyle = g; x.fillRect(0, 0, w, h * .4); const e = x.createLinearGradient(0, h * .36, 0, h); e.addColorStop(0, '#5E7F3C'); e.addColorStop(1, '#6B4E2E'); x.fillStyle = e; x.fillRect(0, h * .36, w, h * .64);
      for (let row = 0; row < 9; row++) { const y = h * (.42 + row * .075), k = .5 + row * .16; for (let i = 0; i < 46; i++) { const px = rnd() * w * 1.1 - w * .05, len = (10 + rnd() * 16) * u * k, bend = (rnd() - .5) * 16 * u * k; x.strokeStyle = `hsl(${74 + rnd() * 34},${38 + rnd() * 24}%,${22 + rnd() * 26}%)`; x.lineWidth = (.35 + rnd() * .5) * u * k; x.beginPath(); x.moveTo(px, y + 6 * u * k); x.quadraticCurveTo(px + bend * .3, y - len * .6, px + bend, y - len); x.stroke(); } } }
    const d = x.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - .5) * 26; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } x.putImageData(d, 0, 0);
    return new Promise(z => c.toBlob(z, 'image/jpeg', .93));
  }
  async function photo(name, [w, h], days, more = {}) {
    const {loc = 'dentro', scene, context = ctx, lotKey = context.lotKey, ...x} = more, blob = await cane(Math.round(w * scale), Math.round(h * scale), name.length * 13 + days + 1, scene);
    const {record} = await PH.createPhotoRecord(new File([blob], name + '.jpg', {type: 'image/jpeg', lastModified: Date.now() - days * DAY}), {source: 'gallery', producer: context.producer, record: lotKey ? context.record : null, dataVersion: context.dataVersion, lotKey, author: 'Técnico de ejemplo', caption: x.caption || '', visitId: x.visitId || null, findingId: x.findingId || null, followupId: x.followupId || null, role: x.role || 'inicial'});
    Object.assign(record, {location: LOC[loc], takenAt: at(days), addedAt: at(days), ...(x.category ? {category: x.category} : {}), ...(x.annotations ? {annotations: x.annotations} : {})}); await s.put('photos', record); return record.id;
  }
  const v = await M.createVisit({farmCode: farm, lotKeys: [key, key2], startedAt: at(2), notes: 'Recorrido general con el productor. Caña pareja en la cabecera; se acordó revisar el drenaje.', condition: 'positiva'});
  await M.saveVisitObservation(v.id, {text: 'Población pareja, sin claros en los primeros surcos.', condition: 'positiva', lotKey: key, at: at(2)});
  await M.saveVisitObservation(v.id, {text: 'Encharcamiento leve en el costado este después de la lluvia.', condition: 'preventiva', lotKey: key2, at: at(2)});
  const old = await M.createVisit({farmCode: farm, lotKeys: [key], startedAt: at(33), notes: 'Revisión de germinación.'}); await M.closeVisit(old.id);
  const f1 = await M.createFinding({visit: v, lotKey: key, categoryId: 'malezas', observation: 'Maleza de hoja ancha en la cabecera sur, entre el surco 4 y el 12.', observedAt: at(2)});
  const f2 = await M.createFinding({context: ctx, categoryId: 'riego', observation: 'Compuerta con fuga: baja presión en los últimos surcos.', observedAt: at(9)});
  const rec = await M.createFollowup({kind: 'recomendacion', finding: f1, text: 'Control manual de maleza en la cabecera sur antes del próximo riego.', followup: {dueDate: day(-6)}});
  await M.createFollowup({kind: 'solicitud', context: ctx, text: 'Reparación de compuerta', extra: {requestType: 'servicio', requiredDate: day(-10)}});
  await M.createFollowup({kind: 'compromiso', visit: v, lotKey: key2, text: 'Limpiar el drenaje del costado este', extra: {dueDate: day(3), responsible: 'Productor'}});
  const att = await M.createFollowup({kind: 'atencion', context: {...ctx, lotKey: null, record: null}, text: 'Se explicó el calendario de cosecha y se resolvieron dudas del contrato.', extra: {medium: 'oficina', subject: 'Calendario de cosecha'}});
  const other = await M.contextFor('992').catch(() => null); if (other?.producer) await M.createFinding({context: other, categoryId: 'plagas', observation: 'Trampas con capturas bajas.', observedAt: at(5)});
  const V = [1200, 1600], H = [1600, 1200], Q = [1300, 1300], ids = {visit: v.id, finding: f1.id, attention: att.id, rec: rec.id};
  ids.vertical = await photo('vertical', V, 2, {findingId: f1.id, visitId: v.id, caption: 'Maleza en la cabecera sur'});
  ids.fuera = await photo('fuera', H, 2, {visitId: v.id, loc: 'fuera', category: 'poblacion', caption: 'Vista general desde el callejón'});
  ids.despues = await photo('despues', V, 1, {followupId: rec.id, findingId: f1.id, role: 'seguimiento', caption: 'Cabecera ya limpia'});
  ids.cuadrada = await photo('cuadrada', Q, 9, {findingId: f2.id, loc: 'ninguna', caption: 'Fuga en la compuerta'});
  ids.rapida = await photo('rapida', V, 0, {category: 'desarrollo', caption: 'Desarrollo parejo, buen color. Se observan entre nueve y once entrenudos en la mayoría de los tallos revisados; continuar con el plan de riego según lo conversado con el productor.'});
  ids.reunion = await photo('reunion', H, 4, {followupId: att.id, loc: 'ninguna', scene: 'reunion', lotKey: null, caption: 'Reunión sobre el calendario de cosecha'});
  const none = {producer: null, record: null, dataVersion: null, lotKey: null}; ids.ordenar = await photo('ordenar', V, 0, {context: none, loc: 'ninguna'});
  return ids;
}
const seed = (p, o = {}) => run(p, seedBody, {farm: '993', key: '993|01', key2: '993|21', scale: 1, ...o});
module.exports = {serve, ready, run, seed, FARMS};
