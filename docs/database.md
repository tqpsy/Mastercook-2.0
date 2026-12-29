# Database

Fonte unica dei dati condivisi: Postgres su Supabase. Progetto completo in `docs/fase-0/`.

## Regole

- Le tabelle si **leggono** con le regole per riga: ognuno vede solo le famiglie di cui fa parte.
- Le tabelle **non si scrivono** mai direttamente. Ogni modifica è un comando applicato da
  `public.applica_comando(comando)` (o `public.entra_con_invito(comando)` per entrare con un invito).
- Ogni riga condivisa ha `versione`, `versioni_campi` (versione in cui ogni campo è cambiato l'ultima volta),
  `creato_il/da`, `modificato_il/da`, `eliminato_il` (cancellazione logica) e `seq` (ordine delle modifiche).

## Forma di un comando

```json
{
  "id": "uuid scelto dal dispositivo, uguale in ogni ritentativo",
  "famiglia_id": "uuid",
  "tipo": "aggiungi_membro",
  "dati": { "id": "uuid", "nome": "Sara" },
  "versione_app": 1,
  "dispositivo": "tablet-cucina"
}
```

## Esiti

- `applicato`: scritto. Con `ripetuto: true` se lo stesso id era già stato applicato: nessun nuovo effetto.
- `conflitto`: qualcun altro ha cambiato la stessa cosa; `dettaglio` dice cosa e il valore attuale. Nulla è scritto.
- `rifiutato`: dati o stato non validi (`dettaglio.motivo`). Nulla è scritto.
  Con `transitorio: true` (`non_autenticato`, `app_da_aggiornare`) il comando non è registrato
  e si può ripresentare con lo stesso id quando la causa è risolta.

Conflitti e rifiuti non transitori sono registrati: ripresentare lo stesso id restituisce lo stesso esito.

## Modifiche per campi

I comandi `modifica_*` portano `versione_attesa` (la versione della riga vista dal dispositivo) e `campi`.
Per ogni campo: se il valore è già quello, niente; se nessuno l'ha cambiato dopo `versione_attesa`, si scrive;
altrimenti è un conflitto e non si scrive nulla. Campi diversi cambiati da due dispositivi si uniscono.

## Comandi della Fase 1

| Tipo | Dati | Chi |
|---|---|---|
| `crea_famiglia` | `nome`, `membro: {id, nome, emoji}` | chiunque abbia fatto l'accesso |
| `modifica_famiglia` | `versione_attesa`, `campi: {nome, impostazioni}` | amministratore |
| `aggiungi_membro` | `id`, `nome`, `emoji`, `porzione`, `note` | membro |
| `modifica_membro` | `id`, `versione_attesa`, `campi: {nome, emoji, porzione, note, archiviato}` | membro |
| `aggiungi_vincolo` | `id`, `membro_id`, `tipo`, `oggetto`, `severita`, `fonte`, `testo` | membro |
| `rimuovi_vincolo` | `id` | membro |
| `crea_invito` | `id`, `giorni` (1–30), `usi_massimi` (1–20) → `codice` | amministratore |
| `revoca_invito` | `id` | amministratore |
| `rimuovi_accesso` | `id` di `utente_famiglia` | amministratore (non l'ultimo) |
| `elimina_famiglia` | `nome` (riscritto come conferma) → cancella tutta la famiglia a cascata (Fase 7) | amministratore |
| `entra_con_invito` | `codice`, `membro: {id, nome, emoji}` (via `entra_con_invito`) | chi ha il codice |

## Comandi della Fase 2: ricette e casa

I comandi sono registrati in `interno.tipo_comando` (tipo → funzione); tutti richiedono di essere membri.

| Tipo | Dati |
|---|---|
| `crea_ingrediente` | `id`, `nome`, `dimensione` (massa/volume/pezzi), `reparto`, `allergeni`, `allergeni_noti`, `emoji` |
| `modifica_ingrediente` | `id`, `versione_attesa`, `campi` |
| `salva_ricetta` | `id`, `nuova?`, `versione_attesa?`, `campi`, `ingredienti` e `passi` come `{aggiungi, modifica: [{id, versione_attesa, campi}], rimuovi}`; `basi?` come `{imposta: [{ricetta_id, dosi}], rimuovi: [id]}` per collegare una base (categoria `base` o `impasto`): le sue righe si copiano moltiplicate per le dosi, con `da_ricetta_id` |
| `elimina_ricetta` | `id` |
| `aggiungi_lotto` | `id`, `ingrediente_id`, `quantita`, `unita`, `luogo`, date (vedi sotto), `nome`, `note`, `posto?` (parte del frigo: r1…, c1…, s1…, f1…; ignorato in dispensa), `codice_a_barre?` (se scansionato: quale scheda di Open Food Facts gli corrisponde, per la pagina Statistiche) |
| `scarica_lotto` | `lotto_id`, `quantita`, `causale` (consumo/spreco/scaduto) |
| `correggi_lotto` | `lotto_id`, `quantita_vista`, `quantita_nuova` (conflitto `quantita_cambiata` se nel frattempo è cambiata) |
| `sposta_lotto` | `lotto_id`, `luogo`, `quantita?` + `nuovo_id?` (spostamento parziale), `stima?` |
| `modifica_lotto` | `id`, `versione_attesa`, `campi` (nome, note, date, posto, confezione) |
| `elimina_lotto` | `lotto_id`, `quantita_vista` (conflitto `quantita_cambiata` se nel frattempo è cambiata) → `{}`. Un lotto nato per errore (a mano, da scontrino o da foto del frigo): esce dalla casa per sempre (`eliminato_il`), non solo si corregge a zero. Se nasceva da uno scontrino la riga dell'acquisto torna «non un alimento» (vedi `segna_riga_non_alimento`). Ripetuto su un lotto già eliminato: niente da fare |
| `imposta_frigo` | `frigo` (oggetto di src/dominio/frigo.ts, al più 1000 caratteri) o `null` per toglierlo: va in `famiglia.impostazioni.frigo` |
| `imposta_zone_verifica` | `zone` (1–20 `{id, nome, luogo, posti?}`) o `null` per tornare a quelle del frigo: va in `famiglia.impostazioni.verifica.zone` |
| `imposta_raccolta` | `raccolta` (`{regole, eccezioni, zone, zonaScelta?}`, src/dominio/raccolta.ts: regole settimanali/a settimane alterne/mensili, eccezioni salta/sposta/aggiungi per le festività) o `null` per toglierla: va in `famiglia.impostazioni.raccolta` |
| `imposta_inizio_statistiche` | `quando` (ISO, data/ora da cui contano spreco, spesa e fedeltà al menu nella pagina Statistiche) o `null` per contare da sempre: va in `famiglia.impostazioni.statistiche_da` |
| `verifica_inventario` | `data?`, `zone` (fotografate), `operazioni` (`quantita` {lotto_id, quantita} · `aggiungi` {id, ingrediente_id, quantita, unita, luogo, posto, date} con origine `foto` · `presente`/`non_verificabile` {lotto_id}; `quantita` e `presente` anche con `posto` se spostato), `impara` {alias, errori, posizioni}: solo ciò che la persona ha confermato; nota in cronologia «Verifica con foto: da X a Y». Vedi docs/foto-frigo.md |

Confezioni uguali: ogni comando che crea un lotto (`aggiungi_lotto`, `conferma_acquisto`, `importa_scontrino`, `completa_riga_acquisto`, `verifica_inventario`) accetta `confezione` accanto all'id del lotto: quanto contiene una confezione, nell'unità del lotto (2 × 500 g = `quantita` 1000, `confezione` 500). La quantità resta il totale; l'app mostra «500 g × 2». Un trigger la legge dal comando in corso; una parte spostata tiene quella del lotto di partenza; i lotti a occhio non ne hanno.

Regole principali, tutte nel database e coperte da test (`tests/db/ricette.test.ts`, `tests/db/casa.test.ts`):

- **Catalogo di sistema** (id `ing:…`, `sys:…`, `famiglia_id` nullo): uguale a `src/catalogo/catalogo.json`,
  leggibile da tutti, non modificabile dall'app (`ricetta_di_sistema`). Per cambiarlo si crea «la mia versione».
- **Quantità** sempre in unità base (g, ml, pz) e coerenti con la dimensione dell'ingrediente
  (`unita_incompatibile`: «10 g di uova» non si salva). «q.b.» è `quantita` nulla con `qb = true`, mai un numero inventato.
- **Ricette per righe**: ingredienti e passaggi hanno ciascuno la loro versione; due persone che cambiano righe diverse
  non vanno in conflitto. Una ricetta ha sempre almeno un ingrediente e un passaggio.
- **Lotti e movimenti**: la quantità di un lotto è la somma dei suoi movimenti, aggiornata dal database; i movimenti
  non si modificano (`movimento_immutabile`) e hanno un id derivato dal comando, quindi un comando ripetuto non scala
  due volte. Sotto zero non si va (`quantita_insufficiente`); a zero il lotto si chiude.
- **Date** (`data_coerente`): `scadenza` e `tmc` vengono dalla confezione o dall'utente; `stimata` solo dall'app,
  con `calcolata_il`; `sconosciuta` senza data. Una data della confezione non viene mai sostituita da una stima
  (`data_confezione_protetta`). Le regole di stima sono indicative: vedi `src/dominio/scadenze.ts`.
- Un lotto si aggiunge solo a mano (`origine = manuale`) in questa fase: acquisti, scontrini e foto arrivano dopo.

## Comandi della Fase 3: menu della settimana

Migrazione `20261029000000_menu.sql`. Tabelle `categoria_pasto`, `portata`, `eccezione_membro`, `gusto`.
Il menu è un'**intenzione**: nessun comando del menu scrive lotti o movimenti (T-PIA, `tests/db/menu.test.ts`).

| Tipo | Dati |
|---|---|
| `imposta_categoria` | `chiave` (colazione/spuntino/pranzo/merenda/cena), `attiva` |
| `crea_categoria` | `id`, `nome`, `emoji`, `ordine` |
| `modifica_categoria` | `id`, `versione_attesa`, `campi` (nome, emoji, ordine, attiva); non per le standard (`categoria_standard`) |
| `aggiungi_portata` | `id`, `data`, `categoria` (chiave o id di una categoria della famiglia), `ricetta_id` **oppure** `testo`, `porzioni?`, `ordine?`, `note?`, `senza?`, `aggiunte?` |
| `modifica_portata` | `id`, `versione_attesa`, `campi` (data, categoria, ricetta_id, testo, porzioni, bloccata, ordine, note, senza, aggiunte) |
| `rimuovi_portata` | `id` (toglie anche le sue eccezioni) |
| `ripeti_portate` | `portate: [{da, id, data, categoria?}]`, `eccezioni: [{da, id, portata_id}]` → `{copiate, saltate}` |
| `imposta_eccezione` | `id`, `portata_id`, `membro_id`, `tipo` (non_mangia/alternativa), `ricetta_id?`, `testo?`, `porzioni?`, `versione_attesa?` |
| `rimuovi_eccezione` | `id` |
| `imposta_gusto` | `id`, `membro_id`, `ingrediente_id` **oppure** `ricetta_id`, `valore` (piace/non_piace), `versione_attesa?` |
| `rimuovi_gusto` | `id` |

- **Pasti senza tabella propria**: una portata sta in un pasto identificato da (`data`, `categoria`); più portate
  nello stesso pasto convivono, anche aggiunte nello stesso momento da due telefoni (T-SYN-1).
- **Ritocchi al piatto** (solo per quella portata, la ricetta non cambia): `senza` `[{ingrediente_id, membro_id}]`
  toglie un ingrediente della ricetta (`membro_id` nullo = per tutti); `aggiunte` `[{ingrediente_id, quantita, unita}]`
  aggiunge un ingrediente che la ricetta non ha, con la quantità totale per il piatto, nell'unità dell'ingrediente (max 20).
  Spesa (`fabbisogno_menu`) e previsto (`previsto_portata`, usato da «Cucinato» e dalla conferma del pasto) li contano;
  cambiando ricetta si azzerano, `ripeti_portate` li copia. Rifiutati: ingrediente inesistente (`ingrediente_non_trovato`),
  unità sbagliata (`unita_incompatibile`), quantità non positiva (`quantita_non_valida`).
- **Porzioni** nulle = automatiche: le calcola l'app sommando la porzione di chi mangia il piatto
  (`src/dominio/menu.ts`). Un numero scritto a mano resta quello.
- **Eccezioni e gusti** sono uno per persona e portata (o per persona e alimento). Rimandare la stessa scelta è
  «già presente»; cambiarla senza aver visto quella di un altro è un conflitto (`eccezione_cambiata`, `gusto_cambiato`).
- `origine`: dall'app arrivano solo `manuale` e `ripetuta`; `automatica` è riservata alle proposte della Fase 6.
  `bloccata` dice alle proposte automatiche di non toccare quel piatto.
- Una ricetta usata nel menu non si elimina (`ricetta_nel_menu`): si archivia. Una persona tolta perde eccezioni e gusti.
- Riferimenti controllati dal database: ricetta di sistema o della famiglia, persona e ingrediente della famiglia,
  categoria esistente.

## Comandi della Fase 4: spesa e acquisti

Migrazione `20261030000000_spesa.sql`. Tabelle `voce_spesa`, `acquisto`, `acquisto_riga`.
La lista è un'intenzione, l'acquisto confermato è un fatto, la casa è lo stato che ne deriva.

| Tipo | Dati |
|---|---|
| `ricalcola_spesa` | `dal`, `al` (al massimo 31 giorni) → `{nuove, aggiornate, non_piu_necessarie}` |
| `aggiungi_voce` | `id`, `ingrediente_id` **oppure** `testo`, `quantita?`, `unita?`, `nota?` (voce manuale) |
| `modifica_voce` | `id`, `versione_attesa`, `campi` (quantita_scelta, quantita_richiesta solo per le manuali, unita, testo, nota) |
| `imposta_stato_voce` | `id`, `stato` (da_acquistare, nel_carrello, rimossa) |
| `conferma_acquisto` | `id`, `fonte` (carrello/manuale), `data`, `negozio?`, `righe: [{id, voce_id?, ingrediente_id?, nome?, quantita?, unita?, prezzo?, lotto_id, luogo, date…}]` |
| `annulla_acquisto` | `id` → `{gia_usati}` |
| `correggi_riga_acquisto` | `id`, `quantita_vista` + `quantita_nuova` e/o `prezzo` |
| `riattiva_acquisto` | `id` → `{rimessi: [{riga, ingrediente_id, quantita}]}` oppure `{gia_attivo}`. Torna indietro un annullo: rimette in ogni lotto quanto l'annullo aveva tolto (somma dei movimenti «annullo» e delle riattivazioni di prima), l'acquisto torna `confermato`, le voci della lista rimesse da comprare tornano acquistate se nessuno le ha toccate. Annullare e riattivare più volte non fa crescere la quantità |
| `cambia_ingrediente_riga` | `id` (riga d'acquisto), `ingrediente_id`, `ingrediente_visto?` → `{prima}`. Cambia l'alimento di una riga già confermata e del suo lotto (stessi movimenti e quantità): serve quando la lettura dello scontrino ha abbinato la riga all'ingrediente sbagliato. A una riga segnata «non un alimento» (senza ingrediente) ne dà uno: la riga resta «da completare» (niente quantità né lotto) e la quantità si scrive poi in Casa (`completa_riga_acquisto`). Rifiutato: acquisto annullato, ingrediente inesistente o di un'altra famiglia, unità incompatibile (un lotto in grammi non diventa «a pezzi»); conflitto `ingrediente_cambiato` se nel frattempo è cambiato (`ingrediente_visto` vuoto = «nessun alimento») |
| `segna_riga_non_alimento` | `id` (riga d'acquisto), `ingrediente_visto?` → `{prima}`. Il contrario di `cambia_ingrediente_riga` quando l'alimento giusto non è un alimento (per esempio dei sacchi dell'immondizia letti come latte di avena): la riga torna «non un alimento» (niente ingrediente, quantità, unità o lotto) e il lotto che aveva creato esce dalla casa per sempre (`eliminato_il`), con un movimento «annullo» se aveva ancora quantità. Ripetuto su una riga già senza ingrediente: niente da fare. Rifiutato: acquisto annullato; conflitto `ingrediente_cambiato` come sopra |

- **Fabbisogno** (`interno.fabbisogno_menu`, calcolato dal database e mai salvato): ingredienti delle portate del
  periodo × porzioni (automatiche come nell'app) ÷ porzioni della ricetta, comprese le alternative di chi mangia altro;
  esclusi «q.b.», facoltativi e ingredienti di base (sale, olio, pepe, aceto, acqua).
- **Da comprare** = fabbisogno − casa − ciò che è nel carrello o già in lista a mano. La casa copre prima gli ingredienti
  più specifici: gli spaghetti valgono come «pasta», non il contrario (T-SPE-9).
- Le voci derivate hanno chiave unica (ingrediente, unità) finché sono da comprare: dieci ricalcoli non creano doppioni
  (T-SPE-6). Le manuali non le tocca nessun ricalcolo (T-SPE-5).
- Se il menu cambia, una derivata non più utile sparisce solo se nessuno l'ha toccata; altrimenti, e sempre se è nel
  carrello, resta segnata `non_piu_necessaria` e decide la persona (T-SPE-3).
- **Stati**: da comprare → nel carrello (preso in negozio, da confermare) → acquistata; oppure rimossa. Il carrello
  è lo stato «acquistato da confermare» di Fase 0: nessuno dei due tocca la casa.
- Una derivata tolta a mano (`imposta_stato_voce` → `rimossa`) resta tolta anche se il menu la richiede ancora: il
  ricalcolo non ne crea un'altra per lo stesso ingrediente e unità finché quella rimane `rimossa`. È diverso dal caso
  del menu che non la richiede più (sopra): lì decide la persona guardando `non_piu_necessaria`, qui la persona ha
  già deciso.
- **Solo `conferma_acquisto` crea lotti con origine `acquisto`** (T-ACQ-1). Lo stesso acquisto confermato due volte,
  anche con un comando diverso, carica una volta (T-ACQ-3). Una riga senza ingrediente (detersivo) non va in casa.
- **Annullare** scrive movimenti `annullo` opposti; se una parte è già stata usata si toglie solo quel che resta e lo
  si dice (`gia_usati`, T-ACQ-6/8). **Correggere** scrive un solo movimento di differenza (T-ACQ-7).
- **Prezzi**: nessuna tabella, sono le righe d'acquisto con un prezzo. L'app stima il costo di una voce con la mediana
  dei prezzi per unità degli ultimi 6 mesi e dice su quante voci manca il prezzo (`src/dominio/spesa.ts`, T-PRE).

## Comandi della Fase 4: scontrini e codici a barre

Migrazione `20261031000000_scontrini.sql`. Tabelle `scontrino`, `scontrino_riga`, `prodotto`; `acquisto.scontrino_id`.
Migrazione `20261208090000_memoria_scontrini.sql`: tabella `descrizione_nota`.

| Tipo | Dati |
|---|---|
| `importa_scontrino` | `id`, `acquisto_id`, `data`, `negozio?`, `ora?`, `totale?`, `qr?`, `testo?`, `righe: [{id, descrizione, prezzo?, abbina?: acquisto_riga_id, nuova?: {id, ingrediente_id?, quantita?, unita?, pezzi?, lotto_id?, luogo?, chiave?, date…}}]` → `{abbinate, nuove}` oppure `{gia_importato}` |
| `salva_prodotto` | `id`, `codice` (8–14 cifre), `ingrediente_id`, `nome?`, `quantita?`, `unita?` → `{}` oppure `{aggiornato: id}` |

- Lo scontrino si legge sul telefono (foto con Tesseract, o testo incollato: `src/dominio/scontrini.ts`) e una
  persona rivede ogni riga prima di importare. Il server non legge immagini.
- **Lettura dalla foto** (`src/ui/ocr.ts`): prima PaddleOCR (`src/ui/paddle.ts`, modelli ONNX nel browser: rilevazione a fasce
  e lettura dei riquadri), poi, se non va, Tesseract. Nella foto la carta si piega e il prezzo finisce accanto al nome
  sbagliato: i riquadri diventano righe con la posizione e la fiducia (`src/dominio/scontrini-geometria.ts`), e
  `src/dominio/scontrini-impaginazione.ts` divide nomi e prezzi in due colonne e li abbina **per ordine** (con la lettura dell'intestazione e del totale tollerante agli errori). Se il conto non torna: la foto
  inclinata si raddrizza (i prezzi sono allineati a destra) e si rilegge; la sola colonna dei prezzi si rilegge con
  soglie più basse. Infine `src/dominio/quadratura.ts` corregge al più tre cifre confuse (3↔8, 5↔9…) scegliendo
  l'unica soluzione che fa tornare il totale e l'IVA («DI CUI IVA», lettere A/B/C della legenda) e rende uguali le
  righe gemelle. Una riga con il nome ma senza prezzo letto resta, vuota (`senzaPrezzo`). I prezzi corretti sono
  segnalati nella schermata (`corretti`).
- **Impronta** (`interno.impronta_scontrino`): il contenuto del QR se c'è, altrimenti negozio (solo lettere e cifre),
  data, ora e totale. È unica per famiglia: lo stesso scontrino importato di nuovo, anche da un altro telefono,
  risponde `gia_importato` e non cambia niente (T-ACQ-5).
- Una riga **abbinata** a una riga d'acquisto già confermata dal carrello le dà solo il prezzo: niente secondo carico
  (T-ACQ-4). Ogni riga d'acquisto ha al più una riga di scontrino (`riga_gia_abbinata`).
- Le righe **nuove** formano un acquisto con fonte `scontrino`; quelle con un ingrediente creano un lotto con origine
  `scontrino` e un movimento di carico (T-ACQ-2). Annullare quell'acquisto funziona come per gli altri.
- Le righe né abbinate né nuove (sacchetti, righe sbagliate) restano solo sullo scontrino.
- **La voce della lista si segna acquistata** (`cmd_importa_scontrino`, dopo `cmd_importa_scontrino_base`): per ogni
  riga con un ingrediente entrato in casa, nel carrello o ancora da comprare, a parità di ingrediente vince quella
  nel carrello. Vale anche per una riga «da completare» (la misura non si sa ancora: ortaggi al kg, un vasetto senza
  formato letto): l'unità non si confronta se manca da una delle due parti, altrimenti una riga senza unità non
  abbinerebbe mai una voce che ne ha una, anche se è lo stesso alimento comprato. Solo per uno scontrino di questi
  giorni (meno di 4 giorni da oggi): uno vecchio non è la spesa di oggi.
- **Memoria delle correzioni** (`descrizione_nota`, una riga per famiglia per `chiave`): ogni riga nuova con un
  ingrediente (confermato o corretto a mano nella revisione) ricorda, per il testo letto sullo scontrino
  (`chiave`, calcolata da `src/dominio/scontrini-prodotti.ts#chiaveMemoria`: le stesse parole con cui l'app
  indovina), quale ingrediente la persona ha scelto. `suggerisciIngrediente` la consulta prima di indovinare: una
  scelta già fatta vince sempre, anche sul blocco «non è cibo» o su un'ambiguità che normalmente non si indovina.
  Correggere di nuovo la stessa descrizione sostituisce la memoria di prima. `chiave` è facoltativo (un'app vecchia
  non lo manda e la riga si importa come sempre, senza ricordare nulla). Non ancora collegata a una correzione fatta
  *dopo* l'importazione (`cambia_ingrediente_riga`), solo a quella nella revisione dello scontrino.
- **Prodotti**: un codice a barre per famiglia, associato a un ingrediente con nome e formato della confezione;
  dal codice si ricorda anche `scheda` (JSON, max 60 kB): valori nutrizionali, ingredienti, allergeni e formato letti da Open Food Facts. Un nuovo salvataggio senza scheda non la cancella. Ingredienti e allergeni valgono solo per quel codice: non si copiano sull'ingrediente né su altri prodotti, nemmeno della stessa marca;
  salvarlo di nuovo lo aggiorna. Per un codice nuovo l'app chiede a Open Food Facts nome e formato (parte solo il
  numero del codice) e la persona sceglie l'ingrediente.

## Comandi della Fase 5: conferma dei pasti e consumi

Migrazione `20261101000000_consumi.sql`. Tabelle `conferma_pasto`, `consumo_riga`, `consumo_lotto`; `lotto.conferma_id`;
ingrediente di sistema `ing:avanzo` (in porzioni).

| Tipo | Dati |
|---|---|
| `conferma_pasto` | `id`, `portata_id`, `esito` (come_previsto, quantita_diverse, altro_piatto, saltato), `revisione_attesa?` (per correggere), `ricetta_id?` + `porzioni?` o `testo?` (altro piatto), `righe?: [{ingrediente_id, unita, quantita}]`, `avanzi?: [{lotto_id, nome, quantita, luogo, date…}]`, `nota?` → `{revisione, movimenti, mancanti}` |
| `foto_pasto` | `id` (della conferma), `foto` (percorso nel deposito, o `null` per toglierla). Migrazione `20261102000000_foto_pasto.sql`; conferma sconosciuta → `conferma_non_trovata` |

- **Solo la conferma toglie dalla casa** (T-CON-1); il menu da solo non tocca niente. La portata non cambia mai per
  somigliare a ciò che è successo (T-CON-6).
- **Una sola conferma attiva per portata** (indice unico parziale e blocco della portata): la stessa conferma ripetuta
  non toglie due volte (T-CON-2); due dispositivi insieme → uno applica, l'altro riceve `gia_confermato` (T-CON-3).
- **Correggere** = una revisione nuova con `revisione_attesa`. Il database confronta ciò che è già stato preso per la
  portata (`consumo_lotto`) con il nuovo usato e sposta solo la differenza, un movimento per lotto (T-CON-4).
  «Saltato» come correzione restituisce tutto.
- **Previsto** (`interno.previsto_portata`): come la lista della spesa, piatto per porzioni (indicate o automatiche) più
  le alternative; senza «q.b.», facoltativi e ingredienti di base. `consumo_riga` tiene previsto e usato (T-CON-5).
- **Scarico**: dai lotti aperti che valgono come l'ingrediente (gli spaghetti valgono come pasta), prima quelli che
  scadono prima (T-CON-8). Ciò che in casa non c'era torna in `mancanti`, senza inventare quantità.
- **Avanzi**: lotti `ing:avanzo` in porzioni, origine `avanzo`, legati alla conferma; in frigo la data è stimata dalla
  regola dei cotti della ricetta (giorni consigliati), altrimenti resta sconosciuta.
- **Foto del piatto**: facoltativa, dopo la conferma; stesso deposito e stesse regole delle foto delle ricette, e solo
  foto della propria famiglia. Non tocca la casa. Come le foto delle ricette, non è nell'esportazione.
- **Ricette per ciò che scade** (R-SCA-5, nell'app, `ricettePerUrgenti`): in Oggi, sotto «Da usare presto», fino a tre
  ricette che usano quei prodotti, prima chi ne usa di più e poi chi ha più ingredienti in casa; escluse quelle non
  adatte a qualcuno della famiglia. «Stasera» le mette a cena con `aggiungi_portata`.
- **Avvisi**: dentro l'app, come numeri sulle schede (Casa: prodotti scaduti o da usare oggi; Calendario: pasti dei tre giorni
  prima da confermare). Le notifiche push del telefono non ci sono: servirebbero un servizio di invio e il consenso a
  ogni dispositivo, e restano per una fase successiva.

## Icone delle ricette

Migrazione `20261103000000_icone.sql`. Tabella `icona_ricetta`: al più un'icona per ricetta e famiglia, anche per le
ricette di Mastercook. Senza, l'app usa l'icona dell'ingrediente principale (`iconaRicetta`; per dolci e colazioni
quella della categoria).

| Tipo | Dati |
|---|---|
| `scegli_icona` | `id`, `ricetta_id`, `emoji` (un'emoji; `null` torna all'automatica). Ripetuto non scrive di nuovo; ricetta di un'altra famiglia → `ricetta_non_trovata` |

## Piatti fissi

Migrazione `20261105000000_pasti_fissi.sql`. Tabella `pasto_fisso` (pasto, piatto, porzioni, dal… al) e
`portata.fisso_id`. Le portate dei giorni le crea il database (`interno.genera_fissi`) con id deterministici, da oggi
fino a 60 giorni avanti: più dispositivi che chiedono di prolungare non creano doppioni, e un giorno tolto a mano resta
tolto. L'app chiede di prolungare quando apre Oggi (due settimane) e il menu (fino alla settimana mostrata).

| Tipo | Dati |
|---|---|
| `fissa_pasto` | `id`, `categoria`, `ricetta_id` o `testo`, `porzioni?`, `ordine?`, `dal`, `da_portata?` (diventa il primo giorno), `fino_a?` (predefinito due settimane) → `{create}` |
| `prolunga_pasti_fissi` | `fino_a` → `{create}`; ripetuto non crea niente |
| `ferma_pasto_fisso` | `id`, `dal` (compreso), `tieni?` → `{tolte}`; i giorni già confermati restano |

Cambiare il piatto «da questo giorno in poi» = `modifica_portata` del giorno, `ferma_pasto_fisso` con `tieni`, poi
`fissa_pasto` con `da_portata`.

## Piatti che durano più giorni

Migrazione `20261106000000_avanzi_programmati.sql`. `portata.avanzo_di` = la portata da cui viene l'avanzo (la torta di
domenica mangiata lunedì a colazione). Il primo giorno si cucina e si compra per tutti: `fabbisogno_menu` e
`previsto_portata` sommano le porzioni dei giorni dopo (`interno.porzioni_portata`); la portata-avanzo prevede solo
`ing:avanzo` in porzioni e, confermata, prende soltanto dagli avanzi di quel piatto. Confermare il primo giorno senza
`avanzi` mette in casa da solo le porzioni dei giorni dopo (una volta per portata); `avanzi: []` = finito tutto.

| Comando | Dati |
|---|---|
| `aggiungi_avanzo` | `id`, `avanzo_di`, `data` (dopo il piatto), `categoria`, `porzioni?`, `ordine?` |

`rimuovi_portata` toglie anche gli avanzi non confermati del piatto; `ripeti_portate` mantiene il legame se copia
piatto e avanzo insieme.

## Proposte dell'app (Fase 6)

Migrazione `20261107000000_proposte.sql`. Le proposte (settimana e idee per un pasto) si calcolano sul dispositivo
(`src/dominio/proposte.ts`): solo ricette «adatte» a tutti (anche grazie al «va bene»), senza ingredienti che a
qualcuno non piacciono; prima ciò che scade e ciò che è in casa, poi varietà. Entrano nel menu solo quando la famiglia
conferma, con `aggiungi_portata` e `origine: 'automatica'` (le altre origini restano riservate al database).

## Ricette segnate «va bene»

Migrazione `20261104000000_verifiche.sql`. Tabella `ricetta_verificata`: la famiglia ha controllato una ricetta per un
membro e va bene. Vale per la versione della ricetta in cui è stata segnata (se la ricetta cambia, l'app torna a
chiedere). Nell'app (`valutaPerVincoli`) toglie i dubbi e può scavalcare un'esigenza (crudi, vegetariano…), mai
un'allergia o un'intolleranza che esclude la ricetta.

| Tipo | Dati |
|---|---|
| `verifica_ricetta` | `id`, `membro_id`, `ricetta_id`, `versione_ricetta`, `va_bene` (falso lo toglie). Ripetuto non scrive di nuovo |

## Esigenze sui crudi

Solo nell'app (`src/dominio/crudi.ts`), nessuna tabella nuova: le esigenze `cls:no_salumi_crudi`, `cls:no_pesce_crudo`,
`cls:no_carne_cruda`, `cls:no_latte_crudo`, `cls:no_uova_crude` guardano **come la ricetta usa l'ingrediente**. Le
ricette di Mastercook sono state lette una per una: è segnato quali ingredienti restano crudi (il formaggio grattugiato
sopra o mantecato a fuoco spento conta come crudo; il guanciale rosolato no). Crudo e obbligatorio → non adatta;
facoltativo, o un prodotto che può essere sia a latte crudo sia pastorizzato (feta, pesto, asiago…) → da verificare.
Nelle ricette della famiglia l'app non sa se si cuoce: da verificare. Scritti a parole, i vincoli restano da verificare
su tutte le ricette; l'app lo spiega e propone queste esigenze.

## Foto delle ricette

Deposito privato `foto` di Supabase Storage (migrazione `20261028000300_foto.sql`): percorso `<famiglia>/<uuid>.jpg`,
massimo 2 MB, JPEG o WebP. Leggono e scrivono solo i membri della famiglia (`tests/db/foto.test.ts`).
L'app riduce la foto a 1280 px, la tiene sul dispositivo e la carica **prima** del comando che la cita,
anche più tardi se manca la rete (`tests/sync/sincronizzazione.test.ts`). Una foto non si sostituisce senza conferma.

## Ospiti a un pasto

Migrazione `20261111000000_ospiti.sql`. Tabella `ospiti_pasto`: uno per pasto (`data` + `categoria`), con
`adulti`, `bambini` (0…50) e `oggetti` (al più 30 codici `all:…`, `ing:…`, `cls:…`, `txt:…`). Niente nomi.

| Comando | Dati → risultato |
| --- | --- |
| `imposta_ospiti` | `data`, `categoria`, `adulti`, `bambini`, `oggetti?`, `versione_attesa?` → `{id}`; 0 e 0 = niente ospiti; conflitto `ospiti_cambiati` |

- L'id viene da famiglia, giorno e pasto (`nuovo_id`), quindi due telefoni non creano doppioni.
- Le porzioni automatiche (`interno.porzioni_portata`, e da lì spesa, previsto e consumi) contano un adulto 1 e un
  bambino 0,6, come l'app (`alPasto` in `src/dominio/menu.ts`).
- Il menu valuta i piatti anche per gli ospiti: le loro allergie valgono «anche in tracce».
- Privacy: gli `oggetti` dei pasti passati si cancellano (`interno.dimentica_ospiti`) a ogni scarico, a ogni
  `imposta_ospiti` e ogni notte con pg_cron dove c'è; un pasto già passato accetta solo i numeri.
- Gli ospiti non entrano nell'esportazione.

## Privacy: consenso ed eliminazione dell'account

Migrazione `20261112000000_privacy_account.sql`.

- `interno.consenso` (utente, versione, quando): `registra_consenso(p_versione)` e `mio_consenso()`. L'app chiede di
  accettare l'informativa (`src/pagine/Privacy.tsx`, `VERSIONE_PRIVACY`) al primo accesso e quando cambia versione.
- `anteprima_eliminazione_account()` → `{cancellate, lasciate}`: le famiglie dove si è l'unico account e quelle
  condivise.
- `elimina_mio_account('ELIMINA')`: cancella le famiglie dove si è soli; dalle altre si esce (riga
  `utente_famiglia` eliminata, scheda della persona scollegata; se si era l'unico amministratore lo diventa l'account
  entrato prima); poi cancella l'utente di Supabase. `utente_famiglia.utente_id` ora va a null quando l'utente non
  c'è più, così gli altri dispositivi scaricano l'uscita. Le foto delle famiglie cancellate le toglie prima l'app.

## Integrità del nucleo

Migrazione `20261113000000_nucleo_integrita.sql`, test in `tests/db/integrita.test.ts`. Ogni caso era stato riprodotto
prima della correzione. Le funzioni dei comandi di prima restano (`*_base`); quelle nuove fanno i controlli e le chiamano.

- **Spesa una volta sola.** `conferma_acquisto` salta le righe di voci già acquistate e le restituisce in
  `gia_acquistate` (due telefoni che confermano lo stesso carrello). `importa_scontrino`, per uno scontrino di questi
  giorni (±3), segna acquistata la voce nel carrello o ancora da comprare dello stesso ingrediente, o di uno più
  generico («porcini» per «funghi»), nella stessa unità (a parità di ingrediente vince quella nel carrello, spuntata
  apposta durante la spesa), così la conferma del carrello dopo lo scontrino non ricarica, e chi fa la spesa senza
  spuntare niente nell'app vede comunque sparire le voci dalla lista quando fotografa lo scontrino. Se due persone
  hanno davvero comprato la stessa voce, la seconda si aggiunge a mano in Casa.
- **Stesso scontrino, con o senza QR.** Con data e totale, lo stesso negozio, giorno, ora e totale è lo stesso
  scontrino se uno dei due non ha il QR (`gia_importato`); due QR diversi restano due scontrini. Una lettura diversa di ora o totale resta
  uno scontrino diverso: si rimedia con «Annulla acquisto».
- **Ospiti.** Senza `versione_attesa` il comando dice «non ce n'erano»: se nel frattempo un altro telefono li ha segnati
  è un conflitto `ospiti_cambiati`, non una sovrascrittura. Lo stesso telefono (`dispositivo`) che li cambia di nuovo
  prima di aver ricevuto la sua riga non è in conflitto con sé stesso; rimandare gli stessi valori nemmeno.
- **La lista non conta i pasti confermati**: sono già stati tolti dalla casa (`fabbisogno_menu`).
- **Un piatto confermato non si toglie dal menu** (`portata_confermata`): prima si corregge la conferma in «saltato».
- **Avanzi nelle correzioni.** Una correzione con `avanzi` li sostituisce, «saltato» li toglie; si toglie solo ciò che
  resta (movimento `annullo`) e i nuovi avanzi si caricano al netto di quelli già mangiati.
- **Ricette.** Cambiare solo ingredienti o passaggi alza `ricetta.versione`: il «va bene» segnato prima va richiesto.
- **Scarico senza buchi.** Anche le scritture fuori da un comando (pulizia delle esigenze degli ospiti, uscita da una
  famiglia con `elimina_mio_account`) prendono il lock della famiglia, così il cursore non salta il comando in corso.

Limiti noti, voluti o rimandati:

- Annullare un acquisto dopo averne usato una parte toglie solo ciò che resta di quel lotto (`gia_usati`): se il pasto
  aveva preso da quell'acquisto invece che da un altro dello stesso prodotto, la quantità si sistema a mano in Casa.
- Le intolleranze diverse dal lattosio (fruttosio, istamina, nichel, sorbitolo) non hanno ingredienti segnati nel
  catalogo: le ricette risultano «da verificare» e il «va bene» della famiglia vale come scelta consapevole.
- «Proponi la settimana» sceglie per la famiglia; le esigenze degli ospiti si vedono sul piatto nel menu, dopo.
- Famiglia «sul mio Google Drive»: un dispositivo alla volta. Se due copie divergono si sceglie quale tenere e le
  modifiche dell'altra si perdono (l'app lo dice). Per usare due dispositivi insieme serve la famiglia sul server.

## Scaricare le modifiche

`public.scarica_modifiche(famiglia, dopo, limite)` restituisce `{ righe: [{tabella, seq, riga}], altre }`
con tutte le righe della famiglia con `seq > dopo`, in ordine. Il dispositivo salva le righe e poi avanza
il cursore all'ultimo `seq` ricevuto. Le scritture di una famiglia sono serializzate da un lock, quindi
una riga con `seq` più basso non può comparire dopo: nessuna riga viene saltata (test in `tests/db/scarico.test.ts`).
