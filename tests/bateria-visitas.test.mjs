// Pruebas negativas de tools/bateria-visitas.py: una suite solo se informa APROBADA si hay evidencia de que ejecutó todo lo esperado.
// Usa suites de mentira y un catálogo aparte (--catalogo). No necesita Chromium ni PostgreSQL. Corre también en el Release Gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import {spawn, spawnSync, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BAT = path.join(REPO, 'tools/bateria-visitas.py'), CAT = path.join(REPO, 'tools/bateria-visitas.json');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'casur-bat-test-')), version = /^ {2}visitas: '([\d.]+)'/m.exec(fs.readFileSync(path.join(REPO, 'core/versions/versions.js'), 'utf8'))[1];
test.after(() => fs.rmSync(dir, {recursive: true, force: true}));
const marca = 'casur-prueba-' + process.pid, espera = ms => new Promise(r => setTimeout(r, ms));
const vivos = m => fs.existsSync('/proc') ? fs.readdirSync('/proc').filter(d => /^\d+$/.test(d)).filter(d => { try { return fs.readFileSync(`/proc/${d}/cmdline`, 'utf8').includes(m) && !/\) Z /.test(fs.readFileSync(`/proc/${d}/stat`, 'utf8')); } catch { return false; } }) : [];
let k = 0;
const guion = (codigo, ext = '.cjs') => { const f = path.join(dir, `s${++k}${ext}`); fs.writeFileSync(f, codigo); return f; };
const suite = (nombre, codigo, total, extra = {}) => ({nombre, total, formato: 'casur', cmd: ['node', guion(codigo)], seg: 1, limite: 20, ...extra});
const tap = (nombre, codigo, total, extra = {}) => ({nombre, total, formato: 'tap', cmd: ['node', '--test', '--test-reporter=tap', guion(codigo, '.test.mjs')], seg: 1, limite: 20, ...extra});
const catalogo = (grupos, extra = {}) => { const f = path.join(dir, `c${++k}.json`); fs.writeFileSync(f, JSON.stringify({anterior: 'HEAD', grupos, ...extra})); return f; };
// Dentro de `node --test`, un `node --test` hijo cambia de formato si hereda esta variable.
const env = {...process.env, TMPDIR: dir}; delete env.NODE_TEST_CONTEXT;
const leer = (rc, out) => { const s = /^Registros: (.*)$/m.exec(out)?.[1], f = s && path.join(s, 'resumen.json'); return {rc, out, r: f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null}; };
const correr = (grupos, {opciones = [], filtros = [], extra, entorno = {}} = {}) => { const p = spawnSync('python3', [BAT, path.join(dir, 'salida'), ...filtros, ...opciones, '--catalogo', catalogo(grupos, extra)], {encoding: 'utf8', env: {...env, ...entorno}, timeout: 120000}); return leer(p.status, p.stdout + p.stderr); };
const pasa = (n, m = n) => Array.from({length: n}, (_, i) => `console.log('PASS · c${i}');`).join('') + `console.log('${n}/${m} PASS');`;

