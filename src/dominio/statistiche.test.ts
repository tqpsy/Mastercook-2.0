import { describe, expect, it } from 'vitest';
import { bilancioAvanzi, codiceDiLotto, distribuzioneQualita, fedeltaMenu, sprecoPerMese, type VoceQualita } from './statistiche';

describe('codiceDiLotto', () => {
  it('usa il codice del lotto se lo conosce', () => {
    expect(codiceDiLotto({ codice_a_barre: '8001234567890', ingrediente_id: 'ing:pasta' }, new Map())).toBe('8001234567890');
  });
  it('senza codice proprio, usa quello registrato per l’ingrediente se è uno solo', () => {
    const m = new Map([['ing:pasta', ['8001234567890']]]);
    expect(codiceDiLotto({ ingrediente_id: 'ing:pasta' }, m)).toBe('8001234567890');
  });
  it('con più marche registrate per lo stesso ingrediente non indovina', () => {
    const m = new Map([['ing:pasta', ['8001234567890', '8009876543210']]]);
    expect(codiceDiLotto({ ingrediente_id: 'ing:pasta' }, m)).toBeNull();
  });
  it('senza nessun prodotto registrato, null', () => {
    expect(codiceDiLotto({ ingrediente_id: 'ing:pasta' }, new Map())).toBeNull();
  });
});

describe('distribuzioneQualita', () => {
  const voce = (nome: string, nova: VoceQualita['nova'], nutriScore: VoceQualita['nutriScore']): VoceQualita => ({ ingrediente_id: `ing:${nome}`, nome, nova, nutriScore });

  it('conta solo i valutati, e separa chi non ha alcun dato', () => {
    const d = distribuzioneQualita([voce('pasta', 1, 'A'), voce('patatine', 4, 'D'), voce('sale', null, null)]);
    expect(d.totali).toBe(3);
    expect(d.valutati).toBe(2);
    expect(d.nova).toEqual({ 1: 1, 2: 0, 3: 0, 4: 1 });
    expect(d.nutriScore).toEqual({ A: 1, B: 0, C: 0, D: 1, E: 0 });
  });

  it('i peggiori sono NOVA 4 o Nutri-Score D/E, i NOVA 4 prima', () => {
    const d = distribuzioneQualita([voce('yogurt', 1, 'B'), voce('merendine', 4, 'E'), voce('salsa', 3, 'D'), voce('bibita', 2, 'D')]);
    expect(d.peggiori.map((v) => v.nome)).toEqual(['merendine', 'salsa', 'bibita']);
  });

  it('senza prodotti valutabili, nessun peggiore', () => {
    expect(distribuzioneQualita([voce('sale', null, null)]).peggiori).toEqual([]);
  });
});

describe('sprecoPerMese', () => {
  it('conta gli episodi di spreco o scaduto per mese, non i consumi normali', () => {
    const movimenti = [
      { lotto_id: 'a', variazione: -1, causale: 'spreco', creato_il: '2026-11-03T10:00:00Z' },
      { lotto_id: 'b', variazione: -1, causale: 'scaduto', creato_il: '2026-11-20T10:00:00Z' },
      { lotto_id: 'c', variazione: -1, causale: 'consumo', creato_il: '2026-11-21T10:00:00Z' },
      { lotto_id: 'd', variazione: -1, causale: 'spreco', creato_il: '2026-10-05T10:00:00Z' },
    ];
    expect(sprecoPerMese(movimenti, ['2026-10', '2026-11'])).toEqual([
      { mese: '2026-10', episodi: 1 },
      { mese: '2026-11', episodi: 2 },
    ]);
  });
});

describe('bilancioAvanzi', () => {
  it('somma creati, consumati e buttati solo per i lotti di avanzo', () => {
    const avanzi = new Set(['av1', 'av2']);
    const movimenti = [
      { lotto_id: 'av1', variazione: 2, causale: 'carico', creato_il: '2026-11-01T00:00:00Z' },
      { lotto_id: 'av1', variazione: -1, causale: 'consumo', creato_il: '2026-11-02T00:00:00Z' },
      { lotto_id: 'av2', variazione: 1, causale: 'carico', creato_il: '2026-11-03T00:00:00Z' },
      { lotto_id: 'av2', variazione: -1, causale: 'scaduto', creato_il: '2026-11-10T00:00:00Z' },
      { lotto_id: 'altro', variazione: -1, causale: 'spreco', creato_il: '2026-11-10T00:00:00Z' },
    ];
    expect(bilancioAvanzi(movimenti, avanzi)).toEqual({ creati: 3, consumati: 1, buttati: 1 });
  });
});

describe('fedeltaMenu', () => {
  it('conta le conferme per esito', () => {
    expect(
      fedeltaMenu([{ esito: 'come_previsto' }, { esito: 'come_previsto' }, { esito: 'saltato' }, { esito: 'altro_piatto' }]),
    ).toEqual({ come_previsto: 2, quantita_diverse: 0, altro_piatto: 1, saltato: 1 });
  });
});
