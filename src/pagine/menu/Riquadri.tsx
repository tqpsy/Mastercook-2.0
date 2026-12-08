/** Menu: i riquadri dei pasti e la griglia della settimana. */
import { useEffect, useRef, useState } from 'react';
import { useVista } from '../../dati/contesto';
import { NOME_ESITO } from '../../dominio/compatibilita';
import { type CategoriaPasto, dataLunga, type Eccezione, nomeGiorno, ospitiDel, type PortataMenu } from '../../dominio/menu';
import { type CalendarioRaccolta, risolviGiorno, TIPI_RACCOLTA } from '../../dominio/raccolta';
import type { Indice } from '../../dominio/ricette';
import { ICONA_ESITO } from '../Ricette';
import { IconaPasto, IconaRaccolta } from '../../ui/Icona';
import { Sigla, type SiglaPersona } from '../../ui/Sigla';
import { chiLoMangia, type DatiMenu, descrivi } from '../../dati/menu';
import { useFinoInFondo } from './gesti';
import { EtichettaOspiti } from './ChiMangia';

const nomeTipoRaccolta = (valore: string) => TIPI_RACCOLTA.find((t) => t.valore === valore)?.nome ?? valore;

/** Cosa passa in un giorno: le icone colorate dei tipi configurati (Impostazioni › Raccolta differenziata), o «–». */
export function CellaRaccolta({ giorno, calendario }: { giorno: string; calendario: CalendarioRaccolta }) {
  const tipi = risolviGiorno(calendario, giorno, calendario.zonaScelta);
  if (!tipi.length) {
    return (
      <span className="tenue" aria-hidden>
        –
      </span>
    );
  }
  return (
    <span aria-label={`Raccolta ${dataLunga(giorno)}: ${tipi.map(nomeTipoRaccolta).join(', ')}`}>
      {tipi.map((t) => (
        <span key={t} className="tipo-raccolta-cella">
          <IconaRaccolta tipo={t} grandezza={18} />
          {/* Il nome si vede solo nella griglia del tablet (CSS); sul telefono bastano le icone. */}
          <small className="nome-tipo-raccolta">{nomeTipoRaccolta(t)}</small>
        </span>
      ))}
    </span>
  );
}

/** Le icone accanto al nome di un piatto del menu: esito per le esigenze, gusti, bloccato, già confermato. */
export function SegniPiatto({ d, portata: p, confermato }: { d: ReturnType<typeof descrivi>; portata: PortataMenu; confermato: boolean }) {
  const esito = d.valutazione?.esito;
  return (
    <>
      {esito && esito !== 'adatta' && <span aria-label={NOME_ESITO[esito]}>{ICONA_ESITO[esito]} </span>}
      {d.nonPiace.length > 0 && <span title={d.nonPiace.map((g) => `a ${g.nome} non piace ${g.cosa.toLowerCase()}`).join('; ')}>🙅 </span>}
      {p.bloccata && <span aria-label="bloccato">🔒 </span>}
      {confermato && <span aria-label="pasto confermato">✔️ </span>}
    </>
  );
}

export const chiMangia = (dati: DatiMenu, eccezioni: Eccezione[]) => dati.persone.filter((x) => !eccezioni.some((e) => e.membro_id === x.id)).map((x) => x.id);

export function SigleDi({ sigle, chi }: { sigle: Map<string, SiglaPersona>; chi: string[] }) {
  return (
    <span className="sigle">
      {[...chi]
        .sort((a, b) => (sigle.get(a)?.ordine ?? 0) - (sigle.get(b)?.ordine ?? 0))
        .map((id) => (
          <Sigla key={id} s={sigle.get(id)} />
        ))}
    </span>
  );
}

/** Quanti piatti stare in una cella della settimana prima di riassumere il resto con «+N altri». */
export const PIATTI_VISIBILI_IN_CELLA = 3;

/**
 * Un pasto di un giorno come riquadro, uguale a quelli di Oggi: i piatti con le sigle di chi li mangia
 * (tocco = scheda del piatto), gli ospiti, «+» per aggiungere. `cella`: la versione compatta della settimana.
 */
