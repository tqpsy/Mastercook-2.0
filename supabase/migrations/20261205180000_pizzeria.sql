-- Modalità «pizza fatta in casa» (richiesta di Luca del 5/12/2026): le ricette di pizza intere lasciano
-- il posto a impasti e condimenti separati, scelti nella finestra «Pizzeria» del menu. Due categorie nuove:
-- «impasto» (come le basi, ma per la pizza/focaccia: si possono collegare a un'altra ricetta come le basi)
-- e «condimento» (solo il condimento della pizza, senza impasto: si copia, non si collega).
-- Tolta anche la pizza surgelata dal catalogo (richiesta dello stesso giorno): non la propone più nessuno.
-- `carica_catalogo` non cancella mai righe: va tolta qui. Solo se nessuna famiglia l'ha già usata
-- (lotto, movimento, ricetta propria, spesa, scontrino…), così non si rompe mai un dato vero.
delete from public.ingrediente i where i.id = 'ing:pizza_surgelata' and i.famiglia_id is null
  and not exists (select 1 from public.ingrediente x where x.genitore = i.id)
  and not exists (select 1 from public.ricetta_ingrediente x where x.ingrediente_id = i.id)
  and not exists (select 1 from public.lotto x where x.ingrediente_id = i.id)
  and not exists (select 1 from public.gusto x where x.ingrediente_id = i.id)
  and not exists (select 1 from public.voce_spesa x where x.ingrediente_id = i.id)
  and not exists (select 1 from public.acquisto_riga x where x.ingrediente_id = i.id)
  and not exists (select 1 from public.prodotto x where x.ingrediente_id = i.id)
  and not exists (select 1 from public.consumo_riga x where x.ingrediente_id = i.id)
  and not exists (select 1 from public.consumo_lotto x where x.ingrediente_id = i.id);

alter table public.ricetta drop constraint ricetta_categoria_check;
alter table public.ricetta add constraint ricetta_categoria_check
  check (categoria in ('antipasto', 'primo', 'secondo', 'contorno', 'piatto_unico', 'dolce', 'colazione', 'base', 'impasto', 'condimento'));

-- Un impasto si collega come una base (stesso meccanismo); un condimento no, si copia dentro la ricetta.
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
  return v_esito;
end $$;

revoke all on function interno.cmd_salva_ricetta(uuid, jsonb, uuid) from public, anon, authenticated;

-- Le ricette nate in Mastercook 2.0 che cambiano forma: l'impasto di pizza/focaccia come «impasto»,
-- e i condimenti delle pizze bianche senza più farina/acqua/lievito/sale (quello sta nell'impasto scelto).
select interno.carica_catalogo($catalogo${"ingredienti":[],"ricette":[{"id":"sys:pasta_pizza_focaccia","titolo":"Pasta per pizza / focaccia","categoria":"impasto","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":180,"difficolta":2,"conservazione":null,"mesi":null,"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:farina","quantita":500,"unita":"g","qb":false,"opzionale":false,"testo":"Farina 00"},{"ingrediente_id":"ing:acqua","quantita":320,"unita":"ml","qb":false,"opzionale":false,"testo":"Acqua"},{"ingrediente_id":"ing:lievito_birra","quantita":7,"unita":"g","qb":false,"opzionale":false,"testo":"Lievito di birra"},{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:sale","quantita":10,"unita":"g","qb":false,"opzionale":false,"testo":"Sale"}],"passi":["Sciogli il lievito in parte dell'acqua tiepida.","Metti la farina in una ciotola, aggiungi l'acqua con il lievito e impasta; unisci il resto dell'acqua, l'olio e per ultimo il sale.","Impasta finché ottieni un composto liscio ed elastico, poi lascialo lievitare coperto, in un luogo tiepido, per almeno 2 ore o finché raddoppia.","Stendila nella teglia: più sottile e cotta subito per la pizza, più spessa, con una seconda lievitazione di 30-40 minuti in teglia, per la focaccia."]},{"id":"sys:pizza_salsiccia_patate","titolo":"Pizza bianca salsiccia e patate","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":null,"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:mozzarella","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:salsiccia","quantita":250,"unita":"g","qb":false,"opzionale":false,"testo":"Salsiccia"},{"ingrediente_id":"ing:patata","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Patate"},{"ingrediente_id":"ing:rosmarino","quantita":2,"unita":"g","qb":false,"opzionale":true,"testo":"Rosmarino"}],"passi":["Stendi l'impasto in teglia unta con un filo d'olio.","Sbuccia le patate e tagliale a fettine sottilissime; spella la salsiccia e sbriciolala.","Distribuisci la mozzarella a pezzetti, poi patate e salsiccia; condisci con l'olio rimasto e il rosmarino.","Cuoci in forno a 250 °C per 15–20 minuti, finché le patate sono dorate."]},{"id":"sys:pizza_wurstel_patatine","titolo":"Pizza bianca würstel e patatine","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":null,"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:mozzarella","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:wurstel","quantita":200,"unita":"g","qb":false,"opzionale":false,"testo":"Würstel"},{"ingrediente_id":"ing:patatine_fritte","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Patatine fritte surgelate"}],"passi":["Stendi l'impasto in teglia unta con un filo d'olio.","Cuoci le patatine in forno o in friggitrice ad aria come indicato sulla confezione, ma un paio di minuti in meno.","Distribuisci la mozzarella a pezzetti e i würstel a rondelle, con l'olio rimasto.","Cuoci in forno a 250 °C per 10 minuti, aggiungi le patatine e cuoci altri 5 minuti."]},{"id":"sys:pizza_funghi_salsiccia","titolo":"Pizza bianca funghi e salsiccia","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":null,"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:mozzarella","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:funghi","quantita":250,"unita":"g","qb":false,"opzionale":false,"testo":"Funghi champignon"},{"ingrediente_id":"ing:salsiccia","quantita":250,"unita":"g","qb":false,"opzionale":false,"testo":"Salsiccia"},{"ingrediente_id":"ing:prezzemolo","quantita":5,"unita":"g","qb":false,"opzionale":true,"testo":"Prezzemolo"}],"passi":["Stendi l'impasto in teglia unta con un filo d'olio.","Pulisci i funghi e tagliali a fettine; spella la salsiccia e sbriciolala.","Distribuisci la mozzarella a pezzetti, poi funghi e salsiccia, con l'olio rimasto.","Cuoci in forno a 250 °C per 15 minuti e completa con il prezzemolo tritato."]},{"id":"sys:pizza_zucchine","titolo":"Pizza bianca con le zucchine","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":[5,6,7,8,9],"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:mozzarella","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:zucchina","quantita":400,"unita":"g","qb":false,"opzionale":false,"testo":"Zucchine"},{"ingrediente_id":"ing:parmigiano","quantita":30,"unita":"g","qb":false,"opzionale":false,"testo":"Parmigiano Reggiano"}],"passi":["Stendi l'impasto in teglia unta con un filo d'olio.","Lava le zucchine e tagliale a rondelle sottili.","Distribuisci la mozzarella a pezzetti e le zucchine, con l'olio rimasto e il parmigiano grattugiato.","Cuoci in forno a 250 °C per 15 minuti."]},{"id":"sys:pizza_zucchine_salsiccia","titolo":"Pizza bianca zucchine e salsiccia","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":[5,6,7,8,9],"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:mozzarella","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:zucchina","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Zucchine"},{"ingrediente_id":"ing:salsiccia","quantita":250,"unita":"g","qb":false,"opzionale":false,"testo":"Salsiccia"}],"passi":["Stendi l'impasto in teglia unta con un filo d'olio.","Lava le zucchine e tagliale a rondelle sottili; spella la salsiccia e sbriciolala.","Distribuisci la mozzarella a pezzetti, poi zucchine e salsiccia, con l'olio rimasto.","Cuoci in forno a 250 °C per 15 minuti."]},{"id":"sys:pizza_zucchine_funghi","titolo":"Pizza bianca zucchine e funghi","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":[5,6,7,8,9],"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:mozzarella","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:zucchina","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Zucchine"},{"ingrediente_id":"ing:funghi","quantita":200,"unita":"g","qb":false,"opzionale":false,"testo":"Funghi champignon"}],"passi":["Stendi l'impasto in teglia unta con un filo d'olio.","Lava le zucchine e tagliale a rondelle sottili; pulisci i funghi e tagliali a fettine.","Distribuisci la mozzarella a pezzetti, poi zucchine e funghi, con l'olio rimasto.","Cuoci in forno a 250 °C per 15 minuti."]},{"id":"sys:pizza_zucca_salsiccia","titolo":"Pizza bianca zucca e salsiccia","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":[9,10,11,12,1],"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:olio_evo","quantita":20,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:mozzarella","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:zucca","quantita":400,"unita":"g","qb":false,"opzionale":false,"testo":"Zucca"},{"ingrediente_id":"ing:salsiccia","quantita":250,"unita":"g","qb":false,"opzionale":false,"testo":"Salsiccia"},{"ingrediente_id":"ing:rosmarino","quantita":2,"unita":"g","qb":false,"opzionale":true,"testo":"Rosmarino"}],"passi":["Stendi l'impasto in teglia unta con un filo d'olio.","Sbuccia la zucca, tagliala a fettine sottili; spella la salsiccia e sbriciolala.","Distribuisci la mozzarella a pezzetti, poi zucca e salsiccia; condisci con l'olio rimasto e il rosmarino.","Cuoci in forno a 250 °C per 15–20 minuti, finché la zucca è morbida."]}]}$catalogo$::jsonb);

