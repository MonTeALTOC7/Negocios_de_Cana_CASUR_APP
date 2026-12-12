-- Visitas de Campo CASUR · cuota de originales en R2 y topes mensuales de operaciones (clase A y B).
-- Migración ADITIVA sobre 20261202000100_visitas_schema.sql: solo crea objetos nuevos en «visitas» y «visitas_api» y
-- reemplaza visitas_api.register_blob (propia de Visitas). No toca ningún otro esquema.
-- Reversión: supabase/rollback/20261208000100_visitas_cuotas_down.sql.
--
-- Política (todo en el servidor; el Worker la consulta con el token del usuario y NO escribe en R2 si no la supera):
--   · Bytes de originales = base (inventario previo del bucket, «r2_baseline_bytes») + originales registrados + reservas vigentes.
--       ≥ 6 GB → nivel «aviso» · ≥ 7 GB → «alerta» · una carga que haría superar 8 GB se RECHAZA (bloqueo preventivo).
--       GB decimales (10^9 bytes): más conservador que el GiB frente a la cuota gratuita de R2 de 10 GB.
--   · Operaciones R2 por mes calendario UTC: clase A (escrituras) y clase B (lecturas). Cada operación se cuenta ANTES de
--     ejecutarse, de forma atómica (bloqueo de fila única), y se rechaza al llegar al tope mensual de Visitas, definido con
--     margen respecto de la cuota gratuita de la cuenta (1 000 000 A · 10 000 000 B), que comparten otros servicios.
--   · La reserva de bytes y el cargo de la operación se hacen antes de escribir; las reservas vencen a los 15 minutos.
--   · Si la configuración falta o la verificación falla, no hay escritura: las funciones lanzan error y el Worker responde 503.
-- Valores configurables (visitas.settings; solo administradores vía visitas_api.admin_set_quota):
--   r2_baseline_bytes (0) · quota_warn_bytes (6e9) · quota_alert_bytes (7e9) · quota_block_bytes (8e9)
--   ops_a_monthly_cap (300000) · ops_b_monthly_cap (3000000)

create table visitas.quota_lock (id smallint primary key check (id = 1));
insert into visitas.quota_lock values (1);
create table visitas.quota_reservations (
  sha256 text primary key check (sha256 ~ '^[0-9a-f]{64}$'),
  size bigint not null check (size > 0 and size <= 26214400),
  user_id uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table visitas.ops_usage (
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  op_class text not null check (op_class in ('A', 'B')),
  used bigint not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (period, op_class)
);
alter table visitas.quota_lock enable row level security;
alter table visitas.quota_reservations enable row level security;
alter table visitas.ops_usage enable row level security;
revoke all on visitas.quota_lock, visitas.quota_reservations, visitas.ops_usage from public, anon, authenticated;

/* ---------- Configuración con valores por defecto seguros ---------- */
create function visitas.setting_bigint(p_key text, p_default bigint) returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value::bigint from visitas.settings s where s.key = p_key and s.value ~ '^[0-9]{1,18}$'), p_default)
$$;
create function visitas.quota_limits() returns table (warn bigint, alert bigint, block bigint) language sql stable security definer set search_path = '' as $$
  with v as (select visitas.setting_bigint('quota_warn_bytes', 6000000000) w, visitas.setting_bigint('quota_alert_bytes', 7000000000) a, visitas.setting_bigint('quota_block_bytes', 8000000000) b)
  select case when w <= a and a <= b then w else 6000000000 end, case when w <= a and a <= b then a else 7000000000 end, case when w <= a and a <= b then b else 8000000000 end from v
$$;
create function visitas.period_now() returns text language sql stable set search_path = '' as $$
  select to_char(now() at time zone 'utc', 'YYYY-MM')
$$;

/* ---------- Bytes ---------- */
create function visitas.bytes_state() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'baseline', visitas.setting_bigint('r2_baseline_bytes', 0),
    'stored', coalesce((select sum(size) from visitas.blobs), 0),
    'reserved', coalesce((select sum(r.size) from visitas.quota_reservations r where r.expires_at > now() and not exists (select 1 from visitas.blobs b where b.sha256 = r.sha256)), 0))
$$;
create function visitas.bytes_level(p_used bigint) returns text language sql stable security definer set search_path = '' as $$
  select case when p_used >= l.block then 'bloqueo' when p_used >= l.alert then 'alerta' when p_used >= l.warn then 'aviso' else 'ok' end from visitas.quota_limits() l
