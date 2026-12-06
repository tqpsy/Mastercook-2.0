-- Due correzioni nella lista della spesa (segnalate da Luca il 6/12/2026), nessuna cambia la forma dei comandi:
-- non serve alzare compatibilita.versione_minima_app.
--
-- 1) Una voce derivata dal menu, tolta a mano dalla lista («Togli dalla lista»), torna sempre: ogni volta che la
--    lista si ricalcola (si apre la schermata Spesa, o si preme «Aggiorna dal menu») e il menu la richiede ancora,
--    interno.cmd_ricalcola_spesa non trovava nessuna voce «da_acquistare» per quell'ingrediente e ne creava una
--    nuova. Ora, se esiste già una voce derivata «rimossa» per lo stesso ingrediente e unità, resta tolta: è una
--    scelta della persona, diversa dal menu che non la richiede più (quella si gestisce da sé, sopra).
--
-- 2) Importando uno scontrino, la voce della lista corrispondente si segna «acquistata» solo se era già stata
--    messa «nel carrello» nell'app prima di fotografare lo scontrino. Chi fa la spesa senza spuntare niente
--    nell'app (il caso comune: lo scontrino si fotografa dopo, a casa) non vedeva mai sparire le voci dalla
--    lista. Ora l'abbinamento guarda anche le voci ancora «da comprare», non solo quelle nel carrello;
--    tra le due, a parità di ingrediente, vince quella nel carrello (spuntata apposta durante la spesa).

