-- Reversión de 20261202000100_visitas_schema.sql (y, por cascada, de 20261208000100_visitas_cuotas.sql).
-- Elimina SOLO los esquemas «visitas» y «visitas_api». No toca public, auth, extensions ni ningún objeto de Riego o
-- Inventario. Como borra los registros de Visitas, EXIGE confirmación explícita cuando existen datos:
--   set visitas.confirmar_borrado = 'si';   (en la misma sesión, antes de ejecutar este archivo)
-- Antes de borrar datos reales: respaldar con pg_dump --schema=visitas y exportar los originales de R2.
do $$
declare n bigint := 0;
begin
  if to_regclass('visitas.records') is not null then
    select (select count(*) from visitas.records) + (select count(*) from visitas.blobs) + (select count(*) from visitas.profiles) into n;
  end if;
  if n > 0 and coalesce(current_setting('visitas.confirmar_borrado', true), '') <> 'si' then
    raise exception 'Hay % filas en visitas.*; para borrarlas ejecutá primero: set visitas.confirmar_borrado = ''si'';', n using errcode = '55000';
  end if;
end $$;
drop schema if exists visitas_api cascade;
drop schema if exists visitas cascade;
