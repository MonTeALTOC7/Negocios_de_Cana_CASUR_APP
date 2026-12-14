/* PROPUESTA 1.5.5 · Confirmación de un archivo ya asociado al registro que se edita (sin volver a subir sus bytes).
   Aditiva y reversible; NO modifica la r3 (20261210000100), que debe estar aplicada antes. Reversión:
   20261211000100_visitas_confirmacion_archivo.rollback.sql. Se aplica SOLO cuando Work lo decida, primero en QA.

   Problema: desde 1.5.3, HEAD /v1/blobs/:sha responde 200 solo al POSEEDOR del archivo. Cuando un usuario que no lo
   posee (por ejemplo, un supervisor) edita el pie, las etiquetas o los vínculos de una foto ajena, la PWA recibe 404 y
   vuelve a subir el original COMPLETO, y el Worker calcula su SHA-256 (CPU proporcional al tamaño) para acreditar una
   posesión que esa edición no necesita: la r3 (visitas.file_link_check) admite sin posesión una edición que conserva
   el mismo archivo.

   Esta función le permite al Worker 1.5.5 comprobar, sin leer el cuerpo, que el registro que se está enviando YA existe,
   el usuario lo VE (RLS de records, porque es SECURITY INVOKER) y refiere ESTE mismo archivo. En ese caso el Worker
   responde 200 «registro-existente» sin acreditar posesión. No concede lectura, posesión ni escritura nuevas: solo
   informa sobre un registro que el usuario ya puede leer. Sin esta propuesta, el Worker 1.5.5 verifica los bytes como
   antes (no falla). */
do $$
begin
  if coalesce((select value from visitas.settings where key = 'proposal_documents'), '') <> '20261210000100-r3' then
    raise exception 'Requiere la propuesta r3 (20261210000100) aplicada';
  end if;
  if exists (select 1 from visitas.settings where key = 'proposal_file_confirmation') or to_regprocedure('visitas_api.record_has_file(text, text, text)') is not null then
    raise exception 'La propuesta ya está aplicada';
  end if;

  create function visitas_api.record_has_file(p_store text, p_id text, p_sha text) returns boolean language sql stable security invoker set search_path = '' as $f$
    select visitas.current_profile_role() is not null
       and p_store in ('photos', 'documents') and p_sha ~ '^[0-9a-f]{64}$'
       and exists (select 1 from visitas.records r                       -- la RLS (records_read) decide qué filas ve el usuario
                    where r.store = p_store and r.id = p_id and not r.deleted
                      and case p_store when 'photos' then r.data ->> 'sha256' else r.data ->> 'copySha256' end = p_sha)
  $f$;
  comment on function visitas_api.record_has_file(text, text, text) is
    'Visitas 1.5.5: ¿el registro (store, id), visible para el usuario, refiere este archivo? Sin efectos; no acredita posesión.';
  revoke all on function visitas_api.record_has_file(text, text, text) from public, anon;
  grant execute on function visitas_api.record_has_file(text, text, text) to authenticated;

  insert into visitas.settings (key, value) values ('proposal_file_confirmation', '20261211000100') on conflict (key) do update set value = excluded.value;
  perform visitas.log('proposal_file_confirmation', null, null, null, jsonb_build_object('version', '20261211000100'));
  raise notice 'Propuesta 20261211000100 aplicada: visitas_api.record_has_file';
end $$;
