-- Visitas de Campo CASUR · esquema remoto (Supabase / PostgreSQL 15+).
-- Migración ADITIVA: crea únicamente los esquemas «visitas» y «visitas_api» y sus objetos. No modifica, no reemplaza y no
-- lee datos de ningún otro esquema (public, Riego, Inventario), no cambia roles, permisos por defecto, extensiones
-- ni parámetros de la API. Se puede aplicar en un proyecto Supabase compartido porque aborta (sin cambios) si encuentra
-- que «visitas» o «visitas_api» ya existen. Reversión: supabase/rollback/20261202000100_visitas_schema_down.sql.
--
-- Requisitos del proyecto: extensión pgcrypto en el esquema «extensions» (viene con Supabase). Después de aplicar:
--   · exponer «visitas_api» en la API CONSERVANDO la lista de esquemas ya expuestos (Settings → API → Exposed schemas);
--     el esquema «visitas» NO se expone;
--   · cargar configuración y catálogo del Maestro (supabase/provision/).
--
-- Modelo de seguridad
--   · Autenticación individual (Supabase Auth). Perfil obligatorio y activo en visitas.profiles; sin perfil no hay acceso
--     aunque la cuenta exista en Auth por otra aplicación del mismo proyecto.
--   · Roles: admin (todo), supervisor y tecnico (según asignaciones por productor, finca, zona o suerte; además, sus
--     propios registros). La zona de un registro NO la declara el cliente: se deriva en el servidor del catálogo del
--     Maestro (visitas.catalog_haciendas). Los permisos se aplican con RLS; el frontend no decide nada.
--   · Las funciones de visitas_api son SECURITY INVOKER (RLS siempre aplica), salvo las de administración y las de cuota.
--   · Escrituras serializadas (advisory lock): el número de cambio (seq) sigue el orden de confirmación.
--   · Fotos: los originales viven en Cloudflare R2 (nunca en Supabase). Un registro de foto solo se acepta si su SHA-256
--     fue registrado por el Worker tras verificar el archivo, con una firma HMAC (que incluye tipo y tamaño) que el cliente
--     no puede forjar. Sin la configuración completa (entorno y secreto) el esquema rechaza escrituras (falla cerrado).

do $$
begin
  if exists (select from pg_namespace where nspname in ('visitas', 'visitas_api')) then
    raise exception 'Preflight: ya existe el esquema visitas o visitas_api. Esta migración solo crea objetos nuevos y no sobrescribe nada; revisá el proyecto antes de continuar.' using errcode = '42P06';
  end if;
  if to_regprocedure('auth.uid()') is null then raise exception 'Preflight: falta auth.uid() (¿es un proyecto Supabase?)' using errcode = '55000'; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') or not exists (select from pg_roles where rolname = 'anon') then
    raise exception 'Preflight: faltan los roles anon/authenticated de Supabase' using errcode = '55000';
  end if;
end $$;

create extension if not exists pgcrypto with schema extensions;   -- sin efecto si ya está instalada
do $$ begin
  if to_regprocedure('extensions.hmac(text,text,text)') is null then
    raise exception 'Preflight: pgcrypto debe estar en el esquema extensions (falta extensions.hmac)' using errcode = '55000';
  end if;
end $$;

create schema visitas;
create schema visitas_api;
revoke all on schema visitas from public, anon;
revoke all on schema visitas_api from public, anon;
grant usage on schema visitas, visitas_api to authenticated;

/* ---------- Configuración del proyecto (no legible por usuarios) ---------- */
create table visitas.settings (key text primary key, value text not null);
-- Valores obligatorios (se cargan al aprovisionar, nunca en el repositorio):
--   environment  = 'desarrollo' | 'produccion'   (separa registros de prueba de operativos)
--   blob_secret  = secreto compartido con el Worker para firmar el registro de originales verificados

