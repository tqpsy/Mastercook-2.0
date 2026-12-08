import { type ChangeEvent, useEffect, useState } from 'react';
import { AntoninoImpostazioni } from './Antonino';
import { VoceMioFrigo } from './MioFrigo';
import { idDispositivo, righeAttive, useFamiglia, useVista } from '../dati/contesto';
import { esporta, nomeFileEsportazione } from '../dati/esportazione';
import {
  type AzioneEccezione,
  type CalendarioRaccolta,
  type Eccezione,
  type Frequenza,
  raccoltaDa,
  raccoltaDaLettura,
  type Regola,
  risolviGiorno,
  TIPI_RACCOLTA,
  type TipoRaccolta,
  type Zona,
} from '../dominio/raccolta';
import { settimaneDelMese } from '../dominio/menu';
import { MAX_ORARI_NOTIFICA_RACCOLTA, notificheRaccoltaDa } from '../dominio/notificheRaccolta';
import { oggi } from '../dominio/scadenze';
import { formattaGiorno } from '../dominio/unita';
import { spiegaMotivo } from '../dati/messaggi';
import { useInizioStatistiche } from './statistiche/comuni';
import { VERSIONE_APP } from '../dati/tipi';
import { type ErroreRaccolta, impostaChiave, leggiRaccoltaConGemini, type StatoChiave, statoChiave } from '../piattaforma/fotoFrigo';
import { leggiRaccoltaDaPdfLocale } from '../ui/raccoltaPdf';
import { cancellaLocale, famiglieLocali } from '../piattaforma/locale/motore';
import { type AnteprimaEliminazione, anteprimaEliminazione, eliminaFamiglia, eliminaMioAccount, type FamigliaMia, mieFamiglie } from '../piattaforma/supabase';
import { Foglio } from '../ui/Foglio';
import { riduciFoto } from '../ui/Foto';
import { VoceSalvataggio } from '../ui/StatoSync';
import { Icona, IconaRaccolta } from '../ui/Icona';
import { leggiCollegamento, salvaSulDrive, scriviCollegamento } from '../dati/copiaDrive';
import { collegaDrive, scollegaDrive, tokenValido } from '../piattaforma/drive';
import { abilitaNotifichePush, disabilitaNotifichePush, provaNotificaPush, statoNotifichePush } from '../piattaforma/notifichePush';
import { useStatoCopia } from '../ui/CopiaAutomatica';
import { SpiegazioneDrive, spiegaErroreDrive } from '../ui/Drive';
import { Ripristino } from '../ui/Ripristino';
import { TestoPrivacy } from './Privacy';
import { leggiTema, scegliTema, type Tema } from '../ui/tema';
import { apriSempreInModalitaSchermo, impostaApriSempreInModalitaSchermo } from '../ui/schermoAvvio';
import { COSTRUITA_IL, VERSIONE_PACCHETTO, cercaAggiornamento, type EsitoAggiornamento } from '../ui/aggiornamento';

export function Impostazioni({
  email,
  esci,
  apriFamiglia,
  dimentica,
  vaiFamiglia,
  vaiStatistiche,
}: {
  email: string;
  esci: () => void;
  apriFamiglia: (famiglia: string) => void;
  dimentica: () => Promise<void>;
  vaiFamiglia: () => void;
  vaiStatistiche: () => void;
}) {
  const { ruolo, utenteId, dove } = useFamiglia();
  const vista = useVista();
  const famiglia = righeAttive(vista, 'famiglia')[0];
  const amministratore = ruolo === 'amministratore';

  return (
    <>
      <details className="sezione">
        <summary>
          <h2>Account</h2>
        </summary>
        <div className="scheda">
          <p>
            Accesso come <strong>{email}</strong>
          </p>
          <button className="bottone pieno" onClick={esci}>
            Esci
          </button>
        </div>
      </details>

      <details className="sezione">
        <summary>
          <h2>Questo dispositivo</h2>
        </summary>
        <div className="scheda">
          <SceltaTema />
          <SchermoAllAvvio />
          <Aggiornamento />
        </div>
      </details>

      <details className="sezione">
        <summary>
          <h2>Famiglia</h2>
        </summary>
        <div className="scheda">
          <button className="voce" onClick={vaiFamiglia}>
            <span className="emoji" aria-hidden>
              <Icona nome="famiglia" />
            </span>
            <span className="cresce">
              <strong>Famiglia</strong>
              <span className="tenue" style={{ display: 'block' }}>
                Persone, allergie, gusti e pasti fuori casa
              </span>
            </span>
            <Icona nome="avanti" />
          </button>
          <VoceSalvataggio />
        </div>
        <div className="scheda">
          {famiglia && amministratore ? <NomeFamiglia nome={String(famiglia.nome)} versione={famiglia.versione ?? 1} /> : <p>{String(famiglia?.nome ?? '')}</p>}
          <p className="tenue" style={{ marginBottom: 0 }}>
            {dove === 'locale'
              ? '📱 I dati di questa famiglia stanno solo su questo telefono: non escono da qui. Per non perderli, collega il tuo Google Drive o salva ogni tanto una copia.'
              : '☁️ I dati di questa famiglia stanno sul server di Mastercook, in Europa, e si vedono da tutti i telefoni della famiglia.'}
          </p>
        </div>
        {amministratore && famiglia && <EliminaFamiglia nome={String(famiglia.nome)} apriFamiglia={apriFamiglia} />}
      </details>

      <details className="sezione">
        <summary>
          <h2>Statistiche</h2>
        </summary>
        <div className="scheda">
          <button className="voce" onClick={vaiStatistiche}>
            <span className="emoji" aria-hidden>
              <Icona nome="statistiche" />
            </span>
            <span className="cresce">
              <strong>Statistiche</strong>
              <span className="tenue" style={{ display: 'block' }}>
                Qualità in dispensa, spreco, spesa, fedeltà al menu
              </span>
            </span>
            <Icona nome="avanti" />
          </button>
        </div>
        <InizioStatistiche />
      </details>

      <VoceMioFrigo />
      <RaccoltaDifferenziata />
      <Accessi amministratore={amministratore} io={utenteId} />
      <AntoninoImpostazioni />
      <ChiaveGemini amministratore={amministratore} />
      {dove === 'locale' && <CopiaSulDrive nome={String(famiglia?.nome ?? 'Famiglia')} />}
      <IMieiDati nomeFamiglia={String(famiglia?.nome ?? 'famiglia')} apriFamiglia={apriFamiglia} />
      <PrivacyEAccount dimentica={dimentica} />
    </>
  );
}

const GIORNI_RACCOLTA: { n: number; lettera: string; nome: string }[] = [
  { n: 1, lettera: 'L', nome: 'lunedì' },
  { n: 2, lettera: 'M', nome: 'martedì' },
  { n: 3, lettera: 'M', nome: 'mercoledì' },
  { n: 4, lettera: 'G', nome: 'giovedì' },
  { n: 5, lettera: 'V', nome: 'venerdì' },
  { n: 6, lettera: 'S', nome: 'sabato' },
  { n: 0, lettera: 'D', nome: 'domenica' },
];

const SPIEGA_ERRORE_RACCOLTA: Record<ErroreRaccolta, string> = {
  quota: 'Per oggi le letture gratuite di Gemini sono finite. Riprova domani.',
  chiave: 'La chiave Gemini della famiglia non è valida: chi amministra la controlla in Impostazioni › Foto del frigo.',
  non_configurata: 'Per leggere un PDF o una foto serve la chiave Gemini della famiglia: chi amministra la inserisce in Impostazioni › Foto del frigo.',
  rete: 'Serve la connessione a internet per leggere il calendario. Riprova quando c’è rete.',
  gemini: 'Gemini non è riuscito a leggere il calendario. Riprova, oppure con una foto più nitida.',
  non_autorizzato: 'Non risulti in questa famiglia: esci e rientra, poi riprova.',
  illeggibile: 'Non ho trovato un calendario della raccolta in questo file.',
  formato: 'Questo file non lo so leggere: usa un PDF o una foto (JPEG o PNG).',
};

