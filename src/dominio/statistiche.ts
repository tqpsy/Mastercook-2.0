/**
 * Calcoli per la pagina Statistiche: niente qui chiede dati da solo, tutto arriva già letto dalla vista.
 * Quattro temi, indipendenti: qualità nutrizionale dei prodotti in dispensa (NOVA, Nutri-Score), spreco e
 * avanzi, andamento della spesa (vedi dominio/speso.ts, riusato) e fedeltà al menu (quanto si segue quanto
 * pianificato).
 */
import type { EsitoPasto } from './consumi';

// ───────────────────────── Qualità nutrizionale ─────────────────────────

export type GruppoNova = 1 | 2 | 3 | 4;
export type VotoNutriScore = 'A' | 'B' | 'C' | 'D' | 'E';

/** Il voto Nutri-Score spiegato in breve: equilibrio nutrizionale, non grado di lavorazione (quello è NOVA). */
export const SIGNIFICATO_NUTRISCORE: Record<VotoNutriScore, string> = {
  A: 'Il migliore equilibrio nutrizionale',
  B: 'Buon equilibrio nutrizionale',
  C: 'Equilibrio nutrizionale medio',
  D: 'Equilibrio nutrizionale scarso',
  E: 'Il peggiore equilibrio nutrizionale',
};

export interface VoceQualita {
  /** Il lotto a cui si riferisce: due lotti dello stesso ingrediente (marche diverse) restano distinti. */
  lotto_id: string;
  ingrediente_id: string;
  nome: string;
  nova: GruppoNova | null;
  nutriScore: VotoNutriScore | null;
}

export interface DistribuzioneQualita {
  totali: number;
  /** Con almeno un dato (NOVA o Nutri-Score) da Open Food Facts. */
  valutati: number;
  nova: Record<GruppoNova, number>;
  nutriScore: Record<VotoNutriScore, number>;
}

/**
 * Il livello complessivo di un prodotto, per il selettore della pagina Statistiche: unisce NOVA e Nutri-Score
 * prendendo il peggiore dei due quando sono entrambi noti. NOVA 3 («alimenti trasformati»: pane, formaggio,
 * pomodori in scatola…) e Nutri-Score C non bastano per finire tra i «peggiori»: quello resta per NOVA 4
 * (ultra-lavorati) o Nutri-Score D/E, le uniche fasce davvero da limitare.
 */
export type LivelloQualita = 'ottimo' | 'buono' | 'peggiore';

const ORDINE_LIVELLO: LivelloQualita[] = ['ottimo', 'buono', 'peggiore'];
const LIVELLO_DI_NOVA: Record<GruppoNova, LivelloQualita> = { 1: 'ottimo', 2: 'ottimo', 3: 'buono', 4: 'peggiore' };
const LIVELLO_DI_NUTRISCORE: Record<VotoNutriScore, LivelloQualita> = { A: 'ottimo', B: 'ottimo', C: 'buono', D: 'peggiore', E: 'peggiore' };

/** Il livello complessivo di un prodotto (vedi LivelloQualita); null se non valutabile (né NOVA né Nutri-Score). */
export function livelloQualita(v: { nova: GruppoNova | null; nutriScore: VotoNutriScore | null }): LivelloQualita | null {
  const livelli = [v.nova !== null ? LIVELLO_DI_NOVA[v.nova] : null, v.nutriScore !== null ? LIVELLO_DI_NUTRISCORE[v.nutriScore] : null].filter(
    (l): l is LivelloQualita => l !== null,
  );
  if (!livelli.length) return null;
  return livelli.reduce((peggiore, l) => (ORDINE_LIVELLO.indexOf(l) > ORDINE_LIVELLO.indexOf(peggiore) ? l : peggiore));
}

/** I prodotti valutabili in dispensa, raggruppati per livello complessivo. */
export function raggruppaPerLivello(voci: VoceQualita[]): Record<LivelloQualita, VoceQualita[]> {
  const gruppi: Record<LivelloQualita, VoceQualita[]> = { ottimo: [], buono: [], peggiore: [] };
  for (const v of voci) {
    const l = livelloQualita(v);
    if (l) gruppi[l].push(v);
  }
  return gruppi;
}

