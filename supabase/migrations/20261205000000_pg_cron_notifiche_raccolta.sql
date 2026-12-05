-- Il workflow di GitHub Actions che richiama la funzione «notifiche-raccolta» ogni 10 minuti
-- (.github/workflows/notifiche-raccolta.yml) si è rivelato troppo irregolare: le esecuzioni programmate di
-- GitHub hanno la priorità più bassa e possono saltare per ore, mancando quasi sempre la finestra di 15 minuti
-- attorno all'orario scelto in Impostazioni. pg_cron, dentro al database, è molto più puntuale (ogni minuto).
-- Non serve nessun segreto nuovo nella migrazione: l'indirizzo del progetto e la chiave pubblica usati qui sono
-- gli stessi, non segreti, già nel codice dell'app (src/config.ts) e nel workflow stesso.
do $$
begin
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  perform cron.schedule(
    'mastercook-notifiche-raccolta',
    '* * * * *',
    $sql$
      select net.http_post(
        url := 'https://mxotaznwiuysvwswbrrs.supabase.co/functions/v1/notifiche-raccolta',
        headers := '{"apikey": "sb_publishable_h6O3wJJvEUMACnNjc1r2Ww_EuS4vKG0", "content-type": "application/json"}'::jsonb
      )
    $sql$
  );
exception when others then
  raise notice 'pg_cron/pg_net non disponibili: le notifiche della raccolta restano al workflow di GitHub Actions';
end $$;
