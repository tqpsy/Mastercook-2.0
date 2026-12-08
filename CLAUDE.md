# CLAUDE.md · Mastercook 2.0

## A cosa serve
PWA in italiano per organizzare i pasti di famiglia attorno al **menu della settimana**: ricette, casa (frigo, freezer, dispensa con lotti e scadenze), lista della spesa calcolata dal menu, scontrini, codici a barre, avanzi e consigli («Antonino»). Online su https://tqpsy.github.io/Mastercook-2.0/. Il vecchio repo `tqpsy/Mastercook` è **solo lettura**: non modificarlo mai.

Stack: TypeScript, React 19 + Vite (nessun router), CSS a mano, Dexie (copia locale + coda comandi), PGlite (famiglia «solo su questo telefono»), Supabase gratuito UE (Postgres, login solo Google), PaddleOCR con onnxruntime-web e tesseract.js di ripiego (scontrini, sul telefono), Gemini con chiave gratuita della famiglia (foto del frigo).

## Cartelle e file principali
- `src/App.tsx`: guscio con le schede Calendario (il menu della settimana, solo da guardare: toccando un giorno si apre a schermo intero, con la pagina Oggi per oggi), Spesa, Casa, Ricette, Scadenze (restano montate con `Activity`: una scheda nascosta non ha effetti attivi) e Impostazioni. `src/config.ts`: solo chiavi pubbliche. `src/stile.css`: tutto lo stile, con le variabili del design «La cucina di Luca».
- `src/dati/`: motore dei dati. `sincronizzatore.ts` (coda comandi ed esiti), `archivio.ts` (Dexie), `anteprima.ts` (vista locale con i comandi in attesa), `lettura.ts` (dopo uno scarico legge solo le righe nuove; tabelle invariate restano gli stessi array), `contesto.tsx` (`useFamiglia`, `useVista`), `menu.ts` (`useDatiMenu`, `descrivi`) e `lotti.ts` (`useLotti`): dati letti da più schermate, `indice.ts` (catalogo), `esportazione.ts`, `migrazione.ts` (import dal vecchio), `tipi.ts`.
- `src/dominio/`: logica pura, test accanto a ogni file. Per esempio `menu.ts`, `proposte.ts`, `antonino.ts`, `piano.ts` (file del piano del nutrizionista), `spesa.ts`, `speso.ts` (quanto si è speso), `livello.ts` (prodotti «a occhio»: pezzi + tanto/metà/poco/sta per finire), `confezioni.ts` (confezioni uguali in una riga «500 g × 2», lotto.confezione), `verifica.ts` (verifica dell'inventario con le foto), `scontrini.ts` (lettura e interfaccia pubblica; i pezzi stanno in `scontrini-geometria.ts` (formato intermedio: righe con coordinate e fiducia da foto, PDF o testo), `scontrini-impaginazione.ts` (a quale nome va ogni prezzo, dalla posizione), `scontrini-righe.ts`, `-testata.ts`, `-prodotti.ts`, `-abbinamenti.ts`, `-tipi.ts`), `importaScontrino.ts` (dallo scontrino letto alle righe proposte e al comando di importazione), `vincoli.ts`/`interpreta.ts`/`crudi.ts` (sicurezza alimentare), `iconeCibo.ts`.
- `src/pagine/`: un file per schermata (`Oggi`, `Menu`, `Spesa` (con `Speso`), `Casa` (con `Verifica`, verifica con le foto), `Ricette`, `Antonino`, `Impostazioni`…). I fogli di Menu e Casa stanno in `pagine/menu/` (riquadri, nuovo piatto, scheda piatto, chi mangia, gesti) e `pagine/casa/` (nuovo lotto, scheda lotto, da completare, scelta foto). Ciò che serve a più schermate sta meglio in `dati/` o `ui/` che dentro un'altra pagina.
- `src/ui/`: componenti riusabili (`Icona`, `IconaCibo` + `disegniCibo.ts`, `Foglio`, `Scanner`, `CampoQuantita` (unità + quante confezioni), `LivelloScorta` (pezzi e livello a occhio), `AggiornaAOcchio`, `ocr.ts` + `paddle.ts` (lettura scontrini)…).
- `src/piattaforma/`: `supabase.ts`, `drive.ts` (solo `drive.file`), `fotoFrigo.ts`, `locale/` (PGlite in un worker).
- `src/catalogo/`: `catalogo.json` (ricette e ingredienti di sistema), `ricette-nuove.json`.
- `supabase/migrations/`: tutta la logica che vale per ogni dispositivo. `supabase/functions/foto-frigo/`: unica Edge Function (foto del frigo, lettura del piano del nutrizionista con Gemini `piano.ts`, e del calendario della raccolta differenziata `raccolta.ts`).
- `tests/db/` (SQL su Postgres vero), `tests/e2e/` (Playwright telefono + tablet), `tests/sync/`. `docs/`: sviluppo, database, formati.

## Convenzioni
- **Italiano ovunque**: nomi di file, funzioni, variabili, testi, commit e PR.
- **Rispondi sempre in italiano** a Luca, in ogni messaggio della conversazione (anche brevi, anche dopo una notifica o un controllo automatico): mai in inglese.
- Le tabelle non si scrivono mai direttamente: solo `public.applica_comando(comando)` con id, così ripetere un comando non fa doppi effetti. Si legge con `scarica_modifiche`. Menu e spesa sono intenzioni, la casa è la somma dei movimenti.
- **Migrazioni**: `AAAAMMGGhhmmss_descrizione.sql` con **versione unica** e successiva all'ultima su `origin/main` (ricontrollare prima di unire: più persone lavorano in parallelo). `src/dati/migrazioni.test.ts` blocca le versioni doppie. Mai modificare o rinominare una migrazione già unita; ogni migrazione ha test in `tests/db/`; se cambia il significato dei comandi alzare `compatibilita.versione_minima_app`.
- **Costo zero**: solo piani gratuiti, niente servizi a pagamento, nessun segreto nel codice (stanno nei segreti di GitHub).
- Dati di funzioni nuove in `famiglia.impostazioni` quando non serve una tabella. Regole di Antonino solo in `REGOLE_BASE`.
- Ricette di sistema nuove: `ricette-nuove.json` → `catalogo.json` → migrazione con `interno.carica_catalogo`; aggiornare il totale in `catalogo.test.ts`.
- CSS: usare le variabili del design; `stile.test.ts` controlla le graffe. Niente prettier (il repo non lo usa).
- Niente dati finti nell'app; ogni nuova dipendenza va documentata in `docs/sviluppo.md`.

## Come si testa
```sh
npm ci
npm run lint && npm run typecheck
npm test            # dominio (funzioni pure)
npm run test:db     # migrazioni + SQL su Postgres 16 (MC_DATABASE_URL, vedi docs/sviluppo.md)
npm run test:e2e    # Playwright, server di prova sulla porta 14400
npm run build
npm run valuta:scontrini   # misura la lettura degli scontrini (corpus in tests/scontrini); `:foto` legge le foto, vedi docs/valutazione-scontrini.md
```
Velocità: `scripts/velocita/` (semina una famiglia sul server di prova, serve una build, misura su un telefono simulato lento; istruzioni in testa ai file).
La CI (`.github/workflows/ci.yml`) esegue gli stessi passi. A ogni push su `main`, `pubblica.yml` applica le migrazioni (Supabase CLI fissata a 2.122.1) e pubblica su GitHub Pages.

## Flusso con git (per risparmiare tempo e token)
- Modifiche piccole e a basso rischio (testo, CSS, pulizia di codice morto, refactor senza cambio di comportamento): `npm run lint && npm run typecheck`, poi commit e push diretti sul branch di sviluppo, senza aprire una PR.
- Modifiche a `src/dominio/` o `src/dati/`: aggiungere `npm test` (dominio, è rapido) prima del push.
- Migrazioni in `supabase/migrations/`, flussi complessi coperti da Playwright, CI/CD o dipendenze: apri una PR e aspetta la CI invece di far girare tutto in locale.
- Il push su `main` resta sempre da confermare esplicitamente con Luca: applica le migrazioni e pubblica subito l'app.
