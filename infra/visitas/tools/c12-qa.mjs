#!/usr/bin/env node
/* 1.5.6 · Prueba C12 DETERMINISTA: conciliación real con originales presentes en R2 (CPU_WORKER_WORK.md § 3.10).
   Usa el arnés QA separado (infra/visitas/qa/c12) para dejar reservas pendientes con el original completo en R2 y sin
   registro, y luego SOLO el Worker operativo: conciliación (/v1/admin/reconcile), reintento normal del técnico, HEAD,
   descarga y cuota. No escribe en la base ni simula resultados. Los tokens y el secreto del arnés se leen de variables de
   entorno y NUNCA se escriben en el archivo de estado ni en la salida. Solo hosts QA (nombre con «-qa») o locales.

   Variables: VISITAS_TECNICO_TOKEN (técnico SINTÉTICO listado en QA_C12_USERS) · VISITAS_ADMIN_TOKEN (administrador
   SINTÉTICO de QA, nunca la cuenta personal) · QA_C12_SECRET (el secreto del arnés).

   1) preparar   node tools/c12-qa.mjs preparar --arnes=https://casur-visitas-c12-qa.<cuenta>.workers.dev \
                   --url=https://casur-visitas-14-qa.<cuenta>.workers.dev --escenario=lote3|lote5|mixto|suma|tamano \
                   --ejecucion=c12-AAAAMMDD-1 --confirmar
                 Guarda c12-<ejecucion>.json: elementos (escenario, tamaño, SHA), vencimiento y la cuota ANTES.
   2) conciliar  node tools/c12-qa.mjs conciliar --url=... --estado=c12-<ejecucion>.json --lote=3|5 [--esperar]
                 Exige que haya vencido el plazo (con --esperar, espera). Una llamada POST /v1/admin/reconcile?limit=<lote>
                 por invocación; compara cada resultado con lo esperado (presente → registered, ausente → released,
                 suma/tamaño incorrectos → mismatch) e informa los pendientes ajenos a la prueba. Repetirla es el
                 «reintento de conciliación»: no debe registrar ni contar nada dos veces.
   3) recuperar  node tools/c12-qa.mjs recuperar --url=... --estado=...
                 Para los «mismatch»: el técnico vuelve a subir el contenido CORRECTO por el Worker operativo (PUT normal:
                 reutiliza la reserva, R2 verifica y se registra). Los bytes se regeneran aquí y se comprueba su SHA.
   4) verificar  node tools/c12-qa.mjs verificar --url=... --estado=...
                 HEAD (200 si el técnico posee el original; 404 si se liberó) y descarga íntegra (SHA-256 igual) con el
                 técnico; cuota DESPUÉS frente a ANTES: bytes guardados = suma de lo registrado, sin reservas ni
                 pendientes de la prueba, operaciones A = reservas + reintentos. Sale con código 1 si algo no coincide. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {hostQa} from './medir-carga-qa.mjs';

export const PRESETS = {
  lote3: [['presente', 300000], ['presente', 1000000], ['presente', 2000000]],
  lote5: [['presente', 200000], ['presente', 500000], ['presente', 1000000], ['presente', 2000000], ['presente', 3000000]],
  mixto: [['presente', 400000], ['ausente', 300000], ['presente', 800000], ['ausente', 500000], ['presente', 1500000]],
  suma: [['presente', 300000], ['suma-incorrecta', 600000]],
  tamano: [['presente', 300000], ['tamano-incorrecto', 600000]],
};
export const EXPECTED = {presente: 'registered', ausente: 'released', 'suma-incorrecta': 'mismatch', 'tamano-incorrecto': 'mismatch'};

/* Mismo algoritmo que c12Bytes del arnés (WebCrypto AES-CTR de 64 bits de contador = AES-256-CTR con IV cero). */
export function c12Bytes(run, user, index, size) {
  const key = crypto.createHash('sha256').update(`c12|${run}|${user}|${index}|${size}`).digest();
  const b = crypto.createCipheriv('aes-256-ctr', key, Buffer.alloc(16)).update(Buffer.alloc(size));
  b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); b.set([0xff, 0xd9], size - 2);
  return b;
}
const shaOf = b => crypto.createHash('sha256').update(b).digest('hex');
const argOf = (k, d) => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const envOf = k => { const v = process.env[k]; if (!v) throw new Error(`Falta la variable de entorno ${k}`); return v; };
const load = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const save = (f, s) => fs.writeFileSync(f, JSON.stringify(s, null, 1) + '\n');
async function call(url, opts = {}) {
  const r = await fetch(url, opts), text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch { body = text || null; }
  return {status: r.status, body, ray: r.headers.get('cf-ray'), carga: r.headers.get('x-visitas-carga'), aislamiento: r.headers.get('x-visitas-aislamiento')};
}
const auth = tok => ({Authorization: 'Bearer ' + tok});
async function quota(base, tok) { const r = await call(`${base}/v1/quota`, {headers: auth(tok)}); if (r.status !== 200) throw new Error(`/v1/quota: ${r.status}`); return r.body; }
const pick = q => ({stored: q.bytes.stored, reserved: q.bytes.reserved, pending: q.pending.count, opsA: q.ops.A.used, opsB: q.ops.B.used, period: q.ops.period});

