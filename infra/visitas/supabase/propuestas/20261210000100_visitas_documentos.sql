/* PROPUESTA 1.5.2 · Soportes documentales sincronizados (aditiva y reversible). NO está en supabase/migrations:
   se aplica SOLO cuando ChatGPT Work lo decida, primero en QA, siguiendo infra/visitas/DOCUMENTOS_WORK.md.
   Reversión: 20261210000100_visitas_documentos.rollback.sql (se niega si ya hay documentos o PDF registrados).

   Revisión r2 (1.5.2), tras el preflight de Work sobre PostgreSQL 17.11:
   - FALLO A corregido: la copia ya no se verifica «solo si copySha256 trae valor». La MODALIDAD declara si la copia es
     obligatoria y el servidor lo exige (ver el contrato en infra/visitas/contracts/documentos.mjs):
       app      → copia OBLIGATORIA          carpeta → SOLO METADATOS (sin copia declarada)
       hibrido  → copia OBLIGATORIA, salvo copyException = 'pdf-grande' (PDF original > 2,5 MiB) → solo metadatos
       otra o ausente → rechazo
     Copia obligatoria: SHA-256 válido, tipo permitido, tamaño entero coherente, blob REGISTRADO con ese mismo tamaño y
     tipo, y el usuario debe POSEER el archivo (ver blob_grants). Sin blob: «Falta la copia verificada» (copia pendiente).
   - Posesión del archivo (visitas.blob_grants): conocer un SHA-256 ya no basta para asociar un archivo ajeno a un
     documento propio ni, por esa vía, para leerlo. La posesión solo la acredita la firma HMAC del Worker después de
     verificar los bytes: al registrar una carga nueva (register_blob), al reclamar un contenido que ya existía
     (claim_blob, deduplicación legítima) o en la conciliación de un administrador. Se acredita a cada autor de los blobs
     existentes.
   - Asociación: el documento debe referir un registro (visita, hallazgo o seguimiento) que exista, sea VISIBLE para el
     usuario (RLS) y sea del mismo productor.
   - Rutas: folderPath solo relativa a la carpeta elegida; nunca rutas absolutas del equipo.
   - Lectura: un blob se lee si lo referencia un documento visible (cuya copia solo pudo asociarse con posesión).
   Las funciones existentes no se reescriben a mano: se toma su definición vigente y se reemplaza un fragmento exacto,
   verificando que aparezca EXACTAMENTE una vez (pg_temp.reemplazo). */
create or replace function pg_temp.reemplazo(p_def text, p_old text, p_new text) returns text language plpgsql as $f$
declare n int := (length(p_def) - length(replace(p_def, p_old, ''))) / length(p_old);
begin
  if n <> 1 then raise exception 'Fragmento no encontrado exactamente una vez (%): %', n, left(p_old, 80); end if;
  return replace(p_def, p_old, p_new);
end $f$;

do $$
declare def text;
begin
  if exists (select 1 from visitas.settings where key = 'proposal_documents') or to_regclass('visitas.blob_grants') is not null then
    raise exception 'La propuesta ya está aplicada';
  end if;

  -- 1) Almacén sincronizado «documents».
  alter table visitas.records drop constraint records_store_check;
  alter table visitas.records add constraint records_store_check check (store in ('visits', 'findings', 'followups', 'photos', 'documents'));
  def := pg_get_functiondef('visitas_api.push(text, jsonb)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$v_store not in ('visits', 'findings', 'followups', 'photos')$q$, $q$v_store not in ('visits', 'findings', 'followups', 'photos', 'documents')$q$);

  -- 2) Tipos de blob: PDF además de imágenes (el Worker valida la estructura del PDF antes de reservar o escribir).
  alter table visitas.blobs drop constraint blobs_content_type_check;
  alter table visitas.blobs add constraint blobs_content_type_check check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'application/pdf'));
  alter table visitas.quota_reservations drop constraint quota_reservations_content_type_check;
  alter table visitas.quota_reservations add constraint quota_reservations_content_type_check check (content_type is null or content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'application/pdf'));
  def := pg_get_functiondef('visitas_api.reserve_upload(text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$p_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif')$q$, $q$p_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'application/pdf')$q$);

  -- 3) Posesión de archivos. Sin privilegios ni políticas: solo la escriben y leen funciones SECURITY DEFINER.
  create table visitas.blob_grants (
    sha256 text not null references visitas.blobs(sha256),
    user_id uuid not null references visitas.profiles(user_id),
    source text not null check (source in ('existente', 'carga', 'duplicado', 'conciliacion')),
    granted_at timestamptz not null default now(),
    primary key (sha256, user_id)
  );
  alter table visitas.blob_grants enable row level security;
  revoke all on visitas.blob_grants from public, anon, authenticated;
  insert into visitas.blob_grants (sha256, user_id, source) select b.sha256, b.uploaded_by, 'existente' from visitas.blobs b on conflict do nothing;

  /* Acredita la posesión con la firma del Worker (sha:tamaño:tipo:usuario:instante, < 10 min) sobre un blob ya registrado
     con ese mismo tamaño y tipo. La firma solo se emite después de verificar tipo, estructura y SHA-256 de los bytes. */
  create function visitas.grant_blob(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text, p_source text) returns boolean language plpgsql security definer set search_path = '' as $f$
  begin
    if visitas.current_profile_role() is null then raise exception 'Usuario sin perfil activo' using errcode = '42501'; end if;
    if p_source not in ('carga', 'duplicado') then raise exception 'Origen de posesión inválido' using errcode = '22023'; end if;
    if visitas.valid_blob_signature(p_sha, p_size, p_type, p_issued, p_sig) is not true then raise exception 'Firma del original inválida o vencida' using errcode = '42501'; end if;
    if not exists (select 1 from visitas.blobs b where b.sha256 = p_sha and b.size = p_size and b.content_type = p_type) then
      raise exception 'El archivo no está registrado con ese tamaño y tipo' using errcode = 'P0002';
    end if;
    insert into visitas.blob_grants (sha256, user_id, source) values (p_sha, auth.uid(), p_source) on conflict (sha256, user_id) do nothing;
    return true;
  end $f$;

  def := pg_get_functiondef('visitas_api.register_blob(text, bigint, text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$  insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, p_size, p_type, auth.uid()) on conflict (sha256) do nothing;
$q$, $q$  insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, p_size, p_type, auth.uid()) on conflict (sha256) do nothing;
  perform visitas.grant_blob(p_sha, p_size, p_type, p_issued, p_sig, 'carga');   -- propuesta documental: posesión del archivo
