-- Verificación de solo lectura después de aplicar. No devuelve identificadores ni contenido. Una sola consulta: sirve en psql y en el editor SQL de Supabase.
-- Todos los renglones con «ok» deben decir true.
select v.control, v.cantidad, v.ok from (
  select 1 as orden, 'esquemas creados' as control, count(*) as cantidad, count(*) = 2 as ok from pg_namespace where nspname in ('cosecha', 'cosecha_api')
  union all select 2, 'rls activa en todas las tablas', count(*), bool_and(relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'cosecha' and c.relkind = 'r'
  union all select 3, 'sin politicas', count(*), count(*) = 0 from pg_policies where schemaname = 'cosecha'
  union all select 4, 'tablas sin permisos para anon ni authenticated', count(*), count(*) = 0 from information_schema.role_table_grants where table_schema = 'cosecha' and grantee in ('anon', 'authenticated', 'PUBLIC')
  union all select 5, 'anon solo consulta: estado y traer', count(*), coalesce(string_agg(routine_name, ',' order by routine_name), '') = 'estado,traer' from information_schema.role_routine_grants where routine_schema = 'cosecha_api' and grantee = 'anon'
  union all select 6, 'enviar no es publica', count(*), count(*) = 0 from information_schema.role_routine_grants where routine_schema = 'cosecha_api' and routine_name = 'enviar' and grantee in ('anon', 'PUBLIC')
  union all select 7, 'disparadores: solo agregar y encadenar', count(*), count(*) = 3 from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'cosecha' and c.relname = 'registros' and not t.tgisinternal
  union all select 8, 'con cuenta se puede enviar', count(*), count(*) = 1 from information_schema.role_routine_grants where routine_schema = 'cosecha_api' and routine_name = 'enviar' and grantee = 'authenticated'
  union all select 9, 'personas que administran', count(*), null from cosecha.miembros where activo and rol = 'administrador'
  union all select 10, 'registros publicados', count(*), null from cosecha.registros
) v order by v.orden;
