/** Una riga delle «Novità» in Impostazioni: quando e che cosa è cambiato. */
export interface Novita {
  data: string;
  titolo: string;
}

// Commit che all'utente non dicono niente: il numero di versione messo dal robot, le unioni, i ritocchi ai test.
const DA_SALTARE = /^(Versione \d|Merge |Revert |Test )|dopo il merge/i;

/** Dalle righe «AAAA-MM-GG<tab>titolo» di `git log --no-merges` alle ultime novità, senza il numero della PR e senza doppioni. */
export function leggiNovita(testo: string, massimo = 8): Novita[] {
  const viste = new Set<string>();
  const risultato: Novita[] = [];
  for (const riga of testo.split('\n')) {
    const [data, ...resto] = riga.split('\t');
    const titolo = resto.join('\t').replace(/\s*\(#\d+\)\s*$/, '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data ?? '') || !titolo || DA_SALTARE.test(titolo) || viste.has(titolo)) continue;
    viste.add(titolo);
    risultato.push({ data, titolo });
    if (risultato.length === massimo) break;
  }
  return risultato;
}
