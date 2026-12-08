/**
 * Modalità schermo: la settimana a tutto schermo — per un tablet appeso in cucina (o il telefono), da
 * leggere al volo. Sul tablet è la stessa griglia del Calendario, ingrandita; sul telefono un elenco dei
 * giorni che scorre in verticale, uno sopra l'altro invece che affiancati. Un tocco su un giorno apre il
 * suo foglio modificabile, lo stesso del Menu: si aggiungono o cambiano i piatti senza uscire dalla
 * modalità schermo. Indietro del telefono, solo in quella scheda, torna alla settimana restando a tutto
 * schermo — si esce solo toccando di nuovo il logo (mai con Indietro, per non uscirne per sbaglio). In
 * fondo, se la famiglia l'ha impostata (Impostazioni › Raccolta differenziata), la raccolta del giorno.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { righeAttive, useVista } from '../dati/contesto';
import { useIndice } from '../dati/indice';
import { type DatiMenu, descrivi, useDatiMenu, useProlungaFissi } from '../dati/menu';
import { type CategoriaPasto, dataLunga, giorniDellaSettimana, lunedi, nomeGiorno, nomeSettimana, type PortataMenu } from '../dominio/menu';
import { raccoltaDa } from '../dominio/raccolta';
import type { Indice } from '../dominio/ricette';
import { oggi, piuGiorni } from '../dominio/scadenze';
import { useLargo, useScorrimento } from '../pagine/menu/gesti';
import { CellaRaccolta, SegniPiatto, SettimanaGriglia } from '../pagine/menu/Riquadri';
import { FoglioGiorno } from '../pagine/menu/FoglioGiorno';
import { Icona, IconaPasto } from './Icona';

/** Qui c'è più spazio verticale che nel Calendario (niente barra dei comandi, solo da guardare): un piatto in
 * più prima di riassumere il resto con «+N altri». */
const PIATTI_VISIBILI_IN_CELLA_SCHERMO = 4;

