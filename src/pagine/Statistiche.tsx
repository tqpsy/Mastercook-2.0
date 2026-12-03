/** Statistiche sulla famiglia: qualità nutrizionale in dispensa, spreco e avanzi, andamento della spesa, fedeltà al menu. */
import { useVista } from '../dati/contesto';
import { useIndice } from '../dati/indice';
import { AndamentoSpesa } from './statistiche/AndamentoSpesa';
import { FedeltaMenu } from './statistiche/FedeltaMenu';
import { Qualita } from './statistiche/Qualita';
import { SprecoAvanzi } from './statistiche/SprecoAvanzi';

export function Statistiche() {
  const vista = useVista();
  const indice = useIndice(vista);

  if (!vista.pronta || !indice) return <p className="tenue">Sto caricando le statistiche…</p>;

  return (
    <>
      <h2 style={{ marginTop: 0 }}>Statistiche</h2>
      <Qualita indice={indice} />
      <SprecoAvanzi />
      <AndamentoSpesa indice={indice} />
      <FedeltaMenu />
    </>
  );
}
