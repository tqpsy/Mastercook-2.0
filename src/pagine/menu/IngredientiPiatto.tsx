/**
 * Menu: gli ingredienti di un piatto di quel giorno. Si può togliere un ingrediente della ricetta (per tutti) o
 * aggiungerne uno che la ricetta non ha, con la sua quantità. Vale solo per questo pasto: la ricetta non cambia.
 * Spesa, avvisi e scarico dalla casa (quando il pasto è cucinato) usano il piatto com'è stato ritoccato.
 */
import { useState } from 'react';
import { porzioniPortata } from '../../dominio/consumi';
import type { PortataMenu } from '../../dominio/menu';
import type { Indice, Ingrediente, Ricetta } from '../../dominio/ricette';
import type { Aggiunta, Senza } from '../../dominio/senza';
import { formatta, leggiNumero } from '../../dominio/unita';
import type { DatiMenu } from '../../dati/menu';
import { CercaIngrediente } from '../../ui/CercaIngrediente';

const UNITA = { massa: 'g', volume: 'ml', pezzi: 'pz' } as const;

export function IngredientiPiatto({
  indice,
  dati,
  portata: p,
  ricetta,
  modifica,
}: {
  indice: Indice;
  dati: DatiMenu;
  portata: PortataMenu;
  ricetta: Ricetta;
  modifica: (campi: Record<string, unknown>) => Promise<unknown>;
}) {
  const [aperto, setAperto] = useState(false);
  const [nuovo, setNuovo] = useState<Ingrediente | null>(null);
  const [quantita, setQuantita] = useState('');
  const [errore, setErrore] = useState<string | null>(null);
  const senza: Senza[] = p.senza ?? [];
  const aggiunte: Aggiunta[] = p.aggiunte ?? [];
  const tolti = new Set(senza.filter((s) => s.membro_id === null).map((s) => s.ingrediente_id));
  const fattore = porzioniPortata(p, dati.persone, dati.eccezioni, dati.ospiti) / (ricetta.porzioni || 1);
  // Solo le righe vere della ricetta: quelle di una base collegata (besciamella…) si toglie dalla loro ricetta.
  const righe = ricetta.ingredienti.filter((g) => !g.da_ricetta_id);
  const modificati = tolti.size + aggiunte.length;

  const togliRimetti = (id: string) =>
    modifica({ senza: tolti.has(id) ? senza.filter((s) => s.ingrediente_id !== id) : [...senza, { ingrediente_id: id, membro_id: null }] });
  const salvaAggiunte = (nuove: Aggiunta[]) => modifica({ aggiunte: nuove });

  async function aggiungi() {
    if (!nuovo) return;
    const q = leggiNumero(quantita);
    if (q === null || q <= 0) return setErrore('Scrivi quanto ne metti.');
    const unita = UNITA[nuovo.dimensione];
    const prima = aggiunte.find((a) => a.ingrediente_id === nuovo.id);
    await salvaAggiunte(
      prima ? aggiunte.map((a) => (a === prima ? { ...a, quantita: Math.round((a.quantita + q) * 10) / 10 } : a)) : [...aggiunte, { ingrediente_id: nuovo.id, quantita: q, unita }],
    );
    setNuovo(null);
    setQuantita('');
    setErrore(null);
  }

  return (
    <section className="ingredienti-piatto" aria-label="Ingredienti del piatto">
      <button type="button" className="bottone piccolo" aria-expanded={aperto} onClick={() => setAperto(!aperto)}>
        {aperto ? 'Chiudi gli ingredienti' : modificati ? `Ingredienti (${modificati} ritocc${modificati === 1 ? 'o' : 'hi'})` : 'Togli o aggiungi ingredienti'}
      </button>
      {aperto && (
        <>
          <p className="tenue" style={{ margin: '8px 0' }}>
            Vale solo per questo piatto, questo giorno. Quando lo cucini, dalla casa si toglie quello che hai scritto qui.
          </p>
          <ul className="elenco" aria-label="Ingredienti della ricetta">
            {righe.map((g) => {
              const via = tolti.has(g.ingrediente_id);
              const nome = indice.nome(g.ingrediente_id);
              return (
                <li key={g.id} className="riga spazio">
                  <span className="cresce" style={via ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>
                    {nome}{' '}
                    <span className="tenue">{g.qb || g.quantita == null ? 'q.b.' : formatta({ valore: Math.round(g.quantita * fattore * 10) / 10, unita: g.unita })}</span>
                  </span>
                  <button type="button" className="bottone piccolo" aria-label={`${via ? 'Rimetti' : 'Togli'} ${nome}`} onClick={() => togliRimetti(g.ingrediente_id)}>
                    {via ? 'Rimetti' : 'Togli'}
                  </button>
                </li>
              );
            })}
            {aggiunte.map((a) => {
              const nome = indice.nome(a.ingrediente_id);
              return (
                <li key={a.ingrediente_id} className="riga spazio">
                  <span className="cresce">
                    ➕ {nome} <span className="tenue">{formatta({ valore: a.quantita, unita: a.unita })}</span>
                  </span>
                  <button type="button" className="bottone piccolo" aria-label={`Togli ${nome} aggiunto`} onClick={() => salvaAggiunte(aggiunte.filter((x) => x !== a))}>
                    Togli
                  </button>
                </li>
              );
            })}
          </ul>
          {nuovo ? (
            <div className="riga" style={{ flexWrap: 'wrap', alignItems: 'flex-end', gap: 8 }}>
              <span className="cresce">➕ {nuovo.nome}</span>
              <label className="campo">
                <span>Quanto ({UNITA[nuovo.dimensione]})</span>
                <input inputMode="decimal" value={quantita} autoFocus onChange={(e) => setQuantita(e.target.value)} style={{ width: 90 }} />
              </label>
              <button type="button" className="bottone primario piccolo" onClick={aggiungi}>
                Aggiungi
              </button>
              <button type="button" className="bottone piccolo" onClick={() => (setNuovo(null), setErrore(null))}>
                Annulla
              </button>
            </div>
          ) : (
            <CercaIngrediente
              indice={indice}
              etichetta="Aggiungi un ingrediente"
              scegli={(i) => {
                if (i.base) return setErrore(`${i.nome} è un ingrediente di base: non si pesa, non serve aggiungerlo.`);
                setErrore(null);
                setNuovo(i);
              }}
            />
          )}
          {errore && (
            <p className="errore" role="alert">
              {errore}
            </p>
          )}
        </>
      )}
    </section>
  );
}
