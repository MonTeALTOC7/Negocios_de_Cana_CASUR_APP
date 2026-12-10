#!/usr/bin/env node
/* 1.5.4 · Medición REAL de CPU de PUT /v1/blobs/:sha en el Worker QA (guía: CPU_WORKER_WORK.md § 3.7).
   Dos modos, sin dependencias:

   1) cargar: sube fotos SINTÉTICAS (cabecera JPEG/PNG real + bytes aleatorios) al Worker QA y anota, por petición, el
      estado HTTP, la ruta usada (cabecera X-Visitas-Carga), el Ray ID y el tiempo transcurrido. NO mide CPU: la CPU la da
      `wrangler tail` (cpuTime). Cada URL lleva `?m=<caso>` para unir sin ambigüedad con el tail (el Worker ignora la
      consulta). Los tokens se leen SOLO de variables de entorno y nunca se escriben en la salida.
        VISITAS_TECNICO_TOKEN=... [VISITAS_TECNICO2_TOKEN=...] node tools/medir-carga-qa.mjs cargar \
          --url=https://casur-visitas-14-qa.<cuenta>.workers.dev --tamanos=1000000,3000000,5000000 --tipos=image/jpeg,image/png \
          --reps=30 [--pausa=400] [--salida=cargas-qa.jsonl] [--probar-alterado] [--confirmar]
      Fases por archivo: «nuevo» (técnico 1), «reintento» (el mismo técnico repite: ruta existente, idempotente) y, si hay
      VISITAS_TECNICO2_TOKEN, «duplicado» (otro técnico sube los mismos bytes: deduplicación con verificación y claim).
      Sin --confirmar solo muestra el plan y el almacenamiento que ocupará en R2 QA (los archivos quedan guardados y
      cuentan en la cuota del técnico: no se borran). Solo acepta hosts cuyo nombre contenga «-qa».
      --probar-alterado: antes de medir, comprueba en el R2 REAL que la verificación SHA-256 del lado de R2 está activa:
      envía 1 MB con la suma de OTROS bytes del mismo tamaño (debe dar 422 SHA y HEAD 404) y luego los bytes correctos
      con esa misma suma (debe dar 201 «flujo»: la reserva se reutiliza, no queda pendiente). Si falla, detiene todo.

   2) resumir: lee la salida de `npx wrangler tail <worker> --format json` (objetos JSON concatenados) y agrupa por
      método, ruta y caso: n, CPU P50 / P99 / máx, wall P50, resultados distintos de «ok» y «exceededCpu».
        node tools/medir-carga-qa.mjs resumir --tail=tail-carga.jsonl [--json]
      Veredicto por grupo PUT: CUMPLE si máx < 10 ms, P99 < 8 ms y 0 exceededCpu; con menos de 100 muestras el P99 es
      prácticamente el máximo y se marca «P99 no estimable». */
import crypto from 'node:crypto';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

export function synth(type, size) {
  const body = crypto.randomBytes(size);
  if (type === 'image/jpeg') { body.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); body.set([0xff, 0xd9], size - 2); }
  else if (type === 'image/png') body.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  else throw new Error(`Tipo no admitido para carga sintética: ${type}`);
  return body;
}

export function hostQa(url) {
  let u; try { u = new URL(url); } catch { throw new Error('URL inválida'); }
  if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') throw new Error('Se requiere https');
  if (!/-qa\b|-qa\./i.test(u.hostname) && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost')
    throw new Error(`Host rechazado: ${u.hostname}. Esta herramienta solo sube archivos sintéticos a un Worker QA (nombre con «-qa»).`);
  return u.origin;
}

const tag = (type, size) => `${type === 'image/png' ? 'png' : 'jpg'}-${size >= 1e6 ? (size / 1e6) + 'M' : (size / 1e3) + 'K'}`;

/* ---------- Lectura del tail: objetos JSON concatenados (con o sin saltos de línea, con o sin formato) ---------- */
export function parseConcatenated(text) {
  const out = []; let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') { if (depth++ === 0) start = i; }
    else if (c === '}' && depth > 0 && --depth === 0) { try { out.push(JSON.parse(text.slice(start, i + 1))); } catch { /* línea ajena */ } }
  }
  return out;
}

