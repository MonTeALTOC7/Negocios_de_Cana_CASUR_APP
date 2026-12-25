/* Base privada «casur-cosecha»: archivos, cargas y decisiones de cosecha. Vive solo en este equipo.
   Todo registro es inmutable y se agrega; corregir o deshacer agrega otro registro. Así, unir dos equipos nunca pisa datos. */
import {openExistingDatabase} from '../shared-data/maestro-central.js';
export const DB_NAME = 'casur-cosecha', DB_VERSION = 1, STORES = ['sources', 'loads', 'decisions'];
export const CHANNEL = 'casur-cosecha', WINDOW = Math.random().toString(36).slice(2);
const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || Error('No se pudo guardar en este equipo.')); });
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let opening = null;
export function open() {
  return opening ??= new Promise((ok, no) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, {keyPath: 'id'}); if (!r.result.objectStoreNames.contains('meta')) r.result.createObjectStore('meta', {keyPath: 'key'}); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); opening = null; }; r.result.onclose = () => { opening = null; }; ok(r.result); };
    r.onerror = () => { opening = null; no(r.error); };
    r.onblocked = () => { opening = null; no(Error('Hay otra ventana de la app abierta. Cerrala y volvé a intentar.')); };
  });
}
async function readAll(db) {
  const tx = db.transaction(STORES, 'readonly');
  const [sources, loads, decisions] = await Promise.all(STORES.map(s => req(tx.objectStore(s).getAll())));
  return {sources, loads, decisions};
}
export const read = async () => readAll(await open());
/** Lectura para otros módulos: no crea la base si no existe. */
export async function readExisting() {
  const db = await openExistingDatabase(DB_NAME); if (!db) return null;
  try { return STORES.every(s => db.objectStoreNames.contains(s)) ? await readAll(db) : null; } finally { db.close(); }
}
/** Agrega registros en una sola transacción: o entran todos o no entra ninguno. Uno que ya existe no se toca. */
export async function add(records) {
  const db = await open(), tx = db.transaction(STORES, 'readwrite'), finished = done(tx), added = {};
  finished.catch(() => {});
  for (const s of STORES) {
    const store = tx.objectStore(s), have = new Set(await req(store.getAllKeys())); added[s] = 0;
    for (const r of records[s] || []) if (!have.has(r.id)) { store.add(r); have.add(r.id); added[s]++; }
  }
  await finished; notify(); return added;
}
export const getMeta = async key => (await req((await open()).transaction('meta').objectStore('meta').get(key)))?.value ?? null;
export async function setMeta(key, value) { const tx = (await open()).transaction('meta', 'readwrite'); tx.objectStore('meta').put({key, value}); await done(tx); }
function notify() { try { const c = new BroadcastChannel(CHANNEL); c.postMessage(WINDOW); c.close(); } catch { /* sin aviso entre ventanas */ } }
