// Servidor de DESARROLLO del protocolo de sincronización de Visitas (docs/VISITAS_SINCRONIZACION.md).
// NO es un backend operativo: corre solo en 127.0.0.1, guarda en memoria, usa usuarios de prueba y sirve para validar el
// cliente (cola, idempotencia, conflictos, archivos, reintentos y control de acceso). No contiene credenciales reales.
// Uso: node tools/visitas-sync-dev-server.mjs [--port 4610]
import http from 'node:http';
import crypto from 'node:crypto';

const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || 4610;
const USERS = {   // usuarios SINTÉTICOS de prueba
  'tecnico.a': {password: 'prueba-a', user: {id: 'u-a', username: 'tecnico.a', name: 'Técnico A (prueba)', role: 'tecnico'}},
  'tecnico.b': {password: 'prueba-b', user: {id: 'u-b', username: 'tecnico.b', name: 'Técnico B (prueba)', role: 'tecnico'}},
  'supervisor': {password: 'prueba-s', user: {id: 'u-s', username: 'supervisor', name: 'Supervisor (prueba)', role: 'supervisor'}},
};
const sessions = new Map(), records = new Map(), blobs = new Map(), log = [];
let seq = 0;
const faults = {blobPuts: 0, changes: 0};   // fallas inyectadas por QA (POST /__dev/fault)
const json = (res, code, body) => { res.writeHead(code, {'Content-Type': 'application/json'}); res.end(JSON.stringify(body)); };
const readBody = req => new Promise(r => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const visible = (user, rec) => user.role === 'supervisor' || rec.owner === user.id;

http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Photo-Id');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, HEAD, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__dev/fault' && req.method === 'POST') { Object.assign(faults, JSON.parse(await readBody(req) || '{}')); json(res, 200, faults); return; }
  if (url.pathname === '/__dev/state') { json(res, 200, {records: [...records.values()].map(r => ({store: r.store, id: r.id, rev: r.rev, owner: r.owner, seq: r.seq})), blobs: [...blobs.keys()], log}); return; }
  if (url.pathname === '/auth/login' && req.method === 'POST') {
    const {username, password} = JSON.parse(await readBody(req) || '{}'), u = USERS[username];
    if (!u || u.password !== password) { json(res, 401, {error: 'credenciales'}); return; }
    const token = crypto.randomBytes(24).toString('hex'); sessions.set(token, u.user); json(res, 200, {token, user: u.user}); return;
  }
  const user = sessions.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!user) { json(res, 401, {error: 'sin sesión'}); return; }
  if (url.pathname === '/v1/changes' && req.method === 'POST') {
    if (faults.changes > 0) { faults.changes--; json(res, 503, {error: 'falla inyectada'}); return; }
    const {changes = [], deviceId} = JSON.parse(await readBody(req)), results = [];
    for (const c of changes) {
      const key = `${c.store}:${c.id}`, cur = records.get(key);
      if (cur && !visible(user, cur)) { results.push({store: c.store, id: c.id, status: 'forbidden', message: 'Registro de otro técnico'}); continue; }
      if (c.store === 'photos' && c.data?.sha256 && !blobs.has(c.data.sha256)) { results.push({store: c.store, id: c.id, status: 'rejected', message: 'Falta el archivo original'}); continue; }
      const same = cur && cur.rev === c.rev && JSON.stringify(cur.data) === JSON.stringify(c.data);
      if (same) { results.push({store: c.store, id: c.id, status: 'ok', remoteRev: cur.rev, idempotent: true}); continue; }   // reenvío: no duplica
      if (cur && cur.rev !== c.baseRev) { results.push({store: c.store, id: c.id, status: 'conflict', remoteRev: cur.rev, remote: cur.data}); continue; }
      const rec = {store: c.store, id: c.id, rev: Math.max(c.rev || 0, (cur?.rev || 0) + 1), data: null, owner: cur?.owner || user.id, seq: ++seq, deviceId, deleted: !!c.deleted};
      rec.data = {...c.data, rev: rec.rev}; records.set(key, rec); log.push({at: Date.now(), user: user.id, key, rev: rec.rev});
      results.push({store: c.store, id: c.id, status: 'ok', remoteRev: rec.rev});
    }
    json(res, 200, {results}); return;
  }
  if (url.pathname === '/v1/changes' && req.method === 'GET') {
    const since = Number(url.searchParams.get('since') || 0), limit = Number(url.searchParams.get('limit') || 200);
    const list = [...records.values()].filter(r => r.seq > since && visible(user, r)).sort((a, b) => a.seq - b.seq);
    const page = list.slice(0, limit);
    json(res, 200, {changes: page.map(r => ({store: r.store, id: r.id, rev: r.rev, data: r.data})), cursor: page.at(-1)?.seq ?? since, hasMore: list.length > limit}); return;
  }
  const m = url.pathname.match(/^\/v1\/blobs\/([0-9a-f]{64})$/);
  if (m) {
    const sha = m[1];
    if (req.method === 'HEAD') { res.writeHead(blobs.has(sha) ? 200 : 404).end(); return; }
    if (req.method === 'GET') { const b = blobs.get(sha); if (!b) { res.writeHead(404).end(); return; } res.writeHead(200, {'Content-Type': b.type}); res.end(b.bytes); return; }
    if (req.method === 'PUT') {
      const bytes = await readBody(req);
      if (faults.blobPuts > 0) { faults.blobPuts--; json(res, 500, {error: 'carga interrumpida (falla inyectada)'}); return; }
      const got = crypto.createHash('sha256').update(bytes).digest('hex');
      if (got !== sha) { json(res, 422, {error: 'El contenido no coincide con su SHA-256'}); return; }
      blobs.set(sha, {bytes, type: req.headers['content-type'] || 'application/octet-stream', owner: user.id}); json(res, 201, {sha256: sha, size: bytes.length}); return;
    }
  }
  json(res, 404, {error: 'no encontrado'});
}).listen(port, '127.0.0.1', () => console.log(`Servidor de DESARROLLO de sincronización en http://127.0.0.1:${port} (memoria, usuarios de prueba)`));
