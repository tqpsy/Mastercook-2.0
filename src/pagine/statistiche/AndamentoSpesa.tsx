/** Statistiche: andamento della spesa su un periodo più lungo di quanto mostri Speso in Spesa (riusa dominio/speso.ts). */
import { useVista } from '../../dati/contesto';
import type { Indice } from '../../dominio/ricette';
import { formattaEuro } from '../../dominio/unita';
import { useDatiSpesa } from '../Spesa';
import { Barre, useResoconto } from '../Speso';
import { useInizioStatistiche } from './comuni';

const MESI = 12;

export function AndamentoSpesa({ indice }: { indice: Indice }) {
  const vista = useVista();
  const dal = useInizioStatistiche();
  const { acquisti, righe } = useDatiSpesa(vista);
  const resoconto = useResoconto(vista, indice, acquisti, righe, MESI);
  const mesi = dal ? resoconto.mesi.filter((m) => m.mese >= dal.slice(0, 7)) : resoconto.mesi;

  if (!mesi.some((m) => m.spese)) return null;
  const totale = mesi.reduce((s, m) => s + m.euro, 0);
  const mesiConSpese = mesi.filter((m) => m.spese).length;

  return (
    <section className="scheda" aria-label="Andamento della spesa">
      <h2 style={{ marginTop: 0 }}>Andamento della spesa</h2>
      <p className="tenue piccolo">Gli ultimi {MESI} mesi.</p>
      <Barre mesi={mesi} />
      <p style={{ marginTop: 12, marginBottom: 0 }}>
        <strong>{formattaEuro(totale)}</strong> <span className="tenue">in totale, {formattaEuro(totale / Math.max(1, mesiConSpese))} di media al mese</span>
      </p>
    </section>
  );
}
