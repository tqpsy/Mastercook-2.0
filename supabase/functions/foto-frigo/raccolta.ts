/**
 * Leggere con Gemini il calendario della raccolta differenziata del proprio comune (PDF o foto): non solo lo
 * schema fisso settimanale, ma le regole vere (settimanale, a settimane alterne o ogni N settimane, mensile)
 * e le eccezioni delle festività (saltata, spostata, o una raccolta in più). Modulo puro, senza API di Deno:
 * lo usano la Edge Function, l'app per le famiglie tenute solo sul telefono e i test.
 *
 * Il risultato è solo una proposta: l'app la mostra (src/dominio/raccolta.ts) e la persona la rivede, la
 * corregge se serve, e solo allora la salva.
 */
import { chiediGemini, MODELLI, type Parte } from './nucleo.ts';

export const MIME_RACCOLTA = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const TIPI = ['organico', 'carta', 'plastica', 'vetro', 'indifferenziato'] as const;
const FREQUENZE = ['ogni_settimana', 'ogni_n_settimane', 'mensile'] as const;
const AZIONI = ['salta', 'sposta', 'aggiungi'] as const;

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

export interface EccezioneLetta {
  /** AAAA-MM-GG. */
  data: string;
  azione: (typeof AZIONI)[number];
  tipi?: Tipo[];
  nuovaData?: string;
}

export interface CalendarioLetto {
  regole: RegolaLetta[];
  eccezioni: EccezioneLetta[];
}

export const ISTRUZIONI_RACCOLTA = `Sei l'aiuto di un'app di cucina italiana. Nel documento c'è il calendario della raccolta differenziata di un comune italiano: di solito un calendario annuale con un riquadro per ogni mese, dove ogni giorno porta un colore o un simbolo (spesso con una legenda a parte che dice quale colore o simbolo corrisponde a quale tipo). I tipi possibili: organico, carta e cartone, plastica e metalli (anche "multimateriale leggero"), vetro, indifferenziato (anche "secco" o "secco residuo").

Leggilo con questo metodo, con calma, mese per mese:
1. Primo giro: per ogni mese, guarda ogni giorno uno per uno e annota il colore o il simbolo che porta, e a quale tipo corrisponde secondo la legenda.
2. Secondo giro: per ogni mese, ricontrolla di aver guardato davvero tutti i giorni e tutti i colori o simboli diversi che compaiono nel calendario; se in un mese ne hai saltato uno, tornaci e leggilo.
3. Terzo giro: confronta i mesi fra loro, giorno della settimana per giorno della settimana (tutti i lunedì, tutti i martedì…), per trovare lo schema che si ripete e scrivere una "regola":
   - Se un giorno della settimana porta sempre lo stesso tipo in ogni mese: frequenza "ogni_settimana".
   - Se alterna fra due situazioni ogni altra settimana (etichette "settimana 1/settimana 2", o lo stesso giorno che a volte ha il colore e a volte no, in un disegno regolare): frequenza "ogni_n_settimane". Scrivi in "ancora" una data qualsiasi (AAAA-MM-GG) in cui passa davvero, e in "ogni" ogni quante settimane si ripete (di solito 2).
   - Se passa solo una volta al mese, sempre nella stessa posizione (es. sempre l'ultimo sabato, sempre il primo martedì): frequenza "mensile", e scrivi in "occorrenza" quale (1 = la prima volta che cade quel giorno nel mese, 2 = la seconda… -1 = l'ultima).
   - Un giorno isolato che non segue nessuno schema (una festività, un cambio di stagione) non è una regola: è un'eccezione (punto 4), non inventare uno schema per un solo giorno diverso dagli altri.
4. Quarto giro, le eccezioni: adesso che hai la regola di ogni giorno della settimana, rileggi di nuovo ogni mese giorno per giorno (le annotazioni del primo e secondo giro) e confronta ciascun giorno con la regola di quel giorno della settimana. Non guardare solo lo schema generale: un'eccezione è spesso un singolo giorno con un colore, un simbolo, un bordo o uno sfondo diverso dal solito (anche solo leggermente), un giorno barrato, o un giorno senza nessun colore dove la regola ne prevedrebbe uno — un disegno che a prima vista sembra regolare può nascondere due o tre giorni così in un anno intero, quindi guarda con calma tutti i dodici mesi, non fermarti al primo che trovi. Guarda con un'attenzione in più:
   - i giorni delle festività italiane che cadono nell'anno del calendario (1 gennaio, 6 gennaio, Pasqua e Lunedì dell'Angelo, 25 aprile, 1 maggio, 2 giugno, 15 agosto, 1 novembre, 8 dicembre, 25 e 26 dicembre, più l'eventuale festa patronale scritta nel documento): è il caso più comune, ma non l'unico — un comune può spostare la raccolta anche per un altro motivo scritto o disegnato nel calendario;
   - la legenda, le note e il testo a piè di pagina: spesso c'è scritta una regola generale (es. «nei giorni festivi la raccolta è sospesa e viene recuperata il giorno successivo», «i giorni spostati sono segnati con *»); quando c'è, usala insieme a quello che vedi sulla griglia per scrivere le date esatte.
   Per ognuna scrivi la data, l'azione e i tipi coinvolti:
   - "salta": quel giorno non passa (vuoto o assente in "tipi") o non passa un tipo preciso (scrivilo in "tipi").
   - "sposta": la raccolta di quella data è rimandata a un'altra; scrivi la nuova data in "nuova_data" e il tipo spostato in "tipi".
   - "aggiungi": quel giorno passa anche un tipo che la regola normale non prevede; scrivilo in "tipi" (obbligatorio).

Scrivi solo regole ed eccezioni di cui sei sicuro guardando il documento: è meglio ometterle che inventarle. Se il documento non dice nulla sulle festività, né in griglia né nelle note, non inventare un'eccezione solo perché quel giorno è festivo.
- Se vetro e metalli vengono raccolti insieme, in un unico giorno, usa il tipo vetro per quel giorno.
- "giorni" di ogni regola: 0 = domenica, 1 = lunedì, 2 = martedì, 3 = mercoledì, 4 = giovedì, 5 = venerdì, 6 = sabato.
- Le date (ancora, data, nuova_data) sono AAAA-MM-GG; se il documento non scrive l'anno su ogni pagina, usa quello del titolo o dell'intestazione del calendario.
Non inventare nulla che non sia scritto nel documento.`;

