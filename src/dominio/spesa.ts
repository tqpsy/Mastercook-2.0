/**
 * Spesa: prezzi osservati, stima del costo della lista e proposta di conferma dal carrello.
 * Il fabbisogno lo calcola il database (comando `ricalcola_spesa`); qui solo ciò che serve a mostrare.
 *
 * Prezzi (R-PRE): ogni riga d'acquisto con un prezzo è un'osservazione. Per una voce si usa la mediana
 * dei prezzi per unità degli ultimi 6 mesi di quell'ingrediente, dichiarata come stima con la data
 * dell'ultima osservazione. Un ingrediente mai comprato con un prezzo non ha prezzo: lo si dice.
 */
import { type Consumo, previstoPortata } from './consumi';
import type { Eccezione, OspitiPasto, Persona, PortataMenu } from './menu';
import type { Indice, Ingrediente } from './ricette';
import { eFresco, giorniTra, type Luogo, stima } from './scadenze';
import type { UnitaBase } from './unita';

export interface VoceSpesa {
  id: string;
  tipo: 'derivata' | 'manuale';
  ingrediente_id: string | null;
  testo: string | null;
  unita: UnitaBase | null;
  quantita_richiesta: number | null;
  quantita_scelta: number | null;
  stato: 'da_acquistare' | 'nel_carrello' | 'acquistata' | 'rimossa';
  non_piu_necessaria: boolean;
  nota: string | null;
  versione?: number;
  in_attesa?: boolean;
}

export interface Acquisto {
  id: string;
  fonte: string;
  data: string;
  negozio: string | null;
  stato: 'confermato' | 'annullato';
  in_attesa?: boolean;
}

export interface RigaAcquisto {
  id: string;
  acquisto_id: string;
  voce_id: string | null;
  ingrediente_id: string | null;
  nome: string | null;
  quantita: number | null;
  unita: UnitaBase | null;
  prezzo: number | null;
  lotto_id: string | null;
  in_attesa?: boolean;
}

export const quantitaVoce = (v: Pick<VoceSpesa, 'quantita_scelta' | 'quantita_richiesta'>) => v.quantita_scelta ?? v.quantita_richiesta;

export interface Osservazione {
  data: string;
  /** Euro per unità base (g, ml, pz). */
  perUnita: number;
  negozio: string | null;
}

/** Le osservazioni di prezzo per ingrediente, dalla più recente; gli acquisti annullati non contano. */
export function prezziOsservati(acquisti: Acquisto[], righe: RigaAcquisto[]): Map<string, Osservazione[]> {
  const validi = new Map(acquisti.filter((a) => a.stato === 'confermato').map((a) => [a.id, a]));
  const mappa = new Map<string, Osservazione[]>();
  for (const r of righe) {
    const a = validi.get(r.acquisto_id);
    if (!a || !r.ingrediente_id || r.prezzo == null || !r.quantita) continue;
    const elenco = mappa.get(r.ingrediente_id) ?? [];
    elenco.push({ data: a.data, perUnita: r.prezzo / r.quantita, negozio: a.negozio });
    mappa.set(r.ingrediente_id, elenco);
  }
  for (const elenco of mappa.values()) elenco.sort((x, y) => y.data.localeCompare(x.data));
  return mappa;
}

export interface PrezzoStimato {
  euro: number;
  /** Data dell'osservazione più recente usata. */
  dal: string;
  osservazioni: number;
}