export const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]; };

export function summarize(events) {
  const groups = new Map();
  for (const e of events) {
    const req = e?.event?.request; if (!req?.url) continue;
    let u; try { u = new URL(req.url); } catch { continue; }
    const route = u.pathname.replace(/[0-9a-f]{64}/, ':sha');
    const caso = (u.searchParams.get('m') || '').replace(/-r\d+$/, '');
    const k = `${req.method} ${route}${caso ? ` [${caso}]` : ''}`;
    const g = groups.get(k) || {grupo: k, metodo: req.method, cpu: [], wall: [], noOk: 0, exceededCpu: 0, estados: {}};
    if (typeof e.cpuTime === 'number') g.cpu.push(e.cpuTime);
    if (typeof e.wallTime === 'number') g.wall.push(e.wallTime);
    if (e.outcome !== 'ok') g.noOk++;
    if (e.outcome === 'exceededCpu') g.exceededCpu++;
    const st = e?.event?.response?.status; if (st) g.estados[st] = (g.estados[st] || 0) + 1;
    groups.set(k, g);
  }
  return [...groups.values()].sort((a, b) => a.grupo.localeCompare(b.grupo)).map(g => {
    const r = {grupo: g.grupo, n: g.cpu.length, cpuP50: pct(g.cpu, 50), cpuP99: pct(g.cpu, 99), cpuMax: g.cpu.length ? Math.max(...g.cpu) : null,
      wallP50: pct(g.wall, 50), noOk: g.noOk, exceededCpu: g.exceededCpu, estados: g.estados};
    if (g.metodo === 'PUT') {
      const ok = r.n > 0 && r.cpuMax < 10 && r.cpuP99 < 8 && r.exceededCpu === 0;
      r.veredicto = r.n === 0 ? 'SIN DATOS DE CPU' : ok ? (r.n < 100 ? 'CUMPLE (P99 no estimable, n<100)' : 'CUMPLE') : 'NO CUMPLE';
    }
    return r;
  });
}

