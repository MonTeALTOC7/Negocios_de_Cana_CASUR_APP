// SOLO DESARROLLO: pila completa local de Visitas sin servicios en la nube.
//   PostgreSQL 16 (migración real + RLS) ← API Supabase emulada (Auth + RPC) ← Worker real en workerd (Miniflare) con
//   R2 local privado. Sirve para probar la PWA y el motor de sincronización de punta a punta.
// Uso: node dev/stack.mjs  (imprime las URL y las credenciales efímeras de los usuarios de prueba)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {startPostgres, USERS} from './pg.mjs';
import {startSupabaseApi} from './supabase-api.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
export async function startStack({pgPort = 54329, apiPort = 54340, workerPort = 4620, alg = 'HS256', ttl = 3600, origins = [], maxPhotoBytes = 26214400, sessionCheckTtl = 0, bindings = {}, produccion = false} = {}) {
  const db = await startPostgres({port: pgPort, ...(produccion ? {environment: 'produccion'} : {})});
  // `produccion`: el esquema que tiene hoy el servidor operativo (migraciones + r3 + confirmación de archivo, docs/VISITAS_CONTINUIDAD.md).
  if (produccion) for (const f of ['20261210000100_visitas_documentos.sql', '20261211000100_visitas_confirmacion_archivo.sql']) await db.db.query(fs.readFileSync(path.join(here, '../supabase/propuestas', f), 'utf8'));
  const api = await startSupabaseApi({dbUrl: db.url, port: apiPort, alg, ttl});
  const fileSecret = crypto.randomBytes(32).toString('hex');
  const mf = new Miniflare({
    modules: true, modulesRules: [{type: 'ESModule', include: ['**/*.js']}], scriptPath: path.join(here, '../worker/src/index.js'),   // sigue los import (p. ej. pdf.js) como wrangler
    compatibilityDate: '2026-08-01', host: '127.0.0.1', port: workerPort,
    r2Buckets: ['PHOTOS'],
    bindings: {ENVIRONMENT: db.environment, SUPABASE_URL: api.url, SUPABASE_PUBLISHABLE_KEY: api.anonKey, ...(api.jwtSecret ? {SUPABASE_JWT_SECRET: api.jwtSecret} : {}),
      BLOB_SIGNING_SECRET: db.blobSecret, FILE_URL_SECRET: fileSecret, ALLOWED_ORIGINS: origins.join(','), MAX_PHOTO_BYTES: String(maxPhotoBytes), FILE_URL_TTL: '300', SESSION_CHECK_TTL: String(sessionCheckTtl), ...bindings},
  });
  const workerUrl = String(await mf.ready).replace(/\/$/, '');
  return {db, api, mf, workerUrl, users: Object.fromEntries(Object.entries(USERS).map(([k, u]) => [k, {email: u.email, password: db.passwords[k], id: db.ids[k], role: u.role}])),
    async r2Keys() { const b = await mf.getR2Bucket('PHOTOS'); return (await b.list()).objects.map(o => o.key); },
    async stop() { await mf.dispose(); await api.stop(); await db.stop(); }};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = await startStack({origins: (process.env.ORIGINS || 'http://127.0.0.1:4590').split(',')});
  console.log(`Worker (desarrollo): ${s.workerUrl}\nSupabase emulado: ${s.api.url}\nPostgreSQL: ${s.db.url}`);
  for (const [k, u] of Object.entries(s.users)) console.log(`  ${k.padEnd(11)} ${u.email.padEnd(26)} ${u.password}  (${u.role})`);
  process.on('SIGINT', async () => { await s.stop(); process.exit(0); });
}
