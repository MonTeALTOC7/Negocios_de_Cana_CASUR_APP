// Detección de páginas PDF sin contenido sustantivo (UX04-R1). Una página que solo trae el encabezado o el pie
// institucional (o nada) es un salto innecesario. Se usa en el QA de informes y tiene pruebas unitarias.
//
// - pageSubstance(text, {images}): clasificador PURO. Quita las líneas institucionales (marca CASUR / Negocios de Caña,
//   «Consulta: fecha · hora», numeración de página) y exige contenido real: al menos MIN_CHARS caracteres de texto o
//   una imagen (fotografía, mapa rasterizado).
// - checkPdf(file): extrae el texto y las imágenes de cada página con poppler (pdftotext, pdfimages) y clasifica.
// - UX04-R2 · uso visual: cada página se rasteriza en grises a baja resolución (pdftoppm) y se mide hasta dónde llega
//   la tinta dentro del área útil (`fill`, 0–1). `underusedPage` marca la ÚLTIMA página de un documento de varias
//   páginas cuando su contenido ocupa menos de MIN_LAST_FILL del alto útil y no lleva mapa ni fotografía (una página
//   final con una imagen de contenido es deliberada y no se marca: sin falsos positivos por mapas o fotos).
//
// Uso directo: node tools/pdf-substance.cjs archivo.pdf [...]  (sale con código 1 si alguna página no tiene contenido)
const {execFileSync} = require('child_process');

const MIN_CHARS = 40;
const INSTITUTIONAL = [
  /^negocios de ca[nñ]a\s*[·•\-–]?\s*casur$/i,
  /^casur$/i, /^negocios de ca[nñ]a$/i,
  /^consulta:\s*.*$/i,
  /^p[aá]gina\s+\d+(\s+de\s+\d+)?$/i, /^\d+\s*\/\s*\d+$/, /^\d+$/,
];
const clean = line => line.replace(/\s+/g, ' ').trim();
/** Clasifica el contenido de UNA página. */
function pageSubstance(text, {images = 0} = {}) {
  const lines = String(text || '').split(/\r?\n/).map(clean).filter(Boolean);
  const body = lines.filter(l => !INSTITUTIONAL.some(re => re.test(l)));
  const chars = body.join(' ').replace(/\s+/g, '').length;
  const substantive = images > 0 || chars >= MIN_CHARS;
  return {substantive, chars, images, institutionalOnly: !substantive && lines.length > 0, empty: lines.length === 0 && images === 0, body};
}
function pageCount(file) {
  const m = execFileSync('pdfinfo', [file], {encoding: 'utf8'}).match(/^Pages:\s+(\d+)/m);
  return m ? Number(m[1]) : 0;
}
// Solo cuentan como contenido las imágenes de al menos MIN_IMAGE_IN2 pulgadas² impresas: el logo del encabezado
// (≈ 0,5 in²) y las máscaras de transparencia no hacen sustantiva una página.
const MIN_IMAGE_IN2 = 1;
function imagesPerPage(file) {
  const out = execFileSync('pdfimages', ['-list', file], {encoding: 'utf8'}).split('\n').slice(2).filter(Boolean);
  const count = new Map();
  for (const line of out) {
    const c = line.trim().split(/\s+/), page = Number(c[0]), type = c[2], w = Number(c[3]), h = Number(c[4]), xppi = Number(c[12]), yppi = Number(c[13]);
    if (!page || type !== 'image' || !(xppi > 0) || !(yppi > 0)) continue;
    if ((w / xppi) * (h / yppi) >= MIN_IMAGE_IN2) count.set(page, (count.get(page) || 0) + 1);
  }
  return count;
}
/** Revisa todas las páginas de un PDF. */
function checkPdf(file) {
  const pages = pageCount(file), imgs = imagesPerPage(file), result = [];
  for (let p = 1; p <= pages; p++) {
    const text = execFileSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', file, '-'], {encoding: 'utf8'});
    const images = imgs.get(p) || 0, fill = pageFill(file, p);
    result.push({page: p, ...pageSubstance(text, {images}), fill, underused: underusedPage({page: p, pages, fill, images})});
  }
  return {file, pages, empty: result.filter(r => !r.substantive).map(r => r.page), underused: result.filter(r => r.underused).map(r => r.page), detail: result};
}
/* ---------- Uso visual de la página (UX04-R2) ---------- */
const MIN_LAST_FILL = 0.3, INK = 200;
/** PURO. `inkRows`: por fila de píxeles, si hay tinta. Devuelve la fracción del alto útil (entre `top` y `bottom`,
 *  proporciones del alto de página) cubierta desde el margen superior hasta la última fila con tinta. */
function fillFromRows(inkRows, {top = 0.04, bottom = 0.96} = {}) {
  const n = inkRows.length, a = Math.floor(n * top), b = Math.ceil(n * bottom);
  let last = -1; for (let i = a; i < b; i++) if (inkRows[i]) last = i;
  return last < 0 ? 0 : Math.min(1, (last - a + 1) / (b - a));
}
/** PURO. Última página visualmente subutilizada (solo documentos de varias páginas y sin imagen de contenido). */
function underusedPage({page, pages, fill, images = 0}) {
  return pages > 1 && page === pages && images === 0 && fill < MIN_LAST_FILL;
}
function pageFill(file, page) {
  const buf = execFileSync('pdftoppm', ['-f', String(page), '-l', String(page), '-r', '30', '-gray', file], {maxBuffer: 1 << 26});
  // PGM binario (P5): cabecera «P5 ancho alto max» y luego un byte por píxel.
  let i = 0; const tok = () => { while (/\s/.test(String.fromCharCode(buf[i]))) i++; let t = ''; while (!/\s/.test(String.fromCharCode(buf[i]))) t += String.fromCharCode(buf[i++]); return t; };
  if (tok() !== 'P5') throw Error('pdftoppm: formato inesperado');
  const w = Number(tok()), h = Number(tok()); tok(); i++;
  const rows = [];
  for (let y = 0; y < h; y++) { let ink = 0; for (let x = 0; x < w; x++) if (buf[i + y * w + x] < INK) ink++; rows.push(ink >= 2); }
  return fillFromRows(rows);
}
module.exports = {pageSubstance, checkPdf, fillFromRows, underusedPage, MIN_CHARS, MIN_IMAGE_IN2, MIN_LAST_FILL};

if (require.main === module) {
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    const r = checkPdf(f);
    const n = r.empty.length + r.underused.length;
    console.log(`${n ? 'FALLA' : 'OK   '} ${f}: ${r.pages} páginas${r.empty.length ? ' · sin contenido sustantivo: ' + r.empty.join(', ') : ''}${r.underused.length ? ' · última página subutilizada' : ''}`);
    for (const d of r.detail) console.log(`        p.${d.page}: ${d.chars} caracteres de contenido · ${d.images} imágenes · uso ${Math.round(d.fill * 100)} %${d.substantive ? '' : ' ← solo encabezado/pie o vacía'}${d.underused ? ' ← subutilizada' : ''}`);
    bad += n;
  }
  process.exit(bad ? 1 : 0);
}
