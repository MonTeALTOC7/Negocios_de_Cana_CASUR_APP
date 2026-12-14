// SOLO DESARROLLO: genera los PDF de prueba de tests/fixtures/pdf (contenido SINTÉTICO, sin datos operativos).
// Requiere Chromium/Playwright (PDF reales del motor de impresión de Chrome) y qpdf (variantes con tabla de referencias
// comprimida, flujos de objetos y linealización). Los archivos generados se versionan: las pruebas no dependen de estas
// herramientas. Uso: NODE_PATH=$(npm root -g) node tools/generar-fixtures-pdf.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url), {chromium} = require('playwright');
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../tests/fixtures/pdf');
fs.mkdirSync(out, {recursive: true});
const W = (name, buf) => { fs.writeFileSync(path.join(out, name), buf); return path.join(out, name); };
const qpdf = (...a) => execFileSync('qpdf', a, {stdio: 'pipe'});

/* Actualización incremental: agrega un objeto /Info nuevo y una sección de referencias con /Prev al final del archivo
   (ISO 32000-1 §7.5.6). Con xrefStream=true la nueva sección es un flujo de referencias comprimido. */
function incremental(buf, {xrefStream = false} = {}) {
  const s = buf.toString('latin1'), sx = s.lastIndexOf('startxref'), prev = Number(/startxref\s+(\d+)/.exec(s.slice(sx))[1]);
  const size = Number(/\/Size\s+(\d+)/.exec(s.slice(prev, prev + 4096))?.[1] ?? /\/Size\s+(\d+)/.exec(s.slice(s.lastIndexOf('/Size') - 1))[1]);
  const root = /\/Root\s+(\d+\s+\d+\s+R)/.exec(s.slice(prev))?.[1] ?? /\/Root\s+(\d+\s+\d+\s+R)/.exec(s)[1];
  const info = size, parts = [buf, Buffer.from('\n')]; let off = buf.length + 1;
  const obj = `${info} 0 obj\n<< /Producer (CASUR QA incremental) /ModDate (D:20261210120000Z) >>\nendobj\n`;
  const infoOff = off; parts.push(Buffer.from(obj, 'latin1')); off += obj.length;
  if (!xrefStream) {
    const x = `xref\n${info} 1\n${String(infoOff).padStart(10, '0')} 00000 n \ntrailer\n<< /Size ${info + 1} /Root ${root} /Info ${info} 0 R /Prev ${prev} >>\nstartxref\n${off}\n%%EOF\n`;
    parts.push(Buffer.from(x, 'latin1'));
  } else {
    const xs = info + 1, rows = [[1, infoOff, 0], [1, off, 0]], raw = Buffer.alloc(rows.length * 6);
    rows.forEach(([t, o, g], i) => { raw[i * 6] = t; raw.writeUIntBE(o, i * 6 + 1, 4); raw[i * 6 + 5] = g; });
    const z = zlib.deflateSync(raw), head = `${xs} 0 obj\n<< /Type /XRef /Size ${xs + 1} /W [1 4 1] /Index [${info} 2] /Root ${root} /Info ${info} 0 R /Prev ${prev} /Filter /FlateDecode /Length ${z.length} >>\nstream\n`;
    parts.push(Buffer.from(head, 'latin1'), z, Buffer.from(`\nendstream\nendobj\nstartxref\n${off}\n%%EOF\n`, 'latin1'));
  }
  return Buffer.concat(parts);
}

const browser = await chromium.launch(), page = await browser.newPage();
const pdfOf = async html => { await page.setContent(html); return page.pdf({format: 'A4', printBackground: true}); };
const para = n => Array.from({length: n}, (_, i) => `<p>Párrafo ${i + 1} de prueba sintética: reserva SIAGRI QA, conceptos y cantidades ficticias.</p>`).join('');
const digital = await pdfOf(`<h1>Comprobante de reserva (QA)</h1>${para(8)}`);
W('digital.pdf', digital);
W('multipagina.pdf', await pdfOf(`<h1>Documento de varias páginas (QA)</h1>${[1, 2, 3].map(n => `<section style="page-break-after:always"><h2>Página ${n}</h2>${para(10)}</section>`).join('')}`));
// «Escaneado»: una sola imagen JPEG a página completa (como un escáner o una foto del documento).
const shot = await page.setContent('<div style="width:800px;height:1100px;background:#f4f1e8;font:24px serif;padding:40px">Documento escaneado de prueba (QA)<br>Firma: ________</div>').then(() => page.screenshot({type: 'jpeg', quality: 70, clip: {x: 0, y: 0, width: 800, height: 1100}}));
W('escaneado.pdf', await pdfOf(`<style>@page{margin:0}body{margin:0}</style><img src="data:image/jpeg;base64,${shot.toString('base64')}" style="width:210mm;height:296mm;display:block">`));
await browser.close();

const tmp = W('_tmp.pdf', digital);
qpdf('--object-streams=generate', '--compress-streams=y', tmp, path.join(out, 'xref-comprimida.pdf'));
qpdf('--linearize', tmp, path.join(out, 'linealizada.pdf'));
fs.rmSync(tmp);
W('incremental.pdf', incremental(digital));
W('incremental-comprimida.pdf', incremental(fs.readFileSync(path.join(out, 'xref-comprimida.pdf')), {xrefStream: true}));
for (const f of fs.readdirSync(out).filter(f => f.endsWith('.pdf')).sort()) {
  let check = 'ok'; try { qpdf('--check', path.join(out, f)); } catch (e) { check = 'qpdf --check: ' + String(e.stdout || e.message).split('\n').find(l => /WARNING|ERROR/.test(l)); }
  console.log(f.padEnd(28), String(fs.statSync(path.join(out, f)).size).padStart(8), 'bytes ·', check);
}
