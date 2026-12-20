/**
 * Menu: la finestra «Pizzeria». Si scelgono l'impasto, quante dosi farne, in quante pizze dividerle e il
 * condimento di ciascuna; alla conferma ogni pizza diventa una ricetta (l'impasto collegato come una base,
 * il condimento copiato dal modello) e un piatto nel pasto. Chi mangia quale pizza si sistema poi, pizza per
 * pizza, come per un piatto qualsiasi.
 */
import { useState } from 'react';
import { useFamiglia } from '../../dati/contesto';
import { condimentiDisponibili, dosePerPizza, impastiDisponibili, pizzeDiDefault, titoloPizza } from '../../dominio/pizzeria';
import type { Indice, Ricetta } from '../../dominio/ricette';
import { leggiNumero, totaleScritta, type Unita, UNITA_BASE } from '../../dominio/unita';
import { CampoQuantita } from '../../ui/CampoQuantita';
import { CercaIngrediente } from '../../ui/CercaIngrediente';
import { Foglio } from '../../ui/Foglio';

/** Un ingrediente del condimento di una pizza, come lo si scrive. */
interface RigaIng {
  chiave: string;
  ingrediente_id: string;
  numero: string;
  unita: Unita;
  quante: string;
  qb: boolean;
  opzionale: boolean;
  testo: string | null;
}

interface RigaPizza {
  chiave: string;
  /** Il modello da cui sono partiti gli ingredienti (null: pizza bianca o composta da zero). */
  condimentoId: string | null;
  titoloExtra: string;
  ingredienti: RigaIng[];
  aggiungi: boolean;
}

/** Gli ingredienti propri di un condimento (senza quelli che vengono da una base), da modificare a piacere. */
const MOZZARELLA_PER_PIZZA_G = 50;

const righeDaCondimento = (c: Ricetta | undefined | null): RigaIng[] =>
  (c?.ingredienti ?? [])
    .filter((g) => !g.da_ricetta_id)
    .map((g) => {
      // I condimenti sono scritti per una teglia da 4: per una pizza la mozzarella è sempre 50 g.
      const mozzarella = g.ingrediente_id === 'ing:mozzarella' && !g.qb;
      return {
        chiave: crypto.randomUUID(),
        ingrediente_id: g.ingrediente_id,
        numero: mozzarella ? String(MOZZARELLA_PER_PIZZA_G) : g.quantita == null ? '' : String(g.quantita).replace('.', ','),
        unita: mozzarella ? 'g' : g.unita,
        quante: '1',
        qb: g.qb,
        opzionale: g.opzionale,
        testo: g.testo,
      };
    });

const nuovaRiga = (condimento: Ricetta | null, ingredienti?: RigaIng[]): RigaPizza => ({
  chiave: crypto.randomUUID(),
  condimentoId: condimento?.id ?? null,
  titoloExtra: '',
  ingredienti: ingredienti ?? righeDaCondimento(condimento),
  aggiungi: false,
});

