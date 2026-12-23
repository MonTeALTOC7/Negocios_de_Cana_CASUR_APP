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
   - Instantánea (1.6.1 F0-R1, el esquema sigue siendo 4 para que 1.6.0 pueda leerlo): cada parte lleva el manifiesto
     común del conjunto —dueño, entorno, servidor, total de partes, SHA de los datos, inventario de TODOS los archivos
     y de cada ficha (SHA-256 de su forma canónica)— y su identidad `snapshotId` (SHA-256 de ese contenido). Se
     rechaza una parte cuyo manifiesto no coincide con su instantánea o con la porción que el inventario le asigna.
   - Compatible con los respaldos anteriores (esquemas 1–3 y v4 sin instantánea): se restauran con la misma regla de
     la base local; sus documentos sin dueño verificable quedan en cuarentena. No sirven para autorizar una retirada.
   - Un ZIP generado no es un respaldo comprobado. «Comprobar» relee los archivos y deja evidencia histórica por
     instantánea (nunca mezcla instantáneas ni toca fotos, cola o sincronización). La retirada exige volver a elegir y
     comprobar los ZIP dentro de su propio flujo (evidenceFromFiles). */
import {createStoredZip, readStoredZip} from './zip.js';
import * as store from './store.js';
import {sha256, photoExtension} from './photos.js';
import {hasOnlyCopy, localFileSha, originalSha} from './photo-file.js';
import {ownerKey, docVisibility, docContentVisible, coverageIndex, docBackupState, declaredFingerprint, photoBackupState, docMetaSha256, canonicalDoc, canonicalJson, sha256Text, isDeleted,
  sanitizeFolderPath, LOCAL_PHOTO_FIELDS, extOf, sniffMime, sameFamily, safeZipPath} from './protection.js';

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
const meta = photo => { const {blob, thumb, ...rest} = photo; for (const k of LOCAL_PHOTO_FIELDS) delete rest[k]; return rest; };
/** Ficha de un documento para el ZIP: sin binarios ni rutas que no sean relativas a la carpeta de documentos. */
export const docMeta = d => { const {copy, thumb, ...rest} = d; if (rest.folderPath) rest.folderPath = sanitizeFolderPath(rest.folderPath); return rest; };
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

