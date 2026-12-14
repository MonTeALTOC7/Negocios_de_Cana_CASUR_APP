-- Visitas de Campo CASUR · 1.4.1 · originales pendientes de registro (corrección del defecto de cuota posterior a PHOTOS.put).
-- Migración ADITIVA sobre 20261208000100_visitas_cuotas.sql: agrega columnas a visitas.quota_reservations, reemplaza funciones
-- propias de Visitas y crea dos funciones de conciliación para administradores. No toca ningún otro esquema.
-- Reversión: supabase/rollback/20261209000100_visitas_cuota_pendientes_down.sql (aplicarla ANTES que la de cuotas).
--
-- Defecto corregido (verificación de infraestructura del 7-dic-2026):
--   Si PHOTOS.put tenía éxito y register_blob fallaba (p. ej. HTTP 503 transitorio), el Worker llamaba a release_upload: el
--   original quedaba en R2 sin registro ni reserva y sus bytes salían del total que aplica el bloqueo de 8 GB. La misma pérdida
--   ocurría sin release_upload cuando el Worker se interrumpía después del PUT (límite de CPU, corte de red): la reserva vencía a
--   los 15 minutos y reserve_original la borraba.
-- Regla nueva: una reserva concedida representa un original que PUDO quedar escrito en R2. Cuenta en el total hasta que:
--   · register_blob la convierte en original registrado (sigue contando, ahora en «stored»), o
--   · un administrador la concilia con el Worker, que verifica el objeto en R2 (HEAD): presente e íntegro → se registra;
--     ausente → se libera. Nunca se elimina un objeto de R2.
--   El vencimiento (expires_at, 15 minutos) deja de quitar bytes: ahora solo marca la reserva como «estancada», apta para
--   conciliar. Cada reintento de la misma foto renueva el plazo, de modo que la conciliación no compite con una carga en curso.
--   release_upload ya no libera nada: ni el Worker ni un usuario pueden descontar bytes de un original posiblemente escrito.
-- Límites: umbrales 6/7/8 GB y topes mensuales A/B sin cambios. Nuevo tope de reservas pendientes por usuario
-- (pending_max_per_user, 20 por defecto): impide que reservas sin carga real inflen el total sin límite.

alter table visitas.quota_reservations
  add column content_type text check (content_type is null or content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif')),
  add column attempts integer not null default 1 check (attempts >= 1),
  add column last_attempt_at timestamptz not null default now();

/* ---------- Bytes: toda reserva sin registrar cuenta, vencida o no ---------- */
create or replace function visitas.bytes_state() returns jsonb language sql stable security definer set search_path = '' as $$
  with p as (select r.size, r.expires_at from visitas.quota_reservations r where not exists (select 1 from visitas.blobs b where b.sha256 = r.sha256))
  select jsonb_build_object(
    'baseline', visitas.setting_bigint('r2_baseline_bytes', 0),
    'stored', coalesce((select sum(size) from visitas.blobs), 0),
    'reserved', coalesce((select sum(size) from p), 0),
    'pending', (select count(*) from p),
    'stale', (select count(*) from p where expires_at <= now()),
    'staleBytes', coalesce((select sum(size) from p where expires_at <= now()), 0))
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
    'pending', jsonb_build_object('count', (b ->> 'pending')::bigint, 'stale', (b ->> 'stale')::bigint, 'staleBytes', (b ->> 'staleBytes')::bigint,
      'maxPerUser', visitas.setting_bigint('pending_max_per_user', 20)),
    'ops', jsonb_build_object('period', per,
      'A', jsonb_build_object('used', ua, 'cap', ca, 'level', case when ua >= ca then 'bloqueo' when ua >= ca * 0.8 then 'aviso' else 'ok' end),
      'B', jsonb_build_object('used', ub, 'cap', cb, 'level', case when ub >= cb then 'bloqueo' when ub >= cb * 0.8 then 'aviso' else 'ok' end)));
end $$;

