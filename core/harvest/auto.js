/* Comprueba si hay datos nuevos de Cosecha al abrir la app, aunque no se entre a Cosecha: así están listos, también sin conexión.
   Sin el servicio configurado no descarga ni crea nada. Con Cosecha abierta lo hace ella: las dos comparten la misma espera y la misma base. */
import {SYNC} from './sync-config.js';
export async function keepFresh() {
  if (!SYNC.url) return null;
  const [{createSync}, db, {valid}] = await Promise.all([import('./sync.js'), import('./db.js'), import('../../modules/cosecha/js/package.js')]), sync = createSync({config: SYNC, store: db, validate: valid});
  let wait = 0; const soon = ms => { clearTimeout(wait); wait = setTimeout(() => { if (document.visibilityState === 'visible') void sync.run().catch(() => {}); }, ms); };
  window.addEventListener('online', () => soon(500)); document.addEventListener('visibilitychange', () => soon(500)); setInterval(() => { if (navigator.onLine !== false) soon(0); }, 5 * 60 * 1000); soon(1500); return sync;
}