$$;
create function visitas.quota_snapshot() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b jsonb := visitas.bytes_state(); v_used bigint := (b ->> 'baseline')::bigint + (b ->> 'stored')::bigint + (b ->> 'reserved')::bigint;
  l record; per text := visitas.period_now(); ca bigint; cb bigint; ua bigint; ub bigint;
begin
  select * into l from visitas.quota_limits();
  ca := visitas.setting_bigint('ops_a_monthly_cap', 300000); cb := visitas.setting_bigint('ops_b_monthly_cap', 3000000);
  ua := coalesce((select used from visitas.ops_usage where period = per and op_class = 'A'), 0);
  ub := coalesce((select used from visitas.ops_usage where period = per and op_class = 'B'), 0);
  return jsonb_build_object('environment', visitas.project_environment(),
    'bytes', jsonb_build_object('used', v_used, 'baseline', (b ->> 'baseline')::bigint, 'stored', (b ->> 'stored')::bigint, 'reserved', (b ->> 'reserved')::bigint,
      'warn', l.warn, 'alert', l.alert, 'block', l.block, 'level', visitas.bytes_level(v_used), 'percentOfBlock', round(100.0 * v_used / l.block, 2)),
    'ops', jsonb_build_object('period', per,
      'A', jsonb_build_object('used', ua, 'cap', ca, 'level', case when ua >= ca then 'bloqueo' when ua >= ca * 0.8 then 'aviso' else 'ok' end),
      'B', jsonb_build_object('used', ub, 'cap', cb, 'level', case when ub >= cb then 'bloqueo' when ub >= cb * 0.8 then 'aviso' else 'ok' end)));
end $$;

