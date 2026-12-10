#!/usr/bin/env node
/* Medición reproducible del costo de CPU de la validación de cargas del Worker (1.5.2), por tamaño y por ruta.
   Uso: node tools/medir-validacion-pdf.mjs [--json] [--repeticiones=N]
   - validatePdf (worker/src/pdf.js) sobre los PDF sintéticos de tests/fixtures/pdf y sobre PDF válidos generados de
     1 MB y 2,5 MB (un flujo grande de bytes aleatorios: el peor caso razonable para el tamaño, no para la estructura).
   - Rechazos típicos (truncado, «%PDF-» solo) para confirmar que fallan rápido.
   - SHA-256 de fotos de 1, 3 y 5 MB (lo que el Worker ya hacía en 1.5.1, como referencia de costo).
   IMPORTANTE: mide en Node en ESTE equipo. Sirve para comparar rutas y tamaños y detectar regresiones; NO reemplaza la
   medición real de Work en Cloudflare (CPU_WORKER_WORK.md), porque workerd y el hardware de Cloudflare difieren. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {validatePdf} from '../worker/src/pdf.js';

const here = path.dirname(fileURLToPath(import.meta.url)), FIX = path.join(here, '../tests/fixtures/pdf');
const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const REPS = Math.max(5, Number(args.repeticiones) || 30);

/* PDF válido de tamaño aproximado `bytes`: catálogo, páginas y un flujo grande con offsets exactos. */
export function paddedPdf(bytes) {
  const head = Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1');
  const o1 = Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'), o2 = Buffer.from('2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n');
  const data = crypto.randomBytes(Math.max(0, bytes - 400));
  const o3 = Buffer.concat([Buffer.from(`3 0 obj\n<< /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream\nendobj\n')]);
  const offs = [head.length, head.length + o1.length, head.length + o1.length + o2.length], body = Buffer.concat([head, o1, o2, o3]);
  const xref = `xref\n0 4\n0000000000 65535 f \n${offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`;
  return Buffer.concat([body, Buffer.from(xref + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`)]);
}
const stats = xs => { const s = [...xs].sort((a, b) => a - b), p = q => s[Math.min(s.length - 1, Math.floor(q * s.length))]; return {p50: +p(0.5).toFixed(3), p99: +p(0.99).toFixed(3), max: +s[s.length - 1].toFixed(3)}; };
async function measure(name, fn, size) {
  for (let i = 0; i < 3; i++) await fn();   // calentamiento
  const t = []; let last;
  for (let i = 0; i < REPS; i++) { const a = performance.now(); last = await fn(); t.push(performance.now() - a); }
  return {caso: name, bytes: size, ...stats(t), resultado: last};
}

const rows = [];
for (const f of fs.readdirSync(FIX).filter(n => n.endsWith('.pdf')).sort()) {
  const b = new Uint8Array(fs.readFileSync(path.join(FIX, f)));
  rows.push(await measure('pdf ' + f, async () => (await validatePdf(b)).ok ? 'válido' : 'rechazado', b.length));
}
for (const [label, n] of [['1 MB', 1_000_000], ['2,5 MiB', 2621440 - 100]]) {
  const b = new Uint8Array(paddedPdf(n));
  rows.push(await measure('pdf generado ' + label, async () => (await validatePdf(b)).ok ? 'válido' : 'rechazado', b.length));
}
const dig = fs.readFileSync(path.join(FIX, 'digital.pdf'));
rows.push(await measure('rechazo: truncado', async () => (await validatePdf(new Uint8Array(dig.subarray(0, dig.length >> 1)))).ok ? 'válido' : 'rechazado', dig.length >> 1));
rows.push(await measure('rechazo: solo «%PDF-»', async () => (await validatePdf(new TextEncoder().encode('%PDF-'))).ok ? 'válido' : 'rechazado', 5));
for (const mb of [1, 3, 5]) {
  const b = crypto.randomBytes(mb * 1_000_000);
  rows.push(await measure(`sha-256 foto ${mb} MB (referencia 1.5.1)`, async () => { await crypto.webcrypto.subtle.digest('SHA-256', b); return 'hecho'; }, b.length));
}
const big = new Uint8Array(paddedPdf(2621440 - 100));
rows.push(await measure('PDF 2,5 MiB: validación + sha-256 (ruta completa sin red)', async () => { await validatePdf(big); await crypto.webcrypto.subtle.digest('SHA-256', big); return 'hecho'; }, big.length));

if (args.json) console.log(JSON.stringify({node: process.version, repeticiones: REPS, filas: rows}, null, 2));
else {
  console.log(`Node ${process.version} · ${REPS} repeticiones · milisegundos de reloj en este equipo (no CPU de Cloudflare)\n`);
  console.log('caso'.padEnd(58) + 'bytes'.padStart(10) + 'p50'.padStart(9) + 'p99'.padStart(9) + 'máx'.padStart(9) + '  resultado');
  for (const r of rows) console.log(r.caso.padEnd(58) + String(r.bytes).padStart(10) + String(r.p50).padStart(9) + String(r.p99).padStart(9) + String(r.max).padStart(9) + '  ' + r.resultado);
}
