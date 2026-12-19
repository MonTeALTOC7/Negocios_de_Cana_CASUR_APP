#!/usr/bin/env node
// CASUR Visitas · Puesta en operación · inventario, respaldo, eliminación y restauración de los objetos de PRUEBA en R2,
// con la API S3 de R2 (AWS CLI `aws s3api`, gratuita). Wrangler no lista objetos ni lee metadatos: por eso S3.
//
// Manifiesto = exportación del paso 3b (02_exportar.sql): originales registrados (visitas.blobs) y reservas sin
// registrar (visitas.quota_reservations), con clave `originales/<2>/<sha256>` (la que escribe el Worker de Visitas).
//   · respaldar: descarga cada objeto, verifica SHA-256 (y tamaño si está registrado) y guarda sus METADATOS
//     (tipo de contenido, metadatos propios, suma SHA-256 de R2, ETag, fecha) en objetos/<sha>.meta.json.
//   · inventario: lista TODO el bucket y clasifica: manifiesto · huérfano de Visitas (originales/… que no está en blobs
//     ni en reservas) · ajeno. Nunca elimina huérfanos ni ajenos. Informa los bytes que quedan.
//   · eliminar (--autorizado): solo claves del manifiesto con copia y metadatos verificados; comprueba después que ya
//     no existen y termina con un inventario.
//   · restaurar: sube con tipo, metadatos propios y suma SHA-256; luego DESCARGA y verifica SHA-256 y metadatos.
// Todas las órdenes son idempotentes (se pueden repetir tras un fallo parcial).
//
// Variables: AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY (token de API de R2 con permiso de objetos SOLO sobre el bucket de
// Visitas; se revoca al terminar; nunca en el repositorio), R2_ENDPOINT=https://<cuenta>.r2.cloudflarestorage.com.
// R2_CMD reemplaza «aws» (las pruebas usan un R2 simulado).
//   node infra/visitas/operacion/r2-lote.mjs parametros <exportacion.json>
//   node infra/visitas/operacion/r2-lote.mjs inventario <exportacion.json> <carpeta> --bucket <b> [--vigentes <shas.json>] [--nombre <n>]
//   node infra/visitas/operacion/r2-lote.mjs respaldar  <exportacion.json> <carpeta> --bucket <b>
//   node infra/visitas/operacion/r2-lote.mjs verificar  <exportacion.json> <carpeta>
//   node infra/visitas/operacion/r2-lote.mjs eliminar   <exportacion.json> <carpeta> --bucket <b> --autorizado
//   node infra/visitas/operacion/r2-lote.mjs restaurar  <exportacion.json> <carpeta> --bucket <b>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const SHA = /^[0-9a-f]{64}$/, BUCKET = /^casur-visitas-originales[a-z0-9-]*$/, KEY = /^originales\/([0-9a-f]{2})\/([0-9a-f]{64})$/;
export const objectKey = sha => `originales/${sha.slice(0, 2)}/${sha}`;
const fail = (msg, code = 2) => { console.error('ERROR: ' + msg); process.exit(code); };

export function manifest(exp) {
  if (exp?.formato !== 'casur-visitas-exportacion-2') throw Error('No es una exportación de 02_exportar.sql (formato 2)');
  const items = new Map();
  for (const b of exp.blobs || []) items.set(b.sha256, {sha256: b.sha256, size: Number(b.size), type: b.content_type, origen: 'registrado'});
  for (const q of exp.quota_reservations || []) if (!items.has(q.sha256)) items.set(q.sha256, {sha256: q.sha256, size: Number(q.size), type: q.content_type || null, origen: 'reserva'});
  for (const it of items.values()) if (!SHA.test(it.sha256)) throw Error('SHA-256 inválido en la exportación: ' + it.sha256);
  return [...items.values()].sort((a, b) => a.sha256.localeCompare(b.sha256));
}
const sha256File = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const b64 = hex => Buffer.from(hex, 'hex').toString('base64');
const fileOf = (dir, sha) => path.join(dir, 'objetos', sha), metaOf = (dir, sha) => fileOf(dir, sha) + '.meta.json';
/** Metadatos comparables de un objeto (respuesta de head-object/get-object). */
const sortKeys = o => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => a.localeCompare(b)));
const metaView = h => ({contentType: h.ContentType ?? null, metadata: sortKeys(h.Metadata), checksumSha256: h.ChecksumSHA256 ?? null, size: Number(h.ContentLength)});
function checkCopy(dir, it) {
  const f = fileOf(dir, it.sha256);
  if (!fs.existsSync(f)) return 'sin-copia';
  if (!fs.existsSync(metaOf(dir, it.sha256))) return 'sin-metadatos';
  const st = fs.statSync(f);
  if (it.origen === 'registrado' && st.size !== it.size) return 'tamano-distinto';
  return sha256File(f) === it.sha256 ? 'verificado' : 'sha-distinto';
}

