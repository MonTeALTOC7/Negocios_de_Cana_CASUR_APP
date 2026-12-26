/* Sincronización de Cosecha entre equipos.
   Los registros (archivos fuente, cargas de báscula y decisiones) son inmutables: sincronizar es traer los que faltan y enviar los
   propios. No hay nada que sobrescribir, así que repetir, cortar a la mitad o cruzar dos equipos da el mismo resultado. Las
   decisiones contradictorias no las resuelve el servidor ni el orden de llegada: las detecta program.js y las resuelve una persona.
   Sin conexión se trabaja con lo último recibido; lo propio queda en el equipo y sale solo al volver la conexión. */
export const PROTOCOL = 1;
const CLASSES = ['sources', 'loads', 'decisions'], TRANSIENT = new Set(['cupo', 'envio']);
const hex = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
const bytes = text => new TextEncoder().encode(text).length;
class SyncError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }
const MESSAGES = {red: 'Sin conexión. Se usa la última información recibida.', sesion: 'La sesión venció. Iniciá sesión de nuevo.', permiso: 'Esta cuenta no está autorizada en Cosecha.', clave: 'El correo o la contraseña no coinciden.', servicio: 'El servicio no respondió. Se vuelve a intentar solo.', version: 'Hay una versión más nueva de la app. Actualizá este equipo.'};
const fail = kind => new SyncError(kind, MESSAGES[kind]);

/**
 * @param config {url, key} · @param store {getMeta, setMeta, read, add} · @param validate (clase, registro) => boolean
 * @param version versión de la app: si cambia, se vuelve a recorrer el servidor por si antes hubo registros que no se entendían.
 */