/* ---------- Usuarios, roles y asignaciones ---------- */
-- Sin clave foránea hacia auth.users a propósito: en un proyecto compartido, una referencia desde Visitas podría
-- impedir que otra aplicación elimine una cuenta de Auth. Un perfil huérfano no puede iniciar sesión.
create table visitas.profiles (
  user_id uuid primary key,
  full_name text not null check (length(full_name) between 2 and 120),
  role text not null check (role in ('admin', 'supervisor', 'tecnico')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table visitas.assignments (
  id bigint generated always as identity primary key,
  user_id uuid not null references visitas.profiles(user_id) on delete cascade,
  scope text not null check (scope in ('productor', 'finca', 'zona', 'suerte')),
  value text not null check (length(value) between 1 and 60),
  unique (user_id, scope, value)
);

/* ---------- Catálogo del Maestro (fuente autorizada del alcance; se carga con supabase/provision/) ---------- */
create table visitas.catalog_haciendas (
  producer_code text primary key check (producer_code ~ '^[0-9A-Z]{1,12}$'),
  name text not null,
  zone text not null check (length(zone) between 1 and 60)
);
create table visitas.catalog_suertes (
  lot_key text primary key check (lot_key ~ '^[0-9A-Z]{1,12}[|][0-9]{2,}[A-Z]*$'),
  producer_code text not null references visitas.catalog_haciendas(producer_code) on delete cascade
);

/* ---------- Registros sincronizados ---------- */
create sequence visitas.change_seq;
create table visitas.records (
  store text not null check (store in ('visits', 'findings', 'followups', 'photos')),
  id text not null check (id ~ '^[a-z]+-[A-Za-z0-9-]{1,80}$'),
  rev integer not null check (rev >= 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and data ->> 'id' = id),
  producer_code text,
  zone text,
  lot_key text,
  owner_id uuid not null references visitas.profiles(user_id),
  environment text not null,
  deleted boolean not null default false,
  device_id text,
  seq bigint not null default nextval('visitas.change_seq'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (store, id)
);
create index records_seq_idx on visitas.records (seq);
create index records_producer_idx on visitas.records (producer_code);
create index records_photo_sha_idx on visitas.records ((data ->> 'sha256')) where store = 'photos';

create table visitas.blobs (
  sha256 text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  size bigint not null check (size > 0 and size <= 26214400),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif')),
  uploaded_by uuid not null references visitas.profiles(user_id),
  uploaded_at timestamptz not null default now()
);

create table visitas.audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  action text not null,
  store text,
  record_id text,
  rev integer,
  detail jsonb
);

/* ---------- Funciones auxiliares (SECURITY DEFINER, solo leen el contexto del usuario actual) ---------- */
create function visitas.current_profile_role() returns text language sql stable security definer set search_path = '' as $$
  select p.role from visitas.profiles p where p.user_id = auth.uid() and p.active
$$;
create function visitas.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(visitas.current_profile_role() = 'admin', false)
$$;
/* Zona del Maestro de un productor/finca (fuente autorizada; el cliente no la decide). */
create function visitas.zone_of(p_producer text) returns text language sql stable security definer set search_path = '' as $$
  select h.zone from visitas.catalog_haciendas h where h.producer_code = p_producer
$$;
/* Productor y finca comparten código en el Maestro vigente (código de hacienda). La zona se deriva del catálogo. */
create function visitas.in_scope(p_producer text, p_lot text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from visitas.assignments a join visitas.profiles p on p.user_id = a.user_id and p.active
    where a.user_id = auth.uid() and (
      (a.scope in ('productor', 'finca') and a.value = p_producer)
      or (a.scope = 'zona' and a.value = visitas.zone_of(p_producer))
      or (a.scope = 'suerte' and a.value = p_lot)))
$$;
create function visitas.project_environment() returns text language sql stable security definer set search_path = '' as $$
  select value from visitas.settings where key = 'environment'
$$;
create function visitas.log(p_action text, p_store text, p_id text, p_rev integer, p_detail jsonb) returns void language sql security definer set search_path = '' as $$
  insert into visitas.audit (user_id, action, store, record_id, rev, detail) values (auth.uid(), p_action, p_store, p_id, p_rev, p_detail)
$$;
/* ¿Hay un original verificado con ese SHA-256? (independiente de quién lo subió; no revela contenido ni dueño). */
create function visitas.blob_registered(p_sha text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from visitas.blobs b where b.sha256 = p_sha)
$$;
/* Configuración mínima para operar: entorno válido y secreto de firma de al menos 32 caracteres. Falla cerrado. */
create function visitas.config_ready() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select value in ('desarrollo', 'produccion') from visitas.settings where key = 'environment'), false)
     and coalesce((select length(value) >= 32 from visitas.settings where key = 'blob_secret'), false)
