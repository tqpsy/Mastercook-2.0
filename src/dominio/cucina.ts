/** Modalità cucina: cosa leggere in un passaggio della ricetta (minuti per il timer, ingredienti nominati). */

export interface DaServire {
  nome: string;
  /** Parole con cui l'ingrediente può comparire nel testo del passaggio (nome e sinonimi). */
  parole: string[];
  quantita: string;
}

/**
 * I minuti scritti nel passaggio, per il timer: «cuoci per 8 minuti», «10-12 min», ma anche
 * «1 ora», «2 ore», «mezz'ora», «un'ora e mezza», «1 ora e 15 minuti». Vince la prima occorrenza
 * nel testo; il testo del passaggio mostrato all'utente non cambia, solo la durata del timer.
 */
export function minutiNelTesto(testo: string): number | null {
  const resto = (m: RegExpMatchArray, minIdx: number, mezzaIdx: number, quartoIdx: number) =>
    m[minIdx] ? Number(m[minIdx]) : m[mezzaIdx] ? 30 : m[quartoIdx] ? 15 : 0;

  const prove: [RegExp, (m: RegExpMatchArray) => number][] = [
    [/(\d+)(?:\s*[-–]\s*\d+)?\s*(?:ore|ora)\b(?:\s*e\s*(?:(\d+)\s*(?:minuti|min\b)|(mezza)|(un\s*quarto)))?/i, (m) => Number(m[1]) * 60 + resto(m, 2, 3, 4)],
    [/\bun['’]?\s*ora\b(?:\s*e\s*(?:(\d+)\s*(?:minuti|min\b)|(mezza)|(un\s*quarto)))?/i, (m) => 60 + resto(m, 1, 2, 3)],
    [/mezz(?:a\s+ora|['’]ora)\b/i, () => 30],
    [/(\d+)(?:\s*[-–]\s*\d+)?\s*(?:minut|min\b)/i, (m) => Number(m[1])],
  ];

  let migliore: { indice: number; minuti: number } | null = null;
  for (const [re, calcola] of prove) {
    const m = testo.match(re);
    if (!m || m.index === undefined) continue;
    const minuti = calcola(m);
    if (minuti > 0 && minuti <= 600 && (migliore === null || m.index < migliore.indice)) migliore = { indice: m.index, minuti };
  }
  return migliore?.minuti ?? null;
}

const LETTERA = 'a-zàèéìíòóù';
const escapa = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Gli ingredienti nominati nel passaggio, nell'ordine della ricetta. Si cerca l'inizio di una parola,
 * togliendo l'ultima lettera alle parole lunghe: «pomodoro» trova anche «pomodori», ma «sale» non trova «salata».
 */
export function ingredientiNelTesto(testo: string, ingredienti: DaServire[]): DaServire[] {
  const t = testo.toLowerCase();
  return ingredienti.filter((i) =>
    i.parole.some((p) => {
      const parola = p.toLowerCase().trim();
      if (parola.length < 3) return false;
      const radice = parola.length >= 5 ? parola.slice(0, -1) : parola;
      const fine = parola.length >= 5 ? `[${LETTERA}]?` : '';
      return new RegExp(`(^|[^${LETTERA}])${escapa(radice)}${fine}(?![${LETTERA}])`).test(t);
    }),
  );
}
