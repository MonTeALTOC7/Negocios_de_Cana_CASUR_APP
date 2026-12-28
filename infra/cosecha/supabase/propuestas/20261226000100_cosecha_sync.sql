-- Cosecha CASUR · sincronización y distribución de datos (Supabase / PostgreSQL 15+). PROPUESTA: no se aplica sola.
-- Migración ADITIVA: crea únicamente los esquemas «cosecha» y «cosecha_api» y sus objetos. No modifica, no reemplaza y no lee
-- ningún otro esquema (public, Riego, Inventario, visitas), no cambia roles, permisos por defecto, extensiones ni parámetros.
-- Aborta sin cambios si «cosecha» o «cosecha_api» ya existen. Reversión: 20261226000100_cosecha_sync.rollback.sql.
--
-- Después de aplicar, en este orden (infra/cosecha/README.md, pasos 3 a 6): dar de alta a quien administra (01_miembro.sql), verificar
-- (02_verificacion.sql) y recién entonces exponer «cosecha_api», conservando los esquemas ya expuestos. «cosecha» NO se expone.
-- Quien solo consulta no necesita cuenta.
--
-- Modelo
--   · Los registros de Cosecha (archivos fuente, cargas de báscula y decisiones) son inmutables: solo se agregan. El servidor guarda
--     el texto exacto de cada registro con su SHA-256, verificado al recibirlo. No existe ninguna función para modificar o borrar,
--     y un disparador lo impide también a quien tenga acceso directo a la tabla.
--   · Lectura PÚBLICA, por decisión del propietario: con la clave pública del proyecto, «estado» y «traer» responden a cualquiera. No hay
--     tablas legibles ni otra función pública. No se expone quién envió cada registro.
--   · Escritura solo con la cuenta de Supabase Auth de una persona dada de alta en cosecha.miembros, comprobado en el servidor.
--     Roles: administrador (fuentes, báscula y decisiones), operador (solo decisiones) y consulta (no escribe).
--   · Cada registro queda encadenado con el anterior (cadena = SHA-256 de la cadena previa y de este registro). Quien recibe rehace la
--     cadena: si falta, sobra o cambió algo, no aplica nada y conserva lo que tenía.
--   · Una publicación grande viaja en varias tandas. Quien consulta ve solo hasta la última cerrada: nunca una a medio enviar.
--   · Las tablas tienen RLS activada y sin políticas, y no conceden nada a anon ni authenticated: no son legibles por la API.
--   · Topes de tamaño por registro, por envío y en total, validados acá.

do $$
begin
  if exists (select from pg_namespace where nspname in ('cosecha', 'cosecha_api')) then
    raise exception 'Preflight: ya existe el esquema cosecha o cosecha_api. Esta migración solo crea objetos nuevos; revisá el proyecto antes de continuar.' using errcode = '42P06';
  end if;
  if to_regprocedure('auth.uid()') is null then raise exception 'Preflight: falta auth.uid() (¿es un proyecto Supabase?)' using errcode = '55000'; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') or not exists (select from pg_roles where rolname = 'anon') then
    raise exception 'Preflight: faltan los roles anon/authenticated de Supabase' using errcode = '55000';
  end if;
  if to_regprocedure('extensions.digest(bytea,text)') is null then
    raise exception 'Preflight: pgcrypto debe estar en el esquema extensions (falta extensions.digest)' using errcode = '55000';
  end if;
end $$;

create schema cosecha;
create schema cosecha_api;
revoke all on schema cosecha from public, anon, authenticated;
revoke all on schema cosecha_api from public;
grant usage on schema cosecha_api to anon, authenticated;

/* ---------- Personas autorizadas ---------- */
-- Sin clave foránea hacia auth.users, como en Visitas: no debe impedir que otra aplicación administre sus cuentas.
create table cosecha.miembros (
  user_id uuid primary key,
  nombre text not null check (length(nombre) between 2 and 120),
  rol text not null check (rol in ('administrador', 'operador', 'consulta')),
  activo boolean not null default true,
  creado timestamptz not null default now()
);