const FALSOS = () => [   // [grupo, estado esperado, causa que debe explicarlo]: todos terminan con código 0, salvo donde se indica
  [suite('vacia', '', 3), 'NO EJECUTADA', /no escribió nada/],
  [suite('servidor-muerto', `const p = require('child_process').spawn('node', ['-e', 'process.exit(1)'], {stdio: 'pipe'}); (async () => { await new Promise(r => p.stdout.once('data', r)); ${pasa(3)} })();`, 3), 'NO EJECUTADA', /no escribió nada/],
  [suite('solo-avisos', `console.log('Preparando…'); console.log('listo')`, 3), 'NO EJECUTADA', /sin ninguna comprobación/],
  [suite('solo-resumen', `console.log('3/3 PASS')`, 3), 'NO EJECUTADA', /ejecutó 0 de 3/],
  [suite('cero-de-cero', `console.log('0/0 PASS')`, 3), 'NO EJECUTADA', /ejecutó 0 de 3/],
  [suite('error-tragado', `process.on('uncaughtException', e => { console.log('Error: ' + e.message); process.exit(0); }); throw Error('listen EADDRINUSE')`, 3), 'NO EJECUTADA', /EADDRINUSE/],
  [suite('incompleta', pasa(2), 3), 'FALLIDA', /ejecutó 2 de 3/],
  [suite('sin-resumen', `console.log('PASS · a'); console.log('PASS · b'); console.log('PASS · c')`, 3), 'FALLIDA', /no llegó al resumen/],
  [suite('resumen-inflado', `console.log('PASS · a'); console.log('3/3 PASS')`, 3), 'FALLIDA', /el resumen dice 3\/3/],
  [suite('falla-con-cero', `console.log('PASS · a'); console.log('PASS · b'); console.log('FAIL · c · roto'); console.log('2/3 FAIL')`, 3), 'FALLIDA', /1 comprobaciones fallidas/],
  [suite('omitida', `console.log('SKIP · sin base'); ${pasa(3)}`, 3), 'FALLIDA', /omitidas/],
  [suite('errores-js', `console.log('PASS · a'); console.log('1/1 PASS · errores JS: 2')`, 1), 'FALLIDA', /2 errores de JavaScript/],
  [suite('de-mas', pasa(4), 3), 'FALLIDA', /actualizar tools\/bateria-visitas\.json/],
  [suite('dos-resumenes', pasa(3) + pasa(3), 6), 'FALLIDA', /2 resúmenes/],
  [suite('codigo-distinto', pasa(3) + 'process.exitCode = 7', 3), 'FALLIDA', /código 7/],
  [suite('senal', pasa(3) + `process.kill(process.pid, 'SIGTERM'); setInterval(() => {}, 1000)`, 3), 'FALLIDA', /señal SIGTERM/],
  [suite('senal-antes', `process.kill(process.pid, 'SIGKILL'); setInterval(() => {}, 1000)`, 3), 'NO EJECUTADA', /señal SIGKILL/],
  [suite('colgada', `console.log('PASS · a'); setInterval(() => {}, 1000)`, 3, {limite: 2}), 'FALLIDA', /límite de 2 s/],
  [suite('excepcion', `throw Error('Cannot find module x')`, 3), 'NO EJECUTADA', /Cannot find module/],
  [{...suite('archivo-falta', '', 3), cmd: ['node', '{REPO}/tools/qa-que-no-existe.cjs']}, 'NO EJECUTADA', /falta el archivo tools\/qa-que-no-existe/],
  [{...suite('programa-falta', '', 3), cmd: ['programa-que-no-existe']}, 'NO EJECUTADA', /no arrancó/],
  [suite('requisito-falta', pasa(3), 3, {necesita: ['postgres']}), 'NO EJECUTADA', /falta un requisito: postgres · falta PostgreSQL 99/],
  [suite('commit-falta', pasa(3), 3, {commits: ['0123456789012345678901234567890123456789']}), 'NO EJECUTADA', /historial completo/],
  [suite('huerfanos', `const p = require('child_process').spawn('node', ['-e', 'setInterval(() => {}, 1000)', '${marca}'], {detached: true, stdio: 'ignore'}); p.unref(); ${pasa(3)}`, 3), 'FALLIDA', /dejó procesos vivos/],
  [tap('tap-vacio', '', 1), 'NO EJECUTADA', /archivos sin pruebas/],
  [tap('tap-omitida', `import t from 'node:test'; t('a', () => {}); t('b', {skip: 'sin Chromium'}, () => {});`, 2), 'FALLIDA', /1 comprobaciones omitidas/],
  [tap('tap-incompleta', `import t from 'node:test'; t('a', () => {});`, 2), 'FALLIDA', /ejecutó 1 de 2/],
  [tap('tap-falla', `import t from 'node:test'; t('a', () => {}); t('b', () => { throw Error('x'); });`, 2), 'FALLIDA', /1 comprobaciones fallidas/],
  [{...suite('tap-cortada', `console.log('TAP version 13\\nok 1 - a\\nok 2 - b')`, 2), formato: 'tap'}, 'FALLIDA', /no llegó al resumen/],
  [suite('no-aplica', pasa(3), 3, {no_aplica_si_version: version}), 'NO APLICABLE', new RegExp('todavía lleva el número ' + version.replaceAll('.', '\\.'))],
];

for (const opciones of [[], ['--sin-aislar']]) {
  test(`falsos positivos rechazados, aun con código de salida 0 ${opciones.join('') || '(aislada si el sistema lo permite)'}`, () => {
    const casos = FALSOS(), {rc, r, out} = correr(casos.map(c => c[0]), {opciones, entorno: {PG_VERSION: '99'}}); assert.ok(r, out);
    const malos = casos.filter(([g, estado, causa]) => { const x = r.grupos[g.nombre]; return x?.estado !== estado || !causa.test(x.causas.join(' | ')); }).map(([g, e]) => [g.nombre, 'esperado ' + e, r.grupos[g.nombre]]);
    assert.deepEqual(malos, []); assert.equal(rc, 1); assert.equal(r.veredicto, 'NO APROBADA'); assert.equal(r.cuenta.APROBADA, 0); assert.doesNotMatch(out, /^APROBADA |COMPLETA APROBADA/m); assert.deepEqual(vivos(marca), [], 'no queda ningún proceso de las suites');
  });
}

test('control positivo: aprueba lo que ejecutó todo, y una selección no se presenta como la batería completa', () => {
  const g = [suite('bien', pasa(3), 3), tap('tap-bien', `import t from 'node:test'; t('a', () => {}); t('b', async x => { await x.test('c', () => {}); });`, 3), suite('otra-version', pasa(1), 1, {no_aplica_si_version: '0.0.1'})];
  const todo = correr(g); assert.equal(todo.rc, 0, todo.out); assert.equal(todo.r.veredicto, 'BATERÍA COMPLETA APROBADA'); assert.deepEqual(todo.r.cuenta, {APROBADA: 3, FALLIDA: 0, 'NO EJECUTADA': 0, 'NO APLICABLE': 0}); assert.deepEqual(todo.r.comprobaciones, {correctas: 7, esperadas: 7});
  const parte = correr(g, {filtros: ['tap-*']}); assert.equal(parte.rc, 0); assert.match(parte.r.veredicto, /^SELECCIÓN APROBADA · 1 de 3 grupos/);
});

