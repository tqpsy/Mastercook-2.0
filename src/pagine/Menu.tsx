import { useEffect, useRef, useState } from 'react';
import { righeAttive, useFamiglia, useVista } from '../dati/contesto';
import { useIndice } from '../dati/indice';
import { dataLunga, giorniDellaSettimana, lunedi, nomeGiorno, nomeSettimana, ripetiSettimana } from '../dominio/menu';
import { raccoltaDa } from '../dominio/raccolta';
import { ProponiSettimana } from './Proposte';
import { FacciaAntonino } from './Antonino';
import { oggi, piuGiorni } from '../dominio/scadenze';
import { useDatiMenu, useProlungaFissi } from '../dati/menu';
import { Icona } from '../ui/Icona';
import { aggiungiPasso, togliPasso } from '../ui/indietro';
import { useLargo, useScorrimento } from './menu/gesti';
import { CellaRaccolta, SettimanaGriglia } from './menu/Riquadri';
import { CellaLettura, rigaPastoTelefono } from './menu/CalendarioLettura';
import { Pasti } from './menu/Pasti';
import { GiornoMenu } from './menu/GiornoMenu';
import { Oggi } from './Oggi';

/** L'ora e la data in alto a destra, come nello schermo di sola lettura di prima. */
function Orologio() {
  const [ora, setOra] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setOra(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="calendario-orologio">
      <strong>{ora.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</strong>
      <span>{dataLunga(oggi())}</span>
    </div>
  );
}

/**
 * Calendario: la settimana, solo da guardare (griglia sul tablet, un giorno sopra l'altro sul telefono).
 * Si modifica toccando un giorno: si apre a schermo intero, e Indietro torna alla settimana. Oggi ha la
 * sua pagina (saluto, Mangiato, da usare presto); gli altri giorni quella dei pasti da riempire.
 */
export function Menu({ vai }: { vai: (scheda: 'spesa' | 'casa') => void }) {
  const vista = useVista();
  const indice = useIndice(vista);
  const dati = useDatiMenu(vista);
  const { esegui } = useFamiglia();
  const famigliaRiga = righeAttive(vista, 'famiglia')[0];
  const calendarioRaccolta = raccoltaDa(famigliaRiga?.impostazioni);
  const raccoltaConfigurata = calendarioRaccolta.regole.length > 0;
  const giorno = oggi();
  const [lun, setLun] = useState(() => lunedi(giorno));
  const [altro, setAltro] = useState(false);
  // Il giorno aperto a schermo intero (toccandolo nella settimana).
  const [giornoAperto, setGiornoAperto] = useState<string | null>(null);
  const [pasti, setPasti] = useState(false);
  const [proponi, setProponi] = useState(false);
  const largo = useLargo();
  const fineSettimana = piuGiorni(lun, 6);
  const dueSettimane = piuGiorni(giorno, 13);
  useProlungaFissi(fineSettimana > dueSettimane ? fineSettimana : dueSettimane);
  const scorrimento = useScorrimento((verso) => setLun((l) => piuGiorni(l, 7 * verso)));
  // Nel giorno aperto si scorre di giorno in giorno (anche oltre la settimana, che segue).
  const scorrimentoGiorno = useScorrimento((verso) => {
    if (!giornoAperto) return;
    const nuovo = piuGiorni(giornoAperto, verso);
    setGiornoAperto(nuovo);
    setLun(lunedi(nuovo));
  });

  // Il tasto Indietro del telefono chiude il giorno e torna alla settimana.
  const chiudiGiorno = useRef(() => setGiornoAperto(null));
  const aperto = giornoAperto !== null;
  useEffect(() => {
    if (!aperto) return;
    const passo = aggiungiPasso(() => chiudiGiorno.current());
    return () => togliPasso(passo);
  }, [aperto]);

  if (!vista.pronta || !indice) return <p className="tenue">Sto caricando il menu…</p>;
  const giorni = giorniDellaSettimana(lun);
  const fine = giorni[6];
  const settimana = dati.portate.filter((p) => p.data >= lun && p.data <= fine);
  const precedente = dati.portate.filter((p) => p.data >= piuGiorni(lun, -7) && p.data < lun);
  // Si vedono i pasti attivi, più quelli spenti che in questa settimana hanno già qualcosa.
  const categorie = dati.categorie.filter((c) => c.attiva || settimana.some((p) => p.categoria === c.valore));
  const piatti = (data: string, categoria: string) => dati.portate.filter((p) => p.data === data && p.categoria === categoria);
  const conferme = vista.righe.conferma_pasto;
  const confermato = (id: string) => !!conferme?.some((x) => x.portata_id === id && x.attiva && !x.eliminato_il);

  async function ripeti() {
    if (settimana.length && !window.confirm(`Aggiungere i ${precedente.length} piatti della settimana prima a quelli già in menu?`)) return;
    const dati2 = ripetiSettimana(precedente, dati.eccezioni, piuGiorni(lun, -7), lun, () => crypto.randomUUID());
    await esegui('ripeti_portate', dati2);
  }

  // I pasti ancora vuoti da oggi in poi: quelli che «Riempi i vuoti» può proporre.
  const vuoti = giorni.filter((g) => g >= giorno).reduce((n, g) => n + categorie.filter((c) => !piatti(g, c.valore).length).length, 0);

  const altreAzioni = (
    <div className="altre-azioni">
      <button className="bottone piccolo tondo" aria-label="Altre azioni" aria-expanded={altro} onClick={() => setAltro(!altro)}>
        ⋯
      </button>
      {altro && (
        <div className="tendina" role="group" aria-label="Altre azioni sul menu">
          {precedente.length > 0 && (
            <button
              className="voce"
              onClick={() => {
                setAltro(false);
                void ripeti();
              }}
            >
              ↻ Ripeti la settimana prima
            </button>
          )}
          <button
            className="voce"
            onClick={() => {
              setAltro(false);
              setPasti(true);
            }}
          >
            Tipi di pasti
          </button>
        </div>
      )}
    </div>
  );
  // «Oggi» c'è sempre (la riga in alto non cambia mai): spento quando si sta già guardando la settimana di oggi.
  const giaOggi = lun === lunedi(giorno);
  const tornaOggi = (
    <button className="bottone piccolo torna-oggi" aria-label="Torna a oggi" disabled={giaOggi} onClick={() => setLun(lunedi(giorno))}>
      Oggi
    </button>
  );
  const riempi = fine >= giorno && vuoti > 0 && (
    <button className="bottone primario riempi-vuoti con-antonino" onClick={() => setProponi(true)} aria-label="Antonino, riempi la settimana">
      <FacciaAntonino piccola />
      <span>
        Riempi<span className="estensione"> i vuoti</span>
      </span>
    </button>
  );
  const cellaRaccolta = raccoltaConfigurata ? (g: string) => <CellaRaccolta giorno={g} calendario={calendarioRaccolta} /> : undefined;
  return (
    <>
      {giornoAperto && (
        <div className="pagina-giorno-aperto" {...scorrimentoGiorno}>
          <button className="link torna" aria-label="Torna al calendario" onClick={() => setGiornoAperto(null)}>
            <Icona nome="indietro" grandezza={20} />
            Calendario
          </button>
          {/* Il tasto «Calendario» resta fermo: scorrono solo i pasti, e solo se non ci stanno nello schermo. */}
          <div className="giorno-aperto-corpo">
            {giornoAperto === giorno ? (
              <Oggi vai={vai} />
            ) : (
              <GiornoMenu key={giornoAperto} giorno={giornoAperto} oggiData={giorno} indice={indice} dati={dati} categorie={categorie} largo={largo} raccolta={calendarioRaccolta} />
            )}
          </div>
        </div>
      )}
      <div className="calendario-corpo" hidden={aperto}>
        <header className="calendario-testata">
          <div className="calendario-titolo-blocco">
            <p className="sopratitolo">Calendario</p>
            <h2 className="calendario-titolo">Settimana {nomeSettimana(lun)}</h2>
            {/* Sotto il titolo (mai accanto): così la settimana a cavallo tra due mesi, più lunga, non si tronca sul telefono stretto. */}
            <div className="calendario-navigazione">
              <button className="bottone piccolo tondo" aria-label="Settimana precedente" onClick={() => setLun(piuGiorni(lun, -7))}>
                <Icona nome="indietro" grandezza={16} />
              </button>
              {tornaOggi}
              <button className="bottone piccolo tondo" aria-label="Settimana successiva" onClick={() => setLun(piuGiorni(lun, 7))}>
                <Icona nome="avanti" grandezza={16} />
              </button>
              {riempi}
              {altreAzioni}
            </div>
          </div>
          <Orologio />
        </header>

        <div className="calendario-lettura" {...scorrimento}>
          {largo ? (
            <div className="area-scorrevole">
              <SettimanaGriglia
                largo
                giorni={giorni}
                categorie={categorie}
                oggiData={giorno}
                scelto={giorno}
                apriGiorno={setGiornoAperto}
                cella={(g, c) => <CellaLettura key={`${g}|${c.valore}`} indice={indice} dati={dati} categoria={c} portate={piatti(g, c.valore)} confermato={confermato} />}
                raccolta={cellaRaccolta}
              />
            </div>
          ) : (
            <div className="schermo-giorni">
              {giorni.map((g) => {
                const diOggi = g === giorno;
                return (
                  <button key={g} className="schermo-giorno" onClick={() => setGiornoAperto(g)} aria-label={`Apri ${dataLunga(g)}`}>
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
      </div>

      {pasti && <Pasti categorie={dati.categorie} chiudi={() => setPasti(false)} />}
      {proponi && <ProponiSettimana indice={indice} dati={dati} giorni={giorni} chiudi={() => setProponi(false)} />}
    </>
  );
}
