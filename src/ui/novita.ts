/** Una riga delle «Novità» in Impostazioni: in che versione, quando e che cosa è cambiato. */
export interface Novita {
  /** Per esempio «1.0.8»; vuota per le modifiche di prima che la versione salisse da sola. */
  versione: string;
  data: string;
  titolo: string;
  /** Numero della PR, se la modifica è entrata con una PR. */
  pr: number | null;
}

// Commit che all'utente non dicono niente: il numero di versione messo dal robot, le unioni, i ritocchi ai test.
const DA_SALTARE = /^(Versione \d|Merge |Revert |Test )|dopo il merge/i;

/**
 * Dalle righe «versione<tab>AAAA-MM-GG<tab>titolo<tab>PR» (la PR può mancare) alle ultime novità,
 * senza il numero della PR nel titolo e senza doppioni.
 */
export function leggiNovita(testo: string, massimo = 8): Novita[] {
  const viste = new Set<string>();
  const risultato: Novita[] = [];
  for (const riga of testo.split('\n')) {
    const [versione = '', data = '', titoloGrezzo = '', prCampo = ''] = riga.split('\t');
    const nelTitolo = /\(#(\d+)\)\s*$/.exec(titoloGrezzo)?.[1];
    const titolo = titoloGrezzo.replace(/\s*\(#\d+\)\s*$/, '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !titolo || DA_SALTARE.test(titolo) || viste.has(titolo)) continue;
    viste.add(titolo);
    const pr = Number(prCampo || nelTitolo);
    risultato.push({ versione, data, titolo, pr: pr > 0 ? pr : null });
    if (risultato.length === massimo) break;
  }
  return risultato;
}
