// Control de activación de F4 (subida selectiva). No publica nada: comprueba el inventario y escribe modules/visitas/js/f4-activation.js,
// que se publica después por PR. Se niega si hay un equipo incompatible, si faltan equipos o si el inventario es viejo.
// Uso: node tools/activar-f4.mjs INVENTARIO.csv --equipos N --fecha AAAA-MM-DDTHH:MM:SSZ [--retirado "Equipo 2=motivo"]… [--escribir]
//      node tools/activar-f4.mjs --apagar --escribir
//   INVENTARIO.csv: salida de tools/f4-inventario.sql · --equipos: cuántos teléfonos y computadoras usan Visitas de verdad ·
//   --fecha: cuándo se sacó el inventario · --retirado: equipo que ya no se usa (el motivo queda publicado; sin datos personales).
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {activationProblems} from '../modules/visitas/js/formats.js';

export const render = a => `/* GENERADO por tools/activar-f4.mjs: no editar a mano. Control de activación de F4 (docs/VISITAS_UX05_1_19.md § 6).
   Apagado: las fotos se guardan y se suben como en Visitas 1.18.0. */
export const F4_ACTIVATION = Object.freeze(${JSON.stringify(a)});
`;
export function parseInventory(text) {
  const [head, ...rows] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(l => l.split(',').map(c => c.trim().replace(/^"|"$/g, '')));
  const at = ['equipo', 'version', 'formato'].map(k => head.indexOf(k)); if (at.includes(-1)) throw Error('El inventario no tiene las columnas equipo, version y formato: usá tools/f4-inventario.sql');
  return rows.filter(r => r.length > 1).map(r => { const format = Number(r[at[2]]); if (!r[at[0]] || !Number.isInteger(format)) throw Error('Fila ilegible en el inventario: ' + r.join(',')); return {id: r[at[0]], version: r[at[1]], format}; });
}
/** Ningún identificador se publica: cada equipo queda como «Equipo N». Los repetidos se buscan antes, con el dato completo. */
export function activation(devices, {inUse, inventoryAt, retired = {}, now = new Date()}) {
  for (const id of Object.keys(retired)) if (!devices.some(d => d.id === id)) throw Error('El equipo retirado no está en el inventario: ' + id);
  if (new Set(devices.map(d => d.id)).size !== devices.length) throw Error('Hay equipos repetidos en el inventario');
  return {active: true, activatedAt: now.toISOString(), inventoryAt, devicesInUse: inUse, devices: devices.map((d, i) => ({id: `Equipo ${i + 1}`, version: d.version, format: d.format, ...(d.id in retired ? {retired: retired[d.id]} : {})}))};
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; }, target = fileURLToPath(new URL('../modules/visitas/js/f4-activation.js', import.meta.url));
  let a;
  if (args.includes('--apagar')) a = {active: false};
  else {
    if (!args[0] || args[0].startsWith('--') || !opt('--equipos') || !opt('--fecha')) { console.error('Uso: node tools/activar-f4.mjs INVENTARIO.csv --equipos N --fecha ISO [--retirado "Equipo 2=motivo"] [--escribir] · o --apagar --escribir'); process.exit(2); }
    const retired = {}; args.forEach((x, i) => { if (x === '--retirado') { const [id, ...m] = String(args[i + 1] || '').split('='); retired[id] = m.join('='); } });
    const devices = parseInventory(fs.readFileSync(args[0], 'utf8')); a = activation(devices, {inUse: Number(opt('--equipos')), inventoryAt: opt('--fecha'), retired});
    for (const d of devices) console.log(`${d.format >= 2 ? 'compatible  ' : 'INCOMPATIBLE'} ${d.version.padEnd(18)} f${d.format} ${d.id}${d.id in retired ? ' · retirado: ' + retired[d.id] : ''}`);
    const problems = activationProblems(a); if (problems.length) { console.error('\nF4 NO se puede activar:\n- ' + problems.join('\n- ')); process.exit(1); }
  }
  if (args.includes('--escribir')) { fs.writeFileSync(target, render(a)); console.log(`\n${a.active ? 'Activación escrita' : 'F4 apagado'}. Falta subir versiones, runtime-assets y abrir la PR.`); } else console.log('\nInventario válido. Agregá --escribir para generar el archivo.');
}
