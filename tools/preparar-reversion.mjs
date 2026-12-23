// Prepara la reversión de una entrega SIN tocar datos: deja en una carpeta nueva el código de un commit anterior con
// números de versión MAYORES que los publicados (los teléfonos solo actualizan hacia adelante). No publica ni sube nada.
// Uso: node tools/preparar-reversion.mjs COMMIT_ANTERIOR CARPETA_NUEVA APP_NUEVA VISITAS_NUEVA
// Después: copiar esa carpeta sobre una rama nacida de main, revisar y abrir la PR.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [commit, dir, app, vis] = process.argv.slice(2), sem = /^\d+\.\d+\.\d+$/;
if (!commit || !dir || !sem.test(app || '') || !sem.test(vis || '')) throw Error('Uso: node tools/preparar-reversion.mjs COMMIT_ANTERIOR CARPETA_NUEVA APP_NUEVA VISITAS_NUEVA');
if (fs.existsSync(dir)) throw Error('La carpeta ya existe: ' + dir);
fs.mkdirSync(dir, {recursive: true});
execFileSync('tar', ['-x', '-C', dir], {input: execFileSync('git', ['archive', commit], {maxBuffer: 1 << 30})});
const file = f => path.join(dir, f), read = f => fs.readFileSync(file(f), 'utf8');
const edit = (f, pairs) => { let s = read(f); for (const [a, b] of pairs) { if (!s.includes(a)) throw Error(`${f}: no se encontró «${a}»`); s = s.replaceAll(a, b); } fs.writeFileSync(file(f), s); };
const v0 = read('core/versions/versions.js'), app0 = /APP_VERSION = '([\d.]+)'/.exec(v0)[1], vis0 = /^ {2}visitas: '([\d.]+)'/m.exec(v0)[1], esc = v => v.replaceAll('.', '\\.');
const newer = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
if (!newer(app, app0) || !newer(vis, vis0)) throw Error(`Los números nuevos deben ser mayores que ${app0} y ${vis0}, y que los publicados.`);
const entry = (id, v, text) => `Object.freeze({id:'${id}',version:'${v}',type:'PATCH',publishedAt:null,changes:Object.freeze(['${text}'])}),`;
edit('core/versions/versions.js', [[`APP_VERSION = '${app0}'`, `APP_VERSION = '${app}'`], [`  visitas: '${vis0}'`, `  visitas: '${vis}'`], [` visitas:Object.freeze([`, ` visitas:Object.freeze([${entry('visitas', vis, `Vuelve al código de ${vis0}. Los registros se conservan.`)}`]]);
{ const s = read('core/versions/versions.js'), i = s.indexOf("  Object.freeze({id:'shell',version:'"); fs.writeFileSync(file('core/versions/versions.js'), s.slice(0, i) + '  ' + entry('shell', app, `Reversión: Visitas vuelve al código de ${vis0}. Los datos no cambian.`) + '\n' + s.slice(i)); }
edit('core/module-registry/registry.js', [[`version: '${vis0}', route: 'modules/visitas`, `version: '${vis}', route: 'modules/visitas`]]);
edit('index.html', [[`id="appVersion">v${app0}<`, `id="appVersion">v${app}<`]]);
edit('modules/visitas/js/app.js', [[`VISITAS_VERSION = '${vis0}'`, `VISITAS_VERSION = '${vis}'`]]);
edit('sw.js', [[app0, app]]);
edit('tests/app-version.test.mjs', [[app0, app], [esc(app0), esc(app)]]); edit('tests/runtime-bundles.test.mjs', [[esc(app0), esc(app)]]); edit('tests/sw-bundle-transaction.test.mjs', [['shell_v' + app0, 'shell_v' + app]]);
for (const a of [['tools/runtime-assets.mjs', '--write'], ['tools/sync-versions.mjs']]) execFileSync('node', a, {cwd: dir, stdio: 'inherit'});
console.log(`Reversión preparada en ${dir}: código de ${app0} · ${vis0} como ${app} · ${vis}`);
