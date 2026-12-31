-- «Come la conti?»: la famiglia dice se un prodotto si conta a pezzi o a confezione (con il livello di quella aperta).
-- La scelta sta nelle impostazioni della famiglia, sotto la chiave `modi_conteggio` ({ ingrediente_id: 'pezzi' | 'confezione' }),
-- come i reparti corretti: non serve una tabella. Senza scelta vale il modo dato dal catalogo.

create function interno.cmd_imposta_modo_conteggio(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_id text := d ->> 'ingrediente_id';
  v_modo text := d ->> 'modo';
  v_correnti jsonb;
begin
  if v_id is null or not exists (select 1 from public.ingrediente where id = v_id and (famiglia_id is null or famiglia_id = p_famiglia)) then
    perform interno.rifiuta('ingrediente_non_trovato');
  end if;
  if v_modo is not null and v_modo not in ('pezzi', 'confezione') then
    perform interno.rifiuta('modo_non_valido');
  end if;
  v_correnti := coalesce((select impostazioni -> 'modi_conteggio' from public.famiglia where id = p_famiglia), '{}'::jsonb);
  v_correnti := case when v_modo is null then v_correnti - v_id else v_correnti || jsonb_build_object(v_id, v_modo) end;
  if v_correnti = '{}'::jsonb then
    update public.famiglia set impostazioni = impostazioni - 'modi_conteggio' where id = p_famiglia and impostazioni ? 'modi_conteggio';
  else
    update public.famiglia set impostazioni = impostazioni || jsonb_build_object('modi_conteggio', v_correnti)
     where id = p_famiglia and impostazioni -> 'modi_conteggio' is distinct from v_correnti;
  end if;
  return '{}'::jsonb;
end $$;

insert into interno.tipo_comando (tipo, funzione) values ('imposta_modo_conteggio', 'cmd_imposta_modo_conteggio');
revoke all on function interno.cmd_imposta_modo_conteggio(uuid, jsonb, uuid) from public, anon, authenticated;
