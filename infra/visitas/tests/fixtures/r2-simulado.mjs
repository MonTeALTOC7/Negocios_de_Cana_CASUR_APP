// R2 simulado para probar r2-lote.mjs sin Cloudflare: imita «wrangler r2 object get|put|delete <bucket>/<clave> --remote»
// sobre la carpeta FAKE_R2_DIR (<carpeta>/<bucket>/<clave>). FAKE_R2_FALLA=<sha> hace fallar la eliminación de ese objeto.
import fs from 'node:fs';
import path from 'node:path';
const [, , r2, object, op, target, ...rest] = process.argv;
if (r2 !== 'r2' || object !== 'object' || !rest.includes('--remote')) { console.error('uso no previsto'); process.exit(2); }
const file = path.join(process.env.FAKE_R2_DIR, target), opt = k => rest[rest.indexOf(k) + 1];
if (op === 'get') { if (!fs.existsSync(file)) { console.error('The specified key does not exist.'); process.exit(1); } fs.copyFileSync(file, opt('--file')); }
else if (op === 'delete') { if (process.env.FAKE_R2_FALLA && target.endsWith(process.env.FAKE_R2_FALLA)) { console.error('Internal error'); process.exit(1); } fs.rmSync(file, {force: true}); }
else if (op === 'put') { fs.mkdirSync(path.dirname(file), {recursive: true}); fs.copyFileSync(opt('--file'), file); }
else process.exit(2);
