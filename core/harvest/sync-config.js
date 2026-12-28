/* Servicio que distribuye los datos oficiales de Cosecha (infra/cosecha/README.md).
   La clave es la PÚBLICA del proyecto, la misma que ya usa Riego: solo permite leer lo publicado. Para escribir hace falta una cuenta dada de alta, y lo comprueba el servidor.
   Funciona solo en la dirección publicada: una copia local, de prueba o de otro sitio trabaja sin servicio y nunca toca los datos reales.
   Para apagarlo: PUBLISHED = {url: '', key: ''}. */
const PUBLISHED = {url: 'https://fbatjsbdybliradxjhdm.supabase.co', key: 'sb_publishable_iV_LGXZzcBk0bvA3FQdz8A_9CsKSXoS'};
export const SYNC = globalThis.location?.hostname === 'montealtoc7.github.io' ? PUBLISHED : {url: '', key: ''};