/* ---------- Operaciones (cargo atómico previo a cada operación R2) ---------- */
create function visitas.charge_ops(p_class text, p_n integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare per text := visitas.period_now(); cap bigint; cur bigint;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if p_class not in ('A', 'B') or p_n is null or p_n < 1 or p_n > 100 then raise exception 'Cargo inválido' using errcode = '22023'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;                  -- serializa cuota y cargos
  cap := visitas.setting_bigint(case p_class when 'A' then 'ops_a_monthly_cap' else 'ops_b_monthly_cap' end, case p_class when 'A' then 300000 else 3000000 end);
  insert into visitas.ops_usage (period, op_class) values (per, p_class) on conflict do nothing;
  select used into cur from visitas.ops_usage where period = per and op_class = p_class for update;
  if cur + p_n > cap then
    perform visitas.log('quota_ops_block', null, null, null, jsonb_build_object('class', p_class, 'used', cur, 'cap', cap));
    return jsonb_build_object('ok', false, 'class', p_class, 'used', cur, 'cap', cap);
  end if;
  update visitas.ops_usage set used = used + p_n, updated_at = now() where period = per and op_class = p_class;
  return jsonb_build_object('ok', true, 'class', p_class, 'used', cur + p_n, 'cap', cap);
end $$;

/* ---------- Reserva de originales ---------- */
create function visitas.reserve_original(p_sha text, p_size bigint, p_type text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb; v_used bigint; l record; mine bigint; ch jsonb;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;                  -- reservas concurrentes: una por vez
  delete from visitas.quota_reservations where expires_at <= now();
  if exists (select 1 from visitas.blobs where sha256 = p_sha) then
    return jsonb_build_object('status', 'exists', 'quota', visitas.quota_snapshot());
  end if;
  b := visitas.bytes_state(); select * into l from visitas.quota_limits();
  v_used := (b ->> 'baseline')::bigint + (b ->> 'stored')::bigint + (b ->> 'reserved')::bigint;
  mine := case when exists (select 1 from visitas.quota_reservations where sha256 = p_sha) then 0 else p_size end;   -- misma foto ya reservada: no se cuenta dos veces
  if v_used + mine > l.block then
    perform visitas.log('quota_bytes_block', 'photos', null, null, jsonb_build_object('used', v_used, 'size', p_size, 'block', l.block));
    return jsonb_build_object('status', 'blocked', 'reason', 'bytes', 'quota', visitas.quota_snapshot());
  end if;
  ch := visitas.charge_ops('A', 1);                                           -- la escritura en R2 es una operación de clase A
  if not (ch ->> 'ok')::boolean then return jsonb_build_object('status', 'blocked', 'reason', 'ops_a', 'quota', visitas.quota_snapshot()); end if;
  insert into visitas.quota_reservations (sha256, size, user_id, expires_at) values (p_sha, p_size, auth.uid(), now() + interval '15 minutes')
    on conflict (sha256) do update set expires_at = greatest(visitas.quota_reservations.expires_at, excluded.expires_at);
  return jsonb_build_object('status', 'reserved', 'quota', visitas.quota_snapshot());
end $$;
create function visitas.consume_reservation(p_sha text, p_size bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;
  if not exists (select 1 from visitas.quota_reservations where sha256 = p_sha and size = p_size and expires_at > now()) then
    raise exception 'Sin reserva de cuota vigente para este original' using errcode = '55000';
  end if;
  delete from visitas.quota_reservations where sha256 = p_sha;
end $$;

/* ---------- API ---------- */
create function visitas_api.reserve_upload(p_sha text, p_size bigint, p_type text) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  if p_sha is null or p_sha !~ '^[0-9a-f]{64}$' or p_size is null or p_size < 1 or p_size > 26214400
     or p_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif') then
    raise exception 'Original inválido' using errcode = '22023';
  end if;
  return visitas.reserve_original(p_sha, p_size, p_type);
end $$;
create function visitas.release_reservation(p_sha text) returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;
  delete from visitas.quota_reservations where sha256 = p_sha and user_id = auth.uid();
  get diagnostics n = row_count; return n > 0;
end $$;
create function visitas_api.release_upload(p_sha text) returns boolean language sql security invoker set search_path = '' as $$
  select visitas.release_reservation(p_sha)
$$;

/* Lectura de un original: perfil activo, permiso por RLS (blobs) y, si se pide, cargo de una operación de clase B. */
create function visitas_api.authorize_read(p_sha text, p_charge boolean default true) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare b visitas.blobs; ch jsonb;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  select * into b from visitas.blobs x where x.sha256 = p_sha;                -- la RLS decide si el usuario lo ve
  if not found then return jsonb_build_object('allowed', false, 'reason', 'notfound'); end if;
  if coalesce(p_charge, true) then
    ch := visitas.charge_ops('B', 1);
    if not (ch ->> 'ok')::boolean then return jsonb_build_object('allowed', false, 'reason', 'ops_b', 'quota', visitas.quota_snapshot()); end if;
  end if;
  return jsonb_build_object('allowed', true, 'size', b.size, 'type', b.content_type);
end $$;

create function visitas_api.quota_status() returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  return visitas.quota_snapshot();
end $$;

/* Registro del original: ahora también consume la reserva de cuota (reemplaza la versión de la migración base). */
create or replace function visitas_api.register_blob(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  if visitas.valid_blob_signature(p_sha, p_size, p_type, p_issued, p_sig) is not true then raise exception 'Firma del original inválida o vencida' using errcode = '42501'; end if;
  perform visitas.consume_reservation(p_sha, p_size);
  insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, p_size, p_type, auth.uid()) on conflict (sha256) do nothing;
  perform visitas.log('blob', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'size', p_size));
  return jsonb_build_object('sha256', p_sha, 'size', p_size, 'quota', visitas.quota_snapshot());
end $$;

/* Administración de la cuota (solo admin; con registro de auditoría). */
create function visitas_api.admin_set_quota(p_key text, p_value bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not visitas.is_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
  if p_key not in ('r2_baseline_bytes', 'quota_warn_bytes', 'quota_alert_bytes', 'quota_block_bytes', 'ops_a_monthly_cap', 'ops_b_monthly_cap') then
    raise exception 'Parámetro de cuota desconocido' using errcode = '22023';
  end if;
  if p_value is null or p_value < 0 then raise exception 'Valor inválido' using errcode = '22023'; end if;
  insert into visitas.settings (key, value) values (p_key, p_value::text) on conflict (key) do update set value = excluded.value;
  perform visitas.log('quota_setting', null, p_key, null, jsonb_build_object('value', p_value));
  return visitas.quota_snapshot();
end $$;

revoke all on all functions in schema visitas from public, anon;
revoke all on all functions in schema visitas_api from public, anon;
grant execute on function visitas.quota_snapshot(), visitas.charge_ops(text, integer), visitas.reserve_original(text, bigint, text),
  visitas.consume_reservation(text, bigint), visitas.release_reservation(text) to authenticated;
grant execute on all functions in schema visitas_api to authenticated;
