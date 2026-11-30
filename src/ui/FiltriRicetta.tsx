/**
 * Filtri delle ricette usati sia in Ricette sia in «Aggiungi piatto» del Menu, così si cercano allo stesso modo:
 * una sola casella per ricette e ingredienti, tipi rapidi e ricette segnate ⭐ / 💫.
 */
import { useMemo } from 'react';
import { PRINCIPALI, type Principale } from '../dominio/principale';
import type { Indice } from '../dominio/ricette';
import type { ModoSuggerimento } from '../dominio/suggerimenti';

export interface FiltroIngredienti {
  principale: Principale | null;
  /** Un ingrediente preciso (id), cercato per nome. */
  ingrediente: string | null;
}

/**
 * Una sola casella per cercare: il testo trova le ricette per nome o per ingrediente, e intanto propone gli
 * ingredienti che corrispondono; toccandone uno diventa un filtro preciso (chip con ✕). Sotto, i tipi rapidi.
 */
export function CercaRicetta({
  indice,
  etichetta,
  segnaposto,
  testo,
  cambiaTesto,
  filtro,
  cambia,
  autoFocus,
  tipiRapidi = true,
}: {
  indice: Indice;
  etichetta: string;
  segnaposto: string;
  testo: string;
  cambiaTesto: (t: string) => void;
  filtro: FiltroIngredienti;
  cambia: (f: Partial<FiltroIngredienti>) => void;
  autoFocus?: boolean;
  /** La riga di «tipi rapidi» (pasta, riso, carne…) sotto la ricerca: la si nasconde quando sta altrove (es. nel foglio Filtri di «Aggiungi piatto»). */
  tipiRapidi?: boolean;
}) {
  // Solo gli ingredienti che qualche ricetta usa (con i loro «genitori»: pasta, funghi…).
  const usati = useMemo(() => indice.estendi(indice.ricette.flatMap((r) => r.ingredienti.map((g) => g.ingrediente_id))), [indice]);
  const scelto = filtro.ingrediente ? indice.ingrediente(filtro.ingrediente) : null;
  const proposti = testo.trim().length >= 2 ? indice.cercaIngredienti(testo, 30).filter((i) => usati.has(i.id) && !indice.ingrediente(i.id)?.base && i.id !== filtro.ingrediente).slice(0, 6) : [];
  return (
    <div className="campo cerca-ricetta">
      <label>
        <span>{etichetta}</span>
        <input type="search" value={testo} onChange={(e) => cambiaTesto(e.target.value)} placeholder={segnaposto} autoFocus={autoFocus} />
      </label>
      {scelto && (
        <div className="riga" style={{ gap: 6, marginTop: 6 }}>
          <span className="etichetta-campo">Con</span>
          <button type="button" className="chip-scelto" onClick={() => cambia({ ingrediente: null })} aria-label={`Togli ${scelto.nome}`}>
            {scelto.emoji} {scelto.nome} ✕
          </button>
        </div>
      )}
      {proposti.length > 0 && (
        <div className="riga ingredienti-trovati" style={{ gap: 6, marginTop: 6, alignItems: 'center' }}>
          <span className="etichetta-campo">Ricette con</span>
          <div className="scelte compatte" role="group" aria-label="Ingredienti trovati" style={{ margin: 0, padding: 0, flex: 1 }}>
            {proposti.map((i) => (
              <button
                key={i.id}
                type="button"
                onClick={() => {
                  cambia({ ingrediente: i.id });
                  cambiaTesto('');
                }}
              >
                {i.emoji} {i.nome}
              </button>
            ))}
          </div>
        </div>
      )}
      {tipiRapidi && (
        <div className="scelte compatte" role="group" aria-label="Ingrediente principale" style={{ marginTop: 6 }}>
          {PRINCIPALI.map((p) => (
            <button key={p.id} type="button" aria-pressed={filtro.principale === p.id} onClick={() => cambia({ principale: filtro.principale === p.id ? null : p.id })}>
              {p.emoji} {p.nome}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export type Segno = 'preferita' | 'ospiti';

/** `acceso` e `spento`: cosa dice il tasto nella scheda ricetta quando è segnata e quando no. */
export const SEGNI: { id: Segno; emoji: string; nome: string; filtro: string; acceso: string; spento: string }[] = [
  { id: 'preferita', emoji: '⭐', nome: 'Preferita', filtro: 'Preferite', acceso: 'Nei preferiti', spento: 'Aggiungi ai preferiti' },
  { id: 'ospiti', emoji: '💫', nome: 'Da ospiti', filtro: 'Per ospiti', acceso: 'Per gli ospiti', spento: 'Aggiungi per gli ospiti' },
];

/** Solo le ⭐ preferite o solo le 💫 da fare agli ospiti (un tocco accende, un altro spegne). */
export function BottoniSegno({ segno, cambia }: { segno: Segno | null; cambia: (s: Segno | null) => void }) {
  return (
    <div className="gruppo-in-riga" role="group" aria-label="Ricette segnate">
      {SEGNI.map((s) => (
        <button key={s.id} type="button" aria-pressed={segno === s.id} onClick={() => cambia(segno === s.id ? null : s.id)}>
          {s.emoji} {s.filtro}
        </button>
      ))}
    </div>
  );
}

export const MODI: { id: ModoSuggerimento; emoji: string; nome: string; spiega: string }[] = [
  { id: 'casa', emoji: '🏠', nome: 'Con ciò che ho', spiega: 'prima quelle con tutto in casa, poi quelle a cui manca una o due cose' },
  { id: 'ricettario', emoji: '📖', nome: 'Dal ricettario', spiega: 'prima le ⭐ preferite, quelle che piacciono e quelle che non fate da tempo' },
];

/** Come suggerire: con ciò che c'è in casa o da tutto il ricettario. */
export function BottoniModo({ modo, cambia, obbligatorio, casaVuota }: { modo: ModoSuggerimento | null; cambia: (m: ModoSuggerimento | null) => void; obbligatorio?: boolean; casaVuota?: boolean }) {
  return (
    <div className="gruppo-in-riga" role="group" aria-label="Suggerisci">
      {MODI.map((m) => (
        <button
          key={m.id}
          type="button"
          aria-pressed={modo === m.id}
          disabled={m.id === 'casa' && casaVuota}
          title={m.id === 'casa' && casaVuota ? 'In casa non c’è ancora niente' : m.spiega}
          onClick={() => cambia(modo === m.id ? (obbligatorio ? m.id : null) : m.id)}
        >
          {m.emoji} {m.nome}
        </button>
      ))}
    </div>
  );
}