$q$);
  def := pg_get_functiondef('visitas_api.admin_resolve_upload(text, boolean, bigint, text, bigint, text)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$    insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, r.size, p_type, r.user_id) on conflict (sha256) do nothing;
$q$, $q$    insert into visitas.blobs (sha256, size, content_type, uploaded_by) values (p_sha, r.size, p_type, r.user_id) on conflict (sha256) do nothing;
    insert into visitas.blob_grants (sha256, user_id, source) values (p_sha, r.user_id, 'conciliacion') on conflict (sha256, user_id) do nothing;   -- propuesta documental
$q$);

  /* Deduplicación legítima: el contenido ya existía (reserve_upload → «exists») y el Worker acaba de verificar los bytes
     de ESTE usuario. Sin esa firma no hay posesión. No suma bytes ni escribe en R2. */
  create function visitas_api.claim_blob(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text) returns jsonb language plpgsql security invoker set search_path = '' as $f$
  begin
    if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
    perform visitas.grant_blob(p_sha, p_size, p_type, p_issued, p_sig, 'duplicado');
    perform visitas.log('blob_claim', 'documents', null, null, jsonb_build_object('sha256', p_sha, 'size', p_size));
    return jsonb_build_object('sha256', p_sha, 'granted', true);
  end $f$;

  -- 4) Contrato de integridad del documento.
  /* Modalidad, copia, blob y posesión. SECURITY DEFINER para ver blobs y posesiones sin depender de la RLS de lectura;
     solo decide sobre auth.uid() (nunca acredita a otro usuario) y nunca modifica datos. */
  create function visitas.document_copy_check(p_data jsonb, p_old jsonb) returns void language plpgsql stable security definer set search_path = '' as $f$
  declare v_mode text := p_data ->> 'mode'; v_exc text := p_data ->> 'copyException'; v_sha text := p_data ->> 'copySha256';
    v_type text := p_data ->> 'copyType'; v_size jsonb := p_data -> 'copySize'; v_n numeric; b visitas.blobs;
  begin
    if v_mode is null or v_mode not in ('app', 'carpeta', 'hibrido') then
      raise exception 'Modalidad documental desconocida: %', coalesce(nullif(v_mode, ''), '(sin modalidad)') using errcode = '22023';
    end if;
    if p_data ? 'folderPath' and jsonb_typeof(p_data -> 'folderPath') <> 'null' then
      if jsonb_typeof(p_data -> 'folderPath') <> 'string' or length(p_data ->> 'folderPath') not between 1 and 200
         or (p_data ->> 'folderPath') ~ '^(/|\\|~)|^[A-Za-z]:|(^|[/\\])\.\.([/\\]|$)' then
        raise exception 'Ruta de carpeta no permitida: solo rutas relativas a la carpeta elegida' using errcode = '22023';
      end if;
    end if;
    if p_data ? 'originalSha256' and jsonb_typeof(p_data -> 'originalSha256') <> 'null' and coalesce(p_data ->> 'originalSha256', '') !~ '^[0-9a-f]{64}$' then
      raise exception 'SHA-256 del original inválido' using errcode = '22023';
    end if;
    if v_exc is not null then
      if v_exc <> 'pdf-grande' or v_mode <> 'hibrido' or (p_data ->> 'originalType') is distinct from 'application/pdf'
         or jsonb_typeof(p_data -> 'originalSize') is distinct from 'number' then
        raise exception 'Excepción de copia no válida (solo «pdf-grande»: PDF híbrido mayor que 2,5 MiB)' using errcode = '22023';
      end if;
      if (p_data ->> 'originalSize')::numeric <= 2621440 then
        raise exception 'Excepción de copia no válida (solo «pdf-grande»: PDF híbrido mayor que 2,5 MiB)' using errcode = '22023';
      end if;
    end if;
    if v_mode = 'carpeta' or v_exc is not null then                                            -- SOLO METADATOS
      if v_sha is not null or v_type is not null or coalesce(v_size, 'null'::jsonb) not in ('null'::jsonb, '0'::jsonb) then
        raise exception 'Un documento sin copia sincronizable no puede declarar copia' using errcode = '22023';
      end if;
      return;
    end if;
    -- COPIA OBLIGATORIA (app, o híbrido sin excepción).
    if coalesce(v_sha, '') !~ '^[0-9a-f]{64}$' then raise exception 'Copia obligatoria sin SHA-256 válido' using errcode = '22023'; end if;
    if v_type is null or v_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf') then raise exception 'Tipo de copia no permitido' using errcode = '22023'; end if;
    if jsonb_typeof(v_size) is distinct from 'number' then raise exception 'Tamaño de copia inválido' using errcode = '22023'; end if;
    v_n := (v_size #>> '{}')::numeric;
    if v_n <> trunc(v_n) or v_n < 1 or v_n > 26214400 then raise exception 'Tamaño de copia inválido' using errcode = '22023'; end if;
    select * into b from visitas.blobs x where x.sha256 = v_sha;
    if not found then raise exception 'Falta la copia verificada del documento' using errcode = 'P0002'; end if;
    if b.size <> v_n::bigint or b.content_type <> v_type then raise exception 'La copia registrada no coincide con el documento (tamaño o tipo)' using errcode = '22023'; end if;
    -- Posesión: al crear el documento o al cambiar su copia. Una edición que conserva la copia ya autorizada no la exige.
    if p_old is not null and (p_old ->> 'copySha256') is not distinct from v_sha then return; end if;
    if visitas.is_admin() or exists (select 1 from visitas.blob_grants g where g.sha256 = v_sha and g.user_id = auth.uid()) then return; end if;
    raise exception 'La copia no pertenece a este usuario: subí el archivo desde este equipo' using errcode = '42501';
  end $f$;

  /* Registro asociado: SECURITY INVOKER, la RLS decide si el usuario lo ve. */
  create function visitas.document_parent_check(p_data jsonb) returns void language plpgsql stable security invoker set search_path = '' as $f$
  declare v_store text := p_data ->> 'recordStore'; v_id text := p_data ->> 'recordId'; v_parent text;
  begin
    if v_store is null or v_store not in ('visits', 'findings', 'followups') or coalesce(v_id, '') !~ '^[a-z]+-[A-Za-z0-9-]{1,80}$' then
      raise exception 'Documento sin registro asociado válido' using errcode = '22023';
    end if;
    select r.producer_code into v_parent from visitas.records r where r.store = v_store and r.id = v_id;
    if not found then raise exception 'El registro asociado no existe o no es visible para este usuario' using errcode = 'P0002'; end if;
    if v_parent is distinct from nullif(p_data -> 'producer' ->> 'code', '') then
      raise exception 'El documento y su registro asociado son de productores distintos' using errcode = '22023';
    end if;
  end $f$;

  create function visitas.document_guard(p_data jsonb, p_old jsonb) returns void language plpgsql stable security invoker set search_path = '' as $f$
  begin
    perform visitas.document_parent_check(p_data);
    perform visitas.document_copy_check(p_data, p_old);
  end $f$;

  def := pg_get_functiondef('visitas.records_guard()'::regprocedure);
  execute pg_temp.reemplazo(def, $q$  if new.store = 'photos' then
$q$, $q$  if new.store = 'documents' then perform visitas.document_guard(new.data, case when tg_op = 'UPDATE' then old.data end); end if;   -- propuesta documental
  if new.store = 'photos' then
$q$);

  -- 5) Lectura de blobs referidos por documentos visibles.
  drop policy blobs_read on visitas.blobs;
  create policy blobs_read on visitas.blobs for select to authenticated using (
    visitas.current_profile_role() is not null and (visitas.is_admin() or uploaded_by = auth.uid()
      or exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = blobs.sha256)
      or exists (select 1 from visitas.records r where r.store = 'documents' and r.data ->> 'copySha256' = blobs.sha256)));
  create index records_document_sha_idx on visitas.records ((data ->> 'copySha256')) where store = 'documents';

  revoke all on function visitas.grant_blob(text, bigint, text, bigint, text, text), visitas.document_copy_check(jsonb, jsonb),
    visitas.document_parent_check(jsonb), visitas.document_guard(jsonb, jsonb), visitas_api.claim_blob(text, bigint, text, bigint, text) from public, anon;
  grant execute on function visitas.grant_blob(text, bigint, text, bigint, text, text), visitas.document_copy_check(jsonb, jsonb),
    visitas.document_parent_check(jsonb), visitas.document_guard(jsonb, jsonb), visitas_api.claim_blob(text, bigint, text, bigint, text) to authenticated;
  insert into visitas.settings (key, value) values ('proposal_documents', '20261210000100-r2') on conflict (key) do update set value = excluded.value;
end $$;
drop function pg_temp.reemplazo(text, text, text);
