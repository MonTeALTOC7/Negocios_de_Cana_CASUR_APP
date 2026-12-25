// Sube las versiones de App Maestra y Visitas en todos los archivos que las llevan, y anota los cambios visibles.
// Uso: node tools/subir-version.mjs APP_NUEVA VISITAS_NUEVA cambios.json      (cambios.json: ["Frase para el usuario", …])
// Después: git add de los archivos nuevos · node tools/runtime-assets.mjs --write · node tools/sync-versions.mjs
import fs from 'node:fs';
const [app, vis, file] = process.argv.slice(2), sem = /^\d+\.\d+\.\d+$/;
if (!sem.test(app || '') || !sem.test(vis || '') || !file) throw Error('Uso: node tools/subir-version.mjs APP_NUEVA VISITAS_NUEVA cambios.json');
const changes = JSON.parse(fs.readFileSync(file, 'utf8')); if (!Array.isArray(changes) || !changes.length || changes.some(c => typeof c !== 'string' || !c.trim())) throw Error('cambios.json debe ser una lista de frases');
const V = 'core/versions/versions.js', v = fs.readFileSync(V, 'utf8'), app0 = /APP_VERSION = '([\d.]+)'/.exec(v)[1], vis0 = /^ {2}visitas: '([\d.]+)'/m.exec(v)[1];
const newer = (a, b) => { const [x, y] = [a, b].map(s => s.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
if (!newer(app, app0) || !newer(vis, vis0)) throw Error(`Los números nuevos deben ser mayores que ${app0} y ${vis0}`);
const type = (a, b) => { const [x, y] = [a, b].map(s => s.split('.')); return x[0] !== y[0] ? 'MAJOR' : x[1] !== y[1] ? 'MINOR' : 'PATCH'; }, esc = s => s.replaceAll('.', '\\.'), q = s => "'" + s.replaceAll('\\', '\\\\').replaceAll("'", "\\'") + "'";
const entry = (id, ver, t, list) => `Object.freeze({id:'${id}',version:'${ver}',type:'${t}',publishedAt:null,changes:Object.freeze([${list.map(q).join(',')}])}),`;
const edits = {   // se calcula todo antes de escribir: si algo no se encuentra, no queda a medias
  [V]: [[`APP_VERSION = '${app0}'`, `APP_VERSION = '${app}'`], [`\n  visitas: '${vis0}'`, `\n  visitas: '${vis}'`], ["  Object.freeze({id:'shell',version:'", `  ${entry('shell', app, type(app, app0), [`Actualización coordinada del manifiesto offline para Visitas ${vis}. Riego y los demás módulos no cambian.`])}\n  Object.freeze({id:'shell',version:'`], [' visitas:Object.freeze([', ` visitas:Object.freeze([${entry('visitas', vis, type(vis, vis0), changes)}`]],
  'core/module-registry/registry.js': [[`version: '${vis0}', route: 'modules/visitas`, `version: '${vis}', route: 'modules/visitas`]],
  'index.html': [[`id="appVersion">v${app0}<`, `id="appVersion">v${app}<`]], 'modules/visitas/js/app.js': [[`VISITAS_VERSION = '${vis0}'`, `VISITAS_VERSION = '${vis}'`]], 'sw.js': [[app0, app, 'todas']],
  'tests/app-version.test.mjs': [[app0, app, 'todas'], [esc(app0), esc(app), 'todas']], 'tests/runtime-bundles.test.mjs': [[esc(app0), esc(app), 'todas']], 'tests/sw-bundle-transaction.test.mjs': [['shell_v' + app0, 'shell_v' + app, 'todas']],
};
const out = Object.entries(edits).map(([f, list]) => { let s = fs.readFileSync(f, 'utf8'); for (const [a, b, all] of list) { if (!s.includes(a)) throw Error(`${f}: no se encontró «${a.trim()}»`); s = all ? s.replaceAll(a, () => b) : s.replace(a, () => b); } return [f, s]; });
for (const [f, s] of out) fs.writeFileSync(f, s);
console.log(`App Maestra ${app0} → ${app} · Visitas ${vis0} → ${vis} en ${out.length} archivos`);
