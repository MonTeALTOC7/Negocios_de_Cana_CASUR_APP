#!/usr/bin/env node
/* 1.5.4 · Perfil de CPU de PUT /v1/blobs/:sha en workerd (Miniflare), por tamaño, tipo y ruta (nueva / deduplicada).
   Uso: node tools/perfilar-carga.mjs [--worker=ruta/index.js] [--reps=7] [--tamanos=250000,1000000,5000000] [--tipos=image/jpeg,image/png]
        [--pdf] [--solo-pdf] [--tamanos-pdf=150000,300000,500000,1000000,2621340] [--json] [--puerto=N] [--directo]
   Por caso mide tres rutas: «nueva» (técnico A), «reintento» (A reenvía el mismo archivo: en 1.5.5 se confirma sin releer,
   200 «poseido»; en 1.5.4 se volvía a leer y calcular el SHA-256) y «duplicada» (técnico B, que no lo posee: verificación
   completa de los bytes + claim_blob).
   --directo: las peticiones llegan por un socket DIRECTO al Worker (unsafeDirectSockets), sin pasar por el Worker de entrada
   de Miniflare, que en local reenvía el cuerpo en el mismo hilo. Es lo más parecido a Cloudflare (no existe ese reenvío).

   Qué mide: el TIEMPO DE CPU DEL AISLAMIENTO del Worker (perfilador V8 por el inspector de workerd, muestreo de 50 µs;
   se suman las muestras que no son «(idle)»). No es tiempo transcurrido: la espera de la base o de R2 no cuenta.
   Componentes:
   - PostgreSQL efímero con las migraciones y la propuesta r3 aplicada (como QA) y la API Supabase emulada (en Node).
   - R2 EXTERNO simulado en Node: el binding PHOTOS es un módulo envoltorio que, dentro del mismo aislamiento, envía el
     cuerpo por fetch (subpetición nativa, como el binding R2 real) a un servidor que verifica el SHA-256 declarado y
     guarda los bytes. Así el trabajo de R2 (hash, disco) queda FUERA del hilo del Worker, como en Cloudflare.
     El simulador R2 de Miniflare corre en el mismo hilo y contamina el perfil: no se usa aquí (sí en las pruebas).
   Límites: cifras de un equipo de desarrollo; sirven para ELEGIR una optimización, no para certificar Workers Free. El
   costo nativo de enviar el cuerpo a R2 en Cloudflare puede diferir; Work debe medirlo (CPU_WORKER_WORK.md § 3.7). */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {startPostgres, USERS} from '../dev/pg.mjs';
import {startSupabaseApi} from '../dev/supabase-api.mjs';
import {synth, sha, paddedPdf, startR2, R2_WRAPPER, profiler} from '../dev/perfil.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const WORKER = path.resolve(arg('worker', path.join(root, 'worker/src/index.js')));
const REPS = Number(arg('reps', 7)), SIZES = arg('tamanos', '250000,500000,1000000,2000000,3000000,5000000,10000000').split(',').map(Number);
const TYPES = arg('tipos', 'image/jpeg,image/png').split(','), AS_JSON = process.argv.includes('--json'), DIRECT = process.argv.includes('--directo');
const PORT = Number(arg('puerto', 0)) || 54600 + 5 * Math.floor(Math.random() * 60);

const FIX = path.join(root, 'tests/fixtures/pdf');
const PDF_SIZES = arg('tamanos-pdf', '');
const PDF_CASES = PDF_SIZES ? PDF_SIZES.split(',').map(Number).map(n => [`generado ${n >= 1e6 ? (n / 1048576).toFixed(2) + ' MiB' : Math.round(n / 1000) + ' KB'}`, k => Buffer.concat([paddedPdf(n), Buffer.from(' '.repeat(k + 1))])])
  : [...fs.readdirSync(FIX).filter(f => f.endsWith('.pdf')).sort().map(f => [f, k => Buffer.concat([fs.readFileSync(path.join(FIX, f)), Buffer.from(' '.repeat(k + 1))])]),
  ['generado 1 MB', () => paddedPdf(1000000)], ['generado 2,5 MiB', () => paddedPdf(2621440 - 100)]];

