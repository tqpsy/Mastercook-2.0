/**
 * Dalla ricetta alle confezioni. La ricetta chiede grammi (o ml); la casa conta pezzi e confezioni.
 * - A pezzi (`scaricaPezzi`): si tolgono pezzi interi, arrotondando per eccesso: se la ricetta chiede 250 g e un pezzo
 *   è da 125 g, se ne tolgono 2; con 60 g se ne toglie 1. Un piccolo scarto non conta (130 g su 125 g è ancora 1 pezzo).
 * - A confezione: si toglie dalla confezione aperta (prima la più vuota), poi dalle altre (`daPrendere`), e lo stato
 *   della confezione aperta si ricalcola da quanto resta (`stato.ts`).
 * - Spesa (`confezioniDaComprare`): quante confezioni servono per coprire quello che manca, sempre per eccesso.
 * Tutto è calcolo puro: l'app mostra il risultato e lo si corregge con un tocco.
 */
import { daPrendere, type Gruppo, type LottoContato, type Presa, taglia } from './confezioni';

/** Scarto che si perdona quando si arrotonda per eccesso: 5 % di un pezzo o di una confezione. */
export const TOLLERANZA = 0.05;
const EPS = 1e-9;

const arrotonda = (n: number) => Math.round(n * 1000) / 1000;

/** Quanti pezzi interi toglie un consumo `quanto` di pezzi da `pezzo` ciascuno: per eccesso, almeno uno se si usa qualcosa. */
export function pezziDaConsumo(quanto: number, pezzo: number): number {
  if (!(quanto > 0) || !(pezzo > 0)) return 0;
  return Math.max(1, Math.ceil(quanto / pezzo - TOLLERANZA - EPS));
}

/** Quanti pezzi ci sono in casa nei lotti: un pezzo iniziato conta come un pezzo. */
export function contaPezzi(lotti: readonly Pick<LottoContato, 'quantita' | 'confezione'>[]): number {
  return lotti.reduce((t, l) => t + (l.quantita > 0 ? Math.max(1, Math.ceil(l.quantita / taglia(l) - EPS)) : 0), 0);
}

export interface EsitoScarico {
  /** Quanto togliere da quale lotto. */
  prese: Presa[];
  /** Pezzi tolti (solo a pezzi). */
  pezzi: number;
  /** Quanto della richiesta non ha trovato in casa (nell'unità del lotto): da comprare. */
  mancante: number;
}

/**
 * Scarico a pezzi: toglie pezzi interi, prima dai lotti che scadono prima. `quanto` nell'unità del lotto (g o ml); il pezzo
 * è la `confezione` del lotto (quanto contiene un pezzo), o tutto il lotto se non lo si sa.
 */
export function scaricaPezzi(lotti: readonly LottoContato[], quanto: number): EsitoScarico {
  const ordine = lotti.filter((l) => l.quantita > 0).sort((a, b) => (a.data_limite ?? '9999').localeCompare(b.data_limite ?? '9999') || a.id.localeCompare(b.id));
  if (!ordine.length) return { prese: [], pezzi: 0, mancante: Math.max(0, quanto) };
  let resta = pezziDaConsumo(quanto, taglia(ordine[0]));
  const voluti = resta;
  const prese: Presa[] = [];
  for (const l of ordine) {
    if (resta <= 0) break;
    const t = taglia(l);
    const disponibili = Math.max(1, Math.ceil(l.quantita / t - EPS));
    const n = Math.min(resta, disponibili);
    prese.push({ lotto_id: l.id, quantita: arrotonda(Math.min(l.quantita, n * t)) });
    resta -= n;
  }
  return { prese, pezzi: voluti - resta, mancante: resta > 0 ? arrotonda(resta * taglia(ordine[0])) : 0 };
}

/** Scarico a confezione: dalla confezione aperta (la più vuota per prima), poi dalle altre. */
export function scaricaConfezioni(g: Gruppo<LottoContato>, quanto: number): EsitoScarico {
  const prese = daPrendere(g, quanto);
  const tolto = prese.reduce((t, p) => t + p.quantita, 0);
  return { prese, pezzi: 0, mancante: arrotonda(Math.max(0, quanto - tolto)) };
}

/**
 * Quante confezioni (o pezzi) comprare perché `serve` sia coperto avendo in casa `inCasa`: per eccesso, con lo stesso
 * piccolo scarto perdonato. `taglia` è quanto contiene una confezione.
 */
export function confezioniDaComprare(serve: number, inCasa: number, taglia: number): number {
  const manca = serve - Math.max(0, inCasa);
  if (!(manca > 0) || !(taglia > 0)) return 0;
  return Math.max(1, Math.ceil(manca / taglia - TOLLERANZA - EPS));
}
