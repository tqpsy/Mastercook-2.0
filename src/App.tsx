import type { Session } from '@supabase/supabase-js';
import Dexie from 'dexie';
import { Activity, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { configurato } from './config';
import { Archivio } from './dati/archivio';
import { FamigliaAperta, nomeArchivio, righeAttive, type Sessione, useFamiglia, useVista } from './dati/contesto';
import { ErroreRete } from './dati/tipi';
import { Accesso } from './pagine/Accesso';
import { Casa } from './pagine/Casa';
import { useLotti } from './dati/lotti';
import { Famiglia } from './pagine/Famiglia';
import { Impostazioni } from './pagine/Impostazioni';
import { Invito } from './pagine/Invito';
import { Menu } from './pagine/Menu';
import { NuovaFamiglia } from './pagine/NuovaFamiglia';
import { Consenso, VERSIONE_PRIVACY } from './pagine/Privacy';
import { Ricette } from './pagine/Ricette';
import { Scadenze } from './pagine/Scadenze';
import { Spesa } from './pagine/Spesa';
import { Statistiche } from './pagine/Statistiche';
import { famiglieLocali } from './piattaforma/locale/motore';
import { esci, type FamigliaMia, mieFamiglie, mioConsenso, sessioneSulDispositivo, supabase } from './piattaforma/supabase';
import { oggi, piuGiorni, statoData } from './dominio/scadenze';
import { CopiaAutomatica } from './ui/CopiaAutomatica';
import { Icona } from './ui/Icona';
import { aggiungiPasso, togliPasso } from './ui/indietro';
import { AvvisoMancanti } from './ui/AvvisoMancanti';
import { AvvisoSync, useStatoBreve } from './ui/StatoSync';
import { AvvisoLetturaFoto } from './ui/AvvisoLetturaFoto';
import { riprendiLettura } from './piattaforma/letturaFoto';
import { useLargo } from './pagine/menu/gesti';

const CHIAVE_INVITO = 'mc-invito';
const CHIAVE_FAMIGLIA = 'mc-famiglia';
const CHIAVE_BARRA_CHIUSA = 'mc-barra-chiusa';
// Stessa condizione del CSS che trasforma la barra delle schede in barra laterale.
const SCHERMO_LARGO = '(min-width: 900px), (orientation: landscape) and (min-width: 560px) and (max-height: 600px)';

function leggi<T>(chiave: string): T | null {
  try {
    const v = localStorage.getItem(chiave);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function scrivi(chiave: string, valore: unknown) {
  try {
    if (valore === null) localStorage.removeItem(chiave);
    else localStorage.setItem(chiave, JSON.stringify(valore));
  } catch {
    // Archivio del browser non disponibile: si continua senza ricordare la scelta.
  }
}

/** Il codice d'invito arriva nel link (#invito=…) e va ricordato durante il giro dall'accesso Google. */
function codiceInvitoDalLink(): string | null {
  const m = window.location.hash.match(/invito=([a-f0-9]{32,80})/);
  if (m) {
    scrivi(CHIAVE_INVITO, m[1]);
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return leggi<string>(CHIAVE_INVITO);
}

/**
 * Schermo di avvio (fase «carico»): il contorno si disegna una volta, poi il logo si riempie dal basso.
 * Se l'attesa si allunga resta un respiro leggero di sola opacità: niente da ridisegnare, niente tremolii.
 */
function SchermoAvvio() {
  const [contornoFatto, setContornoFatto] = useState(false);
  const [livelloFatto, setLivelloFatto] = useState(false);
  const classi = `avvio-logo${contornoFatto ? ' livello-su' : ''}${livelloFatto ? ' attesa' : ''}`;
  return (
    <main className="avvio-schermo">
      <div className={classi}>
        <img className="avvio-spento" src={`${import.meta.env.BASE_URL}icona.svg`} alt="" />
        <img className="avvio-pieno" src={`${import.meta.env.BASE_URL}icona.svg`} alt="" onAnimationEnd={() => setLivelloFatto(true)} />
        <svg className="avvio-contorno" viewBox="0 0 100 100" aria-hidden="true">
          <rect x="2" y="2" width="96" height="96" rx="20" pathLength={100} onAnimationEnd={() => setContornoFatto(true)} />
        </svg>
      </div>
    </main>
  );
}

export function App() {
  if (!configurato) {
    return (
      <main className="centrata">
        <h1>Mastercook</h1>
        <div className="avviso">L’app non è ancora collegata al suo database. Manca la configurazione del progetto Supabase.</div>
      </main>
    );
  }
  return <ConAccesso />;
}

type Fase =
  | { tipo: 'carico' }
  | { tipo: 'accesso' }
  | { tipo: 'consenso' }
  | { tipo: 'invito'; codice: string }
  | { tipo: 'nuova' }
  | { tipo: 'errore'; testo: string }
  | { tipo: 'pronta'; sessione: Sessione };

function ConAccesso() {
  // Se il dispositivo ricorda la sessione si parte da quella, senza aspettare il server (vedi sessioneSulDispositivo).
  const [auth, setAuth] = useState<Session | null | undefined>(() => sessioneSulDispositivo() ?? undefined);
  const [invito, setInvito] = useState<string | null>(() => codiceInvitoDalLink());
  const [famiglie, setFamiglie] = useState<{ utente: string; elenco: FamigliaMia[]; consenso: number | null } | { utente: string; errore: string } | null>(null);
  const [riprova, setRiprova] = useState(0);
  const [aperta, setAperta] = useState(() => leggi<FamigliaMia & { utente: string }>(CHIAVE_FAMIGLIA));

  useEffect(() => {
    void supabase()
      .auth.getSession()
      .then(({ data }) => setAuth(data.session));
    const { data } = supabase().auth.onAuthStateChange((_e, s) => setAuth(s));
    const hash = () => setInvito(codiceInvitoDalLink());
    window.addEventListener('hashchange', hash);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener('hashchange', hash);
    };
  }, []);

  const utenteId = auth?.user.id;

  // Le famiglie dell'utente: quelle sul server più quelle tenute solo su questo dispositivo.
  // Offline si riapre l'ultima usata; le famiglie locali si aprono comunque.
  useEffect(() => {
    if (!utenteId) return;
    let valido = true;
    void Promise.allSettled([Promise.all([mieFamiglie(), mioConsenso()]), famiglieLocali(utenteId)]).then(([server, locali]) => {
      if (!valido) return;
      const qui = locali.status === 'fulfilled' ? locali.value.map((f) => ({ ...f, dove: 'locale' as const })) : [];
      if (server.status === 'fulfilled') return setFamiglie({ utente: utenteId, elenco: [...server.value[0], ...qui], consenso: server.value[1] });
      // Senza server il consenso non si può rileggere: è stato dato al primo accesso, che richiede la rete.
      if (qui.length) return setFamiglie({ utente: utenteId, elenco: qui, consenso: VERSIONE_PRIVACY });
      setFamiglie({
        utente: utenteId,
        errore: server.reason instanceof ErroreRete ? 'Serve la connessione per il primo accesso su questo dispositivo.' : 'Qualcosa non ha funzionato.',
      });
    });
    return () => {
      valido = false;
    };
  }, [utenteId, riprova]);

  const fase = useMemo((): Fase => {
    if (auth === undefined) return { tipo: 'carico' };
    if (!utenteId) return { tipo: 'accesso' };
    const note = famiglie?.utente === utenteId ? famiglie : null;
    // Il consenso si chiede appena il server risponde; senza rete si entra se il dispositivo conosce già la famiglia.
    if (note && 'elenco' in note && (note.consenso ?? 0) < VERSIONE_PRIVACY) return { tipo: 'consenso' };
    if (invito) {
      if (!note) return { tipo: 'carico' };
      return { tipo: 'invito', codice: invito };
    }
    const ricordata = aperta?.utente === utenteId ? aperta : null;
    if (note && 'elenco' in note) {
      const scelta = note.elenco.find((f) => f.famiglia_id === ricordata?.famiglia_id) ?? note.elenco[0];
      if (!scelta) return { tipo: 'nuova' };
      return { tipo: 'pronta', sessione: { utenteId, famiglia: scelta.famiglia_id, ruolo: scelta.ruolo, dove: scelta.dove ?? 'server' } };
    }
    if (ricordata) return { tipo: 'pronta', sessione: { utenteId, famiglia: ricordata.famiglia_id, ruolo: ricordata.ruolo, dove: ricordata.dove ?? 'server' } };
    if (note && 'errore' in note) return { tipo: 'errore', testo: note.errore };
    return { tipo: 'carico' };
  }, [auth, utenteId, invito, famiglie, aperta]);

  // Si ricorda la famiglia aperta per poterla riaprire senza rete.
  const sessioneAperta = fase.tipo === 'pronta' ? fase.sessione : null;
  useEffect(() => {
    if (!sessioneAperta) return;
    const nome = famiglie && 'elenco' in famiglie ? (famiglie.elenco.find((f) => f.famiglia_id === sessioneAperta.famiglia)?.nome ?? '') : '';
    scrivi(CHIAVE_FAMIGLIA, { famiglia_id: sessioneAperta.famiglia, nome, ruolo: sessioneAperta.ruolo, dove: sessioneAperta.dove, utente: sessioneAperta.utenteId });
  }, [sessioneAperta, famiglie]);

  const apri = useCallback(
    (famiglia: string) => {
      scrivi(CHIAVE_INVITO, null);
      setInvito(null);
      if (utenteId) setAperta({ famiglia_id: famiglia, nome: '', ruolo: 'membro', utente: utenteId });
      setRiprova((n) => n + 1);
    },
    [utenteId],
  );

  const nomeGoogle = String(auth?.user.user_metadata?.given_name ?? auth?.user.user_metadata?.name ?? '').split(' ')[0];

  switch (fase.tipo) {
    case 'carico':
      return <SchermoAvvio />;
    case 'accesso':
      return <Accesso invito={!!invito} />;
    case 'consenso':
      return <Consenso fatto={() => setRiprova((n) => n + 1)} esci={() => void esci()} />;
    case 'invito':
      return (
        <Invito
          codice={fase.codice}
          nomeSuggerito={nomeGoogle}
          entrato={apri}
          annulla={() => {
            scrivi(CHIAVE_INVITO, null);
            setInvito(null);
          }}
        />
      );
    case 'nuova':
      return <NuovaFamiglia nomeSuggerito={nomeGoogle} creata={apri} utenteId={utenteId!} />;
    case 'errore':
      return (
        <main className="centrata">
          <div className="avviso errore">{fase.testo}</div>
          <button className="bottone primario" onClick={() => setRiprova((n) => n + 1)}>
            Riprova
          </button>
        </main>
      );
    case 'pronta':
      return (
        <FamigliaAperta key={`${fase.sessione.utenteId}:${fase.sessione.famiglia}:${fase.sessione.ruolo}:${fase.sessione.dove}`} sessione={fase.sessione}>
          <Guscio email={auth?.user.email ?? ''} apriFamiglia={apri} />
        </FamigliaAperta>
      );
  }
}

type Scheda = 'menu' | 'spesa' | 'ricette' | 'casa' | 'scadenze' | 'famiglia' | 'statistiche' | 'impostazioni';
type SchedaPrincipale = 'menu' | 'spesa' | 'ricette' | 'casa' | 'scadenze';

/**
 * Le cinque schede della barra restano montate (React `Activity`): quella nascosta non si vede, non ha effetti attivi
 * e si aggiorna solo quando il telefono è libero. Tornarci costa solo mostrarla, invece di ridisegnarla da zero (prima
 * 150–300 ms a ogni tocco sulla barra di un telefono lento). Dopo l'apertura, quando il telefono è libero, si
 * preparano anche quelle non ancora aperte, così anche il primo passaggio è immediato.
 */
function useSchedePreparate(attuale: Scheda): Set<SchedaPrincipale> {
  const vista = useVista();
  const [preparate, setPreparate] = useState<Set<SchedaPrincipale>>(() => new Set(['menu']));
  if (attuale !== 'famiglia' && attuale !== 'impostazioni' && attuale !== 'statistiche' && !preparate.has(attuale)) setPreparate(new Set([...preparate, attuale]));
  const pronta = vista.pronta;
  useEffect(() => {
    if (!pronta) return;
    const tutte = () => setPreparate(new Set(['menu', 'spesa', 'casa', 'ricette', 'scadenze']));
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(tutte, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(tutte, 1500);
    return () => clearTimeout(id);
  }, [pronta]);
  return preparate;
}

/**
 * Gli avvisi dentro l'app (non notifiche): in Casa i prodotti scaduti o da usare oggi secondo la data
 * registrata; nel Calendario i pasti dei giorni prima ancora da confermare.
 */
function useAvvisi(): Partial<Record<Scheda, { n: number; testo: string }>> {
  const { conferma_pasto, portata } = useVista().righe;
  const lotti = useLotti();
  const giorno = oggi();
  // La barra si ridisegna a ogni cambiamento: i conti si rifanno solo quando cambiano lotti, conferme o piatti.
  return useMemo(() => {
    const casa = lotti.filter((l) => ['scaduto', 'oggi'].includes(statoData(l, giorno))).length;
    const attive = new Set((conferma_pasto ?? []).filter((c) => c.attiva && !c.eliminato_il).map((c) => c.portata_id));
    const dal = piuGiorni(giorno, -3);
    const pasti = (portata ?? []).filter((p) => !p.eliminato_il && String(p.data) >= dal && String(p.data) < giorno && !attive.has(p.id)).length;
    return {
      ...(casa ? { casa: { n: casa, testo: casa === 1 ? '1 prodotto scaduto o da usare oggi' : `${casa} prodotti scaduti o da usare oggi` } } : {}),
      ...(pasti ? { menu: { n: pasti, testo: pasti === 1 ? '1 pasto da confermare' : `${pasti} pasti da confermare` } } : {}),
    };
  }, [lotti, conferma_pasto, portata, giorno]);
}

function Guscio({ email, apriFamiglia }: { email: string; apriFamiglia: (famiglia: string) => void }) {
  const [scheda, setScheda] = useState<Scheda>('menu');
  // Ogni cambio di scheda è un passo: il tasto Indietro torna alla scheda di prima, nell'ordine visitato.
  const passiSchede = useRef<number[]>([]);
  // `vai` resta la stessa funzione: le schede montate non si ridisegnano solo perché è cambiata la scheda attiva.
  const attuale = useRef<Scheda>('menu');
  const vai = useCallback((nuova: Scheda) => {
    const prima = attuale.current;
    if (nuova === prima) return;
    const id = aggiungiPasso(() => {
      passiSchede.current = passiSchede.current.filter((p) => p !== id);
      attuale.current = prima;
      setScheda(prima);
    });
    passiSchede.current.push(id);
    attuale.current = nuova;
    setScheda(nuova);
  }, []);
  useEffect(
    () => () => {
      for (const p of passiSchede.current) togliPasso(p);
      passiSchede.current = [];
    },
    [],
  );
  const { sync, utenteId, archivio, dove, famiglia } = useFamiglia();
  // Barra delle schede a scomparsa. Tablet: si chiude con un tasto e si riapre dal bordo (scelta ricordata).
  // Telefono: scende fuori schermo scorrendo verso il basso e ricompare scorrendo verso l'alto.
  const [barraChiusaScelta, setBarraChiusa] = useState(() => leggi<boolean>(CHIAVE_BARRA_CHIUSA) === true);
  // La barra si chiude solo a schermo largo: in verticale (o a schermo diviso) la barra in basso resta sempre.
  const largo = useLargo();
  const barraChiusa = barraChiusaScelta && largo;
  const [giuPer, setGiuPer] = useState<string | null>(null);
  const schedaCorrente = useRef(scheda);
  useEffect(() => {
    schedaCorrente.current = scheda;
  }, [scheda]);
  // Cambiando scheda la barra torna sempre visibile (aggiustamento dello stato durante il disegno, come da documentazione React).
  const [schedaVista, setSchedaVista] = useState(scheda);
  if (schedaVista !== scheda) {
    setSchedaVista(scheda);
    setGiuPer(null);
  }
  const barraGiu = giuPer === scheda;
  // Il focus segue la barra che si riapre: va sulla scheda in cui si è, perché il tasto › sparisce.
  const barraRef = useRef<HTMLElement>(null);
  const cambioBarra = useRef(false);
  useEffect(() => {
    if (!cambioBarra.current) return;
    cambioBarra.current = false;
    barraRef.current?.querySelector<HTMLElement>('button[aria-current="page"]')?.focus();
  }, [barraChiusa]);
  // Barra aperta (tablet): un tocco sulla schermata, fuori dalla barra, la chiude lasciando solo le icone.
  useEffect(() => {
    if (!largo || barraChiusaScelta) return;
    const alTocco = (e: MouseEvent) => {
      // Il percorso dell'evento, non `contains`: il tasto toccato può essere già sparito dalla pagina (il › che riapre).
      if (barraRef.current && e.composedPath().includes(barraRef.current)) return;
      setBarraChiusa(true);
    };
    document.addEventListener('click', alTocco);
    return () => document.removeEventListener('click', alTocco);
  }, [largo, barraChiusaScelta]);
  useEffect(() => {
    scrivi(CHIAVE_BARRA_CHIUSA, barraChiusaScelta ? true : null);
  }, [barraChiusaScelta]);
  // Prima del primo disegno: all'avvio il contenuto non deve «scorrere» verso la barra già chiusa.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-barra-chiusa', barraChiusa);
  }, [barraChiusa]);
  useEffect(() => {
    let ultimo = window.scrollY;
    const alScorrimento = () => {
      const y = window.scrollY;
      if (window.matchMedia(SCHERMO_LARGO).matches) setGiuPer(null);
      else if (y < 60 || y < ultimo - 6) setGiuPer(null);
      else if (y > ultimo + 10) setGiuPer(schedaCorrente.current);
      ultimo = y;
    };
    window.addEventListener('scroll', alScorrimento, { passive: true });
    return () => window.removeEventListener('scroll', alScorrimento);
  }, []);
  // Se la lettura di una foto era in corso quando l'app si è chiusa, il risultato si ritrova dal server.
  useEffect(() => {
    riprendiLettura(famiglia);
  }, [famiglia]);
  // Il nome della famiglia aperta: si vede sotto il logo, solo nella barra laterale (tablet, telefono girato).
  const vista = useVista();
  const famigliaRiga = righeAttive(vista, 'famiglia')[0];
  const avvisi = useAvvisi();
  const schede = useMemo(
    () =>
      [
        { id: 'menu', nome: 'Calendario' },
        { id: 'casa', nome: 'Casa' },
        { id: 'ricette', nome: 'Ricette' },
        { id: 'scadenze', nome: 'Scadenze' },
        { id: 'spesa', nome: 'Spesa' },
      ] as const,
    [],
  );

  const statoBreve = useStatoBreve();
  const preparate = useSchedePreparate(scheda);
  // Sempre gli stessi elementi: React ridisegna una scheda solo quando cambiano i dati che legge.
  const pagine = useMemo(() => ({ menu: <Menu vai={vai} />, spesa: <Spesa />, ricette: <Ricette />, casa: <Casa />, scadenze: <Scadenze vai={vai} /> }), [vai]);
  const pagina = (id: SchedaPrincipale, contenuto: ReactNode) =>
    preparate.has(id) && (
      <Activity key={id} mode={scheda === id ? 'visible' : 'hidden'}>
        {contenuto}
      </Activity>
    );
  const titoloScheda = scheda === 'impostazioni' ? 'Impostazioni' : scheda === 'famiglia' ? 'Famiglia' : scheda === 'statistiche' ? 'Statistiche' : schede.find((x) => x.id === scheda)?.nome;

  /** Dopo l'eliminazione dell'account: via la copia locale e la famiglia ricordata. */
  async function dimenticaDispositivo() {
    archivio.close();
    await Dexie.delete(nomeArchivio(utenteId));
    scrivi(CHIAVE_FAMIGLIA, null);
    window.location.reload();
  }

  async function esciDaQui() {
    const s = sync.leggiStato();
    const nonSalvate = s.in_attesa + s.da_sistemare;
    const domanda = nonSalvate
      ? `Ci sono ${nonSalvate} modifiche non ancora salvate sul server: uscendo andranno perse. Uscire lo stesso?`
      : dove === 'locale'
        ? 'Uscire? I dati della famiglia restano su questo telefono: li ritrovi rientrando con lo stesso account Google.'
        : 'Uscire? I dati della famiglia verranno tolti da questo dispositivo e riscaricati al prossimo accesso.';
    if (!window.confirm(domanda)) return;
    archivio.close();
    await Dexie.delete(nomeArchivio(utenteId));
    scrivi(CHIAVE_FAMIGLIA, null);
    await esci();
  }

  return (
    <>
      <main className={`pagina${scheda === 'menu' ? ' pagina-fissa' : ''}`}>
        {/* Il nome della scheda si vede già evidenziato nella barra: qui resta solo per il lettore dello schermo. */}
        <h1 className="solo-lettore">{titoloScheda}</h1>
        <AvvisoSync />
        <AvvisoLetturaFoto vai={vai} />
        <AvvisoMancanti />
        <CopiaAutomatica apriFamiglia={apriFamiglia} />
        {pagina('menu', pagine.menu)}
        {pagina('spesa', pagine.spesa)}
        {pagina('ricette', pagine.ricette)}
        {pagina('casa', pagine.casa)}
        {pagina('scadenze', pagine.scadenze)}
        {scheda === 'famiglia' && (
          <>
            {/* Famiglia sta dentro Impostazioni: anche senza tasto Indietro (iPhone) si torna su. */}
            <button className="link torna" onClick={() => vai('impostazioni')}>
              <Icona nome="indietro" grandezza={20} />
              Indietro
            </button>
            <Famiglia />
          </>
        )}
        {scheda === 'statistiche' && (
          <>
            {/* Statistiche sta dentro Impostazioni: anche senza tasto Indietro (iPhone) si torna su. */}
            <button className="link torna" onClick={() => vai('impostazioni')}>
              <Icona nome="indietro" grandezza={20} />
              Indietro
            </button>
            <Statistiche />
          </>
        )}
        {scheda === 'impostazioni' && (
          <Impostazioni
            email={email}
            esci={esciDaQui}
            apriFamiglia={apriFamiglia}
            dimentica={dimenticaDispositivo}
            vaiFamiglia={() => vai('famiglia')}
            vaiStatistiche={() => vai('statistiche')}
          />
        )}
      </main>
      <nav
        className={`schede${barraGiu ? ' giu' : ''}${barraChiusa ? ' chiusa' : ''}`}
        id="barra-schede"
        aria-label="Schede"
        ref={barraRef}
        inert={barraGiu || undefined}
      >
        <div className="logo-barra">
          <img src={`${import.meta.env.BASE_URL}icona.svg`} alt="" />
        </div>
        {/* Il nome della famiglia: solo spazio per vederlo nella barra laterale (tablet, telefono girato). */}
        {famigliaRiga && <p className="tenue nome-famiglia-attiva">{String(famigliaRiga.nome)}</p>}
        {schede.map((s) => (
          <button
            key={s.id}
            aria-current={scheda === s.id ? 'page' : undefined}
            aria-describedby={avvisi[s.id] ? `avviso-${s.id}` : undefined}
            onClick={() => vai(s.id)}
          >
            <span className="icona" aria-hidden>
              <Icona nome={s.id} />
              {avvisi[s.id] && <span className="contatore">{avvisi[s.id]!.n}</span>}
            </span>
            <span className="nome-scheda">{s.nome}</span>
            {avvisi[s.id] && (
              <span id={`avviso-${s.id}`} hidden>
                {avvisi[s.id]!.testo}
              </span>
            )}
          </button>
        ))}
        {/* Barra chiusa: restano le sole icone, e questo tasto (a metà dello spazio libero) la riapre. */}
        {barraChiusa && (
          <button
            className="apri-barra"
            aria-label="Mostra la barra delle schede"
            aria-expanded="false"
            aria-controls="barra-schede"
            onClick={() => {
              cambioBarra.current = true;
              setBarraChiusa(false);
            }}
          >
            <span className="freccia-barra" aria-hidden>
              <Icona nome="avanti" grandezza={22} />
            </span>
          </button>
        )}
        <button
          className="scheda-impostazioni"
          aria-label="Impostazioni"
          aria-describedby="stato-salvataggio"
          aria-current={scheda === 'impostazioni' || scheda === 'famiglia' || scheda === 'statistiche' ? 'page' : undefined}
          onClick={() => vai('impostazioni')}
        >
          <span className="icona" aria-hidden>
            <Icona nome="impostazioni" />
            {statoBreve.classe !== 'ok' && <span className={`pallino ${statoBreve.classe}`} />}
          </span>
          <span className="nome-scheda" aria-hidden>
            Impostazioni
          </span>
          <span id="stato-salvataggio" hidden>
            Stato del salvataggio: {statoBreve.testo}
          </span>
        </button>
      </nav>
    </>
  );
}

// Esportato per i test: l'archivio di un utente.
export { Archivio };
