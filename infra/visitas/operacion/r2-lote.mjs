#!/usr/bin/env node
// CASUR Visitas · Puesta en operación · respaldo, eliminación y restauración de los originales de PRUEBA en R2.
// El manifiesto sale de la exportación del paso 2a (02_exportar.sql): originales registrados (visitas.blobs) y reservas
// sin registrar (visitas.quota_reservations). Solo esas claves (`originales/<2>/<sha256>`, las que escribe el Worker de
// Visitas) se tocan; cualquier otro objeto del bucket queda fuera. Cada respaldo se verifica por SHA-256 y tamaño:
// un objeto solo se elimina si su copia local verificada existe. Todas las órdenes son idempotentes (se pueden repetir).
//
// Uso (desde la raíz del repositorio, con Wrangler autenticado en la cuenta de Cloudflare de Visitas):
//   node infra/visitas/operacion/r2-lote.mjs parametros <exportacion.json>
//   node infra/visitas/operacion/r2-lote.mjs respaldar  <exportacion.json> <carpeta> --bucket <bucket>
//   node infra/visitas/operacion/r2-lote.mjs verificar  <exportacion.json> <carpeta>
//   node infra/visitas/operacion/r2-lote.mjs eliminar   <exportacion.json> <carpeta> --bucket <bucket> --autorizado
//   node infra/visitas/operacion/r2-lote.mjs restaurar  <exportacion.json> <carpeta> --bucket <bucket>
// R2_CMD cambia el comando de Wrangler (por defecto «npx wrangler»; las pruebas usan un R2 simulado).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const SHA = /^[0-9a-f]{64}$/, BUCKET = /^casur-visitas-originales[a-z0-9-]*$/;
export const objectKey = sha => `originales/${sha.slice(0, 2)}/${sha}`;
const fail = (msg, code = 2) => { console.error('ERROR: ' + msg); process.exit(code); };

export function manifest(exp) {
  if (exp?.formato !== 'casur-visitas-exportacion-1') throw Error('No es una exportación de 02_exportar.sql');
  const items = new Map();
  for (const b of exp.blobs || []) items.set(b.sha256, {sha256: b.sha256, size: Number(b.size), type: b.content_type, origen: 'registrado'});
  for (const q of exp.quota_reservations || []) if (!items.has(q.sha256)) items.set(q.sha256, {sha256: q.sha256, size: Number(q.size), type: q.content_type || null, origen: 'reserva'});
  for (const it of items.values()) if (!SHA.test(it.sha256)) throw Error('SHA-256 inválido en la exportación: ' + it.sha256);
  return [...items.values()].sort((a, b) => a.sha256.localeCompare(b.sha256));
}
const sha256File = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const fileOf = (dir, sha) => path.join(dir, 'objetos', sha);
function checkFile(dir, it) {
  const f = fileOf(dir, it.sha256);
  if (!fs.existsSync(f)) return 'sin-copia';
  const st = fs.statSync(f);
  if (it.origen === 'registrado' && st.size !== it.size) return 'tamano-distinto';
  return sha256File(f) === it.sha256 ? 'verificado' : 'sha-distinto';
}
function wrangler(args) {
  const [cmd, ...pre] = (process.env.R2_CMD || 'npx wrangler').split(' ').filter(Boolean);
  const r = spawnSync(cmd, [...pre, ...args], {encoding: 'utf8'});
  const out = (r.stdout || '') + (r.stderr || '');
  return {ok: r.status === 0, notFound: r.status !== 0 && /does not exist|NoSuchKey|not found|404/i.test(out), out: out.slice(-400)};
}
const remote = (op, bucket, sha, extra = []) => wrangler(['r2', 'object', op, `${bucket}/${objectKey(sha)}`, ...extra, '--remote']);
const save = (dir, name, data) => { fs.writeFileSync(path.join(dir, name), JSON.stringify({generado: new Date().toISOString(), ...data}, null, 2)); };

