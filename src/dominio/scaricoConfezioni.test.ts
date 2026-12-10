import { describe, expect, it } from 'vitest';
import { raggruppa, type LottoContato } from './confezioni';
import { confezioniDaComprare, contaPezzi, pezziDaConsumo, scaricaConfezioni, scaricaPezzi } from './scaricoConfezioni';
import { statoAperta } from './stato';

const lotto = (id: string, quantita: number, x: Partial<LottoContato> = {}): LottoContato => ({
  id,
  ingrediente_id: 'ing:mozzarella',
  nome: null,
  quantita,
  unita: 'g',
  luogo: 'frigo',
  data_limite: '2026-12-20',
  tipo_data: 'scadenza',
  ...x,
});

describe('a pezzi: si tolgono pezzi interi, per eccesso', () => {
  it('250 g da pezzi da 125 g sono 2 pezzi; 60 g ne tolgono 1; 130 g è ancora 1', () => {
    expect(pezziDaConsumo(250, 125)).toBe(2);
    expect(pezziDaConsumo(125, 125)).toBe(1);
    expect(pezziDaConsumo(60, 125)).toBe(1);
    expect(pezziDaConsumo(130, 125)).toBe(1);
    expect(pezziDaConsumo(140, 125)).toBe(2);
    expect(pezziDaConsumo(375, 125)).toBe(3);
  });

  it('niente da togliere se non si usa nulla o il pezzo non è noto', () => {
    expect(pezziDaConsumo(0, 125)).toBe(0);
    expect(pezziDaConsumo(100, 0)).toBe(0);
    expect(pezziDaConsumo(-5, 125)).toBe(0);
  });

  it('due mozzarelle da 125 g, la ricetta ne usa 125 g: ne resta una', () => {
    const lotti = [lotto('a', 250, { confezione: 125 })];
    const e = scaricaPezzi(lotti, 125);
    expect(e.pezzi).toBe(1);
    expect(e.prese).toEqual([{ lotto_id: 'a', quantita: 125 }]);
    expect(e.mancante).toBe(0);
    expect(contaPezzi([{ quantita: 125, confezione: 125 }])).toBe(1);
  });

  it('prima i lotti che scadono prima', () => {
    const lotti = [lotto('tardi', 125, { confezione: 125, data_limite: '2026-12-30' }), lotto('presto', 125, { confezione: 125, data_limite: '2026-12-15' })];
    expect(scaricaPezzi(lotti, 125).prese).toEqual([{ lotto_id: 'presto', quantita: 125 }]);
    expect(scaricaPezzi(lotti, 250).prese).toEqual([
      { lotto_id: 'presto', quantita: 125 },
      { lotto_id: 'tardi', quantita: 125 },
    ]);
  });

  it('se in casa ce ne sono meno di quanti servono, dice quanto manca', () => {
    const e = scaricaPezzi([lotto('a', 125, { confezione: 125 })], 375);
    expect(e.pezzi).toBe(1);
    expect(e.mancante).toBe(250);
    expect(scaricaPezzi([], 200)).toEqual({ prese: [], pezzi: 0, mancante: 200 });
  });

  it('un pezzo iniziato conta come un pezzo', () => {
    expect(contaPezzi([{ quantita: 60, confezione: 125 }])).toBe(1);
    expect(contaPezzi([{ quantita: 260, confezione: 125 }])).toBe(3);
    expect(contaPezzi([{ quantita: 0, confezione: 125 }])).toBe(0);
  });

  it('senza il formato un lotto è un pezzo solo', () => {
    const e = scaricaPezzi([lotto('a', 125)], 100);
    expect(e.pezzi).toBe(1);
    expect(e.prese).toEqual([{ lotto_id: 'a', quantita: 125 }]);
  });
});

describe('a confezione: lo stato segue quello che resta', () => {
  const penne = (id: string, q: number, x: Partial<LottoContato> = {}) => lotto(id, q, { ingrediente_id: 'ing:penne', luogo: 'dispensa', confezione: 500, ...x });

  it('apro una pasta da 500 g e ne uso 300: resta aperta, «meno di metà»', () => {
    const [g] = raggruppa([penne('a', 500)]);
    const e = scaricaConfezioni(g, 300);
    expect(e.prese).toEqual([{ lotto_id: 'a', quantita: 300 }]);
    expect(statoAperta({ quantita: 500 - 300, confezione: 500 })).toBe('meno_di_meta');
  });

  it('tre passate da 700 g, la ricetta ne usa 280 g: due chiuse e una al 60 %, «più di metà»', () => {
    const [g] = raggruppa([penne('a', 2100, { ingrediente_id: 'ing:passata', confezione: 700 })]);
    const e = scaricaConfezioni(g, 280);
    const resta = 2100 - e.prese[0].quantita;
    expect(resta).toBe(1820);
    expect(statoAperta({ quantita: resta, confezione: 700 })).toBe('piu_di_meta');
  });

  it('si consuma prima dalla aperta, poi dalle chiuse', () => {
    const [g] = raggruppa([penne('a', 1200)]);
    // due chiuse e 200 g di aperta: servono 300 g → 200 dall'aperta e 100 da una chiusa
    const e = scaricaConfezioni(g, 300);
    expect(e.prese.reduce((t, p) => t + p.quantita, 0)).toBe(300);
    expect(e.mancante).toBe(0);
  });

  it('se non basta dice quanto manca', () => {
    const [g] = raggruppa([penne('a', 200)]);
    expect(scaricaConfezioni(g, 500).mancante).toBe(300);
  });
});

describe('spesa: quante confezioni comprare, per eccesso', () => {
  it('penne: servono 700 g, in casa 200 g aperti: ne serve 1 da 500 g', () => {
    expect(confezioniDaComprare(700, 200, 500)).toBe(1);
  });
  it('se la casa copre tutto non si compra niente', () => {
    expect(confezioniDaComprare(300, 500, 500)).toBe(0);
    expect(confezioniDaComprare(300, 300, 500)).toBe(0);
  });
  it('mozzarella: servono 250 g, ne hai 125: 1 pezzo; ne hai 0: 2 pezzi', () => {
    expect(confezioniDaComprare(250, 125, 125)).toBe(1);
    expect(confezioniDaComprare(250, 0, 125)).toBe(2);
  });
  it('per eccesso, ma un piccolo scarto non fa comprare una confezione in più', () => {
    expect(confezioniDaComprare(1000, 0, 500)).toBe(2);
    expect(confezioniDaComprare(1010, 0, 500)).toBe(2);
    expect(confezioniDaComprare(1100, 0, 500)).toBe(3);
    expect(confezioniDaComprare(10, 0, 500)).toBe(1);
  });
  it('formato non noto: non si può contare', () => {
    expect(confezioniDaComprare(500, 0, 0)).toBe(0);
  });
});