/** Un pasto di un giorno nella griglia del tablet: come un riquadro del Menu, ma solo da guardare. */
function CellaLettura({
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
  const mostrate = portate.slice(0, PIATTI_VISIBILI_IN_CELLA_SCHERMO);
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
function rigaPastoTelefono(indice: Indice, dati: DatiMenu, c: CategoriaPasto, portate: PortataMenu[]) {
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

export function ModalitaSchermo({ esci }: { esci: () => void }) {
  const vista = useVista();
  const indice = useIndice(vista);
  const dati = useDatiMenu(vista);
  const largo = useLargo();
  const giorno = oggi();
  // Si parte dalla settimana di oggi, ma si può scorrere avanti e indietro (freccette o dito): la griglia
  // resta solo da guardare, l'orologio in alto mostra comunque l'ora e la data vere.
  const [lun, setLun] = useState(() => lunedi(giorno));
  const giorni = giorniDellaSettimana(lun);
  const fine = giorni[6];
  const dueSettimane = piuGiorni(giorno, 13);
  useProlungaFissi(fine > dueSettimane ? fine : dueSettimane);
  const vai = (verso: 1 | -1) => setLun((l) => piuGiorni(l, 7 * verso));
  const scorrimento = useScorrimento((verso) => vai(verso));
  const giaOggi = lun === lunedi(giorno);

  const [giornoAperto, setGiornoAperto] = useState<string | null>(null);
  const [ora, setOra] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setOra(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    // Esc chiude il dettaglio del giorno se è aperto, altrimenti esce dalla modalità: come il tasto Indietro.
    const tasto = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (giornoAperto) setGiornoAperto(null);
      else esci();
    };
    window.addEventListener('keydown', tasto);
    return () => window.removeEventListener('keydown', tasto);
  }, [esci, giornoAperto]);

  if (!vista.pronta || !indice) {
    return createPortal(
      <div className="schermo-settimana" role="dialog" aria-modal="true" aria-label="Modalità schermo">
        <p className="tenue">Sto caricando il menu…</p>
      </div>,
      document.body,
    );
  }

  const settimana = dati.portate.filter((p) => p.data >= lun && p.data <= fine);
  const categorie = dati.categorie.filter((c) => c.attiva || settimana.some((p) => p.categoria === c.valore));
  const piatti = (data: string, categoria: string) => dati.portate.filter((p) => p.data === data && p.categoria === categoria);
  const conferme = vista.righe.conferma_pasto;
  const confermato = (id: string) => !!conferme?.some((x) => x.portata_id === id && x.attiva && !x.eliminato_il);
  const famiglia = righeAttive(vista, 'famiglia')[0];
  const calendarioRaccolta = raccoltaDa(famiglia?.impostazioni);
  const raccoltaConfigurata = calendarioRaccolta.regole.length > 0;
  const apriGiorno = (g: string) => setGiornoAperto(g);

  return createPortal(
    <div className="schermo-settimana" role="dialog" aria-modal="true" aria-label="Modalità schermo: la settimana">
      <div className="schermo-testata">
        <button className="schermo-logo" aria-label="Esci dalla modalità schermo" onClick={esci}>
          <Icona nome="comprimi" grandezza={26} />
        </button>
        <div className="schermo-titolo">
          <p className="sopratitolo">Modalità schermo</p>
          <h1>Settimana {nomeSettimana(lun)}</h1>
          {/* Sotto il titolo (mai accanto): così la settimana a cavallo tra due mesi, più lunga, non si tronca
              sul telefono stretto. */}
          <div className="schermo-navigazione-settimana">
            <button className="bottone piccolo tondo" aria-label="Settimana precedente" onClick={() => vai(-1)}>
              <Icona nome="indietro" grandezza={16} />
            </button>
            {!giaOggi && (
              <button className="bottone piccolo schermo-torna-oggi" onClick={() => setLun(lunedi(giorno))}>
                Oggi
              </button>
            )}
            <button className="bottone piccolo tondo" aria-label="Settimana successiva" onClick={() => vai(1)}>
              <Icona nome="avanti" grandezza={16} />
            </button>
          </div>
        </div>
        <div className="schermo-orologio">
          <strong>{ora.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</strong>
          <span>{dataLunga(giorno)}</span>
        </div>
      </div>

      <div className="schermo-corpo" {...scorrimento}>
        {largo ? (
          <SettimanaGriglia
            riserva={16}
            largo
            giorni={giorni}
            categorie={categorie}
            oggiData={giorno}
            scelto={giorno}
            apriGiorno={apriGiorno}
            cella={(g, c) => <CellaLettura key={`${g}|${c.valore}`} indice={indice} dati={dati} categoria={c} portate={piatti(g, c.valore)} confermato={confermato} />}
            raccolta={raccoltaConfigurata ? (g) => <CellaRaccolta giorno={g} calendario={calendarioRaccolta} /> : undefined}
          />
        ) : null}
        {!largo && (
          <div className="schermo-giorni">
            {giorni.map((g) => {
              const diOggi = g === giorno;
              return (
                <button key={g} className="schermo-giorno" onClick={() => apriGiorno(g)} aria-label={`Apri ${dataLunga(g)}`}>
                  <span className={`schermo-giorno-testata${diOggi ? ' oggi' : ''}`}>
                    {nomeGiorno(g, true).toUpperCase()} <strong>{Number(g.slice(8))}</strong>
                    {diOggi && ' · oggi'}
                  </span>
                  {categorie.map((c) => rigaPastoTelefono(indice, dati, c, piatti(g, c.valore)))}
                  {raccoltaConfigurata && (
                    <div className="schermo-giorno-raccolta">
                      <CellaRaccolta giorno={g} calendario={calendarioRaccolta} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {giornoAperto && (
        <FoglioGiorno giorno={giornoAperto} oggiData={giorno} indice={indice} dati={dati} categorie={categorie} largo={largo} chiudi={() => setGiornoAperto(null)} />
      )}
    </div>,
    document.body,
  );
}
