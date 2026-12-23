-- INVENTARIO DE EQUIPOS para activar F4 (solo lectura). Una fila por equipo: versión y formato de su último envío.
-- LÍMITE: un equipo que nunca envió, o cuyos registros editó después otro, no aparece. Por eso tools/activar-f4.mjs exige
-- además declarar cuántos equipos usan Visitas.
--   psql "$VISITAS_DB_URL" -X -v ON_ERROR_STOP=1 --csv -q -f tools/f4-inventario.sql > inventario.csv
\set ON_ERROR_STOP on
begin transaction read only;
with envios as (
  select split_part(device_id, ';', 1) as equipo, coalesce(substring(device_id from ';v([0-9.]+)'), '1.10.0 o anterior') as version,
         coalesce(substring(device_id from ';f([0-9]+)'), '0')::int as formato, updated_at
  from visitas.records where coalesce(device_id, '') <> '')
select distinct on (equipo) equipo, version, formato, updated_at as ultimo_envio from envios order by equipo, updated_at desc;
rollback;
