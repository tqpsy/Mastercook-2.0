import { describe, expect, it } from 'vitest';
import { type CampionaColore, type ElementoTesto, leggiCalendarioPdf } from './raccoltaPdf';

const BIANCO: [number, number, number] = [255, 255, 255];
const VERDE: [number, number, number] = [0, 150, 70];
const MARRONE: [number, number, number] = [190, 118, 80];
const AZZURRO: [number, number, number] = [105, 179, 231];

/** Un «campiona» finto: un colore pieno per ogni rettangolo (riga del calendario o pasticca della legenda), bianco altrove. */
function creaCampiona(rettangoli: { x0: number; x1: number; y0: number; y1: number; colore: [number, number, number] }[]): CampionaColore {
  return (x, y) => rettangoli.find((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1)?.colore ?? BIANCO;
}

/** Le misure vere di un calendario come quello di Carobbio degli Angeli (una lista di giorni per mese, non una griglia). */
const COL_X = [21.76, 98.7]; // luglio, agosto
const RIGA_1_Y = 751.47;
const PASSO_RIGA = 10.08;
const yDelGiorno = (giorno: number) => RIGA_1_Y - (giorno - 1) * PASSO_RIGA;

function testiMese(colX: number, nomeMese: string): ElementoTesto[] {
  const testi: ElementoTesto[] = [{ str: nomeMese, x: colX + 21, y: 764.2 }];
  for (let giorno = 1; giorno <= 31; giorno++) testi.push({ str: String(giorno), x: colX, y: yDelGiorno(giorno) });
  return testi;
}

function legendaTesti(): ElementoTesto[] {
  return [
    { str: 'Organico', x: 493.6, y: 587.0, w: 18.6 },
    { str: 'Vetro/Lattine', x: 493.6, y: 576.9, w: 25.7 },
    { str: 'Carta', x: 493.6, y: 597.1, w: 10.9 },
  ];
}

describe('leggiCalendarioPdf: il calendario letto dai colori veri del PDF, senza Gemini', () => {
  it('null se non trova almeno due mesi', () => {
    const testi = [{ str: '2026', x: 500, y: 800 }, ...testiMese(COL_X[0], 'Luglio')];
    expect(leggiCalendarioPdf(testi, () => BIANCO)).toBeNull();
  });

  it('null se la legenda ha meno di 3 tipi riconosciuti', () => {
    const testi = ['2026'].map((s) => ({ str: s, x: 500, y: 800 }) as ElementoTesto);
    testi.push(...testiMese(COL_X[0], 'Luglio'), ...testiMese(COL_X[1], 'Agosto'), { str: 'Organico', x: 493.6, y: 587, w: 18.6 });
    expect(leggiCalendarioPdf(testi, creaCampiona([{ x0: 515, x1: 535, y0: 585, y1: 589, colore: MARRONE }]))).toBeNull();
  });

  it('legge il mese, il giorno e il tipo di ogni riga colorata', () => {
    const testi = [{ str: '2026', x: 500, y: 800 } as ElementoTesto, ...testiMese(COL_X[0], 'Luglio'), ...testiMese(COL_X[1], 'Agosto'), ...legendaTesti()];
    const campiona = creaCampiona([
      // legenda: le pasticche di colore iniziano subito dopo l'etichetta (x + larghezza + 3)
      { x0: 515, x1: 535, y0: 585, y1: 589, colore: MARRONE }, // Organico
      { x0: 522, x1: 542, y0: 575, y1: 579, colore: VERDE }, // Vetro/Lattine
      { x0: 507, x1: 527, y0: 595, y1: 599, colore: AZZURRO }, // Carta
      // il 3 luglio (organico) e il 10 agosto (vetro) sono colorati; il resto è bianco (nessun tipo quel giorno)
      { x0: 0, x1: 90, y0: yDelGiorno(3) - 3, y1: yDelGiorno(3) + 3, colore: MARRONE },
      { x0: 90, x1: 180, y0: yDelGiorno(10) - 3, y1: yDelGiorno(10) + 3, colore: VERDE },
    ]);
    const giorni = leggiCalendarioPdf(testi, campiona);
    expect(giorni).not.toBeNull();
    expect(giorni!.find((g) => g.data === '2026-07-03')).toEqual({ data: '2026-07-03', tipi: ['organico'] });
    expect(giorni!.find((g) => g.data === '2026-08-10')).toEqual({ data: '2026-08-10', tipi: ['vetro'] });
    expect(giorni!.find((g) => g.data === '2026-07-01')).toEqual({ data: '2026-07-01', tipi: [] });
    expect(giorni).toHaveLength(62); // 31 luglio + 31 agosto
  });

  it('cambia anno quando il mese torna indietro (dicembre poi gennaio)', () => {
    const testi = [
      { str: '2026', x: 500, y: 800 } as ElementoTesto,
      ...testiMese(COL_X[0], 'Dicembre'),
      ...testiMese(COL_X[1], 'Gennaio'),
      ...legendaTesti(),
    ];
    const campiona = creaCampiona([
      { x0: 515, x1: 535, y0: 585, y1: 589, colore: MARRONE },
      { x0: 522, x1: 542, y0: 575, y1: 579, colore: VERDE },
      { x0: 507, x1: 527, y0: 595, y1: 599, colore: AZZURRO },
    ]);
    const giorni = leggiCalendarioPdf(testi, campiona);
    expect(giorni!.some((g) => g.data === '2026-12-01')).toBe(true);
    expect(giorni!.some((g) => g.data === '2027-01-01')).toBe(true);
  });
});