/* ---------- Ejecución ---------- */
const stats = xs => { const s = [...xs].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return {n: s.length, p50: q(0.5), p90: q(0.9), max: s[s.length - 1], min: s[0]}; };
const db = await startPostgres({port: PORT});
await db.db.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'), 'utf8'));   // QA ya tiene r3
const api = await startSupabaseApi({dbUrl: db.url, port: PORT + 1});
const r2 = await startR2(PORT + 2);
const mf = new Miniflare({
  host: '127.0.0.1', port: PORT + 3, inspectorPort: PORT + 4,
  workers: [
    {name: 'visitas', modules: true, modulesRoot: path.dirname(WORKER), modulesRules: [{type: 'ESModule', include: ['**/*.js']}], scriptPath: WORKER, compatibilityDate: '2026-08-01',
      wrappedBindings: {PHOTOS: {scriptName: 'r2remoto'}}, ...(DIRECT ? {unsafeDirectSockets: [{host: '127.0.0.1', port: PORT + 5}]} : {}),
      bindings: {ENVIRONMENT: db.environment, SUPABASE_URL: api.url, SUPABASE_PUBLISHABLE_KEY: api.anonKey, ...(api.jwtSecret ? {SUPABASE_JWT_SECRET: api.jwtSecret} : {}),
        BLOB_SIGNING_SECRET: db.blobSecret, FILE_URL_SECRET: crypto.randomBytes(32).toString('hex'), MAX_PHOTO_BYTES: '26214400', SESSION_CHECK_TTL: '30', ACCEPT_DOCUMENTS: '1'}},
    {name: 'r2remoto', modules: true, script: R2_WRAPPER, bindings: {R2_URL: `http://127.0.0.1:${PORT + 2}/`}},
  ],
});
await mf.ready;
const url = DIRECT ? `http://127.0.0.1:${PORT + 5}` : String(await mf.ready).replace(/\/$/, '');
const prof = await profiler(`ws://127.0.0.1:${PORT + 4}/core:user:visitas`);
const login = async who => (await (await fetch(url + '/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({username: USERS[who].email, password: db.passwords[who]})})).json()).token;
const tokA = await login('tecnicoA'), tokB = await login('tecnicoB');
const put = (tok, body, type) => fetch(url + '/v1/blobs/' + sha(body), {method: 'PUT', body, headers: {Authorization: 'Bearer ' + tok, 'Content-Type': type}});
const results = [];
try {
  // Calentamiento (compilación JIT, claves HMAC y caché de sesión): no se cuenta.
  for (let k = 0; k < 3; k++) { const b = synth('image/jpeg', 200000); await (await put(tokA, b, 'image/jpeg')).text(); await (await put(tokB, b, 'image/jpeg')).text(); }
  const cases = process.argv.includes('--solo-pdf') ? [] : TYPES.flatMap(type => SIZES.map(size => ({type, size, label: String(size), make: () => synth(type, size)})));
  if (process.argv.includes('--pdf') || process.argv.includes('--solo-pdf')) for (const [label, make] of PDF_CASES) cases.push({type: 'application/pdf', size: make(0).length, label, make});
  for (const {type, size, label, make} of cases) {
    const nueva = [], reint = [], dup = [], topDup = new Map(); let top;
    for (let k = 0; k < REPS; k++) {
      const b = make(k);
      const m1 = await prof.measure(async () => { const r = await put(tokA, b, type); const j = await r.json(); if (r.status !== 201 || j.existed) throw new Error(`nueva ${size}: ${r.status} ${JSON.stringify(j)}`); return j; });
      const m3 = await prof.measure(async () => { const r = await put(tokA, b, type); const j = await r.json(); if (!r.ok || !j.existed) throw new Error(`reintento ${size}: ${r.status} ${JSON.stringify(j)}`); return j; });
      const m2 = await prof.measure(async () => { const r = await put(tokB, b, type); const j = await r.json(); if (r.status !== 201 || !j.existed) throw new Error(`duplicada ${size}: ${r.status} ${JSON.stringify(j)}`); return j; }, 10);
      if (r2.store.get(`originales/${sha(b).slice(0, 2)}/${sha(b)}`)?.sha !== sha(b)) throw new Error('el objeto guardado no coincide con el original');
      nueva.push(m1.cpu); reint.push(m3.cpu); dup.push(m2.cpu); top = m1.top; for (const t of m2.top) { const i = t.lastIndexOf(' '); topDup.set(t.slice(0, i), (topDup.get(t.slice(0, i)) || 0) + Number(t.slice(i + 1)) / REPS); }
    }
    results.push({type, size, label, nueva: stats(nueva), reintento: stats(reint), duplicada: stats(dup), top, topDuplicada: [...topDup].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${k} ${v.toFixed(2)}`)});
  }
} finally { prof.close(); await mf.dispose(); await r2.stop(); await api.stop(); await db.stop(); }

if (AS_JSON) console.log(JSON.stringify({worker: path.relative(root, WORKER), reps: REPS, directo: DIRECT, results}, null, 1));
else {
  console.log(`Worker: ${path.relative(root, WORKER) || WORKER} · ${REPS} repeticiones · ${DIRECT ? 'socket directo' : 'vía Worker de entrada'} · CPU del aislamiento en ms (p50 / p90 / máx)`);
  for (const r of results) console.log(`${r.type.padEnd(15)} ${r.label.padEnd(26)} ${String(r.size).padStart(9)} B  nueva ${r.nueva.p50.toFixed(2)} / ${r.nueva.p90.toFixed(2)} / ${r.nueva.max.toFixed(2)}   reintento ${r.reintento.p50.toFixed(2)} / ${r.reintento.p90.toFixed(2)} / ${r.reintento.max.toFixed(2)}   duplicada ${r.duplicada.p50.toFixed(2)} / ${r.duplicada.p90.toFixed(2)} / ${r.duplicada.max.toFixed(2)}   | ${r.top.join(' ; ')}\n${''.padEnd(15)} duplicada, CPU propia media por función: ${r.topDuplicada.join(' ; ')}`);
}
