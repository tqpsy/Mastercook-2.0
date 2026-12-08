-- Richiesta di Luca dell'8/12/2026: le correzioni fatte a mano sullo scontrino (es. «il latte dell'Iperal viene
-- segnato come Bresaola») si ripetevano scontrino dopo scontrino, perché l'indovina (`suggerisciIngrediente`) non
-- aveva memoria di ciò che una persona aveva già deciso.
--
-- `descrizione_nota`: una riga per famiglia per ogni testo di scontrino già visto, con l'ingrediente che la persona
-- ha confermato («questo testo → questo ingrediente»). La chiave è il testo normalizzato (`chiaveMemoria`, le stesse
-- parole che l'app userebbe per indovinare): non il testo intero, che cambia da uno scontrino all'altro per il
-- formato o il prezzo scritto insieme alla descrizione.
--
-- Si scrive solo quando si importa uno scontrino (ogni riga con un ingrediente, confermato o corretto a mano, nella
-- revisione): non ancora correggendo una riga già importata (`cmd_cambia_ingrediente_riga`), per restare un cambiamento
-- piccolo da rivedere. Si consulta prima di indovinare, e vince sempre: una scelta già fatta dalla persona non si
-- rimette in discussione né dal blocco «non è cibo» né dall'euristica.

create table public.descrizione_nota (
  id uuid primary key,
  famiglia_id uuid not null references public.famiglia (id) on delete cascade,
  chiave text not null check (char_length(chiave) between 1 and 200),
  ingrediente_id text not null references public.ingrediente (id),
  versione integer not null default 1,
  versioni_campi jsonb not null default '{}'::jsonb,
  creato_il timestamptz not null default now(),
  creato_da uuid,
  modificato_il timestamptz not null default now(),
  modificato_da uuid,
  eliminato_il timestamptz,
  seq bigint not null default 0
);
create unique index descrizione_nota_chiave on public.descrizione_nota (famiglia_id, chiave) where eliminato_il is null;
create index descrizione_nota_seq on public.descrizione_nota (famiglia_id, seq);

create trigger timbra before insert or update on public.descrizione_nota for each row execute function interno.timbra();
create trigger controlla_riferimenti before insert or update of ingrediente_id on public.descrizione_nota
  for each row execute function interno.controlla_riferimenti();

alter table public.descrizione_nota enable row level security;
create policy lettura on public.descrizione_nota for select to authenticated using (interno.sono_membro(famiglia_id));
revoke all on public.descrizione_nota from anon, authenticated;
grant select on public.descrizione_nota to authenticated;

-- ───────────────────────── Importazione: ricorda ogni riga con un ingrediente ─────────────────────────

-- Identico a 20261206130000_scontrino_pezzi.sql, con in più: ogni riga nuova con un ingrediente (in casa o da
-- completare) ricorda, per il suo testo, quale ingrediente la persona ha confermato (`nuova.chiave`, facoltativo:
-- un'app vecchia non lo manda e la riga si importa come prima, senza ricordare nulla).
create or replace function interno.cmd_importa_scontrino_base(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_impronta text := interno.impronta_scontrino(d);
  v_esistente uuid;
  v_r jsonb;
  v_nuova jsonb;
  v_acquisto uuid := (d ->> 'acquisto_id')::uuid;
  v_con_acquisto boolean := false;
  v_abbinate integer := 0;
  v_nuove integer := 0;
  v_da_completare integer := 0;
  v_in_casa boolean;
  v_riga public.acquisto_riga;
  v_pezzi integer;
  v_chiave text;
begin
  select id into v_esistente from public.scontrino where famiglia_id = p_famiglia and impronta = v_impronta;
  if v_esistente is not null then
    return jsonb_build_object('gia_importato', v_esistente);
  end if;
  if (d ->> 'data') is null or jsonb_typeof(d -> 'righe') <> 'array' or jsonb_array_length(d -> 'righe') > 300 then
    perform interno.rifiuta('dati_non_validi');
  end if;
  insert into public.scontrino (id, famiglia_id, negozio, data, ora, totale, impronta, testo)
    values ((d ->> 'id')::uuid, p_famiglia, nullif(btrim(d ->> 'negozio'), ''), (d ->> 'data')::date, nullif(d ->> 'ora', ''),
            (d ->> 'totale')::numeric, v_impronta, left(d ->> 'testo', 20000));

  for v_r in select * from jsonb_array_elements(d -> 'righe') loop
    v_nuova := v_r -> 'nuova';
    if v_r ->> 'abbina' is not null then
      select r.* into v_riga from public.acquisto_riga r join public.acquisto a on a.id = r.acquisto_id
       where r.id = (v_r ->> 'abbina')::uuid and r.famiglia_id = p_famiglia and a.stato = 'confermato' for update of r;
      if v_riga.id is null then
        perform interno.rifiuta('riga_non_trovata', jsonb_build_object('riga', v_r ->> 'id'));
      end if;
      if exists (select 1 from public.scontrino_riga where acquisto_riga_id = v_riga.id) then
        perform interno.rifiuta('riga_gia_abbinata', jsonb_build_object('riga', v_r ->> 'id'));
      end if;
      update public.acquisto_riga set prezzo = coalesce((v_r ->> 'prezzo')::numeric, prezzo) where id = v_riga.id;
      update public.acquisto set scontrino_id = (d ->> 'id')::uuid where id = v_riga.acquisto_id and scontrino_id is null;
      v_abbinate := v_abbinate + 1;
    elsif v_nuova is not null then
      if v_acquisto is null then
        perform interno.rifiuta('dati_non_validi', jsonb_build_object('manca', 'acquisto_id'));
      end if;
      if not v_con_acquisto then
        insert into public.acquisto (id, famiglia_id, fonte, data, negozio, scontrino_id)
          values (v_acquisto, p_famiglia, 'scontrino', (d ->> 'data')::date, nullif(btrim(d ->> 'negozio'), ''), (d ->> 'id')::uuid);
        update public.scontrino set acquisto_id = v_acquisto where id = (d ->> 'id')::uuid;
        v_con_acquisto := true;
      end if;
      v_pezzi := nullif(v_nuova ->> 'pezzi', '')::integer;
      if v_pezzi is not null and (v_pezzi < 1 or v_pezzi > 999) then
        perform interno.rifiuta('quantita_non_valida', jsonb_build_object('riga', v_r ->> 'id'));
      end if;
      v_in_casa := v_nuova ->> 'ingrediente_id' is not null and v_nuova ->> 'quantita' is not null;
      if v_in_casa then
        if (v_nuova ->> 'quantita')::numeric <= 0 then
          perform interno.rifiuta('quantita_non_valida', jsonb_build_object('riga', v_r ->> 'id'));
        end if;
        insert into public.lotto (id, famiglia_id, ingrediente_id, nome, unita, luogo, data_acquisto, data_limite, tipo_data,
            fonte_data, calcolata_il, affidabilita, origine)
          values ((v_nuova ->> 'lotto_id')::uuid, p_famiglia, v_nuova ->> 'ingrediente_id', nullif(btrim(v_nuova ->> 'nome'), ''),
            v_nuova ->> 'unita', coalesce(v_nuova ->> 'luogo', 'dispensa'), (d ->> 'data')::date, (v_nuova ->> 'data_limite')::date,
            coalesce(v_nuova ->> 'tipo_data', 'sconosciuta'), v_nuova ->> 'fonte_data', (v_nuova ->> 'calcolata_il')::timestamptz,
            v_nuova ->> 'affidabilita', 'scontrino');
        perform interno.nuovo_movimento(p_famiglia, (v_nuova ->> 'lotto_id')::uuid, (v_nuova ->> 'quantita')::numeric, 'carico', null);
      elsif v_nuova ->> 'ingrediente_id' is not null then
        v_da_completare := v_da_completare + 1;
      end if;
      if v_nuova ->> 'ingrediente_id' is not null then
        v_chiave := nullif(btrim(v_nuova ->> 'chiave'), '');
        if v_chiave is not null then
          insert into public.descrizione_nota (id, famiglia_id, chiave, ingrediente_id)
            values (interno.nuovo_id(p_famiglia, 'descrizione_nota:' || v_chiave), p_famiglia, v_chiave, v_nuova ->> 'ingrediente_id')
            on conflict (famiglia_id, chiave) where eliminato_il is null
            do update set ingrediente_id = excluded.ingrediente_id;
        end if;
      end if;
      insert into public.acquisto_riga (id, famiglia_id, acquisto_id, ingrediente_id, nome, quantita, unita, prezzo, lotto_id, pezzi)
        values ((v_nuova ->> 'id')::uuid, p_famiglia, v_acquisto, v_nuova ->> 'ingrediente_id',
          coalesce(nullif(btrim(v_nuova ->> 'nome'), ''), case when v_nuova ->> 'ingrediente_id' is null then btrim(v_r ->> 'descrizione') end),
          case when v_in_casa then (v_nuova ->> 'quantita')::numeric end,
          case when v_in_casa then v_nuova ->> 'unita' end,
          (v_r ->> 'prezzo')::numeric,
          case when v_in_casa then (v_nuova ->> 'lotto_id')::uuid end,
          case when v_in_casa then null else v_pezzi end)
        returning * into v_riga;
      v_nuove := v_nuove + 1;
    else
      v_riga := null;
    end if;
    insert into public.scontrino_riga (id, famiglia_id, scontrino_id, descrizione, prezzo, acquisto_riga_id)
      values ((v_r ->> 'id')::uuid, p_famiglia, (d ->> 'id')::uuid, left(btrim(v_r ->> 'descrizione'), 120), (v_r ->> 'prezzo')::numeric,
              v_riga.id);
  end loop;
  return jsonb_build_object('abbinate', v_abbinate, 'nuove', v_nuove)
    || case when v_da_completare > 0 then jsonb_build_object('da_completare', v_da_completare) else '{}'::jsonb end;
end $$;

-- ───────────────────────── Scaricare le modifiche ─────────────────────────

-- Identico a 20261115001800_scarico_veloce.sql, con in più la pagina di descrizione_nota.
create or replace function public.scarica_modifiche(p_famiglia uuid, p_dopo bigint, p_limite integer default 500)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_righe jsonb;
  v_limite integer := least(greatest(coalesce(p_limite, 500), 1), 1000);
  v_amministratore boolean := interno.sono_amministratore(p_famiglia);
begin
  if auth.uid() is null or interno.ruolo_in(p_famiglia, auth.uid()) is null then
    return jsonb_build_object('errore', 'non_autorizzato');
  end if;
  -- Privacy: le esigenze degli ospiti si dimenticano appena il pasto è passato.
  perform interno.dimentica_ospiti(p_famiglia);

  with tutte as (
    (select 'famiglia' as tabella, t.seq, to_jsonb(t) as riga from public.famiglia t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'utente_famiglia' as tabella, t.seq, to_jsonb(t) as riga from public.utente_famiglia t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'membro' as tabella, t.seq, to_jsonb(t) as riga from public.membro t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'vincolo_alimentare' as tabella, t.seq, to_jsonb(t) as riga from public.vincolo_alimentare t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'invito' as tabella, t.seq, case when v_amministratore then to_jsonb(t) else to_jsonb(t) - 'codice' end as riga from public.invito t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'ingrediente' as tabella, t.seq, to_jsonb(t) as riga from public.ingrediente t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'ricetta' as tabella, t.seq, to_jsonb(t) as riga from public.ricetta t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'ricetta_ingrediente' as tabella, t.seq, to_jsonb(t) as riga from public.ricetta_ingrediente t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'ricetta_passo' as tabella, t.seq, to_jsonb(t) as riga from public.ricetta_passo t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'lotto' as tabella, t.seq, to_jsonb(t) as riga from public.lotto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'movimento' as tabella, t.seq, to_jsonb(t) as riga from public.movimento t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'categoria_pasto' as tabella, t.seq, to_jsonb(t) as riga from public.categoria_pasto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'portata' as tabella, t.seq, to_jsonb(t) as riga from public.portata t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'eccezione_membro' as tabella, t.seq, to_jsonb(t) as riga from public.eccezione_membro t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'gusto' as tabella, t.seq, to_jsonb(t) as riga from public.gusto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'voce_spesa' as tabella, t.seq, to_jsonb(t) as riga from public.voce_spesa t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'acquisto' as tabella, t.seq, to_jsonb(t) as riga from public.acquisto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'acquisto_riga' as tabella, t.seq, to_jsonb(t) as riga from public.acquisto_riga t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'prodotto' as tabella, t.seq, to_jsonb(t) as riga from public.prodotto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'scontrino' as tabella, t.seq, to_jsonb(t) as riga from public.scontrino t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'scontrino_riga' as tabella, t.seq, to_jsonb(t) as riga from public.scontrino_riga t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'descrizione_nota' as tabella, t.seq, to_jsonb(t) as riga from public.descrizione_nota t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'conferma_pasto' as tabella, t.seq, to_jsonb(t) as riga from public.conferma_pasto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'consumo_riga' as tabella, t.seq, to_jsonb(t) as riga from public.consumo_riga t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'consumo_lotto' as tabella, t.seq, to_jsonb(t) as riga from public.consumo_lotto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'icona_ricetta' as tabella, t.seq, to_jsonb(t) as riga from public.icona_ricetta t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'ricetta_verificata' as tabella, t.seq, to_jsonb(t) as riga from public.ricetta_verificata t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'pasto_fisso' as tabella, t.seq, to_jsonb(t) as riga from public.pasto_fisso t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
    union all
    (select 'ospiti_pasto' as tabella, t.seq, to_jsonb(t) as riga from public.ospiti_pasto t
      where t.famiglia_id = p_famiglia and t.seq > p_dopo order by t.seq limit v_limite + 1)
  ), pagina as (
    select * from tutte order by seq limit v_limite + 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('tabella', tabella, 'seq', seq, 'riga', riga) order by seq), '[]'::jsonb)
    into v_righe from pagina;

  return jsonb_build_object(
    'righe', (select coalesce(jsonb_agg(e), '[]'::jsonb) from (
               select e from jsonb_array_elements(v_righe) with ordinality as x(e, n) where n <= v_limite) s),
    'altre', jsonb_array_length(v_righe) > v_limite);
end $$;

revoke all on function public.scarica_modifiche(uuid, bigint, integer) from public, anon;
grant execute on function public.scarica_modifiche(uuid, bigint, integer) to authenticated;
