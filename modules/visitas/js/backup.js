/* Respaldo y restauración de Visitas.
   - Cada parte es un ZIP autosuficiente: todos los datos estructurados (fichas) + una porción de los archivos (fotos
     originales y copias o miniaturas de documentos). La división depende de la memoria declarada del dispositivo y
     cuenta TODO lo que va en la parte: datos repetidos, archivos y la cabecera ZIP de cada entrada (P2-02).
   - Esquema 4 (1.6 F0): el manifiesto declara la identidad dueña (usuario + entorno + servidor), el SHA-256 de cada
     archivo de datos y el inventario de documentos (id, revisión, tipo de archivo, MIME, tamaño y SHA-256). Nada de
     handles, credenciales ni rutas absolutas.
   - Validación previa (inspectBackup): una parte con manifiesto inválido, datos alterados, rutas inseguras o de otra
     identidad se RECHAZA entera y no escribe nada por ninguna vía. Un archivo dañado, de tipo distinto al declarado
     (P2-03) o faltante se excluye y se informa.
   - Restauración atómica por parte validada (una transacción): no deja estados parciales engañosos. Repara copias que
     faltan desde un ZIP válido posterior; nunca sobrescribe un archivo local distinto (se informa como conflicto).
   - Compatible con los respaldos anteriores (esquemas 1–3): se migran con la misma regla de la base local; sus
     documentos se restauran «en revisión» (procedencia por confirmar).
   - Un ZIP generado no es un respaldo comprobado: «Comprobar» relee los archivos desde donde se guardaron y verifica
     cada ficha, revisión y copia. Solo eso cuenta como evidencia para retirar datos del equipo. */
import {createStoredZip, readStoredZip} from './zip.js';
import * as store from './store.js';
import {sha256, photoExtension} from './photos.js';
import {ownerKey, docVisibility, coverageIndex, docBackupState, extOf, sniffMime, sameFamily, safeZipPath} from './protection.js';

