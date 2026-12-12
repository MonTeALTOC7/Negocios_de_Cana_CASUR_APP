-- Huella del estado de Visitas (1.5.2; 1.5.3 añade posesiones de archivos). Solo LECTURA. No devuelve valores secretos (de visitas.settings solo nombres de
-- clave y la longitud de blob_secret), ni contenido de registros: cantidades y resúmenes MD5 de identificadores.
-- Uso: en el SQL editor del proyecto QA antes de aplicar la propuesta (y después de restaurar, para comparar), o con
-- tools/verificar-respaldo.mjs sobre una restauración aislada. Las dos huellas deben ser idénticas.
select jsonb_pretty(jsonb_build_object(
  'servidor', current_setting('server_version'),
  'pgcrypto', (select extversion from pg_extension where extname = 'pgcrypto'),
  'pgcrypto_esquema', (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto'),
  'propuesta_documental', (select value from visitas.settings where key = 'proposal_documents'),
  'settings_claves', (select jsonb_agg(key order by key) from visitas.settings),
  'blob_secret_longitud', (select length(value) from visitas.settings where key = 'blob_secret'),
  'records', (select jsonb_object_agg(store, n) from (select store, count(*) as n from visitas.records group by store) t),
  'records_md5', (select md5(coalesce(string_agg(store || ':' || id || ':' || rev || ':' || deleted, ',' order by store, id), '')) from visitas.records),
  'records_datos_md5', (select md5(coalesce(string_agg(md5(data::text), ',' order by store, id), '')) from visitas.records),
  'change_seq_max', (select max(seq) from visitas.records),
  'blobs', (select count(*) from visitas.blobs),
  'blobs_md5', (select md5(coalesce(string_agg(sha256 || ':' || size || ':' || content_type, ',' order by sha256), '')) from visitas.blobs),
  'blobs_bytes', (select coalesce(sum(size), 0) from visitas.blobs),
  -- 1.5.3: posesiones (blob_grants) y asociaciones sin posesión verificable; null mientras la propuesta no esté aplicada.
  'posesiones', case when to_regclass('visitas.blob_grants') is null then null else (xpath('/row/n/text()', query_to_xml(
    'select coalesce(jsonb_object_agg(source, n), ''{}'')::text as n from (select source, count(*) as n from visitas.blob_grants group by source) t', false, true, '')))[1]::text::jsonb end,
  'posesiones_md5', case when to_regclass('visitas.blob_grants') is null then null else (xpath('/row/n/text()', query_to_xml(
    'select md5(coalesce(string_agg(sha256 || '':'' || user_id || '':'' || source, '','' order by sha256, user_id), '''')) as n from visitas.blob_grants', false, true, '')))[1]::text end,
  'asociaciones_no_verificadas', case when to_regclass('visitas.blob_grants') is null then null else (xpath('/row/n/text()', query_to_xml(
    'select count(*) as n from visitas.records r join visitas.blobs b on b.sha256 = case when r.store = ''photos'' then r.data ->> ''sha256'' else r.data ->> ''copySha256'' end where r.store in (''photos'', ''documents'') and not exists (select 1 from visitas.blob_grants g where g.sha256 = b.sha256 and g.user_id = r.owner_id)', false, true, '')))[1]::text::int end,
  'fotos_sin_blob', (select count(*) from visitas.records r where r.store = 'photos' and not r.deleted and not exists (select 1 from visitas.blobs b where b.sha256 = r.data ->> 'sha256')),
  'profiles', (select count(*) from visitas.profiles),
  'profiles_md5', (select md5(coalesce(string_agg(user_id || ':' || role || ':' || active, ',' order by user_id), '')) from visitas.profiles),
  'assignments', (select count(*) from visitas.assignments),
  'catalogo', (select jsonb_build_object('haciendas', (select count(*) from visitas.catalog_haciendas), 'suertes', (select count(*) from visitas.catalog_suertes))),
  'quota_reservations', (select count(*) from visitas.quota_reservations),
  'ops_usage', (select coalesce(jsonb_object_agg(period || '/' || op_class, used), '{}') from visitas.ops_usage),
  'audit', (select count(*) from visitas.audit),
  'funciones_md5', (select md5(string_agg(pg_get_functiondef(p.oid), E'\n' order by p.oid::regprocedure::text)) from pg_proc p where p.pronamespace in ('visitas'::regnamespace, 'visitas_api'::regnamespace) and p.prokind = 'f'),
  'funciones', (select count(*) from pg_proc p where p.pronamespace in ('visitas'::regnamespace, 'visitas_api'::regnamespace)),
  'politicas_md5', (select md5(coalesce(string_agg(tablename || ':' || policyname || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), E'\n' order by tablename, policyname), '')) from pg_policies where schemaname = 'visitas'),
  'tablas_rls', (select jsonb_object_agg(c.relname, c.relrowsecurity) from pg_class c where c.relnamespace = 'visitas'::regnamespace and c.relkind = 'r'),
  'permisos_md5', (select md5(coalesce(string_agg(grantee || ':' || table_name || ':' || privilege_type, ',' order by grantee, table_name, privilege_type), '')) from information_schema.role_table_grants where table_schema in ('visitas', 'visitas_api') and grantee in ('anon', 'authenticated', 'service_role')),
  'ejecucion_md5', (select md5(coalesce(string_agg(grantee || ':' || routine_name, ',' order by grantee, routine_name), '')) from information_schema.routine_privileges where routine_schema in ('visitas', 'visitas_api') and grantee in ('anon', 'authenticated', 'service_role')),
  'restricciones_md5', (select md5(string_agg(conname || ':' || pg_get_constraintdef(oid), E'\n' order by conname)) from pg_constraint where connamespace = 'visitas'::regnamespace)
)) as huella;