function mediana(n: number[]): number {
  const s = [...n].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Quanto costerebbe la quantità indicata, o null se non c'è nessun prezzo noto. */
export function stimaPrezzo(osservate: Osservazione[] | undefined, quantita: number | null): PrezzoStimato | null {
  if (!osservate?.length || !quantita) return null;
  const ultima = osservate[0].data;
  const recenti = osservate.filter((o) => giorniTra(o.data, ultima) <= 183);
  return { euro: Math.round(mediana(recenti.map((o) => o.perUnita)) * quantita * 100) / 100, dal: ultima, osservazioni: recenti.length };
}

export interface TotaleStimato {
  euro: number;
  voci: number;
  senzaPrezzo: number;
}

/** Il costo stimato delle voci, contando solo quelle con un prezzo e dicendo quante mancano. */
export function totaleStimato(voci: VoceSpesa[], prezzi: Map<string, Osservazione[]>): TotaleStimato {
  let euro = 0;
  let senza = 0;
  for (const v of voci) {
    const p = v.ingrediente_id ? stimaPrezzo(prezzi.get(v.ingrediente_id), quantitaVoce(v)) : null;
    if (p) euro += p.euro;
    else senza++;
  }
  return { euro: Math.round(euro * 100) / 100, voci: voci.length, senzaPrezzo: senza };
}

export interface RigaDaConfermare {
  id: string;
  voce_id: string | null;
  ingrediente_id: string | null;
  nome: string | null;
  quantita: number | null;
  unita: UnitaBase | null;
  prezzo: number | null;
  lotto_id: string;
  luogo: Luogo;
  data_limite?: string;
  tipo_data: 'stimata' | 'sconosciuta';
  fonte_data?: 'app';
  calcolata_il?: string;
}

/**
 * Le righe proposte per confermare ciò che è nel carrello: ogni voce diventa una riga, in casa nel
 * luogo abituale dell'ingrediente. Per lo sfuso (frutta, verdura, pane) la data è stimata e marcata;
 * per il resto resta sconosciuta: la si scrive dopo, dalla confezione.
 */
export function righeDaConfermare(
  voci: VoceSpesa[],
  ingrediente: (id: string) => Ingrediente | undefined,
  oggi: string,
  nuovoId: () => string,
  adesso = new Date(),
): RigaDaConfermare[] {
  return voci.map((v) => {
    const ing = v.ingrediente_id ? ingrediente(v.ingrediente_id) : undefined;
    const luogo: Luogo = ing?.luogo ?? 'dispensa';
    const s = ing && eFresco(ing) ? stima(ing, luogo, oggi, adesso) : null;
    return {
      id: nuovoId(),
      voce_id: v.id,
      ingrediente_id: v.ingrediente_id,
      nome: v.ingrediente_id ? null : v.testo,
      quantita: quantitaVoce(v),
      unita: v.unita,
      prezzo: null,
      lotto_id: nuovoId(),
      luogo,
      ...(s ? { data_limite: s.data_limite, tipo_data: 'stimata' as const, fonte_data: 'app' as const, calcolata_il: s.calcolata_il } : { tipo_data: 'sconosciuta' as const }),
    };
  });
}

export interface PiattoDellaVoce {
  data: string;
  titolo: string;
}

/**
 * Per ogni ingrediente, i piatti dei giorni scelti che lo usano (in ordine di giorno, senza ripetizioni):
 * si ricostruisce dal menu perché la voce della lista non salva il piatto d'origine. Gli avanzi non contano.
 * Una voce generica (pasta) prende anche i piatti che usano un ingrediente più specifico (spaghetti).
 */
export function piattiPerIngrediente(
  indice: Indice,
  portate: PortataMenu[],
  giorni: string[],
  persone: Persona[],
  eccezioni: Eccezione[],
  ospiti: OspitiPasto[],
): Map<string, PiattoDellaVoce[]> {
  const risultato = new Map<string, PiattoDellaVoce[]>();
  const ordinate = portate.filter((p) => giorni.includes(p.data) && !p.avanzo_di && p.ricetta_id).sort((a, b) => a.data.localeCompare(b.data));
  for (const p of ordinate) {
    const titolo = indice.perId.get(p.ricetta_id as string)?.titolo ?? p.testo ?? 'Piatto';
    for (const c of previstoPortata(indice, p, persone, eccezioni, portate, ospiti)) {
      for (const id of indice.antenati(c.ingrediente_id)) {
        const elenco = risultato.get(id) ?? [];
        if (!elenco.some((x) => x.titolo === titolo)) elenco.push({ data: p.data, titolo });
        risultato.set(id, elenco);
      }
    }
  }
  return risultato;
}

export interface BisognoDelGiorno {
  ingrediente_id: string;
  unita: UnitaBase;
  /** Quanto chiedono i piatti. */
  serve: number;
  /** Quanto ne copre la casa. */
  inCasa: number;
  /** Quanto manca: da comprare. */
  manca: number;
}

/**
 * La spesa di alcune portate (quelle di oggi non ancora confermate), con lo stesso calcolo di `ricalcola_spesa`:
 * la casa copre prima gli ingredienti più specifici (spaghetti), poi quelli generici (pasta), usando prima
 * i lotti che scadono prima. Gli avanzi non si comprano.
 */
export function spesaDelGiorno(
  indice: Indice,
  portate: PortataMenu[],
  persone: Persona[],
  eccezioni: Eccezione[],
  tutte: PortataMenu[],
  ospiti: OspitiPasto[],
  lotti: { id: string; ingrediente_id: string; unita: string; quantita: number; data_limite: string | null; livello?: string | null }[],
): BisognoDelGiorno[] {
  const somme = new Map<string, Consumo>();
  for (const p of portate) {
    if (p.avanzo_di) continue;
    for (const c of previstoPortata(indice, p, persone, eccezioni, tutte, ospiti)) {
      const k = `${c.ingrediente_id}|${c.unita}`;
      const prima = somme.get(k);
      somme.set(k, prima ? { ...prima, quantita: prima.quantita + c.quantita } : { ...c });
    }
  }
  // A occhio (formaggio, olio…): basta, salvo l'ultimo pezzo che sta per finire. Come `basta_a_occhio` nel database.
  const aOcchio = lotti.filter((l) => l.livello && l.quantita > 0);
  const basta = (id: string) => {
    const qui = aOcchio.filter((l) => indice.antenati(l.ingrediente_id).includes(id));
    return qui.reduce((t, l) => t + l.quantita, 0) > 1 || qui.some((l) => l.livello !== 'finendo');
  };
  const ordinati = lotti.filter((l) => !l.livello).sort((a, b) => (a.data_limite ?? '9999').localeCompare(b.data_limite ?? '9999'));
  const usato = new Map<string, number>();
  const bisogni = [...somme.values()]
    .filter((c) => c.quantita > 0)
    .sort((a, b) => indice.antenati(b.ingrediente_id).length - indice.antenati(a.ingrediente_id).length || a.ingrediente_id.localeCompare(b.ingrediente_id));
  return bisogni
    .map((b) => {
      let resta = b.unita !== 'pz' && basta(b.ingrediente_id) ? 0 : b.quantita;
      for (const l of ordinati) {
        if (resta <= 0) break;
        if (l.unita !== b.unita || !indice.antenati(l.ingrediente_id).includes(b.ingrediente_id)) continue;
        const prendo = Math.min(resta, l.quantita - (usato.get(l.id) ?? 0));
        if (prendo <= 0) continue;
        usato.set(l.id, (usato.get(l.id) ?? 0) + prendo);
        resta -= prendo;
      }
      // Come `ricalcola_spesa`: se la casa copre quasi tutto, meno di mezzo pezzo che manca non si compra.
      const peso = indice.ingrediente(b.ingrediente_id)?.peso_pz;
      const poco = resta > 0 && resta < b.quantita && b.unita === 'g' && !!peso && resta < peso / 2;
      const tondo = (x: number) => Math.round(x * 10) / 10;
      return { ingrediente_id: b.ingrediente_id, unita: b.unita, serve: tondo(b.quantita), inCasa: tondo(b.quantita - Math.max(resta, 0)), manca: poco ? 0 : tondo(Math.max(resta, 0)) };
    })
    .sort((a, b) => indice.nome(a.ingrediente_id).localeCompare(indice.nome(b.ingrediente_id), 'it'));
}

/**
 * I giorni per cui si fa la spesa, dentro la finestra della lista (da oggi in avanti). La scelta è della
 * famiglia (`impostazioni.spesa_giorni`); i giorni ormai passati non contano. Senza scelta, o se nessun
 * giorno scelto è ancora nella finestra, si fa la spesa per tutti.
 */
export function giorniScelti(finestra: string[], salvati: unknown): string[] {
  const scelti = Array.isArray(salvati) ? finestra.filter((g) => salvati.includes(g)) : [];
  return scelti.length ? scelti : finestra;
}

/** I dati di `ricalcola_spesa`: con tutti i giorni della finestra non si mandano i giorni (vale tutto il periodo). */
export function periodoSpesa(finestra: string[], scelti: string[]): { dal: string; al: string; giorni?: string[] } {
  const dal = finestra[0];
  const al = finestra[finestra.length - 1];
  const giorni = finestra.filter((g) => scelti.includes(g));
  return giorni.length === 0 || giorni.length === finestra.length ? { dal, al } : { dal, al, giorni };
}
