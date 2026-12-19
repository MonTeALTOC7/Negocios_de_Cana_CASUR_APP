-- CASUR Visitas · Puesta en operación Zafra 2026/2027 · PASO 2: TRANSICIÓN (requiere autorización expresa del propietario).
-- Una sola transacción: si cualquier comprobación falla, NO cambia nada.
--   1. Mueve los registros de PRUEBA de visitas.records a visitas_archivo.records (copia íntegra; nada se destruye).
--   2. Cambia el entorno del proyecto de «desarrollo» a «produccion».
--   3. Reclasifica como operativos los registros que quedan (los posteriores al corte): el disparador los vuelve a
--      sellar con el entorno nuevo y les da un número de cambio nuevo (los equipos los vuelven a recibir).
--   4. Desactiva (no borra) los perfiles sintéticos indicados; guarda su estado anterior para revertir.
--   5. Deja constancia en visitas.audit.
-- NO toca: visitas.blobs, posesiones, reservas, cuotas, catálogo, perfiles no indicados, Auth, R2, Worker ni otros esquemas.
-- NO reinicia la secuencia de cambios (los cursores de los equipos siguen siendo válidos).
--
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 \
--     -v corte='2026-12-19T06:00:00Z' -v archivar='' -v conservar='' \
--     -v esperados=<a_archivar del inventario> -v lote='zafra-2026-27' \
--     -v admin_id=<uuid del perfil admin personal> -v sinteticos='<uuid,uuid>' \
--     -f infra/visitas/operacion/02_transicion.sql
\set ON_ERROR_STOP on
\pset footer off
begin;
-- Serializa con visitas_api.push (mismo bloqueo consultivo) y bloquea escrituras concurrentes en la tabla.
select pg_advisory_xact_lock(4210001);
lock table visitas.records in exclusive mode;
\ir _clasificacion.sql

create temp table param on commit drop as
select :'corte'::timestamptz as corte, :'esperados'::integer as esperados, nullif(trim(:'lote'), '') as lote,
       :'admin_id'::uuid as admin_id,
       coalesce(string_to_array(nullif(trim(:'sinteticos'), ''), ','), '{}')::uuid[] as sinteticos;

do $$
declare p record; v_n integer;
begin
  select * into p from param;
  if p.lote is null or p.lote !~ '^[a-z0-9][a-z0-9-]{2,40}$' then raise exception 'Lote inválido (minúsculas, números y guiones)'; end if;
  if (select value from visitas.settings where key = 'environment') is distinct from 'desarrollo' then
    raise exception 'El entorno actual no es «desarrollo»: la transición ya se aplicó o la configuración es otra. No se cambió nada.';
  end if;
  if not visitas.config_ready() then raise exception 'Configuración incompleta (entorno o secreto): no se continúa.'; end if;
  if not exists (select 1 from visitas.profiles where user_id = p.admin_id and role = 'admin' and active) then
    raise exception 'admin_id no corresponde a un perfil administrador activo.';
  end if;
  if p.admin_id = any(p.sinteticos) then raise exception 'El perfil personal no puede estar en la lista de sintéticos.'; end if;
  if exists (select 1 from unnest(p.sinteticos) s where not exists (select 1 from visitas.profiles where user_id = s)) then
    raise exception 'Algún id de «sinteticos» no es un perfil de Visitas.';
  end if;
  select count(*) into v_n from clasif where clase = 'prueba';
  if v_n <> p.esperados then
    raise exception 'Se esperaban % registros de prueba y la clasificación da %. Repetir el inventario: algo cambió desde entonces.', p.esperados, v_n;
  end if;
  if exists (select 1 from clasif where clase = 'prueba' and store = 'documents') then
    raise exception 'Hay registros remotos de documentos de prueba: no estaba previsto (sincronización documental inactiva). Revisar antes.';
  end if;
  if exists (select 1 from clasif k join clasif o on o.id in (k.visit_ref, k.finding_ref) where o.clase <> k.clase) then
    raise exception 'Hay vínculos que cruzan el corte (inventario, sección G). Resolverlos con «archivar»/«conservar».';
  end if;
  if to_regclass('visitas_archivo.records') is not null then
    execute 'select count(*) from visitas_archivo.records where lote = $1' into v_n using p.lote;
    if v_n > 0 then raise exception 'El lote % ya existe en el archivo.', p.lote; end if;
  end if;
end $$;

-- 1. Archivo (esquema propio, NO expuesto en la API, sin permisos para anon ni authenticated).
create schema if not exists visitas_archivo;
revoke all on schema visitas_archivo from public, anon, authenticated;
create table if not exists visitas_archivo.records (
  lote text not null, archivado_en timestamptz not null default now(), corte timestamptz not null,
  store text not null, id text not null, rev integer not null, data jsonb not null, producer_code text, zone text, lot_key text,
  owner_id uuid not null, environment text not null, deleted boolean not null, device_id text, seq bigint not null,
  created_at timestamptz not null, updated_at timestamptz not null,
  primary key (lote, store, id));