test('códigos de salida: no ejecutada, solo no aplicables, filtro inexistente, catálogo inválido y suite sin declarar', () => {
  const bien = suite('bien', pasa(1), 1);
  assert.equal(correr([bien, suite('vacia', '', 1)]).rc, 2); assert.equal(correr([suite('na', pasa(1), 1, {no_aplica_si_version: version})]).rc, 2);
  assert.equal(correr([bien], {filtros: ['nada-*']}).rc, 3); assert.equal(correr([{...bien, total: 0}]).rc, 3); assert.equal(correr([{...bien, total: undefined}]).rc, 3); assert.equal(correr([bien, bien]).rc, 3);
  const x = correr([bien], {extra: {cubre: 'tools/qa-visitas-sync.cjs'}}); assert.equal(x.rc, 2); assert.equal(x.r.grupos['qa-visitas-sync.cjs'].estado, 'NO EJECUTADA');
});

test('puerto ocupado por otro programa: aislada no molesta; sin aislar nunca se informa aprobada', async () => {
  const s = net.createServer().listen(0, '127.0.0.1'); await new Promise(r => s.once('listening', r));
  const g = [suite('puerto', `require('net').createServer().listen(${s.address().port}, '127.0.0.1', () => { ${pasa(1)} process.exit(0); });`, 1)], a = correr(g), b = correr(g, {opciones: ['--sin-aislar']}); s.close();
  assert.equal(a.r.grupos.puerto.estado, a.r.aislamiento ? 'APROBADA' : 'NO EJECUTADA', a.out); assert.equal(b.r.grupos.puerto.estado, 'NO EJECUTADA'); assert.match(b.r.grupos.puerto.causas.join(), /EADDRINUSE/);
});

for (const [senal, opciones] of [['SIGTERM', ['--sin-aislar']], ['SIGKILL', ['--sin-aislar']], ['SIGKILL', []]]) {
  test(`batería interrumpida con ${senal} ${opciones.join('') || '(aislada si el sistema lo permite)'}: nada aprobado de más y ningún proceso vivo`, async () => {
    const m = `${marca}-${senal}-${opciones.length}`, g = [suite('larga', `require('child_process').spawn('node', ['-e', 'setInterval(() => {}, 1000)', '${m}'], {detached: true, stdio: 'ignore'}); console.log('PASS · a'); setInterval(() => {}, 1000)`, 2, {seg: 9}), suite('despues', `setTimeout(() => { ${pasa(1)} }, 60000)`, 1)];
    const p = spawn('python3', [BAT, path.join(dir, 'salida'), ...opciones, '--catalogo', catalogo(g)], {env}); let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); const fin = new Promise(r => p.once('close', r));
    for (let i = 0; i < 200 && !vivos(m).length; i++) await espera(100); assert.ok(vivos(m).length, out); await espera(300); p.kill(senal); const rc = await fin;
    for (let i = 0; i < 100 && vivos(m).length; i++) await espera(100); assert.deepEqual(vivos(m), []); assert.doesNotMatch(out, /^APROBADA /m); assert.doesNotMatch(out, /COMPLETA APROBADA/);
    if (senal === 'SIGTERM') { assert.equal(rc, 130); const {r} = leer(rc, out); assert.equal(r.grupos.larga.estado, 'FALLIDA'); assert.match(r.grupos.larga.causas.join(), /se interrumpió/); assert.equal(r.grupos.despues.estado, 'NO EJECUTADA'); }
  });
}

test('el catálogo real declara todas las suites, sus secciones y el commit que corresponde a cada versión', () => {
  const c = JSON.parse(fs.readFileSync(CAT, 'utf8')), dichos = c.grupos.map(g => g.cmd.join(' ')).join('\n');
  for (const f of fs.readdirSync(path.join(REPO, 'tools')).filter(f => /^qa-visitas.*\.cjs$/.test(f))) assert.ok(dichos.includes('/' + f), f + ' no está en el catálogo');
  for (const s of ['f3', 'f5']) { const src = fs.readFileSync(path.join(REPO, `tools/qa-visitas-${s}.cjs`), 'utf8'), hay = /const SECTIONS = \{([^}]*)\}/.exec(src)[1].split(',').map(x => x.trim()).sort(); assert.deepEqual(c.grupos.filter(g => g.nombre.startsWith(`qa-visitas-${s}-`)).flatMap(g => g.cmd[4].split(',')).sort(), hay); }
  for (const g of c.grupos.filter(g => g.nombre.startsWith('compat-'))) { const v = g.nombre.split('-')[1], src = execFileSync('git', ['show', g.commits[0] + ':core/versions/versions.js'], {cwd: REPO, encoding: 'utf8'}); assert.equal(/^ {2}visitas: '([\d.]+)'/m.exec(src)[1], v, g.nombre); assert.ok(g.cmd.includes(g.commits[0])); }
});
