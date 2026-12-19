-- PASO 6: LIMPIEZA INTEGRAL de Supabase (DESTRUCTIVA: autorización expresa; respaldo del paso 3 verificado; TODOS los
-- equipos retirados; sesiones cerradas en el paso 5 y vencido el plazo de los tokens). Una sola transacción:
-- cualquier comprobación fallida = sin cambios.
--   Exige que el CONTENIDO COMPLETO (huellas SHA-256 de registros, originales, posesiones y reservas, _huellas.sql)
--   sea idéntico al de la exportación aprobada, no solo el conteo.
--   Retira: todos los registros (activos y eliminados lógicamente), posesiones, originales registrados y reservas.
--   Desactiva los perfiles sintéticos (no los borra). Pasa a «produccion».
--   Conserva: estructura, catálogo del Maestro, perfil personal, asignaciones, configuración, secreto, topes,
--   contadores mensuales reales de R2 (ops_usage), auditoría (+ constancia) y la secuencia de cambios.
--   Base de bytes transitoria: lo registrado o reservado sigue físicamente en R2 hasta el paso 8 (no se falsea el uso).
--
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 <-v huellas=… -v seq_congelacion=… impresos por r2-lote.mjs parametros> \
--     -v admin_id=<uuid personal> -v sinteticos='<uuid>,<uuid>' -v jwt_exp_segundos=<vencimiento JWT del proyecto> \
--     -f infra/visitas/operacion/04_limpieza.sql
\set ON_ERROR_STOP on
\pset footer off
begin;
select pg_advisory_xact_lock(4210001);                         -- serializa con visitas_api.push
lock table visitas.records, visitas.blobs, visitas.quota_reservations in exclusive mode;
lock table visitas.quota_lock in exclusive mode;               -- serializa con reservas y conciliación
\ir _huellas.sql
create temp table param on commit drop as
select :'huellas'::jsonb as huellas, :'huellas_actuales'::jsonb as actuales, :'seq_congelacion'::bigint as seq0, :'admin_id'::uuid as admin_id,
       coalesce(string_to_array(nullif(trim(:'sinteticos'), ''), ','), '{}')::uuid[] as sinteticos, :'jwt_exp_segundos'::integer as jwt_exp;

do $$
declare p record; v_cierre timestamptz; v_ses integer;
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
  -- Huellas SHA-256 del contenido completo, idénticas a la exportación aprobada.
  if p.actuales <> p.huellas then
    raise exception 'El contenido difiere de la exportación aprobada (huellas SHA-256: actual % / aprobada %). Repetir inventario y exportación. No se cambió nada.', p.actuales, p.huellas;
  end if;
  if coalesce((select max(seq) from visitas.records), 0) <> p.seq0 then raise exception 'La secuencia de cambios avanzó desde la exportación (congelación rota). No se cambió nada.'; end if;
  -- Sesiones cerradas (paso 5) y tokens de acceso ya vencidos: ningún equipo olvidado puede subir nada.
  if p.jwt_exp is null or p.jwt_exp < 300 then raise exception 'jwt_exp_segundos debe ser el vencimiento JWT real del proyecto (≥ 300).'; end if;
  select max(at) into v_cierre from visitas.audit where action = 'cierre-sesiones';
  if v_cierre is null then raise exception 'Falta el cierre de sesiones (paso 5).'; end if;
  if v_cierre > now() - make_interval(secs => p.jwt_exp + 120) then
    raise exception 'Esperar a que venzan los tokens: faltan % s desde el cierre de sesiones.', ceil(extract(epoch from v_cierre + make_interval(secs => p.jwt_exp + 120) - now()));
  end if;
  execute 'select count(*) from auth.sessions where user_id in (select user_id from visitas.profiles)' into v_ses;
  if v_ses > 0 then raise exception 'Hay % sesiones abiertas de usuarios de Visitas después del cierre: alguien inició sesión durante la congelación. Revisar.', v_ses; end if;
end $$;

-- Base de bytes transitoria: lo que sigue físicamente en R2 hasta el paso 8 (registrado + reservado sin registrar).
insert into visitas.settings (key, value) values ('r2_baseline_bytes', '0') on conflict (key) do nothing;
update visitas.settings set value = (visitas.setting_bigint('r2_baseline_bytes', 0)
  + coalesce((select sum(size) from visitas.blobs), 0)
  + coalesce((select sum(size) from visitas.quota_reservations q where not exists (select 1 from visitas.blobs b where b.sha256 = q.sha256)), 0))::text
where key = 'r2_baseline_bytes';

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
  'huellas', p.huellas, 'entorno', 'produccion') from param p, resumen r;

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
