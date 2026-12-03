import { describe, expect, it } from 'vitest';
import { bilancioAvanzi, codiceDiLotto, distribuzioneQualita, fedeltaMenu, livelloQualita, raggruppaPerLivello, sprecoPerMese, type VoceQualita } from './statistiche';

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
  const voce = (nome: string, nova: VoceQualita['nova'], nutriScore: VoceQualita['nutriScore']): VoceQualita => ({
    lotto_id: `lotto:${nome}`,
    ingrediente_id: `ing:${nome}`,
    nome,
    nova,
    nutriScore,
  });

  it('conta solo i valutati, e separa chi non ha alcun dato', () => {
    const d = distribuzioneQualita([voce('pasta', 1, 'A'), voce('patatine', 4, 'D'), voce('sale', null, null)]);
    expect(d.totali).toBe(3);
    expect(d.valutati).toBe(2);
    expect(d.nova).toEqual({ 1: 1, 2: 0, 3: 0, 4: 1 });
    expect(d.nutriScore).toEqual({ A: 1, B: 0, C: 0, D: 1, E: 0 });
  });
});

describe('livelloQualita', () => {
  const voce = (nova: VoceQualita['nova'], nutriScore: VoceQualita['nutriScore']) => ({ nova, nutriScore });

  it('NOVA 1-2 e Nutri-Score A-B sono ottimo', () => {
    expect(livelloQualita(voce(1, 'A'))).toBe('ottimo');
    expect(livelloQualita(voce(2, 'B'))).toBe('ottimo');
  });
  it('NOVA 3 e Nutri-Score C sono buono', () => {
    expect(livelloQualita(voce(3, null))).toBe('buono');
    expect(livelloQualita(voce(null, 'C'))).toBe('buono');
  });
  it('NOVA 4 o Nutri-Score D/E sono peggiore', () => {
    expect(livelloQualita(voce(4, 'A'))).toBe('peggiore');
    expect(livelloQualita(voce(1, 'E'))).toBe('peggiore');
  });
  it('vince il voto peggiore tra NOVA e Nutri-Score', () => {
    expect(livelloQualita(voce(1, 'D'))).toBe('peggiore');
    expect(livelloQualita(voce(3, 'A'))).toBe('buono');
  });
  it('senza nessun dato, non valutabile', () => {
    expect(livelloQualita(voce(null, null))).toBeNull();
  });
});

describe('raggruppaPerLivello', () => {
  it('raggruppa i valutabili per livello, lasciando fuori i non valutabili', () => {
    const voce = (nome: string, nova: VoceQualita['nova'], nutriScore: VoceQualita['nutriScore']): VoceQualita => ({
      lotto_id: `lotto:${nome}`,
      ingrediente_id: `ing:${nome}`,
      nome,
      nova,
      nutriScore,
    });
    const gruppi = raggruppaPerLivello([voce('pasta', 1, 'A'), voce('pane', 3, 'C'), voce('merendine', 4, 'E'), voce('sale', null, null)]);
    expect(gruppi.ottimo.map((v) => v.nome)).toEqual(['pasta']);
    expect(gruppi.buono.map((v) => v.nome)).toEqual(['pane']);
    expect(gruppi.peggiore.map((v) => v.nome)).toEqual(['merendine']);
  });

  it('due lotti dello stesso ingrediente (marche diverse) restano due voci distinte', () => {
    const pasta1: VoceQualita = { lotto_id: 'lotto:1', ingrediente_id: 'ing:pasta', nome: 'Pasta', nova: 1, nutriScore: 'A' };
    const pasta2: VoceQualita = { lotto_id: 'lotto:2', ingrediente_id: 'ing:pasta', nome: 'Pasta', nova: 1, nutriScore: 'A' };
    const gruppi = raggruppaPerLivello([pasta1, pasta2]);
    expect(gruppi.ottimo.map((v) => v.lotto_id)).toEqual(['lotto:1', 'lotto:2']);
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
