-- PASO 9: base de bytes DEFINITIVA, después de eliminar en R2 (paso 8) los objetos de prueba.
-- bytes_bucket = «bytes_restantes» del informe de inventario de R2 posterior a la eliminación (r2-lote.mjs inventario),
-- contrastado con el panel de R2: objetos que quedan en el bucket (huérfanos inventariados y ajenos, que NO se eliminan
-- automáticamente). Ejecutar ANTES del primer registro operativo; si ya hubiera originales operativos, se descuentan.
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v bytes_bucket=N -f infra/visitas/operacion/05_base_r2.sql
\set ON_ERROR_STOP on
\pset footer off
begin;
lock table visitas.quota_lock in exclusive mode;
create temp table param on commit drop as select :'bytes_bucket'::bigint as bytes;
do $$
declare v bigint := (select bytes from param) - coalesce((select sum(size) from visitas.blobs), 0);
begin
  if (select value from visitas.settings where key = 'environment') <> 'produccion' then raise exception 'Primero la limpieza (paso 6).'; end if;
  if not exists (select 1 from visitas.audit where action = 'limpieza-puesta-en-operacion') then raise exception 'No consta la limpieza.'; end if;
  if v < 0 then raise exception 'bytes_bucket es menor que los originales registrados: revisar la medición.'; end if;
  update visitas.settings set value = v::text where key = 'r2_baseline_bytes';
  insert into visitas.audit (action, detail) values ('base-bytes-r2', jsonb_build_object('bytes_bucket', (select bytes from param), 'base', v));
end $$;
select visitas.bytes_state() as estado_bytes;
commit;