$$;
/* Verifica la firma del Worker sobre un original ya comprobado (sha256, tamaño, tipo, usuario, instante).
   Devuelve siempre true/false (nunca NULL): si falta el secreto o algún dato, es false. */
create function visitas.valid_blob_signature(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p_sig is not null and length(s.value) >= 32
      and p_sig = encode(extensions.hmac(p_sha || ':' || p_size || ':' || p_type || ':' || auth.uid() || ':' || p_issued, s.value, 'sha256'), 'hex')
      and abs(extract(epoch from now()) - p_issued) < 600
    from visitas.settings s where s.key = 'blob_secret'), false)
$$;
revoke all on all functions in schema visitas from public, anon;
grant execute on function visitas.current_profile_role(), visitas.is_admin(), visitas.zone_of(text), visitas.in_scope(text, text), visitas.project_environment(),
  visitas.blob_registered(text), visitas.config_ready(), visitas.log(text, text, text, integer, jsonb),
  visitas.valid_blob_signature(text, bigint, text, bigint, text) to authenticated;

/* ---------- Disparadores: identidad y metadatos que el cliente no controla ---------- */
create function visitas.records_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id; new.created_at := old.created_at; new.store := old.store; new.id := old.id;
  end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  new.environment := visitas.project_environment();
  new.seq := nextval('visitas.change_seq'); new.updated_at := now();
  new.producer_code := nullif(new.data -> 'producer' ->> 'code', '');
  new.lot_key := nullif(new.data ->> 'lotKey', '');
  -- La zona la fija el servidor desde el catálogo del Maestro; la que declare el cliente se ignora.
  new.zone := visitas.zone_of(new.producer_code);
  if new.producer_code is not null and new.zone is null and not visitas.is_admin() then
    raise exception 'Productor fuera del catálogo del Maestro' using errcode = '22023';
  end if;
  if new.lot_key is not null and (new.producer_code is null or split_part(new.lot_key, '|', 1) <> new.producer_code) then
    raise exception 'La suerte no corresponde al productor' using errcode = '22023';
  end if;
  new.deleted := new.data ? 'deletedAt' and new.data ->> 'deletedAt' is not null;
  if pg_column_size(new.data) > 65536 then raise exception 'Registro demasiado grande' using errcode = '22023'; end if;
  if new.store = 'photos' then
    if coalesce(new.data ->> 'sha256', '') !~ '^[0-9a-f]{64}$' then raise exception 'Foto sin SHA-256 válido' using errcode = '22023'; end if;
    if not visitas.blob_registered(new.data ->> 'sha256') then raise exception 'Falta el original verificado' using errcode = 'P0002'; end if;
  end if;
  return new;
end $$;
create trigger records_guard before insert or update on visitas.records for each row execute function visitas.records_guard();

/* ---------- Privilegios y RLS ---------- */
revoke all on all tables in schema visitas from public, anon, authenticated;
revoke all on all sequences in schema visitas from public, anon, authenticated;
revoke all on all tables in schema visitas_api from public, anon, authenticated;
grant select, insert, update on visitas.records to authenticated;
grant select, insert on visitas.blobs to authenticated;
grant select on visitas.profiles, visitas.assignments to authenticated;
grant usage on sequence visitas.change_seq to authenticated;
alter table visitas.settings enable row level security;          -- sin políticas: nadie la lee salvo funciones definer
alter table visitas.audit enable row level security;
alter table visitas.profiles enable row level security;
alter table visitas.assignments enable row level security;
alter table visitas.records enable row level security;
alter table visitas.blobs enable row level security;
alter table visitas.catalog_haciendas enable row level security;   -- sin políticas: solo lo leen funciones definer
alter table visitas.catalog_suertes enable row level security;

create policy profiles_read on visitas.profiles for select to authenticated
  using (user_id = auth.uid() or visitas.current_profile_role() in ('admin', 'supervisor'));
create policy assignments_read on visitas.assignments for select to authenticated
  using (user_id = auth.uid() or visitas.is_admin());

create policy records_read on visitas.records for select to authenticated using (
  visitas.current_profile_role() is not null and (
    visitas.is_admin() or owner_id = auth.uid() or (producer_code is not null and visitas.in_scope(producer_code, lot_key))));
create policy records_insert on visitas.records for insert to authenticated with check (
  visitas.current_profile_role() is not null and owner_id = auth.uid() and (
    visitas.is_admin() or (producer_code is null) or visitas.in_scope(producer_code, lot_key)));
