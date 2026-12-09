/* PROPUESTA 1.5 · Soportes documentales sincronizados (aditiva y reversible). NO está en supabase/migrations:
   se aplica SOLO cuando ChatGPT Work lo decida, primero en QA, siguiendo infra/visitas/DOCUMENTOS_WORK.md.
   Reversión: 20261210000100_visitas_documentos.rollback.sql (se niega si ya hay documentos o PDF registrados).
   - Nuevo almacén sincronizado «documents» (metadatos del soporte; la copia optimizada es un blob como las fotos).
   - Blobs: se admite application/pdf además de las imágenes (el Worker verifica la firma %PDF- detrás de un indicador).
   - Un documento con copia exige que su copia esté registrada (como una foto exige su original).
   - Lectura de blobs: también los referidos por documentos visibles.
   Las funciones existentes no se reescriben a mano: se toma su definición vigente y se reemplaza SOLO la lista de
   almacenes o de tipos, verificando que el reemplazo ocurra exactamente una vez. */
do $$
declare def text; n int;
begin
  if exists (select 1 from visitas.records where store = 'documents') then raise exception 'La propuesta ya está aplicada'; end if;

  alter table visitas.records drop constraint records_store_check;
  alter table visitas.records add constraint records_store_check check (store in ('visits', 'findings', 'followups', 'photos', 'documents'));

  -- push: acepta el almacén nuevo.
  def := pg_get_functiondef('visitas_api.push(text, jsonb)'::regprocedure);
  n := (length(def) - length(replace(def, $q$v_store not in ('visits', 'findings', 'followups', 'photos')$q$, ''))) / length($q$v_store not in ('visits', 'findings', 'followups', 'photos')$q$);
  if n <> 1 then raise exception 'push: lista de almacenes no encontrada exactamente una vez (%).', n; end if;
  execute replace(def, $q$v_store not in ('visits', 'findings', 'followups', 'photos')$q$, $q$v_store not in ('visits', 'findings', 'followups', 'photos', 'documents')$q$);

  -- records_guard: un documento con copia exige el blob de la copia registrado.
  def := pg_get_functiondef('visitas.records_guard()'::regprocedure);
  if position($q$  if new.store = 'photos' then$q$ in def) = 0 then raise exception 'records_guard: punto de inserción no encontrado'; end if;
  execute replace(def, $q$  if new.store = 'photos' then$q$, $q$  if new.store = 'documents' and coalesce(new.data ->> 'copySha256', '') <> '' then
    if (new.data ->> 'copySha256') !~ '^[0-9a-f]{64}$' then raise exception 'Documento con SHA-256 de copia inválido' using errcode = '22023'; end if;
    if not visitas.blob_registered(new.data ->> 'copySha256') then raise exception 'Falta la copia verificada del documento' using errcode = 'P0002'; end if;
  end if;
  if new.store = 'photos' then$q$);

  -- Tipos de blob: PDF además de imágenes.
  alter table visitas.blobs drop constraint blobs_content_type_check;
  alter table visitas.blobs add constraint blobs_content_type_check check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'application/pdf'));
  alter table visitas.quota_reservations drop constraint quota_reservations_content_type_check;
  alter table visitas.quota_reservations add constraint quota_reservations_content_type_check check (content_type is null or content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'application/pdf'));
  def := pg_get_functiondef('visitas_api.reserve_upload(text, bigint, text)'::regprocedure);
  if position($q$p_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif')$q$ in def) = 0 then raise exception 'reserve_upload: lista de tipos no encontrada'; end if;
  execute replace(def, $q$p_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif')$q$, $q$p_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'application/pdf')$q$);

  -- Lectura de blobs referidos por documentos.
  drop policy blobs_read on visitas.blobs;
  create policy blobs_read on visitas.blobs for select to authenticated using (
    visitas.current_profile_role() is not null and (visitas.is_admin() or uploaded_by = auth.uid()
      or exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = blobs.sha256)
      or exists (select 1 from visitas.records r where r.store = 'documents' and r.data ->> 'copySha256' = blobs.sha256)));
  create index if not exists records_document_sha_idx on visitas.records ((data ->> 'copySha256')) where store = 'documents';
  insert into visitas.settings (key, value) values ('proposal_documents', '20261210000100') on conflict (key) do update set value = excluded.value;
end $$;
