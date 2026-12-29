/**
 * Menu: la finestra «Pizzeria», in tre passi.
 *  1. Che pizza: rotonda (una a testa: si sceglie quante pizze) o in teglia (per più persone: si sceglie per quante).
 *  2. Gli ingredienti di ogni pizza, senza quantità (si parte da un condimento già pronto o da zero) e il nome.
 *  3. Il resoconto, e la conferma.
 * Alla conferma ogni pizza diventa una ricetta (l'impasto collegato come una base, gli ingredienti del condimento
 * a «quanto basta», la mozzarella a 50 g a persona) e un piatto nel pasto. Chi mangia quale pizza si sistema poi,
 * come per un piatto qualsiasi.
 */
import { useState } from 'react';
import { useFamiglia } from '../../dati/contesto';
import { condimentiDisponibili, dosePerPizza, impastiDisponibili, titoloPizza } from '../../dominio/pizzeria';
import type { Indice, Ricetta } from '../../dominio/ricette';
import { leggiNumero } from '../../dominio/unita';
import { CercaIngrediente } from '../../ui/CercaIngrediente';
import { Foglio } from '../../ui/Foglio';

type Tipo = 'rotonda' | 'teglia';
type Passo = 'tipo' | 'ingredienti' | 'resoconto';

/** La mozzarella è l'unico ingrediente con una quantità: 50 g a pizza rotonda, 50 g a persona in teglia. */
const MOZZARELLA_G = 50;

interface RigaPizza {
  chiave: string;
  /** Il condimento da cui sono partiti gli ingredienti (null: pizza bianca o composta da zero). */
  condimentoId: string | null;
  titoloExtra: string;
  ingredienti: string[];
  aggiungi: boolean;
}

/** Gli ingredienti propri di un condimento (senza quelli che vengono da una base), senza ripetizioni. */
const ingredientiDi = (c: Ricetta | undefined | null): string[] => [...new Set((c?.ingredienti ?? []).filter((g) => !g.da_ricetta_id).map((g) => g.ingrediente_id))];

