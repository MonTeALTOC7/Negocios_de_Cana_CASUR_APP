-- RECUPERACIÓN dirigida desde la exportación del paso 3b (solo con autorización expresa). Devuelve registros (idénticos,
-- con número de cambio NUEVO para que los equipos los reciban), originales, posesiones, reservas, estado de perfiles,
-- base de bytes y, con restaurar_entorno=si, el entorno «desarrollo». Al final exige huellas SHA-256 IDÉNTICAS a las de
-- la exportación. ANTES: «r2-lote.mjs restaurar» (objetos + metadatos, verificados por descarga y SHA-256).
-- Se detiene si ya hay registros (no mezcla pruebas con operación). Fallback total: pg_dump (DOCUMENTOS_WORK §2).
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -v entrada="$R/exportacion.json" -v admin_id=<uuid> \
--     -v restaurar_entorno=si -f infra/visitas/operacion/07_recuperacion.sql
\set ON_ERROR_STOP on
\pset footer off
\set datos `cat :'entrada'`
begin;
select pg_advisory_xact_lock(4210001);
lock table visitas.records, visitas.blobs, visitas.quota_reservations in exclusive mode;
lock table visitas.quota_lock in exclusive mode;
create temp table param on commit drop as select :'datos'::jsonb as j, :'admin_id'::uuid as admin_id, lower(trim(:'restaurar_entorno')) = 'si' as entorno;

do $$
declare p record;
begin
  select * into p from param;
  if p.j ->> 'formato' is distinct from 'casur-visitas-exportacion-2' then raise exception 'El archivo no es una exportación válida (formato 2).'; end if;
  if exists (select 1 from visitas.records) then raise exception 'Ya hay registros (operativos): la recuperación no los mezcla con pruebas. Decidir con el propietario.'; end if;
  if exists (select 1 from visitas.blobs) or exists (select 1 from visitas.quota_reservations) then raise exception 'Ya hay originales o reservas vigentes: revisar antes de recuperar.'; end if;
  if not exists (select 1 from visitas.profiles where user_id = p.admin_id and role = 'admin' and active) then raise exception 'admin_id no es un administrador activo.'; end if;
end $$;

update visitas.settings set value = (select j ->> 'entorno' from param) where key = 'environment' and (select entorno from param);
update visitas.settings set value = (select j ->> 'r2_baseline_bytes' from param) where key = 'r2_baseline_bytes' and (select j ->> 'r2_baseline_bytes' from param) is not null;
update visitas.profiles pr set active = (x ->> 'active')::boolean from param p, jsonb_array_elements(p.j -> 'profiles') x where pr.user_id = (x ->> 'user_id')::uuid;
select set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true) from param;

insert into visitas.blobs select r.* from param p, jsonb_populate_recordset(null::visitas.blobs, p.j -> 'blobs') r;
do $$ begin
  if to_regclass('visitas.blob_grants') is not null and jsonb_typeof((select j -> 'blob_grants' from param)) = 'array' then
    execute 'insert into visitas.blob_grants select r.* from param p, jsonb_populate_recordset(null::visitas.blob_grants, p.j -> ''blob_grants'') r';
  end if;
end $$;
insert into visitas.quota_reservations select r.* from param p, jsonb_populate_recordset(null::visitas.quota_reservations, p.j -> 'quota_reservations') r;
insert into visitas.records (store, id, rev, data, owner_id, environment, device_id, created_at)
select x.store, x.id, x.rev, x.data, x.owner_id, '', x.device_id, x.created_at
from param p, jsonb_to_recordset(p.j -> 'records') as x(store text, id text, rev integer, data jsonb, owner_id uuid, device_id text, created_at timestamptz, seq bigint)
order by x.seq;

insert into visitas.audit (user_id, action, detail)
select admin_id, 'recuperacion-exportacion', jsonb_build_object('registros', jsonb_array_length(j -> 'records'), 'originales', jsonb_array_length(j -> 'blobs'),
  'entorno', (select value from visitas.settings where key = 'environment')) from param;

\ir _huellas.sql
create temp table recuperado on commit drop as select :'huellas_actuales'::jsonb as h;
do $$
declare v_act jsonb := (select h from recuperado); v_exp jsonb := (select j -> 'huellas' from param);
begin
  if v_act <> v_exp then raise exception 'Lo recuperado no es idéntico a la exportación (huellas SHA-256: % / %).', v_act, v_exp; end if;
end $$;
\echo '== Resultado'
select (select count(*) from visitas.records) as registros, (select count(*) from visitas.blobs) as originales,
       (select value from visitas.settings where key = 'environment') as entorno, (select count(*) from visitas.profiles where active) as perfiles_activos,
       :'huellas_actuales'::jsonb as huellas;
commit;
