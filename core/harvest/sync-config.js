/* Servicio de sincronización de Cosecha. Vacío = sin activar: la app trabaja solo con lo guardado en el equipo.
   Se completa cuando el propietario autoriza la migración (infra/cosecha/README.md). La clave es la pública del proyecto:
   sin una cuenta autorizada no da acceso a nada. */
export const SYNC = {url: '', key: ''};
