#!/usr/bin/env node
/* 1.5.6 · Perfil de CPU del PRIMER uso en un aislamiento NUEVO de workerd (Miniflare), por secuencia de peticiones.
   Distingue los casos del pedido 1.5.6 § 3:
     1) primera invocación del Worker · 2) primera solicitud autenticada · 3) primera operación criptográfica (HMAC de
     registro) · 4) primer PDF de un aislamiento ya activo · 5) primer uso de cada estructura documental (tabla clásica,
     flujo de referencias comprimido) · 6) solicitudes sucesivas.
   Cada ronda arranca un workerd NUEVO (aislamiento sin JIT, claves ni cachés) y mide cada petición de la secuencia con el
   perfilador V8 (muestreo de 50 µs; solo muestras que no son «(idle)»). La evaluación del módulo ocurre al arrancar,
   antes de medir (como en Cloudflare, donde el arranque se limita aparte). Los tokens se obtienen de la API emulada,
   sin pasar por el Worker, para que la primera petición medida sea realmente la primera.

   Uso: node tools/perfilar-arranque.mjs [--worker=ruta/index.js] [--rondas=5] [--alg=ES256|HS256]
          [--secuencias=pdf-primero,auth-primero,foto-primero,flujo-primero] [--json]
   Secuencias (cada paso es una petición; «pdf» = digital.pdf de tests/fixtures/pdf con espacios finales distintos):
     pdf-primero    pdf pdf pdf pdf pdf                      → caso 1 (y 6)
     auth-primero   head pdf pdf pdf                         → caso 2 y luego 4
     foto-primero   foto pdf pdf pdf                         → caso 3 (HMAC, R2) y luego 4
     flujo-primero  head pdf-xref pdf pdf                    → caso 5 (DecompressionStream) frente a tabla clásica
   Cifras de un equipo de desarrollo: sirven para ATRIBUIR el sobrecosto del primer uso, no para certificar Workers Free. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {startPostgres, USERS} from '../dev/pg.mjs';
import {startSupabaseApi} from '../dev/supabase-api.mjs';
import {synth, sha, startR2, R2_WRAPPER, profiler} from '../dev/perfil.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const WORKER = path.resolve(arg('worker', path.join(root, 'worker/src/index.js')));
const ROUNDS = Number(arg('rondas', 5)), ALG = arg('alg', 'ES256'), AS_JSON = process.argv.includes('--json');
const SEQS = {
  'pdf-primero': ['pdf', 'pdf', 'pdf', 'pdf', 'pdf'],
  'auth-primero': ['head', 'pdf', 'pdf', 'pdf'],
  'foto-primero': ['foto', 'pdf', 'pdf', 'pdf'],
  'flujo-primero': ['head', 'pdf-xref', 'pdf', 'pdf'],
};
const chosen = arg('secuencias', Object.keys(SEQS).join(',')).split(',');
const PORT = Number(arg('puerto', 0)) || 55000 + 10 * Math.floor(Math.random() * 40);
const FIX = path.join(root, 'tests/fixtures/pdf');
const digital = fs.readFileSync(path.join(FIX, 'digital.pdf')), xref = fs.readFileSync(path.join(FIX, 'xref-comprimida.pdf'));
let serial = 0;
const variant = b => Buffer.concat([b, Buffer.from(' '.repeat(++serial))]);   // espacios tras %%EOF: PDF válido y SHA nuevo

const db = await startPostgres({port: PORT});
await db.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8'));
await db.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261211000100_visitas_confirmacion_archivo.sql'), 'utf8'));
const api = await startSupabaseApi({dbUrl: db.url, port: PORT + 1, alg: ALG});
const r2 = await startR2(PORT + 2);
const token = async who => (await (await fetch(`${api.url}/auth/v1/token?grant_type=password`, {method: 'POST',
  headers: {apikey: api.anonKey, 'Content-Type': 'application/json'}, body: JSON.stringify({email: USERS[who].email, password: db.passwords[who]})})).json()).access_token;

function worker(n) {
  return new Miniflare({host: '127.0.0.1', port: PORT + 3, inspectorPort: PORT + 4, workers: [
    {name: 'visitas', modules: true, modulesRoot: path.dirname(WORKER), modulesRules: [{type: 'ESModule', include: ['**/*.js']}], scriptPath: WORKER, compatibilityDate: '2026-08-01',
      wrappedBindings: {PHOTOS: {scriptName: 'r2remoto'}}, unsafeDirectSockets: [{host: '127.0.0.1', port: PORT + 5 + (n % 2)}],
      bindings: {ENVIRONMENT: db.environment, SUPABASE_URL: api.url, SUPABASE_PUBLISHABLE_KEY: api.anonKey, ...(api.jwtSecret ? {SUPABASE_JWT_SECRET: api.jwtSecret} : {}),
        BLOB_SIGNING_SECRET: db.blobSecret, FILE_URL_SECRET: crypto.randomBytes(32).toString('hex'), MAX_PHOTO_BYTES: '26214400', SESSION_CHECK_TTL: '30', ACCEPT_DOCUMENTS: '1'}},
    {name: 'r2remoto', modules: true, script: R2_WRAPPER, bindings: {R2_URL: `http://127.0.0.1:${PORT + 2}/`}},
  ]});
}

