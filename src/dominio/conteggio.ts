/**
 * Come si conta un prodotto in casa. Due modi soltanto:
 * - «pezzi»: si usa intero (mozzarella, uova, scatolette, latte). La ricetta toglie pezzi interi.
 * - «confezione»: si apre e si usa più volte, con lo stato della confezione aperta (pasta, riso, olio, sale…).
 * Il modo lo decide il catalogo, per gruppo (sottocategoria) con le eccezioni dei singoli ingredienti, e si può
 * correggere per prodotto. Le scelte sono quelle fatte con Luca nella revisione del catalogo (10/12/2026).
 * Il peso di un pezzo non sta qui: si impara dagli scontrini (`confezione` del lotto).
 */
export type ModoConteggio = 'pezzi' | 'confezione';

const P: ModoConteggio = 'pezzi';
const C: ModoConteggio = 'confezione';

/** Il modo di ogni gruppo del catalogo, con la chiave `reparto|sottocategoria`. */
export const MODO_PER_GRUPPO: Readonly<Record<string, ModoConteggio>> = {
  'bevande|Acqua e bibite': P,
  'bevande|Vino, birra e alcolici': C,
  'carne|Altre carni': P,
  'carne|Maiale': P,
  'carne|Manzo e vitello': P,
  'carne|Pollo e tacchino': P,
  'casa|Casa e igiene': P,
  'colazione|Caffè, tè e tisane': C,
  'colazione|Colazione': C,
  'colazione|Frutta secca': C,
  'colazione|Per fare i dolci': C,
  'colazione|Snack e dolciumi': C,
  'condimenti|Brodi e insaporitori': C,
  'condimenti|Olio e aceto': C,
  'condimenti|Sale e spezie': C,
  'condimenti|Salse': C,
  'conserve|Legumi': C,
  'conserve|Pesce in scatola': P,
  'conserve|Pomodoro': C,
  'conserve|Sott’oli, sottaceti e verdure in vasetto': C,
  'conserve|Sughi e creme pronte': C,
  'frutta_verdura|Cavoli': C,
  'frutta_verdura|Erbe aromatiche': C,
  'frutta_verdura|Frutta': P,
  'frutta_verdura|Funghi': C,
  'frutta_verdura|Insalate e verdure a foglia': C,
  'frutta_verdura|Ortaggi': P,
  'frutta_verdura|Patate e tuberi': P,
  'gastronomia|Avanzi': P,
  'gastronomia|Formaggi freschi': P,
  'gastronomia|Formaggi morbidi ed erborinati': C,
  'gastronomia|Formaggi stagionati e da grattugiare': C,
  'gastronomia|Gastronomia': P,
  'gastronomia|Salumi': C,
  'latticini|Bevande vegetali': C,
  'latticini|Burro e panna': C,
  'latticini|Latte': C,
  'latticini|Uova': P,
  'latticini|Yogurt e dessert': P,
  'pane_forno|Impasti pronti': P,
  'pane_forno|Pane': P,
  'pane_forno|Sostituti del pane': C,
  'pasta_riso|Cereali in chicchi': C,
  'pasta_riso|Farine e lieviti': C,
  'pasta_riso|Pasta e riso orientali': C,
  'pasta_riso|Pasta fresca e gnocchi': C,
  'pasta_riso|Pasta secca': C,
  'pasta_riso|Riso': C,
  'pesce|Crostacei': P,
  'pesce|Misti, affumicati e conservati': P,
  'pesce|Molluschi': P,
  'pesce|Pesce azzurro': P,
  'pesce|Pesce fresco': P,
  'pesce|Polpi, calamari e seppie': P,
  'surgelati|Pesce e carne surgelati': C,
  'surgelati|Piatti pronti e dolci surgelati': C,
  'surgelati|Verdure surgelate': C,
};

/** Gli ingredienti che si contano diversamente dal loro gruppo. */
export const ECCEZIONI_MODO: Readonly<Record<string, ModoConteggio>> = {
  // Cavoli: il gruppo è a confezione (verza, cavolini), questi si comprano interi.
  'ing:broccoli': P,
  'ing:cavolfiore': P,
  'ing:romanesco': P,
  'ing:cavolo_cappuccio': P,
  'ing:cavolo_nero': P,
  // Pane: il pane si compra intero, ma pancarrè e pangrattato si usano a fette o a manciate.
  'ing:pancarre': C,
  'ing:pane_grattugiato': C,
  'ing:panko': C,
  // Formaggi freschi: solo mozzarelle e burrata si usano intere; gli altri si aprono e si usano più volte.
  'ing:ricotta': C,
  'ing:mascarpone': C,
  'ing:spalmabile': C,
  'ing:feta': C,
  'ing:stracciatella': C,
  'ing:stracchino': C,
  'ing:robiola': C,
  'ing:fiocchi_latte': C,
  'ing:primosale': C,
  'ing:paneer': C,
  // Pesce: pescato e molluschi si comprano a retina o a vaschetta e si usano più volte; il resto del gruppo è a pezzi.
  'ing:pesce_frittura': C,
  'ing:acciughe': C,
  'ing:sardine': C,
  'ing:aguglia': C,
  'ing:cozze': C,
  'ing:vongole': C,
  'ing:telline': C,
  'ing:cannolicchi': C,
  'ing:fasolari': C,
  'ing:moscardini': C,
  'ing:calamari': C,
  'ing:totani': C,
  'ing:seppie': C,
  'ing:gamberi': C,
  'ing:mazzancolle': C,
  'ing:canocchie': C,
  'ing:frutti_mare': C,
  'ing:salmone_affumicato': C,
  'ing:pesce_affumicato': C,
  'ing:baccala': C,
  'ing:bottarga': C,
  'ing:surimi': C,
  // Latte: si compra in bottiglie intere.
  'ing:latte': P,
  'ing:latte_senza_lattosio': P,
  // Barattoli e brik che si usano interi.
  'ing:latte_cocco': P,
  'ing:sugo_pronto': P,
  'ing:ragu_pronto': P,
  'ing:panna': P,
  'ing:besciamella': P,
};

