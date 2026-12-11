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
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {startPostgres, USERS} from '../dev/pg.mjs';
import {startSupabaseApi} from '../dev/supabase-api.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const WORKER = path.resolve(arg('worker', path.join(root, 'worker/src/index.js')));
const REPS = Number(arg('reps', 7)), SIZES = arg('tamanos', '250000,500000,1000000,2000000,3000000,5000000,10000000').split(',').map(Number);
const TYPES = arg('tipos', 'image/jpeg,image/png').split(','), AS_JSON = process.argv.includes('--json'), DIRECT = process.argv.includes('--directo');
const PORT = Number(arg('puerto', 0)) || 54600 + 5 * Math.floor(Math.random() * 60);

/* ---------- Archivos sintéticos válidos: cabecera real de JPEG/PNG + datos incompresibles hasta el tamaño pedido ---------- */
function synth(type, size) {
  const body = crypto.randomBytes(size);
  if (type === 'image/jpeg') { body.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); body.set([0xff, 0xd9], size - 2); }
  else if (type === 'image/png') body.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  else if (type === 'application/pdf') body.set(Buffer.from('%PDF-1.7\n'));
  return body;
}
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
/* PDF válido de tamaño aproximado `bytes` (igual que tools/medir-validacion-pdf.mjs): catálogo, páginas y un flujo grande. */
function paddedPdf(bytes) {
  const head = Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1');
  const o1 = Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'), o2 = Buffer.from('2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n');
  const data = crypto.randomBytes(Math.max(0, bytes - 400));
  const o3 = Buffer.concat([Buffer.from(`3 0 obj\n<< /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream\nendobj\n')]);
  const offs = [head.length, head.length + o1.length, head.length + o1.length + o2.length], body = Buffer.concat([head, o1, o2, o3]);
  const xref = `xref\n0 4\n0000000000 65535 f \n${offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`;
  return Buffer.concat([body, Buffer.from(xref + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`)]);
}
/* Casos PDF: los de tests/fixtures/pdf (únicos por repetición agregando espacios finales, admitidos tras %%EOF) y
   generados de 1 MB y 2,5 MiB. */
const FIX = path.join(root, 'tests/fixtures/pdf');
const PDF_SIZES = arg('tamanos-pdf', '');
const PDF_CASES = PDF_SIZES ? PDF_SIZES.split(',').map(Number).map(n => [`generado ${n >= 1e6 ? (n / 1048576).toFixed(2) + ' MiB' : Math.round(n / 1000) + ' KB'}`, k => Buffer.concat([paddedPdf(n), Buffer.from(' '.repeat(k + 1))])])
  : [...fs.readdirSync(FIX).filter(f => f.endsWith('.pdf')).sort().map(f => [f, k => Buffer.concat([fs.readFileSync(path.join(FIX, f)), Buffer.from(' '.repeat(k + 1))])]),
  ['generado 1 MB', () => paddedPdf(1000000)], ['generado 2,5 MiB', () => paddedPdf(2621440 - 100)]];

/* ---------- R2 externo: verifica el SHA-256 declarado (como el binding real con la opción sha256) ---------- */
function startR2(port) {
  const store = new Map();
  const srv = http.createServer((req, res) => {
    const key = decodeURIComponent(req.url.slice(1));
    if (req.method === 'PUT') {
      const h = crypto.createHash('sha256'), parts = []; let n = 0;
      req.on('data', c => { h.update(c); parts.push(c); n += c.length; });
      req.on('end', () => {
        const got = h.digest('hex'), want = req.headers['x-sha256'];
        if (want && want !== got) { res.writeHead(400, {'content-type': 'application/json'}); return res.end(JSON.stringify({code: 10037, message: 'The SHA-256 checksum you specified did not match what we received.'})); }
        store.set(key, {bytes: Buffer.concat(parts), type: req.headers['x-type'] || '', sha: got});
        res.writeHead(200, {'content-type': 'application/json'}); res.end(JSON.stringify({key, size: n, sha256: got}));
      });
      return;
    }
    const o = store.get(key);
    if (!o) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': 'application/json', 'x-size': o.bytes.length, 'x-sha256': o.sha, 'x-type': o.type});
    res.end(req.method === 'HEAD' ? undefined : o.bytes);
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r({store, stop: () => new Promise(q => srv.close(q))})));
}
const R2_WRAPPER = `
const hexToBuf = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16)).buffer;
const obj = (key, j) => ({key, size: j.size, checksums: {sha256: hexToBuf(j.sha256)}, httpMetadata: {contentType: j.type || ''}});
class R2Remoto {
  constructor(env) { this.base = env.R2_URL; }
  async put(key, value, opts = {}) {
    const s = opts.sha256 == null ? '' : typeof opts.sha256 === 'string' ? opts.sha256 : [...new Uint8Array(opts.sha256)].map(b => b.toString(16).padStart(2, '0')).join('');
    const r = await fetch(this.base + encodeURIComponent(key), {method: 'PUT', body: value, headers: {'x-sha256': s, 'x-type': opts.httpMetadata?.contentType || ''}});
    const j = await r.json();
    if (!r.ok) throw new Error('put: ' + j.message + ' (' + j.code + ')');
    return obj(key, j);
  }
  async head(key) { const r = await fetch(this.base + encodeURIComponent(key), {method: 'HEAD'}); return r.ok ? obj(key, {size: Number(r.headers.get('x-size')), sha256: r.headers.get('x-sha256'), type: r.headers.get('x-type')}) : null; }
  async get(key) { const r = await fetch(this.base + encodeURIComponent(key)); if (!r.ok) return null; const o = obj(key, {size: Number(r.headers.get('x-size')), sha256: r.headers.get('x-sha256'), type: r.headers.get('x-type')}); o.body = r.body; return o; }
  async list() { return {objects: []}; }
}
export default function (env) { return new R2Remoto(env); }`;

/* ---------- Cliente CDP (inspector de workerd) ---------- */
async function profiler(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); const p = pend.get(m.id); if (p) { pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, {res, rej}); ws.send(JSON.stringify({id: i, method, params})); });
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', {interval: 50});
  return {
    async measure(fn) {
      await send('Profiler.start'); let out;
      try { out = await fn(); } finally { var {profile} = await send('Profiler.stop'); }
      const byId = new Map(profile.nodes.map(n => [n.id, n])); let cpu = 0; const self = new Map();
      for (let i = 0; i < profile.samples.length; i++) {
        const d = (profile.timeDeltas[i + 1] ?? 0) / 1000, n = byId.get(profile.samples[i]), name = n.callFrame.functionName || '(anónima)';
        if (name === '(idle)') continue;
        cpu += d; self.set(name, (self.get(name) || 0) + d);
      }
      return {out, cpu, top: [...self].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${v.toFixed(2)}`)};
    },
    close: () => ws.close(),
  };
}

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
    const nueva = [], reint = [], dup = []; let top;
    for (let k = 0; k < REPS; k++) {
      const b = make(k);
      const m1 = await prof.measure(async () => { const r = await put(tokA, b, type); const j = await r.json(); if (r.status !== 201 || j.existed) throw new Error(`nueva ${size}: ${r.status} ${JSON.stringify(j)}`); return j; });
      const m3 = await prof.measure(async () => { const r = await put(tokA, b, type); const j = await r.json(); if (!r.ok || !j.existed) throw new Error(`reintento ${size}: ${r.status} ${JSON.stringify(j)}`); return j; });
      const m2 = await prof.measure(async () => { const r = await put(tokB, b, type); const j = await r.json(); if (r.status !== 201 || !j.existed) throw new Error(`duplicada ${size}: ${r.status} ${JSON.stringify(j)}`); return j; });
      if (r2.store.get(`originales/${sha(b).slice(0, 2)}/${sha(b)}`)?.sha !== sha(b)) throw new Error('el objeto guardado no coincide con el original');
      nueva.push(m1.cpu); reint.push(m3.cpu); dup.push(m2.cpu); top = m1.top;
    }
    results.push({type, size, label, nueva: stats(nueva), reintento: stats(reint), duplicada: stats(dup), top});
  }
} finally { prof.close(); await mf.dispose(); await r2.stop(); await api.stop(); await db.stop(); }

if (AS_JSON) console.log(JSON.stringify({worker: path.relative(root, WORKER), reps: REPS, directo: DIRECT, results}, null, 1));
else {
  console.log(`Worker: ${path.relative(root, WORKER) || WORKER} · ${REPS} repeticiones · ${DIRECT ? 'socket directo' : 'vía Worker de entrada'} · CPU del aislamiento en ms (p50 / p90 / máx)`);
  for (const r of results) console.log(`${r.type.padEnd(15)} ${r.label.padEnd(26)} ${String(r.size).padStart(9)} B  nueva ${r.nueva.p50.toFixed(2)} / ${r.nueva.p90.toFixed(2)} / ${r.nueva.max.toFixed(2)}   reintento ${r.reintento.p50.toFixed(2)} / ${r.reintento.p90.toFixed(2)} / ${r.reintento.max.toFixed(2)}   duplicada ${r.duplicada.p50.toFixed(2)} / ${r.duplicada.p90.toFixed(2)} / ${r.duplicada.max.toFixed(2)}   | ${r.top.join(' ; ')}`);
}
