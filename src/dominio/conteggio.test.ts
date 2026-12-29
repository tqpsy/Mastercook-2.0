import { describe, expect, it } from 'vitest';
import catalogo from '../catalogo/catalogo.json';
import type { Catalogo } from '../catalogo/tipi';
import { ECCEZIONI_MODO, MODO_PER_GRUPPO, type ModoConteggio, esitiDiUso, modiCorrettiDa, modoDiConteggio, suggerisciCambioModo } from './conteggio';

const c = catalogo as Catalogo;
const per = (id: string) => modoDiConteggio(c.ingredienti.find((i) => i.id === id)!);

describe('come si conta ogni prodotto del catalogo', () => {
  it('ogni ingrediente del catalogo ha un modo', () => {
    const senza = c.ingredienti.filter((i) => modoDiConteggio(i) === null).map((i) => i.id);
    expect(senza).toEqual([]);
  });

  it('ogni gruppo del catalogo è nella tabella, e ogni voce della tabella esiste nel catalogo', () => {
    const gruppi = new Set(c.ingredienti.map((i) => `${i.reparto}|${i.sottocategoria}`));
    expect([...gruppi].filter((g) => !(g in MODO_PER_GRUPPO))).toEqual([]);
    expect(Object.keys(MODO_PER_GRUPPO).filter((g) => !gruppi.has(g))).toEqual([]);
    const ids = new Set(c.ingredienti.map((i) => i.id));
    expect(Object.keys(ECCEZIONI_MODO).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('un’eccezione serve solo se è diversa dal gruppo', () => {
    for (const i of c.ingredienti) {
      const eccezione = ECCEZIONI_MODO[i.id];
      if (eccezione) expect(eccezione, i.id).not.toBe(MODO_PER_GRUPPO[`${i.reparto}|${i.sottocategoria}`]);
    }
  });

  it('i totali del catalogo', () => {
    const conta = { pezzi: 0, confezione: 0 };
    for (const i of c.ingredienti) conta[modoDiConteggio(i)!]++;
    expect(conta).toEqual({ pezzi: 155, confezione: 268 });
  });

  it('i casi di cui abbiamo parlato', () => {
    const attesi: Record<string, ModoConteggio> = {
      'ing:mozzarella': 'pezzi',
      'ing:mozzarella_bufala': 'pezzi',
      'ing:burrata': 'pezzi',
      'ing:ricotta': 'confezione',
      'ing:mascarpone': 'confezione',
      'ing:uova': 'pezzi',
      'ing:penne': 'confezione',
      'ing:passata': 'confezione',
      'ing:pelati': 'confezione',
      'ing:olio_evo': 'confezione',
      'ing:sale': 'confezione',
      'ing:latte': 'pezzi',
      'ing:ceci': 'confezione',
      'ing:tonno_scatola': 'pezzi',
      'ing:parmigiano': 'confezione',
      'ing:patata': 'pezzi',
      'ing:cozze': 'confezione',
      'ing:gamberi': 'confezione',
      'ing:cavolfiore': 'pezzi',
      'ing:verza': 'confezione',
      'ing:pancarre': 'confezione',
    };
    for (const [id, modo] of Object.entries(attesi)) expect(per(id), id).toBe(modo);
  });

  it('un ingrediente della famiglia senza gruppo: se si conta per natura è a pezzi, altrimenti non si sa', () => {
    expect(modoDiConteggio({ id: 'fam:x', dimensione: 'pezzi' })).toBe('pezzi');
    expect(modoDiConteggio({ id: 'fam:y', dimensione: 'massa' })).toBeNull();
    expect(modoDiConteggio({ id: 'fam:z', reparto: 'pasta_riso', sottocategoria: 'Pasta secca', dimensione: 'massa' })).toBe('confezione');
    // un gruppo che non conosciamo non inventa niente
    expect(modoDiConteggio({ id: 'fam:w', reparto: 'boh', sottocategoria: 'boh', dimensione: 'volume' })).toBeNull();
  });
});

describe('se l’app sbaglia il modo, lo propone cambiato dopo due volte', () => {
  it('a confezione «finita» subito dopo l’uso, due volte di fila: propone a pezzi', () => {
    expect(suggerisciCambioModo('confezione', ['finita_subito', 'finita_subito'])).toBe('pezzi');
    expect(suggerisciCambioModo('confezione', ['altro', 'finita_subito', 'finita_subito'])).toBe('pezzi');
  });
  it('una volta sola, o interrotta da un altro esito, non basta', () => {
    expect(suggerisciCambioModo('confezione', ['finita_subito'])).toBeNull();
    expect(suggerisciCambioModo('confezione', ['finita_subito', 'altro'])).toBeNull();
    expect(suggerisciCambioModo('confezione', [])).toBeNull();
  });
  it('a pezzi con un resto ogni volta: propone a confezione', () => {
    expect(suggerisciCambioModo('pezzi', ['resto_parziale', 'resto_parziale'])).toBe('confezione');
  });
  it('un segnale che non smentisce il modo attuale non propone niente', () => {
    expect(suggerisciCambioModo('pezzi', ['finita_subito', 'finita_subito'])).toBeNull();
    expect(suggerisciCambioModo('confezione', ['resto_parziale', 'resto_parziale'])).toBeNull();
  });
});

describe('scelta della famiglia («Come la conti?»)', () => {
  const pasta = { id: 'ing:spaghetti', reparto: 'pasta_riso', sottocategoria: 'Pasta secca', dimensione: 'massa' as const };
  it('batte il modo del catalogo e si legge dalle impostazioni, ignorando i valori strani', () => {
    const scelti = modiCorrettiDa({ modi_conteggio: { 'ing:spaghetti': 'pezzi', 'ing:x': 'a_occhio', 'ing:y': 3 } });
    expect([...scelti.entries()]).toEqual([['ing:spaghetti', 'pezzi']]);
    expect(modoDiConteggio(pasta, scelti)).toBe('pezzi');
    expect(modoDiConteggio(pasta)).toBe('confezione');
  });
});

describe('come è finita una confezione', () => {
  const m = (lotto_id: string, variazione: number, nota: string | null, creato_il: string, causale = 'consumo') => ({ lotto_id, causale, variazione, nota, creato_il });
  it('«Finita» a mano subito dopo un pasto è finita_subito; il resto no', () => {
    const esiti = esitiDiUso([
      m('a', 500, null, '2026-12-01', 'carico'),
      m('a', -300, 'Pasto del 02/12', '2026-12-02'),
      m('a', -200, null, '2026-12-02T20'),
      m('b', 500, null, '2026-12-03', 'carico'),
      m('b', -500, 'Pasto del 04/12', '2026-12-04'),
      m('c', 500, null, '2026-12-05', 'carico'),
      m('c', -100, 'Pasto del 06/12', '2026-12-06'),
    ]);
    // a: finita a mano dopo il pasto; b: finita dal pasto stesso; c: ancora in casa (non conta).
    expect(esiti).toEqual(['finita_subito', 'altro']);
  });
  it('due «finita subito» di fila fanno proporre i pezzi', () => {
    const una = (id: string, giorno: string) => [m(id, 500, null, `${giorno}`, 'carico'), m(id, -300, 'Pasto del 01/12', `${giorno}T1`), m(id, -200, null, `${giorno}T2`)];
    expect(suggerisciCambioModo('confezione', esitiDiUso([...una('a', '2026-12-01'), ...una('b', '2026-12-08')]))).toBe('pezzi');
  });
});
