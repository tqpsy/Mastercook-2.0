# Mastercook 3.0 · idee di semplificazione (discussione in corso)

Appunti delle idee discusse con Luca per un'eventuale 3.0 molto più semplice da usare. Solo discussione: nessun codice scritto, nessuna decisione definitiva finché non viene chiesto esplicitamente di implementare.

## Direzione generale

Il problema di oggi non è solo l'interfaccia: sono troppi concetti e troppe schede per un uso quotidiano "veloce". La semplificazione vera viene da **tagliare o nascondere funzioni avanzate dietro percorsi opzionali**, non solo da un restyling. Idee di partenza (non ancora decise):
- Da 6 schede a 3-4: accorpare Menu+Oggi, portare Ricette dentro la ricerca del Menu, togliere Scadenze come scheda a sé (resta un avviso dentro Casa, come già oggi).
- Lotti/confezioni/livello a occhio: default a 3 stati semplici ("c'è / non c'è / sta finendo"), la precisione fine resta disponibile ma non obbligatoria.
- Antonino più centrale: un consiglio invece di una scelta, più in vista di oggi.

## Decisione presa: accorpare Menu e Oggi

Oggi `Oggi.tsx` è una vista ricca ma fissata su `oggi()`; `Menu.tsx` ha già un `giornoAperto` che apre un Foglio con `dettaglioGiorno(g)`, più povero. L'idea: **la griglia della settimana resta la schermata principale**, e toccando un giorno qualsiasi si apre sempre la stessa vista ricca che oggi è solo di `Oggi.tsx` (saluto, pasto in evidenza, Mangiato/Cambia, dettaglio piatti, spesa del giorno) — generalizzata a ricevere una data qualsiasi invece di calcolare sempre `oggi()`.

Punti da tenere a mente quando si disegnerà davvero:
- I blocchi legati al "momento presente" (saluto, "da usare presto", raccolta differenziata, pasti arretrati da confermare) si vedono **solo quando il giorno aperto è oggi**.
- I bottoni di conferma pasto (Mangiato/Cambia) si vedono **solo per oggi e per i giorni passati**, non per il futuro.
- Per un giorno futuro resta solo la lista dei pasti con "+Aggiungi", come già succede quando un pasto è vuoto.
- L'app si apre di default già sul giorno di oggi (la settimana resta raggiungibile scorrendo), per non perdere la scorciatoia "cosa mangio stasera".

## Decisione presa: calendario sola lettura come schermata principale, niente interruttore globale di modifica

Il calendario **sola lettura** (oggi `ModalitaSchermo`, attivato toccando il logo Mastercook) diventa la vista principale dell'app. Il logo torna a comportarsi come le altre icone della barra (Casa/Ricette/Scadenze/Spesa/Impostazioni): porta alla scheda Calendario, non è più un interruttore speciale per la modalità schermo.

**Non c'è un interruttore globale "modalità modifica".** Si tocca un giorno o un pasto per aprirlo (come già succede ora in `Menu.tsx`), e l'azione di aggiungere/modificare un piatto *è* l'ingresso in modifica, limitata a quel giorno/pasto. Non serve mai "modificare tutto il calendario in un colpo": per i cambi su più giorni insieme resta Antonino.

**Antonino resta il modo per agire su più giorni insieme.** `ProponiSettimana` (il foglio di "Riempi i vuoti") già lavora su un intero elenco di `giorni`, non su un giorno solo: propone e scrive più portate della settimana in una volta (`esegui('ripeti_portate', …)` fa lo stesso per "ripeti la settimana prima"). Quindi i cambiamenti massivi restano possibili, ma passano sempre da una proposta esplicita di Antonino, non da un "modalità modifica" generica attivata e poi richiusa.

Implicazioni ancora aperte (da affrontare quando si entra nel dettaglio):
- `ModalitaSchermo` oggi è un overlay apposta fuori dalla cronologia (si esce solo toccando il logo, mai con Indietro). Diventando la schermata normale della scheda Calendario, questo meccanismo speciale non serve più: sarebbe solo uno stato normale della scheda, con la cronologia che funziona come altrove.
- L'impostazione del dispositivo "apri sempre in modalità schermo" (`apriSempreInModalitaSchermo`, pensata per un tablet fisso in cucina) cambia significato: se la sola-lettura è già il comportamento di default per tutti, quell'impostazione dovrebbe diventare qualcosa come "su questo dispositivo non mostrare mai l'ingresso in modifica" (vista bloccata, per un tablet condiviso o per i bambini), non più "parti sempre nell'overlay a schermo intero".