const out = [];
try {
  // Preparación (otro aislamiento, descartado): una foto registrada del técnico A para el paso «head».
  const tok = await token('tecnicoA');
  const held = synth('image/jpeg', 300000);
  { const mf = worker(0); await mf.ready; const r = await fetch(`http://127.0.0.1:${PORT + 5}/v1/blobs/${sha(held)}`, {method: 'PUT', body: held, headers: {Authorization: 'Bearer ' + tok, 'Content-Type': 'image/jpeg'}});
    if (r.status !== 201) throw new Error('preparación: ' + r.status + ' ' + await r.text()); await mf.dispose(); }
  for (let round = 1; round <= ROUNDS; round++) for (const name of chosen) {
    const mf = worker(round); await mf.ready;
    const base = `http://127.0.0.1:${PORT + 5 + (round % 2)}`;
    const prof = await profiler(`ws://127.0.0.1:${PORT + 4}/core:user:visitas`);
    try {
      const steps = [];
      for (const step of SEQS[name]) {
        let body, type, method = 'PUT', h;
        if (step === 'head') { method = 'HEAD'; h = sha(held); }
        else if (step === 'foto') { body = synth('image/jpeg', 300000); type = 'image/jpeg'; }
        else { body = variant(step === 'pdf-xref' ? xref : digital); type = 'application/pdf'; }
        h ??= sha(body);
        const m = await prof.measure(async () => {
          const r = await fetch(`${base}/v1/blobs/${h}`, {method, body, headers: {Authorization: 'Bearer ' + tok, ...(type ? {'Content-Type': type} : {})}});
          await r.arrayBuffer(); if (!r.ok) throw new Error(`${name}/${step}: ${r.status}`); return r.status;
        }, 40);
        steps.push({step, cpu: m.cpu, top: m.top});
      }
      out.push({round, name, steps});
    } finally { prof.close(); await mf.dispose(); }
  }
} finally { await r2.stop(); await api.stop(); await db.stop(); }

const med = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
if (AS_JSON) console.log(JSON.stringify({worker: path.relative(root, WORKER), alg: ALG, rondas: ROUNDS, out}, null, 1));
else {
  console.log(`Worker: ${path.relative(root, WORKER)} · JWT ${ALG} · ${ROUNDS} rondas · aislamiento NUEVO por ronda · CPU del aislamiento en ms (mediana [mín–máx])`);
  for (const name of chosen) {
    const rs = out.filter(o => o.name === name);
    const cols = SEQS[name].map((step, i) => { const v = rs.map(r => r.steps[i].cpu); return `${step} ${med(v).toFixed(2)} [${Math.min(...v).toFixed(2)}–${Math.max(...v).toFixed(2)}]`; });
    console.log(`${name.padEnd(14)} ${cols.join(' → ')}`);
    // CPU propia por función, promedio por ronda: primer paso frente al último (atribuye el sobrecosto del primer uso).
    const agg = i => { const m = new Map(); for (const r of rs) for (const t of r.steps[i].top) { const [k, v] = [t.slice(0, t.lastIndexOf(' ')), Number(t.slice(t.lastIndexOf(' ') + 1))]; m.set(k, (m.get(k) || 0) + v / rs.length); } return m; };
    const first = agg(0), last = agg(SEQS[name].length - 1);
    const diff = [...first].map(([k, v]) => [k, v - (last.get(k) || 0)]).sort((a, b) => b[1] - a[1]).slice(0, 8);
    console.log(`${''.padEnd(14)} sobrecosto del primer paso frente al último, por función (ms/ronda): ${diff.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' ; ')}`);
  }
}
