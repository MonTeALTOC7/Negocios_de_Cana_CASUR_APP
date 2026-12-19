-- Clasificación común (incluida por 01, 02 y 04 con \ir). Crea, SOLO para esta sesión, la tabla temporal «clasif» con cada
-- registro de visitas.records y su clase: «prueba» (se archiva) u «operativo» (se conserva).
--   fecha efectiva = la más antigua entre la creación en el servidor (created_at) y la del cliente (data.createdAt):
--   un registro capturado sin conexión ANTES del corte y enviado después sigue siendo anterior al corte.
--   :'conservar' y :'archivar' (listas «almacen:id» separadas por comas, pueden ser '') corrigen casos puntuales
--   que el propietario señale en el inventario. «conservar» tiene prioridad.
create temp table clasif on commit drop as
with p as (
  select :'corte'::timestamptz as corte,
         coalesce(string_to_array(nullif(trim(:'archivar'), ''), ','), '{}') as arch,
         coalesce(string_to_array(nullif(trim(:'conservar'), ''), ','), '{}') as cons
), c as (
  select r.store, r.id, r.rev, r.seq, r.deleted, r.environment, r.owner_id, r.device_id, r.producer_code, r.lot_key, r.created_at, r.updated_at,
         r.data ->> 'createdAt' as cliente_creado,
         case when coalesce(r.data ->> 'createdAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}'
              then least(r.created_at, (r.data ->> 'createdAt')::timestamptz) else r.created_at end as fecha,
         nullif(r.data ->> 'visitId', '') as visit_ref, nullif(r.data ->> 'findingId', '') as finding_ref
  from visitas.records r
)
select c.*, case when (c.store || ':' || c.id) = any(p.cons) then 'operativo'
                 when (c.store || ':' || c.id) = any(p.arch) then 'prueba'
                 when c.fecha < p.corte then 'prueba' else 'operativo' end as clase
from c, p;