const SCHEMA_RACCOLTA = {
  type: 'OBJECT',
  properties: {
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
    eccezioni: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          data: { type: 'STRING' },
          azione: { type: 'STRING', enum: [...AZIONI] },
          tipi: { type: 'ARRAY', items: { type: 'STRING', enum: [...TIPI] } },
          nuova_data: { type: 'STRING', nullable: true },
        },
        required: ['data', 'azione'],
      },
    },
  },
  required: ['regole', 'eccezioni'],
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

function eccezioneLettaDa(v: unknown): EccezioneLetta | null {
  const e = (v ?? {}) as Record<string, unknown>;
  if (!dataValida(e.data) || !AZIONI.includes(e.azione as never)) return null;
  if (e.azione === 'sposta' && !dataValida(e.nuova_data)) return null;
  const eccezione: EccezioneLetta = { data: e.data, azione: e.azione as EccezioneLetta['azione'] };
  if (eccezione.azione === 'sposta') eccezione.nuovaData = e.nuova_data as string;
  if (Array.isArray(e.tipi)) {
    const tipi = [...new Set(e.tipi.filter((t): t is Tipo => TIPI.includes(t as never)))];
    if (tipi.length) eccezione.tipi = tipi;
  }
  if (eccezione.azione === 'aggiungi' && !eccezione.tipi) return null;
  return eccezione;
}

/** Legge la risposta di Gemini: solo regole ed eccezioni che hanno senso. Nessuna trovata → elenchi vuoti (non un errore). */
export function leggiRaccoltaGemini(testo: string): CalendarioLetto | null {
  let d: { regole?: unknown; eccezioni?: unknown };
  try {
    d = JSON.parse(testo);
  } catch {
    return null;
  }
  if (!d || !Array.isArray(d.regole) || !Array.isArray(d.eccezioni)) return null;
  return {
    regole: d.regole.map(regolaLettaDa).filter((x): x is RegolaLetta => !!x),
    eccezioni: d.eccezioni.map(eccezioneLettaDa).filter((x): x is EccezioneLetta => !!x),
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