create table if not exists visitas_archivo.perfiles (
  lote text not null, user_id uuid not null, active_antes boolean not null, cambiado_en timestamptz not null default now(),
  primary key (lote, user_id));
alter table visitas_archivo.records enable row level security;
alter table visitas_archivo.perfiles enable row level security;
revoke all on all tables in schema visitas_archivo from public, anon, authenticated;

insert into visitas_archivo.records (lote, corte, store, id, rev, data, producer_code, zone, lot_key, owner_id, environment, deleted, device_id, seq, created_at, updated_at)
select p.lote, p.corte, r.store, r.id, r.rev, r.data, r.producer_code, r.zone, r.lot_key, r.owner_id, r.environment, r.deleted, r.device_id, r.seq, r.created_at, r.updated_at
from visitas.records r join clasif k on k.store = r.store and k.id = r.id and k.clase = 'prueba', param p;

-- Retiro de la tabla viva SOLO de lo que quedó archivado, con comprobación de integridad.
do $$
declare p record; v_arch integer; v_del integer; v_md5_arch text; v_md5_sel text;
begin
  select * into p from param;
  select count(*), md5(string_agg(store || ':' || id || ':' || rev || ':' || md5(data::text), ',' order by store, id)) into v_arch, v_md5_arch
    from visitas_archivo.records where lote = p.lote;
  select md5(string_agg(r.store || ':' || r.id || ':' || r.rev || ':' || md5(r.data::text), ',' order by r.store, r.id)) into v_md5_sel
    from visitas.records r join clasif k on k.store = r.store and k.id = r.id and k.clase = 'prueba';
  if v_arch <> p.esperados or v_md5_arch is distinct from v_md5_sel then raise exception 'La copia de archivo no coincide con la selección: no se retira nada.'; end if;
  delete from visitas.records r using visitas_archivo.records a where a.lote = p.lote and a.store = r.store and a.id = r.id and a.rev = r.rev and a.data = r.data;
  get diagnostics v_del = row_count;
  if v_del <> p.esperados then raise exception 'Se retirarían % registros y se archivaron %: no se cambia nada.', v_del, p.esperados; end if;
end $$;

-- 2. Entorno operativo.
update visitas.settings set value = 'produccion' where key = 'environment';

-- 3. Reclasificación de lo conservado (posterior al corte). El disparador fija entorno, seq y updated_at; no cambia
--    rev, datos, autor ni fechas de creación. Se ejecuta con la identidad del administrador personal (como en la API).
select set_config('request.jwt.claims', json_build_object('sub', admin_id, 'role', 'authenticated')::text, true) from param;
update visitas.records set data = data where environment is distinct from 'produccion';

-- 4. Perfiles sintéticos: se desactivan (reversible). La cuenta de Auth no se toca.
insert into visitas_archivo.perfiles (lote, user_id, active_antes)
select p.lote, pr.user_id, pr.active from visitas.profiles pr, param p where pr.user_id = any(p.sinteticos);
update visitas.profiles pr set active = false from param p where pr.user_id = any(p.sinteticos);

-- 5. Constancia.
insert into visitas.audit (user_id, action, detail)
select p.admin_id, 'transicion-operativa', jsonb_build_object('lote', p.lote, 'corte', p.corte, 'archivados', p.esperados,
  'conservados', (select count(*) from visitas.records), 'perfiles_desactivados', cardinality(p.sinteticos), 'entorno', 'produccion')
from param p;

-- Comprobaciones finales (si alguna falla, se revierte TODO).
do $$
begin
  if (select value from visitas.settings where key = 'environment') <> 'produccion' or not visitas.config_ready() then raise exception 'Entorno no quedó en produccion'; end if;
  if exists (select 1 from visitas.records where environment <> 'produccion') then raise exception 'Quedan registros sin reclasificar'; end if;
  if exists (select 1 from visitas.records r join visitas_archivo.records a on a.store = r.store and a.id = r.id and a.lote = (select lote from param)) then raise exception 'Un registro archivado sigue vivo'; end if;
  if has_schema_privilege('anon', 'visitas_archivo', 'usage') or has_schema_privilege('authenticated', 'visitas_archivo', 'usage') then raise exception 'El archivo quedó accesible'; end if;
end $$;

\echo '== Resultado'
select (select lote from param) as lote,
       (select count(*) from visitas_archivo.records where lote = (select lote from param)) as archivados,
       (select count(*) from visitas.records) as operativos,
       (select value from visitas.settings where key = 'environment') as entorno,
       (select count(*) from visitas.profiles where active) as perfiles_activos,
       (select max(seq) from visitas.records) as seq_max;
commit;
