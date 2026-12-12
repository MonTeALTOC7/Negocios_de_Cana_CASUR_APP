#!/usr/bin/env node
/* Verificación AISLADA de un respaldo lógico de Visitas (1.5.2): restaura el volcado en un PostgreSQL efímero local
   (17 por defecto, el de Supabase QA; con el shim mínimo de Supabase: roles, auth.uid(), extensions.pgcrypto) y compara
   su huella con la que se tomó en el proyecto QA con tools/huella-visitas.sql. NUNCA se conecta a Supabase.
   Uso (como root, igual que la suite):
     PG_VERSION=17 node tools/verificar-respaldo.mjs <volcado.sql> <huella-qa.json>
   - <volcado.sql>: pg_dump en texto plano de los esquemas visitas y visitas_api (ver DOCUMENTOS_WORK.md § 2).
   - <huella-qa.json>: el JSON que devolvió huella-visitas.sql en QA, guardado tal cual.
   Ensaya exactamente la secuencia de restauración de DOCUMENTOS_WORK.md: volcado → normalizar-permisos-restauracion.sql →
   líneas GRANT/REVOKE del volcado → huella. El volcado contiene visitas.settings.blob_secret: trátelo como secreto (cifrado, fuera del repositorio). */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startPostgres, PG_VERSION} from '../dev/pg.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const [dump, expectedFile] = process.argv.slice(2);
if (!dump || !expectedFile) { console.error('Uso: PG_VERSION=17 node tools/verificar-respaldo.mjs <volcado.sql> <huella-qa.json>'); process.exit(2); }
const expected = JSON.parse(fs.readFileSync(expectedFile, 'utf8'));
const S = await startPostgres({port: 54460 + Number(PG_VERSION) % 10, bare: true});
let code = 0;
try {
  const bin = `/usr/lib/postgresql/${PG_VERSION}/bin/psql`;
  // psql (no node-pg) porque pg_dump usa COPY ... FROM stdin. ON_ERROR_STOP: cualquier error invalida la restauración.
  const run = file => execFileSync(bin, [S.url, '-v', 'ON_ERROR_STOP=1', '-q', '-f', file], {stdio: ['ignore', 'ignore', 'inherit']});
  run(path.resolve(dump));                                                  // 1) volcado
  run(path.join(here, 'normalizar-permisos-restauracion.sql'));             // 2) quitar los privilegios heredados del destino
  const acl = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'casur-acl-')), 'permisos.sql');
  fs.writeFileSync(acl, fs.readFileSync(dump, 'utf8').split('\n').filter(l => /^(GRANT|REVOKE) /.test(l)).join('\n') + '\n');
  run(acl);                                                                 // 3) permisos exactos del volcado
  const got = JSON.parse((await S.db.query(fs.readFileSync(path.join(here, 'huella-visitas.sql'), 'utf8'))).rows[0].huella);
  const skip = new Set(['servidor']);   // la versión menor puede diferir; se informa aparte
  const diffs = Object.keys({...expected, ...got}).filter(k => !skip.has(k) && JSON.stringify(expected[k]) !== JSON.stringify(got[k]));
  console.log(`Servidor QA: ${expected.servidor} · restauración local: ${got.servidor}`);
  if (diffs.length) { code = 1; console.log('DIFERENCIAS (la restauración NO es fiel):'); for (const k of diffs) console.log(`  ${k}: QA=${JSON.stringify(expected[k])} local=${JSON.stringify(got[k])}`); }
  else console.log(`Restauración verificada: ${Object.keys(got).length - 1} componentes idénticos (registros, blobs, perfiles, cuotas, funciones, políticas, permisos, restricciones).`);
} catch (e) { code = 1; console.error('La restauración falló:', e.message); }
finally { await S.stop(); }
process.exit(code);
