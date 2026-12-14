#!/usr/bin/env node
/* 1.5.4–1.5.6 · Medición REAL de CPU de PUT /v1/blobs/:sha en el Worker QA (guía: CPU_WORKER_WORK.md § 3.7 a § 3.9).
   Cinco modos, sin dependencias. Desde 1.5.6 cada fila guarda también la cabecera X-Visitas-Aislamiento (aislamiento,
   orden de la solicitud en él y primeros usos; § 3.9).

   1) cargar: sube fotos SINTÉTICAS (cabecera JPEG/PNG real + bytes aleatorios) al Worker QA y anota, por petición, el
      estado HTTP, la ruta usada (cabecera X-Visitas-Carga), el Ray ID y el tiempo transcurrido. NO mide CPU: la CPU la da
      `wrangler tail` (cpuTime). Cada URL lleva `?m=<caso>` para unir sin ambigüedad con el tail (el Worker ignora la
      consulta). Los tokens se leen SOLO de variables de entorno y nunca se escriben en la salida.
        VISITAS_TECNICO_TOKEN=... [VISITAS_TECNICO2_TOKEN=...] node tools/medir-carga-qa.mjs cargar \
          --url=https://casur-visitas-14-qa.<cuenta>.workers.dev --tamanos=1000000,3000000,5000000 --tipos=image/jpeg,image/png \
          --reps=30 [--pausa=400] [--salida=cargas-qa.jsonl] [--semilla=TEXTO] [--probar-alterado] [--confirmar]
      Fases por archivo: «nuevo» (técnico 1), «reintento» (el mismo técnico repite: desde 1.5.5 se confirma sin verificar
      los bytes, 200 «poseido») y, si hay VISITAS_TECNICO2_TOKEN, «duplicado» (otro técnico sube los mismos bytes:
      deduplicación con verificación completa y claim). Cada fila guarda el SHA-256. Con --semilla los bytes son
      REPRODUCIBLES (AES-256-CTR sobre semilla|tipo|tamaño|repetición): el modo «reutilizar» puede regenerarlos después
      sin volver a subir nada nuevo. Guarde la semilla junto con la salida (no es un secreto).
      Sin --confirmar solo muestra el plan y el almacenamiento que ocupará en R2 QA (los archivos quedan guardados y
      cuentan en la cuota del técnico: no se borran). Solo acepta hosts cuyo nombre contenga «-qa».
      --probar-alterado: antes de medir, comprueba en el R2 REAL que la verificación SHA-256 del lado de R2 está activa:
      envía 1 MB con la suma de OTROS bytes del mismo tamaño (debe dar 422 SHA y HEAD 404) y luego los bytes correctos
      con esa misma suma (debe dar 201 «flujo»: la reserva se reutiliza, no queda pendiente). Si falla, detiene todo.

   2) reutilizar: mide sobre originales YA REGISTRADOS, sin crear archivos nuevos en R2. Fuente de los archivos:
      --semilla (+ los mismos --tamanos, --tipos y --reps de la carga original) o --lista=<JSONL de «cargar» con sha, o
      TSV «sha tamaño tipo»>. Fases por archivo (todas con ?m=<caso>):
        «head»       técnico 1, HEAD: es lo que hace la PWA antes de subir (reintento real: no vuelve a subir si da 200).
        «reintento»  técnico 1, PUT: confirmación del poseedor (1.5.5: 200 «poseido», no verifica bytes; cuerpo de
                     relleno con la firma del tipo y el tamaño exacto, salvo que haya semilla).
        «duplicado»  VISITAS_TECNICO2_TOKEN, PUT con los bytes REALES (regenerados con la semilla, o descargados con el
                     técnico 1: una lectura clase B): verificación completa + claim. Solo la primera vez por usuario y
                     archivo: si el técnico 2 ya lo posee (HEAD 200) la fase se anota «duplicado-omitido».
        VISITAS_TECNICO2_TOKEN=... VISITAS_TECNICO_TOKEN=... node tools/medir-carga-qa.mjs reutilizar --url=... \
          --lista=cargas-qa.jsonl [--fases=head,reintento,duplicado] [--max=60] [--pausa=400] [--salida=reutilizar-qa.jsonl] [--confirmar]

   3) generar: escribe archivos sintéticos reproducibles en una carpeta, con un manifiesto (sha, tamaño, tipo, archivo),
      para pruebas con curl (por ejemplo, la conciliación con objeto presente de § 3.8). No sube nada.
        node tools/medir-carga-qa.mjs generar --semilla=TEXTO --tamanos=2000000 --tipos=image/jpeg --reps=5 --dir=pendientes-qa

   4) resumir: lee la salida de `npx wrangler tail <worker> --format json` (objetos JSON concatenados) y agrupa por
      método, ruta y caso: n, CPU P50 / P99 / máx, wall P50, resultados distintos de «ok» y «exceededCpu».
        node tools/medir-carga-qa.mjs resumir --tail=tail-carga.jsonl [--json]
      Veredicto por grupo PUT: CUMPLE si máx < 10 ms, P99 < 8 ms y 0 exceededCpu; con menos de 100 muestras el P99 es
      prácticamente el máximo y se marca «P99 no estimable».

   5) arranque (1.5.6, § 3.9): secuencia corta y ORDENADA para separar el arranque en frío del primer uso de cada pieza.
      Pasos: «quota» (GET /v1/quota: sesión + 1 RPC), «head» (HEAD de un SHA inexistente: 404, sin R2), «foto» (foto
      sintética NUEVA de --foto-bytes) y «pdf» (variante NUEVA del PDF de --pdf: el mismo archivo con una cola única de
      espacios tras %%EOF, que la validación admite; contenido y legibilidad idénticos; sin --pdf, PDF sintético de
      18 618 bytes). Cada fila anota la cabecera X-Visitas-Aislamiento y la clasificación del paso: «frio» (primera
      solicitud /v1 del aislamiento), «primer-pdf» (primera validación de PDF del aislamiento ya activo), «posterior»,
      u «otro-aislamiento» (la secuencia cambió de aislamiento: ese paso no es comparable). La CPU se une por Ray ID o
      ?m= con `wrangler tail`. Crea objetos NUEVOS en R2 QA (pequeños; se informa el total) y cuentan en la cuota.
        VISITAS_TECNICO_TOKEN=... node tools/medir-carga-qa.mjs arranque --url=... --secuencia=quota,foto,pdf,pdf,pdf \
          [--pdf=digital.pdf] [--foto-bytes=1000000] [--etiqueta=v1] [--salida=arranque-qa.jsonl] [--confirmar] */