const nuovaRiga = (condimento: Ricetta | null, ingredienti?: string[]): RigaPizza => ({
  chiave: crypto.randomUUID(),
  condimentoId: condimento?.id ?? null,
  titoloExtra: '',
  ingredienti: ingredienti ?? ingredientiDi(condimento),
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
  const [passo, setPasso] = useState<Passo>('tipo');
  const [tipo, setTipo] = useState<Tipo>('rotonda');
  const [quante, setQuante] = useState('2');
  const [impastoId, setImpastoId] = useState<string | null>(impasti[0]?.id ?? null);
  const impasto = impastoId ? indice.perId.get(impastoId) : undefined;
  const numero = leggiNumero(quante) ?? 0;
  const [pizze, setPizze] = useState<RigaPizza[]>([]);
  const [errore, setErrore] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const nomeIng = (id: string) => indice.ingrediente(id)?.nome ?? 'ingrediente';
  const cambiaRiga = (chiaveRiga: string, campi: Partial<RigaPizza>) => setPizze((rs) => rs.map((r) => (r.chiave === chiaveRiga ? { ...r, ...campi } : r)));

  /** Il nome se non lo scrivi: quello del condimento, con «con …» per gli ingredienti che hai aggiunto. */
  function titoloAutomatico(p: RigaPizza): string {
    const condimento = p.condimentoId ? indice.perId.get(p.condimentoId) : undefined;
    const base = titoloPizza(condimento ?? null);
    const originali = new Set(ingredientiDi(condimento));
    const aggiunti = p.ingredienti.filter((id) => !originali.has(id)).map((id) => nomeIng(id).toLowerCase());
    if (!aggiunti.length) return base;
    return condimento ? `${base} con ${aggiunti.join(', ')}` : `Pizza con ${aggiunti.join(', ')}`;
  }
  const titoloDi = (p: RigaPizza) => (p.titoloExtra.trim() || titoloAutomatico(p)).slice(0, 120);

  /** Quante pizze si fanno: una sola teglia, o una pizza per ognuna delle rotonde. */
  const quantePizze = tipo === 'teglia' ? 1 : numero;
  /** Le dosi di impasto in tutto: le pizze (o le persone) divise per quante ne fa una dose. */
  const doseTotale = impasto ? numero / Math.max(1, impasto.porzioni) : 0;
  const gMozzarella = tipo === 'teglia' ? MOZZARELLA_G * numero : MOZZARELLA_G;

  function avanti() {
    if (passo === 'tipo') {
      if (!impasto) return setErrore('Scegli un impasto.');
      if (!Number.isInteger(numero) || numero < 1 || numero > 50) return setErrore(tipo === 'teglia' ? 'Per quante persone? Scrivi un numero da 1 a 50.' : 'Quante pizze? Scrivi un numero da 1 a 50.');
      if (!(doseTotale > 0 && doseTotale <= 20)) return setErrore('Troppo impasto per una volta sola: scrivi un numero più piccolo.');
      setErrore(null);
      // Le righe seguono il numero scelto: una nuova pizza riprende gli ingredienti dell'ultima (comode le pizze uguali).
      setPizze((rs) => {
        if (rs.length === quantePizze) return rs;
        if (rs.length > quantePizze) return rs.slice(0, quantePizze);
        const ultima = rs[rs.length - 1];
        const modello = ultima ? (ultima.condimentoId ? indice.perId.get(ultima.condimentoId) ?? null : null) : condimenti[0] ?? null;
        return [...rs, ...Array.from({ length: quantePizze - rs.length }, () => nuovaRiga(modello, ultima ? [...ultima.ingredienti] : undefined))];
      });
      return setPasso('ingredienti');
    }
    if (passo === 'ingredienti') {
      const n = pizze.findIndex((p) => p.ingredienti.length === 0 && !p.titoloExtra.trim());
      if (n >= 0) return setErrore(`Pizza ${n + 1}: scegli almeno un ingrediente, oppure dai un nome alla pizza bianca.`);
      setErrore(null);
      return setPasso('resoconto');
    }
  }

  function indietro() {
    setErrore(null);
    if (passo === 'resoconto') setPasso('ingredienti');
    else if (passo === 'ingredienti') setPasso('tipo');
    else chiudi();
  }

  async function conferma() {
    if (!impasto) return;
    setErrore(null);
    setSalvando(true);
    try {
      const doseOgnuna = dosePerPizza(doseTotale, quantePizze);
      const persone = tipo === 'teglia' ? numero : 1;
      let ordine = ordineIniziale;
      for (const p of pizze) {
        const condimento = p.condimentoId ? indice.perId.get(p.condimentoId) : undefined;
        const ricettaId = crypto.randomUUID();
        await esegui('salva_ricetta', {
          id: ricettaId,
          nuova: true,
          campi: {
            titolo: titoloDi(p),
            descrizione: null,
            categoria: 'piatto_unico',
            cucina: impasto.cucina,
            provenienza: null,
            porzioni: persone,
            minuti_totali: 20,
            conservazione: 'pizza_torte_salate',
            mesi: condimento?.mesi ?? null,
            foto: null,
          },
          ingredienti: {
            aggiungi: p.ingredienti.map((id, i) =>
              id === 'ing:mozzarella'
                ? { id: crypto.randomUUID(), ingrediente_id: id, quantita: gMozzarella, unita: 'g', qb: false, opzionale: false, testo: null, ordine: i + 1 }
                : { id: crypto.randomUUID(), ingrediente_id: id, quantita: null, unita: 'g', qb: true, opzionale: false, testo: null, ordine: i + 1 },
            ),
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
        await esegui('aggiungi_portata', { id: crypto.randomUUID(), data, categoria, ricetta_id: ricettaId, porzioni: persone, ordine: ordine++ });
      }
      fatto();
    } catch {
      setErrore('Non sono riuscito a preparare le pizze. Riprova.');
      setSalvando(false);
    }
  }

  const titoli: Record<Passo, string> = { tipo: '1 · Che pizza', ingredienti: '2 · Gli ingredienti', resoconto: '3 · Resoconto' };

  return (
    <Foglio titolo={`🍕 Pizzeria · ${titoli[passo]}`} chiudi={chiudi} alto>
      <div className="pizzeria">
        {errore && <div className="avviso errore">{errore}</div>}

        {passo === 'tipo' && (
          <>
            <div className="campo">
              <span>Che pizza</span>
              <div className="scelte">
                <button type="button" aria-pressed={tipo === 'rotonda'} onClick={() => setTipo('rotonda')}>
                  Rotonda · una a testa
                </button>
                <button type="button" aria-pressed={tipo === 'teglia'} onClick={() => setTipo('teglia')}>
                  In teglia · per più persone
                </button>
              </div>
            </div>
            <label className="campo">
              <span>{tipo === 'teglia' ? 'Per quante persone' : 'Quante pizze'}</span>
              <input inputMode="numeric" value={quante} onChange={(e) => setQuante(e.target.value)} />
            </label>
            <div className="campo">
              <span>Impasto</span>
              {impasti.length === 0 ? (
                <p className="tenue">Non c’è ancora nessun impasto: creane uno dal ricettario, categoria «Impasti».</p>
              ) : (
                <div className="scelte">
                  {impasti.map((i) => (
                    <button type="button" key={i.id} aria-pressed={impastoId === i.id} onClick={() => setImpastoId(i.id)}>
                      {i.titolo}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {passo === 'ingredienti' && (
          <ul className="elenco">
            {pizze.map((p, i) => (
              <li key={p.chiave}>
                <h3>{tipo === 'teglia' ? 'La teglia' : `Pizza ${i + 1}`}</h3>
                <div className="riga" style={{ flexWrap: 'wrap' }}>
                  <label className="campo cresce">
                    <span>Parti da</span>
                    <select
                      value={p.condimentoId ?? ''}
                      onChange={(e) => {
                        const c = e.target.value ? indice.perId.get(e.target.value) : undefined;
                        cambiaRiga(p.chiave, { condimentoId: c?.id ?? null, ingredienti: ingredientiDi(c) });
                      }}
                    >
                      <option value="">Da zero (pizza bianca)</option>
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
                <div className="scelte" aria-label="Ingredienti">
                  {p.ingredienti.map((id) => (
                    <button key={id} type="button" aria-label={`Togli ${nomeIng(id)}`} onClick={() => cambiaRiga(p.chiave, { ingredienti: p.ingredienti.filter((x) => x !== id) })}>
                      {nomeIng(id)} ✕
                    </button>
                  ))}
                </div>
                {p.aggiungi ? (
                  <CercaIngrediente
                    indice={indice}
                    autoFocus
                    scegli={(ing) => cambiaRiga(p.chiave, { aggiungi: false, ingredienti: p.ingredienti.includes(ing.id) ? p.ingredienti : [...p.ingredienti, ing.id] })}
                  />
                ) : (
                  <button type="button" className="bottone pieno" onClick={() => cambiaRiga(p.chiave, { aggiungi: true })}>
                    + Ingrediente
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {passo === 'resoconto' && (
          <>
            <p>
              {tipo === 'teglia' ? `Una pizza in teglia per ${numero} ${numero === 1 ? 'persona' : 'persone'}` : `${numero} ${numero === 1 ? 'pizza rotonda' : 'pizze rotonde'}`} · {impasto?.titolo} ·{' '}
              {Math.round(doseTotale * 100) / 100} dosi di impasto
            </p>
            <ul className="elenco">
              {pizze.map((p) => (
                <li key={p.chiave}>
                  <strong>{titoloDi(p)}</strong>
                  <p className="tenue">
                    {p.ingredienti.length ? p.ingredienti.map((id) => (id === 'ing:mozzarella' ? `mozzarella ${gMozzarella} g` : nomeIng(id).toLowerCase())).join(', ') : 'solo impasto'}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="riga">
          <button type="button" className="bottone" onClick={indietro} disabled={salvando}>
            {passo === 'tipo' ? 'Annulla' : 'Indietro'}
          </button>
          {passo === 'resoconto' ? (
            <button type="button" className="bottone pieno primario" onClick={conferma} disabled={salvando}>
              {salvando ? 'Preparo le pizze…' : `Aggiungi ${pizze.length} ${pizze.length === 1 ? 'pizza' : 'pizze'} al menu`}
            </button>
          ) : (
            <button type="button" className="bottone pieno primario" onClick={avanti}>
              Avanti
            </button>
          )}
        </div>
      </div>
    </Foglio>
  );
}
