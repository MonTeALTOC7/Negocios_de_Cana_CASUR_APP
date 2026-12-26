// El motor de sincronización de la app (core/harvest/sync.js) entre dos equipos, contra el servicio local con PostgreSQL real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {startDatabase, startApi, USERS} from '../dev/emulador.mjs';
import {createSync} from '../../../core/harvest/sync.js';
import {valid} from '../../../modules/cosecha/js/package.js';
import {currentDecisions, decided, conflictsOf, supersedes} from '../../../core/harvest/program.js';
import {decision, source, load, memoryStore, wire, uid, sha} from './ayuda.mjs';

test('sincronización entre equipos', async t => {
  const d = await startDatabase({port: 54373}), api = await startApi({dbUrl: d.url, port: 54374}); t.after(async () => { await api.stop(); await d.stop(); });
  const config = {url: api.url, key: api.key};
  const equipo = async (who, name, extra = {}) => { const store = memoryStore(name), sync = createSync({config, store, validate: valid, version: '2.0.0', timeout: 4000, ...extra}); if (who) await sync.signIn(USERS[who].email, d.passwords[who]); return {store, sync}; };
  const ids = s => Object.values(s.data).flat().map(r => r.id).sort();
  const pc = await equipo('admin', 'Computadora'), tel = await equipo('operador', 'Teléfono');

  await t.test('sin servicio configurado la app sigue trabajando sola', async () => {
    const solo = createSync({config: {url: '', key: ''}, store: memoryStore(), validate: valid}); assert.equal(solo.configured, false);
    assert.deepEqual(await solo.run(), {ok: false, kind: 'sin-servicio'});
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
    assert.deepEqual(api.state.calls.slice(calls), ['estado', 'traer', 'estado', 'traer']);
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
    const flaky = createSync({config, store: pc.store, validate: valid, version: '2.0.0', fetch: async (u, o) => { const r = await fetch(u, o); if (cut && String(u).endsWith('/rpc/enviar')) { cut = false; throw new TypeError('corte'); } return r; }});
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
    const r = await tel.sync.run(); assert.equal(r.ok, true); assert.equal(r.sent, 0); assert.equal((await tel.sync.status()).pending, 2);
    await pc.sync.run(); assert.ok(!pc.store.data.sources.some(x => x.id === s.id)); assert.ok(tel.store.data.sources.some(x => x.id === s.id));
  });
  await t.test('consulta recibe todo y no envía', async () => {
    const c = await equipo('consulta', 'Tableta'); assert.equal((await c.sync.status()).role, 'consulta'); assert.deepEqual(ids(c.store), ids(pc.store));
    await c.store.add({decisions: [decision('estado', '90|07', 'final', {prev: null})]}); const calls = api.state.calls.length;
    assert.equal((await c.sync.run()).sent, 0); assert.ok(!api.state.calls.slice(calls).includes('enviar'));
  });
  await t.test('báscula nueva y corregida: la segunda carga llega con sus boletos y la primera se conserva', async () => {
    const b2 = load(4, 1001); b2.tickets[0].tons = 21.5; await pc.store.add({loads: [b2]}); await pc.sync.run(); await tel.sync.run();
    assert.deepEqual(tel.store.data.loads.filter(x => x.id === b1.id || x.id === b2.id).map(x => x.id), [b1.id, b2.id]);
    assert.equal(tel.store.data.loads.find(x => x.id === b2.id).tickets[0].tons, 21.5); assert.equal(tel.store.data.loads.find(x => x.id === b1.id).tickets[1].tons, 20);
  });
  await t.test('muchos registros viajan por páginas y lotes', async () => {
    const many = Array.from({length: 450}, (_, i) => decision('estado', `96|${i}`, 'final', {prev: null})); await pc.store.add({decisions: many});
    const r = await pc.sync.run(); assert.equal(r.sent, 450); const nuevo = await equipo('consulta', 'Equipo nuevo'); assert.deepEqual(ids(nuevo.store), ids(pc.store));
  });
  await t.test('un registro dañado o de forma desconocida en el servidor no entra y no frena lo demás', async () => {
    const raro = {id: uid(), type: 'tipo-del-futuro', target: 'x', value: 1, at: new Date().toISOString()}, w = wire('decisions', raro), bueno = decision('estado', '97|1', 'final', {prev: null});
    await d.db.query('insert into cosecha.registros (id, clase, contenido, sha256, bytes, autor) values ($1, $2, $3, $4, $5, $6)', [w.id, 'decisions', w.contenido, w.sha256, w.contenido.length, d.ids.admin]);
    const malo = uid(); await d.db.query('insert into cosecha.registros (id, clase, contenido, sha256, bytes, autor) values ($1, $2, $3, $4, $5, $6)', [malo, 'decisions', JSON.stringify({id: malo}), sha('otro'), 10, d.ids.admin]);
    await pc.store.add({decisions: [bueno]}); await pc.sync.run(); const r = await tel.sync.run();
    assert.equal(r.ok, true); assert.equal(r.skipped, 2); assert.ok(tel.store.data.decisions.some(x => x.id === bueno.id)); assert.ok(!tel.store.data.decisions.some(x => x.id === raro.id || x.id === malo));
  });
  await t.test('al actualizar la app se vuelve a recorrer el servidor y entra lo que antes no se entendía', async () => {
    const antes = tel.store.data.decisions.length, nuevo = createSync({config, store: tel.store, validate: (c, r) => valid(c, r) || r.type === 'tipo-del-futuro', version: '2.1.0'});
    const r = await nuevo.run(); assert.equal(r.got, 1); assert.equal(tel.store.data.decisions.length, antes + 1);
  });
  await t.test('la sesión se renueva sola y, si se revoca, pide entrar de nuevo sin perder datos', async () => {
    let t0 = Date.now(); const e = await equipo('admin2', 'Computadora 2', {now: () => t0}); t0 += 2 * 3600 * 1000;
    assert.equal((await e.sync.run()).ok, true);
    const meta = e.store.meta.get('sync'); meta.session.refresh = 'revocada'; meta.session.expires = 0; e.store.meta.set('sync', meta);
    const otra = createSync({config, store: e.store, validate: valid, version: '2.0.0'}), n = ids(e.store).length;
    const r = await otra.run(); assert.equal(r.kind, 'sesion'); assert.equal((await otra.status()).signedIn, false); assert.equal(ids(e.store).length, n);
  });
  await t.test('cerrar sesión conserva los datos del equipo', async () => {
    const e = await equipo('consulta', 'Tableta 2'), n = ids(e.store).length; assert.ok(n > 0); await e.sync.signOut();
    assert.equal(ids(e.store).length, n); assert.deepEqual(await e.sync.run(), {ok: false, kind: 'sesion'});
  });
  await t.test('la sesión no se guarda en ningún registro que viaje', async () => {
    const all = JSON.stringify(await pc.store.read()); assert.doesNotMatch(all, /access|refresh/); assert.ok(pc.store.meta.get('sync').session.access);
  });
  await t.test('todos los equipos terminan con lo mismo que el servidor', async () => {
    for (const e of [pc, tel]) await e.sync.run(); await pc.sync.run();
    const server = (await d.db.query(`select id from cosecha.registros where contenido !~ 'tipo-del-futuro' and sha256 <> $1 order by id`, [sha('otro')])).rows.map(r => r.id);
    assert.deepEqual(ids(pc.store), server);
    assert.deepEqual(ids(tel.store).filter(i => server.includes(i)).length, server.length);
  });
});
