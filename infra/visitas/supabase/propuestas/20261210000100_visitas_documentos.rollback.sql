/* Reversión de la propuesta de documentos (r2, 1.5.2). Se NIEGA si ya existen documentos sincronizados o blobs PDF: en
   ese caso no se borra nada (decisión de la administración). No borra registros, blobs ni objetos de R2.
   Retira exactamente lo que agregó la propuesta y restituye las definiciones anteriores:
   - quita los fragmentos insertados en records_guard, register_blob y admin_resolve_upload (cada uno exactamente una vez);
   - elimina claim_blob, grant_blob, document_guard, document_parent_check, document_copy_check y la tabla blob_grants
     (posesiones derivadas de los blobs; sin documentos no se usan, y las fotos nunca dependieron de ellas);
   - restituye la política de lectura de blobs, los tipos admitidos, la lista de almacenes de push y el marcador. */
create or replace function pg_temp.reemplazo(p_def text, p_old text, p_new text) returns text language plpgsql as $f$
declare n int := (length(p_def) - length(replace(p_def, p_old, ''))) / length(p_old);
begin
  if n <> 1 then raise exception 'Fragmento no encontrado exactamente una vez (%): %', n, left(p_old, 80); end if;
  return replace(p_def, p_old, p_new);
end $f$;

do $$
declare def text;
begin
  if not exists (select 1 from visitas.settings where key = 'proposal_documents') then raise exception 'La propuesta no está aplicada'; end if;
  if exists (select 1 from visitas.records where store = 'documents') then raise exception 'Hay documentos sincronizados: la reversión no borra datos'; end if;
  if exists (select 1 from visitas.blobs where content_type = 'application/pdf') then raise exception 'Hay PDF registrados: la reversión no borra datos'; end if;

  drop index if exists visitas.records_document_sha_idx;
  drop policy blobs_read on visitas.blobs;
  create policy blobs_read on visitas.blobs for select to authenticated using (
    visitas.current_profile_role() is not null and (visitas.is_admin() or uploaded_by = auth.uid()
      or exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = blobs.sha256)));

  def := pg_get_functiondef('visitas.records_guard()'::regprocedure);
  execute pg_temp.reemplazo(def, $q$  if new.store = 'documents' then perform visitas.document_guard(new.data, case when tg_op = 'UPDATE' then old.data end); end if;   -- propuesta documental
$q$, '');
  def := pg_get_functiondef('visitas_api.register_blob(text, bigint, text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$  perform visitas.grant_blob(p_sha, p_size, p_type, p_issued, p_sig, 'carga');   -- propuesta documental: posesión del archivo
$q$, '');
  def := pg_get_functiondef('visitas_api.admin_resolve_upload(text, boolean, bigint, text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$    insert into visitas.blob_grants (sha256, user_id, source) values (p_sha, r.user_id, 'conciliacion') on conflict (sha256, user_id) do nothing;   -- propuesta documental
$q$, '');

  drop function visitas.document_guard(jsonb, jsonb);
  drop function visitas.document_parent_check(jsonb);
  drop function visitas.document_copy_check(jsonb, jsonb);
  drop function visitas_api.claim_blob(text, bigint, text, bigint, text);
  drop function visitas.grant_blob(text, bigint, text, bigint, text, text);
  drop table visitas.blob_grants;

  def := pg_get_functiondef('visitas_api.reserve_upload(text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$'image/gif', 'application/pdf')$q$, $q$'image/gif')$q$);
  alter table visitas.quota_reservations drop constraint quota_reservations_content_type_check;
  alter table visitas.quota_reservations add constraint quota_reservations_content_type_check check (content_type is null or content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'));
  alter table visitas.blobs drop constraint blobs_content_type_check;
  alter table visitas.blobs add constraint blobs_content_type_check check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'));

  def := pg_get_functiondef('visitas_api.push(text, jsonb)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$'photos', 'documents')$q$, $q$'photos')$q$);
  alter table visitas.records drop constraint records_store_check;
  alter table visitas.records add constraint records_store_check check (store in ('visits', 'findings', 'followups', 'photos'));
  delete from visitas.settings where key = 'proposal_documents';
end $$;
drop function pg_temp.reemplazo(text, text, text);
