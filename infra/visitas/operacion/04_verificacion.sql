-- CASUR Visitas · Puesta en operación · PASO 4: VERIFICACIÓN posterior (no modifica nada: termina en ROLLBACK).
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v lote='zafra-2026-27' -f infra/visitas/operacion/04_verificacion.sql
-- Cada fila debe decir ok = true.
\set ON_ERROR_STOP on
\pset footer off
begin;
select 'entorno del proyecto = produccion' as comprobacion, (select value from visitas.settings where key = 'environment') = 'produccion' as ok
union all select 'configuración completa', visitas.config_ready()
union all select 'todos los registros vivos son operativos', not exists (select 1 from visitas.records where environment <> 'produccion')
union all select 'ningún registro archivado sigue vivo', not exists (select 1 from visitas.records r join visitas_archivo.records a on a.store = r.store and a.id = r.id and a.lote = :'lote')
union all select 'archivo con el lote', exists (select 1 from visitas_archivo.records where lote = :'lote')
union all select 'archivo sin acceso para anon/authenticated', not has_schema_privilege('anon', 'visitas_archivo', 'usage') and not has_schema_privilege('authenticated', 'visitas_archivo', 'usage')
union all select 'archivo no expuesto con permisos de tabla', not exists (select 1 from information_schema.role_table_grants where table_schema = 'visitas_archivo' and grantee in ('anon', 'authenticated', 'PUBLIC'))
union all select 'secuencia no reiniciada', (select last_value from visitas.change_seq) >= coalesce((select max(seq) from visitas_archivo.records), 0)
union all select 'originales registrados conservados (blobs)', (select count(*) from visitas.blobs) > 0 or not exists (select 1 from visitas_archivo.records where store = 'photos')
union all select 'fotos operativas con original', not exists (select 1 from visitas.records r where r.store = 'photos' and not r.deleted and not exists (select 1 from visitas.blobs b where b.sha256 = r.data ->> 'sha256'))
union all select 'al menos un administrador activo', exists (select 1 from visitas.profiles where role = 'admin' and active)
union all select 'catálogo del Maestro intacto (haciendas > 0)', (select count(*) from visitas.catalog_haciendas) > 0
union all select 'constancia en auditoría', exists (select 1 from visitas.audit where action = 'transicion-operativa' and detail ->> 'lote' = :'lote');
\echo '== Registros vivos por almacén y entorno'
select store, environment, deleted, count(*) from visitas.records group by 1, 2, 3 order by 1, 2, 3;
rollback;
