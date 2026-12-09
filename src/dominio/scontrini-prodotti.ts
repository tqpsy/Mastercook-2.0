/**
 * Dalla riga dello scontrino al prodotto: l'ingrediente più probabile per una descrizione, la quantità da caricare in casa,
 * e ciò che Open Food Facts dice di un codice a barre.
 */
import { type Indice, type Ingrediente, normalizza } from './ricette';
import { formatoDaDescrizione } from './scontrini-righe';
import type { RigaLetta } from './scontrini-tipi';
import type { UnitaBase } from './unita';

const PAROLE_VUOTE = new Set(['gr', 'kg', 'ml', 'cl', 'lt', 'pz', 'conf', 'bio', 'gr', 'x', 'al', 'di', 'da', 'con', 'in', 'e', 'il', 'la', 'le', 'per', 'tipo']);

/** Le parole della descrizione che dicono qualcosa: senza numeri, unità di misura e parole vuote. */
export function parole(descrizione: string): string[] {
  return normalizza(descrizione)
    .split(' ')
    .filter((p) => p.length >= 3 && !/\d/.test(p) && !PAROLE_VUOTE.has(p));
}

/** La chiave della memoria delle correzioni per questa descrizione: le stesse parole con cui si indovina, unite. */
export function chiaveMemoria(descrizione: string): string {
  return parole(descrizione).join(' ');
}

/**
 * Ciò che sullo scontrino non è un alimento né una scorta di casa: sacchetti del banco e shopper, sacchi della
 * spazzatura, abiti, spazzolino e collutorio.
 * Mai un ingrediente: il prefisso di una parola («dent» come dentice, «sacchetto» come ghiaccio) li farebbe entrare in casa.
 */
const NON_ALIMENTO =
  /\b(SHOPPER|SACCHETTO DI CONFEZ\w*|NS SACCHETTO|SACCH\.? ?ORTOFR\w*|SACCHETTO COMPOST\w*|IMMONDIZIA|SPAZZATURA|GONNA|CARDIGAN|MAGLIA|MAGLIETTA|CAMICIA|CAMICETTA|PANTALON\w*|GIACCA|CALZINI|COLLANT|MENTADENT|COLLUTORIO|DENTIFRICIO|TESTINE|SALVASLIP)\b/;

/**
 * L'ingrediente più probabile per una descrizione dello scontrino, o undefined se non c'è un buon candidato.
 * `memoria`: le correzioni già fatte dalla famiglia (chiave → ingrediente_id, da `chiaveMemoria`); una già decisa
 * vince sempre, anche su «non è cibo» e sull'euristica.
 */
