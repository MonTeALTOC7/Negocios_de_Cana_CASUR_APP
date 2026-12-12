// SOLO DESARROLLO · Piezas comunes de los perfiladores de CPU en workerd (tools/perfilar-carga.mjs y
// tools/perfilar-arranque.mjs): archivos sintéticos, R2 externo que verifica el SHA-256 fuera del hilo del Worker y
// cliente del perfilador V8 por el inspector de workerd.
import crypto from 'node:crypto';
import http from 'node:http';

/* ---------- Archivos sintéticos válidos: cabecera real de JPEG/PNG + datos incompresibles hasta el tamaño pedido ---------- */
export function synth(type, size) {
  const body = crypto.randomBytes(size);
  if (type === 'image/jpeg') { body.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]); body.set([0xff, 0xd9], size - 2); }
  else if (type === 'image/png') body.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  else if (type === 'application/pdf') body.set(Buffer.from('%PDF-1.7\n'));
  return body;
}
export const sha = b => crypto.createHash('sha256').update(b).digest('hex');
/* PDF válido de tamaño aproximado `bytes` (igual que tools/medir-validacion-pdf.mjs): catálogo, páginas y un flujo grande. */
export function paddedPdf(bytes) {
  const head = Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1');
  const o1 = Buffer.from('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'), o2 = Buffer.from('2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n');
  const data = crypto.randomBytes(Math.max(0, bytes - 400));
  const o3 = Buffer.concat([Buffer.from(`3 0 obj\n<< /Length ${data.length} >>\nstream\n`), data, Buffer.from('\nendstream\nendobj\n')]);
  const offs = [head.length, head.length + o1.length, head.length + o1.length + o2.length], body = Buffer.concat([head, o1, o2, o3]);
  const xref = `xref\n0 4\n0000000000 65535 f \n${offs.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`;
  return Buffer.concat([body, Buffer.from(xref + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`)]);
}
/* Casos PDF: los de tests/fixtures/pdf (únicos por repetición agregando espacios finales, admitidos tras %%EOF) y
   generados de 1 MB y 2,5 MiB. */

/* ---------- R2 externo: verifica el SHA-256 declarado (como el binding real con la opción sha256) ---------- */
export function startR2(port) {
  const store = new Map();
  const srv = http.createServer((req, res) => {
    const key = decodeURIComponent(req.url.slice(1));
    if (req.method === 'PUT') {
      const h = crypto.createHash('sha256'), parts = []; let n = 0;
      req.on('data', c => { h.update(c); parts.push(c); n += c.length; });
      req.on('end', () => {
        const got = h.digest('hex'), want = req.headers['x-sha256'];
        if (want && want !== got) { res.writeHead(400, {'content-type': 'application/json'}); return res.end(JSON.stringify({code: 10037, message: 'The SHA-256 checksum you specified did not match what we received.'})); }
        store.set(key, {bytes: Buffer.concat(parts), type: req.headers['x-type'] || '', sha: got});
        res.writeHead(200, {'content-type': 'application/json'}); res.end(JSON.stringify({key, size: n, sha256: got}));
      });
      return;
    }
    const o = store.get(key);
    if (!o) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {'content-type': 'application/json', 'x-size': o.bytes.length, 'x-sha256': o.sha, 'x-type': o.type});
    res.end(req.method === 'HEAD' ? undefined : o.bytes);
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r({store, stop: () => new Promise(q => srv.close(q))})));
}
export const R2_WRAPPER = `
const hexToBuf = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16)).buffer;
const obj = (key, j) => ({key, size: j.size, checksums: {sha256: hexToBuf(j.sha256)}, httpMetadata: {contentType: j.type || ''}});
class R2Remoto {
  constructor(env) { this.base = env.R2_URL; }
  async put(key, value, opts = {}) {
    const s = opts.sha256 == null ? '' : typeof opts.sha256 === 'string' ? opts.sha256 : [...new Uint8Array(opts.sha256)].map(b => b.toString(16).padStart(2, '0')).join('');
    const r = await fetch(this.base + encodeURIComponent(key), {method: 'PUT', body: value, headers: {'x-sha256': s, 'x-type': opts.httpMetadata?.contentType || ''}});
    const j = await r.json();
    if (!r.ok) throw new Error('put: ' + j.message + ' (' + j.code + ')');
    return obj(key, j);
  }
  async head(key) { const r = await fetch(this.base + encodeURIComponent(key), {method: 'HEAD'}); return r.ok ? obj(key, {size: Number(r.headers.get('x-size')), sha256: r.headers.get('x-sha256'), type: r.headers.get('x-type')}) : null; }
  async get(key) { const r = await fetch(this.base + encodeURIComponent(key)); if (!r.ok) return null; const o = obj(key, {size: Number(r.headers.get('x-size')), sha256: r.headers.get('x-sha256'), type: r.headers.get('x-type')}); o.body = r.body; return o; }
  async list() { return {objects: []}; }
}
export default function (env) { return new R2Remoto(env); }`;

/* ---------- Cliente CDP (inspector de workerd) ---------- */
export async function profiler(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); const p = pend.get(m.id); if (p) { pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, {res, rej}); ws.send(JSON.stringify({id: i, method, params})); });
  await send('Profiler.enable'); await send('Profiler.setSamplingInterval', {interval: 50});
  return {
    async measure(fn, topN = 4) {
      await send('Profiler.start'); let out;
      try { out = await fn(); } finally { var {profile} = await send('Profiler.stop'); }
      const byId = new Map(profile.nodes.map(n => [n.id, n])); let cpu = 0; const self = new Map();
      for (let i = 0; i < profile.samples.length; i++) {
        const d = (profile.timeDeltas[i + 1] ?? 0) / 1000, n = byId.get(profile.samples[i]), name = n.callFrame.functionName || '(anónima)';
        if (name === '(idle)') continue;
        cpu += d; self.set(name, (self.get(name) || 0) + d);
      }
      return {out, cpu, top: [...self].sort((a, b) => b[1] - a[1]).slice(0, topN).map(([k, v]) => `${k} ${v.toFixed(2)}`)};
    },
    close: () => ws.close(),
  };
}

