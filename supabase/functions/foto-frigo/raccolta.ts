/**
 * Leggere con Gemini il calendario della raccolta differenziata del proprio comune (PDF o foto): non solo lo
 * schema fisso settimanale, ma le regole vere (settimanale, a settimane alterne o ogni N settimane, mensile).
 * Modulo puro, senza API di Deno: lo usano la Edge Function, l'app per le famiglie tenute solo sul telefono e i test.
 *
 * Le eccezioni delle festività (saltata, spostata, o una raccolta in più) non le trova Gemini: confrontare ogni
 * giorno dell'anno con la regola è un lavoro meccanico, dove un modello linguistico sbaglia o si distrae più
 * facilmente del codice. Gemini si limita a trascrivere, giorno per giorno, il colore o il simbolo che vede
 * (il suo punto forte); le eccezioni le calcola src/dominio/raccolta.ts confrontando quella trascrizione con le
 * regole appena lette.
 *
 * Il risultato è solo una proposta: l'app la mostra (src/dominio/raccolta.ts) e la persona la rivede, la
 * corregge se serve, e solo allora la salva.
 */
import { chiediGemini, MODELLI, type Parte } from './nucleo.ts';

export const MIME_RACCOLTA = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const TIPI = ['organico', 'carta', 'plastica', 'vetro', 'indifferenziato'] as const;
const FREQUENZE = ['ogni_settimana', 'ogni_n_settimane', 'mensile'] as const;

type Tipo = (typeof TIPI)[number];

export interface RegolaLetta {
  tipo: Tipo;
  /** 0 = domenica … 6 = sabato. */
  giorni: number[];
  frequenza: (typeof FREQUENZE)[number];
  /** Solo per `ogni_n_settimane`. */
  ogni?: number;
  /** Solo per `ogni_n_settimane`: AAAA-MM-GG. */
  ancora?: string;
  /** Solo per `mensile`: 1 = la prima volta nel mese, -1 = l'ultima. */
  occorrenza?: number;
}

export interface GiornoLetto {
  /** AAAA-MM-GG. */
  data: string;
  /** I tipi che quel giorno porta sul documento; vuoto se il giorno non ha nessun colore o simbolo. */
  tipi: Tipo[];
}

export interface CalendarioLetto {
  regole: RegolaLetta[];
  giorni: GiornoLetto[];
}

export const ISTRUZIONI_RACCOLTA = `Sei l'aiuto di un'app di cucina italiana. Nel documento c'è il calendario della raccolta differenziata di un comune italiano: di solito un calendario annuale con un riquadro per ogni mese, dove ogni giorno porta un colore o un simbolo (spesso con una legenda a parte che dice quale colore o simbolo corrisponde a quale tipo). I tipi possibili: organico, carta e cartone, plastica e metalli (anche "multimateriale leggero"), vetro, indifferenziato (anche "secco", "secco residuo", o "pannolini e assorbenti": vanno nello stesso bidone del secco, anche se il comune li segna come categoria a parte in legenda, quindi leggili come indifferenziato, non ignorarli e non tenerli come tipo a sé).

Leggilo con questo metodo, con calma, mese per mese. L'ordine è importante: scrivi prima "giorni", solo guardando il documento, e solo dopo "regole", guardando quello che hai appena scritto in "giorni" (non il contrario: "regole" si deduce da "giorni", "giorni" non si deduce da "regole").
1. Primo giro: per ogni mese, guarda ogni giorno uno per uno e annota il colore o il simbolo che porta, e a quale tipo corrisponde secondo la legenda.
2. Secondo giro: per ogni mese, ricontrolla di aver guardato davvero tutti i giorni e tutti i colori o simboli diversi che compaiono nel calendario; se in un mese ne hai saltato uno, tornaci e leggilo. Guarda anche se qualche giorno è segnato in un modo che non è nella legenda dei tipi: scritto in un altro colore (spesso rosso), barrato, in grigio, o con una scritta come «festività», «chiuso» o «nessun ritiro» — è un giorno in cui, quella settimana, non passa qualcosa che di solito passerebbe, ed è un'informazione importante quanto i colori dei tipi.
3. Scrivi queste annotazioni in "giorni": un elenco con la data e i tipi di ogni giorno del calendario, uno per uno, così come li hai appena letti — anche quelli che ti sembrano del tutto normali, non solo quelli che ti sembrano un'eccezione: qui non devi giudicare quali siano eccezioni, solo trascrivere quello che vedi. Scrivi anche i giorni del punto 2 (segnati in rosso, barrati, con una nota di festività…), con "tipi" vuoto se quel giorno non passa alcun tipo di rifiuto: sono i giorni più importanti da non perdere, non ometterli. Ometti solo i giorni che non hanno davvero nessun segno particolare, uguali a tutti gli altri della loro settimana.
4. Terzo giro: solo adesso, guardando l'elenco "giorni" che hai appena scritto (non il documento una terza volta), confronta i mesi fra loro, giorno della settimana per giorno della settimana (tutti i lunedì, tutti i martedì…), per trovare lo schema che si ripete nella maggioranza dei casi e scrivere una "regola":
   - Se un giorno della settimana porta sempre (o quasi sempre: qualche eccezione isolata è normale) lo stesso tipo in ogni mese: frequenza "ogni_settimana".
   - Se alterna fra due situazioni ogni altra settimana (etichette "settimana 1/settimana 2", o lo stesso giorno che a volte ha il colore e a volte no, in un disegno regolare): frequenza "ogni_n_settimane". Scrivi in "ancora" una data qualsiasi (AAAA-MM-GG) in cui passa davvero, e in "ogni" ogni quante settimane si ripete (di solito 2).
   - Se passa solo una volta al mese, sempre nella stessa posizione (es. sempre l'ultimo sabato, sempre il primo martedì): frequenza "mensile", e scrivi in "occorrenza" quale (1 = la prima volta che cade quel giorno nel mese, 2 = la seconda… -1 = l'ultima).
   - Un giorno isolato nell'elenco "giorni" che non segue nessuno schema (una festività, un cambio di stagione) non è una regola: non inventare uno schema per un solo giorno diverso dagli altri, e soprattutto non toglierlo o cambiarlo in "giorni" per farlo tornare con la regola — resta scritto in "giorni" così com'è, la differenza con la regola si vede da sola.

Scrivi solo regole e giorni di cui sei sicuro guardando il documento: è meglio ometterli che inventarli.
- Se vetro e metalli vengono raccolti insieme, in un unico giorno, usa il tipo vetro per quel giorno.
- "giorni" di ogni regola: 0 = domenica, 1 = lunedì, 2 = martedì, 3 = mercoledì, 4 = giovedì, 5 = venerdì, 6 = sabato.
- Le date (ancora, data) sono AAAA-MM-GG; se il documento non scrive l'anno su ogni pagina, usa quello del titolo o dell'intestazione del calendario.
Non inventare nulla che non sia scritto nel documento.`;

