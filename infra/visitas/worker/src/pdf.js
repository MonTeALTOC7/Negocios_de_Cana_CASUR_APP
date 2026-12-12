/* Validación ESTRUCTURAL y acotada de PDF para el Worker (Visitas 1.5.2). Sin dependencias; apta para Workers Free.
   Qué verifica (ISO 32000-1 §7.5):
   1. Cabecera %PDF-1.0…1.7 o %PDF-2.0 en el byte 0.
   2. Final limpio: el último %%EOF está al final (solo espacios después) y va precedido de «startxref N»; N cae dentro
      del archivo. Un archivo truncado no tiene ese final.
   3. Cada sección de referencias cruzadas de la cadena (startxref → /Prev → …, y /XRefStm de los archivos híbridos):
      - tabla clásica «xref» con subsecciones y entradas de 20 bytes, seguida de «trailer <<…>>»; o
      - flujo de referencias «N G obj << /Type /XRef … >> stream», con /Length directo, FlateDecode (DecompressionStream
        nativo) y predictor PNG; se decodifican sus entradas (/W, /Index).
      Todas las posiciones de objetos en uso deben caer dentro del archivo.
   4. /Root apunta a un objeto existente; si es directo, es un diccionario /Type /Catalog.
   5. Muestreo acotado: el catálogo, el objeto más lejano y hasta PDF_LIMITS.sample objetos repartidos deben empezar
      exactamente con «N G obj» en la posición declarada.
   Límites: secciones, entradas, tamaño de diccionario y de flujo descomprimido acotados (PDF_LIMITS). El costo depende
   del tamaño de las tablas de referencias, no del tamaño del archivo.
   Qué NO hace: no interpreta el contenido de las páginas, fuentes ni imágenes, no descifra, no ejecuta ni detecta código
   (JavaScript, acciones, adjuntos). Un PDF aceptado es estructuralmente coherente, NO está certificado como inocuo.
   Limitación conocida: los PDF con posiciones de referencias erróneas que los visores «reparan» se rechazan (volver a
   guardarlos o imprimirlos a PDF lo corrige). */

export const PDF_LIMITS = Object.freeze({minBytes: 64, tail: 2048, sections: 32, entries: 200000, dict: 65536, inflate: 4 * 1024 * 1024, sample: 12});

class PdfError extends Error {}
const fail = reason => { throw new PdfError(reason); };
const latin1 = (b, s, e) => { let out = ''; s = Math.max(0, s); e = Math.min(e, b.length); for (let i = s; i < e; i += 8192) out += String.fromCharCode.apply(null, b.subarray(i, Math.min(e, i + 8192))); return out; };
const isWs = c => c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09 || c === 0x0c || c === 0x00;
const DELIM = '()<>[]{}/%';

/* ---------- Analizador mínimo de objetos PDF (diccionarios, arreglos, nombres, números, referencias, cadenas) ---------- */
function parseValue(s, i, depth = 0) {
  if (depth > 32) fail('anidamiento excesivo');
  i = skip(s, i);
  if (i >= s.length) fail('objeto incompleto');
  const c = s[i];
  if (c === '<' && s[i + 1] === '<') {
    const d = {}; i += 2;
    for (;;) {
      i = skip(s, i); if (i >= s.length) fail('diccionario incompleto');
      if (s[i] === '>' && s[i + 1] === '>') return [d, i + 2];
      if (s[i] !== '/') fail('clave de diccionario inválida');
      const [k, j] = parseName(s, i); const [v, n] = parseValue(s, j, depth + 1); d[k] = v; i = n;
    }
  }
  if (c === '[') {
    const a = []; i++;
    for (;;) { i = skip(s, i); if (i >= s.length) fail('arreglo incompleto'); if (s[i] === ']') return [a, i + 1]; const [v, n] = parseValue(s, i, depth + 1); a.push(v); i = n; }
  }
  if (c === '/') { const [n, j] = parseName(s, i); return [{name: n}, j]; }
  if (c === '(') {
    let lvl = 1; i++;
    while (i < s.length && lvl) { const ch = s[i]; if (ch === '\\') i++; else if (ch === '(') lvl++; else if (ch === ')') lvl--; i++; }
    if (lvl) fail('cadena incompleta'); return [{str: true}, i];
  }
  if (c === '<') { const e = s.indexOf('>', i); if (e < 0 || !/^[0-9A-Fa-f\s]*$/.test(s.slice(i + 1, e))) fail('cadena hexadecimal inválida'); return [{str: true}, e + 1]; }
  const m = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(s.slice(i, i + 32));
  if (m) {
    const ref = /^(\d+)\s+(\d+)\s+R(?![^\s()<>[\]{}/%])/.exec(s.slice(i, i + 40));
    if (ref) return [{ref: [Number(ref[1]), Number(ref[2])]}, i + ref[0].length];
    return [Number(m[0]), i + m[0].length];
  }
  const kw = /^(true|false|null)/.exec(s.slice(i, i + 5)); if (kw) return [kw[1] === 'null' ? null : kw[1] === 'true', i + kw[1].length];
  fail('token inesperado');
}
function parseName(s, i) { let j = i + 1; while (j < s.length && !isWs(s.charCodeAt(j)) && !DELIM.includes(s[j])) j++; return [s.slice(i + 1, j), j]; }
function skip(s, i) {
  for (;;) {
    while (i < s.length && isWs(s.charCodeAt(i))) i++;
    if (s[i] !== '%') return i;
    while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++;
  }
}
const int = v => (Number.isInteger(v) && v >= 0 ? v : null);
const nameOf = v => (v && typeof v === 'object' && 'name' in v ? v.name : null);