-- La margherita non è nata in Mastercook 2.0 (veniva dal vecchio Mastercook): stesso aggiornamento, fuori dal tracciamento sopra.
select interno.carica_catalogo($fix${"ingredienti":[],"ricette":[{"id":"sys:pizza_margherita","titolo":"Pizza margherita fatta in casa","categoria":"condimento","cucina":"italiana","provenienza":null,"porzioni":4,"minuti_totali":20,"difficolta":1,"conservazione":null,"mesi":null,"allergeni_dichiarati":[],"ingredienti":[{"ingrediente_id":"ing:passata","quantita":300,"unita":"g","qb":false,"opzionale":false,"testo":"Passata di pomodoro"},{"ingrediente_id":"ing:mozzarella","quantita":250,"unita":"g","qb":false,"opzionale":false,"testo":"Mozzarella"},{"ingrediente_id":"ing:olio_evo","quantita":15,"unita":"ml","qb":false,"opzionale":false,"testo":"Olio extravergine d'oliva"},{"ingrediente_id":"ing:basilico","quantita":5,"unita":"g","qb":false,"opzionale":true,"testo":"Basilico"}],"passi":["Stendi l'impasto in teglia e condisci con la passata di pomodoro.","Cuoci in forno molto caldo (250 °C) per 10 minuti.","Aggiungi la mozzarella e l'olio, cuoci altri 5–7 minuti e completa con il basilico."]}]}$fix$::jsonb);