create policy records_update on visitas.records for update to authenticated
  using (visitas.current_profile_role() is not null and (visitas.is_admin() or owner_id = auth.uid() or (producer_code is not null and visitas.in_scope(producer_code, lot_key))))
  with check (visitas.current_profile_role() is not null and (visitas.is_admin() or (producer_code is null and owner_id = auth.uid()) or visitas.in_scope(producer_code, lot_key)));

create policy blobs_read on visitas.blobs for select to authenticated using (
  visitas.current_profile_role() is not null and (visitas.is_admin() or uploaded_by = auth.uid()
    or exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = blobs.sha256)));
create policy blobs_insert on visitas.blobs for insert to authenticated with check (visitas.current_profile_role() is not null and uploaded_by = auth.uid());

/* ---------- API (único esquema expuesto) ---------- */
create function visitas_api.me() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', p.user_id, 'name', p.full_name, 'role', p.role, 'environment', visitas.project_environment(),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('scope', a.scope, 'value', a.value) order by a.scope, a.value) from visitas.assignments a where a.user_id = p.user_id), '[]'::jsonb))
  from visitas.profiles p where p.user_id = auth.uid() and p.active
$$;

/* Aplica un lote de cambios. Cada cambio es independiente (subtransacción): uno rechazado no anula los demás.
   Resultados: ok (incluye reenvíos idénticos: idempotente) · conflict (otra revisión vigente; devuelve la remota)
   · forbidden (fuera de las asignaciones del usuario) · rejected (inválido, entorno distinto o sin original). */
create function visitas_api.push(p_device text, p_changes jsonb) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  c jsonb; cur visitas.records; v_store text; v_id text; v_rev integer; v_base integer; v_data jsonb; v_new integer; out jsonb := '[]'::jsonb; res jsonb;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) > 200 then raise exception 'Lote inválido' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(4210001);   -- seq en orden de confirmación
  for c in select * from jsonb_array_elements(p_changes) loop
    v_store := c ->> 'store'; v_id := c ->> 'id'; v_data := c -> 'data';
    v_rev := coalesce((c ->> 'rev')::integer, 0); v_base := (c ->> 'baseRev')::integer;
    begin
      if v_store not in ('visits', 'findings', 'followups', 'photos') or v_data is null or v_data ->> 'id' is distinct from v_id then
        res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'rejected', 'message', 'Cambio inválido');
      elsif coalesce(v_data ->> 'env', visitas.project_environment()) <> visitas.project_environment() then
        res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'rejected', 'message', 'Registro de otro entorno (' || (v_data ->> 'env') || ')');
      else
        select * into cur from visitas.records r where r.store = v_store and r.id = v_id for update;
        if not found then
          insert into visitas.records (store, id, rev, data, owner_id, environment, device_id) values (v_store, v_id, v_rev, v_data, auth.uid(), '', p_device);
          perform visitas.log('insert', v_store, v_id, v_rev, null);
          res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'ok', 'remoteRev', v_rev);
        elsif cur.rev = v_rev and cur.data = v_data then
          res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'ok', 'remoteRev', cur.rev, 'idempotent', true);
        elsif v_base is distinct from cur.rev then
          res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'conflict', 'remoteRev', cur.rev, 'remote', cur.data);
        else
          v_new := greatest(v_rev, cur.rev + 1);
          update visitas.records r set rev = v_new, data = jsonb_set(v_data, '{rev}', to_jsonb(v_new)), device_id = p_device where r.store = v_store and r.id = v_id;
          if not found then raise exception 'sin permiso' using errcode = '42501'; end if;
          perform visitas.log('update', v_store, v_id, v_new, jsonb_build_object('base', v_base));
          res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'ok', 'remoteRev', v_new);
        end if;
      end if;
    exception
      when insufficient_privilege or unique_violation then
        res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'forbidden', 'message', 'Fuera de las asignaciones de este usuario');
      when others then
        res := jsonb_build_object('store', v_store, 'id', v_id, 'status', 'rejected', 'message', sqlerrm);
    end;
    out := out || jsonb_build_array(res);
  end loop;
  return jsonb_build_object('results', out);
end $$;

