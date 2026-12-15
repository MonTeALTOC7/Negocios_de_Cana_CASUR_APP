// Detección de páginas PDF sin contenido sustantivo (UX04-R1). Una página que solo trae el encabezado o el pie
// institucional (o nada) es un salto innecesario. Se usa en el QA de informes y tiene pruebas unitarias.
//
// - pageSubstance(text, {images}): clasificador PURO. Quita las líneas institucionales (marca CASUR / Negocios de Caña,
//   «Consulta: fecha · hora», numeración de página) y exige contenido real: al menos MIN_CHARS caracteres de texto o
//   una imagen (fotografía, mapa rasterizado).
// - checkPdf(file): extrae el texto y las imágenes de cada página con poppler (pdftotext, pdfimages) y clasifica.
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
    result.push({page: p, ...pageSubstance(text, {images: imgs.get(p) || 0})});
  }
  return {file, pages, empty: result.filter(r => !r.substantive).map(r => r.page), detail: result};
}
module.exports = {pageSubstance, checkPdf, MIN_CHARS, MIN_IMAGE_IN2};

if (require.main === module) {
  let bad = 0;
  for (const f of process.argv.slice(2)) {
    const r = checkPdf(f);
    console.log(`${r.empty.length ? 'FALLA' : 'OK   '} ${f}: ${r.pages} páginas${r.empty.length ? ' · sin contenido sustantivo: ' + r.empty.join(', ') : ''}`);
    for (const d of r.detail) console.log(`        p.${d.page}: ${d.chars} caracteres de contenido · ${d.images} imágenes${d.substantive ? '' : ' ← solo encabezado/pie o vacía'}`);
    bad += r.empty.length;
  }
  process.exit(bad ? 1 : 0);
}