export async function buildBackup({scope = 'pending', photoIds = null, limit = partLimitBytes(), onProgress = () => {}} = {}) {
  const [visits, findings, followups, photos, allDocs, backups, owner, lock] = await Promise.all([store.all('visits'), store.all('findings'), store.all('followups'), store.all('photos'),
    store.all('documents').catch(() => []), store.all('backups'), store.getSetting('deviceOwner', null), store.getSetting('localLock', null)]);
  if (lock) throw Error('El acceso local está bloqueado: volvé a iniciar sesión para exportar un respaldo.');
  // Solo documentos cuyo contenido puede ver esta identidad: nunca de otra identidad ni en cuarentena.
  const key = ownerKey(owner), documents = allDocs.filter(d => docContentVisible(d, key));
  const byVisit = new Map(visits.map(v => [v.id, v])), cov = coverageIndex(backups, key);
  const items = [];
  for (const p of photos.filter(p => p.blob && (photoIds ? photoIds.includes(p.id) : scope === 'all' || photoBackupState(p, cov) !== 'confirmada')).sort((a, b) => String(a.addedAt).localeCompare(String(b.addedAt))))
    items.push({kind: 'foto', id: p.id, path: photoPath(p, byVisit.get(p.visitId)), blob: p.blob, size: p.blob.size, type: p.blob.type || p.type || 'image/jpeg', sha256: localFileSha(p), date: new Date(p.takenAt || p.addedAt)});
  const fichas = [];
  for (const d of documents.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) {
    const metaSha256 = await docMetaSha256(d);
    fichas.push({id: d.id, rev: d.rev ?? null, metaSha256, deleted: isDeleted(d), recordStore: d.recordStore ?? null, recordId: d.recordId ?? null, mode: d.mode ?? null});
    if (photoIds) continue;   // exportación de fotos elegidas: los documentos van solo como ficha
    if (scope !== 'all' && docBackupState(d, cov, await declaredFingerprint(d)) === 'comprobado') continue;
    if (d.copy && !d.copyCorrupt) items.push({kind: 'copia', id: d.id, rev: d.rev ?? 0, path: docPath(d), blob: d.copy, size: d.copy.size, type: d.copyType || d.copy.type, sha256: d.copySha256, date: new Date(d.createdAt), metaSha256});
    else if (!d.copy && d.thumb) items.push({kind: 'miniatura', id: d.id, rev: d.rev ?? 0, path: docPath(d, 'miniatura'), blob: d.thumb, size: d.thumb.size, type: d.thumb.type || 'image/jpeg', sha256: await sha256(d.thumb), date: new Date(d.createdAt), metaSha256});
  }
  const data = {visits, findings, followups, photos: photos.map(meta), documents: documents.map(docMeta)}, dataBlobs = {}, dataInfo = {};
  for (const [k, name] of DATA_FILES) { const b = json(data[k]); dataBlobs[name] = b; dataInfo[name] = {sha256: await sha256(b), size: b.size}; }
  // La base repetida incluye datos, manifiesto e inventario completo de la instantánea (va en cada parte).
  const inventoryBytes = items.length * 280 + fichas.length * 320;
  const base = Object.entries(dataBlobs).reduce((n, [name, b]) => n + b.size + zipOverhead(name), 0) + 4096 + inventoryBytes + zipOverhead('manifest.json');
  const groups = partition(items, {limit, base});
  const id = store.newId('respaldo'), createdAt = new Date().toISOString(), stamp = fileDate(new Date(createdAt)), parts = [];
  const ownerInfo = owner ? {key, id: owner.id, name: owner.name || '', environment: owner.environment || null, endpoint: owner.endpoint || null} : null;
  // Instantánea: identidad verificable del CONJUNTO (manifiesto común, dueño, entorno, inventario, huellas, total de partes).
  const inventory = {photos: [], documents: [], fichas};
  groups.forEach((g, i) => g.items.forEach(x => (x.kind === 'foto' ? inventory.photos.push({id: x.id, path: x.path, sha256: x.sha256, size: x.size, type: x.type, part: i + 1})
    : inventory.documents.push({id: x.id, rev: x.rev, kind: x.kind, path: x.path, sha256: x.sha256, size: x.size, type: x.type, part: i + 1}))));
  const core = {schema: BACKUP_SCHEMA, backupId: id, createdAt, owner: ownerInfo, parts: groups.length, data: dataInfo, inventory};
  const snapshot = {...core, id: await sha256Text(canonicalJson(core))};
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i].items, ph = group.filter(x => x.kind === 'foto'), dc = group.filter(x => x.kind !== 'foto');
    const manifest = {schema: BACKUP_SCHEMA, schemaVersion: BACKUP_SCHEMA_VERSION, backupId: id, createdAt, part: i + 1, parts: groups.length,
      app: 'Visitas de Campo Productores de Caña', owner: ownerInfo, data: dataInfo, snapshot,
      counts: {visits: visits.length, findings: findings.length, followups: followups.length, photos: photos.length, documents: documents.length, photosInPart: ph.length, documentFilesInPart: dc.length},
      photos: ph.map(x => ({id: x.id, path: x.path, sha256: x.sha256, size: x.size, type: x.type})),
      documents: dc.map(x => ({id: x.id, rev: x.rev, kind: x.kind, path: x.path, sha256: x.sha256, size: x.size, type: x.type}))};
    onProgress({part: i + 1, parts: groups.length});
    const blob = await createStoredZip([{name: 'manifest.json', blob: json(manifest)}, ...Object.entries(dataBlobs).map(([name, b]) => ({name, blob: b})),
      ...group.map(x => ({name: x.path, blob: x.blob, date: x.date}))]);
    const docsInPart = dc.map(x => {
      const f = fichas.find(y => y.id === x.id);
      return {...f, snapshotId: snapshot.id, ...(x.kind === 'copia' ? {copySha256: x.sha256, copySize: x.size, copyType: x.type} : {thumbSha256: x.sha256})};
    });
    parts.push({name: `Respaldo_Visitas_${stamp}${groups.length > 1 ? `_parte_${i + 1}_de_${groups.length}` : ''}.zip`, blob, photoIds: ph.map(x => x.id), photos: ph.map(x => ({id: x.id, sha256: x.sha256})),
      docs: docsInPart, bytes: blob.size, limit, oversize: groups[i].oversize});
  }
  // Fichas de documentos sin archivo (solo metadatos): las cubre cualquier parte (todas llevan los datos).
  const withFile = new Set(items.filter(x => x.kind !== 'foto').map(x => x.id)), byId = new Map(documents.map(d => [d.id, d]));
  if (parts.length) parts[0].docs.push(...fichas.filter(f => !withFile.has(f.id) && !byId.get(f.id)?.copy && !byId.get(f.id)?.thumb).map(f => ({...f, snapshotId: snapshot.id})));
  return {id, createdAt, scope, ownerKey: key, snapshotId: snapshot.id, parts};
}
/** Registra el respaldo GENERADO (no prueba que se haya guardado: para eso, verifyBackupFiles). Solo escribe el
 *  registro del respaldo: no toca fotos, revisiones, cola ni sincronización (el estado de respaldo de cada foto se
 *  DERIVA de estos registros). */