function main(argv) {
  const [cmd, expFile, dir, ...rest] = argv;
  const opt = k => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
  if (!cmd || !expFile) fail('uso: r2-lote.mjs <parametros|respaldar|verificar|eliminar|restaurar> <exportacion.json> [carpeta] [--bucket b] [--autorizado]');
  const exp = JSON.parse(fs.readFileSync(expFile, 'utf8')), items = manifest(exp);
  const bytes = items.filter(i => i.origen === 'registrado').reduce((a, i) => a + i.size, 0);
  if (cmd === 'parametros') {
    console.log(`-v esperados_registros=${exp.records.length} -v esperados_originales=${exp.blobs.length} -v seq_congelacion=${exp.seq_congelacion} -v registros_md5=${exp.registros_md5}`);
    console.log(`# manifiesto R2: ${items.length} objetos (${items.filter(i => i.origen === 'registrado').length} registrados, ${bytes} bytes; ${items.filter(i => i.origen === 'reserva').length} reservas sin registrar)`);
    return 0;
  }
  if (!dir) fail('falta la carpeta del respaldo');
  fs.mkdirSync(path.join(dir, 'objetos'), {recursive: true});
  const bucket = opt('--bucket');
  if (cmd !== 'verificar' && (!bucket || !BUCKET.test(bucket))) fail('--bucket debe ser el bucket de originales de Visitas (casur-visitas-originales…)');

  if (cmd === 'respaldar' || cmd === 'verificar') {
    const res = [];
    for (const it of items) {
      let estado = checkFile(dir, it);
      if (cmd === 'respaldar' && estado !== 'verificado') {
        const tmp = fileOf(dir, it.sha256) + '.parcial'; fs.rmSync(tmp, {force: true});
        const r = remote('get', bucket, it.sha256, ['--file', tmp]);
        if (r.ok && fs.existsSync(tmp)) { fs.renameSync(tmp, fileOf(dir, it.sha256)); estado = checkFile(dir, it); }
        else { fs.rmSync(tmp, {force: true}); estado = r.notFound ? 'ausente-en-r2' : 'error: ' + r.out.trim(); }
      }
      res.push({...it, clave: objectKey(it.sha256), estado});
    }
    // Un original REGISTRADO debe estar respaldado y verificado; una reserva puede no tener objeto (carga incompleta).
    const problemas = res.filter(r => r.estado !== 'verificado' && !(r.origen === 'reserva' && ['ausente-en-r2', 'sin-copia'].includes(r.estado)));
    save(dir, `informe-${cmd}.json`, {bucket, objetos: res.length, verificados: res.filter(r => r.estado === 'verificado').length,
      bytes_verificados: res.filter(r => r.estado === 'verificado').reduce((a, r) => a + fs.statSync(fileOf(dir, r.sha256)).size, 0), problemas, detalle: res});
    console.log(`${cmd}: ${res.length} objetos · ${res.filter(r => r.estado === 'verificado').length} verificados · ${problemas.length} con problema`);
    for (const p of problemas) console.log(`  ${p.origen} ${p.sha256}: ${p.estado}`);
    return problemas.length ? 1 : 0;
  }
  if (cmd === 'eliminar') {
    if (!rest.includes('--autorizado')) fail('la eliminación exige --autorizado (autorización expresa del propietario)');
    const res = [];
    for (const it of items) {
      const estado = checkFile(dir, it);
      if (estado !== 'verificado') {   // sin copia verificada no se elimina; se comprueba si el objeto existe
        const tmp = path.join(dir, 'comprobacion.parcial'); fs.rmSync(tmp, {force: true});
        const g = remote('get', bucket, it.sha256, ['--file', tmp]); fs.rmSync(tmp, {force: true});
        res.push({...it, resultado: g.notFound ? 'no-existe' : 'conservado-sin-copia-verificada'}); continue;
      }
      const d = remote('delete', bucket, it.sha256);
      const tmp = path.join(dir, 'comprobacion.parcial'); fs.rmSync(tmp, {force: true});
      const g = remote('get', bucket, it.sha256, ['--file', tmp]); fs.rmSync(tmp, {force: true});
      res.push({...it, resultado: g.notFound ? 'eliminado' : d.ok ? 'sigue-existiendo' : 'error: ' + d.out.trim()});
    }
    const pend = res.filter(r => !['eliminado', 'no-existe'].includes(r.resultado));
    save(dir, 'informe-eliminacion.json', {bucket, objetos: res.length, eliminados: res.filter(r => r.resultado === 'eliminado').length, pendientes: pend, detalle: res});
    console.log(`eliminar: ${res.filter(r => r.resultado === 'eliminado').length} eliminados · ${res.filter(r => r.resultado === 'no-existe').length} no existían · ${pend.length} pendientes`);
    for (const p of pend) console.log(`  ${p.sha256}: ${p.resultado}`);
    return pend.length ? 1 : 0;
  }
  if (cmd === 'restaurar') {
    const res = [];
    for (const it of items) {
      if (checkFile(dir, it) !== 'verificado') { res.push({...it, resultado: 'sin-copia-verificada'}); continue; }
      const p = remote('put', bucket, it.sha256, ['--file', fileOf(dir, it.sha256), ...(it.type ? ['--content-type', it.type] : [])]);
      res.push({...it, resultado: p.ok ? 'restaurado' : 'error: ' + p.out.trim()});
    }
    const pend = res.filter(r => r.resultado !== 'restaurado' && !(r.origen === 'reserva' && r.resultado === 'sin-copia-verificada'));
    save(dir, 'informe-restauracion.json', {bucket, restaurados: res.filter(r => r.resultado === 'restaurado').length, pendientes: pend, detalle: res});
    console.log(`restaurar: ${res.filter(r => r.resultado === 'restaurado').length} restaurados · ${pend.length} pendientes`);
    return pend.length ? 1 : 0;
  }
  fail('orden desconocida: ' + cmd);
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
