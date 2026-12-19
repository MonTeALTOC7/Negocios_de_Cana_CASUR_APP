-- CASUR Visitas · Puesta en operación Zafra 2026/2027 · PASO 1: INVENTARIO (no modifica nada).
-- Todo ocurre dentro de una transacción que termina en ROLLBACK; solo usa tablas temporales de la sesión.
-- No muestra secretos (de visitas.settings solo nombres de clave, el entorno y la longitud del secreto) ni correos.
--
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 \
--     -v corte='2026-12-19T06:00:00Z' -v archivar='' -v conservar='' \
--     -f infra/visitas/operacion/01_inventario.sql > inventario-AAAAMMDD.txt
--
-- corte: instante desde el que todo lo registrado es OPERATIVO (ISO 8601 con zona; 00:00 de Managua = 06:00Z).
\set ON_ERROR_STOP on
\pset footer off
begin;
\ir _clasificacion.sql

\echo '== A. Configuración (sin valores secretos)'
select (select value from visitas.settings where key = 'environment') as entorno,
       visitas.config_ready() as configuracion_completa,
       (select length(value) from visitas.settings where key = 'blob_secret') as blob_secret_longitud,
       (select value from visitas.settings where key = 'r2_baseline_bytes') as r2_baseline_bytes,
       (select value from visitas.settings where key = 'proposal_documents') as propuesta_documental,
       (select string_agg(key, ', ' order by key) from visitas.settings) as claves;

\echo '== B. Perfiles de Visitas (cuentas de Auth: solo id, sin correo)'
select p.user_id, p.full_name, p.role, p.active, p.created_at,
       exists (select 1 from auth.users u where u.id = p.user_id) as cuenta_auth,
       (select to_jsonb(u) ->> 'last_sign_in_at' from auth.users u where u.id = p.user_id) as ultimo_ingreso,
       (select count(*) from visitas.records r where r.owner_id = p.user_id) as registros
from visitas.profiles p order by p.role, p.full_name;

\echo '== C. Registros por almacén, clase, entorno y eliminación lógica'
select store, clase, environment, deleted, count(*) as n, min(fecha) as desde, max(fecha) as hasta
from clasif group by 1, 2, 3, 4 order by 1, 2, 3, 4;

\echo '== D. Resumen de la transición propuesta (usar «a_archivar» como «esperados» en el paso 2)'
select count(*) filter (where clase = 'prueba') as a_archivar,
       count(*) filter (where clase = 'operativo') as a_conservar,
       count(*) filter (where clase = 'prueba' and deleted) as eliminaciones_logicas_a_archivar,
       count(*) filter (where clase = 'prueba' and store = 'documents') as documentos_remotos_a_archivar,
       count(*) filter (where clase = 'prueba' and created_at >= :'corte'::timestamptz) as recibidos_tras_corte_pero_capturados_antes
from clasif;

\echo '== E. Dispositivos que escribieron en el servidor'
select coalesce(device_id, '(sin id)') as dispositivo, count(*) as registros, min(updated_at) as primero, max(updated_at) as ultimo,
       count(*) filter (where clase = 'operativo') as operativos
from clasif group by 1 order by ultimo desc;

\echo '== F. Detalle (el propietario confirma esta lista)'
select k.clase, k.store, k.id, k.fecha, k.created_at as recibido, k.cliente_creado, k.producer_code, k.lot_key, k.deleted,
       p.full_name as autor, k.device_id
from clasif k left join visitas.profiles p on p.user_id = k.owner_id order by k.clase desc, k.fecha;

\echo '== G. Vínculos que cruzan el corte (deben ser 0; si no, revisar con el propietario)'
select k.clase, k.store, k.id, coalesce(k.visit_ref, k.finding_ref) as refiere_a, o.store as almacen_referido, o.clase as clase_referida
from clasif k join clasif o on o.id in (k.visit_ref, k.finding_ref)
where o.clase <> k.clase;

\echo '== H. Archivos (no se tocan en la transición)'
select (select count(*) from visitas.blobs) as originales_registrados,
       (select coalesce(sum(size), 0) from visitas.blobs) as bytes_registrados,
       (select count(*) from visitas.blobs b where exists (select 1 from clasif k join visitas.records r on r.store = k.store and r.id = k.id
          where k.clase = 'operativo' and r.store = 'photos' and r.data ->> 'sha256' = b.sha256)) as originales_de_operativos,
       (select count(*) from visitas.blobs b where not exists (select 1 from visitas.records r where r.store in ('photos', 'documents')
          and b.sha256 in (r.data ->> 'sha256', r.data ->> 'copySha256'))) as originales_sin_registro,
       (select count(*) from visitas.records r where r.store = 'photos' and not r.deleted
          and not exists (select 1 from visitas.blobs b where b.sha256 = r.data ->> 'sha256')) as fotos_sin_original,
       (select count(*) from visitas.quota_reservations q where not exists (select 1 from visitas.blobs b where b.sha256 = q.sha256)) as reservas_pendientes,
       case when to_regclass('visitas.blob_grants') is null then null
            else (xpath('/row/n/text()', query_to_xml('select count(*) as n from visitas.blob_grants', false, true, '')))[1]::text::int end as posesiones,
       visitas.bytes_state() as estado_bytes;

\echo '== I. Secuencia, auditoría y archivo previo'
select (select max(seq) from visitas.records) as seq_max_registros,
       (select last_value from visitas.change_seq) as change_seq,
       (select count(*) from visitas.audit) as auditoria_filas,
       (select max(at) from visitas.audit) as auditoria_ultima,
       to_regnamespace('visitas_archivo') is not null as existe_esquema_archivo;
rollback;