/* Cambios visibles para el usuario (RLS) posteriores al cursor. */
create function visitas_api.pull(p_since bigint, p_limit integer default 200) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare lim integer := least(greatest(coalesce(p_limit, 200), 1), 500); res jsonb;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  with page as (
    select r.store, r.id, r.rev, r.data, r.seq from visitas.records r where r.seq > coalesce(p_since, 0) order by r.seq limit lim + 1
  ), shown as (select * from page order by seq limit lim)
  select jsonb_build_object(
    'changes', coalesce((select jsonb_agg(jsonb_build_object('store', store, 'id', id, 'rev', rev, 'data', data) order by seq) from shown), '[]'::jsonb),
    'cursor', coalesce((select max(seq) from shown), p_since, 0),
    'hasMore', (select count(*) from page) > (select count(*) from shown)) into res;
  return res;
end $$;

/* Registro de un original verificado por el Worker (firma HMAC sobre sha, tamaño, tipo, usuario e instante). Idempotente.
   La migración 20261208000100_visitas_cuotas.sql la reemplaza para exigir además una reserva de cuota vigente. */
create function visitas_api.register_blob(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  if visitas.valid_blob_signature(p_sha, p_size, p_type, p_issued, p_sig) is not true then raise exception 'Firma del original inválida o vencida' using errcode = '42501'; end if;
  insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, p_size, p_type, auth.uid()) on conflict (sha256) do nothing;
  perform visitas.log('blob', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'size', p_size));
  return jsonb_build_object('sha256', p_sha, 'size', p_size);
end $$;

/* ¿Puede el usuario leer el original? (lo subió, o ve un registro de foto que lo referencia, o es admin). */
create function visitas_api.can_read_blob(p_sha text) returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from visitas.blobs b where b.sha256 = p_sha)
$$;

/* ---------- Administración (solo admin; verificado en el servidor) ---------- */
create function visitas_api.admin_set_profile(p_user uuid, p_name text, p_role text, p_active boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not visitas.is_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
  if not exists (select 1 from auth.users u where u.id = p_user) then raise exception 'El usuario no existe en Auth' using errcode = '22023'; end if;
  insert into visitas.profiles (user_id, full_name, role, active) values (p_user, p_name, p_role, p_active)
    on conflict (user_id) do update set full_name = excluded.full_name, role = excluded.role, active = excluded.active;
  if not exists (select 1 from visitas.profiles where role = 'admin' and active) then
    raise exception 'Debe quedar al menos un administrador activo' using errcode = '22023';
  end if;
  perform visitas.log('profile', null, p_user::text, null, jsonb_build_object('role', p_role, 'active', p_active));
end $$;
/* Asignaciones validadas contra el catálogo del Maestro: un valor inexistente se rechaza. */
create function visitas_api.admin_set_assignments(p_user uuid, p_assignments jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare a jsonb; found_ok boolean;
begin
  if not visitas.is_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
  if not exists (select 1 from visitas.profiles where user_id = p_user) then raise exception 'El usuario no tiene perfil de Visitas' using errcode = '22023'; end if;
  if jsonb_typeof(p_assignments) <> 'array' then raise exception 'Asignaciones inválidas' using errcode = '22023'; end if;
  for a in select * from jsonb_array_elements(p_assignments) loop
    select case a ->> 'scope'
      when 'productor' then exists (select 1 from visitas.catalog_haciendas where producer_code = a ->> 'value')
      when 'finca' then exists (select 1 from visitas.catalog_haciendas where producer_code = a ->> 'value')
      when 'zona' then exists (select 1 from visitas.catalog_haciendas where zone = a ->> 'value')
      when 'suerte' then exists (select 1 from visitas.catalog_suertes where lot_key = a ->> 'value')
      else false end into found_ok;
    if not found_ok then
      raise exception 'Asignación fuera del catálogo del Maestro: % %', a ->> 'scope', a ->> 'value' using errcode = '22023';
    end if;
  end loop;
  delete from visitas.assignments where user_id = p_user;
  insert into visitas.assignments (user_id, scope, value) select p_user, a2 ->> 'scope', a2 ->> 'value' from jsonb_array_elements(p_assignments) a2;
  perform visitas.log('assignments', null, p_user::text, null, p_assignments);
end $$;

revoke all on all functions in schema visitas_api from public, anon;
grant execute on all functions in schema visitas_api to authenticated;
revoke all on all functions in schema visitas from public, anon;   -- incluye las creadas después del primer bloque de permisos
