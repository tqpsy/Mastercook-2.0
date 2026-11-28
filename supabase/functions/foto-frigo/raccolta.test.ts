import { describe, expect, it } from 'vitest';
import { leggiRaccoltaDocumento, leggiRaccoltaGemini } from './raccolta';

const gemini = (testo: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: testo }] } }] }), { status: 200 });

describe('calendario della raccolta differenziata con Gemini', () => {
  it('regole: tiene solo quelle con i campi giusti per la loro frequenza', () => {
    const testo = JSON.stringify({
      regole: [
        { tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' },
        { tipo: 'vetro', giorni: [7], frequenza: 'ogni_settimana' }, // giorno fuori range
        { tipo: 'umido', giorni: [2], frequenza: 'ogni_settimana' }, // tipo sconosciuto
        { tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane' }, // manca ogni/ancora
        { tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-12-02' },
        { tipo: 'indifferenziato', giorni: [6], frequenza: 'mensile', occorrenza: -1 },
      ],
      eccezioni: [],
    });
    expect(leggiRaccoltaGemini(testo)).toEqual({
      regole: [
        { tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' },
        { tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-12-02' },
        { tipo: 'indifferenziato', giorni: [6], frequenza: 'mensile', occorrenza: -1 },
      ],
      eccezioni: [],
    });
  });

  it('eccezioni: sposta vuole una nuova_data valida, aggiungi vuole almeno un tipo', () => {
    const testo = JSON.stringify({
      regole: [],
      eccezioni: [
        { data: '2026-12-25', azione: 'salta' },
        { data: '2026-12-26', azione: 'sposta' }, // manca nuova_data
        { data: '2026-12-26', azione: 'sposta', nuova_data: '2026-12-27', tipi: ['organico'] },
        { data: '2026-12-31', azione: 'aggiungi' }, // manca tipi
        { data: '2026-12-31', azione: 'aggiungi', tipi: ['vetro'] },
      ],
    });
    expect(leggiRaccoltaGemini(testo)).toEqual({
      regole: [],
      eccezioni: [
        { data: '2026-12-25', azione: 'salta' },
        { data: '2026-12-26', azione: 'sposta', nuovaData: '2026-12-27', tipi: ['organico'] },
        { data: '2026-12-31', azione: 'aggiungi', tipi: ['vetro'] },
      ],
    });
  });

  it('elenchi vuoti se non trova nulla; null solo se la risposta non si capisce', () => {
    expect(leggiRaccoltaGemini('{"regole":[],"eccezioni":[]}')).toEqual({ regole: [], eccezioni: [] });
    expect(leggiRaccoltaGemini('non json')).toBeNull();
    expect(leggiRaccoltaGemini('{}')).toBeNull();
  });

  it('manda il documento e rende regole ed eccezioni lette', async () => {
    let corpo = '';
    const chiama = (async (_u: unknown, o?: RequestInit) => {
      corpo = String(o?.body);
      return gemini('{"regole":[{"tipo":"organico","giorni":[1,4],"frequenza":"ogni_settimana"}],"eccezioni":[{"data":"2026-12-25","azione":"salta"}]}');
    }) as typeof fetch;
    const r = await leggiRaccoltaDocumento('QUJD', 'application/pdf', 'chiave', chiama);
    expect(r).toMatchObject({ calendario: { regole: [{ tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' }], eccezioni: [{ data: '2026-12-25', azione: 'salta' }] } });
    expect(corpo).toContain('QUJD');
  });

  it('illeggibile se la risposta non si capisce, errore se Gemini non risponde', async () => {
    expect(await leggiRaccoltaDocumento('QUJD', 'application/pdf', 'k', (async () => gemini('non json')) as typeof fetch)).toEqual({ errore: 'illeggibile' });
    expect(await leggiRaccoltaDocumento('QUJD', 'application/pdf', 'k', (async () => new Response('{}', { status: 429 })) as typeof fetch, ['m'])).toMatchObject({ errore: 'quota' });
  });
});
