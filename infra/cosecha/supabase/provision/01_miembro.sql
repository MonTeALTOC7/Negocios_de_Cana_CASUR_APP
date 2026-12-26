-- Alta de una persona en Cosecha. La cuenta ya debe existir en Supabase Auth (la misma con la que entra a Visitas).
-- El correo y el nombre se pasan como variables: no se guardan en el repositorio.
--   psql "$DATABASE_URL" -v correo='persona@ejemplo.org' -v nombre='Nombre Apellido' -v rol='administrador' -f 01_miembro.sql
-- Roles: administrador (fuentes, báscula y decisiones) · operador (solo decisiones) · consulta (solo lectura).
-- Para quitar el acceso sin borrar: update cosecha.miembros set activo = false where user_id = …;
insert into cosecha.miembros (user_id, nombre, rol, activo)
select u.id, :'nombre', :'rol', true from auth.users u where lower(u.email) = lower(:'correo')
on conflict (user_id) do update set nombre = excluded.nombre, rol = excluded.rol, activo = true;
select m.rol, m.activo, m.creado from cosecha.miembros m join auth.users u on u.id = m.user_id where lower(u.email) = lower(:'correo');
