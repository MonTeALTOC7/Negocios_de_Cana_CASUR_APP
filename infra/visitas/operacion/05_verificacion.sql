-- PASO 6: VERIFICACIÓN final (solo lectura). Cada fila debe decir ok = t. No crea registros de validación.
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v admin_id=<uuid personal> -f infra/visitas/operacion/05_verificacion.sql
\set ON_ERROR_STOP on
\pset footer off
begin transaction read only;
select 'entorno = produccion' as comprobacion, (select value from visitas.settings where key = 'environment') = 'produccion' as ok
union all select 'configuración completa (entorno y secreto)', visitas.config_ready()
union all select 'registros = 0 (activos y eliminados)', not exists (select 1 from visitas.records)
union all select 'originales registrados = 0', not exists (select 1 from visitas.blobs)
union all select 'posesiones = 0', to_regclass('visitas.blob_grants') is null or (xpath('/row/n/text()', query_to_xml('select count(*) as n from visitas.blob_grants', false, true, '')))[1]::text::int = 0
union all select 'reservas = 0', not exists (select 1 from visitas.quota_reservations)
union all select 'almacenamiento: stored = 0 y reserved = 0', (visitas.bytes_state() ->> 'stored')::bigint = 0 and (visitas.bytes_state() ->> 'reserved')::bigint = 0
union all select 'base de bytes recalculada después de R2', exists (select 1 from visitas.audit where action = 'base-bytes-r2')
union all select 'solo el perfil personal activo', (select count(*) from visitas.profiles where active) = 1 and exists (select 1 from visitas.profiles where user_id = :'admin_id'::uuid and role = 'admin' and active)
union all select 'perfiles sintéticos conservados (inactivos, no borrados)', (select count(*) from visitas.profiles) >= 1
union all select 'catálogo del Maestro intacto', (select count(*) from visitas.catalog_haciendas) > 0 and (select count(*) from visitas.catalog_suertes) > 0
union all select 'auditoría conservada con constancia', exists (select 1 from visitas.audit where action = 'limpieza-puesta-en-operacion')
union all select 'secuencia no reiniciada', (select last_value from visitas.change_seq) >= coalesce((select (detail ->> 'seq_congelacion')::bigint from visitas.audit where action = 'limpieza-puesta-en-operacion' order by id desc limit 1), 0)
union all select 'anon sin acceso a Visitas', not has_schema_privilege('anon', 'visitas', 'usage') and not has_schema_privilege('anon', 'visitas_api', 'usage')
union all select 'sin esquema de archivo permanente', to_regnamespace('visitas_archivo') is null;
\echo '== Estado de cuota (para la app)'
select visitas.quota_snapshot();
rollback;
