-- Bug segnalato da Luca l'8/12/2026: carote e concentrato di pomodoro, comprati e letti dallo scontrino, non
-- sparivano dalla lista della spesa. Entravano in casa «da completare» (la misura non si sa ancora: ortaggi al kg,
-- un vasetto senza formato letto sullo scontrino), e per una riga così `acquisto_riga.unita` resta null finché non
-- si scrive la misura in Casa. L'abbinamento alla voce della lista (20261206150000) richiedeva la stessa unità tra
-- riga e voce, ma «null = 'g'» non è mai vero in SQL: solo una voce SENZA unità passava quel confronto, mai una riga
-- SENZA unità. La persona ha comunque comprato quell'alimento, anche se non si sa ancora quanto: la voce si segna
-- acquistata lo stesso; la quantità si completa dopo, in Casa, come sempre.

-- Identico a 20261206150000_voce_tolta_e_scontrino_senza_carrello.sql, con in più: una riga senza unità (da
-- completare) può abbinarsi anche a una voce che ne ha una.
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
       and v.ingrediente_id = any (interno.antenati(v_r.ingrediente_id))
       and (v.unita = v_r.unita or v.unita is null or v_r.unita is null)
       and not exists (select 1 from public.acquisto_riga x where x.voce_id = v.id)
     order by v.ingrediente_id = v_r.ingrediente_id desc, v.stato = 'nel_carrello' desc, v.creato_il, v.id limit 1;
    continue when v_voce is null;
    update public.acquisto_riga set voce_id = v_voce where id = v_r.id;
    update public.voce_spesa set stato = 'acquistata', non_piu_necessaria = false where id = v_voce;
  end loop;
  return v_esito;
end $$;

revoke all on function interno.cmd_importa_scontrino(uuid, jsonb, uuid) from public, anon, authenticated;