/* ---------- Reserva: no borra reservas vencidas; el reintento de la misma foto la reutiliza ---------- */
create or replace function visitas.reserve_original(p_sha text, p_size bigint, p_type text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb; v_used bigint; l record; prev visitas.quota_reservations; had boolean; ch jsonb; npend bigint; maxp bigint;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;                  -- reservas, registros y conciliación: una por vez
  if exists (select 1 from visitas.blobs where sha256 = p_sha) then
    delete from visitas.quota_reservations where sha256 = p_sha;               -- remanente de un registro ya confirmado (no suma: ya está en «stored»)
    return jsonb_build_object('status', 'exists', 'quota', visitas.quota_snapshot());
  end if;
  select * into prev from visitas.quota_reservations where sha256 = p_sha;
  had := prev.sha256 is not null;
  if had and prev.size <> p_size then raise exception 'Tamaño distinto del reservado para este original' using errcode = '22023'; end if;
  if not had then                                                             -- tope de reservas pendientes por usuario (solo para fotos nuevas)
    maxp := visitas.setting_bigint('pending_max_per_user', 20);
    select count(*) into npend from visitas.quota_reservations r where r.user_id = auth.uid() and not exists (select 1 from visitas.blobs x where x.sha256 = r.sha256);
    if npend >= maxp then
      perform visitas.log('quota_pending_block', 'photos', null, null, jsonb_build_object('pending', npend, 'max', maxp));
      return jsonb_build_object('status', 'blocked', 'reason', 'pending', 'quota', visitas.quota_snapshot());
    end if;
  end if;
  b := visitas.bytes_state(); select * into l from visitas.quota_limits();
  v_used := (b ->> 'baseline')::bigint + (b ->> 'stored')::bigint + (b ->> 'reserved')::bigint;
  if v_used + (case when had then 0 else p_size end) > l.block then           -- la misma foto ya reservada no se cuenta dos veces
    perform visitas.log('quota_bytes_block', 'photos', null, null, jsonb_build_object('used', v_used, 'size', p_size, 'block', l.block));
    return jsonb_build_object('status', 'blocked', 'reason', 'bytes', 'quota', visitas.quota_snapshot());
  end if;
  ch := visitas.charge_ops('A', 1);                                           -- cada escritura en R2 (también la de un reintento) es clase A
  if not (ch ->> 'ok')::boolean then return jsonb_build_object('status', 'blocked', 'reason', 'ops_a', 'quota', visitas.quota_snapshot()); end if;
  if had then
    update visitas.quota_reservations set attempts = attempts + 1, last_attempt_at = now(), expires_at = greatest(expires_at, now() + interval '15 minutes'),
      content_type = coalesce(content_type, p_type) where sha256 = p_sha;
  else
    insert into visitas.quota_reservations (sha256, size, user_id, content_type, expires_at) values (p_sha, p_size, auth.uid(), p_type, now() + interval '15 minutes');
  end if;
  return jsonb_build_object('status', 'reserved', 'retry', had, 'quota', visitas.quota_snapshot());
end $$;

/* Registro: consume la reserva si existe. Sin reserva también registra (la firma del Worker prueba que verificó y escribió el
   original): registrar solo puede hacer el total más exacto. Idempotente ante registros concurrentes de la misma foto. */
create or replace function visitas.consume_reservation(p_sha text, p_size bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;
  if exists (select 1 from visitas.quota_reservations where sha256 = p_sha and size <> p_size) then
    raise exception 'Tamaño distinto del reservado para este original' using errcode = '55000';
  end if;
  delete from visitas.quota_reservations where sha256 = p_sha;
end $$;
create or replace function visitas_api.register_blob(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare cur visitas.blobs;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  if visitas.valid_blob_signature(p_sha, p_size, p_type, p_issued, p_sig) is not true then raise exception 'Firma del original inválida o vencida' using errcode = '42501'; end if;
  perform visitas.consume_reservation(p_sha, p_size);                         -- misma transacción que el alta: o ambas o ninguna
  insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, p_size, p_type, auth.uid()) on conflict (sha256) do nothing;
  if found then perform visitas.log('blob', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'size', p_size)); end if;
  return jsonb_build_object('sha256', p_sha, 'size', p_size, 'quota', visitas.quota_snapshot());
end $$;

/* release_upload se conserva por compatibilidad (un Worker anterior la llama), pero ya no descuenta: el original pudo quedar
   escrito. Queda registrado en la auditoría. */
create or replace function visitas.release_reservation(p_sha text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform visitas.log('quota_release_ignored', 'photos', null, null, jsonb_build_object('sha256', p_sha));
  return false;
end $$;

/* ---------- Conciliación (solo administradores; la ejecuta el Worker, que verifica R2 con HEAD) ---------- */
/* Reservas estancadas (plazo vencido, sin registro). Con p_charge cobra una operación clase B por cada HEAD que hará el Worker,
   ANTES de hacerlas; si el tope B no alcanza, no devuelve nada para verificar. */
create function visitas_api.admin_pending_uploads(p_limit integer default 10, p_charge boolean default true) returns jsonb language plpgsql security definer set search_path = '' as $$
declare lim integer := least(greatest(coalesce(p_limit, 10), 1), 20); items jsonb; n integer; ch jsonb;
begin
  if not visitas.is_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('sha256', x.sha256, 'size', x.size, 'type', x.content_type, 'userId', x.user_id, 'createdAt', x.created_at,
      'expiresAt', x.expires_at, 'attempts', x.attempts) order by x.created_at), '[]'::jsonb) into items
    from (select r.* from visitas.quota_reservations r where r.expires_at <= now() and not exists (select 1 from visitas.blobs b where b.sha256 = r.sha256)
          order by r.created_at limit lim) x;
  n := jsonb_array_length(items);
  if n > 0 and coalesce(p_charge, true) then
    ch := visitas.charge_ops('B', n);
    if not (ch ->> 'ok')::boolean then return jsonb_build_object('blocked', true, 'reason', 'ops_b', 'items', '[]'::jsonb, 'quota', visitas.quota_snapshot()); end if;
  end if;
  return jsonb_build_object('blocked', false, 'items', items, 'charged', case when coalesce(p_charge, true) then n else 0 end, 'quota', visitas.quota_snapshot());
