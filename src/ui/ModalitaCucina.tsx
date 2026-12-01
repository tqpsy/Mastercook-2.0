import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { type DaServire, ingredientiNelTesto, minutiNelTesto } from '../dominio/cucina';
import { aggiungiPasso, togliPasso } from './indietro';
import { Icona } from './Icona';
import { avviaSveglia, sbloccaAudio } from './sveglia';

type StatoSchermo = 'acceso' | 'non_disponibile' | 'in_attesa';

/** Tiene lo schermo acceso finché la modalità cucina è aperta, dove il telefono lo permette. */
function useSchermoAcceso(): StatoSchermo {
  const [stato, setStato] = useState<StatoSchermo>(() => ('wakeLock' in navigator ? 'in_attesa' : 'non_disponibile'));
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let blocco: WakeLockSentinel | null = null;
    let attivo = true;
    const chiedi = async () => {
      try {
        blocco = await navigator.wakeLock.request('screen');
        if (!attivo) return void blocco.release();
        setStato('acceso');
        blocco.addEventListener('release', () => attivo && setStato('in_attesa'));
      } catch {
        if (attivo) setStato('non_disponibile');
      }
    };
    // Tornando all'app il telefono toglie il blocco: lo si richiede.
    const visibile = () => document.visibilityState === 'visible' && void chiedi();
    void chiedi();
    document.addEventListener('visibilitychange', visibile);
    return () => {
      attivo = false;
      document.removeEventListener('visibilitychange', visibile);
      void blocco?.release().catch(() => {});
    };
  }, []);
  return stato;
}

/** Un timer avviato in un passaggio: resta acceso anche passando ai passaggi dopo o tornando indietro. */
interface TimerAttivo {
  id: number;
  /** Il passaggio che l'ha avviato: un passaggio ha al massimo un timer, per evitare doppioni. */
  passo: number;
  minuti: number;
  /** Quando scade, in esecuzione; null se in pausa. */
  fine: number | null;
  /** Quanto resta, in pausa; null se in esecuzione. */
  restanteMs: number | null;
}

/**
 * Un timer in corso, in pausa o scaduto, sempre visibile finché non si conferma di fermarlo. Toccare
 * la pausa non chiede conferma (si riprende subito con play); solo la X chiede, così un tocco per
 * sbaglio non perde il tempo rimasto. Il timer resta bloccato: per toglierlo ci vuole sempre la conferma.
 */