/* ---------- Descompresión y predictor PNG (flujos de referencias) ---------- */
async function inflate(data, max) {
  if (typeof DecompressionStream !== 'function') fail('descompresión no disponible');
  const ds = new DecompressionStream('deflate'), w = ds.writable.getWriter();
  w.write(data).catch(() => {}); w.close().catch(() => {});
  const r = ds.readable.getReader(), chunks = []; let total = 0;
  try {
    for (;;) { const {done, value} = await r.read(); if (done) break; total += value.byteLength; if (total > max) { await r.cancel().catch(() => {}); fail('flujo de referencias demasiado grande'); } chunks.push(value); }
  } catch (e) { if (e instanceof PdfError) throw e; fail('flujo de referencias comprimido inválido'); }
  const out = new Uint8Array(total); let o = 0; for (const c of chunks) { out.set(c, o); o += c.byteLength; } return out;
}
function unpredict(data, parms) {
  const pred = int(parms?.Predictor) ?? 1;
  if (pred === 1) return data;
  if (pred < 10 || pred > 15) fail('predictor no admitido');
  const cols = (int(parms.Columns) ?? 1) * (int(parms.Colors) ?? 1) * ((int(parms.BitsPerComponent) ?? 8) / 8);
  if (!Number.isInteger(cols) || cols < 1) fail('predictor inválido');
  const rowLen = cols + 1; if (data.length % rowLen) fail('flujo de referencias con filas incompletas');
  const rows = data.length / rowLen, out = new Uint8Array(rows * cols); let prev = new Uint8Array(cols);
  for (let r = 0; r < rows; r++) {
    const f = data[r * rowLen], row = out.subarray(r * cols, (r + 1) * cols), src = data.subarray(r * rowLen + 1, (r + 1) * rowLen);
    for (let x = 0; x < cols; x++) {
      const a = x ? row[x - 1] : 0, up = prev[x], c = x ? prev[x - 1] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      else if (f !== 0) fail('filtro PNG inválido');
      row[x] = v & 0xff;
    }
    prev = row;
  }
  return out;
}

