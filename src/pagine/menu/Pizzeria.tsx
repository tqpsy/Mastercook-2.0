/**
 * Menu: la finestra «Pizzeria». Si scelgono l'impasto, quante dosi farne, in quante pizze dividerle e il
 * condimento di ciascuna; alla conferma ogni pizza diventa una ricetta (l'impasto collegato come una base,
 * il condimento copiato dal modello) e un piatto nel pasto. Chi mangia quale pizza si sistema poi, pizza per
 * pizza, come per un piatto qualsiasi.
 */
import { useState } from 'react';
import { useFamiglia } from '../../dati/contesto';
import { condimentiDisponibili, dosePerPizza, impastiDisponibili, pizzeDiDefault, titoloPizza } from '../../dominio/pizzeria';
import type { Indice } from '../../dominio/ricette';
import { leggiNumero } from '../../dominio/unita';
import { Foglio } from '../../ui/Foglio';

interface RigaPizza {
  chiave: string;
  condimentoId: string | null;
  titoloExtra: string;
}

const nuovaRiga = (condimentoId: string | null): RigaPizza => ({ chiave: crypto.randomUUID(), condimentoId, titoloExtra: '' });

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
      const base = pizze.length ? pizze[pizze.length - 1].condimentoId : condimenti[0]?.id ?? null;
      setPizze(numero < pizze.length ? pizze.slice(0, numero) : [...pizze, ...Array.from({ length: numero - pizze.length }, () => nuovaRiga(base))]);
    }
  }

  const [errore, setErrore] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const cambiaRiga = (chiaveRiga: string, campi: Partial<RigaPizza>) => setPizze((rs) => rs.map((r) => (r.chiave === chiaveRiga ? { ...r, ...campi } : r)));

  async function conferma() {
    if (!impasto) return setErrore('Scegli un impasto.');
    if (!(nDose > 0)) return setErrore('Quante dosi di impasto? Scrivi un numero maggiore di zero.');
    if (!Number.isInteger(numero) || numero < 1) return setErrore('In quante pizze? Scrivi un numero intero di almeno 1.');
    setErrore(null);
    setSalvando(true);
    try {
      const doseOgnuna = dosePerPizza(nDose, numero);
      let ordine = ordineIniziale;
      for (const p of pizze) {
        const condimento = p.condimentoId ? indice.perId.get(p.condimentoId) : undefined;
        const titolo = (p.titoloExtra.trim() || titoloPizza(condimento ?? null)).slice(0, 120);
        const ricettaId = crypto.randomUUID();
        const righeCondimento = (condimento?.ingredienti ?? []).filter((g) => !g.da_ricetta_id);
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
            aggiungi: righeCondimento.map((g, i) => ({
              id: crypto.randomUUID(),
              ingrediente_id: g.ingrediente_id,
              quantita: g.quantita,
              unita: g.unita,
              qb: g.qb,
              opzionale: g.opzionale,
              testo: g.testo,
              ordine: i + 1,
            })),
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
                      <select value={p.condimentoId ?? ''} onChange={(e) => cambiaRiga(p.chiave, { condimentoId: e.target.value || null })}>
                        <option value="">Pizza bianca (solo impasto)</option>
                        {condimenti.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.titolo}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="campo cresce">
                      <span>Nome, se diverso</span>
                      <input value={p.titoloExtra} onChange={(e) => cambiaRiga(p.chiave, { titoloExtra: e.target.value })} maxLength={120} placeholder={titoloPizza(p.condimentoId ? (indice.perId.get(p.condimentoId) ?? null) : null)} />
                    </label>
                  </div>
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
