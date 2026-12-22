-- INVENTARIO DE EQUIPOS por versión (solo lectura). Antes de habilitar un formato nuevo de datos (UX05 F2–F4) hay que
-- saber qué equipos siguen con una versión anterior. Desde Visitas 1.11.0 cada envío se identifica como
-- «dispositivo-UUID;v1.11.0;f1»; 1.10.0 y anteriores envían solo «dispositivo-UUID».
-- LÍMITE: `records.device_id` guarda el ÚLTIMO equipo que escribió cada registro. Un teléfono que solo consulta, o cuyos
-- registros editó después otro equipo, no aparece: la ausencia aquí no prueba que ya se actualizó.
--   psql "$VISITAS_DB_URL" -X -v ON_ERROR_STOP=1 -f infra/visitas/operacion/08_clientes.sql
\set ON_ERROR_STOP on
\pset footer off
begin transaction read only;
\echo '== Equipos por versión del último envío (formato 0 = 1.10.0 o anterior)'
with envios as (
  select split_part(device_id, ';', 1) as equipo, coalesce(substring(device_id from ';v([0-9.]+)'), '≤ 1.10.0') as version,
         coalesce(substring(device_id from ';f([0-9]+)'), '0')::int as formato, updated_at
  from visitas.records where coalesce(device_id, '') <> ''),
ultimo as (select distinct on (equipo) equipo, version, formato, updated_at from envios order by equipo, updated_at desc)
select version, formato, count(*) as equipos, max(updated_at) as ultimo_envio from ultimo group by 1, 2 order by 2, 1;
rollback;
