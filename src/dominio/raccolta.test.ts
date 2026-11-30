import { describe, expect, it } from 'vitest';
import { CALENDARIO_VUOTO, type CalendarioRaccolta, derivaRegole, promemoriaRaccolta, raccoltaDa, raccoltaDaGiorniLetti, raccoltaDaLettura, risolviGiorno } from './raccolta';

describe('raccolta differenziata: calendario a regole', () => {
  it('senza impostazioni: calendario vuoto', () => {
    expect(raccoltaDa(undefined)).toEqual(CALENDARIO_VUOTO);
    expect(raccoltaDa({ raccolta: 'lunedì' })).toEqual(CALENDARIO_VUOTO);
  });

  it('regole: solo quelle che hanno senso, con i campi giusti per la loro frequenza', () => {
    const cal = raccoltaDa({
      raccolta: {
        regole: [
          { id: 'r1', tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' },
          { id: 'r2', tipo: 'vetro', giorni: [7], frequenza: 'ogni_settimana' }, // giorno fuori range
          { id: 'r3', tipo: 'umido', giorni: [2], frequenza: 'ogni_settimana' }, // tipo sconosciuto
          { id: 'r4', tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane' }, // manca ogni/ancora
          { id: 'r5', tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-11-02' },
          { id: 'r6', tipo: 'indifferenziato', giorni: [5], frequenza: 'mensile' }, // manca occorrenza
          { id: 'r7', tipo: 'indifferenziato', giorni: [5], frequenza: 'mensile', occorrenza: -1 },
        ],
        eccezioni: [],
        zone: [],
      },
    });
    expect(cal.regole.map((r) => r.id)).toEqual(['r1', 'r5', 'r7']);
    expect(cal.regole[0]).toEqual({ id: 'r1', tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' });
  });

  it('eccezioni: sposta vuole una nuova data, aggiungi vuole almeno un tipo', () => {
    const cal = raccoltaDa({
      raccolta: {
        regole: [],
        eccezioni: [
          { id: 'e1', data: '2026-12-25', azione: 'salta' },
          { id: 'e2', data: '2026-12-26', azione: 'sposta' }, // manca nuovaData
          { id: 'e3', data: '2026-12-26', azione: 'sposta', nuovaData: '2026-12-27', tipi: ['organico'] },
          { id: 'e4', data: '2026-12-31', azione: 'aggiungi' }, // manca tipi
          { id: 'e5', data: '2026-12-31', azione: 'aggiungi', tipi: ['vetro'] },
        ],
        zone: [],
      },
    });
    expect(cal.eccezioni.map((e) => e.id)).toEqual(['e1', 'e3', 'e5']);
  });

  it('zone: solo quelle con id e nome; zonaScelta solo se è una zona vera', () => {
    const base = { regole: [], eccezioni: [], zone: [{ id: 'a', nome: 'Zona A' }, { id: 'b' }] };
    expect(raccoltaDa({ raccolta: { ...base, zonaScelta: 'a' } }).zonaScelta).toBe('a');
    expect(raccoltaDa({ raccolta: { ...base, zonaScelta: 'c' } }).zonaScelta).toBeUndefined();
    expect(raccoltaDa({ raccolta: base }).zone).toEqual([{ id: 'a', nome: 'Zona A' }]);
  });

  const organicoLunGio: CalendarioRaccolta = { regole: [{ id: 'r1', tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' }], eccezioni: [], zone: [] };

  it('ogni_settimana: passa ogni lunedì e giovedì, su qualunque settimana', () => {
    // 2026-11-30 è lunedì, 2026-12-03 è giovedì, 2026-12-01 è martedì.
    expect(risolviGiorno(organicoLunGio, '2026-11-30')).toEqual(['organico']);
    expect(risolviGiorno(organicoLunGio, '2026-12-03')).toEqual(['organico']);
    expect(risolviGiorno(organicoLunGio, '2026-12-01')).toEqual([]);
  });

  it('ogni_n_settimane: settimane alterne rispetto all’ancora, in entrambe le direzioni', () => {
    // Ancora: mercoledì 2 dicembre 2026 (quella settimana passa). Ogni 2 settimane.
    const cal: CalendarioRaccolta = { regole: [{ id: 'r1', tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-12-02' }], eccezioni: [], zone: [] };
    expect(risolviGiorno(cal, '2026-12-02')).toEqual(['carta']); // la settimana dell'ancora
    expect(risolviGiorno(cal, '2026-12-09')).toEqual([]); // la settimana dopo, no
    expect(risolviGiorno(cal, '2026-12-16')).toEqual(['carta']); // due settimane dopo, sì
    expect(risolviGiorno(cal, '2026-11-18')).toEqual(['carta']); // due settimane prima, sì
    expect(risolviGiorno(cal, '2026-11-25')).toEqual([]); // una settimana prima, no
  });

  it('mensile: l’ultimo giorno della settimana scelto nel mese', () => {
    // Novembre 2026: i sabati sono 7, 14, 21, 28. L'ultimo è il 28.
    const cal: CalendarioRaccolta = { regole: [{ id: 'r1', tipo: 'indifferenziato', giorni: [6], frequenza: 'mensile', occorrenza: -1 }], eccezioni: [], zone: [] };
    expect(risolviGiorno(cal, '2026-11-21')).toEqual([]);
    expect(risolviGiorno(cal, '2026-11-28')).toEqual(['indifferenziato']);
    // Dicembre 2026: i sabati sono 5, 12, 19, 26: l'ultimo è il 26.
    expect(risolviGiorno(cal, '2026-12-26')).toEqual(['indifferenziato']);
  });

  it('mensile: la prima occorrenza del giorno nel mese', () => {
    const cal: CalendarioRaccolta = { regole: [{ id: 'r1', tipo: 'plastica', giorni: [2], frequenza: 'mensile', occorrenza: 1 }], eccezioni: [], zone: [] };
    // Novembre 2026: i martedì sono 3, 10, 17, 24. Il primo è il 3.
    expect(risolviGiorno(cal, '2026-11-03')).toEqual(['plastica']);
    expect(risolviGiorno(cal, '2026-11-10')).toEqual([]);
  });

  it('zona: una regola con zona vale solo per chi ha scelto quella zona', () => {
    const cal: CalendarioRaccolta = {
      regole: [
        { id: 'a', tipo: 'organico', giorni: [1], frequenza: 'ogni_settimana', zona: 'nord' },
        { id: 'b', tipo: 'organico', giorni: [2], frequenza: 'ogni_settimana', zona: 'sud' },
      ],
      eccezioni: [],
      zone: [{ id: 'nord', nome: 'Zona nord' }, { id: 'sud', nome: 'Zona sud' }],
    };
    expect(risolviGiorno(cal, '2026-11-30', 'nord')).toEqual(['organico']); // lunedì, zona nord
    expect(risolviGiorno(cal, '2026-12-01', 'nord')).toEqual([]); // martedì, ma zona nord non sud
    expect(risolviGiorno(cal, '2026-12-01', 'sud')).toEqual(['organico']);
  });

  it('eccezioni: salta tutto, salta un tipo solo, aggiungi un tipo in più', () => {
    const base: CalendarioRaccolta = {
      regole: [
        { id: 'a', tipo: 'organico', giorni: [5], frequenza: 'ogni_settimana' },
        { id: 'b', tipo: 'vetro', giorni: [5], frequenza: 'ogni_settimana' },
      ],
      eccezioni: [],
      zone: [],
    };
    // 2026-12-25 è venerdì.
    expect(risolviGiorno(base, '2026-12-25')).toEqual(['organico', 'vetro']);
    expect(risolviGiorno({ ...base, eccezioni: [{ id: 'e1', data: '2026-12-25', azione: 'salta' }] }, '2026-12-25')).toEqual([]);
    expect(risolviGiorno({ ...base, eccezioni: [{ id: 'e1', data: '2026-12-25', azione: 'salta', tipi: ['vetro'] }] }, '2026-12-25')).toEqual(['organico']);
    expect(risolviGiorno({ ...base, eccezioni: [{ id: 'e1', data: '2026-12-25', azione: 'aggiungi', tipi: ['carta'] }] }, '2026-12-25')).toEqual(['organico', 'carta', 'vetro']);
  });

  it('eccezioni: sposta toglie dalla data vecchia e aggiunge (solo quel tipo) alla data nuova', () => {
    const base: CalendarioRaccolta = {
      regole: [{ id: 'a', tipo: 'organico', giorni: [5], frequenza: 'ogni_settimana' }],
      eccezioni: [{ id: 'e1', data: '2026-12-25', azione: 'sposta', nuovaData: '2026-12-26', tipi: ['organico'] }],
      zone: [],
    };
    expect(risolviGiorno(base, '2026-12-25')).toEqual([]);
    expect(risolviGiorno(base, '2026-12-26')).toEqual(['organico']);
  });

  it('il risultato della lettura con Gemini prende un id ed è pulito come le impostazioni salvate', () => {
    const letto = raccoltaDaLettura({
      regole: [
        { tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' },
        { tipo: 'vetro', giorni: [9], frequenza: 'ogni_settimana' }, // giorno non valido, scartata
      ],
      giorni: [],
    });
    expect(letto.regole).toHaveLength(1);
    expect(letto.regole[0]).toMatchObject({ tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' });
    expect(typeof letto.regole[0].id).toBe('string');
    expect(letto.eccezioni).toEqual([]);
  });

  it('le eccezioni si calcolano dal confronto fra i giorni letti e le regole, non le manda Gemini', () => {
    // 2026-11-30 è lunedì, 2026-12-03 è giovedì, 2026-12-25 è venerdì.
    const letto = raccoltaDaLettura({
      regole: [{ tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' }],
      giorni: [
        { data: '2026-11-30', tipi: [] }, // la regola prevede organico, il documento non lo segna: salta
        { data: '2026-12-03', tipi: ['organico'] }, // come previsto: nessuna eccezione
        { data: '2026-12-25', tipi: ['vetro'] }, // non previsto da nessuna regola: aggiungi
        { data: 'non una data', tipi: ['organico'] }, // scartato
      ],
    });
    expect(letto.eccezioni).toHaveLength(2);
    expect(letto.eccezioni).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ data: '2026-11-30', azione: 'salta', tipi: ['organico'] }),
        expect.objectContaining({ data: '2026-12-25', azione: 'aggiungi', tipi: ['vetro'] }),
      ]),
    );
  });

  it('promemoria: oggi e domani, senza doppioni se un tipo passa in entrambi', () => {
    // 2026-11-27 è venerdì; organico lun+ven, vetro sabato.
    const cal: CalendarioRaccolta = {
      regole: [
        { id: 'a', tipo: 'organico', giorni: [1, 5], frequenza: 'ogni_settimana' },
        { id: 'b', tipo: 'vetro', giorni: [6], frequenza: 'ogni_settimana' },
      ],
      eccezioni: [],
      zone: [],
    };
    expect(promemoriaRaccolta(cal, '2026-11-27')).toEqual([
      { tipo: 'organico', quando: 'oggi' },
      { tipo: 'vetro', quando: 'domani' },
    ]);
    expect(promemoriaRaccolta(CALENDARIO_VUOTO, '2026-11-27')).toEqual([]);
  });

  describe('derivaRegole: dedotte dalle date, senza che nessuno le dichiari', () => {
    const giorno = (data: string, tipi: CalendarioRaccolta['regole'][number]['tipo'][]) => ({ data, tipi });

    it('ogni_settimana: capita ogni settimana sullo stesso giorno (tollera una festività saltata)', () => {
      // Martedì 2026: 3, 10, 17, 24 novembre, 1 dicembre (tutti martedì). Il 24 manca (festività): salta a 1/12.
      const giorni = ['2026-11-03', '2026-11-10', '2026-11-17', '2026-12-01'].map((d) => giorno(d, ['organico']));
      expect(derivaRegole(giorni)).toEqual([{ tipo: 'organico', giorni: [2], frequenza: 'ogni_settimana' }]);
    });

    it('ogni_n_settimane: lo stesso passo di settimane in settimane, non «mensile» per coincidenza', () => {
      // Sabati 2026 ogni 2 settimane: 7 e 21 novembre, 5 e 19 dicembre.
      const giorni = ['2026-11-07', '2026-11-21', '2026-12-05', '2026-12-19'].map((d) => giorno(d, ['vetro']));
      expect(derivaRegole(giorni)).toEqual([{ tipo: 'vetro', giorni: [6], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-11-07' }]);
    });

    it('mensile: la stessa occorrenza del giorno nel mese (qui sempre l’ultimo sabato)', () => {
      // Novembre: sabati 7,14,21,28 (ultimo 28). Dicembre: sabati 5,12,19,26 (ultimo 26).
      const giorni = ['2026-11-28', '2026-12-26'].map((d) => giorno(d, ['indifferenziato']));
      expect(derivaRegole(giorni)).toEqual([{ tipo: 'indifferenziato', giorni: [6], frequenza: 'mensile', occorrenza: -1 }]);
    });

    it('troppo irregolare: nessuna regola, restano date isolate', () => {
      // Quattro giovedì a distanze sempre diverse (1, 3, 4 settimane): nessun passo a maggioranza.
      const giorni = ['2026-11-05', '2026-11-12', '2026-12-03', '2026-12-31'].map((d) => giorno(d, ['carta']));
      expect(derivaRegole(giorni)).toEqual([]);
    });

    it('una sola volta: non basta per una regola', () => {
      expect(derivaRegole([giorno('2026-11-05', ['carta'])])).toEqual([]);
    });

    it('stesso tipo settimanale su più giorni della settimana: si unisce in una sola regola', () => {
      // Organico ogni lunedì (30/11, 7/12, 14/12) e ogni giovedì (3/12, 10/12, 17/12).
      const giorni = [
        ...['2026-11-30', '2026-12-07', '2026-12-14'].map((d) => giorno(d, ['organico'])),
        ...['2026-12-03', '2026-12-10', '2026-12-17'].map((d) => giorno(d, ['organico'])),
      ];
      expect(derivaRegole(giorni)).toEqual([{ tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' }]);
    });
  });

  it('raccoltaDaGiorniLetti: regole ed eccezioni calcolate insieme, senza che nessuno le dichiari', () => {
    const settimanali = ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01'].map((d) => ({ data: d, tipi: ['organico' as const] }));
    // 2026-11-18 è un mercoledì isolato con la carta: non una regola, un'eccezione («in più»).
    const isolato = { data: '2026-11-18', tipi: ['carta' as const] };
    const letto = raccoltaDaGiorniLetti([...settimanali, isolato]);
    expect(letto.regole).toEqual([{ id: letto.regole[0].id, tipo: 'organico', giorni: [2], frequenza: 'ogni_settimana' }]);
    expect(letto.eccezioni).toEqual([{ id: letto.eccezioni[0].id, data: '2026-11-18', azione: 'aggiungi', tipi: ['carta'] }]);
  });
});