async function cargar() {
  const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=') || d;
  const origin = hostQa(arg('url', process.env.VISITAS_WORKER_URL || ''));
  const sizes = arg('tamanos', '1000000,3000000,5000000').split(',').map(Number), types = arg('tipos', 'image/jpeg,image/png').split(',');
  const reps = Number(arg('reps', 30)), pause = Number(arg('pausa', 400)), outFile = arg('salida', 'cargas-qa.jsonl');
  const t1 = process.env.VISITAS_TECNICO_TOKEN, t2 = process.env.VISITAS_TECNICO2_TOKEN;
  if (!t1) throw new Error('Falta VISITAS_TECNICO_TOKEN (token de un técnico de QA, en variable de entorno).');
  const total = sizes.reduce((s, n) => s + n, 0) * types.length * reps;
  console.log(`Plan: ${types.join(', ')} × ${sizes.join(', ')} bytes × ${reps} repeticiones → ${sizes.length * types.length * reps} archivos nuevos, ` +
    `${(total / 1e6).toFixed(0)} MB en R2 QA (quedan guardados y cuentan en la cuota del técnico 1). Fases: nuevo, reintento${t2 ? ', duplicado (técnico 2)' : ''}.`);
  if (!process.argv.includes('--confirmar')) { console.log('Sin --confirmar no se sube nada.'); return; }
  const out = fs.createWriteStream(outFile, {flags: 'a'});
  const put = async (token, bytes, sha, type, m) => {
    const t0 = performance.now();
    const r = await fetch(`${origin}/v1/blobs/${sha}?m=${encodeURIComponent(m)}`, {method: 'PUT', headers: {Authorization: `Bearer ${token}`, 'Content-Type': type}, body: bytes});
    await r.arrayBuffer();
    return {status: r.status, carga: r.headers.get('x-visitas-carga'), ray: r.headers.get('cf-ray'), ms: Math.round(performance.now() - t0)};
  };
  if (process.argv.includes('--probar-alterado')) {
    const good = synth('image/jpeg', 1000000), bad = synth('image/jpeg', 1000000), h = crypto.createHash('sha256').update(good).digest('hex');
    const a = await put(t1, bad, h, 'image/jpeg', 'alterado-r1');
    const head = await fetch(`${origin}/v1/blobs/${h}`, {method: 'HEAD', headers: {Authorization: `Bearer ${t1}`}});
    const b = await put(t1, good, h, 'image/jpeg', 'alterado-corregido-r1');
    const ok = a.status === 422 && head.status === 404 && b.status === 201 && b.carga === 'flujo';
    for (const [fase, r] of [['alterado', a], ['alterado-corregido', b]]) out.write(JSON.stringify({t: new Date().toISOString(), caso: `${fase}-r1`, tipo: 'image/jpeg', bytes: 1000000, rep: 1, fase, ...r}) + '\n');
    console.log(`${ok ? 'OK   ' : 'FALLO'} verificación SHA-256 en R2: alterado ${a.status} (esperado 422), HEAD ${head.status} (404), corregido ${b.status} ${b.carga || '-'} (201 flujo)`);
    if (!ok) { console.error('Detenido: R2 no rechazó contenido alterado como se esperaba. NO medir ni liberar; avise a Claude.'); out.end(); process.exitCode = 1; return; }
  }
  for (let rep = 1; rep <= reps; rep++) for (const type of types) for (const size of sizes) {
    const bytes = synth(type, size), sha = crypto.createHash('sha256').update(bytes).digest('hex'), base = tag(type, size);
    const phases = [['nuevo', t1], ['reintento', t1], ...(t2 ? [['duplicado', t2]] : [])];
    for (const [fase, token] of phases) {
      const m = `${base}-${fase}-r${rep}`, r = await put(token, bytes, sha, type, m);
      const row = {t: new Date().toISOString(), caso: m, tipo: type, bytes: size, rep, fase, ...r};
      out.write(JSON.stringify(row) + '\n');
      console.log(`${r.status} ${String(r.carga || '-').padEnd(18)} ${String(r.ms).padStart(6)} ms  ${m}  ray=${r.ray || '-'}`);
      if (r.status >= 500 || r.status === 401) { console.error('Detenido: el Worker respondió', r.status, '(revise el tail).'); out.end(); process.exitCode = 1; return; }
      if (pause) await new Promise(q => setTimeout(q, pause));
    }
  }
  out.end(); console.log(`Listo: ${outFile}. Resuma con: node tools/medir-carga-qa.mjs resumir --tail=<archivo del tail>`);
}

function resumir() {
  const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=') || d;
  const file = arg('tail'); if (!file) throw new Error('Falta --tail=<salida de wrangler tail --format json>');
  const rows = summarize(parseConcatenated(fs.readFileSync(file, 'utf8')));
  if (process.argv.includes('--json')) return console.log(JSON.stringify(rows, null, 2));
  const f = v => v == null ? '—' : String(Math.round(v * 10) / 10);
  console.log('| grupo | n | CPU P50 | CPU P99 | CPU máx | wall P50 | ≠ok | exceededCpu | estados | veredicto |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.grupo} | ${r.n} | ${f(r.cpuP50)} | ${f(r.cpuP99)} | ${f(r.cpuMax)} | ${f(r.wallP50)} | ${r.noOk} | ${r.exceededCpu} | ${Object.entries(r.estados).map(([k, v]) => `${k}×${v}`).join(' ')} | ${r.veredicto || ''} |`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const mode = process.argv[2];
  Promise.resolve(mode === 'cargar' ? cargar() : mode === 'resumir' ? resumir() : (() => { throw new Error('Modo: cargar | resumir'); })())
    .catch(e => { console.error(e.message); process.exit(1); });
}