/* ---------- Topes (se pueden ajustar sin migrar) ---------- */
create table cosecha.ajustes (clave text primary key, valor bigint not null check (valor > 0));
insert into cosecha.ajustes (clave, valor) values
  ('registro_bytes', 3000000),      -- un registro (un archivo fuente o una carga de báscula)
  ('envio_bytes', 6000000),         -- un envío
  ('envio_registros', 200),
  ('total_bytes', 80000000);        -- todo Cosecha: 80 MB de los 500 MB del plan gratuito, compartidos con los demás módulos

/* ---------- Registros: solo se agregan ---------- */
create table cosecha.registros (
  seq bigint generated always as identity primary key,           -- orden de llegada: cada equipo pide lo posterior a su último
  id text not null unique check (id ~ '^[A-Za-z0-9_-]{8,64}$'),
  clase text not null check (clase in ('sources', 'loads', 'decisions')),
  zafra text check (zafra is null or zafra ~ '^[0-9]{2}/[0-9]{2}$'),
  contenido text not null,                                       -- el JSON exacto que escribió el equipo
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes > 0),
  autor uuid not null,
  equipo text check (equipo is null or length(equipo) <= 60),
  recibido timestamptz not null default now(),
  cadena text not null,                                          -- estos tres los calcula el disparador, nunca quien envía
  van_registros bigint not null,
  van_bytes bigint not null
);

/* ---------- Hasta dónde está publicado: el último registro de una publicación cerrada ---------- */
create table cosecha.publicado (uno boolean primary key default true check (uno), hasta bigint not null default 0, cuando timestamptz);
insert into cosecha.publicado default values;

alter table cosecha.miembros enable row level security;
alter table cosecha.publicado enable row level security;
alter table cosecha.ajustes enable row level security;
alter table cosecha.registros enable row level security;
revoke all on all tables in schema cosecha from public, anon, authenticated;
revoke all on all sequences in schema cosecha from public, anon, authenticated;

create function cosecha.solo_agregar() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Los registros de Cosecha no se modifican ni se borran: solo se agregan.' using errcode = '42501';
end $$;
create trigger registros_inmutables before update or delete on cosecha.registros for each row execute function cosecha.solo_agregar();
create trigger registros_sin_vaciar before truncate on cosecha.registros for each statement execute function cosecha.solo_agregar();

/* ---------- Funciones internas ---------- */
-- Encadena y acumula. El bloqueo hace que los registros entren de a uno: el orden de la cadena es el de «seq». Con los acumulados,
-- «estado» lee una sola fila aunque la zafra tenga miles de registros: es lo que consultan todos los equipos.
create function cosecha.encadenar() returns trigger language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  perform pg_advisory_xact_lock(hashtext('cosecha.registros'));
  select x.cadena, x.van_registros, x.van_bytes into p from cosecha.registros x order by x.seq desc limit 1;
  new.cadena := encode(extensions.digest(convert_to(coalesce(p.cadena, '') || '|' || new.id || '|' || new.clase || '|' || new.sha256, 'UTF8'), 'sha256'), 'hex');
  new.van_registros := coalesce(p.van_registros, 0) + 1; new.van_bytes := coalesce(p.van_bytes, 0) + new.bytes;
  return new;
end $$;
create trigger registros_encadenar before insert on cosecha.registros for each row execute function cosecha.encadenar();
create function cosecha.rol() returns text language sql stable security definer set search_path = '' as $$
  select m.rol from cosecha.miembros m where m.user_id = (select auth.uid()) and m.activo
$$;
create function cosecha.tope(p_clave text) returns bigint language sql stable security definer set search_path = '' as $$
  select a.valor from cosecha.ajustes a where a.clave = p_clave
$$;
revoke all on function cosecha.solo_agregar(), cosecha.encadenar(), cosecha.rol(), cosecha.tope(text) from public, anon, authenticated;

