/** Statistiche: quanto i pasti confermati sono andati come previsto (src/dominio/consumi.ts). */
import { useMemo } from 'react';
import { useVista } from '../../dati/contesto';
import { NOME_ESITO, type EsitoPasto } from '../../dominio/consumi';
import { oggi, piuGiorni } from '../../dominio/scadenze';
import { fedeltaMenu } from '../../dominio/statistiche';
import { BarraValore, useInizioStatistiche } from './comuni';

const GIORNI = 90;
const ORDINE: EsitoPasto[] = ['come_previsto', 'quantita_diverse', 'altro_piatto', 'saltato'];

export function FedeltaMenu() {
  const { conferma_pasto } = useVista().righe;
  const inizioStatistiche = useInizioStatistiche();
  const conferme = useMemo(() => {
    let dal = piuGiorni(oggi(), -GIORNI);
    if (inizioStatistiche && inizioStatistiche.slice(0, 10) > dal) dal = inizioStatistiche.slice(0, 10);
    return (conferma_pasto ?? [])
      .filter((c) => !c.eliminato_il && c.attiva && String(c.creato_il ?? '').slice(0, 10) >= dal)
      .map((c) => ({ esito: c.esito as EsitoPasto }));
  }, [conferma_pasto, inizioStatistiche]);
  const conteggi = fedeltaMenu(conferme);
  const totale = conferme.length;

  if (!totale) return null;

  return (
    <section className="scheda" aria-label="Fedeltà al menu">
      <h2 style={{ marginTop: 0 }}>Fedeltà al menu</h2>
      <p className="tenue piccolo">
        Come sono andati i pasti confermati negli ultimi {Math.round(GIORNI / 30)} mesi, su {totale === 1 ? '1 pasto' : `${totale} pasti`}.
      </p>
      {ORDINE.map((e) => (
        <BarraValore key={e} etichetta={NOME_ESITO[e]} valore={conteggi[e]} totale={totale} />
      ))}
    </section>
  );
}
