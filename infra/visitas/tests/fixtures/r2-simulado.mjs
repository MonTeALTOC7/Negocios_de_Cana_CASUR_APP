// R2 simulado (API S3) para probar r2-lote.mjs sin Cloudflare: imita `aws s3api head-object|get-object|put-object|
// delete-object|list-objects-v2` sobre FAKE_R2_DIR/<bucket>/<clave>, con metadatos en <clave>.__meta (tipo, metadatos
// propios con claves en minúsculas como los devuelve S3, suma SHA-256 de R2). FAKE_R2_PAGINA fuerza la paginación del
// listado; FAKE_R2_FALLA=<sha> hace fallar la eliminación de ese objeto;
// FAKE_R2_DENEGAR=<op,op> responde 403 AccessDenied en esas operaciones (token sin permiso); un bucket inexistente da NoSuchBucket. Errores con el formato de la AWS CLI (código 254).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const [, , s3api, op, ...args] = process.argv;
const VAL = new Set(['--bucket', '--key', '--checksum-mode', '--endpoint-url', '--region', '--output', '--body', '--content-type', '--metadata', '--checksum-sha256', '--continuation-token', '--max-keys']);
const opt = {}, pos = [];
for (let i = 0; i < args.length; i++) { if (VAL.has(args[i])) opt[args[i]] = args[++i]; else if (args[i].startsWith('--')) opt[args[i]] = true; else pos.push(args[i]); }
if (s3api !== 's3api' || !opt['--endpoint-url'] || opt['--region'] !== 'auto') { console.error('uso no previsto'); process.exit(2); }
const root = path.join(process.env.FAKE_R2_DIR, opt['--bucket']), file = opt['--key'] ? path.join(root, opt['--key']) : null;
const err = (code, msg) => { console.error(`An error occurred (${code}) when calling the ${op} operation: ${msg}`); process.exit(254); };
if ((process.env.FAKE_R2_DENEGAR || '').split(',').includes(op)) err('AccessDenied', 'Access Denied');
if (!fs.existsSync(root)) err(op === 'head-object' ? 404 : 'NoSuchBucket', op === 'head-object' ? 'Not Found' : 'The specified bucket does not exist');
const meta = f => fs.existsSync(f + '.__meta') ? JSON.parse(fs.readFileSync(f + '.__meta', 'utf8')) : {};
const headOf = f => { const m = meta(f), b = fs.readFileSync(f); return {ContentLength: b.length, ETag: '"' + crypto.createHash('md5').update(b).digest('hex') + '"', ContentType: m.ContentType,
  Metadata: m.Metadata || {}, ...(opt['--checksum-mode'] === 'ENABLED' && m.ChecksumSHA256 ? {ChecksumSHA256: m.ChecksumSHA256} : {}), LastModified: m.LastModified}; };
const walk = d => !fs.existsSync(d) ? [] : fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.__meta') ? [] : [path.join(d, e.name)]);
if (op === 'head-object') { if (!fs.existsSync(file)) err(404, 'Not Found'); console.log(JSON.stringify(headOf(file))); }
else if (op === 'get-object') { if (!fs.existsSync(file)) err('NoSuchKey', 'The specified key does not exist.'); fs.copyFileSync(file, pos[0]); console.log(JSON.stringify(headOf(file))); }
else if (op === 'put-object') {
  const body = fs.readFileSync(opt['--body']), sum = crypto.createHash('sha256').update(body).digest('base64');
  if (opt['--checksum-sha256'] && opt['--checksum-sha256'] !== sum) err('BadDigest', 'The SHA-256 you specified did not match the calculated checksum.');
  const md = Object.fromEntries(Object.entries(JSON.parse(opt['--metadata'] || '{}')).map(([k, v]) => [k.toLowerCase(), v]));
  fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, body);
  fs.writeFileSync(file + '.__meta', JSON.stringify({ContentType: opt['--content-type'] || 'binary/octet-stream', Metadata: md, ...(opt['--checksum-sha256'] ? {ChecksumSHA256: sum} : {}), LastModified: new Date().toISOString()}));
  console.log(JSON.stringify({ETag: '"x"'}));
}
else if (op === 'delete-object') { if (process.env.FAKE_R2_FALLA && opt['--key'].endsWith(process.env.FAKE_R2_FALLA)) err('InternalError', 'We encountered an internal error.'); fs.rmSync(file, {force: true}); fs.rmSync(file + '.__meta', {force: true}); console.log('{}'); }
else if (op === 'list-objects-v2') {
  const all = walk(root).map(f => ({Key: path.relative(root, f).split(path.sep).join('/'), Size: fs.statSync(f).size, ETag: '"e"', LastModified: meta(f).LastModified || null})).sort((a, b) => a.Key.localeCompare(b.Key));
  const n = Number(opt['--max-keys'] || process.env.FAKE_R2_PAGINA || 1000), from = Number(opt['--continuation-token'] || 0), page = all.slice(from, from + n);
  console.log(JSON.stringify({...(page.length ? {Contents: page} : {}), IsTruncated: from + n < all.length, ...(from + n < all.length ? {NextContinuationToken: String(from + n)} : {})}));
}
else process.exit(2);
