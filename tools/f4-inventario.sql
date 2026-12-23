-- INVENTARIO DE EQUIPOS para activar F4 (solo lectura). Una fila por equipo: versión y formato de su último envío.
-- No devuelve identificadores de equipos ni de personas: numera los equipos por su primer envío («Equipo 1», «Equipo 2»…).
-- LÍMITE: un equipo que nunca envió, o cuyos registros editó después otro, no aparece. Por eso tools/activar-f4.mjs exige
-- además declarar cuántos equipos usan Visitas.
--   psql "$VISITAS_DB_URL" -X -v ON_ERROR_STOP=1 --csv -q -f tools/f4-inventario.sql > inventario.csv
\set ON_ERROR_STOP on
begin transaction read only;
with envios as (
  select split_part(device_id, ';', 1) as id, coalesce(substring(device_id from ';v([0-9.]+)'), '1.10.0 o anterior') as version,
         coalesce(substring(device_id from ';f([0-9]+)'), '0')::int as formato, updated_at
  from visitas.records where coalesce(device_id, '') <> ''),
ultimo as (select distinct on (id) id, version, formato, updated_at from envios order by id, updated_at desc),
total as (select id, count(*) as registros, min(updated_at) as primero from envios group by id)
select 'Equipo ' || row_number() over (order by t.primero, t.id) as equipo, u.version, u.formato, t.registros, u.updated_at as ultimo_envio
from ultimo u join total t using (id) order by t.primero, t.id;
rollback;