export const BACKUP_SCHEMA = 'casur-visitas-respaldo';
export const BACKUP_SCHEMA_VERSION = 4;   // v4: dueño, integridad de datos, inventario de documentos y partición conjunta
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
export const fileDate = (d = new Date()) => `${String(d.getDate()).padStart(2, '0')}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
const clean = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'sin_dato';
const enc = new TextEncoder();
/** Bytes que ocupa una entrada «stored» en el ZIP además de su contenido (cabecera local + directorio central). */
export const zipOverhead = name => 30 + 46 + 2 * enc.encode(name).length;

export function partLimitBytes() {
  const gb = Number(navigator.deviceMemory) || 4;
  return Math.round(Math.min(200, Math.max(40, gb * 25)) * 1024 * 1024);
}
export function photoPath(photo, visit) {
  const d = new Date(visit?.startedAt || photo.takenAt || photo.addedAt), p = photo.producer || visit?.producer || null;
  const folder = visit?.id || photo.visitId || (photo.findingId ? 'campo-' + photo.findingId : 'evidencias');
  return `fotos/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${p ? `${clean(p.code)}_${clean(p.name)}` : 'sin_identificar'}/${clean(folder)}/${clean(photo.id)}.${photoExtension(photo)}`;
}
const meta = photo => { const {blob, thumb, ...rest} = photo; return rest; };
/** Ficha de un documento para el ZIP: sin binarios ni rutas que no sean relativas a la carpeta de documentos. */
export const docMeta = d => { const {copy, thumb, ...rest} = d; if (rest.folderPath && !/^Visitas_CASUR_documentos\/[^/\\]+$/.test(rest.folderPath)) rest.folderPath = null; return rest; };
/** Ruta del archivo de un documento en el ZIP (la extensión sale del MIME real). Esquema ≤ 3: `documentos/<id>.jpg|pdf`. */
export const docPath = (d, kind = 'copia') => kind === 'miniatura' ? `documentos/miniaturas/${clean(d.id)}.jpg` : `documentos/${clean(d.id)}.${extOf(d.copyType) || (d.copyType === 'application/pdf' ? 'pdf' : 'jpg')}`;
const legacyDocPath = d => `documentos/${clean(d.id)}.${d.copyType === 'application/pdf' ? 'pdf' : 'jpg'}`;
const json = v => new Blob([JSON.stringify(v)], {type: 'application/json'});
const DATA_FILES = [['visits', 'datos/visitas.json'], ['findings', 'datos/hallazgos.json'], ['followups', 'datos/seguimientos.json'], ['photos', 'datos/fotos.json'], ['documents', 'datos/documentos.json']];

/** Agrupa archivos en partes sin superar `limit` contando la base repetida (datos + manifiesto) y la cabecera de cada
 *  entrada. Un archivo que por sí solo supera el límite va en una parte propia (marcada `oversize`). Pura. */
export function partition(items, {limit, base = 0}) {
  const groups = [{items: [], bytes: base}];
  for (const it of items) {
    const cost = it.size + zipOverhead(it.path) + 160;   // 160 ≈ su línea en el manifiesto
    const g = groups.at(-1);
    if (g.items.length && g.bytes + cost > limit) groups.push({items: [], bytes: base});
    groups.at(-1).items.push(it); groups.at(-1).bytes += cost;
  }
  for (const g of groups) g.oversize = g.bytes > limit;
  return groups;
}

export async function buildBackup({scope = 'pending', limit = partLimitBytes(), onProgress = () => {}} = {}) {
  const [visits, findings, followups, photos, allDocs, backups, owner, lock] = await Promise.all([store.all('visits'), store.all('findings'), store.all('followups'), store.all('photos'),
    store.all('documents').catch(() => []), store.all('backups'), store.getSetting('deviceOwner', null), store.getSetting('localLock', null)]);
  if (lock) throw Error('El acceso local está bloqueado: volvé a iniciar sesión para exportar un respaldo.');
  const key = ownerKey(owner), documents = allDocs.filter(d => docVisibility(d, key) !== 'oculto');   // nunca datos de otra identidad
  const byVisit = new Map(visits.map(v => [v.id, v])), cov = coverageIndex(backups, key);
  const items = [];
  for (const p of photos.filter(p => p.blob && (scope === 'all' || p.backupState !== 'confirmada')).sort((a, b) => String(a.addedAt).localeCompare(String(b.addedAt))))
    items.push({kind: 'foto', id: p.id, path: photoPath(p, byVisit.get(p.visitId)), blob: p.blob, size: p.blob.size, type: p.type || p.blob.type || 'image/jpeg', sha256: p.sha256, date: new Date(p.takenAt || p.addedAt)});
  for (const d of documents.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) {
    if (scope !== 'all' && docBackupState(d, cov) === 'comprobado') continue;
    if (d.copy && !d.copyCorrupt) items.push({kind: 'copia', id: d.id, rev: d.rev ?? 0, path: docPath(d), blob: d.copy, size: d.copy.size, type: d.copyType || d.copy.type, sha256: d.copySha256, date: new Date(d.createdAt)});
    else if (d.thumb) items.push({kind: 'miniatura', id: d.id, rev: d.rev ?? 0, path: docPath(d, 'miniatura'), blob: d.thumb, size: d.thumb.size, type: d.thumb.type || 'image/jpeg', sha256: await sha256(d.thumb), date: new Date(d.createdAt)});
  }
  const data = {visits, findings, followups, photos: photos.map(meta), documents: documents.map(docMeta)}, dataBlobs = {}, dataInfo = {};
  for (const [k, name] of DATA_FILES) { const b = json(data[k]); dataBlobs[name] = b; dataInfo[name] = {sha256: await sha256(b), size: b.size}; }
  const base = Object.entries(dataBlobs).reduce((n, [name, b]) => n + b.size + zipOverhead(name), 0) + 4096 + zipOverhead('manifest.json');
  const groups = partition(items, {limit, base});
  const id = store.newId('respaldo'), createdAt = new Date().toISOString(), stamp = fileDate(new Date(createdAt)), parts = [];
  const ownerInfo = owner ? {key, id: owner.id, name: owner.name || '', environment: owner.environment || null, endpoint: owner.endpoint || null} : null;
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i].items, ph = group.filter(x => x.kind === 'foto'), dc = group.filter(x => x.kind !== 'foto');
    const manifest = {schema: BACKUP_SCHEMA, schemaVersion: BACKUP_SCHEMA_VERSION, backupId: id, createdAt, part: i + 1, parts: groups.length,
      app: 'Visitas de Campo Productores de Caña', owner: ownerInfo, data: dataInfo,
      counts: {visits: visits.length, findings: findings.length, followups: followups.length, photos: photos.length, documents: documents.length, photosInPart: ph.length, documentFilesInPart: dc.length},
      photos: ph.map(x => ({id: x.id, path: x.path, sha256: x.sha256, size: x.size, type: x.type})),
      documents: dc.map(x => ({id: x.id, rev: x.rev, kind: x.kind, path: x.path, sha256: x.sha256, size: x.size, type: x.type}))};
    onProgress({part: i + 1, parts: groups.length});
    const blob = await createStoredZip([{name: 'manifest.json', blob: json(manifest)}, ...Object.entries(dataBlobs).map(([name, b]) => ({name, blob: b})),
      ...group.map(x => ({name: x.path, blob: x.blob, date: x.date}))]);
    parts.push({name: `Respaldo_Visitas_${stamp}${groups.length > 1 ? `_parte_${i + 1}_de_${groups.length}` : ''}.zip`, blob, photoIds: ph.map(x => x.id),
      docs: dc.map(x => ({id: x.id, rev: x.rev, ...(x.kind === 'copia' ? {copySha256: x.sha256} : {thumbSha256: x.sha256})})), bytes: blob.size, limit, oversize: groups[i].oversize});
  }
  // Fichas de documentos sin archivo (solo metadatos): las cubre cualquier parte (todas llevan los datos).
  const withFile = new Set(items.filter(x => x.kind !== 'foto').map(x => x.id));
  const fichas = documents.filter(d => !withFile.has(d.id) && !d.copy && !d.thumb).map(d => ({id: d.id, rev: d.rev ?? 0}));
  if (parts.length) parts[0].docs.push(...fichas);
  return {id, createdAt, scope, ownerKey: key, parts};
}
/** Registra el respaldo GENERADO (no prueba que se haya guardado: para eso, verifyBackupFiles). */
export async function markExported(backup) {
  const ids = new Set(backup.parts.flatMap(p => p.photoIds)), at = new Date().toISOString();
  const photos = (await store.all('photos')).filter(p => ids.has(p.id));
  await store.putMany([
    ['backups', {id: backup.id, createdAt: backup.createdAt, scope: backup.scope, ownerKey: backup.ownerKey ?? null, confirmedAt: null, verified: null,
      parts: backup.parts.map(p => ({name: p.name, bytes: p.bytes, photoIds: p.photoIds, docs: p.docs || [], oversize: !!p.oversize}))}],
    ...photos.map(p => ['photos', {...p, backupState: p.backupState === 'confirmada' ? 'confirmada' : 'exportada', exports: [...(p.exports || []), {backupId: backup.id, at}]}]),
  ]);
}
/** Compatibilidad (≤ 1.5.x): confirmación manual. Ya NO cuenta como evidencia para retirar datos; usar verifyBackupFiles. */
export async function confirmBackup(backupId) {
  const backup = await store.get('backups', backupId); if (!backup) throw Error('Respaldo no encontrado');
  const ids = new Set(backup.parts.flatMap(p => p.photoIds)), at = new Date().toISOString();
  const photos = (await store.all('photos')).filter(p => ids.has(p.id));
  await store.putMany([['backups', {...backup, confirmedAt: at}], ...photos.map(p => ['photos', {...p, backupState: 'confirmada', confirmedAt: at}])]);
}

/* ---------- Validación previa (sin escribir nada) ---------- */
const SNIFF_BYTES = 16;
async function checkItem(byName, it, {expectedSha, expectedType}) {
  if (!safeZipPath(it.path)) return {status: 'invalido', reason: 'ruta insegura'};
  const e = byName.get(it.path); if (!e) return {status: 'faltante', reason: 'falta en el ZIP'};
  if (it.size !== undefined && e.size !== it.size) return {status: 'danado', reason: 'tamaño distinto'};
  let blob; try { blob = await e.read(); } catch (err) { return {status: 'danado', reason: err.message}; }
  const type = expectedType || it.type, ext = (it.path.match(/\.([A-Za-z0-9]{1,5})$/) || [])[1]?.toLowerCase();
  const sniff = sniffMime(new Uint8Array(await blob.slice(0, SNIFF_BYTES).arrayBuffer()));
  if (type && sniff && !sameFamily(sniff, type)) return {status: 'invalido', reason: `contenido ${sniff} declarado como ${type}`};
  if (it.strictExt && extOf(type) && ext !== extOf(type) && !(ext === 'jpeg' && extOf(type) === 'jpg')) return {status: 'invalido', reason: `extensión .${ext} para ${type}`};
  const sha = await sha256(blob);
  if (sha !== (expectedSha ?? it.sha256) || (it.sha256 && sha !== it.sha256)) return {status: 'danado', reason: 'SHA-256 distinto'};
  return {status: 'ok', blob: blob.slice(0, blob.size, type || blob.type), sha256: sha};
}
/**
 * Lee y valida partes de respaldo SIN escribir nada. Devuelve {parts:[{file, ok, error, manifest, data, photos, docs}]}.
 * Una parte se rechaza entera (ok=false) si: no es ZIP, el manifiesto es inválido o de una versión futura, un archivo
 * de datos no coincide con su SHA-256 declarado, hay rutas inseguras, o pertenece a otra identidad.
 */
export async function inspectBackup(files, {currentKey = null} = {}) {
  const out = [];
  for (const file of files) {
    const part = {file: file.name, ok: false, error: null, manifest: null, data: null, photos: [], docs: []};
    out.push(part);
    try {
      const entries = await readStoredZip(file), byName = new Map(entries.map(e => [e.name, e]));
      if (entries.some(e => !safeZipPath(e.name))) throw Error('contiene rutas no permitidas');
      const readText = async name => (await (await byName.get(name).read()).text());
      if (!byName.has('manifest.json')) throw Error('falta manifest.json');
      const manifest = JSON.parse(await readText('manifest.json'));
      if (manifest?.schema !== BACKUP_SCHEMA || !(manifest.schemaVersion >= 1) || manifest.schemaVersion > BACKUP_SCHEMA_VERSION) throw Error('no es un respaldo de Visitas compatible');
      if (!manifest.backupId || !(manifest.part >= 1) || !(manifest.parts >= manifest.part)) throw Error('manifiesto incompleto');
      const v = manifest.schemaVersion;
      if (v >= 4) {
        // Un respaldo con dueño solo se restaura o comprueba con ESA identidad: sin sesión, sus registros quedarían a
        // nombre de quien entre después (mezcla entre usuarios).
        if (manifest.owner?.key && !currentKey) throw Error(`respaldo de ${manifest.owner.name || 'un usuario'}: iniciá sesión con ese usuario antes de restaurarlo`);
        if (currentKey && manifest.owner?.key && manifest.owner.key !== currentKey) throw Error(`respaldo de otra identidad (${manifest.owner.name || 'otro usuario'}${manifest.owner.environment ? ', ' + manifest.owner.environment : ''})`);
        for (const [name, info] of Object.entries(manifest.data || {})) {
          const e = byName.get(name); if (!e) throw Error('falta ' + name);
          if (await sha256(await e.read()) !== info.sha256) throw Error(`${name} alterado (SHA-256 distinto)`);
        }
      }
      const readJson = async (name, optional = false) => { if (!byName.has(name)) { if (optional) return []; throw Error('falta ' + name); } return JSON.parse(await readText(name)); };
      const data = {visits: await readJson('datos/visitas.json'), findings: await readJson('datos/hallazgos.json', true), followups: await readJson('datos/seguimientos.json'),
        photos: await readJson('datos/fotos.json'), documents: await readJson('datos/documentos.json', true)};
      for (const [k, list] of Object.entries(data)) if (!Array.isArray(list) || list.some(x => !x || typeof x.id !== 'string')) throw Error(`datos de ${k} con formato inválido`);
      part.manifest = manifest; part.data = data;
      const photoMeta = new Map(data.photos.map(p => [p.id, p]));
      for (const it of manifest.photos || []) {
        const m = photoMeta.get(it.id);
        const r = await checkItem(byName, it, {expectedSha: m?.sha256 ?? it.sha256, expectedType: m?.type || it.type});
        part.photos.push({id: it.id, item: it, ...r});
      }
      const docMetaById = new Map(data.documents.map(d => [d.id, d]));
      const docItems = v >= 4 ? (manifest.documents || []) : data.documents.filter(d => d.copy !== undefined || d.copySha256).filter(d => d.copySha256 && byName.has(legacyDocPath(d)))
        .map(d => ({id: d.id, rev: d.rev ?? 0, kind: 'copia', path: legacyDocPath(d), sha256: d.copySha256, size: d.copySize, type: d.copyType}));
      for (const it of docItems) {
        const m = docMetaById.get(it.id);
        if (!m) { part.docs.push({id: it.id, item: it, status: 'invalido', reason: 'archivo sin ficha'}); continue; }
        if (it.kind === 'copia' && m.copySha256 && it.sha256 !== m.copySha256) { part.docs.push({id: it.id, item: it, status: 'invalido', reason: 'la copia no corresponde a la ficha'}); continue; }
        const r = await checkItem(byName, {...it, strictExt: v >= 4}, {expectedSha: it.sha256, expectedType: it.type});
        part.docs.push({id: it.id, item: it, ...r});
      }
      part.ok = true;
    } catch (e) { part.error = e.message; part.manifest = null; part.data = null; part.photos = []; part.docs = []; }
  }
  return out;
}

/**
 * Comprobación de un respaldo guardado fuera del equipo: el técnico vuelve a elegir los archivos desde donde los guardó
 * y se verifica cada ficha (datos íntegros), su revisión y cada copia o miniatura por SHA-256. Solo esto se registra
 * como evidencia (`backups.verified`). No escribe ningún registro, foto ni documento.
 */
export async function verifyBackupFiles(files) {
  const owner = await store.getSetting('deviceOwner', null), key = ownerKey(owner), parts = await inspectBackup(files, {currentKey: key});
  const byBackup = new Map(), at = new Date().toISOString(), report = {verified: [], rejected: parts.filter(p => !p.ok).map(p => ({file: p.file, reason: p.error})), damaged: []};
  for (const p of parts.filter(p => p.ok)) {
    const m = p.manifest, b = byBackup.get(m.backupId) || {manifest: m, partsGot: new Set(), fichas: new Map(), copies: new Map(), thumbs: new Map(), photos: new Map()};
    byBackup.set(m.backupId, b); b.partsGot.add(m.part);
    for (const d of p.data.documents) b.fichas.set(d.id, d);
    for (const d of p.docs) { if (d.status !== 'ok') { report.damaged.push({file: p.file, id: d.id, reason: d.reason}); continue; } (d.item.kind === 'miniatura' ? b.thumbs : b.copies).set(d.id, d.sha256); }
    for (const ph of p.photos) { if (ph.status === 'ok') b.photos.set(ph.id, ph.sha256); else report.damaged.push({file: p.file, id: ph.id, reason: ph.reason}); }
  }
  const ops = [], photoIds = new Set();
  for (const [id, b] of byBackup) {
    const docs = [...b.fichas.values()].map(d => ({id: d.id, rev: d.rev ?? 0, ...(b.copies.has(d.id) ? {copySha256: b.copies.get(d.id)} : {}), ...(b.thumbs.has(d.id) ? {thumbSha256: b.thumbs.get(d.id)} : {})}));
    const photos = [...b.photos].map(([pid, sha]) => ({id: pid, sha256: sha}));
    photos.forEach(x => photoIds.add(x.id));
    const prev = await store.get('backups', id);
    const missing = Array.from({length: b.manifest.parts}, (_, i) => i + 1).filter(n => !b.partsGot.has(n));
    const verified = {at, ownerKey: b.manifest.owner?.key ?? null, parts: [...b.partsGot].sort((x, y) => x - y), missingParts: missing, docs, photos};
    // Comprobaciones de varias sesiones de lectura del mismo respaldo se acumulan (p. ej. partes elegidas en días distintos).
    if (prev?.verified) { const m = new Map(prev.verified.docs.map(d => [d.id, d])); for (const d of docs) m.set(d.id, {...m.get(d.id), ...d}); verified.docs = [...m.values()];
      const pm = new Map((prev.verified.photos || []).map(x => [x.id, x])); for (const x of photos) pm.set(x.id, x); verified.photos = [...pm.values()];
      verified.parts = [...new Set([...prev.verified.parts, ...verified.parts])].sort((x, y) => x - y); verified.missingParts = Array.from({length: b.manifest.parts}, (_, i) => i + 1).filter(n => !verified.parts.includes(n)); }
    ops.push(['backups', {...(prev || {id, createdAt: b.manifest.createdAt, scope: 'externo', external: true, parts: []}), ownerKey: prev?.ownerKey ?? b.manifest.owner?.key ?? null, confirmedAt: at, verified}]);
    report.verified.push({backupId: id, createdAt: b.manifest.createdAt, documents: docs.length, copies: b.copies.size, thumbs: b.thumbs.size, photos: photos.length, missingParts: verified.missingParts});
  }
  // Fotos cuyo original se comprobó en el respaldo: «Respaldo confirmado».
  const localPhotos = (await store.all('photos')).filter(p => photoIds.has(p.id) && p.blob && byBackupSha(byBackup, p.id) === p.sha256);
  ops.push(...localPhotos.map(p => ['photos', {...p, backupState: 'confirmada', confirmedAt: at}]));
  if (ops.length) await store.putMany(ops);
  return report;
}
const byBackupSha = (byBackup, id) => { for (const b of byBackup.values()) if (b.photos.has(id)) return b.photos.get(id); return null; };

const newer = (a, b) => (a?.rev || 0) > (b?.rev || 0) || ((a?.rev || 0) === (b?.rev || 0) && String(a?.updatedAt || '') > String(b?.updatedAt || ''));
async function makeThumb(blob) {
  try { if (typeof OffscreenCanvas === 'undefined' || !/^image\//.test(blob.type)) return null; const {optimizeImage} = await import('./documents.js'); return (await optimizeImage(blob, {max: 40 * 1024, maxSide: 360}))?.blob || null; } catch { return null; }
}
/**
 * Restaura una o varias partes, de uno o varios respaldos, en cualquier orden. Primero valida TODO (inspectBackup);
 * las partes rechazadas no escriben nada. Cada parte aceptada se escribe en UNA transacción (registros, fotos y
 * documentos), así una interrupción no deja una parte a medias. Devuelve el informe de integridad.
 */
export async function restoreBackup(files, {onProgress = () => {}} = {}) {
  const report = {parts: 0, visits: {added: 0, updated: 0, keptLocal: 0}, findings: {added: 0, updated: 0, keptLocal: 0}, followups: {added: 0, updated: 0, keptLocal: 0},
    photos: {restored: 0, alreadyPresent: 0, corrupt: [], missing: [], unavailable: 0, conflicts: []},
    documents: {added: 0, repaired: 0, updated: 0, keptLocal: 0, conflicts: [], fichaOnly: [], damaged: [], review: 0}, incomplete: [], incompleteItems: [], rejected: [], errors: []};
  const [owner, lock] = await Promise.all([store.getSetting('deviceOwner', null), store.getSetting('localLock', null)]);
  if (lock) throw Error('El acceso local está bloqueado: volvé a iniciar sesión para restaurar un respaldo.');
  const key = ownerKey(owner), inspected = await inspectBackup(files, {currentKey: key});
  for (const p of inspected.filter(p => !p.ok)) { report.rejected.push({file: p.file, reason: p.error}); report.errors.push(`${p.file}: ${p.error}`); }
  const seen = {visits: new Set(), findings: new Set(), followups: new Set()}, partsSeen = new Map(), declaredCopy = new Map();
  for (const part of inspected.filter(p => p.ok)) {
    const manifest = part.manifest; let {visits, findings, followups, photos: photoMeta, documents} = part.data;
    report.parts++; onProgress({file: part.file});
    if (!partsSeen.has(manifest.backupId)) partsSeen.set(manifest.backupId, {total: manifest.parts, got: new Set(), createdAt: manifest.createdAt});
    partsSeen.get(manifest.backupId).got.add(manifest.part);
    // Respaldo VC01 (esquema 1): migración con la misma regla de la base local.
    if ((manifest.schemaVersion || 1) < 2) {
      const migrated = visits.map(store.migrateVisitV1); visits = migrated.map(m => m.visit); findings = [...findings, ...migrated.flatMap(m => m.findings)];
    }
    // Respaldos anteriores a v3: el contexto de cada registro se completa desde su visita (misma regla que la base local).
    if ((manifest.schemaVersion || 1) < 3) {
      const vb = new Map(visits.map(v => [v.id, v]));
      findings = findings.map(f => store.migrateItemV3('findings', f, vb.get(f.visitId)));
      followups = followups.map(f => store.migrateItemV3('followups', f, vb.get(f.visitId)));
      photoMeta = photoMeta.map(p => store.migrateItemV3('photos', p, vb.get(p.visitId)));
    }
    const ops = [];
    for (const [name, list, bucket] of [['visits', visits, report.visits], ['findings', findings, report.findings], ['followups', followups, report.followups]]) {
      const local = new Map((await store.all(name)).map(r => [r.id, r]));
      for (const item of list) {
        if (seen[name].has(item.id)) continue; seen[name].add(item.id);
        const current = local.get(item.id);
        if (!current) { ops.push([name, item]); bucket.added++; }
        else if (newer(item, current)) { ops.push([name, item]); bucket.updated++; }
        else bucket.keptLocal++;
      }
    }
    const localPhotos = new Map((await store.all('photos')).map(p => [p.id, p])), checked = new Map(part.photos.map(x => [x.id, x]));
    for (const m of photoMeta) {
      const current = localPhotos.get(m.id), c = checked.get(m.id);
      if (current?.blob) {
        if (c && c.status === 'ok' && current.sha256 !== c.sha256) report.photos.conflicts.push(m.id);   // mismo id, otro contenido: no se toca
        else if (c) report.photos.alreadyPresent++;
        continue;
      }
      if (!c) { if (!current) { ops.push(['photos', {...m, blob: null, thumb: null, backupState: 'no-disponible'}]); report.photos.unavailable++; } continue; }
      if (c.status === 'faltante') { report.photos.missing.push(m.id); report.incompleteItems.push({kind: 'foto', id: m.id, reason: c.reason, file: part.file}); continue; }
      if (c.status !== 'ok' || c.sha256 !== m.sha256) { report.photos.corrupt.push(m.id); report.incompleteItems.push({kind: 'foto', id: m.id, reason: c.reason || 'SHA-256 distinto', file: part.file}); continue; }
      ops.push(['photos', {...m, blob: c.blob, thumb: null, backupState: 'restaurada', restoredAt: new Date().toISOString()}]);
      report.photos.restored++;
    }
    // Documentos: ficha + (si llegó íntegro) su archivo. Procedencia: solo se conserva el dueño si es esta identidad.
    const localDocs = new Map((await store.all('documents')).map(d => [d.id, d])), files = new Map(part.docs.map(x => [x.id + ':' + x.item.kind, x]));
    const manifestOwner = manifest.owner?.key ?? null, now = new Date().toISOString();
    for (const d0 of documents) {
      const copyItem = files.get(d0.id + ':copia'), thumbItem = files.get(d0.id + ':miniatura');
      for (const x of [copyItem, thumbItem]) if (x && x.status !== 'ok') { report.documents.damaged.push({id: d0.id, reason: x.reason, file: part.file}); report.incompleteItems.push({kind: 'documento', id: d0.id, reason: x.reason, file: part.file}); }
      if (d0.copySha256 && !declaredCopy.has(d0.id)) declaredCopy.set(d0.id, d0.copySha256);
      const copy = copyItem?.status === 'ok' ? copyItem.blob : null, thumbBlob = thumbItem?.status === 'ok' ? thumbItem.blob : null;
      const pending = ops.find(o => o[0] === 'documents' && o[1].id === d0.id)?.[1];
      const current = pending || localDocs.get(d0.id);
      const owned = !!key && (d0.ownerKey === key) && (manifestOwner === key);
      if (!current) {
        const d = {...d0, schema: Math.max(2, d0.schema || 1), ownerKey: owned ? key : null, ownerHint: owned ? key : (manifestOwner || d0.ownerKey || d0.ownerHint || null), review: !owned,
          provenance: owned ? (d0.provenance || 'sesion') : 'respaldo', copy, copyVerifiedAt: copy ? now : null, copyCorrupt: false, thumb: thumbBlob || (copy ? await makeThumb(copy) : null),
          folderVerified: null, restoredAt: now, restoredFrom: manifest.backupId};
        if (!owned) report.documents.review++;
        ops.push(['documents', d]); localDocs.set(d.id, d); report.documents.added++;
        continue;
      }
      // Ya existe: reparar una copia o miniatura que falta (mismo SHA declarado); nunca sobrescribir una distinta.
      let next = current, changed = false;
      if (copy) {
        if (current.copy && current.copySha256 !== copyItem.sha256) report.documents.conflicts.push({id: d0.id, reason: 'copia local distinta de la del respaldo (se conservó la local)'});
        else if (!current.copy && (!current.copySha256 || current.copySha256 === copyItem.sha256)) { next = {...next, copy, copyType: current.copyType || d0.copyType, copySize: copy.size, copySha256: copyItem.sha256, copyVerifiedAt: now, copyCorrupt: false, copyMissing: false, thumb: current.thumb || await makeThumb(copy)}; changed = true; report.documents.repaired++; }
      }
      if (thumbBlob && !current.thumb) { next = {...next, thumb: thumbBlob}; changed = true; }
      if (newer(d0, current) && (current.ownerKey ? d0.ownerKey === current.ownerKey : true) && (!d0.copySha256 || !current.copySha256 || d0.copySha256 === current.copySha256)) {
        const {copy: _c, thumb: _t, ownerKey: _o, ownerHint: _h, review: _r, folderVerified: _f, ...fields} = d0;
        next = {...next, ...fields}; changed = true; report.documents.updated++;
      } else if (!changed) report.documents.keptLocal++;
      if (changed) { ops.push(['documents', next]); localDocs.set(next.id, next); }
    }
    if (ops.length) await store.putMany(ops);   // una transacción por parte: todo o nada
  }
  for (const [id, s] of partsSeen) if (s.got.size < s.total) report.incomplete.push({backupId: id, createdAt: s.createdAt, total: s.total, missing: Array.from({length: s.total}, (_, i) => i + 1).filter(n => !s.got.has(n))});
  // Documentos que siguen solo con su ficha después de restaurar todo lo entregado (la copia está en otra parte o dañada).
  const docsNow = new Map((await store.all('documents')).map(d => [d.id, d]));
  for (const [id] of declaredCopy) { const d = docsNow.get(id); if (d && !d.copy) report.documents.fichaOnly.push(id); }
  report.documents.restoredTotal = report.documents.added;   // compatibilidad con el informe ≤ 1.5 (`report.documents` era un número)
  // Fotos que siguen sin original después de restaurar todo lo entregado.
  report.photos.stillUnavailable = (await store.all('photos')).filter(p => !p.blob).length;
  return report;
}
