-- Perfil individual administrador-técnico (la cuenta ya debe existir en Supabase Auth; se crea desde el panel de Auth).
-- El correo y el nombre se pasan como variables: no se guardan en el repositorio.
--   psql "$DATABASE_URL" -v admin_email='persona@ejemplo.org' -v admin_name='Nombre Apellido' -f 02_perfil_administrador.sql
-- El rol «admin» puede además registrar visitas, hallazgos y fotos como cualquier técnico (todo el alcance).
insert into visitas.profiles (user_id, full_name, role, active)
select u.id, :'admin_name', 'admin', true from auth.users u where lower(u.email) = lower(:'admin_email')
on conflict (user_id) do update set full_name = excluded.full_name, role = 'admin', active = true;
select p.user_id, p.full_name, p.role, p.active from visitas.profiles p join auth.users u on u.id = p.user_id where lower(u.email) = lower(:'admin_email');
