-- Notifiche della raccolta differenziata: quante e a che ora riceverle (Impostazioni → Raccolta
-- differenziata), src/dominio/notificheRaccolta.ts. Sta nelle impostazioni della famiglia, sotto
-- `notifiche.raccolta.orari` (orari "HH:MM", fuso Italia): un oggetto `notifiche` a parte da
-- `raccolta` (il calendario) per lasciare spazio ad altri tipi di notifica in futuro.

create function interno.cmd_imposta_notifiche_raccolta(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_orari jsonb := d -> 'orari';
  v_orario jsonb;
begin
  if v_orari is not null and jsonb_typeof(v_orari) <> 'null' then
    if jsonb_typeof(v_orari) <> 'array' or jsonb_array_length(v_orari) > 4 then
      perform interno.rifiuta('dati_non_validi');
    end if;
    for v_orario in select * from jsonb_array_elements(v_orari) loop
      if jsonb_typeof(v_orario) <> 'string' or (v_orario #>> '{}') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        perform interno.rifiuta('dati_non_validi');
      end if;
    end loop;
  end if;

  -- jsonb_set non crea la chiave intermedia «notifiche» se manca: si ricompone l'oggetto a mano,
  -- così le altre chiavi che ci stanno sotto (futuri altri tipi di notifica) restano.
  if v_orari is null or jsonb_typeof(v_orari) = 'null' or jsonb_array_length(v_orari) = 0 then
    update public.famiglia set impostazioni =
      case when (coalesce(impostazioni -> 'notifiche', '{}'::jsonb) - 'raccolta') = '{}'::jsonb
        then impostazioni - 'notifiche'
        else impostazioni || jsonb_build_object('notifiche', coalesce(impostazioni -> 'notifiche', '{}'::jsonb) - 'raccolta')
      end
     where id = p_famiglia and impostazioni -> 'notifiche' -> 'raccolta' is not null;
  else
    update public.famiglia set impostazioni =
      impostazioni || jsonb_build_object('notifiche',
        coalesce(impostazioni -> 'notifiche', '{}'::jsonb) || jsonb_build_object('raccolta', jsonb_build_object('orari', v_orari)))
     where id = p_famiglia and impostazioni -> 'notifiche' -> 'raccolta' -> 'orari' is distinct from v_orari;
  end if;
  return '{}'::jsonb;
end $$;

insert into interno.tipo_comando (tipo, funzione) values ('imposta_notifiche_raccolta', 'cmd_imposta_notifiche_raccolta');
revoke all on function interno.cmd_imposta_notifiche_raccolta(uuid, jsonb, uuid) from public, anon, authenticated;
