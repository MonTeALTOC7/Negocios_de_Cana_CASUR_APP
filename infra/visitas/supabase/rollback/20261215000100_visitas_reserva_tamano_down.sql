-- Reversión de 20261215000100_visitas_reserva_tamano.sql: restaura, idénticas, visitas.reserve_original y
-- visitas.consume_reservation de 20261209000100_visitas_cuota_pendientes.sql (1.4.1). No toca datos, reservas ni R2.
-- Efecto: vuelve el defecto (una reserva con tamaño distinto bloquea el reintento hasta conciliar). Las reservas que la
-- 1.6.4 agrandó siguen contando con su tamaño mayor hasta que se registren o se concilien.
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
