/** La raccolta differenziata di un giorno, sempre in bella vista in cima alla pagina del giorno. */
import { type CalendarioRaccolta, risolviGiorno, TIPI_RACCOLTA } from '../../dominio/raccolta';
import { IconaRaccolta } from '../../ui/Icona';

export function RaccoltaGiorno({ giorno, calendario }: { giorno: string; calendario: CalendarioRaccolta }) {
  // Se la famiglia non l'ha impostata (Impostazioni › Raccolta differenziata) non c'è nulla da mostrare.
  if (!calendario.regole.length) return null;
  const tipi = risolviGiorno(calendario, giorno, calendario.zonaScelta);
  return (
    <section className={`scheda oggi-raccolta${tipi.length ? '' : ' nessuna'}`} aria-label="Raccolta differenziata">
      <p style={{ margin: 0 }}>
        {tipi.length ? (
          <>
            <span className="prefisso-raccolta">Raccolta: </span>
            {tipi.map((t, i) => (
              <span key={t}>
                {i > 0 && ' · '}
                <IconaRaccolta tipo={t} /> {(TIPI_RACCOLTA.find((x) => x.valore === t)?.nome ?? t).toLowerCase()}
              </span>
            ))}
          </>
        ) : (
          <span className="tenue">Niente da portare fuori</span>
        )}
      </p>
    </section>
  );
}
