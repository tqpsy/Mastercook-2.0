-- Punto di partenza delle statistiche: mentre si sistema l'app e l'inventario i numeri su spreco, spesa
-- e fedeltà al menu non sono rappresentativi. Si può segnare «conta da qui in poi» (o tornare indietro),
-- e le sezioni della pagina Statistiche ignorano tutto quello che è successo prima. La qualità nutrizionale
-- in dispensa non c'entra: è una foto di adesso, non una tendenza nel tempo.

create function interno.cmd_imposta_inizio_statistiche(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_quando text := d ->> 'quando';
  v_controllo timestamptz;
begin
  if v_quando is not null then
    v_controllo := v_quando::timestamptz;
    update public.famiglia set impostazioni = impostazioni || jsonb_build_object('statistiche_da', v_quando)
     where id = p_famiglia and impostazioni ->> 'statistiche_da' is distinct from v_quando;
  else
    update public.famiglia set impostazioni = impostazioni - 'statistiche_da' where id = p_famiglia and impostazioni ? 'statistiche_da';
  end if;
  return '{}'::jsonb;
end $$;

insert into interno.tipo_comando (tipo, funzione) values ('imposta_inizio_statistiche', 'cmd_imposta_inizio_statistiche');
revoke all on function interno.cmd_imposta_inizio_statistiche(uuid, jsonb, uuid) from public, anon, authenticated;
