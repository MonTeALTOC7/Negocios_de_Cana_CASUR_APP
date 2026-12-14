-- SOLO DESARROLLO LOCAL: emula lo mínimo de Supabase sobre un PostgreSQL limpio para verificar la migración real
-- (roles anon/authenticated/service_role, esquema auth con auth.users y auth.uid()/auth.jwt(), esquema extensions).
-- No se aplica nunca en Supabase (allí ya existe).
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
end $$;
-- Privilegios por defecto como en Supabase (peor caso): todo objeto nuevo lo reciben anon/authenticated/service_role.
-- La migración de Visitas debe revocarlos en sus propios esquemas.
alter default privileges for role postgres grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres grant all on sequences to anon, authenticated, service_role;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;   -- Supabase la trae instalada
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text unique not null, encrypted_password text not null, created_at timestamptz default now());
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth, extensions to anon, authenticated, service_role;
grant execute on function auth.jwt(), auth.uid() to anon, authenticated, service_role;
