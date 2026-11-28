-- Raccolta differenziata: da un giorno fisso per tipo a un calendario a regole (settimanale, a settimane
-- alterne o ogni N settimane, mensile, per zona) più le eccezioni delle festività (saltata, spostata, o una
-- raccolta in più). Stesso comando `imposta_raccolta`, nuova forma di `raccolta` nelle impostazioni della
-- famiglia (src/dominio/raccolta.ts): un payload della forma vecchia viene rifiutato come dati non validi,
-- non interpretato male, quindi non serve alzare compatibilita.versione_minima_app.

create or replace function interno.cmd_imposta_raccolta(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_raccolta jsonb := d -> 'raccolta';
  v_regole jsonb;
  v_eccezioni jsonb;
  v_zone jsonb;
  v_regola jsonb;
  v_eccezione jsonb;
  v_zona jsonb;
  v_giorno jsonb;
  v_tipo jsonb;
  v_ids text[];
begin
  if v_raccolta is not null and jsonb_typeof(v_raccolta) <> 'null' then
    if jsonb_typeof(v_raccolta) <> 'object' or length(v_raccolta::text) > 20000 then
      perform interno.rifiuta('dati_non_validi');
    end if;
    v_regole := v_raccolta -> 'regole';
    v_eccezioni := v_raccolta -> 'eccezioni';
    v_zone := v_raccolta -> 'zone';
    if coalesce(jsonb_typeof(v_regole), '') <> 'array' or coalesce(jsonb_typeof(v_eccezioni), '') <> 'array' or coalesce(jsonb_typeof(v_zone), '') <> 'array' then
      perform interno.rifiuta('dati_non_validi');
    end if;

    -- Zone: ogni voce ha un id e un nome; gli id si ricordano per controllare zona e zonaScelta sotto.
    v_ids := '{}';
    for v_zona in select * from jsonb_array_elements(v_zone) loop
      if coalesce(jsonb_typeof(v_zona -> 'id'), '') <> 'string' or coalesce(jsonb_typeof(v_zona -> 'nome'), '') <> 'string' then
        perform interno.rifiuta('dati_non_validi');
      end if;
      v_ids := v_ids || (v_zona ->> 'id');
    end loop;
    if v_raccolta ? 'zonaScelta' and not (coalesce(v_raccolta ->> 'zonaScelta', '') = any (v_ids)) then
      perform interno.rifiuta('dati_non_validi');
    end if;

    -- Regole: tipo e giorni sempre; ogni+ancora solo per ogni_n_settimane, occorrenza solo per mensile.
    for v_regola in select * from jsonb_array_elements(v_regole) loop
      if coalesce(jsonb_typeof(v_regola -> 'id'), '') <> 'string'
         or coalesce(v_regola ->> 'tipo', '') not in ('organico', 'carta', 'plastica', 'vetro', 'indifferenziato')
         or coalesce(jsonb_typeof(v_regola -> 'giorni'), '') <> 'array' or jsonb_array_length(v_regola -> 'giorni') = 0
         or coalesce(v_regola ->> 'frequenza', '') not in ('ogni_settimana', 'ogni_n_settimane', 'mensile') then
        perform interno.rifiuta('dati_non_validi');
      end if;
      for v_giorno in select * from jsonb_array_elements(v_regola -> 'giorni') loop
        if jsonb_typeof(v_giorno) <> 'number' or (v_giorno::text)::numeric <> trunc((v_giorno::text)::numeric)
           or (v_giorno::text)::numeric < 0 or (v_giorno::text)::numeric > 6 then
          perform interno.rifiuta('dati_non_validi');
        end if;
      end loop;
      if v_regola ->> 'frequenza' = 'ogni_n_settimane' then
        if coalesce(jsonb_typeof(v_regola -> 'ogni'), '') <> 'number' or (v_regola ->> 'ogni')::numeric not between 2 and 8
           or coalesce(jsonb_typeof(v_regola -> 'ancora'), '') <> 'string' or (v_regola ->> 'ancora')::date is null then
          perform interno.rifiuta('dati_non_validi');
        end if;
      end if;
      if v_regola ->> 'frequenza' = 'mensile' then
        if coalesce(jsonb_typeof(v_regola -> 'occorrenza'), '') <> 'number' or (v_regola ->> 'occorrenza')::numeric = 0
           or (v_regola ->> 'occorrenza')::numeric not between -1 and 5 then
          perform interno.rifiuta('dati_non_validi');
        end if;
      end if;
      if v_regola ? 'zona' and not (coalesce(v_regola ->> 'zona', '') = any (v_ids)) then
        perform interno.rifiuta('dati_non_validi');
      end if;
      if (v_regola ? 'dal' and (v_regola ->> 'dal')::date is null) or (v_regola ? 'al' and (v_regola ->> 'al')::date is null) then
        perform interno.rifiuta('dati_non_validi');
      end if;
    end loop;

    -- Eccezioni: data e azione sempre; sposta vuole nuovaData, aggiungi vuole almeno un tipo.
    for v_eccezione in select * from jsonb_array_elements(v_eccezioni) loop
      if coalesce(jsonb_typeof(v_eccezione -> 'id'), '') <> 'string'
         or coalesce(jsonb_typeof(v_eccezione -> 'data'), '') <> 'string' or (v_eccezione ->> 'data')::date is null
         or coalesce(v_eccezione ->> 'azione', '') not in ('salta', 'sposta', 'aggiungi') then
        perform interno.rifiuta('dati_non_validi');
      end if;
      if v_eccezione ->> 'azione' = 'sposta' and (coalesce(jsonb_typeof(v_eccezione -> 'nuovaData'), '') <> 'string' or (v_eccezione ->> 'nuovaData')::date is null) then
        perform interno.rifiuta('dati_non_validi');
      end if;
      if v_eccezione ? 'tipi' then
        if coalesce(jsonb_typeof(v_eccezione -> 'tipi'), '') <> 'array' then
          perform interno.rifiuta('dati_non_validi');
        end if;
        for v_tipo in select * from jsonb_array_elements(v_eccezione -> 'tipi') loop
          if coalesce(v_tipo #>> '{}', '') not in ('organico', 'carta', 'plastica', 'vetro', 'indifferenziato') then
            perform interno.rifiuta('dati_non_validi');
          end if;
        end loop;
      elsif v_eccezione ->> 'azione' = 'aggiungi' then
        perform interno.rifiuta('dati_non_validi');
      end if;
    end loop;
  end if;

  if v_raccolta is null or jsonb_typeof(v_raccolta) = 'null' then
    update public.famiglia set impostazioni = impostazioni - 'raccolta' where id = p_famiglia and impostazioni ? 'raccolta';
  else
    update public.famiglia set impostazioni = impostazioni || jsonb_build_object('raccolta', v_raccolta)
     where id = p_famiglia and impostazioni -> 'raccolta' is distinct from v_raccolta;
  end if;
  return '{}'::jsonb;
end $$;