function s3(op, args) {
  const [cmd, ...pre] = (process.env.R2_CMD || 'aws').split(' ').filter(Boolean);
  if (!process.env.R2_ENDPOINT) fail('falta R2_ENDPOINT (https://<cuenta>.r2.cloudflarestorage.com)');
  const r = spawnSync(cmd, [...pre, 's3api', op, ...args, '--endpoint-url', process.env.R2_ENDPOINT, '--region', 'auto', '--output', 'json'], {encoding: 'utf8', maxBuffer: 256 << 20});
  const out = (r.stdout || '') + (r.stderr || '');
  let json = null; try { json = r.stdout?.trim() ? JSON.parse(r.stdout) : {}; } catch { /* sin JSON */ }
  const denied = r.status !== 0 && /\(403\)|AccessDenied|Forbidden|Unauthorized|\(401\)|InvalidAccessKeyId|SignatureDoesNotMatch/i.test(out);
  if (denied) fail(`R2 denegó «${op}» (permisos o credenciales). No se continúa y no se cambió nada más. El token de API de R2 necesita «Object Read & Write» sobre el bucket de Visitas (lectura basta para inventario y respaldo). Detalle: ${out.slice(-300).trim()}`, 3);
  return {ok: r.status === 0, notFound: r.status !== 0 && !/NoSuchBucket/i.test(out) && /\(404\)|Not Found|NoSuchKey|does not exist/i.test(out), json, out: out.slice(-400)};
}
// Antes de cualquier orden sobre objetos: el bucket existe y es accesible (un HEAD a un bucket inexistente también da 404
// y se confundiría con «objeto ausente»). Permisos denegados → se detiene (código 3) sin tocar nada.
function preflight(bucket) {
  const r = s3('list-objects-v2', ['--bucket', bucket, '--max-keys', '1', '--no-paginate']);
  if (!r.ok) fail('no se pudo acceder al bucket ' + bucket + ': ' + r.out.trim());
}
const head = (bucket, key) => s3('head-object', ['--bucket', bucket, '--key', key, '--checksum-mode', 'ENABLED']);
const getTo = (bucket, key, file) => s3('get-object', ['--bucket', bucket, '--key', key, '--checksum-mode', 'ENABLED', file]);
function listAll(bucket) {
  const all = []; let token = null;
  do {
    const r = s3('list-objects-v2', ['--bucket', bucket, '--no-paginate', ...(token ? ['--continuation-token', token] : [])]);
    if (!r.ok) fail('no se pudo listar el bucket: ' + r.out);
    all.push(...(r.json?.Contents || []).map(o => ({key: o.Key, size: Number(o.Size), etag: o.ETag, lastModified: o.LastModified})));
    token = r.json?.IsTruncated ? r.json.NextContinuationToken : null;
  } while (token);
  return all;
}
const save = (dir, name, data) => { fs.writeFileSync(path.join(dir, name), JSON.stringify({generado: new Date().toISOString(), ...data}, null, 2)); return data; };

function inventory(dir, bucket, items, vigentes, name) {
  const man = new Map(items.map(i => [i.sha256, i])), vig = new Set(vigentes);
  const objs = listAll(bucket).map(o => {
    const m = KEY.exec(o.key), sha = m && m[1] === m[2].slice(0, 2) ? m[2] : null;
    const clase = !sha ? 'ajeno' : man.has(sha) ? `manifiesto-${man.get(sha).origen}` : vig.has(sha) ? 'operativo-vigente' : 'huerfano-visitas';
    return {...o, sha256: sha, clase};
  });
  const by = c => objs.filter(o => o.clase === c), sum = l => l.reduce((a, o) => a + o.size, 0);
  const res = {bucket, objetos: objs.length, bytes_total: sum(objs),
    manifiesto: objs.filter(o => o.clase.startsWith('manifiesto')).length, bytes_manifiesto: sum(objs.filter(o => o.clase.startsWith('manifiesto'))),
    huerfanos_visitas: by('huerfano-visitas').length, bytes_huerfanos: sum(by('huerfano-visitas')),
    ajenos: by('ajeno').length, bytes_ajenos: sum(by('ajeno')), operativos_vigentes: by('operativo-vigente').length,
    // Lo que queda cuando se retire el manifiesto: base de bytes para 05_base_r2.sql (sin descontar operativos vigentes:
    // 05_base_r2.sql ya descuenta los originales registrados).
    bytes_restantes: sum(objs.filter(o => !o.clase.startsWith('manifiesto'))),
    huerfanos: by('huerfano-visitas'), ajenos_detalle: by('ajeno'), detalle: objs};
  save(dir, `inventario-r2-${name}.json`, res);
  console.log(`inventario (${name}): ${res.objetos} objetos · ${res.manifiesto} del manifiesto · ${res.huerfanos_visitas} huérfanos de Visitas (${res.bytes_huerfanos} B) · ${res.ajenos} ajenos (${res.bytes_ajenos} B) · bytes_restantes=${res.bytes_restantes}`);
  for (const h of res.huerfanos) console.log(`  HUÉRFANO (no se elimina): ${h.key} ${h.size} B ${h.lastModified || ''}`);
  return res;
}