export function RiquadroMenu({
  indice,
  dati,
  sigle,
  data,
  categoria: c,
  portate,
  cella,
  largo,
  apri,
  aggiungi,
  apriOspiti,
}: {
  indice: Indice;
  dati: DatiMenu;
  sigle: Map<string, SiglaPersona>;
  data: string;
  categoria: CategoriaPasto;
  portate: PortataMenu[];
  cella?: boolean;
  largo?: boolean;
  apri: (id: string) => void;
  aggiungi: () => void;
  apriOspiti: () => void;
}) {
  const conferme = useVista().righe.conferma_pasto;
  const confermato = (id: string) => !!conferme?.some((x) => x.portata_id === id && x.attiva && !x.eliminato_il);
  const etichetta = `Aggiungi a ${c.nome.toLowerCase()} di ${dataLunga(data)}`;
  const vuoto = portate.length === 0;
  // Nella settimana (cella) non più di PIATTI_VISIBILI_IN_CELLA piatti, altrimenti un giorno pieno
  // allungherebbe la riga per tutti gli altri: gli altri si vedono aprendo il giorno.
  const mostrate = cella ? portate.slice(0, PIATTI_VISIBILI_IN_CELLA) : portate;
  const altriNascosti = portate.length - mostrate.length;
  return (
    <div className={`riquadro t-${c.valore}${vuoto ? ' vuoto' : ''}${cella ? ' cella' : ''}`}>
      {!cella && (
        <div className="testa-riquadro">
          <h4>
            <IconaPasto valore={c.valore} emoji={c.emoji} className="emoji-pasto" />
            {c.nome}
          </h4>
        </div>
      )}
      {/* Telefono: «+» tondo in alto a destra; tablet: «+ Aggiungi» tratteggiato in fondo al riquadro. Nella settimana
          la cella piena ha il «+» in fondo, compatto: si aggiunge sempre, anche con piatti già messi. */}
      {!vuoto && (cella || !largo) && (
        <button className="altro-riquadro piu" aria-label={etichetta} onClick={aggiungi}>
          +
        </button>
      )}
      {vuoto ? (
        <button className="aggiungi-riquadro" aria-label={etichetta} onClick={aggiungi}>
          + Aggiungi
        </button>
      ) : (
        <ul className="piatti-riquadro">
          {mostrate.map((p) => {
            const d = descrivi(indice, dati, p);
            const nota = [p.avanzo_di && 'avanzo', d.dopo > 0 && `+${d.dopo.toLocaleString('it-IT')} per i giorni dopo`, p.in_attesa && 'in invio'].filter(Boolean).join(' · ');
            return (
              <li key={p.id}>
                <button className={`piatto-riquadro${d.valutazione ? ` ${d.valutazione.esito}` : ''}`} onClick={() => apri(p.id)} aria-label={`Apri ${d.titolo}`}>
                  <span className="nome-piatto">
                    <SegniPiatto d={d} portata={p} confermato={confermato(p.id)} />
                    {d.titolo}
                    {nota && <span className="nota-piatto"> · {nota}</span>}
                  </span>
                  {dati.persone.length > 1 && <SigleDi sigle={sigle} chi={chiMangia(dati, d.eccezioni)} />}
                  <span className="solo-lettura">
                    {' '}
                    {formattaPorzioni(d.porzioni)}
                    {d.eccezioni.length > 0 && ` · ${chiLoMangia(dati, d.eccezioni)}`}
                  </span>
                  {/* Come in Oggi: la matita dice che il piatto si apre per modificarlo (il bottone è tutto il riquadro). */}
                  {!cella && (
                    <span className="matita" aria-hidden>
                      ✎
                    </span>
                  )}
                </button>
                {/* I piatti a parte (Sara mangia altro) con la sua sigla: si aprono sulla scheda del piatto.
                    Non in cella, per restare compatti: si vedono aprendo il giorno o il piatto. */}
                {!cella &&
                  d.eccezioni
                    .filter((e) => e.tipo === 'alternativa')
                    .map((e) => {
                      const persona = dati.persone.find((x) => x.id === e.membro_id);
                      if (!persona) return null;
                      const titolo = (e.ricetta_id ? indice.perId.get(e.ricetta_id)?.titolo : null) ?? e.testo ?? 'altro';
                      return (
                        <button key={e.id} className="piatto-riquadro a-parte" onClick={() => apri(p.id)} aria-label={`Apri ${titolo} (per ${persona.nome})`}>
                          <span className="nome-piatto">{titolo}</span>
                          {dati.persone.length > 1 && <SigleDi sigle={sigle} chi={[persona.id]} />}
                        </button>
                      );
                    })}
              </li>
            );
          })}
          {altriNascosti > 0 && (
            <li>
              <p className="nota-piatto piu-piatti">+{altriNascosti} altri</p>
            </li>
          )}
        </ul>
      )}
      {!vuoto && !cella && largo && (
        <button className="aggiungi-riquadro" aria-label={etichetta} onClick={aggiungi}>
          + Aggiungi
        </button>
      )}
      <EtichettaOspiti ospiti={ospitiDel(dati.ospiti, data, c.valore)} apri={apriOspiti} />
    </div>
  );
}

/**
 * La settimana come griglia pasti × giorni, ogni casella un riquadro. Sul tablet tutta la settimana; sul
 * telefono due giorni e mezzo che scorrono di lato, con i pallini che dicono a che punto si è. La riga dei
 * giorni resta sempre in vista (anche quando, con tanti piatti, sono le celle sotto a scorrere); toccando un
 * giorno si apre la sua finestra (`apriGiorno`).
 */
