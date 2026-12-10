-- Visitas 1.5.2 · Paso OBLIGATORIO al restaurar un pg_dump de visitas/visitas_api en Supabase (o en cualquier base con
-- ALTER DEFAULT PRIVILEGES). Hallazgo: pg_dump escribe los permisos relativos a los predeterminados de PostgreSQL, no a
-- los del destino; en Supabase cada objeto nuevo recibe TODO para anon, authenticated y service_role, de modo que una
-- restauración directa AMPLÍA los permisos que la migración había revocado (verificado en tests/respaldo.test.mjs).
-- Orden: 1) restaurar el volcado · 2) ejecutar ESTE archivo · 3) ejecutar las líneas GRANT/REVOKE del mismo volcado
-- (grep -E '^(GRANT|REVOKE) ' visitas.sql > permisos.sql) · 4) comparar la huella (tools/huella-visitas.sql).
-- Solo actúa sobre los esquemas visitas y visitas_api. No toca datos, otros esquemas ni privilegios predeterminados.
do $$
declare s text; r record;
begin
  foreach s in array array['visitas', 'visitas_api'] loop
    execute format('revoke all on all tables in schema %I from public, anon, authenticated, service_role', s);
    execute format('revoke all on all sequences in schema %I from public, anon, authenticated, service_role', s);
    execute format('revoke all on all functions in schema %I from public, anon, authenticated, service_role', s);
    execute format('revoke all on schema %I from public, anon, authenticated, service_role', s);
  end loop;
end $$;