export function createSync({config, store, validate, version = '', fetch: f = (...a) => fetch(...a), now = () => Date.now(), timeout = 30000}) {
  const configured = !!(config?.url && config?.key), base = configured ? String(config.url).replace(/\/+$/, '') : '';
  let running = null, listeners = new Set(), state = null;
  const emit = () => { for (const l of listeners) try { l(snapshot()); } catch { /* quien escucha no detiene la sincronización */ } };
  const load = async () => state ??= {cursor: 0, known: [], rejected: {}, session: null, member: null, role: null, name: null, last: null, version, ...(await store.getMeta('sync') || {})};
  const persist = async () => { await store.setMeta('sync', state); emit(); };
  const snapshot = () => ({configured, signedIn: !!state?.session, member: state?.member ?? null, role: state?.role || null, name: state?.name || null, last: state?.last || null, busy: !!running, rejected: Object.keys(state?.rejected || {}).length, cursor: state?.cursor || 0});

  async function http(path, {body, token, headers = {}} = {}) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout); let res;
    try { res = await f(base + path, {method: 'POST', headers: {apikey: config.key, 'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers}, body: JSON.stringify(body ?? {}), signal: ctl.signal}); }
    catch { throw fail('red'); } finally { clearTimeout(timer); }
    let data = null; try { data = await res.json(); } catch { /* sin cuerpo */ }
    return {status: res.status, ok: res.ok, data};
  }
  const keep = t => ({access: t.access_token, refresh: t.refresh_token, expires: now() + (Number(t.expires_in) || 3600) * 1000});
  async function token() {
    const s = state.session; if (!s) throw fail('sesion');
    if (s.expires - 60000 > now()) return s.access;
    const r = await http('/auth/v1/token?grant_type=refresh_token', {body: {refresh_token: s.refresh}});
    if (r.status >= 500) throw fail('servicio');
    if (!r.ok || !r.data?.access_token) { state.session = null; await persist(); throw fail('sesion'); }
    state.session = keep(r.data); await persist(); return state.session.access;
  }
  async function rpc(name, args = {}, again = true) {
    const r = await http('/rest/v1/rpc/' + name, {body: args, token: await token(), headers: {'Content-Profile': 'cosecha_api'}});
    if (r.status === 401 && again) { state.session.expires = 0; return rpc(name, args, false); }
    if (r.status === 401) { state.session = null; await persist(); throw fail('sesion'); }
    if (r.status === 403 || r.data?.code === '42501') throw fail('permiso');
    if (!r.ok) throw fail('servicio');
    return r.data;
  }

  async function pull() {
    let got = 0, skipped = 0;
    for (let guard = 0; guard < 10000; guard++) {
      const page = await rpc('traer', {p_desde: state.cursor, p_limite: 200}), fresh = {sources: [], loads: [], decisions: []}, ids = [];
      for (const row of page.registros || []) {
        let rec = null;
        try { if (CLASSES.includes(row.clase) && await hex(row.contenido) === row.sha256) rec = JSON.parse(row.contenido); } catch { rec = null; }
        // Lo que no se reconoce (otra versión, contenido dañado) no entra y no detiene lo demás.
        if (!rec || rec.id !== row.id || !validate(row.clase, rec)) { skipped++; continue; }
        fresh[row.clase].push(rec); ids.push(rec.id);
      }
      if (ids.length) { const added = await store.add(fresh); got += CLASSES.reduce((n, c) => n + (added[c] || 0), 0); }
      const known = new Set(state.known); ids.forEach(i => known.add(i)); state.known = [...known];
      if (!(page.hasta > state.cursor)) break;
      state.cursor = page.hasta; await persist();
      if (!page.mas) break;
    }
    return {got, skipped};
  }
  const mayPush = clase => state.role === 'administrador' || (state.role === 'operador' && clase === 'decisions');
  async function pending() { const data = await store.read(), known = new Set(state.known); return CLASSES.flatMap(c => data[c].filter(r => !known.has(r.id)).map(r => ({clase: c, rec: r}))); }
  async function push(limits) {
    const maxRec = limits.tope_registro || 3e6, maxBytes = (limits.tope_envio || 6e6) * 0.8, maxN = Math.min(limits.tope_envio_registros || 200, 200);
    const queue = (await pending()).filter(x => mayPush(x.clase) && !(state.rejected[x.rec.id] && !TRANSIENT.has(state.rejected[x.rec.id])));
    let sent = 0;
    while (queue.length) {
      const batch = []; let size = 0;
      while (queue.length && batch.length < maxN) {
        const {clase, rec} = queue[0], contenido = JSON.stringify(rec), n = bytes(contenido);
        if (n > maxRec) { state.rejected[rec.id] = 'tamano'; queue.shift(); continue; }
        if (batch.length && size + n > maxBytes) break;
        batch.push({id: rec.id, clase, zafra: rec.zafra ?? null, contenido, sha256: await hex(contenido)}); size += n; queue.shift();
      }
      if (!batch.length) break;
      const r = await rpc('enviar', {p_registros: batch, p_equipo: await store.getMeta('device')});
      const known = new Set(state.known); for (const id of [...(r.agregados || []), ...(r.repetidos || [])]) { known.add(id); delete state.rejected[id]; }
      state.known = [...known]; sent += (r.agregados || []).length;
      for (const x of r.rechazados || []) if (x.id) state.rejected[x.id] = x.motivo || 'rechazado';
      await persist();
      if ((r.rechazados || []).some(x => x.motivo === 'cupo')) break;
    }
    return {sent};
  }

  /** Un ciclo completo: traer y después enviar. Si ya hay uno en marcha, se espera ese. */
  function run() {
    return running ??= (async () => {
      await load(); emit();
      if (!configured) return {ok: false, kind: 'sin-servicio'};
      if (!state.session) return {ok: false, kind: 'sesion'};
      try {
        const st = await rpc('estado');
        if (st.protocolo > PROTOCOL) throw fail('version');
        state.member = !!st.miembro; state.role = st.rol || null; state.name = st.nombre || null;
        if (!st.miembro) { await persist(); throw fail('permiso'); }
        if (state.version !== version) { state.cursor = 0; state.version = version; }
        const a = await pull(), b = await push(st);
        state.last = {at: new Date(now()).toISOString(), ok: true, got: a.got, sent: b.sent, skipped: a.skipped}; await persist();
        return {ok: true, ...a, ...b};
      } catch (e) {
        const kind = e instanceof SyncError ? e.kind : 'servicio';
        state.last = {...(state.last || {}), error: kind, message: MESSAGES[kind], triedAt: new Date(now()).toISOString(), ok: false}; await persist();
        return {ok: false, kind, message: MESSAGES[kind]};
      }
    })().finally(() => { running = null; emit(); });
  }
  async function signIn(email, password) {
    await load(); if (!configured) throw fail('servicio');
    const r = await http('/auth/v1/token?grant_type=password', {body: {email, password}});
    if (r.status >= 500) throw fail('servicio');
    if (!r.ok || !r.data?.access_token) throw fail('clave');
    state.session = keep(r.data); state.member = null; await persist();
    const out = await run();
    // Una cuenta que no está autorizada no deja sesión abierta en el equipo.
    if (!out.ok && out.kind === 'permiso') { await signOut(); throw fail('permiso'); }
    return out;
  }
  async function signOut() {
    await load(); const s = state.session; state.session = null; state.member = null; state.role = null; state.name = null; await persist();
    if (s) try { await http('/auth/v1/logout', {token: s.access}); } catch { /* sin conexión: la sesión local ya se cerró */ }
  }
  return {configured, run, signIn, signOut, status: async () => { await load(); return {...snapshot(), pending: configured && state.session ? (await pending()).length : 0}; }, rejected: async () => ({...(await load()).rejected}), subscribe: l => { listeners.add(l); return () => listeners.delete(l); }};
}