/**
 * Quale codice a barre guardare per un lotto: il suo, se lo conosce (assegnato alla scansione), altrimenti
 * quello di un prodotto già registrato per lo stesso ingrediente — ma solo se non ce n'è più di uno
 * (altrimenti non si sa quale marca sia, e si preferisce dire «non valutabile» piuttosto che indovinare).
 */
export function codiceDiLotto(lotto: { codice_a_barre?: string | null; ingrediente_id: string }, codiciPerIngrediente: Map<string, string[]>): string | null {
  if (lotto.codice_a_barre) return lotto.codice_a_barre;
  const candidati = codiciPerIngrediente.get(lotto.ingrediente_id);
  return candidati?.length === 1 ? candidati[0] : null;
}

export function distribuzioneQualita(voci: VoceQualita[]): DistribuzioneQualita {
  const nova: Record<GruppoNova, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const nutriScore: Record<VotoNutriScore, number> = { A: 0, B: 0, C: 0, D: 0, E: 0 };
  let valutati = 0;
  for (const v of voci) {
    if (v.nova === null && v.nutriScore === null) continue;
    valutati += 1;
    if (v.nova !== null) nova[v.nova] += 1;
    if (v.nutriScore !== null) nutriScore[v.nutriScore] += 1;
  }
  return { totali: voci.length, valutati, nova, nutriScore };
}

// ───────────────────────── Spreco ─────────────────────────

export interface MeseSpreco {
  /** «2026-11» */
  mese: string;
  /** Quante volte si è buttato qualcosa (scaduto o spreco), non i grammi: ingredienti diversi non si sommano. */
  episodi: number;
}

export interface MovimentoSpreco {
  lotto_id: string;
  variazione: number;
  causale: string;
  creato_il: string;
}

/** Quante volte si è buttato qualcosa in ognuno dei mesi dati (da `speso.ts` → `ultimiMesi`). */
export function sprecoPerMese(movimenti: MovimentoSpreco[], mesi: string[]): MeseSpreco[] {
  const conta = new Map(mesi.map((m) => [m, 0]));
  for (const m of movimenti) {
    if (m.causale !== 'spreco' && m.causale !== 'scaduto') continue;
    const mese = m.creato_il.slice(0, 7);
    if (conta.has(mese)) conta.set(mese, conta.get(mese)! + 1);
  }
  return mesi.map((mese) => ({ mese, episodi: conta.get(mese)! }));
}

// ───────────────────────── Avanzi ─────────────────────────

export interface BilancioAvanzi {
  /** Porzioni di avanzo messe in casa (movimenti «carico»). */
  creati: number;
  /** Porzioni mangiate (movimenti «consumo»). */
  consumati: number;
  /** Porzioni buttate (scadute o sprecate). */
  buttati: number;
}

/** Quanto degli avanzi messi in casa si mangia davvero, e quanto si butta. `lottiAvanzo`: gli id dei lotti di avanzo. */
export function bilancioAvanzi(movimenti: MovimentoSpreco[], lottiAvanzo: Set<string>): BilancioAvanzi {
  const b: BilancioAvanzi = { creati: 0, consumati: 0, buttati: 0 };
  for (const m of movimenti) {
    if (!lottiAvanzo.has(m.lotto_id)) continue;
    if (m.causale === 'carico' && m.variazione > 0) b.creati += m.variazione;
    else if (m.causale === 'consumo') b.consumati += -m.variazione;
    else if (m.causale === 'spreco' || m.causale === 'scaduto') b.buttati += -m.variazione;
  }
  return b;
}

// ───────────────────────── Fedeltà al menu ─────────────────────────

/** Quante conferme pasto per ogni esito (src/dominio/consumi.ts): quanto il menu pianificato si segue davvero. */
export function fedeltaMenu(conferme: { esito: EsitoPasto }[]): Record<EsitoPasto, number> {
  const base: Record<EsitoPasto, number> = { come_previsto: 0, quantita_diverse: 0, altro_piatto: 0, saltato: 0 };
  for (const c of conferme) base[c.esito] += 1;
  return base;
}