export async function preparar({arnes, url, escenario, ejecucion, tecnico, secreto, estado}) {
  const items = PRESETS[escenario]; if (!items) throw new Error(`Escenario desconocido: ${escenario}`);
  const antes = pick(await quota(url, tecnico));
  const r = await call(`${arnes}/qa/c12/preparar`, {method: 'POST', headers: {...auth(tecnico), 'X-QA-C12': secreto, 'Content-Type': 'application/json'},
    body: JSON.stringify({confirmar: 'C12', ejecucion, items: items.map(([e, t]) => ({escenario: e, tamano: t}))})});
  if (r.status !== 200 || !r.body?.ok) throw new Error(`El arnés rechazó la preparación (${r.status}): ${JSON.stringify(r.body)}`);
  const s = {ejecucion, escenario, usuario: r.body.usuario, entorno: r.body.entorno, preparado: new Date().toISOString(), antes,
    elementos: r.body.elementos.map(e => ({...e, esperado: EXPECTED[e.escenario], resultados: []}))};
  for (const e of s.elementos) if (shaOf(c12Bytes(ejecucion, s.usuario, e.indice, e.tamano)) !== e.sha256) throw new Error('El contenido regenerado no coincide con el del arnés');
  save(estado, s); return s;
}

export async function conciliar({url, admin, estado, lote, esperar = false}) {
  const s = load(estado), vence = Math.max(...s.elementos.map(e => Date.parse(e.reserva.vence)));
  for (;;) {
    const falta = vence + 20000 - Date.now(); if (falta <= 0) break;
    if (!esperar) throw new Error(`Aún no vence el plazo de las reservas: faltan ${Math.ceil(falta / 60000)} min (use --esperar)`);
    await new Promise(r => setTimeout(r, Math.min(falta, 30000)));
  }
  const r = await call(`${url}/v1/admin/reconcile?limit=${Number(lote)}`, {method: 'POST', headers: auth(admin)});
  if (r.status !== 200) throw new Error(`Conciliación: ${r.status} ${JSON.stringify(r.body)}`);
  const mine = new Map(s.elementos.map(e => [e.sha256, e])), ajenos = [];
  for (const it of r.body.items || []) { const e = mine.get(it.sha256); if (e) e.resultados.push({paso: 'conciliar', resultado: it.result, ray: r.ray, lote: Number(lote)}); else ajenos.push(it); }
  (s.conciliaciones ||= []).push({lote: Number(lote), ray: r.ray, aislamiento: r.aislamiento, checked: r.body.checked, registered: r.body.registered, released: r.body.released,
    mismatch: r.body.mismatch, errors: r.body.errors, more: r.body.more, ajenos: ajenos.length});
  save(estado, s); return {s, respuesta: r.body, ajenos};
}

export async function recuperar({url, tecnico, estado}) {
  const s = load(estado), hechos = [];
  for (const e of s.elementos.filter(x => x.esperado === 'mismatch')) {
    const b = c12Bytes(s.ejecucion, s.usuario, e.indice, e.tamano); if (shaOf(b) !== e.sha256) throw new Error('Contenido regenerado distinto');
    const r = await call(`${url}/v1/blobs/${e.sha256}?m=c12-recuperar`, {method: 'PUT', body: b, headers: {...auth(tecnico), 'Content-Type': 'image/jpeg'}});
    e.resultados.push({paso: 'recuperar', status: r.status, carga: r.carga, ray: r.ray}); hechos.push({sha256: e.sha256, status: r.status, carga: r.carga});
  }
  save(estado, s); return hechos;
}