export interface IngredientePerModo {
  id: string;
  reparto?: string | null;
  sottocategoria?: string | null;
  dimensione: 'massa' | 'volume' | 'pezzi';
}

/**
 * Come si conta un ingrediente: l'eccezione del singolo ingrediente, poi il modo del suo gruppo; le cose che si contano
 * per natura (dimensione «pezzi»: uova, carta igienica) sono a pezzi. `null` se non si sa (ingrediente della famiglia
 * senza gruppo): allora l'app chiede una volta «Come lo conti?» e ricorda la risposta.
 */
export function modoDiConteggio(ing: IngredientePerModo, corretti?: ReadonlyMap<string, ModoConteggio>): ModoConteggio | null {
  const scelto = corretti?.get(ing.id);
  if (scelto) return scelto;
  const eccezione = ECCEZIONI_MODO[ing.id];
  if (eccezione) return eccezione;
  const gruppo = ing.reparto && ing.sottocategoria ? MODO_PER_GRUPPO[`${ing.reparto}|${ing.sottocategoria}`] : undefined;
  if (gruppo) return gruppo;
  return ing.dimensione === 'pezzi' ? P : null;
}

/** Cosa è successo con un prodotto dopo averlo usato in una ricetta, per capire se è contato nel modo sbagliato. */
export type EsitoUso = 'finita_subito' | 'resto_parziale' | 'altro';

/** Quante volte di fila deve succedere la stessa cosa prima di proporre di cambiare il modo di contare. */
export const VOLTE_PER_SUGGERIRE = 2;

/**
 * Propone di cambiare il modo di contare un prodotto quando l'uso lo smentisce di fila: un prodotto a confezione che si
 * segna «finita» subito dopo l'uso si usa intero (a pezzi); un prodotto a pezzi di cui resta sempre un resto si apre e
 * si usa più volte (a confezione). `storico` ha gli esiti più recenti per ultimi. Restituisce il nuovo modo da proporre,
 * o `null` se non c'è motivo.
 */
export function suggerisciCambioModo(modo: ModoConteggio, storico: readonly EsitoUso[]): ModoConteggio | null {
  const ultimi = storico.slice(-VOLTE_PER_SUGGERIRE);
  if (ultimi.length < VOLTE_PER_SUGGERIRE) return null;
  if (modo === 'confezione' && ultimi.every((e) => e === 'finita_subito')) return 'pezzi';
  if (modo === 'pezzi' && ultimi.every((e) => e === 'resto_parziale')) return 'confezione';
  return null;
}

/** Un movimento di un lotto, come sta nella vista: quanto basta per riconoscere come è finita una confezione. */
export interface MovimentoUso {
  lotto_id: string;
  causale: string;
  variazione: number;
  nota?: string | null;
  creato_il?: string | null;
}

/**
 * Gli esiti di uso di un prodotto, dal più vecchio al più recente: una confezione che dopo un pasto («Pasto del …») è
 * stata segnata «Finita» a mano (consumo senza nota) e ora non ha più niente è `finita_subito`; ogni altra confezione
 * finita è `altro`. Le confezioni ancora in casa non contano. `movimenti` sono quelli dei lotti di un solo prodotto.
 */
export function esitiDiUso(movimenti: readonly MovimentoUso[]): EsitoUso[] {
  const perLotto = new Map<string, MovimentoUso[]>();
  for (const m of movimenti) perLotto.set(m.lotto_id, [...(perLotto.get(m.lotto_id) ?? []), m]);
  const chiusi: { quando: string; esito: EsitoUso }[] = [];
  for (const ms of perLotto.values()) {
    ms.sort((a, b) => String(a.creato_il ?? '').localeCompare(String(b.creato_il ?? '')));
    const resto = ms.reduce((t, m) => t + m.variazione, 0);
    const ultimo = ms[ms.length - 1];
    if (resto > 0.0005 || ultimo.causale !== 'consumo') continue;
    const prima = ms[ms.length - 2];
    const manuale = !ultimo.nota;
    const dopoPasto = !!prima && prima.causale === 'consumo' && !!prima.nota?.startsWith('Pasto del');
    chiusi.push({ quando: String(ultimo.creato_il ?? ''), esito: manuale && dopoPasto ? 'finita_subito' : 'altro' });
  }
  return chiusi.sort((a, b) => a.quando.localeCompare(b.quando)).map((c) => c.esito);
}

/** Le scelte della famiglia («Come la conti?») lette dalle impostazioni: ingrediente → modo. Valori strani si ignorano. */
export function modiCorrettiDa(impostazioni: unknown): Map<string, ModoConteggio> {
  const r = (impostazioni as Record<string, unknown> | null | undefined)?.modi_conteggio;
  if (!r || typeof r !== 'object') return new Map();
  return new Map(Object.entries(r as Record<string, unknown>).filter((e): e is [string, ModoConteggio] => e[1] === 'pezzi' || e[1] === 'confezione'));
}