function main(argv) {
  const [cmd, expFile, dir, ...rest] = argv;
  const opt = k => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
  if (!cmd || !expFile) fail('uso: r2-lote.mjs <parametros|inventario|respaldar|verificar|eliminar|restaurar> <exportacion.json> [carpeta] [--bucket b] [--autorizado]');
  const raw = fs.readFileSync(expFile), exp = JSON.parse(raw), items = manifest(exp);
  if (cmd === 'parametros') {
    console.log(`-v huellas='${JSON.stringify(exp.huellas)}' -v seq_congelacion=${exp.seq_congelacion}`);
    console.log(`# exportacion.json SHA-256 ${crypto.createHash('sha256').update(raw).digest('hex')} · ${exp.records.length} registros · ${exp.blobs.length} originales · ${exp.quota_reservations.length} reservas`);
    console.log(`# manifiesto R2: ${items.length} objetos (${items.filter(i => i.origen === 'registrado').length} registrados, ${items.filter(i => i.origen === 'registrado').reduce((a, i) => a + i.size, 0)} bytes; ${items.filter(i => i.origen === 'reserva').length} reservas sin registrar)`);
    return 0;
  }
  if (!dir) fail('falta la carpeta del respaldo');
  fs.mkdirSync(path.join(dir, 'objetos'), {recursive: true});
  if (cmd === 'verificar') {
    const res = items.map(it => ({...it, estado: checkCopy(dir, it)}));
    const resp = fs.existsSync(path.join(dir, 'informe-respaldar.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'informe-respaldar.json'), 'utf8')) : null;
    const ausente = new Set((resp?.detalle || []).filter(d => d.estado === 'ausente-en-r2').map(d => d.sha256));
    const problemas = res.filter(r => r.estado !== 'verificado' && !(r.origen === 'reserva' && ausente.has(r.sha256)));
    save(dir, 'informe-verificar.json', {objetos: res.length, verificados: res.filter(r => r.estado === 'verificado').length, problemas, detalle: res});
    console.log(`verificar: ${res.length} objetos · ${res.filter(r => r.estado === 'verificado').length} verificados · ${problemas.length} con problema`);
    for (const p of problemas) console.log(`  ${p.origen} ${p.sha256}: ${p.estado}`);
    return problemas.length ? 1 : 0;
  }
  const bucket = opt('--bucket');
  if (!bucket || !BUCKET.test(bucket)) fail('--bucket debe ser el bucket de originales de Visitas (casur-visitas-originales…)');
  preflight(bucket);

  if (cmd === 'inventario') {
    const vig = opt('--vigentes') ? JSON.parse(fs.readFileSync(opt('--vigentes'), 'utf8')) : [];
    const r = inventory(dir, bucket, items, Array.isArray(vig) ? vig : [], opt('--nombre') || 'actual');
    return r ? 0 : 1;   // inventariar huérfanos no es un error: se informan y se deciden aparte
  }
  if (cmd === 'respaldar') {
    const res = [];
    for (const it of items) {
      let estado = checkCopy(dir, it);
      if (estado !== 'verificado') {
        const h = head(bucket, objectKey(it.sha256));
        if (!h.ok) { estado = h.notFound ? 'ausente-en-r2' : 'error: ' + h.out.trim(); res.push({...it, clave: objectKey(it.sha256), estado}); continue; }
        const tmp = fileOf(dir, it.sha256) + '.parcial'; fs.rmSync(tmp, {force: true});
        const g = getTo(bucket, objectKey(it.sha256), tmp);
        if (g.ok && fs.existsSync(tmp)) {
          fs.renameSync(tmp, fileOf(dir, it.sha256));
          fs.writeFileSync(metaOf(dir, it.sha256), JSON.stringify({clave: objectKey(it.sha256), ...metaView(h.json), etag: h.json.ETag ?? null, lastModified: h.json.LastModified ?? null}, null, 2));
          estado = checkCopy(dir, it);
          const m = JSON.parse(fs.readFileSync(metaOf(dir, it.sha256), 'utf8'));
          if (estado === 'verificado' && m.checksumSha256 && m.checksumSha256 !== b64(it.sha256)) estado = 'suma-r2-distinta';
        } else { fs.rmSync(tmp, {force: true}); estado = g.notFound ? 'ausente-en-r2' : 'error: ' + g.out.trim(); }
      }
      res.push({...it, clave: objectKey(it.sha256), estado});
    }
    const problemas = res.filter(r => r.estado !== 'verificado' && !(r.origen === 'reserva' && r.estado === 'ausente-en-r2'));
    save(dir, 'informe-respaldar.json', {bucket, objetos: res.length, verificados: res.filter(r => r.estado === 'verificado').length,
      bytes_verificados: res.filter(r => r.estado === 'verificado').reduce((a, r) => a + fs.statSync(fileOf(dir, r.sha256)).size, 0), problemas, detalle: res});
    console.log(`respaldar: ${res.length} objetos · ${res.filter(r => r.estado === 'verificado').length} verificados · ${problemas.length} con problema`);
    for (const p of problemas) console.log(`  ${p.origen} ${p.sha256}: ${p.estado}`);
    return problemas.length ? 1 : 0;
  }
  if (cmd === 'eliminar') {
    if (!rest.includes('--autorizado')) fail('la eliminación exige --autorizado (autorización expresa del propietario)');
    const res = [];
    for (const it of items) {
      const key = objectKey(it.sha256);
      if (checkCopy(dir, it) !== 'verificado') {   // sin copia verificada no se elimina; se informa si el objeto existe
        const h = head(bucket, key); res.push({...it, resultado: h.notFound ? 'no-existe' : 'conservado-sin-copia-verificada'}); continue;
      }
      const d = s3('delete-object', ['--bucket', bucket, '--key', key]), h = head(bucket, key);
      res.push({...it, resultado: h.notFound ? 'eliminado' : d.ok ? 'sigue-existiendo' : 'error: ' + d.out.trim()});
    }
    const pend = res.filter(r => !['eliminado', 'no-existe'].includes(r.resultado));
    save(dir, 'informe-eliminacion.json', {bucket, objetos: res.length, eliminados: res.filter(r => r.resultado === 'eliminado').length, pendientes: pend, detalle: res});
    console.log(`eliminar: ${res.filter(r => r.resultado === 'eliminado').length} eliminados · ${res.filter(r => r.resultado === 'no-existe').length} no existían · ${pend.length} pendientes`);
    for (const p of pend) console.log(`  ${p.sha256}: ${p.resultado}`);
    inventory(dir, bucket, items, [], 'despues-de-eliminar');
    return pend.length ? 1 : 0;
  }
  if (cmd === 'restaurar') {
    const res = [];
    for (const it of items) {
      const key = objectKey(it.sha256);
      if (checkCopy(dir, it) !== 'verificado') { res.push({...it, resultado: 'sin-copia-verificada'}); continue; }
      const m = JSON.parse(fs.readFileSync(metaOf(dir, it.sha256), 'utf8'));
      const p = s3('put-object', ['--bucket', bucket, '--key', key, '--body', fileOf(dir, it.sha256), ...(m.contentType ? ['--content-type', m.contentType] : []),
        '--metadata', JSON.stringify(m.metadata || {}), '--checksum-sha256', b64(it.sha256)]);
      if (!p.ok) { res.push({...it, resultado: 'error: ' + p.out.trim()}); continue; }
      // Verificación por DESCARGA: bytes (SHA-256) y metadatos iguales a los respaldados.
      const tmp = fileOf(dir, it.sha256) + '.comprobacion'; fs.rmSync(tmp, {force: true});
      const g = getTo(bucket, key, tmp), h = head(bucket, key);
      const okBytes = g.ok && fs.existsSync(tmp) && sha256File(tmp) === it.sha256; fs.rmSync(tmp, {force: true});
      const now = h.ok ? metaView(h.json) : null;
      const okMeta = !!now && now.contentType === m.contentType && JSON.stringify(now.metadata) === JSON.stringify(sortKeys(m.metadata)) && now.checksumSha256 === b64(it.sha256);
      res.push({...it, resultado: okBytes && okMeta ? 'restaurado-verificado' : !okBytes ? 'restaurado-bytes-distintos' : 'restaurado-metadatos-distintos', metadatos: now});
    }
    const pend = res.filter(r => r.resultado !== 'restaurado-verificado' && !(r.origen === 'reserva' && r.resultado === 'sin-copia-verificada'));
    save(dir, 'informe-restauracion.json', {bucket, restaurados: res.filter(r => r.resultado === 'restaurado-verificado').length, pendientes: pend, detalle: res});
    console.log(`restaurar: ${res.filter(r => r.resultado === 'restaurado-verificado').length} restaurados y verificados · ${pend.length} pendientes`);
    for (const p of pend) console.log(`  ${p.sha256}: ${p.resultado}`);
    return pend.length ? 1 : 0;
  }
  fail('orden desconocida: ' + cmd);
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
