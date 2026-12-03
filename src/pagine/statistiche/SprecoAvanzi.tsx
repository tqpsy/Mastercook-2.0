/** Statistiche: quante volte si è buttato qualcosa negli ultimi mesi, e quanto degli avanzi si mangia davvero. */
import { useMemo } from 'react';
import { useVista } from '../../dati/contesto';
import { oggi } from '../../dominio/scadenze';
import { nomeMese, ultimiMesi } from '../../dominio/speso';
import { bilancioAvanzi, sprecoPerMese } from '../../dominio/statistiche';
import { BarraValore, useInizioStatistiche } from './comuni';

const MESI = 6;

function useMovimenti(dal: string | null) {
  const { movimento } = useVista().righe;
  return useMemo(
    () =>
      (movimento ?? [])
        .map((m) => ({ lotto_id: String(m.lotto_id), variazione: Number(m.variazione), causale: String(m.causale), creato_il: String(m.creato_il ?? '') }))
        .filter((m) => !dal || m.creato_il >= dal),
    [movimento, dal],
  );
}

export function SprecoAvanzi() {
  const vista = useVista();
  const dal = useInizioStatistiche();
  const movimenti = useMovimenti(dal);
  const mesi = useMemo(() => ultimiMesi(oggi(), MESI), []);
  const perMese = useMemo(() => sprecoPerMese(movimenti, mesi), [movimenti, mesi]);
  const lottiAvanzo = useMemo(() => new Set((vista.righe.lotto ?? []).filter((l) => l.ingrediente_id === 'ing:avanzo').map((l) => String(l.id))), [vista.righe.lotto]);
  const bilancio = useMemo(() => bilancioAvanzi(movimenti, lottiAvanzo), [movimenti, lottiAvanzo]);
  const massimo = Math.max(...perMese.map((m) => m.episodi), 1);
  const totaleEpisodi = perMese.reduce((s, m) => s + m.episodi, 0);

  if (!vista.pronta) return null;
  if (!totaleEpisodi && !bilancio.creati) return null;

  return (
    <section className="scheda" aria-label="Spreco e avanzi">
      <h2 style={{ marginTop: 0 }}>Spreco e avanzi</h2>
      {totaleEpisodi > 0 ? (
        <>
          <p className="tenue piccolo">Quante volte si è buttato qualcosa (scaduto o sprecato), negli ultimi {MESI} mesi.</p>
          {perMese.map((m) => (
            <BarraValore key={m.mese} etichetta={nomeMese(m.mese)} valore={m.episodi} totale={massimo} />
          ))}
        </>
      ) : (
        <p className="tenue">Negli ultimi {MESI} mesi non è stato registrato niente di buttato.</p>
      )}
      {bilancio.creati > 0 && (
        <>
          <h3 className="tenue piccolo" style={{ margin: '16px 0 4px' }}>
            Degli avanzi messi in casa
          </h3>
          <ul className="elenco">
            <li className="riga spazio">
              <span>Mangiati</span>
              <span className="tenue">{bilancio.consumati === 1 ? '1 porzione' : `${bilancio.consumati} porzioni`}</span>
            </li>
            <li className="riga spazio">
              <span>Buttati</span>
              <span className="tenue">{bilancio.buttati === 1 ? '1 porzione' : `${bilancio.buttati} porzioni`}</span>
            </li>
            <li className="riga spazio">
              <span>Ancora in casa</span>
              <span className="tenue">
                {Math.max(0, bilancio.creati - bilancio.consumati - bilancio.buttati) === 1
                  ? '1 porzione'
                  : `${Math.max(0, bilancio.creati - bilancio.consumati - bilancio.buttati)} porzioni`}
              </span>
            </li>
          </ul>
        </>
      )}
    </section>
  );
}