create or replace function interno.cmd_ricalcola_spesa(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_dal date := (d ->> 'dal')::date;
  v_al date := (d ->> 'al')::date;
  v_bisogno record;
  v_lotto record;
  v_usato jsonb := '{}'::jsonb;
  v_resta numeric;
  v_prendo numeric;
  v_in_arrivo numeric;
  v_peso_pz numeric;
  v_chiavi text[] := '{}';
  v_nuove integer := 0;
  v_aggiornate integer := 0;
  v_tolte integer := 0;
  v_voce public.voce_spesa;
  v_giorni date[];
begin
  -- Giorni scelti (facoltativi): solo i piatti di quei giorni, tutti dentro il periodo.
  if jsonb_typeof(d -> 'giorni') = 'array' then
    select coalesce(array_agg(distinct x::date order by x::date), '{}') into v_giorni from jsonb_array_elements_text(d -> 'giorni') x;
  end if;
  if v_dal is null or v_al is null or v_al < v_dal or v_al - v_dal > 31 then
    perform interno.rifiuta('periodo_non_valido');
  end if;
  if v_giorni is not null and (cardinality(v_giorni) = 0 or v_giorni[1] < v_dal or v_giorni[cardinality(v_giorni)] > v_al) then
    perform interno.rifiuta('periodo_non_valido');
  end if;
  -- La scelta vale per tutta la famiglia: chi apre la lista dopo ritrova gli stessi giorni.
  update public.famiglia
     set impostazioni = case when v_giorni is null then impostazioni - 'spesa_giorni'
                             else impostazioni || jsonb_build_object('spesa_giorni', to_jsonb(v_giorni)) end
   where id = p_famiglia
     and impostazioni -> 'spesa_giorni' is distinct from (case when v_giorni is null then null else to_jsonb(v_giorni) end);

  for v_bisogno in
    select f.ingrediente_id, f.unita, f.quantita, cardinality(interno.antenati(f.ingrediente_id)) as profondita
      from interno.fabbisogno_menu(p_famiglia, v_dal, v_al, v_giorni) f
     where f.quantita > 0
     order by 4 desc, 1
  loop
    v_resta := v_bisogno.quantita;
    -- A occhio: se ce n'è abbastanza, il bisogno è coperto.
    if v_bisogno.unita <> 'pz' and interno.basta_a_occhio(p_famiglia, v_bisogno.ingrediente_id) then
      v_resta := 0;
    end if;
    -- Casa: lotti aperti dello stesso ingrediente o di un suo «figlio», prima quelli che scadono prima.
    for v_lotto in
      select l.id, l.quantita from public.lotto l
       where l.famiglia_id = p_famiglia and l.chiuso_il is null and l.eliminato_il is null and l.quantita > 0
         and l.livello is null and not interno.lotto_scaduto(l.tipo_data, l.data_limite)
         and l.unita = v_bisogno.unita and v_bisogno.ingrediente_id = any (interno.antenati(l.ingrediente_id))
       order by l.data_limite nulls last, l.creato_il
    loop
      exit when v_resta <= 0;
      v_prendo := least(v_resta, v_lotto.quantita - coalesce((v_usato ->> v_lotto.id::text)::numeric, 0));
      if v_prendo > 0 then
        v_usato := v_usato || jsonb_build_object(v_lotto.id::text, coalesce((v_usato ->> v_lotto.id::text)::numeric, 0) + v_prendo);
        v_resta := v_resta - v_prendo;
      end if;
    end loop;

    -- Voci nel carrello di questo ingrediente: servono ancora?
    update public.voce_spesa set non_piu_necessaria = (v_resta <= 0)
     where famiglia_id = p_famiglia and eliminato_il is null and stato = 'nel_carrello' and tipo = 'derivata'
       and ingrediente_id = v_bisogno.ingrediente_id and unita = v_bisogno.unita
       and non_piu_necessaria is distinct from (v_resta <= 0);

    -- Già in arrivo: nel carrello, o in lista a mano.
    select coalesce(sum(coalesce(v.quantita_scelta, v.quantita_richiesta)), 0) into v_in_arrivo
      from public.voce_spesa v
     where v.famiglia_id = p_famiglia and v.eliminato_il is null and v.ingrediente_id = v_bisogno.ingrediente_id
       and v.unita = v_bisogno.unita
       and (v.stato = 'nel_carrello' or (v.stato = 'da_acquistare' and v.tipo = 'manuale'));
    v_resta := v_resta - v_in_arrivo;

    -- La casa ne ha quasi abbastanza: meno di mezzo pezzo che manca (80 g di patate) non si compra.
    if v_resta > 0 and v_resta < v_bisogno.quantita and v_bisogno.unita = 'g' then
      select i.peso_pz into v_peso_pz from public.ingrediente i where i.id = v_bisogno.ingrediente_id;
      if v_peso_pz is not null and v_resta < v_peso_pz / 2 then
        v_resta := 0;
      end if;
    end if;

    if v_resta > 0 then
      -- Tolta apposta dalla lista (non dal menu, gestito sopra): resta tolta anche se il menu la richiede ancora.
      if exists (
        select 1 from public.voce_spesa
         where famiglia_id = p_famiglia and tipo = 'derivata' and stato = 'rimossa' and eliminato_il is null
           and ingrediente_id = v_bisogno.ingrediente_id and unita = v_bisogno.unita
      ) then
        continue;
      end if;
      v_chiavi := v_chiavi || (v_bisogno.ingrediente_id || '|' || v_bisogno.unita);
      v_resta := round(v_resta, 1);
      select * into v_voce from public.voce_spesa
       where famiglia_id = p_famiglia and tipo = 'derivata' and stato = 'da_acquistare' and eliminato_il is null
         and ingrediente_id = v_bisogno.ingrediente_id and unita = v_bisogno.unita for update;
      if v_voce.id is null then
        insert into public.voce_spesa (id, famiglia_id, tipo, ingrediente_id, unita, quantita_richiesta)
          values (interno.nuovo_id(interno.comando_corrente(), v_bisogno.ingrediente_id || '|' || v_bisogno.unita),
                  p_famiglia, 'derivata', v_bisogno.ingrediente_id, v_bisogno.unita, v_resta);
        v_nuove := v_nuove + 1;
      elsif v_voce.quantita_richiesta <> v_resta or v_voce.non_piu_necessaria then
        update public.voce_spesa set quantita_richiesta = v_resta, non_piu_necessaria = false where id = v_voce.id;
        v_aggiornate := v_aggiornate + 1;
      end if;
    end if;
  end loop;

  -- Derivate da comprare che non servono più: se nessuno le ha toccate spariscono, altrimenti restano segnate.
  for v_voce in
    select * from public.voce_spesa
     where famiglia_id = p_famiglia and tipo = 'derivata' and stato = 'da_acquistare' and eliminato_il is null
       and not (ingrediente_id || '|' || unita) = any (v_chiavi)
     for update
  loop
    if v_voce.quantita_scelta is null and v_voce.nota is null then
      update public.voce_spesa set eliminato_il = now() where id = v_voce.id;
    elsif not v_voce.non_piu_necessaria then
      update public.voce_spesa set non_piu_necessaria = true where id = v_voce.id;
    end if;
    v_tolte := v_tolte + 1;
  end loop;
  -- Nel carrello, ingredienti che il menu non chiede più affatto.
  update public.voce_spesa set non_piu_necessaria = true
   where famiglia_id = p_famiglia and tipo = 'derivata' and stato = 'nel_carrello' and eliminato_il is null
     and not non_piu_necessaria
     and not exists (select 1 from interno.fabbisogno_menu(p_famiglia, v_dal, v_al, v_giorni) f
                     where f.ingrediente_id = voce_spesa.ingrediente_id and f.unita = voce_spesa.unita and f.quantita > 0);

  return jsonb_build_object('nuove', v_nuove, 'aggiornate', v_aggiornate, 'non_piu_necessarie', v_tolte);
end $$;

revoke all on function interno.cmd_ricalcola_spesa(uuid, jsonb, uuid) from public, anon, authenticated;

create or replace function interno.cmd_importa_scontrino(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_esistente uuid;
  v_esito jsonb;
  v_r record;
  v_voce uuid;
begin
  -- Con data e totale, lo stesso negozio, giorno, ora e totale è lo stesso scontrino se uno dei due non ha il QR.
  if (d ->> 'data') is not null and (d ->> 'totale') is not null then
    select s.id into v_esistente from public.scontrino s
     where s.famiglia_id = p_famiglia and s.data = (d ->> 'data')::date and s.totale is not null
       and interno.impronta_dati_scontrino(s) = interno.impronta_scontrino(d - 'qr')
       -- Due QR diversi sono due scontrini, anche con gli stessi dati (due caffè lo stesso giorno).
       and not (s.impronta like 'qr:%' and nullif(btrim(d ->> 'qr'), '') is not null)
     limit 1;
    if v_esistente is not null then
      return jsonb_build_object('gia_importato', v_esistente);
    end if;
  end if;

  v_esito := interno.cmd_importa_scontrino_base(p_famiglia, d, p_utente);
  if v_esito ? 'gia_importato' then
    return v_esito;
  end if;

  -- Ciò che lo scontrino ha messo in casa segna acquistata la voce corrispondente: nel carrello (spuntata durante
  -- la spesa), ma anche ancora da comprare, per chi fa la spesa senza spuntare niente nell'app e fotografa lo
  -- scontrino dopo, a casa. A parità di ingrediente vince la voce nel carrello. La conferma del carrello non la
  -- ricarica. Solo per uno scontrino di questi giorni (come l'abbinamento nell'app): uno vecchio non è la spesa di oggi.
  if abs((d ->> 'data')::date - current_date) > 3 then
    return v_esito;
  end if;
  for v_r in
    select r.id, r.ingrediente_id, r.unita from public.acquisto_riga r
     where r.acquisto_id = (d ->> 'acquisto_id')::uuid and r.famiglia_id = p_famiglia
       and r.ingrediente_id is not null and r.voce_id is null
  loop
    select v.id into v_voce from public.voce_spesa v
     where v.famiglia_id = p_famiglia and v.eliminato_il is null and v.stato in ('nel_carrello', 'da_acquistare')
       and v.ingrediente_id = any (interno.antenati(v_r.ingrediente_id)) and (v.unita = v_r.unita or v.unita is null)
       and not exists (select 1 from public.acquisto_riga x where x.voce_id = v.id)
     order by v.ingrediente_id = v_r.ingrediente_id desc, v.stato = 'nel_carrello' desc, v.creato_il, v.id limit 1;
    continue when v_voce is null;
    update public.acquisto_riga set voce_id = v_voce where id = v_r.id;
    update public.voce_spesa set stato = 'acquistata', non_piu_necessaria = false where id = v_voce;
  end loop;
  return v_esito;
end $$;

revoke all on function interno.cmd_importa_scontrino(uuid, jsonb, uuid) from public, anon, authenticated;
