/* PDF con texto y vectores reales. Cada página se dibuja una sola vez, en su lienzo; `record` anota esos mismos trazos y acá se escriben como PDF. Por eso
   el PDF y la imagen salen iguales y ningún informe conoce este archivo. Solo la imagen satelital y el logo van como imagen. */
const FONTS = {400: 'Regular', 600: 'SemiBold', 700: 'Bold'}, FACE = w => new URL(`../../produccion/assets/fonts/report/Inter-${FONTS[w]}.ttf`, import.meta.url).href;   // las tipografías de los informes del Maestro
const PATH = ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'closePath', 'rect', 'roundRect', 'arc'];

/** Anota en `cv.ops` lo que se dibuja en su lienzo, en las mismas unidades. `g.hold` lo suspende y `g.snap` toma una zona como imagen (el mapa satelital). */
export function record(cv, g) {
  const ops = cv.ops = [], own = {}; let path = [];
  const wrap = (name, note) => { own[name] = g[name].bind(g); g[name] = (...a) => { if (!g.hold) note(...a); return own[name](...a); }; };
  own.beginPath = g.beginPath.bind(g); g.beginPath = () => { path = []; own.beginPath(); };
  for (const n of PATH) wrap(n, (...a) => path.push([n, ...a]));
  wrap('fill', rule => ops.push({t: 'fill', path, color: g.fillStyle, eo: rule === 'evenodd'})); wrap('clip', rule => ops.push({t: 'clip', path, eo: rule === 'evenodd'}));
  wrap('stroke', () => ops.push({t: 'stroke', path, color: g.strokeStyle, w: g.lineWidth, cap: g.lineCap, join: g.lineJoin}));
  wrap('fillRect', (x, y, w, h) => ops.push({t: 'fill', path: [['rect', x, y, w, h]], color: g.fillStyle}));
  wrap('save', () => ops.push({t: 'q'})); wrap('restore', () => ops.push({t: 'Q'}));
  wrap('fillText', (s, x, y) => { if (!String(s).trim()) return; const m = g.measureText(s), [, weight, size] = /(\d{3}|bold)?\s*([\d.]+)px/.exec(g.font) || []; let base = y;
    if (g.textBaseline !== 'alphabetic') { const b = g.textBaseline, top = m.fontBoundingBoxAscent; g.textBaseline = 'alphabetic'; base = y + g.measureText(s).fontBoundingBoxAscent - top; g.textBaseline = b; }
    const align = g.textAlign === 'right' || g.textAlign === 'end' ? 1 : g.textAlign === 'center' ? .5 : 0; ops.push({t: 'text', s: String(s), x: x - m.width * align, y: base, w: m.width, size: +size, weight: weight === 'bold' ? 700 : +(weight || 400), color: g.fillStyle}); });
  // Una página recortada conserva los trazos de la original.
  wrap('drawImage', (img, x, y, w = img.width, h = img.height) => img.ops ? ops.push(...img.ops) : ops.push({t: 'img', img, x, y, w, h}));
  g.snap = (x, y, w, h) => { ops.push({t: 'snap', x, y, w, h}); };
}

