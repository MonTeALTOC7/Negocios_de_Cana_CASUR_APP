-- CASUR Visitas · Puesta en operación Zafra 2026/2027 · PASO 2: INVENTARIO (solo lectura; termina en ROLLBACK).
-- Decisión del propietario (19-Dic-2026): TODO lo existente hasta la congelación es de PRUEBA. No hay fecha de corte.
-- No muestra secretos (de visitas.settings: nombres de clave, entorno y longitud del secreto) ni correos.
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -f infra/visitas/operacion/01_inventario.sql > inventario.txt
\set ON_ERROR_STOP on
\pset footer off
begin transaction read only;

\echo '== A. Configuración'
select (select value from visitas.settings where key = 'environment') as entorno, visitas.config_ready() as configuracion_completa,
       (select length(value) from visitas.settings where key = 'blob_secret') as blob_secret_longitud,
       (select value from visitas.settings where key = 'r2_baseline_bytes') as r2_baseline_bytes,
       (select value from visitas.settings where key = 'proposal_documents') as propuesta_documental,
       (select string_agg(key, ', ' order by key) from visitas.settings) as claves,
       to_regnamespace('visitas_archivo') is not null as existe_archivo_plan_anterior;

\echo '== B. Perfiles (sin correo). Elegir: admin_id = perfil personal; sinteticos = el resto'
select p.user_id, p.full_name, p.role, p.active, exists (select 1 from auth.users u where u.id = p.user_id) as cuenta_auth,
       (select to_jsonb(u) ->> 'last_sign_in_at' from auth.users u where u.id = p.user_id) as ultimo_ingreso,
       (select count(*) from visitas.records r where r.owner_id = p.user_id) as registros,
       (select count(*) from visitas.assignments a where a.user_id = p.user_id) as asignaciones,
       case when to_regclass('auth.sessions') is null then null else (xpath('/row/n/text()', query_to_xml(
         format('select count(*) as n from auth.sessions where user_id = %L', p.user_id), false, true, '')))[1]::text::int end as sesiones_auth
from visitas.profiles p order by p.role, p.full_name;

\echo '== C. Registros (todos se retiran), incluidas las eliminaciones lógicas'
select store, environment, deleted, count(*) as n, min(created_at) as primero, max(updated_at) as ultimo from visitas.records group by 1, 2, 3 order by 1, 2, 3;

\echo '== D. Dispositivos que escribieron en el servidor'
select coalesce(device_id, '(sin id)') as dispositivo, count(*) as registros, max(updated_at) as ultimo from visitas.records group by 1 order by 3 desc;

\echo '== E. Archivos y almacenamiento'
select (select count(*) from visitas.blobs) as originales, (select coalesce(sum(size), 0) from visitas.blobs) as bytes_originales,
       (select count(*) from visitas.quota_reservations) as reservas,
       (select count(*) from visitas.quota_reservations q where not exists (select 1 from visitas.blobs b where b.sha256 = q.sha256)) as reservas_sin_original,
       case when to_regclass('visitas.blob_grants') is null then null
            else (xpath('/row/n/text()', query_to_xml('select count(*) as n from visitas.blob_grants', false, true, '')))[1]::text::int end as posesiones,
       visitas.bytes_state() as estado_bytes;

\echo '== F. Operaciones mensuales de R2 (contadores reales: NO se reinician)'
select period, op_class, used, updated_at from visitas.ops_usage order by period desc, op_class;

\echo '== G. Congelación: huellas SHA-256 que la limpieza exigirá idénticas (contenido completo, no solo conteo)'
\ir _huellas.sql
select jsonb_pretty(:'huellas_actuales'::jsonb) as huellas;
\echo '== H. Congelación: secuencia y auditoría'
select (select count(*) from visitas.records) as esperados_registros,
       (select count(*) from visitas.blobs) as esperados_originales,
       coalesce((select max(seq) from visitas.records), 0) as seq_congelacion,
       (select last_value from visitas.change_seq) as change_seq,
       (select count(*) from visitas.audit) as auditoria_filas;
rollback;