end $$;
/* Resolución de UNA reserva estancada con el resultado del HEAD en R2, firmado por el Worker (mismo secreto que el registro):
     presente → firma de «sha:tamaño:tipo:admin:instante»: se registra a nombre de quien reservó y deja de estar pendiente;
     ausente  → firma de «sha:0:absent:admin:instante»: se libera la reserva.
   Si un reintento renovó el plazo mientras tanto, no se toca («busy»). No elimina objetos de R2. */
create function visitas_api.admin_resolve_upload(p_sha text, p_found boolean, p_size bigint, p_type text, p_issued bigint, p_sig text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r visitas.quota_reservations;
begin
  if not visitas.is_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  if p_found is null then raise exception 'Resultado de verificación inválido' using errcode = '22023'; end if;
  if visitas.valid_blob_signature(p_sha, case when p_found then p_size else 0 end, case when p_found then p_type else 'absent' end, p_issued, p_sig) is not true then
    raise exception 'Firma de conciliación inválida o vencida' using errcode = '42501';
  end if;
  perform 1 from visitas.quota_lock where id = 1 for update;
  select * into r from visitas.quota_reservations where sha256 = p_sha for update;
  if r.sha256 is null then
    return jsonb_build_object('result', case when exists (select 1 from visitas.blobs where sha256 = p_sha) then 'registered' else 'none' end, 'sha256', p_sha);
  end if;
  if r.expires_at > now() then return jsonb_build_object('result', 'busy', 'sha256', p_sha); end if;
  if p_found then
    if p_size <> r.size then return jsonb_build_object('result', 'mismatch', 'sha256', p_sha); end if;
    insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, r.size, p_type, r.user_id) on conflict (sha256) do nothing;
    delete from visitas.quota_reservations where sha256 = p_sha;
    perform visitas.log('blob_reconciled', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'size', r.size, 'uploadedBy', r.user_id, 'attempts', r.attempts));
    return jsonb_build_object('result', 'registered', 'sha256', p_sha);
  end if;
  delete from visitas.quota_reservations where sha256 = p_sha;
  perform visitas.log('quota_reservation_absent', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'size', r.size, 'user', r.user_id, 'attempts', r.attempts));
  return jsonb_build_object('result', 'released', 'sha256', p_sha);
end $$;

/* Administración de la cuota: se agrega pending_max_per_user. */
create or replace function visitas_api.admin_set_quota(p_key text, p_value bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not visitas.is_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
  if p_key not in ('r2_baseline_bytes', 'quota_warn_bytes', 'quota_alert_bytes', 'quota_block_bytes', 'ops_a_monthly_cap', 'ops_b_monthly_cap', 'pending_max_per_user') then
    raise exception 'Parámetro de cuota desconocido' using errcode = '22023';
  end if;
  if p_value is null or p_value < 0 then raise exception 'Valor inválido' using errcode = '22023'; end if;
  insert into visitas.settings (key, value) values (p_key, p_value::text) on conflict (key) do update set value = excluded.value;
  perform visitas.log('quota_setting', null, p_key, null, jsonb_build_object('value', p_value));
  return visitas.quota_snapshot();
end $$;

revoke all on all functions in schema visitas from public, anon;
revoke all on all functions in schema visitas_api from public, anon;
grant execute on function visitas_api.admin_pending_uploads(integer, boolean), visitas_api.admin_resolve_upload(text, boolean, bigint, text, bigint, text) to authenticated;
