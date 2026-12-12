/* Reversión de la propuesta r3 (1.5.3: documentos + seguridad de archivos). No borra registros, blobs ni objetos de R2.
   ADVERTENCIA: revertir REABRE la vulnerabilidad preexistente de fotos (conocer un SHA permite asociar y leer un original
   ajeno). Es el último recurso; antes, quitar ACCEPT_DOCUMENTS del Worker suele bastar.
   Se NIEGA (sin tocar nada) si existe algo que la reversión no puede conservar:
   - documentos sincronizados o blobs PDF;
   - posesiones que NO se reconstruyen desde blobs.uploaded_by: deduplicaciones («duplicado») y confirmaciones manuales
     de la administración («revision»). Su evidencia también queda en visitas.audit (blob_claim, file_confirm).
   Retira exactamente lo que agregó la propuesta y restituye las definiciones anteriores:
   - quita los fragmentos insertados en records_guard (2), register_blob, admin_resolve_upload y authorize_read;
   - elimina las funciones nuevas y la tabla blob_grants;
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
  if exists (select 1 from visitas.blob_grants where source in ('duplicado', 'revision')) then
    raise exception 'Hay posesiones por deduplicación o confirmación manual que no se reconstruyen: la reversión no borra datos';
  end if;

  drop index if exists visitas.records_document_sha_idx;
  drop policy blobs_read on visitas.blobs;
  create policy blobs_read on visitas.blobs for select to authenticated using (
    visitas.current_profile_role() is not null and (visitas.is_admin() or uploaded_by = auth.uid()
      or exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = blobs.sha256)));

  def := pg_get_functiondef('visitas.records_guard()'::regprocedure);
  def := pg_temp.reemplazo(def, $q$  if new.store = 'documents' then perform visitas.document_guard(new.data, case when tg_op = 'UPDATE' then old.data end, new.owner_id); end if;   -- propuesta documental
$q$, '');
  execute pg_temp.reemplazo(def, $q$    perform visitas.file_link_check(new.data ->> 'sha256', case when tg_op = 'UPDATE' then old.data ->> 'sha256' end, new.owner_id, 'photo');   -- propuesta r3: posesión
$q$, '');
  def := pg_get_functiondef('visitas_api.authorize_read(text, boolean)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$, 'held', visitas.holds_blob(p_sha, auth.uid()));   -- propuesta r3$q$, ');');
  def := pg_get_functiondef('visitas_api.register_blob(text, bigint, text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$  perform visitas.grant_blob(p_sha, p_size, p_type, p_issued, p_sig, 'carga');   -- propuesta documental: posesión del archivo
$q$, '');
  def := pg_get_functiondef('visitas_api.admin_resolve_upload(text, boolean, bigint, text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$    insert into visitas.blob_grants (sha256, user_id, source) values (p_sha, r.user_id, 'conciliacion') on conflict (sha256, user_id) do nothing;   -- propuesta documental
$q$, '');

  drop function visitas_api.admin_confirm_file(text, text, text);
  drop function visitas_api.admin_unverified_files(integer);
  drop function visitas.operator_or_admin();
  drop function visitas.document_guard(jsonb, jsonb, uuid);
  drop function visitas.document_parent_check(jsonb);
  drop function visitas.document_copy_check(jsonb, jsonb, uuid);
  drop function visitas.file_link_check(text, text, uuid, text);
  drop function visitas.file_ref_visible(text);
  drop function visitas.holds_blob(text, uuid);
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
