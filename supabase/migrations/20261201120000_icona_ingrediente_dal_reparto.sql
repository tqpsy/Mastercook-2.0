-- L'icona di un ingrediente della famiglia (a differenza di uno di sistema) non si sceglie a mano:
-- finora era sempre 🛒, anche dopo aver corretto il reparto. Da ora l'app gliela assegna da sola
-- com'è giusta per quello, sia creandolo sia correggendo il reparto (lato client, con `modifica_ingrediente`).
--
-- La stessa mappa del reparto in `src/catalogo/catalogo.json`, per la pulizia una tantum qui sotto.
create function interno.emoji_reparto(p_reparto text) returns text
language sql immutable as $$
  select case p_reparto
    when 'frutta_verdura' then '🥬'
    when 'pane_forno' then '🥖'
    when 'gastronomia' then '🧀'
    when 'carne' then '🥩'
    when 'pesce' then '🐟'
    when 'latticini' then '🥛'
    when 'pasta_riso' then '🍝'
    when 'conserve' then '🥫'
    when 'condimenti' then '🫙'
    when 'colazione' then '🍪'
    when 'surgelati' then '🧊'
    when 'bevande' then '🧃'
    when 'casa' then '🧽'
    else '🛒'
  end
$$;

-- Pulizia una tantum: chi ce l'ha già con 🛒 e un reparto diverso da «altro» (che vale comunque 🛒) prende
-- l'icona di quello.
update public.ingrediente set emoji = interno.emoji_reparto(reparto)
 where famiglia_id is not null and emoji = '🛒' and reparto <> 'altro';

revoke all on function interno.emoji_reparto(text) from public, anon, authenticated;
