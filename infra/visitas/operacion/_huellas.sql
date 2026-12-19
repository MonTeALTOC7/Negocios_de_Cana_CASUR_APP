-- Huellas SHA-256 del CONTENIDO COMPLETO de lo que se retira (incluida con \ir por 02, 04 y 07). Deja en la variable
-- de psql «huellas_actuales» un JSON {registros, originales, posesiones, reservas}: cada uno con cantidad y SHA-256 de
-- todas sus filas en forma canónica (orden fijo, todos los campos que se exportan y se recuperan).
--   registros: almacén, id, revisión, eliminado, autor, dispositivo, creación (UTC, microsegundos) y datos JSON completos.
--     No incluye seq, updated_at ni environment: el servidor los vuelve a asignar al recuperar (diseño).
--   originales: sha256, tamaño, tipo, autor y fecha · posesiones: sha256, usuario, origen y fecha · reservas: fila completa.
select jsonb_build_object(
  'registros', (select jsonb_build_object('n', count(*), 'sha256', encode(extensions.digest(convert_to(coalesce(string_agg(
      r.store || '|' || r.id || '|' || r.rev || '|' || r.deleted || '|' || r.owner_id || '|' || coalesce(r.device_id, '') || '|'
      || to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || r.data::text, E'\n' order by r.store, r.id), ''), 'UTF8'), 'sha256'), 'hex'))
    from visitas.records r),
  'originales', (select jsonb_build_object('n', count(*), 'sha256', encode(extensions.digest(convert_to(coalesce(string_agg(
      b.sha256 || '|' || b.size || '|' || b.content_type || '|' || b.uploaded_by || '|' || to_char(b.uploaded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
      E'\n' order by b.sha256), ''), 'UTF8'), 'sha256'), 'hex')) from visitas.blobs b),
  'posesiones', case when to_regclass('visitas.blob_grants') is null then null else (xpath('/row/n/text()', query_to_xml(
      $q$select jsonb_build_object('n', count(*), 'sha256', encode(extensions.digest(convert_to(coalesce(string_agg(g.sha256 || '|' || g.user_id || '|' || g.source || '|'
         || to_char(g.granted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), E'\n' order by g.sha256, g.user_id), ''), 'UTF8'), 'sha256'), 'hex'))::text as n
       from visitas.blob_grants g$q$, false, true, '')))[1]::text::jsonb end,
  'reservas', (select jsonb_build_object('n', count(*), 'sha256', encode(extensions.digest(convert_to(coalesce(string_agg(to_jsonb(q)::text, E'\n' order by q.sha256), ''), 'UTF8'), 'sha256'), 'hex'))
    from visitas.quota_reservations q)
)::text as huellas_actuales \gset
