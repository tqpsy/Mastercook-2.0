-- Notifiche push: l'iscrizione di un dispositivo (dall'API Push del browser), per mandargli le notifiche
-- della raccolta differenziata anche con l'app chiusa. Non passa dai comandi: è un dato del dispositivo
-- (come il «dispositivo» di src/dati/contesto.ts), non un'intenzione della famiglia da sincronizzare sugli
-- altri telefoni. Una famiglia può avere più dispositivi iscritti; un dispositivo è di una sola famiglia
-- alla volta (su una famiglia nuova, l'iscrizione vecchia si sposta).

create table interno.iscrizione_push (
  dispositivo text primary key,
  famiglia_id uuid not null references public.famiglia (id) on delete cascade,
  endpoint text not null,
  -- Chiavi pubbliche della sottoscrizione push (p256dh, auth): servono a cifrare il messaggio, non sono segrete.
  chiavi jsonb not null,
  creata_il timestamptz not null default now(),
  aggiornata_il timestamptz not null default now()
);
create index iscrizione_push_famiglia_idx on interno.iscrizione_push (famiglia_id);
revoke all on interno.iscrizione_push from public, anon, authenticated;

-- Per l'app: iscrive (o aggiorna) questo dispositivo. Solo chi è della famiglia.
create function public.registra_notifica_push(p_famiglia uuid, p_dispositivo text, p_endpoint text, p_chiavi jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not interno.sono_membro(p_famiglia) then
    raise exception 'non_autorizzato' using errcode = '42501';
  end if;
  if p_dispositivo is null or length(p_dispositivo) = 0 or length(p_dispositivo) > 200
     or p_endpoint is null or length(p_endpoint) = 0 or length(p_endpoint) > 2000
     or coalesce(jsonb_typeof(p_chiavi -> 'p256dh'), '') <> 'string' or coalesce(jsonb_typeof(p_chiavi -> 'auth'), '') <> 'string' then
    raise exception 'dati_non_validi' using errcode = '22023';
  end if;
  insert into interno.iscrizione_push (dispositivo, famiglia_id, endpoint, chiavi)
    values (p_dispositivo, p_famiglia, p_endpoint, p_chiavi)
    on conflict (dispositivo) do update
      set famiglia_id = excluded.famiglia_id, endpoint = excluded.endpoint, chiavi = excluded.chiavi, aggiornata_il = now();
end $$;

-- Per l'app: disiscrive questo dispositivo (si può chiamare anche da chi non è più membro, per pulizia).
create function public.rimuovi_notifica_push(p_dispositivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from interno.iscrizione_push where dispositivo = p_dispositivo and interno.sono_membro(famiglia_id);
end $$;

-- Solo per la funzione sul server: l'iscrizione risulta scaduta (endpoint 404/410) e si toglie.
create function public.rimuovi_iscrizione_push_scaduta(p_dispositivo text) returns void
language sql security definer set search_path = '' as $$
  delete from interno.iscrizione_push where dispositivo = p_dispositivo
$$;

revoke all on function public.registra_notifica_push(uuid, text, text, jsonb), public.rimuovi_notifica_push(text),
  public.rimuovi_iscrizione_push_scaduta(text) from public, anon;
grant execute on function public.registra_notifica_push(uuid, text, text, jsonb), public.rimuovi_notifica_push(text) to authenticated;
grant execute on function public.rimuovi_iscrizione_push_scaduta(text) to service_role;