/* ---------- API ---------- */
-- Estado: qué hay publicado, para que un equipo sepa si le falta algo sin descargar nada. A quien tiene permiso le dice además su rol y los topes.
create function cosecha_api.estado() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_rol text := cosecha.rol(); v_nombre text; u record; p record; r jsonb;
begin
  select x.hasta, x.cuando into p from cosecha.publicado x;
  select x.seq, x.cadena, x.van_registros, x.van_bytes into u from cosecha.registros x where x.seq = p.hasta;
  r := jsonb_build_object('protocolo', 2, 'miembro', v_rol is not null, 'ultimo', coalesce(u.seq, 0), 'cadena', coalesce(u.cadena, ''),
    'registros', coalesce(u.van_registros, 0), 'publicado', p.cuando);
  if v_rol is null then return r; end if;
  select m.nombre into v_nombre from cosecha.miembros m where m.user_id = (select auth.uid());
  return r || jsonb_build_object('rol', v_rol, 'nombre', v_nombre, 'bytes', coalesce(u.van_bytes, 0), 'recibido', coalesce((select max(x.seq) from cosecha.registros x), 0),
    'tope_total', cosecha.tope('total_bytes'), 'tope_registro', cosecha.tope('registro_bytes'),
    'tope_envio', cosecha.tope('envio_bytes'), 'tope_envio_registros', cosecha.tope('envio_registros'));
end $$;

-- Traer: los registros posteriores a p_desde, en orden. Se corta por cantidad o por tamaño; «mas» dice si quedan.
create function cosecha_api.traer(p_desde bigint default 0, p_limite integer default 200) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_lim integer := least(greatest(coalesce(p_limite, 200), 1), 500); v_max bigint := 4000000;
  v_rows jsonb := '[]'::jsonb; v_bytes bigint := 0; v_last bigint := coalesce(p_desde, 0); v_ultimo bigint; r record;
begin
  if cosecha.rol() is null then select x.hasta into v_ultimo from cosecha.publicado x; else select coalesce(max(x.seq), 0) into v_ultimo from cosecha.registros x; end if;
  for r in select x.seq, x.id, x.clase, x.zafra, x.contenido, x.sha256, x.cadena, x.bytes from cosecha.registros x where x.seq > coalesce(p_desde, 0) and x.seq <= v_ultimo order by x.seq limit v_lim loop
    exit when v_bytes > 0 and v_bytes + r.bytes > v_max;
    v_rows := v_rows || jsonb_build_object('seq', r.seq, 'id', r.id, 'clase', r.clase, 'zafra', r.zafra, 'contenido', r.contenido, 'sha256', r.sha256, 'cadena', r.cadena);
    v_bytes := v_bytes + r.bytes; v_last := r.seq;
  end loop;
  return jsonb_build_object('registros', v_rows, 'hasta', v_last, 'ultimo', v_ultimo, 'mas', v_last < v_ultimo);
end $$;

