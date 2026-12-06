-- Correggere un errore trovato dopo, non solo mentre si importa lo scontrino (richiesta di Luca del 06/12/2026,
-- dopo aver trovato dei sacchi dell'immondizia segnati in casa come latte di avena): finché l'errore stava solo
-- nella revisione dello scontrino si poteva segnare «non è cibo» o «ignora», ma un lotto già nato per errore non
-- si poteva più né eliminare né segnare come non alimento da nessuna parte.
--
-- `elimina_lotto`: un lotto (qualunque la sua origine: a mano, da scontrino, da foto del frigo) non è mai stato
-- davvero un alimento, o è stato inserito per errore: esce dalla casa per sempre, non solo si corregge a zero.
-- Se nasce da uno scontrino, la riga dell'acquisto torna «non un alimento», come se non fosse mai stata abbinata.
--
-- `segna_riga_non_alimento`: la riga ha ancora l'alimento sbagliato ma la quantità non è stata ancora scritta
-- (niente lotto): si segna direttamente senza passare da Casa.

-- { id: acquisto_riga_id, ingrediente_visto? }
-- `ingrediente_visto` è l'alimento che chi corregge vedeva: se nel frattempo è cambiato (anche da un altro telefono)
-- è un conflitto.
create function interno.cmd_segna_riga_non_alimento(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_riga public.acquisto_riga;
  v_acquisto public.acquisto;
  v_quantita numeric;
begin
  select * into v_riga from public.acquisto_riga
   where id = (d ->> 'id')::uuid and famiglia_id = p_famiglia and eliminato_il is null for update;
  if v_riga.id is null then
    perform interno.rifiuta('non_trovato');
  end if;
  select * into v_acquisto from public.acquisto where id = v_riga.acquisto_id;
  if v_acquisto.stato = 'annullato' then
    perform interno.rifiuta('acquisto_annullato');
  end if;
  if v_riga.ingrediente_id is null then
    -- Già segnata così (anche da un altro telefono): niente da fare.
    return '{}'::jsonb;
  end if;
  if d ? 'ingrediente_visto' and v_riga.ingrediente_id is distinct from nullif(d ->> 'ingrediente_visto', '') then
    perform interno.conflitto(jsonb_build_object('motivo', 'ingrediente_cambiato', 'valore_attuale', v_riga.ingrediente_id,
      'modificato_da', v_riga.modificato_da));
  end if;
  if v_riga.lotto_id is not null then
    select quantita into v_quantita from public.lotto where id = v_riga.lotto_id and famiglia_id = p_famiglia for update;
    if v_quantita > 0 then
      perform interno.nuovo_movimento(p_famiglia, v_riga.lotto_id, -v_quantita, 'annullo', 'non è un alimento');
    end if;
    update public.lotto set eliminato_il = now() where id = v_riga.lotto_id;
  end if;
  -- Senza ingrediente la riga deve avere un nome (vincolo «riga_coerente»): quello letto sullo scontrino,
  -- o se non c'è (un acquisto senza scontrino) il nome dell'alimento che si era segnato per errore.
  update public.acquisto_riga set ingrediente_id = null, quantita = null, unita = null, lotto_id = null,
      nome = coalesce(nome, (select descrizione from public.scontrino_riga where acquisto_riga_id = v_riga.id limit 1),
        (select nome from public.ingrediente where id = v_riga.ingrediente_id))
   where id = v_riga.id;
  return jsonb_build_object('prima', v_riga.ingrediente_id);
end $$;

-- { lotto_id, quantita_vista }  → '{}'
-- `quantita_vista` è la quantità che chi elimina vedeva: se nel frattempo è cambiata (anche da un altro telefono)
-- è un conflitto, come per `correggi_lotto`.
create function interno.cmd_elimina_lotto(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_lotto public.lotto := interno.lotto_della_famiglia(p_famiglia, (d ->> 'lotto_id')::uuid);
  v_vista numeric := (d ->> 'quantita_vista')::numeric;
begin
  if v_lotto.eliminato_il is not null then
    -- Già eliminato (anche da un altro telefono): niente da fare.
    return '{}'::jsonb;
  end if;
  if v_vista is null then
    perform interno.rifiuta('quantita_non_valida');
  end if;
  if v_lotto.quantita <> v_vista then
    perform interno.conflitto(jsonb_build_object('motivo', 'quantita_cambiata', 'valore_attuale', v_lotto.quantita,
      'modificato_da', v_lotto.modificato_da));
  end if;
  if v_lotto.quantita > 0 then
    perform interno.nuovo_movimento(p_famiglia, v_lotto.id, -v_lotto.quantita, 'annullo', 'eliminato: non era un alimento');
  end if;
  update public.lotto set eliminato_il = now() where id = v_lotto.id;
  -- Se nasceva da uno scontrino, la riga torna «non un alimento»: non resta un acquisto fantasma di qualcosa che non c'era.
  -- Senza ingrediente la riga deve avere un nome (vincolo «riga_coerente»): quello letto sullo scontrino, o il nome
  -- dell'alimento sbagliato se l'acquisto non ha uno scontrino.
  update public.acquisto_riga as r set ingrediente_id = null, quantita = null, unita = null, lotto_id = null,
      nome = coalesce(r.nome, (select descrizione from public.scontrino_riga where acquisto_riga_id = r.id limit 1),
        (select nome from public.ingrediente where id = r.ingrediente_id))
   where r.lotto_id = v_lotto.id and r.eliminato_il is null;
  return '{}'::jsonb;
end $$;

revoke all on function interno.cmd_segna_riga_non_alimento(uuid, jsonb, uuid), interno.cmd_elimina_lotto(uuid, jsonb, uuid)
  from public, anon, authenticated;

insert into interno.tipo_comando (tipo, funzione) values
  ('segna_riga_non_alimento', 'cmd_segna_riga_non_alimento'),
  ('elimina_lotto', 'cmd_elimina_lotto');