export function Pizzeria({
  indice,
  data,
  categoria,
  ordineIniziale,
  chiudi,
  fatto,
}: {
  indice: Indice;
  data: string;
  categoria: string;
  ordineIniziale: number;
  /** Si tocca ✕, o si va indietro: si chiude solo questo foglio, non il resto di «Aggiungi piatto». */
  chiudi: () => void;
  /** Le pizze sono state aggiunte: si chiude anche il foglio di sopra, come per un piatto solo. */
  fatto: () => void;
}) {
  const { esegui } = useFamiglia();
  const impasti = impastiDisponibili(indice);
  const condimenti = condimentiDisponibili(indice);
  const [impastoId, setImpastoId] = useState<string | null>(impasti[0]?.id ?? null);
  const impasto = impastoId ? indice.perId.get(impastoId) : undefined;
  const [dose, setDose] = useState('1');
  const nDose = leggiNumero(dose) ?? 0;
  const [numeroScritto, setNumeroScritto] = useState<string | null>(null);
  const numeroAutomatico = impasto && nDose > 0 ? pizzeDiDefault(impasto, nDose) : 0;
  const numero = numeroScritto != null ? leggiNumero(numeroScritto) ?? 0 : numeroAutomatico;

  const [pizze, setPizze] = useState<RigaPizza[]>([]);
  const [vistoPer, setVistoPer] = useState<string | null>(null);
  // Le righe seguono il numero scelto: una nuova pizza riprende il condimento dell'ultima (comode le pizze uguali).
  const chiave = `${impastoId}|${numero}`;
  if (vistoPer !== chiave) {
    setVistoPer(chiave);
    if (Number.isInteger(numero) && numero >= 0 && numero !== pizze.length) {
      const ultima = pizze[pizze.length - 1];
      const modello = ultima ? (ultima.condimentoId ? indice.perId.get(ultima.condimentoId) ?? null : null) : condimenti[0] ?? null;
      const copia = () => (ultima ? ultima.ingredienti.map((g) => ({ ...g, chiave: crypto.randomUUID() })) : undefined);
      setPizze(numero < pizze.length ? pizze.slice(0, numero) : [...pizze, ...Array.from({ length: numero - pizze.length }, () => nuovaRiga(modello, copia()))]);
    }
  }

  const [errore, setErrore] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const cambiaRiga = (chiaveRiga: string, campi: Partial<RigaPizza>) => setPizze((rs) => rs.map((r) => (r.chiave === chiaveRiga ? { ...r, ...campi } : r)));

  const cambiaIngrediente = (chiavePizza: string, chiaveIng: string, campi: Partial<RigaIng>) =>
    setPizze((rs) => rs.map((r) => (r.chiave === chiavePizza ? { ...r, ingredienti: r.ingredienti.map((g) => (g.chiave === chiaveIng ? { ...g, ...campi } : g)) } : r)));

  /** Il nome se non lo scrivi: quello del condimento, con «con …» per gli ingredienti che hai aggiunto (non resta «Margherita» se ha altro sopra). */
  function titoloAutomatico(p: RigaPizza): string {
    const condimento = p.condimentoId ? indice.perId.get(p.condimentoId) : undefined;
    const base = titoloPizza(condimento ?? null);
    const originali = new Set(righeDaCondimento(condimento).map((g) => g.ingrediente_id));
    const aggiunti = [...new Set(p.ingredienti.map((g) => g.ingrediente_id))].filter((id) => !originali.has(id)).map((id) => indice.ingrediente(id)?.nome.toLowerCase() ?? '');
    if (!condimento) return aggiunti.length ? `Pizza con ${aggiunti.join(', ')}` : base;
    return aggiunti.length ? `${base} con ${aggiunti.join(', ')}` : base;
  }

  async function conferma() {
    if (!impasto) return setErrore('Scegli un impasto.');
    if (!(nDose > 0)) return setErrore('Quante dosi di impasto? Scrivi un numero maggiore di zero.');
    if (!Number.isInteger(numero) || numero < 1) return setErrore('In quante pizze? Scrivi un numero intero di almeno 1.');
    // Gli ingredienti scritti a mano, con le quantità portate in unità base.
    const problemi: string[] = [];
    const righePronte = pizze.map((p, n) =>
      p.ingredienti.map((g, i) => {
        const ing = indice.ingrediente(g.ingrediente_id);
        let quantita: number | null = null;
        let unita = UNITA_BASE[ing?.dimensione ?? 'massa'];
        if (!g.qb) {
          const e = totaleScritta({ numero: g.numero, unita: g.unita, quante: g.quante }, ing?.dimensione ?? 'massa', ing?.peso_pz);
          if (!e.ok) problemi.push(`Pizza ${n + 1}, ${ing?.nome ?? 'ingrediente'}: scrivi una quantità valida oppure scegli «q.b.».`);
          else ({ valore: quantita, unita } = e.quantita);
        }
        return { id: crypto.randomUUID(), ingrediente_id: g.ingrediente_id, quantita, unita, qb: g.qb, opzionale: g.opzionale, testo: g.testo, ordine: i + 1 };
      }),
    );
    pizze.forEach((p, n) => {
      if (p.ingredienti.length === 0) problemi.push(`Pizza ${n + 1}: aggiungi almeno un ingrediente (anche solo l'olio), oppure scegli un condimento.`);
    });
    if (problemi.length) return setErrore(problemi[0]);
    setErrore(null);
    setSalvando(true);
    try {
      const doseOgnuna = dosePerPizza(nDose, numero);
      let ordine = ordineIniziale;
      for (const [n, p] of pizze.entries()) {
        const condimento = p.condimentoId ? indice.perId.get(p.condimentoId) : undefined;
        const titolo = (p.titoloExtra.trim() || titoloAutomatico(p)).slice(0, 120);
        const ricettaId = crypto.randomUUID();
        await esegui('salva_ricetta', {
          id: ricettaId,
          nuova: true,
          campi: {
            titolo,
            descrizione: null,
            categoria: 'piatto_unico',
            cucina: impasto.cucina,
            provenienza: null,
            porzioni: 1,
            minuti_totali: 20,
            conservazione: 'pizza_torte_salate',
            mesi: condimento?.mesi ?? null,
            foto: null,
          },
          ingredienti: {
            aggiungi: righePronte[n],
            modifica: [],
            rimuovi: [],
          },
          basi: { imposta: [{ ricetta_id: impasto.id, dosi: doseOgnuna }], rimuovi: [] },
          passi: {
            aggiungi: [{ id: crypto.randomUUID(), testo: "Stendi l'impasto, aggiungi il condimento e cuoci in forno molto caldo per 8–10 minuti.", ordine: 1 }],
            modifica: [],
            rimuovi: [],
          },
        });
        await esegui('aggiungi_portata', { id: crypto.randomUUID(), data, categoria, ricetta_id: ricettaId, porzioni: 1, ordine: ordine++ });
      }
      fatto();
    } catch {
      setErrore('Non sono riuscito a preparare le pizze. Riprova.');
      setSalvando(false);
    }
  }

  return (
    <Foglio titolo="🍕 Pizzeria" chiudi={chiudi} alto>
      <div className="pizzeria">
        {errore && <div className="avviso errore">{errore}</div>}
        <div className="campo">
          <span>Impasto</span>
          {impasti.length === 0 ? (
            <p className="tenue">Non c’è ancora nessun impasto: creane uno dal ricettario, categoria «Impasti».</p>
          ) : (
            <div className="scelte">
              {impasti.map((i) => (
                <button type="button" key={i.id} aria-pressed={impastoId === i.id} onClick={() => setImpastoId(i.id)}>
                  {i.titolo} · fa {i.porzioni} pizze
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="riga" style={{ alignItems: 'flex-end' }}>
          <label className="campo cresce">
            <span>Dosi di impasto</span>
            <input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="1" />
          </label>
          <label className="campo cresce">
            <span>In quante pizze</span>
            <input inputMode="numeric" value={numeroScritto ?? (numero || '')} onChange={(e) => setNumeroScritto(e.target.value)} placeholder={String(numeroAutomatico || '')} />
          </label>
        </div>
        {pizze.length > 0 && (
          <>
            <h3>Le pizze</h3>
            <ul className="elenco">
              {pizze.map((p, i) => (
                <li key={p.chiave}>
                  <div className="riga" style={{ flexWrap: 'wrap' }}>
                    <label className="campo cresce">
                      <span>Condimento pizza {i + 1}</span>
                      <select value={p.condimentoId ?? ''} onChange={(e) => {
                          const c = e.target.value ? indice.perId.get(e.target.value) : undefined;
                          cambiaRiga(p.chiave, { condimentoId: c?.id ?? null, ingredienti: righeDaCondimento(c) });
                        }}>
                        <option value="">Pizza bianca / la compongo io</option>
                        {condimenti.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.titolo}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="campo cresce">
                      <span>Nome della pizza</span>
                      <input value={p.titoloExtra} onChange={(e) => cambiaRiga(p.chiave, { titoloExtra: e.target.value })} maxLength={120} placeholder={titoloAutomatico(p)} />
                    </label>
                  </div>
                  <ul className="elenco">
                    {p.ingredienti.map((g) => {
                      const ing = indice.ingrediente(g.ingrediente_id);
                      return (
                        <li key={g.chiave}>
                          <div className="riga spazio">
                            <strong>{ing?.nome ?? 'Ingrediente'}</strong>
                            <button type="button" className="bottone piccolo pericolo" aria-label={`Togli ${ing?.nome}`} onClick={() => cambiaRiga(p.chiave, { ingredienti: p.ingredienti.filter((x) => x.chiave !== g.chiave) })}>
                              ✕
                            </button>
                          </div>
                          <div className="riga" style={{ flexWrap: 'wrap' }}>
                            <CampoQuantita
                              compatto
                              nome={ing?.nome}
                              scritta={{ numero: g.qb ? '' : g.numero, unita: g.unita, quante: g.quante }}
                              cambia={(x) => cambiaIngrediente(p.chiave, g.chiave, x)}
                              dimensione={ing?.dimensione ?? 'massa'}
                              pesoPz={ing?.peso_pz}
                              disabilitato={g.qb}
                            />
                            <label className="riga">
                              <input type="checkbox" checked={g.qb} onChange={(e) => cambiaIngrediente(p.chiave, g.chiave, { qb: e.target.checked })} /> q.b.
                            </label>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {p.aggiungi ? (
                    <CercaIngrediente
                      indice={indice}
                      autoFocus
                      scegli={(i) =>
                        cambiaRiga(p.chiave, {
                          aggiungi: false,
                          ingredienti: [...p.ingredienti, { chiave: crypto.randomUUID(), ingrediente_id: i.id, numero: '', unita: UNITA_BASE[i.dimensione], quante: '1', qb: false, opzionale: false, testo: null }],
                        })
                      }
                    />
                  ) : (
                    <button type="button" className="bottone pieno" onClick={() => cambiaRiga(p.chiave, { aggiungi: true })}>
                      + Ingrediente
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        <button type="button" className="bottone pieno primario" onClick={conferma} disabled={salvando || pizze.length === 0}>
          {salvando ? 'Preparo le pizze…' : pizze.length > 0 ? `Aggiungi ${pizze.length} ${pizze.length === 1 ? 'pizza' : 'pizze'}` : 'Aggiungi le pizze'}
        </button>
      </div>
    </Foglio>
  );
}
