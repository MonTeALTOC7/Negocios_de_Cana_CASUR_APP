/* PROPUESTA 1.5.3 (r3) · Soportes documentales sincronizados y SEGURIDAD DE ARCHIVOS (fotos y documentos).
   Aditiva y reversible. NO está en supabase/migrations:
   se aplica SOLO cuando ChatGPT Work lo decida, primero en QA, siguiendo infra/visitas/DOCUMENTOS_WORK.md.
   Reversión: 20261210000100_visitas_documentos.rollback.sql (se niega si ya hay documentos, PDF registrados o posesiones
   por deduplicación/confirmación manual; revertir REABRE la vulnerabilidad de fotos).

   Revisión r3 (1.5.3) — CONSOLIDADA: reemplaza a la r2, que nunca se aplicó. Work aplica SOLO esta revisión.
   Cambios respecto de la r2:
   - FOTOS: cerrada la vulnerabilidad preexistente por la que conocer el SHA-256 de una foto ajena permitía crear un
     registro «photos» propio con ese SHA y, por la política blobs_read, leer el original. Ahora asociar un archivo a un
     registro (foto o documento) exige POSEERLO (visitas.blob_grants) — el mismo mecanismo de la r2 para documentos —:
     al crear el registro o al cambiar su archivo, quien escribe debe poseerlo y el autor del registro también
     (visitas.file_link_check). Una foto solo puede referir una imagen (nunca un PDF).
   - LECTURA (blobs_read): ya no basta con que exista un registro que mencione el SHA. Se lee si: administrador; o el
     usuario POSEE el archivo (o lo cargó: uploaded_by); o el usuario VE (RLS) un registro foto/documento que lo refiere
     y cuyo AUTOR lo posee. Un registro creado bajo la vulnerabilidad anterior (autor sin posesión) no da acceso a nadie.
     La búsqueda usa los índices por SHA (visitas.file_ref_visible): la política anterior recorría todas las fotos.
   - HEAD /v1/blobs/:sha (Worker) responde 200 solo a quien POSEE el archivo: quien solo puede leerlo vuelve a subir los
     bytes y el Worker acredita la posesión (claim_blob) sin escribir en R2 ni sumar bytes. authorize_read informa «held».
   - Históricos: se acredita a cada autor verificado por el servidor (blobs.uploaded_by, registrado con firma HMAC o en
     conciliación). Las asociaciones que no pueden verificarse NO se acreditan ni se borran: se listan
     (visitas_api.admin_unverified_files) y un administrador puede confirmarlas una por una con motivo
     (visitas_api.admin_confirm_file, origen «revision», auditado).
   - claim_blob ya no depende de documentos: el Worker 1.5.3 lo usa también para fotos.

   Contenido heredado de la r2 (1.5.2), tras el preflight de Work sobre PostgreSQL 17.11:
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
declare def text; n integer;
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
    source text not null check (source in ('existente', 'carga', 'duplicado', 'conciliacion', 'revision')),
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

  /* ¿Posee p_user el archivo? (SECURITY DEFINER: blob_grants no tiene privilegios ni políticas). Solo la usan la política
     blobs_read, authorize_read y file_link_check; el esquema visitas no está expuesto por la API. */
  create function visitas.holds_blob(p_sha text, p_user uuid) returns boolean language sql stable security definer set search_path = '' as $f$
    select exists (select 1 from visitas.blob_grants g where g.sha256 = p_sha and g.user_id = p_user)
  $f$;

  /* ¿Ve el usuario actual (RLS de records: records_read) un registro foto/documento que refiere p_sha y cuyo AUTOR lo
     posee? Equivale a «exists (select … from visitas.records …)» evaluado con la RLS del usuario, pero busca primero por
     los índices records_photo_sha_idx / records_document_sha_idx y aplica después el predicado de records_read sobre las
     pocas filas encontradas. Con la subconsulta bajo RLS, PostgreSQL no puede usar el índice (->> no es «leakproof») y
     evalúa in_scope en TODAS las fotos: medido en aislamiento, ~110 ms por lectura denegada o ajena con 2 000 fotos.
     El predicado repite EXACTAMENTE la política records_read (la prueba de paridad lo vigila). */
  create function visitas.file_ref_visible(p_sha text) returns boolean language sql stable security definer set search_path = '' as $f$
    select exists (select 1 from visitas.records r where r.store = 'photos' and r.data ->> 'sha256' = p_sha
                     and visitas.holds_blob(p_sha, r.owner_id)
                     and (visitas.is_admin() or r.owner_id = auth.uid() or (r.producer_code is not null and visitas.in_scope(r.producer_code, r.lot_key))))
        or exists (select 1 from visitas.records r where r.store = 'documents' and r.data ->> 'copySha256' = p_sha
                     and visitas.holds_blob(p_sha, r.owner_id)
                     and (visitas.is_admin() or r.owner_id = auth.uid() or (r.producer_code is not null and visitas.in_scope(r.producer_code, r.lot_key))))
  $f$;

  /* Asociación de un archivo a un registro (foto: data.sha256; documento: data.copySha256). Al crear el registro o al
     CAMBIAR su archivo: quien escribe debe poseerlo (o ser administrador) y el AUTOR del registro también (o escribe un
     administrador), para que el acceso de terceros por ese registro descanse siempre en una posesión verificada. Una
     edición que conserva el mismo archivo (pie de foto, vínculos, identificación de finca/suerte) no lo exige: la RLS
     decide quién edita y la lectura sigue exigiendo la posesión del autor. Una foto solo puede referir una imagen. */
  create function visitas.file_link_check(p_sha text, p_old_sha text, p_owner uuid, p_kind text) returns void language plpgsql stable security definer set search_path = '' as $f$
  declare v_type text;
  begin
    if p_old_sha is not null and p_old_sha = p_sha then return; end if;
    select b.content_type into v_type from visitas.blobs b where b.sha256 = p_sha;
    if not found then raise exception 'Falta el original verificado' using errcode = 'P0002'; end if;
    -- Primero la posesión: a quien no posee el archivo no se le revela nada de él (ni su tipo).
    if not (visitas.is_admin() or visitas.holds_blob(p_sha, auth.uid())) then
      raise exception '%', case when p_kind = 'photo' then 'La foto no pertenece a este usuario: subí el original desde este equipo'
        else 'La copia no pertenece a este usuario: subí el archivo desde este equipo' end using errcode = '42501';
    end if;
    if not (visitas.is_admin() or visitas.holds_blob(p_sha, p_owner)) then
      raise exception 'El autor del registro no posee este archivo' using errcode = '42501';
    end if;
    if p_kind = 'photo' and v_type not like 'image/%' then raise exception 'Una foto solo puede referir una imagen' using errcode = '22023'; end if;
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

  /* Deduplicación legítima (fotos y documentos): el contenido ya existía (reserve_upload → «exists») y el Worker acaba de
     verificar los bytes COMPLETOS de ESTE usuario. Sin esa firma no hay posesión: ni conocer el SHA ni recibir «exists»
     la otorgan. No suma bytes, no cobra operaciones ni escribe en R2. */
  create function visitas_api.claim_blob(p_sha text, p_size bigint, p_type text, p_issued bigint, p_sig text) returns jsonb language plpgsql security invoker set search_path = '' as $f$
  begin
    if not visitas.config_ready() then raise exception 'Configuración de Visitas incompleta (entorno o secreto de firma)' using errcode = '55000'; end if;
    perform visitas.grant_blob(p_sha, p_size, p_type, p_issued, p_sig, 'duplicado');
    perform visitas.log('blob_claim', null, null, null, jsonb_build_object('sha256', p_sha, 'size', p_size, 'type', p_type));
    return jsonb_build_object('sha256', p_sha, 'granted', true);
  end $f$;

  -- 4) Contrato de integridad del documento.
  /* Modalidad, copia, blob y posesión. SECURITY DEFINER para ver blobs y posesiones sin depender de la RLS de lectura;
     solo decide sobre auth.uid() (nunca acredita a otro usuario) y nunca modifica datos. */
  create function visitas.document_copy_check(p_data jsonb, p_old jsonb, p_owner uuid) returns void language plpgsql stable security definer set search_path = '' as $f$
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
    -- Posesión (quien escribe y el autor): al crear el documento o al cambiar su copia.
    perform visitas.file_link_check(v_sha, p_old ->> 'copySha256', p_owner, 'document');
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

  create function visitas.document_guard(p_data jsonb, p_old jsonb, p_owner uuid) returns void language plpgsql stable security invoker set search_path = '' as $f$
  begin
    perform visitas.document_parent_check(p_data);
    perform visitas.document_copy_check(p_data, p_old, p_owner);
  end $f$;

  def := pg_get_functiondef('visitas.records_guard()'::regprocedure);
  def := pg_temp.reemplazo(def, $q$  if new.store = 'photos' then
$q$, $q$  if new.store = 'documents' then perform visitas.document_guard(new.data, case when tg_op = 'UPDATE' then old.data end, new.owner_id); end if;   -- propuesta documental
  if new.store = 'photos' then
$q$);
  execute pg_temp.reemplazo(def, $q$    if not visitas.blob_registered(new.data ->> 'sha256') then raise exception 'Falta el original verificado' using errcode = 'P0002'; end if;
$q$, $q$    if not visitas.blob_registered(new.data ->> 'sha256') then raise exception 'Falta el original verificado' using errcode = 'P0002'; end if;
    perform visitas.file_link_check(new.data ->> 'sha256', case when tg_op = 'UPDATE' then old.data ->> 'sha256' end, new.owner_id, 'photo');   -- propuesta r3: posesión
$q$);

  -- authorize_read informa si el usuario POSEE el archivo (HEAD del Worker: 200 solo a quien lo posee).
  def := pg_get_functiondef('visitas_api.authorize_read(text, boolean)'::regprocedure);
  execute pg_temp.reemplazo(def, $q$  return jsonb_build_object('allowed', true, 'size', b.size, 'type', b.content_type);
$q$, $q$  return jsonb_build_object('allowed', true, 'size', b.size, 'type', b.content_type, 'held', visitas.holds_blob(p_sha, auth.uid()));   -- propuesta r3
$q$);

  -- 5) Lectura: posesión propia, o registro VISIBLE (la subconsulta respeta la RLS de records) cuyo AUTOR posee el archivo.
  --    uploaded_by = auth.uid() se conserva para el autor de la carga (evidencia del servidor, equivalente a su posesión
  --    «carga»/«existente»): INSERT ... ON CONFLICT de register_blob exige que la fila nueva pase esta política.
  drop policy blobs_read on visitas.blobs;
  create policy blobs_read on visitas.blobs for select to authenticated using (
    visitas.current_profile_role() is not null and (visitas.is_admin() or uploaded_by = auth.uid() or visitas.holds_blob(blobs.sha256, auth.uid())
      or visitas.file_ref_visible(blobs.sha256)));

  -- 6) Históricos: identificar (nunca borrar ni acreditar en bloque) las asociaciones cuyo autor no posee el archivo.
  /* Administrador autenticado, o la consola SQL del proyecto (operador de la base: sin JWT y sin SET ROLE). Por la API
     siempre hay SET ROLE authenticated, así que este segundo caso no es alcanzable desde la aplicación. */
  create function visitas.operator_or_admin() returns boolean language sql stable security definer set search_path = '' as $f$
    select visitas.is_admin() or (auth.uid() is null and current_setting('role') = 'none')
  $f$;
  /* Lista para la administración: registros foto/documento cuyo autor no posee el archivo que refieren (p. ej. creados
     bajo la vulnerabilidad anterior, o deduplicaciones de 1.5.1 sin evidencia del servidor). */
  create function visitas_api.admin_unverified_files(p_limit integer default 200) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
  declare res jsonb; total integer;
  begin
    if not visitas.operator_or_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
    with u as (
      select r.store, r.id, r.owner_id, r.deleted, r.created_at, r.producer_code,
             case when r.store = 'photos' then r.data ->> 'sha256' else r.data ->> 'copySha256' end as sha
      from visitas.records r where r.store in ('photos', 'documents')
    ), x as (
      select u.*, b.uploaded_by from u join visitas.blobs b on b.sha256 = u.sha
      where not exists (select 1 from visitas.blob_grants g where g.sha256 = u.sha and g.user_id = u.owner_id)
    )
    select count(*), coalesce(jsonb_agg(jsonb_build_object('store', store, 'id', id, 'owner', owner_id, 'sha256', sha, 'uploadedBy', uploaded_by,
             'producer', producer_code, 'deleted', deleted, 'createdAt', created_at) order by created_at) filter (where rn <= greatest(1, least(coalesce(p_limit, 200), 1000))), '[]'::jsonb)
      into total, res from (select x.*, row_number() over (order by created_at) as rn from x) t;
    return jsonb_build_object('total', total, 'items', res);
  end $f$;

  /* Confirmación MANUAL de una asociación histórica (decisión del administrador, con motivo; queda auditada). Acredita al
     AUTOR del registro sobre el archivo que ese registro ya refiere. No cambia el registro, el blob ni R2. */
  create function visitas_api.admin_confirm_file(p_store text, p_id text, p_reason text) returns jsonb language plpgsql security definer set search_path = '' as $f$
  declare r visitas.records; v_sha text;
  begin
    if not visitas.operator_or_admin() then raise exception 'Solo un administrador' using errcode = '42501'; end if;
    if length(coalesce(btrim(p_reason), '')) not between 10 and 500 then raise exception 'Indicá el motivo de la confirmación (10 a 500 caracteres)' using errcode = '22023'; end if;
    if p_store not in ('photos', 'documents') then raise exception 'Solo fotos o documentos' using errcode = '22023'; end if;
    select * into r from visitas.records x where x.store = p_store and x.id = p_id;
    if not found then raise exception 'El registro no existe' using errcode = 'P0002'; end if;
    v_sha := case when p_store = 'photos' then r.data ->> 'sha256' else r.data ->> 'copySha256' end;
    if not exists (select 1 from visitas.blobs b where b.sha256 = v_sha) then raise exception 'El archivo no está registrado' using errcode = 'P0002'; end if;
    if p_store = 'photos' and not exists (select 1 from visitas.blobs b where b.sha256 = v_sha and b.content_type like 'image/%') then
      raise exception 'Una foto solo puede referir una imagen' using errcode = '22023';
    end if;
    insert into visitas.blob_grants (sha256, user_id, source) values (v_sha, r.owner_id, 'revision') on conflict (sha256, user_id) do nothing;
    perform visitas.log('file_confirm', p_store, p_id, r.rev, jsonb_build_object('sha256', v_sha, 'owner', r.owner_id, 'reason', btrim(p_reason), 'via', case when auth.uid() is null then 'consola' else 'administrador' end));
    return jsonb_build_object('store', p_store, 'id', p_id, 'sha256', v_sha, 'owner', r.owner_id, 'confirmed', true);
  end $f$;
  create index records_document_sha_idx on visitas.records ((data ->> 'copySha256')) where store = 'documents';

  revoke all on function visitas.operator_or_admin() from public, anon, authenticated;
  revoke all on function visitas.grant_blob(text, bigint, text, bigint, text, text), visitas.holds_blob(text, uuid), visitas.file_ref_visible(text), visitas.file_link_check(text, text, uuid, text),
    visitas.document_copy_check(jsonb, jsonb, uuid), visitas.document_parent_check(jsonb), visitas.document_guard(jsonb, jsonb, uuid),
    visitas_api.claim_blob(text, bigint, text, bigint, text), visitas_api.admin_unverified_files(integer), visitas_api.admin_confirm_file(text, text, text) from public, anon;
  grant execute on function visitas.grant_blob(text, bigint, text, bigint, text, text), visitas.holds_blob(text, uuid), visitas.file_ref_visible(text), visitas.file_link_check(text, text, uuid, text),
    visitas.document_copy_check(jsonb, jsonb, uuid), visitas.document_parent_check(jsonb), visitas.document_guard(jsonb, jsonb, uuid),
    visitas_api.claim_blob(text, bigint, text, bigint, text), visitas_api.admin_unverified_files(integer), visitas_api.admin_confirm_file(text, text, text) to authenticated;
  insert into visitas.settings (key, value) values ('proposal_documents', '20261210000100-r3') on conflict (key) do update set value = excluded.value;

  -- Trazabilidad de la aplicación: cuántas asociaciones históricas quedaron sin verificar (no se modifica ninguna).
  select count(*) into n from visitas.records r join visitas.blobs b on b.sha256 = case when r.store = 'photos' then r.data ->> 'sha256' else r.data ->> 'copySha256' end
    where r.store in ('photos', 'documents') and not exists (select 1 from visitas.blob_grants g where g.sha256 = b.sha256 and g.user_id = r.owner_id);
  perform visitas.log('proposal_r3', null, null, null, jsonb_build_object('grants_existentes', (select count(*) from visitas.blob_grants), 'asociaciones_no_verificadas', n));
  raise notice 'Propuesta r3 aplicada. Asociaciones históricas sin verificar: % (ver visitas_api.admin_unverified_files)', n;
end $$;
drop function pg_temp.reemplazo(text, text, text);