type FaseLetturaRaccolta = 'preparo' | 'invio';

const NOME_FASE_RACCOLTA: Record<FaseLetturaRaccolta, string> = {
  preparo: 'Preparo il file',
  invio: 'Google legge il calendario, mese per mese…',
};

/** Non sappiamo davvero a che punto è Gemini: la barra sale in fretta all'inizio e poi sempre più piano, senza mai arrivare in fondo prima che sia finito davvero. */
function quotaLetturaRaccolta(fase: FaseLetturaRaccolta, secondi: number): number {
  return fase === 'preparo' ? 0.08 : 0.2 + 0.68 * (1 - Math.exp(-secondi / 25));
}

const ORDINALI_MESE = ['il primo', 'il secondo', 'il terzo', 'il quarto', 'il quinto'];
const nomeGiornoN = (n: number) => GIORNI_RACCOLTA.find((g) => g.n === n)!.nome;
const formattaData = (d: string) => d.split('-').reverse().join('/');
const nomeTipoDi = (t: TipoRaccolta) => TIPI_RACCOLTA.find((x) => x.valore === t)!.nome;

/** «Ogni lunedì», «Ogni 2 settimane, il mercoledì», «L'ultimo sabato del mese». */
function descriviRegola(r: Regola): string {
  const giorni = r.giorni.map(nomeGiornoN).join(' e ');
  if (r.frequenza === 'ogni_settimana') return `Ogni ${giorni}`;
  if (r.frequenza === 'ogni_n_settimane') return `Ogni ${r.ogni} settimane, il ${giorni}`;
  const posizione = r.occorrenza === -1 ? 'l’ultimo' : ORDINALI_MESE[r.occorrenza! - 1];
  return `${posizione} ${giorni} del mese`;
}

/** «28/11: salta vetro», «25/12: organico spostata al 27/12», «31/12: carta in più». */
function descriviEccezione(e: Eccezione): string {
  const tipi = e.tipi?.length ? e.tipi.map(nomeTipoDi).join(', ') : 'tutto';
  if (e.azione === 'salta') return `${formattaData(e.data)}: salta ${tipi === 'tutto' ? tipi : tipi.toLowerCase()}`;
  if (e.azione === 'sposta') return `${formattaData(e.data)}: ${tipi} spostata al ${formattaData(e.nuovaData!)}`;
  return `${formattaData(e.data)}: ${tipi} in più`;
}

