-- PASO 10: VERIFICACIÓN final (solo lectura). Cada fila debe decir ok = t. No crea registros de validación.
-- Completar con «r2-lote.mjs inventario» (huérfanos y objetos de prueba en R2 = 0).
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v admin_id=<uuid personal> -f infra/visitas/operacion/06_verificacion.sql
\set ON_ERROR_STOP on
\pset footer off
begin transaction read only;
\ir _huellas.sql
select 'entorno = produccion' as comprobacion, (select value from visitas.settings where key = 'environment') = 'produccion' as ok
union all select 'configuración completa (entorno y secreto)', visitas.config_ready()
union all select 'huellas: registros, originales, posesiones y reservas en cero', (select bool_and(coalesce((v ->> 'n')::int, 0) = 0) from jsonb_each(:'huellas_actuales'::jsonb) e(k, v) where jsonb_typeof(v) = 'object')
union all select 'registros = 0 (activos y eliminados)', not exists (select 1 from visitas.records)
union all select 'originales registrados = 0', not exists (select 1 from visitas.blobs)
union all select 'reservas = 0', not exists (select 1 from visitas.quota_reservations)
union all select 'almacenamiento: stored = 0 y reserved = 0', (visitas.bytes_state() ->> 'stored')::bigint = 0 and (visitas.bytes_state() ->> 'reserved')::bigint = 0
union all select 'base de bytes recalculada después de R2', exists (select 1 from visitas.audit where action = 'base-bytes-r2')
union all select 'solo el perfil personal activo', (select count(*) from visitas.profiles where active) = 1 and exists (select 1 from visitas.profiles where user_id = :'admin_id'::uuid and role = 'admin' and active)
union all select 'sin sesiones de Visitas anteriores a la limpieza', to_regclass('auth.sessions') is not null and (xpath('/row/n/text()', query_to_xml(
    'select count(*) as n from auth.sessions s where s.user_id in (select user_id from visitas.profiles) and s.created_at < (select max(at) from visitas.audit where action = ''limpieza-puesta-en-operacion'')', false, true, '')))[1]::text::int = 0
union all select 'catálogo del Maestro intacto', (select count(*) from visitas.catalog_haciendas) > 0 and (select count(*) from visitas.catalog_suertes) > 0
union all select 'auditoría conservada con constancias', exists (select 1 from visitas.audit where action = 'limpieza-puesta-en-operacion') and exists (select 1 from visitas.audit where action = 'cierre-sesiones')
union all select 'secuencia no reiniciada', (select last_value from visitas.change_seq) >= coalesce((select (detail ->> 'seq_congelacion')::bigint from visitas.audit where action = 'limpieza-puesta-en-operacion' order by id desc limit 1), 0)
union all select 'anon sin acceso a Visitas', not has_schema_privilege('anon', 'visitas', 'usage') and not has_schema_privilege('anon', 'visitas_api', 'usage')
union all select 'sin esquema de archivo permanente', to_regnamespace('visitas_archivo') is null;
\echo '== Contadores mensuales de R2 (conservados) y estado de cuota'
select period, op_class, used from visitas.ops_usage order by 1 desc, 2;
select visitas.quota_snapshot();
rollback;
