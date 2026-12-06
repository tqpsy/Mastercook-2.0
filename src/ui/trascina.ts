/**
 * Riordina un elenco trascinando una riga con il dito o il mouse: si preme la maniglia e si sposta su o
 * giù, le righe vicine si spostano per far posto; l'ordine nuovo si applica solo al rilascio, così
 * l'elenco sotto non cambia (e non "salta") mentre si trascina. Con la tastiera, le freccette sulla
 * maniglia spostano la riga di una posizione subito.
 */
import { useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

interface Trascinamento {
  partenza: number;
  avvioY: number;
  offsetY: number;
  attuale: number;
  /** Altezza di ogni riga, misurata all'inizio del trascinamento (non cambia finché si trascina). */
  alte: number[];
}

/** Quante righe ha superato il dito, a partire da `partenza`, in base a quanto si è spostato in verticale. */
function trovaAttuale(partenza: number, offsetY: number, alte: number[]): number {
  let attuale = partenza;
  let acc = 0;
  if (offsetY > 0) {
    for (let k = partenza + 1; k < alte.length; k++) {
      acc += alte[k];
      if (offsetY > acc - alte[k] / 2) attuale = k;
      else break;
    }
  } else if (offsetY < 0) {
    for (let k = partenza - 1; k >= 0; k--) {
      acc += alte[k];
      if (-offsetY > acc - alte[k] / 2) attuale = k;
      else break;
    }
  }
  return attuale;
}

export function useTrascinaOrdina<T>(elementi: T[], cambia: (nuovi: T[]) => void) {
  const righe = useRef(new Map<number, HTMLElement>());
  const corso = useRef<Trascinamento | null>(null);
  const [stato, setStato] = useState<Trascinamento | null>(null);

  function sposta(da: number, a: number) {
    if (a < 0 || a >= elementi.length || da === a) return;
    const nuovi = [...elementi];
    const [x] = nuovi.splice(da, 1);
    nuovi.splice(a, 0, x);
    cambia(nuovi);
  }

  function inizia(i: number, e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const alte = elementi.map((_, k) => righe.current.get(k)?.offsetHeight ?? 0);
    const t: Trascinamento = { partenza: i, avvioY: e.clientY, offsetY: 0, attuale: i, alte };
    corso.current = t;
    setStato(t);
  }

  function muovi(e: ReactPointerEvent<HTMLButtonElement>) {
    const c = corso.current;
    if (!c) return;
    const offsetY = e.clientY - c.avvioY;
    const t = { ...c, offsetY, attuale: trovaAttuale(c.partenza, offsetY, c.alte) };
    corso.current = t;
    setStato(t);
  }

  function fine() {
    const c = corso.current;
    corso.current = null;
    setStato(null);
    if (c && c.attuale !== c.partenza) sposta(c.partenza, c.attuale);
  }

  return {
    /** Props da passare alla maniglia (un bottone con l'icona "trascina"): trascinamento e tasto freccia. */
    maniglia(i: number, nome: string) {
      return {
        'aria-label': `Sposta ${nome}`,
        title: 'Trascina per cambiare l’ordine, o usa le freccette',
        onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => inizia(i, e),
        onPointerMove: muovi,
        onPointerUp: fine,
        onPointerCancel: fine,
        onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          sposta(i, e.key === 'ArrowUp' ? i - 1 : i + 1);
        },
      };
    },
    /** Da passare come `ref` della riga: per misurarne l'altezza quando si inizia a trascinare. */
    registraRiga(i: number) {
      return (el: HTMLElement | null) => {
        if (el) righe.current.set(i, el);
        else righe.current.delete(i);
      };
    },
    /** Lo stile da applicare alla riga `i` mentre si trascina (chi si muove, e chi le fa posto). */
    stileRiga(i: number): CSSProperties | undefined {
      if (!stato) return undefined;
      const { partenza, offsetY, attuale, alte } = stato;
      if (i === partenza) return { transform: `translateY(${offsetY}px)`, transition: 'none' };
      if (attuale > partenza && i > partenza && i <= attuale) return { transform: `translateY(${-alte[partenza]}px)` };
      if (attuale < partenza && i >= attuale && i < partenza) return { transform: `translateY(${alte[partenza]}px)` };
      return undefined;
    },
    /** La classe da aggiungere alla riga trascinata, per farla vedere "alzata" sopra le altre. */
    classeRiga(i: number): string | undefined {
      return stato?.partenza === i ? 'riga-trascinata' : undefined;
    },
  };
}
