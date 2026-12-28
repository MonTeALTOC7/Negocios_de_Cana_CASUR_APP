/* Paquete de respaldo y transferencia: un solo archivo de texto con todo lo del equipo.
   Unir es agregar lo que falta: los registros son inmutables, así que repetir, cruzar o cambiar el orden da el mismo resultado. */
import {STORES} from '../../../core/harvest/db.js';
import {SEASONAL, newer} from '../../../core/harvest/program.js';
import {valid} from '../../../core/harvest/valid.js';
export {valid};
export const FORMAT = 'casur-cosecha-paquete', VERSION = 1;
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const through = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
export const sha256 = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function pack(data, {createdAt, device}) {
  const body = JSON.stringify(Object.fromEntries(STORES.map(s => [s, [...data[s]].sort((a, b) => a.id < b.id ? -1 : 1)]))), raw = new TextEncoder().encode(body), gz = typeof CompressionStream === 'function';
  return JSON.stringify({format: FORMAT, version: VERSION, createdAt, device, counts: Object.fromEntries(STORES.map(s => [s, data[s].length])), encoding: gz ? 'gzip-base64' : 'texto', sha256: await sha256(body), data: gz ? b64(await through(raw, new CompressionStream('gzip'))) : body});
}
/** Lee y verifica el paquete completo antes de tocar nada. */
export async function unpack(text) {
  let p; try { p = JSON.parse(text); } catch { throw Error('El archivo no es un paquete de Cosecha o llegó incompleto.'); }
  if (p?.format !== FORMAT) throw Error('El archivo no es un paquete de Cosecha.');
  if (p.version > VERSION) throw Error('El paquete viene de una versión más nueva de la app. Actualizá este equipo y volvé a intentar.');
  let body; try { body = p.encoding === 'gzip-base64' ? new TextDecoder().decode(await through(un64(p.data), new DecompressionStream('gzip'))) : p.data; } catch { throw Error('El paquete está dañado o incompleto. Volvé a enviarlo desde el otro equipo.'); }
  if (await sha256(body) !== p.sha256) throw Error('El paquete está dañado: su contenido no coincide con la verificación.');
  let data; try { data = JSON.parse(body); } catch { data = null; }
  for (const s of STORES) if (!Array.isArray(data?.[s]) || !data[s].every(r => valid(s, r))) throw Error('El paquete tiene registros que no se reconocen. No se cambió nada.');
  return {data, createdAt: p.createdAt, device: p.device};
}
export const joined = (local, missing) => Object.fromEntries(STORES.map(s => [s, [...local[s], ...missing[s]]]));
/** Qué agregaría el paquete y qué decisiones quedarían distintas de las de este equipo. */
export function planMerge(local, incoming, canon = id => id) {
  const missing = Object.fromEntries(STORES.map(s => { const have = new Set(local[s].map(r => r.id)); return [s, incoming[s].filter(r => !have.has(r.id))]; }));
  // Cada zafra se compara por separado, y un lote con dos nombres se compara como uno solo.
  const latest = l => { const out = new Map(); for (const d of l) { const k = [d.type, canon(d.target), SEASONAL.has(d.type) ? d.zafra || '' : ''].join('|'), old = out.get(k); if (!old || newer(d, old)) out.set(k, d); } return out; };
  const mine = latest(local.decisions), theirs = latest(incoming.decisions), known = new Set(incoming.decisions.map(d => d.id)), conflicts = [];
  for (const [k, a] of mine) { const b = theirs.get(k); if (!b || a.id === b.id || JSON.stringify(a.value) === JSON.stringify(b.value) && JSON.stringify(a.data ?? null) === JSON.stringify(b.data ?? null)) continue; if (known.has(a.id) || local.decisions.some(d => d.id === b.id)) continue; conflicts.push({type: a.type, target: a.target, mine: a, theirs: b, wins: newer(b, a) ? 'theirs' : 'mine'}); }
  return {missing, total: STORES.reduce((n, s) => n + missing[s].length, 0), onlyHere: STORES.reduce((n, s) => { const have = new Set(incoming[s].map(r => r.id)); return n + local[s].filter(r => !have.has(r.id)).length; }, 0), conflicts};
}
