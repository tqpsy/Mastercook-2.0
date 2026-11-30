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
      giorni: [],
    });
    expect(leggiRaccoltaGemini(testo)).toEqual({
      regole: [
        { tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' },
        { tipo: 'carta', giorni: [3], frequenza: 'ogni_n_settimane', ogni: 2, ancora: '2026-12-02' },
        { tipo: 'indifferenziato', giorni: [6], frequenza: 'mensile', occorrenza: -1 },
      ],
      giorni: [],
    });
  });

  it('giorni: la data deve avere senso, i tipi sconosciuti si scartano (il giorno resta, anche senza tipi)', () => {
    const testo = JSON.stringify({
      regole: [],
      giorni: [
        { data: '2026-12-25', tipi: ['organico'] },
        { data: '2026-12-26', tipi: ['umido', 'vetro'] }, // "umido" sconosciuto, resta solo vetro
        { data: '2026-12-27', tipi: [] }, // giorno senza colore: resta, serve per sapere che non c'è niente
        { data: 'non una data', tipi: ['organico'] }, // scartato
      ],
    });
    expect(leggiRaccoltaGemini(testo)).toEqual({
      regole: [],
      giorni: [
        { data: '2026-12-25', tipi: ['organico'] },
        { data: '2026-12-26', tipi: ['vetro'] },
        { data: '2026-12-27', tipi: [] },
      ],
    });
  });

  it('elenchi vuoti se non trova nulla; null solo se la risposta non si capisce', () => {
    expect(leggiRaccoltaGemini('{"regole":[],"giorni":[]}')).toEqual({ regole: [], giorni: [] });
    expect(leggiRaccoltaGemini('non json')).toBeNull();
    expect(leggiRaccoltaGemini('{}')).toBeNull();
  });

  it('manda il documento e rende regole e giorni letti', async () => {
    let corpo = '';
    const chiama = (async (_u: unknown, o?: RequestInit) => {
      corpo = String(o?.body);
      return gemini('{"regole":[{"tipo":"organico","giorni":[1,4],"frequenza":"ogni_settimana"}],"giorni":[{"data":"2026-12-25","tipi":["vetro"]}]}');
    }) as typeof fetch;
    const r = await leggiRaccoltaDocumento('QUJD', 'application/pdf', 'chiave', chiama);
    expect(r).toMatchObject({ calendario: { regole: [{ tipo: 'organico', giorni: [1, 4], frequenza: 'ogni_settimana' }], giorni: [{ data: '2026-12-25', tipi: ['vetro'] }] } });
    expect(corpo).toContain('QUJD');
  });

  it('illeggibile se la risposta non si capisce, errore se Gemini non risponde', async () => {
    expect(await leggiRaccoltaDocumento('QUJD', 'application/pdf', 'k', (async () => gemini('non json')) as typeof fetch)).toEqual({ errore: 'illeggibile' });
    expect(await leggiRaccoltaDocumento('QUJD', 'application/pdf', 'k', (async () => new Response('{}', { status: 429 })) as typeof fetch, ['m'])).toMatchObject({ errore: 'quota' });
  });
});
