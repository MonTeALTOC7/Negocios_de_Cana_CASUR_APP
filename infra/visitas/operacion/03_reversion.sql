-- CASUR Visitas · Puesta en operación · REVERSIÓN de un lote (requiere autorización expresa del propietario).
-- Devuelve a visitas.records los registros archivados del lote (con número de cambio NUEVO, para que los equipos los
-- reciban), reactiva los perfiles que se desactivaron y, si se pide, vuelve el entorno a «desarrollo».
-- El archivo NO se borra. No toca blobs, R2, Auth ni Worker.
--
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v lote='zafra-2026-27' -v admin_id=<uuid> \
--     -v restaurar_entorno=si -f infra/visitas/operacion/03_reversion.sql
--
-- restaurar_entorno=si → entorno «desarrollo» (vuelta completa al estado anterior; los registros creados después de la
-- transición quedan y se re-sellan como «desarrollo»). restaurar_entorno=no → solo se devuelven registros y perfiles.
\set ON_ERROR_STOP on
\pset footer off
begin;
select pg_advisory_xact_lock(4210001);
lock table visitas.records in exclusive mode;
create temp table param on commit drop as
select nullif(trim(:'lote'), '') as lote, :'admin_id'::uuid as admin_id, lower(trim(:'restaurar_entorno')) = 'si' as entorno;

do $$
declare p record; v_n integer;
begin
  select * into p from param;
  if to_regclass('visitas_archivo.records') is null then raise exception 'No existe el archivo (visitas_archivo): no hay nada que revertir.'; end if;
  execute 'select count(*) from visitas_archivo.records where lote = $1' into v_n using p.lote;
  if v_n = 0 then raise exception 'No hay registros archivados con el lote %.', p.lote; end if;
  if not exists (select 1 from visitas.profiles where user_id = p.admin_id and role = 'admin' and active) then raise exception 'admin_id no es un administrador activo.'; end if;
  if exists (select 1 from visitas.records r join visitas_archivo.records a on a.store = r.store and a.id = r.id where a.lote = p.lote) then
    raise exception 'Algún registro archivado volvió a existir en la tabla viva (mismo almacén e id). Revisar antes de revertir.';
  end if;
end $$;

update visitas.settings set value = 'desarrollo' where key = 'environment' and (select entorno from param);
select set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true) from param;
-- Reactivar primero los perfiles (los registros de autores sintéticos no requieren perfil activo para insertarse por
-- el administrador, pero así queda el estado previo completo).
update visitas.profiles pr set active = a.active_antes from visitas_archivo.perfiles a, param p where a.lote = p.lote and a.user_id = pr.user_id;
insert into visitas.records (store, id, rev, data, owner_id, environment, device_id, created_at)
select a.store, a.id, a.rev, a.data, a.owner_id, '', a.device_id, a.created_at from visitas_archivo.records a, param p where a.lote = p.lote order by a.seq;
update visitas.records set data = data where environment is distinct from (select value from visitas.settings where key = 'environment');

insert into visitas.audit (user_id, action, detail)
select p.admin_id, 'reversion-transicion', jsonb_build_object('lote', p.lote, 'restaurados', (select count(*) from visitas_archivo.records a where a.lote = p.lote),
  'entorno', (select value from visitas.settings where key = 'environment')) from param p;

do $$
begin
  if exists (select 1 from visitas_archivo.records a, param p where a.lote = p.lote and not exists (select 1 from visitas.records r where r.store = a.store and r.id = a.id and r.rev = a.rev and r.data = a.data)) then
    raise exception 'Algún registro no se restauró idéntico.';
  end if;
end $$;
\echo '== Resultado'
select (select lote from param) as lote, (select count(*) from visitas.records) as registros_vivos,
       (select value from visitas.settings where key = 'environment') as entorno, (select count(*) from visitas.profiles where active) as perfiles_activos;
commit;
