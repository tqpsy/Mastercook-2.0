# Notifiche della raccolta differenziata

La sera prima, agli orari scelti in Impostazioni: cosa portare fuori per il giorno dopo. Arrivano anche con
l'app chiusa (notifiche push vere, non solo quando l'app è aperta).

## Come funziona

1. **Quante e a che ora**: in Impostazioni → Raccolta differenziata → Notifiche push, la famiglia scelge fino
   a 4 orari (`famiglia.impostazioni.notifiche.raccolta.orari`, comando `imposta_notifiche_raccolta`,
   `src/dominio/notificheRaccolta.ts`). Sono orari del fuso italiano (Europe/Rome), estate o inverno che sia.
2. **L'iscrizione del dispositivo**: «Attiva su questo dispositivo» chiede il permesso al browser e iscrive
   il dispositivo all'API Push (`src/piattaforma/notifichePush.ts`), con la chiave pubblica VAPID
   (`VITE_VAPID_CHIAVE_PUBBLICA`). L'iscrizione (endpoint e chiavi del browser, non segrete) si salva in
   `interno.iscrizione_push` tramite `public.registra_notifica_push`: non passa dai comandi, è un dato del
   dispositivo (come `idDispositivo()`), non un'intenzione della famiglia da sincronizzare sugli altri
   telefoni. Un dispositivo ha una sola famiglia iscritta alla volta.
3. **Chi notificare e di cosa**, ogni 10 minuti (workflow «Notifiche raccolta», GitHub Actions):
   - la Edge Function `notifiche-raccolta` chiama `public.notifiche_raccolta_da_inviare`, che per ogni
     famiglia con un orario «in finestra» (10-15 minuti, per tollerare i ritardi del cron) calcola cosa
     portare fuori domani (`interno.raccolta_domani_famiglia`, la stessa logica di `risolviGiorno` e
     `promemoriaRaccolta` in `src/dominio/raccolta.ts`, ma in SQL: deve girare per tutte le famiglie insieme,
     non in un telefono alla volta) e segna subito l'invio (`interno.notifica_raccolta_inviata`), così due
     chiamate vicine non mandano due notifiche;
   - niente da portare fuori domani, o nessun orario in finestra: niente da mandare;
   - per ogni dispositivo iscritto la funzione manda la notifica vera (protocollo Web Push, `npm:web-push`,
     chiave privata VAPID) e toglie le iscrizioni scadute (endpoint 404/410).
4. **Sul dispositivo**: `public/notifiche-sw.js`, importato nel service worker generato (`vite.config.ts`,
   `workbox.importScripts`, perché la strategia `generateSW` non ha un suo modo di ascoltare push), mostra
   la notifica e, al tocco, apre l'app (o la porta in primo piano se è già aperta).

Famiglia «solo su questo telefono»: non ha un server che le mandi notifiche, quindi in Impostazioni la
sezione non appare.

## Le chiavi VAPID

Una coppia di chiavi per firmare i messaggi push (non per famiglia: una per il progetto, come `GEMINI_API_KEY`).

- **La chiave pubblica** non è un segreto: serve solo al browser per iscriversi. Variabile
  `VITE_VAPID_CHIAVE_PUBBLICA` nella build (Settings → Variables → Actions, `VAPID_CHIAVE_PUBBLICA`); senza,
  si usa quella del progetto di Luca.
- **La chiave privata** (`VAPID_CHIAVE_PRIVATA`) e il **soggetto** (`VAPID_SOGGETTO`, un `mailto:` o un
  indirizzo del sito) stanno solo nei segreti di GitHub (Settings → Secrets → Actions) e, da lì, nei segreti
  della funzione su Supabase (`supabase secrets set`, lavoro `funzioni` di `pubblica.yml`): mai nel codice.
  Senza, l'iscrizione funziona ma nessuna notifica arriva (la funzione risponde `non_configurata`).
- Si generano una volta con `npx web-push generate-vapid-keys`, o con qualunque generatore di chiavi VAPID
  (sono solo una coppia di chiavi EC P-256). Se si cambiano, le iscrizioni fatte con la chiave pubblica
  vecchia vanno riattivate (il browser rifiuta il payload firmato con una chiave diversa da quella con cui si
  è iscritto).

## Pubblicazione

Il workflow «Pubblica» (job `funzioni`) pubblica la funzione `notifiche-raccolta` e, se i segreti ci sono, li
copia nei segreti di Supabase (come per `GEMINI_API_KEY`). Il workflow «Notifiche raccolta» la richiama ogni
10 minuti (`workflow_dispatch` per provarla a mano): nessun segreto nuovo, le stesse `SUPABASE_URL`/`SUPABASE_CHIAVE`
della build dell'app.

## Perché non pg_cron

L'alternativa più comune su Supabase è `pg_cron` + `pg_net` dentro al database, ma richiederebbe un segreto
(la chiave di servizio, o l'URL della funzione) scritto in una migrazione — cioè nel codice. Un workflow di
GitHub Actions pianificato arriva allo stesso risultato, gratis, senza nessun segreto nuovo e con i log delle
esecuzioni visibili nella scheda Actions.
