/* Distribución de los datos de Cosecha: un solo origen oficial y todos los equipos al día sin hacer nada.
   · Consultar es público: el equipo pregunta si hay algo nuevo y descarga solo lo que le falta. No hay cuenta ni sesión.
   · Publicar es de quien administra, con su cuenta; lo comprueba el servidor.
   Los registros (archivos fuente, cargas de báscula y decisiones) son inmutables y llegan en orden, cada uno encadenado con el anterior. El equipo
   rehace la cadena antes de guardar: si algo falta, sobra o está dañado no aplica nada y sigue con lo último válido. Sin conexión, igual. */
export const PROTOCOL = 2;
const CLASSES = ['sources', 'loads', 'decisions'], TRANSIENT = new Set(['cupo', 'envio']), WRITERS = new Set(['administrador', 'operador']);
const hex = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
const bytes = text => new TextEncoder().encode(text).length;
export const link = (chain, row) => hex(`${chain}|${row.id}|${row.clase}|${row.sha256}`);
class SyncError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }
const MESSAGES = {red: 'Sin conexión. Se usa la última información recibida.', sesion: 'La sesión de administración venció. Iniciá sesión de nuevo para publicar.', permiso: 'Esta cuenta no está autorizada para administrar Cosecha.', clave: 'El correo o la contraseña no coinciden.', servicio: 'El servicio no respondió. Se vuelve a intentar solo.', version: 'Los datos nuevos necesitan una versión más nueva de la app. Se conserva lo último recibido.', danado: 'La actualización llegó incompleta o dañada. Se conserva lo último recibido y se vuelve a intentar.', antigua: 'El servicio ofrece datos anteriores a los que ya tiene este equipo. Se conservan los más nuevos.'};
const fail = kind => new SyncError(kind, MESSAGES[kind]), fresh = () => ({sources: [], loads: [], decisions: []});
const EMPTY = {cursor: 0, cadena: '', known: [], aside: [], rejected: {}, session: null, role: null, name: null, admin: false, approved: false, open: false, last: null, received: null};
/** De a uno: ni dos ciclos ni un ciclo y un cambio de sesión a la vez, aunque haya varias ventanas (la app raíz y Cosecha comparten la misma base). */
let line = Promise.resolve();
const alone = f => { if (globalThis.navigator?.locks?.request) return navigator.locks.request('casur-cosecha-sync', f); const r = line.then(f); line = r.catch(() => {}); return r; };

/**
 * @param config {url, key, epoch} · @param store {getMeta, setMeta, readEvery, apply} · @param validate (clase, registro) => boolean
 */
