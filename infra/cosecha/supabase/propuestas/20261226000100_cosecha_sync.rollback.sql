-- Reversión de 20261226000100_cosecha_sync.sql. Elimina SOLO los esquemas «cosecha» y «cosecha_api».
-- No toca ningún otro esquema. Los datos de cada equipo no se pierden: siguen en su base local y en sus respaldos.
-- Por seguridad se niega a borrar registros: si la tabla tiene datos hay que pasar -v confirmar=si, después de exportarlos.
--   psql "$DATABASE_URL" -v confirmar=no -f 20261226000100_cosecha_sync.rollback.sql
-- Además: quitar «cosecha_api» de Settings → API → Exposed schemas, conservando los demás.
\if :{?confirmar}
\else
  \set confirmar no
\endif
select set_config('cosecha.confirmar', :'confirmar', false);
do $$
declare n bigint := 0;
begin
  if to_regclass('cosecha.registros') is not null then execute 'select count(*) from cosecha.registros' into n; end if;
  if n > 0 and current_setting('cosecha.confirmar', true) is distinct from 'si' then
    raise exception 'Hay % registros en cosecha.registros. Exportalos y repetí con -v confirmar=si.', n using errcode = '55000';
  end if;
end $$;
drop schema if exists cosecha_api cascade;
drop schema if exists cosecha cascade;
