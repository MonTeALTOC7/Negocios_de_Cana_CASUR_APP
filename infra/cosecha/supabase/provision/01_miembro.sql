-- Alta de quien administra Cosecha, para el SQL Editor de Supabase. Pegar y ejecutar ENTERO.
-- Cambiar SOLO el correo de la línea «v_correo», entre las comillas: el mismo con el que esa persona ya entra a Visitas. No crea cuentas ni toca contraseñas.
-- Se puede repetir. Si el correo no existe, avisa y no cambia nada. Después, borrar esta consulta del editor: tiene el correo escrito.
-- Roles: administrador (fuentes, báscula y decisiones) · operador (solo decisiones) · consulta (solo lectura; no hace falta para mirar).
-- Para quitar el acceso sin borrar: update cosecha.miembros set activo = false where user_id = …;
do $alta$
declare
  v_correo constant text := lower(trim('EL_CORREO'));
  v_rol constant text := 'administrador';
  n integer;
begin
  insert into cosecha.miembros (user_id, nombre, rol)
  select u.id, 'Administración', v_rol from auth.users u where lower(u.email) = v_correo
  on conflict (user_id) do update set nombre = excluded.nombre, rol = excluded.rol, activo = true;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Alta NO realizada: se encontraron % cuentas con ese correo. Revisá que sea el mismo con el que se entra a Visitas.', n; end if;
end $alta$;
select 'Alta correcta' as resultado, count(*) as administran from cosecha.miembros where activo and rol = 'administrador';
