-- Verificación de SOLO LECTURA posterior a la migración. Cada fila debe decir «ok = true».
select 'esquemas propios' as comprobacion, count(*) = 2 as ok from pg_namespace where nspname in ('visitas', 'visitas_api')
union all select 'RLS en todas las tablas de visitas', bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'visitas' and c.relkind = 'r'
union all select 'anon sin acceso a esquemas', not has_schema_privilege('anon', 'visitas', 'usage') and not has_schema_privilege('anon', 'visitas_api', 'usage')
union all select 'anon sin permisos en tablas de visitas', not exists (select 1 from information_schema.role_table_grants where table_schema in ('visitas', 'visitas_api') and grantee = 'anon')
union all select 'anon sin EXECUTE en funciones', not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('visitas', 'visitas_api') and has_function_privilege('anon', p.oid, 'execute'))
union all select 'authenticated sin permisos directos en configuración, cuota ni auditoría', not exists (
  select 1 from information_schema.role_table_grants where table_schema = 'visitas' and grantee = 'authenticated' and table_name in ('settings', 'audit', 'quota_lock', 'quota_reservations', 'ops_usage', 'catalog_haciendas', 'catalog_suertes'))
union all select 'sin clave foránea hacia auth.users', not exists (select 1 from pg_constraint where confrelid = 'auth.users'::regclass and connamespace in ('visitas'::regnamespace, 'visitas_api'::regnamespace))
union all select 'configuración completa (entorno y secreto)', visitas.config_ready()
union all select 'catálogo del Maestro cargado', (select count(*) from visitas.catalog_haciendas) > 0
union all select 'al menos un administrador activo', exists (select 1 from visitas.profiles where role = 'admin' and active)
union all select 'funciones de cuota presentes', to_regprocedure('visitas_api.reserve_upload(text,bigint,text)') is not null and to_regprocedure('visitas_api.authorize_read(text,boolean)') is not null
union all select 'conciliación de originales pendientes presente (1.4.1)', to_regprocedure('visitas_api.admin_pending_uploads(integer,boolean)') is not null
  and to_regprocedure('visitas_api.admin_resolve_upload(text,boolean,bigint,text,bigint,text)') is not null
  and exists (select 1 from information_schema.columns where table_schema = 'visitas' and table_name = 'quota_reservations' and column_name = 'attempts');
-- Exposición en la API: el esquema visitas_api debe figurar en «Exposed schemas» junto con los que ya había; visitas NO.
-- (Se comprueba en Settings → API, o consultando: select setting from pg_settings where name = 'pgrst.db_schemas'; según la plataforma.)
