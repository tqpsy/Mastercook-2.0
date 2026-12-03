import { useState } from 'react';
import { useFamiglia } from '../dati/contesto';
import type { Classe } from '../catalogo/tipi';
import { classiDi } from '../dominio/interpreta';
import { emojiRepartoIngrediente } from '../dominio/iconeCibo';
import type { Indice, Ingrediente } from '../dominio/ricette';
import { ALLERGENI_UE } from '../dominio/vincoli';
import type { Dimensione } from '../dominio/unita';

const TIPI: { id: Classe; nome: string }[] = [
  { id: 'carne', nome: '🥩 Carne' },
  { id: 'maiale', nome: '🐖 Maiale' },
  { id: 'pesce', nome: '🐟 Pesce' },
  { id: 'latticini', nome: '🧀 Latte o formaggi' },
  { id: 'uova', nome: '🥚 Uova' },
  { id: 'alcol', nome: '🍷 Alcol' },
  { id: 'miele', nome: '🍯 Miele' },
];

const BOZZA: Ingrediente = {
  id: 'bozza',
  nome: '',
  sinonimi: [],
  reparto: 'altro',
  dimensione: 'massa',
  luogo: 'dispensa',
  giorni: null,
  allergeni: [],
  allergeni_noti: false,
  classi: [],
  genitore: null,
  base: false,
  emoji: '🛒',
  di_sistema: false,
};

const DIMENSIONI: { id: Dimensione; nome: string }[] = [
  { id: 'massa', nome: 'Si pesa (g, kg)' },
  { id: 'volume', nome: 'Si misura (ml, l)' },
  { id: 'pezzi', nome: 'Si conta (pezzi)' },
];

/**
 * Cerca un ingrediente nel catalogo e in quelli della famiglia. Se non c'è, lo si aggiunge alla
 * famiglia: allergeni compresi, oppure «non lo so» (le ricette che lo usano saranno «da verificare»).
 */
export function CercaIngrediente({
  indice,
  scegli,
  etichetta = 'Ingrediente',
  autoFocus,
  iniziale = '',
}: {
  indice: Indice;
  scegli: (i: Ingrediente) => void;
  etichetta?: string;
  autoFocus?: boolean;
  iniziale?: string;
}) {
  const [testo, setTesto] = useState(iniziale);
  const [nuovo, setNuovo] = useState(false);
  const trovati = indice.cercaIngredienti(testo, 8);

  if (nuovo) return <NuovoIngrediente nome={testo.trim()} indice={indice} fatto={scegli} annulla={() => setNuovo(false)} />;

  return (
    <div className="campo">
      <label>
        <span>{etichetta}</span>
        <input value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Cerca: pomodori, latte, spaghetti…" autoFocus={autoFocus} />
      </label>
      {testo.trim() && (
        <ul className="elenco risultati" aria-label="Risultati">
          {trovati.map((i) => (
            <li key={i.id}>
              <button type="button" className="voce" onClick={() => scegli(i)}>
                <span aria-hidden>{i.emoji}</span> {i.nome}
                {!i.di_sistema && <span className="tenue"> · della famiglia</span>}
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="voce" onClick={() => setNuovo(true)}>
              + Aggiungi «{testo.trim()}» come nuovo ingrediente
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}

function NuovoIngrediente({ nome: iniziale, indice, fatto, annulla }: { nome: string; indice: Indice; fatto: (i: Ingrediente) => void; annulla: () => void }) {
  const { esegui } = useFamiglia();
  const [nome, setNome] = useState(iniziale);
  const [dimensione, setDimensione] = useState<Dimensione | null>(null);
  const [reparto, setReparto] = useState('altro');
  const [allergeniNoti, setAllergeniNoti] = useState<boolean | null>(null);
  const [allergeni, setAllergeni] = useState<string[]>([]);
  // Che cos'è: serve per vegetariani, crudi, alcol. Si parte da quello che l'app capisce dal nome.
  const [classi, setClassi] = useState<Classe[] | null>(null);
  const capite = classiDi(indice, { ...BOZZA, nome });
  const scelte = classi ?? capite.classi;

  async function salva() {
    if (!dimensione || allergeniNoti === null || !nome.trim()) return;
    const id = crypto.randomUUID();
    // Non c'è un modo per scegliere a mano l'icona di un ingrediente della famiglia: è quella del reparto.
    const emojiReparto = indice.catalogo.reparti.find((r) => r.id === reparto)?.emoji ?? '🛒';
    const emoji = emojiRepartoIngrediente(nome.trim(), reparto, emojiReparto);
    const dati = { id, nome: nome.trim(), dimensione, reparto, allergeni: allergeniNoti ? allergeni : [], allergeni_noti: allergeniNoti, classi: scelte, emoji };
    await esegui('crea_ingrediente', dati);
    fatto({ ...dati, sinonimi: [], luogo: 'dispensa', giorni: null, genitore: null, base: false, di_sistema: false, versione: 1, in_attesa: true });
  }

  return (
    <div className="scheda" style={{ background: 'var(--superficie-2)' }}>
      <h3>Nuovo ingrediente</h3>
      <label className="campo">
        <span>Nome</span>
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} />
      </label>
      <div className="campo">
        <span>Come si misura</span>
        <div className="scelte">
          {DIMENSIONI.map((d) => (
            <button type="button" key={d.id} aria-pressed={dimensione === d.id} onClick={() => setDimensione(d.id)}>
              {d.nome}
            </button>
          ))}
        </div>
      </div>
      <label className="campo">
        <span>Reparto</span>
        <select value={reparto} onChange={(e) => setReparto(e.target.value)}>
          {indice.catalogo.reparti.map((r) => (
            <option key={r.id} value={r.id}>
              {r.emoji} {r.nome}
            </option>
          ))}
        </select>
      </label>
      <div className="campo">
        <span>Allergeni</span>
        <div className="scelte">
          <button type="button" aria-pressed={allergeniNoti === false} onClick={() => setAllergeniNoti(false)}>
            Non lo so
          </button>
          <button type="button" aria-pressed={allergeniNoti === true} onClick={() => setAllergeniNoti(true)}>
            Li conosco
          </button>
        </div>
        {allergeniNoti === false && <p className="tenue">Le ricette che lo usano saranno segnate «da verificare» per chi ha allergie.</p>}
        {allergeniNoti && (
          <>
            <p className="tenue">Tocca quelli che contiene (nessuno se non ne contiene).</p>
            <div className="scelte">
              {ALLERGENI_UE.map((a) => {
                const codice = a.oggetto.slice(4);
                const dentro = allergeni.includes(codice);
                return (
                  <button type="button" key={codice} aria-pressed={dentro} onClick={() => setAllergeni((xs) => (dentro ? xs.filter((x) => x !== codice) : [...xs, codice]))}>
                    {a.nome}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
      <div className="campo">
        <span>Contiene (tocca quelli giusti, nessuno se non ne contiene)</span>
        <div className="scelte">
          {TIPI.map((t) => {
            const dentro = scelte.includes(t.id);
            return (
              <button type="button" key={t.id} aria-pressed={dentro} onClick={() => setClassi(dentro ? scelte.filter((x) => x !== t.id) : [...scelte, t.id])}>
                {t.nome}
              </button>
            );
          })}
        </div>
      </div>
      <div className="riga">
        <button type="button" className="bottone" onClick={annulla}>
          Indietro
        </button>
        <button type="button" className="bottone primario cresce" disabled={!dimensione || allergeniNoti === null || !nome.trim()} onClick={salva}>
          Aggiungi ingrediente
        </button>
      </div>
    </div>
  );
}
