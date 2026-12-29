-- La pizza bianca (solo impasto): una ricetta che ha un impasto collegato come base non ha bisogno di ingredienti
-- propri, perché quelli dell'impasto la riempiono. Prima il controllo «almeno un ingrediente» scattava prima che
-- l'impasto fosse espanso e la rifiutava. Ora, se si imposta una base, il controllo si fa dopo l'espansione.

create or replace function interno.cmd_salva_ricetta_base(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_id text := d ->> 'id';
  v_campi jsonb := coalesce(d -> 'campi', '{}'::jsonb);
  v_x jsonb;
  v_riga text;
  v_cambiati jsonb := '{}'::jsonb;
begin
  if coalesce((d ->> 'nuova')::boolean, false) then
    if v_campi ->> 'derivata_da' is not null and not exists (select 1 from public.ricetta r where r.id = v_campi ->> 'derivata_da'
        and (r.famiglia_id is null or r.famiglia_id = p_famiglia)) then
      perform interno.rifiuta('ricetta_non_trovata');
    end if;
    insert into public.ricetta (id, famiglia_id, titolo, descrizione, categoria, cucina, provenienza, porzioni,
        minuti_preparazione, minuti_cottura, minuti_totali, difficolta, derivata_da, conservazione, mesi,
        allergeni_dichiarati, foto)
      select v_id, p_famiglia, btrim(r.titolo), r.descrizione, r.categoria, coalesce(r.cucina, 'italiana'), r.provenienza,
        r.porzioni, r.minuti_preparazione, r.minuti_cottura, r.minuti_totali, r.difficolta, r.derivata_da,
        r.conservazione, r.mesi, coalesce(r.allergeni_dichiarati, '{}'), r.foto
      from jsonb_populate_record(null::public.ricetta, v_campi) r;
  else
    perform interno.valida_ricetta_famiglia(p_famiglia, v_id);
    if v_campi <> '{}'::jsonb then
      v_cambiati := interno.aggiorna_campi('ricetta', null, p_famiglia, (d ->> 'versione_attesa')::integer, v_campi,
        array['titolo', 'descrizione', 'categoria', 'cucina', 'provenienza', 'porzioni', 'minuti_preparazione',
              'minuti_cottura', 'minuti_totali', 'difficolta', 'conservazione', 'mesi', 'allergeni_dichiarati', 'foto',
              'archiviata'], v_id);
    end if;
  end if;

  -- Ingredienti.
  for v_x in select * from jsonb_array_elements(coalesce(d -> 'ingredienti' -> 'aggiungi', '[]')) loop
    insert into public.ricetta_ingrediente (id, famiglia_id, ricetta_id, ingrediente_id, quantita, unita, qb, opzionale, testo, ordine)
      values ((v_x ->> 'id')::uuid, p_famiglia, v_id, v_x ->> 'ingrediente_id', (v_x ->> 'quantita')::numeric,
        v_x ->> 'unita', coalesce((v_x ->> 'qb')::boolean, false), coalesce((v_x ->> 'opzionale')::boolean, false),
        nullif(btrim(v_x ->> 'testo'), ''), coalesce((v_x ->> 'ordine')::integer, 0));
  end loop;
  for v_x in select * from jsonb_array_elements(coalesce(d -> 'ingredienti' -> 'modifica', '[]')) loop
    if not exists (select 1 from public.ricetta_ingrediente where id = (v_x ->> 'id')::uuid and ricetta_id = v_id) then
      perform interno.rifiuta('non_trovato', jsonb_build_object('riga', v_x ->> 'id'));
    end if;
    perform interno.aggiorna_campi('ricetta_ingrediente', (v_x ->> 'id')::uuid, p_famiglia, (v_x ->> 'versione_attesa')::integer,
      v_x -> 'campi', array['ingrediente_id', 'quantita', 'unita', 'qb', 'opzionale', 'testo', 'ordine']);
  end loop;
  for v_riga in select * from jsonb_array_elements_text(coalesce(d -> 'ingredienti' -> 'rimuovi', '[]')) loop
    update public.ricetta_ingrediente set eliminato_il = now()
     where id = v_riga::uuid and ricetta_id = v_id and famiglia_id = p_famiglia and eliminato_il is null;
  end loop;

  -- Passaggi.
  for v_x in select * from jsonb_array_elements(coalesce(d -> 'passi' -> 'aggiungi', '[]')) loop
    insert into public.ricetta_passo (id, famiglia_id, ricetta_id, ordine, testo)
      values ((v_x ->> 'id')::uuid, p_famiglia, v_id, coalesce((v_x ->> 'ordine')::integer, 0), btrim(v_x ->> 'testo'));
  end loop;
  for v_x in select * from jsonb_array_elements(coalesce(d -> 'passi' -> 'modifica', '[]')) loop
    if not exists (select 1 from public.ricetta_passo where id = (v_x ->> 'id')::uuid and ricetta_id = v_id) then
      perform interno.rifiuta('non_trovato', jsonb_build_object('riga', v_x ->> 'id'));
    end if;
    perform interno.aggiorna_campi('ricetta_passo', (v_x ->> 'id')::uuid, p_famiglia, (v_x ->> 'versione_attesa')::integer,
      v_x -> 'campi', array['testo', 'ordine']);
  end loop;
  for v_riga in select * from jsonb_array_elements_text(coalesce(d -> 'passi' -> 'rimuovi', '[]')) loop
    update public.ricetta_passo set eliminato_il = now()
     where id = v_riga::uuid and ricetta_id = v_id and famiglia_id = p_famiglia and eliminato_il is null;
  end loop;

  -- Una ricetta resta sempre con almeno un ingrediente e un passaggio.
  if jsonb_array_length(coalesce(d -> 'basi' -> 'imposta', '[]')) = 0
     and not exists (select 1 from public.ricetta_ingrediente where ricetta_id = v_id and eliminato_il is null) then
    perform interno.rifiuta('ricetta_senza_ingredienti');
  end if;
  if not exists (select 1 from public.ricetta_passo where ricetta_id = v_id and eliminato_il is null) then
    perform interno.rifiuta('ricetta_senza_passaggi');
  end if;
  return v_cambiati;
end $$;

create or replace function interno.cmd_salva_ricetta(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_id text := d ->> 'id';
  v_esito jsonb;
  v_x jsonb;
  v_base public.ricetta;
  v_dosi numeric;
  v_cambiate boolean := false;
begin
  v_esito := interno.cmd_salva_ricetta_senza_basi(p_famiglia, d, p_utente);

  for v_x in select * from jsonb_array_elements(coalesce(d -> 'basi' -> 'imposta', '[]')) loop
    select * into v_base from public.ricetta r where r.id = v_x ->> 'ricetta_id'
       and (r.famiglia_id is null or r.famiglia_id = p_famiglia) and r.eliminato_il is null;
    v_dosi := (v_x ->> 'dosi')::numeric;
    if v_base.id is null then
      perform interno.rifiuta('ricetta_non_trovata');
    end if;
    if v_base.categoria not in ('base', 'impasto') or v_base.id = v_id
       or exists (select 1 from public.ricetta_ingrediente g where g.ricetta_id = v_base.id and g.da_ricetta_id is not null and g.eliminato_il is null) then
      perform interno.rifiuta('base_non_valida');
    end if;
    if v_dosi is null or v_dosi <= 0 or v_dosi > 20 then
      perform interno.rifiuta('quantita_non_valida');
    end if;
    perform interno.espandi_base(p_famiglia, v_id, v_base.id, v_dosi);
    v_cambiate := true;
  end loop;
  for v_x in select * from jsonb_array_elements(coalesce(d -> 'basi' -> 'rimuovi', '[]')) loop
    perform interno.espandi_base(p_famiglia, v_id, v_x #>> '{}', null);
    v_cambiate := true;
  end loop;

  -- Un solo livello: una ricetta usata come base da altre non può contenere basi.
  if exists (select 1 from public.ricetta_ingrediente g where g.ricetta_id = v_id and g.da_ricetta_id is not null and g.eliminato_il is null)
     and exists (select 1 from public.ricetta_ingrediente g where g.da_ricetta_id = v_id and g.eliminato_il is null) then
    perform interno.rifiuta('base_non_valida');
  end if;
  if v_cambiate then
    update public.ricetta set modificato_il = now() where id = v_id and famiglia_id = p_famiglia;
  end if;
  -- Se questa ricetta è una base usata da altre, le altre si aggiornano.
  perform interno.riespandi_base(v_id);
  -- Con una base impostata il controllo degli ingredienti si fa qui, dopo l'espansione.
  if not exists (select 1 from public.ricetta_ingrediente where ricetta_id = v_id and eliminato_il is null) then
    perform interno.rifiuta('ricetta_senza_ingredienti');
  end if;
  return v_esito;
end $$;

revoke all on function interno.cmd_salva_ricetta_base(uuid, jsonb, uuid), interno.cmd_salva_ricetta(uuid, jsonb, uuid) from public, anon, authenticated;
