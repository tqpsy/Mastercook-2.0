# Sviluppo

## Requisiti

- Node.js 22
- PostgreSQL 16 per i test del database (in CI è un servizio del workflow)

## Comandi

```sh
npm ci                 # installa le dipendenze
npm run lint           # controllo dello stile
npm run typecheck      # controllo dei tipi
npm test               # test del dominio (funzioni pure)
npm run test:db        # test del database su un Postgres vero
npm run valuta:scontrini        # misura la lettura degli scontrini sul corpus (testi congelati); vedi docs/valutazione-scontrini.md
npm run valuta:scontrini:foto   # lo stesso, leggendo le foto con PaddleOCR in Chromium (lento, a mano)
```

`npm run test:db` crea un database nuovo per ogni file di test, applica
`supabase/tests/supabase-finto.sql` (ruoli, `auth.users` e `auth.uid()` come su Supabase)
e poi tutte le migrazioni in `supabase/migrations/`, e alla fine lo cancella.

L'indirizzo del Postgres si imposta con `MC_DATABASE_URL`
(predefinito: `postgres://postgres@localhost:54329/postgres?host=/tmp/pg`). Per avviarne uno locale:

```sh
initdb -D /tmp/pg/data -U postgres --auth=trust
pg_ctl -D /tmp/pg/data -l /tmp/pg/log -o "-p 54329 -k /tmp/pg" start
```

## Migrazioni

- Un file SQL per migrazione in `supabase/migrations/`, con nome `AAAAMMGGhhmmss_descrizione.sql`.
- Una migrazione già unita a `main` non si modifica: se serve un cambiamento se ne aggiunge una nuova.
- Ogni migrazione ha test in `tests/db/` che la applicano da zero.
- Se una migrazione cambia il significato dei comandi, alza `compatibilita.versione_minima_app`.

## Test dell'interfaccia

`npm run test:e2e` avvia un server di prova (porta 14400, sotto le porte che Linux usa per le connessioni in uscita) e l'app (porta 5173) e prova telefono e tablet.
Se le porte sono occupate: `MC_PORTA_SERVER=54410 MC_PORTA_APP=5183 npm run test:e2e`.

## Versione

`version` in `package.json` parte da `1.0.0`. A ogni pubblicazione su `main` il workflow `pubblica.yml` alza da solo
il numero di patch (`1.0.1` → `1.0.2`, ...) con un commit del robot, e l'app si costruisce da quel commit:
il numero si vede in Impostazioni, accanto a «Aggiorna l'app». **Non alzarlo a mano nelle PR** (andrebbe in conflitto
con quello del robot). Il passaggio a una versione minore o major (`1.1.0`, `2.0.0`, ...) lo decide Luca: si cambia
a mano `version` in un commit su `main` e da lì il robot riparte a contare.

## Librerie caricate solo quando servono

| Libreria | Perché | Cosa scarica |
|---|---|---|
| `onnxruntime-web` 1.22.0 (MIT) + modelli PP-OCR (PaddleOCR, Apache-2.0) | Leggere gli scontrini con PaddleOCR (molto più preciso di Tesseract su foto storte): rilevazione e lettura del testo in WebAssembly, sul telefono. Tesseract resta come ripiego | Alla prima foto, dal sito dell'app: motore (11 MB) e modelli (13 MB, in `public/modelli-ocr/`: `det.onnx`, `rec.onnx` e `caratteri.txt`, presi dal pacchetto PyPI `rapidocr-onnxruntime` 1.2.3, che contiene i modelli PP-OCRv3 convertiti in ONNX). Non sono nella cache iniziale: dopo la prima volta restano in cache (`vite.config.ts`) |
| `pdfjs-dist` 6.5.438 (Apache-2.0) | Leggere il testo di uno scontrino digitale salvato come PDF, sul telefono (il file non esce dal dispositivo). Si usa la versione `legacy/`: quella normale chiede funzioni del browser troppo nuove (`Promise.try`, `Map.getOrInsertComputed`) e sui telefoni non aggiornatissimi non legge nessun PDF. Si usa anche per il calendario della raccolta differenziata (`src/ui/raccoltaPdf.ts`): molti PDF dei comuni sono disegnati a vettori, con ogni giorno colorato davvero — si campiona il colore vero con un canvas, invece di descriverlo a Gemini; solo se il PDF non ha questa forma (una foto, una scansione) si torna a Gemini | Solo la prima volta che si carica un PDF: il motore (circa 1 MB, `pdf.worker`) dal sito dell'app; non è nella cache iniziale, dopo la prima volta resta in cache (`vite.config.ts`) |
| `tesseract.js` 7.0.0 | Leggere il testo della foto di uno scontrino, sul telefono | Alla prima foto: motore e vocabolario italiano da cdn.jsdelivr.net (solo download, la foto non esce dal dispositivo) |
| `barcode-detector` 3.2.3 | Leggere codici a barre e QR dove il browser non lo sa fare (Safari su iPhone) | Al primo uso: il lettore ZXing in WebAssembly da cdn.jsdelivr.net |
| `@electric-sql/pglite` 0.5.10 (Apache-2.0) | Le famiglie «solo su questo telefono»: lo stesso Postgres del server, con le stesse migrazioni, nel browser | Alla prima famiglia locale: circa 17 MB (5 MB compressi) dal sito dell'app, poi in cache; chi usa il server non lo scarica |
| `web-push` 3.6.7 (MIT), solo nella Edge Function `notifiche-raccolta` (`npm:web-push`, Deno) | Mandare le notifiche push della raccolta differenziata (protocollo Web Push, firma VAPID): non gira nel telefono, non è una dipendenza di `package.json` | Niente: la funzione gira sul server di Supabase |

Open Food Facts (world.openfoodfacts.org, gratuito e senza account) riceve solo il numero di un codice a barre
che la famiglia non conosce ancora; se non risponde in 5 secondi si sceglie a mano.