export function createSync({config, store, validate, fetch: f = (...a) => fetch(...a), now = () => Date.now(), timeout = 60000}) {
  const configured = !!(config?.url && config?.key), base = configured ? String(config.url).replace(/\/+$/, '') : '', listeners = new Set();
  let running = null, state = null, stage = null;
  const persist = () => store.setMeta('sync', state), stamp = () => new Date(now()).toISOString();
  /** `epoch`: si alguna vez el servicio se vuelve a crear desde cero, cambiarla en la configuración hace que cada equipo empiece de nuevo. */
  const saved = async () => { const s = {...EMPTY, ...(await store.getMeta('sync') || {})}; return (s.epoch || '') === (config?.epoch || '') ? s : {...EMPTY, session: s.session, admin: s.admin, epoch: config.epoch || ''}; };
  /** Lo guardado manda: se lee al empezar cada ciclo y cada cambio, ya con el turno tomado. */
  const load = async () => { state = await saved(); if ((state.epoch || '') !== ((await store.getMeta('sync'))?.epoch || '')) await persist(); return state; }, edit = f => alone(async () => { await load(); const out = await f(); await persist(); return out; });
  const writer = () => state.admin && !!state.session;
  const snapshot = (s = state) => ({configured, signedIn: !!s?.session, admin: !!s?.admin, approved: !!s?.approved, role: s?.role || null, name: s?.name || null, last: s?.last || null, received: s?.received || null, busy: !!running, rejected: Object.keys(s?.rejected || {}).length, cursor: s?.cursor || 0});
  const emit = () => { for (const l of listeners) try { l(snapshot()); } catch { /* quien escucha no detiene la sincronización */ } };

  async function http(path, {body, token, headers = {}} = {}) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await f(base + path, {method: 'POST', cache: 'no-store', headers: {apikey: config.key, 'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers}, body: JSON.stringify(body ?? {}), signal: ctl.signal});
      const text = await res.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { if (res.ok) throw fail('danado'); } return {status: res.status, ok: res.ok, data};
    } catch (e) { throw e instanceof SyncError ? e : fail('red'); } finally { clearTimeout(timer); }
  }
  const keep = t => ({access: t.access_token, refresh: t.refresh_token, expires: now() + (Number(t.expires_in) || 3600) * 1000});
  /** La sesión de quien administra. Si venció y no se pudo renovar, el equipo sigue siendo de administración y guarda lo pendiente. */
  async function token() {
    const s = state.session; if (!s) throw fail('sesion'); if (s.expires - 60000 > now()) return s.access;
    const r = await http('/auth/v1/token?grant_type=refresh_token', {body: {refresh_token: s.refresh}});
    if (r.status >= 500 || r.status === 429) throw fail('servicio');
    if (!r.ok || !r.data?.access_token) { state.session = null; await persist(); throw fail('sesion'); }
    state.session = keep(r.data); await persist(); return state.session.access;
  }
  async function rpc(name, args = {}, own = false, again = true) {
    const r = await http('/rest/v1/rpc/' + name, {body: args, ...(own ? {token: await token()} : {}), headers: {'Content-Profile': 'cosecha_api'}});
    if (own && r.status === 401) { if (again) { state.session.expires = 0; return rpc(name, args, own, false); } state.session = null; await persist(); throw fail('sesion'); }
    if (own && (r.status === 403 || r.data?.code === '42501')) throw fail('permiso');
    if (!r.ok || !r.data) throw fail('servicio'); return r.data;
  }

  /** Descarga lo que falta hasta lo último publicado, lo verifica entero y recién entonces lo guarda, todo junto. Si se corta, lo ya verificado se aprovecha en el próximo intento. */
  async function pull(goal) {
    if (stage?.from !== state.cursor || !goal || goal < stage.cursor) stage = {from: state.cursor, cursor: state.cursor, cadena: state.cadena, records: fresh(), ids: []};
    const s = stage;
    for (let guard = 0; s.cursor < goal; guard++) {
      const page = await rpc('traer', {p_desde: s.cursor, p_limite: 200}), rows = page.registros; if (!Array.isArray(rows) || !rows.length || guard > 10000) { stage = null; throw fail('danado'); }
      for (const row of rows) {
        if (row.seq > goal) break;   // publicado mientras se descargaba: puede no estar completo; se trae en la próxima vuelta
        let rec = null; const good = CLASSES.includes(row.clase) && row.seq > s.cursor && await hex(row.contenido) === row.sha256 && await link(s.cadena, row) === row.cadena; if (good) try { rec = JSON.parse(row.contenido); } catch { rec = null; }
        if (rec?.id !== row.id) { stage = null; throw fail('danado'); } if (!validate(row.clase, rec)) { stage = null; throw fail('version'); }
        s.records[row.clase].push(rec); s.ids.push(rec.id); s.cursor = row.seq; s.cadena = row.cadena;
      }
    }
    if (!s.ids.length) return 0;
    const next = {...state, cursor: s.cursor, cadena: s.cadena, known: [...new Set([...state.known, ...s.ids])], received: {...state.received, at: stamp()}}, got = await store.apply(s.records, next, s.from);
    stage = null; if (got === null) { await load(); return 0; } state = next; return s.ids.length;
  }
  /** Lo que está en el equipo, se puede publicar y no está publicado ni se dejó aparte. Quien solo registra decisiones no publica archivos ni báscula. */
  async function own(s = state) { const data = await store.readEvery(), known = new Set([...s.known, ...s.aside]); return CLASSES.filter(c => c === 'decisions' || s.role !== 'operador').flatMap(c => data[c].filter(r => !known.has(r.id)).map(r => ({clase: c, rec: r}))); }
  async function push(limits) {
    const maxRec = limits.tope_registro || 3e6, maxBytes = (limits.tope_envio || 6e6) * 0.8, maxN = Math.min(limits.tope_envio_registros || 200, 200), queue = (await own()).filter(x => !(state.rejected[x.rec.id] && !TRANSIENT.has(state.rejected[x.rec.id])));
    let sent = 0, behind = 0;
    const send = async (rows, final) => { if (!final) { state.open = true; await persist(); } const r = await rpc('enviar', {p_registros: rows, p_equipo: await store.getMeta('device'), p_final: final}, true); if (final) state.open = false; return r; };
    while (queue.length) {
      const batch = []; let size = 0;
      while (queue.length && batch.length < maxN) {
        const {clase, rec} = queue[0], contenido = JSON.stringify(rec), n = bytes(contenido);
        if (n > maxRec || !validate(clase, rec)) { state.rejected[rec.id] = n > maxRec ? 'tamano' : 'forma'; queue.shift(); continue; }   // lo que otro equipo no podría leer no se publica
        if (batch.length && size + n > maxBytes) break;
        batch.push({id: rec.id, clase, zafra: rec.zafra ?? null, contenido, sha256: await hex(contenido)}); size += n; queue.shift();
      }
      if (!batch.length) break;
      const r = await send(batch, !queue.length), added = new Set(r.agregados || []);
      // Lo que se acaba de publicar ya está en el equipo: si nadie publicó en el medio, se avanza sin volver a descargarlo.
      let chain = state.cadena; for (const row of batch) if (added.has(row.id)) chain = await link(chain, row);
      const known = new Set(state.known); for (const id of [...added, ...(r.repetidos || [])]) { known.add(id); delete state.rejected[id]; }
      state.known = [...known]; sent += added.size; if (r.previo === state.cursor && chain === r.cadena) { state.cursor = r.ultimo; state.cadena = chain; } else behind = r.ultimo;
      for (const x of r.rechazados || []) if (x.id) state.rejected[x.id] = x.motivo || 'rechazado';
      await persist(); if ((r.rechazados || []).some(x => x.motivo === 'cupo')) break;
    }
    if (state.open && !queue.length) { await send([], true); await persist(); }   // la última tanda no llegó a cerrar la publicación
    return {sent, got: behind > state.cursor && !state.open ? await pull(behind) : 0};
  }

  async function cycle() {
    await load(); let trouble = null, st;
    if (writer()) try { st = await rpc('estado', {}, true); } catch (e) { if (!['sesion', 'permiso'].includes(e.kind)) throw e; trouble = e; }
    st ??= await rpc('estado'); if (st.protocolo > PROTOCOL) throw fail('version');
    if (writer()) { state.role = st.rol || null; state.name = st.nombre || null; if (!WRITERS.has(state.role)) { Object.assign(state, {admin: false, approved: false, session: null}); trouble = fail('permiso'); } }
    // Quien publica puede ir adelante de lo cerrado: su propia publicación, todavía abierta.
    if (Math.max(st.ultimo, st.recibido || 0) < state.cursor || (st.ultimo === state.cursor && st.ultimo && st.cadena !== state.cadena)) throw fail('antigua');
    let got = await pull(st.ultimo), sent = 0, hold = 0;
    state.received = {at: null, ...state.received, publicado: st.publicado || null, ultimo: st.ultimo};
    if (writer() && !trouble) {
      // Un equipo que ya tenía información no la publica sin que la persona la haya visto y respaldado.
      if (!state.approved) { hold = (await own()).length; if (!hold) state.approved = true; }
      if (state.approved) { const p = await push(st); sent = p.sent; got += p.got; if (sent) state.received = {...state.received, publicado: stamp()}; }
    } else if (state.admin) trouble ??= fail('sesion');
    state.last = {at: stamp(), ok: !trouble, got, sent, hold, ...(trouble ? {error: trouble.kind, message: trouble.message} : {})}; await persist();
    return trouble ? {ok: false, kind: trouble.kind, message: trouble.message, got, sent, hold} : {ok: true, got, sent, hold};
  }
  /** Un ciclo completo: ver si hay algo nuevo, traerlo y, en un equipo de administración, publicar lo propio. Si ya hay uno en marcha, se espera ese. */
  function run() {
    if (!configured) return Promise.resolve({ok: false, kind: 'sin-servicio', got: 0, sent: 0});
    return running ??= alone(async () => { emit(); try { return await cycle(); } catch (e) {
      const kind = e instanceof SyncError ? e.kind : 'servicio'; if (!(e instanceof SyncError)) console.error('[Cosecha]', e);
      state = {...await load(), last: {...(state.last || {}), ok: false, error: kind, message: MESSAGES[kind], triedAt: stamp()}}; await persist(); return {ok: false, kind, message: MESSAGES[kind], got: 0, sent: 0};
    } }).finally(() => { running = null; emit(); });
  }
  async function signIn(email, password) {
    if (!configured) throw fail('servicio');
    const r = await http('/auth/v1/token?grant_type=password', {body: {email, password}}); if (r.status >= 500 || r.status === 429) throw fail('servicio'); if (!r.ok || !r.data?.access_token) throw fail('clave');
    // Volver a entrar en un equipo que ya administraba no cambia nada: sigue viendo y publicando lo suyo.
    await edit(() => { Object.assign(state, {session: keep(r.data), approved: state.admin && state.approved, admin: true}); }); if (running) await running; const out = await run();
    if (out.kind === 'permiso') { await signOut(); throw fail('permiso'); } return out;
  }
  /** Cierra solo la sesión de este equipo: la cuenta es la misma de Visitas y sin «local» el servicio la cerraría en todos lados. */
  async function signOut() {
    const s = await edit(() => { const old = state.session; Object.assign(state, {session: null, role: null, name: null, admin: false, approved: false}); return old; }); emit();
    if (s) try { await http('/auth/v1/logout?scope=local', {token: s.access}); } catch { /* sin conexión: la sesión local ya se cerró */ }
  }
  /** Decide qué hacer con lo que el equipo ya tenía: publicarlo o dejarlo aparte, guardado y sin uso. */
  async function settle(publish) { await edit(async () => { if (!state.admin) throw fail('permiso'); if (!publish) state.aside = [...new Set([...state.aside, ...(await own()).map(x => x.rec.id)])]; state.approved = true; }); if (running) await running; return run(); }
  /** Lo que se había dejado aparte vuelve a contar: se pidió de nuevo, importando un respaldo que lo trae. */
  const restore = ids => edit(() => { const back = new Set(ids); state.aside = state.aside.filter(i => !back.has(i)); });
  return {configured, run, signIn, signOut, settle, restore, own: async () => own(await saved()), status: async () => { const s = await saved(); return {...snapshot(s), pending: configured && s.admin ? (await own(s)).length : 0}; }, rejected: async () => ({...(await saved()).rejected}), subscribe: l => { listeners.add(l); return () => listeners.delete(l); }};
}
