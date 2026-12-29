-- Ingredienti aggiunti a un piatto del menu: oltre a togliere (`portata.senza`, per tutti), si può aggiungere
-- un ingrediente che la ricetta non ha («+ 100 g di zucchine»). Vale per quella portata, quel giorno: la ricetta
-- non cambia.
--
--   portata.aggiunte  [{ ingrediente_id, quantita, unita }]   quantità totale per il piatto, non per porzione
--
-- Spesa e casa contano le aggiunte come gli altri ingredienti del piatto: si comprano, si scalano da «Cucinato»
-- e da «Com'è andato il pasto?» (previsto_portata). Una portata confermata o già cucinata non conta più nel
-- fabbisogno, aggiunte comprese. Lo stesso calcolo è nell'app (src/dominio/consumi.ts, `previstoPortata`).
-- Il resto delle funzioni è identico a 20261115001100_senza_ingrediente.sql e 20261115002400_spesa_dopo_cucinato.sql.
-- Un'app vecchia non manda `aggiunte` e non le vede: non serve alzare compatibilita.versione_minima_app.

alter table public.portata add column aggiunte jsonb not null default '[]'::jsonb
  check (jsonb_typeof(aggiunte) = 'array' and jsonb_array_length(aggiunte) <= 20);

-- Ogni voce: un ingrediente del catalogo o della famiglia, una quantità positiva e l'unità dell'ingrediente.
-- Cambiando ricetta, ciò che era aggiunto alla vecchia non vale più per la nuova (come `senza`).
create function interno.controlla_aggiunte() returns trigger
language plpgsql as $$
declare
  v_x jsonb;
  v_unita text;
begin
  if tg_op = 'UPDATE' and new.ricetta_id is distinct from old.ricetta_id and new.aggiunte = old.aggiunte then
    new.aggiunte := '[]'::jsonb;
  end if;
  if new.aggiunte <> '[]'::jsonb and new.ricetta_id is null then
    perform interno.rifiuta('dati_non_validi');
  end if;
  for v_x in select * from jsonb_array_elements(new.aggiunte) loop
    if jsonb_typeof(v_x) <> 'object' or jsonb_typeof(v_x -> 'ingrediente_id') <> 'string'
       or jsonb_typeof(v_x -> 'quantita') <> 'number' or jsonb_typeof(v_x -> 'unita') <> 'string' then
      perform interno.rifiuta('dati_non_validi');
    end if;
    if (v_x ->> 'quantita')::numeric <= 0 then
      perform interno.rifiuta('quantita_non_valida', jsonb_build_object('ingrediente', v_x ->> 'ingrediente_id'));
    end if;
    select unita_base into v_unita from (
      select case dimensione when 'massa' then 'g' when 'volume' then 'ml' else 'pz' end as unita_base
        from public.ingrediente i
       where i.id = v_x ->> 'ingrediente_id' and i.eliminato_il is null
         and (i.famiglia_id is null or i.famiglia_id = new.famiglia_id)) t;
    if v_unita is null then
      perform interno.rifiuta('ingrediente_non_trovato');
    end if;
    if v_x ->> 'unita' <> v_unita then
      perform interno.rifiuta('unita_incompatibile', jsonb_build_object('ingrediente', v_x ->> 'ingrediente_id', 'unita', v_x ->> 'unita'));
    end if;
  end loop;
  return new;
end $$;

create trigger controlla_aggiunte before insert or update of aggiunte, ricetta_id on public.portata
  for each row execute function interno.controlla_aggiunte();

-- ───────────────────────── Comandi ─────────────────────────