const n2 = v => String(Math.round(v * 100) / 100), enc = new TextEncoder();
const rgb = c => { const m = /^#(..)(..)(..)$/.exec(c); if (m) return [...m.slice(1).map(h => parseInt(h, 16)), 1]; const v = (c.match(/[\d.]+/g) || [0, 0, 0]).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; }, ink = c => rgb(c).slice(0, 3).map(v => n2(v / 255)).join(' ');
/** Un camino del lienzo escrito como PDF: las curvas pasan a Bézier cúbicas. */
function route(path) {
  const out = [], K = .5523; let cx = 0, cy = 0, open = false; const go = (op, ...p) => { out.push(p.map(n2).join(' ') + ' ' + op); [cx, cy] = p.slice(-2); open = true; };
  for (const [name, ...a] of path) {
    if (name === 'moveTo') go('m', ...a); else if (name === 'lineTo') go(open ? 'l' : 'm', ...a); else if (name === 'bezierCurveTo') go('c', ...a); else if (name === 'closePath') out.push('h');
    else if (name === 'quadraticCurveTo') { const [qx, qy, x, y] = a; go('c', cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy), x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x, y); }
    else if (name === 'rect') { out.push(a.map(n2).join(' ') + ' re'); open = true; }
    else if (name === 'roundRect') { const [x, y, w, h, r0 = 0] = a, r = Math.max(0, Math.min(r0, w / 2, h / 2)), k = r * (1 - K); if (!r) { out.push([x, y, w, h].map(n2).join(' ') + ' re'); continue; }
      go('m', x + r, y); go('l', x + w - r, y); go('c', x + w - k, y, x + w, y + k, x + w, y + r); go('l', x + w, y + h - r); go('c', x + w, y + h - k, x + w - k, y + h, x + w - r, y + h); go('l', x + r, y + h); go('c', x + k, y + h, x, y + h - k, x, y + h - r); go('l', x, y + r); go('c', x, y + k, x + k, y, x + r, y); out.push('h'); }
    else if (name === 'arc') { const [x, y, r, from, to] = a, span = Math.min(to - from, 2 * Math.PI), steps = Math.max(1, Math.ceil(span / (Math.PI / 2))), d = span / steps, q = 4 / 3 * Math.tan(d / 4); let t = from; go(open ? 'l' : 'm', x + r * Math.cos(t), y + r * Math.sin(t));
      for (let i = 0; i < steps; i++, t += d) { const [c0, s0, c1, s1] = [Math.cos(t), Math.sin(t), Math.cos(t + d), Math.sin(t + d)]; go('c', x + r * (c0 - q * s0), y + r * (s0 + q * c0), x + r * (c1 + q * s1), y + r * (s1 - q * c1), x + r * c1, y + r * s1); } }
  }
  return out.join('\n');
}
/** Lo que el PDF necesita saber de una tipografía TrueType: qué glifo es cada letra y cuánto avanza. */
export function readFont(buf) {
  const d = new DataView(buf), T = {}; for (let i = 0, n = d.getUint16(4); i < n; i++) { const o = 12 + i * 16; T[String.fromCharCode(...new Uint8Array(buf, o, 4))] = d.getUint32(o + 8); }
  const upm = d.getUint16(T.head + 18), box = [36, 38, 40, 42].map(o => Math.round(d.getInt16(T.head + o) * 1000 / upm)), up = d.getInt16(T.hhea + 4), down = d.getInt16(T.hhea + 6), metrics = d.getUint16(T.hhea + 34), adv = g => d.getUint16(T.hmtx + Math.min(g, metrics - 1) * 4), map = new Map();
  for (let i = 0, n = d.getUint16(T.cmap + 2); i < n; i++) { const o = T.cmap + d.getUint32(T.cmap + 8 + i * 8), f = d.getUint16(o);
    if (f === 12) for (let k = 0, m = d.getUint32(o + 12); k < m; k++) { const e = o + 16 + k * 12, a = d.getUint32(e), z = d.getUint32(e + 4), g = d.getUint32(e + 8); for (let c = a; c <= z; c++) map.set(c, g + c - a); }
    else if (f === 4) { const s = d.getUint16(o + 6) / 2; for (let k = 0; k < s; k++) { const z = d.getUint16(o + 14 + k * 2), a = d.getUint16(o + 16 + s * 2 + k * 2), delta = d.getUint16(o + 16 + s * 4 + k * 2), at = o + 16 + s * 6 + k * 2, r = d.getUint16(at); for (let c = a; c <= z && c < 0xFFFF; c++) { const g = r ? d.getUint16(at + r + (c - a) * 2) : c; if (r && !g) continue; map.set(c, g + delta & 0xFFFF); } } } }
  return {bytes: new Uint8Array(buf), upm, box, up: Math.round(up * 1000 / upm), down: Math.round(down * 1000 / upm), adv: g => adv(g) / upm, map};
}
const deflate = async u => typeof CompressionStream === 'undefined' ? null : new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
const jpegOf = (cv, q) => new Promise((ok, no) => cv.toBlob(async b => b ? ok(new Uint8Array(await b.arrayBuffer())) : no(Error('No se pudo generar la imagen.')), 'image/jpeg', q));
const plain = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); return [cv, g]; }, hex4 = v => v.toString(16).padStart(4, '0').toUpperCase(), utf16 = s => `<FEFF${[...String(s)].flatMap(c => { const p = c.codePointAt(0); return p > 0xFFFF ? [0xD800 + (p - 0x10000 >> 10), 0xDC00 + (p - 0x10000 & 0x3FF)] : [p]; }).map(hex4).join('')}>`;

