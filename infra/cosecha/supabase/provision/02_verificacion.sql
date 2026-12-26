-- Verificación de solo lectura después de aplicar. No devuelve identificadores ni contenido.
begin transaction read only;
select 'esquemas' as control, count(*) = 2 as ok from pg_namespace where nspname in ('cosecha', 'cosecha_api');
select 'rls activa' as control, bool_and(relrowsecurity) as ok from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'cosecha' and c.relkind = 'r';
select 'sin politicas' as control, count(*) = 0 as ok from pg_policies where schemaname = 'cosecha';
select 'tablas sin permisos para anon/authenticated' as control, count(*) = 0 as ok from information_schema.role_table_grants where table_schema = 'cosecha' and grantee in ('anon', 'authenticated', 'PUBLIC');
select 'funciones de la API solo para authenticated' as control, count(*) = 0 as ok from information_schema.role_routine_grants where routine_schema = 'cosecha_api' and grantee in ('anon', 'PUBLIC');
select 'disparadores de solo agregar' as control, count(*) = 2 as ok from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'cosecha' and c.relname = 'registros' and not t.tgisinternal;
select 'miembros activos' as control, count(*) as cantidad from cosecha.miembros where activo;
select 'registros' as control, count(*) as cantidad, coalesce(sum(bytes), 0) as bytes from cosecha.registros;
rollback;
