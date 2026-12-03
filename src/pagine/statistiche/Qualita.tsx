/**
 * Statistiche: qualità nutrizionale dei prodotti in dispensa (NOVA, Nutri-Score), da Open Food Facts.
 * Si vede solo per i lotti il cui codice a barre si conosce con certezza (il proprio, o quello di un
 * prodotto registrato senza ambiguità): il resto della dispensa resta onestamente «non valutabile»,
 * mai stimato. La copertura cresce con l'uso: ogni nuovo lotto scansionato porta il suo codice.
 */
import { useEffect, useMemo, useState } from 'react';
import { useFamiglia } from '../../dati/contesto';
import { useLotti } from '../../dati/lotti';
import {
  codiceDiLotto,
  distribuzioneQualita,
  livelloQualita,
  type LivelloQualita,
  raggruppaPerLivello,
  SIGNIFICATO_NUTRISCORE,
  type GruppoNova,
  type VoceQualita,
  type VotoNutriScore,
} from '../../dominio/statistiche';
import type { Indice } from '../../dominio/ricette';
import { IconaCibo } from '../../ui/IconaCibo';
import { iconaIngrediente } from '../../dominio/iconeCibo';
import { useProdotti } from '../../ui/CodiceProdotto';
import { chiediAOpenFoodFacts } from '../../ui/openFoodFacts';
import { SIGNIFICATO_NOVA, schedaVuota, type SchedaProdotto } from '../../dominio/schedaProdotto';
import { Scanner } from '../../ui/Scanner';
import { BarraValore } from './comuni';

function useCodiciPerIngrediente(): Map<string, string[]> {
  const prodotti = useProdotti();
  return useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of prodotti.values()) m.set(p.ingrediente_id, [...(m.get(p.ingrediente_id) ?? []), p.codice]);
    return m;
  }, [prodotti]);
}