import crypto from 'node:crypto';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

export function synth(type, size, seed = null, rep = 0) {
  const body = seed == null ? crypto.randomBytes(size) : (() => {   // reproducible: flujo AES-256-CTR de la semilla
    const key = crypto.createHash('sha256').update(`${seed}|${type}|${size}|${rep}`).digest();
    return crypto.createCipheriv('aes-256-ctr', key, Buffer.alloc(16)).update(Buffer.alloc(size));
  })();
  if (type === 'image/jpeg') { body.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); body.set([0xff, 0xd9], size - 2); }
  else if (type === 'image/png') body.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  else if (type === 'application/pdf') return pdfOf(body, size);
  else throw new Error(`Tipo no admitido para carga sintética: ${type}`);
  return body;
}
/* PDF estructuralmente válido (catálogo, páginas, un flujo de datos y tabla xref) de EXACTAMENTE `size` bytes, como
   tools/perfilar-carga.mjs: pasa la validación 1.5.2. Solo para la comprobación controlada de documentos en QA. */
function pdfOf(fill, size) {
  const build = n => {
    const head = Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1');
    const o1 = Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'), o2 = Buffer.from('2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n');
    const o3 = Buffer.concat([Buffer.from(`3 0 obj\n<< /Length ${n} >>\nstream\n`), fill.subarray(0, n), Buffer.from('\nendstream\nendobj\n')]);
    const offs = [head.length, head.length + o1.length, head.length + o1.length + o2.length], body = Buffer.concat([head, o1, o2, o3]);
    const xref = `xref\n0 4\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}`;
    return Buffer.concat([body, Buffer.from(xref + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`)]);
  };
  let n = Math.max(0, size - 400), out = build(n);
  for (let i = 0; i < 4 && out.length !== size; i++) { n = Math.max(0, n + size - out.length); out = build(n); }
  if (out.length !== size) throw new Error(`No se pudo generar un PDF de ${size} bytes`);
  return out;
}

export function hostQa(url) {
  let u; try { u = new URL(url); } catch { throw new Error('URL inválida'); }
  if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') throw new Error('Se requiere https');
  if (!/-qa\b|-qa\./i.test(u.hostname) && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost')
    throw new Error(`Host rechazado: ${u.hostname}. Esta herramienta solo sube archivos sintéticos a un Worker QA (nombre con «-qa»).`);
  return u.origin;
}

const tag = (type, size) => `${{'image/png': 'png', 'application/pdf': 'pdf'}[type] || 'jpg'}-${size >= 1e6 ? (size / 1e6) + 'M' : (size / 1e3) + 'K'}`;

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
  const reps = Number(arg('reps', 30)), pause = Number(arg('pausa', 400)), outFile = arg('salida', 'cargas-qa.jsonl'), seed = arg('semilla', null);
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
    return {status: r.status, carga: r.headers.get('x-visitas-carga'), ray: r.headers.get('cf-ray'), aislamiento: r.headers.get('x-visitas-aislamiento'), ms: Math.round(performance.now() - t0)};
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
    const bytes = synth(type, size, seed, rep), sha = crypto.createHash('sha256').update(bytes).digest('hex'), base = tag(type, size);
    const phases = [['nuevo', t1], ['reintento', t1], ...(t2 ? [['duplicado', t2]] : [])];
    for (const [fase, token] of phases) {
      const m = `${base}-${fase}-r${rep}`, r = await put(token, bytes, sha, type, m);
      const row = {t: new Date().toISOString(), caso: m, sha, tipo: type, bytes: size, rep, fase, ...r};
      out.write(JSON.stringify(row) + '\n');
      console.log(`${r.status} ${String(r.carga || '-').padEnd(18)} ${String(r.ms).padStart(6)} ms  ${m}  ray=${r.ray || '-'}`);
      if (r.status >= 500 || r.status === 401) { console.error('Detenido: el Worker respondió', r.status, '(revise el tail).'); out.end(); process.exitCode = 1; return; }
      if (pause) await new Promise(q => setTimeout(q, pause));
    }
  }
  out.end(); console.log(`Listo: ${outFile}. Resuma con: node tools/medir-carga-qa.mjs resumir --tail=<archivo del tail>`);
}

const argOf = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=') || d;
const shaOf = b => crypto.createHash('sha256').update(b).digest('hex');

/* Archivos ya registrados: por semilla (se regeneran) o por lista (JSONL de «cargar» con sha, o TSV sha tamaño tipo). */
export function loadFiles({lista, semilla, tamanos, tipos, reps}) {
  if (lista) {
    const seen = new Set(), out = [];
    for (const line of fs.readFileSync(lista, 'utf8').split('\n').map(l => l.trim()).filter(Boolean)) {
      let f;
      if (line.startsWith('{')) { const j = JSON.parse(line); if (!j.sha || j.fase !== 'nuevo' || j.status !== 201) continue; f = {sha: j.sha, size: j.bytes, type: j.tipo, label: tag(j.tipo, j.bytes)}; }
      else { const [sha, size, type] = line.split(/\s+/); f = {sha, size: Number(size), type, label: tag(type, Number(size))}; }
      if (!/^[0-9a-f]{64}$/.test(f.sha) || !(f.size > 0) || !['image/jpeg', 'image/png', 'application/pdf'].includes(f.type) || seen.has(f.sha)) continue;
      seen.add(f.sha); out.push(f);
    }
    return out;
  }
  if (!semilla) throw new Error('Indique --lista=<archivo> o --semilla=<texto> (con los mismos --tamanos, --tipos y --reps de la carga)');
  const out = [];
  for (let rep = 1; rep <= reps; rep++) for (const type of tipos) for (const size of tamanos) {
    const bytes = synth(type, size, semilla, rep); out.push({sha: shaOf(bytes), size, type, label: tag(type, size), bytes});
  }
  return out;
}
/* Relleno del tamaño exacto con la firma del tipo: el poseedor se confirma sin verificar el cuerpo (1.5.5). */
const filler = (type, size) => { if (type === 'application/pdf') return pdfOf(Buffer.alloc(size), size); const b = Buffer.alloc(size); if (type === 'image/jpeg') { b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); b.set([0xff, 0xd9], size - 2); } else b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); return b; };

async function reutilizar() {
  const origin = hostQa(argOf('url', process.env.VISITAS_WORKER_URL || ''));
  const t1 = process.env.VISITAS_TECNICO_TOKEN, t2 = process.env.VISITAS_TECNICO2_TOKEN;
  if (!t1) throw new Error('Falta VISITAS_TECNICO_TOKEN (técnico que POSEE los archivos: el que los cargó).');
  const fases = argOf('fases', 'head,reintento,duplicado').split(','), pause = Number(argOf('pausa', 400)), outFile = argOf('salida', 'reutilizar-qa.jsonl');
  if (fases.includes('duplicado') && !t2) throw new Error('La fase «duplicado» requiere VISITAS_TECNICO2_TOKEN (otro técnico de QA).');
  const files = loadFiles({lista: argOf('lista', null), semilla: argOf('semilla', null), tamanos: argOf('tamanos', '1000000,3000000,5000000').split(',').map(Number),
    tipos: argOf('tipos', 'image/jpeg,image/png').split(','), reps: Number(argOf('reps', 30))}).slice(0, Number(argOf('max', 1e9)));
  console.log(`Plan: ${files.length} originales ya registrados × fases ${fases.join(', ')}. No se crea ningún archivo nuevo en R2` +
    `${fases.includes('duplicado') ? '; «duplicado» acredita al técnico 2 (posesión «duplicado») y, sin semilla, descarga cada original una vez (lectura clase B)' : ''}.`);
  if (!process.argv.includes('--confirmar')) { console.log('Sin --confirmar no se envía nada.'); return; }
  const out = fs.createWriteStream(outFile, {flags: 'a'}), counts = {};
  const req = async (token, method, f, m, body) => {
    const t0 = performance.now();
    const r = await fetch(`${origin}/v1/blobs/${f.sha}?m=${encodeURIComponent(m)}`, {method, headers: {Authorization: `Bearer ${token}`, ...(body ? {'Content-Type': f.type} : {})}, body});
    await r.arrayBuffer();
    return {status: r.status, carga: r.headers.get('x-visitas-carga'), ray: r.headers.get('cf-ray'), aislamiento: r.headers.get('x-visitas-aislamiento'), ms: Math.round(performance.now() - t0)};
  };
  const write = (f, fase, rep, r) => {
    counts[f.label] = counts[f.label] || 0;
    const row = {t: new Date().toISOString(), caso: `${f.label}-${fase}-r${rep}`, sha: f.sha, tipo: f.type, bytes: f.size, rep, fase, ...r};
    out.write(JSON.stringify(row) + '\n');
    console.log(`${r.status} ${String(r.carga || '-').padEnd(18)} ${String(r.ms).padStart(6)} ms  ${row.caso}  ray=${r.ray || '-'}`);
  };
  for (const f of files) {
    const rep = counts[f.label] = (counts[f.label] || 0) + 1;
    for (const fase of fases) {
      let r;
      if (fase === 'head') r = await req(t1, 'HEAD', f, `${f.label}-head-r${rep}`);
      else if (fase === 'reintento') r = await req(t1, 'PUT', f, `${f.label}-reintento-r${rep}`, f.bytes || filler(f.type, f.size));
      else if (fase === 'duplicado') {
        const h2 = await fetch(`${origin}/v1/blobs/${f.sha}`, {method: 'HEAD', headers: {Authorization: `Bearer ${t2}`}});
        if (h2.status === 200) { write(f, 'duplicado-omitido', rep, {status: 0, carga: 'ya-poseido', ray: null, ms: 0}); continue; }
        let bytes = f.bytes;
        if (!bytes) {
          const g = await fetch(`${origin}/v1/blobs/${f.sha}`, {headers: {Authorization: `Bearer ${t1}`}});
          bytes = Buffer.from(await g.arrayBuffer());
          if (g.status !== 200 || shaOf(bytes) !== f.sha) { console.error(`No se pudo descargar ${f.sha} (${g.status}); se omite.`); continue; }
        }
        r = await req(t2, 'PUT', f, `${f.label}-duplicado-r${rep}`, bytes);
      } else throw new Error(`Fase desconocida: ${fase}`);
      write(f, fase, rep, r);
      if (r.status >= 500 || r.status === 401) { console.error('Detenido: el Worker respondió', r.status, '(revise el tail).'); out.end(); process.exitCode = 1; return; }
      if (pause) await new Promise(q => setTimeout(q, pause));
    }
  }
  out.end(); console.log(`Listo: ${outFile}. Resuma con: node tools/medir-carga-qa.mjs resumir --tail=<archivo del tail>`);
}

/* 1.5.6 · Variante única de un PDF real: cola de espacios y saltos tras %%EOF (admitida por la validación: «solo
   espacios después»), que codifica (corrida, k) en binario. Los bytes del documento no cambian. */
export function pdfVariant(base, k, run = 0) {
  const n = BigInt(run) * 4096n + BigInt(k); let bits = '';
  for (let i = 0n; i < 64n; i++) bits += (n >> i) & 1n ? '\n' : ' ';
  return Buffer.concat([base, Buffer.from(bits + '\n')]);
}
export function parseAislamiento(h) {
  const m = /^id=([0-9a-f]{8});n=(\d+);pdf=(\d+);jwks=(\d+);claves=(\d+);sesiones=(\d+)$/.exec(h || '');
  return m ? {id: m[1], n: +m[2], pdf: +m[3], jwks: +m[4], claves: +m[5], sesiones: +m[6]} : null;
}
/* Clasifica cada paso por su cabecera: frío, primer PDF de un aislamiento activo, posterior u otro aislamiento. */
export function clasificarArranque(rows) {
  let id = null;
  return rows.map(r => {
    const a = parseAislamiento(r.aislamiento); if (!a) return {...r, clase: 'sin-cabecera'};
    const cambio = id !== null && a.id !== id; id = a.id;
    const clase = cambio ? 'otro-aislamiento' : a.n === 1 ? 'frio' : r.paso === 'pdf' && a.pdf === 1 ? 'primer-pdf' : 'posterior';
    return {...r, clase};
  });
}

async function arranque() {
  const origin = hostQa(argOf('url', process.env.VISITAS_WORKER_URL || ''));
  const t1 = process.env.VISITAS_TECNICO_TOKEN; if (!t1) throw new Error('Falta VISITAS_TECNICO_TOKEN (técnico de QA).');
  const pasos = argOf('secuencia', 'quota,foto,pdf,pdf,pdf').split(','), fotoBytes = Number(argOf('foto-bytes', 1000000)), etiqueta = argOf('etiqueta', 'v1');
  for (const p of pasos) if (!['quota', 'head', 'foto', 'pdf'].includes(p)) throw new Error(`Paso desconocido: ${p} (quota | head | foto | pdf)`);
  const pdfFile = argOf('pdf', null), base = pdfFile ? fs.readFileSync(pdfFile) : synth('application/pdf', 18618, 'arranque-qa', 0), outFile = argOf('salida', 'arranque-qa.jsonl');
  const run = crypto.randomInt(1, 2 ** 40), nuevos = pasos.filter(p => p === 'foto').length * fotoBytes + pasos.filter(p => p === 'pdf').length * (base.length + 65);
  console.log(`Plan: ${pasos.join(' → ')} (etiqueta ${etiqueta}). Objetos nuevos en R2 QA: ${pasos.filter(p => p === 'foto' || p === 'pdf').length}, ` +
    `${(nuevos / 1e6).toFixed(2)} MB (quedan guardados y cuentan en la cuota). Para medir el frío, ejecútelo justo después de desplegar.`);
  if (!process.argv.includes('--confirmar')) { console.log('Sin --confirmar no se envía nada.'); return; }
  const out = fs.createWriteStream(outFile, {flags: 'a'}), rows = [];
  for (const [i, paso] of pasos.entries()) {
    const m = `arranque-${etiqueta}-${i + 1}-${paso}`;
    let method = 'PUT', sha = shaOf(crypto.randomBytes(32)), body, type;
    if (paso === 'quota') method = 'GET';
    else if (paso === 'head') method = 'HEAD';
    else if (paso === 'foto') { body = synth('image/jpeg', fotoBytes); type = 'image/jpeg'; sha = shaOf(body); }
    else { body = pdfVariant(base, i, run); type = 'application/pdf'; sha = shaOf(body); }
    const t0 = performance.now(), path = paso === 'quota' ? '/v1/quota' : `/v1/blobs/${sha}`;
    const r = await fetch(`${origin}${path}?m=${encodeURIComponent(m)}`, {method, headers: {Authorization: `Bearer ${t1}`, ...(type ? {'Content-Type': type} : {})}, body});
    await r.arrayBuffer();
    rows.push({t: new Date().toISOString(), caso: m, paso, orden: i + 1, ...(body ? {sha, bytes: body.length} : {}), status: r.status, carga: r.headers.get('x-visitas-carga'),
      ray: r.headers.get('cf-ray'), aislamiento: r.headers.get('x-visitas-aislamiento'), ms: Math.round(performance.now() - t0)});
    if (r.status >= 500 || r.status === 401) { console.error('Detenido: el Worker respondió', r.status); break; }
  }
  for (const row of clasificarArranque(rows)) {
    out.write(JSON.stringify(row) + '\n');
    console.log(`${row.orden}. ${row.paso.padEnd(5)} ${row.status} ${String(row.carga || '-').padEnd(10)} ${String(row.ms).padStart(5)} ms  ${row.clase.padEnd(16)} ${row.aislamiento || '-'}  ray=${row.ray || '-'}`);
  }
  out.end(); if (rows.some(r => r.status >= 500 || r.status === 401)) process.exitCode = 1;
  console.log(`Listo: ${outFile}. CPU por paso: una con wrangler tail por Ray ID o por ?m=${'arranque-' + etiqueta}-*.`);
}

function generar() {
  const seed = argOf('semilla', null), dir = argOf('dir', null);
  if (!seed || !dir) throw new Error('generar requiere --semilla y --dir');
  const tamanos = argOf('tamanos', '2000000').split(',').map(Number), tipos = argOf('tipos', 'image/jpeg').split(','), reps = Number(argOf('reps', 5));
  fs.mkdirSync(dir, {recursive: true});
  const lines = [];
  for (let rep = 1; rep <= reps; rep++) for (const type of tipos) for (const size of tamanos) {
    const bytes = synth(type, size, seed, rep), sha = shaOf(bytes), name = `${tag(type, size)}-r${rep}.${{'image/png': 'png', 'application/pdf': 'pdf'}[type] || 'jpg'}`;
    fs.writeFileSync(`${dir}/${name}`, bytes); lines.push(`${sha}\t${size}\t${type}\t${name}`);
  }
  fs.writeFileSync(`${dir}/manifiesto.tsv`, lines.join('\n') + '\n');
  console.log(`${lines.length} archivos en ${dir} (manifiesto.tsv: sha, tamaño, tipo, archivo). No se subió nada.`);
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
  const modes = {cargar, reutilizar, generar, resumir, arranque};
  Promise.resolve(modes[mode] ? modes[mode]() : (() => { throw new Error('Modo: cargar | reutilizar | generar | resumir | arranque'); })())
    .catch(e => { console.error(e.message); process.exit(1); });
}