function meseAdiacente(mese: string, delta: number): string {
  const [a, m] = mese.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
const nomeMese = (mese: string) => new Date(`${mese}-01T12:00:00`).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

/** Il mese scelto, con le icone colorate di cosa passa in ogni giorno: per controllare le regole prima di confermarle. */
function AnteprimaCalendario({ calendario }: { calendario: CalendarioRaccolta }) {
  const [mese, setMese] = useState(() => oggi().slice(0, 7));
  const oggiData = oggi();
  const settimane = settimaneDelMese(`${mese}-01`);
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="riga" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <button type="button" className="bottone piccolo" aria-label="Mese precedente" onClick={() => setMese((m) => meseAdiacente(m, -1))}>
          ‹
        </button>
        <strong style={{ textTransform: 'capitalize' }}>{nomeMese(mese)}</strong>
        <button type="button" className="bottone piccolo" aria-label="Mese successivo" onClick={() => setMese((m) => meseAdiacente(m, 1))}>
          ›
        </button>
      </div>
      <div className="raccolta-mese-griglia">
        {['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((l, i) => (
          <span key={i} className="intest">
            {l}
          </span>
        ))}
        {settimane.flat().map((g) => {
          const tipi = risolviGiorno(calendario, g, calendario.zonaScelta);
          const fuori = g.slice(0, 7) !== mese;
          return (
            <span key={g} className={`raccolta-giorno${fuori ? ' fuori' : ''}${g === oggiData ? ' oggi' : ''}`}>
              <span className="raccolta-giorno-numero">{Number(g.slice(8))}</span>
              <span className="raccolta-giorno-icone">
                {tipi.map((t) => (
                  <IconaRaccolta key={t} tipo={t} grandezza={12} titolo={nomeTipoDi(t)} />
                ))}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

const FREQUENZE: { valore: Frequenza; nome: string }[] = [
  { valore: 'ogni_settimana', nome: 'Ogni settimana' },
  { valore: 'ogni_n_settimane', nome: 'Ogni N settimane' },
  { valore: 'mensile', nome: 'Una volta al mese' },
];

/** La procedura guidata (secondo metodo, dopo la lettura da foto/PDF): una regola alla volta. */
function NuovaRegola({ zone, chiudi, salva }: { zone: Zona[]; chiudi: () => void; salva: (r: Regola) => void }) {
  const [tipo, setTipo] = useState<TipoRaccolta>('organico');
  const [frequenza, setFrequenza] = useState<Frequenza>('ogni_settimana');
  const [giorni, setGiorni] = useState<number[]>([]);
  const [ogni, setOgni] = useState(2);
  const [ancora, setAncora] = useState(oggi());
  const [occorrenza, setOccorrenza] = useState(1);
  const [zona, setZona] = useState('');

  function cambiaGiorno(n: number) {
    setGiorni((prima) => (prima.includes(n) ? prima.filter((g) => g !== n) : [...prima, n].sort((a, b) => a - b)));
  }

  function conferma() {
    const r: Regola = { id: crypto.randomUUID(), tipo, giorni, frequenza };
    if (frequenza === 'ogni_n_settimane') {
      r.ogni = ogni;
      r.ancora = ancora;
    }
    if (frequenza === 'mensile') r.occorrenza = occorrenza;
    if (zona) r.zona = zona;
    salva(r);
    chiudi();
  }

  return (
    <Foglio titolo="Nuova regola" chiudi={chiudi}>
      <p className="tenue" style={{ marginTop: 0 }}>
        Tipo
      </p>
      <div className="scelte" role="group" aria-label="Tipo di raccolta" style={{ marginBottom: 12 }}>
        {TIPI_RACCOLTA.map((t) => (
          <button key={t.valore} type="button" className="bottone piccolo" aria-pressed={tipo === t.valore} onClick={() => setTipo(t.valore)}>
            <IconaRaccolta tipo={t.valore} titolo={t.nome} />
          </button>
        ))}
      </div>

      <p className="tenue" style={{ marginTop: 0 }}>
        Ogni quanto
      </p>
      <div className="scelte" role="group" aria-label="Frequenza" style={{ marginBottom: 12 }}>
        {FREQUENZE.map((f) => (
          <button key={f.valore} type="button" className="bottone piccolo" aria-pressed={frequenza === f.valore} onClick={() => setFrequenza(f.valore)}>
            {f.nome}
          </button>
        ))}
      </div>

      <p className="tenue" style={{ marginTop: 0 }}>
        Giorno della settimana
      </p>
      <div className="scelte" role="group" aria-label="Giorni" style={{ marginBottom: 12 }}>
        {GIORNI_RACCOLTA.map((g) => (
          <button key={g.n} type="button" className="bottone piccolo" aria-pressed={giorni.includes(g.n)} aria-label={g.nome} onClick={() => cambiaGiorno(g.n)}>
            {g.lettera}
          </button>
        ))}
      </div>

      {frequenza === 'ogni_n_settimane' && (
        <div className="riga" style={{ gap: 8, marginBottom: 12 }}>
          <label className="campo">
            <span>Ogni quante settimane</span>
            <input className="dato" type="number" min={2} max={8} value={ogni} onChange={(e) => setOgni(Number(e.target.value))} />
          </label>
          <label className="campo">
            <span>Una data in cui passa</span>
            <input className="dato" type="date" value={ancora} onChange={(e) => setAncora(e.target.value)} />
          </label>
        </div>
      )}

      {frequenza === 'mensile' && (
        <label className="campo" style={{ marginBottom: 12 }}>
          <span>Quale volta del mese</span>
          <select className="dato" value={occorrenza} onChange={(e) => setOccorrenza(Number(e.target.value))}>
            <option value={1}>La prima</option>
            <option value={2}>La seconda</option>
            <option value={3}>La terza</option>
            <option value={4}>La quarta</option>
            <option value={-1}>L’ultima</option>
          </select>
        </label>
      )}

      {zone.length > 0 && (
        <label className="campo" style={{ marginBottom: 12 }}>
          <span>Zona (se vale solo per una)</span>
          <select className="dato" value={zona} onChange={(e) => setZona(e.target.value)}>
            <option value="">Tutte</option>
            {zone.map((z) => (
              <option key={z.id} value={z.id}>
                {z.nome}
              </option>
            ))}
          </select>
        </label>
      )}

      <button className="bottone primario pieno" aria-label="Aggiungi questa regola" disabled={!giorni.length} onClick={conferma}>
        Aggiungi
      </button>
    </Foglio>
  );
}

/** Un'eccezione alla volta: una festività saltata, spostata, o una raccolta in più. */
function NuovaEccezione({ chiudi, salva }: { chiudi: () => void; salva: (e: Eccezione) => void }) {
  const [data, setData] = useState(oggi());
  const [azione, setAzione] = useState<AzioneEccezione>('salta');
  const [tipi, setTipi] = useState<TipoRaccolta[]>([]);
  const [nuovaData, setNuovaData] = useState('');

  function cambiaTipo(t: TipoRaccolta) {
    setTipi((prima) => (prima.includes(t) ? prima.filter((x) => x !== t) : [...prima, t]));
  }

  const valido = azione === 'sposta' ? !!nuovaData : azione !== 'aggiungi' || tipi.length > 0;

  function conferma() {
    const e: Eccezione = { id: crypto.randomUUID(), data, azione };
    if (tipi.length) e.tipi = tipi;
    if (azione === 'sposta') e.nuovaData = nuovaData;
    salva(e);
    chiudi();
  }

  return (
    <Foglio titolo="Nuova eccezione" chiudi={chiudi}>
      <label className="campo" style={{ marginBottom: 12 }}>
        <span>Data</span>
        <input className="dato" type="date" value={data} onChange={(e) => setData(e.target.value)} />
      </label>

      <p className="tenue" style={{ marginTop: 0 }}>
        Cosa cambia
      </p>
      <div className="scelte" role="group" aria-label="Azione" style={{ marginBottom: 12 }}>
        <button type="button" className="bottone piccolo" aria-pressed={azione === 'salta'} onClick={() => setAzione('salta')}>
          Salta
        </button>
        <button type="button" className="bottone piccolo" aria-pressed={azione === 'sposta'} onClick={() => setAzione('sposta')}>
          Sposta
        </button>
        <button type="button" className="bottone piccolo" aria-pressed={azione === 'aggiungi'} onClick={() => setAzione('aggiungi')}>
          Aggiungi
        </button>
      </div>

      <p className="tenue" style={{ marginTop: 0 }}>
        {azione === 'salta' ? 'Quali tipi (nessuno scelto = tutti)' : 'Quali tipi'}
      </p>
      <div className="scelte" role="group" aria-label="Tipi coinvolti" style={{ marginBottom: 12 }}>
        {TIPI_RACCOLTA.map((t) => (
          <button key={t.valore} type="button" className="bottone piccolo" aria-pressed={tipi.includes(t.valore)} onClick={() => cambiaTipo(t.valore)}>
            <IconaRaccolta tipo={t.valore} titolo={t.nome} />
          </button>
        ))}
      </div>

      {azione === 'sposta' && (
        <label className="campo" style={{ marginBottom: 12 }}>
          <span>Nuova data</span>
          <input className="dato" type="date" value={nuovaData} onChange={(e) => setNuovaData(e.target.value)} />
        </label>
      )}

      <button className="bottone primario pieno" aria-label="Aggiungi questa eccezione" disabled={!valido} onClick={conferma}>
        Aggiungi
      </button>
    </Foglio>
  );
}

/**
 * Il calendario della raccolta, a regole: giorni fissi, settimane alterne, mensile, per zona, più le
 * eccezioni delle festività. Si vede subito in Oggi e in Modalità schermo.
 *
 * Il metodo principale è leggere una foto o un PDF del calendario del comune (Gemini): propone le regole e
 * le eccezioni che trova, da confermare prima di salvare. La procedura guidata, più sotto, è il secondo
 * metodo: per chi non ha un documento, o per correggere e aggiungere a mano dopo la lettura.
 */
function RaccoltaDifferenziata() {
  const { esegui, famiglia, dove, utenteId } = useFamiglia();
  const vista = useVista();
  const rigaFamiglia = righeAttive(vista, 'famiglia')[0];
  const calendario = raccoltaDa(rigaFamiglia?.impostazioni);
  const [leggo, setLeggo] = useState(false);
  const [fase, setFase] = useState<FaseLetturaRaccolta>('preparo');
  const [secondi, setSecondi] = useState(0);
  const [esito, setEsito] = useState<string | null>(null);
  const [proposta, setProposta] = useState<{ regole: Regola[]; eccezioni: Eccezione[]; giorniLetti: number } | null>(null);
  const [nuovaRegola, setNuovaRegola] = useState(false);
  const [nuovaEccezione, setNuovaEccezione] = useState(false);

  useEffect(() => {
    if (!leggo) return;
    const t = setInterval(() => setSecondi((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [leggo]);

  function salva(nuovo: Partial<CalendarioRaccolta>) {
    const prossimo = { ...calendario, ...nuovo };
    void esegui('imposta_raccolta', { raccolta: prossimo.regole.length || prossimo.eccezioni.length || prossimo.zone.length ? prossimo : null });
  }

  function togliRegola(id: string) {
    salva({ regole: calendario.regole.filter((r) => r.id !== id) });
  }
  function togliEccezione(id: string) {
    salva({ eccezioni: calendario.eccezioni.filter((e) => e.id !== id) });
  }

  async function leggiFile(f: File) {
    setEsito(null);
    setSecondi(0);
    setFase('preparo');
    setLeggo(true);
    try {
      const mime = f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
      // Molti PDF del comune non sono una foto ma una pagina disegnata, con i colori veri: si leggono da qui,
      // sul telefono, senza Gemini — più preciso e gratis. Solo se non ha questa forma si torna a Gemini.
      if (mime === 'application/pdf') {
        const locale = await leggiRaccoltaDaPdfLocale(f);
        if (locale) {
          if (!locale.regole.length && !locale.eccezioni.length) {
            setEsito(`Ho letto ${locale.giorniLetti} giorni dal documento ma non ci ho trovato nessuna regola né eccezione: aggiungile a mano qui sotto.`);
            return;
          }
          setProposta(locale);
          return;
        }
      }
      const immagine = mime.startsWith('image/');
      const dati = immagine ? await riduciFoto(f) : f;
      setFase('invio');
      const r = await leggiRaccoltaConGemini(famiglia, dati, immagine ? 'image/jpeg' : mime, { dove, utenteId });
      if ('errore' in r) {
        setEsito(SPIEGA_ERRORE_RACCOLTA[r.errore] + (r.dettaglio ? ` (Risposta di Google: ${r.dettaglio})` : ''));
        return;
      }
      const letto = raccoltaDaLettura(r.calendario);
      if (!letto.regole.length && !letto.eccezioni.length) {
        setEsito(
          r.calendario.giorni.length
            ? `Ho letto ${r.calendario.giorni.length} giorni dal documento ma non ci ho trovato nessuna regola né eccezione: aggiungile a mano qui sotto.`
            : 'Non ho trovato regole né eccezioni in questo calendario: aggiungile a mano qui sotto.',
        );
        return;
      }
      setProposta({ ...letto, giorniLetti: r.calendario.giorni.length });
    } finally {
      setLeggo(false);
    }
  }

  async function confermaProposta() {
    if (!proposta) return;
    // Le regole lette sostituiscono quelle vecchie per gli stessi tipi; le eccezioni si aggiungono.
    const tipiLetti = new Set(proposta.regole.map((r) => r.tipo));
    await esegui('imposta_raccolta', {
      raccolta: {
        ...calendario,
        regole: [...calendario.regole.filter((r) => !tipiLetti.has(r.tipo)), ...proposta.regole],
        eccezioni: [...calendario.eccezioni, ...proposta.eccezioni],
      },
    });
    setProposta(null);
    setEsito('Calendario aggiornato.');
  }

  function scegli(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void leggiFile(f);
  }

  return (
    <details className="sezione">
      <summary>
        <h2>Raccolta differenziata</h2>
      </summary>
      <div className="scheda" role="region" aria-label="Raccolta differenziata">
        <p className="tenue" style={{ marginTop: 0 }}>
          Il calendario del comune: in Oggi e in Modalità schermo lo ricordiamo la sera prima e il giorno stesso.
        </p>
        {leggo ? (
          <div style={{ marginBottom: 14 }}>
            <div className="riga" style={{ justifyContent: 'space-between' }}>
              <p className="tenue" role="status" aria-live="polite" style={{ margin: 0 }}>
                {NOME_FASE_RACCOLTA[fase]}
              </p>
              <span className="tenue" aria-label="Tempo trascorso">
                {Math.floor(secondi / 60)}:{String(secondi % 60).padStart(2, '0')}
              </span>
            </div>
            <div
              className="barra-lettura"
              role="progressbar"
              aria-label="Avanzamento della lettura"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(quotaLetturaRaccolta(fase, secondi) * 100)}
            >
              <span style={{ width: `${Math.round(quotaLetturaRaccolta(fase, secondi) * 100)}%` }} />
            </div>
          </div>
        ) : (
          <div className="riga" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <label className="bottone piccolo">
              <span aria-hidden>📷</span> Fotografa il calendario
              <input type="file" accept="image/*" capture="environment" hidden onChange={scegli} />
            </label>
            <label className="bottone piccolo">
              <span aria-hidden>🖼️</span> Scegli una foto o uno screenshot
              <input type="file" accept="image/*" hidden onChange={scegli} />
            </label>
            <label className="bottone piccolo">
              <span aria-hidden>📄</span> Carica un PDF
              <input type="file" accept="application/pdf" hidden onChange={scegli} />
            </label>
          </div>
        )}
        {esito && !leggo && (
          <p className="tenue" role="status" style={{ marginTop: 0 }}>
            {esito}
          </p>
        )}

        {(calendario.regole.length > 0 || calendario.eccezioni.length > 0) && <AnteprimaCalendario calendario={calendario} />}

        <h3 style={{ marginBottom: 6 }}>Regole</h3>
        {calendario.regole.length === 0 ? (
          <p className="tenue" style={{ marginTop: 0 }}>
            Nessuna ancora: leggi un calendario qui sopra, o aggiungine una a mano.
          </p>
        ) : (
          <ul className="elenco" style={{ marginBottom: 10 }}>
            {calendario.regole.map((r) => (
              <li key={r.id} className="riga">
                <IconaRaccolta tipo={r.tipo} titolo={nomeTipoDi(r.tipo)} />
                <span className="cresce">
                  {nomeTipoDi(r.tipo)} · {descriviRegola(r)}
                  {r.zona && ` · ${calendario.zone.find((z) => z.id === r.zona)?.nome ?? r.zona}`}
                </span>
                <button className="bottone pericolo piccolo" aria-label={`Togli la regola: ${nomeTipoDi(r.tipo)}, ${descriviRegola(r)}`} onClick={() => togliRegola(r.id)}>
                  Togli
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="bottone piccolo" style={{ marginBottom: 16 }} onClick={() => setNuovaRegola(true)}>
          + Aggiungi una regola
        </button>

        <h3 style={{ marginBottom: 6 }}>Eccezioni e festività</h3>
        {calendario.eccezioni.length === 0 ? (
          <p className="tenue" style={{ marginTop: 0 }}>
            Nessuna ancora.
          </p>
        ) : (
          <ul className="elenco" style={{ marginBottom: 10 }}>
            {calendario.eccezioni.map((e) => (
              <li key={e.id} className="riga">
                <span className="cresce">{descriviEccezione(e)}</span>
                <button className="bottone pericolo piccolo" aria-label={`Togli l’eccezione: ${descriviEccezione(e)}`} onClick={() => togliEccezione(e.id)}>
                  Togli
                </button>
              </li>
            ))}
          </ul>
        )}
        <button className="bottone piccolo" onClick={() => setNuovaEccezione(true)}>
          + Aggiungi un’eccezione
        </button>

        <NotificheRaccolta />
      </div>
      {nuovaRegola && <NuovaRegola zone={calendario.zone} chiudi={() => setNuovaRegola(false)} salva={(r) => salva({ regole: [...calendario.regole, r] })} />}
      {nuovaEccezione && <NuovaEccezione chiudi={() => setNuovaEccezione(false)} salva={(e) => salva({ eccezioni: [...calendario.eccezioni, e] })} />}
      {proposta && (
        <Foglio titolo="Ho letto questo calendario" chiudi={() => setProposta(null)}>
          <p className="tenue" style={{ marginTop: 0 }}>
            Le regole di questi tipi sostituiscono quelle che avevi; le eccezioni si aggiungono a quelle che avevi già.
          </p>
          <p className="tenue piccolo" style={{ marginTop: 0 }}>
            Gemini ha trascritto {proposta.giorniLetti} {proposta.giorniLetti === 1 ? 'giorno' : 'giorni'} con un colore o un simbolo nel documento: è da lì che vengono le eccezioni qui sotto.
          </p>
          {proposta.regole.length > 0 && (
            <>
              <h3 style={{ marginBottom: 6 }}>Regole</h3>
              <ul className="elenco" style={{ marginBottom: 14 }}>
                {proposta.regole.map((r, i) => (
                  <li key={i} className="riga">
                    <IconaRaccolta tipo={r.tipo} titolo={nomeTipoDi(r.tipo)} />
                    <span className="cresce">
                      {nomeTipoDi(r.tipo)} · {descriviRegola(r)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {proposta.eccezioni.length > 0 && (
            <>
              <h3 style={{ marginBottom: 6 }}>Eccezioni e festività</h3>
              <ul className="elenco" style={{ marginBottom: 14 }}>
                {proposta.eccezioni.map((e, i) => (
                  <li key={i} className="riga">
                    <span className="cresce">{descriviEccezione(e)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="riga" style={{ gap: 8, justifyContent: 'flex-end' }}>
            <button className="bottone piccolo" onClick={() => setProposta(null)}>
              Annulla
            </button>
            <button className="bottone primario piccolo" onClick={() => void confermaProposta()}>
              Sostituisci e aggiungi
            </button>
          </div>
        </Foglio>
      )}
    </details>
  );
}

/**
 * Notifiche push della raccolta differenziata: quante e a che ora riceverle (famiglia.impostazioni.notifiche,
 * src/dominio/notificheRaccolta.ts) e l'iscrizione di questo dispositivo. Una famiglia «solo su questo
 * telefono» non ha un server che le mandi: qui non appare.
 */
function NotificheRaccolta() {
  const { esegui, famiglia, dove } = useFamiglia();
  const vista = useVista();
  const rigaFamiglia = righeAttive(vista, 'famiglia')[0];
  const notifiche = notificheRaccoltaDa(rigaFamiglia?.impostazioni);
  const [stato, setStato] = useState<{ permesso: NotificationPermission; iscritto: boolean } | null>(null);
  const [nuovoOrario, setNuovoOrario] = useState('20:00');
  const [attivando, setAttivando] = useState(false);
  const [messaggio, setMessaggio] = useState<string | null>(null);

  useEffect(() => {
    if (dove !== 'server') return;
    void statoNotifichePush().then(setStato);
  }, [dove]);

  if (dove !== 'server') return null;

  async function attiva() {
    setAttivando(true);
    setMessaggio(null);
    try {
      const esito = await abilitaNotifichePush(famiglia);
      if (esito === 'non_supportata') setMessaggio('Questo browser non supporta le notifiche push.');
      if (esito === 'negata') setMessaggio('Permesso negato: va riacceso dalle impostazioni del browser o del telefono.');
      setStato(await statoNotifichePush());
    } catch {
      setMessaggio('Non sono riuscito ad attivarle: riprova.');
    } finally {
      setAttivando(false);
    }
  }

  async function disattiva() {
    setAttivando(true);
    try {
      await disabilitaNotifichePush();
      setStato(await statoNotifichePush());
    } finally {
      setAttivando(false);
    }
  }

  async function prova() {
    setAttivando(true);
    setMessaggio(null);
    try {
      const esito = await provaNotificaPush();
      if (esito === 'inviata') setMessaggio('Mandata: dovrebbe arrivare a momenti.');
      if (esito === 'non_iscritto') setMessaggio('Questo dispositivo non risulta iscritto: riattivalo.');
      if (esito === 'errore') setMessaggio('Non sono riuscito a mandarla: riprova.');
    } finally {
      setAttivando(false);
    }
  }

  function salvaOrari(orari: string[]) {
    void esegui('imposta_notifiche_raccolta', { orari });
  }

  return (
    <div style={{ marginTop: 16 }}>
      <h3 style={{ marginBottom: 6 }}>Notifiche push</h3>
      <p className="tenue" style={{ marginTop: 0 }}>
        La sera prima, agli orari qui sotto: cosa portare fuori per il giorno dopo.
      </p>
      {stato?.iscritto ? (
        <>
          <button className="bottone piccolo" disabled={attivando} onClick={() => void disattiva()}>
            Disattiva su questo dispositivo
          </button>{' '}
          <button className="bottone piccolo" disabled={attivando} onClick={() => void prova()}>
            Manda una prova
          </button>
        </>
      ) : (
        <button className="bottone piccolo" disabled={attivando} onClick={() => void attiva()}>
          Attiva su questo dispositivo
        </button>
      )}
      {messaggio && (
        <p className="tenue" role="status" style={{ marginTop: 8 }}>
          {messaggio}
        </p>
      )}

      <h4 style={{ marginTop: 14, marginBottom: 6 }}>Quante e a che ora</h4>
      {notifiche.orari.length === 0 ? (
        <p className="tenue" style={{ marginTop: 0 }}>
          Nessuna ancora.
        </p>
      ) : (
        <ul className="elenco" style={{ marginBottom: 10 }}>
          {notifiche.orari.map((o) => (
            <li key={o} className="riga">
              <span className="cresce">{o}</span>
              <button className="bottone pericolo piccolo" aria-label={`Togli l’orario ${o}`} onClick={() => salvaOrari(notifiche.orari.filter((x) => x !== o))}>
                Togli
              </button>
            </li>
          ))}
        </ul>
      )}
      {notifiche.orari.length < MAX_ORARI_NOTIFICA_RACCOLTA && (
        <div className="riga" style={{ gap: 8 }}>
          <input className="dato" type="time" value={nuovoOrario} onChange={(e) => setNuovoOrario(e.target.value)} aria-label="Nuovo orario" />
          <button
            className="bottone piccolo"
            onClick={() => {
              if (notifiche.orari.includes(nuovoOrario)) return;
              salvaOrari([...notifiche.orari, nuovoOrario].sort());
            }}
          >
            + Aggiungi orario
          </button>
        </div>
      )}
    </div>
  );
}

function InizioStatistiche() {
  const { esegui } = useFamiglia();
  const inizio = useInizioStatistiche();
  return (
    <div className="scheda">
      <p className="tenue piccolo" style={{ marginTop: 0 }}>
        Spreco, spesa e fedeltà al menu possono ignorare il periodo in cui si sta ancora sistemando l’app: la qualità in dispensa non cambia, è sempre una foto di adesso.
      </p>
      {inizio ? (
        <>
          <p style={{ marginBottom: 8 }}>
            Contano da <strong>{formattaGiorno(inizio)}</strong>.
          </p>
          <div className="riga" style={{ gap: 8 }}>
            <button
              type="button"
              className="bottone"
              onClick={() => window.confirm('Spostare a oggi il punto da cui contano le statistiche? Quello che è successo prima non conterà più.') && void esegui('imposta_inizio_statistiche', { quando: new Date().toISOString() })}
            >
              Sposta a oggi
            </button>
            <button
              type="button"
              className="bottone"
              onClick={() => window.confirm('Tornare a contare le statistiche da sempre, cioè da quando è nata la famiglia?') && void esegui('imposta_inizio_statistiche', { quando: null })}
            >
              Conta di nuovo tutto
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="bottone pieno"
          onClick={() =>
            window.confirm('Da adesso le statistiche su spreco, spesa e fedeltà al menu ignoreranno tutto quello che è successo prima di oggi. Potrai sempre tornare indietro.') &&
            void esegui('imposta_inizio_statistiche', { quando: new Date().toISOString() })
          }
        >
          Comincia a contare da qui in poi
        </button>
      )}
    </div>
  );
}

function NomeFamiglia({ nome, versione }: { nome: string; versione: number }) {
  const { esegui } = useFamiglia();
  const [testo, setTesto] = useState(nome);
  return (
    <form
      className="campo"
      style={{ margin: 0 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (testo.trim() && testo.trim() !== nome) void esegui('modifica_famiglia', { versione_attesa: versione, campi: { nome: testo.trim() } });
      }}
    >
      <span>Nome della famiglia</span>
      <div className="riga">
        <input className="cresce" value={testo} onChange={(e) => setTesto(e.target.value)} maxLength={80} required />
        {testo.trim() !== nome && <button className="bottone primario piccolo">Salva</button>}
      </div>
    </form>
  );
}

function linkInvito(codice: string) {
  return `${window.location.origin}${import.meta.env.BASE_URL}#invito=${codice}`;
}

function Inviti() {
  const { esegui } = useFamiglia();
  const vista = useVista();
  const [copiato, setCopiato] = useState<string | null>(null);
  const [adesso] = useState(() => Date.now());
  const inviti = righeAttive(vista, 'invito').filter(
    (i) => !i.revocato && (i.in_attesa || (new Date(String(i.scade_il)).getTime() > adesso && Number(i.usi) < Number(i.usi_massimi))),
  );

  async function condividi(codice: string) {
    const url = linkInvito(codice);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Mastercook', text: 'Entra nella nostra famiglia su Mastercook', url });
        return;
      }
    } catch {
      // Condivisione annullata: si prova a copiare.
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiato(codice);
    } catch {
      window.prompt('Copia questo link e mandalo:', url);
    }
  }

  return (
    <>
      <h3 style={{ marginTop: 18 }}>Inviti</h3>
      <div>
        <p className="tenue">Manda il link a chi vuoi far entrare: accede con Google ed è dentro. Ogni link vale 7 giorni e per 5 persone.</p>
        <ul className="elenco">
          {inviti.map((i) => (
            <li key={i.id}>
              {i.in_attesa || !i.codice ? (
                <span className="tenue">Creo il link…</span>
              ) : (
                <div className="riga" style={{ flexWrap: 'wrap' }}>
                  <span className="cresce tenue">
                    Scade il {new Date(String(i.scade_il)).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} · usato {String(i.usi)} di {String(i.usi_massimi)}
                  </span>
                  <button className="bottone primario piccolo" onClick={() => condividi(String(i.codice))}>
                    {copiato === i.codice ? 'Copiato' : 'Condividi'}
                  </button>
                  <button className="bottone pericolo piccolo" onClick={() => esegui('revoca_invito', { id: i.id })}>
                    Annulla
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <button className="bottone pieno" onClick={() => esegui('crea_invito', { id: crypto.randomUUID(), giorni: 7, usi_massimi: 5 })}>
          Crea un link d’invito
        </button>
      </div>
    </>
  );
}

function Accessi({ amministratore, io }: { amministratore: boolean; io: string }) {
  const { esegui, dove } = useFamiglia();
  const vista = useVista();
  const accessi = righeAttive(vista, 'utente_famiglia');
  const membri = righeAttive(vista, 'membro');
  return (
    <>
      <details className="sezione">
<summary><h2>Chi usa l’app</h2></summary>
      <div className="scheda">
        <ul className="elenco">
          {accessi.map((a) => {
            const m = membri.find((x) => x.utente_id === a.utente_id);
            return (
              <li key={a.id} className="riga">
                <span className="emoji">{String(m?.emoji ?? '🙂')}</span>
                <span className="cresce">
                  <strong>{String(m?.nome ?? 'Senza nome')}</strong>
                  {a.utente_id === io && ' (tu)'}
                  <span className="tenue" style={{ display: 'block' }}>
                    {a.ruolo === 'amministratore' ? 'Amministra la famiglia' : 'Familiare'}
                  </span>
                </span>
                {amministratore && a.utente_id !== io && (
                  <button
                    className="bottone pericolo piccolo"
                    onClick={() => {
                      if (window.confirm(`Togliere l’accesso a ${String(m?.nome ?? 'questa persona')}? Il suo profilo resta tra chi mangia a casa.`)) {
                        void esegui('rimuovi_accesso', { id: a.id });
                      }
                    }}
                  >
                    Togli
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {amministratore && dove === 'server' && <Inviti />}
      </div>
      </details>
    </>
  );
}

function IMieiDati({ nomeFamiglia, apriFamiglia }: { nomeFamiglia: string; apriFamiglia: (famiglia: string) => void }) {
  const { famiglia, utenteId, trasporto, dove } = useFamiglia();
  const vista = useVista();
  const io = righeAttive(vista, 'membro').find((m) => m.utente_id === utenteId);
  const [stato, setStato] = useState<string | null>(null);
  const [altre, setAltre] = useState<FamigliaMia[]>([]);
  const [ripristino, setRipristino] = useState(false);

  useEffect(() => {
    let valido = true;
    void Promise.allSettled([mieFamiglie(), famiglieLocali(utenteId)]).then(([s, l]) => {
      if (!valido) return;
      const qui = l.status === 'fulfilled' ? l.value.map((f) => ({ ...f, dove: 'locale' as const })) : [];
      setAltre([...(s.status === 'fulfilled' ? s.value : []), ...qui]);
    });
    return () => {
      valido = false;
    };
  }, [utenteId]);

  async function scarica() {
    setStato('Preparo il file…');
    try {
      const file = await esporta(trasporto, famiglia);
      const nomeFile = nomeFileEsportazione(nomeFamiglia, oggi());
      const blob = new File([JSON.stringify(file, null, 2)], nomeFile, { type: 'application/json' });
      const fatto = `${file.conteggi.membro} persone, ${file.conteggi.vincolo_alimentare} tra allergie ed esigenze.`;
      // Sul telefono si apre la scelta di dove metterla (su iPhone: «Salva in File», anche iCloud Drive).
      if (navigator.canShare?.({ files: [blob] })) {
        try {
          await navigator.share({ files: [blob], title: `Mastercook: ${nomeFamiglia}` });
          return setStato(`Copia salvata: ${fatto}`);
        } catch (e) {
          if ((e as Error).name === 'AbortError') return setStato(null);
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nomeFile;
      a.click();
      URL.revokeObjectURL(a.href);
      setStato(`Scaricato: ${fatto}`);
    } catch {
      setStato(dove === 'locale' ? 'Non sono riuscito a preparare il file. Riprova.' : 'Serve la connessione per esportare: il file si prepara dal server, così è completo.');
    }
  }

  return (
    <>
      <details className="sezione">
<summary><h2>I tuoi dati</h2></summary>
      <div className="scheda">
        <p className="tenue">
          Salva una copia completa dei dati della famiglia in un file da conservare dove vuoi: sul telefono, su iCloud Drive (su iPhone scegli «Salva in File»),
          sul computer. Si può ripristinare in qualsiasi momento.
        </p>
        <button className="bottone pieno" onClick={scarica}>
          Salva una copia
        </button>
        {stato && <p className="tenue" style={{ marginTop: 10 }}>{stato}</p>}
        <button className="bottone pieno" style={{ marginTop: 10 }} onClick={() => setRipristino((x) => !x)}>
          Ripristina da un file
        </button>
        {ripristino && (
          <div style={{ marginTop: 12 }}>
            <Ripristino nomeUtente={String(io?.nome ?? '')} fatto={apriFamiglia} trasporto={trasporto} />
          </div>
        )}
        {altre.length > 1 && (
          <>
            <h3 style={{ marginTop: 18 }}>Le tue famiglie</h3>
            <ul className="elenco">
              {altre.map((f) => (
                <li key={f.famiglia_id} className="riga">
                  <span className="cresce">
                    {f.nome}
                    {f.dove === 'locale' && <span className="tenue"> · 📱 solo su questo telefono</span>}
                  </span>
                  {f.famiglia_id === famiglia ? (
                    <span className="tenue">aperta</span>
                  ) : (
                    <button className="bottone piccolo" onClick={() => apriFamiglia(f.famiglia_id)}>
                      Apri
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      </details>
    </>
  );
}

/**
 * Eliminare la famiglia: per tornare indietro dopo un'importazione, o per cancellare i propri dati.
 * Si conferma riscrivendo il nome; poi si apre un'altra famiglia, se c'è.
 */
function EliminaFamiglia({ nome, apriFamiglia }: { nome: string; apriFamiglia: (famiglia: string) => void }) {
  const { famiglia, archivio, dove, trasporto, utenteId } = useFamiglia();
  const [scritto, setScritto] = useState('');
  const [attendi, setAttendi] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  async function elimina() {
    setAttendi(true);
    setErrore(null);
    try {
      const altre = [...(await mieFamiglie().catch(() => [] as FamigliaMia[])), ...(await famiglieLocali(utenteId).catch(() => []))];
      const esito =
        dove === 'locale'
          ? await trasporto.applica({ id: crypto.randomUUID(), famiglia_id: famiglia, tipo: 'elimina_famiglia', dati: { nome: scritto.trim() }, versione_app: VERSIONE_APP, dispositivo: idDispositivo() })
          : await eliminaFamiglia(famiglia, scritto.trim(), idDispositivo(), VERSIONE_APP);
      if (esito.esito !== 'applicato') {
        setErrore(spiegaMotivo(esito.dettaglio.motivo));
        return setAttendi(false);
      }
      // Anche la copia su questo dispositivo va via.
      await archivio.transaction('rw', [archivio.righe, archivio.coda, archivio.cursori, archivio.foto], async () => {
        await archivio.righe.where('famiglia_id').equals(famiglia).delete();
        await archivio.coda.where('famiglia_id').equals(famiglia).delete();
        await archivio.cursori.delete(famiglia);
        await archivio.foto.where('famiglia_id').equals(famiglia).delete();
      });
      apriFamiglia(altre.find((f) => f.famiglia_id !== famiglia)?.famiglia_id ?? '');
    } catch {
      setErrore('Serve la connessione per eliminare la famiglia. Riprova appena sei online.');
      setAttendi(false);
    }
  }

  return (
    <div className="scheda">
      <details>
        <summary>Elimina questa famiglia</summary>
        <p className="tenue">
          Cancella per sempre persone, allergie, ricette, casa, menu, spesa e accessi di «{nome}», per tutti. Serve anche per tornare indietro dopo
          un’importazione dal vecchio Mastercook. Prima, se vuoi, scarica un’esportazione.
        </p>
        <label className="campo">
          <span>Per confermare scrivi il nome della famiglia</span>
          <input className="dato" value={scritto} onChange={(e) => setScritto(e.target.value)} placeholder={nome} />
        </label>
        <button className="bottone pericolo pieno" disabled={attendi || scritto.trim() !== nome.trim()} onClick={() => void elimina()}>
          {attendi ? 'Elimino…' : 'Elimina per sempre'}
        </button>
        {errore && (
          <div className="avviso errore" role="alert" style={{ marginTop: 10 }}>
            {errore}
          </div>
        )}
      </details>
    </div>
  );
}

/**
 * La chiave Gemini della famiglia, per la foto del frigo. Si scrive e si toglie; dopo il salvataggio
 * non si rilegge più (nemmeno chi l'ha scritta): se ne vedono solo le ultime 4 cifre.
 */
function ChiaveGemini({ amministratore }: { amministratore: boolean }) {
  const { famiglia, dove, utenteId } = useFamiglia();
  const [stato, setStato] = useState<StatoChiave | null | undefined>(undefined);
  const [nuova, setNuova] = useState('');
  const [attendi, setAttendi] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  useEffect(() => {
    let valido = true;
    void statoChiave(famiglia, { dove, utenteId }).then((s) => valido && setStato(s));
    return () => {
      valido = false;
    };
  }, [famiglia, dove, utenteId]);

  async function salva(chiave: string) {
    setAttendi(true);
    setErrore(null);
    const r = await impostaChiave(famiglia, chiave, { dove, utenteId });
    setAttendi(false);
    if ('stato' in r) {
      setStato(r.stato);
      setNuova('');
    } else {
      setErrore(
        r.motivo === 'chiave_non_valida'
          ? 'Non sembra una chiave di Google AI Studio: copiala di nuovo, intera.'
          : r.motivo === 'rete'
            ? 'Serve la connessione per salvare la chiave.'
            : spiegaMotivo(r.motivo),
      );
    }
  }

  const descrizione =
    stato === undefined
      ? 'Controllo…'
      : stato === null
        ? 'Senza rete non posso controllare.'
        : stato.propria
          ? `✅ Chiave della famiglia inserita e attiva (finisce con …${stato.finale}).`
          : stato.condivisa
            ? 'Usa la chiave di chi gestisce l’app. Puoi mettere quella della famiglia.'
            : 'Nessuna chiave: la foto del frigo non funziona finché non ne inserisci una.';

  return (
    <>
      <details className="sezione">
<summary><h2>Foto del frigo</h2></summary>
      <div className="scheda" aria-label="Chiave Gemini">
        <p style={{ marginTop: 0 }}>{descrizione}</p>
        {amministratore ? (
          <>
            <p className="tenue">
              Crea una chiave gratuita su aistudio.google.com («Get API key», con un account Google maggiorenne) e incollala qui. Dopo il salvataggio nessuno la può
              rileggere, nemmeno tu: la usa solo {dove === 'locale' ? 'questo telefono' : 'il server'} per leggere le foto. Consiglio: attiva la fatturazione sul progetto della chiave; con qualche foto al
              giorno si spendono pochi centesimi al mese.
            </p>
            <label className="campo">
              <span>{stato?.propria ? 'Chiave Gemini della famiglia (già inserita: per cambiarla incolla la nuova)' : 'Chiave Gemini della famiglia'}</span>
              <input
                className="dato"
                type="password"
                autoComplete="off"
                value={nuova}
                onChange={(e) => setNuova(e.target.value)}
                placeholder={stato?.propria ? `✅ ${'*'.repeat(24)}${stato.finale ?? ''}` : 'Incolla qui la chiave'}
              />
            </label>
            <div className="riga" style={{ flexWrap: 'wrap' }}>
              <button className="bottone primario" disabled={attendi || !nuova.trim()} onClick={() => void salva(nuova)}>
                Salva la chiave
              </button>
              {stato?.propria && (
                <button className="bottone" disabled={attendi} onClick={() => void salva('')}>
                  Togli la chiave
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="tenue">La chiave la inserisce chi amministra la famiglia.</p>
        )}
        {errore && (
          <div className="avviso errore" role="alert" style={{ marginTop: 10 }}>
            {errore}
          </div>
        )}
      </div>
      </details>
    </>
  );
}

/**
 * L'informativa e l'eliminazione del proprio account: prima si mostra cosa succede (famiglie che spariscono e
 * famiglie da cui si esce), poi si conferma scrivendo ELIMINA.
 */
function PrivacyEAccount({ dimentica }: { dimentica: () => Promise<void> }) {
  const { utenteId } = useFamiglia();
  const [leggi, setLeggi] = useState(false);
  const [locali, setLocali] = useState<{ famiglia_id: string; nome: string }[]>([]);
  const [anteprima, setAnteprima] = useState<AnteprimaEliminazione | null>(null);
  const [scritto, setScritto] = useState('');
  const [attendi, setAttendi] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  async function prepara() {
    setErrore(null);
    try {
      setAnteprima(await anteprimaEliminazione());
      setLocali(await famiglieLocali(utenteId).catch(() => []));
    } catch {
      setErrore('Serve la connessione per eliminare l’account.');
    }
  }

  async function elimina() {
    if (!anteprima) return;
    setAttendi(true);
    setErrore(null);
    try {
      const esito = await eliminaMioAccount(anteprima);
      if (esito.esito === 'applicato') {
        // Anche le famiglie tenute solo su questo telefono.
        await cancellaLocale(utenteId);
        return await dimentica();
      }
      setErrore(spiegaMotivo(esito.dettaglio.motivo));
    } catch {
      setErrore('Serve la connessione per eliminare l’account. Riprova appena sei online.');
    }
    setAttendi(false);
  }

  return (
    <>
      <details className="sezione">
<summary><h2>Privacy</h2></summary>
      <div className="scheda" aria-label="Privacy e account">
        <button className="bottone pieno" onClick={() => setLeggi(true)}>
          Come trattiamo i tuoi dati
        </button>
        {!anteprima ? (
          <button className="bottone pieno pericolo" style={{ marginTop: 10 }} onClick={() => void prepara()}>
            Elimina il mio account
          </button>
        ) : (
          <div className="avviso errore" style={{ marginTop: 10 }}>
            {anteprima.cancellate.length > 0 && (
              <p>
                Si cancellano per sempre, con tutti i loro dati: <strong>{anteprima.cancellate.map((f) => f.nome).join(', ')}</strong>. Se vuoi tenerne una copia,
                esportala prima.
              </p>
            )}
            {locali.length > 0 && (
              <p>
                Da questo telefono si cancellano anche: <strong>{locali.map((f) => f.nome).join(', ')}</strong>.
              </p>
            )}
            {anteprima.lasciate.length > 0 && (
              <p>
                Esci da <strong>{anteprima.lasciate.map((f) => f.nome).join(', ')}</strong>: la famiglia continua per gli altri, che tengono la tua scheda (senza il
                tuo account) finché non la tolgono.
              </p>
            )}
            <p>Il tuo accesso con Google viene cancellato. Non si torna indietro.</p>
            <label className="campo">
              <span>Scrivi ELIMINA per confermare</span>
              <input value={scritto} onChange={(e) => setScritto(e.target.value)} autoComplete="off" />
            </label>
            <div className="riga" style={{ flexWrap: 'wrap' }}>
              <button className="bottone primario pericolo" disabled={scritto.trim() !== 'ELIMINA' || attendi} onClick={() => void elimina()}>
                {attendi ? 'Elimino…' : 'Elimina il mio account'}
              </button>
              <button className="bottone" onClick={() => setAnteprima(null)}>
                Annulla
              </button>
            </div>
          </div>
        )}
        {errore && <div className="avviso errore">{errore}</div>}
      </div>
      </details>
      {leggi && (
        <Foglio titolo="Privacy" chiudi={() => setLeggi(false)}>
          <TestoPrivacy />
        </Foglio>
      )}
    </>
  );
}

/** Per una famiglia sul telefono: collegare il proprio Google Drive per la copia automatica, vederne lo stato, scollegarlo. */
function CopiaSulDrive({ nome }: { nome: string }) {
  const { famiglia, trasporto } = useFamiglia();
  const stato = useStatoCopia(famiglia);
  const [spiega, setSpiega] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  async function collega() {
    setSpiega(false);
    setErrore(null);
    try {
      await collegaDrive(true);
      scriviCollegamento(famiglia, leggiCollegamento(famiglia) ?? {});
    } catch (e) {
      setErrore(spiegaErroreDrive(e));
    }
  }

  async function salvaOra() {
    setErrore(null);
    try {
      if (!tokenValido()) await collegaDrive(false);
    } catch (e) {
      return setErrore(spiegaErroreDrive(e));
    }
    await salvaSulDrive({ famiglia, nome, trasporto });
  }

  async function scollega() {
    if (!window.confirm('Scollegare il Drive? La cartella Mastercook e la copia restano nel tuo Drive: se vuoi le cancelli da lì.')) return;
    scriviCollegamento(famiglia, null);
    await scollegaDrive();
  }

  const descrizione = !stato
    ? 'La famiglia è solo su questo telefono. Collega il tuo Google Drive per avere una copia automatica e ritrovarla su un altro telefono.'
    : stato.tipo === 'aggiornata'
      ? `Copia aggiornata alle ${new Date(stato.il).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}, nella cartella Mastercook del tuo Drive.`
      : stato.tipo === 'in_corso'
        ? 'Salvo la copia sul Drive…'
        : stato.tipo === 'serve_permesso'
          ? 'Google chiede di confermare per aggiornare la copia.'
          : stato.tipo === 'conflitto'
            ? 'Sul Drive c’è una copia più recente fatta da un altro dispositivo: scegli quale tenere nell’avviso in alto.'
            : stato.tipo === 'errore'
              ? stato.testo
              : 'La copia si aggiorna da sola dopo ogni modifica.';

  return (
    <>
      <details className="sezione">
<summary><h2>Google Drive</h2></summary>
      <div className="scheda" aria-label="Copia sul Google Drive">
        <p style={{ marginTop: 0 }}>{descrizione}</p>
        {stato ? (
          <>
            <p className="tenue">Mastercook usa solo la sua cartella: non vede né tocca gli altri file del tuo Drive.</p>
            <div className="riga" style={{ flexWrap: 'wrap' }}>
              <button className="bottone primario" disabled={stato.tipo === 'in_corso'} onClick={() => void salvaOra()}>
                Salva ora sul Drive
              </button>
              <button className="bottone" onClick={() => void scollega()}>
                Scollega il Drive
              </button>
            </div>
          </>
        ) : (
          <button className="bottone primario pieno" onClick={() => setSpiega(true)}>
            Collega il mio Google Drive
          </button>
        )}
        {errore && (
          <div className="avviso errore" role="alert" style={{ marginTop: 10 }}>
            {errore}
          </div>
        )}
      </div>
      </details>
      {spiega && <SpiegazioneDrive continua={() => void collega()} chiudi={() => setSpiega(false)} />}
    </>
  );
}

const TEMI: { id: Tema; nome: string }[] = [
  { id: 'automatico', nome: 'Automatico' },
  { id: 'chiaro', nome: 'Chiaro' },
  { id: 'scuro', nome: 'Scuro' },
];

/** Chiaro, scuro o come il telefono: vale solo per questo dispositivo. */
function SceltaTema() {
  const [tema, setTema] = useState<Tema>(leggiTema);
  return (
    <div style={{ marginBottom: 14 }}>
      <p style={{ marginTop: 0, marginBottom: 6 }}>Aspetto</p>
      <div className="scelte" role="group" aria-label="Aspetto dell’app">
        {TEMI.map((t) => (
          <button
            key={t.id}
            className="bottone"
            aria-pressed={tema === t.id}
            onClick={() => {
              scegliTema(t.id);
              setTema(t.id);
            }}
          >
            {t.nome}
          </button>
        ))}
      </div>
      <p className="tenue" style={{ marginBottom: 0 }}>
        {tema === 'automatico' ? 'Segue l’impostazione del telefono.' : 'Vale solo su questo dispositivo.'}
      </p>
    </div>
  );
}

/** Per un tablet fisso in cucina: riparte sempre in Modalità schermo (sola lettura), qualunque fosse lo stato lasciato dall'ultima volta. */
function SchermoAllAvvio() {
  const [attivo, setAttivo] = useState(apriSempreInModalitaSchermo);
  return (
    <div style={{ marginBottom: 14 }}>
      <label className="riga" style={{ margin: '8px 0' }}>
        <input
          type="checkbox"
          checked={attivo}
          onChange={(e) => {
            impostaApriSempreInModalitaSchermo(e.target.checked);
            setAttivo(e.target.checked);
          }}
        />
        <span>📺 Apri sempre in Modalità schermo all’avvio</span>
      </label>
      <p className="tenue" style={{ marginBottom: 0 }}>
        Per un tablet fisso in cucina: a ogni avvio riparte sulla settimana a tutto schermo, in sola lettura. Vale solo su questo dispositivo.
      </p>
    </div>
  );
}

function dataVersione(): string {
  const d = COSTRUITA_IL ? new Date(COSTRUITA_IL) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

const ESITI: Record<Exclude<EsitoAggiornamento, 'aggiornata'>, string> = {
  gia_ultima: 'Hai già l’ultima versione.',
  senza_rete: 'Senza rete non posso controllare: riprova quando sei connesso.',
};

/** Scarica subito la versione nuova, senza dover chiudere e riaprire l'app. */
function Aggiornamento() {
  const [cerco, setCerco] = useState(false);
  const [esito, setEsito] = useState<string | null>(null);
  const data = dataVersione();

  async function aggiorna() {
    setCerco(true);
    setEsito(null);
    try {
      const e = await cercaAggiornamento();
      if (e !== 'aggiornata') setEsito(ESITI[e]);
    } catch {
      setEsito('Non sono riuscito a controllare: chiudi e riapri l’app.');
    } finally {
      setCerco(false);
    }
  }

  return (
    <div style={{ marginBottom: 14 }}>
      <p className="tenue" style={{ marginTop: 0, marginBottom: 6 }}>
        Versione dell’app {VERSIONE_PACCHETTO || VERSIONE_APP}
        {data && ` · del ${data}`}
      </p>
      <button className="bottone pieno" onClick={aggiorna} disabled={cerco}>
        {cerco ? 'Cerco la versione nuova…' : '🔄 Aggiorna l’app'}
      </button>
      {esito && (
        <p className="tenue" role="status" style={{ marginBottom: 0 }}>
          {esito}
        </p>
      )}
    </div>
  );
}