// L'ordine dei campi conta: Gemini li scrive nell'ordine in cui compaiono qui, e "giorni" deve uscire prima di
// "regole" (le istruzioni lo spiegano), altrimenti "regole" rischia di essere scritta guardando "giorni" invece del contrario.
const SCHEMA_RACCOLTA = {
  type: 'OBJECT',
  properties: {
    giorni: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          data: { type: 'STRING' },
          tipi: { type: 'ARRAY', items: { type: 'STRING', enum: [...TIPI] } },
        },
        required: ['data', 'tipi'],
      },
    },
    regole: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          tipo: { type: 'STRING', enum: [...TIPI] },
          giorni: { type: 'ARRAY', items: { type: 'INTEGER' } },
          frequenza: { type: 'STRING', enum: [...FREQUENZE] },
          ogni: { type: 'INTEGER', nullable: true },
          ancora: { type: 'STRING', nullable: true },
          occorrenza: { type: 'INTEGER', nullable: true },
        },
        required: ['tipo', 'giorni', 'frequenza'],
      },
    },
  },
  required: ['giorni', 'regole'],
};

const giornoValido = (g: unknown): g is number => typeof g === 'number' && Number.isInteger(g) && g >= 0 && g <= 6;
const dataValida = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

function regolaLettaDa(v: unknown): RegolaLetta | null {
  const r = (v ?? {}) as Record<string, unknown>;
  if (!TIPI.includes(r.tipo as never) || !FREQUENZE.includes(r.frequenza as never)) return null;
  const giorni = [...new Set((Array.isArray(r.giorni) ? r.giorni : []).filter(giornoValido))].sort((a, b) => a - b);
  if (!giorni.length) return null;
  const regola: RegolaLetta = { tipo: r.tipo as Tipo, giorni, frequenza: r.frequenza as RegolaLetta['frequenza'] };
  if (regola.frequenza === 'ogni_n_settimane') {
    if (typeof r.ogni !== 'number' || !Number.isInteger(r.ogni) || r.ogni < 2 || r.ogni > 8 || !dataValida(r.ancora)) return null;
    regola.ogni = r.ogni;
    regola.ancora = r.ancora;
  }
  if (regola.frequenza === 'mensile') {
    if (typeof r.occorrenza !== 'number' || !Number.isInteger(r.occorrenza) || r.occorrenza === 0 || r.occorrenza < -1 || r.occorrenza > 5) return null;
    regola.occorrenza = r.occorrenza;
  }
  return regola;
}

function giornoLettoDa(v: unknown): GiornoLetto | null {
  const g = (v ?? {}) as Record<string, unknown>;
  if (!dataValida(g.data)) return null;
  const tipi = [...new Set((Array.isArray(g.tipi) ? g.tipi : []).filter((t): t is Tipo => TIPI.includes(t as never)))];
  return { data: g.data, tipi };
}

/** Legge la risposta di Gemini: solo regole e giorni che hanno senso. Nessuno trovato → elenchi vuoti (non un errore). */
export function leggiRaccoltaGemini(testo: string): CalendarioLetto | null {
  let d: { regole?: unknown; giorni?: unknown };
  try {
    d = JSON.parse(testo);
  } catch {
    return null;
  }
  if (!d || !Array.isArray(d.regole) || !Array.isArray(d.giorni)) return null;
  return {
    regole: d.regole.map(regolaLettaDa).filter((x): x is RegolaLetta => !!x),
    giorni: d.giorni.map(giornoLettoDa).filter((x): x is GiornoLetto => !!x),
  };
}

/** Chiede a Gemini di leggere il calendario (PDF o immagine in base64): alla massima risoluzione, per distinguere bene colori e simboli piccoli. */
export async function leggiRaccoltaDocumento(
  dati: string,
  mime: string,
  chiave: string,
  chiama: typeof fetch = fetch,
  modelli = MODELLI,
): Promise<{ calendario: CalendarioLetto; modello: string } | { errore: 'quota' | 'chiave' | 'gemini' | 'illeggibile'; dettaglio?: string }> {
  const parti: Parte[] = [{ inline_data: { mime_type: mime, data: dati } }, { text: ISTRUZIONI_RACCOLTA }];
  const r = await chiediGemini(parti, SCHEMA_RACCOLTA, chiave, chiama, modelli, { preciso: true });
  if ('errore' in r) return r;
  const calendario = leggiRaccoltaGemini(r.testo);
  return calendario ? { calendario, modello: r.modello } : { errore: 'illeggibile' };
}
