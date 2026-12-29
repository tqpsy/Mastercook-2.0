/** Una confezione disegnata come un rettangolo smussato che si svuota dal basso: dal verde (tanto) al rosso (poco). */
import type { Gruppo, LottoContato } from '../dominio/confezioni';
import type { StatoCasa } from '../dominio/dopoPasto';
import { NOME_STATO, type Stato, statiDelGruppo } from '../dominio/stato';

/** Quanto è alto il riempimento (0–1) e di che colore, per ogni stato. */
const ASPETTO: Record<Stato, { altezza: number; colore: string }> = {
  tanto: { altezza: 1, colore: '#3F8F4F' },
  piu_di_meta: { altezza: 0.75, colore: '#8AA83A' },
  meta: { altezza: 0.5, colore: '#E3A530' },
  meno_di_meta: { altezza: 0.3, colore: '#D9772F' },
  poco: { altezza: 0.12, colore: '#B8332B' },
  finita: { altezza: 0, colore: '#B8332B' },
};

const CONTORNO = 'M12 4H24Q31 4 31 11V41Q31 48 24 48H12Q5 48 5 41V11Q5 4 12 4z';

/** Una sola confezione, con il livello indicato. `piccola` per le righe di Casa, di base la misura media. */
export function ConfezioneLivello({ stato, piccola, etichetta }: { stato: Stato | null; piccola?: boolean; etichetta?: string }) {
  const a = stato ? ASPETTO[stato] : null;
  const alto = a ? 44 * a.altezza : 0;
  const id = `conf-${stato ?? 'ignoto'}-${piccola ? 'p' : 'm'}`;
  return (
    <svg
      className={`confezione-livello${piccola ? ' piccola' : ''}`}
      viewBox="0 0 36 52"
      role="img"
      aria-label={etichetta ?? (stato ? NOME_STATO[stato] : 'Quanto ne resta non si sa')}
    >
      <clipPath id={id}>
        <path d={CONTORNO} />
      </clipPath>
      {a && alto > 0 && <rect x="5" y={48 - alto} width="26" height={alto} fill={a.colore} clipPath={`url(#${id})`} />}
      {[0.2, 0.4, 0.6, 0.8].map((t) => (
        <line key={t} x1="5" x2="31" y1={48 - 44 * t} y2={48 - 44 * t} stroke="#fff" strokeOpacity="0.55" strokeWidth="1" clipPath={`url(#${id})`} />
      ))}
      <path d={CONTORNO} fill="none" stroke="#52514c" strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}

const MASSIMO_VISIBILI = 4;

/** Le confezioni di una riga di Casa, una accanto all'altra: le chiuse piene, quella aperta con il suo livello. */
export function ConfezioniRiga({ gruppo }: { gruppo: Gruppo<LottoContato> }) {
  const stati = statiDelGruppo(gruppo);
  if (!stati.length) return null;
  const viste = stati.slice(0, MASSIMO_VISIBILI);
  const altre = stati.length - viste.length;
  return (
    <span className="confezioni-riga" aria-label={`${stati.length} ${stati.length === 1 ? 'confezione' : 'confezioni'}`}>
      {viste.map((c, i) => (
        <ConfezioneLivello key={`${c.lotto_id}:${i}`} stato={c.stato} piccola />
      ))}
      {altre > 0 && <span className="tenue piccolo">+{altre}</span>}
    </span>
  );
}

/** Per i prodotti che si contano a pezzi: solo il numero, grande e colorato. */
export function NumeroPezzi({ pezzi }: { pezzi: number }) {
  return <span className="numero-grosso">{pezzi}</span>;
}


/** Come sta un ingrediente in casa: il numero dei pezzi, oppure le confezioni con il loro livello (al massimo 4). */
export function VistaStatoCasa({ stato }: { stato: StatoCasa }) {
  if (stato.tipo === 'pezzi') return <NumeroPezzi pezzi={stato.n} />;
  if (!stato.stati.length) return <span className="tenue piccolo">niente</span>;
  const viste = stato.stati.slice(0, MASSIMO_VISIBILI);
  return (
    <span className="confezioni-riga">
      {viste.map((s, i) => (
        <ConfezioneLivello key={i} stato={s} piccola />
      ))}
      {stato.stati.length > viste.length && <span className="tenue piccolo">+{stato.stati.length - viste.length}</span>}
    </span>
  );
}