/** Le schede di Open Food Facts dei codici dati, chieste tutte insieme (già in cache tra una richiesta e l'altra). */
function useSchede(codici: string[]): Map<string, SchedaProdotto | null> {
  const [schede, setSchede] = useState(new Map<string, SchedaProdotto | null>());
  const chiave = codici.join(',');
  useEffect(() => {
    let attivo = true;
    void Promise.all(codici.map(async (c) => ({ c, scheda: (await chiediAOpenFoodFacts(c))?.scheda ?? null }))).then((trovati) => {
      if (!attivo) return;
      setSchede((prima) => {
        const nuova = new Map(prima);
        for (const { c, scheda } of trovati) nuova.set(c, scheda);
        return nuova;
      });
    });
    return () => {
      attivo = false;
    };
    // Si rifà solo se cambia davvero l'elenco dei codici da chiedere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chiave]);
  return schede;
}

const ORDINE_NUTRISCORE: VotoNutriScore[] = ['A', 'B', 'C', 'D', 'E'];
const ORDINE_LIVELLO: LivelloQualita[] = ['peggiore', 'buono', 'ottimo'];
const NOME_LIVELLO: Record<LivelloQualita, string> = { peggiore: 'Peggiori', buono: 'Buoni', ottimo: 'Ottimi' };

/** Il bollino colorato ufficiale (gli stessi colori di NOVA e Nutri-Score sulle confezioni). */
function Bollino({ lettera, classe, significato }: { lettera: string; classe: string; significato: string }) {
  return (
    <b className={`badge-indicatore ${classe}`} aria-label={significato}>
      {lettera}
    </b>
  );
}

export function Qualita({ indice }: { indice: Indice }) {
  const { esegui } = useFamiglia();
  const lotti = useLotti();
  const dispensa = useMemo(() => lotti.filter((l) => l.luogo === 'dispensa'), [lotti]);
  const codiciPerIngrediente = useCodiciPerIngrediente();
  const prodotti = useProdotti();
  const risolti = useMemo(() => dispensa.map((l) => ({ lotto: l, codice: codiceDiLotto(l, codiciPerIngrediente) })), [dispensa, codiciPerIngrediente]);
  const codiciDaChiedere = useMemo(() => [...new Set(risolti.flatMap((r) => (r.codice ? [r.codice] : [])))], [risolti]);
  const schede = useSchede(codiciDaChiedere);
  const [livello, setLivello] = useState<LivelloQualita>('peggiore');
  const [scansiona, setScansiona] = useState<{ lotto_id: string; ingrediente_id: string; nome: string } | null>(null);

  if (!dispensa.length) return null;

  const voci: VoceQualita[] = risolti.map(({ lotto, codice }) => {
    const scheda = codice ? schede.get(codice) : null;
    return {
      lotto_id: String(lotto.id),
      ingrediente_id: lotto.ingrediente_id,
      nome: lotto.nome ?? indice.nome(lotto.ingrediente_id),
      nova: scheda?.nova ?? null,
      nutriScore: scheda?.nutriScore ?? null,
    };
  });
  const in_attesa = codiciDaChiedere.some((c) => !schede.has(c));
  const d = distribuzioneQualita(voci);
  const gruppi = raggruppaPerLivello(voci);
  const daScansionare = voci.filter((v) => livelloQualita(v) === null);

  /** Collega il codice a barre scansionato a questo ingrediente: dalla prossima volta si valuta anche lui. */
  async function collegaCodice(obiettivo: { ingrediente_id: string; nome: string }, codice: string) {
    setScansiona(null);
    const p = prodotti.get(codice);
    const scheda = (await chiediAOpenFoodFacts(codice))?.scheda;
    await esegui('salva_prodotto', {
      id: crypto.randomUUID(),
      codice,
      ingrediente_id: obiettivo.ingrediente_id,
      nome: obiettivo.nome ?? p?.nome ?? null,
      quantita: p?.quantita ?? null,
      unita: p?.unita ?? null,
      ...(scheda && !schedaVuota(scheda) ? { scheda } : {}),
    });
  }

  return (
    <section className="scheda" aria-label="Qualità nutrizionale in dispensa">
      {scansiona && <Scanner titolo="Scansiona il codice a barre" chiudi={() => setScansiona(null)} trovato={(codice) => void collegaCodice(scansiona, codice)} />}
      <h2 style={{ marginTop: 0 }}>Qualità nutrizionale in dispensa</h2>
      <p className="tenue piccolo">
        Da Open Food Facts (NOVA e Nutri-Score), solo per i prodotti scansionati di cui si conosce con certezza la marca: {d.valutati} su {d.totali} in
        dispensa{in_attesa ? ', ancora in lettura…' : ''}.
      </p>
      {d.valutati > 0 && (
        <>
          <h3 className="tenue piccolo" style={{ margin: '12px 0 4px' }}>
            Quanto sono lavorati (NOVA)
          </h3>
          {([1, 2, 3, 4] as GruppoNova[]).map((n) => (
            <BarraValore
              key={n}
              icona={<Bollino lettera={String(n)} classe={`nova-${n}`} significato={`NOVA ${n}: ${SIGNIFICATO_NOVA[n]}`} />}
              etichetta={SIGNIFICATO_NOVA[n]}
              valore={d.nova[n]}
              totale={d.valutati}
            />
          ))}
          <h3 className="tenue piccolo" style={{ margin: '16px 0 4px' }}>
            Equilibrio nutrizionale (Nutri-Score)
          </h3>
          {ORDINE_NUTRISCORE.map((v) => (
            <BarraValore
              key={v}
              icona={<Bollino lettera={v} classe={`ns-${v.toLowerCase()}`} significato={`Nutri-Score ${v}: ${SIGNIFICATO_NUTRISCORE[v]}`} />}
              etichetta={SIGNIFICATO_NUTRISCORE[v]}
              valore={d.nutriScore[v]}
              totale={d.valutati}
            />
          ))}
          <h3 className="tenue piccolo" style={{ margin: '16px 0 4px' }}>
            Valutazione complessiva
          </h3>
          <div className="scelte segmenti" role="radiogroup" aria-label="Valutazione complessiva">
            {ORDINE_LIVELLO.map((l) => (
              <button key={l} type="button" role="radio" aria-checked={livello === l} aria-pressed={livello === l} onClick={() => setLivello(l)}>
                {NOME_LIVELLO[l]} ({gruppi[l].length})
              </button>
            ))}
          </div>
          {gruppi[livello].length === 0 ? (
            <p className="tenue" style={{ marginTop: 12 }}>
              {livello === 'peggiore' ? 'Nessun prodotto peggiore in dispensa: bene così.' : `Nessun prodotto «${NOME_LIVELLO[livello].toLowerCase()}» in dispensa, per ora.`}
            </p>
          ) : (
            <ul className="elenco" style={{ marginTop: 12 }}>
              {gruppi[livello].map((v) => (
                <li key={v.lotto_id} className="riga spazio">
                  <span>
                    <IconaCibo valore={iconaIngrediente(indice.ingrediente(v.ingrediente_id))} /> {v.nome}
                  </span>
                  <span className="riga" style={{ gap: 4 }}>
                    {v.nova && <Bollino lettera={String(v.nova)} classe={`nova-${v.nova}`} significato={`NOVA ${v.nova}: ${SIGNIFICATO_NOVA[v.nova]}`} />}
                    {v.nutriScore && <Bollino lettera={v.nutriScore} classe={`ns-${v.nutriScore.toLowerCase()}`} significato={`Nutri-Score ${v.nutriScore}: ${SIGNIFICATO_NUTRISCORE[v.nutriScore]}`} />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {daScansionare.length > 0 && (
        <>
          <h3 className="tenue piccolo" style={{ margin: '16px 0 4px' }}>
            Da scansionare
          </h3>
          <p className="tenue piccolo" style={{ margin: '0 0 8px' }}>
            Senza un codice a barre conosciuto: scansionalo per sapere anche di questi.
          </p>
          <ul className="elenco">
            {daScansionare.map((v) => (
              <li key={v.lotto_id} className="riga spazio">
                <span>
                  <IconaCibo valore={iconaIngrediente(indice.ingrediente(v.ingrediente_id))} /> {v.nome}
                </span>
                <button
                  type="button"
                  className="bottone tondo piccolo"
                  aria-label={`Scansiona il codice a barre di ${v.nome}`}
                  onClick={() => setScansiona({ lotto_id: v.lotto_id, ingrediente_id: v.ingrediente_id, nome: v.nome })}
                >
                  <span aria-hidden>📷</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
