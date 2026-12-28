// El motor de sincronización de la app (core/harvest/sync.js) entre dos equipos, contra el servicio local con PostgreSQL real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startDatabase, startApi, USERS} from '../dev/emulador.mjs';
import {createSync} from '../../../core/harvest/sync.js';
import {valid} from '../../../modules/cosecha/js/package.js';
import {currentDecisions, decided, conflictsOf, supersedes} from '../../../core/harvest/program.js';
import {visible, isReader} from '../../../core/harvest/official.js';
import {decision, source, load, memoryStore, wire, uid, sha} from './ayuda.mjs';

test('sincronización entre equipos', async t => {
  const d = await startDatabase({port: 54373}), api = await startApi({dbUrl: d.url, port: 54374}); t.after(async () => { await api.stop(); await d.stop(); });
  const config = {url: api.url, key: api.key};
  const equipo = async (who, name, extra = {}) => { const store = memoryStore(name), sync = createSync({config, store, validate: valid, timeout: 4000, ...extra}); if (who) await sync.signIn(USERS[who].email, d.passwords[who]); return {store, sync}; };
  const ids = s => Object.values(s.data).flat().map(r => r.id).sort();
  const pc = await equipo('admin', 'Computadora'), tel = await equipo('operador', 'Teléfono'), oficial = e => visible(structuredClone(e.store.data), e.store.meta.get('sync'), true);

  await t.test('sin servicio configurado la app sigue trabajando sola', async () => {
    const solo = createSync({config: {url: '', key: ''}, store: memoryStore(), validate: valid}); assert.equal(solo.configured, false);
    assert.equal((await solo.run()).kind, 'sin-servicio');
  });
  await t.test('contraseña equivocada o cuenta sin alta no dejan sesión', async () => {
    const x = await equipo(null, 'Otro');
    await assert.rejects(x.sync.signIn(USERS.admin.email, 'equivocada'), e => e.kind === 'clave');
    await assert.rejects(x.sync.signIn(USERS.sinAlta.email, d.passwords.sinAlta), e => e.kind === 'permiso');
    await assert.rejects(x.sync.signIn(USERS.inactivo.email, d.passwords.inactivo), e => e.kind === 'permiso');
    assert.equal((await x.sync.status()).signedIn, false); assert.deepEqual(ids(x.store), []);
  });
  const plan = source(4), b1 = load(3, 1000);
  await t.test('lo cargado en la computadora llega al teléfono sin cargar archivos', async () => {
    await pc.store.add({sources: [plan], loads: [b1]});
    assert.equal((await pc.sync.status()).pending, 2);
    const r = await pc.sync.run(); assert.equal(r.ok, true); assert.equal(r.sent, 2); assert.equal((await pc.sync.status()).pending, 0);
    const r2 = await tel.sync.run(); assert.equal(r2.got, 2);
    assert.deepEqual(tel.store.data.sources, [plan]); assert.deepEqual(tel.store.data.loads, [b1]);
  });
  await t.test('repetir no trae ni envía nada', async () => {
    const calls = api.state.calls.length; for (const e of [pc, tel]) { const r = await e.sync.run(); assert.equal(r.got + r.sent, 0); }
    assert.deepEqual(api.state.calls.slice(calls), ['estado', 'estado'], 'preguntar no descarga nada');
  });
  await t.test('una decisión del teléfono llega a la computadora', async () => {
    const dd = decision('estado', '90|01', 'final', {prev: null}); await tel.store.add({decisions: [dd]});
    assert.equal((await tel.sync.run()).sent, 1); assert.equal((await pc.sync.run()).got, 1); assert.deepEqual(pc.store.data.decisions, [dd]);
  });
  await t.test('sin conexión se trabaja con lo último y lo propio sale al volver', async () => {
    api.state.down = true; const dd = decision('area', '90|02', 11.5, {prev: null}); await tel.store.add({decisions: [dd]});
    const r = await tel.sync.run(); assert.equal(r.ok, false); assert.equal(r.kind, 'red');
    const st = await tel.sync.status(); assert.equal(st.pending, 1); assert.equal(st.signedIn, true); assert.equal(st.last.ok, false); assert.ok(st.last.at, 'conserva la fecha de la última sincronización buena');
    assert.equal(tel.store.data.sources.length, 1);
    api.state.down = false; assert.equal((await tel.sync.run()).sent, 1); assert.equal((await tel.sync.status()).pending, 0);
    await pc.sync.run(); assert.ok(pc.store.data.decisions.some(x => x.id === dd.id));
  });
  await t.test('un envío cortado antes de la respuesta se repite sin duplicar', async () => {
    const dd = decision('estado', '90|03', 'final', {prev: null}); await pc.store.add({decisions: [dd]}); let cut = true;
    const flaky = createSync({config, store: pc.store, validate: valid, fetch: async (u, o) => { const r = await fetch(u, o); if (cut && String(u).endsWith('/rpc/enviar')) { cut = false; throw new TypeError('corte'); } return r; }});
    assert.equal((await flaky.run()).kind, 'red'); assert.equal((await flaky.status()).pending, 1);
    const r = await flaky.run(); assert.equal(r.ok, true); assert.equal(r.sent, 0); assert.equal((await flaky.status()).pending, 0);
    assert.equal((await d.db.query('select count(*)::int n from cosecha.registros where id = $1', [dd.id])).rows[0].n, 1);
  });
  await t.test('dos decisiones contradictorias no se pisan: quedan sin efecto hasta que se resuelven', async () => {
    await pc.sync.run(); await tel.sync.run();
    const base = decision('area', '90|04', 20, {prev: null}); await pc.store.add({decisions: [base]}); await pc.sync.run(); await tel.sync.run();
    // Cada equipo corrige el área viendo solo la decisión anterior.
    const a = decision('area', '90|04', 18, {prev: base.id, device: 'Computadora'}), b = decision('area', '90|04', 15, {prev: base.id, device: 'Teléfono'});
    await pc.store.add({decisions: [a]}); await tel.store.add({decisions: [b]});
    await pc.sync.run(); await tel.sync.run(); await pc.sync.run();
    for (const e of [pc, tel]) {
      const map = currentDecisions(e.store.data.decisions, '26/27'), c = map.get('area|90|04');
      assert.equal(decided(map, 'area', '90|04'), null, 'ninguna de las dos áreas se aplica');
      assert.deepEqual(c.conflict.map(x => x.value).sort(), [15, 18]); assert.equal(conflictsOf(map).length, 1);
    }
    // Una persona elige: su decisión reemplaza a las dos y vale en ambos equipos.
    const map = currentDecisions(tel.store.data.decisions, '26/27'), fix = decision('area', '90|04', 18, {prev: supersedes(map, 'area', '90|04')});
    assert.deepEqual([...fix.prev].sort(), [a.id, b.id].sort());
    await tel.store.add({decisions: [fix]}); await tel.sync.run(); await pc.sync.run();
    for (const e of [pc, tel]) { const m = currentDecisions(e.store.data.decisions, '26/27'); assert.equal(decided(m, 'area', '90|04').value, 18); assert.equal(conflictsOf(m).length, 0); }
  });
  await t.test('corregir una decisión que sí se había visto no es conflicto', async () => {
    const a = decision('estado', '90|05', 'final', {prev: null}); await pc.store.add({decisions: [a]}); await pc.sync.run(); await tel.sync.run();
    const b = decision('estado', '90|05', null, {prev: a.id}); await tel.store.add({decisions: [b]}); await tel.sync.run(); await pc.sync.run();
    const m = currentDecisions(pc.store.data.decisions, '26/27'); assert.equal(m.get('estado|90|05').id, b.id); assert.equal(conflictsOf(m).length, 0);
  });
  await t.test('dos equipos que deciden lo mismo no generan conflicto', async () => {
    const a = decision('estado', '90|06', 'final', {prev: null}), b = decision('estado', '90|06', 'final', {prev: null});
    await pc.store.add({decisions: [a]}); await tel.store.add({decisions: [b]}); await pc.sync.run(); await tel.sync.run(); await pc.sync.run();
    const m = currentDecisions(pc.store.data.decisions, '26/27'); assert.equal(conflictsOf(m).length, 0); assert.equal(decided(m, 'estado', '90|06').value, 'final');
  });
  await t.test('el teléfono (operación) no publica fuentes ni báscula: quedan en el equipo', async () => {
    const s = source(1), l = load(1, 7000); await tel.store.add({sources: [s], loads: [l]});
    const r = await tel.sync.run(); assert.equal(r.ok, true); assert.equal(r.sent, 0); assert.equal((await tel.sync.status()).pending, 0, 'no queda esperando algo que no puede publicar');
    await pc.sync.run(); assert.ok(!pc.store.data.sources.some(x => x.id === s.id)); assert.ok(tel.store.data.sources.some(x => x.id === s.id));
  });
  await t.test('un equipo sin cuenta recibe todo lo publicado, no envía nada y no usa lo que tuviera propio', async () => {
    const c = await equipo(null, 'Tableta'), propia = decision('estado', '90|07', 'final', {prev: null}); await c.store.add({decisions: [propia]}); assert.equal(oficial(c).reader, false, 'antes de recibir nada trabaja con lo suyo'); const calls = api.state.calls.length;
    const x = await c.sync.run(); assert.equal(x.ok, true); assert.equal(x.sent, 0); assert.deepEqual(api.state.calls.slice(calls).filter(n => n === 'enviar'), []); assert.equal((await c.sync.status()).signedIn, false);
    const o = oficial(c); assert.equal(o.reader, true); assert.equal(o.own, 1); assert.ok(!o.data.decisions.some(q => q.id === propia.id)); assert.ok(c.store.data.decisions.some(q => q.id === propia.id), 'se conserva guardada'); assert.deepEqual(ids({data: o.data}), ids(pc.store));
    await assert.rejects(c.sync.settle(true), e => e.kind === 'permiso'); await c.sync.run(); assert.equal((await d.db.query('select count(*)::int n from cosecha.registros where id = $1', [propia.id])).rows[0].n, 0);
  });
  await t.test('báscula nueva y corregida: la segunda carga llega con sus boletos y la primera se conserva', async () => {
    const b2 = load(4, 1001); b2.tickets[0].tons = 21.5; await pc.store.add({loads: [b2]}); await pc.sync.run(); await tel.sync.run();
    assert.deepEqual(tel.store.data.loads.filter(x => x.id === b1.id || x.id === b2.id).map(x => x.id), [b1.id, b2.id]);
    assert.equal(tel.store.data.loads.find(x => x.id === b2.id).tickets[0].tons, 21.5); assert.equal(tel.store.data.loads.find(x => x.id === b1.id).tickets[1].tons, 20);
  });
  await t.test('dejar de administrar cierra solo la sesión de ese equipo: la cuenta es la misma de Visitas', async () => {
    const http = (p, body, token) => fetch(config.url + p, {method: 'POST', headers: {apikey: config.key, 'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: JSON.stringify(body)}), entrar = async () => (await http('/auth/v1/token?grant_type=password', {email: USERS.admin2.email, password: d.passwords.admin2})).json(), sigue = async s => (await http('/auth/v1/token?grant_type=refresh_token', {refresh_token: s.refresh_token})).status;
    const visitas = await entrar(), e = await equipo('admin2', 'Un rato'); await e.sync.signOut(); assert.equal(await sigue(visitas), 200, 'la otra sesión de la cuenta sigue abierta');
    // Control: sin ese alcance el servicio cierra todas, así que la prueba lo notaría.
    const otra = await entrar(), una = await entrar(); await http('/auth/v1/logout', {}, una.access_token); assert.equal(await sigue(otra), 400);
  });
  await t.test('muchos registros viajan por páginas y lotes', async () => {
    const many = Array.from({length: 450}, (_, i) => decision('estado', `96|${i}`, 'final', {prev: null})); await pc.store.add({decisions: many});
    const r = await pc.sync.run(); assert.equal(r.sent, 450); const nuevo = await equipo(null, 'Equipo nuevo'); assert.equal((await nuevo.sync.run()).got, (await d.db.query('select count(*)::int n from cosecha.registros')).rows[0].n); assert.deepEqual(ids(nuevo.store), ids(pc.store));
  });
  await t.test('una actualización dañada, incompleta o alterada no se aplica: se conserva la última válida y se recibe entera al reintentar', async () => {
    const c = await equipo(null, 'Receptor'); await c.sync.run(); const antes = ids(c.store), punto = c.store.meta.get('sync').cursor; await pc.store.add({decisions: [1, 2, 3].map(i => decision('estado', `97|${i}`, 'final', {prev: null}))}); await pc.sync.run();
    const trampas = {contenido: p => ({...p, registros: p.registros.map((x, i) => i === 1 ? {...x, contenido: x.contenido.replace('final', 'cosecha')} : x)}), falta: p => ({...p, registros: p.registros.filter((_, i) => i !== 1)}), orden: p => ({...p, registros: [...p.registros].reverse()}), vacia: p => ({...p, registros: []}), cambiada: p => ({...p, registros: p.registros.map((x, i) => { if (i) return x; const contenido = x.contenido.replace('final', 'cosecha'); return {...x, contenido, sha256: sha(contenido)}; })})};
    for (const [n, f] of Object.entries(trampas)) { api.state.tamper = (name, r) => name === 'traer' ? f(r) : r; const x = await c.sync.run(); assert.equal(x.kind, 'danado', n); assert.deepEqual(ids(c.store), antes, n); assert.equal(c.store.meta.get('sync').cursor, punto, n); }
    api.state.tamper = null; const x = await c.sync.run(); assert.equal(x.ok, true); assert.equal(x.got, 3); assert.deepEqual(ids(c.store), ids(pc.store));
  });
  await t.test('una descarga que se corta a la mitad no deja datos parciales y sigue desde lo ya verificado', async () => {
    let n = 0, traidos = 0; const store = memoryStore('Cortado'), c = createSync({config, store, validate: valid, fetch: async (u, o) => { if (String(u).endsWith('/traer')) { if (++n === 2) throw new TypeError('corte'); traidos++; } return fetch(u, o); }});
    assert.equal((await c.run()).kind, 'red'); assert.deepEqual(ids(store), [], 'nada a medias'); assert.equal(store.meta.get('sync').cursor, 0); const x = await c.run(); assert.equal(x.ok, true); assert.deepEqual(ids(store), ids(pc.store)); const paginas = Math.ceil(ids(store).length / 200); assert.ok(traidos <= paginas + 1, `${traidos} páginas para ${paginas}`);
  });
  await t.test('nunca se reemplaza lo más nuevo por una publicación anterior', async () => {
    const c = await equipo(null, 'Al día'); await c.sync.run(); const antes = ids(c.store), {rows: [v]} = await d.db.query('select seq, cadena from cosecha.registros order by seq limit 1 offset 5');
    for (const r of [{ultimo: Number(v.seq), cadena: v.cadena}, {ultimo: 0, cadena: ''}, {cadena: sha('otra historia')}]) { api.state.tamper = (name, x) => name === 'estado' ? {...x, ...r} : x; const x = await c.sync.run(); assert.equal(x.kind, 'antigua'); assert.deepEqual(ids(c.store), antes); }
    api.state.tamper = null; assert.equal((await c.sync.run()).ok, true);
  });
  await t.test('lo que esta versión no sabe leer no se aplica a medias: pide actualizar la app y lo recibe después', async () => {
    const c = await equipo(null, 'Versión vieja'); await c.sync.run(); const antes = ids(c.store).length, raro = {id: uid(), type: 'tipo-del-futuro', target: 'x', value: 1, at: new Date().toISOString()}, w = wire('decisions', raro);
    await d.db.query('insert into cosecha.registros (id, clase, contenido, sha256, bytes, autor) values ($1, $2, $3, $4, $5, $6)', [w.id, 'decisions', w.contenido, w.sha256, w.contenido.length, d.ids.admin]); await d.db.query('update cosecha.publicado set hasta = (select max(seq) from cosecha.registros), cuando = now()');
    assert.equal((await c.sync.run()).kind, 'version'); assert.equal(ids(c.store).length, antes);
    const futuro = (k, x) => valid(k, x) || x.type === 'tipo-del-futuro'; for (const e of [c, pc, tel]) { e.sync = createSync({config, store: e.store, validate: futuro}); assert.equal((await e.sync.run()).ok, true); assert.ok(e.store.data.decisions.some(q => q.id === raro.id)); }
  });
  await t.test('un registro propio que otros no podrían leer no se publica', async () => {
    const roto = decision('estado', '97|9', 'cualquiera', {prev: null}), limpio = createSync({config, store: pc.store, validate: valid}); await pc.store.add({decisions: [roto]}); await limpio.run(); assert.equal((await limpio.rejected())[roto.id], 'forma'); assert.equal((await d.db.query('select count(*)::int n from cosecha.registros where id = $1', [roto.id])).rows[0].n, 0); pc.store.data.decisions = pc.store.data.decisions.filter(x => x.id !== roto.id);
  });
  await t.test('un equipo con datos propios no publica al iniciar sesión: la persona decide, y dejarlos aparte los conserva', async () => {
    const x = [decision('estado', '98|1', 'final', {prev: null}), decision('area', '98|1', 5, {prev: null})], y = decision('estado', '98|2', 'final', {prev: null}), n = async i => (await d.db.query('select count(*)::int n from cosecha.registros where id = $1', [i])).rows[0].n, futuro = {validate: (k, r) => valid(k, r) || r.type === 'tipo-del-futuro'};
    const a = await equipo(null, 'Computadora con historia', futuro); await a.store.add({decisions: x}); const r = await a.sync.signIn(USERS.admin2.email, d.passwords.admin2); assert.equal(r.hold, 2); assert.equal(await n(x[0].id), 0); assert.equal(oficial(a).reader, true, 'mientras decide ve lo oficial');
    assert.equal((await a.sync.run()).sent, 0); const p = await a.sync.settle(true); assert.equal(p.sent, 2); assert.equal(await n(x[0].id), 1); assert.equal(oficial(a).reader, false); await a.store.add({decisions: [y]}); assert.equal((await a.sync.run()).sent, 1, 'desde ahí publica solo');
    const vieja = decision('estado', '98|3', 'final', {prev: null}), b = await equipo(null, 'Teléfono con historia', futuro); await b.store.add({decisions: [vieja]}); await b.sync.signIn(USERS.admin.email, d.passwords.admin); await b.sync.settle(false); assert.equal(await n(vieja.id), 0); assert.ok(b.store.data.decisions.some(q => q.id === vieja.id)); assert.ok(!oficial(b).data.decisions.some(q => q.id === vieja.id)); assert.equal((await b.sync.status()).pending, 0);
    for (const e of [pc, tel]) await e.sync.run();
  });
  const futuro = {validate: (k, r) => valid(k, r) || r.type === 'tipo-del-futuro'}, esta = async id => (await d.db.query('select count(*)::int n from cosecha.registros where id = $1', [id])).rows[0].n;
  /** La app raíz y Cosecha son dos ventanas sobre la misma base: la otra pregunta justo en el medio y su respuesta tarda. */
  const otraVentana = store => { let soltar; const espera = new Promise(r => { soltar = r; }), sync = createSync({config, store, ...futuro, fetch: async (u, o) => { const r = await fetch(u, o), x = r.clone(); await x.text(); if (String(u).endsWith('/estado')) await espera; return r; }}); return {sync, soltar}; };
  await t.test('entrar, publicar, dejar aparte y salir valen aunque otra ventana esté comprobando en ese momento', async () => {
    const e = await equipo(null, 'Dos ventanas', futuro), propia = decision('estado', '99|1', 'final', {prev: null}); await e.sync.run(); await e.store.add({decisions: [propia]}); const durante = async f => { const o = otraVentana(e.store), ciclo = o.sync.run(), hecho = f(); await new Promise(r => setTimeout(r, 120)); o.soltar(); await ciclo; return hecho; };
    const a = await durante(() => e.sync.signIn(USERS.admin2.email, d.passwords.admin2)); assert.equal(a.ok, true); assert.equal(a.hold, 1); let s = await e.sync.status(); assert.deepEqual([s.signedIn, s.admin, s.approved], [true, true, false]);
    const b = await durante(() => e.sync.settle(true)); assert.equal(b.sent, 1); assert.equal(await esta(propia.id), 1); assert.equal((await e.sync.status()).approved, true);
    await durante(() => e.sync.signOut()); s = await e.sync.status(); assert.deepEqual([s.signedIn, s.admin, s.approved], [false, false, false]); assert.equal((await e.sync.run()).ok, true); assert.equal((await e.sync.status()).admin, false, 'no vuelve a administrar solo');
    const vieja = decision('estado', '99|2', 'final', {prev: null}); await e.store.add({decisions: [vieja]}); await e.sync.signIn(USERS.admin2.email, d.passwords.admin2); await durante(() => e.sync.settle(false)); assert.equal(await esta(vieja.id), 0); assert.ok(e.store.meta.get('sync').aside.includes(vieja.id));
    // Lo que se dejó aparte vuelve si la persona lo pide de nuevo.
    await e.sync.restore([vieja.id]); assert.ok(oficial(e).data.decisions.some(x => x.id === vieja.id)); assert.equal((await e.sync.run()).sent, 1); assert.equal(await esta(vieja.id), 1); for (const x of [pc, tel]) await x.sync.run();
  });
  await t.test('volver a entrar con la sesión vencida no esconde lo que estaba por publicar', async () => {
    const e = await equipo('admin2', 'Sesión vencida', futuro), dd = decision('estado', '99|3', 'final', {prev: null}); await e.store.add({decisions: [dd]}); e.store.meta.set('sync', {...e.store.meta.get('sync'), session: null}); assert.equal((await e.sync.run()).kind, 'sesion'); assert.equal(oficial(e).reader, false);
    let corte = true; const f = createSync({config, store: e.store, ...futuro, fetch: async (u, o) => { if (corte && String(u).includes('/rpc/')) throw new TypeError('corte'); return fetch(u, o); }}); await f.signIn(USERS.admin2.email, d.passwords.admin2); assert.equal(oficial(e).reader, false, 'aunque la red se corte justo ahí'); assert.ok(oficial(e).data.decisions.some(x => x.id === dd.id)); corte = false; assert.equal((await f.run()).sent, 1); for (const x of [pc, tel]) await x.sync.run();
  });
  await t.test('si la red se corta en medio de una publicación grande, los demás no ven nada hasta que está completa', async () => {
    const c = await equipo(null, 'Receptor atento', futuro); await c.sync.run(); const antes = ids(c.store), muchas = Array.from({length: 260}, (_, i) => decision('estado', `88|${i}`, 'final', {prev: null})); await pc.store.add({decisions: muchas}); let n = 0;
    const mala = createSync({config, store: pc.store, ...futuro, fetch: async (u, o) => { if (String(u).endsWith('/enviar') && ++n === 2) throw new TypeError('corte'); return fetch(u, o); }}); assert.equal((await mala.run()).kind, 'red'); assert.equal(await esta(muchas[0].id), 1); const x = await c.sync.run(); assert.equal(x.ok, true); assert.deepEqual(ids(c.store), antes, 'nada a medias');
    assert.equal((await pc.sync.run()).ok, true); assert.equal((await c.sync.run()).got, 260); assert.deepEqual(ids(c.store), ids(pc.store)); await tel.sync.run();
  });
  await t.test('quien solo registra decisiones calcula con la báscula oficial, aunque tenga una propia', async () => {
    const e = await equipo(null, 'Operación', futuro), suya = load(1, 8000); await e.store.add({loads: [suya]}); const r = await e.sync.signIn(USERS.operador.email, d.passwords.operador); assert.equal(r.hold, 0); const s = await e.sync.status(); assert.deepEqual([s.approved, s.pending], [true, 0]); assert.ok(!oficial(e).data.loads.some(x => x.id === suya.id)); assert.equal(oficial(e).own, 1); assert.ok(e.store.data.loads.some(x => x.id === suya.id));
  });
  await t.test('publicar no obliga a volver a descargar lo propio', async () => {
    const dd = decision('estado', '98|4', 'final', {prev: null}); await pc.store.add({decisions: [dd]}); const calls = api.state.calls.length, r = await pc.sync.run(); assert.equal(r.sent, 1); assert.deepEqual(api.state.calls.slice(calls), ['estado', 'enviar']); assert.deepEqual(api.state.calls.slice(calls).length, 2); await pc.sync.run(); assert.equal(api.state.calls.at(-1), 'estado'); await tel.sync.run();
  });
  await t.test('si el servicio se crea de nuevo, cambiar la época hace empezar de cero sin borrar nada', async () => {
    const c = await equipo(null, 'Receptor 2', {validate: () => true}); await c.sync.run(); const n = ids(c.store).length, otra = createSync({config: {...config, epoch: '2'}, store: c.store, validate: () => true}); assert.equal((await otra.status()).cursor, 0); assert.equal(ids(c.store).length, n); assert.equal((await otra.run()).ok, true); assert.equal(ids(c.store).length, n, 'nada se duplica');
  });
  await t.test('la sesión se renueva sola; si se revoca, el equipo sigue recibiendo, guarda lo pendiente y pide entrar para publicar', async () => {
    let t0 = Date.now(); const futuro = {validate: (k, r) => valid(k, r) || r.type === 'tipo-del-futuro'}, e = await equipo('admin2', 'Computadora 2', {now: () => t0, ...futuro}); t0 += 2 * 3600 * 1000;
    assert.equal((await e.sync.run()).ok, true);
    const meta = e.store.meta.get('sync'); meta.session.refresh = 'revocada'; meta.session.expires = 0; e.store.meta.set('sync', meta); const dd = decision('estado', '98|5', 'final', {prev: null}); await e.store.add({decisions: [dd]}); await pc.store.add({decisions: [decision('estado', '98|6', 'final', {prev: null})]}); await pc.sync.run();
    const otra = createSync({config, store: e.store, ...futuro}), r = await otra.run(); assert.equal(r.kind, 'sesion'); assert.equal(r.got, 1, 'lo publicado llega igual'); const st = await otra.status(); assert.deepEqual([st.signedIn, st.admin, st.pending], [false, true, 1]); assert.equal(oficial(e).reader, false); assert.ok(oficial(e).data.decisions.some(x => x.id === dd.id));
    await otra.signIn(USERS.admin2.email, d.passwords.admin2); await otra.settle(true); assert.equal((await otra.status()).pending, 0); for (const x of [pc, tel]) await x.sync.run();
  });
  await t.test('cerrar sesión conserva los datos y deja al equipo de consulta, recibiendo', async () => {
    const futuro = {validate: (k, r) => valid(k, r) || r.type === 'tipo-del-futuro'}, e = await equipo('admin2', 'Tableta 2', futuro), n = ids(e.store).length; assert.ok(n > 0); await e.sync.signOut();
    assert.equal(ids(e.store).length, n); assert.equal(isReader(e.store.meta.get('sync')), true); assert.equal((await e.sync.run()).ok, true);
  });
  await t.test('quien pierde el permiso deja de publicar y sigue consultando', async () => {
    const futuro = {validate: (k, r) => valid(k, r) || r.type === 'tipo-del-futuro'}, e = await equipo('admin2', 'Equipo dado de baja', futuro); await d.db.query('update cosecha.miembros set activo = false where user_id = $1', [d.ids.admin2]); const dd = decision('estado', '98|7', 'final', {prev: null}); await e.store.add({decisions: [dd]});
    const r = await e.sync.run(); assert.equal(r.kind, 'permiso'); assert.equal((await d.db.query('select count(*)::int n from cosecha.registros where id = $1', [dd.id])).rows[0].n, 0); assert.equal(oficial(e).reader, true); assert.ok(e.store.data.decisions.some(x => x.id === dd.id)); assert.equal((await e.sync.run()).ok, true); await d.db.query('update cosecha.miembros set activo = true where user_id = $1', [d.ids.admin2]);
  });
  await t.test('la sesión no se guarda en ningún registro que viaje', async () => {
    const all = JSON.stringify(await pc.store.read()); assert.doesNotMatch(all, /access|refresh/); assert.ok(pc.store.meta.get('sync').session.access);
  });
  await t.test('todos los equipos terminan con lo mismo que el servidor', async () => {
    for (const e of [pc, tel]) await e.sync.run(); await pc.sync.run();
    const server = (await d.db.query('select id from cosecha.registros order by id')).rows.map(r => r.id), limpio = await equipo(null, 'Equipo nuevo final', {validate: (k, r) => valid(k, r) || r.type === 'tipo-del-futuro'}); await limpio.sync.run();
    assert.deepEqual(ids(pc.store), server); assert.deepEqual(ids(limpio.store), server); assert.deepEqual(ids(tel.store).filter(i => server.includes(i)).length, server.length);
  });
});