/* ---------- Secciones de referencias cruzadas ---------- */
function startOf(b, off) { let i = off; while (i < b.length && isWs(b[i])) i++; return i; }
function tableSection(b, off, add, budget) {
  let pos = startOf(b, off) + 4;
  for (;;) {
    const w = latin1(b, pos, pos + 64), t = skip(w, 0);
    if (w.startsWith('trailer', t)) { pos += t + 7; break; }
    const h = /^(\d+)[ \t]+(\d+)[ \t]*(\r\n|\r|\n)?/.exec(w.slice(t)); if (!h) fail('subsección de referencias inválida');
    const first = Number(h[1]), count = Number(h[2]); pos += t + h[0].length;
    if (budget.entries + count > PDF_LIMITS.entries) fail('demasiadas referencias');
    budget.entries += count;
    const e = latin1(b, pos, pos + count * 21 + 2), re = /(\d{10}) (\d{5}) ([nf])[ \r\n]{1,2}/y; re.lastIndex = 0;
    for (let k = 0; k < count; k++) {
      const m = re.exec(e); if (!m) fail('entrada de referencia inválida');
      if (m[3] === 'n') { const o = Number(m[1]); if (o <= 0 || o >= b.length) fail('referencia fuera del archivo (truncado o corrupto)'); add(first + k, {type: 1, off: o, gen: Number(m[2])}); }
    }
    pos += re.lastIndex;
  }
  const [dict] = parseValue(latin1(b, pos, pos + PDF_LIMITS.dict), 0);
  if (!dict || typeof dict !== 'object' || Array.isArray(dict)) fail('trailer inválido');
  return dict;
}
async function streamSection(b, off, add, budget) {
  const p = startOf(b, off), w = latin1(b, p, p + PDF_LIMITS.dict), h = /^(\d+)\s+(\d+)\s+obj/.exec(w);
  if (!h) fail('la posición de startxref no apunta a referencias cruzadas');
  const [dict, after] = parseValue(w, h[0].length);
  if (nameOf(dict?.Type) !== 'XRef') fail('flujo de referencias sin /Type /XRef');
  const size = int(dict.Size), W = dict.W, len = int(dict.Length);
  if (size == null || !Array.isArray(W) || W.length !== 3 || !W.every(x => int(x) != null && x <= 8)) fail('flujo de referencias con /Size o /W inválidos');
  if (len == null) fail('flujo de referencias sin /Length directo');
  const s = /^\s*stream(\r\n|\n)/.exec(w.slice(after)); if (!s) fail('flujo de referencias sin «stream»');
  const dataStart = p + after + s[0].length, dataEnd = dataStart + len;
  if (dataEnd > b.length) fail('flujo de referencias truncado');
  if (!/^\s*endstream/.test(latin1(b, dataEnd, dataEnd + 32))) fail('flujo de referencias sin «endstream»');
  const filters = [].concat(dict.Filter ?? []).map(nameOf), parms = [].concat(dict.DecodeParms ?? [])[0] || null;
  if (filters.some(f => f !== 'FlateDecode') || filters.length > 1) fail('filtro de referencias no admitido');
  let data = b.subarray(dataStart, dataEnd);
  if (filters.length) data = unpredict(await inflate(data, PDF_LIMITS.inflate), parms);
  const index = Array.isArray(dict.Index) ? dict.Index : [0, size], esz = W[0] + W[1] + W[2];
  if (index.length % 2 || !index.every(x => int(x) != null) || esz < 1) fail('flujo de referencias con /Index inválido');
  const read = (o, n, def) => { if (!n) return def; let v = 0; for (let i = 0; i < n; i++) v = v * 256 + data[o + i]; return v; };
  let o = 0;
  for (let k = 0; k < index.length; k += 2) {
    const first = index[k], count = index[k + 1];
    if (budget.entries + count > PDF_LIMITS.entries) fail('demasiadas referencias');
    budget.entries += count;
    if (o + count * esz > data.length) fail('flujo de referencias incompleto');
    for (let j = 0; j < count; j++, o += esz) {
      const type = read(o, W[0], 1), f2 = read(o + W[0], W[1], 0), f3 = read(o + W[0] + W[1], W[2], 0);
      if (type === 1) { if (f2 <= 0 || f2 >= b.length) fail('referencia fuera del archivo (truncado o corrupto)'); add(first + j, {type: 1, off: f2, gen: f3}); }
      else if (type === 2) { if (f2 >= size) fail('referencia a flujo de objetos inexistente'); add(first + j, {type: 2, stm: f2}); }
      else if (type !== 0) fail('tipo de referencia desconocido');
    }
  }
  return dict;
}
function objectAt(b, off, num, gen) {
  const m = /^(\d+)\s+(\d+)\s+obj(?![^\s()<>[\]{}/%])/.exec(latin1(b, startOf(b, off), startOf(b, off) + 48));
  if (!m || Number(m[1]) !== num || (gen != null && Number(m[2]) !== gen)) fail(`el objeto ${num} no está en la posición declarada`);
  return startOf(b, off) + m[0].length;
}