function TimerCard({ t, pausa, riprendi, chiediStop, chiudiScaduto }: { t: TimerAttivo; pausa: () => void; riprendi: () => void; chiediStop: () => void; chiudiScaduto: () => void }) {
  const inPausa = t.fine === null;
  const [adesso, setAdesso] = useState(() => Date.now());
  useEffect(() => {
    if (inPausa) return;
    const id = setInterval(() => setAdesso(Date.now()), 250);
    return () => clearInterval(id);
  }, [inPausa]);
  const resto = inPausa ? Math.ceil((t.restanteMs ?? 0) / 1000) : Math.max(0, Math.ceil((t.fine! - adesso) / 1000));
  const scaduto = resto === 0 && !inPausa;
  useEffect(() => {
    if (!scaduto) return;
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    return avviaSveglia();
  }, [scaduto]);
  const mm = String(Math.floor(resto / 60)).padStart(2, '0');
  const ss = String(resto % 60).padStart(2, '0');
  return (
    <div className={`cucina-timer-card ${scaduto ? 'finito' : inPausa ? 'in-pausa' : 'in-corso'}`}>
      <span className="cucina-timer-testo" role="timer" aria-live={scaduto ? 'assertive' : 'off'}>
        {scaduto ? '⏰ Tempo!' : `⏱ ${mm}:${ss}`}
      </span>
      {scaduto ? (
        <button className="cucina-timer-azione" onClick={chiudiScaduto} aria-label="Chiudi il timer scaduto">
          ✕
        </button>
      ) : (
        <>
          <button className="cucina-timer-azione" onClick={inPausa ? riprendi : pausa} aria-label={inPausa ? 'Riprendi il timer' : 'Metti in pausa il timer'}>
            {inPausa ? '▶' : '⏸'}
          </button>
          <button className="cucina-timer-azione" onClick={chiediStop} aria-label="Ferma il timer (chiede conferma)">
            ✕
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Modalità cucina: un passaggio per volta, a tutto schermo e sempre scura, con testi e tasti grandi
 * (si usa con le mani sporche), ciò che serve per quel passaggio, un timer se il passaggio dice i minuti
 * e lo schermo che resta acceso. Indietro del telefono la chiude.
 */
export function ModalitaCucina({
  titolo,
  passi,
  ingredienti,
  chiudi,
  fine,
}: {
  titolo: string;
  passi: string[];
  ingredienti: DaServire[];
  chiudi: () => void;
  /** «Fine» all'ultimo passaggio (se manca, chiude e basta). */
  fine?: () => void;
}) {
  const [n, setN] = useState(0);
  const [timers, setTimers] = useState<TimerAttivo[]>([]);
  const schermo = useSchermoAcceso();
  const ultimo = n === passi.length - 1;
  const avanti = useCallback(() => (ultimo ? (fine ?? chiudi)() : setN((x) => x + 1)), [ultimo, chiudi, fine]);
  const indietro = useCallback(() => setN((x) => Math.max(0, x - 1)), []);

  useEffect(() => {
    const id = aggiungiPasso(chiudi);
    document.documentElement.classList.add('foglio-aperto');
    return () => {
      togliPasso(id);
      document.documentElement.classList.remove('foglio-aperto');
    };
  }, [chiudi]);
  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') avanti();
      else if (e.key === 'ArrowLeft') indietro();
      else if (e.key === 'Escape') chiudi();
    };
    window.addEventListener('keydown', tasto);
    return () => window.removeEventListener('keydown', tasto);
  }, [avanti, indietro, chiudi]);

  const testo = passi[n] ?? '';
  const servono = ingredientiNelTesto(testo, ingredienti);
  const minuti = minutiNelTesto(testo);
  const haGiaTimer = timers.some((t) => t.passo === n);

  const avviaTimer = useCallback(() => {
    if (!minuti) return;
    sbloccaAudio();
    setTimers((ts) => [...ts, { id: Date.now() + Math.random(), passo: n, minuti, fine: Date.now() + minuti * 60_000, restanteMs: null }]);
  }, [minuti, n]);
  const pausaTimer = useCallback(
    (id: number) => setTimers((ts) => ts.map((t) => (t.id === id && t.fine !== null ? { ...t, restanteMs: Math.max(0, t.fine - Date.now()), fine: null } : t))),
    [],
  );
  const riprendiTimer = useCallback(
    (id: number) => setTimers((ts) => ts.map((t) => (t.id === id && t.restanteMs !== null ? { ...t, fine: Date.now() + t.restanteMs, restanteMs: null } : t))),
    [],
  );
  const rimuoviTimer = useCallback((id: number) => setTimers((ts) => ts.filter((t) => t.id !== id)), []);
  const chiediStopTimer = useCallback(
    (t: TimerAttivo) => {
      if (window.confirm(`Fermare il timer da ${t.minuti} ${t.minuti === 1 ? 'minuto' : 'minuti'}? Il tempo rimasto andrà perso.`)) rimuoviTimer(t.id);
    },
    [rimuoviTimer],
  );

  return createPortal(
    <div className="modalita-cucina" role="dialog" aria-modal="true" aria-label={`Modalità cucina: ${titolo}`}>
      <div className="riga cucina-testa">
        <button className="cucina-chiudi" aria-label="Chiudi la modalità cucina" onClick={chiudi}>
          ✕
        </button>
        <strong className="cresce">{titolo}</strong>
        <span className="cucina-schermo">
          {schermo === 'acceso' ? (
            <>
              <Icona nome="oggi" grandezza={18} /> Schermo acceso
            </>
          ) : schermo === 'non_disponibile' ? (
            'Lo schermo può spegnersi'
          ) : null}
        </span>
      </div>
      <div className="cucina-progresso" aria-hidden>
        {passi.map((_, i) => (
          <span key={i} className={i < n ? 'fatto' : i === n ? 'ora' : undefined} />
        ))}
      </div>
      <p className="cucina-numero">
        Passaggio {n + 1} di {passi.length}
      </p>
      <p className="cucina-passo" aria-live="polite">
        {testo}
      </p>
      {servono.length > 0 && (
        <div className="cucina-serve">
          <span className="tenue">Ti serve</span>
          <ul>
            {servono.map((i) => (
              <li key={i.nome}>
                {i.nome} {i.quantita}
              </li>
            ))}
          </ul>
        </div>
      )}
      {timers.length > 0 && (
        <div className="cucina-timer-lista">
          {timers.map((t) => (
            <TimerCard
              key={t.id}
              t={t}
              pausa={() => pausaTimer(t.id)}
              riprendi={() => riprendiTimer(t.id)}
              chiediStop={() => chiediStopTimer(t)}
              chiudiScaduto={() => rimuoviTimer(t.id)}
            />
          ))}
        </div>
      )}
      {minuti && !haGiaTimer && (
        <button className="cucina-timer" onClick={avviaTimer}>
          ⏱ Timer {minuti} {minuti === 1 ? 'minuto' : 'minuti'}
        </button>
      )}
      <div className="cucina-comandi">
        <button className="cucina-indietro" onClick={indietro} disabled={n === 0}>
          <Icona nome="indietro" grandezza={28} /> Indietro
        </button>
        <button className="cucina-avanti" onClick={avanti}>
          {ultimo ? 'Fine' : 'Avanti'} {!ultimo && <Icona nome="avanti" grandezza={28} />}
        </button>
      </div>
    </div>,
    document.body,
  );
}
