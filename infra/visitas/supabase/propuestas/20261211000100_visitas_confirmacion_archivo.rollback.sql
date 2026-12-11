/* Reversión de la propuesta 1.5.5 (20261211000100). No borra datos: la función no guarda nada.
   Después de revertir, el Worker 1.5.5 sigue funcionando: vuelve a verificar los bytes en la edición de fotos ajenas
   (como 1.5.4). Revertir primero esta propuesta y, solo si alguna vez hiciera falta, después la r3. */
do $$
begin
  if not exists (select 1 from visitas.settings where key = 'proposal_file_confirmation') then raise exception 'La propuesta no está aplicada'; end if;
  drop function visitas_api.record_has_file(text, text, text);
  delete from visitas.settings where key = 'proposal_file_confirmation';
  perform visitas.log('proposal_file_confirmation_rollback', null, null, null, '{}'::jsonb);
  raise notice 'Propuesta 20261211000100 revertida';
end $$;
