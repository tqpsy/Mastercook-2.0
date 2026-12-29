/** − n + : quanti pezzi o confezioni, un tocco alla volta. Per lo scontrino e la spesa: la misura sta in disparte. */
import { leggiNumero } from '../dominio/unita';

export function ContatorePezzi({ valore, cambia, nome, minimo = 1, unita = 'pezzi' }: { valore: number; cambia: (n: number) => void; nome?: string; minimo?: number; unita?: string }) {
  const di = nome ? ` di ${nome}` : '';
  const n = Number.isFinite(valore) ? valore : minimo;
  return (
    <span className="porzioni-contatore">
      <button type="button" className="bottone tondo" aria-label={`Uno in meno${di}`} disabled={n <= minimo} onClick={() => cambia(Math.max(minimo, n - 1))}>
        −
      </button>
      <input
        className="dato"
        inputMode="numeric"
        aria-label={`Quanti ${unita}${di}`}
        value={String(n)}
        onChange={(e) => {
          const x = leggiNumero(e.target.value);
          if (x !== null && x >= minimo) cambia(Math.min(999, Math.floor(x)));
        }}
        onFocus={(e) => e.target.select()}
      />
      <button type="button" className="bottone tondo piu" aria-label={`Uno in più${di}`} onClick={() => cambia(Math.min(999, n + 1))}>
        +
      </button>
    </span>
  );
}
