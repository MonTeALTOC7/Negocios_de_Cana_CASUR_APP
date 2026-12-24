/* F7 · Consumo real de almacenamiento. PURO: sin DOM, sin base de datos, sin red. Solo cuenta; nada de aquí borra.
   Cada archivo se cuenta por su huella: dos fichas con la misma imagen ocupan una sola vez en la nube.
   Lo que dice el servidor (cuota) y lo que este teléfono sabe de sus fotos son dos mediciones distintas y no se mezclan. */
import {cloudKind, hasOnlyCopy, hasOriginal, localFileSha, originalSize, remoteSha} from './photo-file.js';

const DAY = 864e5, num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
/** Bytes del archivo que la ficha tiene en la nube. null: la ficha no lo dice. */
export const cloudBytes = p => cloudKind(p) === 'original' ? p.cloudSize ?? originalSize(p) : p.cloudSize ?? (localFileSha(p) === remoteSha(p) ? p.blob?.size : null) ?? null;
const add = (g, bytes) => { g.n++; g.bytes += num(bytes); };
const group = () => ({n: 0, bytes: 0});

/** @param photos fichas (con archivo local) · stateOf(p): cloudState · backupOf(p): photoBackupState · docs, copies: otros archivos del equipo */
export function storageReport({photos = [], stateOf, backupOf, docs = [], copies = [], estimate = null}) {
  const phone = {originales: group(), copias: group(), miniaturas: group(), documentos: group(), envio: group(), papelera: group()};
  const originals = {nube: group(), zip: group(), riesgo: group(), pendiente: group(), fuera: group()}, cloud = {original: group(), copia: group(), mini: group()}, bySha = new Map(), files = [];
  for (const p of photos) {
    const st = stateOf(p), zip = backupOf(p), size = p.blob?.size ?? null, trashed = !!p.deletedAt, up = ['original', 'copia', 'mini'].includes(st.state);
    if (p.blob) { add(hasOriginal(p) ? phone.originales : phone.copias, size); if (trashed) add(phone.papelera, size); }
    if (p.thumb) add(phone.miniaturas, p.thumb.size);
    if (st.state === 'pendiente' && !trashed) add(originals.pendiente, cloudBytes(p));
    if (!trashed) {   // cada original en un solo grupo: dónde está su mejor protección
      if (st.state === 'original') add(originals.nube, originalSize(p));
      else if (zip === 'confirmada') add(originals.zip, originalSize(p));
      else if (hasOriginal(p)) add(originals.riesgo, size);
      else add(originals.fuera, originalSize(p));
    }
    if (up) { const sha = remoteSha(p), cur = bySha.get(sha); if (cur) cur.live ||= !trashed; else bySha.set(sha, {kind: st.state, bytes: num(cloudBytes(p)), live: !trashed, photo: p}); }
    files.push({id: p.id, photo: p, bytes: Math.max(num(size), up ? num(cloudBytes(p)) : 0, num(size === null && !up ? originalSize(p) : 0)), local: size, cloud: up ? cloudBytes(p) : null, state: st.state, zip, trashed});
  }
  const trashCloud = group(); for (const f of bySha.values()) { add(cloud[f.kind], f.bytes); if (!f.live) add(trashCloud, f.bytes); }
  for (const d of docs) if (d.copy) add(phone.documentos, d.copy.size);
  for (const c of copies) if (c.blob) add(phone.envio, c.blob.size);
  const known = ['originales', 'copias', 'miniaturas', 'documentos', 'envio'].reduce((n, k) => n + phone[k].bytes, 0), usage = estimate?.usage ?? null;
  return {phone: {...phone, known, usage, quota: estimate?.quota ?? null, ratio: estimate?.ratio ?? null, other: usage === null ? null : Math.max(0, usage - known)}, originals,
    cloud: {...cloud, papelera: trashCloud, n: bySha.size, bytes: [...bySha.values()].reduce((n, f) => n + f.bytes, 0)}, files: files.sort((a, b) => b.bytes - a.bytes || String(a.id).localeCompare(String(b.id)))};
}