/** Valida la estructura de un PDF. Devuelve {ok: true, ...detalle} o {ok: false, reason}. Nunca lanza. */
export async function validatePdf(b) {
  try {
    if (!(b instanceof Uint8Array) || b.length < PDF_LIMITS.minBytes) fail('archivo demasiado corto para ser un PDF');
    const head = /^%PDF-(1\.[0-7]|2\.0)/.exec(latin1(b, 0, 16)); if (!head) fail('cabecera %PDF- ausente o versión no admitida');
    const tailStart = Math.max(0, b.length - PDF_LIMITS.tail), tail = latin1(b, tailStart, b.length), eof = tail.lastIndexOf('%%EOF');
    if (eof < 0) fail('sin marcador %%EOF final (archivo truncado)');
    if (!/^[\s\0]*$/.test(tail.slice(eof + 5))) fail('datos después del %%EOF final (archivo truncado o alterado)');
    const sx = /startxref\s+(\d+)\s*$/.exec(tail.slice(0, eof).replace(/(%[^\r\n]*[\r\n]+\s*)+$/, ''));
    if (!sx) fail('sin «startxref» antes del %%EOF final');
    const start = Number(sx[1]); if (start <= 0 || start >= b.length) fail('startxref fuera del archivo');
    const objects = new Map(), add = (n, e) => { if (!objects.has(n)) objects.set(n, e); };   // la sección más nueva manda
    const queue = [start], seen = new Set(), budget = {entries: 0}; let sections = 0, newest = null, kinds = new Set(), encrypted = false;
    while (queue.length) {
      const off = queue.shift(); if (seen.has(off)) fail('cadena de referencias circular'); seen.add(off);
      if (++sections > PDF_LIMITS.sections) fail('demasiadas secciones de referencias');
      const at = startOf(b, off), isTable = latin1(b, at, at + 4) === 'xref';
      const dict = isTable ? tableSection(b, off, add, budget) : await streamSection(b, off, add, budget);
      kinds.add(isTable ? 'tabla' : 'flujo'); newest ??= dict; if (dict.Encrypt) encrypted = true;
      if (int(dict.Size) == null) fail('sección de referencias sin /Size');
      if (dict.XRefStm != null) { const x = int(dict.XRefStm); if (x == null || x >= b.length) fail('/XRefStm inválido'); if (!seen.has(x)) queue.unshift(x); }
      if (dict.Prev != null) { const pv = int(dict.Prev); if (pv == null || pv >= b.length) fail('/Prev fuera del archivo'); queue.push(pv); }
    }
    const root = newest?.Root?.ref; if (!root) fail('sin /Root en la sección de referencias más reciente');
    const re = objects.get(root[0]); if (!re) fail('/Root no figura en las referencias');
    const direct = [...objects.entries()].filter(([, e]) => e.type === 1);
    if (!direct.length) fail('sin objetos en uso');
    let checked = 0;
    if (re.type === 1) {
      const p = objectAt(b, re.off, root[0], re.gen); checked++;
      const [cat] = parseValue(latin1(b, p, p + PDF_LIMITS.dict), 0);
      if (nameOf(cat?.Type) !== 'Catalog') fail('/Root no es un catálogo');
    } else {
      const c = objects.get(re.stm); if (!c || c.type !== 1) fail('flujo de objetos del catálogo inexistente');
      const p = objectAt(b, c.off, re.stm, c.gen); checked++;
      const [d] = parseValue(latin1(b, p, p + PDF_LIMITS.dict), 0); if (nameOf(d?.Type) !== 'ObjStm') fail('el catálogo no está en un flujo de objetos');
    }
    direct.sort((x, y) => x[1].off - y[1].off);
    const picks = new Set([direct.length - 1]), step = Math.max(1, Math.floor(direct.length / PDF_LIMITS.sample));
    for (let i = 0; i < direct.length && picks.size < PDF_LIMITS.sample; i += step) picks.add(i);
    for (const i of picks) { const [n, e] = direct[i]; objectAt(b, e.off, n, e.gen); checked++; }
    return {ok: true, version: head[1], sections, xref: kinds.size > 1 ? 'mixta' : [...kinds][0], incremental: sections > 1, objects: objects.size, checked, encrypted, linearized: /\/Linearized\s/.test(latin1(b, 0, 1024))};
  } catch (e) {
    if (e instanceof PdfError) return {ok: false, reason: e.message};
    return {ok: false, reason: 'estructura PDF ilegible'};
  }
}
