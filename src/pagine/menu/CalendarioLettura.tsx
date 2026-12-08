/**
 * Il Calendario è solo da guardare: la settimana come griglia (tablet) o come elenco di giorni (telefono).
 * Un tocco su un giorno lo apre a schermo intero, ed è lì che si aggiunge o si cambia il menu.
 */
import { type DatiMenu, descrivi } from '../../dati/menu';
import { type CategoriaPasto, type PortataMenu } from '../../dominio/menu';
import type { Indice } from '../../dominio/ricette';
import { IconaPasto } from '../../ui/Icona';
import { SegniPiatto } from './Riquadri';

/** Un piatto in più prima di riassumere il resto con «+N altri». */
const PIATTI_VISIBILI_IN_CELLA = 4;

/** Un pasto di un giorno nella griglia del tablet: come un riquadro del Menu, ma solo da guardare. */
export function CellaLettura({
  indice,
  dati,
  categoria: c,
  portate,
  confermato,
}: {
  indice: Indice;
  dati: DatiMenu;
  categoria: CategoriaPasto;
  portate: PortataMenu[];
  confermato: (id: string) => boolean;
}) {
  if (!portate.length) {
    return (
      <div className={`riquadro t-${c.valore} cella vuoto`}>
        <p className="vuoto-riquadro">–</p>
      </div>
    );
  }
  const mostrate = portate.slice(0, PIATTI_VISIBILI_IN_CELLA);
  const altriNascosti = portate.length - mostrate.length;
  return (
    <div className={`riquadro t-${c.valore} cella`}>
      <ul className="piatti-riquadro">
        {mostrate.map((p) => {
          const d = descrivi(indice, dati, p);
          return (
            <li key={p.id}>
              <div className="piatto-riquadro">
                <span className="nome-piatto">
                  <SegniPiatto d={d} portata={p} confermato={confermato(p.id)} />
                  {d.titolo}
                </span>
              </div>
            </li>
          );
        })}
        {altriNascosti > 0 && (
          <li>
            <p className="nota-piatto piu-piatti">+{altriNascosti} altri</p>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Lo stesso pasto come riga sola, per l'elenco dei giorni del telefono (un giorno sopra l'altro, non affiancati). */
export function rigaPastoTelefono(indice: Indice, dati: DatiMenu, c: CategoriaPasto, portate: PortataMenu[]) {
  if (!portate.length) {
    return (
      <div key={c.valore} className={`riquadro t-${c.valore} riga vuoto`}>
        <IconaPasto valore={c.valore} emoji={c.emoji} />
        <span className="nome-piatto tenue">–</span>
      </div>
    );
  }
  const [primo, ...altri] = portate;
  return (
    <div key={c.valore} className={`riquadro t-${c.valore} riga`}>
      <IconaPasto valore={c.valore} emoji={c.emoji} />
      <span className="nome-piatto">{descrivi(indice, dati, primo).titolo}</span>
      {altri.length > 0 && <span className="nota-piatto">+{altri.length}</span>}
    </div>
  );
}
