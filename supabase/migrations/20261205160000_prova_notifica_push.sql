-- Prova delle notifiche push: dalla pagina Impostazioni, manda subito una notifica a questo dispositivo,
-- senza aspettare l'orario scelto. La funzione (supabase/functions/notifiche-raccolta) distingue la prova
-- (p_dispositivo) dal giro periodico di pg_cron (nessun parametro) e manda un testo fisso, non collegato
-- al calendario della raccolta.
create function public.dispositivo_push_mio(p_dispositivo text)
returns table(endpoint text, chiavi jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  return query
    select ip.endpoint, ip.chiavi from interno.iscrizione_push ip
    where ip.dispositivo = p_dispositivo and interno.sono_membro(ip.famiglia_id);
end $$;

revoke all on function public.dispositivo_push_mio(text) from public, anon;
grant execute on function public.dispositivo_push_mio(text) to authenticated;
