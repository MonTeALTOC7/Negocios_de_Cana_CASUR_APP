-- PASO 5: CIERRE GLOBAL DE SESIONES de los usuarios de Visitas (autorización expresa; después de retirar TODOS los equipos).
-- Motivo: un equipo olvidado con una sesión antigua de la cuenta personal no puede subir registros (el servidor rechaza
-- el entorno anterior), pero SÍ podría volver a subir fotos de prueba: tras la limpieza, la confirmación de originales
-- (sync.js, completeOriginalConfirmations) recibe 404 y vuelve a encolar la foto; el original se sube ANTES que el
-- registro. Sin sesión válida, el Worker responde 401 (verifica la sesión en Auth: SESSION_CHECK_TTL ≤ 120 s) y el token
-- de acceso deja de servir al vencer (vencimiento JWT del proyecto). Sin token de renovación no hay sesión nueva.
-- No cambia la cuenta (correo, contraseña, perfil): solo cierra sesiones. También cierra las de esa cuenta en otras
-- aplicaciones del mismo proyecto (hay que volver a iniciar sesión allí).
--   psql "$VISITAS_QA_DB_URL" -X -v ON_ERROR_STOP=1 -f infra/visitas/operacion/03_cerrar_sesiones.sql
\set ON_ERROR_STOP on
\pset footer off
begin;
do $$
declare v_s integer; v_t integer;
begin
  if to_regclass('auth.sessions') is null or to_regclass('auth.refresh_tokens') is null then raise exception 'No se encuentran auth.sessions / auth.refresh_tokens.'; end if;
  if (select value from visitas.settings where key = 'environment') is distinct from 'desarrollo' then raise exception 'Este paso va ANTES de la limpieza.'; end if;
  -- Tokens de renovación de esas sesiones y los antiguos sin sesión, de los usuarios con perfil de Visitas.
  delete from auth.refresh_tokens t where t.session_id in (select s.id from auth.sessions s where s.user_id in (select user_id from visitas.profiles))
     or t.user_id in (select user_id::text from visitas.profiles);
  get diagnostics v_t = row_count;
  delete from auth.sessions s where s.user_id in (select user_id from visitas.profiles);
  get diagnostics v_s = row_count;
  insert into visitas.audit (action, detail) values ('cierre-sesiones', jsonb_build_object('sesiones', v_s, 'tokens_renovacion', v_t,
    'usuarios', (select count(*) from visitas.profiles)));
  raise notice 'Sesiones cerradas: %, tokens de renovación retirados: %', v_s, v_t;
end $$;
select (select count(*) from auth.sessions where user_id in (select user_id from visitas.profiles)) as sesiones_restantes, now() as cerradas_en;
commit;
