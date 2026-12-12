-- Reversión de 20261208000100_visitas_cuotas.sql. Solo elimina objetos creados por esa migración dentro de «visitas» y
-- «visitas_api». Los originales ya registrados (visitas.blobs) y los registros no se tocan. Se pierden los contadores
-- mensuales de operaciones y las reservas vigentes (no hay datos de usuario en ellos).
-- Deja visitas_api.register_blob en la versión de la migración base (sin reserva de cuota).
drop function if exists visitas_api.admin_set_quota(text, bigint);
drop function if exists visitas_api.quota_status();
drop function if exists visitas_api.authorize_read(text, boolean);
drop function if exists visitas_api.release_upload(text);
drop function if exists visitas_api.reserve_upload(text, bigint, text);
create or replace function visitas_api.register_blob(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
  if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
  if visitas.valid_blob_signature(p_sha, p_size, p_type, p_issued, p_sig) is not true then raise exception 'Firma del original inválida o vencida' using errcode = '42501'; end if;
  insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, p_size, p_type, auth.uid()) on conflict (sha256) do nothing;
  perform visitas.log('blob', 'photos', null, null, jsonb_build_object('sha256', p_sha, 'size', p_size));
  return jsonb_build_object('sha256', p_sha, 'size', p_size);
end $$;
drop function if exists visitas.release_reservation(text);
drop function if exists visitas.consume_reservation(text, bigint);
drop function if exists visitas.reserve_original(text, bigint, text);
drop function if exists visitas.charge_ops(text, integer);
drop function if exists visitas.quota_snapshot();
drop function if exists visitas.bytes_level(bigint);
drop function if exists visitas.bytes_state();
drop function if exists visitas.period_now();
drop function if exists visitas.quota_limits();
drop function if exists visitas.setting_bigint(text, bigint);
drop table if exists visitas.ops_usage;
drop table if exists visitas.quota_reservations;
drop table if exists visitas.quota_lock;
