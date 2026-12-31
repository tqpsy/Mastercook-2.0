import { describe, expect, it } from 'vitest';
import { raggruppa, type LottoContato } from './confezioni';
import { frazioneDaStato, NOME_STATO, quantitaConStato, statiDelGruppo, STATI, statoAperta, statoDaFrazione, type Stato } from './stato';

const lotto = (id: string, quantita: number, x: Partial<LottoContato> = {}): LottoContato => ({
  id,
  ingrediente_id: 'ing:penne',
  nome: null,
  quantita,
  unita: 'g',
  luogo: 'dispensa',
  data_limite: '2027-03-01',
  tipo_data: 'tmc',
  ...x,
});

describe('stato di una confezione aperta', () => {
  it('le fasce: tanto 80–100, più di metà 55–80, metà 45–55, meno di metà 20–45, poco, finita', () => {
    const attesi: [number, Stato][] = [
      [1, 'tanto'],
      [0.8, 'tanto'],
      [0.79, 'piu_di_meta'],
      [0.56, 'piu_di_meta'],
      [0.55, 'meta'],
      [0.5, 'meta'],
      [0.45, 'meta'],
      [0.44, 'meno_di_meta'],
      [0.4, 'meno_di_meta'],
      [0.2, 'meno_di_meta'],
      [0.19, 'poco'],
      [0.05, 'poco'],
      [0.02, 'poco'],
      [0.01, 'finita'],
      [0, 'finita'],
    ];
    for (const [f, stato] of attesi) expect(statoDaFrazione(f), `resta ${f}`).toBe(stato);
  });

  it('una confezione intera o oltre è «tanto»; un valore senza senso è «finita»', () => {
    expect(statoDaFrazione(1.2)).toBe('tanto');
    expect(statoDaFrazione(-1)).toBe('finita');
    expect(statoDaFrazione(Number.NaN)).toBe('finita');
  });

  it('il centro di ogni fascia torna nella sua fascia', () => {
    for (const s of STATI) expect(statoDaFrazione(frazioneDaStato(s.id)), s.id).toBe(s.id);
  });

  it('i nomi sono quelli dell’app', () => {
    expect(STATI.map((s) => s.nome)).toEqual(['Tanto', 'Più di metà', 'Metà', 'Meno di metà', 'Poco', 'Finita']);
    expect(NOME_STATO.meno_di_meta).toBe('Meno di metà');
  });

  it('500 g di pasta, ne usi 300: ne restano 200 (40 %) e la confezione è «meno di metà», non finita', () => {
    expect(statoAperta({ quantita: 200, confezione: 500 })).toBe('meno_di_meta');
    expect(statoAperta({ quantita: 250, confezione: 500 })).toBe('meta');
    expect(statoAperta({ quantita: 100, confezione: 500 })).toBe('meno_di_meta');
    expect(statoAperta({ quantita: 90, confezione: 500 })).toBe('poco');
  });

  it('senza una confezione aperta o senza il formato non c’è uno stato', () => {
    expect(statoAperta({ quantita: 1000, confezione: 500 })).toBeNull(); // due chiuse
    expect(statoAperta({ quantita: 200, confezione: null })).toBeNull(); // non si sa quanto conteneva
  });

  it('due chiuse e una aperta: stati uno per uno, chiuse prima', () => {
    const [g] = raggruppa([lotto('a', 1200, { confezione: 500 })]);
    const stati = statiDelGruppo(g);
    expect(stati.map((s) => [s.aperta, s.stato])).toEqual([
      [false, 'tanto'],
      [false, 'tanto'],
      [true, 'meno_di_meta'],
    ]);
    expect(stati[2].frazione).toBe(0.4);
  });

  it('una confezione aperta senza formato noto non ha stato in proporzione', () => {
    const [g] = raggruppa([lotto('a', 300)]);
    // una sola confezione di cui non si sa quanto conteneva: conta come una confezione intera
    expect(statiDelGruppo(g).map((s) => [s.aperta, s.stato])).toEqual([[false, 'tanto']]);
  });

  it('correggere lo stato porta la quantità al centro della fascia, lasciando le chiuse', () => {
    expect(quantitaConStato({ quantita: 1200, confezione: 500 }, 'meta')).toBe(1250); // 2 chiuse + metà
    expect(quantitaConStato({ quantita: 1200, confezione: 500 }, 'poco')).toBe(1050);
    expect(quantitaConStato({ quantita: 1200, confezione: 500 }, 'finita')).toBe(1000); // la aperta se ne va
    expect(quantitaConStato({ quantita: 1200, confezione: 500 }, 'tanto')).toBe(1450);
    expect(quantitaConStato({ quantita: 200, confezione: null }, 'meta')).toBeNull();
  });

  it('dopo la correzione lo stato è quello scelto', () => {
    for (const s of STATI.filter((x) => x.id !== 'finita')) {
      const q = quantitaConStato({ quantita: 1200, confezione: 500 }, s.id)!;
      expect(statoAperta({ quantita: q, confezione: 500 }), s.id).toBe(s.id);
    }
  });
});