export async function verificar({url, tecnico, estado}) {
  const s = load(estado), fallas = [];
  let registrados = 0, reservas = s.elementos.length, reintentos = 0;
  for (const e of s.elementos) {
    const last = e.resultados.filter(x => x.paso === 'conciliar')[0]?.resultado, rec = e.resultados.find(x => x.paso === 'recuperar');
    if (last !== e.esperado) fallas.push(`${e.indice} ${e.escenario}: conciliación ${last ?? 'sin hacer'}, se esperaba ${e.esperado}`);
    const debeExistir = e.escenario === 'presente' || (e.esperado === 'mismatch' && rec?.status === 201);
    if (rec) reintentos++;
    const h = await call(`${url}/v1/blobs/${e.sha256}`, {method: 'HEAD', headers: auth(tecnico)});
    e.verificacion = {head: h.status};
    if (debeExistir) {
      registrados += e.tamano;
      const g = await fetch(`${url}/v1/blobs/${e.sha256}`, {headers: auth(tecnico)}), bytes = Buffer.from(await g.arrayBuffer());
      e.verificacion.get = g.status; e.verificacion.sha256 = g.ok ? shaOf(bytes) : null;
      if (h.status !== 200) fallas.push(`${e.indice}: HEAD ${h.status}, se esperaba 200 (posesión ${e.escenario === 'presente' ? 'conciliacion' : 'carga'})`);
      if (!g.ok || e.verificacion.sha256 !== e.sha256) fallas.push(`${e.indice}: descarga ${g.status} con SHA distinto`);
    } else if (h.status !== 404) fallas.push(`${e.indice}: HEAD ${h.status}, se esperaba 404 (no registrado)`);
  }
  const despues = pick(await quota(url, tecnico)), a = s.antes;
  const cuota = {bytesGuardados: despues.stored - a.stored, esperado: registrados, reservados: despues.reserved - a.reserved, pendientes: despues.pending - a.pending,
    opsA: despues.opsA - a.opsA, opsAEsperadas: reservas + reintentos, opsB: despues.opsB - a.opsB, mismoPeriodo: despues.period === a.period};
  if (cuota.bytesGuardados !== registrados) fallas.push(`bytes guardados +${cuota.bytesGuardados}, se esperaba +${registrados} (¿doble conteo u otra actividad?)`);
  if (cuota.reservados !== 0 || cuota.pendientes !== 0) fallas.push(`quedan reservas (${cuota.reservados} B) o pendientes (${cuota.pendientes}) de la prueba`);
  if (cuota.mismoPeriodo && cuota.opsA !== cuota.opsAEsperadas) fallas.push(`operaciones A +${cuota.opsA}, se esperaba +${cuota.opsAEsperadas} (otra actividad en QA durante la prueba la altera)`);
  s.verificado = {en: new Date().toISOString(), cuota, fallas}; save(estado, s);
  return {cuota, fallas};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const mode = process.argv[2];
  (async () => {
    const url = hostQa(argOf('url', '')), ejecucion = argOf('ejecucion', ''), estado = argOf('estado', ejecucion ? `c12-${ejecucion}.json` : '');
    if (!estado) throw new Error('Indique --estado=<archivo> (o --ejecucion en «preparar»)');
    if (mode === 'preparar') {
      if (!process.argv.includes('--confirmar')) throw new Error('Agregue --confirmar: deja reservas pendientes y originales sintéticos en R2 de QA');
      const s = await preparar({arnes: hostQa(argOf('arnes', '')), url, escenario: argOf('escenario', ''), ejecucion, tecnico: envOf('VISITAS_TECNICO_TOKEN'), secreto: envOf('QA_C12_SECRET'), estado});
      console.log(`Preparado ${s.escenario} (${s.elementos.length} elementos) en ${estado}. Vence: ${s.elementos[0].reserva.vence}`);
      for (const e of s.elementos) console.log(`  ${e.indice} ${e.escenario.padEnd(18)} ${String(e.tamano).padStart(8)} B  ${e.sha256}  objeto: ${e.objeto ? `${e.objeto.tamano} B ${e.objeto.sha256.slice(0, 12)}…` : 'ninguno'}`);
    } else if (mode === 'conciliar') {
      const {s, respuesta, ajenos} = await conciliar({url, admin: envOf('VISITAS_ADMIN_TOKEN'), estado, lote: Number(argOf('lote', 5)), esperar: process.argv.includes('--esperar')});
      console.log(`Lote ${argOf('lote', 5)}: revisados ${respuesta.checked} · registrados ${respuesta.registered} · liberados ${respuesta.released} · diferencias ${respuesta.mismatch} · errores ${respuesta.errors} · más: ${respuesta.more ? 'sí' : 'no'}`);
      for (const e of s.elementos) console.log(`  ${e.indice} ${e.escenario.padEnd(18)} esperado ${e.esperado.padEnd(10)} obtenido ${e.resultados.filter(x => x.paso === 'conciliar').map(x => x.resultado).join(', ') || '—'}`);
      if (ajenos.length) console.log(`  ATENCIÓN: ${ajenos.length} pendiente(s) AJENO(S) a esta prueba en el lote: ${ajenos.map(x => `${x.sha256.slice(0, 12)}… ${x.result}`).join('; ')}`);
    } else if (mode === 'recuperar') {
      for (const h of await recuperar({url, tecnico: envOf('VISITAS_TECNICO_TOKEN'), estado})) console.log(`  ${h.sha256.slice(0, 12)}… ${h.status} ${h.carga || ''}`);
    } else if (mode === 'verificar') {
      const {cuota, fallas} = await verificar({url, tecnico: envOf('VISITAS_TECNICO_TOKEN'), estado});
      console.log('Cuota (después − antes):', JSON.stringify(cuota));
      if (fallas.length) { console.log('NO CUMPLE:\n  ' + fallas.join('\n  ')); process.exitCode = 1; } else console.log('CUMPLE: conciliación, posesión, descarga íntegra y cuota sin diferencias.');
    } else throw new Error('Modo: preparar | conciliar | recuperar | verificar');
  })().catch(e => { console.error(e.message); process.exit(1); });
}
