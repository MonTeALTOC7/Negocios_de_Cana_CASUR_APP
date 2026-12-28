-- REVERSIÓN DE COSECHA para el SQL Editor de Supabase. Pegar y ejecutar ENTERO.
-- Elimina SOLO los esquemas «cosecha» y «cosecha_api». Si hay registros guardados se detiene sin borrar nada.
-- PASO PREVIO OBLIGATORIO: quitar «cosecha_api» de Exposed schemas, conservando los demás, y guardar.
-- Si se salta ese paso, la API puede dejar de responder para TODAS las aplicaciones del proyecto (Visitas, Riego e Inventario).
--   api_retirada:  cambiar  no  por  si  cuando «cosecha_api» ya no figure en Exposed schemas.
--   confirmacion:  dejar  no.  Solo si los registros ya están exportados y se quieren borrar: BORRAR REGISTROS.
do $reversion$
declare
  api_retirada constant text := 'no';
  confirmacion constant text := 'no';
  n bigint := 0;
begin
  if to_regnamespace('cosecha') is null and to_regnamespace('cosecha_api') is null then
    raise exception 'No hay nada que revertir: Cosecha no está instalada en este proyecto.' using errcode = '55000';
  end if;
  if api_retirada <> 'si' then
    raise exception 'No se borró nada: primero quitá cosecha_api de Exposed schemas y guardá; después poné si en api_retirada.' using errcode = '55000';
  end if;
  if to_regclass('cosecha.registros') is not null then
    execute 'lock table cosecha.registros in access exclusive mode';
    execute 'select count(*) from cosecha.registros' into n;
  end if;
  if n > 0 and confirmacion <> 'BORRAR REGISTROS' then
    raise exception 'No se borró nada: hay % registros de Cosecha guardados. Exportalos antes de confirmar.', n using errcode = '55000';
  end if;
  drop schema if exists cosecha_api cascade;
  drop schema if exists cosecha cascade;
end $reversion$;
select case when to_regnamespace('cosecha') is null and to_regnamespace('cosecha_api') is null then 'Cosecha retirada' else 'REVISAR' end as resultado;
