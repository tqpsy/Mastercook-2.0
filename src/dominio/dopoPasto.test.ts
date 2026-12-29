import { describe, expect, it } from 'vitest';
import catalogo from '../catalogo/catalogo.json';
import type { Catalogo } from '../catalogo/tipi';
import { dopoPasto, type LottoPasto } from './dopoPasto';
import { Indice } from './ricette';

const indice = new Indice(catalogo as Catalogo);
const lotto = (id: string, ingrediente_id: string, quantita: number, confezione: number | null, extra: Partial<LottoPasto> = {}): LottoPasto => ({
  id,
  ingrediente_id,
  nome: null,
  quantita,
  unita: 'g',
  luogo: 'dispensa',
  data_limite: null,
  tipo_data: 'sconosciuta',
  confezione,
  ...extra,
});

describe('dopo un pasto', () => {
  it('a confezione: toglie il peso esatto e il livello della aperta scende', () => {
    // Pasta 500 g × 2 (una chiusa, una intera): servono 300 g. Dopo: una chiusa e una aperta con 200 g (meno di metà).
    const { righe } = dopoPasto([{ ingrediente_id: 'ing:pasta', unita: 'g', quantita: 300 }], [lotto('a', 'ing:pasta', 1000, 500)], indice);
    expect(righe[0]).toMatchObject({ modo: 'confezione', usata: 300, mancante: 0 });
    expect(righe[0].prima).toEqual({ tipo: 'confezioni', stati: ['tanto', 'tanto'] });
    expect(righe[0].dopo).toEqual({ tipo: 'confezioni', stati: ['tanto', 'meno_di_meta'] });
  });

  it('a pezzi: si tolgono pezzi interi, per eccesso (mozzarella 125 g, ne servono 100)', () => {
    const { righe } = dopoPasto([{ ingrediente_id: 'ing:mozzarella', unita: 'g', quantita: 100 }], [lotto('m', 'ing:mozzarella', 250, 125)], indice);
    expect(righe[0]).toMatchObject({ modo: 'pezzi', previsto: 100, usata: 125 });
    expect(righe[0].prima).toEqual({ tipo: 'pezzi', n: 2 });
    expect(righe[0].dopo).toEqual({ tipo: 'pezzi', n: 1 });
  });

  it('quello che non c’è in casa è «mancante» e il pasto dopo parte dai lotti già scalati', () => {
    const lotti = [lotto('p', 'ing:pasta', 200, 500)];
    const primo = dopoPasto([{ ingrediente_id: 'ing:pasta', unita: 'g', quantita: 300 }], lotti, indice);
    expect(primo.righe[0]).toMatchObject({ usata: 300, mancante: 100 });
    expect(primo.lottiDopo[0].quantita).toBe(0);
    const secondo = dopoPasto([{ ingrediente_id: 'ing:pasta', unita: 'g', quantita: 100 }], primo.lottiDopo, indice);
    expect(secondo.righe[0]).toMatchObject({ usata: 100, mancante: 100 });
  });

  it('i prodotti a occhio non si scalano e gli avanzi sono fuori', () => {
    const { righe } = dopoPasto(
      [
        { ingrediente_id: 'ing:pasta', unita: 'g', quantita: 100 },
        { ingrediente_id: 'ing:avanzo', unita: 'pz', quantita: 2 },
      ],
      [lotto('o', 'ing:pasta', 2, null, { unita: 'pz', livello: 'tanto' })],
      indice,
    );
    expect(righe).toHaveLength(1);
    expect(righe[0].mancante).toBe(100);
  });
});
