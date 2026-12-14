-- Visitas de Campo CASUR · Worker 1.5.6 sin cambios · SQL 1.6.4: recuperación automática tras una carga incompleta.
-- Migración ADITIVA sobre 20261209000100_visitas_cuota_pendientes.sql: reemplaza SOLO visitas.reserve_original y
-- visitas.consume_reservation (mismas firmas, mismos permisos). No toca tablas, datos, R2 ni otras funciones.
-- Reversión: supabase/rollback/20261215000100_visitas_reserva_tamano_down.sql (restaura las definiciones de 1.4.1).
--
-- Defecto (confirmado por Work en el backend QA real, 14-dic-2026):
--   Una carga incompleta que declaró un Content-Length menor que el original reservó la cuota con ESE tamaño. R2 rechazó el
--   contenido (SHA-256 distinto: no quedó objeto), pero la reserva quedó con el tamaño equivocado. Cada reintento con el
--   original completo llegaba a reserve_original con el tamaño real y fallaba con «Tamaño distinto del reservado» (22023), que
--   el Worker informa como 503 «No se pudo verificar la cuota». El plazo vencido no cambiaba nada (la comprobación de tamaño
--   es anterior), así que la foto quedaba bloqueada hasta una conciliación administrativa.
-- Corrección:
--   · reserve_original: si ya hay una reserva del mismo SHA con OTRO tamaño, se conserva y queda con el MAYOR de los dos
--     (nunca cuenta de menos: si alguno de los dos intentos llegó a escribir en R2, sus bytes están cubiertos). Contra el
--     bloqueo de 8 GB se cuenta solo la diferencia. Se registra en la auditoría (quota_reservation_resized).
--     La integridad no depende de este tamaño: R2 verifica el SHA-256 de los bytes recibidos y rechaza cualquier contenido
--     incompleto; un mismo SHA-256 solo puede corresponder a un contenido y, por tanto, a un tamaño.
--   · consume_reservation: el registro firmado por el Worker (R2 confirmó SHA-256 y tamaño) consume la reserva aunque su
--     tamaño difiera; visitas.blobs recibe el tamaño REAL. Se registra en la auditoría (quota_reservation_size_corrected).
-- Se conservan: tope por usuario, cobro de la operación A por intento, vencimiento solo como «estancada», conciliación del
-- administrador, release_upload sin efecto, deduplicación («exists») e idempotencia del registro.

create or replace function visitas.reserve_original(p_sha text, p_size bigint, p_type text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb; v_used bigint; l record; prev visitas.quota_reservations; had boolean; ch jsonb; npend bigint; maxp bigint; extra bigint;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;                  -- reservas, registros y conciliación: una por vez
  if exists (select 1 from visitas.blobs where sha256 = p_sha) then
    delete from visitas.quota_reservations where sha256 = p_sha;               -- remanente de un registro ya confirmado (no suma: ya está en «stored»)
    return jsonb_build_object('status', 'exists', 'quota', visitas.quota_snapshot());
  end if;
  select * into prev from visitas.quota_reservations where sha256 = p_sha;
  had := prev.sha256 is not null;
  extra := case when not had then p_size else greatest(p_size - prev.size, 0) end;   -- la misma foto ya reservada: solo la diferencia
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
  if v_used + extra > l.block then
    perform visitas.log('quota_bytes_block', 'photos', null, null, jsonb_build_object('used', v_used, 'size', p_size, 'block', l.block));
    return jsonb_build_object('status', 'blocked', 'reason', 'bytes', 'quota', visitas.quota_snapshot());
  end if;
  ch := visitas.charge_ops('A', 1);                                           -- cada escritura en R2 (también la de un reintento) es clase A
  if not (ch ->> 'ok')::boolean then return jsonb_build_object('status', 'blocked', 'reason', 'ops_a', 'quota', visitas.quota_snapshot()); end if;
  if had then
    if prev.size <> p_size then
      perform visitas.log('quota_reservation_resized', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'from', prev.size, 'declared', p_size,
        'to', greatest(prev.size, p_size), 'attempts', prev.attempts + 1));
    end if;
    update visitas.quota_reservations set attempts = attempts + 1, last_attempt_at = now(), expires_at = greatest(expires_at, now() + interval '15 minutes'),
      size = greatest(size, p_size), content_type = coalesce(content_type, p_type) where sha256 = p_sha;
  else
    insert into visitas.quota_reservations (sha256, size, user_id, content_type, expires_at) values (p_sha, p_size, auth.uid(), p_type, now() + interval '15 minutes');
  end if;
  return jsonb_build_object('status', 'reserved', 'retry', had, 'quota', visitas.quota_snapshot());
end $$;

/* Registro: consume la reserva si existe, con el tamaño que R2 confirmó (firmado por el Worker). Una reserva de otro tamaño
   provenía de un intento incompleto: se consume igual y queda constancia. Sin reserva también registra. Idempotente. */
create or replace function visitas.consume_reservation(p_sha text, p_size bigint) returns void language plpgsql security definer set search_path = '' as $$
declare r visitas.quota_reservations;
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  perform 1 from visitas.quota_lock where id = 1 for update;
  select * into r from visitas.quota_reservations where sha256 = p_sha;
  if r.sha256 is not null and r.size <> p_size then
    perform visitas.log('quota_reservation_size_corrected', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'reserved', r.size, 'stored', p_size, 'attempts', r.attempts));
  end if;
  delete from visitas.quota_reservations where sha256 = p_sha;
end $$;
