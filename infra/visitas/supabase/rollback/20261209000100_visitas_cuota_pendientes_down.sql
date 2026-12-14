-- Reversión de 20261209000100_visitas_cuota_pendientes.sql. Aplicarla ANTES que 20261208000100_visitas_cuotas_down.sql.
-- Restaura, idénticas, las funciones de 20261208000100_visitas_cuotas.sql y quita la conciliación y las columnas agregadas.
-- No toca originales registrados, registros ni objetos de R2. Las reservas pendientes se conservan como filas, pero con las
-- funciones anteriores las vencidas vuelven a dejar de contar y se borran en la próxima reserva: conciliar ANTES de revertir
-- (POST /v1/admin/reconcile hasta que «pending.count» sea 0) o sumar sus bytes a r2_baseline_bytes.
drop function if exists visitas_api.admin_resolve_upload(text, boolean, bigint, text, bigint, text);
drop function if exists visitas_api.admin_pending_uploads(integer, boolean);
create or replace function visitas.bytes_state() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'baseline', visitas.setting_bigint('r2_baseline_bytes', 0),
    'stored', coalesce((select sum(size) from visitas.blobs), 0),
    'reserved', coalesce((select sum(r.size) from visitas.quota_reservations r where r.expires_at > now() and not exists (select 1 from visitas.blobs b where b.sha256 = r.sha256)), 0))
$$;
create or replace function visitas.quota_snapshot() returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
create or replace function visitas.reserve_original(p_sha text, p_size bigint, p_type text) returns jsonb language plpgsql security definer set search_path = '' as $$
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
create or replace function visitas.consume_reservation(p_sha text, p_size bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;
  if not exists (select 1 from visitas.quota_reservations where sha256 = p_sha and size = p_size and expires_at > now()) then
    raise exception 'Sin reserva de cuota vigente para este original' using errcode = '55000';
  end if;
  delete from visitas.quota_reservations where sha256 = p_sha;
end $$;
create or replace function visitas.release_reservation(p_sha text) returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;
  delete from visitas.quota_reservations where sha256 = p_sha and user_id = auth.uid();
  get diagnostics n = row_count; return n > 0;
end $$;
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
create or replace function visitas_api.admin_set_quota(p_key text, p_value bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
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
delete from visitas.settings where key = 'pending_max_per_user';
alter table visitas.quota_reservations drop column if exists last_attempt_at, drop column if exists attempts, drop column if exists content_type;
revoke all on all functions in schema visitas from public, anon;
revoke all on all functions in schema visitas_api from public, anon;