export async function markExported(backup) {
  await store.putMany([['backups', {id: backup.id, createdAt: backup.createdAt, scope: backup.scope, ownerKey: backup.ownerKey ?? null, snapshotId: backup.snapshotId ?? null, confirmedAt: null, verified: null,
    parts: backup.parts.map(p => ({name: p.name, bytes: p.bytes, photoIds: p.photoIds, photos: p.photos || [], docs: p.docs || [], oversize: !!p.oversize}))}]]);
}
/** Compatibilidad (≤ 1.5.x): confirmación manual. NO es evidencia ni toca fotos; usar verifyBackupFiles. */
export async function confirmBackup(backupId) {
  const backup = await store.get('backups', backupId); if (!backup) throw Error('Respaldo no encontrado');
  await store.putMany([['backups', {...backup, confirmedAt: new Date().toISOString()}]]);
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
      // Instantánea (1.6.1): el conjunto tiene identidad verificable y esta parte debe ser exactamente la porción que el
      // inventario común le asigna. Sin instantánea (esquemas ≤ 3 y 1.6.0): se restaura, pero NO sirve como evidencia.
      part.snapshotId = null; part.legacy = true;
      if (v >= 4 && manifest.snapshot) {
        const {id: snapId, ...core} = manifest.snapshot;
        if (!snapId || await sha256Text(canonicalJson(core)) !== snapId) throw Error('instantánea alterada (identidad distinta de su contenido)');
        if (core.backupId !== manifest.backupId || core.parts !== manifest.parts || canonicalJson(core.owner) !== canonicalJson(manifest.owner ?? null) || canonicalJson(core.data) !== canonicalJson(manifest.data))
          throw Error('el manifiesto de la parte no coincide con su instantánea');
        const inv = core.inventory || {}, mine = list => (list || []).filter(x => x.part === manifest.part).map(({part: _p, ...x}) => canonicalJson(x)).sort().join('\n');
        if (mine(inv.photos) !== (manifest.photos || []).map(x => canonicalJson(x)).sort().join('\n') || mine(inv.documents) !== (manifest.documents || []).map(x => canonicalJson(x)).sort().join('\n'))
          throw Error('los archivos de la parte no coinciden con el inventario de la instantánea');
        const fichas = new Map((inv.fichas || []).map(f => [f.id, f]));
        if (fichas.size !== data.documents.length) throw Error('las fichas de documentos no coinciden con el inventario');
        for (const d of data.documents) { const f = fichas.get(d.id); if (!f || await sha256Text(canonicalDoc(d)) !== f.metaSha256 || (d.rev ?? null) !== f.rev) throw Error('ficha de documento alterada respecto de la instantánea'); }
        part.snapshotId = snapId; part.legacy = false;
      }
      const photoMeta = new Map(data.photos.map(p => [p.id, p]));
      for (const it of manifest.photos || []) {
        const m = photoMeta.get(it.id);
        // El ZIP lleva los bytes de aquel teléfono: el original o, si no lo tenía, la copia. La ficha declara las dos huellas.
        const own = !m || [m.sha256, m.originalSha256].includes(it.sha256), isCopy = !!m?.originalSha256 && it.sha256 !== m.originalSha256;
        const r = await checkItem(byName, it, {expectedSha: own ? it.sha256 : m.sha256, expectedType: isCopy ? it.type : m?.type || it.type});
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
 * Evidencia de respaldo a partir de partes ya validadas (inspectBackup). Agrupa por INSTANTÁNEA (no por backupId):
 * nunca combina evidencia de instantáneas distintas. Solo producen evidencia las instantáneas con dueño verificable
 * igual a `key`; los respaldos antiguos (sin instantánea) o sin dueño se informan como restaurables, no como evidencia.
 * Una parte repetida no cuenta dos veces. Devuelve {evidence, photos, groups, report}.
 */
export function evidenceFromParts(parts, key) {
  const report = {snapshots: [], legacy: [], unowned: [], rejected: parts.filter(p => !p.ok).map(p => ({file: p.file, reason: p.error})), damaged: [], duplicates: []};
  const groups = new Map();
  for (const p of parts.filter(p => p.ok)) {
    if (p.legacy) { report.legacy.push({file: p.file, backupId: p.manifest.backupId, reason: 'formato anterior: se puede restaurar, pero no sirve para autorizar una retirada'}); continue; }
    const snap = p.manifest.snapshot;
    if (!key || snap.owner?.key !== key) { report.unowned.push({file: p.file, backupId: p.manifest.backupId, reason: snap.owner?.key ? 'respaldo de otra identidad' : 'respaldo sin dueño verificable: sirve para restaurar, no para retirar'}); continue; }
    const g = groups.get(snap.id) || {snapshot: snap, parts: new Map(), copies: new Map(), thumbs: new Map(), photos: new Map()};
    groups.set(snap.id, g);
    if (g.parts.has(p.manifest.part)) { report.duplicates.push({file: p.file, part: p.manifest.part}); continue; }
    g.parts.set(p.manifest.part, p.file);
    for (const d of p.docs) { if (d.status !== 'ok') { report.damaged.push({file: p.file, id: d.id, reason: d.reason}); continue; } (d.item.kind === 'miniatura' ? g.thumbs : g.copies).set(d.id, {sha256: d.sha256, size: d.item.size, type: d.item.type}); }
    for (const ph of p.photos) { if (ph.status === 'ok') g.photos.set(ph.id, ph.sha256); else report.damaged.push({file: p.file, id: ph.id, reason: ph.reason}); }
  }
  const evidence = [], photos = [];
  for (const [snapshotId, g] of groups) {
    const s = g.snapshot, base = {snapshotId, backupId: s.backupId, ownerKey: s.owner.key, environment: s.owner.environment ?? null, endpoint: s.owner.endpoint ?? null};
    for (const f of s.inventory.fichas || []) {
      const c = g.copies.get(f.id), t = g.thumbs.get(f.id);
      evidence.push({...base, id: f.id, rev: f.rev, metaSha256: f.metaSha256, deleted: f.deleted, recordStore: f.recordStore ?? null, recordId: f.recordId ?? null, mode: f.mode ?? null,
        copySha256: c?.sha256 ?? null, copySize: c?.size ?? null, copyType: c?.type ?? null, thumbSha256: t?.sha256 ?? null});
    }
    for (const [id, sha] of g.photos) photos.push({...base, id, sha256: sha});
    const read = [...g.parts.keys()].sort((a, b) => a - b);
    report.snapshots.push({snapshotId, backupId: s.backupId, createdAt: s.createdAt, totalParts: s.parts, partsRead: read, missingParts: Array.from({length: s.parts}, (_, i) => i + 1).filter(n => !g.parts.has(n)),
      documents: (s.inventory.fichas || []).length, copies: g.copies.size, thumbs: g.thumbs.size, photos: g.photos.size});
  }
  return {evidence, photos, groups, report};
}
/** Lee y comprueba ZIP elegidos (sin escribir nada) y devuelve su evidencia. La usa la retirada, dentro de su flujo. */
export async function evidenceFromFiles(files, key) { return evidenceFromParts(await inspectBackup(files, {currentKey: key}), key); }

/**
 * Comprobación de un respaldo guardado fuera del equipo: el técnico vuelve a elegir los archivos desde donde los guardó
 * y se verifica la instantánea, cada ficha (contenido canónico exacto) y cada copia o miniatura por SHA-256. Se conserva
 * como evidencia HISTÓRICA (`backups.verified`, referencia informativa de 30 días). Solo escribe registros de respaldo:
 * no cambia fotos, revisiones, autoría, cola ni sincronización, y no avisa a otros equipos. Nunca inicia una retirada.
 */
export async function verifyBackupFiles(files) {
  const owner = await store.getSetting('deviceOwner', null), key = ownerKey(owner), parts = await inspectBackup(files, {currentKey: key});
  const {evidence, photos, groups, report: ev} = evidenceFromParts(parts, key), at = new Date().toISOString();
  const report = {verified: [], rejected: [...ev.rejected, ...ev.unowned.map(x => ({file: x.file, reason: x.reason}))], legacy: ev.legacy, damaged: ev.damaged, duplicates: ev.duplicates};
  const ops = [];
  for (const [snapshotId, g] of groups) {
    const s = g.snapshot, local = await store.get('backups', s.backupId);
    // Mismo identificador con otro contenido: nunca se combina (se informa).
    if (local?.snapshotId && local.snapshotId !== snapshotId) { report.rejected.push({file: [...g.parts.values()].join(', '), reason: 'mismo respaldo con contenido distinto del generado en este equipo: no se combina'}); continue; }
    const id = local?.snapshotId === snapshotId ? local.id : `${s.backupId}@${snapshotId.slice(0, 12)}`, prev = local?.snapshotId === snapshotId ? local : await store.get('backups', id);
    const sum = ev.snapshots.find(x => x.snapshotId === snapshotId), docs = evidence.filter(e => e.snapshotId === snapshotId), ph = photos.filter(x => x.snapshotId === snapshotId).map(({id: pid, sha256: sha}) => ({id: pid, sha256: sha}));
    // Varias lecturas de la MISMA instantánea se acumulan (su inventario es único); nunca con otra.
    const pv = prev?.verified?.snapshotId === snapshotId ? prev.verified : null, byId = new Map((pv?.docs || []).map(d => [d.id, d]));
    for (const d of docs) { const o = byId.get(d.id); byId.set(d.id, o ? {...d, copySha256: d.copySha256 ?? o.copySha256, copySize: d.copySha256 ? d.copySize : o.copySize, copyType: d.copySha256 ? d.copyType : o.copyType, thumbSha256: d.thumbSha256 ?? o.thumbSha256} : d); }
    const phMap = new Map((pv?.photos || []).map(x => [x.id, x])); for (const x of ph) phMap.set(x.id, x);
    const partsRead = [...new Set([...(pv?.parts || []), ...sum.partsRead])].sort((a, b) => a - b);
    const verified = {at, snapshotId, ownerKey: s.owner.key, totalParts: s.parts, parts: partsRead, missingParts: Array.from({length: s.parts}, (_, i) => i + 1).filter(n => !partsRead.includes(n)), docs: [...byId.values()], photos: [...phMap.values()]};
    ops.push(['backups', {...(prev || {id, createdAt: s.createdAt, scope: 'externo', external: true, parts: [], backupId: s.backupId}), snapshotId, ownerKey: s.owner.key, confirmedAt: at, verified}]);
    report.verified.push({backupId: s.backupId, snapshotId, createdAt: s.createdAt, documents: sum.documents, copies: sum.copies, thumbs: sum.thumbs, photos: sum.photos, missingParts: verified.missingParts});
  }
  if (ops.length) await store.putMany(ops);   // solo registros de respaldo
  return report;
}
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
    for (const m of photoMeta.map(meta)) {   // los campos de respaldo del ZIP no se importan: el estado se deriva aquí
      const current = localPhotos.get(m.id), c = checked.get(m.id);
      if (current?.blob) {
        // Este teléfono solo tenía una copia de la nube y el respaldo trae el ORIGINAL: se recupera (la ficha no cambia).
        if (c?.status === 'ok' && hasOnlyCopy(current) && c.sha256 === originalSha(current)) { const {blobSha, ...rest} = current; ops.push(['photos', {...rest, blob: c.blob, restoredAt: new Date().toISOString()}]); report.photos.restored++; continue; }
        if (c && c.status === 'ok' && localFileSha(current) !== c.sha256) report.photos.conflicts.push(m.id);   // mismo id, otro contenido: no se toca
        else if (c) report.photos.alreadyPresent++;
        continue;
      }
      if (!c) { if (!current) { ops.push(['photos', {...m, blob: null, thumb: null}]); report.photos.unavailable++; } continue; }
      if (c.status === 'faltante') { report.photos.missing.push(m.id); report.incompleteItems.push({kind: 'foto', id: m.id, reason: c.reason, file: part.file}); continue; }
      if (c.status !== 'ok' || ![m.sha256, m.originalSha256].includes(c.sha256)) { report.photos.corrupt.push(m.id); report.incompleteItems.push({kind: 'foto', id: m.id, reason: c.reason || 'SHA-256 distinto', file: part.file}); continue; }
      // Un respaldo puede contener el original o la copia remota (formatos futuros): los bytes conservan su propia huella.
      const base = current && !newer(m, current) ? current : m;   // si la ficha de este teléfono es más nueva (ya sincronizó), se conserva
      if (![base.sha256, base.originalSha256].includes(c.sha256)) { report.photos.conflicts.push(m.id); continue; }
      ops.push(['photos', {...base, blob: c.blob, thumb: current?.thumb || null, ...(c.sha256 !== originalSha(base) ? {blobSha: c.sha256} : {}), restoredAt: new Date().toISOString()}]);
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
