-- PASO 4: LIMPIEZA INTEGRAL de Supabase (DESTRUCTIVA: solo con autorización expresa, con el respaldo del paso 2
-- verificado y con TODOS los equipos ya retirados). Una sola transacción: cualquier comprobación fallida = sin cambios.
--   Retira: todos los registros (activos y eliminados lógicamente), posesiones de archivos, originales registrados y
--   reservas. Desactiva los perfiles sintéticos (no se borran ni se tocan sus cuentas de Auth). Pasa a «produccion».
--   Conserva: estructura, catálogo del Maestro, perfil personal, asignaciones, configuración, secreto, topes,
--   contadores mensuales reales de operaciones R2 (ops_usage), auditoría (más una constancia) y la secuencia de cambios.
--   Almacenamiento: los objetos de R2 siguen existiendo hasta el paso 5, así que la base de bytes pasa a contar lo
--   que estaba registrado o reservado (sin falsear el uso). El paso 5b la recalcula con lo que quede en el bucket.
--
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v esperados_registros=N -v esperados_originales=N \
--     -v seq_congelacion=N -v registros_md5=<md5> -v admin_id=<uuid personal> -v sinteticos='<uuid>,<uuid>' \
--     -f infra/visitas/operacion/03_limpieza.sql
-- (los cuatro primeros valores los imprime «node infra/visitas/operacion/r2-lote.mjs parametros <exportacion.json>»)
\set ON_ERROR_STOP on
\pset footer off
begin;
select pg_advisory_xact_lock(4210001);                         -- serializa con visitas_api.push
lock table visitas.records, visitas.blobs, visitas.quota_reservations in exclusive mode;
lock table visitas.quota_lock in exclusive mode;               -- serializa con reservas y conciliación
create temp table param on commit drop as
select :'esperados_registros'::integer as n_reg, :'esperados_originales'::integer as n_blob, :'seq_congelacion'::bigint as seq0,
       :'registros_md5'::text as md5_0, :'admin_id'::uuid as admin_id,
       coalesce(string_to_array(nullif(trim(:'sinteticos'), ''), ','), '{}')::uuid[] as sinteticos;

do $$
declare p record; v_md5 text;
begin
  select * into p from param;
  if (select value from visitas.settings where key = 'environment') is distinct from 'desarrollo' then
    raise exception 'El entorno no es «desarrollo»: la limpieza ya se aplicó o la configuración es otra. No se cambió nada.';
  end if;
  if not visitas.config_ready() then raise exception 'Configuración incompleta: no se continúa.'; end if;
  if not exists (select 1 from visitas.profiles where user_id = p.admin_id and role = 'admin' and active) then raise exception 'admin_id no es un administrador activo.'; end if;
  if p.admin_id = any(p.sinteticos) then raise exception 'El perfil personal no puede estar en la lista de sintéticos.'; end if;
  if exists (select 1 from unnest(p.sinteticos) s where not exists (select 1 from visitas.profiles where user_id = s)) then raise exception 'Algún id de «sinteticos» no es un perfil de Visitas.'; end if;
  if exists (select 1 from visitas.profiles where active and user_id <> p.admin_id and not user_id = any(p.sinteticos)) then
    raise exception 'Quedaría activo un perfil distinto del personal: incluilo en «sinteticos» o confirmalo con el propietario.';
  end if;
  select md5(coalesce(string_agg(store || ':' || id || ':' || rev || ':' || md5(data::text), ',' order by store, id), '')) into v_md5 from visitas.records;
  if (select count(*) from visitas.records) <> p.n_reg or coalesce((select max(seq) from visitas.records), 0) <> p.seq0 or v_md5 <> p.md5_0 then
    raise exception 'Los registros cambiaron desde la exportación (congelación rota). Repetir inventario y exportación. No se cambió nada.';
  end if;
  if (select count(*) from visitas.blobs) <> p.n_blob then raise exception 'Los originales cambiaron desde la exportación. No se cambió nada.'; end if;
end $$;

-- Base de bytes transitoria: lo que sigue físicamente en R2 hasta el paso 5 (registrado + reservado sin registrar).
update visitas.settings set value = (visitas.setting_bigint('r2_baseline_bytes', 0)
  + coalesce((select sum(size) from visitas.blobs), 0)
  + coalesce((select sum(size) from visitas.quota_reservations q where not exists (select 1 from visitas.blobs b where b.sha256 = q.sha256)), 0))::text
where key = 'r2_baseline_bytes';
insert into visitas.settings (key, value) select 'r2_baseline_bytes', (coalesce((select sum(size) from visitas.blobs), 0)
  + coalesce((select sum(size) from visitas.quota_reservations q where not exists (select 1 from visitas.blobs b where b.sha256 = q.sha256)), 0))::text
where not exists (select 1 from visitas.settings where key = 'r2_baseline_bytes');

create temp table resumen on commit drop as
select (select count(*) from visitas.records) as registros, (select count(*) from visitas.records where deleted) as eliminados_logicos,
       (select count(*) from visitas.blobs) as originales, (select count(*) from visitas.quota_reservations) as reservas;

delete from visitas.records;
do $$ begin if to_regclass('visitas.blob_grants') is not null then execute 'delete from visitas.blob_grants'; end if; end $$;
delete from visitas.quota_reservations;
delete from visitas.blobs;
update visitas.profiles pr set active = false from param p where pr.user_id = any(p.sinteticos);
update visitas.settings set value = 'produccion' where key = 'environment';

insert into visitas.audit (user_id, action, detail)
select p.admin_id, 'limpieza-puesta-en-operacion', jsonb_build_object('registros', r.registros, 'eliminados_logicos', r.eliminados_logicos,
  'originales', r.originales, 'reservas', r.reservas, 'perfiles_desactivados', cardinality(p.sinteticos), 'seq_congelacion', p.seq0,
  'registros_md5', p.md5_0, 'entorno', 'produccion') from param p, resumen r;

do $$
begin
  if exists (select 1 from visitas.records) or exists (select 1 from visitas.blobs) or exists (select 1 from visitas.quota_reservations) then raise exception 'Quedaron datos de prueba'; end if;
  if (select value from visitas.settings where key = 'environment') <> 'produccion' or not visitas.config_ready() then raise exception 'Entorno no quedó en produccion'; end if;
  if (select count(*) from visitas.profiles where active) <> 1 then raise exception 'Debe quedar exactamente un perfil activo (el personal)'; end if;
  if (select last_value from visitas.change_seq) < (select seq0 from param) then raise exception 'La secuencia retrocedió'; end if;
end $$;

\echo '== Resultado'
select r.*, (select value from visitas.settings where key = 'environment') as entorno, (select value from visitas.settings where key = 'r2_baseline_bytes') as base_bytes_transitoria,
       (select count(*) from visitas.profiles where active) as perfiles_activos from resumen r;
commit;