export function suggerisciIngrediente(descrizione: string, indice: Indice, memoria?: ReadonlyMap<string, string>): Ingrediente | undefined {
  const p = parole(descrizione);
  const ricordato = memoria?.get(p.join(' '));
  if (ricordato) {
    const ing = indice.ingrediente(ricordato);
    if (ing) return ing;
  }
  if (NON_ALIMENTO.test(descrizione.toUpperCase())) return undefined;
  const tentativi = [p.join(' '), ...p.slice(0, -1).map((x, i) => `${x} ${p[i + 1]}`), ...p, ...p.filter((x) => x.length >= 5).map((x) => x.slice(0, -1))];
  // Quante parole della descrizione ha il nome (o sinonimo) che ne ha di più: «macinato tacchino pollo»
  // è il macinato di pollo o tacchino, non la carne macinata, anche se «macinato» da solo è quella.
  // A parità di parole in comune vince il nome con meno parole in più: «petto di pollo» è il petto di pollo, non «petto di pollo arrosto».
  // Il punteggio massimo, e se a darlo è stata davvero una parola della descrizione o solo la coincidenza del
  // prefisso («bocconcino» non ha parole in comune né con «mozzarella» né con «spezzatino»: 0 parole vere per tutti e
  // due, pareggio vero).
  const comuni = (i: Ingrediente): [number, number] =>
    [i.nome, ...i.sinonimi]
      .map((n) => normalizza(n).split(' '))
      // Una parola della descrizione attaccata alla successiva («LATTEA.Q.») conta come se finisse lì, non come se non
      // ci fosse: la stessa tolleranza, sulla stessa lunghezza minima, dei tentativi (sopra) con l'ultima lettera tolta.
      .map((w): [number, number] => { const c = p.filter((x) => w.includes(x) || (x.length >= 5 && w.includes(x.slice(0, -1)))).length; return [c * 100 - (w.length - c), c]; })
      .reduce((a, b) => (b[0] > a[0] ? b : a));
  // Due passate: prima solo le parole intere (o con almeno 5 lettere in comune), poi anche i prefissi corti. Un'abbreviazione
  // corta («VALT» del «VALT LATTE» di Iperal) è l'inizio di «valtellina» (bresaola): se vincesse subito sulla coppia di parole,
  // coprirebbe la parola vera («latte») che viene dopo.
  for (const stretto of [true, false]) {
    for (const t of tentativi) {
      if (!t) continue;
      // Solo se una parola del nome inizia con il testo cercato: «latte» sì, «atte» no. Nella passata stretta un testo corto
      // (meno di 5 lettere) vale solo come parola intera o come inizio del nome («yog» di yogurt), non di un sinonimo
      // («valt» di «bresaola della valtellina»).
      const primo = t.split(' ')[0];
      const corto = stretto && primo.length < 5;
      const inizia = (n: string, daNome: boolean) => normalizza(n).split(' ').some((w) => (corto && !daNome ? w === primo : w.startsWith(primo)));
      const buoni = indice.cercaIngredienti(t).filter((i) => inizia(i.nome, true) || i.sinonimi.some((n) => inizia(n, false)));
      if (!buoni.length) continue;
      // A parità di punteggio resta il primo della ricerca (nome uguale prima di nome che inizia così): è comunque un
      // indizio vero, anche debole. Ma se il massimo non ha nemmeno una parola vera in comune, e più prodotti diversi
      // arrivano lì solo per coincidenza, non si indovina: meglio lasciare la riga scritta com'è, da correggere a mano.
      const punti = Math.max(...buoni.map((i) => comuni(i)[0]));
      const migliori = buoni.filter((i) => comuni(i)[0] === punti);
      if (migliori.every((i) => comuni(i)[1] === 0) && new Set(migliori.map((i) => i.id)).size > 1) return undefined;
      return migliori[0];
    }
  }
  return undefined;
}

/** La quantità da caricare in casa per una riga, nell'unità base dell'ingrediente, o null se non si sa. */
export function quantitaProposta(riga: RigaLetta, ingrediente: Pick<Ingrediente, 'dimensione' | 'peso_pz'>): { quantita: number; unita: UnitaBase } | null {
  if (ingrediente.dimensione === 'massa' && riga.grammi) return { quantita: riga.grammi, unita: 'g' };
  const base: UnitaBase = ingrediente.dimensione === 'massa' ? 'g' : ingrediente.dimensione === 'volume' ? 'ml' : 'pz';
  if (riga.formato && riga.formato.unita === base) return { quantita: riga.formato.quantita * (riga.pezzi ?? 1), unita: base };
  if (base === 'pz') return { quantita: riga.pezzi ?? 1, unita: 'pz' };
  // «ZUCCHINE 3 x 0,60»: si conta a pezzi, se si sa quanto pesa un pezzo (diventano grammi all'importazione).
  if (ingrediente.peso_pz && riga.pezzi) return { quantita: riga.pezzi, unita: 'pz' };
  return null;
}

/** Ciò che Open Food Facts dice di un codice a barre: solo nome e formato, da confermare. */
export interface ProdottoEsterno {
  nome: string;
  formato?: { quantita: number; unita: UnitaBase };
}

/** Legge la risposta di Open Food Facts (api/v3/product, accetta anche la v2); undefined se il prodotto non c'è. */
export function daOpenFoodFacts(risposta: unknown): ProdottoEsterno | undefined {
  const r = risposta as { status?: unknown; product?: Record<string, unknown> } | null;
  const p = r?.product;
  if (!p || r?.status === 0 || r?.status === 'failure') return undefined;
  const nome = [p.product_name_it, p.product_name, p.generic_name_it].find((x): x is string => typeof x === 'string' && x.trim() !== '')?.trim();
  if (!nome) return undefined;
  const marca = typeof p.brands === 'string' ? p.brands.split(',')[0].trim() : '';
  const tutto = marca && !nome.toLowerCase().includes(marca.toLowerCase()) ? `${nome} ${marca}` : nome;
  const q = Number(p.product_quantity);
  const u = String(p.product_quantity_unit ?? '').toLowerCase();
  let formato: ProdottoEsterno['formato'];
  if (q > 0 && (u === 'g' || u === 'ml')) formato = { quantita: q, unita: u };
  else if (typeof p.quantity === 'string') formato = formatoDaDescrizione(p.quantity);
  return { nome: tutto.slice(0, 120), ...(formato ? { formato } : {}) };
}

