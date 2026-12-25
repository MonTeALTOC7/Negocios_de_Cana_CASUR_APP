/* Paquete de respaldo y transferencia: un solo archivo de texto con todo lo del equipo.
   Unir es agregar lo que falta: los registros son inmutables, así que repetir, cruzar o cambiar el orden da el mismo resultado. */
import {STORES} from '../../../core/harvest/db.js';
import {currentDecisions, newer} from '../../../core/harvest/program.js';
export const FORMAT = 'casur-cosecha-paquete', VERSION = 1;
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const through = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
export const sha256 = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function pack(data, {createdAt, device}) {
  const body = JSON.stringify(Object.fromEntries(STORES.map(s => [s, [...data[s]].sort((a, b) => a.id < b.id ? -1 : 1)]))), raw = new TextEncoder().encode(body), gz = typeof CompressionStream === 'function';
  return JSON.stringify({format: FORMAT, version: VERSION, createdAt, device, counts: Object.fromEntries(STORES.map(s => [s, data[s].length])), encoding: gz ? 'gzip-base64' : 'texto', sha256: await sha256(body), data: gz ? b64(await through(raw, new CompressionStream('gzip'))) : body});
}
const shape = {sources: r => r.parts && r.loadedAt && r.zafra, loads: r => Array.isArray(r.tickets) && r.cut?.date && r.loadedAt && r.zafra, decisions: r => r.type && r.target && r.at};
/** Lee y verifica el paquete completo antes de tocar nada. */
export async function unpack(text) {
  let p; try { p = JSON.parse(text); } catch { throw Error('El archivo no es un paquete de Cosecha o llegó incompleto.'); }
  if (p?.format !== FORMAT) throw Error('El archivo no es un paquete de Cosecha.');
  if (p.version > VERSION) throw Error('El paquete viene de una versión más nueva de la app. Actualizá este equipo y volvé a intentar.');
  let body; try { body = p.encoding === 'gzip-base64' ? new TextDecoder().decode(await through(un64(p.data), new DecompressionStream('gzip'))) : p.data; } catch { throw Error('El paquete está dañado o incompleto. Volvé a enviarlo desde el otro equipo.'); }
  if (await sha256(body) !== p.sha256) throw Error('El paquete está dañado: su contenido no coincide con la verificación.');
  const data = JSON.parse(body);
  for (const s of STORES) if (!Array.isArray(data[s]) || data[s].some(r => !r?.id || !shape[s](r))) throw Error('El paquete tiene registros que no se reconocen. No se cambió nada.');
  return {data, createdAt: p.createdAt, device: p.device};
}
/** Qué agregaría el paquete y qué decisiones quedarían distintas de las de este equipo. */
export function planMerge(local, incoming) {
  const missing = Object.fromEntries(STORES.map(s => { const have = new Set(local[s].map(r => r.id)); return [s, incoming[s].filter(r => !have.has(r.id))]; }));
  const mine = currentDecisions(local.decisions), theirs = currentDecisions(incoming.decisions), known = new Set(incoming.decisions.map(d => d.id)), conflicts = [];
  for (const [k, a] of mine) { const b = theirs.get(k); if (!b || a.id === b.id || JSON.stringify(a.value) === JSON.stringify(b.value) && JSON.stringify(a.data ?? null) === JSON.stringify(b.data ?? null)) continue; if (known.has(a.id) || local.decisions.some(d => d.id === b.id)) continue; conflicts.push({type: a.type, target: a.target, mine: a, theirs: b, wins: newer(b, a) ? 'theirs' : 'mine'}); }
  // Una carga deshecha en un equipo puede haber dejado boletos que otra carga solo vio como repetidos.
  const undone = missing.decisions.filter(d => d.type === 'deshacer' && d.value), warnings = [];
  if (undone.length) warnings.push('El otro equipo deshizo una carga. Si notás boletos faltantes, volvé a cargar el último reporte completo de báscula.');
  return {missing, total: STORES.reduce((n, s) => n + missing[s].length, 0), onlyHere: STORES.reduce((n, s) => { const have = new Set(incoming[s].map(r => r.id)); return n + local[s].filter(r => !have.has(r.id)).length; }, 0), conflicts, warnings};
}
