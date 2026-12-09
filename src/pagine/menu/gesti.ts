/** Menu: schermo largo o stretto e gesti col dito o col mouse (scorrimento, riquadri fino in fondo). */
import { type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject, type TouchEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Tablet e telefono girato: la stessa soglia dei fogli di stile. */
const LARGO = '(min-width: 900px), (orientation: landscape) and (min-width: 560px) and (max-height: 600px)';

export function useLargo() {
  const [largo, setLargo] = useState(() => window.matchMedia(LARGO).matches);
  useEffect(() => {
    const m = window.matchMedia(LARGO);
    const cambia = () => setLargo(m.matches);
    m.addEventListener('change', cambia);
    return () => m.removeEventListener('change', cambia);
  }, []);
  return largo;
}

/** Quanto deve spostarsi il dito, e quanto più di lato che in verticale, perché sia uno scorrimento. */
const SOGLIA_DITO = 50;
/** Quanto vicino al bordo conta come «arrivata»: lo scroll-snap (scroll-padding-left, per l'angolo in alto a
 * sinistra agganciato) ferma il bordo sinistro qualche pixel oltre lo zero, non esattamente a 0. */
const SOGLIA_BORDO = 16;

/** Dove un gesto non deve mai cambiare pagina: campi di testo e fogli aperti (anche se stanno in un portale, gli eventi risalgono). */
const ESCLUSI = 'input, textarea, select, [role="dialog"]';

/**
 * Scorrimento a sinistra o a destra, col dito, col mouse (tasto sinistro premuto e trascinato) e con le frecce della
 * tastiera: `passo(+1)` va avanti, `passo(-1)` indietro. Dentro una zona che scorre già di lato (`.scorre`) si
 * cambia solo quando era già arrivata in fondo. Col mouse, un trascinamento riuscito non fa partire il clic sotto
 * il puntatore e non lascia testo selezionato.
 */
export function useScorrimento(passo: (verso: 1 | -1, bersaglio: Element) => void) {
  const inizio = useRef<{ x: number; y: number; bersaglio: Element; scorre: HTMLElement | null; sx: number } | null>(null);
  const trascinato = useRef(false);

  function parti(x: number, y: number, bersaglio: Element) {
    if (bersaglio.closest(ESCLUSI)) return void (inizio.current = null);
    const scorre = bersaglio.closest<HTMLElement>('.scorre');
    inizio.current = { x, y, bersaglio, scorre, sx: scorre?.scrollLeft ?? 0 };
  }
  /** Chiude il gesto: dice se è stato uno scorrimento (e, se sì, lo esegue). */
  function finisci(x: number, y: number): boolean {
    const i = inizio.current;
    inizio.current = null;
    if (!i) return false;
    const dx = x - i.x;
    if (Math.abs(dx) < SOGLIA_DITO || Math.abs(dx) < Math.abs(y - i.y) * 1.5) return false;
    const verso = dx < 0 ? 1 : -1;
    if (i.scorre) {
      // Prima si scorre la griglia; si cambia solo se all'inizio del gesto era già al bordo.
      const max = i.scorre.scrollWidth - i.scorre.clientWidth;
      if (verso === 1 && i.sx < max - SOGLIA_BORDO) return false;
      if (verso === -1 && i.sx > SOGLIA_BORDO) return false;
    }
    passo(verso, i.bersaglio);
    return true;
  }

  return {
    onTouchStart(e: TouchEvent) {
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t) return void (inizio.current = null);
      parti(t.clientX, t.clientY, e.target as Element);
    },
    onTouchEnd(e: TouchEvent) {
      const t = e.changedTouches[0];
      if (!t) return void (inizio.current = null);
      finisci(t.clientX, t.clientY);
    },
    onTouchCancel() {
      inizio.current = null;
    },
    // Il mouse passa dagli eventi puntatore (dito e penna restano sul tocco, che convive con lo scorrimento nativo).
    onPointerDown(e: PointerEvent) {
      if (e.pointerType !== 'mouse') return;
      trascinato.current = false;
      if (e.button !== 0) return void (inizio.current = null);
      parti(e.clientX, e.clientY, e.target as Element);
    },
    onPointerMove(e: PointerEvent) {
      const i = inizio.current;
      if (e.pointerType !== 'mouse' || !i || !(e.buttons & 1)) return;
      // Trascinando di lato non deve restare testo selezionato.
      if (Math.abs(e.clientX - i.x) > 10) window.getSelection()?.removeAllRanges();
    },
    onPointerUp(e: PointerEvent) {
      if (e.pointerType !== 'mouse') return;
      if (finisci(e.clientX, e.clientY)) {
        trascinato.current = true;
        window.getSelection()?.removeAllRanges();
      }
    },
    onPointerCancel(e: PointerEvent) {
      // Col dito il browser annulla il puntatore appena prende in mano lo scorrimento della pagina, ma il tocco
      // prosegue (touchend arriva lo stesso): azzerare qui farebbe perdere il gesto.
      if (e.pointerType === 'mouse') inizio.current = null;
    },
    /** Dopo un trascinamento col mouse il clic che segue il rilascio non deve toccare ciò che c'è sotto. */
    onClickCapture(e: MouseEvent) {
      if (!trascinato.current) return;
      trascinato.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
    onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const bersaglio = e.target as Element;
      if (bersaglio.closest(ESCLUSI)) return;
      const scorre = bersaglio.closest<HTMLElement>('.scorre');
      const verso = e.key === 'ArrowRight' ? 1 : -1;
      if (scorre) {
        const max = scorre.scrollWidth - scorre.clientWidth;
        if (verso === 1 && scorre.scrollLeft < max - SOGLIA_BORDO) return;
        if (verso === -1 && scorre.scrollLeft > SOGLIA_BORDO) return;
      }
      e.preventDefault();
      passo(verso, bersaglio);
    },
  };
}

/**
 * Allunga un elemento fino in fondo allo schermo (sopra la barra delle schede, lasciando `riserva` px per ciò che
 * sta sotto), così i riquadri usano tutto lo spazio senza far scorrere la pagina. Se lo spazio è poco resta com'è
 * e la pagina scorre; se invece il contenuto è più alto dello spazio disponibile, è l'elemento stesso a scorrere
 * (gli basta un `overflow-y: auto` nel suo stile): così una riga ancorata in cima (per esempio quella dei giorni,
 * con `position: sticky`) resta sempre in vista.
 */
export function useFinoInFondo(ref: RefObject<HTMLElement | null>, riserva: number, attivo: boolean, chiave: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!attivo) {
      el.style.minHeight = '';
      el.style.maxHeight = '';
      return;
    }
    const calcola = () => {
      const barra = document.querySelector('.schede')?.getBoundingClientRect();
      const sotto = barra && barra.top > window.innerHeight / 2 ? window.innerHeight - barra.top : 0;
      const libera = window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - sotto - riserva;
      el.style.minHeight = libera > 220 ? `${Math.floor(libera)}px` : '';
      el.style.maxHeight = libera > 220 ? `${Math.floor(libera)}px` : '';
    };
    calcola();
    window.addEventListener('resize', calcola);
    return () => window.removeEventListener('resize', calcola);
  }, [ref, riserva, attivo, chiave]);
}
