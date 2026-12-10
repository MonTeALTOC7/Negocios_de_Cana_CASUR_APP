// 1.5.3 · Costo en la BASE (no CPU del Worker) de la autorización de archivos, antes y después de la propuesta r3, con
// N fotos sintéticas en un PostgreSQL local efímero (PG_VERSION 16 o 17). Uso: node tools/medir-autorizacion-archivos.mjs [N]
// Solo orientativo: no mide Supabase ni Cloudflare y no prueba cumplimiento del plan gratuito.
import fs from 'node:fs'; import crypto from 'node:crypto'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
import pg from 'pg';
import {startPostgres} from '../dev/pg.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), N = Number(process.argv[2]) || 2000;
const S = await startPostgres({port: 54495});
const c = new pg.Client({connectionString: S.url}); await c.connect();
const as = async (who, sql, p) => { await c.query('begin'); await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({sub: S.ids[who], role: 'authenticated'})]); await c.query('set local role authenticated'); const r = await c.query(sql, p); await c.query('commit'); return r; };
const reg = async (who, sha) => { await as(who, 'select visitas_api.reserve_upload($1,4000,$2)', [sha, 'image/jpeg']); const i = Math.floor(Date.now()/1000);
  await as(who, 'select visitas_api.register_blob($1,4000,$2,$3,$4)', [sha, 'image/jpeg', i, crypto.createHmac('sha256', S.blobSecret).update(`${sha}:4000:image/jpeg:${S.ids[who]}:${i}`).digest('hex')]); };
const shas = [];
for (let k = 0; k < N; k++) { const sha = crypto.createHash('sha256').update('m'+k).digest('hex'); shas.push(sha); await reg('tecnicoA', sha);
  const id = 'foto-m' + k; await as('tecnicoA', 'select visitas_api.push($1,$2::jsonb)', ['d', JSON.stringify([{store:'photos', id, rev:1, baseRev:null, data:{id, sha256: sha, producer:{code:'993'}, lotKey:'993|01'}}])]); }
const pct = (a, p) => a.sort((x,y)=>x-y)[Math.floor(a.length*p)];
async function bench(label) {
  const out = {};
  for (const [name, fn] of [
    ['authorize_read propio', k => as('tecnicoA', 'select visitas_api.authorize_read($1,false)', [shas[k]])],
    ['authorize_read supervisor', k => as('supervisor', 'select visitas_api.authorize_read($1,false)', [shas[k]])],
    ['authorize_read ajeno (404)', k => as('tecnicoB', 'select visitas_api.authorize_read($1,false)', [shas[k]])],
    ['push foto nueva', async k => { const sha = crypto.createHash('sha256').update(label+'n'+k).digest('hex'); await reg('tecnicoA', sha); const t = performance.now(); const id='foto-'+label+k;
        await as('tecnicoA', 'select visitas_api.push($1,$2::jsonb)', ['d', JSON.stringify([{store:'photos', id, rev:1, baseRev:null, data:{id, sha256: sha, producer:{code:'993'}, lotKey:'993|01'}}])]); return performance.now()-t; }],
  ]) { const ts = []; for (let k = 0; k < 300; k++) { const t = performance.now(); const r = await fn(k); ts.push(typeof r === 'number' ? r : performance.now() - t); } out[name] = `p50 ${pct(ts,.5).toFixed(2)} p99 ${pct(ts,.99).toFixed(2)} ms`; }
  console.log(label, JSON.stringify(out, null, 1));
}
try { await bench('antes'); await c.query(fs.readFileSync(path.join(root, 'supabase/propuestas/20261210000100_visitas_documentos.sql'),'utf8')); await bench('r3'); }
finally { await c.end(); await S.stop(); }