-- Enviar: agrega lo que falta. Repetir un envío no duplica. Un identificador que ya existe con otro contenido se rechaza: nunca
-- se sobrescribe. Cada registro se verifica por separado; uno inválido no impide guardar los demás y se informa el motivo.
-- p_final: con esta tanda la publicación queda completa y se ve; con false, sigue abierta y solo la ve quien administra.
create function cosecha_api.enviar(p_registros jsonb, p_equipo text default null, p_final boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_rol text := cosecha.rol(); v_uid uuid := (select auth.uid()); r jsonb; v_id text; v_clase text; v_txt text; v_sha text; v_zafra text; v_len integer;
  v_old text; v_doc jsonb; v_total bigint; v_previo bigint; v_envio bigint := 0;
  v_ok text[] := '{}'; v_rep text[] := '{}'; v_bad jsonb := '[]'::jsonb;
  c_reg bigint := cosecha.tope('registro_bytes'); c_env bigint := cosecha.tope('envio_bytes'); c_n bigint := cosecha.tope('envio_registros'); c_tot bigint := cosecha.tope('total_bytes');
begin
  if v_rol is null then raise exception 'Esta cuenta no está autorizada en Cosecha.' using errcode = '42501'; end if;
  if v_rol = 'consulta' then raise exception 'Esta cuenta solo puede consultar.' using errcode = '42501'; end if;
  if p_registros is null or jsonb_typeof(p_registros) <> 'array' then raise exception 'Envío inválido.' using errcode = '22023'; end if;
  if jsonb_array_length(p_registros) > c_n then raise exception 'El envío trae demasiados registros.' using errcode = '54000'; end if;
  if p_equipo is not null and length(p_equipo) > 60 then raise exception 'Nombre de equipo inválido.' using errcode = '22023'; end if;
  -- Los envíos se confirman de a uno: así el número de orden sigue el orden real y ningún equipo se saltea un registro.
  perform pg_advisory_xact_lock(hashtext('cosecha.registros'));
  select coalesce(max(x.seq), 0), coalesce(max(x.van_bytes), 0) into v_previo, v_total from cosecha.registros x;
  for r in select * from jsonb_array_elements(p_registros) loop
    v_id := r ->> 'id'; v_clase := r ->> 'clase'; v_txt := r ->> 'contenido'; v_sha := r ->> 'sha256'; v_zafra := r ->> 'zafra';
    begin
      if v_id is null or v_id !~ '^[A-Za-z0-9_-]{8,64}$' then raise exception 'identificador'; end if;
      if v_clase is null or v_clase not in ('sources', 'loads', 'decisions') then raise exception 'clase'; end if;
      if v_rol = 'operador' and v_clase <> 'decisions' then raise exception 'permiso'; end if;
      if v_txt is null or v_sha is null then raise exception 'contenido'; end if;
      v_len := octet_length(v_txt);
      if v_len > c_reg then raise exception 'tamano'; end if;
      if encode(extensions.digest(convert_to(v_txt, 'UTF8'), 'sha256'), 'hex') <> v_sha then raise exception 'verificacion'; end if;
      select x.sha256 into v_old from cosecha.registros x where x.id = v_id;
      if found then
        if v_old = v_sha then v_rep := v_rep || v_id; continue; end if;
        raise exception 'distinto';
      end if;
      begin v_doc := v_txt::jsonb; exception when others then raise exception 'json'; end;
      if jsonb_typeof(v_doc) <> 'object' or (v_doc ->> 'id') is distinct from v_id then raise exception 'json'; end if;
      if v_zafra is not null and v_zafra !~ '^[0-9]{2}/[0-9]{2}$' then raise exception 'zafra'; end if;
      v_envio := v_envio + v_len;
      if v_envio > c_env then raise exception 'envio'; end if;
      if v_total + v_len > c_tot then raise exception 'cupo'; end if;
      insert into cosecha.registros (id, clase, zafra, contenido, sha256, bytes, autor, equipo) values (v_id, v_clase, v_zafra, v_txt, v_sha, v_len, v_uid, p_equipo);
      v_total := v_total + v_len; v_ok := v_ok || v_id;
    exception when raise_exception then
      v_bad := v_bad || jsonb_build_object('id', v_id, 'motivo', sqlerrm);
    end;
  end loop;
  if coalesce(p_final, true) then update cosecha.publicado set hasta = coalesce((select max(x.seq) from cosecha.registros x), 0), cuando = now() where hasta <> coalesce((select max(x.seq) from cosecha.registros x), 0); end if;
  return jsonb_build_object('agregados', to_jsonb(v_ok), 'repetidos', to_jsonb(v_rep), 'rechazados', v_bad, 'previo', v_previo,
    'ultimo', coalesce((select max(x.seq) from cosecha.registros x), 0), 'cadena', coalesce((select x.cadena from cosecha.registros x order by x.seq desc limit 1), ''));
end $$;

revoke all on function cosecha_api.estado(), cosecha_api.traer(bigint, integer), cosecha_api.enviar(jsonb, text, boolean) from public, anon;
grant execute on function cosecha_api.estado(), cosecha_api.traer(bigint, integer) to anon, authenticated;
grant execute on function cosecha_api.enviar(jsonb, text, boolean) to authenticated;