/** Cuánto falta para el límite del servidor, según lo subido en los últimos 30 días. Con menos de 5 fotos o de 5 días no se estima. */
export function forecast(photos, bytes, {now = Date.now(), stateOf}) {
  const left = Math.max(0, num(bytes?.block) - num(bytes?.used)), up = photos.filter(p => ['original', 'copia', 'mini'].includes(stateOf(p).state)).map(p => ({at: Date.parse(p.addedAt || p.createdAt || p.takenAt), b: cloudBytes(p)})).filter(x => x.b > 0 && x.at <= now);
  const avg = up.length ? up.reduce((n, x) => n + x.b, 0) / up.length : null, out = {left, avg, photos: avg ? Math.floor(left / avg) : null, perDay: null, date: null};
  const recent = up.filter(x => now - x.at <= 30 * DAY); if (recent.length < 5) return out;
  const span = (now - Math.min(...recent.map(x => x.at))) / DAY; if (span < 5) return out;
  out.perDay = recent.reduce((n, x) => n + x.b, 0) / span; const days = left / out.perDay; if (days < 3650) out.date = new Date(now + days * DAY).toISOString();
  return out;
}

/** Alertas, de la más grave a la menos. tone: 'err' | 'warn' | 'info'. */
export function storageAlerts(r, quota, {persisted = null} = {}) {
  const out = [], b = quota?.bytes, ops = quota?.ops, push = (id, tone, data = {}) => out.push({id, tone, ...data});
  if (b?.level === 'bloqueo') push('nube-llena', 'err'); else if (b?.level === 'alerta') push('nube-alerta', 'warn'); else if (b?.level === 'aviso') push('nube-aviso', 'info');
  if (['A', 'B'].some(c => ops?.[c]?.level === 'bloqueo')) push('operaciones-tope', 'warn'); else if (['A', 'B'].some(c => ops?.[c]?.level === 'aviso')) push('operaciones-aviso', 'info');
  if (r.phone.ratio > .9) push('telefono-lleno', 'err'); else if (r.phone.ratio > .8) push('telefono-alerta', 'warn');
  if (r.originals.riesgo.n) push('riesgo', 'warn', r.originals.riesgo);
  if (persisted === false) push('sin-persistencia', 'info');
  return out.sort((x, y) => ['err', 'warn', 'info'].indexOf(x.tone) - ['err', 'warn', 'info'].indexOf(y.tone));
}

const MAX_COPY = 2000000;
/** Espacio que liberaría cada alternativa. Solo cuenta originales con otra copia íntegra; ninguna se ejecuta desde la aplicación. */
export function freeingOptions(r) {
  const phone = group(), slim = group(), trashReady = group(); let slimTo = 0; const seen = new Set();
  for (const f of r.files) {
    const p = f.photo;
    if (f.local !== null && !hasOnlyCopy(p) && f.state === 'original') add(phone, f.local);   // idéntico en la nube: se puede volver a descargar
    if (f.state !== 'original' || seen.has(remoteSha(p))) continue; seen.add(remoteSha(p));
    const zipped = r.files.filter(x => remoteSha(x.photo) === remoteSha(p)), safe = zipped.some(x => x.zip === 'confirmada'), live = zipped.some(x => !x.trashed);
    if (!live) { if (safe) add(trashReady, f.cloud); } else if (f.cloud > MAX_COPY) { add(slim, f.cloud); slim.ready = (slim.ready || 0) + (safe ? 1 : 0); slimTo += MAX_COPY; }
  }
  return {telefono: phone, papelera: {...r.cloud.papelera, ready: trashReady.n}, copias: {n: slim.n, bytes: Math.max(0, slim.bytes - slimTo), ready: slim.ready || 0}};
}
/** Consumo por finca, de mayor a menor. */
export function byFarm(files) {
  const m = new Map(); for (const f of files) { const p = f.photo, k = p.producerCode || p.producer?.code || '', g = m.get(k) || {code: k, name: p.producer?.name || p.producerName || 'Sin finca', n: 0, bytes: 0}; add(g, f.bytes); m.set(k, g); }
  return [...m.values()].sort((a, b) => b.bytes - a.bytes);
}
