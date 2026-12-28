/* Qué registros usa este equipo. Con la distribución activa, un equipo de consulta calcula solo con lo publicado: lo que alguien haya
   cargado o decidido ahí antes se conserva guardado, pero no cambia las cifras oficiales. Quien administra usa lo publicado y lo suyo por enviar. */
const CLASSES = ['sources', 'loads', 'decisions'];
/** `sync`: lo guardado por sync.js en este equipo. Hasta que hay algo publicado, cada equipo sigue trabajando con lo suyo, como siempre. */
export const isReader = sync => (sync?.cursor || 0) > 0 && !(sync.admin && sync.approved);
export function visible(data, sync, configured) {
  const every = CLASSES.reduce((n, c) => n + data[c].length, 0); if (!configured || !sync) return {data, reader: false, own: 0};
  const reader = isReader(sync), known = new Set(sync.known), aside = new Set(sync.aside), only = c => reader || (sync.role === 'operador' && c !== 'decisions'), out = Object.fromEntries(CLASSES.map(c => [c, data[c].filter(only(c) ? r => known.has(r.id) : r => !aside.has(r.id) || known.has(r.id))]));   // quien solo registra decisiones usa la báscula oficial, no una propia
  return {data: out, reader, own: every - CLASSES.reduce((n, c) => n + out[c].length, 0)};
}
