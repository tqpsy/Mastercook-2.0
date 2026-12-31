/**
 * Dopo un pasto: cosa cambia in casa, detto in confezioni e pezzi («com'era → com'è»). Il server toglie grammi dai lotti;
 * qui si calcola quanto togliere perché i conti tornino con ciò che si vede: a pezzi si tolgono pezzi interi (una
 * mozzarella da 125 g per 100 g di ricetta è una mozzarella), a confezione si toglie il peso esatto e il livello della
 * confezione aperta si ricalcola. Calcolo puro: la schermata lo mostra e la persona lo corregge con un tocco.
 */
import { type LottoContato, raggruppa } from './confezioni';
import { type ModoConteggio, modoDiConteggio } from './conteggio';
import type { Consumo } from './consumi';
import type { Indice } from './ricette';
import { contaPezzi, scaricaPezzi } from './scaricoConfezioni';
import { type Stato, statiDelGruppo } from './stato';

const arrotonda = (n: number) => Math.round(n * 1000) / 1000;

/** Come sta un ingrediente in casa: un numero di pezzi, oppure una confezione dopo l'altra con il suo livello. */
export type StatoCasa = { tipo: 'pezzi'; n: number } | { tipo: 'confezioni'; stati: (Stato | null)[] };

export interface RigaDopoPasto {
  ingrediente_id: string;
  unita: Consumo['unita'];
  modo: ModoConteggio | null;
  /** Quanto chiede la ricetta. */
  previsto: number;
  /** Quanto togliere davvero dalla casa (pezzi interi a pezzi); è ciò che si manda al database. */
  usata: number;
  prima: StatoCasa;
  dopo: StatoCasa;
  /** Quanto non si trova in casa (nell'unità del consumo): da comprare. */
  mancante: number;
}

export type LottoPasto = LottoContato & { livello?: string | null };

/** Il lotto che scade prima per primo, come fa il database. */
const perScadenza = (a: LottoPasto, b: LottoPasto) => (a.data_limite ?? '9999').localeCompare(b.data_limite ?? '9999') || a.id.localeCompare(b.id);

function statoCasa(lotti: LottoPasto[], modo: ModoConteggio | null): StatoCasa {
  const aperti = lotti.filter((l) => l.quantita > 0);
  if (modo === 'pezzi') return { tipo: 'pezzi', n: contaPezzi(aperti) };
  return { tipo: 'confezioni', stati: raggruppa(aperti).flatMap((g) => statiDelGruppo(g).map((c) => c.stato)) };
}

/**
 * Cosa succede in casa per i consumi di un pasto. Ritorna le righe (una per ingrediente trovato in casa o mancante) e i
 * lotti com'erano dopo, per chi deve calcolare il pasto successivo sugli stessi lotti.
 */
export function dopoPasto(consumi: readonly Consumo[], lotti: readonly LottoPasto[], indice: Indice, modi?: ReadonlyMap<string, ModoConteggio>): { righe: RigaDopoPasto[]; lottiDopo: LottoPasto[] } {
  let attuali = lotti.map((l) => ({ ...l }));
  const righe: RigaDopoPasto[] = [];
  for (const c of consumi) {
    if (c.ingrediente_id === 'ing:avanzo') continue;
    const ing = indice.ingrediente(c.ingrediente_id);
    // I prodotti a occhio (vecchio sistema) non si scalano dalle ricette.
    const candidati = attuali.filter((l) => !l.livello && l.quantita > 0 && l.unita === c.unita && indice.antenati(l.ingrediente_id).includes(c.ingrediente_id)).sort(perScadenza);
    const modo = ing ? modoDiConteggio(ing, modi) : null;
    const prima = statoCasa(candidati, modo);
    let prese: { lotto_id: string; quantita: number }[];
    let mancante: number;
    if (modo === 'pezzi' && c.unita !== 'pz') {
      const e = scaricaPezzi(candidati, c.quantita);
      prese = e.prese;
      mancante = e.mancante;
    } else {
      prese = [];
      let resta = c.quantita;
      for (const l of candidati) {
        if (resta <= 0) break;
        const x = Math.min(resta, l.quantita);
        prese.push({ lotto_id: l.id, quantita: x });
        resta -= x;
      }
      mancante = arrotonda(Math.max(0, resta));
    }
    const tolto = new Map(prese.map((p) => [p.lotto_id, p.quantita]));
    attuali = attuali.map((l) => (tolto.has(l.id) ? { ...l, quantita: arrotonda(l.quantita - tolto.get(l.id)!) } : l));
    const dopoLotti = candidati.map((l) => attuali.find((x) => x.id === l.id)!);
    righe.push({
      ingrediente_id: c.ingrediente_id,
      unita: c.unita,
      modo,
      previsto: c.quantita,
      usata: arrotonda(prese.reduce((t, p) => t + p.quantita, 0) + mancante),
      prima,
      dopo: statoCasa(dopoLotti, modo),
      mancante,
    });
  }
  return { righe, lottiDopo: attuali };
}

/** Una riga uguale prima e dopo non cambia niente in casa: non c'è niente da far vedere. */
export const cambiaInCasa = (r: RigaDopoPasto): boolean => JSON.stringify(r.prima) !== JSON.stringify(r.dopo) || r.mancante > 0;
