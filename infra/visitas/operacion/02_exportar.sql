-- PASO 3b: EXPORTACIÓN externa de todo lo que la limpieza retirará (solo lectura). Base de la RECUPERACIÓN dirigida
-- (07_recuperacion.sql) y del manifiesto de R2 (r2-lote.mjs). Incluye las huellas SHA-256 del contenido completo
-- (_huellas.sql) que la limpieza exigirá idénticas. No incluye blob_secret ni correos.
-- Complementa, no reemplaza, el pg_dump verificado (DOCUMENTOS_WORK §2).
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v salida="$R/exportacion.json" -f infra/visitas/operacion/02_exportar.sql
\set ON_ERROR_STOP on
begin transaction isolation level repeatable read read only;   -- una sola instantánea para huellas y datos
\ir _huellas.sql
\pset format unaligned
\pset tuples_only on
\o :salida
select jsonb_build_object(
  'formato', 'casur-visitas-exportacion-2', 'generado', now(), 'servidor', current_setting('server_version'),
  'entorno', (select value from visitas.settings where key = 'environment'),
  'r2_baseline_bytes', (select value from visitas.settings where key = 'r2_baseline_bytes'),
  'change_seq', (select last_value from visitas.change_seq),
  'seq_congelacion', coalesce((select max(seq) from visitas.records), 0),
  'huellas', :'huellas_actuales'::jsonb,
  'records', coalesce((select jsonb_agg(jsonb_build_object('store', store, 'id', id, 'rev', rev, 'data', data, 'owner_id', owner_id, 'environment', environment,
      'deleted', deleted, 'device_id', device_id, 'seq', seq, 'created_at', created_at, 'updated_at', updated_at) order by seq) from visitas.records), '[]'),
  'blobs', coalesce((select jsonb_agg(jsonb_build_object('sha256', sha256, 'size', size, 'content_type', content_type, 'uploaded_by', uploaded_by, 'uploaded_at', uploaded_at) order by sha256) from visitas.blobs), '[]'),
  'blob_grants', case when to_regclass('visitas.blob_grants') is null then null else (xpath('/row/n/text()', query_to_xml(
      'select coalesce(jsonb_agg(jsonb_build_object(''sha256'', sha256, ''user_id'', user_id, ''source'', source, ''granted_at'', granted_at) order by sha256, user_id), ''[]'')::text as n from visitas.blob_grants', false, true, '')))[1]::text::jsonb end,
  'quota_reservations', coalesce((select jsonb_agg(to_jsonb(q) order by q.sha256) from visitas.quota_reservations q), '[]'),
  'profiles', coalesce((select jsonb_agg(jsonb_build_object('user_id', user_id, 'role', role, 'active', active) order by user_id) from visitas.profiles), '[]')
)::text;
\o
rollback;
