/**
 * Quanto resta di una confezione aperta, in sei stati: tanto, più di metà, metà, meno di metà, poco, finita.
 * Lo stato non si scrive mai a mano: lo calcola l'app da quanto resta (in grammi, ml o pezzi) rispetto a quanto
 * conteneva la confezione. Per correggerlo si sceglie uno stato e l'app porta la quantità al centro della sua fascia.
 *
 * Fasce (quanto resta): tanto 80–100 %, più di metà 55–80 %, metà 45–55 %, meno di metà 20–45 %, poco sotto il 20 %,
 * finita quando non resta praticamente niente. Sui confini vale la fascia più vicina alla metà: 55 % è «metà»,
 * 20 % è «meno di metà», 80 % è «tanto».
 */
import { type Confezione, elencoConfezioni, type Gruppo, type LottoContato, pezziDelLotto } from './confezioni';

export type Stato = 'tanto' | 'piu_di_meta' | 'meta' | 'meno_di_meta' | 'poco' | 'finita';

export interface DescrizioneStato {
  id: Stato;
  nome: string;
  /** Quanto resta al centro della fascia (0–1): è la quantità che si imposta scegliendo lo stato a mano. */
  centro: number;
}

/** Dal più pieno al più vuoto. */
export const STATI: readonly DescrizioneStato[] = [
  { id: 'tanto', nome: 'Tanto', centro: 0.9 },
  { id: 'piu_di_meta', nome: 'Più di metà', centro: 0.675 },
  { id: 'meta', nome: 'Metà', centro: 0.5 },
  { id: 'meno_di_meta', nome: 'Meno di metà', centro: 0.325 },
  { id: 'poco', nome: 'Poco', centro: 0.1 },
  { id: 'finita', nome: 'Finita', centro: 0 },
];

export const NOME_STATO: Record<Stato, string> = Object.fromEntries(STATI.map((s) => [s.id, s.nome])) as Record<Stato, string>;

/** Sotto questa frazione la confezione si considera finita (il fondo che non serve più). */
export const SOGLIA_FINITA = 0.02;
const EPS = 1e-9;

/** Lo stato di una confezione di cui resta la frazione `f` (0–1, anche oltre 1: una confezione intera è «tanto»). */
export function statoDaFrazione(f: number): Stato {
  if (!Number.isFinite(f) || f < SOGLIA_FINITA - EPS) return 'finita';
  if (f >= 0.8 - EPS) return 'tanto';
  if (f > 0.55 + EPS) return 'piu_di_meta';
  if (f >= 0.45 - EPS) return 'meta';
  if (f >= 0.2 - EPS) return 'meno_di_meta';
  return 'poco';
}

/** Quanto resta, al centro della fascia dello stato. */
export const frazioneDaStato = (stato: Stato): number => STATI.find((s) => s.id === stato)!.centro;

const arrotonda = (n: number) => Math.round(n * 1000) / 1000;

/** Una confezione con il suo stato: le chiuse sono «tanto» (intere), l'aperta dipende da quanto resta. */
export interface ConfezioneConStato {
  lotto_id: string;
  aperta: boolean;
  /** Quanto resta della confezione (0–1); `null` se non si sa quanto conteneva da chiusa. */
  frazione: number | null;
  stato: Stato | null;
}

/** Le confezioni di una riga di Casa una per una, ognuna con il suo stato (chiuse prima, poi quelle aperte). */
export function statiDelGruppo(g: Gruppo<LottoContato>): ConfezioneConStato[] {
  return elencoConfezioni(g).map((c: Confezione) => {
    if (!c.aperta) return { lotto_id: c.lotto_id, aperta: false, frazione: 1, stato: 'tanto' as const };
    if (!c.da || c.da <= 0) return { lotto_id: c.lotto_id, aperta: true, frazione: null, stato: null };
    const frazione = arrotonda(c.quantita / c.da);
    return { lotto_id: c.lotto_id, aperta: true, frazione, stato: statoDaFrazione(frazione) };
  });
}

/**
 * Lo stato della confezione aperta di un lotto, o `null` se il lotto non ha confezione aperta oppure non si sa quanto
 * conteneva una confezione (allora non si può dire quanto ne resta in proporzione).
 */
export function statoAperta(l: Pick<LottoContato, 'quantita' | 'confezione'>): Stato | null {
  if (!l.confezione || l.confezione <= 0) return null;
  const { aperta } = pezziDelLotto(l);
  return aperta > 0 ? statoDaFrazione(aperta / l.confezione) : null;
}

/**
 * La nuova quantità del lotto quando si corregge a mano lo stato della sua confezione aperta: le confezioni chiuse
 * restano, quella aperta va al centro della fascia scelta. «Finita» toglie la confezione aperta. `null` se il lotto non
 * ha confezione (senza il formato non si può tradurre uno stato in quantità).
 */
export function quantitaConStato(l: Pick<LottoContato, 'quantita' | 'confezione'>, stato: Stato): number | null {
  if (!l.confezione || l.confezione <= 0) return null;
  const { piene } = pezziDelLotto(l);
  return arrotonda(piene * l.confezione + frazioneDaStato(stato) * l.confezione);
}
