-- Correggere il reparto di un ingrediente: per quelli della famiglia basta `modifica_ingrediente`
-- (il reparto è un campo come un altro); un ingrediente di sistema non si modifica, ma la famiglia può
-- indicare un reparto diverso dal suo per vedersi bene in Casa. Sta nelle impostazioni della famiglia,
-- sotto la chiave `reparti_corretti` ({ ingrediente_id: reparto }): non serve una tabella.

create function interno.cmd_imposta_reparto_ingrediente(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_id text := d ->> 'ingrediente_id';
  v_reparto text := d ->> 'reparto';
  v_correnti jsonb;
begin
  if v_id is null or not exists (select 1 from public.ingrediente where id = v_id and famiglia_id is null) then
    perform interno.rifiuta('ingrediente_non_trovato');
  end if;
  if v_reparto is not null and v_reparto not in ('frutta_verdura', 'pane_forno', 'gastronomia', 'carne', 'pesce',
      'latticini', 'pasta_riso', 'conserve', 'condimenti', 'colazione', 'surgelati', 'bevande', 'casa', 'altro') then
    perform interno.rifiuta('reparto_non_valido');
  end if;
  v_correnti := coalesce((select impostazioni -> 'reparti_corretti' from public.famiglia where id = p_famiglia), '{}'::jsonb);
  v_correnti := case when v_reparto is null then v_correnti - v_id else v_correnti || jsonb_build_object(v_id, v_reparto) end;
  if v_correnti = '{}'::jsonb then
    update public.famiglia set impostazioni = impostazioni - 'reparti_corretti' where id = p_famiglia and impostazioni ? 'reparti_corretti';
  else
    update public.famiglia set impostazioni = impostazioni || jsonb_build_object('reparti_corretti', v_correnti)
     where id = p_famiglia and impostazioni -> 'reparti_corretti' is distinct from v_correnti;
  end if;
  return '{}'::jsonb;
end $$;

insert into interno.tipo_comando (tipo, funzione) values ('imposta_reparto_ingrediente', 'cmd_imposta_reparto_ingrediente');
revoke all on function interno.cmd_imposta_reparto_ingrediente(uuid, jsonb, uuid) from public, anon, authenticated;