/** Escribe las páginas como PDF. Falla si alguna no tiene sus trazos o una letra no está en la tipografía: quien llama usa entonces la versión en imagen. */
export async function nativePdf(pages, {title = 'Cosecha CASUR', widthPt = 595.28} = {}) {
  if (!pages.every(p => p.ops?.length)) throw Error('páginas sin trazos'); const texts = pages.flatMap(p => p.ops.filter(o => o.t === 'text')), F = {};
  for (const w of [...new Set(texts.map(o => o.weight))]) { const r = await fetch(FACE(w)); if (!r.ok) throw Error('tipografía no disponible'); F[w] = {...readFont(await r.arrayBuffer()), used: new Map()}; }
  const parts = [], offsets = []; let size = 0, count = 0; const id = () => ++count, push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; parts.push(u); size += u.length; }, obj = (n, ...body) => { offsets[n] = size; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };
  const stream = async (n, dict, data, packed = false) => { const raw = typeof data === 'string' ? enc.encode(data) : data, z = packed ? null : await deflate(raw), u = z || raw; obj(n, `<< ${dict}${z ? ' /Filter /FlateDecode' : ''} /Length ${u.length} >>\nstream\n`, u, '\nendstream'); };
  push('%PDF-1.4\n%\u00E2\u00E3\n'); const root = id(), tree = id(), res = id(), info = id(), kids = [], images = {}, logos = new Map(), alphas = new Set();
  const picture = async (cv, q) => { const n = id(), jpg = await jpegOf(cv, q); await stream(n, `/Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, jpg, true); images['I' + n] = n; return 'I' + n; };
  const place = (name, o) => `q ${n2(o.w)} 0 0 ${n2(-o.h)} ${n2(o.x)} ${n2(o.y + o.h)} cm /${name} Do Q`;
  for (const p of pages) {
    const W = p.width / (p.k || 1), H = p.height / (p.k || 1), z = widthPt / W, out = [`${z.toFixed(5)} 0 0 ${(-z).toFixed(5)} 0 ${n2(H * z)} cm`], tone = o => { const a = rgb(o.color)[3]; if (a >= 1) return ['', '']; const k = Math.round(a * 100); alphas.add(k); return [`q /A${k} gs `, ' Q']; };
    for (const o of p.ops) {
      if (o.t === 'q' || o.t === 'Q') out.push(o.t); else if (o.t === 'clip') out.push(route(o.path), o.eo ? 'W* n' : 'W n');
      else if (o.t === 'fill') { const [a, b] = tone(o); out.push(`${a}${ink(o.color)} rg`, route(o.path), (o.eo ? 'f*' : 'f') + b); }
      else if (o.t === 'stroke') { const [a, b] = tone(o); out.push(`${a}${ink(o.color)} RG ${n2(o.w)} w ${{butt: 0, round: 1, square: 2}[o.cap] || 0} J ${{miter: 0, round: 1, bevel: 2}[o.join] || 0} j`, route(o.path), 'S' + b); }
      else if (o.t === 'text') { const f = F[o.weight]; let own = 0, code = ''; for (const ch of o.s.normalize('NFC')) { const c = ch.codePointAt(0) === 0xA0 ? 32 : ch.codePointAt(0), g = f.map.get(c); if (!g) throw Error(`«${ch}» no está en la tipografía`); f.used.set(g, ch); own += f.adv(g) * o.size; code += hex4(g); }
        // El ancho es el que se midió al componer la página: las columnas y los márgenes quedan donde estaban.
        const [a, b] = tone(o); out.push(`${a}BT /F${o.weight} ${n2(o.size)} Tf ${(o.w / own * 100).toFixed(2)} Tz ${ink(o.color)} rg 1 0 0 -1 ${n2(o.x)} ${n2(o.y)} Tm <${code}> Tj ET${b}`); }
      else if (o.t === 'img') { if (!logos.has(o.img)) { const k = Math.min(1, o.w * 4 / o.img.naturalWidth), [cv, g] = plain(Math.round(o.img.naturalWidth * k), Math.round(o.img.naturalHeight * k)); g.drawImage(o.img, 0, 0, cv.width, cv.height); logos.set(o.img, await picture(cv, .95)); } out.push(place(logos.get(o.img), o)); }
      else if (o.t === 'snap') { const k = p.k || 1, [cv, g] = plain(Math.round(o.w * k), Math.round(o.h * k)); g.drawImage(p, Math.round(o.x * k), Math.round(o.y * k), cv.width, cv.height, 0, 0, cv.width, cv.height); out.push(place(await picture(cv, .86), o)); cv.width = 0; }
    }
    const page = id(), body = id(); kids.push(page); await stream(body, '', out.join('\n')); obj(page, `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${n2(widthPt)} ${n2(H * z)}] /Resources ${res} 0 R /Contents ${body} 0 R >>`);
  }
  const faces = []; for (const [w, f] of Object.entries(F)) { const [font, cid, desc, file, uni] = [id(), id(), id(), id(), id()], name = `Inter-${FONTS[w]}`, used = [...f.used].sort((a, b) => a[0] - b[0]); faces.push(`/F${w} ${font} 0 R`);
    obj(font, `<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${uni} 0 R >>`);
    obj(cid, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 600 /W [${used.map(([g]) => `${g} [${Math.round(f.adv(g) * 1000)}]`).join(' ')}] >>`);
    obj(desc, `<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${f.box.join(' ')}] /ItalicAngle 0 /Ascent ${f.up} /Descent ${f.down} /CapHeight 727 /StemV ${w > 500 ? 140 : 90} /FontFile2 ${file} 0 R >>`);
    await stream(file, `/Length1 ${f.bytes.length}`, f.bytes); const rows = used.map(([g, ch]) => `<${hex4(g)}> ${utf16(ch).replace('FEFF', '')}`), blocks = []; while (rows.length) { const l = rows.splice(0, 100); blocks.push(`${l.length} beginbfchar\n${l.join('\n')}\nendbfchar`); }
    await stream(uni, '', `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def\n1 begincodespacerange <0000> <FFFF> endcodespacerange\n${blocks.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`); }
  obj(res, `<< /Font << ${faces.join(' ')} >> /XObject << ${Object.entries(images).map(([k, n]) => `/${k} ${n} 0 R`).join(' ')} >> /ExtGState << ${[...alphas].map(a => `/A${a} << /ca ${a / 100} /CA ${a / 100} >>`).join(' ')} >> >>`);
  obj(tree, `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => k + ' 0 R').join(' ')}] >>`); obj(root, `<< /Type /Catalog /Pages ${tree} 0 R /Lang (es) /ViewerPreferences << /DisplayDocTitle true >> >>`); obj(info, `<< /Title ${utf16(title)} /Producer (App Maestra CASUR) >>`);
  const xref = size; push(`xref\n0 ${count + 1}\n0000000000 65535 f \n`); for (let n = 1; n <= count; n++) push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n'); push(`trailer\n<< /Size ${count + 1} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, {type: 'application/pdf'});
}