export function SettimanaGriglia({
  riserva,
  largo,
  giorni,
  categorie,
  oggiData,
  scelto,
  cella,
  apriGiorno,
  raccolta,
}: {
  riserva: number;
  largo: boolean;
  giorni: string[];
  categorie: CategoriaPasto[];
  oggiData: string;
  scelto: string;
  cella: (data: string, c: CategoriaPasto) => React.ReactNode;
  apriGiorno: (data: string) => void;
  /** Un'altra riga in fondo, con cosa portare fuori: solo se la famiglia ha impostato la raccolta differenziata. */
  raccolta?: (data: string) => React.ReactNode;
}) {
  const scorre = useRef<HTMLDivElement>(null);
  const [pagina, setPagina] = useState(0);
  const pagine = 3;
  const righe = categorie.length + (raccolta ? 1 : 0);
  useFinoInFondo(scorre, riserva, true, `${largo}|${righe}`);
  // Sul telefono si parte dal giorno scelto (di solito oggi). Solo quando cambiano settimana o giorno scelto:
  // `giorni` è un elenco nuovo a ogni disegno, e riportare la griglia a oggi a ogni disegno impediva di scorrerla.
  const elencoGiorni = giorni.join(',');
  useEffect(() => {
    const el = scorre.current;
    if (largo || !el) return;
    const tutti = elencoGiorni.split(',');
    const i = tutti.indexOf(scelto);
    if (i <= 0) return;
    const colonne = tutti.map((g) => el.querySelector<HTMLElement>(`[data-giorno="${g}"]`));
    const massimo = el.scrollWidth - el.clientWidth;
    // Vicino alla fine della settimana non c'è abbastanza settimana dopo per mettere il giorno scelto tutto a
    // sinistra (sotto l'angolo agganciato): si usa il giorno più recente che ci sta, così non resta mezzo
    // nascosto sotto l'angolo.
    let colonna: HTMLElement | null = null;
    for (let k = 0; k <= i; k++) {
      const c = colonne[k];
      if (!c || c.offsetLeft - 52 > massimo) break;
      colonna = c;
    }
    if (colonna) el.scrollLeft = Math.max(0, colonna.offsetLeft - 52);
  }, [largo, elencoGiorni, scelto]);
  return (
    <>
      {/* Lo scorrimento (e l'altezza di useFinoInFondo) stanno su questo involucro, non sulla griglia stessa:
          se la griglia fosse lei lo scorrevole, perderebbe la crescita automatica delle righe coi piatti (le
          celle piene sconfinerebbero in quelle sotto invece di allungare la riga). */}
      <div
        ref={scorre}
        className={`settimana-scroll${largo ? '' : ' scorre'}`}
        role="region"
        aria-label="Settimana"
        tabIndex={largo ? undefined : 0}
        onScroll={(e) => {
          const el = e.currentTarget;
          const max = el.scrollWidth - el.clientWidth;
          setPagina(max > 0 ? Math.round((el.scrollLeft / max) * (pagine - 1)) : 0);
        }}
      >
        <div
          className="settimana-griglia"
          style={{
            ['--giorni' as string]: giorni.length,
            ['--pasti' as string]: righe,
          }}
        >
          <span className="angolo" />
          {giorni.map((g) => (
            <button
              key={g}
              data-giorno={g}
              className={`testa-giorno${g === (largo ? oggiData : scelto) ? ' scelto' : ''}${g === oggiData ? ' oggi' : ''}`}
              aria-label={`Apri ${dataLunga(g)}`}
              onClick={() => apriGiorno(g)}
            >
              {nomeGiorno(g, true)} <strong>{Number(g.slice(8))}</strong>
            </button>
          ))}
          {categorie.map((c) => (
            <div key={c.valore} style={{ display: 'contents' }}>
              <span className="testa-pasto-settimana">
                <IconaPasto valore={c.valore} emoji={c.emoji} />
                <small>{largo ? c.nome.toLowerCase() : c.nome.slice(0, 3).toLowerCase()}</small>
              </span>
              {giorni.map((g) => cella(g, c))}
            </div>
          ))}
          {raccolta && (
            <div style={{ display: 'contents' }}>
              <span className="testa-pasto-settimana" aria-hidden>
                <span>♻️</span>
                <small>{largo ? 'raccolta' : 'racc'}</small>
              </span>
              {giorni.map((g) => (
                <span key={g} className="cella-raccolta-settimana">
                  {raccolta(g)}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      {!largo && (
        <div className="pallini-pagina" aria-hidden>
          {Array.from({ length: pagine }, (_, i) => (
            <i key={i} className={i === pagina ? 'attivo' : undefined} />
          ))}
        </div>
      )}
    </>
  );
}

export function formattaPorzioni(n: number) {
  return n === 1 ? '1 porzione' : `${n.toLocaleString('it-IT')} porzioni`;
}
