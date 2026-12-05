-- Chi notificare, e di cosa: la stessa logica di src/dominio/raccolta.ts (regolaAttivaIl, risolviGiorno,
-- promemoriaRaccolta), ma in SQL, perché deve girare sul server per tutte le famiglie insieme, non in un
-- telefono alla volta. Il fuso è sempre quello dei comuni italiani (Europe/Rome): le ore scelte in
-- Impostazioni sono ore italiane, estate o inverno che sia.

-- Il lunedì della settimana di una data: per le regole «ogni_n_settimane», come lunedi() in dominio/menu.ts.
create function interno.lunedi_di(p_data date) returns date
language sql immutable as $$
  select p_data - (((extract(dow from p_data)::int + 6) % 7))
$$;

-- I tipi che passano in una data, da un calendario (impostazioni.raccolta) e una zona: regole attive quel
-- giorno, poi le eccezioni di quella data (salta/aggiungi) e quelle spostate su quella data.
create function interno.raccolta_tipi_il(p_raccolta jsonb, p_zona text, p_data date) returns text[]
language plpgsql stable as $$
declare
  v_regola jsonb;
  v_eccezione jsonb;
  v_tipi text[] := '{}';
  v_attiva boolean;
  v_dow int := extract(dow from p_data)::int;
begin
  if p_raccolta is null or jsonb_typeof(p_raccolta) <> 'object' then
    return '{}';
  end if;

  for v_regola in select * from jsonb_array_elements(coalesce(p_raccolta -> 'regole', '[]'::jsonb)) loop
    if (v_regola ? 'zona') and (v_regola ->> 'zona') is distinct from p_zona then
      continue;
    end if;
    if (v_regola ? 'dal') and p_data < (v_regola ->> 'dal')::date then
      continue;
    end if;
    if (v_regola ? 'al') and p_data > (v_regola ->> 'al')::date then
      continue;
    end if;
    if not exists (select 1 from jsonb_array_elements(coalesce(v_regola -> 'giorni', '[]'::jsonb)) g where (g.value #>> '{}')::int = v_dow) then
      continue;
    end if;

    v_attiva := false;
    if v_regola ->> 'frequenza' = 'ogni_settimana' then
      v_attiva := true;
    elsif v_regola ->> 'frequenza' = 'ogni_n_settimane' then
      declare
        v_ogni int := (v_regola ->> 'ogni')::int;
        v_settimane int := (interno.lunedi_di(p_data) - interno.lunedi_di((v_regola ->> 'ancora')::date)) / 7;
      begin
        v_attiva := mod(mod(v_settimane, v_ogni) + v_ogni, v_ogni) = 0;
      end;
    else -- mensile
      declare
        v_giorno int := extract(day from p_data)::int;
        v_ultimo int := extract(day from (date_trunc('month', p_data) + interval '1 month - 1 day'))::int;
        v_occorrenza int := (v_regola ->> 'occorrenza')::int;
      begin
        v_attiva := case when v_occorrenza = -1 then v_giorno + 7 > v_ultimo else ceil(v_giorno::numeric / 7)::int = v_occorrenza end;
      end;
    end if;
    if v_attiva then
      v_tipi := array_append(v_tipi, v_regola ->> 'tipo');
    end if;
  end loop;
  select coalesce(array_agg(distinct t), '{}') into v_tipi from unnest(v_tipi) t;

  for v_eccezione in select * from jsonb_array_elements(coalesce(p_raccolta -> 'eccezioni', '[]'::jsonb)) loop
    if (v_eccezione ->> 'data')::date = p_data then
      if v_eccezione ->> 'azione' in ('salta', 'sposta') then
        if jsonb_typeof(v_eccezione -> 'tipi') = 'array' and jsonb_array_length(v_eccezione -> 'tipi') > 0 then
          select coalesce(array_agg(t), '{}') into v_tipi from unnest(v_tipi) t
           where t <> all (select jsonb_array_elements_text(v_eccezione -> 'tipi'));
        else
          v_tipi := '{}';
        end if;
      elsif v_eccezione ->> 'azione' = 'aggiungi' then
        v_tipi := v_tipi || array(select jsonb_array_elements_text(v_eccezione -> 'tipi'));
      end if;
    elsif v_eccezione ->> 'azione' = 'sposta' and (v_eccezione ->> 'nuovaData')::date = p_data then
      v_tipi := v_tipi || array(select jsonb_array_elements_text(v_eccezione -> 'tipi'));
    end if;
  end loop;

  select coalesce(array_agg(distinct t), '{}') into v_tipi from unnest(v_tipi) t;
  return v_tipi;
end $$;

-- Cosa portare fuori stasera per domani: i tipi di domani che non passano già oggi (promemoriaRaccolta,
-- quando === 'domani'), nell'ordine dei tipi di dominio/raccolta.ts.
create function interno.raccolta_domani_famiglia(p_famiglia_id uuid, p_oggi date) returns text[]
language plpgsql stable as $$
declare
  v_raccolta jsonb;
  v_zona text;
  v_risultato text[];
begin
  select f.impostazioni -> 'raccolta' into v_raccolta from public.famiglia f where f.id = p_famiglia_id;
  v_zona := v_raccolta ->> 'zonaScelta';
  select coalesce(array_agg(t order by array_position(array['organico', 'carta', 'plastica', 'vetro', 'indifferenziato'], t)), '{}')
    into v_risultato
    from (
      select unnest(interno.raccolta_tipi_il(v_raccolta, v_zona, p_oggi + 1)) t
      except
      select unnest(interno.raccolta_tipi_il(v_raccolta, v_zona, p_oggi)) t
    ) s;
  return v_risultato;
end $$;

-- Una notifica mandata, per non mandarla due volte (lo stesso orario non scatta due volte lo stesso giorno,
-- anche se la funzione sul server viene richiamata più spesso del previsto). Si pulisce da sola.
create table interno.notifica_raccolta_inviata (
  famiglia_id uuid not null references public.famiglia (id) on delete cascade,
  data date not null,
  orario text not null,
  inviata_il timestamptz not null default now(),
  primary key (famiglia_id, data, orario)
);
revoke all on interno.notifica_raccolta_inviata from public, anon, authenticated;

-- Solo per la funzione sul server: chi notificare adesso (entro `p_finestra_minuti` dall'orario scelto,
-- fuso Europe/Rome) e cosa, una riga per dispositivo iscritto. Segna subito l'invio (così due chiamate
-- vicine non duplicano) e salta le famiglie senza niente da portare fuori domani.
create function public.notifiche_raccolta_da_inviare(p_adesso timestamptz default now(), p_finestra_minuti int default 10)
returns table(famiglia_id uuid, dispositivo text, endpoint text, chiavi jsonb, tipi text[], orario text)
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (p_adesso at time zone 'Europe/Rome')::date;
  v_minuti_adesso int := extract(hour from (p_adesso at time zone 'Europe/Rome'))::int * 60
                       + extract(minute from (p_adesso at time zone 'Europe/Rome'))::int;
  v_famiglia record;
  v_orario text;
  v_minuti_orario int;
  v_tipi text[];
begin
  delete from interno.notifica_raccolta_inviata where data < v_oggi - 2;

  for v_famiglia in
    select f.id, f.impostazioni -> 'notifiche' -> 'raccolta' -> 'orari' as orari
      from public.famiglia f
     where jsonb_typeof(f.impostazioni -> 'notifiche' -> 'raccolta' -> 'orari') = 'array'
  loop
    v_tipi := null;
    for v_orario in select jsonb_array_elements_text(v_famiglia.orari) loop
      v_minuti_orario := substr(v_orario, 1, 2)::int * 60 + substr(v_orario, 4, 2)::int;
      if v_minuti_orario > v_minuti_adesso or v_minuti_orario <= v_minuti_adesso - p_finestra_minuti then
        continue;
      end if;

      insert into interno.notifica_raccolta_inviata (famiglia_id, data, orario) values (v_famiglia.id, v_oggi, v_orario)
        on conflict do nothing;
      if not found then
        continue;
      end if;

      if v_tipi is null then
        v_tipi := interno.raccolta_domani_famiglia(v_famiglia.id, v_oggi);
      end if;
      if array_length(v_tipi, 1) is null then
        continue;
      end if;

      return query
        select v_famiglia.id, ip.dispositivo, ip.endpoint, ip.chiavi, v_tipi, v_orario
          from interno.iscrizione_push ip where ip.famiglia_id = v_famiglia.id;
    end loop;
  end loop;
end $$;

revoke all on function public.notifiche_raccolta_da_inviare(timestamptz, int) from public, anon, authenticated;
grant execute on function public.notifiche_raccolta_da_inviare(timestamptz, int) to service_role;