create or replace function interno.cmd_aggiungi_portata(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
begin
  if coalesce(d ->> 'origine', 'manuale') not in ('manuale', 'automatica') then
    perform interno.rifiuta('origine_non_ammessa');
  end if;
  if d ? 'senza' and jsonb_typeof(d -> 'senza') <> 'array' then
    perform interno.rifiuta('dati_non_validi');
  end if;
  if d ? 'aggiunte' and jsonb_typeof(d -> 'aggiunte') <> 'array' then
    perform interno.rifiuta('dati_non_validi');
  end if;
  insert into public.portata (id, famiglia_id, data, categoria, ricetta_id, testo, porzioni, origine, ordine, note, senza, aggiunte)
    values ((d ->> 'id')::uuid, p_famiglia, (d ->> 'data')::date, d ->> 'categoria', d ->> 'ricetta_id',
            nullif(btrim(d ->> 'testo'), ''), (d ->> 'porzioni')::numeric, coalesce(d ->> 'origine', 'manuale'),
            coalesce((d ->> 'ordine')::numeric, 0), nullif(btrim(d ->> 'note'), ''), coalesce(d -> 'senza', '[]'::jsonb),
            coalesce(d -> 'aggiunte', '[]'::jsonb));
  return '{}'::jsonb;
end $$;

create or replace function interno.cmd_modifica_portata(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
begin
  if d -> 'campi' ? 'senza' and jsonb_typeof(d -> 'campi' -> 'senza') <> 'array' then
    perform interno.rifiuta('dati_non_validi');
  end if;
  if d -> 'campi' ? 'aggiunte' and jsonb_typeof(d -> 'campi' -> 'aggiunte') <> 'array' then
    perform interno.rifiuta('dati_non_validi');
  end if;
  return interno.aggiorna_campi('portata', (d ->> 'id')::uuid, p_famiglia, (d ->> 'versione_attesa')::integer, d -> 'campi',
    array['data', 'categoria', 'ricetta_id', 'testo', 'porzioni', 'bloccata', 'ordine', 'note', 'senza', 'aggiunte']);
end $$;

-- Ripetere una settimana copia anche le aggiunte ai piatti.
create or replace function interno.cmd_ripeti_portate(p_famiglia uuid, d jsonb, p_utente uuid) returns jsonb
language plpgsql as $$
declare
  v_x jsonb;
  v_copiate integer := 0;
  v_saltate integer := 0;
begin
  if jsonb_array_length(coalesce(d -> 'portate', '[]')) = 0 or jsonb_array_length(d -> 'portate') > 200 then
    perform interno.rifiuta('dati_non_validi');
  end if;
  for v_x in select * from jsonb_array_elements(d -> 'portate') loop
    insert into public.portata (id, famiglia_id, data, categoria, ricetta_id, testo, porzioni, origine, ordine, note, senza, aggiunte)
      select (v_x ->> 'id')::uuid, p_famiglia, (v_x ->> 'data')::date, coalesce(v_x ->> 'categoria', p.categoria), p.ricetta_id,
             p.testo, p.porzioni, 'ripetuta', p.ordine, p.note,
             -- Una persona tolta dalla famiglia nel frattempo non conta più.
             coalesce((select jsonb_agg(s) from jsonb_array_elements(p.senza) s
                        where s ->> 'membro_id' is null or exists (
                          select 1 from public.membro m where m.id::text = s ->> 'membro_id' and m.famiglia_id = p_famiglia
                             and m.eliminato_il is null)), '[]'::jsonb),
             p.aggiunte
        from public.portata p
       where p.id = (v_x ->> 'da')::uuid and p.famiglia_id = p_famiglia and p.eliminato_il is null
         and (p.ricetta_id is null or exists (select 1 from public.ricetta r where r.id = p.ricetta_id and r.eliminato_il is null));
    if found then v_copiate := v_copiate + 1; else v_saltate := v_saltate + 1; end if;
  end loop;
  for v_x in select * from jsonb_array_elements(coalesce(d -> 'eccezioni', '[]')) loop
    insert into public.eccezione_membro (id, famiglia_id, portata_id, membro_id, tipo, ricetta_id, testo, porzioni)
      select (v_x ->> 'id')::uuid, p_famiglia, (v_x ->> 'portata_id')::uuid, e.membro_id, e.tipo, e.ricetta_id, e.testo, e.porzioni
        from public.eccezione_membro e
        join public.membro m on m.id = e.membro_id and m.eliminato_il is null
       where e.id = (v_x ->> 'da')::uuid and e.famiglia_id = p_famiglia and e.eliminato_il is null
         and exists (select 1 from public.portata p where p.id = (v_x ->> 'portata_id')::uuid and p.famiglia_id = p_famiglia)
         and (e.ricetta_id is null or exists (select 1 from public.ricetta r where r.id = e.ricetta_id and r.eliminato_il is null));
  end loop;
  -- Un avanzo copiato insieme al suo piatto resta il suo avanzo; senza il piatto diventa un piatto normale.
  update public.portata c set avanzo_di = (y.e ->> 'id')::uuid
    from jsonb_array_elements(d -> 'portate') x(e)
    join public.portata s on s.id = (x.e ->> 'da')::uuid and s.avanzo_di is not null
    join jsonb_array_elements(d -> 'portate') y(e) on (y.e ->> 'da')::uuid = s.avanzo_di
   where c.id = (x.e ->> 'id')::uuid and c.famiglia_id = p_famiglia and c.avanzo_di is null
     and exists (select 1 from public.portata o where o.id = (y.e ->> 'id')::uuid and o.famiglia_id = p_famiglia
                   and o.eliminato_il is null and o.data < c.data);
  return jsonb_build_object('copiate', v_copiate, 'saltate', v_saltate);
end $$;

-- ───────────────────────── Spesa e casa ─────────────────────────

create or replace function interno.fabbisogno_menu(p_famiglia uuid, p_dal date, p_al date, p_giorni date[] default null)
returns table (ingrediente_id text, unita text, quantita numeric)
language sql stable as $$
  with persone as (
    select id, porzione from public.membro where famiglia_id = p_famiglia and eliminato_il is null and not archiviato
  ), portate as (
    select p.id, p.ricetta_id, p.aggiunte,
      interno.porzioni_portata(p.id) + coalesce((
        select sum(interno.porzioni_portata(a.id)) from public.portata a
         where a.avanzo_di = p.id and a.eliminato_il is null), 0) as porzioni
      from public.portata p
     where p.famiglia_id = p_famiglia and p.eliminato_il is null and p.ricetta_id is not null and p.avanzo_di is null
       and p.data between p_dal and p_al
       and (p_giorni is null or p.data = any (p_giorni))
       and not exists (select 1 from public.conferma_pasto c where c.portata_id = p.id and c.attiva)
       and not exists (select 1 from public.lotto l where l.portata_id = p.id and l.eliminato_il is null)
  ), alternative as (
    select e.ricetta_id, coalesce(e.porzioni, x.porzione) as porzioni
      from public.eccezione_membro e
      join public.portata p on p.id = e.portata_id and p.eliminato_il is null and p.data between p_dal and p_al
       and (p_giorni is null or p.data = any (p_giorni))
      join persone x on x.id = e.membro_id
     where e.famiglia_id = p_famiglia and e.eliminato_il is null and e.tipo = 'alternativa' and e.ricetta_id is not null
       and not exists (select 1 from public.conferma_pasto c where c.portata_id = p.id and c.attiva)
       and not exists (select 1 from public.lotto l where l.portata_id = p.id and l.eliminato_il is null)
  ), piatti as (
    select id as portata_id, ricetta_id, porzioni from portate
    union all select null::uuid, ricetta_id, porzioni from alternative
  ), dal_piatto as (
    select g.ingrediente_id, g.unita,
           g.quantita * pi.porzioni / r.porzioni
             * case when pi.portata_id is null then 1 else interno.quota_senza(pi.portata_id, g.ingrediente_id) end as quantita
      from piatti pi
      join public.ricetta r on r.id = pi.ricetta_id
      join public.ricetta_ingrediente g on g.ricetta_id = r.id and g.eliminato_il is null
      join public.ingrediente i on i.id = g.ingrediente_id
     where pi.porzioni > 0 and not g.qb and not g.opzionale and g.quantita is not null and not i.base
  ), aggiunte as (
    select a ->> 'ingrediente_id' as ingrediente_id, a ->> 'unita' as unita, (a ->> 'quantita')::numeric as quantita
      from portate po cross join lateral jsonb_array_elements(po.aggiunte) a
      join public.ingrediente i on i.id = a ->> 'ingrediente_id'
     where po.porzioni > 0 and not i.base
  )
  select t.ingrediente_id, t.unita, sum(t.quantita)
    from (select * from dal_piatto union all select * from aggiunte) t
   group by t.ingrediente_id, t.unita
$$;

-- Il previsto di una portata (per «Mangiato» e «Cucinato»): il piatto senza ciò che è stato tolto, con ciò che
-- è stato aggiunto.
create or replace function interno.previsto_portata(p_portata uuid)
returns table (ingrediente_id text, unita text, quantita numeric)
language sql stable as $$
  with p as (
    select * from public.portata where id = p_portata and eliminato_il is null
  ), persone as (
    select m.id, m.porzione from public.membro m join p on m.famiglia_id = p.famiglia_id
     where m.eliminato_il is null and not m.archiviato
  ), piatti as (
    select p.id as portata_id, p.ricetta_id,
      interno.porzioni_portata(p.id) + coalesce((
        select sum(interno.porzioni_portata(a.id)) from public.portata a
         where a.avanzo_di = p.id and a.eliminato_il is null), 0) as porzioni
      from p where p.ricetta_id is not null and p.avanzo_di is null
    union all
    select null::uuid, e.ricetta_id, coalesce(e.porzioni, x.porzione)
      from public.eccezione_membro e join p on p.id = e.portata_id join persone x on x.id = e.membro_id
     where e.eliminato_il is null and e.tipo = 'alternativa' and e.ricetta_id is not null
  ), righe as (
    select f.ingrediente_id, f.unita,
           case when pi.portata_id is null then f.quantita
                else trim_scale(round(f.quantita * interno.quota_senza(pi.portata_id, f.ingrediente_id), 1)) end as quantita
      from piatti pi cross join lateral interno.ingredienti_piatto(pi.ricetta_id, pi.porzioni) f
    union all
    select a ->> 'ingrediente_id', a ->> 'unita', (a ->> 'quantita')::numeric
      from p cross join lateral jsonb_array_elements(p.aggiunte) a
      join public.ingrediente i on i.id = a ->> 'ingrediente_id'
     where p.ricetta_id is not null and p.avanzo_di is null and not i.base
  )
  select r.ingrediente_id, r.unita, sum(r.quantita) from righe r where r.quantita > 0
   group by r.ingrediente_id, r.unita
  union all
  select 'ing:avanzo', 'pz', interno.porzioni_portata(p.id) from p where p.avanzo_di is not null and interno.porzioni_portata(p.id) > 0
$$;

revoke all on function interno.controlla_aggiunte(), interno.cmd_aggiungi_portata(uuid, jsonb, uuid),
  interno.cmd_modifica_portata(uuid, jsonb, uuid), interno.cmd_ripeti_portate(uuid, jsonb, uuid),
  interno.fabbisogno_menu(uuid, date, date, date[]), interno.previsto_portata(uuid)
  from public, anon, authenticated;
