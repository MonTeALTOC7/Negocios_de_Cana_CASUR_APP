/* Reversión de la propuesta de documentos. Se NIEGA si ya existen documentos sincronizados o blobs PDF: en ese caso
   no se borra nada (decisión de la administración). Restituye exactamente las definiciones anteriores. */
do $$
declare def text;
begin
  if exists (select 1 from visitas.records where store = 'documents') then raise exception 'Hay documentos sincronizados: la reversión no borra datos'; end if;
  if exists (select 1 from visitas.blobs where content_type = 'application/pdf') then raise exception 'Hay PDF registrados: la reversión no borra datos'; end if;
  drop index if exists visitas.records_document_sha_idx;
  drop policy blobs_read on visitas.blobs;
  create policy blobs_read on visitas.blobs for select to authenticated using (
    visitas.current_profile_role() is not null and (visitas.is_admin() or uploaded_by = auth.uid()
      or exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = blobs.sha256)));
  def := pg_get_functiondef('visitas_api.reserve_upload(text, bigint, text)'::regprocedure);
  execute replace(def, $q$'image/gif', 'application/pdf')$q$, $q$'image/gif')$q$);
  alter table visitas.quota_reservations drop constraint quota_reservations_content_type_check;
  alter table visitas.quota_reservations add constraint quota_reservations_content_type_check check (content_type is null or content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'));
  alter table visitas.blobs drop constraint blobs_content_type_check;
  alter table visitas.blobs add constraint blobs_content_type_check check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'));
  def := pg_get_functiondef('visitas.records_guard()'::regprocedure);
  execute regexp_replace(def, E'  if new.store = ''documents''.*?Falta la copia verificada del documento[^\n]*\n  end if;\n', '', 's');
  def := pg_get_functiondef('visitas_api.push(text, jsonb)'::regprocedure);
  execute replace(def, $q$'photos', 'documents')$q$, $q$'photos')$q$);
  alter table visitas.records drop constraint records_store_check;
  alter table visitas.records add constraint records_store_check check (store in ('visits', 'findings', 'followups', 'photos'));
  delete from visitas.settings where key = 'proposal_documents';
end $$;
